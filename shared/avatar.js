const ALLOWED_SUFFIXES = [
  "tiktokcdn.com",
  "tiktokcdn-us.com",
  "tiktokcdn-eu.com",
  "tiktokv.com",
  "tiktok.com",
  "byteoversea.com",
  "ibyteimg.com",
  "ibytedtos.com",
  "muscdn.com",
  "tiktokw.us",
];

function flattenImage(value) {
  if (!value) return [];
  if (typeof value === "string") return [value];
  if (Array.isArray(value)) return value.flatMap(flattenImage);
  const list = value.urlList || value.url_list || value.urls || value.url || value.m_urls;
  if (Array.isArray(list)) return list.filter((item) => typeof item === "string");
  if (typeof list === "string") return [list];
  return [];
}

export function scoreAvatarUrl(url) {
  if (!url) return 0;
  let best = 0;
  const re = /(\d{2,4})[:xX](\d{2,4})/g;
  let match;
  while ((match = re.exec(url))) {
    best = Math.max(best, Number(match[1]) * Number(match[2]));
  }
  return best || 1;
}

export function isSignedCdnUrl(url) {
  return /[?&](x-signature|x-expires|signature)=/i.test(String(url || ""));
}

export function upgradeAvatarUrl(url) {
  if (!url || isSignedCdnUrl(url)) return url;
  return String(url)
    .replace(/(:\d{2,4}:\d{2,4})(?!\d)/, ":1080:1080")
    .replace(/(\/)\d{2,4}x\d{2,4}(?=[./_?-]|$)/, "$11080x1080");
}

export function collectAvatarUrls(user = {}, raw = {}) {
  const urls = [];
  const push = (value) => {
    for (const url of flattenImage(value)) urls.push(url);
  };
  push(user.avatarLarger);
  push(user.avatar_larger);
  push(user.avatarMedium);
  push(user.avatar_medium);
  push(user.avatarThumb);
  push(user.avatar_thumb);
  push(user.profilePicture);
  push(user.profilePictureUrl);
  push(user.profilePictureUrls);
  push(raw.profilePictureUrl);
  push(raw.avatarUrl);
  return [...new Set(urls.filter(Boolean))];
}

export function chooseAvatar(user = {}, raw = {}) {
  const urls = collectAvatarUrls(user, raw);
  if (!urls.length) return { avatarUrl: "", avatarFallback: "" };
  const ranked = [...urls].sort((a, b) => scoreAvatarUrl(b) - scoreAvatarUrl(a));
  const best = ranked[0];
  const avatarUrl = upgradeAvatarUrl(best) || best;
  const avatarFallback = ranked.find((url) => url !== avatarUrl) || "";
  return { avatarUrl, avatarFallback };
}

export function isAllowedAvatarUrl(urlStr) {
  let url;
  try {
    url = new URL(urlStr);
  } catch {
    return false;
  }
  if (url.protocol !== "https:") return false;
  if (url.username || url.password) return false;
  const host = url.hostname.toLowerCase().replace(/\.$/, "");
  if (!host || host === "localhost" || host.endsWith(".local") || host === "0.0.0.0") return false;
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(host)) return false;
  if (host.includes(":") || host === "[::1]") return false;
  return ALLOWED_SUFFIXES.some((suffix) => host === suffix || host.endsWith(`.${suffix}`));
}

export function imageSrc(url) {
  if (!url) return "";
  if (url.startsWith("/avatars/") || url.startsWith("/avatar/")) return url;
  if (url.startsWith("data:image/")) return url;
  if (/^https:\/\//i.test(url)) return `/avatar?url=${encodeURIComponent(url)}`;
  return "";
}

export function escapeXml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (char) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  }[char]));
}

export function initialAvatarSvg(name) {
  const label = String(name || "?").trim() || "?";
  const letter = [...label][0].toUpperCase();
  const hue = [...label].reduce((sum, char) => sum + char.charCodeAt(0), 0) % 360;
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  <defs>
    <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="hsl(${hue}, 48%, 64%)"/>
      <stop offset="1" stop-color="hsl(${(hue + 28) % 360}, 42%, 40%)"/>
    </linearGradient>
  </defs>
  <rect width="512" height="512" fill="url(#g)"/>
  <text x="256" y="308" text-anchor="middle" font-family="Georgia, serif" font-size="220" fill="#fffaf3">${escapeXml(letter)}</text>
</svg>`;
}
