const BASE_URL = 'https://pay.malawalipayment.web.id/payment';

function getParam(req, name) {
  try {
    const u = new URL(req.url || '', 'https://localhost');
    return u.searchParams.get(name) || (req.query && req.query[name]) || '';
  } catch (e) {
    return (req.query && req.query[name]) || '';
  }
}

async function readBody(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  if (typeof req.body === 'string') {
    try { return JSON.parse(req.body); } catch (e) { return {}; }
  }
  return new Promise((resolve) => {
    let raw = '';
    req.on('data', (chunk) => { raw += chunk; });
    req.on('end', () => {
      try { resolve(JSON.parse(raw || '{}')); } catch (e) { resolve({}); }
    });
    req.on('error', () => resolve({}));
  });
}

module.exports = async function handler(req, res) {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  const apikey = process.env.HERO_PAY_APIKEY || '';
  const aliasPw = process.env.HERO_PAY_ALIAS_PASSWORD || '';
  const adminUser = process.env.ADMIN_USERNAME || 'LutsV';
  const adminPass = process.env.ADMIN_PASSWORD || '';
  const action = getParam(req, 'action');

  if (action === 'login') {
    const body = await readBody(req);
    if (!adminPass) {
      return res.status(500).json({ ok: false, error: 'ADMIN_PASSWORD belum diset di Vercel.' });
    }
    if (body.username === adminUser && body.password === adminPass) {
      return res.status(200).json({ ok: true, username: adminUser });
    }
    return res.status(401).json({ ok: false, error: 'Username atau password salah.' });
  }

  const provided = req.headers['x-admin-password'] || '';
  if (!adminPass || provided !== adminPass) {
    return res.status(401).json({ error: 'Akses ditolak.' });
  }

  if (!apikey) {
    return res.status(500).json({ error: 'HERO_PAY_APIKEY belum diset.' });
  }

  try {
    if (action === 'mutasi') {
      const limit = Number(getParam(req, 'limit')) || 10;
      const target = `${BASE_URL}/mutasi-user?apikey=${encodeURIComponent(apikey)}&limit=${encodeURIComponent(limit)}`;
      const upstream = await fetch(target, { headers: { Accept: 'application/json' } });
      const data = await upstream.json();
      return res.status(upstream.status).json(data);
    }

    if (action === 'alias') {
      const invoice = getParam(req, 'invoice').trim().toUpperCase();
      if (!invoice) return res.status(400).json({ error: 'Invoice alias wajib diisi.' });
      const target = `${BASE_URL}/alias/update?apikey=${encodeURIComponent(apikey)}&pw=${encodeURIComponent(aliasPw)}&invoice=${encodeURIComponent(invoice)}`;
      const upstream = await fetch(target, { headers: { Accept: 'application/json' } });
      const data = await upstream.json();
      return res.status(upstream.status).json(data);
    }

    return res.status(400).json({ error: 'Action tidak dikenali.' });
  } catch (err) {
    return res.status(502).json({ error: 'Gagal menghubungi Hero Payment.' });
  }
};
