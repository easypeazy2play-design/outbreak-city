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
const html = template.replace('/*BUNDLE*/', () => bundle);
writeFileSync(join(root, 'index.html'), html);
console.log(`index.html written (${(html.length / 1048576).toFixed(1)} MB) in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
