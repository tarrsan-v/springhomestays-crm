// Actions for the SpringHomestays private owner CRM.
//
// Data provenance: every business row comes from the owner's Excel workbook
// — the original ACCOUNTS_SPRINGHOMESTAYS.xlsx (parsed into ./workbook-data.ts)
// via importWorkbook, or any newer workbook the owner uploads in the app via
// importUploadedWorkbook (parsed by ./workbook-parse.ts) — or from records
// the owner/family enter in the app. Workbook rows are flagged
// source='workbook'; re-importing replaces only those rows and never touches
// manually entered records.

import { defineAction, z, type ActionsModule, type Ctx } from "@hatch/space-sdk";
import { and, asc, desc, eq, sql } from "drizzle-orm";
import type { BatchItem } from "drizzle-orm/batch";
import * as schema from "./schema";
import { workbookData, type WorkbookFile } from "./workbook-data";
import { parseWorkbookBytes, summarizeWorkbook } from "./workbook-parse";

const roleEnum = z.enum(["Owner", "Family Admin", "Family Viewer"]);
const optDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD")
  .optional();
const optMonth = z
  .string()
  .regex(/^\d{4}-\d{2}$/, "Use YYYY-MM")
  .optional();
const money = z.number().int().min(0).max(100_000_000);

async function logActivity(
  ctx: Ctx,
  action: string,
  entityType: string,
  entityLabel: string | null,
  detail: string | null,
  actorRole: string,
) {
  const db = ctx.db<typeof schema>();
  await db.insert(schema.activityLog).values({
    action,
    entityType,
    entityLabel,
    detail,
    actorRole,
  });
}

function normName(name: string): string {
  return name.trim().replace(/\s+/g, " ").toUpperCase();
}

function titleCase(name: string): string {
  return name
    .trim()
    .replace(/\s+/g, " ")
    .toLowerCase()
    .replace(/(^|\s)\S/g, (c) => c.toUpperCase());
}

function roomLabel(block: string | null, room: string | null): string {
  if (block && room) return `${block} · ${room}`;
  return block ?? room ?? "Unassigned";
}

function acOf(block: string | null): string {
  return block && /NON\s*AC/i.test(block) ? "Non-AC" : "AC";
}

/** Map the workbook's free-text PAID cell to a status + amount paid. */
function mapPaid(
  paidRaw: string | null,
  rent: number,
  eb: number,
  total: number,
): { status: string; amountPaid: number } {
  const raw = (paidRaw ?? "").trim();
  if (!raw) return { status: "Pending", amountPaid: 0 };
  const up = raw.toUpperCase();
  if (up === "YES") return { status: "Paid", amountPaid: total };
  if (/^\d+$/.test(up)) {
    const n = parseInt(up, 10);
    return { status: n >= total ? "Paid" : "Partially Paid", amountPaid: n };
  }
  const paidMatch = /^PAID\s*(\d+)$/.exec(up);
  if (paidMatch) {
    const n = parseInt(paidMatch[1] ?? "0", 10);
    return { status: n >= total ? "Paid" : "Partially Paid", amountPaid: n };
  }
  if (up === "RENT ONLY" || up === "NO EB") {
    // Rent portion paid, EB still outstanding.
    return { status: "Partially Paid", amountPaid: Math.max(0, total - eb) };
  }
  if (up === "PENDING" || up === "NO" || up === "NOT PAID") {
    return { status: "Pending", amountPaid: 0 };
  }
  void rent;
  return { status: "Pending", amountPaid: 0 };
}

/** Parse a stated total-refund figure out of a workbook refund note. */
function parseRefundTotal(note: string | null): number | null {
  if (!note) return null;
  const trimmed = note.trim();
  if (/^\d+$/.test(trimmed)) return parseInt(trimmed, 10);
  const m = /total\s*refun\w*\s*-?\s*₹?\s*(\d[\d,]*)/i.exec(trimmed);
  if (m) return parseInt((m[1] ?? "0").replace(/,/g, ""), 10);
  const eq = /=\s*₹?\s*(\d[\d,]*)\s*$/.exec(trimmed);
  if (eq) return parseInt((eq[1] ?? "0").replace(/,/g, ""), 10);
  return null;
}

/** Decode an uploaded .xlsx (base64) and parse it into workbook rows. */
function decodeAndParseWorkbook(fileName: string, fileBase64: string) {
  const cleanName = fileName.split(/[\\/]/).pop()?.trim() ?? fileName;
  if (!/\.xlsx$/i.test(cleanName)) {
    throw new Error(
      "That file is not an .xlsx workbook. Please choose the Excel file (it should end in .xlsx).",
    );
  }
  let bytes: Buffer;
  try {
    bytes = Buffer.from(fileBase64, "base64");
  } catch {
    throw new Error("The uploaded file could not be read. Please try choosing it again.");
  }
  if (bytes.length === 0) {
    throw new Error("The uploaded file is empty. Please choose the Excel workbook again.");
  }
  try {
    return parseWorkbookBytes(new Uint8Array(bytes), cleanName);
  } catch {
    throw new Error(
      "That file could not be read as an Excel workbook. Please upload the .xlsx file saved from Excel.",
    );
  }
}

const importSummaryShape = z.object({
  residents: z.number(),
  rentRecords: z.number(),
  rooms: z.number(),
  expenses: z.number(),
  groceries: z.number(),
  refunds: z.number(),
  months: z.array(
    z.object({
      month: z.string(),
      sheetName: z.string(),
      sheetRentTotal: z.number().nullable(),
      computedRentTotal: z.number(),
      sheetEbTotal: z.number().nullable(),
      computedEbTotal: z.number(),
      records: z.number(),
    }),
  ),
});

async function runImport(
  ctx: Ctx,
  data: WorkbookFile,
  actorRole: string,
): Promise<z.infer<typeof importSummaryShape>> {
  const db = ctx.db<typeof schema>();
  const statements: BatchItem<"sqlite">[] = [];

  // Preserve workbook residents that manual records still reference.
  const manualRent = await db
    .select({ residentId: schema.rentRecords.residentId })
    .from(schema.rentRecords)
    .where(eq(schema.rentRecords.source, "manual"));
  const noticeRefs = await db
    .select({ residentId: schema.vacatingNotices.residentId })
    .from(schema.vacatingNotices);
  const refundRefs = await db
    .select({ residentId: schema.refunds.residentId })
    .from(schema.refunds);
  const referenced = new Set<number>();
  for (const r of manualRent) referenced.add(r.residentId);
  for (const r of noticeRefs) referenced.add(r.residentId);
  for (const r of refundRefs) if (r.residentId != null) referenced.add(r.residentId);

  const existingResidents = await db.select().from(schema.residents);
  const residentByKey = new Map<string, (typeof existingResidents)[number]>();
  for (const r of existingResidents) {
    const key = r.phone
      ? `phone:${r.phone}`
      : `name:${normName(r.fullName)}|${r.roomId ?? ""}`;
    if (!residentByKey.has(key)) residentByKey.set(key, r);
  }
  const existingRooms = await db.select().from(schema.rooms);
  const roomByLabel = new Map(existingRooms.map((r) => [r.roomNumber, r]));

  statements.push(
    db.delete(schema.rentRecords).where(eq(schema.rentRecords.source, "workbook")),
    db.delete(schema.expenses).where(eq(schema.expenses.source, "workbook")),
    db.delete(schema.groceries).where(eq(schema.groceries.source, "workbook")),
    db.delete(schema.refunds).where(eq(schema.refunds.source, "workbook")),
    db.delete(schema.importBatches),
    db
      .delete(schema.remarksLog)
      .where(eq(schema.remarksLog.entityType, "import")),
  );
  for (const r of existingResidents) {
    if (r.source === "workbook" && !referenced.has(r.id)) {
      statements.push(db.delete(schema.residents).where(eq(schema.residents.id, r.id)));
      const key = r.phone
        ? `phone:${r.phone}`
        : `name:${normName(r.fullName)}|${r.roomId ?? ""}`;
      if (residentByKey.get(key)?.id === r.id) residentByKey.delete(key);
    }
  }

  // Rooms derived from the workbook's block/room structure. Bed counts come
  // from the LATEST month in which each room appears — summing across months
  // would multiply the beds.
  type RoomAgg = {
    label: string;
    block: string;
    totalBeds: number;
    occupiedBeds: number;
    sharing: number;
  };
  const roomMonths = new Map<
    string,
    Map<string, { total: number; occupied: number; block: string }>
  >();
  for (const sheet of data.sheets) {
    for (const row of sheet.rows) {
      const label = roomLabel(row.block, row.room);
      let byMonth = roomMonths.get(label);
      if (!byMonth) {
        byMonth = new Map();
        roomMonths.set(label, byMonth);
      }
      const cur = byMonth.get(sheet.month) ?? {
        total: 0,
        occupied: 0,
        block: row.block ?? "Main",
      };
      cur.total += 1;
      if (!row.vacant) cur.occupied += 1;
      byMonth.set(sheet.month, cur);
    }
  }
  const roomAggs = new Map<string, RoomAgg>();
  for (const [label, byMonth] of roomMonths) {
    const months = [...byMonth.keys()].sort();
    const latest = byMonth.get(months[months.length - 1] ?? "");
    if (!latest) continue;
    roomAggs.set(label, {
      label,
      block: latest.block,
      totalBeds: latest.total,
      occupiedBeds: latest.occupied,
      sharing: latest.total,
    });
  }
  const roomIdByLabel = new Map<string, number>();
  let nextRoomId = Math.max(0, ...existingRooms.map((r) => r.id)) + 1;
  for (const agg of roomAggs.values()) {
    const sharingType = agg.sharing > 0 ? `${agg.sharing} Sharing` : null;
    const existing = roomByLabel.get(agg.label);
    if (existing) {
      roomIdByLabel.set(agg.label, existing.id);
      statements.push(
        db
          .update(schema.rooms)
          .set({
            block: agg.block,
            sharingType,
            acType: acOf(agg.block),
            totalBeds: agg.totalBeds,
            occupiedBeds: agg.occupiedBeds,
            status: agg.totalBeds - agg.occupiedBeds > 0 ? "Available" : "Full",
            source: "workbook",
            updatedAt: new Date(),
          })
          .where(eq(schema.rooms.id, existing.id)),
      );
    } else {
      const id = nextRoomId++;
      roomIdByLabel.set(agg.label, id);
      statements.push(
        db.insert(schema.rooms).values({
          id,
          roomNumber: agg.label,
          block: agg.block,
          sharingType,
          acType: acOf(agg.block),
          totalBeds: agg.totalBeds,
          occupiedBeds: agg.occupiedBeds,
          status: agg.totalBeds - agg.occupiedBeds > 0 ? "Available" : "Full",
          source: "workbook",
        }),
      );
    }
  }

  let nextResidentId =
    Math.max(0, ...existingResidents.map((r) => r.id)) + 1;
  // Latest known room/rent per workbook resident (December wins over June).
  const residentLatest = new Map<
    number,
    { roomId: number | null; rent: number; sharingType: string | null; acType: string }
  >();
  let residentCount = 0;
  let rentRecordCount = 0;
  let expenseCount = 0;
  let groceryCount = 0;
  const monthSummaries: z.infer<typeof importSummaryShape>["months"] = [];
  const refundByKey = new Map<
    string,
    { name: string; note: string | null; month: string }
  >();

  for (const sheet of data.sheets) {
    let sheetRent = 0;
    let sheetEb = 0;
    let sheetRecords = 0;
    for (const row of sheet.rows) {
      if (row.vacant) continue;
      const label = roomLabel(row.block, row.room);
      const roomId = roomIdByLabel.get(label) ?? null;
      const displayName = row.name
        ? titleCase(row.name)
        : "Name not recorded in workbook";
      const key = row.phone
        ? `phone:${row.phone}`
        : row.name
          ? `name:${normName(row.name)}|${roomId ?? ""}`
          : `missing:${label}`;
      let resident = residentByKey.get(key);
      if (!resident) {
        const id = nextResidentId++;
        resident = {
          id,
          residentCode: `SH-${String(id).padStart(3, "0")}`,
          fullName: displayName,
          phone: row.phone,
          altPhone: null,
          parentContact: null,
          emergencyContact: null,
          email: null,
          joiningDate: row.joining,
          roomId,
          bedNumber: null,
          sharingType:
            roomAggs.get(label)?.sharing != null
              ? `${roomAggs.get(label)?.sharing} Sharing`
              : null,
          acType: acOf(row.block),
          monthlyRent: row.rent,
          maintenance: 0,
          securityDeposit: 0,
          paymentStatus: "Pending",
          occupancyStatus: "Active",
          documentsNote: row.formFilled
            ? `Form filled: ${row.formFilled}`
            : null,
          remarks: row.nameMissing
            ? "Name cell was blank in the workbook; matched by joining date where possible. Please verify and correct."
            : null,
          source: "workbook",
          createdAt: new Date(),
          updatedAt: new Date(),
        };
        residentByKey.set(key, resident);
        statements.push(db.insert(schema.residents).values(resident));
        residentCount += 1;
      }
      if (resident.source === "workbook") {
        const sharing = roomAggs.get(label)?.sharing;
        residentLatest.set(resident.id, {
          roomId,
          rent: row.rent,
          sharingType: sharing ? `${sharing} Sharing` : null,
          acType: acOf(row.block),
        });
      }
      const mapped = mapPaid(row.paidRaw, row.rent, row.eb, row.total);
      const remarkParts: string[] = [];
      if (row.remarks) remarkParts.push(row.remarks);
      if (row.paidRaw && mapped.status === "Pending" && !/^(PENDING|NO|NOT PAID)$/i.test(row.paidRaw.trim()))
        remarkParts.push(`Workbook PAID entry: ${row.paidRaw}`);
      if (row.paidRaw && /^(RENT ONLY|NO EB|PAID\d+)$/i.test(row.paidRaw.trim()))
        remarkParts.push(`Workbook PAID entry: ${row.paidRaw}`);
      if (row.lateFineRaw) remarkParts.push(`Late payment fine column: ${row.lateFineRaw}`);
      if (row.joiningRaw) remarkParts.push(`Joining date as written: ${row.joiningRaw}`);
      statements.push(
        db.insert(schema.rentRecords).values({
          residentId: resident.id,
          month: sheet.month,
          rentAmount: row.rent,
          ebAmount: row.eb,
          maintenanceAmount: 0,
          otherCharges: 0,
          lateFine: row.lateFine ?? 0,
          totalDue: row.total,
          amountPaid: mapped.amountPaid,
          paymentStatus: mapped.status,
          maintenanceDue: row.maintenanceDue,
          remarks: remarkParts.length ? remarkParts.join(" · ") : null,
          source: "workbook",
        }),
      );
      sheetRent += row.rent;
      sheetEb += row.eb;
      sheetRecords += 1;
      rentRecordCount += 1;
    }
    for (const e of sheet.expenses) {
      statements.push(
        db.insert(schema.expenses).values({
          expenseDate: `${sheet.month}-01`,
          month: sheet.month,
          category: e.category,
          description: e.description,
          amount: e.amount,
          source: "workbook",
        }),
      );
      expenseCount += 1;
    }
    for (const g of sheet.groceries) {
      statements.push(
        db.insert(schema.groceries).values({
          purchaseDate: `${sheet.month}-01`,
          month: sheet.month,
          itemName: `${g.shop} groceries`,
          category: "Other Groceries",
          price: g.amount,
          shopName: g.shop,
          paymentStatus: "Paid",
          source: "workbook",
        }),
      );
      groceryCount += 1;
    }
    for (const rf of sheet.refunds) {
      if (normName(rf.name) === "REFUNDS") continue;
      refundByKey.set(`${normName(rf.name)}|${rf.note ?? ""}`, {
        name: rf.name,
        note: rf.note,
        month: sheet.month,
      });
    }
    statements.push(
      db.insert(schema.importBatches).values({
        fileName: data.fileName,
        sheetName: sheet.sheetName,
        month: sheet.month,
        sheetRentTotal: sheet.sheetTotals?.rent ?? null,
        sheetEbTotal: sheet.sheetTotals?.eb ?? null,
        sheetGrandTotal: sheet.sheetTotals?.total ?? null,
        importedRentRecords: sheetRecords,
        computedRentTotal: sheetRent,
        computedEbTotal: sheetEb,
      }),
    );
    monthSummaries.push({
      month: sheet.month,
      sheetName: sheet.sheetName,
      sheetRentTotal: sheet.sheetTotals?.rent ?? null,
      computedRentTotal: sheetRent,
      sheetEbTotal: sheet.sheetTotals?.eb ?? null,
      computedEbTotal: sheetEb,
      records: sheetRecords,
    });
    for (const note of sheet.blockNotes) {
      statements.push(
        db.insert(schema.remarksLog).values({
          entityType: "import",
          entityId: 0,
          note: `[${sheet.sheetName}] ${note}`,
          authorRole: "Workbook import",
        }),
      );
    }
  }

  for (const [id, latest] of residentLatest) {
    statements.push(
      db
        .update(schema.residents)
        .set({
          roomId: latest.roomId,
          monthlyRent: latest.rent,
          sharingType: latest.sharingType,
          acType: latest.acType,
          updatedAt: new Date(),
        })
        .where(eq(schema.residents.id, id)),
    );
  }

  let refundCount = 0;
  for (const rf of refundByKey.values()) {
    const match = [...residentByKey.values()].find(
      (r) => normName(r.fullName) === normName(rf.name),
    );
    statements.push(
      db.insert(schema.refunds).values({
        residentId: match?.id ?? null,
        residentName: titleCase(rf.name),
        phone: match?.phone ?? null,
        roomNumber: match
          ? ([...roomIdByLabel.entries()].find(([, id]) => id === match.roomId)?.[0] ?? null)
          : null,
        joiningDate: match?.joiningDate ?? null,
        securityDeposit: 0,
        expectedRefund: parseRefundTotal(rf.note),
        status: "Refund Pending",
        sourceMonth: rf.month,
        remarks: rf.note
          ? `${rf.note} (from workbook sheet for ${rf.month})`
          : `Refund noted in workbook sheet for ${rf.month}`,
        source: "workbook",
      }),
    );
    refundCount += 1;
  }

  const [first, ...rest] = statements;
  if (first) await db.batch([first, ...rest]);

  await logActivity(
    ctx,
    "import",
    "workbook",
    data.fileName,
    `Imported ${rentRecordCount} monthly rent records, ${expenseCount} expenses, ${groceryCount} grocery lines, ${refundCount} refunds`,
    actorRole,
  );
  ctx.invalidateQueries();
  return {
    residents: residentCount,
    rentRecords: rentRecordCount,
    rooms: roomAggs.size,
    expenses: expenseCount,
    groceries: groceryCount,
    refunds: refundCount,
    months: monthSummaries,
  };
}

