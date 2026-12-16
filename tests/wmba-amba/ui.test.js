'use strict';
// Page-level tests for Tool 03 (apps/wmba-amba/index.html), run in jsdom.
//  • the page loads and wires up (Category dropdown, no Transcript Format UI)
//  • the Excel report is the same workbook Tool 01 builds (same sheets, columns)
//  • end to end: real pdf.js extraction of synthetic marksheet PDFs → checks → report
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');
const F = require('./fixtures.js');

const ROOT = path.join(__dirname, '..', '..');
const TOOL1 = path.join(ROOT, 'apps/allinone/index.html');
const TOOL3 = path.join(ROOT, 'apps/wmba-amba/index.html');
const CORE = path.join(ROOT, 'apps/wmba-amba/core.js');
const pdfjs = require('pdfjs-dist/legacy/build/pdf.js');

// A recording stand-in for ExcelJS: keeps every sheet name, row value and fill.
function fakeExcelJS(log) {
  class Cell { constructor() { this.fill = null; this.font = null; } }
  class Row {
    constructor(values) { this.values = values; this.cells = []; this.number = 0; }
    getCell(i) { return (this.cells[i] = this.cells[i] || new Cell()); }
    eachCell(fn) { this.values.forEach((_, i) => fn(this.getCell(i + 1), i + 1)); }
  }
  class Sheet {
    constructor(name) { this.name = name; this.rows = []; this.columns = []; this.views = []; }
    addRow(v) { const r = new Row(v); r.number = this.rows.length + 1; this.rows.push(r); return r; }
    getRow(n) { return this.rows[n - 1] || this.addRow([]); }
    get lastRow() { return this.rows[this.rows.length - 1]; }
  }
  return { Workbook: class {
    constructor() { this.sheets = []; log.push(this); this.xlsx = { writeBuffer: async () => new Uint8Array(1) }; }
    addWorksheet(n) { const s = new Sheet(n); this.sheets.push(s); return s; }
  } };
}

function load(file, extra) {
  const log = [];
  const dom = new JSDOM(fs.readFileSync(file, 'utf8'), {
    runScripts: 'dangerously', url: 'https://example.test/app/',
    beforeParse(w) {
      w.pdfjsLib = Object.assign({ GlobalWorkerOptions: {} }, extra && extra.pdfjs || {});
      w.XLSX = { read() {}, utils: { sheet_to_json() { return []; } } };
      w.ExcelJS = fakeExcelJS(log);
      w.URL.createObjectURL = () => 'blob:x'; w.URL.revokeObjectURL = () => {};
      w.alert = () => {}; w.confirm = () => true;
      // core.js is a separate <script src>, which jsdom does not fetch here.
      if (file === TOOL3) w.eval(fs.readFileSync(CORE, 'utf8'));
    },
  });
  const w = dom.window;
  w.eval('loadFaceEngine=()=>Promise.resolve(null)');   // no OpenCV download in tests
  return { dom, w, log };
}
const close = d => { try { d.window.close(); } catch (_) {} };

