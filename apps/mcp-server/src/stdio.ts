import { McpServer, StdioServerTransport } from "@modelcontextprotocol/server";
import { DEFAULT_TEAM_SLUG, getPool, getTeamBySlug } from "@team-mcp/db";
import { buildMcpServer } from "./build-server.js";

export async function startStdioMcpServer(): Promise<void> {
  const slug =
    process.env.SERVER_SLUG?.trim() ||
    process.env.TEAM_SLUG?.trim() ||
    DEFAULT_TEAM_SLUG;
  const team = await getTeamBySlug(getPool(), slug);
  if (!team) {
    throw new Error(
      `Unknown server slug: ${slug}. Run npm run db:migrate (default slug: ${DEFAULT_TEAM_SLUG}).`
    );
  }
  const server: McpServer = buildMcpServer(team, { canEdit: true, actor: "stdio" });
  const transport = new StdioServerTransport();
  await server.connect(transport);
}
