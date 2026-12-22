'use strict';

const { buildChart } = require('./chart');

const BLOCKED_PATTERNS = [
  /\b(?:terbanyak|tertinggi|terendah|terkecil|terbesar|peringkat|urutan|ranking)\b/iu,
  /\bpaling\s+(?:banyak|tinggi|rendah|kecil|besar|sedikit)\b/iu,
  /\b(?:banding\w*|dibanding\w*|perbandingan|versus|vs|selisih|sulawesi|provinsi|nasional|luwuk)\b/iu,
  /\b(?:kecamatan|lapangan\s+usaha|sektor|rincian|daftar|semua|masing|tiap|komoditas|andil|penyumbang|kontribusi|kelompok\s+pengeluaran|jenis\s+kelamin|laki\s*laki|perempuan)\b/iu,
  /\bper\s+(?:kecamatan|lapangan|kelompok|tahun|bulan)\b/iu,
  /\b(?:mengapa|kenapa|analisis|jelaskan|uraikan|sebab|dampak|proyeksi|prediksi|tren|perkembangan)\b/iu,
  /\b(?:dan|serta|sampai|hingga|sejak|antara)\b/iu
];

const ALLOWED_CONCEPTS = new Set([
  'kependudukan_penduduk',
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

function answerFromChart(message, chart) {
  if (!chart || typeof chart !== 'object' || isBlocked(message)) {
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

function buildFastAnswer(message, preferredYears) {
  const text = String(message === undefined || message === null ? '' : message).trim();
  if (!text || isBlocked(text)) {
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

module.exports = { buildFastAnswer };
