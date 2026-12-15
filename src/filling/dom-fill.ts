import type { CanonicalFieldKey } from '../domain/types.ts';
import type { FillAction, FillPlan, FormFieldKind } from '../matching/types.ts';

export type FillEntryStatus = 'filled' | 'skipped' | 'failed';

export interface FillRunEntry {
  fieldId: string;
  key: CanonicalFieldKey;
  label: string;
  kind: FormFieldKind;
  before: string;
  after: string;
  status: FillEntryStatus;
  reason: string;
}

export interface FillRun {
  id: string;
  url: string;
  startedAt: string;
  entries: FillRunEntry[];
  summary: { planned: number; filled: number; skipped: number; failed: number };
}

export type RestoreRecord =
  | {
      kind: 'value';
      fieldId: string;
      element: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement;
      before: string;
      after: string;
    }
  | {
      kind: 'radio';
      fieldId: string;
      inputs: HTMLInputElement[];
      before: string;
      after: string;
    };

export interface FillExecution {
  run: FillRun;
  restore: RestoreRecord[];
}

export interface UndoEntry {
  fieldId: string;
  status: 'restored' | 'preserved';
  reason: string;
}

export interface UndoResult {
  restored: number;
  preserved: number;
  entries: UndoEntry[];
}

export interface ExecuteFillOptions {
  url?: string;
  labels?: ReadonlyMap<string, string>;
  now?: () => Date;
}

function createEvent(element: Element, type: string): Event {
  const view = element.ownerDocument?.defaultView;
  const EventCtor: typeof Event = view?.Event ?? Event;
  return new EventCtor(type, { bubbles: type === 'input' || type === 'change' });
}

function dispatchFieldEvents(element: Element): void {
  element.dispatchEvent(createEvent(element, 'input'));
  element.dispatchEvent(createEvent(element, 'change'));
}

function setNativeProperty(target: object, property: 'value' | 'checked', value: unknown): void {
  const proto = Object.getPrototypeOf(target) as object | null;
  const descriptor = proto ? Object.getOwnPropertyDescriptor(proto, property) : undefined;
  if (descriptor && typeof descriptor.set === 'function') {
    descriptor.set.call(target, value);
    return;
  }
  (target as unknown as Record<string, unknown>)[property] = value;
}

function tagOf(element: Element): string {
  return element.tagName.toLowerCase();
}

function isConnected(element: Element): boolean {
  return element.isConnected !== false;
}

interface ActionOutcome {
  entry: FillRunEntry;
  restore: RestoreRecord | null;
}

function failed(action: FillAction, label: string, before: string, reason: string): ActionOutcome {
  return {
    entry: {
      fieldId: action.fieldId,
      key: action.key,
      label,
      kind: action.kind,
      before,
      after: before,
      status: 'failed',
      reason,
    },
    restore: null,
  };
}

function skipped(action: FillAction, label: string, before: string, reason: string): ActionOutcome {
  return {
    entry: {
      fieldId: action.fieldId,
      key: action.key,
      label,
      kind: action.kind,
      before,
      after: before,
      status: 'skipped',
      reason,
    },
    restore: null,
  };
}

function filled(
  action: FillAction,
  label: string,
  before: string,
  after: string,
  restore: RestoreRecord,
): ActionOutcome {
  return {
    entry: {
      fieldId: action.fieldId,
      key: action.key,
      label,
      kind: action.kind,
      before,
      after,
      status: 'filled',
      reason: '已填写并校验',
    },
    restore,
  };
}

function executeAction(action: FillAction, controls: Map<string, Element[]>, label: string): ActionOutcome {
  const elements = controls.get(action.fieldId);
  if (!elements || elements.length === 0) {
    return failed(action, label, '', '页面元素已失效（可能已重新渲染）');
  }
  const connected = elements.filter(isConnected);
  if (connected.length === 0) {
    return failed(action, label, '', '页面元素已失效（可能已重新渲染）');
  }

  try {
    if (action.kind === 'radio') {
      const inputs = connected.filter((element) => tagOf(element) === 'input') as HTMLInputElement[];
      const target = inputs.find((input) => input.value === action.value);
      const beforeChecked = inputs.find((input) => input.checked);
      const before = beforeChecked?.value ?? '';
      if (!target) return failed(action, label, before, '页面中找不到对应选项');
      if (before !== '' && !action.overwrite) return skipped(action, label, before, '页面已有内容，默认跳过');
      if (!target.checked) {
        if (typeof target.click === 'function') target.click();
        if (!target.checked) {
          setNativeProperty(target, 'checked', true);
          dispatchFieldEvents(target);
        }
      }
      const after = target.checked ? target.value : '';
      if (after !== action.value) return failed(action, label, before, '写入后校验失败');
      return filled(action, label, before, after, {
        kind: 'radio',
        fieldId: action.fieldId,
        inputs,
        before,
        after,
      });
    }

    const element = connected[0]!;
    const tag = tagOf(element);

    if (action.kind === 'select') {
      if (tag !== 'select') return failed(action, label, '', '页面元素类型不匹配');
      const select = element as HTMLSelectElement;
      const before = select.value ?? '';
      const hasOption = [...select.options].some((option) => option.value === action.value);
      if (!hasOption) return failed(action, label, before, '页面中找不到对应选项');
      if (before.trim() !== '' && !action.overwrite) return skipped(action, label, before, '页面已有内容，默认跳过');
      setNativeProperty(select, 'value', action.value);
      const after = select.value ?? '';
      dispatchFieldEvents(select);
      if (after !== action.value) return failed(action, label, before, '写入后校验失败');
      return filled(action, label, before, after, { kind: 'value', fieldId: action.fieldId, element: select, before, after });
    }

    if (
      (tag === 'input' && action.kind !== 'checkbox' && action.kind !== 'unknown') ||
      (tag === 'textarea' && action.kind === 'textarea')
    ) {
      const control = element as HTMLInputElement | HTMLTextAreaElement;
      const before = control.value ?? '';
      if (before.trim() !== '' && !action.overwrite) return skipped(action, label, before, '页面已有内容，默认跳过');
      setNativeProperty(control, 'value', action.value);
      const after = control.value ?? '';
      dispatchFieldEvents(control);
      if (after !== action.value) return failed(action, label, before, '写入后校验失败');
      return filled(action, label, before, after, { kind: 'value', fieldId: action.fieldId, element: control, before, after });
    }

    return skipped(action, label, '', '暂不支持自动填写该控件');
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return failed(action, label, '', `填写失败：${message}`);
  }
}