function fakeResult() {
  // One representative row in every collection the report reads.
  const reg = '250122800001', nm = 'Test Student';
  return {
    allFlags: [{ reg, nm, cat: 'Grade Mismatch', sec: 'MCL639', field: 'Grade', pv: 'A', tv: 'A+', sev: 'Major', note: '' }],
    allComps: [{ reg, nm, sec: 'MCL639', field: 'Grade', pv: 'A', tv: 'A+', st: 'MISMATCH' }],
    allSubj: [{ reg, code: 'MCL639', pdfName: 'X', trName: 'X', status: 'Exact', note: '' }],
    allSubjCode: [{ reg, pdfName: 'X', trName: 'X', pdfCode: 'MCL639 [T]', trCode: 'MCL639 (T)', status: 'Exact', note: '' }],
    allSelf: [
      { reg, nm, check: 'SGPA', scope: 'Total', formula: 'f', pdfVal: 5.8, computed: 5.8, result: 'OK' },
      { reg, nm, check: 'Student Photo', scope: 'Document', formula: 'f', pdfVal: 'p', computed: 'p', result: 'OK', photoFound: true, photoPixel: null, photoFace: null, photoNote: '' },
      { reg, nm, check: 'Data Filled', scope: 'Category', formula: 'f', pdfVal: 'AMBA', computed: 'data present', result: 'OK', note: '' }],
    status: [{ reg, namePdf: nm, nameTr: nm, status: 'FLAGGED', nflags: 1 }],
    unreadable: [{ file: 'a.pdf', reason: 'x' }], extraPdf: [], extraTr: [],
    rawPdf: [{ serial: 1, file: 'a.pdf', rec: { reg, name: nm, subjects: [{ code: 'MCL639', name: 'X', credit: '3-0-0' }] } }],
    rawTr: [{ serial: 1, tr: { reg, name: nm, subjects: [{ code: 'MCL639', name: 'X', credit: '3-0-0' }] } }],
    allDup: [], allF4: [{ reg, nm, token: 'MCL639 [T]', name: 'X', shape: 'OK', creditPrinted: '3', derivedTPPR: '3-0-0', trTPPR: '3-0-0', expSfx: '[T]', sfxResult: 'OK', trCreditNum: '3', credResult: 'OK', note: '' }],
    processed: 1, matchedCount: 1, pdfTotal: 1, sheetAdvice: null,
  };
}
async function workbookOf(file) {
  const { dom, w, log } = load(file);
  w.eval('askXlsxName=()=>Promise.resolve("report")');
  w.eval('RESULT=' + JSON.stringify(fakeResult()));
  await w.eval('download()');
  close(dom);
  const wb = log[log.length - 1];
  // JSON round-trip: each jsdom window is its own realm (own Array prototype).
  return JSON.parse(JSON.stringify(wb.sheets.map(s => ({ name: s.name, header: s.rows[0] && s.rows[0].values, widths: s.columns.map(c => c.width),
    rows: s.rows.map(r => r.values), fills: s.rows.map(r => r.cells.map(c => c && c.fill && c.fill.fgColor && c.fill.fgColor.argb)) }))));
}

// ---------------------------------------------------------------- page wiring
test('Tool 03 page loads without script errors and offers the Category dropdown', () => {
  const errors = [];
  const { dom, w } = load(TOOL3);
  w.addEventListener('error', e => errors.push(e.message));
  const opts = [...w.document.querySelectorAll('#catSel option')].map(o => o.value);
  assert.deepEqual(opts, ['', 'Work Integrated', 'AMBA']);
  assert.equal(w.document.querySelector('#tFmtDD'), null, 'no Transcript Format control');
  assert.ok(w.document.querySelector('#trInput'), 'Step 1 TR upload is present');
  assert.ok(w.document.querySelector('#trFmtSel'), 'Step 1 TR Format selector is present');
  assert.ok(w.document.querySelector('#psSel'), 'Step 1 Program Structure selector is present');
  assert.deepEqual(errors, []);
  close(dom);
});

test('Run stays disabled until a Category is chosen', () => {
  const { dom, w } = load(TOOL3);
  w.eval(`TR=${JSON.stringify(W_TR())};PDF_FILES=[{name:'a.pdf'}];refreshHint();`);
  assert.equal(w.document.querySelector('#runBtn').disabled, true);
  const sel = w.document.querySelector('#catSel');
  sel.value = 'AMBA'; sel.dispatchEvent(new w.Event('change'));
  assert.equal(w.document.querySelector('#runBtn').disabled, false);
  assert.match(w.document.querySelector('#hint').textContent, /AMBA/);
  close(dom);
});
function W_TR() { return require(CORE).parseTR(F.makeTR([F.GOOD_STUDENT])); }

