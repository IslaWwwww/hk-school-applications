import { JSDOM } from 'jsdom';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  FIELD_DICTIONARY,
  findResumeLabelKey,
  getFieldDefinition,
  matchLabelToFields,
  normalizeLabel,
} from '../src/domain/field-dictionary.ts';
import {
  applyUserScalarEdit,
  confirmProfileField,
  createEmptyProfile,
  getScalarValue,
  profileStats,
  profileToFieldMap,
  withField,
} from '../src/domain/profile.ts';
import { CANONICAL_FIELD_KEYS, type CanonicalFieldKey } from '../src/domain/types.ts';
import {
  normalizeWhitespace,
  validateByType,
  validateDate,
  validateEmail,
  validateGender,
  validateHkid,
  validatePhone,
  validateYear,
} from '../src/domain/validators.ts';

describe('field dictionary', () => {
  it('defines exactly one entry per canonical key', () => {
    const keys = FIELD_DICTIONARY.map((definition) => definition.key);
    expect(new Set(keys).size).toBe(keys.length);
    expect([...keys].sort()).toEqual([...CANONICAL_FIELD_KEYS].sort());
  });

  it('marks the 13 core fields expected by the M0 baseline', () => {
    const core = FIELD_DICTIONARY.filter((definition) => definition.core).map((d) => d.key);
    expect(core.sort()).toEqual(
      [
        'address',
        'currentGrade',
        'currentSchool',
        'dateOfBirth',
        'email',
        'fatherNameZh',
        'gender',
        'givenNameEn',
        'motherNameZh',
        'nationality',
        'phone',
        'studentNameZh',
        'surnameEn',
      ].sort(),
    );
  });

  it('has non-empty normalized aliases without duplicates inside a field', () => {
    for (const definition of FIELD_DICTIONARY) {
      const aliases = [...definition.aliases, ...definition.resumeLabels].map(normalizeLabel);
      expect(aliases.every((alias) => alias.length > 0)).toBe(true);
      expect(new Set(definition.aliases.map(normalizeLabel)).size).toBe(definition.aliases.length);
    }
  });

  it('normalizes labels: full-width punctuation, case, apostrophes', () => {
    expect(normalizeLabel('  Student Name (Chinese) * ')).toBe('student name chinese');
    expect(normalizeLabel('學生中文姓名：')).toBe('學生中文姓名');
    expect(normalizeLabel("Father's Name")).toBe('fathers name');
    expect(normalizeLabel('Date of Birth？')).toBe('date of birth');
  });

  it('matches exact aliases with score 1', () => {
    const cases: Array<[string, CanonicalFieldKey]> = [
      ['Student Name (Chinese)', 'studentNameZh'],
      ['學生中文姓名 Student Name (Chinese)', 'studentNameZh'],
      ['中文姓名', 'studentNameZh'],
      ['Surname', 'surnameEn'],
      ['Given Name', 'givenNameEn'],
      ['Date of Birth', 'dateOfBirth'],
      ['Gender', 'gender'],
      ['Email Address', 'email'],
      ['Contact Telephone', 'phone'],
      ['Home Address', 'address'],
      ['Current School', 'currentSchool'],
      ['Nationality', 'nationality'],
    ];
    for (const [label, key] of cases) {
      const top = matchLabelToFields(label)[0];
      expect(top?.key, label).toBe(key);
      expect(top && top.score >= 0.85, label).toBe(true);
    }
    expect(matchLabelToFields('Surname')[0]).toEqual({
      key: 'surnameEn',
      score: 1,
      matchedAlias: 'surname',
    });
  });

  it('does not map application-level or evening-phone labels to profile fields', () => {
    expect(matchLabelToFields('Level Applying For')).toEqual([]);
    expect(matchLabelToFields('Home telephone (evening)')).toEqual([]);
  });

  it('findResumeLabelKey resolves resume labels', () => {
    expect(findResumeLabelKey('中文姓名')).toBe('studentNameZh');
    expect(findResumeLabelKey('家长邮箱')).toBe('email');
    expect(findResumeLabelKey('学校')).toBe('currentSchool');
    expect(findResumeLabelKey('英文姓名')).toBe('fullNameEn');
    expect(findResumeLabelKey('父亲')).toBe('fatherNameZh');
    expect(findResumeLabelKey('不存在的标签')).toBeNull();
  });

  it('covers at least 80% of strong-labeled fields in the M0 portal snapshot', () => {
    const fixturePath = fileURLToPath(
      new URL('../fixtures/portals/sample-application-form/index.html', import.meta.url),
    );
    const dom = new JSDOM(readFileSync(fixturePath, 'utf8'));
    const document = dom.window.document;
    const labels: string[] = [];
    const seenRadioGroups = new Set<string>();

    for (const control of document.querySelectorAll('input, textarea, select')) {
      const type = (control.getAttribute('type') ?? 'text').toLowerCase();
      if (['hidden', 'submit', 'button', 'reset', 'image', 'file', 'password'].includes(type)) {
        continue;
      }
      if (type === 'radio') {
        const name = control.getAttribute('name') ?? '';
        if (seenRadioGroups.has(name)) continue;
        seenRadioGroups.add(name);
        const legend = control.closest('fieldset')?.querySelector('legend');
        if (legend?.textContent) labels.push(legend.textContent);
        continue;
      }
      const id = control.getAttribute('id');
      const explicit = id
        ? [...document.querySelectorAll('label[for]')].find((l) => l.getAttribute('for') === id)
        : undefined;
      const text = (
        explicit?.textContent ??
        control.getAttribute('aria-label') ??
        control.closest('label')?.textContent ??
        ''
      ).trim();
      if (text) labels.push(text);
    }

    expect(labels).toHaveLength(11);
    const matched = labels.map((label) => matchLabelToFields(label)[0]?.key);
    const coveredKeys = matched.filter((key): key is CanonicalFieldKey => key !== undefined);
    expect(coveredKeys.length / labels.length).toBeGreaterThanOrEqual(0.8);
    expect(coveredKeys).toContain('studentNameZh');
    expect(coveredKeys).toContain('gender');
    expect(coveredKeys).not.toContain('currentGrade');
  });

  it('getFieldDefinition throws on unknown keys', () => {
    expect(() => getFieldDefinition('nope' as CanonicalFieldKey)).toThrow('Unknown canonical field');
  });
});

