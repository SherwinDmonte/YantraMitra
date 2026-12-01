import { fileURLToPath } from 'node:url';

import * as fontkit from 'fontkit';
import PDFDocument from 'pdfkit';

/**
 * Troubleshooting report as a PDF (pdfkit, D5): all 11 sections, the numbered sources
 * and a disclaimer, with page numbers. Built from the stored report only, so the PDF
 * says exactly what the report page says.
 *
 * Fonts (D35): "YantraMitra PDF Sans" - Noto Sans + Noto Sans Devanagari + the Noto
 * math / symbol glyphs technical text needs, merged into one font per weight (see
 * scripts/fonts/build_pdf_fonts.py). English, Hindi, units and symbols such as
 * ≤ ≥ ± ° Ω µ → ✓ ⌀ ₹ print as written. Text is drawn in script runs so Hindi gets
 * Devanagari shaping (vowel-sign reordering, conjuncts) even inside an English sentence.
 * A character the font does not have falls back to an ASCII spelling, or "?".
 */

const FONT_DIR = fileURLToPath(new URL('../../assets/fonts/', import.meta.url));
const FONT = {
  regular: `${FONT_DIR}YantraMitraPdfSans-Regular.woff`,
  bold: `${FONT_DIR}YantraMitraPdfSans-Bold.woff`,
};
const R = 'Sans';
const B = 'Sans-Bold';

let coverage;
/** Can the bundled font draw this code point? (Both weights have the same characters.) */
const hasGlyph = (codePoint) => {
  coverage ??= fontkit.openSync(FONT.regular);
  return coverage.hasGlyphForCodePoint(codePoint);
};

const C = {
  brand: '#f57e0b',
  brandDark: '#b43e09',
  ink: '#1c2129',
  text: '#2b323e',
  muted: '#66758c',
  line: '#d5dae2',
  panel: '#f6f7f9',
  warnBg: '#fefce8',
  warnLine: '#eab308',
  warnText: '#854d0e',
  danger: '#b91c1c',
  success: '#15803d',
  info: '#1d4ed8',
};
const MARGIN = 50;
const FOOTER_SPACE = 40;

const EVIDENCE = {
  confirmed: { label: 'Confirmed by documentation', color: C.success },
  inferred: { label: 'Inferred from evidence', color: '#a16207' },
  requires_verification: { label: 'Requires technician verification', color: C.info },
};
const LEVEL = { high: 'High', medium: 'Medium', low: 'Low' };
// Same labels as the client (client/src/lib/constants.js MACHINE_CATEGORIES).
const CATEGORY = {
  cnc_machine: 'CNC Machine',
  industrial_robot: 'Industrial Robot',
  electric_motor: 'Electric Motor',
  air_compressor: 'Air Compressor',
  hydraulic_system: 'Hydraulic System',
  pump: 'Pump',
  conveyor_system: 'Conveyor System',
  generator: 'Generator',
  welding_machine: 'Welding Machine',
  automation_equipment: 'Automation Equipment',
  packaging_machinery: 'Packaging Machinery',
  other: 'Other Equipment',
};
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
const SOURCE_CLASS = {
  official: 'Official manufacturer source',
  known_technical: 'Technical publication',
  third_party: 'Third-party website',
  forum: 'Discussion forum (low trust)',
};

// Spellings for characters the font lacks (only used when a glyph is missing).
const FALLBACK = {
  '⩽': '<=',
  '⩾': '>=',
  '➔': '->',
  '✅': 'OK',
  '❌': 'X',
  '⚠': '!',
  '℧': 'mho',
};
const SPACES = new Set([0x2009, 0x202f, 0x2007, 0x2008, 0x200a]); // thin / narrow spaces
const INVISIBLE = new Set([0x200b, 0x200e, 0x200f, 0x2060, 0xfeff]); // zero-width, BOM
/** Devanagari, Devanagari Extended and Vedic Extensions blocks. */
const isDevanagari = (cp) =>
  (cp >= 0x900 && cp <= 0x97f) || (cp >= 0xa8e0 && cp <= 0xa8ff) || (cp >= 0x1cd0 && cp <= 0x1cff);
const ZWNJ = 0x200c;
const ZWJ = 0x200d;

