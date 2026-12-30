
from datetime import datetime, timezone
from io import BytesIO
from math import isfinite
from xml.sax.saxutils import escape
import json
import re

from reportlab.lib import colors
from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
from reportlab.lib.pagesizes import A4
from reportlab.lib.units import mm
from reportlab.platypus import (
    SimpleDocTemplate,
    Paragraph,
    Spacer,
    Table,
    TableStyle,
    KeepTogether,
)
from reportlab.graphics.shapes import (
    Drawing,
    Rect,
    String,
    Line,
)

from openpyxl import Workbook
from openpyxl.styles import (
    Font,
    PatternFill,
    Alignment,
)
from openpyxl.utils import get_column_letter
from openpyxl.chart import BarChart, LineChart, Reference


# ==================================================
# REPORT CONFIGURATION
# ==================================================

REPORT_VERSION = "1.0"

BRAND = "DATAPRISM AI"

PURPLE = "#7C3AED"
DARK = "#13141C"
MUTED = "#64748B"
LIGHT = "#F5F3FF"

AVAILABLE_SECTIONS = (
    "summary",
    "kpis",
    "insights",
    "charts",
    "quality",
    "schema",
    "methodology",
)

REPORT_TYPES = {
    "executive": {
        "title": "Executive Intelligence Report",
        "sections": [
            "summary",
            "kpis",
            "insights",
            "charts",
            "methodology",
        ],
    },
    "comprehensive": {
        "title": "Comprehensive Intelligence Report",
        "sections": list(AVAILABLE_SECTIONS),
    },
    "quality": {
        "title": "Data Quality Assessment",
        "sections": [
            "summary",
            "quality",
            "schema",
            "methodology",
        ],
    },
    "analytical": {
        "title": "Analytical Performance Report",
        "sections": [
            "summary",
            "kpis",
            "insights",
            "charts",
            "methodology",
        ],
    },
}


# ==================================================
# UTILITIES
# ==================================================

def clean_text(value, limit=2000):
    if value is None:
        return "Not available"

    text = str(value)

    text = re.sub(
        r"[\x00-\x08\x0b\x0c\x0e-\x1f]",
        "",
        text,
    )

    return text[:limit]


def format_value(value):
    if value is None:
        return "Not available"

    if isinstance(value, bool):
        return "Yes" if value else "No"

    if isinstance(value, (int, float)):
        if not isfinite(value):
            return "Not available"

        return f"{value:,.4f}".rstrip("0").rstrip(".")

    return clean_text(value)


def friendly_name(value):
    text = clean_text(value).replace("_", " ")

    text = re.sub(
        r"([a-z0-9])([A-Z])",
        r"\1 \2",
        text,
    )

    return text[:1].upper() + text[1:]


def safe_filename(value):
    name = re.sub(
        r"[^a-zA-Z0-9_-]+",
        "-",
        str(value),
    )

    return name.strip("-")[:80] or "report"


def json_safe(value):
    if value is None:
        return None

    if isinstance(value, bool):
        return value

    if isinstance(value, float):
        return value if isfinite(value) else None

    if isinstance(value, (str, int)):
        return value

    if isinstance(value, dict):
        return {
            str(key): json_safe(item)
            for key, item in value.items()
        }

    if isinstance(value, (list, tuple)):
        return [json_safe(item) for item in value]

    if hasattr(value, "item"):
        try:
            return json_safe(value.item())
        except Exception:
            pass

    if hasattr(value, "isoformat"):
        return value.isoformat()

    return clean_text(value)


def get_report_capabilities():
    return {
        "version": REPORT_VERSION,
        "formats": ["pdf", "xlsx", "json"],
        "report_types": [
            {
                "id": key,
                "title": item["title"],
                "sections": item["sections"],
            }
            for key, item in REPORT_TYPES.items()
        ],
        "available_sections": list(
            AVAILABLE_SECTIONS
        ),
        "local_processing": True,
        "original_data_modified": False,
    }


# ==================================================
# REPORT CONTENT GENERATION
# ==================================================