// ---------------------------------------------------------------- Excel parity with Tool 01
test('Excel export code is identical to Tool 01', () => {
  const grab = f => { const s = fs.readFileSync(f, 'utf8'); const a = s.indexOf('async function download(){'); const b = s.indexOf('function renderHistory(){');
    assert.ok(a > 0 && b > a); return s.slice(a, b); };
  assert.equal(grab(TOOL3), grab(TOOL1));
});

test('Excel report has the same sheets, columns, rows and colours as Tool 01', async () => {
  const t1 = await workbookOf(TOOL1), t3 = await workbookOf(TOOL3);
  assert.deepEqual(t3.map(s => s.name), t1.map(s => s.name));
  assert.deepEqual(t3, t1);
  assert.deepEqual(t3.map(s => s.name), ['Summary', 'Student Status', 'Discrepancy Report', 'Field Comparison', 'PDF Self-Check',
    'Document Integrity', 'Photo Face Detection', 'TruScholar Data Verification', 'Missing & Extra', 'Subject Mapping',
    'Subject Code Mapping', 'Duplicate Detection', 'Sem-1 Code Format (F4)', 'PDF Extracted Data', 'TR Extracted Data', 'Unreadable PDFs']);
});

// ---------------------------------------------------------------- end to end
test('end to end: two marksheet PDFs + TR → results and report', async () => {
  const { dom, w, log } = load(TOOL3, { pdfjs: { getDocument: (o) => pdfjs.getDocument(Object.assign({}, o, { verbosity: 0 })), OPS: pdfjs.OPS } });
  const second = Object.assign({}, F.GOOD_STUDENT, { name: 'Second Student', reg: 250122800002 });
  const third = Object.assign({}, F.GOOD_STUDENT, { name: 'No Pdf Student', reg: 250122800003 });
  w.eval(`TR=${JSON.stringify(require(CORE).parseTR(F.makeTR([F.GOOD_STUDENT, second, third])))};`);
  const file = n => { const b = fs.readFileSync(path.join(__dirname, 'fixtures', n)); return { name: n, arrayBuffer: async () => b.buffer.slice(b.byteOffset, b.byteOffset + b.length) }; };
  w.PDF_FILES_IN = [file('wmba-clean.pdf'), file('wmba-defects.pdf')];
  w.eval("PDF_FILES=window.PDF_FILES_IN; CATEGORY='Work Integrated';");
  await w.eval('run()');
  const R = JSON.parse(w.eval('JSON.stringify(RESULT)'));

  assert.equal(R.processed, 2);
  assert.deepEqual(R.unreadable, []);
  assert.deepEqual(R.extraTr.map(t => t.reg), ['250122800003']);
  const byReg = reg => R.allFlags.filter(f => f.reg === reg && f.sev !== 'Info');
  // clean marksheet: only the photo is missing (the synthetic PDF has none)
  assert.deepEqual(byReg('250122800001').map(f => f.cat), ['Missing Photo']);
  // defects marksheet: swapped credit points and the wrong bracket are reported
  const bad = byReg('250122800002').map(f => f.cat);
  assert.equal(bad.filter(c => c === 'Credit Point Mismatch').length, 2);
  assert.ok(bad.includes('Course Code Suffix Mismatch'));
  assert.ok(bad.includes('Credit Structure Mismatch'));
  assert.equal(R.allSelf.filter(s => s.reg === '250122800002' && s.check === 'Credit Points' && s.result === 'ERROR').length, 2);
  assert.equal(R.allF4.length, 10);
  assert.ok(w.document.querySelector('#tabs').textContent.includes('Discrepancy Report'));

  // and the report downloads with Tool 01's sheets
  w.eval('askXlsxName=()=>Promise.resolve("e2e")');
  await w.eval('download()');
  const wb = log[log.length - 1];
  assert.equal(wb.sheets.find(s => s.name === 'Sem-1 Code Format (F4)').rows.length, 11);
  assert.equal(wb.sheets.find(s => s.name === 'Student Status').rows.length, 3);
  close(dom);
});
