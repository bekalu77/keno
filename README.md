# Fast Keno Star (Telegram mini app, Vercel)

Public keno-bingo rounds: 20 s to choose cards (one owner per card), then a 20-ball draw from 01-60 plus a star ball. Works as a Telegram mini app and as a normal web page (login through the bot).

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

## Bot wallet commands
`/balance`, `/history`, `/buy`, `/sell <coins>`, `/withdraw <amount> <payout details>`, `/paysupport`, `/help` (admins also get `/pending`).
**Demo mode is the default**: `/buy` gives free demo coins (once per 24 h) and `/sell` / `/withdraw` are switched off.
**Real-money mode** (`REAL_MONEY=1`) only after you have the legal side sorted (licence, age/KYC checks, tax):
- `/buy` sells coin packs for Telegram Stars (XTR; Telegram requires Stars for digital goods in bots). Each payment is credited once.
- `/sell` turns coins into a cash balance (needs wagering of at least what was bought), `/withdraw` creates a request that an admin approves with a button after paying the user outside Telegram. Cash is held when requested and returned if rejected.
- Env: `REAL_MONEY=1`, `ADMIN_IDS=123,456` (Telegram user ids), optional `SELL_RATE_CENTS` (default 0.8), `MIN_WITHDRAW` (default 10), `CASH_LABEL` (default USD), `SUPPORT_TEXT`.
After deploying, open `/api/setup?key=SETUP_KEY` again so Telegram also sends payment events and the command menu is registered.
