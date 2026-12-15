import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, type BrowserContext, type Page, type Worker } from 'playwright';
import { buildExtension } from './build-extension.ts';

const root = process.cwd();
const reportsDir = path.join(root, 'reports');

const E2E_HOST_PERMISSIONS = [
  'https://admissions.example-school.hk/*',
  'https://apply.brightpath-primary.example.hk/*',
  'https://admissions.harbour-secondary.example.hk/*',
  'https://e-admission.sunrise-primary.example.hk/*',
];

const PORTAL_FIXTURES: Array<{ pattern: string; file: string }> = [
  { pattern: 'https://admissions.example-school.hk/**', file: 'fixtures/portals/sample-application-form/index.html' },
  { pattern: 'https://apply.brightpath-primary.example.hk/**', file: 'fixtures/portals/brightpath-primary/index.html' },
  { pattern: 'https://admissions.harbour-secondary.example.hk/**', file: 'fixtures/portals/harbour-secondary/index.html' },
  { pattern: 'https://e-admission.sunrise-primary.example.hk/**', file: 'fixtures/portals/sunrise-primary/index.html' },
];

interface CheckRecord {
  scenario: string;
  name: string;
  expected: string;
  actual: string;
  ok: boolean;
}

const checks: CheckRecord[] = [];
let currentScenario = '准备';

function display(value: unknown): string {
  if (typeof value === 'string') return value === '' ? '（空）' : value;
  if (typeof value === 'boolean' || typeof value === 'number') return String(value);
  if (value === null || value === undefined) return '（无）';
  return JSON.stringify(value);
}

function record(name: string, ok: boolean, expected: unknown, actual: unknown): void {
  checks.push({ scenario: currentScenario, name, expected: display(expected), actual: display(actual), ok });
}

function expectEqual(name: string, actual: unknown, expected: unknown): void {
  record(name, JSON.stringify(actual) === JSON.stringify(expected), expected, actual);
}

function expectContains(name: string, actual: string, expectedPart: string): void {
  const actualCompact = compact(actual);
  const expectedCompact = compact(expectedPart);
  record(name, actualCompact.includes(expectedCompact), `包含「${expectedPart}」`, actual);
}

function expectAtLeast(name: string, actual: number, minimum: number): void {
  record(name, actual >= minimum, `≥ ${minimum}`, actual);
}

