'use strict';

const fs = require('fs');
const path = require('path');

let cachedDocuments = null;

function norm(value) {
  return String(value === undefined || value === null ? '' : value)
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function parseNumber(raw) {
  if (typeof raw === 'number') {
    return Number.isFinite(raw) ? raw : null;
  }
  let s = String(raw === undefined || raw === null ? '' : raw).trim();
  if (s === '' || s === '-' || s === '...') {
    return null;
  }
  if (/(tidak|belum|n\/a|na)$/i.test(s)) {
    return null;
  }
  s = s.replace(/[\u00A0 ]/g, '');
  s = s.replace(/[^0-9,.\-]/g, '');
  if (s === '' || s === '-' || !/\d/.test(s)) {
    return null;
  }
  const negative = s.startsWith('-');
  s = s.replace(/^-+/, '');
  const hasDot = s.includes('.');
  const hasComma = s.includes(',');
  if (hasDot && hasComma) {
    if (s.lastIndexOf(',') > s.lastIndexOf('.')) {
      s = s.replace(/\./g, '').replace(/,/g, '.');
    } else {
      s = s.replace(/,/g, '');
    }
  } else if (hasComma) {
    const parts = s.split(',');
    if (parts.length > 2) {
      s = s.replace(/,/g, '');
    } else {
      s = s.replace(/,/g, '.');
    }
  } else if (hasDot) {
    const parts = s.split('.');
    if (parts.length > 2) {
      s = s.replace(/\./g, '');
    } else if (parts[1].length === 3 && parts[0].length >= 1 && parts[0].length <= 3 && parts[0] !== '0') {
      s = parts[0] + parts[1];
    }
  }
  const num = parseFloat(s);
  if (!Number.isFinite(num)) {
    return null;
  }
  return negative ? -num : num;
}

function parseYearCell(cell) {
  const match = /^(20\d{2})\s*\*{0,2}$/.exec(String(cell === undefined || cell === null ? '' : cell).trim());
  return match ? Number(match[1]) : null;
}

function loadDocuments() {
  if (cachedDocuments !== null) {
    return cachedDocuments;
  }
  let payload = null;
  try {
    payload = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data', 'statistik.json'), 'utf8'));
  } catch (error) {
    try {
      payload = require('../data/statistik.json');
    } catch (fallbackError) {
      payload = null;
    }
  }
  const documents = [];
  if (payload && Array.isArray(payload.documents)) {
    payload.documents.forEach((document) => {
      if (!document || typeof document !== 'object') {
        return;
      }
      if (typeof document.status === 'string' && document.status === 'draft') {
        return;
      }
      documents.push(document);
    });
  }
  loadManualDocuments().forEach((document) => {
    if (!document || typeof document !== 'object') {
      return;
    }
    if (typeof document.status === 'string' && document.status === 'draft') {
      return;
    }
    documents.push(document);
  });
  cachedDocuments = documents;
  return documents;
}

let cachedManual = null;

function loadManualDocuments() {
  if (cachedManual !== null) {
    return cachedManual;
  }
  let payload = null;
  try {
    payload = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data', 'statistik_manual.json'), 'utf8'));
  } catch (error) {
    try {
      payload = require('../data/statistik_manual.json');
    } catch (fallbackError) {
      payload = null;
    }
  }
  cachedManual = payload && Array.isArray(payload.documents)
    ? payload.documents.filter((doc) => doc && typeof doc === 'object')
    : [];
  return cachedManual;
}

function macroRegistry() {
  return {
    'pertumbuhan ekonomi': { key: 'pertumbuhan_ekonomi', title: 'Pertumbuhan Ekonomi', unit: 'Persen', max: 6 },
    'pdrb adhb': { key: 'pdrb_adhb', title: 'PDRB Atas Dasar Harga Berlaku (ADHB)', unit: 'Miliar Rupiah', max: 6 },
    'pdrb adhk': { key: 'pdrb_adhk', title: 'PDRB Atas Dasar Harga Konstan (ADHK)', unit: 'Miliar Rupiah', max: 6 },
    'pdrb perkapita': { key: 'pdrb_perkapita', title: 'PDRB per Kapita', unit: 'Juta Rupiah', max: 6 },
    'jumlah penduduk': { key: 'jumlah_penduduk_macro', title: 'Jumlah Penduduk', unit: 'Ribu Jiwa', max: 7 },
    'pertumbuhan penduduk': { key: 'pertumbuhan_penduduk', title: 'Pertumbuhan Penduduk', unit: 'Persen', max: 7 },
    'penduduk miskin': { key: 'kemiskinan_pct', title: 'Persentase Penduduk Miskin', unit: 'Persen', max: 7 },
    'penduduk miskin maret': { key: 'kemiskinan_pct', title: 'Persentase Penduduk Miskin', unit: 'Persen', max: 7 },
    'jumlah penduduk miskin': { key: 'jumlah_miskin', title: 'Jumlah Penduduk Miskin', unit: 'Ribu Jiwa', max: 7 },
    'kedalaman kemiskinan': { key: 'p1', title: 'Indeks Kedalaman Kemiskinan (P1)', unit: 'Indeks', max: 7 },
    'keparahan kemiskinan': { key: 'p2', title: 'Indeks Keparahan Kemiskinan (P2)', unit: 'Indeks', max: 7 },
    'garis kemiskinan': { key: 'garis_kemiskinan', title: 'Garis Kemiskinan', unit: 'Rp/kapita/bulan', max: 7 },
    'pengangguran terbuka': { key: 'tpt', title: 'Tingkat Pengangguran Terbuka (TPT)', unit: 'Persen', max: 7 },
    'tingkat partisipasi angkatan kerja': { key: 'tpak', title: 'Tingkat Partisipasi Angkatan Kerja (TPAK)', unit: 'Persen', max: 7 },
    'indeks gini rasio': { key: 'gini_ratio', title: 'Gini Ratio Kabupaten Banggai', unit: 'Indeks', max: 7 },
    'umur harapan hidup': { key: 'uhh', title: 'Umur Harapan Hidup (UHH)', unit: 'Tahun', max: 7 },
    'harapan lama sekolah': { key: 'hls', title: 'Harapan Lama Sekolah (HLS)', unit: 'Tahun', max: 7 },
    'rata2 lama sekolah': { key: 'rls', title: 'Rata-rata Lama Sekolah (RLS)', unit: 'Tahun', max: 7 },
    'pengeluaran perkapita disesuaikan': { key: 'pengeluaran_perkapita', title: 'Pengeluaran per Kapita Disesuaikan', unit: 'Ribu Rupiah', max: 7 },
    'hampir miskin': { key: 'hampir_miskin', title: 'Hampir Miskin (1-1,5 GK)', unit: 'Jiwa', max: 7 },
    'aspiring middle class menuju kelas menengah': { key: 'aspiring_middle_class', title: 'Aspiring Middle Class - Menuju Kelas Menengah (1,5-3,5 GK)', unit: 'Jiwa', max: 7 },
    'kelas menengah': { key: 'kelas_menengah', title: 'Kelas Menengah (3,5-17 GK)', unit: 'Jiwa', max: 7 }
  };
}

let cachedMacro = null;

function macroSeries() {
  if (cachedMacro !== null) {
    return cachedMacro;
  }
  const series = [];
  const registry = macroRegistry();
  loadManualDocuments().forEach((doc) => {
    if (norm(doc.title || '') !== 'indikator makro') {
      return;
    }
    String(doc.text || '').split(/\r\n|\r|\n/).forEach((line) => {
      if (/penduduk miskin ekstrem/i.test(line)) {
        return;
      }
      const pairMatches = [];
      const pairRe = /(20\d{2})\s*=\s*(-?[\d.,]+)/gu;
      let pairMatch;
      while ((pairMatch = pairRe.exec(line)) !== null) {
        pairMatches.push(pairMatch);
      }
      if (line.includes('|') && pairMatches.length) {
        const namePart = line.split('|')[0].trim();
        const nameNoParen = namePart.replace(/\([^)]*\)/gu, ' ');
        const normName = norm(nameNoParen);
        if (registry[normName]) {
          const meta = registry[normName];
          const pairs = {};
          pairMatches.forEach((match) => {
            const value = parseNumber(match[2]);
            if (value !== null) {
              pairs[Number(match[1])] = value;
            }
          });
          const item = makeSeries('macro-indikator', 'makro', meta.key, meta.title, meta.unit, pairs, {
            label: '',
            doc_title: 'indikator makro'
          });
          if (item) {
            series.push(item);
          }
        } else {
          // Indikator baru di data makro otomatis dikenali tanpa mengubah kode.
          const parenMatch = /\(([^)]*)\)/u.exec(namePart);
          const unitRaw = parenMatch ? parenMatch[1].trim() : '';
          let title = namePart.replace(/\([^)]*\)/gu, ' ').replace(/\s+/g, ' ').trim();
          const unitRawLower = norm(unitRaw);
          let unit = '';
          if (unitRawLower.includes('persen') || unitRaw.includes('%')) {
            unit = 'Persen';
          } else if (unitRawLower.includes('juta') && unitRawLower.includes('rupiah')) {
            unit = 'Juta Rupiah';
          } else if (unitRawLower.includes('miliar') && unitRawLower.includes('rupiah')) {
            unit = 'Miliar Rupiah';
          } else if (unitRawLower.includes('rupiah') || unitRawLower.includes('rp')) {
            unit = 'Rupiah';
          } else if (unitRawLower.includes('ribu')) {
            unit = 'Ribu Jiwa';
          } else if (unitRawLower.includes('jiwa')) {
            unit = 'Jiwa';
          } else if (unitRawLower.includes('tahun')) {
            unit = 'Tahun';
          } else if (unitRawLower.includes('indeks')) {
            unit = 'Indeks';
          } else if (unitRaw) {
            unit = unitRaw.charAt(0).toUpperCase() + unitRaw.slice(1);
          }
          const pairs = {};
          pairMatches.forEach((match) => {
            const value = parseNumber(match[2]);
            if (value !== null) {
              pairs[Number(match[1])] = value;
            }
          });
          const autoKey = 'macro_' + norm(title).replace(/\s+/g, '_').replace(/^_+|_+$/g, '');
          if (title && Object.keys(pairs).length >= 2) {
            const item = makeSeries('macro-indikator', 'makro', autoKey, title, unit, pairs, {
              label: '',
              doc_title: 'indikator makro'
            });
            if (item) {
              series.push(item);
            }
          }
        }
        return;
      }
      const cells = line.split('|').map((cell) => String(cell).trim());
      let yearPos = -1;
      for (let index = 0; index < cells.length; index += 1) {
        if (cells[index].toLowerCase() === 'tahunan') {
          yearPos = index;
          break;
        }
      }
      if (yearPos < 1 || cells.length <= yearPos + 1) {
        return;
      }
      const rawName = cells[yearPos - 1].trim();
      const nameNoParen = rawName.replace(/\([^)]*\)/gu, ' ');
      const normName = norm(nameNoParen);
      if (!registry[normName]) {
        return;
      }
      const meta = registry[normName];
      const vals = [];
      for (let k = yearPos + 1; k < cells.length && vals.length < meta.max; k += 1) {
        const cell = cells[k];
        if (cell === '') {
          continue;
        }
        if (cell === '-' || cell === '\u2013') {
          vals.push(null);
          continue;
        }
        const num = parseNumber(cell);
        if (num === null) {
          break;
        }
        vals.push(num);
      }
      if (vals.length < 6) {
        return;
      }
      const pairs = {};
      vals.forEach((value, index) => {
        if (value === null) {
          return;
        }
        pairs[2020 + index] = value;
      });
      const item = makeSeries('macro-indikator', 'makro', meta.key, meta.title, meta.unit, pairs, {
        label: '',
        doc_title: 'indikator makro'
      });
      if (item) {
        series.push(item);
      }
    });
  });
  cachedMacro = series;
  return series;
}

