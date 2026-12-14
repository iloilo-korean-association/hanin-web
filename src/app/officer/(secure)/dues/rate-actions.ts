"use server";

import { revalidatePath } from "next/cache";

import { prisma } from "@/lib/db";
import { syncMembershipPeriod } from "@/lib/dues-period";
import {
  assertFyOpen,
  duesAmountLabel,
  duesKrwTableFrom,
  duesStatusFor,
  duesTableFrom,
  fiscalYearStart,
  loadSettings,
  todayManila,
} from "@/lib/domain";
import { requireOfficer } from "@/lib/guard";
import { DUES_GRADES } from "@/lib/validators";

import type { ActionState } from "../../_lib/action-state";
import { appendAuditLog, fail, fdBool, fdStr, ok, toActionError } from "../../_lib/server-utils";
import { duesContextFrom } from "./plan-data";

/**
 * 회비 금액 설정 — 임원이 홈페이지에서 회비 단가(페소)와 원화 대체 금액을 바꾼다. (대표 지시 2026-12-14)
 *
 *  · 페소 금액  → Setting '회비단가.<등급>'  (고지·장부가 쓰는 기준 금액)
 *  · 원화 금액  → Setting '회비원화.<등급>'  (원화로 낼 때의 금액. 표시용 — 장부는 환율로 페소 환산)
 *
 * ★ 입력권이 있는 임원만. 감사 계정은 막는다. 모든 변경은 감사로그 CRITICAL.
 * ★ "올해 고지에도 적용" 을 체크하면 그 회계연도 고지 금액을 새 단가로 맞춘다.
 *   - 임원이 따로 면제해 준 고지(면제사유가 '회비 단가 0원 등급' 이 아닌 면제)는 건드리지 않는다.
 *   - 납부금액은 그대로 두고 미납 = 고지 - 납부 로 다시 계산한다. 상태·회원 기간도 같이 맞춘다.
 *   체크하지 않으면 앞으로 만드는 고지(가입·일괄 생성·장부 자동 생성)부터 새 금액이 쓰인다.
 */

const PHP_MAX = 1_000_000;
const KRW_MAX = 100_000_000;
const RATE0_REASON = "회비 단가 0원 등급";

function parseAmount(raw: string, max: number): number | null | "bad" {
  const t = raw.replace(/[,\s₱원]/g, "");
  if (t === "") return null;
  if (!/^\d+$/.test(t)) return "bad";
  const n = Number(t);
  return n <= max ? n : "bad";
}

