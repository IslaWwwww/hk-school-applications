import { normalizeWhitespace } from '../domain/validators.ts';
import type { FormField, FormFieldKind, FormFieldOption, LabelSource } from './types.ts';

export interface ScannedForm {
  fields: FormField[];
  controls: Map<string, Element[]>;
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

function textOf(node: Element | null | undefined): string {
  return normalizeWhitespace(node?.textContent ?? '');
}

function humanizeId(raw: string): string {
  return raw.replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim();
}

function rootNodeOf(element: Element): Document | ShadowRoot {
  return element.getRootNode() as Document | ShadowRoot;
}

function queryLabels(document: Document, rootNode: Document | ShadowRoot, id: string): Element | null {
  if (!id) return null;
  for (const label of rootNode.querySelectorAll('label[for]')) {
    if (label.getAttribute('for') === id) {
      const text = textOf(label);
      if (text) return label;
    }
  }
  if (rootNode !== document) {
    for (const label of document.querySelectorAll('label[for]')) {
      if (label.getAttribute('for') === id) {
        const text = textOf(label);
        if (text) return label;
      }
    }
  }
  return null;
}

function findByAriaLabelledBy(
  document: Document,
  rootNode: Document | ShadowRoot,
  control: Element,
): string {
  const raw = control.getAttribute('aria-labelledby');
  if (!raw) return '';
  const parts: string[] = [];
  for (const id of raw.split(/\s+/).filter(Boolean)) {
    const target =
      (typeof rootNode.getElementById === 'function' ? rootNode.getElementById(id) : null) ??
      document.getElementById(id);
    const text = textOf(target);
    if (text) parts.push(text);
  }
  return parts.join(' ').trim();
}

function fieldsetLegendOf(control: Element): string {
  const fieldset = control.closest('fieldset');
  if (!fieldset) return '';
  for (const child of fieldset.children) {
    if (child.tagName.toLowerCase() === 'legend') {
      const text = textOf(child);
      if (text) return text;
    }
  }
  return '';
}

interface ResolvedLabel {
  label: string;
  source: LabelSource;
  strength: 'strong' | 'weak' | 'none';
}

function resolveLabel(document: Document, control: Element): ResolvedLabel {
  const rootNode = rootNodeOf(control);
  const id = control.id ?? '';

  const explicit = queryLabels(document, rootNode, id);
  if (explicit) {
    const text = textOf(explicit);
    if (text) return { label: text, source: 'label', strength: 'strong' };
  }

  const wrapping = control.closest('label');
  if (wrapping) {
    const text = textOf(wrapping);
    if (text) return { label: text, source: 'label', strength: 'strong' };
  }

  const ariaLabelRaw = normalizeWhitespace(control.getAttribute('aria-label') ?? '');
  if (ariaLabelRaw) return { label: ariaLabelRaw, source: 'aria-label', strength: 'strong' };

  const labelledBy = findByAriaLabelledBy(document, rootNode, control);
  if (labelledBy) return { label: labelledBy, source: 'aria-labelledby', strength: 'strong' };

  const legend = fieldsetLegendOf(control);
  if (legend && control.tagName.toLowerCase() !== 'input') {
    return { label: legend, source: 'fieldset-legend', strength: 'strong' };
  }

  const placeholder = normalizeWhitespace(control.getAttribute('placeholder') ?? '');
  if (placeholder) return { label: placeholder, source: 'placeholder', strength: 'weak' };

  const title = normalizeWhitespace(control.getAttribute('title') ?? '');
  if (title) return { label: title, source: 'title', strength: 'weak' };

  const fallback = humanizeId(control.getAttribute('name') ?? id);
  if (fallback) return { label: fallback, source: 'name-id', strength: 'weak' };

  return { label: '', source: 'none', strength: 'none' };
}

function resolveRadioGroupLabel(document: Document, radios: Element[]): ResolvedLabel {
  const first = radios[0];
  if (!first) return { label: '', source: 'none', strength: 'none' };
  const rootNode = rootNodeOf(first);

  const legend = fieldsetLegendOf(first);
  if (legend) return { label: legend, source: 'fieldset-legend', strength: 'strong' };

  const radioGroup = first.closest('[role="radiogroup"]');
  if (radioGroup) {
    const ariaLabel = normalizeWhitespace(radioGroup.getAttribute('aria-label') ?? '');
    if (ariaLabel) return { label: ariaLabel, source: 'aria-label', strength: 'strong' };
    const labelledBy = findByAriaLabelledBy(document, rootNode, radioGroup);
    if (labelledBy) return { label: labelledBy, source: 'aria-labelledby', strength: 'strong' };
  }

  const groupName = first.getAttribute('name') ?? '';
  if (groupName) return { label: humanizeId(groupName), source: 'name-id', strength: 'weak' };
  return { label: '', source: 'none', strength: 'none' };
}

function optionLabelOf(document: Document, radio: Element): string {
  const rootNode = rootNodeOf(radio);
  const explicit = queryLabels(document, rootNode, radio.id ?? '');
  if (explicit) {
    const text = textOf(explicit);
    if (text) return text;
  }
  const wrapping = radio.closest('label');
  if (wrapping) {
    const text = textOf(wrapping);
    if (text) return text;
  }
  const ariaLabel = normalizeWhitespace(radio.getAttribute('aria-label') ?? '');
  if (ariaLabel) return ariaLabel;
  return '';
}

function collectControls(root: Document | Element): Element[] {
  const results: Element[] = [];
  const visit = (node: Document | Element | ShadowRoot): void => {
    const tagName = (node as Element).tagName;
    if (typeof tagName === 'string') {
      const tag = tagName.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select') results.push(node as Element);
    }
    for (const element of node.querySelectorAll('input, textarea, select')) {
      if (!results.includes(element)) results.push(element);
    }
    for (const element of node.querySelectorAll('*')) {
      const shadow = element.shadowRoot;
      if (shadow) visit(shadow);
    }
  };
  visit(root);
  return results;
}

function isSkippedControl(element: Element): boolean {
  const tag = element.tagName.toLowerCase();
  if (element.closest('[hidden]')) return true;
  if (element.closest('[aria-hidden="true"]')) return true;
  if (tag === 'input') {
    const type = (element.getAttribute('type') ?? 'text').toLowerCase();
    if (SKIPPED_INPUT_TYPES.has(type)) return true;
    const input = element as HTMLInputElement;
    if (input.disabled || input.readOnly) return true;
  } else if (tag === 'textarea') {
    const textarea = element as HTMLTextAreaElement;
    if (textarea.disabled || textarea.readOnly) return true;
  } else if (tag === 'select') {
    const select = element as HTMLSelectElement;
    if (select.disabled) return true;
  }
  return false;
}

function kindForInputType(type: string): FormFieldKind {
  switch (type) {
    case 'email':
      return 'email';
    case 'tel':
      return 'tel';
    case 'date':
      return 'date';
    case 'number':
      return 'number';
    case 'url':
    case 'text':
    case '':
      return 'text';
    default:
      return 'unknown';
  }
}

interface Entry {
  kind: FormFieldKind;
  controls: Element[];
  groupName: string | null;
}

export function scanForm(root: Document | Element): ScannedForm {
  const document: Document =
    root.nodeType === 9 ? (root as Document) : ((root as Element).ownerDocument ?? (root as unknown as Document));
  const rawControls = collectControls(root).filter((element) => !isSkippedControl(element));

  const entries: Entry[] = [];
  const radioGroups = new Map<string, Entry>();

  for (const control of rawControls) {
    const tag = control.tagName.toLowerCase();
    if (tag === 'input') {
      const type = (control.getAttribute('type') ?? 'text').toLowerCase();
      if (type === 'radio') {
        const name = control.getAttribute('name') ?? '';
        const groupKey = name ? `radio:${name}` : `radio:__anonymous_${entries.length}`;
        const existing = radioGroups.get(groupKey);
        if (existing) {
          existing.controls.push(control);
        } else {
          const entry: Entry = { kind: 'radio', controls: [control], groupName: name || null };
          radioGroups.set(groupKey, entry);
          entries.push(entry);
        }
        continue;
      }
      if (type === 'checkbox') {
        entries.push({ kind: 'checkbox', controls: [control], groupName: control.getAttribute('name') || null });
        continue;
      }
      entries.push({ kind: kindForInputType(type), controls: [control], groupName: null });
      continue;
    }
    if (tag === 'textarea') {
      entries.push({ kind: 'textarea', controls: [control], groupName: null });
      continue;
    }
    entries.push({ kind: 'select', controls: [control], groupName: null });
  }

  const fields: FormField[] = [];
  const controlsMap = new Map<string, Element[]>();

  entries.forEach((entry, index) => {
    const id = `f${index}`;
    const first = entry.controls[0];
    if (!first) return;

    if (entry.kind === 'radio') {
      const resolved = resolveRadioGroupLabel(document, entry.controls);
      const options: FormFieldOption[] = entry.controls.map((control) => {
        const input = control as HTMLInputElement;
        const label = optionLabelOf(document, control) || normalizeWhitespace(input.value);
        return { value: input.value, label };
      });
      const checked = entry.controls.find((control) => (control as HTMLInputElement).checked) as
        | HTMLInputElement
        | undefined;
      const required = entry.controls.some((control) => (control as HTMLInputElement).required);
      fields.push({
        id,
        kind: 'radio',
        inputType: 'radio',
        label: resolved.label,
        labelSource: resolved.source,
        labelStrength: resolved.strength,
        name: entry.groupName ?? '',
        elementId: '',
        required,
        options,
        currentValue: checked?.value ?? '',
        hasValue: checked !== undefined,
        groupName: entry.groupName,
      });
      controlsMap.set(id, entry.controls);
      return;
    }

    if (entry.kind === 'checkbox') {
      const control = first as HTMLInputElement;
      const resolved = resolveLabel(document, control);
      const labelText = resolved.label || normalizeWhitespace(control.value);
      fields.push({
        id,
        kind: 'checkbox',
        inputType: 'checkbox',
        label: resolved.label,
        labelSource: resolved.source,
        labelStrength: resolved.strength,
        name: control.getAttribute('name') ?? '',
        elementId: control.id ?? '',
        required: control.required,
        options: [{ value: control.value, label: labelText }],
        currentValue: control.checked ? control.value : '',
        hasValue: control.checked,
        groupName: entry.groupName,
      });
      controlsMap.set(id, [control]);
      return;
    }

    if (entry.kind === 'select') {
      const select = first as HTMLSelectElement;
      const resolved = resolveLabel(document, select);
      const options: FormFieldOption[] = [...select.querySelectorAll('option')].map((option) => ({
        value: (option as HTMLOptionElement).value,
        label: textOf(option),
      }));
      const currentValue = select.value ?? '';
      fields.push({
        id,
        kind: 'select',
        inputType: 'select',
        label: resolved.label,
        labelSource: resolved.source,
        labelStrength: resolved.strength,
        name: select.getAttribute('name') ?? '',
        elementId: select.id ?? '',
        required: select.required,
        options,
        currentValue,
        hasValue: currentValue.trim() !== '',
        groupName: null,
      });
      controlsMap.set(id, [select]);
      return;
    }

    const control = first as HTMLInputElement | HTMLTextAreaElement;
    const resolved = resolveLabel(document, control);
    const currentValue = control.value ?? '';
    fields.push({
      id,
      kind: entry.kind,
      inputType:
        entry.kind === 'textarea'
          ? 'textarea'
          : ((control.getAttribute('type') ?? 'text').toLowerCase() || 'text'),
      label: resolved.label,
      labelSource: resolved.source,
      labelStrength: resolved.strength,
      name: control.getAttribute('name') ?? '',
      elementId: control.id ?? '',
      required: control.required,
      options: [],
      currentValue,
      hasValue: currentValue.trim() !== '',
      groupName: null,
    });
    controlsMap.set(id, [control]);
  });

  return { fields, controls: controlsMap };
}
