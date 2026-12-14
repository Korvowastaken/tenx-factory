#!/usr/bin/env bash
# Local simulator helper: restart the test harness (var/test3) and requeue an order from its checkpoint.
# Usage: scripts/test-requeue.sh <order_id> [drop-checks]
set -e
cd "$(dirname "$0")/.."
for p in $(pgrep -f -- '--tenx-test'); do ps -o args= -p "$p" | grep -q '^/usr/bin/node\|^node' && kill "$p"; done
sleep 1
node -e "
const {DatabaseSync}=require('node:sqlite');const d=new DatabaseSync('var/test3/harness.db');
const k='ckpt:$1';const r=d.prepare('select v from kv where k=?').get(k);const v=r?JSON.parse(r.v):{};
if ('$2'==='drop-checks') delete v.checks; d.prepare('insert or replace into kv(k,v) values(?,?)').run(k,JSON.stringify(v));
d.prepare(\"UPDATE orders SET state='queued' WHERE order_id='$1'\").run();console.log(v)" 2>/dev/null
TENX_HOME=$PWD/var/test3 TENX_RECORDS=$PWD/var/test3/records SIMHOURS_GIT_REMOTE="$PWD/var/test3/remotes/{repo}.git" TENX_REGISTRATION_SECRET=testsecret PORT=8790 TENX_INTERNAL_PORT=8791 TENX_QUIET=1 TENX_EXAMINER_MODEL=anthropic/claude-haiku-5.5 nohup node src/main.mjs --tenx-test >> var/test3/harness.out 2>&1 &
sleep 2; curl -s localhost:8790/healthz; echo
