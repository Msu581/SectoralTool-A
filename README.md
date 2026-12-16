# CoE Verification Suite

Three previously separate projects merged into one repository.

## Structure

    index.html                        Sign-in portal
    script.js  style.css  season.*    Portal assets
    assets/logo.png
    apps/allinone/index.html          Tool 01 — Gradesheet Verification Tool
    apps/white-vs-original/index.html Tool 02 — Grade Sheet Verification Toolkit
    apps/wmba-amba/index.html         Tool 03 — WMBA / AMBA Marksheet Verification
    apps/wmba-amba/core.js            Tool 03 checks (pure JS, unit-tested)
    tests/                            Unit + end-to-end tests (dev only)

## Tool 03 — WMBA / AMBA Marksheet Verification

Runs Tool 01's checks on Work Integrated (WMBA) and AMBA marksheets only.
Step 1 (TR upload, sheet, TR format, Program Structure) is the same as
Tool 01. Step 2 takes the marksheet PDFs and a **Category** (Work Integrated
or AMBA) that every marksheet must print. There is no Transcript Format
choice. The Excel report is the same workbook as Tool 01's, with the same sheets and columns.

What it checks per marksheet:

- Course code prints as `AAA999 [T|P|PR]`. The bracket must match the TR's
  T-P-PR row: `x-0-0` → `[T]` Theory, `0-x-0` → `[P]` Practical,
  `0-0-x` → `[PR]` Project / OJT. The printed credit number must equal the TR
  credit row.
- Course Name, Credits, Grade, Grade Points, and Credit Points Earned against the TR.
- Name and Semester against the TR. Category against the chosen category.
- Footer: Total Credits = Σ credits, Maximum Credit Points = 10 × Total
  Credits, Total Credit Points Earned = Σ credit points (= TR ΣCiGi),
  SGPA = Earned ÷ Total Credits (= TR SGPA, 1 dp), Result Pass/Fail
  (= TR Remark P/F; Fail when any grade is F).
- As in Tool 01: student photo, blank fields and cells, duplicate subjects,
  missing/extra students, unreadable PDFs.

## Tests

    npm install
    npm test

`tests/wmba-amba/make_fixture_pdfs.py` regenerates the synthetic marksheet
PDFs used by the end-to-end test (needs `reportlab`).

## Running locally

No build step and no dependencies. Serve the folder over HTTP:

    python3 -m http.server 8000

Then open http://localhost:8000

Opening index.html with a file:// path is not recommended — some
browsers restrict the CDN scripts the tools rely on.

## Deploying

Push to GitHub, then Settings -> Pages -> Deploy from branch -> main / (root).
Everything lives at one URL, e.g. https://<user>.github.io/<repo>/

## Editing the tools

apps/allinone/index.html and apps/white-vs-original/index.html are
byte-for-byte copies of the originals. Each is a single self-contained
HTML file. Replace the whole file to update a tool.

Tool 03 is two files: apps/wmba-amba/index.html (page, pdf.js, photo
engine, report export) and apps/wmba-amba/core.js (every check). Keep
them together. If Tool 01's Excel export changes, copy the new
download() into Tool 03 too. A test fails while the two differ.

## Sign-in

The sign-in list is the CREDENTIALS block near the top of script.js.
This is a convenience gate, not security: GitHub Pages serves every
file publicly, so anyone who types /apps/allinone/ directly reaches the
tool without signing in. Do not put confidential data in these tools.
