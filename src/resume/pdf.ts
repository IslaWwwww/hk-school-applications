import { bytesToBinaryString, inflateBytes } from './binary.ts';

type PdfToken =
  | { type: 'string'; text: string }
  | { type: 'number'; value: number }
  | { type: 'operator'; name: string }
  | { type: 'array-start' }
  | { type: 'array-end' }
  | { type: 'other' };

function decodePdfBytes(bytes: readonly number[]): string {
  if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) {
    return new TextDecoder('utf-16be').decode(new Uint8Array(bytes.slice(2)));
  }
  if (bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xfe) {
    return new TextDecoder('utf-16le').decode(new Uint8Array(bytes.slice(2)));
  }
  const raw = new Uint8Array(bytes);
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(raw);
  } catch {
    return new TextDecoder('windows-1252').decode(raw);
  }
}

function parseLiteralString(source: string, start: number): { text: string; next: number } {
  const bytes: number[] = [];
  let depth = 1;
  let i = start + 1;
  while (i < source.length) {
    const ch = source[i] ?? '';
    if (ch === '\\') {
      i += 1;
      const next = source[i] ?? '';
      if (next === 'n') {
        bytes.push(0x0a);
        i += 1;
      } else if (next === 'r') {
        bytes.push(0x0d);
        i += 1;
      } else if (next === 't') {
        bytes.push(0x09);
        i += 1;
      } else if (next === 'b') {
        bytes.push(0x08);
        i += 1;
      } else if (next === 'f') {
        bytes.push(0x0c);
        i += 1;
      } else if (next === '\r') {
        i += source[i + 1] === '\n' ? 2 : 1;
      } else if (next === '\n') {
        i += 1;
      } else if (next >= '0' && next <= '7') {
        let octal = '';
        while (octal.length < 3 && source[i] !== undefined && source[i]! >= '0' && source[i]! <= '7') {
          octal += source[i];
          i += 1;
        }
        bytes.push(Number.parseInt(octal, 8) & 0xff);
      } else if (next !== '') {
        bytes.push(next.charCodeAt(0) & 0xff);
        i += 1;
      }
      continue;
    }
    if (ch === '(') {
      depth += 1;
      bytes.push(0x28);
      i += 1;
      continue;
    }
    if (ch === ')') {
      depth -= 1;
      if (depth === 0) {
        i += 1;
        break;
      }
      bytes.push(0x29);
      i += 1;
      continue;
    }
    bytes.push(ch.charCodeAt(0) & 0xff);
    i += 1;
  }
  return { text: decodePdfBytes(bytes), next: i };
}

function parseHexString(source: string, start: number): { text: string; next: number } {
  let hex = '';
  let i = start + 1;
  while (i < source.length && source[i] !== '>') {
    const ch = source[i]!;
    if (/[0-9a-fA-F]/.test(ch)) hex += ch;
    i += 1;
  }
  if (hex.length % 2 === 1) hex += '0';
  const bytes: number[] = [];
  for (let j = 0; j < hex.length; j += 2) {
    bytes.push(Number.parseInt(hex.slice(j, j + 2), 16));
  }
  return { text: decodePdfBytes(bytes), next: i + 1 };
}

function tokenizeContent(source: string): PdfToken[] {
  const tokens: PdfToken[] = [];
  const isDelimiter = (ch: string): boolean => '()<>[]{}/%'.includes(ch);
  const isWhitespace = (ch: string): boolean => /\s/.test(ch);
  let i = 0;

  while (i < source.length) {
    const ch = source[i]!;
    if (isWhitespace(ch) || ch === '\0') {
      i += 1;
      continue;
    }
    if (ch === '%') {
      while (i < source.length && source[i] !== '\n' && source[i] !== '\r') i += 1;
      continue;
    }
    if (ch === '(') {
      const parsed = parseLiteralString(source, i);
      tokens.push({ type: 'string', text: parsed.text });
      i = parsed.next;
      continue;
    }
    if (ch === '<') {
      if (source[i + 1] === '<') {
        tokens.push({ type: 'other' });
        i += 2;
        continue;
      }
      const parsed = parseHexString(source, i);
      tokens.push({ type: 'string', text: parsed.text });
      i = parsed.next;
      continue;
    }
    if (ch === '>') {
      tokens.push({ type: 'other' });
      i += source[i + 1] === '>' ? 2 : 1;
      continue;
    }
    if (ch === '[') {
      tokens.push({ type: 'array-start' });
      i += 1;
      continue;
    }
    if (ch === ']') {
      tokens.push({ type: 'array-end' });
      i += 1;
      continue;
    }
    if (ch === '/') {
      i += 1;
      while (i < source.length && !isWhitespace(source[i]!) && !isDelimiter(source[i]!)) i += 1;
      tokens.push({ type: 'other' });
      continue;
    }
    if (ch === '+' || ch === '-' || ch === '.' || (ch >= '0' && ch <= '9')) {
      let j = i + 1;
      while (j < source.length && /[0-9+\-.]/.test(source[j]!)) j += 1;
      const raw = source.slice(i, j);
      const value = Number(raw);
      if (Number.isNaN(value)) tokens.push({ type: 'other' });
      else tokens.push({ type: 'number', value });
      i = j;
      continue;
    }
    let j = i;
    while (j < source.length && !isWhitespace(source[j]!) && !isDelimiter(source[j]!)) j += 1;
    const word = source.slice(i, j);
    i = j === i ? i + 1 : j;
    tokens.push({ type: 'operator', name: word });
  }
  return tokens;
}

