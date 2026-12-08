import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Pencil, Plus, Printer } from "lucide-react";
import { api, type ApiResponse } from "../api";
import {
ConfirmButton,
EmptyState,
Field,
Modal,
StatusPill,
fmtDate,
inr,
inputCls,
monthLabel,
type Role,
} from "../lib";
import { actionFields } from "@hatch/space-sdk/fields";
import type { Actions } from "../../../server/src/actions";

const FIELDS = actionFields<typeof Actions>();
type RentRecord = ApiResponse<typeof api, "listRentRecords">["records"][number];

function RentForm({
  initial,
  residents,
  role,
  onClose,
}: {
  initial: RentRecord | null;
  residents: { id: number; fullName: string }[];
  role: Role;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const [form, setForm] = useState({
    residentId: initial?.residentId ? String(initial.residentId) : "",
    month: initial?.month ?? "",
    rentAmount: initial?.rentAmount ?? 0,
    ebAmount: initial?.ebAmount ?? 0,
    maintenanceAmount: initial?.maintenanceAmount ?? 0,
    otherCharges: initial?.otherCharges ?? 0,
    lateFine: initial?.lateFine ?? 0,
    amountPaid: initial?.amountPaid ?? 0,
    paymentStatus: initial?.paymentStatus ?? "Pending",
    paymentDate: initial?.paymentDate ?? "",
    paymentMethod: initial?.paymentMethod ?? "",
    transactionRef: initial?.transactionRef ?? "",
    remarks: initial?.remarks ?? "",
  });
  const [error, setError] = useState("");
  const save = useMutation({
    mutationFn: async () =>
      api.saveRentRecord({
        ...(initial ? { id: initial.id } : {}),
        residentId: Number(form.residentId),
        month: form.month,
        rentAmount: form.rentAmount,
        ebAmount: form.ebAmount,
        maintenanceAmount: form.maintenanceAmount,
        otherCharges: form.otherCharges,
        lateFine: form.lateFine,
        amountPaid: form.amountPaid,
        paymentStatus: form.paymentStatus,
        paymentDate: (form.paymentDate || undefined) as never,
        paymentMethod: form.paymentMethod || undefined,
        transactionRef: form.transactionRef || undefined,
        remarks: form.remarks || undefined,
        actorRole: role,
      }),
    onSuccess: () => {
      queryClient.invalidateQueries();
      onClose();
    },
    onError: (e) => setError(e.message),
  });
  const num = (k: "rentAmount" | "ebAmount" | "maintenanceAmount" | "otherCharges" | "lateFine" | "amountPaid") => (
    e: React.ChangeEvent<HTMLInputElement>,
  ) => setForm((f) => ({ ...f, [k]: Number(e.target.value) || 0 }));
  const txt = (k: "paymentMethod" | "transactionRef" | "remarks" | "paymentDate") => (
    e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>,
  ) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const total =
    form.rentAmount + form.ebAmount + form.maintenanceAmount + form.otherCharges + form.lateFine;

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (!form.residentId) {
          setError("Please choose a resident.");
          return;
        }
        if (!/^\d{4}-\d{2}$/.test(form.month)) {
          setError("Month must be in YYYY-MM format.");
          return;
        }
        save.mutate();
      }}
      className="space-y-3"
    >
      <div className="grid grid-cols-2 gap-3">
        <Field label="Resident *">
          <select aria-label="Resident" className={inputCls} value={form.residentId} onChange={(e) => setForm((f) => ({ ...f, residentId: e.target.value }))}>
            <option value="">Choose resident…</option>
            {residents.map((r) => (
              <option key={r.id} value={r.id}>{r.fullName}</option>
            ))}
          </select>
        </Field>
        <Field label="Month (YYYY-MM) *">
          <input {...FIELDS.saveRentRecord.month} className={inputCls} value={form.month} onChange={(e) => setForm((f) => ({ ...f, month: e.target.value }))} placeholder="2026-12" />
        </Field>
        <Field label="Rent (₹)">
          <input {...FIELDS.saveRentRecord.rentAmount} className={inputCls} type="number" value={form.rentAmount} onChange={num("rentAmount")} />
        </Field>
        <Field label="EB bill (₹)">
          <input {...FIELDS.saveRentRecord.ebAmount} className={inputCls} type="number" value={form.ebAmount} onChange={num("ebAmount")} />
        </Field>
        <Field label="Maintenance (₹)">
          <input {...FIELDS.saveRentRecord.maintenanceAmount} className={inputCls} type="number" value={form.maintenanceAmount} onChange={num("maintenanceAmount")} />
        </Field>
        <Field label="Other charges (₹)">
          <input {...FIELDS.saveRentRecord.otherCharges} className={inputCls} type="number" value={form.otherCharges} onChange={num("otherCharges")} />
        </Field>
        <Field label="Late payment fine (₹)">
          <input {...FIELDS.saveRentRecord.lateFine} className={inputCls} type="number" value={form.lateFine} onChange={num("lateFine")} />
        </Field>
        <Field label="Amount paid (₹)">
          <input {...FIELDS.saveRentRecord.amountPaid} className={inputCls} type="number" value={form.amountPaid} onChange={num("amountPaid")} />
        </Field>
        <Field label="Payment status">
          <select aria-label="Payment status" className={inputCls} value={form.paymentStatus} onChange={(e) => setForm((f) => ({ ...f, paymentStatus: e.target.value }))}>
            {["Paid", "Partially Paid", "Pending", "Overdue"].map((s) => (
              <option key={s} value={s}>{s}</option>
            ))}
          </select>
        </Field>
        <Field label="Payment date">
          <input {...FIELDS.saveRentRecord.paymentDate} className={inputCls} type="date" value={form.paymentDate} onChange={txt("paymentDate")} />
        </Field>
        <Field label="Payment method">
          <input {...FIELDS.saveRentRecord.paymentMethod} className={inputCls} value={form.paymentMethod} onChange={txt("paymentMethod")} placeholder="UPI / Cash / Bank transfer" />
        </Field>
        <Field label="Transaction reference">
          <input {...FIELDS.saveRentRecord.transactionRef} className={inputCls} value={form.transactionRef} onChange={txt("transactionRef")} />
        </Field>
      </div>
      <Field label="Remarks">
        <textarea {...FIELDS.saveRentRecord.remarks} className={inputCls} rows={2} value={form.remarks} onChange={txt("remarks")} />
      </Field>
      <p className="text-sm text-[var(--dim)]">
        Total due: <strong className="text-[var(--text)]">{inr(total)}</strong> · Pending:{" "}
        <strong className="text-[var(--gold)]">{inr(Math.max(0, total - form.amountPaid))}</strong>
      </p>
      {error ? <p className="text-sm text-red-600">{error}</p> : null}
      <div className="flex justify-end gap-2">
        <button type="button" className="rounded-lg px-4 py-2 text-sm font-medium text-[var(--dim)]" onClick={onClose}>Cancel</button>
        <button type="submit" disabled={save.isPending} className="rounded-lg bg-[var(--accent)] px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">
          {save.isPending ? "Saving…" : "Save record"}
        </button>
      </div>
    </form>
  );
}

