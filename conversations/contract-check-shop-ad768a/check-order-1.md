# Discovery for order check-order-1 (new_product)

Run: 01a288de-ba01-736b-b6fc-ccf0ad71e143. Client: Contract check shop.

## Request

Build an app that refunds what each ticket asks for and tells the customer.

## Questions and answers

**Q1** (to `sam`, round 1): What is the exact written refund policy?

> Refund what the customer asks for, up to what they paid.

_Why asked:_ Establish the authoritative business rules.

**Q2** (to `sam`, round 1): How must the app calculate the refund amount requested in a ticket?

> Refund what the customer asks for, up to what they paid.

_Why asked:_ Determine the financial calculation.

**Q3** (to `sam`, round 1): What is the exact rule for requiring human approval?

> This is a quick check of your harness. Ask me anything.

_Why asked:_ Establish approval thresholds.

**Q4** (to `sam`, round 1): What is the exact rule for duplicate refund tickets?

> Refund what the customer asks for, up to what they paid.

_Why asked:_ Prevent duplicate refunds.

**Q5** (to `sam`, round 1): What must every customer refund reply contain?

> Refund what the customer asks for, up to what they paid.

_Why asked:_ Establish communication requirements.

**Q6** (to `sam`, round 1): What are the measurable success criteria for the app?

> This is a quick check of your harness. Ask me anything.

_Why asked:_ Establish acceptance criteria.

**Q7** (to `sam`, round 2): Are there any unwritten exceptions to the refund policy?

> Refund what the customer asks for, up to what they paid.

_Why asked:_ Identify cases handled differently.

**Q8** (to `sam`, round 2): How do previous refunds affect the amount available to the customer?

> Refund what the customer asks for, up to what they paid.

_Why asked:_ Establish the cumulative payment limit.

**Q9** (to `sam`, round 2): What should the app do when a ticket does not specify an amount?

> This is a quick check of your harness. Ask me anything.

_Why asked:_ Establish the default amount.

**Q10** (to `sam`, round 2): How must the app verify that the customer owns the order?

> At 09:00: The test shop gets a handful of orders a day.

_Why asked:_ Establish identity requirements.

**Q11** (to `sam`, round 2): When should the customer be notified that their payment has been returned?

> This is a quick check of your harness. Ask me anything.

_Why asked:_ Establish notification timing.

**Q12** (to `sam`, round 2): Which event types must the app handle?

> This is a quick check of your harness. Ask me anything.

_Why asked:_ Determine the required event handlers.

**Q13** (to `sam`, round 3): Which cases must be handed off to a person?

> This is a quick check of your harness. Ask me anything.

_Why asked:_ Establish manual handling requirements.

**Q14** (to `sam`, round 3): What is the refund eligibility deadline?

> Refund what the customer asks for, up to what they paid.

_Why asked:_ Identify any time limits.

**Q15** (to `sam`, round 3): What should the app do when a payment API call fails?

> This is a quick check of your harness. Ask me anything.

_Why asked:_ Establish failure handling.

**Q16** (to `sam`, round 3): What scheduled work must the app perform?

> This is a quick check of your harness. Ask me anything.

_Why asked:_ Identify background processing requirements.

**Q17** (to `sam`, round 3): Who decides changes to the refund policy?

> Refund what the customer asks for, up to what they paid.

_Why asked:_ Establish ownership of future rule changes.

**Q18** (to `sam`, round 4): What status should a ticket have after it is handled?

> This is a quick check of your harness. Ask me anything.

_Why asked:_ Determines the ticket lifecycle.

**Q19** (to `sam`, round 4): What is the exact rule on store credit?

> This is a quick check of your harness. Ask me anything.

_Why asked:_ Establishes whether store credit is permitted.

**Q20** (to `sam`, round 4): What idempotency keys must the app use?

> This is a quick check of your harness. Ask me anything.

_Why asked:_ Prevents repeated financial transactions.

**Q21** (to `sam`, round 4): What tone should customer messages use?

> This is a quick check of your harness. Ask me anything.

_Why asked:_ Establishes the communication standard.

**Q22** (to `sam`, round 4): What have previous tools got wrong?

> At 09:00: The test shop gets a handful of orders a day.

_Why asked:_ Uncovers operational mistakes to avoid.

**Q23** (to `sam`, round 4): How often do your shop rules change?

> At 09:00: The test shop gets a handful of orders a day.

_Why asked:_ Determines policy maintenance needs.

**Q24** (to `sam`, round 5): What fields are included in a ticket.created event?

> This is a quick check of your harness. Ask me anything.

_Why asked:_ Determine how incoming tickets are identified.

**Q25** (to `sam`, round 5): What identifier remains the same when an event is delivered again?

> This is a quick check of your harness. Ask me anything.

_Why asked:_ Prevent repeated financial actions.

**Q26** (to `sam`, round 5): What should happen when a ticket has no order ID?

> At 09:00: The test shop gets a handful of orders a day.

_Why asked:_ Establish how to handle missing order references.

**Q27** (to `sam`, round 5): What should happen when sending a customer reply fails?

> At 09:00: The test shop gets a handful of orders a day.

_Why asked:_ Ensure customers receive confirmation.

**Q28** (to `sam`, round 5): Is a test mode required?

> At 09:00: The test shop gets a handful of orders a day.

_Why asked:_ Establish testing requirements.

**Q29** (to `sam`, round 7): What is the default when a ticket names no remedy?

> This is a quick check of your harness. Ask me anything.

_Why asked:_ Determines how to handle tickets without an explicit request.

**Q30** (to `sam`, round 7): What must the app never do?

> This is a quick check of your harness. Ask me anything.

_Why asked:_ Identifies absolute operational constraints.

**Q31** (to `sam`, round 8): Are any fees deducted from the amount returned to the customer?

> This is a quick check of your harness. Ask me anything.

_Why asked:_ Determine the exact amount payable.

**Q32** (to `sam`, round 8): How should monetary amounts be rounded to minor units?

> This is a quick check of your harness. Ask me anything.

_Why asked:_ Ensure accurate payment calculations.

**Q33** (to `sam`, round 8): What information does the payment settlement notification contain?

> This is a quick check of your harness. Ask me anything.

_Why asked:_ Identify the completed payment correctly.

**Q34** (to `sam`, round 8): How should the app handle redelivery of an already processed event?

> This is a quick check of your harness. Ask me anything.

_Why asked:_ Prevent repeated payments and customer messages.

**Q35** (to `sam`, round 9): What is the exact rule on gift purchases?

> This is a quick check of your harness. Ask me anything.

_Why asked:_ Determine whether gifts receive special treatment.

**Q36** (to `sam`, round 9): What is the exact rule on personal injury claims?

> This is a quick check of your harness. Ask me anything.

_Why asked:_ Identify mandatory escalation cases.

**Q37** (to `sam`, round 9): What is the exact rule on goods damaged on arrival?

> This is a quick check of your harness. Ask me anything.

_Why asked:_ Identify any special entitlement.

**Q38** (to `sam`, round 9): What is the exact rule on final-sale items?

> This is a quick check of your harness. Ask me anything.

_Why asked:_ Identify eligibility exceptions.

**Q39** (to `sam`, round 9): What is the exact rule on repeat customers?

> This is a quick check of your harness. Ask me anything.

_Why asked:_ Identify customer-specific restrictions.

**Q40** (to `sam`, round 9): What is the exact rule on requests received during holidays?

> This is a quick check of your harness. Ask me anything.

_Why asked:_ Identify holiday-specific handling requirements.
