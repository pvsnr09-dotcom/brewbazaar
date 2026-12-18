# Extras report: Phases 9, 10 and extras 2

Written for whoever reviews the post-submission work.

## Shipped

| Feature | What it does | Tests |
| --- | --- | --- |
| 9.1 Wrong-price guard | `priceGuard` re-prices every order path (checkout, first subscription order, subscription cron) from the DB. It blocks a unit price below the pack's `minPricePaise` or ₹50, and a total discount over 70%. A blocked order changes nothing and logs a `PriceAlert`. | unit + integration + E2E |
| 9.2 Product video | The admin form stores only the 11-character YouTube ID. The page shows a click-to-load facade (youtube-nocookie). CSP `frame-src` allows only that host. | unit + E2E |
| 9.3 Order tracking | `fulfilmentStatus` moves forward one step at a time and every change is logged as an event. Customers can cancel while Placed (stock restored once, idempotent). | unit + integration |
| 10.1 Expiry batches | FEFO allocation from unexpired batches, then any unbatched stock. The cron writes off expired batches. 10%/25% markdowns at ≤ 60/≤ 30 days, with priceGuard having the final say. | integration + E2E |
| 10.2 AI price check | 8 s, Zod-validated second opinion on admin price saves and a daily scan. Falls back to "rules check only". | integration |
| Coupons | PERCENT/FLAT codes with a minimum order. Checked again inside the checkout transaction, then priceGuard decides. | unit + integration + E2E |
| Chatbot + tickets | Rule-based Quick help mode: suggest, answer, ticket after confirmation. | unit + integration + E2E |

## Known limits

- No API key on the live site, so the AI price check and the chatbot run without a model. Model-driven chat action selection isn't built yet; the chat is rule-based only.
- No seed product has a YouTube video; add links in the admin form.
- The cart shows list prices; an expiry markdown is applied (and shown) on the product page and in the order.
