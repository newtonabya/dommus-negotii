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
const { localDate, todayInLagos } = await import("@/lib/dates");
const { getEvidenceStore } = await import("@/evidence/store");
const { approveChange, getDateSetting, getRateSetting, proposeChange, rejectChange, withdrawChange } = await import("@/shell/settings/settings");
const { createSource, setSourceActive } = await import("@/modules/credit/members/sources");
const { createBankAccount, setBankAccountActive } = await import("@/modules/credit/banking/bank-accounts");
const { commitOpeningBalance, rejectOpeningBalance, uploadOpeningBalance } = await import("@/modules/credit/banking/statements");
const { commitMemberImport, previewMemberImport } = await import("@/modules/credit/members/member-import");
const { commitLegacyImport, previewLegacyImport, loadLegacyBatch } = await import("@/modules/credit/loans/legacy-import");
const { loanLiveState } = await import("@/modules/credit/loans/repayments");
const { REPORTS } = await import("@/modules/credit/reports/staff-reports");
const { formatNaira, kobo } = await import("@/lib/money");
const { beginUpload, finishUpload } = await import("@/evidence/service");
const { saveMemberApplication, captureAssistedApplication, cancelMemberApplication } = await import("@/modules/credit/loans/applications");
const { approveLoan, recommendLoan, verifyLoan, declineLoan, rejectLoan, cancelApprovedLoan } = await import("@/modules/credit/loans/review");
const { prepareDisbursementVoucher, verifyDisbursementVoucher, returnDisbursementVoucher } = await import("@/modules/credit/loans/disbursement");
const { requestGuarantee, respondToGuarantee } = await import("@/modules/credit/loans/guarantee");
const { overpaymentCredit } = await import("@/modules/credit/loans/queries");
const { uploadSourceAdvice } = await import("@/modules/credit/remittance/source-advice");
const { commitSchedule, previewSchedule } = await import("@/modules/credit/remittance/schedules");
const { prepareCorrection, returnCorrection, verifyCorrection } = await import("@/modules/credit/remittance/corrections");
const { deductionSchedule } = await import("@/modules/credit/reports/deduction-schedule");
const { importStatement, saveMapping } = await import("@/modules/credit/banking/statements");
const { matchVoucher, recordBankLineEntry, recordLodgement, returnBankLineEntry, tagDirectPayment, verifyBankLineEntry, verifyLodgement, ageingReport } = await import("@/modules/credit/banking/matching");
const { approveRefund, cancelRefund, captureRefundRequest, prepareRefundVoucher, rejectRefund, requestRefund, returnRefundVoucher, verifyRefundVoucher } = await import("@/modules/credit/refunds/refunds");
const { prepareReclassification, returnReclassification, verifyReclassification } = await import("@/modules/credit/refunds/reclassifications");

const db = createClient(env.DATABASE_URL);
const store = getEvidenceStore();
const today = todayInLagos();
const read = (path: string) => ({ filename: path.split("/").pop() as string, bytes: new Uint8Array(readFileSync(path)) });
const pdf = (name: string) => ({ filename: name, bytes: new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, ...randomBytes(64)]) });
const who = (role: string) => ({ id: `rehearsal-${role}`, ipAddress: "127.0.0.1" });
const admin = who("admin"), fm = who("fm"), mgmt = who("mgmt"), officer = who("officer"), cashier = who("cashier"), treasurer = who("treasurer");
const naira = (k: bigint) => formatNaira(kobo(k));
const W = (name: string) => read(`docs/walkthrough/files/${name}`);
const L = (name: string) => read(`docs/launch-files/${name}`);
/** A file put through the two-step upload as `userId` (as the browser does); returns its evidence id. */
async function upload(userId: string, file: { filename: string; bytes: Uint8Array }) {
  const a = { id: userId, ipAddress: null };
  const begun = await beginUpload(db, store, a, { filename: file.filename, size: file.bytes.length });
  await (store as unknown as { putFile(key: string, bytes: Uint8Array): Promise<void> }).putFile(`staging/${begun.uploadId}`, file.bytes);
  return (await finishUpload(db, store, a, begun.uploadId)).evidenceId;
}
const jpg = (name: string) => ({ filename: name, bytes: new Uint8Array([0xff, 0xd8, 0xff, 0xe0, ...randomBytes(64), 0xff, 0xd9]) });
const tokenOf = (link: string) => link.split("/").pop() as string;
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
  expectEq("interest rate (bps) at go-live", await getRateSetting(db, "interest_rate_bps", localDate("2026-10-01")), 750);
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

