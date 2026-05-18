"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { CopyButton } from "@/components/CopyButton";
import { localeForLanguage, useI18n, type TranslationKey } from "@/lib/i18n";

type Me = { id: string; username: string } | null;
type TokenRow = { id: string; name: string; token_prefix: string; created_at: string };
type EndpointDoc = {
  method: "GET" | "POST" | "PATCH" | "DELETE";
  path: string;
  noteKey: TranslationKey;
  auth: string;
  input: string;
  output: string;
  ai: string;
};

const endpoints: EndpointDoc[] = [
  {
    method: "GET",
    path: "/api/health",
    noteKey: "api.endpointHealth",
    auth: "Public",
    input: "No body",
    output: "ok/status JSON.",
    ai: "Use for deploy or uptime checks.",
  },
  {
    method: "GET",
    path: "/api/db-status",
    noteKey: "api.endpointDbStatus",
    auth: "Public",
    input: "No body",
    output: "Database path, migration status, and error hints.",
    ai: "Use when server/source APIs fail with schema errors.",
  },
  {
    method: "GET",
    path: "/api/reference",
    noteKey: "api.endpointReference",
    auth: "Public",
    input: "No body",
    output: "Full JSON reference for scripts and AI agents.",
    ai: "Read this first before making API changes.",
  },
  {
    method: "POST",
    path: "/api/auth/login",
    noteKey: "api.endpointLogin",
    auth: "Public",
    input: "username, password",
    output: "Session cookie and user info.",
    ai: "Use only for browser UX flows, not silent automation.",
  },
  {
    method: "POST",
    path: "/api/auth/register",
    noteKey: "api.endpointRegister",
    auth: "Public when registration is open",
    input: "username, password",
    output: "Session cookie for the new user.",
    ai: "Use only when the user explicitly asks to create an account.",
  },
  {
    method: "GET",
    path: "/api/auth/me",
    noteKey: "api.endpointMe",
    auth: "Optional browser session",
    input: "No body",
    output: "Current user or null.",
    ai: "Use to decide whether token UI should be shown.",
  },
  {
    method: "POST",
    path: "/api/auth/logout",
    noteKey: "api.endpointLogout",
    auth: "Browser session",
    input: "No body",
    output: "ok=true and cleared cookie.",
    ai: "Use only after explicit user logout action.",
  },
  {
    method: "GET",
    path: "/api/auth/tokens",
    noteKey: "api.endpointListTokens",
    auth: "Browser session",
    input: "No body",
    output: "Existing token names and prefixes.",
    ai: "Show token inventory without exposing secrets.",
  },
  {
    method: "POST",
    path: "/api/auth/tokens",
    noteKey: "api.endpointCreateToken",
    auth: "Browser session",
    input: "name",
    output: "One-time mcp_ token.",
    ai: "User-facing only; do not create tokens silently.",
  },
  {
    method: "DELETE",
    path: "/api/auth/tokens/:id",
    noteKey: "api.endpointDeleteToken",
    auth: "Browser session",
    input: "Token id in URL",
    output: "ok=true",
    ai: "Use when the user explicitly revokes automation access.",
  },
  {
    method: "GET",
    path: "/api/ai/prompt",
    noteKey: "api.endpointAgentPrompt",
    auth: "Public",
    input: "Query: server=<slug>",
    output: "Agent prompt with workflow and endpoint catalog.",
    ai: "Use as the system/task prompt before connecting an agent.",
  },
  {
    method: "POST",
    path: "/api/ai/bootstrap",
    noteKey: "api.endpointBootstrap",
    auth: "Bearer mcp_ token",
    input: "server, source, docs[]",
    output: "Created/reused server, sourceId, saved docs and next links.",
    ai: "Best endpoint when AI must create a server and many docs in one request.",
  },
  {
    method: "GET",
    path: "/api/servers",
    noteKey: "api.endpointListServers",
    auth: "Cookie or Bearer token",
    input: "No body",
    output: "Servers visible to the current user.",
    ai: "Use to discover which server slug is available.",
  },
  {
    method: "POST",
    path: "/api/servers",
    noteKey: "api.endpointCreateServer",
    auth: "Cookie or Bearer token",
    input: "slug, displayName",
    output: "New server id and slug.",
    ai: "Use only when bootstrap is not needed.",
  },
  {
    method: "GET",
    path: "/api/servers/:slug",
    noteKey: "api.endpointGetServer",
    auth: "Public",
    input: "Server slug in URL",
    output: "Server metadata.",
    ai: "Use to confirm a server slug and published state.",
  },
  {
    method: "PATCH",
    path: "/api/servers/:slug",
    noteKey: "api.endpointPatchServer",
    auth: "Owner only",
    input: "displayName?, isPublished?",
    output: "Updated server.",
    ai: "Use to rename a server or switch public/private access.",
  },
  {
    method: "DELETE",
    path: "/api/servers/:slug",
    noteKey: "api.endpointDeleteServer",
    auth: "Owner only",
    input: "Server slug in URL",
    output: "ok=true",
    ai: "Use only after explicit destructive confirmation.",
  },
  {
    method: "GET",
    path: "/api/servers/:slug/members",
    noteKey: "api.endpointListMembers",
    auth: "Owner/editor",
    input: "Server slug in URL",
    output: "Owner and editor list.",
    ai: "Use to show team access before changing it.",
  },
  {
    method: "POST",
    path: "/api/servers/:slug/members",
    noteKey: "api.endpointInviteMember",
    auth: "Owner/editor",
    input: "username",
    output: "ok=true",
    ai: "Use when an owner or editor asks to add another editor.",
  },
  {
    method: "DELETE",
    path: "/api/servers/:slug/members",
    noteKey: "api.endpointRemoveMember",
    auth: "Owner or self-removal",
    input: "username",
    output: "ok=true",
    ai: "Use only after explicit access-removal confirmation.",
  },
  {
    method: "GET",
    path: "/api/sources",
    noteKey: "api.endpointListSources",
    auth: "Server read access",
    input: "Header: x-server-slug",
    output: "web_markdown sources for the server.",
    ai: "Use before editing docs to find sourceId.",
  },
  {
    method: "POST",
    path: "/api/sources",
    noteKey: "api.endpointCreateSource",
    auth: "Owner/editor",
    input: "name, type=web_markdown, tags[]",
    output: "New source id.",
    ai: "Use when a server exists but has no Markdown source.",
  },
  {
    method: "GET",
    path: "/api/sources/:id",
    noteKey: "api.endpointGetSource",
    auth: "Server read access",
    input: "Source id in URL",
    output: "Source metadata, tags, config, and server slug.",
    ai: "Use to verify a source belongs to the selected server.",
  },
  {
    method: "PATCH",
    path: "/api/sources/:id",
    noteKey: "api.endpointPatchSource",
    auth: "Owner/editor",
    input: "name?, tags?, config?",
    output: "Updated source.",
    ai: "Use to rename or retag a source without touching docs.",
  },
  {
    method: "DELETE",
    path: "/api/sources/:id",
    noteKey: "api.endpointDeleteSource",
    auth: "Owner/editor",
    input: "Source id in URL",
    output: "ok=true",
    ai: "Use only after explicit destructive confirmation.",
  },
  {
    method: "GET",
    path: "/api/web-docs",
    noteKey: "api.endpointGetDoc",
    auth: "Server read access",
    input: "Query: sourceId, path?",
    output: "List docs, or one full doc when path is provided.",
    ai: "Always read one doc before editing it.",
  },
  {
    method: "POST",
    path: "/api/web-docs",
    noteKey: "api.endpointUpsertDoc",
    auth: "Owner/editor",
    input: "sourceId, path, title, content, kind",
    output: "Saved path and kb:// URI.",
    ai: "Use same sourceId + path to update exactly one document.",
  },
  {
    method: "DELETE",
    path: "/api/web-docs",
    noteKey: "api.endpointDeleteDoc",
    auth: "Owner/editor",
    input: "sourceId, path",
    output: "ok=true",
    ai: "Use only after explicit user confirmation.",
  },
  {
    method: "POST",
    path: "/api/sync",
    noteKey: "api.endpointSync",
    auth: "Owner/editor",
    input: "sourceId",
    output: "Sync run status.",
    ai: "Use after content changes if the user asks to refresh the index.",
  },
  {
    method: "GET",
    path: "/api/search",
    noteKey: "api.endpointSearch",
    auth: "Server read access",
    input: "q, server, sourceId?, limit?",
    output: "Ranked chunks and snippets.",
    ai: "Use to verify that saved docs are searchable.",
  },
  {
    method: "GET",
    path: "/api/observability/tool-calls",
    noteKey: "api.endpointToolCalls",
    auth: "Public",
    input: "No body",
    output: "Recent MCP tool calls.",
    ai: "Use for monitoring dashboards, not content editing.",
  },
  {
    method: "GET",
    path: "/api/observability/sync-runs",
    noteKey: "api.endpointSyncRuns",
    auth: "Public",
    input: "No body",
    output: "Recent source sync runs.",
    ai: "Use to confirm indexing activity after sync.",
  },
];

