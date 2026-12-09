const L = require('./_lib');
module.exports = async (req, res) => {
  let redis = false; try { redis = (await L.R(['PING'])) === 'PONG'; } catch {}
  const k = L.clock(); res.status(200).json({ ok: true, bot: !!L.BOT, redis, round: k.r, phase: k.phase, webapp: process.env.WEBAPP_URL || null });
};
