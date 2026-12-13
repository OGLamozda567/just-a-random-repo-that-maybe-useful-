import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import { Packer } from 'docx';
import { chromium } from 'playwright-core';
import { renderEnglishResume, type EnglishResumeContent } from './packs/english.js';
import {
  renderGermanyAnschreiben,
  renderGermanyLebenslauf,
  type AnschreibenContent,
  type LebenslaufContent,
} from './packs/germany.js';
import {
  renderJapanRirekisho,
  renderJapanShokumu,
  type RirekishoContent,
  type ShokumuContent,
} from './packs/japan.js';
import {
  renderKoreaIryeokseo,
  renderKoreaJagisogaeseo,
  type IryeokseoContent,
  type JagisogaeseoContent,
} from './packs/korea.js';
import type { RenderedPackArtifacts } from './packs/types.js';
import type { CanonicalProfile, DocumentType, DraftContentEnvelope } from './schema.js';

const execFileAsync = promisify(execFile);

function findChromiumExecutable(): string {
  const candidates = [
    process.env.CVTOOL_CHROMIUM_PATH,
    '/ms-playwright/chrome-headless-shell-linux64/chrome-headless-shell',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    '/usr/bin/google-chrome',
  ].filter(Boolean) as string[];

  for (const c of candidates) {
    if (fs.existsSync(c)) return c;
  }
  throw new Error(
    `No local Chromium executable found. Checked: ${candidates.join(', ')}`
  );
}

export function buildPackArtifacts(
  profile: CanonicalProfile,
  envelope: DraftContentEnvelope,
  version: number
): RenderedPackArtifacts {
  const docType: DocumentType = envelope.documentType;
  const content = envelope.content;

  switch (docType) {
    case 'rirekisho':
      return renderJapanRirekisho(profile, content as unknown as RirekishoContent, version);
    case 'shokumu_keirekisho':
      return renderJapanShokumu(profile, content as unknown as ShokumuContent, version);
    case 'iryeokseo':
      return renderKoreaIryeokseo(profile, content as unknown as IryeokseoContent, version);
    case 'jagisogaeseo':
      return renderKoreaJagisogaeseo(profile, content as unknown as JagisogaeseoContent, version);
    case 'lebenslauf':
      return renderGermanyLebenslauf(profile, content as unknown as LebenslaufContent, version);
    case 'anschreiben':
      return renderGermanyAnschreiben(profile, content as unknown as AnschreibenContent, version);
    case 'resume':
      return renderEnglishResume(profile, content as unknown as EnglishResumeContent, version);
  }
}

export async function renderHtmlToPdf(
  html: string,
  pdfPath: string,
  pageSize: 'A4' | 'Letter'
): Promise<void> {
  const executablePath = findChromiumExecutable();
  const tmpHtmlPath = `${pdfPath}.render.html`;
  fs.writeFileSync(tmpHtmlPath, html, 'utf8');

  const browser = await chromium.launch({
    executablePath,
    headless: true,
    args: [
      '--no-sandbox',
      '--disable-setuid-sandbox',
      '--disable-dev-shm-usage',
      '--allow-file-access-from-files',
    ],
  });
  try {
    const page = await browser.newPage();
    const { pathToFileURL } = await import('node:url');
    await page.goto(pathToFileURL(path.resolve(tmpHtmlPath)).href, { waitUntil: 'load' });
    await page.evaluate(async () => {
      await document.fonts.ready;
    });
    await page.pdf({
      path: pdfPath,
      format: pageSize === 'Letter' ? 'Letter' : 'A4',
      printBackground: true,
      preferCSSPageSize: true,
    });
  } finally {
    await browser.close();
    if (fs.existsSync(tmpHtmlPath)) {
      fs.unlinkSync(tmpHtmlPath);
    }
  }
}

export async function generatePdfThumbnails(
  pdfPath: string,
  outDir: string,
  prefix: string
): Promise<string[]> {
  fs.mkdirSync(outDir, { recursive: true });
  const pattern = path.join(outDir, `${prefix}_page_%d.png`);
  // Remove stale thumbnails for this prefix first
  for (const f of fs.readdirSync(outDir)) {
    if (f.startsWith(`${prefix}_page_`) && f.endsWith('.png')) {
      fs.unlinkSync(path.join(outDir, f));
    }
  }

  await execFileAsync('gs', [
    '-dNOPAUSE',
    '-dBATCH',
    '-dSAFER',
    '-sDEVICE=png16m',
    '-r130',
    `-sOutputFile=${pattern}`,
    pdfPath,
  ]);

  return fs
    .readdirSync(outDir)
    .filter((f) => f.startsWith(`${prefix}_page_`) && f.endsWith('.png'))
    .sort((a, b) => {
      const na = Number(a.match(/_page_(\d+)\.png$/)?.[1] || 0);
      const nb = Number(b.match(/_page_(\d+)\.png$/)?.[1] || 0);
      return na - nb;
    })
    .map((f) => path.join(outDir, f));
}

export async function renderDocumentVersion(input: {
  profile: CanonicalProfile;
  envelope: DraftContentEnvelope;
  version: number;
  outDir: string;
}): Promise<{
  artifacts: RenderedPackArtifacts;
  htmlPath: string;
  pdfPath: string;
  docxPath: string;
}> {
  fs.mkdirSync(input.outDir, { recursive: true });
  const artifacts = buildPackArtifacts(input.profile, input.envelope, input.version);

  const base = artifacts.expectedFilenameBase;
  const htmlPath = path.join(input.outDir, `${base}.html`);
  const pdfPath = path.join(input.outDir, `${base}.pdf`);
  const docxPath = path.join(input.outDir, `${base}.docx`);

  fs.writeFileSync(htmlPath, artifacts.html, 'utf8');
  await renderHtmlToPdf(artifacts.html, pdfPath, artifacts.pageSize);

  const docxBuffer = await Packer.toBuffer(artifacts.docxDocument);
  fs.writeFileSync(docxPath, docxBuffer);

  return {
    artifacts,
    htmlPath,
    pdfPath,
    docxPath,
  };
}
