import type { CanonicalFieldKey } from './types.ts';

export type FieldSection = 'student' | 'contact' | 'schooling' | 'family' | 'background';

export type ValueType =
  | 'text'
  | 'name-zh'
  | 'name-en'
  | 'date'
  | 'email'
  | 'phone'
  | 'hkid'
  | 'address'
  | 'enum'
  | 'year'
  | 'string-list'
  | 'education-list'
  | 'award-list';

export interface FieldDefinition {
  key: CanonicalFieldKey;
  labelZh: string;
  labelEn: string;
  section: FieldSection;
  valueType: ValueType;
  core: boolean;
  aliases: readonly string[];
  resumeLabels: readonly string[];
}

export const FIELD_DICTIONARY: readonly FieldDefinition[] = [
  {
    key: 'studentNameZh',
    labelZh: '学生中文姓名',
    labelEn: 'Student Name (Chinese)',
    section: 'student',
    valueType: 'name-zh',
    core: true,
    aliases: ['中文姓名', '學生中文姓名', '学生中文姓名', '中文名字', 'chinese name', 'student name chinese', 'name in chinese', 'applicant name chinese', 'name of student chinese', 'name (chinese)'],
    resumeLabels: ['中文姓名', '學生中文姓名', '学生中文姓名', '学生姓名', '中文名字', 'chinese name', 'student name (chinese)', 'name (chinese)'],
  },
  {
    key: 'surnameEn',
    labelZh: '英文姓',
    labelEn: 'Surname',
    section: 'student',
    valueType: 'name-en',
    core: true,
    aliases: ['英文姓', '英文姓氏', 'surname', 'last name', 'family name', 'surname in english', 'english surname'],
    resumeLabels: ['英文姓', '英文姓氏', 'surname', 'last name', 'family name'],
  },
  {
    key: 'givenNameEn',
    labelZh: '英文名',
    labelEn: 'Given Name',
    section: 'student',
    valueType: 'name-en',
    core: true,
    aliases: ['英文名', '英文名字', 'given name', 'given names', 'first name', 'forename', 'english given name'],
    resumeLabels: ['英文名', 'given name', 'first name', 'forename'],
  },
  {
    key: 'fullNameEn',
    labelZh: '英文全名',
    labelEn: 'Full Name (English)',
    section: 'student',
    valueType: 'name-en',
    core: false,
    aliases: ['英文全名', '英文姓名', 'english full name', 'full name', 'full name in english', 'english name', 'name in english'],
    resumeLabels: ['英文全名', '英文姓名', 'english name', 'full name', 'full name in english'],
  },
  {
    key: 'gender',
    labelZh: '性别',
    labelEn: 'Gender',
    section: 'student',
    valueType: 'enum',
    core: true,
    aliases: ['性别', '性別', 'gender', 'sex'],
    resumeLabels: ['性别', '性別', 'gender', 'sex'],
  },
  {
    key: 'dateOfBirth',
    labelZh: '出生日期',
    labelEn: 'Date of Birth',
    section: 'student',
    valueType: 'date',
    core: true,
    aliases: ['出生日期', '出生年月日', '出生年月', 'date of birth', 'birth date', 'birthdate', 'dob'],
    resumeLabels: ['出生日期', 'date of birth', 'birth date', 'birthdate', 'dob'],
  },
  {
    key: 'nationality',
    labelZh: '国籍',
    labelEn: 'Nationality',
    section: 'student',
    valueType: 'text',
    core: true,
    aliases: ['国籍', '國籍', 'nationality', 'citizenship'],
    resumeLabels: ['国籍', '國籍', 'nationality', 'citizenship'],
  },
  {
    key: 'hkid',
    labelZh: '香港身份证号码',
    labelEn: 'HKID Number',
    section: 'student',
    valueType: 'hkid',
    core: false,
    aliases: ['香港身份证号码', '香港身份證號碼', '香港身份证', '身份证号码', '身份证号', 'hkid', 'hkid no', 'hkid number', 'identity card number', 'id card number'],
    resumeLabels: ['香港身份证号码', '香港身份證號碼', '身份证号码', 'hkid', 'hkid number', 'hkid no', 'identity card number'],
  },
  {
    key: 'birthCertNo',
    labelZh: '出生证明书号码',
    labelEn: 'Birth Certificate No.',
    section: 'student',
    valueType: 'text',
    core: false,
    aliases: ['出生证明书号码', '出生證明書號碼', '出生证明编号', 'birth certificate number', 'birth certificate no'],
    resumeLabels: ['出生证明书号码', '出生证明编号', 'birth certificate number', 'birth certificate no'],
  },
  {
    key: 'email',
    labelZh: '邮箱',
    labelEn: 'Email Address',
    section: 'contact',
    valueType: 'email',
    core: true,
    aliases: ['邮箱', '電子郵箱', '电子邮箱', '电邮', '電子郵件', '电子邮件', '邮件地址', 'email', 'email address', 'e-mail', 'e-mail address', 'parent email', 'parent email address', 'guardian email'],
    resumeLabels: ['邮箱', '家长邮箱', '電郵', '电子邮箱', '电子邮件', 'email', 'email address', 'parent email'],
  },
  {
    key: 'phone',
    labelZh: '联络电话',
    labelEn: 'Contact Telephone',
    section: 'contact',
    valueType: 'phone',
    core: true,
    aliases: ['联络电话', '聯絡電話', '联系电话', '手提电话', '手提電話', '手机', '手機', '手机号码', '电话', '電話', 'contact telephone', 'contact phone', 'contact number', 'mobile', 'mobile phone', 'mobile no', 'mobile number', 'phone', 'phone number'],
    resumeLabels: ['联络电话', '聯絡電話', '联系电话', '手提电话', '手提電話', '手机', '手機', '电话', '電話', 'contact telephone', 'contact phone', 'mobile', 'mobile phone', 'phone', 'phone number'],
  },
  {
    key: 'address',
    labelZh: '住址',
    labelEn: 'Home Address',
    section: 'contact',
    valueType: 'address',
    core: true,
    aliases: ['住址', '地址', '居住地址', '家庭住址', '通訊地址', '通讯地址', 'home address', 'residential address', 'address', 'correspondence address', 'mailing address'],
    resumeLabels: ['住址', '地址', '居住地址', 'home address', 'residential address', 'mailing address', 'address'],
  },
  {
    key: 'currentSchool',
    labelZh: '现读学校',
    labelEn: 'Current School',
    section: 'schooling',
    valueType: 'text',
    core: true,
    aliases: ['现读学校', '現讀學校', '就读学校', '就讀學校', '在读学校', '学校', '學校', 'current school', 'school', 'school name', 'school attending', 'name of school'],
    resumeLabels: ['现读学校', '現讀學校', '学校', '學校', '就读学校', '就讀學校', 'current school', 'school', 'school name'],
  },
  {
    key: 'currentGrade',
    labelZh: '年级',
    labelEn: 'Current Grade',
    section: 'schooling',
    valueType: 'text',
    core: true,
    aliases: ['年级', '年級', '现读年级', '就读年级', 'current grade', 'grade', 'class', 'current class', 'year level', 'grade level'],
    resumeLabels: ['年级', '年級', '现读年级', '現讀年級', '就读年级', '就讀年級', 'current grade', 'grade', 'class'],
  },
  {
    key: 'fatherNameZh',
    labelZh: '父亲姓名',
    labelEn: 'Father Name',
    section: 'family',
    valueType: 'name-zh',
    core: true,
    aliases: ['父亲姓名', '父親姓名', '父亲名字', '父亲', '父親', 'father name', "father's name", 'father'],
    resumeLabels: ['父亲', '父亲姓名', '父親', 'father', 'father name'],
  },
  {
    key: 'fatherNameEn',
    labelZh: '父亲英文姓名',
    labelEn: 'Father Name (English)',
    section: 'family',
    valueType: 'name-en',
    core: false,
    aliases: ['父亲英文姓名', '父親英文姓名', '父亲英文名', 'father name in english', "father's name in english", 'father english name'],
    resumeLabels: ['父亲英文姓名', '父亲英文名', 'father name in english'],
  },
  {
    key: 'fatherPhone',
    labelZh: '父亲联络电话',
    labelEn: 'Father Phone',
    section: 'family',
    valueType: 'phone',
    core: false,
    aliases: ['父亲电话', '父親電話', '父亲联络电话', '父亲手提电话', '父亲手机', 'father phone', 'father telephone', "father's phone", 'father mobile', 'father mobile number'],
    resumeLabels: ['父亲电话', '父亲联络电话', 'father phone', 'father mobile'],
  },
  {
    key: 'fatherOccupation',
    labelZh: '父亲职业',
    labelEn: 'Father Occupation',
    section: 'family',
    valueType: 'text',
    core: false,
    aliases: ['父亲职业', '父親職業', '父亲工作', 'father occupation', "father's occupation", 'father job', 'father profession'],
    resumeLabels: ['父亲职业', 'father occupation', 'father job'],
  },
  {
    key: 'motherNameZh',
    labelZh: '母亲姓名',
    labelEn: 'Mother Name',
    section: 'family',
    valueType: 'name-zh',
    core: true,
    aliases: ['母亲姓名', '母親姓名', '母亲名字', '母亲', '母親', 'mother name', "mother's name", 'mother'],
    resumeLabels: ['母亲', '母亲姓名', '母親', 'mother', 'mother name'],
  },
  {
    key: 'motherNameEn',
    labelZh: '母亲英文姓名',
    labelEn: 'Mother Name (English)',
    section: 'family',
    valueType: 'name-en',
    core: false,
    aliases: ['母亲英文姓名', '母親英文姓名', '母亲英文名', 'mother name in english', "mother's name in english", 'mother english name'],
    resumeLabels: ['母亲英文姓名', '母亲英文名', 'mother name in english'],
  },
  {
    key: 'motherPhone',
    labelZh: '母亲联络电话',
    labelEn: 'Mother Phone',
    section: 'family',
    valueType: 'phone',
    core: false,
    aliases: ['母亲电话', '母親電話', '母亲联络电话', '母亲手提电话', '母亲手机', 'mother phone', 'mother telephone', "mother's phone", 'mother mobile', 'mother mobile number'],
    resumeLabels: ['母亲电话', '母亲联络电话', 'mother phone', 'mother mobile'],
  },
  {
    key: 'motherOccupation',
    labelZh: '母亲职业',
    labelEn: 'Mother Occupation',
    section: 'family',
    valueType: 'text',
    core: false,
    aliases: ['母亲职业', '母親職業', '母亲工作', 'mother occupation', "mother's occupation", 'mother job', 'mother profession'],
    resumeLabels: ['母亲职业', 'mother occupation', 'mother job'],
  },
  {
    key: 'guardianName',
    labelZh: '监护人姓名',
    labelEn: 'Guardian Name',
    section: 'family',
    valueType: 'text',
    core: false,
    aliases: ['监护人姓名', '監護人姓名', '监护人', '監護人', 'guardian name', "guardian's name", 'guardian'],
    resumeLabels: ['监护人', '监护人姓名', 'guardian', 'guardian name'],
  },
  {
    key: 'guardianPhone',
    labelZh: '监护人联络电话',
    labelEn: 'Guardian Phone',
    section: 'family',
    valueType: 'phone',
    core: false,
    aliases: ['监护人电话', '監護人電話', '监护人联络电话', '监护人手机', 'guardian phone', 'guardian telephone', 'guardian mobile'],
    resumeLabels: ['监护人电话', '监护人联络电话', 'guardian phone', 'guardian mobile'],
  },
  {
    key: 'guardianRelation',
    labelZh: '与申请人关系',
    labelEn: 'Relationship to Applicant',
    section: 'family',
    valueType: 'text',
    core: false,
    aliases: ['与申请人关系', '與申請人關係', '与学生的关系', '关系', '關係', 'relationship', 'relationship to applicant', 'relationship to student', 'relation'],
    resumeLabels: ['与申请人关系', '与学生的关系', 'relationship', 'relationship to applicant'],
  },
  {
    key: 'languages',
    labelZh: '语言',
    labelEn: 'Languages',
    section: 'background',
    valueType: 'string-list',
    core: false,
    aliases: ['语言', '語言', '语言能力', '掌握语言', 'languages', 'language', 'language skills', 'languages spoken'],
    resumeLabels: ['语言', '語言', '掌握语言', 'languages', 'language'],
  },
  {
    key: 'educationHistory',
    labelZh: '教育经历',
    labelEn: 'Education History',
    section: 'background',
    valueType: 'education-list',
    core: false,
    aliases: ['教育经历', '教育經歷', '就读经历', '就讀經歷', '教育背景', 'education history', 'education', 'school history', 'academic history', 'education background'],
    resumeLabels: ['教育经历', '教育經歷', 'education history', 'education', 'school history'],
  },
  {
    key: 'awards',
    labelZh: '奖项与活动',
    labelEn: 'Awards & Activities',
    section: 'background',
    valueType: 'award-list',
    core: false,
    aliases: ['奖项', '獎項', '获奖情况', '獲獎情況', '获奖', '奖项及活动', 'awards', 'award', 'honours', 'honors', 'achievements', 'activities'],
    resumeLabels: ['奖项', '獲獎', '获奖', 'awards', 'awards and activities', 'honours', 'honors', 'achievements'],
  },
];

