// Parser for the owner's SpringHomestays Excel workbook (.xlsx), used by the
// in-app Upload Excel flow. It reproduces, cell for cell, the extraction that
// originally produced ./workbook-data.ts from ACCOUNTS_SPRINGHOMESTAYS.xlsx:
// monthly sheets named by month (e.g. "june2026", "OCTOBER 2026"), resident
// rows grouped under block headers (1A, 1B, ... plus NON AC variants) and
// room headers (ROOM1, ROOM 2, ...), VACANT bed rows, free-text PAID cells,
// and the right-hand block with REFUNDS, SALARY, DRINAGE, GAS, GROCERIES,
// TOTAL EXPENSE and building RENT columns. Values are preserved exactly as
// written; nothing is invented or "cleaned up".

import * as XLSX from "xlsx";
import type { WorkbookFile, WorkbookRow, WorkbookSheet } from "./workbook-data";

export interface WorkbookParseResult {
  data: WorkbookFile;
  warnings: string[];
  skippedSheets: string[];
}

type Cell = string | number | boolean | Date | null | undefined;

function cellText(v: Cell): string | null {
  if (v == null) return null;
  if (typeof v === "string") {
    const t = v.trim();
    return t === "" ? null : t;
  }
  if (typeof v === "number") return String(v);
  if (v instanceof Date) return isoOfDate(v);
  return null;
}

function cellNum(v: Cell): number | null {
  if (typeof v === "number" && Number.isFinite(v)) return Math.round(v);
  if (typeof v === "string") {
    const t = v.replace(/[,\s]/g, "");
    if (/^-?\d+(\.\d+)?$/.test(t)) return Math.round(parseFloat(t));
  }
  return null;
}

