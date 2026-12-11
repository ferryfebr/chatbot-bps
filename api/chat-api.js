'use strict';

const { getSql } = require('../lib/db');
const { prefilterCocok } = require('../lib/prefilter');

const MAX_BODY_BYTES = 64 * 1024;
const MAX_MESSAGE_CHARS = 500;
const UPSTREAM_TIMEOUT_MS = 55000;

const TOPIC_WORDS = /(inflasi|ihk|harga|kemiskinan|miskin|gini|ketimpangan|pengangguran|tpt|tenaga kerja|penduduk|kependudukan|populasi|pdrb|ekonomi|ipm|pembangunan manusia|harapan hidup|pendidikan)/i;
const FOLLOW_UP_START = /^(kalau|kalo|bagaimana|gimana|berapa|yang|tahun|untuk|dan|itu|nya|terus|lalu|sedangkan|trus|lanjut|lanjutkan)\b/i;
const CATALOG_QUERY = /(data\s+apa\s+saja|apa\s+saja\s+data|data\s+(apa\s+)?yang\s+(anda\s+)?miliki|data\s+tersedia|rentang\s+tahun|cakupan\s+data|daftar\s+data|dari\s+tahun\s+berapa|sampai\s+tahun\s+berapa|tahun\s+berapa\s+(saja|ke))/i;

function buildContextualMessage(body) {
  const message = String(body && body.message ? body.message : '').trim();
  if (message === '' || !Array.isArray(body.history) || body.history.length === 0) {
    return message;
  }
  if (TOPIC_WORDS.test(message) || CATALOG_QUERY.test(message)) {
    return message;
  }

  const isFollowUp = FOLLOW_UP_START.test(message)
    || (/\b(20\d{2})\b/.test(message) && message.split(/\s+/).length <= 6);
  if (!isFollowUp) {
    return message;
  }

  const previous = [...body.history].reverse().find((item) => {
    if (!item || item.role !== 'user') {
      return false;
    }
    const content = String(item.content || '').trim();
    return content !== '' && content !== message && TOPIC_WORDS.test(content);
  });
  if (!previous) {
    return message;
  }

  return String(previous.content).trim() + ' — lanjutan: ' + message;
}

const FALLBACK = {
  reply: 'Maaf, layanan sedang sibuk. Silakan coba lagi beberapa saat lagi.',
  sources: []
};

async function maybeAnswerCatalog(req, body) {
  const message = String(body && body.message ? body.message : '').trim();
  if (!CATALOG_QUERY.test(message)) {
    return null;
  }

  const staticReply = 'Data yang tersedia di SISTA mencakup topik inflasi, IPM, kemiskinan, kependudukan, pengangguran, dan PDRB, dengan rentang tahun 2018–2026.';
  const host = req.headers['x-forwarded-host'] || req.headers.host;
  const proto = String(req.headers['x-forwarded-proto'] || 'https').split(',')[0].trim() || 'https';
  if (!host) {
    return { reply: staticReply, sources: [] };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10000);
  try {
    const response = await fetch(proto + '://' + host + '/api/statistik-api?q=' + encodeURIComponent(message), {
      headers: { 'Accept': 'application/json' },
      signal: controller.signal
    });
    if (!response.ok) {
      return { reply: staticReply, sources: [] };
    }
    const data = await response.json();
    if (!data || typeof data.context !== 'string' || !data.context.includes('KATALOG DATA')) {
      return { reply: staticReply, sources: [] };
    }
    const context = data.context
      .replace(/^KATALOG DATA YANG TERSEDIA:\s*/i, '')
      .replace(/\nCATATAN:[\s\S]*$/i, '')
      .trim();
    return {
      reply: 'Berikut data yang tersedia di SISTA:\n\n' + context,
      sources: Array.isArray(data.sources) ? data.sources : []
    };
  } catch (error) {
    console.error('[api/chat] gagal mengambil katalog:', error && error.message);
    return { reply: staticReply, sources: [] };
  } finally {
    clearTimeout(timer);
  }
}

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

  const catalogAnswer = await maybeAnswerCatalog(req, body);
  if (catalogAnswer) {
    sendJson(res, 200, catalogAnswer);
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

  const outgoingBody = Object.assign({}, body, {
    message: buildContextualMessage(body)
  });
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
      body: JSON.stringify(outgoingBody),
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
