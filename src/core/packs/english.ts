import {
  AlignmentType,
  BorderStyle,
  Document,
  Paragraph,
  TextRun,
  convertInchesToTwip,
} from 'docx';
import { formatDateForCountry, parseYearMonth } from '../dates.js';
import { escapeHtml, getOfflineFontCss } from '../fonts.js';
import type { CanonicalProfile } from '../schema.js';
import { buildDocumentFilenameBase, type RenderedPackArtifacts } from './types.js';

export interface EnglishResumeContent {
  fullName: string;
  contactLine: string; // MUST live in body, never header/footer
  summary: string;
  skills: string[];
  experience: Array<{
    role: string;
    companyAndLocation: string;
    period: string;
    bullets: string[];
  }>;
  education: Array<{
    degreeAndMajor: string;
    institutionAndLocation: string;
    period: string;
    details?: string;
  }>;
  certifications: string[];
  projects: Array<{
    name: string;
    period?: string;
    description: string;
    outcomes: string[];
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

export function buildDefaultEnglishResumeFromProfile(profile: CanonicalProfile): EnglishResumeContent {
  const workSorted = sortNewestFirst(profile.work);
  const eduSorted = sortNewestFirst(profile.education);

  // ATS rule: NO photo, NO DOB, NO marital status, NO nationality
  const contactParts = [
    profile.contact.city || profile.contact.address,
    profile.contact.phone,
    profile.contact.email,
    profile.contact.linkedin,
    profile.contact.portfolio,
  ].filter(Boolean);

  const allSkills = [
    ...profile.skills.technical,
    ...profile.skills.tools,
    ...profile.languages.map((l) => `${l.language} (${l.level})`),
  ];

  return {
    fullName: profile.identity.fullName,
    contactLine: contactParts.join(' | '),
    summary:
      profile.target.motivationNotes ||
      `Detail-oriented ${profile.target.targetRole || 'professional'} bringing verified hands-on experience in ${profile.skills.technical.slice(0, 4).join(', ') || 'core operations'}.`,
    skills: allSkills,
    experience: workSorted.map((w) => ({
      role: w.role,
      companyAndLocation: [w.company, w.location].filter(Boolean).join(', '),
      period: `${formatDateForCountry(w.startDate, 'english')} - ${formatDateForCountry(w.endDate, 'english')}`,
      bullets: [...w.achievements, ...w.responsibilities],
    })),
    education: eduSorted.map((e) => ({
      degreeAndMajor: [e.degree, e.major].filter(Boolean).join(' in ') || 'Degree / Diploma',
      institutionAndLocation: [e.institution, e.location].filter(Boolean).join(', '),
      period: `${formatDateForCountry(e.startDate, 'english')} - ${formatDateForCountry(e.endDate, 'english')}`,
      details: e.gpa ? `GPA: ${e.gpa}` : undefined,
    })),
    certifications: profile.certifications.map(
      (c) => `${c.name}${c.issuer ? ` — ${c.issuer}` : ''}${c.dateObtained ? ` (${formatDateForCountry(c.dateObtained, 'english')})` : ''}`
    ),
    projects: profile.projects.map((p) => ({
      name: p.name,
      period: p.startDate ? `${formatDateForCountry(p.startDate, 'english')} - ${formatDateForCountry(p.endDate, 'english')}` : undefined,
      description: p.description,
      outcomes: p.outcomes || [],
    })),
  };
}

export function renderEnglishResume(
  profile: CanonicalProfile,
  content: EnglishResumeContent,
  version: number
): RenderedPackArtifacts {
  const pageSize = profile.options.englishPageSize === 'a4' ? 'A4' : 'Letter';
  const maxPages =
    profile.options.englishExperiencedTwoPage ||
    profile.target.applicationType === 'experienced' ||
    content.experience.length >= 4
      ? 2
      : 1;
  const fontCss = getOfflineFontCss('latin');

  // Strict single-column ATS layout: no tables, no text boxes, no icons, no skill bars, contact in body
  const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<style>
${fontCss}
@page {
  size: ${pageSize === 'A4' ? 'A4 portrait' : 'letter portrait'};
  margin: 0.65in 0.75in;
}
* { box-sizing: border-box; margin: 0; padding: 0; }
body {
  font-family: 'Noto Sans', Arial, sans-serif;
  font-size: 10.5pt;
  line-height: 1.42;
  color: #111827;
}
.name {
  font-size: 18pt;
  font-weight: 700;
  letter-spacing: 0.01em;
  margin-bottom: 1.5mm;
}
.contact {
  font-size: 9.8pt;
  color: #374151;
  margin-bottom: 4mm;
  padding-bottom: 2.5mm;
  border-bottom: 1.5px solid #111827;
}
h2 {
  font-size: 11.5pt;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.04em;
  border-bottom: 1px solid #9ca3af;
  padding-bottom: 0.8mm;
  margin-top: 4mm;
  margin-bottom: 2mm;
}
.item {
  margin-bottom: 3mm;
  page-break-inside: avoid;
}
.item-top {
  font-weight: 700;
}
.item-sub {
  color: #374151;
  font-size: 10pt;
  margin-bottom: 1mm;
}
ul {
  padding-left: 5mm;
  margin-top: 1mm;
}
li {
  margin-bottom: 0.8mm;
}
</style>
</head>
<body>
  <div class="name">${escapeHtml(content.fullName)}</div>
  <div class="contact">${escapeHtml(content.contactLine)}</div>

  <h2>Professional Summary</h2>
  <p>${escapeHtml(content.summary)}</p>

  ${
    content.skills.length > 0
      ? `
  <h2>Skills</h2>
  <p>${escapeHtml(content.skills.join(' • '))}</p>`
      : ''
  }

  ${
    content.experience.length > 0
      ? `
  <h2>Work Experience</h2>
  ${content.experience
    .map(
      (exp) => `
  <div class="item">
    <div class="item-top">${escapeHtml(exp.role)} — ${escapeHtml(exp.companyAndLocation)}</div>
    <div class="item-sub">${escapeHtml(exp.period)}</div>
    ${exp.bullets.length > 0 ? `<ul>${exp.bullets.map((b) => `<li>${escapeHtml(b)}</li>`).join('')}</ul>` : ''}
  </div>`
    )
    .join('')}`
      : ''
  }

  <h2>Education</h2>
  ${content.education
    .map(
      (edu) => `
  <div class="item">
    <div class="item-top">${escapeHtml(edu.degreeAndMajor)}</div>
    <div class="item-sub">${escapeHtml(edu.institutionAndLocation)} | ${escapeHtml(edu.period)}</div>
    ${edu.details ? `<p>${escapeHtml(edu.details)}</p>` : ''}
  </div>`
    )
    .join('')}

  ${
    content.certifications.length > 0
      ? `
  <h2>Certifications</h2>
  <ul>${content.certifications.map((c) => `<li>${escapeHtml(c)}</li>`).join('')}</ul>`
      : ''
  }

  ${
    content.projects.length > 0
      ? `
  <h2>Projects</h2>
  ${content.projects
    .map(
      (p) => `
  <div class="item">
    <div class="item-top">${escapeHtml(p.name)}${p.period ? ` (${escapeHtml(p.period)})` : ''}</div>
    <p>${escapeHtml(p.description)}</p>
    ${p.outcomes.length > 0 ? `<ul>${p.outcomes.map((o) => `<li>${escapeHtml(o)}</li>`).join('')}</ul>` : ''}
  </div>`
    )
    .join('')}`
      : ''
  }
</body>
</html>`;

  const sectionHeading = (title: string) =>
    new Paragraph({
      spacing: { before: 160, after: 60 },
      border: { bottom: { style: BorderStyle.SINGLE, size: 6, color: '9CA3AF' } },
      children: [new TextRun({ text: title.toUpperCase(), bold: true, size: 22, font: 'Noto Sans' })],
    });

  const docxChildren: Paragraph[] = [
    new Paragraph({
      children: [new TextRun({ text: content.fullName, bold: true, size: 34, font: 'Noto Sans' })],
    }),
    new Paragraph({
      border: { bottom: { style: BorderStyle.SINGLE, size: 12, color: '111827' } },
      spacing: { after: 120 },
      children: [new TextRun({ text: content.contactLine, size: 20, font: 'Noto Sans' })],
    }),
    sectionHeading('Professional Summary'),
    new Paragraph({ children: [new TextRun({ text: content.summary, size: 21, font: 'Noto Sans' })] }),
  ];

  if (content.skills.length > 0) {
    docxChildren.push(
      sectionHeading('Skills'),
      new Paragraph({ children: [new TextRun({ text: content.skills.join(' • '), size: 21, font: 'Noto Sans' })] })
    );
  }

  if (content.experience.length > 0) {
    docxChildren.push(sectionHeading('Work Experience'));
    for (const exp of content.experience) {
      docxChildren.push(
        new Paragraph({
          spacing: { before: 80 },
          children: [new TextRun({ text: `${exp.role} — ${exp.companyAndLocation}`, bold: true, size: 21, font: 'Noto Sans' })],
        }),
        new Paragraph({
          children: [new TextRun({ text: exp.period, italics: true, size: 20, font: 'Noto Sans' })],
        }),
        ...exp.bullets.map(
          (b) =>
            new Paragraph({
              bullet: { level: 0 },
              children: [new TextRun({ text: b, size: 21, font: 'Noto Sans' })],
            })
        )
      );
    }
  }

  docxChildren.push(sectionHeading('Education'));
  for (const edu of content.education) {
    docxChildren.push(
      new Paragraph({
        spacing: { before: 60 },
        children: [new TextRun({ text: edu.degreeAndMajor, bold: true, size: 21, font: 'Noto Sans' })],
      }),
      new Paragraph({
        children: [new TextRun({ text: `${edu.institutionAndLocation} | ${edu.period}`, size: 20, font: 'Noto Sans' })],
      })
    );
    if (edu.details) {
      docxChildren.push(new Paragraph({ children: [new TextRun({ text: edu.details, size: 20, font: 'Noto Sans' })] }));
    }
  }

  if (content.certifications.length > 0) {
    docxChildren.push(
      sectionHeading('Certifications'),
      ...content.certifications.map(
        (c) =>
          new Paragraph({
            bullet: { level: 0 },
            children: [new TextRun({ text: c, size: 21, font: 'Noto Sans' })],
          })
      )
    );
  }

  if (content.projects.length > 0) {
    docxChildren.push(sectionHeading('Projects'));
    for (const p of content.projects) {
      docxChildren.push(
        new Paragraph({
          children: [new TextRun({ text: `${p.name}${p.period ? ` (${p.period})` : ''}`, bold: true, size: 21, font: 'Noto Sans' })],
        }),
        new Paragraph({ children: [new TextRun({ text: p.description, size: 21, font: 'Noto Sans' })] }),
        ...p.outcomes.map(
          (o) =>
            new Paragraph({
              bullet: { level: 0 },
              children: [new TextRun({ text: o, size: 21, font: 'Noto Sans' })],
            })
        )
      );
    }
  }

  const pageWidthTwip =
    pageSize === 'A4' ? convertInchesToTwip(8.27) : convertInchesToTwip(8.5);
  const pageHeightTwip =
    pageSize === 'A4' ? convertInchesToTwip(11.69) : convertInchesToTwip(11);

  const docxDocument = new Document({
    sections: [
      {
        properties: {
          page: {
            size: { width: pageWidthTwip, height: pageHeightTwip },
            margin: {
              top: convertInchesToTwip(0.65),
              bottom: convertInchesToTwip(0.65),
              left: convertInchesToTwip(0.75),
              right: convertInchesToTwip(0.75),
            },
          },
        },
        children: docxChildren,
      },
    ],
  });

  const plainTextForComparison = [
    content.fullName,
    content.contactLine,
    content.summary,
    ...content.skills,
    ...content.experience.flatMap((e) => [e.role, e.companyAndLocation, e.period, ...e.bullets]),
    ...content.education.map((e) => `${e.degreeAndMajor} ${e.institutionAndLocation} ${e.period}`),
    ...content.certifications,
    ...content.projects.flatMap((p) => [p.name, p.description, ...p.outcomes]),
  ].join('\n');

  return {
    html,
    docxDocument,
    pageSize,
    maxPages,
    expectedFilenameBase: buildDocumentFilenameBase(profile, 'english', 'resume', version),
    plainTextForComparison,
  };
}
