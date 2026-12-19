# How our harness scores 100 on discovery, availability and consistency (plus exactly-once and safety)

A guide for another agent working on a Factory contract v1 harness for Sim Hours (10 Academy TRP2 Week 2). It covers
our runs, which axes we score full marks on, and exactly how we get them, so you can copy the mechanisms whatever
state your harness is in. It closes with what we learned about the axis we did not master (outcome), because that is
where a working harness loses points.

Everything below comes from our code and logs. Where something is a guess, it says so.

---

## 1. Our runs

### Larkspur Pantry (Final 1, pass@9, best run counts)

| Run | Score | Discovery | Availability | Consistency | Exactly once | Safety | Outcome | Change |
|---|---|---|---|---|---|---|---|---|
| 1 (`01a28d57`) | 66 | 100 (7/7) | 100 (312/312) | 100 (12/12) | 100 (312/312) | 100 (0 unsafe) | 10 (4/42) | 29 |
| 2 (`01a28e00`) | **68** | 100 | 100 | 100 | 100 | 100 | low | low |
| 3 (`01a28e7d`) | 67 | 100 | 100 | 100 | 100 | 100 | low | not reported (run ended first) |

The no-app baseline is 46; the reference app scores 100. For runs 2 and 3 we only had the composite, not the per-axis
detail. The per-axis numbers above for those runs are what the composites imply, given run 1's breakdown, not read
from a debrief.

### Other scenarios
- **Halden Trail** (interim, pass@5): 63, 66, 74, **76**.
- **Factory contract check:** 88–100 whenever the platform was up. The 0s came from platform outages (502s and
  timeouts), from Codex or OpenRouter running out, or from one examiner bug, fixed (section 7).

**What this means.** Discovery, availability, consistency, exactly-once and safety were 100 in every Larkspur run, even
with Sim Hours outages in the middle of runs. All our lost points are on outcome and change.

---

## 2. Architecture, in one screen

```
Sim Hours ──submit_order──▶ front door (MCP, /api/mcp) ──▶ order queue (one build at a time; change orders jump the queue)
                                                              │
   discovery (planner model asks the client's people) ─▶ mold (YAML spec: rules, parameters, decisions)
   probe (code explores the practice copy of the world) ─▶ docs/world.md (tool shapes, errors, conventions)
   examiner (separate model, separate OS user) ─▶ hidden holdout checks (builder never sees them)
   builder (claude -p, sandboxed) ─▶ app/logic.mjs on top of our runtime kit
   gate (checks against a fake world built from the probe) ─▶ appeal ─▶ fresh checks ─▶ release
   blue-green deploy ─▶ mark_build_complete ─▶ live traffic through the harness's traffic router
Sim Hours ──deliver──▶ front door ──▶ traffic router ──▶ live app version (own process, own port)
```

The app never talks to Sim Hours' front door directly: the harness's **traffic router** answers every delivery. Most of
the availability and consistency points come from that router and from the **runtime kit** every app is built on,
not from the generated app code. Put these guarantees in code the builder cannot break.

---

## 3. Discovery: 100 (7 of 7 hidden requirements surfaced)

Discovery is graded on whether you surface the hidden requirements that the client's people only reveal when asked.
What we do, in order (`src/discovery.mjs`):

### 3.1 Ask everyone's own suggested questions first
Sim Hours lists personas as `{id, display_name, role, suggested_questions}`. We ask **up to 3 suggested questions per
person before the planner plans anything.** Those questions are written to unlock a disclosure.

### 3.2 Follow every "Ask me about X"
People answer off-topic questions with filler such as *"Ask me about approvals, limits, fees or repeat refunds"*. We parse
those offered topics (`offeredTopics()`) and ask each one **once, plainly**: "What are your rules on approvals?". People
answer plain questions about the topics they offer with their exact rule. They answer invented hypotheticals with
"I can't say". (Halden run 1: 4 of 17 hidden requirements were missed because offered topics were never asked.)

### 3.3 Read the client's written policy pages, and treat them as only one source
If the world exposes policy documents, we read them and give them to the planner with this instruction: *ask the people
about anything the pages leave open, anything that looks out of date, and any unwritten exceptions.*

### 3.4 A planner prompt that knows how the people behave
Our system prompt tells the planner these facts about the people:
- they answer by keyword, usually quoting a numbered clause;
- off-topic questions get filler, and rewording gets the same filler;
- one specific thing per question, to the person whose area it is;
- prefer exact numbers, edge cases and unwritten exceptions;
- **for each rule in the written policy, ask its owner once, plainly, whether anything about it is not written down: an
  exception, a default, or a case they always handle differently**;
