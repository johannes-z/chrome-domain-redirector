export interface Redirect {
  source: string;
  target: string;
}

export interface Settings {
  enabled: boolean;
  redirects: Redirect[];
}

export const DEFAULT_SETTINGS: Settings = { enabled: true, redirects: [] };

export function loadSettings(): Promise<Settings> {
  return chrome.storage.sync.get<Settings>(DEFAULT_SETTINGS);
}

export function parseOrigin(input: string): string {
  const trimmed = input.trim();
  const url = new URL(trimmed.includes('://') ? trimmed : `https://${trimmed}`);
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new Error('Only http and https addresses are supported.');
  }
  if (url.pathname !== '/' || url.search || url.hash || url.username || url.password) {
    throw new Error('Enter a domain only, without path, query or credentials.');
  }
  return url.origin;
}

const hostOf = (origin: string) => new URL(origin).host;

export function createRedirect(sourceInput: string, targetInput: string, existing: Redirect[]): Redirect {
  const source = parseOrigin(sourceInput);
  const target = parseOrigin(targetInput);
  const sourceHost = hostOf(source);
  const targetHost = hostOf(target);
  const sourceHosts = existing.map((redirect) => hostOf(redirect.source));
  const targetHosts = existing.map((redirect) => hostOf(redirect.target));

  if (sourceHost === targetHost) {
    throw new Error('Source and target must be different domains.');
  }
  if (sourceHosts.includes(sourceHost)) {
    throw new Error(`${sourceHost} already has a redirect.`);
  }
  if (sourceHosts.includes(targetHost) || targetHosts.includes(sourceHost)) {
    throw new Error('This entry would chain with an existing redirect and could loop.');
  }
  return { source, target };
}

const escapeRegex = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Matching ignores the scheme so http:// visits are redirected too; the target keeps its own scheme.
export function buildRules(redirects: Redirect[]): chrome.declarativeNetRequest.Rule[] {
  const { RuleActionType, ResourceType } = chrome.declarativeNetRequest;
  return redirects.map(({ source, target }, index) => ({
    id: index + 1,
    priority: 1,
    action: { type: RuleActionType.REDIRECT, redirect: { regexSubstitution: `${target}\\1` } },
    condition: {
      regexFilter: `^https?://${escapeRegex(hostOf(source))}(/.*)$`,
      resourceTypes: [ResourceType.MAIN_FRAME],
    },
  }));
}
