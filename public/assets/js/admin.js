(function () {
  'use strict';

  var state = {
    csrf: '',
    user: '',
    activeTab: 'glosarium',
    glosarium: [],
    template: [],
    statistik: []
  };

  var authShell = document.getElementById('authShell');
  var appShell = document.getElementById('appShell');
  var authForm = document.getElementById('authForm');
  var authTitle = document.getElementById('authTitle');
  var authSub = document.getElementById('authSub');
  var authSubmit = document.getElementById('authSubmit');
  var authNote = document.getElementById('authNote');
  var toastEl = document.getElementById('toast');

  function esc(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function toast(message, isError) {
    if (!toastEl) return;
    toastEl.textContent = message;
    toastEl.classList.toggle('is-error', !!isError);
    toastEl.hidden = false;
    requestAnimationFrame(function () { toastEl.classList.add('is-visible'); });
    clearTimeout(toast._timer);
    toast._timer = setTimeout(function () {
      toastEl.classList.remove('is-visible');
      setTimeout(function () { toastEl.hidden = true; }, 220);
    }, 3200);
  }

  function api(url, options) {
    options = options || {};
    var headers = options.headers || {};
    if (state.csrf && options.method && options.method !== 'GET') {
      headers['X-CSRF-Token'] = state.csrf;
    }
    if (options.json) {
      headers['Content-Type'] = 'application/json';
      options.body = JSON.stringify(options.json);
      delete options.json;
    }
    options.headers = headers;
    options.credentials = 'same-origin';
    return fetch(url, options).catch(function () {
      throw new Error('Tidak dapat menghubungi server admin (' + url + ').');
    }).then(function (res) {
      return res.json().catch(function () { return {}; }).then(function (data) {
        if (res.status === 401) {
          showAuth();
          throw new Error(data.error || 'Sesi berakhir. Silakan login.');
        }
        if (!res.ok || data.ok === false) {
          var detail = data.error || ('HTTP ' + res.status);
          throw new Error('Permintaan gagal: ' + detail + ' (' + url + ')');
        }
        return data;
      });
    });
  }

  function showAuth() {
    appShell.hidden = true;
    authShell.hidden = false;
    authTitle.textContent = 'Masuk';
    authSub.textContent = 'Kelola data chatbot BPS Kabupaten Banggai.';
    authSubmit.textContent = 'Masuk';
    authNote.textContent = 'Akses hanya untuk pengelola SISTA.';
    authForm.reset();
  }

  function showApp() {
    authShell.hidden = true;
    appShell.hidden = false;
    document.getElementById('topbarUser').textContent = state.user ? ('Login: ' + state.user) : '';
    loadGlosarium();
    loadTemplate();
    loadStatistik();
  }

  authForm.addEventListener('submit', function (event) {
    event.preventDefault();
    var username = document.getElementById('authUsername').value.trim();
    var password = document.getElementById('authPassword').value;
    authSubmit.disabled = true;
    api('/api/admin/auth-api', { method: 'POST', json: { action: 'login', username: username, password: password } })
      .then(function (data) {
        state.csrf = data.csrf || '';
        state.user = data.username || username;
        showApp();
        toast('Berhasil masuk.');
      })
      .catch(function (err) { toast(err.message, true); })
      .finally(function () { authSubmit.disabled = false; });
  });

  document.getElementById('logoutBtn').addEventListener('click', function () {
    api('/api/admin/auth-api', { method: 'POST', json: { action: 'logout' } })
      .catch(function () {})
      .finally(function () {
        state.csrf = '';
        state.user = '';
        showAuth();
        toast('Anda telah keluar.');
      });
  });

  /* ---------- Tabs ---------- */
  var tabs = Array.prototype.slice.call(document.querySelectorAll('.tab'));
  var panels = Array.prototype.slice.call(document.querySelectorAll('.panel'));
  tabs.forEach(function (tab) {
    tab.addEventListener('click', function () {
      state.activeTab = tab.getAttribute('data-tab');
      tabs.forEach(function (t) { t.classList.toggle('is-active', t === tab); });
      panels.forEach(function (p) { p.hidden = p.getAttribute('data-panel') !== state.activeTab; });
    });
  });

  function setBusy(button, busy) {
    if (!button) return;
    button.disabled = busy;
  }

  /* ---------- Glosarium ---------- */
  var glosariumForm = document.getElementById('glosariumForm');
  var glosariumBody = document.getElementById('glosariumBody');

  function loadGlosarium() {
    return api('/api/admin/glosarium-api').then(function (data) {
      state.glosarium = data.items || [];
      renderGlosarium();
    }).catch(function (err) { toast(err.message, true); });
  }

  function renderGlosarium() {
    if (!state.glosarium.length) {
      glosariumBody.innerHTML = '<tr><td colspan="5" class="empty">Belum ada istilah.</td></tr>';
      return;
    }
    glosariumBody.innerHTML = state.glosarium.map(function (item) {
      var status = item.status === 'approved' ? 'approved' : 'draft';
      var badge = status === 'approved'
        ? '<span class="badge badge--approved">Approved</span>'
        : '<span class="badge badge--draft">Draft</span>';
      var toggleLabel = status === 'approved' ? 'Jadikan draft' : 'Approve';
      var toggleAction = status === 'approved' ? 'draft' : 'approve';
      return '<tr>' +
        '<td><strong>' + esc(item.istilah) + '</strong>' + (item.alias && item.alias.length ? '<br><span class="muted">Alias: ' + esc(item.alias.join(', ')) + '</span>' : '') + (item.kata_kunci && item.kata_kunci.length ? '<br><span class="muted">Kunci: ' + esc(item.kata_kunci.join(', ')) + '</span>' : '') + '</td>' +
        '<td><span class="cell-clip" title="' + esc(item.definisi) + '">' + esc(item.definisi || '—') + '</span></td>' +
        '<td>' + esc(item.sumber || '—') + '</td>' +
        '<td>' + badge + '</td>' +
        '<td class="actions">' +
          '<button type="button" class="btn btn-ghost btn-sm" data-edit="glosarium" data-id="' + esc(item.id) + '">Edit</button>' +
          '<button type="button" class="btn btn-ghost btn-sm" data-status="glosarium" data-action="' + toggleAction + '" data-id="' + esc(item.id) + '">' + toggleLabel + '</button>' +
          '<button type="button" class="btn btn-danger btn-sm" data-delete="glosarium" data-id="' + esc(item.id) + '">Hapus</button>' +
        '</td>' +
      '</tr>';
    }).join('');
  }

  function openGlosariumForm(item) {
    glosariumForm.hidden = false;
    glosariumForm.elements.id.value = item ? item.id : '';
    glosariumForm.elements.istilah.value = item ? item.istilah : '';
    glosariumForm.elements.alias.value = item && item.alias ? item.alias.join(', ') : '';
    glosariumForm.elements.kata_kunci.value = item && item.kata_kunci ? item.kata_kunci.join(', ') : '';
    glosariumForm.elements.definisi.value = item ? item.definisi : '';
    glosariumForm.elements.sumber.value = item ? item.sumber : '';
    glosariumForm.elements.status.value = item && item.status === 'approved' ? 'approved' : 'draft';
    glosariumForm.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  glosariumForm.addEventListener('submit', function (event) {
    event.preventDefault();
    var form = glosariumForm;
    var item = {
      id: form.elements.id.value,
      istilah: form.elements.istilah.value,
      alias: form.elements.alias.value,
      kata_kunci: form.elements.kata_kunci.value,
      definisi: form.elements.definisi.value,
      sumber: form.elements.sumber.value,
      status: form.elements.status.value
    };
    var btn = form.querySelector('button[type="submit"]');
    setBusy(btn, true);
    api('/api/admin/glosarium-api', { method: 'POST', json: { action: 'save', item: item } })
      .then(function () {
        form.hidden = true;
        toast('Istilah disimpan.');
        return loadGlosarium();
      })
      .catch(function (err) { toast(err.message, true); })
      .finally(function () { setBusy(btn, false); });
  });

  /* ---------- Template ---------- */
  var templateForm = document.getElementById('templateForm');
  var templateBody = document.getElementById('templateBody');

  function loadTemplate() {
    return api('/api/admin/template-api').then(function (data) {
      state.template = data.items || [];
      renderTemplate();
    }).catch(function (err) { toast(err.message, true); });
  }

  function renderTemplate() {
    if (!state.template.length) {
      templateBody.innerHTML = '<tr><td colspan="5" class="empty">Belum ada template.</td></tr>';
      return;
    }
    templateBody.innerHTML = state.template.map(function (item) {
      var status = item.status === 'approved' ? 'approved' : 'draft';
      var badge = status === 'approved'
        ? '<span class="badge badge--approved">Approved</span>'
        : '<span class="badge badge--draft">Draft</span>';
      var toggleLabel = status === 'approved' ? 'Jadikan draft' : 'Approve';
      var toggleAction = status === 'approved' ? 'draft' : 'approve';
      var replies = Array.isArray(item.balasan) ? item.balasan : [item.balasan || ''];
      var replyLabel = replies.length + ' variasi' + (replies[0] ? ' · ' + replies[0] : '');
      return '<tr>' +
        '<td><code>' + esc(item.id) + '</code></td>' +
        '<td><span class="cell-clip" title="' + esc((item.frasa || []).join(', ')) + '">' + esc((item.frasa || []).join(', ') || '—') + '</span></td>' +
        '<td><span class="cell-clip" title="' + esc(replyLabel) + '">' + esc(replyLabel) + '</span></td>' +
        '<td>' + badge + '</td>' +
        '<td class="actions">' +
          '<button type="button" class="btn btn-ghost btn-sm" data-edit="template" data-id="' + esc(item.id) + '">Edit</button>' +
          '<button type="button" class="btn btn-ghost btn-sm" data-status="template" data-action="' + toggleAction + '" data-id="' + esc(item.id) + '">' + toggleLabel + '</button>' +
          '<button type="button" class="btn btn-danger btn-sm" data-delete="template" data-id="' + esc(item.id) + '">Hapus</button>' +
        '</td>' +
      '</tr>';
    }).join('');
  }

  function openTemplateForm(item) {
    templateForm.hidden = false;
    templateForm.elements.id.value = item ? item.id : '';
    templateForm.elements.frasa.value = item && item.frasa ? item.frasa.join(', ') : '';
    templateForm.elements.balasan.value = item
      ? (Array.isArray(item.balasan) ? item.balasan.join('\n---\n') : (item.balasan || ''))
      : '';
    templateForm.elements.maks_kata.value = item && item.maks_kata != null ? item.maks_kata : '';
    templateForm.elements.blok_jika_data.checked = !!(item && item.blok_jika_data);
    templateForm.elements.aktif.checked = item ? item.aktif !== false : true;
    templateForm.elements.regex_kata_pertama.value = item && item.regex_kata_pertama ? item.regex_kata_pertama : '';
    templateForm.elements.status.value = item && item.status === 'approved' ? 'approved' : 'draft';
    templateForm.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  templateForm.addEventListener('submit', function (event) {
    event.preventDefault();
    var form = templateForm;
    var balasan = form.elements.balasan.value
      .split(/\n\s*---\s*\n/)
      .map(function (part) { return part.trim(); })
      .filter(function (part) { return part !== ''; });
    var item = {
      id: form.elements.id.value,
      frasa: form.elements.frasa.value,
      balasan: balasan,
      maks_kata: form.elements.maks_kata.value,
      blok_jika_data: form.elements.blok_jika_data.checked,
      aktif: form.elements.aktif.checked,
      regex_kata_pertama: form.elements.regex_kata_pertama.value,
      status: form.elements.status.value
    };
    var btn = form.querySelector('button[type="submit"]');
    setBusy(btn, true);
    api('/api/admin/template-api', { method: 'POST', json: { action: 'save', item: item } })
      .then(function () {
        form.hidden = true;
        toast('Template disimpan.');
        return loadTemplate();
      })
      .catch(function (err) { toast(err.message, true); })
      .finally(function () { setBusy(btn, false); });
  });

  /* ---------- Statistik ---------- */
  var statistikForm = document.getElementById('statistikForm');
  var statistikBody = document.getElementById('statistikBody');
  var topikSelect = document.getElementById('topikSelect');
  var uploadInput = document.getElementById('uploadInput');
  var uploadBtn = document.getElementById('uploadBtn');
  var uploadImportBtn = document.getElementById('uploadImportBtn');
  var uploadTopik = document.getElementById('uploadTopik');
  var uploadInfo = document.getElementById('uploadInfo');

  function loadStatistik() {
    return api('/api/admin/statistik-api').then(function (data) {
      state.statistik = data.items || [];
      var topics = data.topics || [];
      var options = topics.map(function (t) {
        return '<option value="' + esc(t) + '">' + esc(t) + '</option>';
      }).join('');
      if (topikSelect && !topikSelect.options.length) {
        topikSelect.innerHTML = options;
      }
      if (uploadTopik && uploadTopik.options.length <= 1) {
        uploadTopik.insertAdjacentHTML('beforeend', options);
      }
      renderStatistik();
    }).catch(function (err) { toast(err.message, true); });
  }

  function renderStatistik() {
    if (!state.statistik.length) {
      statistikBody.innerHTML = '<tr><td colspan="5" class="empty">Belum ada dokumen tambahan.</td></tr>';
      return;
    }
    statistikBody.innerHTML = state.statistik.map(function (item) {
      var status = item.status === 'approved' ? 'approved' : 'draft';
      var badge = status === 'approved'
        ? '<span class="badge badge--approved">Approved</span>'
        : '<span class="badge badge--draft">Draft</span>';
      var toggleLabel = status === 'approved' ? 'Jadikan draft' : 'Approve';
      var toggleAction = status === 'approved' ? 'draft' : 'approve';
      var years = (item.primary_years && item.primary_years.length ? item.primary_years : item.years || []).join(', ');
      var topikLabel = item.topik_list && item.topik_list.length ? item.topik_list.join(', ') : (item.topik || '—');
      return '<tr>' +
        '<td><strong>' + esc(item.title) + '</strong><br><span class="muted">' + esc(item.file || item.id) + '</span></td>' +
        '<td>' + esc(topikLabel) + '</td>' +
        '<td>' + esc(years || '—') + '</td>' +
        '<td>' + badge + '</td>' +
        '<td class="actions">' +
          '<button type="button" class="btn btn-ghost btn-sm" data-edit="statistik" data-id="' + esc(item.id) + '">Edit</button>' +
          '<button type="button" class="btn btn-ghost btn-sm" data-status="statistik" data-action="' + toggleAction + '" data-id="' + esc(item.id) + '">' + toggleLabel + '</button>' +
          '<button type="button" class="btn btn-danger btn-sm" data-delete="statistik" data-id="' + esc(item.id) + '">Hapus</button>' +
        '</td>' +
      '</tr>';
    }).join('');
  }

  function openStatistikForm(item) {
    statistikForm.hidden = false;
    var f = statistikForm.elements;
    f.id.value = item ? item.id : '';
    f.title.value = item ? item.title : '';

    var selectedTopics = [];
    if (item) {
      if (Array.isArray(item.topik_list)) {
        selectedTopics = item.topik_list.slice();
      } else if (typeof item.topik === 'string' && item.topik !== '') {
        selectedTopics = item.topik.split(',').map(function (t) { return t.trim(); }).filter(Boolean);
      }
    }
    if (!item) {
      selectedTopics = [topikSelect && topikSelect.value ? topikSelect.value : 'kependudukan'];
    }
    Array.prototype.forEach.call(f.topik.options, function (option) {
      option.selected = selectedTopics.indexOf(option.value) >= 0;
    });

    f.file.value = item ? item.file : '';
    f.sheet.value = item ? item.sheet : '';
    f.years.value = item && item.years ? item.years.join(', ') : '';
    f.primary_years.value = item && item.primary_years ? item.primary_years.join(', ') : '';
    f.months.value = item && item.months ? item.months.join(', ') : '';
    f.text.value = item ? item.text : '';
    f.status.value = item && item.status === 'approved' ? 'approved' : 'draft';
    statistikForm.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  statistikForm.addEventListener('submit', function (event) {
    event.preventDefault();
    var f = statistikForm.elements;
    var topikValues = [];
    Array.prototype.forEach.call(f.topik.options, function (option) {
      if (option.selected && option.value !== '') {
        topikValues.push(option.value);
      }
    });
    var item = {
      id: f.id.value,
      title: f.title.value,
      topik: topikValues,
      file: f.file.value,
      sheet: f.sheet.value,
      years: f.years.value,
      primary_years: f.primary_years.value,
      months: f.months.value,
      text: f.text.value,
      status: f.status.value
    };
    var btn = statistikForm.querySelector('button[type="submit"]');
    setBusy(btn, true);
    api('/api/admin/statistik-api', { method: 'POST', json: { action: 'save', item: item } })
      .then(function () {
        statistikForm.hidden = true;
        toast('Dokumen disimpan.');
        return loadStatistik();
      })
      .catch(function (err) { toast(err.message, true); })
      .finally(function () { setBusy(btn, false); });
  });

  function selectedUploadFile() {
    var file = uploadInput.files && uploadInput.files[0];
    if (!file) {
      toast('Pilih file dulu.', true);
      return null;
    }
    if (file.size > 3 * 1024 * 1024) {
      toast('Ukuran file maksimal 3 MB.', true);
      return null;
    }
    return file;
  }

  function fileToBase64(file) {
    return new Promise(function (resolve, reject) {
      var reader = new FileReader();
      reader.onload = function () {
        var result = String(reader.result || '');
        var comma = result.indexOf(',');
        resolve(comma >= 0 ? result.slice(comma + 1) : result);
      };
      reader.onerror = function () {
        reject(new Error('Gagal membaca file.'));
      };
      reader.readAsDataURL(file);
    });
  }

  function fillExtractedData(data) {
    statistikForm.hidden = false;
    var f = statistikForm.elements;
    if (!f.title.value) {
      f.title.value = (data.filename || '').replace(/\.[^.]+$/, '');
    }
    if (!f.file.value) {
      f.file.value = data.filename || '';
    }
    if (f.id.value === '') {
      var detectedTopics = [];
      if (Array.isArray(data.topik_list)) {
        detectedTopics = data.topik_list.slice();
      } else if (Array.isArray(data.topik)) {
        detectedTopics = data.topik.slice();
      } else if (typeof data.topik === 'string' && data.topik !== '') {
        detectedTopics = data.topik.split(',').map(function (t) { return t.trim(); }).filter(Boolean);
      }
      if (detectedTopics.length) {
        Array.prototype.forEach.call(f.topik.options, function (option) {
          option.selected = detectedTopics.indexOf(option.value) >= 0;
        });
      }
    }
    if (data.parts && data.parts.length === 1 && !f.sheet.value) {
      f.sheet.value = data.parts[0].name || '';
    }
    if (!f.years.value) {
      f.years.value = (data.years || []).join(', ');
    }
    if (!f.primary_years.value) {
      f.primary_years.value = (data.primary_years || []).join(', ');
    }
    if (!f.months.value) {
      f.months.value = (data.months || []).join(', ');
    }
    f.text.value = data.text || '';
    statistikForm.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  uploadBtn.addEventListener('click', function () {
    var file = selectedUploadFile();
    if (!file) return;
    setBusy(uploadBtn, true);
    setBusy(uploadImportBtn, true);
    uploadInfo.textContent = 'Membaca file...';
    fileToBase64(file)
      .then(function (base64) {
        return api('/api/admin/upload-api', {
          method: 'POST',
          json: { filename: file.name, data: base64, import: false }
        });
      })
      .then(function (data) {
        fillExtractedData(data);
        uploadInfo.textContent = 'Berhasil membaca ' + (data.rows || 0) + ' baris. Periksa lalu simpan.';
        toast('Teks berhasil diekstrak. Periksa lalu simpan.');
      })
      .catch(function (err) {
        uploadInfo.textContent = 'Gagal mengekstrak.';
        toast(err.message, true);
      })
      .finally(function () {
        setBusy(uploadBtn, false);
        setBusy(uploadImportBtn, false);
      });
  });

  uploadImportBtn.addEventListener('click', function () {
    var file = selectedUploadFile();
    if (!file) return;
    setBusy(uploadBtn, true);
    setBusy(uploadImportBtn, true);
    uploadInfo.textContent = 'Mengunggah dan mengaktifkan dataset...';
    var selectedTopics = [];
    if (uploadTopik) {
      Array.prototype.forEach.call(uploadTopik.options, function (option) {
        if (option.selected && option.value !== '') {
          selectedTopics.push(option.value);
        }
      });
    }
    fileToBase64(file)
      .then(function (base64) {
        return api('/api/admin/upload-api', {
          method: 'POST',
          json: {
            filename: file.name,
            data: base64,
            import: true,
            topik: selectedTopics
          }
        });
      })
      .then(function (data) {
        var messages = [];
        if (data.imported > 0) {
          messages.push(data.imported + ' dokumen langsung aktif.');
        }
        if (data.skipped > 0) {
          messages.push(data.skipped + ' duplikat dilewati.');
        }
        if (data.status === 'draft') {
          messages.push('Disimpan sebagai draft.');
        }
        if (data.warnings && data.warnings.length) {
          messages = messages.concat(data.warnings);
        }
        if (!messages.length) {
          messages.push('Tidak ada dokumen baru.');
        }
        uploadInfo.textContent = messages.join(' ');
        toast(messages.join(' '), data.imported === 0);
        uploadInput.value = '';
        return loadStatistik();
      })
      .catch(function (err) {
        uploadInfo.textContent = 'Gagal mengimpor.';
        toast(err.message, true);
      })
      .finally(function () {
        setBusy(uploadBtn, false);
        setBusy(uploadImportBtn, false);
      });
  });

  /* ---------- Delegated actions ---------- */
  document.addEventListener('click', function (event) {
    var target = event.target.closest('button');
    if (!target) return;

    var newType = target.getAttribute('data-new');
    if (newType) {
      if (newType === 'glosarium') openGlosariumForm(null);
      if (newType === 'template') openTemplateForm(null);
      if (newType === 'statistik') openStatistikForm(null);
      return;
    }

    var cancelId = target.getAttribute('data-cancel');
    if (cancelId) {
      var form = document.getElementById(cancelId);
      if (form) form.hidden = true;
      return;
    }

    var editType = target.getAttribute('data-edit');
    if (editType) {
      var id = target.getAttribute('data-id');
      var item;
      if (editType === 'glosarium') {
        item = state.glosarium.find(function (x) { return x.id === id; });
        openGlosariumForm(item);
      } else if (editType === 'template') {
        item = state.template.find(function (x) { return x.id === id; });
        openTemplateForm(item);
      } else if (editType === 'statistik') {
        item = state.statistik.find(function (x) { return x.id === id; });
        openStatistikForm(item);
      }
      return;
    }

    var statusType = target.getAttribute('data-status');
    if (statusType) {
      var statusId = target.getAttribute('data-id');
      var action = target.getAttribute('data-action');
      var endpoint = '/api/admin/' + statusType + '-api';
      setBusy(target, true);
      api(endpoint, { method: 'POST', json: { action: action, id: statusId } })
        .then(function () {
          toast(action === 'approve' ? 'Data di-approve.' : 'Data dikembalikan ke draft.');
          if (statusType === 'glosarium') return loadGlosarium();
          if (statusType === 'template') return loadTemplate();
          return loadStatistik();
        })
        .catch(function (err) { toast(err.message, true); })
        .finally(function () { setBusy(target, false); });
      return;
    }

    var deleteType = target.getAttribute('data-delete');
    if (deleteType) {
      var deleteId = target.getAttribute('data-id');
      if (!window.confirm('Hapus data ini? Tindakan tidak bisa dibatalkan.')) return;
      var delEndpoint = '/api/admin/' + deleteType + '-api';
      setBusy(target, true);
      api(delEndpoint, { method: 'POST', json: { action: 'delete', id: deleteId } })
        .then(function () {
          toast('Data dihapus.');
          if (deleteType === 'glosarium') return loadGlosarium();
          if (deleteType === 'template') return loadTemplate();
          return loadStatistik();
        })
        .catch(function (err) { toast(err.message, true); })
        .finally(function () { setBusy(target, false); });
    }
  });

  /* ---------- Boot ---------- */
  api('/api/admin/auth-api', { method: 'POST', json: { action: 'status' } })
    .then(function (data) {
      if (data.authenticated) {
        state.csrf = data.csrf || '';
        state.user = data.username || '';
        showApp();
      } else {
        showAuth();
      }
    })
    .catch(function () {
      showAuth();
      toast('Tidak dapat menghubungi server admin.', true);
    });
})();
