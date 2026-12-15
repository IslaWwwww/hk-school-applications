import { describe, expect, it } from 'vitest';
import { formatRate } from '../src/probe/format.ts';
import {
  gradeResumeCase,
  normalizeFieldValue,
  renderResumeReport,
  summarizeResume,
} from '../src/probe/resume-metrics.ts';

describe('normalizeFieldValue', () => {
  it('trims, collapses whitespace and normalizes full-width characters', () => {
    expect(normalizeFieldValue('  陈　小美 \n')).toBe('陈 小美');
    expect(normalizeFieldValue('ＡＢＣ １２３')).toBe('ABC 123');
  });
});

describe('gradeResumeCase', () => {
  it('separates correct, wrong and missing fields', () => {
    const grade = gradeResumeCase(
      'student-a',
      {
        studentNameZh: '陈小美',
        dateOfBirth: '2015-03-18',
        email: 'a@example.com',
        phone: '+852 6123 4567',
      },
      { studentNameZh: ' 陈小美 ', dateOfBirth: '2015-03-19', email: 'a@example.com' },
    );

    expect(grade.outcomes).toEqual([
      { kind: 'correct', field: 'studentNameZh', expected: '陈小美' },
      { kind: 'wrong', field: 'dateOfBirth', expected: '2015-03-18', predicted: '2015-03-19' },
      { kind: 'correct', field: 'email', expected: 'a@example.com' },
      { kind: 'missing', field: 'phone', expected: '+852 6123 4567' },
    ]);
  });

  it('treats an empty predicted value as missing', () => {
    const grade = gradeResumeCase('case', { gender: 'Female' }, { gender: '   ' });
    expect(grade.outcomes).toEqual([{ kind: 'missing', field: 'gender', expected: 'Female' }]);
  });

  it('rejects an empty expected value', () => {
    expect(() => gradeResumeCase('case', { gender: '' }, {})).toThrow('case.gender');
  });
});

describe('summarizeResume', () => {
  it('aggregates totals and per-field stats across cases', () => {
    const grades = [
      gradeResumeCase('a', { name: '陈小美', dob: '2015-03-18' }, { name: '陈小美', dob: '2015-03-19' }),
      gradeResumeCase('b', { name: 'Chan Siu Mei', dob: '2015-03-18' }, { name: 'Chan Siu Mei' }),
    ];
    const summary = summarizeResume(grades);
    expect({
      total: summary.total,
      correct: summary.correct,
      wrong: summary.wrong,
      missing: summary.missing,
    }).toEqual({ total: 4, correct: 2, wrong: 1, missing: 1 });
    expect(summary.byField).toEqual([
      { field: 'dob', total: 2, correct: 0, wrong: 1, missing: 1 },
      { field: 'name', total: 2, correct: 2, wrong: 0, missing: 0 },
    ]);
  });
});

describe('renderResumeReport', () => {
  it('renders totals and problem details', () => {
    const summary = summarizeResume([
      gradeResumeCase(
        'a',
        { name: '陈小美', dob: '2015-03-18' },
        { name: '陈小美', dob: '2015-03-17' },
      ),
    ]);
    const report = renderResumeReport(summary);
    expect(report).toContain('| 字段总数 | 2 |');
    expect(report).toContain('| 正确 | 1（50.0%） |');
    expect(report).toContain('| 错填 | 1（50.0%） |');
    expect(report).toContain('- 错填 `dob`：期望「2015-03-18」，预测「2015-03-17」');
  });
});

describe('formatRate', () => {
  it('formats ratios and handles zero totals', () => {
    expect(formatRate(1, 3)).toBe('33.3%');
    expect(formatRate(0, 0)).toBe('0.0%');
  });
});
