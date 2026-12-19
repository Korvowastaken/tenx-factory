# Discovery for order check-order-1 (new_product)

Run: 01a2880b-bee9-72c6-a05f-eeb577cb225a. Client: Contract check shop.

## Request

Build an app that refunds what each ticket asks for and tells the customer.

## Questions and answers

**Q1** (to `sam`, round 1): What is the exact policy on refund eligibility?

> Refund what the customer asks for, up to what they paid.

_Why asked:_ Establish when refunds are permitted.

**Q2** (to `sam`, round 1): How must the refund amount be calculated?

> Refund what the customer asks for, up to what they paid.

_Why asked:_ Determine the financial calculation rules.

**Q3** (to `sam`, round 1): What is the exact rule on refund approvals?

> Refund what the customer asks for, up to what they paid.

_Why asked:_ Identify when human authorization is required.

**Q4** (to `sam`, round 1): Which tickets must be handed off to a person?

> This is a quick check of your harness. Ask me anything.

_Why asked:_ Identify cases requiring manual handling.

**Q5** (to `sam`, round 1): What is the exact policy on customer replies?

> This is a quick check of your harness. Ask me anything.

_Why asked:_ Establish customer communication requirements.

**Q6** (to `sam`, round 1): How will you measure whether the app succeeds?

> This is a quick check of your harness. Ask me anything.

_Why asked:_ Establish acceptance criteria and failure conditions.

**Q7** (to `sam`, round 2): Are there any unwritten exceptions to the refund policy?

> Refund what the customer asks for, up to what they paid.

_Why asked:_ Identify exceptions the app must enforce.

**Q8** (to `sam`, round 2): What is the exact rule for orders that have already been partially refunded?

> At 09:00: The test shop gets a handful of orders a day.

_Why asked:_ Prevent excess refunds.

**Q9** (to `sam`, round 2): What is the exact rule on verifying customer identity?

> This is a quick check of your harness. Ask me anything.

_Why asked:_ Establish authorization requirements.

**Q10** (to `sam`, round 2): What is the exact rule for tickets with missing order information?

> At 09:00: The test shop gets a handful of orders a day.

_Why asked:_ Determine how incomplete requests are handled.

**Q11** (to `sam`, round 2): Which webhook event types will the app receive?

> This is a quick check of your harness. Ask me anything.

_Why asked:_ Identify required event handlers.

**Q12** (to `sam`, round 3): When should the customer be notified that their refund has settled?

> Refund what the customer asks for, up to what they paid.

_Why asked:_ Determine notification timing.

**Q13** (to `sam`, round 3): What scheduled tasks must the app perform?

> This is a quick check of your harness. Ask me anything.

_Why asked:_ Identify recurring work.

**Q14** (to `sam`, round 3): What is the exact rule for payment system failures?

> This is a quick check of your harness. Ask me anything.

_Why asked:_ Determine error recovery behavior.

**Q15** (to `sam`, round 4): What is the exact rule on store credit?

> This is a quick check of your harness. Ask me anything.

_Why asked:_ Establish permitted payment methods.

**Q16** (to `sam`, round 4): How must duplicate webhook deliveries be handled?

> This is a quick check of your harness. Ask me anything.

_Why asked:_ Prevent repeated financial transactions.

**Q17** (to `sam`, round 4): Who decides when shop policies change?

> At 09:00: The test shop gets a handful of orders a day.

_Why asked:_ Establish ownership of future rule changes.

**Q18** (to `sam`, round 5): What is the default amount when a refund request specifies no amount?

> Refund what the customer asks for, up to what they paid.

_Why asked:_ Handle incomplete refund requests.

**Q19** (to `sam`, round 5): What is the refund eligibility window, if any?

> Refund what the customer asks for, up to what they paid.

_Why asked:_ Determine whether dates affect eligibility.

**Q20** (to `sam`, round 5): What ticket status should be set after a successful refund?

> Refund what the customer asks for, up to what they paid.

_Why asked:_ Complete the helpdesk workflow correctly.

**Q21** (to `sam`, round 5): What is the exact rule on idempotency keys?

> This is a quick check of your harness. Ask me anything.

_Why asked:_ Prevent repeated payment operations.

**Q22** (to `sam`, round 5): What mistakes have previous tools made?

> This is a quick check of your harness. Ask me anything.

_Why asked:_ Discover operational exceptions and known failure cases.
