"""Generate synthetic WMBA / AMBA marksheet PDFs for the end-to-end test.

The layout follows the real marksheet (identity block in two columns, the
subject table with a three-line "Credit Points Earned" heading, the one-line
footer and the Date of Publication). The data is invented — no real student.

    python3 tests/wmba-amba/make_fixture_pdfs.py
"""
import pathlib
from reportlab.lib.pagesizes import A4
from reportlab.pdfgen import canvas

OUT = pathlib.Path(__file__).parent / 'fixtures'
OUT.mkdir(exist_ok=True)

GOOD = [('MCL639 [T]', 'Consumer Behaviour and Market Research', 3, 'A+', 9, 27),
        ('MCL640 [T]', 'Digital Marketing', 3, 'A', 8, 24),
        ('MCL641 [T]', 'Marketing Analytics', 3, 'A+', 9, 27),
        ('MCP403 [P]', 'Live Project - 2', 4, 'P', 4, 16),
        ('MCP407 [PR]', 'On the Job Training – 4', 10, 'P', 4, 40)]
# the defect seen on the real sample: credit points of the P and PR rows swapped,
# plus a wrong bracket on one Theory subject
BAD = [GOOD[0], ('MCL640 [P]',) + GOOD[1][1:], GOOD[2],
       GOOD[3][:5] + (40,), GOOD[4][:5] + (16,)]


def page(path, name, reg, category, rows):
    c = canvas.Canvas(str(path), pagesize=A4)
    W, H = A4
    c.setFont('Helvetica-Bold', 13); c.drawCentredString(W / 2, H - 90, 'GRADE SHEET')
    c.setFont('Helvetica', 10); c.drawCentredString(W / 2, H - 108, 'Jan - June 2026 Assessment')
    y = H - 140
    left = [('Name of Student', name), ('Registration No.', reg), ('Category', category), ('', '')]
    right = [('School Name', 'SCHOOL OF MANAGEMENT AND COMMERCE'), ('Programme', 'Master of Business Administration'),
             ('Specialization', 'Marketing'), ('Semester', 'Fourth Semester')]
    for (lk, lv), (rk, rv) in zip(left, right):
        if lk: c.drawString(40, y, f'{lk} : {lv}')
        c.drawString(300, y, f'{rk} : {rv}')
        y -= 16
    y -= 20
    # three-line header, like the real marksheet
    c.setFont('Helvetica-Bold', 9)
    c.drawString(505, y + 14, 'Credit'); c.drawString(455, y + 7, 'Grade')
    c.drawString(45, y, 'Course Code'); c.drawString(130, y, 'Course Name'); c.drawString(360, y, 'Credits')
    c.drawString(410, y, 'Grade'); c.drawString(455, y, 'Points'); c.drawString(505, y, 'Points')
    c.drawString(505, y - 14, 'Earned')
    y -= 40
    c.setFont('Helvetica', 9)
    for code, cname, cr, g, gp, cp in rows:
        c.drawString(45, y, code); c.drawString(130, y, cname); c.drawString(370, y, str(cr))
        c.drawString(415, y, g); c.drawString(465, y, str(gp)); c.drawString(515, y, str(cp))
        y -= 20
    tc = sum(r[2] for r in rows); tcp = sum(r[5] for r in rows)
    sgpa = round(tcp / tc, 1)
    res = 'Fail' if any(r[3] == 'F' for r in rows) else 'Pass'
    y -= 20
    c.drawString(40, y, f'Total Credits: {tc}'); c.drawString(130, y, f'Maximum Credit Points: {10 * tc}')
    c.drawString(270, y, f'Total Credit Points Earned: {tcp}'); c.drawString(420, y, f'SGPA: {sgpa}')
    c.drawString(490, y, f'Result: {res}')
    c.drawString(400, 120, 'Controller of Examinations')
    c.drawString(40, 90, 'Date of Publication :10/06/2026')
    c.save()


page(OUT / 'wmba-clean.pdf', 'Test Student', '250122800001', 'Work Integrated', GOOD)
page(OUT / 'wmba-defects.pdf', 'Second Student', '250122800002', 'Work Integrated', BAD)
print('written to', OUT)
