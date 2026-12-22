'use strict';

const { slug, replyVariants, yearList, monthList } = require('../lib/ids');
const comparison = require('../lib/comparison');
const fs = require('fs');
const path = require('path');

const url = process.env.DATABASE_URL || process.env.POSTGRES_URL;
if (!url) {
  console.error('DATABASE_URL belum diisi.');
  console.error('Jalankan: vercel env pull .env.local');
  console.error('Lalu: node --env-file=.env.local scripts/migrate_admin_db.js');
  process.exit(1);
}

const { neon } = require('@neondatabase/serverless');
const sql = neon(url);
const dataDir = path.join(process.cwd(), 'data');

function readJson(name) {
  const file = path.join(dataDir, name);
  if (!fs.existsSync(file)) {
    console.warn('Lewati (tidak ada):', file);
    return null;
  }
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (error) {
    console.error('Gagal membaca', file, ':', error.message);
    process.exit(1);
  }
}

async function createSchema() {
  await sql`CREATE TABLE IF NOT EXISTS glosarium (
    id TEXT PRIMARY KEY,
    istilah TEXT NOT NULL,
    alias JSONB NOT NULL DEFAULT '[]',
    kata_kunci JSONB NOT NULL DEFAULT '[]',
    definisi TEXT NOT NULL DEFAULT '',
    sumber TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'draft',
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
  )`;

  await sql`CREATE TABLE IF NOT EXISTS templates (
    id TEXT PRIMARY KEY,
    aktif BOOLEAN NOT NULL DEFAULT true,
    blok_jika_data BOOLEAN NOT NULL DEFAULT false,
    frasa JSONB NOT NULL DEFAULT '[]',
    balasan JSONB NOT NULL DEFAULT '[]',
    maks_kata INTEGER,
    regex_kata_pertama TEXT,
    status TEXT NOT NULL DEFAULT 'draft',
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
  )`;

  await sql`CREATE TABLE IF NOT EXISTS template_config (
    id INTEGER PRIMARY KEY DEFAULT 1,
    daftar_kata_data JSONB NOT NULL DEFAULT '[]'
  )`;

  await sql`CREATE TABLE IF NOT EXISTS statistik_manual (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    topik TEXT NOT NULL,
    file TEXT NOT NULL DEFAULT '',
    sheet TEXT NOT NULL DEFAULT '',
    years JSONB NOT NULL DEFAULT '[]',
    primary_years JSONB NOT NULL DEFAULT '[]',
    months JSONB NOT NULL DEFAULT '[]',
    text TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'draft',
    hash TEXT,
    origin TEXT DEFAULT 'panel',
    created_at TIMESTAMPTZ DEFAULT now(),
    updated_at TIMESTAMPTZ DEFAULT now()
  )`;

  await sql`CREATE TABLE IF NOT EXISTS audit_log (
    id BIGSERIAL PRIMARY KEY,
    at TIMESTAMPTZ NOT NULL DEFAULT now(),
    user_name TEXT,
    ip TEXT,
    action TEXT NOT NULL,
    detail TEXT
  )`;

  await sql`CREATE TABLE IF NOT EXISTS perbandingan_sulteng (
    key TEXT NOT NULL,
    tahun INTEGER NOT NULL,
    bulan INTEGER NOT NULL DEFAULT 0,
    topik TEXT NOT NULL DEFAULT '',
    indikator TEXT NOT NULL,
    banggai DOUBLE PRECISION,
    sulawesi_tengah DOUBLE PRECISION,
    satuan TEXT NOT NULL DEFAULT '',
    catatan TEXT NOT NULL DEFAULT '',
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (key, tahun, bulan)
  )`;
  await sql`ALTER TABLE perbandingan_sulteng ADD COLUMN IF NOT EXISTS bulan INTEGER NOT NULL DEFAULT 0`;
  await sql`DO $$
  DECLARE pk_name text;
  BEGIN
    SELECT conname INTO pk_name FROM pg_constraint
    WHERE conrelid = 'perbandingan_sulteng'::regclass AND contype = 'p';
    IF pk_name IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM pg_constraint c
      JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = ANY(c.conkey)
      WHERE c.conrelid = 'perbandingan_sulteng'::regclass AND c.contype = 'p' AND a.attname = 'bulan'
    ) THEN
      EXECUTE format('ALTER TABLE perbandingan_sulteng DROP CONSTRAINT %I', pk_name);
      ALTER TABLE perbandingan_sulteng ADD PRIMARY KEY (key, tahun, bulan);
    END IF;
  END $$`;

  await sql`CREATE TABLE IF NOT EXISTS login_attempts (
    ip TEXT NOT NULL,
    at TIMESTAMPTZ NOT NULL DEFAULT now()
  )`;

  await sql`CREATE INDEX IF NOT EXISTS idx_glosarium_status ON glosarium(status)`;
  await sql`CREATE INDEX IF NOT EXISTS idx_templates_status ON templates(status)`;
  await sql`CREATE INDEX IF NOT EXISTS idx_statistik_status_topik ON statistik_manual(status, topik)`;
  await sql`CREATE INDEX IF NOT EXISTS idx_statistik_hash ON statistik_manual(hash)`;
  await sql`CREATE INDEX IF NOT EXISTS idx_perbandingan_sulteng_key ON perbandingan_sulteng(key)`;
  await sql`CREATE INDEX IF NOT EXISTS idx_audit_at ON audit_log(at DESC)`;
  await sql`CREATE INDEX IF NOT EXISTS idx_login_attempts_at ON login_attempts(at)`;
}

