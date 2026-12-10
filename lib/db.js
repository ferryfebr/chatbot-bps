'use strict';

let cachedSql = null;

function getSql() {
  const url = process.env.DATABASE_URL || process.env.POSTGRES_URL;
  if (!url) {
    const error = new Error('DATABASE_URL belum diisi di environment Vercel.');
    error.code = 'DB_NOT_CONFIGURED';
    throw error;
  }
  if (!cachedSql) {
    const { neon } = require('@neondatabase/serverless');
    cachedSql = neon(url);
  }
  return cachedSql;
}

module.exports = { getSql };
