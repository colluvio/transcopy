// Client for the Chrome Web Store API v2 using a Google Cloud Service Account.
//
//   node scripts/cws.mjs status
//   node scripts/cws.mjs upload [path/to.zip]
//   node scripts/cws.mjs publish
//   node scripts/cws.mjs cancel
//   node scripts/cws.mjs submit [path/to.zip] [--cancel-pending]
//
// Credentials come from a local chmod-600 Google Cloud service account JSON key
// (CWS_SERVICE_ACCOUNT_FILE, else ~/.config/cloud.google.com/keranami-google-service-account.json,
// else ~/.config/colluvio/cws-service-account.json). Never printed.
import { createSign } from "node:crypto";
import { readFile, stat } from "node:fs/promises";
import { homedir } from "node:os";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const API_BASE = (process.env.CWS_BASE_URL || "https://chromewebstore.googleapis.com").replace(/\/$/, "");
const SCOPE = "https://www.googleapis.com/auth/chromewebstore";

const meta = JSON.parse(await readFile(`${root}chrome-web-store/metadata.json`, "utf8"));
const PUBLISHER_ID = process.env.CWS_PUBLISHER_ID || meta.publisherId;
const ITEM_ID = process.env.CWS_ITEM_ID || meta.itemId;
const STORE_URL = meta.storeUrl || (ITEM_ID ? `https://chromewebstore.google.com/detail/${ITEM_ID}` : "");

if (!PUBLISHER_ID) {
  throw new Error("Missing publisherId (set in chrome-web-store/metadata.json or CWS_PUBLISHER_ID).");
}
if (!ITEM_ID) {
  throw new Error(
    "Missing itemId in chrome-web-store/metadata.json (or CWS_ITEM_ID). " +
      "Chrome Web Store API v2 cannot create a brand-new item: upload dist/transcopy-chrome-<version>.zip " +
      "once in the Developer Dashboard, then save the assigned Extension ID in chrome-web-store/metadata.json. " +
      "See docs/PUBLISHING.md.",
  );
}

async function resolveServiceAccountFile() {
  if (process.env.CWS_SERVICE_ACCOUNT_FILE) return process.env.CWS_SERVICE_ACCOUNT_FILE;
  const gcpDefault = `${homedir()}/.config/cloud.google.com/keranami-google-service-account.json`;
  if (await stat(gcpDefault).catch(() => null)) return gcpDefault;
  return `${homedir()}/.config/colluvio/cws-service-account.json`;
}

async function loadServiceAccount() {
  const file = await resolveServiceAccountFile();
  const info = await stat(file).catch(() => null);
  if (!info) throw new Error(`Missing ${file}. See docs/PUBLISHING.md.`);
  if ((info.mode & 0o077) !== 0) throw new Error(`${file} must be readable only by you: chmod 600 ${file}`);
  const sa = JSON.parse(await readFile(file, "utf8"));
  if (!sa.client_email || !sa.private_key || !sa.token_uri) {
    throw new Error(`${file} is not a valid Google Cloud service account key JSON.`);
  }
  return sa;
}

const b64url = (obj) => Buffer.from(JSON.stringify(obj)).toString("base64url");

async function fetchAccessToken(sa) {
  const now = Math.floor(Date.now() / 1000);
  const unsigned = `${b64url({ alg: "RS256", typ: "JWT" })}.${b64url({
    iss: sa.client_email,
    scope: SCOPE,
    aud: sa.token_uri,
    iat: now,
    exp: now + 300,
  })}`;
  const sig = createSign("RSA-SHA256").update(unsigned).sign(sa.private_key, "base64url");
  const res = await fetch(sa.token_uri, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion: `${unsigned}.${sig}`,
    }),
  });
  const data = await res.json();
  if (!res.ok || !data.access_token) {
    throw new Error(`Token exchange failed (HTTP ${res.status}): ${data.error_description || data.error || "unknown error"}`);
  }
  return data.access_token;
}

const itemPath = `publishers/${encodeURIComponent(PUBLISHER_ID)}/items/${encodeURIComponent(ITEM_ID)}`;

