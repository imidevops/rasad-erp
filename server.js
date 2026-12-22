// Rasad ERP: POS / inventory / accounts portal. Zero dependencies, needs Node >= 22.13.
'use strict';
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { DatabaseSync } = require('node:sqlite');

const PORT = +process.env.PORT || 8080;
const DB_FILE = process.env.DB_FILE || path.join(__dirname, 'data', 'rasad.db');
const BACKUP_DIR = process.env.BACKUP_DIR || path.join(path.dirname(path.resolve(DB_FILE === ':memory:' ? 'x' : DB_FILE)), 'backups');
const SHOP = process.env.SHOP_NAME || 'My Medical Store';
// Online demo (DEMO=1): one public demo password, users and groups locked. Never set DEMO on a real shop.
const DEMO = process.env.DEMO === '1';
const DEMO_PASSWORD = 'demo1234';
const PUBLIC = path.join(__dirname, 'public');

if (DB_FILE !== ':memory:') fs.mkdirSync(path.dirname(DB_FILE), { recursive: true });
const db = new DatabaseSync(DB_FILE);
// ponytail: no schema migrations yet; add an ALTER TABLE step here before changing columns on a live database.
db.exec(`
pragma journal_mode=wal; pragma foreign_keys=on;
create table if not exists groups(name text primary key, rights text not null default '');
create table if not exists users(id integer primary key, username text unique not null, pass text not null,
  role text not null default 'cashier' references groups(name), active int not null default 1);
create table if not exists godowns(id integer primary key, name text unique not null);
create table if not exists accounts(id integer primary key, code text unique, name text not null,
  type text not null check(type in ('asset','liability','equity','income','expense')),
  party text check(party in ('customer','supplier')), contact text, phone text, address text, city text, area text,
  cnic text, ntn text, email text, credit_limit real not null default 0, credit_days int not null default 0,
  price_level int not null default 1 check(price_level in (1,2)));
create table if not exists items(id integer primary key, code text unique, barcode text unique, name text not null,
  generic text, company text, category text, item_class text, location text, pack text,
  pcs int not null default 1 check(pcs >= 1), sale_price real not null default 0, sale_price2 real not null default 0,
  cost_price real not null default 0, tax_pct real not null default 0, reorder_level real not null default 0,
  optimum_level real not null default 0, max_disc real not null default 0, lock_price int not null default 0,
  narcotic int not null default 0, active int not null default 1);
create table if not exists docs(id integer primary key, type text not null, no int not null, date text not null,
  party_id int references accounts(id), godown_id int references godowns(id), to_godown_id int references godowns(id),
  discount real not null default 0, paid real not null default 0, total real not null default 0, note text, ref text, opening int not null default 0,
  salesman text, status text not null default 'ok', user_id int references users(id),
  created_at text not null default (datetime('now','localtime')), modified_by int references users(id), modified_at text,
  unique(type, no));
create table if not exists lines(id integer primary key, doc_id int not null references docs(id), item_id int not null references items(id),
  batch text, expiry text, unit text not null default 'pack', qty real not null, bonus real not null default 0,
  base_qty real not null default 0, rate real not null, disc_pct real not null default 0, tax_pct real not null default 0,
  amount real not null, cost real not null default 0);
create table if not exists stock(id integer primary key, doc_id int not null references docs(id), item_id int not null references items(id),
  godown_id int not null references godowns(id), batch text, expiry text, qty real not null, cost real not null default 0);
create table if not exists ledger(id integer primary key, doc_id int not null references docs(id), date text not null,
  account_id int not null references accounts(id), debit real not null default 0, credit real not null default 0, narration text);
create table if not exists audit(id integer primary key, at text not null default (datetime('now','localtime')),
  user_id int, action text not null, detail text);
create index if not exists stock_item on stock(item_id, godown_id);
create index if not exists stock_doc on stock(doc_id);
create index if not exists ledger_acc on ledger(account_id, date);
create index if not exists ledger_doc on ledger(doc_id);
create index if not exists lines_doc on lines(doc_id);
create index if not exists docs_type on docs(type, date);
create table if not exists settings(k text primary key, v text);
create table if not exists patients(id integer primary key, name text not null, phone text, age int, gender text, address text,
  allergies text, notes text, active int not null default 1);
create table if not exists interactions(id integer primary key, generic_a text not null, generic_b text not null,
  severity text not null default 'moderate' check(severity in ('minor','moderate','major')), note text);
create table if not exists schemes(id integer primary key, name text, item_id int references items(id), company text,
  doc_type text not null default 'SALE' check(doc_type in ('SALE','PUR')), min_qty real not null default 1, bonus real not null default 0,
  disc_pct real not null default 0, date_from text, date_to text, active int not null default 1);
create table if not exists shifts(id integer primary key, user_id int not null references users(id), opened_at text not null,
  closed_at text, start_doc int not null default 0, end_doc int, opening_cash real not null default 0, expected real, counted real, diff real, denoms text, note text);
create table if not exists claims(id integer primary key, date text not null, supplier_id int references accounts(id),
  item_id int not null references items(id), batch text, expiry text, pieces real not null, value real not null default 0,
  status text not null default 'pending' check(status in ('pending','sent','settled','rejected')), ref text,
  settled_amount real not null default 0, note text, user_id int references users(id));
create table if not exists messages(id integer primary key, at text not null default (datetime('now','localtime')), user_id int,
  to_phone text not null, body text not null, kind text, status text not null default 'queued', error text, sent_at text);
`);
// Columns added after the first release: added in place on older databases.
const addCol = (t, col, def) => {
  if (!db.prepare(`select 1 from pragma_table_info('${t}') where name=?`).get(col)) db.exec(`alter table ${t} add column ${col} ${def}`);
};
addCol('docs', 'patient_id', 'int references patients(id)');
addCol('docs', 'doctor', 'text');
addCol('docs', 'refill_days', 'int');
addCol('docs', 'points_used', 'real not null default 0');
addCol('docs', 'points_earned', 'real not null default 0');
db.exec('create index if not exists docs_patient on docs(patient_id)');
const SETTINGS = { points_per_100: '1', point_value: '1', min_margin: '10', price_alert_pct: '5' };
const setting = k => +(db.prepare('select v from settings where k=?').get(k)?.v ?? SETTINGS[k]);
// Stock is kept in pieces. cost_price / sale_price are per pack; stock.cost and lines.cost are per piece.

// System accounts. Codes are fixed: posting rules below refer to them.
const SYS = { CASH: '1001', TAX: '2101', OPEN_EQ: '3001', SALES: '4001', SRET: '4002', PUR: '5001', PRET: '5002', OPEN_STOCK: '5104' };
const insA = db.prepare('insert or ignore into accounts(code,name,type) values(?,?,?)');
for (const a of [['1001', 'Cash in Hand', 'asset'], ['1002', 'Bank', 'asset'], ['2101', 'Sales Tax', 'liability'],
  ['3001', 'Opening Balance Equity', 'equity'], ['4001', 'Sales', 'income'], ['4002', 'Sales Return', 'income'],
  ['5001', 'Purchases', 'expense'], ['5002', 'Purchase Return', 'expense'], ['5101', 'Rent', 'expense'],
  ['5102', 'Salaries', 'expense'], ['5103', 'Utilities', 'expense'], ['5104', 'Opening Stock Entered', 'expense']]) insA.run(...a);
db.exec("insert into godowns(name) select 'Main Store' where not exists (select 1 from godowns)");

// ---------- rights ----------
const ALL_RIGHTS = ['SALE', 'SRET', 'QUO', 'SO', 'REF', 'PUR', 'PRET', 'PO', 'TRF', 'ADJ', 'CPV', 'CRV', 'JV',
  'edit_docs', 'price_change', 'items', 'accounts', 'godowns', 'reports', 'fin_reports', 'backup', 'users'];
const insG = db.prepare('insert or ignore into groups(name,rights) values(?,?)');
insG.run('admin', '*');
insG.run('manager', ALL_RIGHTS.filter(r => r !== 'users').join(','));
insG.run('cashier', 'SALE,SRET,QUO,REF,reports');
const rightsOf = role => {
  const g = db.prepare('select rights from groups where name=?').get(role);
  return new Set(!g ? [] : g.rights === '*' ? ALL_RIGHTS : g.rights.split(',').filter(Boolean));
};
const can = (u, right) => (u.rights || rightsOf(u.role)).has(right);

// ---------- auth ----------
const hash = (pw, salt = crypto.randomBytes(16).toString('hex')) => salt + ':' + crypto.scryptSync(pw, salt, 32).toString('hex');
const verify = (pw, stored) => {
  const [salt, h] = stored.split(':');
  return crypto.timingSafeEqual(Buffer.from(h, 'hex'), crypto.scryptSync(pw, salt, 32));
};
if (!db.prepare('select count(*) n from users').get().n) {
  const pw = process.env.ADMIN_PASSWORD || (DEMO ? DEMO_PASSWORD : crypto.randomBytes(9).toString('base64url'));
  db.prepare("insert into users(username,pass,role) values('admin',?,'admin')").run(hash(pw));
  if (!process.env.ADMIN_PASSWORD && !DEMO && DB_FILE !== ':memory:') {
    // Written to a file next to the database (not into the console or logs). Delete it after the first login.
    const f = path.join(path.dirname(DB_FILE), 'first-admin-password.txt');
    fs.writeFileSync(f, pw + '\n', { mode: 0o600 });
    console.log(`First run: user "admin", password is in ${f}. Change it under Setup > Users, then delete that file.`);
  }
}
const sessions = new Map(); // sid -> {userId, started, exp}. ponytail: in-memory, everyone logs in again after a restart
const fails = new Map();    // username -> {n, until}

// ---------- helpers ----------
const round = (n, d = 2) => Math.round((+n + Number.EPSILON) * 10 ** d) / 10 ** d;
const today = () => new Date(Date.now() - new Date().getTimezoneOffset() * 6e4).toISOString().slice(0, 10); // local date
const bad = (msg, status = 400) => Object.assign(new Error(msg), { status });
const accId = code => db.prepare('select id from accounts where code=?').get(code).id;
const isDate = d => /^\d{4}-\d{2}-\d{2}$/.test(d || '');
const range = q => [isDate(q.from) ? q.from : '0000-01-01', isDate(q.to) ? q.to : '9999-12-31'];
const table = (sql, params = []) => {
  const st = db.prepare(sql);
  return { columns: st.columns().map(c => c.name), rows: st.all(...params) };
};
const balance = id => db.prepare('select round(coalesce(sum(debit-credit),0),2) b from ledger where account_id=?').get(id).b;
const audit = (u, action, detail) => db.prepare('insert into audit(user_id,action,detail) values(?,?,?)').run(u?.id ?? null, action, detail ?? null);

// ---------- masters ----------
const MASTERS = {
  items: ['code', 'barcode', 'name', 'generic', 'company', 'category', 'item_class', 'location', 'pack', 'pcs', 'sale_price',
    'sale_price2', 'cost_price', 'tax_pct', 'reorder_level', 'optimum_level', 'max_disc', 'lock_price', 'narcotic', 'active'],
  accounts: ['code', 'name', 'type', 'party', 'contact', 'phone', 'address', 'city', 'area', 'cnic', 'ntn', 'email',
    'credit_limit', 'credit_days', 'price_level'],
  godowns: ['name'],
  users: ['username', 'role', 'active'],
  groups: ['name', 'rights'],
  patients: ['name', 'phone', 'age', 'gender', 'address', 'allergies', 'notes', 'active'],
  interactions: ['generic_a', 'generic_b', 'severity', 'note'],
  schemes: ['name', 'item_id', 'company', 'doc_type', 'min_qty', 'bonus', 'disc_pct', 'date_from', 'date_to', 'active'],
};
const NUMBERS = { pcs: 1, sale_price: 0, sale_price2: 0, cost_price: 0, tax_pct: 0, reorder_level: 0, optimum_level: 0, max_disc: 0,
  lock_price: 0, narcotic: 0, active: 1, credit_limit: 0, credit_days: 0, price_level: 1, age: null, min_qty: 1, bonus: 0, disc_pct: 0 };
