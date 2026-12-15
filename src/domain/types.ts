export const SCALAR_FIELD_KEYS = [
  'studentNameZh',
  'surnameEn',
  'givenNameEn',
  'fullNameEn',
  'gender',
  'dateOfBirth',
  'nationality',
  'hkid',
  'birthCertNo',
  'email',
  'phone',
  'address',
  'currentSchool',
  'currentGrade',
  'fatherNameZh',
  'fatherNameEn',
  'fatherPhone',
  'fatherOccupation',
  'motherNameZh',
  'motherNameEn',
  'motherPhone',
  'motherOccupation',
  'guardianName',
  'guardianPhone',
  'guardianRelation',
] as const;

export const LIST_FIELD_KEYS = ['languages', 'educationHistory', 'awards'] as const;

export const CANONICAL_FIELD_KEYS = [...SCALAR_FIELD_KEYS, ...LIST_FIELD_KEYS] as const;

export type ScalarFieldKey = (typeof SCALAR_FIELD_KEYS)[number];
export type ListFieldKey = (typeof LIST_FIELD_KEYS)[number];
export type CanonicalFieldKey = (typeof CANONICAL_FIELD_KEYS)[number];

export interface EducationEntry {
  school: string;
  level: string | null;
  startYear: string | null;
  endYear: string | null;
}

export interface AwardEntry {
  title: string;
  year: string | null;
}

export interface FieldValueByKey {
  studentNameZh: string;
  surnameEn: string;
  givenNameEn: string;
  fullNameEn: string;
  gender: string;
  dateOfBirth: string;
  nationality: string;
  hkid: string;
  birthCertNo: string;
  email: string;
  phone: string;
  address: string;
  currentSchool: string;
  currentGrade: string;
  fatherNameZh: string;
  fatherNameEn: string;
  fatherPhone: string;
  fatherOccupation: string;
  motherNameZh: string;
  motherNameEn: string;
  motherPhone: string;
  motherOccupation: string;
  guardianName: string;
  guardianPhone: string;
  guardianRelation: string;
  languages: string[];
  educationHistory: EducationEntry[];
  awards: AwardEntry[];
}

export type FieldValue = FieldValueByKey[CanonicalFieldKey];

export type ProfileFieldStatus = 'ok' | 'needs_review' | 'blank';

export interface ProfileField<T> {
  value: T | null;
  confidence: number;
  sourceSnippet: string | null;
  status: ProfileFieldStatus;
  updatedBy: 'parser' | 'user';
}

export type ProfileFields = {
  [K in CanonicalFieldKey]?: ProfileField<FieldValueByKey[K]>;
};

export interface ApplicantProfile {
  fields: ProfileFields;
  sourceFileName: string | null;
  parsedAt: string;
  parser: 'rules' | 'llm';
}

export interface CorrectionRecord {
  key: CanonicalFieldKey;
  previousValue: FieldValue | null;
  nextValue: FieldValue | null;
  correctedAt: string;
}
