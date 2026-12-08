DROP TABLE IF EXISTS entries;
--> statement-breakpoint
CREATE TABLE residents (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  resident_code TEXT NOT NULL UNIQUE,
  full_name TEXT NOT NULL,
  phone TEXT,
  alt_phone TEXT,
  parent_contact TEXT,
  emergency_contact TEXT,
  email TEXT,
  joining_date TEXT,
  room_id INTEGER,
  bed_number TEXT,
  sharing_type TEXT,
  ac_type TEXT,
  monthly_rent INTEGER NOT NULL DEFAULT 0,
  maintenance INTEGER NOT NULL DEFAULT 0,
  security_deposit INTEGER NOT NULL DEFAULT 0,
  payment_status TEXT NOT NULL DEFAULT 'Pending',
  occupancy_status TEXT NOT NULL DEFAULT 'Active',
  documents_note TEXT,
  remarks TEXT,
  source TEXT NOT NULL DEFAULT 'manual',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE rooms (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  room_number TEXT NOT NULL UNIQUE,
  block TEXT NOT NULL,
  floor TEXT,
  sharing_type TEXT,
  ac_type TEXT,
  total_beds INTEGER NOT NULL DEFAULT 0,
  occupied_beds INTEGER NOT NULL DEFAULT 0,
  reserved_beds INTEGER NOT NULL DEFAULT 0,
  maintenance_beds INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'Available',
  source TEXT NOT NULL DEFAULT 'manual',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE rent_records (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  resident_id INTEGER NOT NULL,
  month TEXT NOT NULL,
  rent_amount INTEGER NOT NULL DEFAULT 0,
  eb_amount INTEGER NOT NULL DEFAULT 0,
  maintenance_amount INTEGER NOT NULL DEFAULT 0,
  other_charges INTEGER NOT NULL DEFAULT 0,
  late_fine INTEGER NOT NULL DEFAULT 0,
  total_due INTEGER NOT NULL DEFAULT 0,
  amount_paid INTEGER NOT NULL DEFAULT 0,
  payment_status TEXT NOT NULL DEFAULT 'Pending',
  payment_date TEXT,
  payment_method TEXT,
  transaction_ref TEXT,
  maintenance_due TEXT,
  remarks TEXT,
  source TEXT NOT NULL DEFAULT 'manual',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE eb_bills (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  building TEXT NOT NULL,
  bill_month TEXT NOT NULL,
  previous_reading REAL,
  current_reading REAL,
  units_consumed REAL,
  bill_amount INTEGER NOT NULL DEFAULT 0,
  amount_paid INTEGER NOT NULL DEFAULT 0,
  payment_status TEXT NOT NULL DEFAULT 'Pending',
  payment_date TEXT,
  remarks TEXT,
  source TEXT NOT NULL DEFAULT 'manual',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE refunds (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  resident_id INTEGER,
  resident_name TEXT NOT NULL,
  phone TEXT,
  room_number TEXT,
  joining_date TEXT,
  vacating_date TEXT,
  security_deposit INTEGER NOT NULL DEFAULT 0,
  expected_refund INTEGER,
  outstanding_dues INTEGER NOT NULL DEFAULT 0,
  damage_charges INTEGER NOT NULL DEFAULT 0,
  other_deductions INTEGER NOT NULL DEFAULT 0,
  deduction_reason TEXT,
  amount_refunded INTEGER NOT NULL DEFAULT 0,
  refund_payment_date TEXT,
  refund_method TEXT,
  transaction_ref TEXT,
  status TEXT NOT NULL DEFAULT 'Refund Pending',
  remarks TEXT,
  source TEXT NOT NULL DEFAULT 'manual',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE vacating_notices (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  resident_id INTEGER NOT NULL,
  notice_date TEXT,
  expected_vacating_date TEXT NOT NULL,
  reason TEXT,
  expected_refund INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'Notice Received',
  remarks TEXT,
  source TEXT NOT NULL DEFAULT 'manual',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE expenses (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  expense_date TEXT NOT NULL,
  month TEXT NOT NULL,
  category TEXT NOT NULL,
  description TEXT NOT NULL,
  amount INTEGER NOT NULL DEFAULT 0,
  vendor TEXT,
  payment_method TEXT,
  invoice_ref TEXT,
  remarks TEXT,
  source TEXT NOT NULL DEFAULT 'manual',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE groceries (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  purchase_date TEXT NOT NULL,
  month TEXT NOT NULL,
  item_name TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'Other Groceries',
  quantity REAL,
  unit TEXT,
  price INTEGER NOT NULL DEFAULT 0,
  shop_name TEXT,
  payment_status TEXT NOT NULL DEFAULT 'Paid',
  invoice_ref TEXT,
  remarks TEXT,
  source TEXT NOT NULL DEFAULT 'manual',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE remarks_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  entity_type TEXT NOT NULL,
  entity_id INTEGER NOT NULL,
  note TEXT NOT NULL,
  author_role TEXT NOT NULL DEFAULT 'Owner',
  created_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE activity_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_label TEXT,
  detail TEXT,
  actor_role TEXT NOT NULL DEFAULT 'Owner',
  created_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE import_batches (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  file_name TEXT NOT NULL,
  sheet_name TEXT NOT NULL,
  month TEXT NOT NULL,
  sheet_rent_total INTEGER,
  sheet_eb_total INTEGER,
  sheet_grand_total INTEGER,
  imported_rent_records INTEGER NOT NULL DEFAULT 0,
  computed_rent_total INTEGER NOT NULL DEFAULT 0,
  computed_eb_total INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE app_settings (
  id INTEGER PRIMARY KEY,
  owner_email TEXT NOT NULL,
  owner_password TEXT NOT NULL,
  must_change_password INTEGER NOT NULL DEFAULT 1,
  family_accounts_json TEXT NOT NULL DEFAULT '[]',
  login_history_json TEXT NOT NULL DEFAULT '[]',
  updated_at INTEGER NOT NULL
);
