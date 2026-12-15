import type { SiteAdapter } from '../adapters/types.ts';
import { getFieldDefinition, matchLabelToFields, normalizeLabel } from '../domain/field-dictionary.ts';
import type {
  ApplicantProfile,
  AwardEntry,
  CanonicalFieldKey,
  EducationEntry,
  FieldValue,
  ProfileFieldStatus,
} from '../domain/types.ts';
import { normalizeWhitespace, validateDate, validateEmail, validatePhone } from '../domain/validators.ts';
import type {
  FieldMatch,
  FillAction,
  FillPlan,
  FormField,
  FormFieldOption,
  MatchResult,
  MatchSummary,
} from './types.ts';

const HOME_PHONE_PATTERN =
  /home\s*(?:telephone|phone|tel)|住宅電話|住宅电话|家居電話|家居电话|晚間電話|晚间电话/;
const HKID_NAME_PATTERN =
  /name as shown on (?:the )?hkid|name on hkid|name as per hkid|身份證上的姓名|身份证上的姓名|香港身份證姓名|香港身份证姓名/;

const GENDER_ALIASES: Record<string, 'Female' | 'Male'> = {
  female: 'Female',
  f: 'Female',
  女: 'Female',
  女性: 'Female',
  girl: 'Female',
  male: 'Male',
  m: 'Male',
  男: 'Male',
  男性: 'Male',
  boy: 'Male',
};

function optionKey(text: string): string {
  return normalizeLabel(text);
}

function genderOf(text: string): 'Female' | 'Male' | null {
  return GENDER_ALIASES[optionKey(text)] ?? null;
}

function matchesAdapterRule(
  rule: { label?: RegExp; name?: RegExp; elementId?: RegExp },
  field: FormField,
): boolean {
  let tested = false;
  if (rule.label) {
    tested = true;
    if (!rule.label.test(field.label)) return false;
  }
  if (rule.name) {
    tested = true;
    if (!rule.name.test(field.name)) return false;
  }
  if (rule.elementId) {
    tested = true;
    if (!rule.elementId.test(field.elementId)) return false;
  }
  return tested;
}

interface ProfileLookup {
  value: FieldValue;
  profileStatus: ProfileFieldStatus;
}

function lookupProfileValue(profile: ApplicantProfile, key: CanonicalFieldKey): ProfileLookup | null {
  const field = profile.fields[key];
  if (field && field.value !== null) {
    return { value: field.value, profileStatus: field.status };
  }
  if (key === 'fullNameEn') {
    const surname = profile.fields.surnameEn;
    const given = profile.fields.givenNameEn;
    if (
      surname?.value &&
      given?.value &&
      typeof surname.value === 'string' &&
      typeof given.value === 'string'
    ) {
      const profileStatus: ProfileFieldStatus =
        surname.status === 'ok' && given.status === 'ok' ? 'ok' : 'needs_review';
      return {
        value: `${surname.value} ${given.value}`,
        profileStatus,
      };
    }
  }
  return null;
}

function formatValueForField(field: FormField, key: CanonicalFieldKey, value: FieldValue): string | null {
  if (typeof value === 'string') return value;
  const multiline = field.kind === 'textarea';
  const separator = multiline ? '\n' : '; ';
  if (key === 'languages' && Array.isArray(value)) {
    return (value as string[]).join(multiline ? '\n' : ', ');
  }
  if (key === 'educationHistory' && Array.isArray(value)) {
    return (value as EducationEntry[])
      .map((entry) => {
        const years =
          entry.startYear || entry.endYear ? ` (${entry.startYear ?? '?'}-${entry.endYear ?? '?'})` : '';
        const level = entry.level ? ` - ${entry.level}` : '';
        return `${entry.school}${level}${years}`;
      })
      .join(separator);
  }
  if (key === 'awards' && Array.isArray(value)) {
    return (value as AwardEntry[])
      .map((award) => `${award.title}${award.year ? ` (${award.year})` : ''}`)
      .join(separator);
  }
  return null;
}

type OptionResolution =
  | { ok: true; value: string; semantic: boolean }
  | { ok: false; reason: string };

