# Making the harness work for any client, not only the Halden run

This document is about `tenx-factory`, our TRP2 Week 2 delivery harness. Before 18 Dec 2026 we tuned it on one graded scenario, the Halden Trail returns desk (assignment 7a243195, five runs, closed). This document records what we changed so the harness serves any client, business and vendor policy. It also says where it is still not general.

Every change below is committed on `main`. Each item names its commit and the files it touched, and every number comes from the harness's own logs, the ledger or Swan. Where we have not tested something, the document says so.

---

## 1. The harness in one page (for comparison)

A Sim Hours order reaches our MCP front door (`submit_order`). The harness then works it through these stages:

| Stage | What runs | Model | General by design? |
|---|---|---|---|
| Repo | Plain code: one new GitHub repo and folder per product (`src/build.mjs`) | none | yes |
| Discover | A planner asks the client's people questions in rounds, guided by a checklist (`src/discovery.mjs`) | `gpt-6.2-sol` via Codex CLI | yes, because the checklist names areas (money, dates, hand-offs, approvals, events), not industries |
| Mold | Writes the spec: rules citing the question each came from, parameters, services, approvals, hand-offs and decisions (`src/mold.mjs`) | `gpt-6.2-sol` | yes |
| Analyse | Plain code calls every tool in the practice world once and writes `docs/world.md` and `docs/samples.json` (`src/probe.mjs`). An agent runs only if the probe covers less than half the tools. | none, or Sonnet | yes, because it learns each world's tools from that world |
| Examine | An independent examiner writes hidden acceptance checks from the mold only. The checks are stored as user `tenx-examiner`, mode 0700 (`src/examiner.mjs`). | `gpt-6.2-sol` | yes (see §3.2) |
| Implement | The builder writes `app/logic.mjs` on our runtime kit, inside bubblewrap, and never sees the checks (`src/builder.mjs`) | `claude-sonnet-5-5` (Claude account 3) | yes (see §3.1) |
| Gate | Plain-code arithmetic: release only when every check passes. On a failure the builder gets feedback, an appeal can retract wrong checks, and fresh checks replace the ones the builder saw (`src/gate.mjs`, `gateLoop` in `src/build.mjs`) | none | yes |
| Deploy | Blue-green switch, then `mark_build_complete` (`src/deploy.mjs`, `src/worldfactory.mjs`) | none | yes |
| Runtime | The app serves live deliveries through `kit/`. Customer text passes only through `ctx.read`. | reader `claude-haiku-5-5` | yes |
| Change order | Short discovery (at most 6 questions), a new mold and a mold diff. A change that only moves parameters recompiles `policy.json` with no model. A change that needs new logic goes to the builder inside a time box, then `report_change_live`. | as above | yes |

The two LLM families are split on purpose. Sol (OpenAI) writes the spec and the checks, and Claude writes the code. The checks are therefore a second opinion and not the builder grading itself.

---

## 2. What was tuned to Halden, and why that was a problem

Halden Trail is a returns and refunds desk. Its tools include `payments_*`, `helpdesk_*` and `teamchat_request_approval`, and its world sends `refund.settled` events. While we were fixing Halden runs 1–4, the builder's and examiner's instructions picked up Halden's vocabulary:

- **Returns-only decision rules.** For example, *"Every ticket must END in its final state. After money moves (refund, credit, label), add an internal note (helpdesk_note) … When a refund.settled … delivery arrives … set_status solved."* The rule named one tool (`helpdesk_note`), one event (`refund.settled`) and one closing status (`solved`).
- **Returns-only wording examples.** The builder was told that "tags on", "never worn", "unopened" and "still in the box" mean unused. It was also told that asking "refund, credit or exchange?" is graded wrong, and to decline final-sale items.
- **Returns-only hand-offs.** The list was "injury, burn, safety …", where "burn" came from Halden ticket TK-108.
- **Returns-only examiner.** *"For each money rule write at least one check that delivers the ticket, then the payments settlement event (refund.settled)…, and expects an internal note and status solved."* On a world with no `refund.settled`, the examiner would write checks the app could never pass. Those checks block the gate.
- **The builder's first test** was "ticket id, order id and the customer's words … through the money call". That assumes every case is about an order and moves money.

The risk is specific. Our two final graded scenarios are not Halden. Larkspur Pantry (Final 1, `larkspur-pantry`) is a box desk, which may run on subscriptions, deliveries and skips rather than orders and refunds. An examiner that insists on `refund.settled` and a builder that treats every case as a return would lose outcome points there before any real bug appeared.

---

## 3. The changes, one by one

### 3.1 The builder's rules, rewritten for any business (`417d56a`, `src/build.mjs`)

The "How the app decides" section of the builder prompt was rewritten. It now begins:

> *The client can be any business (returns desk, subscription boxes, bookings, repairs, billing, ...). The mold is the only source of its rules; the points below are how to apply any mold, and the examples are illustrations from different businesses, not rules.*

What changed in each rule:

| Rule | Before (Halden-shaped) | After (any business) |
|---|---|---|
| End state | after a refund, `helpdesk_note`, then `refund.settled`, then `solved` | the granted action is done, the customer is told, an internal note is added through "the helpdesk's note tool, if any", and the ticket gets **the mold's closing status**. When the case waits on something external ("a settlement, a shipment, an approval"), store a durable mapping from the external id to the ticket and finish the ticket when that event arrives. |
| Decision order | hand-offs = injury, burn, safety, legal, dispute, fraud; declines = final sale, outside the window, already refunded | (a) hand-offs: whatever the mold says a person owns, plus safety, **health (injury, allergy, illness)**, legal, dispute and fraud; (b) cases the rules exclude close with a note and no money; (c) everything else gets exactly what the rules grant |
| Linked record | "use the order the ticket links to" | "the order, subscription, booking or account id on the ticket or named in the text" |
| Don't ask | "refund, credit or exchange?" | "Offering a choice ('refund or credit?', 'skip or pause?') when the rules name a default is graded wrong" |
| Everyday wording | only returns phrases | phrases from several businesses: "never worn, tags on" = unused; "the box came with no cheese" = an item missing; "please skip next week" = a skip request; "Refund 5.00 on CKO-2" = an amount of 5.00 |
| Dates | "day count since delivery" | windows run from the date the rule names, and cut-offs and schedules (next delivery, billing day, booking start) use the case's own virtual time |
| Money | per line | "per line **or per charge** … (fees, deductions, caps, **pro-rating**, bonuses)" |
| Scheduled jobs | "with nothing to do answers handled" | "does the batch work the mold names (reminders, renewals, cut-offs, summaries)" |
| Effect keys | ticket, order, line, approval | "ticket, order/subscription/booking, line, approval id" |
| First test | ticket id + order id + words, through the money call | ticket id + **the id of the record it is about** + words, "through the main action" |

The lesson behind the "ask last" rule still applies, but the client's name is gone. The prompt now says "in one graded run, 15 of 20 wrong cases were a question the rules already settled" instead of naming Halden.

### 3.2 The examiner's rules, rewritten for any business (`417d56a`, `src/examiner.mjs`)

`EXAMINER_SYSTEM` now states:

> *The client can be any business (returns, subscriptions, bookings, repairs, billing, ...): take every rule, value and status from the mold, never from what a typical shop does.*

- **Settlement checks are conditional.** The rule is now: "where the mold has a later completion event (a settlement, a shipment, an approval decision), write at least one check that delivers the case, then that event, and expects the note and the closing status **the mold names**." A world without `refund.settled` no longer gets checks it cannot pass.
- **Customer phrasing comes from several businesses**, for example "never used, still in its bag", "the box came without the cheese", "please skip next week", and amounts without a currency sign.
- **Competing rules:** the hand-off examples now include allergy, and the money side is written as "pay, credit or replace".
- **The minimal-ticket cross-cutting check** (`CROSS_CUTTING`) now says "the id of the record it is about" instead of "order id".

### 3.3 Fixes that apply to any client (`062babc`, `8e27c81`, `c73d596`)

None of these name a business. Each fixes a failure that would hit any client.

- **Reader output is checked against the schema** (`kit/reader.mjs`, `sanitizeRead` and `fitField`):
  - *Problem:* in Halden run 4 the reader returned `condition: "Never used, still in its bag"` where the enum allowed only `unused | used | damaged`. The app treated that as unknown and asked the customer a fact they had already given.
  - *Fix:* every field from `ctx.read`, cached or fresh, is now fitted to the app's own schema:
    - near-misses map onto the allowed value (case, spaces, hyphens);
    - "yes"/"no" become booleans, and "$24.50" or "5.00" become numbers;
    - anything else becomes `null`, so the app's keyword fallback runs.
  - *Why it generalises:* it works from whatever schema the builder wrote, so it suits any domain.
- **A fixed decision order** (hand-off, then decline, then remedy), so the outcome never depends on which rule the code happened to check first.
- **The linked record is used as given.** The first contract-check gate scored 4/26 because the app demanded a customer id and email match. Now no extra identity match is required unless a rule asks for one.
- **Amounts without a currency sign** (`8e27c81`). The app asked "how much?" on "Refund 5.00 on CKO-2 please." The builder now reads a bare decimal as the amount. When its patterns find nothing, it asks `ctx.read` for that one fact as a typed field before it asks the customer.
- **Examiner coverage** (`c73d596`):
  - checks where two rules compete (the hand-off wins and no money moves);
  - a check for a minimal ticket that carries only ids and words.