let runSequence = 0;

export function executeFillPlan(
  plan: FillPlan,
  controls: Map<string, Element[]>,
  options: ExecuteFillOptions = {},
): FillExecution {
  const restore: RestoreRecord[] = [];
  const entries: FillRunEntry[] = [];

  for (const action of plan.actions) {
    const label = options.labels?.get(action.fieldId) ?? '';
    const outcome = executeAction(action, controls, label);
    entries.push(outcome.entry);
    if (outcome.restore) restore.push(outcome.restore);
  }

  const now = options.now?.() ?? new Date();
  runSequence += 1;
  const run: FillRun = {
    id: `fill-${now.getTime()}-${runSequence}`,
    url: options.url ?? '',
    startedAt: now.toISOString(),
    entries,
    summary: {
      planned: plan.actions.length,
      filled: entries.filter((entry) => entry.status === 'filled').length,
      skipped: entries.filter((entry) => entry.status === 'skipped').length,
      failed: entries.filter((entry) => entry.status === 'failed').length,
    },
  };

  return { run, restore };
}

function undoRestoreRecord(record: RestoreRecord): UndoEntry {
  if (record.kind === 'value') {
    const { element, before, after, fieldId } = record;
    if (!isConnected(element)) {
      return { fieldId, status: 'preserved', reason: '页面元素已失效，无法撤销' };
    }
    if ((element.value ?? '') !== after) {
      return { fieldId, status: 'preserved', reason: '当前内容已被手动修改，未撤销' };
    }
    try {
      setNativeProperty(element, 'value', before);
      dispatchFieldEvents(element);
    } catch {
      return { fieldId, status: 'preserved', reason: '撤销失败' };
    }
    if ((element.value ?? '') !== before) {
      return { fieldId, status: 'preserved', reason: '撤销失败' };
    }
    return { fieldId, status: 'restored', reason: '已恢复为填写前的内容' };
  }

  const { inputs, before, after, fieldId } = record;
  if (inputs.some((input) => !isConnected(input))) {
    return { fieldId, status: 'preserved', reason: '页面元素已失效，无法撤销' };
  }
  const currentChecked = inputs.find((input) => input.checked)?.value ?? '';
  if (currentChecked !== after) {
    return { fieldId, status: 'preserved', reason: '选项已被手动修改，未撤销' };
  }
  try {
    if (before === '') {
      for (const input of inputs) {
        if (input.checked) {
          setNativeProperty(input, 'checked', false);
          dispatchFieldEvents(input);
        }
      }
    } else {
      const previous = inputs.find((input) => input.value === before);
      if (!previous) return { fieldId, status: 'preserved', reason: '找不到原选项，未撤销' };
      if (!previous.checked) {
        previous.click();
        if (!previous.checked) {
          setNativeProperty(previous, 'checked', true);
          dispatchFieldEvents(previous);
        }
      }
    }
  } catch {
    return { fieldId, status: 'preserved', reason: '撤销失败' };
  }
  const afterUndo = inputs.find((input) => input.checked)?.value ?? '';
  if (afterUndo !== before) {
    return { fieldId, status: 'preserved', reason: '撤销失败' };
  }
  return { fieldId, status: 'restored', reason: '已恢复为填写前的选项' };
}

export function undoFillRun(execution: FillExecution): UndoResult {
  const entries = execution.restore.map(undoRestoreRecord);
  return {
    restored: entries.filter((entry) => entry.status === 'restored').length,
    preserved: entries.filter((entry) => entry.status === 'preserved').length,
    entries,
  };
}