// Stand-ins for what phase 2 does on screen (codes and ID uploads by the members themselves):
// Kelechi and Dauda uploaded their ID scans; Peace (MOAUM/0006, LP1009) registered and was activated; Sam (MOAUM/0007) was declined.
await step("2 · Stand-ins: Kelechi's and Dauda's ID scans; Peace registered and activated; Sam declined", async () => {
  for (const pin of ["LP1005", "LP1004"]) {
    const m = await db.member.findFirstOrThrow({ where: { payrollStaffNo: pin } });
    await db.member.update({ where: { id: m.id }, data: { idScanEvidenceId: await upload(m.userId as string, jpg(`id-${pin}.jpg`)) } });
  }
  const csv = "full_name,phone,email,address,next_of_kin_name,next_of_kin_phone,remittance_source_code,payroll_staff_no\nPeace Agada,08061230001,peace@walkthrough.test,\"8 Hospital Road, Makurdi\",Grace Agada,08061230009,LAUNCH-PAYROLL,LP1009\nSam Ochoga,08061230002,,\"2 High Level, Makurdi\",Ene Ochoga,08061230008,LAUNCH-PAYROLL,LP9999\n";
  const preview = await previewMemberImport(db, store, admin, "stand-in.csv", new TextEncoder().encode(csv));
  await commitMemberImport(db, admin, preview.batchId);
  const peace = await db.member.findFirstOrThrow({ where: { payrollStaffNo: "LP1009" } });
  await db.member.update({ where: { id: peace.id }, data: { idScanEvidenceId: await upload(peace.userId as string, jpg("id-peace.jpg")) } });
  await db.member.updateMany({ where: { payrollStaffNo: "LP9999" }, data: { status: "DECLINED" } });
  expectEq("Peace and Sam", (await db.member.findMany({ where: { payrollStaffNo: { in: ["LP1009", "LP9999"] } }, orderBy: { memberNo: "asc" } })).map((m) => m.memberNo).join(" "), "MOAUM/0006 MOAUM/0007");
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
  const report = await REPORTS.find((r) => r.key === "legacy-opening")!.build(db, { from: localDate("2026-10-01"), to: today });
  const totals = report.totals ?? [];
  expectEq("report: opening balances total (kobo)", totals[5], 58_000_000n);
  expectEq("report: behind at go-live total (kobo)", totals[6], 2_300_000n);
  console.log(`     · rows: ${report.rows.length}; notes: ${report.notes?.slice(2).join(" | ")}`);
});

