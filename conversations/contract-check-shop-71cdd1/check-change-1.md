# Discovery for order check-change-1 (change)

Run: 01a27e07-2066-73f6-9bba-76759f91a326. Client: Contract check shop.

## Request

From now on, post every refund in #approvals too.

## Questions and answers

**Q1** (to `sam`, round 1): You want every refund posted in #approvals. Is that the same channel as the current approval channel (refund-approvals), or a different one named exactly "approvals"? If different, should approval requests and handoffs stay in refund-approvals?

> (no answer: ask_person: {"ok":false,"data":null,"error":{"code":"run_ended","message":"the run has ended"},"grade":{"composite":100,"tier":"high","axes":[{"axis":"outcome_correctness","score_bp":10000,"detail":"5)

_Why asked:_ The mold has approval_channel=refund-approvals; the change names #approvals. We need the exact channel name and whether the two are the same.

**Q2** (to `sam`, round 1): Which refunds should be posted: only ones the app actually pays (auto or after approval), or also ones sent for approval, rejected, or handed off? Should the post happen when the refund is issued or when it settles?

> (no answer: ask_person: {"ok":false,"data":null,"error":{"code":"run_ended","message":"the run has ended"},"grade":{"composite":100,"tier":"high","axes":[{"axis":"outcome_correctness","score_bp":10000,"detail":"5)

_Why asked:_ "Every refund" is ambiguous about which events and when the post fires. It also overlaps with the refund.settled note in R11.

**Q3** (to `sam`, round 1): What must each refund post contain? For example: ticket id, order id, amount in minor units and currency, who approved it, auto or approved, and the remaining refundable amount. Is there a format you want?

> (no answer: ask_person: {"ok":false,"data":null,"error":{"code":"run_ended","message":"the run has ended"},"grade":{"composite":100,"tier":"high","axes":[{"axis":"outcome_correctness","score_bp":10000,"detail":"5)

_Why asked:_ We need the exact message content so the post matches what the team expects.

**Q4** (to `sam`, round 1): If the refund goes through but the post to #approvals fails, what should the app do? Retry, ignore, or hand off? Should a failed post ever block or delay the refund or the customer reply?

> (no answer: ask_person: {"ok":false,"data":null,"error":{"code":"run_ended","message":"the run has ended"},"grade":{"composite":100,"tier":"high","axes":[{"axis":"outcome_correctness","score_bp":10000,"detail":"5)

_Why asked:_ This sets error behaviour and makes sure money and replies are not affected by chat failures.

**Q5** (to `sam`, round 1): Should refunds from before this change be posted too, or only refunds from now on? And does a capped refund (asked for more than remaining) need to show both the amount asked and the amount paid?

> (no answer: ask_person: {"ok":false,"data":null,"error":{"code":"run_ended","message":"the run has ended"},"grade":{"composite":100,"tier":"high","axes":[{"axis":"outcome_correctness","score_bp":10000,"detail":"5)

_Why asked:_ This sets the scope in time and what the post says about capped amounts.