async function seedGlosarium() {
  const payload = readJson('glosarium.json');
  const items = payload && Array.isArray(payload.istilah) ? payload.istilah : [];
  let inserted = 0;

  for (const item of items) {
    if (!item || typeof item !== 'object') {
      continue;
    }
    const istilah = typeof item.istilah === 'string' ? item.istilah : '';
    if (istilah === '') {
      continue;
    }
    const id = typeof item.id === 'string' && item.id !== '' ? item.id : slug(istilah);
    const alias = Array.isArray(item.alias) ? item.alias : [];
    const kataKunci = Array.isArray(item.kata_kunci) ? item.kata_kunci : [];
    const status = item.status === 'approved' ? 'approved' : 'draft';
    const result = await sql`INSERT INTO glosarium (id, istilah, alias, kata_kunci, definisi, sumber, status)
      VALUES (${id}, ${istilah}, ${JSON.stringify(alias)}::jsonb, ${JSON.stringify(kataKunci)}::jsonb, ${typeof item.definisi === 'string' ? item.definisi : ''}, ${typeof item.sumber === 'string' ? item.sumber : ''}, ${status})
      ON CONFLICT (id) DO NOTHING
      RETURNING id`;
    if (result.length) {
      inserted += 1;
    }
  }

  console.log('Glosarium: ' + inserted + ' baris baru dari ' + items.length + ' item JSON.');
}

async function seedTemplates() {
  const payload = readJson('template.json');
  const kataData = payload && Array.isArray(payload.daftar_kata_data) ? payload.daftar_kata_data : [];
  const items = payload && Array.isArray(payload.template) ? payload.template : [];
  let inserted = 0;

  await sql`INSERT INTO template_config (id, daftar_kata_data)
    VALUES (1, ${JSON.stringify(kataData)}::jsonb)
    ON CONFLICT (id) DO NOTHING`;

  for (const item of items) {
    if (!item || typeof item !== 'object') {
      continue;
    }
    const frasa = Array.isArray(item.frasa) ? item.frasa : [];
    const regex = typeof item.regex_kata_pertama === 'string' ? item.regex_kata_pertama : '';
    const base = frasa[0] || regex || 'template';
    const id = typeof item.id === 'string' && item.id !== '' ? item.id : slug(base);
    const balasan = replyVariants(item.balasan, 20);
    const status = item.status === 'draft' ? 'draft' : 'approved';
    const maks = typeof item.maks_kata === 'number' ? item.maks_kata : null;
    const result = await sql`INSERT INTO templates (id, aktif, blok_jika_data, frasa, balasan, maks_kata, regex_kata_pertama, status)
      VALUES (${id}, ${item.aktif !== false}, ${item.blok_jika_data === true}, ${JSON.stringify(frasa)}::jsonb, ${JSON.stringify(balasan)}::jsonb, ${maks}, ${regex === '' ? null : regex}, ${status})
      ON CONFLICT (id) DO NOTHING
      RETURNING id`;
    if (result.length) {
      inserted += 1;
    }
  }

  console.log('Template: ' + inserted + ' baris baru dari ' + items.length + ' item JSON.');
}

