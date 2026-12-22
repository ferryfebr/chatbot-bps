'use strict';

const path = require('path');
const { sendJson, readJsonBody, clientIp, requireMethod, handleError, HttpError } = require('../../lib/http');
const { requireSession, requireCsrf } = require('../../lib/auth');
const store = require('../../lib/admin-store');
const comparison = require('../../lib/comparison');

const MAX_FILE_BYTES = 3 * 1024 * 1024;
const TEMPLATE = 'topik,indikator,tahun,bulan,banggai,sulawesi_tengah,satuan,catatan\n';

function wrapped(parsed) {
  return {
    rows: parsed.rows,
    warnings: parsed.warnings || [],
    raw_rows: parsed.raw_rows || 0,
    skipped: parsed.skipped || 0
  };
}

module.exports = async function handler(req, res) {
  if (req.method === 'OPTIONS') {
    res.statusCode = 204;
    res.end();
    return;
  }
  if (!requireMethod(req, res, ['GET', 'POST'])) {
    return;
  }

  const session = requireSession(req, res);
  if (!session) {
    return;
  }

  const ip = clientIp(req);

  try {
    if (req.method === 'GET') {
      const rows = await store.listComparison();
      sendJson(res, 200, {
        ok: true,
        rows,
        count: rows.length,
        template: TEMPLATE,
        max_bytes: MAX_FILE_BYTES
      });
      return;
    }

    if (!requireCsrf(req, res, session)) {
      return;
    }

    const body = await readJsonBody(req, 4.5 * 1024 * 1024);
    const action = typeof body.action === 'string' ? body.action.trim().slice(0, 30) : 'import';
    const mode = body.mode === 'replace' ? 'replace' : 'merge';

    if (action === 'delete') {
      const existing = await store.listComparison();
      await store.clearComparison();
      await store.audit(session.u, ip, 'perbandingan_kosongkan', 'baris lama=' + existing.length);
      sendJson(res, 200, {
        ok: true,
        rows: [],
        count: 0,
        message: 'Data perbandingan Sulawesi Tengah dikosongkan.'
      });
      return;
    }

    if (action !== 'import') {
      throw new HttpError(400, 'Aksi tidak dikenal.');
    }

    let parsed;
    let sourceName = '';
    if (typeof body.filename === 'string' && body.filename.trim() !== ''
      && typeof body.data === 'string' && body.data !== '') {
      sourceName = body.filename.trim().slice(0, 260);
      const buffer = Buffer.from(body.data, 'base64');
      if (!buffer.length) {
        throw new HttpError(422, 'File kosong.');
      }
      if (buffer.length > MAX_FILE_BYTES) {
        throw new HttpError(413, 'Ukuran file maksimal 5 MB.');
      }
      const ext = path.extname(sourceName).slice(1).toLowerCase();
      try {
        if (['csv', 'tsv', 'txt'].includes(ext)) {
          parsed = wrapped(comparison.normalizeCsvText(buffer.toString('utf8')));
        } else if (ext === 'xlsx') {
          parsed = wrapped(comparison.normalizeXlsxBuffer(buffer, sourceName));
        } else {
          throw new HttpError(415, 'Format tidak didukung. Gunakan CSV, TSV, TXT, atau XLSX.');
        }
      } catch (error) {
        if (error instanceof HttpError) throw error;
        throw new HttpError(422, error && error.message ? error.message : 'Gagal membaca file.');
      }
    } else if (typeof body.csv === 'string' && body.csv.trim() !== '') {
      sourceName = 'tempel-csv';
      try {
        parsed = wrapped(comparison.normalizeCsvText(body.csv));
      } catch (error) {
        throw new HttpError(422, error && error.message ? error.message : 'Gagal membaca data CSV.');
      }
    } else {
      throw new HttpError(422, 'Pilih file CSV/XLSX atau tempel data CSV terlebih dahulu.');
    }

    if (!Array.isArray(parsed.rows) || parsed.rows.length === 0) {
      const detail = parsed.warnings.length ? ' ' + parsed.warnings.slice(0, 3).join(' ') : '';
      throw new HttpError(422, 'Tidak ada baris valid yang bisa disimpan.' + detail);
    }

    const incoming = comparison.mergeRows([], parsed.rows, true);
    if (incoming.length === 0) {
      throw new HttpError(422, 'Tidak ada baris valid yang bisa disimpan.');
    }

    const warnings = (parsed.warnings || []).slice();
    const unknownKeys = new Set();
    incoming.forEach((row) => {
      if (String(row.key || '').startsWith('custom_')) unknownKeys.add(String(row.key));
    });
    if (unknownKeys.size > 0) {
      warnings.push(unknownKeys.size + ' indikator belum dikenali untuk grafik pembanding; data tetap disimpan.');
    }

    const result = await store.importComparison(incoming, mode);
    const rows = await store.listComparison();

    await store.audit(
      session.u,
      ip,
      'perbandingan_impor',
      sourceName + ' mode=' + mode + ' baru=' + result.added + ' diperbarui=' + result.updated + ' total=' + rows.length
    );

    const message = mode === 'replace'
      ? 'Data perbandingan diganti: ' + rows.length + ' baris aktif.'
      : 'Data perbandingan aktif: ' + result.added + ' baris baru, ' + result.updated + ' diperbarui, total ' + rows.length + ' baris.';

    sendJson(res, 200, {
      ok: true,
      mode,
      filename: sourceName,
      added: result.added,
      updated: result.updated,
      removed: result.removed,
      raw_rows: parsed.raw_rows,
      skipped: parsed.skipped,
      count: rows.length,
      rows,
      warnings,
      message
    });
  } catch (error) {
    handleError(res, error);
  }
};
