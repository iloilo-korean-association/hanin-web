import type { Metadata } from "next";
import { redirect } from "next/navigation";

import {
  Alert,
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  EmptyState,
  Field,
  GuardDenied,
  LinkButton,
  PageContainer,
  PageHeader,
  Select,
  Stack,
  StatGrid,
  StatusBadge,
  TBody,
  TD,
  TH,
  THead,
  TR,
  Table,
  TableCardBody,
  formatPeso,
  formatSignedPeso,
} from "@/components/ui";
import { prisma } from "@/lib/db";
import {
  buildMemberLedger,
  fiscalMonthKey,
  fiscalYearOf,
  fiscalYearRangeLabel,
  loadSettings,
  publicPolicyFrom,
  todayManila,
  type CategoryRow,
  type FundRow,
  type MemberLedgerRow,
  type TxRow,
} from "@/lib/domain";
import { isGuardError, requireMemberSession } from "@/lib/guard";
import { ROUTES } from "@/lib/site";

/**
 * /me/ledger — 회원 전용 수입·지출 건별 내역 (대표 결정 2026-12-23).
 *
 * 공개 회계(/ledger)에는 합계만 남기고, 건별 내역은 로그인한 회원만 본다.
 * ★ 이름은 buildMemberLedger 가 가린 값만 그린다. 원본 거래 행을 화면에 직접 쓰지 마라.
 * ★ 세션 로그인만 받는다. 매직링크(/me/[token])로는 열리지 않는다.
 */
