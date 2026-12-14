import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import preact from '@preact/preset-vite';
import { defineConfig, type Plugin } from 'vite';

const manifestPath = fileURLToPath(new URL('src/manifest.json', import.meta.url));
const packagePath = fileURLToPath(new URL('package.json', import.meta.url));

async function readJsonObject(path: string): Promise<Record<string, unknown>> {
  const parsed: unknown = JSON.parse(await readFile(path, 'utf8'));
  if (!isObject(parsed)) throw new Error(`${path} does not contain a JSON object.`);
  return parsed;
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

// package.json is the only place that holds the version; the built manifest takes it from there.
function extensionManifest(): Plugin {
  return {
    name: 'extension-manifest',
    buildStart() {
      this.addWatchFile(manifestPath);
      this.addWatchFile(packagePath);
    },
    async generateBundle() {
      const [manifest, { version }] = await Promise.all([readJsonObject(manifestPath), readJsonObject(packagePath)]);
      if (typeof version !== 'string') throw new Error('package.json has no version.');
      this.emitFile({
        type: 'asset',
        fileName: 'manifest.json',
        source: JSON.stringify({ ...manifest, version }, null, 2),
      });
    },
  };
}

export default defineConfig({
  root: 'src',
  publicDir: false,
  plugins: [preact(), extensionManifest()],
  build: {
    outDir: '../dist',
    emptyOutDir: true,
    target: 'chrome120',
    rolldownOptions: {
      input: { popup: 'src/popup.html', background: 'src/background.ts' },
      output: {
        // manifest.json references the service worker by a fixed file name.
        entryFileNames: (chunk) => (chunk.name === 'background' ? 'background.js' : 'assets/[name]-[hash].js'),
      },
    },
  },
});
