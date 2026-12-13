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

export interface LebenslaufContent {
  fullName: string;
  headline?: string;
  address: string;
  phone: string;
  email: string;
  linkedin?: string;
  dateOfBirth?: string;
  placeOfBirth?: string;
  nationality?: string;
  experience: Array<{
    period: string;
    role: string;
    companyAndLocation: string;
    bullets: string[];
  }>;
  education: Array<{
    period: string;
    degreeAndMajor: string;
    institutionAndLocation: string;
    details?: string;
  }>;
  furtherTraining: Array<{
    period: string;
    title: string;
    provider: string;
  }>;
  languages: Array<{
    language: string;
    cefrLevel: string;
  }>;
  itSkills: string[];
  drivingLicense?: string;
  interests?: string[];
  closingPlaceAndDate?: string;
}

export interface AnschreibenContent {
  senderName: string;
  senderAddressLine: string;
  senderPhone: string;
  senderEmail: string;
  recipientBlock: string;
  placeAndDate: string;
  subjectLine: string;
  salutation: string;
  paragraphs: string[];
  closingFormula: string;
}

function sortNewestFirst<T extends { startDate?: string; endDate?: string }>(items: T[]): T[] {
  return [...items].sort((a, b) => {
    const ae = parseYearMonth(a.endDate) || parseYearMonth(a.startDate);
    const be = parseYearMonth(b.endDate) || parseYearMonth(b.startDate);
    if (!ae || !be) return 0;
    return be.year * 12 + be.month - (ae.year * 12 + ae.month);
  });
}

export function buildDefaultLebenslaufFromProfile(profile: CanonicalProfile): LebenslaufContent {
  const workSorted = sortNewestFirst(profile.work);
  const eduSorted = sortNewestFirst(profile.education);
  const trainSorted = sortNewestFirst(profile.furtherTraining || []);

  const includeDob = Boolean(profile.options.germanyIncludeDob);
  const includePlace = Boolean(profile.options.germanyIncludePlaceOfBirth);
  const includeNat = Boolean(profile.options.germanyIncludeNationality);

  const todayIso = new Date().toISOString().slice(0, 10);

  return {
    fullName: profile.identity.fullName,
    headline: profile.target.targetRole,
    address: [profile.contact.address, profile.contact.postalCode, profile.contact.city].filter(Boolean).join(', '),
    phone: profile.contact.phone || '',
    email: profile.contact.email || '',
    linkedin: profile.contact.linkedin,
    dateOfBirth:
      includeDob && profile.identity.dateOfBirth
        ? formatFullDateForCountry(profile.identity.dateOfBirth, 'germany')
        : undefined,
    placeOfBirth: includePlace ? profile.identity.placeOfBirth : undefined,
    nationality: includeNat ? profile.identity.nationality : undefined,
    experience: workSorted.map((w) => ({
      period: `${formatDateForCountry(w.startDate, 'germany')} – ${formatDateForCountry(w.endDate, 'germany')}`,
      role: w.role,
      companyAndLocation: [w.company, w.location].filter(Boolean).join(', '),
      bullets: [...w.responsibilities, ...w.achievements].slice(0, 5),
    })),
    education: eduSorted.map((e) => ({
      period: `${formatDateForCountry(e.startDate, 'germany')} – ${formatDateForCountry(e.endDate, 'germany')}`,
      degreeAndMajor: [e.degree, e.major].filter(Boolean).join(' – ') || 'Schulabschluss / Studium',
      institutionAndLocation: [e.institution, e.location].filter(Boolean).join(', '),
      details: e.gpa ? `Note / GPA: ${e.gpa}` : undefined,
    })),
    furtherTraining: trainSorted.map((t) => ({
      period: `${formatDateForCountry(t.startDate, 'germany')} – ${formatDateForCountry(t.endDate, 'germany')}`,
      title: [t.degree, t.major].filter(Boolean).join(' ') || t.institution,
      provider: t.institution,
    })),
    languages: profile.languages.map((l) => ({
      language: l.language,
      cefrLevel: l.level,
    })),
    itSkills: [...profile.skills.technical, ...profile.skills.tools],
    drivingLicense: profile.options.germanyDrivingLicense,
    interests: profile.interests && profile.interests.length > 0 ? profile.interests : undefined,
    closingPlaceAndDate:
      profile.options.germanyIncludeSignature !== false
        ? `${profile.options.germanySignaturePlace || profile.contact.city || 'Jakarta'}, ${formatFullDateForCountry(profile.options.germanySignatureDate || todayIso, 'germany')}`
        : undefined,
  };
}

