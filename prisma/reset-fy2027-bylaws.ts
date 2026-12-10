/**
 * 정관 반영 · 회계 새 출발 (2026-12-10 대표 지시)
 *
 *   대표 지시 원문:
 *     "저번에 내가 요청해서 만들었던 회원 리스트 모두 삭제해줘"
 *     "회계년도 관련해서 이전꺼 다 지우고 26년 12월부터 새로 시작하게 할거야"
 *     "회원증에 있는 유효 기간을 2026년 12월1부터 ~2027년 11월30일 변경해줘"
 *     "한인회 정관 … 이 정관대로 진행할거니까 시스템에 업데이트 해줘"
 *
 * ── 하는 일 ────────────────────────────────────────────────────────────
 *  ① 백업 — 지우는 행 전부 + 바꾸는 설정의 이전 값을 JSON 으로 저장소 밖(../09_원본데이터/)에 쓴다.
 *  ② 회원 삭제 — 2026-10-22 엑셀 일괄 등록(createdBy='dues-excel-register') 회원만.
 *     웹 가입 회원(WEB)·시스템 계정(M9999)·임원 계정(M0001~M0005)은 건드리지 않는다.
 *  ③ 회계 초기화 — 거래·회비고지·장부 임포트·납부자 별칭·기부·회계연도·영수증 채번을 전부 지운다.
 *     감사로그(AuditLog)는 지우지 않는다 — 지웠다는 사실 자체가 남아야 한다.
 *  ④ 2027 회계연도(2026-12-01 ~ 2027-11-30, 정관 제14조) 개시.
 *  ⑤ 설정 — 회계연도·회비 단가(정관 제13조 1,500페소)·고지일/납기일·회원 등급(정관 제5조).
 *  ⑥ 남은 활동 회원(M9999 제외)에게 2027 회계연도 회비고지(미납)를 만든다.
 *
 * 실행:
 *   npx tsx prisma/reset-fy2027-bylaws.ts           ← 드라이런(기본). 아무것도 쓰지 않는다
 *   npx tsx prisma/reset-fy2027-bylaws.ts --apply   ← 실제 적용 (★ 운영 DB — 대표 지시 후에만)
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";

import { PrismaClient, type Prisma } from "@prisma/client";

const prisma = new PrismaClient();
const APPLY = process.argv.includes("--apply");
const ACTOR = "SCRIPT:reset-fy2027-bylaws";
const TODAY = "2026-12-10";

const NEW_FY = 2027;
const FY_START = "2026-12-01";
const FY_END = "2027-11-30";
const DUES = 1500; // 정관 제13조 ② "교민회비는 년 1,500 페소"

/** 바꾸거나 새로 넣을 설정. [키, 값, 그룹, 설명] */
const SETTINGS: [string, string, string, string][] = [
  ["회계연도", String(NEW_FY), "회계연도", "진행 중인 회계연도 (정관 제14조 — 12/1~11/30, 끝나는 해로 부른다)"],
  ["회계연도_시작일", FY_START, "회계연도", "정관 제14조"],
  ["회계연도_종료일", FY_END, "회계연도", "정관 제14조·제21조"],
  ["개시선언.기준일시", `${FY_START} 00:00`, "웹앱", "2026-12-10 회계 초기화 — 이 시각 이전 장부는 시스템에 없다"],
  ["회비.고지일", FY_START, "회비", "회계연도 개시일에 고지"],
  ["회비.납기일", "2027-02-28", "회비", "[확인 필요] 기존 운영값(2/28)을 유지. 정관에 납기 규정 없음 — 11/30 까지 납부하면 그 회계연도 정회원(제14조)"],
  ["회비단가.정회원", String(DUES), "회비", "정관 제13조 ② 년 1,500 페소"],
  ["회비단가.준회원", String(DUES), "회비", "[확인 필요] 정관에 별도 금액 없음 — 교민회비(제13조)와 같게 둠"],
  ["회비단가.특별회원", String(DUES), "회비", "[확인 필요] 정관 제10조 외국인 회원. 별도 금액 없음 — 교민회비와 같게 둠"],
  ["회비단가.명예", "0", "회비", "정관 제11조 명예회원 — 면제"],
  ["환율.2027", "0.0417", "환율", "[확인 필요] 2026 값을 그대로 가져옴"],
  ["환율_기준일", FY_START, "환율", ""],
];
/** 정관에 없는 등급 — 지운다 */
const SETTINGS_REMOVE = ["회비단가.학생", "회비단가.법인"];

