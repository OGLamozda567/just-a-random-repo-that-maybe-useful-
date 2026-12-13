import fs from 'node:fs';
import {
  AlignmentType,
  BorderStyle,
  Document,
  ImageRun,
  Paragraph,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
  convertMillimetersToTwip,
} from 'docx';
import { calculateAge, formatFullDateForCountry, parseYearMonth } from '../dates.js';
import { escapeHtml, getOfflineFontCss, imageFileToDataUri } from '../fonts.js';
import type { CanonicalProfile } from '../schema.js';
import { buildDocumentFilenameBase, type RenderedPackArtifacts } from './types.js';

export interface RirekishoContent {
  submissionDateIso?: string;
  furiganaName: string;
  fullName: string;
  gender?: string; // blank by default unless explicitly requested
  postalCode?: string;
  addressFurigana?: string;
  address: string;
  phone: string;
  email: string;
  educationRows: Array<{ year: string; month: string; text: string }>;
  workRows: Array<{ year: string; month: string; text: string }>;
  licenseRows: Array<{ year: string; month: string; text: string }>;
  motivation: string;
  requests: string;
}

export interface ShokumuContent {
  submissionDateIso?: string;
  fullName: string;
  summary: string;
  workHistory: Array<{
    company: string;
    industry: string;
    period: string;
    role: string;
    employmentType?: string;
    duties: string[];
    achievements: string[];
  }>;
  skillsAndTools: string[];
  languages: string[];
  qualifications: string[];
  selfPr: string;
}

function splitYearMonth(input?: string): { year: string; month: string } {
  const ym = parseYearMonth(input);
  if (!ym) {
    const yOnly = (input || '').trim().match(/^(\d{4})$/);
    return { year: yOnly ? yOnly[1] : '', month: '' };
  }
  return { year: String(ym.year), month: String(ym.month) };
}

export function buildDefaultRirekishoFromProfile(profile: CanonicalProfile): RirekishoContent {
  const submissionDateIso =
    profile.options.japanSubmissionDate || new Date().toISOString().slice(0, 10);

  const eduSorted = [...profile.education].sort((a, b) => {
    const ay = parseYearMonth(a.startDate);
    const by = parseYearMonth(b.startDate);
    if (!ay || !by) return 0;
    return ay.year * 12 + ay.month - (by.year * 12 + by.month);
  });

  const educationRows: Array<{ year: string; month: string; text: string }> = [];
  for (const edu of eduSorted) {
    const start = splitYearMonth(edu.startDate);
    const end = splitYearMonth(edu.endDate);
    const schoolLabel = [edu.institution, edu.major || edu.degree].filter(Boolean).join(' ');
    educationRows.push({
      year: start.year,
      month: start.month,
      text: `${schoolLabel} 入学`,
    });
    if (edu.endDate && /present|sekarang/i.test(edu.endDate)) {
      educationRows.push({
        year: '',
        month: '',
        text: `${schoolLabel} 在学中`,
      });
    } else {
      educationRows.push({
        year: end.year,
        month: end.month,
        text: `${schoolLabel} ${edu.status === 'expected' ? '卒業見込' : '卒業'}`,
      });
    }
  }

  const workSorted = [...profile.work].sort((a, b) => {
    const ay = parseYearMonth(a.startDate);
    const by = parseYearMonth(b.startDate);
    if (!ay || !by) return 0;
    return ay.year * 12 + ay.month - (by.year * 12 + by.month);
  });

  const workRows: Array<{ year: string; month: string; text: string }> = [];
  for (const w of workSorted) {
    const start = splitYearMonth(w.startDate);
    const label = `${w.company}（${w.role}）`;
    workRows.push({
      year: start.year,
      month: start.month,
      text: `${label} 入社`,
    });
    if (w.endDate && /present|sekarang/i.test(w.endDate)) {
      workRows.push({
        year: '',
        month: '',
        text: '現在に至る',
      });
    } else {
      const end = splitYearMonth(w.endDate);
      workRows.push({
        year: end.year,
        month: end.month,
        text: `${w.company} ${w.leavingReason || '退職'}`,
      });
    }
  }

  const licenseRows: Array<{ year: string; month: string; text: string }> = [];
  for (const lang of profile.languages) {
    if (/japanese|english|korean|german/i.test(lang.language) && lang.level) {
      const d = splitYearMonth(lang.dateObtained);
      const langJa = /japanese/i.test(lang.language)
        ? '日本語能力試験'
        : /english/i.test(lang.language)
        ? '英語'
        : /korean/i.test(lang.language)
        ? '韓国語'
        : 'ドイツ語';
      licenseRows.push({
        year: d.year,
        month: d.month,
        text: `${langJa} ${lang.level}${lang.scoreOrDetail ? `（${lang.scoreOrDetail}）` : ''} 取得`,
      });
    }
  }
  for (const cert of profile.certifications) {
    const d = splitYearMonth(cert.dateObtained);
    licenseRows.push({
      year: d.year,
      month: d.month,
      text: `${cert.name}${cert.scoreOrGrade ? `（${cert.scoreOrGrade}）` : ''} 取得`,
    });
  }

  return {
    submissionDateIso,
    furiganaName: profile.identity.furigana || '',
    fullName: profile.identity.fullName,
    gender: profile.options.japanGender || '',
    postalCode: profile.contact.postalCode || '',
    addressFurigana: '',
    address: profile.contact.address || profile.contact.city || '',
    phone: profile.contact.phone || '',
    email: profile.contact.email || '',
    educationRows,
    workRows,
    licenseRows,
    motivation:
      profile.target.motivationNotes ||
      `${profile.target.targetCompany || '貴社'}の${profile.target.targetRole || '募集職種'}において、これまでの経験と語学力を活かして貢献したく志望いたしました。`,
    requests: profile.options.japanRequests || '貴社の規定に従います。',
  };
}