// ── Phase 4: loans ──
const member = (pin: string) => db.member.findFirstOrThrow({ where: { payrollStaffNo: pin } });
const userOf = (m: { userId: string | null }) => ({ id: m.userId as string, ipAddress: "127.0.0.1" });
const byNo = (no: string) => db.loan.findFirstOrThrow({ where: { loanAccountNo: no } });
async function snap(label: string, no: string, asOf = today) {
  const loan = await byNo(no);
  const live = await loanLiveState(db, loan, asOf);
  if (!live) { results[label] = `${loan.status} (no live state)`; console.log(`     · ${label}: ${results[label]}`); return; }
  const rows = live.actual.rows.map((r) => `${r.k}·${r.dueDate} ${naira(r.amount)} paid ${naira(r.paid)} left ${naira(r.left)} ${r.status}`).join(" | ");
  results[label] = `${live.state.status}; principal left ${naira(live.state.outstandingPrincipal)}; arrears ${naira(live.state.principalArrears)}+${naira(live.state.interestArrears)}; next ${live.next ? `${naira(live.next.amount)} due ${live.next.dueDate} (overdue ${naira(live.next.overdue)})` : "none"}; credit ${naira(live.state.overpaymentCredit)}; paid ahead ${live.actual.paidAhead.map((p) => `${naira(p.amount)} ${p.date}`).join(",") || "none"} :: ${rows}`;
  console.log(`     · ${label}: ${results[label]}`);
}
const [kelechi, dauda, peace] = await Promise.all(["LP1005", "LP1004", "LP1009"].map(member));
const kelechiU = userOf(kelechi!), daudaU = userOf(dauda!);
const kelechiApp = { amount: "200,000", tenure: 6, purpose: "Shop stock for the season", guarantorIsMember: true, guarantorMoaumId: "LP1006", guarantorAddress: "17 Old Otukpo Road, Makurdi", guarantorRelationship: "Colleague", payoutBank: "First Bank", payoutAccountNo: "3011122233", payoutAccountName: "Kelechi Obi" };
const k1 = await step("4.1 · Kelechi saves a draft, then submits ₦200,000 over 6 months, guarantor Funmi (LP1006)", async () => {
  const draft = await saveMemberApplication(db, kelechiU, { ...kelechiApp, payoutAccountNo: "" }, false);
  expectEq("draft has no loan number", draft.loanAccountNo ?? "none", "none");
  const { loanId, loanAccountNo } = await saveMemberApplication(db, kelechiU, kelechiApp, true, draft.loanId);
  expectEq("Kelechi's loan number", loanAccountNo, "CSS-2026-00005");
  expectEq("draft and submission are one loan", loanId === draft.loanId, true);
  await refused("Loan Officer verifies before Funmi answers", () => verifyLoan(db, officer, loanId, "Checked"));
  return loanId;
});
await step("4.2–4.4 · Funmi accepts by link; Loan Officer verifies and recommends; Management approves", async () => {
  const req = await requestGuarantee(db, k1, null);
  expectEq("guarantor answer", await respondToGuarantee(db, tokenOf(req!.link), true, "127.0.0.1"), "accepted");
  await refused("Funmi answers twice", () => respondToGuarantee(db, tokenOf(req!.link), true, null));
  await verifyLoan(db, officer, k1, "ID and guarantor checked");
  await recommendLoan(db, officer, k1, "Within limits");
  await approveLoan(db, mgmt, k1, { amount: "200,000", tenure: "6", comment: "Approved" });
});
await step("4.5–4.6 · Cashier pays TRF-L001 on 2026-10-03; Finance Manager verifies", async () => {
  const v = { bankAccountId: union.id, valueDate: "2026-10-03", transferRef: "TRF-L001", beneficiaryName: "Kelechi Obi", beneficiaryBank: "First Bank", beneficiaryAccountNo: "3011122233" };
  await refused("a different account without a reason", async () => prepareDisbursementVoucher(db, cashier, k1, { ...v, beneficiaryAccountNo: "3011122234", evidenceId: await upload(cashier.id, pdf("x.pdf")) }));
  const voucher = await prepareDisbursementVoucher(db, cashier, k1, { ...v, evidenceId: await upload(cashier.id, L("documents/D3-loan-transfer-advice.pdf")) });
  await refused("Cashier verifies own voucher", () => verifyDisbursementVoucher(db, cashier, voucher.id));
  await verifyDisbursementVoucher(db, fm, voucher.id);
  const loan = await db.loan.findUniqueOrThrow({ where: { id: k1 } });
  const s = loan.bindingSchedule as { installments: Array<{ amount: string; dueDate: string }> };
  expectEq("Kelechi first instalment", `${s.installments[0]?.amount} ${s.installments[0]?.dueDate}`, "4833333 2026-11-03");
});
await snap("Kelechi after payout", "CSS-2026-00005");
const peaceApp = { amount: "100,000", tenure: 4, purpose: "Sewing machine and materials", guarantorIsMember: false, guarantorName: "Emeka Eze", guarantorPhone: "08061230003", guarantorAddress: "4 Railway Quarters, Makurdi", guarantorRelationship: "Brother", payoutBank: "Access Bank", payoutAccountNo: "0691112222", payoutAccountName: "Peace Agada" };
const p1 = await step("4.8 · Loan Officer captures Peace's signed paper application (non-member guarantor Emeka Eze)", async () => {
  await refused("Peace as her own guarantor", async () => captureAssistedApplication(db, officer, peace!.id, { ...peaceApp, guarantorPhone: "08061230001", applicationFormEvidenceId: await upload(officer.id, pdf("a.pdf")), guarantorFormEvidenceId: await upload(officer.id, pdf("g.pdf")) }));
  const r = await captureAssistedApplication(db, officer, peace!.id, { ...peaceApp, applicationFormEvidenceId: await upload(officer.id, W("W3-peace-application-form.pdf")), guarantorFormEvidenceId: await upload(officer.id, L("documents/D2-guarantor-form.pdf")) });
  expectEq("Peace's loan number", r.loanAccountNo, "CSS-2026-00006");
  return r.loanId;
});
await step("4.9 · Emeka declines; Loan Officer sends again; Emeka accepts", async () => {
  const first = await requestGuarantee(db, p1, null);
  expectEq("first answer", await respondToGuarantee(db, tokenOf(first!.link), false, null), "declined");
  await refused("verify after a decline", () => verifyLoan(db, officer, p1, "x"));
  const again = await requestGuarantee(db, p1, officer.id);
  await refused("the old link", () => respondToGuarantee(db, tokenOf(first!.link), true, null));
  expectEq("second answer", await respondToGuarantee(db, tokenOf(again!.link), true, null), "accepted");
});
await step("4.10–4.11 · Approved for less (₦80,000 / 4); voucher returned, prepared again, verified (2026-11-05)", async () => {
  await verifyLoan(db, officer, p1, "Paper forms and guarantor checked");
  await recommendLoan(db, officer, p1, "Recommend ₦80,000");
  await approveLoan(db, mgmt, p1, { amount: "80,000", tenure: "4", comment: "Approved for ₦80,000" });
  const v = { bankAccountId: union.id, valueDate: "2026-11-05", transferRef: "TRF-L002", beneficiaryName: "Peace Agada", beneficiaryBank: "Access Bank", beneficiaryAccountNo: "0691112222" };
  const first = await prepareDisbursementVoucher(db, cashier, p1, { ...v, evidenceId: await upload(cashier.id, W("W4-peace-transfer-wrong.pdf")) });
  await returnDisbursementVoucher(db, fm, first.id, "The advice shows ₦100,000; we paid ₦80,000");
  const second = await prepareDisbursementVoucher(db, cashier, p1, { ...v, evidenceId: await upload(cashier.id, W("W5-peace-transfer.pdf")) });
  await verifyDisbursementVoucher(db, fm, second.id);
  const loan = await db.loan.findUniqueOrThrow({ where: { id: p1 } });
  const s = loan.bindingSchedule as { installments: Array<{ amount: string; dueDate: string }> };
  results["Peace schedule"] = s.installments.map((i) => `${naira(BigInt(i.amount))} ${i.dueDate}`).join("; ");
  console.log(`     · Peace schedule: ${results["Peace schedule"]}`);
});
await step("4.12 · The limit: Kelechi applies twice more; one approved, the other refused; then cancelled and rejected", async () => {
  const a = await saveMemberApplication(db, kelechiU, { ...kelechiApp, amount: "50,000", tenure: 2, purpose: "School fees" }, true);
  const b = await saveMemberApplication(db, kelechiU, { ...kelechiApp, amount: "60,000", tenure: 2, purpose: "House rent" }, true);
  expectEq("limit-test loan numbers", `${a.loanAccountNo} ${b.loanAccountNo}`, "CSS-2026-00007 CSS-2026-00008");
  for (const id of [a.loanId, b.loanId]) {
    const r = await requestGuarantee(db, id, null);
    await respondToGuarantee(db, tokenOf(r!.link), true, null);
    await verifyLoan(db, officer, id, "Checked");
    await recommendLoan(db, officer, id, "Within limits");
  }
  await approveLoan(db, mgmt, a.loanId, { amount: "50,000", tenure: "2", comment: "Approved" });
  await refused("approving the second", () => approveLoan(db, mgmt, b.loanId, { amount: "60,000", tenure: "2", comment: "Approved" }));
  await cancelApprovedLoan(db, mgmt, a.loanId, "Walkthrough check only");
  await rejectLoan(db, mgmt, b.loanId, "Walkthrough check only");
});
await step("4.13 · Dauda saves and cancels a draft; submits another; the Loan Officer declines it", async () => {
  const app = { amount: "30,000", tenure: 3, purpose: "Farm inputs", guarantorIsMember: true, guarantorMoaumId: "LP1008", guarantorAddress: "19 Old Otukpo Road, Makurdi", guarantorRelationship: "Neighbour", payoutBank: "First Bank", payoutAccountNo: "3012345671", payoutAccountName: "Dauda Musa" };
  const draft = await saveMemberApplication(db, daudaU, { ...app, amount: "20,000" }, false);
  await cancelMemberApplication(db, daudaU, draft.loanId, "Changed my mind");
  const sub = await saveMemberApplication(db, daudaU, app, true);
  expectEq("Dauda's loan number", sub.loanAccountNo, "CSS-2026-00009");
  await declineLoan(db, officer, sub.loanId, "Apply again after the harvest");
  expectEq("statuses", (await db.loan.findMany({ where: { loanAccountNo: { in: ["CSS-2026-00007", "CSS-2026-00008", "CSS-2026-00009"] } }, orderBy: { loanAccountNo: "asc" } })).map((l) => l.status).join(" "), "CANCELLED REJECTED DECLINED");
});

