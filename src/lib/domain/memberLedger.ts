import { fiscalYearEnd, fiscalYearStart, toInt } from "./money";
import { conflictNormalize, maskPersonName, publicPayee } from "./normalize";
import { isInternalTransfer, type CategoryRow, type FundRow, type TxRow } from "./ledger";
import { wasEdited } from "./direct-entry";
import { CORPORATE_COUNTERPARTY_TYPES } from "../validators/enums";

/**
 * 회원 전용 수입·지출 건별 내역 (/me/ledger) — 대표 결정 2026-12-23.
 *
 * ★ 공개 화면(/ledger)에서는 절대 부르지 마라. 로그인한 회원에게만 나간다.
 * ★ 이름 마스킹은 설정으로 끌 수 없다. '공개.수취인_개인표기' 를 '전체' 로 바꿔도 여기는 가린다.
 * ★ 전부 순수 함수다. 원본 이름은 반환값에 들어가지 않는다.
 */

/* ── 상대방명에서 사람 이름 골라내기 ────────────────────────────────────── */

/**
 * 총무가 상대방명 칸에 '오진한회비입금' · '재산세납부수입' 처럼 설명을 적는 일이 있다.
 * 아래 낱말을 전부 지우고 **아무것도 남지 않을 때만** 사람 이름이 아니라고 본다.
 * 조금이라도 남으면 이름으로 보고 가린다(모르면 가리는 쪽).
 */
const DESCRIPTION_WORDS = [
  "재산세", "후원금", "기부금", "찬조금", "보조금", "지원금", "발전기금", "참가비", "연회비", "교민회비",
  "수수료", "임대료", "인터넷", "처리비용", "이월금액", "이월금", "회비", "후원", "기부", "찬조", "세금",
  "대금", "비용", "금액", "잔액", "합계", "이월", "입금", "출금", "송금", "납부", "수입", "지출", "처리",
  "환불", "정산", "결제", "대납", "전기", "당기",
].sort((a, b) => b.length - a.length);

/** 상대방명에 남는 사람 이름. 설명뿐이면 null. */
export function personPart(name: unknown): string | null {
  const raw = String(name ?? "").normalize("NFKC").trim();
  if (!raw) return null;
  let s = raw.replace(/\d+\s*(년도|년|월|일|차|회|명|개|건)?/g, " ");
  for (const w of DESCRIPTION_WORDS) s = s.split(w).join(" ");
  s = s.replace(/[^\p{L}]+/gu, " ").trim();
  if (!s) return null;
  // 한 글자만 남으면 무엇을 지운 것인지 알 수 없다 → 원문 전체를 이름으로 본다.
  if (s.replace(/\s/g, "").length < 2) return raw;
  return s;
}

/** 거래 상대방의 사람 이름. '회원' 거래는 설명처럼 보여도 무조건 이름으로 본다. */
function personOf(t: TxRow): string | null {
  const raw = String(t.counterpartyName ?? "").trim();
  return personPart(raw) ?? (String(t.counterpartyType).trim() === "회원" && raw ? raw : null);
}

/** 이름 표기. 세 글자까지는 '김OO', 그보다 길면 글자 수도 흘리지 않게 'OO' 로 줄인다. */
function maskName(name: string): string {
  const s = conflictNormalize(name) || name.replace(/\s+/g, "");
  if (s.length <= 3) return maskPersonName(s.toUpperCase() === s.toLowerCase() ? s : s.toUpperCase());
  return `${s.charAt(0).toUpperCase()}OO`;
}

/* ── 자유 글(적요·무효사유) 가리기 ──────────────────────────────────────── */

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * 이름 목록으로 글 가리개를 만든다.
 *   · 한글 이름은 글자 사이 공백('오 진한')까지 잡는다.
 *   · 로마자 이름은 낱말 단위로 잡는다('Jen' 이 'general' 을 건드리지 않게).
 *   · 회원번호(M0001)·이메일·긴 전화번호는 이름과 같은 값이므로 함께 지운다.
 */
export function buildTextMasker(names: readonly string[]): (text: unknown) => string {
  const hangul = new Set<string>();
  const latin = new Set<string>();
  for (const raw of names) {
    const s = String(raw ?? "").normalize("NFKC").trim();
    if (!s) continue;
    const joined = s.replace(/\s+/g, "");
    if (/^[가-힣]{2,5}$/.test(joined)) hangul.add(joined);
    for (const run of s.match(/[가-힣]{2,}/g) ?? []) {
      hangul.add(run);
      if (run.length > 3) hangul.add(run.slice(0, 3)); // '오진한님' → 적요의 '오진한' 도 잡는다
    }
    for (const word of s.match(/[A-Za-z]{3,}/g) ?? []) latin.add(word);
  }

  const rules: { re: RegExp; to: string }[] = [
    ...[...hangul]
      .sort((a, b) => b.length - a.length)
      .map((n) => ({ re: new RegExp([...n].map(escapeRe).join("\\s*"), "g"), to: maskName(n) })),
    ...[...latin]
      .sort((a, b) => b.length - a.length)
      .map((n) => ({
        re: new RegExp(`(?<![A-Za-z])${escapeRe(n)}(?![A-Za-z])`, "gi"),
        to: `${n.charAt(0).toUpperCase()}OO`,
      })),
  ];

  return (text) => {
    let s = String(text ?? "").normalize("NFKC");
    if (!s.trim()) return "";
    s = s
      .replace(/(회원\s*(번호)?\s*:?\s*)?(?<![A-Za-z])M\d{3,}/gi, "")
      .replace(/[^\s/]+@[^\s/]+/g, "***")
      .replace(/\+?\d(?:[\s-]?\d){9,}/g, "***");
    for (const r of rules) s = s.replace(r.re, r.to);
    return s
      .split("/")
      .map((p) => p.trim())
      .filter(Boolean)
      .join(" / ");
  };
}

