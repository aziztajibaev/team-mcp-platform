"use client";

import Link from "next/link";
import { CopyButton } from "@/components/CopyButton";
import { useI18n } from "@/lib/i18n";

type Props = {
  serverSlug: string;
  displayName?: string;
  isPublished?: boolean;
};

export function McpServerConnectCard({ serverSlug, displayName, isPublished = true }: Props) {
  const { t } = useI18n();
  const mcpBase =
    process.env.NEXT_PUBLIC_MCP_HTTP_URL ?? "https://mcp.greenwhite.uz/mcp";
  const sep = mcpBase.includes("?") ? "&" : "?";
  const mcpUrl = `${mcpBase}${sep}server=${encodeURIComponent(serverSlug)}`;

  const publicMcpConfig = `{
  "mcpServers": {
    "server-knowledge-${serverSlug}": {
      "type": "streamable-http",
      "url": "${mcpUrl}"
    }
  }
}`;

  const privateMcpConfig = `{
  "mcpServers": {
    "server-knowledge-${serverSlug}": {
      "type": "streamable-http",
      "url": "${mcpUrl}",
      "headers": {
        "Authorization": "Bearer mcp_REPLACE_ME"
      }
    }
  }
}`;

  const shownConfig = isPublished ? publicMcpConfig : privateMcpConfig;

  return (
    <section className="mcp-connect-card">
      <div className="mcp-connect-head">
        <div>
          <p className="section-kicker">{t("mcpConnect.kicker")}</p>
          <h2>{t("mcpConnect.title")}</h2>
          {displayName ? <p className="hint-compact">{displayName}</p> : null}
        </div>
        <span className={isPublished ? "pill pill-public" : "pill pill-private"}>
          {isPublished ? t("common.public") : t("common.private")}
        </span>
      </div>

      <div className="mcp-url-row">
        <code>{mcpUrl}</code>
        <CopyButton text={mcpUrl} />
      </div>

      <div className="mcp-capability-grid">
        <div>
          <span className="mcp-capability-label">{t("mcpConnect.readOnly")}</span>
          <p><code>server_info</code>, <code>list_docs</code>, <code>search_docs</code>, <code>get_doc</code></p>
        </div>
        <div>
          <span className="mcp-capability-label">{t("mcpConnect.editorToken")}</span>
          <p><code>upsert_doc</code>, <code>delete_doc</code>, <code>admin_create_source</code></p>
        </div>
      </div>

      {!isPublished ? (
        <div className="alert alert-setup mcp-connect-alert">
          {t("mcpConnect.privateAlert")}{" "}
          <Link href="/api-docs">{t("mcpConnect.createToken")}</Link>.
        </div>
      ) : null}

      <div className="mcp-config-details mcp-config-open">
        <div className="mcp-config-title">
          <span>{isPublished ? "mcp.json" : "mcp.json + Authorization"}</span>
        </div>
        <div className="code-block">
          <div className="code-block-header">
            <span>{isPublished ? "mcp.json" : "mcp.json + Authorization"}</span>
            <CopyButton text={shownConfig} />
          </div>
          <pre>{shownConfig}</pre>
        </div>
      </div>
    </section>
  );
}
