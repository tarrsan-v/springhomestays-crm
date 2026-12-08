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
daysUntil,
fmtDate,
inr,
inputCls,
todayIso,
type Role,
} from "../lib";
import { actionFields } from "@hatch/space-sdk/fields";
import type { Actions } from "../../../server/src/actions";

const FIELDS = actionFields<typeof Actions>();
type Notice = ApiResponse<typeof api, "listVacating">["notices"][number];

const VACATING_STATUSES = [
  "Notice Received",
  "Upcoming Vacating",
  "Vacating This Week",
  "Vacating Today",
  "Vacated",
  "Cancelled Notice",
];

type RangeKey = "all" | "today" | "week" | "month" | "nextMonth" | "custom";

function inRange(dateIso: string, range: RangeKey, from: string, to: string): boolean {
  const days = daysUntil(dateIso);
  const now = new Date();
  switch (range) {
    case "all":
      return true;
    case "today":
      return days === 0;
    case "week":
      return days >= 0 && days <= 7;
    case "month": {
      const d = new Date(`${dateIso}T00:00:00`);
      return d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth();
    }
    case "nextMonth": {
      const d = new Date(`${dateIso}T00:00:00`);
      const next = new Date(now.getFullYear(), now.getMonth() + 1, 1);
      return d.getFullYear() === next.getFullYear() && d.getMonth() === next.getMonth();
    }
    case "custom":
      return (!from || dateIso >= from) && (!to || dateIso <= to);
  }
}

