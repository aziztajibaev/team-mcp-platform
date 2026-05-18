"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import {
  dispatchNewDocRequest,
  SERVER_SIDEBAR_REFRESH,
} from "@/lib/server-workspace-events";
import { useI18n } from "@/lib/i18n";

export { dispatchNewDocRequest } from "@/lib/server-workspace-events";

type Source = { id: string; name: string; type: string };
type WebList = { id: string; path: string; title: string | null };
type AccessPayload = { access?: { canEdit?: boolean; role?: string } };

type Props = {
  serverSlug: string;
};

function splitComma(s: string): string[] {
  return s
    .split(/[,;\n]+/)
    .map(x => x.trim())
    .filter(Boolean);
}

function formatApiError(data: unknown): string {
  if (data && typeof data === "object" && "error" in data) {
    const o = data as { error?: string; hint?: string };
    return [o.error, o.hint].filter(Boolean).join(" - ");
  }
  return JSON.stringify(data);
}

export function ServerWorkspaceSidebar({ serverSlug }: Props) {
  const pathname = usePathname();
  const router = useRouter();
  const searchParams = useSearchParams();
  const { t } = useI18n();
  const [sources, setSources] = useState<Source[]>([]);
  const [files, setFiles] = useState<WebList[]>([]);
  const [filesNeedLogin, setFilesNeedLogin] = useState(false);
  const [sourceName, setSourceName] = useState(t("server.presetTeamRules"));
  const [sourceTags, setSourceTags] = useState("docs");
  const [sourceBusy, setSourceBusy] = useState(false);
  const [sourceError, setSourceError] = useState<string | null>(null);
  const [canEdit, setCanEdit] = useState(false);

  const docsMatch = pathname.match(/\/admin\/servers\/[^/]+\/docs\/([0-9a-f-]{36})/i);
  const activeSourceId = docsMatch?.[1] ?? null;
  const serverSettingsHref = `/admin/servers/${encodeURIComponent(serverSlug)}`;

  const loadSources = useCallback(async () => {
    const r = await fetch("/api/sources", {
      headers: { "x-server-slug": serverSlug, "x-team-slug": serverSlug },
      credentials: "include",
    });
    const data: unknown = await r.json();
    if (!r.ok || !Array.isArray(data)) {
      setSources([]);
      return;
    }
    setSources((data as Source[]).filter(s => s.type === "web_markdown"));
  }, [serverSlug]);

  const loadAccess = useCallback(async () => {
    const r = await fetch(`/api/servers/${encodeURIComponent(serverSlug)}/access`, {
      credentials: "include",
      cache: "no-store",
    });
    if (!r.ok) {
      setCanEdit(false);
      return;
    }
    const data = (await r.json()) as AccessPayload;
    setCanEdit(Boolean(data.access?.canEdit));
  }, [serverSlug]);

  const loadFiles = useCallback(async () => {
    if (!activeSourceId) {
      setFiles([]);
      setFilesNeedLogin(false);
      return;
    }
    const r = await fetch(`/api/web-docs?sourceId=${encodeURIComponent(activeSourceId)}`, {
      headers: {
        "Content-Type": "application/json",
        "x-server-slug": serverSlug,
        "x-team-slug": serverSlug,
      },
      credentials: "include",
    });
    const data: unknown = await r.json();
    if (r.status === 401 || r.status === 403) {
      setFiles([]);
      setFilesNeedLogin(true);
      return;
    }
    setFilesNeedLogin(false);
    if (!r.ok || !Array.isArray(data)) {
      setFiles([]);
      return;
    }
    setFiles(data as WebList[]);
  }, [activeSourceId, serverSlug]);

  useEffect(() => {
    void loadAccess();
    void loadSources();
  }, [loadAccess, loadSources]);

  useEffect(() => {
    void loadFiles();
  }, [loadFiles]);

  useEffect(() => {
    const fn = (): void => {
      void loadAccess();
      void loadSources();
      void loadFiles();
    };
    window.addEventListener(SERVER_SIDEBAR_REFRESH, fn);
    return () => window.removeEventListener(SERVER_SIDEBAR_REFRESH, fn);
  }, [loadAccess, loadSources, loadFiles]);

  const fileHref = (path: string) => {
    if (!activeSourceId) {
      return "#";
    }
    const base = `/admin/servers/${encodeURIComponent(serverSlug)}/docs/${encodeURIComponent(activeSourceId)}`;
    return `${base}?path=${encodeURIComponent(path)}`;
  };

  const onNewMd = (): void => {
    if (!canEdit) {
      return;
    }
    dispatchNewDocRequest();
    if (activeSourceId) {
      router.replace(
        `/admin/servers/${encodeURIComponent(serverSlug)}/docs/${encodeURIComponent(activeSourceId)}`
      );
    }
  };

  const createSource = async (): Promise<void> => {
    const name = sourceName.trim();
    if (!name || sourceBusy) {
      return;
    }
    setSourceBusy(true);
    setSourceError(null);
    try {
      const r = await fetch("/api/sources", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-server-slug": serverSlug,
          "x-team-slug": serverSlug,
        },
        credentials: "include",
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
      await loadSources();
      setSourceName(t("server.presetTeamRules"));
      setSourceTags("docs");
      if (id) {
        router.push(`/admin/servers/${encodeURIComponent(serverSlug)}/docs/${encodeURIComponent(id)}`);
      }
    } catch (e) {
      setSourceError(e instanceof Error ? e.message : String(e));
    } finally {
      setSourceBusy(false);
    }
  };

  const currentFilePath = searchParams.get("path")?.trim() ?? null;

  return (
    <aside className="team-sidebar" aria-label={t("sidebar.aria")}>
      <div className="team-sidebar-head">
        <nav className="team-sidebar-crumbs" aria-label={t("sidebar.breadcrumb")}>
          <Link href="/admin">{t("sidebar.backServers")}</Link>
          <span>/</span>
          <Link href={serverSettingsHref}>{t("sidebar.sourceSettings")}</Link>
        </nav>
        <Link href={activeSourceId ? serverSettingsHref : "/admin"} className="team-sidebar-back">
          &larr; {activeSourceId ? t("sidebar.sourceSettings") : t("sidebar.backServers")}
        </Link>
        <p className="team-sidebar-label">{t("sidebar.activeServer")}</p>
        <p className="team-sidebar-slug">
          <code>{serverSlug}</code>
        </p>
      </div>

      <section className="team-sidebar-section">
        <h3 className="team-sidebar-title">{t("sidebar.sources")}</h3>
        {sources.length === 0 ? (
          <p className="muted team-sidebar-empty">{t("sidebar.noSources")}</p>
        ) : (
          <ul className="team-sidebar-list">
            {sources.map(s => {
              const href = `/admin/servers/${encodeURIComponent(serverSlug)}/docs/${encodeURIComponent(s.id)}`;
              const active = activeSourceId === s.id;
              return (
                <li key={s.id}>
                  <Link
                    href={href}
                    className="team-sidebar-link"
                    data-active={active ? "true" : "false"}
                  >
                    {s.name}
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {canEdit ? (
        <section className="team-sidebar-section team-sidebar-create">
          <h3 className="team-sidebar-title">{t("server.newSource")}</h3>
          <p className="team-sidebar-help">{t("server.newSourceHelp")}</p>
          <div className="team-sidebar-presets">
            <button
              type="button"
              className="team-sidebar-new"
              onClick={() => {
                setSourceName(t("server.presetTeamRules"));
                setSourceTags("rules, docs");
              }}
            >
              {t("server.presetTeamRules")}
            </button>
            <button
              type="button"
              className="team-sidebar-new"
              onClick={() => {
                setSourceName(t("server.presetTechDocs"));
                setSourceTags("docs, tech");
              }}
            >
              {t("server.presetTechDocs")}
            </button>
          </div>
          <label className="team-sidebar-field">
            <span>{t("common.name")}</span>
            <input value={sourceName} onChange={e => setSourceName(e.target.value)} />
          </label>
          <label className="team-sidebar-field">
            <span>{t("common.tags")}</span>
            <input value={sourceTags} onChange={e => setSourceTags(e.target.value)} placeholder="docs" />
          </label>
          <button
            type="button"
            className="team-sidebar-create-btn"
            disabled={sourceBusy || !sourceName.trim()}
            onClick={() => void createSource()}
          >
            {sourceBusy ? t("common.creating") : t("common.create")}
          </button>
          {sourceError ? <p className="team-sidebar-error">{sourceError}</p> : null}
        </section>
      ) : null}

      {activeSourceId ? (
        <section className="team-sidebar-section">
          <div className="team-sidebar-row">
            <h3 className="team-sidebar-title" style={{ margin: 0 }}>
              {t("sidebar.markdownFiles")}
            </h3>
            {canEdit ? (
              <button type="button" className="team-sidebar-new" onClick={onNewMd}>
                {t("sidebar.new")}
              </button>
            ) : null}
          </div>
          {filesNeedLogin ? (
            <p className="muted team-sidebar-empty" style={{ fontSize: "0.85rem" }}>
              <Link href="/login">{t("nav.login")}</Link>. {t("sidebar.loginForList")}
            </p>
          ) : files.length === 0 ? (
            <p className="muted team-sidebar-empty">{t("sidebar.noFiles")}</p>
          ) : (
            <ul className="team-sidebar-list team-sidebar-files">
              {files.map(f => {
                const active = currentFilePath === f.path;
                return (
                  <li key={f.id}>
                    <Link
                      href={fileHref(f.path)}
                      className="team-sidebar-link team-sidebar-file"
                      data-active={active ? "true" : "false"}
                    >
                      <span className="team-sidebar-file-title">{f.title ?? f.path}</span>
                      <span className="team-sidebar-file-path">{f.path}</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      ) : null}
    </aside>
  );
}
