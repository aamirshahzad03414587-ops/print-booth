import assert from "node:assert/strict";
import test from "node:test";
import { chooseAvatar, imageSrc, isAllowedAvatarUrl, upgradeAvatarUrl } from "./avatar.js";
import { GiftCounter } from "./gifts.js";
import { matchGiftGuide } from "./giftGuide.js";
import { createLikeTracker } from "./likes.js";
import { applyJobs, createState, filledNames, reduce } from "./pages.js";
import { jobsSince } from "./replay.js";
import { runScenario } from "./scenario.js";
import { mergeSettings, toPublicSettings } from "./settings.js";
import { cleanUsername } from "./username.js";
import { demoScript } from "../server/demo.js";

function gift(overrides = {}) {
  return {
    user: {
      userId: overrides.userId || "u1",
      uniqueId: overrides.uniqueId || "layla.dxb",
      nickname: overrides.nickname || "Layla",
      avatarLarger: { urlList: [overrides.avatar || "https://p16.tiktokcdn.com/avatar:1080:1080.webp"] },
    },
    giftId: overrides.giftId ?? 5655,
    groupId: overrides.groupId ?? "",
    gift: {
      name: overrides.giftName || "Rose",
      diamondCount: Object.hasOwn(overrides, "coins") ? overrides.coins : 1,
      type: overrides.giftType ?? 1,
    },
    extendedGiftInfo: overrides.extended,
    repeatCount: overrides.repeatCount ?? 1,
    repeatEnd: overrides.repeatEnd ?? 1,
    demo: overrides.demo,
  };
}

function small(name, extra = {}) {
  return {
    id: `manual-${name}-${Math.random()}`,
    kind: "small",
    nickname: name,
    username: name.toLowerCase(),
    avatarUrl: "/avatars/layla.svg",
    giftName: "Rose",
    coins: 1,
    ...extra,
  };
}

test("one coin fills a single slot and four coins eject a page", () => {
  const { finished, current, jobs } = runScenario([
    gift({ nickname: "Layla", groupId: "a" }),
    gift({ nickname: "Omar", uniqueId: "omar", userId: "u2", groupId: "b" }),
    gift({ nickname: "Noor", uniqueId: "noor", userId: "u3", groupId: "c" }),
    gift({ nickname: "Zaid", uniqueId: "zaid", userId: "u4", groupId: "d" }),
    gift({ nickname: "Maya", uniqueId: "maya", userId: "u5", groupId: "e" }),
  ], {});
  assert.equal(jobs.length, 5);
  assert.equal(finished.length, 1);
  assert.deepEqual(filledNames(finished[0]), ["Layla", "Omar", "Noor", "Zaid"]);
  assert.equal(finished[0].kind, "grid");
  assert.deepEqual(filledNames(current), ["Maya"]);
});

test("gifts under 30 coins print one normal photo, 30 is big, and 100 is VIP", () => {
  const smallGift = runScenario([gift({ coins: 29, giftType: 0, giftName: "Rose", groupId: "s29" })], {});
  assert.equal(smallGift.jobs.length, 1);
  assert.equal(smallGift.jobs[0].kind, "small");

  const big = runScenario([gift({ coins: 30, giftType: 0, giftName: "Doughnut", groupId: "b30" })], {});
  assert.equal(big.jobs.length, 1);
  assert.equal(big.jobs[0].kind, "big");
  assert.equal(big.finished[0].kind, "big");
  assert.equal(big.finished[0].print.coins, 30);
  assert.equal(filledNames(big.current).length, 0);

  const almost = runScenario([gift({ coins: 99, giftType: 0, groupId: "b99" })], {});
  assert.equal(almost.jobs[0].kind, "big");

  const vip = runScenario([gift({ coins: 100, giftType: 0, giftName: "Galaxy", groupId: "v100" })], {});
  assert.equal(vip.jobs.length, 1);
  assert.equal(vip.jobs[0].kind, "vip");
  assert.equal(vip.finished[0].kind, "vip");
  assert.equal(vip.finished[0].print.nickname, "Layla");
});

