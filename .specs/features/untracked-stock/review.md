verified_sha: f641103a76eb4a496e1e662e7384b82ea9174351

# Review of untracked-stock

**Verdict: does what the request and the spec ask.** No problem was confirmed. The 12 criteria and the 7 `## Must never` rows hold in the code and in what was run.

What was run, at the sha above:

- `npx vitest run`: 570 passed. `e2e/panel.spec.ts` and `e2e/store.spec.ts`: 44 passed.
- The panel in a browser at 1280x800 and 390x844, on the throwaway in-memory database of `serve.testing.ts`: the switch on, off, and back on before saving; "Produtos"; "Estoque"; the count dialog and its link; leaving without saving; "Início". All as criteria 2, 7, 10 and 11 say.
- There are no captures, so there is no inventory table and no `differs` row.
- Two probes, in `/tmp/review`, outside the repository.

| Sentence | Built |
| --- | --- |
| "Crie a opção para não precisar de estoque" | the switch "Controlar estoque"; with it off, a candle with stock 0 is `open` and is bought (criteria 2 to 5) |
| "em produtos isolados" | the setting is of one candle, and the others stay limited by their count (criterion 8) |
| "faça research antes pra ver onde afeta no app, pois é algo central" | every reader of `stock` in `apps` and `packages` was searched for again: the catalog, quote, purchase, payment, cancel, "Início", "Produtos" and "Estoque" are all in the plan and handled; none was missed |
| Q1 "Só me chame quando precisar resolver questões que você não pode ser proativo..." | the defaults taken are in the plan's Assumptions; nothing irreversible was decided |

## Findings

None.

## Notes

- Probe, purchase during a change (throwaway PostgreSQL 16, count 3): a transaction held the size rows and turned the control on, a purchase of 5 waited for it and got `409 sold_out`. The must-never row holds.
- The same probe also raced the real save against purchases, but 232 of its 240 purchases were stopped by the rate limit (`429`), so that part proves little; no deadlock and no sale past the count in the 8 that went through.
- Probe, orders across a change (count 5): 2 bought while counted, control off, 10 bought and waiting, control on, then the 2 are paid. All 2 are taken (stock 3), yet the order is marked "Faltaram velas no estoque". It follows the approved rule (count minus what waiting orders hold, criterion 9), so it is not counted as a finding; by reading, the same order paid after it expired would be refunded.
- "Estoque" in the switch's notice opens "Sair sem salvar?", because the switch itself is an unsaved change; whoever also typed something else has to save or lose it first.
- Canceling says "O que este pedido tirou do estoque volta para ele.", where "ele" can be read as the order.
- For an untracked order that was already sent, canceling still says "Conte quando chegarem", which is not needed there.
