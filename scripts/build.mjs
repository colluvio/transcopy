/**
 * Stage the extension for Firefox and Chrome (dist/firefox, dist/chrome)
 * from the same plain JS/HTML/CSS source in extension/.
 * Only manifest.json differs between them: see scripts/manifest.mjs.
 *
 *   node scripts/build.mjs [--target=all|firefox|chrome]
 */
import { cpSync, mkdirSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { buildManifest, TARGETS } from "./manifest.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const SRC = resolve(ROOT, "extension");
const DIST = resolve(ROOT, "dist");

function parseTarget() {
  const arg = process.argv.find((a) => a.startsWith("--target="));
  const value = arg ? arg.slice("--target=".length) : "all";
  const allowed = ["all", ...TARGETS];
  if (!allowed.includes(value)) {
    console.error(`Unknown --target: ${value} (expected ${allowed.join(", ")})`);
    process.exit(1);
  }
  return value;
}

function buildTarget(target) {
  const out = resolve(DIST, target);
  rmSync(out, { recursive: true, force: true });
  mkdirSync(resolve(out, "icons"), { recursive: true });

  cpSync(resolve(SRC, "content"), resolve(out, "content"), { recursive: true });
  cpSync(resolve(SRC, "popup"), resolve(out, "popup"), { recursive: true });
  for (const file of readdirSync(resolve(SRC, "icons"))) {
    if (file.endsWith(".png")) {
      cpSync(resolve(SRC, "icons", file), resolve(out, "icons", file));
    }
  }

  const manifest = buildManifest(target);
  writeFileSync(resolve(out, "manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`, "utf8");
  console.log(`Built Transcopy ${manifest.version} (${target}) -> ${out}`);
}

const selected = parseTarget();
for (const target of selected === "all" ? TARGETS : [selected]) {
  buildTarget(target);
}
