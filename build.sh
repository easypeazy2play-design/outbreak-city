#!/bin/bash
# Same as "npm run build" (kept for convenience on macOS/Linux)
set -e
cd "$(dirname "$0")"
node build.mjs