def build_report(
    dataset,
    report_type="comprehensive",
    sections=None,
    title=None,
):

    if report_type not in REPORT_TYPES:
        raise ValueError(
            "Unsupported report type."
        )

    configuration = REPORT_TYPES[report_type]

    selected_sections = (
        list(configuration["sections"])
        if sections is None
        else list(dict.fromkeys(sections))
    )

    if not selected_sections:
        raise ValueError(
            "Select at least one report section."
        )

    invalid = [
        section
        for section in selected_sections
        if section not in AVAILABLE_SECTIONS
    ]

    if invalid:
        raise ValueError(
            f"Unsupported sections: {invalid}"
        )

    dashboard = dataset["dashboard"]
    context = dataset["context"]
    quality = dataset["cleaning_report"]

    overview = dashboard.get("overview", {})

    dataset_name = dashboard.get(
        "dataset_name",
        quality.get(
            "dataset_name",
            "Untitled Dataset",
        ),
    )

    domain = dashboard.get(
        "domain",
        "General",
    )

    rows = overview.get(
        "rows",
        len(dataset["cleaned"]),
    )

    columns = overview.get(
        "columns",
        len(dataset["cleaned"].columns),
    )

    completeness = overview.get(
        "completeness_percentage"
    )

    generated_at = datetime.now(
        timezone.utc
    ).isoformat()

    report = {
        "report_version": REPORT_VERSION,
        "report_type": report_type,
        "title": clean_text(
            title or configuration["title"],
            150,
        ),
        "generated_at": generated_at,
        "dataset_name": dataset_name,
        "domain": domain,
        "sections": selected_sections,
        "scope": "Full cleaned dataset",
        "original_data_modified": False,
        "content": {},
    }

    content = report["content"]

    if "summary" in selected_sections:
        content["summary"] = {
            "description": (
                f"This report analyzes {format_value(rows)} "
                f"records across {format_value(columns)} "
                f"columns in the {domain} domain. "
                "The results are generated from the "
                "current cleaned dataset."
            ),
            "records": rows,
            "columns": columns,
            "completeness_percentage": completeness,
            "missing_cells": overview.get(
                "missing_cells"
            ),
            "duplicate_rows": overview.get(
                "duplicate_rows"
            ),
            "domain_confidence": dashboard.get(
                "domain_confidence",
                "Unknown",
            ),
        }

    if "kpis" in selected_sections:
        content["kpis"] = dashboard.get(
            "kpis",
            [],
        )[:20]

    if "insights" in selected_sections:
        content["insights"] = dashboard.get(
            "insights",
            [],
        )[:20]

    if "charts" in selected_sections:
        content["charts"] = dashboard.get(
            "charts",
            [],
        )[:8]

    if "quality" in selected_sections:
        content["quality"] = {
            "original_rows": quality.get(
                "original_rows"
            ),
            "cleaned_rows": quality.get(
                "cleaned_rows"
            ),
            "duplicates_detected": quality.get(
                "duplicates_detected"
            ),
            "duplicates_removed": quality.get(
                "duplicates_removed"
            ),
            "recommendations_count": quality.get(
                "recommendations_count",
                0,
            ),
            "original_data_preserved": quality.get(
                "original_data_preserved"
            ),
            "before": quality.get("before", {}),
            "after": quality.get("after", {}),
            "recommendations": quality.get(
                "recommendations",
                [],
            )[:200],
            "audit_log": quality.get(
                "audit_log",
                [],
            )[:200],
        }

    if "schema" in selected_sections:
        content["schema"] = [
            {
                "column": item.get("column_name"),
                "data_type": item.get(
                    "original_dtype"
                ),
                "structural_type": item.get(
                    "structural_type"
                ),
                "analytical_role": item.get(
                    "analytical_role"
                ),
                "missing_count": item.get(
                    "missing_count"
                ),
                "unique_count": item.get(
                    "unique_count"
                ),
                "requires_review": item.get(
                    "requires_review",
                    False,
                ),
            }
            for item in context.get("schema", [])
        ]

    if "methodology" in selected_sections:
        content["methodology"] = [
            "All numerical results originate from "
            "the existing analytical engine.",

            "Domain classification is heuristic "
            "and may require user confirmation.",

            "Aggregations depend on the detected "
            "column semantics and dataset grain.",

            "Statistical anomalies are not "
            "necessarily incorrect observations.",

            "Charts may display only the leading "
            "categories or a bounded number of periods.",

            "No currency conversion or accounting "
            "recognition is inferred automatically.",

            "This report uses the full cleaned "
            "dataset, not temporary dashboard filters.",

            "Predictive and conversational results "
            "are not included in this report version.",
        ]

    # Always preserve analytical warnings.

    report["warnings"] = list(
        dashboard.get("warnings", [])
    )

    if dashboard.get(
        "requires_domain_confirmation"
    ):
        report["warnings"].append(
            "The detected domain requires confirmation."
        )

    return json_safe(report)


