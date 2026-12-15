import { readFileSync } from 'node:fs';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  createZip,
  packageExtension,
  readZip,
  validateDistributionManifest,
} from '../scripts/package-extension.ts';
import {
  buildCorrectionsExport,
  correctionsExportFilename,
} from '../src/extension/corrections-export.ts';

describe('release packaging', () => {
  it('keeps the release manifest on least-privilege permissions', () => {
    const manifestPath = fileURLToPath(new URL('../src/extension/manifest.json', import.meta.url));
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8')) as Record<string, unknown>;
    expect(manifest.manifest_version).toBe(3);
    expect([...((manifest.permissions as string[] | undefined) ?? [])].sort()).toEqual([
      'activeTab',
      'scripting',
      'storage',
    ]);
    expect(manifest.host_permissions).toBeUndefined();
    expect(() => validateDistributionManifest(manifest)).not.toThrow();
    expect(() =>
      validateDistributionManifest({ ...manifest, host_permissions: ['https://*/*'] }),
    ).toThrow(/host_permissions/);
    expect(() =>
      validateDistributionManifest({
        ...manifest,
        permissions: ['activeTab', 'scripting', 'storage', 'tabs'],
      }),
    ).toThrow(/权限/);
  });

  it('round-trips zip entries and rejects unsafe paths or corrupt data', () => {
    const entries = [
      { path: 'manifest.json', data: Buffer.from('{"manifest_version":3}\n') },
      { path: 'popup/popup.html', data: Buffer.from('<!doctype html><html lang="zh-Hans"></html>') },
    ];
    const archive = createZip(entries);
    const parsed = readZip(archive);
    expect(parsed.map((entry) => entry.path)).toEqual(['manifest.json', 'popup/popup.html']);
    expect(parsed[1]?.data.toString('utf8')).toContain('lang="zh-Hans"');

    expect(() => createZip([{ path: '../escape.txt', data: Buffer.from('x') }])).toThrow(/路径/);
    expect(() => createZip([{ path: '/abs.txt', data: Buffer.from('x') }])).toThrow(/路径/);
    expect(() =>
      createZip([
        { path: 'a.txt', data: Buffer.from('1') },
        { path: 'a.txt', data: Buffer.from('2') },
      ]),
    ).toThrow(/重复/);

    const tampered = Buffer.from(archive);
    const dataStart = 30 + Buffer.byteLength('manifest.json', 'utf8');
    tampered[dataStart] = tampered[dataStart]! ^ 0xff;
    expect(() => readZip(tampered)).toThrow();
  });

  it('packages the formal extension build into a verified archive', async () => {
    const tempDir = await mkdtemp(path.join(os.tmpdir(), 'hksa-package-'));
    try {
      const zipPath = path.join(tempDir, 'extension.zip');
      const result = await packageExtension({
        outDir: path.join(tempDir, 'extension'),
        zipPath,
      });
      expect(result.entries).toEqual([
        'manifest.json',
        'background.js',
        'content.js',
        'popup/popup.html',
        'popup/popup.css',
        'popup/popup.js',
      ]);
      expect(result.bytes).toBeGreaterThan(0);

      const parsed = readZip(await readFile(zipPath));
      expect(parsed.map((entry) => entry.path)).toEqual(result.entries);
      const manifestEntry = parsed.find((entry) => entry.path === 'manifest.json');
      expect(manifestEntry).toBeDefined();
      const manifest = JSON.parse(manifestEntry!.data.toString('utf8')) as Record<string, unknown>;
      expect(manifest.permissions).toEqual(['activeTab', 'scripting', 'storage']);
      expect(manifest.host_permissions).toBeUndefined();
      expect(() => validateDistributionManifest(manifest)).not.toThrow();
      const popupScript = parsed.find((entry) => entry.path === 'popup/popup.js');
      expect(popupScript?.data.toString('utf8')).toContain('hksa.corrections.export.v1');
    } finally {
      await rm(tempDir, { recursive: true, force: true });
    }
  });

  it('builds a portable correction export payload', () => {
    const records = [
      {
        key: 'phone' as const,
        previousValue: '61230000',
        nextValue: '61234567',
        correctedAt: '2026-12-15T10:00:00.000Z',
      },
    ];
    const exported = buildCorrectionsExport(records, '2026-12-15T10:30:00.000Z');
    expect(exported).toEqual({
      schema: 'hksa.corrections.export.v1',
      exportedAt: '2026-12-15T10:30:00.000Z',
      count: 1,
      corrections: records,
    });
    expect(correctionsExportFilename('2026-12-15T10:30:00.000Z')).toBe(
      'hksa-corrections-20261215T103000Z.json',
    );
  });
});
