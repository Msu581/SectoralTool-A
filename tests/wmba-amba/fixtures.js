'use strict';
// Test fixtures for Tool 03 (WMBA / AMBA marksheet verification).
//
// makeTR() builds a TR sheet as SheetJS hands it to the page (array of rows),
// in the exact layout of the real WMBA TR workbook:
//   row 0  Sl. No. | Name | Reg. No.: | Semester | Batch | Program | (blank) | <course name> ...
//   row 1  course codes            "MCL639 (T)"
//   row 2  credit structure        "3-0-0"
//   row 3  credit number           3
//   row 4  sub-header              CWA Marks (50) | End Term (50) | Grace | Total (100) |
//                                  Result | Grade Point (Gi) | Letter Grade | Earned Credit | CiGi
//   row 5+ one row per student
// followed by the tail: ΣCiGi (Total) | Earned Credit | SGPA | Remark | TOTAL | PERCENTAGE

const SUBH = ['CWA Marks (50)', 'End Term (50)', 'Grace', 'Total (100)', 'Result',
  'Grade Point (Gi)', 'Letter Grade', 'Earned Credit', 'CiGi'];

const COURSES = [
  { code: 'MCL639 (T)',  name: 'Consumer Behaviour and Market Research', tppr: '3-0-0',  n: 3 },
  { code: 'MCL640 (T)',  name: 'Digital Marketing',                      tppr: '3-0-0',  n: 3 },
  { code: 'MCL641 (T)',  name: 'Marketing Analytics',                    tppr: '3-0-0',  n: 3 },
  { code: 'MCP403 (P)',  name: 'Live Project - 2',                       tppr: '0-4-0',  n: 4 },
  { code: 'MCP407 (PR)', name: 'On the Job Training – 4',            tppr: '0-0-10', n: 10 },
];

// grades per course: [grade, gp, cp]
const GOOD_GRADES = [['A+', 9, 27], ['A', 8, 24], ['A+', 9, 27], ['P', 4, 16], ['P', 4, 40]];

function makeTR(students, courses) {
  courses = courses || COURSES;
  const lead = 7; // Sl, Name, Reg, Sem, Batch, Program, blank
  const W = 9;
  const r0 = ['Sl. No.', 'Name', 'Reg. No.:', 'Semester', 'Batch', 'Program', null];
  const r1 = new Array(lead).fill(null), r2 = new Array(lead).fill(null),
        r3 = new Array(lead).fill(null), r4 = new Array(lead).fill(null);
  courses.forEach(c => {
    r0.push(c.name, ...new Array(W - 1).fill(null));
    r1.push(c.code, ...new Array(W - 1).fill(null));
    r2.push(c.tppr, ...new Array(W - 1).fill(null));
    r3.push(c.n, ...new Array(W - 1).fill(null));
    r4.push(...SUBH);
  });
  r0.push('ΣCiGi (Total)', 'Earned Credit', 'SGPA', 'Remark', 'TOTAL', 'PERCENTAGE');
  [r1, r2, r3, r4].forEach(r => r.push(null, null, null, null, null, null));
  const rows = [r0, r1, r2, r3, r4];
  students.forEach((s, i) => {
    const row = [i + 1, s.name, s.reg, s.sem, s.batch, s.program, null];
    s.grades.forEach(([g, gp, cp], k) => {
      row.push(20, 50, null, 70, g === 'F' ? 'F' : 'P', gp, g, g === 'F' ? null : courses[k].n, cp);
    });
    row.push(s.totalCp, s.earned, s.sgpa, s.remark, 350, 70);
    rows.push(row);
  });
  return rows;
}

const GOOD_STUDENT = {
  name: 'Test Student', reg: 250122800001, sem: 4, batch: 2, program: 'Marketing',
  grades: GOOD_GRADES, totalCp: 134, earned: 23, sgpa: 5.8, remark: 'P',
};

// Marksheet lines exactly as the page's extractLines() returns them for the
// sample AMBA marksheet (pdf.js text grouped into visual lines).
function marksheetLines(over) {
  const o = Object.assign({
    name: 'Test Student', reg: '250122800001', category: 'Work Integrated',
    sem: 'Fourth Semester', rows: [
      'MCL639 [T] Consumer Behaviour and Market Research 3 A+ 9 27',
      'MCL640 [T] Digital Marketing 3 A 8 24',
      'MCL641 [T] Marketing Analytics 3 A+ 9 27',
      'MCP403 [P] Live Project - 2 4 P 4 16',
      'MCP407 [PR] On the Job Training – 4 10 P 4 40',
    ],
    footer: 'Total Credits: 23 Maximum Credit Points: 230 Total Credit Points Earned: 134 SGPA: 5.8 Result: Pass',
  }, over || {});
  return [
    'GRADE SHEET',
    'Jan - June 2026 Assessment',
    `Name of Student : ${o.name} School Name : SCHOOL OF MANAGEMENT AND COMMERCE`,
    `Registration No. : ${o.reg} Programme : Master of Business Administration`,
    `Category : ${o.category} Specialization : Marketing`,
    `Semester : ${o.sem}`,
    'Credit',
    'Grade',
    'Course Code Course Name Credits Grade Points',
    'Points',
    'Earned',
    ...o.rows,
    o.footer,
    'Dr. Dharmendra Yadav',
    'Date of Publication :10/06/2026',
  ];
}

// The sample PDF as received: the two credit-point cells of the Practical and
// OJT rows are swapped (4 x 4 printed as 40, 4 x 10 printed as 16).
const SAMPLE_AS_RECEIVED_ROWS = [
  'MCL639 [T] Consumer Behaviour and Market Research 3 A+ 9 27',
  'MCL640 [T] Digital Marketing 3 A 8 24',
  'MCL641 [T] Marketing Analytics 3 A+ 9 27',
  'MCP403 [P] Live Project - 2 4 P 4 40',
  'MCP407 [PR] On the Job Training – 4 10 P 4 16',
];

// The Program Structure sheet of the real WMBA workbook.
const PROGRAM_STRUCTURE_ROWS = [
  ['Partner Name', 'Program', 'Semester', 'Subject Name', 'Sub Code', 'Course Type', 'Credit', 'Credit Structure'],
  ['MSU - Crux', 'WMBA', 2, 'Human Resources Management', 'MCL524 (T)', 'Theory', 3, '3-0-0'],
  [null, null, null, 'Live Project - 1', 'MCP402 (P)', 'Practical', 4, '0-4-0'],
  [null, null, null, 'On the Job Training – 2', 'MCP405 (PR)', 'OJT', 10, '0-0-10'],
  [null, null, null, null, null, null, 23, '9-4-10'],
];

module.exports = { COURSES, GOOD_GRADES, GOOD_STUDENT, makeTR, marksheetLines,
  SAMPLE_AS_RECEIVED_ROWS, PROGRAM_STRUCTURE_ROWS };
