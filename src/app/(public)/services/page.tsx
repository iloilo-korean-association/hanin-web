import type { Metadata } from "next";

import {
  Alert,
  Badge,
  Card,
  CardBody,
  CardHeader,
  EmptyState,
  formatPeso,
  LinkButton,
  PageContainer,
  PageHeader,
  Stack,
  StatLine,
} from "@/components/ui";
import { prisma } from "@/lib/db";
import { ORG_NAME, ROUTES, absoluteUrl } from "@/lib/site";
import { SERVICE_CATEGORIES } from "@/lib/validators";

import { telHref } from "../_data/emergency";

export const metadata: Metadata = {
  title: "서비스",
  description:
    "일로일로 한인회 주요 업무 및 회원 서비스 안내 — 이민국·비자, 은퇴비자, 법인, 변호사·공증, 학교, 차량, 부동산, 통역, 생활정보, 일롱고 교육, 한국문화원.",
  alternates: { canonical: ROUTES.services },
  openGraph: {
    type: "website",
    locale: "ko_KR",
    url: absoluteUrl(ROUTES.services),
    siteName: ORG_NAME,
    title: `서비스 · ${ORG_NAME}`,
    description: "한인회가 교민에게 제공하는 서비스. 신청 방법과 이용료까지 안내합니다.",
    // ★ 페이지에서 openGraph 를 정의하면 루트의 og:image 가 통째로 사라진다(다른 공개 페이지와 동일).
    //   기본 카드를 다시 가리킨다.
    images: [{ url: "/opengraph-image", width: 1200, height: 630, alt: `${ORG_NAME} 서비스` }],
  },
};

/**
 * 서비스별 안내 이미지 (2027년 주요 업무 및 회원 서비스 안내 문서에 실린 것).
 * 이미지는 코드에 둔다 — 서비스 행에는 이미지 칸이 없고, 바뀔 일이 드물다.
 */
const SERVICE_IMAGES: Record<string, { src: string; alt: string; width: number; height: number }> = {
  SV23: { src: "/services/news-card.jpg", alt: "한인회 카드뉴스 예시 — 필리핀 & 일로일로 오늘의 뉴스", width: 900, height: 985 },
  SV24: { src: "/services/ilonggo-card.jpg", alt: "생활 일롱고 카드뉴스 예시 — 오늘의 일로일로 기초 회화 & 단어 5가지", width: 900, height: 985 },
  SV25: { src: "/services/culture-center.jpg", alt: "한인회 사무실 내 한국문화원 개설 안내", width: 1100, height: 733 },
};

/** 임원이 서비스 안내를 고치면 바로 반영돼야 한다. */
export const dynamic = "force-dynamic";

