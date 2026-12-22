'use strict';

const fs = require('fs');
const path = require('path');
const { buildChart } = require('./chart');
const { parseNum, buildGroupsFromRows } = require('./comparison');

const BLOCKED_PATTERNS = [
  /\b(?:terbanyak|tertinggi|terendah|terkecil|terbesar|peringkat|urutan|ranking)\b/iu,
  /\bpaling\s+(?:banyak|tinggi|rendah|kecil|besar|sedikit)\b/iu,
  /\b(?:banding\w*|dibanding\w*|perbandingan|versus|vs|selisih|sulawesi|provinsi|nasional|luwuk)\b/iu,
  /\b(?:kecamatan|lapangan\s+usaha|sektor|rincian|daftar|semua|masing|tiap|komoditas|andil|penyumbang|kontribusi|kelompok\s+pengeluaran|laki\s*laki|perempuan)\b/iu,
  /\bper\s+(?:kecamatan|lapangan|kelompok|tahun|bulan)\b/iu,
  /\b(?:mengapa|kenapa|analisis|jelaskan|uraikan|sebab|dampak|proyeksi|prediksi|tren|perkembangan)\b/iu,
  /\b(?:dan|serta|sampai|hingga|sejak|antara)\b/iu
];

const ALLOWED_CONCEPTS = new Set([
  'kependudukan_penduduk',
  'rasio_jenis_kelamin',
  'ipm',
  'kemiskinan_pct',
  'jumlah_miskin',
  'p1',
  'p2',
  'garis_kemiskinan',
  'tpt',
  'tpak',
  'pdrb_combined',
  'pdrb_perkapita',
  'pertumbuhan_ekonomi',
  'pertumbuhan_penduduk',
  'gini_ratio',
  'uhh',
  'hls',
  'rls',
  'pengeluaran_perkapita',
  'hampir_miskin',
  'aspiring_middle_class',
  'kelas_menengah',
  'inflasi_yoy',
  'inflasi_mtm',
  'inflasi_ytd',
  'inflasi_kelompok'
]);

const MONTH_MAP = {
  januari: 1, jan: 1, january: 1,
  februari: 2, feb: 2, pebruari: 2, february: 2,
  maret: 3, mar: 3, march: 3,
  april: 4, apr: 4,
  mei: 5, may: 5,
  juni: 6, jun: 6, june: 6,
  juli: 7, jul: 7, july: 7,
  agustus: 8, agu: 8, agt: 8, ags: 8, aug: 8, august: 8,
  september: 9, sep: 9, sept: 9,
  oktober: 10, okt: 10, oct: 10, october: 10,
  november: 11, nov: 11,
  desember: 12, des: 12, dec: 12, december: 12
};

function lower(value) {
  return String(value === undefined || value === null ? '' : value).toLocaleLowerCase('id-ID');
}

function normText(value) {
  return lower(value).replace(/[^\p{L}\p{N}]+/gu, ' ').replace(/\s+/g, ' ').trim();
}

function monthNumber(raw) {
  const text = normText(raw);
  if (!text) return null;
  if (/^\d{1,2}$/.test(text)) {
    const n = Number(text);
    return n >= 1 && n <= 12 ? n : null;
  }
  return MONTH_MAP[text] || null;
}

