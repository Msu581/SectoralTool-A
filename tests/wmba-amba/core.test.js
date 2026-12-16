'use strict';
// Unit tests for Tool 03 — WMBA / AMBA marksheet verification core.
// Run with:  npm test      (or: node --test tests/)
const test = require('node:test');
const assert = require('node:assert/strict');
const W = require('../../apps/wmba-amba/core.js');
const F = require('./fixtures.js');

const parsedTR = (students) => W.parseTR(F.makeTR(students || [F.GOOD_STUDENT]));
const goodTR = () => parsedTR().students[W.regKey('250122800001')];
const goodRec = (over) => W.parseMarksheet(F.marksheetLines(over));
const cats = flags => flags.map(f => f.cat);

// ---------------------------------------------------------------- constants
test('category options are Work Integrated and AMBA', () => {
  assert.deepEqual(W.CATEGORIES, ['Work Integrated', 'AMBA']);
});

// ---------------------------------------------------------------- course code
test('splitTrCode separates the TR code from its (T)/(P)/(PR) suffix', () => {
  assert.deepEqual(W.splitTrCode('MCL524 (T)'), { base: 'MCL524', sfx: 'T' });
  assert.deepEqual(W.splitTrCode('MCP405 (PR)'), { base: 'MCP405', sfx: 'PR' });
  assert.deepEqual(W.splitTrCode('MCP402 [P]'), { base: 'MCP402', sfx: 'P' });
  assert.deepEqual(W.splitTrCode('mcl524'), { base: 'MCL524', sfx: '' });
  assert.deepEqual(W.splitTrCode(''), { base: '', sfx: '' });
});

test('codeShape accepts exactly AAA999 [T|P|PR]', () => {
  for (const ok of ['MCL639 [T]', 'MCP403 [P]', 'MCP407 [PR]']) assert.equal(W.codeShape(ok).exact, true, ok);
});

test('codeShape rejects every malformed course code with a reason', () => {
  const bad = {
    'MCL 639 [T]': /no space inside the course code/,
    'MCL639[T]': /exactly one space/,
    'MC639 [T]': /3 letters \+ 3 digits/,
    'MCL6390 [T]': /3 letters \+ 3 digits/,
    'MCL639 [X]': /only T, P or PR/,
    'MCL639 [t]': /upper-case/,
    'mcl639 [T]': /upper-case/,
    'MCL639 [ T ]': /no spaces are allowed inside the brackets/,
  };
  for (const [tok, why] of Object.entries(bad)) {
    const r = W.codeShape(tok);
    assert.equal(r.exact, false, tok);
    assert.match(r.note, why, tok);
  }
});

test('T-P-PR <-> bracket conversion (T = x-0-0, P = 0-x-0, PR = 0-0-x)', () => {
  assert.equal(W.sfxToTPPR('T', 3), '3-0-0');
  assert.equal(W.sfxToTPPR('P', 4), '0-4-0');
  assert.equal(W.sfxToTPPR('PR', 10), '0-0-10');
  assert.equal(W.tpprToSfx('3-0-0'), 'T');
  assert.equal(W.tpprToSfx('0-3-0'), 'P');
  assert.equal(W.tpprToSfx('0-0-8'), 'PR');
  assert.equal(W.tpprToSfx('2-1-0'), null);
});

// ---------------------------------------------------------------- TR parsing
test('parseTR reads the WMBA TR layout', () => {
  const tr = parsedTR();
  assert.equal(tr.subjectCount, 5);
  const s = tr.students['250122800001'];
  assert.ok(s, 'student found by reg no.');
  assert.equal(s.name, 'Test Student');
  assert.equal(s.totalCp, 134);
  assert.equal(s.sgpa, 5.8);
  assert.equal(s.remark, 'P');
  const first = s.subjects[0];
  assert.equal(first.code, 'MCL639');            // suffix stripped for pairing
  assert.equal(first.codeRaw, 'MCL639 (T)');
  assert.equal(first.codeSfx, 'T');
  assert.equal(first.credit, '3-0-0');
  assert.equal(first.creditNum, '3');
  assert.equal(first.grade, 'A+');
  assert.equal(first.gp, 9);
  assert.equal(first.cp, 27);
  const ojt = s.subjects[4];
  assert.equal(ojt.code, 'MCP407');
  assert.equal(ojt.codeSfx, 'PR');
  assert.equal(ojt.credit, '0-0-10');
});

