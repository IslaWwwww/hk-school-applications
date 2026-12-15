import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { FIELD_DICTIONARY } from '../src/domain/field-dictionary.ts';
import type { CanonicalFieldKey } from '../src/domain/types.ts';
import { normalizeFieldValue } from '../src/probe/resume-metrics.ts';
import { formatRate } from '../src/probe/format.ts';
import { extractResumeText } from '../src/resume/extract-text.ts';
import { extractResumeProfile } from '../src/resume/parse-profile.ts';
import { createRulesExtractor } from '../src/resume/rules-extractor.ts';

const root = process.cwd();
const reportsDir = path.join(root, 'reports');
const CORE_KEYS = new Set(FIELD_DICTIONARY.filter((definition) => definition.core).map((d) => d.key));

type OutcomeKind = 'correct' | 'wrong' | 'missing' | 'extra';

interface Outcome {
  kind: OutcomeKind;
  field: string;
  expected?: unknown;
  predicted?: unknown;
}

interface CaseReport {
  caseName: string;
  outcomes: Outcome[];
  issues: string[];
  filledFields: number;
  groundedFields: number;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function normalizeValue(value: unknown): unknown {
  if (typeof value === 'string') return normalizeFieldValue(value);
  if (value === null || value === undefined) return null;
  if (Array.isArray(value)) {
    return value.map((item) => {
      if (typeof item === 'string') return normalizeFieldValue(item);
      if (isRecord(item)) {
        const normalized: Record<string, unknown> = {};
        for (const [key, raw] of Object.entries(item)) {
          if (raw === null || raw === undefined) normalized[key] = null;
          else if (typeof raw === 'string') normalized[key] = normalizeFieldValue(raw);
          else normalized[key] = raw;
        }
        return normalized;
      }
      return item;
    });
  }
  return value;
}

function deepEqual(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

function formatValue(value: unknown): string {
  if (typeof value === 'string') return `「${value}」`;
  if (value === null || value === undefined) return '（空）';
  return `\`${JSON.stringify(value)}\``;
}

async function evaluateCase(caseDir: string, caseName: string): Promise<CaseReport> {
  const expectedPath = path.join(caseDir, 'expected.json');
  const expectedRaw = JSON.parse(await readFile(expectedPath, 'utf8')) as unknown;
  if (!isRecord(expectedRaw) || typeof expectedRaw.resume !== 'string' || !isRecord(expectedRaw.fields)) {
    throw new Error(`${expectedPath}: 需要 { resume, fields }`);
  }
  const resumeText = await extractResumeText(
    expectedRaw.resume,
    await readFile(path.join(caseDir, expectedRaw.resume)),
  );
  const result = await extractResumeProfile(resumeText, createRulesExtractor(), {
    fileName: expectedRaw.resume,
  });

  const expectedFields: Record<string, unknown> = expectedRaw.fields;
  const predictedFields: Record<string, unknown> = {};
  for (const [key, field] of Object.entries(result.profile.fields)) {
    if (field && field.value !== null) {
      predictedFields[key] = field.value;
    }
  }

  const outcomes: Outcome[] = [];
  for (const [field, expectedValue] of Object.entries(expectedFields)) {
    const normalizedExpected = normalizeValue(expectedValue);
    if (predictedFields[field] === undefined) {
      outcomes.push({ kind: 'missing', field, expected: normalizedExpected });
    } else {
      const normalizedPredicted = normalizeValue(predictedFields[field]);
      if (deepEqual(normalizedExpected, normalizedPredicted)) {
        outcomes.push({ kind: 'correct', field, expected: normalizedExpected });
      } else {
        outcomes.push({
          kind: 'wrong',
          field,
          expected: normalizedExpected,
          predicted: normalizedPredicted,
        });
      }
    }
  }
  for (const [field, predictedValue] of Object.entries(predictedFields)) {
    if (!(field in expectedFields)) {
      outcomes.push({ kind: 'extra', field, predicted: normalizeValue(predictedValue) });
    }
  }

  const haystack = resumeText.normalize('NFKC').toLowerCase().replace(/\s+/g, ' ');
  let filledFields = 0;
  let groundedFields = 0;
  for (const field of Object.values(result.profile.fields)) {
    if (!field || field.value === null) continue;
    filledFields += 1;
    const snippet = field.sourceSnippet?.normalize('NFKC').toLowerCase().replace(/\s+/g, ' ').trim();
    if (snippet && haystack.includes(snippet)) groundedFields += 1;
  }

  return {
    caseName,
    outcomes,
    issues: result.issues.map((issue) => `${issue.key ?? '-'} [${issue.kind}] ${issue.message}`),
    filledFields,
    groundedFields,
  };
}

function renderReport(cases: CaseReport[]): { markdown: string; gatePassed: boolean; summary: string } {
  const expectedTotal = cases.reduce(
    (sum, c) => sum + c.outcomes.filter((o) => o.kind !== 'extra').length,
    0,
  );
  const correct = cases.reduce((sum, c) => sum + c.outcomes.filter((o) => o.kind === 'correct').length, 0);
  const wrong = cases.reduce((sum, c) => sum + c.outcomes.filter((o) => o.kind === 'wrong').length, 0);
  const missing = cases.reduce((sum, c) => sum + c.outcomes.filter((o) => o.kind === 'missing').length, 0);
  const extra = cases.reduce((sum, c) => sum + c.outcomes.filter((o) => o.kind === 'extra').length, 0);

  const coreExpected = cases.reduce(
    (sum, c) => sum + c.outcomes.filter((o) => o.kind !== 'extra' && CORE_KEYS.has(o.field as CanonicalFieldKey)).length,
    0,
  );
  const coreCorrect = cases.reduce(
    (sum, c) => sum + c.outcomes.filter((o) => o.kind === 'correct' && CORE_KEYS.has(o.field as CanonicalFieldKey)).length,
    0,
  );
  const coreWrong = cases.reduce(
    (sum, c) => sum + c.outcomes.filter((o) => o.kind === 'wrong' && CORE_KEYS.has(o.field as CanonicalFieldKey)).length,
    0,
  );
  const coreExtra = cases.reduce(
    (sum, c) => sum + c.outcomes.filter((o) => o.kind === 'extra' && CORE_KEYS.has(o.field as CanonicalFieldKey)).length,
    0,
  );
  const coreMissing = cases.reduce(
    (sum, c) => sum + c.outcomes.filter((o) => o.kind === 'missing' && CORE_KEYS.has(o.field as CanonicalFieldKey)).length,
    0,
  );

  const filled = cases.reduce((sum, c) => sum + c.filledFields, 0);
  const grounded = cases.reduce((sum, c) => sum + c.groundedFields, 0);
  const accuracy = correct / Math.max(1, expectedTotal + extra);
  const coreAccuracy = coreCorrect / Math.max(1, coreExpected + coreExtra);
  const wrongRate = (wrong + extra) / Math.max(1, expectedTotal + extra);
  const missingRate = missing / Math.max(1, expectedTotal);
  const groundingRate = grounded / Math.max(1, filled);

  const gatePassed = coreAccuracy >= 0.95 && wrong + extra === 0 && grounded === filled;

  const lines: string[] = [];
  lines.push(`已评测语料：${cases.length} 份（虚构语料，由规则抽取器 \`rules\` 端到端解析）`, '');
  lines.push('### 总体指标', '');
  lines.push('| 指标 | 数值 |');
  lines.push('| --- | --- |');
  lines.push(`| 期望字段总数 | ${expectedTotal} |`);
  lines.push(`| 正确 | ${correct}（${formatRate(correct, expectedTotal + extra)}） |`);
  lines.push(`| 错填（值错 + 多填） | ${wrong + extra}（值错 ${wrong}，多填 ${extra}；${formatRate(wrong + extra, expectedTotal + extra)}） |`);
  lines.push(`| 漏填 | ${missing}（${formatRate(missing, expectedTotal)}） |`);
  lines.push(`| 核心字段准确率 | ${coreCorrect}/${coreExpected + coreExtra} = ${formatRate(coreCorrect, coreExpected + coreExtra)}（门槛 ≥ 95%） |`);
  lines.push(`| 核心字段错填 / 漏填 | ${coreWrong + coreExtra} / ${coreMissing} |`);
  lines.push(`| 溯源覆盖率（有值字段含原文片段） | ${grounded}/${filled} = ${formatRate(grounded, filled)}（门槛 100%） |`);
  lines.push(`| 发布门槛 | ${gatePassed ? '通过' : '未通过'} |`);
  lines.push('');

  lines.push('### 按字段统计', '');
  lines.push('| 字段 | 核心 | 期望 | 正确 | 错填 | 多填 | 漏填 |');
  lines.push('| --- | --- | --- | --- | --- | --- | --- |');
  const fieldNames = [...new Set(cases.flatMap((c) => c.outcomes.map((o) => o.field)))].sort();
  for (const field of fieldNames) {
    const relevant = cases.flatMap((c) => c.outcomes.filter((o) => o.field === field));
    const exp = relevant.filter((o) => o.kind !== 'extra').length;
    const ok = relevant.filter((o) => o.kind === 'correct').length;
    const bad = relevant.filter((o) => o.kind === 'wrong').length;
    const ext = relevant.filter((o) => o.kind === 'extra').length;
    const miss = relevant.filter((o) => o.kind === 'missing').length;
    lines.push(
      `| \`${field}\` | ${CORE_KEYS.has(field as CanonicalFieldKey) ? '是' : '否'} | ${exp} | ${ok} | ${bad} | ${ext} | ${miss} |`,
    );
  }
  lines.push('');

  lines.push('### 语料明细', '');
  lines.push('| 语料 | 期望字段 | 正确 | 错填 | 多填 | 漏填 | 溯源 | 边界问题 |');
  lines.push('| --- | --- | --- | --- | --- | --- | --- | --- |');
  for (const c of cases) {
    const exp = c.outcomes.filter((o) => o.kind !== 'extra').length;
    const ok = c.outcomes.filter((o) => o.kind === 'correct').length;
    const bad = c.outcomes.filter((o) => o.kind === 'wrong').length;
    const ext = c.outcomes.filter((o) => o.kind === 'extra').length;
    const miss = c.outcomes.filter((o) => o.kind === 'missing').length;
    lines.push(
      `| ${c.caseName} | ${exp} | ${ok} | ${bad} | ${ext} | ${miss} | ${c.groundedFields}/${c.filledFields} | ${c.issues.length} |`,
    );
  }
  lines.push('');

  const problems: string[] = [];
  for (const c of cases) {
    for (const o of c.outcomes) {
      if (o.kind === 'wrong') {
        problems.push(`- [${c.caseName}] 错填 \`${o.field}\`：期望 ${formatValue(o.expected)}，实际 ${formatValue(o.predicted)}`);
      } else if (o.kind === 'missing') {
        problems.push(`- [${c.caseName}] 漏填 \`${o.field}\`：期望 ${formatValue(o.expected)}`);
      } else if (o.kind === 'extra') {
        problems.push(`- [${c.caseName}] 多填 \`${o.field}\`：${formatValue(o.predicted)}`);
      }
    }
    for (const issue of c.issues) {
      problems.push(`- [${c.caseName}] 边界问题：${issue}`);
    }
  }
  if (problems.length > 0) {
    lines.push('### 问题明细', '');
    lines.push(...problems);
    lines.push('');
  }

  const summary = `cases=${cases.length} expected=${expectedTotal} correct=${correct} wrong=${wrong + extra} missing=${missing} core=${formatRate(coreCorrect, coreExpected + coreExtra)} grounding=${formatRate(grounded, filled)} gate=${gatePassed ? 'PASS' : 'FAIL'}`;
  return { markdown: lines.join('\n'), gatePassed, summary };
}

async function main(): Promise<void> {
  const casesDir = path.join(root, 'fixtures', 'resumes');
  const entries = await readdir(casesDir, { withFileTypes: true });
  const caseNames = entries
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();

  const reports: CaseReport[] = [];
  for (const caseName of caseNames) {
    reports.push(await evaluateCase(path.join(casesDir, caseName), caseName));
  }
  if (reports.length === 0) throw new Error('没有可评测的简历语料');

  const { markdown, gatePassed, summary } = renderReport(reports);
  await mkdir(reportsDir, { recursive: true });
  const header = [
    '# 简历解析评测（M2）',
    '',
    '> 由 `npm run eval:resume` 生成，请勿手工编辑。评测脚本直接调用真实的 `extractResumeText` 与 `extractResumeProfile`。',
  ].join('\n');
  await writeFile(path.join(reportsDir, 'eval-resume.md'), `${header}\n\n${markdown}\n`);
  console.log(`简历解析评测完成：${summary}`);
  console.log('报告已写入 reports/eval-resume.md');
  if (!gatePassed) {
    console.error('简历解析评测未达到发布门槛（核心字段准确率 ≥95%、错填 0、溯源 100%）');
    process.exit(1);
  }
}

const isMain = process.argv[1] !== undefined && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  await main();
}