function parseIdNumber(raw) {
  let value = String(raw === undefined || raw === null ? '' : raw).trim();
  if (!value) return null;
  if (value.includes(',')) {
    value = value.replace(/\./g, '').replace(',', '.');
  } else if (/^-?\d{1,3}(\.\d{3})+$/.test(value)) {
    value = value.replace(/\./g, '');
  }
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function readJson(relativePath) {
  try {
    return JSON.parse(fs.readFileSync(path.join(__dirname, '..', relativePath), 'utf8'));
  } catch (error) {
    try {
      if (relativePath === 'data/statistik.json') return require('../data/statistik.json');
      if (relativePath === 'data/statistik_manual.json') return require('../data/statistik_manual.json');
      if (relativePath === 'data/perbandingan_sulteng.json') return require('../data/perbandingan_sulteng.json');
    } catch (fallbackError) {
      return null;
    }
    return null;
  }
}

function isBlocked(message) {
  return BLOCKED_PATTERNS.some((pattern) => pattern.test(message));
}

function conceptAllowed(concept) {
  return ALLOWED_CONCEPTS.has(concept) || concept.startsWith('pdrb_');
}

function formatNumber(value) {
  try {
    return new Intl.NumberFormat('id-ID', {
      minimumFractionDigits: 0,
      maximumFractionDigits: 2
    }).format(value);
  } catch (error) {
    return String(value);
  }
}

function unitLabel(unit) {
  const value = String(unit || '').trim();
  const map = {
    'Persen': 'persen',
    'Jiwa': 'jiwa',
    'Ribu Jiwa': 'ribu jiwa',
    'Miliar Rupiah': 'miliar rupiah',
    'Juta Rupiah': 'juta rupiah',
    'Ribu Rupiah': 'ribu rupiah',
    'Tahun': 'tahun',
    'Indeks': 'indeks',
    'Rp/kapita/bulan': 'rupiah per kapita per bulan',
    'Jiwa/km2': 'jiwa per km persegi'
  };
  return map[value] !== undefined ? map[value] : value.toLowerCase();
}

function canonicalFromChartKey(key) {
  const map = {
    kependudukan_penduduk: 'jumlah_penduduk',
    kependudukan_laju: 'laju_pertumbuhan_penduduk',
    pertumbuhan_penduduk: 'laju_pertumbuhan_penduduk',
    kependudukan_rasio: 'rasio_jenis_kelamin',
    kependudukan_porsi: 'persentase_penduduk',
    kependudukan_kepadatan: 'kepadatan_penduduk',
    jumlah_penduduk_macro: 'jumlah_penduduk'
  };
  return map[key] || key;
}

function isComparisonIntent(message) {
  return /\b(?:banding(?:kan)?|dibanding(?:kan)?|perbandingan|versus|vs|selisih|sulawesi\s+tengah|sulteng)\b/iu.test(String(message || ''));
}

function buildComparisonReply(message, preferredYears, comparisonRows) {
  if (!Array.isArray(comparisonRows) || comparisonRows.length === 0) {
    return null;
  }
  const groups = buildGroupsFromRows(comparisonRows);
  if (!groups || Object.keys(groups).length === 0) {
    return null;
  }
  const chart = buildChart(message, [], Array.isArray(preferredYears) ? preferredYears : []);
  if (!chart || typeof chart !== 'object') {
    return null;
  }
  const concept = String(chart.concept_id || '');
  if (!concept || !conceptAllowed(concept)) {
    return null;
  }
  const labels = Array.isArray(chart.labels) ? chart.labels : [];
  const series = Array.isArray(chart.series) ? chart.series : [];
  const highlights = Array.isArray(chart.highlightIndexes) ? chart.highlightIndexes : [];
  if (highlights.length !== 1 || series.length === 0) {
    return null;
  }
  const index = Number(highlights[0]);
  const axis = String(chart.axis || 'year');
  const keys = Array.isArray(chart.indicator_keys) ? chart.indicator_keys : [];
  const unit = unitLabel(chart.unit);
  const suffix = unit ? ' ' + unit : '';
  const title = String(chart.title || '').trim();
  if (!title) {
    return null;
  }

  if (axis === 'year') {
    const year = String(labels[index] || '');
    if (!year) return null;
    const pairs = [];
    for (let si = 0; si < series.length; si += 1) {
      const item = series[si];
      const canonical = canonicalFromChartKey(String(keys[si] || ''));
      const group = canonical && groups[canonical];
      const row = group && group.rows ? group.rows[Number(year)] : null;
      if (!row || row.sulawesi_tengah === null || row.sulawesi_tengah === undefined) return null;
      const sulteng = Number(row.sulawesi_tengah);
      const values = Array.isArray(item.values) ? item.values : [];
      if (!(index in values) || values[index] === null || !Number.isFinite(Number(values[index]))) return null;
      pairs.push({ name: String(item.name || '').trim(), banggai: Number(values[index]), sulteng });
    }
    if (!pairs.length) return null;
    if (pairs.length === 1) {
      return 'Berdasarkan data BPS, ' + title + ' tahun ' + year + ': Kabupaten Banggai '
        + formatNumber(pairs[0].banggai) + suffix + ', Sulawesi Tengah '
        + formatNumber(pairs[0].sulteng) + suffix + '.';
    }
    if (concept === 'pdrb_combined' && pairs.length === 2) {
      const baseTitle = title.split(':')[0].trim();
      const parts = pairs.map((pair) => {
        let name = pair.name;
        const match = name.match(/^Harga\s+(Berlaku|Konstan)\s*(\([^)]+\))?$/iu);
        if (match) {
          name = 'atas dasar harga ' + match[1].toLowerCase() + (match[2] ? ' ' + match[2] : '');
        }
        return name + ': Kabupaten Banggai ' + formatNumber(pair.banggai) + suffix
          + ', Sulawesi Tengah ' + formatNumber(pair.sulteng) + suffix;
      });
      return 'Berdasarkan data BPS, ' + baseTitle + ' tahun ' + year + ' — ' + parts.join('; ') + '.';
    }
    const parts = pairs.map((pair) => (pair.name ? pair.name + ': ' : '')
      + 'Kabupaten Banggai ' + formatNumber(pair.banggai) + suffix
      + ', Sulawesi Tengah ' + formatNumber(pair.sulteng) + suffix);
    return 'Berdasarkan data BPS, ' + title + ' tahun ' + year + ': ' + parts.join('; ') + '.';
  }

  if (axis === 'month') {
    if (series.length !== 1) return null;
    const values = Array.isArray(series[0].values) ? series[0].values : [];
    if (!(index in values) || values[index] === null || !Number.isFinite(Number(values[index]))) return null;
    const period = String(chart.highlightLabel || '').trim();
    let year = null;
    let match = title.match(/\((\d{4})(?:,\s*\d{4})*\)/u);
    if (match) year = Number(match[1]);
    if (year === null) {
      match = period.match(/(\d{4})/u);
      if (match) year = Number(match[1]);
    }
    if (year === null) return null;
    const month = index + 1;
    if (month < 1 || month > 12) return null;
    const canonical = canonicalFromChartKey(String(keys[0] || ''));
    const group = canonical && groups[canonical];
    if (!group) return null;
    let sulteng = null;
    if (group.months && group.months[year] && group.months[year][month] && group.months[year][month].sulawesi_tengah !== null) {
      sulteng = Number(group.months[year][month].sulawesi_tengah);
    } else if (month === 12 && group.rows && group.rows[year] && group.rows[year].sulawesi_tengah !== null) {
      sulteng = Number(group.rows[year].sulawesi_tengah);
    }
    if (sulteng === null || !Number.isFinite(sulteng)) return null;
    const baseTitle = title.replace(/\s*\(\d{4}(?:,\s*\d{4})*\)\s*$/u, '').trim();
    if (!baseTitle) return null;
    return 'Berdasarkan data BPS, ' + baseTitle + (period ? ' ' + period : '') + ': Kabupaten Banggai '
      + formatNumber(Number(values[index])) + suffix + ', Sulawesi Tengah '
      + formatNumber(sulteng) + suffix + '.';
  }
  return null;
}