test('parseTR ignores a Program Structure sheet (no numeric reg. nos.)', () => {
  const tr = W.parseTR(F.PROGRAM_STRUCTURE_ROWS);
  assert.equal(Object.keys(tr.students).length, 0);
});

test('buildProgramStructure reads Sub Code / Course Type / Credit Structure columns', () => {
  const ps = W.buildProgramStructure([{ sheet: 'Program Structure', rows: F.PROGRAM_STRUCTURE_ROWS }], 'Program Structure');
  assert.ok(ps);
  assert.equal(ps.map.MCL524, '3-0-0');
  assert.equal(ps.map.MCP402, '0-4-0');
  assert.equal(ps.map.MCP405, '0-0-10');
  assert.equal(ps.count, 3);   // the totals row is skipped
});

// ---------------------------------------------------------------- marksheet parsing
test('parseMarksheet reads the identity block', () => {
  const r = goodRec();
  assert.equal(r.name, 'Test Student');
  assert.equal(r.reg, '250122800001');
  assert.equal(r.category, 'Work Integrated');
  assert.equal(r.school, 'SCHOOL OF MANAGEMENT AND COMMERCE');
  assert.equal(r.program, 'Master of Business Administration');
  assert.equal(r.spec, 'Marketing');
  assert.equal(r.sem, 'Fourth Semester');
  assert.equal(r.session, 'Jan - June 2026 Assessment');
  assert.equal(r.pubDate, '10/06/2026');
});

test('parseMarksheet reads every subject row', () => {
  const r = goodRec();
  assert.equal(r.subjects.length, 5);
  const [t, , , p, pr] = r.subjects;
  assert.equal(t.code, 'MCL639');
  assert.equal(t.name, 'Consumer Behaviour and Market Research');
  assert.equal(t.creditPrinted, '3');
  assert.equal(t.credit, '3-0-0');               // derived from [T] + 3
  assert.equal(t.grade, 'A+'); assert.equal(t.gp, 9); assert.equal(t.cp, 27);
  assert.equal(t.cc.sfx, 'T'); assert.equal(t.cc.exact, true);
  assert.equal(p.name, 'Live Project - 2');      // number in the name is not taken as credit
  assert.equal(p.creditPrinted, '4'); assert.equal(p.credit, '0-4-0');
  assert.equal(pr.name, 'On the Job Training – 4');
  assert.equal(pr.creditPrinted, '10'); assert.equal(pr.credit, '0-0-10');
  assert.equal(pr.cc.sfx, 'PR');
});

test('parseMarksheet reads the footer totals', () => {
  const r = goodRec();
  assert.equal(r.totalCredits, '23');
  assert.equal(r.maxCreditPoints, '230');
  assert.equal(r.grandBox, '230');               // same field Tool-1 reports as Grand Total CP
  assert.equal(r.totalCp, 134);
  assert.equal(r.sgpa, '5.8');
  assert.equal(r.result, 'Pass');
});

test('parseMarksheet: blank footer values stay blank, they never borrow the next label', () => {
  const r = goodRec({ footer: 'Total Credits: Maximum Credit Points: 230 Total Credit Points Earned: SGPA: Result:' });
  assert.equal(r.totalCredits, null);
  assert.equal(r.totalCp, null);
  assert.equal(r.sgpa, null);
  assert.equal(r.result, null);
  assert.equal(r.maxCreditPoints, '230');
});

test('parseMarksheet: blank category is detected as blank', () => {
  const r = goodRec({ category: '' });
  assert.equal(r.category || '', '');
});

