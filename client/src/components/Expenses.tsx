import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Pencil, Plus } from "lucide-react";
import { api, type ApiResponse } from "../api";
import {
ConfirmButton,
EmptyState,
Field,
Modal,
fmtDate,
inr,
inputCls,
monthLabel,
type Role,
} from "../lib";
import { actionFields } from "@hatch/space-sdk/fields";
import type { Actions } from "../../../server/src/actions";

const FIELDS = actionFields<typeof Actions>();
type Expense = ApiResponse<typeof api, "listExpenses">["expenses"][number];

export const EXPENSE_CATEGORIES = [
  "Grocery",
  "Electricity",
  "Maintenance",
  "Staff Salary",
  "Plumbing",
  "Electrical Repairs",
  "Cleaning",
  "Water",
  "Internet",
  "Furniture",
  "Appliances",
  "Transportation",
  "Drainage",
  "Building Rent",
  "Other Expenses",
];

function ExpenseForm({
  initial,
  role,
  onClose,
}: {
  initial: Expense | null;
  role: Role;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const [form, setForm] = useState({
    expenseDate: initial?.expenseDate ?? "",
    category: initial?.category ?? "Other Expenses",
    description: initial?.description ?? "",
    amount: initial?.amount ?? 0,
    vendor: initial?.vendor ?? "",
    paymentMethod: initial?.paymentMethod ?? "",
    invoiceRef: initial?.invoiceRef ?? "",
    remarks: initial?.remarks ?? "",
  });
  const [error, setError] = useState("");
  const save = useMutation({
    mutationFn: async () =>
      api.saveExpense({
        ...(initial ? { id: initial.id } : {}),
        expenseDate: form.expenseDate,
        category: form.category,
        description: form.description,
        amount: form.amount,
        vendor: form.vendor || undefined,
        paymentMethod: form.paymentMethod || undefined,
        invoiceRef: form.invoiceRef || undefined,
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
        if (!/^\d{4}-\d{2}-\d{2}$/.test(form.expenseDate)) {
          setError("Please pick a valid date.");
          return;
        }
        if (!form.description.trim()) {
          setError("Please describe the expense.");
          return;
        }
        save.mutate();
      }}
      className="space-y-3"
    >
      <div className="grid grid-cols-2 gap-3">
        <Field label="Date *">
          <input {...FIELDS.saveExpense.expenseDate} className={inputCls} type="date" value={form.expenseDate} onChange={(e) => setForm((f) => ({ ...f, expenseDate: e.target.value }))} />
        </Field>
        <Field label="Category">
          <select aria-label="Expense category" className={inputCls} value={form.category} onChange={(e) => setForm((f) => ({ ...f, category: e.target.value }))}>
            {EXPENSE_CATEGORIES.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
        </Field>
        <Field label="Amount (₹) *">
          <input {...FIELDS.saveExpense.amount} className={inputCls} type="number" value={form.amount} onChange={(e) => setForm((f) => ({ ...f, amount: Number(e.target.value) || 0 }))} />
        </Field>
        <Field label="Vendor">
          <input {...FIELDS.saveExpense.vendor} className={inputCls} value={form.vendor} onChange={(e) => setForm((f) => ({ ...f, vendor: e.target.value }))} />
        </Field>
        <Field label="Payment method">
          <input {...FIELDS.saveExpense.paymentMethod} className={inputCls} value={form.paymentMethod} onChange={(e) => setForm((f) => ({ ...f, paymentMethod: e.target.value }))} placeholder="UPI / Cash / Bank" />
        </Field>
        <Field label="Invoice reference">
          <input {...FIELDS.saveExpense.invoiceRef} className={inputCls} value={form.invoiceRef} onChange={(e) => setForm((f) => ({ ...f, invoiceRef: e.target.value }))} />
        </Field>
      </div>
      <Field label="Description *">
        <input {...FIELDS.saveExpense.description} className={inputCls} value={form.description} onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))} />
      </Field>
      <Field label="Remarks">
        <textarea {...FIELDS.saveExpense.remarks} className={inputCls} rows={2} value={form.remarks} onChange={(e) => setForm((f) => ({ ...f, remarks: e.target.value }))} />
      </Field>
      {error ? <p className="text-sm text-red-600">{error}</p> : null}
      <div className="flex justify-end gap-2">
        <button type="button" className="rounded-lg px-4 py-2 text-sm font-medium text-[var(--dim)]" onClick={onClose}>Cancel</button>
        <button type="submit" disabled={save.isPending} className="rounded-lg bg-[var(--accent)] px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">
          {save.isPending ? "Saving…" : "Save expense"}
        </button>
      </div>
    </form>
  );
}

