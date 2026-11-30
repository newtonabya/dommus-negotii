/**
 * WALKTHROUGH BRANCH ONLY. Rehearses the full walkthrough (docs/full-walkthrough.html) through the same
 * functions the screens call, on the empty 'walkthrough' Neon branch, and checks the figures the page quotes.
 * Steps a person must do on screen (passwords, authenticator, SMS codes) aren't here; the page marks them.
 * Afterwards empty the branch again (see the page's "Start again" section) so a tester starts from nothing.
 * Run: npx --yes tsx@4.23.15 scripts/demo/rehearse-full.mts
 */
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { config } from "dotenv";

// Secrets (BETTER_AUTH_SECRET …) from .env.local; the database is set from .env.walkthrough.local below.
config({ path: ".env.local", quiet: true });
const env = Object.fromEntries(
  readFileSync(".env.walkthrough.local", "utf8").replace(/^﻿/, "").split(/\r?\n/).filter((l) => /^[A-Z_]+=/.test(l))
    .map((l) => { const i = l.indexOf("="); return [l.slice(0, i), l.slice(i + 1).replace(/^"|"$/g, "")]; }),
);
const host = (u: string) => new URL(u).hostname.replace("-pooler", "");
if (!env.DATABASE_URL || !env.WALK_DIRECT_URL || host(env.DATABASE_URL) !== host(env.WALK_DIRECT_URL)) throw new Error("Not pointing at the walkthrough branch; stopping.");
process.env.DATABASE_URL = env.DATABASE_URL;
process.env.EVIDENCE_STORE = "local";
process.env.EVIDENCE_LOCAL_DIR = ".evidence-store-walkthrough";
process.env.APP_STAGE = "staging";
process.env.SMS_PROVIDER = "log";

const { createClient } = await import("@/lib/db");
const { todayInLagos } = await import("@/lib/dates");
const { getEvidenceStore } = await import("@/evidence/store");
const { approveChange, getDateSetting, getRateSetting, proposeChange, rejectChange, withdrawChange } = await import("@/shell/settings/settings");
const { createSource, setSourceActive } = await import("@/modules/credit/members/sources");
const { createBankAccount, setBankAccountActive } = await import("@/modules/credit/banking/bank-accounts");
const { commitOpeningBalance, rejectOpeningBalance, uploadOpeningBalance } = await import("@/modules/credit/banking/statements");
const { commitMemberImport, previewMemberImport } = await import("@/modules/credit/members/member-import");
const { commitLegacyImport, previewLegacyImport, loadLegacyBatch } = await import("@/modules/credit/loans/legacy-import");
const { loanLiveState } = await import("@/modules/credit/loans/repayments");
const { REPORTS } = await import("@/modules/credit/reports/staff-reports");

const db = createClient(env.DATABASE_URL);
const store = getEvidenceStore();
const today = todayInLagos();
const read = (path: string) => ({ filename: path.split("/").pop() as string, bytes: new Uint8Array(readFileSync(path)) });
const pdf = (name: string) => ({ filename: name, bytes: new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, ...randomBytes(64)]) });
const who = (role: string) => ({ id: `rehearsal-${role}`, ipAddress: "127.0.0.1" });
const admin = who("admin"), fm = who("fm"), mgmt = who("mgmt");
const problems: string[] = [];
const results: Record<string, string> = {};

let n = 0;
async function step<T>(title: string, run: () => Promise<T>): Promise<T> {
  n++;
  try {
    const out = await run();
    console.log(`✓ ${n}. ${title}`);
    return out;
  } catch (error) {
    console.log(`✗ ${n}. ${title}\n   ${(error as Error).message}`);
    throw error;
  }
}
function expectEq(what: string, got: unknown, want: unknown) {
  results[what] = String(got);
  if (String(got) === String(want)) console.log(`     = ${what}: ${String(got)}`);
  else { console.log(`     ≠ ${what}: got ${String(got)}, expected ${String(want)}`); problems.push(`${what}: got ${String(got)}, expected ${String(want)}`); }
}
async function refused(what: string, run: () => Promise<unknown>) {
  try { await run(); console.log(`     ! NOT refused: ${what}`); problems.push(`Not refused: ${what}`); }
  catch (error) { console.log(`     ⊘ refused (${what}): ${(error as Error).message.slice(0, 120)}`); }
}

