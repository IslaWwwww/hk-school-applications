import type { CanonicalFieldKey } from '../domain/types.ts';

export interface AdapterRuleMatch {
  label?: RegExp;
  name?: RegExp;
  elementId?: RegExp;
}

export interface AdapterFieldRule {
  id: string;
  match: AdapterRuleMatch;
  key?: CanonicalFieldKey;
  status?: 'auto' | 'confirm' | 'skip';
  note?: string;
}

export interface AdapterIgnoreRule {
  label?: RegExp;
  name?: RegExp;
  elementId?: RegExp;
  note?: string;
}

export interface SiteAdapter {
  id: string;
  name: string;
  /** 支持的主机名，可带路径前缀，例如 admissions.example-school.hk/apply */
  domains: readonly string[];
  rules: readonly AdapterFieldRule[];
  ignore: readonly AdapterIgnoreRule[];
  limitations: readonly string[];
}
