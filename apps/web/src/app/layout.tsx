import type { Metadata } from "next";
import { DM_Sans, JetBrains_Mono } from "next/font/google";
import { AppActivityIndicator } from "@/components/AppActivityIndicator";
import { AppNav } from "@/components/AppNav";
import { SkipLink } from "@/components/SkipLink";
import { I18nProvider } from "@/lib/i18n";
import { ThemeProvider } from "@/lib/theme";
import "@uiw/react-md-editor/markdown-editor.css";
import "./globals.css";

const dmSans = DM_Sans({
  subsets: ["latin", "latin-ext"],
  variable: "--font-dm-sans",
  display: "swap",
});

const jetbrains = JetBrains_Mono({
  subsets: ["latin", "latin-ext"],
  variable: "--font-jetbrains",
  display: "swap",
});

export const metadata: Metadata = {
  title: "MCP Smartup",
  description: "Jamoa hujjatlari, qoidalar va AI agentlar uchun MCP bilim bazasi",
  icons: {
    icon: [{ url: "/icon.svg", type: "image/svg+xml" }],
  },
};

const themeInitScript = `
(() => {
  try {
    const stored =
      window.localStorage.getItem("mcp-smartup-theme") ||
      window.localStorage.getItem("knowledge-mcp-theme");
    const cookie = document.cookie
      .split("; ")
      .find(part => part.startsWith("kmcp_theme="))
      ?.split("=")[1];
    const system =
      window.matchMedia && window.matchMedia("(prefers-color-scheme: light)").matches
        ? "light"
        : "dark";
    const theme = stored === "light" || stored === "dark"
      ? stored
      : cookie === "light" || cookie === "dark"
        ? cookie
        : system;
    document.documentElement.dataset.theme = theme;
    document.documentElement.style.colorScheme = theme;
  } catch {
    document.documentElement.dataset.theme = "dark";
    document.documentElement.style.colorScheme = "dark";
  }
})();
`;

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const teamLabel = process.env.NEXT_PUBLIC_TEAM_DISPLAY_NAME?.trim() || undefined;

  return (
    <html
      lang="uz"
      data-theme="dark"
      className={`${dmSans.variable} ${jetbrains.variable}`}
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
      </head>
      <body className="shell">
        <ThemeProvider>
          <I18nProvider>
            <SkipLink />
            <AppActivityIndicator />
            <AppNav teamLabel={teamLabel} />
            <div className="shell-main" id="main-content" tabIndex={-1}>
              {children}
            </div>
          </I18nProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
