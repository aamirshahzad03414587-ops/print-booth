export const DEFAULT_SETTINGS = {
  bigMinCoins: 30,
  vipMinCoins: 100,
  likesPerPrint: 100,
  followPrints: false,
  boothName: "PRINT BOOTH",
  slotsPerPage: 4,
  maxPrintsPerEvent: 24,
  streakFlushMs: 5000,
  partialEjectMs: 0,
  soundEnabled: true,
  soundVolume: 0.45,
  port: 3000,
  eulerApiKey: "",
};

function clampInt(value, min, max, fallback) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.round(n)));
}

function clampNum(value, min, max, fallback) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

export function normalizeSettings(input = {}) {
  const source = input && typeof input === "object" ? input : {};
  const s = { ...DEFAULT_SETTINGS };
  for (const key of Object.keys(DEFAULT_SETTINGS)) {
    if (source[key] !== undefined && source[key] !== null && key !== "eulerApiKey") {
      s[key] = source[key];
    }
  }
  s.bigMinCoins = clampInt(s.bigMinCoins, 2, 100000, DEFAULT_SETTINGS.bigMinCoins);
  s.vipMinCoins = clampInt(s.vipMinCoins, 2, 100000, DEFAULT_SETTINGS.vipMinCoins);
  if (s.vipMinCoins < s.bigMinCoins) s.vipMinCoins = s.bigMinCoins;
  s.likesPerPrint = clampInt(s.likesPerPrint, 1, 100000, DEFAULT_SETTINGS.likesPerPrint);
  s.followPrints = s.followPrints === true || s.followPrints === "true";
  s.boothName = String(s.boothName || DEFAULT_SETTINGS.boothName).replace(/[<>]/g, "").trim().slice(0, 24) || DEFAULT_SETTINGS.boothName;
  s.slotsPerPage = 4;
  s.maxPrintsPerEvent = clampInt(s.maxPrintsPerEvent, 1, 200, DEFAULT_SETTINGS.maxPrintsPerEvent);
  s.streakFlushMs = clampInt(s.streakFlushMs, 1000, 120000, DEFAULT_SETTINGS.streakFlushMs);
  s.partialEjectMs = clampInt(s.partialEjectMs, 0, 120000, DEFAULT_SETTINGS.partialEjectMs);
  s.soundEnabled = s.soundEnabled !== false && s.soundEnabled !== "false";
  s.soundVolume = clampNum(s.soundVolume, 0, 1, DEFAULT_SETTINGS.soundVolume);
  s.port = clampInt(s.port, 1, 65535, DEFAULT_SETTINGS.port);
  s.eulerApiKey = String(source.eulerApiKey ?? "").trim();
  return s;
}

export function mergeSettings(current, patch = {}) {
  const base = normalizeSettings(current);
  const next = { ...base, ...patch };
  if (patch.clearApiKey) {
    next.eulerApiKey = "";
  } else if (!Object.prototype.hasOwnProperty.call(patch, "eulerApiKey") || String(patch.eulerApiKey ?? "").trim() === "") {
    next.eulerApiKey = base.eulerApiKey;
  }
  return normalizeSettings(next);
}

export function toPublicSettings(settings) {
  const s = normalizeSettings(settings);
  const pub = { ...s, apiKeySet: Boolean(s.eulerApiKey) };
  delete pub.eulerApiKey;
  return pub;
}