function buildRankingReply(message, preferredYears) {
  const q = lower(message);
  if (!/\b(?:terbanyak|tertinggi|terbesar|terendah|terkecil|paling\s+(?:banyak|tinggi|besar|sedikit|rendah|kecil))\b/u.test(q)) return null;
  if (!/\b(?:kecamatan|distrik)\b/u.test(q)) return null;
  if (/\b(?:miskin|kemiskinan|inflasi|ipm|pdrb|tpt|pengangguran|komoditas|andil|sulawesi|sulteng|provinsi)\b/u.test(q)) return null;
  if (Array.isArray(preferredYears) && preferredYears.length > 1) return null;
  const wantMin = /\b(?:terendah|terkecil|paling\s+(?:sedikit|rendah|kecil))\b/u.test(q);
  let metric = 'penduduk';
  let label = 'jumlah penduduk';
  let unit = ' jiwa';
  if (q.includes('kepadatan')) {
    metric = 'kepadatan'; label = 'kepadatan penduduk'; unit = ' jiwa/km2';
  } else if (/\blaju\b|\bpertumbuhan\b/u.test(q)) {
    metric = 'laju'; label = 'laju pertumbuhan penduduk'; unit = '%';
  } else if (q.includes('rasio')) {
    metric = 'rasio'; label = 'rasio jenis kelamin'; unit = '';
  }
  const payload = readJson('data/statistik.json');
  const documents = payload && Array.isArray(payload.documents) ? payload.documents : [];
  const byYear = {};
  documents.forEach((doc) => {
    if (!doc || typeof doc !== 'object' || doc.status === 'draft') return;
    const id = String(doc.id || '');
    const title = String(doc.title || '').toLowerCase();
    if (!id.includes('kependudukan-ringkasan-tahun-') && !title.includes('kependudukan_ringkasan')) return;
    const text = String(doc.text || '');
    let year = null;
    let m = text.match(/^TAHUN:\s*(\d{4})/m);
    if (m) year = Number(m[1]);
    if (year === null) {
      m = id.match(/tahun-(\d{4})/);
      if (m) year = Number(m[1]);
    }
    if (year === null) return;
    const rows = [];
    text.split(/\r?\n/).forEach((rawLine) => {
      const line = rawLine.trim();
      if (!line.startsWith('-')) return;
      const rowMatch = line.match(/^-\s*(.+?):\s*penduduk\s+([\d.,]+)\s*jiwa(?:\s*;\s*laju\s+(-?[\d.,]+)%)?(?:\s*;\s*porsi\s+[\d.,]+%)?(?:\s*;\s*kepadatan\s+([\d.,]+)\s*jiwa\/km2)?(?:\s*;\s*rasio\s+JK\s+([\d.,]+))?/u);
      if (!rowMatch) return;
      rows.push({
        name: rowMatch[1].trim(),
        penduduk: parseIdNumber(rowMatch[2]),
        laju: rowMatch[3] ? parseIdNumber(rowMatch[3]) : null,
        kepadatan: rowMatch[4] ? parseIdNumber(rowMatch[4]) : null,
        rasio: rowMatch[5] ? parseIdNumber(rowMatch[5]) : null
      });
    });
    if (rows.length) byYear[year] = rows;
  });
  const years = Object.keys(byYear).map(Number).sort((a, b) => a - b);
  if (!years.length) return null;
  let year;
  if (Array.isArray(preferredYears) && preferredYears.length === 1) {
    year = Number(preferredYears[0]);
    if (!byYear[year]) return null;
  } else {
    year = years[years.length - 1];
  }
  const rows = byYear[year].filter((row) => {
    const value = row[metric];
    if (value === null || value === undefined) return false;
    return metric === 'laju' ? true : value > 0;
  });
  if (!rows.length) return null;
  rows.sort((a, b) => (wantMin ? a[metric] - b[metric] : b[metric] - a[metric]));
  const best = rows[0];
  const word = metric === 'penduduk' ? (wantMin ? 'paling sedikit' : 'terbanyak') : (wantMin ? 'terendah' : 'tertinggi');
  return 'Berdasarkan data kependudukan Kabupaten Banggai tahun ' + year + ', kecamatan dengan ' + label + ' '
    + word + ' adalah ' + best.name + ' dengan ' + formatNumber(Number(best[metric])) + unit + '.';
}

