import type { CallToolResult } from "@modelcontextprotocol/server";
import { McpServer } from "@modelcontextprotocol/server";
import * as z from "zod/v4";
import type { TeamRow } from "@team-mcp/db";
import {
  deleteSourceById,
  deleteDocChunk,
  getPool,
  listSources,
  listWebDocsForSource,
  searchChunks,
  getChunkByUri,
  getChunkById,
  insertAuditEvent,
  insertToolCallEvent,
  insertSource,
  getSourceById,
  updateSource,
  upsertChunk,
} from "@team-mcp/db";
import { syncSourceById } from "@team-mcp/ingest";
import { createSourceBodySchema } from "@team-mcp/shared";
import { getMcpServerIdentity } from "./team-identity.js";

export type McpServerBuildOptions = {
  canEdit?: boolean;
  actor?: string;
};

function sanitizeWebDocPath(value: string): string {
  const normalized = value
    .replace(/\\/g, "/")
    .split("/")
    .map(part => part.trim())
    .filter(Boolean)
    .join("/");
  if (!normalized || normalized === "." || normalized.includes("..")) {
    throw new Error("Invalid document path");
  }
  return normalized.slice(0, 512);
}

function compactToolInput(input: unknown): unknown {
  if (typeof input === "string") {
    return input.length > 500 ? `${input.slice(0, 500)}...` : input;
  }
  if (Array.isArray(input)) {
    return input.slice(0, 20).map(compactToolInput);
  }
  if (input && typeof input === "object") {
    const out: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(input)) {
      if (key === "content" && typeof value === "string") {
        out[key] = `[${value.length} chars]`;
      } else {
        out[key] = compactToolInput(value);
      }
    }
    return out;
  }
  return input;
}

async function withToolLog<T>(
  toolName: string,
  sessionHint: string | undefined,
  input: unknown,
  fn: () => Promise<T>
): Promise<T> {
  const started = Date.now();
  try {
    const result = await fn();
    await insertToolCallEvent(getPool(), {
      toolName,
      sessionHint,
      ok: true,
      durationMs: Date.now() - started,
      input: compactToolInput(input),
    });
    return result;
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    await insertToolCallEvent(getPool(), {
      toolName,
      sessionHint,
      ok: false,
      durationMs: Date.now() - started,
      input: compactToolInput(input),
      error: msg,
    });
    throw e;
  }
}

function jsonResult(data: unknown, isError = false): CallToolResult {
  return {
    content: [{ type: "text", text: JSON.stringify(data, null, 2) }],
    isError,
  };
}

