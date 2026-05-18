"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { localeForLanguage, useI18n } from "@/lib/i18n";

type ToolCall = {
  id: number;
  tool_name: string;
  ok: boolean;
  duration_ms: number | null;
  created_at: string;
  error: string | null;
};

type SyncRun = {
  id: number;
  source_id: string;
  status: string;
  message: string | null;
  started_at: string;
  finished_at: string | null;
};

function formatDate(value: string | null, locale: string): string {
  if (!value) {
    return "-";
  }
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) {
    return "-";
  }
  return d.toLocaleString(locale, {
    month: "short",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function durationMs(started: string, finished: string | null): string {
  if (!finished) {
    return "-";
  }
  const a = new Date(started).getTime();
  const b = new Date(finished).getTime();
  if (!Number.isFinite(a) || !Number.isFinite(b) || b < a) {
    return "-";
  }
  return `${b - a} ms`;
}

export default function ObservabilityPage() {
  const { language, t } = useI18n();
  const [tools, setTools] = useState<ToolCall[]>([]);
  const [syncs, setSyncs] = useState<SyncRun[]>([]);
  const [err, setErr] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);

  const metrics = useMemo(() => {
    const successful = tools.filter(t => t.ok).length;
    const durations = tools
      .map(t => t.duration_ms)
      .filter((v): v is number => typeof v === "number");
    const avg =
      durations.length > 0
        ? Math.round(durations.reduce((sum, n) => sum + n, 0) / durations.length)
        : null;
    const successRate = tools.length > 0 ? Math.round((successful / tools.length) * 100) : null;
    return {
      avg,
      successRate,
      lastSync: syncs[0] ?? null,
    };
  }, [tools, syncs]);

  const load = async () => {
    setErr(null);
    setLoading(true);
    try {
      const [toolRes, syncRes] = await Promise.all([
        fetch("/api/observability/tool-calls", { cache: "no-store" }),
        fetch("/api/observability/sync-runs", { cache: "no-store" }),
      ]);
      const [toolJson, syncJson] = await Promise.all([toolRes.json(), syncRes.json()]);
      if (!toolRes.ok || !syncRes.ok) {
        const msg =
          (toolJson && typeof toolJson === "object" && "error" in toolJson
            ? String((toolJson as { error?: string }).error)
            : null) ||
          (syncJson && typeof syncJson === "object" && "error" in syncJson
            ? String((syncJson as { error?: string }).error)
            : null) ||
          t("observability.loadError");
        throw new Error(msg);
      }
      setTools(Array.isArray(toolJson) ? (toolJson as ToolCall[]) : []);
      setSyncs(Array.isArray(syncJson) ? (syncJson as SyncRun[]) : []);
      setLastUpdated(new Date());
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
    const id = setInterval(() => {
      if (document.visibilityState === "visible") {
        void load();
      }
    }, 10_000);
    return () => clearInterval(id);
  }, []);
  const locale = localeForLanguage(language);

  return (
    <main className="page page-wide">
      <div className="admin-toolbar">
        <div className="page-header" style={{ marginBottom: 0 }}>
          <h1>{t("observability.title")}</h1>
          <p>{t("observability.subtitle")}</p>
        </div>
        <div className="toolbar-inline">
          {lastUpdated ? (
            <span className="muted" style={{ fontSize: "0.84rem" }}>
              {formatDate(lastUpdated.toISOString(), locale)}
            </span>
          ) : null}
          <button type="button" className="secondary btn-sm" disabled={loading} onClick={() => void load()}>
            {loading ? t("common.refreshing") : t("common.refresh")}
          </button>
        </div>
      </div>

      {err ? <div className="alert alert-error">{err}</div> : null}

      <div className="stat-grid">
        <div className="stat-card">
          <p className="stat-label">{t("observability.toolRecords")}</p>
          <p className="stat-value">{tools.length}</p>
          <p className="stat-help">{t("observability.last100")}</p>
        </div>
        <div className="stat-card">
          <p className="stat-label">{t("observability.successRate")}</p>
          <p className="stat-value">{metrics.successRate === null ? "-" : `${metrics.successRate}%`}</p>
          <p className="stat-help">{t("observability.successHelp")}</p>
        </div>
        <div className="stat-card">
          <p className="stat-label">{t("observability.avgLatency")}</p>
          <p className="stat-value">{metrics.avg === null ? "-" : `${metrics.avg} ms`}</p>
          <p className="stat-help">{t("observability.avgLatencyHelp")}</p>
        </div>
      </div>

      <section className="card">
        <div className="toolbar-inline" style={{ justifyContent: "space-between" }}>
          <h2 style={{ marginBottom: 0 }}>{t("observability.toolCalls")}</h2>
          {loading ? <span className="muted">{t("common.loading")}</span> : null}
        </div>
        {tools.length === 0 && !loading ? (
          <div className="empty-state" style={{ marginTop: "1rem" }}>
            <p>{t("observability.noToolCalls")}</p>
          </div>
        ) : (
          <div className="table-wrap" style={{ marginTop: "1rem" }}>
            <table className="data-table">
              <thead>
                <tr>
                  <th>{t("common.time")}</th>
                  <th>Tool</th>
                  <th>{t("common.status")}</th>
                  <th>{t("observability.latency")}</th>
                  <th>{t("common.error")}</th>
                </tr>
              </thead>
              <tbody>
                {tools.map(row => (
                  <tr key={row.id}>
                    <td>{formatDate(row.created_at, locale)}</td>
                    <td><code>{row.tool_name}</code></td>
                    <td>
                      <span className="status-dot" data-status={row.ok ? "ok" : "error"}>
                        {row.ok ? t("common.ok") : t("common.failed")}
                      </span>
                    </td>
                    <td>{row.duration_ms === null ? "-" : `${row.duration_ms} ms`}</td>
                    <td>{row.error || "-"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="card">
        <div className="toolbar-inline" style={{ justifyContent: "space-between" }}>
          <h2 style={{ marginBottom: 0 }}>{t("observability.syncRuns")}</h2>
          {metrics.lastSync ? (
            <span className="pill">{metrics.lastSync.status}</span>
          ) : null}
        </div>
        {syncs.length === 0 && !loading ? (
          <div className="empty-state" style={{ marginTop: "1rem" }}>
            <p>{t("observability.noSyncRuns")}</p>
          </div>
        ) : (
          <div className="table-wrap" style={{ marginTop: "1rem" }}>
            <table className="data-table">
              <thead>
                <tr>
                  <th>{t("observability.started")}</th>
                  <th>{t("common.source")}</th>
                  <th>{t("common.status")}</th>
                  <th>{t("observability.duration")}</th>
                  <th>{t("common.message")}</th>
                </tr>
              </thead>
              <tbody>
                {syncs.map(row => (
                  <tr key={row.id}>
                    <td>{formatDate(row.started_at, locale)}</td>
                    <td><code>{row.source_id.slice(0, 8)}</code></td>
                    <td>
                      <span className="status-dot" data-status={row.status}>
                        {row.status}
                      </span>
                    </td>
                    <td>{durationMs(row.started_at, row.finished_at)}</td>
                    <td>{row.message || "-"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <p className="muted">
        <Link href="/guide">{t("guide.title")}</Link> - {t("observability.footer")}
      </p>
    </main>
  );
}
