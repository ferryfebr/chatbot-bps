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
    arrow: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 6 6 6-6 6" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    trash: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M9 7V4.5h6V7m-8 0 .8 12.5h8.4L17 7M10 11v5M14 11v5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>'
  };

  var BOT_AVATAR = '<svg viewBox="0 0 48 48" aria-hidden="true"><rect width="48" height="48" rx="14" fill="#FFE8D6"/><rect x="12" y="14" width="24" height="20" rx="8" fill="#F97316"/><rect x="16" y="18" width="16" height="12" rx="5" fill="#FFF7EE"/><circle cx="21" cy="24" r="2.2" fill="#3B2A1D"/><circle cx="27" cy="24" r="2.2" fill="#3B2A1D"/><path d="M21 28c1.5 1.6 4.5 1.6 6 0" stroke="#F97316" stroke-width="1.6" fill="none" stroke-linecap="round"/><path d="M18 34v3M30 34v3" stroke="#EA580C" stroke-width="2" stroke-linecap="round"/></svg>';

  var CHECK_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m3 12.5 4 4L17 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><path d="m12 16.5 9-9" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" opacity=".65"/></svg>';

  function normalizeQuick(list) {
var fallback = [
      { label: 'Cari data penduduk', hint: 'Jumlah & sebaran', prompt: 'Berapa jumlah penduduk Kabupaten Banggai tahun terbaru?', icon: 'users' },
      { label: 'Inflasi Banggai', hint: 'Indikator bulanan', prompt: 'Berapa inflasi Kabupaten Banggai terbaru?', icon: 'trend' },
      { label: 'Kemiskinan', hint: 'Garis kemiskinan', prompt: 'Bagaimana kondisi kemiskinan Kabupaten Banggai terbaru?', icon: 'heart' },
      { label: 'PDRB', hint: 'Ekonomi wilayah', prompt: 'Berapa PDRB Kabupaten Banggai terbaru?', icon: 'chart' },
      { label: 'IPM Banggai', hint: 'Pembangunan manusia', prompt: 'Berapa IPM Kabupaten Banggai terbaru?', icon: 'award' }
    ];
    if (!Array.isArray(list) || !list.length) return fallback;
    var icons = ['users', 'trend', 'heart', 'chart', 'award'];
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
    return value.length > max ? value.slice(0, max - 1) + 'â€¦' : value;
  }

  function titleFrom(text) {
    var value = stripText(text);
    if (!value) return 'Percakapan baru';
    return truncate(value, 48);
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

  function normalizeStore(data) {
    var sessions = data.sessions.filter(function (session) {
      return session && typeof session === 'object';
    }).map(function (session) {
      var messages = Array.isArray(session.messages) ? session.messages : [];
      messages = messages.filter(function (message) {
        return message && message.content && (message.role === 'user' || message.role === 'bot');
      }).map(function (message) {
        return {
          role: message.role,
          content: String(message.content),
          sources: Array.isArray(message.sources) ? message.sources : [],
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
        title: String(session.title || (firstUser ? titleFrom(firstUser.content) : 'Percakapan baru')),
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
      session.messages.push({ role: 'bot', content: greeting, sources: [], at: now() });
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
        '<span class="quick-copy"><strong>' + escapeHtml(item.label) + '</strong><small>' + escapeHtml(item.hint) + '</small></span>' +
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
      var empty = document.createElement('p');
      empty.className = 'history-empty';
      empty.textContent = 'Belum ada riwayat percakapan.';
      container.appendChild(empty);
      return;
    }
    sessions.forEach(function (session) {
      var item = document.createElement('div');
      item.className = 'history-item' + (session.id === state.store.activeId ? ' is-active' : '');
      var main = document.createElement('button');
      main.type = 'button';
      main.className = 'h-main';
      main.innerHTML = '<strong>' + escapeHtml(session.title) + '</strong><small>' +
        escapeHtml(truncate(stripText(previewText(session)), 62)) + ' â€¢ ' +
        escapeHtml(relativeTime(session.updatedAt)) + '</small>';
      main.addEventListener('click', function () {
        openSession(session.id);
      });
      var remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'h-del';
      remove.setAttribute('aria-label', 'Hapus percakapan');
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

  function addBotMessage(text, sources, timestamp) {
    var wrap = document.createElement('div');
    wrap.className = 'msg msg--bot';
    var list = normalizeSources(sources);
    var sourcesHtml = '';
    if (list.length) {
      sourcesHtml = '<div class="sources"><div class="sources-title">' +
        '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/><path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/></svg>' +
        '<span>Sumber resmi</span></div>';
      list.forEach(function (source) {
        if (source.url) {
          sourcesHtml += '<a href="' + escapeHtml(source.url) + '" target="_blank" rel="noopener noreferrer">' + escapeHtml(source.title) + '</a>';
        } else {
          sourcesHtml += '<span class="source-item">' + escapeHtml(source.title) + '</span>';
        }
      });
      sourcesHtml += '</div>';
    }
    wrap.innerHTML =
      '<div class="msg-avatar" aria-hidden="true">' + BOT_AVATAR + '</div>' +
      '<div class="bubble">' + textToHtml(text) + sourcesHtml +
      '<div class="msg-meta"><span>' + formatTime(timestamp) + '</span></div></div>';
    chatMessages.appendChild(wrap);
    scrollBottom();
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
      else addBotMessage(message.content, message.sources, message.at);
    });
    requestAnimationFrame(scrollBottom);
  }

  function showHome() {
    homeView.hidden = false;
    chatView.hidden = true;
    if (desktopHeading) desktopHeading.textContent = 'Beranda';
    renderResume();
    renderHistory();
    homeView.scrollTop = 0;
  }

  function showChat(session) {
    homeView.hidden = true;
    chatView.hidden = false;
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
      active.messages = greeting ? [{ role: 'bot', content: greeting, sources: [], at: now() }] : [];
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
      addBotMessage('Alamat webhook n8n belum diatur. Isi `webhookUrl` di `assets/js/config.js`.', [], now());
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
        var sources = normalizeSources(pickSources(data));
        var botTimestamp = now();
        var target = findSession(session.id);
        if (target) {
          target.messages.push({ role: 'bot', content: reply, sources: sources, at: botTimestamp });
          target.updatedAt = botTimestamp;
          saveStore();
        }
        var active = getActive();
        if (active && active.id === session.id && !chatView.hidden) {
          addBotMessage(reply, sources, botTimestamp);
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
        var errorSources = serverReply && error && error.sources ? error.sources : [];
        var active = getActive();
        if (active && active.id === session.id && !chatView.hidden) {
          addBotMessage(errorMessage, errorSources, now());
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
    if (meta) meta.setAttribute('content', next === 'dark' ? '#1A120B' : '#FFF7EE');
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
      saved = '';
    }
    if (!saved) saved = 'light';
    applyTheme(saved);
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
      return 'Mic memerlukan HTTPS atau localhost. Buka lewat https://... atau http://127.0.0.1:8080/chatbot-bps/.';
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
