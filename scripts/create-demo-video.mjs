import { createRequire } from "node:module";
import { spawn } from "node:child_process";
import { createServer } from "node:net";
import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";

const require = createRequire(import.meta.url);
const ffmpegPath = require("ffmpeg-static");

const ROOT = process.cwd();
const LOCAL_BASE_URL = process.env.DEMO_BASE_URL ?? "http://localhost:3001";
const PUBLIC_BASE_URL = process.env.DEMO_PUBLIC_URL ?? "https://mcp.greenwhite.uz";
const SERVER_SLUG = process.env.DEMO_SERVER_SLUG ?? "default";
const OUTPUT = process.env.DEMO_OUTPUT
  ? path.resolve(ROOT, process.env.DEMO_OUTPUT)
  : path.join(ROOT, "docs", "mcp-smartup-demo.mp4");
const WORKDIR = path.join(ROOT, "data", "demo-video-work");
const WIDTH = 1600;
const HEIGHT = 900;
const FPS = 10;

const chromeCandidates = [
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
  "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
  "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
];

function wait(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

async function pathExists(filePath) {
  try {
    await fs.access(filePath);
    return true;
  } catch {
    return false;
  }
}

async function findChrome() {
  for (const candidate of chromeCandidates) {
    if (await pathExists(candidate)) {
      return candidate;
    }
  }
  throw new Error("Chrome yoki Edge topilmadi.");
}

async function getFreePort() {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      const port = typeof address === "object" && address ? address.port : null;
      server.close(() => (port ? resolve(port) : reject(new Error("Port olinmadi"))));
    });
    server.on("error", reject);
  });
}

class CdpClient {
  constructor(wsUrl) {
    this.ws = new WebSocket(wsUrl);
    this.id = 0;
    this.pending = new Map();
    this.events = new Map();
  }

  async open() {
    await new Promise((resolve, reject) => {
      this.ws.addEventListener("open", resolve, { once: true });
      this.ws.addEventListener("error", reject, { once: true });
    });
    this.ws.addEventListener("message", event => {
      const msg = JSON.parse(event.data);
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) {
          reject(new Error(msg.error.message ?? JSON.stringify(msg.error)));
        } else {
          resolve(msg.result);
        }
        return;
      }
      if (msg.method && this.events.has(msg.method)) {
        for (const handler of this.events.get(msg.method)) {
          handler(msg.params);
        }
      }
    });
  }

  send(method, params = {}) {
    const id = ++this.id;
    this.ws.send(JSON.stringify({ id, method, params }));
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
    });
  }

  on(method, handler) {
    const handlers = this.events.get(method) ?? [];
    handlers.push(handler);
    this.events.set(method, handlers);
    return () => {
      const next = (this.events.get(method) ?? []).filter(h => h !== handler);
      this.events.set(method, next);
    };
  }

  close() {
    this.ws.close();
  }
}

async function waitForLoad(cdp, timeout = 8000) {
  await new Promise(resolve => {
    const timer = setTimeout(cleanup, timeout);
    const off = cdp.on("Page.loadEventFired", cleanup);
    function cleanup() {
      clearTimeout(timer);
      off();
      resolve();
    }
  });
  await wait(900);
}

async function launchChrome() {
  const chromePath = await findChrome();
  const port = await getFreePort();
  const userDataDir = path.join(os.tmpdir(), `mcp-smartup-demo-${Date.now()}`);
  const chrome = spawn(chromePath, [
    "--headless=new",
    `--remote-debugging-port=${port}`,
    `--user-data-dir=${userDataDir}`,
    `--window-size=${WIDTH},${HEIGHT}`,
    "--force-device-scale-factor=1",
    "--hide-scrollbars",
    "--disable-gpu",
    "--no-first-run",
    "--no-default-browser-check",
    "--allow-file-access-from-files",
    "about:blank",
  ], { stdio: "ignore" });

  for (let i = 0; i < 80; i += 1) {
    try {
      const pages = await fetch(`http://127.0.0.1:${port}/json`);
      const data = await pages.json();
      const page = data.find(item => item.type === "page" && item.webSocketDebuggerUrl);
      if (page) {
        return { chrome, port, userDataDir, wsUrl: page.webSocketDebuggerUrl };
      }
    } catch {
      await wait(150);
    }
  }
  chrome.kill();
  throw new Error("Chrome DevTools endpoint ishga tushmadi.");
}