# ==================================================
# PDF REPORT STYLING
# ==================================================

def create_pdf_styles():
    styles = getSampleStyleSheet()

    styles.add(
        ParagraphStyle(
            name="EclipseBrand",
            fontName="Helvetica-Bold",
            fontSize=12,
            leading=16,
            textColor=colors.HexColor(PURPLE),
            spaceAfter=12,
        )
    )

    styles.add(
        ParagraphStyle(
            name="EclipseTitle",
            fontName="Helvetica-Bold",
            fontSize=26,
            leading=32,
            textColor=colors.HexColor(DARK),
            spaceAfter=14,
        )
    )

    styles.add(
        ParagraphStyle(
            name="EclipseHeading",
            fontName="Helvetica-Bold",
            fontSize=15,
            leading=20,
            textColor=colors.HexColor(PURPLE),
            spaceBefore=18,
            spaceAfter=10,
            keepWithNext=True,
        )
    )

    styles.add(
        ParagraphStyle(
            name="EclipseBody",
            fontName="Helvetica",
            fontSize=10,
            leading=15,
            textColor=colors.HexColor(DARK),
            spaceAfter=8,
            splitLongWords=True,
        )
    )

    styles.add(
        ParagraphStyle(
            name="EclipseSmall",
            fontName="Helvetica",
            fontSize=8,
            leading=11,
            textColor=colors.HexColor(MUTED),
            splitLongWords=True,
        )
    )

    styles.add(
        ParagraphStyle(
            name="EclipseTableHeader",
            fontName="Helvetica-Bold",
            fontSize=8,
            leading=11,
            textColor=colors.white,
        )
    )

    return styles


def pdf_paragraph(value, styles, style="EclipseBody"):
    return Paragraph(
        escape(clean_text(value)),
        styles[style],
    )


def pdf_table(headers, rows, widths, styles):
    data = [
        [
            pdf_paragraph(
                header,
                styles,
                "EclipseTableHeader",
            )
            for header in headers
        ]
    ]

    for row in rows:
        data.append([
            pdf_paragraph(
                format_value(value),
                styles,
                "EclipseSmall",
            )
            for value in row
        ])

    table = Table(
        data,
        colWidths=widths,
        repeatRows=1,
        hAlign="LEFT",
    )

    table.setStyle(
        TableStyle([
            (
                "BACKGROUND",
                (0, 0),
                (-1, 0),
                colors.HexColor(DARK),
            ),
            (
                "ROWBACKGROUNDS",
                (0, 1),
                (-1, -1),
                [
                    colors.white,
                    colors.HexColor("#F8FAFC"),
                ],
            ),
            (
                "VALIGN",
                (0, 0),
                (-1, -1),
                "TOP",
            ),
            (
                "BOTTOMPADDING",
                (0, 0),
                (-1, -1),
                8,
            ),
            (
                "TOPPADDING",
                (0, 0),
                (-1, -1),
                8,
            ),
            (
                "LINEBELOW",
                (0, 0),
                (-1, 0),
                1,
                colors.HexColor(PURPLE),
            ),
            (
                "LINEBELOW",
                (0, 1),
                (-1, -1),
                0.3,
                colors.HexColor("#E2E8F0"),
            ),
        ])
    )

    return table


