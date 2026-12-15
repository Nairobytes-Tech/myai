#!/bin/bash
set -eu
cd "$(dirname "$0")"
id=$(xcrun simctl list devices available | grep -m1 'iPhone .*Booted' || xcrun simctl list devices available | grep -m1 'iPhone ')
id=$(echo "$id" | grep -Eo '[A-F0-9-]{36}')
xcrun simctl bootstatus "$id" -b
dir="${TMPDIR:-/tmp}/RelayHandoffBuild"
xcodebuild -quiet -project Relay.xcodeproj -scheme Relay -configuration Debug -destination "platform=iOS Simulator,id=$id" -derivedDataPath "$dir" build
xcrun simctl install "$id" "$dir/Build/Products/Debug-iphonesimulator/Relay.app"
xcrun simctl launch --terminate-running-process "$id" "$(/usr/libexec/PlistBuddy -c "Print :CFBundleIdentifier" "$dir/Build/Products/Debug-iphonesimulator/Relay.app/Info.plist")" "$@"
hub="$(xcode-select -p)/../Applications/DeviceHub.app"
if [[ -d "$hub" ]]; then
  open "$hub" || echo "Select the booted iPhone in Device Hub."
else
  open -a Simulator || echo "Select the booted iPhone simulator in Xcode."
fi