export function renderGermanyLebenslauf(
  profile: CanonicalProfile,
  content: LebenslaufContent,
  version: number
): RenderedPackArtifacts {
  const showPhoto = Boolean(profile.options.germanyIncludePhoto);
  const photoDataUri = showPhoto ? imageFileToDataUri(profile.photo?.path) : null;
  const sigDataUri = profile.options.germanySignatureImagePath
    ? imageFileToDataUri(profile.options.germanySignatureImagePath)
    : null;
  const fontCss = getOfflineFontCss('latin');

  const personalRows: Array<[string, string]> = [
    ['Anschrift', content.address],
    ['Telefon', content.phone],
    ['E-Mail', content.email],
  ];
  if (content.linkedin) personalRows.push(['LinkedIn', content.linkedin]);
  if (content.dateOfBirth || content.placeOfBirth) {
    const dobText = [
      content.dateOfBirth,
      content.placeOfBirth ? `in ${content.placeOfBirth}` : '',
    ]
      .filter(Boolean)
      .join(' ');
    personalRows.push(['Geburtsdatum / -ort', dobText]);
  }
  if (content.nationality) personalRows.push(['Staatsangehörigkeit', content.nationality]);

  const html = `<!DOCTYPE html>
<html lang="de">
<head>
<meta charset="UTF-8" />
<style>
${fontCss}
@page { size: A4 portrait; margin: 15mm 18mm; }
* { box-sizing: border-box; margin: 0; padding: 0; }
body {
  font-family: 'Noto Sans', sans-serif;
  font-size: 9.8pt;
  line-height: 1.45;
  color: #1e293b;
}
.header {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  border-bottom: 2px solid #0f172a;
  padding-bottom: 4mm;
  margin-bottom: 5mm;
}
.name {
  font-size: 20pt;
  font-weight: 700;
  color: #0f172a;
}
.role-sub {
  font-size: 11pt;
  color: #475569;
  margin-top: 1mm;
}
.photo-box {
  width: 32mm;
  height: 42mm;
  border: 1px solid #cbd5e1;
  overflow: hidden;
  flex-shrink: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 8pt;
  color: #64748b;
}
.photo-box img {
  width: 32mm;
  height: 42mm;
  object-fit: cover;
  display: block;
}
h2 {
  font-size: 11pt;
  font-weight: 700;
  color: #0f172a;
  text-transform: uppercase;
  letter-spacing: 0.06em;
  border-bottom: 1px solid #cbd5e1;
  padding-bottom: 1mm;
  margin-top: 5mm;
  margin-bottom: 2.5mm;
}
.row {
  display: flex;
  gap: 5mm;
  margin-bottom: 2.8mm;
  page-break-inside: avoid;
}
.col-date {
  width: 38mm;
  flex-shrink: 0;
  color: #475569;
  font-size: 9.2pt;
}
.col-detail {
  flex: 1;
}
.entry-title {
  font-weight: 700;
  color: #0f172a;
}
.entry-org {
  color: #334155;
  margin-bottom: 1mm;
}
ul {
  padding-left: 4.5mm;
  margin-top: 0.5mm;
}
li { margin-bottom: 0.6mm; }
.closing {
  margin-top: 8mm;
  page-break-inside: avoid;
}
.sig-img {
  max-height: 14mm;
  margin-bottom: 1mm;
}
</style>
</head>
<body>
  <div class="header">
    <div>
      <div class="name">${escapeHtml(content.fullName)}</div>
      ${content.headline ? `<div class="role-sub">${escapeHtml(content.headline)}</div>` : ''}
    </div>
    ${
      showPhoto
        ? `<div class="photo-box">${photoDataUri ? `<img src="${photoDataUri}" alt="Bewerbungsfoto" />` : 'Bewerbungsfoto'}</div>`
        : ''
    }
  </div>

  <h2>Persönliche Daten</h2>
  ${personalRows
    .map(
      ([k, v]) => `
  <div class="row" style="margin-bottom:1.4mm;">
    <div class="col-date">${escapeHtml(k)}</div>
    <div class="col-detail">${escapeHtml(v)}</div>
  </div>`
    )
    .join('')}

  ${
    content.experience.length > 0
      ? `
  <h2>Berufserfahrung</h2>
  ${content.experience
    .map(
      (exp) => `
  <div class="row">
    <div class="col-date">${escapeHtml(exp.period)}</div>
    <div class="col-detail">
      <div class="entry-title">${escapeHtml(exp.role)}</div>
      <div class="entry-org">${escapeHtml(exp.companyAndLocation)}</div>
      ${exp.bullets.length > 0 ? `<ul>${exp.bullets.map((b) => `<li>${escapeHtml(b)}</li>`).join('')}</ul>` : ''}
    </div>
  </div>`
    )
    .join('')}`
      : ''
  }

  <h2>Ausbildung / Studium</h2>
  ${content.education
    .map(
      (edu) => `
  <div class="row">
    <div class="col-date">${escapeHtml(edu.period)}</div>
    <div class="col-detail">
      <div class="entry-title">${escapeHtml(edu.degreeAndMajor)}</div>
      <div class="entry-org">${escapeHtml(edu.institutionAndLocation)}</div>
      ${edu.details ? `<div>${escapeHtml(edu.details)}</div>` : ''}
    </div>
  </div>`
    )
    .join('')}

  ${
    content.furtherTraining.length > 0
      ? `
  <h2>Weiterbildung</h2>
  ${content.furtherTraining
    .map(
      (t) => `
  <div class="row">
    <div class="col-date">${escapeHtml(t.period)}</div>
    <div class="col-detail">
      <div class="entry-title">${escapeHtml(t.title)}</div>
      <div class="entry-org">${escapeHtml(t.provider)}</div>
    </div>
  </div>`
    )
    .join('')}`
      : ''
  }

  <h2>Kenntnisse</h2>
  ${
    content.languages.length > 0
      ? `
  <div class="row">
    <div class="col-date">Sprachen</div>
    <div class="col-detail">${content.languages.map((l) => `${escapeHtml(l.language)} (${escapeHtml(l.cefrLevel)})`).join(', ')}</div>
  </div>`
      : ''
  }
  ${
    content.itSkills.length > 0
      ? `
  <div class="row">
    <div class="col-date">IT-Kenntnisse</div>
    <div class="col-detail">${escapeHtml(content.itSkills.join(', '))}</div>
  </div>`
      : ''
  }
  ${
    content.drivingLicense
      ? `
  <div class="row">
    <div class="col-date">Führerschein</div>
    <div class="col-detail">${escapeHtml(content.drivingLicense)}</div>
  </div>`
      : ''
  }

  ${
    content.interests && content.interests.length > 0
      ? `<h2>Interessen</h2><div class="row"><div class="col-date"></div><div class="col-detail">${escapeHtml(content.interests.join(', '))}</div></div>`
      : ''
  }

  ${
    content.closingPlaceAndDate
      ? `
  <div class="closing">
    ${sigDataUri ? `<img class="sig-img" src="${sigDataUri}" alt="Unterschrift" /><br/>` : ''}
    <div>${escapeHtml(content.closingPlaceAndDate)}</div>
    <div style="margin-top:4mm;font-style:italic;color:#475569;">${escapeHtml(content.fullName)}</div>
  </div>`
      : ''
  }
</body>
</html>`;

  const noBorder = { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' };
  const clearBorders = { top: noBorder, bottom: noBorder, left: noBorder, right: noBorder };

  const twoColRow = (left: string, rightChildren: Paragraph[]) =>
    new TableRow({
      children: [
        new TableCell({
          width: { size: 28, type: WidthType.PERCENTAGE },
          borders: clearBorders,
          children: [new Paragraph({ children: [new TextRun({ text: left, size: 19, color: '475569', font: 'Noto Sans' })] })],
        }),
        new TableCell({
          width: { size: 72, type: WidthType.PERCENTAGE },
          borders: clearBorders,
          children: rightChildren,
        }),
      ],
    });

  const docxChildren: Array<Paragraph | Table> = [
    new Paragraph({
      children: [new TextRun({ text: content.fullName, bold: true, size: 36, font: 'Noto Sans' })],
    }),
  ];
  if (content.headline) {
    docxChildren.push(
      new Paragraph({ children: [new TextRun({ text: content.headline, size: 22, color: '475569', font: 'Noto Sans' })] })
    );
  }
  if (showPhoto && profile.photo?.path && fs.existsSync(profile.photo.path)) {
    docxChildren.push(
      new Paragraph({
        alignment: AlignmentType.RIGHT,
        children: [
          new ImageRun({
            data: fs.readFileSync(profile.photo.path),
            transformation: { width: 120, height: 158 },
            type: profile.photo.mimeType === 'image/png' ? 'png' : 'jpg',
          }),
        ],
      })
    );
  }

  docxChildren.push(
    new Paragraph({ text: '' }),
    new Paragraph({ children: [new TextRun({ text: 'PERSÖNLICHE DATEN', bold: true, size: 22, font: 'Noto Sans' })] }),
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows: personalRows.map(([k, v]) =>
        twoColRow(k, [new Paragraph({ children: [new TextRun({ text: v, size: 19, font: 'Noto Sans' })] })])
      ),
    })
  );

  if (content.experience.length > 0) {
    docxChildren.push(
      new Paragraph({ text: '' }),
      new Paragraph({ children: [new TextRun({ text: 'BERUFSERFAHRUNG', bold: true, size: 22, font: 'Noto Sans' })] }),
      new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        rows: content.experience.map((exp) =>
          twoColRow(exp.period, [
            new Paragraph({ children: [new TextRun({ text: exp.role, bold: true, size: 20, font: 'Noto Sans' })] }),
            new Paragraph({ children: [new TextRun({ text: exp.companyAndLocation, size: 19, font: 'Noto Sans' })] }),
            ...exp.bullets.map(
              (b) =>
                new Paragraph({
                  bullet: { level: 0 },
                  children: [new TextRun({ text: b, size: 19, font: 'Noto Sans' })],
                })
            ),
          ])
        ),
      })
    );
  }

  docxChildren.push(
    new Paragraph({ text: '' }),
    new Paragraph({ children: [new TextRun({ text: 'AUSBILDUNG / STUDIUM', bold: true, size: 22, font: 'Noto Sans' })] }),
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows: content.education.map((edu) =>
        twoColRow(edu.period, [
          new Paragraph({ children: [new TextRun({ text: edu.degreeAndMajor, bold: true, size: 20, font: 'Noto Sans' })] }),
          new Paragraph({ children: [new TextRun({ text: edu.institutionAndLocation, size: 19, font: 'Noto Sans' })] }),
        ])
      ),
    }),
    new Paragraph({ text: '' }),
    new Paragraph({ children: [new TextRun({ text: 'KENNTNISSE', bold: true, size: 22, font: 'Noto Sans' })] }),
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows: [
        ...(content.languages.length > 0
          ? [
              twoColRow('Sprachen', [
                new Paragraph({
                  children: [
                    new TextRun({
                      text: content.languages.map((l) => `${l.language} (${l.cefrLevel})`).join(', '),
                      size: 19,
                      font: 'Noto Sans',
                    }),
                  ],
                }),
              ]),
            ]
          : []),
        ...(content.itSkills.length > 0
          ? [
              twoColRow('IT-Kenntnisse', [
                new Paragraph({ children: [new TextRun({ text: content.itSkills.join(', '), size: 19, font: 'Noto Sans' })] }),
              ]),
            ]
          : []),
      ],
    })
  );

  if (content.closingPlaceAndDate) {
    docxChildren.push(
      new Paragraph({ text: '' }),
      new Paragraph({ children: [new TextRun({ text: content.closingPlaceAndDate, size: 19, font: 'Noto Sans' })] }),
      new Paragraph({ children: [new TextRun({ text: content.fullName, italics: true, size: 19, font: 'Noto Sans' })] })
    );
  }

  const docxDocument = new Document({
    sections: [
      {
        properties: {
          page: {
            size: { width: convertMillimetersToTwip(210), height: convertMillimetersToTwip(297) },
            margin: {
              top: convertMillimetersToTwip(15),
              bottom: convertMillimetersToTwip(15),
              left: convertMillimetersToTwip(18),
              right: convertMillimetersToTwip(18),
            },
          },
        },
        children: docxChildren,
      },
    ],
  });

  const plainTextForComparison = [
    content.fullName,
    ...personalRows.map(([, v]) => v),
    ...content.experience.flatMap((e) => [e.period, e.role, e.companyAndLocation, ...e.bullets]),
    ...content.education.map((e) => `${e.period} ${e.degreeAndMajor} ${e.institutionAndLocation}`),
    ...content.languages.map((l) => `${l.language} (${l.cefrLevel})`),
    ...content.itSkills,
  ].join('\n');

  return {
    html,
    docxDocument,
    pageSize: 'A4',
    maxPages: 2,
    expectedFilenameBase: buildDocumentFilenameBase(profile, 'germany', 'lebenslauf', version),
    plainTextForComparison,
  };
}

