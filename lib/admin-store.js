'use strict';

const { getSql } = require('./db');
const { HttpError } = require('./http');
const {
  asString,
  parseList,
  toBool,
  toIntOrNull,
  uniqueId,
  slug,
  yearList,
  monthList,
  replyVariants
} = require('./ids');
const { normalizeText, hashText, detectMeta } = require('./dataset');

const TOPICS = ['inflasi', 'ipm', 'kemiskinan', 'pengangguran', 'kependudukan', 'pdrb'];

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

function normalizeTopics(value) {
  const raw = Array.isArray(value)
    ? value
    : (typeof value === 'string' ? value.split(/[,;]+/) : []);
  const out = [];
  for (const item of raw) {
    const topic = asString(item, 40);
    if (TOPICS.includes(topic) && !out.includes(topic)) {
      out.push(topic);
    }
  }
  return out;
}

function mapGlosarium(row) {
  return {
    id: row.id,
    istilah: row.istilah,
    alias: toArray(row.alias),
    kata_kunci: toArray(row.kata_kunci),
    definisi: row.definisi || '',
    sumber: row.sumber || '',
    status: row.status || 'draft'
  };
}

function mapTemplate(row) {
  return {
    id: row.id,
    aktif: row.aktif !== false,
    blok_jika_data: row.blok_jika_data === true,
    frasa: toArray(row.frasa),
    balasan: toArray(row.balasan),
    maks_kata: row.maks_kata === null || row.maks_kata === undefined ? null : Number(row.maks_kata),
    regex_kata_pertama: row.regex_kata_pertama || '',
    status: row.status || 'draft'
  };
}

function mapStatistik(row) {
  const topics = normalizeTopics(row.topik);
  return {
    id: row.id,
    title: row.title,
    topik: topics.join(','),
    topik_list: topics,
    file: row.file || '',
    sheet: row.sheet || '',
    years: toArray(row.years),
    primary_years: toArray(row.primary_years),
    months: toArray(row.months),
    text: row.text || '',
    status: row.status || 'draft',
    created_at: row.created_at,
    updated_at: row.updated_at
  };
}

/* ---------- Glosarium ---------- */

async function listGlosarium() {
  const sql = getSql();
  const rows = await sql`SELECT id, istilah, alias, kata_kunci, definisi, sumber, status FROM glosarium ORDER BY updated_at ASC`;
  return rows.map(mapGlosarium);
}

async function saveGlosarium(item) {
  const source = item && typeof item === 'object' ? item : {};
  const istilah = asString(source.istilah, 160);
  const definisi = asString(source.definisi, 5000);
  const sumber = asString(source.sumber, 300);
  let status = asString(source.status, 20);
  if (status !== 'approved' && status !== 'draft') {
    status = 'draft';
  }
  if (istilah === '') {
    throw new HttpError(422, 'Istilah wajib diisi.');
  }
  if (status === 'approved' && definisi === '') {
    throw new HttpError(422, 'Definisi wajib diisi untuk status approved.');
  }

  const alias = parseList(source.alias, 120);
  const kataKunci = parseList(source.kata_kunci, 200);
  const id = asString(source.id, 120);
  const sql = getSql();

  if (id !== '') {
    const found = await sql`SELECT 1 FROM glosarium WHERE id = ${id}`;
    if (found.length) {
      await sql`UPDATE glosarium
        SET istilah = ${istilah},
            alias = ${JSON.stringify(alias)}::jsonb,
            kata_kunci = ${JSON.stringify(kataKunci)}::jsonb,
            definisi = ${definisi},
            sumber = ${sumber},
            status = ${status},
            updated_at = now()
        WHERE id = ${id}`;
      return id;
    }
  }

  const savedId = await uniqueId(istilah, async (candidate) => {
    const rows = await sql`SELECT 1 FROM glosarium WHERE id = ${candidate}`;
    return rows.length > 0;
  });

  await sql`INSERT INTO glosarium (id, istilah, alias, kata_kunci, definisi, sumber, status)
    VALUES (${savedId}, ${istilah}, ${JSON.stringify(alias)}::jsonb, ${JSON.stringify(kataKunci)}::jsonb, ${definisi}, ${sumber}, ${status})`;
  return savedId;
}

async function deleteGlosarium(id) {
  const sql = getSql();
  const rows = await sql`DELETE FROM glosarium WHERE id = ${id} RETURNING id`;
  if (!rows.length) {
    throw new HttpError(404, 'Istilah tidak ditemukan.');
  }
}

