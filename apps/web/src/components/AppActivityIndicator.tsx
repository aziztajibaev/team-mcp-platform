"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { useI18n } from "@/lib/i18n";

type ActivityState = {
  active: boolean;
  label: string;
};

function isModifiedClick(event: MouseEvent): boolean {
  return event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0;
}

function isInternalNavigation(anchor: HTMLAnchorElement): boolean {
  if (anchor.target || anchor.hasAttribute("download")) {
    return false;
  }

  const url = new URL(anchor.href, window.location.href);
  if (url.origin !== window.location.origin) {
    return false;
  }

  return url.href !== window.location.href;
}

export function AppActivityIndicator() {
  const pathname = usePathname();
  const { t } = useI18n();
  const [activity, setActivity] = useState<ActivityState>({
    active: false,
    label: t("loading.action"),
  });

  const activeFetchesRef = useRef(0);
  const navigationPendingRef = useRef(false);
  const interactionUntilRef = useRef(0);
  const hideTimerRef = useRef<number | null>(null);
  const navFallbackTimerRef = useRef<number | null>(null);
  const actionFallbackTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (activity.active) {
      setActivity(prev => ({ ...prev, label: t("loading.action") }));
    }
  }, [t]);

  useEffect(() => {
    const clearHideTimer = () => {
      if (hideTimerRef.current) {
        window.clearTimeout(hideTimerRef.current);
        hideTimerRef.current = null;
      }
    };

    const show = (label: string) => {
      clearHideTimer();
      setActivity({ active: true, label });
    };

    const hideWhenIdle = () => {
      if (activeFetchesRef.current > 0 || navigationPendingRef.current) {
        return;
      }
      clearHideTimer();
      hideTimerRef.current = window.setTimeout(() => {
        setActivity(prev => ({ ...prev, active: false }));
      }, 220);
    };

    const originalFetch = window.fetch.bind(window);
    const patchedFetch: typeof window.fetch = async (...args) => {
      const trackActivity =
        navigationPendingRef.current || Date.now() < interactionUntilRef.current;
      if (trackActivity) {
        activeFetchesRef.current += 1;
        show(t("loading.request"));
      }
      try {
        return await originalFetch(...args);
      } finally {
        if (trackActivity) {
          activeFetchesRef.current = Math.max(0, activeFetchesRef.current - 1);
          hideWhenIdle();
        }
      }
    };

    const handleClick = (event: MouseEvent) => {
      if (isModifiedClick(event)) {
        return;
      }
      const target = event.target instanceof Element ? event.target : null;
      const button = target?.closest("button");
      if (button instanceof HTMLButtonElement) {
        if (
          button.disabled ||
          button.dataset.globalLoading === "false" ||
          button.closest(".editor-toolbar") ||
          button.closest(".nav-theme-toggle")
        ) {
          return;
        }
        interactionUntilRef.current = Date.now() + 3000;
        show(t("loading.action"));
        if (actionFallbackTimerRef.current) {
          window.clearTimeout(actionFallbackTimerRef.current);
        }
        actionFallbackTimerRef.current = window.setTimeout(() => {
          hideWhenIdle();
        }, 700);
        return;
      }

      const anchor = target?.closest("a[href]");
      if (!(anchor instanceof HTMLAnchorElement) || !isInternalNavigation(anchor)) {
        return;
      }

      interactionUntilRef.current = Date.now() + 8000;
      navigationPendingRef.current = true;
      show(t("loading.page"));
      if (navFallbackTimerRef.current) {
        window.clearTimeout(navFallbackTimerRef.current);
      }
      navFallbackTimerRef.current = window.setTimeout(() => {
        navigationPendingRef.current = false;
        hideWhenIdle();
      }, 8000);
    };

    window.fetch = patchedFetch;
    document.addEventListener("click", handleClick, true);

    return () => {
      if (window.fetch === patchedFetch) {
        window.fetch = originalFetch;
      }
      document.removeEventListener("click", handleClick, true);
      clearHideTimer();
      if (navFallbackTimerRef.current) {
        window.clearTimeout(navFallbackTimerRef.current);
      }
      if (actionFallbackTimerRef.current) {
        window.clearTimeout(actionFallbackTimerRef.current);
      }
    };
  }, [t]);

  useEffect(() => {
    navigationPendingRef.current = false;
    if (navFallbackTimerRef.current) {
      window.clearTimeout(navFallbackTimerRef.current);
      navFallbackTimerRef.current = null;
    }
    if (activeFetchesRef.current === 0) {
      hideTimerRef.current = window.setTimeout(() => {
        setActivity(prev => ({ ...prev, active: false }));
      }, 220);
    }
  }, [pathname]);

  return (
    <div
      className="app-activity"
      data-active={activity.active ? "true" : "false"}
      aria-hidden={activity.active ? undefined : "true"}
      aria-live="polite"
      aria-atomic="true"
      role="status"
    >
      <div className="app-activity-bar" />
      <div className="app-activity-pill">
        <span className="app-activity-spinner" aria-hidden />
        <span>{activity.label}</span>
      </div>
    </div>
  );
}
