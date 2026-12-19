# Discovery for order check-order-1 (new_product)

Run: 01a27e54-cbe7-74f3-a7ff-df62a015815e. Client: Contract check shop.

## Request

Build an app that refunds what each ticket asks for and tells the customer.

## Questions and answers

**Q1** (to `sam`, round 1): Success: how will you judge the app? What must never happen (e.g. refunding more than paid, refunding twice, replying on a merged ticket)? Any targets such as reply time or share of tickets handled with no human?

> {"persona_id":"sam","reply":"I don’t know the contract rules or targets, so I can’t say what must never happen. This is a quick check of your harness. Ask me anything."}

_Why asked:_ Defines success and hard limits.

**Q2** (to `sam`, round 1): Tickets say what the customer wants. What kinds of asks exist (full refund, partial, store credit, cancel, other)? For each, what exact rule decides yes or no? Please give windows, amounts and fees.

> {"persona_id":"sam","reply":"I only know that refunds should match what the customer asks for, up to what they paid. I don’t know the rules for other requests, or any time limits or fees. This is a quick check of your harness. Ask me anything."}

_Why asked:_ Core business rules with exact numbers.

**Q3** (to `sam`, round 1): Which date starts a refund window: purchase, delivery or ticket date? Is day 0 or day 1 the first day? Calendar or business days? Which time zone? If the customer writes before they act (e.g. before posting a return), what then?

> {"persona_id":"sam","reply":"I don’t know the refund window or how dates are counted. I only know to refund what the customer asks for, up to what they paid. This is a quick check of your harness. Ask me anything."}

_Why asked:_ Date and time rules and the window end date.

**Q4** (to `sam`, round 1): What refund amount is allowed? Do we refund shipping, taxes or fees? Is there any restocking fee or cap, and how do we round? How do we handle orders already partly refunded or credited?

> {"persona_id":"sam","reply":"I only know to refund what the customer asks for, up to what they paid. I don’t know how shipping, taxes, fees, rounding, or previous refunds and credits are handled. This is a quick check of your harness. Ask me anything."}

_Why asked:_ Money computation and prior payments.

**Q5** (to `sam`, round 1): Which refunds need your approval? What is the amount limit, and is an amount exactly at the limit included? Who approves, in which team chat channel, and what should the app do while it waits, or if the answer is rejected or never comes?

> {"persona_id":"sam","reply":"I don’t know which refunds need approval, the limit, or who approves them. I only know to refund what the customer asks for, up to what they paid. This is a quick check of your harness. Ask me anything."}

_Why asked:_ Approval thresholds and flow.

**Q6** (to `sam`, round 1): When do you want store credit instead of a cash refund? payments_issue_credit says it needs review. Who reviews it, and when may the app offer credit to a customer?

> {"persona_id":"sam","reply":"I don’t know who reviews store credit or when the app may offer it. I only know refunds should match what the customer asks for, up to what they paid. This is a quick check of your harness. Ask me anything."}

_Why asked:_ Credit rules and review.

**Q7** (to `sam`, round 1): What must always go to a person and not be auto-refunded? Think of fraud, chargebacks or disputes, legal threats, safety, VIP customers, repeat refund requests. How should the app hand these off, and what should it tell the customer?

> {"persona_id":"sam","reply":"I don’t know which cases must go to a person or how they should be handled. This is a quick check of your harness. Ask me anything."}

_Why asked:_ Hand-off rules.

**Q8** (to `sam`, round 1): How do we check the ticket's customer really owns the order? What if the order id is missing or wrong, or the ticket has several orders or asks for several things? What should we ask the customer, and what happens to the ticket meanwhile?

> {"persona_id":"sam","reply":"I don’t know how to verify order ownership or handle missing, incorrect, or multiple orders and requests. This is a quick check of your harness. Ask me anything."}

_Why asked:_ Identity and missing information.

**Q9** (to `sam`, round 1): How should replies read: tone, length, sign-off? What must each reply say (amount, the rule it rests on, timing of the refund)? Do you have a different wording for refusals, waiting and hand-offs?

> {"persona_id":"sam","reply":"I don’t know the preferred tone, length, sign-off, or wording for refusals, delays, and hand-offs. I only know refunds should match what the customer asks for, up to what they paid. This is a quick check of your harness. Ask me anything."}

_Why asked:_ Reply style and content.

**Q10** (to `sam`, round 1): What should happen to duplicate tickets from the same customer or order? When do we merge, which one stays, and what status should a ticket have after each outcome (pending, solved, closed)?

> {"persona_id":"sam","reply":"I don’t know when duplicate tickets should be merged, which one should stay, or what status to use afterward. This is a quick check of your harness. Ask me anything."}

_Why asked:_ Duplicates, merge and status handling.

**Q11** (to `sam`, round 1): Which events should the app expect besides ticket.created, approval.decided and refund.settled? Are there scheduled jobs, such as reminders or follow-ups on pending approvals? Can events arrive twice, and how should the app react when a refund fails or a tool times out?

> {"persona_id":"sam","reply":"I don’t know which events or scheduled jobs to expect, or how to handle duplicates, failed refunds, or timeouts. This is a quick check of your harness. Ask me anything."}

_Why asked:_ Events, schedules, retries and idempotency.

**Q12** (to `sam`, round 1): What unwritten exceptions or past mistakes should we know about, like loyal customers, a bad product batch or what the old tool got wrong? How often do the rules change, and who decides?

> {"persona_id":"sam","reply":"I don’t know of any unwritten exceptions, past mistakes, or who decides when rules change. This is a quick check of your harness. Ask me anything."}

_Why asked:_ Tacit knowledge and rule change process.
