"""Generate synthetic sample manuals for testing and demos.

The machines and brands are FICTIONAL ("Vortex Machine Tools", "AquaFlow Pumps")
so no real manufacturer documentation is copied. The PDFs deliberately contain
the structures the ingestion pipeline must handle: a PDF outline (TOC), headings,
running headers/footers with page numbers, error-code tables and words hyphenated
across lines.

Usage (from ai-service/):
    .venv\\Scripts\\python scripts\\make_sample_manuals.py [output_dir]
"""

import sys
from pathlib import Path

import pymupdf

PAGE_W, PAGE_H = 595, 842  # A4 in points
MARGIN = 56

VORTEX = {
    "file": "vortex-vl200-lathe-operator-manual.pdf",
    "title": "Vortex VL-200 CNC Lathe - Operator and Maintenance Manual",
    "header": "Vortex Machine Tools  |  VL-200 Operator Manual  |  Rev C",
    "sections": [
        (
            "1. Safety Precautions",
            [
                "Always perform lockout/tagout before opening the electrical cabinet or removing spindle covers. "
                "Only qualified maintenance personnel may work on the servo drives. Hydraulic chuck pressure can "
                "remain stored after power-off; bleed the accumulator before disconnecting hydraulic lines.",
                "Wear eye protection and keep the door interlock functional. Never bypass the door switch to observe "
                "cutting with the spindle running.",
            ],
        ),
        (
            "2. Spindle System",
            [
                "The VL-200 spindle is driven by a 15 kW AC servo motor through a poly-V belt. Spindle bearings are "
                "angular contact bearings lubricated by an oil-air system. Bearing temperature is monitored by a "
                "PT100 sensor mounted in the spindle housing. Normal operating temperature is 35 to 55 degrees "
                "Celsius after warm-up.",
                "Coolant flows through the spindle jacket to remove heat. A restricted coolant jacket is the most "
                "common cause of rising spindle temperature during long machining cycles. Inspect the jacket filter "
                "every 500 operating hours and flush the jacket with the approved cleaning agent if flow drops below "
                "8 litres per minute.",
            ],
        ),
        (
            "3. Alarm Codes",
            [
                "ALM 2104 SPINDLE OVERTEMPERATURE. The spindle bearing temperature exceeded 70 degrees Celsius. "
                "Possible causes: restricted coolant flow through the spindle jacket, insufficient oil-air "
                "lubrication, excessive bearing preload, or a faulty PT100 sensor. Check coolant flow at the jacket "
                "outlet, verify lubrication pressure (0.3 to 0.5 MPa), and compare the PT100 reading with an "
                "external thermometer.",
                "ALM 2105 SPINDLE LUBRICATION PRESSURE LOW. Oil-air pressure dropped below 0.25 MPa. Check the "
                "lubricator reservoir level and the inlet air filter.",
                "ALM 1021 TURRET INDEX TIMEOUT. The turret did not reach the commanded station within 3 seconds. "
                "Check the turret clamp proximity switch and hydraulic clamp pressure (3.5 MPa).",
                "E-07 SERVO AMPLIFIER OVERCURRENT. Disconnect power, wait five minutes for the DC bus to dis-\n"
                "charge, then inspect the motor cable for damage.",
            ],
        ),
        (
            "4. Preventive Maintenance",
            [
                "Daily: check coolant concentration (5 to 8 percent), lubricator oil level and chuck pressure. "
                "Weekly: clean chip conveyor and coolant tank screens. Every 500 hours: replace spindle jacket "
                "filter, inspect poly-V belt tension. Every 2000 hours: measure spindle runout (limit 0.003 mm) and "
                "replace hydraulic oil.",
            ],
        ),
    ],
}

