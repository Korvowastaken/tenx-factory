# Discovery for order check-order-1 (new_product)

Run: 01a27fb1-390f-7110-888f-393ce4f1c232. Client: Contract check shop.

## Request

Build an app that refunds what each ticket asks for and tells the customer.

## Questions and answers

**Q1** (to `sam`, round 1): Can you share the current written policy for handling refund tickets, including all numbered clauses?

> Refund what the customer asks for, up to what they paid.

_Why asked:_ The policy establishes the rules to implement and identifies which clauses need an unwritten-exception check.

**Q2** (to `sam`, round 1): How do you measure success for the refund app?

> Refund what the customer asks for, up to what they paid.

_Why asked:_ This establishes the targets the app must meet.

**Q3** (to `sam`, round 1): What must never happen when the app handles a refund ticket?

> Refund what the customer asks for, up to what they paid.

_Why asked:_ This identifies outcomes the app must prevent.

**Q4** (to `sam`, round 1): What events will the app receive, and what is the exact payload for each event kind?

> This is a quick check of your harness. Ask me anything.

_Why asked:_ This establishes the incoming event contract.

**Q5** (to `sam`, round 1): What has gone wrong with your previous refund tools?

> Refund what the customer asks for, up to what they paid.

_Why asked:_ Past failures can reveal cases the written policy does not cover.

**Q6** (to `sam`, round 1): Who decides when the refund policy changes?

> Refund what the customer asks for, up to what they paid.

_Why asked:_ This identifies who can authorize future rule changes.

**Q7** (to `sam`, round 2): Is there any unwritten exception or default to the rule that you refund what the customer asks for, up to what they paid?

> Refund what the customer asks for, up to what they paid.

_Why asked:_ This checks whether the written rule omits any cases Sam handles differently.

**Q8** (to `sam`, round 2): How do prior refunds affect the maximum refund for an order?

> Refund what the customer asks for, up to what they paid.

_Why asked:_ This determines the cap when an order has already been partially refunded.

**Q9** (to `sam`, round 2): What should the app do when a refund ticket does not specify an amount?

> Refund what the customer asks for, up to what they paid.

_Why asked:_ This establishes how to handle a request without a clear amount.

**Q10** (to `sam`, round 2): What is the exact rule for when a refund needs human approval?

> Refund what the customer asks for, up to what they paid.

_Why asked:_ This determines which refunds the app can issue automatically.

**Q11** (to `sam`, round 2): When should the app tell the customer their refund has been issued?

> Refund what the customer asks for, up to what they paid.

_Why asked:_ This determines whether to reply when the payment system accepts the refund or when it settles.

**Q12** (to `sam`, round 2): What must the customer's refund confirmation say?

> Refund what the customer asks for, up to what they paid.

_Why asked:_ This establishes the required content of the customer reply.

**Q13** (to `sam`, round 3): What must the app verify to confirm that the person who wrote the ticket is entitled to a refund on that order?

> Refund what the customer asks for, up to what they paid.

_Why asked:_ Determines which tickets the app can act on without further verification.

**Q14** (to `sam`, round 3): What is the exact rule for merging duplicate refund tickets?

> Refund what the customer asks for, up to what they paid.

_Why asked:_ Determines which ticket the app should process and where the customer can receive a reply.

**Q15** (to `sam`, round 3): What is the exact deadline, if any, for a customer to request a refund?

> Refund what the customer asks for, up to what they paid.

_Why asked:_ Determines whether the app needs to check dates before issuing a refund.

**Q16** (to `sam`, round 3): Which refund tickets must the app always hand off to a person?

> Refund what the customer asks for, up to what they paid.

_Why asked:_ Identifies cases the app should route to staff for handling.

**Q17** (to `sam`, round 3): What is the exact retry rule when a card refund call times out?

> Refund what the customer asks for, up to what they paid.

_Why asked:_ A timeout can leave the outcome unknown, so the retry rule affects whether the customer could be refunded twice.

**Q18** (to `sam`, round 3): What refund work, if any, must the app run on a schedule?

> Refund what the customer asks for, up to what they paid.

_Why asked:_ Determines whether the app needs to do any work independently of incoming tickets and webhooks.

**Q19** (to `sam`, round 4): What should the app do when a refund ticket has no order ID?

> Refund what the customer asks for, up to what they paid.

_Why asked:_ The app needs the order ID to look up the payment.

**Q20** (to `sam`, round 4): What identifier in the refund.settled webhook matches the original refund request?

> Refund what the customer asks for, up to what they paid.

_Why asked:_ The app needs to match a settled refund to the ticket it should reply on.

**Q21** (to `sam`, round 4): What idempotency key should the app use when issuing a card refund?

> Refund what the customer asks for, up to what they paid.

_Why asked:_ Repeated deliveries must not issue the same refund twice.

