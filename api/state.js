const L = require('./_lib');
// Polled by the client. Cheap: during the draw it needs no database reads at all.
module.exports = async (req, res) => {
  try {
    const a = await L.auth(req); if (a.e) return L.fail(res, a.e);
    const k = L.clock(), full = req.query.full === '1' || +req.query.r !== k.r;
    const out = { round: k.r, phase: k.phase, left: k.left, cfg: L.C, tok: a.tok, drawn: L.drawOrder(k.r).slice(0, k.shown) };
    if (full) {
      await L.settleUser(a.id);
      out.cards = Array.from({ length: L.C.cards }, (_, i) => ({ id: i, nums: L.cardNums(k.r, i) }));
      out.bal = Number(await L.R(['HGET', 'u:' + a.id, 'bal']));
    }
    if (full || k.phase === 'lobby') out.cl = L.clMap(await L.R(['HGETALL', 'claims:' + k.r]), a.id);
    L.ok(res, out);
  } catch (e) { console.error(e); L.fail(res, 'Server error', 500); }
};
