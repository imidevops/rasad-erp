'use strict';
// Reads the first sheet of an .xlsx file, or CSV / tab-separated text (Excel copy-paste), into rows of cells.
// No library: an .xlsx is a zip of XML files; the browser's DecompressionStream does the unzip.
// ponytail: first sheet only, no zip64 (files over 4 GB), formulas give their last saved value.

async function readXlsx(buf) {
  const u8 = new Uint8Array(buf), dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  let e = u8.length - 22;
  while (e >= 0 && dv.getUint32(e, true) !== 0x06054b50) e--;
  if (e < 0) throw new Error('This is not an .xlsx file');
  const files = {};
  for (let i = 0, p = dv.getUint32(e + 16, true); i < dv.getUint16(e + 10, true); i++) {
    const nl = dv.getUint16(p + 28, true);
    files[new TextDecoder().decode(u8.subarray(p + 46, p + 46 + nl))] = { method: dv.getUint16(p + 10, true), size: dv.getUint32(p + 20, true), off: dv.getUint32(p + 42, true) };
    p += 46 + nl + dv.getUint16(p + 30, true) + dv.getUint16(p + 32, true);
  }
  const read = async name => {
    const f = files[name];
    if (!f) return null;
    const start = f.off + 30 + dv.getUint16(f.off + 26, true) + dv.getUint16(f.off + 28, true);
    const data = u8.slice(start, start + f.size);
    if (f.method === 0) return new TextDecoder().decode(data);
    return new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text();
  };
  const xml = s => new DOMParser().parseFromString(s, 'application/xml');
  const ss = await read('xl/sharedStrings.xml');
  const strings = ss ? [...xml(ss).getElementsByTagName('si')].map(si => [...si.getElementsByTagName('t')].map(t => t.textContent).join('')) : [];
  const sheet = files['xl/worksheets/sheet1.xml'] ? 'xl/worksheets/sheet1.xml' : Object.keys(files).sort().find(f => /^xl\/worksheets\/[^/]+\.xml$/.test(f));
  if (!sheet) throw new Error('No sheet found in this file');
  const col = ref => [...ref.replace(/\d+$/, '')].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1;
  const rows = [];
  for (const r of xml(await read(sheet)).getElementsByTagName('row')) {
    const row = [];
    for (const c of r.getElementsByTagName('c')) {
      const t = c.getAttribute('t'), v = c.getElementsByTagName('v')[0]?.textContent ?? '';
      row[col(c.getAttribute('r') || 'A1')] = t === 's' ? strings[+v] ?? '' : t === 'inlineStr' ? c.textContent : v;
    }
    rows.push(Array.from(row, x => x ?? ''));
  }
  return rows;
}

function parseDelimited(text) {
  const first = text.split(/\r?\n/, 1)[0];
  const d = first.includes('\t') ? '\t' : !first.includes(',') && first.includes(';') ? ';' : ',';
  const out = [];
  let row = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c !== '"') cell += c;
      else if (text[i + 1] === '"') { cell += '"'; i++; } else q = false;
    } else if (c === '"' && cell === '') q = true;
    else if (c === d) { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(cell); out.push(row); row = []; cell = '';
    } else cell += c;
  }
  if (cell !== '' || row.length) { row.push(cell); out.push(row); }
  return out;
}

// First row = column names ("Sale Price" -> sale_price). Empty rows are dropped. Expiry: Excel day numbers and dd/mm/yyyy become YYYY-MM-DD.
function sheetObjects(rows) {
  if (!rows.length) return [];
  const head = rows[0].map(h => String(h).replace(/^\ufeff/, '').trim().toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, ''));
  const date = v => {
    const s = String(v).trim();
    if (/^\d{5}(\.\d+)?$/.test(s)) return new Date(Date.UTC(1899, 11, 30) + Math.floor(+s) * 864e5).toISOString().slice(0, 10);
    const m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/);
    return m ? `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` : s;
  };
  return rows.slice(1).filter(r => r.some(v => String(v).trim() !== '')).map(r => Object.fromEntries(head.map((h, i) => [h, h === 'expiry' ? date(r[i] ?? '') : String(r[i] ?? '').trim()]).filter(([h]) => h)));
}
if (typeof module !== 'undefined') module.exports = { parseDelimited, sheetObjects };
