import { beforeAll, beforeEach, expect, test } from 'bun:test';
import {
  assertRegexSupported,
  buildRules,
  createRedirect,
  loadSettings,
  type Redirect,
  RedirectValidationError,
  resolveRedirect,
  updateRedirect,
} from './redirects';

let storedSettings: Record<string, unknown> = {};
let regexSupport: chrome.declarativeNetRequest.IsRegexSupportedResult = { isSupported: true };

beforeAll(() => {
  // Bun has no chrome global: provide the runtime enums, storage.sync.get's merge-with-defaults and the RE2 check.
  Object.assign(globalThis, {
    chrome: {
      declarativeNetRequest: {
        RuleActionType: { REDIRECT: 'redirect' },
        ResourceType: { MAIN_FRAME: 'main_frame' },
        isRegexSupported: () => Promise.resolve(regexSupport),
      },
      storage: { sync: { get: (defaults: object) => Promise.resolve({ ...defaults, ...storedSettings }) } },
    },
  });
});

beforeEach(() => {
  regexSupport = { isSupported: true };
});

const entry = (source: string, target: string, enabled = true): Redirect => ({
  kind: 'simple',
  source,
  target,
  enabled,
});
const regex = (source: string, target: string, enabled = true): Redirect => ({
  kind: 'regex',
  source,
  target,
  enabled,
});
const simple = (source: string, target: string, existing: Redirect[] = []) =>
  createRedirect('simple', source, target, existing);

const redirectUrl = (redirects: Redirect[], url: string) => resolveRedirect(buildRules(redirects), url);
// Resolves to the validation message, so a resolved or differently failing promise cannot satisfy the assertion.
const validationMessageOf = (promise: Promise<unknown>) =>
  promise.then(
    () => 'resolved',
    (error: unknown) => (error instanceof RedirectValidationError ? error.message : 'other error'),
  );

test('simple entries normalize domains with optional path', () => {
  expect(simple('www.youtube.com', ' https://yt.example.org/ ')).toEqual(
    entry('https://www.youtube.com', 'https://yt.example.org'),
  );
  expect(simple('http://localhost:8080/watch/', 'yt.example.org/watch')).toEqual(
    entry('http://localhost:8080/watch', 'https://yt.example.org/watch'),
  );
});

test('simple entries reject queries, non-http schemes and invalid input', () => {
  expect(() => simple('https://www.youtube.com/watch?v=abc', 'yt.example.org')).toThrow(/without query/);
  expect(() => simple('ftp://example.com', 'yt.example.org')).toThrow(/http and https/);
  expect(() => simple('not a url', 'yt.example.org')).toThrow(RedirectValidationError);
});

test('domain entry redirects every path and keeps path and query', () => {
  const redirects = [simple('https://www.youtube.com', 'https://yt.example.org')];
  expect(redirectUrl(redirects, 'https://www.youtube.com/watch?v=abc&t=10')).toBe(
    'https://yt.example.org/watch?v=abc&t=10',
  );
  expect(redirectUrl(redirects, 'http://www.youtube.com/')).toBe('https://yt.example.org/');
  expect(redirectUrl(redirects, 'https://www.youtube.com.evil.com/')).toBeNull();
  expect(redirectUrl(redirects, 'https://wwwxyoutube.com/')).toBeNull();
  expect(redirectUrl(redirects, 'https://m.youtube.com/')).toBeNull();
});

test('path entries redirect only matching paths', () => {
  const watch = simple('www.youtube.com/watch', 'yt.example.org/watch');
  const redirects = [watch, simple('www.youtube.com/playlist', 'yt.example.org/playlist', [watch])];
  expect(redirectUrl(redirects, 'https://www.youtube.com/watch?v=abc')).toBe('https://yt.example.org/watch?v=abc');
  expect(redirectUrl(redirects, 'https://www.youtube.com/playlist?list=xyz')).toBe(
    'https://yt.example.org/playlist?list=xyz',
  );
  expect(redirectUrl(redirects, 'https://www.youtube.com/watch')).toBe('https://yt.example.org/watch');
  expect(redirectUrl(redirects, 'https://www.youtube.com/watch/sub')).toBe('https://yt.example.org/watch/sub');
  expect(redirectUrl(redirects, 'https://www.youtube.com/other')).toBeNull();
  expect(redirectUrl(redirects, 'https://www.youtube.com/watchlater')).toBeNull();
  expect(redirectUrl(redirects, 'https://www.youtube.com/')).toBeNull();
});

