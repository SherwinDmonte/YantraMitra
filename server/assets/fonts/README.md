# PDF fonts

`YantraMitraPdfSans-Regular.woff` and `YantraMitraPdfSans-Bold.woff` are used by the report
PDF export (`server/src/services/reportPdf.js`, decision D35). Each one merges subsets of:

| Source font | Used for |
| ----------- | -------- |
| Noto Sans (Regular / Bold) | Latin, Latin-1 and Extended-A, Greek, punctuation, currency (€ ₹), units and letterlike symbols (℃ ℉ Ω), fractions |
| Noto Sans Devanagari (Regular / Bold) | Hindi and other Devanagari text, including all shaping data (conjuncts, vowel-sign reordering) |
| Noto Sans Math (Regular) | arrows and common operators (≤ ≥ ≠ ≈ → ⇒ √ ∞ ∑ ⌀) |
| Noto Sans Symbols 2 (Regular) | check marks (✓ ✗) |

Hinting is removed and the files are WOFF 1.0 (about 120 KB each); pdfkit embeds only the
glyphs a report uses. WOFF2 would be smaller, but fontkit cannot subset its transformed
glyph tables, so pdfkit cannot embed it.

All source fonts are © The Noto Project Authors and licensed under the
[SIL Open Font License 1.1](OFL.txt). The merged fonts are a modified version and therefore
use their own name, "YantraMitra PDF Sans", under the same licence.

Rebuild (downloads the official files from github.com/notofonts):

```bash
python -m pip install fonttools          # e.g. in a throwaway virtualenv
python server/scripts/fonts/build_pdf_fonts.py
node server/scripts/fonts/check-pdf-font.mjs   # coverage + Hindi shaping check
```
