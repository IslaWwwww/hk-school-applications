import type { ApplicantProfile } from '../domain/types.ts';

export type ResumeParserKind = 'rules' | 'llm';

export interface RawExtraction {
  key: string;
  value: unknown;
  confidence?: number;
  sourceSnippet?: string | null;
}

export interface ResumeExtractor {
  readonly parser: ResumeParserKind;
  extract(text: string): Promise<RawExtraction[]>;
}

export interface ResumeParseIssue {
  key: string | null;
  kind: 'unknown-key' | 'ungrounded' | 'invalid' | 'low-confidence' | 'missing-snippet';
  message: string;
}

export interface ResumeParseResult {
  profile: ApplicantProfile;
  issues: ResumeParseIssue[];
  extractedCount: number;
}