async function setGlosariumStatus(id, status) {
  const sql = getSql();
  const rows = await sql`SELECT id, definisi FROM glosarium WHERE id = ${id}`;
  if (!rows.length) {
    throw new HttpError(404, 'Istilah tidak ditemukan.');
  }
  if (status === 'approved' && asString(rows[0].definisi, 5000) === '') {
    throw new HttpError(422, 'Definisi masih kosong. Isi definisi sebelum approve.');
  }
  await sql`UPDATE glosarium SET status = ${status}, updated_at = now() WHERE id = ${id}`;
}

/* ---------- Template ---------- */

async function listTemplates() {
  const sql = getSql();
  const rows = await sql`SELECT id, aktif, blok_jika_data, frasa, balasan, maks_kata, regex_kata_pertama, status FROM templates ORDER BY updated_at ASC`;
  return rows.map(mapTemplate);
}

async function getTemplateConfig() {
  const sql = getSql();
  const rows = await sql`SELECT daftar_kata_data FROM template_config WHERE id = 1`;
  if (!rows.length) {
    return [];
  }
  return toArray(rows[0].daftar_kata_data);
}

async function saveTemplate(item) {
  const source = item && typeof item === 'object' ? item : {};
  const id = asString(source.id, 120);
  const balasan = replyVariants(source.balasan, 20);
  let status = asString(source.status, 20);
  if (status !== 'approved' && status !== 'draft') {
    status = 'draft';
  }
  const frasa = parseList(source.frasa, 160);
  const regex = asString(source.regex_kata_pertama, 400);
  const maks = toIntOrNull(source.maks_kata);
  const blok = toBool(source.blok_jika_data);
  const aktif = Object.prototype.hasOwnProperty.call(source, 'aktif') ? toBool(source.aktif) : true;

  if (frasa.length === 0 && regex === '') {
    throw new HttpError(422, 'Isi minimal satu frasa atau regex kata pertama.');
  }
  if (status === 'approved' && balasan.length < 4) {
    throw new HttpError(422, 'Minimal 4 variasi balasan untuk status approved.');
  }

  const baseId = frasa[0] || regex || 'template';
  const sql = getSql();

  if (id !== '') {
    const found = await sql`SELECT 1 FROM templates WHERE id = ${id}`;
    if (found.length) {
      await sql`UPDATE templates
        SET aktif = ${aktif},
            blok_jika_data = ${blok},
            frasa = ${JSON.stringify(frasa)}::jsonb,
            balasan = ${JSON.stringify(balasan)}::jsonb,
            maks_kata = ${maks},
            regex_kata_pertama = ${regex === '' ? null : regex},
            status = ${status},
            updated_at = now()
        WHERE id = ${id}`;
      return id;
    }
  }

  const savedId = await uniqueId(baseId, async (candidate) => {
    const rows = await sql`SELECT 1 FROM templates WHERE id = ${candidate}`;
    return rows.length > 0;
  });

  await sql`INSERT INTO templates (id, aktif, blok_jika_data, frasa, balasan, maks_kata, regex_kata_pertama, status)
    VALUES (${savedId}, ${aktif}, ${blok}, ${JSON.stringify(frasa)}::jsonb, ${JSON.stringify(balasan)}::jsonb, ${maks}, ${regex === '' ? null : regex}, ${status})`;
  return savedId;
}

async function deleteTemplate(id) {
  const sql = getSql();
  const rows = await sql`DELETE FROM templates WHERE id = ${id} RETURNING id`;
  if (!rows.length) {
    throw new HttpError(404, 'Template tidak ditemukan.');
  }
}

async function setTemplateStatus(id, status) {
  const sql = getSql();
  const rows = await sql`SELECT id, balasan FROM templates WHERE id = ${id}`;
  if (!rows.length) {
    throw new HttpError(404, 'Template tidak ditemukan.');
  }
  if (status === 'approved' && replyVariants(rows[0].balasan, 20).length < 4) {
    throw new HttpError(422, 'Minimal 4 variasi balasan untuk status approved.');
  }
  await sql`UPDATE templates SET status = ${status}, updated_at = now() WHERE id = ${id}`;
}

/* ---------- Statistik manual ---------- */