export function buildDefaultAnschreibenFromProfile(profile: CanonicalProfile): AnschreibenContent {
  const todayIso = new Date().toISOString().slice(0, 10);
  const contact = profile.target.targetContactPerson;
  return {
    senderName: profile.identity.fullName,
    senderAddressLine: [profile.contact.address, profile.contact.postalCode, profile.contact.city].filter(Boolean).join(', '),
    senderPhone: profile.contact.phone || '',
    senderEmail: profile.contact.email || '',
    recipientBlock: [
      profile.target.targetCompany || 'Unternehmen',
      contact || 'Personalabteilung',
      profile.target.targetCompanyAddress || 'Deutschland',
    ].join('\n'),
    placeAndDate: `${profile.contact.city || 'Jakarta'}, ${formatFullDateForCountry(todayIso, 'germany')}`,
    subjectLine: `Bewerbung als ${profile.target.targetRole || 'Fachkraft'}`,
    salutation: contact ? `Sehr geehrte(r) ${contact},` : 'Sehr geehrte Damen und Herren,',
    paragraphs: [
      profile.target.motivationNotes ||
        `mit großem Interesse bewerbe ich mich bei ${profile.target.targetCompany || 'Ihrem Unternehmen'} als ${profile.target.targetRole || 'Mitarbeiter/in'}.`,
      `In meiner bisherigen Tätigkeit konnte ich fundierte Kenntnisse in ${profile.skills.technical.slice(0, 4).join(', ') || 'meinem Fachbereich'} aufbauen.`,
      `Ich freue mich über die Einladung zu einem persönlichen Gespräch.`,
    ],
    closingFormula: 'Mit freundlichen Grüßen',
  };
}

