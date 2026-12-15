import type { ApplicantProfile } from '../domain/types.ts';
import type { FillRun, UndoResult } from '../filling/dom-fill.ts';
import type { FieldMatch, FillPlan, FormField, MatchSummary } from '../matching/types.ts';

export interface ScanSuccess {
  ok: true;
  url: string;
  title: string;
  adapter: { id: string; name: string } | null;
  fields: FormField[];
  matches: FieldMatch[];
  summary: MatchSummary;
}

export interface ScanFailure {
  ok: false;
  error: string;
}

export type ScanResponse = ScanSuccess | ScanFailure;

export interface FillSuccess {
  ok: true;
  run: FillRun;
}

export interface FillFailure {
  ok: false;
  error: string;
}

export type FillResponse = FillSuccess | FillFailure;

export interface UndoSuccess {
  ok: true;
  result: UndoResult;
}

export interface UndoFailure {
  ok: false;
  error: string;
}

export type UndoResponse = UndoSuccess | UndoFailure;

export interface PingResponse {
  ok: true;
  pong: true;
}

export type ExtensionRequest =
  | { type: 'HSA_PING' }
  | { type: 'HSA_SCAN_FORM'; profile: ApplicantProfile }
  | { type: 'HSA_FILL_PLAN'; plan: FillPlan }
  | { type: 'HSA_UNDO_FILL' };

export type ExtensionResponse = ScanResponse | FillResponse | UndoResponse | PingResponse;
