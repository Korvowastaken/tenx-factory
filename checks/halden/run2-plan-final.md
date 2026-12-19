# After Halden run 2: merged plan (Claude + Sol medium + the 83-point run's notes), 2026-12-16

Done (commits 37ea7a3, 6eb5612 and the one after):
- Builder accounts: second Claude account, then the third, then Sonnet on OpenRouter.
- Act when the rules decide; ask only for a fact no default settles, the message does not state, and that can change the
  decision (Sol). Everyday wording ("never worn", "tags still on") read as the fact; ctx.read before asking.
- Look up ticket and order in code; day count in code; one money call per line with the final total; "more than N";
  credit to the ticket's customer; schedule.* with nothing to do answers handled (the 83-point run's notes).
- Examiner writes real customer wording and mostly no stated remedy, expecting the action where the rules decide.
- Deploys and change orders always use the current kit (Sol and Claude).
- The gate's fake world refuses arguments a tool's schema forbids, like the live world (Sol). The kit retries a refused
  call without its idempotency key.
- Discovery: up to 50 questions, batches of 6, plain keyword questions, "anything about this rule not written down?" per
  rule; suggested questions only for new products, so a change's 6 questions go to the change (Sol caught this).

Pushed back / deferred:
- Sol: discovery as a running fact list with a soft cap. Took the smaller batches and a 50 cap, not the fact list (too big
  for this round).
- Sol: paired old/new change checks and the freshness fix across appeal/retest exits. Deferred again: too large untested.
- Sol: defects (replacement first) and late returns (a real choice) may be policy-correct waiting. Agreed: the guidance only
  forbids asking where a rule decides; those cases stay as the mold says.
