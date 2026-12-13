import fs from 'node:fs';
import path from 'node:path';
import mammoth from 'mammoth';
import * as pdfjsLib from 'pdfjs-dist/legacy/build/pdf.mjs';
import { inspectImageFile } from './imageMeta.js';
import type {
  ApplicationType,
  CanonicalProfile,
  CertificationEntry,
  CountryCode,
  EducationEntry,
  IntakeMetadata,
  LanguageEntry,
  WorkEntry,
} from './schema.js';

export interface ParsedAttachment {
  filename: string;
  filePath: string;
  kind: 'pdf' | 'docx' | 'image' | 'text' | 'other';
  extractedText?: string;
  roleGuess: 'photo' | 'old_cv' | 'certificate' | 'messages' | 'unknown';
}

export interface IntakeBundle {
  metadata: IntakeMetadata;
  rawMessages: string;
  attachments: ParsedAttachment[];
  profile: CanonicalProfile;
}

export async function extractTextFromPdf(filePath: string): Promise<string> {
  const data = new Uint8Array(fs.readFileSync(filePath));
  const loadingTask = pdfjsLib.getDocument({
    data,
    useSystemFonts: true,
    disableFontFace: true,
    verbosity: 0,
  });
  const doc = await loadingTask.promise;
  const pages: string[] = [];
  for (let i = 1; i <= doc.numPages; i++) {
    const page = await doc.getPage(i);
    const content = await page.getTextContent();
    const strings = content.items
      .map((item) => ('str' in item ? item.str : ''))
      .filter(Boolean);
    pages.push(strings.join(' '));
  }
  await loadingTask.destroy();
  return pages.join('\n').trim();
}

export async function extractTextFromDocx(filePath: string): Promise<string> {
  const result = await mammoth.extractRawText({ path: filePath });
  return (result.value || '').trim();
}

function splitName(fullName: string): { firstName: string; lastName: string } {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return { firstName: '', lastName: '' };
  if (parts.length === 1) return { firstName: parts[0], lastName: parts[0] };
  return {
    firstName: parts.slice(0, -1).join(' '),
    lastName: parts[parts.length - 1],
  };
}

function normalizeIndonesianDate(raw: string): string | undefined {
  const cleaned = raw.trim();
  const iso = cleaned.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (iso) {
    return `${iso[1]}-${iso[2].padStart(2, '0')}-${iso[3].padStart(2, '0')}`;
  }
  const dmy = cleaned.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/);
  if (dmy) {
    return `${dmy[3]}-${dmy[2].padStart(2, '0')}-${dmy[1].padStart(2, '0')}`;
  }
  const months: Record<string, string> = {
    januari: '01', jan: '01',
    februari: '02', feb: '02', pebruari: '02',
    maret: '03', mar: '03',
    april: '04', apr: '04',
    mei: '05',
    juni: '06', jun: '06',
    juli: '07', jul: '07',
    agustus: '08', agu: '08', ags: '08',
    september: '09', sep: '09', sept: '09',
    oktober: '10', okt: '10',
    november: '11', nov: '11',
    desember: '12', des: '12',
  };
  const indo = cleaned.toLowerCase().match(/^(\d{1,2})\s+([a-z]+)\s+(\d{4})$/);
  if (indo && months[indo[2]]) {
    return `${indo[3]}-${months[indo[2]]}-${indo[1].padStart(2, '0')}`;
  }
  return undefined;
}

/**
 * Parses informal Indonesian WhatsApp intake messages conservatively.
 * Never fabricates facts; only extracts explicitly stated lines/tokens.
 */
