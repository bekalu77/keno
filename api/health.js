const L = require('./_lib');
module.exports = async (req, res) => {
  let redis = false, redisError = null; try { redis = (await L.R(['PING'])) === 'PONG'; } catch (e) { redisError = String(e.message).slice(0, 100); }
  const k = L.clock(), env = process.env;
  res.status(200).json({ ok: true, bot: !!L.BOT, redis, redisError, hasRedisVars: !!((env.UPSTASH_REDIS_REST_URL || env.KV_REST_API_URL) && (env.UPSTASH_REDIS_REST_TOKEN || env.KV_REST_API_TOKEN)), hasSetupKey: !!env.SETUP_KEY, round: k.r, phase: k.phase, webapp: env.WEBAPP_URL || null });
};
