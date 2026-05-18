import { createRequire } from "node:module";
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright";
import { Client } from "ssh2";

const require = createRequire(import.meta.url);
const ffmpegPath = require("ffmpeg-static");

const ROOT = process.cwd();
const BASE_URL = process.env.DEMO_BASE_URL ?? "https://mcp.greenwhite.uz";
const PUBLIC_URL = `${BASE_URL.replace(/\/$/, "")}/`;
const PUBLIC_HOST = BASE_URL.replace(/^https?:\/\//, "").replace(/\/$/, "");
const AUTH_USER = process.env.DEMO_AUTH_USER ?? "admin";
const OUTPUT = process.env.DEMO_OUTPUT
  ? path.resolve(ROOT, process.env.DEMO_OUTPUT)
  : path.join(ROOT, "docs", "mcp-smartup-account-tour.mp4");
const WORKDIR = path.join(ROOT, "data", "account-tour-video-work");
const WIDTH = 1600;
const HEIGHT = 900;
const FPS = 20;
const SECONDS_PER_SLIDE = 4.2;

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

function shQuote(value) {
  return `'${value.replace(/'/g, `'\\''`)}'`;
}

function runRemote(command) {
  const host = process.env.DEMO_SSH_HOST;
  const username = process.env.DEMO_SSH_USER;
  const password = process.env.DEMO_SSH_PASSWORD;
  if (!host || !username || !password) {
    throw new Error("DEMO_SSH_HOST, DEMO_SSH_USER va DEMO_SSH_PASSWORD kerak.");
  }

  return new Promise((resolve, reject) => {
    const conn = new Client();
    conn
      .on("ready", () => {
        conn.exec(command, (err, stream) => {
          if (err) {
            conn.end();
            reject(err);
            return;
          }
          let stdout = "";
          let stderr = "";
          stream
            .on("close", code => {
              conn.end();
              if (code === 0) {
                resolve(stdout);
              } else {
                reject(new Error(stderr.trim() || `Remote command failed: ${code}`));
              }
            })
            .on("data", data => {
              stdout += data.toString();
            });
          stream.stderr.on("data", data => {
            stderr += data.toString();
          });
        });
      })
      .on("error", reject)
      .connect({ host, username, password, readyTimeout: 15000 });
  });
}

async function createRemoteSession() {
  if (process.env.DEMO_SESSION_TOKEN) {
    return {
      token: process.env.DEMO_SESSION_TOKEN,
      user: { username: AUTH_USER },
      cleanup: async () => {},
    };
  }

  const script = `
const { DatabaseSync } = require("node:sqlite");
const { randomBytes, randomUUID, createHash } = require("node:crypto");
const db = new DatabaseSync("/app/data/teammcp.db");
const user = db.prepare("SELECT id, username FROM users WHERE username = ? COLLATE NOCASE").get(${JSON.stringify(AUTH_USER)});
if (!user) throw new Error("User not found: ${AUTH_USER.replaceAll('"', '\\"')}");
const token = randomBytes(32).toString("hex");
const hash = createHash("sha256").update(token, "utf8").digest("hex");
const expiresAt = new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString();
db.prepare("INSERT INTO sessions (id, user_id, token_hash, expires_at) VALUES (?, ?, ?, ?)").run(randomUUID(), user.id, hash, expiresAt);
console.log(JSON.stringify({ token, user }));
`;
  const out = await runRemote(`docker exec mcp-smartup node -e ${shQuote(script)}`);
  const parsed = JSON.parse(out);
  return {
    token: parsed.token,
    user: parsed.user,
    cleanup: async () => {
      const hash = createHash("sha256").update(parsed.token, "utf8").digest("hex");
      const cleanupScript = `
const { DatabaseSync } = require("node:sqlite");
const db = new DatabaseSync("/app/data/teammcp.db");
db.prepare("DELETE FROM sessions WHERE token_hash = ?").run(${JSON.stringify(hash)});
`;
      await runRemote(`docker exec mcp-smartup node -e ${shQuote(cleanupScript)}`);
    },
  };
}

async function getFrontendSourceInfo() {
  const script = `
const { DatabaseSync } = require("node:sqlite");
const db = new DatabaseSync("/app/data/teammcp.db");
const source = db.prepare("SELECT s.id FROM sources s JOIN teams t ON t.id = s.team_id WHERE t.slug = 'frontend-team' ORDER BY CASE WHEN s.name LIKE '%Kernel%' THEN 0 ELSE 1 END, s.created_at DESC LIMIT 1").get();
const doc = source ? db.prepare("SELECT path FROM doc_chunks WHERE source_id = ? ORDER BY updated_at DESC LIMIT 1").get(source.id) : null;
console.log(JSON.stringify({ sourceId: source?.id ?? null, docPath: doc?.path ?? null }));
`;
  try {
    const out = await runRemote(`docker exec mcp-smartup node -e ${shQuote(script)}`);
    return JSON.parse(out);
  } catch {
    return { sourceId: null, docPath: null };
  }
}

async function captureScreens(sessionToken, sourceInfo) {
  const screensDir = path.join(WORKDIR, "screens");
  await fs.rm(screensDir, { recursive: true, force: true });
  await fs.mkdir(screensDir, { recursive: true });

  const executablePath = await findChrome();
  const browser = await chromium.launch({ executablePath, headless: true });
  const context = await browser.newContext({
    viewport: { width: WIDTH, height: HEIGHT },
    deviceScaleFactor: 1,
    locale: "uz-UZ",
  });
  await context.addInitScript(() => {
    localStorage.setItem("mcp-smartup-language", "uz");
    localStorage.setItem("mcp-smartup-theme", "dark");
  });
  await context.addCookies([
    { name: "mcp_session", value: sessionToken, url: BASE_URL, httpOnly: true, secure: true, sameSite: "Lax" },
    { name: "kmcp_lang", value: "uz", url: BASE_URL, secure: true, sameSite: "Lax" },
    { name: "kmcp_theme", value: "dark", url: BASE_URL, secure: true, sameSite: "Lax" },
  ]);

  const page = await context.newPage();
  await page.addStyleTag({
    content: `
      * { caret-color: transparent !important; }
      html { scroll-behavior: auto !important; }
      body { overflow-x: hidden !important; }
    `,
  }).catch(() => {});

  const docRoute =
    sourceInfo.sourceId && sourceInfo.docPath
      ? `/admin/servers/frontend-team/docs/${encodeURIComponent(sourceInfo.sourceId)}?path=${encodeURIComponent(sourceInfo.docPath)}`
      : "/admin/servers/frontend-team";

  const routes = [
    { route: "/", fileName: "01-home.jpg" },
    { route: "/account", fileName: "02-account.jpg" },
    { route: "/admin", fileName: "03-servers.jpg" },
    { route: "/admin/servers/frontend-team", fileName: "04-frontend-team.jpg" },
    { route: docRoute, fileName: "05-docs.jpg" },
    { route: "/api-docs", fileName: "06-api.jpg" },
    { route: "/observability", fileName: "07-monitoring.jpg" },
  ];

  const captures = [];
  for (const item of routes) {
    await page.goto(`${BASE_URL}${item.route}`, { waitUntil: "domcontentloaded", timeout: 45000 });
    await page.waitForLoadState("networkidle", { timeout: 12000 }).catch(() => {});
    await wait(1600);
    await page.evaluate(() => window.scrollTo(0, 0)).catch(() => {});
    const outFile = path.join(screensDir, item.fileName);
    await page.screenshot({ path: outFile, type: "jpeg", quality: 92, fullPage: false });
    captures.push({ ...item, path: outFile });
  }

  await browser.close();
  return captures;
}

function fileUrl(filePath) {
  return `file:///${filePath.replaceAll("\\", "/").replaceAll(" ", "%20")}`;
}

async function writeCompositionHtml(captures, username) {
  const slides = [
    {
      image: captures[0].fileName,
      kicker: "MCP Smartup",
      title: "Jamoa uchun markazlashgan MCP server",
      text: "Hujjatlar, qoidalar, API va AI agentlar bitta production manzil orqali ishlaydi.",
      stat: PUBLIC_URL,
      route: captures[0].route,
    },
    {
      image: captures[1].fileName,
      kicker: "Profil va tokenlar",
      title: "Har user o'z API tokeniga ega",
      text: "Account sahifasida foydalanuvchi, tokenlar va ko'rinadigan jamoa serverlari boshqariladi.",
      stat: username,
      route: captures[1].route,
    },
    {
      image: captures[2].fileName,
      kicker: "Server boshqaruvi",
      title: "Jamoalar alohida MCP kontekstga ega",
      text: "Har bir loyiha uchun alohida server, manba, rol va kirish darajasi bir joyda turadi.",
      stat: "team scope",
      route: captures[2].route,
    },
    {
      image: captures[3].fileName,
      kicker: "Frontend team",
      title: "Agent endpoint tayyor",
      text: "MCP URL va mcp.json konfiguratsiyasi jamoaga ulash uchun doim ko'rinib turadi.",
      stat: "/mcp",
      route: captures[3].route,
    },
    {
      image: captures[4].fileName,
      kicker: "Markdown workspace",
      title: "Hujjatlar va qoidalar bitta oqimda",
      text: "Doc/rule fayllar Markdown ko'rinishida yoziladi, preview qilinadi va indeksga tushadi.",
      stat: "docs + rules",
      route: captures[4].route,
    },
    {
      image: captures[5].fileName,
      kicker: "AI automation",
      title: "API prompt agentga modelni tushuntiradi",
      text: "Auth, server, source va doc modeli API hujjatida aniq berilgan.",
      stat: "REST + MCP",
      route: captures[5].route,
    },
    {
      image: captures[6].fileName,
      kicker: "Monitoring",
      title: "Ishlash holati ko'rinib turadi",
      text: "Tool calls, sync runs va diagnostika katta jamoada nazoratni osonlashtiradi.",
      stat: PUBLIC_URL,
      route: captures[6].route,
    },
  ];

  const html = `<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=${WIDTH}, initial-scale=1" />
  <style>
    :root {
      color-scheme: dark;
      font-family: Inter, "Segoe UI", Arial, sans-serif;
      background: #07100e;
    }
    * { box-sizing: border-box; }
    body {
      width: ${WIDTH}px;
      height: ${HEIGHT}px;
      margin: 0;
      overflow: hidden;
      background:
        radial-gradient(circle at 82% 14%, rgba(84, 214, 177, .22), transparent 33%),
        linear-gradient(135deg, #07100e 0%, #0f1719 46%, #14191d 100%);
    }
    .stage {
      position: relative;
      width: ${WIDTH}px;
      height: ${HEIGHT}px;
      padding: 54px;
      overflow: hidden;
    }
    .grid {
      position: absolute;
      inset: 0;
      opacity: .22;
      background-image:
        linear-gradient(rgba(100, 224, 188, .14) 1px, transparent 1px),
        linear-gradient(90deg, rgba(122, 183, 234, .10) 1px, transparent 1px);
      background-size: 58px 58px;
    }
    .top {
      position: relative;
      z-index: 3;
      display: flex;
      justify-content: space-between;
      align-items: center;
      margin-bottom: 46px;
    }
    .brand {
      display: flex;
      align-items: center;
      gap: 14px;
      color: #f7fbf8;
      font-size: 27px;
      font-weight: 850;
    }
    .mark {
      width: 46px;
      height: 46px;
      border-radius: 13px;
      display: grid;
      place-items: center;
      color: white;
      background: linear-gradient(145deg, #62dfba, #2fb693);
      box-shadow: 0 18px 42px rgba(83, 220, 179, .28);
    }
    .host {
      padding: 10px 16px;
      border-radius: 999px;
      border: 1px solid rgba(119, 226, 195, .28);
      background: rgba(10, 16, 18, .64);
      color: #cfe6df;
      font: 700 19px Consolas, monospace;
    }
    .layout {
      position: relative;
      z-index: 2;
      display: grid;
      grid-template-columns: 470px 1fr;
      gap: 44px;
      align-items: center;
    }
    .copy {
      padding-top: 12px;
    }
    .kicker {
      display: inline-flex;
      margin-bottom: 20px;
      padding: 7px 11px;
      border-radius: 7px;
      color: #64e0bc;
      background: rgba(79, 214, 176, .15);
      text-transform: uppercase;
      letter-spacing: .08em;
      font-size: 14px;
      font-weight: 900;
    }
    h1 {
      margin: 0 0 18px;
      color: white;
      font-size: 55px;
      line-height: 1.02;
      letter-spacing: 0;
    }
    p {
      margin: 0;
      color: #d6e1dc;
      font-size: 24px;
      line-height: 1.46;
      font-weight: 620;
    }
    .stat {
      display: inline-flex;
      margin-top: 28px;
      padding: 14px 16px;
      border-radius: 10px;
      border: 1px solid rgba(119, 226, 195, .23);
      background: rgba(255,255,255,.04);
      color: #70e7c5;
      font: 800 18px Consolas, monospace;
    }
    .browser {
      position: relative;
      width: 974px;
      height: 610px;
      border-radius: 18px;
      border: 1px solid rgba(198, 215, 224, .22);
      overflow: hidden;
      background: #10151a;
      box-shadow: 0 34px 92px rgba(0,0,0,.46), 0 0 0 1px rgba(98,223,186,.10);
      transform-origin: center;
    }
    .browser-top {
      height: 38px;
      display: flex;
      align-items: center;
      gap: 8px;
      padding: 0 14px;
      background: linear-gradient(180deg, rgba(255,255,255,.08), rgba(255,255,255,.03));
      border-bottom: 1px solid rgba(255,255,255,.10);
    }
    .dot { width: 10px; height: 10px; border-radius: 999px; background: rgba(255,255,255,.28); }
    .address {
      margin-left: 10px;
      padding: 5px 12px;
      width: 430px;
      border-radius: 999px;
      background: rgba(0,0,0,.22);
      color: #b8c5c0;
      font: 700 13px Consolas, monospace;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .shot-wrap {
      position: absolute;
      left: 0;
      right: 0;
      top: 38px;
      bottom: 0;
      overflow: hidden;
    }
    .shot {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
      object-fit: cover;
      object-position: top center;
      filter: saturate(1.05) contrast(1.02);
      transform-origin: top center;
    }
    .shine {
      position: absolute;
      inset: 0;
      pointer-events: none;
      background: linear-gradient(110deg, transparent 0%, rgba(255,255,255,.10) 45%, transparent 58%);
      transform: translateX(-120%);
      opacity: .65;
    }
    .progress {
      position: absolute;
      left: 54px;
      right: 54px;
      bottom: 36px;
      height: 5px;
      border-radius: 999px;
      background: rgba(255,255,255,.13);
      overflow: hidden;
      z-index: 4;
    }
    .bar {
      height: 100%;
      width: 0;
      border-radius: inherit;
      background: linear-gradient(90deg, #64e0bc, #7ab7ea);
    }
  </style>
</head>
<body>
  <main class="stage">
    <div class="grid"></div>
    <header class="top">
      <div class="brand"><div class="mark">M</div><span>MCP Smartup</span></div>
      <div class="host">${PUBLIC_URL}</div>
    </header>
    <section class="layout">
      <div class="copy" id="copy">
        <div class="kicker" id="kicker"></div>
        <h1 id="title"></h1>
        <p id="text"></p>
        <div class="stat" id="stat"></div>
      </div>
      <div class="browser" id="browser">
        <div class="browser-top">
          <span class="dot"></span><span class="dot"></span><span class="dot"></span>
          <span class="address" id="address">${PUBLIC_URL}</span>
        </div>
        <div class="shot-wrap">
          <img class="shot" id="shot" src="" />
          <div class="shine" id="shine"></div>
        </div>
      </div>
    </section>
    <div class="progress"><div class="bar" id="bar"></div></div>
  </main>
  <script>
    const slides = ${JSON.stringify(slides)};
    const fps = ${FPS};
    const secondsPerSlide = ${SECONDS_PER_SLIDE};
    const totalFrames = Math.round(slides.length * secondsPerSlide * fps);
    const screensBase = ${JSON.stringify(fileUrl(path.join(WORKDIR, "screens")) + "/")};
    const shot = document.getElementById("shot");
    const browser = document.getElementById("browser");
    const shine = document.getElementById("shine");
    const copy = document.getElementById("copy");
    const kicker = document.getElementById("kicker");
    const title = document.getElementById("title");
    const text = document.getElementById("text");
    const stat = document.getElementById("stat");
    const address = document.getElementById("address");
    const bar = document.getElementById("bar");
    const preload = slides.map(s => {
      const img = new Image();
      img.src = screensBase + s.image;
      return img.decode().catch(() => {});
    });
    window.ready = Promise.all(preload);
    const ease = t => 1 - Math.pow(1 - t, 3);
    window.renderFrame = async function(frame) {
      await window.ready;
      const slideFrames = Math.round(secondsPerSlide * fps);
      const index = Math.min(slides.length - 1, Math.floor(frame / slideFrames));
      const local = (frame % slideFrames) / slideFrames;
      const slide = slides[index];
      shot.src = screensBase + slide.image;
      kicker.textContent = slide.kicker;
      title.textContent = slide.title;
      text.textContent = slide.text;
      stat.textContent = slide.stat;
      address.textContent = ${JSON.stringify(PUBLIC_URL)};
      const intro = ease(Math.min(1, local * 5));
      const outro = local > .86 ? 1 - ease((local - .86) / .14) : 1;
      const alpha = Math.min(intro, outro);
      copy.style.opacity = alpha;
      copy.style.transform = "translateY(" + ((1 - alpha) * 16).toFixed(2) + "px)";
      browser.style.transform = "translateX(" + ((1 - intro) * 28).toFixed(2) + "px) scale(" + (0.985 + intro * .015).toFixed(4) + ")";
      browser.style.opacity = alpha;
      shot.style.transform = "scale(" + (1.002 + local * .025).toFixed(4) + ")";
      shine.style.transform = "translateX(" + (-120 + local * 260).toFixed(2) + "%)";
      bar.style.width = ((frame + 1) / totalFrames * 100).toFixed(2) + "%";
      return true;
    };
  </script>
</body>
</html>`;
  const outFile = path.join(WORKDIR, "composition.html");
  await fs.writeFile(outFile, html, "utf8");
  return { outFile, totalFrames: Math.round(slides.length * SECONDS_PER_SLIDE * FPS) };
}

async function renderFrames(htmlFile, totalFrames) {
  const framesDir = path.join(WORKDIR, "frames");
  await fs.rm(framesDir, { recursive: true, force: true });
  await fs.mkdir(framesDir, { recursive: true });
  const executablePath = await findChrome();
  const browser = await chromium.launch({ executablePath, headless: true });
  const page = await browser.newPage({
    viewport: { width: WIDTH, height: HEIGHT },
    deviceScaleFactor: 1,
  });
  await page.goto(fileUrl(htmlFile), { waitUntil: "domcontentloaded" });
  await page.evaluate(() => window.ready);

  for (let frame = 0; frame < totalFrames; frame += 1) {
    await page.evaluate(frameNumber => window.renderFrame(frameNumber), frame);
    const file = path.join(framesDir, `frame_${String(frame).padStart(4, "0")}.jpg`);
    await page.screenshot({ path: file, type: "jpeg", quality: 91 });
    if (frame % 60 === 0) {
      process.stdout.write(`frame ${frame}/${totalFrames}\n`);
    }
  }

  await browser.close();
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
      "-crf", "19",
      "-pix_fmt", "yuv420p",
      "-movflags", "+faststart",
      "-r", "30",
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
  const session = await createRemoteSession();
  try {
    const sourceInfo = await getFrontendSourceInfo();
    const captures = await captureScreens(session.token, sourceInfo);
    const composition = await writeCompositionHtml(captures, session.user?.username ?? AUTH_USER);
    const framesDir = await renderFrames(composition.outFile, composition.totalFrames);
    await encodeVideo(framesDir);
    console.log(`Video tayyor: ${OUTPUT}`);
  } finally {
    await session.cleanup().catch(() => {});
  }
}

main().catch(error => {
  console.error(error);
  process.exit(1);
});
