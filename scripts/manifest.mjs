/**
 * One manifest per browser from shared sources:
 *   manifest/base.json       everything both browsers share
 *   manifest/<target>.json   top-level keys only that browser needs
 *   package.json             the version, the same for every browser
 */
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");

export const TARGETS = ["firefox", "chrome"];

const readJson = (path) => JSON.parse(readFileSync(resolve(ROOT, path), "utf8"));

/**
 * @param {"firefox"|"chrome"} target
 * @returns {Record<string, any>}
 */
export function buildManifest(target) {
  if (!TARGETS.includes(target)) throw new Error(`Unknown target: ${target}`);
  const base = readJson("manifest/base.json");
  const overlay = readJson(`manifest/${target}.json`);
  for (const key of Object.keys(overlay)) {
    if (key in base) throw new Error(`manifest/${target}.json redefines "${key}" from manifest/base.json`);
  }
  const { manifest_version, name, short_name, ...rest } = base;
  return {
    manifest_version,
    name,
    short_name,
    version: readJson("package.json").version,
    ...rest,
    ...overlay,
  };
}