function titleCaseName(name) {
  const cleaned = String(name || '').replace(/\s+/g, ' ').trim().toLowerCase();
  return cleaned.replace(/\b[\p{L}\p{N}]/gu, (ch) => ch.toUpperCase())
    .replace(/\b(Dan|Atau|Di|Ke|Dari|Untuk|Yang|Per)\b/g, (word) => word.toLowerCase());
}

function buildCommodityReply(message, preferredYears) {
  const q = lower(message);
  const isCommodityQuery = /\b(?:komoditas|komoditi|andil|penyumbang|penyebab|pemicu|pendorong|kontribusi)\b/u.test(q);
  const mentionsInflasi = /\b(?:inflasi|ihk|harga)\b/u.test(q);
  if (!isCommodityQuery || (!mentionsInflasi && !q.includes('andil'))) return null;
  if (/\b(?:sulawesi\s+tengah|sulteng|banding|perbandingan|provinsi)\b/u.test(q)) return null;

  const documents = [];
  ['data/statistik.json', 'data/statistik_manual.json'].forEach((file) => {
    const payload = readJson(file);
    if (payload && Array.isArray(payload.documents)) {
      payload.documents.forEach((doc) => {
        if (doc && typeof doc === 'object' && doc.status !== 'draft') documents.push(doc);
      });
    }
  });
  if (!documents.length) return null;

  const candidates = [];
  documents.forEach((doc) => {
    if (String(doc.topik || '') !== 'inflasi') return;
    const text = String(doc.text || '');
    if (!text.includes('Nama Komoditas') || !text.includes('Andil')) return;
    let header = null;
    let index = null;
    const rows = [];
    text.split(/\r?\n/).forEach((line) => {
      if (!line.includes('|')) return;
      const cells = line.split('|').map((cell) => cell.trim());
      if (!header) {
        const lowerCells = cells.map((cell) => cell.toLowerCase());
        if (lowerCells.includes('nama komoditas') && lowerCells.includes('tahun')) {
          header = cells;
          index = {};
          lowerCells.forEach((name, ci) => {
            if (name && index[name] === undefined) index[name] = ci;
          });
        }
        return;
      }
      if (cells.length !== header.length) return;
      const cell = (name) => (index[name] !== undefined ? String(cells[index[name]] || '').trim() : '');
      const tahunMatch = cell('tahun').replace(/\D+/g, '');
      const tahun = Number(tahunMatch);
      if (!Number.isFinite(tahun) || tahun < 2000 || tahun > 2100) return;
      const bulan = monthNumber(cell('bulan'));
      if (!bulan) return;
      const name = cell('nama komoditas');
      if (!name) return;
      const flagDigits = cell('flag').replace(/\D+/g, '');
      rows.push({
        tahun,
        bulan,
        nama: name,
        flag: flagDigits ? Number(flagDigits) : 0,
        mtm: parseNum(cell('andil mtm')),
        ytd: parseNum(cell('andil ytd')),
        yoy: parseNum(cell('andil yoy'))
      });
    });
    if (rows.length) candidates.push({ document: doc, rows });
  });
  if (!candidates.length) return null;

  let metric = 'mtm';
  let metricLabel = 'M-to-M';
  if (/\b(?:y\s*on\s*y|yoy|year\s+on\s+year|tahunan)\b/u.test(q)) {
    metric = 'yoy';
    metricLabel = 'YoY';
  } else if (/\b(?:y\s*to\s*d|ytd|year\s+to\s+date|tahun\s+kalender)\b/u.test(q)) {
    metric = 'ytd';
    metricLabel = 'YtD';
  }

  const wantedMonths = [];
  Object.keys(MONTH_MAP).forEach((word) => {
    if (new RegExp('\\b' + word + '\\b', 'u').test(q)) {
      const n = MONTH_MAP[word];
      if (!wantedMonths.includes(n)) wantedMonths.push(n);
    }
  });
  const yearFilter = Array.isArray(preferredYears) ? preferredYears.map(Number).filter(Number.isFinite) : [];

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
    const text = String(candidate.document.text || '');
    if (!best || sort > best.sort || (sort === best.sort && text.length > best.text.length)) {
      best = {
        sort,
        tahun: latest[0],
        bulan: latest[1],
        rows: candidate.rows,
        title: String(candidate.document.title || ''),
        text
      };
    }
  });
  if (!best) return null;

  const periodRows = best.rows.filter((row) => row.tahun === best.tahun && row.bulan === best.bulan);
  const wantGroup = /\b(?:kelompok|kategori)\b/u.test(q);
  let items = periodRows.filter((row) => {
    if (row[metric] === null || row[metric] === undefined) return false;
    return wantGroup ? row.flag === 1 : (row.flag >= 3 && row.nama !== '');
  });
  if (!items.length) return null;
  items.sort((a, b) => b[metric] - a[metric]);
  const monthLabels = ['', 'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
  const period = (monthLabels[best.bulan] || String(best.bulan)) + ' ' + best.tahun;
  const wantMin = /\b(?:terkecil|terendah|paling\s+(?:kecil|rendah|sedikit)|penurunan|menahan)\b/u.test(q);

  let specific = null;
  if (!wantGroup) {
    let bestLen = 0;
    const qNorm = normText(q);
    const paddedQ = ' ' + qNorm + ' ';
    items.forEach((row, i) => {
      const nameNorm = normText(row.nama);
      if (nameNorm.length < 4) return;
      if (paddedQ.includes(' ' + nameNorm + ' ') && nameNorm.length > bestLen) {
        bestLen = nameNorm.length;
        specific = { row, rank: i + 1 };
      }
    });
  }
  const valueText = (value) => formatNumber(value) + ' persen poin';
  const total = items.length;
  if (specific) {
    return 'Berdasarkan data inflasi Kabupaten Banggai periode ' + period + ', andil inflasi ' + metricLabel
      + ' komoditas ' + titleCaseName(specific.row.nama) + ' adalah ' + valueText(Number(specific.row[metric]))
      + ' (peringkat ' + specific.rank + ' dari ' + total + ' komoditas).';
  }
  if (wantGroup) {
    const parts = items.slice(0, 5).map((row) => titleCaseName(row.nama) + ' (' + valueText(Number(row[metric])) + ')');
    return 'Berdasarkan data inflasi Kabupaten Banggai periode ' + period + ', kelompok pengeluaran dengan andil inflasi '
      + metricLabel + (wantMin ? ' terkecil' : ' terbesar') + ' adalah ' + parts.join(', ') + '.';
  }
  if (wantMin) {
    const parts = items.slice().reverse().slice(0, 5).map((row) => titleCaseName(row.nama) + ' (' + valueText(Number(row[metric])) + ')');
    return 'Berdasarkan data inflasi Kabupaten Banggai periode ' + period + ', komoditas penyumbang inflasi '
      + metricLabel + ' terkecil adalah ' + parts.join(', ') + '.';
  }
  const parts = items.slice(0, 5).map((row) => titleCaseName(row.nama) + ' (' + valueText(Number(row[metric])) + ')');
  return 'Berdasarkan data inflasi Kabupaten Banggai periode ' + period + ', komoditas penyumbang inflasi '
    + metricLabel + ' terbesar adalah ' + parts.join(', ') + '.';
}