function NoticeForm({
  initial,
  residents,
  role,
  onClose,
}: {
  initial: Notice | null;
  residents: { id: number; fullName: string }[];
  role: Role;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const [form, setForm] = useState({
    residentId: initial?.residentId ? String(initial.residentId) : "",
    noticeDate: initial?.noticeDate ?? todayIso(),
    expectedVacatingDate: initial?.expectedVacatingDate ?? "",
    reason: initial?.reason ?? "",
    expectedRefund: initial?.expectedRefund ?? 0,
    status: initial?.status ?? "Notice Received",
    remarks: initial?.remarks ?? "",
  });
  const [error, setError] = useState("");
  const save = useMutation({
    mutationFn: async () =>
      api.saveVacatingNotice({
        ...(initial ? { id: initial.id } : {}),
        residentId: Number(form.residentId),
        noticeDate: (form.noticeDate || undefined) as never,
        expectedVacatingDate: form.expectedVacatingDate,
        reason: form.reason || undefined,
        expectedRefund: form.expectedRefund,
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
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (!form.residentId) {
          setError("Please choose a resident.");
          return;
        }
        if (!form.expectedVacatingDate) {
          setError("Please set the expected vacating date.");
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
        <Field label="Status">
          <select aria-label="Vacating status" className={inputCls} value={form.status} onChange={(e) => setForm((f) => ({ ...f, status: e.target.value }))}>
            {VACATING_STATUSES.map((s) => (
              <option key={s} value={s}>{s}</option>
            ))}
          </select>
        </Field>
        <Field label="Notice received date">
          <input {...FIELDS.saveVacatingNotice.noticeDate} className={inputCls} type="date" value={form.noticeDate} onChange={(e) => setForm((f) => ({ ...f, noticeDate: e.target.value }))} />
        </Field>
        <Field label="Expected vacating date *">
          <input {...FIELDS.saveVacatingNotice.expectedVacatingDate} className={inputCls} type="date" value={form.expectedVacatingDate} onChange={(e) => setForm((f) => ({ ...f, expectedVacatingDate: e.target.value }))} />
        </Field>
        <Field label="Expected refund (₹)">
          <input {...FIELDS.saveVacatingNotice.expectedRefund} className={inputCls} type="number" value={form.expectedRefund} onChange={(e) => setForm((f) => ({ ...f, expectedRefund: Number(e.target.value) || 0 }))} />
        </Field>
        <Field label="Vacating reason">
          <input {...FIELDS.saveVacatingNotice.reason} className={inputCls} value={form.reason} onChange={(e) => setForm((f) => ({ ...f, reason: e.target.value }))} />
        </Field>
      </div>
      <Field label="Remarks">
        <textarea {...FIELDS.saveVacatingNotice.remarks} className={inputCls} rows={2} value={form.remarks} onChange={(e) => setForm((f) => ({ ...f, remarks: e.target.value }))} />
      </Field>
      {error ? <p className="text-sm text-red-600">{error}</p> : null}
      <div className="flex justify-end gap-2">
        <button type="button" className="rounded-lg px-4 py-2 text-sm font-medium text-[var(--dim)]" onClick={onClose}>Cancel</button>
        <button type="submit" disabled={save.isPending} className="rounded-lg bg-[var(--accent)] px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">
          {save.isPending ? "Saving…" : "Save notice"}
        </button>
      </div>
    </form>
  );
}

export function Vacating({ role }: { role: Role }) {
  const canEdit = role !== "Family Viewer";
  const queryClient = useQueryClient();
  const [range, setRange] = useState<RangeKey>("all");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [showClosed, setShowClosed] = useState(false);
  const [editing, setEditing] = useState<Notice | null>(null);
  const [showForm, setShowForm] = useState(false);

  const notices = useQuery({
    queryKey: ["vacating", showClosed],
    queryFn: () => api.listVacating({ includeClosed: showClosed }),
  });
  const residents = useQuery({
    queryKey: ["residents", "", "", ""],
    queryFn: () => api.listResidents({}),
  });
  const markVacated = useMutation({
    mutationFn: async (noticeId: number) => api.markVacated({ noticeId, actorRole: role }),
    onSuccess: () => queryClient.invalidateQueries(),
  });
  const del = useMutation({
    mutationFn: async (id: number) => api.deleteVacatingNotice({ id, actorRole: role }),
    onSuccess: () => queryClient.invalidateQueries(),
  });

  const list = (notices.data?.notices ?? []).filter((n) =>
    inRange(n.expectedVacatingDate, range, from, to),
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-display text-2xl font-bold text-[var(--accent-deep)]">Upcoming Vacating</h2>
        {canEdit ? (
          <button type="button" className="flex items-center gap-1.5 rounded-lg bg-[var(--accent)] px-4 py-2 text-sm font-semibold text-white" onClick={() => { setEditing(null); setShowForm(true); }}>
            <Plus size={16} /> Add vacating notice
          </button>
        ) : null}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div className="flex flex-wrap rounded-lg border border-[var(--border)] bg-white p-1" role="tablist" aria-label="Vacating date filters">
          {(
            [
              ["all", "All"],
              ["today", "Today"],
              ["week", "This week"],
              ["month", "This month"],
              ["nextMonth", "Next month"],
              ["custom", "Custom"],
            ] as [RangeKey, string][]
          ).map(([key, label]) => (
            <button
              key={key}
              role="tab"
              aria-selected={range === key}
              type="button"
              className={`rounded-md px-3 py-1.5 text-sm font-semibold ${range === key ? "bg-[var(--accent)] text-white" : "text-[var(--dim)]"}`}
              onClick={() => setRange(key)}
            >
              {label}
            </button>
          ))}
        </div>
        {range === "custom" ? (
          <>
            <input aria-label="From date" type="date" className="rounded-lg border border-[var(--border)] bg-white px-3 py-2 text-sm" value={from} onChange={(e) => setFrom(e.target.value)} />
            <input aria-label="To date" type="date" className="rounded-lg border border-[var(--border)] bg-white px-3 py-2 text-sm" value={to} onChange={(e) => setTo(e.target.value)} />
          </>
        ) : null}
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" className="h-4 w-4 accent-[#065f46]" checked={showClosed} onChange={(e) => setShowClosed(e.target.checked)} />
          Show vacated / cancelled
        </label>
      </div>

      {notices.isPending ? (
        <p className="py-8 text-center text-sm text-[var(--dim)]">Loading vacating notices…</p>
      ) : list.length === 0 ? (
        <EmptyState message="No vacating notices in this range. When a resident informs you they are leaving, record the notice here — it will also appear on the dashboard." />
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {list.map((n) => {
            const days = daysUntil(n.expectedVacatingDate);
            const urgent = days <= 7 && n.status !== "Vacated" && n.status !== "Cancelled Notice";
            return (
              <article key={n.id} className={`rounded-2xl border bg-[var(--surface)] p-4 shadow-sm ${urgent ? "border-[var(--gold)]" : "border-[var(--border)]"}`}>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="font-display text-lg font-bold text-[var(--accent-deep)]">{n.residentName}</h3>
                    <p className="text-xs text-[var(--dim)]">
                      {n.roomLabel ?? ""} {n.bedNumber ? `· Bed ${n.bedNumber}` : ""} · {n.phone ?? ""}
                    </p>
                  </div>
                  <StatusPill status={n.status} />
                </div>
                <div className="mt-3 grid grid-cols-2 gap-2 text-sm">
                  <div>
                    <div className="text-xs font-semibold uppercase tracking-wide text-[var(--dim)]">Vacating date</div>
                    <div className="font-semibold">{fmtDate(n.expectedVacatingDate)}</div>
                  </div>
                  <div>
                    <div className="text-xs font-semibold uppercase tracking-wide text-[var(--dim)]">Days remaining</div>
                    <div className={`font-semibold ${days < 0 ? "text-red-600" : days <= 7 ? "text-[var(--gold)]" : ""}`}>
                      {n.status === "Vacated" ? "Vacated" : days < 0 ? `${-days} days overdue` : days === 0 ? "Today" : `${days} days`}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs font-semibold uppercase tracking-wide text-[var(--dim)]">Joined</div>
                    <div>{fmtDate(n.joiningDate)}</div>
                  </div>
                  <div>
                    <div className="text-xs font-semibold uppercase tracking-wide text-[var(--dim)]">Expected refund</div>
                    <div className="font-semibold">{inr(n.expectedRefund)}</div>
                  </div>
                  <div>
                    <div className="text-xs font-semibold uppercase tracking-wide text-[var(--dim)]">Monthly rent</div>
                    <div>{inr(n.monthlyRent)}</div>
                  </div>
                  <div>
                    <div className="text-xs font-semibold uppercase tracking-wide text-[var(--dim)]">Security deposit</div>
                    <div>{inr(n.securityDeposit)}</div>
                  </div>
                </div>
                {n.reason ? <p className="mt-2 text-sm"><span className="font-semibold">Reason:</span> {n.reason}</p> : null}
                {n.remarks ? <p className="mt-1 text-sm italic text-[var(--dim)]">{n.remarks}</p> : null}
                {canEdit && n.status !== "Vacated" ? (
                  <div className="mt-3 flex flex-wrap items-center gap-4 border-t border-[var(--border)] pt-3">
                    <button type="button" className="flex items-center gap-1 text-sm font-medium text-[var(--accent)]" onClick={() => { setEditing(n); setShowForm(true); }}>
                      <Pencil size={14} /> Edit
                    </button>
                    <ConfirmButton
                      label="Mark as vacated"
                      confirmLabel="Confirm vacated"
                      onConfirm={() => markVacated.mutate(n.id)}
                      className="text-sm font-semibold text-[var(--gold)] hover:underline"
                    />
                    <ConfirmButton label="Delete notice" confirmLabel="Confirm delete" onConfirm={() => del.mutate(n.id)} />
                  </div>
                ) : null}
              </article>
            );
          })}
        </div>
      )}
      <p className="text-xs text-[var(--dim)]">
        Marking a resident as vacated releases their bed, keeps their full history, and starts their refund in Refund Management.
      </p>
      {showForm ? (
        <Modal title={editing ? "Edit vacating notice" : "Add vacating notice"} onClose={() => setShowForm(false)}>
          <NoticeForm initial={editing} residents={residents.data?.residents ?? []} role={role} onClose={() => setShowForm(false)} />
        </Modal>
      ) : null}
    </div>
  );
}
