import { GuardDenied, PageContainer, PageHeader, Stack } from "@/components/ui";
import { prisma } from "@/lib/db";
import { currentOfficer } from "@/lib/guard";
import { ROUTES } from "@/lib/site";

import { VendorAdmin, type VendorRowUI } from "./VendorAdmin";

export const dynamic = "force-dynamic";

export default async function VendorsAdminPage() {
  const me = await currentOfficer();
  if (!me) {
    return (
      <PageContainer>
        <GuardDenied
          message="임원 계정으로 로그인해 주십시오."
          howToFix={null}
        />
      </PageContainer>
    );
  }

  // 권한이 없어도 화면은 연다. 목록은 보이고 편집만 잠긴다 —
  // 숨겨 버리면 "내 권한이 어디까지인지" 를 아무도 확인할 수 없다.
  const canEdit = me.can("업소관리") && !me.isAuditor;

  const rows = await prisma.vendor.findMany({ orderBy: { vendorId: "asc" } });
  const ui: VendorRowUI[] = rows.map((v) => ({
    vendorId: v.vendorId,
    name: v.name,
    aliases: v.aliases,
    ownerName: v.ownerName,
    industry: v.industry,
    phone: v.phone,
    address: v.address,
    note: v.note,
    status: v.status,
  }));


  return (
    <PageContainer>
      <PageHeader
        title="업소 관리"
        titleEn="Businesses"
        breadcrumb={[{ href: ROUTES.officer, label: "임원" }]}
        description={
          <>
            업소 안내(<code>/biz</code>) 목록이 이 표에서 나옵니다. 상태를 INACTIVE 로 바꾸면 목록에서
            내려갑니다.
          </>
        }
      />
      <Stack gap="lg">
        <VendorAdmin
          rows={ui}
          readOnly={!canEdit}
          readOnlyReason={
            me.isAuditor
              ? "감사 계정은 읽기 전용입니다. 열람만 가능합니다."
              : '"업소관리" 권한이 없습니다. 관리자에게 요청하십시오.'
          }
        />
      </Stack>
    </PageContainer>
  );
}
