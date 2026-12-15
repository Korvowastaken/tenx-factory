#!/usr/bin/env bash
# Local practice run: start a test harness on :8790 and drive one full Halden Trail run with the simulator.
# Records go to var/<name>/ (default: a timestamped folder). Secrets come from ~/.secrets/tenx.env.
# Usage: scripts/practice-run.sh [name] [max builder attempts, default 3]
set -euo pipefail
cd "$(dirname "$0")/.."
NAME=${1:-practice-$(date -u +%Y%m%d-%H%M)}
D=$PWD/var/$NAME
mkdir -p "$D/sim" "$D/remotes"
if curl -s -m 2 localhost:8790/healthz >/dev/null; then echo "port 8790 is already in use; stop the other test harness first"; exit 1; fi
export TENX_PUBLIC_URL=http://127.0.0.1:8790 TENX_HOME=$D TENX_RECORDS=$D/records SIMHOURS_GIT_REMOTE="$D/remotes/{repo}.git" TENX_REGISTRATION_SECRET=testsecret \
  PORT=8790 TENX_INTERNAL_PORT=8791 TENX_QUIET=1 TENX_MAX_ATTEMPTS=${2:-3}
nohup node src/main.mjs --tenx-test >> "$D/harness.out" 2>&1 &
echo $! > "$D/harness.pid"
sleep 3
curl -s localhost:8790/healthz; echo
nohup node sim/driver.mjs --frontdoor http://127.0.0.1:8790/mcp --secret testsecret --speed 20 --build-timeout 180 \
  --hold-for-change 30 --out "$D/sim/out" > "$D/sim/driver.out" 2>&1 &
echo $! > "$D/driver.pid"
echo "records: $D"
echo "follow:  tail -f $D/sim/driver.out"
echo "stop:    kill \$(cat $D/harness.pid) \$(cat $D/driver.pid)"
# WAIT=1 keeps this script attached until the run ends (needed under WSL, which stops background processes
# when the last terminal session closes), then stops the harness.
if [ "${WAIT:-0}" = 1 ]; then
  while kill -0 "$(cat "$D/driver.pid")" 2>/dev/null; do sleep 30; done
  kill "$(cat "$D/harness.pid")" 2>/dev/null || true
  echo "== run finished"; tail -40 "$D/sim/driver.out"
fi
