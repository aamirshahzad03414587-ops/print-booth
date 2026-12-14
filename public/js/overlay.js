import { imageSrc } from "/shared/avatar.js";
import { createState, isBlank, reduce } from "/shared/pages.js";
import { createPrinterAudio } from "/js/audio.js";

const params = new URLSearchParams(location.search);
const audio = createPrinterAudio();
const sheetHost = document.getElementById("sheetHost");
const head = document.getElementById("head");
const statusBox = document.getElementById("statusBox");
const boothName = document.getElementById("boothName");
const startHint = document.getElementById("startHint");
const liveDot = document.getElementById("liveDot");
const guide = document.getElementById("guide");
const testPanel = document.getElementById("testPanel");
const paper = document.getElementById("paper");

const DUR = { small: 1400, large: 2200, scroll: 780, gap: 120 };
let settings = { partialEjectMs: 0, soundEnabled: true, soundVolume: 0.45, boothName: "PRINT BOOTH", likesPerPrint: 100 };
let state = createState();
const effectQueue = [];
const seen = new Set();
const lines = [];
let epoch = 0;
let pumping = false;
let partialTimer = null;
let lastReceived = null;
let idleGen = 0;
const frame = { effect: "idle", progress: 0 };
const idleWaiters = [];

if (params.has("panel")) testPanel.hidden = false;

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function pace() {
  if (effectQueue.length > 8) return 0.45;
  if (effectQueue.length > 3) return 0.7;
  return 1;
}

function heart() {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("aria-hidden", "true");
  const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
  path.setAttribute("fill", "#111");
  path.setAttribute("d", "M12 21s-7.2-4.4-9.6-8.4C.6 9.8 1.4 6.4 4.4 5.2 6.4 4.4 8.4 5 12 8c3.6-3 5.6-3.6 7.6-2.8 3 1.2 3.8 4.6 2 7.4C19.2 16.6 12 21 12 21z");
  svg.append(path);
  return svg;
}

function whoLine(username) {
  const row = document.createElement("p");
  row.className = "who";
  const name = document.createElement("span");
  name.textContent = `@${username || "viewer"}`;
  row.append(heart(), name);
  return row;
}

function makeImg(slot) {
  const img = document.createElement("img");
  img.alt = "";
  const primary = imageSrc(slot.avatarUrl);
  const fallback = imageSrc(slot.avatarFallback);
  const initial = `/avatar/initial?name=${encodeURIComponent(slot.nickname || slot.username || "?")}`;
  img.src = primary || initial;
  img.addEventListener("error", () => {
    if (!img.dataset.step && fallback) {
      img.dataset.step = "fallback";
      img.src = fallback;
      return;
    }
    if (img.dataset.step !== "initial") {
      img.dataset.step = "initial";
      img.src = initial;
    }
  });
  return img;
}

function preload(img) {
  if (!img || (img.complete && img.naturalWidth)) return Promise.resolve();
  return new Promise((resolve) => {
    const done = () => resolve();
    img.addEventListener("load", done, { once: true });
    img.addEventListener("error", done, { once: true });
    setTimeout(done, 1200);
  });
}

function photoBlock(slot, printing) {
  const reveal = document.createElement("div");
  reveal.className = "reveal";
  const photo = document.createElement("div");
  photo.className = "photo";
  photo.append(makeImg(slot));
  reveal.append(photo, whoLine(slot.username));
  const wrap = document.createElement("div");
  wrap.className = printing ? "slot is-printing" : "slot shown";
  wrap.append(reveal);
  return wrap;
}

function buildSheet(page, printingIndex = -1) {
  const sheet = document.createElement("article");
  sheet.className = "sheet";
  sheet.dataset.id = page.id;
  if (page.kind === "grid") {
    const grid = document.createElement("div");
    grid.className = "grid";
    (page.slots || []).forEach((slot, index) => {
      const cell = document.createElement("div");
      cell.dataset.slot = String(index);
      if (!slot) {
        cell.className = "slot";
      } else {
        const block = photoBlock(slot, index === printingIndex);
        block.dataset.slot = String(index);
        grid.append(block);
        return;
      }
      grid.append(cell);
    });
    sheet.append(grid);
    return sheet;
  }
  const large = document.createElement("div");
  large.className = page.kind === "vip" ? "large is-printing vip" : "large is-printing";
  const frameEl = document.createElement("div");
  frameEl.className = page.kind === "vip" ? "vip-frame" : "shot";
  if (page.kind === "vip") {
    const badge = document.createElement("b");
    badge.className = "badge";
    badge.textContent = "TOP 1";
    const tag = document.createElement("b");
    tag.className = "vip-tag";
    tag.textContent = "SUPER VIP";
    const shot = document.createElement("div");
    shot.className = "shot";
    const reveal = document.createElement("div");
    reveal.className = "reveal";
    shot.append(makeImg(page.print));
    reveal.append(shot);
    frameEl.append(badge, tag, reveal);
    large.append(frameEl, whoLine(page.print.username));
  } else {
    const reveal = document.createElement("div");
    reveal.className = "reveal";
    frameEl.append(makeImg(page.print));
    reveal.append(frameEl);
    large.append(reveal, whoLine(page.print.username));
  }
  sheet.append(large);
  return sheet;
}

