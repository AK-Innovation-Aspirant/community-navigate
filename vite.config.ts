import { existsSync, readdirSync, readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { defineConfig } from 'vite';

export default defineConfig(({ command, isPreview }) => {
  const root = import.meta.dirname;
  const directory = resolve(root, 'public/communities');
  const communities = readdirSync(directory, { withFileTypes: true })
    .filter(entry => entry.isDirectory() && existsSync(resolve(directory, entry.name, 'community.json')))
    .map(entry => entry.name)
    .sort()
    .map(slug => {
      if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) || ['assets', 'communities'].includes(slug)) {
        throw Error(`Invalid or reserved community slug: ${slug}`);
      }
      const manifest = JSON.parse(readFileSync(resolve(directory, slug, 'community.json'), 'utf8'));
      if (manifest.id !== slug) throw Error(`Community manifest id must match its directory: ${slug}`);
      if (typeof manifest.name !== 'string' || !manifest.name.trim()) {
        throw Error(`Community manifest must have a name: ${slug}`);
      }
      return { id: slug, name: manifest.name, locality: manifest.locality };
    });

  let output: string;
  return {
    base: command === 'build' || isPreview ? '/community-navigate/' : '/',
    appType: isPreview ? 'mpa' : 'spa',
    define: { __COMMUNITIES__: JSON.stringify(communities) },
    plugins: [{
      name: 'community-entries',
      apply: 'build',
      configResolved(config) {
        output = resolve(config.root, config.build.outDir);
      },
      closeBundle() {
        const html = readFileSync(resolve(output, 'index.html'), 'utf8');
        for (const { id: slug } of communities) {
          mkdirSync(resolve(output, slug), { recursive: true });
          writeFileSync(resolve(output, slug, 'index.html'), html);
        }
        writeFileSync(resolve(output, '.nojekyll'), '');
      },
    }],
  };
});
