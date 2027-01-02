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
| Selling credits | `CREDIT_PRICE`, `CREDIT_CURRENCY`, `MIN_CREDITS`, the AI key below, and `STRIPE_SECRET_KEY` with `STRIPE_WEBHOOK_SECRET` (see "Stripe"), or `PAYSTACK_SECRET_KEY` with the webhook address `https://YOUR-SITE/api/webhook` |
| The AI designer | `OPENROUTER_API_KEY`. Set a spending limit on the key |
| The AI team that makes Godot games | The AI designer and accounts above, then `BUILDER_URL` and `BUILDER_KEY` (see "The AI team") |
| Test credits for yourself | `ADMIN_EMAILS` with your own sign-in email |

## Stripe

1. Put your test key (`sk_test_...`) in `.env` as `STRIPE_SECRET_KEY`.
2. Run `npm run stripe:setup -- https://YOUR-SITE`. It checks the key with Stripe, has Stripe report payments to `/api/webhook`, and writes `STRIPE_WEBHOOK_SECRET` into `.env`.
3. Add both to Vercel with `CREDIT_PRICE`, `CREDIT_CURRENCY` and `ADMIN_EMAILS`, and redeploy.
4. Sign in with an `ADMIN_EMAILS` address and buy credits with card 4242 4242 4242 4242, any future date and any CVC.

With a test key, only those addresses can buy on the live site, since test cards cost nothing and the AI does. For real payments, repeat the steps with the live key after emptying `STRIPE_WEBHOOK_SECRET`. To add the webhook by hand instead, send `checkout.session.completed` and `checkout.session.async_payment_succeeded` to `https://YOUR-SITE/api/webhook`. Refunding a payment in Stripe does not take the credits back.

## Credits

Everyone starts with 0. Credits are measured during generation: `server/meter.js` turns what the AI work really cost into credits, by default 1 credit per US cent (`CREDITS_PER_DOLLAR`), rounded up. While a game is designed, the most it can take is set aside (`MAX_CREDITS_PER_GAME`, 20 by default, or `MAX_CREDITS_PER_TEAM_GAME`, 300 by default, for a game made by the AI team), and what it did not use comes straight back. If the design fails or the test driver cannot win the game in three tries, everything comes back. While the AI is off there is no bill, so the site estimates one from the amount of text, and credits cannot be sold. Every change is a row in the `ledger` table.

## From prompt to game

1. `POST /api/brief` reads the prompt: which city, which kind of game, and whether it can be made.
2. The browser looks over the city's map and finds landmarks (`src/scout.ts`).
3. `POST /api/design` designs the game. The AI (`server/ai.js`) and the demo rules (`server/demo.js`) return the same fields, and `server/build-spec.js` turns them into a spec within the engine's limits (`shared/spec.js`).
4. The play page builds the city and a test driver plays the game at high speed (`src/test-drive.ts`). If it loses, the game is made fairer and tried again, three times at most. The clock is set from the winning drive.
5. The finished game, its settings and a cover picture taken during the test drive are saved, and it opens for everyone at `/g/<id>`.

Races and getaways are made this way. So are deliveries and taxi games until the AI team below is switched on.

## The AI team

With the builder on, delivery and taxi games are made in Godot by a team of agents, each a separate call to the AI through OpenRouter (`builder/team.py`):

1. The coordinator turns the prompt into a plan and gives every agent its part.
2. The game designer chooses the vehicle, weather, stops and goal.
3. At the same time, the real streets are cut from the map (no AI), the gameplay programmer writes `rules.gd` and the scenery artist writes `scenery.gd`. Both add to the tested base game in `godot/`, and `godot/scripts/rules.gd` lists what they may use.
4. The tester runs the game in Godot and has the test driver win it. An error goes back to the agent who wrote that line, twice at most. After that the game stops and every credit comes back.
5. The coordinator compares the game with the prompt and can ask for one change.

The player watches the steps and the credits at `/making?id=<game>`. Finished games need no export: the page sends the scripts to the base game, which compiles them.

Code written by the AI is kept apart. On Modal it runs in a container with no internet and no keys. In the browser it runs in a sandboxed frame (`public/stage.html`) that cannot read the page, its cookies or the site's private addresses. `codeProblems` in `shared/spec.js` also refuses scripts that reach outside the game.

### Switch it on

You need Python 3.11 or newer.

1. Copy `.env.example` to `.env` and fill in `OPENROUTER_API_KEY`, `MODAL_TOKEN_ID` and `MODAL_TOKEN_SECRET`.
2. Run `npm install`.
3. Run `npm run builder:deploy`. The first time, it installs Modal's tool in `.venv-modal/` inside this folder. It puts the builder on your Modal account and writes `BUILDER_URL` and `BUILDER_KEY` into `.env`.
4. Add `OPENROUTER_API_KEY`, `BUILDER_URL` and `BUILDER_KEY` to Vercel and redeploy. The Modal tokens stay on your computer.

Run step 3 again after changing anything in `builder/`, `godot/`, `shared/` or the keys.

### Try it without keys

`node tools/fake-ai.mjs` stands in for OpenRouter on port 8788, and `npm run builder` is the builder without Modal, on port 8787. It needs `GODOT` set to your Godot 4.7.2. Put these in `.env` for both the site and the builder: `OPENROUTER_API_KEY=x`, `OPENROUTER_BASE_URL=http://127.0.0.1:8788`, `BUILDER_URL=http://127.0.0.1:8787`, `BUILDER_KEY=x`. `npm run builder` runs AI-written code on your own computer without Modal's walls, so use it for testing only.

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
| `builder/` | The AI team: `team.py` the agents, `play.py` Godot, `llm.py` OpenRouter, `app.py` Modal, `local.py` the same without Modal |
| `server/build.js` | Starts the builder, takes in its reports, settles credits |
| `tools/check-server.mjs` | `npm run check:server` tests accounts, credits, games and payments against stand-in services |
| `tools/playtest.mjs` | `npm run build && npm run playtest` has the test driver play saved specs in hidden Chrome |
| `tools/cities.mjs` | Rebuilds the city list |

`/play?game=night-taxi-tokyo` opens a spec from `public/specs/`. Add `&stats` to see the frame rate, or `&bot` to let the test driver drive.

## The Godot base game

Games made by the AI team always play in Godot. Add `?engine=godot` to any other delivery or taxi game to try it there, such as `/g/nairobi-pedal?engine=godot`. Races, getaways and games with police still use the first engine, which stays the default for the rest until the Godot games match it on phones.

The page sends the game its settings and its city in squares (`src/godot.ts` talks to `godot/scripts/source.gd`), so one export plays every city and every design. The exported files are in `public/godot/`, so you only need Godot to change the base game:

1. Install [Godot 4.7.2](https://godotengine.org/download) and its web export templates, then open the `godot/` folder.
2. Run `GODOT=/path/to/godot npm run build:godot`. It refreshes `public/godot/base.pck`.

`node tools/cut-city.mjs spec.json folder` saves a city as files, and `godot --headless --path godot -- --spec=spec.json --pieces=folder --test` has the test driver play it without a screen. `tools/models.mjs` and `tools/sounds.py` make the vehicles and sounds.

## Not built yet

Terms and privacy pages, reporting a game, and subscriptions.

## Map data

Streets and buildings are read live from [Overture Maps](https://overturemaps.org), which includes © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors' data under the ODbL. City search uses [GeoNames](https://www.geonames.org) (CC BY 4.0). Keep both credits on the pages. Many building heights are estimates.
