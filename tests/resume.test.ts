import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { deflateRawSync, deflateSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { extractResumeText, normalizeExtractedText } from '../src/resume/extract-text.ts';
import { buildExtractionMessages, createLlmExtractor, parseModelContent } from '../src/resume/llm-extractor.ts';
import { extractResumeProfile, parseResumeItems } from '../src/resume/parse-profile.ts';
import { extractByRules, createRulesExtractor } from '../src/resume/rules-extractor.ts';
import type { RawExtraction, ResumeExtractor } from '../src/resume/types.ts';
import { extractDocxText } from '../src/resume/docx.ts';
import { extractPdfText, extractTextFromContentStream } from '../src/resume/pdf.ts';

function u16(value: number): Buffer {
  const buffer = Buffer.alloc(2);
  buffer.writeUInt16LE(value);
  return buffer;
}

function u32(value: number): Buffer {
  const buffer = Buffer.alloc(4);
  buffer.writeUInt32LE(value);
  return buffer;
}

function buildZip(
  entries: Array<{ name: string; content: string | Uint8Array; deflate?: boolean }>,
): Uint8Array {
  const locals: Buffer[] = [];
  const centrals: Buffer[] = [];
  let offset = 0;
  for (const entry of entries) {
    const name = Buffer.from(entry.name, 'utf8');
    const raw = typeof entry.content === 'string' ? Buffer.from(entry.content, 'utf8') : Buffer.from(entry.content);
    const method = entry.deflate ? 8 : 0;
    const compressed = entry.deflate ? deflateRawSync(raw) : raw;
    const local = Buffer.concat([
      u32(0x04034b50), u16(20), u16(0), u16(method), u16(0), u16(0), u32(0),
      u32(compressed.length), u32(raw.length), u16(name.length), u16(0), name, compressed,
    ]);
    const central = Buffer.concat([
      u32(0x02014b50), u16(20), u16(20), u16(0), u16(method), u16(0), u16(0), u32(0),
      u32(compressed.length), u32(raw.length), u16(name.length), u16(0), u16(0), u16(0), u16(0),
      u32(0), u32(offset), name,
    ]);
    locals.push(local);
    centrals.push(central);
    offset += local.length;
  }
  const centralDirectory = Buffer.concat(centrals);
  const eocd = Buffer.concat([
    u32(0x06054b50), u16(0), u16(0), u16(entries.length), u16(entries.length),
    u32(centralDirectory.length), u32(offset), u16(0),
  ]);
  return new Uint8Array(Buffer.concat([...locals, centralDirectory, eocd]));
}

function buildDocx(paragraphXml: string[], options: { deflate?: boolean } = {}): Uint8Array {
  const documentXml = [
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
    '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>',
    ...paragraphXml,
    '</w:body></w:document>',
  ].join('');
  return buildZip([
    { name: '[Content_Types].xml', content: '<Types/>' },
    { name: 'word/document.xml', content: documentXml, ...(options.deflate ? { deflate: true } : {}) },
  ]);
}

function buildPdf(contentStream: string, options: { compress?: boolean; encrypt?: boolean } = {}): Uint8Array {
  const contentBytes = Buffer.from(contentStream, 'latin1');
  const data = options.compress ? deflateSync(contentBytes) : contentBytes;
  const filter = options.compress ? ' /Filter /FlateDecode' : '';
  const encrypt = options.encrypt ? ' /Encrypt 9 0 R' : '';
  const parts: Buffer[] = [
    Buffer.from('%PDF-1.4\n', 'latin1'),
    Buffer.from('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n', 'latin1'),
    Buffer.from('2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n', 'latin1'),
    Buffer.from('3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R >>\nendobj\n', 'latin1'),
    Buffer.from(`4 0 obj\n<< /Length ${data.length}${filter} >>\nstream\n`, 'latin1'),
    data,
    Buffer.from('\nendstream\nendobj\n', 'latin1'),
    Buffer.from(`trailer\n<< /Root 1 0 R${encrypt} >>\n%%EOF\n`, 'latin1'),
  ];
  return new Uint8Array(Buffer.concat(parts));
}

describe('DOCX text extraction', () => {
  it('extracts paragraphs, tabs, breaks and entities from stored entries', async () => {
    const docx = buildDocx([
      '<w:p><w:r><w:t>中文姓名：</w:t></w:r><w:r><w:t>陈小美</w:t></w:r></w:p>',
      '<w:p><w:r><w:t>Email:</w:t><w:tab/><w:t>chen@example.com &amp; test</w:t></w:r></w:p>',
      '<w:p><w:r><w:t>Line A</w:t><w:br/><w:t>Line B</w:t></w:r></w:p>',
    ]);
    const text = await extractDocxText(docx);
    expect(text).toBe('中文姓名：陈小美\nEmail: chen@example.com & test\nLine A\nLine B');
  });

  it('extracts deflated entries', async () => {
    const docx = buildDocx(
      ['<w:p><w:r><w:t>Name: Example Student</w:t></w:r></w:p>'],
      { deflate: true },
    );
    expect(await extractDocxText(docx)).toBe('Name: Example Student');
  });

  it('rejects invalid docx bytes with a readable error', async () => {
    await expect(extractDocxText(new Uint8Array([1, 2, 3, 4]))).rejects.toThrow('ZIP 文件结构无效');
  });
});

describe('PDF text extraction', () => {
  it('extracts literal strings, hex strings and TJ arrays', () => {
    const content = [
      'BT /F1 12 Tf 50 760 Td (Chinese Name: Chan Siu Mei) Tj',
      '0 -14 Td <FEFF4E2D658759D3540D> Tj',
      '0 -14 Td [(Email: ) -5 (parent@example.com)] TJ',
      'ET',
    ].join(' ');
    const text = extractTextFromContentStream(content);
    expect(text).toBe('Chinese Name: Chan Siu Mei\n中文姓名\nEmail: parent@example.com');
  });

  it('extracts from uncompressed and FlateDecode PDFs', async () => {
    const content = 'BT 50 760 Td (Student Name: Lam Siu Lok) Tj 0 -14 Td (Gender: Male) Tj ET';
    expect(await extractPdfText(buildPdf(content))).toBe('Student Name: Lam Siu Lok\nGender: Male');
    expect(await extractPdfText(buildPdf(content, { compress: true }))).toBe(
      'Student Name: Lam Siu Lok\nGender: Male',
    );
  });

  it('rejects encrypted and text-less PDFs', async () => {
    await expect(extractPdfText(buildPdf('BT (x) Tj ET', { encrypt: true }))).rejects.toThrow('加密');
    await expect(extractPdfText(buildPdf('0 0 m 100 100 l S'))).rejects.toThrow('未找到可提取的文本');
  });
});

describe('extractResumeText dispatch', () => {
  it('reads md/txt as UTF-8 and normalizes line endings', async () => {
    const text = await extractResumeText('resume.md', new TextEncoder().encode('\uFEFF- 中文姓名：陈小美\r\n\r\n- 性别：女'));
    expect(text).toBe('- 中文姓名：陈小美\n\n- 性别：女');
    expect(normalizeExtractedText(' a  \r\n\r\n\r\n b ')).toBe('a\n\n b');
  });

  it('reads docx and pdf by file extension', async () => {
    const docx = buildDocx(['<w:p><w:t>- 中文姓名：陈小美</w:t></w:p>']);
    expect(await extractResumeText('resume.DOCX', docx)).toBe('- 中文姓名：陈小美');
    const pdf = buildPdf('BT 50 760 Td (Chinese Name: Chan Siu Mei) Tj ET');
    expect(await extractResumeText('resume.pdf', pdf)).toBe('Chinese Name: Chan Siu Mei');
  });

  it('rejects unsupported, empty and oversized files', async () => {
    await expect(extractResumeText('resume.doc', new Uint8Array([1]))).rejects.toThrow('暂不支持旧版 .doc');
    await expect(extractResumeText('resume.png', new Uint8Array([1]))).rejects.toThrow('不支持的文件类型');
    await expect(extractResumeText('resume.txt', new Uint8Array())).rejects.toThrow('文件为空');
    await expect(extractResumeText('resume.txt', new Uint8Array(10 * 1024 * 1024 + 1))).rejects.toThrow('文件过大');
  });
});

describe('rules extractor', () => {
  it('extracts core fields and derives surname/given name from full English name', () => {
    const resume = [
      '# 简历',
      '- 中文姓名：陈小美',
      '- 英文姓名：Chan Siu Mei',
      '- 性别：女',
      '- 出生日期：2015-03-18',
      '- 国籍：中国',
    ].join('\n');
    const items = extractByRules(resume);
    const byKey = new Map(items.map((item) => [item.key, item]));
    expect(byKey.get('studentNameZh')).toEqual({
      key: 'studentNameZh',
      value: '陈小美',
      confidence: 0.95,
      sourceSnippet: '- 中文姓名：陈小美',
    });
    expect(byKey.get('surnameEn')?.value).toBe('Chan');
    expect(byKey.get('givenNameEn')?.value).toBe('Siu Mei');
    expect(byKey.get('givenNameEn')?.confidence).toBe(0.9);
    expect(byKey.get('fullNameEn')?.value).toBe('Chan Siu Mei');
  });

  it('handles comma-form English names, traditional labels, slash and DMY dates', () => {
    const resume = [
      '英文姓名：Chiu, Siu On',
      '學生中文姓名：黃小晴',
      '出生日期：18/03/2015',
      '聯絡電話：(+852) 6123-4567',
      '現讀學校：Example Methodist Primary School',
      '年級：Primary 4',
    ].join('\n');
    const result = parseResumeItems(resume, extractByRules(resume), { parsedAt: '2026-01-01T00:00:00.000Z' });
    expect(result.profile.fields.surnameEn?.value).toBe('Chiu');
    expect(result.profile.fields.givenNameEn?.value).toBe('Siu On');
    expect(result.profile.fields.studentNameZh?.value).toBe('黃小晴');
    expect(result.profile.fields.dateOfBirth?.value).toBe('2015-03-18');
    expect(result.profile.fields.phone?.value).toBe('+852 6123 4567');
    expect(result.profile.fields.currentSchool?.value).toBe('Example Methodist Primary School');
    expect(result.profile.fields.currentGrade?.value).toBe('Primary 4');
    expect(result.issues).toEqual([]);
  });

  it('parses lists: languages, education history and awards', () => {
    const resume = [
      '语言：粤语、英语、普通话',
      '教育经历：2018-2025 | Example Lutheran Primary School | Primary；2022-2024 Example Music Academy（Piano）',
      '奖项：2024 校际朗诵比赛冠军；2023 全港数学挑战赛金奖',
    ].join('\n');
    const result = parseResumeItems(resume, extractByRules(resume), { parsedAt: '2026-01-01T00:00:00.000Z' });
    expect(result.profile.fields.languages?.value).toEqual(['粤语', '英语', '普通话']);
    expect(result.profile.fields.educationHistory?.value).toEqual([
      { school: 'Example Lutheran Primary School', level: 'Primary', startYear: '2018', endYear: '2025' },
      { school: 'Example Music Academy', level: 'Piano', startYear: '2022', endYear: '2024' },
    ]);
    expect(result.profile.fields.awards?.value).toEqual([
      { title: '校际朗诵比赛冠军', year: '2024' },
      { title: '全港数学挑战赛金奖', year: '2023' },
    ]);
  });

  it('ignores table headers, unknown labels and non-resume lines', () => {
    const resume = ['| 项目 | 内容 |', '| --- | --- |', '| 中文姓名 | 何小柔 |', '申请年级：Primary 1', '备注：稍后补充'].join('\n');
    const items = extractByRules(resume);
    expect(items.map((item) => item.key)).toEqual(['studentNameZh']);
    expect(items[0]?.value).toBe('何小柔');
  });

  it('replaces a previous profile when the resume is re-parsed (idempotent replace)', async () => {
    const resumeA = '- 中文姓名：陈小美\n- 性别：女';
    const resumeB = '- 中文姓名：林小乐\n- 性别：男';
    const extractor = createRulesExtractor();
    const first = await extractResumeProfile(resumeA, extractor, { fileName: 'a.md', parsedAt: '2026-01-01T00:00:00.000Z' });
    const again = await extractResumeProfile(resumeA, extractor, { fileName: 'a.md', parsedAt: '2026-01-01T00:00:00.000Z' });
    expect(again.profile).toEqual(first.profile);
    const second = await extractResumeProfile(resumeB, extractor, { fileName: 'b.md', parsedAt: '2026-01-01T00:00:00.000Z' });
    expect(Object.keys(second.profile.fields).sort()).toEqual(['gender', 'studentNameZh']);
    expect(second.profile.fields.studentNameZh?.value).toBe('林小乐');
    expect(second.profile.sourceFileName).toBe('b.md');
  });

  it('parses the corpus fixture end-to-end with grounded snippets', async () => {
    const resumePath = fileURLToPath(new URL('../fixtures/resumes/sample-student-a/resume.md', import.meta.url));
    const text = await extractResumeText('resume.md', readFileSync(resumePath));
    const result = await extractResumeProfile(text, createRulesExtractor(), { fileName: 'resume.md' });
    expect(result.profile.parser).toBe('rules');
    expect(result.profile.fields.address?.value).toBe('Flat 8B, 12 Example Road, Kowloon Tong, Kowloon');
    expect(result.profile.fields.address?.status).toBe('ok');
    expect(result.profile.fields.address?.sourceSnippet).toBe('- 住址：Flat 8B, 12 Example Road, Kowloon Tong, Kowloon');
    expect(result.profile.fields.nationality?.value).toBe('Chinese');
    expect(result.issues).toEqual([]);
  });
});

describe('resume parsing boundary (anti-hallucination)', () => {
  const resumeText = '中文姓名：陈小美\n邮箱：Parent@Example.com\n住址：Flat 8B, 12 Example Road';
  const baseOptions = { parser: 'llm' as const, fileName: 'resume.md', parsedAt: '2026-01-01T00:00:00.000Z' };

  it('accepts grounded high-confidence items and normalizes values', () => {
    const result = parseResumeItems(
      resumeText,
      [
        { key: 'studentNameZh', value: '陈小美', confidence: 0.96, sourceSnippet: '中文姓名：陈小美' },
        { key: 'email', value: 'Parent@Example.com', confidence: 0.9, sourceSnippet: '邮箱：Parent@Example.com' },
      ],
      baseOptions,
    );
    expect(result.profile.fields.studentNameZh).toEqual({
      value: '陈小美',
      confidence: 0.96,
      sourceSnippet: '中文姓名：陈小美',
      status: 'ok',
      updatedBy: 'parser',
    });
    expect(result.profile.fields.email?.value).toBe('parent@example.com');
    expect(result.issues).toEqual([]);
  });

  it('rejects values without a grounded source snippet (no source, no value)', () => {
    const result = parseResumeItems(
      resumeText,
      [
        { key: 'studentNameZh', value: '陈小美', confidence: 0.99 },
        { key: 'phone', value: '61234567', confidence: 0.99, sourceSnippet: '电话：61234567' },
        { key: 'currentSchool', value: 'Guessed School', confidence: 0.99, sourceSnippet: '   ' },
      ],
      baseOptions,
    );
    expect(result.profile.fields.studentNameZh).toBeUndefined();
    expect(result.profile.fields.phone).toBeUndefined();
    expect(result.profile.fields.currentSchool).toBeUndefined();
    expect(result.issues.map((issue) => issue.kind)).toEqual(['missing-snippet', 'ungrounded', 'missing-snippet']);
  });

  it('leaves low-confidence values blank and marks medium confidence for review', () => {
    const result = parseResumeItems(
      resumeText,
      [
        { key: 'address', value: 'Flat 8B, 12 Example Road', confidence: 0.42, sourceSnippet: '住址：Flat 8B, 12 Example Road' },
        { key: 'studentNameZh', value: '陈小美', confidence: 0.75, sourceSnippet: '中文姓名：陈小美' },
      ],
      baseOptions,
    );
    expect(result.profile.fields.address).toEqual({
      value: null,
      confidence: 0.42,
      sourceSnippet: '住址：Flat 8B, 12 Example Road',
      status: 'needs_review',
      updatedBy: 'parser',
    });
    expect(result.profile.fields.studentNameZh).toEqual({
      value: '陈小美',
      confidence: 0.75,
      sourceSnippet: '中文姓名：陈小美',
      status: 'needs_review',
      updatedBy: 'parser',
    });
    expect(result.issues).toEqual([
      { key: 'address', kind: 'low-confidence', message: '住址 置信度 0.42 低于 0.6，留空待人工确认' },
    ]);
  });

  it('rejects invalid values deterministically but keeps the snippet for review', () => {
    const text = '邮箱：not-an-email\n出生日期：2015-02-30\n性别：女';
    const result = parseResumeItems(
      text,
      [
        { key: 'email', value: 'not-an-email', confidence: 0.95, sourceSnippet: '邮箱：not-an-email' },
        { key: 'dateOfBirth', value: '2015-02-30', confidence: 0.95, sourceSnippet: '出生日期：2015-02-30' },
        { key: 'gender', value: '女', confidence: 0.95, sourceSnippet: '性别：女' },
      ],
      baseOptions,
    );
    expect(result.profile.fields.email).toEqual({
      value: null,
      confidence: 0.95,
      sourceSnippet: '邮箱：not-an-email',
      status: 'needs_review',
      updatedBy: 'parser',
    });
    expect(result.profile.fields.dateOfBirth?.value).toBeNull();
    expect(result.profile.fields.gender?.value).toBe('Female');
    expect(result.issues.map((issue) => `${issue.key}:${issue.kind}`)).toEqual([
      'email:invalid',
      'dateOfBirth:invalid',
    ]);
  });

  it('ignores unknown keys, picks the highest-confidence grounded candidate', () => {
    const result = parseResumeItems(
      '中文姓名：陈小美\n英文姓名：陈小美',
      [
        { key: 'notAField', value: 'x', confidence: 1, sourceSnippet: '中文姓名：陈小美' },
        { key: 'studentNameZh', value: '陈小美', confidence: 0.7, sourceSnippet: '中文姓名：陈小美' },
        { key: 'studentNameZh', value: '陈小美', confidence: 0.95, sourceSnippet: '英文姓名：陈小美' },
        { key: 'studentNameZh', value: '陈小美', confidence: 0.65, sourceSnippet: '中文姓名：陈小美' },
      ],
      baseOptions,
    );
    expect(result.profile.fields.studentNameZh?.confidence).toBe(0.95);
    expect(result.profile.fields.studentNameZh?.sourceSnippet).toBe('英文姓名：陈小美');
    expect(result.issues).toEqual([
      { key: 'notAField', kind: 'unknown-key', message: '未知字段 notAField，已忽略' },
    ]);
  });

  it('normalizes list values and validates their shape', () => {
    const text = '语言：粤语、英语\n教育经历：2018-2025 示例小学\n奖项：2024 示例奖';
    const ok = parseResumeItems(
      text,
      [
        { key: 'languages', value: '粤语、英语、粤语', confidence: 0.9, sourceSnippet: '语言：粤语、英语' },
        {
          key: 'educationHistory',
          value: [{ school: ' 示例小学 ', level: '', startYear: 2018, endYear: '2025' }, { school: '' }],
          confidence: 0.9,
          sourceSnippet: '教育经历：2018-2025 示例小学',
        },
        { key: 'awards', value: [{ title: '示例奖', year: '2024' }], confidence: 0.9, sourceSnippet: '奖项：2024 示例奖' },
      ],
      baseOptions,
    );
    expect(ok.profile.fields.languages?.value).toEqual(['粤语', '英语']);
    expect(ok.profile.fields.educationHistory?.value).toEqual([
      { school: '示例小学', level: null, startYear: '2018', endYear: '2025' },
    ]);
    expect(ok.profile.fields.awards?.value).toEqual([{ title: '示例奖', year: '2024' }]);

    const bad = parseResumeItems(
      text,
      [{ key: 'awards', value: [{ title: '' }], confidence: 0.95, sourceSnippet: '奖项：2024 示例奖' }],
      baseOptions,
    );
    expect(bad.profile.fields.awards?.value).toBeNull();
    expect(bad.profile.fields.awards?.status).toBe('needs_review');
    expect(bad.issues[0]?.kind).toBe('invalid');
  });
});

describe('LLM extractor (OpenAI-compatible, injectable fetch)', () => {
  const resumeText = '中文姓名：陈小美\n邮箱：parent@example.com';

  it('builds messages that include schema keys and grounding rules', () => {
    const messages = buildExtractionMessages(resumeText);
    expect(messages[0]?.role).toBe('system');
    expect(messages[0]?.content).toContain('studentNameZh');
    expect(messages[0]?.content).toContain('sourceSnippet');
    expect(messages[1]?.content).toContain(resumeText);
    expect(messages[1]?.content).toContain('<<<RESUME');
  });

  it('sends a chat completion request and parses code-fenced JSON output', async () => {
    let capturedUrl = '';
    let capturedInit: RequestInit | undefined;
    const fakeFetch: typeof fetch = async (input, init) => {
      capturedUrl = String(input);
      capturedInit = init;
      return new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                content:
                  '```json\n{"fields":[{"key":"studentNameZh","value":"陈小美","confidence":0.95,"sourceSnippet":"中文姓名：陈小美"},{"key":"email","value":"parent@example.com","confidence":0.9,"sourceSnippet":"邮箱：parent@example.com"}]}\n```',
              },
            },
          ],
        }),
        { status: 200 },
      );
    };
    const extractor = createLlmExtractor({
      baseUrl: 'https://llm.example.test/v1/',
      apiKey: 'test-key',
      model: 'example-model',
      fetchImpl: fakeFetch,
    });
    const items = await extractor.extract(resumeText);
    expect(capturedUrl).toBe('https://llm.example.test/v1/chat/completions');
    expect(capturedInit?.method).toBe('POST');
    expect((capturedInit?.headers as Record<string, string>).Authorization).toBe('Bearer test-key');
    const body = JSON.parse(String(capturedInit?.body)) as { model: string; temperature: number; messages: unknown[] };
    expect(body.model).toBe('example-model');
    expect(body.temperature).toBe(0);
    expect(body.messages).toHaveLength(2);
    expect(items).toHaveLength(2);

    const result = await extractResumeProfile(resumeText, extractor, {
      fileName: 'resume.md',
      parsedAt: '2026-01-01T00:00:00.000Z',
    });
    expect(result.profile.parser).toBe('llm');
    expect(result.profile.fields.studentNameZh?.value).toBe('陈小美');
    expect(result.profile.fields.email?.value).toBe('parent@example.com');
  });

  it('surfaces HTTP errors without leaking the API key', async () => {
    const fakeFetch: typeof fetch = async () => new Response('invalid key', { status: 401 });
    const extractor = createLlmExtractor({
      baseUrl: 'https://llm.example.test/v1',
      apiKey: 'super-secret-key',
      model: 'm',
      fetchImpl: fakeFetch,
    });
    await expect(extractor.extract(resumeText)).rejects.toThrow('HTTP 401');
    try {
      await extractor.extract(resumeText);
    } catch (error) {
      expect(String(error)).not.toContain('super-secret-key');
    }
  });

  it('rejects malformed model content and missing configuration', async () => {
    expect(() => parseModelContent('not json')).toThrow('不是有效 JSON');
    expect(() => parseModelContent('{"fields":"nope"}')).toThrow('缺少 fields 数组');
    const noKey = createLlmExtractor({ baseUrl: 'https://llm.example.test/v1', apiKey: '', model: 'm' });
    await expect(noKey.extract(resumeText)).rejects.toThrow('尚未配置解析模型 API Key');
  });

  it('drops ungrounded LLM output at the boundary', async () => {
    const extractor: ResumeExtractor = {
      parser: 'llm',
      extract: async (): Promise<RawExtraction[]> => [
        { key: 'studentNameZh', value: '陈小美', confidence: 0.95, sourceSnippet: '中文姓名：陈小美' },
        { key: 'phone', value: '61234567', confidence: 0.95, sourceSnippet: '电话：61234567' },
      ],
    };
    const result = await extractResumeProfile(resumeText, extractor, { parsedAt: '2026-01-01T00:00:00.000Z' });
    expect(result.profile.fields.studentNameZh?.value).toBe('陈小美');
    expect(result.profile.fields.phone).toBeUndefined();
    expect(result.issues.map((issue) => issue.kind)).toEqual(['ungrounded']);
  });
});
