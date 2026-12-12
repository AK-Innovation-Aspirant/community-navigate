import { existsSync, readdirSync, readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { defineConfig, loadEnv } from 'vite';

export default defineConfig(({ command, mode, isPreview }) => {
  const root = import.meta.dirname;
  const directory = resolve(root, 'public/communities');
  const slugs = readdirSync(directory, { withFileTypes: true })
    .filter(entry => entry.isDirectory() && existsSync(resolve(directory, entry.name, 'community.json')))
    .map(entry => entry.name)
    .sort();
  for (const slug of slugs) {
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) || ['assets', 'communities'].includes(slug)) {
      throw Error(`Invalid or reserved community slug: ${slug}`);
    }
    const manifest = JSON.parse(readFileSync(resolve(directory, slug, 'community.json'), 'utf8'));
    if (manifest.id !== slug) throw Error(`Community manifest id must match its directory: ${slug}`);
  }
  const defaultSlug = loadEnv(mode, root).VITE_DEFAULT_COMMUNITY || slugs[0];
  if (!defaultSlug || !slugs.includes(defaultSlug)) throw Error('The default community package is missing.');

  let output: string;
  return {
    base: command === 'build' || isPreview ? '/community-navigate/' : '/',
    appType: isPreview ? 'mpa' : 'spa',
    define: { __DEFAULT_COMMUNITY__: JSON.stringify(defaultSlug) },
    plugins: [{
      name: 'community-entries',
      apply: 'build',
      configResolved(config) {
        output = resolve(config.root, config.build.outDir);
      },
      closeBundle() {
        const html = readFileSync(resolve(output, 'index.html'), 'utf8');
        for (const slug of slugs) {
          mkdirSync(resolve(output, slug), { recursive: true });
          writeFileSync(resolve(output, slug, 'index.html'), html);
        }
        writeFileSync(resolve(output, '.nojekyll'), '');
      },
    }],
  };
});
