import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { JSDOM } from 'jsdom';
import { resolveSiteAdapter } from '../src/adapters/registry.ts';
import { matchFields } from '../src/matching/matcher.ts';
import { scanForm } from '../src/matching/scan-form.ts';
import { formatRate } from '../src/probe/format.ts';
import {
  evaluatePortalMatches,
  type PortalExpected,
  type PortalMatchReport,
} from '../src/probe/matching-metrics.ts';
import { extractResumeText } from '../src/resume/extract-text.ts';
import { extractResumeProfile } from '../src/resume/parse-profile.ts';
import { createRulesExtractor } from '../src/resume/rules-extractor.ts';

const root = process.cwd();
const portalsDir = path.join(root, 'fixtures', 'portals');
const resumesDir = path.join(root, 'fixtures', 'resumes');
const reportsDir = path.join(root, 'reports');

interface SiteEvaluation {
  report: PortalMatchReport;
  profileFields: number;
}

async function evaluateSite(site: string): Promise<SiteEvaluation> {
  const expectedPath = path.join(portalsDir, site, 'expected.json');
  const expected = JSON.parse(await readFile(expectedPath, 'utf8')) as PortalExpected;
  const html = await readFile(path.join(portalsDir, site, expected.fixture), 'utf8');

  const resumeDir = path.join(resumesDir, expected.profileCase);
  const resumeExpected = JSON.parse(await readFile(path.join(resumeDir, 'expected.json'), 'utf8')) as {
    resume: string;
  };
  const resumeText = await extractResumeText(
    resumeExpected.resume,
    await readFile(path.join(resumeDir, resumeExpected.resume)),
  );
  const parsed = await extractResumeProfile(resumeText, createRulesExtractor(), {
    fileName: resumeExpected.resume,
  });
  const profileFieldCount = Object.values(parsed.profile.fields).filter(
    (field) => field && field.value !== null,
  ).length;

  const dom = new JSDOM(html, {
    url: expected.url,
    runScripts: 'dangerously',
    pretendToBeVisual: true,
  });
  let report: PortalMatchReport;
  try {
    const scan = scanForm(dom.window.document);
    const adapter = resolveSiteAdapter(expected.url);
    const result = matchFields(scan.fields, parsed.profile, { adapter });
    report = evaluatePortalMatches(scan.fields, result, expected);
    if ((adapter?.id ?? null) !== expected.adapterId) {
      throw new Error(
        `${site}: 站点适配器期望 ${String(expected.adapterId)}，实际 ${String(adapter?.id ?? null)}`,
      );
    }
  } finally {
    dom.window.close();
  }
  return { report, profileFields: profileFieldCount };
}