AQUAFLOW = {
    "file": "aquaflow-cp50-pump-service-guide.pdf",
    "title": "AquaFlow CP-50 Centrifugal Pump - Service and Troubleshooting Guide",
    "header": "AquaFlow Pumps  |  CP-50 Service Guide  |  Edition 2",
    "sections": [
        (
            "1. Pump Overview",
            [
                "The CP-50 is a single-stage end-suction centrifugal pump with a mechanical seal. Rated flow is "
                "50 cubic metres per hour at 32 metres head. The integrated controller reports faults on a two-digit "
                "display with codes F01 to F12.",
            ],
        ),
        (
            "2. Fault Codes",
            [
                "F03 DRY RUN DETECTED. The motor current dropped below the dry-run threshold for 10 seconds. Check "
                "suction tank level, open the suction valve fully and vent air from the casing before restarting.",
                "F07 LOW DISCHARGE PRESSURE. Discharge pressure stayed below the set point for 30 seconds. Possible "
                "causes: worn impeller, air entering the suction line, a clogged suction strainer or a partially "
                "closed discharge valve. Inspect the suction strainer first.",
                "F09 MOTOR OVERTEMPERATURE. The motor thermistor tripped. Check ambient ventilation and motor "
                "current against the nameplate.",
            ],
        ),
        (
            "3. Mechanical Seal Replacement",
            [
                "Isolate the pump electrically and hydraulically before starting. Drain the casing, remove the "
                "coupling guard, then remove the back pull-out assembly. Replace the seal faces as a matched set "
                "and never run the pump dry after seal replacement.",
            ],
        ),
    ],
}


def _write_manual(spec: dict, out: Path) -> Path:
    doc = pymupdf.open()
    toc = []
    page = None
    y = 0.0

    def new_page():
        nonlocal page, y
        page = doc.new_page(width=PAGE_W, height=PAGE_H)
        y = MARGIN + 20

    def finish_page():
        n = doc.page_count
        # Running header and footer (should be stripped by the extractor).
        page.insert_text((MARGIN, 32), spec["header"], fontsize=8, color=(0.4, 0.4, 0.4))
        page.insert_text((PAGE_W - MARGIN - 40, PAGE_H - 28), f"Page {n}", fontsize=8)

    new_page()
    page.insert_text((MARGIN, y), spec["title"], fontsize=18, fontname="hebo")
    y += 40

    for heading, paragraphs in spec["sections"]:
        if y > PAGE_H - 200:
            finish_page()
            new_page()
        toc.append([1, heading, doc.page_count])
        page.insert_text((MARGIN, y), heading, fontsize=14, fontname="hebo")
        y += 26
        for para in paragraphs:
            rect = pymupdf.Rect(MARGIN, y, PAGE_W - MARGIN, PAGE_H - MARGIN)
            remaining = page.insert_textbox(rect, para, fontsize=10.5, fontname="helv")
            if remaining < 0:  # did not fit: continue on a new page
                finish_page()
                new_page()
                rect = pymupdf.Rect(MARGIN, y, PAGE_W - MARGIN, PAGE_H - MARGIN)
                remaining = page.insert_textbox(rect, para, fontsize=10.5, fontname="helv")
            used = (PAGE_H - MARGIN - y) - remaining
            y += used + 14
    finish_page()

    doc.set_toc(toc)
    doc.set_metadata({"title": spec["title"], "author": "YantraMitra sample generator"})
    path = out / spec["file"]
    doc.save(path, garbage=3, deflate=True)
    doc.close()
    return path


def _write_scanned(out: Path) -> Path:
    """An image-only PDF (simulates a scanned manual with no text layer)."""
    doc = pymupdf.open()
    for _ in range(2):
        page = doc.new_page(width=PAGE_W, height=PAGE_H)
        pix = pymupdf.Pixmap(pymupdf.csRGB, pymupdf.IRect(0, 0, 200, 120), False)
        pix.clear_with(200)
        page.insert_image(pymupdf.Rect(100, 100, 500, 340), pixmap=pix)
    path = out / "scanned-manual-no-text.pdf"
    doc.save(path)
    doc.close()
    return path


def main(out_dir: str) -> None:
    out = Path(out_dir)
    out.mkdir(parents=True, exist_ok=True)
    for spec in (VORTEX, AQUAFLOW):
        print("wrote", _write_manual(spec, out))
    print("wrote", _write_scanned(out))
    fake = out / "not-really-a.pdf"
    fake.write_text("This is a plain text file pretending to be a PDF.")
    print("wrote", fake)


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else "../docs/sample-manuals")
