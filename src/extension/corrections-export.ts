import type { CorrectionRecord } from '../domain/types.ts';

export interface CorrectionsExport {
  schema: 'hksa.corrections.export.v1';
  exportedAt: string;
  count: number;
  corrections: CorrectionRecord[];
}

export function buildCorrectionsExport(
  records: readonly CorrectionRecord[],
  exportedAt: string,
): CorrectionsExport {
  return {
    schema: 'hksa.corrections.export.v1',
    exportedAt,
    count: records.length,
    corrections: records.map((record) => ({ ...record })),
  };
}

export function correctionsExportFilename(exportedAt: string): string {
  const stamp = exportedAt.replace(/\.\d+Z$/, 'Z').replace(/[-:]/g, '');
  return `hksa-corrections-${stamp || 'export'}.json`;
}