function renderReport(evaluations: SiteEvaluation[]): { markdown: string; gatePassed: boolean; summary: string } {
  const reports = evaluations.map((entry) => entry.report);
  const totalExpectedFields = reports.reduce((sum, report) => sum + report.expectedFields, 0);
  const totalCorrect = reports.reduce((sum, report) => sum + report.counts.correct, 0);
  const totalKeyMatches = reports.reduce(
    (sum, report) => sum + Math.round(report.keyAccuracy * Math.max(1, report.expectedFields)),
    0,
  );
  const totalActualFilled = reports.reduce((sum, report) => sum + report.counts.actualFilled, 0);
  const totalWrongFillValue = reports.reduce((sum, report) => sum + report.counts.wrongFillValue, 0);
  const totalStructureMatched = reports.reduce(
    (sum, report) =>
      sum + (report.expectedFields - report.counts.missingField),
    0,
  );
  const totalStructureUniverse = reports.reduce(
    (sum, report) => sum + report.expectedFields + report.counts.unexpectedField,
    0,
  );
  const totalActualFields = reports.reduce((sum, report) => sum + report.actualFields, 0);
  const totalLabeledFields = reports.reduce((sum, report) => sum + report.labeledFields, 0);

  const wrongStatus = reports.reduce((sum, report) => sum + report.counts.wrongStatus, 0);
  const wrongKey = reports.reduce((sum, report) => sum + report.counts.wrongKey, 0);
  const wrongValue = reports.reduce((sum, report) => sum + report.counts.wrongValue, 0);
  const missingField = reports.reduce((sum, report) => sum + report.counts.missingField, 0);
  const unexpectedField = reports.reduce((sum, report) => sum + report.counts.unexpectedField, 0);
  const ambiguousExpected = reports.reduce((sum, report) => sum + report.counts.ambiguousExpected, 0);
  const ambiguousAutoFilled = reports.reduce((sum, report) => sum + report.counts.ambiguousAutoFilled, 0);
  const nonFillableAutoFilled = reports.reduce((sum, report) => sum + report.counts.nonFillableAutoFilled, 0);
  const confirmAutoFilled = reports.reduce((sum, report) => sum + report.counts.confirmAutoFilled, 0);
  const summaryMismatches = reports.reduce((sum, report) => sum + report.summaryMismatches.length, 0);

  const matchAccuracy = totalCorrect / Math.max(1, totalExpectedFields);
  const keyAccuracy = totalKeyMatches / Math.max(1, totalExpectedFields);
  const fillPrecision =
    totalActualFilled === 0 ? 1 : (totalActualFilled - totalWrongFillValue) / totalActualFilled;
  const structureAccuracy = totalStructureMatched / Math.max(1, totalStructureUniverse);
  const labelExtractionRate =
    totalActualFields === 0 ? 0 : totalLabeledFields / totalActualFields;

  const gatePassed =
    matchAccuracy >= 0.95 &&
    keyAccuracy >= 0.95 &&
    structureAccuracy === 1 &&
    wrongStatus + wrongKey + wrongValue === 0 &&
    missingField === 0 &&
    unexpectedField === 0 &&
    ambiguousAutoFilled === 0 &&
    nonFillableAutoFilled === 0 &&
    totalWrongFillValue === 0 &&
    confirmAutoFilled === 0 &&
    summaryMismatches === 0 &&
    reports.every((report) => report.gatePassed);

  const lines: string[] = [];
  lines.push(
    `已评测虚构站点：${reports.length} 个（每个站点独立夹具与期望清单，档案由规则解析器从虚构简历实时解析生成）`,
    '',
  );
  lines.push('### 总体指标', '');
  lines.push('| 指标 | 数值 |');
  lines.push('| --- | --- |');
  lines.push(`| 期望字段总数 | ${totalExpectedFields} |`);
  lines.push(`| 字段结构一致率（无漏扫/多扫） | ${totalStructureMatched}/${totalStructureUniverse} = ${formatRate(totalStructureMatched, totalStructureUniverse)}（门槛 100%） |`);
  lines.push(`| 标签提取率（非空标签/扫描字段） | ${totalLabeledFields}/${totalActualFields} = ${formatRate(totalLabeledFields, totalActualFields)} |`);
  lines.push(`| 匹配准确率（status + key + fillValue 全对） | ${totalCorrect}/${totalExpectedFields} = ${formatRate(totalCorrect, totalExpectedFields)}（门槛 ≥ 95%） |`);
  lines.push(`| 字段 key 正确率 | ${totalKeyMatches}/${totalExpectedFields} = ${formatRate(totalKeyMatches, totalExpectedFields)}（门槛 ≥ 95%） |`);
  lines.push(`| 可填值精确率（所有非空 fillValue，含页面已有内容字段） | ${totalActualFilled - totalWrongFillValue}/${totalActualFilled} = ${formatRate(totalActualFilled - totalWrongFillValue, totalActualFilled)}（门槛 100%） |`);
  lines.push(`| 错填（status 错 / key 错 / fillValue 错） | ${wrongStatus} / ${wrongKey} / ${wrongValue} |`);
  lines.push(`| 歧义字段数 / 歧义字段误填数 | ${ambiguousExpected} / ${ambiguousAutoFilled}（门槛 0） |`);
  lines.push(`| 不可填字段（歧义/未匹配/跳过）被填入数 | ${nonFillableAutoFilled}（门槛 0） |`);
  lines.push(`| 错误填入值数量 | ${totalWrongFillValue}（门槛 0） |`);
  lines.push(`| 需确认字段被降级为自动填入数 | ${confirmAutoFilled}（门槛 0） |`);
  lines.push(`| 漏扫描 / 多扫描字段数 | ${missingField} / ${unexpectedField} |`);
  lines.push(`| 汇总指标不符数 | ${summaryMismatches} |`);
  lines.push(`| 发布门槛 | ${gatePassed ? '通过' : '未通过'} |`);
  lines.push('');

  lines.push('### 按站点统计', '');
  lines.push('| 站点 | 档案 | 适配器 | 字段数 | 自动 | 需确认 | 歧义 | 未匹配 | 跳过 | 已有内容 | 可填值字段 | 匹配准确率 | 安全门槛 |');
  lines.push('| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |');
  for (const evaluation of evaluations) {
    const r = evaluation.report;
    const s = r.actualSummary;
    lines.push(
      `| ${r.site} | ${r.profileCase}（${evaluation.profileFields} 个已解析字段） | ${r.adapterId ? `\`${r.adapterId}\`` : '通用匹配（无适配器）'} | ${r.expectedFields} | ${s.auto} | ${s.confirm} | ${s.ambiguous} | ${s.unmatched} | ${s.skipped} | ${s.existing} | ${r.counts.actualFilled} | ${formatRate(r.counts.correct, r.expectedFields)} | ${r.gatePassed ? '通过' : '未通过'} |`,
    );
  }
  lines.push('');

  const problems: string[] = [];
  for (const evaluation of evaluations) {
    const r = evaluation.report;
    for (const mismatch of r.summaryMismatches) {
      problems.push(
        `- [${r.site}] 汇总指标 \`${mismatch.metric}\` 期望 ${mismatch.expected}，实际 ${mismatch.actual}`,
      );
    }
    for (const outcome of r.outcomes) {
      if (outcome.kind === 'correct') continue;
      const actual = outcome.actual;
      const actualSummary = actual
        ? `实际 status=${actual.status} key=${String(actual.key)} fillValue=${String(actual.fillValue)}`
        : '实际缺少该字段';
      problems.push(
        `- [${r.site}] ${outcome.kind} \`${outcome.fieldKey}\`：${outcome.detail ?? ''}（${actualSummary}）`,
      );
    }
  }
  if (problems.length > 0) {
    lines.push('### 问题明细', '');
    lines.push(...problems);
    lines.push('');
  } else {
    lines.push('### 问题明细', '', '无。所有虚构站点的字段识别、匹配状态、目标 key 与填写值均与期望清单一致。', '');
  }

  const summary = `sites=${reports.length} fields=${totalExpectedFields} accuracy=${formatRate(totalCorrect, totalExpectedFields)} ambiguousFilled=${ambiguousAutoFilled} wrongFill=${totalWrongFillValue} gate=${gatePassed ? 'PASS' : 'FAIL'}`;
  return { markdown: lines.join('\n'), gatePassed, summary };
}

