import { chooseAvatar } from "./avatar.js";
import { normalizeSettings } from "./settings.js";

let jobSeq = 1;

export function asNumber(value, fallback = 0) {
  if (value == null || value === "") return fallback;
  if (typeof value === "number") return Number.isFinite(value) ? value : fallback;
  if (typeof value === "bigint") return Number(value);
  if (typeof value === "object") {
    if (typeof value.toNumber === "function") {
      const n = value.toNumber();
      return Number.isFinite(n) ? n : fallback;
    }
    if (typeof value.low === "number") {
      const low = value.low >>> 0;
      const high = value.high >>> 0;
      return high * 4294967296 + low;
    }
  }
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

export function asId(value) {
  if (value == null || value === "") return "";
  if (typeof value === "bigint") return value.toString();
  if (typeof value === "object") {
    if (typeof value.toString === "function") {
      const text = value.toString();
      if (text && text !== "[object Object]") return text;
    }
    if (typeof value.low === "number") return `${value.high ?? 0}:${value.low}`;
    return "";
  }
  return String(value);
}

export function isRepeatEnd(value) {
  return value === true || value === 1 || value === "1";
}

export function normalizeGiftEvent(raw = {}) {
  const user = raw.user || raw.userIdentity || {};
  const gift = raw.gift || {};
  const extended = raw.extendedGiftInfo || raw.extended_gift_info || {};
  const uniqueId = String(user.uniqueId || user.displayId || user.display_id || raw.uniqueId || "viewer").replace(/^@/, "");
  const nickname = String(user.nickname || user.nickName || user.nick_name || raw.nickname || uniqueId);
  const userId = asId(user.userId || user.id || raw.userId || uniqueId);
  const avatars = chooseAvatar(user, raw);
  const giftName = String(gift.name || extended.name || raw.giftName || "Gift");
  const diamondCount = Math.max(0, asNumber(
    gift.diamondCount ?? gift.diamond_count ?? extended.diamondCount ?? extended.diamond_count ?? raw.diamondCount,
    0,
  ));
  const repeatCount = Math.max(1, asNumber(raw.repeatCount ?? raw.repeat_count, 1));
  const giftType = asNumber(gift.type ?? gift.gift_type ?? raw.giftType ?? raw.gift_type, -1);
  const repeatEnd = isRepeatEnd(raw.repeatEnd ?? raw.repeat_end ?? gift.repeat_end);
  const groupId = asId(raw.groupId ?? raw.group_id ?? "");
  const giftId = asId(raw.giftId || gift.id || gift.gift_id || giftName);
  return {
    uniqueId,
    nickname,
    userId,
    avatarUrl: avatars.avatarUrl,
    avatarFallback: avatars.avatarFallback,
    giftName,
    diamondCount,
    repeatCount,
    giftType,
    repeatEnd,
    groupId,
    giftId,
    demo: Boolean(raw.demo),
  };
}

function makeJob(kind, event, repeatIndex) {
  return {
    id: `job-${jobSeq++}`,
    kind,
    username: event.uniqueId,
    nickname: event.nickname,
    userId: event.userId,
    avatarUrl: event.avatarUrl,
    avatarFallback: event.avatarFallback,
    giftName: event.giftName,
    coins: event.diamondCount,
    repeatCount: event.repeatCount,
    repeatIndex,
    demo: event.demo,
  };
}

export function printKindForCoins(coins, settingsInput) {
  const settings = normalizeSettings(settingsInput);
  const value = Math.max(0, coins || 0);
  if (value >= settings.vipMinCoins) return "vip";
  if (value >= settings.bigMinCoins) return "big";
  if (value >= 1) return "small";
  return "";
}

export function planJobs(event, settingsInput) {
  const settings = normalizeSettings(settingsInput);
  const repeat = Math.max(1, event.repeatCount || 1);
  const coins = Math.max(0, event.diamondCount || 0);
  const kind = printKindForCoins(coins, settings);
  if (!kind) return [];
  const jobs = [];
  const max = settings.maxPrintsPerEvent;
  for (let index = 0; index < repeat && jobs.length < max; index += 1) {
    jobs.push(makeJob(kind, event, index));
  }
  return jobs;
}

export function jobsForPerson(person, count, kind, settingsInput) {
  const settings = normalizeSettings(settingsInput);
  const copies = Math.max(0, Math.min(count, settings.maxPrintsPerEvent));
  const event = {
    uniqueId: person.uniqueId || person.username || "viewer",
    nickname: person.nickname || person.uniqueId || "Viewer",
    userId: person.userId || person.uniqueId || "viewer",
    avatarUrl: person.avatarUrl || "",
    avatarFallback: person.avatarFallback || "",
    giftName: person.giftName || "Like",
    diamondCount: person.coins || 0,
    repeatCount: copies,
    demo: Boolean(person.demo),
  };
  const jobs = [];
  for (let index = 0; index < copies; index += 1) jobs.push(makeJob(kind, event, index));
  return jobs;
}

function groupKey(event) {
  return `group:${event.userId}:${event.giftId}:${event.groupId}`;
}

function softKey(event) {
  return `soft:${event.userId}:${event.giftId}:${event.repeatCount}:${event.diamondCount}`;
}

function pendingKey(event) {
  if (event.groupId) return `${event.userId}:${event.giftId}:${event.groupId}`;
  return `${event.userId}:${event.giftId}`;
}

export class GiftCounter {
  constructor(settings) {
    this.settings = normalizeSettings(settings);
    this.seen = new Map();
    this.pending = new Map();
  }

  updateSettings(settings) {
    this.settings = normalizeSettings({ ...this.settings, ...settings, eulerApiKey: settings?.eulerApiKey ?? this.settings.eulerApiKey });
  }

  isDuplicate(event, now) {
    if (event.groupId) return this.seen.has(groupKey(event));
    const at = this.seen.get(softKey(event));
    return at != null && now - at < 300;
  }

  remember(event, now) {
    if (event.groupId) this.seen.set(groupKey(event), now);
    else this.seen.set(softKey(event), now);
    this.prune(now);
  }

  prune(now) {
    for (const [key, at] of this.seen) {
      if (now - at > 10 * 60 * 1000) this.seen.delete(key);
    }
    if (this.seen.size > 2000) {
      const oldest = [...this.seen.entries()].sort((a, b) => a[1] - b[1]).slice(0, 500);
      for (const [key] of oldest) this.seen.delete(key);
    }
  }

  ingest(raw, now = Date.now()) {
    const event = normalizeGiftEvent(raw);
    const key = pendingKey(event);
    const streaking = event.giftType === 1 && !event.repeatEnd;

    if (streaking) {
      if (event.groupId && this.seen.has(groupKey(event))) {
        return { status: "duplicate", event, jobs: [] };
      }
      this.pending.set(key, { event, updatedAt: now });
      return { status: "streaking", event, jobs: [] };
    }

    if (this.isDuplicate(event, now)) {
      this.pending.delete(key);
      return { status: "duplicate", event, jobs: [] };
    }

    this.pending.delete(key);
    this.remember(event, now);
    return { status: "counted", event, jobs: planJobs(event, this.settings) };
  }

  flush(now = Date.now()) {
    const jobs = [];
    const wait = this.settings.streakFlushMs;
    for (const [key, pending] of this.pending) {
      if (now - pending.updatedAt < wait) continue;
      this.pending.delete(key);
      const event = { ...pending.event, repeatEnd: true, flushed: true };
      if (this.isDuplicate(event, now)) continue;
      this.remember(event, now);
      jobs.push(...planJobs(event, this.settings));
    }
    this.prune(now);
    return jobs;
  }
}
