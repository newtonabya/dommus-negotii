// Writes docs/full-walkthrough.html from scripts/demo/full-walkthrough-steps.mjs and the app's own action
// inventory (docs/walkthrough/actions.json, made by scripts/demo/export-actions.mts). Run from the project folder:
//   npx --yes tsx@4.23.15 scripts/demo/export-actions.mts > docs/walkthrough/actions.json
//   node scripts/demo/make-full-walkthrough.mjs
import { readFileSync, writeFileSync } from "node:fs";
import { PHASES, TO_COME } from "./full-walkthrough-steps.mjs";

const inv = JSON.parse(readFileSync("docs/walkthrough/actions.json", "utf8").replace(/^﻿/, ""));
const e = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const ROLE_NAMES = { YOU: "You (setup)", ADMIN: "Admin", SECRETARY: "Secretary", LOAN_OFFICER: "Loan Officer", CASHIER: "Cashier", TREASURER: "Treasurer", FINANCE_MANAGER: "Finance Manager", MANAGEMENT: "Management", AUDITOR: "Auditor", GMD: "GMD", MEMBER: "Members" };

// Which step covers what.
const coveredBy = new Map();
const steps = PHASES.flatMap((p) => p.steps);
for (const s of steps) for (const c of s.covers ?? []) { if (!coveredBy.has(c)) coveredBy.set(c, []); coveredBy.get(c).push(s.id); }
const known = new Set([...inv.actions.map((a) => a.id), ...inv.pages.map((p) => p.route), ...inv.apiRoutes.map((r) => r.route)]);
const unknown = [...coveredBy.keys()].filter((k) => !known.has(k));
if (unknown.length) { console.error("Steps name things the app doesn't have:\n- " + unknown.join("\n- ")); process.exit(1); }

const link = (ids) => ids.map((id) => `<a href="#s-${e(id)}">${e(id)}</a>`).join(", ");
const row = (label, detail, key) => {
  const by = coveredBy.get(key);
  return `<tr class="${by ? "yes" : "no"}"><td><code>${e(label)}</code></td><td>${e(detail)}</td><td>${by ? link(by) : "<span class=\"gap\">not covered yet</span>"}</td></tr>`;
};
const actionRows = inv.actions.map((a) => row(a.id, a.permissions.length ? a.permissions.join(", ") : "no login needed", a.id)).join("");
const pageRows = inv.pages.map((p) => row(p.route, p.permissions.length ? p.permissions.join(", ") : p.area, p.route)).join("");
const apiRows = inv.apiRoutes.map((r) => row(r.route, r.methods.join(", ") || "(auth handler)", r.route)).join("");
const count = (list, key) => list.filter((x) => coveredBy.has(key(x))).length;
const cov = {
  actions: [count(inv.actions, (a) => a.id), inv.actions.length],
  pages: [count(inv.pages, (p) => p.route), inv.pages.length],
  api: [count(inv.apiRoutes, (r) => r.route), inv.apiRoutes.length],
};
const permsCovered = new Set(inv.actions.filter((a) => coveredBy.has(a.id)).flatMap((a) => a.permissions));
inv.pages.filter((p) => coveredBy.has(p.route)).forEach((p) => p.permissions.forEach((x) => permsCovered.add(x)));
// Permissions a step uses through a report or a download (API routes carry none in the inventory).
for (const p of PHASES) for (const s of p.steps) for (const x of s.perms ?? []) { if (!inv.permissions.some((q) => q.action === x)) { console.error(`Unknown permission in ${s.id}: ${x}`); process.exit(1); } permsCovered.add(x); }
const permRows = inv.permissions.map((p) => `<tr class="${permsCovered.has(p.action) ? "yes" : "no"}"><td><code>${e(p.action)}</code></td><td>${e(p.roles.join(", "))}</td><td>${permsCovered.has(p.action) ? "used" : "<span class=\"gap\">not used yet</span>"}</td></tr>`).join("");

