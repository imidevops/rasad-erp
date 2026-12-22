// Browser test of every screen in a private headless Chrome (own temp profile): node ui-test.js
// Optional: CHROME=<path to chrome.exe>, SHOT_DIR=<folder> to save screenshots.
'use strict';
const os = require('node:os');
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');
const zlib = require('node:zlib');
const assert = require('node:assert/strict');
process.env.DB_FILE = ':memory:';
process.env.BACKUP_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'rasad-uibk-'));
process.env.ADMIN_PASSWORD = 'test-only-' + Date.now();
const { server } = require('./server');

const CHROME = process.env.CHROME || ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  '/usr/bin/google-chrome', '/usr/bin/chromium', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].find(p => fs.existsSync(p));
if (!CHROME) { console.log('SKIPPED: no Chrome / Edge found (set CHROME=...)'); process.exit(0); }
const sleep = ms => new Promise(r => setTimeout(r, ms));
// Smallest valid .xlsx (zip of XML files), to test the browser's Excel reader.
function makeXlsx(files) {
  const parts = [], central = [];
  let off = 0;
  for (const [name, text] of Object.entries(files)) {
    const data = Buffer.from(text), comp = zlib.deflateRawSync(data), nb = Buffer.from(name), crc = zlib.crc32(data);
    const lh = Buffer.alloc(30), ch = Buffer.alloc(46);
    lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(20, 4); lh.writeUInt16LE(8, 8); lh.writeUInt32LE(crc, 14); lh.writeUInt32LE(comp.length, 18); lh.writeUInt32LE(data.length, 22); lh.writeUInt16LE(nb.length, 26);
    ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(20, 4); ch.writeUInt16LE(20, 6); ch.writeUInt16LE(8, 10); ch.writeUInt32LE(crc, 16); ch.writeUInt32LE(comp.length, 20); ch.writeUInt32LE(data.length, 24);
    ch.writeUInt16LE(nb.length, 28); ch.writeUInt32LE(off, 42);
    parts.push(lh, nb, comp); central.push(ch, nb); off += 30 + nb.length + comp.length;
  }
  const cd = Buffer.concat(central), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(central.length / 2, 8); end.writeUInt16LE(central.length / 2, 10); end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(off, 16);
  return Buffer.concat([...parts, cd, end]);
}