/** Text the bundled font can print: normalised, nothing that would show as a blank box. */
export function pdfText(value) {
  if (value == null) return '';
  let out = '';
  for (const ch of String(value).normalize('NFC')) {
    const cp = ch.codePointAt(0);
    if (INVISIBLE.has(cp)) continue;
    if (SPACES.has(cp)) out += ' ';
    else if (cp < 0x20 && ch !== '\n' && ch !== '\t') continue;
    else if (ch === '\n' || ch === '\t' || cp === ZWNJ || cp === ZWJ || hasGlyph(cp)) {
      out += ch;
    } else out += FALLBACK[ch] ?? '?';
  }
  return out;
}

/** Split text into Devanagari and other runs, so each is shaped with its own script. */
export function scriptRuns(text) {
  const runs = [];
  let current = '';
  let inDevanagari = null;
  for (const ch of text) {
    const cp = ch.codePointAt(0);
    // ZWJ / ZWNJ belong to the run they are in (Devanagari shaping needs them).
    const deva = cp === ZWJ || cp === ZWNJ ? Boolean(inDevanagari) : isDevanagari(cp);
    if (inDevanagari !== null && deva !== inDevanagari) {
      runs.push(current);
      current = '';
    }
    current += ch;
    inDevanagari = deva;
  }
  if (current) runs.push(current);
  return runs.length ? runs : [''];
}

const pages = (s) => {
  if (!s.pageStart) return '';
  return s.pageEnd && s.pageEnd !== s.pageStart
    ? `pages ${s.pageStart}-${s.pageEnd}`
    : `page ${s.pageStart}`;
};

const dateText = (d) =>
  d
    ? new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
    : '';

function sourceKindText(s) {
  if (s.origin === 'knowledge_base') {
    return s.isOfficial ? "User's document (marked official)" : "User's uploaded document";
  }
  return SOURCE_CLASS[s.sourceClass ?? (s.isOfficial ? 'official' : 'third_party')];
}

/**
 * Write the PDF for `report` (with its `session`) to `stream` (e.g. the HTTP response).
 * Resolves when the document has been fully written.
 */
