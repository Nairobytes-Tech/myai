#!/bin/bash
set -eu
cd "$(dirname "$0")"
if [[ ! -x ./RelayHost-Mac ]]; then (cd Host && go build -trimpath -o ../RelayHost-Mac .); fi
./RelayHost-Mac
echo "Type the private IP to allow paired phones to view and control the main display."
echo "The QR and R1 code grant ongoing access. Keep this window private."
echo "Leave blank to cancel. Stop the server with Control-C."
read -r ip
[[ -n "$ip" ]] || exit 0
exec ./RelayHost-Mac -ip "$ip" -pair
