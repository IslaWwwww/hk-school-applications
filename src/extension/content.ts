import { resolveSiteAdapter } from '../adapters/registry.ts';
import type { SiteAdapter } from '../adapters/types.ts';
import { executeFillPlan, undoFillRun } from '../filling/dom-fill.ts';
import type { FillExecution } from '../filling/dom-fill.ts';
import { matchFields } from '../matching/matcher.ts';
import { scanForm } from '../matching/scan-form.ts';
import type { FieldMatch } from '../matching/types.ts';
import type { ExtensionRequest, ExtensionResponse } from './protocol.ts';

declare global {
  interface Window {
    __hksaContentLoaded?: boolean;
  }
}

interface ContentState {
  controls: Map<string, Element[]>;
  labels: Map<string, string>;
  matches: FieldMatch[];
  adapter: SiteAdapter | null;
  execution: FillExecution | null;
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

if (!window.__hksaContentLoaded) {
  window.__hksaContentLoaded = true;
  let current: ContentState | null = null;

  const handleRequest = (
    message: ExtensionRequest,
    sendResponse: (response: ExtensionResponse) => void,
  ): void => {
    switch (message.type) {
      case 'HSA_PING':
        sendResponse({ ok: true, pong: true });
        return;
      case 'HSA_SCAN_FORM': {
        try {
          const scan = scanForm(document);
          const adapter = resolveSiteAdapter(window.location.href);
          const result = matchFields(scan.fields, message.profile, { adapter });
          const labels = new Map<string, string>();
          for (const match of result.matches) labels.set(match.fieldId, match.label);
          current = {
            controls: scan.controls,
            labels,
            matches: result.matches,
            adapter,
            execution: null,
          };
          sendResponse({
            ok: true,
            url: window.location.href,
            title: document.title,
            adapter: adapter ? { id: adapter.id, name: adapter.name } : null,
            fields: scan.fields,
            matches: result.matches,
            summary: result.summary,
          });
        } catch (error) {
          sendResponse({ ok: false, error: `扫描页面失败：${messageOf(error)}` });
        }
        return;
      }
      case 'HSA_FILL_PLAN': {
        try {
          if (!current) {
            sendResponse({ ok: false, error: '请先扫描当前页面再填写' });
            return;
          }
          const execution = executeFillPlan(message.plan, current.controls, {
            url: window.location.href,
            labels: current.labels,
          });
          current.execution = execution;
          sendResponse({ ok: true, run: execution.run });
        } catch (error) {
          sendResponse({ ok: false, error: `填写失败：${messageOf(error)}` });
        }
        return;
      }
      case 'HSA_UNDO_FILL': {
        try {
          if (!current?.execution) {
            sendResponse({ ok: false, error: '没有可撤销的填写记录' });
            return;
          }
          const result = undoFillRun(current.execution);
          current.execution = null;
          sendResponse({ ok: true, result });
        } catch (error) {
          sendResponse({ ok: false, error: `撤销失败：${messageOf(error)}` });
        }
        return;
      }
      default:
        return;
    }
  };

  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (!message || typeof message !== 'object') return false;
    const type = (message as { type?: unknown }).type;
    if (typeof type !== 'string' || !type.startsWith('HSA_')) return false;
    handleRequest(message as ExtensionRequest, sendResponse as (response: ExtensionResponse) => void);
    return false;
  });
}
