import { FIELD_DICTIONARY, getFieldDefinition } from '../../domain/field-dictionary.ts';
import { applyUserScalarEdit, confirmProfileField, profileStats } from '../../domain/profile.ts';
import type {
  ApplicantProfile,
  AwardEntry,
  CanonicalFieldKey,
  CorrectionRecord,
  EducationEntry,
  FieldValue,
  ScalarFieldKey,
} from '../../domain/types.ts';
import type { FillRun, UndoResult } from '../../filling/dom-fill.ts';
import { buildFillPlan } from '../../matching/matcher.ts';
import type { FieldMatch } from '../../matching/types.ts';
import { extractResumeText } from '../../resume/extract-text.ts';
import { createLlmExtractor } from '../../resume/llm-extractor.ts';
import { extractResumeProfile } from '../../resume/parse-profile.ts';
import { createRulesExtractor } from '../../resume/rules-extractor.ts';
import type { ResumeParseIssue, ResumeParserKind } from '../../resume/types.ts';
import { buildCorrectionsExport, correctionsExportFilename } from '../corrections-export.ts';
import type { ExtensionRequest, ExtensionResponse, FillResponse, ScanResponse, UndoResponse } from '../protocol.ts';
import {
  appendCorrections,
  clearLlmConfig,
  deleteProfileData,
  loadCorrections,
  loadLlmConfig,
  loadProfile,
  saveLlmConfig,
  saveProfile,
  type StoredLlmConfig,
} from '../storage.ts';

type TabKey = 'profile' | 'fill';

interface Notice {
  kind: 'info' | 'success' | 'error';
  text: string;
}

interface PopupState {
  tab: TabKey;
  ready: boolean;
  busy: boolean;
  fillBusy: boolean;
  profile: ApplicantProfile | null;
  llmConfig: StoredLlmConfig | null;
  parser: ResumeParserKind;
  resumeDraft: string;
  llmDraft: StoredLlmConfig;
  parseIssues: ResumeParseIssue[];
  corrections: CorrectionRecord[];
  notice: Notice | null;
  deleteArmed: boolean;
  scan: ScanResponse | null;
  selectedIds: Set<string>;
  overwriteExisting: boolean;
  run: FillRun | null;
  undoResult: UndoResult | null;
}

const state: PopupState = {
  tab: 'profile',
  ready: false,
  busy: false,
  fillBusy: false,
  profile: null,
  llmConfig: null,
  parser: 'rules',
  resumeDraft: '',
  llmDraft: { baseUrl: '', model: '', apiKey: '' },
  parseIssues: [],
  corrections: [],
  notice: null,
  deleteArmed: false,
  scan: null,
  selectedIds: new Set(),
  overwriteExisting: false,
  run: null,
  undoResult: null,
};

const root = document.getElementById('app');
if (!root) throw new Error('弹窗缺少 #app 根节点');
const mount = root;

interface ElProps {
  class?: string | undefined;
  id?: string | undefined;
  type?: string | undefined;
  text?: string | undefined;
  value?: string | undefined;
  checked?: boolean | undefined;
  disabled?: boolean | undefined;
  placeholder?: string | undefined;
  rows?: number | undefined;
  title?: string | undefined;
  accept?: string | undefined;
  open?: boolean | undefined;
  for?: string | undefined;
  attrs?: Record<string, string> | undefined;
  dataset?: Record<string, string> | undefined;
  on?: Record<string, (event: Event) => void> | undefined;
}

function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: ElProps = {},
  ...children: Array<Node | string | null | undefined | false>
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  if (props.class) el.className = props.class;
  if (props.id) el.id = props.id;
  if (props.text !== undefined) el.textContent = props.text;
  if (props.type !== undefined) el.setAttribute('type', props.type);
  if (props.placeholder !== undefined) el.setAttribute('placeholder', props.placeholder);
  if (props.rows !== undefined) el.setAttribute('rows', String(props.rows));
  if (props.title !== undefined) el.setAttribute('title', props.title);
  if (props.accept !== undefined) el.setAttribute('accept', props.accept);
  if (props.for !== undefined) el.setAttribute('for', props.for);
  if (props.open) el.setAttribute('open', '');
  if (props.attrs) {
    for (const [key, value] of Object.entries(props.attrs)) el.setAttribute(key, value);
  }
  if (props.dataset) {
    for (const [key, value] of Object.entries(props.dataset)) el.dataset[key] = value;
  }
  if (props.value !== undefined) (el as unknown as { value: string }).value = props.value;
  if (props.checked !== undefined) (el as unknown as { checked: boolean }).checked = props.checked;
  if (props.disabled !== undefined) (el as unknown as { disabled: boolean }).disabled = props.disabled;
  for (const [event, handler] of Object.entries(props.on ?? {})) el.addEventListener(event, handler);
  for (const child of children) {
    if (child === null || child === undefined || child === false) continue;
    el.append(child);
  }
  return el;
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function describeExtensionError(error: unknown, prefix: string): string {
  const raw = messageOf(error);
  if (/cannot access|permission|extensions gallery/i.test(raw)) {
    return '无法访问当前页面：请先切换到学校申请网页（http/https），再点击扫描';
  }
  if (/receiving end does not exist|could not establish connection/i.test(raw)) {
    return '页面脚本尚未就绪，请刷新申请页面后重试';
  }
  if (raw.startsWith(prefix)) return raw;
  return `${prefix}：${raw}`;
}