function cellsFromText(text) {
  const rows = [];
  String(text || '').split(/\r\n|\r|\n/).forEach((rawLine) => {
    const line = rawLine.trim();
    if (line === '' || !line.includes('|')) {
      return;
    }
    if (/^(SUMBER|TOPIK|SHEET|TAHUN|BULAN|CATATAN|PERINGATAN)\s*:/i.test(line)) {
      return;
    }
    rows.push(line.split('|').map((cell) => String(cell).trim()));
  });
  return rows;
}

function detectYears(message) {
  const years = [];
  const matches = String(message || '').matchAll(/\b(20\d{2})\b/gu);
  for (const match of matches) {
    years.push(Number(match[1]));
  }
  const range = /\b(20\d{2})\s*(?:-|sampai|hingga|s\s*d|sd)\s*(20\d{2})\b/iu.exec(String(message || ''));
  if (range) {
    const from = Math.min(Number(range[1]), Number(range[2]));
    const to = Math.max(Number(range[1]), Number(range[2]));
    if (to - from <= 10) {
      for (let year = from; year <= to; year += 1) {
        years.push(year);
      }
    }
  }
  return Array.from(new Set(years)).sort((a, b) => a - b);
}

function detectMonth(normalizedQuery) {
  const months = [
    ['januari', 'Januari'], ['februari', 'Februari'], ['maret', 'Maret'],
    ['april', 'April'], ['mei', 'Mei'], ['juni', 'Juni'],
    ['juli', 'Juli'], ['agustus', 'Agustus'], ['september', 'September'],
    ['oktober', 'Oktober'], ['november', 'November'], ['desember', 'Desember']
  ];
  for (const [needle, label] of months) {
    if (new RegExp('\\b' + needle + '\\b', 'u').test(normalizedQuery)) {
      return label;
    }
  }
  return 'Desember';
}

function topicFromSources(sources) {
  const counts = {};
  (Array.isArray(sources) ? sources : []).forEach((source) => {
    if (!source || typeof source !== 'object') {
      return;
    }
    const topik = String(source.topik || '').trim().toLowerCase();
    if (topik !== '') {
      counts[topik] = (counts[topik] || 0) + 1;
    }
  });
  const keys = Object.keys(counts);
  if (!keys.length) {
    return null;
  }
  keys.sort((a, b) => counts[b] - counts[a]);
  return keys[0];
}

function detectTopic(message, sources) {
  const q = norm(message);
  if (q === '') {
    return topicFromSources(sources);
  }
  if (/\b(miskin|kemiskinan|gini|ketimpangan|poverty|poor)\b/u.test(q)
    || q.includes('garis kemiskinan')
    || /\bp1\b|\bp2\b/u.test(q)) {
    return 'kemiskinan';
  }
  if (/\b(pengangguran|tpt|tpak|unemployment|unemployed|jobless)\b/u.test(q)
    || q.includes('tenaga kerja') || q.includes('angkatan kerja')
    || q.includes('partisipasi angkatan kerja')) {
    return 'pengangguran';
  }
  if (q.includes('pdrb') || q.includes('produk domestik regional bruto')
    || q.includes('lapangan usaha') || q.includes('grdp')
    || q.includes('pertumbuhan ekonomi')) {
    return 'pdrb';
  }
  if (q.includes('ipm') || q.includes('pembangunan manusia')
    || q.includes('harapan hidup') || q.includes('umur harapan')
    || q.includes('harapan lama sekolah') || q.includes('lama sekolah')
    || q.includes('pengeluaran perkapita') || q.includes('pengeluaran per kapita')
    || /\b(uhh|hls|rls|hdi)\b/u.test(q)) {
    return 'ipm';
  }
  if (q.includes('inflasi') || q.includes('ihk') || q.includes('indeks harga')
    || q.includes('inflation') || q.includes('cpi')) {
    return 'inflasi';
  }
  if (/\b(penduduk|kependudukan|kecamatan|kepadatan|populasi|warga|jiwa|population|residents)\b/u.test(q)
    || q.includes('rasio jenis kelamin') || q.includes('sex ratio') || q.includes('laju pertumbuhan')) {
    return 'kependudukan';
  }
  return topicFromSources(sources);
}

function makeSeries(docId, topic, key, title, unit, pairs, extra) {
  const combined = {};
  Object.keys(pairs).forEach((rawYear) => {
    const year = Number(rawYear);
    const value = pairs[rawYear];
    if (year < 2000 || year > 2100 || value === null || value === undefined || !Number.isFinite(Number(value))) {
      return;
    }
    combined[year] = Number(value);
  });
  const years = Object.keys(combined).map(Number).sort((a, b) => a - b);
  if (years.length < 2) {
    return null;
  }
  return Object.assign({
    doc_id: docId,
    topic,
    key,
    title,
    unit,
    years,
    values: years.map((year) => combined[year])
  }, extra || {});
}

