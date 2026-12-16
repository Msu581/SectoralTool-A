/* =========================================================================
   Tool 03 — WMBA / AMBA Marksheet vs TR Verification : core logic
   -------------------------------------------------------------------------
   Pure functions only (no DOM, no pdf.js). Loaded by apps/wmba-amba/index.html
   as window.WMBA, and by the unit tests in tests/wmba-amba/ via require().

   The checks are the same ones Tool 01 (apps/allinone) runs; what changes is
   the marksheet they read. A WMBA / AMBA marksheet prints:

     Name of Student : …            School Name    : …
     Registration No.: …            Programme      : …
     Category        : Work Integrated / AMBA       Specialization : …
                                    Semester       : Fourth Semester
     Course Code | Course Name | Credits | Grade | Grade Points | Credit Points Earned
     MCL639 [T]    Consumer Behaviour …   3      A+       9             27
     MCP403 [P]    Live Project - 2       4      P        4             16
     MCP407 [PR]   On the Job Training – 4 10    P        4             40
     Total Credits: 23  Maximum Credit Points: 230  Total Credit Points Earned: 134
     SGPA: 5.8  Result: Pass

   There is no Marks column, no Total Marks / Percentage / Maximum Marks, and no
   Father / Mother / DOB / Aadhaar / ABC ID block, so those Tool 01 checks do
   not apply. The course-code bracket is checked against the TR's T-P-PR row:
     [T]  Theory           x-0-0   (e.g. 3-0-0)
     [P]  Practical        0-x-0   (e.g. 0-3-0, 0-4-0)
     [PR] Project / OJT    0-0-x   (e.g. 0-0-8, 0-0-10)
   ========================================================================= */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.WMBA = api;
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const CATEGORIES = ['Work Integrated', 'AMBA'];

  // ---------------------------------------------------------------- helpers
  const norm = s => (s == null ? '' : String(s)).toLowerCase().trim()
    .replace(/&/g, ' and ').replace(/\s+/g, ' ').trim();
  const r1 = x => { const n = parseFloat(x); return isNaN(n) ? x : Math.round(n * 10) / 10; };
  const num = v => { const n = Number(v); return isNaN(n) ? v : n; };
  const isBlank = v => v == null || String(v).trim() === '';
  const cell = (row, c) => String((row && row[c]) == null ? '' : row[c]).trim();

  function regKey(v) {
    if (v == null) return '';
    let s = String(v).trim();
    if (/^\d+(\.0+)?$/.test(s)) s = s.replace(/\.0+$/, '');
    const digits = s.replace(/\D/g, '');
    return digits || s;
  }
  const ORD = { first: 1, second: 2, third: 3, fourth: 4, fifth: 5, sixth: 6, seventh: 7, eighth: 8, ninth: 9, tenth: 10 };
  function semNum(v) {
    if (v == null) return null;
    const s = String(v).toLowerCase();
    const w = s.match(/[a-z]+/); if (w && ORD[w[0]] != null) return ORD[w[0]];
    const d = s.match(/\d+/); return d ? parseInt(d[0], 10) : null;
  }

  // ---------------------------------------------------------------- credits
  function creditParts(str) {
    const p = String(str == null ? '' : str).replace(/[–—−]/g, '-').split('-')
      .map(n => { const v = parseInt(String(n).trim(), 10); return isNaN(v) ? 0 : v; });
    while (p.length < 3) p.push(0);
    return p.slice(0, 3);
  }
  const isBareCredit = v => /^\d+$/.test(String(v == null ? '' : v).trim());
  const isTpprStr = v => /^\d+\s*[-–—]\s*\d+\s*[-–—]\s*\d+$/.test(String(v == null ? '' : v).trim());
  const creditTotal = v => { const [a, b, c] = creditParts(v); return a + b + c; };
  function creditMatch(pv, tv) {
    const ps = String(pv == null ? '' : pv).trim(), ts = String(tv == null ? '' : tv).trim();
    if (ps === ts) return true;
    if (isBareCredit(ps) && isTpprStr(ts)) return creditTotal(ts) === parseInt(ps, 10);
    if (isBareCredit(ts) && isTpprStr(ps)) return creditTotal(ps) === parseInt(ts, 10);
    if (isTpprStr(ps) && isTpprStr(ts)) { const A = creditParts(ps), B = creditParts(ts); return A[0] === B[0] && A[1] === B[1] && A[2] === B[2]; }
    if (isBareCredit(ps) && isBareCredit(ts)) return parseInt(ps, 10) === parseInt(ts, 10);
    return false;
  }
  function sfxToTPPR(sfx, n) {
    const c = parseInt(String(n == null ? '' : n).trim(), 10);
    if (isNaN(c)) return null;
    const S = String(sfx || '').toUpperCase();
    if (S === 'T') return c + '-0-0';
    if (S === 'P') return '0-' + c + '-0';
    if (S === 'PR') return '0-0-' + c;
    return null;
  }
  function tpprToSfx(tppr) {
    const t = String(tppr == null ? '' : tppr).trim();
    if (!isTpprStr(t)) return null;
    const p = creditParts(t);
    if (p.filter(v => v > 0).length !== 1) return null;
    return p[0] > 0 ? 'T' : (p[1] > 0 ? 'P' : 'PR');
  }

  // ---------------------------------------------------------------- course code
  // The TR prints its codes as "MCL524 (T)". The base code (MCL524) is what the
  // marksheet is paired on; the suffix is kept as a fallback for the bracket check.
  function splitTrCode(v) {
    const s = String(v == null ? '' : v).trim();
    const m = s.match(/^(.*?)\s*[([]\s*([A-Za-z]{1,3})\s*[)\]]\s*$/);
    return { base: (m ? m[1] : s).replace(/\s+/g, '').toUpperCase(), sfx: m ? m[2].toUpperCase() : '' };
  }
  // The printed marksheet code must read exactly AAA999 [T|P|PR]: three upper-case
  // letters, three digits, no space between them, ONE space, then the bracket.
  function codeShape(token) {
    const t = String(token || '').trim();
    if (/^[A-Z]{3}\d{3} \[(?:T|P|PR)\]$/.test(t)) return { exact: true, note: '' };
    const codeRaw = t.replace(/\s*\[.*$/, '');
    const sm = t.match(/\[\s*([^\]]*?)\s*\]/);
    const sfxRaw = sm ? sm[1] : '';
    const bare = codeRaw.replace(/\s+/g, '');
    const bits = [];
    if (!/^[A-Za-z]{3}\d{3}$/.test(bare)) bits.push('course code is not exactly 3 letters + 3 digits ("' + bare + '")');
    if (/\s/.test(codeRaw)) bits.push('there must be no space inside the course code');
    else if (sm && !/^\S+ \[/.test(t)) bits.push('there must be exactly one space between the course code and "["');
    if (!sm) bits.push('no [T] / [P] / [PR] bracket after the course code');
    else if (!/^(T|P|PR)$/i.test(sfxRaw)) bits.push('the bracket carries "' + sfxRaw + '" — only T, P or PR are valid');
    else if (sfxRaw !== sfxRaw.toUpperCase()) bits.push('the bracket letters must be upper-case');
    if (/\[\s|\s\]/.test(t)) bits.push('no spaces are allowed inside the brackets');
    if (bare && bare !== bare.toUpperCase()) bits.push('the course code must be upper-case');
    return { exact: false, note: bits.join('; ') || 'printed form differs from AAA999 [T|P|PR]' };
  }

  // ================================================================ TR parsing
  // Same structural reader as Tool 01: header rows are located by the repeating
  // sub-header band ("CWA Marks / Total (100) / Grade Point / … / CiGi").
  const CODE_RE = /^[A-Za-z]{2,4}\s*-?\s*\d{2,4}/;
  const TAIL_RE = /(ΣCiGi|CiGi\s*\(|Earned\s*Credit|SGPA|Remark|^\s*TOTAL\s*$|PERCENTAGE|Grand\s*Total|Division|Result\s*Status)/i;
  const SUBH_RE = /CWA\s*Marks|End\s*Term|Total\s*\(?\s*100|Grade\s*Point|Letter\s*Grade|Earned\s*Credit|CiGi|^Result$/i;

  function blockOffsets(subRow, start, end) {
    const find = re => { for (let c = start; c <= end; c++) { if (re.test(cell(subRow, c))) return c - start; } return -1; };
    const o = {
      marks: find(/total\s*\(?\s*100|^total$/i), gp: find(/grade\s*point|\(\s*gi\s*\)/i),
      grade: find(/letter\s*grade|^grade$/i), cp: find(/^\s*cigi|credit\s*point/i), earned: find(/earned\s*credit/i),
    };
    if (o.marks < 0) o.marks = 3; if (o.gp < 0) o.gp = 5; if (o.grade < 0) o.grade = 6; if (o.cp < 0) o.cp = 8;
    return o;
  }
  function detectHeader(rows) {
    let subIdx = -1, bestN = 0;
    for (let i = 0; i < Math.min(8, rows.length); i++) {
      const row = rows[i] || []; let n = 0;
      for (let c = 0; c < row.length; c++) if (SUBH_RE.test(cell(row, c))) n++;
      if (n > bestN) { bestN = n; subIdx = i; }
    }
    if (subIdx < 1 || bestN < 4) subIdx = 4;
    return { namesIdx: 0, codesIdx: 1, credStrIdx: subIdx >= 4 ? 2 : -1, cnumIdx: subIdx - 1, subIdx, studentStart: subIdx + 1 };
  }
  const OJT_PAREN_RE = /^(.*?)\s*\(\s*([A-Za-z]{2,4}\s*-?\s*\d{2,4}[A-Za-z0-9-]*)\s*\)\s*$/;
  function parseOjtCell(raw) {
    const s = String(raw == null ? '' : raw).trim();
    const m = s.match(OJT_PAREN_RE);
    return m ? { role: m[1].trim(), code: m[2].replace(/\s+/g, ''), raw: s } : null;
  }
  function detectSubjectBlocks(rows, H) {
    H = H || detectHeader(rows);
    const namesRow = rows[0] || [], codesRow = rows[1] || [],
      credRow = (H.credStrIdx >= 0 ? rows[H.credStrIdx] : []) || [],
      cnumRow = rows[H.cnumIdx] || [], subRow = rows[H.subIdx] || [];
    const width = Math.max(namesRow.length, codesRow.length, credRow.length, cnumRow.length, subRow.length);
    const hasSub = c => cell(subRow, c) !== '';
    let first = -1, last = -1;
    for (let c = 0; c < width; c++) { if (hasSub(c)) { if (first < 0) first = c; last = c; } }
    let starts = [];
    if (first >= 0) {
      for (let c = first; c <= last; c++) {
        if (!hasSub(c)) continue;
        const nm = cell(namesRow, c), cd = cell(codesRow, c), cr = cell(credRow, c), cn = cell(cnumRow, c);
        if (!(nm || cd || cr || cn)) continue;
        if (nm && TAIL_RE.test(nm) && !cd && !cr && !cn) continue;
        starts.push(c);
      }
    }
    if (!starts.length) {
      for (let c = 0; c < width; c++) {
        const cd = cell(codesRow, c), cr = cell(credRow, c);
        if ((cd && CODE_RE.test(cd)) || /^\d+\s*[-–—]\s*\d+\s*[-–—]\s*\d+$/.test(cr)) starts.push(c);
      }
      if (!starts.length) return [];
      const w = starts.length > 1 ? starts[1] - starts[0] : 9;
      return starts.map((s, i) => { const end = (i + 1 < starts.length ? starts[i + 1] : s + w) - 1; return { start: s, end, off: blockOffsets(subRow, s, end) }; });
    }
    if (starts.length >= 2) {
      const tally = {};
      for (let i = 1; i < starts.length; i++) { const d = starts[i] - starts[i - 1]; tally[d] = (tally[d] || 0) + 1; }
      const W = Number(Object.keys(tally).sort((a, b) => tally[b] - tally[a] || a - b)[0]);
      if (W > 1) {
        const filled = [];
        for (let i = 0; i < starts.length; i++) {
          filled.push(starts[i]);
          const next = (i + 1 < starts.length) ? starts[i + 1] : last + 1;
          for (let c = starts[i] + W; c < next; c += W) { if (hasSub(c) && c + W - 1 <= last) filled.push(c); }
        }
        starts = filled;
      }
    }
    return starts.map((s, i) => { const end = (i + 1 < starts.length ? starts[i + 1] - 1 : last); return { start: s, end, off: blockOffsets(subRow, s, end) }; });
  }
  const TR_FORMAT_NAMES = { 1: 'TR Format 1 — Standard', 2: 'TR Format 2 — No T-P-PR Row', 3: 'TR Format 3 — Special OJT' };
  function classifyTRFormat(H, blocks, ojtBlockIdx) {
    if (ojtBlockIdx >= 0) return { id: 3, name: TR_FORMAT_NAMES[3] };
    if (H.credStrIdx < 0) return { id: 2, name: TR_FORMAT_NAMES[2] };
    return { id: 1, name: TR_FORMAT_NAMES[1] };
  }

  function parseTR(rows) {
    rows = rows || [];
    const H = detectHeader(rows);
    const namesRow = rows[0] || [], codesRow = rows[1] || [],
      credRow = (H.credStrIdx >= 0 ? rows[H.credStrIdx] : []) || [], cnumRow = rows[H.cnumIdx] || [];
    const blocks = detectSubjectBlocks(rows, H);
    const OJT_NAME_RE = /on[\s-]*the[\s-]*job|\bOJT\b|internship|on job training/i;
    let ojtBlockIdx = -1;
    blocks.forEach((b, i) => { if (!cell(codesRow, b.start) && OJT_NAME_RE.test(cell(namesRow, b.start))) ojtBlockIdx = i; });
    let ojtCol = -1;
    if (ojtBlockIdx >= 0) {
      const firstStart = blocks[0] ? blocks[0].start : 6;
      for (let r = H.studentStart; r < rows.length && ojtCol < 0; r++) {
        const row = rows[r] || [];
        for (let c = 6; c < firstStart; c++) { if (parseOjtCell(row[c])) { ojtCol = c; break; } }
      }
      if (ojtCol < 0) ojtCol = 6;
    }
    const findCol = re => { for (let c = namesRow.length - 1; c >= 0; c--) { if (re.test(String(namesRow[c] || ''))) return c; } return -1; };
    const cΣ = findCol(/CiGi.*Total|ΣCiGi/i), cEarn = findCol(/^Earned Credit$/i),
      cSgpa = findCol(/SGPA/i), cTot = findCol(/^TOTAL$/i), cPct = findCol(/PERCENTAGE/i),
      cRem = findCol(/^\s*Remarks?\s*$/i);
    const students = {};
    for (let r = H.studentStart; r < rows.length; r++) {
      const row = rows[r] || []; const reg = row[2];
      if (reg == null || String(reg).trim() === '') continue;
      // A real student row carries a numeric registration number. This keeps a
      // Program Structure sheet (subject names in column C) from being read as a TR.
      if (!/^\d{6,}$/.test(regKey(reg))) continue;
      const subj = blocks.map((b, i) => {
        let codeRaw = cell(codesRow, b.start), name = cell(namesRow, b.start);
        if (i === ojtBlockIdx && !codeRaw && ojtCol >= 0) {
          const oj = parseOjtCell(row[ojtCol]);
          if (oj) { codeRaw = oj.code; name = (name && oj.role) ? `${name} (${oj.role})` : (oj.role || name || oj.raw); }
        }
        const sp = splitTrCode(codeRaw);
        const code = sp.base || codeRaw;
        let credit = cell(credRow, b.start);
        if (!credit) credit = cell(cnumRow, b.start);
        return {
          code, codeRaw, codeSfx: sp.sfx, name, col: b.start, idx: i,
          key: code ? code.toUpperCase() : (name ? 'NM:' + norm(name) : 'COL:' + b.start),
          credit, creditNum: cell(cnumRow, b.start),
          marks: row[b.start + b.off.marks], grade: row[b.start + b.off.grade],
          gp: row[b.start + b.off.gp], cp: row[b.start + b.off.cp],
        };
      });
      students[regKey(reg)] = {
        reg: String(reg).trim(), name: String(row[1] || '').trim(), sem: row[3],
        batch: row[4] || '', program: row[5] || '', subjects: subj,
        totalMarks: cTot >= 0 ? row[cTot] : null, totalCp: cΣ >= 0 ? row[cΣ] : null,
        earnedCred: cEarn >= 0 ? row[cEarn] : null, sgpa: cSgpa >= 0 ? row[cSgpa] : null,
        pct: cPct >= 0 ? row[cPct] : null, remark: cRem >= 0 ? row[cRem] : null,
      };
    }
    return { students, subjectCount: blocks.length, blocks, header: H, trFormat: classifyTRFormat(H, blocks, ojtBlockIdx) };
  }
  function parseTRForced(rows, forcedId) {
    const tr = parseTR(rows);
    if (forcedId) tr.trFormat = { id: forcedId, name: TR_FORMAT_NAMES[forcedId] || tr.trFormat.name, forced: true };
    return tr;
  }

  // Program Structure sheet → {BASECODE -> "T-P-PR"}. Same as Tool 01, plus the
  // WMBA headings "Sub Code", "Course Type" and "Credit Structure".
  const PS_TPPR_RE = /^\d+\s*[-–—]\s*\d+\s*[-–—]\s*\d+$/;
  function catToTPPR(category, number) {
    const n = parseInt(String(number == null ? '' : number).trim(), 10);
    if (isNaN(n)) return null;
    const c = String(category || '').toLowerCase();
    if (/ojt|ojl|on[\s-]*the[\s-]*job|on\s*job|project/.test(c)) return `0-0-${n}`;
    if (/practical|prac\b|lab\b/.test(c)) return `0-${n}-0`;
    if (/theory|theroy|th\b/.test(c)) return `${n}-0-0`;
    return null;
  }
  function buildProgramStructure(wbSheets, forcedSheet) {
    const list = forcedSheet ? wbSheets.filter(s => s.sheet === forcedSheet) : wbSheets;
    for (const { sheet, rows } of list) {
      if (!rows || !rows.length) continue;
      let hdr = -1, tcol = -1, ccol = -1, ncol = -1, catcol = -1, credcol = -1;
      for (let i = 0; i < Math.min(8, rows.length); i++) {
        const r = rows[i] || []; let tHere = -1, catHere = -1, cHere = -1, nHere = -1, crHere = -1;
        for (let c = 0; c < r.length; c++) {
          const s = cell(r, c);
          if (/T\s*[-\/]?\s*P\s*[-\/]?\s*PR|T\s*P\s*PR|credit\s*structure/i.test(s)) tHere = c;
          if (/^\s*type\s*$|theory\s*\/\s*practical|subject\s*category|^\s*category\s*$|course\s*type/i.test(s)) catHere = c;
          if (/(subject|course)\s*names?/i.test(s)) nHere = c;
          else if (/(subject|course)\s*codes?|^\s*sub\.?\s*codes?\s*$/i.test(s)) cHere = c;
          if (/total\s*credit|^\s*credits?\s*$/i.test(s)) crHere = c;
        }
        if ((tHere >= 0 || catHere >= 0) && (cHere >= 0 || nHere >= 0)) {
          hdr = i; tcol = tHere; catcol = catHere; ccol = cHere; ncol = nHere; credcol = crHere; break;
        }
      }
      if (hdr < 0) continue;
      const map = {}, nameMap = {}; let count = 0;
      for (let r = hdr + 1; r < rows.length; r++) {
        const row = rows[r] || [];
        let tp = null;
        if (tcol >= 0) { const s = cell(row, tcol).replace(/[–—]/g, '-'); if (PS_TPPR_RE.test(s)) tp = s; }
        if (!tp && catcol >= 0) tp = catToTPPR(cell(row, catcol), credcol >= 0 ? row[credcol] : row[catcol + 1]);
        if (!tp) continue;
        const code = ccol >= 0 ? splitTrCode(cell(row, ccol)).base : '';
        const nm = ncol >= 0 ? norm(cell(row, ncol)) : '';
        if (!code && !nm) continue;                       // totals row
        if (code && !(code in map)) map[code] = tp;
        if (nm && !(nm in nameMap)) nameMap[nm] = tp;
        count++;
      }
      if (count) return { map, nameMap, count, sheet };
    }
    return null;
  }

  // ================================================================ marksheet parsing
  const isNumTok = v => /^\d+(?:\.\d+)?$/.test(v);
  const isGradeTok = v => /^[A-Za-z]{1,2}[+\-]?$/.test(v) && !isNumTok(v);
  // Trailing cells in print order: Grade · Grade Points · Credit Points Earned.
  function tailCells(toks) {
    if (toks.length === 3 && isGradeTok(toks[0]) && isNumTok(toks[1]) && isNumTok(toks[2]))
      return { grade: toks[0], gp: num(toks[1]), cp: num(toks[2]), blank: [] };
    if (toks.length === 2 && isNumTok(toks[0]) && isNumTok(toks[1]))
      return { grade: null, gp: num(toks[0]), cp: num(toks[1]), blank: ['Grade'] };
    return null;
  }
  const ROW_HEAD = /^([A-Za-z]{2,5}\s*-?\s*\d{2,5})(\s*\[\s*([A-Za-z]{0,4})\s*\])?\s+(.+)$/;
  // A subject row: CODE [SFX] Course Name  Credits  Grade  GP  CP. The name/credit
  // boundary is found by trying each split from the left and keeping the first
  // whose tail has the right shape, so "Live Project - 2  4 P 4 16" reads credit 4.
  function parseSubjectRow(line) {
    const raw = String(line == null ? '' : line).trim();
    const m = raw.match(ROW_HEAD);
    if (!m) return null;
    const codeRaw = m[1], hasBracket = !!m[2], sfxRaw = m[3] || '', rest = m[4].trim();
    const token = hasBracket ? raw.match(/^[^\]]*\]/)[0] : codeRaw;
    const toks = rest.split(/\s+/).filter(Boolean);
    for (let i = 1; i < toks.length - 1; i++) {
      if (!/^\d+$/.test(toks[i])) continue;
      const cells = tailCells(toks.slice(i + 1));
      if (!cells) continue;
      const sfx = sfxRaw.toUpperCase();
      const shape = hasBracket ? codeShape(token) : { exact: false, note: 'no [T] / [P] / [PR] bracket after the course code' };
      return {
        code: codeRaw.replace(/\s+/g, '').toUpperCase(), codeRaw, token, hasBracket, sfxRaw, sfx,
        name: toks.slice(0, i).join(' '), creditPrinted: toks[i], tailRaw: toks.slice(i + 1).join(' '), cells,
        derivedTPPR: hasBracket ? sfxToTPPR(sfx, toks[i]) : null, exact: shape.exact, shapeNote: shape.note,
      };
    }
    return null;
  }
  const SKIP = /^(course\s*code|credits?\b|grade\b|points\b|earned\b|total\s*credits|maximum|sgpa|result\b|name of|registration|semester|programme|specialization|category|school|date of)/i;
  const unbalancedParen = s => (String(s).match(/\(/g) || []).length > (String(s).match(/\)/g) || []).length;
  function isContinuation(s) {
    const t = String(s).trim();
    if (!t || SKIP.test(t) || /[:%]/.test(t) || /\d/.test(t)) return false;
    if (ROW_HEAD.test(t) && /^[A-Za-z]{2,5}\s*-?\s*\d/.test(t)) return false;
    return /^[A-Za-z(]/.test(t) || /^[A-Za-z )]+$/.test(t);
  }

  function parseMarksheet(lines) {
    lines = lines || [];
    const text = lines.join('\n');
    const get = re => { const m = text.match(re); return m ? m[1].trim() : null; };
    const cut = (v, re) => (v == null ? v : v.replace(re, '').trim());
    const rec = {
      name: cut(get(/Name of Student[ \t]*:[ \t]*(.*)/i), /\s*\b(School\s+Name|Programme|Category|Specialization|Semester|Registration)\b.*$/i),
      reg: get(/Registration No\.?[ \t]*:[ \t]*([0-9]+)/i),
      school: cut(get(/School Name[ \t]*:[ \t]*(.*)/i), /\s*\b(Programme|Category|Specialization|Semester|Registration|Name of Student)\b.*$/i),
      program: cut(get(/Programme[ \t]*:[ \t]*(.*)/i), /\s*\b(Specialization|Semester|Registration|Category|School\s+Name)\b.*$/i),
      category: cut(get(/Category[ \t]*:[ \t]*(.*)/i), /\s*\b(Specialization|Programme|Semester|Registration|School\s+Name)\b.*$/i),
      spec: cut(get(/Specialization[ \t]*:[ \t]*(.*)/i), /\s*\b(Semester|Registration|Category|Programme|School\s+Name)\b.*$/i),
      sem: cut(get(/Semester[ \t]*:[ \t]*(.*)/i), /\s*\b(Registration|Category|Programme|Specialization|School\s+Name)\b.*$/i),
      session: get(/^(.*\bAssessment)[ \t]*$/im),
      pubDate: get(/Date of Publication[ \t]*:[ \t]*([0-9]{1,2}[\/\-.][0-9]{1,2}[\/\-.][0-9]{2,4})/i),
      totalCredits: get(/Total Credits[ \t]*:[ \t]*(\d+)/i),
      maxCreditPoints: get(/Maximum Credit Points[ \t]*:[ \t]*(\d+)/i),
      totalCp: null,
      sgpa: get(/SGPA[ \t]*:[ \t]*(\d+(?:\.\d+)?)/i),
      result: get(/Result[ \t]*:[ \t]*([A-Za-z]+)/i),
      subjects: [],
      // Fields that only exist on Tool 01 gradesheets — kept null so the shared
      // Excel export has the same columns.
      totalCredit: null, totalMarks: null, maxMarks: null, pct: null,
      fatherName: null, motherName: null, dob: null, aadhaar: null, abcId: null, yearAdm: null,
    };
    const tcp = get(/Total Credit Points Earned[ \t]*:[ \t]*(\d+(?:\.\d+)?)/i);
    rec.totalCp = tcp == null ? null : num(tcp);
    rec.grandBox = rec.maxCreditPoints;   // Tool 01's "Grand Total Credit Points" = 10 × credits
    ['name', 'school', 'program', 'category', 'spec', 'sem'].forEach(k => { if (rec[k] === '') rec[k] = null; });

    // Stitch a wrapped course name back onto the row above it.
    const stitched = [];
    lines.forEach(cur => {
      const prevIdx = stitched.length - 1;
      const prev = prevIdx >= 0 ? stitched[prevIdx] : '';
      const pf = prev ? parseSubjectRow(prev) : null;
      if (pf && isContinuation(cur)) {
        const t = String(cur).trim();
        if (unbalancedParen(pf.name) || t.split(/\s+/).length <= 4) {
          stitched[prevIdx] = pf.token + ' ' + (pf.name + ' ' + t).replace(/\s+/g, ' ').trim() + ' ' + pf.creditPrinted + ' ' + pf.tailRaw;
          return;
        }
      }
      stitched.push(cur);
    });
    stitched.forEach(l => {
      if (SKIP.test(String(l).trim())) return;
      const r = parseSubjectRow(l);
      if (!r) return;
      rec.subjects.push({
        code: r.code, name: r.name,
        credit: r.derivedTPPR || r.creditPrinted, creditPrinted: r.creditPrinted,
        marks: null, grade: r.cells.grade, gp: r.cells.gp, cp: r.cells.cp, blankCells: r.cells.blank,
        cc: { token: r.token, codeRaw: r.codeRaw, sfx: r.sfx, sfxRaw: r.sfxRaw, hasBracket: r.hasBracket,
              exact: r.exact, shapeNote: r.shapeNote, creditPrinted: r.creditPrinted, derivedTPPR: r.derivedTPPR },
      });
    });
    rec.f4 = true;
    rec.tFormat = { id: 0, name: 'WMBA / AMBA Marksheet', confident: true };
    return rec;
  }

  // ================================================================ checks
  const subjCredit = s => isBareCredit(s.creditPrinted) ? parseInt(s.creditPrinted, 10) : creditTotal(s.credit);
  const FAIL_GRADE = /^(F|AB|ABS)$/i;
  const resultWord = v => { const s = String(v == null ? '' : v).trim().toLowerCase();
    if (/^(p|pass|passed)$/.test(s)) return 'Pass'; if (/^(f|fail|failed)$/.test(s)) return 'Fail'; return String(v == null ? '' : v).trim(); };

  // ---- PDF internal arithmetic (independent of the TR)
  function selfCheck(p) {
    const reg = p.reg, nm = p.name || '', rows = [];
    const add = (check, scope, formula, pdfVal, computed, same) => {
      let result;
      if (isBlank(pdfVal)) result = 'BLANK';
      else if (isBlank(computed)) result = 'N/A';
      else result = (same ? same(pdfVal, computed) : String(pdfVal).trim() === String(computed).trim()) ? 'OK' : 'ERROR';
      rows.push({ reg, nm, check, scope, formula, pdfVal: isBlank(pdfVal) ? '(blank)' : pdfVal, computed: isBlank(computed) ? '—' : computed, result });
    };
    p.subjects.forEach(s => {
      const exp = (isBlank(s.gp) || isBlank(s.creditPrinted)) ? null : num(s.gp) * subjCredit(s);
      add('Credit Points', s.code || s.name || '(no code)', 'Grade Points × Credits', s.cp, exp);
    });
    add('Total Credit Points', 'Total', 'Σ subject Credit Points Earned', p.totalCp,
      p.subjects.reduce((a, s) => a + (isBlank(s.cp) ? 0 : num(s.cp)), 0));
    add('Total Credits', 'Total', 'Σ subject Credits', p.totalCredits, p.subjects.reduce((a, s) => a + subjCredit(s), 0));
    add('Maximum Credit Points', 'Total', '10 × Total Credits', p.maxCreditPoints,
      isBlank(p.totalCredits) ? null : 10 * num(p.totalCredits));
    const sgpaExp = (isBlank(p.totalCp) || isBlank(p.totalCredits) || num(p.totalCredits) === 0) ? null : r1(num(p.totalCp) / num(p.totalCredits));
    add('SGPA', 'Total', 'Total Credit Points Earned ÷ Total Credits', isBlank(p.sgpa) ? p.sgpa : r1(p.sgpa), sgpaExp);
    const expRes = p.subjects.length ? (p.subjects.some(s => FAIL_GRADE.test(String(s.grade || '').trim())) ? 'Fail' : 'Pass') : null;
    add('Result', 'Total', 'Fail if any grade is F, else Pass', p.result, expRes, (a, b) => resultWord(a) === b);
    return rows;
  }

  // ---- marksheet vs TR (same locked rules as Tool 01)
  const isRealSubject = s => !!(String(s.name || '').trim() || String(s.code || '').trim() || String(s.credit || '').trim() || !isBlank(s.marks));
  function makePairer(trSubjects) {
    const pool = (trSubjects || []).map((s, i) => ({ s, i, used: false }));
    const byCode = new Map(), byName = new Map();
    pool.forEach(e => {
      const c = String(e.s.code || '').trim().toUpperCase(); if (c && !byCode.has(c)) byCode.set(c, e);
      const n = norm(e.s.name); if (n && !byName.has(n)) byName.set(n, e);
    });
    const toks = s => new Set(norm(s).split(/[^a-z0-9]+/).filter(w => w.length > 2));
    function fuzzy(name) {
      const a = toks(name); if (!a.size) return null;
      let best = null, bestScore = 0;
      pool.forEach(e => {
        if (e.used) return; const b = toks(e.s.name); if (!b.size) return;
        let inter = 0; a.forEach(w => { if (b.has(w)) inter++; });
        const sc = inter / Math.max(a.size, b.size); if (sc > bestScore) { bestScore = sc; best = e; }
      });
      return bestScore >= 0.6 ? best : null;
    }
    function pair(pj) {
      const c = String(pj.code || '').trim().toUpperCase();
      let e = c ? byCode.get(c) : null;
      if (e && !e.used) { e.used = true; return { e, how: 'code' }; }
      const n = norm(pj.name); e = n ? byName.get(n) : null;
      if (e && !e.used) { e.used = true; return { e, how: 'name' }; }
      e = fuzzy(pj.name); if (e) { e.used = true; return { e, how: 'fuzzy' }; }
      return null;
    }
    return { pool, pair };
  }

  function verify(pdfRec, tr, opts) {
    opts = opts || {};
    const flags = [], comps = [], subjmap = [], subjcodemap = [];
    const reg = pdfRec.reg, nm = pdfRec.name || '(no name)';
    function cmp(sec, field, pv, tv, forceState) {
      const pb = isBlank(pv), tb = isBlank(tv);
      const PV = pb ? '(blank)' : pv, TV = tb ? '(blank)' : tv;
      if (pb || tb) {
        const both = pb && tb;
        comps.push({ reg, nm, sec, field, pv: PV, tv: TV, st: both ? 'MATCH' : 'MISMATCH' });
        flags.push({ reg, nm, cat: 'Blank Value', sec, field, pv: PV, tv: TV, sev: both ? 'Minor' : 'Major',
          note: both ? 'Both blank — matches but flagged (TruScholar blank glitch)' : (pb ? 'PDF blank, TR has value' : 'TR blank, PDF has value') });
        return { addFieldFlag: false };
      }
      const st = forceState || (String(pv).trim() === String(tv).trim() ? 'MATCH' : 'MISMATCH');
      comps.push({ reg, nm, sec, field, pv: PV, tv: TV, st });
      return { addFieldFlag: st === 'MISMATCH' };
    }
    if (cmp('Student', 'Name', pdfRec.name, tr.name).addFieldFlag)
      flags.push({ reg, nm, cat: 'Name Mismatch', sec: 'Student', field: 'Name', pv: pdfRec.name, tv: tr.name, sev: 'Minor', note: 'Exact-match rule' });
    const ps = semNum(pdfRec.sem), ts = semNum(tr.sem);
    if (ps != null && ts != null) {
      if (cmp('Student', 'Semester', pdfRec.sem, tr.sem, ps === ts ? 'MATCH' : 'MISMATCH').addFieldFlag)
        flags.push({ reg, nm, cat: 'Semester Mismatch', sec: 'Student', field: 'Semester', pv: pdfRec.sem, tv: tr.sem, sev: 'Major', note: '' });
    } else cmp('Student', 'Semester', pdfRec.sem, tr.sem);

    const { pool, pair } = makePairer(tr.subjects);
    pdfRec.subjects.forEach(pj => {
      const label = pj.code || pj.name || '(no code)';
      const hit = pair(pj);
      if (!hit) {
        flags.push({ reg, nm, cat: 'Subject Missing', sec: label, field: 'Subject', pv: 'on PDF', tv: 'not in TR', sev: 'Major', note: 'No TR block matched by code or by course name' });
        comps.push({ reg, nm, sec: label, field: 'Subject present', pv: label, tv: 'NOT IN TR', st: 'MISMATCH' });
        subjcodemap.push({ reg, pdfName: pj.name, trName: '(not in TR)', pdfCode: String(pj.code || '').trim() || '(blank)', trCode: '—', status: 'Mismatch', note: 'Subject on PDF has no matching TR block' });
        return;
      }
      const tj = hit.e.s;
      const sec = pj.code || tj.code || tj.name || label;
      {
        const pcRaw = String(pj.code || '').trim(), tcRaw = String(tj.code || '').trim();
        let cstat, cnote;
        if (!pcRaw && !tcRaw) { cstat = 'Missing'; cnote = 'Neither PDF nor TR carries a course code'; }
        else if (!pcRaw) { cstat = 'Missing'; cnote = 'PDF has no course code — paired on ' + hit.how; }
        else if (!tcRaw) { cstat = 'Missing'; cnote = 'TR block has no course code — paired on ' + hit.how; }
        else if (pcRaw.toUpperCase() === tcRaw.toUpperCase()) { cstat = 'Exact'; cnote = ''; }
        else { cstat = 'Mismatch'; cnote = 'Codes differ — paired on ' + (hit.how === 'code' ? 'code' : 'course name'); }
        subjcodemap.push({ reg, pdfName: pj.name, trName: tj.name, pdfCode: (pj.cc && pj.cc.token) || pcRaw || '(blank)', trCode: tj.codeRaw || tcRaw || '(blank)', status: cstat, note: cnote });
      }
      if (hit.how !== 'code') {
        const trCode = String(tj.code || '').trim();
        comps.push({ reg, nm, sec, field: 'Course Code', pv: pj.code || '(blank)', tv: trCode || '(blank)', st: 'VARIANT' });
        flags.push({ reg, nm, cat: 'Subject Code Mismatch', sec, field: 'Course Code', pv: pj.code || '(blank)', tv: trCode || '(blank)',
          sev: 'Info', note: trCode ? 'Codes differ — paired on course name' : 'TR block has no course code — paired on course name' });
      }
      const normName = s => norm(s).replace(/\s*[-–—]\s*/g, '-');
      const rawEq = String(pj.name).trim() === String(tj.name).trim(),
        normEq = norm(pj.name) === norm(tj.name) || normName(pj.name) === normName(tj.name);
      let nstat, smstat, note;
      if (rawEq) { nstat = 'MATCH'; smstat = 'Exact'; note = ''; }
      else if (normEq) { nstat = 'VARIANT'; smstat = 'Cosmetic variant'; note = '&/and, spacing or case only'; }
      else { nstat = 'MISMATCH'; smstat = 'MISMATCH'; note = 'Names differ — check mapping'; }
      if (hit.how !== 'code') note = (note ? note + '; ' : '') + 'paired on course name';
      comps.push({ reg, nm, sec, field: 'Course Name', pv: pj.name, tv: tj.name, st: nstat });
      subjmap.push({ reg, code: sec, pdfName: pj.name, trName: tj.name, status: smstat, note });
      if (nstat === 'MISMATCH') flags.push({ reg, nm, cat: 'Subject Name Mismatch', sec, field: 'Course Name', pv: pj.name, tv: tj.name, sev: 'Major', note: 'Possible mis-mapping' });
      else if (nstat === 'VARIANT') flags.push({ reg, nm, cat: 'Subject Name Variant', sec, field: 'Course Name', pv: pj.name, tv: tj.name, sev: 'Info', note: 'Cosmetic only' });
      {
        const cs = (isBlank(pj.credit) || isBlank(tj.credit)) ? undefined : (creditMatch(pj.credit, tj.credit) ? 'MATCH' : 'MISMATCH');
        if (cmp(sec, 'Credit (T-P-PR)', pj.credit, tj.credit, cs).addFieldFlag)
          flags.push({ reg, nm, cat: 'Credit Structure Mismatch', sec, field: 'Credit (T-P-PR)', pv: pj.credit, tv: tj.credit, sev: 'Major',
            note: 'Marksheet credit ' + pj.creditPrinted + (pj.cc && pj.cc.hasBracket ? ' [' + pj.cc.sfx + ']' : '') + ' read as ' + pj.credit });
      }
      [['Grade', pj.grade, tj.grade, 'Grade Mismatch'], ['Grade Points', pj.gp, tj.gp, 'Grade Point Mismatch'],
       ['Credit Points', pj.cp, tj.cp, 'Credit Point Mismatch']]
        .forEach(([f, pv, tv, cat]) => { if (cmp(sec, f, pv, tv).addFieldFlag) flags.push({ reg, nm, cat, sec, field: f, pv, tv, sev: 'Major', note: '' }); });
    });
    pool.forEach(e => {
      if (e.used || !isRealSubject(e.s)) return;
      const lbl = e.s.code || e.s.name || ('TR column ' + (e.s.col + 1));
      flags.push({ reg, nm, cat: 'Subject Missing', sec: lbl, field: 'Subject', pv: 'not on PDF', tv: 'in TR', sev: 'Major',
        note: e.s.code ? 'TR subject absent on marksheet' : 'TR subject (no course code) absent on marksheet' });
      comps.push({ reg, nm, sec: lbl, field: 'Subject present', pv: 'NOT ON PDF', tv: e.s.name || lbl, st: 'MISMATCH' });
      subjcodemap.push({ reg, pdfName: '(not on PDF)', trName: e.s.name || lbl, pdfCode: '—', trCode: e.s.codeRaw || String(e.s.code || '').trim() || '(blank)', status: 'Mismatch', note: 'TR subject absent on marksheet' });
    });
    // ---- totals printed on both
    [['Total Credit Points', pdfRec.totalCp, tr.totalCp, 'Total Credit Points Mismatch', false],
     ['SGPA', pdfRec.sgpa, tr.sgpa, 'SGPA Mismatch', true]]
      .forEach(([f, pv, tv, cat, dp]) => {
        const PV = dp && !isBlank(pv) ? r1(pv) : (isBlank(pv) ? pv : num(pv)), TV = dp && !isBlank(tv) ? r1(tv) : (isBlank(tv) ? tv : num(tv));
        if (cmp('Total', f, PV, TV).addFieldFlag) flags.push({ reg, nm, cat, sec: 'Total', field: f, pv: PV, tv: TV, sev: 'Major', note: dp ? '1-dp rule' : '' });
      });
    {
      const pw = resultWord(pdfRec.result), tw = resultWord(tr.remark);
      const st = (isBlank(pdfRec.result) || isBlank(tr.remark)) ? undefined : (pw === tw ? 'MATCH' : 'MISMATCH');
      if (cmp('Total', 'Result', pdfRec.result, tr.remark, st).addFieldFlag)
        flags.push({ reg, nm, cat: 'Result Mismatch', sec: 'Total', field: 'Result', pv: pdfRec.result, tv: tr.remark, sev: 'Major', note: 'TR Remark P = Pass, F = Fail' });
    }
    // ---- derived from the TR's subjects
    const trSubjects = tr.subjects.filter(isRealSubject);
    let totCred = 0;
    trSubjects.forEach(s => { totCred += isBareCredit(s.creditNum) ? parseInt(s.creditNum, 10) : creditTotal(s.credit); });
    const pdfTotCred = isBlank(pdfRec.totalCredits) ? null : num(pdfRec.totalCredits);
    if (cmp('Total (derived)', 'Total Credits (Σ credits)', pdfTotCred, totCred).addFieldFlag)
      flags.push({ reg, nm, cat: 'Total Credits Mismatch', sec: 'Total', field: 'Total Credits (Σ credits)', pv: pdfTotCred, tv: totCred, sev: 'Major', note: 'Marksheet Total Credits vs Σ of TR subject credits' });
    const pdfMax = isBlank(pdfRec.maxCreditPoints) ? null : num(pdfRec.maxCreditPoints);
    if (cmp('Total (derived)', 'Maximum Credit Points (=10×credits)', pdfMax, 10 * totCred).addFieldFlag)
      flags.push({ reg, nm, cat: 'Grand Total Credit Points Mismatch', sec: 'Total', field: 'Maximum Credit Points (=10×credits)', pv: pdfMax, tv: 10 * totCred, sev: 'Major', note: 'Expected = 10 × Total Credits (derived from TR)' });
    if (pdfMax != null && pdfTotCred != null && pdfMax !== 10 * pdfTotCred)
      flags.push({ reg, nm, cat: 'Grand Total Credit Points Mismatch', sec: 'Total', field: 'Maximum Credit Points vs 10×Total Credits (PDF-internal)', pv: pdfMax, tv: 10 * pdfTotCred, sev: 'Major', note: 'Marksheet is internally inconsistent' });
    return { flags, comps, subjmap, subjcodemap };
  }

  // ---- course code format: shape, bracket vs TR T-P-PR, credit number vs TR
  function codeFormatCheck(p, tr, ps) {
    const reg = p && p.reg || '', nm = p && p.name || '', flags = [], detail = [];
    const { pair } = makePairer(tr && tr.subjects || []);
    ((p && p.subjects) || []).forEach(sj => {
      const f = sj.cc || {};
      const hit = tr ? pair(sj) : null, t = hit ? hit.e.s : null;
      const label = sj.code || sj.name || '(no code)';
      if (!f.hasBracket) {
        detail.push({ reg, nm, token: label, name: sj.name || '', shape: 'ERROR', creditPrinted: sj.creditPrinted || '', derivedTPPR: '—',
          trTPPR: t ? String(t.credit || '') : '(no TR match)', expSfx: t ? ('[' + (tpprToSfx(t.credit) || t.codeSfx || '—') + ']') : '—',
          sfxResult: 'ERROR', trCreditNum: t ? String(t.creditNum || '') : '—', credResult: 'N/A',
          note: 'This row prints no [T]/[P]/[PR] bracket after the course code' });
        flags.push({ reg, nm, cat: 'Course Code Suffix Missing', sec: label, field: 'Course Code', pv: label, tv: 'AAA999 [T|P|PR]', sev: 'Major',
          note: 'Every WMBA / AMBA course code must end in [T], [P] or [PR]' });
        return;
      }
      if (!f.exact) flags.push({ reg, nm, cat: 'Course Code Format Error', sec: label, field: 'Course Code', pv: f.token, tv: 'AAA999 [T|P|PR]', sev: 'Major', note: f.shapeNote });
      let trTPPR = t ? String(t.credit || '').trim() : '', src = 'TR T-P-PR row', exp = tpprToSfx(trTPPR);
      if (!exp && ps && t) {
        const v = (ps.map && ps.map[String(t.code || '').toUpperCase()]) || (ps.nameMap && ps.nameMap[norm(t.name)]) || null;
        if (v) { trTPPR = v; exp = tpprToSfx(v); src = 'Program Structure sheet'; }
      }
      if (!exp && t && /^(T|P|PR)$/.test(t.codeSfx || '')) { exp = t.codeSfx; src = 'TR course code ' + (t.codeRaw || ''); }
      let sfxResult, note = '';
      if (!t) { sfxResult = 'N/A'; note = 'No matching TR subject — the bracket could not be checked'; }
      else if (!exp) { sfxResult = 'N/A'; note = 'The TR gives no T-P-PR position for this subject, so no bracket can be derived'; }
      else if (f.sfx === exp) { sfxResult = 'OK'; note = (trTPPR || '') + ' → [' + exp + '] (from the ' + src + ')'; }
      else {
        sfxResult = 'ERROR';
        note = 'TR shows ' + (trTPPR || exp) + ' → the bracket must be [' + exp + '], but the marksheet prints [' + f.sfx + '] (from the ' + src + ')';
        flags.push({ reg, nm, cat: 'Course Code Suffix Mismatch', sec: label, field: 'Course Code Suffix', pv: '[' + f.sfx + ']', tv: '[' + exp + ']', sev: 'Major',
          note: 'TR credit structure ' + (trTPPR || '') + ' (' + src + ') means this subject must print [' + exp + ']' });
      }
      let trNum = t ? String(t.creditNum == null ? '' : t.creditNum).trim() : '';
      if (t && !trNum && isTpprStr(trTPPR)) trNum = String(creditTotal(trTPPR));
      let credResult;
      if (!t) credResult = 'N/A';
      else if (!trNum) { credResult = 'N/A'; note += (note ? '. ' : '') + 'The TR carries no credit number for this subject'; }
      else if (parseInt(f.creditPrinted, 10) === parseInt(trNum, 10)) credResult = 'OK';
      else {
        credResult = 'ERROR';
        flags.push({ reg, nm, cat: 'Credit Number Mismatch', sec: label, field: 'Credit (number)', pv: f.creditPrinted, tv: trNum, sev: 'Major',
          note: 'The marksheet prints credit ' + f.creditPrinted + '; the TR credit-number row says ' + trNum });
      }
      detail.push({ reg, nm, token: f.token, name: sj.name || '', shape: f.exact ? 'OK' : 'ERROR',
        creditPrinted: f.creditPrinted, derivedTPPR: f.derivedTPPR || '—', trTPPR: trTPPR || (t ? '(none)' : '(no TR match)'),
        expSfx: exp ? '[' + exp + ']' : '—', sfxResult, trCreditNum: trNum || '—', credResult,
        note: (f.exact ? '' : f.shapeNote + (note ? '. ' : '')) + note });
    });
    return { flags, detail };
  }

  // ---- Category must equal the one chosen in the page's dropdown
  function categoryCheck(p, expected) {
    const reg = p.reg, nm = p.name || '', comps = [], flags = [];
    const pv = p.category, exp = String(expected || '').trim();
    if (!exp) return { comps, flags };
    if (isBlank(pv)) {
      comps.push({ reg, nm, sec: 'Student', field: 'Category', pv: '(blank)', tv: exp, st: 'MISMATCH' });
      flags.push({ reg, nm, cat: 'Blank Value', sec: 'Student', field: 'Category', pv: '(blank)', tv: exp, sev: 'Major', note: 'Category is printed with no value beside it' });
    } else if (norm(pv) === norm(exp)) {
      comps.push({ reg, nm, sec: 'Student', field: 'Category', pv, tv: exp, st: 'MATCH' });
    } else {
      comps.push({ reg, nm, sec: 'Student', field: 'Category', pv, tv: exp, st: 'MISMATCH' });
      flags.push({ reg, nm, cat: 'Category Mismatch', sec: 'Student', field: 'Category', pv, tv: exp, sev: 'Major', note: 'Marksheet category differs from the category selected for this run' });
    }
    return { comps, flags };
  }

  // ---- identity fields must carry data
  function dataFilledCheck(p) {
    const reg = p.reg, nm = p.name || '', rows = [], flags = [];
    const isPlaceholder = v => {
      if (isBlank(v)) return true;
      const cleaned = String(v).trim().replace(/[\s\-–—.·_]/g, '');
      return cleaned === '' || /^(n\/?a|na|null|nil|none|tbd|xxxx+)$/i.test(cleaned);
    };
    [['Name of Student', p.name], ['Registration No.', p.reg], ['Category', p.category], ['School Name', p.school],
     ['Programme', p.program], ['Specialization', p.spec], ['Semester', p.sem], ['Date of Publication', p.pubDate]]
      .forEach(([label, val]) => {
        const empty = isPlaceholder(val);
        rows.push({ reg, nm, check: 'Data Filled', scope: label, formula: 'Field must contain data (not blank / placeholder)',
          pdfVal: isBlank(val) ? '(blank)' : String(val), computed: 'data present', result: empty ? 'ERROR' : 'OK',
          note: empty ? 'Label is printed but no value beside it' : '' });
        if (empty) flags.push({ reg, nm, cat: 'Gradesheet Data Missing', sec: 'Data', field: label, pv: isBlank(val) ? '(blank)' : String(val),
          tv: 'data expected', sev: 'Major', note: `"${label}" is printed on the marksheet with no value beside it (TruScholar blank-field glitch)` });
      });
    return { rows, flags };
  }

  // ---- empty printed cells (subject rows and footer)
  function blankCellCheck(p) {
    const reg = p.reg, nm = p.name || '', rows = [], flags = [], missing = {};
    p.subjects.forEach(sj => {
      const scope = sj.code || sj.name || '(no code)';
      const empty = [['Credits', sj.creditPrinted], ['Grade', sj.grade], ['Grade Points', sj.gp], ['Credit Points', sj.cp]]
        .filter(([, v]) => isBlank(v)).map(([c]) => c);
      rows.push({ reg, nm, check: 'Printed Cell', scope, formula: 'Every cell of a printed subject row must carry a value',
        pdfVal: empty.length ? empty.join(', ') + ' blank' : 'all cells printed', computed: 'all cells printed', result: empty.length ? 'ERROR' : 'OK' });
      empty.forEach(c => (missing[c] = missing[c] || []).push(scope));
    });
    Object.keys(missing).forEach(c => {
      flags.push({ reg, nm, cat: 'Blank Cell on Gradesheet', sec: 'Subject table', field: c, pv: '(blank)', tv: 'a printed value', sev: 'Major',
        note: `“${c}” is empty on ${missing[c].length} of ${p.subjects.length} subject row(s): ${missing[c].join(', ')}` });
    });
    if (p.subjects.length) {
      const foot = [['Total Credits', p.totalCredits], ['Maximum Credit Points', p.maxCreditPoints],
        ['Total Credit Points Earned', p.totalCp], ['SGPA', p.sgpa], ['Result', p.result]].filter(([, v]) => isBlank(v)).map(([k]) => k);
      rows.push({ reg, nm, check: 'Printed Cell', scope: 'Footer', formula: 'Every footer total must carry a value',
        pdfVal: foot.length ? foot.join(', ') + ' blank' : 'all cells printed', computed: 'all cells printed', result: foot.length ? 'ERROR' : 'OK' });
      foot.forEach(k => flags.push({ reg, nm, cat: 'Blank Cell on Gradesheet', sec: 'Footer', field: k, pv: '(blank)', tv: 'a printed value', sev: 'Major',
        note: `The footer prints no value for "${k}"` }));
    }
    return { rows, flags };
  }

  // ---- duplicate subjects within one document (unchanged from Tool 01)
  function duplicateCheck(subjects, source, reg, nm) {
    source = source || 'PDF'; reg = reg || ''; nm = nm || '';
    const rows = [], flags = [];
    const subs = (subjects || []).map((s, i) => ({ i, code: String(s.code || '').trim(), name: String(s.name || '').trim(),
      codeKey: String(s.code || '').trim().toUpperCase(), nameKey: norm(s.name) }));
    const byCode = new Map(), byName = new Map();
    subs.forEach(s => {
      if (s.codeKey) (byCode.get(s.codeKey) || byCode.set(s.codeKey, []).get(s.codeKey)).push(s);
      if (s.nameKey) (byName.get(s.nameKey) || byName.set(s.nameKey, []).get(s.nameKey)).push(s);
    });
    const detail = g => g.map(x => `${x.code || '(no code)'} — ${x.name || '(no name)'}`).join('   ||   ');
    byCode.forEach((group, code) => {
      if (group.length < 2) return;
      const names = [...new Set(group.map(g => g.name).filter(Boolean))];
      const cat = names.length <= 1 ? 'Duplicate Course Code' : 'Same Code / Different Name';
      const note = names.length <= 1 ? `Course code "${code}" appears on ${group.length} rows (${source})`
        : `Course code "${code}" is used for ${names.length} different course names: ${names.join('  ≠  ')} (${source})`;
      rows.push({ reg, nm, source, type: cat, key: code, detail: detail(group), count: group.length, result: 'DUPLICATE' });
      flags.push({ reg, nm, cat, sec: source + ' subject table', field: 'Course Code', pv: code, tv: 'unique code expected', sev: 'Major', note });
    });
    byName.forEach(group => {
      if (group.length < 2) return;
      const codes = [...new Set(group.map(g => g.codeKey).filter(Boolean))];
      const cat = codes.length <= 1 ? 'Duplicate Course Name' : 'Same Name / Different Code';
      const shown = group[0].name;
      const note = codes.length <= 1 ? `Course name "${shown}" appears on ${group.length} rows (${source})`
        : `Course name "${shown}" is printed under ${codes.length} different codes: ${codes.join('  ≠  ')} (${source})`;
      rows.push({ reg, nm, source, type: cat, key: shown, detail: detail(group), count: group.length, result: 'DUPLICATE' });
      flags.push({ reg, nm, cat, sec: source + ' subject table', field: 'Course Name', pv: shown, tv: 'unique course name expected', sev: 'Major', note });
    });
    return { rows, flags };
  }

  // ---- student photo (same decision table as Tool 01)
  function photoCheck(p, info) {
    const reg = p.reg, nm = p.name || '', rows = [];
    const photo = info ? info.photo : null;
    const c = photo ? photo.content : null, fc = photo ? (photo.face || null) : null;
    let result, sev, note, pdfVal, flagCat = null, flagPv = null;
    const faceDesc = fc ? ('face ' + (fc.faceFound ? 'detected' : 'not detected')
      + (fc.votes ? (' in ' + fc.votes + '/' + fc.passes + ' CLAHE passes') : '')
      + (fc.sizePct != null ? (', face ≈' + fc.sizePct + '% of box') : '')
      + (fc.votes ? (', eyes ' + fc.eyes + '/2, nose ' + (fc.nose ? 'yes' : 'no')) : '')
      + ', sharpness ' + fc.blurScore + (fc.blurry ? ' (blurry)' : '')) : '';
    if (photo && fc && fc.faceFound) {
      result = 'OK'; sev = 'Info'; note = 'Student photo verified — ' + faceDesc;
      pdfVal = fc.confidence === 'high' ? 'photo present (face verified)' : 'photo present (face detected)';
    } else if (photo && fc && photo.contentOK === false) {
      result = 'ERROR'; sev = 'Major'; pdfVal = 'blank/placeholder box'; flagCat = 'Blank Photo Box'; flagPv = 'blank/placeholder box';
      note = 'An image occupies the photo box but its pixels are near-uniform (' + (c ? ('std ' + c.std + ', ' + c.uniqueTones + ' tones') : 'flat fill') + ') and no face was detected — looks like a blank/placeholder box, not a real photo';
    } else if (photo && fc && fc.confidence === 'none' && fc.blurry) {
      result = 'ERROR'; sev = 'Major'; pdfVal = 'unclear / blurred photo'; flagCat = 'Unclear Photo'; flagPv = 'blurred, no face detected';
      note = 'An image is in the photo box but no face could be detected and it is too blurred to verify — ' + faceDesc;
    } else if (photo && fc) {
      result = 'OK'; sev = 'Info'; note = 'Student photo region present but the face could not be confirmed — please spot-check (' + faceDesc + ')';
      pdfVal = fc.confidence === 'low' ? 'photo present (face unconfirmed)' : 'photo present (no face detected)';
    } else if (photo && photo.contentOK === true) {
      result = 'OK'; sev = 'Info'; pdfVal = 'photo present (verified)';
      note = 'Student photo present and verified by pixel content (varied tones' + (c && c.skinFrac >= 0.02 ? ', skin tones detected' : '') + ')';
    } else if (photo && photo.contentOK === false) {
      result = 'ERROR'; sev = 'Major'; pdfVal = 'blank/placeholder box'; flagCat = 'Blank Photo Box'; flagPv = 'blank/placeholder box';
      note = 'An image occupies the photo box but its pixels are near-uniform (' + (c ? ('std ' + c.std + ', ' + c.uniqueTones + ' tones') : 'flat fill') + ') — looks like a blank/placeholder box, not a real photo';
    } else if (photo) {
      result = 'OK'; sev = 'Info'; pdfVal = 'photo present';
      note = 'Student photo region present (top-right image detected)' + (c && c.verdict === 'uncertain' ? ' — content atypical for a face; please spot-check' : '; pixel content could not be verified');
    } else {
      result = 'ERROR'; sev = 'Major'; pdfVal = 'not found'; flagCat = 'Missing Photo'; flagPv = 'no photo';
      note = (info && info.imageCount > 0) ? 'No student photo detected in the top-right corner (other images exist, but none matches a photo)' : 'No student photo found on the marksheet';
    }
    rows.push({ reg, nm, check: 'Student Photo', scope: 'Document', formula: 'Gradesheet must show a student photo', pdfVal, computed: 'photo present', result,
      photoFound: !!photo, photoPixel: c, photoFace: fc, photoNote: note });
    const flags = result === 'ERROR' ? [{ reg, nm, cat: flagCat || 'Missing Photo', sec: 'Document', field: 'Student Photo', pv: flagPv || 'no photo', tv: 'student photo expected', sev, note }] : [];
    return { rows, flags };
  }

  // ================================================================ one marksheet, all checks
  // Mirrors the per-PDF body of Tool 01's run() so the page only has to collect.
  function checkGradesheet({ rec, info, tr, category, ps }) {
    const out = { self: [], flags: [], comps: [], subjmap: [], subjcodemap: [], dup: [], f4: [], docFlagCount: 0, status: null };
    const doc = x => { out.flags.push(x); out.docFlagCount++; };
    selfCheck(rec).forEach(x => out.self.push(x));
    [photoCheck(rec, info), dataFilledCheck(rec), blankCellCheck(rec)].forEach(chk => { chk.rows.forEach(x => out.self.push(x)); chk.flags.forEach(doc); });
    const cat = categoryCheck(rec, category);
    cat.comps.forEach(x => out.comps.push(x)); cat.flags.forEach(doc);
    const d = duplicateCheck(rec.subjects, 'PDF', rec.reg, rec.name || '');
    d.rows.forEach(x => out.dup.push(x)); d.flags.forEach(doc);
    if (tr) {
      const dt = duplicateCheck(tr.subjects, 'TR', tr.reg, tr.name || '');
      dt.rows.forEach(x => out.dup.push(x)); dt.flags.forEach(x => out.flags.push(x));
    }
    const cf = codeFormatCheck(rec, tr, ps);
    cf.detail.forEach(x => out.f4.push(x)); cf.flags.forEach(doc);
    if (!tr) {
      out.flags.push({ reg: rec.reg, nm: rec.name || '', cat: 'Missing in TR', sec: 'Student', field: 'Presence', pv: 'present in PDF', tv: 'absent in TR', sev: 'Critical', note: 'No matching Reg. No. in TR' });
      out.status = { reg: rec.reg, namePdf: rec.name, nameTr: 'NOT IN TR', status: 'FLAGGED', nflags: out.flags.length };
      return out;
    }
    const v = verify(rec, tr, { ps });
    v.flags.forEach(x => out.flags.push(x)); v.comps.forEach(x => out.comps.push(x));
    v.subjmap.forEach(x => out.subjmap.push(x)); v.subjcodemap.forEach(x => out.subjcodemap.push(x));
    const n = out.flags.filter(f => f.sev !== 'Info').length;
    out.status = { reg: rec.reg, namePdf: rec.name, nameTr: tr.name, status: n ? 'FLAGGED' : 'CLEAN', nflags: n };
    return out;
  }

  return {
    CATEGORIES, norm, r1, num, isBlank, regKey, semNum,
    creditParts, creditMatch, isTpprStr, sfxToTPPR, tpprToSfx, splitTrCode, codeShape,
    detectHeader, detectSubjectBlocks, parseTR, parseTRForced, buildProgramStructure, TR_FORMAT_NAMES,
    parseSubjectRow, parseMarksheet,
    selfCheck, verify, codeFormatCheck, categoryCheck, dataFilledCheck, blankCellCheck, duplicateCheck, photoCheck,
    checkGradesheet,
  };
}));
