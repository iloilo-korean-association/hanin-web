/**
 * "2027년 일로일로 한인회 주요 업무 및 회원 서비스 안내" → 서비스(Service) 반영. (2026-12-10 대표 지시)
 *
 * 원본: 일로일로 한인회/일로일로 한인회 주요 업무 및 회원 서비스 안내.docx
 *
 * ★ 원문 항목을 그대로 옮긴다. 원문에 없는 금액·연락처는 지어내지 않는다.
 *   비용은 원문대로 "업무에 따라 무료 또는 유료, 진행 전 사전 안내" — 그래서 금액 배지 대신
 *   이용료 표기(feeNote) 문구를 쓴다. 이미 적혀 있던 fee 숫자(SV07~SV10)는 지우지 않는다.
 * ★ 원문과 겹치는 기존 행은 새로 만들지 않고 갱신한다 — 공개 화면에 두 번 뜨지 않게.
 *     SV03 서류·공증 안내   → 변호사·공증 관련 업무 (원문 4)
 *     SV04 통번역 지원 연결 → 통역 서비스 (원문 10)
 *     SV07 이민국 비자업무  → 이민국·비자 관련 업무 (원문 1)
 *     SV08 은퇴청 업무      → 은퇴청·은퇴비자 업무 (원문 2)
 *     SV09 법인설립         → 법인 설립 및 기업 관련 업무 (원문 3)
 *     SV10 차량 서비스      → 차량 관련 업무 (원문 6)
 *   새로 등록: SV19 학교 입학(5) · SV20 부동산(7) · SV21 생활·문화 지원(8) · SV22 회원 혜택(9)
 *             SV23 생활뉴스(11) · SV24 일롱고 교육(12) · SV25 한국문화원(13)
 * ★ 협력 법률사무소 요금표 항목(SV11~SV18, 비공개)은 건드리지 않는다.
 * ★ 삭제하지 않는다. 같은 ID 면 갱신(upsert) — 여러 번 돌려도 안전하다.
 *
 * 실행: npx tsx prisma/register-2027-services.ts          ← 드라이런(기본)
 *       npx tsx prisma/register-2027-services.ts --apply
 */
import { PrismaClient } from "@prisma/client";

import { firstIssue, serviceInputSchema } from "../src/lib/validators";

const prisma = new PrismaClient();
const APPLY = process.argv.includes("--apply");
const ACTOR = "SCRIPT:register-2027-services";
const SOURCE = "2027년 일로일로 한인회 주요 업무 및 회원 서비스 안내(2026-12-10) 반영";

const HOW = "문의 페이지(/help)로 접수하시거나 한인회 사무실로 문의해 주십시오. 진행 전 유료 여부와 예상 비용을 먼저 안내해 드립니다.";
const PAID = "상담 무료 · 처리비 사전 안내";
const OFFICE = "한인회 사무국";

type Row = {
  serviceId: string;
  title: string;
  category: string;
  sortOrder: number;
  description: string;
  feeNote: string;
  howToApply?: string;
};