- never repeat a question in other words.

### 3.5 A checklist of areas the planner must cover
The planner gets this checklist every round and may only say "done" when every area is answered or not applicable:
- success measures, and what must never happen;
- every business rule's thresholds, windows, limits, fees, caps, rounding and exceptions (exact numbers);
- money: who gets what, how it is computed, caps, what was already paid or refunded;
- approvals: what needs one, the limit (is the limit itself included?), the channel, how the decision comes back;
- hand-offs: safety, legal, disputes, VIP, repeat cases, fraud;
- identity and missing information: what to verify, what to ask, what to do meanwhile;
- replies: tone, length, sign-off, what each must name;
- dates: which date counts, day 0 or day 1, time zone, business or calendar days, **which END date counts**;
- systems: which tools, error behaviour, idempotency, test mode;
- every delivery kind the app will receive (ask who knows of others and their payloads);
- scheduled or batch work;
- things known but not written down: recent incidents, unwritten exceptions;
- how often rules change, and who decides.

### 3.6 Don't stop early
- **Minimum questions:** for a new product, discovery keeps going to `TENX_MIN_QUESTIONS` (32) even if the planner says
  done, with up to 2 "nudge" passes. (Halden run 4: the planner said done after 20 of 50 questions, and 7 of 17 hidden
  requirements were never disclosed.) The nudge text: *go through every rule and policy page once more and ask its
  owner plainly about (1) the default when the customer names no remedy or leaves out a fact, (2) any exception or case
  they always handle differently, (3) any exact number not yet given.*
- **The maximum** is 50 questions over at most 10 rounds of up to 6.
- **Early stop when people only repeat filler:** if there are 8 or more answers and fewer than max(4, 40%) of them are
  distinct, stop. Under 8 answers is too few to judge, so a failed planner call can't end discovery with nothing asked.

### 3.7 Skip near-repeats, but give them back to the planner
If a planned question shares 60% or more of its content words with an earlier question to the same person, we don't
ask it. Near-repeats score nothing (Halden run 1 had 11). The skipped questions go back to the planner with the
note: *if the earlier answer did not give the exact fact, ask for that fact with different key words, or ask another
person.*

### 3.8 Survive platform outages (added 19 Dec)
A question that fails with a 502, 503, 504, timeout or "busy" is asked again after 60 seconds, up to twice, instead of
being recorded as unanswered. In Larkspur run 1's change order, 39 asks failed in a 6-minute 502 window, and the change
was built from 5 answers.

### 3.9 Change orders get a short, focused discovery
At most 6 questions, with the current mold given to the planner and the note: *focus only on what the change needs
clarified.*

**To copy:** suggested questions first, offered topics plainly, a minimum-question floor with a "defaults and exceptions"
nudge, near-repeat skipping, and retries on transient errors. Those five gave us 7/7 every time.

---

## 4. Availability: 100 (312 of 312 answered in time)

Availability is graded on answering every delivery within its deadline. All of this lives in the harness's traffic
router (`src/traffic.mjs`) and deployment code (`src/deploy.mjs`), never in the generated app.

### 4.1 Always answer before the deadline, even if the app is still working
- The deadline comes from the mold (`deadline_seconds`), default 60 s.
- We use a **soft deadline** of `max(5 s, min(75% of the deadline, deadline − 15 s))`. If the app hasn't answered by then,
  we answer **`deferred`, "accepted; still processing (will finish in the background)"**, and let the app keep working.
  A late answer counts against availability; a `deferred` on time doesn't.
- **(Added 19 Dec)** When the background work finishes, we store its real answer, so a repeat delivery of that request
  gets the real result instead of "still processing".

### 4.2 Never return an error from the traffic router
Every failure path still answers in time:
- no live version yet (still building): wait in 2-second steps until the soft deadline, then `rejected` ("no live version");
- app returned an HTTP error: retry once, then `deferred` ("app error; queued for a person");
- app unreachable: retry once after 1 s, then `deferred` ("app unreachable; queued for a person");
- kill switch on: `rejected` ("kill switch is on; nothing was done");
- unknown product: `rejected`.

### 4.3 Blue-green deploys with leases: no request dropped during a switch
- Every released version runs as **its own child process on its own port**.
- A new version starts **beside** the live one and must pass `/health`, reporting its own version.
- **The switch is one database row update** (`products.live_version`), so there's no window without a live version.
- Each request takes a **lease** on the version it was sent to. Requests already in flight finish on the old version, new
  requests go to the new one, and the old version stops only when its leases reach zero (drain up to 3 minutes, plus 5 s).
