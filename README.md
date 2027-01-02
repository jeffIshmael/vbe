# Neon District

Type a prompt, get a driving game on the real streets of any city.

## Run it

```
npm install
npm run dev
```

No settings are needed on your own computer. Accounts and games are kept in a small database in `.data/`, sign-in codes are printed in the terminal, and the Credits page has a button that adds test credits.

## Put it live

Import the repository in Vercel and deploy. The front page and the starter games work at once. Then switch each part on in Settings > Environment Variables and redeploy. `.env.example` explains every name.

| To switch on | Add |
| --- | --- |
| Accounts and saved games | A Neon Postgres database from Vercel's Storage tab (sets `DATABASE_URL`). Tables are made on first use |
| Google sign-in | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`. Redirect address: `https://YOUR-SITE/api/google` |
| Email sign-in | `RESEND_API_KEY`, `EMAIL_FROM` |
| Selling credits | `CREDIT_PRICE`, `CREDIT_CURRENCY`, `MIN_CREDITS`, the AI key below, and `PAYSTACK_SECRET_KEY`, or `STRIPE_SECRET_KEY` with `STRIPE_WEBHOOK_SECRET`. Webhook address: `https://YOUR-SITE/api/webhook` (for Stripe, send `checkout.session.completed` and `checkout.session.async_payment_succeeded`) |
| The AI designer | `OPENROUTER_API_KEY`. Set a spending limit on the key |
| Test credits for yourself | `ADMIN_EMAILS` with your own sign-in email |

## Credits

Everyone starts with 0. Credits are measured during generation: `server/meter.js` turns what the AI work really cost into credits, by default 1 credit per US cent (`CREDITS_PER_DOLLAR`), rounded up. While a game is designed, the most it can take is set aside (`MAX_CREDITS_PER_GAME`, 20 by default), and what it did not use comes straight back. If the design fails or the test driver cannot win the game in three tries, everything comes back. While the AI is off there is no bill, so the site estimates one from the amount of text, and credits cannot be sold. Every change is a row in the `ledger` table.

## From prompt to game

1. `POST /api/brief` reads the prompt: which city, which kind of game, and whether it can be made.
2. The browser looks over the city's map and finds landmarks (`src/scout.ts`).
3. `POST /api/design` designs the game. The AI (`server/ai.js`) and the demo rules (`server/demo.js`) return the same fields, and `server/build-spec.js` turns them into a spec within the engine's limits (`shared/spec.js`).
4. The play page builds the city and a test driver plays the game at high speed (`src/test-drive.ts`). If it loses, the game is made fairer and tried again, three times at most. The clock is set from the winning drive.
5. The finished game, its settings and a cover picture taken during the test drive are saved, and it opens for everyone at `/g/<id>`.

## Where things are

| Path | What it does |
| --- | --- |
| `index.html`, `src/app.ts`, `src/app.css` | Front page, sign-in, New game, My games, Explore and Credits |
| `src/maker.ts` | From the prompt box to a finished design |
| `src/shelf.ts` | Game boxes, likes and lists |
| `src/globe.ts` | The globe and street map for choosing the place |
| `play.html`, `src/play.ts`, `src/open.ts` | Play page: finds the game and picks the engine |
| `src/main.ts` | The first engine (Three.js) |
| `godot/`, `src/godot.ts` | The Godot base game, and the page's side of it |
| `src/piece.ts` | Packs one square of a city for Godot |
| `src/overture.ts`, `src/live.ts`, `src/tile.ts`, `src/world.ts` | Load city streets and buildings around the car |
| `src/game.ts` | Rules for taxi, delivery, race and getaway games, and the test driver |
| `api/`, `server/` | Server side: `auth.js` accounts, `credits.js` payments, `games.js` making, saving and liking, `db.js` tables, `starters.js` the first games |
| `tools/check-server.mjs` | `npm run check:server` tests accounts, credits, games and payments against stand-in services |
| `tools/playtest.mjs` | `npm run build && npm run playtest` has the test driver play saved specs in hidden Chrome |
| `tools/cities.mjs` | Rebuilds the city list |

`/play?game=night-taxi-tokyo` opens a spec from `public/specs/`. Add `&stats` to see the frame rate, or `&bot` to let the test driver drive.

## The Godot base game

Add `?engine=godot` to a delivery or taxi game to play it in Godot, such as `/g/nairobi-pedal?engine=godot`. Races, getaways and games with police still use the first engine, which stays the default until the Godot games match it on phones.

The page sends the game its settings and its city in squares (`src/godot.ts` talks to `godot/scripts/source.gd`), so one export plays every city and every design. The exported files are in `public/godot/`, so you only need Godot to change the base game:

1. Install [Godot 4.7.2](https://godotengine.org/download) and its web export templates, then open the `godot/` folder.
2. Run `GODOT=/path/to/godot npm run build:godot`. It refreshes `public/godot/base.pck`.

`node tools/cut-city.mjs spec.json folder` saves a city as files, and `godot --headless --path godot -- --spec=spec.json --pieces=folder --test` has the test driver play it without a screen. `tools/models.mjs` and `tools/sounds.py` make the vehicles and sounds.

## Not built yet

Terms and privacy pages, reporting a game, and subscriptions.

## Map data

Streets and buildings are read live from [Overture Maps](https://overturemaps.org), which includes © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors' data under the ODbL. City search uses [GeoNames](https://www.geonames.org) (CC BY 4.0). Keep both credits on the pages. Many building heights are estimates.
