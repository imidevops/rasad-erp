// End-to-end check on a throw-away in-memory database: node test.js
'use strict';
const os = require('node:os');
const fs = require('node:fs');
const path = require('node:path');
process.env.DB_FILE = ':memory:';
process.env.BACKUP_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'rasad-test-'));
process.env.BACKUP_COPY_DIR = path.join(process.env.BACKUP_DIR, 'offsite');
delete process.env.SMS_URL; // never send real messages from a test
process.env.ADMIN_PASSWORD = 'test-only-' + Date.now();
const assert = require('node:assert/strict');
const { server, autoBackup } = require('./server');

server.listen(0, async () => {
  const base = `http://localhost:${server.address().port}`;
  const client = () => {
    let cookie = '';
    return async (url, body) => {
      const r = await fetch(base + url, body === undefined ? { headers: { cookie } }
        : { method: 'POST', headers: { cookie, 'content-type': 'application/json' }, body: JSON.stringify(body) });
      cookie = r.headers.get('set-cookie')?.split(';')[0] || cookie;
      const j = await r.json();
      return Array.isArray(j) ? Object.assign(j, { status: r.status }) : { status: r.status, ...j };
    };
  };
  const ok = r => { assert.equal(r.status, 200, r.error); return r; };
  let step = 'start';
  try {
    const admin = client();
    step = 'login';
    assert.equal((await admin('/api/login', { username: 'admin', password: 'wrong' })).status, 401);
    ok(await admin('/api/login', { username: 'admin', password: process.env.ADMIN_PASSWORD }));
    assert.ok((await admin('/api/me')).rights.includes('users'));

    step = 'masters';
    const item = ok(await admin('/api/m/items', { code: 'P500', name: 'Paracetamol 500mg', sale_price: 120 })).id;
    const sup = ok(await admin('/api/m/accounts', { code: '2201', name: 'ABC Distributors', type: 'liability', party: 'supplier' })).id;
    const cus = ok(await admin('/api/m/accounts', { code: '1201', name: 'Hospital X', type: 'asset', party: 'customer', credit_limit: 500 })).id;
    const cus2 = ok(await admin('/api/m/accounts', { code: '1202', name: 'Clinic Y', type: 'asset', party: 'customer', area: 'Saddar' })).id;
    const cash = (await admin('/api/m/accounts?q=Cash')).find(a => a.code === '1001').id;
    assert.equal((await admin('/api/m/items', { code: 'P500', name: 'Duplicate code' })).status, 400);
    ok(await admin('/api/m/items', { code: 'EMPTY', name: 'Empty numbers', sale_price: '', pcs: '', sale_price2: '' })); // form with blank boxes
    assert.match((await admin('/api/m/items', { code: 'NEG', name: 'Bad', sale_price: '-5' })).error, /must be a number/);

    step = 'purchase + FEFO';
    ok(await admin('/api/docs', { type: 'PUR', party_id: sup, godown_id: 1, ref: 'INV-77', lines: [
      { item_id: item, qty: 10, rate: 100, batch: 'B1', expiry: '2099-01-10' },
      { item_id: item, qty: 5, rate: 130, batch: 'B2', expiry: '2099-06-01' }] }));
    assert.equal((await admin('/api/info?item_id=' + item)).cost_price, 110);
    ok(await admin('/api/docs', { type: 'SALE', party_id: cash, godown_id: 1, lines: [{ item_id: item, qty: 12, rate: 120 }] }));
    assert.deepEqual((await admin('/api/r/expiry?days=999999')).rows.map(r => [r.batch, r.packs]), [['B2', 3]]);

    step = 'refusals';
    assert.match((await admin('/api/docs', { type: 'SALE', party_id: cus, godown_id: 1, lines: [{ item_id: item, qty: 5, rate: 120 }] })).error, /Not enough stock/);
    assert.match((await admin('/api/docs', { type: 'SALE', party_id: cus, godown_id: 1, lines: [{ item_id: item, qty: 3, rate: 200 }] })).error, /Credit limit/);
    assert.equal((await admin('/api/info?item_id=' + item)).stock, 3);

    step = 'vouchers';
    const rent = (await admin('/api/m/accounts?q=Rent'))[0].id;
    ok(await admin('/api/docs', { type: 'CPV', entries: [{ account_id: rent, debit: 1000 }] }));
    assert.match((await admin('/api/docs', { type: 'JV', entries: [{ account_id: rent, debit: 5 }] })).error, /do not match/);

    step = 'pnl';
    // sales 1440 - purchases 1650 + closing stock 330 - rent 1000 = -880; gross profit 1440 - 12*110 = 120
    assert.equal((await admin('/api/r/pnl')).rows.at(-1).amount, -880);
    assert.equal((await admin('/api/r/profit')).rows.find(r => r.name === 'Paracetamol 500mg').profit, 120);

    step = 'users + groups';
    ok(await admin('/api/m/users', { username: 'cash1', password: 'test-only-cashier', role: 'cashier' }));
    const cashier = client();
    ok(await cashier('/api/login', { username: 'cash1', password: 'test-only-cashier' }));
    assert.equal((await cashier('/api/docs', { type: 'PUR', party_id: sup, godown_id: 1, lines: [{ item_id: item, qty: 1, rate: 1 }] })).status, 403);
    assert.equal((await cashier('/api/r/trial')).status, 403);
    assert.equal((await cashier('/api/info?item_id=' + item)).cost_price, undefined); // cost hidden from cashier

    step = 'loose + bonus';
    const pan = ok(await admin('/api/m/items', { code: 'PAN', name: 'Panadol strip', pcs: 10, sale_price: 30, lock_price: 1, max_disc: 10 })).id;
    const purPan = ok(await admin('/api/docs', { type: 'PUR', party_id: sup, godown_id: 1, lines: [{ item_id: pan, qty: 10, bonus: 2, rate: 200, batch: 'L1', expiry: '2099-03-01' }] }));
    let info = await admin('/api/info?item_id=' + pan);
    assert.equal(info.stock, 120);                    // 12 packs x 10 pieces
    assert.equal(info.cost_price, 166.6667);          // 2000 / 12 packs
    assert.match((await cashier('/api/docs', { type: 'SALE', party_id: cash, godown_id: 1, lines: [{ item_id: pan, unit: 'pc', qty: 5, rate: 2 }] })).error, /locked/);
    assert.match((await cashier('/api/docs', { type: 'SALE', party_id: cash, godown_id: 1, lines: [{ item_id: pan, unit: 'pc', qty: 5, rate: 3, disc_pct: 15 }] })).error, /Max discount/);
    ok(await cashier('/api/docs', { type: 'SALE', party_id: cash, godown_id: 1, lines: [{ item_id: pan, unit: 'pc', qty: 5, rate: 3 }] }));
    ok(await admin('/api/docs', { type: 'SALE', party_id: cash, godown_id: 1, lines: [{ item_id: pan, qty: 1, rate: 25 }] })); // admin may go below
    assert.equal((await admin('/api/info?item_id=' + pan)).stock, 105);
    const stockRow = (await admin('/api/r/stock')).rows.find(r => r.code === 'PAN');
    assert.deepEqual([stockRow.packs, stockRow.loose_pcs], [10, 5]);

    step = 'paid now + edit + cancel';
    const s1 = ok(await admin('/api/docs', { type: 'SALE', party_id: cus2, godown_id: 1, paid: 20, salesman: 'Ali', lines: [{ item_id: pan, qty: 2, rate: 30 }] }));
    assert.equal((await admin('/api/info?party_id=' + cus2)).balance, 40);
    const e1 = ok(await admin('/api/docs', { id: s1.id, party_id: cus2, godown_id: 1, paid: 20, lines: [{ item_id: pan, qty: 3, rate: 30 }] }));
    assert.equal(e1.no, s1.no);
    assert.equal((await admin('/api/info?party_id=' + cus2)).balance, 70);
    assert.equal((await admin('/api/info?item_id=' + pan)).stock, 75);
    assert.equal((await cashier('/api/docs/' + s1.id + '/cancel', {})).status, 403);
    ok(await admin('/api/docs/' + s1.id + '/cancel', {}));
    assert.equal((await admin('/api/info?item_id=' + pan)).stock, 105);
    assert.equal((await admin('/api/info?party_id=' + cus2)).balance, 0);
    assert.match((await admin('/api/docs', { id: s1.id, party_id: cus2, godown_id: 1, lines: [{ item_id: pan, qty: 1, rate: 30 }] })).error, /cancelled/);
    assert.match((await admin('/api/docs/' + purPan.id + '/cancel', {})).error, /already sold/);
    assert.equal((await admin('/api/info?item_id=' + pan)).stock, 105); // refused cancel changed nothing

    step = 'narcotics + transfer + quotation + refused';
    const narc = ok(await admin('/api/m/items', { code: 'NARC', name: 'Tramadol 50mg', narcotic: 1, sale_price: 80 })).id;
    ok(await admin('/api/docs', { type: 'PUR', party_id: sup, godown_id: 1, lines: [{ item_id: narc, qty: 5, rate: 50 }] }));
    ok(await admin('/api/docs', { type: 'SALE', party_id: cash, godown_id: 1, note: 'Patient: test', lines: [{ item_id: narc, qty: 1, rate: 80 }] }));
    assert.equal((await admin('/api/r/narcotics')).rows.length, 2);
    const g2 = ok(await admin('/api/m/godowns', { name: 'Back Store' })).id;
    ok(await admin('/api/docs', { type: 'TRF', godown_id: 1, to_godown_id: g2, lines: [{ item_id: item, qty: 2 }] }));
    const inG2 = (await admin('/api/r/expiry?days=999999')).rows.find(r => r.godown === 'Back Store');
    assert.deepEqual([inG2.batch, inG2.packs], ['B2', 2]);
    const q1 = ok(await admin('/api/docs', { type: 'QUO', party_id: cus2, lines: [{ item_id: pan, qty: 1, rate: 30 }] }));
    assert.equal((await admin('/api/info?item_id=' + pan)).stock, 105);
    assert.equal((await admin(`/api/docs/find?type=QUO&no=${q1.no}`)).lines.length, 1);
    ok(await cashier('/api/docs', { type: 'REF', note: 'customer asked', lines: [{ item_id: narc, qty: 3 }] }));
    assert.equal((await admin('/api/r/refused')).rows.length, 1);

    step = 'reports';
    const tb = (await admin('/api/r/trial')).rows.at(-1);
    assert.equal(tb.debit, tb.credit);
    const bs = (await admin('/api/r/balance')).rows;
    assert.equal(bs.find(r => r.name === 'TOTAL ASSETS').amount, bs.find(r => r.name === 'TOTAL LIABILITIES + EQUITY').amount);
    ok(await admin('/api/r/cashbook'));
    assert.ok((await admin('/api/r/autopo?days=30&proj_days=15')).rows.some(r => r.code === 'P500'));
    assert.equal((await admin('/api/r/stock_ledger?item_id=' + item)).rows.at(-1).balance, 3);
    for (const r of ['stock', 'reorder', 'zero', 'movement', 'sales', 'sales_people', 'prices', 'daybook', 'parties', 'activity', 'sessions']) ok(await admin('/api/r/' + r));
    assert.equal((await admin('/api/r/sales')).rows.reduce((s, r) => s + r.bills, 0), 4); // 4 saved sales; the cancelled one is not counted
    assert.equal((await admin('/api/history?item_id=' + pan)).length > 0, true);

    step = 'custom group + deactivate';
    ok(await admin('/api/m/groups', { name: 'store', rights: 'SALE,reports,bogus' }));
    assert.equal((await admin('/api/m/groups')).find(g => g.name === 'store').rights, 'SALE,reports');
    const u2 = ok(await admin('/api/m/users', { username: 'store1', password: 'test-only-store', role: 'store' })).id;
    const store = client();
    ok(await store('/api/login', { username: 'store1', password: 'test-only-store' }));
    ok(await store('/api/r/stock'));
    assert.equal((await store('/api/r/pnl')).status, 403);
    ok(await admin('/api/m/users', { id: u2, active: 0 }));
    assert.equal((await store('/api/me')).status, 401);
    assert.match((await admin('/api/m/users', { id: 1, active: 0 })).error, /active admin/);

    step = 'backup + audit';
    ok(await admin('/api/backup', {}));
    assert.equal(fs.readdirSync(process.env.BACKUP_DIR).filter(f => f.endsWith('.db')).length, 1);
    assert.equal(fs.readdirSync(process.env.BACKUP_COPY_DIR).length, 1); // off-site copy
    assert.equal((await admin('/api/dash')).backup_copy.error, null);
    autoBackup(); // newest backup is fresh: nothing new
    assert.equal(fs.readdirSync(process.env.BACKUP_DIR).filter(f => f.endsWith('.db')).length, 1);
    assert.equal((await admin('/api/dash')).backup_hours, 0);
    assert.ok((await admin('/api/r/activity')).rows.some(r => r.action === 'cancel'));
    step = 'opening stock';
    const pnlBefore = (await admin('/api/r/pnl')).rows.at(-1).amount;
    const ob = ok(await admin('/api/m/items', { code: 'OB1', name: 'Opening item', sale_price: 10 })).id;
    const adj = ok(await admin('/api/docs', { type: 'ADJ', opening: true, godown_id: 1, lines: [{ item_id: ob, qty: 50, rate: 4 }] }));
    assert.equal((await admin('/api/r/pnl')).rows.at(-1).amount, pnlBefore); // opening stock is not profit
    assert.equal((await admin('/api/docs/' + adj.id)).total, 200);
    assert.match((await admin('/api/docs', { type: 'ADJ', opening: true, godown_id: 1, lines: [{ item_id: ob, qty: -1, rate: 4 }] })).error, /minus/);
    const bs2 = (await admin('/api/r/balance')).rows;
    assert.equal(bs2.find(r => r.name === 'TOTAL ASSETS').amount, bs2.find(r => r.name === 'TOTAL LIABILITIES + EQUITY').amount);

    step = 'portal2: dashboard analytics, search, item 360, substitutes, aging';
    const d = ok(await admin('/api/dash'));
    assert.equal(d.trend.length, 30);
    assert.equal(d.trend.at(-1).date, new Date(Date.now() - new Date().getTimezoneOffset() * 6e4).toISOString().slice(0, 10));
    assert.ok(['expired', 'd30', 'd60', 'd90'].every(k => k in d.expiry) && 'value' in d.expiry.d30);
    assert.ok(d.month && typeof d.stock_value === 'number' && Array.isArray(d.top) && d.recent.length > 0);
    assert.ok((await admin('/api/search?q=parac')).items.some(i => i.name === 'Paracetamol 500mg'));
    assert.ok((await admin('/api/search?q=1')).docs.length === 0); // one character: no search
    assert.ok((await admin('/api/search?q=INV-77')).docs.some(x => x.type === 'PUR'));
    const ib1 = ok(await admin('/api/m/items', { code: 'IB1', name: 'Ibu brand A', generic: 'Ibuprofen' })).id;
    const ib2 = ok(await admin('/api/m/items', { code: 'IB2', name: 'Ibu brand B', generic: ' ibuprofen ' })).id;
    ok(await admin('/api/m/items', { code: 'IB3', name: 'Ibu brand C (no stock)', generic: 'Ibuprofen' }));
    ok(await admin('/api/docs', { type: 'ADJ', opening: true, godown_id: 1, lines: [{ item_id: ib2, qty: 7, rate: 5, batch: 'X', expiry: '2099-01-01' }] }));
    assert.deepEqual((await admin('/api/info?item_id=' + ib1)).subs.map(s => s.name), ['Ibu brand B']); // in stock only, case/space-insensitive
    const i360 = ok(await admin('/api/item/' + item));
    assert.ok(i360.item.cost_price !== undefined && i360.purchases.length > 0 && i360.batches.length > 0);
    assert.equal((await admin('/api/item/999999')).status, 404);
    const aging = ok(await admin('/api/r/aging')).rows;
    const owed = (await admin('/api/r/parties?party=customer')).rows.filter(r => r.balance > 0.004).reduce((s, r) => s + r.balance, 0);
    assert.equal(aging.at(-1).balance, Math.round(owed * 100) / 100);
    assert.equal(aging.at(-1).balance, Math.round((aging.at(-1).d0_30 + aging.at(-1).d31_60 + aging.at(-1).d61_90 + aging.at(-1).d90_plus) * 100) / 100);
    const cd = ok(await cashier('/api/dash'));
    assert.equal(cd.month, undefined); // no money figures for a cashier
    assert.equal(cd.expiry.d30.value, undefined);
    const c360 = ok(await cashier('/api/item/' + item));
    assert.equal(c360.item.cost_price, undefined);
    assert.equal(c360.purchases.length, 0);
    assert.equal((await cashier('/api/r/aging')).status, 403);

    step = 'new: settings, patients, loyalty points, doctor, refills';
    assert.equal((await cashier('/api/settings', { point_value: 5 })).status, 403);
    ok(await admin('/api/settings', { points_per_100: 2, point_value: 1 }));
    assert.match((await admin('/api/settings', { min_margin: -1 })).error, /0 or more/);
    assert.match((await admin('/api/m/patients', { phone: '0300' })).error, /name required/);
    const pat = ok(await cashier('/api/m/patients', { name: 'Test Patient', phone: '0300-1234567', age: 40 })).id;
    const px = ok(await admin('/api/m/items', { code: 'PX1', name: 'Px tab', generic: 'Pxgen', sale_price: 100, company: 'Acme', max_disc: 5 })).id;
    ok(await admin('/api/docs', { type: 'PUR', party_id: sup, godown_id: 1, lines: [{ item_id: px, qty: 50, rate: 60, batch: 'RX1', expiry: '2099-01-01' }] }));
    const ps1 = ok(await cashier('/api/docs', { type: 'SALE', party_id: cash, godown_id: 1, patient_id: pat, doctor: 'Dr. Test', refill_days: 1,
      date: new Date(Date.now() - 5 * 864e5).toISOString().slice(0, 10), lines: [{ item_id: px, qty: 5, rate: 100 }] }));
    assert.equal(ps1.points_earned, 10); // 500 * 2 / 100
    assert.match((await cashier('/api/docs', { type: 'SALE', party_id: cash, godown_id: 1, patient_id: pat, points_used: 11, lines: [{ item_id: px, qty: 1, rate: 100 }] })).error, /only 10 points/);
    assert.ok((await cashier('/api/r/refills')).rows.some(r => r.patient === 'Test Patient' && r.days_left < 0));
    const ps2 = ok(await cashier('/api/docs', { type: 'SALE', party_id: cash, godown_id: 1, patient_id: pat, points_used: 10, lines: [{ item_id: px, qty: 1, rate: 100 }] }));
    assert.equal((await admin('/api/docs/' + ps2.id)).total, 90); // 10 points x Rs 1 off
    const pi = ok(await cashier('/api/patient/' + pat));
    assert.equal(pi.points, 10 - 10 + 1); // 90 * 2 / 100 = 1.8 -> 1 earned
    assert.equal(pi.bills.length, 2);
    assert.ok(!(await cashier('/api/r/refills')).rows.some(r => r.patient === 'Test Patient')); // a later sale closes the refill
    ok(await admin(`/api/docs/${ps2.id}/cancel`, {}));
    assert.equal((await cashier('/api/patient/' + pat)).points, 10); // cancelled sale: points back
    assert.ok((await admin('/api/r/doctors')).rows.some(r => r.doctor === 'Dr. Test' && r.bills === 1));
    assert.equal((await admin('/api/docs', { type: 'SALE', party_id: cash, godown_id: 1, patient_id: 99999, lines: [{ item_id: px, qty: 1, rate: 100 }] })).status, 400);

    step = 'new: schemes, interactions';
    assert.match((await cashier('/api/docs', { type: 'SALE', party_id: cash, godown_id: 1, lines: [{ item_id: px, qty: 10, rate: 100, disc_pct: 8 }] })).error, /Max discount/);
    assert.match((await admin('/api/m/schemes', { company: 'Acme', min_qty: 10 })).error, /bonus or a discount/);
    assert.match((await admin('/api/m/schemes', { min_qty: 10, bonus: 1 })).error, /item or type a company/);
    assert.equal((await cashier('/api/m/schemes', { company: 'Acme', min_qty: 10, bonus: 1, disc_pct: 8 })).status, 403);
    ok(await admin('/api/m/schemes', { name: 'Acme 10+1', company: 'acme', doc_type: 'SALE', min_qty: 10, bonus: 1, disc_pct: 8 }));
    ok(await cashier('/api/docs', { type: 'SALE', party_id: cash, godown_id: 1, lines: [{ item_id: px, qty: 10, bonus: 1, rate: 100, disc_pct: 8 }] }));
    assert.match((await cashier('/api/docs', { type: 'SALE', party_id: cash, godown_id: 1, lines: [{ item_id: px, qty: 2, rate: 100, disc_pct: 8 }] })).error, /Max discount/); // below min qty
    assert.ok((await cashier('/api/m/schemes')).some(r => r.name === 'Acme 10+1'));
    assert.match((await admin('/api/m/interactions', { generic_a: 'A' })).error, /Both generics/);
    assert.match((await admin('/api/m/interactions', { generic_a: 'A', generic_b: 'B', severity: 'deadly' })).error, /Severity/);
    ok(await admin('/api/m/interactions', { generic_a: 'Pxgen', generic_b: 'Ibuprofen', severity: 'major', note: 'test pair' }));
    assert.equal((await cashier('/api/m/interactions')).length, 1);

    step = 'new: purchase price alerts, margin, recall';
    const pa = ok(await admin('/api/docs', { type: 'PUR', party_id: sup, godown_id: 1, lines: [{ item_id: px, qty: 5, rate: 105, batch: 'RX2', expiry: '2099-02-01' }] }));
    assert.ok(pa.alerts.some(a => /rate up 75%/.test(a)) && pa.alerts.some(a => /not above the new cost/.test(a)));
    assert.ok((await admin('/api/r/price_changes')).rows.some(r => r.item === 'Px tab' && r.old_rate === 60 && r.rate === 105));
    assert.ok((await admin('/api/r/margin?min=50')).rows.some(r => r.name === 'Px tab'));
    assert.equal((await cashier('/api/r/margin')).status, 403);
    const rc = ok(await cashier(`/api/r/recall?item_id=${px}&batch=RX1`));
    assert.ok(rc.rows.some(r => r.patient === 'Test Patient' && r.phone === '0300-1234567' && r.pieces === 5));
    assert.match(rc.title, /RX1/);
    assert.match((await cashier('/api/r/recall')).error, /Pick an item/);

    step = 'new: shift closing';
    assert.match((await cashier('/api/shift/close', {})).error, /No open shift/);
    ok(await cashier('/api/shift/open', { opening_cash: 1000 }));
    assert.match((await cashier('/api/shift/open', { opening_cash: 0 })).error, /already open/);
    ok(await cashier('/api/docs', { type: 'SALE', party_id: cash, godown_id: 1, lines: [{ item_id: px, qty: 2, rate: 100 }] }));
    ok(await cashier('/api/docs', { type: 'SALE', party_id: cash, godown_id: 1, lines: [{ item_id: px, qty: 1, rate: 100 }] }));
    const sh = ok(await cashier('/api/shift'));
    assert.equal(sh.open.cash_in, 300);
    assert.equal(sh.open.expected, 1300);
    assert.match((await cashier('/api/shift/close', { denoms: { 1000: 1, 100: -1 } })).error, /whole number/);
    const z = ok(await cashier('/api/shift/close', { denoms: { 1000: 1, 100: 2, 50: 1 }, note: 'short 50' }));
    assert.equal(z.counted, 1250); assert.equal(z.diff, -50); assert.deepEqual(z.denoms, { 50: 1, 100: 2, 1000: 1 });
    assert.equal((await cashier('/api/shift')).open, null);
    assert.ok((await admin('/api/r/shifts')).rows.some(r => r.counted === 1250));
    ok(await admin('/api/shift/' + z.id));

    step = 'new: expiry claims';
    const ex = ok(await admin('/api/m/items', { code: 'EX1', name: 'Expiring tab', pcs: 10, cost_price: 50 })).id;
    ok(await admin('/api/docs', { type: 'PUR', party_id: sup, godown_id: 1, lines: [{ item_id: ex, qty: 2, rate: 50, batch: 'EXP1', expiry: '2020-01-01' }] }));
    assert.equal((await cashier('/api/claims')).status, 403);
    const cand = ok(await admin('/api/claims')).candidates.find(c => c.batch === 'EXP1');
    assert.ok(cand && cand.supplier_id === sup && cand.pieces === 20 && cand.days_left < 0);
    const cl = ok(await admin('/api/claims', { item_id: ex, batch: 'EXP1', expiry: '2020-01-01', pieces: 20, supplier_id: sup })).id;
    assert.ok(!(await admin('/api/claims')).candidates.some(c => c.batch === 'EXP1')); // open claim hides it
    assert.equal((await admin('/api/claims')).claims.find(c => c.id === cl).value, 100);
    assert.match((await admin('/api/claims', { item_id: ex, pieces: 0 })).error, /more than 0/);
    assert.match((await admin('/api/claims', { item_id: ex, pieces: 1, supplier_id: cus })).error, /Pick a supplier/);
    ok(await admin('/api/claims', { id: cl, status: 'settled', settled_amount: 90, ref: 'CN-1' }));
    assert.equal((await admin('/api/claims')).claims.find(c => c.id === cl).status, 'settled');

    step = 'new: import';
    const bad1 = await admin('/api/import/items', { rows: [{ code: 'IM1', name: 'Imported 1', pcs: 10, sale_price: 50 }, { code: 'IM2', sale_price: 'abc' }] });
    assert.equal(bad1.status, 400); assert.match(bad1.error, /Row 3/);
    assert.equal((await admin('/api/m/items?q=IM1')).length, 0); // all or nothing
    const im = ok(await admin('/api/import/items', { rows: [{ code: 'IM1', name: 'Imported 1', pcs: 10, sale_price: 50, generic: 'Imgen' }, { code: 'PX1', location: 'R9' }] }));
    assert.deepEqual([im.created, im.updated], [1, 1]);
    ok(await admin('/api/import/prices', { rows: [{ code: 'IM1', sale_price: 55, cost_price: 40 }] }));
    assert.equal((await admin('/api/m/items?q=IM1'))[0].sale_price, 55);
    assert.match((await admin('/api/import/prices', { rows: [{ code: 'NOPE', sale_price: 1 }] })).error, /no item/);
    const op = ok(await admin('/api/import/opening', { godown_id: 1, rows: [{ code: 'IM1', qty: 3, batch: 'I1', expiry: '2099-03-01' }] }));
    assert.equal(op.lines, 1);
    assert.equal((await admin('/api/info?item_id=' + (await admin('/api/m/items?q=IM1'))[0].id)).stock, 30);
    assert.match((await admin('/api/import/opening', { rows: [{ code: 'IM1', qty: 1, expiry: '31/12/2099' }] })).error, /YYYY-MM-DD/);
    assert.equal((await cashier('/api/import/items', { rows: [{ code: 'Z', name: 'Z' }] })).status, 403);

    step = 'new: messages, branches, dashboard';
    assert.match((await cashier('/api/messages', { to: '123', body: 'x' })).error, /10 to 15 digits/);
    const qm = ok(await cashier('/api/messages', { to: '0300-1234567', body: 'Your refill is due', kind: 'refill' }));
    assert.equal(qm.gateway, false); // no SMS_URL: stays in the outbox
    assert.equal((await cashier('/api/messages')).status, 403);
    assert.equal(ok(await admin('/api/messages')).rows[0].status, 'queued');
    assert.equal(ok(await admin('/api/r/branches')).rows.length, (await admin('/api/m/godowns')).length);
    assert.equal((await cashier('/api/r/branches')).status, 403);
    assert.ok((await admin('/api/doctors')).includes('Dr. Test'));
    const dsh = ok(await cashier('/api/dash'));
    assert.equal(dsh.shift_open, false); assert.equal(dsh.backup_copy, undefined);

    step = 'csv / paste parser';
    const { parseDelimited, sheetObjects } = require('./public/xlsx.js');
    assert.deepEqual(parseDelimited('code,name\r\n"A,1","He said ""hi"""\n'), [['code', 'name'], ['A,1', 'He said "hi"']]);
    assert.deepEqual(sheetObjects(parseDelimited('Code\tExpiry\nX\t31/12/2099\n\t\n')), [{ code: 'X', expiry: '2099-12-31' }]);
    assert.deepEqual(parseDelimited('a;b\n1;2'), [['a', 'b'], ['1', '2']]);

    step = 'barcode';
    const { C128, code128 } = require('./public/code128.js');
    assert.equal(new Set(C128).size, 107);
    C128.forEach((p, i) => assert.equal([...p].reduce((s, d) => s + +d, 0), i === 106 ? 13 : 11));
    assert.equal(code128('A'), C128[104] + C128[33] + C128[34] + C128[106]);
    console.log('ALL CHECKS PASSED');
  } catch (e) {
    console.error(`FAILED at step "${step}":`, e);
    process.exitCode = 1;
  } finally {
    server.close();
    fs.rmSync(process.env.BACKUP_DIR, { recursive: true, force: true });
  }
});
