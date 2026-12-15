import { createEmptyProfile, withField } from '../domain/profile.ts';
import type { ApplicantProfile, CanonicalFieldKey } from '../domain/types.ts';
import type { FieldMatch, FormField, MatchSummary } from '../matching/types.ts';
import type { MatchResult } from '../matching/types.ts';

export interface PortalFieldExpectation {
  key: CanonicalFieldKey | null;
  status: FieldMatch['status'];
  fillValue: string | null;
}

export interface PortalExpected {
  site: string;
  fixture: string;
  url: string;
  profileCase: string;
  adapterId: string | null;
  expectedSummary: MatchSummary;
  fields: Record<string, PortalFieldExpectation>;
  /** 页面中故意留空标签的字段数（用于核对标签提取率，不计入安全门槛）。 */
  unlabeledFields?: number;
}

export function buildFixtureProfile(
  fields: Record<string, unknown>,
  options: { sourceFileName?: string | null; parser?: 'rules' | 'llm' } = {},
): ApplicantProfile {
  let profile = createEmptyProfile(
    options.sourceFileName ?? null,
    '2026-01-01T00:00:00.000Z',
    options.parser ?? 'rules',
  );
  for (const [key, value] of Object.entries(fields)) {
    if (value === null || value === undefined) continue;
    profile = withField(profile, key as CanonicalFieldKey, {
      value,
      confidence: 1,
      sourceSnippet: null,
      status: 'ok',
      updatedBy: 'parser',
    } as never);
  }
  return profile;
}

export function expectationKeyOfField(field: FormField): string {
  return field.name || field.elementId || field.id;
}

export type MatchOutcomeKind =
  | 'correct'
  | 'wrong-status'
  | 'wrong-key'
  | 'wrong-value'
  | 'missing-field'
  | 'unexpected-field';

export interface MatchOutcome {
  fieldKey: string;
  kind: MatchOutcomeKind;
  expected?: PortalFieldExpectation;
  actual?: FieldMatch;
  detail?: string;
}

export interface SummaryMismatch {
  metric: keyof MatchSummary;
  expected: number;
  actual: number;
}

export interface PortalMatchCounts {
  correct: number;
  wrongStatus: number;
  wrongKey: number;
  wrongValue: number;
  missingField: number;
  unexpectedField: number;
  ambiguousExpected: number;
  ambiguousAutoFilled: number;
  nonFillableAutoFilled: number;
  wrongFillValue: number;
  confirmAutoFilled: number;
  actualFilled: number;
}

export interface PortalMatchReport {
  site: string;
  url: string;
  profileCase: string;
  adapterId: string | null;
  expectedSummary: MatchSummary;
  actualSummary: MatchSummary;
  summaryMismatches: SummaryMismatch[];
  expectedFields: number;
  actualFields: number;
  labeledFields: number;
  structureAccuracy: number;
  labelExtractionRate: number;
  matchAccuracy: number;
  keyAccuracy: number;
  fillPrecision: number;
  counts: PortalMatchCounts;
  outcomes: MatchOutcome[];
  gatePassed: boolean;
}

const SUMMARY_METRICS: readonly (keyof MatchSummary)[] = [
  'total',
  'auto',
  'confirm',
  'ambiguous',
  'unmatched',
  'skipped',
  'existing',
  'fillable',
];

