'use strict';

const { getSql } = require('../lib/db');
const { prefilterCocok } = require('../lib/prefilter');
const { buildChart, buildKondef } = require('../lib/chart');
const { buildFastAnswer, isComparisonIntent } = require('../lib/fast-answer');
const { attachChart } = require('../lib/comparison');
const { fetchComparisonRows } = require('../lib/comparison-store');

const MAX_BODY_BYTES = 64 * 1024;
const MAX_MESSAGE_CHARS = 500;
const UPSTREAM_TIMEOUT_MS = 55000;

const TOPIC_WORDS = /(inflasi|ihk|harga|kemiskinan|miskin|gini|ketimpangan|pengangguran|tpt|tpak|tenaga kerja|angkatan kerja|penduduk|kependudukan|populasi|pdrb|ekonomi|ipm|pembangunan manusia|harapan hidup|umur harapan|harapan lama sekolah|lama sekolah|pendidikan|p1|p2|kedalaman|keparahan|garis kemiskinan|uhh|hls|rls|pertumbuhan)/i;
const FOLLOW_UP_START = /^(kalau|kalo|bagaimana|gimana|berapa|yang|tahun|untuk|dan|itu|nya|terus|lalu|sedangkan|trus|lanjut|lanjutkan|terbaru|terkini|terakhir|sekarang)\b/i;
const CATALOG_QUERY = /(data\s+apa\s+saja|apa\s+saja\s+data|data\s+(apa\s+)?yang\s+(anda\s+)?miliki|data\s+tersedia|rentang\s+tahun|cakupan\s+data|daftar\s+data|dari\s+tahun\s+berapa|sampai\s+tahun\s+berapa|tahun\s+berapa\s+(saja|ke))/i;
const N8N_KNOWN_WORDS = /(inflasi|ihk|harga|kemiskinan|miskin|gini|ketimpangan|pengangguran|tpt|tenaga kerja|penduduk|kependudukan|populasi|pdrb|ekonomi|ipm|pembangunan manusia|harapan hidup|pendidikan|garis kemiskinan|p1|p2|kepadatan|rasio|laju|komoditas|andil|sekolah|pengeluaran|bekerja|jiwa|jenis kelamin|statistik|indeks|persen|persentase|kecamatan)/i;

function prepareN8nMessage(message) {
  const value = String(message || '').trim();
  if (value === '') return value;
  if (/\b20\d{2}\b/.test(value) || N8N_KNOWN_WORDS.test(value)) return value;
  if (TOPIC_WORDS.test(value)) return value + ' statistik';
  return value;
}

