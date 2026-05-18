import { NextResponse } from "next/server";

export async function GET() {
  return NextResponse.json({
    ok: true,
    web: "team-mcp-web",
    mcpUrl: process.env.NEXT_PUBLIC_MCP_HTTP_URL ?? "https://mcp.greenwhite.uz/mcp",
  });
}