function docIndicatorMeta(doc, rawLabel) {
  const title = String(doc.title || '').trim();
  const topik = String(doc.topik || '');
  const label = String(rawLabel || '').replace(/\s+/g, ' ').trim();
  const labelNorm = norm(label);
  const titleNorm = norm(title);

  if (topik === 'ipm') {
    if (titleNorm.includes('menurut jenis kelamin')) {
      return ['', '', 'ipm_gender'];
    }
    return ['Indeks Pembangunan Manusia (IPM)', 'Persen', 'ipm'];
  }

  if (topik === 'pengangguran') {
    return ['Tingkat Pengangguran Terbuka (TPT)', 'Persen', 'tpt'];
  }

  if (topik === 'kemiskinan') {
    if (titleNorm.includes('jumlah dan persentase penduduk miskin')) {
      if (labelNorm === 'p1') {
        return ['Indeks Kedalaman Kemiskinan (P1)', 'Indeks', 'p1'];
      }
      if (labelNorm === 'p2') {
        return ['Indeks Keparahan Kemiskinan (P2)', 'Indeks', 'p2'];
      }
      if (labelNorm.includes('garis kemiskinan')) {
        return ['Garis Kemiskinan', 'Rp/kapita/bulan', 'garis_kemiskinan'];
      }
      if (labelNorm.includes('persentase')) {
        return ['Persentase Penduduk Miskin', 'Persen', 'kemiskinan_pct'];
      }
      if (labelNorm.includes('jumlah penduduk miskin')) {
        return ['Jumlah Penduduk Miskin', 'Ribu Jiwa', 'jumlah_miskin'];
      }
      return [label !== '' ? label : 'Kemiskinan', 'Persen', 'kemiskinan_lain'];
    }
    if (titleNorm.includes('indeks kedalaman kemiskinan')) {
      return ['Indeks Kedalaman Kemiskinan (P1)', 'Indeks', 'p1'];
    }
    if (titleNorm.includes('indeks keparahan kemiskinan')) {
      return ['Indeks Keparahan Kemiskinan (P2)', 'Indeks', 'p2'];
    }
    if (titleNorm.includes('garis kemiskinan')) {
      return ['Garis Kemiskinan', 'Rp/kapita/bulan', 'garis_kemiskinan'];
    }
    if (titleNorm.includes('persentase penduduk miskin')) {
      return ['Persentase Penduduk Miskin', 'Persen', 'kemiskinan_pct'];
    }
    return ['Kemiskinan', 'Persen', 'kemiskinan_lain'];
  }

  if (topik === 'pdrb') {
    const isKonstan = norm(doc.text || '').includes('harga konstan');
    const suffix = isKonstan ? 'Konstan' : 'Berlaku';
    const isTotal = label === '' || labelNorm.includes('produk domestik regional bruto');
    if (label !== '' && !labelNorm.includes('produk domestik regional bruto')) {
      return ['PDRB ' + label + ' (' + suffix + ')', 'Miliar Rupiah', 'pdrb_' + suffix.toLowerCase() + '_' + label];
    }
    return ['PDRB Atas Dasar Harga ' + suffix + ' (Total)', 'Miliar Rupiah', 'pdrb_' + suffix.toLowerCase() + '_total'];
  }

  const cleanTitle = title
    .replace(/\s*-\s*(Sheet\d+|Tabel[^|]*)$/i, '')
    .replace(/,\s*20\d{2}\s*[-\u2013]\s*20\d{2}$/u, '')
    .trim();
  return [cleanTitle !== '' ? cleanTitle : 'Data Statistik', '', 'generic'];
}

function extractWideSeries(doc) {
  const text = String(doc.text || '');
  const topik = String(doc.topik || '');
  const docId = String(doc.id || '');
  const rows = cellsFromText(text);
  const series = [];
  const rowCount = rows.length;

  for (let i = 0; i < rowCount; i += 1) {
    const header = rows[i];
    const yearCols = [];
    header.forEach((cell, col) => {
      const year = parseYearCell(cell);
      if (year !== null) {
        yearCols.push({ col, year });
      }
    });
    if (yearCols.length < 2) {
      continue;
    }
    const yearValues = yearCols.map((entry) => entry.year);
    if (new Set(yearValues).size !== yearValues.length) {
      continue;
    }
    const firstYearCol = Math.min.apply(null, yearCols.map((entry) => entry.col));
    const maxYearCol = Math.max.apply(null, yearCols.map((entry) => entry.col));
    const shifted = firstYearCol === 0;

    for (let j = i + 1; j < Math.min(rowCount, i + 45); j += 1) {
      const row = rows[j];
      if (row.length < 2) {
        continue;
      }
      let otherYearCols = 0;
      row.forEach((cell) => {
        if (parseYearCell(cell) !== null) {
          otherYearCols += 1;
        }
      });
      if (otherYearCols >= 2) {
        break;
      }

      const pairs = {};
      let rawLabel = '';
      if (shifted) {
        if (row.length < yearCols.length + 1) {
          continue;
        }
        rawLabel = String(row[0] || '');
        yearCols.forEach((entry, index) => {
          const value = parseNumber(row[index + 1] === undefined ? '' : row[index + 1]);
          if (value !== null) {
            pairs[entry.year] = value;
          }
        });
      } else {
        if (row.length <= maxYearCol) {
          continue;
        }
        const labelParts = [];
        for (let k = 0; k < firstYearCol; k += 1) {
          const part = String(row[k] === undefined ? '' : row[k]).trim();
          if (part !== '') {
            labelParts.push(part);
          }
        }
        rawLabel = labelParts.length ? labelParts[labelParts.length - 1] : '';
        yearCols.forEach((entry) => {
          const value = parseNumber(row[entry.col] === undefined ? '' : row[entry.col]);
          if (value !== null) {
            pairs[entry.year] = value;
          }
        });
      }

      if (Object.keys(pairs).length < 2) {
        continue;
      }
      const meta = docIndicatorMeta(doc, rawLabel);
      if (meta[0] === '') {
        continue;
      }
      if (topik === 'kemiskinan' && meta[2] === 'p1') {
        continue;
      }
      const item = makeSeries(docId, topik, meta[2], meta[0], meta[1], pairs, {
        label: rawLabel,
        doc_title: String(doc.title || '')
      });
      if (item) {
        series.push(item);
      }
    }
    break;
  }
  return series;
}

function extractVerticalSeries(doc) {
  const topik = String(doc.topik || '');
  const docId = String(doc.id || '');
  const rows = cellsFromText(String(doc.text || ''));
  const pairs = {};
  rows.forEach((row) => {
    if (row.length < 2) {
      return;
    }
    const year = parseYearCell(row[0]);
    if (year === null) {
      return;
    }
    const value = parseNumber(row[1]);
    if (value !== null) {
      pairs[year] = value;
    }
  });
  if (Object.keys(pairs).length < 2) {
    return [];
  }
  const meta = docIndicatorMeta(doc);
  if (meta[0] === '') {
    return [];
  }
  const item = makeSeries(docId, topik, meta[2], meta[0], meta[1], pairs, {
    label: '',
    doc_title: String(doc.title || '')
  });
  return item ? [item] : [];
}

function rasioManualChart(message, preferredYears) {
  const banggai = {};
  const sulteng = {};
  loadManualDocuments().forEach((doc) => {
    const title = String(doc.title || '').trim();
    const m = /^Rasio Jenis Kelamin Menurut Kabupaten[_\s\/]+Kota,?\s*(20\d{2})$/iu.exec(title);
    if (!m) return;
    const year = Number(m[1]);
    const text = String(doc.text || '');
    text.split(/\r\n|\r|\n/).forEach((line) => {
      if (!line.includes('|')) return;
      const parts = line.split('|');
      if (parts.length < 2) return;
      const name = norm(parts[0]);
      const value = parseNumber(parts[1]);
      if (value === null) return;
      if (name === 'banggai') banggai[year] = value;
      else if (name === 'sulawesi tengah' || name === 'provinsi sulawesi tengah') sulteng[year] = value;
    });
  });
  const bangYears = Object.keys(banggai).map(Number).filter(Number.isFinite).sort((a, b) => a - b);
  if (bangYears.length < 2) return null;
  const labels = bangYears.map(String);
  const bangValues = bangYears.map((year) => banggai[year]);
  const sultValues = bangYears.map((year) => (sulteng[year] !== undefined ? sulteng[year] : null));
  const series = [{ name: 'Kabupaten Banggai', values: bangValues }];
  if (sultValues.filter((value) => value !== null).length >= 2) {
    series.push({ name: 'Sulawesi Tengah', values: sultValues });
  }
  const askedYears = Array.isArray(preferredYears) && preferredYears.length ? preferredYears : detectYears(message);
  let highlightYears = [];
  if (askedYears.length) {
    highlightYears = askedYears.filter((year) => bangYears.includes(Number(year))).map(Number);
  } else {
    highlightYears = [bangYears[bangYears.length - 1]];
  }
  highlightYears = Array.from(new Set(highlightYears));
  const highlightIndexes = [];
  highlightYears.forEach((year) => {
    const idx = bangYears.indexOf(year);
    if (idx >= 0) highlightIndexes.push(idx);
  });
  return {
    title: 'Rasio Jenis Kelamin Kabupaten Banggai vs Sulawesi Tengah',
    unit: 'Per 100 Perempuan',
    axis: 'year',
    labels,
    series,
    indicator_keys: [],
    highlightIndexes,
    highlightLabel: highlightYears.join(', '),
    concept_id: 'rasio_jenis_kelamin'
  };
}

