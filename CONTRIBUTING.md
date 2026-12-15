# Contributing to Pocketdive

Start with [the architecture](ARCHITECTURE.md), [security policy](SECURITY.md) and [development setup](HANDOFF.md). Fork the project or create a branch off main. Submit a focused pull request describing user-visible changes and the tests you ran. Report sensitive issues privately.

## Local checks

Use an Apple silicon Mac with macOS 14 or later, the Command Line Tools, Go 1.26.12 or newer, Node 22.13 or a newer supported LTS, npm and Python 3. Full Xcode is required only for the optional iOS app.

~~~sh
(cd Host && go mod verify && go test -race ./... && go vet ./...)
swiftc -typecheck -target arm64-apple-macos14 Mac/*.swift
(cd Web && npm ci && npm run build)
python3 scripts/notices.py
git diff --check
~~~

For integration tests, build the helper and start the dev server on localhost. In a second terminal follow the [Web test matrix](Web/README.md). Synthetic tests require no real display, pairing token, TURN account or microphone installation.

~~~sh
mkdir -p .build
(cd Host && go build -trimpath -o ../.build/pocketdive-host .)
cd Web
npx --no-install playwright install chromium webkit
npm run dev -- --host 127.0.0.1 --strictPort
~~~

Use the synthetic host before testing real devices. Leave active users and microphone settings alone. Include negative cases for authorization changes. State when a result comes from a simulation. Never put live codes, personal screen contents or pairing links in screenshots or CI logs.

Use your own signing team. Keep signing identities, generated apps, paid service keys and vendor binaries outside Git. Regenerate notices after dependency changes and review upstream licenses. Avoid introducing new runtime network dependencies without explaining their privacy impact.
