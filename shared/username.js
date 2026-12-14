export function cleanUsername(input) {
  let value = String(input ?? "").trim();
  value = value.replace(/^https?:\/\/(www\.)?tiktok\.com\/@?/i, "");
  value = value.replace(/^@+/, "");
  value = value.split(/[/?#\s]/)[0] || "";
  return value;
}
