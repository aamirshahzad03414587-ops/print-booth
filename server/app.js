import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { exec } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { WebSocketServer } from "ws";
import { initialAvatarSvg } from "../shared/avatar.js";
import { asNumber, GiftCounter, jobsForPerson, normalizeGiftEvent } from "../shared/gifts.js";
import { defaultGiftGuide, matchGiftGuide } from "../shared/giftGuide.js";
import { createLikeTracker } from "../shared/likes.js";
import { jobsSince, pushBuffer } from "../shared/replay.js";
import { mergeSettings, toPublicSettings } from "../shared/settings.js";
import { cleanUsername } from "../shared/username.js";
import { controlAllowed, isLocalAddress } from "./access.js";
import { proxyAvatar } from "./avatarProxy.js";
import { demoScript, PEOPLE } from "./demo.js";
import { createLiveSession } from "./live.js";
import { createSettingsStore, repoRoot } from "./settingsStore.js";

const PAGES = {
  "/": "overlay.html",
  "/overlay": "overlay.html",
  "/admin": "control.html",
  "/control": "control.html",
};

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".svg": "image/svg+xml",
  ".woff2": "font/woff2",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
};

function safeJoin(dir, rel) {
  const file = path.resolve(dir, rel);
  const root = path.resolve(dir);
  if (file !== root && !file.startsWith(`${root}${path.sep}`)) return null;
  return file;
}

function readJson(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on("data", (chunk) => {
      size += chunk.length;
      if (size > 1_000_000) {
        reject(Object.assign(new Error("too big"), { status: 413 }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => {
      const text = Buffer.concat(chunks).toString("utf8").trim();
      if (!text) return resolve({});
      try {
        resolve(JSON.parse(text));
      } catch {
        reject(Object.assign(new Error("bad json"), { status: 400 }));
      }
    });
    req.on("error", reject);
  });
}

function sendJson(res, status, body) {
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
  });
  res.end(JSON.stringify(body));
}

function sendFile(res, file) {
  fs.stat(file, (err, stat) => {
    if (err || !stat.isFile()) {
      res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      res.end("Not found");
      return;
    }
    res.writeHead(200, {
      "Content-Type": TYPES[path.extname(file).toLowerCase()] || "application/octet-stream",
      "Cache-Control": "no-cache",
    });
    fs.createReadStream(file).pipe(res);
  });
}

function openBrowser(url) {
  const command = process.platform === "win32"
    ? `start "" "${url}"`
    : process.platform === "darwin"
      ? `open "${url}"`
      : `xdg-open "${url}"`;
  exec(command, () => {});
}

