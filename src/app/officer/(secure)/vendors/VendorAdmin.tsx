"use client";

import { AdminCrud, type ColumnSpec, type FieldSpec } from "../../_components/AdminCrud";
import { saveVendorAction, toggleVendorAction } from "./actions";

export type VendorRowUI = {
  vendorId: string;
  name: string;
  aliases: string;
  ownerName: string;
  industry: string;
  phone: string;
  address: string;
  note: string;
  status: string;
};

const columns: ColumnSpec<VendorRowUI>[] = [
  { key: "id", label: "ID", render: (r) => <span className="font-mono text-sm">{r.vendorId}</span> },
  {
    key: "name",
    label: "업소명",
    render: (r) => (
      <div>
        <div className="font-medium">{r.name}</div>
        {r.aliases ? (
          <div className="text-xs text-ink-faint">{r.aliases.split("|").join(" · ")}</div>
        ) : null}
      </div>
    ),
  },
  { key: "industry", label: "업종", render: (r) => r.industry || "—" },
  { key: "phone", label: "연락처", render: (r) => r.phone || "—" },
];

export function VendorAdmin({
  rows,
  readOnly,
  readOnlyReason,
}: {
  rows: VendorRowUI[];
  readOnly: boolean;
  readOnlyReason?: string;
}) {
  const fields: FieldSpec[] = [
    { name: "name", label: "업소명", type: "text", required: true, placeholder: "서울 바스켓" },
    {
      name: "aliases",
      label: "다른 표기 (별칭)",
      type: "text",
      full: true,
      placeholder: "Seoul Basket|서울바스켓",
      help: "영문 상호 등 다른 표기가 있으면 세로줄(|)로 구분해 적습니다. 없으면 비워 두십시오.",
    },
    { name: "industry", label: "업종", type: "text", placeholder: "식품·마트" },
    { name: "ownerName", label: "대표자명", type: "text" },
    { name: "phone", label: "연락처", type: "tel", placeholder: "+63 33 320 1107" },
    { name: "address", label: "주소", type: "text", full: true },
    {
      name: "status",
      label: "상태",
      type: "select",
      options: [
        { value: "ACTIVE", label: "ACTIVE — 목록에 표시" },
        { value: "INACTIVE", label: "INACTIVE — 목록에서 숨김" },
      ],
    },
    { name: "note", label: "비고", type: "textarea" },
  ];

  return (
    <AdminCrud<VendorRowUI>
      rows={rows}
      idKey="vendorId"
      columns={columns}
      fields={fields}
      saveAction={saveVendorAction}
      toggleAction={toggleVendorAction}
      isInactive={(r) => r.status !== "ACTIVE"}
      addLabel="업소 등록"
      emptyIcon="🏪"
      emptyTitle="등록된 업소가 없습니다"
      readOnly={readOnly}
      readOnlyReason={readOnlyReason}
    />
  );
}