// ── Phase 5: money in ──
await step("5.1 · Finance Manager: a first advice (₦203,000), then the corrected one supersedes it", async () => {
  const first = await uploadSourceAdvice(db, store, fm, { remittanceSource: "LAUNCH-PAYROLL", monthCovered: "2026-10", adviceReference: "BURSARY/OCT/LAUNCH-1", controlTotal: "203000", rowCount: "4" }, W("W6-october-advice-first.csv"), W("W6-bursary-letter-first.pdf"));
  await uploadSourceAdvice(db, store, fm, { remittanceSource: "LAUNCH-PAYROLL", monthCovered: "2026-10", adviceReference: "BURSARY/OCT/LAUNCH", controlTotal: "201000", rowCount: "4", supersedes: first.id, supersedeReason: "Bursary corrected Dauda Musa's deduction to ₦10,000" }, L("L3-october-2026-salary-voucher.xlsx"), L("documents/D4-bursary-letter.pdf"));
  expectEq("first advice status", (await db.sourceAdvice.findUniqueOrThrow({ where: { id: first.id } })).status, "SUPERSEDED");
});
const header = (h: Record<string, string>) => ({ scheduleReference: "", remittanceSource: "LAUNCH-PAYROLL", scheduleType: "REGULAR", adviceReference: "", submittedBy: "Treasurer", ...h }) as Parameters<typeof previewSchedule>[3];
const oct = await step("5.2 · Treasurer posts October (L4) against advice BURSARY/OCT/LAUNCH", async () => {
  await refused("control total 200,000", async () => commitSchedule(db, treasurer, (await previewSchedule(db, store, treasurer, header({ monthCovered: "2026-10", adviceReference: "BURSARY/OCT/LAUNCH", controlTotal: "200000", rowCount: "4" }), { ...L("L4-october-2026-schedule.xlsx"), filename: "L4-bad.xlsx" })).batchId));
  await refused("naming the superseded advice", async () => commitSchedule(db, treasurer, (await previewSchedule(db, store, treasurer, header({ monthCovered: "2026-10", adviceReference: "BURSARY/OCT/LAUNCH-1", controlTotal: "201000", rowCount: "4" }), { ...L("L4-october-2026-schedule.xlsx"), filename: "L4-old-advice.xlsx" })).batchId));
  const p = await previewSchedule(db, store, treasurer, header({ monthCovered: "2026-10", adviceReference: "BURSARY/OCT/LAUNCH", controlTotal: "201000", rowCount: "4" }), L("L4-october-2026-schedule.xlsx"));
  await commitSchedule(db, treasurer, p.batchId);
  const s = await db.remittanceSchedule.findFirstOrThrow({ where: { monthCovered: "2026-10" }, include: { rows: true } });
  expectEq("October reference", s.scheduleReference, "SCH/REF/0001");
  return s;
});
await snap("Adaeze after October", "CSS-2026-00001");
expectEq("Dauda credit after October", naira(await overpaymentCredit(db, dauda!.id)), "₦10,000.00");
const launchSource = await db.remittanceSource.findUniqueOrThrow({ where: { code: "LAUNCH-PAYROLL" } });
await step("5.5 · November deduction schedule (as of today)", async () => {
  const d = await deductionSchedule(db, launchSource.id, "2026-11", today);
  results["deductions Nov"] = d.members.map((m) => `${m.staffNo} ${naira(m.thisMonth)}${m.arrears ? ` (overdue ${naira(m.arrears)})` : ""}${m.isNew ? " New" : ""}${m.isFinal ? " Final" : ""} to ${m.lastMonth}`).join("; ") + ` · rows ${d.rows.length}`;
  console.log(`     · ${results["deductions Nov"]}`);
});
const nov = await step("5.6 · Treasurer posts November (L6)", async () => {
  const p = await previewSchedule(db, store, treasurer, header({ monthCovered: "2026-11", controlTotal: "269375", rowCount: "4" }), L("L6-november-2026-schedule.xlsx"));
  await commitSchedule(db, treasurer, p.batchId);
  const s = await db.remittanceSchedule.findFirstOrThrow({ where: { monthCovered: "2026-11", type: "REGULAR" }, include: { rows: true } });
  expectEq("November reference", s.scheduleReference, "SCH/REF/0002");
  return s;
});
await step("5.7 · Correction: Kelechi's ₦30,000 was ₦25,000 for him and ₦5,000 for Dauda (returned once)", async () => {
  const row = nov.rows.find((r) => r.memberId === kelechi!.id)!;
  const input = { reason: "Bursary: Kelechi's line included ₦5,000 deducted from Dauda Musa", reverseRowIds: [row.id] };
  await refused("prepared by someone else", () => prepareCorrection(db, store, fm, nov.id, input, W("W7-bursary-email.pdf"), W("W9-november-correction-rows.csv")));
  const first = await prepareCorrection(db, store, treasurer, nov.id, input, W("W7-bursary-email.pdf"), W("W9-november-correction-rows.csv"));
  await returnCorrection(db, fm, first.id, "Attach the bursary's signed letter, not the email");
  const second = await prepareCorrection(db, store, treasurer, nov.id, input, W("W8-bursary-correction-letter.pdf"), W("W9-november-correction-rows.csv"));
  await refused("Treasurer verifies own correction", () => verifyCorrection(db, treasurer, second.id));
  await verifyCorrection(db, fm, second.id);
  expectEq("Dauda credit after the correction", naira(await overpaymentCredit(db, dauda!.id)), "₦15,000.00");
});
await snap("Bem after November", "CSS-2026-00002");
await snap("Comfort after November", "CSS-2026-00003");
await snap("Kelechi after November and the correction", "CSS-2026-00005");
await snap("Peace today", "CSS-2026-00006");