const ROWS: Row[] = [
  {
    serviceId: "SV07",
    title: "이민국·비자 관련 업무",
    category: "행정지원",
    sortOrder: 10,
    feeNote: PAID,
    description:
      "- 관광비자 연장\n- ECC(Emigration Clearance Certificate) 관련 업무\n- 9G 워킹비자 관련 업무\n- 결혼비자 관련 업무\n- 기타 이민국 관련 행정업무 안내 및 지원",
  },
  {
    serviceId: "SV08",
    title: "은퇴청·은퇴비자 업무",
    category: "행정지원",
    sortOrder: 20,
    feeNote: PAID,
    description: "- 은퇴비자(SRRV) 신청\n- 은퇴비자 갱신\n- 기타 은퇴비자 관련 행정업무 안내",
  },
  {
    serviceId: "SV09",
    title: "법인 설립 및 기업 관련 업무",
    category: "행정지원",
    sortOrder: 30,
    feeNote: PAID,
    description:
      "- 법인 설립 절차 안내\n- SEC 관련 업무\n- GIS(General Information Sheet) 관련 업무\n- 기타 법인 관련 행정절차 안내",
  },
  {
    serviceId: "SV19",
    title: "학교 입학 관련 업무",
    category: "행정지원",
    sortOrder: 40,
    feeNote: PAID,
    description: "- 학교 입학 절차 안내\n- 입학 관련 서류 준비 안내\n- 학교 관련 행정업무 지원",
  },
  {
    serviceId: "SV10",
    title: "차량 관련 업무",
    category: "행정지원",
    sortOrder: 50,
    feeNote: PAID,
    description: "- 차량 구입 및 판매 절차 안내\n- 차량 명의이전 절차 안내\n- 차량 관련 행정절차 지원",
  },
  {
    serviceId: "SV20",
    title: "부동산 관련 업무",
    category: "행정지원",
    sortOrder: 60,
    feeNote: PAID,
    description:
      "- 부동산 구입 절차 안내\n- 부동산 판매 절차 안내\n- 계약 및 명의 관련 기본 절차 안내\n- 관련 기관 및 전문업체 연계 지원",
  },
  {
    serviceId: "SV03",
    title: "변호사·공증 관련 업무",
    category: "법률·공증",
    sortOrder: 10,
    feeNote: PAID,
    description:
      "교민분들이 필리핀에서 생활하거나 사업을 운영하면서 필요한 법률 및 공증 관련 업무를 현지 변호사 및 관련 전문가와 연계하여 지원합니다.\n" +
      "- 변호사 상담 연계\n- 각종 서류 공증(Notarization)\n- 계약서 및 법률서류 관련 업무\n- 위임장(SPA) 공증 관련 업무\n- Affidavit 등 각종 진술서 공증\n- 기타 법률 및 공증 관련 업무 안내\n" +
      "※ 전문적인 법률 판단이 필요한 사항은 현지 변호사를 통해 진행됩니다.",
  },
  {
    serviceId: "SV04",
    title: "통역 서비스",
    category: "생활정착",
    sortOrder: 20,
    feeNote: "비용 사전 안내",
    description: "병원·관공서 방문 등 통역이 필요한 일을 도와드립니다.",
  },
  {
    serviceId: "SV21",
    title: "교민 생활·문화 지원 서비스",
    category: "생활정착",
    sortOrder: 30,
    feeNote: "",
    description:
      "- 한복 무료 대여\n- 도서 무료 이용 및 제공\n- 각종 기부 물품 무료 나눔\n- 교민 생활에 필요한 각종 정보 제공\n- 필요시 관련 서비스 및 전문업체 안내",
  },
  {
    serviceId: "SV23",
    title: "교민 생활뉴스 및 정보 제공",
    category: "생활정착",
    sortOrder: 40,
    feeNote: "",
    description:
      "언어적 장벽으로 현지 정보를 접하기 어려운 교민들께 신속하고 정확한 생활정보를 제공하여 안전하고 편리한 교민 생활을 지원합니다.\n" +
      "- 필리핀 및 일로일로 주요 뉴스 전달\n- 이민국, 비자, 법률 및 행정 관련 정보 제공\n- 교통, 치안, 의료, 교육 및 지역사회 소식 안내\n- 자연재해 및 긴급 안전정보 전달\n- 한글 카드뉴스 제작 및 한인회 SNS 게시",
    howToApply: "한인회 SNS·교민톡방에서 보실 수 있습니다.",
  },
  {
    serviceId: "SV24",
    title: "생활 필리핀 언어 교육 (일롱고)",
    category: "교육문화",
    sortOrder: 10,
    feeNote: "",
    description:
      "- 하루 5개 생활 필수 단어 및 회화 표현 제공\n- 일로일로 지역 언어인 일롱고(힐리가이논) 중심 교육\n- 식당, 시장, 교통, 병원 등 실생활 중심의 교육 콘텐츠\n- 한인회 SNS를 활용한 무료 언어교육 카드뉴스 배포",
    howToApply: "한인회 SNS·교민톡방에서 보실 수 있습니다.",
  },
  {
    serviceId: "SV25",
    title: "한인회 사무실 내 한국문화원",
    category: "교육문화",
    sortOrder: 20,
    feeNote: "프로그램별 안내",
    description:
      "한인회 사무실을 한국과 필리핀의 문화교류 및 언어교육을 위한 복합문화공간으로 운영합니다.\n" +
      "- 한국문화 체험 및 홍보 공간\n- 필리핀 현지인을 위한 기초 한국어 교실\n- 한국 교민을 위한 일롱고 및 타갈로그어 교육\n- 한국 도서 및 한국어 학습 교재 비치\n- 한복, 전통놀이, 한국 음식 등 문화체험 프로그램\n- K-POP, 한글, 한국 역사 및 전통문화 소개\n- 현지 학교 및 대학교와 연계한 문화교류 프로그램\n- 교민과 현지 주민이 함께하는 소통 공간\n" +
      "장소: 일로일로 한인회 사무실 (K-Town, Iloilo Business Park) · 운영: 월~금 오전 8:00~12:00 (프로그램별 별도 일정)",
  },
  {
    serviceId: "SV22",
    title: "한인회 회원 혜택",
    category: "회원혜택",
    sortOrder: 10,
    feeNote: "회원 전용 · 연회비 ₱1,500",
    description:
      "한인회비 및 기부금 납부 회원께 다양한 회원 서비스를 제공합니다.\n" +
      "- 한인회 회원 ID(디지털 회원증) 발급\n- 한인회 제휴업체 회원 할인 적용\n- 한인회 주요 서비스 우선 지원\n- 교민 생활 및 행정 관련 상담·안내\n- 회원 대상 각종 정보 및 혜택 제공\n- 한인회 교민톡방 회원 서비스 이용\n" +
      "회원증 유효기간은 정관 제14조에 따라 회계연도(12월 1일~다음 해 11월 30일)입니다.",
    howToApply: "홈페이지 회원 가입(/join) 후 회비를 납부하시고, 내 정보에서 사진을 올리시면 디지털 회원증이 발급됩니다.",
  },
];

