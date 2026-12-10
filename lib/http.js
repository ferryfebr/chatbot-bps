'use strict';

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.name = 'HttpError';
    this.status = status;
  }
}

function sendJson(res, status, payload) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(payload));
}

function parseBufferOrString(value) {
  if (Buffer.isBuffer(value)) {
    return JSON.parse(value.toString('utf8') || '{}');
  }
  if (typeof value === 'string') {
    return JSON.parse(value || '{}');
  }
  return value;
}

function readJsonBody(req, maxBytes) {
  const limit = typeof maxBytes === 'number' ? maxBytes : 4.5 * 1024 * 1024;
  return new Promise((resolve, reject) => {
    if (req.body !== undefined && req.body !== null) {
      if (typeof req.body === 'object' && !Buffer.isBuffer(req.body)) {
        resolve(req.body);
        return;
      }
      try {
        resolve(parseBufferOrString(req.body));
      } catch (error) {
        reject(new HttpError(400, 'Format permintaan tidak valid.'));
      }
      return;
    }

    const chunks = [];
    let size = 0;
    let finished = false;

    req.on('data', (chunk) => {
      if (finished) {
        return;
      }
      size += chunk.length;
      if (size > limit) {
        finished = true;
        reject(new HttpError(413, 'Ukuran permintaan terlalu besar.'));
        return;
      }
      chunks.push(chunk);
    });

    req.on('end', () => {
      if (finished) {
        return;
      }
      finished = true;
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}'));
      } catch (error) {
        reject(new HttpError(400, 'Format permintaan tidak valid.'));
      }
    });

    req.on('error', (error) => {
      if (finished) {
        return;
      }
      finished = true;
      reject(error);
    });
  });
}

function clientIp(req) {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded !== '') {
    const first = forwarded.split(',')[0].trim();
    if (first !== '') {
      return first;
    }
  }
  const real = req.headers['x-real-ip'];
  if (typeof real === 'string' && real !== '') {
    return real;
  }
  const remote = req.socket && req.socket.remoteAddress;
  return typeof remote === 'string' && remote !== '' ? remote : 'unknown';
}

function isSecure(req) {
  const proto = req.headers['x-forwarded-proto'];
  if (typeof proto === 'string' && proto.split(',')[0].trim() === 'https') {
    return true;
  }
  return Boolean(req.socket && req.socket.encrypted);
}

function requireMethod(req, res, allowed) {
  if (allowed.includes(req.method)) {
    return true;
  }
  sendJson(res, 405, { ok: false, error: 'Metode tidak diizinkan.' });
  return false;
}

function handleError(res, error) {
  if (error && error.status) {
    sendJson(res, error.status, { ok: false, error: error.message });
    return;
  }
  console.error('[admin] error tak terduga:', error && error.message ? error.message : error);
  sendJson(res, 500, { ok: false, error: 'Terjadi kesalahan pada server.' });
}

module.exports = {
  HttpError,
  sendJson,
  readJsonBody,
  clientIp,
  isSecure,
  requireMethod,
  handleError
};
