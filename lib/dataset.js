'use strict';

const crypto = require('crypto');

const TOPIC_ALIASES = {
  inflasi: ['inflasi', 'harga', 'ihk', 'konsumen', 'm-to-m', 'y-on-y', 'y-to-d', 'inflation', 'cpi'],
  ipm: ['ipm', 'pembangunan manusia', 'harapan hidup', 'pendidikan', 'hdi', 'human development'],
  kemiskinan: ['miskin', 'kemiskinan', 'garis kemiskinan', 'gini', 'gini ratio', 'rasio gini', 'ratio gini', 'indeks gini', 'indeks gini rasio', 'ketimpangan', 'ketimpangan pendapatan', 'distribusi pendapatan', 'p1', 'p2', 'poverty', 'poor'],
  pengangguran: ['pengangguran', 'tpt', 'kerja', 'tenaga kerja', 'unemployment', 'unemployed', 'jobless'],
  kependudukan: ['penduduk', 'pddk', 'kependudukan', 'kecamatan', 'kepadatan', 'rasio jenis kelamin', 'rasio jk', 'laju pertumbuhan', 'populasi', 'warga', 'tinggal', 'jiwa', 'population', 'people', 'residents'],
  pdrb: ['pdrb', 'lapangan usaha', 'ekonomi', 'produk domestik regional bruto', 'grdp', 'gdp']
};

const MONTH_MAP = {
  januari: 'Januari', jan: 'Januari',
  februari: 'Februari', feb: 'Februari',
  maret: 'Maret', mar: 'Maret',
  april: 'April', apr: 'April',
  mei: 'Mei',
  juni: 'Juni', jun: 'Juni',
  juli: 'Juli', jul: 'Juli',
  agustus: 'Agustus', agu: 'Agustus', agt: 'Agustus',
  september: 'September', sep: 'September',
  oktober: 'Oktober', okt: 'Oktober',
  november: 'November', nov: 'November',
  desember: 'Desember', des: 'Desember'
};

const MONTH_ORDER = [
  'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'
];

function normalizeText(text) {
  let value = String(text === undefined || text === null ? '' : text);
  value = value.replace(/\r\n?/g, '\n');
  value = value.replace(/^\uFEFF/, '');
  value = value.replace(/[ \t]+$/gm, '');
  value = value.replace(/\n{4,}/g, '\n\n\n');
  return value.trim();
}

function hashText(text) {
  return crypto.createHash('sha256').update(normalizeText(text), 'utf8').digest('hex');
}

function detectTopic(filename, text) {
  const filenameHay = String(filename || '').toLowerCase();
  const textHay = String(text || '').slice(0, 60000).toLowerCase();
  let best = '';
  let bestScore = 0;

  Object.keys(TOPIC_ALIASES).forEach((topic) => {
    let score = 0;
    TOPIC_ALIASES[topic].forEach((alias) => {
      if (filenameHay.includes(alias)) {
        score += 6;
      }
      const count = textHay.split(alias).length - 1;
      if (count > 0) {
        score += Math.min(10, count);
      }
    });
    if (score > bestScore) {
      best = topic;
      bestScore = score;
    }
  });

  return bestScore > 0 ? best : '';
}

function detectYears(text) {
  const value = String(text || '');
  const years = new Set();
  const matches = value.matchAll(/\b(20\d{2})\b/gu);
  for (const match of matches) {
    const year = Number(match[1]);
    if (year >= 2000 && year <= 2100) {
      years.add(year);
    }
  }
  const rangePattern = /\b(20\d{2})\s*(?:-|sampai|hingga|s\s*d|sd)\s*(20\d{2})\b/gu;
  let range;
  while ((range = rangePattern.exec(value)) !== null) {
    const from = Number(range[1]);
    const to = Number(range[2]);
    if (from <= to && to - from <= 10) {
      for (let year = from; year <= to; year += 1) {
        years.add(year);
      }
    }
  }
  return Array.from(years).sort((a, b) => a - b).slice(0, 40);
}