function kependudukanSeries(message, preferredYears) {
  const q = norm(message);
  if (/kelompok\s+umur|menurut\s+(?:kelompok\s+)?umur|penduduk\s+umur|usia\s+\d/u.test(q)) {
    return null;
  }
  let metric = 'penduduk';
  let metricLabel = 'Jumlah Penduduk';
  let unit = 'Jiwa';
  if (q.includes('kepadatan')) {
    metric = 'kepadatan';
    metricLabel = 'Kepadatan Penduduk';
    unit = 'Jiwa/km2';
  } else if (q.includes('laju') || q.includes('pertumbuhan')) {
    metric = 'laju';
    metricLabel = 'Laju Pertumbuhan Penduduk';
    unit = 'Persen';
  } else if (q.includes('rasio') || q.includes('jenis kelamin') || q.includes('sex ratio')) {
    metric = 'rasio';
    metricLabel = 'Rasio Jenis Kelamin';
    unit = 'Per 100 Perempuan';
  } else if (q.includes('persentase') || q.includes('porsi') || q.includes('distribusi')) {
    metric = 'porsi';
    metricLabel = 'Persentase Penduduk';
    unit = 'Persen';
  }

  const data = {};
  const add = (key, name, field, year, value) => {
    if (!data[key]) {
      data[key] = { name, metrics: {} };
    }
    if (!data[key].metrics[field]) {
      data[key].metrics[field] = {};
    }
    data[key].metrics[field][year] = value;
  };

  loadDocuments().forEach((doc) => {
    if (String(doc.topik || '') !== 'kependudukan') {
      return;
    }
    const title = String(doc.title || '');
    const titleMatch = /^kependudukan_ringkasan\s*-\s*tahun-(\d{4})$/i.exec(title);
    if (!titleMatch) {
      return;
    }
    let year = Number(titleMatch[1]);
    const text = String(doc.text || '');
    const metaYear = /^TAHUN:\s*(\d{4})/m.exec(text);
    if (metaYear) {
      year = Number(metaYear[1]);
    }
    text.split(/\r\n|\r|\n/).forEach((rawLine) => {
      const line = rawLine.trim();
      const head = /^Kabupaten Banggai:\s*([\d.,]+)\s*jiwa(?:\s*,\s*laju pertumbuhan\s*([\d.,\-]+)%)?/u.exec(line);
      if (head) {
        const pop = parseNumber(head[1]);
        if (pop !== null) {
          add('kabupaten banggai', 'Kabupaten Banggai', 'penduduk', year, pop);
        }
        if (head[2]) {
          const laju = parseNumber(head[2]);
          if (laju !== null) {
            add('kabupaten banggai', 'Kabupaten Banggai', 'laju', year, laju);
          }
        }
        return;
      }
      const bullet = /^-\s*([^:]+):\s*penduduk\s+([\d.,]+)\s*jiwa(?:;\s*laju\s+([\d.,\-]+)%)?(?:;\s*porsi\s+([\d.,\-]+)%)?(?:;\s*kepadatan\s+([\d.,]+)\s*jiwa\/km2)?(?:;\s*rasio\s+JK\s+([\d.,]+))?/u.exec(line);
      if (bullet) {
        const name = bullet[1].trim();
        const key = norm(name);
        const fields = {
          penduduk: bullet[2] || '',
          laju: bullet[3] || '',
          porsi: bullet[4] || '',
          kepadatan: bullet[5] || '',
          rasio: bullet[6] || ''
        };
        Object.keys(fields).forEach((field) => {
          const val = parseNumber(fields[field]);
          if (val !== null) {
            add(key, name, field, year, val);
          }
        });
      }
    });
  });

  const keys = Object.keys(data);
  if (!keys.length) {
    return null;
  }
  let regionKey = 'kabupaten banggai';
  let bestLen = -1;
  keys.forEach((key) => {
    if ((' ' + q + ' ').includes(' ' + key + ' ') && key.length > bestLen) {
      regionKey = key;
      bestLen = key.length;
    }
  });
  if (metric === 'rasio' && regionKey === 'kabupaten banggai') {
    const manualRasio = rasioManualChart(message, preferredYears);
    if (manualRasio) {
      return manualRasio;
    }
  }
  if (!data[regionKey]) {
    return null;
  }
  const entry = data[regionKey];
  const pairs = entry.metrics[metric] || {};
  if (Object.keys(pairs).length < 2) {
    if (metric === 'laju' && regionKey === 'kabupaten banggai') {
      const macro = macroSeries().find((item) => item.key === 'pertumbuhan_penduduk');
      if (macro) {
        return Object.assign({}, macro, { title: 'Pertumbuhan Penduduk Kabupaten Banggai' });
      }
    }
    return null;
  }
  if (regionKey === 'kabupaten banggai' && metric === 'penduduk') {
    macroSeries().forEach((macro) => {
      if (macro.key !== 'jumlah_penduduk_macro') {
        return;
      }
      macro.years.forEach((year, idx) => {
        if (pairs[Number(year)] === undefined) {
          const value = Number(macro.values[idx]);
          if (Number.isFinite(value) && value > 0) {
            pairs[Number(year)] = value * 1000;
          }
        }
      });
    });
  }
  const regionLabel = regionKey === 'kabupaten banggai' ? 'Kabupaten Banggai' : 'Kecamatan ' + entry.name;

  if (metric === 'penduduk') {
    const hasMale = /\b(laki(?:\s*-\s*laki|\s+laki)?|pria)\b/u.test(q);
    const hasFemale = /\b(perempuan|wanita)\b/u.test(q);
    const hasGenderWord = /\b(gender|jenis kelamin|komposisi penduduk)\b/u.test(q);
    let genderMode = null;
    if ((hasMale && hasFemale) || hasGenderWord) genderMode = 'both';
    else if (hasMale) genderMode = 'male';
    else if (hasFemale) genderMode = 'female';
    if (genderMode) {
      const ratioPairs = Object.assign({}, entry.metrics.rasio || {});
      if (regionKey === 'kabupaten banggai') {
        const aggM = {};
        const aggF = {};
        Object.keys(data).forEach((dKey) => {
          if (dKey === 'kabupaten banggai') return;
          const dRatio = data[dKey].metrics.rasio || {};
          const dPop = data[dKey].metrics.penduduk || {};
          Object.keys(dPop).forEach((yr) => {
            const r = Number(dRatio[yr]);
            if (!Number.isFinite(r) || r <= 0) return;
            const total = Number(dPop[yr]);
            const f = total / (1 + r / 100);
            const m = total - f;
            aggM[yr] = (aggM[yr] || 0) + m;
            aggF[yr] = (aggF[yr] || 0) + f;
          });
        });
        Object.keys(aggM).forEach((yr) => {
          if (aggM[yr] > 0 && (aggF[yr] || 0) > 0) ratioPairs[yr] = (aggM[yr] / aggF[yr]) * 100;
        });
      }
      const gYears = [];
      const mValues = [];
      const fValues = [];
      Object.keys(pairs).map(Number).sort((a, b) => a - b).forEach((yr) => {
        const r = Number(ratioPairs[yr]);
        const total = Number(pairs[yr]);
        if (!Number.isFinite(r) || r <= 0 || !Number.isFinite(total)) return;
        const f = total / (1 + r / 100);
        const m = total - f;
        if (!Number.isFinite(m) || !Number.isFinite(f) || m <= 0 || f <= 0) return;
        gYears.push(yr);
        mValues.push(Math.round(m));
        fValues.push(Math.round(f));
      });
      if (gYears.length >= 2) {
        const outSeries = [];
        let prefix = 'Penduduk';
        if (genderMode === 'male') {
          outSeries.push({ name: '', values: mValues });
          prefix = 'Penduduk Laki-laki';
        } else if (genderMode === 'female') {
          outSeries.push({ name: '', values: fValues });
          prefix = 'Penduduk Perempuan';
        } else {
          outSeries.push({ name: 'Laki-laki', values: mValues });
          outSeries.push({ name: 'Perempuan', values: fValues });
          prefix = 'Penduduk Laki-laki dan Perempuan';
        }
        const yearsAsked = Array.isArray(preferredYears) && preferredYears.length ? preferredYears : detectYears(message);
        let highlightYears = [];
        if (yearsAsked.length) {
          highlightYears = yearsAsked.filter((y) => gYears.includes(Number(y))).map(Number);
        } else {
          highlightYears = [gYears[gYears.length - 1]];
        }
        highlightYears = Array.from(new Set(highlightYears));
        const highlightIndexes = [];
        highlightYears.forEach((y) => { const idx = gYears.indexOf(y); if (idx >= 0) highlightIndexes.push(idx); });
        const genderKeys = genderMode === 'male' ? ['penduduk_laki_laki']
          : (genderMode === 'female' ? ['penduduk_perempuan'] : ['penduduk_laki_laki', 'penduduk_perempuan']);
        return {
          title: prefix + ' ' + regionLabel + ' (estimasi)',
          unit: 'Jiwa',
          axis: 'year',
          labels: gYears.map(String),
          series: outSeries,
          indicator_keys: genderKeys,
          highlightIndexes,
          highlightLabel: highlightYears.join(', '),
          concept_id: 'kependudukan_gender'
        };
      }
    }
  }

  const title = metricLabel + ' ' + regionLabel;
  return makeSeries('kependudukan-ringkasan', 'kependudukan', 'kependudukan_' + metric, title, unit, pairs);
}

