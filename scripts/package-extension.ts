import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateRawSync, inflateRawSync } from 'node:zlib';
import { buildExtension } from './build-extension.ts';

const root = process.cwd();

export const REQUIRED_PERMISSIONS = ['activeTab', 'scripting', 'storage'] as const;

const ZIP_VERSION = 20;
const ZIP_UTF8_FLAG = 0x0800;
const ZIP_DOS_TIME = 0;
const ZIP_DOS_DATE = 0x0021;
const ZIP_METHOD_DEFLATE = 8;

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let value = n;
    for (let bit = 0; bit < 8; bit += 1) {
      value = (value & 1) !== 0 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
    }
    table[n] = value >>> 0;
  }
  return table;
})();

export function crc32(data: Uint8Array): number {
  let crc = 0xffffffff;
  for (const byte of data) {
    crc = CRC_TABLE[(crc ^ byte) & 0xff]! ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

export interface ZipInputEntry {
  path: string;
  data: Uint8Array;
}

export interface ZipEntry {
  path: string;
  data: Buffer;
}

function assertSafeEntryPath(entryPath: string): void {
  const parts = entryPath.split('/');
  if (
    entryPath.length === 0 ||
    entryPath.startsWith('/') ||
    entryPath.includes('\\') ||
    parts.some((part) => part === '' || part === '.' || part === '..')
  ) {
    throw new Error(`ZIP 条目路径无效：${entryPath}`);
  }
}

export function createZip(entries: readonly ZipInputEntry[]): Buffer {
  if (entries.length === 0) throw new Error('ZIP 至少需要一个条目');
  if (entries.length > 0xffff) throw new Error('ZIP 条目数量超出限制');
  const seen = new Set<string>();
  const localChunks: Buffer[] = [];
  const centralChunks: Buffer[] = [];
  let offset = 0;
  for (const entry of entries) {
    assertSafeEntryPath(entry.path);
    if (seen.has(entry.path)) throw new Error(`ZIP 条目重复：${entry.path}`);
    seen.add(entry.path);

    const name = Buffer.from(entry.path, 'utf8');
    const raw = Buffer.from(entry.data);
    const compressed = deflateRawSync(raw);
    const checksum = crc32(raw);

    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(ZIP_VERSION, 4);
    local.writeUInt16LE(ZIP_UTF8_FLAG, 6);
    local.writeUInt16LE(ZIP_METHOD_DEFLATE, 8);
    local.writeUInt16LE(ZIP_DOS_TIME, 10);
    local.writeUInt16LE(ZIP_DOS_DATE, 12);
    local.writeUInt32LE(checksum, 14);
    local.writeUInt32LE(compressed.length, 18);
    local.writeUInt32LE(raw.length, 22);
    local.writeUInt16LE(name.length, 26);
    local.writeUInt16LE(0, 28);
    localChunks.push(local, name, compressed);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(ZIP_VERSION, 4);
    central.writeUInt16LE(ZIP_VERSION, 6);
    central.writeUInt16LE(ZIP_UTF8_FLAG, 8);
    central.writeUInt16LE(ZIP_METHOD_DEFLATE, 10);
    central.writeUInt16LE(ZIP_DOS_TIME, 12);
    central.writeUInt16LE(ZIP_DOS_DATE, 14);
    central.writeUInt32LE(checksum, 16);
    central.writeUInt32LE(compressed.length, 20);
    central.writeUInt32LE(raw.length, 24);
    central.writeUInt16LE(name.length, 28);
    central.writeUInt16LE(0, 30);
    central.writeUInt16LE(0, 32);
    central.writeUInt16LE(0, 34);
    central.writeUInt16LE(0, 36);
    central.writeUInt32LE(0, 38);
    central.writeUInt32LE(offset, 42);
    centralChunks.push(central, name);

    offset += local.length + name.length + compressed.length;
  }

  const centralData = Buffer.concat(centralChunks);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralData.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localChunks, centralData, eocd]);
}

