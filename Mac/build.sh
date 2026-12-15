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
(cd ../Host && go build -trimpath -o "$c/Helpers/pocketdive-host" .)
swiftc -O -target arm64-apple-macos14 *.swift -o "$c/MacOS/Pocketdive"
codesign --force --sign "$signer" --timestamp=none --identifier local.pocketdive.mac.helper "$c/Helpers/pocketdive-host"
codesign --force --sign "$signer" --timestamp=none "$app"
codesign --verify --deep --strict "$app"
# File providers may attach FinderInfo to loose app bundles in synced folders.
# The archive preserves the signature from the clean temporary build.
ditto -c -k --keepParent --norsrc "$app" "$out/Pocketdive-Mac.zip"
ditto "$app" "$out/Pocketdive.app"
# Keep the verified vendor payload, scripts, receipt and license intact.
# This is a local development installer. Distribution requires signing and review.
pkgutil --expand "$driver" "$tmp/vendor"
mkdir -p "$tmp/resources"
cp "$tmp/vendor/Resources/LICENSE" "$tmp/resources/"
cp welcome.html "$tmp/resources/"
pkgutil --flatten "$tmp/vendor/BlackHole.pkg" "$tmp/BlackHole.pkg"
pkgbuild --component "$app" --install-location /Applications \
  --identifier local.pocketdive.mac.installer --version 0.4.0 "$tmp/App.pkg"
productbuild --distribution Distribution.xml --resources "$tmp/resources" \
  --package-path "$tmp" "$out/Pocketdive-Installer.pkg"
pkgutil --expand "$out/Pocketdive-Installer.pkg" "$tmp/check"
for part in Payload Scripts Bom PackageInfo; do
  diff -r "$tmp/vendor/BlackHole.pkg/$part" "$tmp/check/BlackHole.pkg/$part"
done
cmp "$tmp/vendor/Resources/LICENSE" "$tmp/check/Resources/LICENSE"
grep -q 'onConclusion="RequireRestart"' "$tmp/check/Distribution"
echo "Verified Pocketdive and bundled phone microphone driver"
