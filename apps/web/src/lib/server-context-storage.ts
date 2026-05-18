/** Tanlangan server slug (sinov / qidiruv bilan sinxron) */
export const ACTIVE_SERVER_SLUG_KEY = "mcp-active-server-slug";

const LEGACY_TEAM_SLUG_KEY = "team-mcp-team-slug";

export function readActiveServerSlug(fallback: string): string {
  if (typeof window === "undefined") {
    return fallback;
  }
  try {
    const cur = sessionStorage.getItem(ACTIVE_SERVER_SLUG_KEY);
    if (cur) {
      return cur;
    }
    const legacy = sessionStorage.getItem(LEGACY_TEAM_SLUG_KEY);
    if (legacy) {
      sessionStorage.setItem(ACTIVE_SERVER_SLUG_KEY, legacy);
      sessionStorage.removeItem(LEGACY_TEAM_SLUG_KEY);
      return legacy;
    }
  } catch {
    /* */
  }
  return fallback;
}

export function persistActiveServerSlug(slug: string): void {
  if (typeof window === "undefined") {
    return;
  }
  try {
    sessionStorage.setItem(ACTIVE_SERVER_SLUG_KEY, slug);
    sessionStorage.removeItem(LEGACY_TEAM_SLUG_KEY);
  } catch {
    /* */
  }
}
