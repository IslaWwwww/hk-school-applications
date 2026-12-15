import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { JSDOM } from 'jsdom';
import { beforeAll, describe, expect, it } from 'vitest';
import { resolveSiteAdapter } from '../src/adapters/registry.ts';
import type { SiteAdapter } from '../src/adapters/types.ts';
import { buildFillPlan, matchFields } from '../src/matching/matcher.ts';
import { scanForm, type ScannedForm } from '../src/matching/scan-form.ts';
import type { MatchResult } from '../src/matching/types.ts';
import {
  buildFixtureProfile,
  evaluatePortalMatches,
  expectationKeyOfField,
  type PortalExpected,
  type PortalMatchReport,
} from '../src/probe/matching-metrics.ts';

const fixtureRoot = fileURLToPath(new URL('../fixtures/', import.meta.url));
const portalsRoot = `${fixtureRoot}portals`;

interface LoadedPortal {
  site: string;
  expected: PortalExpected;
  dom: JSDOM;
  scan: ScannedForm;
  adapter: SiteAdapter | null;
  result: MatchResult;
  report: PortalMatchReport;
}

function loadPortal(site: string): LoadedPortal {
  const expected = JSON.parse(
    readFileSync(`${portalsRoot}/${site}/expected.json`, 'utf8'),
  ) as PortalExpected;
  const html = readFileSync(`${portalsRoot}/${site}/${expected.fixture}`, 'utf8');
  const dom = new JSDOM(html, {
    url: expected.url,
    runScripts: 'dangerously',
    pretendToBeVisual: true,
  });
  const resumeExpected = JSON.parse(
    readFileSync(`${fixtureRoot}resumes/${expected.profileCase}/expected.json`, 'utf8'),
  ) as { fields: Record<string, unknown> };
  const profile = buildFixtureProfile(resumeExpected.fields, {
    sourceFileName: `${expected.profileCase}/resume.md`,
  });
  const scan = scanForm(dom.window.document);
  const adapter = resolveSiteAdapter(expected.url);
  const result = matchFields(scan.fields, profile, { adapter });
  const report = evaluatePortalMatches(scan.fields, result, expected);
  return { site, expected, dom, scan, adapter, result, report };
}

const portalSites = readdirSync(portalsRoot, { withFileTypes: true })
  .filter((entry) => entry.isDirectory())
  .map((entry) => entry.name)
  .sort();

