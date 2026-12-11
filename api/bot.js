const L = require('./_lib');
const ENV = process.env, REAL = ENV.DEMO !== '1';                       // real-money rules and wording by default; DEMO=1 is for play-money testing
const ADMINS = (ENV.ADMIN_IDS || '').split(',').map(s => s.trim()).filter(Boolean);
const CUR = ENV.CASH_LABEL || 'ETB', CONTACT = ENV.CONTACT || '@beky_t', BUY = Number(ENV.COIN_BUY || 1), SELL = Number(ENV.COIN_SELL || 0.8);
const W = { packs: ENV.STARS === '1' ? [{ stars: 50, coins: 500 }, { stars: 100, coins: 1100 }, { stars: 250, coins: 3000 }] : null,   // optional Telegram Stars packs
  demoTopup: 500, demoEveryMs: 864e5, rateCents: SELL * 100, minWithdrawCents: Math.round(Number(ENV.MIN_WITHDRAW || 100) * 100), minDeposit: Number(ENV.MIN_DEPOSIT || 50), turnover: 1 };
const num = n => Number(n).toLocaleString('en-US'), money = c => (c / 100).toFixed(2) + ' ' + CUR;
const send = (chat, text, extra) => L.tg('sendMessage', { chat_id: chat, text, ...extra });
const row = async id => L.pairs(await L.R(['HGETALL', 'u:' + id]));
const tx = (id, text) => L.RP([['LPUSH', 'tx:' + id, Date.now() + '|' + text], ['LTRIM', 'tx:' + id, 0, 29]]);
const kb = { keyboard: [[{ text: '📱 Share contact', request_contact: true }]], resize_keyboard: true, one_time_keyboard: true };
const askLogin = (chat, n) => send(chat, '🔐 Log in to the Fast Keno website?\nOnly confirm if you just started this yourself on the site.',
  { reply_markup: { inline_keyboard: [[{ text: '✅ Yes, log me in', callback_data: 'ok:' + n }]] } });
const HOW = () => `🎯 HOW TO PLAY\nTap Play, pick one card and press Ready. 20 balls are drawn from 01-${L.C.maxNum}. Complete a line to win: outer rows and columns ${L.C.payOuter}x your bet; the middle row, middle column and both diagonals (only 4 numbers needed) ${L.C.payCenter}x. 🎁 Fun match: 3 or 4 numbers in a line pays ${L.C.payFun}x. Once in every ${L.C.starEvery} rounds a ⭐ star ball is drawn: rows and columns pay double, and a card with no win gets its bet back. Bets: ${L.C.bets.join(', ')} coins, one card per round.`;
const RATES = () => `💱 EXCHANGE RATES\nBuy: 1 coin = ${BUY} ${CUR}\nSell: 1 coin = ${SELL} ${CUR}\nNew players get ${L.C.start} coins when they register.`;
const DEPOSIT = id => `💳 HOW TO DEPOSIT\n1. Send your ID (${id}) and the amount you want to deposit (minimum ${W.minDeposit} ${CUR}) to ${CONTACT}.\n2. Pay the way ${CONTACT} tells you.\n3. When the payment is confirmed your coins are added and you get a message here.`;
const WITHDRAW = () => `💸 HOW TO WITHDRAW\n1. /sell <coins> turns coins into cash balance. You must have deposited at least once and played through your deposits and welcome bonus first.\n2. /withdraw <amount> <how to pay you>, for example: /withdraw 200 Telebirr 09xxxxxxxx (minimum ${W.minWithdrawCents / 100} ${CUR}).\n3. ${CONTACT} reviews the request and pays you, and you get a message here. Your cash is held until then and returned if the request is rejected.`;
const CMDS = admin => `📋 COMMANDS\n/balance - your coins and cash\n/history - recent activity\n/deposit - how to add coins\n/sell <coins> - coins to cash balance\n/withdraw <amount> <details> - request a payout\n/rates - exchange rates\n/id - your Telegram ID\n/paysupport - payment help\n/help - this message` + (admin ? '\n\nAdmin:\n/credit <user_id> <coins> - confirm a deposit\n/pending - open withdrawals' : '');
const HELP = (id, admin) => ['🎰 FAST KENO STAR\nA real-money game for adults. Play responsibly.', HOW(), RATES(), DEPOSIT(id), WITHDRAW(), CMDS(admin), `📞 Support: ${CONTACT}`].join('\n\n');
const noCash = chat => send(chat, '🎮 Demo mode: coins are game credits with no cash value, so selling and withdrawing are switched off.');
const wdButtons = n => ({ inline_keyboard: [[{ text: '✅ Paid', callback_data: `wd:ok:${n}` }, { text: '❌ Reject', callback_data: `wd:no:${n}` }]] });