test("the gift guide uses live TikTok pictures when the names match", () => {
  const guide = matchGiftGuide([
    { name: "Rosa", diamond_count: 10, image: { url_list: ["https://p16.tiktokcdn.com/rosa:100:100.webp"] } },
    { name: "Rose", diamond_count: 1, image: { url_list: ["https://p16.tiktokcdn.com/rose:720:720.webp"] } },
    { name: "Doughnut", diamond_count: 30, icon: { urlList: ["https://p16.tiktokcdn.com/doughnut:1080:1080.webp"] } },
    { name: "Hand Heart", diamondCount: 100, image: { url: "https://p16.tiktokcdn.com/heart:100:100.webp" } },
  ]);
  const rose = guide.find((item) => item.key === "rose");
  const doughnut = guide.find((item) => item.key === "doughnut");
  const vip = guide.find((item) => item.key === "handheart");
  const likes = guide.find((item) => item.key === "likes");
  assert.equal(rose.coins, 1);
  assert.match(rose.image, /rose:720:720/);
  assert.equal(doughnut.coins, 30);
  assert.match(doughnut.image, /1080:1080/);
  assert.equal(vip.name, "Hand Heart");
  assert.equal(vip.coins, 100);
  assert.equal(vip.prints, "VIP");
  assert.equal(likes.image, "/gifts/likes.svg");
  assert.equal(likes.prints, "Normal");
});

test("likes are counted per viewer and print one normal photo every 100", () => {
  const tracker = createLikeTracker();
  assert.equal(tracker.add("u1", 90, 100), 0);
  assert.equal(tracker.add("u1", 20, 100), 1);
  assert.equal(tracker.add("u2", 100, 100), 1);
  assert.equal(tracker.add("u1", 200, 100), 2);
  assert.equal(tracker.total("u1"), 310);
});

test("full page ejects a half-finished page first", () => {
  let state = createState();
  state = reduce(state, { type: "job", job: small("Layla") }).state;
  const result = reduce(state, {
    type: "job",
    job: { ...small("Maya"), kind: "vip", giftName: "Galaxy", coins: 100 },
  });
  assert.deepEqual(result.effects.map((effect) => effect.type), ["eject", "feed", "print-full", "eject"]);
  assert.equal(result.state.finished.length, 2);
  assert.equal(result.state.finished[0].kind, "grid");
  assert.deepEqual(filledNames(result.state.finished[0]), ["Layla"]);
  assert.equal(result.state.finished[1].kind, "vip");
  assert.equal(filledNames(result.state.current).length, 0);
});

test("effect order feeds a blank page and ejects the fourth photo", () => {
  let state = createState();
  const first = reduce(state, { type: "job", job: small("A") });
  assert.deepEqual(first.effects.map((effect) => effect.type), ["feed", "print-small"]);
  state = first.state;
  state = reduce(state, { type: "job", job: small("B") }).state;
  state = reduce(state, { type: "job", job: small("C") }).state;
  const fourth = reduce(state, { type: "job", job: small("D") });
  assert.deepEqual(fourth.effects.map((effect) => effect.type), ["print-small", "eject"]);
  const partial = reduce(fourth.state, { type: "eject-partial" });
  assert.deepEqual(partial.effects, []);
});

test("jobs keep sender order when a burst is queued", () => {
  const names = ["A", "B", "C", "D", "E", "F", "G", "H"];
  const queued = names.map((name) => small(name));
  const { finished } = applyJobs(queued);
  assert.equal(finished.length, 2);
  assert.deepEqual(finished.flatMap((page) => filledNames(page)), names);
});

test("streak ticks are ignored and the final repeatCount is counted once", () => {
  const groupId = "combo-1";
  const events = [1, 2, 3, 4, 5].map((count) => gift({
    repeatCount: count,
    repeatEnd: count === 5 ? 0 : false,
    groupId,
  }));
  events[4] = gift({ repeatCount: 5, repeatEnd: true, groupId });
  const result = runScenario(events, {});
  assert.deepEqual(result.trace, ["streaking", "streaking", "streaking", "streaking", "counted"]);
  assert.equal(result.jobs.length, 5);
  assert.equal(result.finished.length, 1);
  assert.equal(filledNames(result.current).length, 1);

  const again = result.counter.ingest(events[4], 2_000_000);
  assert.equal(again.status, "duplicate");
  assert.equal(again.jobs.length, 0);
});

