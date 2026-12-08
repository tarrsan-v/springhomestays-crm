# SpringHomestays — Private Owner Management CRM

SpringHomestays Management, Chennai, Tamil Nadu. Established 2016.
Tagline: Better Place to Call Home.

A private, owner-operated CRM for the property owner and authorised family
members only. Not an ERP, not a SaaS product, not a public-facing app.

## What is in this ZIP

- `client/` — React frontend source (`client/src/`) plus the built preview
  bundle in `client/dist/` (open via the live preview; see SETUP.md).
- `server/` — Server actions and database schema (`server/src/`), with the
  built server bundle in `server/dist/`.
- `drizzle/` — Database migrations (SQL) that create all CRM tables.
- `data/` — Your original workbook `ACCOUNTS_SPRINGHOMESTAYS.xlsx` and the
  parsed workbook-import JSON used to seed the CRM (June–December 2026).
- `preview/dashboard-preview.png` — Screenshot of the live CRM dashboard.
- `package.json`, `bun.lock`, `bunfig.toml`, `tsconfig.base.json` — project
  configuration and locked dependencies.
- `space.json` — The Muse web-artifact definition for the live preview.
- `DATA-PLAN.md` — How the workbook data was mapped into the CRM.
- `SETUP.md` — Setup, login, Excel import and backup instructions.

## Modules

Dashboard (summary cards, financial overview, occupancy, rent collection,
expense breakdown, refund overview, upcoming vacating, recent activity),
Residents, Rooms & Vacancy, Rent (with printable receipts), EB Bills,
Refunds, Upcoming Vacating, Expenses, Groceries, Finance, Reports & Data,
Settings / family user management, global search, remarks and activity log.

## Your data

Imported from your workbook exactly as written: 284 monthly rent/EB records,
June–December 2026, 53 residents across 17 rooms, plus expenses, grocery
lines and refund records found in the sheets. January 2027 was empty in the
workbook. The workbook has no security-deposit column, so deposit fields
start at ₹0 and need to be filled in inside the CRM for refund calculations.
One October row has a blank name in the workbook itself; it was imported as
"Name not recorded in workbook" so you can correct it in Residents.

All amounts are in Indian Rupees (₹). Refundable security deposits are
tracked separately from rent and business income, and refunds are not
counted as normal operating expenses.
