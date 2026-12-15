import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { JSDOM } from 'jsdom';
import { beforeAll, describe, expect, it } from 'vitest';
import { adapterMatchesUrl, resolveSiteAdapter } from '../src/adapters/registry.ts';
import type { SiteAdapter } from '../src/adapters/types.ts';
import { createEmptyProfile, withField } from '../src/domain/profile.ts';
import type { ApplicantProfile, CanonicalFieldKey } from '../src/domain/types.ts';
import { buildFillPlan, matchField, matchFields, summarizeMatches } from '../src/matching/matcher.ts';
import { scanForm } from '../src/matching/scan-form.ts';
import type { FieldMatch, FormField } from '../src/matching/types.ts';
import { extractResumeText } from '../src/resume/extract-text.ts';
import { extractResumeProfile } from '../src/resume/parse-profile.ts';
import { createRulesExtractor } from '../src/resume/rules-extractor.ts';

const fixtureRoot = fileURLToPath(new URL('../fixtures/', import.meta.url));

function loadFixtureHtml(path: string): string {
  return readFileSync(`${fixtureRoot}${path}`, 'utf8');
}

async function loadFixtureProfile(caseName: string): Promise<ApplicantProfile> {
  const dir = `${fixtureRoot}resumes/${caseName}`;
  const expected = JSON.parse(readFileSync(`${dir}/expected.json`, 'utf8')) as { resume: string };
  const text = await extractResumeText(expected.resume, readFileSync(`${dir}/${expected.resume}`));
  const result = await extractResumeProfile(text, createRulesExtractor(), { fileName: expected.resume });
  return result.profile;
}

function makeProfile(
  entries: Partial<Record<CanonicalFieldKey, string | string[]>>,
  status: 'ok' | 'needs_review' = 'ok',
): ApplicantProfile {
  let profile = createEmptyProfile('inline.json');
  for (const [key, value] of Object.entries(entries)) {
    if (value === undefined) continue;
    profile = withField(profile, key as 'studentNameZh', {
      value: value as never,
      confidence: status === 'ok' ? 0.95 : 0.7,
      sourceSnippet: null,
      status,
      updatedBy: 'user',
    });
  }
  return profile;
}

function scanHtml(html: string): { dom: JSDOM; scan: ReturnType<typeof scanForm> } {
  const dom = new JSDOM(html);
  return { dom, scan: scanForm(dom.window.document) };
}

