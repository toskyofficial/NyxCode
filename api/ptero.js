const crypto = require('crypto');

const HERO_BASE = 'https://pay.malawalipayment.web.id/payment';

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

function getEnvServers() {
  const raw = process.env.PTERO_SERVERS_JSON;
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch (e) {
    return [];
  }
}

function normalizeDomain(url) {
  return String(url || '').trim().replace(/\/+$/, '');
}

function cleanUsername(str) {
  const base = String(str || 'nyxuser')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')
    .slice(0, 12);
  const rand = crypto.randomBytes(2).toString('hex');
  return (base || 'nyx') + rand;
}

function randomPassword() {
  return crypto.randomBytes(6).toString('base64url');
}

function isPaid(data) {
  const d = (data && (data.data || data.result)) || data || {};
  const st = String(d.status || d.payment_status || (data && data.status) || '').toUpperCase();
  return ['PAID', 'SUCCESS', 'LUNAS', 'SETTLED', 'BERHASIL', 'DONE'].some((k) => st.includes(k));
}

async function pteroFetch(server, path, method = 'GET', body = null) {
  const domain = normalizeDomain(server.domain);
  const url = `${domain}/api/application${path}`;
  const res = await fetch(url, {
    method,
    headers: {
      'Authorization': `Bearer ${server.ptla}`,
      'Accept': 'Application/vnd.pterodactyl.v1+json',
      'Content-Type': 'application/json'
    },
    body: body ? JSON.stringify(body) : undefined
  });
  const text = await res.text();
  let json = {};
  try { json = JSON.parse(text); } catch (e) { json = { raw: text }; }
  if (!res.ok) {
    const detail = json.errors && json.errors[0] ? json.errors[0].detail : (json.message || `HTTP ${res.status}`);
    throw new Error(detail);
  }
  return json;
}

async function createPanelOnServer(server, { username, email, password, variantName, ram, disk, cpu }) {
  const nestId = Number(server.nestId) || 5;
  const eggId = Number(server.eggId) || 15;
  const locationId = Number(server.locationId) || 1;

  // 1. Fetch Egg info (docker image & startup command)
  const eggRes = await pteroFetch(server, `/nests/${nestId}/eggs/${eggId}`);
  const eggAttr = eggRes.attributes || {};
  const dockerImage = eggAttr.docker_image || 'ghcr.io/parkervcp/yolks:nodejs_18';
  const startup = eggAttr.startup || 'if [[ -d .git ]] && [[ {{AUTO_UPDATE}} == "1" ]]; then git pull; fi; node {{MAIN_FILE}}';

  // 2. Create User
  const userRes = await pteroFetch(server, '/users', 'POST', {
    email,
    username,
    first_name: username,
    last_name: 'NyxCode',
    language: 'en',
    password
  });
  const userId = userRes.attributes && userRes.attributes.id;
  if (!userId) throw new Error('Gagal mendapatkan user ID dari Pterodactyl.');

  // 3. Create Server
  const serverName = `NyxCode ${variantName || ''} - ${username}`.trim();
  const srvRes = await pteroFetch(server, '/servers', 'POST', {
    name: serverName,
    user: userId,
    egg: eggId,
    docker_image: dockerImage,
    startup,
    environment: {
      USER_UPLOAD: '0',
      AUTO_UPDATE: '0',
      CMD_RUN: 'npm start'
    },
    limits: {
      memory: Number(ram) || 0,
      swap: 0,
      disk: Number(disk) || 0,
      io: 500,
      cpu: Number(cpu) || 0
    },
    feature_limits: {
      databases: 1,
      backups: 1,
      allocations: 1
    },
    deploy: {
      locations: [locationId],
      dedicated_ip: false,
      port_range: []
    },
    start_on_completion: true
  });

  const srvAttr = srvRes.attributes || {};
  return {
    domain: normalizeDomain(server.domain),
    username,
    email,
    password,
    serverId: srvAttr.id || srvAttr.identifier || '-',
    serverName,
    usedServer: server.name || normalizeDomain(server.domain)
  };
}

module.exports = async function handler(req, res) {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  const action = getParam(req, 'action');
  const body = await readBody(req);

  // Test connection (Admin only)
  if (action === 'test') {
    const adminPass = process.env.ADMIN_PASSWORD || '';
    const provided = req.headers['x-admin-password'] || '';
    if (adminPass && provided !== adminPass) {
      return res.status(401).json({ ok: false, error: 'Akses ditolak.' });
    }
    const server = body.server;
    if (!server || !server.domain || !server.ptla) {
      return res.status(400).json({ ok: false, error: 'Domain dan PTLA wajib diisi.' });
    }
    try {
      const nestId = Number(server.nestId) || 5;
      const eggId = Number(server.eggId) || 15;
      const egg = await pteroFetch(server, `/nests/${nestId}/eggs/${eggId}`);
      return res.status(200).json({
        ok: true,
        eggName: (egg.attributes && egg.attributes.name) || 'Connected'
      });
    } catch (err) {
      return res.status(502).json({ ok: false, error: err.message });
    }
  }

  // Provision server after payment (with failover)
  if (action === 'provision') {
    const apikey = process.env.HERO_PAY_APIKEY || '';
    const idtrx = String(body.idtrx || '').trim();
    if (!idtrx) {
      return res.status(400).json({ ok: false, error: 'ID transaksi wajib disertakan.' });
    }
    if (!apikey) {
      return res.status(500).json({ ok: false, error: 'HERO_PAY_APIKEY belum diset di Vercel.' });
    }

    // Verify Hero Payment status on server before creating panel
    try {
      const chk = await fetch(`${HERO_BASE}/check?apikey=${encodeURIComponent(apikey)}&idtrx=${encodeURIComponent(idtrx)}`, {
        headers: { Accept: 'application/json' }
      });
      const chkData = await chk.json();
      if (!isPaid(chkData)) {
        return res.status(402).json({ ok: false, error: 'Pembayaran belum berstatus LUNAS.' });
      }
    } catch (err) {
      return res.status(502).json({ ok: false, error: 'Gagal memverifikasi status pembayaran ke Hero Payment.' });
    }

    // Prefer servers from Vercel ENV (secure), fallback to servers sent from admin config if ENV empty
    let pool = getEnvServers().filter((s) => s && s.active !== false && s.domain && s.ptla);
    if (!pool.length && Array.isArray(body.servers)) {
      pool = body.servers.filter((s) => s && s.active !== false && s.domain && s.ptla);
    }
    if (!pool.length) {
      return res.status(500).json({ ok: false, error: 'Belum ada server Pterodactyl aktif. Atur PTERO_SERVERS_JSON di Vercel atau tab Server Panel.' });
    }

    pool.sort((a, b) => (b.isPrimary ? 1 : 0) - (a.isPrimary ? 1 : 0));

    const username = cleanUsername(body.buyerName);
    const email = `${username}@nyxcode.local`;
    const password = randomPassword();
    const errors = [];

    for (const srv of pool) {
      try {
        const panel = await createPanelOnServer(srv, {
          username,
          email,
          password,
          variantName: body.variantName,
          ram: body.ram,
          disk: body.disk,
          cpu: body.cpu
        });
        return res.status(200).json({ ok: true, panel });
      } catch (err) {
        errors.push(`${srv.name || srv.domain}: ${err.message}`);
      }
    }

    return res.status(502).json({
      ok: false,
      error: `Semua server gagal (${errors.join(' | ')})`
    });
  }

  return res.status(400).json({ ok: false, error: 'Action tidak dikenali.' });
};
