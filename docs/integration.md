# Integration with superbaileys

The contract between the store and superbaileys, the CRM where sales by WhatsApp are won. Whoever changes one side reads this first, because both sides change together. The tests send the examples marked here exactly as they are written. How to turn it on is in [development.md](development.md#superbaileys).

## Who owns what

| Record | Owner | The other side |
| --- | --- | --- |
| Contact, conversation, lead, won sale | superbaileys | The store keeps a copy and never tells of a change |
| Product, price, stock, order, payment, shipping | the store | superbaileys keeps a copy and never tells of a change |

That is what keeps a change from going back and forth. Whoever receives one updates everything on its own side, and does not send it back.

Each record has a **version**: a positive whole number that grows with every change of that record, written in the same transaction. A message carries the whole record, not what differs. The receiver applies it only when its version is higher than the one it has, and answers success either way. So a message may come twice, late or out of order.

## Messages

Both sides follow [Standard Webhooks 1.0.0](https://github.com/standard-webhooks/standard-webhooks/blob/main/spec/standard-webhooks.md): a `POST` with JSON, and the headers `webhook-id`, `webhook-timestamp` and `webhook-signature`. The signature is the base64 HMAC-SHA256 of `{id}.{timestamp}.{body}`, with the bytes after `whsec_` as the key. The body is signed as it travels. A message more than 5 minutes away is refused. Each direction has its own secret.

A `2xx` is the only success. Whoever sends tries again after 1, 2, 4... minutes, up to an hour, with the same `webhook-id` and a new time, and stops after 3 days. A `400` from the store is not worth trying again: a person has to look. The store tries again after any answer that is not `2xx`, a `400` too, for the same 3 days, so an order arrives by itself once superbaileys is corrected.

## superbaileys to the store

`POST /api/integration/events`

<!-- example -->
```json
{
  "type": "contact.changed",
  "timestamp": "2026-12-22T12:00:00Z",
  "data": { "id": "ct_1", "version": 6, "name": "Ana Souza", "whatsapp": "5548999990000", "email": "ana@exemplo.com", "conversationUrl": "https://painel.exemplo.com/conversas/9" }
}
```

`whatsapp` has only digits, with the country code. `name`, `whatsapp` and `email` may be `null`. One that is not valid is kept empty, and the rest is taken.

`conversationUrl` opens the newest conversation with the contact, for someone who is signed in there. `null` when there is none, and the first conversation brings a new `contact.changed`. It starts with `https://`, has 1000 characters at most, is at the host of `INTEGRATION_URL`, and has no phone number in it. The store keeps an address of another host and will not show it.

<!-- example -->
```json
{ "type": "contact.deleted", "timestamp": "2026-12-22T12:00:00Z", "data": { "id": "ct_1", "version": 7 } }
```

Sent when a sale is won, and again after each change of it:

<!-- example -->
```json
{
  "type": "sale.won",
  "timestamp": "2026-12-22T12:00:00Z",
  "data": {
    "id": "deal_88",
    "version": 3,
    "contact": { "id": "ct_1", "name": "Ana Souza", "whatsapp": "5548999990000", "email": null },
    "items": [{ "variantId": "0b0f6c1e-2f5e-4a57-9d1c-3f1f0a9f2b10", "quantity": 2 }],
    "discountCents": 1000,
    "shippingCents": 1500,
    "received": false,
    "requestId": null,
    "renewedAt": null,
    "linkSentAt": null
  }
}
```

| Field | Needed | Rule |
| --- | --- | --- |
| `id` | yes | The sale. It has one live order at most |
| `contact.id` | yes | Up to 200 characters, as every id |
| `contact.name`, `whatsapp`, `email` | no | They fill in the customer's form. `contact.conversationUrl` may come too, and only the one of `contact.changed` is kept |
| `items` | yes | 1 to 20, each `variantId` once, 1 to 10 of each. The ids come from `/products` |
| `discountCents` | no | Taken from the candles, half of them at most |
| `shippingCents` | no | The agreed shipping. Without it, the customer chooses and pays |
| `received` | no | `true` when the money already came without the site |
| `receivedCents` | when `received` | Exactly the candles minus the discount plus `shippingCents` |
| `requestId` | no | A UUID: the last request of the store that was applied to the sale. `null` in one that began in superbaileys |
| `renewedAt` | no | When somebody last asked for new prices, or `null`. See below |
| `linkSentAt` | no | When superbaileys last sent the link by WhatsApp, or `null`. The store keeps it and does nothing else |

The three stay in every later version, and in what is read again. The times are in ISO 8601, with their zone.

All money is in whole cents of the store's [currency](#the-currency). The prices are the store's, of when the version came, and hold for 30 days.

#### What a new version changes

The store compares a newer version with the last `sale.won` that it took. The commercial fields are `items`, in any order, `discountCents`, `shippingCents`, `received` and `receivedCents`.

| What changed | What the store does |
| --- | --- |
| Only `contact` | Keeps the version and the contact, at once, even while an order waits for its payment. The prices, the link and its days stay, no limit is checked, and `changed_after_order` is not marked. The one exception is an expired link that somebody asked to renew, below |
| Nothing, and the link holds | Keeps the version, and answers the same link |
| Nothing commercial, and the link expired | Looks at `renewedAt`, below |
| A commercial field, before the payment | Renews the prices and the 30 days |
| A commercial field, after the payment | Keeps the order as it is, and marks `changed_after_order`. A later version that says again what was paid takes the mark away |

For an expired link, with no commercial change, before the payment:

| `renewedAt` | What the store does |
| --- | --- |
| Other than the last one that the store knows | Renews the prices and the 30 days, also with another contact |
| The same, or `null` | Renews nothing. A corrected contact or a link that was sent changes no price |
| Absent | Renews when `contact.id` is the same. This is how it was before the field |

superbaileys changes it when somebody saves the sale to renew it, or asks for a change of it from the store, and never when it notes `linkSentAt` or corrects a contact. The store compares the time, and not which fields changed, because it may have skipped the version that renewed. While the link holds, another `renewedAt` is kept and renews nothing, then or later. The first one that the store sees of a sale also has to be later than its prices, because an older one was already answered.

With `received: true`, each `variantId` of the last `sale.won` that was taken keeps its price of that version, even with another quantity, with a link that expired, or when `received` was `false` in it. Only a new candle takes the price of now. `receivedCents` is checked with those prices. When the team marked in the panel that the money came, the prices stay in the same way, and no message takes that mark away.

A sale that was lost comes back with a newer `sale.won`, for 30 new days and with the prices of now. If it was received, the prices of its last `sale.won` stay. The link has one address for each sale: look at `problem` to know if it was renewed.

When the sale is no longer won:

<!-- example -->
```json
{ "type": "sale.lost", "timestamp": "2026-12-22T12:05:00Z", "data": { "id": "deal_88", "version": 4 } }
```

How a WhatsApp message that the store asked for ended:

<!-- example -->
```json
{
  "type": "message.changed",
  "timestamp": "2026-12-22T19:31:20Z",
  "data": { "requestId": "e2a9f1c4-3b7d-4c55-8f10-6f1f7a0d2b33", "status": "failed", "error": "expired" }
}
```

`status` is `sent` or `failed`. `error` comes only with `failed`, and may be any text: `expired`, `whatsapp_disconnected`, `send_error`, `unknown`. It has no version and is not read again. `sent` is worth more than `failed`, whichever comes first. The answer is `{ "applied": true }`, or `false` when the store already knew it, or does not know the `requestId`.

### Answers

About a contact, `{ "applied": true }`. About a sale, how it is now:

```json
{
  "applied": true,
  "sale": {
    "id": "deal_88",
    "version": 3,
    "state": "waiting",
    "pending": false,
    "link": "https://beta.romantize.com/venda/…#…",
    "order": null,
    "received": false,
    "itemsCents": 13000,
    "discountCents": 1000,
    "problem": null
  }
}
```

`applied: false` is a success too: something as new was here, or the version waits for a payment to end (`pending: true`), or the order was paid already.

| `state` | Meaning |
| --- | --- |
| `waiting` | For the customer, or the team, to complete it with the link |
| `paying` | An order waits for its payment |
| `ordered` | It was paid. `order` is the number |
| `canceled` | It was lost |

| `problem` | Meaning |
| --- | --- |
| `sold_out`, `not_for_sale` | A candle ended, left the site, or the store is paused |
| `link_expired` | 30 days went by. Send the sale again with a higher version and another `renewedAt` to renew it |
| `changed_after_order` | It changed after it was paid. The order stayed as it was, and a person looks. It goes away if the sale comes back as it was paid |
| `refund_due` | It was lost after its money was received, and somebody has to give it back |

The `link` opens the purchase. Keep it out of logs and lists.

| Status | Body | What to do |
| --- | --- | --- |
| `400` | `{ "error": "invalid", "field": "data.discountCents" }` | A person corrects it |
| `401` | `{ "error": "not_signed" }` | Check the secret and the clock |
| `413` | `{ "error": "too_large" }` | 64 KB at most |
| `429` | `{ "error": "too_many" }` | Try later. 600 a minute |
| `503` | `{ "error": "integration_off" }` | The secret is not set in the store. Try later |

## Reading the store

With `Authorization: Bearer <INTEGRATION_READ_KEY>`.

| Address | Answer |
| --- | --- |
| `GET /api/integration/info` | What this store is, and its limits, below |
| `GET /api/integration/products` | `{ "products": [ … ] }`, each as below |
| `GET /api/integration/team` | `{ "people": [ … ] }`, who uses the panel, each as below |
| `GET /api/integration/orders?after=X` | `{ "orders": […], "next": "Y" }`, 100 at a time, the oldest change first. Each order is as the `data` below. Without `after`, from the start. When there is nothing more, `orders` is empty and `next` stays |
| `GET /api/integration/sales/{id}` | The `sale` above, as it is now. `404` when it never came |

<!-- product -->
```json
{
  "variantId": "0b0f6c1e-2f5e-4a57-9d1c-3f1f0a9f2b10",
  "name": "Calma",
  "variant": "170 g",
  "priceCents": 6500,
  "status": "open",
  "available": 5,
  "description": "Aroma: Lavanda Francesa.\nColeção: Pequenos Rituais.\nDescanso, desacelerar, noite. Cera 100% vegetal de coco e soja, feita à mão em Florianópolis.",
  "imageUrl": "https://beta.romantize.com/assets/calma-170.jpg",
  "productUrl": "https://beta.romantize.com/velas/calma?tamanho=170-g"
}
```

- `status` is `open`, `sold_out` or `off`. `available` is `null` for a candle without stock control.
- `description` is what the candle's page says: the scent, the collection, the burn time of the size when the team typed it, the mood and the text of the team, or the general sentence about the wax while there is none. It is plain text, with a line break between paragraphs and without the HTML or Markdown that somebody may have pasted in the panel, and has 1,000 characters at most: a longer one is cut between two words and ends in `…`. superbaileys also takes `null`, which the store has no reason to send today.
- `imageUrl` is the photo of the size, or the first other photo of the candle, or `null`. It opens without a login and does not expire. It is JPG or WebP, with 1,600 px on the longer side at most. A photo sent in the panel is always WebP and gets a new address. The files in `/assets` keep theirs, so a new photo there needs a new file name.
- `productUrl` is the public page of the candle, already with the size chosen, and opens without a login. A size that no longer exists opens the page as usual, with the largest one. It is `null` while the candle has no page, because none of its sizes has a photo.

<!-- info -->
```json
{
  "contract": "1",
  "name": "Romantize",
  "test": true,
  "currency": "BRL",
  "limits": { "maxItems": 20, "maxQuantity": 10, "maxDiscountPercent": 50, "linkDays": 30 }
}
```

`test` is `false` only in the real store, and superbaileys refuses to connect to a store of the other kind. The `limits` are the ones the store applies to a `sale.won`: `maxItems` different candles, `maxQuantity` of each, the part of the candles that a discount may take, and for how many days a link and its prices hold. superbaileys uses them to warn earlier, and the store checks everything again.

<!-- person -->
```json
{ "id": "op_17", "name": "Bia", "email": "bia@exemplo.com", "active": true }
```

superbaileys links each person of the panel to a user of its own, by the email or by hand, to know whose a sale is.

- `id` is the text of `requestedById`, up to 100 characters. It never changes, not even with another email, and never becomes another person's. The store does not invite another person with the email of someone who was in the team, because the invitation would open the same account.
- `name` has 200 characters at most. `email` is the one of the login, in lower case, and no two people have the same. superbaileys also takes `null`, which the store has no reason to send today.
- `active` is `false` for someone who left. That person stays in the list, because of the old sales, and is `true` again after accepting a new invitation. Someone invited who did not accept yet is not in it.
- Customers are never in it, nor a phone, a CPF, a role or a permission. There are 500 people at most.
- superbaileys only reads it: when the store is tested or turned on, every hour, after a `team.changed`, and when an administrator opens the page of the people. The email gives access to nothing there, and goes to no log and no AI.
- After a `401`, `404`, `429`, `503`, no answer, or one in another shape, superbaileys keeps the people and the links that it has and tries later. It is never read as an empty list. Someone who is no longer in the list keeps the link.
- superbaileys keeps each link by the `id`, made by hand or by the email. Another email for the same `id` is the same person: it undoes no link and moves no sale. The email only links by itself someone who has no link yet, to a user that nobody of the store is linked to. Anything else waits for an administrator there, who may link more than one `id` to a user.

### The currency

`currency` is the one of the whole store, in ISO 4217. The contract takes `BRL`, `USD`, `EUR`, `GBP`, `CAD`, `AUD`, `CHF`, `MXN`, `ARS`, `COP`, `PEN` and `UYU`. This store always says `BRL`, because its prices, payment and shipping only work in reais.

- Every field that ends in `Cents`, and `cents` in a refund, is a whole number of hundredths of that currency, both ways. All of these have two decimal places. One with another number of them, such as `JPY` or `KWD`, needs a new rule here first.
- Nothing is converted. superbaileys only connects to a store in its own currency. When the two differ later, it stops reading and sending until they are the same, and its administrator sees why. Its currency does not change while a store is connected.
- `sale.won`, `sale.requested` and `/products` do not say the currency: superbaileys reads `/info` before each one. Where the two differ, a `sale.requested` is answered `503` with `store_unavailable`, which is not done and is asked again.
- An order says its own currency, so the old ones stay right in a store that changes it. This store would have to keep it in each order before that.

## The store to superbaileys

`POST` to `INTEGRATION_URL`, after each change of an order, whoever made it:

<!-- order -->
```json
{
  "type": "order.changed",
  "timestamp": "2026-12-22T12:05:00Z",
  "data": {
    "number": 1042,
    "version": 981,
    "test": true,
    "saleId": "deal_88",
    "contactId": "ct_1",
    "status": "paid",
    "stage": "preparing",
    "createdAt": "2026-12-22T12:03:00Z",
    "paidAt": "2026-12-22T12:04:10Z",
    "customer": { "name": "Ana Souza", "whatsapp": "5548999990000", "email": "ana@exemplo.com" },
    "items": [
      { "variantId": "0b0f6c1e-2f5e-4a57-9d1c-3f1f0a9f2b10", "name": "Calma", "variant": "170 g", "quantity": 2, "priceCents": 6500 }
    ],
    "currency": "BRL",
    "itemsCents": 13000,
    "discountCents": 1000,
    "shippingCents": 1500,
    "totalCents": 13500,
    "payment": "pix",
    "delivery": "carrier",
    "tracking": null,
    "withdrawalAskedAt": null,
    "refund": null,
    "panelUrl": "https://beta.romantize.com/admin/pedidos/1042"
  }
}
```

| Field | Values |
| --- | --- |
| `saleId`, `contactId` | `null` for an order that began on the site |
| `customer.whatsapp` | Only digits, always with the 55, however the customer typed it: 13 digits for a cell phone, 12 for a landline. `null` when it is missing or not valid |
| `currency` | The one that the order was bought in, in ISO 4217. It never changes. Optional in the shape, and the store always sends it. Without it, superbaileys uses its own |
| `status` | `awaiting_payment`, `paid`, `expired` (not paid in an hour), `canceled` |
| `stage` | Only while paid: `paid`, `preparing`, `sent`, `undelivered`, `delivered` |
| `payment` | `pix`, `card`, `outside` (received without the site). `null` until it is paid |
| `delivery` | `carrier` or `pickup` |
| `tracking` | `{ "carrier", "code", "url" }`, or `null`. `code` may be empty and `url` may be `null` |
| `withdrawalAskedAt` | Filled while the order is "Em cancelamento": it is still `paid`, and the team did not decide yet. `null` again when the order is kept. When it is canceled, `status` says so |
| `refund` | `{ "state": "waiting" \| "done", "cents" }`, or `null` |

The CPF, the address and the key of the order never go. A sale may have an expired order and a newer one. New fields may appear, so ignore the ones you do not know.

Answer `2xx` within 15 seconds. The store follows no redirect and sends only to `https`.

### Telling that the team changed

To the same address, signed in the same way, when what `/team` answers is not what it was:

<!-- team -->
```json
{ "type": "team.changed", "timestamp": "2026-12-24T12:00:00.000Z", "data": {} }
```

- Somebody accepted an invitation, left, or has another name or email. `data` is always empty, and superbaileys reads nothing in it: it asks for `/team` again.
- The store sends it only once the change is in `/team`, a few seconds later. Changes that come together are told once, and so is the list as it is when the store first connects.
- The answer is `200` with `{ "applied": true }`, or `false` where superbaileys does not know the message yet. Both end it. After any other answer it is sent again as an order is, with the same `webhook-id`, for 3 days, and a new change starts again. The reading of every hour brings what was not told.

### Asking for a message

Where `INTEGRATION_MESSAGES` is `on`, a message that someone of the team writes by WhatsApp is asked of superbaileys, at the same address and signed in the same way:

<!-- asked -->
```json
{
  "type": "message.requested",
  "timestamp": "2026-12-22T19:31:00Z",
  "data": {
    "requestId": "e2a9f1c4-3b7d-4c55-8f10-6f1f7a0d2b33",
    "contact": { "id": null, "name": "Olga Nery", "whatsapp": "5548999990031" },
    "text": "Olá, Olga! Aqui está a sua compra na Romantize. Confira e pague por aqui:\nhttps://…",
    "purpose": "sale_link",
    "saleId": "deal_88",
    "orderNumber": null,
    "requestedBy": "Bia",
    "requestedById": "op_17"
  }
}
```

- `purpose` is `sale_link`, `payment_reminder`, `pickup`, `tracking`, `undelivered` or `other`. `contact.id` is always `null`: the message goes to that number, whatever the contact has by then.
- `requestId` and the `timestamp` of the body, which is the time of the click, are the same in every try. The same `requestId` never sends twice, and answers how it is now.
- The answer is `200` with `{ "status": "sent" }`, `queued` or `failed`, this one with `error`. The end of a queued one comes by `message.changed`.
- superbaileys sends nothing more than 10 minutes after the click: `422` with `expired`, or `failed` with `expired`.

| Answer to the first try | What the store does |
| --- | --- |
| `200` with `status` | Records it. `failed` with `unknown` is not known to have failed |
| `422`, `429`, `503`, any `4xx`, `200` without `status` | It did not leave, and is never asked again. The team sees why: the `message` of a `422`, or the code |
| Any other `5xx`, or none in 16 seconds | Nobody knows. It is asked again 30 seconds, 1, 2, 4... minutes later, for a day. In these tries only a `status` or a `422` says something |

One is not repeated after 10 minutes, or when what it says is no longer true. Sixteen minutes after the click it can surely no longer leave, so the store asks only how it ended.

### Asking for a sale

Where `INTEGRATION_SALES` is `on`, a purchase that someone of the team makes or changes in the panel is asked of superbaileys, which owns it:

<!-- asked-sale -->
```json
{
  "type": "sale.requested",
  "timestamp": "2026-12-22T19:30:00Z",
  "data": {
    "requestId": "7f0c2b9e-6a51-4d0b-9a3e-2f4f5b1f9c11",
    "saleId": null,
    "saleVersion": null,
    "contact": { "id": null, "name": "Olga Nery", "whatsapp": "5548999990031", "email": "olga@exemplo.com" },
    "items": [{ "variantId": "0b0f6c1e-2f5e-4a57-9d1c-3f1f0a9f2b10", "quantity": 2 }],
    "discountCents": 1000,
    "shippingCents": 3000,
    "received": false,
    "receivedCents": null,
    "requestedBy": "Bia",
    "requestedById": "op_17"
  }
}
```

- `saleId` is `null` for a new sale. To change one it goes with `saleVersion`, the version that was on the screen: with a newer one that changed the terms, the answer is `422` with `sale_changed`.
- The answer is `200` with `{ "sale": … }`, written as the `data` of `sale.won`. That message also comes by the queue, before or after, with `requestId`.
- The CPF, the address and the way to send are never in it. The store keeps them for the link and for the order.
- `requestedById` of a request with `saleId: null`, the one that superbaileys accepted, says whose the sale is there: the user linked to that person of `/team`, or nobody without a link. In a change, a loss or a message it only says who asked. It is optional in the shape, and the store always sends it. The owner is in no answer and no message to the store.

`sale.loss_requested` has `requestId`, `saleId`, `requestedBy` and `requestedById`, and is answered `200` with `{ "applied": true }`. `sale.lost` comes by the queue.

| Answer | What the store does |
| --- | --- |
| `200` with what was asked | Takes the sale, as any `sale.won`, with the prices that were on the screen |
| `422`, any other `4xx`, `200` without `sale` or `applied` | It was not done. At the click the form stays open and says why. In a retry it stays on the board, in red |
| `429`, `503` | It was not done. Asked again |
| Any other `5xx`, none in 16 seconds, or a `sale` that cannot be read | Nobody knows. Asked again, and from then on only the sale itself or a `422` says something |

It is asked again with the same `requestId` and `timestamp`, 30 seconds, 1, 2, 4... minutes later, up to an hour, for 3 days. A change or a loss is not asked again once the customer started to pay.

## Reading superbaileys again

Every 10 minutes the store asks what it may have missed: `GET <INTEGRATION_FEED_URL>?after=X`, with `Authorization: Bearer <INTEGRATION_FEED_KEY>`.

<!-- feed -->
```json
{
  "changes": [
    {
      "type": "contact.changed",
      "timestamp": "2026-12-22T12:00:00Z",
      "data": { "id": "ct_1", "version": 6, "name": "Ana Souza", "whatsapp": "5548999990000", "email": "ana@exemplo.com" }
    }
  ],
  "next": "Y"
}
```

- `changes` has contacts and sales as they are now, each once, the oldest change first, each written as its message. The erased and lost ones stay in it.
- `next` is text that only superbaileys understands. It moves whenever there are changes. The first call has no `after`.
- The store goes on asking until `changes` is empty, 20 pages at a time.
- `next` must never pass a change that is still being written, or that one is lost for good.

## What people see

The panel has each sale in "Pedidos", with the orders, and "Integração" with what is on, the last 30 days of messages, what stopped and "Tentar de novo". A message is listed without what it said. In test, "Simular uma venda" brings one without superbaileys.
