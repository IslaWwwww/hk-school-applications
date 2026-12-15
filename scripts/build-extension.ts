import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

export interface BuildExtensionOptions {
  outDir?: string;
  /** 仅用于 E2E 测试构建：给测试用的虚构站点主机授权，正式构建不使用。 */
  extraHostPermissions?: string[];
}

export interface BuildExtensionResult {
  outDir: string;
  files: string[];
}

const root = process.cwd();
const srcDir = path.join(root, 'src/extension');

async function bundleEntry(entry: string, outfile: string): Promise<void> {
  await build({
    entryPoints: [entry],
    outfile,
    bundle: true,
    format: 'iife',
    platform: 'browser',
    target: 'chrome116',
    sourcemap: false,
    legalComments: 'none',
    logLevel: 'silent',
  });
}

export async function buildExtension(options: BuildExtensionOptions = {}): Promise<BuildExtensionResult> {
  const outDir = options.outDir ?? path.join(root, 'dist/extension');
  await rm(outDir, { recursive: true, force: true });
  await mkdir(path.join(outDir, 'popup'), { recursive: true });

  const entries: Array<[string, string]> = [
    ['background.ts', 'background.js'],
    ['content.ts', 'content.js'],
    ['popup/popup.ts', 'popup/popup.js'],
  ];
  for (const [entry, outfile] of entries) {
    await bundleEntry(path.join(srcDir, entry), path.join(outDir, outfile));
  }

  const html = await readFile(path.join(srcDir, 'popup/popup.html'), 'utf8');
  const css = await readFile(path.join(srcDir, 'popup/popup.css'), 'utf8');
  await writeFile(path.join(outDir, 'popup/popup.html'), html, 'utf8');
  await writeFile(path.join(outDir, 'popup/popup.css'), css, 'utf8');

  const manifestRaw = await readFile(path.join(srcDir, 'manifest.json'), 'utf8');
  const manifest = JSON.parse(manifestRaw) as Record<string, unknown>;
  if (options.extraHostPermissions && options.extraHostPermissions.length > 0) {
    const existing = Array.isArray(manifest.host_permissions) ? (manifest.host_permissions as string[]) : [];
    manifest.host_permissions = [...new Set([...existing, ...options.extraHostPermissions])];
  }
  await writeFile(path.join(outDir, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');

  return {
    outDir,
    files: [
      'manifest.json',
      'background.js',
      'content.js',
      'popup/popup.html',
      'popup/popup.css',
      'popup/popup.js',
    ],
  };
}

const invokedDirectly = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (invokedDirectly) {
  buildExtension()
    .then((result) => {
      console.log(`扩展已构建到 ${path.relative(root, result.outDir)}：${result.files.join(', ')}`);
    })
    .catch((error) => {
      console.error('构建扩展失败：', error);
      process.exitCode = 1;
    });
}
