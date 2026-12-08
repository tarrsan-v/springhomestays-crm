import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
Bar,
BarChart,
CartesianGrid,
Cell,
Legend,
Pie,
PieChart,
ResponsiveContainer,
Tooltip,
XAxis,
YAxis,
} from "recharts";
import {
BedDouble,
CalendarClock,
IndianRupee,
PiggyBank,
ReceiptText,
TrendingUp,
Users,
Wallet,
Zap,
} from "lucide-react";
import { api, type ApiResponse } from "../api";
import {
EmptyState,
LoadingCards,
StatusPill,
daysUntil,
fmtDate,
inr,
monthLabel,
} from "../lib";

type DashboardData = ApiResponse<typeof api, "getDashboard">;

const CHART_COLORS = ["#065f46", "#d97706", "#0e7a5f", "#b45309", "#5f7268", "#92400e", "#047857"];

function StatCard({
  icon,
  label,
  value,
  sub,
  accent,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
  sub?: string;
  accent?: boolean;
}) {
  return (
    <div className="rise-in rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 shadow-sm">
      <div className="flex items-center gap-2">
        <span
          className={`flex h-8 w-8 items-center justify-center rounded-full ${accent ? "bg-[var(--gold-soft)] text-[var(--gold)]" : "bg-emerald-50 text-[var(--accent)]"}`}
        >
          {icon}
        </span>
        <span className="text-xs font-semibold uppercase tracking-wide text-[var(--dim)]">
          {label}
        </span>
      </div>
      <div className="mt-2 font-display text-2xl font-bold text-[var(--accent-deep)]">
        {value}
      </div>
      {sub ? <div className="mt-0.5 text-xs text-[var(--dim)]">{sub}</div> : null}
    </div>
  );
}

function ChartCard({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 shadow-sm">
      <h3 className="mb-3 font-display text-base font-semibold text-[var(--accent-deep)]">
        {title}
      </h3>
      {children}
    </section>
  );
}

const tooltipStyle = {
  borderRadius: 10,
  border: "1px solid #e3ddcb",
  fontSize: 12,
};

