import { NextResponse } from "next/server";
import { createSourceBodySchema } from "@team-mcp/shared";
import {
  getPool,
  getTeamBySlug,
  insertAuditEvent,
  insertSource,
  listSources,
} from "@team-mcp/db";
import { requireTeamEdit, requireTeamRead } from "@/lib/admin-auth";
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
  try {
    const rows = await listSources(pool, team.id);
    return NextResponse.json(rows);
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    if (/no such table|no such column/i.test(msg)) {
      return NextResponse.json(
        {
          error: "Ma'lumotlar bazasi jadvallari topilmadi yoki eskirgan.",
          hint: "Loyiha ildizida: npm run db:migrate",
          code: "DB_SCHEMA_MISSING",
        },
        { status: 503 }
      );
    }
    return NextResponse.json({ error: msg }, { status: 500 });
  }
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
    const body = createSourceBodySchema.parse(await request.json());
    const client = await pool.connect();
    try {
      const id = await insertSource(client, {
        name: body.name,
        type: body.type,
        teamId: team.id,
        config: body.config as unknown as Record<string, unknown>,
        tags: body.tags ?? [],
      });
      await insertAuditEvent(client, {
        kind: "web.source.create",
        actor: "web",
        payload: {
          teamId: team.id,
          serverSlug: team.slug,
          sourceId: id,
          name: body.name,
        },
      });
      return NextResponse.json({ id });
    } finally {
      client.release();
    }
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}