async function seedStatistik() {
  const payload = readJson('statistik_manual.json');
  const items = payload && Array.isArray(payload.documents) ? payload.documents : [];
  let inserted = 0;

  for (const item of items) {
    if (!item || typeof item !== 'object') {
      continue;
    }
    const title = typeof item.title === 'string' && item.title !== '' ? item.title : 'Dataset';
    const topik = typeof item.topik === 'string' ? item.topik : '';
    if (topik === '') {
      console.warn('Lewati dokumen tanpa topik:', title);
      continue;
    }
    const id = typeof item.id === 'string' && item.id !== '' ? item.id : slug(title);
    let years = yearList(item.years);
    let primary = yearList(item.primary_years);
    const months = monthList(item.months);
    if (years.length === 0 && primary.length) {
      years = primary;
    }
    if (primary.length === 0 && years.length) {
      primary = years;
    }
    const status = item.status === 'draft' ? 'draft' : 'approved';
    const createdAt = typeof item.created_at === 'string' ? item.created_at : new Date().toISOString();
    const result = await sql`INSERT INTO statistik_manual
      (id, title, topik, file, sheet, years, primary_years, months, text, status, hash, origin, created_at, updated_at)
      VALUES (${id}, ${title}, ${topik}, ${typeof item.file === 'string' ? item.file : ''}, ${typeof item.sheet === 'string' ? item.sheet : ''}, ${JSON.stringify(years)}::jsonb, ${JSON.stringify(primary)}::jsonb, ${JSON.stringify(months)}::jsonb, ${typeof item.text === 'string' ? item.text : ''}, ${status}, ${typeof item.hash === 'string' ? item.hash : null}, ${typeof item.origin === 'string' ? item.origin : 'panel'}, ${createdAt}, ${createdAt})
      ON CONFLICT (id) DO NOTHING
      RETURNING id`;
    if (result.length) {
      inserted += 1;
    }
  }

  console.log('Statistik manual: ' + inserted + ' baris baru dari ' + items.length + ' item JSON.');
}

async function seedComparison() {
  const file = path.join(dataDir, 'perbandingan_sulteng.csv');
  let raw = '';
  try {
    raw = fs.readFileSync(file, 'utf8');
  } catch (error) {
    console.log('Perbandingan Sulteng: file data/perbandingan_sulteng.csv tidak ada, dilewati.');
    return;
  }
  let parsed;
  try {
    parsed = comparison.normalizeCsvText(raw);
  } catch (error) {
    console.log('Perbandingan Sulteng: ' + (error && error.message ? error.message : 'CSV tidak terbaca') + ', dilewati.');
    return;
  }
  const incoming = {};
  parsed.rows.forEach((row) => {
    const month = Number(row.bulan) >= 1 && Number(row.bulan) <= 12 ? Math.trunc(Number(row.bulan)) : 0;
    incoming[String(row.key) + '|' + Number(row.tahun) + '|' + month] = row;
  });
  let inserted = 0;
  for (const row of Object.values(incoming)) {
    const month = Number(row.bulan) >= 1 && Number(row.bulan) <= 12 ? Math.trunc(Number(row.bulan)) : 0;
    const result = await sql`INSERT INTO perbandingan_sulteng
      (key, topik, indikator, tahun, bulan, banggai, sulawesi_tengah, satuan, catatan)
      VALUES (${row.key}, ${row.topik || ''}, ${row.indikator}, ${Number(row.tahun)}, ${month},
        ${row.banggai === null || row.banggai === undefined ? null : Number(row.banggai)},
        ${row.sulawesi_tengah === null || row.sulawesi_tengah === undefined ? null : Number(row.sulawesi_tengah)},
        ${row.satuan || ''}, ${row.catatan || ''})
      ON CONFLICT (key, tahun, bulan) DO NOTHING
      RETURNING key`;
    if (result.length) inserted += 1;
  }
  console.log('Perbandingan Sulteng: ' + inserted + ' baris baru dari ' + Object.keys(incoming).length + ' baris CSV.');
}

async function printCounts() {
  const rows = await sql`SELECT
    (SELECT COUNT(*)::int FROM glosarium) AS glosarium,
    (SELECT COUNT(*)::int FROM templates) AS templates,
    (SELECT COUNT(*)::int FROM statistik_manual) AS statistik_manual,
    (SELECT COUNT(*)::int FROM perbandingan_sulteng) AS perbandingan_sulteng`;
  const row = rows[0] || {};
  console.log('Total baris -> glosarium: ' + row.glosarium + ', templates: ' + row.templates + ', statistik_manual: ' + row.statistik_manual + ', perbandingan_sulteng: ' + row.perbandingan_sulteng);
}

(async () => {
  try {
    console.log('Membuat skema...');
    await createSchema();
    console.log('Seeding data...');
    await seedGlosarium();
    await seedTemplates();
    await seedStatistik();
    await seedComparison();
    await printCounts();
    console.log('Selesai.');
  } catch (error) {
    console.error('Migrasi gagal:', error && error.message ? error.message : error);
    process.exit(1);
  }
})();