test("another viewer's gift during a combo is not swallowed", () => {
  const events = [
    gift({ nickname: "Layla", repeatCount: 1, repeatEnd: 0, groupId: "streak" }),
    gift({ nickname: "Omar", uniqueId: "omar", userId: "u2", giftType: 1, repeatEnd: 1, repeatCount: 1, groupId: "rose-omar" }),
    gift({ nickname: "Layla", repeatCount: 2, repeatEnd: false, groupId: "streak" }),
    gift({ nickname: "Layla", repeatCount: 2, repeatEnd: 1, groupId: "streak" }),
  ];
  const result = runScenario(events, {});
  assert.deepEqual(result.jobs.map((job) => job.nickname), ["Omar", "Layla", "Layla"]);
});

test("a combo that never sends repeatEnd is printed once on flush", () => {
  const counter = new GiftCounter({});
  const tick = gift({ repeatCount: 4, repeatEnd: 0, groupId: "late" });
  assert.equal(counter.ingest(tick, 10_000).jobs.length, 0);
  assert.equal(counter.flush(14_999).length, 0);
  const flushed = counter.flush(15_000);
  assert.equal(flushed.length, 4);
  const late = counter.ingest(gift({ repeatCount: 4, repeatEnd: 1, groupId: "late" }), 16_000);
  assert.equal(late.status, "duplicate");
  assert.equal(late.jobs.length, 0);
});

test("non-streak gifts count immediately, including repeatEnd 0", () => {
  const counter = new GiftCounter({});
  const first = counter.ingest(gift({ giftType: 0, repeatEnd: 0, coins: 100, giftName: "Galaxy", groupId: "d1" }), 1000);
  assert.equal(first.status, "counted");
  assert.equal(first.jobs.length, 1);
  assert.equal(first.jobs[0].kind, "vip");
  const duplicate = counter.ingest(gift({ giftType: 0, repeatEnd: 0, coins: 100, groupId: "d1" }), 1100);
  assert.equal(duplicate.status, "duplicate");
});

test("a rose combo prints one normal photo per rose", () => {
  const result = runScenario([
    gift({ coins: 1, repeatCount: 5, repeatEnd: 1, groupId: "roses" }),
  ], {});
  assert.equal(result.jobs.length, 5);
  assert.ok(result.jobs.every((job) => job.kind === "small"));
});

test("a huge combo is capped and a zero-coin gift does not print", () => {
  const capped = runScenario([
    gift({ repeatCount: 100, repeatEnd: 1, groupId: "huge" }),
  ], { maxPrintsPerEvent: 24 });
  assert.equal(capped.jobs.length, 24);

  const unknown = runScenario([
    gift({ coins: 0, giftType: 0, groupId: "zero", extended: undefined }),
  ], {});
  assert.equal(unknown.jobs.length, 0);
});

test("diamond count can come from extended gift info and long repeat counts", () => {
  const result = runScenario([gift({
    coins: undefined,
    giftType: 0,
    groupId: "ext",
    extended: { diamond_count: 100, name: "Galaxy" },
    repeatCount: { low: 2, high: 0 },
  })], {});
  assert.equal(result.jobs.length, 2);
  assert.ok(result.jobs.every((job) => job.kind === "vip"));
  assert.equal(result.jobs[0].coins, 100);
});

test("demo scripts match the printer rules", () => {
  const rose = runScenario(demoScript("rose", 1), {});
  assert.equal(rose.jobs.length, 1);
  assert.equal(rose.jobs[0].kind, "small");
  assert.equal(rose.jobs[0].nickname, "Layla");

  const big = runScenario(demoScript("big", 2), {});
  assert.equal(big.jobs.length, 1);
  assert.equal(big.jobs[0].kind, "big");
  assert.equal(big.jobs[0].coins, 30);

  const vip = runScenario(demoScript("vip", 3), {});
  assert.equal(vip.finished[0].kind, "vip");
  assert.equal(vip.finished[0].print.nickname, "Maya");
  assert.equal(vip.finished[0].print.coins, 100);

  const streak = runScenario(demoScript("streak", 4), {});
  assert.deepEqual(streak.trace, ["streaking", "streaking", "streaking", "streaking", "counted"]);
  assert.equal(streak.jobs.length, 5);

  const page = runScenario(demoScript("page", 5), {});
  assert.deepEqual(filledNames(page.finished[0]), ["Layla", "Omar", "Noor", "Zaid"]);
  assert.equal(filledNames(page.current).length, 0);
});

