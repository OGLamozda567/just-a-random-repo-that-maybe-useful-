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
import { formatDateForCountry, formatFullDateForCountry, parseYearMonth } from '../dates.js';
import { escapeHtml, getOfflineFontCss, imageFileToDataUri } from '../fonts.js';
import type { CanonicalProfile } from '../schema.js';
import { buildDocumentFilenameBase, type RenderedPackArtifacts } from './types.js';

export interface IryeokseoContent {
  hangulName: string;
  originalName: string;
  nationality: string;
  phone: string;
  email: string;
  address: string;
  dateOfBirth?: string;
  militaryService?: string; // only if explicitly supplied
  education: Array<{
    period: string;
    institution: string;
    majorAndDegree: string;
    status: string;
  }>;
  work: Array<{
    period: string;
    company: string;
    role: string;
    outcomes: string[];
  }>;
  certifications: Array<{
    date: string;
    name: string;
    issuerAndScore: string;
  }>;
  languagesAndSkills: Array<{
    category: string;
    detail: string;
  }>;
  awardsAndActivities: Array<{
    date: string;
    title: string;
    detail: string;
  }>;
}

export interface JagisogaeseoContent {
  applicantLabel: string; // omitted/anonymized in blind mode body
  targetRoleAndCompany: string;
  sections: Array<{
    prompt: string;
    maxChars: number;
    body: string;
  }>;
}

function sortNewestFirst<T extends { startDate?: string; endDate?: string }>(items: T[]): T[] {
  return [...items].sort((a, b) => {
    const ae = parseYearMonth(a.endDate) || parseYearMonth(a.startDate);
    const be = parseYearMonth(b.endDate) || parseYearMonth(b.startDate);
    if (!ae || !be) return 0;
    return be.year * 12 + be.month - (ae.year * 12 + ae.month);
  });
}

export function buildDefaultIryeokseoFromProfile(profile: CanonicalProfile): IryeokseoContent {
  const blind = Boolean(profile.options.koreaBlindMode);
  const eduSorted = sortNewestFirst(profile.education);
  const workSorted = sortNewestFirst(profile.work);

  return {
    hangulName: profile.identity.hangulName || profile.identity.fullName,
    originalName: profile.identity.fullName,
    nationality: profile.identity.nationality || '인도네시아',
    phone: profile.contact.phone || '',
    email: profile.contact.email || '',
    address: blind ? (profile.contact.city || '비공개 (블라인드)') : (profile.contact.address || profile.contact.city || ''),
    dateOfBirth:
      !blind && profile.options.koreaIncludeDob !== false && profile.identity.dateOfBirth
        ? formatFullDateForCountry(profile.identity.dateOfBirth, 'korea')
        : undefined,
    militaryService: profile.options.koreaMilitaryService || undefined,
    education: eduSorted.map((e) => ({
      period: `${formatDateForCountry(e.startDate, 'korea')} ~ ${formatDateForCountry(e.endDate, 'korea')}`,
      institution: blind ? 'OO대학교 / OO학교 (블라인드)' : e.institution,
      majorAndDegree: [e.degree, e.major].filter(Boolean).join(' / ') || '-',
      status: e.status === 'enrolled' ? '재학' : e.status === 'expected' ? '졸업예정' : '졸업',
    })),
    work: workSorted.map((w) => ({
      period: `${formatDateForCountry(w.startDate, 'korea')} ~ ${formatDateForCountry(w.endDate, 'korea')}`,
      company: w.company,
      role: w.role,
      outcomes: [...w.responsibilities, ...w.achievements].slice(0, 4),
    })),
    certifications: [
      ...profile.languages
        .filter((l) => /topik|korean|jlpt|ielts|toeic|opic/i.test(`${l.language} ${l.level}`))
        .map((l) => ({
          date: formatDateForCountry(l.dateObtained, 'korea') || '-',
          name: `${l.language} (${l.level})`,
          issuerAndScore: l.scoreOrDetail || '-',
        })),
      ...profile.certifications.map((c) => ({
        date: formatDateForCountry(c.dateObtained, 'korea') || '-',
        name: c.name,
        issuerAndScore: [c.issuer, c.scoreOrGrade].filter(Boolean).join(' / ') || '-',
      })),
    ],
    languagesAndSkills: [
      ...profile.languages
        .filter((l) => !/topik|jlpt|ielts|toeic|opic/i.test(`${l.language} ${l.level}`))
        .map((l) => ({
          category: `어학 (${l.language})`,
          detail: `${l.level}${l.scoreOrDetail ? ` (${l.scoreOrDetail})` : ''}`,
        })),
      ...(profile.skills.technical.length > 0
        ? [{ category: '직무·기술', detail: profile.skills.technical.join(', ') }]
        : []),
      ...(profile.skills.tools.length > 0
        ? [{ category: '도구·소프트웨어', detail: profile.skills.tools.join(', ') }]
        : []),
    ],
    awardsAndActivities: profile.awards.map((a) => ({
      date: formatDateForCountry(a.date, 'korea') || '-',
      title: a.title,
      detail: [a.issuer, a.description].filter(Boolean).join(' — ') || '-',
    })),
  };
}