export function renderJapanRirekisho(
  profile: CanonicalProfile,
  content: RirekishoContent,
  version: number
): RenderedPackArtifacts {
  const submissionDateIso =
    content.submissionDateIso ||
    profile.options.japanSubmissionDate ||
    new Date().toISOString().slice(0, 10);
  const subFormatted = `${formatFullDateForCountry(submissionDateIso, 'japan')}現在`;
  const dobFormatted = profile.identity.dateOfBirth
    ? formatFullDateForCountry(profile.identity.dateOfBirth, 'japan')
    : '';
  const age = profile.identity.dateOfBirth
    ? calculateAge(profile.identity.dateOfBirth, submissionDateIso)
    : undefined;
  const dobLine = dobFormatted
    ? `${dobFormatted}生（満 ${age} 歳）`
    : '未記入';

  // MHLW 2021 rule: gender is optional and blank unless explicitly provided
  const genderDisplay = content.gender?.trim() || '';

  // Build combined chronological table rows (学歴 then 職歴 then 以上)
  const historyRows: Array<{ year: string; month: string; text: string; align?: 'center' | 'right' | 'left'; bold?: boolean }> = [];
  historyRows.push({ year: '', month: '', text: '学　歴', align: 'center', bold: true });
  for (const r of content.educationRows) {
    historyRows.push({ year: r.year, month: r.month, text: r.text, align: 'left' });
  }
  historyRows.push({ year: '', month: '', text: '職　歴', align: 'center', bold: true });
  if (content.workRows.length === 0) {
    historyRows.push({ year: '', month: '', text: 'なし', align: 'left' });
  } else {
    for (const r of content.workRows) {
      historyRows.push({ year: r.year, month: r.month, text: r.text, align: 'left' });
    }
  }
  historyRows.push({ year: '', month: '', text: '以上', align: 'right' });

  const minPage1History = 18;
  const page1History = historyRows.slice(0, minPage1History);
  while (page1History.length < minPage1History) {
    page1History.push({ year: '', month: '', text: '' });
  }
  const overflowHistory = historyRows.slice(minPage1History);

  const licenseRows = [...content.licenseRows];
  while (licenseRows.length < 6) {
    licenseRows.push({ year: '', month: '', text: '' });
  }

  const photoDataUri = imageFileToDataUri(profile.photo?.path);
  const fontCss = getOfflineFontCss('japan');

  const html = `<!DOCTYPE html>
<html lang="ja">
<head>
<meta charset="UTF-8" />
<style>
${fontCss}
@page {
  size: A4 portrait;
  margin: 12mm 14mm;
}
* { box-sizing: border-box; margin: 0; padding: 0; }
body {
  font-family: 'Noto Sans JP', 'Noto Sans', sans-serif;
  font-size: 9.2pt;
  line-height: 1.42;
  color: #111111;
}
.page {
  width: 100%;
  page-break-after: always;
}
.page:last-child {
  page-break-after: auto;
}
.header-row {
  display: flex;
  justify-content: space-between;
  align-items: flex-end;
  margin-bottom: 4mm;
}
.doc-title {
  font-size: 16pt;
  font-weight: 700;
  letter-spacing: 0.35em;
}
.sub-date {
  font-size: 9pt;
}
.top-grid {
  display: flex;
  gap: 4mm;
  align-items: flex-start;
  margin-bottom: 3mm;
}
.top-left {
  flex: 1;
}
.photo-box {
  width: 30mm;
  height: 40mm;
  border: 1px dashed #444;
  display: flex;
  align-items: center;
  justify-content: center;
  overflow: hidden;
  flex-shrink: 0;
  text-align: center;
  font-size: 7.5pt;
  color: #555;
  background: #fafafa;
}
.photo-box img {
  width: 30mm;
  height: 40mm;
  object-fit: cover;
  display: block;
}
table.mhlw {
  width: 100%;
  border-collapse: collapse;
  table-layout: fixed;
}
table.mhlw td, table.mhlw th {
  border: 1px solid #222222;
  padding: 1.9mm 2.2mm;
  vertical-align: middle;
  word-wrap: break-word;
}
.label {
  font-size: 7.8pt;
  color: #222;
  background: #f9f9f9;
}
.furi-row td {
  border-bottom: 1px dashed #666;
  font-size: 7.8pt;
  padding: 1mm 2.2mm;
}
.name-cell {
  font-size: 14pt;
  font-weight: 700;
  padding: 2.5mm 2.2mm !important;
}
.col-year { width: 16mm; text-align: center; }
.col-month { width: 11mm; text-align: center; }
.hist-center { text-align: center; font-weight: 700; letter-spacing: 0.2em; }
.hist-right { text-align: right; padding-right: 4mm !important; }
.section-box {
  width: 100%;
  border: 1px solid #222;
  margin-top: 3mm;
}
.section-title {
  background: #f5f5f5;
  border-bottom: 1px solid #222;
  padding: 1.3mm 2.5mm;
  font-size: 8.5pt;
  font-weight: 700;
}
.section-body {
  padding: 2.5mm 3mm;
  min-height: 28mm;
  white-space: pre-wrap;
}
.mhlw-note {
  margin-top: 2mm;
  font-size: 7.5pt;
  color: #444;
}
</style>
</head>
<body>
  <div class="page">
    <div class="header-row">
      <div class="doc-title">履歴書</div>
      <div class="sub-date">${escapeHtml(subFormatted)}</div>
    </div>

    <div class="top-grid">
      <div class="top-left">
        <table class="mhlw">
          <tr class="furi-row">
            <td style="width: 22mm;" class="label">ふりがな</td>
            <td colspan="2">${escapeHtml(content.furiganaName)}</td>
          </tr>
          <tr>
            <td class="label">氏　名</td>
            <td colspan="2" class="name-cell">${escapeHtml(content.fullName)}</td>
          </tr>
          <tr>
            <td class="label">生年月日</td>
            <td>${escapeHtml(dobLine)}</td>
            <td style="width: 34mm;"><span class="label" style="background:none;margin-right:2mm;">※性別</span>${escapeHtml(genderDisplay)}</td>
          </tr>
        </table>
      </div>
      <div class="photo-box">
        ${
          photoDataUri
            ? `<img src="${photoDataUri}" alt="証明写真" />`
            : '写真を貼る位置<br/>（縦40mm×横30mm）'
        }
      </div>
    </div>

    <table class="mhlw" style="margin-bottom: 3mm;">
      <tr class="furi-row">
        <td style="width: 22mm;" class="label">ふりがな</td>
        <td>${escapeHtml(content.addressFurigana || '')}</td>
        <td style="width: 18mm;" class="label">電　話</td>
        <td style="width: 56mm;">${escapeHtml(content.phone)}</td>
      </tr>
      <tr>
        <td class="label">現住所</td>
        <td>〒${escapeHtml(content.postalCode || '')}<br/>${escapeHtml(content.address)}</td>
        <td class="label">E-mail</td>
        <td style="font-size:7.6pt;word-break:break-all;">${escapeHtml(content.email)}</td>
      </tr>
    </table>

    <table class="mhlw">
      <thead>
        <tr class="label">
          <th class="col-year">年</th>
          <th class="col-month">月</th>
          <th>学歴・職歴（各別にまとめて書く）</th>
        </tr>
      </thead>
      <tbody>
        ${page1History
          .map(
            (r) => `
          <tr>
            <td class="col-year">${escapeHtml(r.year)}</td>
            <td class="col-month">${escapeHtml(r.month)}</td>
            <td class="${r.align === 'center' ? 'hist-center' : r.align === 'right' ? 'hist-right' : ''}">${escapeHtml(r.text)}</td>
          </tr>`
          )
          .join('')}
      </tbody>
    </table>
    <div class="mhlw-note">※「性別」欄：記載は任意です。未記載とすることも可能です。（厚生労働省履歴書様式例準拠）</div>
  </div>

  <div class="page">
    ${
      overflowHistory.length > 0
        ? `
    <table class="mhlw" style="margin-bottom: 3mm;">
      <thead>
        <tr class="label">
          <th class="col-year">年</th>
          <th class="col-month">月</th>
          <th>学歴・職歴（続き）</th>
        </tr>
      </thead>
      <tbody>
        ${overflowHistory
          .map(
            (r) => `
          <tr>
            <td class="col-year">${escapeHtml(r.year)}</td>
            <td class="col-month">${escapeHtml(r.month)}</td>
            <td class="${r.align === 'center' ? 'hist-center' : r.align === 'right' ? 'hist-right' : ''}">${escapeHtml(r.text)}</td>
          </tr>`
          )
          .join('')}
      </tbody>
    </table>`
        : ''
    }

    <table class="mhlw">
      <thead>
        <tr class="label">
          <th class="col-year">年</th>
          <th class="col-month">月</th>
          <th>免許・資格</th>
        </tr>
      </thead>
      <tbody>
        ${licenseRows
          .map(
            (r) => `
          <tr>
            <td class="col-year">${escapeHtml(r.year)}</td>
            <td class="col-month">${escapeHtml(r.month)}</td>
            <td>${escapeHtml(r.text)}</td>
          </tr>`
          )
          .join('')}
      </tbody>
    </table>

    <div class="section-box">
      <div class="section-title">志望の動機、特技、好きな学科、アピールポイントなど</div>
      <div class="section-body" style="min-height: 55mm;">${escapeHtml(content.motivation)}</div>
    </div>

    <div class="section-box">
      <div class="section-title">本人希望記入欄（特に給料・職種・勤務時間・勤務地・その他についての希望などがあれば記入）</div>
      <div class="section-body" style="min-height: 32mm;">${escapeHtml(content.requests)}</div>
    </div>
  </div>
</body>
</html>`;

  // Build matching DOCX
  const borderThin = { style: BorderStyle.SINGLE, size: 6, color: '222222' };
  const allBorders = {
    top: borderThin,
    bottom: borderThin,
    left: borderThin,
    right: borderThin,
  };

  const photoParagraph =
    profile.photo?.path && fs.existsSync(profile.photo.path)
      ? new Paragraph({
          alignment: AlignmentType.CENTER,
          children: [
            new ImageRun({
              data: fs.readFileSync(profile.photo.path),
              transformation: { width: 113, height: 151 }, // 30x40mm at 96dpi
              type: profile.photo.mimeType === 'image/png' ? 'png' : 'jpg',
            }),
          ],
        })
      : new Paragraph({
          alignment: AlignmentType.CENTER,
          children: [new TextRun({ text: '写真 (30×40mm)', size: 16, font: 'Noto Sans JP' })],
        });

  const infoTable = new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: [
      new TableRow({
        children: [
          new TableCell({
            width: { size: 75, type: WidthType.PERCENTAGE },
            borders: allBorders,
            children: [
              new Paragraph({
                children: [
                  new TextRun({ text: `ふりがな：${content.furiganaName}`, size: 16, font: 'Noto Sans JP' }),
                ],
              }),
              new Paragraph({
                children: [
                  new TextRun({ text: content.fullName, bold: true, size: 28, font: 'Noto Sans JP' }),
                ],
              }),
              new Paragraph({
                children: [
                  new TextRun({
                    text: `生年月日：${dobLine}　※性別：${genderDisplay}`,
                    size: 18,
                    font: 'Noto Sans JP',
                  }),
                ],
              }),
            ],
          }),
          new TableCell({
            width: { size: 25, type: WidthType.PERCENTAGE },
            borders: allBorders,
            children: [photoParagraph],
          }),
        ],
      }),
      new TableRow({
        children: [
          new TableCell({
            columnSpan: 2,
            borders: allBorders,
            children: [
              new Paragraph({
                children: [
                  new TextRun({
                    text: `現住所：〒${content.postalCode || ''} ${content.address}　｜　電話：${content.phone}　｜　Email：${content.email}`,
                    size: 18,
                    font: 'Noto Sans JP',
                  }),
                ],
              }),
            ],
          }),
        ],
      }),
    ],
  });

  const historyTable = new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: [
      new TableRow({
        children: [
          new TableCell({
            width: { size: 14, type: WidthType.PERCENTAGE },
            borders: allBorders,
            children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: '年', bold: true, size: 18, font: 'Noto Sans JP' })] })],
          }),
          new TableCell({
            width: { size: 10, type: WidthType.PERCENTAGE },
            borders: allBorders,
            children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: '月', bold: true, size: 18, font: 'Noto Sans JP' })] })],
          }),
          new TableCell({
            width: { size: 76, type: WidthType.PERCENTAGE },
            borders: allBorders,
            children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: '学歴・職歴', bold: true, size: 18, font: 'Noto Sans JP' })] })],
          }),
        ],
      }),
      ...historyRows.map(
        (r) =>
          new TableRow({
            children: [
              new TableCell({
                borders: allBorders,
                children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: r.year, size: 18, font: 'Noto Sans JP' })] })],
              }),
              new TableCell({
                borders: allBorders,
                children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: r.month, size: 18, font: 'Noto Sans JP' })] })],
              }),
              new TableCell({
                borders: allBorders,
                children: [
                  new Paragraph({
                    alignment:
                      r.align === 'center'
                        ? AlignmentType.CENTER
                        : r.align === 'right'
                        ? AlignmentType.RIGHT
                        : AlignmentType.LEFT,
                    children: [new TextRun({ text: r.text, bold: r.bold, size: 18, font: 'Noto Sans JP' })],
                  }),
                ],
              }),
            ],
          })
      ),
    ],
  });

  const licenseTable = new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: [
      new TableRow({
        children: [
          new TableCell({ width: { size: 14, type: WidthType.PERCENTAGE }, borders: allBorders, children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: '年', bold: true, size: 18, font: 'Noto Sans JP' })] })] }),
          new TableCell({ width: { size: 10, type: WidthType.PERCENTAGE }, borders: allBorders, children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: '月', bold: true, size: 18, font: 'Noto Sans JP' })] })] }),
          new TableCell({ width: { size: 76, type: WidthType.PERCENTAGE }, borders: allBorders, children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: '免許・資格', bold: true, size: 18, font: 'Noto Sans JP' })] })] }),
        ],
      }),
      ...content.licenseRows.map(
        (r) =>
          new TableRow({
            children: [
              new TableCell({ borders: allBorders, children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: r.year, size: 18, font: 'Noto Sans JP' })] })] }),
              new TableCell({ borders: allBorders, children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: r.month, size: 18, font: 'Noto Sans JP' })] })] }),
              new TableCell({ borders: allBorders, children: [new Paragraph({ children: [new TextRun({ text: r.text, size: 18, font: 'Noto Sans JP' })] })] }),
            ],
          })
      ),
    ],
  });

  const docxDocument = new Document({
    sections: [
      {
        properties: {
          page: {
            size: {
              width: convertMillimetersToTwip(210),
              height: convertMillimetersToTwip(297),
            },
            margin: {
              top: convertMillimetersToTwip(12),
              bottom: convertMillimetersToTwip(12),
              left: convertMillimetersToTwip(14),
              right: convertMillimetersToTwip(14),
            },
          },
        },
        children: [
          new Paragraph({
            alignment: AlignmentType.LEFT,
            children: [
              new TextRun({ text: '履歴書　　　', bold: true, size: 32, font: 'Noto Sans JP' }),
              new TextRun({ text: subFormatted, size: 18, font: 'Noto Sans JP' }),
            ],
          }),
          infoTable,
          new Paragraph({ text: '' }),
          historyTable,
          new Paragraph({ text: '' }),
          licenseTable,
          new Paragraph({ text: '' }),
          new Paragraph({ children: [new TextRun({ text: '志望の動機、特技、アピールポイントなど', bold: true, size: 20, font: 'Noto Sans JP' })] }),
          new Paragraph({ children: [new TextRun({ text: content.motivation, size: 18, font: 'Noto Sans JP' })] }),
          new Paragraph({ text: '' }),
          new Paragraph({ children: [new TextRun({ text: '本人希望記入欄', bold: true, size: 20, font: 'Noto Sans JP' })] }),
          new Paragraph({ children: [new TextRun({ text: content.requests, size: 18, font: 'Noto Sans JP' })] }),
          new Paragraph({
            children: [
              new TextRun({
                text: '※「性別」欄：記載は任意です。未記載とすることも可能です。',
                size: 15,
                font: 'Noto Sans JP',
              }),
            ],
          }),
        ],
      },
    ],
  });

  const plainTextForComparison = [
    '履歴書',
    subFormatted,
    content.furiganaName,
    content.fullName,
    dobLine,
    content.address,
    content.phone,
    content.email,
    ...historyRows.map((r) => `${r.year} ${r.month} ${r.text}`.trim()),
    ...content.licenseRows.map((r) => `${r.year} ${r.month} ${r.text}`.trim()),
    content.motivation,
    content.requests,
  ]
    .filter(Boolean)
    .join('\n');

  return {
    html,
    docxDocument,
    pageSize: 'A4',
    maxPages: 2,
    expectedFilenameBase: buildDocumentFilenameBase(profile, 'japan', 'rirekisho', version),
    plainTextForComparison,
  };
}

