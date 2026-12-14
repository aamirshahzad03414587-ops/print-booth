export function controlAllowed({ password, local, cookieOk }) {
  if (!password) return Boolean(local);
  return Boolean(cookieOk);
}

export function isLocalAddress(address) {
  const ip = String(address || "").replace(/^::ffff:/, "");
  return ip === "127.0.0.1" || ip === "::1";
}
