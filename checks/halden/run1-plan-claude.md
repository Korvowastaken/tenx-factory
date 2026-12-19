# Plan after Halden run 1 (Claude, written before reading Sol's plan)

Score 66. Points lost: outcome 25.6, discovery 3.5, change 4.4. Everything else was full marks.

## 1. Live record shape (outcome, about +20 to +25 points)

35 of 41 cases crashed: the live `payments_get_order` returns `{order:{..., lines:{L1:{...}}}}`. Fixtures used `lines: [...]` with no wrapper.
- kit/fields.mjs `tolerant()`:
  (a) A field that holds an object of records keyed by their own id (every value is an object and one of its id fields equals
      the key, e.g. `L1 -> {line_id:'L1'}`) reads as an array of those records. The keys stay as non-enumerable properties
      (`lines.L1` still works, `Object.values` is not doubled, `.filter/.map/.length` work).
  (b) A read of a missing field on a one-key wrapper (`{order:{...}}`) answers from the wrapped record.
  (c) A read of the tool's noun (`res.order` from get_order) on a record that has no wrapper answers the record itself.
- kit/world.mjs passes the tool name to `tolerant` so (c) knows the noun.
- Test: the exact live HO-102 payload from the debrief through `tolerant`, including `.lines.filter`, `.lines.L1`, `res.order.lines`.
  Also run app/logic.mjs of the run-1 product (1.1.0-r6) on that payload offline. It must not throw.

## 2. Say so where the shape is unverified (outcome, stops the same class)

- src/probe.mjs world.md: when a get_* tool never answered, write that the live shape is unknown and that worlds of this kind
  usually wrap a record in its noun and key collections by id. Tell the builder to read through the kit only.
- Gate shape variants (examiner fixtures): for each tool with no real sample, also run each check once with the fixture
  results rewritten (wrapped in the noun, id-keyed collections). A candidate that only works on one shape fails. Costs gate time,
  so only for money checks and only one extra trial. (Defer if time is short: fix 1 covers apps that read through the kit.)

## 3. Do not fail an order over a check of omission (outcome, avoids a 0)

The gate blocked every candidate at 40/41 and the order failed: without the hand release the outcome would have been 0.
- src/build.mjs gateLoop end: when no candidate passes, release the best one if it fails at most 2 checks and every failure is an
  omission (an expected call missing, or a reply instead of an action). Never when a failure is a forbidden call, a money amount
  over the expected one, or a no_calls violation. Log `gate.release_with_gaps` and carry the failures into the release notes.
- The operator release override (fd4701e) stays for hand use.

## 4. Change orders must be live fast (change, about +4 points)

The change took 27 min and the run ended 14 s into the deploy. Three fresh-holdout rounds were the cost.
- runChange: report the change live after the first full pass on the current checks, then run at most one fresh-holdout round
  after it and ship a follow-up only if it passes. Time box: if 12 minutes have passed since the change order arrived, release the
  best passing candidate now.

## 5. Discovery: ask each person what they offer (discovery, about +3 points)

The people say what they know: Rosa "success or what should go to a person", Ivy "any return rule, a specific one",
Tomás "approvals, limits, fees or repeat refunds", Sam "systems, errors, approvals or retries". We asked hypotheticals they could
not answer ("I can't say"), never asked Rosa plainly what goes to a person, never asked Tomás about repeat refunds, and asked Sam
nothing about errors or retries he would answer.
- src/discovery.mjs: when a reply contains "Ask me about A, B or C", queue one plain question per offered topic not yet asked
  ("What is the rule on repeat refunds?"). Ask those before invented edge cases. Drop questions that are near-repeats of earlier ones.

## Not doing

- No Halden-specific shapes or answers in code. No change to the safety rules or the no_calls checks. No practice or contract-check runs.

## Before the next graded run (Robel decides when)

- npm test green, including the new shape tests and an offline replay of the live HO-102 order through the run-1 app.
- The service restarted on the new commit, healthz ok, Claude 5-hour window fresh.
