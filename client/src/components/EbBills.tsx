import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Pencil, Plus } from "lucide-react";
import { api, type ApiResponse } from "../api";
import {
ConfirmButton,
EmptyState,
Field,
Modal,
StatusPill,
inr,
inputCls,
monthLabel,
type Role,
} from "../lib";
import { actionFields } from "@hatch/space-sdk/fields";
import type { Actions } from "../../../server/src/actions";

const FIELDS = actionFields<typeof Actions>();
type EbBill = ApiResponse<typeof api, "listEbBills">["bills"][number];

function EbForm({
  initial,
  role,
  onClose,
}: {
  initial: EbBill | null;
  role: Role;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const [form, setForm] = useState({
    building: initial?.building ?? "",
    billMonth: initial?.billMonth ?? "",
    previousReading: initial?.previousReading ?? "",
    currentReading: initial?.currentReading ?? "",
    billAmount: initial?.billAmount ?? 0,
    amountPaid: initial?.amountPaid ?? 0,
    paymentStatus: initial?.paymentStatus ?? "Pending",
    paymentDate: initial?.paymentDate ?? "",
    remarks: initial?.remarks ?? "",
  });
  const [error, setError] = useState("");
  const save = useMutation({
    mutationFn: async () =>
      api.saveEbBill({
        ...(initial ? { id: initial.id } : {}),
        building: form.building,
        billMonth: form.billMonth,
        previousReading: form.previousReading === "" ? undefined : Number(form.previousReading),
        currentReading: form.currentReading === "" ? undefined : Number(form.currentReading),
        billAmount: form.billAmount,
        amountPaid: form.amountPaid,
        paymentStatus: form.paymentStatus,
        paymentDate: (form.paymentDate || undefined) as never,
        remarks: form.remarks || undefined,
        actorRole: role,
      }),
    onSuccess: () => {
      queryClient.invalidateQueries();
      onClose();
    },
    onError: (e) => setError(e.message),
  });
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (!form.building.trim()) {
          setError("Please enter the building / block.");
          return;
        }
        if (!/^\d{4}-\d{2}$/.test(form.billMonth)) {
          setError("Bill month must be in YYYY-MM format.");
          return;
        }
        save.mutate();
      }}
      className="space-y-3"
    >
      <div className="grid grid-cols-2 gap-3">
        <Field label="Building / Block *">
          <input {...FIELDS.saveEbBill.building} className={inputCls} value={form.building} onChange={(e) => setForm((f) => ({ ...f, building: e.target.value }))} placeholder="Block A" />
        </Field>
        <Field label="Bill month (YYYY-MM) *">
          <input {...FIELDS.saveEbBill.billMonth} className={inputCls} value={form.billMonth} onChange={(e) => setForm((f) => ({ ...f, billMonth: e.target.value }))} placeholder="2026-12" />
        </Field>
        <Field label="Previous reading">
          <input {...FIELDS.saveEbBill.previousReading} className={inputCls} type="number" value={form.previousReading} onChange={(e) => setForm((f) => ({ ...f, previousReading: e.target.value }))} />
        </Field>
        <Field label="Current reading">
          <input {...FIELDS.saveEbBill.currentReading} className={inputCls} type="number" value={form.currentReading} onChange={(e) => setForm((f) => ({ ...f, currentReading: e.target.value }))} />
        </Field>
        <Field label="Bill amount (₹)">
          <input {...FIELDS.saveEbBill.billAmount} className={inputCls} type="number" value={form.billAmount} onChange={(e) => setForm((f) => ({ ...f, billAmount: Number(e.target.value) || 0 }))} />
        </Field>
        <Field label="Amount paid (₹)">
          <input {...FIELDS.saveEbBill.amountPaid} className={inputCls} type="number" value={form.amountPaid} onChange={(e) => setForm((f) => ({ ...f, amountPaid: Number(e.target.value) || 0 }))} />
        </Field>
        <Field label="Payment status">
          <select aria-label="Payment status" className={inputCls} value={form.paymentStatus} onChange={(e) => setForm((f) => ({ ...f, paymentStatus: e.target.value }))}>
            {["Paid", "Partially Paid", "Pending", "Overdue"].map((s) => (
              <option key={s} value={s}>{s}</option>
            ))}
          </select>
        </Field>
        <Field label="Payment date">
          <input {...FIELDS.saveEbBill.paymentDate} className={inputCls} type="date" value={form.paymentDate} onChange={(e) => setForm((f) => ({ ...f, paymentDate: e.target.value }))} />
        </Field>
      </div>
      <Field label="Remarks">
        <textarea {...FIELDS.saveEbBill.remarks} className={inputCls} rows={2} value={form.remarks} onChange={(e) => setForm((f) => ({ ...f, remarks: e.target.value }))} />
      </Field>
      {error ? <p className="text-sm text-red-600">{error}</p> : null}
      <div className="flex justify-end gap-2">
        <button type="button" className="rounded-lg px-4 py-2 text-sm font-medium text-[var(--dim)]" onClick={onClose}>Cancel</button>
        <button type="submit" disabled={save.isPending} className="rounded-lg bg-[var(--accent)] px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">
          {save.isPending ? "Saving…" : "Save EB bill"}
        </button>
      </div>
    </form>
  );
}

