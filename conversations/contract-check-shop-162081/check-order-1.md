# Discovery for order check-order-1 (new_product)

Run: 01a28ddb-536c-74b1-a357-17ba41c7221b. Client: Contract check shop.

## Request

Build an app that refunds what each ticket asks for and tells the customer.

## Questions and answers

**Q1** (to `sam`, round 1): What is the exact written refund policy?

> Refund what the customer asks for, up to what they paid.

_Why asked:_ Establish the authoritative business rules.

**Q2** (to `sam`, round 1): What is the exact rule for calculating refund amounts?

> Refund what the customer asks for, up to what they paid.

_Why asked:_ Determine how much money to refund.

**Q3** (to `sam`, round 1): What is the exact rule for handling duplicate tickets?

> This is a quick check of your harness. Ask me anything.

_Why asked:_ Prevent duplicate refunds.

**Q4** (to `sam`, round 1): What is the exact rule for replying to customers?

> This is a quick check of your harness. Ask me anything.

_Why asked:_ Establish customer communication requirements.

**Q5** (to `sam`, round 1): What must the app never do?

> This is a quick check of your harness. Ask me anything.

_Why asked:_ Identify critical failure conditions.

**Q6** (to `sam`, round 2): Are there any unwritten exceptions to the refund policy?

> Refund what the customer asks for, up to what they paid.

_Why asked:_ Identify exceptions to the written rule.

**Q7** (to `sam`, round 2): How do previous refunds affect the maximum refundable amount?

> Refund what the customer asks for, up to what they paid.

_Why asked:_ Prevent cumulative over-refunding.

**Q8** (to `sam`, round 2): At what amount, if any, is human approval required before issuing a refund?

> Refund what the customer asks for, up to what they paid.

_Why asked:_ Establish the approval threshold.

**Q9** (to `sam`, round 2): What should happen when a customer requests a refund without specifying an amount?

> Refund what the customer asks for, up to what they paid.

_Why asked:_ Determine the default refund amount.

**Q10** (to `sam`, round 2): What customer identity checks are required before issuing a refund?

> Refund what the customer asks for, up to what they paid.

_Why asked:_ Establish verification requirements.

**Q11** (to `sam`, round 2): At what stage of refund processing should the customer be notified?

> Refund what the customer asks for, up to what they paid.

_Why asked:_ Establish notification timing.

**Q12** (to `sam`, round 3): Which webhook event types must the app handle?

> This is a quick check of your harness. Ask me anything.

_Why asked:_ Determine required event handlers.

**Q13** (to `sam`, round 3): What should the app do when a payment request times out?

> This is a quick check of your harness. Ask me anything.

_Why asked:_ Prevent duplicate payments.

**Q14** (to `sam`, round 3): Which cases must be handed off to a person?

> This is a quick check of your harness. Ask me anything.

_Why asked:_ Identify manual handling requirements.

**Q15** (to `sam`, round 3): What status should a ticket have after payment settles?

> This is a quick check of your harness. Ask me anything.

_Why asked:_ Establish the ticket lifecycle.

**Q16** (to `sam`, round 3): What scheduled jobs must the app perform?

> This is a quick check of your harness. Ask me anything.

_Why asked:_ Identify background work.

**Q17** (to `sam`, round 3): What is the target time for resolving a ticket?

> This is a quick check of your harness. Ask me anything.

_Why asked:_ Establish a measurable success criterion.

**Q18** (to `sam`, round 4): What is the exact deadline, if any, for requesting a refund?

> Refund what the customer asks for, up to what they paid.

_Why asked:_ Establish eligibility windows.

**Q19** (to `sam`, round 4): What fields are included in a ticket.created event?

> This is a quick check of your harness. Ask me anything.

_Why asked:_ Establish the incoming event payload.

**Q20** (to `sam`, round 4): What idempotency key should payment operations use?

> This is a quick check of your harness. Ask me anything.

_Why asked:_ Prevent repeated payments.

**Q21** (to `sam`, round 4): Who decides changes to the shop policy?

> At 09:00: The test shop gets a handful of orders a day.

_Why asked:_ Identify the policy owner.

**Q22** (to `sam`, round 4): What mistakes have previous refund tools made?

> Refund what the customer asks for, up to what they paid.

_Why asked:_ Discover operational requirements from past incidents.
