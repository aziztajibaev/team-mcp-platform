"use client";

import { useState } from "react";
import { useI18n } from "@/lib/i18n";

export function CopyButton({
  text,
  label = "Nusxa olish",
}: {
  text: string;
  label?: string;
}) {
  const [state, setState] = useState<"idle" | "done" | "failed">("idle");
  const { t } = useI18n();

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setState("done");
      setTimeout(() => setState("idle"), 2000);
    } catch {
      setState("failed");
      setTimeout(() => setState("idle"), 2000);
    }
  };

  return (
    <button
      type="button"
      className="btn-ghost btn-sm"
      data-global-loading="false"
      aria-live="polite"
      onClick={() => void copy()}
    >
      {state === "done"
        ? `\u2713 ${t("common.copied")}`
        : state === "failed"
          ? t("common.copyFailed")
          : label === "Nusxa olish"
            ? t("common.copy")
            : label}
    </button>
  );
}