// ── Phase 6: bank ──
const statement = async (from: string, to: string, open: string, close: string, f: { filename: string; bytes: Uint8Array }) => importStatement(db, store, fm, { bankAccountId: union.id, periodFrom: from, periodTo: to, openingBalance: open, closingBalance: close }, f);
const line = async (ref: string) => db.bankStatementLine.findFirstOrThrow({ where: { bankAccountId: union.id, reference: ref }, orderBy: { transactionDate: "desc" } });
await step("6.1–6.3 · October statement (L5): lodgement verified and recorded, TRF-L001 matched, ₦105 charge", async () => {
  await refused("opening 1,999,000.00", () => statement("2026-10-02", "2026-11-03", "1,999,000.00", "2,008,395.00", { ...L("L5-union-bank-statement-2026-10-02-to-11-03.csv"), filename: "L5-wrong.csv" }));
  await statement("2026-10-02", "2026-11-03", "2,000,000.00", "2,008,395.00", L("L5-union-bank-statement-2026-10-02-to-11-03.csv"));
  const lodg = await db.lodgement.findFirstOrThrow({ where: { scheduleId: oct.id } });
  await refused("Cashier records an unverified lodgement", () => recordLodgement(db, cashier, lodg.id));
  await verifyLodgement(db, fm, (await line("SLIP-LP-1029")).id, lodg.id);
  await matchVoucher(db, fm, (await line("TRF-L001")).id, (await db.voucher.findFirstOrThrow({ where: { transferRef: "TRF-L001", status: "VERIFIED" } })).id);
  await recordLodgement(db, cashier, lodg.id);
  const e = await recordBankLineEntry(db, cashier, (await line("SMSCHG")).id, "BANK_CHARGE", "SMS alert charges, October");
  await refused("Cashier verifies own charge", () => verifyBankLineEntry(db, cashier, e.id));
  await verifyBankLineEntry(db, fm, e.id);
  const sf = await db.exceptionRecord.findUnique({ where: { dedupeKey: `SHORTFALL:${oct.id}` } });
  results["October shortfall exception before the run"] = sf ? `${sf.status} ${naira(sf.amount ?? 0n)}` : "none";
  console.log(`     · October shortfall exception before the run: ${results["October shortfall exception before the run"]}`);
});
const mapping = { fields: { transaction_date: "Txn Date", reference: "Ref", narration: "Description", debit: "Withdrawals", credit: "Lodgements", balance: "Balance" }, dateFormat: "DMY" as const };
await step("6.4 · The bank's own layout: refused without a mapping; mapping saved; November statement (W10)", async () => {
  await refused("W10 before the mapping", () => statement("2026-11-04", "2026-11-24", "2,008,395.00", "2,171,967.50", W("W10-union-bank-own-layout-2026-11-04-to-11-24.csv")));
  await saveMapping(db, fm, union.id, mapping);
  await statement("2026-11-04", "2026-11-24", "2,008,395.00", "2,171,967.50", W("W10-union-bank-own-layout-2026-11-04-to-11-24.csv"));
  expectEq("statement lines so far", await db.bankStatementLine.count({ where: { bankAccountId: union.id } }), 10);
});
const tag = await step("6.5 · SLIP-LP-1114 verified, TRF-L002 matched, Ifeoma's ₦23,000 tagged", async () => {
  const lodg = await db.lodgement.findFirstOrThrow({ where: { scheduleId: nov.id } });
  await verifyLodgement(db, fm, (await line("SLIP-LP-1114")).id, lodg.id);
  await matchVoucher(db, fm, (await line("TRF-L002")).id, (await db.voucher.findFirstOrThrow({ where: { transferRef: "TRF-L002", status: "VERIFIED" } })).id);
  const t = await tagDirectPayment(db, store, fm, (await line("NIP-0416")).id, { member: "LP1010", note: "Ifeoma's own transfer for her arrears" }, W("W12-ifeoma-transfer-receipt.pdf"));
  console.log(`     · tag reference ${t.reference}`);
  return t;
});
await step("6.6 · Cashier: lodgement, interest, transfer (returned once), charge; Finance Manager verifies", async () => {
  await recordLodgement(db, cashier, (await db.lodgement.findFirstOrThrow({ where: { scheduleId: nov.id } })).id);
  await refused("interest recorded as a bank charge", async () => recordBankLineEntry(db, cashier, (await line("INT-NOV")).id, "BANK_CHARGE", "x"));
  const interest = await recordBankLineEntry(db, cashier, (await line("INT-NOV")).id, "BANK_INTEREST", "Interest, November");
  const transfer = await recordBankLineEntry(db, cashier, (await line("TRF-FD-001")).id, "INTERNAL_TRANSFER", "To fixed deposit");
  const charge = await recordBankLineEntry(db, cashier, (await line("SMSCHG")).id, "BANK_CHARGE", "SMS alert charges, November");
  await returnBankLineEntry(db, fm, transfer.id, "Name the fixed deposit and its letter in the note");
  const again = await recordBankLineEntry(db, cashier, (await line("TRF-FD-001")).id, "INTERNAL_TRANSFER", "To MOAUM fixed deposit 3099200001, Union Bank letter of 21 Nov 2026");
  for (const id of [interest.id, again.id, charge.id]) await verifyBankLineEntry(db, fm, id);
});
await step("6.7 · Treasurer posts Ifeoma's direct payment (SUPPLEMENTARY, W13 with the DP reference)", async () => {
  const f = W("W13-ifeoma-direct-payment.csv");
  const bytes = new TextEncoder().encode(new TextDecoder().decode(f.bytes).replace("DP-XXXXXXXXXX", tag.reference));
  await refused("a second REGULAR schedule for November", async () => commitSchedule(db, treasurer, (await previewSchedule(db, store, treasurer, header({ monthCovered: "2026-11", controlTotal: "23000", rowCount: "1" }), { filename: "W13-regular.csv", bytes })).batchId));
  const p = await previewSchedule(db, store, treasurer, header({ monthCovered: "2026-11", scheduleType: "SUPPLEMENTARY", controlTotal: "23000", rowCount: "1" }), { filename: f.filename, bytes });
  await commitSchedule(db, treasurer, p.batchId);
  expectEq("supplementary reference", (await db.remittanceSchedule.findFirstOrThrow({ where: { type: "SUPPLEMENTARY" } })).scheduleReference, "SCH/REF/0003");
  const supp = await db.remittanceSchedule.findFirstOrThrow({ where: { type: "SUPPLEMENTARY" } });
  const tagged = await db.lodgement.findFirstOrThrow({ where: { scheduleId: supp.id } });
  expectEq("tagged lodgement status", tagged.status, "BANK_VERIFIED");
  await recordLodgement(db, cashier, tagged.id);
});
await snap("Ifeoma after her direct payment", "CSS-2026-00004");
await step("6.8 · Ageing", async () => {
  const a = await ageingReport(db, today);
  results["ageing"] = JSON.stringify(a, (_k, v) => (typeof v === "bigint" ? v.toString() : v)).slice(0, 700);
  console.log(`     · ${results["ageing"]}`);
});