const stepHtml = (s) => `<li class="step" id="s-${e(s.id)}" data-roles="${e(s.roles.join(" "))}">
  <input type="checkbox" class="tick" data-id="${e(s.id)}" aria-label="Done: step ${e(s.id)}">
  <div class="body">
    <div class="top"><span class="num">${e(s.id)}</span><span class="who">${e(s.who)}</span>${s.permanent ? '<span class="tag perm">permanent</span>' : ""}<span class="tag ${s.checked === "rehearsed" ? "ok" : "scr"}">${s.checked === "rehearsed" ? "figures rehearsed" : "click through"}</span></div>
    <p class="where">${e(s.where)}</p>
    ${s.do?.length ? `<ol>${s.do.map((d) => `<li>${e(d)}</li>`).join("")}</ol>` : ""}
    <p class="fact exp"><span>Expect</span>${e(s.expect)}</p>
    ${s.try ? `<p class="fact try"><span>Try to break it</span>${e(s.try)}</p>` : ""}
    ${s.why ? `<p class="fact why"><span>Why</span>${e(s.why)}</p>` : ""}
    ${s.covers?.length ? `<p class="covers">Covers: ${s.covers.map((c) => `<code>${e(c)}</code>`).join(" ")}</p>` : ""}
  </div>
</li>`;
const phaseHtml = PHASES.map((p, i) => `<section class="phase" id="${e(p.id)}"><h2><span class="pn">Phase ${i + 1}</span> ${e(p.title)}</h2><p class="intro">${e(p.intro)}</p><ol class="steps">${p.steps.map(stepHtml).join("")}</ol></section>`).join("");
const toCome = TO_COME.map(([id, t], i) => `<li id="${e(id)}"><b>Phase ${PHASES.length + i + 1}: ${e(t)}</b>, being written.</li>`).join("");
const roleOptions = Object.entries(ROLE_NAMES).map(([k, v]) => `<option value="${k}">${e(v)}</option>`).join("");

