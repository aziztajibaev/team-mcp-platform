"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import type { ReactNode } from "react";

export type ThemeMode = "light" | "dark";

const STORAGE_KEY = "mcp-smartup-theme";
const LEGACY_STORAGE_KEY = "knowledge-mcp-theme";
const COOKIE_KEY = "kmcp_theme";
const DEFAULT_THEME: ThemeMode = "dark";

type ThemeContextValue = {
  theme: ThemeMode;
  setTheme: (theme: ThemeMode) => void;
  toggleTheme: () => void;
};

const ThemeContext = createContext<ThemeContextValue | null>(null);

function normalizeTheme(value: string | null | undefined): ThemeMode | null {
  if (value === "light" || value === "dark") {
    return value;
  }
  return null;
}

function readCookieTheme(): ThemeMode | null {
  if (typeof document === "undefined") {
    return null;
  }
  const match = document.cookie
    .split("; ")
    .find(part => part.startsWith(`${COOKIE_KEY}=`));
  return normalizeTheme(match?.split("=")[1]);
}

function readSystemTheme(): ThemeMode | null {
  if (typeof window === "undefined" || !("matchMedia" in window)) {
    return null;
  }
  return window.matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark";
}

function applyTheme(theme: ThemeMode) {
  document.documentElement.dataset.theme = theme;
  document.documentElement.style.colorScheme = theme;
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setThemeState] = useState<ThemeMode>(DEFAULT_THEME);

  useEffect(() => {
    const stored =
      normalizeTheme(window.localStorage.getItem(STORAGE_KEY)) ??
      normalizeTheme(window.localStorage.getItem(LEGACY_STORAGE_KEY));
    const initial =
      stored ??
      readCookieTheme() ??
      normalizeTheme(document.documentElement.dataset.theme) ??
      readSystemTheme() ??
      DEFAULT_THEME;
    setThemeState(initial);
    applyTheme(initial);
    window.localStorage.setItem(STORAGE_KEY, initial);
  }, []);

  const setTheme = useCallback((next: ThemeMode) => {
    setThemeState(next);
    applyTheme(next);
    window.localStorage.setItem(STORAGE_KEY, next);
    document.cookie = `${COOKIE_KEY}=${next}; path=/; max-age=31536000; SameSite=Lax`;
  }, []);

  const toggleTheme = useCallback(() => {
    setTheme(theme === "dark" ? "light" : "dark");
  }, [setTheme, theme]);

  const value = useMemo<ThemeContextValue>(
    () => ({ theme, setTheme, toggleTheme }),
    [theme, setTheme, toggleTheme]
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) {
    throw new Error("useTheme must be used inside ThemeProvider");
  }
  return ctx;
}