async function cwsRequest(token, method, path, { contentType, body } = {}) {
  const headers = { Authorization: `Bearer ${token}` };
  if (contentType) headers["Content-Type"] = contentType;
  const res = await fetch(`${API_BASE}${path}`, { method, headers, body });
  const text = await res.text();
  let data;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }
  if (!res.ok) {
    const err = new Error(
      `${method} ${path} -> HTTP ${res.status}: ${typeof data === "string" ? data.slice(0, 300) : JSON.stringify(data)}`,
    );
    err.status = res.status;
    throw err;
  }
  return data;
}

function summarizeStatus(raw) {
  return {
    itemId: raw.itemId || ITEM_ID,
    storeUrl: STORE_URL,
    published: raw.publishedItemRevisionStatus || null,
    submitted: raw.submittedItemRevisionStatus || null,
    lastAsyncUploadState: raw.lastAsyncUploadState || null,
    takenDown: Boolean(raw.takenDown),
    warned: Boolean(raw.warned),
  };
}

async function fetchStatus(token) {
  return cwsRequest(token, "GET", `/v2/${itemPath}:fetchStatus`);
}

async function defaultZipPath() {
  const pkg = JSON.parse(await readFile(`${root}package.json`, "utf8"));
  return resolve(root, "dist", `transcopy-chrome-${pkg.version}.zip`);
}

async function uploadZip(token, zipArg) {
  const zipPath = zipArg ? resolve(process.cwd(), zipArg) : await defaultZipPath();
  const bytes = await readFile(zipPath);
  const res = await cwsRequest(token, "POST", `/upload/v2/${itemPath}:upload`, {
    contentType: "application/zip",
    body: bytes,
  });
  let state = res.uploadState;
  if (state === "IN_PROGRESS") {
    for (let i = 0; i < 30; i++) {
      await new Promise((r) => setTimeout(r, 2000));
      const st = await fetchStatus(token);
      state = st.lastAsyncUploadState;
      if (state && state !== "IN_PROGRESS") break;
    }
  }
  if (state && state !== "SUCCEEDED") {
    throw new Error(`Upload did not succeed (uploadState=${state}): ${JSON.stringify(res)}`);
  }
  return { zipPath, crxVersion: res.crxVersion || null, uploadState: state || "SUCCEEDED" };
}

async function cancelSubmission(token) {
  return cwsRequest(token, "POST", `/v2/${itemPath}:cancelSubmission`);
}

async function publishItem(token) {
  return cwsRequest(token, "POST", `/v2/${itemPath}:publish`, {
    contentType: "application/json",
    body: JSON.stringify({}),
  });
}

const args = process.argv.slice(2);
const command = args[0];
const cancelPending = args.includes("--cancel-pending");
const positional = args.slice(1).filter((a) => !a.startsWith("--"));

try {
  const sa = await loadServiceAccount();
  const token = await fetchAccessToken(sa);

  if (command === "status") {
    console.log(JSON.stringify(summarizeStatus(await fetchStatus(token)), null, 2));
  } else if (command === "upload") {
    const out = await uploadZip(token, positional[0]);
    console.log(JSON.stringify(out, null, 2));
  } else if (command === "cancel") {
    const out = await cancelSubmission(token);
    console.log(JSON.stringify(out || { cancelled: true }, null, 2));
  } else if (command === "publish") {
    const out = await publishItem(token);
    console.log(JSON.stringify(out, null, 2));
  } else if (command === "submit") {
    const before = await fetchStatus(token);
    if (before.submittedItemRevisionStatus?.state === "PENDING_REVIEW") {
      if (!cancelPending) {
        throw new Error(
          "A previous submission is still PENDING_REVIEW. Re-run with --cancel-pending to supersede it.",
        );
      }
      await cancelSubmission(token);
      console.log("Cancelled previous PENDING_REVIEW submission.");
    }
    const uploaded = await uploadZip(token, positional[0]);
    const published = await publishItem(token);
    const after = summarizeStatus(await fetchStatus(token));
    console.log(JSON.stringify({ uploaded, published, status: after }, null, 2));
  } else {
    console.error("usage: node scripts/cws.mjs status | upload [zip] | publish | cancel | submit [zip] [--cancel-pending]");
    process.exit(2);
  }
} catch (error) {
  console.error(error.message);
  process.exit(error.status === 404 ? 6 : 1);
}
