# Angels store system

Stock, sales and accounts for the Angels store: items with sizes and colours, QR labels, phone-camera
scanning, selling, stocktake, costs, exchange rate, reports and staff permissions. Arabic, works on phones.

- **Site:** GitHub Pages, from the `main` branch.
- **Data and sign-in:** Supabase (PostgreSQL + Auth). Schema in `supabase/migrations/`.
- **Connection test:** `check.html` reads one row to check a phone can reach the database.

## How this was built
I'm Mohammed Tariq Babo ([@mohammed-babo](https://github.com/mohammed-babo)), a network security student. I run the Angels store and
built this system for it with an AI coding assistant (Claude). I'm not a web developer, so the AI wrote most
of the code, and I'm learning how each part works as we go.

My part:
- the requirements, from how the store really works (sizes and colours, pricing in dollars, selling in pounds);
- the store rules: discount limit, locked invoices, manager approval for cancels and returns, what each
  employee may see;
- the security requirements and decisions (least privilege, server-side checks, no secrets in the repo);
- testing on real phones, including from Syria, and checking the role tests.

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
supabase/tests/       role test for the security rules
tools/stamp.py        version marks so phones load new code at once
docs/DATA.md          data dictionary: every table and export column
docs/SECURITY.md      threats, controls and test results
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
Short version here; the full write-up (threats, controls, test results) is in [`docs/SECURITY.md`](docs/SECURITY.md).

| Area | What is done |
|---|---|
| Sign-in | Supabase Auth. Passwords stored as bcrypt hashes, never in plain text. Staff logins are made by the owner only. |
| Least privilege | Each employee gets only the switches they need (see costs, see all invoices, discounts, returns, ...). |
| Server-side checks | Row Level Security on every table. Phones cannot insert, update or delete rows; every change goes through one database function (`commit_ops`) that checks the signed-in person's permission for each change. |
| Invoice integrity | A finished invoice is locked. Totals must add up from the lines. Cancelling or returning needs a manager. |
| Separation of duties | Staff send requests; only an account with manager rights can approve them. |
| Audit trail | Requests and decisions are written to the activity log by the database, so the app cannot skip them. |
| Secrets | Only the public (publishable) key is in this repo. No secret keys, no `.env`, no real store data. |
| Browser | Content Security Policy allows scripts only from this site and connections only to Supabase and two rate sources. |
| Testing | `supabase/tests/role_test.sql`: about 60 checks as owner, manager, seller and anonymous; all passed (24 Dec 2026). |

## Staff accounts
Simple for now: a username and a password.
- The owner signs in with his own email. The first time he taps "صاحب المحل أول مرة؟" and picks a password.
- In Settings > الموظفين the owner adds an employee with a username (e.g. `sara`), a password and permissions.
  Behind the scenes the login is `sara@staff.angels.invalid` (`.invalid` is reserved, so no mail goes there),
  made by the database function `create_staff_login` (owner only, password stored as bcrypt).
- The owner can change an employee's password (`set_staff_password`, signs them out), switch the account
  off, or delete it (`remove_staff_login`).
- Later: a member can get a real email (`contactEmail`) for email checks or two-step sign-in.

Supabase Auth settings: Site URL `https://mohammed-babo.github.io/angels-store/`, redirect
`https://mohammed-babo.github.io/angels-store/**`, Confirm email off, password at least 8. After the owner has made
his account, turn off "Allow new users to sign up".

## Publishing a change
Run `python3 tools/stamp.py` before each push. It puts a new `?v=` mark on every file the page loads,
so phones get the new code at once instead of a copy GitHub Pages lets them keep for up to 10 minutes.

## Third-party code
In `vendor/`, all open source: supabase-js (MIT), barcode-detector / zxing-cpp, JsBarcode, qrcode-generator,
jsPDF, JSZip.
