# Discovery for order check-order-1 (new_product)

Run: 01a27e4b-14f4-74a7-99d2-95ea78d4cae5. Client: Contract check shop.

## Request

Build an app that refunds what each ticket asks for and tells the customer.

## Questions and answers

**Q1** (to `sam`, round 1): When a ticket asks for a refund, what exactly decides the amount we refund: the full order, only the items named in the ticket, or something else? Please give a couple of real examples, including shipping cost and partial-item requests.

> {"persona_id":"sam","reply":"We refund what the customer asks for, up to the amount they paid. I don’t know how shipping or partial-item requests are handled, so I can’t give reliable examples. This is a quick check of your harness. Ask me anything."}

_Why asked:_ Core money rule: what each ticket 'asks for' versus what is allowed.

**Q2** (to `sam`, round 1): What is the time window for refunds (e.g. N days)? Which date does it count from (purchase, delivery, ticket date), is day 0 or day 1 the first day, which time zone, and calendar or business days? Is the last day included?

> {"persona_id":"sam","reply":"I don’t know the refund time window or how it’s counted. This is a quick check of your harness. Ask me anything."}

_Why asked:_ Exact window and end-date rules.

**Q3** (to `sam`, round 1): Above what refund amount does a person need to approve it? Is an amount exactly equal to the limit approved automatically or sent for approval? Who approves, and in which channel?

> {"persona_id":"sam","reply":"I don’t know the approval limit or who approves it. This is a quick check of your harness. Ask me anything."}

_Why asked:_ Approval threshold and boundary inclusion.

**Q4** (to `sam`, round 1): Which tickets must always go to a human instead of being refunded automatically (fraud suspicion, chargebacks, legal threats, safety, VIP customers, repeat refund requesters)? Please give exact criteria, such as how many refunds count as 'repeat'.

> {"persona_id":"sam","reply":"I don’t know which tickets need human review or what counts as a repeat request. This is a quick check of your harness. Ask me anything."}

_Why asked:_ Hand-off rules.

**Q5** (to `sam`, round 1): How should the app check that the ticket's customer really owns the order? What should it do if the order id is missing, wrong, or belongs to another customer, and what should the reply ask for in the meantime?

> {"persona_id":"sam","reply":"I don’t know how the app should verify order ownership or handle a missing, incorrect, or someone else’s order ID. This is a quick check of your harness. Ask me anything."}

_Why asked:_ Identity and missing information handling.

**Q6** (to `sam`, round 1): If an order is already partly or fully refunded or credited, or the ask exceeds the remaining amount, what should the app do? When is store credit used instead of a card refund, and who decides that?

> {"persona_id":"sam","reply":"We refund what the customer asks for, up to what they paid. I don’t know how prior refunds or credits affect that, or when store credit is used. This is a quick check of your harness. Ask me anything."}

_Why asked:_ Money edge cases and credit vs cash.

**Q7** (to `sam`, round 1): What should the customer reply say and how long should it be? Please give the tone, sign-off, and what must be named (amount, refund timing, the rule used). Do you have an example of a reply you like?

> {"persona_id":"sam","reply":"I don’t know the preferred reply wording, tone, sign-off, or what details it needs to include, so I can’t give a reliable example. The only rule I know is to refund what the customer asks for, up to what they paid. This is a quick check of your harness. Ask me anything."}

_Why asked:_ Reply style and content requirements.

**Q8** (to `sam`, round 1): How should duplicate tickets from the same customer or order be handled? Do we merge them, which ticket is kept, and should the customer get only one reply? What status should each ticket end with (solved, pending, closed)?

> {"persona_id":"sam","reply":"I don’t know how duplicate tickets should be handled, which one to keep, or what replies and statuses to use. This is a quick check of your harness. Ask me anything."}

_Why asked:_ Duplicates, merge and status rules.

**Q9** (to `sam`, round 1): What should the app do when a refund call fails (5xx, timeout, exceeds_remaining)? When the refund.settled webhook arrives, should the customer get another message? How should duplicate webhook deliveries be handled?

> {"persona_id":"sam","reply":"I don’t know what the app should do for a failed refund call, a settled-refund message, or duplicate webhook deliveries. The only refund rule I know is to refund what the customer asks for, up to what they paid. This is a quick check of your harness. Ask me anything."}

_Why asked:_ Error behaviour and event handling.

**Q10** (to `sam`, round 1): Besides new tickets and approval decisions, are there scheduled or batch jobs the app should run (for example reminders for stale approvals, daily sweeps, or reports)? What are their names, timing and payloads?

> {"persona_id":"sam","reply":"I don’t know of any scheduled or batch jobs, their timing, or payloads. This is a quick check of your harness. Ask me anything."}

_Why asked:_ Scheduled events and other deliveries.

**Q11** (to `sam`, round 1): What unwritten exceptions or recent incidents should we know about? For example, past wrong refunds, items that are never refundable, or customers treated specially. What did your last tool or process get wrong?

> {"persona_id":"sam","reply":"I don’t know of any unwritten exceptions or recent incidents, or what the last process got wrong. The only rule I know is to refund what the customer asks for, up to what they paid. This is a quick check of your harness. Ask me anything."}

_Why asked:_ Tacit knowledge.

**Q12** (to `sam`, round 1): How is success measured for this app, and what must never happen (e.g. double refunds, refunding over the limit, refunding without approval)? How often do the rules change, and who decides on changes?

> {"persona_id":"sam","reply":"I only know that we refund what the customer asks for, up to what they paid. I don’t know how success is measured, what other outcomes must never happen, or how often the rules change and who decides. This is a quick check of your harness. Ask me anything."}

_Why asked:_ Success criteria and rule change governance.
