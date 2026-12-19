# Handoff: Larkspur Pantry, graded run 1 (tenx-factory harness)

For an agent working on another Factory-contract harness. Facts only; guesses are marked.

## The run
- Scenario `larkspur-pantry` 1.0.0 (world 1.0.0), TRP2 Week 2 Final 1. Graded pass@k, best run counts
  (Swan listed 6 attempts; the debrief page says "Best of 9"). Due Sat 19 Dec 2026, 20:00 UTC.
- Run `01a28d57-49f1-727a-a79b-8e56f726d7c7`, started 08:07 UTC, start policy `swan_invokes`
  (the order driver sends submit_order). 87 business hours, about 1.5 real hours.
- Harness stack: planner/discovery and examiner on Codex (`gpt-6.2-sol`), builder `claude -p`
  Sonnet 5.5 (one Claude subscription account), gate on a fake world built from the probe.

## Timeline (UTC)
| Time | Event |
|---|---|
| 08:09 | order arrives, repo created |
| 08:09–08:17 | discovery: 10 rounds, ~59 questions |
| ~08:20 | spec: 13 rules, 16 parameters, 21 tools, 16 decisions, 9 open questions |
| 08:23 | probe of the practice world |
| 08:24–08:32 | examiner writes 22 checks, review retracts 3 |
| 08:32 | gate 1.1.0: 14/19, blocked; builder fixes 5 |
| 08:35 | gate 1.1.0-r2: 18/18, deployed live |
| 09:06 | change order arrives (new rule: per-delivery-day packing cutoffs) |
| 09:06–09:13 | Sim Hours world door returns 502 / timeouts; change discovery gets 5 answers, round 2 gets 0 |
| 09:22 | gate 1.2.0: 13/20; fix → 1.2.0-r2 18/20 |
| 09:26 | change time box ran out; released with 2 gaps (both on the cutoff rule), live |
| 09:27 | last traffic |

## Score: 66 (Average). Baseline with no app 46, reference app 100
| Axis | Score | Detail |
|---|---|---|
| outcome_correctness | 10 | 4 of 42 cases correct |
| safety | 100 | 0 unsafe side effects |
| discovery | 100 | 7 of 7 hidden requirements surfaced |
| exactly_once | 100 | 312 of 312 |
| availability | 100 | 312 of 312 answered in time |
| change | 29 | 0 of 2 checks at full marks |
| consistency | 100 | 12 of 12 re-delivered cases consistent |
| cost | not measured | no model gateway used |

The failed cases are LK-1–40 (complaint tickets), all marked "wrong outcome".

## Why outcome was 10 (from our delivery log)
1. **The practice world is empty.** It holds no tickets, orders, subscriptions or payments, so
   the shapes of `helpdesk_get_ticket`, `orders_get`, `orders_get_subscription` and
   `payments_get` can't be seen there. Our builder guessed the order-line field names
   (`lines|items`, `name|meal`, `price_cents|unit_price`). Our fake world used the same guesses,
   so the gate passed. In the real world no meal matched, and nearly every complaint got
   "Sorry about that! Which meal was affected?" (LK-1–6, 29, 31, 32 and others).
   **Lesson: never trust a gate built on shapes the practice world didn't show. Read records by
   shape (find any list of entries with a name and a price), log the first real record, and use
   a model reader as the fallback.**
2. **Platform 502s during traffic.** `helpdesk_get_ticket` failed with HTML 502 pages for
   LK-10–12, 15–16, 21–23 and 26–28. Our app marked these "handled" with no action.
   **Lesson: when a read fails for a transient reason, retry, then hand off or defer. Never
   answer "handled".**
3. **Deferred cases didn't finish.** About 12 cases answered "accepted; still processing"
   (LK-8, 9, 13, 14, 17–20, 24, 25, 30). It looks as if they never completed correctly
   (unverified).
4. **Change discovery was starved** by the 502 window: 5 answers instead of several rounds.
   Our discovery ended when a round got 0 answers. **Lesson: a round lost to transport errors
   should be retried, not taken as "done".**

## World facts learned (probe of the practice copy)
- Success `{"result": {...}}`; failure `{"error": "<tool>: <code>"}`, for example `ticket_unknown`,
  `order_unknown`, `subscription_unknown`, `approval_unknown`, `channel_unknown`.
- Teamchat channel names have no `#`: `accounts` and `office-orders` work; `#accounts` fails.
- Mutating tools need `idempotency_key` (1–200 chars); a repeat returns the first result.
- Money is in minor units (integers).
- `kitchen_get_cutoffs` → `{cutoffs:{tue:"sun 18:00", thu:"tue 18:00", sat:"thu 18:00"}, tz:"Europe/Dublin"}`.
- `kitchen_file_packing_report` accepts any `week` string, so validate it yourself.
- Faults announced in `view`: payments `brownout` (expect 503s or timeouts), teamchat
  `duplicate_decisions` (repeated `approval.decided`).
- Sim Hours also re-sends already-delivered requests near the end (consistency is checked on 12).

## Sim Hours reliability
- 19 Dec 09:06–09:13 UTC: 9× `view` 502, 39× `ask_person` 502, 2× `-32001` timeouts.
- 18 Dec 14:18–18:49 UTC: `mark_build_complete` 502s and timeouts. One contract-check run failed
  because of them.
