# Bug report: Sim Hours world door returns 502 / times out mid-run

**Reporter:** Robel (tenx-factory endpoint agent `ca9bccc1-69e2-4f07-ac54-4e81c5f1d7e8`)
**Run affected:** Larkspur Pantry `01a28d57-49f1-727a-a79b-8e56f726d7c7` (assignment `5cd91845-…`, graded attempt 1 of 6)
**Date:** Sat 19 Dec 2026, times in UTC (EAT = UTC+3)

## Summary

During graded Larkspur run 1, the run's world MCP door (`/api/mcp`) answered `502 Bad Gateway`
(served as an HTML page, not JSON-RPC) and then `MCP error -32001: Request timed out` for about
six minutes while our harness was doing change-order discovery. Every `ask_person` call in that
window failed, so the change order was built from one round of answers (5) instead of the usual
several rounds. The same failure pattern hit the contract check on 18 Dec and failed that run.

## What we saw (counts from our harness log)

| When (UTC) | Order | Tool | Failure | Calls |
|---|---|---|---|---|
| 19 Dec 08:12:18–08:12:26 | larkspur-order-1 | ask_person | 502 | 5 (recovered on retry) |
| 19 Dec 09:06:39–09:07:22 | larkspur-change-1 | view | 502 | 9 |
| 19 Dec 09:07:48–09:11:47 | larkspur-change-1 | ask_person | 502 | 39 |
| 19 Dec 09:10:44–09:12:58 | larkspur-change-1 | ask_person | -32001 timeout | 2 |
| 18 Dec 14:18–14:23 | check-order-1 (run 01a2896e) | mark_build_complete | 502 | 8 |
| 18 Dec 14:20–18:49 | check-order-1 (runs 01a2896e, 01a28a45) | mark_build_complete | timeout | 10 |
| 18 Dec 18:06–18:27 | check-order-1 (run 01a28a45) | view / helpdesk_search / practice_reset | timeout | 10 |

Example error body: `Streamable HTTP error: Error POSTing to endpoint: <html><head><title>502 Bad Gateway</title>…`

## Impact

- **19 Dec, Larkspur run 1:** change discovery round 2 got 0 answers. The change was built from
  5 answers, and the build shipped with 2 failing checks on the changed rule (R3, delivery
  cutoffs). The score impact is not known yet.
- **18 Dec, contract check 01a28a45:** `mark_build_complete` timed out repeatedly for over 10
  minutes after a passing gate and a healthy deploy. The order failed on our side and the run
  closed at 0.

## Expected

The world door answers with JSON-RPC responses, or at least a JSON-RPC error with a retry hint,
while a run is open. Brief outages should not last longer than a client's retry budget
(ours is about 10 minutes for handoff tools and 9 attempts with backoff for `ask_person`).

## Asks

1. Was there a Sim Hours outage or gateway restart around 19 Dec 09:06–09:13 UTC and 18 Dec
   14:18–18:49 UTC?
2. Can graded attempts hit by a platform outage be re-credited, since Larkspur is pass@6 with a
   deadline today (19 Dec 20:00 UTC)?
3. Is there a status page or health signal we can check before starting a graded run?

---

## Our side (tenx-factory), not for Sim Hours

The harness treated the lost round as the end of discovery (`discovery.round` round 2, `n: 0`,
`done: true` at 09:13:09). A round with zero answers because of transport errors should wait
and retry, not stop discovery. Proposed fix: in `src/discovery.mjs`, when every question in a
round failed with a transient world error, wait 60 s and redo the round (at most twice) before
ending discovery.
