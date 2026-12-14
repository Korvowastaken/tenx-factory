#!/usr/bin/env bash
# Store the Sim Hours registration secret for the front door (read on every request; no restart needed).
# Usage: scripts/set-secret.sh            (prompts, input hidden)
#        scripts/set-secret.sh --add      (keeps the old secret too, for rotation)
set -euo pipefail
f="$HOME/.secrets/simhours-registration-secret"
mkdir -p "$HOME/.secrets"; chmod 700 "$HOME/.secrets"
read -rsp "Registration secret: " s; echo
umask 077
if [[ "${1:-}" == "--add" && -f "$f" ]]; then printf '%s\n' "$s" >> "$f"; else printf '%s\n' "$s" > "$f"; fi
chmod 600 "$f"; echo "saved to $f"