function resolveOption(field: FormField, key: CanonicalFieldKey, formatted: string): OptionResolution {
  const target = optionKey(formatted);
  const exact = new Map<string, FormFieldOption>();
  for (const option of field.options) {
    if (optionKey(option.value) === target || optionKey(option.label) === target) {
      exact.set(optionKey(option.value), option);
    }
  }
  if (exact.size === 1) {
    const option = [...exact.values()][0]!;
    return { ok: true, value: option.value, semantic: false };
  }
  if (exact.size > 1) {
    return { ok: false, reason: `多个选项与「${formatted}」匹配，无法确定` };
  }

  if (key === 'gender') {
    const targetGender = genderOf(formatted);
    if (targetGender) {
      const semantic = new Map<string, FormFieldOption>();
      for (const option of field.options) {
        if (genderOf(option.value) === targetGender || genderOf(option.label) === targetGender) {
          semantic.set(optionKey(option.value), option);
        }
      }
      if (semantic.size === 1) {
        const option = [...semantic.values()][0]!;
        return { ok: true, value: option.value, semantic: true };
      }
      if (semantic.size > 1) {
        return { ok: false, reason: `多个选项与性别「${formatted}」匹配，无法确定` };
      }
    }
  }

  return { ok: false, reason: `选项中没有与「${formatted}」匹配的选项` };
}

type Compatibility =
  | { ok: true; target: string; semantic: boolean }
  | { ok: false; reason: string };

function checkCompatibility(field: FormField, key: CanonicalFieldKey, value: FieldValue): Compatibility {
  const formatted = formatValueForField(field, key, value);
  if (formatted === null || formatted.trim() === '') {
    return { ok: false, reason: '值无法转换为可填写文本' };
  }
  if (field.kind === 'email') {
    const check = validateEmail(formatted);
    if (!check.ok) return { ok: false, reason: '字段类型为邮箱，与档案字段不匹配' };
    return { ok: true, target: check.value, semantic: false };
  }
  if (field.kind === 'tel') {
    const check = validatePhone(formatted);
    if (!check.ok) return { ok: false, reason: '字段类型为电话，与档案字段不匹配' };
    return { ok: true, target: check.value, semantic: false };
  }
  if (field.kind === 'date') {
    const check = validateDate(formatted);
    if (!check.ok) return { ok: false, reason: '字段类型为日期，与档案字段不匹配' };
    return { ok: true, target: check.value, semantic: false };
  }
  if (field.kind === 'number') {
    if (!/^[+-]?\d+(?:\.\d+)?$/.test(formatted.trim())) {
      return { ok: false, reason: '字段类型为数字，与档案字段不匹配' };
    }
    return { ok: true, target: formatted.trim(), semantic: false };
  }
  if (field.kind === 'select' || field.kind === 'radio') {
    const option = resolveOption(field, key, formatted);
    if (!option.ok) return option;
    return { ok: true, target: option.value, semantic: option.semantic };
  }
  if (field.kind === 'unknown') {
    return { ok: false, reason: '不支持的控件类型，未填写' };
  }
  return { ok: true, target: formatted, semantic: false };
}

interface Candidate {
  key: CanonicalFieldKey;
  confidence: number;
  forceStatus: 'auto' | 'confirm';
  source: 'adapter' | 'candidate' | 'dictionary';
  note: string;
  candidates: CanonicalFieldKey[];
}

function emptyMatch(field: FormField, status: FieldMatch['status'], reason: string): FieldMatch {
  return {
    fieldId: field.id,
    label: field.label,
    kind: field.kind,
    status,
    key: null,
    candidates: [],
    value: null,
    fillValue: null,
    confidence: 0,
    reason,
    profileStatus: null,
    hasExistingValue: field.hasValue,
  };
}