export function Dashboard({
  onNavigate,
}: {
  onNavigate: (view: string) => void;
}) {
  const [month, setMonth] = useState<string>("");
  const dash = useQuery({
    queryKey: ["dashboard", month],
    queryFn: () => api.getDashboard(month ? { month } : {}),
  });

  if (dash.isPending) {
    return (
      <div className="space-y-4">
        <LoadingCards count={8} />
        <div className="h-64 animate-pulse rounded-2xl bg-[var(--surface-alt)]" />
      </div>
    );
  }
  if (dash.error || !dash.data) {
    return (
      <EmptyState message="Could not load the dashboard. Please try again." />
    );
  }
  const d: DashboardData = dash.data;
  const collectedPct =
    d.rentExpected > 0 ? Math.round((d.rentCollected / d.rentExpected) * 100) : 0;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="font-display text-2xl font-bold text-[var(--accent-deep)]">
            Namaste, Owner
          </h2>
          <p className="text-sm text-[var(--dim)]">
            Here&apos;s what&apos;s happening at SpringHomestays
            {d.month ? ` in ${monthLabel(d.month)}` : ""}.
          </p>
        </div>
        <label className="flex items-center gap-2 text-sm">
          <span className="font-medium text-[var(--dim)]">Month</span>
          <select
            aria-label="Dashboard month"
            className="rounded-lg border border-[var(--border)] bg-white px-3 py-2"
            value={month || d.month || ""}
            onChange={(e) => setMonth(e.target.value)}
          >
            {d.availableMonths.map((m) => (
              <option key={m} value={m}>
                {monthLabel(m)}
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard icon={<Users size={16} />} label="Total Residents" value={String(d.totalResidents)} sub="Currently staying" />
        <StatCard icon={<TrendingUp size={16} />} label="Occupancy Rate" value={`${d.occupancyRate}%`} sub={`${d.occupiedBeds} of ${d.totalBeds} beds`} />
        <StatCard icon={<IndianRupee size={16} />} label="Rent Collected" value={inr(d.rentCollected)} sub={d.month ? monthLabel(d.month) : undefined} />
        <StatCard icon={<Zap size={16} />} label="Pending EB" value={inr(d.pendingEb)} accent sub="Electricity still to collect" />
        <StatCard icon={<BedDouble size={16} />} label="Available Beds" value={String(d.availableBeds)} sub={`${d.reservedBeds} reserved · ${d.maintenanceBeds} maintenance`} />
        <StatCard icon={<ReceiptText size={16} />} label="Pending Rent" value={inr(d.pendingRent)} accent sub={`of ${inr(d.rentExpected)} expected`} />
        <StatCard icon={<Wallet size={16} />} label="Total Expenses" value={inr(d.totalExpenses)} sub={d.month ? monthLabel(d.month) : undefined} />
        <StatCard icon={<PiggyBank size={16} />} label="Monthly Profit" value={inr(d.monthlyProfit)} sub="Collected rent − expenses" />
        <StatCard icon={<CalendarClock size={16} />} label="Upcoming Vacating" value={String(d.upcomingVacatingCount)} sub="Residents leaving soon" />
        <StatCard icon={<IndianRupee size={16} />} label="Refunds This Month" value={inr(d.refundsThisMonthAmount)} sub={`${d.refundsThisMonthCount} records`} />
        <StatCard icon={<ReceiptText size={16} />} label="Pending Refunds" value={inr(d.pendingRefundsAmount)} accent sub={`${d.pendingRefundsCount} refunds open`} />
        <StatCard icon={<Wallet size={16} />} label="Refunds Completed" value={String(d.refundsCompletedThisMonth)} sub="Completed this month" />
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <ChartCard title="Financial Overview — Revenue vs Expenses">
            {d.financeSeries.length === 0 ? (
              <EmptyState message="No financial data yet. Import the workbook or add rent and expense records." />
            ) : (
              <ResponsiveContainer width="100%" height={260}>
                <BarChart data={d.financeSeries.map((f) => ({ ...f, label: monthLabel(f.month) }))}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e3ddcb" />
                  <XAxis dataKey="label" tick={{ fontSize: 12 }} />
                  <YAxis tick={{ fontSize: 12 }} tickFormatter={(v: number) => `₹${(v / 1000).toFixed(0)}k`} />
                  <Tooltip contentStyle={tooltipStyle} formatter={(v: number) => inr(v)} />
                  <Legend />
                  <Bar dataKey="revenue" name="Revenue" fill="#065f46" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="expenses" name="Expenses" fill="#d97706" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </ChartCard>
        </div>

        <section className="rounded-2xl border border-[var(--gold)]/40 bg-[var(--surface)] p-4 shadow-sm">
          <div className="mb-2 flex items-center justify-between">
            <h3 className="font-display text-base font-semibold text-[var(--accent-deep)]">
              Upcoming Vacating Residents
            </h3>
            <button
              type="button"
              className="text-sm font-semibold text-[var(--gold)] hover:underline"
              onClick={() => onNavigate("vacating")}
            >
              View all →
            </button>
          </div>
          {d.upcomingVacating.length === 0 ? (
            <p className="py-4 text-sm text-[var(--dim)]">
              No vacating notices recorded. Add one from the Vacating section
              when a resident gives notice.
            </p>
          ) : (
            <ul className="divide-y divide-[var(--border)]">
              {d.upcomingVacating.slice(0, 5).map((v) => {
                const days = daysUntil(v.expectedVacatingDate);
                return (
                  <li key={v.id} className="py-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold">{v.residentName}</span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-xs font-semibold ${days <= 0 ? "bg-red-100 text-red-700" : days <= 7 ? "bg-amber-100 text-amber-800" : "bg-emerald-50 text-emerald-800"}`}
                      >
                        {days < 0 ? `${-days}d overdue` : days === 0 ? "Today" : `${days} days left`}
                      </span>
                    </div>
                    <div className="text-xs text-[var(--dim)]">
                      {v.roomLabel ?? ""} · {v.phone ?? ""} · Vacating{" "}
                      {fmtDate(v.expectedVacatingDate)} · Expected refund{" "}
                      {inr(v.expectedRefund)}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <ChartCard title="Rent Collection">
          <div className="mb-1 flex justify-between text-sm">
            <span className="text-[var(--dim)]">Collected</span>
            <span className="font-semibold">{collectedPct}%</span>
          </div>
          <div
            className="h-3 overflow-hidden rounded-full bg-[var(--surface-alt)]"
            role="progressbar"
            aria-valuenow={collectedPct}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label="Rent collection progress"
          >
            <div
              className="h-full rounded-full bg-[var(--accent)] transition-all"
              style={{ width: `${collectedPct}%` }}
            />
          </div>
          <div className="mt-3 space-y-1 text-sm">
            <div className="flex justify-between"><span>Expected</span><strong>{inr(d.rentExpected)}</strong></div>
            <div className="flex justify-between"><span>Collected</span><strong className="text-[var(--accent)]">{inr(d.rentCollected)}</strong></div>
            <div className="flex justify-between"><span>Pending</span><strong className="text-[var(--gold)]">{inr(d.pendingRent)}</strong></div>
          </div>
          <div className="mt-4 border-t border-[var(--border)] pt-3">
            <h4 className="mb-1 text-sm font-semibold">Room Occupancy</h4>
            <div className="space-y-1 text-sm">
              <div className="flex justify-between"><span>Occupied beds</span><strong>{d.occupiedBeds}</strong></div>
              <div className="flex justify-between"><span>Available beds</span><strong>{d.availableBeds}</strong></div>
              <div className="flex justify-between"><span>Reserved beds</span><strong>{d.reservedBeds}</strong></div>
              <div className="flex justify-between"><span>Maintenance beds</span><strong>{d.maintenanceBeds}</strong></div>
            </div>
          </div>
        </ChartCard>

        <ChartCard title="Expense Breakdown">
          {d.expenseBreakdown.length === 0 ? (
            <EmptyState message="No expenses recorded for this month." />
          ) : (
            <ResponsiveContainer width="100%" height={240}>
              <PieChart>
                <Pie
                  data={d.expenseBreakdown}
                  dataKey="amount"
                  nameKey="category"
                  innerRadius={55}
                  outerRadius={85}
                  paddingAngle={2}
                >
                  {d.expenseBreakdown.map((entry, i) => (
                    <Cell key={entry.category} fill={CHART_COLORS[i % CHART_COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip contentStyle={tooltipStyle} formatter={(v: number) => inr(v)} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
              </PieChart>
            </ResponsiveContainer>
          )}
        </ChartCard>

        <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 shadow-sm">
          <div className="mb-2 flex items-center justify-between">
            <h3 className="font-display text-base font-semibold text-[var(--accent-deep)]">
              Recent Activity
            </h3>
            <button
              type="button"
              className="text-sm font-semibold text-[var(--gold)] hover:underline"
              onClick={() => onNavigate("reports")}
            >
              View all →
            </button>
          </div>
          {d.recentActivity.length === 0 ? (
            <p className="py-4 text-sm text-[var(--dim)]">
              Activity will appear here as you and your family use the CRM.
            </p>
          ) : (
            <ul className="divide-y divide-[var(--border)]">
              {d.recentActivity.slice(0, 7).map((a) => (
                <li key={a.id} className="py-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-medium">
                      {a.entityLabel ?? a.entityType}
                    </span>
                    <StatusPill status={a.action} />
                  </div>
                  <div className="text-xs text-[var(--dim)]">
                    {a.detail ?? ""} · {a.actorRole} ·{" "}
                    {new Date(a.createdAt).toLocaleString("en-IN", {
                      day: "numeric",
                      month: "short",
                      hour: "numeric",
                      minute: "2-digit",
                    })}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