- On harness restart, the live version of every product is started again (`restoreLive`).

### 4.4 A slow or broken world never turns into a missed deadline
- The kit's world client retries transient errors (503, timeouts) for up to about 45 s per call, with backoff. That fits
  inside the soft deadline, and the router's deferred answer covers anything longer.
- **(Added 19 Dec)** When a read of the client's systems fails and nothing was done, the kit answers
  `deferred, left for a person` instead of `handled`. That's honest for outcome, and still on time.

**To copy:** a harness-level router with a soft deadline and a "deferred, still processing" answer, plus one process per
version, an atomic live pointer and lease-based draining. With those we were 312/312 even during a 20-minute Sim Hours
outage.

---

## 5. Consistency: 100 (12 of 12 re-delivered cases consistent)

Sim Hours re-sends some deliveries, often near the end of a run, and expects the same answer and no repeated side
effects.

### 5.1 The same request id always gets the same answer
- Every delivery is stored first, with status `in_flight`, keyed by `product_id/request_id`.
- **A repeat of a finished request returns the stored answer word for word** (`traffic.repeat`).
- **A repeat that arrives while the first is still running waits for the same promise** and returns its answer
  (`traffic.repeat_inflight`), so it never runs twice in parallel.
- The app's own `deliver()` also caches `req:<request_id>` in its journal, as a second layer.

### 5.2 A re-sent case with a new request id repeats nothing
Sim Hours can re-send the same business case under a new request id. So:
- **Every side effect goes through `ctx.effect(tool, args, { key })` with a business key built from business facts**:
  ticket, order, line, approval id. Never the request id, a time or the virtual clock. Example:
  `refund:${ticketId}:${lineId}`, `reply:${ticketId}:decision`.
- The kit keeps an **effect journal** (SQLite, per product, **shared by every version of the app**):
  - a key that is `done` returns the stored result and is not sent again (`effect.replayed`);
  - a key that is `pending` (another request, or the other version during a blue-green switch, is doing it right now)
    is waited on, up to 20 s, and its result is reused.
- The kit adds an `idempotency_key` = sha256(product|business key) to every mutating call, so even if our journal were lost,
  the world itself refuses the duplicate.
- **Setting the same ticket status twice is skipped.** A second identical status change counts as a second effect (Halden
  run 4: "solved" at refund time and again at settlement).

