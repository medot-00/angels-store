# Angels store system

Stock, sales and accounts for the Angels store: items with sizes and colours, QR labels, phone-camera
scanning, selling, stocktake, costs, exchange rate, reports and staff permissions. Arabic, works on phones.

- **Site:** GitHub Pages, from the `main` branch.
- **Data and sign-in:** Supabase (PostgreSQL + Auth). Schema in `supabase/migrations/`.
- **Connection test:** `check.html` reads one row to check a phone can reach the database.

## Folders
```
index.html            the app (one page)
config.js             store name + Supabase address and publishable key (no secrets)
check.html, check.js  connection test page
css/app.css           all styles, including the printed invoice
js/core.js            shared helpers, permissions, money and currency rules
js/data.js            the only code that reads and writes data (Supabase or this device)
js/app.js             start-up, sign-in, live updates
js/ui.js              screens, sheets, dialogs
js/labels.js          QR / barcode labels (PDF)
js/scanner.js         phone-camera scanning
js/export.js          export to CSV / JSON / double-entry journal
js/views/*.js         one file per screen (sell, items, sales, approvals, rates, reports...)
supabase/migrations/  database schema, security rules, numbered in order
docs/DATA.md          data dictionary: every table and export column
vendor/               third-party libraries, kept here so the app needs no outside CDN
assets/               logo and icons
```

## Moving to another program later
Settings → "تصدير كل البيانات" downloads a ZIP with every table as CSV (products, variants, sales, sale lines,
payments with the rate, stock moves, expenses, rates, approvals, activity), a chart of accounts and a
double-entry journal in dollars, plus one JSON file with everything. Column meanings: `docs/DATA.md`.

## Currency
Everything is kept in US dollars (prices, stock value, costs, reports). By Syrian law the customer pays in
Syrian pounds, so at the till the dollar amount is shown in pounds at the day's confirmed rate, the money is
taken in pounds, and the printed invoice is in pounds. Each sale keeps its dollar total and the rate used.
The rate is suggested daily from open.er-api.com (backup: frankfurter) plus the shop's market margin, and a
person with the "rates" permission confirms it.

## Security
- Only the Supabase **publishable** key is in this repo (`config.js`). It is meant to be public.
- Never commit a `service_role` / secret key or a `.env` file. If one is ever pushed by mistake, rotate it in
  Supabase at once: deleting it from the code is not enough, because it stays in git history.
- Every table has Row Level Security. Staff never receive costs, profit or other people's invoices unless
  the owner switched that on for them.
- Phones never write to tables directly: every change goes through `public.commit_ops`, which checks the
  person's permissions op by op (no table has insert/update/delete policies).
- A finished invoice is locked. Cancelling it or taking a return needs the manager ("void" / "returns"
  permission); anyone else sends a request that the manager approves. Requests and decisions are written to
  the activity log by the database itself.
- Discounts: staff with the "discount" permission can give up to the cap set in settings (default 10%);
  above that the manager approves that exact cart first. Returns only against an original invoice.
- The owner's email is in the table `app_owner` (not readable from the app).
- Content Security Policy in `index.html` limits scripts to this site and connections to Supabase and the
  two rate sources.

## Staff accounts
Simple for now: a username and a password.
- The owner signs in with his own email. The first time he taps "صاحب المحل أول مرة؟" and picks a password.
- In Settings > الموظفين the owner adds an employee with a username (e.g. `sara`), a password and permissions.
  Behind the scenes the login is `sara@staff.angels.invalid` (`.invalid` is reserved, so no mail goes there),
  made by the database function `create_staff_login` (owner only, password stored as bcrypt).
- The owner can change an employee's password (`set_staff_password`, signs them out), switch the account
  off, or delete it (`remove_staff_login`).
- Later: a member can get a real email (`contactEmail`) for email checks or two-step sign-in.

Supabase Auth settings: Site URL `https://medot-00.github.io/angels-store/`, redirect
`https://medot-00.github.io/angels-store/**`, Confirm email off, password at least 8. After the owner has made
his account, turn off "Allow new users to sign up".

## Publishing a change
Run `python3 tools/stamp.py` before each push. It puts a new `?v=` mark on every file the page loads,
so phones get the new code at once instead of a copy GitHub Pages lets them keep for up to 10 minutes.

## Third-party code
In `vendor/`, all open source: supabase-js (MIT), barcode-detector / zxing-cpp, JsBarcode, qrcode-generator,
jsPDF, JSZip.