export function writeReportPdf(report, session, stream) {
  const doc = new PDFDocument({
    size: 'A4',
    margins: { top: MARGIN, bottom: MARGIN + FOOTER_SPACE, left: MARGIN, right: MARGIN },
    bufferPages: true,
    info: {
      Title: pdfText(`Troubleshooting report - ${session.title}`),
      Author: 'YantraMitra',
      Subject: 'Evidence-based troubleshooting report',
      Creator: 'YantraMitra',
    },
  });
  const done = new Promise((resolve, reject) => {
    stream.on('finish', resolve);
    stream.on('error', reject);
    doc.on('error', reject);
  });
  doc.pipe(stream);
  doc.registerFont(R, FONT.regular);
  doc.registerFont(B, FONT.bold);
  doc.font(R);

  // Every text() call: clean the text, then draw its script runs as one continued
  // paragraph (pdfkit shapes each call with the script it starts with).
  const drawText = doc.text.bind(doc);
  doc.text = (value, ...rest) => {
    const positioned = typeof rest[0] === 'number';
    const [x, y] = positioned ? rest : [];
    const options = (positioned ? rest[2] : rest[0]) ?? {};
    const runs = scriptRuns(pdfText(value));
    runs.forEach((run, i) => {
      const last = i === runs.length - 1;
      const opts = { ...options, continued: last ? Boolean(options.continued) : true };
      if (i === 0 && positioned) drawText(run, x, y, opts);
      else drawText(run, opts);
    });
    return doc;
  };

  const width = doc.page.width - MARGIN * 2;
  const bottom = () => doc.page.height - doc.page.margins.bottom;
  const ensure = (space) => {
    if (doc.y + space > bottom()) doc.addPage();
  };
  const para = (text, opts = {}) => {
    doc
      .font(opts.font ?? R)
      .fontSize(opts.size ?? 10)
      .fillColor(opts.color ?? C.text)
      .text(pdfText(text), opts.x ?? MARGIN, doc.y, {
        width: opts.width ?? width,
        lineGap: 2,
        align: 'left',
      });
  };
  let sectionNo = 0;
  const section = (title) => {
    sectionNo += 1;
    ensure(95); // keep a heading together with the first lines of its section
    doc.moveDown(0.9);
    const y = doc.y;
    doc.rect(MARGIN, y, 3, 14).fill(C.brand);
    doc
      .font(B)
      .fontSize(12.5)
      .fillColor(C.ink)
      .text(`${sectionNo}. ${title}`, MARGIN + 10, y + 1, { width: width - 10 });
    doc.moveDown(0.45);
  };
  const empty = (text) => para(text, { color: C.muted, font: R });

  // ---------------------------------------------------------------- title block
  const machine = report.machineInformation ?? session.machineSnapshot ?? {};
  doc.rect(0, 0, doc.page.width, 6).fill(C.brand);
  doc
    .font(B)
    .fontSize(10)
    .fillColor(C.brand)
    .text('YANTRAMITRA  ·  TROUBLESHOOTING REPORT', MARGIN, MARGIN - 8, { characterSpacing: 1 });
  doc.moveDown(0.4);
  para(session.title, { font: B, size: 17, color: C.ink });
  doc.moveDown(0.2);
  para(
    [
      `${machine.manufacturer ?? ''} ${machine.model ?? ''}`.trim(),
      `Generated ${dateText(report.createdAt)}`,
      `Report ${report.id ?? report._id}`,
    ]
      .filter(Boolean)
      .join('   |   '),
    { size: 9, color: C.muted },
  );
  doc.moveDown(0.6);

  // Confidence strip + insufficient-evidence warning.
  const conf = report.confidence ?? {};
  const quality = report.evidenceQuality ?? {};
  const stripY = doc.y;
  doc.roundedRect(MARGIN, stripY, width, 34, 4).fill(C.panel);
  doc
    .font(B)
    .fontSize(9.5)
    .fillColor(C.ink)
    .text(
      `Confidence: ${LEVEL[conf.level] ?? 'n/a'}${conf.score != null ? ` (${conf.score.toFixed(2)})` : ''}` +
        `      Evidence quality: ${LEVEL[quality.level] ?? 'n/a'}` +
        `      Sources: ${plural(quality.knowledgeBaseSources ?? 0, 'document')}, ${quality.webSources ?? 0} web, ${quality.officialSources ?? 0} official`,
      MARGIN + 10,
      stripY + 7,
      { width: width - 20 },
    );
  doc
    .font(R)
    .fontSize(8)
    .fillColor(C.muted)
    .text(
      'Confidence is an evidence-quality estimate, not a calibrated probability.',
      MARGIN + 10,
      stripY + 20,
      { width: width - 20 },
    );
  doc.y = stripY + 42;

  if (quality.insufficientEvidence) {
    const y = doc.y;
    const msg =
      'Not enough documentation for a confirmed diagnosis. The available documents and web ' +
      'sources do not cover this problem for this exact model; everything below is general ' +
      'guidance that a qualified technician must verify.';
    const h =
      doc
        .font(R)
        .fontSize(9)
        .heightOfString(msg, { width: width - 20 }) + 22;
    doc.roundedRect(MARGIN, y, width, h, 4).fillAndStroke(C.warnBg, C.warnLine);
    doc
      .font(B)
      .fontSize(9.5)
      .fillColor(C.warnText)
      .text('Insufficient evidence', MARGIN + 10, y + 7);
    doc
      .font(R)
      .fontSize(9)
      .text(msg, MARGIN + 10, y + 19, { width: width - 20 });
    doc.y = y + h + 6;
  }
  para('Read section 9 (Safety precautions) before carrying out any step in this report.', {
    font: B,
    size: 9,
    color: C.danger,
  });

  // ---------------------------------------------------------------- 1-4
  section('Problem summary');
  para(report.problemSummary || 'No summary was produced.');

  section('Machine information');
  const rows = [
    ['Category', machine.customCategory || CATEGORY[machine.category] || machine.category],
    ['Manufacturer', machine.manufacturer],
    ['Model', machine.model],
    ['Serial number', machine.serialNumber],
    ['Age', machine.ageYears != null ? `${machine.ageYears} years` : null],
    ['Operating conditions', machine.operatingConditions],
  ].filter(([, v]) => v);
  for (const [k, v] of rows) {
    ensure(18);
    const y = doc.y;
    doc.font(B).fontSize(9.5).fillColor(C.muted).text(k, MARGIN, y, { width: 130 });
    doc
      .font(R)
      .fillColor(C.text)
      .text(pdfText(v), MARGIN + 135, y, { width: width - 135 });
    doc.y = Math.max(doc.y, y + 14);
  }

  section('Reported symptoms');
  para(`Error / alarm code: ${session.errorCode || 'none reported'}`, { font: B });
  para(`Problem: ${session.problemDescription}`);
  if (report.reportedSymptoms?.length) {
    doc.moveDown(0.2);
    for (const s of report.reportedSymptoms) para(`•  ${s}`);
  } else {
    empty('No additional symptoms were reported.');
  }

  section('Error code analysis');
  if (report.errorCodeAnalysis) para(report.errorCodeAnalysis);
  else empty(session.errorCode ? 'No analysis was produced.' : 'No error code was reported.');

  // ---------------------------------------------------------------- findings
  const findings = (items, { likelihood = false, emptyText }) => {
    if (!items?.length) return empty(emptyText);
    items.forEach((f, i) => {
      ensure(48);
      const ev = EVIDENCE[f.evidenceType] ?? EVIDENCE.requires_verification;
      para(`${i + 1}. ${f.text}`, { font: B, color: C.ink });
      if (f.details) para(f.details, { x: MARGIN + 14, width: width - 14 });
      const meta = [
        ev.label,
        likelihood && f.likelihood ? `${LEVEL[f.likelihood]} likelihood` : null,
        f.citations?.length ? `Sources: ${f.citations.join(', ')}` : 'No source',
      ].filter(Boolean);
      para(meta.join('   ·   '), { size: 8.5, color: ev.color, x: MARGIN + 14, width: width - 14 });
      doc.moveDown(0.35);
    });
  };

  section('Possible causes (most likely first)');
  findings(report.possibleCauses, { likelihood: true, emptyText: 'No causes were identified.' });

  section('Supporting evidence');
  if (report.supportingEvidence?.length) {
    for (const e of report.supportingEvidence) {
      ensure(40);
      const y = doc.y;
      const quote = pdfText(`"${e.excerpt}"`);
      const h = doc
        .font(R)
        .fontSize(9.5)
        .heightOfString(quote, { width: width - 60 });
      doc.rect(MARGIN, y, 2, h + 2).fill(C.line);
      doc
        .font(B)
        .fontSize(9)
        .fillColor(C.brandDark)
        .text(e.sourceId, MARGIN + 10, y, { width: 36 });
      doc
        .font(R)
        .fontSize(9.5)
        .fillColor(C.text)
        .text(quote, MARGIN + 48, y, { width: width - 60 });
      doc.y = Math.max(doc.y, y + h) + 6;
    }
  } else {
    empty('No verbatim evidence could be quoted from the sources.');
  }

  section('Diagnostic steps (least invasive first)');
  findings(report.diagnosticSteps, { emptyText: 'No diagnostic steps were produced.' });

  section('Corrective actions');
  findings(report.correctiveActions, { emptyText: 'No corrective actions were produced.' });

  section('Safety precautions');
  const safety = report.safetyPrecautions?.length
    ? report.safetyPrecautions
    : [
        'Follow lockout/tagout and verify zero energy before any work.',
        'Work on electrical, hydraulic or pneumatic systems only if qualified to do so.',
      ];
  for (const s of safety) {
    const text = pdfText(s);
    const h = doc
      .font(R)
      .fontSize(9.5)
      .heightOfString(text, { width: width - 30 });
    ensure(h + 12);
    const y = doc.y;
    doc.rect(MARGIN, y, width, h + 10).fill(C.warnBg);
    doc.rect(MARGIN, y, 3, h + 10).fill(C.warnLine);
    doc
      .font(R)
      .fontSize(9.5)
      .fillColor(C.warnText)
      .text(text, MARGIN + 14, y + 5, { width: width - 30 });
    doc.y = y + h + 14;
  }

  // ---------------------------------------------------------------- sources
  section('Sources');
  if (report.sources?.length) {
    for (const s of report.sources) {
      ensure(42);
      const y = doc.y;
      doc.font(B).fontSize(9.5).fillColor(C.brandDark).text(s.sourceId, MARGIN, y, { width: 34 });
      doc
        .font(B)
        .fillColor(C.ink)
        .text(pdfText(s.title || 'Untitled source'), MARGIN + 36, y, { width: width - 36 });
      const meta = [
        sourceKindText(s),
        pages(s),
        s.section ? `section "${s.section}"` : null,
        s.publisher,
        s.retrievedAt ? `retrieved ${dateText(s.retrievedAt)}` : null,
        s.relevanceScore != null ? `relevance ${Number(s.relevanceScore).toFixed(2)}` : null,
      ].filter(Boolean);
      para(meta.join('  ·  '), { size: 8.5, color: C.muted, x: MARGIN + 36, width: width - 36 });
      if (s.url) {
        doc
          .font(R)
          .fontSize(8.5)
          .fillColor(C.info)
          .text(pdfText(s.url), MARGIN + 36, doc.y, {
            width: width - 36,
            link: s.url,
            underline: true,
          });
      }
      doc.moveDown(0.4);
    }
  } else {
    empty('No documentation was found for this problem.');
  }

  // ---------------------------------------------------------------- confidence
  section('Confidence and evidence quality');
  para(
    `Confidence: ${LEVEL[conf.level] ?? 'n/a'}${conf.score != null ? ` (score ${conf.score.toFixed(2)})` : ''}` +
      `   ·   Evidence quality: ${LEVEL[quality.level] ?? 'n/a'}`,
    { font: B },
  );
  if (conf.rationale) para(conf.rationale);
  if (quality.notes) para(quality.notes, { color: C.warnText });
  para(
    'The score is an estimate of how relevant, trustworthy, model-specific and well-cited the ' +
      'evidence is. It is not a measured probability that the diagnosis is correct.',
    { size: 8.5, color: C.muted },
  );

  // ---------------------------------------------------------------- disclaimer
  ensure(90);
  doc.moveDown(1.2);
  const dy = doc.y;
  const disclaimer =
    'This report was generated by YantraMitra, an AI assistant, from the documents and web ' +
    'sources listed above. It supports qualified maintenance personnel and does not replace the ' +
    "manufacturer's documentation, your site's safety procedures or professional judgement. " +
    'Verify every value and step against the machine-specific documentation before acting, ' +
    'and never bypass interlocks, guards or safety devices. Items marked "requires technician ' +
    'verification" are general guidance not found in the sources.';
  const dh = doc
    .font(R)
    .fontSize(8.5)
    .heightOfString(disclaimer, { width: width - 20 });
  doc
    .roundedRect(MARGIN, dy, width, dh + 26, 4)
    .lineWidth(0.8)
    .stroke(C.line);
  doc
    .font(B)
    .fontSize(9)
    .fillColor(C.ink)
    .text('Disclaimer', MARGIN + 10, dy + 8);
  doc
    .font(R)
    .fontSize(8.5)
    .fillColor(C.muted)
    .text(disclaimer, MARGIN + 10, dy + 21, { width: width - 20 });

  // ---------------------------------------------------------------- footers
  const range = doc.bufferedPageRange();
  for (let i = range.start; i < range.start + range.count; i += 1) {
    doc.switchToPage(i);
    const saved = doc.page.margins.bottom;
    doc.page.margins.bottom = 0; // writing inside the bottom margin must not add a page
    const y = doc.page.height - MARGIN - 6;
    doc
      .moveTo(MARGIN, y - 6)
      .lineTo(doc.page.width - MARGIN, y - 6)
      .lineWidth(0.5)
      .stroke(C.line);
    doc
      .font(R)
      .fontSize(7.5)
      .fillColor(C.muted)
      .text(pdfText(`YantraMitra  ·  ${session.title}`).slice(0, 110), MARGIN, y, {
        width: width - 70,
        lineBreak: false,
      })
      .text(`Page ${i + 1} of ${range.count}`, MARGIN + width - 70, y, {
        width: 70,
        align: 'right',
        lineBreak: false,
      });
    doc.page.margins.bottom = saved;
  }

  doc.end();
  return done;
}

/** A safe download name, e.g. "yantramitra-report-vortex-vl-200-alm-2104.pdf". */
export function pdfFileName(session) {
  const m = session.machineSnapshot ?? {};
  const slug = [m.manufacturer, m.model, session.errorCode]
    .filter(Boolean)
    .join(' ')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
  return `yantramitra-report${slug ? `-${slug}` : ''}.pdf`;
}
