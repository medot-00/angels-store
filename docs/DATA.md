# Angels store — data dictionary

All money is in **US dollars** unless a column says otherwise. Customers pay in Syrian pounds (new pound,
two zeros removed in 2026); each sale keeps the rate it used (`rate_syp`, pounds per 1 USD) and the pound
total (`total_syp`). Dates are `YYYY-MM-DD` in the shop's local day; timestamps are ISO 8601 (UTC).

## How it is stored
Supabase (PostgreSQL). Each table holds one document per row: `id` (text), `data` (JSON), plus columns
derived from it for searching and permissions (`date`, `created_by`, `updated_at`). Row Level Security on
every table; all writes go through `public.commit_ops` (see `supabase/migrations/`).

| Table | What one row is | Who can read it |
|---|---|---|
| `products` | A model (style) with its variants (size × colour) inside `data.variants`, keyed by barcode | every active account |
| `product_costs` | Purchase cost, shipping, supplier and cost history of a product (same `id` as the product) | "costs" permission |
| `sales` | An invoice (`type: sale`) or a return (`type: return`, `refSaleId` = original invoice) | own invoices, or all with "allSales" |
| `stock_moves` | A stock change with its lines: opening, receive, adjust, stocktake | every active account |
| `expenses` | A shop expense | "expenses" permission |
| `rate_history` | Each confirmed dollar rate | every active account |
| `approvals` | A request for the manager's yes (cancel invoice, return, discount above the cap) | the manager, or the person who asked |
| `activity` | Who did what, when (written by the app and, for approvals, by the database itself) | "activity" permission |
| `members` | Staff accounts: login (id, `username@staff.angels.invalid` for staff), username, name, permission switches, active, contactEmail (empty for now) | the owner (and each person their own row) |
| `config` | Two rows: `settings` (shop settings) and `rates` (today's rate and suggestion) | every active account |
| `app_owner` | The owner's email | nobody through the app |

## Export (Settings → تصدير كل البيانات)
A ZIP of UTF-8 CSV files, plus `angels-data.json` with everything. Made for moving to another program.

### products.csv
| Column | Meaning |
|---|---|
| id | Product id |
| name, category | Model name and category |
| supplier | Supplier name (only with "costs") |
| price | Shop price, USD |
| cost, shipping | Unit purchase cost and shipping share, USD (only with "costs") |
| min_qty | Low-stock alert level |
| labels_printed | 1 if labels are printed for the current stock |
| note, created_at, updated_at | — |

### variants.csv
One row per sellable piece type (the SKU). `barcode` is the 8-digit code printed under the QR label.
Columns: barcode, product_id, product_name, size, color, qty (in stock now), sold (total sold).

### cost_history.csv
product_id, product_name, from (when this cost started), cost, shipping. Profit uses the cost valid on the sale day.

### sales.csv
| Column | Meaning |
|---|---|
| id, number | Invoice id and the number printed on it |
| date, created_at | — |
| type | `sale` or `return` |
| ref_sale_id | For a return: the original invoice |
| seller, created_by | Seller's name and account email |
| payment_method | cash / card / transfer |
| currency | Currency of the amounts below (USD) |
| subtotal, discount, total | USD |
| variable_cost | Automatic selling costs (bags, fees), USD |
| voided | 1 if the manager cancelled it |
| rate_syp | Pounds per 1 USD used for this sale |
| pay_currency, paid_usd, paid_syp | What the customer handed over |
| change_currency, change_amount | Change given back |
| refund_currency, refund_amount | For returns: money given back |
| total_syp | The total the customer paid, in pounds |
| approval_id | The manager's approval, when one was needed |
| note | — |

### sale_items.csv
sale_id, sale_number, date, type, line, product_id, barcode, name, size, color, category, qty, price (sold at, USD),
list_price (shop price that day, USD), cost (unit cost, USD), returned_qty.

### payments.csv
sale_id, sale_number, date, kind (`received` / `change_given` / `refund`), currency, amount, syp_per_usd, usd_equivalent.

### stock_moves.csv
move_id, date, created_at, type (opening / receive / adjust / stocktake), reason, by, product_id, barcode, name, size, color, change (+/− pieces).

### expenses.csv
id, date, created_at, name, amount (USD), kind, original_currency, original_amount, original_rate, by, note.

### rate_history.csv
id, date, created_at, syp_per_usd, source, official_rate, margin_percent, by.

### approvals.csv
id, date, kind (void / return / discount), sale_id, summary, status (pending / approved / rejected / cancelled),
requested_by, requested_at, decided_by, decided_at, used_by_sale.

### activity.csv
id, date, created_at, by, created_by, action, text, ref.

### chart_of_accounts.csv and journal.csv
A standard double-entry journal in USD that most accounting programs can import.

| Code | Account | Type |
|---|---|---|
| 1010 | Cash (Syrian pounds, valued in USD) | asset |
| 1200 | Inventory | asset |
| 2000 | Accounts payable - suppliers | liability |
| 3000 | Owner's equity | equity |
| 4000 | Sales | revenue |
| 4100 | Sales discounts | contra-revenue |
| 4200 | Sales returns | contra-revenue |
| 5000 | Cost of goods sold | expense |
| 6000 | Operating expenses | expense |
| 6100 | Variable selling costs | expense |

journal.csv columns: entry_id, date, account_code, account_name, debit, credit, reference, memo.

| Event | Debit | Credit |
|---|---|---|
| Sale | 1010 cash (total), 4100 discount | 4000 sales (total + discount) |
| Cost of a sale | 5000 COGS | 1200 inventory |
| Return | 4200 returns | 1010 cash |
| Goods back to stock | 1200 inventory | 5000 COGS |
| Variable selling cost | 6100 | 1010 |
| Expense | 6000 | 1010 |
| Goods received | 1200 inventory | 2000 suppliers |
| Opening stock | 1200 inventory | 3000 owner's equity |

Cancelled invoices are left out. Cost lines need the "costs" permission, so export as the owner.
