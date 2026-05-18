"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { McpServerConnectCard } from "@/components/McpServerConnectCard";
import { persistActiveServerSlug } from "@/lib/server-context-storage";
import { useI18n } from "@/lib/i18n";

type Source = {
  id: string;
  name: string;
  type: string;
  tags: string[];
};

type ServerRow = {
  id: string;
  slug: string;
  display_name: string;
  is_published?: boolean;
  owner_user_id?: string | null;
};

type Me = { id: string; username: string } | null;

type MembersPayload = {
  owner: { id: string; username: string } | null;
  editors: { user_id: string; username: string }[];
};

type AuditEvent = {
  id: number;
  kind: string;
  actor: string | null;
  payload: Record<string, unknown>;
  created_at: string;
};

type ServerTab = "sources" | "settings" | "guide";

function formatApiError(data: unknown): string {
  if (data && typeof data === "object" && "error" in data) {
    const o = data as { error?: string; hint?: string };
    return [o.error, o.hint].filter(Boolean).join(" - ");
  }
  return JSON.stringify(data);
}

function shortId(id: string): string {
  return id.length > 12 ? `${id.slice(0, 8)}...` : id;
}

function splitComma(s: string): string[] {
  return s
    .split(/[,;\n]+/)
    .map(x => x.trim())
    .filter(Boolean);
}

const api = (input: RequestInfo | URL, init?: RequestInit) =>
  fetch(input, { ...init, credentials: "include" });

