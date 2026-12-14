import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { WebSocket } from "ws";
import { startServer } from "./app.js";

function openSocket(url) {
  const ws = new WebSocket(url);
  const messages = [];
  ws.on("message", (buf) => {
    messages.push(JSON.parse(buf.toString()));
  });
  const ready = new Promise((resolve, reject) => {
    ws.once("open", resolve);
    ws.once("error", reject);
  });
  return {
    ws,
    messages,
    ready,
    async waitFor(type) {
      for (let i = 0; i < 50; i += 1) {
        const match = messages.find((message) => message.type === type && (type !== "jobs" || message.jobs?.length));
        if (match) return match;
        await new Promise((resolve) => setTimeout(resolve, 25));
      }
      throw new Error(`missing ${type}: ${JSON.stringify(messages.map((message) => message.type))}`);
    },
  };
}

test("demo gifts, settings, and reconnect replay go through the local server", async (t) => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "portrait-press-"));
  const server = await startServer({
    port: 0,
    dataDir,
    openBrowser: false,
    quiet: true,
    log() {},
    warn() {},
  });
  t.after(async () => {
    await server.close();
    fs.rmSync(dataDir, { recursive: true, force: true });
  });

  const base = `http://127.0.0.1:${server.port}`;
  const health = await fetch(`${base}/api/health`);
  assert.equal(health.status, 200);

  const home = await fetch(`${base}/`);
  const html = await home.text();
  assert.equal(home.status, 200);
  assert.match(html, /let me print your picture/);
  assert.match(html, /Tap to start/);
  const admin = await fetch(`${base}/admin`);
  assert.match(await admin.text(), /Unlock/);

  const blocked = await fetch(`${base}/avatar?url=${encodeURIComponent("https://example.com/a.png")}`);
  assert.equal(blocked.status, 400);

  const initial = await fetch(`${base}/avatar/initial?name=Layla`);
  assert.match(await initial.text(), /<svg/);

  const saved = await fetch(`${base}/api/settings`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ eulerApiKey: "secret-key", bigMinCoins: 30, soundVolume: 0.2 }),
  });
  const savedBody = await saved.json();
  assert.equal(savedBody.settings.apiKeySet, true);
  assert.equal(savedBody.settings.eulerApiKey, undefined);
  assert.equal(savedBody.settings.soundVolume, 0.2);
  const stored = JSON.parse(fs.readFileSync(path.join(dataDir, "settings.json"), "utf8"));
  assert.equal(stored.eulerApiKey, "secret-key");

  const kept = await fetch(`${base}/api/settings`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ bigMinCoins: 40, eulerApiKey: "" }),
  });
  const keptBody = await kept.json();
  assert.equal(keptBody.settings.bigMinCoins, 40);
  assert.equal(keptBody.settings.apiKeySet, true);
  await fetch(`${base}/api/settings`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ bigMinCoins: 30 }),
  });

  const client = openSocket(`ws://127.0.0.1:${server.port}/ws`);
  await client.ready;
  client.ws.send(JSON.stringify({ type: "hello", lastJobId: null }));

  const streak = await fetch(`${base}/api/demo`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ script: "streak" }),
  });
  const streakBody = await streak.json();
  assert.equal(streakBody.jobCount, 5);
  assert.equal(streakBody.smallCount, 5);
  assert.equal(streakBody.fullCount, 0);
  assert.deepEqual(streakBody.results.map((item) => item.status), [
    "streaking",
    "streaking",
    "streaking",
    "streaking",
    "counted",
  ]);
  const firstJobs = await client.waitFor("jobs");
  assert.equal(firstJobs.jobs.length, 5);
  assert.ok(firstJobs.jobs.every((job) => job.kind === "small"));
  const lastId = firstJobs.jobs.at(-1).id;

  const full = await fetch(`${base}/api/demo`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ script: "vip" }),
  });
  const fullBody = await full.json();
  assert.equal(fullBody.vipCount, 1);
  assert.equal(fullBody.jobCount, 1);

  client.ws.close();
  await new Promise((resolve) => client.ws.once("close", resolve));

  const missed = await fetch(`${base}/api/demo`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ script: "rose" }),
  });
  assert.equal((await missed.json()).jobCount, 1);

  const again = openSocket(`ws://127.0.0.1:${server.port}/ws`);
  await again.ready;
  again.ws.send(JSON.stringify({ type: "hello", lastJobId: lastId }));
  let replay;
  for (let i = 0; i < 50; i += 1) {
    replay = again.messages.find((message) => message.type === "jobs" && message.jobs.some((job) => job.giftName === "Rose" && job.nickname === "Layla" && job.repeatCount === 1));
    if (replay) break;
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
  assert.ok(replay, "missed rose should replay after reconnect");
  assert.equal(replay.jobs.filter((job) => job.giftName === "Rose" && job.repeatCount === 1).length >= 1, true);
  const page = await fetch(`${base}/api/demo`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ script: "page" }),
  });
  assert.equal((await page.json()).jobCount, 4);
  again.ws.close();
});

test("a control password blocks demo buttons until the password is entered", async (t) => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "portrait-press-auth-"));
  const server = await startServer({
    port: 0,
    dataDir,
    openBrowser: false,
    quiet: true,
    controlPassword: "studio-key",
    log() {},
    warn() {},
  });
  t.after(async () => {
    await server.close();
    fs.rmSync(dataDir, { recursive: true, force: true });
  });
  const base = `http://127.0.0.1:${server.port}`;
  const blocked = await fetch(`${base}/api/demo`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ script: "coin" }),
  });
  assert.equal(blocked.status, 401);

  const login = await fetch(`${base}/api/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ password: "studio-key" }),
  });
  assert.equal(login.status, 200);
  const cookie = (login.headers.get("set-cookie") || "").split(";")[0];
  const likes = await fetch(`${base}/api/demo`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Cookie: cookie },
    body: JSON.stringify({ script: "likes" }),
  });
  const body = await likes.json();
  assert.equal(body.jobCount, 1);
  assert.equal(body.smallCount, 1);
});
