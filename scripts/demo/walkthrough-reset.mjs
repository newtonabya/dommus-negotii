// Empties the 'walkthrough' Neon branch and runs every migration, so the full walkthrough
// (docs/full-walkthrough.html) starts from nothing again. Also deletes its uploaded files.
//   node scripts/demo/walkthrough-reset.mjs
// Refuses unless .env.walkthrough.local points at a different database host than staging and test.
import { execSync } from "node:child_process";
import { readFileSync, rmSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";

process.chdir(path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", ".."));
const read = (f) => Object.fromEntries(readFileSync(f, "utf8").replace(/^﻿/, "").split(/\r?\n/).filter((l) => /^[A-Z_]+=/.test(l)).map((l) => { const i = l.indexOf("="); return [l.slice(0, i), l.slice(i + 1).replace(/^"|"$/g, "")]; }));
const walk = read(".env.walkthrough.local").WALK_DIRECT_URL;
const local = read(".env.local");
const host = (u) => new URL(u).hostname.replace("-pooler", "");
const others = [local.DIRECT_URL, local.TEST_DIRECT_URL, local.DATABASE_URL, local.TEST_DATABASE_URL].filter(Boolean).map(host);
if (!walk || others.includes(host(walk))) throw new Error("Refused: WALK_DIRECT_URL is missing or is the staging/test database.");

async function wipe() {
  const c = new pg.Client({ connectionString: walk });
  for (let i = 0; ; i++) { try { await c.connect(); break; } catch (e) { if (i === 4) throw e; await new Promise((r) => setTimeout(r, 4000)); } }
  await c.query(`DROP SCHEMA IF EXISTS "shell", "credit", "ledger", "evidence" CASCADE`);
  await c.query(`DROP TABLE IF EXISTS public."_prisma_migrations"`);
  await c.end();
}

for (let attempt = 1; ; attempt++) {
  await wipe();
  try {
    execSync("npx prisma migrate deploy", { stdio: "pipe", env: { ...process.env, DIRECT_URL: walk } });
    console.log(`Emptied and migrated (attempt ${attempt}).`);
    break;
  } catch (e) {
    console.log(`Migration attempt ${attempt} failed (${String(e.stderr ?? e.message).match(/P\d{4}/)?.[0] ?? "error"}); emptying and trying again.`);
    if (attempt === 4) throw e;
  }
}
rmSync(".evidence-store-walkthrough", { recursive: true, force: true });
console.log("Uploaded files deleted. Start the app with: node scripts/demo/walkthrough-dev.mjs");
