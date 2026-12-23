"use client";

import { useState, type FormEvent } from "react";

import {
  Alert,
  Button,
  ButtonRow,
  Card,
  CardBody,
  CardHeader,
  EmptyState,
  Field,
  Input,
  Textarea,
} from "@/components/ui";
import type { Notice } from "@/lib/domain";

import { IDLE, type ActionState } from "../../_lib/action-state";
import { createNoticeAction, deleteNoticeAction } from "./actions";
import { NOTICE_BODY_MAX, NOTICE_TITLE_MAX } from "./limits";

function Result({ state }: { state: ActionState }) {
  if (state.ok === null || !state.message) return null;
  return (
    <Alert tone={state.ok ? "success" : "error"} title={state.message}>
      {state.howToFix}
    </Alert>
  );
}

export function NoticeAdmin({
  notices,
  today,
  readOnlyReason,
}: {
  notices: Notice[];
  today: string;
  readOnlyReason: string | null;
}) {
  const locked = readOnlyReason !== null;
  // ★ 입력칸을 state 로 묶지 마라. 화면이 다 열리기 전에 고른 날짜가 조용히 오늘로 되돌아간다(실측).

  const [created, setCreated] = useState<ActionState>(IDLE);
  const [deleted, setDeleted] = useState<ActionState>(IDLE);
  const [busy, setBusy] = useState<"create" | "delete" | null>(null);

  // ★ useActionState 를 쓰지 않는다. 저장 직후 이어서 저장하면 목록 갱신과 얽혀
  //   저장은 됐는데 "올리는 중…" 에서 멈추는 일이 있었다(브라우저 시험으로 확인).
  async function send(kind: "create" | "delete", fd: FormData): Promise<boolean> {
    const show = kind === "create" ? setCreated : setDeleted;
    setBusy(kind);
    try {
      const r = await (kind === "create" ? createNoticeAction : deleteNoticeAction)(IDLE, fd);
      show(r);
      return r.ok === true;
    } catch {
      show({
        ...IDLE,
        ok: false,
        message: "서버 응답을 받지 못했습니다.",
        howToFix: "이미 처리됐을 수 있습니다. 새로고침해서 아래 목록을 먼저 확인해 주십시오.",
      });
      return false;
    } finally {
      setBusy(null);
    }
  }

  async function onCreate(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    // 저장이 실패하면 적던 글을 그대로 둔다.
    if (await send("create", new FormData(form))) form.reset();
  }

  function onDelete(n: Notice) {
    if (!window.confirm(`"${n.title}" 공지를 지울까요? 되돌릴 수 없습니다.`)) return;
    const fd = new FormData();
    fd.set("key", n.key);
    void send("delete", fd);
  }

  return (
    <>
      <Card as="section">
        <CardHeader title="새 공지 올리기" description="올리는 즉시 홈페이지 첫 화면에 보입니다." headingLevel={2} />
        <CardBody>
          <form method="post" onSubmit={onCreate} className="flex flex-col gap-4">
            <Result state={created} />
            <Field htmlFor="date" label="날짜" required className="sm:w-56">
              <Input
                id="date"
                name="date"
                type="date"
                defaultValue={today}
                disabled={locked}
                required
              />
            </Field>
            <Field htmlFor="title" label="제목" required>
              <Input
                id="title"
                name="title"
                maxLength={NOTICE_TITLE_MAX}
                placeholder="예: 1월 정기총회 안내"
                disabled={locked}
                required
              />
            </Field>
            <Field htmlFor="body" label="내용" hint={`${NOTICE_BODY_MAX}자까지. 줄바꿈은 그대로 보입니다.`}>
              <Textarea
                id="body"
                name="body"
                maxLength={NOTICE_BODY_MAX}
                rows={6}
                disabled={locked}
              />
            </Field>
            <ButtonRow>
              <Button type="submit" variant="primary" disabled={locked || busy !== null}>
                {busy === "create" ? "올리는 중…" : "공지 올리기"}
              </Button>
            </ButtonRow>
            {locked ? <p className="text-sm text-ink-muted">{readOnlyReason}</p> : null}
          </form>
        </CardBody>
      </Card>

      <Card as="section">
        <CardHeader title={`올라가 있는 공지 ${notices.length}건`} headingLevel={2} />
        <CardBody>
          <div className="flex flex-col gap-3">
            <Result state={deleted} />
            {notices.length === 0 ? (
              <EmptyState icon="📭" title="올라가 있는 공지가 없습니다" />
            ) : (
              <ul className="flex flex-col divide-y divide-line-soft">
                {notices.map((n) => (
                  <li key={n.key} className="flex flex-col gap-3 py-4 sm:flex-row sm:items-start sm:justify-between">
                    <div className="min-w-0">
                      <p className="text-sm tnum text-ink-muted">{n.date}</p>
                      <h3 className="text-lg break-words">{n.title}</h3>
                      {n.body ? (
                        <p className="mt-1 whitespace-pre-line break-words text-ink-soft">{n.body}</p>
                      ) : null}
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      variant="danger"
                      className="shrink-0"
                      disabled={locked || busy !== null}
                      onClick={() => onDelete(n)}
                    >
                      지우기
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </CardBody>
      </Card>
    </>
  );
}
