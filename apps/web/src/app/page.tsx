import { getPool, listPublishedTeams } from "@team-mcp/db";
import { HomePageClient } from "@/app/HomePageClient";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  let publicServers: { slug: string; display_name: string }[] = [];
  try {
    const rows = await listPublishedTeams(getPool());
    publicServers = rows.map(r => ({ slug: r.slug, display_name: r.display_name }));
  } catch {
    /* DB may be unavailable during first setup */
  }

  return <HomePageClient publicServers={publicServers} />;
}
