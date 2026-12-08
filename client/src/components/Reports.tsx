import { useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, Download, FileSpreadsheet, RefreshCw, Upload } from "lucide-react";
import { fileToBase64 } from "@hatch/space-sdk/client";
import { api, type ApiResponse } from "../api";
import {
  EmptyState,
  StatusPill,
  downloadTextFile,
  inr,
  monthLabel,
  useCsvExport,
  type Role,
} from "../lib";

const DATASETS: { key: string; label: string }[] = [
  { key: "residents", label: "Resident report" },
  { key: "rooms", label: "Room & vacancy report" },
  { key: "rent", label: "Rent collection report" },
  { key: "refunds", label: "Refund report" },
  { key: "vacating", label: "Vacating report" },
  { key: "eb", label: "EB report" },
  { key: "expenses", label: "Expense report" },
  { key: "groceries", label: "Grocery report" },
  { key: "finance", label: "Financial report (P&L)" },
];

type ImportSummary = ApiResponse<typeof api, "importWorkbook">["summary"];

function summaryMessage(summary: ImportSummary): string {
  return `Import complete: ${summary.rentRecords} rent records, ${summary.residents} new residents, ${summary.expenses} expenses, ${summary.groceries} grocery lines, ${summary.refunds} refunds across ${summary.months.length} months.`;
}

