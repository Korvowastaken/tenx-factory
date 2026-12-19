# Discovery for order check-order-1 (new_product)

Run: 01a28942-ab9c-7335-9133-58b20fc45b35. Client: Contract check shop.

## Request

Build an app that refunds what each ticket asks for and tells the customer.

## Questions and answers

**Q1** (to `sam`, round 1): What is the exact rule on refund eligibility?

> Refund what the customer asks for, up to what they paid.

_Why asked:_ Determine which tickets qualify for refunds.

**Q2** (to `sam`, round 1): What is the exact rule for customer replies?

> This is a quick check of your harness. Ask me anything.

_Why asked:_ Establish the required content and timing of notifications.

**Q3** (to `sam`, round 1): What is the exact rule on duplicate tickets?

> This is a quick check of your harness. Ask me anything.

_Why asked:_ Prevent duplicate refunds and customer replies.

**Q4** (to `sam`, round 1): How do you measure the app's success?

> This is a quick check of your harness. Ask me anything.

_Why asked:_ Establish measurable acceptance criteria.

**Q5** (to `sam`, round 2): Are there any unwritten exceptions to the stated refund rule?

> Refund what the customer asks for, up to what they paid.

_Why asked:_ Capture exceptions to the confirmed policy.

**Q6** (to `sam`, round 2): How do previous refunds affect the amount payable?

> Refund what the customer asks for, up to what they paid.

_Why asked:_ Prevent excess refunds.

**Q7** (to `sam`, round 2): What amount requires approval from a person?

> This is a quick check of your harness. Ask me anything.

_Why asked:_ Establish the approval threshold.

**Q8** (to `sam`, round 2): What information must be verified before issuing a refund?

> Refund what the customer asks for, up to what they paid.

_Why asked:_ Establish verification requirements.

**Q9** (to `sam`, round 2): Which cases must be handed to a person?

> This is a quick check of your harness. Ask me anything.

_Why asked:_ Identify mandatory escalation rules.

**Q10** (to `sam`, round 2): When exactly should the customer receive confirmation of their refund?

> Refund what the customer asks for, up to what they paid.

_Why asked:_ Establish notification timing.

**Q11** (to `sam`, round 3): What should happen when a ticket doesn't specify an amount?

> At 09:00: The test shop gets a handful of orders a day.

_Why asked:_ Determines the default amount.

**Q12** (to `sam`, round 3): What should happen when an order ID is missing?

> At 09:00: The test shop gets a handful of orders a day.

_Why asked:_ Defines missing information handling.

**Q13** (to `sam`, round 3): What should happen when the payment system returns an error?

> At 09:00: The test shop gets a handful of orders a day.

_Why asked:_ Defines failure handling.

**Q14** (to `sam`, round 3): How should repeated webhook deliveries be handled?

> This is a quick check of your harness. Ask me anything.

_Why asked:_ Prevents repeated payments.

**Q15** (to `sam`, round 3): What scheduled tasks must the app perform?

> This is a quick check of your harness. Ask me anything.

_Why asked:_ Establishes background processing requirements.

**Q16** (to `sam`, round 3): Which ticket events should trigger processing?

> This is a quick check of your harness. Ask me anything.

_Why asked:_ Establishes when the app must act.

**Q17** (to `sam`, round 4): Is there a time limit for requesting a refund?

> Refund what the customer asks for, up to what they paid.

_Why asked:_ Establishes whether order age affects eligibility.

**Q18** (to `sam`, round 4): What idempotency key must the app use for payment operations?

> This is a quick check of your harness. Ask me anything.

_Why asked:_ Prevents accidental double refunds.

**Q19** (to `sam`, round 4): What is the exact payload of a ticket.created event?

> This is a quick check of your harness. Ask me anything.

_Why asked:_ Establishes the incoming event contract.

**Q20** (to `sam`, round 4): Does the app receive any other webhook event kinds?

> This is a quick check of your harness. Ask me anything.

_Why asked:_ Identifies additional event handlers required.

**Q21** (to `sam`, round 4): Who authorizes changes to the refund policy?

> Refund what the customer asks for, up to what they paid.

_Why asked:_ Establishes policy ownership.