export function parseWhatsAppMessages(
  rawText: string,
  baseProfile: CanonicalProfile
): CanonicalProfile {
  const profile: CanonicalProfile = JSON.parse(JSON.stringify(baseProfile));
  if (!rawText.trim()) return profile;

  const hadPrepopulatedEdu = profile.education.length > 0;
  const hadPrepopulatedWork = profile.work.length > 0;
  const hadPrepopulatedCerts = profile.certifications.length > 0;

  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  for (let idx = 0; idx < lines.length; idx++) {
    const line = lines[idx];
    const sourceKey = `whatsapp_line_${idx + 1}`;

    // Email
    const emailMatch = line.match(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/);
    if (emailMatch && !profile.contact.email) {
      profile.contact.email = emailMatch[0];
      profile.sourceTraces['contact.email'] = `${sourceKey}: ${line}`;
    }

    // Phone / WhatsApp
    const phoneMatch = line.match(/(?:wa|whatsapp|hp|no\.?\s*hp|telp|telepon|phone)?\s*[:=-]?\s*(\+?62[\d\s-]{8,15}|08[\d\s-]{8,13})/i);
    if (phoneMatch && !profile.contact.phone) {
      profile.contact.phone = phoneMatch[1].replace(/\s+/g, '');
      profile.sourceTraces['contact.phone'] = `${sourceKey}: ${line}`;
    }

    // Name
    const nameMatch = line.match(/^(?:nama(?:\s+lengkap)?|name)\s*[:=-]\s*(.+)$/i);
    if (nameMatch && !profile.identity.fullName) {
      const full = nameMatch[1].trim();
      profile.identity.fullName = full;
      const parts = splitName(full);
      profile.identity.firstName = parts.firstName;
      profile.identity.lastName = parts.lastName;
      profile.sourceTraces['identity.fullName'] = `${sourceKey}: ${line}`;
    }

    // Furigana / Katakana
    const furiMatch = line.match(/^(?:furigana|katakana|フリガナ)\s*[:=-]\s*(.+)$/i);
    if (furiMatch && !profile.identity.furigana) {
      profile.identity.furigana = furiMatch[1].trim();
      profile.sourceTraces['identity.furigana'] = `${sourceKey}: ${line}`;
    }

    // Hangul name
    const hangulMatch = line.match(/^(?:hangul|nama\s+korea|한글\s*이름)\s*[:=-]\s*(.+)$/i);
    if (hangulMatch && !profile.identity.hangulName) {
      profile.identity.hangulName = hangulMatch[1].trim();
      profile.sourceTraces['identity.hangulName'] = `${sourceKey}: ${line}`;
    }

    // DOB / TTL
    const ttlMatch = line.match(/^(?:ttl|tempat.*tanggal\s*lahir|tanggal\s*lahir|tgl\s*lahir|dob)\s*[:=-]\s*(.+)$/i);
    if (ttlMatch) {
      const val = ttlMatch[1].trim();
      const commaParts = val.split(',').map((s) => s.trim());
      if (commaParts.length === 2) {
        if (!profile.identity.placeOfBirth) {
          profile.identity.placeOfBirth = commaParts[0];
          profile.sourceTraces['identity.placeOfBirth'] = `${sourceKey}: ${line}`;
        }
        const dob = normalizeIndonesianDate(commaParts[1]);
        if (dob && !profile.identity.dateOfBirth) {
          profile.identity.dateOfBirth = dob;
          profile.sourceTraces['identity.dateOfBirth'] = `${sourceKey}: ${line}`;
        }
      } else {
        const dob = normalizeIndonesianDate(val);
        if (dob && !profile.identity.dateOfBirth) {
          profile.identity.dateOfBirth = dob;
          profile.sourceTraces['identity.dateOfBirth'] = `${sourceKey}: ${line}`;
        }
      }
    }

    // Address / Domisili
    const addrMatch = line.match(/^(?:alamat|domisili|address)\s*[:=-]\s*(.+)$/i);
    if (addrMatch && !profile.contact.address) {
      profile.contact.address = addrMatch[1].trim();
      profile.sourceTraces['contact.address'] = `${sourceKey}: ${line}`;
      const postal = addrMatch[1].match(/\b(\d{5})\b/);
      if (postal && !profile.contact.postalCode) {
        profile.contact.postalCode = postal[1];
      }
    }

    // Language levels (JLPT / TOPIK / CEFR / IELTS / TOEFL)
    const jlptMatch = line.match(/\bJLPT\s*(N[1-5])\b/i);
    if (jlptMatch) {
      const exists = profile.languages.some((l) => /japanese|jepang/i.test(l.language));
      if (!exists) {
        profile.languages.push({
          language: 'Japanese',
          level: `JLPT ${jlptMatch[1].toUpperCase()}`,
          sourceRef: `${sourceKey}: ${line}`,
        });
      }
    }
    const topikMatch = line.match(/\bTOPIK\s*(?:II|I)?\s*(?:level\s*)?([1-6])(?:\s*\((\d+\s*(?:poin|점|pts?))\))?/i);
    if (topikMatch) {
      const exists = profile.languages.some((l) => /korean|korea/i.test(l.language));
      if (!exists) {
        profile.languages.push({
          language: 'Korean',
          level: `TOPIK Level ${topikMatch[1]}`,
          scoreOrDetail: topikMatch[2],
          sourceRef: `${sourceKey}: ${line}`,
        });
      }
    }
    const germanCefrMatch = line.match(/\b(?:bahasa\s+jerman|german|deutsch|goethe)\b.*?\b([ABC][12])\b/i);
    if (germanCefrMatch) {
      const exists = profile.languages.some((l) => /german|jerman|deutsch/i.test(l.language));
      if (!exists) {
        profile.languages.push({
          language: 'German',
          level: `CEFR ${germanCefrMatch[1].toUpperCase()}`,
          sourceRef: `${sourceKey}: ${line}`,
        });
      }
    }
    const ieltsMatch = line.match(/\bIELTS\s*(\d(?:\.\d)?)\b/i);
    if (ieltsMatch) {
      const exists = profile.languages.some((l) => /english|inggris/i.test(l.language));
      if (!exists) {
        profile.languages.push({
          language: 'English',
          level: `IELTS ${ieltsMatch[1]}`,
          sourceRef: `${sourceKey}: ${line}`,
        });
      }
    }

    // Education keyword line: "Pendidikan: ..." or "Lulusan ..."
    const eduMatch = line.match(/^(?:pendidikan|lulusan|kuliah|sekolah|smk|sma|universitas)\s*[:=-]\s*(.+)$/i);
    if (eduMatch && !hadPrepopulatedEdu) {
      const val = eduMatch[1].trim();
      const years = val.match(/(\d{4})\s*[-–]\s*(\d{4}|sekarang|present)/i);
      const entry: EducationEntry = {
        id: `edu_wa_${profile.education.length + 1}`,
        institution: val.replace(/\(?\d{4}\s*[-–]\s*(?:\d{4}|sekarang|present)\)?/i, '').trim(),
        startDate: years ? years[1] : undefined,
        endDate: years ? (years[2].toLowerCase() === 'sekarang' ? 'present' : years[2]) : undefined,
        sourceRef: `${sourceKey}: ${line}`,
      };
      profile.education.push(entry);
    }

    // Work keyword line: "Pengalaman: ..." or "Kerja: ..."
    const workMatch = line.match(/^(?:pengalaman(?:\s+kerja)?|kerja|pekerjaan|riwayat\s+kerja)\s*[:=-]\s*(.+)$/i);
    if (workMatch && !hadPrepopulatedWork) {
      const val = workMatch[1].trim();
      const years = val.match(/(\d{4}(?:-\d{2})?)\s*[-–]\s*(\d{4}(?:-\d{2})?|sekarang|present)/i);
      const entry: WorkEntry = {
        id: `work_wa_${profile.work.length + 1}`,
        company: val,
        role: 'Unspecified role (check intake)',
        startDate: years ? years[1] : undefined,
        endDate: years ? (years[2].toLowerCase() === 'sekarang' ? 'present' : years[2]) : undefined,
        responsibilities: [],
        achievements: [],
        sourceRef: `${sourceKey}: ${line}`,
      };
      profile.work.push(entry);
    }

    // Target role / company
    const targetRoleMatch = line.match(/^(?:posisi\s+tujuan|melamar(?:\s+sebagai)?|target\s+role|posisi)\s*[:=-]\s*(.+)$/i);
    if (targetRoleMatch && !profile.target.targetRole) {
      profile.target.targetRole = targetRoleMatch[1].trim();
      profile.sourceTraces['target.targetRole'] = `${sourceKey}: ${line}`;
    }
    const targetCoMatch = line.match(/^(?:perusahaan\s+tujuan|target\s+company|perusahaan)\s*[:=-]\s*(.+)$/i);
    if (targetCoMatch && !profile.target.targetCompany) {
      profile.target.targetCompany = targetCoMatch[1].trim();
      profile.sourceTraces['target.targetCompany'] = `${sourceKey}: ${line}`;
    }

    // Certificates / skills lines
    const certMatch = line.match(/^(?:sertifikat|lisensi|certifications?)\s*[:=-]\s*(.+)$/i);
    if (certMatch && !hadPrepopulatedCerts) {
      const items = certMatch[1].split(/[;,]/).map((s) => s.trim()).filter(Boolean);
      for (const c of items) {
        const cert: CertificationEntry = { name: c, sourceRef: `${sourceKey}: ${line}` };
        profile.certifications.push(cert);
      }
    }
    const skillMatch = line.match(/^(?:skill|keahlian|kemampuan|tools?)\s*[:=-]\s*(.+)$/i);
    if (skillMatch && profile.skills.technical.length === 0) {
      const items = skillMatch[1].split(/[;,]/).map((s) => s.trim()).filter(Boolean);
      for (const s of items) {
        if (!profile.skills.technical.includes(s)) profile.skills.technical.push(s);
      }
      profile.sourceTraces['skills'] = `${sourceKey}: ${line}`;
    }
  }

  profile.notes.push('Parsed raw WhatsApp intake text.');
  return profile;
}

