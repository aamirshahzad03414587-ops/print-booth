import { scoreAvatarUrl } from "./avatar.js";

export const GIFT_GUIDE = [
  { key: "rose", name: "Rose", coins: 1, prints: "Normal", names: ["rose"], local: "/gifts/rose.svg" },
  { key: "likes", name: "100 likes", coins: null, prints: "Normal", names: [], local: "/gifts/likes.svg" },
  { key: "doughnut", name: "Doughnut", coins: 30, prints: "Big", names: ["doughnut", "donut"], local: "/gifts/doughnut.svg" },
  { key: "handheart", name: "Hand Heart", coins: 100, prints: "VIP", names: ["hand heart", "hand hearts"], local: "/gifts/hand-heart.svg" },
];

function norm(name) {
  return String(name || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

function collectUrls(value, out) {
  if (!value) return;
  if (typeof value === "string") {
    if (value.startsWith("http")) out.push(value);
    return;
  }
  if (Array.isArray(value)) {
    for (const item of value) collectUrls(item, out);
    return;
  }
  if (typeof value === "object") {
    for (const key of ["url_list", "urlList", "urls", "url", "uri"]) collectUrls(value[key], out);
  }
}

export function giftImageUrl(gift) {
  const urls = [];
  collectUrls(gift?.image, urls);
  collectUrls(gift?.icon, urls);
  collectUrls(gift?.gift_image, urls);
  collectUrls(gift?.image_url, urls);
  if (!urls.length) return "";
  return [...new Set(urls)].sort((a, b) => scoreAvatarUrl(b) - scoreAvatarUrl(a))[0];
}

export function defaultGiftGuide() {
  return GIFT_GUIDE.map((item) => ({
    key: item.key,
    name: item.name,
    coins: item.coins,
    prints: item.prints,
    image: item.local,
  }));
}

export function matchGiftGuide(list) {
  const gifts = Array.isArray(list) ? list : [];
  return GIFT_GUIDE.map((item) => {
    const found = item.names.length
      ? gifts.find((gift) => item.names.includes(norm(gift?.name || gift?.gift_name)))
      : null;
    const coins = Number(found?.diamond_count ?? found?.diamondCount ?? item.coins);
    return {
      key: item.key,
      name: found?.name || item.name,
      coins: Number.isFinite(coins) ? coins : item.coins,
      prints: item.prints,
      image: giftImageUrl(found) || item.local,
    };
  });
}
