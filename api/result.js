const L = require('./_lib');
module.exports = async (req, res) => {
  try {
    const a = await L.auth(req); if (a.e) return L.fail(res, a.e);
    const r = +req.query.r, k = L.clock();
    if (!(r < k.r || (r === k.r && k.phase === 'result'))) return L.fail(res, 'Not finished', 409);
    const rows = await L.rowsFor(r, a.id); await L.settleUser(a.id);
    const bal = Number(await L.R(['HGET', 'u:' + a.id, 'bal']));
    L.ok(res, { rows, win: rows.reduce((s, x) => s + x.win, 0), bal, star: L.drawOrder(r).includes(-1) });
  } catch (e) { console.error(e); L.fail(res, 'Server error', 500); }
};
