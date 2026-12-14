import { beforeAll, expect, test } from 'bun:test';
import { buildRules, createRedirect, parseOrigin } from './redirects';

beforeAll(() => {
  // Chrome provides these enums at runtime; Bun has no chrome global.
  Object.assign(globalThis, {
    chrome: {
      declarativeNetRequest: {
        RuleActionType: { REDIRECT: 'redirect' },
        ResourceType: { MAIN_FRAME: 'main_frame' },
      },
    },
  });
});

// Applies a declarativeNetRequest rule the way Chrome does, translating RE2's \1 to JS's $1.
function applyRule(rule: chrome.declarativeNetRequest.Rule, url: string): string | null {
  const { regexFilter } = rule.condition;
  const substitution = rule.action.redirect?.regexSubstitution;
  if (regexFilter === undefined || substitution === undefined) throw new Error('Not a regex redirect rule');
  const regex = new RegExp(regexFilter);
  if (!regex.test(url)) return null;
  return url.replace(regex, substitution.replace(/\\(\d)/g, '$$$1'));
}

test('parseOrigin accepts bare domains and full origins', () => {
  expect(parseOrigin('www.youtube.com')).toBe('https://www.youtube.com');
  expect(parseOrigin(' https://yt.example.org/ ')).toBe('https://yt.example.org');
  expect(parseOrigin('http://localhost:8080')).toBe('http://localhost:8080');
});

test('parseOrigin rejects paths, non-http schemes and invalid input', () => {
  expect(() => parseOrigin('https://www.youtube.com/watch')).toThrow(/domain only/);
  expect(() => parseOrigin('ftp://example.com')).toThrow(/http and https/);
  expect(() => parseOrigin('not a url')).toThrow(TypeError);
});

test('rule redirects path and query to the target and ignores other hosts', () => {
  const [rule] = buildRules([createRedirect('https://www.youtube.com', 'https://yt.example.org', [])]);
  if (rule === undefined) throw new Error('Expected one rule');
  expect(rule.action.type).toBe(chrome.declarativeNetRequest.RuleActionType.REDIRECT);
  expect(rule.condition.resourceTypes).toEqual([chrome.declarativeNetRequest.ResourceType.MAIN_FRAME]);
  expect(applyRule(rule, 'https://www.youtube.com/watch?v=abc&t=10')).toBe('https://yt.example.org/watch?v=abc&t=10');
  expect(applyRule(rule, 'http://www.youtube.com/')).toBe('https://yt.example.org/');
  expect(applyRule(rule, 'https://www.youtube.com.evil.com/')).toBeNull();
  expect(applyRule(rule, 'https://wwwxyoutube.com/')).toBeNull();
  expect(applyRule(rule, 'https://m.youtube.com/')).toBeNull();
});

test('rules get unique ids', () => {
  const rules = buildRules([
    { source: 'https://a.com', target: 'https://b.com' },
    { source: 'https://c.com', target: 'https://d.com' },
  ]);
  expect(rules.map((rule) => rule.id)).toEqual([1, 2]);
});

test('createRedirect rejects self, duplicate and chained redirects', () => {
  const existing = [{ source: 'https://a.com', target: 'https://b.com' }];
  expect(() => createRedirect('a.com', 'http://a.com', [])).toThrow(/different domains/);
  expect(() => createRedirect('a.com', 'c.com', existing)).toThrow(/already has a redirect/);
  expect(() => createRedirect('b.com', 'c.com', existing)).toThrow(/loop/);
  expect(() => createRedirect('c.com', 'a.com', existing)).toThrow(/loop/);
  expect(createRedirect('c.com', 'd.com', existing)).toEqual({ source: 'https://c.com', target: 'https://d.com' });
});