// ── Phase 7: refunds ──
const dRequest = { beneficiaryName: "Dauda Musa", beneficiaryBank: "First Bank", beneficiaryAccountNo: "3012345671" };
await step("7.1 · Dauda's ₦10,000: captured, approved; voucher returned, prepared again, verified", async () => {
  await refused("₦16,000", () => captureRefundRequest(db, store, officer, "LP1004", { ...dRequest, amount: "16,000" }, pdf("x.pdf")));
  const r = await captureRefundRequest(db, store, officer, "LP1004", { ...dRequest, amount: "10,000" }, L("documents/D7-refund-request.pdf"));
  await approveRefund(db, mgmt, r.id, "Approved");
  const v1 = await prepareRefundVoucher(db, store, cashier, r.id, { bankAccountId: union.id, valueDate: "2026-11-26", transferRef: "TRF-RF-001" }, W("W14-dauda-refund-transfer-wrong.pdf"));
  await returnRefundVoucher(db, fm, v1.id, "The advice shows ₦1,000, not ₦10,000");
  const v2 = await prepareRefundVoucher(db, store, cashier, r.id, { bankAccountId: union.id, valueDate: "2026-11-26", transferRef: "TRF-RF-001" }, L("documents/D8-refund-transfer-advice.pdf"));
  await refused("Cashier verifies own refund voucher", () => verifyRefundVoucher(db, cashier, v2.id));
  await verifyRefundVoucher(db, fm, v2.id);
  expectEq("Dauda credit after the refund", naira(await overpaymentCredit(db, dauda!.id)), "₦5,000.00");
});
await step("7.2 · Dauda asks for ₦5,000 himself, withdraws, asks again; Management rejects", async () => {
  const a = await requestRefund(db, daudaU, { ...dRequest, amount: "5,000" });
  await refused("a second request while one is open", () => requestRefund(db, daudaU, { ...dRequest, amount: "1,000" }));
  await cancelRefund(db, daudaU, a.id);
  const b = await requestRefund(db, daudaU, { ...dRequest, amount: "5,000" });
  await rejectRefund(db, mgmt, b.id, "Bring a signed request to the office");
  expectEq("Dauda credit after the rejection", naira(await overpaymentCredit(db, dauda!.id)), "₦5,000.00");
});
const bem = await member("LP1002");
await step("7.3 · Bem: ₦20,000 of his November repayment moved to credit (returned once), then refunded", async () => {
  const row = nov.rows.find((r) => r.memberId === bem.id)!;
  await refused("more than went to principal", () => prepareReclassification(db, store, treasurer, { rowId: row.id, amount: "200,000", reason: "Member asked for it back" }, pdf("x.pdf")));
  const first = await prepareReclassification(db, store, treasurer, { rowId: row.id, amount: "20,000", reason: "Bem asked for ₦20,000 of his extra repayment back" }, W("W15-bem-request-email.pdf"));
  await returnReclassification(db, fm, first.id, "Attach Bem's signed request");
  const second = await prepareReclassification(db, store, treasurer, { rowId: row.id, amount: "20,000", reason: "Bem asked for ₦20,000 of his extra repayment back" }, W("W16-bem-request-signed.pdf"));
  await refused("Treasurer verifies own", () => verifyReclassification(db, treasurer, second.id));
  await verifyReclassification(db, fm, second.id);
  expectEq("Bem credit", naira(await overpaymentCredit(db, bem.id)), "₦20,000.00");
  const r = await captureRefundRequest(db, store, officer, "LP1002", { beneficiaryName: "Bem Tyokaa", beneficiaryBank: "First Bank", beneficiaryAccountNo: "3015556665", amount: "20,000" }, W("W17-bem-refund-request.pdf"));
  await approveRefund(db, mgmt, r.id, "Approved");
  const v = await prepareRefundVoucher(db, store, cashier, r.id, { bankAccountId: union.id, valueDate: "2026-11-27", transferRef: "TRF-RF-002" }, W("W18-bem-refund-transfer.pdf"));
  await verifyRefundVoucher(db, fm, v.id);
  expectEq("Bem credit after the refund", naira(await overpaymentCredit(db, bem.id)), "₦0.00");
});
await snap("Bem after the reclassification", "CSS-2026-00002");
await step("7.4 · Statement W11: both refund debits matched", async () => {
  await statement("2026-11-25", "2026-11-29", "2,171,967.50", "2,141,967.50", W("W11-union-bank-own-layout-2026-11-25-to-11-29.csv"));
  for (const ref of ["TRF-RF-001", "TRF-RF-002"]) await matchVoucher(db, fm, (await line(ref)).id, (await db.voucher.findFirstOrThrow({ where: { transferRef: ref, status: "VERIFIED" } })).id);
  const open = await db.bankStatementLine.findMany({ where: { bankAccountId: union.id, lodgementId: null, voucherId: null, tag: { is: null }, entry: { is: null } } });
  expectEq("unexplained lines", open.map((l) => `${l.reference ?? ""} ${naira(l.amount)}`.trim()).join("; "), "₦12,500.00");
});

