/**
 * 2026-12-14 대표 지시 — 회비를 "2,000페소 또는 5만원" 으로.
 *  · 회비단가.정회원/준회원/특별회원 = 2000 (명예 0 유지)
 *  · 회비원화.정회원/준회원/특별회원 = 50000
 *  · FY2027 고지 금액도 2000 으로 맞춘다 — 이미 3명이 2,000을 내서 "과납 ₱500" 으로 잡혀 있었다.
 * 임원 화면(회비고지 → 회비 금액 설정)의 "올해 고지에도 적용" 과 같은 규칙이다.
 * 회원 기간이 바뀌는 고지가 생기면(완납↔미납) 중단한다 — 그 동기화는 앱(server-only)에서만 한다.
 * 실행: npx tsx prisma/set-2026-12-14-dues-2000.ts [--apply]
 */
import { writeFileSync } from "node:fs";
import path from "node:path";

import { PrismaClient } from "@prisma/client";

import { duesStatusFor } from "../src/lib/domain/dues";

const prisma = new PrismaClient();
const APPLY = process.argv.includes("--apply");
const ACTOR = "SCRIPT:set-2026-12-14-dues-2000";
const PHP: Record<string, number> = { 정회원: 2000, 준회원: 2000, 특별회원: 2000, 명예: 0 };
const KRW: Record<string, number> = { 정회원: 50000, 준회원: 50000, 특별회원: 50000 };
const FY = 2027;

async function main() {
  const settings = await prisma.setting.findMany({ where: { OR: [{ key: { startsWith: "회비단가." } }, { key: { startsWith: "회비원화." } }] } });
  const invoices = await prisma.duesInvoice.findMany({ where: { fiscalYear: FY }, orderBy: { invoiceId: "asc" } });
  console.log("현재 설정:", settings.map((s) => `${s.key}=${s.value}`).join(", "));

  const plan = invoices
    .filter((i) => PHP[i.duesGrade] !== undefined && i.billedAmount !== PHP[i.duesGrade])
    .filter((i) => !(i.status === "면제" && i.exemptReason !== "회비 단가 0원 등급"))
    .map((i) => {
      const rate = PHP[i.duesGrade];
      const status = duesStatusFor(rate, i.paidAmount);
      return { i, rate, unpaid: rate - i.paidAmount, status };
    });
  for (const p of plan)
    console.log(`  ${p.i.invoiceId} ${p.i.memberName}: 고지 ${p.i.billedAmount}→${p.rate}, 납부 ${p.i.paidAmount}, 미납 ${p.i.unpaidAmount}→${p.unpaid}, ${p.i.status}→${p.status}`);
  const grantsChange = plan.filter((p) => (["완납", "면제"].includes(p.i.status)) !== (["완납", "면제"].includes(p.status)));
  if (grantsChange.length) throw new Error("회원 기간이 바뀌는 고지가 있습니다: " + grantsChange.map((p) => p.i.invoiceId).join(","));
  if (!APPLY) return console.log("드라이런. 반영하려면 --apply");

  const bk = path.resolve(__dirname, "../../09_원본데이터/백업_2026-12-14_회비2000변경.json");
  writeFileSync(bk, JSON.stringify({ takenAt: new Date().toISOString(), settings, invoices }, null, 2), "utf8");
  console.log("백업:", bk);

  await prisma.$transaction(async (tx) => {
    const last = await tx.auditLog.findFirst({ orderBy: { logId: "desc" }, select: { logId: true } });
    let n = last ? Number(last.logId.replace(/\D/g, "")) : 0;
    const log = (tableName: string, recordKey: string, before: string, after: string, severity: string, relatedKey = "") =>
      tx.auditLog.create({ data: { logId: "AU-" + String(++n).padStart(6, "0"), actor: ACTOR, tableName, recordKey, fieldName: tableName === "Setting" ? "value" : "billedAmount", beforeValue: before, afterValue: after, changeType: "SCRIPT", severity, relatedKey, note: "회비 2,000페소 또는 5만원 — 대표 지시 2026-12-14" } });

    for (const [g, v] of Object.entries(PHP)) {
      const key = `회비단가.${g}`;
      const before = settings.find((s) => s.key === key)?.value ?? "(없음)";
      if (before === String(v)) continue;
      await tx.setting.upsert({ where: { key }, create: { key, value: String(v), group: "회비", description: `${g} 연회비(페소)`, updatedBy: ACTOR }, update: { value: String(v), updatedBy: ACTOR, description: `${g} 연회비(페소) — 대표 결정 2026-12-14. 임원 화면(회비고지)에서 변경 가능` } });
      await log("Setting", key, before, String(v), "CRITICAL");
    }
    for (const [g, v] of Object.entries(KRW)) {
      const key = `회비원화.${g}`;
      const before = settings.find((s) => s.key === key)?.value ?? "(없음)";
      if (before === String(v)) continue;
      await tx.setting.upsert({ where: { key }, create: { key, value: String(v), group: "회비", description: `${g} 연회비를 원화로 낼 때의 금액 — 대표 결정 2026-12-14`, updatedBy: ACTOR }, update: { value: String(v), updatedBy: ACTOR } });
      await log("Setting", key, before, String(v), "CRITICAL");
    }
    for (const p of plan) {
      await tx.duesInvoice.update({ where: { invoiceId: p.i.invoiceId }, data: { billedAmount: p.rate, unpaidAmount: p.unpaid, status: p.status } });
      await log("DuesInvoice", p.i.invoiceId, `${p.i.billedAmount} / ${p.i.status}`, `${p.rate} / ${p.status}`, "WARN", p.i.memberNo);
    }
  });

  console.log("── 재조회 ──");
  for (const s of await prisma.setting.findMany({ where: { OR: [{ key: { startsWith: "회비단가." } }, { key: { startsWith: "회비원화." } }] }, orderBy: { key: "asc" } })) console.log("  ", s.key, "=", s.value);
  for (const i of await prisma.duesInvoice.findMany({ where: { fiscalYear: FY }, orderBy: { invoiceId: "asc" } }))
    console.log("  ", i.invoiceId, i.memberName, i.billedAmount, i.paidAmount, i.unpaidAmount, i.status, i.validFrom ?? "-");
}

main().catch((e) => { console.error(e); process.exitCode = 1; }).finally(() => prisma.$disconnect());
