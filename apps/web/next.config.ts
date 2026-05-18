import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  transpilePackages: ["@team-mcp/db", "@team-mcp/ingest", "@team-mcp/shared"],
  async rewrites() {
    const mcpTarget =
      process.env.MCP_INTERNAL_URL ??
      `http://${process.env.MCP_HTTP_HOST ?? "127.0.0.1"}:${process.env.MCP_PORT ?? "3000"}/mcp`;

    return [
      {
        source: "/mcp",
        destination: mcpTarget,
      },
      {
        source: "/mcp/:path*",
        destination: `${mcpTarget}/:path*`,
      },
    ];
  },
  async redirects() {
    return [
      {
        source: "/admin/teams/:path*",
        destination: "/admin/servers/:path*",
        permanent: false,
      },
    ];
  },
};

export default nextConfig;
