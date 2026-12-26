// Cross-platform build (Windows, macOS, Linux): bundles src/ with esbuild and writes index.html.
// Usage:  npm run build      (or: node build.mjs)
import { build } from 'esbuild';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(fileURLToPath(import.meta.url));
mkdirSync(join(root, 'dist'), { recursive: true });
const t0 = Date.now();
await build({
  entryPoints: [join(root, 'src/main.js')],
  bundle: true,
  format: 'iife',
  minify: true,
  legalComments: 'none',
  outfile: join(root, 'dist/bundle.js'),
  logLevel: 'warning',
});
const template = readFileSync(join(root, 'template.html'), 'utf8');
const bundle = readFileSync(join(root, 'dist/bundle.js'), 'utf8').replace(/<\/script/g, '<\\/script');
const face = (fam, w, f) => `  @font-face { font-family: "${fam}"; font-weight: ${w}; font-display: block; src: url(data:font/woff2;base64,${readFileSync(join(root, 'src/fonts', f)).toString('base64')}) format('woff2'); }`;
const fonts = [face('Barlow Condensed', 500, 'barlow-condensed-latin-500-normal.woff2'), face('Barlow Condensed', 700, 'barlow-condensed-latin-700-normal.woff2'), face('Barlow', 400, 'barlow-latin-400-normal.woff2'), face('Barlow', 600, 'barlow-latin-600-normal.woff2')].join('\n');
const html = template.replace('/*FONTS*/', () => fonts).replace('/*BUNDLE*/', () => bundle);
writeFileSync(join(root, 'index.html'), html);
console.log(`index.html written (${(html.length / 1048576).toFixed(1)} MB) in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
