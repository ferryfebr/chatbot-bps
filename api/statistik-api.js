'use strict';

const fs = require('fs');
const path = require('path');
const { detectTopic, detectYears, detectMonths } = require('../lib/dataset');

const DATA_DIR = path.join(process.cwd(), 'data');
const STATISTIK_FILE = path.join(DATA_DIR, 'statistik.json');
const MANUAL_FILE = path.join(DATA_DIR, 'statistik_manual.json');

const MONTH_NAMES = [
  'januari', 'februari', 'maret', 'april', 'mei', 'juni',
  'juli', 'agustus', 'september', 'oktober', 'november', 'desember'
];

const TOPIC_ALIASES = {
  inflasi: ['inflasi', 'harga', 'ihk', 'konsumen', 'm-to-m', 'y-on-y', 'y-to-d', 'inflation', 'cpi'],
  ipm: ['ipm', 'pembangunan manusia', 'harapan hidup', 'pendidikan', 'hdi', 'human development'],
  kemiskinan: ['miskin', 'kemiskinan', 'garis kemiskinan', 'gini', 'gini ratio', 'rasio gini', 'ratio gini', 'indeks gini', 'indeks gini rasio', 'ketimpangan', 'ketimpangan pendapatan', 'distribusi pendapatan', 'p1', 'p2', 'poverty', 'poor'],
  pengangguran: ['pengangguran', 'tpt', 'kerja', 'tenaga kerja', 'unemployment', 'unemployed', 'jobless'],
  kependudukan: ['penduduk', 'pddk', 'kependudukan', 'kecamatan', 'kepadatan', 'rasio jenis kelamin', 'rasio jk', 'laju pertumbuhan', 'populasi', 'warga', 'tinggal', 'jiwa', 'population', 'people', 'residents'],
  pdrb: ['pdrb', 'lapangan usaha', 'ekonomi', 'produk domestik regional bruto', 'grdp', 'gdp']
};

const STOPWORDS = new Set([
  'yang', 'dan', 'di', 'ke', 'dari', 'untuk', 'pada', 'dalam', 'adalah',
  'ini', 'itu', 'apa', 'berapa', 'bagaimana', 'kapan', 'dimana', 'siapa',
  'tolong', 'bisa', 'mohon', 'saya', 'kamu', 'kita', 'data', 'tahun',
  'terbaru', 'kabupaten', 'banggai', 'kota', 'luwuk', 'menurut', 'per',
  'tidak', 'ada', 'bukan', 'belum', 'tersedia', 'berikan', 'jelaskan'
]);

function sendJson(res, status, payload) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(payload));
}

function isObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function readJson(file) {
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

function readStatistikPayload() {
  try {
    return readJson(STATISTIK_FILE);
  } catch (error) {
    // fallback: pastikan file ikut ter-bundle Vercel
  }
  try {
    return require('../data/statistik.json');
  } catch (error) {
    return null;
  }
}

function readManualPayload() {
  try {
    return readJson(MANUAL_FILE);
  } catch (error) {
    // fallback: pastikan file ikut ter-bundle Vercel
  }
  try {
    return require('../data/statistik_manual.json');
  } catch (error) {
    return null;
  }
}

function toInt(value, fallback) {
  const parsed = parseInt(String(value), 10);
  return Number.isNaN(parsed) ? fallback : parsed;
}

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

function documentTopics(document) {
  const value = document && document.topik;
  if (Array.isArray(value)) {
    return value.map((item) => String(item).trim()).filter((item) => item !== '');
  }
  if (typeof value === 'string') {
    return value.split(/[,;]+/).map((item) => item.trim()).filter((item) => item !== '');
  }
  return [];
}

async function loadManualFromDb() {
  try {
    const { getSql } = require('../lib/db');
    const sql = getSql();
    const rows = await sql`SELECT id, title, topik, file, sheet, years, primary_years, months, text, status
      FROM statistik_manual ORDER BY created_at ASC`;
    return {
      documents: rows.map((row) => {
        const enriched = Object.assign({}, row, {
          years: toArray(row.years),
          primary_years: toArray(row.primary_years),
          months: toArray(row.months)
        });
        const nameHay = [enriched.title, enriched.file, enriched.sheet].filter(Boolean).join(' ');
        const textSlice = String(enriched.text || '').slice(0, 60000);
        const hay = nameHay + ' ' + textSlice;
        const detectedYears = detectYears(hay);
        const detectedTopic = detectTopic(nameHay, textSlice);

        if (!enriched.years.length) {
          enriched.years = detectedYears;
        }
        if (!enriched.primary_years.length) {
          enriched.primary_years = detectedYears;
        }
        if (!enriched.months.length) {
          enriched.months = detectMonths(textSlice);
        }
        const topics = documentTopics(enriched);
        if (!topics.length) {
          if (detectedTopic) {
            topics.push(detectedTopic);
          }
        } else if (detectedTopic && !topics.includes(detectedTopic)) {
          const hayLower = hay.toLowerCase();
          const mentioned = topics.some((topic) => (TOPIC_ALIASES[topic] || []).some((alias) => hayLower.includes(alias)));
          if (!mentioned) {
            if (topics.length === 1) {
              topics[0] = detectedTopic;
            } else {
              topics.push(detectedTopic);
            }
          }
        }
        enriched.topik_list = topics;
        enriched.topik = topics.join(',');
        return enriched;
      })
    };
  } catch (error) {
    console.error('[api/statistik] DB gagal, fallback ke JSON:', error && error.message);
    return null;
  }
}

module.exports = async function handler(req, res) {
  if (req.method === 'OPTIONS') {
    res.statusCode = 204;
    res.end();
    return;
  }

  if (req.method !== 'GET' && req.method !== 'POST') {
    sendJson(res, 405, { error: 'Metode tidak diizinkan.' });
    return;
  }

  let url;
  try {
    url = new URL(req.url || '/', 'http://localhost');
  } catch (error) {
    url = new URL('http://localhost/');
  }

  const query = (url.searchParams.get('q') || '').trim();
  const maxDocuments = Math.max(1, Math.min(10, toInt(url.searchParams.get('limit'), 0) || 6));
  const maxCharsPerDocument = Math.max(1000, Math.min(12000, toInt(url.searchParams.get('max_chars'), 0) || 6000));

  const payload = readStatistikPayload();
  if (!payload) {
    sendJson(res, 500, {
      error: 'Dataset statistik belum dibuat. Jalankan: python scripts/build_statistik_dataset.py'
    });
    return;
  }
  if (!isObject(payload) || !Array.isArray(payload.documents)) {
    sendJson(res, 500, { error: 'Format dataset statistik tidak valid.' });
    return;
  }

  let documents = payload.documents.filter((document) => {
    if (!isObject(document)) {
      return false;
    }
    return !(typeof document.status === 'string' && document.status === 'draft');
  });

  let manual = null;
  if (process.env.ENABLE_DB_STATISTIK === 'true') {
    manual = await loadManualFromDb();
  }
  if (!manual) {
    manual = readManualPayload();
  }

  if (isObject(manual) && Array.isArray(manual.documents)) {
    const existingIds = new Set();
    documents.forEach((document) => {
      if (isObject(document) && document.id !== undefined && document.id !== null) {
        existingIds.add(String(document.id));
      }
    });

    const approvedManual = [];
    manual.documents.forEach((document) => {
      if (!isObject(document)) {
        return;
      }
      if (typeof document.status === 'string' && document.status === 'draft') {
        return;
      }
      const id = String(document.id === undefined || document.id === null ? '' : document.id);
      if (id !== '' && existingIds.has(id)) {
        return;
      }
      approvedManual.push(document);
      if (id !== '') {
        existingIds.add(id);
      }
    });

    if (approvedManual.length) {
      documents = approvedManual.concat(documents);
    }
  }

  const normalizedQuery = query
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\-]+/gu, ' ')
    .trim()
    .replace(/\s+/gu, ' ');

  const catalogPattern = /\b(data\s+apa\s+saja|apa\s+saja\s+data|data\s+yang\s+(anda\s+)?miliki|data\s+apa\s+yang\s+(anda\s+)?miliki|data\s+apa\s+yang\s+tersedia|data\s+tersedia|anda\s+(punya|miliki)\s+data|rentang\s+tahun|cakupan\s+data|daftar\s+data|dari\s+tahun\s+berapa|sampai\s+tahun\s+berapa|tahun\s+berapa\s+(saja|ke))\b/;
  const hasTopicAlias = Object.keys(TOPIC_ALIASES).some((topic) => (
    TOPIC_ALIASES[topic].some((alias) => normalizedQuery.includes(alias))
  ));
  if (!hasTopicAlias && catalogPattern.test(normalizedQuery)) {
    const catalog = {};
    const allYears = [];

    documents.forEach((document) => {
      if (!isObject(document)) {
        return;
      }
      const topics = documentTopics(document);
      const yearValues = (Array.isArray(document.primary_years) && document.primary_years.length
        ? document.primary_years
        : (Array.isArray(document.years) ? document.years : []))
        .map((year) => parseInt(year, 10))
        .filter((year) => !Number.isNaN(year));

      yearValues.forEach((year) => allYears.push(year));
      topics.forEach((topic) => {
        if (!catalog[topic]) {
          catalog[topic] = { count: 0, years: new Set(), titles: new Set() };
        }
        catalog[topic].count += 1;
        yearValues.forEach((year) => catalog[topic].years.add(year));
        if (document.title) {
          catalog[topic].titles.add(String(document.title));
        }
      });
    });

    const globalYears = [...new Set(allYears)].sort((left, right) => left - right);
    const formatRange = (yearList) => {
      if (!yearList.length) {
        return 'tidak tercatat';
      }
      return yearList.length === 1 ? String(yearList[0]) : yearList[0] + '–' + yearList[yearList.length - 1];
    };
    const topicKeys = Object.keys(catalog).sort();
    const catalogLines = topicKeys.map((topic) => {
      const info = catalog[topic];
      const yearList = [...info.years].sort((left, right) => left - right);
      const examples = [...info.titles].slice(0, 3).join('; ');
      return '- ' + topic + ': ' + info.count + ' dokumen; tahun ' + formatRange(yearList)
        + (examples !== '' ? '. Contoh: ' + examples : '');
    });

    const catalogContext = [
      'KATALOG DATA YANG TERSEDIA:',
      ...(catalogLines.length ? catalogLines : ['- Belum ada data yang tersedia.']),
      '',
      'Rentang tahun keseluruhan: ' + formatRange(globalYears) + '.',
      'CATATAN: Jawab pertanyaan katalog ini dengan daftar topik dan rentang tahun di atas. Jangan mengarang topik atau tahun yang tidak ada.'
    ].join('\n');

    sendJson(res, 200, {
      query,
      normalized_query: normalizedQuery,
      topics: topicKeys,
      years: globalYears,
      months: [],
      available_years: globalYears,
      missing_years: [],
      matched: documents.length,
      context: catalogContext,
      sources: [{
        id: 'katalog-data',
        title: 'Katalog data statistik BPS Kabupaten Banggai',
        topik: 'katalog',
        file: '',
        sheet: '',
        years: globalYears,
        months: [],
        score: 0
      }]
    });
    return;
  }

  const yearMatches = [...normalizedQuery.matchAll(/\b(20\d{2})\b/gu)].map((match) => Number(match[1]));
  let queryYears = [...new Set(yearMatches)];

  const rangeMatch = normalizedQuery.match(/\b(20\d{2})\s*(?:-|sampai|hingga|s\s*d|sd)\s*(20\d{2})\b/u);
  if (rangeMatch) {
    const from = Math.min(Number(rangeMatch[1]), Number(rangeMatch[2]));
    const to = Math.max(Number(rangeMatch[1]), Number(rangeMatch[2]));
    if (to - from <= 6) {
      queryYears = [...new Set(queryYears.concat(Array.from({ length: to - from + 1 }, (_, index) => from + index)))].sort((a, b) => a - b);
    }
  }

  const queryMonths = [];
  MONTH_NAMES.forEach((month) => {
    if (normalizedQuery.includes(month)) {
      queryMonths.push(month.charAt(0).toUpperCase() + month.slice(1));
    }
  });

  const queryTopics = [];
  Object.keys(TOPIC_ALIASES).forEach((topic) => {
    const aliases = TOPIC_ALIASES[topic];
    for (const alias of aliases) {
      if (normalizedQuery.includes(alias)) {
        queryTopics.push(topic);
        break;
      }
    }
  });

  let tokens = normalizedQuery.split(/\s+/u);
  tokens = [...new Set(tokens)].filter((token) => token.length >= 3 && !STOPWORDS.has(token));
  tokens = tokens.slice(0, 20);

  if (queryTopics.length === 0 && tokens.length === 0 && queryMonths.length === 0 && queryYears.length === 0) {
    sendJson(res, 200, {
      query,
      normalized_query: normalizedQuery,
      topics: [],
      years: [],
      months: [],
      available_years: [],
      missing_years: [],
      matched: 0,
      context: 'Tidak ada data statistik yang cocok dengan pertanyaan pengguna.',
      sources: []
    });
    return;
  }

  const availableYears = [];
  documents.forEach((document) => {
    if (!isObject(document)) {
      return;
    }
    const topics = documentTopics(document);
    if (queryTopics.length && !topics.some((topic) => queryTopics.includes(topic))) {
      return;
    }
    (Array.isArray(document.primary_years) ? document.primary_years : []).forEach((year) => {
      availableYears.push(parseInt(year, 10));
    });
  });
  const uniqueAvailableYears = [...new Set(availableYears.filter((year) => !Number.isNaN(year)))].sort((a, b) => a - b);

  let yearsAssumed = false;
  if (queryYears.length === 0 && uniqueAvailableYears.length) {
    const wantsTrend = /\b(tren|trend|perkembangan|dari tahun ke tahun|historis|sejak)\b/u.test(normalizedQuery);
    queryYears = wantsTrend
      ? uniqueAvailableYears.slice(-4)
      : [Math.max.apply(null, uniqueAvailableYears)];
    yearsAssumed = true;
  }

  const missingYears = queryYears.filter((year) => !uniqueAvailableYears.includes(year));

  const scored = [];
  documents.forEach((document) => {
    if (!isObject(document)) {
      return;
    }
    const text = String(document.text === undefined ? '' : document.text);
    const title = String(document.title === undefined ? '' : document.title);
    const file = String(document.file === undefined ? '' : document.file);
    const sheet = String(document.sheet === undefined ? '' : document.sheet);
    const docTopics = documentTopics(document);
    const primaryYears = (Array.isArray(document.primary_years) ? document.primary_years : []).map((year) => parseInt(year, 10));
    const allYears = (Array.isArray(document.years) ? document.years : []).map((year) => parseInt(year, 10));
    const months = (Array.isArray(document.months) ? document.months : []).map((month) => String(month));

    let score = 0;

    if (docTopics.some((topic) => queryTopics.includes(topic))) {
      score += 12;
    }

    if (document.status === 'approved') {
      score += 4;
    }

    queryYears.forEach((year) => {
      if (primaryYears.includes(year)) {
        score += 8;
      } else if (allYears.includes(year)) {
        score += 0.5;
      }
    });

    queryMonths.forEach((month) => {
      if (months.includes(month)) {
        score += 6;
      }
    });

    const haystack = (title + ' ' + file + ' ' + sheet + ' ' + text).toLowerCase();

    tokens.forEach((token) => {
      const count = haystack.split(token).length - 1;
      if (count > 0) {
        score += Math.min(6, count) * 0.8;
        if (title.toLowerCase().includes(token) || file.toLowerCase().includes(token) || sheet.toLowerCase().includes(token)) {
          score += 1.5;
        }
      }
    });

    if (tokens.length >= 2 && haystack.includes(tokens.slice(0, 3).join(' '))) {
      score += 3;
    }

    if (queryMonths.length === 0 && months.length) {
      score -= 5;
    }

    const wantsAndil = normalizedQuery.includes('andil')
      || normalizedQuery.includes('komoditas')
      || normalizedQuery.includes('penyumbang');
    if (!wantsAndil && file.toLowerCase().includes('andil')) {
      score -= 6;
    }

    if (score > 0) {
      scored.push({ score, document });
    }
  });

  scored.sort((left, right) => right.score - left.score);

  let candidates = scored;
  if (queryTopics.length) {
    const filtered = scored.filter((entry) => documentTopics(entry.document).some((topic) => queryTopics.includes(topic)));
    if (filtered.length) {
      candidates = filtered;
    }
  }

  let selected;
  if (queryYears.length > 1) {
    const maxDocs = Math.max(maxDocuments, Math.min(8, queryYears.length * 2));
    selected = [];
    const usedIds = new Set();

    queryYears.forEach((year) => {
      let perYear = 0;
      for (const entry of candidates) {
        const id = String(entry.document.id === undefined || entry.document.id === null ? '' : entry.document.id);
        const primary = (Array.isArray(entry.document.primary_years) ? entry.document.primary_years : []).map((value) => parseInt(value, 10));
        if (primary.includes(year) && !usedIds.has(id)) {
          selected.push(entry);
          usedIds.add(id);
          perYear += 1;
          if (perYear >= 2) {
            break;
          }
        }
      }
    });

    for (const entry of candidates) {
      if (selected.length >= maxDocs) {
        break;
      }
      const id = String(entry.document.id === undefined || entry.document.id === null ? '' : entry.document.id);
      if (!usedIds.has(id)) {
        selected.push(entry);
        usedIds.add(id);
      }
    }
    selected = selected.slice(0, maxDocs);
  } else {
    selected = candidates.slice(0, maxDocuments);
  }

  const contextParts = [];
  const sources = [];

  selected.forEach((entry) => {
    const document = entry.document;
    let text = String(document.text === undefined ? '' : document.text);
    if (!/^SUMBER:/i.test(text.trimStart())) {
      const yearValues = Array.isArray(document.primary_years) && document.primary_years.length
        ? document.primary_years
        : (Array.isArray(document.years) ? document.years : []);
      const monthValues = Array.isArray(document.months) ? document.months : [];
      const header = [
        'SUMBER: ' + String(document.file || document.title || '-'),
        'TOPIK: ' + (documentTopics(document).join(', ') || '-'),
        'SHEET: ' + String(document.sheet || '-'),
        'TAHUN: ' + (yearValues.length ? yearValues.join(', ') : '-'),
        'BULAN: ' + (monthValues.length ? monthValues.join(', ') : '-')
      ].join('\n');
      text = header + '\n\n' + text;
    }
    if (text.length > maxCharsPerDocument) {
      text = text.slice(0, maxCharsPerDocument) + '\n[Dipotong]';
    }
    contextParts.push(text);
    sources.push({
      id: String(document.id === undefined || document.id === null ? '' : document.id),
      title: String(document.title === undefined ? '' : document.title),
      topik: documentTopics(document).join(','),
      topik_list: documentTopics(document),
      file: String(document.file === undefined ? '' : document.file),
      sheet: String(document.sheet === undefined ? '' : document.sheet),
      years: Array.isArray(document.primary_years) ? document.primary_years : [],
      months: Array.isArray(document.months) ? document.months : [],
      score: Math.round(entry.score * 100) / 100
    });
  });

  let context = contextParts.join('\n\n---\n\n');
  if (context === '') {
    context = 'Tidak ada data statistik yang cocok dengan pertanyaan pengguna.';
  }
  if (yearsAssumed) {
    context = 'CATATAN: Pengguna tidak menyebut tahun, sehingga data yang ditampilkan adalah tahun '
      + queryYears.join(', ')
      + ' (tahun terakhir yang tersedia untuk topik ini). Sebutkan tahun tersebut dalam jawaban.'
      + '\n\n' + context;
  }
  if (missingYears.length) {
    context = 'PERINGATAN DATA: Tahun ' + missingYears.join(', ') + ' tidak tersedia untuk topik ini. '
      + 'Jangan mengarang angka untuk tahun tersebut. Tahun yang tersedia: '
      + (uniqueAvailableYears.length ? uniqueAvailableYears.join(', ') : 'tidak ada')
      + '.\n\n' + context;
  }

  const presentationNotes = [
    'CATATAN WILAYAH: "Luwuk", "Luwuk Banggai", "Banggai", dan "Kabupaten Banggai" dianggap satu ruang lingkup yang sama. Jangan menganggap Luwuk sebagai wilayah lain atau tidak relevan.',
    'CATATAN PENYAJIAN: Jika data memuat persentase dan angka absolut (jumlah/jiwa/orang), sebutkan keduanya. Jika hanya persentase yang tersedia, sebutkan persentase dan nyatakan angka absolutnya tidak tersedia. Jangan menghitung atau mengarang angka absolut yang tidak tertulis di data.'
  ].join('\n');

  if (selected.length) {
    context = presentationNotes + '\n\n' + context;
  }

  sendJson(res, 200, {
    query,
    normalized_query: normalizedQuery,
    topics: queryTopics,
    years: queryYears,
    months: queryMonths,
    available_years: uniqueAvailableYears,
    missing_years: missingYears,
    matched: selected.length,
    context,
    sources
  });
};
