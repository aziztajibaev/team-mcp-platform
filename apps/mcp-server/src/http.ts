import { randomUUID } from "node:crypto";
import { createMcpExpressApp } from "@modelcontextprotocol/express";
import { NodeStreamableHTTPServerTransport } from "@modelcontextprotocol/node";
import { isInitializeRequest } from "@modelcontextprotocol/server";
import cors from "cors";
import type { Request, Response } from "express";
import {
  DEFAULT_TEAM_SLUG,
  getPool,
  getTeamBySlug,
  resolveUserIdFromAuthSecret,
  userCanEditTeam,
} from "@team-mcp/db";
import type { TeamRow } from "@team-mcp/db";
import { buildMcpServer } from "./build-server.js";
import { InMemoryEventStore } from "./inMemoryEventStore.js";

function serverSlugFromHttpRequest(req: Request): string {
  const qs = req.query?.server;
  const qt = req.query?.team;
  const fromQueryServer =
    typeof qs === "string" && qs.trim().length > 0 ? qs.trim() : undefined;
  const fromQueryTeam =
    typeof qt === "string" && qt.trim().length > 0 ? qt.trim() : undefined;
  const hs = req.headers["x-server-slug"];
  const ht = req.headers["x-team-slug"];
  const fromHeaderServer =
    typeof hs === "string"
      ? hs.trim()
      : Array.isArray(hs) && hs[0]
        ? hs[0].trim()
        : undefined;
  const fromHeaderTeam =
    typeof ht === "string"
      ? ht.trim()
      : Array.isArray(ht) && ht[0]
        ? ht[0].trim()
        : undefined;
  return (
    (fromHeaderServer && fromHeaderServer.length > 0 ? fromHeaderServer : undefined) ??
    (fromHeaderTeam && fromHeaderTeam.length > 0 ? fromHeaderTeam : undefined) ??
    fromQueryServer ??
    fromQueryTeam ??
    process.env.SERVER_SLUG?.trim() ??
    process.env.TEAM_SLUG?.trim() ??
    DEFAULT_TEAM_SLUG
  );
}

function bearerFromExpressReq(req: Request): string | undefined {
  const raw = req.headers.authorization;
  if (!raw || typeof raw !== "string") {
    return undefined;
  }
  const m = raw.match(/^Bearer\s+(.+)$/i);
  return m?.[1]?.trim();
}

function expectedLegacyApiKey(): string | undefined {
  return process.env.USER_API_KEY?.trim() || process.env.ADMIN_API_KEY?.trim() || undefined;
}

type McpTeamAccess = {
  ok: boolean;
  canEdit: boolean;
  actor: string;
};

async function resolveMcpTeamAccess(req: Request, team: TeamRow): Promise<McpTeamAccess> {
  const legacy = expectedLegacyApiKey();
  const bearer = bearerFromExpressReq(req);
  if (legacy && bearer === legacy) {
    return { ok: true, canEdit: true, actor: "legacy-api-key" };
  }
  const userId = await resolveUserIdFromAuthSecret(getPool(), bearer ?? "", legacy || null);
  if (userId && (await userCanEditTeam(getPool(), team, userId))) {
    return { ok: true, canEdit: true, actor: `user:${userId}` };
  }
  if (team.is_published) {
    return { ok: true, canEdit: false, actor: userId ? `user:${userId}:readonly` : "public" };
  }
  return { ok: false, canEdit: false, actor: userId ? `user:${userId}:denied` : "anonymous" };
}