async function main() {
  const db = prisma;

  /* ── 대상 확인 ── */
  const delMembers = await db.member.findMany({
    where: { createdBy: "dues-excel-register" },
    orderBy: { memberNo: "asc" },
  });
  const delNos = delMembers.map((m) => m.memberNo);
  const keepMembers = await db.member.findMany({
    where: { memberNo: { notIn: delNos } },
    select: { memberNo: true, name: true, status: true, duesGrade: true, createdBy: true },
    orderBy: { memberNo: "asc" },
  });

  // 지우면 안 되는 연결이 있으면 멈춘다
  const [officerLinks, coiLinks, vendorLinks] = await Promise.all([
    db.officer.count({ where: { memberNo: { in: delNos } } }),
    db.conflictOfInterest.count({ where: { declarerMemberNo: { in: delNos } } }),
    db.vendor.count({ where: { relatedMemberNo: { in: delNos } } }),
  ]);
  if (officerLinks || coiLinks) {
    throw new Error(`삭제 대상 회원에 임원(${officerLinks})·이해상충 신고(${coiLinks}) 연결이 있습니다. 중단.`);
  }

  const backup = {
    createdAt: new Date().toISOString(),
    reason: "2026-12-10 대표 지시 — 정관 반영, 엑셀 일괄 등록 회원 삭제, 회계 초기화(2027 회계연도 = 2026-12-01 개시)",
    members: delMembers,
    memberCredentials: await db.memberCredential.findMany({ where: { memberNo: { in: delNos } }, select: { memberNo: true } }),
    memberCards: await db.memberCard.findMany({ where: { memberNo: { in: delNos } } }),
    magicLinks: await db.magicLink.count({ where: { memberNo: { in: delNos } } }),
    outboxMails: await db.outboxMail.findMany({ where: { memberNo: { in: delNos } } }),
    notifyLogs: await db.notifyLog.findMany({ where: { memberNo: { in: delNos } } }),
    vendorsLinked: await db.vendor.findMany({ where: { relatedMemberNo: { in: delNos } } }),
    transactions: await db.transaction.findMany({ orderBy: [{ fiscalYear: "asc" }, { seq: "asc" }] }),
    duesInvoices: await db.duesInvoice.findMany({ orderBy: { invoiceId: "asc" } }),
    importBatches: await db.importBatch.findMany(),
    importRows: await db.importRow.findMany(),
    payerAliases: await db.payerAlias.findMany(),
    donations: await db.donation.findMany(),
    donationUses: await db.donationUse.findMany(),
    eventSignups: await db.eventSignup.findMany({ where: { OR: [{ memberNo: { in: delNos } }, { receiptNo: { not: null } }] } }),
    approvals: await db.approval.findMany(),
    reconciliations: await db.reconciliation.findMany(),
    cashCounts: await db.cashCount.findMany(),
    fiscalYears: await db.fiscalYear.findMany(),
    receiptSequences: await db.receiptSequence.findMany(),
    accounts: await db.account.findMany(),
    funds: await db.fund.findMany(),
    settingsBefore: await db.setting.findMany({
      where: { key: { in: [...SETTINGS.map((s) => s[0]), ...SETTINGS_REMOVE] } },
    }),
  };

  console.log(`대상 DB: ${new URL(process.env.DATABASE_URL ?? "postgres://?").host}`);
  console.log(`모드: ${APPLY ? "★ 적용 (--apply)" : "드라이런 — 쓰지 않음"}`);
  console.log(`\n① 삭제할 회원 ${delMembers.length}명 (createdBy=dues-excel-register): ${delNos[0]} ~ ${delNos[delNos.length - 1]}`);
  console.log(`   남는 회원 ${keepMembers.length}명: ${keepMembers.map((m) => `${m.memberNo} ${m.name}(${m.createdBy})`).join(", ")}`);
  console.log(`   딸린 행 — 비밀번호 ${backup.memberCredentials.length} · 회원증/사진 ${backup.memberCards.length} · 매직링크 ${backup.magicLinks} · 발송함 ${backup.outboxMails.length} · 알림로그 ${backup.notifyLogs.length} · 업소 연결(해제) ${vendorLinks}`);
  console.log(`\n② 회계 초기화 — 거래 ${backup.transactions.length} · 회비고지 ${backup.duesInvoices.length} · 임포트 ${backup.importBatches.length}묶음/${backup.importRows.length}행 · 납부자별칭 ${backup.payerAliases.length} · 기부 ${backup.donations.length}/${backup.donationUses.length} · 승인 ${backup.approvals.length} · 대사 ${backup.reconciliations.length} · 실사 ${backup.cashCounts.length}`);
  console.log(`   회계연도 ${backup.fiscalYears.map((f) => f.year).join(",")} → ${NEW_FY} 하나 (${FY_START} ~ ${FY_END})`);
  console.log(`   계좌 개시잔액(그대로, 개시일만 ${FY_START}): ${backup.accounts.map((a) => `${a.accountId} ${a.name} ${a.openingBalance}`).join(" · ")}`);
  console.log(`   기금 개시잔액: ${backup.funds.map((f) => `${f.fundId} ${f.name} ${f.openingBalance}`).join(" · ")}`);
  console.log(`\n③ 설정`);
  for (const [k, v] of SETTINGS) {
    const before = backup.settingsBefore.find((s) => s.key === k)?.value;
    console.log(`   ${k}: ${before ?? "(없음)"} → ${v}`);
  }
  for (const k of SETTINGS_REMOVE) console.log(`   ${k}: 삭제 (정관 제5조에 없는 등급)`);

  const billTargets = keepMembers.filter((m) => m.status === "ACTIVE" && m.memberNo !== "M9999");
  console.log(`\n④ ${NEW_FY} 회계연도 회비고지(미납) 생성: ${billTargets.map((m) => `${m.memberNo} ${m.name}(${m.duesGrade})`).join(", ")}`);

  if (!APPLY) {
    console.log("\n드라이런 끝. 적용하려면 --apply");
    return;
  }

  /* ── 백업 먼저 (트랜잭션 밖 — 실패해도 백업은 남는다) ── */
  const backupPath = resolve(process.cwd(), "../09_원본데이터/백업_2026-12-10_정관전환_회계초기화.json");
  mkdirSync(dirname(backupPath), { recursive: true });
  writeFileSync(backupPath, JSON.stringify(backup, null, 1), "utf8");
  console.log(`\n백업 저장: ${backupPath}`);

  await db.$transaction(
    async (tx: Prisma.TransactionClient) => {
      let n = 0;
      const last = await tx.auditLog.findFirst({ orderBy: { logId: "desc" }, select: { logId: true } });
      n = last ? Number(last.logId.replace(/\D/g, "")) : 0;
      const audit = (data: { tableName: string; recordKey?: string; beforeValue?: string; afterValue?: string; severity?: string; note: string }) =>
        tx.auditLog.create({
          data: {
            logId: "AU-" + String(++n).padStart(6, "0"),
            actor: ACTOR,
            changeType: "SCRIPT",
            severity: data.severity ?? "WARN",
            tableName: data.tableName,
            recordKey: data.recordKey ?? "",
            beforeValue: (data.beforeValue ?? "").slice(0, 500),
            afterValue: (data.afterValue ?? "").slice(0, 500),
            note: data.note.slice(0, 500),
          },
        });

      /* 회계 — 자식부터 */
      await tx.duesInvoice.deleteMany({});
      await tx.importRow.deleteMany({});
      await tx.importBatch.deleteMany({});
      await tx.payerAlias.deleteMany({});
      await tx.donationUse.deleteMany({});
      await tx.donation.deleteMany({});
      await tx.eventSignup.updateMany({ where: { receiptNo: { not: null } }, data: { receiptNo: null } });
      await tx.reconciliation.deleteMany({});
      await tx.cashCount.deleteMany({});
      await tx.transaction.updateMany({ where: { reversalOfReceiptNo: { not: null } }, data: { reversalOfReceiptNo: null } });
      await tx.transaction.deleteMany({});
      await tx.approval.deleteMany({});
      await tx.receiptSequence.deleteMany({});
      await tx.fiscalYear.deleteMany({});
      await audit({
        tableName: "Transaction",
        beforeValue: `거래 ${backup.transactions.length} · 회비고지 ${backup.duesInvoices.length} · 임포트 ${backup.importRows.length}행 · 별칭 ${backup.payerAliases.length} · 회계연도 ${backup.fiscalYears.map((f) => f.year).join(",")}`,
        afterValue: "(전부 삭제)",
        severity: "CRITICAL",
        note: `대표 지시 2026-12-10 "회계년도 관련해서 이전꺼 다 지우고 26년 12월부터 새로 시작". 백업: 09_원본데이터/백업_2026-12-10_정관전환_회계초기화.json`,
      });

      /* 회원 */
      await tx.memberCredential.deleteMany({ where: { memberNo: { in: delNos } } });
      await tx.memberCard.deleteMany({ where: { memberNo: { in: delNos } } });
      await tx.magicLink.deleteMany({ where: { memberNo: { in: delNos } } });
      await tx.outboxMail.deleteMany({ where: { memberNo: { in: delNos } } });
      await tx.notifyLog.deleteMany({ where: { memberNo: { in: delNos } } });
      await tx.eventSignup.deleteMany({ where: { memberNo: { in: delNos } } });
      await tx.vendor.updateMany({ where: { relatedMemberNo: { in: delNos } }, data: { relatedMemberNo: null } });
      const delRes = await tx.member.deleteMany({ where: { memberNo: { in: delNos } } });
      if (delRes.count !== delNos.length) throw new Error(`회원 삭제 수 불일치 ${delRes.count} ≠ ${delNos.length}`);
      await audit({
        tableName: "Member",
        recordKey: `${delNos[0]}~${delNos[delNos.length - 1]}`,
        beforeValue: delMembers.map((m) => `${m.memberNo} ${m.name}`).join(", "),
        afterValue: "(삭제)",
        severity: "CRITICAL",
        note: `대표 지시 2026-12-10 "저번에 내가 요청해서 만들었던 회원 리스트 모두 삭제" — 2026-10-22 엑셀 일괄 등록 ${delNos.length}명. 백업 JSON 에 원본 보존`,
      });

      /* 2027 회계연도 개시 */
      await tx.fiscalYear.create({
        data: { year: NEW_FY, startDate: FY_START, endDate: FY_END, status: "OPEN", note: "정관 제14조 회계연도(12/1~11/30). 2026-12-10 회계 초기화 후 새 출발" },
      });
      await tx.receiptSequence.create({ data: { fiscalYear: NEW_FY, lastSeq: 0 } });
      await tx.account.updateMany({ data: { openedOn: FY_START } });
      await audit({
        tableName: "FiscalYear",
        recordKey: String(NEW_FY),
        afterValue: `${FY_START} ~ ${FY_END} OPEN`,
        severity: "INFO",
        note: "정관 제14조 회계연도 개시. 계좌 개시일을 2026-12-01 로 — 개시잔액은 [확인 필요] 대표·총무가 입력",
      });

      /* 설정 */
      for (const [key, value, group, description] of SETTINGS) {
        const before = backup.settingsBefore.find((s) => s.key === key);
        await tx.setting.upsert({
          where: { key },
          create: { key, value, group, description, updatedBy: ACTOR },
          update: { value, ...(description ? { description } : {}), updatedBy: ACTOR },
        });
        await audit({ tableName: "Setting", recordKey: key, beforeValue: before?.value ?? "(없음)", afterValue: value, severity: "INFO", note: "정관 반영 2026-12-10" });
      }
      for (const key of SETTINGS_REMOVE) {
        const before = backup.settingsBefore.find((s) => s.key === key);
        if (!before) continue;
        await tx.setting.delete({ where: { key } });
        await audit({ tableName: "Setting", recordKey: key, beforeValue: before.value, afterValue: "(삭제)", severity: "INFO", note: "정관 제5조에 없는 등급" });
      }

      /* 남은 회원 — 정관에 없는 등급이면 정회원으로, 2027 고지 생성 */
      let seq = 0;
      for (const m of billTargets) {
        let grade = m.duesGrade;
        if (!["정회원", "준회원", "특별회원", "명예"].includes(grade)) {
          await tx.member.update({ where: { memberNo: m.memberNo }, data: { duesGrade: "정회원", memberType: "정회원" } });
          await audit({ tableName: "Member", recordKey: m.memberNo, beforeValue: grade, afterValue: "정회원", severity: "INFO", note: "정관 제5조에 없는 등급 정리" });
          grade = "정회원";
        }
        const rate = grade === "명예" ? 0 : DUES;
        const invoiceId = `DU-${NEW_FY}-${String(++seq).padStart(4, "0")}`;
        await tx.duesInvoice.create({
          data: {
            invoiceId,
            fiscalYear: NEW_FY,
            memberNo: m.memberNo,
            memberName: m.name,
            duesGrade: grade,
            billedAmount: rate,
            billedOn: TODAY,
            dueOn: "2027-02-28",
            paidAmount: 0,
            unpaidAmount: rate,
            status: rate === 0 ? "면제" : "미납",
            exemptReason: rate === 0 ? "회비 단가 0원 등급" : "",
            validFrom: rate === 0 ? FY_START : null,
            validUntil: rate === 0 ? FY_END : null,
            note: "2027 회계연도 개시 고지 (회계 초기화 2026-12-10)",
          },
        });
        await audit({ tableName: "DuesInvoice", recordKey: invoiceId, afterValue: `${m.memberNo} ${grade} ${rate}`, severity: "INFO", note: "2027 회계연도 개시 고지" });
      }
    },
    { maxWait: 30_000, timeout: 180_000 },
  );

  /* 재조회 검증 */
  const after = {
    members: await db.member.count(),
    deletedLeft: await db.member.count({ where: { memberNo: { in: delNos } } }),
    tx: await db.transaction.count(),
    dues: await db.duesInvoice.findMany({ select: { invoiceId: true, memberNo: true, status: true, billedAmount: true } }),
    fy: await db.fiscalYear.findMany(),
    rseq: await db.receiptSequence.findMany(),
    settings: await db.setting.findMany({ where: { key: { in: [...SETTINGS.map((s) => s[0]), ...SETTINGS_REMOVE] } }, select: { key: true, value: true } }),
  };
  console.log("\n재조회:", JSON.stringify(after, null, 1));
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
