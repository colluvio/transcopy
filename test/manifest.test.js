const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const ROOT = path.resolve(__dirname, "..");
const EXT_DIR = path.join(ROOT, "extension");

function listSourceFiles(dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...listSourceFiles(full));
    else if (/\.(js|html)$/.test(entry.name)) out.push(full);
  }
  return out;
}

test("firefox and chrome manifests share the same base and minimal permissions", async () => {
  const { buildManifest, TARGETS } = await import("../scripts/manifest.mjs");
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, "package.json"), "utf8"));

  assert.deepEqual(TARGETS, ["firefox", "chrome"]);

  const firefox = buildManifest("firefox");
  const chrome = buildManifest("chrome");

  for (const [target, manifest] of [
    ["firefox", firefox],
    ["chrome", chrome],
  ]) {
    assert.equal(manifest.manifest_version, 3, target);
    assert.equal(manifest.version, pkg.version, target);
    assert.deepEqual(
      manifest.permissions,
      ["activeTab", "scripting", "clipboardWrite", "storage"],
      target,
    );
    assert.equal(manifest.host_permissions, undefined, target);
    assert.doesNotMatch(JSON.stringify(manifest), /<all_urls>/, target);
  }

  const { browser_specific_settings: gecko, ...firefoxShared } = firefox;
  const { minimum_chrome_version: minChrome, ...chromeShared } = chrome;

  assert.deepEqual(chromeShared, firefoxShared);
  assert.equal(gecko.gecko.id, "transcopy@colluvio.org");
  assert.equal(gecko.gecko.strict_min_version, "140.0");
  assert.deepEqual(gecko.gecko.data_collection_permissions, { required: ["none"] });
  assert.equal(minChrome, "120");
});

test("chrome manifest fits Chrome Web Store length limits", async () => {
  const { buildManifest } = await import("../scripts/manifest.mjs");
  const chrome = buildManifest("chrome");
  assert.ok(chrome.name.length <= 75, `name length ${chrome.name.length} > 75`);
  assert.ok(chrome.description.length <= 132, `description length ${chrome.description.length} > 132`);
});

test("extension source makes no network requests, eval, or unsafe DOM HTML writes", () => {
  const files = listSourceFiles(EXT_DIR);
  assert.ok(files.length > 0);
  const forbidden = [
    /\bfetch\s*\(/,
    /\bXMLHttpRequest\b/,
    /\beval\s*\(/,
    /\bnew\s+Function\b/,
    /\.innerHTML\b/,
    /\.outerHTML\b/,
    /\binsertAdjacentHTML\b/,
    /\bdocument\.write\b/,
  ];
  for (const file of files) {
    const content = fs.readFileSync(file, "utf8");
    for (const pattern of forbidden) {
      assert.doesNotMatch(content, pattern, `${path.relative(ROOT, file)} must not match ${pattern}`);
    }
  }
});

test("popup uses cross-browser API surface, root-relative executeScript paths, and neutral error copy", () => {
  const popupJs = fs.readFileSync(path.join(EXT_DIR, "popup", "popup.js"), "utf8");
  assert.match(popupJs, /globalThis\.browser\s*\?\?\s*globalThis\.chrome/);
  assert.doesNotMatch(popupJs, /\bbrowser\.(tabs|scripting|storage)\b/);

  const scriptPaths = [...popupJs.matchAll(/["'](\/content\/[^"']+\.js)["']/g)].map((m) => m[1]);
  assert.ok(scriptPaths.length >= 6, "CONTENT_SCRIPTS should use leading-slash paths for Firefox compatibility");
  for (const p of scriptPaths) {
    assert.ok(p.startsWith("/content/"), p);
    assert.ok(fs.existsSync(path.join(EXT_DIR, p.slice(1))), `missing ${p}`);
  }

  const messagesJs = fs.readFileSync(path.join(EXT_DIR, "popup", "messages.js"), "utf8");
  assert.doesNotMatch(messagesJs, /\b(Firefox|Chrome)\b/i);
});