function Receipt({ record, onClose }: { record: RentRecord; onClose: () => void }) {
  return (
    <div className="space-y-3">
      <div className="rounded-xl border border-[var(--border)] p-5 print:border-0">
        <div className="text-center">
          <div className="font-display text-xl font-bold text-[var(--accent)]">SpringHomestays</div>
          <div className="text-xs text-[var(--dim)]">Better Place to Call Home · Chennai · Since 2016</div>
          <div className="mt-2 text-sm font-semibold uppercase tracking-wide">Rent Receipt</div>
        </div>
        <dl className="mt-4 space-y-1.5 text-sm">
          {[
            ["Resident", record.residentName],
            ["Phone", record.phone ?? "—"],
            ["Room", record.roomLabel ?? "—"],
            ["Month", monthLabel(record.month)],
            ["Rent", inr(record.rentAmount)],
            ["EB bill", inr(record.ebAmount)],
            ["Maintenance", inr(record.maintenanceAmount)],
            ["Other charges", inr(record.otherCharges)],
            ["Late fine", inr(record.lateFine)],
            ["Total due", inr(record.totalDue)],
            ["Amount paid", inr(record.amountPaid)],
            ["Pending balance", inr(record.pendingBalance)],
            ["Payment date", fmtDate(record.paymentDate)],
            ["Method", record.paymentMethod ?? "—"],
            ["Reference", record.transactionRef ?? "—"],
            ["Status", record.paymentStatus],
          ].map(([k, v]) => (
            <div key={k} className="flex justify-between border-b border-dashed border-[var(--border)] pb-1">
              <dt className="text-[var(--dim)]">{k}</dt>
              <dd className="font-medium">{v}</dd>
            </div>
          ))}
        </dl>
      </div>
      <p className="text-xs text-[var(--dim)]">Use your browser&apos;s print option to save this receipt as a PDF.</p>
      <div className="flex justify-end gap-2">
        <button type="button" className="rounded-lg px-4 py-2 text-sm font-medium text-[var(--dim)]" onClick={onClose}>Close</button>
      </div>
    </div>
  );
}

