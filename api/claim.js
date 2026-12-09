const L = require('./_lib');
module.exports = async (req, res) => {
  try {
    const a = await L.auth(req); if (a.e) return L.fail(res, a.e);
    const b = req.body || {}, k = L.clock(), card = b.card | 0, bet = b.bet | 0, uid = a.id, key = 'claims:' + k.r, ub = 'u:' + uid;
    if (b.round !== k.r || k.phase !== 'lobby') return L.fail(res, 'Round closed', 409);
    if (card < 0 || card >= L.C.cards) return L.fail(res, 'Bad card', 400);
    if (b.action === 'release') {
      const cur = await L.R(['HGET', key, card]);
      if (!cur || cur.split(':')[0] !== String(uid)) return L.fail(res, 'Not your card', 409);
      if ((await L.R(['HDEL', key, card])) === 1) await L.R(['HINCRBY', ub, 'bal', +cur.split(':')[1]]);
    } else {
      if (!L.C.bets.includes(bet)) return L.fail(res, 'Bad bet', 400);
      const cl = L.pairs(await L.R(['HGETALL', key]));
      if (cl[card]) return L.fail(res, 'Card already taken', 409);
      if (Object.values(cl).filter(v => v.split(':')[0] === String(uid)).length >= L.C.maxCards) return L.fail(res, 'Max ' + L.C.maxCards + ' cards', 409);
      if ((await L.R(['HINCRBY', ub, 'bal', -bet])) < 0) { await L.R(['HINCRBY', ub, 'bal', bet]); return L.fail(res, 'Not enough credits', 409); }
      if ((await L.R(['HSETNX', key, card, uid + ':' + bet])) !== 1) { await L.R(['HINCRBY', ub, 'bal', bet]); return L.fail(res, 'Card already taken', 409); }
      await L.RP([['EXPIRE', key, 604800], ['SADD', 'pend:' + uid, k.r]]);
    }
    const [cl2, bal] = await Promise.all([L.R(['HGETALL', key]), L.R(['HGET', ub, 'bal'])]);
    L.ok(res, { cl: L.clMap(cl2, uid), bal: Number(bal) });
  } catch (e) { console.error(e); L.fail(res, 'Server error', 500); }
};