function answerFromChart(message, chart, ignoreBlocked) {
  if (!chart || typeof chart !== 'object' || (!ignoreBlocked && isBlocked(message))) {
    return null;
  }
  const concept = String(chart.concept_id || '');
  if (!concept || !conceptAllowed(concept)) {
    return null;
  }
  const labels = Array.isArray(chart.labels) ? chart.labels.slice() : [];
  const series = Array.isArray(chart.series) ? chart.series.slice() : [];
  const highlights = Array.isArray(chart.highlightIndexes) ? chart.highlightIndexes.slice() : [];
  if (highlights.length !== 1 || series.length === 0) {
    return null;
  }
  const index = Number(highlights[0]);
  const axis = String(chart.axis || 'year');
  const unit = unitLabel(chart.unit);
  const suffix = unit ? ' ' + unit : '';
  const title = String(chart.title || '').trim();
  if (!title) {
    return null;
  }

  if (axis === 'month') {
    if (series.length !== 1) {
      return null;
    }
    const values = Array.isArray(series[0].values) ? series[0].values : [];
    if (!(index in values) || values[index] === null || !Number.isFinite(Number(values[index]))) {
      return null;
    }
    const period = String(chart.highlightLabel || '').trim();
    const baseTitle = title.replace(/\s*\(\d{4}(?:,\s*\d{4})*\)\s*$/u, '').trim();
    if (!baseTitle) {
      return null;
    }
    return 'Berdasarkan data BPS Kabupaten Banggai, ' + baseTitle
      + (period ? ' pada ' + period : '')
      + ' adalah ' + formatNumber(Number(values[index])) + suffix + '.';
  }

  if (axis !== 'year') {
    return null;
  }
  const year = String(labels[index] || '');
  if (!year) {
    return null;
  }

  if (concept === 'pdrb_combined' && series.length === 2) {
    const parts = [];
    for (const item of series) {
      const name = String(item.name || '').trim();
      const values = Array.isArray(item.values) ? item.values : [];
      if (!name || !(index in values) || values[index] === null || !Number.isFinite(Number(values[index]))) {
        return null;
      }
      let label = name;
      const match = name.match(/^Harga\s+(Berlaku|Konstan)\s*(\([^)]+\))?$/iu);
      if (match) {
        label = 'atas dasar harga ' + match[1].toLowerCase() + (match[2] ? ' ' + match[2] : '');
      }
      parts.push(label + ' adalah ' + formatNumber(Number(values[index])) + suffix);
    }
    const baseTitle = title.split(':')[0].trim();
    return 'Berdasarkan data BPS Kabupaten Banggai, ' + baseTitle + ' tahun ' + year + ' '
      + parts.join(' dan ') + '.';
  }

  if (series.length === 1) {
    const values = Array.isArray(series[0].values) ? series[0].values : [];
    if (!(index in values) || values[index] === null || !Number.isFinite(Number(values[index]))) {
      return null;
    }
    return 'Berdasarkan data BPS Kabupaten Banggai, ' + title + ' tahun ' + year
      + ' adalah ' + formatNumber(Number(values[index])) + suffix + '.';
  }

  if (series.length > 4) {
    return null;
  }
  const parts = [];
  for (const item of series) {
    const name = String(item.name || '').trim();
    const values = Array.isArray(item.values) ? item.values : [];
    if (!name || !(index in values) || values[index] === null || !Number.isFinite(Number(values[index]))) {
      return null;
    }
    parts.push(name + ' ' + formatNumber(Number(values[index])) + suffix);
  }
  return 'Berdasarkan data BPS Kabupaten Banggai, ' + title + ' tahun ' + year + ': '
    + parts.join('; ') + '.';
}