const MASTER_RIGHT = { items: 'items', accounts: 'accounts', godowns: 'godowns', users: 'users', groups: 'users', patients: 'SALE', interactions: 'items', schemes: 'items' };
const MASTER_RE = /^\/api\/m\/(items|accounts|godowns|users|groups|patients|interactions|schemes)$/;
function listMaster(t, q) {
  const cols = t === 'users' ? 'id,username,role,active' : t === 'groups' ? 'name id, name, rights'
    : t === 'schemes' ? "s.*, coalesce(i.name, '') item" : t === 'patients' ? `p.*, ${POINTS_SQL} points` : '*';
  const from = t === 'schemes' ? 'schemes s left join items i on i.id=s.item_id' : t === 'patients' ? 'patients p' : t;
  const s = q.q ? `%${q.q}%` : null;
  const where = !s ? '' : t === 'items' ? 'where name like ? or code like ? or barcode like ? or generic like ? or company like ?'
    : t === 'accounts' ? 'where name like ? or code like ? or phone like ? or area like ?'
    : t === 'patients' ? 'where p.name like ? or p.phone like ?' : t === 'interactions' ? 'where generic_a like ? or generic_b like ?' : '';
  const n = (where.match(/\?/g) || []).length;
  const order = { accounts: 'code', users: 'username', godowns: 'id', interactions: 'generic_a, generic_b', schemes: 's.id', patients: 'p.name' }[t] || 'name';
  return db.prepare(`select ${cols} from ${from} ${where} order by ${order} limit 5000`).all(...Array(n).fill(s));
}
// Loyalty points of a patient: earned minus used on saved sales (cancelled sales do not count).
const POINTS_SQL = "(select coalesce(sum(points_earned - points_used),0) from docs where patient_id=p.id and status='ok')";
const pointsOf = (id, exceptDoc = 0) => db.prepare(`select coalesce(sum(points_earned - points_used),0) v from docs
  where patient_id=? and status='ok' and id<>?`).get(id, exceptDoc).v;
// Best active company scheme for an item on a date: an item's own scheme wins over its company's.
const schemeFor = (item, docType, date, qty = Infinity) => db.prepare(`select * from schemes where active=1 and doc_type=?
  and (item_id=? or (item_id is null and lower(trim(company))=lower(trim(?)))) and (date_from is null or date_from<=?) and (date_to is null or date_to>=?)
  and min_qty<=? order by item_id is null, min_qty desc limit 1`).get(docType, item.id, item.company || '', date, date, qty);
// Trims and checks the fields of a master record; returns the column names and values to store.
function masterVals(t, b) {
  const fields = MASTERS[t].filter(f => f in b);
  const vals = fields.map(f => {
    const v = typeof b[f] === 'string' ? b[f].trim() : b[f];
    if (!(f in NUMBERS)) return v === '' ? null : v;
    if (v === '' || v === null || v === undefined) return NUMBERS[f]; // empty number box = default
    if (!Number.isFinite(+v) || +v < 0) throw bad(`${f.replace(/_/g, ' ')} must be a number, 0 or more`);
    return +v;
  });
  return { fields, vals };
}
function saveMaster(u, t, b) {
  if (!can(u, MASTER_RIGHT[t])) throw bad('Not allowed', 403);
  if (t === 'groups') {
    const name = String(b.name || '').trim().toLowerCase();
    if (!name) throw bad('Group name required');
    if (name === 'admin') throw bad('The admin group always has every right');
    const rights = String(b.rights || '').split(',').map(r => r.trim()).filter(r => ALL_RIGHTS.includes(r));
    db.prepare('insert into groups(name,rights) values(?,?) on conflict(name) do update set rights=excluded.rights').run(name, rights.join(','));
    audit(u, 'save group', name);
    return { id: name };
  }
  const { fields, vals } = masterVals(t, b);
  const val = f => vals[fields.indexOf(f)];
  if (t === 'patients' && !b.id && !val('name')) throw bad('Patient name required');
  if (t === 'interactions') {
    if (!val('generic_a') || !val('generic_b')) throw bad('Both generics are required');
    if (fields.includes('severity') && !['minor', 'moderate', 'major'].includes(val('severity'))) throw bad('Severity must be minor, moderate or major');
  }
  if (t === 'schemes') {
    if (!val('item_id') && !val('company')) throw bad('Pick an item or type a company');
    if (!(val('min_qty') >= 1)) throw bad('Minimum quantity must be 1 or more');
    if (!val('bonus') && !val('disc_pct')) throw bad('Give a bonus or a discount');
    if (val('disc_pct') > 100) throw bad('Discount must be 100% or less');
    for (const f of ['date_from', 'date_to']) if (val(f) && !isDate(val(f))) throw bad(`${f.replace('_', ' ')} must be a date`);
  }
  if (t === 'items' && fields.includes('pcs')) {
    const pcs = vals[fields.indexOf('pcs')];
    if (!(pcs >= 1) || !Number.isInteger(pcs)) throw bad('Pieces per pack must be a whole number, 1 or more');
    const old = b.id && db.prepare('select pcs from items where id=?').get(b.id);
    if (old && pcs !== old.pcs && db.prepare('select count(*) n from stock where item_id=?').get(b.id).n) throw bad('Pieces per pack cannot change after the item has stock movements');
  }
  if (t === 'users') {
    if ('role' in b && !db.prepare('select 1 from groups where name=?').get(b.role)) throw bad('Unknown group');
    if (b.password) { fields.push('pass'); vals.push(hash(String(b.password))); }
    if (!b.id && !b.password) throw bad('Password required');
    if (b.password && String(b.password).length < 6) throw bad('Password must be at least 6 characters');
  }
  db.exec('begin immediate');
  try {
    let id;
    if (b.id) {
      if (!fields.length) throw bad('Nothing to save');
      db.prepare(`update ${t} set ${fields.map(f => f + '=?').join(',')} where id=?`).run(...vals, b.id);
      id = +b.id;
    } else {
      id = Number(db.prepare(`insert into ${t}(${fields.join(',')}) values(${fields.map(() => '?').join(',')})`).run(...vals).lastInsertRowid);
    }
    if (t === 'users' && !db.prepare("select count(*) n from users where role='admin' and active=1").get().n) throw bad('At least one active admin is needed');
    audit(u, 'save ' + t.slice(0, -1), `${b.name || b.username || ''} #${id}${b.password ? ' (password changed)' : ''}`);
    db.exec('commit');
    return { id };
  } catch (e) {
    db.exec('rollback');
    throw e;
  }
}

// ---------- documents ----------
// s = stock direction, acc = goods account, dr = party is debited (else credited), party = party required.
const DOC = {
  SALE: { s: -1, acc: SYS.SALES, dr: true, party: true }, SRET: { s: 1, acc: SYS.SRET, dr: false, party: true },
  PUR: { s: 1, acc: SYS.PUR, dr: false, party: true }, PRET: { s: -1, acc: SYS.PRET, dr: true, party: true },
  PO: { party: true }, QUO: { party: true }, SO: { party: true }, REF: {},
  TRF: { s: -1 }, ADJ: { s: 1 },
};
const VOUCHERS = new Set(['JV', 'CPV', 'CRV']);

// Adds a stock movement in pieces. Outgoing stock is taken from batches, nearest expiry first (FEFO).
function moveStock(docId, item, godownId, qty, batch, expiry, cost, skipExpired, date) {
  const insS = db.prepare('insert into stock(doc_id,item_id,godown_id,batch,expiry,qty,cost) values(?,?,?,?,?,?,?)');
  if (qty > 0) { insS.run(docId, item.id, godownId, batch || null, expiry || null, qty, cost); return [{ batch, expiry, qty }]; }
  let need = -qty;
  const out = [];
  const p = [item.id, godownId];
  let filter = '';
  if (batch) { filter += ' and batch=?'; p.push(batch); }
  if (skipExpired) { filter += ' and (expiry is null or expiry >= ?)'; p.push(date); }
  const rows = db.prepare(`select batch, expiry, sum(qty) q from stock where item_id=? and godown_id=?${filter}
    group by batch, expiry having q > 0.0001 order by expiry is null, expiry`).all(...p);
  for (const r of rows) {
    if (need <= 1e-6) break;
    const take = Math.min(need, r.q);
    insS.run(docId, item.id, godownId, r.batch, r.expiry, -take, cost);
    out.push({ batch: r.batch, expiry: r.expiry, qty: take });
    need -= take;
  }
  if (need > 1e-6) {
    const pcs = need >= item.pcs ? `${round(need / item.pcs)} packs` : `${round(need)} pieces`;
    throw bad(`Not enough stock of ${item.name}${batch ? ' batch ' + batch : ''}${skipExpired ? ' (expired stock is not sold)' : ''}: short by ${pcs}`);
  }
  return out;
}