export async function startServer(options = {}) {
  const root = options.root || repoRoot();
  const store = createSettingsStore({ root, dataDir: options.dataDir });
  let settings = store.load();
  const counter = new GiftCounter(settings);
  const likes = createLikeTracker();
  const followed = new Set();
  let likeTurn = 0;
  const jobBuffer = [];
  const controlPassword = String(options.controlPassword ?? process.env.CONTROL_PASSWORD ?? "");
  const authSecret = randomBytes(32);
  const log = options.log || ((...args) => console.log(...args));
  const warn = options.warn || ((...args) => console.error(...args));
  let status = {
    state: "idle",
    username: "",
    roomId: "",
    detail: "Waiting for the LIVE.",
  };
  let giftGuide = defaultGiftGuide();

  const server = http.createServer((req, res) => {
    handle(req, res).catch((err) => {
      if (res.headersSent) return;
      const code = err.status || 500;
      sendJson(res, code, {
        ok: false,
        error: code === 400 ? "That request was not understood." : "Something went wrong.",
      });
    });
  });

  const wss = new WebSocketServer({ server, path: "/ws" });

  function broadcast(message) {
    const data = JSON.stringify(message);
    for (const client of wss.clients) {
      if (client.readyState === 1) client.send(data);
    }
  }

  function publish(jobs, notice = "") {
    const notices = (Array.isArray(notice) ? notice : [notice]).filter(Boolean);
    if (jobs?.length) {
      pushBuffer(jobBuffer, jobs);
      broadcast({ type: "jobs", jobs, notice: notices.at(-1) || "", notices });
      return;
    }
    if (notices.length) broadcast({ type: "notice", text: notices.at(-1), notices });
  }

  function giftNotice(event, jobs) {
    if (!jobs.length || !event) return "";
    return `@${event.uniqueId} sent ${event.giftName} - added to the print queue.`;
  }

  function note(result) {
    const event = result.event;
    if (!event) return;
    if (result.status === "counted") {
      const photos = result.jobs.length === 1 ? "1 print" : `${result.jobs.length} prints`;
      log(`${event.nickname} sent ${event.giftName} ×${event.repeatCount} (${event.diamondCount} coins) → ${photos}`);
    } else if (result.status === "streaking" && event.repeatCount === 1) {
      log(`${event.nickname} started a ${event.giftName} combo. It will print when the combo finishes.`);
    }
  }

  function acceptRaw(raw) {
    const result = counter.ingest(raw, Date.now());
    note(result);
    publish(result.jobs, giftNotice(result.event, result.jobs));
    return result;
  }

  function acceptMany(events) {
    const results = [];
    const jobs = [];
    const notices = [];
    for (const raw of events) {
      const result = counter.ingest(raw, Date.now());
      note(result);
      results.push({ status: result.status, jobCount: result.jobs.length });
      const line = giftNotice(result.event, result.jobs);
      if (line) notices.push(line);
      jobs.push(...result.jobs);
    }
    publish(jobs, notices);
    return { results, jobs };
  }

  function acceptLikes(raw, likeCount) {
    const event = normalizeGiftEvent(raw);
    const prints = likes.add(event.userId, likeCount, settings.likesPerPrint);
    const jobs = jobsForPerson({
      uniqueId: event.uniqueId,
      nickname: event.nickname,
      userId: event.userId,
      avatarUrl: event.avatarUrl,
      avatarFallback: event.avatarFallback,
      giftName: "Likes",
      demo: Boolean(raw.demo),
    }, prints, "small", settings);
    if (prints) log(`@${event.uniqueId} likes +${likeCount} → ${prints} print(s)`);
    const notice = prints ? `@${event.uniqueId} sent ${likeCount} likes - added to the print queue.` : "";
    publish(jobs, notice);
    return { prints, jobs };
  }

  function acceptFollow(raw) {
    if (!settings.followPrints) return { jobs: [] };
    const event = normalizeGiftEvent(raw);
    if (followed.has(event.userId)) return { jobs: [] };
    followed.add(event.userId);
    const jobs = jobsForPerson({
      uniqueId: event.uniqueId,
      nickname: event.nickname,
      userId: event.userId,
      avatarUrl: event.avatarUrl,
      avatarFallback: event.avatarFallback,
      giftName: "Follow",
      demo: Boolean(raw.demo),
    }, 1, "small", settings);
    log(`@${event.uniqueId} followed → 1 print`);
    publish(jobs, `@${event.uniqueId} followed - added to the print queue.`);
    return { jobs };
  }

  const live = options.live || createLiveSession({
    onGift: acceptRaw,
    onLike: (data) => acceptLikes(data, asNumber(data?.likeCount ?? data?.like_count ?? data?.count, 0)),
    onFollow: acceptFollow,
    onConnected: async (conn) => {
      const list = await conn.fetchAvailableGifts?.();
      const rows = Array.isArray(list) ? list : list?.gifts || list?.gift_list || [];
      giftGuide = matchGiftGuide(rows);
      broadcast({ type: "giftGuide", gifts: giftGuide });
    },
    onStatus(next) {
      status = next;
      broadcast({ type: "status", status });
      if (next.state === "live") log(next.detail);
      else if (next.state !== "connecting") log(next.detail);
    },
    getOptions: () => ({ apiKey: settings.eulerApiKey }),
    log,
    warn,
  });

  const flushTimer = setInterval(() => {
    const jobs = counter.flush(Date.now());
    if (!jobs.length) return;
    log(`A gift combo never sent a finish signal. Printing ${jobs.length} from it.`);
    publish(jobs);
  }, 1000);

  const pingTimer = setInterval(() => {
    for (const client of wss.clients) {
      if (client.readyState === 1) client.ping();
    }
  }, 15000);

  wss.on("connection", (ws) => {
    ws.send(JSON.stringify({ type: "welcome", settings: toPublicSettings(settings), status, giftGuide }));
    ws.on("message", (buf) => {
      let message;
      try {
        message = JSON.parse(buf.toString());
      } catch {
        return;
      }
      if (message?.type === "hello") {
        const jobs = jobsSince(jobBuffer, message.lastJobId);
        if (jobs.length) ws.send(JSON.stringify({ type: "jobs", jobs }));
      }
    });
  });

  function authToken() {
    return createHmac("sha256", authSecret).update(String(controlPassword)).digest("hex");
  }

  function readCookie(req, name) {
    const header = req.headers.cookie || "";
    for (const part of header.split(";")) {
      const [key, ...rest] = part.trim().split("=");
      if (key === name) return decodeURIComponent(rest.join("="));
    }
    return "";
  }

  function hasAuthCookie(req) {
    if (!controlPassword) return false;
    const got = readCookie(req, "pp_auth");
    const expected = authToken();
    if (!got || got.length !== expected.length) return false;
    return timingSafeEqual(Buffer.from(got), Buffer.from(expected));
  }

  function allowed(req) {
    return controlAllowed({
      password: controlPassword,
      local: isLocalAddress(req.socket?.remoteAddress),
      cookieOk: hasAuthCookie(req),
    });
  }

  function setAuthCookie(req, res) {
    const secure = req.headers["x-forwarded-proto"] === "https";
    const parts = [`pp_auth=${authToken()}`, "HttpOnly", "Path=/", "SameSite=Lax", "Max-Age=2592000"];
    if (secure) parts.push("Secure");
    res.setHeader("Set-Cookie", parts.join("; "));
  }

  function deny(res) {
    sendJson(res, 401, { ok: false, error: "Enter the control password." });
  }

  function jobSummary(jobs) {
    return {
      ok: true,
      jobCount: jobs.length,
      smallCount: jobs.filter((job) => job.kind === "small").length,
      bigCount: jobs.filter((job) => job.kind === "big").length,
      vipCount: jobs.filter((job) => job.kind === "vip").length,
      fullCount: jobs.filter((job) => job.kind === "big" || job.kind === "vip").length,
    };
  }

  async function handle(req, res) {
    const url = new URL(req.url || "/", "http://127.0.0.1");
    const pathname = url.pathname;

    if (pathname === "/favicon.ico") {
      res.writeHead(204);
      res.end();
      return;
    }

    if (req.method === "GET" && pathname === "/api/health") {
      sendJson(res, 200, { ok: true });
      return;
    }

    if (req.method === "GET" && pathname === "/api/session") {
      sendJson(res, 200, { ok: allowed(req), required: Boolean(controlPassword) });
      return;
    }

    if (req.method === "POST" && pathname === "/api/login") {
      const body = await readJson(req);
      if (!controlPassword || body.password !== controlPassword) {
        deny(res);
        return;
      }
      setAuthCookie(req, res);
      sendJson(res, 200, { ok: true });
      return;
    }

    if (pathname.startsWith("/api/") && pathname !== "/api/health" && pathname !== "/api/session" && pathname !== "/api/login" && !allowed(req)) {
      deny(res);
      return;
    }

    if (req.method === "GET" && pathname === "/api/status") {
      sendJson(res, 200, { ok: true, status, settings: toPublicSettings(settings) });
      return;
    }

    if (req.method === "GET" && pathname === "/api/settings") {
      sendJson(res, 200, { ok: true, settings: toPublicSettings(settings) });
      return;
    }

    if (req.method === "POST" && pathname === "/api/settings") {
      const body = await readJson(req);
      settings = store.save(mergeSettings(settings, body));
      counter.updateSettings(settings);
      broadcast({ type: "settings", settings: toPublicSettings(settings) });
      sendJson(res, 200, { ok: true, settings: toPublicSettings(settings) });
      return;
    }

    if (req.method === "POST" && pathname === "/api/connect") {
      const body = await readJson(req);
      await live.start(body.username || "");
      sendJson(res, 200, { ok: true, status });
      return;
    }

    if (req.method === "POST" && pathname === "/api/disconnect") {
      await live.stop();
      sendJson(res, 200, { ok: true, status });
      return;
    }

    if (req.method === "POST" && pathname === "/api/reset") {
      broadcast({ type: "reset" });
      sendJson(res, 200, { ok: true });
      return;
    }

    if (req.method === "POST" && pathname === "/api/demo") {
      const body = await readJson(req);
      if (body.script === "likes") {
        const person = PEOPLE[likeTurn % 4];
        likeTurn += 1;
        const { jobs } = acceptLikes({
          demo: true,
          user: {
            userId: person.userId,
            uniqueId: person.uniqueId,
            nickname: person.nickname,
            avatarLarger: { urlList: [person.avatarUrl] },
          },
        }, settings.likesPerPrint);
        sendJson(res, 200, { ...jobSummary(jobs), results: [{ status: "likes", jobCount: jobs.length }] });
        return;
      }
      const events = Array.isArray(body.events) ? body.events : demoScript(body.script);
      if (!events) {
        sendJson(res, 400, { ok: false, error: "Unknown demo." });
        return;
      }
      const { results, jobs } = acceptMany(events);
      sendJson(res, 200, { ...jobSummary(jobs), results });
      return;
    }

    if (req.method === "GET" && pathname === "/avatar/initial") {
      const svg = initialAvatarSvg((url.searchParams.get("name") || "?").slice(0, 40));
      res.writeHead(200, {
        "Content-Type": "image/svg+xml; charset=utf-8",
        "Cache-Control": "public, max-age=86400",
      });
      res.end(svg);
      return;
    }

    if (req.method === "GET" && pathname === "/avatar") {
      const target = url.searchParams.get("url") || "";
      try {
        const result = await proxyAvatar(target);
        res.writeHead(result.status, {
          "Content-Type": result.type,
          "Cache-Control": result.status === 200 ? "public, max-age=300" : "no-store",
        });
        res.end(result.body);
      } catch {
        res.writeHead(502, { "Content-Type": "text/plain; charset=utf-8" });
        res.end("The profile photo could not be loaded.");
      }
      return;
    }

    if (req.method === "GET" && PAGES[pathname]) {
      sendFile(res, path.join(root, "public", PAGES[pathname]));
      return;
    }

    if (req.method === "GET" && pathname.startsWith("/shared/")) {
      const file = safeJoin(path.join(root, "shared"), pathname.slice("/shared/".length));
      if (!file) {
        res.writeHead(403);
        res.end("Forbidden");
        return;
      }
      sendFile(res, file);
      return;
    }

    if (req.method === "GET") {
      const file = safeJoin(path.join(root, "public"), pathname.replace(/^\/+/, ""));
      if (!file) {
        res.writeHead(403);
        res.end("Forbidden");
        return;
      }
      sendFile(res, file);
      return;
    }

    sendJson(res, 404, { ok: false, error: "Not found" });
  }

  const port = Number(options.port ?? process.env.PORT ?? settings.port ?? 3000);
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, "0.0.0.0", resolve);
  });
  const address = server.address();
  const shownPort = address.port;
  const gameUrl = `http://127.0.0.1:${shownPort}/`;
  const tiktokUsername = cleanUsername(options.tiktokUsername || process.env.TIKTOK_USERNAME || "silversecretsketchbook") || "silversecretsketchbook";

  if (!options.quiet) {
    log("");
    log("Print Booth is running.");
    log("");
    log(`Open this link: ${gameUrl}`);
    log(`Watching @${tiktokUsername}. It connects when the LIVE starts.`);
    log(`Admin, only if you need it: http://127.0.0.1:${shownPort}/admin`);
    log("");
  }

  if (options.autoConnect) void live.start(tiktokUsername);
  if (options.openBrowser) openBrowser(gameUrl);

  return {
    port: shownPort,
    controlUrl: gameUrl,
    close: async () => {
      clearInterval(flushTimer);
      clearInterval(pingTimer);
      for (const client of wss.clients) client.close();
      await live.stop();
      await new Promise((resolve) => server.close(resolve));
      await new Promise((resolve) => wss.close(resolve));
    },
  };
}
