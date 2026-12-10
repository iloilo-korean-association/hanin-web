/**
 * 2026-12-10 대표 지시 — 업소 안내에서 3곳 삭제: 일로일로 프린트샵 · 파나이 트랜스포트 렌탈 · 자로 한식당
 * 실행: npx tsx prisma/delete-2026-12-10-vendors-3.ts [--apply]
 */
import { writeFileSync } from "node:fs";
import path from "node:path";

import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();
const APPLY = process.argv.includes("--apply");
const NAMES = ["일로일로 프린트샵", "파나이 트랜스포트 렌탈", "자로 한식당"];

async function main() {
  const rows = await prisma.vendor.findMany({ where: { name: { in: NAMES } } });
  const refs =
    (await prisma.approval.count({ where: { vendorId: { in: rows.map((r) => r.vendorId) } } })) +
    (await prisma.conflictOfInterest.count({ where: { vendorId: { in: rows.map((r) => r.vendorId) } } }));
  console.log("대상:", rows.map((r) => `${r.vendorId} ${r.name}`).join(" / "), "· 참조", refs);
  if (rows.length !== NAMES.length) throw new Error("대상 수가 3이 아닙니다. 중단.");
  if (refs > 0) throw new Error("참조하는 기록이 있습니다. 중단.");
  if (!APPLY) return console.log("드라이런. 반영하려면 --apply");

  const bk = path.resolve(__dirname, "../../09_원본데이터/백업_2026-12-10_업소3곳삭제.json");
  writeFileSync(bk, JSON.stringify({ takenAt: new Date().toISOString(), rows }, null, 2), "utf8");
  console.log("백업:", bk);

  await prisma.$transaction(async (tx) => {
    const last = await tx.auditLog.findFirst({ orderBy: { logId: "desc" }, select: { logId: true } });
    let n = last ? Number(last.logId.replace(/\D/g, "")) : 0;
    for (const r of rows) {
      await tx.vendor.delete({ where: { vendorId: r.vendorId } });
      await tx.auditLog.create({
        data: {
          logId: "AU-" + String(++n).padStart(6, "0"),
          actor: "SCRIPT:delete-2026-12-10-vendors-3",
          tableName: "Vendor",
          recordKey: r.vendorId,
          beforeValue: r.name,
          afterValue: "(삭제)",
          changeType: "SCRIPT",
          severity: "WARN",
          note: "업소 안내에서 삭제 — 대표 지시 2026-12-10",
        },
      });
    }
  });

  for (const v of await prisma.vendor.findMany({ orderBy: { vendorId: "asc" } })) console.log("  ", v.vendorId, v.name, v.status);
}

main().catch((e) => { console.error(e); process.exitCode = 1; }).finally(() => prisma.$disconnect());