# ==================================================
# STATIC PDF CHARTS
# ==================================================

def create_pdf_chart(chart, width=480):
    points = [
        point
        for point in chart.get("data", [])
        if isinstance(
            point.get("value"),
            (int, float),
        )
        and isfinite(point["value"])
    ][:12]

    if not points:
        return None

    height = max(
        100,
        len(points) * 23 + 35,
    )

    drawing = Drawing(width, height)

    label_width = 125
    plot_width = width - label_width - 85

    values = [
        point["value"]
        for point in points
    ]

    minimum = min(0, min(values))
    maximum = max(0, max(values))

    span = maximum - minimum or 1

    zero = (
        label_width
        + (-minimum / span) * plot_width
    )

    drawing.add(
        Line(
            zero,
            15,
            zero,
            height - 10,
            strokeColor=colors.HexColor("#CBD5E1"),
            strokeWidth=0.5,
        )
    )

    for index, point in enumerate(points):
        value = point["value"]

        y = height - 25 - index * 23

        label = clean_text(
            point.get("label"),
            23,
        )

        endpoint = (
            label_width
            + ((value - minimum) / span)
            * plot_width
        )

        drawing.add(
            String(
                0,
                y + 3,
                label,
                fontName="Helvetica",
                fontSize=8,
                fillColor=colors.HexColor(DARK),
            )
        )

        drawing.add(
            Rect(
                min(zero, endpoint),
                y,
                max(abs(endpoint - zero), 0.5),
                13,
                fillColor=colors.HexColor(PURPLE),
                strokeColor=None,
            )
        )

        drawing.add(
            String(
                label_width + plot_width + 8,
                y + 3,
                format_value(value),
                fontName="Helvetica",
                fontSize=8,
                fillColor=colors.HexColor(DARK),
            )
        )

    return drawing


# ==================================================
# PDF EXPORT
# ==================================================

