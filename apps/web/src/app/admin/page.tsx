"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { CopyButton } from "@/components/CopyButton";
import { useI18n } from "@/lib/i18n";

type ServerRow = {
  id: string;
  slug: string;
  display_name: string;
  is_published?: boolean;
  owner_user_id?: string | null;
};

type DbStatus = {
  ok: boolean;
  databasePath?: string;
  error?: string;
  hint?: string;
  code?: string;
};

type Me = { id: string; username: string } | null;
type ServerFilter = "all" | "mine" | "shared" | "public";

function formatApiError(data: unknown): string {
  if (data && typeof data === "object" && "error" in data) {
    const o = data as { error?: string; hint?: string };
    return [o.error, o.hint].filter(Boolean).join(" - ");
  }
  return JSON.stringify(data);
}

function normalizeSlug(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .replace(/-{2,}/g, "-");
}

const MIGRATE_CMD = "npm run db:migrate";

const jsonFetch = (input: RequestInfo | URL, init?: RequestInit) =>
  fetch(input, { ...init, credentials: "include" });

export default function AdminServersHubPage() {
  const { t } = useI18n();
  const router = useRouter();
  const [servers, setServers] = useState<ServerRow[]>([]);
  const [dbStatus, setDbStatus] = useState<DbStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [me, setMe] = useState<Me | undefined>(undefined);
  const [busy, setBusy] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [newServerSlug, setNewServerSlug] = useState("");
  const [newServerName, setNewServerName] = useState("");
  const [serverFilter, setServerFilter] = useState<ServerFilter>("all");

  const loadMe = useCallback(async () => {
    const r = await jsonFetch("/api/auth/me");
    const data = (await r.json()) as { user: Me };
    setMe(data.user);
  }, []);

  const loadServers = async () => {
    const r = await jsonFetch("/api/servers");
    const data: unknown = await r.json();
    if (!r.ok) {
      setError(formatApiError(data));
      setServers([]);
      return;
    }
    setServers(Array.isArray(data) ? (data as ServerRow[]) : []);
  };

  const loadDb = async () => {
    const statusRes = await jsonFetch("/api/db-status");
    const status = (await statusRes.json()) as DbStatus;
    setDbStatus(status);
  };

  const load = async () => {
    setError(null);
    setLoading(true);
    try {
      await Promise.all([loadDb(), loadServers(), loadMe()]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const logout = async () => {
    await jsonFetch("/api/auth/logout", { method: "POST" });
    setMe(null);
    await loadServers();
  };

  const createServer = async () => {
    const slug = normalizeSlug(newServerSlug);
    if (!slug) {
      return;
    }
    setBusy("server");
    setError(null);
    setNotice(null);
    try {
      const r = await jsonFetch("/api/servers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          slug,
          displayName: newServerName.trim(),
        }),
      });
      const data: unknown = await r.json();
      if (!r.ok) {
        throw new Error(formatApiError(data));
      }
      setNotice(`${t("admin.newServer")}: ${t("common.create")}`);
      setNewServerSlug("");
      setNewServerName("");
      await loadServers();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  };

  const dbReady = dbStatus?.ok === true;
  const loggedIn = me != null;
  const publishedCount = servers.filter(t => t.is_published !== false).length;
  const privateCount = servers.length - publishedCount;
  const mineCount = me ? servers.filter(t => t.owner_user_id === me.id).length : 0;
  const sharedCount = me
    ? servers.filter(t => t.is_published === false && t.owner_user_id !== me.id).length
    : 0;
  const normalizedSlug = normalizeSlug(newServerSlug);
  const filteredServers = servers.filter(t => {
    if (serverFilter === "mine") {
      return Boolean(me && t.owner_user_id === me.id);
    }
    if (serverFilter === "shared") {
      return Boolean(me && t.is_published === false && t.owner_user_id !== me.id);
    }
    if (serverFilter === "public") {
      return t.is_published !== false;
    }
    return true;
  });

  return (
    <main className="page page-wide">
      <div className="admin-toolbar">
        <div className="page-header" style={{ marginBottom: 0 }}>
          <h1 style={{ marginBottom: "0.25rem" }}>{t("admin.title")}</h1>
          <p className="muted" style={{ fontSize: "0.88rem", maxWidth: "42ch" }}>
            {t("admin.subtitle")}
            <br />
            <Link href="/guide">{t("admin.guide")}</Link>
          </p>
        </div>
        <div className="toolbar-inline">
          {me === undefined ? (
            <span className="muted" style={{ fontSize: "0.88rem" }}>
              {t("common.loading")}
            </span>
          ) : me ? (
            <>
              <span style={{ fontSize: "0.9rem", color: "var(--fg-soft)" }}>{me.username}</span>
              <button type="button" className="secondary btn-sm" onClick={() => void logout()}>
                {t("nav.logout")}
              </button>
            </>
          ) : (
            <Link href="/login?next=/admin" className="btn btn-primary btn-sm">
              {t("nav.login")}
            </Link>
          )}
        </div>
      </div>

      {dbStatus && !dbStatus.ok ? (
        <div className="alert alert-setup">
          <strong>{t("admin.dbTitle")}.</strong> {t("admin.migration")}:
          <div className="code-block" style={{ marginTop: "0.65rem", marginBottom: "0.5rem" }}>
            <div className="code-block-header">
              <span>{t("admin.terminal")}</span>
              <CopyButton text={MIGRATE_CMD} />
            </div>
            <pre style={{ margin: 0 }}>{MIGRATE_CMD}</pre>
          </div>
          {dbStatus.databasePath ? (
            <p className="muted" style={{ marginBottom: 0, fontSize: "0.85rem" }}>
              <code>{dbStatus.databasePath}</code>
            </p>
          ) : null}
          <p style={{ marginTop: "0.65rem", marginBottom: 0 }}>
            <button type="button" className="secondary btn-sm" onClick={() => void load()}>
              {t("common.refresh")}
            </button>
          </p>
        </div>
      ) : null}

      {notice ? <div className="alert alert-success">{notice}</div> : null}
      {error ? <div className="alert alert-error">{error}</div> : null}

      <div className="stat-grid">
        <div className="stat-card">
          <p className="stat-label">{t("admin.total")}</p>
          <p className="stat-value">{loading ? "-" : servers.length}</p>
          <p className="stat-help">{t("admin.visibleList")}</p>
        </div>
        <div className="stat-card">
          <p className="stat-label">{t("admin.mine")}</p>
          <p className="stat-value">{loading ? "-" : mineCount}</p>
          <p className="stat-help">{t("admin.asOwner")}</p>
        </div>
        <div className="stat-card">
          <p className="stat-label">{t("admin.shared")}</p>
          <p className="stat-value">{loading ? "-" : sharedCount}</p>
          <p className="stat-help">{t("admin.sharedHelp")}</p>
        </div>
      </div>

      {loggedIn ? (
        <div className="card card-muted">
          <h2>{t("admin.apiCardTitle")}</h2>
          <p className="hint-compact" style={{ marginTop: 0 }}>
            <Link href="/api-docs">{t("home.apiDocs")}</Link>. {t("admin.apiCardText")}
          </p>
        </div>
      ) : null}

      <div className="card card-muted">
        <h2>{t("admin.newServer")}</h2>
        <div className="row cols-2">
          <div>
            <label>{t("admin.slug")}</label>
            <input
              value={newServerSlug}
              onChange={e => setNewServerSlug(e.target.value)}
              onBlur={() => setNewServerSlug(normalizedSlug)}
              placeholder="frontend"
              autoComplete="off"
            />
            {newServerSlug && normalizedSlug !== newServerSlug ? (
              <p className="hint-compact">
                {t("admin.slugPreview")}: <code>{normalizedSlug}</code>
              </p>
            ) : null}
          </div>
          <div>
            <label>{t("admin.displayName")}</label>
            <input
              value={newServerName}
              onChange={e => setNewServerName(e.target.value)}
              placeholder="Frontend"
            />
          </div>
        </div>
        <button
          type="button"
          disabled={busy !== null || !dbReady || !normalizedSlug || !newServerName.trim() || !loggedIn}
          onClick={() => void createServer()}
        >
          {busy === "server" ? "..." : t("admin.add")}
        </button>
        {!loggedIn && dbReady ? (
          <p className="hint-compact">
            <Link href="/login?next=/admin">{t("nav.login")}</Link> {t("admin.loginRequired")}
          </p>
        ) : null}
      </div>

      <section className="public-catalog" style={{ marginTop: "1.25rem" }}>
        <div className="toolbar-inline" style={{ justifyContent: "space-between", marginBottom: "0.65rem" }}>
          <h2 className="public-catalog-title" style={{ margin: 0 }}>
            {t("admin.list")}
          </h2>
          <div className="toolbar-inline">
            <div className="segment-control" aria-label={t("admin.filterAria")}>
              <button
                type="button"
                data-active={serverFilter === "all" ? "true" : "false"}
                onClick={() => setServerFilter("all")}
              >
                {t("admin.filterAll")}
              </button>
              <button
                type="button"
                data-active={serverFilter === "mine" ? "true" : "false"}
                onClick={() => setServerFilter("mine")}
                disabled={!me}
              >
                {t("admin.filterMine")}
              </button>
              <button
                type="button"
                data-active={serverFilter === "shared" ? "true" : "false"}
                onClick={() => setServerFilter("shared")}
                disabled={!me}
              >
                {t("admin.filterShared")}
              </button>
              <button
                type="button"
                data-active={serverFilter === "public" ? "true" : "false"}
                onClick={() => setServerFilter("public")}
              >
                {t("admin.filterPublic")}
              </button>
            </div>
            <button type="button" className="secondary btn-sm" disabled={loading} onClick={() => void load()}>
              {t("common.refresh")}
            </button>
          </div>
        </div>
        {loading ? (
          <div style={{ display: "grid", gap: "0.7rem" }}>
            <div className="skeleton-line" style={{ width: "80%" }} />
            <div className="skeleton-line" style={{ width: "65%" }} />
          </div>
        ) : filteredServers.length === 0 && dbReady ? (
          <div className="empty-state">
            <p>
              {servers.length === 0
                ? t("admin.empty")
                : t("admin.emptyFilter")}
            </p>
          </div>
        ) : (
          <ul className="catalog-list">
            {filteredServers.map(server => {
              const role =
                me && server.owner_user_id === me.id
                  ? "owner"
                  : server.is_published === false
                    ? "editor"
                    : "reader";
              return (
                <li
                  key={server.id}
                  className="catalog-row"
                  role="link"
                  tabIndex={0}
                  style={{ cursor: "pointer" }}
                  onClick={() => router.push(`/admin/servers/${encodeURIComponent(server.slug)}`)}
                  onKeyDown={e => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      router.push(`/admin/servers/${encodeURIComponent(server.slug)}`);
                    }
                  }}
                >
                  <div className="catalog-row-main">
                    <span className="catalog-row-name">{server.display_name}</span>
                    <span className="toolbar-inline" style={{ marginTop: "0.2rem" }}>
                      <code className="catalog-row-slug" style={{ marginRight: "0.35rem" }}>
                        {server.slug}
                      </code>
                      {server.is_published === false ? (
                        <span className="pill pill-private">{t("common.private")}</span>
                      ) : (
                        <span className="pill pill-public">{t("common.public")}</span>
                      )}
                      <span className="pill">
                        {role === "owner"
                          ? t("common.owner")
                          : role === "editor"
                            ? t("common.editor")
                            : t("common.reader")}
                      </span>
                    </span>
                  </div>
                  <Link
                    href={`/admin/servers/${encodeURIComponent(server.slug)}`}
                    className="btn btn-primary btn-sm"
                    onClick={e => e.stopPropagation()}
                  >
                  {t("common.open")}
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </main>
  );
}
