import type { TeamRow } from "@team-mcp/db";

/**
 * MCP nomi va ko'rsatmalar - bitta instansiyada bir nechta mantiqiy server
 * (teams jadvali) bo'lishi mumkin.
 */
export function getMcpServerIdentity(team: TeamRow, canEdit: boolean): {
  serverName: string;
  instructionsPreamble: string;
} {
  const writeInstructions = canEdit
    ? "This session is edit-capable: admin_create_source, upsert_doc, delete_doc, and sync_docs may change this server context."
    : "This session is read-only: use server_info, list_sources, list_docs, search_docs, and get_doc. Write tools are not exposed unless the MCP client initializes with an editor/owner token.";

  const baseInstructions = [
    "This MCP exposes server-stored Markdown documentation and rules.",
    "Always stay inside the current server context; tools cannot read other server slugs.",
    "Use server_info first when you need the available workflow, list_sources/list_docs to inspect inventory, search_docs for retrieval, and get_doc for exact content.",
    writeInstructions,
  ].join(" ");

  return {
    serverName: `server-knowledge-${team.slug}`,
    instructionsPreamble: `[Server: ${team.display_name} (slug: ${team.slug}). Tools only access this server's knowledge base - shared SQLite, data partitioned by server slug.]\n\n${baseInstructions}`,
  };
}