def export_pdf(report):
    buffer = BytesIO()

    document = SimpleDocTemplate(
        buffer,
        pagesize=A4,
        rightMargin=18 * mm,
        leftMargin=18 * mm,
        topMargin=20 * mm,
        bottomMargin=22 * mm,
        title=report["title"],
        author=BRAND,
    )

    styles = create_pdf_styles()

    story = []

    width = A4[0] - 36 * mm

    content = report["content"]

    def heading(text):
        story.append(
            pdf_paragraph(
                text,
                styles,
                "EclipseHeading",
            )
        )

    def body(text):
        story.append(
            pdf_paragraph(text, styles)
        )

    story.append(
        pdf_paragraph(
            BRAND + " | DATA INTELLIGENCE",
            styles,
            "EclipseBrand",
        )
    )

    story.append(
        pdf_paragraph(
            report["title"],
            styles,
            "EclipseTitle",
        )
    )

    body(
        f"Dataset: {report['dataset_name']}"
    )

    body(
        f"Domain: {report['domain']}"
    )

    body(
        f"Generated: {report['generated_at']}"
    )

    body(
        f"Scope: {report['scope']}"
    )

    story.append(Spacer(1, 10))

    if "summary" in content:
        heading("Executive Summary")

        summary = content["summary"]

        body(summary["description"])

        rows = [
            [
                friendly_name(key),
                value,
            ]
            for key, value in summary.items()
            if key != "description"
        ]

        story.append(
            pdf_table(
                ["Metric", "Value"],
                rows,
                [width * 0.65, width * 0.35],
                styles,
            )
        )

    if "kpis" in content:
        heading("Key Performance Indicators")

        rows = [
            [
                item.get("label"),
                item.get("value"),
                item.get("source_column"),
                item.get("calculation"),
            ]
            for item in content["kpis"]
        ]

        story.append(
            pdf_table(
                [
                    "Indicator",
                    "Value",
                    "Source",
                    "Calculation",
                ],
                rows,
                [
                    width * 0.35,
                    width * 0.22,
                    width * 0.23,
                    width * 0.20,
                ],
                styles,
            )
        )

    if "insights" in content:
        heading("Key Analytical Findings")

        if not content["insights"]:
            body(
                "No automated findings are "
                "available for this dataset."
            )

        for item in content["insights"]:
            body(
                f"{item.get('title', 'Finding')}: "
                f"{item.get('message', '')}"
            )

    if "charts" in content:
        heading("Visual Analysis")

        for chart in content["charts"]:
            drawing = create_pdf_chart(
                chart,
                width=min(width, 480),
            )

            if drawing is None:
                continue

            chart_title = pdf_paragraph(
                chart.get("title", "Chart"),
                styles,
                "EclipseHeading",
            )

            caption = pdf_paragraph(
                "Measure: "
                + clean_text(
                    chart.get("y_label", "Value")
                )
                + " | Static comparison of up to "
                "12 reported data points.",
                styles,
                "EclipseSmall",
            )

            story.append(
                KeepTogether([
                    chart_title,
                    drawing,
                    caption,
                    Spacer(1, 8),
                ])
            )

            omitted = chart.get(
                "omitted_groups",
                0,
            )

            if omitted:
                body(
                    f"Additional groups omitted "
                    f"by the analytical engine: "
                    f"{omitted}."
                )

    if "quality" in content:
        heading("Data Quality Assessment")

        quality = content["quality"]

        metrics = [
            [
                friendly_name(key),
                value,
            ]
            for key, value in quality.items()
            if key not in {
                "recommendations",
                "audit_log",
                "before",
                "after",
            }
        ]

        story.append(
            pdf_table(
                ["Quality indicator", "Value"],
                metrics,
                [width * 0.7, width * 0.3],
                styles,
            )
        )

        heading("Quality Recommendations")

        recommendations = quality[
            "recommendations"
        ]

        if not recommendations:
            body(
                "No recommendations were generated."
            )

        for item in recommendations:
            body(
                f"{item.get('column') or 'Dataset'}: "
                f"{item.get('message') or item.get('type', 'Review')}"
            )

        heading("Cleaning Audit")

        audit = quality["audit_log"]

        if not audit:
            body(
                "No cleaning operations were recorded."
            )

        for item in audit:
            body(
                f"{item.get('column') or 'Dataset'}: "
                f"{item.get('description') or item.get('operation', '')}"
            )

    if "schema" in content:
        heading("Dataset Schema")

        rows = [
            [
                item["column"],
                item["data_type"],
                item["analytical_role"],
                item["missing_count"],
                item["requires_review"],
            ]
            for item in content["schema"]
        ]

        story.append(
            pdf_table(
                [
                    "Column",
                    "Data type",
                    "Role",
                    "Missing",
                    "Review",
                ],
                rows,
                [
                    width * 0.28,
                    width * 0.19,
                    width * 0.25,
                    width * 0.14,
                    width * 0.14,
                ],
                styles,
            )
        )

    if "methodology" in content:
        heading("Methodology and Limitations")

        for item in content["methodology"]:
            body("- " + item)

    if report.get("warnings"):
        heading("Analytical Warnings")

        for warning in report["warnings"]:
            body("- " + clean_text(warning))

    def decorate_page(canvas, doc):
        canvas.saveState()

        page_width, page_height = A4

        canvas.setFillColor(
            colors.HexColor(PURPLE)
        )

        canvas.rect(
            0,
            page_height - 5,
            page_width,
            5,
            fill=1,
            stroke=0,
        )

        canvas.setStrokeColor(
            colors.HexColor("#E2E8F0")
        )

        canvas.line(
            18 * mm,
            17 * mm,
            page_width - 18 * mm,
            17 * mm,
        )

        canvas.setFont("Helvetica", 8)

        canvas.setFillColor(
            colors.HexColor(MUTED)
        )

        canvas.drawString(
            18 * mm,
            11 * mm,
            "DataPrism AI | Locally generated report",
        )

        canvas.drawRightString(
            page_width - 18 * mm,
            11 * mm,
            f"Page {doc.page}",
        )

        canvas.restoreState()

    document.build(
        story,
        onFirstPage=decorate_page,
        onLaterPages=decorate_page,
    )

    return buffer.getvalue()


