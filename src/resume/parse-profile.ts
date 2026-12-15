import { getFieldDefinition } from '../domain/field-dictionary.ts';
import { createEmptyProfile } from '../domain/profile.ts';
import {
  CANONICAL_FIELD_KEYS,
  type ApplicantProfile,
  type AwardEntry,
  type CanonicalFieldKey,
  type EducationEntry,
  type ProfileField,
} from '../domain/types.ts';
import { normalizeNationality } from '../domain/nationalities.ts';
import { normalizeWhitespace, validateByType, validateYear } from '../domain/validators.ts';
import type {
  RawExtraction,
  ResumeExtractor,
  ResumeParseIssue,
  ResumeParseResult,
  ResumeParserKind,
} from './types.ts';

export const LOW_CONFIDENCE_THRESHOLD = 0.6;
export const AUTO_OK_THRESHOLD = 0.9;

const CANONICAL_KEY_SET = new Set<string>(CANONICAL_FIELD_KEYS);
const LIST_KEY_SET = new Set<string>(['languages', 'educationHistory', 'awards']);

function normalizeForGrounding(value: string): string {
  return value.normalize('NFKC').toLowerCase().replace(/\s+/g, ' ').trim();
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function clampConfidence(raw: unknown): number {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return 0.5;
  return Math.min(1, Math.max(0, raw));
}

type ValueResult = { ok: true; value: unknown } | { ok: false; reason: string };

function normalizeScalarValue(key: CanonicalFieldKey, valueType: string, raw: unknown): ValueResult {
  let candidate: string;
  if (typeof raw === 'string') {
    candidate = raw;
  } else if (typeof raw === 'number' && Number.isFinite(raw)) {
    candidate = String(raw);
  } else {
    return { ok: false, reason: '值必须是文本' };
  }
  const validation = validateByType(
    valueType as Parameters<typeof validateByType>[0],
    candidate,
  );
  if (!validation.ok) return { ok: false, reason: validation.reason };
  if (key === 'nationality') {
    return { ok: true, value: normalizeNationality(validation.value) };
  }
  return { ok: true, value: validation.value };
}

function parseOptionalYear(raw: unknown): { year: string | null; invalid: boolean } {
  if (raw === null || raw === undefined || raw === '') return { year: null, invalid: false };
  const text = typeof raw === 'number' ? String(raw) : raw;
  if (typeof text !== 'string') return { year: null, invalid: true };
  const validation = validateYear(text);
  if (!validation.ok) return { year: null, invalid: true };
  return { year: validation.value, invalid: false };
}

function normalizeLanguages(raw: unknown): ValueResult {
  let items: string[] = [];
  if (Array.isArray(raw)) {
    items = raw.filter((item): item is string => typeof item === 'string');
  } else if (typeof raw === 'string') {
    items = raw.split(/[、,，;；/|]/);
  }
  const cleaned = [...new Set(items.map(normalizeWhitespace).filter((item) => item.length > 0))];
  if (cleaned.length === 0) return { ok: false, reason: '语言列表不能为空' };
  return { ok: true, value: cleaned };
}

function normalizeEducationHistory(raw: unknown): ValueResult {
  if (!Array.isArray(raw)) return { ok: false, reason: '教育经历必须是数组' };
  const entries: EducationEntry[] = [];
  for (const item of raw) {
    if (!isRecord(item)) continue;
    const school = typeof item.school === 'string' ? normalizeWhitespace(item.school) : '';
    if (!school) continue;
    const level = typeof item.level === 'string' ? normalizeWhitespace(item.level) : '';
    const start = parseOptionalYear(item.startYear);
    const end = parseOptionalYear(item.endYear);
    entries.push({
      school,
      level: level || null,
      startYear: start.year,
      endYear: end.year,
    });
  }
  if (entries.length === 0) return { ok: false, reason: '教育经历没有有效条目' };
  return { ok: true, value: entries };
}

function normalizeAwards(raw: unknown): ValueResult {
  if (!Array.isArray(raw)) return { ok: false, reason: '奖项必须是数组' };
  const entries: AwardEntry[] = [];
  for (const item of raw) {
    if (!isRecord(item)) continue;
    const title = typeof item.title === 'string' ? normalizeWhitespace(item.title) : '';
    if (!title) continue;
    const year = parseOptionalYear(item.year);
    entries.push({ title, year: year.year });
  }
  if (entries.length === 0) return { ok: false, reason: '奖项没有有效条目' };
  return { ok: true, value: entries };
}

function normalizeListValue(key: string, raw: unknown): ValueResult {
  if (key === 'languages') return normalizeLanguages(raw);
  if (key === 'educationHistory') return normalizeEducationHistory(raw);
  return normalizeAwards(raw);
}

export interface ParseProfileOptions {
  parser?: ResumeParserKind;
  fileName?: string | null;
  parsedAt?: string;
}

export function parseResumeItems(
  resumeText: string,
  rawItems: readonly RawExtraction[],
  options: ParseProfileOptions = {},
): ResumeParseResult {
  const parser: ResumeParserKind = options.parser ?? 'rules';
  const groundingHaystack = normalizeForGrounding(resumeText);
  const issues: ResumeParseIssue[] = [];
  const fields = new Map<CanonicalFieldKey, ProfileField<unknown>>();
  const order = new Map<string, number>();

  rawItems.forEach((item, index) => {
    const rawKey = typeof item.key === 'string' ? item.key.trim() : '';
    if (!CANONICAL_KEY_SET.has(rawKey)) {
      issues.push({
        key: rawKey || null,
        kind: 'unknown-key',
        message: `未知字段 ${rawKey || '(空)'}，已忽略`,
      });
      return;
    }
    const key = rawKey as CanonicalFieldKey;
    const definition = getFieldDefinition(key);

    const snippet = typeof item.sourceSnippet === 'string' ? item.sourceSnippet.trim() : '';
    if (!snippet) {
      issues.push({ key, kind: 'missing-snippet', message: `${definition.labelZh} 缺少来源片段，已丢弃` });
      return;
    }
    if (!groundingHaystack.includes(normalizeForGrounding(snippet))) {
      issues.push({
        key,
        kind: 'ungrounded',
        message: `${definition.labelZh} 的来源片段未在简历原文中出现，已丢弃`,
      });
      return;
    }

    const confidence = clampConfidence(item.confidence);
    if (confidence < LOW_CONFIDENCE_THRESHOLD) {
      issues.push({
        key,
        kind: 'low-confidence',
        message: `${definition.labelZh} 置信度 ${confidence.toFixed(2)} 低于 ${LOW_CONFIDENCE_THRESHOLD}，留空待人工确认`,
      });
      offerField(fields, order, key, index, {
        value: null,
        confidence,
        sourceSnippet: snippet,
        status: 'needs_review',
        updatedBy: 'parser',
      });
      return;
    }

    const normalized = LIST_KEY_SET.has(key)
      ? normalizeListValue(key, item.value)
      : normalizeScalarValue(key, definition.valueType, item.value);
    if (!normalized.ok) {
      issues.push({
        key,
        kind: 'invalid',
        message: `${definition.labelZh} 校验失败：${normalized.reason}，留空待人工确认`,
      });
      offerField(fields, order, key, index, {
        value: null,
        confidence,
        sourceSnippet: snippet,
        status: 'needs_review',
        updatedBy: 'parser',
      });
      return;
    }

    offerField(fields, order, key, index, {
      value: normalized.value,
      confidence,
      sourceSnippet: snippet,
      status: confidence >= AUTO_OK_THRESHOLD ? 'ok' : 'needs_review',
      updatedBy: 'parser',
    });
  });

  const profile = createEmptyProfile(
    options.fileName ?? null,
    options.parsedAt ?? new Date().toISOString(),
    parser,
  );
  const orderedKeys = [...fields.keys()].sort(
    (a, b) => (order.get(a) ?? 0) - (order.get(b) ?? 0) || a.localeCompare(b),
  );
  const profileFields = profile.fields as Record<string, ProfileField<unknown>>;
  for (const key of orderedKeys) {
    const field = fields.get(key);
    if (field) profileFields[key] = field;
  }

  return { profile, issues, extractedCount: rawItems.length };
}

function offerField(
  fields: Map<CanonicalFieldKey, ProfileField<unknown>>,
  order: Map<string, number>,
  key: CanonicalFieldKey,
  index: number,
  candidate: ProfileField<unknown>,
): void {
  const existing = fields.get(key);
  if (!existing) {
    fields.set(key, candidate);
    order.set(key, index);
    return;
  }
  const existingHasValue = existing.value !== null;
  const candidateHasValue = candidate.value !== null;
  if (candidateHasValue && !existingHasValue) {
    fields.set(key, candidate);
    order.set(key, index);
    return;
  }
  if (candidateHasValue && existingHasValue && candidate.confidence > existing.confidence) {
    fields.set(key, candidate);
  }
}

export async function extractResumeProfile(
  resumeText: string,
  extractor: ResumeExtractor,
  options: Omit<ParseProfileOptions, 'parser'> = {},
): Promise<ResumeParseResult> {
  const rawItems = await extractor.extract(resumeText);
  return parseResumeItems(resumeText, rawItems, { ...options, parser: extractor.parser });
}
