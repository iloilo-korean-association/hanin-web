/**
 * 2026-12-10 대표 지시 — 서비스·업소·임원 정리.
 *
 *  1. 서비스: 비공개(isPublic=false) 전부 삭제
 *  2. 업소: 목록에서 내린 것(status=INACTIVE) 전부 삭제
 *  3. 업소: 이해관계 제도 폐지 → 이해상충 신고(ConflictOfInterest) 전부 삭제,
 *          남은 업소의 이해관계여부·관련회원·지분율 비움. 새 업소 11곳 등록(이름만 — 나머지는 지어내지 않는다)
 *  4. 임원: 회장 김인용 · 부회장 강명걸 · 홍보부장 이재균 · 대외협력국장 엄태영 · 비서 Jen
 *          권한 = 임원관리 뺀 전부, 승인한도 = 전 임원 ₱50,000
 *          옛 시드 임원(OF01~OF05)은 지우지 않고 INACTIVE(로그인 차단). 시스템 관리자 OF99 는 그대로.
 *          회장 로그인 이메일 = nsleader79@naver.com (대표 지시). 나머지 넷은 이메일 미확인 → 임시 주소.
 *
 * 실행: npx tsx prisma/cleanup-2026-12-10-vendors-officers.ts          ← 드라이런(기본)
 *       npx tsx prisma/cleanup-2026-12-10-vendors-officers.ts --apply
 */
import { randomBytes } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";

import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";

const prisma = new PrismaClient();
const APPLY = process.argv.includes("--apply");
const ACTOR = "SCRIPT:cleanup-2026-12-10-vendors-officers";
const TODAY = "2026-12-10";
const OUT_DIR = path.resolve(__dirname, "../../09_원본데이터");

const NEW_VENDORS = [
  "서울 바스켓",
  "모토텍",
  "인잡타워",
  "리치몬드 호텔",
  "메디컬 시티",
  "스탠다드 보험회사",
  "KPOP 안경원",
  "돈네누",
  "고기베지",
  "CHINK IN",
  "강변",
];

const PERMS = "확인권,조회권,입력권,업소관리,행사관리,서비스관리,연락처관리,회원관리"; // 임원관리 제외
const LIMIT = 50_000;
// 정관: 회장·임원 임기 2년. 회계연도(12/1~11/30)에 맞춘다.
const TERM_START = "2026-12-01";
const TERM_END = "2028-11-30";

type NewOfficer = { name: string; role: string; memberNo?: string; email: string };
const NEW_OFFICERS: NewOfficer[] = [
  { name: "김인용", role: "회장", memberNo: "M0049", email: "nsleader79@naver.com" },
  { name: "강명걸", role: "부회장", email: "of07@ika-iloilo.org" },
  { name: "이재균", role: "홍보부장", email: "of08@ika-iloilo.org" },
  { name: "엄태영", role: "대외협력국장", email: "of09@ika-iloilo.org" },
  { name: "Jen", role: "비서", email: "of10@ika-iloilo.org" },
];
const OLD_SEED_OFFICERS = ["OF01", "OF02", "OF03", "OF04", "OF05"];

const POOL = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
function rand(len: number): string {
  const b = randomBytes(len);
  let s = "";
  for (let i = 0; i < len; i++) s += POOL[b[i] % POOL.length];
  return s;
}

