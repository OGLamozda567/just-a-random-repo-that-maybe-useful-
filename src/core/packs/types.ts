import type { Document } from 'docx';
import type { CanonicalProfile, CountryCode, DocumentType } from '../schema.js';

export interface RenderedPackArtifacts {
  html: string;
  docxDocument: Document;
  pageSize: 'A4' | 'Letter';
  maxPages: number;
  expectedFilenameBase: string; // e.g. Pratama_Andi_Japan_Rirekisho_v1
  plainTextForComparison: string;
  characterCounts?: Array<{ section: string; count: number; limit: number }>;
}

export function buildDocumentFilenameBase(
  profile: CanonicalProfile,
  country: CountryCode,
  docType: DocumentType,
  version: number
): string {
  const sanitize = (s: string) =>
    s
      .trim()
      .replace(/[^A-Za-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '') || 'Client';

  const last = sanitize(profile.identity.lastName || profile.identity.fullName);
  const first = sanitize(profile.identity.firstName || 'Applicant');

  const countryLabel: Record<CountryCode, string> = {
    japan: 'Japan',
    korea: 'Korea',
    germany: 'Germany',
    english: 'English',
  };

  const docLabel: Record<DocumentType, string> = {
    rirekisho: 'Rirekisho',
    shokumu_keirekisho: 'Shokumu_Keirekisho',
    iryeokseo: 'Iryeokseo',
    jagisogaeseo: 'Jagisogaeseo',
    lebenslauf: 'Lebenslauf',
    anschreiben: 'Anschreiben',
    resume: 'Resume',
  };

  return `${last}_${first}_${countryLabel[country]}_${docLabel[docType]}_v${version}`;
}
