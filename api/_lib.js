// Shared helpers for the Vercel serverless API. Files starting with "_" are not exposed as routes.
const crypto = require('crypto');
const BOT = (process.env.BOT_TOKEN || '').trim();
const RURL = process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL;
const RTOK = process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN;
const DEV = process.env.DEV === '1';
const C = { lobbyMs: 20000, drawMs: 1200, draws: 20, resultMs: 7000, maxNum: 60, cards: 60, maxCards: 1,
  bets: [1, 5, 10, 25, 100], payRC: 10, payDG: 5, star: 2, refund: 1, start: 100 };   // welcome coins for a new registration
const EPOCH = Date.UTC(2026, 0, 1);
const hm = (k, s) => crypto.createHmac('sha256', k).update(s);
const SECRET = hm('keno-game', BOT || 'dev-only-secret').digest();
const sign = s => hm(SECRET, s).digest('hex');
const whSecret = () => sign('webhook');
const base = req => ((process.env.WEBAPP_URL || '').trim() || 'https://' + req.headers.host).replace(/\/+$/, '');   // no trailing slash
const ok = (res, o) => res.status(200).json(o);
const fail = (res, e, s = 401) => res.status(s).json({ error: e });

// ---- Upstash Redis over REST (works from serverless functions, no connections to manage)
async function R(cmd) {
  const r = await fetch(RURL, { method: 'POST', headers: { authorization: 'Bearer ' + RTOK }, body: JSON.stringify(cmd) });
  const j = await r.json(); if (j.error) throw new Error(j.error); return j.result;
}
async function RP(cmds) {
  const r = await fetch(RURL + '/pipeline', { method: 'POST', headers: { authorization: 'Bearer ' + RTOK }, body: JSON.stringify(cmds) });
  return (await r.json()).map(x => { if (x.error) throw new Error(x.error); return x.result; });
}
const pairs = a => { const o = {}; for (let i = 0; i < (a || []).length; i += 2) o[a[i]] = a[i + 1]; return o; };
const clMap = (arr, uid) => { const o = {}; for (const [c, v] of Object.entries(pairs(arr))) { const [u, b] = v.split(':'); o[c] = u === String(uid) ? [1, +b] : [2, 0]; } return o; };
const tg = (m, b) => fetch(`https://api.telegram.org/bot${BOT}/${m}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b) }).then(r => r.json());

// ---- Rounds are a pure function of the clock: no timers, no server memory
const clock = (now = Date.now()) => {
  const period = C.lobbyMs + C.draws * C.drawMs + C.resultMs, n = now - EPOCH, r = Math.floor(n / period), off = n - r * period;
  const dEnd = C.lobbyMs + C.draws * C.drawMs; let phase = 'lobby', left = C.lobbyMs - off;
  if (off >= dEnd) { phase = 'result'; left = period - off; } else if (off >= C.lobbyMs) { phase = 'draw'; left = dEnd - off; }
  return { r, off, period, phase, left, shown: phase === 'lobby' ? 0 : Math.min(C.draws, Math.floor((off - C.lobbyMs) / C.drawMs)) };
};
// Cards and draw order are derived from a secret + round number. Only balls already "drawn" by the clock are ever sent out.
function prng(seed) {
  let c = 0, p = 32, b; const u32 = () => { if (p >= 32) { b = hm(SECRET, seed + ':' + c++).digest(); p = 0; } const v = b.readUInt32BE(p); p += 4; return v; };
  return n => { const lim = Math.floor(4294967296 / n) * n; let v; do v = u32(); while (v >= lim); return v % n; };
}
const shuf = (a, rnd) => { for (let i = a.length - 1; i > 0; i--) { const j = rnd(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const pool = () => Array.from({ length: C.maxNum }, (_, i) => i + 1);
const cardNums = (r, i) => { const n = shuf(pool(), prng(`card:${r}:${i}`)).slice(0, 24); n.splice(12, 0, 0); return n; };
const drawOrder = r => shuf([...pool(), -1], prng('draw:' + r)).slice(0, C.draws);   // -1 is the star ball
const LINES = [];
for (let k = 0; k < 5; k++) LINES.push({ t: 'rc', c: [0, 1, 2, 3, 4].map(x => k * 5 + x) });
for (let k = 0; k < 5; k++) LINES.push({ t: 'rc', c: [0, 1, 2, 3, 4].map(x => x * 5 + k) });
LINES.push({ t: 'dg', c: [0, 6, 12, 18, 24] }, { t: 'dg', c: [4, 8, 12, 16, 20] });
function prize(nums, drawn, bet) {
  const star = drawn.includes(-1), m = nums.map(n => n === 0 || drawn.includes(n)); let rc = 0, dg = 0;
  for (const L of LINES) if (L.c.every(i => m[i])) L.t === 'rc' ? rc++ : dg++;
  let win = rc * bet * C.payRC * (star ? C.star : 1) + dg * bet * C.payDG, note = rc + dg ? `${rc + dg} line(s)` : 'no lines';
  if (!rc && !dg && star) { win += bet * C.refund; note = '★ money back'; }
  return { win, note };
}
async function rowsFor(r, uid) {
  const cl = pairs(await R(['HGETALL', 'claims:' + r])), drawn = drawOrder(r), rows = [];
  for (const [card, v] of Object.entries(cl)) {
    const [o, bet] = v.split(':'); if (o !== String(uid)) continue;
    const p = prize(cardNums(r, +card), drawn, +bet); rows.push({ card: +card, win: p.win, note: p.note });
  }
  return rows;
}
// Credit a player's finished rounds exactly once (HSETNX guard), whenever they next show up.
async function settleUser(uid, now = Date.now()) {
  const k = clock(now), rs = (await R(['SMEMBERS', 'pend:' + uid])) || [];
  for (const x of rs) {
    const r = +x; if (r > k.r || (r === k.r && k.phase !== 'result')) continue;
    const win = (await rowsFor(r, uid)).reduce((a, b) => a + b.win, 0);
    if (win > 0 && (await R(['HSETNX', 'cred:' + r, String(uid), win])) === 1) { await R(['HINCRBY', 'u:' + uid, 'bal', win]); await R(['EXPIRE', 'cred:' + r, 604800]); }
    await R(['SREM', 'pend:' + uid, x]);
  }
}

// ---- Auth: Telegram initData (mini app), or a signed session token (web login via the bot)
function verifyInit(d) {
  if (!BOT) return { e: 'no_token' };
  try {
    const p = new URLSearchParams(d), hash = p.get('hash'); p.delete('hash');
    const str = [...p.entries()].map(([k, v]) => k + '=' + v).sort().join('\n');
    const h = hm(hm('WebAppData', BOT).digest(), str).digest('hex');
    if (h !== hash) return { e: 'bad_signature' };
    if (Date.now() / 1000 - Number(p.get('auth_date')) > 86400) return { e: 'expired' };
    return { u: JSON.parse(p.get('user')) };
  } catch { return { e: 'bad_signature' }; }
}
const mkTok = id => { const x = id + '.' + (Date.now() + 30 * 864e5); return x + '.' + sign('s:' + x); };
const readTok = t => { const [id, e, s] = String(t || '').split('.'); return s && s === sign('s:' + id + '.' + e) && Date.now() < +e ? +id : null; };
async function auth(req) {
  const h = String(req.headers.authorization || '');
  if (h.startsWith('Bearer ')) { const id = readTok(h.slice(7)); return id ? { id } : { e: 'session_expired' }; }
  if (DEV && h.startsWith('dev ')) {
    const [id, name] = h.slice(4).split(':');
    await RP([['HSETNX', 'u:' + id, 'bal', C.start], ['HSET', 'u:' + id, 'name', name || 'Dev']]);
    return { id: +id, tok: mkTok(+id) };
  }
  if (h.startsWith('tma ')) {
    const v = verifyInit(h.slice(4)); if (v.e) return { e: v.e };
    if (!(await R(['HGET', 'u:' + v.u.id, 'name']))) return { e: 'register' };   // must have shared contact with the bot
    return { id: v.u.id, tok: mkTok(v.u.id) };
  }
  return { e: BOT || DEV ? 'no_initdata' : 'no_token' };
}
module.exports = { BOT, DEV, C, R, RP, pairs, clMap, tg, clock, cardNums, drawOrder, prize, rowsFor, settleUser, auth, mkTok, readTok, whSecret, base, ok, fail };
