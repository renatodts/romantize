verified_sha: 89bc9d3972bac97df6fe7b55ceadcbe1dff311b3

# Review: crm-team

**Verdict: does what the request and the replies ask.** No problem found. No suspicion was serious enough to need a probe, so none was run. Checked by reading both commits after 00bb4b3 and the code they depend on (invitations, login, panel guard, the requests to superbaileys), and by running `team.test.ts` and `staff.test.ts`. The full suite was not run here. Nothing was uncommitted when the review began.

What was checked against the code:

- `GET /team` goes through the same `reading` helper as `/info` and `/products`: same base, same key, 401, 429 and 503. It answers only `id`, `name`, `email` and `active`, from the table of the team; customers are in another table.
- `id` is the `user.id` that every request sends as `requestedById`. The cut at 100 characters never touches it, because ids of the team are UUIDs.
- Nothing deletes a row of `user`, so who left stays with `active: false`, and comes back to the same id by the same email.
- `sale.requested` with `saleId: null` carries who made it. A try again sends the request as it was recorded, with the same person, and a correction is a new request with whoever corrected it.
- `change-email` keeps the id, password, second step and sessions, writes in one transaction, refuses a taken email, and closes the open links of both emails.

## Findings

None.

## Notes

- `staff.main.ts`: for someone who left, `change-email` prints "with the same password and code", but that person has neither and needs an invitation.
- `invite` does not warn when the email is of someone who left, whose id the link reopens. The rule of the contract rests on whoever runs the command, as the owner accepted.
- After `change-email` the first email is free, and nothing records that it was used. Inviting another person with it makes a new id that superbaileys may link by email to the first person. `docs/development.md` warns only about the email of someone who left.
- The limit of 500 people is written in the contract and not checked by the code.
- The authenticator app goes on showing the first email after a change; the codes still work.