test('parseMarksheet: blank grade cell is recorded, row not dropped', () => {
  const r = goodRec({ rows: ['MCL639 [T] Consumer Behaviour and Market Research 3 9 27'] });
  assert.equal(r.subjects.length, 1);
  assert.equal(r.subjects[0].grade, null);
  assert.deepEqual(r.subjects[0].blankCells, ['Grade']);
});

test('parseMarksheet: a row with no [T]/[P]/[PR] bracket is still read', () => {
  const r = goodRec({ rows: ['MCL639 Consumer Behaviour and Market Research 3 A+ 9 27'] });
  assert.equal(r.subjects.length, 1);
  assert.equal(r.subjects[0].code, 'MCL639');
  assert.equal(r.subjects[0].cc.sfx, '');
  assert.equal(r.subjects[0].name, 'Consumer Behaviour and Market Research');
});

test('parseMarksheet: malformed code is read and kept for the format check', () => {
  const r = goodRec({ rows: ['MCL 639 [T] Digital Marketing 3 A 8 24'] });
  assert.equal(r.subjects.length, 1);
  assert.equal(r.subjects[0].code, 'MCL639');
  assert.equal(r.subjects[0].cc.exact, false);
});

test('parseMarksheet: a wrapped course name is stitched back onto its row', () => {
  const r = goodRec({ rows: ['MCL639 [T] Consumer Behaviour and Market 3 A+ 9 27', 'Research'] });
  assert.equal(r.subjects.length, 1);
  assert.equal(r.subjects[0].name, 'Consumer Behaviour and Market Research');
});

// ---------------------------------------------------------------- self-check
test('selfCheck: a correct marksheet has no errors', () => {
  const rows = W.selfCheck(goodRec());
  assert.deepEqual(rows.filter(r => r.result !== 'OK'), []);
  const checks = new Set(rows.map(r => r.check));
  for (const c of ['Credit Points', 'Total Credit Points', 'Total Credits', 'Maximum Credit Points', 'SGPA', 'Result'])
    assert.ok(checks.has(c), c);
});

test('selfCheck catches the swapped credit points on the sample marksheet', () => {
  const rows = W.selfCheck(goodRec({ rows: F.SAMPLE_AS_RECEIVED_ROWS }));
  const errs = rows.filter(r => r.result === 'ERROR');
  assert.deepEqual(errs.map(e => e.scope).sort(), ['MCP403', 'MCP407']);
  const p = errs.find(e => e.scope === 'MCP403');
  assert.equal(p.pdfVal, 40); assert.equal(p.computed, 16);
});

test('selfCheck: SGPA, Max Credit Points, Total Credits and Result arithmetic', () => {
  const rec = goodRec({ footer: 'Total Credits: 22 Maximum Credit Points: 200 Total Credit Points Earned: 130 SGPA: 6.1 Result: Fail' });
  const err = Object.fromEntries(W.selfCheck(rec).filter(r => r.result === 'ERROR').map(r => [r.check, r]));
  assert.ok(err['Total Credits']);           // 22 vs Σ 23
  assert.ok(err['Maximum Credit Points']);   // 200 vs 10 × 22
  assert.ok(err['Total Credit Points']);     // 130 vs Σ 134
  assert.ok(err['SGPA']);                    // 6.1 vs 130 / 22 = 5.9
  assert.ok(err['Result']);                  // Fail, but no F grade
});

test('selfCheck: Result must be Fail when any grade is F', () => {
  const rec = goodRec({ rows: ['MCL639 [T] Consumer Behaviour and Market Research 3 F 0 0'],
    footer: 'Total Credits: 3 Maximum Credit Points: 30 Total Credit Points Earned: 0 SGPA: 0 Result: Pass' });
  const res = W.selfCheck(rec).find(r => r.check === 'Result');
  assert.equal(res.result, 'ERROR');
  assert.equal(res.computed, 'Fail');
});

// ---------------------------------------------------------------- TR comparison
test('verify: a matching marksheet and TR produce no Major flags', () => {
  const v = W.verify(goodRec(), goodTR());
  assert.deepEqual(v.flags.filter(f => f.sev !== 'Info'), []);
  assert.equal(v.subjcodemap.filter(s => s.status === 'Exact').length, 5);
});

