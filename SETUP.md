# Setup & Daily Use — SpringHomestays CRM

## 1. Live preview (easiest way to use it)

The CRM already runs as a private Muse web artifact called
"SpringHomestays Management". Open it from your Muse artifacts, sign in,
and use it directly — no installation needed. Your data is stored with the
artifact and stays private to your Muse account.

## 2. Login

- Username: springhomestay@gmail.com
- Initial password: spring@123
- You will be asked to change the password on first login. Do that first.
- Roles: Owner (full access), Family Admin (manage residents, rooms,
  payments, refunds, expenses), Family Viewer (view only — edit controls
  are hidden). The Owner can create/deactivate family accounts in Settings.
- Note: sign-in is an in-app gate inside the private artifact; it does not
  create separate server-side logins per family member.

## 3. Importing a new Excel workbook (no need to contact anyone)

1. Open the CRM → Reports & Data → "Excel workbook import" (Owner only).
2. Pick your updated `.xlsx` file. Keep the same layout as the original:
   same column headings, one sheet per month.
3. The CRM reads it automatically and shows an import summary first:
   per-month residents, vacant beds, rent and EB totals, reconciled against
   the totals printed on each sheet, with warnings for skipped sheets,
   duplicate months, or months missing from the file.
4. Check the summary matches your sheet, then confirm the import.
5. A re-import replaces only workbook rows. Residents, payments, remarks
   and expenses you added manually inside the CRM are kept.
6. "Re-import original workbook" restores the bundled June–December 2026
   file in `data/ACCOUNTS_SPRINGHOMESTAYS.xlsx`.

## 4. Running the source code locally (for a developer)

Requirements: Bun 1.3+ (see `package.json` → `packageManager`).

```bash
bun install
bun run build      # builds server actions and client bundle
bun run typecheck  # type-checks client and server
```

The app is a Muse TypeScript space (see `space.json`): the React client in
`client/`, server actions in `server/src/actions.ts`, schema in
`server/src/schema.ts`, and migrations in `drizzle/`. Deploying it outside
Muse means hosting that client/server pair with a SQLite database created
from the `drizzle/` migrations, seeded from `server/src/workbook-data.ts`
or by importing the workbook through the UI.

## 5. Backup & restore

Reports & Data includes a full backup download (JSON) and CSV exports for
residents, rent, refunds, expenses and other reports. Download a backup
regularly and keep it somewhere safe — it is your restore copy.

## 6. Brand

Deep Emerald Green #065F46, Luxury Gold #D97706, white / premium off-white
background. Original gold tree logo and wordmark are in
`client/src/assets/` (logo-tree.jpg, logo-wordmark.jpg).