describe('validators', () => {
  it('normalizeWhitespace applies NFKC and collapses spaces', () => {
    expect(normalizeWhitespace('  ＡＢＣ   123\u3000 ')).toBe('ABC 123');
  });

  it('validates email literally', () => {
    expect(validateEmail('  Parent@Example.COM ')).toEqual({
      ok: true,
      value: 'parent@example.com',
    });
    expect(validateEmail('not-an-email')).toEqual({ ok: false, reason: '邮箱格式无效' });
  });

  it('validates phone literally', () => {
    expect(validatePhone('+852 6123 4567')).toEqual({ ok: true, value: '+852 6123 4567' });
    expect(validatePhone('(+852) 6123-4567')).toEqual({ ok: true, value: '+852 6123 4567' });
    expect(validatePhone('61234567')).toEqual({ ok: true, value: '61234567' });
    expect(validatePhone('+86 138 0013 8000')).toEqual({ ok: true, value: '+8613800138000' });
    expect(validatePhone('12345').ok).toBe(false);
  });

  it('validates date literally and rejects impossible dates', () => {
    expect(validateDate('2015-03-18')).toEqual({ ok: true, value: '2015-03-18' });
    expect(validateDate('18/03/2015')).toEqual({ ok: true, value: '2015-03-18' });
    expect(validateDate('2015/3/8')).toEqual({ ok: true, value: '2015-03-08' });
    expect(validateDate('18-03-2015')).toEqual({ ok: true, value: '2015-03-18' });
    expect(validateDate('2015-02-30')).toEqual({ ok: false, reason: '出生日期不是有效日期' });
    expect(validateDate('31/02/2015').ok).toBe(false);
    expect(validateDate('18 March 2015').ok).toBe(false);
  });

  it('validates gender literally', () => {
    expect(validateGender('女')).toEqual({ ok: true, value: 'Female' });
    expect(validateGender('F')).toEqual({ ok: true, value: 'Female' });
    expect(validateGender('男')).toEqual({ ok: true, value: 'Male' });
    expect(validateGender('boy')).toEqual({ ok: true, value: 'Male' });
    expect(validateGender('other').ok).toBe(false);
    expect(validateByType('enum', 'female')).toEqual({ ok: true, value: 'Female' });
  });

  it('validates and normalizes HKID literally', () => {
    expect(validateHkid('a123456 7')).toEqual({ ok: true, value: 'A123456(7)' });
    expect(validateHkid('A123456(7)')).toEqual({ ok: true, value: 'A123456(7)' });
    expect(validateHkid('AB9876543')).toEqual({ ok: true, value: 'AB987654(3)' });
    expect(validateHkid('123').ok).toBe(false);
  });

  it('validates year literally', () => {
    expect(validateYear('2014')).toEqual({ ok: true, value: '2014' });
    expect(validateYear('14').ok).toBe(false);
  });
});