async function setupPage(cdp) {
  await cdp.send("Page.enable");
  await cdp.send("Runtime.enable");
  await cdp.send("Emulation.setDeviceMetricsOverride", {
    width: WIDTH,
    height: HEIGHT,
    deviceScaleFactor: 1,
    mobile: false,
  });
}

async function navigate(cdp, url) {
  const load = waitForLoad(cdp);
  await cdp.send("Page.navigate", { url });
  await load;
}

async function setDemoPrefs(cdp) {
  await cdp.send("Runtime.evaluate", {
    expression: `
      localStorage.setItem("mcp-smartup-language", "uz");
      localStorage.setItem("mcp-smartup-theme", "dark");
      document.cookie = "kmcp_lang=uz; path=/; max-age=31536000; SameSite=Lax";
      document.cookie = "kmcp_theme=dark; path=/; max-age=31536000; SameSite=Lax";
    `,
  });
}

async function loginIfConfigured(cdp) {
  const username = process.env.DEMO_LOGIN_USER;
  const password = process.env.DEMO_LOGIN_PASSWORD;
  if (!username || !password) {
    return;
  }
  const result = await cdp.send("Runtime.evaluate", {
    expression: `
      fetch("/api/auth/login", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(${JSON.stringify({ username, password })})
      }).then(async response => ({ ok: response.ok, status: response.status, text: await response.text() }))
    `,
    awaitPromise: true,
    returnByValue: true,
    timeout: 10000,
  });
  const value = result.result?.value;
  if (!value?.ok) {
    throw new Error(`Demo login failed: ${value?.status ?? "unknown"} ${value?.text ?? ""}`);
  }
}

async function captureScreenshot(cdp, outFile) {
  const result = await cdp.send("Page.captureScreenshot", {
    format: "jpeg",
    quality: 92,
    fromSurface: true,
    captureBeyondViewport: false,
  });
  await fs.writeFile(outFile, Buffer.from(result.data, "base64"));
}

async function findSourceId() {
  try {
    const res = await fetch(`${LOCAL_BASE_URL}/api/sources`, {
      headers: {
        "x-server-slug": SERVER_SLUG,
        "x-team-slug": SERVER_SLUG,
      },
    });
    const data = await res.json();
    if (Array.isArray(data) && data[0]?.id) {
      return data[0].id;
    }
  } catch {
    // Fall back below.
  }
  return "e858a37f-2774-466b-8440-6077fc5cdc2e";
}

async function captureAppScreens(cdp) {
  const screensDir = path.join(WORKDIR, "screens");
  await fs.rm(screensDir, { recursive: true, force: true });
  await fs.mkdir(screensDir, { recursive: true });
  const sourceId = await findSourceId();
  const routes = [
    ["/", "01-home.jpg"],
    ["/admin", "02-admin.jpg"],
    [`/admin/servers/${encodeURIComponent(SERVER_SLUG)}`, "03-server.jpg"],
    [`/admin/servers/${encodeURIComponent(SERVER_SLUG)}/docs/${encodeURIComponent(sourceId)}?path=docs%2Foverview.md`, "04-docs.jpg"],
    ["/api-docs", "05-api.jpg"],
    ["/chat", "06-search.jpg"],
    ["/observability", "07-monitoring.jpg"],
  ];

  const captures = [];
  for (const [route, fileName] of routes) {
    await navigate(cdp, `${LOCAL_BASE_URL}${route}`);
    await setDemoPrefs(cdp);
    await wait(1600);
    const outFile = path.join(screensDir, fileName);
    await captureScreenshot(cdp, outFile);
    captures.push({ route, fileName, path: outFile });
  }
  return captures;
}

function fileUrl(filePath) {
  return `file:///${filePath.replaceAll("\\", "/").replaceAll(" ", "%20")}`;
}