// ── Phase 8: month end ──
const gmd = who("gmd");
const { runReconciliation } = await import("@/modules/credit/reconciliation/reconciliation");
const { closeMonth, nextMonthToClose } = await import("@/modules/credit/reconciliation/close");
const { closeException, reviewException } = await import("@/shell/exceptions/exceptions");
const { gmdDashboard } = await import("@/modules/credit/reports/dashboard");
const big = (_k: string, v: unknown) => (typeof v === "bigint" ? v.toString() : v);
await step("8.1 · Finance Manager runs the October reconciliation", async () => {
  expectEq("first month to close", await nextMonthToClose(db, today), "2026-10");
  await refused("closing October before a run", () => closeMonth(db, store, fm, "2026-10"));
  await refused("running November", () => runReconciliation(db, fm, "2026-11"));
  const run = await runReconciliation(db, fm, "2026-10");
  const text = JSON.stringify((run as { results?: unknown }).results ?? run, big);
  results["October run"] = text.slice(0, 1500);
  console.log(`     · ${results["October run"]}`);
  const ex = await db.exceptionRecord.findMany({ where: { status: { not: "CLOSED" } }, orderBy: { type: "desc" } });
  expectEq("open exceptions", ex.map((e) => `${e.type} ${naira(e.amount ?? 0n)}`).join("; "), "SHORTFALL ₦5,000.00; IN_BANK_NOT_IN_SYSTEM ₦12,500.00");
});
await step("8.2–8.3 · Shortfall reviewed and closed; the unknown deposit reviewed and left open", async () => {
  const ex = await db.exceptionRecord.findMany({ where: { status: { not: "CLOSED" } } });
  const shortfall = ex.find((e) => e.type === "SHORTFALL")!, unknown = ex.find((e) => e.type === "IN_BANK_NOT_IN_SYSTEM")!;
  await refused("GMD closes an unreviewed exception", async () => closeException(db, gmd, unknown.id, "Confirmed with the bank today.", await upload(gmd.id, pdf("x.pdf"))));
  await reviewException(db, fm, shortfall.id, "Bursary confirmed it lodged ₦5,000 short; the balance comes with November.", await upload(fm.id, L("documents/D5-shortfall-review-note.pdf")));
  await refused("GMD closes without evidence", () => closeException(db, gmd, shortfall.id, "Confirmed with the bursary; balance follows in November.", null));
  await closeException(db, gmd, shortfall.id, "Confirmed with the bursary; balance follows in November.", await upload(gmd.id, L("documents/D6-shortfall-confirmation.pdf")));
  await reviewException(db, fm, unknown.id, "Union Bank can't name the depositor yet; asked for the teller slip.", null);
  expectEq("exception statuses", (await db.exceptionRecord.findMany({ orderBy: { type: "desc" } })).map((e) => `${e.type} ${e.status}`).join("; "), "SHORTFALL CLOSED; IN_BANK_NOT_IN_SYSTEM UNDER_REVIEW");
});
await step("8.4 · Finance Manager closes October", async () => {
  await refused("closing November", () => closeMonth(db, store, fm, "2026-11"));
  await closeMonth(db, store, fm, "2026-10");
  await refused("closing October again", () => closeMonth(db, store, fm, "2026-10"));
  expectEq("next month to close", await nextMonthToClose(db, today), "2026-11");
});
await step("8.5 · GMD dashboard and reports", async () => {
  const d = await gmdDashboard(db, today);
  results["dashboard credit"] = JSON.stringify(d.credit, big);
  results["dashboard cash"] = JSON.stringify(d.cash, big).slice(0, 1200);
  results["dashboard revenue"] = JSON.stringify(d.revenue, big).slice(0, 800);
  console.log(`     · credit ${results["dashboard credit"]}\n     · cash ${results["dashboard cash"]}\n     · revenue ${results["dashboard revenue"]}`);
  for (const [key, from, to] of [["interest-income", "2026-10-01", "2026-10-31"], ["interest-income", "2026-11-01", today], ["arrears", "2026-10-01", today], ["overpayment-credits", "2026-10-01", today], ["prior-period", "2026-10-01", today], ["active-loans", "2026-10-01", today]] as const) {
    const r = await REPORTS.find((x) => x.key === key)!.build(db, { from: localDate(from), to: localDate(to) });
    results[`report ${key} ${from}`] = `rows ${r.rows.length}; totals ${JSON.stringify(r.totals ?? [], big)}`;
    console.log(`     · ${key} ${from}..${to}: ${results[`report ${key} ${from}`]}`);
  }
});

