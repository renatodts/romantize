# Pending texts

Texts on the site that wait for the project owner. Until he answers, each page shows only what is written under "Now". When a text is settled, remove its row, and the note "Texto provisório" from the page when nothing else on it is pending.

| Page | Now | What he needs to give or confirm |
| --- | --- | --- |
| `/nossa-historia` | Only phrases romantize.com already used, with no date, person or origin | A few lines of history: who makes the candles, when and why it started |
| `/como-acender`, and the same panel on each candle | General candle care, written by Claude | That it fits his candles: wick length, four hours at most, when to stop, washing the glass |
| `/ajuda`, "Quanto tempo dura uma vela?" | "De 30 a 40 horas", as romantize.com says today | The burn time of each size, in `/admin`, on each product. Then this answer must agree with it |
| `/ajuda`, "Como eu pago?" | Pix and card, with the interest paid by the customer | That he agrees, once his Mercado Pago account exists |
| `/envio-e-trocas` | The 7 days of the Consumer Protection Code, article 49, and a contact for problems. Marked as provisional | His exchange rule: deadline, who pays the return freight, what he does with a broken candle |
| Emails of sending, delivery and withdrawal | Written by Claude, in `emails.ts` | That the tone fits, and how the candles come back when someone gives up |
| `/privacidade` | What the code does with data. Marked as provisional | A reading of the text, by a lawyer if he can. How long the Natal contacts are kept |
| `/termos` | How orders and accounts work today. Marked as provisional | The same reading. Canceling alone until 7 days after paying, while the preparation did not start, is our choice. Giving up until 7 days after receiving is the law |
| Footer, `/privacidade` and `/termos` | Company data only when filled in | Legal name, CNPJ and address, in `/admin`, "Empresa" |

## To check before romantize.com moves to this site

- What the Google container `GTM-5RGXKTBG` measures. The test address blocks it, so it was never seen running here. The site loads it as the old one did, without the `gtm.js` event of Google's own snippet, and triggers of the "page view" kind may need that event.
- Whether the Natal readings should also ask before measuring. They load the tag when they open, as they always did, because the owner asked for them not to change.