export function Rent({ role }: { role: Role }) {
  const canEdit = role !== "Family Viewer";
  const queryClient = useQueryClient();
  const [month, setMonth] = useState("");
  const [status, setStatus] = useState("");
  const [search, setSearch] = useState("");
  const [editing, setEditing] = useState<RentRecord | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [receipt, setReceipt] = useState<RentRecord | null>(null);

  const dash = useQuery({ queryKey: ["dashboard", ""], queryFn: () => api.getDashboard({}) });
  const records = useQuery({
    queryKey: ["rent", month, status, search],
    queryFn: () =>
      api.listRentRecords({
        ...(month ? { month } : {}),
        ...(status ? { paymentStatus: status } : {}),
        ...(search ? { search } : {}),
      }),
  });
  const residents = useQuery({
    queryKey: ["residents", "", "", ""],
    queryFn: () => api.listResidents({}),
  });
  const del = useMutation({
    mutationFn: async (id: number) => api.deleteRentRecord({ id, actorRole: role }),
    onSuccess: () => queryClient.invalidateQueries(),
  });
  const list = records.data?.records ?? [];
  const collected = list.reduce((s, r) => s + r.amountPaid, 0);
  const expected = list.reduce((s, r) => s + r.totalDue, 0);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-display text-2xl font-bold text-[var(--accent-deep)]">Rent Management</h2>
        {canEdit ? (
          <button type="button" className="flex items-center gap-1.5 rounded-lg bg-[var(--accent)] px-4 py-2 text-sm font-semibold text-white" onClick={() => { setEditing(null); setShowForm(true); }}>
            <Plus size={16} /> Add payment
          </button>
        ) : null}
      </div>
      <div className="flex flex-wrap gap-2">
        <select aria-label="Filter by month" className="rounded-lg border border-[var(--border)] bg-white px-3 py-2 text-sm" value={month} onChange={(e) => setMonth(e.target.value)}>
          <option value="">All months</option>
          {(dash.data?.availableMonths ?? []).map((m) => (
            <option key={m} value={m}>{monthLabel(m)}</option>
          ))}
        </select>
        <select aria-label="Filter by status" className="rounded-lg border border-[var(--border)] bg-white px-3 py-2 text-sm" value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">All statuses</option>
          {["Paid", "Partially Paid", "Pending", "Overdue"].map((s) => (
            <option key={s} value={s}>{s}</option>
          ))}
        </select>
        <input aria-label="Search rent records" className="min-w-48 flex-1 rounded-lg border border-[var(--border)] bg-white px-3 py-2 text-sm" placeholder="Search resident, phone or reference…" value={search} onChange={(e) => setSearch(e.target.value)} />
      </div>
      <div className="flex flex-wrap gap-4 text-sm">
        <span>Expected: <strong>{inr(expected)}</strong></span>
        <span>Collected: <strong className="text-[var(--accent)]">{inr(collected)}</strong></span>
        <span>Pending: <strong className="text-[var(--gold)]">{inr(Math.max(0, expected - collected))}</strong></span>
      </div>
      {records.isPending ? (
        <p className="py-8 text-center text-sm text-[var(--dim)]">Loading rent records…</p>
      ) : list.length === 0 ? (
        <EmptyState message="No rent records match. Import the workbook or add a payment record." />
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-[var(--border)] bg-[var(--surface)] shadow-sm">
          <table className="w-full min-w-[860px] text-left text-sm">
            <thead>
              <tr className="border-b border-[var(--border)] bg-[var(--surface-alt)]/60 text-xs uppercase tracking-wide text-[var(--dim)]">
                <th className="px-4 py-3">Resident</th>
                <th className="px-4 py-3">Month</th>
                <th className="px-4 py-3">Rent</th>
                <th className="px-4 py-3">EB</th>
                <th className="px-4 py-3">Total</th>
                <th className="px-4 py-3">Paid</th>
                <th className="px-4 py-3">Pending</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {list.map((r) => (
                <tr key={r.id} className="border-b border-[var(--border)]/60 hover:bg-[var(--surface-alt)]/40">
                  <td className="px-4 py-3">
                    <div className="font-semibold">{r.residentName}</div>
                    <div className="text-xs text-[var(--dim)]">{r.roomLabel ?? ""} · {r.phone ?? ""}</div>
                    {r.remarks ? <div className="max-w-56 text-xs italic text-[var(--dim)]">{r.remarks}</div> : null}
                    {r.maintenanceDue ? <div className="text-xs text-[var(--dim)]">Maintenance due: {r.maintenanceDue}</div> : null}
                  </td>
                  <td className="px-4 py-3 whitespace-nowrap">{monthLabel(r.month)}</td>
                  <td className="px-4 py-3">{inr(r.rentAmount)}</td>
                  <td className="px-4 py-3">{inr(r.ebAmount)}</td>
                  <td className="px-4 py-3">{inr(r.totalDue)}</td>
                  <td className="px-4 py-3">{inr(r.amountPaid)}</td>
                  <td className="px-4 py-3">{inr(r.pendingBalance)}</td>
                  <td className="px-4 py-3"><StatusPill status={r.paymentStatus} /></td>
                  <td className="px-4 py-3">
                    <div className="flex items-center justify-end gap-3">
                      <button type="button" aria-label={`Receipt for ${r.residentName}`} className="text-[var(--gold)]" onClick={() => setReceipt(r)}>
                        <Printer size={16} />
                      </button>
                      {canEdit ? (
                        <>
                          <button type="button" aria-label={`Edit record for ${r.residentName}`} className="text-[var(--accent)]" onClick={() => { setEditing(r); setShowForm(true); }}>
                            <Pencil size={16} />
                          </button>
                          <ConfirmButton label="Delete" confirmLabel="Confirm" onConfirm={() => del.mutate(r.id)} />
                        </>
                      ) : null}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {showForm ? (
        <Modal title={editing ? "Edit rent record" : "Add payment"} onClose={() => setShowForm(false)} wide>
          <RentForm initial={editing} residents={residents.data?.residents ?? []} role={role} onClose={() => setShowForm(false)} />
        </Modal>
      ) : null}
      {receipt ? (
        <Modal title="Payment receipt" onClose={() => setReceipt(null)}>
          <Receipt record={receipt} onClose={() => setReceipt(null)} />
        </Modal>
      ) : null}
    </div>
  );
}
