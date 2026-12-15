#!/bin/bash
# SPDX-License-Identifier: GPL-3.0-only
set -eu
cd "$(dirname "$0")"
id=$(xcrun simctl list devices available | grep -m1 'iPhone .*Booted' || xcrun simctl list devices available | grep -m1 'iPhone ')
id=$(echo "$id" | grep -Eo '[A-F0-9-]{36}')
xcrun simctl bootstatus "$id" -b
dir="${TMPDIR:-/tmp}/PocketdiveHandoffBuild"
xcodebuild -quiet -project Pocketdive.xcodeproj -scheme Pocketdive -configuration Debug -destination "platform=iOS Simulator,id=$id" -derivedDataPath "$dir" build
xcrun simctl install "$id" "$dir/Build/Products/Debug-iphonesimulator/Pocketdive.app"
xcrun simctl launch --terminate-running-process "$id" "$(/usr/libexec/PlistBuddy -c "Print :CFBundleIdentifier" "$dir/Build/Products/Debug-iphonesimulator/Pocketdive.app/Info.plist")" "$@"
hub="$(xcode-select -p)/../Applications/DeviceHub.app"
if [[ -d "$hub" ]]; then
  open "$hub" || echo "Select the booted iPhone in Device Hub."
else
  open -a Simulator || echo "Select the booted iPhone simulator in Xcode."
fi
