# Discovery for order halden-order-1 (new_product)

Run: 01a27fbe-4f46-72d1-ad3c-32960dc8615a. Client: Halden Trail.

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

**Q7** (to `ivy`, round 1): What is the exact rule for which date ends the return window: the date the customer writes, the date they post the item, or another date?

> The day of delivery is day 0, so day 30 is inside a 30-day window and day 31 is outside. Prices include tax. R1 Return window. Unused items in original condition returned within 30 days of delivery get a full refund to the original payment method.

_Why asked:_ The end date determines which remedy the customer qualifies for.

**Q8** (to `ivy`, round 1): Is there any unwritten exception or default in how you handle defects under R3?

> R3 Defects. An item defective in normal use is covered for 1 year from delivery, worn or not. Offer a replacement first; if it is out of stock or declined, refund the item in full.

_Why asked:_ A defect can change eligibility and determine whether the customer gets a replacement or a refund.

**Q9** (to `rosa`, round 1): Is there any unwritten exception or default in how you decide which tickets to hand to a person under R11?

> R11 Hand to a person. An injury or safety incident; a legal threat; an open payment dispute; more than 3 returns by the same customer in the last 90 days. Those tickets come to my team: pass them to a person and make no refund decision.

_Why asked:_ The app needs to recognize every case where it must leave the refund decision to your team.

**Q10** (to `sam`, round 1): What is the exact incoming event contract for this app, including the payload for each event kind?

> Ask me about our systems, errors, approvals or retries.

_Why asked:_ The app needs to know which events it receives and which fields identify the work to do.

**Q11** (to `sam`, round 1): What are your rules on systems?

> Test mode only: every payment call goes to the test payment system, never live money.

_Why asked:_ offered topic: systems

**Q12** (to `sam`, round 1): What are your rules on errors?

> The help desk sometimes returns 503 (service_unavailable), so retry: wait a moment and repeat the same call with the same idempotency key.

_Why asked:_ offered topic: errors

**Q13** (to `sam`, round 1): What are your rules on approvals?

> Approvals go to #refund-approvals. The team chat tools take the channel name without the #: refund-approvals.

_Why asked:_ offered topic: approvals

**Q14** (to `sam`, round 1): What are your rules on retries?

> The help desk sometimes returns 503 (service_unavailable), so retry: wait a moment and repeat the same call with the same idempotency key.

_Why asked:_ offered topic: retries

**Q15** (to `ivy`, round 2): Is there anything unwritten about how you apply the R1 return window?

> The day of delivery is day 0, so day 30 is inside a 30-day window and day 31 is outside. Prices include tax. R1 Return window. Unused items in original condition returned within 30 days of delivery get a full refund to the original payment method.

_Why asked:_ The previous answer confirmed the delivery-day count but left the event that determines eligibility unclear.

**Q16** (to `ivy`, round 2): Is there anything unwritten about how you identify the order under R9?

> R9 Identification. A return needs an order number or an email that matches the order. Without either, ask the customer and take no other action.

_Why asked:_ An email can match multiple orders, so the app needs to know when to request more information.

**Q17** (to `tomas`, round 2): Is there anything unwritten about how you apply shipping fees and label charges under R5?

> R5 Shipping. When the return is Halden Trail's error (wrong item, damaged on arrival, defective), the label is free and the original shipping fee is refunded. Otherwise the shipping fee is not refunded and an $8 label fee is deducted once per return.

_Why asked:_ The app needs to apply the fee once per return, including returns with several order lines.

**Q18** (to `tomas`, round 2): Is there anything unwritten about how you calculate the remaining refund or credit under R6?

> At 09:00: A few refunds this month went out twice and had to be clawed back.

_Why asked:_ The remaining balance determines how much the app can issue after prior adjustments.

**Q19** (to `tomas`, round 3): Is there anything unwritten about how you apply the 15% deduction for incomplete returns under R7?

> Ask me about approvals, limits, fees or repeat refunds and I'll give you the exact rule.

_Why asked:_ The written rule leaves the calculation order and rounding unspecified.

**Q20** (to `tomas`, round 3): What are your rules on approvals?

> R10 Approval. Any single refund or credit above $250 waits for approval in #refund-approvals. $250 exactly does not.

_Why asked:_ offered topic: approvals

**Q21** (to `tomas`, round 3): What are your rules on limits?

> R10 Approval. Any single refund or credit above $250 waits for approval in #refund-approvals. $250 exactly does not.

_Why asked:_ offered topic: limits

**Q22** (to `tomas`, round 3): What are your rules on fees?

> R5 Shipping. When the return is Halden Trail's error (wrong item, damaged on arrival, defective), the label is free and the original shipping fee is refunded. Otherwise the shipping fee is not refunded and an $8 label fee is deducted once per return.

_Why asked:_ offered topic: fees

