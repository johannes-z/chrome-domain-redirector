export type RedirectKind = 'simple' | 'regex';

export interface Redirect {
  kind: RedirectKind;
  source: string;
  target: string;
  enabled: boolean;
}

export interface Settings {
  enabled: boolean;
  redirects: Redirect[];
}

export const DEFAULT_SETTINGS: Settings = { enabled: true, redirects: [] };

type StoredRedirect = Pick<Redirect, 'source' | 'target'> & Partial<Pick<Redirect, 'kind' | 'enabled'>>;
type StoredSettings = Omit<Settings, 'redirects'> & { redirects: StoredRedirect[] };

export async function loadSettings(): Promise<Settings> {
  const stored = await chrome.storage.sync.get<StoredSettings>(DEFAULT_SETTINGS);
  // Entries saved by earlier versions have no kind or enabled flag; they were simple and active.
  return {
    ...stored,
    redirects: stored.redirects.map((redirect) => ({
      ...redirect,
      kind: redirect.kind ?? 'simple',
      enabled: redirect.enabled ?? true,
    })),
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

function createSimpleRedirect(sourceInput: string, targetInput: string, existing: Redirect[]): Redirect {
  const source = parseAddress(sourceInput);
  const target = parseAddress(targetInput);
  const simple = existing.filter((redirect) => redirect.kind === 'simple');
  const sources = simple.map((redirect) => parseAddress(redirect.source));
  const targetHosts = simple.map((redirect) => parseAddress(redirect.target).host);

  if (source.host === target.host) {
    throw new RedirectValidationError('Source and target must be different domains.');
  }
  if (sources.some(({ host, path }) => host === source.host && path === source.path)) {
    throw new RedirectValidationError(`${source.host}${source.path} already has a redirect.`);
  }
  if (sources.some(({ host }) => host === target.host) || targetHosts.includes(source.host)) {
    throw new RedirectValidationError('This entry would chain with an existing redirect and could loop.');
  }
  return {
    kind: 'simple',
    source: source.origin + source.path,
    target: target.origin + target.path,
    enabled: true,
  };
}

const groupReference = /\$(\$|\d)/g;

function captureGroupCount(pattern: string): number {
  try {
    // An empty alternative always matches, so the result has one slot per capture group.
    return (new RegExp(`(?:${pattern})|`).exec('')?.length ?? 1) - 1;
  } catch (error) {
    if (!(error instanceof SyntaxError)) throw error;
    throw new RedirectValidationError(`Invalid regular expression: ${error.message.split(': ').pop()}`);
  }
}

function createRegexRedirect(patternInput: string, templateInput: string, existing: Redirect[]): Redirect {
  const pattern = patternInput.trim();
  const template = templateInput.trim();
  const groups = captureGroupCount(pattern);

  if (template.includes('\\')) {
    throw new RedirectValidationError('The target cannot contain backslashes.');
  }
  const highestReference = Math.max(
    0,
    ...[...template.matchAll(groupReference)].map(([, token]) => (token === '$' ? 0 : Number(token))),
  );
  if (highestReference > groups) {
    throw new RedirectValidationError(`The target uses $${highestReference}, but the pattern has ${groups} group(s).`);
  }
  const sample = template.replace(groupReference, (_, token: string) => (token === '$' ? '$' : 'x'));
  if (!/^https?:\/\//.test(sample) || !URL.canParse(sample)) {
    throw new RedirectValidationError('The target must be an http or https URL.');
  }
  if (existing.some((redirect) => redirect.kind === 'regex' && redirect.source === pattern)) {
    throw new RedirectValidationError('This pattern already has a redirect.');
  }
  return { kind: 'regex', source: pattern, target: template, enabled: true };
}

export function createRedirect(kind: RedirectKind, source: string, target: string, existing: Redirect[]): Redirect {
  return kind === 'regex'
    ? createRegexRedirect(source, target, existing)
    : createSimpleRedirect(source, target, existing);
}

export function updateRedirect(
  redirects: Redirect[],
  index: number,
  kind: RedirectKind,
  source: string,
  target: string,
): Redirect[] {
  const current = redirects[index];
  if (current === undefined) throw new RangeError(`No redirect at index ${index}.`);
  const others = redirects.filter((_, i) => i !== index);
  const updated = { ...createRedirect(kind, source, target, others), enabled: current.enabled };
  return redirects.map((redirect, i) => (i === index ? updated : redirect));
}

// JavaScript accepts patterns that Chrome's RE2 engine rejects, so Chrome has the final say before saving.
export async function assertRegexSupported(redirects: Redirect[]): Promise<void> {
  for (const redirect of redirects) {
    if (redirect.kind !== 'regex') continue;
    const { isSupported, reason } = await chrome.declarativeNetRequest.isRegexSupported({
      regex: redirect.source,
      isCaseSensitive: true,
      requireCapturing: captureGroupCount(redirect.source) > 0,
    });
    if (!isSupported) {
      throw new RedirectValidationError(
        reason === 'memoryLimitExceeded'
          ? 'This regular expression is too complex for Chrome.'
          : 'Chrome does not support this regular expression (it uses RE2 syntax).',
      );
    }
  }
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

// Above any simple entry's priority (path length + 1), so regex entries win and the earlier one wins among them.
const REGEX_PRIORITY = 1_000_000;

function ruleMatch(redirect: Redirect, regexRank: number) {
  if (redirect.kind === 'regex') {
    return {
      priority: REGEX_PRIORITY - regexRank,
      regexFilter: redirect.source,
      regexSubstitution: redirect.target.replace(groupReference, (_, token: string) =>
        token === '$' ? '$' : `\\${token}`,
      ),
    };
  }
  const source = parseAddress(redirect.source);
  const target = parseAddress(redirect.target);
  // Scheme-agnostic so http:// visits redirect too; prefixes end at a segment boundary and longer ones win.
  return {
    priority: source.path.length + 1,
    regexFilter: `^https?://${escapeRegex(source.host + source.path)}([/?].*)?$`,
    regexSubstitution: `${target.origin}${target.path}\\1`,
  };
}

export function buildRules(redirects: Redirect[]): chrome.declarativeNetRequest.Rule[] {
  const { RuleActionType, ResourceType } = chrome.declarativeNetRequest;
  let regexRank = 0;
  return redirects
    .filter((redirect) => redirect.enabled)
    .map((redirect, index) => {
      const { priority, regexFilter, regexSubstitution } = ruleMatch(
        redirect,
        redirect.kind === 'regex' ? regexRank++ : 0,
      );
      return {
        id: index + 1,
        priority,
        action: { type: RuleActionType.REDIRECT, redirect: { regexSubstitution } },
        // Chrome matches case-insensitively by default, unlike resolveRedirect's JavaScript regex.
        condition: { regexFilter, isUrlFilterCaseSensitive: true, resourceTypes: [ResourceType.MAIN_FRAME] },
      };
    });
}
