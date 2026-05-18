import { NextResponse } from "next/server";
import { z } from "zod";
import { getPool, getTeamBySlug, searchChunks } from "@team-mcp/db";
import { requireTeamRead } from "@/lib/admin-auth";
import { resolveServerFromRequest } from "@/lib/server-scope";

const qSchema = z.object({
  q: z.string().min(1),
  sourceId: z.string().uuid().optional(),
  limit: z.coerce.number().int().min(1).max(50).optional(),
});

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
    const url = new URL(request.url);
    const parsed = qSchema.parse({
      q: url.searchParams.get("q") ?? "",
      sourceId: url.searchParams.get("sourceId") ?? undefined,
      limit: url.searchParams.get("limit") ?? undefined,
    });
    const hits = await searchChunks(pool, parsed.q, {
      teamId: team.id,
      sourceId: parsed.sourceId,
      limit: parsed.limit ?? 10,
    });
    return NextResponse.json(hits, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}
