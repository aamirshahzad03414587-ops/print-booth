import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { normalizeSettings } from "../shared/settings.js";

export function repoRoot() {
  return path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
}

function readJson(file) {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch {
    return {};
  }
}

export function createSettingsStore(options = {}) {
  const root = options.root || repoRoot();
  const dataDir = options.dataDir || path.join(root, "data");
  const defaultsPath = path.join(root, "config", "settings.json");
  const dataPath = path.join(dataDir, "settings.json");

  function load() {
    return normalizeSettings({ ...readJson(defaultsPath), ...readJson(dataPath) });
  }

  function save(settings) {
    fs.mkdirSync(dataDir, { recursive: true });
    const clean = normalizeSettings(settings);
    fs.writeFileSync(dataPath, `${JSON.stringify(clean, null, 2)}\n`);
    return clean;
  }

  return { load, save, dataPath, dataDir };
}
