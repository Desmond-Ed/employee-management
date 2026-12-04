"""PDF payslip generation.

Uses reportlab (already the project's chosen PDF library per the pdf
skill's quick-reference table — Platypus for structured multi-section
documents like this one, rather than raw canvas drawing). Generated
in-memory and streamed straight from the view; nothing is written to
disk, so there's no payslip file storage/cleanup concern to design for.
"""

from datetime import date
from decimal import Decimal
from io import BytesIO

from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import mm
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle


def _money(value: Decimal) -> str:
    return f"{value:,.2f}"


def render_payslip_pdf(payroll) -> bytes:
    buffer = BytesIO()
    doc = SimpleDocTemplate(
        buffer,
        pagesize=A4,
        topMargin=20 * mm,
        bottomMargin=20 * mm,
        leftMargin=20 * mm,
        rightMargin=20 * mm,
    )
    styles = getSampleStyleSheet()
    title_style = ParagraphStyle(
        "PayslipTitle", parent=styles["Title"], fontSize=16, spaceAfter=2
    )
    meta_style = ParagraphStyle("PayslipMeta", parent=styles["Normal"], textColor=colors.grey)

    period_label = date(payroll.period.year, payroll.period.month, 1).strftime("%B %Y")
    employee = payroll.employee

    story = [
        Paragraph("Employee Management System", title_style),
        Paragraph(f"Payslip — {period_label}", styles["Heading2"]),
        Spacer(1, 4 * mm),
    ]

    employee_info = [
        ["Employee", employee.name],
        ["Employee Code", employee.employee_code],
        ["Department", employee.department.name if employee.department else "—"],
        ["Designation", employee.designation or "—"],
        ["Pay Period", f"{payroll.period.start_date} to {payroll.period.end_date}"],
        ["Status", payroll.period.get_status_display()],
    ]
    info_table = Table(employee_info, colWidths=[45 * mm, 100 * mm])
    info_table.setStyle(
        TableStyle(
            [
                ("FONTSIZE", (0, 0), (-1, -1), 9),
                ("TEXTCOLOR", (0, 0), (0, -1), colors.grey),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
                ("TOPPADDING", (0, 0), (-1, -1), 4),
            ]
        )
    )
    story.append(info_table)
    story.append(Spacer(1, 6 * mm))

    earnings_rows = [
        ["Earnings", "Amount"],
        ["Basic Salary", _money(payroll.basic_salary)],
        ["Housing Allowance", _money(payroll.housing_allowance)],
        ["Transport Allowance", _money(payroll.transport_allowance)],
        ["Medical Allowance", _money(payroll.medical_allowance)],
        ["Bonus", _money(payroll.bonus)],
        ["Overtime Pay", _money(payroll.overtime_pay)],
        ["Gross Salary", _money(payroll.gross_salary)],
    ]
    deductions_rows = [
        ["Deductions", "Amount"],
        ["Tax", _money(payroll.tax)],
        ["Pension", _money(payroll.pension)],
        ["Other Deductions", _money(payroll.other_deductions)],
        ["Total Deductions", _money(payroll.total_deductions)],
    ]

    def _styled(rows, bold_last=True):
        t = Table(rows, colWidths=[95 * mm, 50 * mm])
        style = [
            ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#1f2937")),
            ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
            ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
            ("FONTSIZE", (0, 0), (-1, -1), 9),
            ("ALIGN", (1, 0), (1, -1), "RIGHT"),
            ("GRID", (0, 0), (-1, -1), 0.5, colors.HexColor("#d1d5db")),
            ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
            ("TOPPADDING", (0, 0), (-1, -1), 5),
        ]
        if bold_last:
            style.append(("FONTNAME", (0, -1), (-1, -1), "Helvetica-Bold"))
            style.append(("BACKGROUND", (0, -1), (-1, -1), colors.HexColor("#f3f4f6")))
        t.setStyle(TableStyle(style))
        return t

    story.append(_styled(earnings_rows))
    story.append(Spacer(1, 4 * mm))
    story.append(_styled(deductions_rows))
    story.append(Spacer(1, 6 * mm))

    net_table = Table(
        [["Net Salary", _money(payroll.net_salary)]], colWidths=[95 * mm, 50 * mm]
    )
    net_table.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, -1), colors.HexColor("#065f46")),
                ("TEXTCOLOR", (0, 0), (-1, -1), colors.white),
                ("FONTNAME", (0, 0), (-1, -1), "Helvetica-Bold"),
                ("FONTSIZE", (0, 0), (-1, -1), 11),
                ("ALIGN", (1, 0), (1, -1), "RIGHT"),
                ("TOPPADDING", (0, 0), (-1, -1), 8),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 8),
            ]
        )
    )
    story.append(net_table)
    story.append(Spacer(1, 8 * mm))
    story.append(
        Paragraph(
            "This is a system-generated payslip and does not require a signature.",
            meta_style,
        )
    )

    doc.build(story)
    return buffer.getvalue()
