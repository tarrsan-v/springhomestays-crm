import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Download, Pencil, Plus } from "lucide-react";
import { api, type ApiResponse } from "../api";
import {
ConfirmButton,
EmptyState,
Field,
Modal,
StatusPill,
daysUntil,
fmtDate,
inr,
inputCls,
monthLabel,
useCsvExport,
type Role,
} from "../lib";
import { actionFields } from "@hatch/space-sdk/fields";
import type { Actions } from "../../../server/src/actions";

const FIELDS = actionFields<typeof Actions>();
type Refund = ApiResponse<typeof api, "listRefunds">["refunds"][number];

export const REFUND_STATUSES = [
  "Refund Upcoming",
  "Refund Pending",
  "Under Verification",
  "Approved",
  "Partially Refunded",
  "Refunded",
  "On Hold",
  "Cancelled",
];

function RefundForm({
  initial,
  residents,
  role,
  onClose,
}: {
  initial: Refund | null;
  residents: { id: number; fullName: string; phone: string | null }[];
  role: Role;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const [form, setForm] = useState({
    residentId: initial?.residentId ? String(initial.residentId) : "",
    residentName: initial?.residentName ?? "",
    phone: initial?.phone ?? "",
    roomNumber: initial?.roomNumber ?? "",
    joiningDate: initial?.joiningDate ?? "",
    vacatingDate: initial?.vacatingDate ?? "",
    securityDeposit: initial?.securityDeposit ?? 0,
    expectedRefund: initial?.expectedRefund ? String(initial.expectedRefund) : "",
    outstandingDues: initial?.outstandingDues ?? 0,
    damageCharges: initial?.damageCharges ?? 0,
    otherDeductions: initial?.otherDeductions ?? 0,
    deductionReason: initial?.deductionReason ?? "",
    amountRefunded: initial?.amountRefunded ?? 0,
    refundPaymentDate: initial?.refundPaymentDate ?? "",
    refundMethod: initial?.refundMethod ?? "",
    transactionRef: initial?.transactionRef ?? "",
    status: initial?.status ?? "Refund Pending",
    remarks: initial?.remarks ?? "",
  });
  const [error, setError] = useState("");
  const save = useMutation({
    mutationFn: async () =>
      api.saveRefund({
        ...(initial ? { id: initial.id } : {}),
        residentId: form.residentId ? Number(form.residentId) : undefined,
        residentName: form.residentName,
        phone: form.phone || undefined,
        roomNumber: form.roomNumber || undefined,
        joiningDate: (form.joiningDate || undefined) as never,
        vacatingDate: (form.vacatingDate || undefined) as never,
        securityDeposit: form.securityDeposit,
        expectedRefund: form.expectedRefund ? Number(form.expectedRefund) : undefined,
        outstandingDues: form.outstandingDues,
        damageCharges: form.damageCharges,
        otherDeductions: form.otherDeductions,
        deductionReason: form.deductionReason || undefined,
        amountRefunded: form.amountRefunded,
        refundPaymentDate: (form.refundPaymentDate || undefined) as never,
        refundMethod: form.refundMethod || undefined,
        transactionRef: form.transactionRef || undefined,
        status: form.status,
        remarks: form.remarks || undefined,
        actorRole: role,
      }),
    onSuccess: () => {
      queryClient.invalidateQueries();
      onClose();
    },
    onError: (e) => setError(e.message),
  });
  const num = (k: "securityDeposit" | "outstandingDues" | "damageCharges" | "otherDeductions" | "amountRefunded") => (
    e: React.ChangeEvent<HTMLInputElement>,
  ) => setForm((f) => ({ ...f, [k]: Number(e.target.value) || 0 }));
  const txt = (k: "residentName" | "phone" | "roomNumber" | "deductionReason" | "refundMethod" | "transactionRef" | "remarks" | "expectedRefund") => (
    e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>,
  ) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const base = form.expectedRefund
    ? Number(form.expectedRefund)
    : form.securityDeposit - form.outstandingDues - form.damageCharges - form.otherDeductions;

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (!form.residentName.trim()) {
          setError("Please enter the resident's name.");
          return;
        }
        save.mutate();
      }}
      className="space-y-3"
    >
      <div className="grid grid-cols-2 gap-3">
        <Field label="Resident name *">
          <input {...FIELDS.saveRefund.residentName} className={inputCls} value={form.residentName} onChange={txt("residentName")} />
        </Field>
        <Field label="Linked resident record">
          <select
            aria-label="Linked resident"
            className={inputCls}
            value={form.residentId}
            onChange={(e) => {
              const id = e.target.value;
              const res = residents.find((r) => String(r.id) === id);
              setForm((f) => ({
                ...f,
                residentId: id,
                residentName: res ? res.fullName : f.residentName,
                phone: res?.phone ?? f.phone,
              }));
            }}
          >
            <option value="">Not linked</option>
            {residents.map((r) => (
              <option key={r.id} value={r.id}>{r.fullName}</option>
            ))}
          </select>
        </Field>
        <Field label="Phone">
          <input {...FIELDS.saveRefund.phone} className={inputCls} value={form.phone} onChange={txt("phone")} />
        </Field>
        <Field label="Room number">
          <input {...FIELDS.saveRefund.roomNumber} className={inputCls} value={form.roomNumber} onChange={txt("roomNumber")} />
        </Field>
        <Field label="Joining date">
          <input {...FIELDS.saveRefund.joiningDate} className={inputCls} type="date" value={form.joiningDate} onChange={(e) => setForm((f) => ({ ...f, joiningDate: e.target.value }))} />
        </Field>
        <Field label="Vacating date">
          <input {...FIELDS.saveRefund.vacatingDate} className={inputCls} type="date" value={form.vacatingDate} onChange={(e) => setForm((f) => ({ ...f, vacatingDate: e.target.value }))} />
        </Field>
        <Field label="Security deposit paid (₹)">
          <input {...FIELDS.saveRefund.securityDeposit} className={inputCls} type="number" value={form.securityDeposit} onChange={num("securityDeposit")} />
        </Field>
        <Field label="Expected refund from source (₹)">
          <input {...FIELDS.saveRefund.expectedRefund} className={inputCls} type="number" value={form.expectedRefund} onChange={txt("expectedRefund")} placeholder="Only if stated in workbook" />
        </Field>
        <Field label="Outstanding dues (₹)">
          <input {...FIELDS.saveRefund.outstandingDues} className={inputCls} type="number" value={form.outstandingDues} onChange={num("outstandingDues")} />
        </Field>
        <Field label="Damage charges (₹)">
          <input {...FIELDS.saveRefund.damageCharges} className={inputCls} type="number" value={form.damageCharges} onChange={num("damageCharges")} />
        </Field>
        <Field label="Other approved deductions (₹)">
          <input {...FIELDS.saveRefund.otherDeductions} className={inputCls} type="number" value={form.otherDeductions} onChange={num("otherDeductions")} />
        </Field>
        <Field label="Amount already refunded (₹)">
          <input {...FIELDS.saveRefund.amountRefunded} className={inputCls} type="number" value={form.amountRefunded} onChange={num("amountRefunded")} />
        </Field>
        <Field label="Refund status">
          <select aria-label="Refund status" className={inputCls} value={form.status} onChange={(e) => setForm((f) => ({ ...f, status: e.target.value }))}>
            {REFUND_STATUSES.map((s) => (
              <option key={s} value={s}>{s}</option>
            ))}
          </select>
        </Field>
        <Field label="Refund payment date">
          <input {...FIELDS.saveRefund.refundPaymentDate} className={inputCls} type="date" value={form.refundPaymentDate} onChange={(e) => setForm((f) => ({ ...f, refundPaymentDate: e.target.value }))} />
        </Field>
        <Field label="Refund method">
          <input {...FIELDS.saveRefund.refundMethod} className={inputCls} value={form.refundMethod} onChange={txt("refundMethod")} placeholder="UPI / Bank transfer / Cash" />
        </Field>
        <Field label="Transaction reference">
          <input {...FIELDS.saveRefund.transactionRef} className={inputCls} value={form.transactionRef} onChange={txt("transactionRef")} />
        </Field>
      </div>
      <Field label="Deduction reason (recorded for every deduction)">
        <input {...FIELDS.saveRefund.deductionReason} className={inputCls} value={form.deductionReason} onChange={txt("deductionReason")} />
      </Field>
      <Field label="Remarks">
        <textarea {...FIELDS.saveRefund.remarks} className={inputCls} rows={2} value={form.remarks} onChange={txt("remarks")} />
      </Field>
      <div className="rounded-lg bg-[var(--surface-alt)] px-3 py-2 text-sm">
        <span className="font-semibold">Refund calculation: </span>
        {form.expectedRefund
          ? <>Expected refund as stated in the source record: <strong>{inr(Number(form.expectedRefund))}</strong></>
          : <>Deposit {inr(form.securityDeposit)} − dues {inr(form.outstandingDues)} − damage {inr(form.damageCharges)} − deductions {inr(form.otherDeductions)} = <strong>{inr(Math.max(0, base))}</strong></>}
        {" "}· Already refunded {inr(form.amountRefunded)} · Still pending{" "}
        <strong className="text-[var(--gold)]">{inr(Math.max(0, base - form.amountRefunded))}</strong>
      </div>
      {error ? <p className="text-sm text-red-600">{error}</p> : null}
      <div className="flex justify-end gap-2">
        <button type="button" className="rounded-lg px-4 py-2 text-sm font-medium text-[var(--dim)]" onClick={onClose}>Cancel</button>
        <button type="submit" disabled={save.isPending} className="rounded-lg bg-[var(--accent)] px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">
          {save.isPending ? "Saving…" : "Save refund"}
        </button>
      </div>
    </form>
  );
}

