import { NextResponse } from "next/server";
import { z } from "zod";
import { getPool, getSourceById, getTeamBySlug, insertAuditEvent } from "@team-mcp/db";
import { syncSourceById } from "@team-mcp/ingest";
import { requireTeamEdit } from "@/lib/admin-auth";
import { resolveServerFromRequest } from "@/lib/server-scope";

const bodySchema = z.object({ sourceId: z.string().uuid() });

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
    const { sourceId } = bodySchema.parse(await request.json());
    const source = await getSourceById(pool, sourceId);
    if (!source || source.team_id !== team.id) {
      return NextResponse.json({ error: "Manba bu server kontekstiga tegishli emas" }, { status: 403 });
    }
    const r = await syncSourceById(sourceId);
    await insertAuditEvent(pool, {
      kind: "web.source.sync",
      actor: "web",
      payload: { teamId: team.id, serverSlug: team.slug, sourceId, ok: r.ok },
    });
    return NextResponse.json(r, { status: r.ok ? 200 : 500 });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}