/* ── 목록 만들기 ────────────────────────────────────────────────────────── */

export type MemberLedgerRow = {
  receiptNo: string;
  date: string;
  categoryName: string;
  fundName: string;
  amount: number;
  method: string;
  counterpartyType: string;
  /** 마스킹이 끝난 표기 */
  party: string;
  memo: string;
  hasEvidence: boolean;
  relatedParty: boolean;
  internalTransfer: boolean;
  voided: boolean;
  voidReason: string;
  reviewed: boolean;
  edited: boolean;
};

export type MemberLedger = {
  incomes: MemberLedgerRow[];
  expenses: MemberLedgerRow[];
  totalIncome: number;
  totalExpense: number;
};

export type MemberLedgerOptions = {
  fiscalYear: number;
  /** yyyy-MM. 비우면 회계연도 전체 */
  monthKey?: string;
  /** 공개.적요공개 */
  showMemo: boolean;
  /** 회원·임원·기부자 이름 (마스킹 대조용. 화면으로 내보내지 않는다) */
  knownNames: readonly string[];
  /** 익명 기부로 접수된 거래의 영수증번호 */
  anonymousReceiptNos: ReadonlySet<string>;
};

/**
 * 합계 규칙은 buildPublicLedger 와 같다 — DRAFT 는 빼고, 무효·내부이체는 목록에만 남긴다.
 * txs 는 그 회계연도 **전체**를 넘겨라(월로 자른 배열을 주면 다른 달에 적힌 이름을 못 가린다).
 */
export function buildMemberLedger(
  txs: readonly TxRow[],
  funds: readonly FundRow[],
  categories: readonly CategoryRow[],
  opt: MemberLedgerOptions,
): MemberLedger {
  const from = fiscalYearStart(opt.fiscalYear);
  const to = fiscalYearEnd(opt.fiscalYear);
  const catMap = new Map(categories.map((c) => [c.code, c]));
  const fundMap = new Map(funds.map((f) => [f.fundId, f]));
  const isCorporate = (t: TxRow) =>
    (CORPORATE_COUNTERPARTY_TYPES as readonly string[]).includes(String(t.counterpartyType).trim());

  // 회원 목록에 없는 사람(비회원)의 이름도 적요에서 가려야 한다.
  const names = [...opt.knownNames];
  for (const t of txs) {
    const p = isCorporate(t) ? null : personOf(t);
    if (p) names.push(p);
  }
  const maskText = buildTextMasker(names);

  const partyOf = (t: TxRow): string => {
    if (opt.anonymousReceiptNos.has(t.receiptNo) || String(t.counterpartyType).trim() === "익명") return "익명";
    if (isCorporate(t)) return maskText(publicPayee(t.counterpartyType, t.counterpartyName, "마스킹", opt.knownNames));
    const raw = String(t.counterpartyName ?? "").trim();
    if (!raw) return "(미기재)";
    const p = personOf(t);
    return p ? maskName(p) : raw;
  };

  const out: MemberLedger = { incomes: [], expenses: [], totalIncome: 0, totalExpense: 0 };
  for (const t of txs) {
    if (!t.receiptNo || !t.date || t.date < from || t.date > to) continue;
    if (opt.monthKey && t.date.slice(0, 7) !== opt.monthKey) continue;
    const status = String(t.status).toUpperCase();
    if (status !== "POSTED" && status !== "VOIDED") continue;

    const income = String(t.direction).toUpperCase() === "IN";
    const amount = toInt(t.amountPhp);
    const internalTransfer = isInternalTransfer(t);
    const voided = status === "VOIDED";
    const cat = catMap.get(t.categoryCode);
    const anonymous = opt.anonymousReceiptNos.has(t.receiptNo);

    (income ? out.incomes : out.expenses).push({
      receiptNo: t.receiptNo,
      date: t.date,
      categoryName: cat?.publicName || cat?.name || "(미분류)",
      fundName: fundMap.get(t.fundId)?.name ?? "",
      amount,
      method: t.method,
      counterpartyType: t.counterpartyType || "미기재",
      party: partyOf(t),
      memo: opt.showMemo && !anonymous ? maskText(t.memo) : "",
      hasEvidence: !!String(t.evidenceUrl ?? "").trim(),
      relatedParty: t.relatedParty,
      internalTransfer,
      voided,
      voidReason: voided && !anonymous ? maskText(t.voidReason) : "",
      reviewed: !!t.reviewedAt,
      edited: wasEdited(t),
    });

    if (voided || internalTransfer) continue;
    if (income) out.totalIncome += amount;
    else out.totalExpense += amount;
  }

  const newestFirst = (a: MemberLedgerRow, b: MemberLedgerRow) =>
    a.date !== b.date ? (a.date < b.date ? 1 : -1) : a.receiptNo < b.receiptNo ? 1 : -1;
  out.incomes.sort(newestFirst);
  out.expenses.sort(newestFirst);
  return out;
}