async function listStatistik() {
  const sql = getSql();
  const rows = await sql`SELECT id, title, topik, file, sheet, years, primary_years, months, text, status, created_at, updated_at
    FROM statistik_manual ORDER BY updated_at ASC`;
  return rows.map(mapStatistik);
}

async function saveStatistik(item) {
  const source = item && typeof item === 'object' ? item : {};
  const id = asString(source.id, 160);
  const title = asString(source.title, 300);
  const text = asString(source.text, 50000);
  const file = asString(source.file, 400);
  const sheet = asString(source.sheet, 120);
  let status = asString(source.status, 20);
  if (status !== 'approved' && status !== 'draft') {
    status = 'draft';
  }

  if (title === '') {
    throw new HttpError(422, 'Judul wajib diisi.');
  }
  if (text === '') {
    throw new HttpError(422, 'Teks dokumen wajib diisi.');
  }

  const detected = detectMeta([title, file, sheet].filter(Boolean).join(' '), text);
  let topics = normalizeTopics(source.topik);
  if (topics.length === 0 && TOPICS.includes(detected.topik)) {
    topics = [detected.topik];
  }
  if (topics.length === 0) {
    throw new HttpError(422, 'Topik tidak valid.');
  }
  const topik = topics.join(',');

  let years = yearList(source.years);
  let primary = yearList(source.primary_years);
  let months = monthList(source.months);
  if (years.length === 0) {
    years = detected.years;
  }
  if (primary.length === 0) {
    primary = detected.primary_years.length ? detected.primary_years : years;
  }
  if (months.length === 0) {
    months = detected.months;
  }
  if (years.length === 0 && primary.length) {
    years = primary;
  }
  if (primary.length === 0 && years.length) {
    primary = years;
  }

  const sql = getSql();

  if (id !== '') {
    const found = await sql`SELECT 1 FROM statistik_manual WHERE id = ${id}`;
    if (found.length) {
      await sql`UPDATE statistik_manual
        SET title = ${title},
            topik = ${topik},
            file = ${file},
            sheet = ${sheet},
            years = ${JSON.stringify(years)}::jsonb,
            primary_years = ${JSON.stringify(primary)}::jsonb,
            months = ${JSON.stringify(months)}::jsonb,
            text = ${text},
            status = ${status},
            hash = NULL,
            updated_at = now()
        WHERE id = ${id}`;
      return id;
    }
  }

  const savedId = await uniqueId(title, async (candidate) => {
    const rows = await sql`SELECT 1 FROM statistik_manual WHERE id = ${candidate}`;
    return rows.length > 0;
  });

  await sql`INSERT INTO statistik_manual (id, title, topik, file, sheet, years, primary_years, months, text, status, origin)
    VALUES (${savedId}, ${title}, ${topik}, ${file}, ${sheet}, ${JSON.stringify(years)}::jsonb, ${JSON.stringify(primary)}::jsonb, ${JSON.stringify(months)}::jsonb, ${text}, ${status}, 'panel')`;
  return savedId;
}

async function deleteStatistik(id) {
  const sql = getSql();
  const rows = await sql`DELETE FROM statistik_manual WHERE id = ${id} RETURNING id`;
  if (!rows.length) {
    throw new HttpError(404, 'Dokumen tidak ditemukan.');
  }
}

async function setStatistikStatus(id, status) {
  const sql = getSql();
  const rows = await sql`SELECT id, text FROM statistik_manual WHERE id = ${id}`;
  if (!rows.length) {
    throw new HttpError(404, 'Dokumen tidak ditemukan.');
  }
  if (status === 'approved' && asString(rows[0].text, 50000) === '') {
    throw new HttpError(422, 'Isi teks dokumen masih kosong. Isi sebelum approve.');
  }
  await sql`UPDATE statistik_manual SET status = ${status}, updated_at = now() WHERE id = ${id}`;
}