const page = `<title>Dommus Full Walkthrough</title>
<style>
:root { --bg:#f6f7fb; --surface:#fff; --ink:#231f20; --muted:#5b5f6e; --line:#dfe2ec; --accent:#3d54a4; --accent-soft:#e8ecf8; --ok:#00753a; --ok-soft:#e3f3ea; --bad:#b8141b; --bad-soft:#fbe9ea; --warn:#8a5a00; --warn-soft:#fdf2dc; --mono:"JetBrains Mono",ui-monospace,Consolas,monospace; }
@media (prefers-color-scheme: dark) { :root:not([data-theme="light"]) { --bg:#12141b; --surface:#1b1e28; --ink:#eceef5; --muted:#a2a7b8; --line:#2e3242; --accent:#8fa2ea; --accent-soft:#232a45; --ok:#5cc98d; --ok-soft:#173326; --bad:#f08a8f; --bad-soft:#3a1c1f; --warn:#e7b85a; --warn-soft:#352a12; color-scheme:dark } }
:root[data-theme="dark"] { --bg:#12141b; --surface:#1b1e28; --ink:#eceef5; --muted:#a2a7b8; --line:#2e3242; --accent:#8fa2ea; --accent-soft:#232a45; --ok:#5cc98d; --ok-soft:#173326; --bad:#f08a8f; --bad-soft:#3a1c1f; --warn:#e7b85a; --warn-soft:#352a12; color-scheme:dark }
body { margin:0; background:var(--bg); color:var(--ink); font:15px/1.55 "Segoe UI",system-ui,sans-serif; }
.wrap { max-width:960px; margin:0 auto; padding:24px max(16px,env(safe-area-inset-left)) 64px; display:flex; flex-direction:column; gap:28px; }
h1 { font-size:clamp(24px,4vw,32px); margin:0; } h2 { font-size:20px; margin:0; } p { margin:0; }
code { font-family:var(--mono); font-size:.85em; background:var(--accent-soft); padding:1px 5px; border-radius:4px; overflow-wrap:anywhere; }
a { color:var(--accent); }
.bar { position:sticky; top:0; z-index:5; background:var(--surface); border-bottom:1px solid var(--line); }
.bar-in { max-width:960px; margin:0 auto; padding:10px 16px; display:flex; gap:12px; align-items:center; flex-wrap:wrap; }
.meter { flex:1 1 160px; height:8px; background:var(--line); border-radius:99px; overflow:hidden; } .meter i { display:block; height:100%; width:0; background:var(--accent); }
.count { font:600 13px var(--mono); } select, button { font:inherit; font-size:13px; padding:4px 8px; border-radius:6px; border:1px solid var(--line); background:var(--bg); color:var(--ink); }
.next { flex-basis:100%; font-size:13px; color:var(--muted); }
.panel { background:var(--surface); border:1px solid var(--line); border-radius:10px; padding:14px 16px; display:flex; flex-direction:column; gap:8px; }
.panel ul, .panel ol { margin:0; padding-left:20px; display:grid; gap:4px; }
.phase { display:flex; flex-direction:column; gap:10px; } .pn { color:var(--accent); font-size:13px; text-transform:uppercase; letter-spacing:.06em; margin-right:6px; }
.intro { color:var(--muted); }
.steps { list-style:none; margin:0; padding:0; display:flex; flex-direction:column; gap:10px; }
.step { display:grid; grid-template-columns:26px 1fr; gap:10px; background:var(--surface); border:1px solid var(--line); border-radius:10px; padding:12px 14px; }
.step.hide { display:none; } .step.done { opacity:.6; } .tick { width:18px; height:18px; margin-top:3px; accent-color:var(--accent); }
.body { min-width:0; display:flex; flex-direction:column; gap:6px; } .top { display:flex; gap:8px; align-items:baseline; flex-wrap:wrap; }
.num { font:700 13px var(--mono); color:var(--accent); } .who { font-weight:700; }
.tag { font-size:11px; padding:1px 8px; border-radius:99px; } .tag.ok { background:var(--ok-soft); color:var(--ok); } .tag.scr { background:var(--accent-soft); color:var(--accent); } .tag.perm { background:var(--bad-soft); color:var(--bad); }
.where { color:var(--muted); font-size:13px; } .body ol { margin:0; padding-left:20px; display:grid; gap:3px; font-size:14px; }
.fact { border-radius:8px; padding:6px 10px; font-size:13.5px; } .fact span { display:block; font-size:11px; font-weight:700; text-transform:uppercase; letter-spacing:.06em; }
.exp { background:var(--ok-soft); } .try { background:var(--bad-soft); } .why { background:var(--warn-soft); }
.covers { font-size:12px; color:var(--muted); }
.scroll { overflow-x:auto; border:1px solid var(--line); border-radius:10px; background:var(--surface); }
table { border-collapse:collapse; width:100%; font-size:13px; } th, td { text-align:left; padding:5px 8px; border-bottom:1px solid var(--line); vertical-align:top; }
tr.no td:first-child code { background:var(--bad-soft); } .gap { color:var(--bad); font-weight:600; }
.sum { display:flex; gap:10px; flex-wrap:wrap; } .sum div { background:var(--surface); border:1px solid var(--line); border-radius:8px; padding:8px 12px; font:600 14px var(--mono); }
details summary { cursor:pointer; font-weight:700; }
</style>
<div class="bar"><div class="bar-in">
  <span class="count" id="count">0 / 0</span><div class="meter"><i id="meter"></i></div>
  <label>Show <select id="role"><option value="">every role</option>${roleOptions}</select></label>
  <button type="button" id="clear">Clear ticks</button>
  <div class="next" id="next"></div>
</div></div>
<main class="wrap">
  <div><h1>Full walkthrough: from an empty system to every action</h1>
  <p class="intro">Set the portal up from nothing, then use every part of it. Each step says who, where, what to enter and what you should see. Tick a step when it matches; ticks stay in this browser. Steps marked <b>figures rehearsed</b> were run through the app's own functions on an empty database first; <b>click through</b> steps need a person (passwords, the authenticator app, SMS codes) and were written from the screens. Phases 1 to ${PHASES.length} are ready; the rest are being written.</p></div>

  <section class="panel" id="env"><h2>The environment</h2>
    <ul>
      <li><b>Where:</b> hosted at <b><a href="https://dommus-negotii-walkthrough.vercel.app">https://dommus-negotii-walkthrough.vercel.app</a></b> (Vercel project <code>dommus-negotii-walkthrough</code>, deploys the git branch <code>walkthrough</code>), so testers need only a browser. Or on this computer: <code>node scripts/demo/walkthrough-dev.mjs</code> in the <code>dommus-negotii</code> folder → <b>http://localhost:3400</b> (stop the normal dev server first). Both use the same empty Neon branch, <code>walkthrough</code>, in the staging project: never staging's demo data, never the live site. Use one or the other, not both. Below, <code>&lt;site&gt;</code> means whichever you use.</li>
      <li>It runs in staging mode: no real SMS or email. Every message (invitation links, codes, staff password links) is in <b>Administration → Staging outbox</b> once the Admin exists; before that, in the terminal (local) or the Vercel project's Logs (hosted).</li>
      <li>The first Admin's setup token is <code>WALK_SETUP_TOKEN</code> in <code>.env.walkthrough.local</code> (git-ignored).</li>
      <li>Files: <code>docs/launch-files</code> (L…, documents/D…, ID-…), <code>docs/demo-files</code> (6-, 7-) and <code>docs/walkthrough/files</code> (W…) in the repository. A tester on another computer needs a copy of those three folders.</li>
      <li><b>Start again</b> from nothing: empty the branch and rerun every migration (ask Claude, or follow <code>docs/walkthrough/README.md</code>). Locally uploaded files in <code>.evidence-store-walkthrough</code> go too; hosted uploads stay in the evidence bucket, which never deletes (a re-upload of the same file is simply recognised).</li>
      <li><b>When you're finished</b>: delete the <code>walkthrough</code> branch in the Neon console (staging project → Branches), the Vercel project <code>dommus-negotii-walkthrough</code>, its address in the evidence bucket's allowed origins, the git branch <code>walkthrough</code>, and <code>.env.walkthrough.local</code>.</li>
    </ul>
  </section>

  ${phaseHtml}
  ${toCome ? `<section class="panel"><h2>Still to come</h2><ul>${toCome}</ul></section>` : ""}

  <section class="panel" id="coverage"><h2>Every action in the app</h2>
    <p class="intro">Read from the code itself (<code>scripts/demo/export-actions.mts</code>). Each row links to the step that tests it; red rows have no step yet.</p>
    <div class="sum"><div>Actions ${cov.actions[0]} / ${cov.actions[1]}</div><div>Pages ${cov.pages[0]} / ${cov.pages[1]}</div><div>API ${cov.api[0]} / ${cov.api[1]}</div><div>Permissions ${permsCovered.size} / ${inv.permissions.length}</div></div>
    <details open><summary>Actions (buttons and forms)</summary><div class="scroll"><table><thead><tr><th>Action</th><th>Permission</th><th>Step</th></tr></thead><tbody>${actionRows}</tbody></table></div></details>
    <details><summary>Pages</summary><div class="scroll"><table><thead><tr><th>Page</th><th>Who may open it</th><th>Step</th></tr></thead><tbody>${pageRows}</tbody></table></div></details>
    <details><summary>API routes</summary><div class="scroll"><table><thead><tr><th>Route</th><th>Methods</th><th>Step</th></tr></thead><tbody>${apiRows}</tbody></table></div></details>
    <details><summary>Permissions</summary><div class="scroll"><table><thead><tr><th>Permission</th><th>Roles</th><th>Used</th></tr></thead><tbody>${permRows}</tbody></table></div></details>
  </section>
</main>
<script>
const KEY = "dommus-full-walkthrough-v1";
let ticks = {}; try { ticks = JSON.parse(localStorage.getItem(KEY) || "{}") || {}; } catch (e) {}
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(ticks)); } catch (e) {} };
const steps = [...document.querySelectorAll(".step")];
const role = document.getElementById("role");
try { role.value = localStorage.getItem(KEY + "-role") || ""; } catch (e) {}
function render() {
  const r = role.value; let shown = 0, done = 0, next = null;
  for (const s of steps) {
    const on = !r || s.dataset.roles.split(" ").includes(r);
    s.classList.toggle("hide", !on);
    const t = !!ticks[s.id.slice(2)]; s.classList.toggle("done", t); s.querySelector(".tick").checked = t;
    if (on) { shown++; if (t) done++; else if (!next) next = s; }
  }
  document.getElementById("count").textContent = done + " / " + shown;
  document.getElementById("meter").style.width = (shown ? (100 * done) / shown : 0) + "%";
  document.getElementById("next").innerHTML = next ? 'Next: <a href="#' + next.id + '">' + next.querySelector(".num").textContent + " " + next.querySelector(".who").textContent + "</a>" : "<b>Every shown step is done.</b>";
}
document.addEventListener("change", (ev) => {
  if (ev.target.classList.contains("tick")) { const id = ev.target.dataset.id; if (ev.target.checked) ticks[id] = true; else delete ticks[id]; save(); render(); }
  if (ev.target === role) { try { localStorage.setItem(KEY + "-role", role.value); } catch (e) {} render(); }
});
document.getElementById("clear").onclick = () => { if (confirm("Clear every tick?")) { ticks = {}; save(); render(); } };
render();
</script>
`;
writeFileSync("docs/full-walkthrough.html", page);
console.log(`ok: ${steps.length} steps; actions ${cov.actions.join("/")}, pages ${cov.pages.join("/")}, api ${cov.api.join("/")}, permissions ${permsCovered.size}/${inv.permissions.length}`);
