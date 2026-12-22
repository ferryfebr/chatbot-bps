'use strict';

const fs = require('fs');
const path = require('path');

let cached = null;

function normPhrase(value) {
  return String(value === undefined || value === null ? '' : value)
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function slug(value) {
  return String(value || '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
}

function parseNum(raw) {
  let s = String(raw === undefined || raw === null ? '' : raw).trim();
  if (s === '' || s === '-' || s === '\u2013' || s === '\u2014') return null;
  s = s.replace(/[\u00A0 ]/g, '').replace(/[^0-9,.\-]/g, '');
  if (!s || s === '-' || !/\d/.test(s)) return null;
  if (s.includes(',') && s.includes('.')) {
    if (s.lastIndexOf(',') > s.lastIndexOf('.')) {
      s = s.replace(/\./g, '').replace(/,/g, '.');
    } else {
      s = s.replace(/,/g, '');
    }
  } else if (s.includes(',')) {
    s = s.replace(/\./g, '').replace(/,/g, '.');
  } else if (/^-?\d{1,3}(\.\d{3}){2,}$/.test(s)) {
    s = s.replace(/\./g, '');
  }
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

function numOrNull(value) {
  if (value === null || value === undefined || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function monthNames() {
  return ['', 'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
}

function parseMonth(raw) {
  const text = normPhrase(raw);
  if (text === '') return null;
  if (/^\d{1,2}$/.test(text)) {
    const n = Number(text);
    return n >= 1 && n <= 12 ? n : null;
  }
  const aliases = {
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
  return aliases[text] || null;
}

function aliasMap() {
  return {
    jumlah_penduduk: ['jumlah penduduk', 'total penduduk', 'penduduk kabupaten'],
    penduduk_laki_laki: ['penduduk laki laki', 'penduduk laki-laki', 'laki laki', 'laki-laki', 'pria'],
    penduduk_perempuan: ['penduduk perempuan', 'perempuan', 'wanita'],
    laju_pertumbuhan_penduduk: ['laju pertumbuhan penduduk', 'pertumbuhan penduduk', 'laju pertumbuhan'],
    persentase_penduduk: ['persentase penduduk', 'porsi penduduk', 'distribusi persentase penduduk'],
    kepadatan_penduduk: ['kepadatan penduduk', 'kepadatan'],
    rasio_jenis_kelamin: ['rasio jenis kelamin', 'rasio jk', 'sex ratio'],
    kemiskinan_pct: ['kemiskinan', 'persentase penduduk miskin', 'tingkat kemiskinan', 'persentase kemiskinan'],
    jumlah_miskin: ['jumlah penduduk miskin', 'jumlah miskin'],
    garis_kemiskinan: ['garis kemiskinan'],
    p1: ['p1', 'indeks kedalaman kemiskinan', 'kedalaman kemiskinan'],
    p2: ['p2', 'indeks keparahan kemiskinan', 'keparahan kemiskinan'],
    ipm: ['ipm', 'indeks pembangunan manusia'],
    ipm_laki_laki: ['ipm laki laki', 'ipm laki-laki'],
    ipm_perempuan: ['ipm perempuan'],
    inflasi_yoy: ['inflasi y on y', 'inflasi yoy', 'inflasi year on year', 'inflasi y-on-y', 'inflasi tahunan yoy', 'inflasi tahunan'],
    inflasi_mtm: ['inflasi m to m', 'inflasi mtm', 'inflasi month to month', 'inflasi m-to-m'],
    inflasi_ytd: ['inflasi y to d', 'inflasi ytd', 'inflasi year to date', 'inflasi y-to-d'],
    tpt: ['tpt', 'tingkat pengangguran terbuka', 'pengangguran terbuka', 'pengangguran'],
    tpak: ['tpak', 'tingkat partisipasi angkatan kerja', 'partisipasi angkatan kerja'],
    pdrb_berlaku_total: ['pdrb harga berlaku', 'pdrb atas dasar harga berlaku', 'pdrb adhb', 'pdrb berlaku', 'pdrb total harga berlaku'],
    pdrb_konstan_total: ['pdrb harga konstan', 'pdrb atas dasar harga konstan', 'pdrb adhk', 'pdrb konstan', 'pdrb total harga konstan'],
    pdrb_perkapita: ['pdrb per kapita', 'pdrb perkapita'],
    pertumbuhan_ekonomi: ['pertumbuhan ekonomi', 'laju pertumbuhan ekonomi'],
    gini_ratio: ['gini ratio', 'rasio gini', 'indeks gini', 'gini'],
    uhh: ['umur harapan hidup', 'uhh'],
    hls: ['harapan lama sekolah', 'hls'],
    rls: ['rata rata lama sekolah', 'rata-rata lama sekolah', 'rls'],
    pengeluaran_perkapita: ['pengeluaran perkapita', 'pengeluaran per kapita', 'pengeluaran perkapita disesuaikan', 'pengeluaran per kapita disesuaikan'],
    ihk: ['indeks harga konsumen', 'ihk'],
    kelompok_umur: ['kelompok umur', 'penduduk menurut umur', 'struktur umur']
  };
}

function canonicalKey(topik, indikator) {
  const n = normPhrase(indikator);
  const map = aliasMap();
  for (const key of Object.keys(map)) {
    for (const alias of map[key]) {
      if (normPhrase(alias) === n) return key;
    }
  }
  if (n.includes('harga berlaku') || /\badhb\b/u.test(n) || n.endsWith(' berlaku')) {
    const core = n.replace(/\b(pdrb|atas|dasar|harga|berlaku|adhb|kabupaten|banggai)\b/gu, ' ');
    const s = slug(core);
    return s ? 'pdrb_berlaku_' + s : 'pdrb_berlaku_total';
  }
  if (n.includes('harga konstan') || /\badhk\b/u.test(n) || n.endsWith(' konstan')) {
    const core = n.replace(/\b(pdrb|atas|dasar|harga|konstan|adhk|kabupaten|banggai)\b/gu, ' ');
    const s = slug(core);
    return s ? 'pdrb_konstan_' + s : 'pdrb_konstan_total';
  }
  return 'custom_' + slug(n);
}

function keyFromChartKey(key) {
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

function isAdditive(key) {
  return ['jumlah_penduduk', 'penduduk_laki_laki', 'penduduk_perempuan', 'jumlah_miskin', 'pdrb_berlaku_total', 'pdrb_konstan_total'].includes(key)
    || String(key).startsWith('pdrb_berlaku_')
    || String(key).startsWith('pdrb_konstan_');
}

function parseCsv(text, delimiter) {
  const rows = [];
  let row = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < text.length; i += 1) {
    const c = text[i];
    if (quoted) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i += 1;
        } else {
          quoted = false;
        }
      } else {
        cell += c;
      }
    } else if (c === '"') {
      quoted = true;
    } else if (c === delimiter) {
      row.push(cell);
      cell = '';
    } else if (c === '\r' || c === '\n') {
      if (c === '\r' && text[i + 1] === '\n') i += 1;
      row.push(cell);
      if (row.some((v) => String(v).trim() !== '')) rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += c;
    }
  }
  row.push(cell);
  if (row.some((v) => String(v).trim() !== '')) rows.push(row);
  return rows;
}

function detectDelimiter(text) {
  const lines = String(text || '').replace(/^\uFEFF/, '').split(/\r\n|\r|\n/);
  let sample = '';
  for (const line of lines) {
    const trimmed = line.trim();
    if (trimmed !== '' && !trimmed.startsWith('#')) {
      sample = line;
      break;
    }
  }
  const comma = (sample.match(/,/g) || []).length;
  const semi = (sample.match(/;/g) || []).length;
  const tab = (sample.match(/\t/g) || []).length;
  if (semi > comma && semi >= tab) return ';';
  if (tab > comma && tab > semi) return '\t';
  return ',';
}

function normalizeTable(table) {
  const input = Array.isArray(table) ? table : [];
  const columnFinders = {
    topik: ['topik', 'topic'],
    indikator: ['indikator', 'indicator', 'nama indikator', 'nama'],
    tahun: ['tahun', 'year'],
    bulan: ['bulan', 'month'],
    banggai: ['banggai', 'nilai banggai', 'kabupaten banggai'],
    sulteng: ['sulawesi tengah', 'sulteng', 'nilai sulawesi tengah', 'provinsi'],
    satuan: ['satuan', 'unit'],
    catatan: ['catatan', 'note', 'keterangan']
  };
  const findIn = (index, keys) => {
    for (const key of keys) {
      const k = slug(key);
      if (index[k] !== undefined) return index[k];
    }
    return -1;
  };

  let headerIndex = -1;
  let index = {};
  const limit = Math.min(input.length, 30);
  for (let i = 0; i < limit; i += 1) {
    const row = Array.isArray(input[i]) ? input[i] : [];
    const first = String(row[0] === undefined || row[0] === null ? '' : row[0]).trim();
    if (first.startsWith('#')) continue;
    if (!row.some((cell) => String(cell === undefined || cell === null ? '' : cell).trim() !== '')) continue;
    const slugIndex = {};
    row.forEach((name, idx) => {
      const key = slug(name);
      if (key && slugIndex[key] === undefined) slugIndex[key] = idx;
    });
    if (
      findIn(slugIndex, columnFinders.indikator) >= 0
      && findIn(slugIndex, columnFinders.tahun) >= 0
      && findIn(slugIndex, columnFinders.sulteng) >= 0
    ) {
      headerIndex = i;
      index = slugIndex;
      break;
    }
  }
  if (headerIndex < 0) {
    throw new Error('Format header tidak sesuai. Gunakan kolom: topik, indikator, tahun, banggai, sulawesi_tengah, satuan, catatan.');
  }

  const iTopik = findIn(index, columnFinders.topik);
  const iIndikator = findIn(index, columnFinders.indikator);
  const iTahun = findIn(index, columnFinders.tahun);
  const iBulan = findIn(index, columnFinders.bulan);
  const iBanggai = findIn(index, columnFinders.banggai);
  const iSulteng = findIn(index, columnFinders.sulteng);
  const iSatuan = findIn(index, columnFinders.satuan);
  const iCatatan = findIn(index, columnFinders.catatan);

  const cell = (row, idx) => (idx < 0 ? '' : String(row[idx] === undefined || row[idx] === null ? '' : row[idx]).trim());
  const rows = [];
  const warnings = [];
  let rawRows = 0;
  let skipped = 0;

  for (let r = headerIndex + 1; r < input.length; r += 1) {
    const row = Array.isArray(input[r]) ? input[r] : [];
    const first = String(row[0] === undefined || row[0] === null ? '' : row[0]).trim();
    if (first.startsWith('#')) continue;
    if (!row.some((value) => String(value === undefined || value === null ? '' : value).trim() !== '')) continue;
    rawRows += 1;
    const label = 'Baris ' + (rawRows + 1);

    const indikator = cell(row, iIndikator);
    if (indikator === '') {
      skipped += 1;
      if (warnings.length < 8) warnings.push(label + ': nama indikator kosong, dilewati.');
      continue;
    }

    const tahunRaw = cell(row, iTahun);
    const tm = /\b(20\d{2})\b/.exec(tahunRaw);
    if (!tm) {
      skipped += 1;
      if (warnings.length < 8) warnings.push(label + ': tahun "' + tahunRaw + '" tidak valid, dilewati.');
      continue;
    }
    const tahun = Number(tm[1]);
    if (tahun < 2000 || tahun > 2100) {
      skipped += 1;
      if (warnings.length < 8) warnings.push(label + ': tahun di luar rentang 2000-2100, dilewati.');
      continue;
    }

    let bulan = null;
    const bulanRaw = cell(row, iBulan);
    if (bulanRaw !== '') {
      bulan = parseMonth(bulanRaw);
      if (bulan === null) {
        skipped += 1;
        if (warnings.length < 8) warnings.push(label + ': bulan "' + bulanRaw + '" tidak valid, dilewati.');
        continue;
      }
    }

    const sulteng = parseNum(cell(row, iSulteng));
    if (sulteng === null) {
      skipped += 1;
      if (warnings.length < 8) warnings.push(label + ': nilai Sulawesi Tengah kosong/tidak valid, dilewati.');
      continue;
    }
    const banggai = iBanggai < 0 ? null : parseNum(cell(row, iBanggai));
    const topik = cell(row, iTopik).toLowerCase();
    const key = canonicalKey(topik, indikator);

    rows.push({
      key,
      topik,
      indikator,
      tahun,
      bulan,
      banggai,
      sulawesi_tengah: sulteng,
      satuan: cell(row, iSatuan),
      catatan: cell(row, iCatatan)
    });
  }

  return { rows, warnings, raw_rows: rawRows, skipped };
}

function normalizeCsvText(raw) {
  const text = String(raw === undefined || raw === null ? '' : raw).replace(/^\uFEFF/, '');
  if (text.trim() === '') {
    throw new Error('File/teks CSV kosong.');
  }
  return normalizeTable(parseCsv(text, detectDelimiter(text)));
}

function normalizeBpsInflationTable(table, filename, sheetName) {
  const input = Array.isArray(table) ? table : [];
  const textRows = input
    .filter((row) => Array.isArray(row) && row.some((cell) => String(cell === undefined || cell === null ? '' : cell).trim() !== ''))
    .map((row) => row.map((cell) => String(cell === undefined || cell === null ? '' : cell).trim()));
  if (!textRows.length) return null;

  let headerIndex = -1;
  const monthCols = {};
  let annualCol = -1;
  const limit = Math.min(textRows.length, 30);
  for (let ri = 0; ri < limit; ri += 1) {
    const candidate = textRows[ri];
    const months = {};
    let annual = -1;
    candidate.forEach((cell, ci) => {
      const month = parseMonth(cell);
      if (month && !Object.values(months).includes(month)) months[ci] = month;
      const n = normPhrase(cell);
      if (['tahunan', 'annual', 'yoy', 'y on y', 'tahun kalender', 'y to d'].includes(n)) annual = ci;
    });
    if (Object.keys(months).length >= 6) {
      headerIndex = ri;
      Object.keys(months).forEach((key) => { monthCols[key] = months[key]; });
      annualCol = annual;
      break;
    }
  }
  if (headerIndex < 0) return null;

  const contextText = textRows.slice(0, headerIndex + 1).map((row) => row.join(' ')).join(' ');
  const contextNorm = normPhrase(contextText + ' ' + filename + ' ' + sheetName);
  if (contextNorm.includes('indeks harga konsumen') || /\bihk\b/u.test(contextNorm)) return null;
  if (!contextNorm.includes('inflasi') && !contextNorm.includes('inflation')) return null;

  let year = null;
  for (let ri = 0; ri < headerIndex; ri += 1) {
    for (const cell of textRows[ri]) {
      const m = /^(20\d{2})$/.exec(cell.trim());
      if (m) {
        const v = Number(m[1]);
        if (v >= 2000 && v <= 2100) year = v;
      }
    }
  }
  if (year === null) {
    for (const source of [sheetName, filename]) {
      const m = /\b(20\d{2})\b/.exec(String(source || ''));
      if (m) {
        const v = Number(m[1]);
        if (v >= 2000 && v <= 2100) {
          year = v;
          break;
        }
      }
    }
  }
  if (year === null) return null;

  let provinceRow = null;
  let banggaiRow = null;
  for (let ri = headerIndex + 1; ri < textRows.length; ri += 1) {
    const row = textRows[ri];
    let label = '';
    for (const cell of row) {
      if (cell !== '') {
        label = cell;
        break;
      }
    }
    if (!label) continue;
    const n = normPhrase(label);
    if (!provinceRow && /^(?:provinsi|prov|sulawesi tengah)\b/u.test(n)) provinceRow = row;
    if (!banggaiRow && /^(?:luwuk|kota luwuk|luwuk banggai|kabupaten banggai|banggai)$/u.test(n)) banggaiRow = row;
    if (provinceRow && banggaiRow) break;
  }
  if (!provinceRow) return null;

  const topik = 'inflasi';
  const catatan = ('Impor otomatis ' + String(filename || '') + (sheetName ? ' / ' + sheetName : '')).slice(0, 240);
  const rows = [];
  let monthIndicator = 'Inflasi M-to-M';
  if (contextNorm.includes('y on y') || contextNorm.includes('yoy') || contextNorm.includes('year on year')) {
    monthIndicator = 'Inflasi Y-on-Y';
  } else if (contextNorm.includes('y to d') || contextNorm.includes('ytd') || contextNorm.includes('year to date') || contextNorm.includes('tahun kalender')) {
    monthIndicator = 'Inflasi Y-to-D';
  }
  Object.keys(monthCols).forEach((colKey) => {
    const ci = Number(colKey);
    const monthNum = monthCols[colKey];
    const prov = parseNum(provinceRow[ci]);
    if (prov === null) return;
    const bang = banggaiRow ? parseNum(banggaiRow[ci]) : null;
    rows.push({
      key: canonicalKey(topik, monthIndicator),
      topik,
      indikator: monthIndicator,
      tahun: year,
      bulan: monthNum,
      banggai: bang,
      sulawesi_tengah: prov,
      satuan: 'Persen',
      catatan
    });
  });
  if (annualCol >= 0) {
    const provAnnual = parseNum(provinceRow[annualCol]);
    if (provAnnual !== null) {
      const bangAnnual = banggaiRow ? parseNum(banggaiRow[annualCol]) : null;
      const annualIndicator = monthIndicator === 'Inflasi M-to-M' ? 'Inflasi Y-on-Y' : monthIndicator;
      rows.push({
        key: canonicalKey(topik, annualIndicator),
        topik,
        indikator: annualIndicator,
        tahun: year,
        bulan: null,
        banggai: bangAnnual,
        sulawesi_tengah: provAnnual,
        satuan: 'Persen',
        catatan
      });
    }
  }
  if (!rows.length) return null;
  return { rows, warnings: [], raw_rows: rows.length, skipped: 0 };
}

function bpsTextRows(table) {
  const input = Array.isArray(table) ? table : [];
  const rows = [];
  input.forEach((row) => {
    if (!Array.isArray(row)) return;
    const cells = row.map((cell) => String(cell === undefined || cell === null ? '' : cell).trim());
    if (cells.some((value) => value !== '')) rows.push(cells);
  });
  return rows;
}

function bpsCatatan(filename, sheetName) {
  let text = 'Impor otomatis ' + String(filename || '').split(/[\\/]/).pop();
  if (sheetName) text += ' / ' + sheetName;
  return text.replace(/\s+/g, ' ').slice(0, 240);
}

function bpsMakeRow(topik, indikator, tahun, bulan, banggai, sulteng, satuan, catatan) {
  return {
    key: canonicalKey(topik, indikator),
    topik,
    indikator,
    tahun,
    bulan,
    banggai,
    sulawesi_tengah: sulteng,
    satuan,
    catatan
  };
}

function bpsDetectYear(textRows, filename, sheetName, limit = 10) {
  let year = null;
  textRows.slice(0, Math.max(1, limit)).forEach((row) => {
    row.forEach((cell) => {
      const m = /^\s*(20\d{2})\s*$/.exec(String(cell));
      if (m) {
        const v = Number(m[1]);
        if (v >= 2000 && v <= 2100) year = v;
      }
    });
  });
  if (year !== null) return year;
  for (const source of [sheetName, filename]) {
    const m = /(?<!\d)(20\d{2})(?!\d)/.exec(String(source || ''));
    if (m) {
      const v = Number(m[1]);
      if (v >= 2000 && v <= 2100) return v;
    }
  }
  return null;
}

function bpsRowLabel(row) {
  for (let ci = 0; ci < row.length; ci += 1) {
    const text = String(row[ci] === undefined || row[ci] === null ? '' : row[ci]).trim();
    if (text !== '') return { label: text, col: ci };
  }
  return { label: '', col: -1 };
}

function bpsIsProvinceLabel(label) {
  const norm = normPhrase(label);
  if (!norm) return false;
  if (/^(?:provinsi|prov)\b/u.test(norm)) return true;
  return /^sulawesi tengah\b/u.test(norm);
}

function bpsIsBanggaiLabel(label) {
  const norm = normPhrase(label);
  return ['banggai', 'kabupaten banggai', 'luwuk', 'kota luwuk', 'luwuk banggai'].includes(norm);
}

function bpsFindRegionRows(textRows, start = 0) {
  let province = null;
  let banggai = null;
  for (let ri = Math.max(0, start); ri < textRows.length; ri += 1) {
    const info = bpsRowLabel(textRows[ri]);
    if (!info.label) continue;
    if (!province && bpsIsProvinceLabel(info.label)) {
      province = { index: ri, labelCol: info.col, row: textRows[ri] };
    }
    if (!banggai && bpsIsBanggaiLabel(info.label)) {
      banggai = { index: ri, labelCol: info.col, row: textRows[ri] };
    }
    if (province && banggai) break;
  }
  return { province, banggai };
}

function bpsSheetContext(textRows, filename, sheetName) {
  const parts = textRows.slice(0, 8).map((row) => row.join(' '));
  parts.push(String(filename || ''));
  parts.push(String(sheetName || ''));
  return normPhrase(parts.join(' '));
}

function normalizeBpsIhkTable(textRows, contextNorm, filename, sheetName) {
  if (!contextNorm.includes('indeks harga konsumen') && !/\bihk\b/u.test(contextNorm)) return null;
  let headerIndex = -1;
  let monthCols = {};
  let annualCol = -1;
  const limit = Math.min(textRows.length, 30);
  for (let ri = 0; ri < limit; ri += 1) {
    const months = {};
    let annual = -1;
    textRows[ri].forEach((cell, ci) => {
      const month = parseMonth(cell);
      if (month && !Object.values(months).includes(month)) months[ci] = month;
      const norm = normPhrase(cell);
      if (['tahunan', 'annual'].includes(norm)) annual = ci;
    });
    if (Object.keys(months).length >= 6) {
      headerIndex = ri;
      monthCols = months;
      annualCol = annual;
      break;
    }
  }
  if (headerIndex < 0) return null;
  const year = bpsDetectYear(textRows, filename, sheetName, headerIndex + 1);
  if (year === null) return null;
  const regions = bpsFindRegionRows(textRows, headerIndex + 1);
  if (!regions.province) return null;
  const provinceRow = regions.province.row;
  const banggaiRow = regions.banggai ? regions.banggai.row : null;
  const catatan = bpsCatatan(filename, sheetName);
  const indikator = 'Indeks Harga Konsumen';
  const rows = [];
  Object.keys(monthCols).forEach((key) => {
    const ci = Number(key);
    const prov = parseNum(provinceRow[ci]);
    if (prov === null) return;
    const bang = banggaiRow ? parseNum(banggaiRow[ci]) : null;
    rows.push(bpsMakeRow('inflasi', indikator, year, monthCols[key], bang, prov, 'Indeks', catatan));
  });
  if (annualCol >= 0) {
    const provAnnual = parseNum(provinceRow[annualCol]);
    if (provAnnual !== null) {
      const bangAnnual = banggaiRow ? parseNum(banggaiRow[annualCol]) : null;
      rows.push(bpsMakeRow('inflasi', indikator, year, null, bangAnnual, provAnnual, 'Indeks', catatan));
    }
  }
  return rows.length ? rows : null;
}

function normalizeBpsIpmTable(textRows, contextNorm, filename, sheetName) {
  if (!/indeks pembangunan manusia|\bipm\b|komponen ipm/u.test(contextNorm)) return null;
  if (contextNorm.includes('kependudukan') || contextNorm.includes('pdrb') || contextNorm.includes('produk domestik regional')) return null;
  let headerIndex = -1;
  let map = {};
  const limit = Math.min(textRows.length, 12);
  for (let ri = 0; ri < limit; ri += 1) {
    const rowMap = {};
    textRows[ri].forEach((cell, ci) => {
      const norm = normPhrase(cell);
      if (!norm) return;
      let key = null;
      let meta = null;
      if (norm.includes('umur harapan hidup') || /\buhh\b/u.test(norm)) {
        key = 'uhh'; meta = ['Umur Harapan Hidup', 'Tahun'];
      } else if (norm.includes('harapan lama sekolah') || /\bhls\b/u.test(norm)) {
        key = 'hls'; meta = ['Harapan Lama Sekolah', 'Tahun'];
      } else if (norm.includes('lama sekolah') || /\brls\b/u.test(norm)) {
        key = 'rls'; meta = ['Rata-rata Lama Sekolah', 'Tahun'];
      } else if (norm.includes('pengeluaran per kapita') || norm.includes('pengeluaran perkapita')) {
        key = 'pengeluaran'; meta = ['Pengeluaran per Kapita Disesuaikan', 'Ribu Rupiah'];
      } else if (norm.includes('indeks pembangunan manusia') || /\bipm\b/u.test(norm)) {
        key = 'ipm'; meta = ['Indeks Pembangunan Manusia', 'Indeks'];
      }
      if (key && !rowMap[key]) rowMap[key] = { col: ci, meta };
    });
    if (Object.keys(rowMap).length >= 2) {
      headerIndex = ri;
      map = rowMap;
      break;
    }
  }
  if (headerIndex < 0) return null;
  const year = bpsDetectYear(textRows, filename, sheetName, Math.min(textRows.length, headerIndex + 3));
  if (year === null) return null;
  const regions = bpsFindRegionRows(textRows, headerIndex + 1);
  if (!regions.province) return null;
  const provinceRow = regions.province.row;
  const banggaiRow = regions.banggai ? regions.banggai.row : null;
  const catatan = bpsCatatan(filename, sheetName);
  const rows = [];
  Object.keys(map).forEach((key) => {
    const item = map[key];
    const prov = parseNum(provinceRow[item.col]);
    if (prov === null) return;
    const bang = banggaiRow ? parseNum(banggaiRow[item.col]) : null;
    rows.push(bpsMakeRow('ipm', item.meta[0], year, null, bang, prov, item.meta[1], catatan));
  });
  return rows.length ? rows : null;
}

function normalizeBpsKependudukanTable(textRows, contextNorm, filename, sheetName) {
  const isKependudukan = contextNorm.includes('kependudukan')
    || (contextNorm.includes('laju pertumbuhan penduduk') && contextNorm.includes('kepadatan penduduk'));
  if (!isKependudukan) return null;
  if (contextNorm.includes('pdrb') || contextNorm.includes('produk domestik regional') || contextNorm.includes('indeks pembangunan manusia')) return null;
  let headerIndex = -1;
  let map = {};
  const limit = Math.min(textRows.length, 12);
  for (let ri = 0; ri < limit; ri += 1) {
    const rowMap = {};
    textRows[ri].forEach((cell, ci) => {
      const norm = normPhrase(cell);
      if (!norm) return;
      let key = null;
      let meta = null;
      if (norm.includes('laju pertumbuhan')) {
        key = 'laju'; meta = ['Laju Pertumbuhan Penduduk', 'Persen', 1];
      } else if (norm.includes('jumlah penduduk')) {
        key = 'jumlah';
        meta = ['Jumlah Penduduk', 'Jiwa', norm.includes('ribu') ? 1000 : 1];
      } else if (norm.includes('persentase penduduk') || norm.includes('distribusi persentase')) {
        key = 'porsi'; meta = ['Persentase Penduduk', 'Persen', 1];
      } else if (norm.includes('kepadatan')) {
        key = 'kepadatan'; meta = ['Kepadatan Penduduk', 'Jiwa/km2', 1];
      } else if (norm.includes('rasio jenis kelamin')) {
        key = 'rasio'; meta = ['Rasio Jenis Kelamin', 'Indeks', 1];
      }
      if (key && !rowMap[key]) rowMap[key] = { col: ci, meta };
    });
    if (Object.keys(rowMap).length >= 2) {
      headerIndex = ri;
      map = rowMap;
      break;
    }
  }
  if (headerIndex < 0) return null;
  const year = bpsDetectYear(textRows, filename, sheetName, headerIndex + 1);
  if (year === null) return null;
  const regions = bpsFindRegionRows(textRows, headerIndex + 1);
  if (!regions.province) return null;
  const provinceRow = regions.province.row;
  const banggaiRow = regions.banggai ? regions.banggai.row : null;
  const catatan = bpsCatatan(filename, sheetName);
  const rows = [];
  Object.keys(map).forEach((key) => {
    const item = map[key];
    const mult = Number(item.meta[2]);
    const prov = parseNum(provinceRow[item.col]);
    if (prov === null) return;
    const bang = banggaiRow ? parseNum(banggaiRow[item.col]) : null;
    rows.push(bpsMakeRow(
      'kependudukan', item.meta[0], year, null,
      bang === null ? null : bang * mult, prov * mult, item.meta[1], catatan
    ));
  });
  return rows.length ? rows : null;
}

function normalizeBpsPdrbTable(textRows, contextNorm, filename, sheetName) {
  if (!contextNorm.includes('pdrb') && !contextNorm.includes('produk domestik regional bruto')) return null;
  if (contextNorm.includes('kependudukan') || contextNorm.includes('indeks pembangunan manusia')) return null;
  const isBerlaku = contextNorm.includes('harga berlaku') || /\badhb\b/u.test(contextNorm);
  const isKonstan = contextNorm.includes('harga konstan') || /\badhk\b/u.test(contextNorm);
  if (isBerlaku === isKonstan) return null;
  const indikator = isBerlaku ? 'PDRB Atas Dasar Harga Berlaku' : 'PDRB Atas Dasar Harga Konstan';
  let headerIndex = -1;
  let colMap = {};
  const limit = Math.min(textRows.length, 12);
  for (let ri = 0; ri < limit; ri += 1) {
    const rowMap = {};
    textRows[ri].forEach((cell, ci) => {
      const norm = normPhrase(cell);
      if (!norm) return;
      const m = /^triwulan\s*(i{1,3}|iv|1|2|3|4)$/u.exec(norm);
      if (m) {
        const numMap = { i: 3, ii: 6, iii: 9, iv: 12, 1: 3, 2: 6, 3: 9, 4: 12 };
        const month = numMap[m[1]];
        if (month) rowMap[ci] = { month, label: 'Triwulan ' + m[1].toUpperCase() };
      } else if (['jumlah', 'total', 'setahun', 'tahunan', 'annual'].includes(norm)) {
        rowMap[ci] = { month: null, label: 'Jumlah' };
      }
    });
    if (Object.keys(rowMap).length >= 2) {
      headerIndex = ri;
      colMap = rowMap;
      break;
    }
  }
  if (headerIndex < 0) return null;
  const year = bpsDetectYear(textRows, filename, sheetName, headerIndex + 1);
  if (year === null) return null;
  let provinceRow = null;
  let banggaiRow = null;
  const municipalRows = [];
  for (let ri = headerIndex + 1; ri < textRows.length; ri += 1) {
    const row = textRows[ri];
    const info = bpsRowLabel(row);
    if (!info.label) continue;
    const normLabel = normPhrase(info.label);
    if (/^(?:keterangan|catatan|sumber|metadata|indikator|konsep|definisi|interpretasi)\b/u.test(normLabel)) continue;
    if (bpsIsProvinceLabel(info.label)) {
      if (!provinceRow) provinceRow = row;
      continue;
    }
    const hasNumber = Object.keys(colMap).some((ci) => parseNum(row[Number(ci)]) !== null);
    if (!hasNumber) continue;
    if (!banggaiRow && bpsIsBanggaiLabel(info.label)) banggaiRow = row;
    municipalRows.push(row);
  }
  if (!banggaiRow && !provinceRow) return null;
  let catatan = bpsCatatan(filename, sheetName);
  if (!provinceRow) catatan = (catatan + ' (Sulawesi Tengah = jumlah kabupaten/kota)').slice(0, 240);
  const rows = [];
  Object.keys(colMap).forEach((key) => {
    const ci = Number(key);
    const info = colMap[key];
    let prov = null;
    if (provinceRow) {
      prov = parseNum(provinceRow[ci]);
    } else {
      let sum = 0;
      let countNumber = 0;
      municipalRows.forEach((row) => {
        const value = parseNum(row[ci]);
        if (value !== null) {
          sum += value;
          countNumber += 1;
        }
      });
      if (countNumber > 0) prov = Math.round(sum * 100) / 100;
    }
    if (prov === null) return;
    const bang = banggaiRow ? parseNum(banggaiRow[ci]) : null;
    rows.push(bpsMakeRow('pdrb', indikator, year, info.month, bang, prov, 'Miliar Rupiah', catatan));
  });
  return rows.length ? rows : null;
}

function normalizeBpsSimpleTable(textRows, contextNorm, filename, sheetName) {
  const blocked = ['pdrb', 'produk domestik regional', 'kependudukan', 'indeks pembangunan manusia', 'komponen ipm', 'triwulan', 'laju pertumbuhan penduduk', 'kepadatan penduduk'];
  if (blocked.some((word) => contextNorm.includes(word))) return null;
  let meta = null;
  if (/persentase penduduk miskin|\bp0\b/u.test(contextNorm)) meta = ['kemiskinan', 'Persentase Penduduk Miskin', 'Persen'];
  else if (contextNorm.includes('jumlah penduduk miskin')) meta = ['kemiskinan', 'Jumlah Penduduk Miskin', 'Ribu Jiwa'];
  else if (contextNorm.includes('garis kemiskinan')) meta = ['kemiskinan', 'Garis Kemiskinan', 'Rp/kapita/bulan'];
  else if (/kedalaman kemiskinan|\bp1\b/u.test(contextNorm)) meta = ['kemiskinan', 'Indeks Kedalaman Kemiskinan', 'Indeks'];
  else if (/keparahan kemiskinan|\bp2\b/u.test(contextNorm)) meta = ['kemiskinan', 'Indeks Keparahan Kemiskinan', 'Indeks'];
  else if (/gini/u.test(contextNorm)) meta = ['kemiskinan', 'Gini Ratio', 'Indeks'];
  else if (/tingkat pengangguran terbuka|\btpt\b/u.test(contextNorm)) meta = ['tenaga_kerja', 'Tingkat Pengangguran Terbuka', 'Persen'];
  else if (/tingkat partisipasi angkatan kerja|\btpak\b/u.test(contextNorm)) meta = ['tenaga_kerja', 'Tingkat Partisipasi Angkatan Kerja', 'Persen'];
  if (!meta) return null;
  const regions = bpsFindRegionRows(textRows, 0);
  if (!regions.province) return null;
  const year = bpsDetectYear(textRows, filename, sheetName, regions.province.index + 1);
  if (year === null) return null;
  const provinceRow = regions.province.row;
  const valueCols = [];
  provinceRow.forEach((cell, ci) => {
    if (ci <= regions.province.labelCol) return;
    if (parseNum(cell) !== null) valueCols.push(ci);
  });
  if (valueCols.length !== 1) return null;
  const ci = valueCols[0];
  const prov = parseNum(provinceRow[ci]);
  if (prov === null) return null;
  const banggaiRow = regions.banggai ? regions.banggai.row : null;
  const bang = banggaiRow ? parseNum(banggaiRow[ci]) : null;
  const catatan = bpsCatatan(filename, sheetName);
  return [bpsMakeRow(meta[0], meta[1], year, null, bang, prov, meta[2], catatan)];
}

function normalizeBpsSheet(table, filename = '', sheetName = '') {
  const textRows = bpsTextRows(table);
  if (!textRows.length) return null;
  const inflasi = normalizeBpsInflationTable(textRows, filename, sheetName);
  if (inflasi) return inflasi;
  const contextNorm = bpsSheetContext(textRows, filename, sheetName);
  const parsers = [
    normalizeBpsIhkTable,
    normalizeBpsIpmTable,
    normalizeBpsKependudukanTable,
    normalizeBpsPdrbTable,
    normalizeBpsSimpleTable
  ];
  for (const parser of parsers) {
    const rows = parser(textRows, contextNorm, filename, sheetName);
    if (rows && rows.length) return { rows, warnings: [], raw_rows: rows.length, skipped: 0 };
  }
  return null;
}

function normalizeXlsxBuffer(buffer, filename = '') {
  const XLSX = require('xlsx');
  const workbook = XLSX.read(buffer, { type: 'buffer' });
  const rows = [];
  const warnings = [];
  let rawRows = 0;
  let skipped = 0;

  workbook.SheetNames.forEach((name) => {
    const sheet = workbook.Sheets[name];
    if (!sheet) return;
    const table = XLSX.utils.sheet_to_json(sheet, {
      header: 1,
      raw: true,
      defval: '',
      blankrows: false
    });
    if (!Array.isArray(table) || table.length === 0) return;
    try {
      const bps = normalizeBpsSheet(table, filename, String(name || ''));
      if (bps) {
        bps.rows.forEach((row) => rows.push(row));
        bps.warnings.forEach((warning) => warnings.push('Sheet ' + name + ': ' + warning));
        rawRows += bps.raw_rows;
        skipped += bps.skipped;
        return;
      }
      const parsed = normalizeTable(table);
      if (parsed.rows.length === 0 && parsed.raw_rows === 0) return;
      parsed.rows.forEach((row) => rows.push(row));
      parsed.warnings.forEach((warning) => warnings.push('Sheet ' + name + ': ' + warning));
      rawRows += parsed.raw_rows;
      skipped += parsed.skipped;
    } catch (error) {
      warnings.push('Sheet ' + name + ': ' + (error && error.message ? error.message : 'tidak terbaca'));
    }
  });

  if (rows.length === 0) {
    const detail = warnings.length ? ' ' + warnings.slice(0, 2).join(' ') : '';
    throw new Error('Tidak ada baris valid di file XLSX. Gunakan file BPS (Inflasi, IHK, IPM, Kemiskinan, Kependudukan, PDRB, TPT) atau format tabel dengan kolom indikator, tahun, dan sulawesi_tengah.' + detail);
  }
  return { rows, warnings, raw_rows: rawRows, skipped };
}

function rowIdentity(row) {
  return String(row.key || '') + '|' + Number(row.tahun || 0) + '|' + (parseMonth(row.bulan) || 0);
}

function mergeRows(existing, incoming, replace) {
  const merged = {};
  if (!replace) {
    (Array.isArray(existing) ? existing : []).forEach((row) => {
      if (!row || typeof row !== 'object') return;
      if (!row.key || row.tahun === undefined) return;
      const item = {
        key: String(row.key),
        topik: String(row.topik || ''),
        indikator: String(row.indikator || ''),
        tahun: Number(row.tahun),
        bulan: parseMonth(row.bulan),
        banggai: numOrNull(row.banggai),
        sulawesi_tengah: numOrNull(row.sulawesi_tengah),
        satuan: String(row.satuan || ''),
        catatan: String(row.catatan || '')
      };
      merged[rowIdentity(item)] = item;
    });
  }
  (Array.isArray(incoming) ? incoming : []).forEach((raw) => {
    if (!raw || typeof raw !== 'object' || raw.tahun === undefined) return;
    const indikator = String(raw.indikator || '').trim();
    if (indikator === '') return;
    const topik = String(raw.topik || '').trim();
    const key = raw.key ? String(raw.key) : canonicalKey(topik, indikator);
    const item = {
      key,
      topik,
      indikator,
      tahun: Number(raw.tahun),
      bulan: parseMonth(raw.bulan),
      banggai: numOrNull(raw.banggai),
      sulawesi_tengah: numOrNull(raw.sulawesi_tengah),
      satuan: String(raw.satuan || ''),
      catatan: String(raw.catatan || '')
    };
    if (!Number.isFinite(item.tahun)) return;
    const mapKey = rowIdentity(item);
    if (!replace && merged[mapKey]) {
      const previous = merged[mapKey];
      if (item.banggai === null && previous.banggai !== null && previous.banggai !== undefined) {
        item.banggai = Number(previous.banggai);
      }
      ['topik', 'satuan', 'catatan'].forEach((field) => {
        if (item[field] === '' && previous[field]) item[field] = previous[field];
      });
    }
    merged[mapKey] = item;
  });
  return Object.keys(merged).map((key) => merged[key]).sort((a, b) => (
    String(a.topik || '').localeCompare(String(b.topik || ''))
    || String(a.key || '').localeCompare(String(b.key || ''))
    || Number(a.tahun) - Number(b.tahun)
    || Number(a.bulan || 0) - Number(b.bulan || 0)
  ));
}

function buildGroupsFromRows(rows) {
  const groups = {};
  (Array.isArray(rows) ? rows : []).forEach((row) => {
    if (!row || typeof row !== 'object') return;
    const indikator = String(row.indikator || '').trim();
    if (indikator === '') return;
    const topik = normPhrase(row.topik || '');
    const key = String(row.key || canonicalKey(topik, indikator));
    const year = Number(row.tahun !== undefined ? row.tahun : row.year);
    if (!Number.isFinite(year)) return;
    const sulteng = numOrNull(row.sulawesi_tengah);
    const banggai = numOrNull(row.banggai);
    if (sulteng === null && banggai === null) return;
    if (!groups[key]) {
      groups[key] = {
        key,
        topik,
        indikator,
        satuan: String(row.satuan || ''),
        rows: {},
        months: {}
      };
    } else if (!groups[key].satuan && row.satuan) {
      groups[key].satuan = String(row.satuan);
    }
    const month = parseMonth(row.bulan);
    const yearInt = Math.trunc(year);
    if (month) {
      if (!groups[key].months[yearInt]) groups[key].months[yearInt] = {};
      groups[key].months[yearInt][month] = {
        tahun: yearInt,
        bulan: month,
        sulawesi_tengah: sulteng,
        banggai
      };
    } else {
      groups[key].rows[yearInt] = {
        tahun: yearInt,
        sulawesi_tengah: sulteng,
        banggai
      };
    }
  });
  return groups;
}

function loadJsonSnapshotRows() {
  try {
    const payload = require('../data/perbandingan_sulteng.json');
    const list = Array.isArray(payload) ? payload : (payload && Array.isArray(payload.rows) ? payload.rows : []);
    if (!list.length) return [];
    return mergeRows([], list, true);
  } catch (error) {
    return [];
  }
}

function loadFileRows() {
  let raw = '';
  try {
    raw = fs.readFileSync(path.join(__dirname, '..', 'data', 'perbandingan_sulteng.csv'), 'utf8');
  } catch (error) {
    raw = '';
  }
  if (String(raw).trim()) {
    try {
      const parsed = normalizeCsvText(raw);
      return parsed.rows;
    } catch (error) {
      // lanjut ke snapshot JSON
    }
  }
  return loadJsonSnapshotRows();
}

function load() {
  if (cached !== null) return cached;
  cached = buildGroupsFromRows(loadFileRows());
  return cached;
}

function monthIndexMap(labels) {
  const map = {};
  labels.forEach((label, idx) => {
    const num = parseMonth(label);
    if (num) map[idx] = num;
  });
  return map;
}

function extractYears(text) {
  const years = new Set();
  const re = /\b(20\d{2})\b/g;
  let match;
  while ((match = re.exec(String(text || ''))) !== null) {
    years.add(Number(match[1]));
  }
  return Array.from(years).sort((a, b) => a - b);
}

function attachChart(chart, rows) {
  const groups = Array.isArray(rows) ? buildGroupsFromRows(rows) : load();
  if (!groups || !Object.keys(groups).length) return chart;
  const labels = Array.isArray(chart.labels) ? chart.labels : [];
  const axisMonth = chart.axis === 'month';
  const numericIdx = {};
  let monthIdx = {};
  if (axisMonth) {
    monthIdx = monthIndexMap(labels);
    if (!Object.keys(monthIdx).length) return chart;
  } else {
    labels.forEach((label, idx) => {
      const m = /^(20\d{2})$/.exec(String(label).trim());
      if (m) numericIdx[idx] = Number(m[1]);
    });
    if (!Object.keys(numericIdx).length) return chart;
  }
  const months = monthNames();
  const series = Array.isArray(chart.series) ? chart.series : [];
  const keys = Array.isArray(chart.indicator_keys) ? chart.indicator_keys : [];
  const newSeries = [];
  const comparisons = [];
  let any = false;
  series.forEach((item, index) => {
    if (!item || typeof item !== 'object') return;
    const baseValues = Array.isArray(item.values) ? item.values : [];
    const baseName = String(item.name || '').trim();
    const chartKey = String(keys[index] || '');
    const canonical = keyFromChartKey(chartKey);
    const group = canonical && groups[canonical] ? groups[canonical] : null;
    if (!group) {
      newSeries.push(item);
      return;
    }

    if (axisMonth) {
      let year = null;
      const nameMatch = /^(20\d{2})$/.exec(baseName);
      if (nameMatch) year = Number(nameMatch[1]);
      if (year === null) {
        const titleYears = extractYears(String(chart.title || '') + ' ' + String(chart.highlightLabel || ''));
        if (titleYears.length) year = titleYears[titleYears.length - 1];
      }
      let monthRows = year !== null && group.months && group.months[year] ? group.months[year] : {};
      if (!Object.keys(monthRows).length && year !== null && group.rows && group.rows[year]
        && group.rows[year].sulawesi_tengah !== null && group.rows[year].sulawesi_tengah !== undefined) {
        monthRows = {
          12: {
            tahun: year,
            bulan: 12,
            sulawesi_tengah: group.rows[year].sulawesi_tengah,
            banggai: group.rows[year].banggai === undefined ? null : group.rows[year].banggai,
            annual: true
          }
        };
      }
      if (!Object.keys(monthRows).length) {
        newSeries.push(item);
        return;
      }
      const provValues = new Array(labels.length).fill(null);
      const filledBase = baseValues.slice();
      const rowsOut = [];
      let hasProv = false;
      let baseUpdated = false;
      Object.keys(monthIdx).forEach((idxKey) => {
        const idx = Number(idxKey);
        const monthNum = monthIdx[idxKey];
        const monthData = monthRows[monthNum];
        if (!monthData) return;
        const sulteng = monthData.sulawesi_tengah;
        if (sulteng === null || sulteng === undefined) return;
        hasProv = true;
        provValues[idx] = Number(sulteng);
        let banggai = baseValues[idx] !== null && baseValues[idx] !== undefined && Number.isFinite(Number(baseValues[idx]))
          ? Number(baseValues[idx]) : null;
        const csvBanggai = monthData.banggai !== null && monthData.banggai !== undefined ? Number(monthData.banggai) : null;
        if (banggai === null && csvBanggai !== null) {
          banggai = csvBanggai;
          filledBase[idx] = csvBanggai;
          baseUpdated = true;
        }
        const monthLabel = months[monthNum] || String(labels[idx] || '');
        const row = {
          year,
          bulan: monthNum,
          month: monthNum,
          period: monthData.annual ? ('Tahunan ' + year) : (monthLabel + ' ' + year),
          banggai,
          sulawesi_tengah: Number(sulteng),
          difference: banggai !== null ? banggai - Number(sulteng) : null,
          share_percent: null
        };
        if (banggai !== null && Number(sulteng) !== 0 && isAdditive(canonical)) {
          row.share_percent = (banggai / Number(sulteng)) * 100;
        }
        rowsOut.push(row);
      });
      if (!hasProv) {
        newSeries.push(item);
        return;
      }
      any = true;
      const newItem = Object.assign({}, item, { name: baseName ? baseName + ' (Banggai)' : 'Kabupaten Banggai' });
      if (baseUpdated) newItem.values = filledBase;
      newSeries.push(newItem);
      newSeries.push({
        name: baseName ? baseName + ' (Sulawesi Tengah)' : 'Sulawesi Tengah',
        values: provValues
      });
      comparisons.push({
        key: canonical,
        indicator: baseName || group.indikator || '',
        unit: String(chart.unit || ''),
        region: 'Sulawesi Tengah',
        additive: isAdditive(canonical),
        monthly: true,
        rows: rowsOut
      });
      return;
    }

    const provValues = new Array(labels.length).fill(null);
    const rowsOut = [];
    let hasProv = false;
    Object.keys(numericIdx).forEach((idxKey) => {
      const idx = Number(idxKey);
      const year = numericIdx[idx];
      const rowData = group.rows[year];
      const sulteng = rowData ? rowData.sulawesi_tengah : null;
      if (sulteng === null || sulteng === undefined) return;
      hasProv = true;
      provValues[idx] = sulteng;
      let banggai = Number.isFinite(Number(baseValues[idx])) && baseValues[idx] !== null && baseValues[idx] !== undefined
        ? Number(baseValues[idx]) : null;
      if (banggai === null && rowData && rowData.banggai !== null && rowData.banggai !== undefined) {
        banggai = Number(rowData.banggai);
      }
      const row = {
        year,
        banggai,
        sulawesi_tengah: sulteng,
        difference: banggai !== null ? banggai - sulteng : null,
        share_percent: null
      };
      if (banggai !== null && sulteng !== 0 && isAdditive(canonical)) {
        row.share_percent = (banggai / sulteng) * 100;
      }
      rowsOut.push(row);
    });
    if (!hasProv) {
      newSeries.push(item);
      return;
    }
    any = true;
    newSeries.push(Object.assign({}, item, { name: baseName ? baseName + ' (Banggai)' : 'Kabupaten Banggai' }));
    newSeries.push({
      name: baseName ? baseName + ' (Sulawesi Tengah)' : 'Sulawesi Tengah',
      values: provValues
    });
    comparisons.push({
      key: canonical,
      indicator: baseName || group.indikator || '',
      unit: String(chart.unit || ''),
      region: 'Sulawesi Tengah',
      additive: isAdditive(canonical),
      rows: rowsOut
    });
  });
  if (!any) return chart;
  chart.series = newSeries;
  chart.comparison = comparisons;
  return chart;
}

function formatNumber(value, decimals = 2) {
  if (value === null || value === undefined || !Number.isFinite(Number(value))) return '-';
  const n = Number(value);
  const opts = Math.abs(n - Math.round(n)) < 1e-9 && Math.abs(n) >= 100
    ? { minimumFractionDigits: 0, maximumFractionDigits: 0 }
    : { minimumFractionDigits: 0, maximumFractionDigits: decimals };
  try {
    return n.toLocaleString('id-ID', opts);
  } catch (error) {
    return String(n);
  }
}

function detectQueryMonth(normalizedQuery) {
  const q = ' ' + normPhrase(normalizedQuery) + ' ';
  const aliases = {
    1: ['januari', 'jan'], 2: ['februari', 'feb'], 3: ['maret', 'mar'],
    4: ['april', 'apr'], 5: ['mei'], 6: ['juni', 'jun'],
    7: ['juli', 'jul'], 8: ['agustus', 'agu', 'agt'], 9: ['september', 'sep'],
    10: ['oktober', 'okt'], 11: ['november', 'nov'], 12: ['desember', 'des']
  };
  for (const month of Object.keys(aliases)) {
    for (const name of aliases[month]) {
      if (q.includes(' ' + name + ' ')) return Number(month);
    }
  }
  return null;
}

function buildContext(normalizedQuery, queryTopics = [], queryYears = [], rows = null) {
  const groups = Array.isArray(rows) ? buildGroupsFromRows(rows) : load();
  const keys = Object.keys(groups);
  if (!keys.length) return '';
  const q = ' ' + normPhrase(normalizedQuery) + ' ';
  const selected = {};
  const map = aliasMap();
  keys.forEach((key) => {
    const group = groups[key];
    let aliases = map[key] || [];
    if (!aliases.length) aliases = [normPhrase(group.indikator)];
    if (aliases.some((alias) => {
      const n = normPhrase(alias);
      return n && q.includes(' ' + n + ' ');
    })) {
      selected[key] = true;
    }
  });
  if (!Object.keys(selected).length) {
    const defaults = {
      kependudukan: ['jumlah_penduduk', 'laju_pertumbuhan_penduduk', 'rasio_jenis_kelamin', 'persentase_penduduk', 'kepadatan_penduduk', 'penduduk_laki_laki', 'penduduk_perempuan'],
      kemiskinan: ['kemiskinan_pct', 'jumlah_miskin', 'garis_kemiskinan', 'p1', 'p2'],
      ipm: ['ipm'],
      pengangguran: ['tpt', 'tpak'],
      pdrb: ['pdrb_berlaku_total', 'pdrb_konstan_total', 'pdrb_perkapita', 'pertumbuhan_ekonomi'],
      inflasi: ['inflasi_yoy', 'inflasi_mtm', 'inflasi_ytd']
    };
    queryTopics.forEach((topic) => {
      (defaults[topic] || []).forEach((key) => { if (groups[key]) selected[key] = true; });
    });
  }
  const selectedKeys = Object.keys(selected);
  if (!selectedKeys.length) return '';
  const lines = [];
  const months = monthNames();
  const askedMonth = detectQueryMonth(normalizedQuery);
  let count = 0;
  for (const key of selectedKeys) {
    const group = groups[key];
    const annualRows = group.rows || {};
    const availableYears = Object.keys(annualRows).map(Number).sort((a, b) => a - b);
    if (availableYears.length) {
      let years = availableYears;
      if (queryYears.length) {
        const wanted = queryYears.map(Number).filter((y) => annualRows[y]);
        years = wanted.length ? wanted : [availableYears[availableYears.length - 1]];
      } else {
        years = [availableYears[availableYears.length - 1]];
      }
      for (const year of years) {
        const row = annualRows[year];
        if (!row) continue;
        const parts = ['Sulawesi Tengah ' + formatNumber(row.sulawesi_tengah) + (group.satuan ? ' ' + group.satuan : '')];
        if (row.banggai !== null && row.banggai !== undefined) {
          parts.push('Kabupaten Banggai ' + formatNumber(row.banggai));
          if (isAdditive(key) && row.sulawesi_tengah) {
            parts.push('kontribusi Banggai terhadap provinsi ' + formatNumber((row.banggai / row.sulawesi_tengah) * 100) + '%');
          }
        }
        lines.push('- ' + group.indikator + ' tahun ' + year + ': ' + parts.join('; '));
        count += 1;
        if (count >= 40) break;
      }
      if (count >= 40) break;
    }

    const monthlyYears = Object.keys(group.months || {}).map(Number).sort((a, b) => a - b);
    if (monthlyYears.length) {
      let years = [];
      if (queryYears.length) {
        years = queryYears.map(Number).filter((y) => group.months[y]);
      }
      if (!years.length) years = [monthlyYears[monthlyYears.length - 1]];
      years.sort((a, b) => a - b);
      for (const year of years) {
        const monthRows = group.months[year] || {};
        let monthNums = Object.keys(monthRows).map(Number).sort((a, b) => a - b);
        if (askedMonth && monthRows[askedMonth]) monthNums = [askedMonth];
        const monthParts = [];
        monthNums.forEach((monthNum) => {
          const monthRow = monthRows[monthNum];
          if (!monthRow || monthRow.sulawesi_tengah === null || monthRow.sulawesi_tengah === undefined) return;
          let piece = (months[monthNum] || String(monthNum)) + ' ' + formatNumber(monthRow.sulawesi_tengah);
          if (monthRow.banggai !== null && monthRow.banggai !== undefined) {
            piece += ' (Banggai ' + formatNumber(monthRow.banggai) + ')';
          }
          monthParts.push(piece);
        });
        if (monthParts.length) {
          const unit = group.satuan ? ' ' + group.satuan : '';
          lines.push('- ' + group.indikator + ' tahun ' + year + ' (bulanan, Sulawesi Tengah' + unit + '): ' + monthParts.join('; '));
          count += 1;
          if (count >= 40) break;
        }
      }
      if (count >= 40) break;
    }
  }
  if (!lines.length) return '';
  return 'DATA PEMBANDING SULAWESI TENGAH (gunakan untuk membandingkan dengan Kabupaten Banggai; kontribusi hanya untuk indikator yang dapat dijumlahkan seperti jumlah penduduk, jumlah penduduk miskin, dan PDRB):\n' + lines.join('\n');
}

module.exports = {
  load,
  loadFileRows,
  attachChart,
  buildContext,
  formatNumber,
  normalizeCsvText,
  normalizeXlsxBuffer,
  normalizeTable,
  mergeRows,
  buildGroupsFromRows,
  canonicalKey,
  parseNum
};