function buildContextualMessage(body) {
  const message = String(body && body.message ? body.message : '').trim();
  if (message === '' || !Array.isArray(body.history) || body.history.length === 0) {
    return message;
  }
  if (TOPIC_WORDS.test(message) || CATALOG_QUERY.test(message)) {
    return message;
  }

  const isFollowUp = FOLLOW_UP_START.test(message)
    || (/\b(20\d{2})\b/.test(message) && message.split(/\s+/).length <= 6)
    || /^(terbaru|terkini|terakhir|sekarang|tahun\s+ini)[?!.\s]*$/i.test(message);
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

  const previousText = String(previous.content).trim();
  const years = Array.from(new Set(Array.from(message.matchAll(/\b(20\d{2})\b/g), (m) => Number(m[1])))).sort((a, b) => a - b);
  const wantsLatest = /\b(terbaru|terkini|terakhir|sekarang)\b/i.test(message);
  const hasReplacement = years.length > 0 || wantsLatest;
  const residual = message
    .replace(/\b(kalau|kalo|bagaimana|gimana|berapa|yang|tahun|untuk|dan|itu|nya|terus|lalu|sedangkan|trus|lanjut|lanjutkan|terbaru|terkini|terakhir|sekarang|di|ke|dari|pada|aja|saja|ya|dong|sih|data)\b/gi, ' ')
    .replace(/[0-9\p{P}\p{S}]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (hasReplacement && residual === '') {
    const replacement = years.length ? years.join(' dan ') : 'terbaru';
    let newMessage = previousText;
    let changed = false;
    const patternTahun = /\btahun\s+(?:20\d{2}|terbaru|terkini|terakhir|sekarang)(?:\s*(?:dan|-|\u2013|sampai|hingga|s\/d)\s*20\d{2})*/iu;
    const patternAngka = /\b20\d{2}(?:\s*(?:dan|-|\u2013|sampai|hingga|s\/d)\s*20\d{2})*\b/u;
    if (patternTahun.test(newMessage)) {
      newMessage = newMessage.replace(patternTahun, 'tahun ' + replacement);
      changed = true;
    } else if (patternAngka.test(newMessage)) {
      newMessage = newMessage.replace(patternAngka, replacement);
      changed = true;
    }
    if (!changed) {
      newMessage = /\?\s*$/.test(newMessage)
        ? newMessage.replace(/\?\s*$/, ' tahun ' + replacement + '?')
        : newMessage + ' tahun ' + replacement;
    }
    if (newMessage.length <= 480) return newMessage;
  }

  const maxPrev = Math.max(60, 460 - message.length);
  const clippedPrevious = previousText.length > maxPrev ? previousText.slice(0, maxPrev) : previousText;
  return clippedPrevious + ' \u2014 lanjutan: ' + message;
}

const FALLBACK = {
  reply: 'Maaf, layanan sedang sibuk. Silakan coba lagi beberapa saat lagi.',
  sources: []
};

function isUnavailableReply(text) {
  const value = String(text || '').trim();
  if (value === '') return false;
  const head = Array.from(value).slice(0, 320).join('');
  const patterns = [
    /\bdata(?:\s+(?:tersebut|yang\s+(?:anda\s+)?(?:tanyakan|diminta|cari|dicari)|yang\s+dimaksud))?\s+(?:masih\s+)?(?:belum|tidak)\s+(?:tersedia|ada|ditemukan|tercatat|tersimpan|dipublikasikan)\b/iu,
    /\b(?:belum|tidak)\s+(?:ada\s+)?data\b/iu,
    /\b(?:belum|tidak)\s+tersedia\b/iu,
    /\binformasi(?:\s+tersebut)?\s+(?:belum|tidak)\s+(?:tersedia|ada|ditemukan)\b/iu,
    /\b(?:belum|tidak)\s+(?:memiliki|punya|menyediakan)\s+data\b/iu,
    /\b(?:not|no)\s+(?:data\s+)?available\b/iu,
    /\bdata\s+(?:not|isn't|is\s+not)\s+available\b/iu
  ];
  return patterns.some((pattern) => pattern.test(head));
}

function trimUnavailableReply(text) {
  let value = String(text || '').trim();
  if (!value || !isUnavailableReply(value)) return value;
  const paragraphs = value.split(/\n\s*\n/);
  let focus = '';
  for (const paragraph of paragraphs) {
    const candidate = paragraph.trim();
    if (candidate && isUnavailableReply(candidate)) {
      focus = candidate;
      break;
    }
  }
  if (!focus) focus = (paragraphs[0] || value).trim();
  const normalized = focus.replace(/([.!?])\s+/g, '$1\n');
  const sentences = normalized.split('\n').map((part) => part.trim()).filter(Boolean);
  if (!sentences.length) return focus;
  let unavailableIndex = 0;
  for (let i = 0; i < sentences.length; i += 1) {
    if (isUnavailableReply(sentences[i])) {
      unavailableIndex = i;
      break;
    }
  }
  const polite = /^(?:Silakan|Silahkan|Anda\s+(?:bisa|dapat|boleh)|Mohon|Kunjungi|Cek|Hubungi|Terima\s+kasih|Semoga)\b/iu;
  const kept = [];
  for (let i = 0; i < sentences.length; i += 1) {
    let sentence = sentences[i];
    if (i <= unavailableIndex) {
      const parts = sentence.split(/,\s*(?:namun|tetapi|akan\s+tetapi|sedangkan)\b/iu);
      if (parts.length > 1) {
        sentence = parts[0].replace(/[\s,;]+$/u, '');
        if (!/[.!?]$/u.test(sentence)) sentence += '.';
      }
      kept.push(sentence);
      continue;
    }
    const isPolite = polite.test(sentence) || /bps\.go\.id/i.test(sentence);
    if (isUnavailableReply(sentence) || isPolite) {
      kept.push(sentence);
      continue;
    }
    break;
  }
  return kept.join(' ').trim();
}

async function maybeAnswerCatalog(req, body) {
  const message = String(body && body.message ? body.message : '').trim();
  if (!CATALOG_QUERY.test(message)) {
    return null;
  }

  const staticReply = 'Data yang tersedia di SISTA mencakup inflasi, IPM, kemiskinan, kependudukan, pengangguran, PDRB, dan indikator makro lainnya sesuai data terbaru yang tersedia.';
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

  if (/\b(miskin\s+ekstrem|ekstrim)\b/iu.test(message)) {
    sendJson(res, 200, {
      reply: 'Indikator penduduk miskin ekstrem tidak ditampilkan di SISTA. Silakan tanyakan tingkat kemiskinan, kedalaman kemiskinan (P1), atau keparahan kemiskinan (P2).',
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

  const contextualMessage = buildContextualMessage(body);
  const preferredYears = Array.from(new Set(Array.from(String(message).matchAll(/\b(20\d{2})\b/g), (m) => Number(m[1])))).sort((a, b) => a - b);

  let preloadedComparisonRows = null;
  if (isComparisonIntent(contextualMessage)) {
    try {
      preloadedComparisonRows = await fetchComparisonRows();
    } catch (error) {
      preloadedComparisonRows = null;
    }
  }

  let data;
  const fastAnswer = buildFastAnswer(contextualMessage, preferredYears, preloadedComparisonRows);
  if (fastAnswer) {
    data = { reply: fastAnswer.reply, sources: [] };
  } else {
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
      message: prepareN8nMessage(contextualMessage)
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
  }

  if (isUnavailableReply(data.reply)) {
    data.reply = trimUnavailableReply(data.reply);
    data.sources = [];
    delete data.chart;
    delete data.grafik;
    delete data.kondef;
  } else {
    const baseChart = buildChart(contextualMessage, data.sources, preferredYears);
    const comparisonRows = preloadedComparisonRows !== null ? preloadedComparisonRows : (baseChart ? await fetchComparisonRows() : null);
    const chart = baseChart ? attachChart(baseChart, comparisonRows) : baseChart;
    if (chart) {
      data.chart = chart;
      const kondef = buildKondef(contextualMessage, chart);
      if (kondef) {
        data.kondef = kondef;
      }
    }
  }

  sendJson(res, 200, data);
};

module.exports.config = {
  maxDuration: 60
};