export function EbBills({ role }: { role: Role }) {
  const canEdit = role !== "Family Viewer";
  const queryClient = useQueryClient();
  const [month, setMonth] = useState("");
  const [editing, setEditing] = useState<EbBill | null>(null);
  const [showForm, setShowForm] = useState(false);
  const dash = useQuery({ queryKey: ["dashboard", ""], queryFn: () => api.getDashboard({}) });
  const data = useQuery({
    queryKey: ["eb", month],
    queryFn: () => api.listEbBills(month ? { month } : {}),
  });
  const del = useMutation({
    mutationFn: async (id: number) => api.deleteEbBill({ id, actorRole: role }),
    onSuccess: () => queryClient.invalidateQueries(),
  });
  const bills = data.data?.bills ?? [];
  const residentEb = data.data?.residentEb ?? [];
  const pendingEb = residentEb.reduce((s, r) => {
    if (r.paymentStatus === "Paid") return s;
    const rentPart = r.totalDue - r.ebAmount;
    const ebPaid = Math.max(0, r.amountPaid - rentPart);
    return s + Math.max(0, r.ebAmount - ebPaid);
  }, 0);
  const totalEb = residentEb.reduce((s, r) => s + r.ebAmount, 0);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-display text-2xl font-bold text-[var(--accent-deep)]">EB Bills</h2>
        <div className="flex items-center gap-2">
          <select aria-label="Filter by month" className="rounded-lg border border-[var(--border)] bg-white px-3 py-2 text-sm" value={month} onChange={(e) => setMonth(e.target.value)}>
            <option value="">All months</option>
            {(dash.data?.availableMonths ?? []).map((m) => (
              <option key={m} value={m}>{monthLabel(m)}</option>
            ))}
          </select>
          {canEdit ? (
            <button type="button" className="flex items-center gap-1.5 rounded-lg bg-[var(--accent)] px-4 py-2 text-sm font-semibold text-white" onClick={() => { setEditing(null); setShowForm(true); }}>
              <Plus size={16} /> Add EB bill
            </button>
          ) : null}
        </div>
      </div>

      <div className="flex flex-wrap gap-4 text-sm">
        <span>Resident EB billed: <strong>{inr(totalEb)}</strong></span>
        <span>EB pending collection: <strong className="text-[var(--gold)]">{inr(pendingEb)}</strong></span>
        <span>Standalone bills: <strong>{bills.length}</strong></span>
      </div>

      <section>
        <h3 className="mb-2 font-display text-lg font-semibold text-[var(--accent-deep)]">Building EB bills</h3>
        {bills.length === 0 ? (
          <EmptyState message="No standalone building EB bills recorded. Add one for a whole block/building meter reading." />
        ) : (
          <div className="overflow-x-auto rounded-2xl border border-[var(--border)] bg-[var(--surface)] shadow-sm">
            <table className="w-full min-w-[720px] text-left text-sm">
              <thead>
                <tr className="border-b border-[var(--border)] bg-[var(--surface-alt)]/60 text-xs uppercase tracking-wide text-[var(--dim)]">
                  <th className="px-4 py-3">Building</th>
                  <th className="px-4 py-3">Month</th>
                  <th className="px-4 py-3">Units</th>
                  <th className="px-4 py-3">Bill</th>
                  <th className="px-4 py-3">Paid</th>
                  <th className="px-4 py-3">Pending</th>
                  <th className="px-4 py-3">Status</th>
                  {canEdit ? <th className="px-4 py-3 text-right">Actions</th> : null}
                </tr>
              </thead>
              <tbody>
                {bills.map((b) => (
                  <tr key={b.id} className="border-b border-[var(--border)]/60">
                    <td className="px-4 py-3 font-semibold">{b.building}</td>
                    <td className="px-4 py-3">{monthLabel(b.billMonth)}</td>
                    <td className="px-4 py-3">{b.unitsConsumed ?? "—"}</td>
                    <td className="px-4 py-3">{inr(b.billAmount)}</td>
                    <td className="px-4 py-3">{inr(b.amountPaid)}</td>
                    <td className="px-4 py-3">{inr(b.pendingAmount)}</td>
                    <td className="px-4 py-3"><StatusPill status={b.paymentStatus} /></td>
                    {canEdit ? (
                      <td className="px-4 py-3">
                        <div className="flex items-center justify-end gap-3">
                          <button type="button" aria-label={`Edit EB bill for ${b.building}`} className="text-[var(--accent)]" onClick={() => { setEditing(b); setShowForm(true); }}>
                            <Pencil size={16} />
                          </button>
                          <ConfirmButton label="Delete" confirmLabel="Confirm" onConfirm={() => del.mutate(b.id)} />
                        </div>
                      </td>
                    ) : null}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section>
        <h3 className="mb-2 font-display text-lg font-semibold text-[var(--accent-deep)]">Resident EB charges</h3>
        <p className="mb-2 text-sm text-[var(--dim)]">
          Each resident&apos;s EB share comes from their monthly rent record in the workbook. Edit amounts in Rent Management.
        </p>
        {data.isPending ? (
          <p className="py-6 text-center text-sm text-[var(--dim)]">Loading…</p>
        ) : residentEb.length === 0 ? (
          <EmptyState message="No resident EB charges for this period." />
        ) : (
          <div className="overflow-x-auto rounded-2xl border border-[var(--border)] bg-[var(--surface)] shadow-sm">
            <table className="w-full min-w-[680px] text-left text-sm">
              <thead>
                <tr className="border-b border-[var(--border)] bg-[var(--surface-alt)]/60 text-xs uppercase tracking-wide text-[var(--dim)]">
                  <th className="px-4 py-3">Resident</th>
                  <th className="px-4 py-3">Month</th>
                  <th className="px-4 py-3">EB amount</th>
                  <th className="px-4 py-3">Total due</th>
                  <th className="px-4 py-3">Paid</th>
                  <th className="px-4 py-3">Status</th>
                </tr>
              </thead>
              <tbody>
                {residentEb.map((r) => (
                  <tr key={r.id} className="border-b border-[var(--border)]/60">
                    <td className="px-4 py-3">
                      <div className="font-semibold">{r.residentName}</div>
                      <div className="text-xs text-[var(--dim)]">{r.roomLabel ?? ""}</div>
                    </td>
                    <td className="px-4 py-3">{monthLabel(r.month)}</td>
                    <td className="px-4 py-3">{inr(r.ebAmount)}</td>
                    <td className="px-4 py-3">{inr(r.totalDue)}</td>
                    <td className="px-4 py-3">{inr(r.amountPaid)}</td>
                    <td className="px-4 py-3"><StatusPill status={r.paymentStatus} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {showForm ? (
        <Modal title={editing ? "Edit EB bill" : "Add EB bill"} onClose={() => setShowForm(false)}>
          <EbForm initial={editing} role={role} onClose={() => setShowForm(false)} />
        </Modal>
      ) : null}
    </div>
  );
}
