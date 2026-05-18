import { NextResponse } from "next/server";
import { z } from "zod";
import {
  getPool,
  getSourceById,
  getTeamBySlug,
  insertAuditEvent,
  insertSource,
  insertTeam,
  listSources,
  setTeamPublished,
  updateTeamDisplayName,
  upsertChunk,
} from "@team-mcp/db";
import { createTeamBodySchema } from "@team-mcp/shared";
import {
  legacyApiKeyMatches,
  requireTeamEdit,
  requireTeamOwner,
  resolveSessionUserId,
} from "@/lib/admin-auth";
import { sanitizeWebDocPath } from "@/lib/sanitize-web-path";

export const dynamic = "force-dynamic";

const bootstrapDocSchema = z.object({
  path: z.string().min(1).max(512),
  title: z.string().min(1).max(400),
  content: z.string().max(2_000_000),
  kind: z.enum(["doc", "rule"]).optional(),
  tags: z.array(z.string().min(1).max(64)).optional(),
});

const bootstrapSchema = z.object({
  server: createTeamBodySchema.extend({
    isPublished: z.boolean().optional(),
  }),
  source: z
    .object({
      id: z.string().uuid().optional(),
      name: z.string().min(1).max(200).default("AI knowledge"),
      tags: z.array(z.string().min(1).max(64)).default(["docs"]),
    })
    .default({ name: "AI knowledge", tags: ["docs"] }),
  docs: z.array(bootstrapDocSchema).min(1).max(100),
});

export async function POST(request: Request) {
  const userId = await resolveSessionUserId(request);
  const legacy = legacyApiKeyMatches(request);
  if (!userId && !legacy) {
    return NextResponse.json(
      {
        error: "Kirish talab qilinadi",
        hint: "Authorization: Bearer <mcp_...> API token yoki .env legacy API key yuboring.",
        code: "AUTH_REQUIRED",
      },
      { status: 401 }
    );
  }

  try {
    const body = bootstrapSchema.parse(await request.json());
    const pool = getPool();
    let team = await getTeamBySlug(pool, body.server.slug);
    let createdServer = false;

    if (!team) {
      const client = await pool.connect();
      try {
        await insertTeam(client, {
          slug: body.server.slug,
          displayName: body.server.displayName,
          ownerUserId: userId ?? null,
          isPublished: body.server.isPublished,
        });
      } finally {
        client.release();
      }
      team = await getTeamBySlug(pool, body.server.slug);
      createdServer = true;
    }

    if (!team) {
      return NextResponse.json({ error: "Server yaratildi, lekin qayta o'qib bo'lmadi" }, { status: 500 });
    }

    if (!createdServer) {
      const denied = await requireTeamEdit(request, team);
      if (denied) {
        return denied;
      }

      const wantsDisplayName = body.server.displayName !== team.display_name;
      const wantsPublished =
        body.server.isPublished !== undefined && body.server.isPublished !== team.is_published;
      if (wantsDisplayName || wantsPublished) {
        const ownerDenied = await requireTeamOwner(request, team);
        if (ownerDenied) {
          return ownerDenied;
        }
        const client = await pool.connect();
        try {
          if (wantsDisplayName) {
            await updateTeamDisplayName(client, {
              teamId: team.id,
              displayName: body.server.displayName,
            });
          }
          if (wantsPublished) {
            await setTeamPublished(client, {
              teamId: team.id,
              published: Boolean(body.server.isPublished),
            });
          }
        } finally {
          client.release();
        }
        team = await getTeamBySlug(pool, body.server.slug);
      }
    }

    if (!team) {
      return NextResponse.json({ error: "Server topilmadi" }, { status: 404 });
    }

    let sourceId = body.source.id;
    let createdSource = false;

    if (sourceId) {
      const source = await getSourceById(pool, sourceId);
      if (!source || source.team_id !== team.id || source.type !== "web_markdown") {
        return NextResponse.json({ error: "web_markdown manbasi topilmadi" }, { status: 404 });
      }
    } else {
      const existing = (await listSources(pool, team.id)).find(
        s => s.name.trim().toLowerCase() === body.source.name.trim().toLowerCase()
      );
      if (existing) {
        sourceId = existing.id;
      } else {
        const client = await pool.connect();
        try {
          sourceId = await insertSource(client, {
            name: body.source.name,
            type: "web_markdown",
            teamId: team.id,
            config: {},
            tags: body.source.tags,
          });
          createdSource = true;
        } finally {
          client.release();
        }
      }
    }

    if (!sourceId) {
      return NextResponse.json({ error: "Manba ID aniqlanmadi" }, { status: 500 });
    }
    const finalSourceId = sourceId;

    const savedDocs: Array<{ path: string; title: string; uri: string; kind: "doc" | "rule" }> = [];
    const client = await pool.connect();
    try {
      for (const doc of body.docs) {
        const path = sanitizeWebDocPath(doc.path);
        const kind = doc.kind ?? "doc";
        const tags =
          doc.tags && doc.tags.length > 0
            ? doc.tags
            : kind === "rule"
              ? ["rule", "docs"]
              : ["doc", "docs"];
        const uri = `kb://web/${finalSourceId}/${path}`;
        await upsertChunk(client, {
          sourceId: finalSourceId,
          uri,
          path,
          title: doc.title,
          content: doc.content,
          tags,
        });
        savedDocs.push({ path, title: doc.title, uri, kind });
      }
    } finally {
      client.release();
    }

    await insertAuditEvent(pool, {
      kind: "web.ai.bootstrap",
      actor: userId ? `user:${userId}` : "legacy-api-key",
      payload: {
        teamId: team.id,
        serverSlug: team.slug,
        sourceId: finalSourceId,
        createdServer,
        createdSource,
        docCount: savedDocs.length,
      },
    });

    return NextResponse.json(
      {
        ok: true,
        server: {
          id: team.id,
          slug: team.slug,
          displayName: team.display_name,
          isPublished: team.is_published,
          created: createdServer,
        },
        source: {
          id: finalSourceId,
          name: body.source.name,
          created: createdSource,
        },
        docs: savedDocs,
        next: {
          search: `/api/search?server=${encodeURIComponent(team.slug)}&q=<query>`,
          mcp: `/mcp?server=${encodeURIComponent(team.slug)}`,
        },
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    if (/UNIQUE|unique/i.test(msg)) {
      return NextResponse.json({ error: "Bu slug allaqachon band" }, { status: 409 });
    }
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}
