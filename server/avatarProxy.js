import { isAllowedAvatarUrl } from "../shared/avatar.js";

const cache = new Map();
const MAX_BYTES = 8_000_000;
const TTL_MS = 10 * 60 * 1000;

export async function proxyAvatar(url) {
  const hit = cache.get(url);
  if (hit && Date.now() - hit.at < TTL_MS) return { status: 200, body: hit.body, type: hit.type };

  let current = url;
  for (let hop = 0; hop < 3; hop += 1) {
    if (!isAllowedAvatarUrl(current)) {
      return { status: 400, body: "That image address is not allowed.", type: "text/plain; charset=utf-8" };
    }
    const response = await fetch(current, {
      redirect: "manual",
      signal: AbortSignal.timeout(8000),
      headers: {
        "User-Agent": "PortraitPress/1.0",
        Referer: "https://www.tiktok.com/",
        Accept: "image/avif,image/webp,image/*,*/*",
      },
    });
    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get("location");
      if (!location) return { status: 502, body: "The image link redirected nowhere.", type: "text/plain; charset=utf-8" };
      current = new URL(location, current).href;
      continue;
    }
    if (!response.ok) {
      return { status: response.status, body: "The profile photo could not be loaded.", type: "text/plain; charset=utf-8" };
    }
    const buf = Buffer.from(await response.arrayBuffer());
    if (buf.length > MAX_BYTES) {
      return { status: 413, body: "That profile photo is too large.", type: "text/plain; charset=utf-8" };
    }
    const type = (response.headers.get("content-type") || "image/jpeg").split(";")[0].trim();
    if (!type.startsWith("image/")) {
      return { status: 415, body: "That link was not an image.", type: "text/plain; charset=utf-8" };
    }
    cache.set(url, { at: Date.now(), body: buf, type });
    if (cache.size > 60) cache.delete(cache.keys().next().value);
    return { status: 200, body: buf, type };
  }
  return { status: 502, body: "The profile photo redirected too many times.", type: "text/plain; charset=utf-8" };
}