describe('fictional site adapters', () => {
  it('discovers all fictional portal fixtures', () => {
    expect(portalSites).toEqual([
      'brightpath-primary',
      'harbour-secondary',
      'sample-application-form',
      'sunrise-primary',
    ]);
  });

  it('resolves adapters only for their configured fictional domains and path prefixes', () => {
    expect(resolveSiteAdapter('https://apply.brightpath-primary.example.hk/admission/form')?.id).toBe(
      'brightpath-primary',
    );
    expect(resolveSiteAdapter('https://apply.brightpath-primary.example.hk/other/form')).toBeNull();
    expect(resolveSiteAdapter('https://admissions.harbour-secondary.example.hk/s1/apply')?.id).toBe(
      'harbour-secondary',
    );
    expect(resolveSiteAdapter('https://admissions.harbour-secondary.example.hk/s2/apply')).toBeNull();
    expect(resolveSiteAdapter('https://e-admission.sunrise-primary.example.hk/p1/form')?.id).toBe(
      'sunrise-primary',
    );
    expect(resolveSiteAdapter('https://admissions.example-school.hk/apply')).toBeNull();
  });

  for (const site of portalSites) {
    it(`matches ${site} fixture exactly as expected without unsafe fills`, () => {
      const loaded = loadPortal(site);
      try {
        expect(loaded.adapter?.id ?? null).toBe(loaded.expected.adapterId);
        expect(loaded.report.outcomes.filter((outcome) => outcome.kind !== 'correct')).toEqual([]);
        expect(loaded.report.summaryMismatches).toEqual([]);
        expect(loaded.result.summary).toEqual(loaded.expected.expectedSummary);
        expect(loaded.report.matchAccuracy).toBe(1);
        expect(loaded.report.keyAccuracy).toBe(1);
        expect(loaded.report.fillPrecision).toBe(1);
        expect(loaded.report.structureAccuracy).toBe(1);
        expect(loaded.report.labeledFields).toBe(
          loaded.scan.fields.length - (loaded.expected.unlabeledFields ?? 0),
        );
        expect(loaded.report.counts.ambiguousAutoFilled).toBe(0);
        expect(loaded.report.counts.nonFillableAutoFilled).toBe(0);
        expect(loaded.report.counts.wrongFillValue).toBe(0);
        expect(loaded.report.counts.confirmAutoFilled).toBe(0);
        expect(loaded.report.gatePassed).toBe(true);
      } finally {
        loaded.dom.window.close();
      }
    });
  }

  it('brightpath-primary scans a shadow DOM field, skips entry level, and guards prefilled email', () => {
    const loaded = loadPortal('brightpath-primary');
    try {
      const byKey = new Map(
        loaded.scan.fields.map((field, index) => [expectationKeyOfField(field), loaded.result.matches[index]!]),
      );
      expect(byKey.get('guardian_phone')).toMatchObject({
        status: 'auto',
        key: 'guardianPhone',
        fillValue: '66778899',
        hasExistingValue: false,
      });
      expect(byKey.get('student_name_en')).toMatchObject({
        status: 'confirm',
        key: 'fullNameEn',
        fillValue: 'Chiu, Siu On',
        confidence: 0.98,
      });
      expect(byKey.get('student_name_en')?.reason).toContain('出生证明书');
      expect(byKey.get('entry_level')).toMatchObject({
        status: 'skipped',
        key: null,
        fillValue: null,
      });
      expect(byKey.get('entry_level')?.reason).toContain('手动选择');
      expect(byKey.get('email')).toMatchObject({
        status: 'auto',
        fillValue: 'chiu.siuon@example.com',
        hasExistingValue: true,
      });

      const autoNonExisting = loaded.result.matches
        .filter((match) => match.status === 'auto' && !match.hasExistingValue)
        .map((match) => match.fieldId);
      const defaultPlan = buildFillPlan(loaded.result.matches, autoNonExisting);
      expect(defaultPlan.actions).toHaveLength(7);
      expect(defaultPlan.actions.some((action) => action.key === 'email')).toBe(false);

      const withEmail = buildFillPlan(
        loaded.result.matches,
        [...autoNonExisting, byKey.get('email')!.fieldId],
      );
      expect(withEmail.summary.skippedExisting).toBe(1);
      expect(withEmail.summary.actions).toBe(7);

      const overwritePlan = buildFillPlan(
        loaded.result.matches,
        [...autoNonExisting, byKey.get('email')!.fieldId],
        { overwriteExisting: true },
      );
      expect(overwritePlan.summary.actions).toBe(8);
      expect(overwritePlan.actions.find((action) => action.key === 'email')).toMatchObject({
        value: 'chiu.siuon@example.com',
        overwrite: true,
      });
    } finally {
      loaded.dom.window.close();
    }
  });

  it('harbour-secondary treats placeholder phone as confirm and ignores site reference field', () => {
    const loaded = loadPortal('harbour-secondary');
    try {
      const byKey = new Map(
        loaded.scan.fields.map((field, index) => [expectationKeyOfField(field), loaded.result.matches[index]!]),
      );
      const givenField = loaded.scan.fields.find(
        (field, index) => loaded.result.matches[index]?.fieldId === byKey.get('given_name')?.fieldId,
      );
      expect(byKey.get('student_mobile')).toMatchObject({
        status: 'confirm',
        key: 'phone',
        confidence: 0.6,
        fillValue: '+852 6987 6543',
      });
      expect(byKey.get('student_mobile')?.reason).toContain('placeholder');
      expect(byKey.get('guardian_name_zh')).toMatchObject({
        status: 'confirm',
        key: 'fatherNameZh',
        fillValue: '吳大偉',
        confidence: 0.98,
      });
      expect(byKey.get('ref_no')).toMatchObject({ status: 'skipped', key: null, fillValue: null });
      expect(byKey.get('ref_no')?.reason).toContain('校方系统生成');
      expect(givenField?.labelSource).toBe('aria-label');
    } finally {
      loaded.dom.window.close();
    }
  });

  it('sunrise-primary never plans ambiguous or unselected confirm fields for filling', () => {
    const loaded = loadPortal('sunrise-primary');
    try {
      const byKey = new Map(
        loaded.scan.fields.map((field, index) => [expectationKeyOfField(field), loaded.result.matches[index]!]),
      );
      const ambiguous = byKey.get('alt_name')!;
      expect(ambiguous.status).toBe('ambiguous');
      expect(ambiguous.key).toBeNull();
      expect(ambiguous.fillValue).toBeNull();
      expect([...ambiguous.candidates].sort()).toEqual(['fullNameEn', 'studentNameZh']);

      const plan = buildFillPlan(
        loaded.result.matches,
        loaded.result.matches.map((match) => match.fieldId),
      );
      expect(plan.actions.some((action) => action.fieldId === ambiguous.fieldId)).toBe(false);
      expect(plan.summary.skippedExisting).toBe(0);
      expect(plan.actions).toHaveLength(11);
      expect(plan.skipped.some((entry) => entry.fieldId === ambiguous.fieldId)).toBe(true);

      const autoOnly = loaded.result.matches
        .filter((match) => match.status === 'auto')
        .map((match) => match.fieldId);
      const autoPlan = buildFillPlan(loaded.result.matches, autoOnly);
      expect(autoPlan.actions).toHaveLength(9);
      expect(autoPlan.actions.some((action) => action.key === 'awards')).toBe(false);
      expect(autoPlan.actions.some((action) => action.key === 'fullNameEn')).toBe(false);
      expect(byKey.get('awards')?.fillValue).toBe('校际绘画比赛优异奖 (2024)');
      expect(byKey.get('awards')?.status).toBe('confirm');
    } finally {
      loaded.dom.window.close();
    }
  });
});

describe('evaluatePortalMatches', () => {
  it('flags wrong key, wrong status and unsafe fills in a tampered report', () => {
    const loaded = loadPortal('sunrise-primary');
    try {
      const tampered = {
        ...loaded.result,
        matches: loaded.result.matches.map((match, index) => {
          if (index === 2) {
            return {
              ...match,
              status: 'auto' as const,
              key: 'studentNameZh' as const,
              fillValue: '何小柔',
            };
          }
          return match;
        }),
      };
      const report = evaluatePortalMatches(loaded.scan.fields, tampered, loaded.expected);
      expect(report.gatePassed).toBe(false);
      expect(report.counts.ambiguousAutoFilled).toBe(1);
      expect(report.counts.nonFillableAutoFilled).toBe(1);
      expect(report.counts.wrongFillValue).toBe(1);
      expect(report.counts.wrongStatus).toBe(1);
      const ambiguousOutcome = report.outcomes.find((outcome) => outcome.fieldKey === 'alt_name');
      expect(ambiguousOutcome?.kind).not.toBe('correct');
    } finally {
      loaded.dom.window.close();
    }
  });
});