# ==================================================
# EXCEL EXPORT
# ==================================================

def safe_excel_value(value):
    value = json_safe(value)

    if isinstance(value, (dict, list)):
        value = json.dumps(
            value,
            ensure_ascii=False,
        )

    if isinstance(value, str):
        value = clean_text(value, 32000)

        # Protect against spreadsheet formula injection.
        if value.lstrip().startswith(
            ("=", "+", "-", "@")
        ):
            value = "'" + value

    return value


def add_excel_sheet(
    workbook,
    title,
    headers,
    rows,
):
    sheet = workbook.create_sheet(title)

    sheet.append([
        safe_excel_value(value)
        for value in headers
    ])

    for row in rows:
        sheet.append([
            safe_excel_value(value)
            for value in row
        ])

    for cell in sheet[1]:
        cell.fill = PatternFill(
            "solid",
            fgColor="13141C",
        )

        cell.font = Font(
            color="FFFFFF",
            bold=True,
            size=11,
        )

        cell.alignment = Alignment(
            vertical="center",
            wrap_text=True,
        )

    sheet.row_dimensions[1].height = 30

    sheet.freeze_panes = "A2"

    sheet.auto_filter.ref = sheet.dimensions

    sheet.sheet_view.showGridLines = False

    for column in sheet.columns:
        letter = get_column_letter(
            column[0].column
        )

        max_length = max(
            len(str(cell.value or ""))
            for cell in column
        )

        sheet.column_dimensions[letter].width = (
            min(max(max_length + 3, 15), 65)
        )

    for row in sheet.iter_rows(min_row=2):
        for cell in row:
            cell.alignment = Alignment(
                vertical="top",
                wrap_text=True,
            )

            if cell.row % 2 == 0:
                cell.fill = PatternFill(
                    "solid",
                    fgColor="F5F3FF",
                )

            if isinstance(
                cell.value,
                (int, float),
            ) and not isinstance(
                cell.value,
                bool,
            ):
                cell.number_format = "#,##0.####"

    return sheet


