verified_sha: fe2bb20d551b28d5c7bcb36d176f4ab26dcaa82e
fix_pass_sha: d156686b4ca8b844cad26e4aa40e2cdd8d650f4b

# Review: crm-messages-contract

**Verdict**: the phase does what the request and the closed contract ask. No loss or misstatement of money, stock or data was found, and every `## Must never` row holds on the paths read. Three small problems are confirmed, none of them on a path that a well-behaved superbaileys takes; the first is worth correcting before superbaileys is told that the store uses the rule of `renewedAt`.

How: the request, the replies in `## Answers` and the contract (A, C, sections 5 to 7) were read against the diff of a094f93..fe2bb20 and the whole of `sales.ts`, `inbox.ts`, `messages.ts`, `contacts.ts` and `feed.ts`. `contacts.test.ts` and `sale-versions.test.ts` were run: 81 passed. Probes ran in `/tmp/rev-crm`, on a throwaway PGlite of `createTestStore()`. The whole suite was not run. The only uncommitted change is the `**Review:**` line of the plan.

## Findings

1. **`docs/integration.md` still tells superbaileys the old way to renew (criterion 15).** The table of `problem` says of `link_expired`: "Send the sale again with a higher version to renew it". That is no longer enough once `renewedAt` is sent, and it contradicts the new section of the same page.
   - Evidence, from the existing test "leaves an expired link as it is when nobody asked", no new probe: an expired sale of version 3, then version 4 with `renewedAt: null` → `applied: true`, `itemsCents: 6500`, `problem: "link_expired"`.
2. **A day that does not exist is taken as a time (criterion 14).** `readTime` in `messages.ts` lets `new Date` roll it over, where 400 should name the field.
   - Probe: `sale.won` with `renewedAt: "2026-02-30T10:00:00Z"` → 200, stored as `2026-03-02T10:00:00.000Z`. `"2026-04-31T10:00:00Z"` → 200, stored as `2026-05-01T10:00:00.000Z`. `linkSentAt` uses the same function.
3. **A `requestId` that is an object with its own `toString` answers 500 and not 400 (criterion 12).** `String(requestId)` in `inbox.ts` runs before `readMessage`, outside the `try`. A 500 is tried again for 3 days, and nothing is listed.
   - Probe: `message.changed` with `{ "requestId": { "toString": 1 }, "status": "sent" }` → 500 `internal_error`. An array or `null` there → 400 `data.requestId`, as it should.
   - The same line already did this for `data.id` before this work; `requestId` is a new way in.

`differs` rows: none, because the plan cites no captures.

## Notes

- A UUID in capitals is refused with 400 (seen in the probe of finding 3). The store makes its ids in small letters and superbaileys only echoes them, and `variantId` has the same rule, so nothing breaks unless superbaileys changes the case.
- Contacts that already have a conversation when superbaileys starts to send `conversationUrl` get it here only with a `contact.changed` of a higher version. The one in `sale.won` is ignored by criterion 8, so superbaileys should be asked to send them all once.
- While no `renewed_at` is stored, a `renewedAt` not later than `agreed_at` renews nothing. The table of the contract does not have this exception; the plan (criterion 6) and `docs/integration.md` do, and superbaileys should be told.
- Addition C says that the store ignores an address of another host. For now it is stored as it came and shown nowhere; AD-056 leaves the check to phase 4, which must not forget it.
- A renewal refused with 400, such as when the discount is over half of the new prices, stores nothing, so each later version with the same `renewedAt` is refused too, a corrected contact included. The older rule did the same for the same contact. Not probed.