export function createEmptyProfile(metadata: IntakeMetadata): CanonicalProfile {
  const { firstName, lastName } = splitName(metadata.customerName || '');
  return {
    schemaVersion: '1.0',
    identity: {
      fullName: metadata.customerName || '',
      firstName,
      lastName,
      nationality: 'Indonesia',
    },
    contact: {
      whatsapp: metadata.whatsappNumber,
      phone: metadata.whatsappNumber,
      country: 'Indonesia',
    },
    education: [],
    work: [],
    furtherTraining: [],
    skills: {
      technical: [],
      tools: [],
      soft: [],
      other: [],
    },
    languages: [],
    certifications: [],
    awards: [],
    projects: [],
    references: [],
    interests: [],
    target: {
      country: metadata.targetCountry,
      applicationType: metadata.applicationType || 'general',
      targetRole: metadata.targetRole,
      targetCompany: metadata.targetCompany,
      jobDescription: metadata.jobDescription,
    },
    options: {
      germanyIncludePhoto: false,
      germanyIncludeDob: false,
      germanyIncludePlaceOfBirth: false,
      germanyIncludeNationality: false,
      koreaBlindMode: false,
      koreaIncludePhoto: true,
      koreaIncludeDob: true,
      englishPageSize: 'letter',
      ...(metadata.options || {}),
    },
    notes: [],
    sourceTraces: {
      'identity.fullName': 'order_metadata.customerName',
    },
  };
}

