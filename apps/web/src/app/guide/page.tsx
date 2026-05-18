"use client";

import Link from "next/link";
import { CopyButton } from "@/components/CopyButton";
import { useI18n } from "@/lib/i18n";

export default function GuidePage() {
  const { t } = useI18n();
  const mcpBase =
    process.env.NEXT_PUBLIC_MCP_HTTP_URL ?? "https://mcp.greenwhite.uz/mcp";
  const sep = mcpBase.includes("?") ? "&" : "?";
  const exampleUrl = `${mcpBase}${sep}server=default`;

  const publicConfig = `{
  "mcpServers": {
    "server-knowledge-default": {
      "type": "streamable-http",
      "url": "${exampleUrl}"
    }
  }
}`;

  const privateConfig = `{
  "mcpServers": {
    "server-knowledge-default": {
      "type": "streamable-http",
      "url": "${exampleUrl}",
      "headers": {
        "Authorization": "Bearer mcp_REPLACE_ME"
      }
    }
  }
}`;

  const techSnippet = `npm install
npm run db:migrate
npm run dev:mcp`;

  return (
    <main className="page page-wide">
      <div className="page-header">
        <h1>{t("guide.title")}</h1>
        <p className="muted">{t("guide.subtitle")}</p>
      </div>

      <div className="dashboard-grid">
        <section className="card" style={{ marginBottom: 0 }}>
          <h2>{t("guide.publicMcp")}</h2>
          <p className="hint-compact" style={{ marginTop: 0 }}>
            {t("guide.publicMcpText")}
          </p>
          <div className="mcp-url-row">
            <code>{exampleUrl}</code>
            <CopyButton text={exampleUrl} />
          </div>
          <div className="code-block">
            <div className="code-block-header">
              <span>mcp.json</span>
              <CopyButton text={publicConfig} />
            </div>
            <pre>{publicConfig}</pre>
          </div>
        </section>

        <aside className="card card-muted" style={{ marginBottom: 0 }}>
          <h2>{t("guide.privateMcp")}</h2>
          <p className="hint-compact" style={{ marginTop: 0 }}>
            {t("guide.privateMcpText")} <Link href="/api-docs">{t("nav.api")}</Link>.
          </p>
          <div className="code-block">
            <div className="code-block-header">
              <span>mcp.json + Authorization</span>
              <CopyButton text={privateConfig} />
            </div>
            <pre>{privateConfig}</pre>
          </div>
        </aside>
      </div>

      <section className="card">
        <h2>{t("guide.workflowTitle")}</h2>
        <p className="hint-compact" style={{ marginTop: 0 }}>
          {t("guide.workflowText")}
        </p>
        <ol className="guide-workflow">
          <li>
            <strong>{t("guide.workflowServer")}</strong>
            <span>{t("guide.workflowServerText")}</span>
          </li>
          <li>
            <strong>{t("guide.workflowSource")}</strong>
            <span>{t("guide.workflowSourceText")}</span>
          </li>
          <li>
            <strong>{t("guide.workflowDocs")}</strong>
            <span>{t("guide.workflowDocsText")}</span>
          </li>
          <li>
            <strong>{t("guide.workflowConnect")}</strong>
            <span>{t("guide.workflowConnectText")}</span>
          </li>
          <li>
            <strong>{t("guide.workflowVerify")}</strong>
            <span>{t("guide.workflowVerifyText")}</span>
          </li>
        </ol>
      </section>

      <section className="card">
        <h2>{t("guide.concepts")}</h2>
        <ul className="concept-list">
          <li>
            <strong>{t("guide.userLabel")}</strong>
            <p className="hint-compact">{t("guide.userConcept")}</p>
          </li>
          <li>
            <strong>{t("guide.serverLabel")}</strong>
            <p className="hint-compact">{t("guide.serverConcept")}</p>
          </li>
          <li>
            <strong>{t("guide.sourceLabel")}</strong>
            <p className="hint-compact">{t("guide.sourceConcept")}</p>
          </li>
          <li>
            <strong>{t("guide.aiLabel")}</strong>
            <p className="hint-compact">{t("guide.aiConcept")}</p>
          </li>
          <li>
            <strong>{t("guide.mcpToolsLabel")}</strong>
            <p className="hint-compact">{t("guide.mcpToolsText")}</p>
          </li>
        </ul>
      </section>

      <section className="card">
        <h2>{t("nav.api")}</h2>
        <p className="hint-compact" style={{ marginTop: 0 }}>
          {t("guide.apiText")}
        </p>
        <div className="split-actions">
          <Link href="/api-docs" className="btn btn-primary">
            {t("home.apiDocs")}
          </Link>
          <a href="/api/reference" className="btn btn-secondary">
            {t("api.jsonReference")}
          </a>
          <Link href="/chat" className="btn btn-ghost">
            {t("home.testSearch")}
          </Link>
        </div>
      </section>

      <details className="tech-block">
        <summary>{t("guide.localRun")}</summary>
        <div className="code-block" style={{ marginTop: "0.75rem" }}>
          <div className="code-block-header">
            <span>{t("guide.localRun")}</span>
            <CopyButton text={techSnippet} />
          </div>
          <pre style={{ margin: 0 }}>{techSnippet}</pre>
        </div>
        <p className="hint-compact" style={{ marginBottom: 0 }}>
          {t("guide.localRunHelp")}
        </p>
      </details>
    </main>
  );
}
