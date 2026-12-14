# Domain Redirector

> [!NOTE]
> This project was developed with AI coding assistants under human direction. Every change was reviewed and tested by the maintainer before release. It still comes without warranty.

A Chrome extension that redirects pages from a source domain to a target domain, keeping the path and query string.

```
https://www.youtube.com/watch?v=abc  →  https://yt.example.org/watch?v=abc
```

## Features

- Any number of source → target entries
- One switch to pause and resume all redirects; the toolbar icon shows **OFF** while paused
- Settings sync across Chrome profiles signed in to the same account
- Guards against self-redirects, duplicate sources and redirect loops

## Installation

Requires [Bun](https://bun.sh).

1. Install dependencies and build: `bun install`, then `bun run build`.
2. Open `chrome://extensions` and turn on **Developer mode**.
3. Click **Load unpacked** and select the `dist` folder.

## Usage

Click the extension icon, enter a source and a target and click **Add redirect**. Entries accept a bare domain (`www.youtube.com`, assumed `https://`) or an origin (`http://localhost:8080`), but no path.

Notes:

- The source matches its exact host, over both http and https. Subdomains are separate entries: `www.youtube.com` does not cover `m.youtube.com`.
- Only top-level page loads are redirected; embedded frames and resources on other sites are left alone.
- The extension asks for access to all sites because Chrome requires host access for every domain it redirects.

## Development

The popup is built with [Preact](https://preactjs.com) and TypeScript, bundled by [Vite](https://vite.dev) into `dist/`.

| Command             | Purpose                                                           |
| ------------------- | ----------------------------------------------------------------- |
| `bun run build`     | Build the extension into `dist/`                                  |
| `bun run watch`     | Rebuild on change; reload the extension in `chrome://extensions` |
| `bun run typecheck` | Type-check with TypeScript                                        |
| `bun test`          | Run the unit tests                                                |
