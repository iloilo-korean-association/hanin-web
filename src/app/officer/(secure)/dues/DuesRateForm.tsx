"use client";

import { useActionState } from "react";

import { Alert, Button, ButtonRow, Checkbox, Input } from "@/components/ui";

import { IDLE } from "../../_lib/action-state";
import { saveDuesRatesAction } from "./rate-actions";

export type DuesRateRow = { grade: string; php: number | null; krw: number | null };

/**
 * 회비 금액 설정 폼. 등급마다 페소 금액(필수)과 원화 금액(선택)을 적는다.
 * 읽기 전용이면 입력칸을 잠그고 이유를 보여 준다.
 */
export function DuesRateForm({
  rows,
  fiscalYear,
  readOnlyReason,
}: {
  rows: DuesRateRow[];
  fiscalYear: number;
  readOnlyReason: string | null;
}) {
  const [state, formAction, pending] = useActionState(saveDuesRatesAction, IDLE);
  const locked = readOnlyReason !== null;

  return (
    <div className="flex flex-col gap-3">
      {state.ok !== null && state.message ? (
        <Alert tone={state.ok ? "success" : "error"} title={state.message}>
          {state.howToFix}
        </Alert>
      ) : null}

      <form action={formAction} className="flex flex-col gap-4">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[28rem] text-sm">
            <thead>
              <tr className="border-b border-line text-left text-ink-muted">
                <th className="py-2 pr-3 font-semibold">회원 구분</th>
                <th className="py-2 pr-3 font-semibold">연회비 (페소)</th>
                <th className="py-2 font-semibold">원화로 낼 때 (원, 선택)</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.grade} className="border-b border-line/60">
                  <td className="py-2 pr-3 font-medium">{r.grade}</td>
                  <td className="py-2 pr-3">
                    <label className="sr-only" htmlFor={`php_${r.grade}`}>
                      {r.grade} 페소 금액
                    </label>
                    <Input
                      id={`php_${r.grade}`}
                      name={`php_${r.grade}`}
                      inputMode="numeric"
                      defaultValue={r.php ?? ""}
                      placeholder="2000"
                      disabled={locked}
                      required
                    />
                  </td>
                  <td className="py-2">
                    <label className="sr-only" htmlFor={`krw_${r.grade}`}>
                      {r.grade} 원화 금액
                    </label>
                    <Input
                      id={`krw_${r.grade}`}
                      name={`krw_${r.grade}`}
                      inputMode="numeric"
                      defaultValue={r.krw ?? ""}
                      placeholder="50000"
                      disabled={locked}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <Checkbox
          id="applyCurrentFy"
          name="applyCurrentFy"
          defaultChecked
          disabled={locked}
          label={`${fiscalYear} 회계연도에 이미 나간 고지도 새 금액으로 바꾸기`}
          description="체크하지 않으면 앞으로 만드는 고지(신규 가입·일괄 생성)부터 새 금액이 쓰입니다. 이미 낸 돈은 그대로 두고 미납액만 다시 계산합니다. 따로 면제해 준 고지는 건드리지 않습니다."
        />

        <ButtonRow>
          <Button type="submit" variant="primary" disabled={locked || pending}>
            {pending ? "저장 중…" : "회비 금액 저장"}
          </Button>
        </ButtonRow>
        {locked ? <p className="text-sm text-ink-muted">{readOnlyReason}</p> : null}
      </form>
    </div>
  );
}
