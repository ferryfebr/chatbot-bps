'use strict';

const fs = require('fs');
const path = require('path');
const { detectTopic, detectYears, detectMonths } = require('../lib/dataset');
const { buildContext: buildComparisonContext } = require('../lib/comparison');
const { fetchComparisonRows } = require('../lib/comparison-store');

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

function isMacroQuery(normalizedQuery) {
  const hay = String(normalizedQuery || '').replace(/-/g, ' ');
  if (/\b(p1|p2|tpak|uhh|hls|rls|gini|gini ratio|rasio gini|pertumbuhan ekonomi)\b/u.test(hay)) {
    return true;
  }
  const needles = [
    'gini', 'tpak', 'partisipasi angkatan kerja', 'pertumbuhan ekonomi',
    'pdrb perkapita', 'pdrb per kapita', 'umur harapan hidup', 'uhh',
    'harapan lama sekolah', 'hls', 'rata rata lama sekolah', 'rls',
    'pengeluaran perkapita', 'pengeluaran per kapita', 'pertumbuhan penduduk',
    'pengangguran terbuka', 'pengangguran', 'tpt', 'pdrb adhb', 'pdrb adhk',
    'hampir miskin', 'aspiring middle class', 'kelas menengah',
    'kedalaman kemiskinan', 'keparahan kemiskinan', 'garis kemiskinan',
    'jumlah penduduk miskin', 'penduduk miskin', 'kemiskinan', 'jumlah penduduk'
  ];
  return needles.some((needle) => hay.includes(needle));
}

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

const QUERY_SYNONYMS = {
  komoditi: 'komoditas',
  barang: 'komoditas',
  bahan: 'komoditas',
  produk: 'komoditas',
  penyebab: 'penyumbang',
  pemicu: 'penyumbang',
  mempengaruhi: 'penyumbang',
  memengaruhi: 'penyumbang',
  pengaruh: 'penyumbang',
  kontribusi: 'penyumbang',
  sumbangan: 'penyumbang',
  terbesar: 'tertinggi',
  teratas: 'tertinggi',
  'paling besar': 'tertinggi',
  'paling tinggi': 'tertinggi',
  terbanyak: 'tertinggi',
  'paling banyak': 'tertinggi',
  terkecil: 'terendah',
  'paling kecil': 'terendah',
  'paling rendah': 'terendah',
  'paling sedikit': 'terendah',
  terakhir: 'terbaru',
  terkini: 'terbaru',
  sekarang: 'terbaru'
};

const MONTH_NUMBER_MAP = {
  1: 1, januari: 1, jan: 1, january: 1,
  2: 2, februari: 2, feb: 2, february: 2,
  3: 3, maret: 3, mar: 3, march: 3,
  4: 4, april: 4, apr: 4,
  5: 5, mei: 5, may: 5,
  6: 6, juni: 6, jun: 6, june: 6,
  7: 7, juli: 7, jul: 7, july: 7,
  8: 8, agustus: 8, agu: 8, agt: 8, aug: 8,
  9: 9, september: 9, sep: 9,
  10: 10, oktober: 10, okt: 10, oct: 10,
  11: 11, november: 11, nov: 11,
  12: 12, desember: 12, des: 12, dec: 12
};

const FULL_MONTH_NAMES = [
  '', 'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'
];

function monthNumber(raw) {
  const key = String(raw === undefined || raw === null ? '' : raw).trim().toLowerCase();
  return MONTH_NUMBER_MAP[key] || null;
}

