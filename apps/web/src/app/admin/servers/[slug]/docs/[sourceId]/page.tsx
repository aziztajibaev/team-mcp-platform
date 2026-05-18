"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ChangeEvent } from "react";
import { CopyButton } from "@/components/CopyButton";
import {
  refreshServerWorkspaceSidebar,
  SERVER_NEW_DOC_EVENT,
} from "@/lib/server-workspace-events";
import { persistActiveServerSlug } from "@/lib/server-context-storage";
import { localeForLanguage, useI18n } from "@/lib/i18n";
import { useTheme } from "@/lib/theme";

type WebList = { id: string; path: string; title: string | null; updated_at: string };
type AccessPayload = { access?: { canEdit?: boolean; role?: string } };

const MDEditor = dynamic(() => import("@uiw/react-md-editor"), {
  ssr: false,
  loading: () => <div className="markdown-editor-loading">Markdown editor...</div>,
});

function formatApiError(data: unknown): string {
  if (data && typeof data === "object" && "error" in data) {
    const o = data as { error?: string; hint?: string };
    return [o.error, o.hint].filter(Boolean).join(" - ");
  }
  return JSON.stringify(data);
}

function documentTitleFromFileName(fileName: string): string {
  return fileName.replace(/\.(md|markdown|mdx|txt)$/i, "").trim() || "Markdown";
}

function documentPathFromFileName(fileName: string): string {
  const base = documentTitleFromFileName(fileName)
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^\p{Letter}\p{Number}]+/gu, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
  return `docs/${base || `import-${Date.now()}`}.md`;
}

