"use server";

import { randomBytes } from "node:crypto";
import { revalidatePath } from "next/cache";

import { prisma } from "@/lib/db";
import { isDateStr, NOTICE_KEY_PREFIX, noticeValue } from "@/lib/domain";
import { requireOfficer, type RequireOfficerOptions } from "@/lib/guard";
import { ROUTES } from "@/lib/site";

import type { ActionState } from "../../_lib/action-state";
import { appendAuditLog, fail, fdStr, ok, toActionError } from "../../_lib/server-utils";
import { NOTICE_BODY_MAX, NOTICE_TITLE_MAX } from "./limits";

/**
 * 홈 공지 올리기·지우기 (대표 지시 2026-12-23). "행사관리" 권한이 있는 임원만.
 * 저장하는 즉시 공개 홈에 나간다. 모든 변경은 감사로그에 남는다.
 */
const GUARD: RequireOfficerOptions = { permissions: ["행사관리"], write: true, screen: "공지 관리" };

export async function createNoticeAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  try {
    const me = await requireOfficer(GUARD);
    const date = fdStr(fd, "date").trim();
    const title = fdStr(fd, "title").replace(/\s+/g, " ").trim();
    const body = fdStr(fd, "body").replace(/\r\n?/g, "\n").trim();

    if (!isDateStr(date)) return fail("날짜를 골라 주십시오.");
    if (!title) return fail("제목을 적어 주십시오.");
    if (title.length > NOTICE_TITLE_MAX) return fail(`제목은 ${NOTICE_TITLE_MAX}자까지 적을 수 있습니다.`);
    if (body.length > NOTICE_BODY_MAX) {
      return fail(`내용은 ${NOTICE_BODY_MAX}자까지 적을 수 있습니다.`, `지금 ${body.length}자입니다.`);
    }

    const key = `${NOTICE_KEY_PREFIX}${Date.now()}-${randomBytes(3).toString("hex")}`;
    const value = noticeValue({ date, title, body });
    await prisma.$transaction(async (tx) => {
      await tx.setting.create({
        data: { key, value, group: "웹앱", description: "홈 공지 — 임원 화면에서 등록", updatedBy: me.email },
      });
      await appendAuditLog(tx, {
        actor: me.email,
        tableName: "Setting",
        recordKey: key,
        fieldName: "value",
        beforeValue: "(없음)",
        afterValue: value,
        changeType: "INSERT",
        note: `홈 공지 등록 by ${me.name}(${me.role})`,
      });
    });

    revalidatePath(ROUTES.home);
    revalidatePath(`${ROUTES.officer}/notices`);
    return ok(`"${title}" 공지를 올렸습니다. 지금 홈페이지에 보입니다.`);
  } catch (e) {
    return toActionError(e);
  }
}

export async function deleteNoticeAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  try {
    const me = await requireOfficer(GUARD);
    const key = fdStr(fd, "key");
    // ★ 이 검사가 없으면 폼을 고쳐 보내 회비 단가 같은 다른 설정을 지울 수 있다.
    if (!key.startsWith(NOTICE_KEY_PREFIX)) return fail("공지가 아닌 항목은 지울 수 없습니다.");

    const removed = await prisma.$transaction(async (tx) => {
      const row = await tx.setting.findUnique({ where: { key } });
      if (!row) return false;
      const r = await tx.setting.deleteMany({ where: { key } });
      if (r.count === 0) return false;
      await appendAuditLog(tx, {
        actor: me.email,
        tableName: "Setting",
        recordKey: key,
        fieldName: "value",
        beforeValue: row.value,
        afterValue: "(삭제)",
        changeType: "EDIT",
        severity: "WARN",
        note: `홈 공지 삭제 by ${me.name}(${me.role})`,
      });
      return true;
    });

    revalidatePath(ROUTES.home);
    revalidatePath(`${ROUTES.officer}/notices`);
    return ok(removed ? "공지를 지웠습니다." : "이미 지워진 공지입니다.");
  } catch (e) {
    return toActionError(e);
  }
}