export function renderKoreaIryeokseo(
  profile: CanonicalProfile,
  content: IryeokseoContent,
  version: number
): RenderedPackArtifacts {
  const blind = Boolean(profile.options.koreaBlindMode);
  const showPhoto = !blind && profile.options.koreaIncludePhoto !== false;
  const showDob = !blind && profile.options.koreaIncludeDob !== false && Boolean(content.dateOfBirth);
  const photoDataUri = showPhoto ? imageFileToDataUri(profile.photo?.path) : null;
  const fontCss = getOfflineFontCss('korea');

  const html = `<!DOCTYPE html>
<html lang="ko">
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
  font-family: 'Noto Sans KR', 'Noto Sans', sans-serif;
  font-size: 9pt;
  line-height: 1.42;
  color: #111827;
}
.header {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  border-bottom: 2px solid #1e293b;
  padding-bottom: 2.5mm;
  margin-bottom: 3.5mm;
}
.title {
  font-size: 17pt;
  font-weight: 700;
  letter-spacing: 0.25em;
}
.mode-tag {
  font-size: 8pt;
  color: #475569;
}
.top-wrap {
  display: flex;
  gap: 3.5mm;
  margin-bottom: 3.5mm;
}
.photo-box {
  width: 30mm;
  height: 40mm;
  border: 1px solid #94a3b8;
  display: flex;
  align-items: center;
  justify-content: center;
  text-align: center;
  font-size: 7.5pt;
  color: #64748b;
  flex-shrink: 0;
  overflow: hidden;
}
.photo-box img {
  width: 30mm;
  height: 40mm;
  object-fit: cover;
  display: block;
}
.section-title {
  font-size: 10pt;
  font-weight: 700;
  color: #0f172a;
  margin-top: 3.5mm;
  margin-bottom: 1.5mm;
  border-left: 3px solid #1e293b;
  padding-left: 2mm;
}
table {
  width: 100%;
  border-collapse: collapse;
  table-layout: fixed;
}
th, td {
  border: 1px solid #cbd5e1;
  padding: 1.4mm 2.2mm;
  vertical-align: top;
  word-wrap: break-word;
}
th {
  background: #f1f5f9;
  font-weight: 700;
  text-align: center;
  font-size: 8.5pt;
}
td.label {
  background: #f8fafc;
  font-weight: 700;
  width: 22mm;
  font-size: 8.5pt;
}
ul.bullets {
  padding-left: 4mm;
  margin: 0;
}
li { margin-bottom: 0.5mm; }
</style>
</head>
<body>
  <div class="header">
    <div class="title">이 력 서</div>
    <div class="mode-tag">${blind ? '블라인드 채용 양식' : '표준 직무 중심 양식'}</div>
  </div>

  <div class="top-wrap">
    ${
      showPhoto
        ? `<div class="photo-box">${
            photoDataUri
              ? `<img src="${photoDataUri}" alt="증명사진" />`
              : '사진 (3×4cm)'
          }</div>`
        : ''
    }
    <div style="flex:1;">
      <table>
        <tr>
          <td class="label">성명 (한글)</td>
          <td style="width:36mm;"><strong>${escapeHtml(content.hangulName)}</strong></td>
          <td class="label">성명 (영문)</td>
          <td>${escapeHtml(content.originalName)}</td>
        </tr>
        <tr>
          <td class="label">국적</td>
          <td>${escapeHtml(content.nationality)}</td>
          <td class="label">${showDob ? '생년월일' : '지원분야'}</td>
          <td>${escapeHtml(showDob ? content.dateOfBirth : (profile.target.targetRole || '-'))}</td>
        </tr>
        <tr>
          <td class="label">연락처</td>
          <td>${escapeHtml(content.phone)}</td>
          <td class="label">이메일</td>
          <td style="font-size:7.7pt;word-break:break-all;">${escapeHtml(content.email)}</td>
        </tr>
        <tr>
          <td class="label">주소</td>
          <td colspan="3">${escapeHtml(content.address)}</td>
        </tr>
        ${
          content.militaryService
            ? `<tr><td class="label">병역사항</td><td colspan="3">${escapeHtml(content.militaryService)}</td></tr>`
            : ''
        }
      </table>
    </div>
  </div>

  <div class="section-title">학력사항</div>
  <table>
    <thead>
      <tr>
        <th style="width: 34mm;">재학기간</th>
        <th style="width: 52mm;">학교명</th>
        <th>전공 / 학위</th>
        <th style="width: 22mm;">졸업여부</th>
      </tr>
    </thead>
    <tbody>
      ${
        content.education.length > 0
          ? content.education
              .map(
                (e) => `
        <tr>
          <td style="text-align:center;">${escapeHtml(e.period)}</td>
          <td>${escapeHtml(e.institution)}</td>
          <td>${escapeHtml(e.majorAndDegree)}</td>
          <td style="text-align:center;">${escapeHtml(e.status)}</td>
        </tr>`
              )
              .join('')
          : '<tr><td colspan="4" style="text-align:center;">기재 사항 없음</td></tr>'
      }
    </tbody>
  </table>

  <div class="section-title">경력사항</div>
  <table>
    <thead>
      <tr>
        <th style="width: 34mm;">근무기간</th>
        <th style="width: 42mm;">회사 / 기관명</th>
        <th style="width: 32mm;">직무 / 직책</th>
        <th>주요 업무 및 성과</th>
      </tr>
    </thead>
    <tbody>
      ${
        content.work.length > 0
          ? content.work
              .map(
                (w) => `
        <tr>
          <td style="text-align:center;">${escapeHtml(w.period)}</td>
          <td>${escapeHtml(w.company)}</td>
          <td>${escapeHtml(w.role)}</td>
          <td><ul class="bullets">${w.outcomes.map((o) => `<li>${escapeHtml(o)}</li>`).join('')}</ul></td>
        </tr>`
              )
              .join('')
          : '<tr><td colspan="4" style="text-align:center;">신입 / 해당 사항 없음</td></tr>'
      }
    </tbody>
  </table>

  <div class="section-title">자격증 및 어학·기술</div>
  <table>
    <thead>
      <tr>
        <th style="width: 28mm;">취득일 / 구분</th>
        <th style="width: 56mm;">자격증 / 어학 / 기술명</th>
        <th>등급 · 점수 · 세부내용</th>
      </tr>
    </thead>
    <tbody>
      ${content.certifications
        .map(
          (c) => `
        <tr>
          <td style="text-align:center;">${escapeHtml(c.date)}</td>
          <td>${escapeHtml(c.name)}</td>
          <td>${escapeHtml(c.issuerAndScore)}</td>
        </tr>`
        )
        .join('')}
      ${content.languagesAndSkills
        .map(
          (ls) => `
        <tr>
          <td style="text-align:center;">${escapeHtml(ls.category)}</td>
          <td colspan="2">${escapeHtml(ls.detail)}</td>
        </tr>`
        )
        .join('')}
    </tbody>
  </table>

  ${
    content.awardsAndActivities.length > 0
      ? `
  <div class="section-title">수상 및 대외활동</div>
  <table>
    <thead>
      <tr>
        <th style="width: 28mm;">일자</th>
        <th style="width: 56mm;">활동 / 수상명</th>
        <th>세부내용</th>
      </tr>
    </thead>
    <tbody>
      ${content.awardsAndActivities
        .map(
          (a) => `
        <tr>
          <td style="text-align:center;">${escapeHtml(a.date)}</td>
          <td>${escapeHtml(a.title)}</td>
          <td>${escapeHtml(a.detail)}</td>
        </tr>`
        )
        .join('')}
    </tbody>
  </table>`
      : ''
  }
</body>
</html>`;

  const borderThin = { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' };
  const allBorders = { top: borderThin, bottom: borderThin, left: borderThin, right: borderThin };

  const infoRows: TableRow[] = [
    new TableRow({
      children: [
        new TableCell({ borders: allBorders, children: [new Paragraph({ children: [new TextRun({ text: '성명 (한글 / 영문)', bold: true, size: 18, font: 'Noto Sans KR' })] })] }),
        new TableCell({ borders: allBorders, children: [new Paragraph({ children: [new TextRun({ text: `${content.hangulName} (${content.originalName})`, bold: true, size: 18, font: 'Noto Sans KR' })] })] }),
      ],
    }),
    new TableRow({
      children: [
        new TableCell({ borders: allBorders, children: [new Paragraph({ children: [new TextRun({ text: '국적 / 연락처', bold: true, size: 18, font: 'Noto Sans KR' })] })] }),
        new TableCell({ borders: allBorders, children: [new Paragraph({ children: [new TextRun({ text: `${content.nationality} | ${content.phone} | ${content.email}`, size: 18, font: 'Noto Sans KR' })] })] }),
      ],
    }),
    new TableRow({
      children: [
        new TableCell({ borders: allBorders, children: [new Paragraph({ children: [new TextRun({ text: '주소', bold: true, size: 18, font: 'Noto Sans KR' })] })] }),
        new TableCell({ borders: allBorders, children: [new Paragraph({ children: [new TextRun({ text: content.address, size: 18, font: 'Noto Sans KR' })] })] }),
      ],
    }),
  ];

  if (showDob && content.dateOfBirth) {
    infoRows.push(
      new TableRow({
        children: [
          new TableCell({ borders: allBorders, children: [new Paragraph({ children: [new TextRun({ text: '생년월일', bold: true, size: 18, font: 'Noto Sans KR' })] })] }),
          new TableCell({ borders: allBorders, children: [new Paragraph({ children: [new TextRun({ text: content.dateOfBirth, size: 18, font: 'Noto Sans KR' })] })] }),
        ],
      })
    );
  }

  const docxChildren: Array<Paragraph | Table> = [
    new Paragraph({
      alignment: AlignmentType.CENTER,
      children: [new TextRun({ text: '이 력 서', bold: true, size: 32, font: 'Noto Sans KR' })],
    }),
  ];

  if (showPhoto && profile.photo?.path && fs.existsSync(profile.photo.path)) {
    docxChildren.push(
      new Paragraph({
        alignment: AlignmentType.RIGHT,
        children: [
          new ImageRun({
            data: fs.readFileSync(profile.photo.path),
            transformation: { width: 113, height: 151 },
            type: profile.photo.mimeType === 'image/png' ? 'png' : 'jpg',
          }),
        ],
      })
    );
  }

  docxChildren.push(
    new Table({ width: { size: 100, type: WidthType.PERCENTAGE }, rows: infoRows }),
    new Paragraph({ text: '' }),
    new Paragraph({ children: [new TextRun({ text: '학력사항', bold: true, size: 22, font: 'Noto Sans KR' })] }),
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows: content.education.map(
        (e) =>
          new TableRow({
            children: [
              new TableCell({ borders: allBorders, children: [new Paragraph({ children: [new TextRun({ text: e.period, size: 18, font: 'Noto Sans KR' })] })] }),
              new TableCell({ borders: allBorders, children: [new Paragraph({ children: [new TextRun({ text: e.institution, size: 18, font: 'Noto Sans KR' })] })] }),
              new TableCell({ borders: allBorders, children: [new Paragraph({ children: [new TextRun({ text: `${e.majorAndDegree} (${e.status})`, size: 18, font: 'Noto Sans KR' })] })] }),
            ],
          })
      ),
    }),
    new Paragraph({ text: '' }),
    new Paragraph({ children: [new TextRun({ text: '경력사항', bold: true, size: 22, font: 'Noto Sans KR' })] }),
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows: content.work.map(
        (w) =>
          new TableRow({
            children: [
              new TableCell({ borders: allBorders, children: [new Paragraph({ children: [new TextRun({ text: w.period, size: 18, font: 'Noto Sans KR' })] })] }),
              new TableCell({ borders: allBorders, children: [new Paragraph({ children: [new TextRun({ text: `${w.company} / ${w.role}`, bold: true, size: 18, font: 'Noto Sans KR' })] })] }),
              new TableCell({ borders: allBorders, children: [new Paragraph({ children: [new TextRun({ text: w.outcomes.join('; '), size: 18, font: 'Noto Sans KR' })] })] }),
            ],
          })
      ),
    }),
    new Paragraph({ text: '' }),
    new Paragraph({ children: [new TextRun({ text: '자격증 및 어학·기술', bold: true, size: 22, font: 'Noto Sans KR' })] }),
    ...content.certifications.map(
      (c) =>
        new Paragraph({
          bullet: { level: 0 },
          children: [new TextRun({ text: `[${c.date}] ${c.name} — ${c.issuerAndScore}`, size: 18, font: 'Noto Sans KR' })],
        })
    ),
    ...content.languagesAndSkills.map(
      (ls) =>
        new Paragraph({
          bullet: { level: 0 },
          children: [new TextRun({ text: `${ls.category}: ${ls.detail}`, size: 18, font: 'Noto Sans KR' })],
        })
    )
  );

  const docxDocument = new Document({
    sections: [
      {
        properties: {
          page: {
            size: { width: convertMillimetersToTwip(210), height: convertMillimetersToTwip(297) },
            margin: {
              top: convertMillimetersToTwip(12),
              bottom: convertMillimetersToTwip(12),
              left: convertMillimetersToTwip(14),
              right: convertMillimetersToTwip(14),
            },
          },
        },
        children: docxChildren,
      },
    ],
  });

  const plainTextForComparison = [
    '이력서',
    content.hangulName,
    content.originalName,
    content.nationality,
    content.phone,
    content.email,
    content.address,
    ...content.education.map((e) => `${e.period} ${e.institution} ${e.majorAndDegree} ${e.status}`),
    ...content.work.map((w) => `${w.period} ${w.company} ${w.role} ${w.outcomes.join(' ')}`),
    ...content.certifications.map((c) => `${c.date} ${c.name} ${c.issuerAndScore}`),
    ...content.languagesAndSkills.map((ls) => `${ls.category} ${ls.detail}`),
  ].join('\n');

  return {
    html,
    docxDocument,
    pageSize: 'A4',
    maxPages: 2,
    expectedFilenameBase: buildDocumentFilenameBase(profile, 'korea', 'iryeokseo', version),
    plainTextForComparison,
  };
}

