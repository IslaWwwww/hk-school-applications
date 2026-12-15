import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { JSDOM } from 'jsdom';
import { beforeAll, describe, expect, it } from 'vitest';
import { createEmptyProfile, withField } from '../src/domain/profile.ts';
import type { ApplicantProfile } from '../src/domain/types.ts';
import { executeFillPlan, undoFillRun } from '../src/filling/dom-fill.ts';
import { buildFillPlan, matchFields } from '../src/matching/matcher.ts';
import { scanForm } from '../src/matching/scan-form.ts';
import type { FillPlan } from '../src/matching/types.ts';
import { extractResumeText } from '../src/resume/extract-text.ts';
import { extractResumeProfile } from '../src/resume/parse-profile.ts';
import { createRulesExtractor } from '../src/resume/rules-extractor.ts';

const fixtureRoot = fileURLToPath(new URL('../fixtures/', import.meta.url));

function readFixture(path: string): string {
  return readFileSync(`${fixtureRoot}${path}`, 'utf8');
}

async function loadFixtureProfile(caseName: string): Promise<ApplicantProfile> {
  const dir = `${fixtureRoot}resumes/${caseName}`;
  const expected = JSON.parse(readFileSync(`${dir}/expected.json`, 'utf8')) as { resume: string };
  const text = await extractResumeText(expected.resume, readFileSync(`${dir}/${expected.resume}`));
  const result = await extractResumeProfile(text, createRulesExtractor(), { fileName: expected.resume });
  return result.profile;
}

function makeProfile(entries: Record<string, string>): ApplicantProfile {
  let profile = createEmptyProfile('inline.json');
  for (const [key, value] of Object.entries(entries)) {
    profile = withField(profile, key as 'studentNameZh', {
      value: value as never,
      confidence: 0.95,
      sourceSnippet: null,
      status: 'ok',
      updatedBy: 'user',
    });
  }
  return profile;
}

function planOf(
  actions: Array<{ fieldId: string; key: FillPlan['actions'][number]['key']; value: string; kind: FillPlan['actions'][number]['kind']; overwrite?: boolean }>,
): FillPlan {
  return {
    actions: actions.map((action) => ({
      fieldId: action.fieldId,
      key: action.key,
      value: action.value,
      kind: action.kind,
      overwrite: action.overwrite ?? false,
    })),
    skipped: [],
    summary: {
      requested: actions.length,
      actions: actions.length,
      skippedExisting: 0,
      skippedNotSelected: 0,
      skippedUnavailable: 0,
    },
  };
}