async function main(): Promise<void> {
  const entries = await readdir(portalsDir, { withFileTypes: true });
  const sites = entries
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();
  const evaluations: SiteEvaluation[] = [];
  for (const site of sites) {
    evaluations.push(await evaluateSite(site));
  }
  if (evaluations.length === 0) throw new Error('没有可评测的站点夹具');

  const { markdown, gatePassed, summary } = renderReport(evaluations);
  await mkdir(reportsDir, { recursive: true });
  const header = [
    '# 表单匹配评测（M5）',
    '',
    '> 由 `npm run eval:matching` 自动生成，请勿手工编辑。评测直接调用真实的 `scanForm`、`resolveSiteAdapter` 与 `matchFields`，档案由规则解析器从 `fixtures/resumes` 中对应虚构简历解析得到。',
  ].join('\n');
  await writeFile(path.join(reportsDir, 'eval-matching.md'), `${header}\n\n${markdown}\n`);
  console.log(`表单匹配评测完成：${summary}`);
  console.log('报告已写入 reports/eval-matching.md');
  if (!gatePassed) {
    console.error('表单匹配评测未达到发布门槛：匹配/key 准确率 ≥95%、结构一致 100%、错填/歧义误填/确认降级/汇总不符均为 0');
    process.exit(1);
  }
}

const isMain = process.argv[1] !== undefined && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  await main();
}