function displayValue(key: CanonicalFieldKey, value: FieldValue): string {
  if (typeof value === 'string') return value;
  if (key === 'languages') return (value as string[]).join('、');
  if (key === 'educationHistory') {
    return (value as EducationEntry[])
      .map((entry) => {
        const years =
          entry.startYear || entry.endYear ? `（${entry.startYear ?? '?'}-${entry.endYear ?? '?'}）` : '';
        const level = entry.level ? ` ${entry.level}` : '';
        return `${entry.school}${level}${years}`;
      })
      .join('；');
  }
  if (key === 'awards') {
    return (value as AwardEntry[])
      .map((award) => `${award.title}${award.year ? `（${award.year}）` : ''}`)
      .join('；');
  }
  return JSON.stringify(value);
}

function isListField(key: CanonicalFieldKey): boolean {
  const type = getFieldDefinition(key).valueType;
  return type === 'string-list' || type === 'education-list' || type === 'award-list';
}

function setNotice(kind: Notice['kind'], text: string): void {
  state.notice = { kind, text };
}

async function init(): Promise<void> {
  try {
    const [profile, config, corrections] = await Promise.all([
      loadProfile(),
      loadLlmConfig(),
      loadCorrections(),
    ]);
    state.profile = profile;
    state.llmConfig = config;
    if (config) state.llmDraft = { ...config };
    state.corrections = corrections;
  } catch (error) {
    setNotice('error', `读取本地数据失败：${messageOf(error)}`);
  }
  state.ready = true;
  render();
}

function render(): void {
  const app = h('div', { class: 'app' });
  appendAll(app, renderHeader(), renderTabs(), renderNotice(), renderContent(), renderFooter());
  mount.replaceChildren(app);
}

function appendAll(
  parent: Element,
  ...children: Array<Node | string | null | undefined | false>
): void {
  for (const child of children) {
    if (child === null || child === undefined || child === false) continue;
    parent.append(child);
  }
}

function renderHeader(): HTMLElement {
  return h(
    'header',
    { class: 'header' },
    h('div', { class: 'brand-mark', text: '申' }),
    h(
      'div',
      {},
      h('h1', { text: '香港中小学申请助手' }),
      h('p', { text: '本地档案 · 手动确认 · 永不自动提交' }),
    ),
  );
}

function renderTabs(): HTMLElement {
  const makeTab = (key: TabKey, id: string, label: string): HTMLElement =>
    h('button', {
      type: 'button',
      id,
      class: `tab${state.tab === key ? ' active' : ''}`,
      attrs: { role: 'tab', 'aria-selected': state.tab === key ? 'true' : 'false' },
      on: {
        click: () => {
          if (state.tab === key) return;
          state.tab = key;
          state.deleteArmed = false;
          render();
        },
      },
    }, label);
  return h(
    'nav',
    { class: 'tabs', attrs: { role: 'tablist' } },
    makeTab('profile', 'tab-profile', '① 我的档案'),
    makeTab('fill', 'tab-fill', '② 扫描并填表'),
  );
}

function renderNotice(): HTMLElement | null {
  if (!state.notice) return null;
  return h(
    'div',
    { class: `notice notice-${state.notice.kind}`, attrs: { role: 'status', id: 'notice' } },
    h('span', { class: 'grow', text: state.notice.text }),
    h('button', {
      type: 'button',
      class: 'notice-close',
      title: '关闭提示',
      on: {
        click: () => {
          state.notice = null;
          render();
        },
      },
    }, '×'),
  );
}

function renderFooter(): HTMLElement {
  return h('div', { class: 'footer-note', text: '资料仅保存在本机浏览器 · 不自动提交申请 · 不处理账号密码' });
}

function renderContent(): HTMLElement {
  const content = h('main', { class: 'content' });
  if (!state.ready) {
    content.append(h('div', { class: 'card' }, h('div', { class: 'empty-state', text: '正在读取本地档案…' })));
    return content;
  }
  if (state.tab === 'profile') {
    content.append(renderParseCard(), renderProfileCard());
  } else {
    content.append(...renderFillTab());
  }
  return content;
}

