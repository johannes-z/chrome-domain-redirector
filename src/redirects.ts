export interface Redirect {
  source: string;
  target: string;
  enabled: boolean;
}

export interface Settings {
  enabled: boolean;
  redirects: Redirect[];
}

export const DEFAULT_SETTINGS: Settings = { enabled: true, redirects: [] };

type StoredSettings = Omit<Settings, 'redirects'> & { redirects: (Omit<Redirect, 'enabled'> & { enabled?: boolean })[] };

export async function loadSettings(): Promise<Settings> {
  const stored = await chrome.storage.sync.get<StoredSettings>(DEFAULT_SETTINGS);
  // Entries saved before per-entry switches existed have no enabled flag and were active.
  return { ...stored, redirects: stored.redirects.map((redirect) => ({ ...redirect, enabled: redirect.enabled ?? true })) };
}

interface Address {
  origin: string;
  host: string;
  path: string;
}

function parseAddress(input: string): Address {
  const trimmed = input.trim();
  const url = new URL(trimmed.includes('://') ? trimmed : `https://${trimmed}`);
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new Error('Only http and https addresses are supported.');
  }
  if (url.search || url.hash || url.username || url.password) {
    throw new Error('Enter a domain and optional path, without query or credentials.');
  }
  return { origin: url.origin, host: url.host, path: url.pathname.replace(/\/+$/, '') };
}

export function createRedirect(sourceInput: string, targetInput: string, existing: Redirect[]): Redirect {
  const source = parseAddress(sourceInput);
  const target = parseAddress(targetInput);
  const sources = existing.map((redirect) => parseAddress(redirect.source));
  const targetHosts = existing.map((redirect) => parseAddress(redirect.target).host);

  if (source.host === target.host) {
    throw new Error('Source and target must be different domains.');
  }
  if (sources.some(({ host, path }) => host === source.host && path === source.path)) {
    throw new Error(`${source.host}${source.path} already has a redirect.`);
  }
  if (sources.some(({ host }) => host === target.host) || targetHosts.includes(source.host)) {
    throw new Error('This entry would chain with an existing redirect and could loop.');
  }
  return { source: source.origin + source.path, target: target.origin + target.path, enabled: true };
}

const escapeRegex = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Scheme-agnostic so http:// visits redirect too; prefixes end at a segment boundary and longer ones win.
export function buildRules(redirects: Redirect[]): chrome.declarativeNetRequest.Rule[] {
  const { RuleActionType, ResourceType } = chrome.declarativeNetRequest;
  return redirects.filter((redirect) => redirect.enabled).map((redirect, index) => {
    const source = parseAddress(redirect.source);
    const target = parseAddress(redirect.target);
    return {
      id: index + 1,
      priority: source.path.length + 1,
      action: { type: RuleActionType.REDIRECT, redirect: { regexSubstitution: `${target.origin}${target.path}\\1` } },
      condition: {
        regexFilter: `^https?://${escapeRegex(source.host + source.path)}([/?].*)?$`,
        resourceTypes: [ResourceType.MAIN_FRAME],
      },
    };
  });
}