function renderSheet(page, printingIndex = -1) {
  const sheet = buildSheet(page, printingIndex);
  sheetHost.replaceChildren(sheet);
  return sheet;
}

function moveHead(el, progress) {
  const host = paper.getBoundingClientRect();
  const box = el.getBoundingClientRect();
  head.hidden = false;
  head.style.left = `${box.left - host.left}px`;
  head.style.width = `${Math.max(28, box.width * 0.28)}px`;
  head.style.top = `${box.top - host.top + box.height * progress}px`;
}

async function animateReveal(el, duration, token) {
  const ms = Math.max(220, duration * pace());
  const stop = audio.print(ms);
  await new Promise((resolve) => {
    const started = performance.now();
    const step = (now) => {
      if (epoch !== token) {
        resolve();
        return;
      }
      const progress = Math.min(1, (now - started) / ms);
      frame.progress = progress;
      el.style.setProperty("--reveal", `${(1 - progress) * 100}%`);
      moveHead(el, progress);
      if (progress < 1) requestAnimationFrame(step);
      else resolve();
    };
    requestAnimationFrame(step);
  });
  stop();
  head.hidden = true;
}

function pushLine(text) {
  if (!text) return;
  lines.unshift(text);
  lines.splice(2);
  statusBox.hidden = false;
  statusBox.replaceChildren();
  for (const line of lines) {
    const p = document.createElement("p");
    p.textContent = line;
    statusBox.append(p);
  }
}

function ensureSlot(page, index) {
  let sheet = sheetHost.querySelector(".sheet");
  if (!sheet || sheet.dataset.id !== page.id) sheet = renderSheet(page, index);
  let slot = sheet.querySelector(`[data-slot="${index}"]`);
  const data = page.slots?.[index];
  if (slot && data && !slot.querySelector("img")) {
    const block = photoBlock(data, true);
    block.dataset.slot = String(index);
    slot.replaceWith(block);
    slot = block;
  }
  return slot;
}

async function play(effect, token) {
  if (epoch !== token) return;
  if (effect.type === "feed") {
    frame.effect = "feed";
    renderSheet(effect.page, effect.printingIndex ?? -1);
    return;
  }
  if (effect.type === "print-small") {
    const slot = ensureSlot(effect.page, effect.slotIndex);
    const person = effect.page.slots?.[effect.slotIndex];
    pushLine(`Printing @${person?.username || "viewer"}...`);
    frame.effect = "print-small";
    frame.progress = 0;
    const img = slot?.querySelector("img");
    if (img) await preload(img);
    const target = slot?.querySelector(".reveal") || slot;
    if (epoch !== token || !target) return;
    await animateReveal(target, DUR.small, token);
    slot.classList.remove("is-printing");
    target.style.setProperty("--reveal", "0%");
    return;
  }
  if (effect.type === "print-full") {
    let large = sheetHost.querySelector(".large");
    if (!large) {
      renderSheet(effect.page, 0);
      large = sheetHost.querySelector(".large");
    }
    const person = effect.page.print;
    pushLine(`Printing @${person?.username || "viewer"}...`);
    frame.effect = effect.page.kind === "vip" ? "print-vip" : "print-big";
    frame.progress = 0;
    const img = large?.querySelector("img");
    if (img) await preload(img);
    const target = large?.querySelector(".reveal") || large;
    if (epoch !== token || !target) return;
    await animateReveal(target, DUR.large, token);
    large.classList.remove("is-printing");
    target.style.setProperty("--reveal", "0%");
    return;
  }
  if (effect.type === "eject") {
    frame.effect = "scroll";
    const sheet = sheetHost.querySelector(".sheet");
    if (sheet) {
      sheet.classList.add("scrolling");
      await wait(DUR.scroll * pace());
    }
    if (epoch !== token) return;
    sheetHost.replaceChildren();
  }
}

function resolveIdle() {
  idleGen += 1;
  const waiting = idleWaiters.splice(0);
  for (const fn of waiting) fn();
}

async function pump() {
  if (pumping) return;
  pumping = true;
  const token = epoch;
  try {
    while (effectQueue.length && epoch === token) {
      const effect = effectQueue.shift();
      await play(effect, token);
      if (epoch !== token) return;
      if (effect.type === "eject" || effect.type === "print-small" || effect.type === "print-full") {
        await wait(DUR.gap * pace());
      }
    }
  } finally {
    if (epoch === token) {
      pumping = false;
      head.hidden = true;
      frame.effect = "idle";
      frame.progress = 0;
      armPartial();
      resolveIdle();
    }
  }
}

function clearPartial() {
  if (partialTimer) clearTimeout(partialTimer);
  partialTimer = null;
}