- **Discovery that does not stop early** (`c73d596`, `8e27c81`, `src/discovery.mjs`):
  - *Problem:* in Halden run 4 the planner stopped after 20 of 50 questions, and 7 of 17 hidden requirements were never disclosed.
  - *Fix:* a new product's discovery now continues to `TENX_MIN_QUESTIONS` (default 32), with up to 2 nudges that ask for defaults, exceptions and exact numbers.
  - Questions skipped as near-repeats go back to the planner, so it can rephrase them or ask someone else.
  - **Guard:** the nudge runs only while people still say new things, meaning distinct answers are at least `max(4, 0.4 × asked)`. In the contract check, the one persona repeats three filler lines, and 38 of 41 questions there were near-repeats. A client with little to say is not over-questioned.

### 3.4 One folder and one repo per product (`9105ca7`, `src/build.mjs`)

Before this change, the workspace and GitHub repo were named `<client>-app`. Every run for the same client therefore reused one folder. In contract-check run 01a28942, the builder patched the previous run's app instead of following the new prompt, and the app again asked "how much?" (CK-2). Now `slug = slugify(productId)`: each product gets a clean folder and repo (verified: `Korvowastaken/contract-check-shop-68a6a6`). This matters for any client that orders more than once and for any scenario run several times.

### 3.5 Speed for every kind of client (`8e2e8b5`, `bca79ca`, `8a6caf0`)

- **The examiner runs as a pool** (`TENX_EXAMINER_CONCURRENCY`, default 4). It used to run in batches of 3, where each batch waited for its slowest group. A mold with many rules now gets its checks sooner.
- **Fresh checks are written in advance** (`gateLoop`, `freshFor`). While the builder fixes a failed candidate, the examiner already writes the fresh checks the next passing gate will need. Before this, that step took 8.5 minutes after the gate passed. The logs show `gate.fresh_prefetch` and `gate.fresh_prefetch_used`.
- **The change-order time box counts from the order's arrival.** It used to start at the first gate. In Halden run 4, the change's mold step alone took 16 min 49 s, and the box had not started when the run closed. The default is now `TENX_CHANGE_BUDGET_MIN` = 18, and the change mold call is capped at `TENX_CHANGE_MOLD_TIMEOUT_S` = 300 s.
- **Codex runs with approvals off** (`-c approval_policy="never"`), so a command-approval request can no longer stall a call.

### 3.6 Resilience to platform outages (`3bc67e0`, `kit/world.mjs`, `src/worldfactory.mjs`)

The two calls that tell Sim Hours a version is live, `mark_build_complete` and `report_change_live`, now retry for up to 10 minutes. They back off to at most every 30 s and treat "internal … try again" as transient. In contract-check run 01a2896e, Sim Hours returned seven 502s and then "internal", and the old one-minute retry gave up. The run was still graded 100, but in a graded run this could have cost the delivery.

### 3.7 Cost cap that degrades rather than fails (`574d259`, `src/llm.mjs`, `.env`)

`TENX_OPENROUTER_DAILY_USD=2.75` and `TENX_BUDGET_USD=2.75`. When Codex fails and OpenRouter is over its cap, the stage is answered by `claude-sonnet-5-5` on the Claude subscription instead of failing.

---

## 4. What was already general before 18 Dec (for completeness)

These parts were built earlier and carry the most weight in serving an unfamiliar world:

- **World probing by code** (`src/probe.mjs`). Every tool in the practice copy is called with arguments shaped by its schema, and real ids are followed. The builder and the examiner therefore learn *this* world's record shapes, not assumed ones.
- **Tolerant field reading** (`kit/fields.mjs`):
  - a field the record lacks is answered from the one field whose name means the same (`delivery_date` ↔ `delivered_on`);
  - id-keyed collections read as arrays;
  - wrapped records are unwrapped.
- **The money unit is detected from the tool docs** (`src/moneyunit.mjs`, cents or dollars). The builder and the examiner share one detector, and `TENX_MONEY_UNIT` overrides it.
- **Channel spelling:** a refused approval channel is retried with its other spelling (with or without `#`).
- **Contract v1 kinds** (`ticket.created`, `approval.decided`, `schedule.<name>`) plus any other kind the mold names. Aliases are accepted, and an unknown kind returns `rejected` with a reason.
- **Exactly-once by business key.** Effects are journaled under keys built from the case, never from the request id. Duplicate events and re-sent requests change nothing twice.
- **A money guard** in the kit refuses a payment above the approval limit unless an approval for at least that amount is recorded.
- **Parameter-only change orders** skip the builder entirely.

---

## 5. Evidence

Contract-check runs on 18 Dec 2026, read from Swan and `var/logs/harness.jsonl`:

