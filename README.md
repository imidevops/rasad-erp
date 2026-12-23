# Rasad ERP – redesigned portal (`portal2/`)

Keyboard-first POS, inventory and accounts portal for pharmacies, distributors and retail shops.
**Live demo:** https://rasad-erp.onrender.com (made-up data; password `demo1234` for admin / manager1 / cashier1; the first visit after a quiet spell can take about a minute).
Zero-dependency Node.js app with its own SQLite database. See also [rasad-erp-classic](https://github.com/imidevops/rasad-erp-classic): the earlier classic version, kept for comparison.
User guide (PDF): [docs/Rasad_ERP_User_Guide.pdf](docs/Rasad_ERP_User_Guide.pdf).

The `data/` folder (database, passwords, backups) is not in this repository. The first run creates an empty database; `node seed-demo.js` fills it with invented demo data.

## Run
Needs Node.js 22.13 or newer. No `npm install`, no other dependencies.

```
node server.js          # http://localhost:8080 (the demo copy runs on 8092: PORT=8092 node server.js)
node seed-demo.js       # optional: one month of made-up pharmacy data (only on an empty database)
node seed-extras.js     # optional: demo patients, schemes, interactions, claim, shift (once, on the demo database)
node test.js            # API check on an in-memory database (about 220 checks)
node ui-test.js         # browser check of every screen in a private headless Chrome / Edge
```
First run: the `admin` password is written to `data/first-admin-password.txt`. Log in, change it under
Setup → Users, then delete that file. `seed-demo.js` adds users `manager1` and `cashier1`; their passwords are in `data/demo-users.txt`.

| Setting (env) | Default | Meaning |
|---|---|---|
| `PORT` | 8080 | HTTP port |
| `DB_FILE` | `data/rasad.db` | SQLite database file |
| `BACKUP_DIR` | `data/backups` | Where backups go (newest 30 kept) |
| `BACKUP_COPY_DIR` | (none) | Second copy of every backup: USB disk, other PC, network share (newest 30 kept) |
| `AUTO_BACKUP` | on | `0` turns the daily automatic backup off (checked every hour, runs when the newest backup is 24 h old) |
| `SMS_URL` | (none) | SMS gateway link with `{to}` and `{text}`, e.g. `https://gw/send?to={to}&text={text}`. Without it SMS wait in the outbox |
| `TLS_CERT`, `TLS_KEY` | (none) | Certificate + key files: the server then speaks HTTPS (needed for the phone camera scanner) |
| `SHOP_NAME` | My Medical Store | Name on screens and printed bills |
| `ADMIN_PASSWORD` | random | First admin password (only used when there are no users) |

- **LAN:** run it on one shop PC, open `http://<that-pc-ip>:8080` on the counters.
- **Internet:** put it behind HTTPS (nginx / Caddy) first. The session cookie is not marked `Secure` here.
- **Backup:** automatic once a day, plus Dashboard → "Take backup now". Set `BACKUP_COPY_DIR` for an off-site copy; the dashboard shows its status.
- **Upgrades:** new tables are created and new columns added (`addCol` in `server.js`) when the server starts on an older database.

## Online demo (Render.com, free)
`render.yaml` sets up a free public demo: on render.com choose **New > Blueprint**, pick this repo, then **Apply**.
- Start command `npm run demo`: fills an empty database with made-up data, then starts the server.
- `DEMO=1`: users `admin`, `manager1`, `cashier1` all get the public password `demo1234`, shown on the login page;
  users and groups cannot be changed. **Never set `DEMO=1` on a real shop.**
- The free plan sleeps after 15 minutes without visitors (the next visit waits about a minute) and has no lasting
  disk: every restart starts again from fresh demo data.

## Features
| Area | What it does |
|---|---|
| Items | Code, barcode, generic / salt, manufacturer, category, class, rack, pack + pieces per pack, 2 sale prices, average cost, tax %, reorder / optimum level, max discount, price lock, narcotic flag |
| Parties | Customers / suppliers as accounts: contact, area, CNIC, NTN, credit limit, credit days, default price level |
| Sales | Cash / credit sale, sale return, quotation, sale order, refused-sale log. Barcode / code / name / generic search, pack or loose pieces, bonus, price level, salesman, "received now", cash given / change, margin preview, credit limit and price-lock checks |
| Purchase | Purchase order, purchase (GRN) with batch + expiry + bonus, supplier invoice no, "paid now", purchase return. Moving average cost |
| Conversions | Copy from QUO / SO into a sale, PO into a purchase, sale into a return, purchase into a purchase return; auto purchase order from sales |
| Stock | Godowns, transfer (batches kept), adjustment, opening stock (posted to capital), physical count (enter counted qty, difference posted), stock kept in pieces, nearest-expiry-first, expired stock blocked on sale, barcode labels (Code 128) |
| Documents | View / print (A4 or 80 mm receipt), edit and cancel with audit (refused when the stock is already used) |
| Accounts | Automatic posting of every bill, cash payment / cash receipt / journal vouchers with current balances |
| Reports | Stock in hand (packs + loose), stock ledger, near expiry, reorder, zero stock, fast / slow / dead, auto PO, narcotics register, refused sales, daily sales, user / salesman sales, item profit, purchase price history, day book, cash book, account ledger, party balances, trial balance, P&L, balance sheet, activity log, logged-in users. CSV (Excel) export and print on all |
| Users | Groups with tick-box rights (22 rights), admin / manager / cashier built in, hashed passwords, lockout after 5 wrong tries, deactivating a user ends their session, activity log |
| Keyboard | F1 dashboard, F2 sale, F3 purchase, F4 items, F5 stock, F6 ledger, F7 sales return, F8 cash payment, F9 / Ctrl+S save, F10 documents, Ctrl+H item history, Esc back |

## What is new compared to `portal/`
Same server logic, same database format, same features; new screens and these additions:

| Area | What it does |
|---|---|
| Design | Clinical teal design system, light and dark theme (picked, not auto-inverted), collapsible sidebar sections, works on phones |
| Masters | Detail / List tabs, label-left form, required fields marked, record navigation "Record 3 of 30" |
| Dashboard | KPIs with change vs yesterday, month sales + gross profit, stock value, 30-day sales chart (hover + table view), cash vs credit today, top medicines, expiry risk by 30/60/90 days with value, reorder list, overdue customers, recent documents, backup status |
| Search | Ctrl+K: pages, medicines (with stock), parties (opens ledger), bill numbers and supplier invoice numbers |
| Alerts | Bell with expired / expiring batches, reorder, overdue customers, old backup |
| Item 360 | Side panel: stock, prices, margin, batches with expiry status, packs sold per month, last purchases, other brands of the same generic; Sell / Stock ledger / Add to PO |
| Substitutes | On a customer bill: other brands of the same generic that are in stock, one click to add (so a short item is not a lost sale) |
| Hold bill | Park a sale and serve the next customer; resume later (kept in that browser) |
| Reports | Receivables aging (0–30 / 31–60 / 61–90 / 90+ days, overdue by credit days), days left on near-expiry, row filter, status labels |

### Round 3 (2026-12-23): pharmacy extras
| Area | What it does |
|---|---|
| Patients | Profiles (phone, age, allergies, notes), prescription history, loyalty points (earn per Rs 100, redeem as bill discount; cancelled bills give points back), refill days per bill, "Refills due" report |
| Safety on the bill | Warnings for the same salt twice, drug interactions (own list in Setup → Drug interactions, 8 sample pairs), patient allergies. Never blocking |
| Doctors | Doctor on the sale, doctor-wise sales report |
| Company schemes | Buy N get M free and / or discount %, per item or per company, sales or purchases, with dates; filled in on the bill; allows a cashier more than the item's max discount |
| Shift closing | Open shift with opening cash, close with note / coin count; Z-report (cash in / out from the ledger, expected, counted, short / over); report of all shifts |
| Expiry claims | Expired / near-expiry batches with their supplier, claim → sent → settled / rejected, one-click purchase return |
| Batch recall | Every bill that took an item / batch (from the FEFO stock rows), with customer / patient phone, and what is left |
| Price alerts | On saving a purchase: rate change above the limit, cost not below sale price; reports "Purchase price changes" and "Low margin items" |
| Import | Items, price list, opening stock from .xlsx (own reader, no library), CSV or Excel copy-paste; all-or-nothing with row errors |
| Camera count | Count by USB scanner or phone camera (BarcodeDetector, Chrome on Android, needs HTTPS), differences become one stock adjustment; camera button on the bill too |
| Branches | Godown / branch summary report and dashboard bars (same database only; separate PCs are not synced) |
| Messages | WhatsApp click-to-chat for receipts, refills, overdue balances, recalls (user's own WhatsApp); SMS outbox, sent only with `SMS_URL` |
| Backup | Daily automatic backup, off-site copy with status and alert |
| Settings | Points per Rs 100, point value, low margin %, price change alert % (admin) |

New API: `GET /api/m/patients|interactions|schemes` (+ POST), `GET /api/patient/:id`, `GET /api/doctors`, `GET/POST /api/settings`,
`GET /api/shift`, `POST /api/shift/open|close`, `GET /api/shift/:id`, `GET/POST /api/claims`, `POST /api/import/items|prices|opening`,
`GET/POST /api/messages`, reports `recall`, `refills`, `doctors`, `price_changes`, `margin`, `shifts`, `branches`. A sale also takes
`patient_id`, `doctor`, `refill_days`, `points_used`; a purchase answer may carry `alerts`.

New API (round 2): `GET /api/dash` (extra fields), `GET /api/search?q=`, `GET /api/item/:id`, `GET /api/r/aging`; `/api/info` also returns `subs`.
Money figures (cost, value, profit, aging) follow the same rights as before: a cashier does not see them.

## Accounting rules
| Document | Stock | Ledger |
|---|---|---|
| SALE | out | Dr party (or Cash) total · Cr Sales · Cr Sales Tax; "received now": Dr Cash · Cr party |
| SRET | in | Dr Sales Return · Dr Sales Tax · Cr party |
| PUR | in | Dr Purchases · Dr Sales Tax · Cr party; "paid now": Dr party · Cr Cash |
| PRET | out | Dr party · Cr Purchase Return · Cr Sales Tax |
| ADJ (opening stock) | in | Dr Opening Stock Entered · Cr Opening Balance Equity |
| ADJ / count / TRF | in / out / move | none (differences show in P&L through closing stock) |
| PO / QUO / SO / REF | none | none |
| CPV / CRV / JV | none | as typed; CPV / CRV add the Cash side |

Periodic inventory: P&L = income − expenses − opening stock + closing stock (at moving average cost).

## Not built (needs a decision or outside access)
FBR / PRA invoice integration (needs FBR credentials and their API), payroll + biometric attendance, hospital / lab
modules, distribution routes / order-booker app, multi-branch sync between PCs, Urdu screens, a real SMS gateway account.
The interaction list is a small sample, not a drug database. Sales returns do not take loyalty points back.
Editing / cancelling a purchase does not roll back the item's average cost.

## Files
`server.js` (API + database), `public/` (`index.html`, `style.css` design system, `app.js` screens, `code128.js` barcodes, `xlsx.js` Excel / CSV reader, `logo.svg`), `seed-demo.js`, `seed-extras.js`, `test.js`, `ui-test.js`.

`data/rasad.db` here is a copy of `portal/data/rasad.db` (taken 2026-12-23 with `VACUUM INTO`) plus four alternative-brand items and one purchase, plus `seed-extras.js` (2026-12-23); the two portals do not share data.