export function startHttpMcpServer(): void {
  const host = process.env.MCP_HTTP_HOST ?? "127.0.0.1";
  const port = process.env.MCP_PORT
    ? Number.parseInt(process.env.MCP_PORT, 10)
    : 3000;

  const app = createMcpExpressApp();
  app.use(
    cors({
      exposedHeaders: [
        "WWW-Authenticate",
        "Mcp-Session-Id",
        "Last-Event-Id",
        "Mcp-Protocol-Version",
      ],
      origin: "*",
    })
  );

  const transports: Record<string, NodeStreamableHTTPServerTransport> = {};

  const mcpPostHandler = async (req: Request, res: Response) => {
    const sessionId = req.headers["mcp-session-id"] as string | undefined;
    try {
      let transport: NodeStreamableHTTPServerTransport;
      if (sessionId && transports[sessionId]) {
        transport = transports[sessionId]!;
      } else if (!sessionId && isInitializeRequest(req.body)) {
        const eventStore = new InMemoryEventStore();
        transport = new NodeStreamableHTTPServerTransport({
          sessionIdGenerator: () => randomUUID(),
          eventStore,
          onsessioninitialized: (sid: string) => {
            transports[sid] = transport;
          },
        });
        transport.onclose = () => {
          const sid = transport.sessionId;
          if (sid && transports[sid]) {
            delete transports[sid];
          }
        };
        const slug = serverSlugFromHttpRequest(req);
        const team = await getTeamBySlug(getPool(), slug);
        if (!team) {
          res.status(400).json({
            jsonrpc: "2.0",
            error: {
              code: -32_000,
              message: `Unknown server slug: ${slug}. Create it in web admin (/admin) or the database.`,
            },
            id: (req.body as { id?: unknown })?.id ?? null,
          });
          return;
        }
        const access = await resolveMcpTeamAccess(req, team);
        if (!access.ok) {
          res.status(403).json({
            jsonrpc: "2.0",
            error: {
              code: -32_000,
              message: `Server "${team.slug}" is private (not published). Use Authorization: Bearer <mcp_...> from a server owner/editor, the legacy API key, or publish the server in /admin.`,
            },
            id: (req.body as { id?: unknown })?.id ?? null,
          });
          return;
        }
        const server = buildMcpServer(team, {
          canEdit: access.canEdit,
          actor: access.actor,
        });
        await server.connect(transport);
        await transport.handleRequest(req, res, req.body);
        return;
      } else if (sessionId) {
        res.status(404).json({
          jsonrpc: "2.0",
          error: { code: -32_001, message: "Session not found" },
          id: null,
        });
        return;
      } else {
        res.status(400).json({
          jsonrpc: "2.0",
          error: { code: -32_000, message: "Bad Request: Session ID required" },
          id: null,
        });
        return;
      }
      await transport.handleRequest(req, res, req.body);
    } catch (error) {
      console.error("Error handling MCP request:", error);
      if (!res.headersSent) {
        res.status(500).json({
          jsonrpc: "2.0",
          error: { code: -32_603, message: "Internal server error" },
          id: null,
        });
      }
    }
  };

  const mcpGetHandler = async (req: Request, res: Response) => {
    const sessionId = req.headers["mcp-session-id"] as string | undefined;
    if (!sessionId) {
      res.status(400).send("Missing session ID");
      return;
    }
    if (!transports[sessionId]) {
      res.status(404).send("Session not found");
      return;
    }
    await transports[sessionId]!.handleRequest(req, res);
  };

  const mcpDeleteHandler = async (req: Request, res: Response) => {
    const sessionId = req.headers["mcp-session-id"] as string | undefined;
    if (!sessionId) {
      res.status(400).send("Missing session ID");
      return;
    }
    if (!transports[sessionId]) {
      res.status(404).send("Session not found");
      return;
    }
    await transports[sessionId]!.handleRequest(req, res);
  };

  app.post("/mcp", mcpPostHandler);
  app.get("/mcp", mcpGetHandler);
  app.delete("/mcp", mcpDeleteHandler);

  app.get("/health", (_req, res) => {
    res.json({ ok: true, service: "team-mcp-mcp-server" });
  });

  app.listen(port, host, err => {
    if (err) {
      console.error(err);
      process.exit(1);
    }
    console.log(`MCP Streamable HTTP: http://${host}:${port}/mcp`);
  });

  process.on("SIGINT", async () => {
    for (const sid of Object.keys(transports)) {
      try {
        await transports[sid]!.close();
        delete transports[sid];
      } catch {
        // ignore
      }
    }
    process.exit(0);
  });
}
