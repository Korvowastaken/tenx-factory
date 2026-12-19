# Discovery for order halden-change-1 (change)

Run: 01a27fbe-4f46-72d1-ad3c-32960dc8615a. Client: Halden Trail.

## Request

Our holiday returns policy starts now. Orders delivered from November 15 to December 31 get 45 days for a full refund; other orders keep 30. Store credit for late returns gets a 10% bonus on the credit amount, after the label fee. And finance wants to see more of the refunds: the approval limit drops to $150. Everything else stays the same.

## Questions and answers

**Q1** (to `ivy`, round 1): What is the exact rule on late returns? For orders delivered Nov 15 to Dec 31 with a 45-day refund window, what is the late store-credit window: day 46 to 60, or does it also move? Is anything about it not written down?

> The day of delivery is day 0, so day 30 is inside a 30-day window and day 31 is outside. Prices include tax. R1 Return window. Unused items in original condition returned within 30 days of delivery get a full refund to the original payment method.

_Why asked:_ R2 late window is 31-60 and must stay aligned with the standard window; the holiday change leaves the late window undefined.

**Q2** (to `ivy`, round 1): What is the exact rule on the 10% store credit bonus? Is it on every store credit (late returns, gifts, R3 defects) or only late returns, and how is it rounded to the cent?

> R2 Late returns. Unused items returned on day 31 to day 60 get store credit or an exchange, not a refund. After day 60, no return unless R3 applies.

_Why asked:_ The request says bonus for late returns after the label fee; scope and rounding for gift/other credits are unspecified.

**Q3** (to `tomas`, round 1): What is the exact rule on which refunds need your approval now that the limit drops to $150? Is $150 exactly included, does it apply to credits, and is the 10% bonus counted in the amount compared to the limit?

> R10 Approval. Any single refund or credit above $250 waits for approval in #refund-approvals. $250 exactly does not.

_Why asked:_ R10 boundary, credit coverage, and bonus treatment under the new limit.

**Q4** (to `tomas`, round 1): What should happen to approval requests already pending or decided under the old $250 limit, and to refunds between $150 and $250 that were already paid? Anything not written down?

> R6 Cap. A refund or credit never exceeds what was paid for the returned items, less anything already refunded on them.

_Why asked:_ Transition handling when the limit changes mid-stream.

**Q5** (to `ivy`, round 1): What is the exact rule on the holiday window's date test? Which date counts as delivery for Nov 15 and Dec 31 (local date, inclusive), and does the order's delivery date alone decide, even if the return is requested in January?

> The day of delivery is day 0, so day 30 is inside a 30-day window and day 31 is outside. Prices include tax. R1 Return window. Unused items in original condition returned within 30 days of delivery get a full refund to the original payment method.

_Why asked:_ Boundary dates and the end-date convention for the 45-day window.

**Q6** (to `tomas`, round 2): About R10 Approval, which refunds need your approval: is anything about it not written down, such as an exception, a default, or a case you always handle differently (for example store credit, or amounts between $150 and $250)?

> R10 Approval. Any single refund or credit above $250 waits for approval in #refund-approvals. $250 exactly does not.

_Why asked:_ The limit changes to $150, and the earlier answers only quoted the old $250 clause. This asks for unwritten exceptions to R10 directly.
