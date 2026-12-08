import { useState, type ReactNode } from "react";
import { useMutation } from "@tanstack/react-query";
import { X } from "lucide-react";
import { api } from "./api";

export type Role = "Owner" | "Family Admin" | "Family Viewer";

export const inr = (n: number): string =>
  "₹" + Math.round(n).toLocaleString("en-IN");

export const MONTH_NAMES = [
  "Jan", "Feb", "Mar", "Apr", "May", "Jun",
  "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
];

export function monthLabel(month: string | null): string {
  if (!month) return "—";
  const [y, m] = month.split("-");
  const idx = parseInt(m ?? "1", 10) - 1;
  return `${MONTH_NAMES[idx] ?? ""} ${y ?? ""}`;
}

export function fmtDate(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(`${iso.slice(0, 10)}T00:00:00`);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

export function daysUntil(iso: string): number {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const target = new Date(`${iso.slice(0, 10)}T00:00:00`);
  return Math.round((target.getTime() - today.getTime()) / 86_400_000);
}

export function currentMonth(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

export function todayIso(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export const inputCls =
  "w-full rounded-lg border border-[var(--border)] bg-white px-3 py-2 text-sm text-[var(--text)] outline-none focus:border-[var(--accent)] focus:ring-2 focus:ring-[#065f46]/15";
export const labelCls =
  "block text-xs font-semibold uppercase tracking-wide text-[var(--dim)] mb-1";

export function Field({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <label className="block">
      <span className={labelCls}>{label}</span>
      {children}
    </label>
  );
}

export function Modal({
  title,
  onClose,
  children,
  wide,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  wide?: boolean;
}) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/45 p-0 sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={onClose}
    >
      <div
        className={`rise-in max-h-[92vh] w-full overflow-y-auto rounded-t-2xl bg-[var(--surface)] shadow-2xl sm:rounded-2xl ${wide ? "sm:max-w-3xl" : "sm:max-w-lg"}`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sticky top-0 flex items-center justify-between border-b border-[var(--border)] bg-[var(--surface)] px-5 py-3.5">
          <h3 className="font-display text-lg font-semibold text-[var(--accent-deep)]">
            {title}
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close dialog"
            className="rounded-full p-1.5 text-[var(--dim)] hover:bg-[var(--surface-alt)]"
          >
            <X size={18} />
          </button>
        </div>
        <div className="px-5 py-4">{children}</div>
      </div>
    </div>
  );
}

export function StatusPill({ status }: { status: string }) {
  const s = status.toLowerCase();
  let cls = "bg-stone-100 text-stone-700";
  if (s === "paid" || s === "refunded" || s === "active" || s === "available")
    cls = "bg-emerald-100 text-emerald-800";
  else if (s.includes("partial") || s.includes("pending") || s.includes("notice") || s.includes("upcoming") || s.includes("verification"))
    cls = "bg-amber-100 text-amber-800";
  else if (s === "overdue" || s === "on hold" || s === "maintenance")
    cls = "bg-red-100 text-red-700";
  else if (s === "approved") cls = "bg-teal-100 text-teal-800";
  else if (s === "vacated" || s === "cancelled" || s.includes("cancelled"))
    cls = "bg-stone-200 text-stone-500";
  else if (s === "full") cls = "bg-emerald-700 text-white";
  return (
    <span
      className={`inline-block whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-semibold ${cls}`}
    >
      {status}
    </span>
  );
}

export function ConfirmButton({
  label,
  confirmLabel,
  onConfirm,
  className,
}: {
  label: string;
  confirmLabel: string;
  onConfirm: () => void;
  className?: string;
}) {
  const [armed, setArmed] = useState(false);
  if (!armed) {
    return (
      <button
        type="button"
        className={className ?? "text-sm font-medium text-red-600 hover:underline"}
        onClick={() => setArmed(true)}
      >
        {label}
      </button>
    );
  }
  return (
    <span className="inline-flex items-center gap-2">
      <button
        type="button"
        className="rounded-lg bg-red-600 px-3 py-1.5 text-sm font-semibold text-white"
        onClick={onConfirm}
      >
        {confirmLabel}
      </button>
      <button
        type="button"
        className="text-sm text-[var(--dim)] hover:underline"
        onClick={() => setArmed(false)}
      >
        Cancel
      </button>
    </span>
  );
}

export function EmptyState({ message }: { message: string }) {
  return (
    <div className="rounded-xl border border-dashed border-[var(--border)] bg-[var(--surface)] px-4 py-10 text-center text-sm text-[var(--dim)]">
      {message}
    </div>
  );
}

export function LoadingCards({ count = 4 }: { count?: number }) {
  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4" aria-label="Loading">
      {Array.from({ length: count }).map((_, i) => (
        <div
          key={i}
          className="h-24 animate-pulse rounded-2xl bg-[var(--surface-alt)]"
        />
      ))}
    </div>
  );
}

export function useCsvExport() {
  return useMutation({
    mutationFn: async (args: {
      dataset:
        | "residents" | "rooms" | "rent" | "refunds" | "vacating"
        | "eb" | "expenses" | "groceries" | "finance";
      month?: string;
    }) => api.exportCsv(args),
    onSuccess: (data) => {
      const blob = new Blob([data.csv], { type: "text/csv;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = data.filename;
      a.click();
      URL.revokeObjectURL(url);
    },
    onError: (e) => {
      // Surface via a simple inline alert region is handled by callers'
      // mutation state; keep a console trace for debugging.
      console.error("Export failed", e);
    },
  });
}

export function downloadTextFile(filename: string, text: string) {
  const blob = new Blob([text], { type: "text/plain;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