function compact(text: string): string {
  return text.replace(/\s+/g, '');
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitForNotice(popup: Page, part: string, timeoutMs = 10000): Promise<string> {
  const deadline = Date.now() + timeoutMs;
  let last = '';
  while (Date.now() < deadline) {
    if ((await popup.locator('#notice').count()) > 0) {
      last = compact((await popup.locator('#notice').textContent()) ?? '');
      if (last.includes(compact(part))) return last;
    }
    await delay(40);
  }
  throw new Error(`等待提示「${part}」超时，最后看到：${last || '（无）'}`);
}

async function openPopup(context: BrowserContext, sw: Worker, extId: string): Promise<Page> {
  const popupUrl = `chrome-extension://${extId}/popup/popup.html`;
  await sw.evaluate(async (url) => {
    await chrome.tabs.create({ url, active: false });
  }, popupUrl);
  const deadline = Date.now() + 10000;
  let popup: Page | undefined;
  while (Date.now() < deadline) {
    popup = context.pages().find((candidate) => candidate.url().startsWith(popupUrl));
    if (popup) break;
    await delay(50);
  }
  if (!popup) throw new Error('无法打开扩展 popup 页面');
  await popup.waitForLoadState('domcontentloaded');
  await popup.waitForSelector('#resume-text', { timeout: 5000 });
  await popup.waitForSelector('#profile-card', { timeout: 5000 });
  return popup;
}

async function trackSubmit(page: Page): Promise<void> {
  await page.evaluate(
    "(() => { window.__submitCount = 0; document.addEventListener('submit', () => { window.__submitCount += 1; }, true); return true; })()",
  );
}

async function submitCount(page: Page): Promise<number> {
  return Number(await page.evaluate('window.__submitCount'));
}

async function valueOf(page: Page, selector: string): Promise<string> {
  return page.locator(selector).first().inputValue();
}

async function isChecked(page: Page, selector: string): Promise<boolean> {
  return page.locator(selector).first().isChecked();
}

async function textOf(page: Page, selector: string): Promise<string> {
  return compact((await page.locator(selector).first().textContent()) ?? '');
}

async function openFixture(page: Page, url: string): Promise<void> {
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page.bringToFront();
  await trackSubmit(page);
}

const RESUME_A_TEXT = [
  '中文姓名：陈小美',
  '英文姓：Chan',
  '英文名：Siu Mei',
  '性别：女',
  '出生日期：2015-03-18',
  '邮箱：chan.siumei@example.com',
  '联络电话：+852 6123 4567',
  '住址：Flat 8B, 12 Example Road, Kowloon Tong, Kowloon',
  '现读学校：St. Example Primary School',
].join('\n');

async function fillFromStoredResume(popup: Page): Promise<void> {
  await popup.click('#tab-fill');
  await popup.waitForSelector('#scan-btn');
  await popup.click('#scan-btn');
  await popup.waitForSelector('#scan-summary', { timeout: 8000 });
}

interface Scenario {
  name: string;
  run: () => Promise<void>;
}

async function main(): Promise<void> {
  const built = await buildExtension({
    outDir: path.join(root, 'dist/extension-e2e'),
    extraHostPermissions: E2E_HOST_PERMISSIONS,
  });
  const userDataDir = await mkdtemp(path.join(os.tmpdir(), 'hksa-e2e-'));
  const context = await chromium.launchPersistentContext(userDataDir, {
    headless: true,
    channel: 'chromium',
    args: [`--disable-extensions-except=${built.outDir}`, `--load-extension=${built.outDir}`],
  });
  context.setDefaultTimeout(7000);

  try {
    let [sw] = context.serviceWorkers();
    if (!sw) sw = await context.waitForEvent('serviceworker', { timeout: 15000 });
    const extId = new URL(sw.url()).host;
    record('扩展服务进程启动并获取扩展 ID', /^[a-p]{32}$/.test(extId), '32 位扩展 ID', extId);

    for (const fixture of PORTAL_FIXTURES) {
      const html = await readFile(path.join(root, fixture.file), 'utf8');
      await context.route(fixture.pattern, async (route) => {
        await route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: html });
      });
    }

    const page = await context.newPage();
    await page.bringToFront();

    const scenarios: Scenario[] = [
      {
        name: 'A. 通用申请页（sample-application-form）粘贴文本解析 → 填写 → 手动修改保留 → 撤销',
        run: async () => {
          await openFixture(page, 'https://admissions.example-school.hk/apply');
          expectEqual('页面夹具加载', await page.title(), 'Example School · Application for Admission (Fictional Fixture)');
          const popup = await openPopup(context, sw!, extId);
          try {
            await popup.fill('#resume-text', RESUME_A_TEXT);
            await popup.click('#parse-text-btn');
            await waitForNotice(popup, '提取 9 个字段');
            expectEqual('#profile-stats', await textOf(popup, '#profile-stats'), '核心字段9/13已确认·待确认0·已填字段9');
            await fillFromStoredResume(popup);
            expectContains('填表流程引导', await textOf(popup, '#fill-guide'), '在页面上核对后自行提交');
            expectEqual(
              '扫描汇总（识别/自动/确认/歧义/未匹配/跳过）',
              await textOf(popup, '#scan-summary'),
              '13识别字段9可自动填2需确认0多字段歧义2未匹配0跳过',
            );
            expectContains('站点适配提示为通用匹配', await textOf(popup, '#scan-card'), '通用匹配（未匹配专属站点适配器）');
            expectEqual('匹配行数量', await popup.locator('.match-row').count(), 13);
            expectEqual('默认勾选数量（仅 auto 且无已有内容）', await popup.locator('.match-check:checked').count(), 9);
            expectEqual('不可选勾选框数量（2 个未匹配）', await popup.locator('.match-check:disabled').count(), 2);
            expectEqual('确认字段默认未勾选（hkid_name）', await isChecked(popup, '[data-field-id="f10"].match-check'), false);
            expectEqual('确认字段默认未勾选（home_tel）', await isChecked(popup, '[data-field-id="f11"].match-check'), false);

            await popup.click('#fill-btn');
            await popup.waitForSelector('#run-summary', { timeout: 8000 });
            expectEqual('#run-summary', await textOf(popup, '#run-summary'), '计划9·已填9·跳过0·失败0');
            expectContains('填写成功提示（提醒人工提交）', await waitForNotice(popup, '已填写 9 个字段'), '请核对页面内容后手动提交');

            expectEqual('学生中文姓名', await valueOf(page, '#student-name-zh'), '陈小美');
            expectEqual('英文姓', await valueOf(page, '#surname'), 'Chan');
            expectEqual('英文名', await valueOf(page, '#given-name'), 'Siu Mei');
            expectEqual('出生日期', await valueOf(page, '#date-of-birth'), '2015-03-18');
            expectEqual('性别女选中', await isChecked(page, 'input[name="gender"][value="female"]'), true);
            expectEqual('性别男未选', await isChecked(page, 'input[name="gender"][value="male"]'), false);
            expectEqual('邮箱', await valueOf(page, '#email'), 'chan.siumei@example.com');
            expectEqual('联络电话', await valueOf(page, '#phone'), '+852 6123 4567');
            expectEqual('住址', await valueOf(page, '#address'), 'Flat 8B, 12 Example Road, Kowloon Tong, Kowloon');
            expectEqual('现读学校', await valueOf(page, '#current-school'), 'St. Example Primary School');
            expectEqual('确认字段未填（hkid_name）', await valueOf(page, 'input[name="hkid_name"]'), '');
            expectEqual('确认字段未填（home_tel）', await valueOf(page, 'input[name="home_tel"]'), '');
            expectEqual('未匹配下拉框未填（applying-level）', await valueOf(page, '#applying-level'), '');
            expectEqual('隐藏 token 未变', await valueOf(page, 'input[name="form_token"]'), 'fixture-token');
            expectEqual('未触发任何 submit 事件', await submitCount(page), 0);

            await page.locator('#student-name-zh').fill('陈小美（已核对）');
            await popup.click('#undo-btn');
            await popup.waitForSelector('#undo-card', { timeout: 8000 });
            expectEqual(
              '撤销结果（保留手动修改字段）',
              await textOf(popup, '#undo-card'),
              '撤销结果已恢复8个字段，保留1个（手动修改或已失效）。學生中文姓名StudentName(Chinese)：当前内容已被手动修改，未撤销',
            );
            expectEqual('撤销后手动修改字段保留', await valueOf(page, '#student-name-zh'), '陈小美（已核对）');
            expectEqual('撤销后英文姓恢复为空', await valueOf(page, '#surname'), '');
            expectEqual('撤销后邮箱恢复为空', await valueOf(page, '#email'), '');
            expectEqual('撤销后电话恢复为空', await valueOf(page, '#phone'), '');
            expectEqual('撤销后住址恢复为空', await valueOf(page, '#address'), '');
            expectEqual('撤销后学校恢复为空', await valueOf(page, '#current-school'), '');
            expectEqual('撤销后性别女取消选中', await isChecked(page, 'input[name="gender"][value="female"]'), false);
            expectEqual('撤销后仍未触发 submit', await submitCount(page), 0);
          } finally {
            await popup.close();
          }
        },
      },
      {
        name: 'B. Brightpath Primary（适配器 + shadow DOM + 已有内容覆盖）上传简历文件 → 扫描 → 覆盖填写 → 撤销恢复旧值',
        run: async () => {
          await openFixture(page, 'https://apply.brightpath-primary.example.hk/admission/form');
          const popup = await openPopup(context, sw!, extId);
          try {
            await popup.setInputFiles('#resume-file', path.join(root, 'fixtures/resumes/sample-student-d/resume.md'));
            await popup.click('#parse-file-btn');
            await waitForNotice(popup, '提取 24 个字段');
            expectContains('#profile-stats', await textOf(popup, '#profile-stats'), '核心字段13/13已确认');
            await fillFromStoredResume(popup);
            expectContains('匹配站点适配器', await textOf(popup, '#scan-card'), '已匹配站点适配：Brightpath Primary School（虚构示例）');
            expectEqual(
              '扫描汇总',
              await textOf(popup, '#scan-summary'),
              '11识别字段8可自动填1需确认0多字段歧义0未匹配2跳过',
            );
            expectContains('已有内容提示', await textOf(popup, '#scan-card'), '页面已有内容：1个字段');
            expectEqual('匹配行数量', await popup.locator('.match-row').count(), 11);
            expectEqual('默认勾选数量（排除已有内容邮箱）', await popup.locator('.match-check:checked').count(), 7);
            expectEqual('覆盖开关初始关闭', await isChecked(popup, '#overwrite-existing'), false);

            await popup.click('#overwrite-existing');
            expectEqual('开启覆盖后勾选数量', await popup.locator('.match-check:checked').count(), 8);
            expectContains('填写按钮动态计数', await textOf(popup, '#fill-btn'), '填入所选字段（8）');
            await popup.click('#fill-btn');
            await popup.waitForSelector('#run-summary', { timeout: 8000 });
            expectEqual('#run-summary', await textOf(popup, '#run-summary'), '计划8·已填8·跳过0·失败0');

            expectEqual('申请人中文姓名（中文/英文混合标签）', await valueOf(page, '#bp-name-zh'), '赵小安');
            expectEqual('英文姓氏', await valueOf(page, '#bp-surname'), 'Chiu');
            expectEqual('英文名字', await valueOf(page, '#bp-given'), 'Siu On');
            expectEqual('出生日期', await valueOf(page, '#bp-birth'), '2012-06-30');
            expectEqual('性别男选中（语义选项 M/男）', await isChecked(page, 'input[name="gender"][value="M"]'), true);
            expectEqual('性别女未选', await isChecked(page, 'input[name="gender"][value="F"]'), false);
            expectEqual('国籍下拉框按档案值映射到 CA', await valueOf(page, '#bp-nation'), 'CA');
            expectEqual('适配器需确认字段未填（Student Name English）', await valueOf(page, '#bp-name-en'), '');
            expectEqual('已有邮箱被覆盖', await valueOf(page, '#bp-email'), 'chiu.siuon@example.com');
            expectEqual('shadow DOM 内监护人电话', await valueOf(page, '#bp-guardian-phone'), '66778899');
            expectEqual('适配器跳过字段未填（Entry Level）', await valueOf(page, '#bp-entry'), '');
            expectEqual('声明复选框未勾选', await isChecked(page, 'input[name="declaration"]'), false);
            expectEqual('未触发任何 submit 事件', await submitCount(page), 0);

            await popup.click('#undo-btn');
            await popup.waitForSelector('#undo-card', { timeout: 8000 });
            expectContains('撤销结果', await textOf(popup, '#undo-card'), '已恢复8个字段');
            expectEqual('撤销后邮箱恢复旧值', await valueOf(page, '#bp-email'), 'old.parent@example.com');
            expectEqual('撤销后中文姓名恢复为空', await valueOf(page, '#bp-name-zh'), '');
            expectEqual('撤销后性别取消选中', await isChecked(page, 'input[name="gender"][value="M"]'), false);
            expectEqual('撤销后国籍恢复为空', await valueOf(page, '#bp-nation'), '');
            expectEqual('撤销后 shadow DOM 电话恢复为空', await valueOf(page, '#bp-guardian-phone'), '');
            expectEqual('撤销后仍未触发 submit', await submitCount(page), 0);
          } finally {
            await popup.close();
          }
        },
      },
      {
        name: 'C. Harbour Secondary（繁体中文 + aria-label + 弱提示确认 + 忽略规则）扫描 → 仅自动填写 7 项 → 撤销',
        run: async () => {
          await openFixture(page, 'https://admissions.harbour-secondary.example.hk/s1/apply');
          const popup = await openPopup(context, sw!, extId);
          try {
            await popup.setInputFiles('#resume-file', path.join(root, 'fixtures/resumes/sample-student-g/resume.md'));
            await popup.click('#parse-file-btn');
            await waitForNotice(popup, '提取 19 个字段');
            await fillFromStoredResume(popup);
            expectContains('匹配站点适配器', await textOf(popup, '#scan-card'), '已匹配站点适配：Harbour Secondary School（虚构示例）');
            expectEqual(
              '扫描汇总',
              await textOf(popup, '#scan-summary'),
              '10识别字段7可自动填2需确认0多字段歧义0未匹配1跳过',
            );
            expectEqual('默认勾选数量', await popup.locator('.match-check:checked').count(), 7);
            expectEqual('确认字段未勾选（placeholder 弱提示电话）', await isChecked(popup, '[data-field-id="f4"].match-check'), false);
            expectEqual('确认字段未勾选（监护人姓名规则）', await isChecked(popup, '[data-field-id="f8"].match-check'), false);
            await popup.click('#fill-btn');
            await popup.waitForSelector('#run-summary', { timeout: 8000 });
            expectEqual('#run-summary', await textOf(popup, '#run-summary'), '计划7·已填7·跳过0·失败0');

            expectEqual('学生中文姓名（适配器专属标签）', await valueOf(page, '#hs-student-zh'), '吳小欣');
            expectEqual('英文名（aria-label）', await valueOf(page, '#hs-given'), 'Siu Yan');
            expectEqual('性别女选中', await isChecked(page, 'input[name="sex"][value="F"]'), true);
            expectEqual('出生日期', await valueOf(page, '#hs-dob'), '2011-02-14');
            expectEqual('香港身份证号码', await valueOf(page, '#hs-hkid'), 'B987654(3)');
            expectEqual('出生证明书编号', await valueOf(page, '#hs-bc'), 'BC-EXAMPLE-00456');
            expectEqual('住址', await valueOf(page, '#hs-address'), 'Flat 7C, 21 Example Avenue, Causeway Bay, Hong Kong');
            expectEqual('弱提示电话确认字段未填', await valueOf(page, '#hs-phone'), '');
            expectEqual('监护人姓名确认字段未填', await valueOf(page, '#hs-guardian'), '');
            expectEqual('忽略字段未填（Application Reference）', await valueOf(page, '#hs-ref'), '');
            expectEqual('未触发任何 submit 事件', await submitCount(page), 0);

            await popup.click('#undo-btn');
            await popup.waitForSelector('#undo-card', { timeout: 8000 });
            expectContains('撤销结果', await textOf(popup, '#undo-card'), '已恢复7个字段');
            expectEqual('撤销后学生姓名恢复为空', await valueOf(page, '#hs-student-zh'), '');
            expectEqual('撤销后出生日期恢复为空', await valueOf(page, '#hs-dob'), '');
            expectEqual('撤销后性别取消选中', await isChecked(page, 'input[name="sex"][value="F"]'), false);
            expectEqual('撤销后仍未触发 submit', await submitCount(page), 0);
          } finally {
            await popup.close();
          }
        },
      },
      {
        name: 'D. Sunrise Primary（简繁标签 + 适配器 + 歧义字段禁用 + 列表确认字段）扫描 → 仅自动填写 9 项 → 撤销',
        run: async () => {
          await openFixture(page, 'https://e-admission.sunrise-primary.example.hk/p1/form');
          const popup = await openPopup(context, sw!, extId);
          try {
            await popup.setInputFiles('#resume-file', path.join(root, 'fixtures/resumes/sample-student-f/resume.md'));
            await popup.click('#parse-file-btn');
            await waitForNotice(popup, '提取 17 个字段');
            await fillFromStoredResume(popup);
            expectContains('匹配站点适配器', await textOf(popup, '#scan-card'), '已匹配站点适配：Sunrise Primary School（虚构示例）');
            expectEqual(
              '扫描汇总',
              await textOf(popup, '#scan-summary'),
              '13识别字段9可自动填2需确认1多字段歧义0未匹配1跳过',
            );
            expectEqual('默认勾选数量', await popup.locator('.match-check:checked').count(), 9);
            const ambiguousRow = popup.locator('.match-row', { hasText: '中文姓名 English Name' });
            expectEqual('歧义行数量', await ambiguousRow.count(), 1);
            expectEqual('歧义行标记多字段歧义', (await ambiguousRow.locator('.badge').textContent()) ?? '', '多字段歧义');
            expectEqual('歧义字段复选框禁用', await ambiguousRow.locator('.match-check').isDisabled(), true);
            expectEqual('歧义字段默认未勾选', await ambiguousRow.locator('.match-check').isChecked(), false);
            expectContains('歧义原因', (await ambiguousRow.locator('.match-meta').first().textContent()) ?? '', '不会自动填写');
            expectEqual('禁用勾选框总数（1 歧义 + 1 跳过）', await popup.locator('.match-check:disabled').count(), 2);

            await popup.click('#fill-btn');
            await popup.waitForSelector('#run-summary', { timeout: 8000 });
            expectEqual('#run-summary', await textOf(popup, '#run-summary'), '计划9·已填9·跳过0·失败0');

            expectEqual('準小一生中文姓名（适配器）', await valueOf(page, '#sp-name-zh'), '何小柔');
            expectEqual('出生证明书英文姓名确认字段未填', await valueOf(page, '#sp-birth-name-en'), '');
            expectEqual('歧义字段保持为空', await valueOf(page, '#sp-alt-name'), '');
            expectEqual('性别下拉框按语义映射到 F', await valueOf(page, '#sp-gender'), 'F');
            expectEqual('出生日期', await valueOf(page, '#sp-dob'), '2014-08-09');
            expectEqual('国籍下拉框按 option value 匹配', await valueOf(page, '#sp-nationality'), 'British');
            expectEqual('联络电话', await valueOf(page, '#sp-phone'), '61230000');
            expectEqual('电邮地址（适配器）', await valueOf(page, '#sp-email'), 'ho.siuyau@example.com');
            expectEqual('住址', await valueOf(page, '#sp-address'), 'Flat 12, 3 Example Terrace, Mong Kok, Kowloon');
            expectEqual('现正就读小学（适配器）', await valueOf(page, '#sp-current-school'), 'Example Catholic Primary School');
            expectEqual('现读年级', await valueOf(page, '#sp-current-grade'), 'Primary 3');
            expectEqual('奖项列表确认字段未填', await valueOf(page, '#sp-awards'), '');
            expectEqual('声明复选框未勾选', await isChecked(page, 'input[name="declaration"]'), false);
            expectEqual('隐藏 token 未变', await valueOf(page, 'input[name="form_token"]'), 'fixture-token');
            expectEqual('未触发任何 submit 事件', await submitCount(page), 0);

            await popup.click('#undo-btn');
            await popup.waitForSelector('#undo-card', { timeout: 8000 });
            expectContains('撤销结果', await textOf(popup, '#undo-card'), '已恢复9个字段');
            expectEqual('撤销后姓名恢复为空', await valueOf(page, '#sp-name-zh'), '');
            expectEqual('撤销后性别下拉框恢复为空', await valueOf(page, '#sp-gender'), '');
            expectEqual('撤销后国籍下拉框恢复为空', await valueOf(page, '#sp-nationality'), '');
            expectEqual('撤销后仍未触发 submit', await submitCount(page), 0);
          } finally {
            await popup.close();
          }
        },
      },
      {
        name: 'E. 隐私与本地存储：记录人工修正并导出 → 二次确认删除后 storage.local 不再保留档案与修正记录',
        run: async () => {
          const popup = await openPopup(context, sw!, extId);
          try {
            expectEqual('删除前存在本地档案卡片', await popup.locator('#profile-card').count(), 1);
            await popup.fill('[data-field-input="phone"]', '61234567');
            await popup.click('[data-field-save="phone"]');
            await waitForNotice(popup, '已保存「联络电话」');
            expectContains('档案记录 1 条人工修正', await textOf(popup, '#profile-card'), '已记录 1 条人工修正');
            const downloadPromise = popup.waitForEvent('download');
            await popup.click('#export-corrections-btn');
            const download = await downloadPromise;
            expectContains('导出文件名', download.suggestedFilename(), 'hksa-corrections-');
            const downloadPath = await download.path();
            expectEqual('导出文件已保存', typeof downloadPath === 'string', true);
            const exported = JSON.parse(await readFile(downloadPath!, 'utf8')) as {
              schema: string;
              count: number;
              corrections: Array<{ key: string; previousValue: unknown; nextValue: unknown }>;
            };
            expectEqual('导出内容 schema', exported.schema, 'hksa.corrections.export.v1');
            expectEqual('导出修正条数', exported.count, 1);
            expectEqual('导出修正字段', exported.corrections[0]?.key, 'phone');
            expectEqual('导出修正前值', exported.corrections[0]?.previousValue, '61230000');
            expectEqual('导出修正后值', exported.corrections[0]?.nextValue, '61234567');
            await waitForNotice(popup, '已导出 1 条修正记录');
            const beforeKeys = await sw.evaluate(async () => {
              const all = await chrome.storage.local.get(null);
              return Object.keys(all);
            });
            expectEqual('删除前 storage.local 已保存修正记录键', beforeKeys.includes('hksa.corrections.v1'), true);
            await popup.click('#delete-profile-btn');
            await waitForNotice(popup, '再次点击');
            expectContains('二次确认按钮文案', await textOf(popup, '#delete-profile-btn'), '确认删除本地档案');
            await popup.click('#delete-profile-btn');
            await waitForNotice(popup, '已删除本机档案与修正记录');
            expectEqual('删除后档案卡片显示空状态', await textOf(popup, '#profile-card'), '我的档案尚未建立档案上传简历或粘贴文本后，会自动解析为结构化字段并保存在本机。');
            expectEqual('删除后不再显示档案统计', await popup.locator('#profile-stats').count(), 0);
            expectEqual('删除后不再显示删除按钮', await popup.locator('#delete-profile-btn').count(), 0);
            expectEqual('删除后不再显示导出按钮', await popup.locator('#export-corrections-btn').count(), 0);
            const storageKeys = await sw.evaluate(async () => {
              const all = await chrome.storage.local.get(null);
              return Object.keys(all);
            });
            expectEqual('storage.local 不再保留档案键', storageKeys.includes('hksa.profile.v1'), false);
            expectEqual('storage.local 不再保留修正记录键', storageKeys.includes('hksa.corrections.v1'), false);
          } finally {
            await popup.close();
          }
          const reopened = await openPopup(context, sw, extId);
          try {
            await reopened.click('#tab-fill');
            await reopened.waitForSelector('#fill-empty');
            expectContains('重新打开后填表页为空档案提示', await textOf(reopened, '#fill-empty'), '还没有本地档案');
          } finally {
            await reopened.close();
          }
        },
      },
    ];

    for (const scenario of scenarios) {
      currentScenario = scenario.name;
      try {
        await scenario.run();
      } catch (error) {
        record('场景执行完成', false, '无异常', `异常：${error instanceof Error ? error.message : String(error)}`);
      }
    }
    await page.close();
  } finally {
    await context.close();
    await rm(userDataDir, { recursive: true, force: true });
  }

  const passed = checks.filter((entry) => entry.ok).length;
  const failed = checks.length - passed;
  const gatePassed = failed === 0 && checks.length > 0;

  const scenarioNames = [...new Set(checks.map((entry) => entry.scenario))];
  const lines: string[] = [];
  lines.push(`生成时间：${new Date().toISOString()}`, '');
  lines.push('### 测试环境与边界', '');
  lines.push('- 浏览器：Playwright 驱动的真实 Chromium（headless，`channel: chromium`），以未打包方式加载 `dist/extension-e2e`（Manifest V3）。');
  lines.push('- 为在无用户手势的自动化环境中注入内容脚本，E2E 专用构建通过 `extraHostPermissions` 增加 4 个虚构夹具站点的 host 权限；正式构建 `dist/extension` 不包含任何 `host_permissions`。');
  lines.push('- 所有站点页面均由 Playwright 本地路由拦截返回 `fixtures/portals/*/index.html`，域名为虚构占位地址，不访问任何真实学校网站或网络服务。');
  lines.push('- 弹窗通过服务工作线程以非激活标签页打开，模拟真实工具栏弹窗对当前激活申请页的 `activeTab` 操作；解析均使用本地规则解析，不调用大模型接口。');
  lines.push('');
  lines.push('### 总览', '');
  lines.push('| 指标 | 数值 |');
  lines.push('| --- | --- |');
  lines.push(`| 检查项总数 | ${checks.length} |`);
  lines.push(`| 通过 | ${passed} |`);
  lines.push(`| 失败 | ${failed} |`);
  lines.push(`| 发布门槛 | ${gatePassed ? '通过' : '未通过'} |`);
  lines.push('');
  lines.push('### 按场景统计', '');
  lines.push('| 场景 | 检查项 | 通过 | 失败 |');
  lines.push('| --- | --- | --- | --- |');
  for (const name of scenarioNames) {
    const scoped = checks.filter((entry) => entry.scenario === name);
    const okCount = scoped.filter((entry) => entry.ok).length;
    lines.push(`| ${name} | ${scoped.length} | ${okCount} | ${scoped.length - okCount} |`);
  }
  lines.push('');
  lines.push('### 断言明细', '');
  lines.push('| 场景 | 检查项 | 期望 | 实际 | 结果 |');
  lines.push('| --- | --- | --- | --- | --- |');
  const escapeCell = (text: string): string => text.replace(/\|/g, '\\|').replace(/\n/g, ' ');
  for (const entry of checks) {
    lines.push(
      `| ${escapeCell(entry.scenario)} | ${escapeCell(entry.name)} | ${escapeCell(entry.expected)} | ${escapeCell(entry.actual)} | ${entry.ok ? '通过' : '失败'} |`,
    );
  }
  const failures = checks.filter((entry) => !entry.ok);
  if (failures.length > 0) {
    lines.push('', '### 失败明细', '');
    for (const failure of failures) {
      lines.push(`- [${failure.scenario}] ${failure.name}：期望「${failure.expected}」，实际「${failure.actual}」`);
    }
  }
  lines.push('');

  await mkdir(reportsDir, { recursive: true });
  const header = [
    '# 真实浏览器 E2E 报告（M4 / M5）',
    '',
    '> 由 `npm run e2e` 自动生成，请勿手工编辑。脚本在真实 Chromium 中加载构建后的浏览器扩展并驱动扩展弹窗完成解析、扫描、填表与撤销。',
  ].join('\n');
  await writeFile(path.join(reportsDir, 'e2e-report.md'), `${header}\n\n${lines.join('\n')}\n`);

  console.log(`E2E 完成：checks=${checks.length} passed=${passed} failed=${failed} gate=${gatePassed ? 'PASS' : 'FAIL'}`);
  console.log('报告已写入 reports/e2e-report.md');
  if (!gatePassed) {
    for (const failure of failures) {
      console.error(`FAIL [${failure.scenario}] ${failure.name}：期望「${failure.expected}」实际「${failure.actual}」`);
    }
    process.exit(1);
  }
}

const isMain = process.argv[1] !== undefined && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  await main();
}