function postLines(u, id, no, t, R, date, b) {
  const lines = Array.isArray(b.lines) ? b.lines : [];
  if (!lines.length) throw bad('Add at least one item');
  if (R.party && !b.party_id) throw bad('Party required');
  if (R.s && !b.godown_id) throw bad('Godown required');
  if (t === 'TRF' && (!b.to_godown_id || +b.to_godown_id === +b.godown_id)) throw bad('Pick a different target godown');
  let net = 0, tax = 0, inValue = 0;
  const insL = db.prepare(`insert into lines(doc_id,item_id,batch,expiry,unit,qty,bonus,base_qty,rate,disc_pct,tax_pct,amount,cost)
    values(?,?,?,?,?,?,?,?,?,?,?,?,?)`);
  for (const l of lines) {
    const item = db.prepare('select * from items where id=?').get(l.item_id);
    if (!item) throw bad('Unknown item');
    const unit = l.unit === 'pc' && item.pcs > 1 ? 'pc' : 'pack';
    const per = unit === 'pc' ? 1 : item.pcs; // pieces in one unit of this line
    const qty = +l.qty, bonus = +l.bonus || 0, rate = +l.rate || 0, disc = +l.disc_pct || 0;
    const tp = l.tax_pct === undefined || l.tax_pct === '' || l.tax_pct === null ? item.tax_pct : +l.tax_pct;
    if (!Number.isFinite(qty) || !qty || (t !== 'ADJ' && qty < 0)) throw bad(`Wrong quantity for ${item.name}`);
    if (!Number.isFinite(rate) || rate < 0 || disc < 0 || disc > 100 || !(tp >= 0) || bonus < 0 || (bonus && t === 'ADJ')) throw bad(`Wrong rate, discount, bonus or tax for ${item.name}`);
    if (t === 'SALE' && !can(u, 'price_change')) {
      const list = Math.min(...[item.sale_price, item.sale_price2].filter(x => x > 0)) / (unit === 'pc' ? item.pcs : 1);
      if (item.lock_price && Number.isFinite(list) && rate < list - 0.005) throw bad(`Price of ${item.name} is locked`);
      const maxDisc = Math.max(item.max_disc, schemeFor(item, 'SALE', date, qty)?.disc_pct || 0); // a company scheme may allow more
      if (item.max_disc > 0 && disc > maxDisc) throw bad(`Max discount on ${item.name} is ${maxDisc}%`);
    }
    if (t === 'PUR' && b._alerts) {
      const packRate = unit === 'pc' ? rate * item.pcs : rate;
      const prev = db.prepare(`select case l.unit when 'pc' then l.rate*? else l.rate end r from lines l join docs d on d.id=l.doc_id
        where l.item_id=? and d.type='PUR' and d.status='ok' and d.id<>? order by d.date desc, d.id desc limit 1`).get(item.pcs, item.id, id);
      const pct = prev?.r > 0 ? (packRate - prev.r) / prev.r * 100 : 0;
      if (Math.abs(pct) >= setting('price_alert_pct')) b._alerts.push(`${item.name}: rate ${pct > 0 ? 'up' : 'down'} ${round(Math.abs(pct), 1)}% (${round(prev.r)} → ${round(packRate)} per pack)`);
      if (item.sale_price > 0 && packRate * (1 - disc / 100) >= item.sale_price) b._alerts.push(`${item.name}: sale price ${round(item.sale_price)} is not above the new cost ${round(packRate * (1 - disc / 100))}`);
    }
    const amount = round(qty * rate * (1 - disc / 100));
    net += amount; tax += round(amount * tp / 100);
    const base = round((qty + bonus) * per, 4);
    const costPc = item.cost_price / item.pcs;
    let moveCost = costPc;
    if (base > 0 && (t === 'PUR' || (t === 'ADJ' && rate))) {
      // Moving average cost; bonus pieces lower the cost. ponytail: bill discount is not spread into cost,
      // and editing / cancelling a purchase does not roll the average back.
      moveCost = amount / base;
      const onHand = db.prepare('select coalesce(sum(qty),0) q from stock where item_id=?').get(item.id).q;
      const avg = onHand > 0 ? (onHand * costPc + base * moveCost) / (onHand + base) : moveCost;
      db.prepare('update items set cost_price=? where id=?').run(round(avg * item.pcs, 4), item.id);
    }
    insL.run(id, item.id, l.batch || null, l.expiry || null, unit, qty, bonus, base, rate, disc, tp, amount, costPc);
    if (b.opening && t === 'ADJ') {
      if (base < 0) throw bad('Opening stock cannot have minus quantities');
      inValue += base * moveCost;
    }
    if (!R.s) continue;
    const moved = moveStock(id, item, +b.godown_id, R.s * base, l.batch, l.expiry, moveCost, t === 'SALE', date);
    if (t === 'TRF') for (const m of moved) moveStock(id, item, +b.to_godown_id, m.qty, m.batch, m.expiry, costPc);
  }
  const goods = round(net - (+b.discount || 0) - (b._pointsValue || 0)); // redeemed loyalty points work like a bill discount
  tax = round(tax);
  const total = round(goods + tax);
  if (b.opening && t === 'ADJ' && round(inValue)) {
    // Opening stock is capital, not profit: Dr Opening Stock Entered (P&L) / Cr Opening Balance Equity.
    const v = round(inValue);
    const insO = db.prepare('insert into ledger(doc_id,date,account_id,debit,credit,narration) values(?,?,?,?,?,?)');
    insO.run(id, date, accId(SYS.OPEN_STOCK), v, 0, `Opening stock ADJ #${no}`);
    insO.run(id, date, accId(SYS.OPEN_EQ), 0, v, `Opening stock ADJ #${no}`);
    return v;
  }
  if (!R.acc) return R.party ? total : 0;
  if (goods < 0) throw bad('Discount is larger than the bill');
  const paid = round(+b.paid || 0);
  const cash = accId(SYS.CASH);
  if (paid < 0 || paid > total + 0.005) throw bad('Paid amount must be between 0 and the bill total');
  const p = db.prepare('select name, party, credit_limit from accounts where id=?').get(b.party_id);
  if (!p) throw bad('Unknown party');
  if (t === 'SALE' && p.credit_limit > 0 && balance(b.party_id) + total - paid > p.credit_limit + 0.005) throw bad(`Credit limit of ${p.name} exceeded`);
  const insGl = db.prepare('insert into ledger(doc_id,date,account_id,debit,credit,narration) values(?,?,?,?,?,?)');
  const side = (dr, amt) => (dr ? [amt, 0] : [0, amt]);
  const nar = `${t} #${no}${b.note ? ' ' + b.note : ''}`;
  insGl.run(id, date, +b.party_id, ...side(R.dr, total), nar);
  insGl.run(id, date, accId(R.acc), ...side(!R.dr, goods), nar);
  if (tax) insGl.run(id, date, accId(SYS.TAX), ...side(!R.dr, tax), nar);
  if (paid && +b.party_id !== cash) { // money paid / received on the spot
    insGl.run(id, date, +b.party_id, ...side(!R.dr, paid), `Paid on ${t} #${no}`);
    insGl.run(id, date, cash, ...side(R.dr, paid), `Paid on ${t} #${no}`);
  }
  return total;
}

// CPV / CRV: cash side is added automatically. JV: entries must balance by themselves.
function postVoucher(id, no, t, date, b) {
  const rows = (Array.isArray(b.entries) ? b.entries : [])
    .map(e => ({ a: +e.account_id, d: round(+e.debit || 0), c: round(+e.credit || 0), n: e.narration || b.note || null }))
    .filter(e => e.a && (e.d || e.c));
  if (!rows.length) throw bad('Add at least one entry');
  if (rows.some(r => r.d < 0 || r.c < 0 || !Number.isFinite(r.d) || !Number.isFinite(r.c))) throw bad('Amounts must be positive numbers');
  const sum = k => round(rows.reduce((s, r) => s + r[k], 0));
  if (t !== 'JV') {
    const diff = round(sum('d') - sum('c'));
    if (diff) rows.push({ a: accId(SYS.CASH), d: diff < 0 ? -diff : 0, c: diff > 0 ? diff : 0, n: `${t} #${no}` });
  }
  if (sum('d') !== sum('c')) throw bad(`Debit ${sum('d')} and credit ${sum('c')} do not match`);
  const insGl = db.prepare('insert into ledger(doc_id,date,account_id,debit,credit,narration) values(?,?,?,?,?,?)');
  for (const r of rows) insGl.run(id, date, r.a, r.d, r.c, r.n);
  return sum('d');
}

// Removes a document's stock and ledger rows; returns the items it touched.
function clearPostings(id) {
  const items = db.prepare('select distinct item_id from stock where doc_id=?').all(id).map(r => r.item_id);
  db.prepare('delete from stock where doc_id=?').run(id);
  db.prepare('delete from ledger where doc_id=?').run(id);
  return items;
}
function assertNoNegative(items) {
  if (!items.length) return;
  const r = db.prepare(`select i.name, s.batch from stock s join items i on i.id=s.item_id where s.item_id in (${items.map(() => '?').join(',')})
    group by s.item_id, s.godown_id, s.batch, s.expiry having sum(s.qty) < -0.0001 limit 1`).get(...items);
  if (r) throw bad(`Not possible: stock of ${r.name}${r.batch ? ' batch ' + r.batch : ''} from this document is already sold or moved`);
}