async function writeCompositionHtml(captures) {
  const slides = [
    {
      image: captures[0].fileName,
      title: "MCP Smartup",
      text: "Jamoa bilim bazasi, API va MCP ulanishi bitta boshqaruv oynasida.",
      tag: "Bosh sahifa",
    },
    {
      image: captures[1].fileName,
      title: "Serverlar va ruxsatlar",
      text: "Serverlar, xususiy/ochiq holat, egalar va hammualliflar bir joyda boshqariladi.",
      tag: "Server boshqaruvi",
    },
    {
      image: captures[2].fileName,
      title: "Agentga ulanish",
      text: "Har bir server uchun tayyor MCP endpoint va mcp.json konfiguratsiyasi olinadi.",
      tag: "MCP endpoint",
    },
    {
      image: captures[3].fileName,
      title: "Markdown editor",
      text: "Hujjat yozish, preview ko'rish, saqlash va indeksga tushirish jarayoni bitta oynada.",
      tag: "Hujjatlar",
    },
    {
      image: captures[4].fileName,
      title: "AI uchun API",
      text: "AI bootstrap server, source va doclarni token orqali avtomatik yaratadi.",
      tag: "API docs",
    },
    {
      image: captures[5].fileName,
      title: "Qidiruvni sinash",
      text: "Agent ulanmasdan oldin indekslangan bilim bazasini web orqali tekshirish mumkin.",
      tag: "Search",
    },
    {
      image: captures[6].fileName,
      title: "Monitoring",
      text: "Tool calls va sync runs ko'rinadi, katta jamoa uchun nazorat va troubleshooting osonlashadi.",
      tag: "Observability",
    },
    {
      image: captures[0].fileName,
      title: "mcp.greenwhite.uz",
      text: "Jamoa hujjatlari, qoidalar va AI agentlar uchun yagona MCP platforma.",
      tag: "Production URL",
    },
  ];
  const html = `<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=${WIDTH}, initial-scale=1" />
  <style>
    :root { color-scheme: dark; font-family: Inter, Segoe UI, Arial, sans-serif; }
    body { margin: 0; width: ${WIDTH}px; height: ${HEIGHT}px; overflow: hidden; background: #080b0f; }
    .stage { position: relative; width: ${WIDTH}px; height: ${HEIGHT}px; overflow: hidden; background: #080b0f; }
    .shot { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; transform-origin: center; filter: brightness(0.78) saturate(1.08); }
    .vignette { position: absolute; inset: 0; background:
      linear-gradient(90deg, rgba(8,11,15,0.86), rgba(8,11,15,0.15) 48%, rgba(8,11,15,0.62)),
      linear-gradient(180deg, rgba(8,11,15,0.18), rgba(8,11,15,0.82)); }
    .grid { position: absolute; inset: 0; opacity: .26; background-image:
      linear-gradient(rgba(97,221,184,.14) 1px, transparent 1px),
      linear-gradient(90deg, rgba(122,183,234,.11) 1px, transparent 1px);
      background-size: 52px 52px; }
    .brand { position: absolute; top: 44px; left: 54px; display: flex; align-items: center; gap: 14px; color: #fff; font-weight: 800; font-size: 27px; }
    .mark { width: 44px; height: 44px; border-radius: 12px; display: grid; place-items: center; background: linear-gradient(145deg, #61ddb8, #2fb894); box-shadow: 0 0 34px rgba(97,221,184,.36); }
    .url { position: absolute; top: 54px; right: 58px; color: #d8ded7; font-family: Consolas, monospace; font-weight: 700; font-size: 20px; padding: 10px 16px; border: 1px solid rgba(97,221,184,.28); border-radius: 999px; background: rgba(13,15,18,.72); }
    .caption { position: absolute; left: 56px; bottom: 82px; width: 760px; padding: 28px 30px; border: 1px solid rgba(97,221,184,.25); border-radius: 12px; background: linear-gradient(180deg, rgba(21,24,29,.92), rgba(13,15,18,.90)); box-shadow: 0 24px 70px rgba(0,0,0,.42); }
    .tag { display: inline-flex; margin-bottom: 14px; padding: 5px 10px; border-radius: 7px; color: #61ddb8; background: rgba(47,184,148,.18); text-transform: uppercase; letter-spacing: .08em; font-size: 14px; font-weight: 900; }
    h1 { margin: 0 0 10px; color: #fff; font-size: 50px; line-height: 1.05; letter-spacing: 0; }
    p { margin: 0; color: #d8ded7; font-size: 25px; line-height: 1.45; font-weight: 650; }
    .progress { position: absolute; left: 56px; right: 56px; bottom: 34px; height: 5px; border-radius: 999px; background: rgba(255,255,255,.13); overflow: hidden; }
    .bar { height: 100%; width: 0; border-radius: inherit; background: linear-gradient(90deg, #61ddb8, #7ab7ea); }
  </style>
</head>
<body>
  <div class="stage">
    <img class="shot" id="shot" src="" />
    <div class="vignette"></div>
    <div class="grid"></div>
    <div class="brand"><div class="mark">M</div><span>MCP Smartup</span></div>
    <div class="url">${PUBLIC_BASE_URL.replace(/^https?:\/\//, "")}</div>
    <div class="caption" id="caption">
      <div class="tag" id="tag"></div>
      <h1 id="title"></h1>
      <p id="text"></p>
    </div>
    <div class="progress"><div class="bar" id="bar"></div></div>
  </div>
  <script>
    const slides = ${JSON.stringify(slides)};
    const fps = ${FPS};
    const secondsPerSlide = 5;
    const screensBase = ${JSON.stringify(fileUrl(path.join(WORKDIR, "screens")) + "/")};
    const totalFrames = slides.length * secondsPerSlide * fps;
    const img = document.getElementById("shot");
    const title = document.getElementById("title");
    const text = document.getElementById("text");
    const tag = document.getElementById("tag");
    const caption = document.getElementById("caption");
    const bar = document.getElementById("bar");
    const preload = slides.map(s => {
      const image = new Image();
      image.src = screensBase + s.image;
      return image.decode().catch(() => {});
    });
    window.ready = Promise.all(preload);
    window.renderFrame = async function(frame) {
      await window.ready;
      const slideFrames = secondsPerSlide * fps;
      const index = Math.min(slides.length - 1, Math.floor(frame / slideFrames));
      const local = (frame % slideFrames) / slideFrames;
      const slide = slides[index];
      img.src = screensBase + slide.image;
      img.style.transform = "scale(" + (1.03 + local * 0.035).toFixed(4) + ")";
      caption.style.transform = "translateY(" + ((1 - Math.min(1, local * 5)) * 18).toFixed(2) + "px)";
      caption.style.opacity = String(Math.min(1, local * 5));
      tag.textContent = slide.tag;
      title.textContent = slide.title;
      text.textContent = slide.text;
      bar.style.width = ((frame + 1) / totalFrames * 100).toFixed(2) + "%";
      return true;
    };
  </script>
</body>
</html>`;
  const outFile = path.join(WORKDIR, "composition.html");
  await fs.writeFile(outFile, html, "utf8");
  return outFile;
}

