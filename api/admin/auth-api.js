'use strict';

const { sendJson, readJsonBody, clientIp, isSecure, handleError } = require('../../lib/http');
const {
  createSession,
  clearSession,
  getSession,
  verifyCredentials,
  loginLimited,
  recordLoginFail,
  clearLoginFail
} = require('../../lib/auth');
const { audit } = require('../../lib/admin-store');

module.exports = async function handler(req, res) {
  if (req.method === 'OPTIONS') {
    res.statusCode = 204;
    res.end();
    return;
  }

  if (req.method !== 'POST') {
    sendJson(res, 405, { ok: false, error: 'Metode tidak diizinkan.' });
    return;
  }

  let body;
  try {
    body = await readJsonBody(req, 32 * 1024);
  } catch (error) {
    handleError(res, error);
    return;
  }

  const action = typeof body.action === 'string' ? body.action.trim().slice(0, 40) : '';
  const ip = clientIp(req);
  const secure = isSecure(req);

  try {
    if (action === 'status') {
      const session = getSession(req);
      sendJson(res, 200, {
        ok: true,
        authenticated: Boolean(session),
        username: session ? session.u : null,
        csrf: session ? session.csrf : null
      });
      return;
    }

    if (action === 'login') {
      if (!process.env.ADMIN_USERNAME || !process.env.ADMIN_PASSWORD) {
        sendJson(res, 500, {
          ok: false,
          error: 'Server admin belum dikonfigurasi: ADMIN_USERNAME/ADMIN_PASSWORD belum diisi di Vercel.'
        });
        return;
      }

      const username = typeof body.username === 'string' ? body.username.trim().slice(0, 60) : '';
      const password = typeof body.password === 'string' ? body.password : '';

      let limited = false;
      try {
        limited = await loginLimited(ip);
      } catch (error) {
        console.error('[auth] rate limit tidak tersedia:', error && error.message);
      }
      if (limited) {
        sendJson(res, 429, {
          ok: false,
          error: 'Terlalu banyak percobaan login. Coba lagi beberapa menit.'
        });
        return;
      }

      if (!verifyCredentials(username, password)) {
        try {
          await recordLoginFail(ip);
        } catch (error) {
          console.error('[auth] gagal mencatat login gagal:', error && error.message);
        }
        await audit(username || '-', ip, 'login_gagal', 'username=' + username);
        sendJson(res, 401, { ok: false, error: 'Username atau password salah.' });
        return;
      }

      const csrf = createSession(res, username, secure);
      try {
        await clearLoginFail(ip);
      } catch (error) {
        console.error('[auth] gagal membersihkan login gagal:', error && error.message);
      }
      await audit(username, ip, 'login', 'berhasil');
      sendJson(res, 200, {
        ok: true,
        authenticated: true,
        username,
        csrf
      });
      return;
    }

    if (action === 'logout') {
      const session = getSession(req);
      if (session) {
        await audit(session.u, ip, 'logout');
      }
      clearSession(res, secure);
      sendJson(res, 200, { ok: true, authenticated: false });
      return;
    }

    sendJson(res, 400, { ok: false, error: 'Aksi tidak dikenal.' });
  } catch (error) {
    handleError(res, error);
  }
};
