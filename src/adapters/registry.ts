import { BUILT_IN_ADAPTERS } from './sites.ts';
import type { SiteAdapter } from './types.ts';

export const SITE_ADAPTERS: readonly SiteAdapter[] = BUILT_IN_ADAPTERS;

function parseUrl(url: string): { hostname: string; pathname: string } | null {
  try {
    const parsed = new URL(url, 'https://placeholder.invalid');
    return { hostname: parsed.hostname.toLowerCase(), pathname: parsed.pathname };
  } catch {
    return null;
  }
}

export function adapterMatchesUrl(adapter: SiteAdapter, url: string): boolean {
  const parsed = parseUrl(url);
  if (!parsed) return false;
  return adapter.domains.some((pattern) => {
    const [hostPart, ...pathParts] = pattern.toLowerCase().split('/');
    const host = hostPart ?? '';
    const pathPrefix = pathParts.join('/');
    if (parsed.hostname !== host) return false;
    if (!pathPrefix) return true;
    return parsed.pathname.replace(/^\/+/, '').startsWith(pathPrefix.replace(/^\/+/, ''));
  });
}

export function resolveSiteAdapter(url: string, adapters: readonly SiteAdapter[] = SITE_ADAPTERS): SiteAdapter | null {
  for (const adapter of adapters) {
    if (adapterMatchesUrl(adapter, url)) return adapter;
  }
  return null;
}
