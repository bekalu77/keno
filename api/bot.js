const L = require('./_lib');
const kb = { keyboard: [[{ text: '📱 Share contact', request_contact: true }]], resize_keyboard: true, one_time_keyboard: true };
const askLogin = (chat, n) => L.tg('sendMessage', { chat_id: chat, text: '🔐 Log in to the Fast Keno website?\nOnly confirm if you just started this yourself on the site.',
  reply_markup: { inline_keyboard: [[{ text: '✅ Yes, log me in', callback_data: 'ok:' + n }]] } });
async function onMessage(m, base) {
  if (!m || m.chat.type !== 'private') return;
  const chat = m.chat.id, id = m.from.id, play = { inline_keyboard: [[{ text: '🎰 Play Fast Keno', web_app: { url: base } }]] };
  if (m.contact) {
    if (m.contact.user_id !== id) return L.tg('sendMessage', { chat_id: chat, text: 'Please share your own contact using the button.' });
    await L.RP([['HSETNX', 'u:' + id, 'bal', L.C.start], ['HSET', 'u:' + id, 'name', m.from.first_name || 'Player', 'phone', m.contact.phone_number, 'username', m.from.username || '']]);
    await L.tg('sendMessage', { chat_id: chat, text: '✅ You are registered.', reply_markup: { remove_keyboard: true } });
    const n = await L.R(['GET', 'pending:' + chat]);
    if (n) { await L.R(['DEL', 'pending:' + chat]); return askLogin(chat, n); }
    return L.tg('sendMessage', { chat_id: chat, text: 'Tap below to play.', reply_markup: play });
  }
  const lg = /^\/start login_([a-f0-9]{16})/.exec(m.text || ''), reg = await L.R(['HGET', 'u:' + id, 'name']);
  if (lg) { if (reg) return askLogin(chat, lg[1]); await L.R(['SET', 'pending:' + chat, lg[1], 'EX', 900]); }
  if (reg) return L.tg('sendMessage', { chat_id: chat, text: 'Welcome back!', reply_markup: play });
  return L.tg('sendMessage', { chat_id: chat, text: 'Welcome! Share your phone contact to register and start playing.', reply_markup: kb });
}
async function onCallback(q) {
  const x = /^ok:([a-f0-9]{16})$/.exec(q.data || ''); await L.tg('answerCallbackQuery', { callback_query_id: q.id });
  if (!x || !(await L.R(['HGET', 'u:' + q.from.id, 'name']))) return;
  await L.R(['SET', 'login:' + x[1], String(q.from.id), 'EX', 600]);
  if (q.message) await L.tg('editMessageText', { chat_id: q.message.chat.id, message_id: q.message.message_id, text: '✅ Logged in. You can go back to the website.' });
}
module.exports = async (req, res) => {
  if (req.headers['x-telegram-bot-api-secret-token'] !== L.whSecret()) return res.status(403).end();
  try { const u = req.body || {}; if (u.callback_query) await onCallback(u.callback_query); else await onMessage(u.message, L.base(req)); } catch (e) { console.error(e); }
  res.status(200).json({ ok: true });   // always 200 so Telegram does not retry forever
};