function formatDate(value: string, locale: string): string {
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) {
    return "-";
  }
  return d.toLocaleString(locale, {
    year: "numeric",
    month: "short",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function buildAgentPrompt(): string {
  return `You are connected to MCP Smartup, a team knowledge base for Markdown documents, rules, and MCP agent access.

Base URL: https://mcp.greenwhite.uz
Default server slug: frontend

Authentication:
- For REST calls, use Authorization: Bearer <mcp_...>.
- For private MCP servers, pass the same Authorization header in the MCP client config.
- A token can edit a server only when its owner is the server owner or editor.

Core concepts:
- Server: isolated knowledge context selected by slug, for example ?server=frontend.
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
9. Use GET /api/search?q=<query>&server=frontend to verify that the content is searchable.

Content rules:
- Keep paths stable and lowercase, for example docs/deploy or rules/coding.
- Use kind=rule for policies and instructions; use kind=doc for explanations and notes.
- Include full Markdown headings and enough context so future AI agents can understand the document without chat history.
- Never overwrite unrelated documents. When editing, preserve the same sourceId + path and only change the requested document.

Endpoint catalog:
- GET /api/health: check deploy/runtime health.
- GET /api/db-status: check database and migration status if API calls fail.
- GET /api/reference: read the full machine-readable API reference first.
- GET /api/ai/prompt?server=slug: get this prompt for a specific server.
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

export default function ApiDocsPage() {
  const { language, t } = useI18n();
  const [me, setMe] = useState<Me | undefined>(undefined);
  const [tokens, setTokens] = useState<TokenRow[]>([]);
  const [tokenName, setTokenName] = useState("AI automation");
  const [createdToken, setCreatedToken] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const mcpBase =
    process.env.NEXT_PUBLIC_MCP_HTTP_URL ?? "https://mcp.greenwhite.uz/mcp";
  const privateMcpUrl = `${mcpBase}${mcpBase.includes("?") ? "&" : "?"}server=frontend`;
  const locale = localeForLanguage(language);

  const bootstrapBody = useMemo(
    () =>
      JSON.stringify(
        {
          server: {
            slug: "frontend",
            displayName: "Frontend Knowledge",
            isPublished: false,
          },
          source: {
            name: "AI docs",
            tags: ["docs"],
          },
          docs: [
            {
              path: "rules/coding",
              title: "Coding rules",
              kind: "rule",
              content: "# Coding rules\n\n- Use existing project patterns.\n- Keep changes scoped.",
            },
            {
              path: "docs/deploy",
              title: "Deploy notes",
              kind: "doc",
              content: "# Deploy notes\n\nProduction build: `npm.cmd run build`.",
            },
          ],
        },
        null,
        2
      ),
    []
  );

  const bootstrapCurl = `curl -X POST https://mcp.greenwhite.uz/api/ai/bootstrap \\
  -H "Authorization: Bearer mcp_REPLACE_ME" \\
  -H "Content-Type: application/json" \\
  -d '${bootstrapBody.replaceAll("'", "'\\''")}'`;

  const privateMcpConfig = `{
  "mcpServers": {
    "server-knowledge-frontend": {
      "type": "streamable-http",
      "url": "${privateMcpUrl}",
      "headers": {
        "Authorization": "Bearer mcp_REPLACE_ME"
      }
    }
  }
}`;

  const singleDocReadCurl = `curl "https://mcp.greenwhite.uz/api/web-docs?sourceId=SOURCE_UUID&path=docs/deploy" \\
  -H "Authorization: Bearer mcp_REPLACE_ME" \\
  -H "x-server-slug: frontend"`;

  const singleDocUpdateBody = useMemo(
    () =>
      JSON.stringify(
        {
          sourceId: "SOURCE_UUID",
          path: "docs/deploy",
          title: "Deploy notes",
          kind: "doc",
          content:
            "# Deploy notes\n\nThis is the full updated Markdown content for this one document.\n\n- Keep the same sourceId.\n- Keep the same path.\n- Replace content with the complete document.",
        },
        null,
        2
      ),
    []
  );

  const singleDocUpdateCurl = `curl -X POST https://mcp.greenwhite.uz/api/web-docs \\
  -H "Authorization: Bearer mcp_REPLACE_ME" \\
  -H "Content-Type: application/json" \\
  -H "x-server-slug: frontend" \\
  -d '${singleDocUpdateBody.replaceAll("'", "'\\''")}'`;

  const agentPrompt = buildAgentPrompt();

  const loadTokens = async () => {
    const r = await fetch("/api/auth/tokens", { credentials: "include" });
    if (!r.ok) {
      setTokens([]);
      return;
    }
    const data = (await r.json()) as { tokens?: TokenRow[] };
    setTokens(Array.isArray(data.tokens) ? data.tokens : []);
  };

  const loadMe = async () => {
    const r = await fetch("/api/auth/me", { credentials: "include" });
    const data = (await r.json()) as { user: Me };
    setMe(data.user);
    if (data.user) {
      await loadTokens();
    }
  };

  useEffect(() => {
    void loadMe();
  }, []);

  const createToken = async () => {
    setBusy(true);
    setError(null);
    setCreatedToken(null);
    try {
      const r = await fetch("/api/auth/tokens", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ name: tokenName.trim() || "AI automation" }),
      });
      const data: unknown = await r.json();
      if (!r.ok) {
        const msg =
          data && typeof data === "object" && "error" in data
            ? String((data as { error?: string }).error)
            : JSON.stringify(data);
        throw new Error(msg);
      }
      setCreatedToken(String((data as { token: string }).token));
      await loadTokens();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const revokeToken = async (id: string) => {
    setBusy(true);
    setError(null);
    try {
      const r = await fetch(`/api/auth/tokens/${encodeURIComponent(id)}`, {
        method: "DELETE",
        credentials: "include",
      });
      if (!r.ok) {
        const data: unknown = await r.json();
        const msg =
          data && typeof data === "object" && "error" in data
            ? String((data as { error?: string }).error)
            : JSON.stringify(data);
        throw new Error(msg);
      }
      await loadTokens();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const tokenSection = (
    <section className="card">
      <div className="toolbar-inline" style={{ justifyContent: "space-between" }}>
        <h2 style={{ marginBottom: 0 }}>{t("api.tokenTitle")}</h2>
        {me ? <span className="pill pill-public">{me.username}</span> : null}
      </div>
      {me === undefined ? (
        <div style={{ display: "grid", gap: "0.7rem", marginTop: "1rem" }}>
          <div className="skeleton-line" style={{ width: "55%" }} />
          <div className="skeleton-line" style={{ width: "80%" }} />
        </div>
      ) : me ? (
        <>
          <div className="row cols-2" style={{ marginTop: "1rem" }}>
            <div>
              <label>{t("account.tokenName")}</label>
              <input value={tokenName} onChange={e => setTokenName(e.target.value)} />
            </div>
            <div style={{ alignSelf: "end" }}>
              <button type="button" disabled={busy} onClick={() => void createToken()}>
                {busy ? t("account.creatingToken") : t("account.createToken")}
              </button>
            </div>
          </div>
          {createdToken ? (
            <div className="alert alert-success">
              <strong>{t("account.tokenVisibleOnce")}</strong>
              <div className="mcp-url-row">
                <code>{createdToken}</code>
                <CopyButton text={createdToken} />
              </div>
            </div>
          ) : null}
          {error ? <div className="alert alert-error">{error}</div> : null}
          {tokens.length > 0 ? (
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>{t("account.tokenName")}</th>
                    <th>{t("common.prefix")}</th>
                    <th>{t("common.createdAt")}</th>
                    <th></th>
                  </tr>
                </thead>
                <tbody>
                  {tokens.map(token => (
                    <tr key={token.id}>
                      <td>{token.name}</td>
                      <td><code>{token.token_prefix}</code></td>
                      <td>{formatDate(token.created_at, locale)}</td>
                      <td>
                        <button
                          type="button"
                          className="secondary btn-sm"
                          disabled={busy}
                          onClick={() => void revokeToken(token.id)}
                        >
                          {t("common.revoke")}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="empty-state">
              <p>{t("account.noTokens")}</p>
            </div>
          )}
        </>
      ) : (
        <div className="empty-state" style={{ marginTop: "1rem" }}>
          <p>
            <Link href="/login?next=/api-docs">{t("nav.login")}</Link>
          </p>
        </div>
      )}
    </section>
  );

  return (
    <main className="page page-wide">
      <div className="page-header">
        <h1>{t("api.title")}</h1>
        <p>{t("api.subtitle")}</p>
      </div>

      {tokenSection}

      <section className="card">
        <div className="toolbar-inline" style={{ justifyContent: "space-between", marginBottom: "0.75rem" }}>
          <h2 style={{ marginBottom: 0 }}>{t("api.aiPromptTitle")}</h2>
          <a href="/api/ai/prompt" className="button-link secondary">
            /api/ai/prompt
          </a>
        </div>
        <p className="hint-compact" style={{ marginTop: 0 }}>
          {t("api.aiPromptText")}
        </p>
        <div className="code-block">
          <div className="code-block-header">
            <span>agent-prompt.txt</span>
            <CopyButton text={agentPrompt} />
          </div>
          <pre>{agentPrompt}</pre>
        </div>
      </section>

      <div className="dashboard-grid">
        <section className="card" style={{ marginBottom: 0 }}>
          <h2>{t("api.quickStart")}</h2>
          <p className="hint-compact" style={{ marginTop: 0 }}>
            {t("api.quickStartText")}
          </p>
          <div className="code-block">
            <div className="code-block-header">
              <span>bootstrap.json</span>
              <CopyButton text={bootstrapBody} />
            </div>
            <pre>{bootstrapBody}</pre>
          </div>
          <div className="code-block">
            <div className="code-block-header">
              <span>curl</span>
              <CopyButton text={bootstrapCurl} />
            </div>
            <pre>{bootstrapCurl}</pre>
          </div>
        </section>

        <aside className="card card-muted" style={{ marginBottom: 0 }}>
          <h2>{t("api.userModel")}</h2>
          <ul className="concept-list">
            <li>
              <strong>{t("api.userModelUser")}</strong>
              <p className="hint-compact">{t("api.userModelUserText")}</p>
            </li>
            <li>
              <strong>{t("api.userModelServer")}</strong>
              <p className="hint-compact">{t("api.userModelServerText")}</p>
            </li>
            <li>
              <strong>{t("api.userModelRole")}</strong>
              <p className="hint-compact">{t("api.userModelRoleText")}</p>
            </li>
            <li>
              <strong>{t("api.userModelToken")}</strong>
              <p className="hint-compact">{t("api.userModelTokenText")}</p>
            </li>
          </ul>
        </aside>
      </div>

      <section className="card">
        <h2>{t("api.singleDocTitle")}</h2>
        <p className="hint-compact" style={{ marginTop: 0 }}>
          {t("api.singleDocText")}
        </p>
        <ol className="doc-steps">
          <li>{t("api.singleDocStep1")}</li>
          <li>{t("api.singleDocStep2")}</li>
          <li>{t("api.singleDocStep3")}</li>
        </ol>
        <div className="row cols-2">
          <div className="code-block">
            <div className="code-block-header">
              <span>read-one-doc.sh</span>
              <CopyButton text={singleDocReadCurl} />
            </div>
            <pre>{singleDocReadCurl}</pre>
          </div>
          <div className="code-block">
            <div className="code-block-header">
              <span>update-one-doc.json</span>
              <CopyButton text={singleDocUpdateBody} />
            </div>
            <pre>{singleDocUpdateBody}</pre>
          </div>
        </div>
        <div className="code-block">
          <div className="code-block-header">
            <span>update-one-doc.sh</span>
            <CopyButton text={singleDocUpdateCurl} />
          </div>
          <pre>{singleDocUpdateCurl}</pre>
        </div>
      </section>

      <section className="card">
        <h2>{t("api.privateMcp")}</h2>
        <p className="hint-compact" style={{ marginTop: 0 }}>
          {t("api.privateMcpText")}
        </p>
        <ul className="concept-list" style={{ marginTop: "0.85rem" }}>
          <li>
            <strong>{t("api.readOnlyTitle")}</strong>
            <p className="hint-compact">
              {t("api.readOnlyText")}
            </p>
          </li>
          <li>
            <strong>{t("api.editTitle")}</strong>
            <p className="hint-compact">
              {t("api.editText")}
            </p>
          </li>
        </ul>
        <div className="code-block">
          <div className="code-block-header">
            <span>mcp.json</span>
            <CopyButton text={privateMcpConfig} />
          </div>
          <pre>{privateMcpConfig}</pre>
        </div>
      </section>

      <section className="card">
        <div className="toolbar-inline" style={{ justifyContent: "space-between", marginBottom: "1rem" }}>
          <h2 style={{ marginBottom: 0 }}>{t("api.endpoints")}</h2>
          <a href="/api/reference" className="button-link secondary">
            {t("api.jsonReference")}
          </a>
        </div>
        <div className="endpoint-grid">
          {endpoints.map(endpoint => (
            <div key={`${endpoint.method}-${endpoint.path}`} className="endpoint-card">
              <div className="endpoint-card-head">
                <span className="method-pill" data-method={endpoint.method}>
                  {endpoint.method}
                </span>
                <code>{endpoint.path}</code>
              </div>
              <p className="hint-compact" style={{ marginBottom: 0 }}>
                {t(endpoint.noteKey)}
              </p>
              <dl className="endpoint-details">
                <div>
                  <dt>{t("api.endpointAuth")}</dt>
                  <dd>{endpoint.auth}</dd>
                </div>
                <div>
                  <dt>{t("api.endpointInput")}</dt>
                  <dd>{endpoint.input}</dd>
                </div>
                <div>
                  <dt>{t("api.endpointOutput")}</dt>
                  <dd>{endpoint.output}</dd>
                </div>
                <div>
                  <dt>{t("api.endpointAiUse")}</dt>
                  <dd>{endpoint.ai}</dd>
                </div>
              </dl>
            </div>
          ))}
        </div>
      </section>
    </main>
  );
}