function renderParseCard(): HTMLElement {
  const parserOption = (value: ResumeParserKind, label: string): HTMLElement =>
    h(
      'label',
      { class: `parser-option${state.parser === value ? ' active' : ''}` },
      h('input', {
        type: 'radio',
        attrs: { name: 'parser', value },
        checked: state.parser === value,
        disabled: state.busy,
        on: {
          change: () => {
            state.parser = value;
            state.notice = null;
            render();
          },
        },
      }),
      label,
    );

  const card = h(
    'section',
    { class: 'card', id: 'parse-card' },
    h('h2', { class: 'card-title' }, '建立档案', h('span', { class: 'badge badge-gray', text: 'PDF / DOCX / TXT / MD' })),
    h(
      'div',
      { class: 'parser-row' },
      parserOption('rules', '本地规则解析'),
      parserOption('llm', '大模型解析'),
    ),
  );

  if (state.parser === 'llm') card.append(renderLlmBox());

  const fileInput = h('input', {
    type: 'file',
    id: 'resume-file',
    accept: '.txt,.md,.markdown,.docx,.pdf',
    disabled: state.busy,
  });
  const parseFileBtn = h('button', {
    type: 'button',
    id: 'parse-file-btn',
    class: 'btn btn-primary',
    disabled: state.busy,
    on: {
      click: () => {
        const file = fileInput.files?.[0];
        if (!file) {
          setNotice('error', '请先选择简历文件（PDF、DOCX、TXT 或 MD）');
          render();
          return;
        }
        void file
          .arrayBuffer()
          .then((buffer) => parseResumeBytes(file.name, new Uint8Array(buffer)))
          .catch((error) => {
            setNotice('error', `读取文件失败：${messageOf(error)}`);
            render();
          });
      },
    },
  }, state.busy ? '解析中…' : '解析文件');

  card.append(
    h('label', { class: 'field-label-sm', text: '上传简历文件' }),
    h('div', { class: 'row' }, h('div', { class: 'grow' }, fileInput), parseFileBtn),
    h('div', { class: 'divider', text: '或粘贴文本' }),
  );

  const textarea = h('textarea', {
    id: 'resume-text',
    rows: 4,
    placeholder: '粘贴简历文本，例如：\n中文姓名：陈小美\n出生日期：2015-03-18',
    value: state.resumeDraft,
    disabled: state.busy,
    on: {
      input: (event) => {
        state.resumeDraft = (event.target as HTMLTextAreaElement).value;
      },
    },
  });
  const parseTextBtn = h('button', {
    type: 'button',
    id: 'parse-text-btn',
    class: 'btn btn-secondary btn-block',
    disabled: state.busy,
    on: {
      click: () => {
        if (!state.resumeDraft.trim()) {
          setNotice('error', '请先粘贴简历文本');
          render();
          return;
        }
        void parseResumeBytes('粘贴文本.txt', new TextEncoder().encode(state.resumeDraft));
      },
    },
  }, state.busy ? '解析中…' : '解析粘贴文本');

  card.append(textarea, h('div', { class: 'row' }, parseTextBtn));
  card.append(
    h('p', {
      class: 'hint',
      text:
        state.parser === 'rules'
          ? '本地规则解析：不上传任何内容，字段均附带简历原文依据。'
          : '大模型解析：简历文本会发送到你上方配置的模型接口，仅在本地校验通过后入库。',
    }),
  );

  if (state.parseIssues.length > 0) {
    const list = h('ul');
    for (const issue of state.parseIssues) {
      list.append(h('li', { text: issue.message }));
    }
    card.append(
      h('details', { class: 'issues', open: state.parseIssues.some((issue) => issue.kind !== 'low-confidence') },
        h('summary', { text: `解析提示（${state.parseIssues.length}）` }),
        list,
      ),
    );
  }

  return card;
}

function renderLlmBox(): HTMLElement {
  const draftInput = (
    key: keyof StoredLlmConfig,
    id: string,
    label: string,
    type: string,
    placeholder: string,
  ): HTMLElement => {
    const attrs: Record<string, string> = { autocomplete: 'off', spellcheck: 'false' };
    if (key === 'apiKey') attrs.autocomplete = 'new-password';
    return h(
      'div',
      {},
      h('label', { class: 'field-label-sm', for: id, text: label }),
      h('input', {
        id,
        type,
        placeholder,
        value: state.llmDraft[key],
        disabled: state.busy,
        attrs,
        on: {
          input: (event) => {
            state.llmDraft[key] = (event.target as HTMLInputElement).value;
          },
        },
      }),
    );
  };

  const saveBtn = h('button', {
    type: 'button',
    id: 'llm-save-btn',
    class: 'btn btn-secondary btn-small',
    disabled: state.busy,
    on: {
      click: () => {
        void saveLlmConfigFromDraft();
      },
    },
  }, '保存模型配置');

  const clearBtn = state.llmConfig
    ? h('button', {
        type: 'button',
        id: 'llm-clear-btn',
        class: 'btn btn-ghost btn-small',
        disabled: state.busy,
        on: {
          click: () => {
            void handleClearLlmConfig();
          },
        },
      }, '清除配置')
    : null;

  return h(
    'div',
    { class: 'llm-box stack', id: 'llm-config' },
    h('p', {
      class: 'hint',
      text: 'OpenAI 兼容接口（BYOK）。简历文本仅发送到下方 Base URL，API Key 只保存在本机浏览器。',
    }),
    draftInput('baseUrl', 'llm-base-url', 'Base URL', 'url', 'https://api.example.com/v1'),
    draftInput('model', 'llm-model', '模型名称', 'text', '例如：gpt-4o-mini'),
    draftInput('apiKey', 'llm-api-key', 'API Key', 'password', '仅保存在本机'),
    h('div', { class: 'row' }, saveBtn, clearBtn),
    h('div', {
      class: 'field-meta',
      id: 'llm-status',
      text: state.llmConfig
        ? `已保存：${state.llmConfig.model} @ ${state.llmConfig.baseUrl}`
        : '尚未保存模型配置',
    }),
  );
}

