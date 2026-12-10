'use strict';

const crypto = require('crypto');
const { getSql } = require('./db');
const { sendJson } = require('./http');

const COOKIE_NAME = 'sista_admin';
const MAX_ATTEMPTS = 5;
const WINDOW_MINUTES = 5;

function secret() {
  const value = process.env.ADMIN_SESSION_SECRET;
  if (!value || value.length < 16) {
    throw new Error('ADMIN_SESSION_SECRET belum diisi atau terlalu pendek (minimal 16 karakter).');
  }
  return value;
}

function ttlSeconds() {
  const hours = Number(process.env.ADMIN_SESSION_TTL_HOURS || 12);
  const safeHours = Number.isFinite(hours) && hours > 0 ? hours : 12;
  return Math.floor(safeHours * 3600);
}

function hash(value) {
  return crypto.createHash('sha256').update(String(value)).digest();
}

function safeEqual(left, right) {
  return crypto.timingSafeEqual(hash(left), hash(right));
}

function sign(payload) {
  return crypto.createHmac('sha256', secret()).update(payload).digest('base64url');
}

function parseCookies(header) {
  const out = {};
  if (typeof header !== 'string' || header === '') {
    return out;
  }
  header.split(';').forEach((part) => {
    const index = part.indexOf('=');
    if (index < 0) {
      return;
    }
    const key = part.slice(0, index).trim();
    const raw = part.slice(index + 1).trim();
    if (key === '') {
      return;
    }
    try {
      out[key] = decodeURIComponent(raw);
    } catch (error) {
      out[key] = raw;
    }
  });
  return out;
}

function createSession(res, username, secure) {
  const csrf = crypto.randomBytes(24).toString('hex');
  const payload = {
    u: username,
    csrf,
    exp: Math.floor(Date.now() / 1000) + ttlSeconds()
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const token = encoded + '.' + sign(encoded);
  const parts = [
    COOKIE_NAME + '=' + token,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    'Max-Age=' + ttlSeconds()
  ];
  if (secure) {
    parts.push('Secure');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
  return csrf;
}

function clearSession(res, secure) {
  const parts = [COOKIE_NAME + '=', 'Path=/', 'HttpOnly', 'SameSite=Lax', 'Max-Age=0'];
  if (secure) {
    parts.push('Secure');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

function getSession(req) {
  const cookies = parseCookies(req.headers && req.headers.cookie);
  const token = cookies[COOKIE_NAME];
  if (!token) {
    return null;
  }
  const parts = token.split('.');
  if (parts.length !== 2 || parts[0] === '' || parts[1] === '') {
    return null;
  }
  let expected;
  try {
    expected = sign(parts[0]);
  } catch (error) {
    return null;
  }
  if (!safeEqual(parts[1], expected)) {
    return null;
  }
  let payload;
  try {
    payload = JSON.parse(Buffer.from(parts[0], 'base64url').toString('utf8'));
  } catch (error) {
    return null;
  }
  if (!payload || typeof payload.u !== 'string' || typeof payload.csrf !== 'string' || typeof payload.exp !== 'number') {
    return null;
  }
  if (payload.exp < Math.floor(Date.now() / 1000)) {
    return null;
  }
  return payload;
}

function requireSession(req, res) {
  const session = getSession(req);
  if (!session) {
    sendJson(res, 401, { ok: false, error: 'Sesi admin berakhir. Silakan login kembali.' });
    return null;
  }
  return session;
}

function requireCsrf(req, res, session) {
  const given = req.headers && typeof req.headers['x-csrf-token'] === 'string'
    ? req.headers['x-csrf-token']
    : '';
  if (given === '' || !safeEqual(given, session.csrf)) {
    sendJson(res, 403, { ok: false, error: 'Token keamanan tidak valid. Muat ulang halaman.' });
    return false;
  }
  return true;
}

function verifyCredentials(username, password) {
  const expectedUser = process.env.ADMIN_USERNAME || '';
  const expectedPassword = process.env.ADMIN_PASSWORD || '';
  if (expectedUser === '' || expectedPassword === '') {
    return false;
  }
  const userOk = safeEqual(username, expectedUser);
  const passOk = safeEqual(password, expectedPassword);
  return userOk && passOk;
}

async function loginLimited(ip) {
  const sql = getSql();
  const rows = await sql`SELECT COUNT(*)::int AS total FROM login_attempts WHERE ip = ${ip} AND at > now() - interval '5 minutes'`;
  const total = rows[0] && typeof rows[0].total === 'number' ? rows[0].total : 0;
  return total >= MAX_ATTEMPTS;
}

async function recordLoginFail(ip) {
  const sql = getSql();
  await sql`INSERT INTO login_attempts (ip) VALUES (${ip})`;
  await sql`DELETE FROM login_attempts WHERE at < now() - interval '1 day'`;
}

async function clearLoginFail(ip) {
  const sql = getSql();
  await sql`DELETE FROM login_attempts WHERE ip = ${ip}`;
}

module.exports = {
  COOKIE_NAME,
  WINDOW_MINUTES,
  MAX_ATTEMPTS,
  createSession,
  clearSession,
  getSession,
  requireSession,
  requireCsrf,
  verifyCredentials,
  loginLimited,
  recordLoginFail,
  clearLoginFail
};
