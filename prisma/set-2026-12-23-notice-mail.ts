/**
 * 대표 승인 2026-12-23 — 홈 공지3 삭제, 독촉2·감사장 메일의 '전액 공개' 문구 수정.
 * 기본은 미리보기. 실제 반영은 --apply
 */
import { existsSync, writeFileSync } from "node:fs";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();
const APPLY = process.argv.includes("--apply");
const BACKUP = "../09_원본데이터/백업_2026-12-23_공지3_메일문구.json";

const EDITS: { key: string; note: string; to: (v: string) => string }[] = [
  { key: "웹앱.공지3", note: "홈 공지 삭제(값 비움)", to: (v) => (v.includes("상반기 결산 공개") ? "" : v) },
  {
    key: "템플릿.독촉2.본문",
    note: "메일 문구 수정",
    to: (v) =>
      v.replace(
        "사용 내역은 공개 장부에서 전액 확인하실 수 있습니다:",
        "수입·지출 합계는 공개 회계에서, 건별 내역은 회원 로그인 후 확인하실 수 있습니다:",
      ),
  },
  {
    key: "템플릿.감사장.본문",
    note: "메일 문구 수정",
    to: (v) =>
      v.replace(
        "사용 내역은 공개 장부의 기금 현황에 전액 공개됩니다:",
        "기금별 사용액은 공개 장부의 기금 현황에 공개됩니다:",
      ),
  },
];

async function main() {
  const rows = await prisma.setting.findMany({ where: { key: { in: EDITS.map((e) => e.key) } } });
  const plan = EDITS.map((e) => {
    const row = rows.find((r) => r.key === e.key);
    const next = row ? e.to(row.value) : "";
    if (!row || next === row.value) throw new Error(`바꿀 문구를 찾지 못했습니다: ${e.key}`);
    return { ...e, before: row.value, next };
  });
  for (const p of plan) console.log(`${p.key}\n  전: ${p.before}\n  후: ${p.next || "(비움)"}\n`);
  if (!APPLY) return console.log("미리보기만 했습니다. 반영: --apply");

  if (existsSync(BACKUP)) throw new Error(`백업 파일이 이미 있습니다: ${BACKUP}`);
  writeFileSync(BACKUP, JSON.stringify(rows, null, 2), "utf8");

  await prisma.$transaction(async (tx) => {
    const last = await tx.auditLog.findFirst({ orderBy: { logId: "desc" }, select: { logId: true } });
    let n = Number(last?.logId.slice(3) ?? 0);
    for (const p of plan) {
      const r = await tx.setting.updateMany({
        where: { key: p.key, value: p.before },
        data: { value: p.next, updatedBy: "SCRIPT" },
      });
      if (r.count !== 1) throw new Error(`그 사이 값이 바뀌었습니다: ${p.key}`);
      await tx.auditLog.create({
        data: {
          logId: "AU-" + String(++n).padStart(6, "0"),
          actor: "SCRIPT:set-2026-12-23-notice-mail",
          tableName: "Setting",
          recordKey: p.key,
          fieldName: "value",
          beforeValue: p.before.slice(0, 500),
          afterValue: p.next.slice(0, 500) || "(비움)",
          changeType: "SCRIPT",
          severity: "INFO",
          note: `${p.note} — 대표 승인 2026-12-23`,
        },
      });
    }
  }, { timeout: 30000 });

  const after = await prisma.setting.findMany({ where: { key: { in: plan.map((p) => p.key) } } });
  for (const p of plan) console.log(p.key, after.find((a) => a.key === p.key)?.value === p.next ? "반영 확인" : "불일치!");
}

main().finally(() => prisma.$disconnect());