async function saveLlmConfigFromDraft(): Promise<void> {
  const draft: StoredLlmConfig = {
    baseUrl: state.llmDraft.baseUrl.trim(),
    model: state.llmDraft.model.trim(),
    apiKey: state.llmDraft.apiKey.trim(),
  };
  if (!draft.baseUrl || !draft.model || !draft.apiKey) {
    setNotice('error', '请填写 Base URL、模型名称和 API Key 后再保存');
    render();
    return;
  }
  let origin: string;
  try {
    const parsed = new URL(draft.baseUrl);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') throw new Error('protocol');
    origin = `${parsed.origin}/*`;
  } catch {
    setNotice('error', 'Base URL 格式无效（需要 http/https 地址，例如 https://api.example.com/v1）');
    render();
    return;
  }

  try {
    let granted = true;
    if (chrome.permissions?.request) {
      granted = await chrome.permissions.request({ origins: [origin] });
    }
    if (!granted) {
      setNotice('error', '未授予访问该模型端点的权限，大模型解析暂不可用');
      render();
      return;
    }
    await saveLlmConfig(draft);
    state.llmConfig = draft;
    state.llmDraft = { ...draft };
    setNotice('success', '模型配置已保存在本机');
  } catch (error) {
    setNotice('error', `保存模型配置失败：${messageOf(error)}`);
  }
  render();
}

async function handleClearLlmConfig(): Promise<void> {
  try {
    await clearLlmConfig();
    state.llmConfig = null;
    state.llmDraft = { baseUrl: '', model: '', apiKey: '' };
    setNotice('success', '已清除模型配置');
  } catch (error) {
    setNotice('error', `清除模型配置失败：${messageOf(error)}`);
  }
  render();
}

function requireLlmConfig(): StoredLlmConfig {
  const config = state.llmConfig;
  if (!config || !config.baseUrl || !config.model || !config.apiKey) {
    throw new Error('尚未配置解析模型：请填写并保存 Base URL、模型名称与 API Key');
  }
  return config;
}

async function parseResumeBytes(fileName: string, bytes: Uint8Array): Promise<void> {
  if (state.busy) return;
  state.busy = true;
  state.notice = null;
  state.deleteArmed = false;
  render();
  try {
    const text = await extractResumeText(fileName, bytes);
    const extractor = state.parser === 'llm' ? createLlmExtractor(requireLlmConfig()) : createRulesExtractor();
    const result = await extractResumeProfile(text, extractor, { fileName });
    state.profile = result.profile;
    state.parseIssues = result.issues;
    state.scan = null;
    state.selectedIds = new Set();
    state.run = null;
    state.undoResult = null;
    await saveProfile(result.profile);
    const fields = Object.values(result.profile.fields);
    const filledCount = fields.filter((field) => field.value !== null).length;
    const reviewCount = fields.filter((field) => field.value !== null && field.status !== 'ok').length;
    const problemCount = result.issues.length;
    setNotice(
      problemCount > 0 ? 'info' : 'success',
      `解析完成：提取 ${filledCount} 个字段（${reviewCount} 个待确认）${problemCount > 0 ? `，${problemCount} 条解析提示` : ''}。`,
    );
  } catch (error) {
    setNotice('error', `解析失败：${messageOf(error)}`);
  } finally {
    state.busy = false;
    render();
  }
}

function renderProfileCard(): HTMLElement {
  const card = h('section', { class: 'card', id: 'profile-card' }, h('h2', { class: 'card-title' }, '我的档案'));
  const profile = state.profile;
  if (!profile) {
    card.append(
      h(
        'div',
        { class: 'empty-state' },
        h('strong', { text: '尚未建立档案' }),
        h('span', { text: '上传简历或粘贴文本后，会自动解析为结构化字段并保存在本机。' }),
      ),
    );
    return card;
  }

  const stats = profileStats(profile);
  const filledCount = Object.values(profile.fields).filter((field) => field.value !== null).length;
  card.append(
    h('div', {
      class: 'stats-line',
      id: 'profile-stats',
      text: `核心字段 ${stats.coreOk}/${stats.coreTotal} 已确认 · 待确认 ${stats.needsReview} · 已填字段 ${filledCount}`,
    }),
    h('div', {
      class: 'field-meta',
      text: `来源：${profile.sourceFileName ?? '粘贴文本'} · 解析方式：${profile.parser === 'llm' ? '大模型' : '本地规则'}${state.corrections.length > 0 ? ` · 已记录 ${state.corrections.length} 条人工修正` : ''}`,
    }),
  );

  const visibleRows = FIELD_DICTIONARY.filter((definition) => profile.fields[definition.key]);
  if (visibleRows.length === 0) {
    card.append(
      h('div', { class: 'empty-state', text: '未提取到任何字段，请检查简历内容或格式后重新解析。' }),
    );
  } else {
    for (const definition of visibleRows) {
      card.append(renderFieldRow(definition.key, profile));
    }
  }

  const actions: HTMLElement[] = [];
  if (state.corrections.length > 0) {
    actions.push(
      h('button', {
        type: 'button',
        id: 'export-corrections-btn',
        class: 'btn btn-ghost btn-small',
        disabled: state.busy,
        on: {
          click: () => {
            void handleExportCorrections();
          },
        },
      }, '导出修正记录'),
    );
  }
  actions.push(
    h('button', {
      type: 'button',
      id: 'delete-profile-btn',
      class: `btn btn-small ${state.deleteArmed ? 'btn-danger' : 'btn-ghost'}`,
      disabled: state.busy,
      on: {
        click: () => {
          void handleDeleteClick();
        },
      },
    }, state.deleteArmed ? '确认删除本地档案？' : '删除本地档案'),
  );
  card.append(h('div', { class: 'row' }, ...actions));

  return card;
}