function ServerDocsEditorInner() {
  const params = useParams();
  const router = useRouter();
  const searchParams = useSearchParams();
  const { language, t } = useI18n();
  const { theme } = useTheme();
  const slugParam = typeof params.slug === "string" ? params.slug : "";
  const sourceId = typeof params.sourceId === "string" ? params.sourceId : "";

  const [list, setList] = useState<WebList[]>([]);
  const [path, setPath] = useState("docs/page");
  const [title, setTitle] = useState("");
  const [content, setContent] = useState(() => `# ${t("docs.h2")}\n\n`);
  const [kind, setKind] = useState<"doc" | "rule">("doc");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(null);
  const [canEdit, setCanEdit] = useState<boolean | null>(null);

  const loadedFromUrlRef = useRef<string | null>(null);
  const skipNextUrlSyncRef = useRef(false);
  const savedSnapshotRef = useRef("");
  const importInputRef = useRef<HTMLInputElement | null>(null);

  const baseDocsPath = useMemo(
    () =>
      `/admin/servers/${encodeURIComponent(slugParam)}/docs/${encodeURIComponent(sourceId)}`,
    [slugParam, sourceId]
  );

  const headers = useCallback((): HeadersInit => {
    return {
      "Content-Type": "application/json",
      "x-server-slug": slugParam,
      "x-team-slug": slugParam,
    };
  }, [slugParam]);

  const loadAccess = useCallback(async () => {
    if (!slugParam) {
      return;
    }
    const r = await fetch(`/api/servers/${encodeURIComponent(slugParam)}/access`, {
      credentials: "include",
      cache: "no-store",
    });
    if (!r.ok) {
      setCanEdit(false);
      return;
    }
    const data = (await r.json()) as AccessPayload;
    setCanEdit(Boolean(data.access?.canEdit));
  }, [slugParam]);

  useEffect(() => {
    persistActiveServerSlug(slugParam);
  }, [slugParam]);

  useEffect(() => {
    void loadAccess();
  }, [loadAccess]);

  useEffect(() => {
    loadedFromUrlRef.current = null;
  }, [sourceId]);

  const loadList = useCallback(async (): Promise<WebList[]> => {
    if (!sourceId) {
      return [];
    }
    setError(null);
    const r = await fetch(`/api/web-docs?sourceId=${encodeURIComponent(sourceId)}`, {
      headers: headers(),
      credentials: "include",
    });
    const data = await r.json();
    if (!r.ok) {
      setError(formatApiError(data));
      setList([]);
      return [];
    }
    const nextList = Array.isArray(data) ? (data as WebList[]) : [];
    setList(nextList);
    return nextList;
  }, [sourceId, headers]);

  useEffect(() => {
    if (slugParam && sourceId) {
      void loadList();
    }
  }, [slugParam, sourceId, loadList]);

  const openDoc = useCallback(
    async (p: string, syncUrl: boolean) => {
      if (!sourceId) {
        return;
      }
      setBusy(true);
      setError(null);
      try {
        const r = await fetch(
          `/api/web-docs?sourceId=${encodeURIComponent(sourceId)}&path=${encodeURIComponent(p)}`,
          { headers: headers(), credentials: "include" }
        );
        const data = await r.json();
        if (!r.ok) {
          throw new Error(formatApiError(data));
        }
        const d = data as { path: string; title: string | null; content: string; tags?: string[] };
        const tgs = Array.isArray(d.tags) ? d.tags : [];
        const nextKind = tgs.includes("rule") ? "rule" : "doc";
        setPath(d.path);
        setTitle(d.title ?? "");
        setContent(d.content);
        setKind(nextKind);
        savedSnapshotRef.current = JSON.stringify({
          path: d.path,
          title: d.title?.trim() || d.path,
          content: d.content,
          kind: nextKind,
        });
        setLastSavedAt(null);
        loadedFromUrlRef.current = d.path;
        if (syncUrl) {
          const file = list.find(x => x.path === d.path);
          router.replace(
            file ? `${baseDocsPath}?doc=${encodeURIComponent(file.id)}` : baseDocsPath,
            { scroll: false }
          );
        }
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e));
      } finally {
        setBusy(false);
      }
    },
    [sourceId, headers, router, baseDocsPath, list]
  );

  const pathQ = searchParams.get("path");
  const docQ = searchParams.get("doc");

  useEffect(() => {
    if (!sourceId) {
      return;
    }
    if (docQ) {
      const file = list.find(x => x.id === docQ);
      if (!file || loadedFromUrlRef.current === file.path) {
        return;
      }
      void openDoc(file.path, false);
      return;
    }
    if (!pathQ) {
      return;
    }
    const decoded = pathQ;
    if (loadedFromUrlRef.current === decoded) {
      return;
    }
    if (skipNextUrlSyncRef.current) {
      skipNextUrlSyncRef.current = false;
      return;
    }
    void openDoc(decoded, false);
  }, [sourceId, docQ, pathQ, list, openDoc]);

  const newDraft = useCallback((): void => {
      if (!canEdit) {
        return;
      }
      const ts = `docs/page-${Date.now()}`;
      setPath(ts);
      setTitle("");
      setContent("# \n\n");
      setKind("doc");
      savedSnapshotRef.current = "";
      setLastSavedAt(null);
      loadedFromUrlRef.current = "__draft__";
      skipNextUrlSyncRef.current = true;
      router.replace(baseDocsPath, { scroll: false });
      setNotice(t("docs.newFileNotice"));
  }, [canEdit, router, baseDocsPath, t]);

  useEffect(() => {
    window.addEventListener(SERVER_NEW_DOC_EVENT, newDraft);
    return () => window.removeEventListener(SERVER_NEW_DOC_EVENT, newDraft);
  }, [newDraft]);

  const publishDoc = async () => {
    if (busy || !canEdit || !sourceId || !path.trim()) {
      return;
    }
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const r = await fetch("/api/web-docs", {
        method: "POST",
        headers: headers(),
        credentials: "include",
        body: JSON.stringify({
          sourceId,
          path,
          title: title.trim() || path,
          content,
          kind,
        }),
      });
      const data = await r.json();
      if (!r.ok) {
        throw new Error(formatApiError(data));
      }
      const savedPath =
        data && typeof data === "object" && "path" in data ? String((data as { path: string }).path) : path;
      setNotice(t("docs.publishedNotice"));
      savedSnapshotRef.current = JSON.stringify({
        path,
        title: title.trim() || path,
        content,
        kind,
      });
      setLastSavedAt(new Date().toLocaleTimeString(localeForLanguage(language), {
        hour: "2-digit",
        minute: "2-digit",
      }));
      loadedFromUrlRef.current = path;
      const nextList = await loadList();
      const savedDoc = nextList.find(x => x.path === savedPath);
      router.replace(
        savedDoc ? `${baseDocsPath}?doc=${encodeURIComponent(savedDoc.id)}` : baseDocsPath,
        { scroll: false }
      );
      refreshServerWorkspaceSidebar();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const removeDoc = async (p: string) => {
    if (!canEdit) {
      return;
    }
    if (!confirm(`${t("docs.confirmDelete")}: ${p}?`)) {
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const r = await fetch("/api/web-docs", {
        method: "DELETE",
        headers: headers(),
        credentials: "include",
        body: JSON.stringify({ sourceId, path: p }),
      });
      const data = await r.json();
      if (!r.ok) {
        throw new Error(formatApiError(data));
      }
      if (path === p) {
        const ts = `docs/page-${Date.now()}`;
        setPath(ts);
        setTitle("");
        setContent("# \n\n");
        savedSnapshotRef.current = "";
        setLastSavedAt(null);
        router.replace(baseDocsPath, { scroll: false });
      }
      await loadList();
      refreshServerWorkspaceSidebar();
      setNotice(t("docs.deletedNotice"));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const importMarkdownFile = async (event: ChangeEvent<HTMLInputElement>): Promise<void> => {
    const input = event.currentTarget;
    const file = input.files?.[0];
    input.value = "";

    if (!file || !canEdit || busy || !sourceId) {
      return;
    }

    const isMarkdown =
      /\.(md|markdown|mdx|txt)$/i.test(file.name) ||
      file.type === "text/markdown" ||
      file.type === "text/plain";
    if (!isMarkdown) {
      setError(t("docs.importInvalid"));
      return;
    }

    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const importedContent = await file.text();
      const importedTitle = documentTitleFromFileName(file.name);
      let importedPath = documentPathFromFileName(file.name);
      if (list.some(item => item.path === importedPath)) {
        importedPath = importedPath.replace(/\.md$/i, `-${Date.now()}.md`);
      }

      const r = await fetch("/api/web-docs", {
        method: "POST",
        headers: headers(),
        credentials: "include",
        body: JSON.stringify({
          sourceId,
          path: importedPath,
          title: importedTitle,
          content: importedContent,
          kind: "doc",
        }),
      });
      const data = await r.json();
      if (!r.ok) {
        throw new Error(formatApiError(data));
      }
      const savedPath =
        data && typeof data === "object" && "path" in data
          ? String((data as { path: string }).path)
          : importedPath;
      setPath(savedPath);
      setTitle(importedTitle);
      setContent(importedContent);
      setKind("doc");
      savedSnapshotRef.current = JSON.stringify({
        path: savedPath,
        title: importedTitle,
        content: importedContent,
        kind: "doc",
      });
      setLastSavedAt(new Date().toLocaleTimeString(localeForLanguage(language), {
        hour: "2-digit",
        minute: "2-digit",
      }));
      loadedFromUrlRef.current = savedPath;
      const nextList = await loadList();
      const savedDoc = nextList.find(item => item.path === savedPath);
      router.replace(
        savedDoc ? `${baseDocsPath}?doc=${encodeURIComponent(savedDoc.id)}` : baseDocsPath,
        { scroll: false }
      );
      refreshServerWorkspaceSidebar();
      setNotice(t("docs.importedNotice"));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const applyTemplate = (template: "doc" | "rule") => {
    if (!canEdit) {
      return;
    }
    if (template === "rule") {
      setKind("rule");
      setTitle(t("docs.templateRuleTitle"));
      setPath(prev => (prev && prev !== "docs/page" ? prev : "rules/team-rule"));
      setContent(`# ${t("docs.templateRuleTitle")}\n\n## ${t("docs.templatePurpose")}\n\n${t("docs.templatePurposeText")}\n\n## ${t("docs.templateRules")}\n\n- ${t("docs.templateRuleItem1")}\n- ${t("docs.templateRuleItem2")}\n\n## ${t("docs.templateOwner")}\n\n${t("docs.templateOwnerText")}\n`);
      return;
    }

    setKind("doc");
    setTitle(t("docs.templateDocTitle"));
    setPath(prev => (prev && prev !== "docs/page" ? prev : "docs/overview"));
    setContent(`# ${t("docs.templateDocTitle")}\n\n## ${t("docs.templateSummary")}\n\n${t("docs.templateSummaryText")}\n\n## ${t("docs.templateSteps")}\n\n1. ${t("docs.templateStep1")}\n2. ${t("docs.templateStep2")}\n\n## ${t("docs.templateNotes")}\n\n- ${t("docs.templateNote1")}\n`);
  };

  const returnToList = () => {
    loadedFromUrlRef.current = null;
    skipNextUrlSyncRef.current = false;
    setNotice(null);
    router.replace(baseDocsPath, { scroll: false });
  };

  if (!slugParam || !sourceId) {
    return null;
  }

  const currentSnapshot = JSON.stringify({
    path,
    title: title.trim() || path,
    content,
    kind,
  });
  const isDirty = savedSnapshotRef.current !== currentSnapshot;
  const words = content.trim().split(/\s+/).filter(Boolean);
  const wordCount = words.length;
  const lineCount = content.split("\n").length;
  const readingMinutes = Math.max(1, Math.ceil(wordCount / 180));
  const activeExists = list.some(x => x.path === path);
  const activeDoc = list.find(x => x.path === path);
  const displayTitle = title.trim() || activeDoc?.title?.trim() || t("docs.untitled");
  const showEditor =
    Boolean(pathQ) ||
    Boolean(loadedFromUrlRef.current) ||
    Boolean(docQ && list.some(x => x.id === docQ));

  return (
    <div className="team-docs-page">
      <nav className="workspace-breadcrumb" aria-label="Breadcrumb">
        <Link href="/admin">{t("nav.servers")}</Link>
        <span>/</span>
        <Link href={`/admin/servers/${encodeURIComponent(slugParam)}`}>{slugParam}</Link>
        <span>/</span>
        <span>{t("common.documents")}</span>
        {showEditor ? (
          <>
            <span>/</span>
            <span>{displayTitle}</span>
          </>
        ) : null}
      </nav>

      <header className="team-docs-topbar">
        <div className="team-docs-title-block">
          <p className="section-kicker">{t("docs.workspace")}</p>
          <h1 className="team-docs-title">{showEditor ? t("docs.title") : t("docs.listTitle")}</h1>
          <div className="team-docs-context">
            <code>{slugParam}</code>
            <span>{list.length} {t("docs.files")}</span>
            {showEditor ? <span>{kind === "rule" ? t("docs.kindRule") : t("docs.kindDoc")}</span> : null}
          </div>
        </div>
        <div className="team-docs-header-actions">
          {showEditor ? (
            <>
              <button type="button" className="secondary btn-sm" onClick={returnToList}>
                &larr; {t("docs.backToDocuments")}
              </button>
              <span className="status-dot" data-status={isDirty ? "started" : "ok"}>
                {canEdit === false ? t("docs.viewOnly") : isDirty ? t("docs.unsaved") : t("docs.published")}
              </span>
              <CopyButton text={content} label={t("docs.copyMd")} />
            </>
          ) : (
            <>
              <Link
                href={`/admin/servers/${encodeURIComponent(slugParam)}`}
                className="button-link secondary"
              >
                &larr; {t("docs.backToServer")}
              </Link>
              <span className="status-dot" data-status="ok">{t("docs.selectDocument")}</span>
            </>
          )}
          {canEdit && showEditor ? (
            <button
              type="button"
              disabled={busy || !path.trim()}
              onClick={() => void publishDoc()}
            >
              {busy ? t("loading.action") : t("docs.publish")}
            </button>
          ) : null}
        </div>
      </header>

      {notice ? <div className="alert alert-success">{notice}</div> : null}
      {error ? <div className="alert alert-error">{error}</div> : null}
      <input
        ref={importInputRef}
        type="file"
        accept=".md,.markdown,.mdx,.txt,text/markdown,text/plain"
        className="md-import-input"
        onChange={event => void importMarkdownFile(event)}
      />

      {showEditor ? (
        <section className="docs-editor-card docs-editor-summary">
          <div className="docs-panel-head docs-editor-summary-head">
            <div>
              <p className="section-kicker">{t("docs.currentDocument")}</p>
              <h2>{displayTitle}</h2>
            </div>
            <span className="pill">{canEdit === false ? t("docs.viewOnly") : activeExists ? t("docs.existingFile") : t("docs.newFile")}</span>
          </div>
          {canEdit === false ? (
            <p className="hint-compact">
              {t("docs.readOnlyNotice")}
            </p>
          ) : null}
          <div className="row cols-2 team-docs-meta-grid docs-editor-fields">
            <div>
              <label>{t("docs.visibleTitle")}</label>
              <input
                value={title}
                onChange={e => setTitle(e.target.value)}
                placeholder={t("docs.titlePlaceholder")}
                disabled={!canEdit}
              />
            </div>
            <div>
              <label>{t("docs.kind")}</label>
              <select
                value={kind}
                onChange={e => setKind(e.target.value as "doc" | "rule")}
                disabled={!canEdit}
              >
                <option value="doc">{t("docs.kindDoc")}</option>
                <option value="rule">{t("docs.kindRule")}</option>
              </select>
            </div>
          </div>
          {canEdit ? (
            <div className="docs-current-actions docs-editor-actions">
              <button type="button" className="secondary btn-sm" onClick={() => importInputRef.current?.click()}>
                {t("docs.importMd")}
              </button>
              <button type="button" className="secondary btn-sm" onClick={() => applyTemplate("doc")}>
                {t("docs.useDocTemplate")}
              </button>
              <button type="button" className="secondary btn-sm" onClick={() => applyTemplate("rule")}>
                {t("docs.useRuleTemplate")}
              </button>
              <button
                type="button"
                className="secondary btn-sm danger-inline"
                disabled={busy || !activeExists}
                onClick={() => void removeDoc(path)}
              >
                {t("docs.deleteOpenFile")}
              </button>
            </div>
          ) : null}
        </section>
      ) : (
        <section className="docs-list-panel">
          <div className="docs-panel-head">
            <div>
              <p className="section-kicker">{t("docs.markdownFiles")}</p>
              <h2>{t("common.documents")}</h2>
            </div>
            {canEdit ? (
              <div className="docs-panel-actions">
                <button type="button" className="secondary" onClick={() => importInputRef.current?.click()}>
                  {t("docs.importMd")}
                </button>
                <button type="button" onClick={newDraft}>
                  {t("docs.newMd")}
                </button>
              </div>
            ) : null}
          </div>
          {list.length === 0 ? (
            <div className="empty-state docs-empty-state">
              <p>
                {canEdit
                  ? t("docs.noFilesCreate")
                  : t("docs.noFilesRead")}
              </p>
            </div>
          ) : (
            <div className="doc-file-list">
              {list.map(file => (
                <div
                  key={file.id}
                  className="doc-file-row"
                >
                  <Link
                    href={`${baseDocsPath}?doc=${encodeURIComponent(file.id)}`}
                    className="doc-file-main"
                  >
                    <span>
                      <strong>{file.title?.trim() || t("docs.untitled")}</strong>
                      <small>{t("docs.markdownDocument")}</small>
                    </span>
                  </Link>
                  <div className="doc-file-actions">
                    <Link
                      href={`${baseDocsPath}?doc=${encodeURIComponent(file.id)}`}
                      className="button-link secondary btn-sm"
                    >
                      {t("common.open")}
                    </Link>
                    {canEdit ? (
                      <button
                        type="button"
                        className="secondary btn-sm danger-inline"
                        disabled={busy}
                        onClick={() => void removeDoc(file.path)}
                      >
                        {t("docs.deleteFile")}
                      </button>
                    ) : null}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {showEditor ? (
        <section className="docs-editor-workspace">
          <div className="editor-status editor-status-compact">
            <div className="markdown-editor-title">
              <span>{t("docs.toolbarLabel")}</span>
              <small>{canEdit === false ? t("docs.viewOnly") : t("docs.publish")}: Ctrl + S</small>
            </div>
            <div className="editor-status-meta">
              <span>{lineCount} {t("docs.line")}</span>
              <span>{wordCount} {t("docs.word")}</span>
              <span>{content.length} {t("docs.char")}</span>
              <span>{readingMinutes} {t("docs.reading")}</span>
              <span className="kbd-hint">
                <kbd>Ctrl</kbd>
                <kbd>S</kbd>
              </span>
            </div>
          </div>

          <div className="markdown-editor-shell" data-color-mode={theme}>
            <MDEditor
              value={content}
              onChange={value => setContent(value ?? "")}
              preview={canEdit === false ? "preview" : "live"}
              hideToolbar={canEdit === false}
              height="100%"
              visibleDragbar={false}
              data-color-mode={theme}
              textareaProps={{
                readOnly: !canEdit,
                placeholder: t("docs.placeholder"),
                onKeyDown: event => {
                  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") {
                    event.preventDefault();
                    void publishDoc();
                  }
                },
              }}
            />
          </div>
        </section>
      ) : null}
    </div>
  );
}

export default function ServerSourceDocsPage() {
  const { t } = useI18n();

  return (
    <Suspense
      fallback={
        <div className="team-docs-page">
          <p className="muted">{t("common.loading")}</p>
        </div>
      }
    >
      <ServerDocsEditorInner />
    </Suspense>
  );
}
