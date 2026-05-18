import { NextResponse } from "next/server";
import {
  getPool,
  getTeamBySlug,
  userCanEditTeam,
  userIsTeamOwner,
} from "@team-mcp/db";
import {
  legacyApiKeyMatches,
  requireTeamRead,
  resolveSessionUserId,
} from "@/lib/admin-auth";

type Ctx = { params: Promise<{ slug: string }> };

export async function GET(request: Request, ctx: Ctx) {
  const { slug: raw } = await ctx.params;
  const slug = decodeURIComponent(raw);
  const pool = getPool();
  const team = await getTeamBySlug(pool, slug);
  if (!team) {
    return NextResponse.json({ error: "Server topilmadi" }, { status: 404 });
  }
  const denied = await requireTeamRead(request, team);
  if (denied) {
    return denied;
  }
  const legacy = legacyApiKeyMatches(request);
  const userId = await resolveSessionUserId(request);
  const isOwner = legacy || userIsTeamOwner(team, userId);
  const canEdit = legacy || (await userCanEditTeam(pool, team, userId));
  const role = isOwner ? "owner" : canEdit ? "editor" : "reader";

  return NextResponse.json({
    ok: true,
    server: {
      id: team.id,
      slug: team.slug,
      displayName: team.display_name,
      isPublished: team.is_published,
    },
    access: {
      canRead: true,
      canEdit,
      isOwner,
      role,
    },
  });
}