// ── Phase 9: communication ──
const { previewAnnouncement, sendAnnouncement } = await import("@/modules/credit/announcements");
await step("9.1 · GMD: an announcement to every active member, by SMS and email", async () => {
  const input = { audience: "ALL", viaSms: true, viaEmail: true, subject: "Office closed on 1 December", body: "The MOAUM office is closed on Tuesday 1 December. Loan and refund requests made that day are handled on 2 December." };
  const p = await previewAnnouncement(db, input);
  results["announcement preview"] = `${p.audienceLabel}: ${p.recipientCount} recipients, ${p.smsCount} SMS × ${p.smsUnitsEach} unit(s) = ${p.smsUnits}, ${p.emailCount} email, ${p.withoutEmail} without email`;
  console.log(`     · ${results["announcement preview"]}`);
  await refused("text changed after the check", () => sendAnnouncement(db, gmd, { ...input, body: input.body + " Thank you." }, p.token));
  await sendAnnouncement(db, gmd, input, p.token);
  const k = await member("LP1005");
  const msgs = await db.userMessage.findMany({ where: { userId: k.userId as string }, orderBy: { createdAt: "asc" } });
  results["Kelechi messages"] = `${msgs.length}: ${msgs.map((m) => (m as { subject?: string | null }).subject ?? "").join(" | ")}`.slice(0, 900);
  console.log(`     · Kelechi's Messages: ${results["Kelechi messages"]}`);
});

// ── Phase 10: refusals and security ──
await step("10.4 · Adaeze applies with a non-member guarantor: refused without the signed form, then submitted and cancelled", async () => {
  const a = await member("LP1001");
  await db.member.update({ where: { id: a.id }, data: { address: "3 Bank Road, Makurdi", nextOfKinName: "Obi Okoro", nextOfKinPhone: "08048512339", idScanEvidenceId: await upload(a.userId as string, jpg("id-adaeze.jpg")) } });
  const au = userOf(a);
  const app = { amount: "40,000", tenure: 2, purpose: "Medical bills", guarantorIsMember: false, guarantorName: "Ngozi Okoro", guarantorPhone: "08061230004", guarantorAddress: "3 Bank Road, Makurdi", guarantorRelationship: "Sister", payoutBank: "First Bank", payoutAccountNo: "3015556665", payoutAccountName: "Adaeze Okoro" };
  await refused("submit without the guarantor form", () => saveMemberApplication(db, au, app, true));
  const r = await saveMemberApplication(db, au, { ...app, guarantorFormEvidenceId: await upload(a.userId as string, W("W19-adaeze-guarantor-form.pdf")) }, true);
  expectEq("Adaeze's application", r.loanAccountNo, "CSS-2026-00010");
  await cancelMemberApplication(db, au, r.loanId, "Paid the bills from savings");
  expectEq("Adaeze's application status", (await db.loan.findUniqueOrThrow({ where: { id: r.loanId } })).status, "CANCELLED");
});

console.log(problems.length ? `\n${problems.length} problem(s):\n- ${problems.join("\n- ")}` : "\nEvery figure matched.");
console.log(JSON.stringify(results, null, 1));
await db.$disconnect();