describe('scanForm', () => {
  it('scans the fictional portal fixture into 13 fillable fields and skips hidden/submit', () => {
    const { scan } = scanHtml(loadFixtureHtml('portals/sample-application-form/index.html'));
    expect(scan.fields).toHaveLength(13);
    expect(scan.controls.size).toBe(13);
    expect(scan.fields.map((field) => field.id)).toEqual(scan.fields.map((_, index) => `f${index}`));

    const byName = new Map(scan.fields.map((field) => [field.name || field.label, field]));

    const nameZh = scan.fields[0]!;
    expect(nameZh).toMatchObject({
      kind: 'text',
      label: '學生中文姓名 Student Name (Chinese)',
      labelSource: 'label',
      labelStrength: 'strong',
      name: 'student_name_zh',
      elementId: 'student-name-zh',
      required: true,
      hasValue: false,
      currentValue: '',
    });

    const dob = scan.fields.find((field) => field.name === 'date_of_birth')!;
    expect(dob.kind).toBe('date');

    const gender = scan.fields.find((field) => field.kind === 'radio')!;
    expect(gender.label).toBe('Gender');
    expect(gender.labelSource).toBe('fieldset-legend');
    expect(gender.groupName).toBe('gender');
    expect(gender.options).toEqual([
      { value: 'female', label: 'Female' },
      { value: 'male', label: 'Male' },
    ]);
    expect(gender.hasValue).toBe(false);
    expect(gender.currentValue).toBe('');
    expect(scan.controls.get(gender.id)).toHaveLength(2);

    const address = scan.fields.find((field) => field.name === 'address')!;
    expect(address.kind).toBe('textarea');
    expect(address.label).toBe('Home Address');

    const level = scan.fields.find((field) => field.name === 'applying_level')!;
    expect(level.kind).toBe('select');
    expect(level.options).toEqual([
      { value: '', label: 'Please select' },
      { value: 'p1', label: 'Primary 1' },
      { value: 'p2', label: 'Primary 2' },
      { value: 's1', label: 'Secondary 1' },
    ]);
    expect(level.hasValue).toBe(false);

    const hkidName = scan.fields.find((field) => field.name === 'hkid_name')!;
    expect(hkidName.label).toBe('Name as shown on HKID');
    expect(hkidName.labelSource).toBe('aria-label');
    expect(hkidName.labelStrength).toBe('strong');

    const homeTel = scan.fields.find((field) => field.name === 'home_tel')!;
    expect(homeTel.label).toBe('Home telephone (evening)');
    expect(homeTel.labelSource).toBe('placeholder');
    expect(homeTel.labelStrength).toBe('weak');

    const unlabeled = scan.fields.find((field) => field.label === '')!;
    expect(unlabeled.labelSource).toBe('none');
    expect(unlabeled.labelStrength).toBe('none');
    expect(unlabeled.name).toBe('');

    expect(byName.has('form_token')).toBe(false);
    expect(scan.fields.some((field) => field.inputType === 'hidden' || field.inputType === 'submit')).toBe(false);
  });

  it('skips disabled, readonly and aria-hidden controls; scans checkboxes and shadow DOM controls', () => {
    const dom = new JSDOM(`<!doctype html><html><body>
      <label for="disabled">Email Address</label><input id="disabled" type="email" disabled>
      <label for="readonly">Surname</label><input id="readonly" type="text" readonly>
      <label for="hidden-attr">Given Name</label><input id="hidden-attr" type="text" hidden>
      <div aria-hidden="true"><label for="aria-hidden">Phone</label><input id="aria-hidden" type="tel"></div>
      <label for="disabled-select">Gender</label><select id="disabled-select" disabled><option value="">-</option></select>
      <label for="readonly-textarea">Home Address</label><textarea id="readonly-textarea" readonly></textarea>
      <label for="file">Upload</label><input id="file" type="file">
      <label><input type="checkbox" name="consent" value="yes"> I agree</label>
      <div id="host"></div>
    </body></html>`);
    const host = dom.window.document.getElementById('host')!;
    const shadow = host.attachShadow({ mode: 'open' });
    shadow.innerHTML = '<label for="shadow-email">Email Address</label><input id="shadow-email" type="email">';

    const scan = scanForm(dom.window.document);
    expect(scan.fields).toHaveLength(2);

    const checkbox = scan.fields.find((field) => field.kind === 'checkbox')!;
    expect(checkbox).toMatchObject({ label: 'I agree', name: 'consent', hasValue: false });
    expect(checkbox.options).toEqual([{ value: 'yes', label: 'I agree' }]);

    const shadowEmail = scan.fields.find((field) => field.kind === 'email')!;
    expect(shadowEmail.label).toBe('Email Address');
    expect(shadowEmail.labelSource).toBe('label');
    expect(shadowEmail.labelStrength).toBe('strong');
  });

  it('captures radio-group labels from role=radiogroup and pre-filled values', () => {
    const { scan } = scanHtml(`<!doctype html><html><body>
      <label for="email">Email Address</label><input id="email" type="email" value="old@example.com">
      <div role="radiogroup" aria-label="Gender">
        <input type="radio" name="gender" value="female">
        <input type="radio" name="gender" value="male" checked>
      </div>
      <select id="level" name="level"><option value="p1">Primary 1</option><option value="p2">Primary 2</option></select>
    </body></html>`);
    const email = scan.fields.find((field) => field.elementId === 'email')!;
    expect(email.hasValue).toBe(true);
    expect(email.currentValue).toBe('old@example.com');

    const gender = scan.fields.find((field) => field.kind === 'radio')!;
    expect(gender.label).toBe('Gender');
    expect(gender.labelSource).toBe('aria-label');
    expect(gender.hasValue).toBe(true);
    expect(gender.currentValue).toBe('male');
    expect(gender.options.map((option) => option.label)).toEqual(['female', 'male']);

    const select = scan.fields.find((field) => field.kind === 'select')!;
    expect(select.hasValue).toBe(true);
    expect(select.currentValue).toBe('p1');
  });
});

