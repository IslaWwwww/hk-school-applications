import { decodeUtf8 } from './binary.ts';
import { extractDocxText } from './docx.ts';
import { extractPdfText } from './pdf.ts';

export const MAX_RESUME_BYTES = 10 * 1024 * 1024;

export type ResumeFileKind = 'text' | 'docx' | 'pdf';

export function detectResumeKind(fileName: string): ResumeFileKind | null {
  const lower = fileName.toLowerCase();
  if (lower.endsWith('.txt') || lower.endsWith('.md') || lower.endsWith('.markdown')) return 'text';
  if (lower.endsWith('.docx')) return 'docx';
  if (lower.endsWith('.pdf')) return 'pdf';
  return null;
}

export function normalizeExtractedText(text: string): string {
  return text
    .replace(/^\uFEFF/, '')
    .replace(/\u0000/g, '')
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((line) => line.replace(/[ \t]+$/g, ''))
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export async function extractResumeText(
  fileName: string,
  data: Uint8Array | ArrayBuffer,
): Promise<string> {
  const bytes = data instanceof Uint8Array ? data : new Uint8Array(data);
  const kind = detectResumeKind(fileName);
  if (!kind) {
    if (fileName.toLowerCase().endsWith('.doc')) {
      throw new Error('暂不支持旧版 .doc 格式，请另存为 .docx 或 PDF 后再上传');
    }
    throw new Error('不支持的文件类型：仅支持 PDF、DOCX、TXT、MD');
  }
  if (bytes.length === 0) throw new Error('文件为空');
  if (bytes.length > MAX_RESUME_BYTES) throw new Error('文件过大（最多 10 MB）');

  let text: string;
  if (kind === 'text') {
    text = decodeUtf8(bytes);
    if (text.includes('\uFFFD')) {
      text = new TextDecoder('gb18030').decode(bytes);
    }
  } else if (kind === 'docx') {
    text = await extractDocxText(bytes);
  } else {
    text = await extractPdfText(bytes);
  }

  const normalized = normalizeExtractedText(text);
  if (!normalized) throw new Error('未能从文件中提取到文本');
  return normalized;
}