async function renderFrames(cdp, htmlFile, totalFrames) {
  const framesDir = path.join(WORKDIR, "frames");
  await fs.rm(framesDir, { recursive: true, force: true });
  await fs.mkdir(framesDir, { recursive: true });
  await navigate(cdp, fileUrl(htmlFile));
  await cdp.send("Runtime.evaluate", {
    expression: "window.ready",
    awaitPromise: true,
    timeout: 10000,
  });

  for (let frame = 0; frame < totalFrames; frame += 1) {
    await cdp.send("Runtime.evaluate", {
      expression: `window.renderFrame(${frame})`,
      awaitPromise: true,
      timeout: 10000,
    });
    const outFile = path.join(framesDir, `frame_${String(frame).padStart(4, "0")}.jpg`);
    await captureScreenshot(cdp, outFile);
    if (frame % 50 === 0) {
      process.stdout.write(`frame ${frame}/${totalFrames}\n`);
    }
  }
  return framesDir;
}

async function encodeVideo(framesDir) {
  await fs.mkdir(path.dirname(OUTPUT), { recursive: true });
  await fs.rm(OUTPUT, { force: true });
  await new Promise((resolve, reject) => {
    const ffmpeg = spawn(ffmpegPath, [
      "-y",
      "-framerate", String(FPS),
      "-i", path.join(framesDir, "frame_%04d.jpg"),
      "-c:v", "libx264",
      "-preset", "medium",
      "-crf", "20",
      "-pix_fmt", "yuv420p",
      "-movflags", "+faststart",
      OUTPUT,
    ], { stdio: "inherit" });
    ffmpeg.on("exit", code => {
      if (code === 0) {
        resolve();
      } else {
        reject(new Error(`ffmpeg exit code: ${code}`));
      }
    });
  });
}

async function main() {
  await fs.mkdir(WORKDIR, { recursive: true });
  const chromeSession = await launchChrome();
  const cdp = new CdpClient(chromeSession.wsUrl);
  await cdp.open();
  try {
    await setupPage(cdp);
    await navigate(cdp, LOCAL_BASE_URL);
    await loginIfConfigured(cdp);
    await setDemoPrefs(cdp);
    const captures = await captureAppScreens(cdp);
    const composition = await writeCompositionHtml(captures);
    const totalFrames = 8 * 5 * FPS;
    const framesDir = await renderFrames(cdp, composition, totalFrames);
    await encodeVideo(framesDir);
    console.log(`Video tayyor: ${OUTPUT}`);
  } finally {
    cdp.close();
    chromeSession.chrome.kill();
  }
}

main().catch(error => {
  console.error(error);
  process.exit(1);
});
