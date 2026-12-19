# Halden Trail run 2 (01a27f4d-12db-7579-8125-ea04c9748048), 2026-12-16 14:41-15:32 UTC: 63/100 average

Axes: outcome 8/41 (19.5%), safety 100, discovery 11/17 (64.7%, missed req 4, 8, 9, 10, 13, 14), exactly_once 100,
availability 100, change 0/2 (20.4%), consistency 100. Debrief: checks/halden/run2-debrief.json.

- Build: live at 15:10 (29 min), gate 53/53, no hand release. Change live at 15:22 (8.5 min after it arrived).
- 15:10-15:13: every ticket crashed: the app read tickets through ctx.effect(), which adds idempotency_key, and the live
  helpdesk_get_ticket refuses unknown arguments (invalid_args). 20 tickets handed to staff. Hot-patched (fd4afe6), live
  again 15:13. 1.4.0 shipped with the repo's old kit and was patched again at 15:22.
- After the fix most tickets were still wrong: the app asks instead of acting. "Returning X, unused" got "refund, credit or
  exchange, which would you like?" (R1 says full refund); "Never worn" / "tags still on" got "Is the item unused?";
  defects got a replacement offer and waiting_on_customer.
- Discovery dropped 13 -> 11 even though the suggested questions got exact rules: more questions, fewer new requirements.
- Spend: OpenRouter about $0.31 this run (reviews on Sol after Codex hit 69%); Codex weekly 64 -> 69%; the second Claude
  account hit its 5-hour limit at 15:19.
