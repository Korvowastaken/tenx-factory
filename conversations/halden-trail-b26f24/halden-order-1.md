# Discovery for order halden-order-1 (new_product)

Run: 01a27e96-d745-7695-b358-f80046b6de01. Client: Halden Trail.

## Request

We sell outdoor gear online and get about 400 return and refund requests a week. We want software that reads each request, checks the order, applies our returns policy, refunds or offers credit or an exchange, asks the customer when something is missing, and passes the odd ones to my team. Any refund over our approval limit needs one of us to approve it in our team chat first. Every decision should say which part of the policy it rests on. We measure success by how many routine tickets close without my team touching them, with zero refunds that break the policy.

## Questions and answers

**Q1** (to `rosa`, round 1): What percentage of routine return tickets must close without staff involvement for the launch to meet its success target?

> {"persona_id":"rosa","reply":"At least 70% of routine tickets must close without a person. We also need zero refunds that break the policy."}

_Why asked:_ The success measure is defined, but the launch target is open.

**Q2** (to `rosa`, round 1): Which cases outside R11 does your team always take over?

> {"persona_id":"rosa","reply":"I want routine tickets closed without my team and the unusual ones passed to us. Which cases should always go to a person?"}

_Why asked:_ Staff may already follow unwritten escalation rules for cases such as suspected fraud or VIP customers.

**Q3** (to `rosa`, round 1): Who has final authority to make a change to the returns policy effective?

> {"persona_id":"rosa","reply":"I own the returns policy, so I have final authority to approve a change to it."}

_Why asked:_ The app needs an authoritative owner for changes to the rules it applies.

**Q4** (to `ivy`, round 1): Under R1, if a customer requests a return on day 30 and posts the item on day 31, which event determines refund eligibility?

> {"persona_id":"ivy","reply":"R1 says the item must be returned within 30 days; day 30 is inside the window and day 31 is outside. I don’t know whether the request date or the posting date determines that. I can walk you through any return rule. Ask me about a specific one."}

_Why asked:_ The policy defines the day count but leaves open which event ends the window.

**Q5** (to `ivy`, round 1): If a customer's email matches several orders and the message does not identify which order contains the item, what should the app ask the customer for?

> {"persona_id":"ivy","reply":"Under R9, ask the customer for the order number so you can identify which order they mean. Take no other action until it’s identified."}

_Why asked:_ R9 permits email lookup but leaves ambiguous matches unresolved.

**Q6** (to `ivy`, round 1): What would you send a customer whose unused item qualifies for store credit or an exchange under R2?

> {"persona_id":"ivy","reply":"I can walk you through any return rule. Ask me about a specific one."}

_Why asked:_ A real example will show how support explains the rule and presents the customer's choices.

**Q7** (to `tomas`, round 1): What changes, if any, has Finance made to the R10 approval rule since the November 1 policy was published?

> {"persona_id":"tomas","reply":"I can’t say whether Finance has changed it since November 1. Ask me about approvals, limits, fees or repeat refunds and I’ll give you the exact rule."}

_Why asked:_ The app needs to enforce the approval rule currently in use.

**Q8** (to `tomas`, round 1): If one return calls for refunds of $140 on each of two order lines, does R10 apply to each $140 payment or to the $280 return total?

> {"persona_id":"tomas","reply":"I can’t tell whether R10 applies per line or to the return total. Ask me about approvals, limits, fees or repeat refunds and I’ll give you the exact rule."}

_Why asked:_ The payment tool operates per line, and the approval outcome depends on how Finance groups those payments.

**Q9** (to `tomas`, round 1): If a Halden Trail error requires refunding the original shipping fee and the item refund already reaches the R6 cap, how much should the customer receive?

> {"persona_id":"tomas","reply":"For a Halden Trail error, the original shipping fee is refunded. I can’t say whether that refund counts toward the R6 cap. Ask me about approvals, limits, fees or repeat refunds and I’ll give you the exact rule."}

_Why asked:_ R5 requires a shipping refund, while R6 describes the cap in terms of what was paid for the items.

**Q10** (to `sam`, round 1): Which inbound event types should the app subscribe to beyond new tickets, approval decisions, and refund settlements?

> {"persona_id":"sam","reply":"Ask me about our systems, errors, approvals or retries."}

_Why asked:_ Customer follow-ups and ticket changes may arrive under event types outside the listed flow.

**Q11** (to `sam`, round 1): What scheduled or batch jobs, if any, must this app run without a new customer message?

> {"persona_id":"sam","reply":"Ask me about our systems, errors, approvals or retries."}

