import type { Metadata } from "next";

import {
  Alert,
  Card,
  CardBody,
  CardHeader,
  LinkButton,
  PageContainer,
  PageHeader,
  Stack,
} from "@/components/ui";
import { ORG_NAME, ROUTES, absoluteUrl } from "@/lib/site";

import { BYLAWS, BYLAWS_ANNEX, BYLAWS_HEADER } from "./bylaws-text";

export const metadata: Metadata = {
  title: "정관",
  description:
    "일로일로 한인회 정관(3차 수정본) 전문. 회원 구분, 회비(연 1,500페소, 12월 1일~11월 30일), 임원, 총회, 선거 규정.",
  alternates: { canonical: ROUTES.bylaws },
  openGraph: {
    type: "article",
    locale: "ko_KR",
    url: absoluteUrl(ROUTES.bylaws),
    siteName: ORG_NAME,
    title: `정관 · ${ORG_NAME}`,
    description: "일로일로 한인회 정관 전문과, 홈페이지·회원증·회계에 어떻게 적용되는지.",
    // 페이지에서 openGraph 를 정의하면 루트 og:image 가 사라진다 — 기본 카드를 다시 가리킨다.
    images: [{ url: "/opengraph-image", width: 1200, height: 630, alt: `${ORG_NAME} 정관` }],
  },
};

/**
 * 정관이 시스템에 어떻게 반영되어 있는지 — 회원이 "왜 회원증이 11월 30일에 끝나나" 를 스스로 찾을 수 있게.
 * 문구를 바꾸려면 실제 동작(src/lib/domain/money.ts fiscalYearOf · membershipPeriod.ts)과 같이 바꾼다.
 */
const APPLIED: { article: string; rule: string; where: string }[] = [
  {
    article: "제14조",
    rule: "회계연도·회비 유효기간은 12월 1일부터 다음 해 11월 30일까지입니다. 11월 30일 이후에 낸 회비는 다음 회계연도 회비가 됩니다.",
    where: "디지털 회원증 유효기간(예: 2026.12.01 ~ 2027.11.30), 공개 회계의 연도 구분",
  },
  {
    article: "제13조",
    rule: "교민회비는 연 1,500페소입니다.",
    where: "회원 가입 시 회비 고지, 임원 회비 고지",
  },
  {
    article: "제5조~제11조",
    rule: "회원은 정회원·준회원·특별회원·명예회원으로 구분합니다. 특별회원(외국인)·명예회원은 집행부 승인을 받습니다.",
    where: "회원증의 회원구분, 임원 회원 관리 화면",
  },
  {
    article: "제15조",
    rule: "연 30,000페소 이상 후원하신 교민은 그해 정회원 자격을 가지며 그해 교민회비가 면제됩니다.",
    where: "총무가 회원 등급·회비 고지에서 면제 처리",
  },
  {
    article: "제20조·제21조",
    rule: "모든 수입·지출을 명료히 기록하고, 회장은 11월 30일까지 결산을 감사에게 보고합니다.",
    where: "공개 회계(합계·잔액), 회원 전용 수입·지출 내역(건별)",
  },
];

export default function BylawsPage() {
  return (
    <PageContainer>
      <PageHeader
        title="정관"
        titleEn="Bylaws"
        breadcrumb={[
          { href: ROUTES.home, label: "홈" },
          { href: ROUTES.about, label: "한인회 소개" },
        ]}
        description={`${ORG_NAME} 정관 전문입니다. 한인회의 회원·회비·임원·총회·선거는 이 정관을 따릅니다.`}
      />

      <Stack gap="md">
        <Card as="section">
          <CardHeader title="홈페이지에 적용된 정관 규정" headingLevel={2} />
          <CardBody>
            <ul className="space-y-3">
              {APPLIED.map((a) => (
                <li key={a.article}>
                  <a className="link-ika font-semibold" href={`#art-${a.article.match(/\d+/)?.[0]}`}>
                    {a.article}
                  </a>{" "}
                  — {a.rule}
                  <div className="text-sm text-ink-muted">적용: {a.where}</div>
                </li>
              ))}
            </ul>
          </CardBody>
        </Card>

        <Card as="aside">
          <CardHeader title="목차" headingLevel={2} />
          <CardBody>
            <ol className="grid grid-cols-1 gap-x-6 gap-y-1 sm:grid-cols-2 md:grid-cols-3">
              {BYLAWS.map((c) => (
                <li key={c.no}>
                  <a className="link-ika" href={`#ch-${c.no}`}>
                    제{c.no}장 {c.title}
                  </a>
                  <span className="ml-1 text-sm text-ink-faint">
                    (제{c.articles[0]?.no}조
                    {c.articles.length > 1 ? `~제${c.articles[c.articles.length - 1].no}조` : ""})
                  </span>
                </li>
              ))}
            </ol>
          </CardBody>
        </Card>

        <Card as="article">
          <CardBody>
            <header className="mb-6 border-b border-line pb-4">
              <h2 className="text-xl">{BYLAWS_HEADER[0]}</h2>
              <div className="mt-2 space-y-0.5 text-sm text-ink-muted">
                {BYLAWS_HEADER.slice(1).map((l) => (
                  <p key={l}>{l}</p>
                ))}
              </div>
            </header>

            {BYLAWS.map((c) => (
              <section key={c.no} id={`ch-${c.no}`} className="mb-8 scroll-mt-24">
                <h2 className="mb-3 text-lg">
                  제{c.no}장 {c.title}
                </h2>
                {c.articles.map((a) => (
                  <div key={a.no} id={`art-${a.no}`} className="mb-4 scroll-mt-24">
                    <h3 className="font-semibold">
                      제{a.no}조 {a.title}
                    </h3>
                    <div className="mt-1 space-y-1 text-ink-soft">
                      {a.lines.map((l, i) => (
                        <p
                          key={i}
                          className={/^[ivx]+\./.test(l) ? "pl-8" : /^[A-Z]\./.test(l) ? "pl-4" : undefined}
                        >
                          {l}
                        </p>
                      ))}
                    </div>
                  </div>
                ))}
              </section>
            ))}

            {BYLAWS_ANNEX.length > 0 ? (
              <section id="annex" className="border-t border-line pt-4">
                <h2 className="mb-2 text-lg">별첨</h2>
                <div className="space-y-1 text-sm text-ink-soft">
                  {BYLAWS_ANNEX.map((l, i) => (
                    <p key={i}>{l}</p>
                  ))}
                </div>
              </section>
            ) : null}
          </CardBody>
        </Card>

        <Alert tone="info" title="정관 개정">
          <p>
            정관 개정은 정관개정특별위원회의 공청회를 거쳐 정기총회에서 참석회원 과반수 이상의 동의로
            합니다(제45조). 의견이 있으시면 문의해 주십시오.
          </p>
          <p className="mt-3 flex flex-wrap gap-2">
            <LinkButton href={ROUTES.help} variant="ghost">
              문의하기
            </LinkButton>
            <LinkButton href={ROUTES.join} variant="ghost">
              회원 가입
            </LinkButton>
          </p>
        </Alert>
      </Stack>
    </PageContainer>
  );
}
