"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { DEFAULT_SERVER_SLUG } from "@/lib/team-constants";
import {
  persistActiveServerSlug,
  readActiveServerSlug,
} from "@/lib/server-context-storage";
import { useI18n } from "@/lib/i18n";

type SearchHit = {
  id: string;
  source_id: string;
  uri: string;
  path: string;
  title: string | null;
  snippet: string;
  rank: number;
};

function formatApiError(data: unknown): string {
  if (data && typeof data === "object" && "error" in data) {
    const o = data as { error?: string; hint?: string };
    return [o.error, o.hint].filter(Boolean).join(" - ");
  }
  return typeof data === "string" ? data : JSON.stringify(data);
}

function formatRank(rank: number): string {
  if (!Number.isFinite(rank)) {
    return "-";
  }
  return rank.toFixed(4);
}

export default function ChatPlaygroundPage() {
  const { t } = useI18n();
  const [q, setQ] = useState("deployment");
  const [sourceId, setSourceId] = useState("");
  const [serverSlug, setServerSlug] = useState(DEFAULT_SERVER_SLUG);
  const [limit, setLimit] = useState(10);
  const [hits, setHits] = useState<SearchHit[]>([]);
  const [raw, setRaw] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);
  const [elapsedMs, setElapsedMs] = useState<number | null>(null);

  useEffect(() => {
    setServerSlug(readActiveServerSlug(DEFAULT_SERVER_SLUG));
  }, []);

  const mcpUrl =
    process.env.NEXT_PUBLIC_MCP_HTTP_URL ?? "https://mcp.greenwhite.uz/mcp";

  const canSearch = useMemo(
    () => q.trim().length > 0 && serverSlug.trim().length > 0 && !loading,
    [q, serverSlug, loading]
  );

  const search = async () => {
    if (!canSearch) {
      return;
    }
    setLoading(true);
    setError(null);
    setHits([]);
    setRaw("");
    setSearched(true);
    const started = performance.now();
    try {
      const normalizedServer = serverSlug.trim();
      persistActiveServerSlug(normalizedServer);
      const params = new URLSearchParams({
        q: q.trim(),
        server: normalizedServer,
        limit: String(limit),
      });
      if (sourceId.trim()) {
        params.set("sourceId", sourceId.trim());
      }
      const r = await fetch(`/api/search?${params}`, { credentials: "include" });
      const text = await r.text();
      setRaw(text);
      let data: unknown;
      try {
        data = JSON.parse(text);
      } catch {
        data = text;
      }
      if (!r.ok) {
        throw new Error(formatApiError(data));
      }
      setHits(Array.isArray(data) ? (data as SearchHit[]) : []);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setElapsedMs(Math.round(performance.now() - started));
      setLoading(false);
    }
  };

  return (
    <main className="page page-wide">
      <div className="page-header">
        <h1>{t("chat.title")}</h1>
        <p>{t("chat.subtitle")}</p>
      </div>

      <div className="dashboard-grid">
        <section className="card" style={{ marginBottom: 0 }}>
          <h2>{t("chat.queryPanel")}</h2>
          <div className="row cols-2">
            <div>
              <label>{t("chat.queryLabel")}</label>
              <input
                value={q}
                onChange={e => setQ(e.target.value)}
                onKeyDown={e => {
                  if (e.key === "Enter") {
                    void search();
                  }
                }}
                placeholder={t("chat.queryPlaceholder")}
              />
            </div>
            <div>
              <label>{t("chat.serverSlug")}</label>
              <input
                value={serverSlug}
                onChange={e => setServerSlug(e.target.value)}
                onBlur={() => persistActiveServerSlug(serverSlug.trim() || DEFAULT_SERVER_SLUG)}
                placeholder="default"
              />
            </div>
          </div>
          <div className="row cols-2">
            <div>
              <label>{t("chat.sourceId")} ({t("common.optional")})</label>
              <input
                value={sourceId}
                onChange={e => setSourceId(e.target.value)}
                placeholder="uuid"
              />
            </div>
            <div>
              <label>{t("chat.limit")}</label>
              <select value={limit} onChange={e => setLimit(Number(e.target.value))}>
                <option value={5}>5</option>
                <option value={10}>10</option>
                <option value={20}>20</option>
                <option value={50}>50</option>
              </select>
            </div>
          </div>
          <div className="toolbar-inline">
            <button type="button" disabled={!canSearch} onClick={() => void search()}>
              {loading ? t("chat.searching") : t("chat.search")}
            </button>
            {elapsedMs !== null ? (
              <span className="muted" style={{ fontSize: "0.84rem" }}>
                {elapsedMs} ms
              </span>
            ) : null}
          </div>
        </section>

        <aside className="card card-muted" style={{ marginBottom: 0 }}>
          <h2>{t("chat.agentConnection")}</h2>
          <p className="hint-compact" style={{ marginTop: 0 }}>
            MCP URL: <code>{mcpUrl}</code>
          </p>
          <p className="hint-compact">
            <Link href="/guide">{t("chat.guide")}</Link> /{" "}
            <Link href="/admin">{t("chat.serverPages")}</Link>. {t("chat.agentHelp")}
          </p>
        </aside>
      </div>

      {error ? <div className="alert alert-error">{error}</div> : null}

      <section className="card">
        <div className="toolbar-inline" style={{ justifyContent: "space-between" }}>
          <h2 style={{ marginBottom: 0 }}>{t("chat.results")}</h2>
          {searched ? (
            <span className="pill pill-public">
              {hits.length} / {limit}
            </span>
          ) : null}
        </div>

        {loading ? (
          <div style={{ display: "grid", gap: "0.7rem", marginTop: "1rem" }}>
            <div className="skeleton-line" style={{ width: "72%" }} />
            <div className="skeleton-line" style={{ width: "92%" }} />
            <div className="skeleton-line" style={{ width: "54%" }} />
          </div>
        ) : hits.length > 0 ? (
          <ul className="result-list" style={{ marginTop: "1rem" }}>
            {hits.map(hit => (
              <li key={hit.id} className="result-item">
                <div className="result-item-head">
                  <h3 className="result-title">{hit.title || hit.path}</h3>
                  <code className="result-path">{hit.path}</code>
                </div>
                <p className="result-snippet">{hit.snippet || t("chat.noSnippet")}</p>
                <div className="result-meta">
                  <span className="pill">rank {formatRank(hit.rank)}</span>
                  <span className="pill">{hit.source_id.slice(0, 8)}</span>
                  <code className="catalog-row-slug">{hit.uri}</code>
                </div>
              </li>
            ))}
          </ul>
        ) : searched && !error ? (
          <div className="empty-state" style={{ marginTop: "1rem" }}>
            <p>{t("chat.noResults")}</p>
          </div>
        ) : (
          <p className="muted" style={{ marginBottom: 0 }}>
            {t("chat.initial")}
          </p>
        )}

        {raw ? (
          <details className="tech-block">
            <summary>{t("chat.jsonResponse")}</summary>
            <pre className="raw">{raw}</pre>
          </details>
        ) : null}
      </section>
    </main>
  );
}