function saveDoc(u, b) {
  let t = b.type, old = null;
  if (b.id) {
    old = db.prepare('select * from docs where id=?').get(+b.id);
    if (!old) throw bad('Not found', 404);
    if (old.status !== 'ok') throw bad('A cancelled document cannot be edited');
    if (!can(u, 'edit_docs')) throw bad('Not allowed to edit saved documents', 403);
    t = old.type;
  }
  const R = DOC[t];
  if (!R && !VOUCHERS.has(t)) throw bad('Unknown document type');
  if (!can(u, t)) throw bad('Not allowed', 403);
  const date = isDate(b.date) ? b.date : today();
  b.opening = t === 'ADJ' && !!b.opening;
  // Patient, doctor, refill and loyalty points belong to sales only.
  const sale = t === 'SALE';
  const patient = sale && +b.patient_id ? +b.patient_id : null;
  if (patient && !db.prepare('select 1 from patients where id=?').get(patient)) throw bad('Unknown patient');
  const used = patient ? +b.points_used || 0 : 0;
  if (!Number.isInteger(used) || used < 0) throw bad('Points to redeem must be a whole number, 0 or more');
  if (used && used > pointsOf(patient, old?.id || 0)) throw bad(`Patient has only ${pointsOf(patient, old?.id || 0)} points`);
  b._pointsValue = round(used * setting('point_value'));
  const refill = sale && +b.refill_days > 0 ? Math.round(+b.refill_days) : null;
  if (t === 'PUR') b._alerts = [];
  const head = [date, +b.party_id || null, +b.godown_id || null, +b.to_godown_id || null, +b.discount || 0, +b.paid || 0,
    b.note || null, b.ref || null, b.salesman || null, b.opening ? 1 : 0, patient, sale ? String(b.doctor || '').trim().slice(0, 80) || null : null, refill, used];
  db.exec('begin immediate');
  try {
    let id, no, touched = [];
    if (old) {
      ({ id, no } = old);
      touched = clearPostings(id);
      db.prepare('delete from lines where doc_id=?').run(id);
      db.prepare(`update docs set date=?,party_id=?,godown_id=?,to_godown_id=?,discount=?,paid=?,note=?,ref=?,salesman=?,opening=?,
        patient_id=?,doctor=?,refill_days=?,points_used=?,modified_by=?,modified_at=datetime('now','localtime') where id=?`).run(...head, u.id, id);
    } else {
      no = db.prepare('select coalesce(max(no),0)+1 n from docs where type=?').get(t).n;
      id = Number(db.prepare(`insert into docs(type,no,date,party_id,godown_id,to_godown_id,discount,paid,note,ref,salesman,opening,
        patient_id,doctor,refill_days,points_used,user_id) values(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(t, no, ...head, u.id).lastInsertRowid);
    }
    const total = R ? postLines(u, id, no, t, R, date, b) : postVoucher(id, no, t, date, b);
    assertNoNegative(touched);
    const earned = patient ? Math.floor(Math.max(0, total) * setting('points_per_100') / 100) : 0;
    db.prepare('update docs set total=?, points_earned=? where id=?').run(total, earned, id);
    audit(u, old ? 'edit' : 'create', `${t} #${no} total ${total}`);
    db.exec('commit');
    return { id, no, ...(patient ? { points_earned: earned } : {}), ...(b._alerts?.length ? { alerts: b._alerts } : {}) };
  } catch (e) {
    db.exec('rollback');
    throw e;
  }
}

function cancelDoc(u, id) {
  const d = db.prepare('select * from docs where id=?').get(id);
  if (!d) throw bad('Not found', 404);
  if (!can(u, 'edit_docs') || !can(u, d.type)) throw bad('Not allowed', 403);
  if (d.status !== 'ok') throw bad('Already cancelled');
  db.exec('begin immediate');
  try {
    assertNoNegative(clearPostings(id));
    db.prepare("update docs set status='cancelled', modified_by=?, modified_at=datetime('now','localtime') where id=?").run(u.id, id);
    audit(u, 'cancel', `${d.type} #${d.no} total ${d.total}`);
    db.exec('commit');
    return { ok: true };
  } catch (e) {
    db.exec('rollback');
    throw e;
  }
}

const getDoc = id => {
  const doc = db.prepare(`select d.*, a.name party, a.phone party_phone, a.address party_address, g.name godown, g2.name to_godown,
    u.username, m.username modified_by_name, p.name patient, p.phone patient_phone from docs d left join accounts a on a.id=d.party_id
    left join patients p on p.id=d.patient_id left join godowns g on g.id=d.godown_id
    left join godowns g2 on g2.id=d.to_godown_id left join users u on u.id=d.user_id left join users m on m.id=d.modified_by where d.id=?`).get(id);
  if (!doc) throw bad('Not found', 404);
  doc.lines = db.prepare(`select l.*, i.name item, i.code, i.pack, i.pcs from lines l join items i on i.id=l.item_id
    where doc_id=? order by l.id`).all(id);
  doc.ledger = db.prepare('select l.*, a.code, a.name account from ledger l join accounts a on a.id=l.account_id where doc_id=? order by l.id').all(id);
  return doc;
};

// ---------- backup ----------
function backup(u) {
  if (DB_FILE === ':memory:' && !process.env.BACKUP_DIR) throw bad('No database file to back up');
  fs.mkdirSync(BACKUP_DIR, { recursive: true });
  const stamp = new Date(Date.now() - new Date().getTimezoneOffset() * 6e4).toISOString().slice(0, 19).replace(/[-:T]/g, '');
  const file = path.join(BACKUP_DIR, `rasad-${stamp}.db`);
  db.prepare('vacuum into ?').run(file);
  const prune = dir => { for (const f of fs.readdirSync(dir).filter(f => /^rasad-\d+\.db$/.test(f)).sort().reverse().slice(30)) fs.unlinkSync(path.join(dir, f)); };
  prune(BACKUP_DIR); // keep the newest 30
  audit(u, u ? 'backup' : 'auto backup', path.basename(file));
  // Second copy on another disk / USB / network share, so a dead PC disk does not take the backups with it.
  if (COPY_DIR) {
    try {
      fs.mkdirSync(COPY_DIR, { recursive: true });
      fs.copyFileSync(file, path.join(COPY_DIR, path.basename(file)));
      prune(COPY_DIR);
      copyState = { at: new Date().toISOString(), error: null };
    } catch (e) {
      copyState = { at: new Date().toISOString(), error: e.code || e.message };
      audit(u, 'backup copy failed', copyState.error);
    }
  }
  return { file: path.basename(file), copied: COPY_DIR ? !copyState.error : null };
}
const COPY_DIR = process.env.BACKUP_COPY_DIR || '';
let copyState = { at: null, error: null };
// Hourly check: takes a backup when the newest one is a day old. AUTO_BACKUP=0 turns it off.
function autoBackup() {
  if (process.env.AUTO_BACKUP === '0' || (DB_FILE === ':memory:' && !process.env.BACKUP_DIR)) return;
  const h = lastBackupHours();
  if (h === null || h >= 24) try { backup(null); } catch (e) { console.error('auto backup failed:', e.message); }
}
const lastBackupHours = () => {
  try {
    const t = fs.readdirSync(BACKUP_DIR).filter(f => /^rasad-\d+\.db$/.test(f)).map(f => fs.statSync(path.join(BACKUP_DIR, f)).mtimeMs);
    return t.length ? round((Date.now() - Math.max(...t)) / 3600e3, 1) : null;
  } catch { return null; }
};

// ---------- reports ----------
const stockValueBefore = (d, inclusive) => db.prepare(`select coalesce(round(sum(s.qty*s.cost),2),0) v
  from stock s join docs d on d.id=s.doc_id where d.date ${inclusive ? '<=' : '<'} ?`).get(d).v;
const PACKS = 'round(sum(s.qty)/i.pcs, 2)';
const FIN = new Set(['ledger', 'cashbook', 'parties', 'trial', 'pnl', 'balance', 'profit', 'aging', 'price_changes', 'margin', 'shifts', 'branches']);
const ADMIN_REPORTS = new Set(['activity', 'sessions']);
const REPORTS = {
  stock: q => table(`select i.code, i.name, i.company, i.location, g.name godown, cast(sum(s.qty)/i.pcs as int) packs,
    round(sum(s.qty) - cast(sum(s.qty)/i.pcs as int)*i.pcs, 2) loose_pcs, round(i.cost_price,2) avg_cost,
    round(sum(s.qty)*i.cost_price/i.pcs,2) value from stock s join items i on i.id=s.item_id join godowns g on g.id=s.godown_id
    where (?=0 or s.godown_id=?) and (?='' or i.company like ?) group by s.item_id, s.godown_id having abs(sum(s.qty))>0.0001 order by i.name`,
  [+q.godown_id || 0, +q.godown_id || 0, q.company || '', `%${q.company || ''}%`]),
  stock_ledger: q => {
    const item = db.prepare('select * from items where id=?').get(+q.item_id);
    if (!item) throw bad('Pick an item');
    const [f, t] = range(q);
    const g = +q.godown_id || 0;
    const open = db.prepare(`select coalesce(sum(s.qty),0) q from stock s join docs d on d.id=s.doc_id
      where s.item_id=? and (?=0 or s.godown_id=?) and d.date<?`).get(item.id, g, g, f).q;
    const rows = db.prepare(`select d.id, d.date, d.type, d.no, a.name party, gd.name godown, s.batch, s.expiry,
      case when s.qty>0 then s.qty else 0 end qty_in, case when s.qty<0 then -s.qty else 0 end qty_out
      from stock s join docs d on d.id=s.doc_id left join accounts a on a.id=d.party_id join godowns gd on gd.id=s.godown_id
      where s.item_id=? and (?=0 or s.godown_id=?) and d.date between ? and ? order by d.date, s.id`).all(item.id, g, g, f, t);
    let bal = open;
    for (const r of rows) r.balance = bal = round(bal + r.qty_in - r.qty_out, 4);
    rows.unshift({ date: f, type: '', no: '', party: 'Opening', godown: '', batch: '', expiry: '', qty_in: 0, qty_out: 0, balance: round(open, 4) });
    return { columns: ['date', 'type', 'no', 'party', 'godown', 'batch', 'expiry', 'qty_in', 'qty_out', 'balance'], rows,
      title: `${item.name} – quantities in ${item.pcs > 1 ? `pieces (${item.pcs} per pack)` : 'packs'}` };
  },
  expiry: q => table(`select i.name, g.name godown, s.batch, s.expiry, cast(julianday(s.expiry)-julianday('now','localtime') as int) days_left,
    ${PACKS} packs, round(sum(s.qty),2) pieces from stock s
    join items i on i.id=s.item_id join godowns g on g.id=s.godown_id where s.expiry is not null and s.expiry <= date('now', 'localtime', ?)
    group by s.item_id, s.godown_id, s.batch, s.expiry having sum(s.qty)>0.0001 order by s.expiry`, [`+${Math.max(0, +q.days || 90)} days`]),
  reorder: () => table(`select * from (select i.code, i.name, i.company, round(coalesce((select sum(qty) from stock where item_id=i.id),0)/i.pcs,2) packs,
    i.reorder_level, i.optimum_level from items i where i.reorder_level>0 and i.active=1) where packs<=reorder_level order by name`),
  zero: () => table(`select i.code, i.name, i.company, i.location from items i where i.active=1
    and coalesce((select sum(qty) from stock where item_id=i.id),0) <= 0.0001 order by i.name`),
  movement: q => table(`select i.code, i.name, i.company, round(coalesce((select sum(-s.qty) from stock s join docs d on d.id=s.doc_id
    where s.item_id=i.id and d.type='SALE' and d.date >= date('now','localtime', ?)),0)/i.pcs,2) sold_packs,
    round(coalesce((select sum(qty) from stock where item_id=i.id),0)/i.pcs,2) stock_packs from items i where i.active=1
    order by sold_packs desc, i.name`, [`-${Math.max(1, +q.days || 30)} days`]),
  autopo: q => {
    const days = Math.max(1, +q.days || 30), proj = Math.max(1, +q.proj_days || 15);
    const rows = db.prepare(`select i.id item_id, i.code, i.name, i.company, i.pcs, i.cost_price, i.reorder_level, i.optimum_level,
      coalesce((select sum(-s.qty) from stock s join docs d on d.id=s.doc_id where s.item_id=i.id and d.type='SALE'
        and d.date >= date('now','localtime', ?)),0) sold, coalesce((select sum(qty) from stock where item_id=i.id),0) stock
      from items i where i.active=1 and (?='' or i.company like ?) order by i.company, i.name`).all(`-${days} days`, q.company || '', `%${q.company || ''}%`);
    const out = [];
    for (const r of rows) {
      const projected = r.sold / days * proj;
      const target = Math.max(projected, r.optimum_level * r.pcs, r.reorder_level * r.pcs);
      const need = target - r.stock;
      if (need > 0.0001 && (r.stock <= r.reorder_level * r.pcs || projected > r.stock || r.stock < r.optimum_level * r.pcs)) {
        out.push({ item_id: r.item_id, code: r.code, name: r.name, company: r.company, sold_packs: round(r.sold / r.pcs),
          stock_packs: round(r.stock / r.pcs), projected_packs: round(projected / r.pcs), order_packs: Math.ceil(need / r.pcs), rate: round(r.cost_price) });
      }
    }
    return { columns: ['code', 'name', 'company', 'sold_packs', 'stock_packs', 'projected_packs', 'order_packs', 'rate'], rows: out,
      title: `Sold in the last ${days} days, projected for ${proj} days` };
  },
  narcotics: q => table(`select d.id, d.date, i.name item, d.type, d.no, a.name party, s.batch,
    case when s.qty>0 then round(s.qty,2) else 0 end qty_in, case when s.qty<0 then round(-s.qty,2) else 0 end qty_out, d.note
    from stock s join docs d on d.id=s.doc_id join items i on i.id=s.item_id left join accounts a on a.id=d.party_id
    where i.narcotic=1 and d.date between ? and ? order by d.date, s.id`, range(q)),
  refused: q => table(`select d.id, d.date, a.name party, i.name item, l.qty, l.unit, d.note from lines l join docs d on d.id=l.doc_id
    join items i on i.id=l.item_id left join accounts a on a.id=d.party_id where d.type='REF' and d.status='ok' and d.date between ? and ?
    order by d.date desc`, range(q)),
  sales: q => table(`select date, sum(type='SALE') bills, round(sum(case when type='SALE' then total else 0 end),2) sales,
    round(sum(case when type='SRET' then total else 0 end),2) returns,
    round(sum(case when type='SALE' then total when type='SRET' then -total else 0 end),2) net
    from docs where type in ('SALE','SRET') and status='ok' and date between ? and ? group by date order by date`, range(q)),
  sales_people: q => table(`select u.username user, coalesce(d.salesman,'') salesman, sum(d.type='SALE') bills,
    round(sum(case when d.type='SALE' then d.total else 0 end),2) sales, round(sum(case when d.type='SRET' then d.total else 0 end),2) returns,
    round(sum(case when d.type='SALE' then d.total else -d.total end),2) net from docs d left join users u on u.id=d.user_id
    where d.type in ('SALE','SRET') and d.status='ok' and d.date between ? and ? group by d.user_id, d.salesman order by net desc`, range(q)),
  profit: q => table(`select i.name, round(sum(case d.type when 'SALE' then l.base_qty else -l.base_qty end)/i.pcs,2) packs,
    round(sum(case d.type when 'SALE' then l.amount else -l.amount end),2) sales,
    round(sum(case d.type when 'SALE' then l.base_qty*l.cost else -l.base_qty*l.cost end),2) cost,
    round(sum(case d.type when 'SALE' then l.amount-l.base_qty*l.cost else -(l.amount-l.base_qty*l.cost) end),2) profit
    from lines l join docs d on d.id=l.doc_id join items i on i.id=l.item_id where d.type in ('SALE','SRET') and d.status='ok'
    and d.date between ? and ? group by i.id order by profit desc`, range(q)),
  prices: q => table(`select d.id, d.date, a.name supplier, i.name item, l.qty, l.unit, l.bonus, l.rate, l.disc_pct, d.type, d.no
    from lines l join docs d on d.id=l.doc_id join items i on i.id=l.item_id left join accounts a on a.id=d.party_id
    where d.type in ('PUR','PO') and d.status='ok' and (?=0 or l.item_id=?) order by i.name, d.date desc limit 1000`, [+q.item_id || 0, +q.item_id || 0]),
  daybook: q => table(`select d.id, d.date, d.type, d.no, a.name party, d.total, d.status, u.username user, d.created_at,
    m.username modified_by, d.modified_at from docs d left join accounts a on a.id=d.party_id left join users u on u.id=d.user_id
    left join users m on m.id=d.modified_by where d.date between ? and ? order by d.id`, range(q)),
  ledger: q => {
    const [f, t] = range(q);
    const a = db.prepare('select * from accounts where id=?').get(+q.account_id);
    if (!a) throw bad('Pick an account');
    const open = db.prepare('select round(coalesce(sum(debit-credit),0),2) b from ledger where account_id=? and date<?').get(a.id, f).b;
    const rows = db.prepare(`select d.id, l.date, d.type, d.no, l.narration, l.debit, l.credit from ledger l join docs d on d.id=l.doc_id
      where l.account_id=? and l.date between ? and ? order by l.date, l.id`).all(a.id, f, t);
    let bal = open, dr = 0, cr = 0;
    for (const r of rows) { r.balance = bal = round(bal + r.debit - r.credit); dr += r.debit; cr += r.credit; }
    rows.unshift({ date: f, type: '', no: '', narration: 'Opening balance', debit: 0, credit: 0, balance: open });
    rows.push({ date: '', type: '', no: '', narration: 'TOTAL / CLOSING', debit: round(dr), credit: round(cr), balance: bal });
    return { columns: ['date', 'type', 'no', 'narration', 'debit', 'credit', 'balance'], rows, title: `${a.code} ${a.name}` };
  },
  cashbook: q => {
    const r = REPORTS.ledger({ from: isDate(q.from) ? q.from : today(), to: isDate(q.to) ? q.to : today(), account_id: accId(SYS.CASH) });
    r.columns = ['date', 'type', 'no', 'narration', 'debit', 'credit', 'balance'];
    r.title = 'Cash book (debit = cash in, credit = cash out)';
    return r;
  },
  parties: q => table(`select a.code, a.name, a.area, a.phone, a.credit_limit, a.credit_days, round(coalesce(sum(l.debit-l.credit),0),2) balance
    from accounts a left join ledger l on l.account_id=a.id where a.party=? group by a.id order by a.name`,
  [q.party === 'supplier' ? 'supplier' : 'customer']),
  trial: q => {
    const [, t] = range(q);
    const r = table(`select a.code, a.name, a.type, round(sum(l.debit),2) debit, round(sum(l.credit),2) credit,
      round(sum(l.debit-l.credit),2) balance from ledger l join accounts a on a.id=l.account_id where l.date<=?
      group by a.id having sum(l.debit)<>0 or sum(l.credit)<>0 order by a.code`, [t]);
    const s = k => round(r.rows.reduce((x, y) => x + y[k], 0));
    r.rows.push({ code: '', name: 'TOTAL', type: '', debit: s('debit'), credit: s('credit'), balance: s('balance') });
    return r;
  },
  pnl: q => {
    const [f, t] = range(q);
    const rows = db.prepare(`select a.name, a.type, round(sum(l.credit-l.debit),2) amount from ledger l join accounts a on a.id=l.account_id
      where a.type in ('income','expense') and l.date between ? and ? group by a.id order by a.type desc, a.code`).all(f, t);
    rows.push({ name: 'Opening stock', type: 'stock', amount: -stockValueBefore(f, false) });
    rows.push({ name: 'Closing stock', type: 'stock', amount: stockValueBefore(t, true) });
    rows.push({ name: 'NET PROFIT', type: '', amount: round(rows.reduce((s, r) => s + r.amount, 0)) });
    return { columns: ['name', 'type', 'amount'], rows };
  },
  balance: q => {
    const [, t] = range(q);
    const accs = db.prepare(`select a.type, a.name, round(sum(l.debit-l.credit),2) bal from ledger l join accounts a on a.id=l.account_id
      where l.date<=? group by a.id having abs(sum(l.debit-l.credit))>0.004 order by a.code`).all(t);
    const stock = stockValueBefore(t, true);
    const profit = round(stock - accs.filter(a => ['income', 'expense'].includes(a.type)).reduce((s, a) => s + a.bal, 0));
    const rows = [];
    let ta = 0, tl = 0;
    for (const a of accs.filter(a => a.type === 'asset')) { rows.push({ section: 'Assets', name: a.name, amount: a.bal }); ta += a.bal; }
    rows.push({ section: 'Assets', name: 'Stock in hand (at cost)', amount: stock }); ta += stock;
    rows.push({ section: 'Assets', name: 'TOTAL ASSETS', amount: round(ta) });
    for (const a of accs.filter(a => ['liability', 'equity'].includes(a.type))) { rows.push({ section: a.type === 'equity' ? 'Equity' : 'Liabilities', name: a.name, amount: -a.bal }); tl -= a.bal; }
    rows.push({ section: 'Equity', name: 'Profit to date', amount: profit }); tl += profit;
    rows.push({ section: '', name: 'TOTAL LIABILITIES + EQUITY', amount: round(tl) });
    return { columns: ['section', 'name', 'amount'], rows };
  },
  // Receivables aging: each customer's balance is matched to their newest debits first (FIFO payments).
  aging: () => {
    const now = Date.parse(today());
    const deb = db.prepare('select date, debit from ledger where account_id=? and debit>0 order by date desc, id desc');
    const accs = db.prepare(`select a.id, a.code, a.name, a.area, a.phone, a.credit_days, round(sum(l.debit-l.credit),2) balance
      from accounts a join ledger l on l.account_id=a.id where a.party='customer' group by a.id having sum(l.debit-l.credit)>0.004 order by balance desc`).all();
    const K = ['d0_30', 'd31_60', 'd61_90', 'd90_plus'];
    const tot = Object.fromEntries(['balance', ...K].map(k => [k, 0]));
    const rows = accs.map(a => {
      const r = { code: a.code, name: a.name, area: a.area, phone: a.phone, balance: a.balance, d0_30: 0, d31_60: 0, d61_90: 0, d90_plus: 0, oldest_days: 0, status: '' };
      let left = a.balance;
      for (const d of deb.all(a.id)) {
        if (left <= 0.004) break;
        const x = Math.min(left, d.debit), age = Math.round((now - Date.parse(d.date)) / 864e5);
        left -= x; r.oldest_days = age;
        r[age <= 30 ? 'd0_30' : age <= 60 ? 'd31_60' : age <= 90 ? 'd61_90' : 'd90_plus'] += x;
      }
      r.d90_plus += Math.max(0, left);
      for (const k of K) r[k] = round(r[k]);
      if (a.credit_days > 0 && r.oldest_days > a.credit_days) r.status = 'OVERDUE';
      for (const k in tot) tot[k] += r[k];
      return r;
    });
    rows.push({ code: '', name: 'TOTAL', area: '', phone: '', ...Object.fromEntries(Object.entries(tot).map(([k, v]) => [k, round(v)])), oldest_days: '', status: '' });
    return { columns: ['code', 'name', 'area', 'phone', 'balance', 'd0_30', 'd31_60', 'd61_90', 'd90_plus', 'oldest_days', 'status'], rows,
      title: 'Customer balances by age (days since the bill)' };
  },
  // Batch recall: who got an item (or one batch of it), from the stock rows that FEFO actually took.
  recall: q => {
    const item = db.prepare('select * from items where id=?').get(+q.item_id);
    if (!item) throw bad('Pick an item');
    const batch = String(q.batch || '').trim();
    const r = table(`select d.id, d.date, d.type, d.no, coalesce(a.name,'') customer, coalesce(p.name,'') patient,
      coalesce(nullif(p.phone,''), a.phone, '') phone, s.batch, s.expiry, round(-s.qty,2) pieces
      from stock s join docs d on d.id=s.doc_id left join accounts a on a.id=d.party_id left join patients p on p.id=d.patient_id
      where s.item_id=? and (?='' or s.batch=?) and d.type in ('SALE','SRET','TRF','PRET') and d.status='ok' and (d.type<>'TRF' or s.qty<0)
      order by d.date desc, d.id desc`, [item.id, batch, batch]);
    const left = db.prepare(`select round(coalesce(sum(qty),0),2) q from stock where item_id=? and (?='' or batch=?)`).get(item.id, batch, batch).q;
    r.title = `${item.name}${batch ? ' batch ' + batch : ' (all batches)'}: ${left} pieces still in stock. Pieces: + = given out, - = came back.`;
    return r;
  },
  doctors: q => table(`select coalesce(nullif(trim(d.doctor),''),'(no doctor)') doctor, count(*) bills, count(distinct d.patient_id) patients,
    round(sum(d.total),2) sales from docs d where d.type='SALE' and d.status='ok' and d.date between ? and ? group by 1 order by sales desc`, range(q)),
  // Refills due: the newest sale per patient with "refill in N days", due within the window and not followed by a later sale.
  refills: q => table(`select d.id, p.name patient, p.phone, d.date last_bill, d.no, d.doctor,
    date(d.date, '+' || d.refill_days || ' days') due, cast(julianday(d.date, '+' || d.refill_days || ' days') - julianday('now','localtime') as int) days_left,
    (select group_concat(i.name, ', ') from lines l join items i on i.id=l.item_id where l.doc_id=d.id) items
    from docs d join patients p on p.id=d.patient_id where d.type='SALE' and d.status='ok' and d.refill_days>0 and p.active=1
    and not exists (select 1 from docs x where x.patient_id=d.patient_id and x.type='SALE' and x.status='ok' and (x.date>d.date or (x.date=d.date and x.id>d.id)))
    and date(d.date, '+' || d.refill_days || ' days') <= date('now','localtime', ?) order by due`, [`+${Math.max(0, +q.days || 7)} days`]),
  price_changes: q => table(`select * from (select d.id, d.date, d.no, a.name supplier, i.name item, round(i.sale_price,2) sale_price,
    lag(round(case l.unit when 'pc' then l.rate*i.pcs else l.rate end,2)) over (partition by l.item_id order by d.date, d.id, l.id) old_rate,
    round(case l.unit when 'pc' then l.rate*i.pcs else l.rate end,2) rate
    from lines l join docs d on d.id=l.doc_id join items i on i.id=l.item_id left join accounts a on a.id=d.party_id where d.type='PUR' and d.status='ok')
    where old_rate > 0 and abs(rate-old_rate) > 0.004 and date between ? and ? order by date desc, id desc`, range(q)),
  margin: q => {
    const min = q.min === undefined || q.min === '' ? setting('min_margin') : +q.min;
    return table(`select code, name, company, round(cost_price,2) avg_cost, round(sale_price,2) sale_price,
      round((sale_price-cost_price)/sale_price*100,1) margin_pct from items where active=1 and sale_price>0 and cost_price>0
      and (sale_price-cost_price)/sale_price*100 < ? order by margin_pct`, [min]);
  },
  shifts: q => table(`select s.id shift, u.username user, s.opened_at, coalesce(s.closed_at,'OPEN') closed_at, s.opening_cash, s.expected,
    s.counted, s.diff from shifts s join users u on u.id=s.user_id where substr(s.opened_at,1,10) between ? and ? order by s.id desc`, range(q)),
  // One row per godown / branch. ponytail: branches on other PCs need sync, not built; this covers godowns in one database.
  branches: () => {
    const t = today();
    return table(`select g.name branch,
      (select round(coalesce(sum(case d.type when 'SALE' then d.total else -d.total end),0),2) from docs d where d.godown_id=g.id and d.type in ('SALE','SRET') and d.status='ok' and d.date=?) today,
      (select round(coalesce(sum(case d.type when 'SALE' then d.total else -d.total end),0),2) from docs d where d.godown_id=g.id and d.type in ('SALE','SRET') and d.status='ok' and d.date>=date(?, '-29 days')) sales_30d,
      (select count(*) from docs d where d.godown_id=g.id and d.type='SALE' and d.status='ok' and d.date>=date(?, '-29 days')) bills_30d,
      (select round(coalesce(sum(qty*cost),0),2) from stock where godown_id=g.id) value,
      (select count(*) from (select 1 from stock s where s.godown_id=g.id and s.expiry is not null and s.expiry<=date(?, '+90 days') group by s.item_id, s.batch, s.expiry having sum(s.qty)>0.0001)) expiring_batches
      from godowns g order by g.id`, [t, t, t, t]);
  },
  activity: q => table(`select a.at, coalesce(u.username,'') user, a.action, a.detail from audit a left join users u on u.id=a.user_id
    where date(a.at) between ? and ? order by a.id desc limit 2000`, range(q)),
  sessions: () => ({ columns: ['user', 'role', 'logged_in', 'expires'], rows: [...sessions.values()].filter(s => s.exp > Date.now()).map(s => {
    const u = db.prepare('select username, role from users where id=?').get(s.userId) || {};
    return { user: u.username, role: u.role, logged_in: new Date(s.started).toLocaleString(), expires: new Date(s.exp).toLocaleString() };
  }) }),
};

// ---------- portal2 additions: dashboard analytics, search, substitutes, item 360 ----------
const docTypesFor = u => {
  const all = [...Object.keys(DOC), ...VOUCHERS];
  return can(u, 'reports') ? all : all.filter(t => can(u, t));
};
const stockOf = id => db.prepare('select coalesce(sum(qty),0) q from stock where item_id=?').get(id).q;
// Same generic (salt), in stock: offered when the asked item is short.
const subsOf = id => db.prepare(`select i.id, i.code, i.name, i.company, i.pcs, i.sale_price, round(sum(s.qty),2) stock
  from items i join items x on x.id=? and lower(trim(x.generic))=lower(trim(i.generic)) and i.id<>x.id join stock s on s.item_id=i.id
  where i.active=1 and coalesce(trim(x.generic),'')<>'' group by i.id having sum(s.qty)>0.0001 order by stock desc limit 5`).all(id);
function dashData(u) {
  const fin = can(u, 'fin_reports');
  const net = "round(coalesce(sum(case d.type when 'SALE' then d.total else -d.total end),0),2)";
  const salesOn = db.prepare(`select ${net} v, coalesce(sum(d.type='SALE'),0) n from docs d where d.type in ('SALE','SRET') and d.status='ok' and d.date=?`);
  const t = today();
  const yest = new Date(Date.parse(t) - 864e5).toISOString().slice(0, 10);
  const trend = db.prepare(`with recursive days(x) as (select date(?, '-29 days') union all select date(x, '+1 day') from days where x < ?)
    select x date, (select ${net} from docs d where d.type in ('SALE','SRET') and d.status='ok' and d.date=x) net,
    (select count(*) from docs d where d.type='SALE' and d.status='ok' and d.date=x) bills from days`).all(t, t);
  const top = db.prepare(`select i.id, i.name, round(sum(case d.type when 'SALE' then l.amount else -l.amount end),2) amount,
    round(sum(case d.type when 'SALE' then l.base_qty else -l.base_qty end)/i.pcs,1) packs from lines l join docs d on d.id=l.doc_id
    join items i on i.id=l.item_id where d.type in ('SALE','SRET') and d.status='ok' and d.date >= date(?, '-29 days')
    group by i.id order by amount desc limit 6`).all(t);
  const buckets = { expired: [0, 0], d30: [0, 0], d60: [0, 0], d90: [0, 0] };
  for (const b of db.prepare(`select expiry, sum(qty*cost) v from stock where expiry is not null group by item_id, godown_id, batch, expiry having sum(qty)>0.0001`).all()) {
    const days = (Date.parse(b.expiry) - Date.parse(t)) / 864e5;
    const k = days < 0 ? 'expired' : days <= 30 ? 'd30' : days <= 60 ? 'd60' : days <= 90 ? 'd90' : null;
    if (k) { buckets[k][0]++; buckets[k][1] += b.v; }
  }
  const expiry = Object.fromEntries(Object.entries(buckets).map(([k, [n, v]]) => [k, fin ? { n, value: round(v) } : { n }]));
  const types = docTypesFor(u);
  const recent = db.prepare(`select d.id, d.date, d.type, d.no, a.name party, d.total, d.status from docs d left join accounts a on a.id=d.party_id
    where d.type in (${types.map(() => '?').join(',')}) order by d.id desc limit 8`).all(...types);
  const split = db.prepare(`select round(coalesce(sum(case when a.code=? then d.total else 0 end),0),2) cash,
    round(coalesce(sum(case when a.code=? then 0 else d.total end),0),2) credit from docs d left join accounts a on a.id=d.party_id
    where d.type='SALE' and d.status='ok' and d.date=?`).get(SYS.CASH, SYS.CASH, t);
  const out = { sales_today: salesOn.get(t), sales_yesterday: salesOn.get(yest), trend, top, expiry, recent, split,
    reorder_items: REPORTS.reorder().rows.slice(0, 6) };
  if (fin) {
    const month = db.prepare(`select ${net} sales, round(coalesce(sum(case d.type when 'SALE' then 1 else -1 end *
      (select coalesce(sum(l.amount - l.base_qty*l.cost),0) from lines l where l.doc_id=d.id)),0) - coalesce(sum(case d.type when 'SALE' then d.discount else -d.discount end),0),2) profit
      from docs d where d.type in ('SALE','SRET') and d.status='ok' and d.date >= date(?, 'start of month')`).get(t);
    const aging = REPORTS.aging().rows.slice(0, -1);
    Object.assign(out, { month, stock_value: stockValueBefore('9999-12-31', true), overdue: aging.filter(r => r.status).length,
      overdue_list: aging.filter(r => r.status).slice(0, 5).map(r => ({ name: r.name, balance: r.balance, days: r.oldest_days })) });
  }
  return out;
}
function item360(u, id) {
  const it = db.prepare('select * from items where id=?').get(id);
  if (!it) throw bad('Item not found', 404);
  const seeCost = can(u, 'fin_reports') || can(u, 'PUR');
  if (!seeCost) delete it.cost_price;
  return {
    item: it,
    stock: round(stockOf(id), 4),
    batches: db.prepare(`select g.name godown, s.batch, s.expiry, round(sum(s.qty),2) pieces from stock s join godowns g on g.id=s.godown_id
      where s.item_id=? group by s.godown_id, s.batch, s.expiry having sum(s.qty)>0.0001 order by s.expiry is null, s.expiry`).all(id),
    months: db.prepare(`select substr(d.date,1,7) month, round(sum(case d.type when 'SALE' then l.base_qty else -l.base_qty end)/?,2) packs,
      round(sum(case d.type when 'SALE' then l.amount else -l.amount end),2) amount from lines l join docs d on d.id=l.doc_id
      where l.item_id=? and d.type in ('SALE','SRET') and d.status='ok' and d.date >= date(?, 'start of month', '-5 months')
      group by month order by month`).all(it.pcs, id, today()),
    purchases: seeCost ? db.prepare(`select d.id, d.date, d.no, a.name supplier, l.qty, l.unit, l.bonus, l.rate from lines l join docs d on d.id=l.doc_id
      left join accounts a on a.id=d.party_id where l.item_id=? and d.type='PUR' and d.status='ok' order by d.date desc, d.id desc limit 5`).all(id) : [],
    subs: subsOf(id),
  };
}

// ---------- shift closing (Z-report) ----------
const nowLocal = () => db.prepare("select datetime('now','localtime') t").get().t;
const openShift = uid => db.prepare('select * from shifts where user_id=? and closed_at is null').get(uid);
const maxDoc = () => db.prepare('select coalesce(max(id),0) n from docs').get().n;
// Everything the user saved during the shift (documents made after it opened); cash in / out is read from the Cash in Hand ledger of those documents.
function zReport(s) {
  const until = s.closed_at || nowLocal(), last = s.end_doc ?? maxDoc();
  const docs = db.prepare(`select type, count(*) n, round(sum(total),2) total from docs where user_id=? and status='ok'
    and id>? and id<=? group by type order by type`).all(s.user_id, s.start_doc, last);
  const cash = db.prepare(`select round(coalesce(sum(l.debit),0),2) cash_in, round(coalesce(sum(l.credit),0),2) cash_out from ledger l
    join docs d on d.id=l.doc_id where l.account_id=? and d.user_id=? and d.status='ok' and d.id>? and d.id<=?`).get(accId(SYS.CASH), s.user_id, s.start_doc, last);
  const user = db.prepare('select username from users where id=?').get(s.user_id)?.username;
  return { ...s, user, until, docs, ...cash, expected: round(s.opening_cash + cash.cash_in - cash.cash_out), denoms: s.denoms ? JSON.parse(s.denoms) : null };
}
const NOTES = [5000, 1000, 500, 100, 50, 20, 10, 5, 2, 1];
function closeShift(u, b) {
  const s = openShift(u.id);
  if (!s) throw bad('No open shift');
  const denoms = {};
  let counted = 0;
  for (const n of NOTES) {
    const c = +(b.denoms?.[n] || 0);
    if (!Number.isInteger(c) || c < 0) throw bad(`Count of ${n} notes / coins must be a whole number`);
    if (c) { denoms[n] = c; counted += n * c; }
  }
  const z = zReport({ ...s, closed_at: nowLocal(), end_doc: maxDoc() });
  db.prepare('update shifts set closed_at=?, end_doc=?, expected=?, counted=?, diff=?, denoms=?, note=? where id=?')
    .run(z.closed_at, z.end_doc, z.expected, counted, round(counted - z.expected), JSON.stringify(denoms), String(b.note || '').slice(0, 300) || null, s.id);
  audit(u, 'close shift', `#${s.id} expected ${z.expected} counted ${counted}`);
  return zReport(db.prepare('select * from shifts where id=?').get(s.id));
}

// ---------- expiry claims ----------
// Expired / near-expiry batches that are not already in an open claim, with the supplier who sold that batch.
const claimCandidates = days => db.prepare(`select s.item_id, i.name item, i.pcs, s.batch, s.expiry, round(sum(s.qty),2) pieces,
  round(sum(s.qty*s.cost),2) value, cast(julianday(s.expiry)-julianday('now','localtime') as int) days_left,
  (select d.party_id from stock x join docs d on d.id=x.doc_id where x.item_id=s.item_id and coalesce(x.batch,'')=coalesce(s.batch,'')
    and d.type='PUR' and d.status='ok' order by d.id desc limit 1) supplier_id
  from stock s join items i on i.id=s.item_id where s.expiry is not null and s.expiry <= date('now','localtime', ?)
  and not exists (select 1 from claims c where c.item_id=s.item_id and coalesce(c.batch,'')=coalesce(s.batch,'') and c.status in ('pending','sent'))
  group by s.item_id, s.batch, s.expiry having sum(s.qty)>0.0001 order by s.expiry`).all(`+${Math.max(0, days)} days`)
  .map(r => ({ ...r, supplier: r.supplier_id ? db.prepare('select name from accounts where id=?').get(r.supplier_id)?.name : null }));
function saveClaim(u, b) {
  if (!can(u, 'PRET')) throw bad('Not allowed', 403);
  if (b.id) { // status change
    const c = db.prepare('select * from claims where id=?').get(+b.id);
    if (!c) throw bad('Not found', 404);
    if (!['pending', 'sent', 'settled', 'rejected'].includes(b.status)) throw bad('Unknown status');
    const amt = b.settled_amount === undefined || b.settled_amount === '' ? c.settled_amount : +b.settled_amount;
    if (!Number.isFinite(amt) || amt < 0) throw bad('Settled amount must be 0 or more');
    db.prepare('update claims set status=?, ref=?, settled_amount=?, note=? where id=?')
      .run(b.status, b.ref ?? c.ref, amt, b.note ?? c.note, c.id);
    audit(u, 'claim ' + b.status, `#${c.id}`);
    return { id: c.id };
  }
  const item = db.prepare('select * from items where id=?').get(+b.item_id);
  if (!item) throw bad('Unknown item');
  const pieces = +b.pieces;
  if (!(pieces > 0)) throw bad('Quantity must be more than 0');
  const sup = +b.supplier_id || null;
  if (sup && db.prepare('select party from accounts where id=?').get(sup)?.party !== 'supplier') throw bad('Pick a supplier');
  const cost = db.prepare(`select sum(qty*cost)/sum(qty) c from stock where item_id=? and coalesce(batch,'')=coalesce(?,'') having sum(qty)>0`).get(item.id, b.batch || null)?.c ?? item.cost_price / item.pcs;
  const id = Number(db.prepare('insert into claims(date,supplier_id,item_id,batch,expiry,pieces,value,note,user_id) values(?,?,?,?,?,?,?,?,?)')
    .run(today(), sup, item.id, b.batch || null, isDate(b.expiry) ? b.expiry : null, pieces, round(pieces * cost), b.note || null, u.id).lastInsertRowid);
  audit(u, 'claim created', `#${id} ${item.name} ${b.batch || ''}`);
  return { id };
}

// ---------- import (Excel / CSV rows, already turned into objects by the browser) ----------
function importRows(u, kind, b) {
  const rows = Array.isArray(b.rows) ? b.rows : [];
  if (!rows.length) throw bad('No rows to import');
  if (rows.length > 20000) throw bad('Too many rows: 20000 at most per import');
  const errs = [];
  const str = v => String(v ?? '').trim();
  const findItem = r => (str(r.code) && db.prepare('select * from items where code=?').get(str(r.code)))
    || (str(r.barcode) && db.prepare('select * from items where barcode=?').get(str(r.barcode))) || null;
  if (kind === 'opening') {
    if (!can(u, 'ADJ')) throw bad('Not allowed', 403);
    const lines = [];
    rows.forEach((r, i) => {
      const it = findItem(r);
      const qty = +r.qty, cost = str(r.cost) === '' ? null : +r.cost;
      if (!it) errs.push(`Row ${i + 2}: no item with code / barcode "${str(r.code) || str(r.barcode)}"`);
      else if (!(qty > 0)) errs.push(`Row ${i + 2}: qty must be more than 0`);
      else if (cost !== null && !(cost >= 0)) errs.push(`Row ${i + 2}: cost must be a number`);
      else if (str(r.expiry) && !isDate(str(r.expiry))) errs.push(`Row ${i + 2}: expiry must be YYYY-MM-DD`);
      else lines.push({ item_id: it.id, qty, unit: 'pack', rate: cost ?? it.cost_price, batch: str(r.batch) || null, expiry: str(r.expiry) || null });
    });
    if (errs.length) throw bad(errs.slice(0, 15).join('\n'));
    const d = saveDoc(u, { type: 'ADJ', opening: true, godown_id: +b.godown_id || 1, note: 'Opening stock (imported)', lines });
    return { created: 0, updated: 0, lines: lines.length, doc: d };
  }
  if (!can(u, 'items')) throw bad('Not allowed', 403);
  if (!['items', 'prices'].includes(kind)) throw bad('Unknown import', 404);
  let created = 0, updated = 0;
  db.exec('begin immediate');
  try {
    rows.forEach((r, i) => {
      try {
        const old = findItem(r);
        const pick = kind === 'prices' ? ['sale_price', 'sale_price2', 'cost_price', 'tax_pct', 'max_disc'] : MASTERS.items;
        const src = Object.fromEntries(pick.filter(f => f in r && str(r[f]) !== '').map(f => [f, r[f]]));
        if (kind === 'prices' && !old) throw bad('no item with this code / barcode');
        if (kind === 'items' && !old && !str(r.name)) throw bad('name is required');
        const { fields, vals } = masterVals('items', src);
        if (!fields.length) throw bad('nothing to change');
        if (fields.includes('pcs')) {
          const pcs = vals[fields.indexOf('pcs')];
          if (!Number.isInteger(pcs) || pcs < 1) throw bad('pcs must be a whole number, 1 or more');
          if (old && pcs !== old.pcs && stockOf(old.id)) throw bad('pcs cannot change after the item has stock');
        }
        if (old) { db.prepare(`update items set ${fields.map(f => f + '=?').join(',')} where id=?`).run(...vals, old.id); updated++; }
        else { db.prepare(`insert into items(${fields.join(',')}) values(${fields.map(() => '?').join(',')})`).run(...vals); created++; }
      } catch (e) { errs.push(`Row ${i + 2}: ${e.message.replace(/^.*constraint failed: /, 'duplicate ')}`); }
    });
    if (errs.length) throw bad(errs.slice(0, 15).join('\n') + (errs.length > 15 ? `\n… and ${errs.length - 15} more` : ''));
    audit(u, 'import ' + kind, `${created} new, ${updated} changed`);
    db.exec('commit');
    return { created, updated };
  } catch (e) {
    db.exec('rollback');
    throw e;
  }
}

// ---------- patients ----------
function patientInfo(id) {
  const p = db.prepare('select * from patients where id=?').get(id);
  if (!p) throw bad('Patient not found', 404);
  p.points = pointsOf(id);
  p.point_value = setting('point_value');
  p.bills = db.prepare(`select d.id, d.date, d.no, d.doctor, d.total, d.refill_days, d.points_earned, d.points_used,
    (select group_concat(i.name || ' x' || printf('%g', l.qty), ', ') from lines l join items i on i.id=l.item_id where l.doc_id=d.id) items
    from docs d where d.patient_id=? and d.type='SALE' and d.status='ok' order by d.date desc, d.id desc limit 50`).all(id);
  return p;
}

// ---------- SMS outbox ----------
// Messages wait in the outbox. They are sent only when SMS_URL is set, e.g. https://gateway/send?to={to}&text={text}.
const SMS_URL = process.env.SMS_URL || '';
function queueMessage(u, b) {
  const to = String(b.to || '').replace(/[^\d+]/g, '');
  if (!/^\+?\d{10,15}$/.test(to)) throw bad('Phone number must have 10 to 15 digits');
  const body = String(b.body || '').trim();
  if (!body || body.length > 600) throw bad('Message must be 1 to 600 characters');
  const id = Number(db.prepare('insert into messages(user_id,to_phone,body,kind) values(?,?,?,?)').run(u.id, to, body, String(b.kind || '').slice(0, 20) || null).lastInsertRowid);
  return { id, gateway: !!SMS_URL };
}
let sending = false;
async function sendQueued() {
  if (!SMS_URL || sending) return;
  sending = true;
  try {
    for (const m of db.prepare("select * from messages where status='queued' order by id limit 20").all()) {
      try {
        const r = await fetch(SMS_URL.replace('{to}', encodeURIComponent(m.to_phone)).replace('{text}', encodeURIComponent(m.body)), { signal: AbortSignal.timeout(15000) });
        if (!r.ok) throw new Error('HTTP ' + r.status);
        db.prepare("update messages set status='sent', sent_at=datetime('now','localtime'), error=null where id=?").run(m.id);
      } catch (e) {
        db.prepare("update messages set status='failed', error=? where id=?").run(String(e.message).slice(0, 200), m.id);
      }
    }
  } finally { sending = false; }
}

// ---------- http ----------
const routes = [
  ['GET', /^\/api\/demo$/, () => DEMO ? { users: ['admin', 'manager1', 'cashier1'], password: DEMO_PASSWORD } : {}, true],
  ['POST', /^\/api\/login$/, (req, res, b) => {
    const name = String(b.username || '');
    const f = fails.get(name);
    if (f && f.until > Date.now()) throw bad('Too many wrong passwords. Wait 5 minutes.', 429);
    const u = db.prepare('select * from users where username=? and active=1').get(name);
    if (!u || !verify(String(b.password || ''), u.pass)) {
      const n = (f?.n || 0) + 1;
      fails.set(name, { n, until: n >= 5 ? Date.now() + 5 * 60e3 : 0 });
      audit(null, 'login failed', name.slice(0, 50));
      throw bad('Wrong username or password', 401);
    }
    fails.delete(name);
    const sid = crypto.randomBytes(24).toString('hex');
    sessions.set(sid, { userId: u.id, started: Date.now(), exp: Date.now() + 12 * 3600e3 });
    audit(u, 'login', '');
    res.setHeader('Set-Cookie', `sid=${sid}; HttpOnly; SameSite=Strict; Path=/`);
    return { ok: true };
  }, true],
  ['POST', /^\/api\/logout$/, (req, res) => {
    sessions.delete(req.sid);
    res.setHeader('Set-Cookie', 'sid=; Max-Age=0; Path=/');
    return { ok: true };
  }],
  ['GET', /^\/api\/me$/, req => ({ id: req.user.id, username: req.user.username, role: req.user.role, shop: SHOP, rights: [...req.user.rights], all_rights: ALL_RIGHTS })],
  ['GET', /^\/api\/dash$/, req => ({
    sales_today: db.prepare("select round(coalesce(sum(case type when 'SALE' then total else -total end),0),2) v, coalesce(sum(type='SALE'),0) n from docs where type in ('SALE','SRET') and status='ok' and date=?").get(today()),
    reorder: REPORTS.reorder().rows.length,
    expiring: REPORTS.expiry({ days: 90 }).rows.length,
    ...(can(req.user, 'fin_reports') ? {
      receivable: db.prepare("select round(coalesce(sum(debit-credit),0),2) v from ledger l join accounts a on a.id=l.account_id where a.party='customer'").get().v,
      payable: db.prepare("select round(coalesce(sum(credit-debit),0),2) v from ledger l join accounts a on a.id=l.account_id where a.party='supplier'").get().v,
      cash: balance(accId(SYS.CASH)),
    } : {}),
    backup_hours: lastBackupHours(),
    ...(can(req.user, 'backup') ? { backup_copy: { dir: !!COPY_DIR, ...copyState } } : {}),
    shift_open: !!openShift(req.user.id),
    ...dashData(req.user),
  })],
  ['GET', /^\/api\/item\/(\d+)$/, (req, res, b, q, m) => item360(req.user, +m[1])],
  // Global search (Ctrl+K): items, parties, documents by number or supplier invoice.
  ['GET', /^\/api\/search$/, (req, res, b, q) => {
    const s = String(q.q || '').trim().slice(0, 60);
    if (s.length < 2) return { items: [], parties: [], docs: [] };
    const like = `%${s}%`;
    const types = docTypesFor(req.user);
    return {
      items: db.prepare(`select id, code, name, generic, company, pcs, sale_price, round(coalesce((select sum(qty) from stock where item_id=items.id),0),2) stock
        from items where active=1 and (name like ? or code like ? or barcode=? or generic like ?) order by name limit 8`).all(like, like, s, like),
      parties: db.prepare(`select id, code, name, party, area, phone from accounts where party is not null and (name like ? or phone like ? or code like ? or area like ?)
        order by name limit 6`).all(like, like, like, like),
      docs: db.prepare(`select d.id, d.date, d.type, d.no, a.name party, d.total, d.status from docs d left join accounts a on a.id=d.party_id
        where d.type in (${types.map(() => '?').join(',')}) and (cast(d.no as text)=? or d.ref like ?) order by d.id desc limit 8`).all(...types, s, like),
    };
  }],
  ['GET', MASTER_RE, (req, res, b, q, m) => {
    if (['users', 'groups'].includes(m[1]) && !can(req.user, 'users')) throw bad('Not allowed', 403);
    const rows = listMaster(m[1], q);
    if (m[1] === 'items' && !can(req.user, 'fin_reports') && !can(req.user, 'PUR')) for (const r of rows) delete r.cost_price;
    return rows;
  }],
  ['POST', MASTER_RE, (req, res, b, q, m) => {
    if (DEMO && ['users', 'groups'].includes(m[1])) throw bad('Users and groups cannot be changed in the online demo', 403);
    return saveMaster(req.user, m[1], b);
  }],
  ['GET', /^\/api\/patient\/(\d+)$/, (req, res, b, q, m) => patientInfo(+m[1])],
  ['GET', /^\/api\/doctors$/, () => db.prepare("select distinct trim(doctor) name from docs where coalesce(trim(doctor),'')<>'' order by 1 limit 500").all().map(r => r.name)],
  ['GET', /^\/api\/settings$/, () => Object.fromEntries(Object.keys(SETTINGS).map(k => [k, setting(k)]))],
  ['POST', /^\/api\/settings$/, (req, res, b) => {
    if (!can(req.user, 'users')) throw bad('Not allowed', 403);
    for (const k of Object.keys(SETTINGS).filter(k => k in b)) {
      if (!(+b[k] >= 0) || +b[k] > 1e6) throw bad(`${k.replace(/_/g, ' ')} must be a number, 0 or more`);
      db.prepare('insert into settings(k,v) values(?,?) on conflict(k) do update set v=excluded.v').run(k, String(+b[k]));
    }
    audit(req.user, 'settings', JSON.stringify(b).slice(0, 200));
    return Object.fromEntries(Object.keys(SETTINGS).map(k => [k, setting(k)]));
  }],
  ['GET', /^\/api\/shift$/, req => { const s = openShift(req.user.id); return { open: s ? zReport(s) : null, notes: NOTES }; }],
  ['POST', /^\/api\/shift\/open$/, (req, res, b) => {
    if (!can(req.user, 'SALE')) throw bad('Not allowed', 403);
    if (openShift(req.user.id)) throw bad('A shift is already open');
    const cash = +b.opening_cash || 0;
    if (!(cash >= 0)) throw bad('Opening cash must be 0 or more');
    const id = Number(db.prepare('insert into shifts(user_id,opened_at,start_doc,opening_cash) values(?,?,?,?)').run(req.user.id, nowLocal(), maxDoc(), cash).lastInsertRowid);
    audit(req.user, 'open shift', `#${id} opening cash ${cash}`);
    return zReport(db.prepare('select * from shifts where id=?').get(id));
  }],
  ['POST', /^\/api\/shift\/close$/, (req, res, b) => closeShift(req.user, b)],
  ['GET', /^\/api\/shift\/(\d+)$/, (req, res, b, q, m) => {
    const s = db.prepare('select * from shifts where id=?').get(+m[1]);
    if (!s) throw bad('Not found', 404);
    if (s.user_id !== req.user.id && !can(req.user, 'fin_reports')) throw bad('Not allowed', 403);
    return zReport(s);
  }],
  ['GET', /^\/api\/claims$/, (req, res, b, q) => {
    if (!can(req.user, 'PRET')) throw bad('Not allowed', 403);
    return { candidates: claimCandidates(q.days === undefined ? 60 : +q.days || 0),
      claims: db.prepare(`select c.*, i.name item, i.pcs, a.name supplier from claims c join items i on i.id=c.item_id
        left join accounts a on a.id=c.supplier_id order by c.status in ('settled','rejected'), c.id desc limit 500`).all() };
  }],
  ['POST', /^\/api\/claims$/, (req, res, b) => saveClaim(req.user, b)],
  ['POST', /^\/api\/import\/(\w+)$/, (req, res, b, q, m) => importRows(req.user, m[1], b)],
  ['GET', /^\/api\/messages$/, req => {
    if (!can(req.user, 'users')) throw bad('Not allowed', 403);
    return { gateway: !!SMS_URL, rows: db.prepare(`select m.id, m.at, coalesce(u.username,'') user, m.to_phone, m.kind, m.status, m.error, m.sent_at, m.body
      from messages m left join users u on u.id=m.user_id order by m.id desc limit 500`).all() };
  }],
  ['POST', /^\/api\/messages$/, (req, res, b) => queueMessage(req.user, b)],
  // Bill-screen info: stock, cost, last rate to this party, party balance and credit limit.
  ['GET', /^\/api\/info$/, (req, res, b, q) => {
    const out = {};
    const item = +q.item_id && db.prepare('select pcs, cost_price from items where id=?').get(+q.item_id);
    if (item) {
      Object.assign(out, item);
      out.stock = round(db.prepare('select coalesce(sum(qty),0) q from stock where item_id=? and (?=0 or godown_id=?)').get(+q.item_id, +q.godown_id || 0, +q.godown_id || 0).q, 4);
      if (!can(req.user, 'fin_reports')) delete out.cost_price;
      out.subs = subsOf(+q.item_id);
      if (+q.party_id) out.last_rate = db.prepare(`select l.rate, l.unit from lines l join docs d on d.id=l.doc_id
        where l.item_id=? and d.party_id=? and d.status='ok' and d.type in ('SALE','PUR') order by d.id desc limit 1`).get(+q.item_id, +q.party_id);
    }
    if (+q.party_id) {
      out.balance = balance(+q.party_id);
      Object.assign(out, db.prepare('select credit_limit, price_level, party from accounts where id=?').get(+q.party_id));
    }
    return out;
  }],
  // Item history (Ctrl+H): last movements of an item; purchase rates only for users who may purchase.
  ['GET', /^\/api\/history$/, (req, res, b, q) => db.prepare(`select d.id, d.date, d.type, d.no, a.name party, l.qty, l.unit, l.bonus, l.rate, l.disc_pct, l.batch
    from lines l join docs d on d.id=l.doc_id left join accounts a on a.id=d.party_id where l.item_id=? and d.status='ok'
    and d.type in (${can(req.user, 'PUR') ? "'SALE','SRET','PUR','PRET','QUO'" : "'SALE','SRET','QUO'"}) and (?=0 or d.party_id=?)
    order by d.date desc, d.id desc limit 30`).all(+q.item_id, +q.party_id || 0, +q.party_id || 0)],
  ['GET', /^\/api\/docs$/, (req, res, b, q) => {
    // Users without report rights see only the document types they may make (e.g. a cashier: sales).
    const types = can(req.user, 'reports') ? [...Object.keys(DOC), ...VOUCHERS] : [...Object.keys(DOC), ...VOUCHERS].filter(t => can(req.user, t));
    if (q.type && !types.includes(q.type)) throw bad('Not allowed', 403);
    const list = q.type ? [q.type] : types;
    return db.prepare(`select d.id, d.date, d.type, d.no, a.name party, d.total, d.status, d.ref, u.username user
      from docs d left join accounts a on a.id=d.party_id left join users u on u.id=d.user_id
      where d.type in (${list.map(() => '?').join(',')}) and d.date between ? and ? order by d.id desc limit 1000`).all(...list, ...range(q));
  }],
  ['GET', /^\/api\/docs\/find$/, (req, res, b, q) => {
    const d = db.prepare('select id from docs where type=? and no=?').get(String(q.type), +q.no);
    if (!d) throw bad(`${q.type} #${q.no} not found`, 404);
    const doc = getDoc(d.id);
    if (!can(req.user, 'reports') && !can(req.user, doc.type)) throw bad('Not allowed', 403);
    return doc;
  }],
  ['GET', /^\/api\/docs\/(\d+)$/, (req, res, b, q, m) => {
    const d = getDoc(+m[1]);
    if (!can(req.user, 'reports') && !can(req.user, d.type)) throw bad('Not allowed', 403);
    return d;
  }],
  ['POST', /^\/api\/docs$/, (req, res, b) => saveDoc(req.user, b)],
  ['POST', /^\/api\/docs\/(\d+)\/cancel$/, (req, res, b, q, m) => cancelDoc(req.user, +m[1])],
  ['POST', /^\/api\/backup$/, req => {
    if (!can(req.user, 'backup')) throw bad('Not allowed', 403);
    return backup(req.user);
  }],
  ['GET', /^\/api\/r\/(\w+)$/, (req, res, b, q, m) => {
    const name = m[1];
    if (!Object.hasOwn(REPORTS, name)) throw bad('Unknown report', 404);
    const need = ADMIN_REPORTS.has(name) ? 'users' : FIN.has(name) ? 'fin_reports' : 'reports';
    if (!can(req.user, need)) throw bad('Not allowed', 403);
    return REPORTS[name](q);
  }],
];

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.ico': 'image/x-icon' };
function serveStatic(req, res, pathname) {
  const file = path.resolve(PUBLIC, '.' + (pathname === '/' ? '/index.html' : pathname));
  if (!file.startsWith(PUBLIC + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
    res.writeHead(404).end('Not found');
    return;
  }
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache',
    'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY' });
  fs.createReadStream(file).pipe(res);
}

async function handler(req, res) {
  const url = new URL(req.url, 'http://x');
  if (!url.pathname.startsWith('/api/')) return serveStatic(req, res, url.pathname);
  const send = (status, obj) => res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }).end(JSON.stringify(obj));
  try {
    const route = routes.find(([m, re]) => m === req.method && re.test(url.pathname));
    if (!route) throw bad('Not found', 404);
    const [, re, fn, isPublic] = route;
    const sid = /(?:^|;\s*)sid=([a-f0-9]+)/.exec(req.headers.cookie || '')?.[1];
    const s = sid && sessions.get(sid);
    if (s && s.exp < Date.now()) sessions.delete(sid);
    const u = s && s.exp >= Date.now() && db.prepare('select id, username, role from users where id=? and active=1').get(s.userId);
    if (s && !u) sessions.delete(sid); // user was deactivated or deleted
    if (!isPublic && !u) throw bad('Please log in', 401);
    Object.assign(req, { sid, user: u ? { ...u, rights: rightsOf(u.role) } : null });
    let body = {};
    if (req.method === 'POST') {
      if (!String(req.headers['content-type']).startsWith('application/json')) throw bad('JSON only', 415);
      let raw = '';
      for await (const chunk of req) {
        raw += chunk;
        if (raw.length > 2e6) throw bad('Request too large', 413);
      }
      try { body = JSON.parse(raw || '{}'); } catch { throw bad('Bad JSON'); }
      if (!body || typeof body !== 'object') throw bad('Bad JSON');
    }
    send(200, await fn(req, res, body, Object.fromEntries(url.searchParams), url.pathname.match(re)));
  } catch (e) {
    const sqlErr = /constraint/i.test(e.message);
    if (!e.status && !sqlErr) console.error(e);
    send(e.status || (sqlErr ? 400 : 500), { error: sqlErr ? 'Duplicate or invalid value: ' + e.message.replace(/^.*?: /, '') : e.status ? e.message : 'Server error' });
  }
}
const server = http.createServer(handler);

if (require.main === module) {
  // HTTPS when TLS_CERT and TLS_KEY point to a certificate: phones need it for the camera scanner.
  const tls = process.env.TLS_CERT && process.env.TLS_KEY;
  const live = tls ? require('node:https').createServer({ cert: fs.readFileSync(process.env.TLS_CERT), key: fs.readFileSync(process.env.TLS_KEY) }, handler) : server;
  live.listen(PORT, () => console.log(`Rasad ERP on ${tls ? 'https' : 'http'}://localhost:${PORT}`));
  setTimeout(autoBackup, 60e3); setInterval(autoBackup, 3600e3);
  if (SMS_URL) setInterval(sendQueued, 60e3);
}
module.exports = { server, db, DEMO, DEMO_PASSWORD, saveMaster, saveDoc, cancelDoc, backup, autoBackup, closeShift };
