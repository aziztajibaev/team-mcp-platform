"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { LANGUAGES, useI18n } from "@/lib/i18n";
import { useTheme } from "@/lib/theme";

export type AppNavProps = {
  /** Jamoa nomi (ixtiyoriy; korporativ multi-deploy uchun NEXT_PUBLIC_TEAM_DISPLAY_NAME) */
  teamLabel?: string;
};

type Me = { id: string; username: string } | null;

const links = [
  { href: "/", labelKey: "nav.home" },
  { href: "/guide", labelKey: "nav.guide" },
  { href: "/admin", labelKey: "nav.servers" },
  { href: "/api-docs", labelKey: "nav.api" },
  { href: "/chat", labelKey: "nav.test" },
  { href: "/observability", labelKey: "nav.monitoring" },
] as const;

export function AppNav({ teamLabel }: AppNavProps) {
  const pathname = usePathname();
  const router = useRouter();
  const { language, setLanguage, t } = useI18n();
  const { theme, toggleTheme } = useTheme();
  const [me, setMe] = useState<Me | undefined>(undefined);
  const [profileOpen, setProfileOpen] = useState(false);
  const themeLabel = t(theme === "dark" ? "theme.dark" : "theme.light");

  const authHref = `/login?next=${encodeURIComponent(pathname || "/admin")}`;

  const loadMe = useCallback(async () => {
    try {
      const r = await fetch(`/api/auth/me?t=${Date.now()}`, {
        credentials: "include",
        cache: "no-store",
        headers: {
          "Cache-Control": "no-store",
          Pragma: "no-cache",
        },
      });
      const data = (await r.json()) as { user: Me };
      setMe(data.user);
    } catch {
      setMe(null);
    }
  }, []);

  useEffect(() => {
    setProfileOpen(false);
    void loadMe();
  }, [pathname, loadMe]);

  useEffect(() => {
    const refreshAuth = () => void loadMe();
    window.addEventListener("focus", refreshAuth);
    window.addEventListener("pageshow", refreshAuth);
    window.addEventListener("mcp-auth-changed", refreshAuth);
    return () => {
      window.removeEventListener("focus", refreshAuth);
      window.removeEventListener("pageshow", refreshAuth);
      window.removeEventListener("mcp-auth-changed", refreshAuth);
    };
  }, [loadMe]);

  useEffect(() => {
    if (!profileOpen) {
      return;
    }
    const closeOnOutsideClick = (event: MouseEvent) => {
      const target = event.target as HTMLElement | null;
      if (!target?.closest(".nav-profile-menu")) {
        setProfileOpen(false);
      }
    };
    window.addEventListener("mousedown", closeOnOutsideClick);
    return () => window.removeEventListener("mousedown", closeOnOutsideClick);
  }, [profileOpen]);

  const logout = async () => {
    await fetch("/api/auth/logout", {
      method: "POST",
      credentials: "include",
      cache: "no-store",
      headers: {
        "Cache-Control": "no-store",
        Pragma: "no-cache",
      },
    });
    setMe(null);
    setProfileOpen(false);
    window.dispatchEvent(new Event("mcp-auth-changed"));
    router.refresh();
  };

  const toggleProfileMenu = () => {
    if (!me) {
      return;
    }
    setProfileOpen(prev => !prev);
  };

  return (
    <header className="nav-root">
      <div className="nav-inner">
        <Link href="/" className="nav-brand">
          <span className="nav-brand-mark">M</span>
          <span className="nav-brand-text">
            <span>{t("brand.name")}</span>
            {teamLabel ? (
              <span className="nav-team-badge" title={t("nav.instanceTitle")}>
                {teamLabel}
              </span>
            ) : null}
          </span>
        </Link>
        <nav className="nav-links" aria-label={t("nav.mainAria")}>
          {links.map(({ href, labelKey }) => {
            const active =
              href === "/admin"
                ? pathname === "/admin" ||
                  pathname.startsWith("/admin/servers") ||
                  pathname.startsWith("/admin/markdown") ||
                  pathname.startsWith("/admin/teams")
                : pathname === href;
            return (
              <Link
                key={href}
                href={href}
                className="nav-link"
                data-active={active ? "true" : "false"}
              >
                {t(labelKey)}
              </Link>
            );
          })}
        </nav>
        <div className="nav-user" aria-label={t("nav.userAria")}>
          <select
            className="nav-language"
            value={language}
            aria-label={t("nav.languageLabel")}
            onChange={e => setLanguage(e.target.value as typeof language)}
          >
            {LANGUAGES.map(lang => (
              <option key={lang.code} value={lang.code}>
                {lang.label}
              </option>
            ))}
          </select>
          <button
            type="button"
            className="nav-theme-toggle"
            data-mode={theme}
            onClick={toggleTheme}
            aria-label={t("theme.toggle")}
            title={t("theme.toggle")}
          >
            <span className="nav-theme-icon" aria-hidden />
            <span className="nav-theme-label">{themeLabel}</span>
          </button>
          {me ? (
            <div className="nav-profile-menu">
              <button
                type="button"
                className="nav-user-link"
                data-active={profileOpen ? "true" : "false"}
                aria-haspopup="menu"
                aria-expanded={profileOpen}
                title={t("nav.accountTitle")}
                onClick={toggleProfileMenu}
              >
                <span className="nav-user-avatar">{me.username.slice(0, 1).toUpperCase()}</span>
                <span className="nav-user-name">{t("nav.profile")}</span>
              </button>
              {profileOpen ? (
                <div className="nav-profile-dropdown" role="menu">
                  <div className="nav-profile-dropdown-head">
                    <span className="nav-user-avatar">{me.username.slice(0, 1).toUpperCase()}</span>
                    <div>
                      <strong>{me.username}</strong>
                      <span>{t("nav.profile")}</span>
                    </div>
                  </div>
                  <Link
                    href="/account"
                    className="nav-profile-item"
                    role="menuitem"
                    onClick={() => setProfileOpen(false)}
                  >
                    {t("nav.editProfile")}
                  </Link>
                  <button
                    type="button"
                    className="nav-profile-item nav-profile-logout"
                    role="menuitem"
                    onClick={() => void logout()}
                  >
                    {t("nav.logout")}
                  </button>
                </div>
              ) : null}
            </div>
          ) : (
            <Link href={authHref} className="nav-login" data-loading={me === undefined ? "true" : "false"}>
              {t("nav.login")}
            </Link>
          )}
        </div>
      </div>
    </header>
  );
}
