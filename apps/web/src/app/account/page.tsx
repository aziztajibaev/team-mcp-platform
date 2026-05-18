"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { CopyButton } from "@/components/CopyButton";
import { localeForLanguage, useI18n } from "@/lib/i18n";

type Me = { id: string; username: string } | null;
type TokenRow = { id: string; name: string; token_prefix: string; created_at: string };
type ServerRow = {
  id: string;
  slug: string;
  display_name: string;
  is_published?: boolean;
  owner_user_id?: string | null;
};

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

function roleFor(server: ServerRow, me: Me): "owner" | "editor" | "public" {
  if (me && server.owner_user_id === me.id) {
    return "owner";
  }
  if (server.is_published === false) {
    return "editor";
  }
  return "public";
}

export default function AccountPage() {
  const { language, t } = useI18n();
  const [me, setMe] = useState<Me | undefined>(undefined);
  const [tokens, setTokens] = useState<TokenRow[]>([]);
  const [servers, setServers] = useState<ServerRow[]>([]);
  const [tokenName, setTokenName] = useState("AI automation");
  const [createdToken, setCreatedToken] = useState<string | null>(null);
  const [profileUsername, setProfileUsername] = useState("");
  const [profilePassword, setProfilePassword] = useState("");
  const [profilePasswordConfirm, setProfilePasswordConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const stats = useMemo(() => {
    const mine = servers.filter(s => roleFor(s, me ?? null) === "owner").length;
    const shared = servers.filter(s => roleFor(s, me ?? null) === "editor").length;
    const publicCount = servers.filter(s => s.is_published !== false).length;
    return { mine, shared, publicCount };
  }, [servers, me]);
  const locale = localeForLanguage(language);

  const load = async () => {
    setError(null);
    const meRes = await fetch("/api/auth/me", { credentials: "include", cache: "no-store" });
    const meJson = (await meRes.json()) as { user: Me };
    setMe(meJson.user);
    setProfileUsername(meJson.user?.username ?? "");
    const serverRes = await fetch("/api/servers", { credentials: "include", cache: "no-store" });
    const serverJson: unknown = await serverRes.json();
    setServers(serverRes.ok && Array.isArray(serverJson) ? (serverJson as ServerRow[]) : []);
    if (meJson.user) {
      const tokenRes = await fetch("/api/auth/tokens", {
        credentials: "include",
        cache: "no-store",
      });
      const tokenJson = (await tokenRes.json()) as { tokens?: TokenRow[] };
      setTokens(tokenRes.ok && Array.isArray(tokenJson.tokens) ? tokenJson.tokens : []);
    } else {
      setTokens([]);
    }
  };

  const updateProfile = async () => {
    if (!me) {
      return;
    }
    if (profilePassword && profilePassword !== profilePasswordConfirm) {
      setError("Parol tasdig'i mos emas");
      return;
    }
    setBusy("profile");
    setError(null);
    setNotice(null);
    try {
      const body: { username?: string; password?: string } = {};
      if (profileUsername.trim() && profileUsername.trim() !== me.username) {
        body.username = profileUsername.trim();
      }
      if (profilePassword) {
        body.password = profilePassword;
      }
      if (!body.username && !body.password) {
        setNotice("Profil o'zgarishsiz");
        return;
      }
      const r = await fetch("/api/auth/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify(body),
      });
      const data: unknown = await r.json();
      if (!r.ok) {
        const msg =
          data && typeof data === "object" && "error" in data
            ? String((data as { error?: string }).error)
            : JSON.stringify(data);
        throw new Error(msg);
      }
      setProfilePassword("");
      setProfilePasswordConfirm("");
      setNotice("Profil yangilandi");
      await load();
      window.dispatchEvent(new Event("mcp-auth-changed"));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const createToken = async () => {
    setBusy("token");
    setError(null);
    setNotice(null);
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
      setNotice(t("account.tokenCreated"));
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  };

  const revokeToken = async (id: string) => {
    setBusy(id);
    setError(null);
    setNotice(null);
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
      setNotice(`${t("account.tokens")}: ${t("common.revoke")}`);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  };

  return (
    <main className="page page-wide">
      <div className="admin-toolbar">
        <div className="page-header" style={{ marginBottom: 0 }}>
          <h1>{t("account.title")}</h1>
          <p>{t("account.subtitle")}</p>
        </div>
        {me ? (
          <span className="pill pill-public">{me.username}</span>
        ) : (
          <Link href="/login?next=/account" className="btn btn-primary btn-sm">
            {t("nav.login")}
          </Link>
        )}
      </div>

      {notice ? <div className="alert alert-success">{notice}</div> : null}
      {error ? <div className="alert alert-error">{error}</div> : null}

      <div className="stat-grid">
        <div className="stat-card">
          <p className="stat-label">{t("account.teamServers")}</p>
          <p className="stat-value">{me === undefined ? "-" : stats.mine}</p>
          <p className="stat-help">{t("admin.asOwner")}</p>
        </div>
        <div className="stat-card">
          <p className="stat-label">{t("admin.shared")}</p>
          <p className="stat-value">{me === undefined ? "-" : stats.shared}</p>
          <p className="stat-help">{t("admin.sharedHelp")}</p>
        </div>
        <div className="stat-card">
          <p className="stat-label">{t("account.apiTokenStat")}</p>
          <p className="stat-value">{me === undefined ? "-" : tokens.length}</p>
          <p className="stat-help">{t("account.apiTokenHelp")}</p>
        </div>
      </div>

      <section className="card">
        <h2>Profile edit</h2>
        {me ? (
          <>
            <div className="row cols-3">
              <div>
                <label>{t("login.username")}</label>
                <input
                  value={profileUsername}
                  onChange={e => setProfileUsername(e.target.value)}
                  minLength={2}
                  maxLength={64}
                />
              </div>
              <div>
                <label>{t("login.password")}</label>
                <input
                  type="password"
                  value={profilePassword}
                  onChange={e => setProfilePassword(e.target.value)}
                  placeholder="Yangi parol"
                />
              </div>
              <div>
                <label>{t("login.confirmPassword")}</label>
                <input
                  type="password"
                  value={profilePasswordConfirm}
                  onChange={e => setProfilePasswordConfirm(e.target.value)}
                  placeholder="Parolni tasdiqlash"
                />
              </div>
            </div>
            <button
              type="button"
              disabled={
                busy !== null ||
                profileUsername.trim().length < 2 ||
                Boolean(profilePassword && profilePassword.length < 8)
              }
              onClick={() => void updateProfile()}
            >
              {busy === "profile" ? t("loading.action") : "Profilni saqlash"}
            </button>
            <p className="hint-compact">
              Parolni o'zgartirmasangiz, parol maydonlarini bo'sh qoldiring.
            </p>
          </>
        ) : (
          <div className="empty-state">
            <p>
              <Link href="/login?next=/account">{t("nav.login")}</Link>
            </p>
          </div>
        )}
      </section>

      <section className="card">
        <h2>{t("account.tokens")}</h2>
        {me ? (
          <>
            <p className="hint-compact" style={{ marginTop: 0 }}>
              {t("account.tokenHelp")}
            </p>
            <div className="row cols-2">
              <div>
                <label>{t("account.tokenName")}</label>
                <input value={tokenName} onChange={e => setTokenName(e.target.value)} />
              </div>
              <div style={{ alignSelf: "end" }}>
                <button type="button" disabled={busy !== null} onClick={() => void createToken()}>
                  {busy === "token" ? t("account.creatingToken") : t("account.createToken")}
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
                            disabled={busy !== null}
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
        ) : me === undefined ? (
          <div style={{ display: "grid", gap: "0.7rem" }}>
            <div className="skeleton-line" style={{ width: "60%" }} />
            <div className="skeleton-line" style={{ width: "90%" }} />
          </div>
        ) : (
          <div className="empty-state">
            <p>
              {t("account.loginForTokens")} <Link href="/login?next=/account">{t("nav.login")}</Link>
            </p>
          </div>
        )}
      </section>

      <section className="card">
        <div className="toolbar-inline" style={{ justifyContent: "space-between", marginBottom: "1rem" }}>
          <h2 style={{ marginBottom: 0 }}>{t("account.teamServers")}</h2>
          <Link href="/admin" className="button-link secondary">
            {t("account.serverManagement")}
          </Link>
        </div>
        {servers.length > 0 ? (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>{t("account.serverColumn")}</th>
                  <th>Slug</th>
                  <th>{t("account.role")}</th>
                  <th>{t("account.access")}</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {servers.map(server => {
                  const role = roleFor(server, me ?? null);
                  return (
                    <tr key={server.id}>
                      <td>{server.display_name}</td>
                      <td><code>{server.slug}</code></td>
                      <td>
                        <span className="pill">
                          {role === "owner" ? t("common.owner") : role === "editor" ? t("common.editor") : t("common.reader")}
                        </span>
                      </td>
                      <td>
                        {server.is_published === false ? (
                          <span className="pill pill-private">{t("common.private")}</span>
                        ) : (
                          <span className="pill pill-public">{t("common.public")}</span>
                        )}
                      </td>
                      <td>
                        <Link
                          href={`/admin/servers/${encodeURIComponent(server.slug)}`}
                          className="button-link secondary"
                        >
                          {t("common.open")}
                        </Link>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="empty-state">
            <p>{t("account.noServers")}</p>
          </div>
        )}
      </section>
    </main>
  );
}
