'use strict';

const fs = require('fs');
const path = require('path');
const { getSql } = require('./db');
const comparison = require('./comparison');

function fileMtimeMs() {
  const candidates = [
    path.join(__dirname, '..', 'data', 'perbandingan_sulteng.csv'),
    path.join(__dirname, '..', 'data', 'perbandingan_sulteng.json')
  ];
  for (const file of candidates) {
    try {
      return fs.statSync(file).mtimeMs;
    } catch (error) {
      // coba kandidat berikutnya
    }
  }
  return 0;
}

function stripUpdated(row) {
  return {
    key: row.key,
    topik: row.topik,
    indikator: row.indikator,
    tahun: row.tahun,
    bulan: row.bulan,
    banggai: row.banggai,
    sulawesi_tengah: row.sulawesi_tengah,
    satuan: row.satuan,
    catatan: row.catatan
  };
}

/**
 * Ambil baris perbandingan dari database (upload panel admin versi Vercel)
 * dan gabungkan dengan data repo (data/perbandingan_sulteng.csv/json yang
 * diisi lewat panel admin lokal lalu di-push ke GitHub).
 *
 * Data yang lebih baru menang:
 * - setelah deploy baru, file repo biasanya lebih baru daripada baris DB lama;
 * - upload yang dilakukan langsung di panel admin Vercel (DB) lebih baru daripada file.
 */
async function fetchComparisonRows() {
  const fileRows = comparison.loadFileRows();
  let dbRows;
  try {
    const sql = getSql();
    const rows = await sql`SELECT key, topik, indikator, tahun, bulan, banggai, sulawesi_tengah, satuan, catatan, updated_at
      FROM perbandingan_sulteng ORDER BY topik ASC, key ASC, tahun ASC, bulan ASC`;
    dbRows = rows.map((row) => {
      const parsedDate = row.updated_at ? new Date(row.updated_at).getTime() : 0;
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
        catatan: String(row.catatan || ''),
        updatedMs: Number.isFinite(parsedDate) ? parsedDate : 0
      };
    });
  } catch (error) {
    return fileRows.length ? fileRows : null;
  }

  if (!dbRows.length) {
    return fileRows;
  }

  const fileTime = fileMtimeMs();
  const freshDb = [];
  const staleDb = [];
  dbRows.forEach((row) => {
    if (row.updatedMs && row.updatedMs > fileTime) {
      freshDb.push(stripUpdated(row));
    } else {
      staleDb.push(stripUpdated(row));
    }
  });

  let merged = comparison.mergeRows(staleDb, fileRows, false);
  merged = comparison.mergeRows(merged, freshDb, false);
  return merged;
}

module.exports = { fetchComparisonRows };
