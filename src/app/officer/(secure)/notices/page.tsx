import type { Metadata } from "next";

import { GuardDenied, LinkButton, PageContainer, PageHeader, Stack } from "@/components/ui";
import { prisma } from "@/lib/db";
import { loadSettings, noticesFrom, todayManila } from "@/lib/domain";
import { isGuardError, requireOfficer } from "@/lib/guard";
import { ROUTES } from "@/lib/site";

import { NoticeAdmin } from "./NoticeAdmin";

/** /officer/notices — 홈 공지 관리. 열람은 조회권, 올리기·지우기는 행사관리. */
export const metadata: Metadata = {
  title: "공지 관리",
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

export default async function NoticesPage() {
  let me;
  try {
    me = await requireOfficer({ permissions: ["조회권"], screen: "공지 관리" });
  } catch (e) {
    if (!isGuardError(e)) throw e;
    return (
      <PageContainer>
        <PageHeader title="공지 관리" breadcrumb={[{ href: ROUTES.officer, label: "임원" }]} />
        <GuardDenied message={e.message} howToFix={e.howToFix} />
      </PageContainer>
    );
  }

  const notices = noticesFrom(await loadSettings(prisma));
  const readOnlyReason = me.isAuditor
    ? "감사 계정은 읽기 전용입니다."
    : me.can("행사관리")
      ? null
      : '"행사관리" 권한이 있는 임원만 공지를 올리고 지울 수 있습니다.';

  return (
    <PageContainer>
      <PageHeader
        title="공지 관리"
        titleEn="Notices"
        description="홈페이지 첫 화면의 “최근 공지”를 올리고 지웁니다. 최근 5건이 펼쳐져 보이고 나머지는 접힙니다."
        breadcrumb={[{ href: ROUTES.officer, label: "임원" }]}
        actions={<LinkButton href={ROUTES.home}>홈페이지에서 보기</LinkButton>}
      />
      <Stack gap="lg">
        <NoticeAdmin notices={notices} today={todayManila()} readOnlyReason={readOnlyReason} />
      </Stack>
    </PageContainer>
  );
}
