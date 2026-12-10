import "server-only";

import { prisma } from "@/lib/db";
import {
  cardPeriodsFrom,
  cfgNum,
  evaluateMemberCard,
  fiscalYearOf,
  loadSettings,
  todayManila,
  type CardVerdict,
} from "@/lib/domain";
import { absoluteUrl, ROUTES } from "@/lib/site";

import { toViewUrl } from "../../officer/_lib/evidence-view";

/**
 * 회원 한 명의 사진·회원증 상태를 읽어 온다 (P3).
 *
 * ★ 인자로 받은 회원번호는 **가드가 돌려준 값**이어야 한다.
 *   이 함수는 그것을 확인할 방법이 없다 — 호출 화면이 requireMember(토큰) 또는
 *   requireMemberSession() 을 통과한 뒤에만 부른다. 폼·쿼리스트링에서 온 회원번호를
 *   여기에 넣으면 남의 사진 서명 URL 이 발급된다.
 *
 * ★ 서명 URL 은 여기서 만든다. 비공개 Blob 원본 URL 은 화면으로 내보내지 않는다 —
 *   원본이 HTML 에 박히면 그 문자열이 그대로 남의 손에 넘어갈 수 있다(서명은 10분짜리다).
 *
 * 회원증 유효/무효는 저장하지 않고 부를 때마다 다시 센다(domain/memberCard.ts 주석 참조).
 * 기준은 회원 기간(06_회비고지.validFrom~validUntil — 회비 완납일부터 1년)과 오늘(마닐라)이다.
 */
export type MemberCardData = {
  member: {
    memberNo: string;
    name: string;
    /** 성명_영문(대문자). "" 이면 회원증(화면·PNG)이 영문 줄을 그리지 않는다 */
    nameEn: string;
    memberType: string;
    status: string;
    linkToken: string;
  };
  /** 아직 사진을 한 장도 올리지 않았으면 null */
  card: {
    photoStatus: string;
    photoRejectReason: string;
    photoUploadedAt: Date | null;
    photoConsentAt: Date | null;
    verifyToken: string;
  } | null;
  /** 판정 결과. 오늘 유효한 회원 기간은 verdict.period (유효할 때만 표시한다) */
  verdict: CardVerdict;
  /** 본인에게만 보여 줄 사진. 서명 URL(10분). 사진이 없으면 "" */
  photoViewUrl: string;
  /** QR 이 가리킬 절대 주소. 사진(=카드 행)이 없으면 "" */
  verifyUrl: string;
  /** 설정 '회계연도' — 회원증 판정에는 쓰지 않는다. 포털이 "올해 고지" 를 고를 때만 쓴다 */
  fiscalYear: number;
};

export async function loadMemberCardData(memberNo: string): Promise<MemberCardData> {
  const settings = await loadSettings(prisma);
  const fiscalYear = cfgNum(settings, "회계연도", fiscalYearOf(todayManila()));

  const [member, card, invoices] = await Promise.all([
    prisma.member.findUniqueOrThrow({
      where: { memberNo },
      select: { memberNo: true, name: true, nameEn: true, memberType: true, status: true, linkToken: true },
    }),
    prisma.memberCard.findUnique({
      where: { memberNo },
      select: {
        photoUrl: true,
        photoStatus: true,
        photoRejectReason: true,
        photoUploadedAt: true,
        photoConsentAt: true,
        verifyToken: true,
      },
    }),
    // 회원 기간이 있는 고지 전부(연도 무관) — 이어붙인 다음 기간까지 봐야 하므로 한 해로 좁히지 않는다
    prisma.duesInvoice.findMany({
      where: { memberNo, validFrom: { not: null } },
      select: { status: true, unpaidAmount: true, validFrom: true, validUntil: true },
    }),
  ]);

  const verdict = evaluateMemberCard({
    memberStatus: member.status,
    photoStatus: card?.photoStatus ?? "",
    periods: cardPeriodsFrom(invoices),
    today: todayManila(),
  });

  return {
    member,
    card: card
      ? {
          photoStatus: card.photoStatus,
          photoRejectReason: card.photoRejectReason,
          photoUploadedAt: card.photoUploadedAt,
          photoConsentAt: card.photoConsentAt,
          verifyToken: card.verifyToken,
        }
      : null,
    verdict,
    photoViewUrl: card?.photoUrl ? await toViewUrl(card.photoUrl) : "",
    verifyUrl: card ? absoluteUrl(ROUTES.verify(card.verifyToken)) : "",
    fiscalYear,
  };
}
