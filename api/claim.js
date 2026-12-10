const L = require('./_lib');
// actions: claim (also swaps your card when you already hold one, or changes your bet), release, ready (locks your pick for the round)
module.exports = async (req, res) => {
  try {
    const a = await L.auth(req); if (a.e) return L.fail(res, a.e);
    const b = req.body || {}, k = L.clock(), card = b.card | 0, bet = b.bet | 0, uid = String(a.id), key = 'claims:' + k.r, rk = 'ready:' + k.r, ub = 'u:' + uid;
    if (b.round !== k.r || k.phase !== 'lobby') return L.fail(res, 'Round closed', 409);
    if ((await L.R(['HGET', rk, uid])) === '1') return L.fail(res, 'You are ready: your pick is locked', 409);
    const cl = L.pairs(await L.R(['HGETALL', key])), mine = Object.keys(cl).filter(c => cl[c].split(':')[0] === uid);
    let ready = false;
    if (b.action === 'ready') {
      if (!mine.length) return L.fail(res, 'Pick a card first', 409);
      await L.RP([['HSET', rk, uid, 1], ['EXPIRE', rk, 604800]]); ready = true;
    } else if (b.action === 'release') {
      if (cl[card] === undefined || !mine.includes(String(card))) return L.fail(res, 'Not your card', 409);
      if ((await L.R(['HDEL', key, card])) === 1) await L.RP([['HINCRBY', ub, 'bal', +cl[card].split(':')[1]], ['HINCRBY', ub, 'wag', -cl[card].split(':')[1]]]);
    } else {
      if (card < 0 || card >= L.C.cards) return L.fail(res, 'Bad card', 400);
      if (!L.C.bets.includes(bet)) return L.fail(res, 'Bad bet', 400);
      const own = mine.includes(String(card)), other = cl[card] !== undefined && !own;
      if (other) return L.fail(res, 'Card already taken', 409);
      const swap = !own && mine.length >= L.C.maxCards;                       // holding a card already
      if (swap && L.C.maxCards !== 1) return L.fail(res, 'Max ' + L.C.maxCards + ' cards', 409);
      const old = own ? card : swap ? +mine[0] : null, oldBet = old !== null ? +cl[old].split(':')[1] : 0;
      const bal = Number(await L.R(['HGET', ub, 'bal']));
      if (bal + oldBet < bet) return L.fail(res, 'Not enough credits', 409);
      if (own) { if (oldBet !== bet) { await L.R(['HSET', key, card, uid + ':' + bet]); await L.RP([['HINCRBY', ub, 'bal', oldBet - bet], ['HINCRBY', ub, 'wag', bet - oldBet]]); } }   // change bet
      else {
        if ((await L.R(['HSETNX', key, card, uid + ':' + bet])) !== 1) return L.fail(res, 'Card already taken', 409);
        if (old !== null) await L.R(['HDEL', key, old]);                      // swap: old card goes back to the pool
        await L.RP([['HINCRBY', ub, 'bal', oldBet - bet], ['HINCRBY', ub, 'wag', bet - oldBet]]);   // wag = total staked (needed before cash-out)
        await L.RP([['EXPIRE', key, 604800], ['SADD', 'pend:' + uid, k.r]]);
      }
    }
    const [cl2, bal] = await Promise.all([L.R(['HGETALL', key]), L.R(['HGET', ub, 'bal'])]);
    L.ok(res, { cl: L.clMap(cl2, uid), bal: Number(bal), ready });
  } catch (e) { console.error(e); L.fail(res, 'Server error', 500); }
};
