import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Cell, Legend, Pie, PieChart, ResponsiveContainer, Tooltip } from "recharts";
import { Pencil, Plus } from "lucide-react";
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
type Grocery = ApiResponse<typeof api, "listGroceries">["groceries"][number];

export const GROCERY_CATEGORIES = [
  "Rice",
  "Vegetables",
  "Fruits",
  "Milk",
  "Cooking Oil",
  "Dal",
  "Spices",
  "Other Groceries",
];

const COLORS = ["#065f46", "#d97706", "#0e7a5f", "#b45309", "#5f7268", "#92400e", "#047857", "#78350f"];

function GroceryForm({
  initial,
  role,
  onClose,
}: {
  initial: Grocery | null;
  role: Role;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const [form, setForm] = useState({
    purchaseDate: initial?.purchaseDate ?? "",
    itemName: initial?.itemName ?? "",
    category: initial?.category ?? "Other Groceries",
    quantity: initial?.quantity != null ? String(initial.quantity) : "",
    unit: initial?.unit ?? "",
    price: initial?.price ?? 0,
    shopName: initial?.shopName ?? "",
    paymentStatus: initial?.paymentStatus ?? "Paid",
    invoiceRef: initial?.invoiceRef ?? "",
    remarks: initial?.remarks ?? "",
  });
  const [error, setError] = useState("");
  const save = useMutation({
    mutationFn: async () =>
      api.saveGrocery({
        ...(initial ? { id: initial.id } : {}),
        purchaseDate: form.purchaseDate,
        itemName: form.itemName,
        category: form.category,
        quantity: form.quantity === "" ? undefined : Number(form.quantity),
        unit: form.unit || undefined,
        price: form.price,
        shopName: form.shopName || undefined,
        paymentStatus: form.paymentStatus,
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
        if (!/^\d{4}-\d{2}-\d{2}$/.test(form.purchaseDate)) {
          setError("Please pick a valid purchase date.");
          return;
        }
        if (!form.itemName.trim()) {
          setError("Please enter the item name.");
          return;
        }
        save.mutate();
      }}
      className="space-y-3"
    >
      <div className="grid grid-cols-2 gap-3">
        <Field label="Purchase date *">
          <input {...FIELDS.saveGrocery.purchaseDate} className={inputCls} type="date" value={form.purchaseDate} onChange={(e) => setForm((f) => ({ ...f, purchaseDate: e.target.value }))} />
        </Field>
        <Field label="Category">
          <select aria-label="Grocery category" className={inputCls} value={form.category} onChange={(e) => setForm((f) => ({ ...f, category: e.target.value }))}>
            {GROCERY_CATEGORIES.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
        </Field>
        <Field label="Item name *">
          <input {...FIELDS.saveGrocery.itemName} className={inputCls} value={form.itemName} onChange={(e) => setForm((f) => ({ ...f, itemName: e.target.value }))} />
        </Field>
        <Field label="Shop name">
          <input {...FIELDS.saveGrocery.shopName} className={inputCls} value={form.shopName} onChange={(e) => setForm((f) => ({ ...f, shopName: e.target.value }))} placeholder="Hyper Pure / Bhavani Store…" />
        </Field>
        <Field label="Quantity">
          <input {...FIELDS.saveGrocery.quantity} className={inputCls} type="number" value={form.quantity} onChange={(e) => setForm((f) => ({ ...f, quantity: e.target.value }))} />
        </Field>
        <Field label="Unit">
          <input {...FIELDS.saveGrocery.unit} className={inputCls} value={form.unit} onChange={(e) => setForm((f) => ({ ...f, unit: e.target.value }))} placeholder="kg / litres / packets" />
        </Field>
        <Field label="Total amount (₹) *">
          <input {...FIELDS.saveGrocery.price} className={inputCls} type="number" value={form.price} onChange={(e) => setForm((f) => ({ ...f, price: Number(e.target.value) || 0 }))} />
        </Field>
        <Field label="Payment status">
          <select aria-label="Payment status" className={inputCls} value={form.paymentStatus} onChange={(e) => setForm((f) => ({ ...f, paymentStatus: e.target.value }))}>
            {["Paid", "Pending", "Partially Paid"].map((s) => (
              <option key={s} value={s}>{s}</option>
            ))}
          </select>
        </Field>
        <Field label="Invoice reference">
          <input {...FIELDS.saveGrocery.invoiceRef} className={inputCls} value={form.invoiceRef} onChange={(e) => setForm((f) => ({ ...f, invoiceRef: e.target.value }))} />
        </Field>
      </div>
      <Field label="Remarks">
        <textarea {...FIELDS.saveGrocery.remarks} className={inputCls} rows={2} value={form.remarks} onChange={(e) => setForm((f) => ({ ...f, remarks: e.target.value }))} />
      </Field>
      {error ? <p className="text-sm text-red-600">{error}</p> : null}
      <div className="flex justify-end gap-2">
        <button type="button" className="rounded-lg px-4 py-2 text-sm font-medium text-[var(--dim)]" onClick={onClose}>Cancel</button>
        <button type="submit" disabled={save.isPending} className="rounded-lg bg-[var(--accent)] px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">
          {save.isPending ? "Saving…" : "Save purchase"}
        </button>
      </div>
    </form>
  );
}

export function Groceries({ role }: { role: Role }) {
  const canEdit = role !== "Family Viewer";
  const queryClient = useQueryClient();
  const [month, setMonth] = useState("");
  const [editing, setEditing] = useState<Grocery | null>(null);
  const [showForm, setShowForm] = useState(false);
  const dash = useQuery({ queryKey: ["dashboard", ""], queryFn: () => api.getDashboard({}) });
  const data = useQuery({
    queryKey: ["groceries", month],
    queryFn: () => api.listGroceries(month ? { month } : {}),
  });
  const del = useMutation({
    mutationFn: async (id: number) => api.deleteGrocery({ id, actorRole: role }),
    onSuccess: () => queryClient.invalidateQueries(),
  });
  const list = data.data?.groceries ?? [];
  const shopData = (data.data?.byShop ?? []).map((s) => ({ category: s.shop, amount: s.amount }));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-display text-2xl font-bold text-[var(--accent-deep)]">Grocery Management</h2>
        {canEdit ? (
          <button type="button" className="flex items-center gap-1.5 rounded-lg bg-[var(--accent)] px-4 py-2 text-sm font-semibold text-white" onClick={() => { setEditing(null); setShowForm(true); }}>
            <Plus size={16} /> Add purchase
          </button>
        ) : null}
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <select aria-label="Filter by month" className="rounded-lg border border-[var(--border)] bg-white px-3 py-2 text-sm" value={month} onChange={(e) => setMonth(e.target.value)}>
          <option value="">All months</option>
          {(dash.data?.availableMonths ?? []).map((m) => (
            <option key={m} value={m}>{monthLabel(m)}</option>
          ))}
        </select>
        <span className="text-sm">Total grocery spend: <strong>{inr(data.data?.total ?? 0)}</strong></span>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="lg:col-span-2">
          {data.isPending ? (
            <p className="py-8 text-center text-sm text-[var(--dim)]">Loading groceries…</p>
          ) : list.length === 0 ? (
            <EmptyState message="No grocery purchases in this view. Workbook grocery lines (Hyper Pure, Bhavani Store…) appear here after import." />
          ) : (
            <div className="overflow-x-auto rounded-2xl border border-[var(--border)] bg-[var(--surface)] shadow-sm">
              <table className="w-full min-w-[640px] text-left text-sm">
                <thead>
                  <tr className="border-b border-[var(--border)] bg-[var(--surface-alt)]/60 text-xs uppercase tracking-wide text-[var(--dim)]">
                    <th className="px-4 py-3">Date</th>
                    <th className="px-4 py-3">Item</th>
                    <th className="px-4 py-3">Shop</th>
                    <th className="px-4 py-3">Qty</th>
                    <th className="px-4 py-3">Amount</th>
                    <th className="px-4 py-3">Status</th>
                    {canEdit ? <th className="px-4 py-3 text-right">Actions</th> : null}
                  </tr>
                </thead>
                <tbody>
                  {list.map((g) => (
                    <tr key={g.id} className="border-b border-[var(--border)]/60">
                      <td className="px-4 py-3 whitespace-nowrap">{fmtDate(g.purchaseDate)}</td>
                      <td className="px-4 py-3">
                        {g.itemName}
                        <div className="text-xs text-[var(--dim)]">{g.category}</div>
                      </td>
                      <td className="px-4 py-3">{g.shopName ?? "—"}</td>
                      <td className="px-4 py-3">{g.quantity != null ? `${g.quantity} ${g.unit ?? ""}` : "—"}</td>
                      <td className="px-4 py-3 font-semibold">{inr(g.price)}</td>
                      <td className="px-4 py-3"><StatusPill status={g.paymentStatus} /></td>
                      {canEdit ? (
                        <td className="px-4 py-3">
                          <div className="flex items-center justify-end gap-3">
                            <button type="button" aria-label={`Edit ${g.itemName}`} className="text-[var(--accent)]" onClick={() => { setEditing(g); setShowForm(true); }}>
                              <Pencil size={16} />
                            </button>
                            <ConfirmButton label="Delete" confirmLabel="Confirm" onConfirm={() => del.mutate(g.id)} />
                          </div>
                        </td>
                      ) : null}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
        <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 shadow-sm">
          <h3 className="mb-2 font-display text-base font-semibold text-[var(--accent-deep)]">Spend by shop</h3>
          {shopData.length === 0 ? (
            <p className="py-4 text-sm text-[var(--dim)]">No data for this period.</p>
          ) : (
            <>
              <ResponsiveContainer width="100%" height={200}>
                <PieChart>
                  <Pie data={shopData} dataKey="amount" nameKey="category" innerRadius={45} outerRadius={75} paddingAngle={2}>
                    {shopData.map((entry, i) => (
                      <Cell key={entry.category} fill={COLORS[i % COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip formatter={(v: number) => inr(v)} />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                </PieChart>
              </ResponsiveContainer>
              <ul className="mt-2 space-y-1 text-sm">
                {(data.data?.byCategory ?? []).map((c) => (
                  <li key={c.category} className="flex justify-between">
                    <span>{c.category}</span>
                    <strong>{inr(c.amount)}</strong>
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>
      </div>
      {showForm ? (
        <Modal title={editing ? "Edit purchase" : "Add purchase"} onClose={() => setShowForm(false)}>
          <GroceryForm initial={editing} role={role} onClose={() => setShowForm(false)} />
        </Modal>
      ) : null}
    </div>
  );
}