function tableFloat(raw) {
  let s = String(raw === undefined || raw === null ? '' : raw).trim();
  if (s === '' || s === '-' || s === '\u2013') return null;
  s = s.replace(/[%\s\u00A0]/g, '');
  if (/^-?\d+(\.\d+)?$/.test(s)) return Number(s);
  if (s.includes(',') && s.includes('.')) {
    if (s.lastIndexOf(',') > s.lastIndexOf('.')) {
      s = s.replace(/\./g, '').replace(/,/g, '.');
    } else {
      s = s.replace(/,/g, '');
    }
  } else if (s.includes(',')) {
    s = s.replace(/\./g, '').replace(/,/g, '.');
  }
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

function formatFloatValue(value) {
  let text = Number(value).toFixed(4).replace('.', ',');
  text = text.replace(/0+$/, '').replace(/,$/, '');
  return text === '' || text === '-0' ? '0' : text;
}

function buildInflasiKomoditasContext(documents, normalizedQuery, explicitYears, queryMonths) {
  const candidates = [];
  (Array.isArray(documents) ? documents : []).forEach((document) => {
    if (!isObject(document) || !documentTopics(document).includes('inflasi')) return;
    const text = String(document.text || '');
    if (!text.includes('Nama Komoditas') || !text.includes('Andil')) return;
    const lines = text.split(/\r\n|\r|\n/);
    let hasHeader = false;
    let index = {};
    const rows = [];
    lines.forEach((line) => {
      if (!line.includes('|')) return;
      const cells = line.split('|').map((cell) => String(cell).trim());
      if (!hasHeader) {
        const lower = cells.map((cell) => cell.toLowerCase());
        if (lower.includes('nama komoditas') && lower.includes('tahun')) {
          hasHeader = true;
          index = {};
          lower.forEach((name, ci) => {
            if (name && index[name] === undefined) index[name] = ci;
          });
        }
        return;
      }
      const cell = (name) => (index[name] === undefined ? '' : String(cells[index[name]] || '').trim());
      const tahunMatch = /\d{4}/.exec(cell('tahun'));
      const tahun = tahunMatch ? Number(tahunMatch[0]) : NaN;
      if (!Number.isFinite(tahun) || tahun < 2000 || tahun > 2100) return;
      const bulan = monthNumber(cell('bulan'));
      if (bulan === null) return;
      const nama = cell('nama komoditas');
      if (nama === '') return;
      rows.push({
        tahun,
        bulan,
        nama,
        flag: Number(cell('flag')) || 0,
        mtm: tableFloat(cell('andil mtm')),
        ytd: tableFloat(cell('andil ytd')),
        yoy: tableFloat(cell('andil yoy'))
      });
    });
    if (rows.length) candidates.push({ document, rows });
  });
  if (!candidates.length) return '';

  const q = String(normalizedQuery || '').toLowerCase();
  let metric = 'mtm';
  let metricLabel = 'Andil MtM (month-to-month)';
  if (q.includes('y on y') || q.includes('yoy') || q.includes('year on year') || q.includes('tahunan')) {
    metric = 'yoy';
    metricLabel = 'Andil YoY (year-on-year)';
  } else if (q.includes('y to d') || q.includes('ytd') || q.includes('year to date') || q.includes('tahun kalender')) {
    metric = 'ytd';
    metricLabel = 'Andil YtD (year-to-date)';
  }

  const wantedMonths = (Array.isArray(queryMonths) ? queryMonths : [])
    .map((name) => monthNumber(name))
    .filter((num) => num !== null);
  const yearFilter = (Array.isArray(explicitYears) ? explicitYears : []).map(Number).filter((year) => Number.isFinite(year));

  let best = null;
  candidates.forEach((candidate) => {
    const periods = {};
    candidate.rows.forEach((row) => {
      if (yearFilter.length && !yearFilter.includes(row.tahun)) return;
      if (wantedMonths.length && !wantedMonths.includes(row.bulan)) return;
      periods[row.tahun * 100 + row.bulan] = [row.tahun, row.bulan];
    });
    const keys = Object.keys(periods).map(Number).sort((a, b) => a - b);
    if (!keys.length) return;
    const latest = periods[keys[keys.length - 1]];
    const sort = latest[0] * 100 + latest[1];
    const textLength = String(candidate.document.text || '').length;
    if (!best || sort > best.sort || (sort === best.sort && textLength > best.textLength)) {
      best = { sort, tahun: latest[0], bulan: latest[1], document: candidate.document, rows: candidate.rows, textLength };
    }
  });
  if (!best) return '';

  const periodRows = best.rows.filter((row) => row.tahun === best.tahun && row.bulan === best.bulan);
  const commodities = periodRows.filter((row) => row.flag >= 3 && row[metric] !== null && row.nama !== '');
  const groups = periodRows.filter((row) => row.flag === 1 && row[metric] !== null);
  if (!commodities.length) return '';
  commodities.sort((a, b) => b[metric] - a[metric]);
  groups.sort((a, b) => b[metric] - a[metric]);

  const periodLabel = (FULL_MONTH_NAMES[best.bulan] || String(best.bulan)) + ' ' + best.tahun;
  const title = String(best.document.title || 'Data Inflasi');
  const lines = [];
  lines.push('RINGKASAN KOMODITAS PENYUMBANG INFLASI (PENTING: pertanyaan pengguna tentang komoditas/andil inflasi, BUKAN peringkat kecamatan/penduduk; abaikan aturan peringkat kecamatan pada instruksi sistem untuk pertanyaan ini):');
  lines.push('Sumber: ' + title + ' | Periode: ' + periodLabel + ' | Wilayah: Kota Luwuk (Kabupaten Banggai) | Metrik: ' + metricLabel + ' (persen poin)');
  if (groups.length) {
    lines.push('Kelompok pengeluaran (Flag 1) terbesar: ' + groups.slice(0, 5).map((row, i) => (
      (i + 1) + '. ' + row.nama + ' (' + formatFloatValue(row[metric]) + ')'
    )).join('; '));
  }
  lines.push('Komoditas (Flag 3) penyumbang terbesar/tertinggi: ' + commodities.slice(0, 12).map((row, i) => (
    (i + 1) + '. ' + row.nama + ' (' + formatFloatValue(row[metric]) + ')'
  )).join('; '));
  lines.push('Komoditas (Flag 3) penyumbang terkecil/terendah: ' + commodities.slice().reverse().slice(0, 5).map((row, i) => (
    (i + 1) + '. ' + row.nama + ' (' + formatFloatValue(row[metric]) + ')'
  )).join('; '));
  lines.push('Total komoditas: ' + commodities.length + '. Instruksi: gunakan daftar di atas untuk pertanyaan terbesar/tertinggi (urut dari nomor 1 ke bawah) atau terkecil/terendah; JANGAN menjawab "Data tersebut belum tersedia" karena data tersedia pada ringkasan ini. Sebutkan periode bulan dan tahun.');
  return lines.join('\n');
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
  let maxDocuments = Math.max(1, Math.min(10, toInt(url.searchParams.get('limit'), 0) || 6));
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

  // Indikator penduduk miskin ekstrem tidak ditampilkan di SISTA.
  documents.forEach((document) => {
    if (isObject(document) && typeof document.text === 'string' && /miskin\s+ekstrem/i.test(document.text)) {
      document.text = document.text
        .split(/\r\n|\r|\n/)
        .filter((line) => !/miskin\s+ekstrem/i.test(line))
        .join('\n');
    }
  });

  const normalizedQuery = query
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\-]+/gu, ' ')
    .trim()
    .replace(/\s+/gu, ' ');

  let expandedQuery = normalizedQuery;
  Object.keys(QUERY_SYNONYMS).forEach((from) => {
    if ((' ' + normalizedQuery + ' ').includes(' ' + from + ' ')) {
      expandedQuery += ' ' + QUERY_SYNONYMS[from];
    }
  });
  expandedQuery = expandedQuery.replace(/\s+/gu, ' ').trim();

  const catalogPattern = /\b(data\s+apa\s+saja|apa\s+saja\s+data|data\s+yang\s+(anda\s+)?miliki|data\s+apa\s+yang\s+(anda\s+)?miliki|data\s+apa\s+yang\s+tersedia|data\s+tersedia|anda\s+(punya|miliki)\s+data|rentang\s+tahun|cakupan\s+data|daftar\s+data|dari\s+tahun\s+berapa|sampai\s+tahun\s+berapa|tahun\s+berapa\s+(saja|ke))\b/;
  const hasTopicAlias = Object.keys(TOPIC_ALIASES).some((topic) => (
    TOPIC_ALIASES[topic].some((alias) => expandedQuery.includes(alias))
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

  const explicitQueryYears = queryYears.slice();

  const queryTopics = [];
  Object.keys(TOPIC_ALIASES).forEach((topic) => {
    const aliases = TOPIC_ALIASES[topic];
    for (const alias of aliases) {
      if (expandedQuery.includes(alias)) {
        queryTopics.push(topic);
        break;
      }
    }
  });

  const wantsAndil = normalizedQuery.includes('andil')
    || normalizedQuery.includes('komoditas')
    || normalizedQuery.includes('penyumbang')
    || expandedQuery.includes('andil')
    || expandedQuery.includes('komoditas')
    || expandedQuery.includes('penyumbang');
  const isInflasiKomoditas = wantsAndil && (
    queryTopics.includes('inflasi')
    || expandedQuery.includes('inflasi')
    || expandedQuery.includes('ihk')
  );

  let tokens = expandedQuery.split(/\s+/u);
  tokens = [...new Set(tokens)].filter((token) => token.length >= 3 && !STOPWORDS.has(token));
  tokens = tokens.slice(0, 24);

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

  const macroQuery = isMacroQuery(normalizedQuery);
  const availableYears = [];
  documents.forEach((document) => {
    if (!isObject(document)) {
      return;
    }
    const topics = documentTopics(document);
    const isMacroDoc = String(document.id || '') === 'indikator-makro' || String(document.title || '').toLowerCase().includes('indikator makro');
    if (isMacroDoc) {
      if (!macroQuery) {
        return;
      }
    } else if (queryTopics.length && !topics.some((topic) => queryTopics.includes(topic))) {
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
  const scoreYears = queryYears.slice();
  if (missingYears.length && uniqueAvailableYears.length) {
    const latestAvailable = Math.max.apply(null, uniqueAvailableYears);
    if (!scoreYears.includes(latestAvailable)) {
      scoreYears.push(latestAvailable);
    }
  }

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

    const isMacroDoc = String(document.id || '') === 'indikator-makro' || title.toLowerCase().includes('indikator makro');
    if (isMacroDoc) {
      if (!macroQuery) {
        return;
      }
      score += 45;
    }

    if (docTopics.some((topic) => queryTopics.includes(topic))) {
      score += 12;
    }

    if (document.status === 'approved') {
      score += 4;
    }

    scoreYears.forEach((year) => {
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
      const latestAvailableYear = uniqueAvailableYears.length
        ? Math.max.apply(null, uniqueAvailableYears) : null;
      const isLatestPrimary = latestAvailableYear !== null && primaryYears.includes(latestAvailableYear);
      const isAndilDoc = wantsAndil && file.toLowerCase().includes('andil');
      if (!isLatestPrimary && !isAndilDoc) {
        score -= 5;
      }
    }

    if (!wantsAndil && file.toLowerCase().includes('andil')) {
      score -= 6;
    }
    if (wantsAndil) {
      if (file.toLowerCase().includes('andil') || title.toLowerCase().includes('andil')) {
        score += 5;
      }
      if (title.toLowerCase().includes('bahan rilis') || title.toLowerCase().includes('komoditas')) {
        score += 4;
      }
    }

    if (score > 0) {
      scored.push({ score, document });
    }
  });

  scored.sort((left, right) => right.score - left.score);

  let candidates = scored;
  if (queryTopics.length) {
    const filtered = scored.filter((entry) => {
      const doc = entry.document || {};
      const isMacroDoc = String(doc.id || '') === 'indikator-makro' || String(doc.title || '').toLowerCase().includes('indikator makro');
      if (isMacroDoc) {
        return macroQuery;
      }
      return documentTopics(doc).some((topic) => queryTopics.includes(topic));
    });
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
      + (uniqueAvailableYears.length ? '. Tahun terbaru yang tersedia: ' + Math.max.apply(null, uniqueAvailableYears) : '')
      + '. Jika tahun yang ditanyakan belum tersedia, sampaikan dengan jelas dan sebutkan data tahun terbaru yang tersedia.'
      + '\n\n' + context;
  }

  const comparisonRows = await fetchComparisonRows();
  const comparisonContext = buildComparisonContext(normalizedQuery, queryTopics, queryYears, comparisonRows);
  if (comparisonContext) {
    context = comparisonContext + '\n\n' + context;
  }
  if (isInflasiKomoditas) {
    const commodityContext = buildInflasiKomoditasContext(documents, expandedQuery, explicitQueryYears, queryMonths);
    if (commodityContext) {
      context = commodityContext + '\n\n' + context;
    }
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
