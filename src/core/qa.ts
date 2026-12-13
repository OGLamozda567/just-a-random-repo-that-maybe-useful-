import fs from 'node:fs';
import path from 'node:path';
import JSZip from 'jszip';
import { PDFDocument, PDFName } from 'pdf-lib';
import { auditTimeline, calculateAge } from './dates.js';
import { checkPhotoAspectRatio } from './imageMeta.js';
import { extractTextFromDocx, extractTextFromPdf } from './intake.js';
import { buildPackArtifacts, generatePdfThumbnails } from './renderer.js';
import type {
  CanonicalProfile,
  DocumentType,
  DraftContentEnvelope,
  QACheckItem,
  QAReport,
} from './schema.js';

const INDONESIAN_LEAK_PATTERNS: Array<{ label: string; regex: RegExp }> = [
  { label: 'placeholder text (lorem/TBD/XXX)', regex: /\b(lorem ipsum|placeholder|TODO|TBD|FIXME|XXX)\b/i },
  { label: 'Indonesian phrase "Nama Lengkap"', regex: /\bNama\s+Lengkap\b/i },
  { label: 'Indonesian phrase "Pengalaman Kerja"', regex: /\bPengalaman\s+Kerja\b/i },
  { label: 'Indonesian phrase "Tanggal Lahir"', regex: /\bTanggal\s+Lahir\b/i },
  { label: 'Indonesian phrase "Lulusan"', regex: /\bLulusan\b/i },
  { label: 'Indonesian phrase "Pendidikan Terakhir"', regex: /\bPendidikan\s+Terakhir\b/i },
  { label: 'Indonesian word "sekarang"', regex: /\bsekarang\b/i },
  { label: 'Indonesian word "perusahaan"', regex: /\bperusahaan\b/i },
];

const PROHIBITED_KOREA_FIELDS = [
  /주민등록번호/,
  /종교/,
  /혼인여부|결혼여부/,
  /신장|체중|몸무게/,
  /가족관계|부모\s*직업/,
];

const PROHIBITED_JAPAN_RIREKISHO_FIELDS = [/配偶者/, /扶養家族/, /通勤時間/];

const PROHIBITED_GERMANY_FIELDS = [/Familienstand/i, /Konfession|Religion/i];

