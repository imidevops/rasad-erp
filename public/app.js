'use strict';
/* global code128svg */
const $ = (s, el = document) => el.querySelector(s);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const fmt = n => (+n || 0).toLocaleString('en-PK', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const num = n => (+n || 0).toLocaleString('en-PK', { maximumFractionDigits: 2 });
const rs = n => 'Rs ' + (+n || 0).toLocaleString('en-PK', { maximumFractionDigits: 0 });
const r4 = n => Math.round(n * 1e4) / 1e4;
const today = () => new Date(Date.now() - new Date().getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
const main = $('#main');
let ME = null, DIRTY = false, DASH = null;
const cache = {};

const ICONS = {
  home: 'M3 11l9-8 9 8M5 10v10h5v-6h4v6h5V10', cart: 'M3 4h2l2.4 11h11l2-8H6.2M9 20.5a1 1 0 100-2 1 1 0 000 2zM18 20.5a1 1 0 100-2 1 1 0 000 2z',
  truck: 'M2 6h12v10H2zM14 10h4l3 3v3h-7M6 19a2 2 0 100-4 2 2 0 000 4zM17 19a2 2 0 100-4 2 2 0 000 4z', box: 'M3 7l9-4 9 4v10l-9 4-9-4zM3 7l9 4 9-4M12 11v10',
  wallet: 'M3 7h16a2 2 0 012 2v8a2 2 0 01-2 2H3zM3 7V5h13v2M16 13h2', file: 'M6 3h8l4 4v14H6zM14 3v4h4M9 12h6M9 16h6',
  chart: 'M4 20V10M10 20V4M16 20v-7M22 20H2', sliders: 'M4 6h9M17 6h3M4 12h3M11 12h9M4 18h11M19 18h1M15 4v4M9 10v4M17 16v4',
  search: 'M11 18a7 7 0 100-14 7 7 0 000 14zM21 21l-5-5', bell: 'M6 16v-5a6 6 0 0112 0v5l2 2H4zM10 20a2 2 0 004 0',
  moon: 'M20 14.5A8 8 0 119.5 4a6.5 6.5 0 0010.5 10.5z', sun: 'M12 16.5a4.5 4.5 0 100-9 4.5 4.5 0 000 9zM12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4',
  logout: 'M9 21H5V3h4M16 17l5-5-5-5M21 12H9', menu: 'M4 6h16M4 12h16M4 18h16', alert: 'M12 3l10 18H2zM12 10v4M12 17.5v.01',
  clock: 'M12 21a9 9 0 100-18 9 9 0 000 18zM12 7v5l3 2', plus: 'M12 5v14M5 12h14', barcode: 'M4 5v14M8 5v14M11 5v14M15 5v14M18 5v14M20 5v14',
  users: 'M9 11a4 4 0 100-8 4 4 0 000 8zM2 21v-1a6 6 0 0114 0v1M17 11a3 3 0 000-6M22 21v-1a5 5 0 00-4-5', eye: 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM12 15a3 3 0 100-6 3 3 0 000 6z',
  pause: 'M8 5v14M16 5v14', shield: 'M12 3l8 3v6c0 5-4 8-8 9-4-1-8-4-8-9V6z', keyboard: 'M3 6h18v12H3zM7 10h.01M11 10h.01M15 10h.01M7 14h10',
  x: 'M6 6l12 12M18 6L6 18', backup: 'M4 4v6h6M20 20v-6h-6M5.5 15a8 8 0 0013.6 3M18.5 9A8 8 0 004.9 6', pill: 'M10.5 3.5a5 5 0 017 7l-7 7a5 5 0 01-7-7zM7 7l10 10',
  trend: 'M3 17l6-6 4 4 8-8M15 7h6v6', cash: 'M2 6h20v12H2zM12 15a3 3 0 100-6 3 3 0 000 6zM6 9v.01M18 15v.01', check: 'M5 12l5 5 9-10',
  receive: 'M12 3v12M7 10l5 5 5-5M4 21h16', layers: 'M12 3l9 5-9 5-9-5zM3 13l9 5 9-5',
  save: 'M5 3h11l3 3v15H5zM8 3v6h8V3M8 21v-7h8v7', edit: 'M4 20h4L19 9l-4-4L4 16zM13 7l4 4', trash: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13',
  first: 'M6 5v14M18 6l-7 6 7 6', prev: 'M15 6l-6 6 6 6', next: 'M9 6l6 6-6 6', last: 'M18 5v14M6 6l7 6-7 6',
  print: 'M7 9V3h10v6M7 17H4v-7h16v7h-3M7 14h10v7H7z',
  camera: 'M3 7h4l2-3h6l2 3h4v13H3zM12 17a4 4 0 100-8 4 4 0 000 8z', upload: 'M12 16V4M7 9l5-5 5 5M4 20h16',
  chat: 'M4 4h16v12H8l-4 4zM8 9h8M8 12h5', gift: 'M3 9h18v4H3zM5 13h14v8H5zM12 9v12M12 9c-2-4-6-4-6-1s4 1 6 1c2 0 6 2 6-1s-4-3-6 1',
  user: 'M12 11a4 4 0 100-8 4 4 0 000 8zM4 21v-1a8 8 0 0116 0v1',
};
const ico = (n, cls = '') => `<svg class="ic ${cls}" viewBox="0 0 24 24" aria-hidden="true"><path d="${ICONS[n]}"/></svg>`;

async function api(url, body) {
  const r = await fetch(url, body === undefined ? {} : { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (r.status === 401 && url !== '/api/login') { ME = null; loginPage(); throw new Error('Please log in'); }
  if (!r.ok) throw new Error(j.error || r.statusText);
  return j;
}
const master = async t => (cache[t] ??= await api('/api/m/' + t));
function toast(msg, err) {
  const t = $('#toast');
  t.textContent = msg;
  t.className = err ? 'err show' : 'show';
  clearTimeout(toast.t);
  toast.t = setTimeout(() => (t.className = ''), Math.max(4000, msg.length * 60)); // long messages stay longer
}
const can = r => ME.rights.includes(r);
const options = (list, sel, label = x => x.name) => list.map(x => `<option value="${esc(x.id)}" ${String(sel) === String(x.id) ? 'selected' : ''}>${esc(label(x))}</option>`).join('');
const stockText = (pieces, pcs) => pcs > 1 ? `${Math.trunc(pieces / pcs)} packs + ${num(pieces - Math.trunc(pieces / pcs) * pcs)} pcs` : `${num(pieces)}`;
const expiryPill = exp => {
  if (!exp) return '';
  const d = Math.round((Date.parse(exp) - Date.parse(today())) / 864e5);
  const [c, t] = d < 0 ? ['crit', 'Expired'] : d <= 30 ? ['serious', `${d} days`] : d <= 90 ? ['warn', `${d} days`] : ['good', 'OK'];
  return `<span class="pill ${c}">${t}</span>`;
};

// WhatsApp click-to-chat: opens the user's own WhatsApp with the text ready; nothing is sent by the server.
// Assumption: Pakistani numbers, 03xx... becomes 923xx...
const waNum = p => { let d = String(p || '').replace(/\D/g, ''); if (d.startsWith('00')) d = d.slice(2); else if (d.startsWith('0')) d = '92' + d.slice(1); return d.length >= 10 ? d : ''; };
const waLink = (phone, text) => `https://wa.me/${waNum(phone)}?text=${encodeURIComponent(text)}`;
async function smsQueue(phone, body, kind) {
  const to = phone || prompt('Phone number for the SMS');
  if (!to) return;
  try {
    const r = await api('/api/messages', { to, body, kind });
    toast(r.gateway ? 'SMS queued, it goes out within a minute' : 'SMS saved in the outbox (no SMS gateway set up yet)');
  } catch (e) { toast(e.message, true); }
}

// Phone camera barcode reading (Chrome on Android). Calls onCode for each new code; keepOpen = count many.
async function cameraScan(onCode, keepOpen) {
  if (!('BarcodeDetector' in window)) return toast('This browser cannot read barcodes from the camera. Use Chrome on an Android phone, or a USB scanner.', true);
  if (!isSecureContext) return toast('The camera works only over https:// or on localhost', true);
  let stream;
  try { stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } }); }
  catch (e) { return toast('Camera not available: ' + e.message, true); }
  const dlg = $('#cam'), video = $('#camv'), det = new BarcodeDetector();
  let alive = true, last = '', at = 0;
  const stop = () => { alive = false; stream.getTracks().forEach(t => t.stop()); if (dlg.open) dlg.close(); };
  dlg.onclose = stop;
  video.srcObject = stream; await video.play();
  $('#camlast').textContent = '–';
  dlg.showModal();
  while (alive) {
    try {
      for (const c of await det.detect(video)) {
        if (c.rawValue === last && Date.now() - at < 2000) continue;
        last = c.rawValue; at = Date.now();
        navigator.vibrate?.(60);
        $('#camlast').textContent = c.rawValue;
        onCode(c.rawValue);
        if (!keepOpen) return stop();
      }
    } catch { /* frame not ready */ }
    await new Promise(r => setTimeout(r, 250));
  }
}
const findItem = (items, v) => {
  v = String(v).trim().toLowerCase();
  return items.find(i => i.active && [i.barcode, i.code, i.name, i.code && i.code + ' | ' + i.name].some(x => x && String(x).toLowerCase() === v));
};

// ---------- definitions ----------
const DOCS = {
  SALE: { title: 'Sale (cash / credit)', key: 'F2', party: 'customer', paid: true, salesman: true, level: true, bonus: true, from: ['QUO', 'SO'], hold: true },
  SRET: { title: 'Sales Return', key: 'F7', party: 'customer', paid: true, batch: true, from: ['SALE'] },
  QUO: { title: 'Quotation', party: 'customer', salesman: true, level: true, noGodown: true },
  SO: { title: 'Sale Order', party: 'customer', salesman: true, level: true, noGodown: true, from: ['QUO'] },
  REF: { title: 'Refused Sale (not in stock)', party: 'customer', noGodown: true, noRate: true },
  PUR: { title: 'Purchase (GRN)', key: 'F3', party: 'supplier', buy: true, paid: true, batch: true, bonus: true, ref: true, from: ['PO'] },
  PRET: { title: 'Purchase Return', party: 'supplier', buy: true, paid: true, batch: true, ref: true, from: ['PUR'] },
  PO: { title: 'Purchase Order', party: 'supplier', buy: true, bonus: true, noGodown: true },
  TRF: { title: 'Stock Transfer', buy: true, noRate: true },
  ADJ: { title: 'Stock Adjustment / Opening / Count', buy: true, batch: true, count: true },
};
const VOUCHERS = { CPV: ['Cash Payment Voucher', 'F8'], CRV: ['Cash Receipt Voucher'], JV: ['Journal Voucher'] };
const TITLES = { ...Object.fromEntries(Object.entries(DOCS).map(([k, v]) => [k, v.title])), ...Object.fromEntries(Object.entries(VOUCHERS).map(([k, v]) => [k, v[0]])) };
const FIN = new Set(['ledger', 'cashbook', 'parties', 'trial', 'pnl', 'balance', 'profit', 'aging', 'price_changes', 'margin', 'shifts', 'branches']);
const ADMIN_REPORTS = new Set(['activity', 'sessions']);
const D30 = () => new Date(Date.now() - 30 * 864e5 - new Date().getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
const D7 = () => new Date(Date.now() - 7 * 864e5 - new Date().getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
const REPORTS = {
  stock: { title: 'Stock in hand', key: 'F5', params: [['godown_id', 'godown'], ['company', 'text']] },
  stock_ledger: { title: 'Stock ledger (item)', params: [['item_id', 'item'], ['godown_id', 'godown'], ['from', 'date'], ['to', 'date']], manual: true },
  expiry: { title: 'Near expiry', params: [['days', 'number', 90]] },
  reorder: { title: 'Reorder list' },
  autopo: { title: 'Auto purchase order (from sales)', params: [['days', 'number', 30], ['proj_days', 'number', 15], ['company', 'text']] },
  zero: { title: 'Zero / sold-out stock' },
  movement: { title: 'Fast / slow / dead items', params: [['days', 'number', 30]] },
  narcotics: { title: 'Narcotics register', params: [['from', 'date'], ['to', 'date']] },
  refused: { title: 'Refused sales', params: [['from', 'date'], ['to', 'date']] },
  recall: { title: 'Batch recall (who got it)', params: [['item_id', 'item'], ['batch', 'text']], manual: true },
  refills: { title: 'Refills due', params: [['days', 'number', 7]] },
  doctors: { title: 'Doctor-wise sales', params: [['from', 'date', D30], ['to', 'date', today]] },
  sales: { title: 'Daily sales', params: [['from', 'date', D7], ['to', 'date', today]] },
  sales_people: { title: 'User / salesman sales', params: [['from', 'date', today], ['to', 'date', today]] },
  profit: { title: 'Item-wise profit', params: [['from', 'date'], ['to', 'date']] },
  prices: { title: 'Purchase price history', params: [['item_id', 'item']] },
  price_changes: { title: 'Purchase price changes', params: [['from', 'date', D30], ['to', 'date', today]] },
  margin: { title: 'Low margin items', params: [['min', 'number', '']] },
  daybook: { title: 'Day book (audit)', params: [['from', 'date', today], ['to', 'date', today]] },
  cashbook: { title: 'Cash book / daily closing', params: [['from', 'date', today], ['to', 'date', today]] },
  ledger: { title: 'Account ledger', key: 'F6', params: [['account_id', 'account'], ['from', 'date'], ['to', 'date']], manual: true },
  parties: { title: 'Party balances', params: [['party', 'select:customer,supplier']] },
  aging: { title: 'Receivables aging' },
  shifts: { title: 'Shift closings', params: [['from', 'date', D7], ['to', 'date', today]] },
  branches: { title: 'Branch / godown summary' },
  trial: { title: 'Trial balance', params: [['to', 'date']] },
  pnl: { title: 'Profit & loss', params: [['from', 'date'], ['to', 'date']] },
  balance: { title: 'Balance sheet', params: [['to', 'date']] },
  activity: { title: 'Activity log', params: [['from', 'date', today], ['to', 'date', today]] },
  sessions: { title: 'Logged-in users' },
};
const reportRight = r => (ADMIN_REPORTS.has(r) ? 'users' : FIN.has(r) ? 'fin_reports' : 'reports');
const yesNo = 'select:0=No,1=Yes';
const MASTERS = {
  items: { title: 'Medicines & items', key: 'F4', cols: ['code', 'name', 'generic', 'company', 'pcs', 'sale_price', 'location'], fields: [
    ['code'], ['barcode'], ['name', 'Name *'], ['generic', 'Generic / salt'], ['company', 'Manufacturer'], ['category'], ['item_class', 'Class'],
    ['location', 'Rack / location'], ['pack', 'Pack (e.g. 10x10)'], ['pcs', 'Pieces per pack', 'number', 1], ['sale_price', 'Sale price (pack)', 'number'],
    ['sale_price2', 'Sale price 2 (pack)', 'number'], ['cost_price', 'Avg cost (pack)', 'number'], ['tax_pct', 'Tax %', 'number'],
    ['reorder_level', 'Reorder level (packs)', 'number'], ['optimum_level', 'Optimum level (packs)', 'number'], ['max_disc', 'Max sale disc %', 'number'],
    ['lock_price', 'Lock sale price', yesNo], ['narcotic', 'Narcotic', yesNo], ['active', 'Active', 'select:1=Yes,0=No']] },
  accounts: { title: 'Accounts & parties', cols: ['code', 'name', 'type', 'party', 'area', 'phone', 'credit_limit'], fields: [
    ['code'], ['name', 'Name *'], ['type', 'Type', 'select:asset,liability,equity,income,expense'], ['party', 'Party', 'select:=--,customer,supplier'],
    ['contact', 'Contact person'], ['phone'], ['address'], ['city'], ['area', 'Area / route'], ['cnic', 'CNIC'], ['ntn', 'NTN'], ['email'],
    ['credit_limit', 'Credit limit', 'number'], ['credit_days', 'Credit days', 'number'], ['price_level', 'Price level', 'select:1,2']] },
  godowns: { title: 'Godowns', cols: ['name'], fields: [['name', 'Name *']] },
  users: { title: 'Users', cols: ['username', 'role', 'active'], fields: [['username', 'Username *'], ['password', 'New password', 'password'], ['role', 'Group', 'groups'], ['active', 'Active', 'select:1=Yes,0=No']] },
  groups: { title: 'Groups & rights', cols: ['name', 'rights'], fields: [['name', 'Group name *'], ['rights', 'Rights', 'rights']] },
  patients: { title: 'Patients', right: 'SALE', cols: ['name', 'phone', 'age', 'allergies', 'points'], fields: [['name', 'Name *'], ['phone', 'Phone (for WhatsApp / SMS)'],
    ['age', 'Age', 'number'], ['gender', 'Gender', 'select:=--,Male,Female'], ['address'], ['allergies', 'Allergies (comma separated)'], ['notes'], ['active', 'Active', 'select:1=Yes,0=No']] },
  interactions: { title: 'Drug interactions', right: 'items', cols: ['generic_a', 'generic_b', 'severity', 'note'], fields: [['generic_a', 'Generic A *'], ['generic_b', 'Generic B *'],
    ['severity', 'Severity', 'select:moderate,major,minor'], ['note', 'What to tell the patient']],
    hint: 'Warnings on the sale screen come from this list. It is not a complete drug database: keep it checked by your pharmacist.' },
  schemes: { title: 'Company schemes', right: 'items', cols: ['name', 'item', 'company', 'doc_type', 'min_qty', 'bonus', 'disc_pct', 'date_to'], fields: [['name', 'Scheme name'],
    ['item_id', 'Item (blank = whole company)', 'items'], ['company', 'Company'], ['doc_type', 'Applies to', 'select:SALE=Sales,PUR=Purchases'], ['min_qty', 'Buy at least (qty) *', 'number', 1],
    ['bonus', 'Free qty for each lot', 'number'], ['disc_pct', 'Discount %', 'number'], ['date_from', 'Valid from', 'date'], ['date_to', 'Valid to', 'date'], ['active', 'Active', 'select:1=Yes,0=No']],
    hint: 'Example: buy 10, get 1 free = Buy at least 10, Free qty 1. The bill screen fills bonus and discount when the quantity qualifies.' },
};
const masterRight = t => (['users', 'groups'].includes(t) ? 'users' : MASTERS[t]?.right || t);
const RIGHT_LABELS = { edit_docs: 'Edit / cancel saved documents', price_change: 'Sell below locked price / max discount', items: 'Edit items', accounts: 'Edit accounts',
  godowns: 'Edit godowns', reports: 'Stock & sales reports', fin_reports: 'Accounts reports, costs, profit', backup: 'Take backups', users: 'Users, groups, activity log' };
const KEYS = { F1: ['#/', 'Dashboard'], F2: ['#/doc/SALE', 'Sale'], F3: ['#/doc/PUR', 'Purchase'], F4: ['#/m/items', 'Medicines & items'],
  F5: ['#/r/stock', 'Stock in hand'], F6: ['#/r/ledger', 'Account ledger'], F7: ['#/doc/SRET', 'Sales return'], F8: ['#/doc/CPV', 'Cash payment'], F10: ['#/list', 'All documents'] };

// ---------- shell ----------
function go(h) {
  if (DIRTY && !confirm('Leave this form without saving?')) return;
  DIRTY = false;
  if (location.hash === h) render(); else location.hash = h;
}
const drawerOpen = () => document.body.classList.contains('drawer-open');
function closeDrawer() { document.body.classList.remove('drawer-open'); $('#drawer').setAttribute('aria-hidden', 'true'); }
function openDrawer(title, html) {
  $('#dtitle').innerHTML = title; $('#dbody').innerHTML = html;
  document.body.classList.add('drawer-open'); $('#drawer').setAttribute('aria-hidden', 'false'); $('#dclose').focus();
}
document.addEventListener('keydown', e => {
  if (!ME) return;
  if (e.ctrlKey && e.key.toLowerCase() === 'k') { e.preventDefault(); openPalette(); return; }
  if ($('dialog[open]')) return;
  if (e.key === 'Escape' && (drawerOpen() || document.body.classList.contains('nav-open'))) { closeDrawer(); document.body.classList.remove('nav-open'); return; }
  if (KEYS[e.key]) { e.preventDefault(); go(KEYS[e.key][0]); }
  else if (e.key === 'F9' || (e.ctrlKey && e.key.toLowerCase() === 's')) { e.preventDefault(); $('#save')?.click(); }
  else if (e.ctrlKey && e.key.toLowerCase() === 'h' && $('#find')) { e.preventDefault(); $('#hist')?.click(); }
  else if (e.key === '?' && !e.target.closest('input,select,textarea')) showKeys();
  else if (e.key === 'Escape' && !e.target.closest('input,select')) go('#/');
});
addEventListener('hashchange', () => { closeDrawer(); document.body.classList.remove('nav-open'); render(); });
addEventListener('beforeunload', e => { if (DIRTY) e.preventDefault(); });
document.addEventListener('click', e => {
  const a = e.target.closest('a[href^="#"]');
  if (a && DIRTY) { e.preventDefault(); go(a.getAttribute('href')); }
  if (!e.target.closest('.bellwrap')) $('#notes').hidden = true;
});
// One tooltip for every chart mark that carries data-tip.
document.addEventListener('mouseover', e => { const t = e.target.closest('[data-tip]'); if (t) showTip(t.dataset.tip, e); });
document.addEventListener('mousemove', e => { if ($('#tip').classList.contains('show') && e.target.closest('[data-tip]')) placeTip(e); });
document.addEventListener('mouseout', e => { if (e.target.closest('[data-tip]')) $('#tip').classList.remove('show'); });
function showTip(html, e) { const t = $('#tip'); t.innerHTML = html; t.classList.add('show'); placeTip(e); }
function placeTip(e) { const t = $('#tip'); t.style.left = Math.min(innerWidth - t.offsetWidth - 8, e.clientX + 14) + 'px'; t.style.top = (e.clientY - t.offsetHeight - 12) + 'px'; }

// static shell buttons
$('#menu').innerHTML = ico('menu'); $('#search span').innerHTML = ico('search'); $('#help').innerHTML = ico('keyboard');
$('#bell').innerHTML = ico('bell'); $('#dclose').innerHTML = ico('x'); $('#logout').innerHTML = ico('logout');
const setThemeIcon = () => ($('#theme').innerHTML = ico(document.documentElement.dataset.theme === 'dark' ? 'sun' : 'moon'));
setThemeIcon();
$('#theme').onclick = () => {
  const t = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
  document.documentElement.dataset.theme = t; localStorage.setItem('theme', t); setThemeIcon();
};
$('#menu').onclick = () => document.body.classList.toggle('nav-open');
$('#scrim').onclick = () => { closeDrawer(); document.body.classList.remove('nav-open'); };
$('#dclose').onclick = closeDrawer;
$('#search').onclick = () => openPalette();
$('#help').onclick = () => showKeys();
$('#bell').onclick = async () => { const n = $('#notes'); n.hidden = !n.hidden; if (!n.hidden) await refreshNotes(true); };
$('#logout').onclick = async () => {
  if (DIRTY && !confirm('Leave this form without saving?')) return;
  DIRTY = false;
  await api('/api/logout', {}); ME = null; DASH = null; Object.keys(cache).forEach(k => delete cache[k]); loginPage();
};

function loginPage() {
  document.body.classList.add('out');
  closeDrawer();
  $('#nav').innerHTML = ''; $('#who').innerHTML = '';
  const f = (i, t) => `<li>${ico(i)}${t}</li>`;
  main.innerHTML = `<div class="login-wrap"><section class="hero"><a class="brand" href="#/"><img src="/logo.svg" alt="" width="40" height="40"><span>Rasad<b>ERP</b></span></a>
    <div><h1>Pharmacy POS, stock and accounts in one calm place.</h1><p>Fast barcode billing, batch and expiry control, narcotics register and live accounts for medical stores and distributors.</p>
    <ul>${f('barcode', 'Scan-and-sell billing with loose pieces, bonus and price levels')}${f('clock', 'Nearest-expiry-first stock, expiry risk alerts')}
    ${f('shield', 'Narcotics register, rights per user group, full audit trail')}${f('chart', 'Live profit, receivables aging and balance sheet')}</ul></div>
    <div class="foot">Works on your shop network. Data stays on your own PC.</div></section>
    <div class="login-side"><form class="login"><h2>Welcome back</h2><p class="sub">Log in to your store</p>
    <label>Username<input name="u" autocomplete="username" required></label>
    <label>Password<input name="p" type="password" autocomplete="current-password" required></label>
    <button>Log in</button><div class="err" role="alert"></div></form></div></div>`;
  $('form', main).onsubmit = async e => {
    e.preventDefault();
    try { await api('/api/login', { username: e.target.u.value, password: e.target.p.value }); ME = null; render(); }
    catch (err) { $('.err', main).textContent = err.message; }
  };
  $('[name=u]', main).focus();
  api('/api/demo').then(d => {
    if (!d.password) return;
    const f = $('form', main); f.u.value = 'admin'; f.p.value = d.password;
    f.insertAdjacentHTML('beforeend', `<p class="demo">Online demo with made-up data. Users: ${d.users.map(esc).join(', ')}. Password for all: <b>${esc(d.password)}</b>. Changes are lost when the demo restarts.</p>`);
  }).catch(() => {});
}

const SECTIONS = { Sales: 'cart', Purchase: 'truck', Stock: 'box', Accounts: 'wallet', Reports: 'chart', Setup: 'sliders' };
function navHtml() {
  const h = location.hash || '#/';
  const base = h.split('?')[0];
  const open = JSON.parse(localStorage.getItem('navopen') || '["Sales"]');
  const link = (href, t, k, icon) => `<a href="${href}" class="${base === href || (href === '#/' && base === '') ? 'on' : ''}">${icon ? ico(icon) : ''}<span>${esc(t)}</span>${k ? `<kbd>${k}</kbd>` : ''}</a>`;
  let s = link('#/', 'Dashboard', 'F1', 'home');
  const sec = (title, items) => {
    const x = items.filter(Boolean).join('');
    if (x) s += `<details data-sec="${title}" ${open.includes(title) || x.includes('class="on"') ? 'open' : ''}><summary>${ico(SECTIONS[title])}${title}</summary>${x}</details>`;
  };
  sec('Sales', [...['SALE', 'SRET', 'QUO', 'SO', 'REF'].map(t => can(t) && link('#/doc/' + t, DOCS[t].title, DOCS[t].key)),
    can('SALE') && link('#/shift', 'Shift / cash closing'), link('#/m/patients', 'Patients')]);
  sec('Purchase', [...['PUR', 'PRET', 'PO'].map(t => can(t) && link('#/doc/' + t, DOCS[t].title, DOCS[t].key)), can('PRET') && link('#/claims', 'Expiry claims')]);
  sec('Stock', [...['TRF', 'ADJ'].map(t => can(t) && link('#/doc/' + t, DOCS[t].title)), can('ADJ') && link('#/scan', 'Camera stock count'),
    (can('items') || can('ADJ')) && link('#/import', 'Import from Excel'), can('items') && link('#/labels', 'Barcode labels')]);
  sec('Accounts', Object.entries(VOUCHERS).map(([t, [title, k]]) => can(t) && link('#/doc/' + t, title, k)));
  s += link('#/list', 'All documents', 'F10', 'file');
  sec('Reports', Object.entries(REPORTS).map(([r, d]) => can(reportRight(r)) && link('#/r/' + r, d.title, d.key)));
  sec('Setup', [...Object.entries(MASTERS).map(([t, d]) => t !== 'patients' && (['users', 'groups'].includes(t) ? can('users') : true) && link('#/m/' + t, d.title, d.key)),
    can('users') && link('#/settings', 'Settings'), can('users') && link('#/messages', 'SMS outbox')]);
  return s;
}

async function render() {
  if (!ME) { try { ME = await api('/api/me'); } catch { return; } }
  document.body.classList.remove('out');
  DIRTY = false;
  $('#shop').textContent = ME.shop;
  $('#who').innerHTML = `<span class="av">${esc(ME.username[0].toUpperCase())}</span><span>${esc(ME.username)}<small>${esc(ME.role)}</small></span>`;
  $('#nav').innerHTML = navHtml();
  $('#nav').querySelectorAll('details').forEach(d => (d.ontoggle = () => {
    localStorage.setItem('navopen', JSON.stringify([...$('#nav').querySelectorAll('details[open]')].map(x => x.dataset.sec)));
  }));
  const [h, qs] = (location.hash || '#/').split('?');
  const params = new URLSearchParams(qs || '');
  let m;
  main.innerHTML = '';
  try {
    if ((m = h.match(/^#\/doc\/(\w+)$/))) await (DOCS[m[1]] ? docForm(m[1]) : voucherForm(m[1]));
    else if ((m = h.match(/^#\/edit\/(\d+)$/))) { const d = await api('/api/docs/' + m[1]); await (DOCS[d.type] ? docForm(d.type, d) : voucherForm(d.type, d)); }
    else if ((m = h.match(/^#\/view\/(\d+)$/))) await viewDoc(m[1]);
    else if ((m = h.match(/^#\/m\/(\w+)$/))) await masterPage(m[1]);
    else if ((m = h.match(/^#\/r\/(\w+)$/))) await reportPage(m[1], params);
    else if (h === '#/list') await docList();
    else if (h === '#/labels') await labelsPage();
    else if (h === '#/shift') await shiftPage();
    else if (h === '#/claims') await claimsPage();
    else if (h === '#/scan') await scanPage();
    else if (h === '#/import') await importPage();
    else if (h === '#/settings') await settingsPage();
    else if (h === '#/messages') await messagesPage();
    else await dash();
  } catch (e) { main.innerHTML = `<div class="panel"><p class="err">${esc(e.message)}</p></div>`; }
  $('[autofocus]', main)?.focus();
  if (!DASH) refreshNotes();
}

// ---------- alerts (bell) ----------
async function refreshNotes(force) {
  try { if (force || !DASH) DASH = await api('/api/dash'); } catch { return; }
  const d = DASH, n = [];
  const add = (lvl, icon, t, s, href) => n.push(`<a class="note ${lvl}" href="${href}">${ico(icon)}<span>${t}<small>${s}</small></span></a>`);
  if (d.expiry.expired.n) add('crit', 'alert', `${d.expiry.expired.n} expired batch(es) still in stock`, 'Remove from shelf or return to supplier', '#/r/expiry?days=0');
  if (d.expiry.d30.n) add('warn', 'clock', `${d.expiry.d30.n} batch(es) expire within 30 days`, 'Sell first or arrange returns', '#/r/expiry?days=30');
  if (d.reorder) add('warn', 'box', `${d.reorder} item(s) at reorder level`, 'Make an auto purchase order', '#/r/reorder');
  if (d.overdue) add('crit', 'wallet', `${d.overdue} customer(s) past their credit days`, 'See receivables aging', '#/r/aging');
  if (d.backup_hours === null || d.backup_hours > 24) add('crit', 'backup', 'Backup is older than one day', 'Take a backup from the dashboard', '#/');
  if (d.backup_copy?.error) add('crit', 'backup', 'Off-site backup copy failed', `Check the backup disk / share (${d.backup_copy.error})`, '#/');
  $('#notes').innerHTML = `<h4>Alerts</h4>${n.join('') || `<div class="note ok">${ico('check')}<span>All clear<small>No stock, expiry or credit alerts</small></span></div>`}`;
  $('#badge').hidden = !n.length; $('#badge').textContent = n.length;
}

// ---------- command palette (Ctrl+K) ----------
function openPalette() {
  const dlg = $('#pal'), q = $('#palq'), res = $('#palres');
  if (dlg.open) return;
  const pages = [...$('#nav').querySelectorAll('a')].map(a => ({ t: a.querySelector('span').textContent, href: a.getAttribute('href') }));
  let rows = [], sel = 0, timer;
  const draw = (groups) => {
    rows = groups.flatMap(g => g.rows);
    let i = 0;
    res.innerHTML = groups.filter(g => g.rows.length).map(g => `<h5>${g.title}</h5>` + g.rows.map(r => `<div class="pr ${i === sel ? 'on' : ''}" data-i="${i++}">${ico(r.icon)}<span>${esc(r.t)}</span><small>${esc(r.s || '')}</small></div>`).join('')).join('')
      || '<p class="empty">Nothing found</p>';
  };
  const run = r => { dlg.close(); if (r.href) go(r.href); else r.fn(); };
  const search = async () => {
    const v = q.value.trim().toLowerCase();
    const pg = pages.filter(p => p.t.toLowerCase().includes(v)).slice(0, v ? 6 : 8).map(p => ({ icon: 'file', t: p.t, href: p.href }));
    sel = 0;
    draw([{ title: 'Pages', rows: pg }]);
    if (v.length < 2) return;
    const s = await api('/api/search?q=' + encodeURIComponent(v)).catch(() => null);
    if (!s || q.value.trim().toLowerCase() !== v) return;
    draw([
      { title: 'Medicines', rows: s.items.map(i => ({ icon: 'pill', t: i.name, s: `${i.generic || ''} · stock ${stockText(i.stock, i.pcs)}`, fn: () => showItem(i.id) })) },
      { title: 'Parties', rows: can('fin_reports') ? s.parties.map(p => ({ icon: 'users', t: p.name, s: `${p.party}${p.area ? ' · ' + p.area : ''}`, href: '#/r/ledger?account_id=' + p.id })) : [] },
      { title: 'Documents', rows: s.docs.map(d => ({ icon: 'file', t: `${TITLES[d.type] || d.type} #${d.no}`, s: `${d.date} · ${d.party || ''} · ${fmt(d.total)}`, href: '#/view/' + d.id })) },
      { title: 'Pages', rows: pg },
    ]);
  };
  q.value = '';
  q.oninput = () => { clearTimeout(timer); timer = setTimeout(search, 160); };
  q.onkeydown = e => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      sel = (sel + (e.key === 'ArrowDown' ? 1 : -1) + rows.length) % (rows.length || 1);
      res.querySelectorAll('.pr').forEach(p => p.classList.toggle('on', +p.dataset.i === sel));
      res.querySelector('.pr.on')?.scrollIntoView({ block: 'nearest' });
    } else if (e.key === 'Enter' && rows[sel]) { e.preventDefault(); run(rows[sel]); }
  };
  res.onclick = e => { const p = e.target.closest('.pr'); if (p) run(rows[+p.dataset.i]); };
  dlg.onclick = e => { if (e.target === dlg) dlg.close(); };
  search();
  dlg.showModal();
  q.focus();
}

function showKeys() {
  $('#keysbody').innerHTML = `<h3>Keyboard shortcuts</h3><table class="mini"><tbody>
    ${Object.entries(KEYS).map(([k, [, t]]) => `<tr><td><kbd>${k}</kbd></td><td>${esc(t)}</td></tr>`).join('')}
    <tr><td><kbd>Ctrl</kbd> <kbd>K</kbd></td><td>Search anything: pages, medicines, parties, bill numbers</td></tr>
    <tr><td><kbd>F9</kbd> / <kbd>Ctrl</kbd> <kbd>S</kbd></td><td>Save the open form</td></tr>
    <tr><td><kbd>Ctrl</kbd> <kbd>H</kbd></td><td>On a bill: history of the last item</td></tr>
    <tr><td><kbd>Enter</kbd></td><td>Item box: add item. Qty box: back to item box</td></tr>
    <tr><td><kbd>?</kbd></td><td>This list</td></tr><tr><td><kbd>Esc</kbd></td><td>Close panel, or back to dashboard</td></tr></tbody></table>`;
  $('#keys').showModal();
}

// ---------- charts (single series in brand teal; values always in text ink) ----------
function areaChart(rows) {
  const W = 720, H = 230, L = 52, R = 12, T = 12, B = 26;
  const max = Math.max(1, ...rows.map(r => r.net));
  const step = 10 ** Math.floor(Math.log10(max)), top = Math.ceil(max / step) * step;
  const x = i => L + i * (W - L - R) / Math.max(1, rows.length - 1), y = v => T + (H - T - B) * (1 - Math.max(0, v) / top);
  const pts = rows.map((r, i) => `${x(i).toFixed(1)},${y(r.net).toFixed(1)}`);
  const grid = [0, .25, .5, .75, 1].map(f => `<line class="gl" x1="${L}" x2="${W - R}" y1="${y(top * f)}" y2="${y(top * f)}"/><text class="ax" x="${L - 8}" y="${y(top * f) + 3.5}" text-anchor="end">${num(top * f >= 1000 ? Math.round(top * f / 100) / 10 : top * f)}${top * f >= 1000 ? 'k' : ''}</text>`).join('');
  const lab = rows.map((r, i) => ((i % 7 === 0 && rows.length - 1 - i > 3) || i === rows.length - 1) ? `<text class="ax" x="${x(i)}" y="${H - 6}" text-anchor="middle">${new Date(r.date).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}</text>` : '').join('');
  return `<svg class="chart" id="trend" viewBox="0 0 ${W} ${H}" role="img" aria-label="Net sales per day, last 30 days">${grid}${lab}
    <path class="area" d="M${x(0)},${y(0)} L${pts.join(' L')} L${x(rows.length - 1)},${y(0)} Z"/><path class="line" d="M${pts.join(' L')}"/>
    <line class="cross" id="cx" y1="${T}" y2="${H - B}" visibility="hidden"/><circle class="dot" id="cd" r="4.5" visibility="hidden"/>
    <rect id="ch" x="${L}" y="0" width="${W - L - R}" height="${H}" fill="transparent"/></svg>`;
}
function wireArea(rows) {
  const svg = $('#trend'); if (!svg) return;
  const W = 720, L = 52, R = 12, T = 12, B = 26, H = 230;
  const max = Math.max(1, ...rows.map(r => r.net)), step = 10 ** Math.floor(Math.log10(max)), top = Math.ceil(max / step) * step;
  const hit = $('#ch');
  hit.onmousemove = e => {
    const p = svg.getBoundingClientRect(), vx = (e.clientX - p.left) * W / p.width;
    const i = Math.max(0, Math.min(rows.length - 1, Math.round((vx - L) / ((W - L - R) / Math.max(1, rows.length - 1)))));
    const X = L + i * (W - L - R) / Math.max(1, rows.length - 1), Y = T + (H - T - B) * (1 - Math.max(0, rows[i].net) / top);
    $('#cx').setAttribute('x1', X); $('#cx').setAttribute('x2', X); $('#cx').setAttribute('visibility', 'visible');
    $('#cd').setAttribute('cx', X); $('#cd').setAttribute('cy', Y); $('#cd').setAttribute('visibility', 'visible');
    showTip(`<b>${new Date(rows[i].date).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })}</b> · ${rs(rows[i].net)} · ${rows[i].bills} bills`, e);
  };
  hit.onmouseleave = () => { $('#cx').setAttribute('visibility', 'hidden'); $('#cd').setAttribute('visibility', 'hidden'); $('#tip').classList.remove('show'); };
}
const hbars = (rows, val, label, tip) => {
  const max = Math.max(1, ...rows.map(val));
  return `<div class="hbars">${rows.map(r => `<div class="hbar" data-tip="${esc(tip(r))}"><span class="nm">${esc(label(r))}</span><span class="tr"><i style="width:${(Math.max(0, val(r)) / max * 100).toFixed(1)}%"></i></span><span class="val">${rs(val(r))}</span></div>`).join('')}</div>`;
};
function vbars(rows) {
  const W = 480, H = 150, B = 22, T = 18, max = Math.max(1, ...rows.map(r => r.packs)), bw = Math.min(44, (W - 20) / rows.length - 12);
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Packs sold per month">${rows.map((r, i) => {
    const cx = 10 + (i + .5) * (W - 20) / rows.length, h = Math.max(2, (H - B - T) * Math.max(0, r.packs) / max);
    return `<path class="vbar" data-tip="${esc(`${r.month}: ${num(r.packs)} packs · ${rs(r.amount)}`)}" d="M${cx - bw / 2},${H - B} v${-(h - 4)} q0,-4 4,-4 h${bw - 8} q4,0 4,4 v${h - 4} z"/>
      <text class="ax" x="${cx}" y="${H - B - h - 5}" text-anchor="middle">${num(r.packs)}</text><text class="ax" x="${cx}" y="${H - 6}" text-anchor="middle">${new Date(r.month + '-01').toLocaleDateString('en-GB', { month: 'short' })}</text>`;
  }).join('')}<line class="gl" x1="0" x2="${W}" y1="${H - B}" y2="${H - B}"/></svg>`;
}

// ---------- dashboard ----------
async function dash() {
  const d = DASH = await api('/api/dash');
  refreshNotes();
  const fin = 'cash' in d;
  const br = fin ? (await api('/api/r/branches').catch(() => ({ rows: [] }))).rows : [];
  const hr = new Date().getHours();
  const greet = hr < 12 ? 'Good morning' : hr < 17 ? 'Good afternoon' : 'Good evening';
  const delta = (a, b) => {
    if (!b) return '';
    const p = (a - b) / Math.abs(b) * 100;
    return `<b class="${p >= 0 ? 'up' : 'down'}">${p >= 0 ? '▲' : '▼'} ${num(Math.abs(p))}%</b> vs yesterday`;
  };
  const kpi = (href, icon, t, v, sub, alert) => `<a class="kpi ${alert ? 'alert' : ''}" href="${href}"><span class="t"><span class="ico">${ico(icon)}</span>${t}</span><span class="v">${v}</span><span class="d">${sub}</span></a>`;
  const bk = d.backup_hours, bkWarn = bk === null || bk > 24;
  const qa = (h, icon, t, right) => (!right || can(right)) ? `<a href="${h}"><button class="${h.includes('SALE') ? '' : 'light'}">${ico(icon)}${t}</button></a>` : '';
  const ex = d.expiry;
  const risk = (k, t, days) => `<a href="#/r/expiry?days=${days}"><span class="pill ${k === 'expired' ? 'crit' : k === 'd30' ? 'serious' : k === 'd60' ? 'warn' : 'brand'}">${t}</span>
    <b>${ex[k].n}</b><small>batches${ex[k].value !== undefined ? ` · ${rs(ex[k].value)} at cost` : ''}</small></a>`;
  const splitTot = d.split.cash + d.split.credit;
  main.innerHTML = `<div class="hello"><div><h2>${greet}, ${esc(ME.username)}</h2><p>${new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })} · ${esc(ME.shop)}</p></div>
    <div class="quick">${qa('#/doc/SALE', 'cart', 'New sale', 'SALE')}${qa('#/doc/PUR', 'truck', 'Purchase', 'PUR')}${qa('#/doc/CRV', 'receive', 'Receive payment', 'CRV')}${qa('#/r/stock', 'box', 'Stock', 'reports')}${qa('#/shift', 'clock', d.shift_open ? 'Shift open' : 'Open shift', 'SALE')}</div></div>
  <div class="kpis">
    ${kpi('#/r/sales', 'cart', "Today's net sales", rs(d.sales_today.v), `${d.sales_today.n} bills ${delta(d.sales_today.v, d.sales_yesterday.v) ? '· ' + delta(d.sales_today.v, d.sales_yesterday.v) : ''}`)}
    ${fin ? kpi('#/r/pnl', 'trend', 'This month', rs(d.month.sales), `Gross profit <b>${rs(d.month.profit)}</b>${d.month.sales ? ` (${num(d.month.profit / d.month.sales * 100)}%)` : ''}`) : ''}
    ${fin ? kpi('#/r/cashbook', 'cash', 'Cash in hand', rs(d.cash), 'Cash book and daily closing') : ''}
    ${fin ? kpi('#/r/aging', 'wallet', 'Receivable', rs(d.receivable), d.overdue ? `<b class="down">${d.overdue} overdue</b> customers` : 'No overdue customers', d.overdue) : ''}
    ${fin ? kpi('#/r/parties?party=supplier', 'truck', 'Payable', rs(d.payable), 'Owed to suppliers') : ''}
    ${fin ? kpi('#/r/stock', 'layers', 'Stock value', rs(d.stock_value), 'At moving average cost') : ''}
    ${kpi('#/r/reorder', 'box', 'Reorder alerts', d.reorder, d.reorder ? 'Items at or below reorder level' : 'Stock levels fine', d.reorder)}
    ${kpi('#/r/expiry', 'clock', 'Expiring in 90 days', d.expiring, 'Batches to sell first or return', d.expiring)}
  </div>
  <div class="dgrid">
    <section class="panel s8"><h3>Net sales · last 30 days <button class="link-t more" id="ttog">View as table</button></h3>${areaChart(d.trend)}
      <div id="ttab" hidden class="scroll"><table class="mini"><thead><tr><th>Date</th><th class="n">Bills</th><th class="n">Net sales</th></tr></thead><tbody>
      ${d.trend.slice().reverse().map(r => `<tr><td>${r.date}</td><td class="n">${r.bills}</td><td class="n">${fmt(r.net)}</td></tr>`).join('')}</tbody></table></div></section>
    <section class="panel s4"><h3>Today: cash vs credit</h3>
      ${splitTot ? `<div class="split" role="img" aria-label="Cash ${fmt(d.split.cash)}, credit ${fmt(d.split.credit)}">
        <i data-tip="Cash sales · ${rs(d.split.cash)}" style="flex:${d.split.cash};background:var(--series-1)"></i><i data-tip="Credit sales · ${rs(d.split.credit)}" style="flex:${d.split.credit};background:var(--series-2)"></i></div>
      <div class="legend"><span><i style="background:var(--series-1)"></i>Cash <b>${rs(d.split.cash)}</b> (${num(d.split.cash / splitTot * 100)}%)</span>
      <span><i style="background:var(--series-2)"></i>Credit <b>${rs(d.split.credit)}</b> (${num(d.split.credit / splitTot * 100)}%)</span></div>` : '<p class="empty">No sales yet today</p>'}
      <h3 style="margin-top:22px">Expiry risk</h3><div class="risk">${risk('expired', 'Expired', 0)}${risk('d30', '≤ 30 days', 30)}${risk('d60', '31–60 days', 60)}${risk('d90', '61–90 days', 90)}</div></section>
    <section class="panel s6"><h3>Top medicines · 30 days <a class="more" href="#/r/profit">Item profit</a></h3>
      ${d.top.length ? hbars(d.top, r => r.amount, r => r.name, r => `${r.name}: ${rs(r.amount)} · ${num(r.packs)} packs`) : '<p class="empty">No sales in 30 days</p>'}</section>
    <section class="panel s6"><h3>Reorder now <a class="more" href="#/r/autopo">Auto purchase order</a></h3>
      ${d.reorder_items.length ? `<table class="mini"><thead><tr><th>Item</th><th>Company</th><th class="n">In stock</th><th class="n">Reorder at</th></tr></thead><tbody>
      ${d.reorder_items.map(r => `<tr><td>${esc(r.name)}</td><td>${esc(r.company || '')}</td><td class="n">${num(r.packs)}</td><td class="n">${num(r.reorder_level)}</td></tr>`).join('')}</tbody></table>` : '<p class="empty">Nothing to reorder</p>'}</section>
    ${fin ? `<section class="panel s5"><h3>Overdue customers <a class="more" href="#/r/aging">Aging</a></h3>
      ${d.overdue_list.length ? `<table class="mini"><tbody>${d.overdue_list.map(r => `<tr><td>${esc(r.name)}</td><td><span class="pill crit">${r.days} days</span></td><td class="n">${fmt(r.balance)}</td></tr>`).join('')}</tbody></table>` : '<p class="empty">No overdue customers</p>'}</section>` : ''}
    ${br.length > 1 ? `<section class="panel s12"><h3>Branches / godowns · sales 30 days <a class="more" href="#/r/branches">Branch summary</a></h3>
      ${hbars(br, r => r.sales_30d, r => r.branch, r => `${r.branch}: ${rs(r.sales_30d)} in 30 days · today ${rs(r.today)} · stock ${rs(r.value)}`)}</section>` : ''}
    <section class="panel ${fin ? 's7' : 's12'}"><h3>Recent documents <a class="more" href="#/list">All documents</a></h3>
      ${d.recent.length ? `<table class="mini"><tbody>${d.recent.map(r => `<tr class="click ${r.status === 'ok' ? '' : 'muted'}" data-id="${r.id}"><td>${esc(r.date)}</td><td>${esc(TITLES[r.type] || r.type)} #${r.no}</td><td>${esc(r.party || '')}</td><td class="n">${fmt(r.total)}</td></tr>`).join('')}</tbody></table>` : '<p class="empty">No documents yet</p>'}</section>
    <section class="panel s12" style="display:flex;align-items:center;gap:14px;flex-wrap:wrap">${ico('backup')}
      <span><b>Last backup:</b> ${bk === null ? 'Never' : bk < 1 ? 'less than 1 hour ago' : `${num(bk)} hours ago`} ${bkWarn ? '<span class="pill crit">Backup is older than one day</span>' : '<span class="pill good">OK</span>'}
        <small class="muted-t">· automatic every day</small></span>
      ${d.backup_copy ? `<span><b>Off-site copy:</b> ${!d.backup_copy.dir ? '<span class="pill warn">Not set up</span>' : d.backup_copy.error ? `<span class="pill crit">Failed: ${esc(d.backup_copy.error)}</span>` : d.backup_copy.at ? '<span class="pill good">OK</span>' : '<span class="pill brand">Waiting for the next backup</span>'}</span>` : ''}
      ${can('backup') ? `<button id="bk" class="${bkWarn ? '' : 'light'}" style="margin-left:auto">Take backup now</button>` : ''}
      <span class="muted-t" style="${can('backup') ? '' : 'margin-left:auto'}">Press <kbd>?</kbd> for shortcuts · <kbd>Ctrl</kbd> <kbd>K</kbd> to search</span></section>
  </div>`;
  wireArea(d.trend);
  $('#ttog').onclick = () => { const t = $('#ttab'); t.hidden = !t.hidden; $('#trend').style.display = t.hidden ? '' : 'none'; $('#ttog').textContent = t.hidden ? 'View as table' : 'View as chart'; };
  main.querySelectorAll('tr[data-id]').forEach(tr => (tr.onclick = () => go('#/view/' + tr.dataset.id)));
  if ($('#bk')) $('#bk').onclick = async () => { try { const r = await api('/api/backup', {}); toast('Backup saved: ' + r.file); render(); } catch (e) { toast(e.message, true); } };
}

// ---------- item 360 drawer ----------
async function showItem(id) {
  try {
    const d = await api('/api/item/' + id);
    const it = d.item;
    const chips = [it.narcotic ? '<span class="pill crit">Narcotic</span>' : '', it.lock_price ? '<span class="pill warn">Price locked</span>' : '',
      it.location ? `<span class="pill brand">Rack ${esc(it.location)}</span>` : '', it.category ? `<span class="pill">${esc(it.category)}</span>` : '', it.active ? '' : '<span class="pill">Inactive</span>'].join('');
    const low = it.reorder_level > 0 && d.stock / it.pcs <= it.reorder_level;
    openDrawer(`${ico('pill')} ${esc(it.name)}`, `<div class="i360"><p class="meta">${esc(it.generic || 'No generic')} · ${esc(it.company || '')} · ${esc(it.pack || '')} ${it.pcs > 1 ? `(${it.pcs} pcs)` : ''}${it.code ? ' · Code ' + esc(it.code) : ''}</p>
      <div class="chips">${chips}</div>
      <div class="stats"><div><small>In stock</small><b>${stockText(d.stock, it.pcs)}</b>${low ? ' <span class="pill warn">Reorder</span>' : ''}</div>
        <div><small>Sale price</small><b>${fmt(it.sale_price)}</b></div>${it.sale_price2 ? `<div><small>Price 2</small><b>${fmt(it.sale_price2)}</b></div>` : ''}
        ${it.cost_price !== undefined ? `<div><small>Avg cost</small><b>${fmt(it.cost_price)}</b></div><div><small>Margin</small><b>${it.sale_price ? num((it.sale_price - it.cost_price) / it.sale_price * 100) + '%' : '–'}</b></div>` : ''}
        <div><small>Reorder at</small><b>${num(it.reorder_level)}</b></div></div>
      <h4>Packs sold per month</h4>${d.months.length ? vbars(d.months) : '<p class="empty">No sales in 6 months</p>'}
      <h4>Batches in stock (nearest expiry first)</h4>${d.batches.length ? `<div class="tbl"><table class="mini"><thead><tr><th>Godown</th><th>Batch</th><th>Expiry</th><th></th><th class="n">Qty</th></tr></thead><tbody>
        ${d.batches.map(b => `<tr><td>${esc(b.godown)}</td><td>${esc(b.batch || '–')}</td><td>${esc(b.expiry || '–')}</td><td>${expiryPill(b.expiry)}</td><td class="n">${stockText(b.pieces, it.pcs)}</td></tr>`).join('')}</tbody></table></div>` : '<p class="empty">Out of stock</p>'}
      ${d.purchases.length ? `<h4>Last purchases</h4><div class="tbl"><table class="mini"><thead><tr><th>Date</th><th>Supplier</th><th class="n">Qty</th><th class="n">Bonus</th><th class="n">Rate</th></tr></thead><tbody>
        ${d.purchases.map(p => `<tr class="click" data-id="${p.id}"><td>${p.date}</td><td>${esc(p.supplier || '')}</td><td class="n">${num(p.qty)} ${p.unit}</td><td class="n">${p.bonus ? num(p.bonus) : ''}</td><td class="n">${fmt(p.rate)}</td></tr>`).join('')}</tbody></table></div>` : ''}
      <h4>Same generic in stock</h4>${d.subs.length ? `<div class="tbl"><table class="mini"><tbody>${d.subs.map(s => `<tr class="click" data-item="${s.id}"><td>${esc(s.name)}</td><td>${esc(s.company || '')}</td><td class="n">${stockText(s.stock, s.pcs)}</td><td class="n">${fmt(s.sale_price)}</td></tr>`).join('')}</tbody></table></div>` : '<p class="empty">No other brand of this generic in stock</p>'}
      <div class="actions">${can('SALE') && d.stock > 0 ? '<button id="i-sell">' + ico('cart') + 'Sell this</button>' : ''}${can('reports') ? `<a href="#/r/stock_ledger?item_id=${it.id}"><button class="light">${ico('layers')}Stock ledger</button></a>` : ''}
        ${can('PO') ? '<button class="light" id="i-po">' + ico('truck') + 'Add to purchase order</button>' : ''}</div></div>`);
    $('#dbody').onclick = e => {
      const tr = e.target.closest('tr[data-id]'); if (tr) return go('#/view/' + tr.dataset.id);
      const s = e.target.closest('tr[data-item]'); if (s) showItem(+s.dataset.item);
    };
    const pre = (type, rate) => { sessionStorage.setItem('prefill', JSON.stringify({ type, lines: [{ item_id: it.id, item: it.name, pcs: it.pcs, qty: 1, rate, unit: 'pack', tax_pct: it.tax_pct }] })); go('#/doc/' + type); };
    if ($('#i-sell')) $('#i-sell').onclick = () => pre('SALE', it.sale_price);
    if ($('#i-po')) $('#i-po').onclick = () => pre('PO', it.cost_price || 0);
  } catch (e) { toast(e.message, true); }
}

// ---------- patient drawer: bills, points, refill, reminders ----------
async function showPatient(id) {
  try {
    const p = await api('/api/patient/' + id);
    const last = p.bills[0]; // a refill counts only on the newest bill: a later visit closes it
    const dueTxt = last?.refill_days ? new Date(Date.parse(last.date) + last.refill_days * 864e5).toISOString().slice(0, 10) : '';
    const remind = `Dear ${p.name}, this is ${ME.shop}. ${dueTxt ? `Your medicines are due for a refill on ${dueTxt}. ` : ''}We can keep them ready for you.`;
    openDrawer(`${ico('user')} ${esc(p.name)}`, `<div class="i360"><p class="meta">${esc(p.phone || 'No phone')}${p.age ? ' · ' + p.age + ' years' : ''}${p.gender ? ' · ' + esc(p.gender) : ''}${p.address ? ' · ' + esc(p.address) : ''}</p>
      <div class="chips">${p.allergies ? `<span class="pill crit">Allergies: ${esc(p.allergies)}</span>` : '<span class="pill good">No allergies noted</span>'}${dueTxt ? `<span class="pill warn">Refill due ${dueTxt}</span>` : ''}</div>
      <div class="stats"><div><small>Loyalty points</small><b>${num(p.points)}</b> <small>= ${rs(p.points * p.point_value)}</small></div><div><small>Bills</small><b>${p.bills.length}</b></div>
        <div><small>Spent</small><b>${rs(p.bills.reduce((s, b) => s + b.total, 0))}</b></div></div>
      ${p.notes ? `<p>${esc(p.notes)}</p>` : ''}
      <h4>Prescription history</h4>${p.bills.length ? `<div class="tbl"><table class="mini"><thead><tr><th>Date</th><th>Bill</th><th>Doctor</th><th>Items</th><th class="n">Total</th></tr></thead><tbody>
        ${p.bills.map(b => `<tr class="click" data-id="${b.id}"><td>${b.date}</td><td>#${b.no}</td><td>${esc(b.doctor || '')}</td><td>${esc(b.items || '')}</td><td class="n">${fmt(b.total)}</td></tr>`).join('')}</tbody></table></div>` : '<p class="empty">No bills yet</p>'}
      <div class="actions">${can('SALE') ? `<button id="p-sell">${ico('cart')}New sale for ${esc(p.name)}</button>` : ''}
        ${p.phone ? `<a href="${waLink(p.phone, remind)}" target="_blank" rel="noopener"><button class="light">${ico('chat')}WhatsApp reminder</button></a><button class="light" id="p-sms">${ico('chat')}SMS reminder</button>` : ''}</div></div>`);
    $('#dbody').onclick = e => { const tr = e.target.closest('tr[data-id]'); if (tr) go('#/view/' + tr.dataset.id); };
    if ($('#p-sell')) $('#p-sell').onclick = () => { sessionStorage.setItem('prefill', JSON.stringify({ type: 'SALE', patient_id: p.id, lines: [] })); go('#/doc/SALE'); };
    if ($('#p-sms')) $('#p-sms').onclick = () => smsQueue(p.phone, remind, 'refill');
  } catch (e) { toast(e.message, true); }
}

// ---------- held bills (kept in this browser only) ----------
const heldKey = () => 'held:' + ME.username;
const heldList = () => JSON.parse(localStorage.getItem(heldKey()) || '[]');
const setHeld = l => localStorage.setItem(heldKey(), JSON.stringify(l));

// ---------- stock documents ----------
async function docForm(type, doc = null) {
  const D = DOCS[type];
  if (!can(type)) throw new Error('Not allowed');
  if (doc && !can('edit_docs')) throw new Error('Not allowed to edit saved documents');
  const sale = type === 'SALE', cust = D.party === 'customer';
  const schemeType = sale ? 'SALE' : ['PUR', 'PO'].includes(type) ? 'PUR' : null;
  const [items, accounts, godowns, patients, SET, doctors, schemes, inter] = await Promise.all([master('items'), master('accounts'), master('godowns'),
    // Small lists that others change often: always fresh, not cached.
    sale ? api('/api/m/patients') : [], sale ? api('/api/settings') : {}, sale ? api('/api/doctors') : [], schemeType ? api('/api/m/schemes') : [], cust ? api('/api/m/interactions') : []]);
  const itemById = new Map(items.map(i => [i.id, i]));
  const cash = accounts.find(a => a.code === '1001');
  const parties = [cash, ...accounts.filter(a => a.party === D.party)];
  const st = { lines: [], last: null };
  const prefill = JSON.parse(sessionStorage.getItem('prefill') || 'null');
  if (prefill?.type === type) sessionStorage.removeItem('prefill');
  const src = doc || (prefill?.type === type ? prefill : null);
  const cols = { unit: true, batch: !!D.batch, bonus: !!D.bonus, rate: !D.noRate, count: false };
  const hold = D.hold && !doc;
  main.innerHTML = `<div class="doc-head"><h2>${doc ? `Edit ${D.title} #${doc.no}` : D.title}</h2><div class="tools">
    ${hold ? `<button class="light" id="hold" title="Park this bill and serve the next customer">${ico('pause')}Hold</button><button class="light" id="held">${ico('clock')}Held bills <span class="pill brand cnt" id="heldn">${heldList().length}</span></button>` : ''}</div></div>
  <div class="bar card">
    <label>Date<input type="date" id="date" value="${today()}"></label>
    ${D.party ? `<label>${D.party === 'customer' ? 'Customer' : 'Supplier'}<select id="party">${options(parties, cash.id, a => a.code === '1001' ? 'Cash' : `${a.name}${a.area ? ' – ' + a.area : ''}`)}</select></label>` : ''}
    ${D.noGodown ? '' : `<label>${type === 'TRF' ? 'From godown' : 'Godown'}<select id="godown">${options(godowns)}</select></label>`}
    ${type === 'TRF' ? `<label>To godown<select id="togodown">${options(godowns, godowns[1]?.id)}</select></label>` : ''}
    ${D.level ? '<label>Price<select id="level"><option value="1">Price 1</option><option value="2">Price 2</option></select></label>' : ''}
    ${D.salesman ? '<label>Salesman<input id="salesman" style="width:130px"></label>' : ''}
    ${sale ? `<label>Patient<select id="patient"><option value="">--</option>${options(patients.filter(p => p.active), null, p => `${p.name}${p.phone ? ' · ' + p.phone : ''}`)}</select></label>
      <label>Doctor<input id="doctor" list="doclist" style="width:150px"></label><datalist id="doclist">${doctors.map(d => `<option value="${esc(d)}">`).join('')}</datalist>
      <label title="Remind the patient after this many days">Refill in days<input id="refill" type="number" min="0" style="width:80px"></label>` : ''}
    ${D.ref ? '<label>Supplier invoice #<input id="ref" style="width:130px"></label>' : ''}
    <label>Note / Rx<input id="note" style="width:210px"></label>
    ${D.count ? '<label class="chk"><input type="checkbox" id="count"> Physical count</label><label class="chk" title="Value goes to Opening Balance Equity, not profit"><input type="checkbox" id="opening"> Opening stock</label>' : ''}
  </div>
  <div class="bar"><input id="find" list="itemlist" placeholder="Scan barcode, or type code / name / generic and press Enter" autocomplete="off" autofocus>
    <datalist id="itemlist">${items.filter(i => i.active).map(i => `<option value="${esc(i.code ? i.code + ' | ' + i.name : i.name)}">${esc(i.generic || '')}</option>`).join('')}</datalist>
    <button class="light" id="hist" title="Ctrl+H">${ico('clock')}History</button><button class="light" id="i360" title="Stock, batches, sales, substitutes">${ico('eye')}Item 360</button>
    <button class="light" id="camb" title="Scan with the phone camera" aria-label="Scan with camera">${ico('camera')}</button>
    ${D.from && !doc ? `<span class="copy">Copy from <select id="ctype">${D.from.map(t => `<option value="${t}">${t}</option>`).join('')}</select>
      <input id="cno" type="number" placeholder="No." style="width:80px"><button class="light" id="cload">Load</button></span>` : ''}</div>
  <div class="info" id="info"></div><div class="subs" id="subs"></div><div class="alerts" id="alerts"></div>
  <div class="tbl"><table class="grid"><thead id="head"></thead><tbody id="lines"></tbody></table><p class="empty" id="nolines">Scan or type a medicine above to start.</p></div>
  <div class="totals">${D.noRate ? '' : `<span>Sub total <b id="sub">0.00</b></span><span>Tax <b id="tax">0.00</b></span>
    <label>Bill discount<input id="disc" type="number" step="any" min="0" value="0" style="width:100px"></label>
    ${sale ? '<label>Redeem points <small id="pts"></small><input id="points" type="number" min="0" step="1" value="0" style="width:90px"></label>' : ''}
    <span class="grand">Total <b id="total">0.00</b></span>
    ${D.paid ? `<label>${type === 'SALE' || type === 'PRET' ? 'Received now' : 'Paid now'}<input id="paid" type="number" step="any" min="0" value="0" style="width:100px"></label>` : ''}
    ${type === 'SALE' ? '<label>Cash given<input id="recv" type="number" step="any" style="width:100px"></label><span>Change <b id="change">0.00</b></span>' : ''}
    ${['SALE', 'QUO', 'SO'].includes(type) && can('fin_reports') ? '<span>Margin <b id="margin">0.00</b></span>' : ''}`}
    <button id="save">${ico('check')}Save (F9)</button></div>
  <dialog id="dlg"><div id="dlgbody"></div><form method="dialog"><button>Close (Esc)</button></form></dialog>`;

  const find = $('#find');
  const per = l => (l.unit === 'pc' ? 1 : l.pcs);
  const amount = l => Math.round(l.qty * l.rate * (1 - l.disc_pct / 100) * 100) / 100;
  const counting = () => !!$('#count')?.checked;
  const partyId = () => $('#party')?.value || '';
  const ptsValue = () => (sale ? (+$('#points').value || 0) * (SET.point_value || 0) : 0);
  const totalNow = () => { let s = 0; st.lines.forEach(l => { const a = amount(l); s += a + a * l.tax_pct / 100; }); return s - (+$('#disc')?.value || 0) - ptsValue(); };
  // Same salt twice, known interactions between the bill's generics, and the patient's allergies. Warnings only, never blocking.
  function checkAlerts() {
    if (!cust) return;
    const out = [], gens = new Map();
    for (const l of st.lines) {
      const it = itemById.get(l.item_id), g = (it?.generic || '').trim().toLowerCase();
      if (g) (gens.get(g) || gens.set(g, new Set()).get(g)).add(it.name);
    }
    for (const [g, names] of gens) if (names.size > 1) out.push(['warn', `Same salt twice: ${g} (${[...names].join(', ')})`]);
    for (const x of inter) {
      const a = x.generic_a.trim().toLowerCase(), b = x.generic_b.trim().toLowerCase();
      if (a !== b && gens.has(a) && gens.has(b)) out.push([x.severity === 'major' ? 'crit' : 'warn', `Interaction (${x.severity}): ${x.generic_a} + ${x.generic_b}${x.note ? ' – ' + x.note : ''}`]);
    }
    const p = sale && patients.find(p => String(p.id) === $('#patient').value);
    if (p?.allergies) for (const al of p.allergies.split(',').map(x => x.trim().toLowerCase()).filter(Boolean)) {
      for (const l of st.lines) {
        const it = itemById.get(l.item_id);
        if ([it?.name, it?.generic].some(x => x && x.toLowerCase().includes(al))) out.push(['crit', `Allergy: ${p.name} is allergic to "${al}". Check ${it.name}.`]);
      }
    }
    $('#alerts').innerHTML = out.map(([c, t]) => `<div class="alert ${c}">${ico('alert')}<span>${esc(t)}</span></div>`).join('');
  }
  // Company scheme: an item's own scheme wins over its company's; the biggest qualifying lot wins.
  const schemeOf = (it, qty) => schemes.filter(x => x.active && x.doc_type === schemeType && x.min_qty <= qty
    && (x.item_id === it.id || (!x.item_id && x.company && x.company.trim().toLowerCase() === (it.company || '').trim().toLowerCase()))
    && (!x.date_from || x.date_from <= $('#date').value) && (!x.date_to || x.date_to >= $('#date').value))
    .sort((a, b) => (!a.item_id) - (!b.item_id) || b.min_qty - a.min_qty)[0];
  function applyScheme(i) {
    const l = st.lines[i], it = itemById.get(l.item_id);
    if (!schemeType || !it) return;
    const x = schemeOf(it, l.qty);
    if (x) {
      l.sch = x.name || `${x.min_qty}+${x.bonus}`;
      if (cols.bonus && x.bonus) l.bonus = Math.floor(l.qty / x.min_qty) * x.bonus;
      if (x.disc_pct) l.disc_pct = x.disc_pct;
    } else if (l.sch) { l.sch = ''; l.bonus = 0; l.disc_pct = 0; } else return;
    for (const k of ['bonus', 'disc_pct']) { const el = $(`[data-i="${i}"][data-k="${k}"]`); if (el) el.value = l[k]; }
    const tag = $(`#sch${i}`); if (tag) tag.textContent = l.sch ? 'Scheme: ' + l.sch : '';
  }
  const updPts = () => {
    const p = patients.find(p => String(p.id) === $('#patient').value);
    $('#pts').textContent = p ? `(${num(p.points)} = ${rs(p.points * SET.point_value)})` : '';
    $('#points').max = p ? Math.max(0, p.points) : 0;
  };
  function head() {
    $('#head').innerHTML = `<tr><th>#</th><th>Item</th><th>Unit</th>${cols.batch ? '<th>Batch</th><th>Expiry</th>' : ''}
      ${counting() ? '<th class="n">System</th><th class="n">Counted</th>' : ''}<th class="n">Qty${type === 'ADJ' ? ' (+/-)' : ''}</th>
      ${cols.bonus ? '<th class="n">Bonus</th>' : ''}${cols.rate ? '<th class="n">Rate</th><th class="n">Disc %</th><th class="n">Tax %</th><th class="n">Amount</th>' : ''}<th></th></tr>`;
  }
  function totals() {
    if (D.noRate) return;
    let sub = 0, tax = 0, cost = 0, known = true;
    st.lines.forEach((l, i) => {
      const a = amount(l); sub += a; tax += a * l.tax_pct / 100;
      const it = itemById.get(l.item_id);
      if (it?.cost_price === undefined) known = false; else cost += (l.qty + (l.bonus || 0)) * per(l) * it.cost_price / it.pcs;
      const cell = $(`#amt${i}`); if (cell) cell.textContent = fmt(a);
    });
    const disc = (+$('#disc').value || 0) + ptsValue();
    const total = sub + tax - disc;
    $('#sub').textContent = fmt(sub); $('#tax').textContent = fmt(tax); $('#total').textContent = fmt(total);
    if ($('#recv')) $('#change').textContent = $('#recv').value ? fmt(+$('#recv').value - total) : '0.00';
    if ($('#margin')) $('#margin').textContent = known && sub ? `${fmt(sub - disc - cost)} (${num((sub - disc - cost) / (sub - disc || 1) * 100)}%)` : '–';
  }
  function draw() {
    head();
    const inp = (i, k, v, attrs = 'type="number" step="any"') => `<input ${attrs} data-i="${i}" data-k="${k}" value="${esc(v ?? '')}">`;
    $('#lines').innerHTML = st.lines.map((l, i) => `<tr><td>${i + 1}</td><td>${esc(l.name)}${itemById.get(l.item_id)?.narcotic ? ' <span class="pill crit">Narcotic</span>' : ''}<small class="sch" id="sch${i}">${l.sch ? 'Scheme: ' + esc(l.sch) : ''}</small></td>
      <td>${l.pcs > 1 ? `<select data-i="${i}" data-k="unit"><option value="pack" ${l.unit === 'pack' ? 'selected' : ''}>Pack</option><option value="pc" ${l.unit === 'pc' ? 'selected' : ''}>Piece</option></select>` : 'Pack'}</td>
      ${cols.batch ? `<td>${inp(i, 'batch', l.batch, 'class="w"')}</td><td>${inp(i, 'expiry', l.expiry, 'type="date"')}</td>` : ''}
      ${counting() ? `<td class="n">${num(l.sysPcs / per(l))}</td><td class="n">${inp(i, 'counted', l.counted)}</td><td class="n" id="q${i}">${num(l.qty)}</td>`
      : `<td class="n">${inp(i, 'qty', l.qty)}</td>`}
      ${cols.bonus ? `<td class="n">${inp(i, 'bonus', l.bonus)}</td>` : ''}
      ${cols.rate ? ['rate', 'disc_pct', 'tax_pct'].map(k => `<td class="n">${inp(i, k, l[k])}</td>`).join('') + `<td class="n" id="amt${i}"></td>` : ''}
      <td><button class="light sm" data-del="${i}" title="Remove" aria-label="Remove line">✕</button></td></tr>`).join('');
    $('#nolines').hidden = st.lines.length > 0;
    totals();
    checkAlerts();
  }
  async function info(itemId) {
    const p = new URLSearchParams({ item_id: itemId || '', party_id: partyId(), godown_id: $('#godown')?.value || '' });
    const r = await api('/api/info?' + p).catch(() => ({}));
    const parts = [];
    if (r.stock !== undefined) parts.push(`${itemById.get(+itemId)?.name}: in stock ${stockText(r.stock, r.pcs)}`);
    if (r.cost_price !== undefined) parts.push(`avg cost ${fmt(r.cost_price)}/pack`);
    if (r.last_rate) parts.push(`last rate to this party ${fmt(r.last_rate.rate)}/${r.last_rate.unit}`);
    if (r.balance !== undefined && partyId() !== String(cash.id)) parts.push(`party balance ${fmt(r.balance)}${r.credit_limit ? ` / limit ${fmt(r.credit_limit)}` : ''}`);
    $('#info').textContent = parts.join('  ·  ');
    // Same-generic substitutes for customer documents, so a short item does not become a lost sale.
    const subs = D.party === 'customer' && r.subs?.length ? r.subs : [];
    $('#subs').className = 'subs' + (subs.length && r.stock <= 0 ? ' warn' : '');
    $('#subs').innerHTML = subs.length ? `${r.stock <= 0 ? ico('alert') + ' Out of stock. ' : ''}Same generic in stock: ${subs.map(s => `<button class="chip" data-sub="${s.id}" title="${esc(s.company || '')}">${esc(s.name)} · ${stockText(s.stock, s.pcs)}</button>`).join('')}` : '';
    return r;
  }
  const listRate = it => (D.buy ? it.cost_price : +$('#level')?.value === 2 && it.sale_price2 > 0 ? it.sale_price2 : it.sale_price) || 0;
  async function add(it) {
    DIRTY = true;
    st.last = it.id;
    const same = st.lines.findIndex(l => l.item_id === it.id && !l.batch);
    let i = same;
    if (same >= 0 && !D.batch && !counting()) st.lines[same].qty++;
    else {
      st.lines.push({ item_id: it.id, name: it.name, pcs: it.pcs, unit: 'pack', qty: counting() ? 0 : 1, bonus: 0, rate: r4(listRate(it)), disc_pct: 0, tax_pct: it.tax_pct || 0, batch: '', expiry: '', sysPcs: 0, counted: '' });
      i = st.lines.length - 1;
    }
    applyScheme(i);
    // Count mode needs the system stock before drawing; otherwise draw and focus at once so fast scanning keeps up.
    if (counting()) st.lines[i].sysPcs = (await info(it.id)).stock || 0;
    else info(it.id);
    draw();
    const next = $(`[data-i="${i}"][data-k="${counting() ? 'counted' : D.batch ? 'batch' : 'qty'}"]`);
    next?.focus(); next?.select?.();
  }
  const fromDoc = d => {
    if ($('#party') && d.party_id && [...$('#party').options].some(o => +o.value === d.party_id)) $('#party').value = d.party_id;
    st.lines = d.lines.map(l => ({ item_id: l.item_id, name: l.item || itemById.get(l.item_id)?.name, pcs: l.pcs || itemById.get(l.item_id)?.pcs || 1, unit: l.unit || 'pack',
      qty: l.qty, bonus: l.bonus || 0, rate: l.rate ?? 0, disc_pct: l.disc_pct || 0, tax_pct: l.tax_pct || 0,
      batch: D.batch ? l.batch || '' : '', expiry: D.batch ? l.expiry || '' : '', sysPcs: 0, counted: '' }));
    DIRTY = true;
    draw();
  };
  find.onkeydown = e => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    const v = find.value.trim().toLowerCase();
    if (!v) return;
    const act = items.filter(i => i.active);
    let hit = act.find(i => [i.barcode, i.code, i.name, i.code && i.code + ' | ' + i.name].some(x => x && String(x).toLowerCase() === v));
    if (!hit) {
      const like = act.filter(i => [i.name, i.generic, i.code].some(x => x && String(x).toLowerCase().includes(v)));
      if (like.length === 1) hit = like[0];
      else return toast(like.length ? `${like.length} items match: pick one from the list` : 'No item found', true);
    }
    find.value = '';
    add(hit);
  };
  $('#subs').onclick = e => { const b = e.target.closest('[data-sub]'); if (b) { const it = itemById.get(+b.dataset.sub); if (it) add(it); } };
  $('#lines').oninput = $('#lines').onchange = e => {
    const { i, k } = e.target.dataset;
    if (i === undefined) return;
    const l = st.lines[i];
    DIRTY = true;
    if (k === 'unit') {
      const old = l.unit; l.unit = e.target.value;
      if (old !== l.unit && cols.rate) l.rate = r4(l.unit === 'pc' ? l.rate / l.pcs : l.rate * l.pcs);
      if (e.type === 'change') draw();
      return;
    }
    l[k] = ['batch', 'expiry'].includes(k) ? e.target.value : k === 'counted' ? e.target.value : +e.target.value;
    if (k === 'counted') { l.qty = r4((+l.counted || 0) - l.sysPcs / per(l)); $(`#q${i}`).textContent = num(l.qty); }
    if (k === 'qty') applyScheme(+i);
    st.last = l.item_id;
    totals();
  };
  $('#lines').onfocusin = e => { const i = e.target.dataset.i; if (i !== undefined && st.lines[i].item_id !== st.last) { st.last = st.lines[i].item_id; info(st.last); } };
  $('#lines').onkeydown = e => { if (e.key === 'Enter' && e.target.dataset.k) { e.preventDefault(); find.focus(); } };
  $('#lines').onclick = e => { const b = e.target.closest('[data-del]'); if (b) { st.lines.splice(+b.dataset.del, 1); draw(); find.focus(); } };
  for (const id of ['disc', 'recv', 'paid', 'points']) if ($('#' + id)) $('#' + id).oninput = totals;
  if (sale) $('#patient').onchange = () => { updPts(); checkAlerts(); totals(); DIRTY = true; };
  $('#camb').onclick = () => cameraScan(code => { find.value = code; find.onkeydown({ key: 'Enter', preventDefault() {} }); });
  if ($('#party')) $('#party').onchange = async () => {
    const r = await info(st.last);
    if ($('#level') && r.price_level) $('#level').value = r.price_level;
  };
  if ($('#count')) $('#count').onchange = async () => {
    if (counting()) for (const l of st.lines) { l.sysPcs = (await info(l.item_id)).stock || 0; l.counted = ''; l.qty = 0; }
    draw();
  };
  if ($('#godown') && D.count) $('#godown').onchange = () => $('#count').checked && $('#count').onchange();
  $('#hist').onclick = async () => {
    if (!st.last) return toast('Add or pick an item first', true);
    const rows = await api(`/api/history?item_id=${st.last}`);
    $('#dlgbody').innerHTML = `<h3>${esc(itemById.get(st.last)?.name)} – last movements</h3><div class="tbl"><table><thead><tr><th>Date</th><th>Doc</th><th>Party</th><th class="n">Qty</th><th>Unit</th><th class="n">Bonus</th><th class="n">Rate</th><th class="n">Disc %</th><th>Batch</th></tr></thead><tbody>
      ${rows.map(r => `<tr><td>${r.date}</td><td>${r.type} #${r.no}</td><td>${esc(r.party || '')}</td><td class="n">${num(r.qty)}</td><td>${r.unit}</td><td class="n">${num(r.bonus)}</td><td class="n">${fmt(r.rate)}</td><td class="n">${num(r.disc_pct)}</td><td>${esc(r.batch || '')}</td></tr>`).join('')}</tbody></table></div>${rows.length ? '' : '<p>No history.</p>'}`;
    $('#dlg').showModal();
  };
  $('#i360').onclick = () => st.last ? showItem(st.last) : toast('Add or pick an item first', true);
  if ($('#cload')) $('#cload').onclick = async () => {
    try { fromDoc(await api(`/api/docs/find?type=${$('#ctype').value}&no=${+$('#cno').value}`)); toast('Lines copied'); find.focus(); }
    catch (e) { toast(e.message, true); }
  };
  if (hold) {
    $('#hold').onclick = () => {
      if (!st.lines.length) return toast('Nothing to hold', true);
      const l = heldList();
      l.push({ id: Date.now(), at: new Date().toLocaleTimeString(), type, party_id: +partyId() || null, party: $('#party').selectedOptions[0]?.text,
        note: $('#note').value, salesman: $('#salesman')?.value || '', patient_id: $('#patient')?.value || '', doctor: $('#doctor')?.value || '', total: totalNow(),
        lines: st.lines.map(({ name, sysPcs, counted, ...x }) => ({ ...x, item: name })) });
      setHeld(l);
      DIRTY = false;
      toast(`Bill held (${l.length} on hold)`);
      render();
    };
    $('#held').onclick = () => {
      const l = heldList();
      $('#dlgbody').innerHTML = `<h3>Held bills</h3>${l.length ? `<div class="tbl"><table><thead><tr><th>Held at</th><th>Customer</th><th class="n">Lines</th><th class="n">Total</th><th></th></tr></thead><tbody>
        ${l.map(h => `<tr><td>${esc(h.at)}</td><td>${esc(h.party || '')}</td><td class="n">${h.lines.length}</td><td class="n">${fmt(h.total)}</td>
        <td><button class="sm" data-resume="${h.id}">Resume</button> <button class="light sm danger" data-drop="${h.id}">Delete</button></td></tr>`).join('')}</tbody></table></div>` : '<p class="empty">No bills on hold.</p>'}`;
      $('#dlg').showModal();
      $('#dlgbody').onclick = e => {
        const r = e.target.dataset.resume, x = e.target.dataset.drop;
        if (x) { setHeld(heldList().filter(h => h.id !== +x)); $('#dlg').close(); $('#heldn').textContent = heldList().length; $('#held').click(); }
        if (r) {
          const h = heldList().find(h => h.id === +r);
          if (st.lines.length && !confirm('The open bill has items. Replace it with the held bill?')) return;
          setHeld(heldList().filter(x => x.id !== +r));
          sessionStorage.setItem('prefill', JSON.stringify(h));
          $('#dlg').close(); DIRTY = false; render();
        }
      };
    };
  }
  if (src) {
    fromDoc(src);
    const set = (id, v) => { if ($('#' + id) && v !== undefined && v !== null) $('#' + id).value = v; };
    if (doc) { set('date', doc.date); set('godown', doc.godown_id); set('togodown', doc.to_godown_id); set('note', doc.note); set('ref', doc.ref);
      set('salesman', doc.salesman); set('disc', doc.discount); set('paid', doc.paid); if ($('#opening')) $('#opening').checked = !!doc.opening;
      set('patient', doc.patient_id); set('doctor', doc.doctor); set('refill', doc.refill_days); set('points', doc.points_used); }
    else { set('note', src.note); set('salesman', src.salesman); set('patient', src.patient_id); set('doctor', src.doctor); set('godown', src.godown_id); }
    if (sale) updPts();
    checkAlerts();
    totals();
    DIRTY = !doc && !!src.lines?.length;
    if (doc) DIRTY = false;
  } else draw();
  $('#save').onclick = async () => {
    try {
      const r = await api('/api/docs', {
        id: doc?.id, type, date: $('#date').value, party_id: $('#party')?.value, godown_id: $('#godown')?.value,
        to_godown_id: $('#togodown')?.value, note: $('#note').value, ref: $('#ref')?.value, salesman: $('#salesman')?.value,
        discount: +$('#disc')?.value || 0, paid: +$('#paid')?.value || 0, opening: !!$('#opening')?.checked,
        patient_id: $('#patient')?.value || null, doctor: $('#doctor')?.value, refill_days: +$('#refill')?.value || null, points_used: +$('#points')?.value || 0,
        lines: st.lines.filter(l => !counting() || l.qty).map(({ name, pcs, sysPcs, counted, sch, ...l }) => l),
      });
      DIRTY = false;
      delete cache.items; // average cost may have changed
      delete cache.patients; // points changed
      DASH = null;
      if (r.alerts) toast(`Saved ${D.title} #${r.no}. Check: ${r.alerts.join(' · ')}`, true);
      else toast(`Saved ${D.title} #${r.no}${r.points_earned ? ` · +${r.points_earned} points` : ''}`);
      location.hash = '#/view/' + r.id;
    } catch (e) { toast(e.message, true); }
  };
}

// ---------- vouchers ----------
async function voucherForm(type, doc = null) {
  if (!VOUCHERS[type] || !can(type)) throw new Error('Not allowed');
  const accounts = await master('accounts');
  const cashId = accounts.find(a => a.code === '1001').id;
  let rows = doc ? doc.ledger.filter(l => type === 'JV' || !(l.account_id === cashId && l.narration === `${type} #${doc.no}`))
    .map(l => ({ account_id: l.account_id, narration: l.narration || '', debit: l.debit || '', credit: l.credit || '' })) : [];
  while (rows.length < 3) rows.push({});
  const hint = { CPV: 'Put the accounts you pay in Debit. The Cash credit is added for you.',
    CRV: 'Put the accounts you receive from in Credit. The Cash debit is added for you.', JV: 'Debits must equal credits.' }[type];
  main.innerHTML = `<h2>${doc ? `Edit ${VOUCHERS[type][0]} #${doc.no}` : VOUCHERS[type][0]}</h2><p class="sub">${hint}</p>
  <div class="bar card"><label>Date<input type="date" id="date" value="${doc?.date || today()}"></label><label>Note<input id="note" style="width:320px" value="${esc(doc?.note || '')}"></label></div>
  <div class="tbl"><table><thead><tr><th>Account</th><th class="n">Current balance</th><th>Narration</th><th class="n">Debit</th><th class="n">Credit</th></tr></thead><tbody id="rows"></tbody></table></div>
  <div class="totals"><button class="light" id="addrow">${ico('plus')}Add row</button><span>Debit <b id="dr">0.00</b></span><span>Credit <b id="cr">0.00</b></span><button id="save">${ico('check')}Save (F9)</button></div>`;
  const opts = '<option value="">--</option>' + options(accounts, null, a => `${a.code || ''} ${a.name}`);
  const sums = () => {
    $('#dr').textContent = fmt(rows.reduce((s, r) => s + (+r.debit || 0), 0));
    $('#cr').textContent = fmt(rows.reduce((s, r) => s + (+r.credit || 0), 0));
  };
  const bal = async i => { const id = rows[i].account_id; $(`#bal${i}`).textContent = id ? fmt((await api('/api/info?party_id=' + id)).balance) : ''; };
  const draw = () => {
    $('#rows').innerHTML = rows.map((r, i) => `<tr><td><select data-i="${i}" data-k="account_id" style="width:240px">${opts}</select></td><td class="n" id="bal${i}"></td>
      <td><input data-i="${i}" data-k="narration" style="width:260px"></td>
      <td class="n"><input type="number" step="any" min="0" data-i="${i}" data-k="debit"></td><td class="n"><input type="number" step="any" min="0" data-i="${i}" data-k="credit"></td></tr>`).join('');
    rows.forEach((r, i) => { Object.entries(r).forEach(([k, v]) => ($(`[data-i="${i}"][data-k="${k}"]`).value = v)); if (r.account_id) bal(i); });
    sums();
  };
  draw();
  $('#rows').oninput = $('#rows').onchange = e => {
    const { i, k } = e.target.dataset;
    if (i === undefined) return;
    DIRTY = true;
    rows[i][k] = e.target.value;
    if (k === 'account_id' && e.type === 'change') bal(i);
    sums();
  };
  $('#addrow').onclick = () => { rows.push({}); draw(); };
  $('#save').onclick = async () => {
    try {
      const r = await api('/api/docs', { id: doc?.id, type, date: $('#date').value, note: $('#note').value, entries: rows });
      DIRTY = false; DASH = null;
      toast(`Saved ${type} #${r.no}`);
      location.hash = '#/view/' + r.id;
    } catch (e) { toast(e.message, true); }
  };
}

// ---------- view / print ----------
const CONVERT = { QUO: [['SALE', 'Make sale'], ['SO', 'Make sale order']], SO: [['SALE', 'Make sale']], PO: [['PUR', 'Receive (purchase)']],
  SALE: [['SRET', 'Return items']], PUR: [['PRET', 'Return to supplier']] };
const receiptText = (d, title) => `${ME.shop}\n${title} #${d.no} · ${d.date}${d.patient ? '\nPatient: ' + d.patient : ''}\n`
  + d.lines.map(l => `- ${l.item} x${num(l.qty)}${l.unit === 'pc' ? ' pc' : ''} = ${fmt(l.amount)}`).join('\n')
  + `\nTotal: Rs ${fmt(d.total)}${d.points_earned ? `\nPoints earned: ${num(d.points_earned)}` : ''}\nThank you. Get well soon.`;
async function viewDoc(id) {
  const d = await api('/api/docs/' + id);
  const title = TITLES[d.type] || d.type;
  const lines = d.lines.length ? `<table><thead><tr><th>#</th><th>Item</th><th>Batch</th><th>Expiry</th><th class="n">Qty</th><th>Unit</th><th class="n">Bonus</th><th class="n">Rate</th><th class="n">Disc %</th><th class="n">Tax %</th><th class="n">Amount</th></tr></thead><tbody>
    ${d.lines.map((l, i) => `<tr><td>${i + 1}</td><td>${esc(l.item)} ${esc(l.pack || '')}</td><td>${esc(l.batch || '')}</td><td>${esc(l.expiry || '')}</td>
      <td class="n">${num(l.qty)}</td><td>${l.unit === 'pc' ? 'pc' : 'pack'}</td><td class="n">${l.bonus ? num(l.bonus) : ''}</td><td class="n">${fmt(l.rate)}</td><td class="n">${num(l.disc_pct)}</td><td class="n">${num(l.tax_pct)}</td><td class="n">${fmt(l.amount)}</td></tr>`).join('')}
    </tbody></table><p class="sum">Bill discount: ${fmt(d.discount)}${d.points_used ? ` &nbsp; Points redeemed: ${num(d.points_used)}` : ''} &nbsp; <b>Total: ${fmt(d.total)}</b>${d.paid ? ` &nbsp; Paid: ${fmt(d.paid)} &nbsp; Balance on bill: ${fmt(d.total - d.paid)}` : ''}</p>` : '';
  const ledger = d.ledger.length ? `<h4>Accounts posting</h4><table><thead><tr><th>Account</th><th>Narration</th><th class="n">Debit</th><th class="n">Credit</th></tr></thead><tbody>
    ${d.ledger.map(l => `<tr><td>${esc(l.code)} ${esc(l.account)}</td><td>${esc(l.narration || '')}</td><td class="n">${l.debit ? fmt(l.debit) : ''}</td><td class="n">${l.credit ? fmt(l.credit) : ''}</td></tr>`).join('')}</tbody></table>` : '';
  const ok = d.status === 'ok';
  main.innerHTML = `<div class="doc-head noprint"><h2>${esc(title)} #${d.no}</h2>${ok ? '<span class="pill good">Saved</span>' : '<span class="pill crit">Cancelled</span>'}
    <div class="tools"><button id="pr">Print A4</button><button class="light" id="prt">Receipt 80 mm</button>
    <a href="#/doc/${d.type}"><button class="light">${ico('plus')}New</button></a>
    ${ok && can('edit_docs') ? `<a href="#/edit/${d.id}"><button class="light">Edit</button></a><button class="light danger" id="cancel">Cancel document</button>` : ''}
    ${ok ? (CONVERT[d.type] || []).filter(([t]) => can(t)).map(([t, label]) => `<button class="light" data-conv="${t}">${label}</button>`).join('') : ''}
    ${ok && d.lines.length && ['SALE', 'QUO', 'SO', 'SRET'].includes(d.type) ? `<a href="${waLink(d.patient_phone || d.party_phone, receiptText(d, title))}" target="_blank" rel="noopener" id="wa"><button class="light">${ico('chat')}WhatsApp</button></a>
      <button class="light" id="sms">${ico('chat')}SMS</button>` : ''}</div></div>
  <div class="doc ${ok ? '' : 'cancelled'}"><div class="head"><div><span class="shopname">${esc(ME.shop)}</span><br>${esc(title)} #${d.no}${ok ? '' : ' <b class="err">CANCELLED</b>'}</div>
    <div>Date: ${esc(d.date)}<br>${d.party ? 'Party: ' + esc(d.party) + '<br>' : ''}${d.godown ? 'Godown: ' + esc(d.godown) + (d.to_godown ? ' → ' + esc(d.to_godown) : '') + '<br>' : ''}
    ${d.ref ? 'Ref: ' + esc(d.ref) + '<br>' : ''}${d.salesman ? 'Salesman: ' + esc(d.salesman) + '<br>' : ''}
    ${d.patient ? 'Patient: ' + esc(d.patient) + (d.points_earned ? ` (+${num(d.points_earned)} points)` : '') + '<br>' : ''}${d.doctor ? 'Doctor: ' + esc(d.doctor) + '<br>' : ''}
    ${d.refill_days ? `<span class="noprint">Refill in ${d.refill_days} days</span><br>` : ''}User: ${esc(d.username)}
    ${d.modified_at ? `<br><span class="noprint">Changed by ${esc(d.modified_by_name)} at ${esc(d.modified_at)}</span>` : ''}</div></div>
    ${d.note ? `<p>${esc(d.note)}</p>` : ''}${lines}<div class="${d.lines.length ? 'noprint' : ''}">${ledger}</div></div>`;
  $('#pr').onclick = () => print();
  if ($('#sms')) $('#sms').onclick = () => smsQueue(d.patient_phone || d.party_phone, receiptText(d, title).slice(0, 600), 'receipt');
  $('#prt').onclick = () => { document.body.classList.add('thermal'); print(); document.body.classList.remove('thermal'); };
  if ($('#cancel')) $('#cancel').onclick = async () => {
    if (!confirm(`Cancel ${title} #${d.no}? Its stock and accounts entries will be removed.`)) return;
    try { await api(`/api/docs/${d.id}/cancel`, {}); DASH = null; toast('Cancelled'); render(); } catch (e) { toast(e.message, true); }
  };
  main.querySelectorAll('[data-conv]').forEach(b => (b.onclick = () => {
    sessionStorage.setItem('prefill', JSON.stringify({ type: b.dataset.conv, party_id: d.party_id, lines: d.lines }));
    go('#/doc/' + b.dataset.conv);
  }));
}

async function docList() {
  main.innerHTML = `<h2>All documents</h2><div class="bar card"><label>Type<select id="t"><option value="">All</option>
    ${Object.entries(TITLES).filter(([k]) => can(k) || can('reports')).map(([k, v]) => `<option value="${k}">${esc(v)}</option>`).join('')}</select></label>
    <label>From<input type="date" id="f" value="${today()}"></label><label>To<input type="date" id="to" value="${today()}"></label></div><div id="out"></div>`;
  const load = async () => {
    try {
      const rows = await api(`/api/docs?type=${$('#t').value}&from=${$('#f').value}&to=${$('#to').value}`);
      $('#out').innerHTML = `<div class="tbl"><table><thead><tr><th>Date</th><th>Type</th><th>No</th><th>Party</th><th>Ref</th><th class="n">Total</th><th>Status</th><th>User</th></tr></thead><tbody>
        ${rows.map(r => `<tr class="click ${r.status === 'ok' ? '' : 'muted'}" data-id="${r.id}"><td>${r.date}</td><td>${esc(TITLES[r.type] || r.type)}</td><td>${r.no}</td><td>${esc(r.party || '')}</td><td>${esc(r.ref || '')}</td><td class="n">${fmt(r.total)}</td><td><span class="pill ${r.status === 'ok' ? 'good' : 'crit'}">${r.status}</span></td><td>${esc(r.user)}</td></tr>`).join('')}</tbody></table>${rows.length ? '' : '<p class="empty">No documents.</p>'}</div>
        <p class="count">${rows.length} document(s)</p>`;
    } catch (e) { $('#out').innerHTML = `<p class="err">${esc(e.message)}</p>`; }
  };
  $('#out').onclick = e => { const tr = e.target.closest('tr[data-id]'); if (tr) location.hash = '#/view/' + tr.dataset.id; };
  main.querySelectorAll('select,input').forEach(x => (x.onchange = load));
  await load();
}

// ---------- masters: Detail / List tabs with record navigation ----------
async function masterPage(t) {
  const M = MASTERS[t];
  if (!M) throw new Error('Not found');
  const editable = can(masterRight(t));
  const groups = t === 'users' ? await master('groups') : [];
  const itemList = t === 'schemes' ? await master('items') : [];
  const field = ([k, label, type = 'text', def]) => {
    const lab = esc(label || k[0].toUpperCase() + k.slice(1).replace('_', ' '));
    const req = lab.endsWith('*') ? 'class="req"' : '';
    if (type === 'rights') return `<fieldset class="rights"><legend>${lab}</legend>${ME.all_rights.map(r => `<label class="chk"><input type="checkbox" value="${r}"> ${esc(TITLES[r] || RIGHT_LABELS[r] || r)}</label>`).join('')}</fieldset>`;
    if (type === 'items') return `<label ${req}>${lab}<select name="${k}"><option value="">-- whole company --</option>${options(itemList, null, i => `${i.name}${i.company ? ' · ' + i.company : ''}`)}</select></label>`;
    if (type === 'groups') return `<label ${req}>${lab}<select name="${k}">${groups.map(g => `<option>${esc(g.name)}</option>`).join('')}</select></label>`;
    if (type.startsWith('select:')) return `<label ${req}>${lab}<select name="${k}">${type.slice(7).split(',').map(o => { const [v, l = v] = o.split('='); return `<option value="${esc(v)}">${esc(l)}</option>`; }).join('')}</select></label>`;
    return `<label ${req}>${lab}<input name="${k}" type="${type}" ${type === 'number' ? 'step="any"' : ''} ${def !== undefined ? `data-def="${def}"` : ''} ${type === 'password' ? 'autocomplete="new-password"' : ''}></label>`;
  };
  main.innerHTML = `<h2>${M.title}</h2>${M.hint ? `<p class="sub">${esc(M.hint)}</p>` : ''}
    ${editable ? `<div class="tabs" role="tablist"><button class="tab on" data-tab="detail" role="tab">${ico('file')} Detail</button><button class="tab" data-tab="list" role="tab">${ico('menu')} List <span class="pill cnt" id="cntp"></span></button></div>
    <div id="tab-detail"><form class="form detail" id="f"><div class="fh"><b id="ftitle">New</b><span class="pill brand cnt" id="fpos"></span>
      <span class="recnav">${[['first', 'First'], ['prev', 'Previous'], ['next', 'Next'], ['last', 'Last']].map(([k, t]) => `<button type="button" class="light sm" data-nav="${k}" title="${t} record" aria-label="${t} record">${ico(k)}</button>`).join('')}</span></div>${M.fields.map(field).join('')}
      <div class="fbtn"><button id="save">${ico('check')}Save (F9)</button><button type="button" class="light" id="new">${ico('plus')}New</button></div></form></div>` : ''}
    <div id="tab-list" ${editable ? 'hidden' : ''}><div class="bar"><input id="q" placeholder="Search" style="width:320px" ${editable ? '' : 'autofocus'}></div>
    <div id="list" class="tbl scroll"></div><p class="count" id="cnt"></p></div>`;
  let rows = [], cur = null;
  const tab = name => {
    if (!editable) return;
    main.querySelectorAll('.tab').forEach(b => b.classList.toggle('on', b.dataset.tab === name));
    $('#tab-detail').hidden = name !== 'detail'; $('#tab-list').hidden = name !== 'list';
    (name === 'list' ? $('#q') : $('#f').querySelector('input:not([readonly]),select'))?.focus();
  };
  const list = async () => {
    rows = await api(`/api/m/${t}?q=${encodeURIComponent($('#q').value)}`);
    $('#list').innerHTML = `<table><thead><tr>${M.cols.map(c => `<th>${esc(c.replace('_', ' '))}</th>`).join('')}${['items', 'patients'].includes(t) ? '<th></th>' : ''}</tr></thead><tbody>
      ${rows.map((r, i) => `<tr class="click" data-i="${i}">${M.cols.map(c => `<td>${c === 'name' && r.narcotic ? esc(r[c]) + ' <span class="pill crit">N</span>' : esc(r[c])}</td>`).join('')}
      ${t === 'items' ? `<td><button class="light sm" data-v="${r.id}" title="Item 360">${ico('eye')}360</button></td>` : ''}
      ${t === 'patients' ? `<td><button class="light sm" data-p="${r.id}" title="Bills, points, refills">${ico('user')}History</button></td>` : ''}</tr>`).join('')}</tbody></table>`;
    $('#cnt').textContent = `${rows.length} record(s)`;
    if ($('#cntp')) $('#cntp').textContent = rows.length;
  };
  const pos = () => {
    const i = cur ? rows.indexOf(cur) : -1;
    const txt = i >= 0 ? `Record ${i + 1} of ${rows.length}` : `New record · ${rows.length} saved`;
    if ($('#fpos')) $('#fpos').textContent = txt;
  };
  const fill = r => {
    cur = r;
    if (!editable) return;
    $('#ftitle').textContent = r ? `Edit: ${r.name || r.username || (r.generic_a ? r.generic_a + ' + ' + r.generic_b : '')}` : 'New';
    for (const [k, , type] of M.fields) {
      if (type === 'rights') { const set = new Set((r?.rights || '').split(',')); $('#f').querySelectorAll('.rights input').forEach(c => (c.checked = set.has(c.value))); continue; }
      const el = $('#f').elements[k];
      el.value = r?.[k] ?? el.dataset.def ?? (el.tagName === 'SELECT' ? el.options[0].value : '');
    }
    if (t === 'groups') $('#f').elements.name.readOnly = !!r;
    pos();
  };
  const step = dir => {
    if (!rows.length) return;
    const i = cur ? rows.indexOf(cur) : -1;
    const n = dir === 'first' ? 0 : dir === 'last' ? rows.length - 1 : dir === 'prev' ? (i <= 0 ? 0 : i - 1) : Math.min(rows.length - 1, i + 1);
    fill(rows[n]); tab('detail');
  };
  $('#q').oninput = list;
  $('#list').onclick = e => {
    const v = e.target.closest('[data-v]'); if (v) return showItem(+v.dataset.v);
    const pb = e.target.closest('[data-p]'); if (pb) return showPatient(+pb.dataset.p);
    const tr = e.target.closest('tr[data-i]'); if (tr && editable) { fill(rows[tr.dataset.i]); tab('detail'); }
  };
  if (editable) {
    main.querySelector('.tabs').onclick = e => { const b = e.target.closest('.tab'); if (b) tab(b.dataset.tab); };
    $('#new').onclick = () => { fill(null); tab('detail'); };
    $('#f').onsubmit = async e => {
      e.preventDefault();
      const body = Object.fromEntries(new FormData($('#f')));
      if (!body.password) delete body.password;
      if (t === 'groups') body.rights = [...$('#f').querySelectorAll('.rights input:checked')].map(c => c.value).join(',');
      try {
        await api('/api/m/' + t, cur && t !== 'groups' ? { ...body, id: cur.id } : body);
        delete cache[t];
        toast('Saved');
        fill(null);
        await list();
        pos();
      } catch (err) { toast(err.message, true); }
    };
    $('#f').querySelector('.recnav').onclick = e => { const b = e.target.closest('[data-nav]'); if (b) step(b.dataset.nav); };
    fill(null);
  }
  await list();
  if (editable) pos();
}

// ---------- barcode labels ----------
async function labelsPage() {
  const items = await master('items');
  const st = [];
  main.innerHTML = `<h2>Barcode labels</h2><div class="bar card noprint"><input id="find" list="itemlist" placeholder="Item code / name, Enter" autofocus style="width:320px">
    <datalist id="itemlist">${items.map(i => `<option value="${esc(i.code ? i.code + ' | ' + i.name : i.name)}">`).join('')}</datalist>
    <label class="chk"><input type="checkbox" id="price" checked> Show price</label><button id="pr">Print</button></div>
    <div class="tbl noprint" style="width:fit-content"><table><tbody id="rows"></tbody></table></div><div id="labels" class="labels"></div>`;
  const draw = () => {
    $('#rows').innerHTML = st.map((r, i) => `<tr><td>${esc(r.it.name)}</td><td>${esc(r.it.barcode || r.it.code || '')}</td><td><input type="number" min="1" value="${r.n}" data-i="${i}" style="width:70px"> labels</td><td><button class="light sm" data-del="${i}">✕</button></td></tr>`).join('');
    const showPrice = $('#price').checked;
    $('#labels').innerHTML = st.flatMap(r => Array(Math.min(500, Math.max(1, r.n))).fill(r.it)).map(it => {
      const code = it.barcode || it.code;
      let svg = '';
      try { svg = code ? code128svg(code) : ''; } catch { svg = '<i>barcode not possible</i>'; }
      return `<div class="label"><b>${esc(it.name)}</b>${svg}<span>${esc(code || '')}</span>${showPrice ? `<span>Rs ${fmt(it.sale_price)}</span>` : ''}</div>`;
    }).join('');
  };
  $('#find').onkeydown = e => {
    if (e.key !== 'Enter') return;
    const v = e.target.value.trim().toLowerCase();
    const it = items.find(i => [i.barcode, i.code, i.name, i.code && i.code + ' | ' + i.name].some(x => x && String(x).toLowerCase() === v));
    if (!it) return toast('No item found', true);
    if (!it.barcode && !it.code) return toast('This item has no barcode or code', true);
    st.push({ it, n: 1 }); e.target.value = ''; draw();
  };
  $('#rows').oninput = e => { if (e.target.dataset.i !== undefined) { st[e.target.dataset.i].n = +e.target.value || 1; draw(); } };
  $('#rows').onclick = e => { if (e.target.dataset.del !== undefined) { st.splice(+e.target.dataset.del, 1); draw(); } };
  $('#price').onchange = draw;
  $('#pr').onclick = () => print();
}

// ---------- reports ----------
const MONEY = new Set(['total', 'debit', 'credit', 'balance', 'amount', 'sales', 'returns', 'net', 'cost', 'profit', 'value', 'avg_cost', 'rate', 'credit_limit',
  'd0_30', 'd31_60', 'd61_90', 'd90_plus']);
const COL_LABELS = { d0_30: '0–30 days', d31_60: '31–60 days', d61_90: '61–90 days', d90_plus: '90+ days', days_left: 'days left', margin_pct: 'margin %',
  sales_30d: 'sales 30 days', bills_30d: 'bills 30 days', old_rate: 'old rate', expiring_batches: 'batches expiring ≤ 90 days', last_bill: 'last bill' };
const PARAM_LABELS = { min: 'Margin below %', proj_days: 'project days', batch: 'Batch (blank = all)' };
// Text for the WhatsApp link on a report's phone column.
const waText = (name, r) => ({
  refills: () => `Dear ${r.patient}, this is ${ME.shop}. Your medicines (bill #${r.no} of ${r.last_bill}) are due for a refill on ${r.due}. We can keep them ready for you.`,
  aging: () => `Dear ${r.name}, this is ${ME.shop}. Your balance with us is Rs ${fmt(r.balance)}. Kindly arrange the payment. Thank you.`,
  recall: () => `Dear ${r.patient || r.customer || 'customer'}, this is ${ME.shop}. Please contact us about a medicine you got from us on ${r.date} (bill #${r.no}, batch ${r.batch || '-'}). Please do not use it until we speak.`,
}[name] || (() => ''))();
const cellHtml = (c, v, isN, r, name) => {
  if (c === 'phone' && v) return `<a class="wa" href="${waLink(v, waText(name, r))}" target="_blank" rel="noopener" title="WhatsApp">${ico('chat')}${esc(v)}</a>`;
  if (c === 'status' && v) return `<span class="pill ${v === 'ok' ? 'good' : 'crit'}">${esc(v)}</span>`;
  if (c === 'days_left') return `${num(v)} ${v < 0 ? '<span class="pill crit">Expired</span>' : v <= 30 ? '<span class="pill serious">Soon</span>' : ''}`;
  if (typeof v === 'number' && isN) return MONEY.has(c) ? fmt(v) : num(v);
  return esc(v);
};
async function reportPage(name, params = new URLSearchParams()) {
  const R = REPORTS[name];
  if (!R) throw new Error('Unknown report');
  const need = (R.params || []).map(p => p[1]);
  const [godowns, accounts, items] = await Promise.all([need.includes('godown') && master('godowns'), need.includes('account') && master('accounts'), need.includes('item') && master('items')]);
  const input = ([k, type, def = '']) => {
    const v = params.has(k) ? params.get(k) : typeof def === 'function' ? def() : def;
    const sel = params.get(k);
    if (type === 'godown') return `<select name="${k}"><option value="">All</option>${options(godowns, sel)}</select>`;
    if (type === 'account') return `<select name="${k}"><option value="">-- pick --</option>${options(accounts, sel, a => `${a.code || ''} ${a.name}`)}</select>`;
    if (type === 'item') return `<select name="${k}"><option value="">${name === 'prices' ? 'All' : '-- pick --'}</option>${options(items, sel, i => `${i.name}${i.code ? ' (' + i.code + ')' : ''}`)}</select>`;
    if (type.startsWith('select:')) return `<select name="${k}">${type.slice(7).split(',').map(o => `<option ${o === sel ? 'selected' : ''}>${o}</option>`).join('')}</select>`;
    return `<input name="${k}" type="${type}" value="${esc(v)}">`;
  };
  main.innerHTML = `<h2>${R.title}</h2><form class="bar card noprint" id="p">${(R.params || []).map(p => `<label>${PARAM_LABELS[p[0]] || p[0].replace('_id', '').replace('_', ' ')}${input(p)}</label>`).join('')}
    <button>Run</button><button type="button" class="light" id="csv">Export CSV (Excel)</button><button type="button" class="light" onclick="print()">Print</button>
    ${name === 'autopo' && can('PO') ? '<button type="button" id="mkpo">Create purchase order</button>' : ''}
    <input id="flt" placeholder="Filter rows…" style="margin-left:auto;width:200px"></form><div id="out"></div>`;
  let data = null;
  const show = () => {
    const f = $('#flt').value.trim().toLowerCase();
    const rows = f ? data.rows.filter(r => data.columns.some(c => String(r[c] ?? '').toLowerCase().includes(f))) : data.rows;
    const isNum = c => data.rows.some(r => typeof r[c] === 'number') && !['no', 'id', 'bills'].includes(c);
    $('#out').innerHTML = `${data.title ? `<h3>${esc(data.title)}</h3>` : ''}<div class="tbl"><table><thead><tr>${data.columns.map(c => `<th class="${isNum(c) ? 'n' : ''}">${esc(COL_LABELS[c] || c.replace(/_/g, ' '))}</th>`).join('')}</tr></thead><tbody>
      ${rows.map(r => `<tr class="${r.id ? 'click' : ''} ${/^(TOTAL|NET)/.test(r.name || r.narration || '') ? 'tot' : ''}" ${r.id ? `data-id="${r.id}"` : ''}>${data.columns.map(c => `<td class="${isNum(c) ? 'n' : ''}">${cellHtml(c, r[c], isNum(c), r, name)}</td>`).join('')}</tr>`).join('')}
      </tbody></table>${rows.length ? '' : '<p class="empty">No rows.</p>'}</div><p class="count">${rows.length}${f ? ' of ' + data.rows.length : ''} row(s)</p>`;
  };
  const run = async () => {
    try { data = await api(`/api/r/${name}?` + new URLSearchParams(new FormData($('#p')))); show(); }
    catch (e) { $('#out').innerHTML = `<div class="panel"><p class="err">${esc(e.message)}</p></div>`; }
  };
  $('#flt').removeAttribute('name');
  $('#flt').oninput = () => data && show();
  $('#flt').onkeydown = e => { if (e.key === 'Enter') e.preventDefault(); };
  $('#p').onsubmit = e => { e.preventDefault(); run(); };
  $('#out').onclick = e => { if (e.target.closest('a')) return; const tr = e.target.closest('tr[data-id]'); if (tr && typeof data.rows[0]?.id === 'number') location.hash = '#/view/' + tr.dataset.id; };
  $('#csv').onclick = () => {
    if (!data) return;
    const cell = v => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const csv = [data.columns.map(cell).join(','), ...data.rows.map(r => data.columns.map(c => cell(r[c])).join(','))].join('\r\n');
    const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(new Blob(['\ufeff' + csv], { type: 'text/csv' })), download: `${name}-${today()}.csv` });
    a.click();
  };
  if ($('#mkpo')) $('#mkpo').onclick = () => {
    if (!data?.rows.length) return toast('Nothing to order', true);
    sessionStorage.setItem('prefill', JSON.stringify({ type: 'PO', lines: data.rows.map(r => ({ item_id: r.item_id, item: r.name, qty: r.order_packs, rate: r.rate, unit: 'pack' })) }));
    go('#/doc/PO');
  };
  if (!R.manual || [...params.keys()].length) await run();
}

// ---------- shift / cash closing (Z-report) ----------
const zHtml = z => `<div class="doc zrep"><div class="head"><div><span class="shopname">${esc(ME.shop)}</span><br>Shift #${z.id} · ${esc(z.user)}</div>
  <div>Opened: ${esc(z.opened_at)}<br>${z.closed_at ? 'Closed: ' + esc(z.closed_at) : 'Still open (until now)'}</div></div>
  <table><thead><tr><th>Documents</th><th class="n">Count</th><th class="n">Total</th></tr></thead><tbody>
  ${z.docs.map(r => `<tr><td>${esc(TITLES[r.type] || r.type)}</td><td class="n">${r.n}</td><td class="n">${fmt(r.total)}</td></tr>`).join('') || '<tr><td colspan="3">No documents in this shift</td></tr>'}</tbody></table>
  <table class="mini zsum"><tbody><tr><td>Opening cash</td><td class="n">${fmt(z.opening_cash)}</td></tr><tr><td>+ Cash in</td><td class="n">${fmt(z.cash_in)}</td></tr>
  <tr><td>− Cash out</td><td class="n">${fmt(z.cash_out)}</td></tr><tr class="tot"><td>Expected in drawer</td><td class="n">${fmt(z.expected)}</td></tr>
  ${z.counted !== null && z.counted !== undefined ? `<tr><td>Counted</td><td class="n">${fmt(z.counted)}</td></tr><tr class="tot"><td>Difference</td><td class="n">${fmt(z.diff)} ${Math.abs(z.diff) < 0.005 ? '<span class="pill good">Exact</span>' : `<span class="pill ${z.diff < 0 ? 'crit' : 'warn'}">${z.diff < 0 ? 'Short' : 'Over'}</span>`}</td></tr>` : ''}
  </tbody></table>${z.denoms ? `<p class="sub">Notes: ${Object.entries(z.denoms).sort((a, b) => b[0] - a[0]).map(([n, c]) => `${n} × ${c}`).join(', ')}</p>` : ''}${z.note ? `<p>${esc(z.note)}</p>` : ''}</div>`;
async function shiftPage() {
  if (!can('SALE')) throw new Error('Not allowed');
  const r = await api('/api/shift');
  if (!r.open) {
    main.innerHTML = `<h2>Shift / cash closing</h2><p class="sub">Count the cash in the drawer, then open your shift. At the end, count the notes again and close it: the Z-report shows any short or extra cash.</p>
      <div class="panel" style="max-width:520px"><div class="bar"><label>Opening cash in drawer<input id="oc" type="number" min="0" step="any" value="0" autofocus></label><button id="open">${ico('clock')}Open shift</button></div></div>
      ${can('fin_reports') ? '<p><a href="#/r/shifts">All shift closings</a></p>' : ''}`;
    $('#open').onclick = async () => { try { await api('/api/shift/open', { opening_cash: +$('#oc').value || 0 }); DASH = null; toast('Shift opened'); render(); } catch (e) { toast(e.message, true); } };
    return;
  }
  const z = r.open;
  main.innerHTML = `<div class="doc-head noprint"><h2>Shift #${z.id} <span class="pill good">Open</span></h2><div class="tools"><button class="light" onclick="print()">Print X-report</button></div></div>
    <div class="dgrid"><section class="panel s7">${zHtml(z)}</section>
    <section class="panel s5 noprint"><h3>Count the cash</h3><table class="mini denoms"><tbody>
      ${r.notes.map(n => `<tr><td>Rs ${n}</td><td>×</td><td><input type="number" min="0" step="1" data-n="${n}" style="width:80px"></td><td class="n" id="dn${n}">0</td></tr>`).join('')}</tbody></table>
      <p class="totline">Counted <b id="cnt">0.00</b> · Expected <b>${fmt(z.expected)}</b> · Difference <b id="dif">${fmt(-z.expected)}</b></p>
      <label>Note<input id="znote" placeholder="e.g. 50 short, paid for tea"></label>
      <div class="actions"><button id="close">${ico('check')}Close shift</button></div></section></div>`;
  const count = () => {
    let c = 0;
    main.querySelectorAll('[data-n]').forEach(i => { const v = (+i.value || 0) * +i.dataset.n; c += v; $('#dn' + i.dataset.n).textContent = num(v); });
    $('#cnt').textContent = fmt(c); $('#dif').textContent = fmt(c - z.expected);
    $('#dif').className = Math.abs(c - z.expected) < 0.005 ? 'up' : 'down';
  };
  main.querySelector('.denoms').oninput = () => { DIRTY = true; count(); };
  $('#close').onclick = async () => {
    const denoms = Object.fromEntries([...main.querySelectorAll('[data-n]')].map(i => [i.dataset.n, +i.value || 0]));
    if (!confirm(`Close shift with Rs ${$('#cnt').textContent} counted?`)) return;
    try {
      const done = await api('/api/shift/close', { denoms, note: $('#znote').value });
      DIRTY = false; DASH = null;
      main.innerHTML = `<div class="doc-head noprint"><h2>Z-report · shift #${done.id}</h2><div class="tools"><button onclick="print()">Print Z-report</button><a href="#/"><button class="light">Dashboard</button></a></div></div>${zHtml(done)}`;
      toast('Shift closed');
    } catch (e) { toast(e.message, true); }
  };
}

// ---------- expiry claims ----------
const CLAIM_PILL = { pending: 'warn', sent: 'brand', settled: 'good', rejected: 'crit' };
async function claimsPage() {
  if (!can('PRET')) throw new Error('Not allowed');
  const accounts = await master('accounts');
  const sups = accounts.filter(a => a.party === 'supplier');
  main.innerHTML = `<div id="cw"><h2>Expiry claims</h2><p class="sub">Expired and near-expiry batches go back to the supplier for credit. Make a claim, mark it sent, then settled when the credit comes.</p>
    <div class="bar card"><label>Expiring within (days)<input id="days" type="number" min="0" value="60" style="width:90px"></label></div>
    <section class="panel"><h3>Batches to claim</h3><div id="cand"></div></section><section class="panel" style="margin-top:16px"><h3>Claims register</h3><div id="reg"></div></section></div>`;
  let data;
  const load = async () => {
    data = await api('/api/claims?days=' + (+$('#days').value || 0));
    $('#cand').innerHTML = data.candidates.length ? `<div class="tbl"><table><thead><tr><th>Item</th><th>Batch</th><th>Expiry</th><th></th><th class="n">Qty</th><th class="n">Value</th><th>Supplier</th><th></th></tr></thead><tbody>
      ${data.candidates.map((c, i) => `<tr><td>${esc(c.item)}</td><td>${esc(c.batch || '–')}</td><td>${esc(c.expiry)}</td><td>${expiryPill(c.expiry)}</td><td class="n">${stockText(c.pieces, c.pcs)}</td><td class="n">${fmt(c.value)}</td>
        <td><select data-sup="${i}"><option value="">--</option>${options(sups, c.supplier_id)}</select></td><td><button class="sm" data-claim="${i}">Claim</button></td></tr>`).join('')}</tbody></table></div>`
      : '<p class="empty">Nothing to claim in this window.</p>';
    $('#reg').innerHTML = data.claims.length ? `<div class="tbl"><table><thead><tr><th>#</th><th>Date</th><th>Item</th><th>Batch</th><th class="n">Qty</th><th class="n">Value</th><th>Supplier</th><th>Status</th><th>Ref</th><th class="n">Settled</th><th></th></tr></thead><tbody>
      ${data.claims.map(c => `<tr><td>${c.id}</td><td>${c.date}</td><td>${esc(c.item)}</td><td>${esc(c.batch || '–')}</td><td class="n">${stockText(c.pieces, c.pcs)}</td><td class="n">${fmt(c.value)}</td><td>${esc(c.supplier || '')}</td>
        <td><span class="pill ${CLAIM_PILL[c.status]}">${c.status}</span></td><td>${esc(c.ref || '')}</td><td class="n">${c.settled_amount ? fmt(c.settled_amount) : ''}</td>
        <td class="acts">${c.status === 'pending' ? `<button class="light sm" data-st="sent" data-id="${c.id}">Mark sent</button>` : ''}
          ${['pending', 'sent'].includes(c.status) ? `<button class="light sm" data-st="settled" data-id="${c.id}">Settled</button><button class="light sm danger" data-st="rejected" data-id="${c.id}">Rejected</button>
          <button class="light sm" data-pret="${c.id}" title="Make a purchase return for this batch">Return</button>` : ''}</td></tr>`).join('')}</tbody></table></div>` : '<p class="empty">No claims yet.</p>';
  };
  $('#days').onchange = load;
  $('#cw').onclick = async e => {
    const b = e.target.closest('button');
    if (!b) return;
    try {
      if (b.dataset.claim !== undefined) {
        const c = data.candidates[+b.dataset.claim];
        await api('/api/claims', { item_id: c.item_id, batch: c.batch, expiry: c.expiry, pieces: c.pieces, supplier_id: $(`[data-sup="${b.dataset.claim}"]`).value });
        toast('Claim made'); await load();
      } else if (b.dataset.st) {
        const c = data.claims.find(x => x.id === +b.dataset.id);
        const body = { id: c.id, status: b.dataset.st };
        if (b.dataset.st === 'sent') { const ref = prompt('Dispatch / claim reference', c.ref || ''); if (ref === null) return; body.ref = ref; }
        if (b.dataset.st === 'settled') { const amt = prompt('Amount credited by the supplier', c.value); if (amt === null) return; body.settled_amount = amt; }
        if (b.dataset.st === 'rejected' && !confirm('Mark this claim as rejected?')) return;
        await api('/api/claims', body); toast('Claim ' + b.dataset.st); await load();
      } else if (b.dataset.pret) {
        const c = data.claims.find(x => x.id === +b.dataset.pret);
        const pcsUnit = c.pcs > 1 && c.pieces % c.pcs !== 0;
        sessionStorage.setItem('prefill', JSON.stringify({ type: 'PRET', party_id: c.supplier_id, note: `Expiry claim #${c.id}`,
          lines: [{ item_id: c.item_id, item: c.item, pcs: c.pcs, unit: pcsUnit ? 'pc' : 'pack', qty: pcsUnit ? c.pieces : c.pieces / c.pcs, rate: r4(c.value / (pcsUnit ? c.pieces : c.pieces / c.pcs)), batch: c.batch, expiry: c.expiry }] }));
        go('#/doc/PRET');
      }
    } catch (err) { toast(err.message, true); }
  };
  await load();
}

// ---------- camera / scanner stock count ----------
async function scanPage() {
  if (!can('ADJ')) throw new Error('Not allowed');
  const [items, godowns] = await Promise.all([master('items'), master('godowns')]);
  const st = new Map();
  main.innerHTML = `<h2>Camera stock count</h2><p class="sub">Scan each pack once with the phone camera or a USB scanner (or type the code and press Enter). Then post the differences as one stock adjustment.</p>
    <div class="bar card"><label>Godown<select id="godown">${options(godowns)}</select></label>
      <input id="find" placeholder="Scan or type code / barcode, Enter" autofocus autocomplete="off" style="width:300px"><button id="camb">${ico('camera')}Scan with camera</button></div>
    <div class="tbl"><table><thead><tr><th>Item</th><th class="n">System (packs)</th><th class="n">Counted (packs)</th><th class="n">Difference</th><th></th></tr></thead><tbody id="rows"></tbody></table>
    <p class="empty" id="none">Nothing counted yet.</p></div>
    <div class="totals"><span>Items <b id="ni">0</b></span><span>Packs counted <b id="np">0</b></span><button id="post">${ico('check')}Post differences</button></div>`;
  const draw = () => {
    const rows = [...st.values()];
    $('#rows').innerHTML = rows.map(r => `<tr><td>${esc(r.it.name)}</td><td class="n">${r.sys === null ? '…' : num(r.sys)}</td>
      <td class="n"><input type="number" min="0" step="any" data-id="${r.it.id}" value="${r.counted}" style="width:90px"></td>
      <td class="n">${r.sys === null ? '' : `<b class="${r.counted - r.sys < 0 ? 'down' : r.counted - r.sys > 0 ? 'up' : ''}">${num(r4(r.counted - r.sys))}</b>`}</td>
      <td><button class="light sm" data-del="${r.it.id}" aria-label="Remove">✕</button></td></tr>`).join('');
    $('#none').hidden = rows.length > 0;
    $('#ni').textContent = rows.length; $('#np').textContent = num(rows.reduce((s, r) => s + (+r.counted || 0), 0));
  };
  const sysOf = async r => { const i = await api(`/api/info?item_id=${r.it.id}&godown_id=${$('#godown').value}`); r.sys = r4((i.stock || 0) / r.it.pcs); draw(); };
  const hit = code => {
    const it = findItem(items, code);
    if (!it) return toast(`No item with code ${code}`, true);
    DIRTY = true;
    let r = st.get(it.id);
    if (!r) { r = { it, counted: 0, sys: null }; st.set(it.id, r); sysOf(r); }
    r.counted++;
    draw();
  };
  $('#find').onkeydown = e => { if (e.key === 'Enter' && e.target.value.trim()) { e.preventDefault(); hit(e.target.value); e.target.value = ''; } };
  $('#camb').onclick = () => cameraScan(hit, true);
  $('#rows').onchange = e => { const r = st.get(+e.target.dataset.id); if (r) { r.counted = +e.target.value || 0; DIRTY = true; draw(); } };
  $('#rows').onclick = e => { const id = e.target.closest('[data-del]')?.dataset.del; if (id) { st.delete(+id); draw(); } };
  $('#godown').onchange = () => { for (const r of st.values()) { r.sys = null; sysOf(r); } };
  $('#post').onclick = () => {
    const lines = [...st.values()].filter(r => r.sys !== null && Math.abs(r.counted - r.sys) > 1e-4)
      .map(r => ({ item_id: r.it.id, item: r.it.name, pcs: r.it.pcs, unit: 'pack', qty: r4(r.counted - r.sys), rate: 0 }));
    if (!lines.length) return toast('No differences to post', true);
    DIRTY = false;
    sessionStorage.setItem('prefill', JSON.stringify({ type: 'ADJ', godown_id: +$('#godown').value, note: 'Camera stock count', lines }));
    go('#/doc/ADJ');
  };
}

// ---------- import from Excel ----------
const IMPORTS = {
  items: ['Items (new or changed)', 'code,barcode,name,generic,company,category,pack,pcs,sale_price,sale_price2,cost_price,tax_pct,reorder_level,location', 'items'],
  prices: ['Price list update', 'code,sale_price,sale_price2,cost_price', 'items'],
  opening: ['Opening stock', 'code,qty,batch,expiry,cost', 'ADJ'],
};
async function importPage() {
  const kinds = Object.entries(IMPORTS).filter(([, [, , r]]) => can(r));
  if (!kinds.length) throw new Error('Not allowed');
  const godowns = await master('godowns');
  main.innerHTML = `<h2>Import from Excel</h2><p class="sub">Pick an Excel (.xlsx) or CSV file, or copy the rows in Excel and paste them below. The first row must hold the column names. Items are matched by code (or barcode); nothing is saved if any row has an error.</p>
    <div class="bar card"><label>What<select id="kind">${kinds.map(([k, [t]]) => `<option value="${k}">${t}</option>`).join('')}</select></label>
      <label id="gw">Godown<select id="godown">${options(godowns)}</select></label><label>File<input type="file" id="file" accept=".xlsx,.csv,.txt"></label>
      <button type="button" class="light" id="tpl">${ico('file')}Download template</button></div>
    <p class="sub">Columns: <code id="colsd"></code> (qty = packs, cost = per pack, expiry = YYYY-MM-DD or dd/mm/yyyy)</p>
    <textarea id="paste" rows="5" placeholder="…or paste from Excel here (with the header row)"></textarea>
    <div id="prev"></div><pre class="err" id="errs"></pre>
    <div class="totals"><span>Rows <b id="nr">0</b></span><button id="go">${ico('upload')}Import</button></div>`;
  let rows = [];
  const kind = () => $('#kind').value;
  const show = () => {
    $('#nr').textContent = rows.length; $('#errs').textContent = '';
    const cols = [...new Set(rows.flatMap(r => Object.keys(r)))];
    const known = new Set(IMPORTS[kind()][1].split(','));
    $('#prev').innerHTML = rows.length ? `<div class="tbl"><table class="mini"><thead><tr>${cols.map(c => `<th${known.has(c) ? '' : ' class="muted-t" title="Not used"'}>${esc(c)}</th>`).join('')}</tr></thead><tbody>
      ${rows.slice(0, 15).map(r => `<tr>${cols.map(c => `<td>${esc(r[c] ?? '')}</td>`).join('')}</tr>`).join('')}</tbody></table></div>${rows.length > 15 ? `<p class="count">First 15 of ${rows.length} rows</p>` : ''}` : '';
  };
  const setKind = () => { $('#colsd').textContent = IMPORTS[kind()][1]; $('#gw').hidden = kind() !== 'opening'; show(); };
  $('#kind').onchange = setKind;
  $('#file').onchange = async e => {
    const f = e.target.files[0];
    if (!f) return;
    try { rows = sheetObjects(/\.xlsx$/i.test(f.name) ? await readXlsx(await f.arrayBuffer()) : parseDelimited(await f.text())); $('#paste').value = ''; show(); }
    catch (err) { rows = []; show(); toast(err.message, true); }
  };
  $('#paste').oninput = () => { rows = sheetObjects(parseDelimited($('#paste').value)); show(); };
  $('#tpl').onclick = () => {
    const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(new Blob(['\ufeff' + IMPORTS[kind()][1] + '\r\n'], { type: 'text/csv' })), download: `import-${kind()}.csv` });
    a.click();
  };
  $('#go').onclick = async () => {
    if (!rows.length) return toast('Nothing to import', true);
    try {
      const r = await api('/api/import/' + kind(), { rows, godown_id: +$('#godown').value });
      delete cache.items;
      toast(kind() === 'opening' ? `Opening stock saved: ${r.lines} lines (adjustment #${r.doc.no})` : `Imported: ${r.created} new, ${r.updated} changed`);
      rows = []; $('#paste').value = ''; $('#file').value = ''; show();
    } catch (e) { $('#errs').textContent = e.message; toast('Nothing imported: fix the rows shown', true); }
  };
  setKind();
}

// ---------- settings ----------
const SETTING_LABELS = { points_per_100: 'Loyalty points per Rs 100 spent', point_value: 'Value of 1 point (Rs)', min_margin: 'Low margin alert below (%)', price_alert_pct: 'Purchase price change alert at (%)' };
async function settingsPage() {
  if (!can('users')) throw new Error('Not allowed');
  const st = await api('/api/settings');
  main.innerHTML = `<h2>Settings</h2><form class="form detail" id="f">${Object.entries(SETTING_LABELS).map(([k, t]) => `<label>${t}<input name="${k}" type="number" min="0" step="any" value="${esc(st[k])}"></label>`).join('')}
    <div class="fbtn"><button>${ico('check')}Save</button></div></form>
    <section class="panel" style="margin-top:16px;max-width:760px"><h3>Set on the server PC (environment)</h3><table class="mini"><tbody>
      <tr><td><code>BACKUP_COPY_DIR</code></td><td>Second backup copy on another disk, USB or network share</td></tr>
      <tr><td><code>AUTO_BACKUP=0</code></td><td>Turns the daily automatic backup off</td></tr>
      <tr><td><code>SMS_URL</code></td><td>SMS gateway link with {to} and {text}; without it SMS stay in the outbox</td></tr>
      <tr><td><code>TLS_CERT</code>, <code>TLS_KEY</code></td><td>HTTPS certificate: phones need it for the camera scanner</td></tr></tbody></table></section>`;
  $('#f').onsubmit = async e => {
    e.preventDefault();
    try { await api('/api/settings', Object.fromEntries(new FormData(e.target))); toast('Settings saved'); } catch (err) { toast(err.message, true); }
  };
}

// ---------- SMS outbox ----------
async function messagesPage() {
  if (!can('users')) throw new Error('Not allowed');
  const r = await api('/api/messages');
  main.innerHTML = `<h2>SMS outbox</h2><p class="sub">${r.gateway ? 'An SMS gateway is set: queued messages go out every minute.'
    : 'No SMS gateway is set up, so messages wait here. WhatsApp buttons work without a gateway: they open WhatsApp with the text ready.'}</p>
    <div class="tbl"><table><thead><tr><th>Time</th><th>User</th><th>To</th><th>Kind</th><th>Status</th><th>Message</th></tr></thead><tbody>
    ${r.rows.map(m => `<tr><td>${esc(m.at)}</td><td>${esc(m.user)}</td><td>${esc(m.to_phone)}</td><td>${esc(m.kind || '')}</td>
      <td><span class="pill ${m.status === 'sent' ? 'good' : m.status === 'failed' ? 'crit' : 'warn'}" title="${esc(m.error || '')}">${m.status}</span></td><td class="msg">${esc(m.body)}</td></tr>`).join('')}</tbody></table>
    ${r.rows.length ? '' : '<p class="empty">No messages yet.</p>'}</div>`;
}

render();
