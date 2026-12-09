const crypto = require('crypto'), L = require('./_lib');
// Web login without Telegram initData: POST creates a one-time link into the bot, GET ?n=<nonce> waits for the user's confirmation there.
module.exports = async (req, res) => {
  try {
    if (req.method === 'POST') {
      let name = (process.env.BOT_USERNAME || '').replace('@', '') || await L.R(['GET', 'botname']);
      if (!name) { name = ((await L.tg('getMe', {})).result || {}).username; if (name) await L.R(['SET', 'botname', name]); }
      const nonce = crypto.randomBytes(8).toString('hex');
      return L.ok(res, { url: `https://t.me/${name}?start=login_${nonce}`, nonce });
    }
    const n = String(req.query.n || ''); if (!/^[a-f0-9]{16}$/.test(n)) return L.fail(res, 'bad', 400);
    const uid = await L.R(['GET', 'login:' + n]); if (!uid) return L.ok(res, { wait: 1 });
    await L.R(['DEL', 'login:' + n]); L.ok(res, { token: L.mkTok(+uid) });
  } catch (e) { console.error(e); L.fail(res, 'Server error', 500); }
};
