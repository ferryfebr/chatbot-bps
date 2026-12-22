(function () {
  'use strict';

  var CFG = window.SAPA_CONFIG || {};
  var webhookUrl = CFG.webhookUrl || '';
  var timeoutMs = CFG.timeoutMs || 60000;
  var storageKey = CFG.storageKey || 'sista-chat-v1';
  var historyTtlDays = Number(CFG.historyTtlDays) || 5;
  if (historyTtlDays < 1) historyTtlDays = 5;
  var historyTtlMs = historyTtlDays * 24 * 60 * 60 * 1000;
  var greeting = CFG.greeting || '';
  var quickPrompts = normalizeQuick(CFG.quickPrompts);

  var appMain = document.getElementById('appMain');
  var homeView = document.getElementById('homeView');
  var chatView = document.getElementById('chatView');
  var chatMessages = document.getElementById('chatMessages');
  var quickGrid = document.getElementById('quickGrid');
  var chatForm = document.getElementById('chatForm');
  var chatInput = document.getElementById('chatInput');
  var sendBtn = document.getElementById('sendBtn');
  var micBtn = document.getElementById('micBtn');
  var newChatBtn = document.getElementById('newChatBtn');
  var historyBtn = document.getElementById('historyBtn');
  var settingsBtn = document.getElementById('settingsBtn');
  var historyOverlay = document.getElementById('historyOverlay');
  var historyList = document.getElementById('historyList');
  var desktopHistoryList = document.getElementById('desktopHistoryList');
  var desktopHeading = document.getElementById('desktopHeading');
  var desktopNewChatBtn = document.getElementById('desktopNewChatBtn');
  var desktopClearAllBtn = document.getElementById('desktopClearAllBtn');
  var desktopSettingsBtn = document.getElementById('desktopSettingsBtn');
  var historyClose = document.getElementById('historyClose');
  var drawerNewChat = document.getElementById('drawerNewChat');
  var clearAllBtn = document.getElementById('clearAllBtn');
  var settingsOverlay = document.getElementById('settingsOverlay');
  var settingsClose = document.getElementById('settingsClose');
  var themeToggle = document.getElementById('themeToggle');
  var statusPill = document.getElementById('statusPill');
  var clearHistoryBtn = document.getElementById('clearHistoryBtn');
  var resumeCard = document.getElementById('resumeCard');
  var resumeTitle = document.getElementById('resumeTitle');
  var resumeTime = document.getElementById('resumeTime');
  var resumeBtn = document.getElementById('resumeBtn');
  var toastEl = document.getElementById('toast');

  if (!appMain || !homeView || !chatView || !chatMessages) return;

  var state = {
    store: { activeId: '', sessions: [] },
    busy: false,
toastTimer: null,
    listening: false,
    recognition: null,
    voiceBase: '',
    voiceFinal: '',
    voiceError: ''
  };

  var ICONS = {
    users: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="9" cy="8" r="3.2" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M3.5 19c.5-3.4 2.7-5.2 5.5-5.2s5 1.8 5.5 5.2" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/><path d="M15.5 5.2a3 3 0 0 1 0 5.6M17 13.8c2 .5 3.3 2.2 3.6 5.2" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>',
    trend: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 19V5m0 14h16M8 15l3.5-4 3 2.5L20 7" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/><path d="M16 7h4v4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    heart: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20s-7-4.5-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.5-7 10-7 10Z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg>',
    chart: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 19V5m0 14h16M7 15h3v-4H7zm5 0h3V8h-3zm5 0h3V6h-3z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    award: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="9" r="4.2" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M9.2 12.8 8 21l4-2.4 4 2.4-1.2-8.2" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    briefcase: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="7.5" width="18" height="12.5" rx="3" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M9 7.5V6a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v1.5M3 12.5c3 1.4 6 2.1 9 2.1s6-.7 9-2.1" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>',
    arrow: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 6 6 6-6 6" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    trash: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M9 7V4.5h6V7m-8 0 .8 12.5h8.4L17 7M10 11v5M14 11v5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>'
  };

  var BOT_AVATAR = '<img class="msg-avatar-img" src="assets/maskot-kepala-128.png?v=2" alt="" width="36" height="36" decoding="async">';

  var CHECK_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m3 12.5 4 4L17 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><path d="m12 16.5 9-9" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" opacity=".65"/></svg>';

  function normalizeQuick(list) {
var fallback = [
      { label: 'Penduduk', hint: 'Jumlah & sebaran', prompt: 'Berapa jumlah penduduk Kabupaten Banggai tahun terbaru?', icon: 'users' },
      { label: 'Kemiskinan', hint: 'Garis kemiskinan', prompt: 'Bagaimana kondisi kemiskinan Kabupaten Banggai terbaru?', icon: 'heart' },
      { label: 'IPM (Indeks Pembangunan Manusia)', hint: 'Pembangunan manusia', prompt: 'Berapa IPM Kabupaten Banggai terbaru?', icon: 'award' },
      { label: 'Inflasi', hint: 'Indikator bulanan', prompt: 'Berapa inflasi M-to-M Kabupaten Banggai terbaru?', icon: 'trend' },
      { label: 'PDRB (Produk Domestik Regional Bruto)', hint: 'Ekonomi wilayah', prompt: 'Berapa PDRB Kabupaten Banggai terbaru?', icon: 'chart' },
      { label: 'TPT (Tingkat Pengangguran Terbuka)', hint: 'Tingkat pengangguran', prompt: 'Berapa tingkat pengangguran terbuka (TPT) Kabupaten Banggai terbaru?', icon: 'briefcase' }
    ];
    if (!Array.isArray(list) || !list.length) return fallback;
    var icons = ['users', 'heart', 'award', 'trend', 'chart', 'briefcase'];
    var output = list.map(function (item, index) {
      if (typeof item === 'string') {
        return { label: item, hint: '', prompt: item, icon: icons[index % icons.length] };
      }
      var label = item && (item.label || item.title) ? String(item.label || item.title) : 'Pertanyaan';
      return {
        label: label,
        hint: item && item.hint ? String(item.hint) : '',
        prompt: item && (item.prompt || item.label) ? String(item.prompt || item.label) : label,
        icon: item && item.icon ? String(item.icon) : icons[index % icons.length]
      };
    }).filter(function (item) {
      return item.prompt;
    });
    return output.length ? output : fallback;
  }

  function now() {
    return Date.now();
  }

  function uid() {
    return 'ses-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8);
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function safeUrl(url) {
    return /^https?:\/\//i.test(String(url || '')) ? url : '';
  }

  function stripText(text) {
    return String(text || '')
      .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '$1')
      .replace(/\*\*/g, '')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function truncate(text, max) {
    var value = String(text || '');
    return value.length > max ? value.slice(0, max - 1) + '\u2026' : value;
  }

  function titleFrom(text) {
    var value = stripText(text);
    if (!value) return 'Percakapan baru';
    return truncate(value, 80);
  }

  function formatTime(timestamp) {
    var date = new Date(Number(timestamp) || now());
    var hours = String(date.getHours()).padStart(2, '0');
    var minutes = String(date.getMinutes()).padStart(2, '0');
    return hours + '.' + minutes;
  }

  function relativeTime(timestamp) {
    var value = Number(timestamp) || now();
    var diff = now() - value;
    if (diff < 60000) return 'Baru saja';
    if (diff < 3600000) return Math.floor(diff / 60000) + ' menit lalu';
    if (diff < 86400000) return Math.floor(diff / 3600000) + ' jam lalu';
    if (diff < 172800000) return 'Kemarin';
    var date = new Date(value);
    return date.getDate() + '/' + (date.getMonth() + 1) + '/' + date.getFullYear();
  }

  function textToHtml(text) {
    var lines = String(text || '').split(/\r?\n/);
    var html = '';
    var inList = false;

    for (var i = 0; i < lines.length; i++) {
      var line = lines[i];
      var trimmed = line.trim();

      if (/^[-*]\s+/.test(trimmed)) {
        if (!inList) {
          html += '<ul>';
          inList = true;
        }
        html += '<li>' + inline(trimmed.replace(/^[-*]\s+/, '')) + '</li>';
      } else {
        if (inList) {
          html += '</ul>';
          inList = false;
        }
        if (trimmed === '') continue;
        html += '<p>' + inline(trimmed) + '</p>';
      }
    }
    if (inList) html += '</ul>';
    return html;
  }

  function inline(text) {
    var out = escapeHtml(text);
    out = out.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
    out = out.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, function (match, label, url) {
      return '<a href="' + url + '" target="_blank" rel="noopener noreferrer">' + label + '</a>';
    });
    return out;
}

  function normalizeSources(raw) {
    if (!raw) return [];
    var arr = Array.isArray(raw) ? raw : (raw ? [raw] : []);
    return arr.map(function (source) {
      if (typeof source === 'string') {
        var sourceText = String(source || '').trim();
        if (!sourceText) return null;
        return { title: sourceText, url: safeUrl(sourceText) };
      }
      if (source && typeof source === 'object') {
        var sourceUrl = safeUrl(source.url || source.link);
        var title = source.title || source.name || source.label || source.file || source.sheet || sourceUrl;
        if (!title && !sourceUrl) return null;
        return { title: String(title || sourceUrl), url: sourceUrl };
      }
      return null;
    }).filter(Boolean);
  }

  function pickReply(data) {
    if (!data) return '';
    if (typeof data === 'string') return data.trim();
    var candidates = [data.reply, data.output, data.text, data.message, data.answer, data.response];
    for (var i = 0; i < candidates.length; i++) {
      var value = candidates[i];
      if (typeof value === 'string' && value.trim()) return value.trim();
      if (Array.isArray(value) && value[0] && typeof value[0] === 'object') {
        var nested = pickReply(value[0]);
        if (nested) return nested;
      }
    }
    if (Array.isArray(data) && data[0]) return pickReply(data[0]);
    return '';
  }

  function pickSources(data) {
    if (!data || typeof data !== 'object') return [];
    return data.sources || data.references || data.citations || data.source || [];
  }

  var chartCounter = 0;
  var CHART_COLORS = ['#FF540C', '#336468', '#B7791F', '#7A5AF8', '#0F9D8A', '#D6336C', '#3B82F6', '#8B6F47', '#E8590C', '#2B8A3E', '#7950F2', '#C2255C', '#0C8599', '#A0522D'];

  function normalizeChart(raw) {
    if (!raw || typeof raw !== 'object') return null;
    var labels = [];
    var series = [];
    var highlightIndexes = [];
    var highlightLabel = raw.highlightLabel ? String(raw.highlightLabel) : '';

    if (Array.isArray(raw.labels) && Array.isArray(raw.series)) {
      labels = raw.labels.map(function (item) { return String(item); });
      raw.series.forEach(function (item) {
        if (!item || typeof item !== 'object') return;
        var vals = Array.isArray(item.values) ? item.values : [];
        var clean = [];
        for (var i = 0; i < labels.length; i++) {
          var value = vals[i];
          if (value === null || value === undefined || value === '') {
            clean.push(null);
          } else {
            var num = Number(value);
            clean.push(isFinite(num) ? num : null);
          }
        }
        var finiteCount = clean.filter(function (value) { return value !== null; }).length;
        if (!finiteCount) return;
        series.push({
          name: item.name ? String(item.name) : '',
          values: clean
        });
      });
      if (Array.isArray(raw.highlightIndexes)) {
        raw.highlightIndexes.forEach(function (item) {
          var index = Math.round(Number(item));
          if (index >= 0 && index < labels.length && highlightIndexes.indexOf(index) === -1) {
            highlightIndexes.push(index);
          }
        });
      }
    } else {
      // Kompatibilitas data riwayat format lama: { years, values, highlightYears }.
      var rawYears = Array.isArray(raw.years) ? raw.years : [];
      var rawValues = Array.isArray(raw.values) ? raw.values : [];
      var pairs = [];
      var total = Math.min(rawYears.length, rawValues.length);
      for (var p = 0; p < total; p++) {
        var year = Math.round(Number(rawYears[p]));
        var val = Number(rawValues[p]);
        if (!isFinite(year) || year < 1900 || year > 2200 || !isFinite(val)) continue;
        pairs.push({ year: year, value: val });
      }
      pairs.sort(function (a, b) { return a.year - b.year; });
      var dedup = [];
      pairs.forEach(function (pair) {
        if (dedup.length && dedup[dedup.length - 1].year === pair.year) {
          dedup[dedup.length - 1] = pair;
        } else {
          dedup.push(pair);
        }
      });
      if (dedup.length >= 2) {
        labels = dedup.map(function (pair) { return String(pair.year); });
        series = [{ name: '', values: dedup.map(function (pair) { return pair.value; }) }];
        var oldHighlights = Array.isArray(raw.highlightYears) ? raw.highlightYears.slice() : [];
        oldHighlights.forEach(function (item) {
          var index = dedup.findIndex(function (pair) { return pair.year === Math.round(Number(item)); });
          if (index !== -1 && highlightIndexes.indexOf(index) === -1) highlightIndexes.push(index);
        });
        oldHighlights.sort(function (a, b) { return Number(a) - Number(b); });
        if (!highlightLabel) highlightLabel = oldHighlights.join(', ');
      }
    }

    if (labels.length < 2 || !series.length) return null;
    var allFinite = 0;
    series.forEach(function (item) {
      allFinite += item.values.filter(function (value) { return value !== null; }).length;
    });
    if (allFinite < 2) return null;
    highlightIndexes.sort(function (a, b) { return a - b; });

    var comparisons = [];
    if (Array.isArray(raw.comparison)) {
      raw.comparison.forEach(function (entry) {
        if (!entry || typeof entry !== 'object') return;
        var rows = [];
        if (Array.isArray(entry.rows)) {
          entry.rows.forEach(function (row) {
            if (!row || typeof row !== 'object') return;
            var year = Math.round(Number(row.year));
            var b = row.banggai === null || row.banggai === undefined ? null : Number(row.banggai);
            var s = row.sulawesi_tengah === null || row.sulawesi_tengah === undefined ? null : Number(row.sulawesi_tengah);
            var share = row.share_percent === null || row.share_percent === undefined ? null : Number(row.share_percent);
            var diff = row.difference === null || row.difference === undefined ? null : Number(row.difference);
            var rawMonth = row.bulan !== undefined && row.bulan !== null ? row.bulan : row.month;
            var month = rawMonth === undefined || rawMonth === null || rawMonth === '' ? null : Number(rawMonth);
            if (!isFinite(year)) return;
            rows.push({
              year: year,
              bulan: month !== null && isFinite(month) && month >= 1 && month <= 12 ? Math.round(month) : null,
              period: row.period ? String(row.period) : '',
              banggai: b !== null && isFinite(b) ? b : null,
              sulawesi_tengah: s !== null && isFinite(s) ? s : null,
              share_percent: share !== null && isFinite(share) ? share : null,
              difference: diff !== null && isFinite(diff) ? diff : null
            });
          });
        }
        if (!rows.length) return;
        comparisons.push({
          indicator: entry.indicator ? String(entry.indicator) : '',
          unit: entry.unit ? String(entry.unit) : '',
          region: entry.region ? String(entry.region) : 'Sulawesi Tengah',
          additive: !!entry.additive,
          monthly: !!entry.monthly || rows.some(function (row) { return row.bulan !== null; }),
          rows: rows
        });
      });
    }

    return {
      title: raw.title ? String(raw.title) : 'Perbandingan antar periode',
      unit: raw.unit ? String(raw.unit) : '',
      axis: raw.axis === 'month' ? 'month' : 'year',
      labels: labels,
      series: series,
      highlightIndexes: highlightIndexes,
      highlightLabel: highlightLabel,
      comparison: comparisons,
      conceptId: raw.concept_id ? String(raw.concept_id) : ''
    };
  }

  function pickChart(data) {
    if (!data || typeof data !== 'object') return null;
    return normalizeChart(data.chart || data.grafik || null);
  }

  function normalizeKondef(raw) {
    if (!raw || typeof raw !== 'object') return null;
    var definisi = raw.definisi ? String(raw.definisi).trim() : '';
    if (!definisi) return null;
    var terkait = [];
    if (Array.isArray(raw.terkait)) {
      raw.terkait.forEach(function (item) {
        if (!item || typeof item !== 'object') return;
        var def = item.definisi ? String(item.definisi).trim() : '';
        if (!def) return;
        terkait.push({
          istilah: item.istilah ? String(item.istilah).trim() : '',
          definisi: def,
          contoh: item.contoh ? String(item.contoh).trim() : ''
        });
      });
    }
    return {
      istilah: raw.istilah ? String(raw.istilah).trim() : '',
      definisi: definisi,
      contoh: raw.contoh ? String(raw.contoh).trim() : '',
      terkait: terkait
    };
  }

  function pickKondef(data) {
    if (!data || typeof data !== 'object') return null;
    return normalizeKondef(data.kondef || null);
  }

  function renderKondef(kondef) {
    if (!kondef) return '';
    var relatedHtml = '';
    if (Array.isArray(kondef.terkait) && kondef.terkait.length) {
      relatedHtml = '<div class="kondef-related">' + kondef.terkait.map(function (item) {
        return '<div class="kondef-related-item">' +
          (item.istilah ? '<div class="kondef-related-title">' + escapeHtml(item.istilah) + '</div>' : '') +
          '<p class="kondef-related-def">' + escapeHtml(item.definisi) + '</p>' +
          (item.contoh ? '<p class="kondef-related-example">Contoh: ' + escapeHtml(item.contoh) + '</p>' : '') +
        '</div>';
      }).join('') + '</div>';
    }
    return '<div class="kondef-card">' +
      '<div class="kondef-label">Konsep &amp; Definisi</div>' +
      (kondef.istilah ? '<div class="kondef-title">' + escapeHtml(kondef.istilah) + '</div>' : '') +
      '<p class="kondef-def">' + escapeHtml(kondef.definisi) + '</p>' +
      (kondef.contoh ? '<p class="kondef-example"><strong>Contoh mudah:</strong> ' + escapeHtml(kondef.contoh) + '</p>' : '') +
      relatedHtml +
    '</div>';
  }

  function idNumber(value, maxDecimals) {
    try {
      return Number(value).toLocaleString('id-ID', {
        minimumFractionDigits: 0,
        maximumFractionDigits: maxDecimals
      });
    } catch (error) {
      return String(value);
    }
  }

  function formatReplyDecimals(text) {
    if (!text) return '';
    return String(text).replace(/(^|[^\w.,])(-?\d+)([.,])(\d+)(?=$|[^\w.,])/g, function (match, prefix, intPart, sep, frac) {
      if (sep === ',') {
        if (frac.length <= 2) return prefix + intPart + ',' + frac;
        var n1 = Number(intPart + '.' + frac);
        if (!isFinite(n1)) return match;
        return prefix + idNumber(n1, 2);
      }
      if (frac.length >= 4) {
        var n2 = Number(intPart + '.' + frac);
        if (!isFinite(n2)) return match;
        return prefix + idNumber(n2, 2);
      }
      if (frac.length <= 2) {
        return prefix + intPart + ',' + frac;
      }
      if (/^-?0$/.test(intPart)) {
        var n3 = Number(intPart + '.' + frac);
        if (!isFinite(n3)) return match;
        return prefix + idNumber(n3, 2);
      }
      return match;
    });
  }

  function formatChartFull(value) {
    if (Math.abs(value - Math.round(value)) < 1e-9) {
      return idNumber(value, 0);
    }
    return idNumber(value, 2);
  }

  function formatChartAxis(value, range) {
    if (Math.abs(value) >= 1000) {
      return idNumber(value, 0);
    }
    var step = range / 2;
    var decimals = step >= 10 ? 0 : (step >= 1 ? 1 : 2);
    try {
      return value.toLocaleString('id-ID', {
        minimumFractionDigits: 0,
        maximumFractionDigits: decimals
      });
    } catch (error) {
      return value.toFixed(decimals);
    }
  }

  function renderChart(chart) {
    if (!chart || !chart.labels || chart.labels.length < 2 || !chart.series || !chart.series.length) return '';
    chartCounter += 1;
    var uid = 'sistaChart' + chartCounter;
    var compact = typeof window !== 'undefined' && window.innerWidth <= 640;
    var multi = chart.series.length > 1;
    var W = compact ? 330 : 460;
    var H = compact
      ? (multi && chart.series.length >= 3 ? 300 : (multi ? 236 : 214))
      : (multi && chart.series.length >= 3 ? 300 : (multi ? 250 : 232));
    var padL = compact ? 46 : 50;
    var padR = 14;
    var padT = 26;
    var padB = 32;
    var plotW = W - padL - padR;
    var plotH = H - padT - padB;
    var bottomY = padT + plotH;
    var count = chart.labels.length;
    var showAllLabels = !multi || (count * chart.series.length <= 26);

    var allValues = [];
    chart.series.forEach(function (item) {
      item.values.forEach(function (value) {
        if (value !== null && isFinite(value)) allValues.push(value);
      });
    });
    if (!allValues.length) return '';
    var minValue = Math.min.apply(null, allValues);
    var maxValue = Math.max.apply(null, allValues);
    var range = maxValue - minValue;
    if (range === 0) range = Math.max(Math.abs(maxValue) * 0.1, 1);
    var padding = range * 0.18;
    var yMin = minValue - padding;
    var yMax = maxValue + padding;
    if (minValue >= 0 && yMin < 0) yMin = 0;
    if (yMax <= yMin) yMax = yMin + 1;
    var span = yMax - yMin;

    function xAt(index) {
      return padL + (index / (count - 1)) * plotW;
    }
    function yAt(value) {
      return padT + ((yMax - value) / span) * plotH;
    }

    var highlightMap = {};
    chart.highlightIndexes.forEach(function (index) { highlightMap[index] = true; });

    var ticks = [yMax, (yMax + yMin) / 2, yMin];
    var gridHtml = ticks.map(function (tick) {
      var y = yAt(tick);
      return '<line class="chart-grid" x1="' + padL + '" y1="' + y.toFixed(2) + '" x2="' + (W - padR) + '" y2="' + y.toFixed(2) + '"/>' +
        '<text class="chart-axis-text chart-axis-y" x="' + (padL - 8) + '" y="' + (y + 3.4).toFixed(2) + '" text-anchor="end">' +
        escapeHtml(formatChartAxis(tick, range)) + '</text>';
    }).join('');

    var bandHtml = chart.highlightIndexes.map(function (index) {
      var x = xAt(index);
      var bandWidth = Math.min(30, Math.max(18, plotW / count - 4));
      return '<rect class="chart-band" x="' + (x - bandWidth / 2).toFixed(2) + '" y="' + padT + '" width="' + bandWidth.toFixed(2) + '" height="' + plotH + '" rx="10"/>' +
        '<line class="chart-guide" x1="' + x.toFixed(2) + '" y1="' + padT + '" x2="' + x.toFixed(2) + '" y2="' + bottomY + '"/>';
    }).join('');

    var xLabelsHtml = chart.labels.map(function (label, index) {
      return '<text class="chart-axis-text chart-year' + (highlightMap[index] ? ' is-highlight' : '') +
        '" x="' + xAt(index).toFixed(2) + '" y="' + (H - 9) + '" text-anchor="middle">' + escapeHtml(label) + '</text>';
    }).join('');

    var seriesHtml = '';
    var labelItems = [];
    chart.series.forEach(function (item, seriesIndex) {
      var color = multi ? CHART_COLORS[seriesIndex % CHART_COLORS.length] : '';
      var style = color ? ' style="--series-color:' + color + '"' : '';
      var points = [];
      var lineParts = [];
      var started = false;
      for (var i = 0; i < count; i++) {
        var value = item.values[i];
        if (value === null || !isFinite(value)) {
          started = false;
          continue;
        }
        var x = xAt(i);
        var y = yAt(value);
        points.push({ index: i, x: x, y: y, value: value });
        lineParts.push((started ? 'L' : 'M') + x.toFixed(2) + ' ' + y.toFixed(2));
        started = true;
      }
      if (!points.length) return;
      var linePath = lineParts.join(' ');
      var seriesInner = '';
      var showArea = !multi && points.length === count;
      if (showArea) {
        var areaPath = linePath +
          ' L' + points[points.length - 1].x.toFixed(2) + ' ' + bottomY.toFixed(2) +
          ' L' + points[0].x.toFixed(2) + ' ' + bottomY.toFixed(2) + ' Z';
        seriesInner += '<path class="chart-area" d="' + areaPath + '" fill="url(#' + uid + 'Fill)"/>';
      }
      seriesInner += '<path class="chart-line" pathLength="1" d="' + linePath + '"/>';

      var pointsHtml = points.map(function (point) {
        var isHighlight = !!highlightMap[point.index];
        var delay = 360 + point.index * (multi ? 40 : 70) + seriesIndex * 35;
        var fullValue = formatChartFull(point.value);
        var title = (item.name ? item.name + ', ' : '') + chart.labels[point.index] + ': ' + fullValue +
          (chart.unit ? ' ' + chart.unit : '');
        if (!isHighlight) {
          if (showAllLabels) {
            labelItems.push({
              kind: 'label',
              seriesIndex: seriesIndex,
              point: point,
              text: fullValue,
              delay: delay,
              color: color,
              labelAbove: !(multi && seriesIndex % 2 === 1),
              priority: 1
            });
          }
          return '<g class="chart-point-group" style="animation-delay:' + delay + 'ms">' +
            '<circle class="chart-point" cx="' + point.x.toFixed(2) + '" cy="' + point.y.toFixed(2) + '" r="' + (multi ? 3.3 : 3.7) + '">' +
            '<title>' + escapeHtml(title) + '</title></circle></g>';
        }
        var showTag = !multi || chart.series.length <= 4;
        if (showTag) {
          labelItems.push({
            kind: 'tag',
            seriesIndex: seriesIndex,
            point: point,
            text: fullValue,
            delay: delay + 170,
            color: color,
            labelAbove: true,
            priority: 0
          });
        }
        return '<g class="chart-point-group is-highlight" style="animation-delay:' + delay + 'ms">' +
          (multi ? '' : '<circle class="chart-halo" cx="' + point.x.toFixed(2) + '" cy="' + point.y.toFixed(2) + '" r="9"/>') +
          '<circle class="chart-point is-highlight" cx="' + point.x.toFixed(2) + '" cy="' + point.y.toFixed(2) + '" r="' + (multi ? 4.8 : 5.2) + '">' +
          '<title>' + escapeHtml(title) + '</title></circle></g>';
      }).join('');

      seriesHtml += '<g class="chart-series"' + style + '>' + seriesInner + pointsHtml + '</g>';
    });

    var placedBoxes = [];
    function boxesOverlap(a, b, pad) {
      return a.x < b.x + b.w + pad && a.x + a.w + pad > b.x && a.y < b.y + b.h + pad && a.y + a.h + pad > b.y;
    }
    function boxFits(box, pad) {
      if (box.x < 2 || box.y < 2 || box.x + box.w > W - 2 || box.y + box.h > H - 22) return false;
      for (var bi = 0; bi < placedBoxes.length; bi++) {
        if (boxesOverlap(box, placedBoxes[bi], pad)) return false;
      }
      return true;
    }
    labelItems.sort(function (a, b) {
      if (a.priority !== b.priority) return a.priority - b.priority;
      if (a.point.y !== b.point.y) return a.point.y - b.point.y;
      if (a.point.x !== b.point.x) return a.point.x - b.point.x;
      return a.seriesIndex - b.seriesIndex;
    });
    var labelsHtml = '';
    labelItems.forEach(function (item) {
      var isTag = item.kind === 'tag';
      var h = isTag ? 21 : 16;
      var w = isTag ? Math.max(36, item.text.length * 6.4 + 16) : (item.text.length * 5.25 + 4);
      var minCx = padL - 4 + w / 2;
      var maxCx = W - 2 - w / 2;
      var minCy = 2 + h / 2;
      var maxCy = H - 22 - h / 2;
      var baseCx = Math.min(Math.max(item.point.x, minCx), maxCx);
      var candidates = [];
      var seen = {};
      function addCandidate(cx, cy) {
        cx = Math.min(Math.max(cx, minCx), maxCx);
        cy = Math.min(Math.max(cy, minCy), maxCy);
        var key = cx.toFixed(1) + '|' + cy.toFixed(1);
        if (seen[key]) return;
        seen[key] = true;
        candidates.push({ cx: cx, cy: cy });
      }
      var levels = isTag ? 9 : 15;
      for (var k = 0; k < levels; k++) {
        var aboveDist = isTag ? (15 + k * 23) : (11 + k * 15);
        var belowDist = isTag ? (23 + k * 23) : (13 + k * 15);
        if (item.labelAbove !== false) {
          addCandidate(baseCx, item.point.y - aboveDist);
          addCandidate(baseCx, item.point.y + belowDist);
        } else {
          addCandidate(baseCx, item.point.y + belowDist);
          addCandidate(baseCx, item.point.y - aboveDist);
        }
      }
      var chosen = null;
      for (var ci = 0; ci < candidates.length; ci++) {
        var c = candidates[ci];
        var box = { x: c.cx - w / 2, y: c.cy - h / 2, w: w, h: h };
        if (boxFits(box, isTag ? 1.5 : 1)) {
          chosen = c;
          break;
        }
      }
      if (!chosen) {
        var shifts = [-w * 0.55, w * 0.55, -w * 0.95, w * 0.95];
        for (var si = 0; si < shifts.length && !chosen; si++) {
          var cx2 = Math.min(Math.max(baseCx + shifts[si], minCx), maxCx);
          for (var yi = 0; yi < 24 && !chosen; yi++) {
            var cy2 = item.point.y + (yi % 2 === 0 ? -1 : 1) * ((isTag ? 15 : 11) + Math.floor(yi / 2) * (isTag ? 23 : 15));
            cy2 = Math.min(Math.max(cy2, minCy), maxCy);
            var box2 = { x: cx2 - w / 2, y: cy2 - h / 2, w: w, h: h };
            if (boxFits(box2, 1)) {
              chosen = { cx: cx2, cy: cy2 };
              break;
            }
          }
        }
      }
      if (!chosen) {
        chosen = {
          cx: baseCx,
          cy: Math.min(Math.max(item.point.y - (isTag ? 15 : 11), minCy), maxCy)
        };
      }
      placedBoxes.push({ x: chosen.cx - w / 2, y: chosen.cy - h / 2, w: w, h: h });
      var colorStyle = item.color ? ' --series-color:' + item.color + ';' : '';
      var leader = '';
      var offsetDist = Math.abs(chosen.cy - item.point.y);
      if (offsetDist > (isTag ? 17 : 13) || Math.abs(chosen.cx - item.point.x) > 2) {
        leader = '<line class="chart-label-leader" x1="' + item.point.x.toFixed(2) + '" y1="' + item.point.y.toFixed(2) +
          '" x2="' + chosen.cx.toFixed(2) + '" y2="' + chosen.cy.toFixed(2) + '"/>';
      }
      if (isTag) {
        labelsHtml += '<g class="chart-value-tag" style="animation-delay:' + item.delay + 'ms;' + colorStyle + '">' + leader +
          '<rect class="chart-value-bg" x="' + (chosen.cx - w / 2).toFixed(2) + '" y="' + (chosen.cy - h / 2).toFixed(2) +
          '" width="' + w.toFixed(2) + '" height="21" rx="10.5"/>' +
          '<text class="chart-value-text" x="' + chosen.cx.toFixed(2) + '" y="' + (chosen.cy + 3.6).toFixed(2) +
          '" text-anchor="middle">' + escapeHtml(item.text) + '</text></g>';
      } else {
        labelsHtml += '<g class="chart-label-group" style="' + colorStyle + '">' + leader +
          '<text class="chart-point-label" x="' + chosen.cx.toFixed(2) + '" y="' + (chosen.cy + 3.3).toFixed(2) +
          '" text-anchor="middle">' + escapeHtml(item.text) + '</text></g>';
      }
    });

    var legendHtml = '';
    if (!multi) {
      var highlightText = chart.highlightLabel || chart.highlightIndexes.map(function (index) {
        return chart.labels[index];
      }).join(', ');
      if (highlightText) {
        legendHtml += '<span class="chart-legend-item is-highlight"><i aria-hidden="true"></i>' +
          escapeHtml(highlightText) + ' (ditanyakan)</span>';
      }
      legendHtml += '<span class="chart-legend-item"><i aria-hidden="true"></i>' +
        (chart.axis === 'month' ? 'Bulan lain' : 'Tahun lain') + '</span>';
    } else {
      chart.series.forEach(function (item, index) {
        var color = CHART_COLORS[index % CHART_COLORS.length];
        legendHtml += '<span class="chart-legend-item"><i aria-hidden="true" style="background-color:' + color + '"></i>' +
          escapeHtml(item.name || 'Seri ' + (index + 1)) + '</span>';
      });
      if (chart.highlightLabel && chart.highlightIndexes.length) {
        legendHtml += '<span class="chart-legend-note">Sorotan: ' + escapeHtml(chart.highlightLabel) + '</span>';
      }
    }

    var comparisonHtml = '';
    if (Array.isArray(chart.comparison) && chart.comparison.length) {
      var focusLabels = {};
      var focusMonths = {};
      chart.highlightIndexes.forEach(function (index) {
        focusLabels[chart.labels[index]] = true;
        focusMonths[index + 1] = true;
      });
      chart.comparison.forEach(function (entry) {
        var rows = entry.rows || [];
        var isMonthly = !!entry.monthly || rows.some(function (row) { return row.bulan !== null; });
        var chosen = isMonthly
          ? rows.filter(function (row) { return row.bulan !== null && focusMonths[row.bulan]; })
          : rows.filter(function (row) { return focusLabels[String(row.year)]; });
        if (!chosen.length) chosen = rows.slice(-1);
        chosen.slice(0, 2).forEach(function (row) {
          var parts = [];
          if (row.banggai !== null) parts.push('Banggai ' + formatChartFull(row.banggai));
          if (row.sulawesi_tengah !== null) parts.push('Sulteng ' + formatChartFull(row.sulawesi_tengah));
          var note = '';
          if (entry.additive && row.share_percent !== null) {
            note = 'Kontribusi terhadap Sulteng ' + idNumber(row.share_percent, 2) + '%';
          } else if (row.difference !== null) {
            note = 'Selisih ' + (row.difference > 0 ? '+' : '') + idNumber(row.difference, 2) + (entry.unit ? ' ' + entry.unit : '');
          }
          var periodLabel = row.period || (row.bulan ? 'Bulan ' + row.bulan + ' ' + row.year : String(row.year));
          comparisonHtml += '<div class="chart-comparison-note">' +
            '<span class="chart-comparison-label">' + escapeHtml(entry.indicator || 'Perbandingan') + ' ' + escapeHtml(periodLabel) + '</span>' +
            '<span class="chart-comparison-text">' + escapeHtml(parts.join(' · ')) + (note ? ' · ' + escapeHtml(note) : '') + '</span>' +
          '</div>';
        });
      });
    }

    var rangeLabel = chart.axis === 'month'
      ? 'bulan ' + chart.labels[0] + ' sampai ' + chart.labels[count - 1]
      : 'tahun ' + chart.labels[0] + ' sampai ' + chart.labels[count - 1];
    var ariaLabel = 'Grafik garis ' + chart.title + ', ' + rangeLabel;
    if (chart.highlightIndexes.length) {
      ariaLabel += ', menyorot ' + (chart.highlightLabel || chart.highlightIndexes.map(function (index) {
        return chart.labels[index];
      }).join(', '));
    }

    return '<div class="chart-card">' +
      '<div class="chart-head">' +
        '<div class="chart-title">' + escapeHtml(chart.title) + '</div>' +
        (chart.unit ? '<div class="chart-unit">' + escapeHtml(chart.unit) + '</div>' : '') +
      '</div>' +
      '<svg class="chart-svg" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + escapeHtml(ariaLabel) + '" focusable="false">' +
        '<defs><linearGradient id="' + uid + 'Fill" x1="0" y1="0" x2="0" y2="1">' +
          '<stop class="chart-stop-top" offset="0%"/><stop class="chart-stop-bottom" offset="100%"/>' +
        '</linearGradient></defs>' +
        gridHtml +
        bandHtml +
        seriesHtml +
        labelsHtml +
        xLabelsHtml +
      '</svg>' +
      '<div class="chart-legend">' + legendHtml + '</div>' +
      comparisonHtml +
    '</div>';
  }

  function hasUserMessages(session) {
    if (!session || !Array.isArray(session.messages)) return false;
    for (var i = 0; i < session.messages.length; i++) {
      if (session.messages[i] && session.messages[i].role === 'user') return true;
    }
    return false;
  }

  function loadStore() {
    try {
      var raw = localStorage.getItem(storageKey);
      if (!raw) return null;
      var data = JSON.parse(raw);
      if (!data || !Array.isArray(data.sessions)) return null;
      return data;
    } catch (error) {
      return null;
    }
  }

  function isUnavailableReply(text) {
    var value = String(text || '').trim();
    if (!value) return false;
    var head = value.slice(0, 320);
    var patterns = [
      /\bdata(?:\s+(?:tersebut|yang\s+(?:anda\s+)?(?:tanyakan|diminta|cari|dicari)|yang\s+dimaksud))?\s+(?:masih\s+)?(?:belum|tidak)\s+(?:tersedia|ada|ditemukan|tercatat|tersimpan|dipublikasikan)\b/iu,
      /\b(?:belum|tidak)\s+(?:ada\s+)?data\b/iu,
      /\b(?:belum|tidak)\s+tersedia\b/iu,
      /\binformasi(?:\s+tersebut)?\s+(?:belum|tidak)\s+(?:tersedia|ada|ditemukan)\b/iu,
      /\b(?:belum|tidak)\s+(?:memiliki|punya|menyediakan)\s+data\b/iu,
      /\b(?:not|no)\s+(?:data\s+)?available\b/iu,
      /\bdata\s+(?:not|isn't|is\s+not)\s+available\b/iu
    ];
    for (var i = 0; i < patterns.length; i++) {
      if (patterns[i].test(head)) return true;
    }
    return false;
  }

  function trimUnavailableReply(text) {
    var value = String(text || '').trim();
    if (!value || !isUnavailableReply(value)) return value;
    var paragraphs = value.split(/\n\s*\n/);
    var focus = '';
    for (var p = 0; p < paragraphs.length; p++) {
      var candidate = paragraphs[p].trim();
      if (candidate && isUnavailableReply(candidate)) {
        focus = candidate;
        break;
      }
    }
    if (!focus) focus = (paragraphs[0] || value).trim();
    var normalized = focus.replace(/([.!?])\s+/g, '$1\n');
    var sentences = normalized.split('\n').map(function (part) { return part.trim(); }).filter(Boolean);
    if (!sentences.length) return focus;
    var unavailableIndex = 0;
    for (var i = 0; i < sentences.length; i++) {
      if (isUnavailableReply(sentences[i])) {
        unavailableIndex = i;
        break;
      }
    }
    var polite = /^(?:Silakan|Silahkan|Anda\s+(?:bisa|dapat|boleh)|Mohon|Kunjungi|Cek|Hubungi|Terima\s+kasih|Semoga)\b/iu;
    var kept = [];
    for (var j = 0; j < sentences.length; j++) {
      var sentence = sentences[j];
      if (j <= unavailableIndex) {
        var parts = sentence.split(/,\s*(?:namun|tetapi|akan\s+tetapi|sedangkan)\b/iu);
        if (parts.length > 1) {
          sentence = parts[0].replace(/[\s,;]+$/u, '');
          if (!/[.!?]$/u.test(sentence)) sentence += '.';
        }
        kept.push(sentence);
        continue;
      }
      var isPolite = polite.test(sentence) || /bps\.go\.id/i.test(sentence);
      if (isUnavailableReply(sentence) || isPolite) {
        kept.push(sentence);
        continue;
      }
      break;
    }
    return kept.join(' ').trim();
  }

  function normalizeStore(data) {
    var sessions = data.sessions.filter(function (session) {
      return session && typeof session === 'object';
    }).map(function (session) {
      var messages = Array.isArray(session.messages) ? session.messages : [];
      messages = messages.filter(function (message) {
        return message && message.content && (message.role === 'user' || message.role === 'bot');
      }).map(function (message) {
        var unavailable = message.role === 'bot' && isUnavailableReply(message.content);
        return {
          role: message.role,
          content: unavailable ? trimUnavailableReply(String(message.content)) : String(message.content),
          sources: unavailable ? [] : (Array.isArray(message.sources) ? message.sources : []),
          chart: unavailable ? null : normalizeChart(message.chart),
          kondef: unavailable ? null : normalizeKondef(message.kondef),
          at: Number(message.at) || now()
        };
      });
      var firstUser = null;
      for (var i = 0; i < messages.length; i++) {
        if (messages[i].role === 'user') {
          firstUser = messages[i];
          break;
        }
      }
      return {
        id: String(session.id || uid()),
        title: firstUser ? titleFrom(firstUser.content) : 'Percakapan baru',
        createdAt: Number(session.createdAt) || now(),
        updatedAt: Number(session.updatedAt) || now(),
        messages: messages
      };
    });
var cutoff = now() - historyTtlMs;
    return {
      activeId: data.activeId ? String(data.activeId) : '',
      sessions: sessions.filter(function (session) {
        return session.updatedAt >= cutoff;
      })
    };
  }

  function saveStore() {
    try {
      var cutoff = now() - historyTtlMs;
      state.store.sessions = state.store.sessions.filter(function (session) {
        return session.updatedAt >= cutoff;
      });
      state.store.sessions.forEach(function (session) {
        if (session.messages.length > 120) {
          session.messages = session.messages.slice(-120);
        }
      });
      state.store.sessions.sort(function (a, b) {
        return b.updatedAt - a.updatedAt;
      });
      if (state.store.sessions.length > 30) {
state.store.sessions = state.store.sessions.slice(0, 30);
      }
      if (!getActive() && state.store.sessions.length) {
        state.store.activeId = state.store.sessions[0].id;
      }
      localStorage.setItem(storageKey, JSON.stringify(state.store));
    } catch (error) {
    }
  }

  function newSession() {
    var session = {
      id: uid(),
      title: 'Percakapan baru',
      createdAt: now(),
      updatedAt: now(),
      messages: []
    };
    if (greeting) {
      session.messages.push({ role: 'bot', content: greeting, sources: [], chart: null, kondef: null, at: now() });
    }
    state.store.sessions.unshift(session);
    state.store.activeId = session.id;
    saveStore();
    return session;
  }

  function getActive() {
    var activeId = state.store.activeId;
    for (var i = 0; i < state.store.sessions.length; i++) {
      if (state.store.sessions[i].id === activeId) return state.store.sessions[i];
    }
    return null;
  }

  function findSession(id) {
    for (var i = 0; i < state.store.sessions.length; i++) {
      if (state.store.sessions[i].id === id) return state.store.sessions[i];
    }
    return null;
  }

  function recentUserSession() {
    var sessions = state.store.sessions.filter(hasUserMessages).sort(function (a, b) {
      return b.updatedAt - a.updatedAt;
    });
    return sessions[0] || null;
  }

  function sessionForMessage() {
    var active = getActive();
    var inChat = !chatView.hidden;
    if (!active) return newSession();
    if (!inChat && hasUserMessages(active)) return newSession();
    return active;
  }

  function migrateLegacy() {
    var keys = ['sapa-bps-history-v2', 'sapa-bps-history-v1'];
    for (var i = 0; i < keys.length; i++) {
      try {
        var raw = localStorage.getItem(keys[i]);
        if (!raw) continue;
        var data = JSON.parse(raw);
        var items = data && Array.isArray(data.history) ? data.history : [];
        var messages = items.map(function (item) {
          return {
            role: item && item.role === 'bot' ? 'bot' : 'user',
            content: item && item.content ? String(item.content) : '',
            sources: item && Array.isArray(item.sources) ? item.sources : [],
            at: now()
          };
        }).filter(function (item) {
          return item.content;
        });
        if (!messages.length) continue;
        var firstUser = null;
        for (var j = 0; j < messages.length; j++) {
          if (messages[j].role === 'user') {
            firstUser = messages[j];
            break;
          }
        }
        var session = {
          id: data && data.sessionId ? String(data.sessionId) : uid(),
          title: firstUser ? titleFrom(firstUser.content) : 'Percakapan sebelumnya',
          createdAt: now(),
          updatedAt: now(),
          messages: messages
        };
        state.store.sessions.push(session);
        state.store.activeId = session.id;
        saveStore();
        break;
      } catch (error) {
      }
    }
  }

  function initStore() {
    var loaded = loadStore();
    if (loaded) {
      state.store = normalizeStore(loaded);
    } else {
      state.store = { activeId: '', sessions: [] };
      migrateLegacy();
    }
    if (!state.store.sessions.length) newSession();
    if (!getActive()) state.store.activeId = state.store.sessions[0].id;
    saveStore();
  }

  function renderQuickPrompts() {
    if (!quickGrid) return;
    quickGrid.innerHTML = '';
    quickPrompts.forEach(function (item) {
      var button = document.createElement('button');
      button.type = 'button';
      button.className = 'quick-card';
      button.setAttribute('aria-label', item.prompt);
      button.innerHTML =
        '<span class="quick-icon" aria-hidden="true">' + (ICONS[item.icon] || ICONS.chart) + '</span>' +
        '<span class="quick-copy"><strong>' + escapeHtml(item.label) + '</strong></span>' +
        '<span class="quick-arrow" aria-hidden="true">' + ICONS.arrow + '</span>';
      button.addEventListener('click', function () {
        send(item.prompt);
      });
      quickGrid.appendChild(button);
    });
  }

  function renderResume() {
    if (!resumeCard) return;
    var session = recentUserSession();
    if (!session) {
      resumeCard.hidden = true;
      return;
    }
    resumeCard.hidden = false;
    if (resumeTitle) resumeTitle.textContent = session.title;
    if (resumeTime) resumeTime.textContent = relativeTime(session.updatedAt);
  }

  function renderHistoryInto(container) {
    if (!container) return;
    container.innerHTML = '';
    var sessions = state.store.sessions.filter(hasUserMessages).sort(function (a, b) {
      return b.updatedAt - a.updatedAt;
    });
    if (!sessions.length) {
      var empty = document.createElement('div');
      empty.className = 'history-empty';
      empty.innerHTML =
        '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
        '<path d="M21 12a8.5 8.5 0 0 1-8.5 8.5c-1.4 0-2.7-.3-3.9-.9L3 21l1.4-5.1A8.5 8.5 0 1 1 21 12Z"/>' +
        '<path d="M8.5 12h.01M12.5 12h.01M16.5 12h.01"/></svg>' +
        '<span>Belum ada riwayat percakapan.<small>Mulai percakapan baru untuk menyimpannya di sini.</small></span>';
      container.appendChild(empty);
      return;
    }
    sessions.forEach(function (session) {
      var item = document.createElement('div');
      item.className = 'history-item' + (session.id === state.store.activeId ? ' is-active' : '');
      var main = document.createElement('button');
      main.type = 'button';
      main.className = 'h-main';
      main.setAttribute('aria-label', 'Buka percakapan: ' + (session.title || 'Percakapan baru'));
      main.setAttribute('title', session.title || '');

      var titleEl = document.createElement('strong');
      titleEl.className = 'h-title';
      titleEl.textContent = session.title || 'Percakapan baru';

      var previewEl = document.createElement('small');
      previewEl.className = 'h-preview';
      previewEl.textContent = truncate(stripText(previewText(session)), 70);

      var timeEl = document.createElement('span');
      timeEl.className = 'h-time';
      timeEl.textContent = relativeTime(session.updatedAt);

      main.appendChild(titleEl);
      main.appendChild(previewEl);
      main.appendChild(timeEl);
      main.addEventListener('click', function () {
        openSession(session.id);
      });
      var remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'h-del';
      remove.setAttribute('aria-label', 'Hapus percakapan ' + (session.title || ''));
      remove.title = 'Hapus percakapan';
      remove.innerHTML = ICONS.trash;
      remove.addEventListener('click', function (event) {
        event.stopPropagation();
        removeSession(session.id);
      });
      item.appendChild(main);
      item.appendChild(remove);
      container.appendChild(item);
    });
  }

  function renderHistory() {
    renderHistoryInto(historyList);
    renderHistoryInto(desktopHistoryList);
  }

  function previewText(session) {
    var messages = session.messages || [];
    for (var i = messages.length - 1; i >= 0; i--) {
      if (messages[i] && messages[i].content) return messages[i].content;
    }
    return 'Belum ada pesan';
  }

  function scrollBottom() {
    var scroller = chatView && !chatView.hidden ? chatView : homeView;
    if (scroller) scroller.scrollTop = scroller.scrollHeight;
  }

  function scrollMessageToTop(element, offset) {
    if (!element) return;
    var scroller = chatView && !chatView.hidden ? chatView : homeView;
    if (!scroller) return;
    var gap = typeof offset === 'number' ? offset : 10;
    var apply = function () {
      var scrollerRect = scroller.getBoundingClientRect();
      var elementRect = element.getBoundingClientRect();
      var maxScroll = Math.max(0, scroller.scrollHeight - scroller.clientHeight);
      var target = scroller.scrollTop + (elementRect.top - scrollerRect.top) - gap;
      scroller.scrollTop = Math.max(0, Math.min(maxScroll, target));
    };
    apply();
    if (typeof window.requestAnimationFrame === 'function') {
      window.requestAnimationFrame(apply);
    }
  }

  function addBotMessage(text, chart, kondef, timestamp, alignTop) {
    var wrap = document.createElement('div');
    wrap.className = 'msg msg--bot';
    var chartHtml = renderChart(normalizeChart(chart));
    var kondefHtml = renderKondef(normalizeKondef(kondef));
    wrap.innerHTML =
      '<div class="msg-avatar" aria-hidden="true">' + BOT_AVATAR + '</div>' +
      '<div class="bubble' + (chartHtml ? ' has-chart' : '') + '">' + chartHtml +
      textToHtml(formatReplyDecimals(text)) + kondefHtml +
      '<div class="msg-meta"><span>' + formatTime(timestamp) + '</span></div></div>';
    chatMessages.appendChild(wrap);
    if (alignTop) {
      scrollMessageToTop(wrap, 10);
    } else {
      scrollBottom();
    }
    return wrap;
  }

  function addUserMessage(text, timestamp) {
    var wrap = document.createElement('div');
    wrap.className = 'msg msg--user';
    wrap.innerHTML =
      '<div class="bubble">' + textToHtml(text) +
      '<div class="msg-meta"><span>' + formatTime(timestamp) + '</span>' + CHECK_SVG + '</div></div>';
    chatMessages.appendChild(wrap);
    scrollBottom();
    return wrap;
  }

  function showTyping() {
    var wrap = document.createElement('div');
    wrap.className = 'msg msg--bot typing';
    wrap.innerHTML =
      '<div class="msg-avatar" aria-hidden="true">' + BOT_AVATAR + '</div>' +
      '<div class="bubble"><span></span><span></span><span></span></div>';
    chatMessages.appendChild(wrap);
    scrollBottom();
    return wrap;
  }

  function renderMessages(session) {
    chatMessages.innerHTML = '';
    var messages = session.messages || [];
    messages.forEach(function (message) {
      if (message.role === 'user') addUserMessage(message.content, message.at);
      else addBotMessage(message.content, message.chart, message.kondef, message.at);
    });
    requestAnimationFrame(scrollBottom);
  }

  function showHome() {
    homeView.hidden = false;
    chatView.hidden = true;
    if (statusPill) statusPill.hidden = true;
    if (desktopHeading) desktopHeading.textContent = 'Beranda';
    renderResume();
    renderHistory();
    homeView.scrollTop = 0;
  }

  function showChat(session) {
    homeView.hidden = true;
    chatView.hidden = false;
    if (statusPill) statusPill.hidden = false;
    if (desktopHeading) desktopHeading.textContent = session.title || 'Percakapan';
    renderMessages(session);
    requestAnimationFrame(scrollBottom);
  }

  function openHistory() {
    renderHistory();
    if (historyOverlay) historyOverlay.hidden = false;
  }

  function closeHistory() {
    if (historyOverlay) historyOverlay.hidden = true;
  }

  function openSettings() {
    if (themeToggle) {
      themeToggle.checked = document.body.getAttribute('data-theme') === 'dark';
    }
    if (settingsOverlay) settingsOverlay.hidden = false;
  }

  function closeSettings() {
    if (settingsOverlay) settingsOverlay.hidden = true;
  }

  function startNewChat() {
    var active = getActive();
    if (active && !hasUserMessages(active)) {
      active.messages = greeting ? [{ role: 'bot', content: greeting, sources: [], chart: null, kondef: null, at: now() }] : [];
      active.title = 'Percakapan baru';
      active.updatedAt = now();
    } else {
      newSession();
    }
    saveStore();
    if (chatInput) {
      chatInput.value = '';
      autoGrow();
    }
    showHome();
    closeHistory();
    closeSettings();
    toast('Percakapan baru dimulai');
  }

  function openSession(id) {
    var session = findSession(id);
    if (!session) return;
    state.store.activeId = session.id;
    saveStore();
    showChat(session);
    closeHistory();
    renderHistory();
  }

  function resumeLast() {
    var session = recentUserSession();
    if (!session) {
      toast('Belum ada percakapan untuk dilanjutkan.');
      return;
    }
    openSession(session.id);
  }

  function removeSession(id) {
    var wasActive = state.store.activeId === id;
    state.store.sessions = state.store.sessions.filter(function (session) {
      return session.id !== id;
    });
    if (wasActive) {
      if (state.store.sessions.length) {
        state.store.activeId = state.store.sessions[0].id;
      } else {
        newSession();
      }
      saveStore();
      showHome();
    } else {
      saveStore();
      renderHistory();
      renderResume();
    }
    toast('Percakapan dihapus');
  }

  function clearAllHistory() {
    if (!window.confirm('Hapus semua riwayat percakapan? Tindakan ini tidak bisa dibatalkan.')) return;
    state.store = { activeId: '', sessions: [] };
    try {
      localStorage.removeItem(storageKey);
      localStorage.removeItem('sapa-bps-history-v2');
      localStorage.removeItem('sapa-bps-history-v1');
    } catch (error) {
    }
    newSession();
    saveStore();
    showHome();
    closeHistory();
    closeSettings();
    toast('Semua riwayat dihapus');
  }

  function setBusy(busy) {
    state.busy = !!busy;
    if (sendBtn) sendBtn.disabled = state.busy;
  }

  function autoGrow() {
    if (!chatInput) return;
    chatInput.style.height = 'auto';
    chatInput.style.height = Math.min(chatInput.scrollHeight, 120) + 'px';
  }

  function send(text) {
    var message = String(text || '').trim();
    if (!message || state.busy) return;

    var wasChat = !chatView.hidden;
    var session = sessionForMessage();
    if (!wasChat) showChat(session);

    var timestamp = now();
    session.messages.push({ role: 'user', content: message, at: timestamp });
    if (!session.title || session.title === 'Percakapan baru') {
      session.title = titleFrom(message);
    }
    session.updatedAt = timestamp;
    if (desktopHeading) desktopHeading.textContent = session.title || 'Percakapan';
    saveStore();
    addUserMessage(message, timestamp);

    if (chatInput) {
      chatInput.value = '';
      autoGrow();
    }
    renderResume();
    renderHistory();
    setBusy(true);
    var typing = showTyping();

    if (!webhookUrl) {
      typing.remove();
      addBotMessage('Alamat webhook n8n belum diatur. Isi `webhookUrl` di `assets/js/config.js`.', null, null, now(), true);
      setBusy(false);
      return;
    }

    var controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    var timer = setTimeout(function () {
      if (controller) controller.abort();
    }, timeoutMs);
    var recentHistory = session.messages.slice(-20).map(function (item) {
      return { role: item.role, content: item.content };
    });

    fetch(webhookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
      body: JSON.stringify({
        message: message,
        sessionId: session.id,
        history: recentHistory,
        source: 'web'
      }),
      signal: controller ? controller.signal : undefined
    })
.then(function (response) {
        if (response.ok) return response.json();
        return response.json().catch(function () {
          return null;
        }).then(function (data) {
          var errorReply = pickReply(data);
          if (errorReply) {
            var err = new Error('HTTP ' + response.status);
            err.reply = errorReply;
            err.sources = normalizeSources(pickSources(data));
            throw err;
          }
          throw new Error('HTTP ' + response.status);
        });
      })
      .then(function (data) {
        typing.remove();
        var reply = pickReply(data);
        if (!reply) reply = 'Maaf, saya belum bisa memproses jawaban saat ini. Silakan coba lagi.';
        var unavailable = isUnavailableReply(reply);
        if (unavailable) reply = trimUnavailableReply(reply);
        var sources = unavailable ? [] : normalizeSources(pickSources(data));
        var chart = unavailable ? null : pickChart(data);
        var kondef = unavailable ? null : pickKondef(data);
        var botTimestamp = now();
        var target = findSession(session.id);
        if (target) {
          target.messages.push({ role: 'bot', content: reply, sources: sources, chart: chart, kondef: kondef, at: botTimestamp });
          target.updatedAt = botTimestamp;
          saveStore();
        }
        var active = getActive();
        if (active && active.id === session.id && !chatView.hidden) {
          addBotMessage(reply, chart, kondef, botTimestamp, true);
        }
        renderResume();
        renderHistory();
      })
.catch(function (error) {
        typing.remove();
        var serverReply = error && error.reply ? String(error.reply) : '';
        var errorMessage = serverReply
          ? serverReply
          : (error && error.name === 'AbortError'
            ? 'Permintaan melebihi batas waktu. Silakan coba lagi.'
            : 'Maaf, terjadi kendala koneksi ke server. Coba lagi beberapa saat lagi.');
        var active = getActive();
        if (active && active.id === session.id && !chatView.hidden) {
          addBotMessage(errorMessage, null, null, now(), true);
        } else {
          toast(errorMessage);
        }
        if (window.console) console.error('[SISTA]', error);
      })
      .then(function () {
        clearTimeout(timer);
        setBusy(false);
        if (chatInput && !chatView.hidden) chatInput.focus({ preventScroll: true });
      });
  }

  function applyTheme(theme) {
    var next = theme === 'dark' ? 'dark' : 'light';
    document.body.setAttribute('data-theme', next);
    if (themeToggle) themeToggle.checked = next === 'dark';
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', next === 'dark' ? '#17110D' : '#FF540C');
    try {
      localStorage.setItem('sista-theme', next);
    } catch (error) {
    }
  }

  function initTheme() {
    var saved = '';
    try {
      saved = localStorage.getItem('sista-theme') || '';
    } catch (error) {
    }
    applyTheme(saved === 'dark' ? 'dark' : 'light');
  }

  function toast(message) {
    if (!toastEl) return;
    toastEl.textContent = message;
    toastEl.hidden = false;
    clearTimeout(state.toastTimer);
    state.toastTimer = setTimeout(function () {
      toastEl.hidden = true;
    }, 2600);
  }

function initSpeech() {
    if (!micBtn) return;
    if (window.isSecureContext === false) {
      micBtn.classList.add('is-secure-blocked');
      micBtn.title = 'Mic hanya aktif di HTTPS atau http://localhost / http://127.0.0.1';
      micBtn.addEventListener('click', function () {
        toast('Mic hanya aktif di HTTPS atau http://localhost / http://127.0.0.1. Alamat ' + location.host + ' belum dianggap aman oleh browser.');
      });
      return;
    }
    var Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!Recognition) {
      micBtn.addEventListener('click', function () {
        toast('Browser ini belum mendukung pengenalan suara. Gunakan Chrome atau Edge terbaru.');
      });
      return;
    }
    var recognition = new Recognition();
    recognition.lang = 'id-ID';
    recognition.interimResults = true;
    recognition.continuous = false;
    recognition.maxAlternatives = 1;
    state.recognition = recognition;
    state.voiceBase = '';
    state.voiceFinal = '';
    state.voiceError = '';

    function setListening(value) {
      state.listening = value;
      micBtn.classList.toggle('is-recording', value);
      micBtn.setAttribute('aria-label', value ? 'Hentikan perekaman' : 'Tanya dengan suara');
      micBtn.setAttribute('aria-pressed', value ? 'true' : 'false');
    }

    function secureContextMessage() {
      return 'Mic memerlukan HTTPS atau localhost. Buka lewat https://... atau http://localhost/chatbot-bps/.';
    }

    recognition.onstart = function () {
      setListening(true);
      toast('Mendengarkan... Silakan bicara.');
    };
    recognition.onend = function () {
      setListening(false);
      if (!state.voiceError && state.voiceFinal) {
        toast('Suara dikenali. Periksa teks lalu kirim.');
        if (chatInput) chatInput.focus({ preventScroll: true });
      }
      state.voiceError = '';
    };
    recognition.onerror = function (event) {
      var code = event && event.error ? event.error : '';
      state.voiceError = code;
      setListening(false);
      if (code === 'aborted') return;
      if (code === 'not-allowed' || code === 'service-not-allowed') {
        toast(window.isSecureContext === false ? secureContextMessage() : 'Izin mikrofon ditolak. Aktifkan izin mikrofon di pengaturan browser.');
      } else if (code === 'audio-capture') {
        toast('Mikrofon tidak ditemukan. Pastikan perangkat mikrofon terpasang.');
      } else if (code === 'network') {
        toast('Layanan pengenalan suara tidak dapat dihubungi. Periksa koneksi internet.');
      } else if (code === 'no-speech') {
        toast('Tidak ada suara terdeteksi. Coba lagi.');
      } else {
        toast('Perekaman suara gagal. Coba lagi.');
      }
    };
    recognition.onresult = function (event) {
      var finalText = '';
      var interimText = '';
      for (var i = 0; i < event.results.length; i++) {
        var result = event.results[i];
        if (!result || !result[0]) continue;
        if (result.isFinal) {
          finalText += result[0].transcript;
        } else {
          interimText += result[0].transcript;
        }
      }
      finalText = finalText.replace(/\s+/g, ' ').trim();
      interimText = interimText.replace(/\s+/g, ' ').trim();
      state.voiceFinal = finalText;
      if (chatInput) {
        var combined = (finalText + ' ' + interimText).replace(/\s+/g, ' ').trim();
        chatInput.value = state.voiceBase
          ? state.voiceBase + (combined ? ' ' + combined : '')
          : combined;
        autoGrow();
      }
      if (finalText) {
        try {
          recognition.stop();
        } catch (error) {
        }
      }
    };

    micBtn.addEventListener('click', function () {
      if (state.listening) {
        try {
          recognition.stop();
        } catch (error) {
        }
        return;
      }
      state.voiceBase = chatInput ? chatInput.value.trim() : '';
      state.voiceFinal = '';
      state.voiceError = '';
      setListening(true);
      try {
        recognition.start();
      } catch (error) {
        setListening(false);
        if (error && error.name === 'InvalidStateError') {
          toast('Perekaman suara masih berjalan. Tunggu sebentar lalu coba lagi.');
        } else {
          toast('Perekaman suara gagal dimulai.');
        }
      }
    });
  }

  function bindEvents() {
    if (chatForm) {
      chatForm.addEventListener('submit', function (event) {
        event.preventDefault();
        send(chatInput ? chatInput.value : '');
      });
    }
    if (chatInput) {
      chatInput.addEventListener('input', autoGrow);
      chatInput.addEventListener('keydown', function (event) {
        if (event.key === 'Enter' && !event.shiftKey) {
          event.preventDefault();
          send(chatInput.value);
        }
      });
    }
    if (newChatBtn) newChatBtn.addEventListener('click', startNewChat);
    if (desktopNewChatBtn) desktopNewChatBtn.addEventListener('click', startNewChat);
    if (desktopClearAllBtn) desktopClearAllBtn.addEventListener('click', clearAllHistory);
    if (desktopSettingsBtn) desktopSettingsBtn.addEventListener('click', openSettings);
    if (historyBtn) historyBtn.addEventListener('click', openHistory);
    if (settingsBtn) settingsBtn.addEventListener('click', openSettings);
    if (historyClose) historyClose.addEventListener('click', closeHistory);
    if (drawerNewChat) drawerNewChat.addEventListener('click', startNewChat);
    if (clearAllBtn) clearAllBtn.addEventListener('click', clearAllHistory);
    if (settingsClose) settingsClose.addEventListener('click', closeSettings);
    if (clearHistoryBtn) clearHistoryBtn.addEventListener('click', clearAllHistory);
    if (themeToggle) {
      themeToggle.addEventListener('change', function () {
        applyTheme(themeToggle.checked ? 'dark' : 'light');
      });
    }
    if (resumeBtn) resumeBtn.addEventListener('click', resumeLast);
    if (historyOverlay) {
      historyOverlay.addEventListener('click', function (event) {
        if (event.target === historyOverlay) closeHistory();
      });
    }
    if (settingsOverlay) {
      settingsOverlay.addEventListener('click', function (event) {
        if (event.target === settingsOverlay) closeSettings();
      });
    }
    document.addEventListener('keydown', function (event) {
      if (event.key !== 'Escape') return;
      if (historyOverlay && !historyOverlay.hidden) closeHistory();
      if (settingsOverlay && !settingsOverlay.hidden) closeSettings();
    });
  }

  initStore();
  initTheme();
  renderQuickPrompts();
  renderHistory();
  showHome();
  bindEvents();
  initSpeech();
  autoGrow();
})();
