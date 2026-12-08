// Drizzle schema for the SpringHomestays private owner CRM.
//
// All business rows originate either from the owner's uploaded Excel
// workbook (ACCOUNTS_SPRINGHOMESTAYS.xlsx, rows flagged source='workbook')
// or from records the owner/family enter in the app (source='manual').
// Money is stored as integer rupees. Months are 'YYYY-MM' keys.

import { integer, real, sqliteTable, text } from "drizzle-orm/sqlite-core";

export const residents = sqliteTable("residents", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  residentCode: text("resident_code").notNull().unique(),
  fullName: text("full_name").notNull(),
  phone: text("phone"),
  altPhone: text("alt_phone"),
  parentContact: text("parent_contact"),
  emergencyContact: text("emergency_contact"),
  email: text("email"),
  joiningDate: text("joining_date"), // ISO date, exactly as recorded
  roomId: integer("room_id"),
  bedNumber: text("bed_number"),
  sharingType: text("sharing_type"), // '2 Sharing' | '3 Sharing' | ...
  acType: text("ac_type"), // 'AC' | 'Non-AC'
  monthlyRent: integer("monthly_rent").notNull().default(0),
  maintenance: integer("maintenance").notNull().default(0),
  securityDeposit: integer("security_deposit").notNull().default(0),
  paymentStatus: text("payment_status").notNull().default("Pending"),
  occupancyStatus: text("occupancy_status").notNull().default("Active"), // Active | Notice Given | Vacated
  documentsNote: text("documents_note"),
  remarks: text("remarks"),
  source: text("source").notNull().default("manual"),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

export const rooms = sqliteTable("rooms", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  roomNumber: text("room_number").notNull().unique(), // e.g. '1A · Room 1'
  block: text("block").notNull(),
  floor: text("floor"),
  sharingType: text("sharing_type"),
  acType: text("ac_type"),
  totalBeds: integer("total_beds").notNull().default(0),
  occupiedBeds: integer("occupied_beds").notNull().default(0),
  reservedBeds: integer("reserved_beds").notNull().default(0),
  maintenanceBeds: integer("maintenance_beds").notNull().default(0),
  status: text("status").notNull().default("Available"), // Available | Full | Maintenance
  source: text("source").notNull().default("manual"),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

// One row per resident per month: the rent + EB bill line from the workbook,
// or a manually created monthly charge.
export const rentRecords = sqliteTable("rent_records", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  residentId: integer("resident_id").notNull(),
  month: text("month").notNull(), // 'YYYY-MM'
  rentAmount: integer("rent_amount").notNull().default(0),
  ebAmount: integer("eb_amount").notNull().default(0),
  maintenanceAmount: integer("maintenance_amount").notNull().default(0),
  otherCharges: integer("other_charges").notNull().default(0),
  lateFine: integer("late_fine").notNull().default(0),
  totalDue: integer("total_due").notNull().default(0),
  amountPaid: integer("amount_paid").notNull().default(0),
  paymentStatus: text("payment_status").notNull().default("Pending"), // Paid | Partially Paid | Pending | Overdue
  paymentDate: text("payment_date"),
  paymentMethod: text("payment_method"),
  transactionRef: text("transaction_ref"),
  maintenanceDue: text("maintenance_due"), // workbook 'MAINTENANCE DUE' cell, verbatim
  remarks: text("remarks"),
  source: text("source").notNull().default("manual"),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

// Standalone EB (electricity bill) records per building/block and month.
export const ebBills = sqliteTable("eb_bills", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  building: text("building").notNull(),
  billMonth: text("bill_month").notNull(), // 'YYYY-MM'
  previousReading: real("previous_reading"),
  currentReading: real("current_reading"),
  unitsConsumed: real("units_consumed"),
  billAmount: integer("bill_amount").notNull().default(0),
  amountPaid: integer("amount_paid").notNull().default(0),
  paymentStatus: text("payment_status").notNull().default("Pending"),
  paymentDate: text("payment_date"),
  remarks: text("remarks"),
  source: text("source").notNull().default("manual"),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

export const refunds = sqliteTable("refunds", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  residentId: integer("resident_id"),
  residentName: text("resident_name").notNull(),
  phone: text("phone"),
  roomNumber: text("room_number"),
  joiningDate: text("joining_date"),
  vacatingDate: text("vacating_date"),
  securityDeposit: integer("security_deposit").notNull().default(0),
  expectedRefund: integer("expected_refund"), // figure stated in the source record, when known
  outstandingDues: integer("outstanding_dues").notNull().default(0),
  damageCharges: integer("damage_charges").notNull().default(0),
  otherDeductions: integer("other_deductions").notNull().default(0),
  deductionReason: text("deduction_reason"),
  amountRefunded: integer("amount_refunded").notNull().default(0),
  refundPaymentDate: text("refund_payment_date"),
  refundMethod: text("refund_method"),
  transactionRef: text("transaction_ref"),
  status: text("status").notNull().default("Refund Pending"),
  remarks: text("remarks"),
  sourceMonth: text("source_month"), // workbook sheet month the refund was noted in
  source: text("source").notNull().default("manual"),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

export const vacatingNotices = sqliteTable("vacating_notices", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  residentId: integer("resident_id").notNull(),
  noticeDate: text("notice_date"),
  expectedVacatingDate: text("expected_vacating_date").notNull(),
  reason: text("reason"),
  expectedRefund: integer("expected_refund").notNull().default(0),
  status: text("status").notNull().default("Notice Received"),
  remarks: text("remarks"),
  source: text("source").notNull().default("manual"),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

export const expenses = sqliteTable("expenses", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  expenseDate: text("expense_date").notNull(), // ISO date
  month: text("month").notNull(), // 'YYYY-MM'
  category: text("category").notNull(),
  description: text("description").notNull(),
  amount: integer("amount").notNull().default(0),
  vendor: text("vendor"),
  paymentMethod: text("payment_method"),
  invoiceRef: text("invoice_ref"),
  remarks: text("remarks"),
  source: text("source").notNull().default("manual"),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

export const groceries = sqliteTable("groceries", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  purchaseDate: text("purchase_date").notNull(),
  month: text("month").notNull(),
  itemName: text("item_name").notNull(),
  category: text("category").notNull().default("Other Groceries"),
  quantity: real("quantity"),
  unit: text("unit"),
  price: integer("price").notNull().default(0), // total amount for the line
  shopName: text("shop_name"),
  paymentStatus: text("payment_status").notNull().default("Paid"),
  invoiceRef: text("invoice_ref"),
  remarks: text("remarks"),
  source: text("source").notNull().default("manual"),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

// Timestamped notes attached to any record (resident, refund, rent, ...).
export const remarksLog = sqliteTable("remarks_log", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  entityType: text("entity_type").notNull(),
  entityId: integer("entity_id").notNull(),
  note: text("note").notNull(),
  authorRole: text("author_role").notNull().default("Owner"),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

export const activityLog = sqliteTable("activity_log", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  action: text("action").notNull(),
  entityType: text("entity_type").notNull(),
  entityLabel: text("entity_label"),
  detail: text("detail"),
  actorRole: text("actor_role").notNull().default("Owner"),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

// Totals exactly as printed on each workbook sheet, for reconciliation.
export const importBatches = sqliteTable("import_batches", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  fileName: text("file_name").notNull(),
  sheetName: text("sheet_name").notNull(),
  month: text("month").notNull(),
  sheetRentTotal: integer("sheet_rent_total"),
  sheetEbTotal: integer("sheet_eb_total"),
  sheetGrandTotal: integer("sheet_grand_total"),
  importedRentRecords: integer("imported_rent_records").notNull().default(0),
  computedRentTotal: integer("computed_rent_total").notNull().default(0),
  computedEbTotal: integer("computed_eb_total").notNull().default(0),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

// Single-row app settings: access gate + family accounts metadata.
export const appSettings = sqliteTable("app_settings", {
  id: integer("id").primaryKey(),
  ownerEmail: text("owner_email").notNull(),
  ownerPassword: text("owner_password").notNull(),
  mustChangePassword: integer("must_change_password").notNull().default(1),
  familyAccountsJson: text("family_accounts_json").notNull().default("[]"),
  loginHistoryJson: text("login_history_json").notNull().default("[]"),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});
