# Security of the Angels store system

This page explains what the system protects, what could go wrong, and what is in place against it.
It is written for the store owner and for anyone reviewing the project.

## What needs protecting
| Asset | Why it matters |
|---|---|
| Sales and invoices | The store's money. A changed or deleted invoice hides missing cash. |
| Stock counts | Pieces that leave without a sale show up here. |
| Purchase costs and profit | Business-sensitive; staff should not see them. |
| Staff accounts | Whoever signs in acts with that person's permissions. |
| Exchange rate | Every pound price at the till is worked out from it. |

## Who could cause harm
- **An employee** trying to give friends big discounts, cancel a paid invoice and keep the cash, or return a
  piece that was never sold.
- **Someone outside** who finds the site address and tries to read or change data.
- **A mistake**: a secret key pushed to GitHub, a wrong rate, a deleted record.

## Controls

### 1. Sign-in (authentication)
- Supabase Auth handles sign-in. Passwords are stored as **bcrypt** hashes.
- Staff do not register themselves. The owner creates each login with a username and password
  (`public.create_staff_login`), can change it (`set_staff_password`, which also ends the person's open
  sessions), switch it off, or delete it (`remove_staff_login`). All three refuse anyone but the owner.
- Staff logins use the reserved `.invalid` domain (`name@staff.angels.invalid`), so no email can ever be sent
  to them by mistake.
- Public sign-up is to be turned off as soon as the owner has made his account.
- Planned: optional real email per employee, email verification, and two-step sign-in.

### 2. Permissions (authorization, least privilege)
- Roles: owner, manager, store supervisor, seller, or a custom set of switches per employee.
- Every table has **Row Level Security**. A seller can read products and stock, and only their own invoices.
  Purchase costs, expenses and the activity log need their own switches.
- The browser only hides buttons; the **database** makes the decision. Nothing the browser sends can widen
  what an account may do.

### 3. All changes go through one checked door
- No table has insert, update or delete rights for signed-in users.
- The only way to write is `public.commit_ops(ops)`, a `SECURITY DEFINER` function with a fixed
  `search_path`. For every single change it checks: who is signed in, whether the account is active, and
  whether that account has the permission for that kind of change.
- It also rewrites "who did this" (`createdBy`) to the signed-in person, so nobody can record a sale under
  someone else's name.

### 4. Invoice integrity
- A sale's total must equal the sum of its lines minus the discount, or it is refused.
- Once saved, an invoice cannot be edited or overwritten by staff. Only a manager can cancel it, and only
  by marking it cancelled; the original stays.
- Returns must point to an original, not-cancelled invoice and can never exceed what is left on it.
- Sellers can only take stock out (a sale). Adding stock back needs receiving, stocktake or return rights.

### 5. Separation of duties
- Discounts above the owner's limit (default 10%), cancels and returns become **requests**.
- Only an account with manager rights can approve or reject; the person who asked cannot.
- An approved discount works for exactly that cart and total, and only once.

### 6. Audit trail
- Every request and decision is written to the activity log **by the database**, so the app cannot skip it.
- Each sale keeps the dollar total, the rate used and the pound total, so old invoices never change when the
  rate changes.

### 7. Secrets and code
- Only the Supabase **publishable** key is in this repository. It is meant to be public; the rules above are
  what protect the data.
- No secret (`service_role`) key, no `.env` file, no real store data in the repository. If a secret is ever
  pushed by mistake it must be rotated at once, because it stays in git history.
- All third-party libraries are copied into `vendor/`, so the page loads no scripts from outside servers (only the Google font).
- A **Content Security Policy** in `index.html` allows scripts only from this site and network calls only to
  Supabase and the two exchange-rate sources. This limits the damage of any injected script (XSS).

### 8. Data you can take with you
- The owner can export everything as CSV and JSON, including a double-entry journal, for backups or for
  moving to another accounting program. See `docs/DATA.md`.

## Testing
`supabase/tests/role_test.sql` creates test accounts (owner, manager, seller), runs 68 checks, then rolls
everything back. Last run on 25 Dec 2026, all as expected:

| Check | Result |
|---|---|
| Seller reads purchase costs | 0 rows |
| Seller creates a login or changes someone's password | refused |
| Seller gives themselves manager rights | refused |
| Seller sells with 5% off / 30% off | allowed / refused |
| Seller saves an invoice whose total doesn't add up | refused |
| Seller cancels, edits or overwrites a saved invoice | refused |
| Seller adds stock or changes a price | refused |
| Seller approves their own request | refused |
| Seller records a sale under another name | saved under the seller's own name |
| Seller uses an approved 30% discount once / twice | allowed / refused |
| Manager cancels an invoice after approving the request | allowed |
| Return on a cancelled invoice, or with no invoice | refused |
| Return of more pieces than were sold | refused |
| Manager creates a login | refused |
| Owner changes a seller's password | new password works |
| Switched-off account signs in / sells | no access / refused |
| Seller changes the exchange rate or its history | refused |
| Seller / manager may use the sp-today rate button | no / yes |
| A sale keeps the rate it was sold at | yes (144 saved on the invoice) |
| Seller changes the rate on a saved invoice | refused |
| Not signed in: read or write anything | refused |

The Supabase security advisor reports no problems beyond the expected notes that signed-in users can call
the checked functions above.

## Known limits and next steps
- Two-step sign-in and email verification for managers.
- Automatic daily backup to a second place.
- Alerts to the owner for unusual activity (many cancels or big discounts in one day).
- Rate limiting on sign-in attempts is Supabase's default; it can be tightened in the dashboard.