export function renderGermanyAnschreiben(
  profile: CanonicalProfile,
  content: AnschreibenContent,
  version: number
): RenderedPackArtifacts {
  const fontCss = getOfflineFontCss('latin');
  const html = `<!DOCTYPE html>
<html lang="de">
<head>
<meta charset="UTF-8" />
<style>
${fontCss}
@page { size: A4 portrait; margin: 22mm 20mm 20mm 25mm; }
* { box-sizing: border-box; margin: 0; padding: 0; }
body { font-family: 'Noto Sans', sans-serif; font-size: 10.5pt; line-height: 1.5; color: #111827; }
.sender { border-bottom: 1px solid #cbd5e1; padding-bottom: 3mm; margin-bottom: 8mm; font-size: 9.2pt; color: #334155; }
.sender strong { font-size: 12pt; color: #0f172a; }
.recipient { white-space: pre-line; margin-bottom: 8mm; min-height: 20mm; }
.date-line { text-align: right; margin-bottom: 8mm; }
.subject { font-weight: 700; font-size: 11pt; margin-bottom: 6mm; }
p { margin-bottom: 4mm; text-align: left; }
.closing { margin-top: 8mm; }
</style>
</head>
<body>
  <div class="sender">
    <strong>${escapeHtml(content.senderName)}</strong><br/>
    ${escapeHtml(content.senderAddressLine)} · Tel: ${escapeHtml(content.senderPhone)} · ${escapeHtml(content.senderEmail)}
  </div>
  <div class="recipient">${escapeHtml(content.recipientBlock)}</div>
  <div class="date-line">${escapeHtml(content.placeAndDate)}</div>
  <div class="subject">${escapeHtml(content.subjectLine)}</div>
  <p>${escapeHtml(content.salutation)}</p>
  ${content.paragraphs.map((p) => `<p>${escapeHtml(p)}</p>`).join('')}
  <div class="closing">
    <p>${escapeHtml(content.closingFormula)}</p>
    <p style="margin-top:8mm;font-weight:700;">${escapeHtml(content.senderName)}</p>
  </div>
</body>
</html>`;

  const docxDocument = new Document({
    sections: [
      {
        properties: {
          page: {
            size: { width: convertMillimetersToTwip(210), height: convertMillimetersToTwip(297) },
            margin: {
              top: convertMillimetersToTwip(22),
              bottom: convertMillimetersToTwip(20),
              left: convertMillimetersToTwip(25),
              right: convertMillimetersToTwip(20),
            },
          },
        },
        children: [
          new Paragraph({ children: [new TextRun({ text: content.senderName, bold: true, size: 24, font: 'Noto Sans' })] }),
          new Paragraph({ children: [new TextRun({ text: `${content.senderAddressLine} | ${content.senderPhone} | ${content.senderEmail}`, size: 18, font: 'Noto Sans' })] }),
          new Paragraph({ text: '' }),
          new Paragraph({ children: [new TextRun({ text: content.recipientBlock, size: 20, font: 'Noto Sans' })] }),
          new Paragraph({ alignment: AlignmentType.RIGHT, children: [new TextRun({ text: content.placeAndDate, size: 20, font: 'Noto Sans' })] }),
          new Paragraph({ text: '' }),
          new Paragraph({ children: [new TextRun({ text: content.subjectLine, bold: true, size: 22, font: 'Noto Sans' })] }),
          new Paragraph({ text: '' }),
          new Paragraph({ children: [new TextRun({ text: content.salutation, size: 21, font: 'Noto Sans' })] }),
          ...content.paragraphs.map((p) => new Paragraph({ children: [new TextRun({ text: p, size: 21, font: 'Noto Sans' })] })),
          new Paragraph({ text: '' }),
          new Paragraph({ children: [new TextRun({ text: content.closingFormula, size: 21, font: 'Noto Sans' })] }),
          new Paragraph({ text: '' }),
          new Paragraph({ children: [new TextRun({ text: content.senderName, bold: true, size: 21, font: 'Noto Sans' })] }),
        ] as Paragraph[],
      },
    ],
  });

  return {
    html,
    docxDocument,
    pageSize: 'A4',
    maxPages: 1,
    expectedFilenameBase: buildDocumentFilenameBase(profile, 'germany', 'anschreiben', version),
    plainTextForComparison: [
      content.senderName,
      content.recipientBlock,
      content.placeAndDate,
      content.subjectLine,
      content.salutation,
      ...content.paragraphs,
      content.closingFormula,
    ].join('\n'),
  };
}