async function importStatistik(entries) {
  const sql = getSql();
  const summary = { saved: 0, skipped: 0, ids: [], duplicates: [] };
  const existingRows = await sql`SELECT id, hash, text FROM statistik_manual`;
  const existingIds = new Set(existingRows.map((row) => String(row.id)));
  const hashes = new Set(existingRows.map((row) => (
    typeof row.hash === 'string' && row.hash.length === 64 ? row.hash : hashText(row.text || '')
  )));

  for (const entry of entries) {
    if (!entry || typeof entry !== 'object') {
      continue;
    }
    const text = normalizeText(entry.text);
    if (text === '') {
      continue;
    }
    const hash = hashText(text);
    if (hashes.has(hash)) {
      summary.skipped += 1;
      summary.duplicates.push(String(entry.title || ''));
      continue;
    }

    const title = asString(entry.title, 300) || 'Dataset';
    const detected = detectMeta([title, entry.file, entry.sheet].filter(Boolean).join(' '), text);
    let topics = normalizeTopics(entry.topik);
    if (topics.length === 0 && TOPICS.includes(detected.topik)) {
      topics = [detected.topik];
    }
    if (topics.length === 0) {
      throw new HttpError(422, 'Topik tidak valid.');
    }
    const topik = topics.join(',');
    const status = entry.status === 'approved' ? 'approved' : 'draft';
    let years = yearList(entry.years);
    let primary = yearList(entry.primary_years);
    let months = monthList(entry.months);
    if (years.length === 0) {
      years = detected.years;
    }
    if (primary.length === 0) {
      primary = detected.primary_years.length ? detected.primary_years : years;
    }
    if (months.length === 0) {
      months = detected.months;
    }
    if (years.length === 0 && primary.length) {
      years = primary;
    }
    if (primary.length === 0 && years.length) {
      primary = years;
    }

    const base = slug(title) || 'dataset';
    let id = base;
    let counter = 2;
    while (existingIds.has(id)) {
      id = base + '-' + counter;
      counter += 1;
    }
    existingIds.add(id);

    await sql`INSERT INTO statistik_manual (id, title, topik, file, sheet, years, primary_years, months, text, status, hash, origin)
      VALUES (${id}, ${title}, ${topik}, ${asString(entry.file, 400)}, ${asString(entry.sheet, 120)}, ${JSON.stringify(years)}::jsonb, ${JSON.stringify(primary)}::jsonb, ${JSON.stringify(months)}::jsonb, ${text}, ${status}, ${hash}, ${asString(entry.origin, 40) || 'panel-upload'})`;

    hashes.add(hash);
    summary.saved += 1;
    summary.ids.push(id);
  }

  return summary;
}

/* ---------- Perbandingan Sulawesi Tengah ---------- */

function mapComparison(row) {
  const month = Number(row.bulan);
  return {
    key: String(row.key || ''),
    topik: String(row.topik || ''),
    indikator: String(row.indikator || ''),
    tahun: Number(row.tahun),
    bulan: Number.isFinite(month) && month >= 1 && month <= 12 ? Math.trunc(month) : null,
    banggai: row.banggai === null || row.banggai === undefined ? null : Number(row.banggai),
    sulawesi_tengah: row.sulawesi_tengah === null || row.sulawesi_tengah === undefined ? null : Number(row.sulawesi_tengah),
    satuan: String(row.satuan || ''),
    catatan: String(row.catatan || '')
  };
}

async function listComparison() {
  const sql = getSql();
  const rows = await sql`SELECT key, topik, indikator, tahun, bulan, banggai, sulawesi_tengah, satuan, catatan
    FROM perbandingan_sulteng ORDER BY topik ASC, key ASC, tahun ASC, bulan ASC`;
  return rows.map(mapComparison);
}

