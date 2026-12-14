/**
 * 2026-12-14 대표 지시 — "납부자 회원 연결" 의 이전 내역 삭제.
 * 예전 장부 엑셀 가져오기(ImportBatch/ImportRow, 미반영 상태)와 납부자 판정(PayerAlias)을 지운다.
 * 장부에 반영된 행(receiptNo 있음)이 하나라도 있으면 중단한다 — 그건 거래 기록이다.
 * 원본 엑셀(비공개 Blob)은 지우지 않는다.
 * 실행: npx tsx prisma/delete-2026-12-14-old-import.ts [--apply]
 */
import { writeFileSync } from "node:fs";
import path from "node:path";

import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();
const APPLY = process.argv.includes("--apply");

async function main() {
  const batches = await prisma.importBatch.findMany();
  const rows = await prisma.importRow.findMany();
  const aliases = await prisma.payerAlias.findMany();
  const applied = rows.filter((r) => r.receiptNo).length;
  console.log(`배치 ${batches.length} (${batches.map((b) => `${b.batchId} ${b.fileName} ${b.status}`).join(", ")}) · 행 ${rows.length} · 반영된 행 ${applied} · 납부자 판정 ${aliases.length}`);
  if (applied > 0) throw new Error("장부에 반영된 행이 있습니다. 중단.");
  if (!APPLY) return console.log("드라이런. 반영하려면 --apply");

  const bk = path.resolve(__dirname, "../../09_원본데이터/백업_2026-12-14_장부가져오기_납부자연결.json");
  writeFileSync(bk, JSON.stringify({ takenAt: new Date().toISOString(), batches, rows, aliases }, null, 2), "utf8");
  console.log("백업:", bk);

  await prisma.$transaction(async (tx) => {
    const r = await tx.importRow.deleteMany({});
    const a = await tx.payerAlias.deleteMany({});
    const b = await tx.importBatch.deleteMany({});
    const last = await tx.auditLog.findFirst({ orderBy: { logId: "desc" }, select: { logId: true } });
    const n = last ? Number(last.logId.replace(/\D/g, "")) : 0;
    await tx.auditLog.create({
      data: {
        logId: "AU-" + String(n + 1).padStart(6, "0"),
        actor: "SCRIPT:delete-2026-12-14-old-import",
        tableName: "ImportBatch",
        recordKey: batches.map((x) => x.batchId).join(","),
        beforeValue: `배치 ${batches.length} · 행 ${rows.length} · 판정 ${aliases.length}`,
        afterValue: `(삭제) 행 ${r.count} · 판정 ${a.count} · 배치 ${b.count}`,
        changeType: "SCRIPT",
        severity: "WARN",
        note: "납부자 회원 연결 이전 내역 삭제 — 대표 지시 2026-12-14. 원본 엑셀 Blob 은 남김",
      },
    });
  });
  console.log("재조회 — 배치", await prisma.importBatch.count(), "행", await prisma.importRow.count(), "판정", await prisma.payerAlias.count());
  const pending = await prisma.transaction.findMany({
    where: { direction: "IN", status: "POSTED", counterpartyMemberNo: null, counterpartyName: { not: "" } },
    select: { receiptNo: true, counterpartyName: true },
  });
  console.log("회원 미연결 장부 수입:", pending.length, pending.map((p) => `${p.receiptNo} ${p.counterpartyName}`).join(", "));
}

main().catch((e) => { console.error(e); process.exitCode = 1; }).finally(() => prisma.$disconnect());
