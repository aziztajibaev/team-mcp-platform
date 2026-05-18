import { spawn } from "node:child_process";
import http from "node:http";
import { resolve } from "node:path";

const root = process.cwd();
const node = process.execPath;
const services = new Map();
let shuttingDown = false;

const publicHost = process.env.PUBLIC_HOST || "0.0.0.0";
const publicPort = Number.parseInt(process.env.PUBLIC_PORT || "8888", 10);
const webHost = process.env.WEB_HOST || "127.0.0.1";
const webPort = Number.parseInt(process.env.WEB_PORT || "3001", 10);
const mcpHost = process.env.MCP_HTTP_HOST || "127.0.0.1";
const mcpPort = Number.parseInt(process.env.MCP_PORT || "3000", 10);

function log(name, data) {
  for (const line of data.toString().split(/\r?\n/)) {
    if (line) {
      console.log(`[${name}] ${line}`);
    }
  }
}

function runOnce(name, command, args, options = {}) {
  return new Promise((resolvePromise, reject) => {
    const child = spawn(command, args, {
      cwd: root,
      env: process.env,
      stdio: ["ignore", "pipe", "pipe"],
      ...options,
    });

    child.stdout.on("data", data => log(name, data));
    child.stderr.on("data", data => log(name, data));
    child.on("error", reject);
    child.on("exit", code => {
      if (code === 0) {
        resolvePromise();
      } else {
        reject(new Error(`${name} exited with code ${code}`));
      }
    });
  });
}

function startService(name, command, args, options = {}) {
  const child = spawn(command, args, {
    cwd: root,
    env: process.env,
    stdio: ["ignore", "pipe", "pipe"],
    ...options,
  });

  services.set(name, child);
  child.stdout.on("data", data => log(name, data));
  child.stderr.on("data", data => log(name, data));
  child.on("exit", code => {
    services.delete(name);
    if (!shuttingDown) {
      console.error(`[${name}] stopped with code ${code}`);
      shutdown(code || 1);
    }
  });
  child.on("error", err => {
    console.error(`[${name}] ${err.message}`);
    shutdown(1);
  });
  return child;
}

function shutdown(code = 0) {
  if (shuttingDown) {
    return;
  }
  shuttingDown = true;

  for (const child of services.values()) {
    child.kill("SIGTERM");
  }

  setTimeout(() => {
    for (const child of services.values()) {
      child.kill("SIGKILL");
    }
    process.exit(code);
  }, 5000).unref();
}

function stripHopByHopHeaders(headers) {
  const blocked = new Set([
    "connection",
    "keep-alive",
    "proxy-authenticate",
    "proxy-authorization",
    "te",
    "trailer",
    "transfer-encoding",
    "upgrade",
  ]);

  return Object.fromEntries(
    Object.entries(headers).filter(([key]) => !blocked.has(key.toLowerCase()))
  );
}

function startProxy() {
  const server = http.createServer((req, res) => {
    const isMcp =
      req.url === "/mcp" || req.url?.startsWith("/mcp?") || req.url?.startsWith("/mcp/");
    const targetHost = isMcp ? mcpHost : webHost;
    const targetPort = isMcp ? mcpPort : webPort;

    const headers = stripHopByHopHeaders(req.headers);
    headers.host = `${targetHost}:${targetPort}`;
    headers["x-forwarded-host"] = req.headers.host || "";
    headers["x-forwarded-proto"] = "http";
    headers["x-forwarded-for"] = [
      req.socket.remoteAddress,
      req.headers["x-forwarded-for"],
    ]
      .filter(Boolean)
      .join(", ");

    const proxyReq = http.request(
      {
        host: targetHost,
        port: targetPort,
        method: req.method,
        path: req.url,
        headers,
      },
      proxyRes => {
        res.writeHead(proxyRes.statusCode || 502, stripHopByHopHeaders(proxyRes.headers));
        proxyRes.pipe(res);
      }
    );

    proxyReq.on("error", err => {
      res.writeHead(502, { "content-type": "application/json" });
      res.end(JSON.stringify({ ok: false, error: err.message }));
    });

    req.pipe(proxyReq);
  });

  server.listen(publicPort, publicHost, () => {
    console.log(
      `[proxy] listening on http://${publicHost}:${publicPort} -> web ${webHost}:${webPort}, mcp ${mcpHost}:${mcpPort}`
    );
  });
}

process.on("SIGTERM", () => shutdown(0));
process.on("SIGINT", () => shutdown(0));

await runOnce("migrate", node, [resolve(root, "packages/db/dist/migrate.js")]);
startService("mcp", node, [resolve(root, "apps/mcp-server/dist/index.js")]);
startService("web", node, [
  resolve(root, "node_modules/next/dist/bin/next"),
  "start",
  "-p",
  String(webPort),
  "-H",
  webHost,
], {
  cwd: resolve(root, "apps/web"),
});
startProxy();