function renderFieldRow(key: CanonicalFieldKey, profile: ApplicantProfile): HTMLElement {
  const definition = getFieldDefinition(key);
  const field = profile.fields[key];
  if (!field) return h('div', { class: 'field-row' });

  const badge =
    field.status === 'ok'
      ? h('span', { class: 'badge badge-green', text: '已确认' })
      : h('span', { class: 'badge badge-amber', text: field.value === null ? '待补充' : '待确认' });

  const head = h(
    'div',
    { class: 'field-head' },
    h('span', { class: 'field-name' }, definition.labelZh, ' ', h('span', { class: 'field-en', text: definition.labelEn })),
    badge,
  );

  let editor: HTMLElement;
  let extraConfirm: HTMLElement | null = null;
  const listField = isListField(key);

  if (listField) {
    editor = h('div', {
      class: 'field-value-readonly',
      text: field.value === null ? '（空）' : displayValue(key, field.value),
    });
    if (field.status !== 'ok' && field.value !== null) {
      extraConfirm = h(
        'div',
        { class: 'row' },
        h('button', {
          type: 'button',
          class: 'btn btn-ghost btn-small field-confirm',
          attrs: { 'data-field-confirm': key },
          disabled: state.busy,
          on: {
            click: () => {
              void confirmField(key);
            },
          },
        }, '确认列表内容'),
      );
    }
  } else {
    const input = h('input', {
      type: 'text',
      class: 'field-input grow',
      value: typeof field.value === 'string' ? field.value : '',
      placeholder: field.value === null ? '待补充，请手动填写后保存' : '填写内容',
      disabled: state.busy,
      attrs: { 'data-field-input': key, 'aria-label': definition.labelZh },
      on: {
        keydown: (event) => {
          if ((event as KeyboardEvent).key === 'Enter') {
            event.preventDefault();
            void saveScalarField(key, input);
          }
        },
      },
    });
    const saveBtn = h('button', {
      type: 'button',
      class: 'btn btn-primary btn-small field-save',
      attrs: { 'data-field-save': key },
      disabled: state.busy,
      on: {
        click: () => {
          void saveScalarField(key, input);
        },
      },
    }, '保存');
    const children: Array<Node | string> = [input, saveBtn];
    if (field.status !== 'ok' && field.value !== null) {
      children.push(
        h('button', {
          type: 'button',
          class: 'btn btn-ghost btn-small field-confirm',
          attrs: { 'data-field-confirm': key },
          disabled: state.busy,
          on: {
            click: () => {
              void confirmField(key);
            },
          },
        }, '确认'),
      );
    }
    editor = h('div', { class: 'field-edit' }, ...children);
  }

  const metaParts: string[] = [];
  if (field.sourceSnippet) metaParts.push(`原文依据：“${field.sourceSnippet}”`);
  else if (field.updatedBy === 'user') metaParts.push('手动填写');
  else if (field.value === null) metaParts.push('解析未通过校验，已留空，请手动填写后保存');
  else metaParts.push('解析结果');
  metaParts.push(`置信度 ${field.confidence.toFixed(2)}`);
  if (listField) metaParts.push('列表字段暂不支持逐项编辑，可修改简历后重新解析');

  const row = h(
    'div',
    { class: 'field-row', dataset: { fieldKey: key } },
    head,
    editor,
    extraConfirm,
    h('div', { class: 'field-meta', text: metaParts.join(' · ') }),
  );
  return row;
}

async function saveScalarField(key: CanonicalFieldKey, input: HTMLInputElement): Promise<void> {
  const profile = state.profile;
  if (!profile || state.busy) return;
  const definition = getFieldDefinition(key);
  const result = applyUserScalarEdit(profile, key as ScalarFieldKey, input.value);
  if (!result.ok) {
    setNotice('error', `无法保存「${definition.labelZh}」：${result.reason}`);
    render();
    return;
  }
  try {
    state.profile = result.profile;
    await saveProfile(result.profile);
    if (result.correction) {
      state.corrections = await appendCorrections([result.correction]);
    }
    setNotice('success', `已保存「${definition.labelZh}」`);
  } catch (error) {
    setNotice('error', `保存档案失败：${messageOf(error)}`);
  }
  render();
}

async function confirmField(key: CanonicalFieldKey): Promise<void> {
  const profile = state.profile;
  if (!profile || state.busy) return;
  const definition = getFieldDefinition(key);
  const next = confirmProfileField(profile, key);
  try {
    state.profile = next;
    await saveProfile(next);
    setNotice('success', `已确认「${definition.labelZh}」`);
  } catch (error) {
    setNotice('error', `保存档案失败：${messageOf(error)}`);
  }
  render();
}

let deleteResetTimer: ReturnType<typeof setTimeout> | null = null;

async function handleDeleteClick(): Promise<void> {
  if (!state.deleteArmed) {
    state.deleteArmed = true;
    setNotice('info', '再次点击「确认删除本地档案？」将清除本机档案与修正记录');
    render();
    if (deleteResetTimer) clearTimeout(deleteResetTimer);
    deleteResetTimer = setTimeout(() => {
      if (state.deleteArmed) {
        state.deleteArmed = false;
        render();
      }
    }, 4000);
    return;
  }
  if (deleteResetTimer) clearTimeout(deleteResetTimer);
  try {
    await deleteProfileData();
    state.profile = null;
    state.parseIssues = [];
    state.corrections = [];
    state.scan = null;
    state.selectedIds = new Set();
    state.run = null;
    state.undoResult = null;
    state.deleteArmed = false;
    setNotice('success', '已删除本机档案与修正记录');
  } catch (error) {
    setNotice('error', `删除失败：${messageOf(error)}`);
  }
  render();
}

