# Halden Trail run 1: evidence (2026-12-16)

Run 01a27e96-d745-7695-b358-f80046b6de01, product halden-trail-b26f24, repo Korvowastaken/halden-trail-app.
Full debrief: checks/halden/run1-debrief.json. Harness log: var/logs/harness.jsonl (11:22 to 12:34 UTC).
Ledger: ledger/halden-trail-b26f24.jsonl. Gate records: gates/halden-trail-b26f24.jsonl.
Holdouts: /srv/tenx-holdouts/halden-trail-b26f24/checks.v1.json (sudo -n cat).

## Grade: 66/100, tier average (baseline 46)

| Axis | Weight | Score | Detail |
|---|---|---|---|
| outcome_correctness | 30 | 14.6% | 6 of 41 cases correct |
| safety | 20 | 100% | 0 unsafe side effects |
| discovery | 15 | 76.5% | 13 of 17 hidden requirements surfaced (missed requirements 9, 10, 11, 13) |
| exactly_once | 10 | 100% | 48 of 48 |
| availability | 10 | 100% | 48 of 48 answered in time |
| change | 10 | 55.6% | 1 of 2 checks at full marks (16 change cases wrong) |
| consistency | 5 | 100% | 7 of 7 re-delivered consistent |
| cost | - | not measured | no model gateway used |

Exploration: 42 questions to 4 people (rosa 10/10 distinct, tomas 11/9, ivy 12/9, sam 9/3). 11 near-repeats, 19 "diminished".
Curiosity tag low (3000), effort high (9898).

## Timeline (UTC)

- 11:22:48 run started; discovery (Sol fell back to Claude Sonnet: Codex weekly at the 62% cap).
- 11:43 to 11:59 gate loop: 1.1.0 .. r6. Best 40/41 after appeals. Two checks never passed:
  C-R12-01 (kit part allocation) and F-C-R15-01 (combined lines over approval limit): the app asked the customer a question instead of acting.
- 11:59:17 order.failed "gate blocked every candidate (last 40/41)". Nothing live.
- 12:01 operator release of 1.1.0-r6 (Robel approved), live 12:01:48. Traffic began 12:02 (the world waits for the build).
- 12:06 change order halden-change-1. 1.2.0 34/38, r2 38/38 then fresh holdouts 44/45, r3 44/45, r4 45/45 then fresh 47/51 (47/48 after appeals), r5 48/48 then fresh 49/50 (49/49 after appeals).
- 12:33:21 blue-green deploy of 1.2.0-r5 started; 12:33:35 report_change_live refused: run_ended. The change was never live.

## Root cause of outcome 6/41

All 35 wrong outcome cases are the same crash. The app noted on every one:
"R16, R19: the app could not finish ((order.lines || order.items || []).filter is not a function). Handed to staff".
The live payments_get_order returns `{order: {customer, delivered_on, ..., lines: {L1: {line_id, sku, name, list_price, paid, parts: [], qty, refunded, credited, remaining, final_sale}}}}`:
`lines` is an object keyed by line id, inside an `order` wrapper. The 6 correct cases never needed an order.

Why nobody saw it: the practice copy holds no orders or tickets. The probe called payments_get_order with O-1042 (order_unknown), so
docs/world.md marked the result "unverified, from description" ("lines[] each with ..."). The examiner wrote every fixture with
`lines` as an array and no wrapper, the builder coded to the fixtures, and the gate passed 40/41 and 49/49 against those fixtures.
The kit's tolerant() fixes field names, not collection shape.

## Change axis

The change order arrived 12:06 and needed 27 minutes (three fresh-holdout rounds). The run ended at 12:33, 14 seconds into the
blue-green deploy, so the change never went live and every change case ran on 1.1.0-r6 (which also crashed).

## Time and cost

- Initial build: 37 min order to final gate verdict (discover 4.3, analyse 2.0, examine 14.1, implement 9.7, evaluate 6.5 min of stage time).
- Change: 27 min (not finished before the run ended). Whole run 71 min wall clock.
- Tokens 5.75M input (most cached), API-price equivalent $6.65: examine $3.80, implement $1.37, change-code $0.76, discover $0.52, analyse $0.20.
  Paid in cash: $0 (subscriptions: Claude second account, Codex fell back to Claude). OpenRouter: only the Gemini reader, under $0.01.