let cachedInflationGroups = null;

function inflasiGroupData() {
  if (cachedInflationGroups !== null) {
    return cachedInflationGroups;
  }
  const data = {};
  const months = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
  loadDocuments().forEach((doc) => {
    if (String(doc.topik || '') !== 'inflasi') {
      return;
    }
    const title = String(doc.title || '');
    let match = /^Inflasi\s*(M-to-M|Y-on-Y|Y-to-D)\s*menurut\s*Kelompok\s*Pengeluaran.*?,\s*(\d{4})/i.exec(title);
    const isGroupDoc = !!match;
    const isSummaryDoc = !isGroupDoc && !!(match = /^Inflasi\s*\((M-to-M|Y-on-Y|Y-to-D)\)\(\d{4}=\d{3}\)\s*Luwuk Kabupaten Banggai,\s*(\d{4})/i.exec(title));
    if (!isGroupDoc && !isSummaryDoc) {
      return;
    }
    const kind = match[1];
    const year = Number(match[2]);
    const rows = cellsFromText(String(doc.text || ''));
    let monthCols = null;
    if (isSummaryDoc) {
      for (const row of rows) {
        const found = {};
        row.forEach((cell, col) => {
          months.forEach((monthName, idx) => {
            if (String(cell).trim().toLowerCase() === monthName.toLowerCase()) {
              found[idx] = col;
            }
          });
        });
        if (Object.keys(found).length >= 10) {
          monthCols = found;
          continue;
        }
        if (monthCols === null || row.length < 3 || parseYearCell(row[0] || '') !== null) {
          continue;
        }
        const offset = monthCols[0] === 0 ? 1 : 0;
        const values = [];
        let valid = 0;
        for (let idx = 0; idx < 12; idx += 1) {
          const value = monthCols[idx] === undefined ? null : parseNumber(row[monthCols[idx] + offset] === undefined ? '' : row[monthCols[idx] + offset]);
          values.push(value);
          if (value !== null) valid += 1;
        }
        if (valid >= 2) {
          if (!data[kind]) data[kind] = {};
          if (!data[kind][year]) data[kind][year] = {};
          data[kind][year].Umum = values;
          break;
        }
      }
      return;
    }
    rows.forEach((row) => {
      const found = {};
      row.forEach((cell, col) => {
        months.forEach((monthName, idx) => {
          if (String(cell).trim().toLowerCase() === monthName.toLowerCase()) {
            found[idx] = col;
          }
        });
      });
      if (Object.keys(found).length >= 10) {
        monthCols = found;
        return;
      }
      if (monthCols === null || row.length < 3) {
        return;
      }
      const groupName = String(row[0] || '').trim();
      if (groupName === '' || parseYearCell(groupName) !== null) {
        return;
      }
      const offset = monthCols[0] === 0 ? 1 : 0;
      const values = [];
      let valid = 0;
      for (let idx = 0; idx < 12; idx += 1) {
        if (monthCols[idx] === undefined) {
          values.push(null);
          continue;
        }
        const value = parseNumber(row[monthCols[idx] + offset] === undefined ? '' : row[monthCols[idx] + offset]);
        values.push(value);
        if (value !== null) {
          valid += 1;
        }
      }
      if (valid >= 2) {
        if (!data[kind]) data[kind] = {};
        if (!data[kind][year]) data[kind][year] = {};
        if (groupName === 'Umum' && data[kind][year].Umum) {
          return;
        }
        data[kind][year][groupName] = values;
      }
    });
  });
  try {
    const payload = require('../data/perbandingan_sulteng.json');
    const list = Array.isArray(payload) ? payload : (payload && Array.isArray(payload.rows) ? payload.rows : []);
    const kindMap = { inflasi_mtm: 'M-to-M', inflasi_yoy: 'Y-on-Y', inflasi_ytd: 'Y-to-D' };
    list.forEach((row) => {
      if (!row || typeof row !== 'object') return;
      const kind = kindMap[String(row.key || '')];
      if (!kind) return;
      const year = Number(row.tahun);
      const month = Number(row.bulan);
      const banggai = row.banggai === null || row.banggai === undefined || row.banggai === '' ? null : Number(row.banggai);
      if (!Number.isFinite(year) || !Number.isFinite(month) || month < 1 || month > 12 || banggai === null || !Number.isFinite(banggai)) return;
      if (!data[kind]) data[kind] = {};
      if (!data[kind][year]) data[kind][year] = {};
      if (!Array.isArray(data[kind][year].Umum)) data[kind][year].Umum = new Array(12).fill(null);
      if (data[kind][year].Umum[month - 1] === null || data[kind][year].Umum[month - 1] === undefined) {
        data[kind][year].Umum[month - 1] = banggai;
      }
    });
  } catch (error) {
    // Snapshot perbandingan opsional
  }
  cachedInflationGroups = data;
  return data;
}

