import { JSDOM } from 'jsdom';
import { formatRate } from './format.ts';

export type LabelStrength = 'strong' | 'weak' | 'none';

export interface ControlInfo {
  readonly kind: string;
  readonly label: string | null;
  readonly labelStrength: LabelStrength;
}

export interface KindCount {
  readonly kind: string;
  readonly count: number;
}

export interface PortalInventory {
  readonly fillable: readonly ControlInfo[];
  readonly skipped: number;
  readonly strongLabeled: number;
  readonly weakLabeled: number;
  readonly unlabeled: number;
  readonly byKind: readonly KindCount[];
}

export interface PortalProbeEntry {
  readonly name: string;
  readonly inventory: PortalInventory;
}

const SKIPPED_INPUT_TYPES = new Set([
  'hidden',
  'submit',
  'button',
  'reset',
  'image',
  'file',
  'password',
]);

type ResolvedLabel = { readonly label: string; readonly strength: 'strong' | 'weak' };

function normalizeText(value: string | null | undefined): string {
  return (value ?? '').normalize('NFKC').trim().replace(/\s+/g, ' ');
}

function labelText(document: Document, control: Element): string {
  if (control.id) {
    for (const label of document.querySelectorAll('label[for]')) {
      if (label.getAttribute('for') === control.id) {
        const text = normalizeText(label.textContent);
        if (text !== '') return text;
      }
    }
  }
  const wrapping = control.closest('label');
  if (wrapping) {
    const text = normalizeText(wrapping.textContent);
    if (text !== '') return text;
  }
  return '';
}

function resolveLabel(document: Document, control: Element): ResolvedLabel | null {
  const fromLabel = labelText(document, control);
  if (fromLabel !== '') return { label: fromLabel, strength: 'strong' };

  const ariaLabel = normalizeText(control.getAttribute('aria-label'));
  if (ariaLabel !== '') return { label: ariaLabel, strength: 'strong' };

  const labelledBy = normalizeText(control.getAttribute('aria-labelledby'));
  if (labelledBy !== '') {
    const text = normalizeText(
      labelledBy
        .split(' ')
        .map((id) => document.getElementById(id)?.textContent ?? '')
        .join(' '),
    );
    if (text !== '') return { label: text, strength: 'strong' };
  }

  const placeholder = normalizeText(control.getAttribute('placeholder'));
  if (placeholder !== '') return { label: placeholder, strength: 'weak' };

  const title = normalizeText(control.getAttribute('title'));
  if (title !== '') return { label: title, strength: 'weak' };

  const fallback = normalizeText(control.getAttribute('name') ?? control.id ?? '');
  if (fallback !== '') return { label: fallback, strength: 'weak' };

  return null;
}

function controlKind(element: Element): string | null {
  const tag = element.tagName.toLowerCase();
  if (tag === 'textarea') return 'textarea';
  if (tag === 'select') return 'select';
  if (tag === 'input') {
    const type = (element.getAttribute('type') ?? 'text').toLowerCase();
    return SKIPPED_INPUT_TYPES.has(type) ? null : type;
  }
  return null;
}

export function scanPortalHtml(html: string): PortalInventory {
  const dom = new JSDOM(html);
  const document = dom.window.document;
  const controls: ControlInfo[] = [];
  let skipped = 0;

  for (const element of document.querySelectorAll('input, textarea, select')) {
    const kind = controlKind(element);
    if (kind === null) {
      skipped += 1;
      continue;
    }
    const resolved = resolveLabel(document, element);
    controls.push({
      kind,
      label: resolved?.label ?? null,
      labelStrength: resolved?.strength ?? 'none',
    });
  }

  const kindCounts = new Map<string, number>();
  for (const control of controls) {
    kindCounts.set(control.kind, (kindCounts.get(control.kind) ?? 0) + 1);
  }
  const byKind = [...kindCounts.entries()]
    .map(([kind, count]) => ({ kind, count }))
    .sort((a, b) => a.kind.localeCompare(b.kind));

  return {
    fillable: controls,
    skipped,
    strongLabeled: controls.filter((c) => c.labelStrength === 'strong').length,
    weakLabeled: controls.filter((c) => c.labelStrength === 'weak').length,
    unlabeled: controls.filter((c) => c.labelStrength === 'none').length,
    byKind,
  };
}

export function renderPortalReport(entries: readonly PortalProbeEntry[]): string {
  const lines: string[] = [];
  lines.push(
    '每个快照统计可填控件数量与标签强度。强标签来自 label、aria-label、aria-labelledby；弱标签来自 placeholder、title、name 或 id；其余为无标签。',
    '',
  );
  lines.push('### 快照汇总', '');
  lines.push('| 快照 | 可填控件 | 强标签 | 弱标签 | 无标签 | 强标签占比 | 跳过控件 |');
  lines.push('| --- | --- | --- | --- | --- | --- | --- |');
  for (const entry of entries) {
    const { inventory } = entry;
    const fillable = inventory.fillable.length;
    lines.push(
      `| ${entry.name} | ${fillable} | ${inventory.strongLabeled} | ${inventory.weakLabeled} | ${inventory.unlabeled} | ${formatRate(inventory.strongLabeled, fillable)} | ${inventory.skipped} |`,
    );
  }
  lines.push('');
  for (const entry of entries) {
    lines.push(`### ${entry.name}`, '');
    lines.push('| 控件类型 | 数量 |');
    lines.push('| --- | --- |');
    for (const item of entry.inventory.byKind) {
      lines.push(`| \`${item.kind}\` | ${item.count} |`);
    }
    lines.push('');
  }
  return lines.join('\n');
}
