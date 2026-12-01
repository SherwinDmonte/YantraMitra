"""Build the PDF fonts in server/assets/fonts/ (D35). Developer tool - not run by the app.

Downloads the official Noto fonts (SIL Open Font License 1.1), keeps only the characters
a troubleshooting report needs, and merges them into one font per weight, so English,
Hindi (Devanagari), technical symbols and units can be measured and wrapped together:

    YantraMitraPdfSans-Regular.woff = Noto Sans + Noto Sans Devanagari + Noto Sans Math
                                     (operators, arrows) + Noto Sans Symbols 2 (check marks)
    YantraMitraPdfSans-Bold.woff    = the Bold Noto Sans / Devanagari + the same symbols

Devanagari shaping data (GSUB/GPOS) is kept; hinting is dropped (not used in PDFs).

Usage (needs fonttools, e.g. in a throwaway virtualenv):
    python -m pip install fonttools
    python server/scripts/fonts/build_pdf_fonts.py
"""

import tempfile
import urllib.request
from pathlib import Path

from fontTools import merge, subset
from fontTools.ttLib import TTFont

SOURCE = "https://raw.githubusercontent.com/notofonts/notofonts.github.io/main/fonts/"
OUT = Path(__file__).resolve().parents[2] / "assets" / "fonts"
FAMILY = "YantraMitra PDF Sans"


def r(a: int, b: int) -> list[int]:
    return list(range(a, b + 1))


LATIN = (
    r(0x20, 0x7E)  # ASCII
    + r(0xA0, 0x17F)  # Latin-1 supplement, Latin Extended-A
    + r(0x218, 0x21B)  # Romanian comma-below letters
    + r(0x2B9, 0x2DD)  # modifier letters (prime, accents)
    + r(0x370, 0x3FF)  # Greek (Ω, μ, Δ, φ ...)
    + r(0x2000, 0x206F)  # general punctuation (dashes, quotes, bullets, ‰, ′ ″)
    + r(0x2070, 0x209F)  # superscripts and subscripts
    + r(0x20A0, 0x20C0)  # currency (€, ₹ ...)
    + r(0x2100, 0x214F)  # letterlike (℃, ℉, ™, Ω ohm sign)
    + r(0x2150, 0x218F)  # number forms (½, ¼, Roman numerals)
    + [0x25CC]  # dotted circle (Devanagari shaping placeholder)
)
DEVANAGARI = r(0x900, 0x97F) + r(0xA8E0, 0xA8FF) + r(0x1CD0, 0x1CFF) + [0x200C, 0x200D, 0x25CC]
# Arrows and the operators technical documents use (the full blocks are 4x larger).
MATH = (
    r(0x2190, 0x2199)  # ← ↑ → ↓ ↔ ↕ and diagonals
    + r(0x21D0, 0x21D5)  # ⇐ ⇑ ⇒ ⇓ ⇔ ⇕
    + [0x2202, 0x2206, 0x2207, 0x2211, 0x2212, 0x2213, 0x2215, 0x2217, 0x2219, 0x221A]
    + [0x221D, 0x221E, 0x2220, 0x2225, 0x2229, 0x222A, 0x222B, 0x2234, 0x2235, 0x223C]
    + [0x2245, 0x2248, 0x2260, 0x2261, 0x2264, 0x2265, 0x226A, 0x226B, 0x22A5, 0x22C5]
    + [0x2300, 0x2302, 0x2316, 0x2318, 0x23CF, 0x23DA]  # ⌀ diameter and other technical
)
SYMBOLS = r(0x2713, 0x2718)  # ✓ ✔ ✕ ✖ ✗ ✘

