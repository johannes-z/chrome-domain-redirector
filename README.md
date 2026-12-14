# Domain Redirector

> [!NOTE]
> This project was developed with AI coding assistants under human direction. Every change was reviewed and tested by the maintainer before release. It still comes without warranty.

A Chrome extension that redirects pages from a source domain, or just some of its paths, to a target domain, keeping the rest of the path and the query string.

```
https://www.youtube.com/watch?v=abc  →  https://yt.example.org/watch?v=abc
```

## Features

- Any number of source → target entries, for whole domains or specific paths, each editable in place
- A switch per entry, plus one switch to pause and resume all redirects; the toolbar icon shows **OFF** while paused
- Settings sync across Chrome profiles signed in to the same account
- Guards against self-redirects, duplicate sources and redirect loops

## Installation

Requires [Bun](https://bun.sh).

1. Install dependencies and build: `bun install`, then `bun run build`.
2. Open `chrome://extensions` and turn on **Developer mode**.
3. Click **Load unpacked** and select the `dist` folder.

## Usage

Click the extension icon, enter a source and a target and click **Add redirect**. Entries accept a bare domain (`www.youtube.com`, assumed `https://`) or an origin (`http://localhost:8080`), optionally followed by a path.

A source without a path redirects the whole domain. A source with a path redirects only that path and everything below it; the rest of the URL is appended to the target:

| Source                     | Target                      | Result                                                              |
| -------------------------- | --------------------------- | ------------------------------------------------------------------- |
| `www.youtube.com`          | `yt.example.org`            | `www.youtube.com/watch?v=abc` → `yt.example.org/watch?v=abc`            |
| `www.youtube.com/watch`    | `yt.example.org/watch`      | `www.youtube.com/watch?v=abc` → `yt.example.org/watch?v=abc`            |
| `www.youtube.com/playlist` | `yt.example.org/playlist`   | `www.youtube.com/playlist?list=xyz` → `yt.example.org/playlist?list=xyz` |

With only the last two entries, `www.youtube.com/other` stays on YouTube. Paths match whole segments, so `/watch` does not cover `/watchlater`. When several entries match, the one with the longest path wins.

Notes:

- The source matches its exact host, over both http and https; a query string is not allowed in entries. Subdomains are separate entries: `www.youtube.com` does not cover `m.youtube.com`.
- Only top-level pages are redirected, including in-page navigation on single-page sites such as clicking a video on YouTube; embedded frames and resources on other sites are left alone.
- The extension asks for access to all sites because Chrome requires host access for every domain it redirects.

## Development

The popup is built with [Preact](https://preactjs.com) and TypeScript, bundled by [Vite](https://vite.dev) into `dist/`.

| Command             | Purpose                                                           |
| ------------------- | ----------------------------------------------------------------- |
| `bun run build`     | Build the extension into `dist/`                                  |
| `bun run watch`     | Rebuild on change; reload the extension in `chrome://extensions` |
| `bun run typecheck` | Type-check with TypeScript                                        |
| `bun test`          | Run the unit tests                                                |