export function buildDefaultJagisogaeseoFromProfile(profile: CanonicalProfile): JagisogaeseoContent {
  const blind = Boolean(profile.options.koreaBlindMode);
  const prompts =
    profile.options.koreaJagisogaeseoPrompts && profile.options.koreaJagisogaeseoPrompts.length > 0
      ? profile.options.koreaJagisogaeseoPrompts
      : [
          { prompt: '1. 지원동기 및 직무 적합성', maxChars: 700 },
          { prompt: '2. 직무 관련 경험 및 성과', maxChars: 800 },
          { prompt: '3. 입사 후 포부', maxChars: 500 },
        ];

  return {
    applicantLabel: blind ? '지원자 (블라인드)' : `${profile.identity.hangulName || profile.identity.fullName}`,
    targetRoleAndCompany: `${profile.target.targetCompany || '지원 기업'} / ${profile.target.targetRole || '지원 직무'}`,
    sections: prompts.map((p, i) => ({
      prompt: p.prompt,
      maxChars: p.maxChars,
      body:
        i === 0
          ? profile.target.motivationNotes ||
            `${profile.target.targetCompany || '귀사'}의 ${profile.target.targetRole || '직무'}에 지원하며, 보유한 실무 역량과 성실함을 바탕으로 팀에 기여하고자 합니다.`
          : i === 1
          ? profile.work.map((w) => `${w.company}에서 ${w.role}로 근무하며 ${w.achievements[0] || w.responsibilities[0] || '업무를 수행'}하였습니다.`).join(' ') ||
            '학업 및 프로젝트 과정을 통해 문제 해결 능력과 협업 역량을 길렀습니다.'
          : '입사 후에는 빠른 직무 적응과 지속적인 한국어·직무 역량 향상을 통해 안정적인 성과를 창출하겠습니다.',
    })),
  };
}

