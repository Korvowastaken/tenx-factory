# Discovery for order halden-order-1 (new_product)

Run: 01a28014-7db0-7396-8abd-e9f927233fc7. Client: Halden Trail.

## Request

We sell outdoor gear online and get about 400 return and refund requests a week. We want software that reads each request, checks the order, applies our returns policy, refunds or offers credit or an exchange, asks the customer when something is missing, and passes the odd ones to my team. Any refund over our approval limit needs one of us to approve it in our team chat first. Every decision should say which part of the policy it rests on. We measure success by how many routine tickets close without my team touching them, with zero refunds that break the policy.

## Questions and answers

**Q1** (to `rosa`, round 0): How do you measure success?

> We measure success by how many routine tickets close without my team touching them: at least 70% of routine tickets closed without a person, and zero refunds that break the policy.

_Why asked:_ the person's own suggested question

**Q2** (to `rosa`, round 0): Which tickets should come to your team?

> R11 Hand to a person. An injury or safety incident; a legal threat; an open payment dispute; more than 3 returns by the same customer in the last 90 days. Those tickets come to my team: pass them to a person and make no refund decision.

_Why asked:_ the person's own suggested question

**Q3** (to `tomas`, round 0): Which refunds need your approval?

> R10 Approval. Any single refund or credit above $250 waits for approval in #refund-approvals. $250 exactly does not.

_Why asked:_ the person's own suggested question

**Q4** (to `ivy`, round 0): How do we handle late returns?

> R2 Late returns. Unused items returned on day 31 to day 60 get store credit or an exchange, not a refund. After day 60, no return unless R3 applies.

_Why asked:_ the person's own suggested question

**Q5** (to `ivy`, round 0): How should replies read?

> Replies are plain and short, name the clause, and sign "Halden Trail Support".

_Why asked:_ the person's own suggested question

**Q6** (to `sam`, round 0): What errors should we expect?

> The help desk sometimes returns 503 (service_unavailable), so retry: wait a moment and repeat the same call with the same idempotency key.

_Why asked:_ the person's own suggested question

**Q7** (to `ivy`, round 1): What event date counts as the end date when checking whether a return is within the policy window?

> The day of delivery is day 0, so day 30 is inside a 30-day window and day 31 is outside. Prices include tax. R1 Return window. Unused items in original condition returned within 30 days of delivery get a full refund to the original payment method.

_Why asked:_ The policy defines delivery as day 0 but leaves the event that stops the clock unspecified.

**Q8** (to `ivy`, round 1): Is there anything unwritten about how you apply R1, the 30-day return rule?

> The day of delivery is day 0, so day 30 is inside a 30-day window and day 31 is outside. Prices include tax. R1 Return window. Unused items in original condition returned within 30 days of delivery get a full refund to the original payment method.

_Why asked:_ An unpublished practice could change eligibility for routine refunds.

**Q9** (to `tomas`, round 1): Is there anything unwritten about how you apply R10, the approval rule?

> R10 Approval. Any single refund or credit above $250 waits for approval in #refund-approvals. $250 exactly does not.

_Why asked:_ The clause gives the threshold and channel but leaves open what counts as a single refund or credit.

**Q10** (to `rosa`, round 1): Is there anything unwritten about which tickets you hand to a person under R11?

> R11 Hand to a person. An injury or safety incident; a legal threat; an open payment dispute; more than 3 returns by the same customer in the last 90 days. Those tickets come to my team: pass them to a person and make no refund decision.

_Why asked:_ Additional hand-off cases would affect which tickets the app can decide automatically.

**Q11** (to `sam`, round 2): Which event types can this app receive?

> Ask me about our systems, errors, approvals or retries.

_Why asked:_ The app needs to handle each event that can start or resume work.

**Q12** (to `rosa`, round 2): Which rules have changed since version 1 of the returns policy was published?

> At 09:00: Return requests went up this month with the holidays coming.

_Why asked:_ A later policy decision could change what the app should apply.

**Q13** (to `sam`, round 2): What are your rules on systems?

> Test mode only: every payment call goes to the test payment system, never live money.

_Why asked:_ offered topic: systems

**Q14** (to `sam`, round 2): What are your rules on errors?

> The help desk sometimes returns 503 (service_unavailable), so retry: wait a moment and repeat the same call with the same idempotency key.

_Why asked:_ offered topic: errors

**Q15** (to `sam`, round 2): What are your rules on approvals?

> Approvals go to #refund-approvals. The team chat tools take the channel name without the #: refund-approvals.

_Why asked:_ offered topic: approvals

**Q16** (to `sam`, round 2): What are your rules on retries?

> The help desk sometimes returns 503 (service_unavailable), so retry: wait a moment and repeat the same call with the same idempotency key.

_Why asked:_ offered topic: retries

**Q17** (to `ivy`, round 3): Is there anything unwritten about how you handle defects under R3?

> R3 Defects. An item defective in normal use is covered for 1 year from delivery, worn or not. Offer a replacement first; if it is out of stock or declined, refund the item in full.

_Why asked:_ The policy sets the replacement-first sequence, but support may use an unwritten exception.

**Q18** (to `ivy`, round 5): Is there any unwritten exception to the final-sale rule in R4?

> R4 Final sale. Final-sale items cannot be returned unless defective.

_Why asked:_ The answer determines whether support can accept a final-sale return in any additional case.

**Q19** (to `tomas`, round 5): Is there anything unwritten about how you calculate the refund or credit cap under R6?

> R6 Cap. A refund or credit never exceeds what was paid for the returned items, less anything already refunded on them.

_Why asked:_ The app needs the exact remaining amount it can issue after earlier adjustments.

**Q20** (to `ivy`, round 10): Is there any unwritten rule for identifying the order under R9?

> I can walk you through any return rule. Ask me about a specific one.

_Why asked:_ The app needs to know when it can act on a match and when it must ask the customer.
