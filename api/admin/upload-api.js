'use strict';

const path = require('path');
const {
  sendJson,
  readJsonBody,
  clientIp,
  requireMethod,
  handleError,
  HttpError
} = require('../../lib/http');
const { requireSession, requireCsrf } = require('../../lib/auth');
const store = require('../../lib/admin-store');
const dataset = require('../../lib/dataset');

const MAX_FILE_BYTES = 3 * 1024 * 1024;

module.exports = async function handler(req, res) {
  if (req.method === 'OPTIONS') {
    res.statusCode = 204;
    res.end();
    return;
  }
  if (!requireMethod(req, res, ['POST'])) {
    return;
  }

  const session = requireSession(req, res);
  if (!session) {
    return;
  }
  if (!requireCsrf(req, res, session)) {
    return;
  }

  let body;
  try {
    body = await readJsonBody(req, 4.5 * 1024 * 1024);
  } catch (error) {
    handleError(res, error);
    return;
  }

  const ip = clientIp(req);

  try {
    const filename = typeof body.filename === 'string' ? body.filename.trim().slice(0, 300) : '';
    const data = typeof body.data === 'string' ? body.data : '';
    if (filename === '' || data === '') {
      throw new HttpError(422, 'File belum diunggah.');
    }

    const buffer = Buffer.from(data, 'base64');
    if (!buffer.length) {
      throw new HttpError(422, 'File kosong.');
    }
    if (buffer.length > MAX_FILE_BYTES) {
      throw new HttpError(413, 'Ukuran file maksimal 3 MB.');
    }

    const ext = path.extname(filename).slice(1).toLowerCase();
    const importMode = body.import === true || body.import === 1 || body.import === '1' || body.import === 'true';
    const requestedTopics = [];
    const rawTopics = Array.isArray(body.topik)
      ? body.topik
      : (typeof body.topik === 'string' ? body.topik.split(/[,;]+/) : []);
    for (const value of rawTopics) {
      const topic = String(value).trim();
      if (topic !== '' && store.TOPICS.includes(topic) && !requestedTopics.includes(topic)) {
        requestedTopics.push(topic);
      }
    }

    let parts;
    if (['csv', 'tsv', 'txt'].includes(ext)) {
      parts = [{ name: '', text: dataset.parseDelimited(buffer, ext), rows: 0 }];
    } else if (['xlsx', 'xls'].includes(ext)) {
      parts = dataset.parseXlsx(buffer);
    } else {
      throw new HttpError(415, 'Format tidak didukung. Gunakan CSV, TSV, TXT, atau XLSX.');
    }

    parts = parts.filter((part) => part && dataset.normalizeText(part.text) !== '');
    if (!parts.length) {
      throw new HttpError(422, 'Tidak ada teks yang dapat dibaca dari file ini.');
    }

    let totalRows = 0;
    const previewBlocks = [];
    const partInfo = [];

    for (const part of parts) {
      const text = dataset.normalizeText(part.text);
      const name = String(part.name || '').trim();
      previewBlocks.push((name !== '' ? '### ' + name + '\n' : '') + text);
      const rows = part.rows && Number(part.rows) > 0
        ? Number(part.rows)
        : (text === '' ? 0 : text.split('\n').length);
      totalRows += rows;
      partInfo.push({ name, rows });
    }

    const preview = previewBlocks.join('\n\n');
    const meta = dataset.detectMeta(filename, preview);
    const previewTopics = requestedTopics.length
      ? requestedTopics.slice()
      : (store.TOPICS.includes(meta.topik) ? [meta.topik] : []);

    if (!importMode) {
      await store.audit(session.u, ip, 'upload_ekstrak', filename + ' (' + ext + ')');
      sendJson(res, 200, {
        ok: true,
        filename,
        text: preview,
        rows: totalRows,
        parts: partInfo,
        topik: previewTopics.join(','),
        topik_list: previewTopics,
        years: meta.years,
        primary_years: meta.primary_years,
        months: meta.months
      });
      return;
    }

    let status = typeof body.status === 'string' && body.status.toLowerCase() === 'draft' ? 'draft' : 'approved';
    let topics = requestedTopics.length
      ? requestedTopics.slice()
      : (store.TOPICS.includes(meta.topik) ? [meta.topik] : []);
    const warnings = [];

    if (topics.length === 0) {
      topics = ['kependudukan'];
      status = 'draft';
      warnings.push('Topik tidak terdeteksi otomatis. Dokumen disimpan sebagai draft; pilih topik yang benar lalu approve.');
    }

    const baseTitle = path.basename(filename, path.extname(filename)).trim() || 'Dataset';
    const entries = dataset.buildEntries(parts, {
      baseTitle,
      topik: topics,
      file: filename,
      years: meta.years,
      primary_years: meta.primary_years,
      months: meta.months,
      status,
      origin: 'panel-upload'
    });

    if (!entries.length) {
      throw new HttpError(422, 'Tidak ada dokumen yang dapat disimpan.');
    }

    const result = await store.importStatistik(entries);
    await store.audit(
      session.u,
      ip,
      'statistik_impor',
      filename + ' topik=' + topics.join('+') + ' status=' + status + ' tersimpan=' + result.saved + ' duplikat=' + result.skipped
    );

    sendJson(res, 200, {
      ok: true,
      filename,
      imported: result.saved,
      skipped: result.skipped,
      duplicates: result.duplicates,
      ids: result.ids,
      status,
      topik: topics.join(','),
      topik_list: topics,
      rows: totalRows,
      warnings
    });
  } catch (error) {
    handleError(res, error);
  }
};

module.exports.config = {
  maxDuration: 60
};
