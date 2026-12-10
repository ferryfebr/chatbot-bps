'use strict';

const { getSql } = require('../lib/db');
const { prefilterCocok } = require('../lib/prefilter');

const MAX_BODY_BYTES = 4096;
const MAX_MESSAGE_CHARS = 500;
const UPSTREAM_TIMEOUT_MS = 55000;

const FALLBACK = {
  reply: 'Maaf, layanan sedang sibuk. Silakan coba lagi beberapa saat lagi.',
  sources: []
};

function sendJson(res, status, payload) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(payload));
}

let prefilterCache = { at: 0, data: null };

function toArray(value) {
  if (Array.isArray(value)) {
    return value;
  }
  if (typeof value === 'string') {
    try {
      const parsed = JSON.parse(value);
      return Array.isArray(parsed) ? parsed : [];
    } catch (error) {
      return [];
    }
  }
  return [];
}

async function loadPrefilterData() {
  if (prefilterCache.data && Date.now() - prefilterCache.at < 30000) {
    return prefilterCache.data;
  }
  const sql = getSql();
  const [configRows, templateRows, glossaryRows] = await Promise.all([
    sql`SELECT daftar_kata_data FROM template_config WHERE id = 1`,
    sql`SELECT id, aktif, blok_jika_data, frasa, balasan, maks_kata, regex_kata_pertama, status FROM templates WHERE status <> 'draft' ORDER BY updated_at ASC`,
    sql`SELECT id, istilah, alias, kata_kunci, definisi, sumber, status FROM glosarium WHERE status = 'approved' ORDER BY updated_at ASC`
  ]);
  const config = configRows[0] || {};
  const data = {
    daftarKataData: toArray(config.daftar_kata_data),
    templates: templateRows.map((row) => Object.assign({}, row, {
      frasa: toArray(row.frasa),
      balasan: toArray(row.balasan)
    })),
    istilah: glossaryRows.map((row) => Object.assign({}, row, {
      alias: toArray(row.alias),
      kata_kunci: toArray(row.kata_kunci)
    }))
  };
  prefilterCache = { at: Date.now(), data };
  return data;
}

function parseBody(req) {
  return new Promise((resolve) => {
    if (req.body !== undefined && req.body !== null) {
      if (Buffer.isBuffer(req.body)) {
        try {
          resolve(JSON.parse(req.body.toString('utf8')));
        } catch (error) {
          resolve(null);
        }
        return;
      }
      if (typeof req.body === 'object') {
        resolve(req.body);
        return;
      }
      try {
        resolve(JSON.parse(String(req.body)));
      } catch (error) {
        resolve(null);
      }
      return;
    }

    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
      if (Buffer.byteLength(raw, 'utf8') > MAX_BODY_BYTES) {
        raw = '';
        req.destroy();
      }
    });
    req.on('end', () => {
      try {
        resolve(JSON.parse(raw || '{}'));
      } catch (error) {
        resolve(null);
      }
    });
    req.on('error', () => resolve(null));
  });
}

module.exports = async function handler(req, res) {
  if (req.method === 'OPTIONS') {
    res.statusCode = 204;
    res.end();
    return;
  }

  if (req.method !== 'POST') {
    sendJson(res, 405, { reply: 'Metode tidak diizinkan.', sources: [] });
    return;
  }

  const contentLength = Number(req.headers['content-length'] || 0);
  if (contentLength > MAX_BODY_BYTES) {
    sendJson(res, 413, {
      reply: 'Percakapan terlalu panjang. Silakan mulai chat baru.',
      sources: []
    });
    return;
  }

  const body = await parseBody(req);
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    sendJson(res, 400, { reply: 'Format permintaan tidak valid.', sources: [] });
    return;
  }

  const message = body.message;
  if (typeof message !== 'string') {
    sendJson(res, 400, { reply: 'Format permintaan tidak valid.', sources: [] });
    return;
  }
  if (Array.from(message).length > MAX_MESSAGE_CHARS) {
    sendJson(res, 413, {
      reply: 'Pesan maksimal 500 karakter. Mohon ringkas pertanyaan Anda.',
      sources: []
    });
    return;
  }

  if (process.env.ENABLE_PREFILTER === 'true') {
    try {
      const data = await loadPrefilterData();
      const hit = prefilterCocok(message, data);
      if (hit && typeof hit.reply === 'string' && hit.reply.trim() !== '') {
        sendJson(res, 200, { reply: hit.reply, sources: [] });
        return;
      }
    } catch (error) {
      console.error('[api/chat] prefilter gagal, lanjut ke n8n:', error && error.message);
    }
  }

  const webhookUrl = process.env.N8N_WEBHOOK_URL;
  if (!webhookUrl) {
    console.error('[api/chat] N8N_WEBHOOK_URL belum diisi.');
    sendJson(res, 500, {
      reply: 'Server belum dikonfigurasi: N8N_WEBHOOK_URL belum diisi di environment Vercel.',
      sources: []
    });
    return;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), UPSTREAM_TIMEOUT_MS);

  let upstream;
  try {
    upstream = await fetch(webhookUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Accept': 'application/json'
      },
      body: JSON.stringify(body),
      signal: controller.signal
    });
  } catch (error) {
    console.error('[api/chat] gagal menghubungi n8n:', error && error.message);
    sendJson(res, 200, FALLBACK);
    return;
  } finally {
    clearTimeout(timer);
  }

  const raw = await upstream.text();
  if (!upstream.ok) {
    console.error('[api/chat] n8n HTTP', upstream.status, raw.slice(0, 500));
    sendJson(res, 200, FALLBACK);
    return;
  }

  let data;
  try {
    data = JSON.parse(raw);
  } catch (error) {
    console.error('[api/chat] respons n8n bukan JSON valid');
    sendJson(res, 200, FALLBACK);
    return;
  }

  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    sendJson(res, 200, FALLBACK);
    return;
  }
  if (typeof data.reply !== 'string' || data.reply.trim() === '') {
    console.error('[api/chat] respons n8n tanpa field reply');
    sendJson(res, 200, FALLBACK);
    return;
  }
  if (!Array.isArray(data.sources)) {
    data.sources = [];
  }

  sendJson(res, 200, data);
};

module.exports.config = {
  maxDuration: 60
};