describe('executeFillPlan on the fictional portal fixture', () => {
  let profile: ApplicantProfile;

  beforeAll(async () => {
    profile = await loadFixtureProfile('sample-student-a');
  });

  function setupFilledFixture() {
    const dom = new JSDOM(readFixture('portals/sample-application-form/index.html'));
    const document = dom.window.document;
    const form = document.querySelector('form')!;
    const scan = scanForm(document);
    const result = matchFields(scan.fields, profile);
    const selected = result.matches
      .filter((match) => match.status === 'auto' || match.status === 'confirm')
      .map((match) => match.fieldId);
    const plan = buildFillPlan(result.matches, selected);
    const labels = new Map(result.matches.map((match) => [match.fieldId, match.label]));
    return { dom, document, form, scan, result, plan, labels };
  }

  it('fills the planned fields with native setters and bubbling events, never submitting the form', () => {
    const { document, form, scan, plan, labels } = setupFilledFixture();

    let submitCount = 0;
    form.addEventListener('submit', () => {
      submitCount += 1;
    });
    let emailInputEvents = 0;
    let emailChangeEvents = 0;
    form.addEventListener('input', (event) => {
      if ((event.target as HTMLElement).getAttribute('name') === 'email') emailInputEvents += 1;
    });
    form.addEventListener('change', (event) => {
      if ((event.target as HTMLElement).getAttribute('name') === 'email') emailChangeEvents += 1;
    });

    const execution = executeFillPlan(plan, scan.controls, {
      url: 'https://admissions.example-school.hk/apply',
      labels,
      now: () => new Date('2026-12-15T08:00:00.000Z'),
    });

    expect(execution.run.id).toMatch(/^fill-\d+-1$/);
    expect(execution.run.url).toBe('https://admissions.example-school.hk/apply');
    expect(execution.run.startedAt).toBe('2026-12-15T08:00:00.000Z');
    expect(execution.run.summary).toEqual({ planned: 11, filled: 11, skipped: 0, failed: 0 });
    expect(execution.restore).toHaveLength(11);

    const value = (selector: string) => (document.querySelector(selector) as HTMLInputElement | HTMLTextAreaElement).value;
    const checked = (selector: string) => (document.querySelector(selector) as HTMLInputElement).checked;

    expect(value('#student-name-zh')).toBe('陈小美');
    expect(value('#surname')).toBe('Chan');
    expect(value('#given-name')).toBe('Siu Mei');
    expect(value('#date-of-birth')).toBe('2015-03-18');
    expect(checked('input[name="gender"][value="female"]')).toBe(true);
    expect(checked('input[name="gender"][value="male"]')).toBe(false);
    expect(value('#email')).toBe('chan.siumei@example.com');
    expect(value('#phone')).toBe('+852 6123 4567');
    expect(value('#address')).toBe('Flat 8B, 12 Example Road, Kowloon Tong, Kowloon');
    expect(value('#current-school')).toBe('St. Example Primary School');
    expect(value('input[name="hkid_name"]')).toBe('Chan Siu Mei');
    expect(value('input[name="home_tel"]')).toBe('+852 6123 4567');

    expect(value('#applying-level')).toBe('');
    expect(value('table input')).toBe('');
    expect(value('input[name="form_token"]')).toBe('fixture-token');

    expect(emailInputEvents).toBe(1);
    expect(emailChangeEvents).toBe(1);
    expect(submitCount).toBe(0);

    const genderEntry = execution.run.entries.find((entry) => entry.fieldId === 'f4')!;
    expect(genderEntry).toEqual({
      fieldId: 'f4',
      key: 'gender',
      label: 'Gender',
      kind: 'radio',
      before: '',
      after: 'female',
      status: 'filled',
      reason: '已填写并校验',
    });
    const nameEntry = execution.run.entries.find((entry) => entry.fieldId === 'f0')!;
    expect(nameEntry).toMatchObject({
      key: 'studentNameZh',
      label: '學生中文姓名 Student Name (Chinese)',
      before: '',
      after: '陈小美',
      status: 'filled',
    });
  });

  it('undo restores filled fields and preserves manual edits made after filling', () => {
    const { document, scan, plan, labels } = setupFilledFixture();
    const execution = executeFillPlan(plan, scan.controls, { labels });

    const nameInput = document.querySelector('#student-name-zh') as HTMLInputElement;
    nameInput.value = '用户手动修改';
    nameInput.dispatchEvent(new document.defaultView!.Event('input', { bubbles: true }));

    const undo = undoFillRun(execution);
    expect(undo.restored).toBe(10);
    expect(undo.preserved).toBe(1);
    expect(undo.entries).toHaveLength(11);
    expect(undo.entries.find((entry) => entry.status === 'preserved')).toEqual({
      fieldId: 'f0',
      status: 'preserved',
      reason: '当前内容已被手动修改，未撤销',
    });

    const value = (selector: string) => (document.querySelector(selector) as HTMLInputElement | HTMLTextAreaElement).value;
    expect(value('#student-name-zh')).toBe('用户手动修改');
    expect(value('#surname')).toBe('');
    expect(value('#date-of-birth')).toBe('');
    expect(value('#email')).toBe('');
    expect(value('#phone')).toBe('');
    expect(value('#address')).toBe('');
    expect(value('#current-school')).toBe('');
    expect(value('input[name="hkid_name"]')).toBe('');
    expect(value('input[name="home_tel"]')).toBe('');
    expect((document.querySelector('input[name="gender"][value="female"]') as HTMLInputElement).checked).toBe(false);
    expect((document.querySelector('input[name="gender"][value="male"]') as HTMLInputElement).checked).toBe(false);

    const secondUndo = undoFillRun(execution);
    expect(secondUndo.restored).toBe(0);
    expect(secondUndo.preserved).toBe(11);
  });

  it('preserves a radio selection that was manually changed after filling', () => {
    const { document, scan, plan, labels } = setupFilledFixture();
    const execution = executeFillPlan(plan, scan.controls, { labels });

    const male = document.querySelector('input[name="gender"][value="male"]') as HTMLInputElement;
    male.click();
    const undo = undoFillRun(execution);
    const preserved = undo.entries.find((entry) => entry.fieldId === 'f4')!;
    expect(preserved).toEqual({
      fieldId: 'f4',
      status: 'preserved',
      reason: '选项已被手动修改，未撤销',
    });
    expect(male.checked).toBe(true);
  });
});

