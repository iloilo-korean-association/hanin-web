"use server";

import { revalidatePath } from "next/cache";

import { prisma } from "@/lib/db";
import { requireOfficer } from "@/lib/guard";

import type { ActionState } from "../../_lib/action-state";
import {
  appendAuditLog,
  fail,
  fdStr,
  ok,
  toActionError,
} from "../../_lib/server-utils";

/**
 * 업소 관리.
 *
 * ★ 물리 삭제를 만들지 않는다. 과거 지출이 이 업소를 상대방으로 참조하고 있어서,
 *   행을 지우면 공개 장부에서 "누구에게 지급했는지" 가 사라진다. 불변식 I1 과 같은 이유다.
 *   대신 status='INACTIVE' 로 바꿔 목록에서 뺀다.
 */

const MAX = { name: 80, aliases: 300, owner: 60, industry: 40, phone: 40, addr: 120, note: 300 };

async function nextVendorId(): Promise<string> {
  const last = await prisma.vendor.findFirst({
    orderBy: { vendorId: "desc" },
    select: { vendorId: true },
  });
  const n = last ? Number(last.vendorId.replace(/\D/g, "")) + 1 : 1;
  return "VD" + String(n).padStart(3, "0");
}

export async function saveVendorAction(
  _prev: ActionState,
  fd: FormData,
): Promise<ActionState> {
  try {
    const me = await requireOfficer({
      permissions: ["업소관리"],
      write: true,
      screen: "업소 관리",
    });

    const vendorId = fdStr(fd, "vendorId").trim();
    const name = fdStr(fd, "name").trim().slice(0, MAX.name);
    if (!name) return fail("업소명을 입력해 주십시오.");

    // 이해관계·지분율 표시는 폐지했다(대표 지시 2026-12-10). 저장할 때마다 비워 둔다.
    const relatedParty = false;
    const relatedMemberNo = null;
    const ownershipPct = null;

    const data = {
      name,
      // 영문 상호 등 다른 표기 (검색용)
      aliases: fdStr(fd, "aliases").trim().slice(0, MAX.aliases),
      ownerName: fdStr(fd, "ownerName").trim().slice(0, MAX.owner),
      industry: fdStr(fd, "industry").trim().slice(0, MAX.industry),
      phone: fdStr(fd, "phone").trim().slice(0, MAX.phone),
      address: fdStr(fd, "address").trim().slice(0, MAX.addr),
      relatedParty,
      relatedMemberNo,
      ownershipPct,
      note: fdStr(fd, "note").trim().slice(0, MAX.note),
      status: fdStr(fd, "status").trim() === "INACTIVE" ? "INACTIVE" : "ACTIVE",
    };

    const isNew = !vendorId;
    const id = isNew ? await nextVendorId() : vendorId;
    const before = isNew ? null : await prisma.vendor.findUnique({ where: { vendorId: id } });
    if (!isNew && !before) return fail(`업소 ${id} 를 찾을 수 없습니다.`);

    await prisma.$transaction(async (tx) => {
      if (isNew) {
        await tx.vendor.create({ data: { vendorId: id, since: null, tin: "", ...data } });
      } else {
        await tx.vendor.update({ where: { vendorId: id }, data });
      }
      await appendAuditLog(tx, {
        actor: me.email,
        tableName: "Vendor",
        recordKey: id,
        changeType: isNew ? "INSERT" : "EDIT",
        severity: "INFO",
        beforeValue: before ? `${before.name} / ${before.industry} / ${before.status}` : "",
        afterValue: `${data.name} / ${data.industry} / ${data.status}`,
        note: `업소 ${isNew ? "등록" : "수정"} by ${me.name}(${me.role})`,
      });
    });

    revalidatePath("/biz");
    revalidatePath("/ledger");
    revalidatePath("/officer/vendors");
    return ok(`${id} ${name} — ${isNew ? "등록했습니다" : "수정했습니다"}.`);
  } catch (e) {
    return toActionError(e);
  }
}

/** 비활성 ↔ 활성 토글. 삭제 대신 이것을 쓴다. */
export async function toggleVendorAction(
  _prev: ActionState,
  fd: FormData,
): Promise<ActionState> {
  try {
    const me = await requireOfficer({
      permissions: ["업소관리"],
      write: true,
      screen: "업소 관리",
    });
    const id = fdStr(fd, "vendorId").trim();
    const v = await prisma.vendor.findUnique({ where: { vendorId: id } });
    if (!v) return fail(`업소 ${id} 를 찾을 수 없습니다.`);

    const next = v.status === "ACTIVE" ? "INACTIVE" : "ACTIVE";
    await prisma.$transaction(async (tx) => {
      await tx.vendor.update({ where: { vendorId: id }, data: { status: next } });
      await appendAuditLog(tx, {
        actor: me.email,
        tableName: "Vendor",
        recordKey: id,
        fieldName: "status",
        beforeValue: v.status,
        afterValue: next,
        changeType: "EDIT",
        severity: "INFO",
        note: `업소 ${next === "INACTIVE" ? "비활성" : "활성"} by ${me.name}(${me.role})`,
      });
    });

    revalidatePath("/biz");
    revalidatePath("/officer/vendors");
    return ok(
      next === "INACTIVE"
        ? `${v.name} 을(를) 목록에서 내렸습니다. 과거 거래 기록은 그대로 남습니다.`
        : `${v.name} 을(를) 다시 목록에 올렸습니다.`,
    );
  } catch (e) {
    return toActionError(e);
  }
}