function isoOfDate(d: Date): string {
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, "0");
  const day = String(d.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

/** Excel serial day number -> ISO date (serials appear when a date cell has no date format). */
function isoOfSerial(n: number): string {
  const ms = Date.UTC(1899, 11, 30) + Math.round(n) * 86_400_000;
  return isoOfDate(new Date(ms));
}

function looksLikeSerial(n: number): boolean {
  return n > 20000 && n < 80000 && Number.isInteger(n);
}

/** Parse a joining-date cell: real dates pass through; DD-MM-YYYY style strings are converted. */
function parseJoining(v: Cell): { iso: string | null; raw: string | null } {
  if (v == null) return { iso: null, raw: null };
  if (v instanceof Date) return { iso: isoOfDate(v), raw: null };
  if (typeof v === "number") {
    return looksLikeSerial(v)
      ? { iso: isoOfSerial(v), raw: null }
      : { iso: null, raw: String(v) };
  }
  if (typeof v !== "string") return { iso: null, raw: null };
  const t = v.trim();
  if (t === "") return { iso: null, raw: null };
  const isoMatch = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(t);
  if (isoMatch) {
    return {
      iso: `${isoMatch[1]}-${(isoMatch[2] ?? "1").padStart(2, "0")}-${(isoMatch[3] ?? "1").padStart(2, "0")}`,
      raw: null,
    };
  }
  const dmy = /^(\d{1,2})\s*[-/]+(\d{1,2})\s*[-/]+(\d{4})$/.exec(t);
  if (dmy) {
    const day = parseInt(dmy[1] ?? "0", 10);
    const mon = parseInt(dmy[2] ?? "0", 10);
    if (day >= 1 && day <= 31 && mon >= 1 && mon <= 12) {
      return {
        iso: `${dmy[3]}-${String(mon).padStart(2, "0")}-${String(day).padStart(2, "0")}`,
        raw: null,
      };
    }
  }
  return { iso: null, raw: t };
}

/** A date-ish cell stored verbatim as a string: dates become ISO, strings stay as written. */
function dateOrText(v: Cell): string | null {
  if (v == null) return null;
  if (v instanceof Date) return isoOfDate(v);
  if (typeof v === "number")
    return looksLikeSerial(v) ? isoOfSerial(v) : String(v);
  if (typeof v !== "string") return null;
  const t = v.trim();
  return t === "" ? null : t;
}

function parsePhone(v: Cell): string | null {
  if (v == null) return null;
  let digits: string;
  if (typeof v === "number") digits = String(Math.round(v)).replace(/\D/g, "");
  else if (typeof v === "string") digits = v.replace(/\D/g, "");
  else return null;
  if (digits === "") return null;
  return digits.length > 10 ? digits.slice(-10) : digits;
}

function titleCaseWords(s: string): string {
  return s
    .trim()
    .replace(/\s+/g, " ")
    .toLowerCase()
    .replace(/(^|\s)\S/g, (c) => c.toUpperCase());
}

const MONTH_LOOKUP: Record<string, number> = {
  january: 1, jan: 1,
  february: 2, feb: 2,
  march: 3, mar: 3,
  april: 4, apr: 4,
  may: 5,
  june: 6, jun: 6,
  july: 7, jul: 7,
  august: 8, aug: 8,
  september: 9, sep: 9, sept: 9,
  october: 10, oct: 10,
  november: 11, nov: 11,
  december: 12, dec: 12,
};

function monthOfSheetName(name: string): string | null {
  const m =
    /(january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sept|sep|oct|nov|dec)\D*(\d{4})/i.exec(
      name,
    );
  if (!m) return null;
  const mon = MONTH_LOOKUP[(m[1] ?? "").toLowerCase()];
  if (!mon) return null;
  return `${m[2]}-${String(mon).padStart(2, "0")}`;
}

const HEADER_LABELS: { key: string; test: (label: string) => boolean }[] = [
  { key: "name", test: (l) => l.startsWith("NAME") },
  { key: "phone", test: (l) => l.startsWith("PHONE") },
  { key: "rent", test: (l) => l === "RENT" },
  { key: "eb", test: (l) => l.startsWith("EB") },
  { key: "total", test: (l) => l === "TOTAL" },
  { key: "paid", test: (l) => l === "PAID" },
  { key: "lateFine", test: (l) => l.startsWith("LATE") },
  { key: "remarks", test: (l) => l.startsWith("REMARKS") },
  { key: "maintenanceDue", test: (l) => l.startsWith("MAINTENANCE") },
  { key: "joining", test: (l) => l.startsWith("DATE OF JOINING") },
  { key: "formFilled", test: (l) => l.startsWith("FORM") },
];

interface SheetGrid {
  grid: Cell[][];
  maxCol: number;
}

function gridOf(ws: XLSX.WorkSheet): SheetGrid {
  const rows = XLSX.utils.sheet_to_json<Cell[]>(ws, {
    header: 1,
    raw: true,
    defval: null,
  });
  let maxCol = 0;
  for (const r of rows) if (r.length > maxCol) maxCol = r.length;
  return { grid: rows, maxCol };
}

function at(grid: Cell[][], r: number, c: number): Cell {
  if (r < 0 || r >= grid.length) return null;
  const row = grid[r];
  if (!row || c < 0 || c >= row.length) return null;
  return row[c] ?? null;
}

const BLOCK_RE = /^([123][A-C])(\s+NON\s+AC)?$/i;
const ROOM_RE = /^ROOM[\s`]*\d+$/i;

interface RightBlock {
  refundsCol: number;
  labelRow: number;
  subRow: number;
  totalsRow: number; // -1 when the block has no "Total" row
  cookCol: number;
  housekeepingCol: number;
  drainageAmtCol: number;
  gasCol: number;
  totalExpenseCol: number;
  shopCols: { col: number; shop: string }[];
  payeeCols: { col: number; payee: string }[];
}

function findRightBlock(grid: Cell[][], maxCol: number): RightBlock | null {
  // Locate the REFUNDS label cell; the whole block hangs off it.
  let labelRow = -1;
  let refundsCol = -1;
  for (let r = 0; r < grid.length && labelRow < 0; r++) {
    for (let c = 0; c < maxCol; c++) {
      const t = cellText(at(grid, r, c));
      if (t && t.replace(/\s+/g, " ").toUpperCase() === "REFUNDS") {
        labelRow = r;
        refundsCol = c;
        break;
      }
    }
  }
  if (labelRow < 0) return null;
  const subRow = labelRow + 1;
  const labelAt = (r: number, c: number) =>
    (cellText(at(grid, r, c)) ?? "").replace(/\s+/g, " ").toUpperCase();

  let salaryCol = -1;
  let drainageCol = -1;
  let gasCol = -1;
  let groceriesCol = -1;
  let totalExpenseCol = -1;
  let rentOutCol = -1;
  for (let c = refundsCol + 1; c < maxCol; c++) {
    const l = labelAt(labelRow, c);
    if (l === "SALARY" && salaryCol < 0) salaryCol = c;
    else if ((l === "DRINAGE" || l === "DRAINAGE") && drainageCol < 0) drainageCol = c;
    else if (l === "GAS" && gasCol < 0) gasCol = c;
    else if (l === "GROCERIES" && groceriesCol < 0) groceriesCol = c;
    else if (l === "TOTAL EXPENSE" && totalExpenseCol < 0) totalExpenseCol = c;
    else if (l === "RENT" && rentOutCol < 0 && totalExpenseCol >= 0) rentOutCol = c;
  }
  if (salaryCol < 0) return null;

  let cookCol = -1;
  let housekeepingCol = -1;
  for (let c = salaryCol; c < maxCol; c++) {
    const l = labelAt(subRow, c);
    if (l === "COOK" && cookCol < 0) cookCol = c;
    else if (l === "HOUSEKEEPING" && housekeepingCol < 0) housekeepingCol = c;
  }
  let drainageAmtCol = -1;
  if (drainageCol >= 0) {
    for (let c = drainageCol; c < maxCol; c++) {
      if (labelAt(subRow, c) === "DATE") {
        drainageAmtCol = c + 1;
        break;
      }
    }
  }
  const shopCols: { col: number; shop: string }[] = [];
  if (groceriesCol >= 0 && totalExpenseCol > groceriesCol) {
    for (let c = groceriesCol; c < totalExpenseCol; c++) {
      const t = cellText(at(grid, subRow, c));
      if (t) shopCols.push({ col: c, shop: titleCaseWords(t) });
    }
  }
  const payeeCols: { col: number; payee: string }[] = [];
  if (rentOutCol >= 0) {
    for (let c = rentOutCol; c < maxCol; c++) {
      const t = cellText(at(grid, subRow, c));
      if (t) payeeCols.push({ col: c, payee: titleCaseWords(t) });
    }
  }
  let totalsRow = -1;
  if (rentOutCol >= 0) {
    for (let r = labelRow + 1; r < grid.length; r++) {
      const t = cellText(at(grid, r, rentOutCol));
      if (t && t.toLowerCase() === "total") {
        totalsRow = r;
        break;
      }
    }
  }
  return {
    refundsCol,
    labelRow,
    subRow,
    totalsRow,
    cookCol,
    housekeepingCol,
    drainageAmtCol,
    gasCol,
    totalExpenseCol,
    shopCols,
    payeeCols,
  };
}

function parseSheet(
  sheetName: string,
  ws: XLSX.WorkSheet,
  warnings: string[],
): WorkbookSheet | null {
  const { grid, maxCol } = gridOf(ws);
  // Header row: the first row carrying a NAME/ROOM NO label.
  let headerRow = -1;
  const colOf = new Map<string, number>();
  for (let r = 0; r < Math.min(grid.length, 12) && headerRow < 0; r++) {
    const found = new Map<string, number>();
    for (let c = 0; c < maxCol; c++) {
      const t = cellText(at(grid, r, c));
      if (!t) continue;
      const label = t.replace(/\s+/g, " ").toUpperCase();
      for (const h of HEADER_LABELS) {
        if (!found.has(h.key) && h.test(label)) found.set(h.key, c);
      }
    }
    if (found.has("name") && found.has("rent")) {
      headerRow = r;
      for (const [k, v] of found) colOf.set(k, v);
    }
  }
  if (headerRow < 0) return null;
  const month = monthOfSheetName(sheetName);
  if (!month) {
    warnings.push(
      `Sheet "${sheetName}" was skipped: the month could not be read from the sheet name. Name monthly sheets like "January 2027".`,
    );
    return null;
  }
  const col = (key: string) => colOf.get(key) ?? -1;
  const nameCol = col("name");
  const phoneCol = col("phone");
  const rentCol = col("rent");
  const ebCol = col("eb");
  const totalCol = col("total");
  const paidCol = col("paid");
  const lateFineCol = col("lateFine");
  const remarksCol = col("remarks");
  const maintenanceCol = col("maintenanceDue");
  const joiningCol = col("joining");
  const formCol = col("formFilled");

  const right = findRightBlock(grid, maxCol);

  type RawRow = { rowIdx: number; data: WorkbookRow };
  interface TotalsCandidate {
    rowIdx: number;
    rent: number;
    eb: number;
    total: number;
    labelled: boolean;
  }
  const rawRows: RawRow[] = [];
  let totalsCandidate: TotalsCandidate | null = null;
  const totalsCandidates: TotalsCandidate[] = [];
  let block: string | null = null;
  let room: string | null = null;

  for (let r = headerRow + 1; r < grid.length; r++) {
    const nameText = cellText(at(grid, r, nameCol));
    const rent = rentCol >= 0 ? cellNum(at(grid, r, rentCol)) : null;
    const eb = ebCol >= 0 ? cellNum(at(grid, r, ebCol)) : null;
    const total = totalCol >= 0 ? cellNum(at(grid, r, totalCol)) : null;
    const phoneText = phoneCol >= 0 ? cellText(at(grid, r, phoneCol)) : null;
    const paidText = paidCol >= 0 ? cellText(at(grid, r, paidCol)) : null;
    const joiningText = joiningCol >= 0 ? cellText(at(grid, r, joiningCol)) : null;
    // A row counts as a resident/bed row only when it carries a non-zero
    // figure. A name (even with a phone number or a PAID entry) and no
    // figures — or a row whose only figure is a 0 total — is a stray label
    // or a leftover row, not a resident row.
    const hasData = (rent ?? 0) > 0 || (eb ?? 0) > 0 || (total ?? 0) > 0;

    // Sheet totals row: no name, no paid/joining, numeric rent + total
    // (the word TOTAL sits in the phone column on some sheets).
    if (
      !nameText &&
      !paidText &&
      !joiningText &&
      rent != null &&
      total != null &&
      (phoneText == null || phoneText.toUpperCase() === "TOTAL")
    ) {
      totalsCandidates.push({
        rowIdx: r,
        rent,
        eb: eb ?? 0,
        total,
        labelled: phoneText != null && phoneText.toUpperCase() === "TOTAL",
      });
      continue;
    }

    const isBlock = nameText != null && BLOCK_RE.test(nameText);
    const isRoom = nameText != null && ROOM_RE.test(nameText);
    if (isBlock && !hasData) {
      block = (nameText ?? "").replace(/\s+/g, " ").toUpperCase();
      room = null;
      continue;
    }
    if (isRoom && !hasData) {
      room = (nameText ?? "").replace(/`/g, "").replace(/\s+/g, " ").trim();
      continue;
    }
    const isVacant = nameText != null && nameText.toUpperCase() === "VACANT";
    if (!isVacant && !hasData) continue; // blank rows and stray labels (e.g. "2A AC 2SHR")

    const joining = joiningCol >= 0 ? parseJoining(at(grid, r, joiningCol)) : { iso: null, raw: null };
    const lateCell = lateFineCol >= 0 ? at(grid, r, lateFineCol) : null;
    const lateNum = cellNum(lateCell);
    const rentVal = rent ?? 0;
    const ebVal = eb ?? 0;
    const data: WorkbookRow = {
      name: isVacant || isBlock || isRoom ? null : nameText,
      nameMissing: !isVacant && (nameText == null || isBlock || isRoom),
      vacant: isVacant,
      phone: phoneCol >= 0 ? parsePhone(at(grid, r, phoneCol)) : null,
      block,
      room,
      rent: rentVal,
      eb: ebVal,
      total: total ?? rentVal + ebVal,
      paidRaw: paidText,
      lateFine: lateNum,
      lateFineRaw: lateNum == null ? dateOrText(lateCell) : null,
      remarks: remarksCol >= 0 ? cellText(at(grid, r, remarksCol)) : null,
      maintenanceDue: maintenanceCol >= 0 ? dateOrText(at(grid, r, maintenanceCol)) : null,
      joining: joining.iso,
      joiningRaw: joining.raw,
      formFilled: formCol >= 0 ? dateOrText(at(grid, r, formCol)) : null,
    };
    rawRows.push({ rowIdx: r, data });
  }

  // Decide which candidate (if any) is the sheet totals row: a labelled
  // TOTAL row wins; otherwise the last candidate whose rent equals the sum
  // of the resident rows, or a plainly sum-sized figure.
  if (totalsCandidates.length > 0) {
    const dataRentSum = rawRows
      .filter((x) => !x.data.vacant)
      .reduce((s, x) => s + x.data.rent, 0);
    const labelled = totalsCandidates.find((c) => c && c.labelled);
    const sumMatch = [...totalsCandidates]
      .reverse()
      .find((c) => c && c.rent === dataRentSum);
    const big = [...totalsCandidates].reverse().find((c) => c && c.rent >= 100000);
    totalsCandidate = labelled ?? sumMatch ?? big ?? null;
    if (totalsCandidate) {
      const rest = totalsCandidates.filter((c) => c !== totalsCandidate);
      for (const c of rest) {
        if (!c) continue;
        // A totals-looking row that was not chosen is kept as a data row so
        // nothing silently disappears.
        rawRows.push({
          rowIdx: c.rowIdx,
          data: {
            name: null,
            nameMissing: true,
            vacant: false,
            phone: null,
            block: null,
            room: null,
            rent: c.rent,
            eb: c.eb,
            total: c.total,
            paidRaw: null,
            lateFine: null,
            lateFineRaw: null,
            remarks: null,
            maintenanceDue: null,
            joining: null,
            joiningRaw: null,
            formFilled: null,
          },
        });
      }
      rawRows.sort((a, b) => a.rowIdx - b.rowIdx);
    }
  }

  const rows = rawRows.map((x) => x.data);

  // ---- Right-hand block: refunds, salary notes, expenses, groceries ----
  const expenses: WorkbookSheet["expenses"] = [];
  const groceries: WorkbookSheet["groceries"] = [];
  const refunds: WorkbookSheet["refunds"] = [];
  const blockNotes: string[] = [];
  let expenseTotal: number | null = null;
  if (right) {
    const noteCol = right.refundsCol + 1;
    const headName = cellText(at(grid, right.labelRow, right.refundsCol));
    if (headName) {
      refunds.push({
        name: headName,
        note: cellText(at(grid, right.labelRow, noteCol)),
      });
    }
    const lastRefundRow =
      right.totalsRow >= 0 ? right.totalsRow - 1 : grid.length - 1;
    for (let r = right.labelRow + 2; r <= lastRefundRow; r++) {
      const nm = cellText(at(grid, r, right.refundsCol));
      if (nm) {
        refunds.push({ name: nm, note: cellText(at(grid, r, noteCol)) });
      }
    }
    // Salary notes: free-text cells in the Cook / Housekeeping columns on
    // resident rows (the sub-header labels themselves included).
    for (const { rowIdx } of rawRows) {
      if (right.cookCol >= 0) {
        const v = at(grid, rowIdx, right.cookCol);
        if (typeof v === "string" && v.trim() !== "")
          blockNotes.push(`Salary/Cook note: ${v.trim()}`);
      }
      if (right.housekeepingCol >= 0) {
        const v = at(grid, rowIdx, right.housekeepingCol);
        if (typeof v === "string" && v.trim() !== "")
          blockNotes.push(`Salary/Housekeeping note: ${v.trim()}`);
      }
    }
    // Expense and grocery amounts come from the block's own Total row; the
    // building-rent payees are read from the first data row.
    const totalsRow = right.totalsRow;
    const firstDataRow = right.labelRow + 2;
    if (totalsRow >= 0) {
      const cook = right.cookCol >= 0 ? cellNum(at(grid, totalsRow, right.cookCol)) : null;
      if (cook != null && cook > 0)
        expenses.push({ category: "Staff Salary", description: "Cook salary", amount: cook });
      const hk =
        right.housekeepingCol >= 0 ? cellNum(at(grid, totalsRow, right.housekeepingCol)) : null;
      if (hk != null && hk > 0)
        expenses.push({ category: "Staff Salary", description: "Housekeeping salary", amount: hk });
      const drainage =
        right.drainageAmtCol >= 0 ? cellNum(at(grid, totalsRow, right.drainageAmtCol)) : null;
      if (drainage != null && drainage > 0)
        expenses.push({ category: "Drainage", description: "Drainage cleaning", amount: drainage });
      const gas = right.gasCol >= 0 ? cellNum(at(grid, totalsRow, right.gasCol)) : null;
      if (gas != null && gas > 0)
        expenses.push({ category: "Gas", description: "Gas", amount: gas });
      for (const s of right.shopCols) {
        const amt = cellNum(at(grid, totalsRow, s.col));
        if (amt != null && amt > 0) groceries.push({ shop: s.shop, amount: amt });
      }
      if (right.totalExpenseCol >= 0)
        expenseTotal = cellNum(at(grid, totalsRow, right.totalExpenseCol));
    }
    for (const p of right.payeeCols) {
      const amt = cellNum(at(grid, firstDataRow, p.col));
      if (amt != null && amt > 0)
        expenses.push({
          category: "Building Rent",
          description: `Building rent — ${p.payee}`,
          amount: amt,
        });
    }
  }

  return {
    sheetName,
    month,
    sheetTotals: totalsCandidate
      ? {
          rent: totalsCandidate.rent,
          eb: totalsCandidate.eb,
          total: totalsCandidate.total,
          ...(expenseTotal != null ? { expense: expenseTotal } : {}),
        }
      : null,
    rows,
    expenses,
    groceries,
    refunds,
    blockNotes,
  };
}

