/**
 * Check the bundled PDF font (D35): every character a report may contain is present, and
 * Hindi is shaped correctly (vowel-sign reordering, conjuncts).
 *
 * Usage (from server/):  node scripts/fonts/check-pdf-font.mjs
 */
import { fileURLToPath } from 'node:url';

import * as fontkit from 'fontkit';

const dir = fileURLToPath(new URL('../../assets/fonts/', import.meta.url));
const SAMPLE =
  '≤ ≥ ≠ ≈ ± × ÷ ° µ Ω Δ φ √ ∞ → ← ↑ ↓ ⇒ ℃ ℉ ✓ ✗ ⌀ ½ ² ³ ‰ ′ ″ € ₹ • – — ‘ ’ “ ” … ' +
  'Ä é ñ ş ł œ ß Привет? हिंदी क्षेत्र त्र श्र द्ध ॐ ।';
let failures = 0;

for (const weight of ['Regular', 'Bold']) {
  const font = fontkit.openSync(`${dir}YantraMitraPdfSans-${weight}.woff`);
  const missing = [...new Set(SAMPLE.replace(/\s|Привет\?/g, ''))].filter(
    (c) => !font.hasGlyphForCodePoint(c.codePointAt(0)),
  );
  // "कि": the vowel sign ि follows क in the text but must be drawn before it.
  const ki = font.layout('कि').glyphs.map((g) => g.codePoints);
  const reordered = ki.length === 2 && ki[0][0] === 0x93f && ki[1][0] === 0x915;
  // "क्ष": consonant + virama + consonant must become one conjunct glyph.
  const conjunct = font.layout('क्ष').glyphs.length === 1;
  const ok = missing.length === 0 && reordered && conjunct;
  if (!ok) failures += 1;
  console.log(
    `${ok ? 'PASS' : 'FAIL'}  ${font.familyName} ${weight}: ${font.characterSet.length} characters, ` +
      `missing: ${missing.join(' ') || 'none'}, ि reordered: ${reordered}, conjunct क्ष: ${conjunct}`,
  );
}
process.exit(failures ? 1 : 0);
