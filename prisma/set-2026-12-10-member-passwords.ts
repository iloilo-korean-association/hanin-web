/**
 * 2026-12-10 대표 지시 — 새 임원 회원번호(M0050~M0053)에 회원 비밀번호 발급.
 * 비밀번호는 임원 임시 비밀번호와 같게 한다(09_원본데이터/임원_임시비밀번호_2026-12-10.txt 에서 읽음).
 * mustChange=true — 첫 로그인 후 변경을 강제한다(임시 비밀번호 발급의 기존 규칙과 같다).
 * 실행: npx tsx prisma/set-2026-12-10-member-passwords.ts [--apply]
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";

const prisma = new PrismaClient();
const APPLY = process.argv.includes("--apply");
const TARGET = ["M0050", "M0051", "M0052", "M0053"];

async function main() {
  const file = path.resolve(__dirname, "../../09_원본데이터/임원_임시비밀번호_2026-12-10.txt");
  const rows = readFileSync(file, "utf8")
    .split(/\r?\n/)
    .filter((l) => l.startsWith("OF"))
    .map((l) => l.split("\t"))
    .map(([officerId, role, name, memberNo, email, pw]) => ({ officerId, role, name, memberNo, email, pw }))
    .filter((r) => TARGET.includes(r.memberNo));
  if (rows.length !== TARGET.length) throw new Error(`대상 ${rows.length}명 — 4명이 아닙니다. 중단.`);

  for (const r of rows) {
    const off = await prisma.officer.findUnique({ where: { officerId: r.officerId }, include: { credential: true } });
    if (!off || off.memberNo !== r.memberNo || !(await bcrypt.compare(r.pw, off.credential?.passwordHash ?? "")))
      throw new Error(`${r.officerId} 임원 비밀번호와 파일이 맞지 않습니다. 중단.`);
    const has = await prisma.memberCredential.findUnique({ where: { memberNo: r.memberNo } });
    console.log(r.memberNo, r.name, has ? "(회원 비밀번호 이미 있음 → 덮어씀)" : "(새로 발급)");
  }
  if (!APPLY) return console.log("드라이런. 반영하려면 --apply");

  const hashed = await Promise.all(rows.map(async (r) => ({ ...r, hash: await bcrypt.hash(r.pw, 12) })));
  await prisma.$transaction(async (tx) => {
    const last = await tx.auditLog.findFirst({ orderBy: { logId: "desc" }, select: { logId: true } });
    let n = last ? Number(last.logId.replace(/\D/g, "")) : 0;
    for (const r of hashed) {
      await tx.memberCredential.upsert({
        where: { memberNo: r.memberNo },
        create: { memberNo: r.memberNo, passwordHash: r.hash, mustChange: true, updatedBy: "SCRIPT" },
        update: { passwordHash: r.hash, mustChange: true, failedCount: 0, lockedUntil: null, updatedBy: "SCRIPT" },
      });
      await tx.auditLog.create({
        data: {
          logId: "AU-" + String(++n).padStart(6, "0"),
          actor: "SCRIPT:set-2026-12-10-member-passwords",
          tableName: "MemberCredential",
          recordKey: r.memberNo,
          afterValue: "임시 비밀번호 발급(임원 임시 비밀번호와 동일)",
          changeType: "SCRIPT",
          severity: "WARN",
          note: `${r.name}(${r.role}) 회원 로그인용 — 대표 지시 2026-12-10`,
        },
      });
    }
  });

  console.log("── 재조회: 회원 비밀번호 대조 ──");
  for (const r of rows) {
    const c = await prisma.memberCredential.findUnique({ where: { memberNo: r.memberNo } });
    console.log(r.memberNo, r.name, c ? await bcrypt.compare(r.pw, c.passwordHash) : false, "mustChange", c?.mustChange);
  }
}

main().catch((e) => { console.error(e); process.exitCode = 1; }).finally(() => prisma.$disconnect());
