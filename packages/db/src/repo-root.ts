import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";

/**
 * Loyiha ildizi (`package.json` name === team-mcp-platform).
 * Next.js `apps/web` dan ishga tushganda ham bir xil SQLite yo‘li ishlashi uchun.
 */
export function findTeamMcpRepoRoot(): string | null {
  let dir = process.cwd();
  for (let i = 0; i < 24; i++) {
    const pkgPath = resolve(dir, "package.json");
    if (existsSync(pkgPath)) {
      try {
        const pkg = JSON.parse(readFileSync(pkgPath, "utf8")) as { name?: string };
        if (pkg.name === "team-mcp-platform") {
          return dir;
        }
      } catch {
        /* ignore */
      }
    }
    const parent = dirname(dir);
    if (parent === dir) {
      break;
    }
    dir = parent;
  }
  return null;
}

export function resolveDatabaseBaseDir(): string {
  const explicit = process.env.MCP_REPO_ROOT?.trim();
  if (explicit) {
    return resolve(explicit);
  }
  return findTeamMcpRepoRoot() ?? process.cwd();
}
