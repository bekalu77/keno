const L = require('./_lib');
// One-time: https://YOUR-DOMAIN/api/setup?key=<SETUP_KEY>  registers the Telegram webhook and the Play menu button.
module.exports = async (req, res) => {
  if (!process.env.SETUP_KEY || req.query.key !== process.env.SETUP_KEY) return res.status(403).json({ error: 'forbidden' });
  if (req.query.info === '1') {   // diagnostics: what Telegram knows about the webhook (no secrets)
    const w = (await L.tg('getWebhookInfo', {})).result || {};
    return res.status(200).json({ url: w.url, pending: w.pending_update_count, lastError: w.last_error_message || null, lastErrorAt: w.last_error_date ? new Date(w.last_error_date * 1000).toISOString() : null });
  }
  const base = L.base(req);
  const a = await L.tg('setWebhook', { url: base + '/api/bot', secret_token: L.whSecret(), allowed_updates: ['message', 'callback_query'], drop_pending_updates: true });
  const b = await L.tg('setChatMenuButton', { menu_button: { type: 'web_app', text: 'Play', web_app: { url: base } } });
  res.status(200).json({ webhook: a.ok, menuButton: b.ok, url: base, note: a.description || b.description || 'done' });
};
