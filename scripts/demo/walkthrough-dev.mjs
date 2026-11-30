// Runs the app for the full walkthrough (docs/full-walkthrough.html) on http://localhost:3400 against the
// empty 'walkthrough' Neon branch, in staging mode: every SMS and email lands in Staff → Staging outbox.
//
//   node scripts/demo/walkthrough-dev.mjs
//
// Reads .env.walkthrough.local (git-ignored): WALK_DIRECT_URL (owner, migrations) and DATABASE_URL (app_runtime).
// Adds WALK_SETUP_TOKEN there the first time (type it on /setup to create the first Admin).
// Stop the normal dev server first: both use the .next folder.
import { randomBytes } from "node:crypto";
import { appendFileSync, readFileSync } from "node:fs";
import { spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

// Works from any folder: everything below is relative to the project.
process.chdir(path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", ".."));
const FILE = ".env.walkthrough.local";
const read = () =>
  Object.fromEntries(
    readFileSync(FILE, "utf8").replace(/^﻿/, "").split(/\r?\n/).filter((l) => /^[A-Z_]+=/.test(l))
      .map((l) => { const i = l.indexOf("="); return [l.slice(0, i), l.slice(i + 1).replace(/^"|"$/g, "")]; }),
  );
let env = read();
if (!env.DATABASE_URL) throw new Error(`${FILE} has no DATABASE_URL: run scripts/set-runtime-password.mjs ${FILE} DATABASE_URL WALK_DIRECT_URL`);
if (!env.WALK_SETUP_TOKEN) {
  appendFileSync(FILE, `# Type this on http://localhost:3400/setup to create the first Admin.\nWALK_SETUP_TOKEN=${randomBytes(18).toString("base64url")}\n`);
  env = read();
}

const PORT = "3400";
const child = spawn(process.platform === "win32" ? "npx.cmd" : "npx", ["next", "dev", "-p", PORT], {
  stdio: "inherit",
  shell: process.platform === "win32",
  env: {
    ...process.env,
    // Set here, so they win over .env.local and .env.development.local.
    DATABASE_URL: env.DATABASE_URL,
    DIRECT_URL: env.WALK_DIRECT_URL,
    BETTER_AUTH_URL: `http://localhost:${PORT}`,
    SETUP_TOKEN: env.WALK_SETUP_TOKEN,
    APP_STAGE: "staging",
    SMS_PROVIDER: "log",
    SMS_TEST_RECIPIENTS: "",
    EVIDENCE_STORE: "local",
    EVIDENCE_LOCAL_DIR: ".evidence-store-walkthrough",
    // Lets step 9.5 send a delivery report to /api/v1/sms/delivery/log (local only, not a real secret).
    SMS_WEBHOOK_SECRET: "walkthrough-delivery-test",
  },
});
child.on("exit", (code) => process.exit(code ?? 0));
