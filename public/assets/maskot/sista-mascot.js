/*!
 * SISTA mascot (BPS) — rig 2.5D berlapis dengan Three.js.
 * Butuh global THREE (r128 atau lebih baru). Pemakaian:
 *   const sista = SistaMascot.mount(document.getElementById('sista'), { base: 'layers/' });
 *   sista.setTalking(true | false);  sista.wave();  sista.setMood('happy' | 'normal');
 */
(function (global) {
  'use strict';
  const META = {"w": 584, "h": 582, "scale": 0.65, "pivL": [223.6, 341.2], "pivR": [339.3, 353.6], "hipL": [218.4, 469.3], "hipR": [322.4, 469.3], "neck": [309.4, 329.6], "face": [270.4, 204.8], "faceW": 403.0, "faceH": 247.0, "faceRot": 8.5, "feet": [273.7, 539.5], "footL": [221.7, 535.6], "footR": [325.7, 535.6], "spark": [100.8, 233.4]};
  const D = Math.PI / 180;
  const SC = META.scale;
  const LAYERS = ['legL', 'legR', 'armL', 'armR', 'torso', 'head', 'sparkle'];
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, t) => a + (b - a) * t;

  function mount(container, opts) {
    opts = opts || {};
    const base = opts.base || 'layers/';
    const images = opts.images || null;
    let onReady = typeof opts.onReady === 'function' ? opts.onReady : null;
    let onError = typeof opts.onError === 'function' ? opts.onError : null;
    const W = META.w, H = META.h;
    const reduce = !!(global.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
    const coarse = !!(global.matchMedia && matchMedia('(pointer: coarse)').matches);
    const autoWave = opts.autoWave !== false && !reduce;
    const intro = opts.intro !== false && !reduce;             // muncul dari bawah sambil melompat
    const HR = opts.headroom !== undefined ? opts.headroom : (opts.intro === false ? 0 : 0.2); // ruang lompat di atas
    const HT = H * (1 + HR);
    const flip = !!opts.flip; // cermin horizontal: maskot menghadap ke kanan

    // ---------- renderer & kamera ----------
    const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, premultipliedAlpha: true });
    renderer.setClearColor(0x000000, 0);
    const cv = renderer.domElement;
    cv.className = 'sista-mascot__canvas';
    cv.setAttribute('aria-hidden', 'true');
    container.appendChild(cv);
    const scene = new THREE.Scene();
    const cam = new THREE.OrthographicCamera(-W / 2, W / 2, H / 2 + H * HR, -H / 2, -100, 100);
    cam.position.z = 50;
    function resize() {
      const w = container.clientWidth || W;
      renderer.setPixelRatio(Math.min(global.devicePixelRatio || 1, 2));
      renderer.setSize(w, Math.round(w * HT / W), false);
    }
    resize();
    global.addEventListener('resize', resize);

    // ---------- helper ----------
    const wp = (p) => ({ x: p[0] - W / 2, y: H / 2 - p[1] }); // piksel gambar -> koordinat dunia (y ke atas)
    function makeMesh(tex, w, h, order) {
      const m = new THREE.Mesh(
        new THREE.PlaneGeometry(w, h),
        new THREE.MeshBasicMaterial({ map: tex, transparent: true, premultipliedAlpha: true, depthTest: false, depthWrite: false })
      );
      m.renderOrder = order;
      return m;
    }
    function pivotGroup(parent, tex, pivot, order) {
      const g = new THREE.Group();
      const p = wp(pivot);
      g.position.set(p.x, p.y, 0);
      const m = makeMesh(tex, W, H, order);
      m.position.set(-p.x, -p.y, 0);
      g.add(m);
      g.userData.base = { x: p.x, y: p.y };
      g.userData.mesh = m;
      parent.add(g);
      return g;
    }
    function canvasTex(c) {
      const t = new THREE.CanvasTexture(c);
      t.premultiplyAlpha = true;
      t.minFilter = THREE.LinearFilter;
      t.generateMipmaps = false;
      return t;
    }

    // Penutup rongga bahu: sedikit lebih gelap dari badan, tepinya melebur
    // sehingga lengan bisa berputar tanpa memperlihatkan latar di sela sendi.
    function socketTexture() {
      const c = document.createElement('canvas');
      c.width = 160; c.height = 200;
      const x = c.getContext('2d');
      x.save();
      x.translate(80, 100);
      x.scale(0.7, 1);
      const g = x.createRadialGradient(0, 0, 8, 0, 0, 86);
      g.addColorStop(0, 'rgba(37,81,98,1)');
      g.addColorStop(0.78, 'rgba(39,84,101,1)');
      g.addColorStop(0.985, 'rgba(41,88,105,1)');
      g.addColorStop(1, 'rgba(41,88,105,0)');
      x.fillStyle = g;
      x.beginPath(); x.arc(0, 0, 86, 0, Math.PI * 2); x.fill();
      x.restore();
      return canvasTex(c);
    }
    const sockTex = socketTexture();

    // ---------- bayangan ----------
    const shCv = document.createElement('canvas');
    shCv.width = 128; shCv.height = 64;
    (function () {
      const c = shCv.getContext('2d');
      c.setTransform(1, 0, 0, 0.5, 0, 0);
      const g = c.createRadialGradient(64, 64, 2, 64, 64, 62);
      g.addColorStop(0, 'rgba(25,45,55,0.5)');
      g.addColorStop(1, 'rgba(25,45,55,0)');
      c.fillStyle = g;
      c.fillRect(0, 0, 128, 128);
    })();
    const shTex = canvasTex(shCv);
    const shadows = [META.footL, META.footR].map((f) => {
      const m = makeMesh(shTex, 150, 48, 0);
      const p = wp(f);
      m.position.set(flip ? -p.x : p.x, p.y - 4, -1);
      scene.add(m);
      return m;
    });

    // ---------- rig ----------
    const feetW = wp(META.feet);
    const rig = new THREE.Group();
    rig.position.set(feetW.x, feetW.y, 0);
    const world = new THREE.Group();
    world.position.set(-feetW.x, -feetW.y, 0);
    world.scale.x = flip ? -1 : 1;
    rig.add(world);
    scene.add(rig);

    // ---------- wajah (kanvas 2D -> tekstur) ----------
    const FCW = 620, FCH = 380;
    const fcv = document.createElement('canvas');
    fcv.width = FCW; fcv.height = FCH;
    const fx = fcv.getContext('2d');
    const faceTex = canvasTex(fcv);

    const st = {
      op: 1, blink: 0, par: 0, cheek: 0.8,
      mw: 56, ms: 4, mh: 8, mt: 10, esc: 1, cyHappy: -62,
      lx: 0, ly: 0
    };
    const MOODS = {
      normal: { op: 1, mw: 56, ms: 4, mh: 8, mt: 10, cheek: 0.8, esc: 1 },
      happy: { op: 0, mw: 66, ms: 2, mh: 30, mt: 11, cheek: 1.3, esc: 1 },
      wow: { op: 1, mw: 32, ms: 0, mh: 30, mt: 13, cheek: 0.5, esc: 1.12 }
    };

    function stroke(ctx, w, color) { ctx.lineWidth = w; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.strokeStyle = color; }
    function drawEye(side) {
      const ex = side * 101 + st.par * 1.15, ey = 0;
      fx.save();
      fx.shadowColor = 'rgba(255,255,255,0.95)';
      fx.shadowBlur = 16;
      if (st.op < 0.5) {
        const f = Math.max(st.op / 0.5, st.blink);
        const cy = st.cyHappy + (12 - st.cyHappy) * f;
        const bb = 10 - 0.5 * cy;
        fx.beginPath();
        for (let i = 0; i <= 40; i++) {
          const a = Math.PI * (1 - i / 40);
          const x = ex + 40 * Math.cos(a), y = ey + 20 - bb * Math.sin(a);
          i ? fx.lineTo(x, y) : fx.moveTo(x, y);
        }
        stroke(fx, 15, '#fff');
        fx.stroke();
      } else {
        const f = (st.op - 0.5) / 0.5;
        const open = Math.max(0.12, f * (1 - 0.88 * st.blink));
        const rx = 27 * st.esc, ry = Math.max(4, 36 * st.esc * open);
        fx.fillStyle = '#fff';
        fx.beginPath(); fx.ellipse(ex, ey + 4, rx, ry, 0, 0, Math.PI * 2); fx.fill();
        fx.shadowBlur = 0;
        if (open > 0.5) {
          const px = ex + st.lx * 10, py = ey + 4 + st.ly * 13 * open;
          const pr = 15 * st.esc, pry = pr * Math.min(1, open);
          fx.fillStyle = '#05070a';
          fx.beginPath(); fx.ellipse(px, py, pr, pry, 0, 0, Math.PI * 2); fx.fill();
          fx.fillStyle = '#fff';
          fx.beginPath(); fx.arc(px - 5, py - 6 * open, 4.5, 0, Math.PI * 2); fx.fill();
          fx.beginPath(); fx.arc(px + 5, py + 6 * open, 2.4, 0, Math.PI * 2); fx.fill();
        }
      }
      fx.restore();
    }
    function drawCheeks() {
      const a = clamp(st.cheek, 0, 1);
      fx.save();
      stroke(fx, 7.5 * (0.8 + 0.3 * st.cheek), 'rgba(255,112,10,' + a + ')');
      for (const sx of [-1, 1]) {
        const bx = sx * 141 + st.par * 0.35, by = 53;
        for (const off of [-9, 9]) {
          fx.beginPath();
          if (sx === -1) { fx.moveTo(bx + off * 0.9 - 6, by + 6); fx.lineTo(bx + off * 0.9 + 6, by - 6); }
          else { fx.moveTo(bx + off - 5, by - 8); fx.lineTo(bx + off + 5, by + 8); }
          fx.stroke();
        }
      }
      fx.restore();
    }
    function drawMouth(h) {
      const w = st.mw, s = st.ms, t0 = st.mt, mx = st.par, my = 36;
      const up = [], lo = [];
      for (let i = 0; i <= 60; i++) {
        const u = -1 + 2 * i / 60, x = mx + u * w / 2, yu = my + s * (1 - u * u);
        const th = t0 * Math.max(0, 1 - Math.pow(Math.abs(u), 4)) + h * Math.sqrt(Math.max(0, 1 - u * u));
        up.push([x, yu]); lo.push([x, yu + th]);
      }
      fx.save();
      fx.shadowColor = 'rgba(255,120,20,0.55)';
      fx.shadowBlur = 8;
      fx.fillStyle = '#ff700a';
      const path = () => {
        fx.beginPath();
        up.forEach((p, i) => (i ? fx.lineTo(p[0], p[1]) : fx.moveTo(p[0], p[1])));
        for (let i = lo.length - 1; i >= 0; i--) fx.lineTo(lo[i][0], lo[i][1]);
        fx.closePath();
      };
      path();
      fx.fill();
      fx.shadowBlur = 0;
      const r = Math.max(t0 * 0.5, 3);
      for (const sg of [-1, 1]) { fx.beginPath(); fx.arc(mx + sg * w / 2, my + r * 0.4, r * 0.55, 0, Math.PI * 2); fx.fill(); }
      if (h > 12) { // lidah
        path();
        fx.clip();
        fx.fillStyle = '#ff963c';
        fx.beginPath();
        fx.ellipse(mx, my + s + t0 * 0.6 + h * 0.62, w * 0.27, h * 0.26, 0, 0, Math.PI * 2);
        fx.fill();
      }
      fx.restore();
    }
    function drawFace(mouthH) {
      fx.setTransform(1, 0, 0, 1, 0, 0);
      fx.clearRect(0, 0, FCW, FCH);
      fx.setTransform(1, 0, 0, 1, FCW / 2, FCH / 2);
      drawEye(-1); drawEye(1); drawCheeks(); drawMouth(mouthH);
      faceTex.needsUpdate = true;
    }

    // ---------- layer ----------
    let ready = false, L = {};

    // Mask alpha badan: gabungan layer tubuh (tanpa kilau) untuk hit-test kursor.
    let hitData = null;
    function buildHitMask(T) {
      try {
        const hc = document.createElement('canvas');
        hc.width = W; hc.height = H;
        const hx = hc.getContext('2d', { willReadFrequently: true });
        for (const n of ['legL', 'legR', 'armL', 'armR', 'torso', 'head']) {
          const img = T[n] && T[n].image;
          if (img) hx.drawImage(img, 0, 0, W, H);
        }
        hitData = hx.getImageData(0, 0, W, H).data;
      } catch (err) {
        hitData = null; // kanvas tercemar (CORS) -> kembali ke area penuh
      }
    }

    function build(T) {
      L.legL = pivotGroup(world, T.legL, META.hipL, 1);
      L.legR = pivotGroup(world, T.legR, META.hipR, 2);
      for (const [pt, sw, sh] of [[[186, 345], 100, 150], [[360, 415], 76, 120]]) {
        const fill = makeMesh(sockTex, sw, sh, 0.5);
        const p = wp(pt);
        fill.position.set(p.x, p.y, 0);
        world.add(fill);
      }
      L.armL = pivotGroup(world, T.armL, META.pivL, 3);
      L.armR = pivotGroup(world, T.armR, META.pivR, 4);
      L.torso = pivotGroup(world, T.torso, [W / 2, H / 2], 5);
      L.head = pivotGroup(world, T.head, META.neck, 6);
      const fw = wp(META.face), nw = wp(META.neck);
      L.face = makeMesh(faceTex, META.faceW, META.faceH, 7);
      L.face.rotation.z = -META.faceRot * D;
      L.face.position.set(fw.x - nw.x, fw.y - nw.y, 0);
      L.head.add(L.face);
      L.spark = pivotGroup(world, T.sparkle, META.spark, 8);
      rig.position.y = feetW.y + (E.mode === 'idle' ? 0 : Y0);
      buildHitMask(T);
      ready = true;
      if (onReady) onReady();
    }
    {
      const loader = new THREE.TextureLoader();
      const T = {};
      let pending = LAYERS.length;
      let failed = false;
      const ext = opts.ext || '.png';
      const fallbackBase = opts.fallbackBase || base;
      LAYERS.forEach((n) => {
        // Saat dicerminkan, pakai torso khusus yang badge-nya tetap terbaca.
        const file = flip && n === 'torso' ? 'torso-flip' : n;
        const loadLayer = (path, fallbackPath) => {
          const bust = (path.indexOf('data:') === 0 || path.indexOf('blob:') === 0) ? '' : ((path.indexOf('?') >= 0 ? '&' : '?') + 'v=2');
          loader.load(
            path + bust,
            (t) => { t.premultiplyAlpha = true; T[n] = t; if (--pending === 0) { build(T); } },
            undefined,
            () => {
              if (fallbackPath) {
                loadLayer(fallbackPath, null);
                return;
              }
              console.error('SISTA: gagal memuat layer "' + n + '"');
              if (!failed) {
                failed = true;
                if (onError) onError(new Error('Layer maskot gagal dimuat: ' + n));
              }
            }
          );
        };
        const primaryPath = images ? (images[file] || images[n]) : base + file + ext;
        const fallbackPath = (!images && ext !== '.png') ? fallbackBase + file + '.png' : null;
        loadLayer(primaryPath, fallbackPath);
      });
    }

    // ---------- input ----------
    const ptr = { x: 0, y: 0, t: -99, has: false };
    function onMove(e) {
      if (e.pointerType === 'touch') return;
      ptr.x = e.clientX; ptr.y = e.clientY; ptr.has = true; ptr.t = clock;
    }
    global.addEventListener('pointermove', onMove, { passive: true });
    global.addEventListener('mousemove', onMove, { passive: true });

    // Cek apakah titik kursor jatuh di piksel badan SISTA (bukan ruang kosong).
    function hitBody(clientX, clientY) {
      if (!hitData) return true;
      const r = cv.getBoundingClientRect();
      if (!r.width || !r.height) return false;
      const dy = rig.position.y - feetW.y; // ikut gerak naik/turun & lompatan
      const x = Math.round(((clientX - r.left) / r.width) * W);
      const y = Math.round(((clientY - r.top) / r.height) * HT - H * HR + dy);
      if (x < 0 || y < 0 || x >= W || y >= H) return false;
      const sx = flip ? W - 1 - x : x; // silhouette ikut dicerminkan
      return hitData[(y * W + sx) * 4 + 3] > 40;
    }

    let moodName = 'normal', moodUntil = 0, talking = false, waveUntil = 0, nextWave = 1.2;
    function setMood(m, dur) { moodName = MOODS[m] ? m : 'normal'; moodUntil = dur ? clock + dur : 0; }
    function wave(d) { waveUntil = clock + (d || 2.6); }
    function onEnter() { if (moodName === 'normal') setMood('happy', 1.4); }
    function onDown() {
      if (E.mode === 'leave' || E.mode === 'gone') { setMood('happy', 1.8); return; }
      setMood('happy', 1.8);
      if (!reduce) startMode('enter', 0); // putar ulang animasi muncul dari bawah
    }

    let bodyHover = false;
    function setBodyHover(on) {
      if (on === bodyHover) return;
      bodyHover = on;
      cv.style.cursor = on ? 'pointer' : 'default';
      if (on) onEnter();
    }
    cv.addEventListener('pointermove', (e) => setBodyHover(hitBody(e.clientX, e.clientY)));
    cv.addEventListener('pointerleave', () => setBodyHover(false));
    cv.addEventListener('pointerdown', (e) => { if (hitBody(e.clientX, e.clientY)) onDown(); });

    // ---------- animasi muncul / lompat ----------
    const Y0 = -H * 1.02, AMP = H * 0.13;
    const eo = { outQ: (u) => 1 - (1 - u) * (1 - u), inQ: (u) => u * u, outC: (u) => 1 - Math.pow(1 - u, 3) };
    const POSE0 = () => ({ y: 0, sx: 1, sy: 1, arms: 0, legs: 0, air: 0, done: false, phase: 0 });
    // Interpolasi keyframe dengan smoothstep: nilai antar-fase selalu menyambung,
    // jadi tidak ada snap skala/lengan/kaki saat pergantian fase.
    const POSE_KEYS = ['y', 'sy', 'sx', 'arms', 'legs', 'air'];
    function sampleKeys(keys, t) {
      const o = POSE0();
      if (t <= keys[0].t) {
        for (const k of POSE_KEYS) o[k] = keys[0][k];
        return o;
      }
      for (let i = 0; i < keys.length - 1; i++) {
        const a = keys[i], b = keys[i + 1];
        if (t < b.t) {
          const u = (t - a.t) / (b.t - a.t);
          const e = u * u * (3 - 2 * u);
          for (const k of POSE_KEYS) o[k] = a[k] + (b[k] - a[k]) * e;
          return o;
        }
      }
      const last = keys[keys.length - 1];
      for (const k of POSE_KEYS) o[k] = last[k];
      return o;
    }

    // Satu lompatan mulus: naik -> turun -> mendarat (squash) -> settle.
    const ENTER_KEYS = [
      { t: 0.00, y: Y0, sy: 1.00, sx: 1.00, arms: 0.00, legs: 0.00, air: 1 },
      { t: 0.42, y: AMP, sy: 1.03, sx: 0.985, arms: 1.00, legs: 1.00, air: 1 },
      { t: 0.66, y: 0, sy: 1.01, sx: 0.995, arms: 0.65, legs: 0.55, air: 1 },
      { t: 0.80, y: 0, sy: 0.94, sx: 1.045, arms: 0.30, legs: 0.00, air: 0 },
      { t: 0.95, y: 0, sy: 1.015, sx: 0.99, arms: 0.14, legs: 0.00, air: 0 },
      { t: 1.10, y: 0, sy: 1.00, sx: 1.00, arms: 0.00, legs: 0.00, air: 0 }
    ];
    function enterPose(t) {
      if (t < 0) { const o = POSE0(); o.y = Y0; o.air = 1; return o; }
      const o = sampleKeys(ENTER_KEYS, t);
      o.phase = t < 0.42 ? 1 : t >= 1.10 ? 7 : t >= 0.66 ? 3 : 2;
      o.done = t >= 1.10;
      return o;
    }

    const HOP_KEYS = [
      { t: 0.00, y: 0, sy: 1.00, sx: 1.00, arms: 0.00, legs: 0.00, air: 0 },
      { t: 0.09, y: 0, sy: 0.95, sx: 1.04, arms: 0.00, legs: 0.00, air: 0 },
      { t: 0.30, y: AMP * 0.55, sy: 1.03, sx: 0.985, arms: 0.85, legs: 0.80, air: 1 },
      { t: 0.50, y: 0, sy: 1.00, sx: 1.00, arms: 0.55, legs: 0.45, air: 1 },
      { t: 0.62, y: 0, sy: 0.945, sx: 1.04, arms: 0.20, legs: 0.00, air: 0 },
      { t: 0.80, y: 0, sy: 1.00, sx: 1.00, arms: 0.00, legs: 0.00, air: 0 }
    ];
    function hopPose(t) {
      const o = sampleKeys(HOP_KEYS, t);
      o.done = t >= 0.80;
      return o;
    }
    function leavePose(t) {
      const o = POSE0(); const S = [0.2, 0.28, 0.6]; let u;
      if (t < S[0]) { u = t / S[0]; const f = Math.sin(Math.PI * 0.5 * u); o.sy = 1 - 0.15 * f; o.sx = 1 + 0.1 * f; return o; }
      t -= S[0];
      if (t < S[1]) { u = t / S[1]; o.y = AMP * 0.6 * eo.outQ(u); o.sy = 1.06; o.sx = 0.96; o.arms = u; o.legs = 1; o.air = 1; return o; }
      t -= S[1];
      if (t < S[2]) { u = t / S[2]; o.y = lerp(AMP * 0.6, Y0, eo.inQ(u)); o.sy = 1.08; o.sx = 0.95; o.arms = 1; o.legs = 1; o.air = 1; return o; }
      o.y = Y0; o.air = 1; o.done = true; return o;
    }
    const E = { mode: intro ? 'enter' : 'idle', t: -(opts.introDelay !== undefined ? opts.introDelay : 0.25), phase: -1, cb: null };
    let prevPy = 0, headLag = 0, idleK = intro ? 0 : 1;
    function startMode(m, delay, cb) { E.mode = m; E.t = -(delay || 0); E.phase = -1; E.cb = cb || null; idleK = 0; waveUntil = 0; }

    // ---------- loop ----------
    let clock = 0, last = 0, raf = 0, visible = true, nextBlink = 2.2, blinkAt = -9, waveEnv = 0, destroyed = false;
    function frame(now) {
      raf = requestAnimationFrame(frame);
      if (!ready || !visible || document.hidden) { last = now; return; }
      const dt = Math.min(0.05, (now - (last || now)) / 1000); last = now; clock += dt;
      const t = clock;
      const k = (r) => 1 - Math.exp(-dt * r);

      // arah pandang
      let nx = 0, ny = 0;
      const rect = cv.getBoundingClientRect();
      if (ptr.has && t - ptr.t < 12) {
        const faceX = flip ? W - META.face[0] : META.face[0];
        const cx = rect.left + rect.width * faceX / W, cy = rect.top + rect.height * (META.face[1] + H * HR) / HT;
        nx = Math.tanh((ptr.x - cx) / (rect.width * 1.0));
        if (flip) nx = -nx; // arah pandang tetap mengikuti kursor setelah dicerminkan
        ny = Math.tanh((ptr.y - cy) / (rect.height * 1.0));
      } else if (!reduce) { // melirik pelan saat tak ada kursor
        nx = 0.3 * Math.sin(t * 0.6); ny = 0.12 * Math.sin(t * 0.45 + 1);
      }
      st.lx += (nx - st.lx) * k(12); st.ly += (ny - st.ly) * k(12);

      // suasana hati
      if (moodUntil && t > moodUntil) { moodName = 'normal'; moodUntil = 0; }
      const mo = MOODS[moodName];
      st.op += (mo.op - st.op) * k(9);
      for (const key of ['mw', 'ms', 'mh', 'mt', 'cheek', 'esc']) st[key] += (mo[key] - st[key]) * k(8);

      // kedip
      if (t > nextBlink) { blinkAt = t; nextBlink = t + 2.5 + Math.random() * 3.5; }
      const bp = (t - blinkAt) / 0.17;
      st.blink = bp >= 0 && bp <= 1 ? Math.sin(Math.PI * bp) : 0;

      st.par = st.lx * 9;
      let mh = st.mh;
      if (talking) mh = 8 + 24 * (0.5 + 0.5 * Math.sin(t * 12 + Math.sin(t * 3.7) * 2));
      drawFace(mh);

      // pose lompat (muncul / lompat / pergi)
      let P = POSE0();
      if (E.mode !== 'idle' && E.mode !== 'gone') {
        E.t += dt;
        P = E.mode === 'enter' ? enterPose(E.t) : E.mode === 'hop' ? hopPose(E.t) : leavePose(E.t);
        if (E.mode === 'enter') {
          if (P.phase >= 1 && E.phase < 1) setMood('wow', 0.9);
          if (P.phase >= 3 && E.phase < 3) setMood('happy', 2.6);
          if (P.phase >= 7 && E.phase < 7) wave(2.6);
        }
        if (E.mode === 'hop' && E.t > 0.1 && E.phase < 1) { setMood('happy', 1.6); }
        E.phase = Math.max(E.phase, P.phase || (E.t > 0.1 ? 1 : 0));
        if (P.done) {
          const cb = E.cb;
          if (E.mode === 'leave') { E.mode = 'gone'; P.y = Y0; } else { E.mode = 'idle'; }
          if (cb) cb();
        }
      } else if (E.mode === 'idle') { idleK += (1 - idleK) * k(6); }
      if (E.mode === 'gone') { P = POSE0(); P.y = Y0; P.air = 1; }

      // badan
      const bob = (0.5 + 0.5 * Math.sin(t * 3.1)) * (reduce ? 0 : 1) * idleK;
      rig.position.y = feetW.y + 4.5 * bob + P.y;
      rig.rotation.z = (reduce ? 0 : 1.4) * D * Math.sin(t * 1.55) * idleK;
      rig.scale.set((1 - 0.01 * bob) * P.sx, (1 + 0.012 * bob) * P.sy, 1);
      const vy = (P.y - prevPy) / Math.max(dt, 1e-3); prevPy = P.y;
      headLag += (clamp(vy * 0.006, -3, 3) - headLag) * k(14);
      const shAmt = P.y < 0 ? clamp(1 + P.y / (H * 0.4), 0, 1) : clamp(1 - P.y / (H * 0.7), 0.15, 1);
      shadows.forEach((s) => { const sc = (1 - 0.1 * bob) * (0.6 + 0.4 * shAmt); s.scale.set(sc, sc, 1); s.material.opacity = (1 - 0.25 * bob) * shAmt; });

      // kepala
      const hg = L.head, hb = hg.userData.base;
      hg.rotation.z += ((-st.lx * 2.6 + 0.8 * Math.sin(t * 1.3)) * D - hg.rotation.z) * k(10);
      hg.position.x = hb.x + st.lx * 6 * SC;
      hg.position.y = hb.y - st.ly * 4 * SC - headLag;
      hg.scale.x = 1 - 0.015 * Math.abs(st.lx);

      // lengan
      if (autoWave && E.mode === 'idle' && t > nextWave) { wave(2.6); nextWave = t + 6 + Math.random() * 4; }
      waveEnv += ((t < waveUntil ? 1 : 0) - waveEnv) * k(5);
      const rest = 3 + 1.5 * Math.sin(t * 1.7);
      L.armL.rotation.z = lerp(rest, 10 + 10 * Math.sin(t * 7.48), waveEnv) * D;
      L.armR.rotation.z = ((reduce ? 0 : 4.5) * Math.sin(t * 2.5 - 0.6) * idleK + 30 * P.arms) * D;

      // kaki (melangkah saat bicara)
      const stepAmt = talking ? 1 : 0;
      const sl = Math.max(0, Math.sin(t * 3.2)) * stepAmt, sr = Math.max(0, -Math.sin(t * 3.2)) * stepAmt;
      const lb = L.legL.userData.base, rb = L.legR.userData.base;
      L.legL.position.y = lb.y + 8 * SC * sl + 12 * SC * P.legs; L.legL.rotation.z = (-3 * sl - 5 * P.legs) * D;
      L.legR.position.y = rb.y + 8 * SC * sr + 12 * SC * P.legs; L.legR.rotation.z = (3 * sr + 5 * P.legs) * D;
      shadows[0].material.opacity *= 1 - 0.4 * sl; shadows[1].material.opacity *= 1 - 0.4 * sr;

      // kilau
      const pulse = 0.5 + 0.5 * Math.sin(t * 4 + 1);
      L.spark.scale.set(0.75 + 0.35 * pulse, 0.75 + 0.35 * pulse, 1);
      L.spark.userData.mesh.material.opacity = 0.55 + 0.45 * pulse;

      renderer.render(scene, cam);
    }
    raf = requestAnimationFrame(frame);

    let io = null;
    if (global.IntersectionObserver) {
      io = new IntersectionObserver((es) => { visible = es[0].isIntersecting; });
      io.observe(container);
    }

    return {
      setTalking(b) { talking = !!b; },
      wave,
      setMood,
      enter(delay) { startMode('enter', delay === undefined ? 0.05 : delay); },
      jump() { if (E.mode === 'idle') startMode('hop', 0); },
      leave(cb) { startMode('leave', 0, cb); },
      destroy() {
        if (destroyed) return; destroyed = true;
        cancelAnimationFrame(raf);
        global.removeEventListener('pointermove', onMove);
        global.removeEventListener('mousemove', onMove);
        global.removeEventListener('resize', resize);
        if (io) io.disconnect();
        if (onReady) onReady = null;
        if (onError) onError = null;
        scene.traverse((obj) => {
          if (obj.geometry) obj.geometry.dispose();
          if (obj.material) {
            if (obj.material.map) obj.material.map.dispose();
            obj.material.dispose();
          }
        });
        renderer.dispose();
        if (cv.parentNode) cv.parentNode.removeChild(cv);
      }
    };
  }

  global.SistaMascot = { mount, meta: META };
})(window);
