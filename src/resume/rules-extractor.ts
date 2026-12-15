import { findResumeLabelKey } from '../domain/field-dictionary.ts';
import type { AwardEntry, CanonicalFieldKey, EducationEntry } from '../domain/types.ts';
import { validateYear } from '../domain/validators.ts';
import type { RawExtraction, ResumeExtractor } from './types.ts';

const DIRECT_CONFIDENCE = 0.95;
const DERIVED_CONFIDENCE = 0.9;
const LIST_CONFIDENCE = 0.92;

interface Candidate {
  key: CanonicalFieldKey;
  value: unknown;
  confidence: number;
  sourceSnippet: string;
  priority: number;
}

function splitListItems(value: string): string[] {
  return value
    .split(/[、,，;；/|]/)
    .map((item) => item.trim())
    .filter((item) => item.length > 0);
}

function cleanLabel(label: string): string {
  return label.replace(/[（(][^）)]*[）)]/g, ' ').trim();
}

function resolveResumeKey(label: string): CanonicalFieldKey | null {
  return findResumeLabelKey(label) ?? findResumeLabelKey(cleanLabel(label));
}

function parseEducationEntry(raw: string): EducationEntry | null {
  let rest = raw.trim();
  if (!rest) return null;

  let startYear: string | null = null;
  let endYear: string | null = null;
  const range = rest.match(
    /((?:19|20)\d{2})\s*(?:[-–—~至到]|to)\s*((?:19|20)\d{2}|present|now|至今|现在)/i,
  );
  if (range) {
    const startCheck = validateYear(range[1] ?? '');
    if (startCheck.ok) startYear = startCheck.value;
    const endRaw = range[2] ?? '';
    if (/^(?:19|20)\d{2}$/.test(endRaw)) {
      const endCheck = validateYear(endRaw);
      if (endCheck.ok) endYear = endCheck.value;
    }
    rest = rest.replace(range[0], ' ').trim();
  } else {
    const single = rest.match(/(?:^|\s)((?:19|20)\d{2})(?:年)?(?=\s|$|[,，|])/);
    if (single) {
      const check = validateYear(single[1] ?? '');
      if (check.ok) startYear = check.value;
      rest = rest.replace(single[1] ?? '', ' ').trim();
    }
  }

  rest = rest.replace(/^[,，|:：\-–—]\s*/, '').trim();

  let school = '';
  let level: string | null = null;
  if (rest.includes('|')) {
    const parts = rest
      .split('|')
      .map((part) => part.trim())
      .filter((part) => part.length > 0);
    school = parts[0] ?? '';
    level = parts[1] ?? null;
  } else {
    const parens = rest.match(/^(.+?)\s*[（(]([^）)]+)[）)]\s*$/);
    if (parens) {
      school = (parens[1] ?? '').replace(/[,，\-–—]\s*$/, '').trim();
      level = (parens[2] ?? '').trim() || null;
    } else {
      school = rest.replace(/[,，\-–—]\s*$/, '').trim();
    }
  }

  if (!school) return null;
  return { school, level, startYear, endYear };
}

function parseAwardEntry(raw: string): AwardEntry | null {
  const text = raw.trim();
  if (!text) return null;
  const withYear = text.match(/^((?:19|20)\d{2})\s*[年,，:：\-–—]?\s*(.+)$/);
  if (withYear) {
    const yearCheck = validateYear(withYear[1] ?? '');
    const title = (withYear[2] ?? '').trim();
    if (title) return { title, year: yearCheck.ok ? yearCheck.value : null };
  }
  return { title: text, year: null };
}

function splitEnglishName(raw: string): { surname: string; given: string } | null {
  const value = raw.trim();
  if (!value) return null;
  if (value.includes(',')) {
    const [surnamePart, givenPart] = value.split(',', 2);
    const surname = (surnamePart ?? '').trim();
    const given = (givenPart ?? '').trim().replace(/\s+/g, ' ');
    if (surname && given) return { surname, given };
  }
  const tokens = value.split(/\s+/).filter(Boolean);
  if (tokens.length < 2) return null;
  const surname = tokens[0] ?? '';
  const given = tokens.slice(1).join(' ');
  return surname && given ? { surname, given } : null;
}

interface ParsedLine {
  label: string;
  value: string;
  snippet: string;
}

