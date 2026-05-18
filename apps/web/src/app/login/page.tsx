"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import type { FormEvent } from "react";
import { Suspense, useMemo, useState } from "react";
import { useI18n } from "@/lib/i18n";

function EyeIcon({ off = false }: { off?: boolean }) {
  return (
    <svg
      aria-hidden="true"
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6S2 12 2 12Z" />
      <circle cx="12" cy="12" r="3" />
      {off ? <path d="m4 4 16 16" /> : null}
    </svg>
  );
}

function LoginInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { t } = useI18n();
  const next = searchParams.get("next") || "/admin";
  const [mode, setMode] = useState<"login" | "register">("login");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const passwordReady = password.length >= 8;
  const usernameReady = username.trim().length >= 2;
  const confirmReady = mode === "login" || (confirmPassword.length > 0 && confirmPassword === password);
  const canSubmit = usernameReady && passwordReady && confirmReady && !busy;
  const destinationLabel = useMemo(() => {
    if (next.startsWith("/admin")) {
      return t("login.destinationServers");
    }
    if (next.startsWith("/api-docs")) {
      return t("login.destinationApi");
    }
    return t("login.destinationWorkspace");
  }, [next, t]);

  const switchMode = (nextMode: "login" | "register") => {
    setMode(nextMode);
    setError(null);
    setConfirmPassword("");
  };

  const submit = async (event?: FormEvent<HTMLFormElement>) => {
    event?.preventDefault();
    if (!canSubmit) {
      if (!usernameReady) {
        setError(t("login.usernameHelp"));
      } else if (!passwordReady) {
        setError(t("login.passwordHelp"));
      } else if (!confirmReady) {
        setError(t("login.confirmMismatch"));
      }
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const path = mode === "login" ? "/api/auth/login" : "/api/auth/register";
      const r = await fetch(path, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ username: username.trim(), password }),
      });
      const data: unknown = await r.json();
      if (!r.ok) {
        const msg =
          data && typeof data === "object" && "error" in data
            ? String((data as { error?: string }).error)
            : JSON.stringify(data);
        throw new Error(msg);
      }
      window.dispatchEvent(new Event("mcp-auth-changed"));
      router.push(next);
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="auth-page">
      <section className="auth-shell" aria-labelledby="auth-title">
        <div className="auth-intro">
          <span className="auth-kicker">{t("login.kicker")}</span>
          <h1 id="auth-title">
            {mode === "login" ? t("login.titleLogin") : t("login.titleRegister")}
          </h1>
          <p>{mode === "login" ? t("login.subtitleLogin") : t("login.subtitleRegister")}</p>
          <div className="auth-route">
            <span>{t("login.afterSubmit")}</span>
            <strong>{destinationLabel}</strong>
          </div>
          <div className="auth-benefits" aria-label={t("login.benefitsLabel")}>
            <span>{t("login.benefitServers")}</span>
            <span>{t("login.benefitTokens")}</span>
            <span>{t("login.benefitPrivate")}</span>
          </div>
        </div>

        <form className="auth-card" onSubmit={event => void submit(event)}>
          <div className="segment-control auth-tabs">
            <button
              type="button"
              data-active={mode === "login" ? "true" : "false"}
              onClick={() => switchMode("login")}
            >
              {t("login.login")}
            </button>
            <button
              type="button"
              data-active={mode === "register" ? "true" : "false"}
              onClick={() => switchMode("register")}
            >
              {t("login.register")}
            </button>
          </div>

          {error ? <div className="alert alert-error auth-alert">{error}</div> : null}

          <div className="form-field">
            <label htmlFor="auth-username">{t("login.username")}</label>
            <input
              id="auth-username"
              value={username}
              onChange={e => setUsername(e.target.value)}
              autoComplete="username"
              placeholder={t("login.usernamePlaceholder")}
              aria-describedby="auth-username-help"
            />
            <p id="auth-username-help" className="field-help">
              {t("login.usernameHelp")}
            </p>
          </div>

          <div className="form-field">
            <label htmlFor="auth-password">{t("login.password")}</label>
            <div className="password-field">
              <input
                id="auth-password"
                type={showPassword ? "text" : "password"}
                value={password}
                onChange={e => setPassword(e.target.value)}
                autoComplete={mode === "login" ? "current-password" : "new-password"}
                placeholder={t("login.passwordPlaceholder")}
                aria-describedby="auth-password-help"
              />
              <button
                type="button"
                className="password-toggle"
                onClick={() => setShowPassword(value => !value)}
                aria-label={showPassword ? t("login.hidePassword") : t("login.showPassword")}
                title={showPassword ? t("login.hidePassword") : t("login.showPassword")}
              >
                <EyeIcon off={showPassword} />
              </button>
            </div>
            <p id="auth-password-help" className="field-help">
              {t("login.passwordHelp")}
            </p>
          </div>

          {mode === "register" ? (
            <div className="form-field">
              <label htmlFor="auth-confirm">{t("login.confirmPassword")}</label>
              <div className="password-field">
                <input
                  id="auth-confirm"
                  type={showPassword ? "text" : "password"}
                  value={confirmPassword}
                  onChange={e => setConfirmPassword(e.target.value)}
                  autoComplete="new-password"
                  placeholder={t("login.confirmPlaceholder")}
                />
                <button
                  type="button"
                  className="password-toggle"
                  onClick={() => setShowPassword(value => !value)}
                  aria-label={showPassword ? t("login.hidePassword") : t("login.showPassword")}
                  title={showPassword ? t("login.hidePassword") : t("login.showPassword")}
                >
                  <EyeIcon off={showPassword} />
                </button>
              </div>
            </div>
          ) : null}

          <div className="auth-checklist">
            <span data-ready={usernameReady ? "true" : "false"}>{t("login.checkUsername")}</span>
            <span data-ready={passwordReady ? "true" : "false"}>{t("login.checkPassword")}</span>
            {mode === "register" ? (
              <span data-ready={confirmReady ? "true" : "false"}>{t("login.checkConfirm")}</span>
            ) : null}
          </div>

          <button type="submit" className="auth-submit" disabled={!canSubmit}>
            {busy ? t("common.loading") : mode === "login" ? t("login.login") : t("login.create")}
          </button>

          {mode === "register" ? (
            <p className="hint-compact auth-note">{t("login.registrationOpen")}</p>
          ) : null}

          <Link href="/admin" className="link-back auth-back">
            &larr; {t("login.backServers")}
          </Link>
        </form>
      </section>
    </main>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={<main className="page">...</main>}>
      <LoginInner />
    </Suspense>
  );
}