function mergeStructuredProfile(
  base: CanonicalProfile,
  overlay: Partial<CanonicalProfile>
): CanonicalProfile {
  return {
    ...base,
    ...overlay,
    identity: { ...base.identity, ...(overlay.identity || {}) },
    contact: { ...base.contact, ...(overlay.contact || {}) },
    photo: overlay.photo ? { ...(base.photo || {}), ...overlay.photo } : base.photo,
    education: overlay.education ?? base.education,
    work: overlay.work ?? base.work,
    furtherTraining: overlay.furtherTraining ?? base.furtherTraining,
    skills: {
      technical: overlay.skills?.technical ?? base.skills.technical,
      tools: overlay.skills?.tools ?? base.skills.tools,
      soft: overlay.skills?.soft ?? base.skills.soft,
      other: overlay.skills?.other ?? base.skills.other,
    },
    languages: overlay.languages ?? base.languages,
    certifications: overlay.certifications ?? base.certifications,
    awards: overlay.awards ?? base.awards,
    projects: overlay.projects ?? base.projects,
    references: overlay.references ?? base.references,
    interests: overlay.interests ?? base.interests,
    target: { ...base.target, ...(overlay.target || {}) },
    options: { ...base.options, ...(overlay.options || {}) },
    notes: [...base.notes, ...(overlay.notes || [])],
    sourceTraces: { ...base.sourceTraces, ...(overlay.sourceTraces || {}) },
  };
}

