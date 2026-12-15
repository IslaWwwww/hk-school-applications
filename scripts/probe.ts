import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import {
  gradeResumeCase,
  renderResumeReport,
  summarizeResume,
  type CaseGrade,
  type FieldMap,
} from '../src/probe/resume-metrics.ts';
import {
  renderPortalReport,
  scanPortalHtml,
  type PortalProbeEntry,
} from '../src/probe/portal-inventory.ts';

const root = process.cwd();
const reportsDir = path.join(root, 'reports');

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function parseFieldMap(value: unknown, source: string): FieldMap {
  if (!isRecord(value)) {
    throw new Error(`${source}: 需要 JSON 对象`);
  }
  const fields: FieldMap = {};
  for (const [key, raw] of Object.entries(value)) {
    if (typeof raw !== 'string') {
      throw new Error(`${source}: 字段 ${key} 的值必须是字符串`);
    }
    fields[key] = raw;
  }
  return fields;
}

function parseExpectedCase(value: unknown, source: string): { resume: string; fields: FieldMap } {
  if (!isRecord(value) || typeof value.resume !== 'string' || !isRecord(value.fields)) {
    throw new Error(`${source}: 需要 { resume, fields }`);
  }
  return { resume: value.resume, fields: parseFieldMap(value.fields, source) };
}

function isMissingFile(error: unknown): boolean {
  return (error as NodeJS.ErrnoException | null)?.code === 'ENOENT';
}

async function probeResume(): Promise<string | null> {
  const casesDir = path.join(root, 'fixtures', 'resumes');
  const predictionsDir = path.join(root, 'fixtures', 'predictions');
  const entries = await readdir(casesDir, { withFileTypes: true });
  const caseNames = entries
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();

  const grades: CaseGrade[] = [];
  for (const caseName of caseNames) {
    const expectedPath = path.join(casesDir, caseName, 'expected.json');
    const predictionPath = path.join(predictionsDir, `${caseName}.json`);

    let expectedRaw: string;
    let predictionRaw: string;
    try {
      expectedRaw = await readFile(expectedPath, 'utf8');
    } catch (error) {
      if (isMissingFile(error)) {
        console.warn(`跳过 ${caseName}: 缺少 fixtures/resumes/${caseName}/expected.json`);
        continue;
      }
      throw error;
    }
    try {
      predictionRaw = await readFile(predictionPath, 'utf8');
    } catch (error) {
      if (isMissingFile(error)) {
        console.warn(`跳过 ${caseName}: 缺少 fixtures/predictions/${caseName}.json`);
        continue;
      }
      throw error;
    }

    const expected = parseExpectedCase(JSON.parse(expectedRaw), expectedPath);
    const predicted = parseFieldMap(JSON.parse(predictionRaw), predictionPath);
    grades.push(gradeResumeCase(caseName, expected.fields, predicted));
  }

  if (grades.length === 0) return null;
  return renderResumeReport(summarizeResume(grades));
}

async function probePortal(): Promise<string | null> {
  const portalsDir = path.join(root, 'fixtures', 'portals');
  const entries = await readdir(portalsDir, { withFileTypes: true });
  const snapshotNames = entries
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();

  const probed: PortalProbeEntry[] = [];
  for (const name of snapshotNames) {
    const htmlPath = path.join(portalsDir, name, 'index.html');
    try {
      const html = await readFile(htmlPath, 'utf8');
      probed.push({ name, inventory: scanPortalHtml(html) });
    } catch (error) {
      if (isMissingFile(error)) {
        console.warn(`跳过 ${name}: 缺少 fixtures/portals/${name}/index.html`);
        continue;
      }
      throw error;
    }
  }

  if (probed.length === 0) return null;
  return renderPortalReport(probed);
}

const mode = process.argv[2] ?? 'all';
if (mode !== 'all' && mode !== 'resume' && mode !== 'portal') {
  console.error('用法: tsx scripts/probe.ts [resume|portal]');
  process.exit(1);
}

await mkdir(reportsDir, { recursive: true });
const parts: string[] = [];

if (mode === 'all' || mode === 'resume') {
  const body = await probeResume();
  if (body === null) {
    console.warn('没有可评测的简历语料');
  } else {
    await writeFile(path.join(reportsDir, 'probe-resume.md'), `# 简历解析探查基线\n\n${body}\n`);
    parts.push(`## 简历解析探查基线\n\n${body}`);
  }
}

if (mode === 'all' || mode === 'portal') {
  const body = await probePortal();
  if (body === null) {
    console.warn('没有可探查的门户快照');
  } else {
    await writeFile(path.join(reportsDir, 'probe-portals.md'), `# 门户页面字段识别探查\n\n${body}\n`);
    parts.push(`## 门户页面字段识别探查\n\n${body}`);
  }
}

if (mode === 'all' && parts.length > 0) {
  const header = [
    '# M0 探查报告',
    '',
    '> 由 `npm run probe` 生成，请勿手工编辑。目标门户清单与解析方案决策见 `docs/product/m0-recon.md`。',
  ].join('\n');
  await writeFile(path.join(reportsDir, 'probe-report.md'), `${header}\n\n${parts.join('\n\n')}\n`);
}

console.log('探查报告已写入 reports/');