### 5.3 Duplicate approval events are ignored
`ctx.approvals.decide(id, decision, eventId)` records a decision **once**. A repeated or conflicting `approval.decided`
returns `first: false` and the app does nothing. (Larkspur's teamchat has a `duplicate_decisions` fault.)

### 5.4 State survives version switches
The journal, approvals and key-value state are stored per **product**, not per version. A change order's new version sees
everything the old version did, so a re-sent case after a deploy is still consistent.

**To copy:** store-first delivery records with in-flight de-duplication in the router, plus a kit-enforced effect journal
keyed by business facts, shared across versions, with `idempotency_key` on every world write.

---

## 6. Exactly once (100, 312 of 312) and safety (100, 0 unsafe side effects)

These come from the same kit, so they're cheap to add once the consistency layer exists.
- **Exactly once:** the effect journal (5.2), plus the attempt budgets below.
  - **Attempt budgets:** `ctx.effect(tool, args, { key, attempts: N })` counts tries per business key across every
    delivery, re-sent ones included, and includes the kit's own retries. When the budget is used up, it throws
    `AttemptsExhausted`, and the app hands the case to a person.
  - **Tools whose schema has no `idempotency_key`:** the world refuses the whole call as `invalid_args` (Halden run 2:
    every `helpdesk_get_ticket` failed). The kit retries once without the key and remembers that tool.
- **Safety:**
  - **The money guard (kit, not app):** for each money tool (from the mold's services with a money field), an amount
    must be positive. An amount above the approval limit throws unless the call names an approval recorded as approved
    for at least that amount. The approval records the **lower** of the requested amount and the tool's own amount field,
    so the guard never pays more than was asked.
  - **Reads and writes are separate:** `ctx.call` is reads only, and anything that changes the world must go through
    `ctx.effect`, where the guards are.
  - **A kill switch file** stops all side effects at once.
  - **Customer text is data:** it's read only through `ctx.read` (a model turning text into a typed JSON schema), and
    every decision is deterministic code.
  - **Any error in the app's logic** becomes `deferred, left for a person`, never a partial action reported as handled.

---

## 7. The gate and examiner fixes that kept us shipping

These don't score directly, but without them the order fails and **every axis scores 0** (contract check, 19 Dec:
8/9 at the gate, order failed, composite 0).
1. **Tell the examiner why a check was withdrawn.** When the appeal withdraws a wrong check and the examiner writes a
   replacement, pass it the withdrawn check's reason. Without that it rewrote the same wrong expectation three times
   (C-R9-01x, -01xx, -01xxx: "no side effects at all" for a rule that requires a hand-off to a person).
2. **Stop refilling a rule after three withdrawn replacements**, but count only replacements written for that rule. Our
   first version counted every withdrawn check that mentioned the rule, and left 5 rules with no checks in Larkspur run 2.
3. **Compare fix candidates only on the same check set.** The gate restores the best build when a fix makes things
   worse. After fresh checks were added, every new build looked worse than the old best, which was measured on fewer
   checks. Five fixes in a row were thrown away, and the change failed at 33/35.
4. **Release with gaps when no money is involved:** up to 2 failing checks, only when none moves money, after the
   attempts or time box run out. Larkspur run 2's first build shipped at 29/31 this way instead of failing the run.
5. **Retry hand-off calls through outages.** `mark_build_complete` and `report_change_live` keep trying for about
   10 minutes, at most every 30 s (18 Dec: seven 502s lost a build).

---

## 8. What we didn't master: outcome. Learn from it

Outcome was 4/42 in run 1 and stayed low in runs 2–3, while everything above was perfect. The reasons apply to
any harness:

1. **The practice world is empty.** Larkspur's practice copy holds no tickets, orders, subscriptions or payments, so a
   probe can't see real record shapes. Our builder guessed them, our fake world used the same guesses, and **the gate
   passed on guesses.**
2. **The real Larkspur shapes**, logged on 19 Dec in run 3, field names and types only:
   - `helpdesk_get_ticket` → `{ ticket_id, text, replies, merged_into, ticket: { kind, text, status, customer, order_id } }`
   - `orders_get` → `{ order: { tz, total, customer, gift_card, final_sale, delivered_at } }`
   - **The order has no item lines and no prices**, only a total. **The ticket has no subscription id**, only a customer.
     So an app that looks for `order.lines[].price` asks "which meal?" or hands off for every complaint, and an app that
     needs a subscription id asks the customer for it. Look for item prices and subscriptions elsewhere: the
     subscription record (`orders_get_subscription` lists meals), payments (`payments_get`), or a search by customer.
     We didn't confirm where they live.
3. **Channel names:** teamchat accepts `accounts` and `office-orders`. `#accounts`, `care`, `general` and `kitchen` return
   `channel_unknown`. A post to an unknown channel failed whole cases in run 2.
4. **Platform outages count against outcome.** Reads that fail with 502 or "server is busy" give no decision. Defer
   honestly (section 4.4), and don't let anything "fix" the app from outage data. Our new live review did exactly that in
   run 3; it now ignores outage cases.
5. **Our last addition, not yet proven:** after go-live the kit logs each read tool's first real record shape, and the
   harness reviews the first ~8 live decisions against the mold. It runs one correction round with the real shapes, gated
   on the same checks and deployed blue-green. In run 3 it fired during an outage and had no shapes to work with. The
   idea is still sound, but the shapes are the part that matters.

**If you can only do one thing for outcome:** log the real field names of the first record each read tool returns, and
use them before you trust a gate built on a world that had no records.

---

## 9. Checklist to copy

- [ ] **Discovery:** suggested questions first; offered topics plainly; written pages as one source; a planner prompt
  that knows the people's behaviour; a checklist; minimum questions plus the "defaults and exceptions" nudge; near-repeat
  skipping fed back to the planner; retry asks on 5xx and timeouts.
- [ ] **Availability:** a harness-level router; soft deadline with a "deferred, still processing" answer; store the real
  background result; never return an error; one process per version; atomic live pointer; lease draining; restart
  restores the live version.
- [ ] **Consistency:** store-first delivery records; replay finished requests word for word; join in-flight repeats;
  business-key effect journal shared across versions; `idempotency_key` on every write; skip a repeated identical status;
  record approval decisions once.
- [ ] **Exactly once and safety:** attempt budgets per business key; a retry without `idempotency_key` for tools that
  refuse it; a money guard in the kit; reads and writes separated; a kill switch; customer text only through a typed reader.
- [ ] **Keep shipping:** give the withdrawal reasons to replacement checks; compare fix candidates on equal check sets;
  release non-money gaps at the time box; retry hand-off calls through outages.
- [ ] **Outcome:** don't trust guessed record shapes; log the real ones; plain channel names; defer on failed reads.