async function main() {
  const existing = new Map((await prisma.service.findMany()).map((s) => [s.serviceId, s]));
  const plans = ROWS.map((r) => {
    const before = existing.get(r.serviceId);
    const parsed = serviceInputSchema.safeParse({
      title: r.title,
      category: r.category,
      description: r.description,
      howToApply: r.howToApply ?? HOW,
      contactName: before?.contactName || OFFICE,
      contactPhone: before?.contactPhone ?? "",
      fee: before?.fee ?? 0,
      feeNote: r.feeNote,
      status: "운영중",
      isPublic: true,
      sortOrder: r.sortOrder,
      note: before?.note ? `${SOURCE} · 이전 비고: ${before.note}`.slice(0, 300) : SOURCE,
    });
    if (!parsed.success) throw new Error(`${r.serviceId} ${r.title}: ${firstIssue(parsed.error)}`);
    return { serviceId: r.serviceId, before, data: parsed.data };
  });

  console.log(`모드: ${APPLY ? "★ 적용" : "드라이런"}`);
  for (const p of plans) {
    console.log(
      `${p.serviceId} ${p.before ? `갱신 (${p.before.title} / 공개 ${p.before.isPublic ? "Y" : "N"})` : "신규"} → ${p.data.title} [${p.data.category}] ${p.data.feeNote || (p.data.fee ? p.data.fee : "무료")}`,
    );
  }
  if (!APPLY) return;

  await prisma.$transaction(async (tx) => {
    const last = await tx.auditLog.findFirst({ orderBy: { logId: "desc" }, select: { logId: true } });
    let n = last ? Number(last.logId.replace(/\D/g, "")) : 0;
    for (const p of plans) {
      await tx.service.upsert({
        where: { serviceId: p.serviceId },
        create: { serviceId: p.serviceId, ...p.data },
        update: p.data,
      });
      await tx.auditLog.create({
        data: {
          logId: "AU-" + String(++n).padStart(6, "0"),
          actor: ACTOR,
          tableName: "Service",
          recordKey: p.serviceId,
          changeType: "SCRIPT",
          severity: "INFO",
          beforeValue: p.before ? `${p.before.title} / ${p.before.category} / ${p.before.status} / 공개 ${p.before.isPublic ? "Y" : "N"}` : "",
          afterValue: `${p.data.title} / ${p.data.category} / ${p.data.status} / 공개 Y`,
          note: SOURCE,
        },
      });
    }
  });
  const pub = await prisma.service.findMany({
    where: { isPublic: true, status: "운영중" },
    select: { serviceId: true, title: true, category: true, feeNote: true },
    orderBy: [{ category: "asc" }, { sortOrder: "asc" }],
  });
  console.log("\n공개 서비스 재조회:", pub.length, "건");
  for (const s of pub) console.log(` ${s.serviceId} [${s.category}] ${s.title} — ${s.feeNote || "-"}`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
