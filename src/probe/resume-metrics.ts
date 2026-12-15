import { formatRate } from './format.ts';

export type FieldMap = Record<string, string>;

export type FieldOutcome =
  | { readonly kind: 'correct'; readonly field: string; readonly expected: string }
  | {
      readonly kind: 'wrong';
      readonly field: string;
      readonly expected: string;
      readonly predicted: string;
    }
  | { readonly kind: 'missing'; readonly field: string; readonly expected: string };

export interface CaseGrade {
  readonly caseName: string;
  readonly outcomes: readonly FieldOutcome[];
}

export interface FieldStats {
  readonly field: string;
  readonly total: number;
  readonly correct: number;
  readonly wrong: number;
  readonly missing: number;
}

export interface ResumeSummary {
  readonly cases: readonly CaseGrade[];
  readonly total: number;
  readonly correct: number;
  readonly wrong: number;
  readonly missing: number;
  readonly byField: readonly FieldStats[];
}

export function normalizeFieldValue(value: string): string {
  return value.normalize('NFKC').trim().replace(/\s+/g, ' ');
}

export function gradeResumeCase(
  caseName: string,
  expected: FieldMap,
  predicted: FieldMap,
): CaseGrade {
  const outcomes: FieldOutcome[] = [];
  for (const [field, rawExpected] of Object.entries(expected)) {
    const expectedValue = normalizeFieldValue(rawExpected);
    if (expectedValue === '') {
      throw new Error(`expected value for "${caseName}.${field}" is empty`);
    }
    const rawPredicted = predicted[field];
    const predictedValue = rawPredicted === undefined ? '' : normalizeFieldValue(rawPredicted);
    if (predictedValue === '') {
      outcomes.push({ kind: 'missing', field, expected: expectedValue });
    } else if (predictedValue === expectedValue) {
      outcomes.push({ kind: 'correct', field, expected: expectedValue });
    } else {
      outcomes.push({ kind: 'wrong', field, expected: expectedValue, predicted: predictedValue });
    }
  }
  return { caseName, outcomes };
}

export function summarizeResume(grades: readonly CaseGrade[]): ResumeSummary {
  const perField = new Map<string, { total: number; correct: number; wrong: number; missing: number }>();
  let total = 0;
  let correct = 0;
  let wrong = 0;
  let missing = 0;

  for (const grade of grades) {
    for (const outcome of grade.outcomes) {
      const stats = perField.get(outcome.field) ?? { total: 0, correct: 0, wrong: 0, missing: 0 };
      stats.total += 1;
      total += 1;
      if (outcome.kind === 'correct') {
        stats.correct += 1;
        correct += 1;
      } else if (outcome.kind === 'wrong') {
        stats.wrong += 1;
        wrong += 1;
      } else {
        stats.missing += 1;
        missing += 1;
      }
      perField.set(outcome.field, stats);
    }
  }

  const byField = [...perField.entries()]
    .map(([field, stats]) => ({ field, ...stats }))
    .sort((a, b) => a.field.localeCompare(b.field));

  return { cases: grades, total, correct, wrong, missing, byField };
}

export function renderResumeReport(summary: ResumeSummary): string {
  const lines: string[] = [];
  lines.push(`已评测语料：${summary.cases.length} 份`, '');
  lines.push('### 总体指标', '');
  lines.push('| 指标 | 数值 |');
  lines.push('| --- | --- |');
  lines.push(`| 字段总数 | ${summary.total} |`);
  lines.push(`| 正确 | ${summary.correct}（${formatRate(summary.correct, summary.total)}） |`);
  lines.push(`| 错填 | ${summary.wrong}（${formatRate(summary.wrong, summary.total)}） |`);
  lines.push(`| 漏填 | ${summary.missing}（${formatRate(summary.missing, summary.total)}） |`);
  lines.push('');
  lines.push('### 按字段统计', '');
  lines.push('| 字段 | 字段数 | 正确 | 错填 | 漏填 | 正确率 | 错填率 | 漏填率 |');
  lines.push('| --- | --- | --- | --- | --- | --- | --- | --- |');
  for (const stats of summary.byField) {
    lines.push(
      `| \`${stats.field}\` | ${stats.total} | ${stats.correct} | ${stats.wrong} | ${stats.missing} | ${formatRate(stats.correct, stats.total)} | ${formatRate(stats.wrong, stats.total)} | ${formatRate(stats.missing, stats.total)} |`,
    );
  }
  lines.push('');

  const details: string[] = [];
  for (const grade of summary.cases) {
    const problems = grade.outcomes.filter((outcome) => outcome.kind !== 'correct');
    if (problems.length === 0) continue;
    details.push(`#### ${grade.caseName}`, '');
    for (const outcome of problems) {
      if (outcome.kind === 'wrong') {
        details.push(
          `- 错填 \`${outcome.field}\`：期望「${outcome.expected}」，预测「${outcome.predicted}」`,
        );
      } else if (outcome.kind === 'missing') {
        details.push(`- 漏填 \`${outcome.field}\`：期望「${outcome.expected}」`);
      }
    }
    details.push('');
  }
  if (details.length > 0) {
    lines.push('### 错填与漏填明细', '');
    lines.push(...details);
  }
  return lines.join('\n');
}