if ((await db.member.count()) > 0 || (await db.remittanceSource.count()) > 0) throw new Error("The walkthrough branch isn't empty: empty it first.");

// ── Phase 1: set up the app ──
await step("1 · Sources: LAUNCH-PAYROLL, and TEMP-SOURCE switched off", async () => {
  await createSource(db, admin, { code: "LAUNCH-PAYROLL", name: "Launch University payroll" });
  const temp = await createSource(db, admin, { code: "TEMP-SOURCE", name: "Temporary source" });
  await refused("the same code twice", () => createSource(db, admin, { code: "LAUNCH-PAYROLL", name: "Again" }));
  await setSourceActive(db, admin, temp.id, false);
});
const union = await step("1 · Bank accounts: Union Bank (launch), and Spare Bank switched off", async () => {
  const a = await createBankAccount(db, admin, { bankName: "Union Bank (launch)", branch: "", accountName: "MOAUM Credit Super Store", accountNumber: "3099100001" });
  const spare = await createBankAccount(db, admin, { bankName: "Spare Bank", branch: "", accountName: "MOAUM Credit Super Store", accountNumber: "3099100002" });
  await setBankAccountActive(db, admin, spare.id, false);
  return a;
});
await step("1 · Go-live date 2026-10-01 proposed by Admin, approved by Management", async () => {
  const req = await proposeChange(db, admin, { key: "go_live_date", value: "2026-10-01", effectiveFrom: today, reason: "Launch: the portal goes live on 1 October 2026" });
  await refused("Admin approves own proposal", () => approveChange(db, admin, req.id));
  await approveChange(db, mgmt, req.id);
  expectEq("go_live_date", await getDateSetting(db, "go_live_date", today), "2026-10-01");
});
await step("1 · Interest rate: a proposal withdrawn, another rejected; the rate stays 7.5%", async () => {
  const later = new Date(Date.now() + 40 * 86_400_000).toISOString().slice(0, 10);
  const a = await proposeChange(db, admin, { key: "interest_rate_bps", value: "8", effectiveFrom: later, reason: "Walkthrough: a proposal to withdraw" });
  await withdrawChange(db, admin, a.id);
  const b = await proposeChange(db, admin, { key: "interest_rate_bps", value: "8", effectiveFrom: later, reason: "Walkthrough: a proposal to reject" });
  await rejectChange(db, mgmt, b.id, "Walkthrough check only");
  expectEq("interest rate (bps) at go-live", await getRateSetting(db, "interest_rate_bps", "2026-10-01"), 750);
});

// ── Phase 2: members (the parts with figures; registrations need SMS codes on screen) ──
await step("2 · Admin imports L1 members", async () => {
  const preview = await previewMemberImport(db, store, admin, "L1-members.csv", read("docs/launch-files/L1-members.csv").bytes);
  expectEq("valid member rows", preview.validCount, 5);
  await commitMemberImport(db, admin, preview.batchId);
  const m = await db.member.findMany({ orderBy: { memberNo: "asc" }, select: { memberNo: true, fullName: true, payrollStaffNo: true } });
  expectEq("L1 member numbers", m.map((x) => `${x.memberNo} ${x.fullName} ${x.payrollStaffNo}`).join("; "),
    "MOAUM/0001 Dauda Musa LP1004; MOAUM/0002 Kelechi Obi LP1005; MOAUM/0003 Funmi Adeyemi LP1006; MOAUM/0004 Gabriel Ikpa LP1007; MOAUM/0005 Hauwa Bello LP1008");
});

