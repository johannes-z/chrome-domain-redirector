import { defineConfig } from 'bumpp';

export default defineConfig({
  files: ['package.json', 'public/manifest.json'],
  // The release workflow runs on v* tags and checks them against the manifest version.
  tag: 'v{version}',
});
