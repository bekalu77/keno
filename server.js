// Fast Keno Star: game server + Telegram bot.  Node 18+,  npm i ws
// ENV: BOT_TOKEN (from @BotFather), WEBAPP_URL (public https URL of this server), PORT, DEV=1 (local testing only)
const http = require('http'), fs = require('fs'), crypto = require('crypto'), path = require('path');
const { WebSocketServer } = require('ws');
const TOKEN = process.env.BOT_TOKEN, WEBAPP = process.env.WEBAPP_URL, PORT = process.env.PORT || 3000, DEV = process.env.DEV === '1';
const C = { lobbyMs: 20000, drawMs: 1200, draws: 20, maxNum: 60, cards: 60, maxCards: 4, bets: [1, 5, 10, 25, 100],
  payRC: 10, payDG: 5, star: 2, refund: 1, start: 1000 };
const DBF = path.join(__dirname, 'users.json');
let users = {}; try { users = JSON.parse(fs.readFileSync(DBF)); } catch {}
const save = () => fs.writeFileSync(DBF, JSON.stringify(users, null, 1));
const J = JSON.stringify, rnd = n => crypto.randomInt(n);
const shuf = a => { for (let i = a.length - 1; i > 0; i--) { const j = rnd(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const pool = () => Array.from({ length: C.maxNum }, (_, i) => i + 1);
const mkCard = () => { const n = shuf(pool()).slice(0, 24); n.splice(12, 0, 0); return n; };
const LINES = [];
for (let k = 0; k < 5; k++) LINES.push({ t: 'rc', c: [0, 1, 2, 3, 4].map(x => k * 5 + x) });
for (let k = 0; k < 5; k++) LINES.push({ t: 'rc', c: [0, 1, 2, 3, 4].map(x => x * 5 + k) });
LINES.push({ t: 'dg', c: [0, 6, 12, 18, 24] }, { t: 'dg', c: [4, 8, 12, 16, 20] });

// ---- Telegram initData verification (https://core.telegram.org/bots/webapps#validating-data-received-via-the-mini-app)
function verify(initData) {
  try {
    const p = new URLSearchParams(initData), hash = p.get('hash'); p.delete('hash');
    const str = [...p.entries()].map(([k, v]) => k + '=' + v).sort().join('\n');
    const secret = crypto.createHmac('sha256', 'WebAppData').update(TOKEN).digest();
    const h = crypto.createHmac('sha256', secret).update(str).digest('hex');
    if (h !== hash || Date.now() / 1000 - Number(p.get('auth_date')) > 86400) return null;
    return JSON.parse(p.get('user'));
  } catch { return null; }
}

// ---- Rounds
let R, rid = 0;
const wss = new WebSocketServer({ noServer: true });
const each = f => { for (const ws of wss.clients) if (ws.user && ws.readyState === 1) f(ws); };
const left = () => Math.max(0, R.endsAt - Date.now());
const mine = (c, ws) => (c.owner ? (c.owner === ws.user.id ? 1 : 2) : 0);
function sendRound(ws) {
  ws.send(J({ t: 'round', id: R.id, phase: R.phase, left: left(), drawn: R.drawn, bal: ws.user.balance,
    cards: R.cards.map(c => ({ id: c.id, nums: c.nums, o: mine(c, ws), bet: c.owner === ws.user.id ? c.bet : 0 })) }));
}
function newRound() {
  R = { id: ++rid, phase: 'lobby', endsAt: Date.now() + C.lobbyMs, drawn: [], star: false,
    cards: Array.from({ length: C.cards }, (_, id) => ({ id, nums: mkCard(), owner: null, bet: 0 })),
    order: shuf([...pool(), -1]).slice(0, C.draws) };      // -1 is the star ball
  each(sendRound);
  setTimeout(startDraw, C.lobbyMs);
}
function startDraw() {
  R.phase = 'draw'; each(ws => ws.send(J({ t: 'phase', phase: 'draw', left: 0 })));
  let i = 0;
  const timer = setInterval(() => {
    const n = R.order[i++]; R.drawn.push(n); if (n < 0) R.star = true;
    each(ws => ws.send(J({ t: 'ball', n })));
    if (i >= C.draws) { clearInterval(timer); setTimeout(settle, 1200); }
  }, C.drawMs);
}
function settle() {
  R.phase = 'result'; const rows = {};
  for (const c of R.cards) {
    if (!c.owner) continue;
    const m = c.nums.map(n => n === 0 || R.drawn.includes(n)); let rc = 0, dg = 0;
    for (const L of LINES) if (L.c.every(i => m[i])) L.t === 'rc' ? rc++ : dg++;
    let win = rc * c.bet * C.payRC * (R.star ? C.star : 1) + dg * c.bet * C.payDG, note = rc + dg ? `${rc + dg} line(s)` : 'no lines';
    if (!rc && !dg && R.star) { win += c.bet * C.refund; note = '★ money back'; }
    users[c.owner].balance += win; (rows[c.owner] ??= []).push({ card: c.id, win, note });
  }
  save();
  each(ws => { const r = rows[ws.user.id] || []; ws.send(J({ t: 'result', rows: r, win: r.reduce((a, x) => a + x.win, 0), bal: ws.user.balance, star: R.star })); });
  setTimeout(newRound, 7000);
}
function claim(ws, id, bet) {
  const c = R.cards[id], u = ws.user;
  if (R.phase !== 'lobby' || !c || c.owner || !C.bets.includes(bet) || u.balance < bet) return ws.send(J({ t: 'err', e: 'Card not available' }));
  if (R.cards.filter(x => x.owner === u.id).length >= C.maxCards) return ws.send(J({ t: 'err', e: `Max ${C.maxCards} cards` }));
  c.owner = u.id; c.bet = bet; u.balance -= bet; save(); broadcastTaken(c);
}
function release(ws, id) {
  const c = R.cards[id]; if (R.phase !== 'lobby' || !c || c.owner !== ws.user.id) return;
  ws.user.balance += c.bet; c.owner = null; c.bet = 0; save(); broadcastTaken(c);
}
function broadcastTaken(c) { each(ws => { ws.send(J({ t: 'taken', card: c.id, o: mine(c, ws), bet: c.owner === ws.user.id ? c.bet : 0 })); ws.send(J({ t: 'bal', bal: ws.user.balance })); }); }

wss.on('connection', ws => {
  ws.on('message', raw => {
    let m; try { m = JSON.parse(raw); } catch { return; }
    if (m.t === 'auth') {
      const d = String(m.initData || '');
      const tu = DEV && d.startsWith('dev:') ? { id: Number(d.split(':')[1]) || 1, first_name: d.split(':')[2] || 'Dev' } : verify(d);
      if (!tu) return ws.send(J({ t: 'err', e: 'Open this game from Telegram' }));
      let u = users[tu.id];
      if (!u && DEV) { u = users[tu.id] = { id: tu.id, name: tu.first_name, phone: 'dev', balance: C.start }; save(); }
      if (!u) return ws.send(J({ t: 'register' }));              // not registered through the bot yet
      ws.user = u; ws.send(J({ t: 'hello', cfg: C, name: u.name })); return sendRound(ws);
    }
    if (!ws.user) return;
    if (m.t === 'claim') claim(ws, m.card | 0, m.bet | 0);
    if (m.t === 'release') release(ws, m.card | 0);
  });
});

// ---- HTTP (serves the mini app) + WebSocket upgrade
const server = http.createServer((req, res) => {
  if (req.url.split('?')[0] === '/') { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); return res.end(fs.readFileSync(path.join(__dirname, 'index.html'))); }
  res.writeHead(404); res.end();
});
server.on('upgrade', (req, sock, head) => wss.handleUpgrade(req, sock, head, ws => wss.emit('connection', ws, req)));

// ---- Telegram bot (long polling): /start asks for the user's contact, the contact message registers them
const tg = (m, b) => fetch(`https://api.telegram.org/bot${TOKEN}/${m}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: J(b) }).then(r => r.json());
const playBtn = { inline_keyboard: [[{ text: '🎰 Play Fast Keno', web_app: { url: WEBAPP } }]] };
async function onMsg(m) {
  if (!m || m.chat.type !== 'private') return;
  const chat_id = m.chat.id;
  if (m.contact) {
    if (m.contact.user_id !== m.from.id) return tg('sendMessage', { chat_id, text: 'Please share your own contact using the button.' });
    const u = users[m.from.id] ??= { id: m.from.id, balance: C.start };
    Object.assign(u, { name: m.from.first_name, phone: m.contact.phone_number, username: m.from.username || null }); save();
    await tg('sendMessage', { chat_id, text: '✅ You are registered.', reply_markup: { remove_keyboard: true } });
    return tg('sendMessage', { chat_id, text: 'Tap below to play.', reply_markup: playBtn });
  }
  if (users[m.from.id]) return tg('sendMessage', { chat_id, text: 'Welcome back!', reply_markup: playBtn });
  tg('sendMessage', { chat_id, text: 'Welcome! Share your phone contact to register and start playing.',
    reply_markup: { keyboard: [[{ text: '📱 Share contact', request_contact: true }]], resize_keyboard: true, one_time_keyboard: true } });
}
async function poll() {
  await tg('setChatMenuButton', { menu_button: { type: 'web_app', text: 'Play', web_app: { url: WEBAPP } } });
  for (let off = 0; ;) {
    try { const r = await tg('getUpdates', { offset: off, timeout: 30, allowed_updates: ['message'] });
      for (const u of r.result || []) { off = u.update_id + 1; onMsg(u.message).catch(console.error); }
    } catch { await new Promise(r => setTimeout(r, 3000)); }
  }
}
if (TOKEN && WEBAPP) poll(); else console.warn('BOT_TOKEN / WEBAPP_URL not set: bot disabled' + (DEV ? ' (DEV mode)' : ''));
if (!TOKEN && !DEV) console.warn('Without BOT_TOKEN nobody can authenticate. Use DEV=1 for local tests.');
newRound(); server.listen(PORT, () => console.log('Fast Keno on :' + PORT));
