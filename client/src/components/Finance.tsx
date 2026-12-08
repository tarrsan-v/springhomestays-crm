import { useQuery } from "@tanstack/react-query";
import {
Bar,
BarChart,
CartesianGrid,
Legend,
ResponsiveContainer,
Tooltip,
XAxis,
YAxis,
} from "recharts";
import { api } from "../api";
import { EmptyState, LoadingCards, inr, monthLabel } from "../lib";

const tooltipStyle = { borderRadius: 10, border: "1px solid #e3ddcb", fontSize: 12 };

export function Finance() {
  const fin = useQuery({ queryKey: ["finance"], queryFn: () => api.getFinance({}) });
  if (fin.isPending) return <LoadingCards count={4} />;
  if (!fin.data) return <EmptyState message="Could not load financial data." />;
  const d = fin.data;

  return (
    <div className="space-y-5">
      <h2 className="font-display text-2xl font-bold text-[var(--accent-deep)]">Financial Overview</h2>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 shadow-sm">
          <div className="text-xs font-semibold uppercase tracking-wide text-[var(--dim)]">Total income (collected)</div>
          <div className="mt-1 font-display text-2xl font-bold text-[var(--accent)]">{inr(d.totals.income)}</div>
          <div className="text-xs text-[var(--dim)]">Actual received rent only</div>
        </div>
        <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 shadow-sm">
          <div className="text-xs font-semibold uppercase tracking-wide text-[var(--dim)]">Total expenses</div>
          <div className="mt-1 font-display text-2xl font-bold text-[var(--gold)]">{inr(d.totals.expenses)}</div>
          <div className="text-xs text-[var(--dim)]">Recorded business expenses</div>
        </div>
        <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 shadow-sm">
          <div className="text-xs font-semibold uppercase tracking-wide text-[var(--dim)]">Net operating profit</div>
          <div className="mt-1 font-display text-2xl font-bold text-[var(--accent-deep)]">{inr(d.totals.profit)}</div>
          <div className="text-xs text-[var(--dim)]">Income − expenses</div>
        </div>
        <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 shadow-sm">
          <div className="text-xs font-semibold uppercase tracking-wide text-[var(--dim)]">Deposits held (not income)</div>
          <div className="mt-1 font-display text-2xl font-bold">{inr(d.refundSummary.depositsHeld)}</div>
          <div className="text-xs text-[var(--dim)]">Refundable security deposits of current residents</div>
        </div>
      </div>

      <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 shadow-sm">
        <h3 className="mb-3 font-display text-base font-semibold text-[var(--accent-deep)]">Income vs Expenses by month</h3>
        {d.monthly.length === 0 ? (
          <EmptyState message="No financial data yet." />
        ) : (
          <ResponsiveContainer width="100%" height={280}>
            <BarChart data={d.monthly.map((m) => ({ ...m, label: monthLabel(m.month) }))}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e3ddcb" />
              <XAxis dataKey="label" tick={{ fontSize: 12 }} />
              <YAxis tick={{ fontSize: 12 }} tickFormatter={(v: number) => `₹${(v / 1000).toFixed(0)}k`} />
              <Tooltip contentStyle={tooltipStyle} formatter={(v: number) => inr(v)} />
              <Legend />
              <Bar dataKey="income" name="Income" fill="#065f46" radius={[4, 4, 0, 0]} />
              <Bar dataKey="expenses" name="Expenses" fill="#d97706" radius={[4, 4, 0, 0]} />
              <Bar dataKey="profit" name="Profit" fill="#5f7268" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        )}
      </section>

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 shadow-sm">
          <h3 className="mb-2 font-display text-base font-semibold text-[var(--accent-deep)]">Monthly profit &amp; loss</h3>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[420px] text-left text-sm">
              <thead>
                <tr className="border-b border-[var(--border)] text-xs uppercase text-[var(--dim)]">
                  <th className="py-2 pr-2">Month</th>
                  <th className="py-2 pr-2">Income</th>
                  <th className="py-2 pr-2">Expenses</th>
                  <th className="py-2 pr-2">Profit</th>
                  <th className="py-2">Pending rent</th>
                </tr>
              </thead>
              <tbody>
                {d.monthly.map((m) => (
                  <tr key={m.month} className="border-b border-[var(--border)]/60">
                    <td className="py-2 pr-2 font-medium">{monthLabel(m.month)}</td>
                    <td className="py-2 pr-2">{inr(m.income)}</td>
                    <td className="py-2 pr-2">{inr(m.expenses)}</td>
                    <td className={`py-2 pr-2 font-semibold ${m.profit < 0 ? "text-red-600" : "text-[var(--accent)]"}`}>{inr(m.profit)}</td>
                    <td className="py-2">{inr(m.pendingRent)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <div className="space-y-4">
          <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 shadow-sm">
            <h3 className="mb-2 font-display text-base font-semibold text-[var(--accent-deep)]">Yearly performance</h3>
            {d.yearly.length === 0 ? (
              <p className="text-sm text-[var(--dim)]">No yearly data yet.</p>
            ) : (
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-[var(--border)] text-xs uppercase text-[var(--dim)]">
                    <th className="py-2 pr-2">Year</th>
                    <th className="py-2 pr-2">Revenue</th>
                    <th className="py-2 pr-2">Expenses</th>
                    <th className="py-2">Profit</th>
                  </tr>
                </thead>
                <tbody>
                  {d.yearly.map((y) => (
                    <tr key={y.year} className="border-b border-[var(--border)]/60">
                      <td className="py-2 pr-2 font-medium">{y.year}</td>
                      <td className="py-2 pr-2">{inr(y.income)}</td>
                      <td className="py-2 pr-2">{inr(y.expenses)}</td>
                      <td className="py-2 font-semibold">{inr(y.profit)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>

          <section className="rounded-2xl border border-[var(--gold)]/40 bg-[var(--surface)] p-4 shadow-sm">
            <h3 className="mb-2 font-display text-base font-semibold text-[var(--accent-deep)]">Refund summary (kept separate)</h3>
            <div className="space-y-1 text-sm">
              <div className="flex justify-between"><span>Refund records</span><strong>{d.refundSummary.totalRecords}</strong></div>
              <div className="flex justify-between"><span>Pending refunds</span><strong>{d.refundSummary.pendingCount} · {inr(d.refundSummary.pendingAmount)}</strong></div>
              <div className="flex justify-between"><span>Amount refunded so far</span><strong>{inr(d.refundSummary.refundedAmount)}</strong></div>
            </div>
            <p className="mt-2 text-xs text-[var(--dim)]">
              Refunds are returns of residents&apos; security deposits. They are not counted as income or
              operating expenses anywhere in this CRM.
            </p>
          </section>
        </div>
      </div>
    </div>
  );
}