test('verify: pairs PDF code MCL639 with TR code "MCL639 (T)"', () => {
  const v = W.verify(goodRec(), goodTR());
  assert.ok(!cats(v.flags).includes('Subject Missing'));
  assert.ok(!cats(v.flags).includes('Subject Code Mismatch'));
});

test('verify: grade, grade point, credit point and credit mismatches', () => {
  const rec = goodRec({ rows: [
    'MCL639 [T] Consumer Behaviour and Market Research 3 A 8 24',   // grade/gp/cp differ
    'MCL640 [T] Digital Marketing 4 A 8 24',                        // credit differs
    'MCL641 [T] Marketing Analytics 3 A+ 9 27',
    'MCP403 [P] Live Project - 2 4 P 4 16',
    'MCP407 [PR] On the Job Training – 4 10 P 4 40'] });
  const c = cats(W.verify(rec, goodTR()).flags);
  for (const k of ['Grade Mismatch', 'Grade Point Mismatch', 'Credit Point Mismatch', 'Credit Structure Mismatch'])
    assert.ok(c.includes(k), k);
  assert.ok(!c.includes('Marks Mismatch'), 'marksheet has no marks column');
});

test('verify: name and semester mismatches', () => {
  const c = cats(W.verify(goodRec({ name: 'Other Name', sem: 'Second Semester' }), goodTR()).flags);
  assert.ok(c.includes('Name Mismatch'));
  assert.ok(c.includes('Semester Mismatch'));
});

test('verify: totals vs TR — Total Credit Points, SGPA and Result', () => {
  const rec = goodRec({ footer: 'Total Credits: 23 Maximum Credit Points: 230 Total Credit Points Earned: 133 SGPA: 5.7 Result: Fail' });
  const c = cats(W.verify(rec, goodTR()).flags);
  assert.ok(c.includes('Total Credit Points Mismatch'));
  assert.ok(c.includes('SGPA Mismatch'));
  assert.ok(c.includes('Result Mismatch'));
});

test('verify: TR Remark P means Pass, F means Fail', () => {
  const tr = goodTR();
  const ok = W.verify(goodRec(), tr).comps.find(c => c.field === 'Result');
  assert.equal(ok.st, 'MATCH');
  tr.remark = 'F';
  const bad = W.verify(goodRec(), tr).comps.find(c => c.field === 'Result');
  assert.equal(bad.st, 'MISMATCH');
});

test('verify: derived Total Credits and Maximum Credit Points from the TR', () => {
  const rec = goodRec({ footer: 'Total Credits: 20 Maximum Credit Points: 200 Total Credit Points Earned: 134 SGPA: 5.8 Result: Pass' });
  const c = cats(W.verify(rec, goodTR()).flags);
  assert.ok(c.includes('Total Credits Mismatch'));
  assert.ok(c.includes('Grand Total Credit Points Mismatch'));
});

test('verify: subjects missing on either side', () => {
  const rec = goodRec({ rows: [
    'MCL639 [T] Consumer Behaviour and Market Research 3 A+ 9 27',
    'MCL999 [T] Something Else Entirely 3 A+ 9 27'] });
  const f = W.verify(rec, goodTR()).flags.filter(x => x.cat === 'Subject Missing');
  assert.ok(f.some(x => x.tv === 'not in TR' && x.sec === 'MCL999'));
  assert.equal(f.filter(x => x.pv === 'not on PDF').length, 4);
});

test('verify: blank values are flagged even when the other side has a value', () => {
  const rec = goodRec({ rows: ['MCL639 [T] Consumer Behaviour and Market Research 3 9 27'] });
  const f = W.verify(rec, goodTR()).flags.find(x => x.cat === 'Blank Value' && x.field === 'Grade');
  assert.ok(f);
  assert.equal(f.sev, 'Major');
});