WEIGHTS = {
    "Regular": [
        ("NotoSans/hinted/ttf/NotoSans-Regular.ttf", LATIN),
        ("NotoSansDevanagari/hinted/ttf/NotoSansDevanagari-Regular.ttf", DEVANAGARI),
        ("NotoSansMath/hinted/ttf/NotoSansMath-Regular.ttf", MATH),
        ("NotoSansSymbols2/hinted/ttf/NotoSansSymbols2-Regular.ttf", SYMBOLS),
    ],
    "Bold": [
        ("NotoSans/hinted/ttf/NotoSans-Bold.ttf", LATIN),
        ("NotoSansDevanagari/hinted/ttf/NotoSansDevanagari-Bold.ttf", DEVANAGARI),
        ("NotoSansMath/hinted/ttf/NotoSansMath-Regular.ttf", MATH),  # no bold math font
        ("NotoSansSymbols2/hinted/ttf/NotoSansSymbols2-Regular.ttf", SYMBOLS),
    ],
}


def subset_font(src: Path, unicodes: list[int], dest: Path) -> None:
    options = subset.Options()
    options.layout_features = ["*"]  # keep every shaping feature (Devanagari needs them)
    options.hinting = False
    options.notdef_outline = True
    options.name_IDs = ["*"]
    options.drop_tables += ["MATH", "DSIG", "STAT", "vhea", "vmtx"]
    font = subset.load_font(str(src), options)
    subsetter = subset.Subsetter(options)
    subsetter.populate(unicodes=unicodes)
    subsetter.subset(font)
    subset.save_font(font, str(dest), options)


def rename(font: TTFont, weight: str) -> None:
    """A modified OFL font gets its own name (the Noto copyright notice is kept)."""
    names = {
        1: FAMILY,
        2: weight,
        3: f"{FAMILY.replace(' ', '')}-{weight};subset of Noto fonts",
        4: f"{FAMILY} {weight}",
        6: f"{FAMILY.replace(' ', '')}-{weight}",
        16: FAMILY,
        17: weight,
    }
    table = font["name"]
    for name_id, value in names.items():
        table.removeNames(nameID=name_id)
        table.setName(value, name_id, 3, 1, 0x409)


def set_metrics(font: TTFont) -> None:
    """Line spacing for text, not for the tall math glyphs the merge would otherwise use:
    Noto Sans ascent, Noto Sans Devanagari descent (room for vowel signs below the line)."""
    ascent, descent = 1069, -408
    font["hhea"].ascent, font["hhea"].descent, font["hhea"].lineGap = ascent, descent, 0
    os2 = font["OS/2"]
    os2.sTypoAscender, os2.sTypoDescender, os2.sTypoLineGap = ascent, descent, 0
    os2.usWinAscent, os2.usWinDescent = 1348, 558  # tallest Latin / Devanagari glyphs


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory() as tmp:
        tmpdir = Path(tmp)
        for weight, parts in WEIGHTS.items():
            pieces = []
            for i, (path, unicodes) in enumerate(parts):
                src = tmpdir / Path(path).name
                if not src.exists():
                    urllib.request.urlretrieve(SOURCE + path, src)
                piece = tmpdir / f"{weight}-{i}.ttf"
                subset_font(src, unicodes, piece)
                pieces.append(str(piece))
            font = merge.Merger(options=merge.Options(drop_tables=["DSIG"])).merge(pieces)
            rename(font, weight)
            set_metrics(font)
            # WOFF 1.0 (zlib) keeps the repository small and, unlike WOFF2 (whose transformed
            # glyph tables fontkit cannot subset), can be embedded by pdfkit.
            font.flavor = "woff"
            dest = OUT / f"YantraMitraPdfSans-{weight}.woff"
            font.save(str(dest))
            size_kb = dest.stat().st_size / 1024
            print(f"{dest.name}: {size_kb:.0f} KB, {len(font.getBestCmap())} characters")
        license_src = (
            "https://raw.githubusercontent.com/notofonts/latin-greek-cyrillic/main/OFL.txt"
        )
        urllib.request.urlretrieve(license_src, OUT / "OFL.txt")


if __name__ == "__main__":
    main()
