import { NextResponse } from "next/server";
import {
  deleteDocChunk,
  getChunkById,
  getDocChunkByPath,
  getPool,
  getSourceById,
  getTeamBySlug,
  insertAuditEvent,
  listWebDocsForSource,
  upsertChunk,
} from "@team-mcp/db";
import { deleteWebDocSchema, upsertWebDocSchema } from "@team-mcp/shared";
import { requireTeamEdit, requireTeamRead } from "@/lib/admin-auth";
import { sanitizeWebDocPath } from "@/lib/sanitize-web-path";
import { resolveServerFromRequest } from "@/lib/server-scope";

export async function GET(request: Request) {
  const t = await resolveServerFromRequest(request);
  if (!t.ok) {
    return t.response;
  }
  const pool = getPool();
  const team = await getTeamBySlug(pool, t.scope.slug);
  if (!team) {
    return NextResponse.json({ error: "Server topilmadi" }, { status: 404 });
  }
  const denied = await requireTeamRead(request, team);
  if (denied) {
    return denied;
  }
  const { searchParams } = new URL(request.url);
  const sourceId = searchParams.get("sourceId");
  if (!sourceId) {
    return NextResponse.json({ error: "sourceId parametri kerak" }, { status: 400 });
  }
  const source = await getSourceById(pool, sourceId);
  if (!source || source.type !== "web_markdown" || source.team_id !== team.id) {
    return NextResponse.json(
      { error: "Faqat web_markdown turidagi manba qo‘llab-quvvatlanadi" },
      { status: 404 }
    );
  }
  const pathRaw = searchParams.get("path");
  const docId = searchParams.get("doc") ?? searchParams.get("docId");
  if (docId) {
    const chunk = await getChunkById(pool, docId, team.id);
    if (!chunk || chunk.source_id !== sourceId) {
      return NextResponse.json({ error: "Hujjat topilmadi" }, { status: 404 });
    }
    return NextResponse.json(chunk);
  }
  if (pathRaw) {
    try {
      const path = sanitizeWebDocPath(decodeURIComponent(pathRaw));
      const chunk = await getDocChunkByPath(pool, sourceId, path, team.id);
      if (!chunk) {
        return NextResponse.json({ error: "Hujjat topilmadi" }, { status: 404 });
      }
      return NextResponse.json(chunk);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      return NextResponse.json({ error: msg }, { status: 400 });
    }
  }
  const list = await listWebDocsForSource(pool, sourceId, team.id);
  return NextResponse.json(list);
}

export async function POST(request: Request) {
  const t = await resolveServerFromRequest(request);
  if (!t.ok) {
    return t.response;
  }
  const pool = getPool();
  const team = await getTeamBySlug(pool, t.scope.slug);
  if (!team) {
    return NextResponse.json({ error: "Server topilmadi" }, { status: 404 });
  }
  const denied = await requireTeamEdit(request, team);
  if (denied) {
    return denied;
  }
  try {
    const body = upsertWebDocSchema.parse(await request.json());
    const source = await getSourceById(pool, body.sourceId);
    if (!source || source.type !== "web_markdown" || source.team_id !== team.id) {
      return NextResponse.json({ error: "web_markdown manbasi topilmadi" }, { status: 404 });
    }
    const path = sanitizeWebDocPath(body.path);
    const tags =
      body.tags && body.tags.length > 0
        ? body.tags
        : body.kind === "rule"
          ? ["rule", "docs"]
          : ["doc", "docs"];
    const uri = `kb://web/${body.sourceId}/${path}`;
    const client = await pool.connect();
    try {
      await upsertChunk(client, {
        sourceId: body.sourceId,
        uri,
        path,
        title: body.title,
        content: body.content,
        tags,
      });
      await insertAuditEvent(client, {
        kind: "web.doc.upsert",
        actor: "web",
        payload: {
          teamId: team.id,
          serverSlug: team.slug,
          sourceId: body.sourceId,
          path,
          title: body.title,
          contentLength: body.content.length,
        },
      });
    } finally {
      client.release();
    }
    return NextResponse.json({ ok: true, path, uri });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}

export async function DELETE(request: Request) {
  const t = await resolveServerFromRequest(request);
  if (!t.ok) {
    return t.response;
  }
  const pool = getPool();
  const team = await getTeamBySlug(pool, t.scope.slug);
  if (!team) {
    return NextResponse.json({ error: "Server topilmadi" }, { status: 404 });
  }
  const denied = await requireTeamEdit(request, team);
  if (denied) {
    return denied;
  }
  try {
    const body = deleteWebDocSchema.parse(await request.json());
    const source = await getSourceById(pool, body.sourceId);
    if (!source || source.type !== "web_markdown" || source.team_id !== team.id) {
      return NextResponse.json({ error: "web_markdown manbasi topilmadi" }, { status: 404 });
    }
    const path = sanitizeWebDocPath(body.path);
    await deleteDocChunk(pool, body.sourceId, path, team.id);
    await insertAuditEvent(pool, {
      kind: "web.doc.delete",
      actor: "web",
      payload: {
        teamId: team.id,
        serverSlug: team.slug,
        sourceId: body.sourceId,
        path,
      },
    });
    return NextResponse.json({ ok: true });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}
