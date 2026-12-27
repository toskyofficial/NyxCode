const BASE_URL = 'https://pay.malawalipayment.web.id/payment';

function getParam(req, name) {
  try {
    const u = new URL(req.url || '', 'https://localhost');
    return u.searchParams.get(name) || (req.query && req.query[name]) || '';
  } catch (e) {
    return (req.query && req.query[name]) || '';
  }
}

module.exports = async function handler(req, res) {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  const apikey = process.env.HERO_PAY_APIKEY || '';
  if (!apikey) {
    return res.status(500).json({ error: 'HERO_PAY_APIKEY belum diset di Environment Variables Vercel.' });
  }

  const amountRaw = getParam(req, 'amount');
  const amount = Math.round(Number(amountRaw));
  if (!Number.isFinite(amount) || amount < 100) {
    return res.status(400).json({ error: 'Nominal pembayaran tidak valid.' });
  }

  try {
    const target = `${BASE_URL}/create?apikey=${encodeURIComponent(apikey)}&amount=${encodeURIComponent(amount)}`;
    const upstream = await fetch(target, { headers: { Accept: 'application/json' } });
    const data = await upstream.json();
    return res.status(upstream.status).json(data);
  } catch (err) {
    return res.status(502).json({ error: 'Gagal terhubung ke Hero Payment.' });
  }
};