test("avatar urls prefer the largest variant and do not rewrite signed links", () => {
  const chosen = chooseAvatar({
    avatarThumb: { urlList: ["https://p16.tiktokcdn.com/t:100:100.webp"] },
    avatarMedium: { url: ["https://p16.tiktokcdn.com/m:720:720.webp"] },
    avatarLarger: { urlList: ["https://p16.tiktokcdn.com/l:1080:1080.webp"] },
  });
  assert.match(chosen.avatarUrl, /1080:1080/);

  const unsigned = "https://p16-sign-va.tiktokcdn.com/tos/abc~tplv-tiktokx-cropcenter:100:100.webp";
  assert.equal(
    upgradeAvatarUrl(unsigned),
    "https://p16-sign-va.tiktokcdn.com/tos/abc~tplv-tiktokx-cropcenter:1080:1080.webp",
  );
  const signed = `${unsigned}?x-signature=abc&x-expires=9`;
  assert.equal(upgradeAvatarUrl(signed), signed);

  const onlyThumb = chooseAvatar({
    avatarThumb: { urlList: ["https://p16.tiktokcdn.com/img~tplv-tiktokx-cropcenter:100:100.webp"] },
  });
  assert.match(onlyThumb.avatarUrl, /:1080:1080/);
  assert.equal(imageSrc(onlyThumb.avatarUrl).startsWith("/avatar?url="), true);
  assert.equal(imageSrc("/avatars/layla.svg"), "/avatars/layla.svg");
});

test("avatar proxy allow-list blocks non-TikTok hosts", () => {
  assert.equal(isAllowedAvatarUrl("https://p16-sign-va.tiktokcdn.com/a.webp"), true);
  assert.equal(isAllowedAvatarUrl("https://images.tiktokcdn-us.com/a.webp"), true);
  assert.equal(isAllowedAvatarUrl("https://tiktokcdn.com.evil.com/a.webp"), false);
  assert.equal(isAllowedAvatarUrl("http://p16.tiktokcdn.com/a.webp"), false);
  assert.equal(isAllowedAvatarUrl("https://127.0.0.1/a.webp"), false);
  assert.equal(isAllowedAvatarUrl("https://example.com/a.png"), false);
});

test("usernames are cleaned and secrets stay off the overlay settings", () => {
  assert.equal(cleanUsername("  @My.Name "), "My.Name");
  assert.equal(cleanUsername("https://www.tiktok.com/@Cool.User/live?lang=en"), "Cool.User");
  const merged = mergeSettings({ eulerApiKey: "secret", bigMinCoins: 30 }, { bigMinCoins: 40, eulerApiKey: "" });
  assert.equal(merged.eulerApiKey, "secret");
  assert.equal(merged.bigMinCoins, 40);
  const cleared = mergeSettings(merged, { clearApiKey: true });
  assert.equal(cleared.eulerApiKey, "");
  const pub = toPublicSettings(merged);
  assert.equal(pub.eulerApiKey, undefined);
  assert.equal(pub.apiKeySet, true);
  assert.equal("eulerApiKey" in pub, false);
});

test("reconnect replay returns only gifts missed after the last received job", () => {
  const buffer = [{ id: "a" }, { id: "b" }, { id: "c" }];
  assert.deepEqual(jobsSince(buffer, null), []);
  assert.deepEqual(jobsSince(buffer, "missing"), []);
  assert.deepEqual(jobsSince(buffer, "a").map((job) => job.id), ["b", "c"]);
  assert.deepEqual(jobsSince(buffer, "c"), []);
});