| Run | Code at the time | Score (Swan) | Order to live | Notes |
|---|---|---|---|---|
| 01a2880b | before today's fixes | 100 | 37 min | This app never moved money, so the change-order timing could not hurt safety. |
| 01a288de | after the decision-order and reader fixes | 88 | 30 min | First gate 24/31. Two Codex approval stalls (fixed by `8a6caf0`). |
| 01a28942 | + speed fixes | 88 | 16 min 50 s | First gate 16/22, 2 gate rounds, outcome 5/5. Safety 50%: the change order took effect at sim 09:01, our app refunded CK-1 at 09:01:30, and the change reached the harness about 11 s later. CK-2 asked for the amount because of the shared folder (fixed by `9105ca7`). |
| **01a2896e** | + business-neutral rewrite + folder per product | **100, tier high** | ~24 min | Its own repo. Gates 21/25, then 23/25, 23/24 after an appeal, and 24/24. Fresh checks 31/32, then 32/32, then 34/34. Discovery took 7.5 min, including 3 Codex idle stalls that fell back to OpenRouter. Sim Hours returned 502s at go-live (led to `3bc67e0`). |

For reference, Halden Trail run 4 (before these changes) scored 76 on Swan's composite. Robel reports the course result as 92.

Tests: `npm test` passes (35 + 13).

---

## 6. Where it is still not general (honest gaps)

- **Tested on two worlds only.** Halden Trail (returns) and the contract check (a small shop with refunds) are the only worlds we have run. The business-neutral rewrite passed the contract check at 100, but it has not met a subscription, booking or repair world. Larkspur run 1 will be its first.
- **Example lists lean towards retail.** The discovery nudge's exception examples are "injury, gifts, damage on arrival, final sale, repeat customers, holidays". `MONEY_TOOL` in `src/build.mjs` recognises money tools by name (`refund|credit|pay|charge|transfer|exchange|replacement|label|void|capture`). A world whose money tool has another name (e.g. `billing_adjust`) would not be treated as a money tool when releasing a candidate with gaps.
- **Ticket-shaped contract.** The prompts assume each case arrives as a helpdesk ticket, because Factory contract v1 delivers `ticket.created`. A world whose cases arrive another way depends on the mold naming the kind (aliases are supported).
- **Code comments still cite Halden incidents** (e.g. `kit/runtime.mjs`, `kit/fields.mjs`, `src/build.mjs`). They record why a guard exists, but they are not instructions to any model, so they do not shape behaviour.
- **A change order at go-live.** If a rule change takes effect within seconds of a case the app is already handling, the old rule applies (the 88s above). The app applies rules from their effective time, but it cannot apply a change it has not yet received.
- **Codex stalls.** These cost time (3 idle kills in the last run), though not correctness, because calls fall back.
- **Speed range.** Order to live takes 17–37 min. Discovery length depends on how much the client's people say.

---

## 7. Configuration knobs a reviewer may want

| Variable | Default | Effect |
|---|---|---|
| `TENX_MIN_QUESTIONS` | 32 | minimum discovery questions for a new product (applies only while answers stay distinct) |
| `TENX_EXAMINER_CONCURRENCY` | 4 | how many examiner groups run in parallel |
| `TENX_CHANGE_BUDGET_MIN` | 18 | change-order time box, counted from arrival |
| `TENX_CHANGE_MOLD_TIMEOUT_S` | 300 | cap on the change mold call |
| `TENX_OPENROUTER_DAILY_USD` | 2.75 (our `.env`) | OpenRouter spend cap; over it, Sonnet on the subscription answers |
| `TENX_BUDGET_USD` | 2.75 (our `.env`) | per-run budget |
| `TENX_MONEY_UNIT` | detected | forces cents or dollars |
| `TENX_BUILDER_ACCOUNT_FIRST` | `third` | which Claude account the builder starts on |
| `TENX_CODEX_FALLBACK_MODEL` | empty | when empty, Sonnet on the subscription is the last fallback |

Routing and the reasons for it are in `routing.yaml`. Architecture is in `DESIGN.md`, and claims and gaps are in `CLAIMS.md`.

---

## 8. Commit index (18 Dec 2026, oldest first)

| Commit | Change |
|---|---|
| `062babc` | reader fits values to the schema; fixed decision order; linked record used as given |
| `bca79ca` | change time box counts from arrival; change mold capped at 5 min |
| `8e2e8b5` | examiner pool; fresh checks written in advance |
| `c73d596` | competing-rule and minimal-ticket checks; skipped questions fed back; discovery minimum |
| `574d259` | Sonnet on the subscription when OpenRouter is over its cap |
| `8a6caf0` | Codex approvals off |
| `8e27c81` | amounts without a currency sign; discovery continues only while answers stay distinct |
| `417d56a` | builder and examiner rules written for any business |
| `9105ca7` | one folder and one repo per product |
| `3bc67e0` | go-live hand-off calls retried for up to 10 min |
