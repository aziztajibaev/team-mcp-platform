import { NextResponse } from "next/server";
import { resolveServerFromRequest, type ResolvedScope } from "./server-scope";

/** @deprecated Iltimos `resolveServerFromRequest` va `scope` dan foydalaning */
export type ResolvedTeam = {
  teamId: string;
  slug: string;
  displayName: string;
};

/** @deprecated */
export async function resolveTeamFromRequest(
  request: Request
): Promise<
  { ok: true; team: ResolvedTeam } | { ok: false; response: NextResponse }
> {
  const r = await resolveServerFromRequest(request);
  if (!r.ok) {
    return r;
  }
  const t = scopeToLegacyTeam(r.scope);
  return { ok: true, team: t };
}

function scopeToLegacyTeam(scope: ResolvedScope): ResolvedTeam {
  return {
    teamId: scope.scopeId,
    slug: scope.slug,
    displayName: scope.displayName,
  };
}

export type { ResolvedScope };
export { resolveServerFromRequest };