export function matchField(
  field: FormField,
  profile: ApplicantProfile,
  adapter: SiteAdapter | null = null,
): FieldMatch {
  if (adapter) {
    for (const ignore of adapter.ignore) {
      if (matchesAdapterRule(ignore, field)) {
        return {
          ...emptyMatch(field, 'skipped', ignore.note ?? `站点适配器「${adapter.name}」跳过该字段`),
          confidence: 0,
        };
      }
    }
    for (const rule of adapter.rules) {
      if (!matchesAdapterRule(rule.match, field)) continue;
      if (rule.status === 'skip' || !rule.key) {
        return emptyMatch(field, 'skipped', rule.note ?? `站点适配器「${adapter.name}」跳过该字段`);
      }
      const candidate: Candidate = {
        key: rule.key,
        confidence: 0.98,
        forceStatus: rule.status === 'confirm' ? 'confirm' : 'auto',
        source: 'adapter',
        note: rule.note ?? `站点适配器命中：${rule.id}`,
        candidates: [rule.key],
      };
      return finalizeCandidate(field, profile, candidate);
    }
  }

  if (field.kind === 'checkbox') {
    return emptyMatch(field, 'skipped', '复选框默认不自动勾选');
  }

  if (field.labelStrength === 'none' || !field.label.trim()) {
    return emptyMatch(field, 'unmatched', '缺少可识别的字段标签');
  }

  const normalized = normalizeLabel(field.label);

  if (HKID_NAME_PATTERN.test(normalized)) {
    const hasEnglish = lookupProfileValue(profile, 'fullNameEn') !== null;
    const hasChinese = lookupProfileValue(profile, 'studentNameZh') !== null;
    const key: CanonicalFieldKey = hasEnglish || !hasChinese ? 'fullNameEn' : 'studentNameZh';
    return finalizeCandidate(field, profile, {
      key,
      confidence: 0.7,
      forceStatus: 'confirm',
      source: 'candidate',
      note: '该字段要求填写与香港身份证一致的姓名，请确认语言与拼写',
      candidates: [key],
    });
  }

  if (HOME_PHONE_PATTERN.test(normalized)) {
    return finalizeCandidate(field, profile, {
      key: 'phone',
      confidence: 0.7,
      forceStatus: 'confirm',
      source: 'candidate',
      note: '疑似住宅/晚间电话，与联络电话可能不同，请确认',
      candidates: ['phone'],
    });
  }

  const ranked = matchLabelToFields(field.label);
  if (ranked.length === 0 || (ranked[0]?.score ?? 0) < 0.85) {
    return emptyMatch(field, 'unmatched', `标签「${field.label}」未匹配到档案字段`);
  }

  const topScore = ranked[0]!.score;
  const topTies = ranked.filter((item) => Math.abs(item.score - topScore) < 0.001);
  if (topTies.length > 1) {
    const tieKeys = topTies.map((item) => item.key);
    const labels = tieKeys.map((key) => `「${getFieldDefinition(key).labelZh}」`).join('、');
    return {
      fieldId: field.id,
      label: field.label,
      kind: field.kind,
      status: 'ambiguous',
      key: null,
      candidates: tieKeys,
      value: null,
      fillValue: null,
      confidence: topScore,
      reason: `标签同时匹配多个字段：${labels}，请手动选择，不会自动填写`,
      profileStatus: null,
      hasExistingValue: field.hasValue,
    };
  }

  const top = ranked[0]!;
  const weak = field.labelStrength !== 'strong';
  return finalizeCandidate(field, profile, {
    key: top.key,
    confidence: weak ? Math.min(top.score, 0.6) : top.score,
    forceStatus: weak ? 'confirm' : 'auto',
    source: 'dictionary',
    note: weak
      ? `标签来自 ${field.labelSource} 弱提示，请确认`
      : `标签匹配「${getFieldDefinition(top.key).labelZh}」（${top.score === 1 ? '精确' : '包含'}）`,
    candidates: ranked.map((item) => item.key),
  });
}

