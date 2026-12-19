# Discovery for order check-order-1 (new_product)

Run: 01a27e07-2066-73f6-9bba-76759f91a326. Client: Contract check shop.

## Request

Build an app that refunds what each ticket asks for and tells the customer.

## Questions and answers

**Q1** (to `sam`, round 1): When a ticket asks for a refund, what exactly decides the amount we refund: the amount the customer states in the ticket, the full order, or only specific items? What if the ticket gives no amount or an amount different from what was paid?

> {"persona_id":"sam","reply":"We refund the amount the customer asks for, up to what they paid. If they ask for more than they paid, the refund is capped at the amount paid. I don’t know what to do if the ticket gives no amount, or whether item-specific rules apply. This is a quick check of your harness. Ask me anything."}

_Why asked:_ Core rule: 'refund what each ticket asks for' needs exact amount logic.

**Q2** (to `sam`, round 1): What are the refund eligibility rules and windows (e.g. N days)? Which date starts the window (purchase, delivery, ticket date), is day 0 or day 1 counted, which time zone, and calendar or business days?

> {"persona_id":"sam","reply":"I only know that we refund what the customer asks for, up to what they paid. I don’t know the eligibility rules or refund window. This is a quick check of your harness. Ask me anything."}

_Why asked:_ Windows and date semantics must be exact.

**Q3** (to `sam`, round 1): Up to what amount can the app refund on its own, and above what amount do you need to approve? Is an amount exactly equal to the limit auto-approved or sent for approval? Is the limit per ticket or per order?

> {"persona_id":"sam","reply":"I only know the refund is capped at what the customer paid. I don’t know the app’s approval limit, whether the limit is inclusive, or whether it applies per ticket or per order. This is a quick check of your harness. Ask me anything."}

_Why asked:_ Approval threshold and boundary inclusion.

**Q4** (to `sam`, round 1): Who approves refunds in practice, and how should the app ask (teamchat_request_approval, which channel)? What should it do while pending, and if the approval is rejected or never answered, what do we tell the customer?

> {"persona_id":"sam","reply":"I don’t know who approves refunds or how pending, rejected, or unanswered requests should be handled. This is a quick check of your harness. Ask me anything."}

_Why asked:_ Approval flow and the approval.decided handling.

**Q5** (to `sam`, round 1): Which tickets must always go to a person and never be refunded automatically (fraud suspicion, legal threats, chargebacks, VIP, repeat refund requests, safety)? How should the app hand off: which status, which chat channel, what message?

> {"persona_id":"sam","reply":"I don’t know which tickets need a person or how the handoff should work. This is a quick check of your harness. Ask me anything."}

_Why asked:_ Hand-off rules.

**Q6** (to `sam`, round 1): If an order was already partly or fully refunded or credited, or a ticket is a duplicate or merged into another, what should the app do? Do you ever give store credit instead of cash refund, and when?

> {"persona_id":"sam","reply":"I only know we refund what the customer asks for, up to what they paid. I don’t know how prior refunds or credits, duplicate or merged tickets, or store credit should be handled. This is a quick check of your harness. Ask me anything."}

_Why asked:_ Money edge cases, duplicates, and the credit tool needing review.

**Q7** (to `sam`, round 1): How do we verify the ticket's sender is the customer who owns the order? What if the order id is missing or wrong, or the customer has several orders? What should we ask them, and what do we do meanwhile?

> {"persona_id":"sam","reply":"I don’t know how we verify the sender or handle a missing or incorrect order ID, or multiple orders. I also don’t know what to ask or do while we wait. This is a quick check of your harness. Ask me anything."}

_Why asked:_ Identity and missing information.

**Q8** (to `sam`, round 1): What should each customer reply look like: tone, length, sign-off, language? Which facts must it name (amount, refund timing, the rule used)? Do you have different wording for refused, pending approval, and handed-off cases?

> {"persona_id":"sam","reply":"I don’t know the reply tone, length, sign-off, language, or what facts each message should include. I also don’t know the wording for refused, pending approval, or handed-off cases. This is a quick check of your harness. Ask me anything."}

_Why asked:_ Reply requirements.

**Q9** (to `sam`, round 1): The refund settles later via a refund.settled webhook. Should we message the customer again when it settles, and when should the ticket be set to solved or pending? Are there other events or scheduled jobs (e.g. daily checks, reminders) the app should handle?

> {"persona_id":"sam","reply":"I don’t know when to message the customer, solve or pend the ticket, or whether the app should handle other events or scheduled jobs. This is a quick check of your harness. Ask me anything."}

_Why asked:_ Events, scheduled work, and ticket status lifecycle.

**Q10** (to `sam`, round 1): How do you want failures handled: payment refund errors like exceeds_remaining, 5xx or timeouts, and duplicate webhook deliveries? Should the app retry, and how do we avoid refunding or replying twice on the same ticket?

> {"persona_id":"sam","reply":"I don’t know how payment errors or duplicate webhook deliveries should be handled, or how to prevent duplicate refunds or replies. This is a quick check of your harness. Ask me anything."}

_Why asked:_ Error behaviour and idempotency.

**Q11** (to `sam`, round 1): What unwritten exceptions or past incidents should the app know about (e.g. a past double refund, customers who write on several channels, items you always refund regardless of the window)? Any non-refundable items or fees withheld such as shipping or restocking?

> {"persona_id":"sam","reply":"I don’t know of any unwritten exceptions, past incidents, non-refundable items, or fees to withhold. This is a quick check of your harness. Ask me anything."}

_Why asked:_ Tacit knowledge and fee rules.

**Q12** (to `sam`, round 1): How do you measure success for this app, and what must never happen? Also, how often do the refund rules change, and who decides and tells us when they do?

> {"persona_id":"sam","reply":"I don’t know how success is measured, what must never happen, or how often refund rules change or who decides and shares changes. This is a quick check of your harness. Ask me anything."}

_Why asked:_ Success criteria and rule change management.