export default function AdminServerWorkspacePage() {
  const params = useParams();
  const router = useRouter();
  const { t } = useI18n();
  const slugParam = typeof params.slug === "string" ? params.slug : "";
  const [serverLabel, setServerLabel] = useState("");
  const [sources, setSources] = useState<Source[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [me, setMe] = useState<Me | undefined>(undefined);
  const [serverMeta, setServerMeta] = useState<ServerRow | null>(null);
  const [members, setMembers] = useState<MembersPayload | null>(null);
  const [inviteUsername, setInviteUsername] = useState("");
  const [auditEvents, setAuditEvents] = useState<AuditEvent[]>([]);
  const [sourceName, setSourceName] = useState(t("server.presetTeamRules"));
  const [sourceTags, setSourceTags] = useState("docs");
  const [activeTab, setActiveTab] = useState<ServerTab>("sources");
  const [sourceModalOpen, setSourceModalOpen] = useState(false);
  const [sourceRenameTarget, setSourceRenameTarget] = useState<Source | null>(null);
  const [sourceRenameName, setSourceRenameName] = useState("");

  const headers = useCallback((): HeadersInit => {
    return {
      "Content-Type": "application/json",
      "x-server-slug": slugParam,
      "x-team-slug": slugParam,
    };
  }, [slugParam]);

  useEffect(() => {
    persistActiveServerSlug(slugParam);
  }, [slugParam]);

  const loadMembers = useCallback(async () => {
    if (!slugParam) {
      return;
    }
    const r = await api(`/api/servers/${encodeURIComponent(slugParam)}/members`);
    const data: unknown = await r.json();
    if (!r.ok) {
      setMembers(null);
      return;
    }
    setMembers(data as MembersPayload);
  }, [slugParam]);

  const loadAudit = useCallback(async () => {
    if (!slugParam) {
      return;
    }
    const r = await api(`/api/audit-log?server=${encodeURIComponent(slugParam)}&limit=30`);
    const data: unknown = await r.json();
    setAuditEvents(r.ok && Array.isArray(data) ? (data as AuditEvent[]) : []);
  }, [slugParam]);

  const load = async () => {
    setError(null);
    const meRes = await api("/api/auth/me");
    const meJson = (await meRes.json()) as { user: Me };
    setMe(meJson.user);

    const [serversRes, srcRes] = await Promise.all([
      api("/api/servers"),
      api("/api/sources", {
        headers: { "x-server-slug": slugParam, "x-team-slug": slugParam },
      }),
    ]);
    const serversData: unknown = await serversRes.json();
    if (serversRes.ok && Array.isArray(serversData)) {
      const rows = serversData as ServerRow[];
      const t = rows.find(x => x.slug === slugParam);
      setServerLabel(t?.display_name ?? slugParam);
      setServerMeta(t ?? null);
    } else {
      setServerLabel(slugParam);
      setServerMeta(null);
    }

    const srcData: unknown = await srcRes.json();
    if (!srcRes.ok) {
      setError(formatApiError(srcData));
      setSources([]);
      return;
    }
    if (!Array.isArray(srcData)) {
      setSources([]);
      return;
    }
    setSources(srcData as Source[]);
    await loadMembers();
    await loadAudit();
  };

  useEffect(() => {
    if (slugParam) {
      void load();
    }
  }, [slugParam]);

  const sync = async (id: string) => {
    setBusy(id);
    setError(null);
    setNotice(null);
    try {
      const r = await api("/api/sync", {
        method: "POST",
        headers: headers(),
        body: JSON.stringify({ sourceId: id }),
      });
      const data: unknown = await r.json();
      if (!r.ok) {
        throw new Error(formatApiError(data));
      }
      setNotice(t("server.syncDone"));
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  };

  const createSource = async () => {
    const name = sourceName.trim();
    if (!name) {
      return;
    }
    setBusy("source");
    setError(null);
    setNotice(null);
    try {
      const r = await api("/api/sources", {
        method: "POST",
        headers: headers(),
        body: JSON.stringify({
          name,
          type: "web_markdown",
          config: {},
          tags: splitComma(sourceTags).length ? splitComma(sourceTags) : ["docs"],
        }),
      });
      const data: unknown = await r.json();
      if (!r.ok) {
        throw new Error(formatApiError(data));
      }
      const id =
        data && typeof data === "object" && "id" in data ? String((data as { id: string }).id) : "";
      setNotice(t("server.sourceCreated"));
      setSourceName(t("server.presetTeamRules"));
      setSourceTags("docs");
      setSourceModalOpen(false);
      await load();
      if (id) {
        router.push(`/admin/servers/${encodeURIComponent(slugParam)}/docs/${encodeURIComponent(id)}`);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  };

  const openRenameSource = (source: Source) => {
    setSourceRenameTarget(source);
    setSourceRenameName(source.name);
    setError(null);
    setNotice(null);
  };

  const renameSource = async () => {
    const target = sourceRenameTarget;
    const name = sourceRenameName.trim();
    if (!target || !name) {
      return;
    }
    setBusy(`rename-source:${target.id}`);
    setError(null);
    setNotice(null);
    try {
      const r = await api(`/api/sources/${encodeURIComponent(target.id)}`, {
        method: "PATCH",
        headers: headers(),
        body: JSON.stringify({ name }),
      });
      const data: unknown = await r.json();
      if (!r.ok) {
        throw new Error(formatApiError(data));
      }
      setNotice(t("server.sourceRenamed"));
      setSourceRenameTarget(null);
      setSourceRenameName("");
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  };

  const deleteSource = async (source: Source) => {
    if (!confirm(`${t("server.sourceDeleteConfirm")}: ${source.name}?`)) {
      return;
    }
    setBusy(`delete-source:${source.id}`);
    setError(null);
    setNotice(null);
    try {
      const r = await api(`/api/sources/${encodeURIComponent(source.id)}`, {
        method: "DELETE",
      });
      const data: unknown = await r.json();
      if (!r.ok) {
        throw new Error(formatApiError(data));
      }
      setNotice(t("server.sourceDeleted"));
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  };

  const setPublished = async (isPublished: boolean) => {
    setBusy("publish");
    setError(null);
    setNotice(null);
    try {
      const r = await api(`/api/servers/${encodeURIComponent(slugParam)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isPublished }),
      });
      const data: unknown = await r.json();
      if (!r.ok) {
        throw new Error(formatApiError(data));
      }
      setNotice(isPublished ? t("server.publishedNotice") : t("server.privateNotice"));
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  };

  const inviteEditor = async () => {
    const u = inviteUsername.trim();
    if (!u) {
      return;
    }
    setBusy("invite");
    setError(null);
    setNotice(null);
    try {
      const r = await api(`/api/servers/${encodeURIComponent(slugParam)}/members`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username: u }),
      });
      const data: unknown = await r.json();
      if (!r.ok) {
        throw new Error(formatApiError(data));
      }
      setNotice(t("server.editorAdded"));
      setInviteUsername("");
      await loadMembers();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  };

  const deleteServer = async () => {
    if (!confirm(`${t("server.deleteConfirm")}: ${serverLabel || slugParam}?`)) {
      return;
    }
    setBusy("delete-server");
    setError(null);
    setNotice(null);
    try {
      const r = await api(`/api/servers/${encodeURIComponent(slugParam)}`, {
        method: "DELETE",
      });
      const data: unknown = await r.json();
      if (!r.ok) {
        throw new Error(formatApiError(data));
      }
      router.push("/admin");
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  };

  const removeEditor = async (username: string) => {
    if (!confirm(`${t("server.removeConfirm")}: ${username}?`)) {
      return;
    }
    setBusy("rm");
    setError(null);
    try {
      const r = await api(`/api/servers/${encodeURIComponent(slugParam)}/members`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username }),
      });
      const data: unknown = await r.json();
      if (!r.ok) {
        throw new Error(formatApiError(data));
      }
      await loadMembers();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  };

  if (!slugParam) {
    return null;
  }

  const isOwner = Boolean(
    me && serverMeta?.owner_user_id && me.id === serverMeta.owner_user_id
  );
  const published = serverMeta?.is_published !== false;
  const sourceCount = sources.length;
  const editorCount = members?.editors.length ?? 0;
  const canEdit = Boolean(me && (isOwner || members));
  const myRole = isOwner
    ? t("common.owner")
    : canEdit
      ? t("common.editor")
      : published
        ? t("common.reader")
        : t("server.roleNoAccess");
  const firstSource = sources[0] ?? null;
  const hasSources = sourceCount > 0;
  const setupSteps = [
    {
      done: hasSources,
      title: t("server.flowSourceTitle"),
      text: hasSources ? t("server.flowSourceDone") : t("server.flowSourceText"),
      action: firstSource
        ? {
            href: `/admin/servers/${encodeURIComponent(slugParam)}/docs/${encodeURIComponent(firstSource.id)}`,
            label: t("server.openFirstSource"),
          }
        : null,
    },
    {
      done: false,
      title: t("server.flowDocsTitle"),
      text: t("server.flowDocsText"),
      action: firstSource
        ? {
            href: `/admin/servers/${encodeURIComponent(slugParam)}/docs/${encodeURIComponent(firstSource.id)}`,
            label: t("server.writeDocs"),
          }
        : null,
    },
    {
      done: published,
      title: t("server.flowAccessTitle"),
      text: published ? t("server.flowAccessPublic") : t("server.flowAccessPrivate"),
      action: { href: "/api-docs", label: "API / MCP" },
    },
    {
      done: false,
      title: t("server.flowTestTitle"),
      text: t("server.flowTestText"),
      action: { href: `/chat?server=${encodeURIComponent(slugParam)}`, label: t("home.testSearch") },
    },
  ];

  return (
    <>
    <main className="page server-detail-page">
      <header className="server-detail-hero">
        <div className="server-detail-title">
          <Link href="/admin" className="link-back">
            &larr; {t("nav.servers")}
          </Link>
          <div className="server-title-row">
            <h1>{serverLabel || slugParam}</h1>
            <span className={published ? "pill pill-public" : "pill pill-private"}>
              {published ? t("common.public") : t("common.private")}
            </span>
          </div>
          <div className="server-meta-line">
            <code>{slugParam}</code>
            <span>{myRole}</span>
            <span>{sourceCount} {t("common.source")}</span>
            <span>{editorCount} {t("server.collaboratorsCount")}</span>
          </div>
        </div>

        <div className="server-hero-actions">
          <a
            href={`/api/servers/${encodeURIComponent(slugParam)}/export`}
            className="btn btn-secondary"
          >
            {t("server.exportZip")}
          </a>
          <button type="button" className="btn-ghost" disabled={busy !== null} onClick={() => void load()}>
            {t("common.refresh")}
          </button>
        </div>
      </header>

      {notice ? <div className="alert alert-success">{notice}</div> : null}
      {error ? <div className="alert alert-error">{error}</div> : null}

      <nav className="server-tabs" role="tablist" aria-label={t("server.tabsAria")}>
        <button
          type="button"
          className="server-tab-button"
          role="tab"
          aria-selected={activeTab === "sources"}
          data-active={activeTab === "sources" ? "true" : "false"}
          onClick={() => setActiveTab("sources")}
        >
          {t("common.sources")}
        </button>
        <button
          type="button"
          className="server-tab-button"
          role="tab"
          aria-selected={activeTab === "settings"}
          data-active={activeTab === "settings" ? "true" : "false"}
          onClick={() => setActiveTab("settings")}
        >
          {t("server.settings")}
        </button>
        <button
          type="button"
          className="server-tab-button"
          role="tab"
          aria-selected={activeTab === "guide"}
          data-active={activeTab === "guide" ? "true" : "false"}
          onClick={() => setActiveTab("guide")}
        >
          {t("nav.guide")}
        </button>
      </nav>

      <section className="server-tab-panel">
        {activeTab === "sources" ? (
          <div className="server-tab-stack">
            <div className="server-tab-head">
              <div>
                <p className="section-kicker">{t("server.contentKicker")}</p>
                <h2>{t("server.sourcesLabel")}</h2>
                <p className="hint-compact">
                  {t("server.sourceListHelp")}
                </p>
              </div>
              {canEdit ? (
                <button type="button" onClick={() => setSourceModalOpen(true)}>
                  {t("server.createSource")}
                </button>
              ) : null}
            </div>

            <div className="card server-sources-card">
              <div className="server-card-head">
                <div>
                  <p className="section-kicker">{t("server.markdownWorkspace")}</p>
                  <h2>{t("server.sourceListTitle")}</h2>
                </div>
                <span className="pill">{sourceCount}</span>
              </div>

              {sources.length === 0 ? (
                <div className="empty-state">
                  <p>
                    {canEdit
                      ? t("server.emptySourcesEditable")
                      : t("server.emptySourcesReadonly")}
                  </p>
                </div>
              ) : (
                <ul className="source-list source-list-rich">
                  {sources.map(s => {
                    const sourceHref = `/admin/servers/${encodeURIComponent(slugParam)}/docs/${encodeURIComponent(s.id)}`;
                    return (
                    <li
                      key={s.id}
                      className="source-clickable-row"
                      role="link"
                      tabIndex={0}
                      onClick={event => {
                        const target = event.target as HTMLElement;
                        if (target.closest("a,button")) {
                          return;
                        }
                        router.push(sourceHref);
                      }}
                      onKeyDown={event => {
                        if (event.key === "Enter") {
                          router.push(sourceHref);
                        }
                      }}
                    >
                      <div className="source-list-main">
                        <strong>{s.name}</strong>
                        <div className="source-list-meta">
                          <code className="source-id" title={s.id}>
                            {shortId(s.id)}
                          </code>
                          <span>{s.tags?.length ? s.tags.join(", ") : "docs"}</span>
                        </div>
                      </div>
                      <div className="split-actions">
                        <Link
                          href={sourceHref}
                          className="button-link secondary"
                        >
                          {t("common.open")}
                        </Link>
                        <a
                          href={`/api/sources/${encodeURIComponent(s.id)}/export`}
                          className="button-link secondary"
                        >
                          {t("server.exportSourceZip")}
                        </a>
                        {canEdit ? (
                          <>
                            <button
                              type="button"
                              className="secondary btn-sm"
                              disabled={busy !== null}
                              onClick={() => openRenameSource(s)}
                            >
                              {t("server.renameSource")}
                            </button>
                            <button
                              type="button"
                              className="secondary btn-sm"
                              disabled={busy !== null}
                              onClick={() => void sync(s.id)}
                            >
                              {busy === s.id ? t("common.syncing") : t("common.sync")}
                            </button>
                            <button
                              type="button"
                              className="secondary btn-sm danger-inline"
                              disabled={busy !== null}
                              onClick={() => void deleteSource(s)}
                            >
                              {t("server.deleteSource")}
                            </button>
                          </>
                        ) : null}
                      </div>
                    </li>
                    );
                  })}
                </ul>
              )}
            </div>

            <div className="stat-grid server-stat-grid">
              <div className="stat-card">
                <p className="stat-label">{t("server.sourcesLabel")}</p>
                <p className="stat-value">{sourceCount}</p>
                <p className="stat-help">{t("server.sourcesHelp")}</p>
              </div>
              <div className="stat-card">
                <p className="stat-label">{t("server.accessLabel")}</p>
                <p className="stat-value" style={{ fontSize: "1.25rem" }}>
                  {published ? t("common.public") : t("common.private")}
                </p>
                <p className="stat-help">{t("server.accessHelp")}</p>
              </div>
              <div className="stat-card">
                <p className="stat-label">{t("server.yourRole")}</p>
                <p className="stat-value" style={{ fontSize: "1.25rem" }}>
                  {me === undefined ? "-" : myRole}
                </p>
                <p className="stat-help">{editorCount} {t("server.collaboratorsCount")}</p>
              </div>
            </div>
          </div>
        ) : null}

        {activeTab === "settings" ? (
          <div className="server-management-grid">
            <section className="server-primary-column">
              <McpServerConnectCard
                serverSlug={slugParam}
                displayName={serverLabel || undefined}
                isPublished={published}
              />

              {canEdit ? (
                <div className="card server-sources-card">
                  <div className="server-card-head">
                    <div>
                      <p className="section-kicker">{t("server.auditKicker")}</p>
                      <h2>{t("server.auditTitle")}</h2>
                    </div>
                    <button type="button" className="secondary btn-sm" onClick={() => void loadAudit()}>
                      {t("common.refresh")}
                    </button>
                  </div>
                  {auditEvents.length === 0 ? (
                    <div className="empty-state">
                      <p>{t("server.auditEmpty")}</p>
                    </div>
                  ) : (
                    <ul className="source-list source-list-rich">
                      {auditEvents.map(event => (
                        <li key={event.id}>
                          <div className="source-list-main">
                            <strong>{event.kind}</strong>
                            <div className="source-list-meta">
                              <span>{new Date(event.created_at).toLocaleString()}</span>
                              <span>{event.actor ?? "system"}</span>
                            </div>
                            <p className="hint-compact" style={{ marginBottom: 0 }}>
                              {[
                                event.payload.path ? `path: ${String(event.payload.path)}` : null,
                                event.payload.name ? `name: ${String(event.payload.name)}` : null,
                                event.payload.sourceId ? `source: ${String(event.payload.sourceId).slice(0, 8)}` : null,
                              ]
                                .filter(Boolean)
                                .join(" - ") || t("server.changeFallback")}
                            </p>
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              ) : null}
            </section>

            <aside className="server-side-column">
              {isOwner ? (
                <section className="card card-muted server-compact-card">
                  <div className="server-card-head">
                    <div>
                      <p className="section-kicker">{t("server.publishKicker")}</p>
                      <h2>{t("server.publishTitle")}</h2>
                    </div>
                    <span className={published ? "pill pill-public" : "pill pill-private"}>
                      {published ? t("common.public") : t("common.private")}
                    </span>
                  </div>
                  <div className="toolbar-inline">
                    <button
                      type="button"
                      className="secondary btn-sm"
                      disabled={busy !== null || published}
                      onClick={() => void setPublished(true)}
                    >
                      {t("server.makePublic")}
                    </button>
                    <button
                      type="button"
                      className="secondary btn-sm"
                      disabled={busy !== null || !published}
                      onClick={() => void setPublished(false)}
                    >
                      {t("server.makePrivate")}
                    </button>
                  </div>
                </section>
              ) : null}

              {canEdit ? (
                <section className="card server-compact-card">
                  <div className="server-card-head">
                    <div>
                      <p className="section-kicker">{t("server.teamKicker")}</p>
                      <h2>{t("server.collaborators")}</h2>
                    </div>
                    <span className="pill">{editorCount}</span>
                  </div>
                  {members?.owner ? (
                    <p className="hint-compact" style={{ marginTop: 0 }}>
                      {t("server.ownerLabel")}: <strong>{members.owner.username}</strong>
                    </p>
                  ) : null}
                  {(members?.editors ?? []).length > 0 ? (
                    <ul className="server-member-list">
                      {(members?.editors ?? []).map(ed => (
                        <li key={ed.user_id}>
                          <span>{ed.username}</span>
                          {isOwner || me?.username === ed.username ? (
                            <button type="button" className="btn-ghost btn-sm" onClick={() => void removeEditor(ed.username)}>
                              {t("server.remove")}
                            </button>
                          ) : null}
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <div className="empty-state">
                      <p>{t("server.noCollaborators")}</p>
                    </div>
                  )}
                  <div className="row">
                    <div>
                      <label>{t("login.username")}</label>
                      <input
                        value={inviteUsername}
                        onChange={e => setInviteUsername(e.target.value)}
                        placeholder="login"
                      />
                    </div>
                  </div>
                  <button
                    type="button"
                    className="secondary"
                    disabled={busy !== null || !inviteUsername.trim()}
                    onClick={() => void inviteEditor()}
                  >
                    {busy === "invite" ? t("loading.action") : t("server.invite")}
                  </button>
                </section>
              ) : null}

              {isOwner ? (
                <section className="card card-muted server-compact-card">
                  <div className="server-card-head">
                    <div>
                      <p className="section-kicker">{t("server.dangerKicker")}</p>
                      <h2>{t("server.deleteTitle")}</h2>
                    </div>
                  </div>
                  <p className="hint-compact" style={{ marginTop: 0 }}>
                    {t("server.deleteText")}
                  </p>
                  <button
                    type="button"
                    className="secondary danger-button"
                    disabled={busy !== null}
                    onClick={() => void deleteServer()}
                  >
                    {busy === "delete-server" ? t("loading.action") : t("server.deleteButton")}
                  </button>
                </section>
              ) : null}
            </aside>
          </div>
        ) : null}

        {activeTab === "guide" ? (
          <section className="server-flow-card">
            <div className="server-flow-head">
              <div>
                <p className="section-kicker">{t("server.flowKicker")}</p>
                <h2>{t("server.flowTitle")}</h2>
              </div>
              <Link href="/guide" className="btn btn-secondary btn-sm">
                {t("nav.guide")}
              </Link>
            </div>
            <div className="server-flow-steps">
              {setupSteps.map((step, index) => (
                <div key={step.title} className="server-flow-step" data-done={step.done ? "true" : "false"}>
                  <span className="server-flow-number">{index + 1}</span>
                  <div>
                    <strong>{step.title}</strong>
                    <p>{step.text}</p>
                    {step.action ? (
                      <Link href={step.action.href} className="button-link secondary btn-sm">
                        {step.action.label}
                      </Link>
                    ) : null}
                  </div>
                </div>
              ))}
            </div>
          </section>
        ) : null}
      </section>

    </main>

      {sourceModalOpen && canEdit ? (
        <div
          className="profile-modal-backdrop"
          role="presentation"
          onMouseDown={e => {
            if (e.target === e.currentTarget) {
              setSourceModalOpen(false);
            }
          }}
        >
          <form
            className="profile-modal source-create-modal"
            onSubmit={e => {
              e.preventDefault();
              void createSource();
            }}
          >
            <div className="profile-modal-head">
              <div>
                <p className="section-kicker">{t("server.newSourceModalKicker")}</p>
                <h2>{t("server.newSourceModalTitle")}</h2>
              </div>
              <button type="button" className="btn-ghost btn-sm" onClick={() => setSourceModalOpen(false)}>
                {t("common.close")}
              </button>
            </div>
            <p className="hint-compact">
              {t("server.newSourceModalText")}
            </p>
            <div className="inline-create-presets">
              <button
                type="button"
                className="secondary btn-sm"
                onClick={() => {
                  setSourceName(t("server.presetTeamRules"));
                  setSourceTags("rules, docs");
                }}
              >
                {t("server.presetTeamRules")}
              </button>
              <button
                type="button"
                className="secondary btn-sm"
                onClick={() => {
                  setSourceName(t("server.presetTechDocs"));
                  setSourceTags("docs, tech");
                }}
              >
                {t("server.presetTechDocs")}
              </button>
            </div>
            <div>
              <label>{t("common.name")}</label>
              <input value={sourceName} onChange={e => setSourceName(e.target.value)} />
            </div>
            <div>
              <label>{t("common.tags")}</label>
              <input value={sourceTags} onChange={e => setSourceTags(e.target.value)} placeholder="docs" />
            </div>
            <div className="split-actions">
              <button
                type="button"
                className="secondary"
                disabled={busy !== null}
                onClick={() => setSourceModalOpen(false)}
              >
                {t("common.cancel")}
              </button>
              <button type="submit" disabled={busy !== null || !sourceName.trim()}>
                {busy === "source" ? t("common.creating") : t("common.create")}
              </button>
            </div>
          </form>
        </div>
      ) : null}

      {sourceRenameTarget && canEdit ? (
        <div
          className="profile-modal-backdrop"
          role="presentation"
          onMouseDown={e => {
            if (e.target === e.currentTarget) {
              setSourceRenameTarget(null);
              setSourceRenameName("");
            }
          }}
        >
          <form
            className="profile-modal source-create-modal"
            onSubmit={e => {
              e.preventDefault();
              void renameSource();
            }}
          >
            <div className="profile-modal-head">
              <div>
                <p className="section-kicker">{t("server.renameSourceModalKicker")}</p>
                <h2>{t("server.renameSourceModalTitle")}</h2>
              </div>
              <button
                type="button"
                className="btn-ghost btn-sm"
                onClick={() => {
                  setSourceRenameTarget(null);
                  setSourceRenameName("");
                }}
              >
                {t("common.close")}
              </button>
            </div>
            <p className="hint-compact">{t("server.renameSourceModalText")}</p>
            <div>
              <label>{t("common.name")}</label>
              <input
                value={sourceRenameName}
                onChange={e => setSourceRenameName(e.target.value)}
                autoFocus
              />
            </div>
            <div className="split-actions">
              <button
                type="button"
                className="secondary"
                disabled={busy !== null}
                onClick={() => {
                  setSourceRenameTarget(null);
                  setSourceRenameName("");
                }}
              >
                {t("common.cancel")}
              </button>
              <button
                type="submit"
                disabled={
                  busy !== null ||
                  !sourceRenameName.trim() ||
                  sourceRenameName.trim() === sourceRenameTarget.name
                }
              >
                {busy === `rename-source:${sourceRenameTarget.id}`
                  ? t("loading.action")
                  : t("server.renameSource")}
              </button>
            </div>
          </form>
        </div>
      ) : null}
    </>
  );
}
