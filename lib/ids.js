'use strict';

function asString(value, max) {
  if (typeof value !== 'string') {
    return '';
  }
  const limit = typeof max === 'number' ? max : 5000;
  return value.trim().slice(0, limit);
}

function parseList(value, maxItem) {
  const limit = typeof maxItem === 'number' ? maxItem : 200;
  let parts = [];
  if (typeof value === 'string') {
    parts = value.split(/[,;\n]+/u);
  } else if (Array.isArray(value)) {
    parts = value;
  }
  const out = [];
  for (const part of parts) {
    if (typeof part !== 'string') {
      continue;
    }
    const text = part.trim().slice(0, limit);
    if (text !== '' && !out.includes(text)) {
      out.push(text);
    }
  }
  return out;
}

function toBool(value) {
  return value === true || value === 1 || value === '1' || value === 'true' || value === 'on';
}

function toIntOrNull(value) {
  if (value === null || value === undefined || value === '') {
    return null;
  }
  if (typeof value === 'number' && Number.isFinite(value)) {
    return Math.trunc(value);
  }
  if (typeof value === 'string' && /^\d+$/.test(value.trim())) {
    return parseInt(value.trim(), 10);
  }
  return null;
}

function slug(text) {
  const normalized = String(text || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/gu, '-')
    .replace(/^-+|-+$/g, '');
  return normalized !== '' ? normalized.slice(0, 80) : 'item';
}

async function uniqueId(base, exists) {
  const id = slug(base);
  let candidate = id;
  let counter = 2;
  while (await exists(candidate)) {
    candidate = id + '-' + counter;
    counter += 1;
  }
  return candidate;
}

function yearList(value) {
  let items = [];
  if (typeof value === 'string') {
    items = value.split(/[,;\s]+/u);
  } else if (Array.isArray(value)) {
    items = value;
  }
  const out = [];
  for (const item of items) {
    let year = null;
    if (typeof item === 'number' && Number.isInteger(item)) {
      year = item;
    } else if (typeof item === 'string' && /^20\d{2}$/.test(item.trim())) {
      year = parseInt(item.trim(), 10);
    }
    if (year !== null && year >= 2000 && year <= 2100 && !out.includes(year)) {
      out.push(year);
    }
  }
  out.sort((a, b) => a - b);
  return out;
}

const MONTHS = [
  'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'
];

function monthList(value) {
  let items = [];
  if (typeof value === 'string') {
    items = value.split(/[,;\n]+/u);
  } else if (Array.isArray(value)) {
    items = value;
  }
  const out = [];
  for (const item of items) {
    if (typeof item !== 'string') {
      continue;
    }
    const text = item.trim().toLowerCase();
    if (text === '') {
      continue;
    }
    for (const month of MONTHS) {
      if (text === month.toLowerCase() || text === month.slice(0, 3).toLowerCase()) {
        if (!out.includes(month)) {
          out.push(month);
        }
        break;
      }
    }
  }
  return out;
}

function replyVariants(value, max) {
  const limit = typeof max === 'number' ? max : 20;
  let items = [];
  if (typeof value === 'string') {
    items = value.split(/\r?\n\s*---\s*\r?\n/u);
  } else if (Array.isArray(value)) {
    items = value;
  }
  const out = [];
  for (const item of items) {
    if (typeof item !== 'string') {
      continue;
    }
    const text = item.trim().slice(0, 8000);
    if (text !== '' && !out.includes(text)) {
      out.push(text);
    }
    if (out.length >= limit) {
      break;
    }
  }
  return out;
}

module.exports = {
  asString,
  parseList,
  toBool,
  toIntOrNull,
  slug,
  uniqueId,
  yearList,
  monthList,
  replyVariants,
  MONTHS
};
