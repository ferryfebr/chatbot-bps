'use strict';

const { sendJson, requireMethod } = require('../../lib/http');
const { getSql } = require('../../lib/db');

module.exports = async function handler(req, res) {
  if (req.method === 'OPTIONS') {
    res.statusCode = 204;
    res.end();
    return;
  }
  if (!requireMethod(req, res, ['GET'])) {
    return;
  }

  const env = {
    database: Boolean(process.env.DATABASE_URL || process.env.POSTGRES_URL),
    adminUser: Boolean(process.env.ADMIN_USERNAME),
    adminPassword: Boolean(process.env.ADMIN_PASSWORD),
    sessionSecret: Boolean(process.env.ADMIN_SESSION_SECRET && process.env.ADMIN_SESSION_SECRET.length >= 16),
    n8n: Boolean(process.env.N8N_WEBHOOK_URL)
  };

  let db = false;
  if (env.database) {
    try {
      const sql = getSql();
      await sql`SELECT 1 AS ok`;
      db = true;
    } catch (error) {
      console.error('[health] database tidak dapat dihubungi:', error && error.message);
    }
  }

  sendJson(res, 200, {
    ok: db && env.adminUser && env.adminPassword && env.sessionSecret,
    db,
    env,
    flags: {
      prefilter: process.env.ENABLE_PREFILTER === 'true',
      dbStatistik: process.env.ENABLE_DB_STATISTIK === 'true'
    }
  });
};