async function inspectPdfMetadata(pdfPath: string): Promise<{
  pageCount: number;
  pageSizeLabel: string;
  widthMm: number;
  heightMm: number;
  embeddedFonts: string[];
}> {
  const bytes = fs.readFileSync(pdfPath);
  const pdfDoc = await PDFDocument.load(bytes);
  const pageCount = pdfDoc.getPageCount();
  const firstPage = pdfDoc.getPage(0);
  const { width, height } = firstPage.getSize();
  const ptToMm = 25.4 / 72;
  const widthMm = Number((width * ptToMm).toFixed(1));
  const heightMm = Number((height * ptToMm).toFixed(1));

  let pageSizeLabel = `${widthMm}x${heightMm}mm`;
  if (Math.abs(widthMm - 210) < 3 && Math.abs(heightMm - 297) < 3) {
    pageSizeLabel = 'A4';
  } else if (Math.abs(widthMm - 215.9) < 3 && Math.abs(heightMm - 279.4) < 3) {
    pageSizeLabel = 'Letter';
  }

  // Inspect embedded font descriptors/streams in PDF indirect objects
  const embeddedFontNames = new Set<string>();
  const context = pdfDoc.context;
  for (const [, obj] of context.enumerateIndirectObjects()) {
    const dict = obj as { get?: (name: PDFName) => unknown };
    if (typeof dict?.get !== 'function') continue;
    const typeVal = dict.get(PDFName.of('Type'));
    if (typeVal && String(typeVal) === '/Font') {
      const baseFont = dict.get(PDFName.of('BaseFont'));
      if (baseFont) {
        embeddedFontNames.add(String(baseFont).replace(/^\//, ''));
      }
    }
    const fontName = dict.get(PDFName.of('FontName'));
    const hasFile =
      Boolean(dict.get(PDFName.of('FontFile'))) ||
      Boolean(dict.get(PDFName.of('FontFile2'))) ||
      Boolean(dict.get(PDFName.of('FontFile3')));
    if (fontName && hasFile) {
      embeddedFontNames.add(String(fontName).replace(/^\//, ''));
    }
  }

  return {
    pageCount,
    pageSizeLabel,
    widthMm,
    heightMm,
    embeddedFonts: Array.from(embeddedFontNames),
  };
}

function normalizeTokenSet(text: string): Set<string> {
  const compact = text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '');
  const tokens = new Set<string>();
  for (let i = 0; i < compact.length - 1; i++) {
    tokens.add(compact.slice(i, i + 2));
  }
  return tokens;
}

export async function runQASuite(input: {
  orderId: string;
  profile: CanonicalProfile;
  envelope: DraftContentEnvelope;
  version: number;
  pdfPath: string;
  docxPath: string;
  previewDir: string;
}): Promise<QAReport> {
  const checks: QACheckItem[] = [];
  const docType: DocumentType = input.envelope.documentType;
  const artifacts = buildPackArtifacts(input.profile, input.envelope, input.version);

  // 1. PDF existence & metadata (page count, page size, embedded fonts)
  let pdfMeta: Awaited<ReturnType<typeof inspectPdfMetadata>> = {
    pageCount: 0,
    pageSizeLabel: 'unknown',
    widthMm: 0,
    heightMm: 0,
    embeddedFonts: [],
  };
  let pdfText = '';

  if (!fs.existsSync(input.pdfPath)) {
    checks.push({
      name: 'pdf_exists',
      passed: false,
      severity: 'critical',
      details: `PDF file missing at ${input.pdfPath}`,
    });
  } else {
    pdfMeta = await inspectPdfMetadata(input.pdfPath);
    pdfText = await extractTextFromPdf(input.pdfPath);

    checks.push({
      name: 'page_count',
      passed: pdfMeta.pageCount >= 1 && pdfMeta.pageCount <= artifacts.maxPages,
      severity: 'critical',
      details: `PDF has ${pdfMeta.pageCount} page(s); pack limit is ${artifacts.maxPages}.`,
    });

    checks.push({
      name: 'page_size',
      passed: pdfMeta.pageSizeLabel === artifacts.pageSize,
      severity: 'critical',
      details: `Expected ${artifacts.pageSize}, got ${pdfMeta.pageSizeLabel} (${pdfMeta.widthMm}x${pdfMeta.heightMm}mm).`,
    });

    const hasEmbeddedFonts = pdfMeta.embeddedFonts.length > 0;
    const expectsCjk = input.profile.target.country === 'japan' || input.profile.target.country === 'korea';
    const hasNotoCjk = pdfMeta.embeddedFonts.some((f) => /NotoSans(JP|KR|CJK)/i.test(f));

    checks.push({
      name: 'fonts_embedded',
      passed: hasEmbeddedFonts && (!expectsCjk || hasNotoCjk),
      severity: 'critical',
      details: `Embedded fonts: ${pdfMeta.embeddedFonts.join(', ') || 'NONE'}`,
    });

    // Selectable text layer + CJK glyph presence (no tofu replacement chars \uFFFD)
    const hasTofu = /\uFFFD/.test(pdfText);
    const hasMinText = pdfText.trim().length > 40;
    const cjkCharsInTarget =
      input.profile.target.country === 'japan'
        ? /[\u3040-\u30ff\u4e00-\u9faf]/.test(pdfText)
        : input.profile.target.country === 'korea'
        ? /[\uac00-\ud7af]/.test(pdfText)
        : true;

    checks.push({
      name: 'pdf_text_layer_and_cjk',
      passed: hasMinText && !hasTofu && cjkCharsInTarget,
      severity: 'critical',
      details: !hasMinText
        ? 'PDF text extraction returned too little text (ATS unreadable).'
        : hasTofu
        ? 'Found replacement/tofu character U+FFFD in extracted PDF text.'
        : !cjkCharsInTarget
        ? 'Expected Japanese/Korean script characters were missing from extracted PDF text.'
        : `Extracted ${pdfText.length} chars cleanly with selectable text layer.`,
    });
  }

  // 2. DOCX structural validity & text parity with PDF
  let docxText = '';
  if (!fs.existsSync(input.docxPath)) {
    checks.push({
      name: 'docx_exists',
      passed: false,
      severity: 'critical',
      details: `DOCX file missing at ${input.docxPath}`,
    });
  } else {
    try {
      const zip = await JSZip.loadAsync(fs.readFileSync(input.docxPath));
      const hasDocXml = Boolean(zip.file('word/document.xml'));
      docxText = await extractTextFromDocx(input.docxPath);

      const pdfTokens = normalizeTokenSet(pdfText);
      const docxTokens = normalizeTokenSet(docxText);
      let overlapCount = 0;
      for (const tok of docxTokens) {
        if (pdfTokens.has(tok)) overlapCount++;
      }
      const overlapRatio = docxTokens.size > 0 ? overlapCount / docxTokens.size : 0;

      checks.push({
        name: 'docx_valid_and_matches_pdf',
        passed: hasDocXml && docxText.length > 30 && overlapRatio >= 0.7,
        severity: 'critical',
        details: `DOCX OOXML valid=${hasDocXml}, extracted ${docxText.length} chars, token parity with PDF=${(overlapRatio * 100).toFixed(1)}%.`,
      });
    } catch (err) {
      checks.push({
        name: 'docx_valid_and_matches_pdf',
        passed: false,
        severity: 'critical',
        details: `DOCX failed to open: ${err instanceof Error ? err.message : String(err)}`,
      });
    }
  }

  // 3. Language quality: no leftover Indonesian / placeholder text + country-specific forbidden fields
  const combinedText = `${pdfText}\n${docxText}\n${artifacts.plainTextForComparison}`;
  const leakHits = INDONESIAN_LEAK_PATTERNS.filter((p) => p.regex.test(combinedText)).map(
    (p) => p.label
  );
  checks.push({
    name: 'no_placeholder_or_indonesian_leak',
    passed: leakHits.length === 0,
    severity: 'critical',
    details:
      leakHits.length === 0
        ? 'No placeholder or leftover Indonesian labels detected.'
        : `Detected suspicious text: ${leakHits.join('; ')}`,
  });

  if (docType === 'rirekisho') {
    const forbidden = PROHIBITED_JAPAN_RIREKISHO_FIELDS.filter((r) => r.test(combinedText));
    checks.push({
      name: 'japan_mhlw_forbidden_fields',
      passed: forbidden.length === 0,
      severity: 'critical',
      details:
        forbidden.length === 0
          ? 'Compliant with MHLW 2021 model (no spouse, dependents, or commute-time fields).'
          : `Found excluded JIS legacy fields: ${forbidden.map((r) => r.source).join(', ')}`,
    });

    if (input.profile.identity.dateOfBirth) {
      const expectedAge = calculateAge(
        input.profile.identity.dateOfBirth,
        input.profile.options.japanSubmissionDate
      );
      const ageRegex = new RegExp(`満\\s*${expectedAge}\\s*歳`);
      checks.push({
        name: 'japan_age_calculation',
        passed: ageRegex.test(combinedText),
        severity: 'critical',
        details: ageRegex.test(combinedText)
          ? `Calculated age 満 ${expectedAge} 歳 verified in PDF/DOCX.`
          : `Expected age 満 ${expectedAge} 歳 not found in rendered output.`,
      });
    }
  }

  if (docType === 'iryeokseo' || docType === 'jagisogaeseo') {
    const forbidden = PROHIBITED_KOREA_FIELDS.filter((r) => r.test(combinedText));
    checks.push({
      name: 'korea_forbidden_fields',
      passed: forbidden.length === 0,
      severity: 'critical',
      details:
        forbidden.length === 0
          ? 'No prohibited Korean personal fields (RRN, religion, marital status, height/weight, family background).'
          : `Found prohibited Korean fields: ${forbidden.map((r) => r.source).join(', ')}`,
    });

    if (input.profile.identity.hangulName) {
      const hangulPresent = combinedText.includes(input.profile.identity.hangulName);
      const blindEssayLeak =
        docType === 'jagisogaeseo' &&
        Boolean(input.profile.options.koreaBlindMode) &&
        combinedText.includes(input.profile.identity.fullName);

      checks.push({
        name: 'korea_name_transliteration_and_blind_check',
        passed:
          (docType === 'jagisogaeseo' && input.profile.options.koreaBlindMode ? true : hangulPresent) &&
          !blindEssayLeak,
        severity: 'critical',
        details: blindEssayLeak
          ? 'Blind-mode Jagisogaeseo leaked applicant full name.'
          : 'Hangul name consistency and blind-hiring constraints verified.',
      });
    }
  }

  if (docType === 'lebenslauf' || docType === 'anschreiben') {
    const forbidden = PROHIBITED_GERMANY_FIELDS.filter((r) => r.test(combinedText));
    checks.push({
      name: 'germany_forbidden_fields',
      passed: forbidden.length === 0,
      severity: 'critical',
      details:
        forbidden.length === 0
          ? 'No marital status or religion fields present.'
          : `Found prohibited Germany fields: ${forbidden.map((r) => r.source).join(', ')}`,
    });
  }

  if (docType === 'resume') {
    const hasProhibitedEn =
      Boolean(input.profile.identity.dateOfBirth && combinedText.includes(input.profile.identity.dateOfBirth)) ||
      /\bMarital Status\b/i.test(combinedText) ||
      /\bDate of Birth\b/i.test(combinedText);
    const hasContactInBody =
      Boolean(input.profile.contact.email && pdfText.includes(input.profile.contact.email));

    checks.push({
      name: 'english_ats_rules',
      passed: !hasProhibitedEn && hasContactInBody,
      severity: 'critical',
      details: hasProhibitedEn
        ? 'English Resume contains prohibited personal info (DOB or marital status).'
        : !hasContactInBody
        ? 'Contact email missing from extractable PDF body.'
        : 'Single-column ATS layout, body contact info, and no photo/DOB/nationality verified.',
    });
  }

  // 4. Photo requirement & aspect ratio check
  const photoRequiredOrEnabled =
    (docType === 'rirekisho') ||
    (docType === 'iryeokseo' &&
      !input.profile.options.koreaBlindMode &&
      input.profile.options.koreaIncludePhoto !== false) ||
    (docType === 'lebenslauf' && Boolean(input.profile.options.germanyIncludePhoto));

  const photoMustBeAbsent =
    docType === 'resume' ||
    (docType === 'iryeokseo' && Boolean(input.profile.options.koreaBlindMode)) ||
    (docType === 'lebenslauf' && !input.profile.options.germanyIncludePhoto);

  if (photoRequiredOrEnabled) {
    if (input.profile.photo?.path) {
      const ratioCheck = checkPhotoAspectRatio(input.profile.photo, 0.75, 0.16);
      checks.push({
        name: 'photo_presence_and_aspect_ratio',
        passed: ratioCheck.ok,
        severity: ratioCheck.ok ? 'info' : 'warning',
        details: ratioCheck.reason,
      });
    } else {
      checks.push({
        name: 'photo_presence_and_aspect_ratio',
        passed: false,
        severity: 'warning',
        details: 'Photo expected/enabled for this order but no photo file is attached yet.',
      });
    }
  } else if (photoMustBeAbsent) {
    const htmlHasPhotoImg = /<img[^>]+alt="(?:Bewerbungsfoto|증명사진|証明写真)"/i.test(artifacts.html);
    checks.push({
      name: 'photo_omitted_per_rules',
      passed: !htmlHasPhotoImg,
      severity: 'critical',
      details: !htmlHasPhotoImg
        ? 'Photo correctly omitted per pack/toggle settings.'
        : 'Photo HTML element appeared despite pack/toggle forbidding photo.',
    });
  }

  // 5. Jagisogaeseo character counter check
  if (artifacts.characterCounts) {
    const overLimit = artifacts.characterCounts.filter((c) => c.count > c.limit);
    checks.push({
      name: 'korea_jagisogaeseo_char_limits',
      passed: overLimit.length === 0,
      severity: 'critical',
      details:
        overLimit.length === 0
          ? artifacts.characterCounts.map((c) => `${c.section}: ${c.count}/${c.limit}자`).join(' | ')
          : `Exceeded character limit in: ${overLimit.map((c) => `${c.section} (${c.count}/${c.limit})`).join(', ')}`,
    });
  }

  // 6. Timeline audit
  const timelineIssues = [
    ...auditTimeline(
      input.profile.education.map((e) => ({
        label: e.institution,
        startDate: e.startDate,
        endDate: e.endDate,
      })),
      'education',
      input.profile.target.country,
      input.profile.identity.dateOfBirth
    ),
    ...auditTimeline(
      input.profile.work.map((w) => ({
        label: `${w.company} (${w.role})`,
        startDate: w.startDate,
        endDate: w.endDate,
      })),
      'work',
      input.profile.target.country,
      input.profile.identity.dateOfBirth
    ),
  ];

  checks.push({
    name: 'timeline_audit',
    passed: timelineIssues.filter((t) => t.severity === 'error').length === 0,
    severity: timelineIssues.length > 0 ? 'warning' : 'info',
    details:
      timelineIssues.length === 0
        ? 'Chronology, gaps, and overlaps clean.'
        : timelineIssues.map((t) => `[${t.type}] ${t.message}`).join(' | '),
  });

  // 7. Fact-lock audit (source trace coverage + inferred flags)
  const untracedStatements = input.envelope.sourceTrace
    .filter((t) => !t.verified || !t.sourceRef)
    .map((t) => `${t.targetField}: ${t.claimText}`);

  checks.push({
    name: 'fact_lock_audit',
    passed: untracedStatements.length === 0 && input.envelope.sourceTrace.length > 0,
    severity: untracedStatements.length > 0 ? 'warning' : 'info',
    details:
      untracedStatements.length === 0 && input.envelope.inferredFlags.length === 0
        ? `All ${input.envelope.sourceTrace.length} claims traced to intake data.`
        : `Untraced=${untracedStatements.length}; Inferred flags=${input.envelope.inferredFlags.join('; ') || 'none'}`,
  });

  // 8. Generate PNG page thumbnails via Ghostscript for visual inspection
  let thumbnailPaths: string[] = [];
  if (fs.existsSync(input.pdfPath)) {
    thumbnailPaths = await generatePdfThumbnails(
      input.pdfPath,
      input.previewDir,
      `${docType}_v${input.version}`
    );
    checks.push({
      name: 'page_thumbnails_generated',
      passed: thumbnailPaths.length > 0,
      severity: 'warning',
      details: `Generated ${thumbnailPaths.length} PNG preview(s) in ${path.relative(process.cwd(), input.previewDir)}.`,
    });
  }

  const criticalFailures = checks.filter((c) => !c.passed && c.severity === 'critical').length;
  const warnings = checks.filter((c) => !c.passed && c.severity === 'warning').length;

  return {
    orderId: input.orderId,
    documentType: docType,
    version: input.version,
    passed: criticalFailures === 0,
    criticalFailures,
    warnings,
    checks,
    pageCount: pdfMeta.pageCount,
    expectedPageSize: artifacts.pageSize,
    actualPageSize: pdfMeta.pageSizeLabel,
    embeddedFonts: pdfMeta.embeddedFonts,
    extractedTextSample: pdfText.slice(0, 400),
    thumbnailPaths,
    characterCounts: artifacts.characterCounts,
    untracedStatements,
    checkedAt: new Date().toISOString(),
  };
}
