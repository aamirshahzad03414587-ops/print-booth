import { cleanUsername } from "../shared/username.js";

export function createLiveSession(options) {
  const onGift = options.onGift || (() => {});
  const onLike = options.onLike || (() => {});
  const onFollow = options.onFollow || (() => {});
  const onConnected = options.onConnected || (() => {});
  const onStatus = options.onStatus || (() => {});
  const getOptions = options.getOptions || (() => ({}));
  const factory = options.factory || null;
  const sleep = options.sleep || ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
  const log = options.log || ((...args) => console.log(...args));
  const warn = options.warn || ((...args) => console.error(...args));
  const connectTimeoutMs = options.connectTimeoutMs ?? 45000;

  let desired = "";
  let generation = 0;
  let connection = null;
  let attempt = 0;
  let retryQueued = false;

  async function disconnectCurrent() {
    const current = connection;
    connection = null;
    if (!current) return;
    try {
      await current.disconnect();
    } catch {
      /* already closed */
    }
  }

  async function makeConnection(username) {
    const opts = getOptions() || {};
    const connectionOptions = {
      enableExtendedGiftInfo: true,
      processInitialData: false,
    };
    if (opts.apiKey) connectionOptions.apiKey = opts.apiKey;
    if (factory) return factory(username, connectionOptions);
    const mod = await import("tiktok-live-connector");
    if (opts.apiKey && mod.SignConfig) mod.SignConfig.apiKey = opts.apiKey;
    return new mod.TikTokLiveConnection(username, connectionOptions);
  }

  function describeError(err) {
    const message = err?.message || String(err || "Unknown error");
    const offline = err?.name === "UserOfflineError" || /offline|isn.?t live|not live|not currently live/i.test(message);
    const needsKey = /euler|api key|401|403|signature|sign server/i.test(message);
    if (offline) {
      return {
        offline: true,
        detail: `@${desired} is not live yet. Checking again in about 30 seconds.`,
      };
    }
    const extra = needsKey
      ? " If this keeps happening, paste a free Euler Stream key under Advanced, then close this window and start the printer again."
      : " Trying again…";
    return { offline: false, detail: `Could not connect (${message}).${extra}` };
  }

  function scheduleRetry(gen, delay) {
    if (retryQueued || !desired || gen !== generation) return;
    retryQueued = true;
    void (async () => {
      await sleep(delay);
      retryQueued = false;
      if (gen !== generation || !desired) return;
      await run();
    })();
  }

  async function run() {
    const gen = generation;
    const username = desired;
    if (!username || gen !== generation) return;
    await disconnectCurrent();
    if (gen !== generation || desired !== username) return;

    onStatus({
      state: attempt === 0 ? "connecting" : "reconnecting",
      username,
      roomId: "",
      detail: attempt === 0 ? "Looking for your LIVE…" : "Connection dropped. Trying again…",
    });

    let conn;
    try {
      conn = await makeConnection(username);
      if (gen !== generation || desired !== username) {
        try { await conn.disconnect?.(); } catch { /* ignore */ }
        return;
      }
      connection = conn;
      conn.on("gift", (data) => {
        if (gen !== generation || connection !== conn) return;
        try {
          onGift(data);
        } catch (err) {
          warn("Gift handler error:", err?.message || err);
        }
      });
      conn.on("like", (data) => {
        if (gen !== generation || connection !== conn) return;
        try {
          onLike(data);
        } catch (err) {
          warn("Like handler error:", err?.message || err);
        }
      });
      conn.on("follow", (data) => {
        if (gen !== generation || connection !== conn) return;
        try {
          onFollow(data);
        } catch (err) {
          warn("Follow handler error:", err?.message || err);
        }
      });
      conn.on("disconnected", () => {
        if (gen !== generation || desired !== username) return;
        attempt += 1;
        onStatus({
          state: "reconnecting",
          username,
          roomId: "",
          detail: "The LIVE connection closed. Reconnecting…",
        });
        const delay = Math.min(30000, 2000 * 2 ** Math.min(attempt - 1, 4));
        scheduleRetry(gen, delay);
      });
      conn.on("streamEnd", () => {
        if (gen !== generation) return;
        onStatus({
          state: "waiting",
          username,
          roomId: "",
          detail: "The LIVE has ended. Checking again in about 30 seconds.",
        });
        scheduleRetry(gen, 30000);
      });
      conn.on("error", (err) => {
        if (gen !== generation) return;
        warn("LIVE warning:", err?.message || err);
      });

      let state;
      if (connectTimeoutMs > 0) {
        let timer;
        const timeout = new Promise((_, reject) => {
          timer = setTimeout(() => reject(new Error("Timed out looking for the LIVE")), connectTimeoutMs);
        });
        const connecting = Promise.resolve(conn.connect());
        connecting.catch(() => {});
        try {
          state = await Promise.race([connecting, timeout]);
        } finally {
          clearTimeout(timer);
        }
      } else {
        state = await conn.connect();
      }

      if (gen !== generation || desired !== username) {
        await disconnectCurrent();
        return;
      }
      attempt = 0;
      const roomId = String(state?.roomId || conn.roomId || "");
      log(`Connected to @${username}${roomId ? ` (room ${roomId})` : ""}. Gifts will print.`);
      try {
        await onConnected(conn);
      } catch (err) {
        warn("Gift pictures:", err?.message || err);
      }
      if (gen !== generation || desired !== username) return;
      onStatus({
        state: "live",
        username,
        roomId,
        detail: "Connected. Gifts will print.",
      });
    } catch (err) {
      if (gen !== generation) return;
      await disconnectCurrent();
      const info = describeError(err);
      attempt += 1;
      onStatus({
        state: info.offline ? "waiting" : "reconnecting",
        username,
        roomId: "",
        detail: info.detail,
      });
      const delay = info.offline ? 30000 : Math.min(30000, 2000 * 2 ** Math.min(attempt - 1, 4));
      scheduleRetry(gen, delay);
    }
  }

  return {
    start(username) {
      const cleaned = cleanUsername(username);
      generation += 1;
      retryQueued = false;
      attempt = 0;
      desired = cleaned;
      if (!cleaned) {
        onStatus({ state: "error", username: "", roomId: "", detail: "Type your TikTok username first. It is the name in your TikTok link, without the @." });
        return Promise.resolve();
      }
      log(`Connecting to @${cleaned}…`);
      return run();
    },
    async stop() {
      desired = "";
      generation += 1;
      retryQueued = false;
      attempt = 0;
      await disconnectCurrent();
      onStatus({ state: "idle", username: "", roomId: "", detail: "Disconnected. Demo prints still work." });
    },
  };
}