async function ensureSettings(ctx: Ctx) {
  const db = ctx.db<typeof schema>();
  const rows = await db.select().from(schema.appSettings);
  if (rows.length === 0) {
    await db.insert(schema.appSettings).values({
      id: 1,
      ownerEmail: "springhomestay@gmail.com",
      ownerPassword: "spring@123",
      mustChangePassword: 1,
      familyAccountsJson: "[]",
      loginHistoryJson: "[]",
    });
    return (await db.select().from(schema.appSettings))[0]!;
  }
  return rows[0]!;
}

const residentShape = z.object({
  id: z.number(),
  residentCode: z.string(),
  fullName: z.string(),
  phone: z.string().nullable(),
  altPhone: z.string().nullable(),
  parentContact: z.string().nullable(),
  emergencyContact: z.string().nullable(),
  email: z.string().nullable(),
  joiningDate: z.string().nullable(),
  roomId: z.number().nullable(),
  roomLabel: z.string().nullable(),
  bedNumber: z.string().nullable(),
  sharingType: z.string().nullable(),
  acType: z.string().nullable(),
  monthlyRent: z.number(),
  maintenance: z.number(),
  securityDeposit: z.number(),
  paymentStatus: z.string(),
  occupancyStatus: z.string(),
  documentsNote: z.string().nullable(),
  remarks: z.string().nullable(),
  source: z.string(),
});

type ResidentRow = typeof schema.residents.$inferSelect;
type RoomRow = typeof schema.rooms.$inferSelect;

function toResidentShape(r: ResidentRow, roomsById: Map<number, RoomRow>) {
  return {
    id: r.id,
    residentCode: r.residentCode,
    fullName: r.fullName,
    phone: r.phone,
    altPhone: r.altPhone,
    parentContact: r.parentContact,
    emergencyContact: r.emergencyContact,
    email: r.email,
    joiningDate: r.joiningDate,
    roomId: r.roomId,
    roomLabel: r.roomId != null ? (roomsById.get(r.roomId)?.roomNumber ?? null) : null,
    bedNumber: r.bedNumber,
    sharingType: r.sharingType,
    acType: r.acType,
    monthlyRent: r.monthlyRent,
    maintenance: r.maintenance,
    securityDeposit: r.securityDeposit,
    paymentStatus: r.paymentStatus,
    occupancyStatus: r.occupancyStatus,
    documentsNote: r.documentsNote,
    remarks: r.remarks,
    source: r.source,
  };
}

const rentRecordShape = z.object({
  id: z.number(),
  residentId: z.number(),
  residentName: z.string(),
  phone: z.string().nullable(),
  roomLabel: z.string().nullable(),
  month: z.string(),
  rentAmount: z.number(),
  ebAmount: z.number(),
  maintenanceAmount: z.number(),
  otherCharges: z.number(),
  lateFine: z.number(),
  totalDue: z.number(),
  amountPaid: z.number(),
  pendingBalance: z.number(),
  paymentStatus: z.string(),
  paymentDate: z.string().nullable(),
  paymentMethod: z.string().nullable(),
  transactionRef: z.string().nullable(),
  maintenanceDue: z.string().nullable(),
  remarks: z.string().nullable(),
  source: z.string(),
});

const refundShape = z.object({
  id: z.number(),
  residentId: z.number().nullable(),
  residentName: z.string(),
  phone: z.string().nullable(),
  roomNumber: z.string().nullable(),
  joiningDate: z.string().nullable(),
  vacatingDate: z.string().nullable(),
  securityDeposit: z.number(),
  expectedRefund: z.number().nullable(),
  outstandingDues: z.number(),
  damageCharges: z.number(),
  otherDeductions: z.number(),
  deductionReason: z.string().nullable(),
  finalRefund: z.number(),
  amountRefunded: z.number(),
  pendingRefund: z.number(),
  refundPaymentDate: z.string().nullable(),
  refundMethod: z.string().nullable(),
  transactionRef: z.string().nullable(),
  status: z.string(),
  remarks: z.string().nullable(),
  sourceMonth: z.string().nullable(),
  source: z.string(),
  createdAt: z.string(),
});

type RefundRow = typeof schema.refunds.$inferSelect;

function toRefundShape(r: RefundRow) {
  const computed =
    r.expectedRefund ??
    r.securityDeposit - r.outstandingDues - r.damageCharges - r.otherDeductions;
  const finalRefund = Math.max(0, computed);
  return {
    id: r.id,
    residentId: r.residentId,
    residentName: r.residentName,
    phone: r.phone,
    roomNumber: r.roomNumber,
    joiningDate: r.joiningDate,
    vacatingDate: r.vacatingDate,
    securityDeposit: r.securityDeposit,
    expectedRefund: r.expectedRefund,
    outstandingDues: r.outstandingDues,
    damageCharges: r.damageCharges,
    otherDeductions: r.otherDeductions,
    deductionReason: r.deductionReason,
    finalRefund,
    amountRefunded: r.amountRefunded,
    pendingRefund: Math.max(0, finalRefund - r.amountRefunded),
    refundPaymentDate: r.refundPaymentDate,
    refundMethod: r.refundMethod,
    transactionRef: r.transactionRef,
    status: r.status,
    remarks: r.remarks,
    sourceMonth: r.sourceMonth,
    source: r.source,
    createdAt: r.createdAt.toISOString(),
  };
}

