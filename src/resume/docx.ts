import { decodeUtf8, decodeXmlEntities } from './binary.ts';
import { readZipEntry } from './zip.ts';

export function documentXmlToText(xml: string): string {
  const withBreaks = xml
    .replace(/<w:tab\b[^>]*\/>/g, ' ')
    .replace(/<w:(?:br|cr)\b[^>]*\/>/g, '\n')
    .replace(/<\/w:p>/g, '\n');

  return decodeXmlEntities(withBreaks.replace(/<[^>]+>/g, ''))
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((line) => line.replace(/\s+/g, ' ').trim())
    .filter((line) => line.length > 0)
    .join('\n');
}

export async function extractDocxText(bytes: Uint8Array): Promise<string> {
  const documentXml = await readZipEntry(bytes, 'word/document.xml');
  if (!documentXml) {
    throw new Error('DOCX 缺少 word/document.xml，文件可能已损坏');
  }
  const text = documentXmlToText(decodeUtf8(documentXml));
  if (!text) throw new Error('DOCX 中没有可提取的文本');
  return text;
}
