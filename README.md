# Fast Keno Star (Telegram mini app, Vercel)

Public keno-bingo rounds: 20 s to choose a card (one owner per card), a 20-ball draw from 01-99, a 4 s result check, then the result. Works as a Telegram mini app and as a normal web page (login through the bot).

## How it runs on Vercel
No server stays running. Rounds are a pure function of the clock (round = time / 51 s); cards and draw order are derived from a secret, and only balls already "drawn" by the clock are sent to clients. Claims, balances and users live in Redis (Upstash). The bot uses a webhook. The page polls `/api/state` every 1.5 s.

    public/index.html   client (mini app + web)
    api/state.js        poll: phase, countdown, cards, claims, drawn balls
    api/claim.js        claim / release a card (atomic, one owner per card)
    api/result.js       per-player result + credit winnings (once)
    api/login.js        web login link into the bot
    api/bot.js          Telegram webhook (contact registration, login confirm)
    api/setup.js        one-time webhook + menu-button setup
    api/health.js       status check
    legacy-ws-server/   previous always-on WebSocket version (Render, Railway, VPS)

## Setup
1. Vercel: import this repo (Framework: Other).
2. Project > Storage > Marketplace > Upstash Redis (free plan). Connect it to the project; it injects the REST URL and token.
3. Environment variables: `BOT_TOKEN` (from @BotFather), `SETUP_KEY` (any long random string), and `WEBAPP_URL` (your https domain, e.g. https://keno.example.com). Optional: `BOT_USERNAME`.
4. Redeploy, then open `https://YOUR-DOMAIN/api/setup?key=SETUP_KEY` once.
5. Check `https://YOUR-DOMAIN/api/health` (expects `"bot":true,"redis":true`), then open the bot and send /start.

Game numbers (range, prizes, bets, timings) are in `C` at the top of `api/_lib.js`. Balances are demo credits. Vercel Hobby is for non-commercial use.

## Bot wallet commands (real-money wording and rules by default; `DEMO=1` for play-money testing)
Players: `/help` (how to play, exchange rates, deposit and withdraw steps, support contact), `/balance`, `/history`, `/deposit` (or `/buy`), `/sell <coins>`, `/withdraw <amount> <how to pay you>`, `/rates`, `/id`, `/paysupport`.
Admins (`ADMIN_IDS`): `/credit <user_id> <coins>` confirms a deposit, `/pending` lists withdrawals; withdrawals also arrive with Paid / Reject buttons.
- New registrations get 100 coins (`C.start` in `api/_lib.js`). Selling needs at least one deposit and play-through of deposits plus the welcome bonus.
- Deposits: the player sends their ID and the amount to the contact (`CONTACT`, default @beky_t), who confirms with `/credit`. Optional Telegram Stars packs with `STARS=1`.
- Withdrawals: `/sell` turns coins into a cash balance, `/withdraw` holds that cash and asks an admin to pay the user outside Telegram; rejecting returns the cash.
- Env: `ADMIN_IDS` (numeric Telegram ids; each admin must have started the bot), `CASH_LABEL` (ETB), `COIN_BUY` (1), `COIN_SELL` (0.8), `MIN_DEPOSIT` (50), `MIN_WITHDRAW` (100), `CONTACT`, `SUPPORT_TEXT`, `DEMO`, `STARS`.
After changing the code, open `/api/setup?key=SETUP_KEY` once so the command menu and payment events are registered.

## Prizes (config in `C` in `api/_lib.js`; about 82% returned to players, checked by simulation)
- Outer rows and columns (5 numbers): 10x. Middle row, middle column and both diagonals (4 numbers, free centre): 5x.
- Fun match: 3 or 4 numbers in a line, no complete line: 2x (once per card).
- Star ball: appears in exactly one round out of every 50. Rows/columns pay double that round; a card with no win gets its bet back.
- Prizes are shown only on the playing screen, not while choosing a card.