// ── Phase 3: opening position ──
await step("3 · Opening balance: wrong document rejected, then ₦2,000,000 committed", async () => {
  const first = await uploadOpeningBalance(db, store, admin, { bankAccountId: union.id, asOf: "2026-10-01", amount: "2,000,000.00" }, pdf("wrong-document.pdf"));
  await refused("Admin commits own opening balance", () => commitOpeningBalance(db, admin, first.id));
  await rejectOpeningBalance(db, fm, first.id, "Wrong document attached");
  await refused("a balance date other than the go-live date", () => uploadOpeningBalance(db, store, admin, { bankAccountId: union.id, asOf: "2026-09-30", amount: "2,000,000.00" }, pdf("x.pdf")));
  const second = await uploadOpeningBalance(db, store, admin, { bankAccountId: union.id, asOf: "2026-10-01", amount: "2,000,000.00" }, pdf("bank-confirmation.pdf"));
  await commitOpeningBalance(db, fm, second.id);
});
await step("3 · Legacy loans L2: wrong date refused at bring-in, then brought in", async () => {
  await refused("legacy file with the wrong go-live date", async () => {
    const wrong = await previewLegacyImport(db, store, admin, { goLiveDate: "2026-09-01", controlTotal: "480000", rowCount: "3", remittanceSource: "LAUNCH-PAYROLL" }, { ...read("docs/launch-files/L2-legacy-loans.csv"), filename: "L2-wrong-date.csv" });
    await commitLegacyImport(db, fm, wrong.batchId);
  });
  const preview = await previewLegacyImport(db, store, admin, { goLiveDate: "2026-10-01", controlTotal: "480000", rowCount: "3", remittanceSource: "LAUNCH-PAYROLL" }, read("docs/launch-files/L2-legacy-loans.csv"));
  expectEq("L2 preview ok", preview.ok, true);
  await refused("Admin brings in own batch", () => commitLegacyImport(db, admin, preview.batchId));
  await commitLegacyImport(db, fm, preview.batchId);
});
await step("3 · Legacy loan behind at go-live (W2): dry run, then brought in", async () => {
  const preview = await previewLegacyImport(db, store, admin, { goLiveDate: "2026-10-01", controlTotal: "100000", rowCount: "1", remittanceSource: "LAUNCH-PAYROLL" }, read("docs/walkthrough/files/W2-legacy-behind.csv"));
  expectEq("W2 preview ok", preview.ok, true);
  const plan = (await loadLegacyBatch(db, preview.batchId))!.rows[0]!.plan!;
  expectEq("W2 arrears (kobo)", `${plan.arrearsPrincipal}+${plan.arrearsInterest}`, "2000000+300000");
  expectEq("W2 first regular instalment (kobo) and date", `${plan.firstInstallment} ${plan.firstDueDate}`, "2600000 2026-11-01");
  await commitLegacyImport(db, fm, preview.batchId);
});
for (const [pin, first] of [["LP1001", "6125000"], ["LP1002", "7800000"], ["LP1003", "5175000"]] as const) {
  const m = await db.member.findFirstOrThrow({ where: { payrollStaffNo: pin } });
  const loan = await db.loan.findFirstOrThrow({ where: { memberId: m.id, status: "ACTIVE" } });
  const s = loan.bindingSchedule as { installments: Array<{ amount: string; dueDate: string }> };
  expectEq(`${m.fullName} (${m.memberNo}) first instalment`, `${s.installments[0]?.amount} ${s.installments[0]?.dueDate}`, `${first} 2026-11-01`);
}
await step("3 · Ifeoma Ade's loan today: arrears overdue", async () => {
  const m = await db.member.findFirstOrThrow({ where: { payrollStaffNo: "LP1010" } });
  const loan = await db.loan.findFirstOrThrow({ where: { memberId: m.id } });
  const live = await loanLiveState(db, loan, today);
  results["Ifeoma member no"] = m.memberNo;
  results["Ifeoma today"] = `principal arrears ${live!.state.principalArrears}, interest arrears ${live!.state.interestArrears}, next ${live!.next?.amount} (overdue ${live!.next?.overdue}) due ${live!.next?.dueDate}`;
  console.log(`     · today (${today}): principal arrears ${live!.state.principalArrears}, interest arrears ${live!.state.interestArrears}, next ${live!.next?.amount} (overdue ${live!.next?.overdue}) due ${live!.next?.dueDate}`);
});
await step("3 · Report: Legacy loans and opening balances", async () => {
  const report = await REPORTS.find((r) => r.key === "legacy-opening")!.build(db, { from: "2026-10-01", to: today });
  const totals = report.totals ?? [];
  expectEq("report: opening balances total (kobo)", totals[5], 58_000_000n);
  expectEq("report: behind at go-live total (kobo)", totals[6], 2_300_000n);
  console.log(`     · rows: ${report.rows.length}; notes: ${report.notes?.slice(2).join(" | ")}`);
});

console.log(problems.length ? `\n${problems.length} problem(s):\n- ${problems.join("\n- ")}` : "\nEvery figure matched.");
console.log(JSON.stringify(results, null, 1));
await db.$disconnect();