export function extractTextFromContentStream(source: string): string {
  const tokens = tokenizeContent(source);
  let output = '';
  let operands: PdfToken[] = [];

  const append = (text: string): void => {
    output += text;
  };
  const newline = (): void => {
    if (output.length > 0 && !output.endsWith('\n')) output += '\n';
  };

  for (const token of tokens) {
    if (token.type !== 'operator') {
      operands.push(token);
      continue;
    }
    const operator = token.name;
    if (operator === 'Tj' || operator === "'" || operator === '"') {
      const stringOperand = [...operands].reverse().find((item) => item.type === 'string');
      if (operator !== 'Tj') newline();
      if (stringOperand && stringOperand.type === 'string') append(stringOperand.text);
    } else if (operator === 'TJ') {
      let arrayStart = -1;
      for (let i = operands.length - 1; i >= 0; i -= 1) {
        if (operands[i]?.type === 'array-start') {
          arrayStart = i;
          break;
        }
      }
      if (arrayStart >= 0) {
        for (const item of operands.slice(arrayStart + 1)) {
          if (item.type === 'string') {
            append(item.text);
          } else if (item.type === 'number' && item.value <= -120) {
            if (output.length > 0 && !/\s$/.test(output)) append(' ');
          }
        }
      }
    } else if (operator === 'Td' || operator === 'TD' || operator === 'T*' || operator === 'Tm' || operator === 'ET') {
      newline();
    }
    operands = [];
  }

  return output
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((line) => line.replace(/[ \t]+$/g, '').replace(/^[ \t]+/g, ''))
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

interface StreamSlice {
  dictionary: string;
  data: Uint8Array;
}

async function decodeStream(slice: StreamSlice): Promise<Uint8Array | null> {
  const filterMatch = slice.dictionary.match(/\/Filter\s*(?:\[\s*)?\/([A-Za-z0-9]+)/);
  if (!filterMatch) return slice.data;
  const filter = filterMatch[1];
  if (filter !== 'FlateDecode' && filter !== 'Fl') return null;
  try {
    return await inflateBytes(slice.data, 'deflate');
  } catch {
    try {
      return await inflateBytes(slice.data, 'deflate-raw');
    } catch {
      return null;
    }
  }
}

export async function extractPdfText(bytes: Uint8Array): Promise<string> {
  const binary = bytesToBinaryString(bytes);
  if (/\/Encrypt\s/.test(binary)) {
    throw new Error('暂不支持加密的 PDF，请移除密码保护后重新上传');
  }

  const streams: StreamSlice[] = [];
  const streamPattern = /(^|[^A-Za-z])stream\r?\n/g;
  let match: RegExpExecArray | null;
  while ((match = streamPattern.exec(binary)) !== null) {
    const dataStart = match.index + match[0].length;
    const end = binary.indexOf('endstream', dataStart);
    if (end < 0) continue;
    let dataEnd = end;
    while (dataEnd > dataStart && (bytes[dataEnd - 1] === 0x0a || bytes[dataEnd - 1] === 0x0d)) {
      dataEnd -= 1;
    }
    const dictStart = binary.lastIndexOf('<<', match.index);
    const dictionary =
      dictStart >= 0 && match.index - dictStart <= 4000 ? binary.slice(dictStart, match.index) : '';
    streams.push({ dictionary, data: bytes.subarray(dataStart, dataEnd) });
  }

  const pageTexts: string[] = [];
  for (const slice of streams) {
    const decoded = await decodeStream(slice);
    if (!decoded) continue;
    const content = bytesToBinaryString(decoded);
    if (!/(?:Tj|TJ|BT)/.test(content)) continue;
    const text = extractTextFromContentStream(content);
    if (text) pageTexts.push(text);
  }

  const combined = pageTexts.join('\n\n').trim();
  if (!combined) {
    throw new Error('PDF 中未找到可提取的文本（可能是扫描件或使用特殊字体编码），请上传 DOCX/TXT 或手动填写');
  }
  return combined;
}