function finalizeCandidate(field: FormField, profile: ApplicantProfile, candidate: Candidate): FieldMatch {
  const definition = getFieldDefinition(candidate.key);
  const lookup = lookupProfileValue(profile, candidate.key);
  const base = {
    fieldId: field.id,
    label: field.label,
    kind: field.kind,
    key: candidate.key,
    candidates: candidate.candidates,
    hasExistingValue: field.hasValue,
  };

  if (!lookup) {
    return {
      ...base,
      status: 'unmatched',
      value: null,
      fillValue: null,
      confidence: candidate.confidence,
      reason: `档案中缺少「${definition.labelZh}」`,
      profileStatus: null,
    };
  }

  const compatibility = checkCompatibility(field, candidate.key, lookup.value);
  if (!compatibility.ok) {
    return {
      ...base,
      status: 'unmatched',
      value: lookup.value,
      fillValue: null,
      confidence: candidate.confidence,
      reason: compatibility.reason,
      profileStatus: lookup.profileStatus,
    };
  }

  let status: 'auto' | 'confirm' = candidate.forceStatus;
  const reasons: string[] = [candidate.note];
  if (status === 'auto' && lookup.profileStatus !== 'ok') {
    status = 'confirm';
    reasons.push(`档案字段「${definition.labelZh}」待人工确认`);
  }
  if (status === 'auto' && typeof lookup.value !== 'string') {
    status = 'confirm';
    reasons.push('列表内容格式请确认');
  }
  if (field.labelStrength === 'weak' && status === 'auto') {
    status = 'confirm';
    reasons.push('弱提示标签，请确认');
  }

  let confidence = candidate.confidence;
  if (field.labelStrength === 'weak') confidence = Math.min(confidence, 0.6);
  if (compatibility.semantic) confidence = Math.min(confidence, 0.95);

  return {
    ...base,
    status,
    value: lookup.value,
    fillValue: compatibility.target,
    confidence: Math.round(confidence * 100) / 100,
    reason: reasons.join('；'),
    profileStatus: lookup.profileStatus,
  };
}

export function summarizeMatches(matches: readonly FieldMatch[]): MatchSummary {
  const summary: MatchSummary = {
    total: matches.length,
    auto: 0,
    confirm: 0,
    ambiguous: 0,
    unmatched: 0,
    skipped: 0,
    existing: 0,
    fillable: 0,
  };
  for (const match of matches) {
    summary[match.status] += 1;
    if (match.hasExistingValue && (match.status === 'auto' || match.status === 'confirm')) {
      summary.existing += 1;
    }
    if ((match.status === 'auto' || match.status === 'confirm') && !match.hasExistingValue) {
      summary.fillable += 1;
    }
  }
  return summary;
}

export interface MatchOptions {
  adapter?: SiteAdapter | null;
}

export function matchFields(
  fields: readonly FormField[],
  profile: ApplicantProfile,
  options: MatchOptions = {},
): MatchResult {
  const adapter = options.adapter ?? null;
  const matches = fields.map((field) => matchField(field, profile, adapter));
  return { matches, summary: summarizeMatches(matches) };
}

export interface BuildFillPlanOptions {
  overwriteExisting?: boolean;
}

export function buildFillPlan(
  matches: readonly FieldMatch[],
  selectedFieldIds: Iterable<string>,
  options: BuildFillPlanOptions = {},
): FillPlan {
  const selected = new Set(selectedFieldIds);
  const actions: FillAction[] = [];
  const skipped: Array<{ fieldId: string; reason: string }> = [];
  let requested = 0;
  let skippedExisting = 0;
  let skippedNotSelected = 0;
  let skippedUnavailable = 0;

  for (const match of matches) {
    if (!selected.has(match.fieldId)) {
      skippedNotSelected += 1;
      continue;
    }
    requested += 1;
    if ((match.status !== 'auto' && match.status !== 'confirm') || match.key === null || match.fillValue === null) {
      skippedUnavailable += 1;
      skipped.push({ fieldId: match.fieldId, reason: match.reason });
      continue;
    }
    if (match.hasExistingValue && !options.overwriteExisting) {
      skippedExisting += 1;
      skipped.push({ fieldId: match.fieldId, reason: '页面已有内容，默认跳过' });
      continue;
    }
    actions.push({
      fieldId: match.fieldId,
      key: match.key,
      value: match.fillValue,
      kind: match.kind,
      overwrite: match.hasExistingValue,
    });
  }

  return {
    actions,
    skipped,
    summary: {
      requested,
      actions: actions.length,
      skippedExisting,
      skippedNotSelected,
      skippedUnavailable,
    },
  };
}

export function normalizeFieldLabel(label: string): string {
  return normalizeWhitespace(label);
}
