import type { SiteAdapter } from './types.ts';

/**
 * 站点适配器只包含针对虚构示例站点的确定性规则，不抓取真实学校网站。
 * 新站点适配应以真实观察到的页面结构为依据，并补上对应的回归夹具。
 */
export const BUILT_IN_ADAPTERS: readonly SiteAdapter[] = [
  {
    id: 'brightpath-primary',
    name: 'Brightpath Primary School（虚构示例）',
    domains: ['apply.brightpath-primary.example.hk/admission'],
    rules: [
      {
        id: 'student-name-en',
        match: { label: /student\s*name.*english/i },
        key: 'fullNameEn',
        status: 'confirm',
        note: '校方要求英文姓名与出生证明书一致，请确认拼写与顺序',
      },
      {
        id: 'skip-entry-level',
        match: { name: /^entry_level$/ },
        status: 'skip',
        note: '申请入读年级需由申请人在页面手动选择',
      },
    ],
    ignore: [],
    limitations: [
      '"Applying for Entry Level" 不自动选择，需手动填写',
      '"Student Name (English)" 默认需确认，不会直接自动填入',
      '确认声明复选框不会自动勾选',
      '页面已有内容的字段默认跳过，可在扩展中开启覆盖',
    ],
  },
  {
    id: 'harbour-secondary',
    name: 'Harbour Secondary School（虚构示例）',
    domains: ['admissions.harbour-secondary.example.hk/s1'],
    rules: [
      {
        id: 'student-name-zh',
        match: { label: /學生姓名/ },
        key: 'studentNameZh',
        status: 'auto',
        note: '站点专属标签：學生姓名（中文）',
      },
      {
        id: 'guardian-name',
        match: { label: /parent\s*\/\s*guardian\s+name/i },
        key: 'fatherNameZh',
        status: 'confirm',
        note: '通用标签无法区分父亲/母亲；已按父亲姓名预填，请核对或改成实际监护人',
      },
    ],
    ignore: [
      {
        label: /application\s+reference/i,
        note: '申请编号由校方系统生成，无需填写',
      },
    ],
    limitations: [
      '"Parent/Guardian Name (Chinese)" 仅按父亲姓名预填并需人工确认',
      '"Application Reference No." 属校方编号，已忽略',
      '电话号码只通过 placeholder 弱提示识别，默认需确认',
    ],
  },
  {
    id: 'sunrise-primary',
    name: 'Sunrise Primary School（虚构示例）',
    domains: ['e-admission.sunrise-primary.example.hk'],
    rules: [
      {
        id: 'child-name-zh',
        match: { label: /準小一生中文姓名/ },
        key: 'studentNameZh',
        status: 'auto',
        note: '站点专属标签：準小一生中文姓名',
      },
      {
        id: 'birth-name-en',
        match: { label: /出生證明書上英文姓名/ },
        key: 'fullNameEn',
        status: 'confirm',
        note: '校方要求与出生证明书一致的英文姓名，请确认',
      },
      {
        id: 'email',
        match: { label: /電郵地址/ },
        key: 'email',
        status: 'auto',
        note: '站点专属标签：電郵地址',
      },
      {
        id: 'current-school',
        match: { label: /現正就讀小學/ },
        key: 'currentSchool',
        status: 'auto',
        note: '站点专属标签：現正就讀小學',
      },
    ],
    ignore: [],
    limitations: [
      '"出生證明書上英文姓名" 与 "課外活動及獎項" 默认需确认',
      '确认声明复选框不会自动勾选',
      '标签同时匹配多个档案字段时会标为歧义，不会自动填写',
    ],
  },
];
