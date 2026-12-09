# Fast Keno Star (Telegram mini app)

Public keno-bingo rounds for Telegram: 20-second card selection (one owner per card), a 20-ball draw from 01-60 plus a star ball, Telegram contact registration.

## Run
    npm install
    BOT_TOKEN=<token from @BotFather> WEBAPP_URL=https://your-domain node server.js

Local test without Telegram: `DEV=1 node server.js`, then open `/?u=1` and `/?u=2` in two tabs.

Prizes, bets, number range and timings are in the `C` block at the top of `server.js`. Balances are demo credits stored in `users.json` (git-ignored).

## Deploy
`server.js` is a long-running Node server (WebSockets, round timers, bot polling), so it needs a host that keeps a process running, such as Render, Railway or Fly.io. It cannot run on Vercel serverless functions.
On Render: New > Blueprint > select this repo (uses `render.yaml`), set `BOT_TOKEN` and `WEBAPP_URL`, then check `https://YOUR-URL/health`.
Note: `users.json` is lost on redeploys unless the host has a persistent disk. Move users and balances to a database before real use.
