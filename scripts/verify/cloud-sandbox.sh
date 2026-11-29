#!/usr/bin/env bash
# Runs pnpm verify:push --slow and pnpm verify:ui on Linux, inside a Docker Sandboxes cloud sandbox.
# On Linux `turso dev` (sqld) runs, so the server reads the database over HTTP, as on Turso.
# How to start it from the laptop: docs/verify-and-ci-plan.md section 2.8.
# Usage (inside the sandbox): bash cloud-sandbox.sh [branch]   (default: main)
set -euo pipefail
BRANCH="${1:-main}"
NODE_VERSION=24.18.0
SQLD_VERSION=libsql-server-v0.24.32
BIN="$HOME/.local/bin"
mkdir -p "$BIN"
export PATH="$BIN:$HOME/.local/node/bin:$HOME/.turso:$PATH"

if ! command -v xz >/dev/null; then
  sudo -n apt-get update -qq && sudo -n apt-get install -y -qq xz-utils >/dev/null
fi
if ! command -v node >/dev/null; then
  echo "... Node $NODE_VERSION"
  curl -fsSL "https://nodejs.org/dist/v$NODE_VERSION/node-v$NODE_VERSION-linux-x64.tar.xz" | tar -xJ -C "$HOME/.local"
  mv "$HOME/.local/node-v$NODE_VERSION-linux-x64" "$HOME/.local/node"
fi
if ! command -v sqld >/dev/null; then
  echo "... sqld $SQLD_VERSION"
  curl -fsSL "https://github.com/tursodatabase/libsql/releases/download/$SQLD_VERSION/libsql-server-x86_64-unknown-linux-gnu.tar.xz" \
    | tar -xJ -C /tmp
  find /tmp -name sqld -type f -perm -u+x -exec cp {} "$BIN/sqld" \; -quit
fi
if ! command -v turso >/dev/null; then
  echo "... turso CLI"
  curl -sSfL https://get.tur.so/install.sh | bash >/dev/null
fi

cd "$HOME"
if [ ! -d emuly ]; then git clone --quiet https://github.com/codewarnab/emuly.git; fi
cd emuly
git fetch --quiet origin "$BRANCH" && git checkout --quiet -B "$BRANCH" FETCH_HEAD
echo "... commit $(git log --oneline -1)"
corepack enable --install-directory "$BIN" >/dev/null 2>&1 || npm install -g --prefix "$HOME/.local" pnpm >/dev/null
pnpm install --frozen-lockfile --reporter=silent
# Chromium and its Linux libraries for pnpm verify:ui.
sudo -n env "PATH=$PATH" node node_modules/playwright/cli.js install-deps chromium >/dev/null
node node_modules/playwright/cli.js install chromium-headless-shell >/dev/null

status=0
pnpm verify:push --slow || status=1
pnpm verify:ui --skip-build || status=1
exit $status