function detectMonths(text) {
  const hay = String(text || '').toLowerCase();
  const found = new Set();
  Object.keys(MONTH_MAP).forEach((needle) => {
    const pattern = new RegExp('\\b' + needle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\b', 'u');
    if (pattern.test(hay)) {
      found.add(MONTH_MAP[needle]);
    }
  });
  return MONTH_ORDER.filter((month) => found.has(month));
}

function detectMeta(filename, text) {
  const base = String(filename || '').replace(/\.[^.]+$/, '');
  const filenameYears = detectYears(base);
  const textYears = detectYears(text);
  return {
    topik: detectTopic(base, text),
    years: textYears,
    primary_years: filenameYears.length ? filenameYears : textYears,
    months: detectMonths(text)
  };
}

function splitText(text, limit) {
  const max = typeof limit === 'number' ? limit : 45000;
  const value = normalizeText(text);
  if (value === '') {
    return [];
  }
  if (value.length <= max) {
    return [value];
  }

  const chunks = [];
  let current = '';

  value.split('\n').forEach((line) => {
    if (line.length > max) {
      if (current.trim() !== '') {
        chunks.push(current.trim());
        current = '';
      }
      let offset = 0;
      while (offset < line.length) {
        chunks.push(line.slice(offset, offset + max));
        offset += max;
      }
      return;
    }

    const candidate = current === '' ? line : current + '\n' + line;
    if (candidate.length > max) {
      if (current.trim() !== '') {
        chunks.push(current.trim());
      }
      current = line;
    } else {
      current = candidate;
    }
  });

  if (current.trim() !== '') {
    chunks.push(current.trim());
  }
  return chunks;
}

function parseDelimitedLine(line, delimiter) {
  const cells = [];
  let current = '';
  let inQuotes = false;

  for (let index = 0; index < line.length; index += 1) {
    const char = line[index];
    if (inQuotes) {
      if (char === '"') {
        if (line[index + 1] === '"') {
          current += '"';
          index += 1;
        } else {
          inQuotes = false;
        }
      } else {
        current += char;
      }
    } else if (char === '"') {
      inQuotes = true;
    } else if (char === delimiter) {
      cells.push(current);
      current = '';
    } else {
      current += char;
    }
  }
  cells.push(current);
  return cells.map((cell) => cell.trim());
}

function parseDelimited(buffer, extension) {
  const ext = String(extension || '').toLowerCase();
  let raw = Buffer.isBuffer(buffer) ? buffer.toString('utf8') : String(buffer || '');
  raw = raw.replace(/^\uFEFF/, '');

  let delimiter = '\t';
  if (ext === 'csv') {
    const firstLine = raw.split(/\r?\n/)[0] || '';
    const counts = {
      ',': (firstLine.match(/,/g) || []).length,
      ';': (firstLine.match(/;/g) || []).length,
      '\t': (firstLine.match(/\t/g) || []).length
    };
    delimiter = Object.keys(counts).sort((a, b) => counts[b] - counts[a])[0];
    if (!counts[delimiter]) {
      delimiter = ',';
    }
  }

  const lines = raw.split(/\r\n|\r|\n/);
  const out = [];
  for (const line of lines) {
    if (line.trim() === '') {
      continue;
    }
    out.push(parseDelimitedLine(line, delimiter).join(' | '));
    if (out.length >= 2000) {
      break;
    }
  }
  return out.join('\n');
}

function parseXlsx(buffer) {
  const XLSX = require('xlsx');
  const workbook = XLSX.read(buffer, { type: 'buffer' });
  const parts = [];

  workbook.SheetNames.forEach((name) => {
    const sheet = workbook.Sheets[name];
    if (!sheet) {
      return;
    }
    const rows = XLSX.utils.sheet_to_json(sheet, {
      header: 1,
      raw: false,
      defval: '',
      blankrows: false
    });
    const lines = [];
    for (const row of rows) {
      if (!Array.isArray(row)) {
        continue;
      }
      const line = row.map((cell) => String(cell === undefined || cell === null ? '' : cell).trim()).join(' | ');
      if (line.replace(/\|/g, '').trim() === '') {
        continue;
      }
      lines.push(line);
      if (lines.length >= 2000) {
        break;
      }
    }
    if (lines.length) {
      parts.push({ name: String(name || ''), text: lines.join('\n'), rows: lines.length });
    }
  });

  return parts;
}

function buildEntries(parts, options) {
  const entries = [];
  let total = 0;
  const multipleParts = parts.length > 1;

  for (const part of parts) {
    const text = normalizeText(part.text);
    if (text === '') {
      continue;
    }
    const chunks = splitText(text);
    const chunkCount = chunks.length;

    for (let index = 0; index < chunks.length; index += 1) {
      if (total >= 20) {
        return entries;
      }
      let title = options.baseTitle;
      if (multipleParts && part.name) {
        title += ' - ' + part.name;
      }
      if (chunkCount > 1) {
        title += ' (bagian ' + (index + 1) + ')';
      }
      entries.push({
        title,
        topik: options.topik,
        file: options.file,
        sheet: part.name || '',
        years: options.years,
        primary_years: options.primary_years,
        months: options.months,
        text: chunks[index],
        status: options.status,
        origin: options.origin || 'panel-upload'
      });
      total += 1;
    }
  }

  return entries;
}

module.exports = {
  TOPIC_ALIASES,
  normalizeText,
  hashText,
  detectTopic,
  detectYears,
  detectMonths,
  detectMeta,
  splitText,
  parseDelimited,
  parseXlsx,
  buildEntries
};
