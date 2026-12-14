#!/usr/bin/env bash
cd "$(dirname "$0")"
if ! command -v node >/dev/null 2>&1; then
  echo "Install Node.js 18 or newer from https://nodejs.org and run this again."
  exit 1
fi
if [ ! -d node_modules ]; then
  echo "First-time setup. Installing, please wait..."
  npm install || exit 1
fi
export OPEN_BROWSER="${OPEN_BROWSER:-0}"
exec node server/index.js