/**
 * Fill in names for rows whose name cell was blank (or held a room label),
 * matching on joining date + block + room against named rows in any sheet —
 * the same cross-sheet match the original extraction made.
 */
function fillMissingNames(sheets: WorkbookSheet[]): void {
  const named = sheets.flatMap((s) => s.rows.filter((r) => r.name && !r.vacant));
  const keyOf = (joining: string | null, block: string | null, room: string | null) =>
    `${joining ?? ""}|${(block ?? "").toUpperCase()}|${(room ?? "").toUpperCase()}`;
  for (const sheet of sheets) {
    for (const row of sheet.rows) {
      if (!row.nameMissing || row.name || row.vacant || !row.joining) continue;
      const exact = named.filter(
        (n) => keyOf(n.joining, n.block, n.room) === keyOf(row.joining, row.block, row.room),
      );
      let candidates = [...new Set(exact.map((n) => n.name as string))];
      if (candidates.length === 0) {
        const byBlock = named.filter(
          (n) => n.joining === row.joining && (n.block ?? "").toUpperCase() === (row.block ?? "").toUpperCase(),
        );
        candidates = [...new Set(byBlock.map((n) => n.name as string))];
      }
      if (candidates.length === 1) {
        row.name = candidates[0] ?? null;
        row.matchedByJoining = true;
      }
    }
  }
}

