export type ValidationResult =
  | { ok: true; value: string }
  | { ok: false; reason: string };

const HKID_PATTERN = /^[A-Z]{1,2}\d{6}\(?\d\)?$/;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const YEAR_PATTERN = /^(19|20)\d{2}$/;

export function normalizeWhitespace(raw: string): string {
  return raw.normalize('NFKC').replace(/\s+/g, ' ').trim();
}

export function validateEmail(raw: string): ValidationResult {
  const value = normalizeWhitespace(raw).toLowerCase();
  if (!EMAIL_PATTERN.test(value)) return { ok: false, reason: '邮箱格式无效' };
  return { ok: true, value };
}

export function validatePhone(raw: string): ValidationResult {
  const compact = raw.normalize('NFKC').replace(/[\s\-().]/g, '');
  if (/^\+852\d{8}$/.test(compact)) {
    return { ok: true, value: `+852 ${compact.slice(4, 8)} ${compact.slice(8)}` };
  }
  if (/^\d{8}$/.test(compact)) {
    return { ok: true, value: compact };
  }
  if (/^\+\d{8,15}$/.test(compact)) {
    return { ok: true, value: compact };
  }
  return { ok: false, reason: '电话格式无效（需 8 位香港号码或带国际区号）' };
}

function buildIsoDate(year: number, month: number, day: number): string | null {
  if (year < 1900 || year > 2100) return null;
  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return null;
  }
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export function validateDate(raw: string): ValidationResult {
  const value = normalizeWhitespace(raw);

  const iso = value.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/);
  if (iso) {
    const normalized = buildIsoDate(Number(iso[1]), Number(iso[2]), Number(iso[3]));
    return normalized
      ? { ok: true, value: normalized }
      : { ok: false, reason: '出生日期不是有效日期' };
  }

  const dmy = value.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/);
  if (dmy) {
    const normalized = buildIsoDate(Number(dmy[3]), Number(dmy[2]), Number(dmy[1]));
    return normalized
      ? { ok: true, value: normalized }
      : { ok: false, reason: '出生日期不是有效日期' };
  }

  return { ok: false, reason: '日期格式无效（应为 YYYY-MM-DD 或 DD/MM/YYYY）' };
}

export function validateGender(raw: string): ValidationResult {
  const value = raw.normalize('NFKC').trim().toLowerCase();
  if (['女', 'f', 'female', '女性', 'girl'].includes(value)) return { ok: true, value: 'Female' };
  if (['男', 'm', 'male', '男性', 'boy'].includes(value)) return { ok: true, value: 'Male' };
  return { ok: false, reason: '性别仅支持 Female / Male' };
}

export function validateHkid(raw: string): ValidationResult {
  const value = raw.normalize('NFKC').toUpperCase().replace(/\s+/g, '');
  if (!HKID_PATTERN.test(value)) return { ok: false, reason: '香港身份证号码格式无效' };
  const normalized = value.includes('(') ? value : `${value.slice(0, -1)}(${value.slice(-1)})`;
  return { ok: true, value: normalized };
}

export function validateYear(raw: string): ValidationResult {
  const value = normalizeWhitespace(raw);
  if (!YEAR_PATTERN.test(value)) return { ok: false, reason: '年份应为 4 位数字' };
  return { ok: true, value };
}

export function validateText(raw: string): ValidationResult {
  const value = normalizeWhitespace(raw);
  if (!value) return { ok: false, reason: '内容不能为空' };
  return { ok: true, value };
}

export type ScalarValidationType =
  | 'text'
  | 'name-zh'
  | 'name-en'
  | 'date'
  | 'email'
  | 'phone'
  | 'hkid'
  | 'address'
  | 'enum'
  | 'year';

export function validateByType(type: ScalarValidationType, raw: string): ValidationResult {
  switch (type) {
    case 'email':
      return validateEmail(raw);
    case 'phone':
      return validatePhone(raw);
    case 'date':
      return validateDate(raw);
    case 'hkid':
      return validateHkid(raw);
    case 'year':
      return validateYear(raw);
    case 'enum':
      return validateGender(raw);
    default:
      return validateText(raw);
  }
}