export const Actions = {
  importWorkbook: defineAction({
    description:
      "Imports the owner's SpringHomestays Excel workbook data (bundled parsed copy of ACCOUNTS_SPRINGHOMESTAYS.xlsx) into the CRM database, replacing only previously imported workbook rows.",
    request: z.object({ actorRole: roleEnum.default("Owner") }),
    response: z.object({ summary: importSummaryShape }),
    async handler(ctx, args) {
      const summary = await runImport(ctx, workbookData, args.actorRole);
      return { summary };
    },
  }),

  previewWorkbookUpload: defineAction({
    description:
      "Parses an Excel workbook the owner picked in the CRM (sent as base64) and returns a per-month import summary reconciled against the totals printed on each sheet, without changing any data. The owner confirms against this summary before importing.",
    request: z.object({
      fileName: z.string().trim().min(1).max(200),
      fileBase64: z.string().min(1).max(7_000_000),
      actorRole: roleEnum.default("Owner"),
    }),
    response: z.object({
      fileName: z.string(),
      sheets: z.array(
        z.object({
          sheetName: z.string(),
          month: z.string(),
          residentRows: z.number(),
          vacantRows: z.number(),
          sheetRentTotal: z.number().nullable(),
          computedRentTotal: z.number(),
          sheetEbTotal: z.number().nullable(),
          computedEbTotal: z.number(),
          expenses: z.number(),
          groceries: z.number(),
          refunds: z.number(),
        }),
      ),
      warnings: z.array(z.string()),
      skippedSheets: z.array(z.string()),
      currentMonths: z.array(z.string()),
      totalResidentRows: z.number(),
    }),
    async handler(ctx, args) {
      const parsed = decodeAndParseWorkbook(args.fileName, args.fileBase64);
      const db = ctx.db<typeof schema>();
      const batches = await db
        .select({ month: schema.importBatches.month })
        .from(schema.importBatches)
        .orderBy(asc(schema.importBatches.month));
      const sheets = summarizeWorkbook(parsed.data);
      return {
        fileName: parsed.data.fileName,
        sheets,
        warnings: parsed.warnings,
        skippedSheets: parsed.skippedSheets,
        currentMonths: batches.map((b) => b.month),
        totalResidentRows: sheets.reduce((s, x) => s + x.residentRows, 0),
      };
    },
  }),

  importUploadedWorkbook: defineAction({
    description:
      "Imports an Excel workbook the owner uploaded in the CRM (sent as base64), replacing only previously imported workbook rows; records the family added manually in the CRM are preserved.",
    request: z.object({
      fileName: z.string().trim().min(1).max(200),
      fileBase64: z.string().min(1).max(7_000_000),
      actorRole: roleEnum.default("Owner"),
    }),
    response: z.object({ summary: importSummaryShape }),
    async handler(ctx, args) {
      const parsed = decodeAndParseWorkbook(args.fileName, args.fileBase64);
      if (parsed.data.sheets.length === 0) {
        throw new Error(
          "No monthly sheets with resident rows were found in that file, so nothing was imported. Check that the workbook keeps the same layout: one sheet per month, named like \"January 2027\".",
        );
      }
      const seen = new Set<string>();
      for (const s of parsed.data.sheets) {
        if (seen.has(s.month)) {
          throw new Error(
            `That workbook has more than one sheet for ${s.month}. Keep one sheet per month and upload again — nothing was imported.`,
          );
        }
        seen.add(s.month);
      }
      const summary = await runImport(ctx, parsed.data, args.actorRole);
      return { summary };
    },
  }),

  getImportStatus: defineAction({
    description: "Returns the workbook import reconciliation summary per month.",
    request: z.object({}),
    response: z.object({
      imported: z.boolean(),
      batches: z.array(
        z.object({
          fileName: z.string(),
          sheetName: z.string(),
          month: z.string(),
          sheetRentTotal: z.number().nullable(),
          sheetEbTotal: z.number().nullable(),
          sheetGrandTotal: z.number().nullable(),
          importedRentRecords: z.number(),
          computedRentTotal: z.number(),
          computedEbTotal: z.number(),
          importedAt: z.string(),
        }),
      ),
    }),
    async handler(ctx) {
      const db = ctx.db<typeof schema>();
      const rows = await db
        .select()
        .from(schema.importBatches)
        .orderBy(asc(schema.importBatches.month));
      return {
        imported: rows.length > 0,
        batches: rows.map((b) => ({
          fileName: b.fileName,
          sheetName: b.sheetName,
          month: b.month,
          sheetRentTotal: b.sheetRentTotal,
          sheetEbTotal: b.sheetEbTotal,
          sheetGrandTotal: b.sheetGrandTotal,
          importedRentRecords: b.importedRentRecords,
          computedRentTotal: b.computedRentTotal,
          computedEbTotal: b.computedEbTotal,
          importedAt: b.createdAt.toISOString(),
        })),
      };
    },
  }),

  getDashboard: defineAction({
    description:
      "Returns all dashboard figures for a month (defaults to the latest month with data): summary cards, financial series, occupancy, rent collection, expense breakdown, refunds, upcoming vacating and recent activity.",
    request: z.object({ month: optMonth }),
    response: z.object({
      month: z.string().nullable(),
      availableMonths: z.array(z.string()),
      totalResidents: z.number(),
      occupancyRate: z.number(),
      totalBeds: z.number(),
      occupiedBeds: z.number(),
      availableBeds: z.number(),
      reservedBeds: z.number(),
      maintenanceBeds: z.number(),
      rentCollected: z.number(),
      rentExpected: z.number(),
      pendingRent: z.number(),
      pendingEb: z.number(),
      totalExpenses: z.number(),
      monthlyProfit: z.number(),
      upcomingVacatingCount: z.number(),
      refundsThisMonthCount: z.number(),
      refundsThisMonthAmount: z.number(),
      pendingRefundsCount: z.number(),
      pendingRefundsAmount: z.number(),
      refundsCompletedThisMonth: z.number(),
      financeSeries: z.array(
        z.object({
          month: z.string(),
          revenue: z.number(),
          expenses: z.number(),
          profit: z.number(),
        }),
      ),
      expenseBreakdown: z.array(
        z.object({ category: z.string(), amount: z.number() }),
      ),
      upcomingVacating: z.array(
        z.object({
          id: z.number(),
          residentId: z.number(),
          residentName: z.string(),
          phone: z.string().nullable(),
          roomLabel: z.string().nullable(),
          expectedVacatingDate: z.string(),
          expectedRefund: z.number(),
          status: z.string(),
          remarks: z.string().nullable(),
        }),
      ),
      recentActivity: z.array(
        z.object({
          id: z.number(),
          action: z.string(),
          entityType: z.string(),
          entityLabel: z.string().nullable(),
          detail: z.string().nullable(),
          actorRole: z.string(),
          createdAt: z.string(),
        }),
      ),
    }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const monthRows = await db
        .select({ month: schema.rentRecords.month })
        .from(schema.rentRecords)
        .groupBy(schema.rentRecords.month)
        .orderBy(asc(schema.rentRecords.month));
      const expenseMonths = await db
        .select({ month: schema.expenses.month })
        .from(schema.expenses)
        .groupBy(schema.expenses.month);
      const availableMonths = [
        ...new Set([
          ...monthRows.map((r) => r.month),
          ...expenseMonths.map((r) => r.month),
        ]),
      ].sort();
      const month =
        args.month ??
        availableMonths[availableMonths.length - 1] ??
        null;

      const allResidents = await db.select().from(schema.residents);
      const activeResidents = allResidents.filter(
        (r) => r.occupancyStatus !== "Vacated",
      );
      const allRooms = await db.select().from(schema.rooms);
      const totalBeds = allRooms.reduce((s, r) => s + r.totalBeds, 0);
      const occupiedBeds = allRooms.reduce((s, r) => s + r.occupiedBeds, 0);
      const reservedBeds = allRooms.reduce((s, r) => s + r.reservedBeds, 0);
      const maintenanceBeds = allRooms.reduce(
        (s, r) => s + r.maintenanceBeds,
        0,
      );
      const availableBeds = Math.max(
        0,
        totalBeds - occupiedBeds - reservedBeds - maintenanceBeds,
      );

      const allRent = await db.select().from(schema.rentRecords);
      const allExpenses = await db.select().from(schema.expenses);
      const allGroceries = await db.select().from(schema.groceries);
      const monthRent = month
        ? allRent.filter((r) => r.month === month)
        : [];
      // "Total Residents" = residents billed in the selected month, plus any
      // manually added active residents not yet billed that month.
      const monthResidentIds = new Set(monthRent.map((r) => r.residentId));
      const unbilledActive = allResidents.filter(
        (r) =>
          r.source === "manual" &&
          r.occupancyStatus !== "Vacated" &&
          !monthResidentIds.has(r.id),
      );
      const totalResidents = month
        ? monthResidentIds.size + unbilledActive.length
        : activeResidents.length;
      const rentCollected = monthRent.reduce((s, r) => s + r.amountPaid, 0);
      const rentExpected = monthRent.reduce((s, r) => s + r.totalDue, 0);
      let pendingEb = 0;
      for (const r of monthRent) {
        if (r.paymentStatus === "Paid") continue;
        const rentPart = r.totalDue - r.ebAmount;
        const ebPaid = Math.max(0, r.amountPaid - rentPart);
        pendingEb += Math.max(0, r.ebAmount - ebPaid);
      }
      const monthExpenses =
        (month
          ? allExpenses
              .filter((e) => e.month === month)
              .reduce((s, e) => s + e.amount, 0)
          : 0) +
        (month
          ? allGroceries
              .filter((g) => g.month === month)
              .reduce((s, g) => s + g.price, 0)
          : 0);

      const financeSeries = availableMonths.map((m) => {
        const revenue = allRent
          .filter((r) => r.month === m)
          .reduce((s, r) => s + r.amountPaid, 0);
        const expenses =
          allExpenses
            .filter((e) => e.month === m)
            .reduce((s, e) => s + e.amount, 0) +
          allGroceries
            .filter((g) => g.month === m)
            .reduce((s, g) => s + g.price, 0);
        return { month: m, revenue, expenses, profit: revenue - expenses };
      });

      const breakdownMap = new Map<string, number>();
      if (month) {
        for (const e of allExpenses.filter((e) => e.month === month)) {
          breakdownMap.set(e.category, (breakdownMap.get(e.category) ?? 0) + e.amount);
        }
        const groceryTotal = allGroceries
          .filter((g) => g.month === month)
          .reduce((s, g) => s + g.price, 0);
        if (groceryTotal > 0) {
          breakdownMap.set(
            "Grocery",
            (breakdownMap.get("Grocery") ?? 0) + groceryTotal,
          );
        }
      }
      const expenseBreakdown = [...breakdownMap.entries()]
        .map(([category, amount]) => ({ category, amount }))
        .sort((a, b) => b.amount - a.amount);

      const allRefunds = await db.select().from(schema.refunds);
      const isOpen = (s: string) => s !== "Refunded" && s !== "Cancelled";
      const refundsThisMonth = month
        ? allRefunds.filter(
            (r) =>
              (r.vacatingDate?.startsWith(month) ?? false) ||
              (r.refundPaymentDate?.startsWith(month) ?? false) ||
              r.sourceMonth === month,
          )
        : [];
      const pendingRefunds = allRefunds.filter((r) => isOpen(r.status));
      const refundsCompletedThisMonth = month
        ? allRefunds.filter(
            (r) =>
              r.status === "Refunded" &&
              (r.refundPaymentDate?.startsWith(month) ?? false),
          ).length
        : 0;

      const notices = await db
        .select()
        .from(schema.vacatingNotices)
        .where(
          and(
            sql`${schema.vacatingNotices.status} != 'Vacated'`,
            sql`${schema.vacatingNotices.status} != 'Cancelled Notice'`,
          ),
        )
        .orderBy(asc(schema.vacatingNotices.expectedVacatingDate));
      const residentById = new Map(allResidents.map((r) => [r.id, r]));
      const roomsById = new Map(allRooms.map((r) => [r.id, r]));
      const upcomingVacating = notices.map((n) => {
        const res = residentById.get(n.residentId);
        return {
          id: n.id,
          residentId: n.residentId,
          residentName: res?.fullName ?? "Unknown",
          phone: res?.phone ?? null,
          roomLabel:
            res?.roomId != null
              ? (roomsById.get(res.roomId)?.roomNumber ?? null)
              : null,
          expectedVacatingDate: n.expectedVacatingDate,
          expectedRefund: n.expectedRefund,
          status: n.status,
          remarks: n.remarks,
        };
      });

      const activity = await db
        .select()
        .from(schema.activityLog)
        .orderBy(desc(schema.activityLog.id))
        .limit(12);

      return {
        month,
        availableMonths,
        totalResidents,
        occupancyRate:
          totalBeds > 0 ? Math.round((occupiedBeds / totalBeds) * 100) : 0,
        totalBeds,
        occupiedBeds,
        availableBeds,
        reservedBeds,
        maintenanceBeds,
        rentCollected,
        rentExpected,
        pendingRent: Math.max(0, rentExpected - rentCollected),
        pendingEb,
        totalExpenses: monthExpenses,
        monthlyProfit: rentCollected - monthExpenses,
        upcomingVacatingCount: notices.length,
        refundsThisMonthCount: refundsThisMonth.length,
        refundsThisMonthAmount: refundsThisMonth.reduce(
          (s, r) => s + toRefundShape(r).finalRefund,
          0,
        ),
        pendingRefundsCount: pendingRefunds.length,
        pendingRefundsAmount: pendingRefunds.reduce(
          (s, r) => s + toRefundShape(r).pendingRefund,
          0,
        ),
        refundsCompletedThisMonth,
        financeSeries,
        expenseBreakdown,
        upcomingVacating,
        recentActivity: activity.map((a) => ({
          id: a.id,
          action: a.action,
          entityType: a.entityType,
          entityLabel: a.entityLabel,
          detail: a.detail,
          actorRole: a.actorRole,
          createdAt: a.createdAt.toISOString(),
        })),
      };
    },
  }),

  listResidents: defineAction({
    description: "Lists residents with search and status filters.",
    request: z.object({
      search: z.string().max(100).optional(),
      occupancyStatus: z.string().max(40).optional(),
      paymentStatus: z.string().max(40).optional(),
      roomId: z.number().int().positive().optional(),
    }),
    response: z.object({ residents: z.array(residentShape) }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const rows = await db
        .select()
        .from(schema.residents)
        .orderBy(asc(schema.residents.fullName));
      const rooms = await db.select().from(schema.rooms);
      const roomsById = new Map(rooms.map((r) => [r.id, r]));
      const q = args.search?.trim().toLowerCase();
      const filtered = rows.filter((r) => {
        if (args.occupancyStatus && r.occupancyStatus !== args.occupancyStatus)
          return false;
        if (args.paymentStatus && r.paymentStatus !== args.paymentStatus)
          return false;
        if (args.roomId && r.roomId !== args.roomId) return false;
        if (q) {
          const hay = `${r.fullName} ${r.phone ?? ""} ${r.residentCode}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      });
      return { residents: filtered.map((r) => toResidentShape(r, roomsById)) };
    },
  }),

  getResident: defineAction({
    description:
      "Returns one resident's full profile with rent history, refunds, vacating notices and remarks.",
    request: z.object({ id: z.number().int().positive() }),
    response: z.object({
      resident: residentShape.nullable(),
      rentHistory: z.array(rentRecordShape),
      refunds: z.array(refundShape),
      notices: z.array(
        z.object({
          id: z.number(),
          noticeDate: z.string().nullable(),
          expectedVacatingDate: z.string(),
          reason: z.string().nullable(),
          expectedRefund: z.number(),
          status: z.string(),
          remarks: z.string().nullable(),
        }),
      ),
      remarks: z.array(
        z.object({
          id: z.number(),
          note: z.string(),
          authorRole: z.string(),
          createdAt: z.string(),
        }),
      ),
    }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const rows = await db
        .select()
        .from(schema.residents)
        .where(eq(schema.residents.id, args.id));
      const resident = rows[0];
      if (!resident) {
        return { resident: null, rentHistory: [], refunds: [], notices: [], remarks: [] };
      }
      const rooms = await db.select().from(schema.rooms);
      const roomsById = new Map(rooms.map((r) => [r.id, r]));
      const rent = await db
        .select()
        .from(schema.rentRecords)
        .where(eq(schema.rentRecords.residentId, args.id))
        .orderBy(desc(schema.rentRecords.month));
      const refunds = await db
        .select()
        .from(schema.refunds)
        .where(eq(schema.refunds.residentId, args.id))
        .orderBy(desc(schema.refunds.id));
      const notices = await db
        .select()
        .from(schema.vacatingNotices)
        .where(eq(schema.vacatingNotices.residentId, args.id))
        .orderBy(desc(schema.vacatingNotices.expectedVacatingDate));
      const remarks = await db
        .select()
        .from(schema.remarksLog)
        .where(
          and(
            eq(schema.remarksLog.entityType, "resident"),
            eq(schema.remarksLog.entityId, args.id),
          ),
        )
        .orderBy(desc(schema.remarksLog.id));
      return {
        resident: toResidentShape(resident, roomsById),
        rentHistory: rent.map((r) => ({
          id: r.id,
          residentId: r.residentId,
          residentName: resident.fullName,
          phone: resident.phone,
          roomLabel:
            resident.roomId != null
              ? (roomsById.get(resident.roomId)?.roomNumber ?? null)
              : null,
          month: r.month,
          rentAmount: r.rentAmount,
          ebAmount: r.ebAmount,
          maintenanceAmount: r.maintenanceAmount,
          otherCharges: r.otherCharges,
          lateFine: r.lateFine,
          totalDue: r.totalDue,
          amountPaid: r.amountPaid,
          pendingBalance: Math.max(0, r.totalDue - r.amountPaid),
          paymentStatus: r.paymentStatus,
          paymentDate: r.paymentDate,
          paymentMethod: r.paymentMethod,
          transactionRef: r.transactionRef,
          maintenanceDue: r.maintenanceDue,
          remarks: r.remarks,
          source: r.source,
        })),
        refunds: refunds.map(toRefundShape),
        notices: notices.map((n) => ({
          id: n.id,
          noticeDate: n.noticeDate,
          expectedVacatingDate: n.expectedVacatingDate,
          reason: n.reason,
          expectedRefund: n.expectedRefund,
          status: n.status,
          remarks: n.remarks,
        })),
        remarks: remarks.map((r) => ({
          id: r.id,
          note: r.note,
          authorRole: r.authorRole,
          createdAt: r.createdAt.toISOString(),
        })),
      };
    },
  }),

  saveResident: defineAction({
    description: "Creates or updates a resident record.",
    request: z.object({
      id: z.number().int().positive().optional(),
      fullName: z.string().trim().min(1).max(120),
      phone: z.string().max(20).optional(),
      altPhone: z.string().max(20).optional(),
      parentContact: z.string().max(120).optional(),
      emergencyContact: z.string().max(120).optional(),
      email: z.string().max(120).optional(),
      joiningDate: optDate,
      roomId: z.number().int().positive().optional(),
      bedNumber: z.string().max(20).optional(),
      sharingType: z.string().max(30).optional(),
      acType: z.string().max(10).optional(),
      monthlyRent: money.default(0),
      maintenance: money.default(0),
      securityDeposit: money.default(0),
      paymentStatus: z.string().max(40).default("Pending"),
      occupancyStatus: z.string().max(40).default("Active"),
      documentsNote: z.string().max(500).optional(),
      remarks: z.string().max(1000).optional(),
      actorRole: roleEnum.default("Owner"),
    }),
    response: z.object({ id: z.number() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const values = {
        fullName: args.fullName,
        phone: args.phone || null,
        altPhone: args.altPhone || null,
        parentContact: args.parentContact || null,
        emergencyContact: args.emergencyContact || null,
        email: args.email || null,
        joiningDate: args.joiningDate || null,
        roomId: args.roomId ?? null,
        bedNumber: args.bedNumber || null,
        sharingType: args.sharingType || null,
        acType: args.acType || null,
        monthlyRent: args.monthlyRent,
        maintenance: args.maintenance,
        securityDeposit: args.securityDeposit,
        paymentStatus: args.paymentStatus,
        occupancyStatus: args.occupancyStatus,
        documentsNote: args.documentsNote || null,
        remarks: args.remarks || null,
        updatedAt: new Date(),
      };
      if (args.id) {
        await db
          .update(schema.residents)
          .set(values)
          .where(eq(schema.residents.id, args.id));
        await logActivity(ctx, "edit", "resident", args.fullName, "Resident details updated", args.actorRole);
        ctx.invalidateQueries();
        return { id: args.id };
      }
      const inserted = await db
        .insert(schema.residents)
        .values({ ...values, residentCode: "SH-TMP" })
        .returning({ id: schema.residents.id });
      const id = inserted[0]!.id;
      await db
        .update(schema.residents)
        .set({ residentCode: `SH-${String(id).padStart(3, "0")}` })
        .where(eq(schema.residents.id, id));
      await logActivity(ctx, "add", "resident", args.fullName, "New resident added", args.actorRole);
      ctx.invalidateQueries();
      return { id };
    },
  }),

  deleteResident: defineAction({
    description:
      "Deletes a resident record (with confirmation in the UI). Vacated residents should be kept for history; this is for true duplicates/errors.",
    request: z.object({
      id: z.number().int().positive(),
      actorRole: roleEnum.default("Owner"),
    }),
    response: z.object({ ok: z.literal(true) }),
    async handler(ctx, args): Promise<{ ok: true }> {
      const db = ctx.db<typeof schema>();
      const rows = await db
        .select()
        .from(schema.residents)
        .where(eq(schema.residents.id, args.id));
      const resident = rows[0];
      await db
        .delete(schema.rentRecords)
        .where(eq(schema.rentRecords.residentId, args.id));
      await db
        .delete(schema.vacatingNotices)
        .where(eq(schema.vacatingNotices.residentId, args.id));
      await db.delete(schema.residents).where(eq(schema.residents.id, args.id));
      await logActivity(
        ctx,
        "delete",
        "resident",
        resident?.fullName ?? `#${args.id}`,
        "Resident record deleted",
        args.actorRole,
      );
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  listRooms: defineAction({
    description: "Lists all rooms with bed counts and status.",
    request: z.object({}),
    response: z.object({
      rooms: z.array(
        z.object({
          id: z.number(),
          roomNumber: z.string(),
          block: z.string(),
          floor: z.string().nullable(),
          sharingType: z.string().nullable(),
          acType: z.string().nullable(),
          totalBeds: z.number(),
          occupiedBeds: z.number(),
          vacantBeds: z.number(),
          reservedBeds: z.number(),
          maintenanceBeds: z.number(),
          status: z.string(),
          source: z.string(),
          occupants: z.array(z.string()),
        }),
      ),
    }),
    async handler(ctx) {
      const db = ctx.db<typeof schema>();
      const rooms = await db
        .select()
        .from(schema.rooms)
        .orderBy(asc(schema.rooms.roomNumber));
      const residents = await db.select().from(schema.residents);
      const occupantsByRoom = new Map<number, string[]>();
      for (const r of residents) {
        if (r.roomId != null && r.occupancyStatus !== "Vacated") {
          const list = occupantsByRoom.get(r.roomId) ?? [];
          list.push(r.fullName);
          occupantsByRoom.set(r.roomId, list);
        }
      }
      return {
        rooms: rooms.map((r) => ({
          id: r.id,
          roomNumber: r.roomNumber,
          block: r.block,
          floor: r.floor,
          sharingType: r.sharingType,
          acType: r.acType,
          totalBeds: r.totalBeds,
          occupiedBeds: r.occupiedBeds,
          vacantBeds: Math.max(
            0,
            r.totalBeds - r.occupiedBeds - r.reservedBeds - r.maintenanceBeds,
          ),
          reservedBeds: r.reservedBeds,
          maintenanceBeds: r.maintenanceBeds,
          status: r.status,
          source: r.source,
          occupants: occupantsByRoom.get(r.id) ?? [],
        })),
      };
    },
  }),

  saveRoom: defineAction({
    description: "Creates or updates a room and its bed counts.",
    request: z.object({
      id: z.number().int().positive().optional(),
      roomNumber: z.string().trim().min(1).max(60),
      block: z.string().trim().min(1).max(40),
      floor: z.string().max(20).optional(),
      sharingType: z.string().max(30).optional(),
      acType: z.string().max(10).optional(),
      totalBeds: z.number().int().min(0).max(50).default(0),
      occupiedBeds: z.number().int().min(0).max(50).default(0),
      reservedBeds: z.number().int().min(0).max(50).default(0),
      maintenanceBeds: z.number().int().min(0).max(50).default(0),
      status: z.string().max(30).default("Available"),
      actorRole: roleEnum.default("Owner"),
    }),
    response: z.object({ id: z.number() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const values = {
        roomNumber: args.roomNumber,
        block: args.block,
        floor: args.floor || null,
        sharingType: args.sharingType || null,
        acType: args.acType || null,
        totalBeds: args.totalBeds,
        occupiedBeds: args.occupiedBeds,
        reservedBeds: args.reservedBeds,
        maintenanceBeds: args.maintenanceBeds,
        status: args.status,
        updatedAt: new Date(),
      };
      if (args.id) {
        await db.update(schema.rooms).set(values).where(eq(schema.rooms.id, args.id));
        await logActivity(ctx, "edit", "room", args.roomNumber, "Room updated", args.actorRole);
        ctx.invalidateQueries();
        return { id: args.id };
      }
      const inserted = await db
        .insert(schema.rooms)
        .values(values)
        .returning({ id: schema.rooms.id });
      await logActivity(ctx, "add", "room", args.roomNumber, "New room added", args.actorRole);
      ctx.invalidateQueries();
      return { id: inserted[0]!.id };
    },
  }),

  deleteRoom: defineAction({
    description: "Deletes a room that has no residents assigned.",
    request: z.object({
      id: z.number().int().positive(),
      actorRole: roleEnum.default("Owner"),
    }),
    response: z.object({ ok: z.literal(true) }),
    async handler(ctx, args): Promise<{ ok: true }> {
      const db = ctx.db<typeof schema>();
      const occupants = await db
        .select()
        .from(schema.residents)
        .where(eq(schema.residents.roomId, args.id));
      if (occupants.length > 0) {
        throw new Error("This room still has residents assigned. Move them first.");
      }
      await db.delete(schema.rooms).where(eq(schema.rooms.id, args.id));
      await logActivity(ctx, "delete", "room", `#${args.id}`, "Room deleted", args.actorRole);
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  listRentRecords: defineAction({
    description: "Lists monthly rent + EB records, filterable by month and payment status.",
    request: z.object({
      month: optMonth,
      paymentStatus: z.string().max(40).optional(),
      search: z.string().max(100).optional(),
    }),
    response: z.object({ records: z.array(rentRecordShape) }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const rows = await db
        .select()
        .from(schema.rentRecords)
        .orderBy(desc(schema.rentRecords.month), asc(schema.rentRecords.id));
      const residents = await db.select().from(schema.residents);
      const rooms = await db.select().from(schema.rooms);
      const residentById = new Map(residents.map((r) => [r.id, r]));
      const roomsById = new Map(rooms.map((r) => [r.id, r]));
      const q = args.search?.trim().toLowerCase();
      const filtered = rows.filter((r) => {
        if (args.month && r.month !== args.month) return false;
        if (args.paymentStatus && r.paymentStatus !== args.paymentStatus)
          return false;
        if (q) {
          const res = residentById.get(r.residentId);
          const hay =
            `${res?.fullName ?? ""} ${res?.phone ?? ""} ${r.transactionRef ?? ""}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      });
      return {
        records: filtered.map((r) => {
          const res = residentById.get(r.residentId);
          return {
            id: r.id,
            residentId: r.residentId,
            residentName: res?.fullName ?? "Unknown",
            phone: res?.phone ?? null,
            roomLabel:
              res?.roomId != null
                ? (roomsById.get(res.roomId)?.roomNumber ?? null)
                : null,
            month: r.month,
            rentAmount: r.rentAmount,
            ebAmount: r.ebAmount,
            maintenanceAmount: r.maintenanceAmount,
            otherCharges: r.otherCharges,
            lateFine: r.lateFine,
            totalDue: r.totalDue,
            amountPaid: r.amountPaid,
            pendingBalance: Math.max(0, r.totalDue - r.amountPaid),
            paymentStatus: r.paymentStatus,
            paymentDate: r.paymentDate,
            paymentMethod: r.paymentMethod,
            transactionRef: r.transactionRef,
            maintenanceDue: r.maintenanceDue,
            remarks: r.remarks,
            source: r.source,
          };
        }),
      };
    },
  }),

  saveRentRecord: defineAction({
    description: "Creates or updates a monthly rent record / payment entry.",
    request: z.object({
      id: z.number().int().positive().optional(),
      residentId: z.number().int().positive(),
      month: z.string().regex(/^\d{4}-\d{2}$/, "Use YYYY-MM"),
      rentAmount: money.default(0),
      ebAmount: money.default(0),
      maintenanceAmount: money.default(0),
      otherCharges: money.default(0),
      lateFine: money.default(0),
      amountPaid: money.default(0),
      paymentStatus: z.string().max(40).default("Pending"),
      paymentDate: optDate,
      paymentMethod: z.string().max(40).optional(),
      transactionRef: z.string().max(80).optional(),
      remarks: z.string().max(1000).optional(),
      actorRole: roleEnum.default("Owner"),
    }),
    response: z.object({ id: z.number() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const totalDue =
        args.rentAmount +
        args.ebAmount +
        args.maintenanceAmount +
        args.otherCharges +
        args.lateFine;
      const values = {
        residentId: args.residentId,
        month: args.month,
        rentAmount: args.rentAmount,
        ebAmount: args.ebAmount,
        maintenanceAmount: args.maintenanceAmount,
        otherCharges: args.otherCharges,
        lateFine: args.lateFine,
        totalDue,
        amountPaid: args.amountPaid,
        paymentStatus: args.paymentStatus,
        paymentDate: args.paymentDate || null,
        paymentMethod: args.paymentMethod || null,
        transactionRef: args.transactionRef || null,
        remarks: args.remarks || null,
        updatedAt: new Date(),
      };
      const resident = (
        await db
          .select()
          .from(schema.residents)
          .where(eq(schema.residents.id, args.residentId))
      )[0];
      if (args.id) {
        await db
          .update(schema.rentRecords)
          .set(values)
          .where(eq(schema.rentRecords.id, args.id));
        await logActivity(ctx, "payment", "rent", resident?.fullName ?? null, `Rent record for ${args.month} updated`, args.actorRole);
        ctx.invalidateQueries();
        return { id: args.id };
      }
      const inserted = await db
        .insert(schema.rentRecords)
        .values(values)
        .returning({ id: schema.rentRecords.id });
      await logActivity(ctx, "payment", "rent", resident?.fullName ?? null, `Rent record added for ${args.month}`, args.actorRole);
      ctx.invalidateQueries();
      return { id: inserted[0]!.id };
    },
  }),

  deleteRentRecord: defineAction({
    description: "Deletes a rent record.",
    request: z.object({
      id: z.number().int().positive(),
      actorRole: roleEnum.default("Owner"),
    }),
    response: z.object({ ok: z.literal(true) }),
    async handler(ctx, args): Promise<{ ok: true }> {
      const db = ctx.db<typeof schema>();
      await db.delete(schema.rentRecords).where(eq(schema.rentRecords.id, args.id));
      await logActivity(ctx, "delete", "rent", `#${args.id}`, "Rent record deleted", args.actorRole);
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  listEbBills: defineAction({
    description: "Lists standalone EB (electricity) bills by building and month.",
    request: z.object({ month: optMonth }),
    response: z.object({
      bills: z.array(
        z.object({
          id: z.number(),
          building: z.string(),
          billMonth: z.string(),
          previousReading: z.number().nullable(),
          currentReading: z.number().nullable(),
          unitsConsumed: z.number().nullable(),
          billAmount: z.number(),
          amountPaid: z.number(),
          pendingAmount: z.number(),
          paymentStatus: z.string(),
          paymentDate: z.string().nullable(),
          remarks: z.string().nullable(),
          source: z.string(),
        }),
      ),
      residentEb: z.array(rentRecordShape),
    }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const rows = await db
        .select()
        .from(schema.ebBills)
        .orderBy(desc(schema.ebBills.billMonth));
      const filtered = args.month
        ? rows.filter((b) => b.billMonth === args.month)
        : rows;
      // Resident-level EB comes from the monthly rent records.
      const rent = await ctx.db<typeof schema>()
        .select()
        .from(schema.rentRecords)
        .orderBy(desc(schema.rentRecords.month));
      const residents = await db.select().from(schema.residents);
      const rooms = await db.select().from(schema.rooms);
      const residentById = new Map(residents.map((r) => [r.id, r]));
      const roomsById = new Map(rooms.map((r) => [r.id, r]));
      const residentEb = rent
        .filter((r) => !args.month || r.month === args.month)
        .filter((r) => r.ebAmount > 0 || r.paymentStatus !== "Paid")
        .map((r) => {
          const res = residentById.get(r.residentId);
          return {
            id: r.id,
            residentId: r.residentId,
            residentName: res?.fullName ?? "Unknown",
            phone: res?.phone ?? null,
            roomLabel:
              res?.roomId != null
                ? (roomsById.get(res.roomId)?.roomNumber ?? null)
                : null,
            month: r.month,
            rentAmount: r.rentAmount,
            ebAmount: r.ebAmount,
            maintenanceAmount: r.maintenanceAmount,
            otherCharges: r.otherCharges,
            lateFine: r.lateFine,
            totalDue: r.totalDue,
            amountPaid: r.amountPaid,
            pendingBalance: Math.max(0, r.totalDue - r.amountPaid),
            paymentStatus: r.paymentStatus,
            paymentDate: r.paymentDate,
            paymentMethod: r.paymentMethod,
            transactionRef: r.transactionRef,
            maintenanceDue: r.maintenanceDue,
            remarks: r.remarks,
            source: r.source,
          };
        });
      return {
        bills: filtered.map((b) => ({
          id: b.id,
          building: b.building,
          billMonth: b.billMonth,
          previousReading: b.previousReading,
          currentReading: b.currentReading,
          unitsConsumed: b.unitsConsumed,
          billAmount: b.billAmount,
          amountPaid: b.amountPaid,
          pendingAmount: Math.max(0, b.billAmount - b.amountPaid),
          paymentStatus: b.paymentStatus,
          paymentDate: b.paymentDate,
          remarks: b.remarks,
          source: b.source,
        })),
        residentEb,
      };
    },
  }),

  saveEbBill: defineAction({
    description: "Creates or updates a standalone EB bill.",
    request: z.object({
      id: z.number().int().positive().optional(),
      building: z.string().trim().min(1).max(80),
      billMonth: z.string().regex(/^\d{4}-\d{2}$/, "Use YYYY-MM"),
      previousReading: z.number().min(0).max(10_000_000).optional(),
      currentReading: z.number().min(0).max(10_000_000).optional(),
      billAmount: money.default(0),
      amountPaid: money.default(0),
      paymentStatus: z.string().max(40).default("Pending"),
      paymentDate: optDate,
      remarks: z.string().max(1000).optional(),
      actorRole: roleEnum.default("Owner"),
    }),
    response: z.object({ id: z.number() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const units =
        args.previousReading != null && args.currentReading != null
          ? Math.max(0, args.currentReading - args.previousReading)
          : null;
      const values = {
        building: args.building,
        billMonth: args.billMonth,
        previousReading: args.previousReading ?? null,
        currentReading: args.currentReading ?? null,
        unitsConsumed: units,
        billAmount: args.billAmount,
        amountPaid: args.amountPaid,
        paymentStatus: args.paymentStatus,
        paymentDate: args.paymentDate || null,
        remarks: args.remarks || null,
        updatedAt: new Date(),
      };
      if (args.id) {
        await db.update(schema.ebBills).set(values).where(eq(schema.ebBills.id, args.id));
        await logActivity(ctx, "edit", "eb", args.building, `EB bill ${args.billMonth} updated`, args.actorRole);
        ctx.invalidateQueries();
        return { id: args.id };
      }
      const inserted = await db
        .insert(schema.ebBills)
        .values(values)
        .returning({ id: schema.ebBills.id });
      await logActivity(ctx, "add", "eb", args.building, `EB bill added for ${args.billMonth}`, args.actorRole);
      ctx.invalidateQueries();
      return { id: inserted[0]!.id };
    },
  }),

  deleteEbBill: defineAction({
    description: "Deletes a standalone EB bill.",
    request: z.object({
      id: z.number().int().positive(),
      actorRole: roleEnum.default("Owner"),
    }),
    response: z.object({ ok: z.literal(true) }),
    async handler(ctx, args): Promise<{ ok: true }> {
      const db = ctx.db<typeof schema>();
      await db.delete(schema.ebBills).where(eq(schema.ebBills.id, args.id));
      await logActivity(ctx, "delete", "eb", `#${args.id}`, "EB bill deleted", args.actorRole);
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  listRefunds: defineAction({
    description: "Lists refund records with status/search filters.",
    request: z.object({
      status: z.string().max(40).optional(),
      search: z.string().max(100).optional(),
      month: optMonth,
    }),
    response: z.object({ refunds: z.array(refundShape) }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const rows = await db
        .select()
        .from(schema.refunds)
        .orderBy(desc(schema.refunds.id));
      const q = args.search?.trim().toLowerCase();
      const filtered = rows.filter((r) => {
        if (args.status && r.status !== args.status) return false;
        if (
          args.month &&
          !(r.vacatingDate?.startsWith(args.month) ?? false) &&
          !(r.refundPaymentDate?.startsWith(args.month) ?? false) &&
          r.sourceMonth !== args.month
        )
          return false;
        if (q) {
          const hay =
            `${r.residentName} ${r.phone ?? ""} ${r.roomNumber ?? ""}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      });
      return { refunds: filtered.map(toRefundShape) };
    },
  }),

  saveRefund: defineAction({
    description:
      "Creates or updates a refund record. Final refund = security deposit (or the stated expected refund) minus dues, damage and approved deductions.",
    request: z.object({
      id: z.number().int().positive().optional(),
      residentId: z.number().int().positive().optional(),
      residentName: z.string().trim().min(1).max(120),
      phone: z.string().max(20).optional(),
      roomNumber: z.string().max(60).optional(),
      joiningDate: optDate,
      vacatingDate: optDate,
      securityDeposit: money.default(0),
      expectedRefund: money.optional(),
      outstandingDues: money.default(0),
      damageCharges: money.default(0),
      otherDeductions: money.default(0),
      deductionReason: z.string().max(500).optional(),
      amountRefunded: money.default(0),
      refundPaymentDate: optDate,
      refundMethod: z.string().max(40).optional(),
      transactionRef: z.string().max(80).optional(),
      status: z.string().max(40).default("Refund Pending"),
      remarks: z.string().max(1000).optional(),
      actorRole: roleEnum.default("Owner"),
    }),
    response: z.object({ id: z.number() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const values = {
        residentId: args.residentId ?? null,
        residentName: args.residentName,
        phone: args.phone || null,
        roomNumber: args.roomNumber || null,
        joiningDate: args.joiningDate || null,
        vacatingDate: args.vacatingDate || null,
        securityDeposit: args.securityDeposit,
        expectedRefund: args.expectedRefund ?? null,
        outstandingDues: args.outstandingDues,
        damageCharges: args.damageCharges,
        otherDeductions: args.otherDeductions,
        deductionReason: args.deductionReason || null,
        amountRefunded: args.amountRefunded,
        refundPaymentDate: args.refundPaymentDate || null,
        refundMethod: args.refundMethod || null,
        transactionRef: args.transactionRef || null,
        status: args.status,
        remarks: args.remarks || null,
        updatedAt: new Date(),
      };
      if (args.id) {
        await db.update(schema.refunds).set(values).where(eq(schema.refunds.id, args.id));
        await logActivity(ctx, "refund", "refund", args.residentName, `Refund updated (${args.status})`, args.actorRole);
        ctx.invalidateQueries();
        return { id: args.id };
      }
      const inserted = await db
        .insert(schema.refunds)
        .values(values)
        .returning({ id: schema.refunds.id });
      await logActivity(ctx, "refund", "refund", args.residentName, "Refund record created", args.actorRole);
      ctx.invalidateQueries();
      return { id: inserted[0]!.id };
    },
  }),

  deleteRefund: defineAction({
    description: "Deletes a refund record.",
    request: z.object({
      id: z.number().int().positive(),
      actorRole: roleEnum.default("Owner"),
    }),
    response: z.object({ ok: z.literal(true) }),
    async handler(ctx, args): Promise<{ ok: true }> {
      const db = ctx.db<typeof schema>();
      await db.delete(schema.refunds).where(eq(schema.refunds.id, args.id));
      await logActivity(ctx, "delete", "refund", `#${args.id}`, "Refund record deleted", args.actorRole);
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  listVacating: defineAction({
    description: "Lists vacating notices joined with resident details.",
    request: z.object({ includeClosed: z.boolean().default(false) }),
    response: z.object({
      notices: z.array(
        z.object({
          id: z.number(),
          residentId: z.number(),
          residentName: z.string(),
          phone: z.string().nullable(),
          roomLabel: z.string().nullable(),
          bedNumber: z.string().nullable(),
          joiningDate: z.string().nullable(),
          monthlyRent: z.number(),
          securityDeposit: z.number(),
          noticeDate: z.string().nullable(),
          expectedVacatingDate: z.string(),
          reason: z.string().nullable(),
          expectedRefund: z.number(),
          status: z.string(),
          remarks: z.string().nullable(),
        }),
      ),
    }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const rows = await db
        .select()
        .from(schema.vacatingNotices)
        .orderBy(asc(schema.vacatingNotices.expectedVacatingDate));
      const residents = await db.select().from(schema.residents);
      const rooms = await db.select().from(schema.rooms);
      const residentById = new Map(residents.map((r) => [r.id, r]));
      const roomsById = new Map(rooms.map((r) => [r.id, r]));
      const filtered = args.includeClosed
        ? rows
        : rows.filter(
            (n) => n.status !== "Vacated" && n.status !== "Cancelled Notice",
          );
      return {
        notices: filtered.map((n) => {
          const res = residentById.get(n.residentId);
          return {
            id: n.id,
            residentId: n.residentId,
            residentName: res?.fullName ?? "Unknown",
            phone: res?.phone ?? null,
            roomLabel:
              res?.roomId != null
                ? (roomsById.get(res.roomId)?.roomNumber ?? null)
                : null,
            bedNumber: res?.bedNumber ?? null,
            joiningDate: res?.joiningDate ?? null,
            monthlyRent: res?.monthlyRent ?? 0,
            securityDeposit: res?.securityDeposit ?? 0,
            noticeDate: n.noticeDate,
            expectedVacatingDate: n.expectedVacatingDate,
            reason: n.reason,
            expectedRefund: n.expectedRefund,
            status: n.status,
            remarks: n.remarks,
          };
        }),
      };
    },
  }),

  saveVacatingNotice: defineAction({
    description: "Creates or updates a vacating notice for a resident.",
    request: z.object({
      id: z.number().int().positive().optional(),
      residentId: z.number().int().positive(),
      noticeDate: optDate,
      expectedVacatingDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD"),
      reason: z.string().max(300).optional(),
      expectedRefund: money.default(0),
      status: z.string().max(40).default("Notice Received"),
      remarks: z.string().max(1000).optional(),
      actorRole: roleEnum.default("Owner"),
    }),
    response: z.object({ id: z.number() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const values = {
        residentId: args.residentId,
        noticeDate: args.noticeDate || null,
        expectedVacatingDate: args.expectedVacatingDate,
        reason: args.reason || null,
        expectedRefund: args.expectedRefund,
        status: args.status,
        remarks: args.remarks || null,
        updatedAt: new Date(),
      };
      const resident = (
        await db
          .select()
          .from(schema.residents)
          .where(eq(schema.residents.id, args.residentId))
      )[0];
      if (args.id) {
        await db
          .update(schema.vacatingNotices)
          .set(values)
          .where(eq(schema.vacatingNotices.id, args.id));
        await logActivity(ctx, "vacating", "vacating", resident?.fullName ?? null, `Vacating notice updated (${args.status})`, args.actorRole);
        ctx.invalidateQueries();
        return { id: args.id };
      }
      const inserted = await db
        .insert(schema.vacatingNotices)
        .values(values)
        .returning({ id: schema.vacatingNotices.id });
      if (resident && resident.occupancyStatus === "Active") {
        await db
          .update(schema.residents)
          .set({ occupancyStatus: "Notice Given", updatedAt: new Date() })
          .where(eq(schema.residents.id, args.residentId));
      }
      await logActivity(ctx, "vacating", "vacating", resident?.fullName ?? null, `Vacating notice recorded for ${args.expectedVacatingDate}`, args.actorRole);
      ctx.invalidateQueries();
      return { id: inserted[0]!.id };
    },
  }),

  markVacated: defineAction({
    description:
      "Marks a resident as vacated: frees the bed, keeps the full history, and creates a refund record from their security deposit if none exists.",
    request: z.object({
      noticeId: z.number().int().positive(),
      actorRole: roleEnum.default("Owner"),
    }),
    response: z.object({ ok: z.literal(true), refundId: z.number().nullable() }),
    async handler(
      ctx,
      args,
    ): Promise<{ ok: true; refundId: number | null }> {
      const db = ctx.db<typeof schema>();
      const notice = (
        await db
          .select()
          .from(schema.vacatingNotices)
          .where(eq(schema.vacatingNotices.id, args.noticeId))
      )[0];
      if (!notice) throw new Error("Vacating notice not found.");
      const resident = (
        await db
          .select()
          .from(schema.residents)
          .where(eq(schema.residents.id, notice.residentId))
      )[0];
      await db
        .update(schema.vacatingNotices)
        .set({ status: "Vacated", updatedAt: new Date() })
        .where(eq(schema.vacatingNotices.id, args.noticeId));
      if (resident) {
        await db
          .update(schema.residents)
          .set({ occupancyStatus: "Vacated", updatedAt: new Date() })
          .where(eq(schema.residents.id, resident.id));
        if (resident.roomId != null) {
          const room = (
            await db
              .select()
              .from(schema.rooms)
              .where(eq(schema.rooms.id, resident.roomId))
          )[0];
          if (room && room.occupiedBeds > 0) {
            await db
              .update(schema.rooms)
              .set({
                occupiedBeds: room.occupiedBeds - 1,
                status: "Available",
                updatedAt: new Date(),
              })
              .where(eq(schema.rooms.id, room.id));
          }
        }
      }
      let refundId: number | null = null;
      if (resident) {
        const existing = await db
          .select()
          .from(schema.refunds)
          .where(eq(schema.refunds.residentId, resident.id));
        if (existing.length === 0) {
          const room = resident.roomId != null
            ? (await db.select().from(schema.rooms).where(eq(schema.rooms.id, resident.roomId)))[0]
            : undefined;
          const inserted = await db
            .insert(schema.refunds)
            .values({
              residentId: resident.id,
              residentName: resident.fullName,
              phone: resident.phone,
              roomNumber: room?.roomNumber ?? null,
              joiningDate: resident.joiningDate,
              vacatingDate: notice.expectedVacatingDate,
              securityDeposit: resident.securityDeposit,
              expectedRefund: notice.expectedRefund || null,
              status: "Refund Pending",
              remarks: "Created when resident was marked vacated",
            })
            .returning({ id: schema.refunds.id });
          refundId = inserted[0]?.id ?? null;
        } else {
          refundId = existing[0]?.id ?? null;
        }
      }
      await logActivity(ctx, "vacating", "vacating", resident?.fullName ?? null, "Resident marked as vacated; bed released", args.actorRole);
      ctx.invalidateQueries();
      return { ok: true, refundId };
    },
  }),

  deleteVacatingNotice: defineAction({
    description: "Deletes a vacating notice.",
    request: z.object({
      id: z.number().int().positive(),
      actorRole: roleEnum.default("Owner"),
    }),
    response: z.object({ ok: z.literal(true) }),
    async handler(ctx, args): Promise<{ ok: true }> {
      const db = ctx.db<typeof schema>();
      await db
        .delete(schema.vacatingNotices)
        .where(eq(schema.vacatingNotices.id, args.id));
      await logActivity(ctx, "delete", "vacating", `#${args.id}`, "Vacating notice deleted", args.actorRole);
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  listExpenses: defineAction({
    description: "Lists expenses, filterable by month and category.",
    request: z.object({
      month: optMonth,
      category: z.string().max(60).optional(),
    }),
    response: z.object({
      expenses: z.array(
        z.object({
          id: z.number(),
          expenseDate: z.string(),
          month: z.string(),
          category: z.string(),
          description: z.string(),
          amount: z.number(),
          vendor: z.string().nullable(),
          paymentMethod: z.string().nullable(),
          invoiceRef: z.string().nullable(),
          remarks: z.string().nullable(),
          source: z.string(),
        }),
      ),
      total: z.number(),
    }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const rows = await db
        .select()
        .from(schema.expenses)
        .orderBy(desc(schema.expenses.expenseDate), desc(schema.expenses.id));
      const filtered = rows.filter((e) => {
        if (args.month && e.month !== args.month) return false;
        if (args.category && e.category !== args.category) return false;
        return true;
      });
      return {
        expenses: filtered.map((e) => ({
          id: e.id,
          expenseDate: e.expenseDate,
          month: e.month,
          category: e.category,
          description: e.description,
          amount: e.amount,
          vendor: e.vendor,
          paymentMethod: e.paymentMethod,
          invoiceRef: e.invoiceRef,
          remarks: e.remarks,
          source: e.source,
        })),
        total: filtered.reduce((s, e) => s + e.amount, 0),
      };
    },
  }),

  saveExpense: defineAction({
    description: "Creates or updates an expense record.",
    request: z.object({
      id: z.number().int().positive().optional(),
      expenseDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD"),
      category: z.string().trim().min(1).max(60),
      description: z.string().trim().min(1).max(300),
      amount: money,
      vendor: z.string().max(120).optional(),
      paymentMethod: z.string().max(40).optional(),
      invoiceRef: z.string().max(80).optional(),
      remarks: z.string().max(1000).optional(),
      actorRole: roleEnum.default("Owner"),
    }),
    response: z.object({ id: z.number() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const values = {
        expenseDate: args.expenseDate,
        month: args.expenseDate.slice(0, 7),
        category: args.category,
        description: args.description,
        amount: args.amount,
        vendor: args.vendor || null,
        paymentMethod: args.paymentMethod || null,
        invoiceRef: args.invoiceRef || null,
        remarks: args.remarks || null,
        updatedAt: new Date(),
      };
      if (args.id) {
        await db.update(schema.expenses).set(values).where(eq(schema.expenses.id, args.id));
        await logActivity(ctx, "edit", "expense", args.description, "Expense updated", args.actorRole);
        ctx.invalidateQueries();
        return { id: args.id };
      }
      const inserted = await db
        .insert(schema.expenses)
        .values(values)
        .returning({ id: schema.expenses.id });
      await logActivity(ctx, "add", "expense", args.description, `Expense of ₹${args.amount} added`, args.actorRole);
      ctx.invalidateQueries();
      return { id: inserted[0]!.id };
    },
  }),

  deleteExpense: defineAction({
    description: "Deletes an expense record.",
    request: z.object({
      id: z.number().int().positive(),
      actorRole: roleEnum.default("Owner"),
    }),
    response: z.object({ ok: z.literal(true) }),
    async handler(ctx, args): Promise<{ ok: true }> {
      const db = ctx.db<typeof schema>();
      await db.delete(schema.expenses).where(eq(schema.expenses.id, args.id));
      await logActivity(ctx, "delete", "expense", `#${args.id}`, "Expense deleted", args.actorRole);
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  listGroceries: defineAction({
    description: "Lists grocery purchases, filterable by month.",
    request: z.object({ month: optMonth }),
    response: z.object({
      groceries: z.array(
        z.object({
          id: z.number(),
          purchaseDate: z.string(),
          month: z.string(),
          itemName: z.string(),
          category: z.string(),
          quantity: z.number().nullable(),
          unit: z.string().nullable(),
          price: z.number(),
          shopName: z.string().nullable(),
          paymentStatus: z.string(),
          invoiceRef: z.string().nullable(),
          remarks: z.string().nullable(),
          source: z.string(),
        }),
      ),
      total: z.number(),
      byCategory: z.array(z.object({ category: z.string(), amount: z.number() })),
      byShop: z.array(z.object({ shop: z.string(), amount: z.number() })),
    }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const rows = await db
        .select()
        .from(schema.groceries)
        .orderBy(desc(schema.groceries.purchaseDate), desc(schema.groceries.id));
      const filtered = args.month
        ? rows.filter((g) => g.month === args.month)
        : rows;
      const catMap = new Map<string, number>();
      const shopMap = new Map<string, number>();
      for (const g of filtered) {
        catMap.set(g.category, (catMap.get(g.category) ?? 0) + g.price);
        const shop = g.shopName ?? "Unspecified shop";
        shopMap.set(shop, (shopMap.get(shop) ?? 0) + g.price);
      }
      return {
        groceries: filtered.map((g) => ({
          id: g.id,
          purchaseDate: g.purchaseDate,
          month: g.month,
          itemName: g.itemName,
          category: g.category,
          quantity: g.quantity,
          unit: g.unit,
          price: g.price,
          shopName: g.shopName,
          paymentStatus: g.paymentStatus,
          invoiceRef: g.invoiceRef,
          remarks: g.remarks,
          source: g.source,
        })),
        total: filtered.reduce((s, g) => s + g.price, 0),
        byCategory: [...catMap.entries()].map(([category, amount]) => ({ category, amount })),
        byShop: [...shopMap.entries()].map(([shop, amount]) => ({ shop, amount })),
      };
    },
  }),

  saveGrocery: defineAction({
    description: "Creates or updates a grocery purchase.",
    request: z.object({
      id: z.number().int().positive().optional(),
      purchaseDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD"),
      itemName: z.string().trim().min(1).max(200),
      category: z.string().max(60).default("Other Groceries"),
      quantity: z.number().min(0).max(100000).optional(),
      unit: z.string().max(20).optional(),
      price: money,
      shopName: z.string().max(120).optional(),
      paymentStatus: z.string().max(40).default("Paid"),
      invoiceRef: z.string().max(80).optional(),
      remarks: z.string().max(1000).optional(),
      actorRole: roleEnum.default("Owner"),
    }),
    response: z.object({ id: z.number() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const values = {
        purchaseDate: args.purchaseDate,
        month: args.purchaseDate.slice(0, 7),
        itemName: args.itemName,
        category: args.category,
        quantity: args.quantity ?? null,
        unit: args.unit || null,
        price: args.price,
        shopName: args.shopName || null,
        paymentStatus: args.paymentStatus,
        invoiceRef: args.invoiceRef || null,
        remarks: args.remarks || null,
        updatedAt: new Date(),
      };
      if (args.id) {
        await db.update(schema.groceries).set(values).where(eq(schema.groceries.id, args.id));
        await logActivity(ctx, "edit", "grocery", args.itemName, "Grocery purchase updated", args.actorRole);
        ctx.invalidateQueries();
        return { id: args.id };
      }
      const inserted = await db
        .insert(schema.groceries)
        .values(values)
        .returning({ id: schema.groceries.id });
      await logActivity(ctx, "add", "grocery", args.itemName, `Grocery purchase of ₹${args.price} added`, args.actorRole);
      ctx.invalidateQueries();
      return { id: inserted[0]!.id };
    },
  }),

  deleteGrocery: defineAction({
    description: "Deletes a grocery purchase.",
    request: z.object({
      id: z.number().int().positive(),
      actorRole: roleEnum.default("Owner"),
    }),
    response: z.object({ ok: z.literal(true) }),
    async handler(ctx, args): Promise<{ ok: true }> {
      const db = ctx.db<typeof schema>();
      await db.delete(schema.groceries).where(eq(schema.groceries.id, args.id));
      await logActivity(ctx, "delete", "grocery", `#${args.id}`, "Grocery purchase deleted", args.actorRole);
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  getFinance: defineAction({
    description:
      "Returns the financial overview: monthly and yearly income (collected rent only), expenses, profit, and a separate refund summary. Security deposits and refunds are kept out of operating income/expenses.",
    request: z.object({}),
    response: z.object({
      monthly: z.array(
        z.object({
          month: z.string(),
          income: z.number(),
          expenses: z.number(),
          profit: z.number(),
          expectedRent: z.number(),
          pendingRent: z.number(),
        }),
      ),
      yearly: z.array(
        z.object({
          year: z.string(),
          income: z.number(),
          expenses: z.number(),
          profit: z.number(),
        }),
      ),
      totals: z.object({
        income: z.number(),
        expenses: z.number(),
        profit: z.number(),
      }),
      refundSummary: z.object({
        totalRecords: z.number(),
        pendingCount: z.number(),
        pendingAmount: z.number(),
        refundedAmount: z.number(),
        depositsHeld: z.number(),
      }),
    }),
    async handler(ctx) {
      const db = ctx.db<typeof schema>();
      const rent = await db.select().from(schema.rentRecords);
      const expenses = await db.select().from(schema.expenses);
      const groceries = await db.select().from(schema.groceries);
      const refunds = await db.select().from(schema.refunds);
      const residents = await db.select().from(schema.residents);
      const months = [
        ...new Set([
          ...rent.map((r) => r.month),
          ...expenses.map((e) => e.month),
          ...groceries.map((g) => g.month),
        ]),
      ].sort();
      const monthly = months.map((m) => {
        const monthRent = rent.filter((r) => r.month === m);
        const income = monthRent.reduce((s, r) => s + r.amountPaid, 0);
        const expected = monthRent.reduce((s, r) => s + r.totalDue, 0);
        const exp =
          expenses.filter((e) => e.month === m).reduce((s, e) => s + e.amount, 0) +
          groceries.filter((g) => g.month === m).reduce((s, g) => s + g.price, 0);
        return {
          month: m,
          income,
          expenses: exp,
          profit: income - exp,
          expectedRent: expected,
          pendingRent: Math.max(0, expected - income),
        };
      });
      const yearMap = new Map<string, { income: number; expenses: number }>();
      for (const row of monthly) {
        const y = row.month.slice(0, 4);
        const cur = yearMap.get(y) ?? { income: 0, expenses: 0 };
        cur.income += row.income;
        cur.expenses += row.expenses;
        yearMap.set(y, cur);
      }
      const yearly = [...yearMap.entries()].map(([year, v]) => ({
        year,
        income: v.income,
        expenses: v.expenses,
        profit: v.income - v.expenses,
      }));
      const totals = monthly.reduce(
        (acc, m) => ({
          income: acc.income + m.income,
          expenses: acc.expenses + m.expenses,
          profit: acc.profit + m.profit,
        }),
        { income: 0, expenses: 0, profit: 0 },
      );
      const pending = refunds.filter(
        (r) => r.status !== "Refunded" && r.status !== "Cancelled",
      );
      return {
        monthly,
        yearly,
        totals,
        refundSummary: {
          totalRecords: refunds.length,
          pendingCount: pending.length,
          pendingAmount: pending.reduce(
            (s, r) => s + toRefundShape(r).pendingRefund,
            0,
          ),
          refundedAmount: refunds.reduce((s, r) => s + r.amountRefunded, 0),
          depositsHeld: residents
            .filter((r) => r.occupancyStatus !== "Vacated")
            .reduce((s, r) => s + r.securityDeposit, 0),
        },
      };
    },
  }),

  addRemark: defineAction({
    description: "Adds a timestamped remark/note to any record.",
    request: z.object({
      entityType: z.string().min(1).max(40),
      entityId: z.number().int().min(0),
      note: z.string().trim().min(1).max(2000),
      actorRole: roleEnum.default("Owner"),
    }),
    response: z.object({ id: z.number() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const inserted = await db
        .insert(schema.remarksLog)
        .values({
          entityType: args.entityType,
          entityId: args.entityId,
          note: args.note,
          authorRole: args.actorRole,
        })
        .returning({ id: schema.remarksLog.id });
      ctx.invalidateQueries();
      return { id: inserted[0]!.id };
    },
  }),

  listRemarks: defineAction({
    description: "Lists remarks for a record, newest first.",
    request: z.object({
      entityType: z.string().min(1).max(40),
      entityId: z.number().int().min(0),
    }),
    response: z.object({
      remarks: z.array(
        z.object({
          id: z.number(),
          note: z.string(),
          authorRole: z.string(),
          createdAt: z.string(),
        }),
      ),
    }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const rows = await db
        .select()
        .from(schema.remarksLog)
        .where(
          and(
            eq(schema.remarksLog.entityType, args.entityType),
            eq(schema.remarksLog.entityId, args.entityId),
          ),
        )
        .orderBy(desc(schema.remarksLog.id));
      return {
        remarks: rows.map((r) => ({
          id: r.id,
          note: r.note,
          authorRole: r.authorRole,
          createdAt: r.createdAt.toISOString(),
        })),
      };
    },
  }),

  deleteRemark: defineAction({
    description: "Deletes a remark.",
    request: z.object({
      id: z.number().int().positive(),
      actorRole: roleEnum.default("Owner"),
    }),
    response: z.object({ ok: z.literal(true) }),
    async handler(ctx, args): Promise<{ ok: true }> {
      const db = ctx.db<typeof schema>();
      void args.actorRole;
      await db.delete(schema.remarksLog).where(eq(schema.remarksLog.id, args.id));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  listActivity: defineAction({
    description: "Returns the activity/audit log, newest first.",
    request: z.object({ limit: z.number().int().positive().max(200).default(60) }),
    response: z.object({
      activity: z.array(
        z.object({
          id: z.number(),
          action: z.string(),
          entityType: z.string(),
          entityLabel: z.string().nullable(),
          detail: z.string().nullable(),
          actorRole: z.string(),
          createdAt: z.string(),
        }),
      ),
    }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const rows = await db
        .select()
        .from(schema.activityLog)
        .orderBy(desc(schema.activityLog.id))
        .limit(args.limit);
      return {
        activity: rows.map((a) => ({
          id: a.id,
          action: a.action,
          entityType: a.entityType,
          entityLabel: a.entityLabel,
          detail: a.detail,
          actorRole: a.actorRole,
          createdAt: a.createdAt.toISOString(),
        })),
      };
    },
  }),

  globalSearch: defineAction({
    description:
      "Searches residents, rooms, refunds, vacating notices and payment references.",
    request: z.object({ query: z.string().trim().min(1).max(100) }),
    response: z.object({
      results: z.array(
        z.object({
          type: z.string(),
          id: z.number(),
          label: z.string(),
          sublabel: z.string(),
        }),
      ),
    }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const q = args.query.toLowerCase();
      const results: { type: string; id: number; label: string; sublabel: string }[] = [];
      const residents = await db.select().from(schema.residents);
      const rooms = await db.select().from(schema.rooms);
      const roomsById = new Map(rooms.map((r) => [r.id, r]));
      for (const r of residents) {
        const hay = `${r.fullName} ${r.phone ?? ""} ${r.residentCode}`.toLowerCase();
        if (hay.includes(q)) {
          results.push({
            type: "resident",
            id: r.id,
            label: r.fullName,
            sublabel: `${r.residentCode} · ${roomsById.get(r.roomId ?? -1)?.roomNumber ?? "No room"} · ${r.phone ?? ""}`,
          });
        }
      }
      for (const r of rooms) {
        if (r.roomNumber.toLowerCase().includes(q)) {
          results.push({
            type: "room",
            id: r.id,
            label: r.roomNumber,
            sublabel: `${r.occupiedBeds}/${r.totalBeds} beds occupied`,
          });
        }
      }
      const refunds = await db.select().from(schema.refunds);
      for (const r of refunds) {
        const hay = `${r.residentName} ${r.phone ?? ""} ${r.roomNumber ?? ""}`.toLowerCase();
        if (hay.includes(q)) {
          results.push({
            type: "refund",
            id: r.id,
            label: `Refund — ${r.residentName}`,
            sublabel: `${r.status} · ${r.roomNumber ?? ""}`,
          });
        }
      }
      const rent = await db.select().from(schema.rentRecords);
      const residentById = new Map(residents.map((r) => [r.id, r]));
      for (const r of rent) {
        if (r.transactionRef && r.transactionRef.toLowerCase().includes(q)) {
          results.push({
            type: "rent",
            id: r.id,
            label: `Payment — ${residentById.get(r.residentId)?.fullName ?? "Resident"}`,
            sublabel: `${r.month} · Ref ${r.transactionRef}`,
          });
        }
      }
      return { results: results.slice(0, 30) };
    },
  }),

  getAccessState: defineAction({
    description:
      "Returns the access settings: owner email, whether the initial password must be changed, family accounts and recent login history.",
    request: z.object({}),
    response: z.object({
      ownerEmail: z.string(),
      mustChangePassword: z.boolean(),
      familyAccounts: z.array(
        z.object({
          name: z.string(),
          email: z.string(),
          role: z.string(),
          active: z.boolean(),
        }),
      ),
      loginHistory: z.array(
        z.object({ email: z.string(), role: z.string(), at: z.string(), result: z.string() }),
      ),
    }),
    async handler(ctx) {
      const settings = await ensureSettings(ctx);
      const family = JSON.parse(settings.familyAccountsJson) as {
        name: string;
        email: string;
        role: string;
        active: boolean;
      }[];
      const history = JSON.parse(settings.loginHistoryJson) as {
        email: string;
        role: string;
        at: string;
        result: string;
      }[];
      return {
        ownerEmail: settings.ownerEmail,
        mustChangePassword: settings.mustChangePassword === 1,
        familyAccounts: family.map((f) => ({
          name: f.name,
          email: f.email,
          role: f.role,
          active: f.active,
        })),
        loginHistory: history.slice(-20).reverse(),
      };
    },
  }),

  verifyLogin: defineAction({
    description: "Verifies owner or family account credentials for the in-app access gate and records the login.",
    request: z.object({
      email: z.string().trim().min(3).max(120),
      password: z.string().min(1).max(120),
    }),
    response: z.object({
      ok: z.boolean(),
      role: z.string().nullable(),
      name: z.string().nullable(),
      mustChangePassword: z.boolean(),
    }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const settings = await ensureSettings(ctx);
      const family = JSON.parse(settings.familyAccountsJson) as {
        name: string;
        email: string;
        password: string;
        role: string;
        active: boolean;
      }[];
      let role: string | null = null;
      let name: string | null = null;
      if (
        args.email.toLowerCase() === settings.ownerEmail.toLowerCase() &&
        args.password === settings.ownerPassword
      ) {
        role = "Owner";
        name = "Owner";
      } else {
        const match = family.find(
          (f) =>
            f.active &&
            f.email.toLowerCase() === args.email.toLowerCase() &&
            f.password === args.password,
        );
        if (match) {
          role = match.role;
          name = match.name;
        }
      }
      const history = JSON.parse(settings.loginHistoryJson) as {
        email: string;
        role: string;
        at: string;
        result: string;
      }[];
      history.push({
        email: args.email,
        role: role ?? "—",
        at: new Date().toISOString(),
        result: role ? "Success" : "Failed",
      });
      await db
        .update(schema.appSettings)
        .set({
          loginHistoryJson: JSON.stringify(history.slice(-50)),
          updatedAt: new Date(),
        })
        .where(eq(schema.appSettings.id, 1));
      if (role) {
        await logActivity(ctx, "login", "access", args.email, "Signed in", role);
      }
      return {
        ok: role != null,
        role,
        name,
        mustChangePassword: settings.mustChangePassword === 1 && role === "Owner",
      };
    },
  }),

  changeOwnerPassword: defineAction({
    description: "Changes the owner password after verifying the current one.",
    request: z.object({
      currentPassword: z.string().min(1).max(120),
      newPassword: z.string().min(6).max(120),
    }),
    response: z.object({ ok: z.literal(true) }),
    async handler(ctx, args): Promise<{ ok: true }> {
      const db = ctx.db<typeof schema>();
      const settings = await ensureSettings(ctx);
      if (args.currentPassword !== settings.ownerPassword) {
        throw new Error("Current password is incorrect.");
      }
      await db
        .update(schema.appSettings)
        .set({
          ownerPassword: args.newPassword,
          mustChangePassword: 0,
          updatedAt: new Date(),
        })
        .where(eq(schema.appSettings.id, 1));
      await logActivity(ctx, "edit", "access", settings.ownerEmail, "Owner password changed", "Owner");
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  saveFamilyAccount: defineAction({
    description: "Creates or updates a family member account (name, email, role, active flag, optional password).",
    request: z.object({
      name: z.string().trim().min(1).max(80),
      email: z.string().trim().min(3).max(120),
      password: z.string().min(4).max(120).optional(),
      role: z.enum(["Family Admin", "Family Viewer"]),
      active: z.boolean().default(true),
    }),
    response: z.object({ ok: z.literal(true) }),
    async handler(ctx, args): Promise<{ ok: true }> {
      const db = ctx.db<typeof schema>();
      const settings = await ensureSettings(ctx);
      const family = JSON.parse(settings.familyAccountsJson) as {
        name: string;
        email: string;
        password: string;
        role: string;
        active: boolean;
      }[];
      const idx = family.findIndex(
        (f) => f.email.toLowerCase() === args.email.toLowerCase(),
      );
      if (idx >= 0) {
        const existing = family[idx]!;
        family[idx] = {
          name: args.name,
          email: args.email,
          password: args.password ?? existing.password,
          role: args.role,
          active: args.active,
        };
      } else {
        if (!args.password) throw new Error("Set a password for the new account.");
        family.push({
          name: args.name,
          email: args.email,
          password: args.password,
          role: args.role,
          active: args.active,
        });
      }
      await db
        .update(schema.appSettings)
        .set({ familyAccountsJson: JSON.stringify(family), updatedAt: new Date() })
        .where(eq(schema.appSettings.id, 1));
      await logActivity(ctx, "edit", "access", args.email, `Family account saved (${args.role})`, "Owner");
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  deleteFamilyAccount: defineAction({
    description: "Removes a family member account.",
    request: z.object({ email: z.string().trim().min(3).max(120) }),
    response: z.object({ ok: z.literal(true) }),
    async handler(ctx, args): Promise<{ ok: true }> {
      const db = ctx.db<typeof schema>();
      const settings = await ensureSettings(ctx);
      const family = JSON.parse(settings.familyAccountsJson) as {
        name: string;
        email: string;
        password: string;
        role: string;
        active: boolean;
      }[];
      const next = family.filter(
        (f) => f.email.toLowerCase() !== args.email.toLowerCase(),
      );
      await db
        .update(schema.appSettings)
        .set({ familyAccountsJson: JSON.stringify(next), updatedAt: new Date() })
        .where(eq(schema.appSettings.id, 1));
      await logActivity(ctx, "delete", "access", args.email, "Family account removed", "Owner");
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  exportCsv: defineAction({
    description: "Generates a CSV export of a dataset for download.",
    request: z.object({
      dataset: z.enum([
        "residents",
        "rooms",
        "rent",
        "refunds",
        "vacating",
        "eb",
        "expenses",
        "groceries",
        "finance",
      ]),
      month: optMonth,
    }),
    response: z.object({ filename: z.string(), csv: z.string() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const esc = (v: unknown): string => {
        const t = v == null ? "" : String(v);
        return /[",\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
      };
      const build = (headers: string[], rows: unknown[][]): string =>
        [headers.join(","), ...rows.map((r) => r.map(esc).join(","))].join("\n");
      const suffix = args.month ? `-${args.month}` : "";
      switch (args.dataset) {
        case "residents": {
          const rows = await db.select().from(schema.residents).orderBy(asc(schema.residents.fullName));
          const rooms = await db.select().from(schema.rooms);
          const byId = new Map(rooms.map((r) => [r.id, r]));
          return {
            filename: `springhomestays-residents${suffix}.csv`,
            csv: build(
              ["Resident ID", "Name", "Phone", "Alt Phone", "Email", "Joining Date", "Room", "Bed", "Sharing", "AC", "Monthly Rent", "Maintenance", "Security Deposit", "Payment Status", "Occupancy Status"],
              rows.map((r) => [
                r.residentCode, r.fullName, r.phone, r.altPhone, r.email, r.joiningDate,
                r.roomId != null ? byId.get(r.roomId)?.roomNumber : "", r.bedNumber,
                r.sharingType, r.acType, r.monthlyRent, r.maintenance, r.securityDeposit,
                r.paymentStatus, r.occupancyStatus,
              ]),
            ),
          };
        }
        case "rooms": {
          const rows = await db.select().from(schema.rooms).orderBy(asc(schema.rooms.roomNumber));
          return {
            filename: `springhomestays-rooms${suffix}.csv`,
            csv: build(
              ["Room", "Block", "Floor", "Sharing", "AC", "Total Beds", "Occupied", "Vacant", "Reserved", "Maintenance", "Status"],
              rows.map((r) => [
                r.roomNumber, r.block, r.floor, r.sharingType, r.acType, r.totalBeds,
                r.occupiedBeds,
                Math.max(0, r.totalBeds - r.occupiedBeds - r.reservedBeds - r.maintenanceBeds),
                r.reservedBeds, r.maintenanceBeds, r.status,
              ]),
            ),
          };
        }
        case "rent": {
          let rows = await db.select().from(schema.rentRecords).orderBy(desc(schema.rentRecords.month));
          if (args.month) rows = rows.filter((r) => r.month === args.month);
          const residents = await db.select().from(schema.residents);
          const byId = new Map(residents.map((r) => [r.id, r]));
          return {
            filename: `springhomestays-rent${suffix}.csv`,
            csv: build(
              ["Month", "Resident", "Phone", "Rent", "EB", "Maintenance", "Other Charges", "Late Fine", "Total Due", "Amount Paid", "Pending", "Status", "Payment Date", "Method", "Reference", "Remarks"],
              rows.map((r) => {
                const res = byId.get(r.residentId);
                return [
                  r.month, res?.fullName, res?.phone, r.rentAmount, r.ebAmount,
                  r.maintenanceAmount, r.otherCharges, r.lateFine, r.totalDue,
                  r.amountPaid, Math.max(0, r.totalDue - r.amountPaid), r.paymentStatus,
                  r.paymentDate, r.paymentMethod, r.transactionRef, r.remarks,
                ];
              }),
            ),
          };
        }
        case "refunds": {
          const rows = await db.select().from(schema.refunds).orderBy(desc(schema.refunds.id));
          return {
            filename: `springhomestays-refunds${suffix}.csv`,
            csv: build(
              ["Resident", "Phone", "Room", "Joining", "Vacating", "Security Deposit", "Expected Refund (workbook)", "Outstanding Dues", "Damage", "Other Deductions", "Deduction Reason", "Final Refund", "Refunded", "Pending", "Status", "Refund Date", "Method", "Reference", "Remarks"],
              rows.map((r) => {
                const s = toRefundShape(r);
                return [
                  r.residentName, r.phone, r.roomNumber, r.joiningDate, r.vacatingDate,
                  r.securityDeposit, r.expectedRefund, r.outstandingDues, r.damageCharges,
                  r.otherDeductions, r.deductionReason, s.finalRefund, r.amountRefunded,
                  s.pendingRefund, r.status, r.refundPaymentDate, r.refundMethod,
                  r.transactionRef, r.remarks,
                ];
              }),
            ),
          };
        }
        case "vacating": {
          const rows = await db.select().from(schema.vacatingNotices).orderBy(asc(schema.vacatingNotices.expectedVacatingDate));
          const residents = await db.select().from(schema.residents);
          const byId = new Map(residents.map((r) => [r.id, r]));
          return {
            filename: `springhomestays-vacating${suffix}.csv`,
            csv: build(
              ["Resident", "Phone", "Notice Date", "Expected Vacating", "Reason", "Expected Refund", "Status", "Remarks"],
              rows.map((n) => {
                const res = byId.get(n.residentId);
                return [res?.fullName, res?.phone, n.noticeDate, n.expectedVacatingDate, n.reason, n.expectedRefund, n.status, n.remarks];
              }),
            ),
          };
        }
        case "eb": {
          let rows = await db.select().from(schema.rentRecords).orderBy(desc(schema.rentRecords.month));
          if (args.month) rows = rows.filter((r) => r.month === args.month);
          const residents = await db.select().from(schema.residents);
          const byId = new Map(residents.map((r) => [r.id, r]));
          return {
            filename: `springhomestays-eb${suffix}.csv`,
            csv: build(
              ["Month", "Resident", "Phone", "EB Amount", "Total Due", "Amount Paid", "Status"],
              rows.map((r) => {
                const res = byId.get(r.residentId);
                return [r.month, res?.fullName, res?.phone, r.ebAmount, r.totalDue, r.amountPaid, r.paymentStatus];
              }),
            ),
          };
        }
        case "expenses": {
          let rows = await db.select().from(schema.expenses).orderBy(desc(schema.expenses.expenseDate));
          if (args.month) rows = rows.filter((e) => e.month === args.month);
          return {
            filename: `springhomestays-expenses${suffix}.csv`,
            csv: build(
              ["Date", "Month", "Category", "Description", "Amount", "Vendor", "Method", "Invoice", "Remarks"],
              rows.map((e) => [e.expenseDate, e.month, e.category, e.description, e.amount, e.vendor, e.paymentMethod, e.invoiceRef, e.remarks]),
            ),
          };
        }
        case "groceries": {
          let rows = await db.select().from(schema.groceries).orderBy(desc(schema.groceries.purchaseDate));
          if (args.month) rows = rows.filter((g) => g.month === args.month);
          return {
            filename: `springhomestays-groceries${suffix}.csv`,
            csv: build(
              ["Date", "Month", "Item", "Category", "Quantity", "Unit", "Amount", "Shop", "Payment Status", "Invoice", "Remarks"],
              rows.map((g) => [g.purchaseDate, g.month, g.itemName, g.category, g.quantity, g.unit, g.price, g.shopName, g.paymentStatus, g.invoiceRef, g.remarks]),
            ),
          };
        }
        case "finance": {
          const rent = await db.select().from(schema.rentRecords);
          const expenses = await db.select().from(schema.expenses);
          const groceries = await db.select().from(schema.groceries);
          const months = [...new Set([...rent.map((r) => r.month), ...expenses.map((e) => e.month), ...groceries.map((g) => g.month)])].sort();
          return {
            filename: `springhomestays-finance${suffix}.csv`,
            csv: build(
              ["Month", "Income (Collected Rent)", "Expenses", "Profit", "Expected Rent", "Pending Rent"],
              months.map((m) => {
                const mr = rent.filter((r) => r.month === m);
                const income = mr.reduce((s, r) => s + r.amountPaid, 0);
                const expected = mr.reduce((s, r) => s + r.totalDue, 0);
                const exp =
                  expenses.filter((e) => e.month === m).reduce((s, e) => s + e.amount, 0) +
                  groceries.filter((g) => g.month === m).reduce((s, g) => s + g.price, 0);
                return [m, income, exp, income - exp, expected, Math.max(0, expected - income)];
              }),
            ),
          };
        }
      }
    },
  }),
} satisfies ActionsModule;
