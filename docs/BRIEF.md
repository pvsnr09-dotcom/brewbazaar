## The business

BrewBazaar sells loose tea and coffee. Coffee comes in different roasts and grinds, and buyers choose by taste.

## Who uses it

- Shopper: picks a pack size and grind, buys
- Admin: adds teas and coffees, sees orders

## What you build (the minimum)

**8 core features (every brief has these):**

- Sign up and log in
- Product list that comes from your database
- Search or filter
- Product page
- Cart, saved in the database for each user
- Checkout with a fake payment (no real money)
- Order history for the user
- Admin page to add and edit products

**Also required for BrewBazaar:**

- Every product shows type, origin and taste notes
- Coffee has a roast level and a grind (whole bean, filter, espresso) picked before adding to the cart
- Pack sizes 100 g and 250 g, each with its own price and stock
- Filter by tea or coffee, origin and taste

## Data to start with

- At least 25 products, both tea and coffee
- Each product has: name, type, origin, taste notes, roast (coffee), pack sizes and prices, image

## Done when

- Coffee cannot be added without picking a grind
- Changing pack size changes the price
- A user places an order and the stock for that pack drops
- The admin adds a new product and it appears on the store

## Once the above is done, work on these

Ideas to take BrewBazaar further. Do as many as you can, in any order. Your own ideas count too.

| Idea                            | Done when                                                                                                                                                                                                                                                                                                                                                                        |
| ------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Roles and private pages         | Every user has a role, user or admin, saved in the database. Only an admin can open the admin pages or do admin actions, even by typing the admin page address directly. Cart, checkout and order history need a login; a logged-out visitor is sent to the login page. A user cannot see another user's order, even by changing the order id in the URL                         |
| Use my location                 | A "Use my location" button fills the city and pincode in the address form from the browser's location                                                                                                                                                                                                                                                                            |
| AI taste match                  | The user answers 3 questions: strong or light, with milk or black, favourite flavour. AI suggests 2 BrewBazaar products with a brewing tip for each                                                                                                                                                                                                                              |
| Brewing guide                   | Each product page shows water amount, temperature and steeping time                                                                                                                                                                                                                                                                                                              |
| Subscription                    | The user can repeat a product every month. The account page lists active subscriptions                                                                                                                                                                                                                                                                                           |
| Reviews, ratings and AI summary | Logged-in buyers can rate a product 1 to 5 and write a review. The page shows the average rating and the review count. When a product has 3 or more reviews, AI writes a "Customers say" summary: 2 to 3 sentences plus 3 to 4 short tags such as "Aroma: strong" or "Taste: bitter". It is labelled "AI-generated from customer reviews" and updates when a new review is added |

## What you submit

| Item       | What it is                                                                                                                                                                                                                      |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Live URL   | Public. No passcode. Must open in a private (incognito) window                                                                                                                                                                  |
| GitHub URL | Public repo, built from an empty folder                                                                                                                                                                                         |
| CLAUDE.md  | The rules and context you gave Claude Code for this project                                                                                                                                                                     |
| PLAN.md    | Your build plan: the steps, in order, written before you started prompting                                                                                                                                                      |
| logs/      | Every Claude Code session, saved with /export. Remove any keys or passwords before you push                                                                                                                                     |
| README.md  | Live URL, tech stack, database used, what you added beyond the minimum, and a test list: 8 to 10 things you checked, each marked Pass or Fail, including wrong use (for example "Checkout with an empty cart is blocked: Pass") |
