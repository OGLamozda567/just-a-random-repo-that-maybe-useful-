import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

function loadFontsourceCss(pkgName: string, cssFile: string): string {
  const pkgDir = path.resolve('node_modules', '@fontsource', pkgName);
  const cssPath = path.join(pkgDir, cssFile);
  if (!fs.existsSync(cssPath)) {
    return '';
  }
  const raw = fs.readFileSync(cssPath, 'utf8');
  // Rewrite relative ./files/... URLs to absolute file:// URLs so Chromium loads them 100% offline
  return raw.replace(/url\(\.\/files\/([^)]+)\)/g, (_m, filename: string) => {
    const fileUrl = pathToFileURL(path.join(pkgDir, 'files', filename)).href;
    return `url("${fileUrl}")`;
  });
}

let cachedFontCss: Record<string, string> = {};

export function getOfflineFontCss(family: 'japan' | 'korea' | 'latin'): string {
  if (cachedFontCss[family]) return cachedFontCss[family];

  let css = '';
  if (family === 'japan') {
    css = [
      loadFontsourceCss('noto-sans-jp', '400.css'),
      loadFontsourceCss('noto-sans-jp', '700.css'),
      loadFontsourceCss('noto-sans', '400.css'),
      loadFontsourceCss('noto-sans', '700.css'),
    ].join('\n');
  } else if (family === 'korea') {
    css = [
      loadFontsourceCss('noto-sans-kr', '400.css'),
      loadFontsourceCss('noto-sans-kr', '700.css'),
      loadFontsourceCss('noto-sans', '400.css'),
      loadFontsourceCss('noto-sans', '700.css'),
    ].join('\n');
  } else {
    css = [
      loadFontsourceCss('noto-sans', '400.css'),
      loadFontsourceCss('noto-sans', '400-italic.css'),
      loadFontsourceCss('noto-sans', '700.css'),
      loadFontsourceCss('noto-sans', '700-italic.css'),
    ].join('\n');
  }

  cachedFontCss[family] = css;
  return css;
}

export function imageFileToDataUri(filePath?: string): string | null {
  if (!filePath || !fs.existsSync(filePath)) return null;
  const ext = path.extname(filePath).toLowerCase();
  const mime = ext === '.png' ? 'image/png' : 'image/jpeg';
  const b64 = fs.readFileSync(filePath).toString('base64');
  return `data:${mime};base64,${b64}`;
}

export function escapeHtml(str: unknown): string {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}