export function renderKoreaJagisogaeseo(
  profile: CanonicalProfile,
  content: JagisogaeseoContent,
  version: number
): RenderedPackArtifacts {
  const fontCss = getOfflineFontCss('korea');
  const characterCounts = content.sections.map((s) => ({
    section: s.prompt,
    count: s.body.length,
    limit: s.maxChars,
  }));

  const html = `<!DOCTYPE html>
<html lang="ko">
<head>
<meta charset="UTF-8" />
<style>
${fontCss}
@page { size: A4 portrait; margin: 15mm 16mm; }
* { box-sizing: border-box; margin: 0; padding: 0; }
body { font-family: 'Noto Sans KR', 'Noto Sans', sans-serif; font-size: 10pt; line-height: 1.6; color: #111827; }
.title { text-align: center; font-size: 16pt; font-weight: 700; letter-spacing: 0.2em; margin-bottom: 3mm; }
.meta { text-align: right; font-size: 9pt; color: #475569; margin-bottom: 5mm; border-bottom: 1.5px solid #1e293b; padding-bottom: 2mm; }
.sec { margin-bottom: 5mm; page-break-inside: avoid; }
.sec-head { display: flex; justify-content: space-between; font-weight: 700; background: #f1f5f9; border: 1px solid #cbd5e1; padding: 2mm 3mm; font-size: 9.5pt; }
.sec-body { border: 1px solid #cbd5e1; border-top: none; padding: 3mm; white-space: pre-wrap; }
</style>
</head>
<body>
  <div class="title">자 기 소 개 서</div>
  <div class="meta">${escapeHtml(content.targetRoleAndCompany)} ｜ ${escapeHtml(content.applicantLabel)}</div>
  ${content.sections
    .map(
      (s) => `
  <div class="sec">
    <div class="sec-head">
      <span>${escapeHtml(s.prompt)}</span>
      <span>(${s.body.length} / ${s.maxChars}자)</span>
    </div>
    <div class="sec-body">${escapeHtml(s.body)}</div>
  </div>`
    )
    .join('')}
</body>
</html>`;

  const docxDocument = new Document({
    sections: [
      {
        properties: {
          page: {
            size: { width: convertMillimetersToTwip(210), height: convertMillimetersToTwip(297) },
            margin: {
              top: convertMillimetersToTwip(15),
              bottom: convertMillimetersToTwip(15),
              left: convertMillimetersToTwip(16),
              right: convertMillimetersToTwip(16),
            },
          },
        },
        children: [
          new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: '자 기 소 개 서', bold: true, size: 32, font: 'Noto Sans KR' })] }),
          new Paragraph({ alignment: AlignmentType.RIGHT, children: [new TextRun({ text: `${content.targetRoleAndCompany} | ${content.applicantLabel}`, size: 18, font: 'Noto Sans KR' })] }),
          ...content.sections.flatMap((s) => [
            new Paragraph({ text: '' }),
            new Paragraph({ children: [new TextRun({ text: `${s.prompt} (${s.body.length} / ${s.maxChars}자)`, bold: true, size: 21, font: 'Noto Sans KR' })] }),
            new Paragraph({ children: [new TextRun({ text: s.body, size: 20, font: 'Noto Sans KR' })] }),
          ]),
        ],
      },
    ],
  });

  return {
    html,
    docxDocument,
    pageSize: 'A4',
    maxPages: 2,
    expectedFilenameBase: buildDocumentFilenameBase(profile, 'korea', 'jagisogaeseo', version),
    plainTextForComparison: [content.targetRoleAndCompany, ...content.sections.map((s) => `${s.prompt}\n${s.body}`)].join('\n'),
    characterCounts,
  };
}