async function handleExportCorrections(): Promise<void> {
  try {
    const records = await loadCorrections();
    state.corrections = records;
    if (records.length === 0) {
      setNotice('info', '暂无可导出的人工修正记录');
      render();
      return;
    }
    const payload = buildCorrectionsExport(records, new Date().toISOString());
    const blob = new Blob([`${JSON.stringify(payload, null, 2)}\n`], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = correctionsExportFilename(payload.exportedAt);
    document.body.append(anchor);
    anchor.click();
    anchor.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setNotice('success', `已导出 ${records.length} 条修正记录（JSON 文件）`);
  } catch (error) {
    setNotice('error', `导出修正记录失败：${messageOf(error)}`);
  }
  render();
}

function matchStatusBadge(status: FieldMatch['status']): HTMLElement {
  switch (status) {
    case 'auto':
      return h('span', { class: 'badge badge-green', text: '可自动填' });
    case 'confirm':
      return h('span', { class: 'badge badge-amber', text: '需确认' });
    case 'ambiguous':
      return h('span', { class: 'badge badge-purple', text: '多字段歧义' });
    case 'unmatched':
      return h('span', { class: 'badge badge-gray', text: '未匹配' });
    default:
      return h('span', { class: 'badge badge-gray', text: '跳过' });
  }
}

function renderFillTab(): HTMLElement[] {
  if (!state.profile) {
    return [
      h(
        'section',
        { class: 'card', id: 'fill-empty' },
        h(
          'div',
          { class: 'empty-state' },
          h('strong', { text: '还没有本地档案' }),
          h('span', { text: '请先在「我的档案」上传简历并解析，再回来扫描申请网页。' }),
          h('div', { class: 'row' },
            h('button', {
              type: 'button',
              id: 'go-profile-btn',
              class: 'btn btn-primary',
              on: {
                click: () => {
                  state.tab = 'profile';
                  render();
                },
              },
            }, '去建立档案'),
          ),
        ),
      ),
    ];
  }

  const nodes: HTMLElement[] = [
    h('p', {
      class: 'hint',
      id: 'fill-guide',
      text: '流程：核对档案 → 扫描当前页面 → 勾选字段 → 填入 → 在页面上核对后自行提交（插件不会自动提交）。',
    }),
  ];
  const scan = state.scan;

  const scanCard = h(
    'section',
    { class: 'card', id: 'scan-card' },
    h(
      'div',
      { class: 'scan-head' },
      h('h2', { class: 'card-title', text: '当前申请页面' }),
      h('button', {
        type: 'button',
        id: 'scan-btn',
        class: 'btn btn-primary btn-small',
        disabled: state.fillBusy,
        on: {
          click: () => {
            void scanCurrentPage();
          },
        },
      }, state.fillBusy ? '处理中…' : '扫描当前页面'),
    ),
  );

  if (!scan) {
    scanCard.append(
      h('p', {
        class: 'hint',
        text: '点击「扫描当前页面」，读取当前标签页的表格字段并生成填写预览。扫描不会修改页面。',
      }),
    );
  } else if (!scan.ok) {
    scanCard.append(h('div', { class: 'notice notice-error', text: scan.error }));
  } else {
    appendAll(
      scanCard,
      h(
        'div',
        {},
        h('div', { class: 'page-title', text: scan.title || '（无标题页面）' }),
        h('div', { class: 'page-url', text: scan.url, title: scan.url }),
        h('div', {
          class: 'field-meta',
          text: scan.adapter
            ? `已匹配站点适配：${scan.adapter.name}`
            : '通用匹配（未匹配专属站点适配器）',
        }),
      ),
      h(
        'div',
        { class: 'stats-grid', id: 'scan-summary' },
        renderStat('识别字段', scan.summary.total),
        renderStat('可自动填', scan.summary.auto),
        renderStat('需确认', scan.summary.confirm),
        renderStat('多字段歧义', scan.summary.ambiguous),
        renderStat('未匹配', scan.summary.unmatched),
        renderStat('跳过', scan.summary.skipped),
      ),
      scan.summary.existing > 0
        ? h('p', {
            class: 'hint',
            text: `页面已有内容：${scan.summary.existing} 个字段（默认跳过，可在下方开启覆盖）。`,
          })
        : null,
    );
  }
  nodes.push(scanCard);

  if (scan && scan.ok) {
    const existingAuto = scan.matches.some((match) => match.status === 'auto' && match.hasExistingValue);
    const matchCard = h('section', { class: 'card', id: 'match-card' }, h('h2', { class: 'card-title' }, '字段匹配结果'));

    if (existingAuto || state.overwriteExisting) {
      matchCard.append(
        h(
          'label',
          { class: 'toggle-row' },
          h('input', {
            type: 'checkbox',
            id: 'overwrite-existing',
            checked: state.overwriteExisting,
            disabled: state.fillBusy,
            on: {
              change: (event) => {
                state.overwriteExisting = (event.target as HTMLInputElement).checked;
                if (state.overwriteExisting) {
                  for (const match of scan.matches) {
                    if (match.status === 'auto' && match.hasExistingValue) state.selectedIds.add(match.fieldId);
                  }
                } else {
                  for (const match of scan.matches) {
                    if (match.hasExistingValue) state.selectedIds.delete(match.fieldId);
                  }
                }
                render();
              },
            },
          }),
          h('span', { text: '覆盖页面已有内容（默认关闭）' }),
        ),
      );
    }

    if (scan.matches.length === 0) {
      matchCard.append(h('div', { class: 'empty-state', text: '未在当前页面发现可填写的表单字段。' }));
    } else {
      for (const match of scan.matches) {
        matchCard.append(renderMatchRow(match));
      }
    }
    nodes.push(matchCard);

    const selectedCount = state.selectedIds.size;
    nodes.push(
      h(
        'section',
        { class: 'card', id: 'fill-card' },
        h(
          'div',
          { class: 'stack' },
          h('button', {
            type: 'button',
            id: 'fill-btn',
            class: 'btn btn-primary btn-block',
            disabled: selectedCount === 0 || state.fillBusy,
            on: {
              click: () => {
                void fillSelected();
              },
            },
          }, state.fillBusy ? '处理中…' : `填入所选字段（${selectedCount}）`),
          h('p', {
            class: 'hint hint-strong',
            text: '填写后请在页面上核对内容；本工具不会自动提交表单。',
          }),
        ),
      ),
    );
  }

  if (state.run) nodes.push(renderRunCard(state.run));
  if (state.undoResult) nodes.push(renderUndoCard(state.undoResult));
  return nodes;
}

function renderStat(label: string, value: number): HTMLElement {
  return h(
    'div',
    { class: 'stat' },
    h('div', { class: 'stat-value', text: String(value) }),
    h('div', { class: 'stat-label', text: label }),
  );
}

function renderMatchRow(match: FieldMatch): HTMLElement {
  const selectable = (match.status === 'auto' || match.status === 'confirm') && match.fillValue !== null;
  const checkbox = h('input', {
    type: 'checkbox',
    class: 'match-check',
    checked: state.selectedIds.has(match.fieldId),
    disabled: !selectable || state.fillBusy,
    attrs: { 'data-field-id': match.fieldId, 'aria-label': `选择字段 ${match.label || match.fieldId}` },
    on: {
      change: (event) => {
        if ((event.target as HTMLInputElement).checked) state.selectedIds.add(match.fieldId);
        else state.selectedIds.delete(match.fieldId);
        render();
      },
    },
  });

  const body = h('div', { class: 'match-body' });
  const head = h(
    'div',
    { class: 'match-head' },
    h('span', { class: 'match-label', text: match.label || '（无可识别标签）' }),
    matchStatusBadge(match.status),
  );
  body.append(head);

  if (match.key) {
    body.append(
      h('div', {
        class: 'match-target',
        text: `→ 档案字段：${getFieldDefinition(match.key).labelZh}${match.value === null ? '（档案中暂无值）' : ''}`,
      }),
    );
  } else if (match.candidates.length > 1) {
    const names = match.candidates.map((key) => getFieldDefinition(key).labelZh).join(' / ');
    body.append(h('div', { class: 'match-target', text: `候选字段：${names}` }));
  }

  if (match.fillValue !== null) {
    body.append(h('div', { class: 'match-preview', text: match.fillValue }));
  } else if (selectable === false && match.status !== 'skipped' && match.value !== null && typeof match.value === 'string') {
    body.append(h('div', { class: 'match-preview empty', text: `档案值：${match.value}` }));
  }

  if (match.hasExistingValue && (match.status === 'auto' || match.status === 'confirm')) {
    body.append(
      h('div', {
        class: 'match-meta warn',
        text: `页面已有内容，默认跳过${state.overwriteExisting ? '（已开启覆盖）' : ''}`,
      }),
    );
  }

  const confidence = match.confidence > 0 ? `置信度 ${Math.round(match.confidence * 100)}%` : '';
  body.append(
    h('div', {
      class: 'match-meta',
      text: [match.reason, confidence].filter((part) => part !== '').join(' · '),
    }),
  );

  return h('div', { class: `match-row${selectable ? '' : ' disabled'}`, dataset: { matchFieldId: match.fieldId } }, checkbox, body);
}

function renderRunCard(run: FillRun): HTMLElement {
  const card = h(
    'section',
    { class: 'card', id: 'run-card' },
    h('h2', { class: 'card-title' }, '填写结果'),
    h('div', {
      class: 'stats-line',
      id: 'run-summary',
      text: `计划 ${run.summary.planned} · 已填 ${run.summary.filled} · 跳过 ${run.summary.skipped} · 失败 ${run.summary.failed}`,
    }),
  );

  const badgeFor = (status: string): HTMLElement => {
    if (status === 'filled') return h('span', { class: 'badge badge-green', text: '已填' });
    if (status === 'skipped') return h('span', { class: 'badge badge-amber', text: '跳过' });
    return h('span', { class: 'badge badge-red', text: '失败' });
  };

  for (const entry of run.entries) {
    const targetName = getFieldDefinition(entry.key).labelZh;
    const title = `${entry.label || '（无标签）'} → ${targetName}`;
    const diff = `${entry.before || '（空）'} → ${entry.after || '（空）'}${entry.status === 'filled' ? '' : ` · ${entry.reason}`}`;
    card.append(
      h(
        'div',
        { class: 'run-entry' },
        badgeFor(entry.status),
        h('div', { class: 'run-entry-body' },
          h('div', { text: title }),
          h('div', { class: 'run-entry-diff', text: diff }),
        ),
      ),
    );
  }

  card.append(
    h(
      'div',
      { class: 'row' },
      h('button', {
        type: 'button',
        id: 'undo-btn',
        class: 'btn btn-ghost btn-small',
        disabled: state.fillBusy,
        on: {
          click: () => {
            void undoLastFill();
          },
        },
      }, '撤销本次填写'),
    ),
  );
  return card;
}

function renderUndoCard(undo: UndoResult): HTMLElement {
  const card = h(
    'section',
    { class: 'card', id: 'undo-card' },
    h('h2', { class: 'card-title', text: '撤销结果' }),
    h('div', {
      class: 'stats-line',
      text: `已恢复 ${undo.restored} 个字段${undo.preserved > 0 ? `，保留 ${undo.preserved} 个（手动修改或已失效）` : ''}。`,
    }),
  );
  for (const entry of undo.entries) {
    if (entry.status !== 'preserved') continue;
    const match = state.scan && state.scan.ok ? state.scan.matches.find((item) => item.fieldId === entry.fieldId) : undefined;
    const name = match?.label || entry.fieldId;
    card.append(h('div', { class: 'field-meta', text: `${name}：${entry.reason}` }));
  }
  return card;
}

async function getActiveTab(): Promise<chrome.tabs.Tab> {
  const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
  const tab = tabs[0];
  if (!tab || tab.id === undefined) throw new Error('找不到当前标签页');
  return tab;
}

async function ensureContentScript(tabId: number): Promise<void> {
  await chrome.scripting.executeScript({ target: { tabId }, files: ['content.js'] });
}

async function sendToTab<T extends ExtensionResponse>(tabId: number, message: ExtensionRequest): Promise<T> {
  return (await chrome.tabs.sendMessage(tabId, message)) as T;
}

async function scanCurrentPage(): Promise<void> {
  if (!state.profile) {
    setNotice('error', '请先建立本地档案');
    render();
    return;
  }
  if (state.fillBusy) return;
  state.fillBusy = true;
  state.notice = null;
  state.run = null;
  state.undoResult = null;
  render();
  try {
    const tab = await getActiveTab();
    const url = tab.url ?? '';
    if (!/^https?:\/\//i.test(url)) {
      throw new Error('请先切换到学校申请网页（http/https）后再扫描');
    }
    await ensureContentScript(tab.id!);
    const response = await sendToTab<ScanResponse>(tab.id!, { type: 'HSA_SCAN_FORM', profile: state.profile });
    state.scan = response;
    if (response.ok) {
      state.selectedIds = new Set(
        response.matches
          .filter((match) => match.status === 'auto' && !match.hasExistingValue)
          .map((match) => match.fieldId),
      );
      if (response.matches.length === 0) {
        setNotice('info', '未在当前页面发现可填写的表单字段');
      }
    } else {
      state.selectedIds = new Set();
      setNotice('error', response.error);
    }
  } catch (error) {
    state.scan = null;
    state.selectedIds = new Set();
    setNotice('error', describeExtensionError(error, '扫描失败'));
  } finally {
    state.fillBusy = false;
    render();
  }
}

async function fillSelected(): Promise<void> {
  if (!state.profile || !state.scan || !state.scan.ok) {
    setNotice('error', '请先扫描当前页面');
    render();
    return;
  }
  if (state.fillBusy) return;
  const plan = buildFillPlan(state.scan.matches, [...state.selectedIds], {
    overwriteExisting: state.overwriteExisting,
  });
  if (plan.actions.length === 0) {
    setNotice('error', '没有可填写的字段：请勾选可填项；若页面已有内容，请打开“覆盖页面已有内容”');
    render();
    return;
  }
  state.fillBusy = true;
  state.notice = null;
  state.undoResult = null;
  render();
  try {
    const tab = await getActiveTab();
    const url = tab.url ?? '';
    if (!/^https?:\/\//i.test(url)) {
      throw new Error('请先切换到学校申请网页（http/https）后再填写');
    }
    await ensureContentScript(tab.id!);
    const response = await sendToTab<FillResponse>(tab.id!, { type: 'HSA_FILL_PLAN', plan });
    if (!response.ok) throw new Error(response.error);
    state.run = response.run;
    setNotice(
      response.run.summary.failed > 0 ? 'info' : 'success',
      `已填写 ${response.run.summary.filled} 个字段，跳过 ${response.run.summary.skipped} 个，失败 ${response.run.summary.failed} 个。请核对页面内容后手动提交。`,
    );
  } catch (error) {
    setNotice('error', describeExtensionError(error, '填写失败'));
  } finally {
    state.fillBusy = false;
    render();
  }
}

async function undoLastFill(): Promise<void> {
  if (state.fillBusy) return;
  state.fillBusy = true;
  state.notice = null;
  render();
  try {
    const tab = await getActiveTab();
    const response = await sendToTab<UndoResponse>(tab.id!, { type: 'HSA_UNDO_FILL' });
    if (!response.ok) throw new Error(response.error);
    state.undoResult = response.result;
    state.run = null;
    setNotice(
      'success',
      `已撤销 ${response.result.restored} 个字段${response.result.preserved > 0 ? `，保留 ${response.result.preserved} 个（手动修改或已失效）` : ''}。`,
    );
  } catch (error) {
    setNotice('error', describeExtensionError(error, '撤销失败'));
  } finally {
    state.fillBusy = false;
    render();
  }
}

void init();