async function main() {
  const services = await prisma.service.findMany({ where: { isPublic: false } });
  const inactiveVendors = await prisma.vendor.findMany({ where: { status: "INACTIVE" } });
  const conflicts = await prisma.conflictOfInterest.findMany();
  const approvalsUsingVendors = await prisma.approval.count({
    where: { OR: [{ vendorId: { not: null } }, { conflictId: { not: null } }] },
  });
  const vendorsAll = await prisma.vendor.findMany({ orderBy: { vendorId: "asc" } });
  const officersAll = await prisma.officer.findMany({ orderBy: { officerId: "asc" } });
  const members = await prisma.member.findMany({ select: { memberNo: true, name: true } });

  const existingNames = new Set(vendorsAll.map((v) => v.name));
  const vendorsToAdd = NEW_VENDORS.filter((n) => !existingNames.has(n));

  console.log(`[1] 비공개 서비스 삭제 ${services.length}건:`, services.map((s) => `${s.serviceId} ${s.title}`).join(" / "));
  console.log(`[2] 내린 업소 삭제 ${inactiveVendors.length}곳:`, inactiveVendors.map((v) => `${v.vendorId} ${v.name}`).join(" / "));
  console.log(`[3] 이해상충 신고 삭제 ${conflicts.length}건 · 이를 참조하는 승인 ${approvalsUsingVendors}건`);
  console.log(`    새 업소 ${vendorsToAdd.length}곳:`, vendorsToAdd.join(", "));
  console.log(`[4] 옛 시드 임원 INACTIVE:`, OLD_SEED_OFFICERS.join(","));
  for (const o of NEW_OFFICERS) {
    const m = o.memberNo ?? members.find((x) => x.name === o.name)?.memberNo;
    console.log(`    ${o.role} ${o.name} → 회원 ${m ?? "(새로 등록)"} / ${o.email}`);
  }
  console.log(`    전 임원 승인한도 → ₱${LIMIT.toLocaleString()}`);

  if (approvalsUsingVendors > 0) throw new Error("승인 기록이 업소/이해상충을 참조합니다. 중단.");
  for (const o of NEW_OFFICERS) {
    const clash = officersAll.find((x) => x.email.toLowerCase() === o.email.toLowerCase());
    if (clash) throw new Error(`이메일 ${o.email} 을 ${clash.officerId} 가 이미 씁니다. 중단.`);
  }

  if (!APPLY) {
    console.log("\n드라이런입니다. 반영하려면 --apply");
    return;
  }

  // ── 백업 ──
  mkdirSync(OUT_DIR, { recursive: true });
  const backupPath = path.join(OUT_DIR, `백업_${TODAY}_서비스업소임원정리.json`);
  writeFileSync(
    backupPath,
    JSON.stringify({ takenAt: new Date().toISOString(), services, vendorsAll, conflicts, officersAll }, null, 2),
    "utf8",
  );
  console.log("백업:", backupPath);

  // 비밀번호 해시는 트랜잭션 밖에서 미리 만든다(bcrypt 가 느리다)
  const creds = await Promise.all(
    NEW_OFFICERS.map(async (o) => {
      const plain = rand(10);
      return { ...o, plain, hash: await bcrypt.hash(plain, 12) };
    }),
  );

  const created: { officerId: string; memberNo: string; name: string; role: string; email: string; plain: string }[] = [];

  await prisma.$transaction(
    async (tx) => {
      const last = await tx.auditLog.findFirst({ orderBy: { logId: "desc" }, select: { logId: true } });
      let n = last ? Number(last.logId.replace(/\D/g, "")) : 0;
      const log = (tableName: string, recordKey: string, beforeValue: string, afterValue: string, note: string, severity = "WARN") =>
        tx.auditLog.create({
          data: {
            logId: "AU-" + String(++n).padStart(6, "0"),
            actor: ACTOR,
            tableName,
            recordKey,
            beforeValue: beforeValue.slice(0, 500),
            afterValue: afterValue.slice(0, 500),
            changeType: "SCRIPT",
            severity,
            note,
          },
        });

      // 1. 서비스
      for (const s of services) {
        await tx.service.delete({ where: { serviceId: s.serviceId } });
        await log("Service", s.serviceId, s.title, "(삭제)", "비공개 서비스 삭제 — 대표 지시 2026-12-10");
      }

      // 3-a. 이해상충 신고 (업소 삭제 전에 먼저 — FK)
      for (const c of conflicts) {
        await tx.conflictOfInterest.delete({ where: { conflictId: c.conflictId } });
        await log("ConflictOfInterest", c.conflictId, `${c.declarerName} ↔ ${c.counterpartyName}`, "(삭제)", "이해관계 제도 폐지 — 대표 지시 2026-12-10");
      }

      // 2. 내린 업소
      for (const v of inactiveVendors) {
        await tx.vendor.delete({ where: { vendorId: v.vendorId } });
        await log("Vendor", v.vendorId, v.name, "(삭제)", "목록에서 내린 업소 삭제 — 대표 지시 2026-12-10");
      }

      // 3-b. 남은 업소의 이해관계 표시 비움
      const cleared = await tx.vendor.updateMany({
        data: { relatedParty: false, relatedMemberNo: null, ownershipPct: null },
      });
      await log("Vendor", "*", "", `이해관계·관련회원·지분율 비움 ${cleared.count}곳`, "이해관계 제도 폐지 — 대표 지시 2026-12-10");

      // 3-c. 새 업소
      const lastV = await tx.vendor.findFirst({ orderBy: { vendorId: "desc" }, select: { vendorId: true } });
      let vn = lastV ? Number(lastV.vendorId.replace(/\D/g, "")) : 0;
      for (const name of vendorsToAdd) {
        const vendorId = "VD" + String(++vn).padStart(3, "0");
        await tx.vendor.create({
          data: { vendorId, name, status: "ACTIVE", note: "2026-12-10 대표 지시로 등록 — 업종·연락처·주소 보완 필요" },
        });
        await log("Vendor", vendorId, "", name, "업소 등록 — 대표 지시 2026-12-10", "INFO");
      }

      // 4-a. 옛 시드 임원 차단
      for (const id of OLD_SEED_OFFICERS) {
        const o = await tx.officer.findUnique({ where: { officerId: id } });
        if (!o || o.status === "INACTIVE") continue;
        await tx.officer.update({ where: { officerId: id }, data: { status: "INACTIVE" } });
        await log("Officer", id, `${o.name}(${o.role}) ACTIVE`, "INACTIVE", "새 임원진 등록으로 옛 시드 임원 로그인 차단 — 대표 지시 2026-12-10", "CRITICAL");
      }

      // 4-b. 새 임원 (회원이 아니면 회원부터 등록 — Officer.memberNo 가 필수 FK)
      const memberRows = await tx.member.findMany({ select: { memberNo: true, name: true } });
      let maxM = 0;
      for (const r of memberRows) {
        const k = Number(r.memberNo.replace(/\D/g, ""));
        if (Number.isFinite(k) && k < 9000 && k > maxM) maxM = k;
      }
      const lastO = await tx.officer.findMany({ select: { officerId: true } });
      let on = 0;
      for (const r of lastO) {
        const k = Number(r.officerId.replace(/\D/g, ""));
        if (k < 90 && k > on) on = k; // OF99 시스템 관리자 대역 제외
      }

      for (const c of creds) {
        let memberNo = c.memberNo ?? memberRows.find((x) => x.name === c.name)?.memberNo;
        if (!memberNo) {
          memberNo = "M" + String(++maxM).padStart(4, "0");
          let token = rand(8);
          while (await tx.member.findUnique({ where: { linkToken: token } })) token = rand(8);
          await tx.member.create({
            data: {
              memberNo,
              name: c.name,
              joinedOn: TODAY,
              memberType: "정회원",
              status: "ACTIVE",
              duesGrade: "정회원",
              linkToken: token,
              note: `임원(${c.role}) 등록을 위해 생성 — 연락처·생년 등 보완 필요 (2026-12-10)`,
              createdBy: ACTOR,
            },
          });
          await log("Member", memberNo, "", `${c.name} (임원 등록용)`, "임원 등록을 위한 회원 생성 — 대표 지시 2026-12-10", "INFO");
        }
        const officerId = "OF" + String(++on).padStart(2, "0");
        await tx.officer.create({
          data: {
            officerId,
            memberNo,
            name: c.name,
            role: c.role,
            termStart: TERM_START,
            termEnd: TERM_END,
            email: c.email,
            permissions: PERMS,
            approvalLimit: LIMIT,
            status: "ACTIVE",
            note: c.email.endsWith("@ika-iloilo.org") ? "로그인 이메일은 임시 주소 — 실제 이메일 확인 필요" : "",
          },
        });
        await tx.officerCredential.create({ data: { officerId, passwordHash: c.hash } });
        await log("Officer", officerId, "", `${c.name} ${c.role} / ${PERMS} / 한도 ${LIMIT}`, "임원 등록 — 대표 지시 2026-12-10", "CRITICAL");
        created.push({ officerId, memberNo, name: c.name, role: c.role, email: c.email, plain: c.plain });
      }

      // 4-c. 전 임원 승인한도
      const lim = await tx.officer.updateMany({ data: { approvalLimit: LIMIT } });
      await log("Officer", "*", "", `승인한도 ${LIMIT} (${lim.count}명)`, "전 임원 승인한도 일괄 — 대표 지시 2026-12-10", "CRITICAL");
    },
    { timeout: 60_000 },
  );

  // 임시 비밀번호 — DB 에는 해시만 있다. 이 파일은 저장소 밖(09_원본데이터)에 둔다.
  const pwPath = path.join(OUT_DIR, `임원_임시비밀번호_${TODAY}.txt`);
  writeFileSync(
    pwPath,
    [
      "임원 로그인: https://hanin-web.vercel.app/officer  (이메일 + 비밀번호)",
      "★ 첫 로그인 후 비밀번호를 바꾸게 하십시오. 이 파일은 공유 후 지우십시오.",
      "",
      ...created.map((c) => `${c.officerId}\t${c.role}\t${c.name}\t${c.memberNo}\t${c.email}\t${c.plain}`),
    ].join("\n"),
    "utf8",
  );
  console.log("임시 비밀번호 파일:", pwPath);

  // ── 재조회 검증 ──
  console.log("\n── 재조회 ──");
  console.log("비공개 서비스:", await prisma.service.count({ where: { isPublic: false } }), "/ 전체", await prisma.service.count());
  console.log("이해상충 신고:", await prisma.conflictOfInterest.count());
  console.log("INACTIVE 업소:", await prisma.vendor.count({ where: { status: "INACTIVE" } }), "/ 이해관계 업소", await prisma.vendor.count({ where: { relatedParty: true } }));
  for (const v of await prisma.vendor.findMany({ orderBy: { vendorId: "asc" } })) console.log("  ", v.vendorId, v.name, v.status);
  for (const o of await prisma.officer.findMany({ orderBy: { officerId: "asc" }, include: { credential: { select: { officerId: true } } } }))
    console.log("  ", o.officerId, o.memberNo, o.name, o.role, o.email, o.status, o.approvalLimit, o.permissions, o.credential ? "pw✓" : "pw✗");
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
