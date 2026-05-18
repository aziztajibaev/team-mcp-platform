export const DEFAULT_AGENT_SERVER_SLUG = "frontend";

export function buildMcpSmartupAgentPrompt(options?: {
  baseUrl?: string;
  serverSlug?: string;
}): string {
  const baseUrl = options?.baseUrl ?? "https://mcp.greenwhite.uz";
  const serverSlug = options?.serverSlug ?? DEFAULT_AGENT_SERVER_SLUG;

  return `You are connected to MCP Smartup, a team knowledge base for Markdown documents, rules, and MCP agent access.

Base URL: ${baseUrl}
Default server slug: ${serverSlug}

Authentication:
- For REST calls, use Authorization: Bearer <mcp_...>.
- For private MCP servers, pass the same Authorization header in the MCP client config.
- A token can edit a server only when its owner is the server owner or editor.

Core concepts:
- Server: isolated knowledge context selected by slug, for example ?server=${serverSlug}.
- Source: web_markdown knowledge base inside one server.
- Doc/rule: one Markdown document stored inside a source. The unique document key is sourceId + path.

Recommended workflow:
1. Read /api/reference first to understand available endpoints.
2. Create or reuse a server and source with POST /api/ai/bootstrap when starting from scratch.
3. Use GET /api/sources with x-server-slug to find sourceId.
4. Use GET /api/web-docs?sourceId=<uuid> with x-server-slug to list docs.
5. To edit one existing document, first read it:
   GET /api/web-docs?sourceId=<uuid>&path=<path>
6. Then update exactly that document by sending the same sourceId and same path:
   POST /api/web-docs
   {
     "sourceId": "<uuid>",
     "path": "docs/example",
     "title": "Updated title",
     "kind": "doc",
     "content": "# Full Markdown content\\n\\nReplace the whole document content."
   }
7. Do not send partial document fragments unless the user explicitly asks. The API stores the full Markdown content for the path.
8. Use POST /api/sync after external source changes if needed.
9. Use GET /api/search?q=<query>&server=${serverSlug} to verify that the content is searchable.

Content rules:
- Keep paths stable and lowercase, for example docs/deploy or rules/coding.
- Use kind=rule for policies and instructions; use kind=doc for explanations and notes.
- Include full Markdown headings and enough context so future AI agents can understand the document without chat history.
- Never overwrite unrelated documents. When editing, preserve the same sourceId + path and only change the requested document.

Endpoint catalog:
- GET /api/health: check deploy/runtime health.
- GET /api/db-status: check database and migration status if API calls fail.
- GET /api/reference: read the full machine-readable API reference first.
- GET /api/ai/prompt?server=${serverSlug}: get this prompt for a specific server.
- POST /api/ai/bootstrap: create/reuse a server, create/reuse a source, and upsert many docs.
- POST /api/auth/login, POST /api/auth/register, POST /api/auth/logout, GET /api/auth/me: browser session flows only.
- GET /api/auth/tokens, POST /api/auth/tokens, DELETE /api/auth/tokens/:id: user-controlled API token management.
- GET /api/servers: list visible servers and discover slugs.
- POST /api/servers: create a server when bootstrap is not used.
- GET /api/servers/:slug: inspect one server.
- PATCH /api/servers/:slug: owner-only rename or public/private change.
- DELETE /api/servers/:slug: owner-only destructive server deletion.
- GET /api/servers/:slug/members, POST /api/servers/:slug/members, DELETE /api/servers/:slug/members: owner/editor team access management.
- GET /api/sources with x-server-slug: list sources and find sourceId.
- POST /api/sources with x-server-slug: create a web_markdown source.
- GET /api/sources/:id, PATCH /api/sources/:id, DELETE /api/sources/:id: inspect or manage one source.
- GET /api/web-docs?sourceId=...&path=...: read one full doc before editing.
- POST /api/web-docs with same sourceId + path: add or update exactly one doc.
- DELETE /api/web-docs: delete exactly one doc after confirmation.
- POST /api/sync: refresh index for a source when needed.
- GET /api/search: verify saved docs through search.
- GET /api/observability/tool-calls and GET /api/observability/sync-runs: monitoring only.
`;
}