export function buildDefaultShokumuFromProfile(profile: CanonicalProfile): ShokumuContent {
  const submissionDateIso =
    profile.options.japanSubmissionDate || new Date().toISOString().slice(0, 10);

  const mapLangJa = (lang: string) => {
    if (/japanese/i.test(lang)) return '日本語';
    if (/indonesian/i.test(lang)) return 'インドネシア語';
    if (/english/i.test(lang)) return '英語';
    if (/korean/i.test(lang)) return '韓国語';
    if (/german/i.test(lang)) return 'ドイツ語';
    return lang;
  };

  const mapLevelJa = (lvl: string) =>
    /^native$/i.test(lvl.trim()) ? '母国語' : lvl;

  const formatYmJa = (raw?: string) => {
    const ym = parseYearMonth(raw);
    if (!ym) return raw || '';
    if (ym.isPresent) return '現在';
    return `${ym.year}年${ym.month}月`;
  };

  return {
    submissionDateIso,
    fullName: profile.identity.fullName,
    summary: `これまで${profile.work.map((w) => w.role).join('・') || '実務'}に従事し、${profile.skills.technical.slice(0, 4).join('・') || '専門業務'}のスキルを培ってまいりました。`,
    workHistory: profile.work.map((w) => ({
      company: w.company,
      industry: w.industry || '業界情報確認中',
      period: `${formatYmJa(w.startDate)} 〜 ${formatYmJa(w.endDate)}`,
      role: w.role,
      employmentType: w.employmentType || '正社員',
      duties: w.responsibilities,
      achievements: w.achievements,
    })),
    skillsAndTools: [...profile.skills.technical, ...profile.skills.tools],
    languages: profile.languages.map(
      (l) => `${mapLangJa(l.language)}：${mapLevelJa(l.level)}${l.scoreOrDetail ? `（${l.scoreOrDetail}）` : ''}`
    ),
    qualifications: profile.certifications.map(
      (c) => `${c.name}${c.dateObtained ? `（${formatYmJa(c.dateObtained)}）` : ''}`
    ),
    selfPr:
      profile.target.motivationNotes ||
      `${profile.target.targetCompany || '貴社'}の${profile.target.targetRole || '業務'}において、正確性と継続的な改善力を活かして貢献いたします。`,
  };
}

