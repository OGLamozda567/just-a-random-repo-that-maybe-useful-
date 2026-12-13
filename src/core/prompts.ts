import fs from 'node:fs';
import path from 'node:path';
import type { DocumentType } from './schema.js';

const PROMPT_FILES: Record<DocumentType, string> = {
  rirekisho: 'japan_rirekisho.md',
  shokumu_keirekisho: 'japan_shokumu.md',
  iryeokseo: 'korea_iryeokseo.md',
  jagisogaeseo: 'korea_jagisogaeseo.md',
  lebenslauf: 'germany_lebenslauf.md',
  anschreiben: 'germany_anschreiben.md',
  resume: 'english_resume.md',
};

export interface LoadedPrompt {
  version: string;
  text: string;
  filePath: string;
}

export function loadPromptTemplate(docType: DocumentType): LoadedPrompt {
  const filePath = path.resolve('prompts', PROMPT_FILES[docType]);
  if (!fs.existsSync(filePath)) {
    throw new Error(`Missing prompt template for ${docType}: ${filePath}`);
  }
  const text = fs.readFileSync(filePath, 'utf8');
  const match = text.match(/PROMPT_VERSION:\s*([^\s>]+)/i);
  const version = match ? match[1].trim() : `${docType}-v1.0`;
  return { version, text, filePath };
}
