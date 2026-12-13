import type { CountryCode, TimelineIssue } from './schema.js';

export interface ParsedYearMonth {
  year: number;
  month: number; // 1-12
  isPresent?: boolean;
  raw: string;
}

const INDONESIAN_MONTHS: Record<string, number> = {
  januari: 1, jan: 1,
  februari: 2, feb: 2, pebruari: 2,
  maret: 3, mar: 3,
  april: 4, apr: 4,
  mei: 5,
  juni: 6, jun: 6,
  juli: 7, jul: 7,
  agustus: 8, agu: 8, ags: 8, aug: 8,
  september: 9, sep: 9, sept: 9,
  oktober: 10, okt: 10, oct: 10,
  november: 11, nov: 11, nopember: 11,
  desember: 12, des: 12, dec: 12,
};

const ENGLISH_MONTHS_SHORT = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
];

export function parseYearMonth(input?: string): ParsedYearMonth | null {
  if (!input) return null;
  const trimmed = input.trim();
  if (!trimmed) return null;

  if (/^(present|sekarang|saat ini|now|current|ongoing|現在|현재|heute)$/i.test(trimmed)) {
    const now = new Date();
    return {
      year: now.getFullYear(),
      month: now.getMonth() + 1,
      isPresent: true,
      raw: trimmed,
    };
  }

  // YYYY-MM or YYYY-MM-DD or YYYY/MM or YYYY.MM
  const isoMatch = trimmed.match(/^(\d{4})[-/.](\d{1,2})(?:[-/.](\d{1,2}))?$/);
  if (isoMatch) {
    const year = Number(isoMatch[1]);
    const month = Number(isoMatch[2]);
    if (month >= 1 && month <= 12) {
      return { year, month, raw: trimmed };
    }
  }

  // MM/YYYY or MM-YYYY
  const slashMatch = trimmed.match(/^(\d{1,2})[-/.](\d{4})$/);
  if (slashMatch) {
    const month = Number(slashMatch[1]);
    const year = Number(slashMatch[2]);
    if (month >= 1 && month <= 12) {
      return { year, month, raw: trimmed };
    }
  }

  // Japanese YYYY年M月
  const jpMatch = trimmed.match(/^(\d{4})年(\d{1,2})月$/);
  if (jpMatch) {
    const year = Number(jpMatch[1]);
    const month = Number(jpMatch[2]);
    if (month >= 1 && month <= 12) {
      return { year, month, raw: trimmed };
    }
  }

  // Month name + YYYY (Indonesian or English)
  const wordMatch = trimmed.toLowerCase().match(/^([a-z]+)\s+(\d{4})$/);
  if (wordMatch) {
    const m = INDONESIAN_MONTHS[wordMatch[1]] ??
      (ENGLISH_MONTHS_SHORT.findIndex((s) => s.toLowerCase() === wordMatch[1].slice(0, 3)) + 1 || 0);
    const year = Number(wordMatch[2]);
    if (m >= 1 && m <= 12) {
      return { year, month: m, raw: trimmed };
    }
  }

  // YYYY only — cannot invent month, return null for strict YYYY-MM check
  return null;
}

export function extractYearOnly(input?: string): number | null {
  if (!input) return null;
  const match = input.trim().match(/^(\d{4})$/);
  return match ? Number(match[1]) : null;
}

export function toMonthIndex(ym: ParsedYearMonth): number {
  return ym.year * 12 + (ym.month - 1);
}

/**
 * Exact age calculation as of referenceDate (Japanese MHLW rule: age increments on birthday).
 */
export function calculateAge(dobIso: string, referenceDateIso?: string): number {
  const dobMatch = dobIso.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!dobMatch) {
    throw new Error(`Invalid ISO date of birth: ${dobIso}`);
  }
  const birthYear = Number(dobMatch[1]);
  const birthMonth = Number(dobMatch[2]);
  const birthDay = Number(dobMatch[3]);

  let refYear: number;
  let refMonth: number;
  let refDay: number;

  if (referenceDateIso) {
    const refMatch = referenceDateIso.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!refMatch) {
      throw new Error(`Invalid reference date: ${referenceDateIso}`);
    }
    refYear = Number(refMatch[1]);
    refMonth = Number(refMatch[2]);
    refDay = Number(refMatch[3]);
  } else {
    const now = new Date();
    refYear = now.getFullYear();
    refMonth = now.getMonth() + 1;
    refDay = now.getDate();
  }

  let age = refYear - birthYear;
  if (refMonth < birthMonth || (refMonth === birthMonth && refDay < birthDay)) {
    age -= 1;
  }
  return age;
}

export function formatDateForCountry(
  input: string | undefined,
  country: CountryCode,
  options?: { presentLabel?: string }
): string {
  if (!input) return '';
  const parsed = parseYearMonth(input);
  if (!parsed) {
    const yearOnly = extractYearOnly(input);
    if (yearOnly) {
      if (country === 'japan') return `${yearOnly}年`;
      return String(yearOnly);
    }
    return input;
  }

  if (parsed.isPresent) {
    if (options?.presentLabel) return options.presentLabel;
    switch (country) {
      case 'japan':
        return '現在';
      case 'korea':
        return '현재';
      case 'germany':
        return 'heute';
      case 'english':
        return 'Present';
    }
  }

  const mm = String(parsed.month).padStart(2, '0');
  switch (country) {
    case 'japan':
      return `${parsed.year}年${parsed.month}月`;
    case 'korea':
      return `${parsed.year}.${mm}`;
    case 'germany':
      return `${mm}/${parsed.year}`;
    case 'english':
      return `${ENGLISH_MONTHS_SHORT[parsed.month - 1]} ${parsed.year}`;
  }
}