export async function parseIntakeInput(inputPath: string): Promise<IntakeBundle> {
  const abs = path.resolve(inputPath);
  if (!fs.existsSync(abs)) {
    throw new Error(`Intake path does not exist: ${abs}`);
  }

  const stat = fs.statSync(abs);
  if (stat.isFile()) {
    const raw = JSON.parse(fs.readFileSync(abs, 'utf8'));
    const metadata: IntakeMetadata = {
      orderId: raw.orderId ?? raw.metadata?.orderId,
      customerName: raw.customerName ?? raw.metadata?.customerName ?? raw.profile?.identity?.fullName ?? '',
      whatsappNumber: raw.whatsappNumber ?? raw.metadata?.whatsappNumber,
      targetCountry: (raw.targetCountry ?? raw.metadata?.targetCountry ?? raw.profile?.target?.country) as CountryCode,
      targetRole: raw.targetRole ?? raw.metadata?.targetRole ?? raw.profile?.target?.targetRole,
      targetCompany: raw.targetCompany ?? raw.metadata?.targetCompany ?? raw.profile?.target?.targetCompany,
      applicationType: (raw.applicationType ?? raw.metadata?.applicationType ?? 'general') as ApplicationType,
      deadline: raw.deadline ?? raw.metadata?.deadline,
      packageNotes: raw.packageNotes ?? raw.metadata?.packageNotes,
      jobDescription: raw.jobDescription ?? raw.metadata?.jobDescription,
      options: raw.options ?? raw.metadata?.options,
    };

    const rawMessages: string = raw.rawMessages ?? raw.messages ?? '';
    let profile = createEmptyProfile(metadata);
    if (raw.profile) {
      profile = mergeStructuredProfile(profile, raw.profile);
    }
    if (rawMessages) {
      profile = parseWhatsAppMessages(rawMessages, profile);
    }
    if (profile.photo?.path && !path.isAbsolute(profile.photo.path)) {
      const resolvedPhoto = path.resolve(path.dirname(abs), profile.photo.path);
      if (fs.existsSync(resolvedPhoto)) {
        profile.photo = { ...profile.photo, ...inspectImageFile(resolvedPhoto) };
      }
    } else if (profile.photo?.path && fs.existsSync(profile.photo.path)) {
      profile.photo = { ...profile.photo, ...inspectImageFile(profile.photo.path) };
    }

    return {
      metadata,
      rawMessages,
      attachments: [],
      profile,
    };
  }

  // Folder intake
  const files = fs.readdirSync(abs);
  const metaFile = files.find((f) => /^(metadata|order|intake)\.json$/i.test(f));
  if (!metaFile) {
    throw new Error(`Intake folder ${abs} must contain metadata.json (or order.json / intake.json).`);
  }
  const metaJson = JSON.parse(fs.readFileSync(path.join(abs, metaFile), 'utf8'));
  const metadata: IntakeMetadata = {
    orderId: metaJson.orderId ?? metaJson.metadata?.orderId,
    customerName: metaJson.customerName ?? metaJson.metadata?.customerName ?? '',
    whatsappNumber: metaJson.whatsappNumber ?? metaJson.metadata?.whatsappNumber,
    targetCountry: (metaJson.targetCountry ?? metaJson.metadata?.targetCountry) as CountryCode,
    targetRole: metaJson.targetRole ?? metaJson.metadata?.targetRole,
    targetCompany: metaJson.targetCompany ?? metaJson.metadata?.targetCompany,
    applicationType: (metaJson.applicationType ?? metaJson.metadata?.applicationType ?? 'general') as ApplicationType,
    deadline: metaJson.deadline ?? metaJson.metadata?.deadline,
    packageNotes: metaJson.packageNotes ?? metaJson.metadata?.packageNotes,
    jobDescription: metaJson.jobDescription ?? metaJson.metadata?.jobDescription,
    options: metaJson.options ?? metaJson.metadata?.options,
  };

  let rawMessages = metaJson.rawMessages ?? '';
  const attachments: ParsedAttachment[] = [];
  let profile = createEmptyProfile(metadata);

  if (metaJson.profile) {
    profile = mergeStructuredProfile(profile, metaJson.profile);
  }

  const profileFile = files.find((f) => /^profile\.json$/i.test(f));
  if (profileFile) {
    const pJson = JSON.parse(fs.readFileSync(path.join(abs, profileFile), 'utf8'));
    profile = mergeStructuredProfile(profile, pJson);
  }

  for (const file of files) {
    if (file === metaFile || file === profileFile) continue;
    const full = path.join(abs, file);
    if (fs.statSync(full).isDirectory()) continue;
    const ext = path.extname(file).toLowerCase();

    if (ext === '.txt' || ext === '.md') {
      const txt = fs.readFileSync(full, 'utf8');
      attachments.push({
        filename: file,
        filePath: full,
        kind: 'text',
        extractedText: txt,
        roleGuess: /chat|wa|whatsapp|msg|message/i.test(file) ? 'messages' : 'old_cv',
      });
      rawMessages = [rawMessages, txt].filter(Boolean).join('\n');
    } else if (ext === '.pdf') {
      const txt = await extractTextFromPdf(full);
      attachments.push({
        filename: file,
        filePath: full,
        kind: 'pdf',
        extractedText: txt,
        roleGuess: /cert|sertif|jlpt|topik|ijazah/i.test(file) ? 'certificate' : 'old_cv',
      });
      rawMessages = [rawMessages, `[Attachment PDF ${file}]\n${txt}`].filter(Boolean).join('\n');
    } else if (ext === '.docx') {
      const txt = await extractTextFromDocx(full);
      attachments.push({
        filename: file,
        filePath: full,
        kind: 'docx',
        extractedText: txt,
        roleGuess: /cert|sertif/i.test(file) ? 'certificate' : 'old_cv',
      });
      rawMessages = [rawMessages, `[Attachment DOCX ${file}]\n${txt}`].filter(Boolean).join('\n');
    } else if (ext === '.png' || ext === '.jpg' || ext === '.jpeg') {
      const isPhoto = /photo|foto|pasfoto|portrait|id/i.test(file);
      attachments.push({
        filename: file,
        filePath: full,
        kind: 'image',
        roleGuess: isPhoto ? 'photo' : 'certificate',
      });
      if (isPhoto && !profile.photo?.path) {
        profile.photo = { ...inspectImageFile(full), isFormalIdStyle: true };
        profile.sourceTraces['photo'] = `attachment:${file}`;
      }
    }
  }

  if (rawMessages) {
    profile = parseWhatsAppMessages(rawMessages, profile);
  }
  if (profile.photo?.path && !path.isAbsolute(profile.photo.path)) {
    const resolved = path.resolve(abs, profile.photo.path);
    if (fs.existsSync(resolved)) {
      profile.photo = { ...profile.photo, ...inspectImageFile(resolved) };
    }
  }

  return {
    metadata,
    rawMessages,
    attachments,
    profile,
  };
}