export async function saveDuesRatesAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  try {
    const me = await requireOfficer({ permissions: ["입력권"], write: true, screen: "회비 금액 설정" });

    const settings = await loadSettings(prisma);
    const oldPhp = duesTableFrom(settings);
    const oldKrw = duesKrwTableFrom(settings);

    const nextPhp: Record<string, number> = {};
    const nextKrw: Record<string, number | null> = {};
    for (const g of DUES_GRADES) {
      const p = parseAmount(fdStr(fd, `php_${g}`), PHP_MAX);
      if (p === "bad" || p === null) {
        return fail(`${g} 페소 금액을 0 이상의 숫자로 적어 주십시오.`, "쉼표 없이 숫자만 적어도 됩니다. 예: 2000");
      }
      const k = parseAmount(fdStr(fd, `krw_${g}`), KRW_MAX);
      if (k === "bad") return fail(`${g} 원화 금액을 숫자로 적어 주십시오.`, "원화로 받지 않으면 비워 두십시오. 예: 50000");
      nextPhp[g] = p;
      nextKrw[g] = p === 0 ? null : k && k > 0 ? k : null; // 면제(0원) 등급은 원화 금액도 없다
    }

    const changedGrades = DUES_GRADES.filter(
      (g) => oldPhp[g] !== nextPhp[g] || (oldKrw[g] ?? null) !== nextKrw[g],
    );
    const applyFy = fdBool(fd, "applyCurrentFy");
    if (changedGrades.length === 0 && !applyFy) return ok("바뀐 금액이 없습니다.");

    const ctx = duesContextFrom(settings, todayManila());
    const fy = ctx.fiscalYear;

    const result = await prisma.$transaction(
      async (tx) => {
        for (const g of DUES_GRADES) {
          if (oldPhp[g] !== nextPhp[g]) {
            await tx.setting.upsert({
              where: { key: `회비단가.${g}` },
              create: {
                key: `회비단가.${g}`,
                value: String(nextPhp[g]),
                group: "회비",
                description: `${g} 연회비(페소) — 임원 화면에서 설정`,
                updatedBy: me.email,
              },
              update: { value: String(nextPhp[g]), updatedBy: me.email },
            });
          }
          const ok_ = oldKrw[g] ?? null;
          if (ok_ !== nextKrw[g]) {
            if (nextKrw[g] === null) {
              await tx.setting.deleteMany({ where: { key: `회비원화.${g}` } });
            } else {
              await tx.setting.upsert({
                where: { key: `회비원화.${g}` },
                create: {
                  key: `회비원화.${g}`,
                  value: String(nextKrw[g]),
                  group: "회비",
                  description: `${g} 연회비를 원화로 낼 때의 금액 — 임원 화면에서 설정`,
                  updatedBy: me.email,
                },
                update: { value: String(nextKrw[g]), updatedBy: me.email },
              });
            }
          }
        }
        for (const g of changedGrades) {
          await appendAuditLog(tx, {
            actor: me.email,
            tableName: "Setting",
            recordKey: `회비단가.${g}`,
            fieldName: "value",
            beforeValue: oldPhp[g] === undefined ? "(없음)" : duesAmountLabel(oldPhp[g], oldKrw[g]),
            afterValue: duesAmountLabel(nextPhp[g], nextKrw[g]),
            changeType: "EDIT",
            severity: "CRITICAL",
            note: `회비 금액 변경 by ${me.name}(${me.role})`,
          });
        }

        /* ── 올해 고지에 적용 ── */
        let rebilled = 0;
        let skippedExempt = 0;
        const notes: string[] = [];
        if (applyFy) {
          await assertFyOpen(tx, fiscalYearStart(fy)); // I5 — 마감된 해의 고지는 고치지 않는다
          const invoices = await tx.duesInvoice.findMany({ where: { fiscalYear: fy } });
          for (const inv of invoices) {
            const rate = nextPhp[inv.duesGrade];
            if (rate === undefined || inv.billedAmount === rate) continue;
            if (inv.status === "면제" && inv.exemptReason !== RATE0_REASON) {
              skippedExempt++;
              continue;
            }
            const unpaid = rate - inv.paidAmount;
            const status = duesStatusFor(rate, inv.paidAmount);
            await tx.duesInvoice.update({
              where: { invoiceId: inv.invoiceId },
              data: {
                billedAmount: rate,
                unpaidAmount: unpaid,
                status,
                exemptReason: rate === 0 ? RATE0_REASON : inv.exemptReason === RATE0_REASON ? "" : inv.exemptReason,
              },
            });
            await appendAuditLog(tx, {
              actor: me.email,
              tableName: "DuesInvoice",
              recordKey: inv.invoiceId,
              fieldName: "billedAmount",
              beforeValue: `${inv.billedAmount} / ${inv.status}`,
              afterValue: `${rate} / ${status}`,
              changeType: "EDIT",
              severity: "WARN",
              relatedKey: inv.memberNo,
              note: `회비 금액 변경을 ${fy} 회계연도 고지에 적용 by ${me.name}(${me.role})`,
            });
            const pc = await syncMembershipPeriod(tx, inv.invoiceId, {
              actor: me.email,
              via: "회비 금액 변경",
              exemptFrom: todayManila(),
            });
            if (pc.kind === "cleared") notes.push(`${inv.memberName} 회원 기간 삭제(미납 발생)`);
            if (pc.kind === "granted") notes.push(`${inv.memberName} 회원 기간 부여`);
            rebilled++;
          }
        }
        return { rebilled, skippedExempt, notes };
      },
      { timeout: 30_000 },
    );

    revalidatePath("/officer/dues");
    revalidatePath("/join");
    revalidatePath("/services");
    revalidatePath("/officer/members");

    const regular = duesAmountLabel(nextPhp["정회원"], nextKrw["정회원"]);
    return ok(
      `회비 금액을 저장했습니다. 정회원 ${regular}.` +
        (applyFy
          ? ` ${fy} 회계연도 고지 ${result.rebilled}건을 새 금액으로 맞췄습니다.` +
            (result.skippedExempt ? ` 따로 면제된 고지 ${result.skippedExempt}건은 그대로 두었습니다.` : "") +
            (result.notes.length ? ` (${result.notes.join(", ")})` : "")
          : " 앞으로 만드는 고지부터 적용됩니다."),
    );
  } catch (e) {
    return toActionError(e);
  }
}
