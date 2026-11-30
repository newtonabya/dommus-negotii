# Full walkthrough

`docs/full-walkthrough.html`: the portal set up from an empty database and then used in every way, step by step, with a checklist of every action in the app.

| What | Where |
|---|---|
| The steps (data) | `scripts/demo/full-walkthrough-steps.mjs` |
| The page | `node scripts/demo/make-full-walkthrough.mjs` → `docs/full-walkthrough.html` |
| Every action, page, API route and permission, read from the code | `npx --yes tsx@4.23.15 scripts/demo/export-actions.mts > docs/walkthrough/actions.json` |
| Rehearsal of the figures (walkthrough branch only, starts empty) | `npx --yes tsx@4.23.15 scripts/demo/rehearse-full.mts` |
| Files the steps upload | `docs/walkthrough/files` (W…), plus `docs/launch-files` and `docs/demo-files` |

## The environment

- An empty Neon branch, `walkthrough`, in the staging project (`rough-voice-82311957`). Its URLs are in the git-ignored `.env.walkthrough.local`: `WALK_DIRECT_URL` (owner, migrations), `DATABASE_URL` (app_runtime) and `WALK_SETUP_TOKEN` (for `/setup`).
- Run the app: `node scripts/demo/walkthrough-dev.mjs` → http://localhost:3400, staging mode (every message in Staff → Staging outbox), uploads in `.evidence-store-walkthrough/`. Stop the normal dev server first.
- Hosted (set up 30 November 2026): Vercel project `dommus-negotii-walkthrough` (team ABYA, Hobby), https://dommus-negotii-walkthrough.vercel.app. Its production branch is the git branch `walkthrough`: bring it up to date with `git push origin main:walkthrough` (migrations first, as for staging: `walkthrough-reset.mjs` runs them all). Settings (Production, all sensitive): `DATABASE_URL` (walkthrough app_runtime, pooled), its own `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`, `SETUP_TOKEN` (= `WALK_SETUP_TOKEN`), `APP_STAGE=staging`, `SMS_PROVIDER=log`, `SMS_WEBHOOK_SECRET` (= `WALK_SMS_WEBHOOK_SECRET`), `EVIDENCE_STORE=s3` and staging's `EVIDENCE_S3_*` (same bucket; its CORS allows this address too). No `CRON_SECRET`, so scheduled jobs don't run (Admin → Jobs → Run now still works). Run it hosted or locally, not both at once: they share the database.
- Start again from nothing: `node scripts/demo/walkthrough-reset.mjs` (empties the branch, reruns every migration, deletes the uploads; refuses if the URL is staging's or test's).
- Make the branch from scratch (if it was deleted): `npx --yes neonctl@2.47.0 branches create --project-id rough-voice-82311957 --name walkthrough --parent main`, save its owner connection string as `WALK_DIRECT_URL` in `.env.walkthrough.local`, run `node scripts/demo/walkthrough-reset.mjs`, then `node scripts/set-runtime-password.mjs .env.walkthrough.local DATABASE_URL WALK_DIRECT_URL`.
- Finished: delete the `walkthrough` branch in the Neon console and `.env.walkthrough.local`.

## Adding a phase

1. Add its steps to `PHASES` in `full-walkthrough-steps.mjs`, each with `covers` (ids from `actions.json`) and, for permissions used only through a report or a download, `perms`; remove it from `TO_COME`.
2. Rehearse any figures in `rehearse-full.mts` on an emptied branch (it runs every phase from nothing, about 10 minutes; what members do with SMS codes and ID uploads is stood in for directly, see "Stand-ins" in the script); mark those steps `checked: "rehearsed"`, the rest `"screen"`.
3. `node scripts/demo/make-full-walkthrough.mjs` (it refuses a `covers` id the app doesn't have), then empty the branch again.