_Why asked:_ Work such as reconciling pending payments or checking stale approvals may need a scheduled trigger.

**Q12** (to `sam`, round 1): When payments_refund times out after submission, what mechanism lets the app retry safely or determine whether the first request succeeded?

> {"persona_id":"sam","reply":"Ask me about our systems, errors, approvals or retries."}

_Why asked:_ The app needs to recover from an unknown payment result without issuing a duplicate refund.

**Q13** (to `rosa`, round 2): For the R1 and R2 windows, which date determines eligibility: the customer's first request, the carrier's first scan, or warehouse receipt?

> {"persona_id":"rosa","reply":"I own the returns policy, but I don’t have the R1 and R2 date rule here. I want routine tickets closed without my team and the unusual ones passed to us. Ask me about success or what should go to a person."}

_Why asked:_ The dates can put the same return in different eligibility windows. Ivy could not confirm which date controls.

**Q14** (to `rosa`, round 2): If a customer threatens a chargeback but the order has no open payment dispute, should the app immediately hand off the ticket?

> {"persona_id":"rosa","reply":"I want routine tickets closed without my team and the unusual ones passed to us. I don’t have a rule here for a chargeback threat without an open dispute. Ask me what should go to a person."}

_Why asked:_ R11 covers open disputes and legal threats but leaves this case unclear.

**Q15** (to `rosa`, round 2): If two line refunds on the same return are $140 each, does the $280 combined refund require approval under R10?

> {"persona_id":"rosa","reply":"I don’t have the R10 rule for combined refunds. I want routine tickets closed without my team and unusual ones passed to us. Ask me about success or what should go to a person."}

_Why asked:_ Finance could not confirm whether R10 applies per line or per return. The policy owner can resolve the split-payout case.

**Q16** (to `ivy`, round 2): What event confirms that an ordinary mailed return is ready for its refund to be issued?

> {"persona_id":"ivy","reply":"I can walk you through any return rule. Ask me about a specific one."}

_Why asked:_ The app needs to know when it can move from authorizing a return to issuing money.

**Q17** (to `ivy`, round 2): Under R2, should the app wait for the customer to choose between store credit and an exchange when they have expressed no preference?

> {"persona_id":"ivy","reply":"I can walk you through any return rule. Ask me about a specific one."}

_Why asked:_ The policy permits both remedies and leaves the default open.

**Q18** (to `ivy`, round 2): What evidence is sufficient for the app to accept a reported defect under R3?

> {"persona_id":"ivy","reply":"Under R3, the item must be defective in normal use and within one year of delivery. It’s covered whether or not it has been worn. I can walk you through any return rule. Ask me about a specific one."}

_Why asked:_ The app needs a concrete standard for deciding whether to offer a replacement or ask for more information.

**Q19** (to `ivy`, round 2): When a customer reply explains a decision, should it name the rule ID, such as R4, explain the rule in plain language, or do both?

> {"persona_id":"ivy","reply":"Our replies are plain and short, name the clause behind the decision, and sign “Halden Trail Support.”"}

_Why asked:_ Every decision needs a policy basis, and the customer-facing format is still open.

**Q20** (to `tomas`, round 2): When R7 applies to an item that already received a partial refund, is the 15% deduction calculated on the original amount paid or on the remaining refundable amount?

> {"persona_id":"tomas","reply":"I can’t say whether the 15% deduction is based on the original amount paid or the remaining refundable amount. Ask me about approvals, limits, fees or repeat refunds and I’ll give you the exact rule."}

_Why asked:_ The calculation changes the payout when R6 and R7 both apply.

**Q21** (to `tomas`, round 2): For an R12 kit part whose allocated refund has a fractional cent, what rounding rule should the app use?

> {"persona_id":"tomas","reply":"I don’t know the rounding rule for a fractional cent on an R12 kit part. Ask me about approvals, limits, fees or repeat refunds and I’ll give you the exact rule."}

_Why asked:_ Payment calls take whole cents, and the policy gives a formula without a rounding rule.

**Q22** (to `tomas`, round 2): If an $8 label fee applies and the return is worth only $5, how much should the customer be charged?

> {"persona_id":"tomas","reply":"R5 says the $8 label fee is deducted once per return, but I don’t know what happens when it exceeds the $5 return value. Ask me about approvals, limits, fees or repeat refunds and I’ll give you the exact rule."}

_Why asked:_ R5 does not say whether to cap the fee at the return value or collect the difference.

**Q23** (to `sam`, round 2): Which inbound event carries a customer's reply on an existing helpdesk ticket?

