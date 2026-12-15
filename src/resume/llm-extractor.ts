import { FIELD_DICTIONARY } from '../domain/field-dictionary.ts';
import type { RawExtraction, ResumeExtractor } from './types.ts';

export interface LlmExtractorConfig {
  baseUrl: string;
  apiKey: string;
  model: string;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

const FIELD_GUIDE = FIELD_DICTIONARY.map((definition) => {
  const labels = definition.resumeLabels.slice(0, 6).join('、');
  return `- ${definition.key}（${definition.labelZh} / ${definition.labelEn}；常见写法：${labels}）`;
}).join('\n');

export function buildExtractionMessages(resumeText: string): Array<{ role: 'system' | 'user'; content: string }> {
  const system = [
    '你是香港中小学申请表简历解析器。只输出一个 JSON 对象，不要输出解释或 Markdown。',
    '',
    '输出结构：',
    '{"fields":[{"key":"字段键","value":<值>,"confidence":0到1的小数,"sourceSnippet":"简历原文中的连续片段"}]}',
    '',
    '字段键与值格式：',
    '- 标量字段 value 为字符串：出生日期用 YYYY-MM-DD；性别用 "Female" 或 "Male"；电话保留原格式；邮箱小写。',
    '- languages：字符串数组，例如 ["粤语","英语","普通话"]。',
    '- educationHistory：对象数组，每项 {"school":"学校名","level":"年级/阶段或 null","startYear":"4 位年份或 null","endYear":"4 位年份或 null"}。',
    '- awards：对象数组，每项 {"title":"奖项或活动名称","year":"4 位年份或 null"}。',
    '',
    '可提取的字段键：',
    FIELD_GUIDE,
    '',
    '强制规则：',
    '1. 只提取简历中明确写出的信息，不推测、不补全、不编造。',
    '2. 每个字段的 sourceSnippet 必须逐字复制自简历原文（包含标签和值的那一小段连续文本），不得改写。',
    '3. 简历没有写的字段直接省略，不要输出 null 字段。',
    '4. 信息含糊或不确定时，把 confidence 调低（低于 0.6）。',
    '5. 只输出上面列出的字段键，不新增字段。',
  ].join('\n');

  const user = ['请解析以下简历文本：', '', '<<<RESUME', resumeText, 'RESUME>>>'].join('\n');
  return [
    { role: 'system', content: system },
    { role: 'user', content: user },
  ];
}

function stripCodeFence(content: string): string {
  const trimmed = content.trim();
  const fenced = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  return fenced ? (fenced[1] ?? '').trim() : trimmed;
}

function parseJsonLoose(content: string): unknown {
  const stripped = stripCodeFence(content);
  try {
    return JSON.parse(stripped);
  } catch {
    const start = stripped.indexOf('{');
    const end = stripped.lastIndexOf('}');
    if (start >= 0 && end > start) {
      return JSON.parse(stripped.slice(start, end + 1));
    }
    throw new Error('解析模型返回的内容不是有效 JSON');
  }
}

export function parseModelContent(content: string): RawExtraction[] {
  const root = parseJsonLoose(content);
  const rawFields = Array.isArray(root)
    ? root
    : isRecord(root) && Array.isArray(root.fields)
      ? root.fields
      : null;
  if (!rawFields) {
    throw new Error('解析模型返回的 JSON 缺少 fields 数组');
  }
  const items: RawExtraction[] = [];
  for (const entry of rawFields) {
    if (!isRecord(entry) || typeof entry.key !== 'string') continue;
    const item: RawExtraction = {
      key: entry.key,
      value: entry.value,
    };
    if (typeof entry.confidence === 'number') item.confidence = entry.confidence;
    if (typeof entry.sourceSnippet === 'string' || entry.sourceSnippet === null) {
      item.sourceSnippet = entry.sourceSnippet;
    }
    items.push(item);
  }
  return items;
}

function truncate(text: string, max: number): string {
  return text.length <= max ? text : `${text.slice(0, max)}…`;
}

export class OpenAiCompatibleExtractor implements ResumeExtractor {
  readonly parser = 'llm' as const;
  private readonly config: LlmExtractorConfig;

  constructor(config: LlmExtractorConfig) {
    this.config = config;
  }

  async extract(resumeText: string): Promise<RawExtraction[]> {
    const baseUrl = this.config.baseUrl.replace(/\/+$/, '');
    if (!baseUrl) throw new Error('尚未配置解析模型 Base URL');
    if (!this.config.apiKey) throw new Error('尚未配置解析模型 API Key');
    if (!this.config.model) throw new Error('尚未配置解析模型名称');

    const fetchImpl = this.config.fetchImpl ?? fetch;
    const controller = new AbortController();
    const timeoutMs = this.config.timeoutMs ?? 60000;
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const response = await fetchImpl(`${baseUrl}/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${this.config.apiKey}`,
        },
        body: JSON.stringify({
          model: this.config.model,
          temperature: 0,
          response_format: { type: 'json_object' },
          messages: buildExtractionMessages(resumeText),
        }),
        signal: controller.signal,
      });

      if (!response.ok) {
        const detail = await response.text().catch(() => '');
        throw new Error(
          `解析模型请求失败（HTTP ${response.status}）${detail ? `：${truncate(detail.replace(/\s+/g, ' ').trim(), 160)}` : ''}`,
        );
      }

      const data: unknown = await response.json();
      const content = isRecord(data)
        ? (() => {
            const choices = data.choices;
            if (!Array.isArray(choices) || choices.length === 0) return null;
            const first = choices[0];
            if (!isRecord(first) || !isRecord(first.message)) return null;
            return typeof first.message.content === 'string' ? first.message.content : null;
          })()
        : null;
      if (content === null) throw new Error('解析模型返回格式无效：缺少 choices[0].message.content');
      return parseModelContent(content);
    } catch (error) {
      if (error instanceof Error && error.name === 'AbortError') {
        throw new Error(`解析模型请求超时（${Math.round(timeoutMs / 1000)} 秒）`);
      }
      throw error;
    } finally {
      clearTimeout(timer);
    }
  }
}

export function createLlmExtractor(config: LlmExtractorConfig): ResumeExtractor {
  return new OpenAiCompatibleExtractor(config);
}