export function Expenses({ role }: { role: Role }) {
  const canEdit = role !== "Family Viewer";
  const queryClient = useQueryClient();
  const [month, setMonth] = useState("");
  const [category, setCategory] = useState("");
  const [editing, setEditing] = useState<Expense | null>(null);
  const [showForm, setShowForm] = useState(false);
  const dash = useQuery({ queryKey: ["dashboard", ""], queryFn: () => api.getDashboard({}) });
  const data = useQuery({
    queryKey: ["expenses", month, category],
    queryFn: () =>
      api.listExpenses({
        ...(month ? { month } : {}),
        ...(category ? { category } : {}),
      }),
  });
  const del = useMutation({
    mutationFn: async (id: number) => api.deleteExpense({ id, actorRole: role }),
    onSuccess: () => queryClient.invalidateQueries(),
  });
  const list = data.data?.expenses ?? [];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-display text-2xl font-bold text-[var(--accent-deep)]">Expenses</h2>
        {canEdit ? (
          <button type="button" className="flex items-center gap-1.5 rounded-lg bg-[var(--accent)] px-4 py-2 text-sm font-semibold text-white" onClick={() => { setEditing(null); setShowForm(true); }}>
            <Plus size={16} /> Add expense
          </button>
        ) : null}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <select aria-label="Filter by month" className="rounded-lg border border-[var(--border)] bg-white px-3 py-2 text-sm" value={month} onChange={(e) => setMonth(e.target.value)}>
          <option value="">All months</option>
          {(dash.data?.availableMonths ?? []).map((m) => (
            <option key={m} value={m}>{monthLabel(m)}</option>
          ))}
        </select>
        <select aria-label="Filter by category" className="rounded-lg border border-[var(--border)] bg-white px-3 py-2 text-sm" value={category} onChange={(e) => setCategory(e.target.value)}>
          <option value="">All categories</option>
          {EXPENSE_CATEGORIES.map((c) => (
            <option key={c} value={c}>{c}</option>
          ))}
        </select>
        <span className="text-sm">Total: <strong>{inr(data.data?.total ?? 0)}</strong></span>
      </div>
      {data.isPending ? (
        <p className="py-8 text-center text-sm text-[var(--dim)]">Loading expenses…</p>
      ) : list.length === 0 ? (
        <EmptyState message="No expenses in this view. Workbook salary, drainage and building-rent lines appear here after import." />
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-[var(--border)] bg-[var(--surface)] shadow-sm">
          <table className="w-full min-w-[720px] text-left text-sm">
            <thead>
              <tr className="border-b border-[var(--border)] bg-[var(--surface-alt)]/60 text-xs uppercase tracking-wide text-[var(--dim)]">
                <th className="px-4 py-3">Date</th>
                <th className="px-4 py-3">Category</th>
                <th className="px-4 py-3">Description</th>
                <th className="px-4 py-3">Vendor</th>
                <th className="px-4 py-3">Amount</th>
                {canEdit ? <th className="px-4 py-3 text-right">Actions</th> : null}
              </tr>
            </thead>
            <tbody>
              {list.map((e) => (
                <tr key={e.id} className="border-b border-[var(--border)]/60">
                  <td className="px-4 py-3 whitespace-nowrap">{fmtDate(e.expenseDate)}</td>
                  <td className="px-4 py-3">{e.category}</td>
                  <td className="px-4 py-3">
                    {e.description}
                    {e.remarks ? <div className="text-xs italic text-[var(--dim)]">{e.remarks}</div> : null}
                  </td>
                  <td className="px-4 py-3">{e.vendor ?? "—"}</td>
                  <td className="px-4 py-3 font-semibold">{inr(e.amount)}</td>
                  {canEdit ? (
                    <td className="px-4 py-3">
                      <div className="flex items-center justify-end gap-3">
                        <button type="button" aria-label={`Edit expense ${e.description}`} className="text-[var(--accent)]" onClick={() => { setEditing(e); setShowForm(true); }}>
                          <Pencil size={16} />
                        </button>
                        <ConfirmButton label="Delete" confirmLabel="Confirm" onConfirm={() => del.mutate(e.id)} />
                      </div>
                    </td>
                  ) : null}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {showForm ? (
        <Modal title={editing ? "Edit expense" : "Add expense"} onClose={() => setShowForm(false)}>
          <ExpenseForm initial={editing} role={role} onClose={() => setShowForm(false)} />
        </Modal>
      ) : null}
    </div>
  );
}