export function Refunds({ role }: { role: Role }) {
  const canEdit = role !== "Family Viewer";
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<"thisMonth" | "pending" | "all">("all");
  const [status, setStatus] = useState("");
  const [search, setSearch] = useState("");
  const [month, setMonth] = useState("");
  const [editing, setEditing] = useState<Refund | null>(null);
  const [showForm, setShowForm] = useState(false);
  const exportCsv = useCsvExport();

  const refunds = useQuery({
    queryKey: ["refunds", status, search],
    queryFn: () =>
      api.listRefunds({
        ...(status ? { status } : {}),
        ...(search ? { search } : {}),
      }),
  });
  const residents = useQuery({
    queryKey: ["residents", "", "", ""],
    queryFn: () => api.listResidents({}),
  });
  const del = useMutation({
    mutationFn: async (id: number) => api.deleteRefund({ id, actorRole: role }),
    onSuccess: () => queryClient.invalidateQueries(),
  });

  const all = refunds.data?.refunds ?? [];
  const thisMonthKey = month || new Date().toISOString().slice(0, 7);
  const shown = all.filter((r) => {
    if (tab === "pending") return r.status !== "Refunded" && r.status !== "Cancelled";
    if (tab === "thisMonth") {
      return (
        (r.vacatingDate?.startsWith(thisMonthKey) ?? false) ||
        (r.refundPaymentDate?.startsWith(thisMonthKey) ?? false) ||
        r.sourceMonth === thisMonthKey
      );
    }
    return true;
  });
  const pendingTotal = all
    .filter((r) => r.status !== "Refunded" && r.status !== "Cancelled")
    .reduce((s, r) => s + r.pendingRefund, 0);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-display text-2xl font-bold text-[var(--accent-deep)]">Refund Management</h2>
        <div className="flex gap-2">
          <button type="button" className="flex items-center gap-1.5 rounded-lg border border-[var(--border)] bg-white px-3 py-2 text-sm font-semibold" onClick={() => exportCsv.mutate({ dataset: "refunds" })}>
            <Download size={15} /> Export CSV
          </button>
          {canEdit ? (
            <button type="button" className="flex items-center gap-1.5 rounded-lg bg-[var(--accent)] px-4 py-2 text-sm font-semibold text-white" onClick={() => { setEditing(null); setShowForm(true); }}>
              <Plus size={16} /> Add refund
            </button>
          ) : null}
        </div>
      </div>
      <p className="max-w-3xl text-sm text-[var(--dim)]">
        Security deposits are tracked separately from rent and business income — refunds never count as
        operating expenses. Pending refunds total{" "}
        <strong className="text-[var(--gold)]">{inr(pendingTotal)}</strong>.
      </p>

      <div className="flex flex-wrap items-center gap-2">
        <div className="flex rounded-lg border border-[var(--border)] bg-white p-1" role="tablist" aria-label="Refund views">
          {(
            [
              ["all", "All refunds"],
              ["thisMonth", "This month"],
              ["pending", "Pending"],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              role="tab"
              aria-selected={tab === key}
              type="button"
              className={`rounded-md px-3 py-1.5 text-sm font-semibold ${tab === key ? "bg-[var(--accent)] text-white" : "text-[var(--dim)]"}`}
              onClick={() => setTab(key)}
            >
              {label}
            </button>
          ))}
        </div>
        {tab === "thisMonth" ? (
          <input
            aria-label="Refund month (YYYY-MM)"
            className="rounded-lg border border-[var(--border)] bg-white px-3 py-2 text-sm"
            placeholder="YYYY-MM"
            value={month}
            onChange={(e) => setMonth(e.target.value)}
          />
        ) : null}
        <select aria-label="Filter by refund status" className="rounded-lg border border-[var(--border)] bg-white px-3 py-2 text-sm" value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">All statuses</option>
          {REFUND_STATUSES.map((s) => (
            <option key={s} value={s}>{s}</option>
          ))}
        </select>
        <input aria-label="Search refunds" className="min-w-48 flex-1 rounded-lg border border-[var(--border)] bg-white px-3 py-2 text-sm" placeholder="Search name, phone or room…" value={search} onChange={(e) => setSearch(e.target.value)} />
      </div>

      {refunds.isPending ? (
        <p className="py-8 text-center text-sm text-[var(--dim)]">Loading refunds…</p>
      ) : shown.length === 0 ? (
        <EmptyState message="No refund records in this view yet." />
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-[var(--border)] bg-[var(--surface)] shadow-sm">
          <table className="w-full min-w-[900px] text-left text-sm">
            <thead>
              <tr className="border-b border-[var(--border)] bg-[var(--surface-alt)]/60 text-xs uppercase tracking-wide text-[var(--dim)]">
                <th className="px-4 py-3">Resident</th>
                <th className="px-4 py-3">Vacating</th>
                <th className="px-4 py-3">Deposit</th>
                <th className="px-4 py-3">Final refund</th>
                <th className="px-4 py-3">Refunded</th>
                <th className="px-4 py-3">Pending</th>
                <th className="px-4 py-3">Status</th>
                {canEdit ? <th className="px-4 py-3 text-right">Actions</th> : null}
              </tr>
            </thead>
            <tbody>
              {shown.map((r) => {
                const overdue =
                  r.status !== "Refunded" &&
                  r.status !== "Cancelled" &&
                  r.vacatingDate != null &&
                  daysUntil(r.vacatingDate) < 0;
                return (
                  <tr key={r.id} className={`border-b border-[var(--border)]/60 ${overdue ? "bg-red-50" : ""}`}>
                    <td className="px-4 py-3">
                      <div className="font-semibold">{r.residentName}</div>
                      <div className="text-xs text-[var(--dim)]">{r.roomNumber ?? ""} · {r.phone ?? ""}</div>
                      {r.remarks ? <div className="max-w-64 text-xs italic text-[var(--dim)]">{r.remarks}</div> : null}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      {fmtDate(r.vacatingDate)}
                      {overdue ? <div className="text-xs font-semibold text-red-600">Overdue</div> : null}
                    </td>
                    <td className="px-4 py-3">{r.securityDeposit > 0 ? inr(r.securityDeposit) : "—"}</td>
                    <td className="px-4 py-3 font-semibold">
                      {inr(r.finalRefund)}
                      {r.expectedRefund ? <div className="text-xs font-normal text-[var(--dim)]">as stated in workbook</div> : null}
                    </td>
                    <td className="px-4 py-3">{inr(r.amountRefunded)}</td>
                    <td className="px-4 py-3">{inr(r.pendingRefund)}</td>
                    <td className="px-4 py-3"><StatusPill status={r.status} /></td>
                    {canEdit ? (
                      <td className="px-4 py-3">
                        <div className="flex items-center justify-end gap-3">
                          <button type="button" aria-label={`Edit refund for ${r.residentName}`} className="text-[var(--accent)]" onClick={() => { setEditing(r); setShowForm(true); }}>
                            <Pencil size={16} />
                          </button>
                          <ConfirmButton label="Delete" confirmLabel="Confirm" onConfirm={() => del.mutate(r.id)} />
                        </div>
                      </td>
                    ) : null}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <p className="text-xs text-[var(--dim)]">
        Showing {shown.length} of {all.length} refund records · {monthLabel(thisMonthKey)} view available above.
      </p>
      {showForm ? (
        <Modal title={editing ? "Edit refund" : "Add refund"} onClose={() => setShowForm(false)} wide>
          <RefundForm initial={editing} residents={residents.data?.residents ?? []} role={role} onClose={() => setShowForm(false)} />
        </Modal>
      ) : null}
    </div>
  );
}
