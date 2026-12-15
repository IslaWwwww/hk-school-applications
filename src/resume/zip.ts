import { decodeUtf8, inflateBytes } from './binary.ts';

export interface ZipEntry {
  name: string;
  compressionMethod: number;
  compressedSize: number;
  uncompressedSize: number;
  localHeaderOffset: number;
}

const EOCD_SIGNATURE = 0x06054b50;
const CENTRAL_SIGNATURE = 0x02014b50;
const LOCAL_SIGNATURE = 0x04034b50;
const EOCD_MIN_SIZE = 22;
const MAX_COMMENT_SIZE = 0xffff;

function viewOf(bytes: Uint8Array): DataView {
  return new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
}

function findEndOfCentralDirectory(bytes: Uint8Array, view: DataView): number {
  const earliest = Math.max(0, bytes.length - EOCD_MIN_SIZE - MAX_COMMENT_SIZE);
  for (let pos = bytes.length - EOCD_MIN_SIZE; pos >= earliest; pos -= 1) {
    if (view.getUint32(pos, true) === EOCD_SIGNATURE) return pos;
  }
  return -1;
}

export function listZipEntries(bytes: Uint8Array): ZipEntry[] {
  const view = viewOf(bytes);
  const eocd = findEndOfCentralDirectory(bytes, view);
  if (eocd < 0) throw new Error('ZIP 文件结构无效：未找到中央目录结尾');
  const totalEntries = view.getUint16(eocd + 10, true);
  const centralOffset = view.getUint32(eocd + 16, true);
  if (totalEntries === 0xffff || centralOffset === 0xffffffff) {
    throw new Error('暂不支持 ZIP64 格式的 DOCX');
  }
  if (centralOffset >= bytes.length) throw new Error('ZIP 文件结构无效：中央目录偏移越界');

  const entries: ZipEntry[] = [];
  let pos = centralOffset;
  while (entries.length < totalEntries) {
    if (pos + 46 > bytes.length || view.getUint32(pos, true) !== CENTRAL_SIGNATURE) {
      throw new Error('ZIP 文件结构无效：中央目录条目损坏');
    }
    const compressionMethod = view.getUint16(pos + 10, true);
    const compressedSize = view.getUint32(pos + 20, true);
    const uncompressedSize = view.getUint32(pos + 24, true);
    const nameLength = view.getUint16(pos + 28, true);
    const extraLength = view.getUint16(pos + 30, true);
    const commentLength = view.getUint16(pos + 32, true);
    const localHeaderOffset = view.getUint32(pos + 42, true);
    if (pos + 46 + nameLength > bytes.length) {
      throw new Error('ZIP 文件结构无效：条目名称越界');
    }
    const name = decodeUtf8(bytes.subarray(pos + 46, pos + 46 + nameLength)).replace(/\\/g, '/');
    entries.push({ name, compressionMethod, compressedSize, uncompressedSize, localHeaderOffset });
    pos += 46 + nameLength + extraLength + commentLength;
  }
  return entries;
}

export async function readZipEntry(bytes: Uint8Array, name: string): Promise<Uint8Array | null> {
  const entry = listZipEntries(bytes).find((candidate) => candidate.name === name);
  if (!entry) return null;
  const view = viewOf(bytes);
  const header = entry.localHeaderOffset;
  if (header + 30 > bytes.length || view.getUint32(header, true) !== LOCAL_SIGNATURE) {
    throw new Error(`ZIP 文件结构无效：${name} 的本地文件头损坏`);
  }
  const nameLength = view.getUint16(header + 26, true);
  const extraLength = view.getUint16(header + 28, true);
  const dataStart = header + 30 + nameLength + extraLength;
  const dataEnd = dataStart + entry.compressedSize;
  if (dataEnd > bytes.length) throw new Error(`ZIP 文件结构无效：${name} 数据越界`);
  const data = bytes.subarray(dataStart, dataEnd);

  if (entry.compressionMethod === 0) {
    return new Uint8Array(data);
  }
  if (entry.compressionMethod === 8) {
    return inflateBytes(data, 'deflate-raw');
  }
  throw new Error(`不支持的 ZIP 压缩方式：${entry.compressionMethod}`);
}