export const metadata: Metadata = {
  title: "수입·지출 내역",
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

const MONTHS = ["12", "01", "02", "03", "04", "05", "06", "07", "08", "09", "10", "11"] as const;

function one(v: string | string[] | undefined): string {
  return (Array.isArray(v) ? v[0] : v) ?? "";
}

export default async function MemberLedgerPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  let me;
  try {
    me = await requireMemberSession();
  } catch (e) {
    if (!isGuardError(e)) throw e;
    return (
      <PageContainer>
        <PageHeader
          title="회원 로그인이 필요합니다"
          description="수입·지출 건별 내역은 한인회 회원만 보실 수 있습니다."
          breadcrumb={[
            { href: ROUTES.home, label: "홈" },
            { href: ROUTES.ledger, label: "공개 회계" },
          ]}
        />
        <Stack>
          <GuardDenied
            message={e.message}
            howToFix={e.howToFix}
            action={
              <div className="flex flex-col gap-2 sm:flex-row">
                <LinkButton href={ROUTES.login} variant="primary">
                  회원 로그인
                </LinkButton>
                <LinkButton href={ROUTES.join}>회원 가입하기</LinkButton>
              </div>
            }
          />
        </Stack>
      </PageContainer>
    );
  }

  const cred = await prisma.memberCredential.findUnique({
    where: { memberNo: me.memberNo },
    select: { mustChange: true },
  });
  if (cred?.mustChange) redirect(ROUTES.mePassword);

  const sp = await searchParams;
  const [settings, fiscalYears] = await Promise.all([
    loadSettings(prisma),
    prisma.fiscalYear.findMany({ orderBy: { year: "desc" } }),
  ]);
  const defaultFy =
    fiscalYears.find((y) => y.status === "OPEN")?.year ?? fiscalYears[0]?.year ?? fiscalYearOf(todayManila());
  const askedFy = Number(one(sp.fy));
  const fy = fiscalYears.some((y) => y.year === askedFy) ? askedFy : defaultFy;
  const askedMonth = one(sp.m);
  const month = (MONTHS as readonly string[]).includes(askedMonth) ? askedMonth : "";
  const monthKey = month ? fiscalMonthKey(fy, month) : "";

  const [txs, funds, categories, members, officers, donations] = await Promise.all([
    prisma.transaction.findMany({ where: { fiscalYear: fy }, orderBy: { seq: "asc" } }),
    prisma.fund.findMany(),
    prisma.category.findMany(),
    // ★ 아래 세 표의 이름은 마스킹 대조 전용이다. 화면으로 내보내지 않는다.
    prisma.member.findMany({ select: { name: true } }),
    prisma.officer.findMany({ select: { name: true } }),
    prisma.donation.findMany({ select: { donorName: true, receiptNo: true, isAnonymous: true } }),
  ]);

  const ledger = buildMemberLedger(
    txs as unknown as TxRow[],
    funds as unknown as FundRow[],
    categories as unknown as CategoryRow[],
    {
      fiscalYear: fy,
      monthKey,
      showMemo: publicPolicyFrom(settings).showMemo,
      knownNames: [...members, ...officers].map((p) => p.name).concat(donations.map((d) => d.donorName)),
      anonymousReceiptNos: new Set(
        donations.flatMap((d) => (d.isAnonymous && d.receiptNo ? [d.receiptNo] : [])),
      ),
    },
  );

  const scopeLabel = month
    ? `${monthKey.slice(0, 4)}년 ${Number(month)}월`
    : `${fy} 회계연도 (${fiscalYearRangeLabel(fy)})`;
  const net = ledger.totalIncome - ledger.totalExpense;

  return (
    <PageContainer wide>
      <PageHeader
        title="수입·지출 내역"
        titleEn="Members only"
        description="한인회 회원만 보실 수 있는 건별 내역입니다. 개인 이름은 가려서 표시합니다."
        breadcrumb={[
          { href: ROUTES.home, label: "홈" },
          { href: ROUTES.meHome, label: "내 정보" },
        ]}
        actions={
          <LinkButton href={ROUTES.ledger} variant="secondary">
            잔액·합계는 공개 회계에서
          </LinkButton>
        }
      />

      <Stack gap="lg">
        <Card as="section" className="no-print">
          <CardHeader title="기간 선택" headingLevel={2} />
          <CardBody>
            <form method="get" action={ROUTES.meLedger} className="flex flex-col gap-3 sm:flex-row sm:items-end">
              <Field htmlFor="fy" label="회계연도" className="sm:w-48">
                <Select id="fy" name="fy" defaultValue={String(fy)}>
                  {fiscalYears.map((y) => (
                    <option key={y.year} value={y.year}>
                      {y.year} 회계연도 {y.status === "CLOSED" ? "(마감)" : "(진행 중)"}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field htmlFor="m" label="기간" className="sm:w-48">
                <Select id="m" name="m" defaultValue={month}>
                  <option value="">연간 전체</option>
                  {MONTHS.map((m) => (
                    <option key={m} value={m}>
                      {Number(m)}월
                    </option>
                  ))}
                </Select>
              </Field>
              <Button type="submit">보기</Button>
            </form>
          </CardBody>
        </Card>

        <StatGrid
          label={`${scopeLabel} 수입·지출·수지`}
          items={[
            { label: "총수입", labelEn: "Income", value: formatPeso(ledger.totalIncome), tone: "income", sub: scopeLabel },
            { label: "총지출", labelEn: "Expense", value: formatPeso(ledger.totalExpense), tone: "expense", sub: scopeLabel },
            {
              label: "수지차",
              labelEn: "Net",
              value: formatSignedPeso(net),
              tone: net >= 0 ? "balance" : "expense",
              sub: "수입 − 지출",
            },
          ]}
        />

        <LedgerSection
          title={`수입 내역 (${scopeLabel})`}
          partyLabel="납부자"
          rows={ledger.incomes}
          total={ledger.totalIncome}
          empty="이 기간에 확정된 수입이 없습니다"
        />
        <LedgerSection
          title={`지출 내역 (${scopeLabel})`}
          partyLabel="수취인"
          rows={ledger.expenses}
          total={ledger.totalExpense}
          empty="이 기간에 확정된 지출이 없습니다"
        />

        <Alert tone="info" title="이 표를 보시는 방법">
          <p>
            무효 처리된 거래는 지우지 않고 줄을 그어 남기며, 한인회 계좌 사이의 이동(내부이체)과 함께 합계에서
            빠집니다. 아직 확정되지 않은 거래는 나오지 않습니다. 이름을 가려도 금액과 날짜로 누구인지 짐작될 수
            있으니, 이 화면을 단톡방이나 SNS 에 올리지 말아 주십시오.
          </p>
        </Alert>
      </Stack>
    </PageContainer>
  );
}

function LedgerSection({
  title,
  partyLabel,
  rows,
  total,
  empty,
}: {
  title: string;
  partyLabel: string;
  rows: MemberLedgerRow[];
  total: number;
  empty: string;
}) {
  return (
    <Card as="section">
      <CardHeader title={title} headingLevel={2} action={<Badge tone="neutral">{rows.length}건</Badge>} />
      {rows.length === 0 ? (
        <CardBody>
          <EmptyState icon="🧾" title={empty} />
        </CardBody>
      ) : (
        <TableCardBody label={title}>
          <Table caption={title} captionHidden>
            <THead>
              <TR>
                <TH>일자</TH>
                <TH>영수증번호</TH>
                <TH>과목 · 기금</TH>
                <TH>{partyLabel}</TH>
                <TH>적요</TH>
                <TH numeric>금액</TH>
                <TH>수단</TH>
                <TH>증빙</TH>
                <TH>상태</TH>
              </TR>
            </THead>
            <TBody>
              {rows.map((r) => (
                <TR key={r.receiptNo} tone={r.voided ? "muted" : r.internalTransfer ? "warn" : undefined}>
                  <TD className="tnum whitespace-nowrap">{r.date}</TD>
                  <TD className="tnum whitespace-nowrap text-sm text-ink-muted">{r.receiptNo}</TD>
                  <TD>
                    <span className="whitespace-nowrap">{r.categoryName}</span>
                    {r.fundName ? <span className="block text-sm text-ink-muted">{r.fundName}</span> : null}
                  </TD>
                  <TD>
                    <span className="whitespace-nowrap">{r.party}</span>
                    <span className="block text-sm text-ink-faint">{r.counterpartyType}</span>
                    {r.relatedParty ? <Badge tone="conflict">이해관계자 거래</Badge> : null}
                    {r.internalTransfer ? <Badge tone="warn">내부이체 · 합계 제외</Badge> : null}
                  </TD>
                  <TD className="max-w-[22rem] text-sm text-ink-soft">
                    {r.memo || <span className="text-ink-faint">—</span>}
                    {r.voidReason ? (
                      <span className="mt-1 block text-danger">무효 사유 · {r.voidReason}</span>
                    ) : null}
                  </TD>
                  <TD numeric className={r.voided ? "line-through" : "font-semibold"}>
                    {formatPeso(r.amount)}
                  </TD>
                  <TD className="text-sm">{r.method}</TD>
                  <TD>
                    <Badge tone={r.hasEvidence ? "success" : "neutral"}>{r.hasEvidence ? "있음" : "없음"}</Badge>
                  </TD>
                  <TD>
                    <span className="flex flex-col items-start gap-1">
                      <StatusBadge status={r.voided ? "VOIDED" : "POSTED"} />
                      {!r.voided ? (
                        <Badge tone={r.reviewed ? "success" : "warn"}>{r.reviewed ? "감사확인" : "감사 미확인"}</Badge>
                      ) : null}
                      {r.edited ? <Badge tone="neutral">수정됨</Badge> : null}
                    </span>
                  </TD>
                </TR>
              ))}
              <TR tone="muted">
                <TH scope="row" colSpan={5}>
                  합계
                </TH>
                <TD numeric className="font-bold">
                  {formatPeso(total)}
                </TD>
                <TD colSpan={3}>{null}</TD>
              </TR>
            </TBody>
          </Table>
        </TableCardBody>
      )}
    </Card>
  );
}
