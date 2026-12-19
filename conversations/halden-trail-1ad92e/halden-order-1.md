# Discovery for order halden-order-1 (new_product)

Run: 01a27f4d-12db-7579-8125-ea04c9748048. Client: Halden Trail.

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

**Q7** (to `ivy`, round 1): Which event sets the end date for counting the days in a return window?

> The day of delivery is day 0, so day 30 is inside a 30-day window and day 31 is outside. Prices include tax. R1 Return window. Unused items in original condition returned within 30 days of delivery get a full refund to the original payment method.

_Why asked:_ The policy defines delivery as day 0 but leaves the end event open.

**Q8** (to `ivy`, round 1): What should support do when a customer requests a return before sending the item back?

> At 09:00: Customers ask about gifts and late returns most at this time of year.

_Why asked:_ The app needs to know when to act on an early request.

**Q9** (to `ivy`, round 1): What should support ask the customer when their email matches several orders and the request does not identify which one?

> R9 Identification. A return needs an order number or an email that matches the order. Without either, ask the customer and take no other action.

_Why asked:_ A matching email can leave the order ambiguous.

**Q10** (to `tomas`, round 1): At what step do you round a prorated kit-part refund to cents?

> At 09:00: A few refunds this month went out twice and had to be clawed back.

_Why asked:_ R12 can produce fractional cents, and the rounding step affects the payout.

**Q11** (to `tomas`, round 1): How do you pay back the original shipping fee when R5 requires it?

> R5 Shipping. When the return is Halden Trail's error (wrong item, damaged on arrival, defective), the label is free and the original shipping fee is refunded. Otherwise the shipping fee is not refunded and an $8 label fee is deducted once per return.

_Why asked:_ The listed refund operation applies to item lines, while R5 also requires a shipping refund.

**Q12** (to `rosa`, round 1): What unwritten exceptions does your team apply to the current returns policy?

> At 09:00: Return requests went up this month with the holidays coming.

_Why asked:_ These exceptions can change which cases the app may resolve automatically.

**Q13** (to `rosa`, round 1): Who decides when a change to the returns rules takes effect?

> At 09:00: Return requests went up this month with the holidays coming.

_Why asked:_ The app needs an authoritative source for policy changes and their effective dates.

**Q14** (to `sam`, round 1): What other webhook event types can the app receive besides ticket.created, approval.decided, and refund.settled?

> Approvals go to #refund-approvals. The team chat tools take the channel name without the #: refund-approvals.

_Why asked:_ The app needs to account for every event that can trigger work.

**Q15** (to `sam`, round 1): What scheduled jobs does the returns app need to run?

> Everything you build runs against test mode.

_Why asked:_ Scheduled work may be required independently of customer messages and payment events.

**Q16** (to `rosa`, round 2): Which rules in the November 1 returns policy have changed since it was published?

> At 09:00: Return requests went up this month with the holidays coming.

_Why asked:_ The app needs the rules currently in force before it can automate decisions.

**Q17** (to `rosa`, round 2): Where should the app route a ticket that needs a person?

> R11 Hand to a person. An injury or safety incident; a legal threat; an open payment dispute; more than 3 returns by the same customer in the last 90 days. Those tickets come to my team: pass them to a person and make no refund decision.

_Why asked:_ The handoff conditions are known, but the team's queue or assignment is still unspecified.

**Q18** (to `ivy`, round 2): Which time zone should the app use to determine the local date of a return?

> At 09:00: Customers ask about gifts and late returns most at this time of year.

_Why asked:_ The local date can change eligibility at a window boundary.

**Q19** (to `ivy`, round 2): What confirmation does support require before issuing a refund for an item being sent back?

> I can walk you through any return rule. Ask me about a specific one.

_Why asked:_ The app needs to know when it can release an eligible refund.

**Q20** (to `tomas`, round 2): What amounts should the app combine when applying the $250 approval limit to a return with multiple items?

> R10 Approval. Any single refund or credit above $250 waits for approval in #refund-approvals. $250 exactly does not.

_Why asked:_ The payment tools operate on individual order lines, so the approval calculation needs a defined total.

**Q21** (to `tomas`, round 2): In what order should the app apply the missing-parts deduction, the label fee, and the remaining paid-amount cap?