describe('matchFields against the fictional portal', () => {
  let profile: ApplicantProfile;

  beforeAll(async () => {
    profile = await loadFixtureProfile('sample-student-a');
  });

  it('matches the fixture form deterministically: 9 auto, 2 confirm, 2 unmatched', () => {
    const { scan } = scanHtml(loadFixtureHtml('portals/sample-application-form/index.html'));
    const result = matchFields(scan.fields, profile);
    expect(result.summary).toEqual({
      total: 13,
      auto: 9,
      confirm: 2,
      ambiguous: 0,
      unmatched: 2,
      skipped: 0,
      existing: 0,
      fillable: 11,
    });

    const byName = new Map<string, FieldMatch>();
    scan.fields.forEach((field, index) => byName.set(field.name || field.label || field.id, result.matches[index]!));

    expect(byName.get('student_name_zh')).toMatchObject({
      status: 'auto',
      key: 'studentNameZh',
      fillValue: '陈小美',
      value: '陈小美',
      hasExistingValue: false,
      profileStatus: 'ok',
    });
    expect(byName.get('surname')?.fillValue).toBe('Chan');
    expect(byName.get('given_name')?.fillValue).toBe('Siu Mei');
    expect(byName.get('date_of_birth')).toMatchObject({ status: 'auto', key: 'dateOfBirth', fillValue: '2015-03-18' });
    expect(byName.get('gender')).toMatchObject({ status: 'auto', key: 'gender', fillValue: 'female' });
    expect(byName.get('email')).toMatchObject({
      status: 'auto',
      key: 'email',
      fillValue: 'chan.siumei@example.com',
    });
    expect(byName.get('phone')).toMatchObject({
      status: 'auto',
      key: 'phone',
      fillValue: '+852 6123 4567',
    });
    expect(byName.get('address')).toMatchObject({
      status: 'auto',
      key: 'address',
      fillValue: 'Flat 8B, 12 Example Road, Kowloon Tong, Kowloon',
    });
    expect(byName.get('current_school')).toMatchObject({
      status: 'auto',
      key: 'currentSchool',
      fillValue: 'St. Example Primary School',
    });

    const hkidName = byName.get('hkid_name')!;
    expect(hkidName).toMatchObject({
      status: 'confirm',
      key: 'fullNameEn',
      fillValue: 'Chan Siu Mei',
      confidence: 0.7,
    });
    expect(hkidName.reason).toContain('香港身份证');

    const homeTel = byName.get('home_tel')!;
    expect(homeTel).toMatchObject({
      status: 'confirm',
      key: 'phone',
      fillValue: '+852 6123 4567',
      confidence: 0.6,
    });

    const level = byName.get('applying_level')!;
    expect(level).toMatchObject({
      status: 'unmatched',
      key: null,
      value: null,
      fillValue: null,
      confidence: 0,
      candidates: [],
      hasExistingValue: false,
    });
    expect(level.reason).toContain('未匹配到档案字段');

    const internal = byName.get('f12')!;
    expect(internal).toMatchObject({ status: 'unmatched', key: null, fillValue: null, reason: '缺少可识别的字段标签' });
  });

  it('builds a fill plan only from selected auto/confirm matches and respects existing values', () => {
    const { scan } = scanHtml(loadFixtureHtml('portals/sample-application-form/index.html'));
    const result = matchFields(scan.fields, profile);
    const selected = result.matches
      .filter((match) => match.status === 'auto' || match.status === 'confirm')
      .map((match) => match.fieldId);

    const plan = buildFillPlan(result.matches, selected);
    expect(plan.summary).toEqual({
      requested: 11,
      actions: 11,
      skippedExisting: 0,
      skippedNotSelected: 2,
      skippedUnavailable: 0,
    });
    expect(plan.skipped).toEqual([]);
    expect(plan.actions[0]).toEqual({
      fieldId: 'f0',
      key: 'studentNameZh',
      value: '陈小美',
      kind: 'text',
      overwrite: false,
    });
    expect(plan.actions.find((action) => action.fieldId === 'f4')).toMatchObject({
      key: 'gender',
      value: 'female',
      kind: 'radio',
    });
    expect(plan.actions.find((action) => action.fieldId === 'f10')).toMatchObject({
      key: 'fullNameEn',
      value: 'Chan Siu Mei',
    });

    const allSelected = buildFillPlan(
      result.matches,
      result.matches.map((match) => match.fieldId),
    );
    expect(allSelected.summary).toEqual({
      requested: 13,
      actions: 11,
      skippedExisting: 0,
      skippedNotSelected: 0,
      skippedUnavailable: 2,
    });
    expect(allSelected.skipped.map((item) => item.fieldId)).toEqual(['f9', 'f12']);
    expect(allSelected.skipped[0]?.reason).toContain('未匹配到档案字段');

    const prefilled = result.matches.map((match) => (match.fieldId === 'f1' ? { ...match, hasExistingValue: true } : match));
    const skipExisting = buildFillPlan(prefilled, selected);
    expect(skipExisting.summary).toEqual({
      requested: 11,
      actions: 10,
      skippedExisting: 1,
      skippedNotSelected: 2,
      skippedUnavailable: 0,
    });
    expect(skipExisting.skipped).toEqual([{ fieldId: 'f1', reason: '页面已有内容，默认跳过' }]);
    expect(skipExisting.actions.some((action) => action.fieldId === 'f1')).toBe(false);

    const overwrite = buildFillPlan(prefilled, selected, { overwriteExisting: true });
    expect(overwrite.summary.actions).toBe(11);
    expect(overwrite.actions.find((action) => action.fieldId === 'f1')).toMatchObject({
      key: 'surnameEn',
      value: 'Chan',
      overwrite: true,
    });

    const noneSelected = buildFillPlan(result.matches, []);
    expect(noneSelected.actions).toEqual([]);
    expect(noneSelected.summary).toEqual({
      requested: 0,
      actions: 0,
      skippedExisting: 0,
      skippedNotSelected: 13,
      skippedUnavailable: 0,
    });
  });

  it('marks pre-filled inputs as existing and leaves them out of the default plan', () => {
    const dom = new JSDOM(loadFixtureHtml('portals/sample-application-form/index.html'));
    const emailInput = dom.window.document.getElementById('email') as HTMLInputElement;
    emailInput.value = 'already@example.com';
    const scan = scanForm(dom.window.document);
    const result = matchFields(scan.fields, profile);
    const email = result.matches.find((match) => match.label === 'Email Address')!;
    expect(email).toMatchObject({ status: 'auto', hasExistingValue: true, fillValue: 'chan.siumei@example.com' });
    expect(result.summary.existing).toBe(1);
    expect(result.summary.fillable).toBe(10);
    const plan = buildFillPlan(result.matches, ['f5']);
    expect(plan.actions).toEqual([]);
    expect(plan.skipped).toEqual([{ fieldId: 'f5', reason: '页面已有内容，默认跳过' }]);
  });
});

