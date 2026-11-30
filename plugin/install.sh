#!/usr/bin/env sh
set -eu

ROOT=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
DEST="${AMP_CONFIG_DIR:-$HOME/.config/amp}"

mkdir -p "$DEST/plugins"
cp "$ROOT/plugin/pstack-routing.ts" "$DEST/plugins/pstack-routing.ts"
cp "$ROOT/config/pstack-models.md" "$DEST/pstack-models.md"
cp "$ROOT/config/pstack-amp-tools.md" "$DEST/pstack-amp-tools.md"

echo "installed pstack-routing.ts, pstack-models.md, pstack-amp-tools.md into $DEST"