describe('profile operations', () => {
  it('creates an empty profile with all fields blank', () => {
    const profile = createEmptyProfile('resume.md', '2026-01-01T00:00:00.000Z', 'rules');
    expect(profile.fields).toEqual({});
    expect(profileStats(profile)).toEqual({
      total: CANONICAL_FIELD_KEYS.length,
      ok: 0,
      needsReview: 0,
      blank: CANONICAL_FIELD_KEYS.length,
      coreOk: 0,
      coreTotal: 13,
    });
  });

  it('withField returns a new profile and does not mutate the input', () => {
    const profile = createEmptyProfile();
    const next = withField(profile, 'studentNameZh', {
      value: '陈小美',
      confidence: 0.95,
      sourceSnippet: '中文姓名：陈小美',
      status: 'ok',
      updatedBy: 'parser',
    });
    expect(profile.fields.studentNameZh).toBeUndefined();
    expect(next.fields.studentNameZh?.value).toBe('陈小美');
    expect(getScalarValue(next, 'studentNameZh')).toBe('陈小美');
    const cleared = withField(next, 'studentNameZh', null);
    expect(cleared.fields.studentNameZh).toBeUndefined();
  });

  it('user edits validate, normalize, confirm and log corrections', () => {
    const base = withField(createEmptyProfile(), 'email', {
      value: 'old@example.com',
      confidence: 0.7,
      sourceSnippet: '家长邮箱：old@example.com',
      status: 'needs_review',
      updatedBy: 'parser',
    });

    const edit = applyUserScalarEdit(base, 'email', '  New@Example.com ', '2026-12-15T00:00:00.000Z');
    expect(edit.ok).toBe(true);
    if (!edit.ok) return;
    expect(edit.correction).toEqual({
      key: 'email',
      previousValue: 'old@example.com',
      nextValue: 'new@example.com',
      correctedAt: '2026-12-15T00:00:00.000Z',
    });
    const field = edit.profile.fields.email;
    expect(field).toEqual({
      value: 'new@example.com',
      confidence: 1,
      sourceSnippet: null,
      status: 'ok',
      updatedBy: 'user',
    });

    const repeat = applyUserScalarEdit(edit.profile, 'email', 'new@example.com');
    expect(repeat.ok).toBe(true);
    if (repeat.ok) {
      expect(repeat.correction).toBeNull();
      expect(repeat.profile).toEqual(edit.profile);
    }
  });

  it('user edits reject invalid values without touching the profile', () => {
    const profile = createEmptyProfile();
    const edit = applyUserScalarEdit(profile, 'email', 'bad');
    expect(edit).toEqual({ ok: false, reason: '邮箱格式无效' });
    expect(profile.fields).toEqual({});
  });

  it('user edits normalize gender and date values', () => {
    const gender = applyUserScalarEdit(createEmptyProfile(), 'gender', '女');
    expect(gender.ok && gender.profile.fields.gender?.value).toBe('Female');
    const dob = applyUserScalarEdit(createEmptyProfile(), 'dateOfBirth', '18/03/2015');
    expect(dob.ok && dob.profile.fields.dateOfBirth?.value).toBe('2015-03-18');
  });

  it('clearing a filled scalar field removes it and logs a correction', () => {
    const base = withField(createEmptyProfile(), 'phone', {
      value: '61234567',
      confidence: 0.9,
      sourceSnippet: '联络电话：61234567',
      status: 'ok',
      updatedBy: 'parser',
    });
    const cleared = applyUserScalarEdit(base, 'phone', '   ');
    expect(cleared.ok).toBe(true);
    if (!cleared.ok) return;
    expect(cleared.profile.fields.phone).toBeUndefined();
    expect(cleared.correction?.previousValue).toBe('61234567');
    expect(cleared.correction?.nextValue).toBeNull();

    const blankOnEmpty = applyUserScalarEdit(createEmptyProfile(), 'phone', '');
    expect(blankOnEmpty.ok && blankOnEmpty.correction).toBeNull();
  });

  it('confirmProfileField promotes needs_review to ok and ignores blanks', () => {
    const base = withField(createEmptyProfile(), 'address', {
      value: 'Flat 8B, 12 Example Road',
      confidence: 0.78,
      sourceSnippet: '住址：Flat 8B, 12 Example Road',
      status: 'needs_review',
      updatedBy: 'parser',
    });
    const confirmed = confirmProfileField(base, 'address');
    expect(confirmed.fields.address?.status).toBe('ok');
    expect(base.fields.address?.status).toBe('needs_review');
    const blank = createEmptyProfile();
    expect(confirmProfileField(blank, 'address')).toBe(blank);
  });

  it('profileToFieldMap returns only non-null values', () => {
    const profile = withField(withField(createEmptyProfile(), 'gender', {
      value: 'Female',
      confidence: 1,
      sourceSnippet: null,
      status: 'ok',
      updatedBy: 'user',
    }), 'studentNameZh', {
      value: null,
      confidence: 0,
      sourceSnippet: null,
      status: 'needs_review',
      updatedBy: 'parser',
    });
    expect(profileToFieldMap(profile)).toEqual({ gender: 'Female' });
    expect(getFieldDefinition('gender').labelZh).toBe('性别');
  });
});
