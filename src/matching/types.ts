import type { CanonicalFieldKey, FieldValue } from '../domain/types.ts';
import type { ProfileFieldStatus } from '../domain/types.ts';

export type FormFieldKind =
  | 'text'
  | 'email'
  | 'tel'
  | 'date'
  | 'textarea'
  | 'select'
  | 'radio'
  | 'checkbox'
  | 'number'
  | 'unknown';

export type LabelSource =
  | 'label'
  | 'aria-label'
  | 'aria-labelledby'
  | 'fieldset-legend'
  | 'placeholder'
  | 'title'
  | 'name-id'
  | 'none';

export interface FormFieldOption {
  value: string;
  label: string;
}

export interface FormField {
  id: string;
  kind: FormFieldKind;
  inputType: string;
  label: string;
  labelSource: LabelSource;
  labelStrength: 'strong' | 'weak' | 'none';
  name: string;
  elementId: string;
  required: boolean;
  options: FormFieldOption[];
  currentValue: string;
  hasValue: boolean;
  groupName: string | null;
}

export type MatchStatus = 'auto' | 'confirm' | 'ambiguous' | 'unmatched' | 'skipped';

export interface FieldMatch {
  fieldId: string;
  label: string;
  kind: FormFieldKind;
  status: MatchStatus;
  key: CanonicalFieldKey | null;
  candidates: CanonicalFieldKey[];
  value: FieldValue | null;
  fillValue: string | null;
  confidence: number;
  reason: string;
  profileStatus: ProfileFieldStatus | null;
  hasExistingValue: boolean;
}

export interface MatchSummary {
  total: number;
  auto: number;
  confirm: number;
  ambiguous: number;
  unmatched: number;
  skipped: number;
  existing: number;
  fillable: number;
}

export interface MatchResult {
  matches: FieldMatch[];
  summary: MatchSummary;
}

export interface FillAction {
  fieldId: string;
  key: CanonicalFieldKey;
  value: string;
  kind: FormFieldKind;
  overwrite: boolean;
}

export interface FillPlan {
  actions: FillAction[];
  skipped: Array<{ fieldId: string; reason: string }>;
  summary: {
    requested: number;
    actions: number;
    skippedExisting: number;
    skippedNotSelected: number;
    skippedUnavailable: number;
  };
}