function parseLine(rawLine: string): ParsedLine | null {
  const line = rawLine.trim();
  if (!line || line.startsWith('#')) return null;

  if (line.startsWith('|')) {
    const cells = line
      .replace(/^\|/, '')
      .replace(/\|$/, '')
      .split('|')
      .map((cell) => cell.trim());
    if (cells.length >= 2) {
      const label = cells[0] ?? '';
      const value = cells.slice(1).join(' ').trim();
      if (label && value && !/^:?-{2,}:?$/.test(label)) {
        return { label, value, snippet: line };
      }
    }
  }

  const bulletStripped = line.replace(/^[-*•·]\s*/, '');
  const match = bulletStripped.match(/^([^：:]{1,30})[：:]\s*(.+)$/);
  if (!match) return null;
  const label = (match[1] ?? '').trim();
  const value = (match[2] ?? '').trim();
  if (!label || !value) return null;
  return { label, value, snippet: line };
}

export function extractByRules(text: string): RawExtraction[] {
  const scalars = new Map<CanonicalFieldKey, Candidate>();
  const languages: string[] = [];
  const education: EducationEntry[] = [];
  const awards: AwardEntry[] = [];
  let listSnippet = { languages: '', education: '', awards: '' };

  const offerScalar = (candidate: Candidate): void => {
    const existing = scalars.get(candidate.key);
    if (!existing || candidate.priority > existing.priority || (candidate.priority === existing.priority && candidate.confidence > existing.confidence)) {
      scalars.set(candidate.key, candidate);
    }
  };

  for (const rawLine of text.split(/\r?\n/)) {
    const parsed = parseLine(rawLine);
    if (!parsed) continue;
    const key = resolveResumeKey(parsed.label);
    if (!key) continue;

    if (key === 'languages') {
      const items = splitListItems(parsed.value);
      if (items.length > 0) {
        languages.push(...items);
        if (!listSnippet.languages) listSnippet.languages = parsed.snippet;
      }
      continue;
    }
    if (key === 'educationHistory') {
      const entries = parsed.value
        .split(/[；;]/)
        .map((entry) => parseEducationEntry(entry))
        .filter((entry): entry is EducationEntry => entry !== null);
      if (entries.length > 0) {
        education.push(...entries);
        if (!listSnippet.education) listSnippet.education = parsed.snippet;
      }
      continue;
    }
    if (key === 'awards') {
      const entries = parsed.value
        .split(/[；;]/)
        .map((entry) => parseAwardEntry(entry))
        .filter((entry): entry is AwardEntry => entry !== null);
      if (entries.length > 0) {
        awards.push(...entries);
        if (!listSnippet.awards) listSnippet.awards = parsed.snippet;
      }
      continue;
    }

    offerScalar({
      key,
      value: parsed.value,
      confidence: DIRECT_CONFIDENCE,
      sourceSnippet: parsed.snippet,
      priority: 2,
    });

    if (key === 'fullNameEn') {
      const split = splitEnglishName(parsed.value);
      if (split) {
        offerScalar({
          key: 'surnameEn',
          value: split.surname,
          confidence: DERIVED_CONFIDENCE,
          sourceSnippet: parsed.snippet,
          priority: 1,
        });
        offerScalar({
          key: 'givenNameEn',
          value: split.given,
          confidence: DERIVED_CONFIDENCE,
          sourceSnippet: parsed.snippet,
          priority: 1,
        });
      }
    }
  }

  const items: RawExtraction[] = [];
  for (const candidate of scalars.values()) {
    items.push({
      key: candidate.key,
      value: candidate.value,
      confidence: candidate.confidence,
      sourceSnippet: candidate.sourceSnippet,
    });
  }
  if (languages.length > 0) {
    items.push({
      key: 'languages',
      value: languages,
      confidence: LIST_CONFIDENCE,
      sourceSnippet: listSnippet.languages,
    });
  }
  if (education.length > 0) {
    items.push({
      key: 'educationHistory',
      value: education,
      confidence: LIST_CONFIDENCE,
      sourceSnippet: listSnippet.education,
    });
  }
  if (awards.length > 0) {
    items.push({
      key: 'awards',
      value: awards,
      confidence: LIST_CONFIDENCE,
      sourceSnippet: listSnippet.awards,
    });
  }
  return items;
}

export function createRulesExtractor(): ResumeExtractor {
  return {
    parser: 'rules',
    extract: async (text: string) => extractByRules(text),
  };
}