async function importComparison(rows, mode) {
  const sql = getSql();
  const list = Array.isArray(rows) ? rows : [];
  const replace = mode === 'replace';
  const existing = await sql`SELECT key, tahun, bulan FROM perbandingan_sulteng`;
  const existingKeys = new Set(existing.map((row) => String(row.key) + '|' + Number(row.tahun) + '|' + Number(row.bulan || 0)));
  if (replace) {
    await sql`DELETE FROM perbandingan_sulteng`;
  }
  let added = 0;
  let updated = 0;
  for (const raw of list) {
    if (!raw || typeof raw !== 'object') continue;
    const key = asString(raw.key, 160);
    const indikator = asString(raw.indikator, 300);
    const tahun = Math.trunc(Number(raw.tahun));
    if (key === '' || indikator === '' || !Number.isFinite(tahun)) continue;
    const monthRaw = Number(raw.bulan);
    const bulan = Number.isFinite(monthRaw) && monthRaw >= 1 && monthRaw <= 12 ? Math.trunc(monthRaw) : 0;
    const topik = asString(raw.topik, 80);
    const banggai = raw.banggai === null || raw.banggai === undefined || raw.banggai === '' ? null : Number(raw.banggai);
    const sulteng = raw.sulawesi_tengah === null || raw.sulawesi_tengah === undefined || raw.sulawesi_tengah === '' ? null : Number(raw.sulawesi_tengah);
    const satuan = asString(raw.satuan, 80);
    const catatan = asString(raw.catatan, 500);
    const mapKey = key + '|' + tahun + '|' + bulan;
    if (!replace && existingKeys.has(mapKey)) {
      updated += 1;
    } else {
      added += 1;
    }
    await sql`INSERT INTO perbandingan_sulteng (key, topik, indikator, tahun, bulan, banggai, sulawesi_tengah, satuan, catatan, updated_at)
      VALUES (${key}, ${topik}, ${indikator}, ${tahun}, ${bulan},
        ${Number.isFinite(banggai) ? banggai : null}, ${Number.isFinite(sulteng) ? sulteng : null}, ${satuan}, ${catatan}, now())
      ON CONFLICT (key, tahun, bulan) DO UPDATE SET
        topik = CASE WHEN EXCLUDED.topik <> '' THEN EXCLUDED.topik ELSE perbandingan_sulteng.topik END,
        indikator = EXCLUDED.indikator,
        banggai = COALESCE(EXCLUDED.banggai, perbandingan_sulteng.banggai),
        sulawesi_tengah = EXCLUDED.sulawesi_tengah,
        satuan = CASE WHEN EXCLUDED.satuan <> '' THEN EXCLUDED.satuan ELSE perbandingan_sulteng.satuan END,
        catatan = CASE WHEN EXCLUDED.catatan <> '' THEN EXCLUDED.catatan ELSE perbandingan_sulteng.catatan END,
        updated_at = now()`;
  }
  return { added, updated, removed: replace ? existing.length : 0 };
}

async function clearComparison() {
  const sql = getSql();
  await sql`DELETE FROM perbandingan_sulteng`;
}

async function seedComparison(rows) {
  const sql = getSql();
  let inserted = 0;
  for (const raw of Array.isArray(rows) ? rows : []) {
    if (!raw || typeof raw !== 'object') continue;
    const key = asString(raw.key, 160);
    const indikator = asString(raw.indikator, 300);
    const tahun = Math.trunc(Number(raw.tahun));
    if (key === '' || indikator === '' || !Number.isFinite(tahun)) continue;
    const monthRaw = Number(raw.bulan);
    const bulan = Number.isFinite(monthRaw) && monthRaw >= 1 && monthRaw <= 12 ? Math.trunc(monthRaw) : 0;
    const banggai = raw.banggai === null || raw.banggai === undefined || raw.banggai === '' ? null : Number(raw.banggai);
    const sulteng = raw.sulawesi_tengah === null || raw.sulawesi_tengah === undefined || raw.sulawesi_tengah === '' ? null : Number(raw.sulawesi_tengah);
    const result = await sql`INSERT INTO perbandingan_sulteng (key, topik, indikator, tahun, bulan, banggai, sulawesi_tengah, satuan, catatan)
      VALUES (${key}, ${asString(raw.topik, 80)}, ${indikator}, ${tahun}, ${bulan},
        ${Number.isFinite(banggai) ? banggai : null}, ${Number.isFinite(sulteng) ? sulteng : null},
        ${asString(raw.satuan, 80)}, ${asString(raw.catatan, 500)})
      ON CONFLICT (key, tahun, bulan) DO NOTHING
      RETURNING key`;
    if (result.length) inserted += 1;
  }
  return inserted;
}

async function audit(user, ip, action, detail) {
  try {
    const sql = getSql();
    await sql`INSERT INTO audit_log (user_name, ip, action, detail) VALUES (${user || '-'}, ${ip || 'unknown'}, ${action}, ${detail || null})`;
  } catch (error) {
    console.error('[audit] gagal menulis audit_log:', error && error.message);
  }
}

module.exports = {
  TOPICS,
  listGlosarium,
  saveGlosarium,
  deleteGlosarium,
  setGlosariumStatus,
  listTemplates,
  getTemplateConfig,
  saveTemplate,
  deleteTemplate,
  setTemplateStatus,
  listStatistik,
  saveStatistik,
  deleteStatistik,
  setStatistikStatus,
  importStatistik,
  listComparison,
  importComparison,
  clearComparison,
  seedComparison,
  audit
};
