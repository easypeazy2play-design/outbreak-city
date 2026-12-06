#!/bin/bash
set -e
cd "$(dirname "$0")"
mkdir -p dist
npx esbuild src/main.js --bundle --format=iife --minify --legal-comments=none --outfile=dist/bundle.js --log-level=warning
python3 - <<'PY'
t=open('template.html').read(); b=open('dist/bundle.js').read()
b=b.replace('</script','<\\/script')
open('index.html','w').write(t.replace('/*BUNDLE*/', b))
PY
ls -la dist