export function formatFullDateForCountry(isoDate: string, country: CountryCode): string {
  const m = isoDate.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return isoDate;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  const mm = String(month).padStart(2, '0');
  const dd = String(day).padStart(2, '0');

  switch (country) {
    case 'japan':
      return `${year}年${month}月${day}日`;
    case 'korea':
      return `${year}.${mm}.${dd}`;
    case 'germany':
      return `${dd}.${mm}.${year}`;
    case 'english':
      return `${ENGLISH_MONTHS_SHORT[month - 1]} ${day}, ${year}`;
  }
}

export interface TimelineItem {
  label: string;
  startDate?: string;
  endDate?: string;
}

export function auditTimeline(
  items: TimelineItem[],
  section: 'education' | 'work',
  country: CountryCode,
  dobIso?: string
): TimelineIssue[] {
  const issues: TimelineIssue[] = [];
  const expectedOrder = country === 'japan' ? 'oldest_first' : 'newest_first';

  const parsedItems = items.map((item) => ({
    item,
    start: parseYearMonth(item.startDate),
    end: parseYearMonth(item.endDate),
  }));

  const dobYear = dobIso ? Number(dobIso.slice(0, 4)) : null;

  for (const { item, start, end } of parsedItems) {
    if (!start) {
      issues.push({
        section,
        type: 'missing_date',
        severity: 'warning',
        message: `${section} entry "${item.label}" is missing a valid start month/year (${item.startDate ?? 'empty'}).`,
        entries: [item.label],
      });
    }
    if (!item.endDate || (!end && !extractYearOnly(item.endDate))) {
      issues.push({
        section,
        type: 'missing_date',
        severity: 'warning',
        message: `${section} entry "${item.label}" is missing a valid end month/year (${item.endDate ?? 'empty'}).`,
        entries: [item.label],
      });
    }
    if (start && end && toMonthIndex(end) < toMonthIndex(start)) {
      issues.push({
        section,
        type: 'order',
        severity: 'error',
        message: `${section} entry "${item.label}" has endDate (${item.endDate}) earlier than startDate (${item.startDate}).`,
        entries: [item.label],
      });
    }
    if (dobYear && start && start.year < dobYear + 5) {
      issues.push({
        section,
        type: 'age_mismatch',
        severity: 'error',
        message: `${section} entry "${item.label}" starts in ${start.year}, which conflicts with birth year ${dobYear}.`,
        entries: [item.label],
      });
    }
  }

  // Check ordering if entries have valid start dates
  for (let i = 1; i < parsedItems.length; i++) {
    const prev = parsedItems[i - 1];
    const curr = parsedItems[i];
    if (!prev.start || !curr.start) continue;
    const prevIdx = toMonthIndex(prev.start);
    const currIdx = toMonthIndex(curr.start);

    if (expectedOrder === 'oldest_first' && currIdx < prevIdx) {
      issues.push({
        section,
        type: 'order',
        severity: 'warning',
        message: `Japan pack expects oldest-first order in ${section}, but "${curr.item.label}" (${curr.item.startDate}) appears after "${prev.item.label}" (${prev.item.startDate}).`,
        entries: [prev.item.label, curr.item.label],
      });
    }
    if (expectedOrder === 'newest_first' && currIdx > prevIdx) {
      issues.push({
        section,
        type: 'order',
        severity: 'warning',
        message: `${country} pack expects reverse-chronological (newest-first) order in ${section}, but "${curr.item.label}" (${curr.item.startDate}) appears after "${prev.item.label}" (${prev.item.startDate}).`,
        entries: [prev.item.label, curr.item.label],
      });
    }
  }

  // Check gaps & overlaps in work history sorted chronologically
  if (section === 'work') {
    const validChrono = parsedItems
      .filter((x) => x.start && x.end)
      .sort((a, b) => toMonthIndex(a.start!) - toMonthIndex(b.start!));

    for (let i = 1; i < validChrono.length; i++) {
      const prev = validChrono[i - 1];
      const curr = validChrono[i];
      const prevEndIdx = toMonthIndex(prev.end!);
      const currStartIdx = toMonthIndex(curr.start!);

      const gapMonths = currStartIdx - prevEndIdx;
      if (gapMonths > 3) {
        issues.push({
          section: 'work',
          type: 'gap',
          severity: 'warning',
          message: `Unexplained work timeline gap of ${gapMonths} months between "${prev.item.label}" (ended ${prev.item.endDate}) and "${curr.item.label}" (started ${curr.item.startDate}).`,
          entries: [prev.item.label, curr.item.label],
        });
      } else if (currStartIdx < prevEndIdx) {
        issues.push({
          section: 'work',
          type: 'overlap',
          severity: 'warning',
          message: `Work timeline overlap between "${prev.item.label}" (${prev.item.startDate}–${prev.item.endDate}) and "${curr.item.label}" (${curr.item.startDate}–${curr.item.endDate}).`,
          entries: [prev.item.label, curr.item.label],
        });
      }
    }
  }

  return issues;
}