// ---------------------------------------------------------------- code format (bracket vs TR)
test('codeFormatCheck: correct codes are all OK', () => {
  const r = W.codeFormatCheck(goodRec(), goodTR());
  assert.deepEqual(r.flags, []);
  assert.equal(r.detail.length, 5);
  r.detail.forEach(d => { assert.equal(d.shape, 'OK'); assert.equal(d.sfxResult, 'OK'); assert.equal(d.credResult, 'OK'); });
});

test('codeFormatCheck: bracket must match the TR 3-0-0 / 0-x-0 / 0-0-x position', () => {
  const rec = goodRec({ rows: [
    'MCL639 [P] Consumer Behaviour and Market Research 3 A+ 9 27',   // TR 3-0-0 -> must be [T]
    'MCP407 [P] On the Job Training – 4 10 P 4 40'] });           // TR 0-0-10 -> must be [PR]
  const r = W.codeFormatCheck(rec, goodTR());
  const sfx = r.flags.filter(f => f.cat === 'Course Code Suffix Mismatch');
  assert.equal(sfx.length, 2);
  assert.equal(sfx[0].pv, '[P]'); assert.equal(sfx[0].tv, '[T]');
  assert.equal(sfx[1].tv, '[PR]');
});

test('codeFormatCheck: malformed code shape is a Course Code Format Error', () => {
  const rec = goodRec({ rows: ['MCL 639 [T] Consumer Behaviour and Market Research 3 A+ 9 27'] });
  const r = W.codeFormatCheck(rec, goodTR());
  assert.ok(cats(r.flags).includes('Course Code Format Error'));
});

test('codeFormatCheck: missing bracket is always reported', () => {
  const rec = goodRec({ rows: ['MCL639 Consumer Behaviour and Market Research 3 A+ 9 27'] });
  const r = W.codeFormatCheck(rec, goodTR());
  assert.ok(cats(r.flags).includes('Course Code Suffix Missing'));
});

test('codeFormatCheck: printed credit number vs TR credit-number row', () => {
  const rec = goodRec({ rows: ['MCP403 [P] Live Project - 2 3 P 4 12'] });
  const r = W.codeFormatCheck(rec, goodTR());
  const f = r.flags.find(x => x.cat === 'Credit Number Mismatch');
  assert.ok(f); assert.equal(f.pv, '3'); assert.equal(f.tv, '4');
});

test('codeFormatCheck: still checks the printed shape when there is no TR record', () => {
  const rec = goodRec({ rows: ['MCL639[T] Consumer Behaviour and Market Research 3 A+ 9 27'] });
  const r = W.codeFormatCheck(rec, null);
  assert.ok(cats(r.flags).includes('Course Code Format Error'));
  assert.equal(r.detail[0].sfxResult, 'N/A');
});

test('codeFormatCheck: falls back to the TR code suffix when the TR has no T-P-PR row', () => {
  const tr = goodTR();
  tr.subjects.forEach(s => { s.credit = String(s.creditNum); });  // TR Format 2 — numbers only
  const rec = goodRec({ rows: ['MCL639 [P] Consumer Behaviour and Market Research 3 A+ 9 27'] });
  const r = W.codeFormatCheck(rec, tr);
  const f = r.flags.find(x => x.cat === 'Course Code Suffix Mismatch');
  assert.ok(f); assert.equal(f.tv, '[T]');
});

// ---------------------------------------------------------------- category
test('categoryCheck: matches the selected category (case-insensitive)', () => {
  assert.deepEqual(W.categoryCheck(goodRec(), 'Work Integrated').flags, []);
  assert.deepEqual(W.categoryCheck(goodRec({ category: 'WORK INTEGRATED' }), 'Work Integrated').flags, []);
  assert.deepEqual(W.categoryCheck(goodRec({ category: 'AMBA' }), 'AMBA').flags, []);
});

test('categoryCheck: wrong category is a Major Category Mismatch', () => {
  const r = W.categoryCheck(goodRec(), 'AMBA');
  assert.equal(r.flags.length, 1);
  assert.equal(r.flags[0].cat, 'Category Mismatch');
  assert.equal(r.flags[0].sev, 'Major');
  assert.equal(r.comps[0].st, 'MISMATCH');
});

