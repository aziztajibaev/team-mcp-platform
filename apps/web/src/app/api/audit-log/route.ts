import { NextResponse } from "next/server";
import { z } from "zod";
import { getPool, getTeamBySlug, recentAuditEvents } from "@team-mcp/db";
import { requireTeamRead } from "@/lib/admin-auth";
import { resolveServerFromRequest } from "@/lib/server-scope";

const querySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).optional(),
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

  const url = new URL(request.url);
  const parsed = querySchema.parse({
    limit: url.searchParams.get("limit") ?? undefined,
  });
  const rows = await recentAuditEvents(pool, {
    teamId: team.id,
    limit: parsed.limit ?? 50,
  });
  return NextResponse.json(rows, {
    headers: { "Cache-Control": "no-store" },
  });
}
