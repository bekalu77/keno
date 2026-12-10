const L = require('./_lib');
// One-time: https://YOUR-DOMAIN/api/setup?key=<SETUP_KEY>  registers the Telegram webhook and the Play menu button.
module.exports = async (req, res) => {
  const want = (process.env.SETUP_KEY || '').trim();
  if (!want || String(req.query.key || '').trim() !== want) return res.status(403).json({ error: 'forbidden', hint: 'the key in the URL does not match the SETUP_KEY variable' });
  if (req.query.info === '1') {   // diagnostics: what Telegram knows about the webhook (no secrets)
    const w = (await L.tg('getWebhookInfo', {})).result || {};
    return res.status(200).json({ url: w.url, pending: w.pending_update_count, lastError: w.last_error_message || null, lastErrorAt: w.last_error_date ? new Date(w.last_error_date * 1000).toISOString() : null });
  }
  const base = L.base(req);
  const a = await L.tg('setWebhook', { url: base + '/api/bot', secret_token: L.whSecret(), allowed_updates: ['message', 'callback_query', 'pre_checkout_query'], drop_pending_updates: true });
  const cm = await L.tg('setMyCommands', { commands: [['help', 'Rates, deposit, withdraw and all commands'], ['balance', 'Your coins and cash'], ['deposit', 'How to add coins'], ['sell', 'Sell coins for cash balance'], ['withdraw', 'Request a payout'], ['history', 'Recent wallet activity'], ['rates', 'Exchange rates'], ['id', 'Your Telegram ID'], ['paysupport', 'Payment help']].map(([command, description]) => ({ command, description })) });
  const b = await L.tg('setChatMenuButton', { menu_button: { type: 'web_app', text: 'Play', web_app: { url: base } } });
  res.status(200).json({ webhook: a.ok, menuButton: b.ok, commands: cm.ok, url: base, note: a.description || b.description || 'done' });
};
