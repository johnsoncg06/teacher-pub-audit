/* 論文盤點核心邏輯：零外部套件，可在瀏覽器與 Node 執行 */
(function (root) {
'use strict';
const C = {};

/* ---------- 共用 ---------- */
const td16 = new TextDecoder('utf-16le');
const td8 = new TextDecoder('utf-8');
const lat1 = new TextDecoder('latin1');

/* ---------- CFB（舊版 Office 檔容器） ---------- */
function readCFB(buf) {
  const u8 = new Uint8Array(buf);
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  const sig = [0xD0,0xCF,0x11,0xE0,0xA1,0xB1,0x1A,0xE1];
  for (let i = 0; i < 8; i++) if (u8[i] !== sig[i]) throw new Error('不是 Excel 97-2003 (.xls) 檔');
  const ssz = 1 << dv.getUint16(0x1E, true);
  const mssz = 1 << dv.getUint16(0x20, true);
  const nFat = dv.getUint32(0x2C, true);
  const dirStart = dv.getUint32(0x30, true);
  const miniCut = dv.getUint32(0x38, true);
  const miniFatStart = dv.getUint32(0x3C, true);
  let difatSec = dv.getUint32(0x44, true);
  const off = s => (s + 1) * ssz;
  const fatSecs = [];
  for (let i = 0; i < 109 && fatSecs.length < nFat; i++) fatSecs.push(dv.getUint32(0x4C + i * 4, true));
  while (fatSecs.length < nFat && difatSec < 0xFFFFFFFA) {
    const o = off(difatSec);
    for (let i = 0; i < ssz / 4 - 1 && fatSecs.length < nFat; i++) fatSecs.push(dv.getUint32(o + i * 4, true));
    difatSec = dv.getUint32(o + ssz - 4, true);
  }
  const fat = [];
  for (const s of fatSecs) { const o = off(s); for (let i = 0; i < ssz / 4; i++) fat.push(dv.getUint32(o + i * 4, true)); }
  const chain = (start, table) => { const r = []; let s = start, g = 0; while (s < 0xFFFFFFFA && g++ < 1e7) { r.push(s); s = table[s]; } return r; };
  const readChain = (start, size) => {
    const secs = chain(start, fat); const out = new Uint8Array(secs.length * ssz);
    secs.forEach((s, i) => out.set(u8.subarray(off(s), off(s) + ssz), i * ssz));
    return size == null ? out : out.subarray(0, size);
  };
  const dir = readChain(dirStart);
  const entries = [];
  for (let o = 0; o + 128 <= dir.length; o += 128) {
    const nl = dir[o + 0x40] | (dir[o + 0x41] << 8);
    const type = dir[o + 0x42];
    if (!type) continue;
    const name = td16.decode(dir.subarray(o, o + Math.max(0, nl - 2)));
    const ddv = new DataView(dir.buffer, dir.byteOffset + o, 128);
    entries.push({ name, type, start: ddv.getUint32(0x74, true), size: ddv.getUint32(0x78, true) });
  }
  const rootE = entries.find(e => e.type === 5);
  let mini = null, minifat = null;
  const get = name => {
    const e = entries.find(x => x.name.toLowerCase() === name.toLowerCase() && x.type === 2);
    if (!e) return null;
    if (e.size >= miniCut) return readChain(e.start, e.size);
    if (!mini) { mini = readChain(rootE.start, rootE.size); const mf = readChain(miniFatStart); minifat = []; const mv = new DataView(mf.buffer, mf.byteOffset, mf.byteLength); for (let i = 0; i < mf.length / 4; i++) minifat.push(mv.getUint32(i * 4, true)); }
    const secs = chain(e.start, minifat); const out = new Uint8Array(secs.length * mssz);
    secs.forEach((s, i) => out.set(mini.subarray(s * mssz, s * mssz + mssz), i * mssz));
    return out.subarray(0, e.size);
  };
  return { entries, get };
}

/* ---------- BIFF8（.xls 第一個工作表） ---------- */
function readXLS(buf) {
  const cfb = readCFB(buf);
  const wb = cfb.get('Workbook') || cfb.get('Book');
  if (!wb) throw new Error('.xls 內找不到活頁簿');
  const dv = new DataView(wb.buffer, wb.byteOffset, wb.byteLength);
  const recs = [];
  for (let p = 0; p + 4 <= wb.length;) {
    const t = dv.getUint16(p, true), l = dv.getUint16(p + 2, true);
    recs.push({ t, p: p + 4, l }); p += 4 + l;
  }
  // SST
  const sst = [];
  for (let i = 0; i < recs.length; i++) {
    if (recs[i].t !== 0x00FC) continue;
    const segs = [wb.subarray(recs[i].p, recs[i].p + recs[i].l)];
    for (let j = i + 1; j < recs.length && recs[j].t === 0x003C; j++) segs.push(wb.subarray(recs[j].p, recs[j].p + recs[j].l));
    let si = 0, pos = 8;
    const u8 = () => { if (pos >= segs[si].length) { si++; pos = 0; } return segs[si][pos++]; };
    const u16 = () => u8() | (u8() << 8);
    const u32 = () => (u16() | (u16() << 16)) >>> 0;
    const skip = n => { while (n > 0) { if (pos >= segs[si].length) { si++; pos = 0; } const k = Math.min(n, segs[si].length - pos); pos += k; n -= k; } };
    const total = new DataView(segs[0].buffer, segs[0].byteOffset + 4, 4).getUint32(0, true);
    for (let n = 0; n < total; n++) {
      if (si >= segs.length || (si === segs.length - 1 && pos >= segs[si].length)) break;
      const cch = u16(); const fl = u8(); let high = fl & 1;
      const runs = fl & 8 ? u16() : 0; const ext = fl & 4 ? u32() : 0;
      let left = cch, s = '';
      while (left > 0) {
        if (pos >= segs[si].length) { si++; pos = 0; high = segs[si][pos++] & 1; }
        const avail = segs[si].length - pos;
        const take = Math.min(left, high ? Math.floor(avail / 2) : avail);
        const bytes = segs[si].subarray(pos, pos + take * (high ? 2 : 1));
        s += high ? td16.decode(bytes) : lat1.decode(bytes);
        pos += bytes.length; left -= take;
        if (take === 0 && left > 0) { si++; pos = 0; high = segs[si][pos++] & 1; }
      }
      skip(runs * 4 + ext);
      sst.push(s);
    }
    break;
  }
  const rk = v => { let x; if (v & 2) x = v >> 2; else { const b = new DataView(new ArrayBuffer(8)); b.setUint32(4, v & 0xFFFFFFFC, true); x = b.getFloat64(0, true); } return v & 1 ? x / 100 : x; };
  // 第一個工作表
  let bofCount = 0, inSheet = false; const rows = [];
  const put = (r, c, v) => { (rows[r] || (rows[r] = []))[c] = v; };
  let pendingFormula = null;
  for (const R of recs) {
    const p = R.p;
    if (R.t === 0x0809) { bofCount++; const kind = dv.getUint16(p + 2, true); if (kind === 0x10 && !inSheet && bofCount >= 2) inSheet = true; continue; }
    if (!inSheet) continue;
    if (R.t === 0x000A) break;
    switch (R.t) {
      case 0x00FD: put(dv.getUint16(p, true), dv.getUint16(p + 2, true), sst[dv.getUint32(p + 6, true)]); break;
      case 0x0203: put(dv.getUint16(p, true), dv.getUint16(p + 2, true), dv.getFloat64(p + 6, true)); break;
      case 0x027E: put(dv.getUint16(p, true), dv.getUint16(p + 2, true), rk(dv.getInt32(p + 6, true))); break;
      case 0x00BD: { const r = dv.getUint16(p, true); let c = dv.getUint16(p + 2, true); for (let q = p + 4; q + 6 <= p + R.l - 2; q += 6) put(r, c++, rk(dv.getInt32(q + 2, true))); break; }
      case 0x0204: { const cch = dv.getUint16(p + 6, true), fl = wb[p + 8]; const b = wb.subarray(p + 9, p + 9 + cch * (fl & 1 ? 2 : 1)); put(dv.getUint16(p, true), dv.getUint16(p + 2, true), fl & 1 ? td16.decode(b) : lat1.decode(b)); break; }
      case 0x0006: { const r = dv.getUint16(p, true), c = dv.getUint16(p + 2, true); if (dv.getUint16(p + 12, true) === 0xFFFF) { if (wb[p + 6] === 0) pendingFormula = [r, c]; } else put(r, c, dv.getFloat64(p + 6, true)); break; }
      case 0x0207: if (pendingFormula) { const cch = dv.getUint16(p, true), fl = wb[p + 2]; const b = wb.subarray(p + 3, p + 3 + cch * (fl & 1 ? 2 : 1)); put(pendingFormula[0], pendingFormula[1], fl & 1 ? td16.decode(b) : lat1.decode(b)); pendingFormula = null; } break;
    }
  }
  return rows.map(r => r || []);
}

/* ---------- XLSX（ZIP + XML，需瀏覽器 DecompressionStream） ---------- */
async function inflateRaw(u8) {
  const ds = new DecompressionStream('deflate-raw');
  const s = new Blob([u8]).stream().pipeThrough(ds);
  return new Uint8Array(await new Response(s).arrayBuffer());
}
async function readXLSX(buf) {
  const u8 = new Uint8Array(buf), dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  let e = u8.length - 22; while (e >= 0 && dv.getUint32(e, true) !== 0x06054b50) e--;
  if (e < 0) throw new Error('不是有效的 .xlsx 檔');
  const n = dv.getUint16(e + 10, true); let p = dv.getUint32(e + 16, true);
  const files = {};
  for (let i = 0; i < n; i++) {
    const method = dv.getUint16(p + 10, true), csz = dv.getUint32(p + 20, true), nl = dv.getUint16(p + 28, true), xl = dv.getUint16(p + 30, true), cl = dv.getUint16(p + 32, true), lo = dv.getUint32(p + 42, true);
    const name = td8.decode(u8.subarray(p + 46, p + 46 + nl));
    files[name] = { method, csz, lo }; p += 46 + nl + xl + cl;
  }
  const read = async name => { const f = files[name]; if (!f) return null; const lo = f.lo; const ds = lo + 30 + dv.getUint16(lo + 26, true) + dv.getUint16(lo + 28, true); const raw = u8.subarray(ds, ds + f.csz); return td8.decode(f.method === 0 ? raw : await inflateRaw(raw)); };
  const parse = s => new DOMParser().parseFromString(s, 'application/xml');
  const ss = []; const sx = await read('xl/sharedStrings.xml');
  if (sx) for (const si of parse(sx).getElementsByTagName('si')) { let t = ''; for (const x of si.getElementsByTagName('t')) t += x.textContent; ss.push(t); }
  const sheetName = Object.keys(files).filter(k => /^xl\/worksheets\/sheet\d+\.xml$/.test(k)).sort((a, b) => parseInt(a.match(/\d+/)) - parseInt(b.match(/\d+/)))[0];
  const doc = parse(await read(sheetName)); const rows = [];
  const col = ref => { let c = 0; for (const ch of ref.replace(/\d/g, '')) c = c * 26 + ch.charCodeAt(0) - 64; return c - 1; };
  for (const r of doc.getElementsByTagName('row')) {
    const ri = parseInt(r.getAttribute('r')) - 1; const arr = [];
    for (const c of r.getElementsByTagName('c')) {
      const t = c.getAttribute('t'); const v = c.getElementsByTagName('v')[0];
      let val = v ? v.textContent : '';
      if (t === 's') val = ss[+val]; else if (t === 'inlineStr') { val = ''; for (const x of c.getElementsByTagName('t')) val += x.textContent; } else if (val !== '' && !isNaN(val)) val = +val;
      arr[col(c.getAttribute('r'))] = val;
    }
    rows[ri] = arr;
  }
  return rows.map(r => r || []);
}

/* ---------- CSV / TSV ---------- */
function decodeText(buf) {
  const u8 = new Uint8Array(buf);
  if (u8[0] === 0xFF && u8[1] === 0xFE) return td16.decode(u8.subarray(2));
  let s = td8.decode(u8); if (s.charCodeAt(0) === 0xFEFF) s = s.slice(1); return s;
}
function parseDelimited(text, delim) {
  if (!delim) { const first = text.split(/\r?\n/)[0] || ''; delim = (first.split('\t').length > first.split(',').length) ? '\t' : ','; }
  const rows = []; let row = [], f = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) { if (ch === '"') { if (text[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += ch; }
    else if (ch === '"' && f === '') q = true;
    else if (ch === delim) { row.push(f); f = ''; }
    else if (ch === '\n' || ch === '\r') { if (ch === '\r' && text[i + 1] === '\n') i++; row.push(f); rows.push(row); row = []; f = ''; }
    else f += ch;
  }
  if (f !== '' || row.length) { row.push(f); rows.push(row); }
  return rows.filter(r => r.some(x => String(x).trim() !== ''));
}
function toCSV(rows, cols) {
  const esc = v => { v = v == null ? '' : String(v); return /[",\n\r]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
  return '﻿' + [cols.map(esc).join(',')].concat(rows.map(r => cols.map(c => esc(r[c])).join(','))).join('\r\n');
}

/* 讀任何表格檔 → 二維陣列 */
async function readTable(name, buf) {
  const low = name.toLowerCase();
  const u8 = new Uint8Array(buf);
  if (u8[0] === 0xD0 && u8[1] === 0xCF) return readXLS(buf);
  if (u8[0] === 0x50 && u8[1] === 0x4B) return readXLSX(buf);
  return parseDelimited(decodeText(buf), low.endsWith('.csv') ? ',' : null);
}

/* ---------- WoS 記錄 ---------- */
const TAGS = { AU: 'Authors', AF: 'Author Full Names', TI: 'Article Title', SO: 'Source Title', DT: 'Document Type', PY: 'Publication Year', C1: 'Addresses', SN: 'ISSN', EI: 'eISSN', DI: 'DOI', UT: 'UT (Unique WOS ID)', RP: 'Reprint Addresses', PM: 'Pubmed Id', EA: 'Early Access Date' };
const REQUIRED = ['Author Full Names', 'Article Title', 'Source Title', 'Document Type', 'Publication Year', 'Addresses', 'UT (Unique WOS ID)', 'ISSN', 'eISSN', 'DOI'];
function wosRecords(table) {
  let hi = table.findIndex(r => r.some(x => x === 'UT (Unique WOS ID)' || x === 'UT'));
  if (hi < 0) throw new Error('看不出是 WoS 匯出檔（找不到 UT 欄位）');
  const head = table[hi].map(h => TAGS[h] || String(h || '').trim());
  const missing = REQUIRED.filter(c => !head.includes(c));
  const recs = [];
  for (const r of table.slice(hi + 1)) {
    const o = {}; head.forEach((h, i) => { o[h] = r[i] == null ? '' : r[i]; });
    if (!o['UT (Unique WOS ID)']) continue;
    for (const k of ['ISSN', 'eISSN', 'DOI']) if (o[k] == null) o[k] = '';
    recs.push(o);
  }
  return { records: recs, missing, columns: head };
}
function expectedFromFilename(name) { const m = name.match(/_(\d+)(?:\s*\(\d+\))?\.(?:xls|xlsx|csv|txt)$/i); return m ? +m[1] : null; }

/* ---------- 姓名 ---------- */
const cap = s => s ? s.charAt(0).toUpperCase() + s.slice(1).toLowerCase() : s;
function parseEnglishName(raw) {
  let s = String(raw || '').replace(/\s+/g, ' ').trim();
  if (!s) return null;
  let sur, given, ordered;
  if (s.includes(',')) { [sur, given] = s.split(',').map(x => x.trim()); ordered = true; }
  else {
    const t = s.split(' ');
    if (t.length === 1) return null;
    const hy = t.findIndex(x => x.includes('-'));
    if (hy >= 0 && t.length === 2) { given = t[hy]; sur = t[1 - hy]; }
    else if (s === s.toUpperCase()) { sur = t[0]; given = t.slice(1).join(' '); }
    else { sur = t[t.length - 1]; given = t.slice(0, -1).join(' '); }
    ordered = false;
  }
  sur = sur.split(/[\s]+/).map(cap).join(' ');
  given = given.split(/\s+/).join('-').split('-').filter(Boolean).map(cap).join('-');
  return { sur, given, ordered };
}
/* 把英文姓名拆成所有合理的「姓 | 名」切法（姓在前或姓在後都算；連字號、空白不當邊界）。
   有逗號：逗號前為姓、其後為名，另加前後對調；無逗號：依空白詞切成前 k 詞／後 k 詞（涵蓋複姓與三字名）。 */
function nameSplits(raw) {
  const s = String(raw || '').replace(/\s*-\s*/g, '-').replace(/\s+/g, ' ').trim(); if (!s) return [];
  const out = [];
  if (s.includes(',')) {
    const k = s.indexOf(','); const a = s.slice(0, k).trim(), b = s.slice(k + 1).replace(/,/g, ' ').replace(/\s+/g, ' ').trim();
    if (a && b) { out.push([a, b]); out.push([b, a]); }
  } else {
    const t = s.split(' '); if (t.length < 2) return [];
    for (let k = 1; k < t.length; k++) { out.push([t.slice(0, k).join(' '), t.slice(k).join(' ')]); out.push([t.slice(t.length - k).join(' '), t.slice(0, t.length - k).join(' ')]); }
  }
  return out;
}
// 名字連寫（Chingju、ChunJu）時，推測可能的音節切法（國語拼音／威妥瑪／通用拼音），讓檢索式也含「Ching-Ju」這類 WoS 常見寫法
const _SYL = /^(?:zh|ch|sh|hs|ts|tz|[bpmfdtnlgkhjqxrzcsywk])[aeiou]+(?:ng|n|h|r)?$/i;   // 音節必須有聲母，避免把 Huang、Chuang 之類的姓拆成 Hu-ang
function syllableSplits(tok) {
  const t = String(tok || ''); if (!/^[A-Za-z]{4,10}$/.test(t)) return [];
  const camel = t.match(/[A-Z][a-z]*/g); if (camel && camel.length === 2 && camel.join('') === t) return [camel.join('-')];
  const out = []; for (let i = 2; i <= t.length - 2; i++) { const a = t.slice(0, i), b = t.slice(i); if (_SYL.test(a) && _SYL.test(b)) out.push(cap(a) + '-' + cap(b)); }
  return out.length && out.length <= 3 ? out : [];
}
function nameVariants(raw) {
  const capH = x => x.split('-').filter(Boolean).map(cap).join('-');
  const forms = new Set();
  nameSplits(raw).forEach(([sur, given]) => {
    sur = sur.split(' ').map(capH).join(' '); given = given.split(/[\s-]+/).filter(Boolean).map(cap).join('-');
    if (!sur || !given) return;
    forms.add(`${sur}, ${given}`);
    if (given.includes('-')) forms.add(`${sur}, ${cap(given.replace(/-/g, ''))}`);
    else syllableSplits(given).forEach(g => forms.add(`${sur}, ${g}`));
  });
  return [...forms].sort();
}
/* 比對用的姓名簽章：每種切法 → 「姓字母|名字母」（小寫、去除符號），保留姓名邊界，
   所以「Hsu, Yao-Chun」不會被誤認成「Chun-Hsu Yao」（兩者字母相同、但姓名切法不同）。 */
const _L = x => String(x).toLowerCase().replace(/[^a-z]/g, '');
// 寬鬆簽章：姓相同、名字的音節（連字號／空白分隔）相同但順序對調（如 Chang-Cheng ↔ Cheng-Chang）。只用來補抓可能是同一人的寫法，
// 命中時「確定掛本校」降為「疑似」，交由人工確認。
function nameFormsWeak(raw) { const set = new Set(); nameSplits(raw).forEach(([a, b]) => { const x = _L(a), y = String(b).toLowerCase().split(/[\s-]+/).map(_L).filter(Boolean).sort().join('+'); if (x && y) set.add(x + '|~' + y); }); return [...set]; }
function nameForms(raw) { const set = new Set(); nameSplits(raw).forEach(([a, b]) => { const x = _L(a), y = _L(b); if (x && y) set.add(x + '|' + y); }); return [...set]; }
const nameKey = n => String(n || '').toLowerCase().replace(/[^a-z]/g, '').split('').sort().join('');

/* ---------- 檢索式 ---------- */
/* 一位老師的所有英文拼法：主要英文姓名＋「其他英文拼法」(alias，以分號/換行分隔) */
function teacherNames(t) {
  const out = []; const add = x => { x = String(x || '').trim(); if (x && !out.includes(x)) out.push(x); };
  add(t.en); String(t.alias || '').split(/[;；\n]+/).forEach(add);
  return out;
}
function teacherVariants(t) { const o = []; teacherNames(t).forEach(n => nameVariants(n).forEach(v => { if (!o.includes(v)) o.push(v); })); return o; }
function buildQueries(teachers, opt) {
  const size = opt.groupSize || 40, maxLen = opt.maxLen || 3500;
  const tail = ` AND PY=${opt.year} AND DT=(${(opt.docTypes || ['Article', 'Review']).join(' OR ')})`;
  const parts = teachers.filter(t => t.include && t.en).map(t => ({ t, clause: 'AU=(' + teacherVariants(t).map(x => `"${x}"`).join(' OR ') + ')' })).filter(x => x.clause !== 'AU=()');
  const groups = []; let cur = [];
  const len = g => ('(' + g.map(x => x.clause).join(' OR ') + ')' + tail).length;
  for (const x of parts) { if (cur.length && (cur.length >= size || len(cur.concat([x])) > maxLen)) { groups.push(cur); cur = []; } cur.push(x); }
  if (cur.length) groups.push(cur);
  return groups.map((g, i) => ({ no: i + 1, teachers: g.map(x => x.t.zh), query: '(' + g.map(x => x.clause).join(' OR ') + ')' + tail }));
}

/* ---------- 比對與判斷 ---------- */
function parseAddresses(a) {
  const d = {}; if (typeof a !== 'string') return d;
  const re = /\[([^\]]+)\]\s*([^\[]+)/g; let m;
  while ((m = re.exec(a))) for (const au of m[1].split(';').map(x => x.trim())) (d[au] || (d[au] = [])).push(m[2].trim().replace(/;\s*$/, '').trim());
  return d;
}
const TIER = { YES: 0, SUSPECT: 1, OTHER: 2, UNKNOWN: 3, ORG: 4 };
const TIER_LABEL = ['確定掛本校', '疑似漏掛（待抽查）', '同名他人（本篇無本校）', '無法判定', '機構相符（API）'];
function matchPapers(teachers, records, affRegex) {
  const AFF = new RegExp(affRegex, 'i');
  const T = {};
  const W = {};
  teachers.filter(t => t.include && t.en).forEach(t => {
    teacherNames(t).forEach(n => {
      nameForms(n).forEach(f => { const L = T[f] || (T[f] = []); if (!L.includes(t)) L.push(t); });
      nameFormsWeak(n).forEach(f => { const L = W[f] || (W[f] = []); if (!L.includes(t)) L.push(t); });
    });
  });
  const seen = new Set(), rows = [];
  for (const p of records) {
    const ut = p['UT (Unique WOS ID)']; if (seen.has(ut)) continue; seen.add(ut);
    const fn = p['Author Full Names']; if (typeof fn !== 'string' || !fn) continue;
    const authors = fn.split(';').map(x => x.trim());
    const ad = parseAddresses(p['Addresses']);
    authors.forEach((a, i) => {
      let ts = []; nameForms(a).forEach(f => (T[f] || []).forEach(t => { if (!ts.includes(t)) ts.push(t); }));
      const weak = []; nameFormsWeak(a).forEach(f => (W[f] || []).forEach(t => { if (!ts.includes(t) && !weak.includes(t)) weak.push(t); }));
      if (!ts.length && !weak.length) return;
      const addrs = ad[a] || [];
      let tier;
      if (p._org) tier = TIER.ORG;
      else if (!addrs.length) tier = TIER.UNKNOWN;
      else if (addrs.some(x => AFF.test(x))) tier = TIER.YES;
      else if (AFF.test(String(p['Addresses']))) tier = TIER.SUSPECT;
      else tier = TIER.OTHER;
      const mk = (t, tr, w) => rows.push({ id: t.id + '|' + ut, tid: t.id, wosName: a, pos: `${i + 1}/${authors.length}`, tier: tr, nameWeak: w || undefined, aff: addrs.join(' | ').slice(0, 300),
        title: p['Article Title'], journal: p['Source Title'], dtype: p['Document Type'], year: p['Publication Year'], issn: String(p['ISSN'] || ''), eissn: String(p['eISSN'] || ''), doi: p['DOI'], ut });
      for (const t of ts) mk(t, tier, false);
      for (const t of weak) mk(t, tier === TIER.YES ? TIER.SUSPECT : tier, true);
    });
  }
  return rows;
}


/* ---------- 疑似漏抓 / 0 篇核對 ---------- */
// 縮寫簽章：「姓|各音節首字母」，對應 WoS「Authors」欄（如 Kuo, SJ）
function abbrKeys(raw) {
  const set = new Set();
  nameSplits(raw).forEach(([sur, given]) => {
    const toks = String(given).split(/[\s-]+/).filter(Boolean);
    let ini = toks.map(x => x[0]).join('');
    if (toks.length === 1) { const ss = syllableSplits(toks[0]); if (ss.length) ini = ss[0].split('-').map(x => x[0]).join(''); }
    const x = _L(sur), y = _L(ini); if (x && y) set.add(x + '|' + y);
  });
  return [...set];
}
/* 找出「縮寫名字相符＋作者本人的地址含本校，但全名沒有比對到」的作者（僅適用 WoS 網頁匯出，有「Authors」縮寫欄與地址）。
   回傳 [{tid, ut, found(WoS 實際全名), abbr, title, journal, year, doi}]，供使用者確認後加入「其他英文拼法」。 */
function findSuspects(teachers, records, affRegex, rows) {
  const AFF = new RegExp(affRegex, 'i'); const A = {};
  // 只檢查「目前採計 0 篇」的老師（縮寫如 Lin CC 太常見，對已有論文的老師會產生大量雜訊）；
  // 實際全名若已是名冊中另一位老師的拼法，視為那位老師，不列入。
  const got = new Set(rows.filter(r => r.tier <= TIER.SUSPECT || r.tier === TIER.ORG).map(r => r.tid));
  const known = new Set(); teachers.filter(t => t.include && t.en).forEach(t => teacherNames(t).forEach(n => nameForms(n).forEach(f => known.add(f))));
  teachers.filter(t => t.include && t.en && !got.has(t.id)).forEach(t => teacherNames(t).forEach(n => abbrKeys(n).forEach(k => { const L = A[k] || (A[k] = []); if (!L.includes(t)) L.push(t); })));
  const have = new Set(rows.map(r => r.tid + '|' + r.ut)); const seen = new Set(), out = [], dup = new Set();
  for (const p of records) {
    const ut = p['UT (Unique WOS ID)']; if (seen.has(ut)) continue; seen.add(ut);
    const fn = p['Author Full Names'], ab = p['Authors']; if (typeof fn !== 'string' || typeof ab !== 'string') continue;
    const F = fn.split(';').map(x => x.trim()), B = ab.split(';').map(x => x.trim()); if (F.length !== B.length) continue;
    const ad = parseAddresses(p['Addresses']);
    B.forEach((b, i) => {
      const m = b.match(/^([^,]+),\s*(.+)$/); if (!m) return;
      const key = _L(m[1]) + '|' + _L(m[2]); const ts = A[key]; if (!ts) return;
      const mine = (ad[F[i]] || []).some(x => AFF.test(x)); if (!mine) return;
      if (nameForms(F[i]).some(f => known.has(f))) return;
      for (const t of ts) { const id = t.id + '|' + ut; if (have.has(id) || dup.has(id)) continue; dup.add(id);
        out.push({ tid: t.id, ut, found: F[i], abbr: b, title: p['Article Title'], journal: p['Source Title'], year: p['Publication Year'], doi: p['DOI'] }); }
    });
  }
  return out;
}
// 0 篇核對用的外部檢索連結（WoS 進階檢索只能複製檢索式後貼上；PubMed 可預先帶入）
function pubmedLink(t, orgEn) {
  const n = nameSplits(t.en)[0]; if (!n) return '';
  const toks = n[1].split(/[\s-]+/).filter(Boolean); const ini = toks.map(x => x[0].toUpperCase()).join('');
  const term = `"${cap(n[0])} ${ini}"[Author] AND "${String(orgEn || 'China Medical University').replace(/\s+Taiwan$/i, '')}"[Affiliation]`;
  return 'https://pubmed.ncbi.nlm.nih.gov/?term=' + encodeURIComponent(term);
}
function zeroCheckList(teachers, summary, opt) {
  const zero = new Set(summary.filter(s => !s['採計篇數']).map(s => s['中文姓名']));
  return teachers.filter(t => t.include && t.en && zero.has(t.zh)).map(t => {
    const q = buildQueries([t], { year: opt.year, docTypes: opt.docTypes })[0];
    return { id: t.id, '中文姓名': t.zh, '英文姓名': t.en, '其他英文拼法': t.alias || '', '系所/學科': t.dept, 'WoS檢索式': q ? q.query : '', 'PubMed連結': pubmedLink(t, opt.orgEn) };
  });
}

/* ---------- 期刊品質 ---------- */
function jcrLookup(row, jcr) {
  for (const k of [row.issn, row.eissn]) { const key = String(k || '').trim().toUpperCase(); if (key && jcr[key]) return jcr[key]; }
  return null;
}
// 合併兩筆期刊品質：多學科期刊取最佳分區（Q1 優於 Q2…）、JIF 取有值者（同刊各學科 JIF 相同，取較大以防缺值）
function mergeJCR(a, b) {
  if (!a) return b; if (!b) return a;
  const q = [a[1], b[1]].filter(Boolean).sort()[0] || ''; const j = [a[0], b[0]].filter(x => x != null);
  return [j.length ? Math.max(...j) : null, q, a[2] || b[2] || ''];
}
function mergeJCRMaps(base, add) { const out = Object.assign({}, base); for (const k in add) out[k] = mergeJCR(out[k], add[k]); return out; }
function parseJCRExport(table) {
  const hi = table.findIndex(r => r.some(x => /^ISSN$/i.test(String(x).trim())));
  if (hi < 0) throw new Error('找不到 ISSN 欄位');
  const h = table[hi].map(x => String(x).trim());
  const ci = re => h.findIndex(x => re.test(x));
  const iI = ci(/^ISSN$/i), iE = ci(/^eISSN$/i), iJ = ci(/^\d{4}\s*JIF$|^JIF$|Impact Factor$/i), iQ = ci(/JIF Quartile|Quartile/i);
  if (iJ < 0 && iQ < 0) throw new Error('找不到 JIF 或 JIF Quartile 欄位，請確認匯出時包含這兩個欄位');
  const out = {}; let n = 0;
  for (const r of table.slice(hi + 1)) {
    const jif = iJ >= 0 ? parseFloat(r[iJ]) : NaN; const q = iQ >= 0 ? String(r[iQ] || '').trim() : '';
    const v = [isNaN(jif) ? null : jif, /^Q[1-4]$/.test(q) ? q : '', ''];
    if (v[0] == null && !v[1]) continue;
    for (const k of [r[iI], iE >= 0 ? r[iE] : '']) { const key = String(k || '').trim().toUpperCase(); if (key && key !== 'N/A') { if (!out[key]) n++; out[key] = mergeJCR(out[key], v); } }
  }
  return { map: out, n };
}

/* ---------- 審核後採計與彙總 ---------- */
function counted(row, decisions) {
  const d = decisions[row.id];
  if (d === 'yes') return true; if (d === 'no') return false;
  return row.tier <= TIER.SUSPECT || row.tier === TIER.ORG;
}
/* ---------- 貢獻順位歸屬（一篇論文只歸一位教師） ----------
   順位：通訊作者 → 相同貢獻於通訊作者 → 第一作者 → 相同貢獻於第一作者 → 第二作者 → 第三作者…
   只在「採計」的本院教師之間比較，由順位最前者取得該篇。 */
const ROLES = ['corr', 'cocorr', 'first', 'cofirst'];
const ROLE_LABEL = { corr: '通訊作者', cocorr: '相同貢獻於通訊作者', first: '第一作者', cofirst: '相同貢獻於第一作者' };
const roleLabel = (role, idx) => ROLE_LABEL[role] || `第 ${idx + 1} 作者`;
const splitNames = v => (typeof v === 'string' && v ? v.split(';').map(x => x.trim()) : []);
const abKey = n => { const m = String(n).match(/^([^,]+),\s*(.+)$/); return m ? _L(m[1]) + '|' + _L(m[2]) : _L(n) + '|'; };
/* 解析 WoS「Reprint Addresses」：'Lin, CC; Wang, XM (corresponding author), China Med Univ, Taichung, Taiwan.; Li, Y (corresponding author), …' */
function parseReprint(v) {
  const out = []; if (typeof v !== 'string' || !v.trim()) return out;
  const re = /\s*\((?:corresponding|reprint) author\)\s*,?\s*/gi; const marks = []; let m;
  while ((m = re.exec(v))) marks.push([m.index, re.lastIndex]);
  marks.forEach(([a, b], i) => {
    const prev = i ? v.slice(marks[i - 1][1], a) : v.slice(0, a);
    const cut = i ? Math.max(prev.lastIndexOf('.;') + 2, 0) : 0;      // 前一筆地址以「.;」結尾
    const names = (i && cut < 2 ? prev.slice(prev.lastIndexOf(';') + 1) : prev.slice(cut)).split(';').map(x => x.trim()).filter(Boolean);
    const rest = v.slice(b, i + 1 < marks.length ? marks[i + 1][0] : v.length); const e = rest.indexOf('.;');
    const addr = (e >= 0 ? rest.slice(0, e) : rest).trim().replace(/\.$/, '');
    names.forEach(name => out.push({ name, addr }));
  });
  return out;
}
/* 通訊作者在作者名單中的位置（依 WoS 列出順序）。ambiguous：縮寫相同且地址無法區分；unmatched：對不到作者 */
function corrAuthors(rec) {
  const rp = parseReprint(rec['Reprint Addresses']); const full = splitNames(rec['Author Full Names']); let ab = splitNames(rec['Authors']); if (ab.length !== full.length) ab = [];
  const r = { idx: [], has: rp.length > 0, ambiguous: false, unmatched: [] }; if (!rp.length) return r;
  const ad = parseAddresses(rec['Addresses']); const byName = {};
  rp.forEach(x => (byName[x.name] || (byName[x.name] = [])).push(x.addr));
  for (const name of Object.keys(byName)) {
    const k = abKey(name); const all = full.map((_, i) => i);
    let c = all.filter(i => ab[i] && abKey(ab[i]) === k);
    if (!c.length) { const f = nameForms(name); c = all.filter(i => nameForms(full[i]).some(z => f.includes(z))); }
    if (!c.length) c = all.filter(i => abbrKeys(full[i]).includes(k));
    if (c.length > 1) {                                                // 縮寫相同：用通訊地址的機構名稱區分
      const org = byName[name].map(a => a.split(',')[0].trim().toLowerCase()).filter(Boolean);
      const d = c.filter(i => (ad[full[i]] || []).some(a => org.some(o => a.toLowerCase().startsWith(o)))); if (d.length) c = d;
      if (c.length > 1) r.ambiguous = true;
    }
    if (!c.length) r.unmatched.push(name);
    c.forEach(i => { if (!r.idx.includes(i)) r.idx.push(i); });
  }
  return r;
}
/* 外部來源（OpenAlex、PubMed）的作者 → WoS 作者名單的位置。全名比對不分姓名順序、連字號與重音；對不到時改用姓氏＋名字縮寫，須唯一 */
const letters = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z]/g, '').split('').sort().join('');
function locateAuthors(names, picked, rec) {
  const full = splitNames(rec['Author Full Names']); const F = full.map(letters); const idx = [], unmatched = [];
  const toks = n => String(n).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().split(/[^a-z]+/).filter(Boolean);
  const loose = (n, f) => { const m = f.split(','); const sur = _L(m[0]), g = _L(m[1] || '')[0]; const t = toks(n); if (!sur || !g || t.length < 2) return false;
    for (let k = 1; k < t.length; k++) if ((t.slice(-k).join('') === sur && t[0][0] === g) || (t.slice(0, k).join('') === sur && t[k][0] === g)) return true; return false; };
  picked.forEach(i => { const n = names[i], k = letters(n); let c = F.map((_, j) => j).filter(j => F[j] === k);
    if (c.length !== 1 && names.length === full.length && (F[i] === k || loose(n, full[i]))) c = [i];
    if (!c.length) c = full.map((_, j) => j).filter(j => loose(n, full[j]));
    if (c.length === 1) { if (!idx.includes(c[0])) idx.push(c[0]); } else unmatched.push(n); });
  return { idx: idx.sort((a, b) => a - b), unmatched };
}
/* 相同貢獻的對象：從第一作者起連續標記者＝相同貢獻於第一作者；與通訊作者在同一連續區段者＝相同貢獻於通訊作者；其餘無法判斷 */
function equalRoles(eq, corr) {
  const E = [...new Set(eq || [])].sort((a, b) => a - b); const out = {}, unclear = []; if (E.length < 2) return { out, unclear };
  const runs = []; E.forEach(i => { const l = runs[runs.length - 1]; if (l && l[l.length - 1] === i - 1) l.push(i); else runs.push([i]); });
  runs.forEach(g => { if (g[0] === 0) g.slice(1).forEach(i => { out[i] = 'cofirst'; }); else if (g.some(i => corr.includes(i))) g.forEach(i => { if (!corr.includes(i)) out[i] = 'cocorr'; }); else unclear.push(...g); });
  return { out, unclear };
}
const roleRank = (role, idx) => { const r = ROLES.indexOf(role); return r >= 0 ? r : ROLES.length + idx; };
/* 回傳 { papers: [{ut,…,cands:[{id,tid,idx,role,src,rank}],winner,flags}], win: {rowId: cand}, role: {rowId: cand}, stat } */
function attribute(rows, records, decisions, opt) {
  opt = opt || {}; const R = {}; records.forEach(r => { const u = r['UT (Unique WOS ID)']; if (!R[u]) R[u] = r; });
  const by = new Map(); rows.forEach(r => { if (!counted(r, decisions)) return; if (!by.has(r.ut)) by.set(r.ut, []); by.get(r.ut).push(r); });
  const res = { papers: [], win: {}, role: {}, owner: {}, stat: { total: 0, withCorr: 0, multi: 0, flagged: 0, manual: 0 } };
  for (const [ut, L] of by) {
    const rec = R[ut] || {}; const ext = (opt.corr || {})[ut]; let co = corrAuthors(rec), coSrc = 'wos'; if (!co.has && ext && ext.idx.length) { co = { idx: ext.idx, has: true, ambiguous: false, unmatched: ext.unmatched || [] }; coSrc = ext.src; } const eq = equalRoles((opt.equal || {})[ut], co.idx); const flags = []; const best = {};
    L.forEach(r => {
      const idx = parseInt(r.pos) - 1; const man = (opt.roles || {})[r.id]; let role, src, ord = idx;
      const ci = co.idx.indexOf(idx);
      if (man) { role = man === 'pos' ? 'nth' : man; src = 'manual'; }
      else if (ci >= 0) { role = ci === 0 ? 'corr' : 'cocorr'; src = coSrc; ord = ci; }
      else if (eq.out[idx] === 'cocorr') { role = 'cocorr'; src = 'pubmed'; ord = 1000 + idx; }
      else if (idx === 0) { role = 'first'; src = 'order'; }
      else if (eq.out[idx]) { role = eq.out[idx]; src = 'pubmed'; }
      else { role = 'nth'; src = 'order'; }
      const c = { id: r.id, tid: r.tid, idx, role, src, ord, rank: roleRank(role, idx), wosName: r.wosName };
      const o = best[r.id]; if (!o || c.rank < o.rank || (c.rank === o.rank && c.ord < o.ord)) best[r.id] = c;
    });
    // 同順位時依 WoS 通訊作者列出順序／作者順序；仍相同者（兩位教師英文姓名相同）依名單順序並提醒
    const cands = Object.values(best).map((c, k) => [c, k]).sort((a, b) => a[0].rank - b[0].rank || a[0].ord - b[0].ord || a[1] - b[1]).map(x => x[0]);
    if (co.ambiguous) flags.push('通訊作者縮寫相同，無法確定是哪一位');
    if (co.unmatched.length) flags.push('通訊作者對不到作者名單');
    if (eq.unclear.length && cands.some(c => eq.unclear.includes(c.idx) && c.src !== 'manual')) flags.push('PubMed 標示相同貢獻，但無法判斷對象');
    if (cands.some((c, i) => cands.some((d, j) => j > i && d.idx === c.idx))) flags.push('同一作者對到多位同名教師');
    if (!co.has && ext && !cands.some(c => c.src === 'manual')) flags.push('查不到通訊作者，只依作者順序');
    else if (!co.has && cands.length > 1 && !cands.some(c => c.src === 'manual')) flags.push('沒有通訊作者資料，只依作者順序');
    const w = cands[0]; res.win[w.id] = w; res.owner[ut] = w.tid; cands.forEach(c => { res.role[c.id] = c; });
    const r0 = L[0]; res.papers.push({ ut, title: r0.title, journal: r0.journal, year: r0.year, doi: r0.doi, issn: r0.issn, eissn: r0.eissn, cands, winner: w, flags, hasCorr: co.has, asked: !!ext });
    res.stat.total++; if (co.has) { res.stat.withCorr++; res.stat[coSrc] = (res.stat[coSrc] || 0) + 1; } else if (!ext) res.stat.unasked = (res.stat.unasked || 0) + 1; if (cands.length > 1) res.stat.multi++; if (flags.length) res.stat.flagged++; if (cands.some(c => c.src === 'manual')) res.stat.manual++;
  }
  return res;
}
/* PubMed XML → [{pmid, doi, authors:[{last,ini,eq}]}]（先移除參考文獻，避免誤取被引論文的 DOI） */
function parsePubmed(xml) {
  const un = x => String(x || '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&amp;/g, '&').trim();
  return String(xml).split(/<PubmedArticle>/).slice(1).map(a => {
    a = a.replace(/<ReferenceList>[\s\S]*<\/ReferenceList>/, ''); const g = re => un((a.match(re) || [])[1]);
    const al = (a.match(/<AuthorList\b[\s\S]*?<\/AuthorList>/) || [''])[0];
    const authors = (al.match(/<Author\b[\s\S]*?<\/Author>/g) || []).filter(x => /<LastName>/.test(x)).map(x => ({ last: un((x.match(/<LastName>([^<]*)/) || [])[1]), ini: un((x.match(/<Initials>([^<]*)/) || [])[1]), fore: un((x.match(/<ForeName>([^<]*)/) || [])[1]), mail: /<Affiliation>[^<]*@/.test(x), eq: /^<Author\b[^>]*EqualContrib="Y"/.test(x) }));
    return { pmid: g(/<PMID[^>]*>(\d+)/), pmc: g(/<ArticleId IdType="pmc">PMC(\d+)/), doi: (g(/<ELocationID[^>]*EIdType="doi"[^>]*>([^<]*)/) || g(/<ArticleId IdType="doi">([^<]*)/)).toLowerCase(), authors };
  });
}
/* PubMed 的相同貢獻作者 → WoS 作者名單的位置 */
function equalIndexes(pm, rec) {
  const full = splitNames(rec['Author Full Names']); const sur = full.map(f => _L(f.split(',')[0])); const out = [];
  pm.authors.forEach((a, i) => { if (!a.eq) return; const l = _L(a.last);
    if (pm.authors.length === full.length && sur[i] === l) return out.push(i);
    let c = sur.map((x, k) => k).filter(k => sur[k] === l); if (c.length > 1) c = c.filter(k => abbrKeys(full[k]).some(z => z.split('|')[1][0] === _L(a.ini)[0])); if (c.length === 1) out.push(c[0]); });
  return [...new Set(out)];
}

function summarize(teachers, rows, decisions, jcr, attr) {
  const by = {}; rows.forEach(r => (by[r.tid] || (by[r.tid] = [])).push(r));
  return teachers.filter(t => t.include).map(t => {
    const L = by[t.id] || []; const seen = new Set(); const u = [];
    L.filter(r => counted(r, decisions)).forEach(r => { if (!seen.has(r.ut)) { seen.add(r.ut); u.push(r); } });
    const joined = u.length; if (attr) { const k = u.filter(r => attr.win[r.id]); u.length = 0; u.push(...k); }
    const rc = x => u.filter(r => attr.win[r.id].role === x).length;
    const q = u.map(r => (jcrLookup(r, jcr) || [null, ''])[1]);
    const jif = u.map(r => (jcrLookup(r, jcr) || [null])[0]).filter(x => x != null);
    const cnt = k => q.filter(x => x === k).length;
    const rec = { '系所/學科': t.dept, '職稱': t.title, '中文姓名': t.zh, '英文姓名': t.en,
      '採計篇數': u.length,
      ...(attr ? { '通訊': rc('corr'), '同貢獻通訊': rc('cocorr'), '第一': rc('first'), '同貢獻第一': rc('cofirst'), '其他順位': rc('nth'), '參與篇數': joined } : {}),
      '其中確定掛本校': u.filter(r => r.tier === TIER.YES && decisions[r.id] !== 'yes').length,
      '其中機構相符(API)': u.filter(r => r.tier === TIER.ORG && decisions[r.id] !== 'yes').length,
      '其中人工確認': u.filter(r => decisions[r.id] === 'yes').length,
      '其中疑似漏掛未審': u.filter(r => r.tier === TIER.SUSPECT && !decisions[r.id]).length,
      Q1: cnt('Q1'), Q2: cnt('Q2'), Q3: cnt('Q3'), Q4: cnt('Q4'), '無分區/查無': q.filter(x => !x).length,
      'Q1+Q2占比': u.length ? Math.round((cnt('Q1') + cnt('Q2')) / u.length * 100) + '%' : '',
      '平均JIF': jif.length ? Math.round(jif.reduce((a, b) => a + b, 0) / jif.length * 100) / 100 : '',
      '最高JIF': jif.length ? Math.max(...jif) : '',
      'JIF總和': jif.length ? Math.round(jif.reduce((a, b) => a + b, 0) * 10) / 10 : '',
      '未採計(同名/排除)': L.filter(r => !counted(r, decisions)).length,
      '待審核': L.filter(r => (r.tier === TIER.SUSPECT || r.tier === TIER.UNKNOWN) && !decisions[r.id]).length };
    Object.defineProperty(rec, 'tid', { value: t.id, enumerable: false });
    return rec;
  });
}

/* ---------- 名單匯入 ---------- */
function rosterFromTable(table) {
  const hi = table.findIndex(r => r.some(x => /中文姓名|姓名/.test(String(x))));
  if (hi < 0) throw new Error('名單需要「中文姓名」欄位（可下載範本）');
  const h = table[hi].map(x => String(x || '').trim());
  const ci = (...res) => { for (const re of res) { const i = h.findIndex(x => re.test(x)); if (i >= 0) return i; } return -1; };
  const iZ = ci(/^中文姓名$/, /姓名/), iE = ci(/英文/), iD = ci(/系所|學科|單位|系/), iT = ci(/職稱|職務/), iC = ci(/學院/), iN = ci(/備註/), iConf = ci(/可信度|信心/), iA = ci(/其他英文|別名|alias/i);
  const out = [];
  table.slice(hi + 1).forEach((r, k) => {
    const zh = String(r[iZ] || '').trim(); if (!zh) return;
    const conf = iConf >= 0 ? String(r[iConf] || '') : '';
    const en = iE >= 0 ? String(r[iE] || '').trim() : '';
    out.push({ id: 't' + (k + 1), college: iC >= 0 ? String(r[iC] || '') : '', dept: iD >= 0 ? String(r[iD] || '') : '', title: iT >= 0 ? String(r[iT] || '') : '', zh, en, alias: iA >= 0 ? String(r[iA] || '').trim() : '', note: iN >= 0 ? String(r[iN] || '') : '', conf, include: !!en && !/^低/.test(conf) });
  });
  if (iC < 0 && out.length) {   // 沒有「學院」欄、單位名稱前面帶學院名時（如「醫學院生物醫學研究所」），拆出學院
    const ok = out.map(t => t.dept.match(/^(.{1,12}?學院)(.+)$/)).filter(Boolean); const c = ok.length ? ok[0][1] : '';
    if (c && ok.filter(m => m[1] === c).length >= out.length * 0.9) out.forEach(t => { if (t.dept.startsWith(c) && t.dept.length > c.length) { t.college = c; t.dept = t.dept.slice(c.length); } });
  }
  return out;
}


/* ---------- WoS Starter API ---------- */
const API_BASE = 'https://api.clarivate.com/apis/wos-starter/v2/documents';
function buildApiQueries(teachers, opt) {
  const q = buildQueries(teachers, Object.assign({}, opt, { groupSize: opt.apiGroupSize || 20, maxLen: 2600 }));
  const og = String(opt.apiOrg || '').trim();
  if (!og) return q;
  return q.map(x => Object.assign({}, x, { query: x.query.replace(/ AND PY=/, ` AND OG=("${og.replace(/"/g, '')}") AND PY=`) }));
}
function shQuote(s) { return "'" + String(s).replace(/'/g, "'\\''") + "'"; }
function psQuote(s) { return "'" + String(s).replace(/'/g, "''") + "'"; }
function apiScriptMac(qs, opt) {
  const out = `WoS_API結果_${opt.college}_${opt.year}.txt`;
  return `#!/bin/bash
# 教師論文盤點工具：WoS Starter API 取得程式（Mac）
# 使用方式：開啟「終端機」，輸入 bash 加一個空格，把本檔拖進視窗，按 Return。
cd "$(dirname "$0")" || exit 1
OUT=${shQuote(out)}
EDITION=${shQuote(opt.edition || '')}
QUERIES=(
${qs.map(q => '  ' + shQuote(q.query)).join('\n')}
)
echo ""
echo "WoS Starter API 資料取得（共 \${#QUERIES[@]} 組檢索）"
echo "API Key 只用於本次執行，不會被儲存。"
if [ -n "$WOS_API_KEY" ]; then KEY="$WOS_API_KEY"; else read -rsp "請貼上 API Key 後按 Return（輸入時不會顯示）：" KEY; echo ""; fi
KEY="$(printf '%s' "$KEY" | tr -d '[:space:]')"
[ -z "$KEY" ] && { echo "未輸入 API Key，已結束。"; exit 1; }
echo "正在確認 API Key（長度 \${#KEY} 字元）…"
API=""
for V in v2 v1; do
  T="\${WOS_API_ROOT:-https://api.clarivate.com/apis/wos-starter}/$V/documents"
  c=$(curl -s -o /dev/null -w '%{http_code}' --get "$T" -H "X-ApiKey: $KEY" --data-urlencode "q=PY=2020" --data-urlencode "limit=1")
  echo "  $V：HTTP $c"
  if [ "$c" = "200" ]; then API="$T"; break; fi
  LAST="$c"
done
if [ -z "$API" ]; then
  echo ""
  case "$LAST" in
    401) echo "API Key 未被接受（401 Unauthorized）。請確認："
         echo "  1. 貼上的是 Application 頁面中的「API Key」，不是 Application ID、Client ID 或 Client Secret。"
         echo "  2. Web of Science Starter API 的訂閱狀態為 Approved／Active（Pending 表示仍在審核）。"
         echo "  3. 剛核准的 Key 可能需要數分鐘後才生效。"
         echo "  查看位置：developer.clarivate.com → 右上角帳號 → Applications → 您的 Application。";;
    403) echo "此 API Key 沒有 Starter API 的使用權限（403）。請確認已訂閱 Web of Science Starter API 並通過審核。";;
    000) echo "無法連線至 Clarivate（網路錯誤）。請確認網路連線，或改用其他網路再試。";;
    *)   echo "API 回應 HTTP $LAST，請將此訊息提供給維護人員。";;
  esac
  exit 1
fi
echo "API Key 確認通過，開始取得資料。"
echo ""
: > "$OUT"
n=0
i=0
for Q in "\${QUERIES[@]}"; do
  i=$((i+1)); page=1; total=0
  while true; do
    if [ -n "$EDITION" ]; then
      resp=$(curl -sS -w $'\\n%{http_code}' --get "$API" -H "X-ApiKey: $KEY" --data-urlencode "q=$Q" --data-urlencode "limit=50" --data-urlencode "page=$page" --data-urlencode "edition=$EDITION")
    else
      resp=$(curl -sS -w $'\\n%{http_code}' --get "$API" -H "X-ApiKey: $KEY" --data-urlencode "q=$Q" --data-urlencode "limit=50" --data-urlencode "page=$page")
    fi
    code="\${resp##*$'\\n'}"; body="\${resp%$'\\n'*}"
    if [ "$code" = "429" ]; then echo "  請求太頻繁，等待 5 秒後重試…"; sleep 5; continue; fi
    if [ "$code" != "200" ]; then echo ""; echo "第 $i 組第 $page 頁失敗（HTTP $code）："; printf '%s\\n' "$body" | head -c 400; echo ""; echo "已取得的資料仍保存在 $OUT。"; exit 1; fi
    printf '%s\\n---PAGE---\\n' "$body" >> "$OUT"
    total=$(printf '%s' "$body" | grep -o '"total" *: *[0-9]*' | head -1 | grep -o '[0-9]*$'); total=\${total:-0}
    echo "  第 $i 組：第 $page 頁完成（本組共 $total 篇）"
    n=$((n+1))
    if [ $((page * 50)) -ge "$total" ]; then break; fi
    page=$((page+1)); sleep 1
  done
  sleep 1
done
echo ""
echo "完成，共 $n 次請求。請將「$OUT」拖回教師論文盤點工具的「WoS 資料」步驟。"
`;
}
function apiScriptWin(qs, opt) {
  const out = `WoS_API結果_${opt.college}_${opt.year}.txt`;
  return `# 教師論文盤點工具：WoS Starter API 取得程式（Windows）
# 使用方式：在本檔按右鍵 →「用 PowerShell 執行」。
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
Set-Location -LiteralPath $PSScriptRoot
$out = Join-Path $PSScriptRoot ${psQuote(out)}
$edition = ${psQuote(opt.edition || '')}
$queries = @(
${qs.map(q => '  ' + psQuote(q.query)).join(",\n")}
)
Write-Host ""
Write-Host "WoS Starter API 資料取得（共 $($queries.Count) 組檢索）"
Write-Host "API Key 只用於本次執行，不會被儲存。"
$sec = Read-Host "請貼上 API Key 後按 Enter（輸入時不會顯示）" -AsSecureString
$key = [Runtime.InteropServices.Marshal]::PtrToStringAuto([Runtime.InteropServices.Marshal]::SecureStringToBSTR($sec))
$key = ($key -replace '\s', '')
if (-not $key) { Write-Host "未輸入 API Key，已結束。"; Read-Host "按 Enter 關閉"; exit 1 }
Write-Host "正在確認 API Key（長度 $($key.Length) 字元）…"
$api = $null; $last = 0
foreach ($v in @('v2', 'v1')) {
  $t = "https://api.clarivate.com/apis/wos-starter/$v/documents"
  try { $null = Invoke-WebRequest -Uri ($t + '?q=PY%3D2020&limit=1') -Headers @{ 'X-ApiKey' = $key } -UseBasicParsing; Write-Host "  $($v)：HTTP 200"; $api = $t; break }
  catch { $last = 0; try { $last = [int]$_.Exception.Response.StatusCode } catch {}; Write-Host "  $($v)：HTTP $last" }
}
if (-not $api) {
  Write-Host ""
  switch ($last) {
    401 { Write-Host "API Key 未被接受（401 Unauthorized）。請確認："
          Write-Host "  1. 貼上的是 Application 頁面中的「API Key」，不是 Application ID、Client ID 或 Client Secret。"
          Write-Host "  2. Web of Science Starter API 的訂閱狀態為 Approved／Active（Pending 表示仍在審核）。"
          Write-Host "  3. 剛核准的 Key 可能需要數分鐘後才生效。"
          Write-Host "  查看位置：developer.clarivate.com → 右上角帳號 → Applications → 您的 Application。" }
    403 { Write-Host "此 API Key 沒有 Starter API 的使用權限（403）。請確認已訂閱 Web of Science Starter API 並通過審核。" }
    0   { Write-Host "無法連線至 Clarivate（網路錯誤）。請確認網路連線，或改用其他網路再試。" }
    default { Write-Host "API 回應 HTTP $last，請將此訊息提供給維護人員。" }
  }
  Read-Host "按 Enter 關閉"; exit 1
}
Write-Host "API Key 確認通過，開始取得資料。"; Write-Host ""
[IO.File]::WriteAllText($out, '', (New-Object Text.UTF8Encoding $false))
$n = 0; $i = 0
foreach ($q in $queries) {
  $i++; $page = 1; $total = 0
  while ($true) {
    $u = $api + "?q=" + [uri]::EscapeDataString($q) + "&limit=50&page=$page"
    if ($edition) { $u += "&edition=" + [uri]::EscapeDataString($edition) }
    try { $r = Invoke-WebRequest -Uri $u -Headers @{ 'X-ApiKey' = $key } -UseBasicParsing }
    catch {
      $code = 0; try { $code = [int]$_.Exception.Response.StatusCode } catch {}
      if ($code -eq 429) { Write-Host "  請求太頻繁，等待 5 秒後重試…"; Start-Sleep 5; continue }
      Write-Host ""; Write-Host "第 $i 組第 $page 頁失敗（HTTP $code）：$($_.Exception.Message)"
      Write-Host "已取得的資料仍保存在 $out。"; Read-Host "按 Enter 關閉"; exit 1
    }
    $content = [Text.Encoding]::UTF8.GetString($r.RawContentStream.ToArray())
    [IO.File]::AppendAllText($out, $content + "\`n---PAGE---\`n", (New-Object Text.UTF8Encoding $false))
    $total = [int](($content | ConvertFrom-Json).metadata.total)
    Write-Host "  第 $i 組：第 $page 頁完成（本組共 $total 篇）"
    $n++
    if (($page * 50) -ge $total) { break }
    $page++; Start-Sleep -Seconds 1
  }
  Start-Sleep -Seconds 1
}
Write-Host ""
Write-Host "完成，共 $n 次請求。請將「$out」拖回教師論文盤點工具的「WoS 資料」步驟。"
Read-Host "按 Enter 關閉"
`;
}
/* 解析 API 結果檔 → 與 wosRecords 相同格式（無地址；_org 表示檢索已含機構條件） */
function parseApiResult(text, orgFiltered) {
  const chunks = text.split(/\r?\n---PAGE---\r?\n?/).map(s => s.trim()).filter(Boolean);
  const recs = []; let pages = 0, total = 0;
  for (const ch of chunks) {
    let j; try { j = JSON.parse(ch); } catch (e) { continue; }
    if (!j || !Array.isArray(j.hits)) continue; pages++;
    if (j.metadata && j.metadata.page === 1) total += j.metadata.total || 0;
    for (const h of j.hits) {
      const s = h.source || {}, id = h.identifiers || {}, au = (h.names && h.names.authors) || [];
      recs.push({ 'UT (Unique WOS ID)': h.uid, 'Author Full Names': au.map(a => a.displayName || a.wosStandard || '').join('; '), 'Addresses': '',
        'Article Title': h.title || '', 'Source Title': s.sourceTitle || '', 'Document Type': (h.types || []).join('; '), 'Publication Year': s.publishYear || '',
        'ISSN': id.issn || '', 'eISSN': id.eissn || '', 'DOI': id.doi || '', 'Pubmed Id': String(id.pmid || '').replace(/\D/g, ''), _org: !!orgFiltered });
    }
  }
  if (!pages) throw new Error('看不出是 WoS API 結果檔');
  return { records: recs, pages, total };
}

// 彙總表排序：dept＝系所→篇數；papers＝論文數多→少；q12＝Q1+Q2 占比高→低（無論文者排最後）
/* 不重複論文的分區統計：一篇論文只算一次（多位本院教師共同發表也只算一次），故 Q1+Q2 必然 ≤ 總數 */
function paperQuartiles(rows, decisions, jcr) {
  const seen = new Set(); const o = { total: 0, Q1: 0, Q2: 0, Q3: 0, Q4: 0, none: 0, q12: 0, q12pct: '' };
  rows.filter(r => counted(r, decisions)).forEach(r => {
    if (seen.has(r.ut)) return; seen.add(r.ut); o.total++;
    const q = (jcrLookup(r, jcr) || [null, ''])[1];
    if (q === 'Q1' || q === 'Q2' || q === 'Q3' || q === 'Q4') o[q]++; else o.none++;
  });
  o.q12 = o.Q1 + o.Q2; o.q12pct = o.total ? Math.round(o.q12 / o.total * 100) + '%' : '';
  return o;
}

function sortSummary(sum, mode) {
  const cmp = (a, b) => String(a['系所/學科']).localeCompare(String(b['系所/學科'])) || b['採計篇數'] - a['採計篇數'] || String(a['中文姓名']).localeCompare(String(b['中文姓名']));
  const pct = s => (s['採計篇數'] ? (s.Q1 + s.Q2) / s['採計篇數'] : -1);
  const f = mode === 'papers' ? (a, b) => b['採計篇數'] - a['採計篇數'] || cmp(a, b)
    : mode === 'q12' ? (a, b) => pct(b) - pct(a) || b['採計篇數'] - a['採計篇數'] || cmp(a, b) : cmp;
  return sum.slice().sort(f);
}

Object.assign(C, { buildApiQueries, apiScriptMac, apiScriptWin, parseApiResult, API_BASE, readCFB, readXLS, readXLSX, readTable, parseDelimited, decodeText, toCSV, wosRecords, expectedFromFilename, REQUIRED,
  ROLES, locateAuthors, parseEnglishName, nameVariants, teacherNames, teacherVariants, abbrKeys, findSuspects, zeroCheckList, pubmedLink, nameForms, nameKey, buildQueries, parseAddresses, matchPapers, TIER, TIER_LABEL, jcrLookup, parseJCRExport, counted, ROLES, roleLabel, parseReprint, corrAuthors, equalRoles, attribute, parsePubmed, equalIndexes, summarize, paperQuartiles, sortSummary, mergeJCR, mergeJCRMaps, rosterFromTable });
if (typeof module !== 'undefined') module.exports = C; else root.Core = C;
})(typeof window !== 'undefined' ? window : globalThis);