export function readZip(buffer: Buffer): ZipEntry[] {
  if (buffer.length < 22) throw new Error('ZIP 文件过短');
  const minEocd = Math.max(0, buffer.length - 22 - 0xffff);
  let eocdOffset = -1;
  for (let cursor = buffer.length - 22; cursor >= minEocd; cursor -= 1) {
    if (buffer.readUInt32LE(cursor) === 0x06054b50) {
      eocdOffset = cursor;
      break;
    }
  }
  if (eocdOffset < 0) throw new Error('ZIP 缺少结束记录');

  const totalEntries = buffer.readUInt16LE(eocdOffset + 10);
  const centralSize = buffer.readUInt32LE(eocdOffset + 12);
  const centralOffset = buffer.readUInt32LE(eocdOffset + 16);
  if (centralOffset + centralSize > buffer.length) throw new Error('ZIP 中央目录越界');

  const entries: ZipEntry[] = [];
  let cursor = centralOffset;
  for (let index = 0; index < totalEntries; index += 1) {
    if (cursor + 46 > buffer.length || buffer.readUInt32LE(cursor) !== 0x02014b50) {
      throw new Error('ZIP 中央目录条目损坏');
    }
    const flags = buffer.readUInt16LE(cursor + 8);
    const method = buffer.readUInt16LE(cursor + 10);
    const checksum = buffer.readUInt32LE(cursor + 16);
    const compressedSize = buffer.readUInt32LE(cursor + 20);
    const uncompressedSize = buffer.readUInt32LE(cursor + 24);
    const nameLength = buffer.readUInt16LE(cursor + 28);
    const extraLength = buffer.readUInt16LE(cursor + 30);
    const commentLength = buffer.readUInt16LE(cursor + 32);
    const localOffset = buffer.readUInt32LE(cursor + 42);
    const nextCursor = cursor + 46 + nameLength + extraLength + commentLength;
    if (nextCursor > buffer.length) throw new Error('ZIP 中央目录条目越界');

    const name = buffer
      .subarray(cursor + 46, cursor + 46 + nameLength)
      .toString((flags & ZIP_UTF8_FLAG) !== 0 ? 'utf8' : 'latin1');
    cursor = nextCursor;

    if (localOffset + 30 > buffer.length || buffer.readUInt32LE(localOffset) !== 0x04034b50) {
      throw new Error(`ZIP 本地文件头损坏：${name}`);
    }
    const localNameLength = buffer.readUInt16LE(localOffset + 26);
    const localExtraLength = buffer.readUInt16LE(localOffset + 28);
    const dataStart = localOffset + 30 + localNameLength + localExtraLength;
    const dataEnd = dataStart + compressedSize;
    if (dataEnd > buffer.length) throw new Error(`ZIP 条目数据越界：${name}`);
    const compressed = buffer.subarray(dataStart, dataEnd);

    let data: Buffer;
    if (method === ZIP_METHOD_DEFLATE) data = inflateRawSync(compressed);
    else if (method === 0) data = Buffer.from(compressed);
    else throw new Error(`不支持的 ZIP 压缩方式：${method}`);
    if (data.length !== uncompressedSize) throw new Error(`ZIP 条目大小不符：${name}`);
    if (crc32(data) !== checksum) throw new Error(`ZIP 条目校验失败：${name}`);
    entries.push({ path: name, data });
  }
  if (cursor !== centralOffset + centralSize) throw new Error('ZIP 中央目录长度不符');
  return entries;
}

export function validateDistributionManifest(manifest: Record<string, unknown>): void {
  if (manifest.manifest_version !== 3) {
    throw new Error('正式扩展必须是 Manifest V3');
  }
  if (typeof manifest.name !== 'string' || manifest.name.length === 0) {
    throw new Error('正式扩展缺少名称');
  }
  if (typeof manifest.version !== 'string' || manifest.version.length === 0) {
    throw new Error('正式扩展缺少版本号');
  }
  const permissions = Array.isArray(manifest.permissions) ? manifest.permissions.map(String) : [];
  const expected = [...REQUIRED_PERMISSIONS].sort();
  const actual = [...permissions].sort();
  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    throw new Error(
      `正式构建权限必须严格为 ${expected.join(' / ')}，实际为 ${actual.join(' / ') || '（空）'}`,
    );
  }
  if (manifest.host_permissions !== undefined) {
    throw new Error('正式构建不得包含 host_permissions');
  }
}

export interface PackageExtensionOptions {
  outDir?: string;
  zipPath?: string;
}

export interface PackageExtensionResult {
  zipPath: string;
  bytes: number;
  version: string;
  entries: string[];
}

export async function packageExtension(
  options: PackageExtensionOptions = {},
): Promise<PackageExtensionResult> {
  const built = await buildExtension(options.outDir ? { outDir: options.outDir } : {});
  const manifestRaw = await readFile(path.join(built.outDir, 'manifest.json'), 'utf8');
  const manifest = JSON.parse(manifestRaw) as Record<string, unknown>;
  validateDistributionManifest(manifest);

  const inputs: ZipInputEntry[] = [];
  for (const relativePath of built.files) {
    inputs.push({
      path: relativePath,
      data: await readFile(path.join(built.outDir, relativePath)),
    });
  }

  const archive = createZip(inputs);
  const verified = readZip(archive);
  if (verified.length !== inputs.length) {
    throw new Error('ZIP 校验失败：条目数量不一致');
  }
  for (let index = 0; index < inputs.length; index += 1) {
    const input = inputs[index]!;
    const output = verified[index]!;
    if (output.path !== input.path || !Buffer.from(input.data).equals(output.data)) {
      throw new Error(`ZIP 校验失败：${input.path} 内容不一致`);
    }
  }

  const version = String(manifest.version);
  const zipPath =
    options.zipPath ?? path.join(root, 'dist', `hk-school-application-helper-v${version}.zip`);
  await mkdir(path.dirname(zipPath), { recursive: true });
  await writeFile(zipPath, archive);

  return { zipPath, bytes: archive.length, version, entries: built.files };
}

const invokedDirectly = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (invokedDirectly) {
  packageExtension()
    .then((result) => {
      console.log(
        `扩展安装包已生成：${path.relative(root, result.zipPath)}（v${result.version}，${result.bytes} 字节，${result.entries.length} 个文件）`,
      );
      console.log(`包含文件：${result.entries.join(', ')}`);
    })
    .catch((error) => {
      console.error('打包扩展失败：', error);
      process.exitCode = 1;
    });
}
