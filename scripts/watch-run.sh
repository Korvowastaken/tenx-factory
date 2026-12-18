#!/usr/bin/env bash
# Watch a Sim Hours run through the harness log, without gaps between watcher restarts.
# Prints every event worth acting on, starting from the last one it printed (state in var/state/watch-last-ts),
# so a watcher that expires and is started again catches up first. Ends with one line on traffic.quiet:
# that is the cue to check the run's state on Swan once (Sim Hours does not announce a run's end).
# Usage: scripts/watch-run.sh [since-ISO-time]
set -u
cd "$(dirname "$0")/.."
LOG=var/logs/harness.jsonl
STATE=var/state/watch-last-ts
mkdir -p var/state
since="${1:-$(cat "$STATE" 2>/dev/null || date -u +%Y-%m-%dT%H:%M:%S)}"
PATTERN='"order.state"|order.failed|order.superseded|gate.verdict|gate.extra_round|gate.release_with_gaps|gate.change_time_box|build.operator_release|codex.idle_kill|codex.fallback"|claude.account_rest|builder.account_rest|traffic.quiet|uncaught|FATAL'

emit() {
  # $1: one log line. Print a short form and remember its time.
  local ts
  ts=$(printf '%s' "$1" | sed -n 's/^{"ts":"\([^"]*\)".*/\1/p')
  printf '%s\n' "$1" | cut -c1-240
  [ -n "$ts" ] && printf '%s' "$ts" > "$STATE"
}

# Catch up on everything since the last printed event, up to a fixed line, then follow from the next line on.
n=$(wc -l < "$LOG")
head -n "$n" "$LOG" | awk -v s="$since" -F'"ts":"' 'substr($2, 1, index($2, "\"") - 1) > s' | grep -E "$PATTERN" | while IFS= read -r l; do emit "$l"; done
tail -n +"$((n + 1))" -F "$LOG" | grep --line-buffered -E "$PATTERN" | while IFS= read -r l; do emit "$l"; done
