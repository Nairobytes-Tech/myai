#!/bin/bash
# SPDX-License-Identifier: GPL-3.0-only
# Pin cgo and the final linker, including cached dependencies built on newer Macs.
set -euo pipefail
cd "$(dirname "$0")/../Host"
target=$(/usr/libexec/PlistBuddy -c 'Print :LSMinimumSystemVersion' ../Mac/Info.plist)
export MACOSX_DEPLOYMENT_TARGET="$target"
export CGO_CFLAGS="-O2 -g -mmacosx-version-min=$target"
export CGO_LDFLAGS="-mmacosx-version-min=$target"
go build -trimpath -buildvcs=false -o "$1" .