test('the longest matching path prefix wins', () => {
  const domain = simple('www.youtube.com', 'a.example.org');
  const redirects = [domain, simple('www.youtube.com/watch', 'b.example.org/watch', [domain])];
  expect(redirectUrl(redirects, 'https://www.youtube.com/watch?v=abc')).toBe('https://b.example.org/watch?v=abc');
  expect(redirectUrl(redirects, 'https://www.youtube.com/other')).toBe('https://a.example.org/other');
});

test('rules get unique ids and match case-sensitively like resolveRedirect', () => {
  const rules = buildRules([
    entry('https://a.com', 'https://b.com'),
    regex('^https://c\\.com/(.*)$', 'https://d.com/$1'),
  ]);
  expect(rules.map((rule) => rule.id)).toEqual([1, 2]);
  expect(rules.every((rule) => rule.condition.isUrlFilterCaseSensitive === true)).toBe(true);
});

test('simple entries reject self, duplicate and chained redirects', () => {
  const existing = [entry('https://a.com', 'https://b.com')];
  expect(() => simple('a.com', 'http://a.com')).toThrow(/different domains/);
  expect(() => simple('a.com/x', 'a.com/y')).toThrow(/different domains/);
  expect(() => simple('a.com', 'c.com', existing)).toThrow(/already has a redirect/);
  expect(() => simple('a.com/', 'c.com', existing)).toThrow(/already has a redirect/);
  expect(() => simple('b.com', 'c.com', existing)).toThrow(/loop/);
  expect(() => simple('c.com', 'a.com', existing)).toThrow(/loop/);
  expect(simple('a.com/x', 'b.com/x', existing)).toEqual(entry('https://a.com/x', 'https://b.com/x'));
  expect(simple('c.com', 'd.com', existing)).toEqual(entry('https://c.com', 'https://d.com'));
});

test('disabled entries produce no rule', () => {
  const redirects = [entry('https://a.com', 'https://b.com', false), entry('https://c.com', 'https://d.com')];
  expect(redirectUrl(redirects, 'https://a.com/page')).toBeNull();
  expect(redirectUrl(redirects, 'https://c.com/page')).toBe('https://d.com/page');
  expect(buildRules(redirects).map((rule) => rule.id)).toEqual([1]);
});

test('disabled entries still count for duplicate and loop checks', () => {
  const existing = [entry('https://a.com', 'https://b.com', false)];
  expect(() => simple('a.com', 'c.com', existing)).toThrow(/already has a redirect/);
  expect(() => simple('b.com', 'c.com', existing)).toThrow(/loop/);
});

test('loadSettings treats entries from earlier versions as enabled simple entries', async () => {
  storedSettings = {
    enabled: false,
    redirects: [
      { source: 'https://a.com', target: 'https://b.com' },
      { source: 'https://c.com', target: 'https://d.com', enabled: false },
      regex('^https://e\\.com/(.*)$', 'https://f.com/$1'),
    ],
  };
  expect(await loadSettings()).toEqual({
    enabled: false,
    redirects: [
      entry('https://a.com', 'https://b.com'),
      entry('https://c.com', 'https://d.com', false),
      regex('^https://e\\.com/(.*)$', 'https://f.com/$1'),
    ],
  });
});

test('resolveRedirect handles the reported YouTube URL and keeps special characters in the target', () => {
  const redirects = [entry('https://www.youtube.com/watch', 'https://yt.example.org/watch')];
  expect(redirectUrl(redirects, 'https://www.youtube.com/watch?v=jPURKWD-eOY&t=1s')).toBe(
    'https://yt.example.org/watch?v=jPURKWD-eOY&t=1s',
  );
  expect(redirectUrl([entry('https://a.com', 'https://b.com/$&')], 'https://a.com/x')).toBe('https://b.com/$&/x');
});

test('resolveRedirect returns null without rules, so a paused extension redirects nothing', () => {
  expect(resolveRedirect([], 'https://www.youtube.com/watch?v=abc')).toBeNull();
});

test('updateRedirect replaces one entry, keeps its switch state and may keep its own source', () => {
  const redirects = [entry('https://a.com', 'https://b.com', false), entry('https://c.com', 'https://d.com')];
  expect(updateRedirect(redirects, 0, 'simple', 'a.com/x', 'b.com/x')).toEqual([
    entry('https://a.com/x', 'https://b.com/x', false),
    entry('https://c.com', 'https://d.com'),
  ]);
  expect(updateRedirect(redirects, 1, 'simple', 'c.com', 'e.com')).toEqual([
    entry('https://a.com', 'https://b.com', false),
    entry('https://c.com', 'https://e.com'),
  ]);
  expect(updateRedirect(redirects, 1, 'regex', '^https://c\\.com/(.*)$', 'https://e.com/$1')).toEqual([
    entry('https://a.com', 'https://b.com', false),
    regex('^https://c\\.com/(.*)$', 'https://e.com/$1'),
  ]);
});

