import { beforeAll, expect, test } from 'bun:test';
import {
  buildRules,
  createRedirect,
  loadSettings,
  type Redirect,
  RedirectValidationError,
  resolveRedirect,
  updateRedirect,
} from './redirects';

let storedSettings: Record<string, unknown> = {};

beforeAll(() => {
  // Bun has no chrome global: provide the runtime enums and storage.sync.get's merge-with-defaults behavior.
  Object.assign(globalThis, {
    chrome: {
      declarativeNetRequest: {
        RuleActionType: { REDIRECT: 'redirect' },
        ResourceType: { MAIN_FRAME: 'main_frame' },
      },
      storage: { sync: { get: (defaults: object) => Promise.resolve({ ...defaults, ...storedSettings }) } },
    },
  });
});

const entry = (source: string, target: string, enabled = true): Redirect => ({ source, target, enabled });

const redirectUrl = (redirects: Redirect[], url: string) => resolveRedirect(buildRules(redirects), url);

test('createRedirect normalizes domains with optional path', () => {
  expect(createRedirect('www.youtube.com', ' https://yt.example.org/ ', [])).toEqual({
    source: 'https://www.youtube.com',
    target: 'https://yt.example.org',
    enabled: true,
  });
  expect(createRedirect('http://localhost:8080/watch/', 'yt.example.org/watch', [])).toEqual({
    source: 'http://localhost:8080/watch',
    target: 'https://yt.example.org/watch',
    enabled: true,
  });
});

test('createRedirect rejects queries, non-http schemes and invalid input', () => {
  expect(() => createRedirect('https://www.youtube.com/watch?v=abc', 'yt.example.org', [])).toThrow(/without query/);
  expect(() => createRedirect('ftp://example.com', 'yt.example.org', [])).toThrow(/http and https/);
  expect(() => createRedirect('not a url', 'yt.example.org', [])).toThrow(RedirectValidationError);
});

test('domain entry redirects every path and keeps path and query', () => {
  const redirects = [createRedirect('https://www.youtube.com', 'https://yt.example.org', [])];
  expect(redirectUrl(redirects, 'https://www.youtube.com/watch?v=abc&t=10')).toBe(
    'https://yt.example.org/watch?v=abc&t=10',
  );
  expect(redirectUrl(redirects, 'http://www.youtube.com/')).toBe('https://yt.example.org/');
  expect(redirectUrl(redirects, 'https://www.youtube.com.evil.com/')).toBeNull();
  expect(redirectUrl(redirects, 'https://wwwxyoutube.com/')).toBeNull();
  expect(redirectUrl(redirects, 'https://m.youtube.com/')).toBeNull();
});

test('path entries redirect only matching paths', () => {
  const watch = createRedirect('www.youtube.com/watch', 'yt.example.org/watch', []);
  const redirects = [watch, createRedirect('www.youtube.com/playlist', 'yt.example.org/playlist', [watch])];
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
  const domain = createRedirect('www.youtube.com', 'a.example.org', []);
  const redirects = [domain, createRedirect('www.youtube.com/watch', 'b.example.org/watch', [domain])];
  expect(redirectUrl(redirects, 'https://www.youtube.com/watch?v=abc')).toBe('https://b.example.org/watch?v=abc');
  expect(redirectUrl(redirects, 'https://www.youtube.com/other')).toBe('https://a.example.org/other');
});

test('rules get unique ids', () => {
  const rules = buildRules([entry('https://a.com', 'https://b.com'), entry('https://c.com', 'https://d.com')]);
  expect(rules.map((rule) => rule.id)).toEqual([1, 2]);
});

test('createRedirect rejects self, duplicate and chained redirects', () => {
  const existing = [entry('https://a.com', 'https://b.com')];
  expect(() => createRedirect('a.com', 'http://a.com', [])).toThrow(/different domains/);
  expect(() => createRedirect('a.com/x', 'a.com/y', [])).toThrow(/different domains/);
  expect(() => createRedirect('a.com', 'c.com', existing)).toThrow(/already has a redirect/);
  expect(() => createRedirect('a.com/', 'c.com', existing)).toThrow(/already has a redirect/);
  expect(() => createRedirect('b.com', 'c.com', existing)).toThrow(/loop/);
  expect(() => createRedirect('c.com', 'a.com', existing)).toThrow(/loop/);
  expect(createRedirect('a.com/x', 'b.com/x', existing)).toEqual(entry('https://a.com/x', 'https://b.com/x'));
  expect(createRedirect('c.com', 'd.com', existing)).toEqual(entry('https://c.com', 'https://d.com'));
});

test('disabled entries produce no rule', () => {
  const redirects = [entry('https://a.com', 'https://b.com', false), entry('https://c.com', 'https://d.com')];
  expect(redirectUrl(redirects, 'https://a.com/page')).toBeNull();
  expect(redirectUrl(redirects, 'https://c.com/page')).toBe('https://d.com/page');
  expect(buildRules(redirects).map((rule) => rule.id)).toEqual([1]);
});

test('disabled entries still count for duplicate and loop checks', () => {
  const existing = [entry('https://a.com', 'https://b.com', false)];
  expect(() => createRedirect('a.com', 'c.com', existing)).toThrow(/already has a redirect/);
  expect(() => createRedirect('b.com', 'c.com', existing)).toThrow(/loop/);
});

test('loadSettings treats entries saved without an enabled flag as enabled', async () => {
  storedSettings = {
    enabled: false,
    redirects: [{ source: 'https://a.com', target: 'https://b.com' }, entry('https://c.com', 'https://d.com', false)],
  };
  expect(await loadSettings()).toEqual({
    enabled: false,
    redirects: [entry('https://a.com', 'https://b.com'), entry('https://c.com', 'https://d.com', false)],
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
  expect(updateRedirect(redirects, 0, 'a.com/x', 'b.com/x')).toEqual([
    entry('https://a.com/x', 'https://b.com/x', false),
    entry('https://c.com', 'https://d.com'),
  ]);
  expect(updateRedirect(redirects, 1, 'c.com', 'e.com')).toEqual([
    entry('https://a.com', 'https://b.com', false),
    entry('https://c.com', 'https://e.com'),
  ]);
});

test('updateRedirect still rejects conflicts with other entries', () => {
  const redirects = [entry('https://a.com', 'https://b.com'), entry('https://c.com', 'https://d.com')];
  expect(() => updateRedirect(redirects, 1, 'a.com', 'e.com')).toThrow(/already has a redirect/);
  expect(() => updateRedirect(redirects, 1, 'c.com', 'a.com')).toThrow(/loop/);
  expect(() => updateRedirect(redirects, 5, 'x.com', 'y.com')).toThrow(RangeError);
});