describe('matching safety rules', () => {
  it('never guesses ambiguous labels and counts them separately', () => {
    const { scan } = scanHtml(`<!doctype html><html><body>
      <label for="name">中文姓名 English Name</label><input id="name" type="text">
    </body></html>`);
    const profile = makeProfile({ studentNameZh: '陈小美', fullNameEn: 'Chan Siu Mei', surnameEn: 'Chan', givenNameEn: 'Siu Mei' });
    const result = matchFields(scan.fields, profile);
    const match = result.matches[0]!;
    expect(match.status).toBe('ambiguous');
    expect(match.key).toBeNull();
    expect(match.value).toBeNull();
    expect(match.fillValue).toBeNull();
    expect(match.candidates.sort()).toEqual(['fullNameEn', 'studentNameZh']);
    expect(match.reason).toContain('同时匹配多个字段');
    expect(result.summary.ambiguous).toBe(1);
    const plan = buildFillPlan(result.matches, [match.fieldId]);
    expect(plan.actions).toEqual([]);
    expect(plan.summary.skippedUnavailable).toBe(1);
  });

  it('downgrades weak labels and needs_review profile fields to confirm', () => {
    const { scan } = scanHtml(`<!doctype html><html><body>
      <input type="email" name="email" placeholder="Email">
      <label for="surname">Surname</label><input id="surname" type="text">
    </body></html>`);
    const profile = makeProfile({ email: 'a@example.com', surnameEn: 'Chan' }, 'needs_review');
    const result = matchFields(scan.fields, profile);
    const email = result.matches.find((match) => match.kind === 'email')!;
    expect(email).toMatchObject({ status: 'confirm', key: 'email', fillValue: 'a@example.com', confidence: 0.6 });
    expect(email.reason).toContain('弱提示');
    const surname = result.matches.find((match) => match.label === 'Surname')!;
    expect(surname.status).toBe('confirm');
    expect(surname.reason).toContain('档案');
    expect(result.summary).toMatchObject({ auto: 0, confirm: 2 });
  });

  it('reports missing profile values as unmatched and never fills other fields', () => {
    const { scan } = scanHtml(`<!doctype html><html><body>
      <label for="name">學生中文姓名</label><input id="name" type="text">
    </body></html>`);
    const profile = makeProfile({ email: 'a@example.com' });
    const match = matchField(scan.fields[0]!, profile);
    expect(match).toMatchObject({
      status: 'unmatched',
      key: 'studentNameZh',
      value: null,
      fillValue: null,
      reason: '档案中缺少「学生中文姓名」',
    });
  });

  it('selects radio/select options by value, label or gender alias and refuses unknown options', () => {
    const { scan } = scanHtml(`<!doctype html><html><body>
      <label for="gender">Gender</label>
      <select id="gender"><option value="">--</option><option value="F">女</option><option value="M">男</option></select>
      <label for="gender2">Gender</label>
      <select id="gender2"><option value="">--</option><option value="x">Unknown</option></select>
      <label for="gender3">Gender</label>
      <select id="gender3"><option value="">--</option><option value="1">Female (full-time)</option><option value="2">Female (part-time)</option></select>
    </body></html>`);
    const profile = makeProfile({ gender: 'Female' });
    const result = matchFields(scan.fields, profile);

    const semantic = result.matches[0]!;
    expect(semantic).toMatchObject({ status: 'auto', key: 'gender', fillValue: 'F', confidence: 0.95 });
    expect(semantic.reason).toContain('性别');

    const unknown = result.matches[1]!;
    expect(unknown).toMatchObject({ status: 'unmatched', key: 'gender', fillValue: null });
    expect(unknown.reason).toBe('选项中没有与「Female」匹配的选项');

    const multiple = result.matches[2]!;
    expect(multiple).toMatchObject({ status: 'unmatched', fillValue: null });
    expect(multiple.reason).toBe('选项中没有与「Female」匹配的选项');
  });

  it('checks field-kind compatibility for email, tel, date, number and unknown controls', () => {
    const { scan } = scanHtml(`<!doctype html><html><body>
      <label for="email">Email Address</label><input id="email" type="email">
      <label for="phone">Contact Telephone</label><input id="phone" type="tel">
      <label for="dob">Date of Birth</label><input id="dob" type="date">
      <label for="grade">Current Grade</label><input id="grade" type="number">
    </body></html>`);
    const bad = makeProfile({
      email: 'not-an-email',
      phone: '123',
      dateOfBirth: 'not-a-date',
      currentGrade: 'Primary 5',
    });
    const badResult = matchFields(scan.fields, bad);
    expect(badResult.matches.map((match) => match.reason)).toEqual([
      '字段类型为邮箱，与档案字段不匹配',
      '字段类型为电话，与档案字段不匹配',
      '字段类型为日期，与档案字段不匹配',
      '字段类型为数字，与档案字段不匹配',
    ]);
    expect(badResult.matches.every((match) => match.status === 'unmatched' && match.fillValue === null)).toBe(true);

    const good = makeProfile({
      email: 'Parent@Example.com',
      phone: '6123 4567',
      dateOfBirth: '18/03/2015',
      currentGrade: '5',
    });
    const goodResult = matchFields(scan.fields, good);
    expect(goodResult.matches.map((match) => match.fillValue)).toEqual([
      'parent@example.com',
      '61234567',
      '2015-03-18',
      '5',
    ]);

    const unknownField: FormField = {
      id: 'x0',
      kind: 'unknown',
      inputType: 'color',
      label: 'Email Address',
      labelSource: 'label',
      labelStrength: 'strong',
      name: 'email',
      elementId: 'email',
      required: false,
      options: [],
      currentValue: '',
      hasValue: false,
      groupName: null,
    };
    expect(matchField(unknownField, good)).toMatchObject({
      status: 'unmatched',
      fillValue: null,
      reason: '不支持的控件类型，未填写',
    });
  });

  it('skips checkboxes by default and formats list values with confirm status', async () => {
    const { scan } = scanHtml(`<!doctype html><html><body>
      <label><input type="checkbox" name="consent" value="yes"> I agree</label>
      <label for="lang">Languages</label><textarea id="lang"></textarea>
      <label for="edu">Education History</label><textarea id="edu"></textarea>
      <label for="awards">Awards</label><textarea id="awards"></textarea>
    </body></html>`);
    const listProfile = await loadFixtureProfile('sample-student-d');
    const result = matchFields(scan.fields, listProfile);

    expect(result.matches[0]).toMatchObject({ status: 'skipped', key: null, fillValue: null, reason: '复选框默认不自动勾选' });
    expect(result.matches[1]).toMatchObject({
      status: 'confirm',
      key: 'languages',
      fillValue: '粤语\n英语\n普通话',
    });
    expect(result.matches[1]?.reason).toContain('列表内容格式');
    expect(result.matches[2]).toMatchObject({
      status: 'confirm',
      key: 'educationHistory',
      fillValue: 'Example Lutheran Primary School - Primary (2018-2025)\nExample Music Academy - Piano (2022-2024)',
    });
    expect(result.matches[3]).toMatchObject({
      status: 'confirm',
      key: 'awards',
      fillValue: '校际朗诵比赛冠军 (2024)\n全港数学挑战赛金奖 (2023)',
    });
    expect(result.summary).toMatchObject({ skipped: 1, confirm: 3 });
  });

  it('uses Chinese name for HKID-name fields when no English name exists, and synthesizes full English name otherwise', async () => {
    const dom = new JSDOM(`<!doctype html><html><body>
      <input name="hkid_name" type="text" aria-label="Name as shown on HKID">
      <input name="name_zh" type="text" aria-label="中文姓名">
    </body></html>`);
    const scan = scanForm(dom.window.document);

    const chineseOnly = makeProfile({ studentNameZh: '陈小美' });
    const chineseOnlyResult = matchFields(scan.fields, chineseOnly);
    expect(chineseOnlyResult.matches[0]).toMatchObject({
      status: 'confirm',
      key: 'studentNameZh',
      fillValue: '陈小美',
    });

    const listProfile = await loadFixtureProfile('sample-student-d');
    const withoutFullName = withField(listProfile, 'fullNameEn', null);
    const synthResult = matchFields(scan.fields, withoutFullName);
    expect(synthResult.matches[0]).toMatchObject({
      status: 'confirm',
      key: 'fullNameEn',
      fillValue: 'Chiu Siu On',
    });
  });
});