> {"persona_id":"sam","reply":"Ask me about our systems, errors, approvals or retries."}

_Why asked:_ The app needs to resume tickets after asking the customer for missing information.

**Q24** (to `sam`, round 2): Does payments_refund accept a caller-supplied idempotency key?

> {"persona_id":"sam","reply":"Use a caller-supplied idempotency key on every money call, including refunds, so a retry never pays twice."}

_Why asked:_ A stable key could prevent a duplicate payout when a request times out and must be retried.

**Q25** (to `ivy`, round 3): Under R1, if an eligible customer asks for a label on day 29 but has yet to mail the item, what deadline should the reply give them?

> {"persona_id":"ivy","reply":"I don’t know what deadline the reply should give. I can walk you through any return rule. Ask me about a specific one."}

_Why asked:_ The reply needs a concrete deadline for customers who contact support before shipping.

**Q26** (to `ivy`, round 3): If a customer supplies a valid order number but writes from an email that differs from the order email, what must support verify before acting?

> {"persona_id":"ivy","reply":"Under R9, a valid order number is enough to identify the return. The email does not also need to match the order email."}

_Why asked:_ R9 does not specify how to handle conflicting identifiers.

**Q27** (to `rosa`, round 3): What was the most recent return your team handled as an exception to the written policy?

> {"persona_id":"rosa","reply":"I don’t have the details of the most recent exception. I want routine tickets closed without my team and unusual ones passed to us. Ask me what should go to a person."}

_Why asked:_ A real case can reveal an unwritten rule the app needs to follow.

**Q28** (to `rosa`, round 3): Which helpdesk queue should receive a ticket escalated under R11?

> {"persona_id":"rosa","reply":"I don’t know which helpdesk queue should receive R11 escalations. I want routine tickets closed without my team and the unusual ones passed to us. Ask me what should go to a person."}

_Why asked:_ Escalated cases need a monitored destination.

**Q29** (to `rosa`, round 3): What follow-up should happen when a customer never answers a request for missing return information?

> {"persona_id":"rosa","reply":"I don’t have a rule for what to do if the customer doesn’t reply. I want routine tickets closed without my team and unusual ones passed to us. Ask me what should go to a person."}

_Why asked:_ The answer determines whether the app needs scheduled work for waiting tickets.

**Q30** (to `tomas`, round 3): Under R10, does a $255 refund before the $8 label deduction require approval if the customer will receive $247?

> {"persona_id":"tomas","reply":"I can’t say whether R10 uses the $255 refund before the label deduction or the $247 the customer receives. Ask me about approvals, limits, fees or repeat refunds and I’ll give you the exact rule."}

_Why asked:_ The answer determines whether the app applies the approval threshold before or after fees.

**Q31** (to `tomas`, round 3): A customer paid $80 for an item and already received $30 in store credit for it. What is the maximum cash refund the app can issue for that item?

> {"persona_id":"tomas","reply":"R6 Cap. A refund or credit never exceeds what was paid for the returned items, less anything already refunded on them."}

_Why asked:_ R6 explicitly subtracts earlier refunds, and this checks how earlier credit affects the cash refund cap.

**Q32** (to `tomas`, round 3): What should happen to the return when the approver rejects a refund in #refund-approvals?

> {"persona_id":"tomas","reply":"R10 Approval. Any single refund or credit above $250 waits for approval in #refund-approvals. $250 exactly does not."}

_Why asked:_ The app needs the authorized next step after a rejection.

**Q33** (to `sam`, round 3): Which payment operation should the app use to refund the original shipping fee?

> {"persona_id":"sam","reply":"Ask me about our systems, errors, approvals or retries."}

_Why asked:_ The listed refund operation applies to an order line and can reject amounts above that line's remaining balance.

**Q34** (to `sam`, round 3): What is the full list of inbound event kinds the deployment can receive?

> {"persona_id":"sam","reply":"Ask me about our systems, errors, approvals or retries."}

_Why asked:_ A complete event inventory defines the handlers the app needs.

**Q35** (to `sam`, round 3): Which field stays the same when the same webhook event is delivered twice?

> {"persona_id":"sam","reply":"Approval decisions arrive at the app as approval.decided webhooks and can arrive twice: act once per approval_id."}

_Why asked:_ The app needs to recognize duplicate deliveries before repeating replies or other actions.

**Q36** (to `sam`, round 3): Which environment should acceptance use to exercise payment calls without moving real money?

> {"persona_id":"sam","reply":"Ask me about our systems, errors, approvals or retries."}

_Why asked:_ Acceptance needs to verify the payment flow safely.