function buildFastAnswer(message, preferredYears, comparisonRows) {
  const text = String(message === undefined || message === null ? '' : message).trim();
  if (!text) {
    return null;
  }
  if (isComparisonIntent(text)) {
    const reply = buildComparisonReply(text, preferredYears, comparisonRows);
    if (reply) {
      return { reply };
    }
    try {
      const chart = buildChart(text, [], Array.isArray(preferredYears) ? preferredYears : []);
      if (chart && Array.isArray(chart.series) && chart.series.length >= 2) {
        const generic = answerFromChart(text, chart, true);
        if (generic) {
          return { reply: generic };
        }
      }
    } catch (error) {
      // abaikan, lanjut ke n8n
    }
    return null;
  }
  const ranking = buildRankingReply(text, preferredYears);
  if (ranking) {
    return { reply: ranking };
  }
  const commodity = buildCommodityReply(text, preferredYears);
  if (commodity) {
    return { reply: commodity };
  }
  if (isBlocked(text)) {
    return null;
  }
  let chart = null;
  try {
    chart = buildChart(text, [], Array.isArray(preferredYears) ? preferredYears : []);
  } catch (error) {
    return null;
  }
  const reply = answerFromChart(text, chart);
  if (!reply) {
    return null;
  }
  return { reply };
}

module.exports = { buildFastAnswer, isComparisonIntent };