def export_excel(report):
    workbook = Workbook()

    workbook.remove(workbook.active)

    content = report["content"]

    add_excel_sheet(
        workbook,
        "Report Overview",
        ["Property", "Value"],
        [
            ["Title", report["title"]],
            ["Dataset", report["dataset_name"]],
            ["Domain", report["domain"]],
            ["Generated", report["generated_at"]],
            ["Scope", report["scope"]],
            ["Version", report["report_version"]],
        ],
    )

    if "summary" in content:
        add_excel_sheet(
            workbook,
            "Executive Summary",
            ["Metric", "Value"],
            [
                [friendly_name(key), value]
                for key, value
                in content["summary"].items()
            ],
        )

    if "kpis" in content:
        add_excel_sheet(
            workbook,
            "Performance Indicators",
            [
                "Indicator",
                "Value",
                "Source Column",
                "Calculation",
            ],
            [
                [
                    item.get("label"),
                    item.get("value"),
                    item.get("source_column"),
                    item.get("calculation"),
                ]
                for item in content["kpis"]
            ],
        )

    if "insights" in content:
        add_excel_sheet(
            workbook,
            "Analytical Findings",
            ["Finding", "Description", "Sources"],
            [
                [
                    item.get("title"),
                    item.get("message"),
                    item.get("source_columns"),
                ]
                for item in content["insights"]
            ],
        )

    if "charts" in content:
        for index, item in enumerate(
            content["charts"],
            start=1,
        ):
            points = [
                point
                for point in item.get("data", [])
                if isinstance(
                    point.get("value"),
                    (int, float),
                )
                and isfinite(point["value"])
            ]

            sheet = add_excel_sheet(
                workbook,
                f"Chart {index}",
                ["Category or Period", "Value"],
                [
                    [
                        point.get("label"),
                        point["value"],
                    ]
                    for point in points
                ],
            )

            if not points:
                continue

            chart = (
                LineChart()
                if item.get("type") == "line"
                else BarChart()
            )

            chart.title = clean_text(
                item.get("title", "Analysis"),
                120,
            )

            chart.y_axis.title = clean_text(
                item.get("y_label", "Value"),
                80,
            )

            chart.x_axis.title = clean_text(
                item.get("x_label", "Category"),
                80,
            )

            chart.add_data(
                Reference(
                    sheet,
                    min_col=2,
                    min_row=1,
                    max_row=len(points) + 1,
                ),
                titles_from_data=True,
            )

            chart.set_categories(
                Reference(
                    sheet,
                    min_col=1,
                    min_row=2,
                    max_row=len(points) + 1,
                )
            )

            chart.width = 23
            chart.height = 12
            chart.legend = None

            sheet.add_chart(chart, "D2")

    if "quality" in content:
        quality = content["quality"]

        add_excel_sheet(
            workbook,
            "Data Quality",
            ["Indicator", "Value"],
            [
                [friendly_name(key), value]
                for key, value in quality.items()
                if key not in {
                    "recommendations",
                    "audit_log",
                }
            ],
        )

        add_excel_sheet(
            workbook,
            "Recommendations",
            ["Column", "Type", "Details"],
            [
                [
                    item.get("column"),
                    item.get("type"),
                    item.get("message") or item,
                ]
                for item in quality[
                    "recommendations"
                ]
            ],
        )

        add_excel_sheet(
            workbook,
            "Cleaning Audit",
            [
                "Column",
                "Operation",
                "Affected Rows",
                "Description",
            ],
            [
                [
                    item.get("column"),
                    item.get("operation"),
                    item.get("affected_rows"),
                    item.get("description"),
                ]
                for item in quality["audit_log"]
            ],
        )

    if "schema" in content:
        add_excel_sheet(
            workbook,
            "Dataset Schema",
            [
                "Column",
                "Data Type",
                "Structural Type",
                "Analytical Role",
                "Missing",
                "Unique",
                "Requires Review",
            ],
            [
                [
                    item["column"],
                    item["data_type"],
                    item["structural_type"],
                    item["analytical_role"],
                    item["missing_count"],
                    item["unique_count"],
                    item["requires_review"],
                ]
                for item in content["schema"]
            ],
        )

    if "methodology" in content:
        add_excel_sheet(
            workbook,
            "Methodology",
            ["Methodology and Limitations"],
            [
                [item]
                for item in content["methodology"]
            ],
        )

    if report.get("warnings"):
        add_excel_sheet(
            workbook,
            "Warnings",
            ["Analytical Warning"],
            [
                [warning]
                for warning in report["warnings"]
            ],
        )

    buffer = BytesIO()

    workbook.save(buffer)

    return buffer.getvalue()


# ==================================================
# UNIFIED EXPORT INTERFACE
# ==================================================

def export_report(report, output_format="pdf"):

    output_format = output_format.lower()

    if output_format == "pdf":
        data = export_pdf(report)
        media_type = "application/pdf"

    elif output_format == "xlsx":
        data = export_excel(report)
        media_type = (
            "application/vnd.openxmlformats-"
            "officedocument.spreadsheetml.sheet"
        )

    elif output_format == "json":
        data = json.dumps(
            report,
            ensure_ascii=False,
            indent=2,
            allow_nan=False,
        ).encode("utf-8")

        media_type = "application/json"

    else:
        raise ValueError(
            "Unsupported export format. "
            "Choose pdf, xlsx or json."
        )

    filename = (
        "eclipse-"
        + safe_filename(report["dataset_name"])
        + "-"
        + safe_filename(report["report_type"])
        + "."
        + output_format
    )

    return {
        "data": data,
        "filename": filename,
        "media_type": media_type,
        "size_bytes": len(data),
    }