function armPartial() {
  clearPartial();
  const delay = Number(settings.partialEjectMs) || 0;
  if (!delay || pumping || effectQueue.length || isBlank(state.current)) return;
  const token = epoch;
  partialTimer = setTimeout(() => {
    partialTimer = null;
    if (token !== epoch || pumping || effectQueue.length) return;
    const result = reduce(state, { type: "eject-partial" });
    if (!result.effects.length) return;
    state = result.state;
    effectQueue.push(...result.effects);
    pump();
  }, delay);
}

function enqueueJob(job) {
  if (!job?.id || seen.has(job.id)) return;
  seen.add(job.id);
  if (seen.size > 500) seen.delete(seen.values().next().value);
  clearPartial();
  const result = reduce(state, { type: "job", job });
  state = result.state;
  effectQueue.push(...result.effects);
  pump();
}

function resetPrinter() {
  epoch += 1;
  effectQueue.length = 0;
  pumping = false;
  clearPartial();
  state = createState();
  sheetHost.replaceChildren();
  head.hidden = true;
  lines.splice(0);
  statusBox.replaceChildren();
  statusBox.hidden = true;
  frame.effect = "idle";
  resolveIdle();
}

function renderGuide(gifts) {
  if (!Array.isArray(gifts) || !gifts.length) return;
  guide.replaceChildren();
  for (const gift of gifts) {
    const fig = document.createElement("figure");
    const img = document.createElement("img");
    img.alt = gift.name || "";
    const src = gift.image || "";
    img.src = src.startsWith("http") ? imageSrc(src) : src;
    const cap = document.createElement("figcaption");
    const title = document.createElement("span");
    title.textContent = gift.coins ? `${gift.name} ${gift.coins}` : gift.name;
    const prints = document.createElement("span");
    prints.className = "prints";
    prints.textContent = gift.prints || "";
    cap.append(title, prints);
    fig.append(img, cap);
    guide.append(fig);
  }
}

function applyStatus(status) {
  const on = status?.state === "live";
  liveDot.classList.toggle("on", on);
  liveDot.title = on ? "Connected to the LIVE" : "Waiting for the LIVE";
}

function applySettings(next) {
  if (!next) return;
  settings = { ...settings, ...next };
  audio.setEnabled(settings.soundEnabled !== false);
  audio.setVolume(settings.soundVolume ?? 0.45);
  boothName.textContent = settings.boothName || "PRINT BOOTH";
}

let socketToken = 0;
let activeSocket = null;
function connectWs() {
  const token = ++socketToken;
  const proto = location.protocol === "https:" ? "wss" : "ws";
  const socket = new WebSocket(`${proto}://${location.host}/ws`);
  activeSocket = socket;
  socket.addEventListener("open", () => {
    if (token !== socketToken) return;
    socket.send(JSON.stringify({ type: "hello", lastJobId: lastReceived }));
  });
  socket.addEventListener("message", (event) => {
    if (token !== socketToken) return;
    let message;
    try { message = JSON.parse(event.data); } catch { return; }
    if (message.type === "welcome" || message.type === "settings") applySettings(message.settings);
    if (message.type === "welcome" || message.type === "status") applyStatus(message.status);
    if (message.type === "welcome" || message.type === "giftGuide") renderGuide(message.giftGuide || message.gifts);
    if (message.type === "jobs" || message.type === "notice") {
      const notes = message.notices?.length ? message.notices : (message.notice || message.text ? [message.notice || message.text] : []);
      if (notes.length) audio.chime();
      for (const text of notes) pushLine(text);
    }
    if (message.type === "jobs") {
      for (const job of message.jobs || []) {
        lastReceived = job.id;
        enqueueJob(job);
      }
    }
    if (message.type === "reset") resetPrinter();
  });
  socket.addEventListener("close", () => {
    if (token !== socketToken) return;
    setTimeout(connectWs, 1500);
  });
}

setInterval(() => {
  if (activeSocket && activeSocket.readyState === 1) activeSocket.send(JSON.stringify({ type: "ping" }));
}, 20000);

async function wake() {
  try { await navigator.wakeLock?.request("screen"); } catch { /* not allowed yet */ }
}

async function tapToStart() {
  startHint.hidden = true;
  audio.unlock();
  await wake();
  const root = document.documentElement;
  try {
    if (!document.fullscreenElement) await root.requestFullscreen();
  } catch { /* Safari uses a prefixed method */ }
  try { await root.webkitRequestFullscreen?.(); } catch { /* ignore */ }
}

startHint.addEventListener("click", (event) => {
  event.stopPropagation();
  tapToStart();
});
window.addEventListener("pointerdown", () => { tapToStart(); }, { once: true });

document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") wake();
});

for (const button of testPanel.querySelectorAll("button")) {
  button.addEventListener("click", () => {
    audio.unlock();
    fetch("/api/demo", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ script: button.dataset.script }),
    }).catch(() => {});
  });
}

window.__printer = {
  frame,
  get idleGen() { return idleGen; },
  get pumping() { return pumping; },
  get finished() { return state.finished.length; },
};

window.addEventListener("pointerdown", () => audio.unlock());
connectWs();