describe('executeFillPlan behavior', () => {
  it('fills select and radio options by value, emits events, and undo restores the previous selection', () => {
    const dom = new JSDOM(`<!doctype html><html><body><form>
      <label for="gender-select">Gender</label>
      <select id="gender-select"><option value="">--</option><option value="F">女</option><option value="M">男</option></select>
      <label for="gender-radio">Gender</label>
      <input type="radio" id="gender-radio" name="gender-r" value="female">
      <input type="radio" name="gender-r" value="male">
    </form></body></html>`);
    const document = dom.window.document;
    const scan = scanForm(document);
    const profile = makeProfile({ gender: 'Female' });
    const result = matchFields(scan.fields, profile);
    expect(result.matches[0]).toMatchObject({ key: 'gender', fillValue: 'F' });
    expect(result.matches[1]).toMatchObject({ key: 'gender', fillValue: 'female' });

    const select = document.querySelector('#gender-select') as HTMLSelectElement;
    let inputEvents = 0;
    let changeEvents = 0;
    select.addEventListener('input', () => {
      inputEvents += 1;
    });
    select.addEventListener('change', () => {
      changeEvents += 1;
    });

    const plan = buildFillPlan(result.matches, result.matches.map((match) => match.fieldId));
    const execution = executeFillPlan(plan, scan.controls, { labels: new Map(result.matches.map((m) => [m.fieldId, m.label])) });
    expect(execution.run.summary).toEqual({ planned: 2, filled: 2, skipped: 0, failed: 0 });
    expect(select.value).toBe('F');
    expect(inputEvents).toBe(1);
    expect(changeEvents).toBe(1);
    const female = document.querySelector('input[value="female"]') as HTMLInputElement;
    const male = document.querySelector('input[value="male"]') as HTMLInputElement;
    expect(female.checked).toBe(true);
    expect(male.checked).toBe(false);

    const undo = undoFillRun(execution);
    expect(undo.restored).toBe(2);
    expect(select.value).toBe('');
    expect(female.checked).toBe(false);
    expect(male.checked).toBe(false);
  });

  it('skips existing values unless overwrite is requested, then restores the old value on undo', () => {
    const dom = new JSDOM(`<!doctype html><html><body><form>
      <label for="email">Email Address</label><input id="email" type="email" value="old@example.com">
      <fieldset><legend>Gender</legend>
        <label><input type="radio" name="gender" value="female"> Female</label>
        <label><input type="radio" name="gender" value="male" checked> Male</label>
      </fieldset>
    </form></body></html>`);
    const document = dom.window.document;
    const scan = scanForm(document);
    const emailField = scan.fields.find((field) => field.kind === 'email')!;
    const radioField = scan.fields.find((field) => field.kind === 'radio')!;

    const guardPlan = planOf([
      { fieldId: emailField.id, key: 'email', value: 'new@example.com', kind: 'email' },
      { fieldId: radioField.id, key: 'gender', value: 'female', kind: 'radio' },
    ]);
    const guarded = executeFillPlan(guardPlan, scan.controls);
    expect(guarded.run.summary).toEqual({ planned: 2, filled: 0, skipped: 2, failed: 0 });
    expect(guarded.restore).toHaveLength(0);
    expect(guarded.run.entries.map((entry) => entry.reason)).toEqual(['页面已有内容，默认跳过', '页面已有内容，默认跳过']);
    expect((document.querySelector('#email') as HTMLInputElement).value).toBe('old@example.com');
    expect((document.querySelector('input[value="male"]') as HTMLInputElement).checked).toBe(true);

    const overwritePlan = planOf([
      { fieldId: emailField.id, key: 'email', value: 'new@example.com', kind: 'email', overwrite: true },
      { fieldId: radioField.id, key: 'gender', value: 'female', kind: 'radio', overwrite: true },
    ]);
    const execution = executeFillPlan(overwritePlan, scan.controls);
    expect(execution.run.summary).toEqual({ planned: 2, filled: 2, skipped: 0, failed: 0 });
    expect((document.querySelector('#email') as HTMLInputElement).value).toBe('new@example.com');
    expect((document.querySelector('input[value="female"]') as HTMLInputElement).checked).toBe(true);
    expect((document.querySelector('input[value="male"]') as HTMLInputElement).checked).toBe(false);
    expect(execution.run.entries[0]).toMatchObject({ before: 'old@example.com', after: 'new@example.com' });
    expect(execution.run.entries[1]).toMatchObject({ before: 'male', after: 'female' });

    const undo = undoFillRun(execution);
    expect(undo.restored).toBe(2);
    expect((document.querySelector('#email') as HTMLInputElement).value).toBe('old@example.com');
    expect((document.querySelector('input[value="male"]') as HTMLInputElement).checked).toBe(true);
    expect((document.querySelector('input[value="female"]') as HTMLInputElement).checked).toBe(false);
  });

  it('reports failures without throwing for missing options, disconnected controls and unsupported kinds', () => {
    const dom = new JSDOM(`<!doctype html><html><body><form>
      <label for="gender">Gender</label><select id="gender"><option value="">--</option><option value="F">女</option></select>
      <fieldset><legend>Gender</legend>
        <label><input type="radio" name="gender" value="female"> Female</label>
      </fieldset>
      <label><input type="checkbox" name="consent" value="yes"> I agree</label>
    </form></body></html>`);
    const document = dom.window.document;
    const scan = scanForm(document);
    const select = scan.fields.find((field) => field.kind === 'select')!;
    const radio = scan.fields.find((field) => field.kind === 'radio')!;
    const checkbox = scan.fields.find((field) => field.kind === 'checkbox')!;

    const plan = planOf([
      { fieldId: 'gone', key: 'email', value: 'a@example.com', kind: 'text' },
      { fieldId: select.id, key: 'gender', value: 'ZZ', kind: 'select' },
      { fieldId: radio.id, key: 'gender', value: 'unknown-option', kind: 'radio' },
      { fieldId: checkbox.id, key: 'studentNameZh', value: '陈小美', kind: 'checkbox' },
    ]);
    const execution = executeFillPlan(plan, scan.controls);
    expect(execution.run.summary).toEqual({ planned: 4, filled: 0, skipped: 1, failed: 3 });
    expect(execution.run.entries.map((entry) => entry.status)).toEqual(['failed', 'failed', 'failed', 'skipped']);
    expect(execution.run.entries[0]).toMatchObject({ fieldId: 'gone', reason: '页面元素已失效（可能已重新渲染）' });
    expect(execution.run.entries[1]).toMatchObject({ fieldId: select.id, reason: '页面中找不到对应选项' });
    expect(execution.run.entries[2]).toMatchObject({ fieldId: radio.id, reason: '页面中找不到对应选项' });
    expect(execution.run.entries[3]).toMatchObject({ fieldId: checkbox.id, reason: '暂不支持自动填写该控件' });
    expect((document.querySelector('select#gender') as HTMLSelectElement).value).toBe('');
    expect(undoFillRun(execution)).toEqual({ restored: 0, preserved: 0, entries: [] });
  });
});