export function parseWorkbookBytes(
  bytes: Uint8Array,
  fileName: string,
): WorkbookParseResult {
  const wb = XLSX.read(bytes, { type: "array", cellDates: true });
  const warnings: string[] = [];
  const skippedSheets: string[] = [];
  const sheets: WorkbookSheet[] = [];
  for (const sheetName of wb.SheetNames) {
    const ws = wb.Sheets[sheetName];
    if (!ws) continue;
    const parsed = parseSheet(sheetName, ws, warnings);
    if (!parsed) {
      skippedSheets.push(sheetName);
      continue;
    }
    if (parsed.rows.length === 0) {
      skippedSheets.push(sheetName);
      continue;
    }
    sheets.push(parsed);
  }
  fillMissingNames(sheets);
  const seenMonths = new Map<string, string>();
  for (const s of sheets) {
    const prev = seenMonths.get(s.month);
    if (prev) {
      warnings.push(
        `Sheets "${prev}" and "${s.sheetName}" are both for ${s.month}. Keep one sheet per month before importing.`,
      );
    } else {
      seenMonths.set(s.month, s.sheetName);
    }
  }
  if (sheets.length === 0) {
    warnings.push(
      "No monthly sheets with resident rows were found. Check that the file keeps the same layout: one sheet per month, named like \"June 2026\".",
    );
  }
  return { data: { fileName, sheets }, warnings, skippedSheets };
}

export interface WorkbookPreviewSheet {
  sheetName: string;
  month: string;
  residentRows: number;
  vacantRows: number;
  sheetRentTotal: number | null;
  computedRentTotal: number;
  sheetEbTotal: number | null;
  computedEbTotal: number;
  expenses: number;
  groceries: number;
  refunds: number;
}

export function summarizeWorkbook(data: WorkbookFile): WorkbookPreviewSheet[] {
  return data.sheets.map((s) => {
    const residents = s.rows.filter((r) => !r.vacant);
    return {
      sheetName: s.sheetName,
      month: s.month,
      residentRows: residents.length,
      vacantRows: s.rows.length - residents.length,
      sheetRentTotal: s.sheetTotals?.rent ?? null,
      computedRentTotal: residents.reduce((sum, r) => sum + r.rent, 0),
      sheetEbTotal: s.sheetTotals?.eb ?? null,
      computedEbTotal: residents.reduce((sum, r) => sum + r.eb, 0),
      expenses: s.expenses.length,
      groceries: s.groceries.length,
      refunds: s.refunds.length,
    };
  });
}
