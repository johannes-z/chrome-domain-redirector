# Domain Redirector

> [!NOTE]
> This project was developed with AI coding assistants under human direction. Every change was reviewed and tested by the maintainer before release. It still comes without warranty.

A Chrome extension that redirects pages from a source domain, or just some of its paths, to a target domain, keeping the rest of the path and the query string.

```
https://www.youtube.com/watch?v=abc  →  https://yt.example.org/watch?v=abc
```

## Features

- Any number of source → target entries, for whole domains or specific paths, each editable in place
- Regex entries with capture groups (`$1`…`$9`) for anything the simple entries cannot express
- A switch per entry, plus one switch to pause and resume all redirects; the toolbar icon shows **OFF** while paused
- Settings sync across Chrome profiles signed in to the same account
- Guards against self-redirects, duplicate sources and redirect loops

## Installation

### From a release

1. Download `domain-redirector-<version>.zip` from the [latest release](../../releases/latest) and unzip it.
2. Open `chrome://extensions` and turn on **Developer mode**.
3. Click **Load unpacked** and select the unzipped folder.

To update, unzip the new release over the same folder and click **Reload** on the extension. Your entries are kept.

### From source

Requires [Bun](https://bun.sh). Run `bun install`, then `bun run build`, and load the `dist` folder as above.

## Usage

Click the extension icon, enter a source and a target and click **Add redirect**. Entries accept a bare domain (`www.youtube.com`, assumed `https://`) or an origin (`http://localhost:8080`), optionally followed by a path.

A source without a path redirects the whole domain. A source with a path redirects only that path and everything below it; the rest of the URL is appended to the target:

| Source                     | Target                    | Result                                                                   |
| -------------------------- | ------------------------- | ------------------------------------------------------------------------ |
| `www.youtube.com`          | `yt.example.org`          | `www.youtube.com/watch?v=abc` → `yt.example.org/watch?v=abc`             |
| `www.youtube.com/watch`    | `yt.example.org/watch`    | `www.youtube.com/watch?v=abc` → `yt.example.org/watch?v=abc`             |
| `www.youtube.com/playlist` | `yt.example.org/playlist` | `www.youtube.com/playlist?list=xyz` → `yt.example.org/playlist?list=xyz` |

With only the last two entries, `www.youtube.com/other` stays on YouTube. Paths match whole segments, so `/watch` does not cover `/watchlater`. When several entries match, the one with the longest path wins.

### Regex entries

Switch the form to **Regex** for cases such as YouTube channel pages (`/@name`), which a path entry cannot cover. The pattern is matched against the full URL, case-sensitively. In the target, `$1` to `$9` insert capture groups, `$0` inserts the whole match and `$$` a literal `$`:

| Pattern                                 | Target                        | Result                                            |
| --------------------------------------- | ----------------------------- | ------------------------------------------------- |
| `^https?://www\.youtube\.com/@(.*)$`    | `https://yt.example.org/@$1`  | `www.youtube.com/@name` → `yt.example.org/@name`  |
| `^https://a\.example\.com/(\w+)/(\w+)$` | `https://b.example.com/$2/$1` | `a.example.com/one/two` → `b.example.com/two/one` |

Chrome uses [RE2 syntax](https://github.com/google/re2/wiki/Syntax), so lookarounds and backreferences are not available; the popup rejects patterns Chrome cannot use. Regex entries take precedence over simple entries, and among regex entries the one higher in the list wins. Loops cannot be detected in advance for regex entries: Chrome stops a redirect loop with an error page, and in-page navigation is not redirected when the target would be redirected again.

Notes:

- A simple source matches its exact host, over both http and https; a query string is not allowed in simple entries. Paths match case-sensitively. Subdomains are separate entries: `www.youtube.com` does not cover `m.youtube.com`.
- Only top-level pages are redirected, including in-page navigation on single-page sites such as clicking a video on YouTube; embedded frames and resources on other sites are left alone.
- The extension asks for access to all sites because Chrome requires host access for every domain it redirects.

## Development

The popup is built with [Preact](https://preactjs.com) and TypeScript, bundled by [Vite](https://vite.dev) into `dist/`. Development uses the Bun canary (1.5.x): `bun upgrade --canary`.

| Command             | Purpose                                                          |
| ------------------- | ---------------------------------------------------------------- |
| `bun run build`     | Build the extension into `dist/`                                 |
| `bun run watch`     | Rebuild on change; reload the extension in `chrome://extensions` |
| `bun run typecheck` | Type-check with TypeScript                                       |
| `bun test`          | Run the unit tests                                               |
| `bun fmt`           | Format the code (`--check` to only report)                       |
| `bun lint`          | Lint the code (`--fix` to apply fixes)                           |
| `bun run release`   | Bump the version, commit, tag and push (starts the release)      |

### Releasing

`bun run release` uses [bumpp](https://github.com/antfu-collective/bumpp): it asks for the new version, writes it to `package.json`, commits `chore: release v<version>`, tags `v<version>` and pushes both.

The pushed tag runs the [release workflow](.github/workflows/release.yml): it checks formatting and lint, type-checks, tests and builds the extension, then publishes a GitHub release with the zipped `dist` folder. The workflow fails if the tag does not match `version` in `package.json`.

`package.json` is the only place that holds the version: the build writes it into the extension manifest (`src/manifest.json`, which has no version of its own).
