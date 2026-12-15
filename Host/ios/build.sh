#!/bin/bash
set -euo pipefail
cd "$SRCROOT/Host"
export PATH="/opt/homebrew/bin:/usr/local/go/bin:/usr/local/bin:$PATH"
sdk=$(xcrun --sdk "$PLATFORM_NAME" --show-sdk-path)
for arch in $ARCHS; do
  case "$arch" in
    arm64) export GOARCH=arm64 ;;
    x86_64) export GOARCH=amd64 ;;
    *) exit 1 ;;
  esac
  target="$arch-apple-ios$IPHONEOS_DEPLOYMENT_TARGET"
  if [[ "$PLATFORM_NAME" == iphonesimulator ]]; then target+="-simulator"; fi
  export CGO_ENABLED=1 GOOS=ios CC="$(xcrun --sdk "$PLATFORM_NAME" -f clang)"
  export CGO_CFLAGS="-target $target -isysroot $sdk"
  export CGO_LDFLAGS="$CGO_CFLAGS"
  go build -mod=readonly -buildvcs=false -trimpath -buildmode=c-archive -o "$DERIVED_FILE_DIR/direct-$arch.a" ./ios
  inputs+=("$DERIVED_FILE_DIR/direct-$arch.a")
done
xcrun lipo -create "${inputs[@]}" -output "$DERIVED_FILE_DIR/libRelayRTC.a"