test('updateRedirect still rejects conflicts with other entries', () => {
  const redirects = [entry('https://a.com', 'https://b.com'), entry('https://c.com', 'https://d.com')];
  expect(() => updateRedirect(redirects, 1, 'simple', 'a.com', 'e.com')).toThrow(/already has a redirect/);
  expect(() => updateRedirect(redirects, 1, 'simple', 'c.com', 'a.com')).toThrow(/loop/);
  expect(() => updateRedirect(redirects, 5, 'simple', 'x.com', 'y.com')).toThrow(RangeError);
});

test('regex entry redirects YouTube channel pages with a capture group', () => {
  const channels = createRedirect('regex', ' ^https?://www\\.youtube\\.com/@(.*)$ ', 'https://yt.example.org/@$1', []);
  expect(channels).toEqual(regex('^https?://www\\.youtube\\.com/@(.*)$', 'https://yt.example.org/@$1'));
  expect(redirectUrl([channels], 'https://www.youtube.com/@LordPappnaseLetsPlay')).toBe(
    'https://yt.example.org/@LordPappnaseLetsPlay',
  );
  expect(redirectUrl([channels], 'https://www.youtube.com/watch?v=abc')).toBeNull();
});

test('regex targets support several groups, $0 and a literal $$', () => {
  const swap = createRedirect('regex', '^https://a\\.com/(\\w+)/(\\w+)$', 'https://b.com/$2/$1?from=$0&cost=$$5', []);
  expect(redirectUrl([swap], 'https://a.com/one/two')).toBe('https://b.com/two/one?from=https://a.com/one/two&cost=$5');
  expect(buildRules([swap])[0]?.action.redirect?.regexSubstitution).toBe('https://b.com/\\2/\\1?from=\\0&cost=$5');
});

test('regex entries reject invalid patterns, missing groups and non-http targets', () => {
  expect(() => createRedirect('regex', '^https://a\\.com/(', 'https://b.com', [])).toThrow(
    /Invalid regular expression/,
  );
  expect(() => createRedirect('regex', '^https://a\\.com/(.*)$', 'https://b.com/$2', [])).toThrow(
    /uses \$2, but the pattern has 1 group/,
  );
  expect(() => createRedirect('regex', '^https://a\\.com/.*$', 'ftp://b.com', [])).toThrow(/http or https/);
  expect(() => createRedirect('regex', '^https://a\\.com/.*$', 'https://b.com/\\1', [])).toThrow(/backslashes/);
  const existing = [regex('^https://a\\.com/.*$', 'https://b.com')];
  expect(() => createRedirect('regex', '^https://a\\.com/.*$', 'https://c.com', existing)).toThrow(/already has/);
});

test('regex entries take precedence over simple entries, and the earlier regex entry wins', () => {
  const redirects = [
    entry('https://www.youtube.com', 'https://simple.example.org'),
    regex('^https://www\\.youtube\\.com/@(.*)$', 'https://first.example.org/@$1'),
    regex('^https://www\\.youtube\\.com/(.*)$', 'https://second.example.org/$1'),
  ];
  expect(redirectUrl(redirects, 'https://www.youtube.com/@name')).toBe('https://first.example.org/@name');
  expect(redirectUrl(redirects, 'https://www.youtube.com/watch')).toBe('https://second.example.org/watch');
  expect(redirectUrl(redirects.slice(0, 1), 'https://www.youtube.com/watch')).toBe('https://simple.example.org/watch');
});

test('simple entry checks ignore regex entries', () => {
  const existing = [regex('^https://a\\.com/(.*)$', 'https://b.com/$1')];
  expect(simple('a.com', 'c.com', existing)).toEqual(entry('https://a.com', 'https://c.com'));
});

test('assertRegexSupported rejects patterns Chrome cannot compile', async () => {
  const redirects = [entry('https://a.com', 'https://b.com'), regex('^https://(?=x)', 'https://c.com')];
  await assertRegexSupported(redirects);
  regexSupport = { isSupported: false, reason: 'syntaxError' };
  expect(await validationMessageOf(assertRegexSupported(redirects))).toMatch(/RE2/);
  regexSupport = { isSupported: false, reason: 'memoryLimitExceeded' };
  expect(await validationMessageOf(assertRegexSupported(redirects))).toMatch(/too complex/);
  await assertRegexSupported(redirects.slice(0, 1));
});