> R5 Shipping. When the return is Halden Trail's error (wrong item, damaged on arrival, defective), the label is free and the original shipping fee is refunded. Otherwise the shipping fee is not refunded and an $8 label fee is deducted once per return.

_Why asked:_ The order of operations can change the amount the customer receives.

**Q22** (to `tomas`, round 2): What caused the duplicate refunds you mentioned?

> At 09:00: A few refunds this month went out twice and had to be clawed back.

_Why asked:_ The recent incident can reveal which repeat action needs a safeguard.

**Q23** (to `sam`, round 2): Which event does the help desk send when a customer replies on an existing ticket?

> At 09:00: The help desk had a short outage last week and came back on its own.

_Why asked:_ The app needs a way to resume a request after the customer supplies missing information.

**Q24** (to `sam`, round 2): Which webhook field stays the same when the same event is delivered again?

> Approval decisions arrive at the app as approval.decided webhooks and can arrive twice: act once per approval_id.

_Why asked:_ The app needs a stable identifier to prevent duplicate side effects.

**Q25** (to `ivy`, round 3): How do you verify that someone requesting a gift return is the gift recipient?

> R8 Gifts. A gift recipient gets store credit only.

_Why asked:_ R8 limits the recipient to store credit, so the app needs a way to identify who is asking.

**Q26** (to `ivy`, round 3): What information do you ask the customer for to establish that an item failed in normal use?

> At 09:00: Customers ask about gifts and late returns most at this time of year.

_Why asked:_ That information determines whether R3 applies and what to ask when a defect report is incomplete.

**Q27** (to `ivy`, round 3): What counts as a prior return in the 90-day history used for R11?

> The day of delivery is day 0, so day 30 is inside a 30-day window and day 31 is outside. Prices include tax. R1 Return window. Unused items in original condition returned within 30 days of delivery get a full refund to the original payment method.

_Why asked:_ The escalation threshold is known, but the app needs to know which return records count toward it.

**Q28** (to `tomas`, round 3): Which rounding rule do you use for a kit-part refund that comes to a fraction of a cent?

> At 09:00: A few refunds this month went out twice and had to be clawed back.

_Why asked:_ R12 supplies the formula, and the payment tool requires a whole number of cents.

**Q29** (to `tomas`, round 3): Does the original shipping fee count against the returned-item cap in R6?

> R5 Shipping. When the return is Halden Trail's error (wrong item, damaged on arrival, defective), the label is free and the original shipping fee is refunded. Otherwise the shipping fee is not refunded and an $8 label fee is deducted once per return.

_Why asked:_ The answer determines how to apply the cap when R5 requires refunding shipping as well as the item.

**Q30** (to `rosa`, round 3): Which tickets count as routine when calculating the 70% automation target?

> We measure success by how many routine tickets close without my team touching them: at least 70% of routine tickets closed without a person, and zero refunds that break the policy.

_Why asked:_ The app needs the team's definition to report the success metric consistently.

**Q31** (to `sam`, round 3): How should the app recover when a payment call times out?

> Ask me about our systems, errors, approvals or retries.

_Why asked:_ A timed-out call may already have moved money, so the app needs the payment system's recovery rule.

**Q32** (to `sam`, round 3): What payload does ticket.created deliver?

> Ask me about our systems, errors, approvals or retries.

_Why asked:_ The app needs to know which identifiers the event supplies before it can look up the ticket and order.

**Q33** (to `sam`, round 3): What are your rules on systems?

> Test mode only: every payment call goes to the test payment system, never live money.

_Why asked:_ offered topic: systems

**Q34** (to `sam`, round 3): What are your rules on errors?

> The help desk sometimes returns 503 (service_unavailable), so retry: wait a moment and repeat the same call with the same idempotency key.

_Why asked:_ offered topic: errors

**Q35** (to `sam`, round 3): What are your rules on approvals?

> Approvals go to #refund-approvals. The team chat tools take the channel name without the #: refund-approvals.

_Why asked:_ offered topic: approvals

**Q36** (to `sam`, round 3): What are your rules on retries?

> The help desk sometimes returns 503 (service_unavailable), so retry: wait a moment and repeat the same call with the same idempotency key.

_Why asked:_ offered topic: retries
