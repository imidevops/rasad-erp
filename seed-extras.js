// Demo data for the features added later (patients, doctors, refills, points, schemes, interactions, claims, shift, SMS outbox, branch sales).
// Runs once on a database that already has the demo items: node seed-extras.js (uses DB_FILE like server.js). All names and numbers are invented.
'use strict';
const { db, saveMaster, saveDoc, closeShift } = require('./server');
if (db.prepare('select count(*) n from patients').get().n) { console.log('Extras already there, nothing done.'); return; }
const item = code => db.prepare('select * from items where code=?').get(code);
if (!item('PCM500')) { console.log('Demo items missing: run seed-demo.js first.'); return; }

const admin = { id: 1, role: 'admin' };
const cashierRow = db.prepare("select id from users where username='cashier1'").get();
const cashier = cashierRow ? { id: cashierRow.id, role: 'cashier' } : admin;
const m = (t, b) => saveMaster(admin, t, b).id;
const day = n => new Date(Date.now() - n * 864e5 - new Date().getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
const cash = db.prepare("select id from accounts where code='1001'").get().id;
const skipped = [];
const doc = (b, u = admin) => { try { return saveDoc(u, b); } catch (e) { skipped.push(`${b.type}: ${e.message}`); return null; } };
const line = (code, qty) => { const it = item(code); return { item_id: it.id, qty, rate: it.sale_price }; };

// Sample interaction list (well-known pairs only). The shop must keep its own list checked by a pharmacist.
for (const [a, b, severity, note] of [
  ['Tramadol', 'Alprazolam', 'major', 'Opioid + benzodiazepine: deep sleepiness and slow breathing. Check with the doctor.'],
  ['Ibuprofen', 'Diclofenac', 'moderate', 'Two painkillers of the same kind (NSAIDs): more stomach and kidney risk, no extra benefit.'],
  ['Prednisolone', 'Ibuprofen', 'moderate', 'Steroid + NSAID: higher risk of stomach ulcer and bleeding.'],
  ['Prednisolone', 'Diclofenac', 'moderate', 'Steroid + NSAID: higher risk of stomach ulcer and bleeding.'],
  ['Ciprofloxacin', 'Aluminium hydroxide', 'moderate', 'Antacid blocks ciprofloxacin: take cipro 2 hours before or 6 hours after.'],
  ['Ciprofloxacin', 'Calcium carbonate', 'moderate', 'Calcium blocks ciprofloxacin: take cipro 2 hours before or 6 hours after.'],
  ['Ciprofloxacin', 'Ferrous sulphate', 'moderate', 'Iron blocks ciprofloxacin: take cipro 2 hours before or 6 hours after.'],
  ['Levofloxacin', 'Aluminium hydroxide', 'moderate', 'Antacid blocks levofloxacin: keep 2 hours apart.'],
]) m('interactions', { generic_a: a, generic_b: b, severity, note });

// Company schemes: buy 10 get 1 on sales of one company, a purchase bonus, a small discount.
m('schemes', { name: 'Alpha 10+1', company: 'Alpha Pharma', doc_type: 'SALE', min_qty: 10, bonus: 1, date_from: day(30), date_to: day(-60) });
m('schemes', { name: 'Beta 5% on 5', company: 'Beta Labs', doc_type: 'SALE', min_qty: 5, disc_pct: 5, date_to: day(-30) });
m('schemes', { name: 'Paracetamol trade 10+2', item_id: item('PCM500').id, doc_type: 'PUR', min_qty: 10, bonus: 2 });

// Patients and their bills (doctor, refill reminder, loyalty points).
const pts = [['Rashid Mehmood', '0300-1110001', 62, 'Male', 'Diabetes, blood pressure', ''], ['Saima Akhtar', '0301-1110002', 34, 'Female', '', 'Ibuprofen'],
  ['Kamran Yousaf', '0302-1110003', 45, 'Male', '', ''], ['Nadia Farooq', '0303-1110004', 28, 'Female', 'Asthma', ''],
  ['Tariq Hussain', '0304-1110005', 71, 'Male', 'Heart patient', 'Aspirin'], ['Hina Qureshi', '0305-1110006', 52, 'Female', '', '']]
  .map(([name, phone, age, gender, notes, allergies]) => m('patients', { name, phone, age, gender, notes, allergies, address: 'Lahore' }));
const docs = ['Dr. Amina Siddiqui', 'Dr. Faisal Rana', 'Dr. Usman Ghani'];
const bills = [
  [pts[0], 0, 31, ['MET500', 2], ['AML5', 1], ['ATV10', 1], 30], [pts[0], 0, 3, ['MET500', 2], ['AML5', 1], null, 30],
  [pts[1], 1, 9, ['CET10', 1], ['VITC', 1], null, 7], [pts[2], 2, 12, ['OMP20', 2], ['CIP500', 1], null, 10],
  [pts[3], 1, 20, ['SAL100', 1], ['PRED5', 1], null, 15], [pts[4], 0, 25, ['AML5', 2], ['ATV10', 2], ['CAL500', 1], 30],
  [pts[5], 2, 5, ['FER', 2], ['CAL500', 1], null, 0], [pts[2], 2, 1, ['PCM500', 1], null, null, 0],
];
for (const [patient_id, d, ago, ...rest] of bills) {
  const refill = rest.pop();
  doc({ type: 'SALE', date: day(ago), party_id: cash, godown_id: 1, patient_id, doctor: docs[d], refill_days: refill || null,
    lines: rest.filter(Boolean).map(([c, q]) => line(c, q)) });
}
// Redeem some points on a later visit.
doc({ type: 'SALE', date: day(0), party_id: cash, godown_id: 1, patient_id: pts[4], doctor: docs[0], points_used: 5, lines: [line('AML5', 1)] });

// A purchase at a higher rate, so the price-change report and the purchase alert have an example.
const sup = db.prepare("select id from accounts where party='supplier' order by code limit 1").get().id;
const amx = item('AMX500');
doc({ type: 'PUR', date: day(1), party_id: sup, godown_id: 1, ref: 'SI-2101', lines: [{ item_id: amx.id, qty: 5, rate: 152, batch: 'P-AMX9', expiry: day(-400) }] });

// Branch sales from the Back Store godown (stock arrived there by transfer).
const back = db.prepare("select id from godowns where name='Back Store'").get()?.id;
if (back) for (const code of ['SYR5', 'THERM']) doc({ type: 'SALE', date: day(2), party_id: cash, godown_id: back, lines: [line(code, 1)] });

// Old stock found in the back: one expired batch (claimed below) and one close to expiry (left to claim).
for (const [code, batch, exp, qty] of [['ORS1', 'ORS-OLD', day(5), 12], ['COUGH', 'CS-NEAR', day(-20), 3]]) {
  const it = item(code);
  doc({ type: 'PUR', date: day(60), party_id: sup, godown_id: 1, ref: 'SI-OLD-' + code, lines: [{ item_id: it.id, qty, rate: it.cost_price, batch, expiry: exp }] });
}
// Expiry claim for the batch that has expired.
const exp = db.prepare(`select s.item_id, s.batch, s.expiry, sum(s.qty) q, sum(s.qty*s.cost)/sum(s.qty) c from stock s where s.expiry < date('now','localtime')
  group by s.item_id, s.batch, s.expiry having sum(s.qty) > 0 limit 1`).get();
if (exp) db.prepare('insert into claims(date,supplier_id,item_id,batch,expiry,pieces,value,status,ref,user_id) values(?,?,?,?,?,?,?,?,?,1)')
  .run(day(1), sup, exp.item_id, exp.batch, exp.expiry, exp.q, Math.round(exp.q * exp.c * 100) / 100, 'sent', 'CLM-501');

// A closed cashier shift with 50 rupees short.
const maxDoc = () => db.prepare('select coalesce(max(id),0) n from docs').get().n;
db.prepare("insert into shifts(user_id,opened_at,start_doc,opening_cash) values(?,datetime('now','localtime','-2 hours'),?,5000)").run(cashier.id, maxDoc());
for (const ls of [[['PCM500', 2], ['ORS1', 3]], [['CET10', 1]], [['COUGH', 1], ['GLOV', 2]]]) doc({ type: 'SALE', party_id: cash, godown_id: 1, lines: ls.map(([c, q]) => line(c, q)) }, cashier);
const exp2 = db.prepare(`select coalesce(sum(l.debit),0) v from ledger l join docs d on d.id=l.doc_id join accounts a on a.id=l.account_id
  where a.code='1001' and d.user_id=? and d.id > (select start_doc from shifts where closed_at is null and user_id=?)`).get(cashier.id, cashier.id).v + 5000;
const notes = {}; let left = Math.round(exp2 - 50);
for (const n of [5000, 1000, 500, 100, 50, 20, 10, 5, 2, 1]) { if (left >= n) { notes[n] = Math.floor(left / n); left -= notes[n] * n; } }
closeShift(cashier, { denoms: notes, note: 'Rs 50 short' });

db.prepare("insert into messages(user_id,to_phone,body,kind) values(1,'03001110001',?,'refill')").run('Dear Rashid Mehmood, your medicines are due for a refill. We can keep them ready for you.');

console.log(`Extras added: ${pts.length} patients, 8 interactions, 3 schemes, claim, shift, SMS. Skipped: ${skipped.length ? skipped.join('; ') : 'none'}.`);
