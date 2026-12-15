#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
driver="$1"
out="$2"
signer="${3:--}"
mkdir -p "$out"
echo "57b540f27a3e29c37e310e01bee0fdfab76733087e47f997ef9dccf851400dcf  $driver" | shasum -c -a 256
pkgutil --check-signature "$driver" >/dev/null
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
app="$tmp/Pocketdive.app"
c="$app/Contents"
mkdir -p "$c"/{MacOS,Helpers,Resources} "$tmp/Pocketdive.iconset"
cp Info.plist "$c/"
cp "$driver" "$c/Resources/BlackHole2ch.pkg"
cp ../Web/public/sky.webp "$c/Resources/"
cp ../ThirdParty.txt "$c/Resources/"
cp Icon.swift.txt "$tmp/icon.swift"
swift "$tmp/icon.swift" "$tmp/Pocketdive.iconset"
iconutil -c icns "$tmp/Pocketdive.iconset" -o "$c/Resources/Pocketdive.icns"
(cd ../Host && go build -trimpath -o "$c/Helpers/relay-host" .)
swiftc -O -target arm64-apple-macos14 *.swift -o "$c/MacOS/Pocketdive"
codesign --force --sign "$signer" --timestamp=none --identifier local.relay.mac.helper "$c/Helpers/relay-host"
codesign --force --sign "$signer" --timestamp=none "$app"
codesign --verify --deep --strict "$app"
# File providers may attach FinderInfo to loose app bundles in synced folders.
# The archive preserves the signature from the clean temporary build.
ditto -c -k --keepParent --norsrc "$app" "$out/Pocketdive-Mac.zip"
ditto "$app" "$out/Pocketdive.app"
productbuild --component "$app" /Applications --identifier local.relay.mac.installer --version 0.4.0 "$out/Pocketdive-Installer.pkg"