const BY_KEY = new Map<CanonicalFieldKey, FieldDefinition>(
  FIELD_DICTIONARY.map((definition) => [definition.key, definition]),
);

export function getFieldDefinition(key: CanonicalFieldKey): FieldDefinition {
  const definition = BY_KEY.get(key);
  if (!definition) throw new Error(`Unknown canonical field: ${key}`);
  return definition;
}

export function normalizeLabel(label: string): string {
  return label
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[’']/g, '')
    .replace(/[*＊:：]/g, ' ')
    .replace(/[()（）\[\]【】?？,，。.]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

interface NormalizedAlias {
  text: string;
  isCjk: boolean;
  specificity: number;
}

// 具体别名（多词或较长中文词）在“包含匹配”时应压过泛化的单词别名，例如「監護人電話 Guardian Phone」优先于「監護人」「電話」。
function specificityUnits(alias: NormalizedAlias): number {
  if (alias.isCjk) return alias.text.length / 2;
  return alias.text.split(' ').filter(Boolean).length;
}

const ALIAS_INDEX: ReadonlyArray<{ key: CanonicalFieldKey; aliases: readonly NormalizedAlias[] }> =
  FIELD_DICTIONARY.map((definition) => ({
    key: definition.key,
    aliases: definition.aliases.map((alias) => {
      const normalized: NormalizedAlias = {
        text: normalizeLabel(alias),
        isCjk: /[\u3400-\u9fff]/.test(alias),
        specificity: 1,
      };
      normalized.specificity = specificityUnits(normalized);
      return normalized;
    }),
  }));

function containsEnglishPhrase(label: string, phrase: string): boolean {
  const escaped = phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(^| )${escaped}( |$)`).test(label);
}

export interface LabelMatch {
  key: CanonicalFieldKey;
  score: number;
  matchedAlias: string;
}

/**
 * 返回按置信度排序的候选字段。1.0 = 标签与别名等价；包含匹配从 0.85 起，
 * 更具体的别名（多词/较长中文词）略高，但不会超过 0.98。
 */
export function matchLabelToFields(label: string): LabelMatch[] {
  const normalized = normalizeLabel(label);
  if (!normalized) return [];

  const best = new Map<CanonicalFieldKey, LabelMatch>();

  for (const entry of ALIAS_INDEX) {
    for (const alias of entry.aliases) {
      if (!alias.text) continue;
      let score = 0;
      if (normalized === alias.text) {
        score = 1;
      } else if (alias.isCjk) {
        if (alias.text.length >= 2 && normalized.includes(alias.text)) {
          score = Math.min(0.98, 0.85 + 0.04 * Math.max(0, alias.specificity - 1));
        }
      } else if (alias.text.length >= 3 && containsEnglishPhrase(normalized, alias.text)) {
        score = Math.min(0.98, 0.85 + 0.04 * Math.max(0, alias.specificity - 1));
      }
      if (score === 0) continue;
      score = Math.round(score * 100) / 100;

      const existing = best.get(entry.key);
      if (!existing || score > existing.score) {
        best.set(entry.key, { key: entry.key, score, matchedAlias: alias.text });
      }
    }
  }

  return [...best.values()].sort((a, b) => b.score - a.score || a.key.localeCompare(b.key));
}

export function findResumeLabelKey(label: string): CanonicalFieldKey | null {
  const normalized = normalizeLabel(label);
  for (const definition of FIELD_DICTIONARY) {
    if (definition.resumeLabels.some((candidate) => normalizeLabel(candidate) === normalized)) {
      return definition.key;
    }
  }
  return null;
}
