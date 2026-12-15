import { getFieldDefinition } from './field-dictionary.ts';
import { normalizeNationality } from './nationalities.ts';
import {
  CANONICAL_FIELD_KEYS,
  LIST_FIELD_KEYS,
  type ApplicantProfile,
  type CanonicalFieldKey,
  type CorrectionRecord,
  type FieldValue,
  type FieldValueByKey,
  type ProfileField,
  type ProfileFields,
  type ScalarFieldKey,
} from './types.ts';
import {
  normalizeWhitespace,
  validateByType,
  type ScalarValidationType,
} from './validators.ts';

const SCALAR_VALUE_TYPES: readonly ScalarValidationType[] = [
  'text',
  'name-zh',
  'name-en',
  'date',
  'email',
  'phone',
  'hkid',
  'address',
  'enum',
  'year',
];

function isScalarValueType(valueType: string): valueType is ScalarValidationType {
  return (SCALAR_VALUE_TYPES as readonly string[]).includes(valueType);
}

export function createEmptyProfile(
  sourceFileName: string | null = null,
  parsedAt: string = new Date().toISOString(),
  parser: 'rules' | 'llm' = 'rules',
): ApplicantProfile {
  return { fields: {}, sourceFileName, parsedAt, parser };
}

export function getProfileField<K extends CanonicalFieldKey>(
  profile: ApplicantProfile,
  key: K,
): ProfileField<FieldValueByKey[K]> | undefined {
  return profile.fields[key];
}

export function withField<K extends CanonicalFieldKey>(
  profile: ApplicantProfile,
  key: K,
  field: ProfileField<FieldValueByKey[K]> | null,
): ApplicantProfile {
  if (field === null) {
    const fields: ProfileFields = { ...profile.fields };
    delete fields[key];
    return { ...profile, fields };
  }
  const fields = { ...profile.fields, [key]: field } as ProfileFields;
  return { ...profile, fields };
}

export function getScalarValue(profile: ApplicantProfile, key: ScalarFieldKey): string | null {
  const field = profile.fields[key];
  if (!field || typeof field.value !== 'string') return null;
  const value = field.value.trim();
  return value ? value : null;
}

export function profileToFieldMap(
  profile: ApplicantProfile,
  keys: readonly CanonicalFieldKey[] = CANONICAL_FIELD_KEYS,
): Partial<Record<CanonicalFieldKey, FieldValue>> {
  const map: Partial<Record<CanonicalFieldKey, FieldValue>> = {};
  for (const key of keys) {
    const field = profile.fields[key];
    if (field && field.value !== null) {
      map[key] = field.value;
    }
  }
  return map;
}

export function confirmProfileField(
  profile: ApplicantProfile,
  key: CanonicalFieldKey,
): ApplicantProfile {
  const field = profile.fields[key];
  if (!field || field.value === null) return profile;
  return withField(profile, key, {
    ...field,
    status: 'ok',
    confidence: Math.max(field.confidence, 0.9),
  });
}

export type ScalarEditResult =
  | { ok: true; profile: ApplicantProfile; correction: CorrectionRecord | null }
  | { ok: false; reason: string };

export function applyUserScalarEdit(
  profile: ApplicantProfile,
  key: ScalarFieldKey,
  rawValue: string,
  correctedAt: string = new Date().toISOString(),
): ScalarEditResult {
  const definition = getFieldDefinition(key);
  if (!isScalarValueType(definition.valueType)) {
    return { ok: false, reason: `字段 ${key} 不是标量字段` };
  }

  const previousField = profile.fields[key];
  const previousValue: FieldValue | null = previousField?.value ?? null;

  if (normalizeWhitespace(rawValue) === '') {
    if (!previousField) return { ok: true, profile, correction: null };
    const nextProfile = withField(profile, key, null);
    const correction: CorrectionRecord | null =
      previousValue === null
        ? null
        : { key, previousValue, nextValue: null, correctedAt };
    return { ok: true, profile: nextProfile, correction };
  }

  const validation = validateByType(definition.valueType, rawValue);
  if (!validation.ok) return { ok: false, reason: validation.reason };

  const nextValue = key === 'nationality' ? normalizeNationality(validation.value) : validation.value;
  const unchanged = previousValue === nextValue;
  const nextField: ProfileField<FieldValueByKey[typeof key]> = {
    value: nextValue,
    confidence: 1,
    sourceSnippet: unchanged ? (previousField?.sourceSnippet ?? null) : null,
    status: 'ok',
    updatedBy: 'user',
  };
  const nextProfile = withField(profile, key, nextField);
  const correction: CorrectionRecord | null = unchanged
    ? null
    : { key, previousValue, nextValue, correctedAt };
  return { ok: true, profile: nextProfile, correction };
}

export interface ProfileStats {
  total: number;
  ok: number;
  needsReview: number;
  blank: number;
  coreOk: number;
  coreTotal: number;
}

export function profileStats(profile: ApplicantProfile): ProfileStats {
  const stats: ProfileStats = { total: 0, ok: 0, needsReview: 0, blank: 0, coreOk: 0, coreTotal: 0 };
  for (const key of CANONICAL_FIELD_KEYS) {
    const definition = getFieldDefinition(key);
    const field = profile.fields[key];
    const status = field?.status ?? 'blank';
    stats.total += 1;
    if (status === 'ok') stats.ok += 1;
    else if (status === 'needs_review') stats.needsReview += 1;
    else stats.blank += 1;
    if (definition.core) {
      stats.coreTotal += 1;
      if (status === 'ok') stats.coreOk += 1;
    }
  }
  return stats;
}

export function listFieldKeys(): readonly CanonicalFieldKey[] {
  return LIST_FIELD_KEYS;
}