export function Reports({ role }: { role: Role }) {
  const queryClient = useQueryClient();
  const exportCsv = useCsvExport();
  const [month, setMonth] = useState("");
  const [importMessage, setImportMessage] = useState("");
  const [upload, setUpload] = useState<{ fileName: string; fileBase64: string } | null>(null);
  const [uploadError, setUploadError] = useState("");
  const fileInputRef = useRef<HTMLInputElement>(null);
  const importStatus = useQuery({
    queryKey: ["import-status"],
    queryFn: () => api.getImportStatus({}),
  });
  const activity = useQuery({
    queryKey: ["activity"],
    queryFn: () => api.listActivity({ limit: 80 }),
  });
  const dash = useQuery({ queryKey: ["dashboard", ""], queryFn: () => api.getDashboard({}) });
  const reimport = useMutation({
    mutationFn: async () => api.importWorkbook({ actorRole: role }),
    onSuccess: (data) => {
      queryClient.invalidateQueries();
      setImportMessage(summaryMessage(data.summary));
    },
    onError: (e) => setImportMessage(`Import failed: ${e.message}`),
  });
  const preview = useMutation({
    mutationFn: async (args: { fileName: string; fileBase64: string }) =>
      api.previewWorkbookUpload({ ...args, actorRole: role }),
    onError: (e) => setUploadError(e.message),
  });
  const importUpload = useMutation({
    mutationFn: async () => {
      if (!upload) throw new Error("Choose a workbook file first.");
      return api.importUploadedWorkbook({ ...upload, actorRole: role });
    },
    onSuccess: (data) => {
      queryClient.invalidateQueries();
      setImportMessage(summaryMessage(data.summary));
      setUpload(null);
      preview.reset();
    },
    onError: (e) => setUploadError(e.message),
  });

  const onFileChosen = async (file: File | undefined) => {
    if (fileInputRef.current) fileInputRef.current.value = "";
    setUploadError("");
    setImportMessage("");
    preview.reset();
    setUpload(null);
    if (!file) return;
    if (!/\.xlsx$/i.test(file.name)) {
      setUploadError("That file is not an .xlsx workbook. Please choose the Excel file (its name should end in .xlsx).");
      return;
    }
    if (file.size > 5_000_000) {
      setUploadError("That file is larger than 5 MB, which is bigger than a monthly workbook should be. Please check you chose the right file.");
      return;
    }
    try {
      const { dataBase64 } = await fileToBase64(file);
      const payload = { fileName: file.name, fileBase64: dataBase64 };
      setUpload(payload);
      preview.mutate(payload);
    } catch {
      setUploadError("The file could not be read. Please try choosing it again.");
    }
  };

  const cancelUpload = () => {
    setUpload(null);
    setUploadError("");
    preview.reset();
  };

  const pv = preview.data;
  const pvMonths = pv ? pv.sheets.map((s) => s.month) : [];
  const dupMonths = pvMonths.filter((m, i) => pvMonths.indexOf(m) !== i);
  const removedMonths = pv ? pv.currentMonths.filter((m) => !pvMonths.includes(m)) : [];
  const newMonths = pv ? pvMonths.filter((m) => !pv.currentMonths.includes(m)) : [];
  const canImport =
    !!pv && !!upload && pv.sheets.length > 0 && dupMonths.length === 0 && !importUpload.isPending;

  const backup = async () => {
    const parts: string[] = [];
    for (const ds of DATASETS) {
      const res = await api.exportCsv({
        dataset: ds.key as never,
      });
      parts.push(`===== ${ds.label} (${res.filename}) =====\n${res.csv}`);
    }
    downloadTextFile(
      `springhomestays-backup-${new Date().toISOString().slice(0, 10)}.csv`,
      parts.join("\n\n"),
    );
  };

  return (
    <div className="space-y-5">
      <h2 className="font-display text-2xl font-bold text-[var(--accent-deep)]">Reports &amp; Data</h2>

      <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 shadow-sm">
        <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-display text-base font-semibold text-[var(--accent-deep)]">
            Downloadable reports (CSV)
          </h3>
          <select
            aria-label="Report month filter"
            className="rounded-lg border border-[var(--border)] bg-white px-3 py-2 text-sm"
            value={month}
            onChange={(e) => setMonth(e.target.value)}
          >
            <option value="">All months</option>
            {(dash.data?.availableMonths ?? []).map((m) => (
              <option key={m} value={m}>{monthLabel(m)}</option>
            ))}
          </select>
        </div>
        <p className="mb-3 text-sm text-[var(--dim)]">
          CSV files open directly in Excel. For a printable or PDF version, open a report view and use
          your browser&apos;s print option.
        </p>
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {DATASETS.map((ds) => (
            <button
              key={ds.key}
              type="button"
              className="flex items-center justify-between rounded-xl border border-[var(--border)] px-4 py-3 text-left text-sm font-semibold hover:bg-[var(--surface-alt)]/60"
              onClick={() =>
                exportCsv.mutate({
                  dataset: ds.key as never,
                  ...(month ? { month } : {}),
                })
              }
            >
              {ds.label}
              <Download size={16} className="text-[var(--gold)]" />
            </button>
          ))}
        </div>
        <div className="mt-4 border-t border-[var(--border)] pt-3">
          <button
            type="button"
            className="flex items-center gap-2 rounded-lg bg-[var(--accent)] px-4 py-2 text-sm font-semibold text-white"
            onClick={backup}
          >
            <Download size={16} /> Download full backup (all data, one file)
          </button>
          <p className="mt-1 text-xs text-[var(--dim)]">
            Keep a copy of this backup outside the app. Restoring means re-importing the workbook and
            re-entering manual changes, so regular backups matter.
          </p>
        </div>
      </section>

      <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 shadow-sm">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <h3 className="flex items-center gap-2 font-display text-base font-semibold text-[var(--accent-deep)]">
            <FileSpreadsheet size={18} className="text-[var(--accent)]" />
            Excel workbook import
          </h3>
          {role === "Owner" ? (
            <div className="flex flex-wrap items-center gap-2">
              <label className="flex cursor-pointer items-center gap-1.5 rounded-lg bg-[var(--accent)] px-3 py-2 text-sm font-semibold text-white hover:bg-[var(--accent-deep)]">
                <Upload size={15} /> Upload Excel workbook
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                  className="hidden"
                  aria-label="Choose an Excel workbook file to upload"
                  onChange={(e) => void onFileChosen(e.target.files?.[0])}
                />
              </label>
              <button
                type="button"
                className="flex items-center gap-1.5 rounded-lg border border-[var(--border)] bg-white px-3 py-2 text-sm font-semibold disabled:opacity-50"
                disabled={reimport.isPending}
                onClick={() => reimport.mutate()}
              >
                <RefreshCw size={15} /> {reimport.isPending ? "Importing…" : "Re-import original workbook"}
              </button>
            </div>
          ) : null}
        </div>
        <p className="mb-3 text-sm text-[var(--dim)]">
          {importStatus.data?.imported ? (
            <>
              Currently imported:{" "}
              <strong>{importStatus.data.batches[0]?.fileName ?? "workbook"}</strong> (
              {importStatus.data.batches.length} monthly sheets).{" "}
            </>
          ) : null}
          To bring in a newer month, tap <strong>Upload Excel workbook</strong> and choose the updated
          .xlsx file — it is read and summarised below first, and nothing changes until you confirm the
          import. Importing replaces only the rows that came from a workbook; records your family added
          manually in the CRM are kept. The table at the bottom reconciles the imported totals against
          the totals printed on each sheet.
        </p>
        {importMessage ? <p className="mb-3 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800">{importMessage}</p> : null}

        {role === "Owner" && preview.isPending ? (
          <p className="mb-3 rounded-lg bg-[var(--surface-alt)] px-3 py-2 text-sm text-[var(--dim)]">
            Reading {upload?.fileName ?? "workbook"}…
          </p>
        ) : null}
        {role === "Owner" && uploadError ? (
          <p className="mb-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{uploadError}</p>
        ) : null}

        {role === "Owner" && pv && upload ? (
          <div className="mb-4 rounded-xl border-2 border-[var(--gold)]/50 bg-[var(--gold-soft)]/30 p-3 sm:p-4">
            <h4 className="font-display text-base font-semibold text-[var(--accent-deep)]">
              Import summary — {pv.fileName}
            </h4>
            <p className="mb-3 mt-1 text-sm text-[var(--dim)]">
              {pv.totalResidentRows} resident rows across {pv.sheets.length} monthly sheets, plus{" "}
              {pv.sheets.reduce((s, x) => s + x.expenses, 0)} expenses,{" "}
              {pv.sheets.reduce((s, x) => s + x.groceries, 0)} grocery lines and{" "}
              {pv.sheets.reduce((s, x) => s + x.refunds, 0)} refund notes. Check the totals below
              against your workbook before importing.
            </p>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] text-left text-sm">
                <thead>
                  <tr className="border-b border-[var(--border)] text-xs uppercase text-[var(--dim)]">
                    <th className="py-2 pr-2">Sheet</th>
                    <th className="py-2 pr-2">Residents</th>
                    <th className="py-2 pr-2">Vacant beds</th>
                    <th className="py-2 pr-2">Rent — sheet</th>
                    <th className="py-2 pr-2">Rent — in file</th>
                    <th className="py-2 pr-2">EB — sheet</th>
                    <th className="py-2">EB — in file</th>
                  </tr>
                </thead>
                <tbody>
                  {pv.sheets.map((s) => (
                    <tr key={`${s.sheetName}-${s.month}`} className="border-b border-[var(--border)]/60">
                      <td className="py-2 pr-2 font-medium">{s.sheetName} ({monthLabel(s.month)})</td>
                      <td className="py-2 pr-2">{s.residentRows}</td>
                      <td className="py-2 pr-2">{s.vacantRows}</td>
                      <td className="py-2 pr-2">{s.sheetRentTotal != null ? inr(s.sheetRentTotal) : "—"}</td>
                      <td className={`py-2 pr-2 font-semibold ${s.sheetRentTotal === s.computedRentTotal ? "text-[var(--accent)]" : "text-red-600"}`}>{inr(s.computedRentTotal)}</td>
                      <td className="py-2 pr-2">{s.sheetEbTotal != null ? inr(s.sheetEbTotal) : "—"}</td>
                      <td className={`py-2 font-semibold ${s.sheetEbTotal === s.computedEbTotal ? "text-[var(--accent)]" : "text-red-600"}`}>{inr(s.computedEbTotal)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {pv.skippedSheets.length > 0 ? (
              <p className="mt-3 text-sm text-[var(--dim)]">
                Skipped sheets (empty, or no resident table found): {pv.skippedSheets.join(", ")}.
              </p>
            ) : null}
            {pv.warnings.map((w) => (
              <p key={w} className="mt-3 flex items-start gap-2 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">
                <AlertTriangle size={15} className="mt-0.5 shrink-0" /> {w}
              </p>
            ))}
            {removedMonths.length > 0 ? (
              <p className="mt-3 flex items-start gap-2 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
                <AlertTriangle size={15} className="mt-0.5 shrink-0" />
                <span>
                  These months are in the CRM now but are <strong>not</strong> in this file:{" "}
                  {removedMonths.map(monthLabel).join(", ")}. Importing will remove those months&apos;
                  workbook rows. Records added manually in the CRM are not affected.
                </span>
              </p>
            ) : null}
            {newMonths.length > 0 ? (
              <p className="mt-3 text-sm text-[var(--dim)]">
                New months in this file: {newMonths.map(monthLabel).join(", ")}.
              </p>
            ) : null}
            <div className="mt-4 flex flex-wrap items-center gap-2">
              <button
                type="button"
                className="rounded-lg bg-[var(--accent)] px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
                disabled={!canImport}
                onClick={() => importUpload.mutate()}
              >
                {importUpload.isPending ? "Importing…" : "Import this workbook"}
              </button>
              <button
                type="button"
                className="rounded-lg border border-[var(--border)] bg-white px-4 py-2 text-sm font-semibold"
                onClick={cancelUpload}
              >
                Cancel
              </button>
              {!canImport && dupMonths.length > 0 ? (
                <span className="text-sm text-red-700">
                  This file has more than one sheet for the same month — fix that in Excel before importing.
                </span>
              ) : null}
            </div>
          </div>
        ) : null}

        {importStatus.isPending ? (
          <p className="text-sm text-[var(--dim)]">Loading import status…</p>
        ) : importStatus.data?.imported ? (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-left text-sm">
              <thead>
                <tr className="border-b border-[var(--border)] text-xs uppercase text-[var(--dim)]">
                  <th className="py-2 pr-2">Sheet</th>
                  <th className="py-2 pr-2">Records</th>
                  <th className="py-2 pr-2">Rent — sheet</th>
                  <th className="py-2 pr-2">Rent — imported</th>
                  <th className="py-2 pr-2">EB — sheet</th>
                  <th className="py-2">EB — imported</th>
                </tr>
              </thead>
              <tbody>
                {importStatus.data.batches.map((b) => (
                  <tr key={b.month} className="border-b border-[var(--border)]/60">
                    <td className="py-2 pr-2 font-medium">{b.sheetName} ({monthLabel(b.month)})</td>
                    <td className="py-2 pr-2">{b.importedRentRecords}</td>
                    <td className="py-2 pr-2">{b.sheetRentTotal != null ? inr(b.sheetRentTotal) : "—"}</td>
                    <td className={`py-2 pr-2 font-semibold ${b.sheetRentTotal === b.computedRentTotal ? "text-[var(--accent)]" : "text-red-600"}`}>{inr(b.computedRentTotal)}</td>
                    <td className="py-2 pr-2">{b.sheetEbTotal != null ? inr(b.sheetEbTotal) : "—"}</td>
                    <td className={`py-2 font-semibold ${b.sheetEbTotal === b.computedEbTotal ? "text-[var(--accent)]" : "text-red-600"}`}>{inr(b.computedEbTotal)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyState message="The workbook has not been imported yet. Use Upload Excel workbook above (Owner only)." />
        )}
      </section>

      <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 shadow-sm">
        <h3 className="mb-2 font-display text-base font-semibold text-[var(--accent-deep)]">Activity history</h3>
        {activity.isPending ? (
          <p className="text-sm text-[var(--dim)]">Loading activity…</p>
        ) : activity.data?.activity.length === 0 ? (
          <p className="text-sm text-[var(--dim)]">No activity recorded yet.</p>
        ) : (
          <ul className="divide-y divide-[var(--border)]">
            {activity.data?.activity.map((a) => (
              <li key={a.id} className="flex items-start justify-between gap-3 py-2">
                <div>
                  <div className="text-sm font-medium">{a.entityLabel ?? a.entityType}</div>
                  <div className="text-xs text-[var(--dim)]">{a.detail ?? ""}</div>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <StatusPill status={a.action} />
                  <span className="text-xs text-[var(--dim)]">
                    {a.actorRole} · {new Date(a.createdAt).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}
                  </span>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
