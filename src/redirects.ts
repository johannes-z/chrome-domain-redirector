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

type StoredSettings = Omit<Settings, 'redirects'> & {
  redirects: (Omit<Redirect, 'enabled'> & { enabled?: boolean })[];
};

export async function loadSettings(): Promise<Settings> {
  const stored = await chrome.storage.sync.get<StoredSettings>(DEFAULT_SETTINGS);
  // Entries saved before per-entry switches existed have no enabled flag and were active.
  return {
    ...stored,
    redirects: stored.redirects.map((redirect) => ({ ...redirect, enabled: redirect.enabled ?? true })),
  };
}

interface Address {
  origin: string;
  host: string;
  path: string;
}

export class RedirectValidationError extends Error {}

function parseAddress(input: string): Address {
  const trimmed = input.trim();
  const candidate = trimmed.includes('://') ? trimmed : `https://${trimmed}`;
  if (!URL.canParse(candidate)) {
    throw new RedirectValidationError('Enter a valid domain or URL.');
  }
  const url = new URL(candidate);
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new RedirectValidationError('Only http and https addresses are supported.');
  }
  if (url.search || url.hash || url.username || url.password) {
    throw new RedirectValidationError('Enter a domain and optional path, without query or credentials.');
  }
  return { origin: url.origin, host: url.host, path: url.pathname.replace(/\/+$/, '') };
}

export function createRedirect(sourceInput: string, targetInput: string, existing: Redirect[]): Redirect {
  const source = parseAddress(sourceInput);
  const target = parseAddress(targetInput);
  const sources = existing.map((redirect) => parseAddress(redirect.source));
  const targetHosts = existing.map((redirect) => parseAddress(redirect.target).host);

  if (source.host === target.host) {
    throw new RedirectValidationError('Source and target must be different domains.');
  }
  if (sources.some(({ host, path }) => host === source.host && path === source.path)) {
    throw new RedirectValidationError(`${source.host}${source.path} already has a redirect.`);
  }
  if (sources.some(({ host }) => host === target.host) || targetHosts.includes(source.host)) {
    throw new RedirectValidationError('This entry would chain with an existing redirect and could loop.');
  }
  return { source: source.origin + source.path, target: target.origin + target.path, enabled: true };
}

export function updateRedirect(
  redirects: Redirect[],
  index: number,
  sourceInput: string,
  targetInput: string,
): Redirect[] {
  const current = redirects[index];
  if (current === undefined) throw new RangeError(`No redirect at index ${index}.`);
  const others = redirects.filter((_, i) => i !== index);
  const updated = { ...createRedirect(sourceInput, targetInput, others), enabled: current.enabled };
  return redirects.map((redirect, i) => (i === index ? updated : redirect));
}

// Evaluates rules the way Chrome does, for in-page (History API) navigations that declarativeNetRequest never sees.
export function resolveRedirect(rules: chrome.declarativeNetRequest.Rule[], url: string): string | null {
  let best: { priority: number; target: string } | null = null;
  for (const rule of rules) {
    const { regexFilter } = rule.condition;
    const substitution = rule.action.redirect?.regexSubstitution;
    if (regexFilter === undefined || substitution === undefined) continue;
    const match = new RegExp(regexFilter).exec(url);
    const priority = rule.priority ?? 1;
    if (match && (best === null || priority > best.priority)) {
      best = { priority, target: substitution.replace(/\\(\d)/g, (_, group: string) => match[Number(group)] ?? '') };
    }
  }
  return best?.target ?? null;
}

const escapeRegex = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Scheme-agnostic so http:// visits redirect too; prefixes end at a segment boundary and longer ones win.
export function buildRules(redirects: Redirect[]): chrome.declarativeNetRequest.Rule[] {
  const { RuleActionType, ResourceType } = chrome.declarativeNetRequest;
  return redirects
    .filter((redirect) => redirect.enabled)
    .map((redirect, index) => {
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
