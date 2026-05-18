import { DEFAULT_TEAM_SLUG, getPool, getTeamBySlug } from "@team-mcp/db";
import { NextResponse } from "next/server";

export type ResolvedScope = {
  /** `teams.id` — mantiqiy “server” konteksti */
  scopeId: string;
  slug: string;
  displayName: string;
};

function slugFromRequest(request: Request): string {
  const url = new URL(request.url);
  return (
    request.headers.get("x-server-slug")?.trim() ||
    request.headers.get("x-team-slug")?.trim() ||
    url.searchParams.get("server")?.trim() ||
    url.searchParams.get("team")?.trim() ||
    DEFAULT_TEAM_SLUG
  );
}

/** Brauzer / MCP: `x-server-slug`, `x-team-slug`, `?server=`, `?team=` yoki default */
export async function resolveServerFromRequest(
  request: Request
): Promise<{ ok: true; scope: ResolvedScope } | { ok: false; response: NextResponse }> {
  const slug = slugFromRequest(request);
  const row = await getTeamBySlug(getPool(), slug);
  if (!row) {
    return {
      ok: false,
      response: NextResponse.json({ error: `Server topilmadi: ${slug}` }, { status: 404 }),
    };
  }
  return {
    ok: true,
    scope: {
      scopeId: row.id,
      slug: row.slug,
      displayName: row.display_name,
    },
  };
}