test('categoryCheck: blank category on the marksheet is flagged', () => {
  const r = W.categoryCheck(goodRec({ category: '' }), 'AMBA');
  assert.equal(r.flags[0].cat, 'Blank Value');
});

// ---------------------------------------------------------------- data / blank / duplicates
test('dataFilledCheck covers the WMBA/AMBA identity fields only', () => {
  const r = W.dataFilledCheck(goodRec());
  assert.deepEqual(r.rows.map(x => x.scope), ['Name of Student', 'Registration No.', 'Category',
    'School Name', 'Programme', 'Specialization', 'Semester', 'Date of Publication']);
  assert.deepEqual(r.flags, []);
});

test('dataFilledCheck flags a blank field', () => {
  const r = W.dataFilledCheck(goodRec({ category: '' }));
  assert.equal(r.flags.length, 1);
  assert.equal(r.flags[0].field, 'Category');
});

test('blankCellCheck: subject cells and footer values', () => {
  assert.deepEqual(W.blankCellCheck(goodRec()).flags, []);
  const r = W.blankCellCheck(goodRec({
    rows: ['MCL639 [T] Consumer Behaviour and Market Research 3 9 27'],
    footer: 'Total Credits: 3 Maximum Credit Points: 30 Total Credit Points Earned: 27 SGPA: 9 Result:' }));
  const fields = r.flags.map(f => f.field);
  assert.ok(fields.includes('Grade'));
  assert.ok(fields.includes('Result'));
  assert.ok(!fields.includes('Marks'), 'no Marks column on this marksheet');
});

test('duplicateCheck finds a repeated course code', () => {
  const rec = goodRec({ rows: ['MCL639 [T] Consumer Behaviour and Market Research 3 A+ 9 27',
                               'MCL639 [T] Consumer Behaviour and Market Research 3 A+ 9 27'] });
  const r = W.duplicateCheck(rec.subjects, 'PDF', rec.reg, rec.name);
  assert.ok(cats(r.flags).includes('Duplicate Course Code'));
});

// ---------------------------------------------------------------- photo
test('photoCheck: missing photo is an error, verified photo is OK', () => {
  assert.equal(W.photoCheck(goodRec(), { photo: null, imageCount: 0 }).flags[0].cat, 'Missing Photo');
  const ok = W.photoCheck(goodRec(), { photo: { contentOK: true, content: { skinFrac: 0.2 } } });
  assert.equal(ok.flags.length, 0);
  assert.equal(ok.rows[0].result, 'OK');
});

// ---------------------------------------------------------------- one gradesheet, end to end
test('checkGradesheet: clean marksheet with matching TR is CLEAN', () => {
  const out = W.checkGradesheet({ rec: goodRec(), info: { photo: { contentOK: true } },
    tr: goodTR(), category: 'Work Integrated' });
  assert.deepEqual(out.flags.filter(f => f.sev !== 'Info'), []);
  assert.equal(out.status.status, 'CLEAN');
  assert.equal(out.f4.length, 5);
});

test('checkGradesheet: the sample marksheet as received is FLAGGED for the swapped credit points', () => {
  const out = W.checkGradesheet({ rec: goodRec({ rows: F.SAMPLE_AS_RECEIVED_ROWS }),
    info: { photo: { contentOK: true } }, tr: goodTR(), category: 'Work Integrated' });
  assert.equal(out.status.status, 'FLAGGED');
  assert.equal(out.flags.filter(f => f.cat === 'Credit Point Mismatch').length, 2);
  assert.equal(out.self.filter(s => s.check === 'Credit Points' && s.result === 'ERROR').length, 2);
});

test('checkGradesheet: no TR row means Missing in TR, but document checks still run', () => {
  const out = W.checkGradesheet({ rec: goodRec(), info: { photo: null }, tr: null, category: 'AMBA' });
  const c = cats(out.flags);
  assert.ok(c.includes('Missing in TR'));
  assert.ok(c.includes('Category Mismatch'));
  assert.ok(c.includes('Missing Photo'));
  assert.equal(out.status.nameTr, 'NOT IN TR');
});
