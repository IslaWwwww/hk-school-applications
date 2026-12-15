import type { ApplicantProfile, CorrectionRecord } from '../domain/types.ts';

export const STORAGE_KEYS = {
  profile: 'hksa.profile.v1',
  llmConfig: 'hksa.llmConfig.v1',
  corrections: 'hksa.corrections.v1',
} as const;

export interface StoredLlmConfig {
  baseUrl: string;
  model: string;
  apiKey: string;
}

const MAX_CORRECTIONS = 200;

async function readKey<T>(key: string): Promise<T | null> {
  const stored = await chrome.storage.local.get(key);
  const value = stored[key];
  return value === undefined || value === null ? null : (value as T);
}

async function writeKey(key: string, value: unknown): Promise<void> {
  await chrome.storage.local.set({ [key]: value });
}

export async function loadProfile(): Promise<ApplicantProfile | null> {
  return readKey<ApplicantProfile>(STORAGE_KEYS.profile);
}

export async function saveProfile(profile: ApplicantProfile): Promise<void> {
  await writeKey(STORAGE_KEYS.profile, profile);
}

export async function clearProfile(): Promise<void> {
  await chrome.storage.local.remove(STORAGE_KEYS.profile);
}

export async function loadLlmConfig(): Promise<StoredLlmConfig | null> {
  return readKey<StoredLlmConfig>(STORAGE_KEYS.llmConfig);
}

export async function saveLlmConfig(config: StoredLlmConfig): Promise<void> {
  await writeKey(STORAGE_KEYS.llmConfig, {
    baseUrl: config.baseUrl.trim(),
    model: config.model.trim(),
    apiKey: config.apiKey.trim(),
  });
}

export async function clearLlmConfig(): Promise<void> {
  await chrome.storage.local.remove(STORAGE_KEYS.llmConfig);
}

export async function loadCorrections(): Promise<CorrectionRecord[]> {
  return (await readKey<CorrectionRecord[]>(STORAGE_KEYS.corrections)) ?? [];
}

export async function appendCorrections(records: readonly CorrectionRecord[]): Promise<CorrectionRecord[]> {
  if (records.length === 0) return loadCorrections();
  const existing = await loadCorrections();
  const next = [...existing, ...records].slice(-MAX_CORRECTIONS);
  await writeKey(STORAGE_KEYS.corrections, next);
  return next;
}

export async function clearCorrections(): Promise<void> {
  await chrome.storage.local.remove(STORAGE_KEYS.corrections);
}

export async function deleteProfileData(): Promise<void> {
  await chrome.storage.local.remove([STORAGE_KEYS.profile, STORAGE_KEYS.corrections]);
}
