verified_sha: 4fad41c0175bb6dfb6bb5b273eb34632c1716c49

# Review: integration currency

**Verdict: does what was asked.** Commit 4fad41c matches the request, the four points of the proposal and the store's answer. No problem was found that called for a probe, so none was run. The check was by reading, with no test run.

What was read against the spec:

- Point 1: `/info` still says `contract: "1"` and `currency: "BRL"`. `docs/integration.md` lists the same 12 currencies and says that amounts are whole hundredths, both ways.
- Point 2: the contract says that nothing is converted, that a store in another currency cannot connect, that reading and sending stop when the two differ, that the administrator sees why, and that the panel's currency is locked while a store is connected. All of that is done by superbaileys, and there is nothing to build here.
- Point 3 and answer (c): `describeOrder` is the only builder of an order, for both `order.changed` and `GET /orders`. It adds `currency` with no condition. Old orders are covered: the migration that created `order_changes` put every existing order in it, and the 30-day cleanup keeps the newest change of each.
- Point 4: no field was added to `sale.won`, `sale.requested` or `/products`. A `503` to a `sale.requested` is still documented as not done and asked again, and that code was not touched.
- Answer (b): it is a constant in the code, used by both places, with no setting.
- The last sentence of the answer: the contract says that `JPY` or `KWD` needs a new rule first.
- The request: the quoted sentence is not in this repository's `README.md` or `docs/`. Removing it belongs to superbaileys.
- No calculation of money, rounding, limit, refund or cancellation changed.

## Findings

None.

## Notes

- `docs/integration.md:223`: the new heading `### The currency` was put before the `person` example, so the shape and the rules of `/team` now read as part of "The currency". Moving the section after them, or giving `/team` its own heading, fixes it.
- An order that superbaileys already accepted is not sent again only because of the new field. It gets `currency` at its next change or when `GET /orders` is read. Until then superbaileys uses the panel's currency, as point 3 says.
- The contract does not say what superbaileys answers to an `order.changed` while the currencies differ. The store would try for 3 days, stop, and email the team. This cannot happen while the store is always `BRL` and the panel's currency is locked.