function inflasiPickGroup(q, groups) {
  if (!groups.length) {
    return 'Umum';
  }
  if (/\bumum\b/u.test(q)) {
    const umum = groups.find((name) => norm(name) === 'umum');
    if (umum) {
      return umum;
    }
  }
  const tokens = q.split(' ').filter((token) => token.length >= 4 && !['yang', 'dan', 'atau', 'jasa', 'lainnya', 'untuk', 'dengan', 'dari', 'pada', 'tahun', 'berapa', 'bagaimana', 'inflasi', 'kelompok'].includes(token));
  if (!tokens.length) {
    return 'Umum';
  }
  let best = 'Umum';
  let bestScore = 0;
  groups.forEach((groupName) => {
    const normGroup = norm(groupName);
    if (normGroup === 'umum') {
      return;
    }
    const words = normGroup.split(' ').filter((word) => word.length >= 4 && !['yang', 'dan', 'atau', 'jasa', 'lainnya', 'untuk', 'dengan', 'dari', 'pada'].includes(word));
    let score = 0;
    words.forEach((word) => {
      if (new RegExp('\\b' + word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\b', 'u').test(q)) {
        score += word.length;
      }
    });
    if (normGroup.includes('makanan minuman tembakau') && /\bmakanan\b/u.test(q) && !/\b(restoran|penyediaan)\b/u.test(q)) {
      score += 12;
    }
    if (normGroup.includes('penyediaan makanan') && /\b(restoran|penyediaan)\b/u.test(q)) {
      score += 20;
    }
    if (score > bestScore) {
      bestScore = score;
      best = groupName;
    }
  });
  return best;
}

function inflasiChart(message, preferredYears) {
  const q = norm(message);
  if (q.includes('andil') || q.includes('komoditas')
    || /\b(barang|bahan|produk|komoditi|penyumbang|penyebab|pemicu|mempengaruhi|memengaruhi|pengaruh|kontribusi)\b/u.test(q)) {
    return null;
  }
  let kind = 'Y-on-Y';
  const explicitMtm = q.includes('m to m') || q.includes('mtm') || q.includes('month to month');
  const explicitYtd = q.includes('y to d') || q.includes('ytd') || q.includes('year to date');
  const explicitYoy = q.includes('y on y') || q.includes('yoy') || q.includes('year on year');
  const comparisonIntent = /\b(?:banding(?:kan)?|dibanding(?:kan)?|perbandingan|versus|vs|sulawesi tengah|sulteng)\b/u.test(q);
  if (explicitMtm) {
    kind = 'M-to-M';
  } else if (explicitYtd) {
    kind = 'Y-to-D';
  } else if (!explicitYoy && comparisonIntent) {
    kind = 'M-to-M';
  }
  const fullMonths = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
  const shortMonths = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
  const monthMentioned = /\b(januari|februari|maret|april|mei|juni|juli|agustus|september|oktober|november|desember)\b/u.test(q);
  let monthName = detectMonth(q);
  let monthIndex = fullMonths.indexOf(monthName);
  if (monthIndex < 0) {
    monthName = 'Desember';
    monthIndex = 11;
  }

  const data = inflasiGroupData();
  if (!data[kind] || !Object.keys(data[kind]).length) {
    return null;
  }
  const availableYears = Object.keys(data[kind]).map(Number).sort((a, b) => a - b);
  const askedYears = Array.isArray(preferredYears) && preferredYears.length ? preferredYears : detectYears(message);
  let years;
  if (askedYears.length) {
    years = askedYears.filter((year) => availableYears.includes(year)).sort((a, b) => a - b);
    if (!years.length) {
      return null;
    }
  } else {
    years = [availableYears[availableYears.length - 1]];
  }

  const wantsAllGroups = /\b(semua|tiap|setiap|per|antar|bandingkan)\s+kelompok\b/u.test(q)
    || q.includes('semua kategori') || q.includes('tiap kategori');
  const referenceGroups = Object.keys(data[kind][years[0]] || {});
  const groupName = wantsAllGroups ? '*' : inflasiPickGroup(q, referenceGroups);

  const series = [];
  let title;
  let conceptId;
  if (wantsAllGroups) {
    const year = years[0];
    Object.keys(data[kind][year] || {}).forEach((name) => {
      series.push({
        name: String(name),
        values: data[kind][year][name].map((value) => (value === null ? null : Number(value)))
      });
    });
    title = 'Inflasi ' + kind + ' per Kelompok Pengeluaran (' + year + ')';
    conceptId = 'inflasi_kelompok';
  } else {
    years.forEach((year) => {
      const values = data[kind][year] && data[kind][year][groupName];
      if (!Array.isArray(values)) {
        return;
      }
      series.push({
        name: years.length > 1 ? String(year) : '',
        values: values.map((value) => (value === null ? null : Number(value)))
      });
    });
    if (norm(groupName) === 'umum') {
      title = 'Inflasi ' + kind + ' Kabupaten Banggai (' + years.join(', ') + ')';
      conceptId = { 'Y-on-Y': 'inflasi_yoy', 'M-to-M': 'inflasi_mtm', 'Y-to-D': 'inflasi_ytd' }[kind] || 'inflasi';
    } else {
      title = 'Inflasi ' + kind + ' Kelompok ' + groupName + ' (' + years.join(', ') + ')';
      conceptId = 'inflasi_kelompok';
    }
  }
  if (!series.length) {
    return null;
  }
  let hasFinite = false;
  for (const item of series) {
    if (item.values.some((value) => value !== null && Number.isFinite(Number(value)))) {
      hasFinite = true;
      break;
    }
  }
  if (!hasFinite) {
    return null;
  }
  if (!monthMentioned && !wantsAllGroups) {
    let hasAtHighlight = false;
    let lastAvailable = null;
    series.forEach((item) => {
      const vals = Array.isArray(item.values) ? item.values : [];
      if (vals[monthIndex] !== undefined && vals[monthIndex] !== null) {
        hasAtHighlight = true;
      }
      vals.forEach((val, vi) => {
        if (val !== null && Number.isFinite(Number(val)) && (lastAvailable === null || vi > lastAvailable)) {
          lastAvailable = vi;
        }
      });
    });
    if (!hasAtHighlight && lastAvailable !== null && fullMonths[lastAvailable]) {
      monthIndex = lastAvailable;
      monthName = fullMonths[monthIndex];
    }
  }
  return {
    title,
    unit: 'Persen',
    axis: 'month',
    labels: shortMonths,
    series,
    indicator_keys: [conceptId],
    highlightIndexes: [monthIndex],
    highlightLabel: years.length > 1 ? monthName : monthName + ' ' + years[0],
    concept_id: conceptId
  };
}

function pickGenericSeries(topic, message, sources, preferredYears) {
  const q = norm(message);
  const sourceIds = {};
  (Array.isArray(sources) ? sources : []).forEach((source) => {
    if (source && typeof source === 'object' && source.id) {
      sourceIds[String(source.id)] = true;
    }
  });

  if (topic === 'ipm' && (q.includes('jenis kelamin') || q.includes('laki laki') || q.includes('perempuan'))) {
    return null;
  }

  let candidates = [];
  loadDocuments().forEach((doc) => {
    if (String(doc.topik || '') !== topic) {
      return;
    }
    if (topic === 'inflasi') {
      return;
    }
    const docTitle = String(doc.title || '');
    if (topic === 'ipm' && norm(docTitle).includes('menurut jenis kelamin')) {
      return;
    }
    let extracted = extractWideSeries(doc);
    if (!extracted.length) {
      extracted = extractVerticalSeries(doc);
    }
    candidates = candidates.concat(extracted);
  });

  const topicMacroKeys = {
    kemiskinan: ['kemiskinan_pct', 'jumlah_miskin', 'p1', 'p2', 'garis_kemiskinan', 'gini_ratio', 'hampir_miskin', 'aspiring_middle_class', 'kelas_menengah'],
    pengangguran: ['tpt', 'tpak'],
    pdrb: ['pertumbuhan_ekonomi', 'pdrb_perkapita', 'pdrb_adhb', 'pdrb_adhk'],
    ipm: ['ipm', 'uhh', 'hls', 'rls', 'pengeluaran_perkapita'],
    kependudukan: ['jumlah_penduduk_macro', 'pertumbuhan_penduduk']
  };
  macroSeries().forEach((macro) => {
    const macroKey = String(macro.key || '');
    if (topicMacroKeys[topic]) {
      const allowedKeys = topicMacroKeys[topic];
      if (!allowedKeys.includes(macroKey) && !(topic === 'pdrb' && macroKey.startsWith('pdrb_'))) {
        return;
      }
    }
    candidates.push(macro);
  });
  if (!candidates.length) {
    return null;
  }

  const askedYears = Array.isArray(preferredYears) && preferredYears.length ? preferredYears : detectYears(message);
  let requiredKey = null;
  if (topic === 'kemiskinan') {
    if (q.includes('garis kemiskinan') || (q.includes('garis') && q.includes('miskin'))) {
      requiredKey = 'garis_kemiskinan';
    } else if (/\bp1\b/u.test(q) || q.includes('kedalaman')) {
      requiredKey = 'p1';
    } else if (/\bp2\b/u.test(q) || q.includes('keparahan')) {
      requiredKey = 'p2';
    } else if (q.includes('jumlah') && q.includes('miskin')) {
      requiredKey = 'jumlah_miskin';
    } else if (q.includes('gini') || q.includes('ketimpangan')) {
      requiredKey = 'gini_ratio';
    } else if (q.includes('hampir miskin')) {
      requiredKey = 'hampir_miskin';
    } else if (q.includes('aspiring') || q.includes('middle class')) {
      requiredKey = 'aspiring_middle_class';
    } else if (q.includes('kelas menengah')) {
      requiredKey = 'kelas_menengah';
    }
  } else if (topic === 'pengangguran') {
    if (/\btpak\b/u.test(q) || q.includes('partisipasi angkatan kerja')) {
      requiredKey = 'tpak';
    } else if (q.includes('pengangguran') || /\btpt\b/u.test(q)) {
      requiredKey = 'tpt';
    }
  } else if (topic === 'pdrb') {
    if (q.includes('perkapita') || q.includes('per kapita')) {
      requiredKey = 'pdrb_perkapita';
    } else if (q.includes('pertumbuhan ekonomi')) {
      requiredKey = 'pertumbuhan_ekonomi';
    }
  } else if (topic === 'kependudukan') {
    if (q.includes('kepadatan')) {
      requiredKey = 'kepadatan_penduduk';
    } else if (q.includes('rasio') || q.includes('jenis kelamin') || q.includes('sex ratio')) {
      requiredKey = 'rasio_jenis_kelamin';
    } else if (q.includes('persentase') || q.includes('porsi') || q.includes('distribusi')) {
      requiredKey = 'persentase_penduduk';
    } else if (q.includes('laju') || q.includes('pertumbuhan')) {
      requiredKey = 'pertumbuhan_penduduk';
    } else {
      requiredKey = 'jumlah_penduduk_macro';
    }
  } else if (topic === 'ipm') {
    if (q.includes('umur harapan hidup') || /\buhh\b/u.test(q)) {
      requiredKey = 'uhh';
    } else if (q.includes('harapan lama sekolah') || /\bhls\b/u.test(q)) {
      requiredKey = 'hls';
    } else if (q.includes('lama sekolah') || /\brls\b/u.test(q)) {
      requiredKey = 'rls';
    } else if (q.includes('pengeluaran perkapita') || q.includes('pengeluaran per kapita')) {
      requiredKey = 'pengeluaran_perkapita';
    }
  }
  if (requiredKey !== null) {
    candidates = candidates.filter((series) => (series.key || '') === requiredKey);
    if (!candidates.length) {
      return null;
    }
  }

  let best = null;
  let bestScore = -Infinity;
  candidates.forEach((series) => {
    let score = 0;
    const count = series.years.length;
    score += Math.min(count, 8) * 4;
    if (askedYears.length) {
      for (const year of askedYears) {
        if (series.years.includes(year)) {
          score += 8;
          break;
        }
      }
    }
    if (sourceIds[series.doc_id]) {
      score += 3;
    }
    const key = series.key;
    const titleStop = ['yang', 'dan', 'untuk', 'tahun', 'kabupaten', 'banggai', 'indikator', 'data', 'statistik', 'berapa', 'menurut', 'jumlah', 'persentase', 'tingkat', 'rata', 'lainnya', 'tidak'];
    if (String(key || '').startsWith('macro_')) {
      let titleOverlap = 0;
      Array.from(new Set(norm(String(series.title || '') + ' ' + String(series.label || '')).split(' '))).forEach((word) => {
        if (word.length < 4 || titleStop.includes(word)) {
          return;
        }
        if ((' ' + q + ' ').includes(' ' + word + ' ')) {
          titleOverlap += 1;
        }
      });
      if (titleOverlap > 0) {
        score += 30 * titleOverlap;
      }
    }
    if (topic === 'kemiskinan') {
      let intent = 'default';
      if (q.includes('garis kemiskinan') || (q.includes('garis') && q.includes('miskin'))) {
        intent = 'garis_kemiskinan';
      } else if (/\bp1\b/u.test(q) || q.includes('kedalaman')) {
        intent = 'p1';
      } else if (/\bp2\b/u.test(q) || q.includes('keparahan')) {
        intent = 'p2';
      } else if (q.includes('jumlah') && q.includes('miskin')) {
        intent = 'jumlah_miskin';
      } else if (q.includes('persentase') || q.includes('persen')) {
        intent = 'kemiskinan_pct';
      }
      if (intent === 'default') {
        if (key === 'kemiskinan_pct') {
          score += 30;
        } else if (key === 'garis_kemiskinan') {
          score += 10;
        } else {
          score += 2;
        }
      } else {
        score += key === intent ? 60 : -30;
      }
      if (key === 'p1') {
        score -= 50;
      }
    } else if (topic === 'pdrb') {
      const wantBerlaku = q.includes('berlaku') || q.includes('nominal') || q.includes('adhb');
      let wantKonstan = q.includes('konstan') || q.includes('riil') || q.includes('tetap');
      wantKonstan = wantKonstan && !wantBerlaku;
      const isKonstan = key.includes('_konstan_');
      score += wantKonstan === isKonstan ? 20 : -20;
      const isTotal = key.includes('_total');
      score += isTotal ? 18 : 0;
      const label = norm(series.label || '');
      const stop = ['dan', 'yang', 'di', 'ke', 'dari', 'untuk', 'jasa', 'lainnya', 'kegiatan', 'sosial', 'wajib', 'menurut', 'lapangan', 'usaha', 'pdrb', 'produk', 'domestik', 'regional', 'bruto', 'harga', 'berlaku', 'konstan', 'tahun', 'berapa', 'kabupaten', 'banggai', 'total', 'atas', 'dasar'];
      let overlap = 0;
      Array.from(new Set(label.split(' '))).forEach((word) => {
        if (word.length < 4 || stop.includes(word)) {
          return;
        }
        if ((' ' + q + ' ').includes(' ' + word + ' ')) {
          overlap += 1;
        }
      });
      if (overlap > 0) {
        score += 40 * overlap;
        if (!isTotal) {
          score += 10;
        }
      }
    } else if (topic === 'pengangguran') {
      score += 10;
    } else if (topic === 'ipm') {
      if (requiredKey === null) {
        score += key === 'ipm' ? 40 : -10;
      } else {
        score += 10;
      }
    }

    if (score > bestScore) {
      bestScore = score;
      best = series;
    }
  });
  return best;
}

function pdrbCombined(message, preferredYears) {
  const q = norm(message);
  if (q.includes('perkapita') || q.includes('per kapita') || q.includes('pertumbuhan ekonomi')) {
    return null;
  }
  const byLabel = {};
  loadDocuments().forEach((doc) => {
    if (String(doc.topik || '') !== 'pdrb') {
      return;
    }
    extractWideSeries(doc).forEach((series) => {
      const key = String(series.key || '');
      let kind = '';
      if (key.startsWith('pdrb_berlaku_')) kind = 'berlaku';
      else if (key.startsWith('pdrb_konstan_')) kind = 'konstan';
      else return;
      const label = String(series.label || '').trim();
      const normLabel = norm(label);
      if (!label || !normLabel) return;
      if (!byLabel[normLabel]) byLabel[normLabel] = { label };
      byLabel[normLabel][kind] = series;
    });
  });
  const labelsKey = Object.keys(byLabel);
  if (!labelsKey.length) return null;
  const stop = ['produk', 'domestik', 'regional', 'bruto', 'pdrb', 'kabupaten', 'banggai', 'tahun', 'harga', 'berlaku', 'konstan', 'berapa', 'data', 'statistik', 'ekonomi', 'menurut', 'lapangan', 'usaha', 'total', 'atas', 'dasar', 'yang', 'dan', 'di', 'ke', 'dari', 'untuk', 'pada'];
  let bestNorm = null;
  let bestScore = 0;
  labelsKey.forEach((normLabel) => {
    const pair = byLabel[normLabel];
    if (!pair.berlaku || !pair.konstan) return;
    const isTotal = normLabel.includes('produk domestik regional bruto');
    let score = 0;
    if (!isTotal) {
      Array.from(new Set(normLabel.split(' '))).forEach((word) => {
        if (word.length < 4 || stop.includes(word)) return;
        if ((' ' + q + ' ').includes(' ' + word + ' ')) score += word.length;
      });
    }
    if (score > bestScore || bestNorm === null || (score === 0 && bestScore === 0 && isTotal)) {
      if (score > 0 || bestNorm === null || (isTotal && bestScore === 0)) {
        bestNorm = normLabel;
        bestScore = score;
      }
    }
  });
  if (!bestNorm || !byLabel[bestNorm].berlaku || !byLabel[bestNorm].konstan) return null;
  const pair = byLabel[bestNorm];
  const yearSet = new Set();
  [pair.berlaku, pair.konstan].forEach((ser) => (ser.years || []).forEach((y) => yearSet.add(Number(y))));
  const years = Array.from(yearSet).sort((a, b) => a - b);
  if (years.length < 2) return null;
  const toMap = (ser) => {
    const map = {};
    (ser.years || []).forEach((y, idx) => { map[Number(y)] = Number(ser.values[idx]); });
    return map;
  };
  const bMap = toMap(pair.berlaku);
  const kMap = toMap(pair.konstan);
  const bVals = years.map((y) => (bMap[y] === undefined ? null : bMap[y]));
  const kVals = years.map((y) => (kMap[y] === undefined ? null : kMap[y]));
  const askedYears = Array.isArray(preferredYears) && preferredYears.length ? preferredYears : detectYears(message);
  let highlightYears = [];
  if (askedYears.length) {
    highlightYears = askedYears.filter((y) => years.includes(Number(y))).map(Number);
  } else {
    highlightYears = [years[years.length - 1]];
  }
  highlightYears = Array.from(new Set(highlightYears));
  const highlightIndexes = [];
  highlightYears.forEach((y) => { const idx = years.indexOf(y); if (idx >= 0) highlightIndexes.push(idx); });
  const isTotal = bestNorm.includes('produk domestik regional bruto');
  const title = isTotal ? 'PDRB Kabupaten Banggai: Harga Berlaku vs Harga Konstan'
    : 'PDRB ' + pair.label + ': Harga Berlaku vs Harga Konstan';
  return {
    title,
    unit: 'Miliar Rupiah',
    axis: 'year',
    labels: years.map(String),
    series: [
      { name: 'Harga Berlaku (ADHB)', values: bVals },
      { name: 'Harga Konstan (ADHK)', values: kVals }
    ],
    indicator_keys: isTotal
      ? ['pdrb_berlaku_total', 'pdrb_konstan_total']
      : ['pdrb_berlaku_' + bestNorm.replace(/\s+/g, '_'), 'pdrb_konstan_' + bestNorm.replace(/\s+/g, '_')],
    highlightIndexes,
    highlightLabel: highlightYears.join(', '),
    concept_id: 'pdrb_combined'
  };
}

function buildChart(message, sources, preferredYears) {
  const cleanMessage = String(message === undefined || message === null ? '' : message).trim();
  if (cleanMessage === '') {
    return null;
  }
  if (/\b(ekstrem|ekstrim)\b/iu.test(cleanMessage)) {
    return null;
  }
  if (/\b(?:kecamatan|distrik)\b/iu.test(cleanMessage)
    && /\b(?:terbanyak|tertinggi|terendah|terkecil|terbesar|paling\s+(?:banyak|tinggi|rendah|kecil|besar|sedikit))\b/iu.test(cleanMessage)) {
    return null;
  }
  const topic = detectTopic(cleanMessage, Array.isArray(sources) ? sources : []);
  if (!topic) {
    return null;
  }
  if (topic === 'inflasi') {
    return inflasiChart(cleanMessage, preferredYears);
  }
  if (topic === 'pdrb') {
    const combined = pdrbCombined(cleanMessage, preferredYears);
    if (combined) return combined;
  }
  let series = null;
  if (topic === 'kependudukan') {
    series = kependudukanSeries(cleanMessage, preferredYears);
    if (series && Array.isArray(series.series)) return series;
    if (!series) {
      series = pickGenericSeries(topic, cleanMessage, Array.isArray(sources) ? sources : [], preferredYears);
    }
  } else {
    series = pickGenericSeries(topic, cleanMessage, Array.isArray(sources) ? sources : [], preferredYears);
  }
  if (!series || !Array.isArray(series.years) || series.years.length < 2) {
    return null;
  }

  const pairs = {};
  series.years.forEach((year, index) => {
    pairs[Number(year)] = Number(series.values[index]);
  });
  const years = Object.keys(pairs).map(Number).sort((a, b) => a - b);
  const values = years.map((year) => pairs[year]);

  const askedYears = Array.isArray(preferredYears) && preferredYears.length ? preferredYears : detectYears(cleanMessage);
  let highlightYears = [];
  if (askedYears.length) {
    highlightYears = askedYears.filter((year) => years.includes(year));
  } else {
    highlightYears = [years[years.length - 1]];
  }
  highlightYears = Array.from(new Set(highlightYears));
  const highlightIndexes = [];
  highlightYears.forEach((year) => {
    const index = years.indexOf(year);
    if (index >= 0) {
      highlightIndexes.push(index);
    }
  });

  return {
    title: String(series.title || ''),
    unit: String(series.unit || ''),
    axis: 'year',
    labels: years.map(String),
    series: [{
      name: '',
      values
    }],
    indicator_keys: [String(series.key || '')],
    highlightIndexes,
    highlightLabel: highlightYears.join(', '),
    concept_id: String(series.key || '')
  };
}

function buildKondef(message, chart) {
  let payload = null;
  try {
    payload = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data', 'glosarium.json'), 'utf8'));
  } catch (error) {
    try {
      payload = require('../data/glosarium.json');
    } catch (fallbackError) {
      payload = null;
    }
  }
  const entries = payload && Array.isArray(payload.istilah) ? payload.istilah : [];
  if (!entries.length) {
    return null;
  }
  const byId = {};
  entries.forEach((entry) => {
    if (entry && entry.id) {
      byId[String(entry.id)] = entry;
    }
  });
  let conceptId = chart && chart.concept_id ? String(chart.concept_id) : '';
  let primaryId = null;
  let relatedIds = [];
  if (conceptId.startsWith('inflasi')) {
    primaryId = 'inflasi';
    relatedIds = conceptId === 'inflasi_kelompok'
      ? ['inflasi-kelompok', 'inflasi-yoy', 'inflasi-mtm', 'inflasi-ytd']
      : ['inflasi-yoy', 'inflasi-mtm', 'inflasi-ytd'];
  } else if (['kemiskinan_pct', 'kemiskinan', 'kemiskinan_lain'].includes(conceptId)) {
    primaryId = 'kemiskinan';
    relatedIds = ['garis-kemiskinan', 'penduduk-miskin', 'p1', 'p2'];
  } else if (conceptId === 'pdrb_combined' || (conceptId !== 'pdrb_perkapita' && conceptId.startsWith('pdrb_'))) {
    primaryId = 'pdrb';
    relatedIds = ['pdrb-adhb', 'pdrb-adhk'];
  } else if (conceptId.startsWith('kependudukan_gender')) {
    primaryId = 'penduduk-gender';
    relatedIds = ['rasio-jenis-kelamin'];
  } else if (conceptId === 'kependudukan_porsi') {
    primaryId = 'persentase-penduduk';
    relatedIds = ['jumlah-penduduk'];
  } else if (conceptId === 'kelompok_umur') {
    primaryId = 'kelompok-umur';
  }
  const map = {
    p1: 'p1',
    p2: 'p2',
    garis_kemiskinan: 'garis-kemiskinan',
    jumlah_miskin: 'penduduk-miskin',
    kemiskinan_pct: 'kemiskinan',
    ipm: 'ipm',
    tpt: 'tpt',
    tpak: 'tpak',
    pdrb_perkapita: 'pdrb-perkapita',
    pertumbuhan_ekonomi: 'pertumbuhan-ekonomi',
    gini_ratio: 'gini-ratio',
    uhh: 'uhh',
    hls: 'hls',
    rls: 'rls',
    pengeluaran_perkapita: 'ipm',
    kependudukan_penduduk: 'jumlah-penduduk',
    kependudukan_porsi: 'jumlah-penduduk',
    kependudukan_kepadatan: 'kepadatan-penduduk',
    kependudukan_laju: 'laju-pertumbuhan-penduduk',
    pertumbuhan_penduduk: 'laju-pertumbuhan-penduduk',
    kependudukan_rasio: 'rasio-jenis-kelamin',
    inflasi_yoy: 'inflasi-yoy',
    inflasi_mtm: 'inflasi-mtm',
    inflasi_ytd: 'inflasi-ytd',
    inflasi_kelompok: 'inflasi-kelompok',
    inflasi: 'inflasi'
  };
  let entry = null;
  if (primaryId !== null) {
    entry = byId[primaryId] || null;
  } else if (conceptId && map[conceptId] && byId[map[conceptId]]) {
    entry = byId[map[conceptId]];
  }
  if (!entry) {
    const q = ' ' + norm(message) + ' ';
    let bestLen = 0;
    entries.forEach((candidate) => {
      if (!candidate || candidate.status !== 'approved') {
        return;
      }
      const terms = [String(candidate.istilah || '')].concat(Array.isArray(candidate.alias) ? candidate.alias : []);
      terms.forEach((term) => {
        const normTerm = norm(term);
        if (normTerm !== '' && q.includes(' ' + normTerm + ' ') && normTerm.length > bestLen) {
          entry = candidate;
          bestLen = normTerm.length;
        }
      });
    });
  }
  if (!entry || !String(entry.definisi || '').trim()) {
    const title = chart && chart.title ? String(chart.title).trim() : '';
    if (!title) {
      return null;
    }
    const unit = chart.unit ? String(chart.unit).trim() : '';
    const axis = chart.axis === 'month' ? 'month' : 'year';
    return {
      istilah: title,
      definisi: title + ' adalah indikator statistik BPS Kabupaten Banggai yang ditampilkan SISTA'
        + (unit ? ' dalam satuan ' + unit : '') + '.',
      contoh: 'Nilai ' + title + ' ditampilkan ' + (axis === 'month' ? 'per bulan' : 'per tahun')
        + '; bandingkan titik pada grafik untuk melihat perubahan antarperiode.'
    };
  }
  const result = {
    istilah: String(entry.istilah || ''),
    definisi: String(entry.definisi || ''),
    contoh: String(entry.contoh || '')
  };
  if (relatedIds.length) {
    const related = [];
    relatedIds.forEach((rid) => {
      const item = byId[rid];
      if (item && item.istilah && item.istilah !== entry.istilah) {
        related.push({
          istilah: String(item.istilah || ''),
          definisi: String(item.definisi || ''),
          contoh: String(item.contoh || '')
        });
      }
    });
    if (related.length) {
      result.terkait = related;
    }
  }
  return result;
}

module.exports = {
  buildChart,
  buildKondef
};