export default async function ServicesPage() {
  // ★ 공개 조건: isPublic && 운영중. 준비·중단 서비스는 공개 화면에 나가지 않는다.
  const services = await prisma.service.findMany({
    where: { isPublic: true, status: "운영중" },
    orderBy: [{ sortOrder: "asc" }, { serviceId: "asc" }],
  });

  // 분류는 enums 의 순서(행정지원 → 생활정착 → 긴급지원 → 교육문화 → 기타)대로 보여준다.
  const byCategory = SERVICE_CATEGORIES.map((category) => ({
    category,
    items: services.filter((s) => s.category === category),
  })).filter((g) => g.items.length > 0);

  return (
    <PageContainer>
      <PageHeader
        title="서비스"
        titleEn="Services"
        breadcrumb={[{ href: ROUTES.home, label: "홈" }]}
        description="교민 여러분의 안정적인 필리핀 생활과 각종 행정업무를 돕는 한인회의 주요 업무와 회원 서비스입니다. 회비·기부금·발전기금으로 운영되며 쓰임새는 공개 회계에서 전부 보실 수 있습니다."
      />

      <Stack gap="md">
        <Alert tone="info" title="📌 서비스 이용 및 처리 비용 안내">
          <p>
            한인회에서 안내·지원하는 업무는 업무의 종류와 처리 과정에 따라 <b>무료 또는 유료</b>로
            진행됩니다. 기본 상담과 일부 교민 지원 서비스는 무료입니다.
          </p>
          <p className="mt-2">
            비자·법인·차량·부동산·변호사·공증 등 외부 기관 및 전문업체를 통한 실제 업무 처리가 필요한
            경우에는 정부기관 수수료, 서류 발급비, 공증비, 변호사 비용, 대행 및 업무 처리비 등 별도의
            비용이 발생할 수 있습니다. <b>업무 진행 전 유료 여부와 예상 비용을 먼저 안내</b>해 드립니다.
          </p>
          <p className="mt-2">
            급한 일이면 먼저{" "}
            <a className="link-ika" href={ROUTES.sos}>
              긴급 연락처
            </a>
            를 확인하십시오.
          </p>
        </Alert>

        {byCategory.length === 0 ? (
          <EmptyState
            icon="🤝"
            title="지금 운영 중인 서비스가 없습니다"
            description="서비스가 준비되면 이 자리에 올라옵니다. 필요한 것이 있으시면 문의해 주십시오."
            action={<LinkButton href={ROUTES.help}>문의하기</LinkButton>}
          />
        ) : (
          byCategory.map(({ category, items }) => (
            <section key={category} aria-labelledby={`svc-${category}`}>
              <h2 id={`svc-${category}`} className="mb-3 text-xl">
                {category}
                <span className="ml-2 text-base font-normal text-ink-muted">{items.length}건</span>
              </h2>
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                {items.map((s) => (
                  <Card key={s.serviceId} as="article" className="h-full">
                    <CardHeader
                      headingLevel={3}
                      title={
                        <span className="flex flex-wrap items-center gap-2">
                          <span>{s.title}</span>
                          <Badge tone={s.feeNote ? "info" : s.fee > 0 ? "warn" : "success"}>
                            {s.feeNote || (s.fee > 0 ? formatPeso(s.fee) : "무료")}
                          </Badge>
                        </span>
                      }
                    />
                    <CardBody>
                      {/*
                        whitespace-pre-line: 임원이 설명을 여러 줄로(불릿으로) 적는다.
                        HTML 은 줄바꿈을 공백으로 뭉개므로 이게 없으면 "- 관광비자 연장 - ECC - 워킹비자…"
                        처럼 한 줄로 붙어 나온다 — 적은 사람이 의도한 모양이 아니다.
                      */}
                      {s.description ? (
                        <p className="whitespace-pre-line text-ink-soft">{s.description}</p>
                      ) : null}
                      {SERVICE_IMAGES[s.serviceId] ? (
                        <a
                          href={SERVICE_IMAGES[s.serviceId].src}
                          target="_blank"
                          rel="noopener"
                          className="mt-3 block overflow-hidden rounded-lg border border-line"
                        >
                          {/* eslint-disable-next-line @next/next/no-img-element -- 정적 안내 이미지. 원본 크기 그대로 링크한다 */}
                          <img
                            src={SERVICE_IMAGES[s.serviceId].src}
                            alt={SERVICE_IMAGES[s.serviceId].alt}
                            width={SERVICE_IMAGES[s.serviceId].width}
                            height={SERVICE_IMAGES[s.serviceId].height}
                            loading="lazy"
                            className="h-auto w-full"
                          />
                        </a>
                      ) : null}
                      {s.howToApply ? (
                        <p className="mt-3 text-sm text-ink-soft">
                          <b className="text-ink">신청 방법</b> — {s.howToApply}
                        </p>
                      ) : null}
                      <div className="mt-3">
                        {s.contactName ? <StatLine label="담당" value={s.contactName} /> : null}
                        {s.contactPhone ? (
                          <StatLine
                            label="연락처"
                            value={
                              <a href={telHref(s.contactPhone)} className="link-ika tnum">
                                {s.contactPhone}
                              </a>
                            }
                          />
                        ) : null}
                      </div>
                    </CardBody>
                  </Card>
                ))}
              </div>
            </section>
          ))
        )}

        <Card as="section">
          <CardHeader title="💰 업무 처리 비용 및 한인회 발전기금 안내" headingLevel={2} />
          <CardBody>
            <p className="text-ink-soft">
              전문업체·제휴업체와의 협력을 통해 발생한 수수료 중 일부는 <b>한인회 발전기금</b>으로
              환원하여 투명하게 운영합니다. 조성된 발전기금은 한인회 사무실 운영, 교민 지원, 각종 행사
              및 교민사회를 위한 공익사업에 사용하여 다시 교민사회에 혜택이 돌아가도록 하겠습니다.
            </p>
            <p className="mt-3">
              <LinkButton href={ROUTES.ledger} variant="ghost">
                공개 회계에서 쓰임새 보기
              </LinkButton>
            </p>
          </CardBody>
        </Card>

        <Card as="section">
          <CardHeader title="🤝 함께 만들어가는 일로일로 한인회" headingLevel={2} />
          <CardBody>
            <p className="text-ink-soft">
              한인회는 단순히 공지를 전달하는 곳이 아니라, 교민분들이 필리핀에서 생활하면서 겪게 되는
              비자·법률·공증·행정·학교·차량·부동산·생활 관련 문제에 도움을 드리기 위한 교민 지원
              창구입니다. 회비를 납부해 주시는 회원분들께 실질적인 혜택이 돌아가도록 회원 서비스를
              계속 넓혀 가겠습니다.
            </p>
            <p className="mt-3 flex flex-wrap gap-2">
              <LinkButton href={ROUTES.join}>회원 가입 (연회비 ₱1,500)</LinkButton>
              <LinkButton href={ROUTES.bylaws} variant="ghost">
                한인회 정관 보기
              </LinkButton>
            </p>
          </CardBody>
        </Card>

        <Card as="section">
          <CardHeader title="여기 없는 도움이 필요하십니까" headingLevel={2} />
          <CardBody>
            <p className="text-ink-soft">
              목록에 없는 어려움도 문의해 주시면 함께 방법을 찾습니다. 서비스 제안도 환영합니다.
            </p>
            <p className="mt-3">
              <LinkButton href={ROUTES.help}>문의하기</LinkButton>
            </p>
          </CardBody>
        </Card>
      </Stack>
    </PageContainer>
  );
}
