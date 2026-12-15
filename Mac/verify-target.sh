#!/bin/bash
# SPDX-License-Identifier: GPL-3.0-only
set -euo pipefail
target=$(/usr/libexec/PlistBuddy -c 'Print :LSMinimumSystemVersion' "$(dirname "$0")/Info.plist")
for binary in "$@"; do
  actual=$(otool -l "$binary" | awk '$1 == "minos" { print $2 }')
  if [[ "$(lipo -archs "$binary")" != arm64 || "$actual" != "$target" ]]; then
    echo "Unexpected architecture or macOS target for $(basename "$binary"). Expected arm64, macOS $target. Found $(lipo -archs "$binary"), macOS $actual." >&2
    exit 1
  fi
  echo "Verified $(basename "$binary") for arm64, macOS $target"
done