**Q22** (to `sam`, round 4): What test mode should the app use to verify refunds without moving real money?

> Refund what the customer asks for, up to what they paid.

_Why asked:_ The app needs a way to verify the payment flow before using live orders.

**Q23** (to `sam`, round 5): When, if ever, should the app issue store credit?

> At 09:00: The test shop gets a handful of orders a day.

_Why asked:_ This determines whether store credit is a permitted outcome.

**Q24** (to `sam`, round 5): What is the exact rounding rule for refund amounts that include fractions of a cent?

> Refund what the customer asks for, up to what they paid.

_Why asked:_ Refund amounts must be sent to the payment system in whole minor units.

**Q25** (to `sam`, round 5): What tone should the app use in customer replies?

> This is a quick check of your harness. Ask me anything.

_Why asked:_ The reply wording needs to match the shop's customer service style.

**Q26** (to `sam`, round 5): What status should a refund ticket have after the customer receives the refund confirmation?

> Refund what the customer asks for, up to what they paid.

_Why asked:_ This determines whether the app should change the ticket status after replying.

**Q27** (to `sam`, round 5): What is the exact rule for handling a redelivered ticket.created event?

> This is a quick check of your harness. Ask me anything.

_Why asked:_ A repeated event can trigger another refund or another customer reply.

**Q28** (to `sam`, round 5): What should the app do when the payment system returns exceeds_remaining?

> This is a quick check of your harness. Ask me anything.

_Why asked:_ The payment system can refuse the requested amount if the remaining balance has changed.

**Q29** (to `sam`, round 6): What counts as a refund request in a ticket?

> Refund what the customer asks for, up to what they paid.

_Why asked:_ The app needs to recognize when a customer is asking it to move money.

**Q30** (to `sam`, round 6): What is the exact rule for separate refund requests on the same order?

> Refund what the customer asks for, up to what they paid.

_Why asked:_ Two distinct tickets can each ask for a refund against the same payment.

**Q31** (to `sam`, round 6): What fees, if any, are deducted from the refund amount?

> Refund what the customer asks for, up to what they paid.

_Why asked:_ Any fee changes the amount the customer receives.

**Q32** (to `sam`, round 6): What should the app tell the customer when a card refund definitively fails?

> Refund what the customer asks for, up to what they paid.

_Why asked:_ A failed payment needs its own customer reply.

**Q33** (to `sam`, round 6): Where should the app send a ticket that needs a person to take over?

> This is a quick check of your harness. Ask me anything.

_Why asked:_ The app needs a specific handoff destination.

**Q34** (to `sam`, round 7): How does store credit already issued on an order affect the amount that can be refunded to the card?

> At 09:00: The test shop gets a handful of orders a day.

_Why asked:_ This determines the cash refund cap for orders that have already received credit.

**Q35** (to `sam`, round 7): What currency should the app use when a customer gives a refund amount without naming a currency?

> Refund what the customer asks for, up to what they paid.

_Why asked:_ This determines how to interpret the requested amount before moving money.

**Q36** (to `sam`, round 7): What should the customer be told when the refund is less than the amount they requested?

> Refund what the customer asks for, up to what they paid.

_Why asked:_ The cap can change the refund amount, and the customer needs to know what they received.

**Q37** (to `sam`, round 7): Which event, if any, delivers a customer's follow-up message on an existing ticket?

> This is a quick check of your harness. Ask me anything.

_Why asked:_ This determines whether a follow-up can provide missing information or change a refund request.

**Q38** (to `sam`, round 7): What should the app do when a helpdesk reply times out and delivery is uncertain?

> This is a quick check of your harness. Ask me anything.

_Why asked:_ This determines how to recover without skipping or duplicating the customer's notification.

**Q39** (to `sam`, round 8): Which team chat channel should receive refund approval requests?

> Refund what the customer asks for, up to what they paid.

_Why asked:_ The app needs a destination for approval requests.

**Q40** (to `sam`, round 8): What helpdesk status should a ticket have while the app waits for the customer to supply missing information?

> This is a quick check of your harness. Ask me anything.

_Why asked:_ The status determines how tickets awaiting a customer response appear in the helpdesk.

**Q41** (to `sam`, round 8): What is the retry limit for a refund call that returns a payment-server error?

> Refund what the customer asks for, up to what they paid.

_Why asked:_ The app needs a stopping point when the payment service keeps returning errors.

**Q42** (to `sam`, round 9): What field, if any, stays the same when a webhook event is delivered again?

> This is a quick check of your harness. Ask me anything.

_Why asked:_ A stable event identifier lets the app recognize repeat deliveries.

**Q43** (to `sam`, round 9): What information must the app include when handing a refund ticket to staff?

> Refund what the customer asks for, up to what they paid.

_Why asked:_ Staff need enough context to pick up the case.