export function buildMcpServer(team: TeamRow, options: McpServerBuildOptions = {}): McpServer {
  const canEdit = Boolean(options.canEdit);
  const actor = options.actor ?? (canEdit ? "editor" : "readonly");
  const { serverName, instructionsPreamble } = getMcpServerIdentity(team, canEdit);
  const teamId = team.id;
  const server = new McpServer(
    {
      name: serverName,
      version: "0.1.0",
    },
    {
      instructions: instructionsPreamble,
    }
  );

  server.registerTool(
    "server_info",
    {
      description:
        "Describe the current logical MCP server context, access level, available workflows, and URI conventions.",
      inputSchema: z.object({}),
    },
    async (): Promise<CallToolResult> => {
      return withToolLog("server_info", actor, {}, async () =>
        jsonResult({
          server: {
            id: team.id,
            slug: team.slug,
            displayName: team.display_name,
            isPublished: team.is_published,
          },
          access: {
            mode: canEdit ? "edit" : "read-only",
            canEdit,
            actor,
          },
          uriPatterns: {
            doc: "kb://web/<sourceId>/<path>",
            mcpHttp: `/mcp?server=${encodeURIComponent(team.slug)}`,
          },
          readWorkflow: [
            "list_sources to inspect knowledge bases",
            "list_docs to inspect document paths",
            "search_docs for retrieval",
            "get_doc with chunkId or kb:// URI for exact content",
          ],
          writeWorkflow: canEdit
            ? [
                "admin_create_source to create a web_markdown knowledge base",
                "admin_rename_source to rename an existing knowledge source",
                "admin_delete_source to delete a source and its documents",
                "upsert_doc to create or update Markdown",
                "delete_doc to remove Markdown by sourceId/path",
              ]
            : [],
          tools: canEdit
            ? [
                "server_info",
                "list_sources",
                "list_docs",
                "search_docs",
                "get_doc",
                "admin_create_source",
                "admin_rename_source",
                "admin_delete_source",
                "upsert_doc",
                "delete_doc",
                "sync_docs",
              ]
            : ["server_info", "list_sources", "list_docs", "search_docs", "get_doc"],
        })
      );
    }
  );

  server.registerTool(
    "search_docs",
    {
      description:
        "Full-text search across this server's Markdown docs and rules. Other server slugs are not visible.",
      inputSchema: z.object({
        query: z.string().min(1),
        sourceId: z.string().uuid().optional(),
        limit: z.number().int().min(1).max(50).optional(),
      }),
    },
    async (args): Promise<CallToolResult> => {
      return withToolLog("search_docs", actor, args, async () => {
        const pool = getPool();
        const limit = args.limit ?? 10;
        const hits = await searchChunks(pool, args.query, {
          teamId,
          sourceId: args.sourceId,
          limit,
        });
        return jsonResult({
          query: args.query,
          serverSlug: team.slug,
          count: hits.length,
          hits,
        });
      });
    }
  );

  server.registerTool(
    "get_doc",
    {
      description:
        "Fetch a single chunk by kb://web/... URI or by chunk UUID (must belong to this team).",
      inputSchema: z.object({
        uri: z.string().optional(),
        chunkId: z.string().uuid().optional(),
      }),
    },
    async (args): Promise<CallToolResult> => {
      return withToolLog("get_doc", actor, args, async () => {
        const pool = getPool();
        if (args.chunkId && args.uri) {
          return jsonResult(
            { ok: false, error: "Provide either chunkId or uri, not both." },
            true
          );
        }
        if (args.chunkId) {
          const row = await getChunkById(pool, args.chunkId, teamId);
          if (!row) {
            return jsonResult({ ok: false, error: "Document chunk not found" }, true);
          }
          return jsonResult(row);
        }
        if (args.uri) {
          const row = await getChunkByUri(pool, args.uri, teamId);
          if (!row) {
            return jsonResult({ ok: false, error: "Document URI not found" }, true);
          }
          return jsonResult(row);
        }
        return jsonResult({ ok: false, error: "Provide uri or chunkId" }, true);
      });
    }
  );

  server.registerTool(
    "list_sources",
    {
      description: "List web Markdown knowledge sources for this team only.",
      inputSchema: z.object({}),
    },
    async (): Promise<CallToolResult> => {
      return withToolLog("list_sources", actor, {}, async () => {
        const rows = await listSources(getPool(), teamId);
        return jsonResult({
          serverSlug: team.slug,
          count: rows.length,
          sources: rows,
        });
      });
    }
  );

  server.registerTool(
    "list_docs",
    {
      description:
        "List stored Markdown documents in this server context. Optionally filter by sourceId.",
      inputSchema: z.object({
        sourceId: z.string().uuid().optional(),
        limit: z.number().int().min(1).max(200).optional(),
      }),
    },
    async (args): Promise<CallToolResult> => {
      return withToolLog("list_docs", actor, args, async () => {
        const pool = getPool();
        const limit = args.limit ?? 100;
        const sources = args.sourceId
          ? (await listSources(pool, teamId)).filter(s => s.id === args.sourceId)
          : await listSources(pool, teamId);
        if (args.sourceId && sources.length === 0) {
          return jsonResult({ ok: false, error: "source not found for this server" }, true);
        }
        const result: Array<{
          sourceId: string;
          sourceName: string;
          docs: Array<{ id: string; path: string; title: string | null; updatedAt: string }>;
        }> = [];
        let remaining = limit;
        for (const source of sources) {
          if (remaining <= 0) {
            break;
          }
          const docs = await listWebDocsForSource(pool, source.id, teamId);
          const selected = docs.slice(0, remaining).map(doc => ({
            id: doc.id,
            path: doc.path,
            title: doc.title,
            updatedAt: doc.updated_at.toISOString(),
          }));
          remaining -= selected.length;
          result.push({ sourceId: source.id, sourceName: source.name, docs: selected });
        }
        return jsonResult({
          serverSlug: team.slug,
          limit,
          count: result.reduce((sum, source) => sum + source.docs.length, 0),
          sources: result,
        });
      });
    }
  );

  if (canEdit) {
    server.registerTool(
    "sync_docs",
    {
      description:
        "Refresh sync metadata for a web_markdown source (content is edited via the web UI, not from disk).",
      inputSchema: z.object({ sourceId: z.string().uuid() }),
    },
    async (args): Promise<CallToolResult> => {
      return withToolLog("sync_docs", actor, args, async () => {
        const pool = getPool();
        const source = await getSourceById(pool, args.sourceId);
        if (!source || source.team_id !== teamId) {
          return jsonResult({ ok: false, error: "source not found for this server" }, true);
        }
        const r = await syncSourceById(args.sourceId);
        await insertAuditEvent(getPool(), {
          kind: "mcp.sync_docs",
          actor,
          payload: { sourceId: args.sourceId, teamId, serverSlug: team.slug, ...r },
        });
        return jsonResult(r, !r.ok);
      });
    }
    );

    server.registerTool(
    "admin_create_source",
    {
      description:
        "Create a web_markdown knowledge source for this team (server-stored docs). Requires admin workflow.",
      inputSchema: createSourceBodySchema,
    },
    async (args): Promise<CallToolResult> => {
      return withToolLog("admin_create_source", actor, args, async () => {
        const pool = getPool();
        const client = await pool.connect();
        try {
          const id = await insertSource(client, {
            name: args.name,
            type: args.type,
            teamId,
            config: (args.config ?? {}) as unknown as Record<string, unknown>,
            tags: args.tags ?? [],
          });
          await insertAuditEvent(client, {
            kind: "mcp.admin_create_source",
            actor,
            payload: { sourceId: id, teamId, serverSlug: team.slug, name: args.name },
          });
          return jsonResult({ ok: true, id, serverSlug: team.slug });
        } finally {
          client.release();
        }
      });
    }
    );

    server.registerTool(
    "admin_rename_source",
    {
      description:
        "Rename an existing web_markdown source in this server. Documents and source ID stay unchanged.",
      inputSchema: z.object({
        sourceId: z.string().uuid(),
        name: z.string().min(1).max(200),
      }),
    },
    async (args): Promise<CallToolResult> => {
      return withToolLog("admin_rename_source", actor, args, async () => {
        const pool = getPool();
        const source = await getSourceById(pool, args.sourceId);
        if (!source || source.type !== "web_markdown" || source.team_id !== teamId) {
          return jsonResult({ ok: false, error: "web_markdown source not found" }, true);
        }
        const name = args.name.trim();
        const client = await pool.connect();
        try {
          await updateSource(client, {
            sourceId: args.sourceId,
            name,
            tags: source.tags,
            config: source.config,
          });
          await insertAuditEvent(client, {
            kind: "mcp.admin_rename_source",
            actor,
            payload: {
              sourceId: args.sourceId,
              teamId,
              serverSlug: team.slug,
              oldName: source.name,
              name,
            },
          });
        } finally {
          client.release();
        }
        return jsonResult({ ok: true, sourceId: args.sourceId, name });
      });
    }
    );

    server.registerTool(
    "admin_delete_source",
    {
      description:
        "Delete a web_markdown source and all of its Markdown documents from this server. Requires an edit-capable session.",
      inputSchema: z.object({
        sourceId: z.string().uuid(),
      }),
    },
    async (args): Promise<CallToolResult> => {
      return withToolLog("admin_delete_source", actor, args, async () => {
        const pool = getPool();
        const source = await getSourceById(pool, args.sourceId);
        if (!source || source.type !== "web_markdown" || source.team_id !== teamId) {
          return jsonResult({ ok: false, error: "web_markdown source not found" }, true);
        }
        const client = await pool.connect();
        try {
          await deleteSourceById(client, args.sourceId);
          await insertAuditEvent(client, {
            kind: "mcp.admin_delete_source",
            actor,
            payload: {
              sourceId: args.sourceId,
              teamId,
              serverSlug: team.slug,
              name: source.name,
            },
          });
        } finally {
          client.release();
        }
        return jsonResult({ ok: true, sourceId: args.sourceId, deleted: true });
      });
    }
    );

    server.registerTool(
    "upsert_doc",
    {
      description:
        "Create or update a Markdown document in a web_markdown source for this server. Requires an edit-capable session.",
      inputSchema: z.object({
        sourceId: z.string().uuid(),
        path: z.string().min(1).max(512),
        title: z.string().min(1).max(400),
        content: z.string().min(1).max(2_000_000),
        tags: z.array(z.string()).optional(),
        kind: z.enum(["doc", "rule"]).optional(),
      }),
    },
    async (args): Promise<CallToolResult> => {
      return withToolLog("upsert_doc", actor, args, async () => {
        const pool = getPool();
        const source = await getSourceById(pool, args.sourceId);
        if (!source || source.type !== "web_markdown" || source.team_id !== teamId) {
          return jsonResult({ ok: false, error: "web_markdown source not found" }, true);
        }
        const path = sanitizeWebDocPath(args.path);
        const tags =
          args.tags && args.tags.length > 0
            ? args.tags
            : args.kind === "rule"
              ? ["rule", "docs"]
              : ["doc", "docs"];
        const uri = `kb://web/${args.sourceId}/${path}`;
        const client = await pool.connect();
        try {
          await upsertChunk(client, {
            sourceId: args.sourceId,
            uri,
            path,
            title: args.title,
            content: args.content,
            tags,
          });
        } finally {
          client.release();
        }
        await insertAuditEvent(pool, {
          kind: "mcp.upsert_doc",
          actor,
          payload: {
            sourceId: args.sourceId,
            teamId,
            serverSlug: team.slug,
            path,
            title: args.title,
            contentLength: args.content.length,
          },
        });
        return jsonResult({ ok: true, sourceId: args.sourceId, path, uri, tags });
      });
    }
    );

    server.registerTool(
    "delete_doc",
    {
      description:
        "Delete a Markdown document by sourceId and path from this server. Requires an edit-capable session.",
      inputSchema: z.object({
        sourceId: z.string().uuid(),
        path: z.string().min(1).max(512),
      }),
    },
    async (args): Promise<CallToolResult> => {
      return withToolLog("delete_doc", actor, args, async () => {
        const pool = getPool();
        const source = await getSourceById(pool, args.sourceId);
        if (!source || source.type !== "web_markdown" || source.team_id !== teamId) {
          return jsonResult({ ok: false, error: "web_markdown source not found" }, true);
        }
        const path = sanitizeWebDocPath(args.path);
        await deleteDocChunk(pool, args.sourceId, path, teamId);
        await insertAuditEvent(pool, {
          kind: "mcp.delete_doc",
          actor,
          payload: { sourceId: args.sourceId, teamId, serverSlug: team.slug, path },
        });
        return jsonResult({ ok: true, sourceId: args.sourceId, path });
      });
    }
    );
  }

  server.registerResource(
    "team-rules",
    "kb://team/rules",
    {
      title: `Team rules (${team.display_name})`,
      description:
        "Qoidalar va hujjatlar web Markdown orqali saqlanadi; qidiruv search_docs / get_doc orqali.",
      mimeType: "text/markdown",
    },
    async () => ({
      contents: [
        {
          uri: "kb://team/rules",
          mimeType: "text/markdown",
          text: `# Team rules - ${team.display_name}\n\n- Server slug: \`${team.slug}\`.\n- Read tools: server_info, list_sources, list_docs, search_docs, get_doc.\n- Write tools: ${canEdit ? "admin_create_source, admin_rename_source, admin_delete_source, upsert_doc, delete_doc, sync_docs." : "not exposed in this read-only session."}\n- Document URI format: \`kb://web/<sourceId>/<path>\`.\n`,
        },
      ],
    })
  );

  server.registerPrompt(
    "team_doc_qa",
    {
      title: "Documentation Q&A",
      description: "Answer using ingested Markdown",
      argsSchema: z.object({ query: z.string() }),
    },
    async ({ query }) => ({
      messages: [
        {
          role: "user",
          content: {
            type: "text",
            text: `Use search_docs with this question, then get_doc on the best chunks and answer: ${query}`,
          },
        },
      ],
    })
  );

  return server;
}