export function evaluatePortalMatches(
  fields: readonly FormField[],
  result: MatchResult,
  expected: PortalExpected,
): PortalMatchReport {
  const actualByKey = new Map<string, { field: FormField; match: FieldMatch }>();
  const duplicateOutcomes: MatchOutcome[] = [];
  fields.forEach((field, index) => {
    const match = result.matches[index];
    if (!match) return;
    const key = expectationKeyOfField(field);
    if (actualByKey.has(key)) {
      duplicateOutcomes.push({
        fieldKey: key,
        kind: 'unexpected-field',
        actual: match,
        detail: '扫描结果中存在重复的字段键',
      });
      return;
    }
    actualByKey.set(key, { field, match });
  });

  const outcomes: MatchOutcome[] = [];
  for (const [fieldKey, expectation] of Object.entries(expected.fields)) {
    const actual = actualByKey.get(fieldKey);
    if (!actual) {
      outcomes.push({ fieldKey, kind: 'missing-field', expected: expectation });
      continue;
    }
    actualByKey.delete(fieldKey);
    const expectedKey = expectation.key ?? null;
    const actualKey = actual.match.key ?? null;
    const statusOk = actual.match.status === expectation.status;
    const keyOk = actualKey === expectedKey;
    const valueOk = (actual.match.fillValue ?? null) === (expectation.fillValue ?? null);
    if (statusOk && keyOk && valueOk) {
      outcomes.push({ fieldKey, kind: 'correct', expected: expectation, actual: actual.match });
      continue;
    }
    const kind: MatchOutcomeKind = !statusOk ? 'wrong-status' : !keyOk ? 'wrong-key' : 'wrong-value';
    const detailParts: string[] = [];
    if (!statusOk) detailParts.push(`status 期望 ${expectation.status} 实际 ${actual.match.status}`);
    if (!keyOk) detailParts.push(`key 期望 ${String(expectedKey)} 实际 ${String(actualKey)}`);
    if (!valueOk) detailParts.push(`fillValue 期望 ${String(expectation.fillValue)} 实际 ${String(actual.match.fillValue)}`);
    outcomes.push({ fieldKey, kind, expected: expectation, actual: actual.match, detail: detailParts.join('；') });
  }
  for (const [fieldKey, actual] of actualByKey) {
    outcomes.push({
      fieldKey,
      kind: 'unexpected-field',
      actual: actual.match,
      detail: '期望清单中没有该字段',
    });
  }
  outcomes.push(...duplicateOutcomes);

  const summaryMismatches: SummaryMismatch[] = [];
  for (const metric of SUMMARY_METRICS) {
    if (expected.expectedSummary[metric] !== result.summary[metric]) {
      summaryMismatches.push({
        metric,
        expected: expected.expectedSummary[metric],
        actual: result.summary[metric],
      });
    }
  }

  const expectationEntries = Object.values(expected.fields);
  const expectedFieldCount = expectationEntries.length;

  let correct = 0;
  let wrongStatus = 0;
  let wrongKey = 0;
  let wrongValue = 0;
  let missingField = 0;
  let unexpectedField = duplicateOutcomes.length;
  let ambiguousExpected = 0;
  let ambiguousAutoFilled = 0;
  let nonFillableAutoFilled = 0;
  let wrongFillValue = 0;
  let confirmAutoFilled = 0;
  let actualFilled = 0;
  let keyMatches = 0;

  for (const outcome of outcomes) {
    switch (outcome.kind) {
      case 'correct':
        correct += 1;
        break;
      case 'wrong-status':
        wrongStatus += 1;
        break;
      case 'wrong-key':
        wrongKey += 1;
        break;
      case 'wrong-value':
        wrongValue += 1;
        break;
      case 'missing-field':
        missingField += 1;
        break;
      case 'unexpected-field':
        unexpectedField += 1;
        break;
    }
    const actual = outcome.actual;
    const expectation = outcome.expected;
    if (actual && expectation) {
      const actualKey = actual.key ?? null;
      const expectedKey = expectation.key ?? null;
      if (actualKey === expectedKey && actual.status === expectation.status) keyMatches += 1;
      if (expectation.status === 'ambiguous') {
        ambiguousExpected += 1;
        if (actual.fillValue !== null) ambiguousAutoFilled += 1;
      }
      if (
        expectation.status !== 'auto' &&
        expectation.status !== 'confirm' &&
        actual.fillValue !== null
      ) {
        nonFillableAutoFilled += 1;
      }
      if (expectation.status === 'confirm' && actual.status === 'auto') confirmAutoFilled += 1;
      if (actual.fillValue !== null) {
        actualFilled += 1;
        const valueOk = actual.fillValue === (expectation.fillValue ?? null);
        const keyOk = actualKey === expectedKey;
        const fillableExpected = expectation.status === 'auto' || expectation.status === 'confirm';
        if (!valueOk || !keyOk || !fillableExpected) wrongFillValue += 1;
      }
    } else if (actual && !expectation && actual.fillValue !== null) {
      actualFilled += 1;
      wrongFillValue += 1;
    }
  }

  void expectationEntries;
  const labeledFields = fields.filter((field) => field.label.trim() !== '').length;
  const matchAccuracy = correct / Math.max(1, expectedFieldCount);
  const keyAccuracy = keyMatches / Math.max(1, expectedFieldCount);
  const fillPrecision = actualFilled === 0 ? 1 : (actualFilled - wrongFillValue) / actualFilled;
  const structureAccuracy =
    (expectedFieldCount - missingField) / Math.max(1, expectedFieldCount + unexpectedField);
  const labelExtractionRate = fields.length === 0 ? 0 : labeledFields / fields.length;

  const wrongOutcomes = wrongStatus + wrongKey + wrongValue;
  const gatePassed =
    summaryMismatches.length === 0 &&
    wrongOutcomes === 0 &&
    missingField === 0 &&
    unexpectedField === 0 &&
    ambiguousAutoFilled === 0 &&
    nonFillableAutoFilled === 0 &&
    wrongFillValue === 0 &&
    confirmAutoFilled === 0 &&
    matchAccuracy >= 0.95 &&
    keyAccuracy >= 0.95 &&
    structureAccuracy === 1;

  return {
    site: expected.site,
    url: expected.url,
    profileCase: expected.profileCase,
    adapterId: expected.adapterId,
    expectedSummary: expected.expectedSummary,
    actualSummary: result.summary,
    summaryMismatches,
    expectedFields: expectedFieldCount,
    actualFields: fields.length,
    labeledFields,
    structureAccuracy,
    labelExtractionRate,
    matchAccuracy,
    keyAccuracy,
    fillPrecision,
    counts: {
      correct,
      wrongStatus,
      wrongKey,
      wrongValue,
      missingField,
      unexpectedField,
      ambiguousExpected,
      ambiguousAutoFilled,
      nonFillableAutoFilled,
      wrongFillValue,
      confirmAutoFilled,
      actualFilled,
    },
    outcomes,
    gatePassed,
  };
}
