"use client";

import Link from "next/link";
import { useI18n } from "@/lib/i18n";

type PublicServer = { slug: string; display_name: string };

export function HomePageClient({ publicServers }: { publicServers: PublicServer[] }) {
  const { t } = useI18n();

  return (
    <main className="page page-wide home-page">
      <section className="dashboard-grid home-hero-grid">
        <div className="home-left-stack">
          <div className="hero">
            <p className="badge" style={{ marginBottom: "0.65rem" }}>
              {t("home.badge")}
            </p>
            <h1>{t("brand.name")}</h1>
            <p className="hero-lead">{t("home.lead")}</p>
            <div className="hero-actions">
              <Link href="/admin" className="btn btn-primary">
                {t("home.manageServers")}
              </Link>
              <Link href="/chat" className="btn btn-secondary">
                {t("home.testSearch")}
              </Link>
              <Link href="/api-docs" className="btn btn-ghost">
                {t("home.apiDocs")}
              </Link>
            </div>
          </div>

          <div className="home-metric-row" aria-label={t("home.publicServers")}>
            <div className="home-metric-card">
              <p>{t("home.publicServers")}</p>
              <strong>{publicServers.length}</strong>
              <span>{t("home.publicCatalog")}</span>
            </div>
            <div className="home-metric-card">
              <p>{t("home.transport")}</p>
              <strong>HTTP</strong>
              <span>{t("home.transportHelp")}</span>
            </div>
            <div className="home-metric-card">
              <p>{t("home.content")}</p>
              <strong>Markdown</strong>
              <span>{t("home.contentHelp")}</span>
            </div>
          </div>

          <div className="home-route-board">
            <div className="home-route-board-head">
              <div>
                <p className="section-kicker">{t("home.workspaceEyebrow")}</p>
                <h2>{t("home.workspaceTitle")}</h2>
              </div>
              <span className="status-dot" data-status="ok">{t("home.workspaceReady")}</span>
            </div>
            <div className="home-route-grid">
              <div className="home-route-item">
                <span>{t("home.endpointCard")}</span>
                <code>/mcp?server=slug</code>
              </div>
              <div className="home-route-item">
                <span>{t("home.privateCard")}</span>
                <code>Bearer token</code>
              </div>
              <div className="home-route-item">
                <span>{t("home.bootstrapCard")}</span>
                <code>/api/ai/bootstrap</code>
              </div>
            </div>
            <div className="home-flow-line" aria-hidden="true">
              <span>{t("home.flowServer")}</span>
              <span>{t("home.flowDocs")}</span>
              <span>{t("home.flowIndex")}</span>
              <span>{t("home.flowTools")}</span>
            </div>
          </div>
        </div>

        <aside className="home-command-panel">
          <div className="command-panel-head">
            <span className="status-dot" data-status="ok">{t("home.statusOnline")}</span>
            <span className="command-panel-rate">24ms</span>
          </div>
          <div className="signal-map" aria-hidden="true">
            <span className="signal-line signal-line-a" />
            <span className="signal-line signal-line-b" />
            <span className="signal-line signal-line-c" />
            <span className="signal-node signal-node-a">AI</span>
            <span className="signal-node signal-node-b">API</span>
            <span className="signal-node signal-node-c">MCP</span>
            <span className="signal-node signal-node-d">KB</span>
          </div>
          <div className="command-stream" aria-hidden="true">
            <span>search_docs</span>
            <span>get_doc</span>
            <span>admin_create_source</span>
            <span>sync_docs</span>
          </div>
          <h2>{t("home.quickFlow")}</h2>
          <div className="steps" style={{ gap: "0.85rem" }}>
            {[
              [t("home.step1Title"), t("home.step1Text")],
              [t("home.step2Title"), t("home.step2Text")],
              [t("home.step3Title"), t("home.step3Text")],
              [t("home.step4Title"), t("home.step4Text")],
            ].map(([title, text], index) => (
              <div className="step" key={title}>
                <span className="step-num">{index + 1}</span>
                <div className="step-body">
                  <h3>{title}</h3>
                  <p>{text}</p>
                </div>
              </div>
            ))}
          </div>
        </aside>
      </section>

      <section className="public-catalog" aria-label={t("home.publicServers")}>
        <div className="toolbar-inline" style={{ justifyContent: "space-between", marginBottom: "0.65rem" }}>
          <h2 className="public-catalog-title" style={{ margin: 0 }}>
            {t("home.publicServers")}
          </h2>
          <Link href="/admin" className="button-link secondary">
            {t("home.viewAll")}
          </Link>
        </div>
        {publicServers.length > 0 ? (
          <ul className="catalog-list">
            {publicServers.map(s => (
              <li key={s.slug} className="catalog-row">
                <div className="catalog-row-main">
                  <span className="catalog-row-name">{s.display_name}</span>
                  <code className="catalog-row-slug">{s.slug}</code>
                </div>
                <div className="toolbar-inline">
                  <Link
                    href={`/admin/servers/${encodeURIComponent(s.slug)}`}
                    className="btn btn-primary btn-sm"
                  >
                    {t("common.open")}
                  </Link>
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <div className="empty-state">
            <p>{t("home.noPublic")}</p>
          </div>
        )}
      </section>
    </main>
  );
}