// ---- minimal Chrome DevTools Protocol client ----
async function cdp(wsUrl) {
  const ws = new WebSocket(wsUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  let id = 0;
  const wait = new Map(), handlers = [];
  ws.onmessage = ev => {
    const m = JSON.parse(ev.data);
    if (m.id && wait.has(m.id)) { const { res, rej } = wait.get(m.id); wait.delete(m.id); m.error ? rej(new Error(m.error.message)) : res(m.result); }
    else handlers.forEach(h => h(m));
  };
  return {
    send: (method, params = {}) => new Promise((res, rej) => { wait.set(++id, { res, rej }); ws.send(JSON.stringify({ id, method, params })); }),
    on: h => handlers.push(h),
    close: () => ws.close(),
  };
}

server.listen(0, async () => {
  const base = `http://localhost:${server.address().port}`;
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'rasad-chrome-'));
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--disable-extensions',
    `--user-data-dir=${profile}`, '--remote-debugging-port=0', '--window-size=1400,900', 'about:blank'], { stdio: 'ignore' });
  let step = 'start', c;
  const errors = [];
  try {
    // ---- data through the API ----
    let cookie = '';
    const call = async (url, body) => {
      const r = await fetch(base + url, body ? { method: 'POST', headers: { cookie, 'content-type': 'application/json' }, body: JSON.stringify(body) } : { headers: { cookie } });
      cookie = r.headers.get('set-cookie')?.split(';')[0] || cookie;
      const j = await r.json();
      assert.ok(r.ok, `${url}: ${j.error}`);
      return j;
    };
    await call('/api/login', { username: 'admin', password: process.env.ADMIN_PASSWORD });
    const pcm = (await call('/api/m/items', { code: 'PCM', barcode: '8961234567890', name: 'Paracetamol 500mg Tab', generic: 'Paracetamol', company: 'Alpha', pcs: 10, sale_price: 30, sale_price2: 28, reorder_level: 150 })).id;
    const omz = (await call('/api/m/items', { code: 'OMZ', name: 'Omeprazole 20mg Cap', generic: 'Omeprazole', company: 'Beta', pcs: 14, sale_price: 210, tax_pct: 0 })).id;
    const fev = (await call('/api/m/items', { code: 'FEV', name: 'Feverin 500mg Tab', generic: 'paracetamol ', company: 'Gamma', pcs: 10, sale_price: 32 })).id;
    await call('/api/m/accounts', { code: '2201', name: 'Test Supplier', type: 'liability', party: 'supplier' });
    await call('/api/m/accounts', { code: '1201', name: 'Test Clinic', type: 'asset', party: 'customer', area: 'Saddar', price_level: 2, credit_limit: 100000 });
    await call('/api/m/users', { username: 'cash1', password: 'test-only-cashier', role: 'cashier' });
    await call('/api/docs', { type: 'ADJ', opening: true, godown_id: 1, lines: [{ item_id: pcm, qty: 100, rate: 22, batch: 'A1', expiry: '2099-01-01' }, { item_id: omz, qty: 40, rate: 150 }, { item_id: fev, qty: 30, rate: 24 }] });

    // ---- connect to the headless browser ----
    step = 'chrome';
    const portFile = path.join(profile, 'DevToolsActivePort');
    for (let i = 0; i < 100 && !fs.existsSync(portFile); i++) await sleep(100);
    const port = fs.readFileSync(portFile, 'utf8').split('\n')[0].trim();
    let page;
    for (let i = 0; i < 50 && !page; i++) { page = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find(t => t.type === 'page'); if (!page) await sleep(100); }
    c = await cdp(page.webSocketDebuggerUrl);
    c.on(m => {
      if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text);
      if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') errors.push(m.params.args.map(a => a.value ?? a.description).join(' '));
    });
    await c.send('Runtime.enable');
    await c.send('Page.enable');
    const ev = async expr => {
      const r = await c.send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      if (r.exceptionDetails) throw new Error(`${expr.slice(0, 80)}… → ${r.exceptionDetails.exception?.description || r.exceptionDetails.text}`);
      return r.result.value;
    };
    const until = async (expr, what = expr, ms = 5000) => {
      for (const end = Date.now() + ms; Date.now() < end; await sleep(80)) if (await ev(`!!(${expr})`).catch(() => false)) return;
      throw new Error('Timed out waiting for: ' + what + ' | toast: ' + await ev("document.querySelector('#toast')?.textContent").catch(() => ''));
    };
    const shot = async name => {
      if (!process.env.SHOT_DIR) return;
      fs.mkdirSync(process.env.SHOT_DIR, { recursive: true });
      await sleep(350); // let slide-in panels finish
      fs.writeFileSync(path.join(process.env.SHOT_DIR, name + '.png'), Buffer.from((await c.send('Page.captureScreenshot')).data, 'base64'));
    };
    const helpers = `window.T = {
      q: s => document.querySelector(s),
      fire(e) { e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); },
      set(s, v) { const e = T.q(s); if (!e) throw new Error('missing ' + s); e.value = v; T.fire(e); },
      pick(s, text) { const e = T.q(s); const o = [...e.options].find(o => o.text.includes(text)); if (!o) throw new Error('no option ' + text); e.value = o.value; T.fire(e); },
      key(s, key, extra) { (s ? T.q(s) : document.activeElement || document).dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...extra })); },
      btn(text) { const b = [...document.querySelectorAll('button')].find(b => b.textContent.trim().startsWith(text)); if (!b) throw new Error('no button ' + text); b.click(); },
      rows: () => document.querySelectorAll('#lines tr').length,
      err: () => document.querySelector('main .err')?.textContent || '',
    }; true`;
    const open = async (hash, ready) => {
      await ev(`location.hash = ${JSON.stringify(hash)}; true`);
      await until(ready, `${hash} ready`);
    };
    const scan = async (text, n) => { await ev(`T.set('#find', ${JSON.stringify(text)}); T.key('#find', 'Enter'); true`); await until(`T.rows() === ${n}`, `line ${n} after ${text}`); };
    const save = async () => { await ev("T.key(null, 'F9'); true"); await until("location.hash.startsWith('#/view/')", 'saved document view'); return ev('location.hash.split("/")[2]'); };

    step = 'login';
    await c.send('Page.navigate', { url: base + '/' });
    await until("document.querySelector('form.login')", 'login form');
    await ev(helpers);
    await ev(`T.set('[name=u]', 'admin'); T.set('[name=p]', ${JSON.stringify(process.env.ADMIN_PASSWORD)}); T.q('form.login').requestSubmit(); true`);
    await until("document.querySelector('.kpis') && document.querySelector('#trend')", 'dashboard with chart');
    await until("!T.q('#badge').hidden", 'alert badge');
    await shot('01-dashboard');

    step = 'no classic bars here, Ctrl+K search, item 360';
    assert.equal(await ev("!!T.q('#menubar') || !!T.q('#toolbar')"), false, 'menu bar / toolbar belong to portal/ only');
    await open('#/r/expiry', "T.q('#out table')");
    await ev("T.key(null, 'k', { ctrlKey: true }); true");
    await until("T.q('#pal').open", 'command palette');
    await ev("T.set('#palq', 'feverin'); true");
    await until("/Feverin/.test(T.q('#palres').textContent)", 'search result');
    await ev("T.key('#palq', 'Enter'); true");
    await until("document.body.classList.contains('drawer-open') && /Same generic/.test(T.q('#dbody').textContent)", 'item 360 drawer');
    assert.match(await ev("T.q('#dbody').textContent"), /Paracetamol 500mg Tab/); // substitute listed
    await ev("T.key(null, 'Escape'); true");
    await until("!document.body.classList.contains('drawer-open')", 'drawer closed');
    await ev("T.q('#bell').click(); true");
    await until("!T.q('#notes').hidden && T.q('#notes .note')", 'alerts list');
    await ev("T.q('#theme').click(); true");
    assert.equal(await ev('document.documentElement.dataset.theme'), 'dark');
    await shot('01b-dashboard-dark');
    await ev("T.q('#theme').click(); true");

    step = 'substitutes, hold and resume bill';
    await open('#/doc/SALE', "T.q('#find')");
    await scan('Paracetamol 500mg Tab', 1);
    await until("T.q('#subs [data-sub]')", 'same generic chips');
    await ev("T.q('#subs [data-sub]').click(); true");
    await until("T.rows() === 2", 'substitute added');
    await ev("T.q('#hold').click(); true");
    await until("T.q('#heldn')?.textContent === '1' && T.rows() === 0", 'bill held, form cleared');
    await ev("T.q('#held').click(); true");
    await until("T.q('[data-resume]')", 'held list');
    await ev("T.q('[data-resume]').click(); true");
    await until("T.rows() === 2 && T.q('#heldn').textContent === '0'", 'bill resumed');
    await ev("window.__ok = confirm; window.confirm = () => true; true");
    await open('#/', "T.q('.kpis')");
    await ev("window.confirm = window.__ok; true");

    step = 'sale with price level, barcode, generic search, loose piece, paid now';
    await ev("T.key(null, 'F2'); true");
    await until("T.q('#find')", 'sale form');
    await ev("T.pick('#party', 'Test Clinic'); true");
    await until("T.q('#level').value === '2'", 'price level 2 from party');
    await scan('8961234567890', 1);
    assert.equal(await ev("T.q('[data-i=\"0\"][data-k=\"rate\"]').value"), '28');
    assert.equal(await ev("document.activeElement.dataset.k"), 'qty'); // cursor jumps to qty at once
    await ev("T.set('[data-i=\"0\"][data-k=\"qty\"]', 2); true");
    await scan('omepra', 2);
    await ev("T.set('[data-i=\"1\"][data-k=\"unit\"]', 'pc'); true");
    await until("T.q('[data-i=\"1\"][data-k=\"rate\"]').value === '15'", 'piece rate 210/14');
    await ev("T.set('[data-i=\"1\"][data-k=\"qty\"]', 4); T.set('#paid', 50); true");
    assert.equal(await ev("T.q('#total').textContent"), '116.00'); // 2x28 + 4x15
    await ev("T.key(null, 'h', { ctrlKey: true }); true");
    await until("T.q('#dlg').open", 'history dialog');
    await ev("T.q('#dlg').close(); true");
    await shot('02-sale-form');
    const saleId = await save();
    assert.match(await ev("T.q('.doc').textContent"), /Total: 116\.00/);
    assert.match(await ev("T.q('.doc').textContent"), /Paid on SALE #1/);
    await shot('03-sale-view');

    step = 'edit sale';
    await open(`#/edit/${saleId}`, "T.rows() === 2");
    await ev(helpers);
    await ev("T.set('[data-i=\"0\"][data-k=\"qty\"]', 3); true");
    await save();
    assert.match(await ev("T.q('.doc').textContent"), /Total: 144\.00/);
    assert.match(await ev("T.q('.doc').textContent"), /Changed by admin/);

    step = 'cancel sale';
    await ev("window.confirm = () => true; T.btn('Cancel document'); true");
    await until("/CANCELLED/.test(T.q('.doc').textContent)", 'cancelled stamp');

    step = 'purchase with batch and bonus, paid now';
    await ev("T.key(null, 'F3'); true");
    await until("T.q('#find')", 'purchase form');
    await ev("T.pick('#party', 'Test Supplier'); T.set('#ref', 'SI-1'); true");
    await scan('PCM', 1);
    assert.equal(await ev("document.activeElement.dataset.k"), 'batch');
    await ev("T.set('[data-i=\"0\"][data-k=\"batch\"]', 'B9'); T.set('[data-i=\"0\"][data-k=\"expiry\"]', '2099-05-01'); T.set('[data-i=\"0\"][data-k=\"qty\"]', 10); T.set('[data-i=\"0\"][data-k=\"bonus\"]', 1); T.set('[data-i=\"0\"][data-k=\"rate\"]', 20); T.set('#paid', 100); true");
    await save();
    assert.match(await ev("T.q('.doc').textContent"), /B9/);

    step = 'physical count';
    await open('#/doc/ADJ', "T.q('#count')");
    await ev("T.q('#count').checked = true; T.fire(T.q('#count')); true");
    await scan('OMZ', 1);
    await ev("T.set('[data-i=\"0\"][data-k=\"counted\"]', 38); true");
    assert.equal(await ev("T.q('#q0').textContent"), '-2'); // system 40, counted 38
    await save();

    step = 'quotation, copy into sale, convert PO';
    await open('#/doc/QUO', "T.q('#find')");
    await ev("T.pick('#party', 'Test Clinic'); true");
    await scan('PCM', 1);
    await save();
    await open('#/doc/SALE', "T.q('#cload')");
    await ev("T.set('#ctype', 'QUO'); T.set('#cno', 1); T.q('#cload').click(); true");
    await until("T.rows() === 1", 'lines copied from quotation');
    assert.match(await ev("T.q('#party').selectedOptions[0].text"), /Test Clinic/);
    await save();
    await open('#/doc/PO', "T.q('#find')");
    await ev("T.pick('#party', 'Test Supplier'); true");
    await scan('OMZ', 1);
    await save();
    await ev("T.btn('Receive (purchase)'); true");
    await until("location.hash === '#/doc/PUR' && T.rows() === 1", 'purchase prefilled from PO');
    await ev("T.set('[data-i=\"0\"][data-k=\"batch\"]', 'PO1'); true");
    await save();

    step = 'vouchers';
    await open('#/doc/CPV', "T.q('#rows select')");
    await ev("T.pick('[data-i=\"0\"][data-k=\"account_id\"]', 'Rent'); T.set('[data-i=\"0\"][data-k=\"debit\"]', 500); true");
    await save();
    assert.match(await ev("T.q('.doc').textContent"), /1001 Cash in Hand/);
    await open('#/doc/JV', "T.q('#rows select')");
    await ev("T.pick('[data-i=\"0\"][data-k=\"account_id\"]', 'Bank'); T.set('[data-i=\"0\"][data-k=\"debit\"]', 10); T.key(null, 'F9'); true");
    await until("/do not match/.test(T.q('#toast').textContent)", 'unbalanced JV refused');

    step = 'masters';
    await open('#/m/items', "T.q('#f')");
    await ev("T.set('#f [name=name]', 'New Test Item'); T.set('#f [name=code]', 'NEW1'); T.q('#f').requestSubmit(); true");
    await until("/New Test Item/.test(T.q('#list').textContent)", 'new item in list');
    await ev("T.q('[data-nav=first]').click(); true");
    await until("/Record 1 of/.test(T.q('#fpos').textContent) && T.q('#f [name=name]').value !== ''", 'first record in Detail tab');
    await ev("T.q('[data-nav=next]').click(); true");
    await until("/Record 2 of/.test(T.q('#fpos').textContent)", 'next record');
    await ev("T.btn('List'); true");
    await until("!T.q('#tab-list').hidden", 'List tab');
    await shot('04a-items-list');
    await ev("T.q('#list [data-v]').click(); true");
    await until("document.body.classList.contains('drawer-open')", 'item 360 from list');
    await shot('04b-item-360');
    await ev("T.key(null, 'Escape'); true");
    await open('#/m/groups', "T.q('#f .rights')");
    await ev("T.set('#f [name=name]', 'store'); document.querySelectorAll('#f .rights input').forEach(c => c.checked = ['SALE','reports'].includes(c.value)); T.q('#f').requestSubmit(); true");
    await until("/SALE,reports/.test(T.q('#list').textContent)", 'group saved');
    await open('#/m/users', "T.q('#f [name=role]')");
    assert.ok(await ev("[...T.q('#f [name=role]').options].some(o => o.value === 'store')"));
    await open('#/m/accounts', "T.q('#f')");
    await shot('04-accounts');

    step = 'reports';
    const reports = await ev('Object.keys(REPORTS)');
    for (const r of reports) {
      await open('#/r/' + r, "T.q('#p')");
      if (r === 'ledger') await ev("T.pick('[name=account_id]', 'Cash in Hand'); true");
      if (r === 'stock_ledger' || r === 'recall') await ev("T.pick('[name=item_id]', 'Paracetamol'); true");
      await ev("T.q('#p').requestSubmit(); true");
      await until("T.q('#out table') || T.q('#out .err')", 'report ' + r);
      assert.equal(await ev("T.q('#out .err')?.textContent || ''"), '', 'report ' + r);
    }
    const bs = await ev("[...document.querySelectorAll('#out tr')].map(t => t.textContent)");
    assert.ok(bs.length > 0);
    await open('#/r/balance', "T.q('#out table')");
    const tot = await ev("[...document.querySelectorAll('#out tr.tot td:last-child')].map(t => t.textContent)");
    assert.equal(tot[0], tot[1], 'balance sheet totals');
    await shot('05-balance-sheet');
    await open('#/r/autopo', "T.q('#out table')");
    await ev("T.q('#mkpo').click(); true");
    await until("location.hash === '#/doc/PO' && T.rows() > 0", 'PO from auto purchase order');

    step = 'new: patient, allergy / interaction / same-salt alerts, scheme, doctor, WhatsApp, SMS';
    await call('/api/m/schemes', { name: 'Alpha 10+1', company: 'Alpha', doc_type: 'SALE', min_qty: 10, bonus: 1 });
    await call('/api/m/interactions', { generic_a: 'Paracetamol', generic_b: 'Omeprazole', severity: 'major', note: 'test pair only' });
    await open('#/m/patients', "T.q('#f [name=allergies]')");
    await ev("T.set('#f [name=name]', 'Ui Patient'); T.set('#f [name=phone]', '0300-7654321'); T.set('#f [name=allergies]', 'paracetamol'); T.q('#f').requestSubmit(); true");
    await until("/Ui Patient/.test(T.q('#list').textContent)", 'patient saved');
    await open('#/doc/SALE', "T.q('#patient')");
    await ev("T.pick('#patient', 'Ui Patient'); true");
    await scan('PCM', 1);
    await until("T.q('#alerts .alert.crit') && /allergic/.test(T.q('#alerts').textContent)", 'allergy alert');
    await scan('OMZ', 2);
    await until("/Interaction \\(major\\)/.test(T.q('#alerts').textContent)", 'interaction alert');
    await scan('FEV', 3);
    await until("/Same salt twice/.test(T.q('#alerts').textContent)", 'same salt alert');
    await ev("T.set('[data-i=\"0\"][data-k=\"qty\"]', '10'); true");
    await until("T.q('[data-i=\"0\"][data-k=\"bonus\"]').value === '1' && /Scheme/.test(T.q('#sch0').textContent)", 'scheme bonus filled');
    await ev("T.set('#doctor', 'Dr. Ui'); T.set('#refill', '30'); true");
    await shot('07-sale-alerts');
    const sid = await save();
    await until("/Patient: Ui Patient/.test(T.q('.doc').textContent) && /Doctor: Dr. Ui/.test(T.q('.doc').textContent)", 'patient and doctor on bill');
    assert.match(await ev("T.q('#wa').href"), /^https:\/\/wa\.me\/923007654321\?text=/);
    await ev("window.prompt = () => null; T.q('#sms').click(); true");
    await until("/outbox|queued/.test(T.q('#toast').textContent)", 'SMS queued');
    await open('#/m/patients', "T.q('#list [data-p]')");
    await ev("T.q('#list [data-p]').click(); true");
    await until("document.body.classList.contains('drawer-open') && /Prescription history/.test(T.q('#dbody').textContent) && /Refill due/.test(T.q('#dbody').textContent)", 'patient drawer');
    await shot('08-patient');
    await ev("T.key(null, 'Escape'); true");
    await open('#/doc/SALE', "T.q('#camb')");
    await ev("T.q('#camb').click(); true");
    await until("/amera|barcode/i.test(T.q('#toast').textContent) || T.q('#cam').open", 'camera button answers');
    await ev("T.q('#cam').open && T.q('#cam').close(); true");

    step = 'new: shift closing';
    await open('#/shift', "T.q('#oc') || T.q('#close')");
    if (await ev("!!T.q('#oc')")) { await ev("T.set('#oc', '1000'); T.q('#open').click(); true"); await until("T.q('#close')", 'shift open'); }
    await ev("T.set('[data-n=\"1000\"]', '1'); true");
    await until("T.q('#cnt').textContent === '1,000.00'", 'counted total');
    await ev("window.confirm = () => true; T.q('#close').click(); true");
    await until("/Z-report/.test(T.q('main h2').textContent) && /Difference/.test(T.q('main').textContent)", 'Z-report');
    await shot('09-z-report');

    step = 'new: expiry claims';
    await call('/api/docs', { type: 'PUR', party_id: (await call('/api/m/accounts?q=Test Supplier'))[0].id, godown_id: 1, lines: [{ item_id: omz, qty: 1, rate: 150, batch: 'OLD1', expiry: '2020-01-01' }] });
    await open('#/claims', "T.q('[data-claim]')");
    await ev("T.q('[data-claim]').click(); true");
    await until("T.q('[data-st=sent]')", 'claim in register');
    await ev("window.prompt = () => 'REF-9'; T.q('[data-st=sent]').click(); true");
    await until("/REF-9/.test(T.q('#reg').textContent) && /sent/.test(T.q('#reg').textContent)", 'claim sent');
    await shot('10-claims');

    step = 'new: import (paste from Excel, .xlsx reader)';
    await open('#/import', "T.q('#paste')");
    await ev("T.set('#paste', 'Code\\tName\\tSale Price\\nIMP1\\tPasted Item\\t44\\n'); true");
    await until("T.q('#nr').textContent === '1' && /Pasted Item/.test(T.q('#prev').textContent)", 'paste preview');
    await ev("T.q('#go').click(); true");
    await until("/1 new/.test(T.q('#toast').textContent)", 'import done');
    const ns = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"';
    const xl = makeXlsx({
      'xl/sharedStrings.xml': `<sst ${ns}>${['Code', 'Name', 'Sale Price', 'Expiry', 'XL1', 'Excel Item'].map(t => `<si><t>${t}</t></si>`).join('')}</sst>`,
      'xl/worksheets/sheet1.xml': `<worksheet ${ns}><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c><c r="C1" t="s"><v>2</v></c><c r="D1" t="s"><v>3</v></c></row>
        <row r="2"><c r="A2" t="s"><v>4</v></c><c r="B2" t="s"><v>5</v></c><c r="C2"><v>45.5</v></c><c r="D2"><v>46023</v></c></row></sheetData></worksheet>`,
    }).toString('base64');
    const parsed = JSON.parse(await ev(`(async () => JSON.stringify(sheetObjects(await readXlsx(Uint8Array.from(atob('${xl}'), c => c.charCodeAt(0)).buffer))))()`));
    assert.deepEqual(parsed, [{ code: 'XL1', name: 'Excel Item', sale_price: '45.5', expiry: '2026-01-01' }]);

    step = 'new: camera / scanner stock count';
    await open('#/scan', "T.q('#find')");
    for (let i = 0; i < 3; i++) await ev("T.set('#find', 'OMZ'); T.key('#find', 'Enter'); true");
    await until("T.q('#rows input')?.value === '3' && !/…/.test(T.q('#rows').textContent)", 'counted 3 with system stock');
    await ev("T.q('#post').click(); true");
    await until("location.hash === '#/doc/ADJ' && T.rows() === 1", 'differences in stock adjustment');
    await ev("window.confirm = () => true; true");

    step = 'new: settings, outbox, branch / margin reports';
    await open('#/settings', "T.q('#f [name=point_value]')");
    await ev("T.set('#f [name=min_margin]', '12'); T.q('#f').requestSubmit(); true");
    await until("/Settings saved/.test(T.q('#toast').textContent)", 'settings saved');
    await open('#/messages', "T.q('main table')");
    assert.match(await ev("T.q('main table').textContent"), /queued/);
    await open('#/r/margin', "T.q('#out table')");
    await open('#/r/refills?days=60', "T.q('#out table')");
    assert.match(await ev("T.q('#out').textContent"), /Ui Patient/);
    assert.match(await ev("T.q('#out a.wa').href"), /wa\.me\/923007654321/);
    await shot('11-refills');

    step = 'labels';
    await open('#/labels', "T.q('#find')");
    await ev("T.set('#find', 'PCM'); T.key('#find', 'Enter'); true");
    await until("document.querySelectorAll('#labels svg rect').length > 20", 'barcode drawn');
    await shot('06-labels');

    step = 'all documents list';
    await open('#/list', "T.q('#out table')");
    assert.ok(await ev("document.querySelectorAll('#out tr.muted').length") >= 1, 'cancelled row shown struck out');

    step = 'cashier view';
    await ev("window.confirm = () => true; T.q('#logout').click(); true");
    await until("T.q('form.login')", 'login form after logout');
    await ev("history.replaceState(null, '', '#/'); T.set('[name=u]', 'cash1'); T.set('[name=p]', 'test-only-cashier'); T.q('form.login').requestSubmit(); true");
    await until("T.q('.kpis')", 'cashier dashboard');
    const nav = await ev("T.q('#nav').textContent");
    assert.ok(nav.includes('Sale (cash / credit)') && !nav.includes('Purchase (GRN)') && !nav.includes('Trial balance'));
    assert.ok(nav.includes('Patients') && nav.includes('Shift / cash closing') && !nav.includes('Expiry claims') && !nav.includes('Settings'));
    await open('#/doc/SALE', "T.q('#find')");
    assert.equal(await ev("!!T.q('#margin')"), false, 'margin hidden from cashier');
    await open('#/list', "T.q('#out table') || T.q('#out .err')");
    assert.equal(await ev("T.q('#out .err')?.textContent || ''"), '', 'cashier document list');

    assert.deepEqual(errors, [], 'browser console errors');
    console.log(`UI CHECKS PASSED (${reports.length} reports opened)`);
  } catch (e) {
    console.error(`UI FAILED at step "${step}":`, e.message);
    if (errors.length) console.error('Browser errors:', errors);
    process.exitCode = 1;
  } finally {
    c?.close();
    const gone = new Promise(r => chrome.once('exit', r));
    if (process.platform === 'win32') { // also its child processes, which keep the profile folder locked
      const tk = spawn('taskkill', ['/pid', String(chrome.pid), '/T', '/F'], { stdio: 'ignore' });
      await Promise.race([new Promise(r => tk.once('exit', r)), sleep(5000)]);
    } else chrome.kill();
    await Promise.race([gone, sleep(5000)]);
    await sleep(500);
    server.close();
    for (const d of [profile, process.env.BACKUP_DIR]) {
      try { fs.rmSync(d, { recursive: true, force: true, maxRetries: 20, retryDelay: 500 }); } catch { console.log('Note: could not remove temp folder ' + d); }
    }
  }
});
