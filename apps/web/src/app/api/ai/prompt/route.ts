import { NextResponse } from "next/server";
import { buildMcpSmartupAgentPrompt, DEFAULT_AGENT_SERVER_SLUG } from "@/lib/ai-agent-prompt";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const serverSlug = url.searchParams.get("server")?.trim() || DEFAULT_AGENT_SERVER_SLUG;
  const forwardedHost = request.headers.get("x-forwarded-host") || request.headers.get("host");
  const forwardedProto = request.headers.get("x-forwarded-proto") || url.protocol.replace(":", "");
  const publicMcpUrl = process.env.NEXT_PUBLIC_MCP_HTTP_URL;
  const baseUrl = publicMcpUrl
    ? new URL(publicMcpUrl).origin
    : `${forwardedProto}://${forwardedHost ?? url.host}`;
  const prompt = buildMcpSmartupAgentPrompt({ baseUrl, serverSlug });

  return NextResponse.json(
    {
      ok: true,
      prompt,
      usage:
        "Give this prompt to an AI agent before connecting it to MCP Smartup or before asking it to create/edit docs through REST.",
      endpoints: {
        visualDocs: "/api-docs",
        jsonReference: "/api/reference",
        health: "/api/health",
        databaseStatus: "/api/db-status",
        bootstrap: "/api/ai/bootstrap",
        auth: {
          me: "/api/auth/me",
          login: "POST /api/auth/login",
          register: "POST /api/auth/register",
          logout: "POST /api/auth/logout",
          tokens: "GET/POST /api/auth/tokens",
          revokeToken: "DELETE /api/auth/tokens/:id",
        },
        servers: {
          list: "GET /api/servers",
          create: "POST /api/servers",
          get: "GET /api/servers/:slug",
          update: "PATCH /api/servers/:slug",
          delete: "DELETE /api/servers/:slug",
          members: "GET/POST/DELETE /api/servers/:slug/members",
        },
        sources: {
          list: "GET /api/sources with x-server-slug",
          create: "POST /api/sources with x-server-slug",
          get: "GET /api/sources/:id",
          update: "PATCH /api/sources/:id",
          delete: "DELETE /api/sources/:id",
        },
        singleDocRead: "/api/web-docs?sourceId=<uuid>&path=<path>",
        singleDocUpsert: "POST /api/web-docs with the same sourceId and path",
        singleDocDelete: "DELETE /api/web-docs with sourceId and path",
        sync: "POST /api/sync",
        search: "/api/search?q=<query>&server=<slug>",
        monitoring: {
          toolCalls: "/api/observability/tool-calls",
          syncRuns: "/api/observability/sync-runs",
        },
      },
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}