async function wallet(chat, id, cmd, args, play) {
  const u = await row(id), admin = ADMINS.includes(String(id));
  switch (cmd) {
    case '/start': return send(chat, `🎰 Welcome to Fast Keno Star!\nYou have ${num(u.bal || 0)} coins.\nTap Play to start, or send /help for rates, deposits and withdrawals.`, { reply_markup: play });
    case '/help': return send(chat, HELP(id, admin));
    case '/rates': return send(chat, RATES());
    case '/id': return send(chat, `🆔 Your Telegram ID: ${id}`);
    case '/balance': case '/bal': {
      let t = `💰 Coins: ${num(u.bal || 0)}\n🆔 ID: ${id}`;
      if (REAL) t += `\n💵 Cash balance: ${money(+u.cash || 0)}\n🎯 Played ${num(u.wag || 0)} of ${num(Math.ceil(((+u.bought || 0) + (+u.bonus || 0)) * W.turnover))} coins needed before you can sell`;
      else t += '\n\nDemo credits: no cash value.';
      return send(chat, t, { reply_markup: play });
    }
    case '/history': {
      const rows = await L.R(['LRANGE', 'tx:' + id, 0, 9]);
      return send(chat, rows.length ? '🧾 Recent activity\n' + rows.map(r => { const [ts, ...t] = r.split('|'); return new Date(+ts).toISOString().slice(0, 16).replace('T', ' ') + '  ' + t.join('|'); }).join('\n') : 'No wallet activity yet.');
    }
    case '/buy': case '/deposit': {
      if (!REAL) {
        const wait = W.demoEveryMs - (Date.now() - (+u.free || 0));
        if (wait > 0) return send(chat, `🎁 Next free demo top-up in about ${Math.ceil(wait / 36e5)} h.`);
        await L.RP([['HINCRBY', 'u:' + id, 'bal', W.demoTopup], ['HSET', 'u:' + id, 'free', Date.now()]]); await tx(id, `Demo top-up +${W.demoTopup} coins`);
        return send(chat, `🎁 +${W.demoTopup} demo coins added.`);
      }
      if (W.packs) return send(chat, '⭐ Buy coins with Telegram Stars:', { reply_markup: { inline_keyboard: W.packs.map((p, i) => [{ text: `${num(p.coins)} coins · ${p.stars} ⭐`, callback_data: 'buy:' + i }]) } });
      return send(chat, DEPOSIT(id) + '\n\n' + RATES());
    }
    case '/sell': {
      if (!REAL) return noCash(chat);
      if (!ADMINS.length) return send(chat, 'Cash-outs are not set up yet. Contact ' + CONTACT);
      const coins = Math.floor(+args[0]);
      if (!(coins > 0)) return send(chat, `Usage: /sell <coins>\nRate: 100 coins = ${money(100 * W.rateCents)}`);
      if (!(+u.bought > 0)) return send(chat, `Selling opens after your first deposit. Send /deposit to see how.`);
      const need = Math.ceil(((+u.bought || 0) + (+u.bonus || 0)) * W.turnover);
      if (coins > (+u.bal || 0)) return send(chat, 'You do not have that many coins.');
      if ((+u.wag || 0) < need) return send(chat, `Play first: you have played ${num(u.wag || 0)} of ${num(need)} coins required before selling.`);
      const cents = Math.floor(coins * W.rateCents); if (cents < 1) return send(chat, 'Amount too small.');
      if ((await L.R(['HINCRBY', 'u:' + id, 'bal', -coins])) < 0) { await L.R(['HINCRBY', 'u:' + id, 'bal', coins]); return send(chat, 'You do not have that many coins.'); }
      await L.R(['HINCRBY', 'u:' + id, 'cash', cents]); await tx(id, `Sold ${num(coins)} coins for ${money(cents)}`);
      return send(chat, `✅ Sold ${num(coins)} coins for ${money(cents)}.\nUse /withdraw to request a payout.`);
    }
    case '/withdraw': {
      if (!REAL) return noCash(chat);
      if (!ADMINS.length) return send(chat, 'Withdrawals are not set up yet. Contact ' + CONTACT);
      const cents = Math.round(parseFloat(args[0]) * 100), details = args.slice(1).join(' ').slice(0, 200);
      if (!(cents > 0) || details.length < 4) return send(chat, `Usage: /withdraw <amount> <how to pay you>\nExample: /withdraw 200 Telebirr 09xxxxxxxx\nMinimum: ${money(W.minWithdrawCents)}  ·  Your cash balance: ${money(+u.cash || 0)}`);
      if (cents < W.minWithdrawCents) return send(chat, `Minimum withdrawal is ${money(W.minWithdrawCents)}.`);
      if ((await L.R(['SET', 'wdpend:' + id, '1', 'NX'])) !== 'OK') return send(chat, 'You already have a withdrawal waiting for approval.');
      if ((await L.R(['HINCRBY', 'u:' + id, 'cash', -cents])) < 0) { await L.RP([['HINCRBY', 'u:' + id, 'cash', cents], ['DEL', 'wdpend:' + id]]); return send(chat, 'Not enough cash balance. Use /sell to turn coins into cash first.'); }
      const n = await L.R(['INCR', 'wd:seq']);
      await L.RP([['HSET', 'wd:' + n, 'uid', id, 'amt', cents, 'details', details, 'status', 'pending', 'ts', Date.now()], ['SADD', 'wd:open', n]]);
      await tx(id, `Withdrawal #${n} requested -${money(cents)}`);
      for (const a of ADMINS) await send(a, `💸 Withdrawal #${n}\nUser: ${u.name} (${id}) phone ${u.phone}\nAmount: ${money(cents)}\nPay to: ${details}`, { reply_markup: wdButtons(n) });
      return send(chat, `📨 Withdrawal #${n} for ${money(cents)} submitted. ${CONTACT} will review it and you will be notified here.`);
    }
    case '/credit': {                                                  // admin confirms a deposit made to the operator
      if (!admin) break;
      const uid = args[0], coins = Math.floor(+args[1]);
      if (!/^\d+$/.test(uid || '') || !(coins > 0)) return send(chat, 'Usage: /credit <user_id> <coins>');
      if (!(await L.R(['HGET', 'u:' + uid, 'name']))) return send(chat, 'That user is not registered.');
      await L.RP([['HINCRBY', 'u:' + uid, 'bal', coins], ['HINCRBY', 'u:' + uid, 'bought', coins]]); await tx(uid, `Deposit +${num(coins)} coins`);
      await send(uid, `✅ Deposit confirmed: +${num(coins)} coins added. Good luck!`);
      return send(chat, `Credited ${num(coins)} coins to ${uid}.`);
    }
    case '/pending': {
      if (!admin) break;
      const ids = await L.R(['SMEMBERS', 'wd:open']); if (!ids.length) return send(chat, 'No pending withdrawals.');
      for (const n of ids) { const w = L.pairs(await L.R(['HGETALL', 'wd:' + n])); await send(chat, `💸 #${n}: ${money(+w.amt)} to ${w.details} (user ${w.uid})`, { reply_markup: wdButtons(n) }); }
      return;
    }
    case '/paysupport': return send(chat, ENV.SUPPORT_TEXT || `For payment problems contact ${CONTACT} and include your ID: ${id}`);
  }
  return send(chat, 'Sorry, I do not know that command. Send /help to see everything.', { reply_markup: play });
}
async function paid(chat, id, sp) {
  const i = Number(String(sp.invoice_payload || '').replace('pack:', '')), p = W.packs && W.packs[i];
  if (!p || sp.currency !== 'XTR') return;
  if ((await L.R(['SET', 'charge:' + sp.telegram_payment_charge_id, '1', 'NX'])) !== 'OK') return;   // each payment is credited once
  await L.RP([['HINCRBY', 'u:' + id, 'bal', p.coins], ['HINCRBY', 'u:' + id, 'bought', p.coins]]); await tx(id, `Bought +${num(p.coins)} coins (${p.stars}⭐)`);
  return send(chat, `✅ +${num(p.coins)} coins added. Good luck!`);
}
async function onMessage(m, base) {
  if (!m || m.chat.type !== 'private') return;
  const chat = m.chat.id, id = m.from.id, play = { inline_keyboard: [[{ text: '🎰 Play Fast Keno', web_app: { url: base } }]] };
  if (m.successful_payment) return paid(chat, id, m.successful_payment);
  if (m.contact) {
    if (m.contact.user_id !== id) return send(chat, 'Please share your own contact using the button.');
    const rr = await L.RP([['HSETNX', 'u:' + id, 'bal', L.C.start], ['HSETNX', 'u:' + id, 'bonus', L.C.start], ['HSET', 'u:' + id, 'name', m.from.first_name || 'Player', 'phone', m.contact.phone_number, 'username', m.from.username || '']]);
    if (rr[0] === 1) await tx(id, `Welcome bonus +${L.C.start} coins`);
    await send(chat, '✅ You are registered.' + (rr[0] === 1 ? ` ${L.C.start} welcome coins added.` : ''), { reply_markup: { remove_keyboard: true } });
    const n = await L.R(['GET', 'pending:' + chat]);
    if (n) { await L.R(['DEL', 'pending:' + chat]); return askLogin(chat, n); }
    return send(chat, 'Tap Play to start. Send /help for rates, deposits and withdrawals.', { reply_markup: play });
  }
  const text = m.text || '', parts = text.trim().split(/\s+/), cmd = parts[0].split('@')[0].toLowerCase();
  const lg = /^\/start login_([a-f0-9]{16})/.exec(text), reg = await L.R(['HGET', 'u:' + id, 'name']);
  if (lg) { if (reg) return askLogin(chat, lg[1]); await L.R(['SET', 'pending:' + chat, lg[1], 'EX', 900]); }
  if (!reg) return send(chat, 'Welcome! Share your phone contact to register and start playing.', { reply_markup: kb });
  return wallet(chat, id, cmd, parts.slice(1), play);
}
async function onCallback(q) {
  const from = q.from.id, chat = q.message && q.message.chat.id;
  let x = /^ok:([a-f0-9]{16})$/.exec(q.data || '');
  if (x) {
    await L.tg('answerCallbackQuery', { callback_query_id: q.id });
    if (!(await L.R(['HGET', 'u:' + from, 'name']))) return;
    await L.R(['SET', 'login:' + x[1], String(from), 'EX', 600]);
    return q.message && L.tg('editMessageText', { chat_id: chat, message_id: q.message.message_id, text: '✅ Logged in. You can go back to the website.' });
  }
  if ((x = /^buy:(\d)$/.exec(q.data || ''))) {
    await L.tg('answerCallbackQuery', { callback_query_id: q.id }); const p = REAL && W.packs && W.packs[+x[1]]; if (!p || !chat) return;
    return L.tg('sendInvoice', { chat_id: chat, title: `${num(p.coins)} coins`, description: `${num(p.coins)} game coins`, payload: 'pack:' + x[1], currency: 'XTR', provider_token: '', prices: [{ label: `${num(p.coins)} coins`, amount: p.stars }] });
  }
  if ((x = /^wd:(ok|no):(\d+)$/.exec(q.data || ''))) {
    if (!ADMINS.includes(String(from))) return L.tg('answerCallbackQuery', { callback_query_id: q.id, text: 'Admins only' });
    const n = x[2], w = L.pairs(await L.R(['HGETALL', 'wd:' + n]));
    if (!w.uid || w.status !== 'pending' || (await L.R(['HSETNX', 'wd:' + n, 'done', 1])) !== 1) return L.tg('answerCallbackQuery', { callback_query_id: q.id, text: 'Already handled' });
    const ok = x[1] === 'ok';
    await L.RP([['HSET', 'wd:' + n, 'status', ok ? 'paid' : 'rejected'], ['SREM', 'wd:open', n], ['DEL', 'wdpend:' + w.uid]]);
    if (!ok) await L.R(['HINCRBY', 'u:' + w.uid, 'cash', +w.amt]);
    await tx(w.uid, ok ? `Withdrawal #${n} paid ${money(+w.amt)}` : `Withdrawal #${n} rejected, ${money(+w.amt)} returned`);
    await send(w.uid, ok ? `✅ Withdrawal #${n} (${money(+w.amt)}) has been paid.` : `❌ Withdrawal #${n} was rejected. ${money(+w.amt)} is back in your cash balance.`);
    await L.tg('answerCallbackQuery', { callback_query_id: q.id, text: ok ? 'Marked paid' : 'Rejected and refunded' });
    return L.tg('editMessageText', { chat_id: chat, message_id: q.message.message_id, text: q.message.text + `\n\n${ok ? '✅ PAID' : '❌ REJECTED'} by ${q.from.first_name}` });
  }
  return L.tg('answerCallbackQuery', { callback_query_id: q.id });
}
module.exports = async (req, res) => {
  if (req.headers['x-telegram-bot-api-secret-token'] !== L.whSecret()) return res.status(403).end();
  try {
    const u = req.body || {};
    if (u.pre_checkout_query) { const q = u.pre_checkout_query, i = Number(String(q.invoice_payload || '').replace('pack:', '')); await L.tg('answerPreCheckoutQuery', { pre_checkout_query_id: q.id, ok: REAL && !!(W.packs && W.packs[i]) && q.currency === 'XTR', error_message: 'This purchase is not available.' }); }
    else if (u.callback_query) await onCallback(u.callback_query); else await onMessage(u.message, L.base(req));
  } catch (e) { console.error(e); }
  res.status(200).json({ ok: true });   // always 200 so Telegram does not retry forever
};