export function renderJapanShokumu(
  profile: CanonicalProfile,
  content: ShokumuContent,
  version: number
): RenderedPackArtifacts {
  const submissionDateIso =
    content.submissionDateIso ||
    profile.options.japanSubmissionDate ||
    new Date().toISOString().slice(0, 10);
  const subFormatted = `${formatFullDateForCountry(submissionDateIso, 'japan')}現在`;
  const fontCss = getOfflineFontCss('japan');

  const html = `<!DOCTYPE html>
<html lang="ja">
<head>
<meta charset="UTF-8" />
<style>
${fontCss}
@page {
  size: A4 portrait;
  margin: 15mm 16mm;
}
* { box-sizing: border-box; margin: 0; padding: 0; }
body {
  font-family: 'Noto Sans JP', 'Noto Sans', sans-serif;
  font-size: 9.8pt;
  line-height: 1.55;
  color: #1a1a1a;
}
.title {
  text-align: center;
  font-size: 16pt;
  font-weight: 700;
  letter-spacing: 0.25em;
  margin-bottom: 3mm;
}
.meta {
  text-align: right;
  font-size: 9.5pt;
  margin-bottom: 5mm;
}
h2 {
  font-size: 11pt;
  font-weight: 700;
  border-bottom: 1.5px solid #222;
  padding-bottom: 1mm;
  margin-top: 5mm;
  margin-bottom: 2.5mm;
}
.job-block {
  border: 1px solid #bbb;
  padding: 3mm 3.5mm;
  margin-bottom: 3.5mm;
  page-break-inside: avoid;
}
.job-header {
  display: flex;
  justify-content: space-between;
  font-weight: 700;
  background: #f5f5f5;
  padding: 1.5mm 2.5mm;
  margin: -3mm -3.5mm 2.5mm -3.5mm;
  border-bottom: 1px solid #bbb;
}
.job-sub {
  font-size: 9pt;
  color: #444;
  margin-bottom: 2mm;
}
ul {
  padding-left: 5mm;
  margin-top: 1mm;
  margin-bottom: 2mm;
}
li { margin-bottom: 0.8mm; }
.closing {
  text-align: right;
  margin-top: 6mm;
  font-weight: 700;
}
</style>
</head>
<body>
  <div class="title">職務経歴書</div>
  <div class="meta">
    <div>${escapeHtml(subFormatted)}</div>
    <div>氏名：${escapeHtml(content.fullName)}</div>
  </div>

  <h2>■ 職務要約</h2>
  <p>${escapeHtml(content.summary)}</p>

  <h2>■ 職務経歴</h2>
  ${content.workHistory
    .map(
      (job) => `
    <div class="job-block">
      <div class="job-header">
        <span>${escapeHtml(job.company)}</span>
        <span>${escapeHtml(job.period)}</span>
      </div>
      <div class="job-sub">事業内容：${escapeHtml(job.industry)} ／ 職種：${escapeHtml(job.role)}${job.employmentType ? ` ／ 雇用形態：${escapeHtml(job.employmentType)}` : ''}</div>
      ${
        job.duties.length > 0
          ? `<div><strong>【主な担当業務】</strong></div><ul>${job.duties.map((d) => `<li>${escapeHtml(d)}</li>`).join('')}</ul>`
          : ''
      }
      ${
        job.achievements.length > 0
          ? `<div><strong>【実績・工夫】</strong></div><ul>${job.achievements.map((a) => `<li>${escapeHtml(a)}</li>`).join('')}</ul>`
          : ''
      }
    </div>`
    )
    .join('')}

  <h2>■ 活かせる経験・知識・技術</h2>
  <ul>
    ${content.skillsAndTools.map((s) => `<li>${escapeHtml(s)}</li>`).join('')}
    ${content.languages.map((l) => `<li>${escapeHtml(l)}</li>`).join('')}
  </ul>

  ${
    content.qualifications.length > 0
      ? `<h2>■ 保有資格・免許</h2><ul>${content.qualifications.map((q) => `<li>${escapeHtml(q)}</li>`).join('')}</ul>`
      : ''
  }

  <h2>■ 自己PR</h2>
  <p style="white-space: pre-wrap;">${escapeHtml(content.selfPr)}</p>

  <div class="closing">以上</div>
</body>
</html>`;

  const docxChildren: Paragraph[] = [
    new Paragraph({
      alignment: AlignmentType.CENTER,
      children: [new TextRun({ text: '職務経歴書', bold: true, size: 32, font: 'Noto Sans JP' })],
    }),
    new Paragraph({
      alignment: AlignmentType.RIGHT,
      children: [new TextRun({ text: `${subFormatted}\n氏名：${content.fullName}`, size: 20, font: 'Noto Sans JP' })],
    }),
    new Paragraph({
      children: [new TextRun({ text: '■ 職務要約', bold: true, size: 22, font: 'Noto Sans JP' })],
    }),
    new Paragraph({
      children: [new TextRun({ text: content.summary, size: 20, font: 'Noto Sans JP' })],
    }),
    new Paragraph({
      children: [new TextRun({ text: '■ 職務経歴', bold: true, size: 22, font: 'Noto Sans JP' })],
    }),
  ];

  for (const job of content.workHistory) {
    docxChildren.push(
      new Paragraph({
        children: [
          new TextRun({ text: `${job.company}（${job.period}）`, bold: true, size: 21, font: 'Noto Sans JP' }),
        ],
      }),
      new Paragraph({
        children: [
          new TextRun({
            text: `事業内容：${job.industry} ／ 職種：${job.role}`,
            size: 19,
            font: 'Noto Sans JP',
          }),
        ],
      }),
      ...job.duties.map(
        (d) =>
          new Paragraph({
            bullet: { level: 0 },
            children: [new TextRun({ text: d, size: 19, font: 'Noto Sans JP' })],
          })
      ),
      ...job.achievements.map(
        (a) =>
          new Paragraph({
            bullet: { level: 0 },
            children: [new TextRun({ text: `【実績】${a}`, size: 19, font: 'Noto Sans JP' })],
          })
      )
    );
  }

  docxChildren.push(
    new Paragraph({
      children: [new TextRun({ text: '■ 活かせる経験・知識・技術', bold: true, size: 22, font: 'Noto Sans JP' })],
    }),
    ...[...content.skillsAndTools, ...content.languages].map(
      (s) =>
        new Paragraph({
          bullet: { level: 0 },
          children: [new TextRun({ text: s, size: 19, font: 'Noto Sans JP' })],
        })
    ),
    new Paragraph({
      children: [new TextRun({ text: '■ 自己PR', bold: true, size: 22, font: 'Noto Sans JP' })],
    }),
    new Paragraph({
      children: [new TextRun({ text: content.selfPr, size: 20, font: 'Noto Sans JP' })],
    }),
    new Paragraph({
      alignment: AlignmentType.RIGHT,
      children: [new TextRun({ text: '以上', bold: true, size: 20, font: 'Noto Sans JP' })],
    })
  );

  const docxDocument = new Document({
    sections: [
      {
        properties: {
          page: {
            size: {
              width: convertMillimetersToTwip(210),
              height: convertMillimetersToTwip(297),
            },
            margin: {
              top: convertMillimetersToTwip(15),
              bottom: convertMillimetersToTwip(15),
              left: convertMillimetersToTwip(16),
              right: convertMillimetersToTwip(16),
            },
          },
        },
        children: docxChildren,
      },
    ],
  });

  const plainTextForComparison = [
    '職務経歴書',
    subFormatted,
    content.fullName,
    content.summary,
    ...content.workHistory.flatMap((j) => [
      j.company,
      j.period,
      j.role,
      ...j.duties,
      ...j.achievements,
    ]),
    ...content.skillsAndTools,
    ...content.languages,
    ...content.qualifications,
    content.selfPr,
  ].join('\n');

  return {
    html,
    docxDocument,
    pageSize: 'A4',
    maxPages: 3,
    expectedFilenameBase: buildDocumentFilenameBase(profile, 'japan', 'shokumu_keirekisho', version),
    plainTextForComparison,
  };
}