describe('site adapters', () => {
  const adapter: SiteAdapter = {
    id: 'fixture-school',
    name: '示例学校',
    domains: ['admissions.example-school.hk/apply'],
    rules: [
      { id: 'email-confirm', match: { name: /^email$/ }, key: 'email', status: 'confirm', note: '站点规则：邮箱需确认' },
      { id: 'skip-level', match: { name: /^applying_level$/ }, status: 'skip', note: '申请年级不在档案中' },
    ],
    ignore: [{ name: /^home_tel$/, note: '站点规则：不填住宅电话' }],
    limitations: ['仅适用于虚构示例站'],
  };

  it('matches URLs by host and path prefix', () => {
    expect(adapterMatchesUrl(adapter, 'https://admissions.example-school.hk/apply/step-1')).toBe(true);
    expect(adapterMatchesUrl(adapter, 'https://admissions.example-school.hk/other')).toBe(false);
    expect(adapterMatchesUrl(adapter, 'https://other.example-school.hk/apply')).toBe(false);
    expect(resolveSiteAdapter('https://admissions.example-school.hk/apply', [adapter])?.id).toBe('fixture-school');
    expect(resolveSiteAdapter('https://example.com/apply', [adapter])).toBeNull();
    expect(resolveSiteAdapter('https://admissions.example-school.hk/apply')).toBeNull();
  });

  it('applies adapter ignore and field rules before generic matching', async () => {
    const profile = await loadFixtureProfile('sample-student-a');
    const { scan } = scanHtml(loadFixtureHtml('portals/sample-application-form/index.html'));
    const result = matchFields(scan.fields, profile, { adapter });

    const email = result.matches.find((match) => match.label === 'Email Address')!;
    expect(email).toMatchObject({
      status: 'confirm',
      key: 'email',
      fillValue: 'chan.siumei@example.com',
      confidence: 0.98,
    });
    expect(email.reason).toBe('站点规则：邮箱需确认');

    const homeTel = result.matches.find((match) => match.label === 'Home telephone (evening)')!;
    expect(homeTel).toMatchObject({
      status: 'skipped',
      key: null,
      fillValue: null,
      reason: '站点规则：不填住宅电话',
    });

    const level = result.matches.find((match) => match.kind === 'select')!;
    expect(level).toMatchObject({ status: 'skipped', reason: '申请年级不在档案中' });

    const nameZh = result.matches.find((match) => match.fieldId === 'f0')!;
    expect(nameZh.status).toBe('auto');

    expect(summarizeMatches(result.matches)).toEqual({
      total: 13,
      auto: 8,
      confirm: 2,
      ambiguous: 0,
      unmatched: 1,
      skipped: 2,
      existing: 0,
      fillable: 10,
    });
  });
});