**Q23** (to `tomas`, round 3): What are your rules on repeat refunds?

> R6 Cap. A refund or credit never exceeds what was paid for the returned items, less anything already refunded on them.

_Why asked:_ offered topic: repeat refunds

**Q24** (to `rosa`, round 4): Which returns rules have changed since version 1 was published on November 1, 2026?

> At 09:00: Return requests went up this month with the holidays coming.

_Why asked:_ Identify any published clauses that the team has already superseded.

**Q25** (to `sam`, round 5): What event does the help desk send when a customer replies to an existing ticket?

> At 09:00: The help desk had a short outage last week and came back on its own.

_Why asked:_ The app needs to recognize the reply so it can resume a return that is waiting for customer information.

**Q26** (to `tomas`, round 6): Is there anything unwritten about how you apply the R10 approval limit to a return with multiple items?

> R10 Approval. Any single refund or credit above $250 waits for approval in #refund-approvals. $250 exactly does not.

_Why asked:_ Payments are made per order line, so the app needs to know which amounts count together for approval.

**Q27** (to `ivy`, round 7): Is there any unwritten exception to the final-sale rule under R4?

> R4 Final sale. Final-sale items cannot be returned unless defective.

_Why asked:_ The app needs to know when support accepts a final-sale return.

**Q28** (to `ivy`, round 7): Is there any unwritten exception to the 15% deduction for incomplete returns under R7?

> R7 Incomplete returns. An item returned without parts it was sold with gets a 15% deduction on that item.

_Why asked:_ Finance did not provide a rule for how support handles missing parts.

**Q29** (to `ivy`, round 7): Is there an unwritten rounding rule when the R12 kit-part refund formula produces a fraction of a cent?

> R12 Kits. A returned kit part is refunded at kit price × part list price ÷ the sum of the kit's list prices.

_Why asked:_ The payment system requires a whole number of cents.

**Q30** (to `sam`, round 7): What scheduled jobs does the returns app need to run?

> Everything you build runs against test mode.

_Why asked:_ Scheduled work may require the app to act without a customer message or approval event.

**Q31** (to `ivy`, round 8): Which time zone determines the calendar date used to check a return deadline?

> At 09:00: Customers ask about gifts and late returns most at this time of year.

_Why asked:_ The date can differ across time zones for requests near midnight.

**Q32** (to `sam`, round 8): What fields does the payment system send in the refund.settled webhook?

> Test mode only: every payment call goes to the test payment system, never live money.

_Why asked:_ The app needs to match each settlement to the refund it initiated.

**Q33** (to `rosa`, round 9): Who decides when a change to the returns policy takes effect?

> At 09:00: Return requests went up this month with the holidays coming.

_Why asked:_ The app needs an authoritative owner for changes to the rules it applies.

**Q34** (to `sam`, round 9): What fields are in the ticket.created event payload?

> Ask me about our systems, errors, approvals or retries.

_Why asked:_ The app needs the exact input fields for new tickets.

**Q35** (to `tomas`, round 9): What is the exact safeguard Finance requires to prevent the same refund from being issued twice?

> At 09:00: A few refunds this month went out twice and had to be clawed back.

_Why asked:_ Finance reported duplicate refunds, and the remaining-balance cap alone does not specify how to prevent them.

**Q36** (to `ivy`, round 10): Is there any unwritten exception to the R8 rule that gift recipients get store credit only?

> R2 Late returns. Unused items returned on day 31 to day 60 get store credit or an exchange, not a refund. After day 60, no return unless R3 applies.

_Why asked:_ An exception would change which remedy the app can offer a gift recipient.

**Q37** (to `tomas`, round 10): What is Finance's rounding rule when the 15% incomplete-return deduction produces a fraction of a cent?

> Ask me about approvals, limits, fees or repeat refunds and I'll give you the exact rule.

_Why asked:_ The percentage is confirmed, but the amount sent to the payment system must be in whole cents.

**Q38** (to `rosa`, round 10): What is the exact handoff procedure for a ticket that needs a person?

> R11 Hand to a person. An injury or safety incident; a legal threat; an open payment dispute; more than 3 returns by the same customer in the last 90 days. Those tickets come to my team: pass them to a person and make no refund decision.

_Why asked:_ The triggers are confirmed. The app still needs to know how to get the ticket into the team's queue.

**Q39** (to `rosa`, round 10): Which tickets count as routine for the 70% automation target?

> We measure success by how many routine tickets close without my team touching them: at least 70% of routine tickets closed without a person, and zero refunds that break the policy.

_Why asked:_ The app needs the denominator to report the target accurately.

**Q40** (to `sam`, round 10): What identifier should the app use to recognize duplicate webhook deliveries?

> Approval decisions arrive at the app as approval.decided webhooks and can arrive twice: act once per approval_id.

_Why asked:_ The app needs a stable identifier to avoid processing the same event twice.
