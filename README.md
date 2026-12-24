# Angels store system

Stock, sales and accounts for the Angels store: items with sizes and colours, QR labels, phone-camera
scanning, selling, stocktake, costs, exchange rate, reports and staff permissions. Arabic, works on phones.

- **Site:** GitHub Pages, from the `main` branch.
- **Data and sign-in:** Supabase (PostgreSQL + Auth). Schema in `supabase/migrations/`.
- **Connection test:** `check.html` reads one row to check a phone can reach the database.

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
The owner adds an employee (email + permissions) in Settings. The employee opens the site, taps
"أول مرة؟ اعمل كلمة سر" with the same email, confirms the email, then signs in.

## Third-party code
In `vendor/`, all open source: supabase-js (MIT), barcode-detector / zxing-cpp, JsBarcode, qrcode-generator,
jsPDF, JSZip.
