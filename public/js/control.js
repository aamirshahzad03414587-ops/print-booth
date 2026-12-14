const lock = document.getElementById("lock");
const lockHint = document.getElementById("lockHint");
const app = document.getElementById("app");
const username = document.getElementById("username");
const statusEl = document.getElementById("status");
const demoNote = document.getElementById("demoNote");
const gameUrl = document.getElementById("gameUrl");
const log = document.getElementById("log");
const saved = document.getElementById("saved");

const fields = {
  booth: document.getElementById("booth"),
  bigMin: document.getElementById("bigMin"),
  vipMin: document.getElementById("vipMin"),
  likes: document.getElementById("likes"),
  follows: document.getElementById("follows"),
  sound: document.getElementById("sound"),
  volume: document.getElementById("volume"),
  apiKey: document.getElementById("apiKey"),
  clearKey: document.getElementById("clearKey"),
};

let applying = false;
let saveTimer = null;
gameUrl.value = `${location.origin}/overlay`;
document.getElementById("openGame").href = "/overlay";
username.value = localStorage.getItem("print-booth-username") || "";

async function api(path, options = {}) {
  const response = await fetch(path, { credentials: "same-origin", ...options });
  const data = await response.json().catch(() => ({}));
  if (response.status === 401) {
    showLock("That password did not work.");
    throw new Error("locked");
  }
  return data;
}

function showLock(message) {
  lock.hidden = false;
  app.hidden = true;
  if (message) lockHint.textContent = message;
}

function showApp() {
  lock.hidden = true;
  app.hidden = false;
}

function setStatus(status) {
  if (!status) return;
  statusEl.dataset.state = status.state || "idle";
  statusEl.textContent = status.detail || "Not connected.";
  if (status.username) username.value = status.username;
}

function fillForm(settings) {
  if (!settings) return;
  applying = true;
  fields.booth.value = settings.boothName || "PRINT BOOTH";
  fields.bigMin.value = settings.bigMinCoins;
  fields.vipMin.value = settings.vipMinCoins;
  fields.likes.value = settings.likesPerPrint;
  fields.follows.checked = settings.followPrints === true;
  fields.sound.checked = settings.soundEnabled !== false;
  fields.volume.value = settings.soundVolume ?? 0.45;
  fields.apiKey.value = "";
  fields.apiKey.placeholder = settings.apiKeySet ? "A key is already saved" : "Leave empty unless Connect keeps failing";
  fields.clearKey.checked = false;
  applying = false;
}

function collectPatch() {
  return {
    boothName: fields.booth.value,
    bigMinCoins: Number(fields.bigMin.value),
    vipMinCoins: Number(fields.vipMin.value),
    likesPerPrint: Number(fields.likes.value),
    followPrints: fields.follows.checked,
    soundEnabled: fields.sound.checked,
    soundVolume: Number(fields.volume.value),
    eulerApiKey: fields.apiKey.value,
    clearApiKey: fields.clearKey.checked,
  };
}

async function saveSettings() {
  if (applying) return;
  const data = await api("/api/settings", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(collectPatch()),
  });
  if (data.settings) fillForm(data.settings);
  saved.textContent = "Saved.";
}

function queueSave() {
  if (applying || app.hidden) return;
  saved.textContent = "Saving…";
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    saveSettings().catch(() => {
      saved.textContent = "Could not save.";
    });
  }, 250);
}

function addLog(job) {
  const item = document.createElement("li");
  if (job.kind === "note") item.textContent = job.giftName;
  else {
    const kind = job.kind === "vip" ? "SUPER VIP" : job.kind === "big" ? "big photo" : "normal photo";
    item.textContent = `@${job.username} · ${job.giftName} · ${kind}`;
  }
  log.prepend(item);
  while (log.children.length > 12) log.removeChild(log.lastElementChild);
}

document.getElementById("login").addEventListener("click", async () => {
  const response = await fetch("/api/login", {
    method: "POST",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ password: document.getElementById("password").value }),
  });
  if (!response.ok) {
    lockHint.textContent = "That password did not work.";
    return;
  }
  await boot();
});

for (const button of document.querySelectorAll("[data-script]")) {
  button.addEventListener("click", async () => {
    const data = await api("/api/demo", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ script: button.dataset.script }),
    });
    if (!data.ok) return;
    if (data.vipCount) demoNote.textContent = "Queued 1 SUPER VIP photo.";
    else if (data.bigCount) demoNote.textContent = "Queued 1 big photo.";
    else demoNote.textContent = `Queued ${data.smallCount} normal photo${data.smallCount === 1 ? "" : "s"}.`;
  });
}

document.getElementById("clear").addEventListener("click", () => {
  api("/api/reset", { method: "POST" }).catch(() => {});
  log.replaceChildren();
});

document.getElementById("connect").addEventListener("click", async () => {
  const name = username.value.trim();
  localStorage.setItem("print-booth-username", name);
  statusEl.textContent = "Looking for your LIVE…";
  const data = await api("/api/connect", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username: name }),
  });
  setStatus(data.status);
});

document.getElementById("disconnect").addEventListener("click", async () => {
  const data = await api("/api/disconnect", { method: "POST" });
  setStatus(data.status);
});

document.getElementById("copy").addEventListener("click", async () => {
  try {
    await navigator.clipboard.writeText(gameUrl.value);
    document.getElementById("copy").textContent = "Copied";
  } catch {
    gameUrl.focus();
    gameUrl.select();
  }
});

for (const input of app.querySelectorAll("input")) {
  if (input.id === "username") continue;
  input.addEventListener("change", queueSave);
  if (input.type === "range" || input.type === "number") input.addEventListener("input", queueSave);
}

function connectWs() {
  const proto = location.protocol === "https:" ? "wss" : "ws";
  const socket = new WebSocket(`${proto}://${location.host}/ws`);
  socket.addEventListener("message", (event) => {
    const message = JSON.parse(event.data);
    if (message.type === "welcome" || message.type === "settings") fillForm(message.settings);
    if (message.type === "welcome" || message.type === "status") setStatus(message.status);
    if (message.type === "jobs") {
      const notes = message.notices || [];
      if (notes.length) {
        for (const text of notes) addLog({ username: "", giftName: text, kind: "note" });
      } else {
        for (const job of message.jobs || []) addLog(job);
      }
    }
  });
  socket.addEventListener("close", () => setTimeout(connectWs, 1500));
}

async function boot() {
  const session = await fetch("/api/session", { credentials: "same-origin" }).then((response) => response.json());
  if (!session.ok && session.required) {
    showLock("Enter the control password.");
    return;
  }
  if (!session.ok && !session.required) {
    showLock("Set CONTROL_PASSWORD on the host, then open this page again.");
    document.getElementById("password").hidden = true;
    document.getElementById("login").hidden = true;
    return;
  }
  showApp();
  const data = await api("/api/status");
  fillForm(data.settings);
  setStatus(data.status);
  connectWs();
}

boot().catch(() => {
  showLock("The printer is not running.");
});
