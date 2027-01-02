/* Barcodes: the sticker (Code 128) and its printing, the PC's scanner gun, the phone's camera scanner, and their settings screens */
(function (G) {
  'use strict';
  const App = G.App, CC = G.CashierCore, U = G.UI, P = G.CashierPrint;
  const { h, icon, page, card, empty, field, seg, sw, sheet, toast, vib, confirmDlg, alertDlg, fmt } = U;
  const AND = () => G.Android || null;
  const PAT = '212222 222122 222221 121223 121322 131222 122213 122312 132212 221213 221312 231212 112232 122132 122231 113222 123122 123221 223211 221132 221231 213212 223112 312131 311222 321122 321221 312212 322112 322211 212123 212321 232121 111323 131123 131321 112313 132113 132311 211313 231113 231311 112133 112331 132131 113123 113321 133121 313121 211331 231131 213113 213311 213131 311123 311321 331121 312113 312311 332111 314111 221411 431111 111224 111422 121124 121421 141122 141221 112214 112412 122114 122411 142112 142211 241211 221114 413111 241112 134111 111242 121142 121241 114212 124112 124211 411212 421112 421211 212141 214121 412121 111143 111341 131141 114113 114311 411113 411311 113141 114131 311141 411131 211412 211214 211232 2331112'.split(' ');
  const svg = (s, z) => { const e = h('span', { style: { display: 'inline-grid', placeItems: 'center' } }); e.innerHTML = s.replace('<svg ', '<svg style="width:' + (z || 22) + 'px;height:' + (z || 22) + 'px" '); return e; };
  const IC = {
    bc: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 6v12M7.500 6v12M11 6v8M14 6v8M17 6v12M20 6v12"/></svg>',
    gun: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"><path d="M7 4h11a3 3 0 0 1 0 7h-5l-1.5 9H7.5L9 11H7z"/><path d="M4 5.5v4M1.5 4.5v6"/></svg>', cam: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M4 8V5.5A1.5 1.5 0 0 1 5.5 4H8M16 4h2.500A1.500 1.500 0 0 1 20 5.500V8M20 16v2.500a1.500 1.500 0 0 1-1.500 1.500H16M8 20H5.500A1.500 1.500 0 0 1 4 18.500V16"/><path d="M8 9v6M11 9v6M13.500 9v6M16 9v6"/></svg>'
  };
  const B = { icon: (k, z) => svg(IC[k], z) };
  const line = (t, r, s) => h('div', { class: 'bcl' }, h('div', { class: 'm' }, h('b', null, t), s ? h('small', null, s) : null), r);
  B.line = line;

  // ================= Code 128 =================
  B.canEncode = s => !!s && /^[\x20-\x7e]+$/.test(s);
  // bar and space widths, one digit each
  B.encode = s => { const v = [104]; for (const c of s) v.push(c.charCodeAt(0) - 32); let k = 104; for (let i = 1; i < v.length; i++) k += v[i] * i; v.push(k % 103, 106); return v.map(x => PAT[x]).join(''); };

  // --- reading ---
  const PN = PAT.map(p => [...p].map(Number));
  const matchSym = (r, i) => {
    let T = 0; for (let k = 0; k < 6; k++) T += r[i + k]; if (!(T > 0)) return null;
    const z = 11 / T; let best = -1, bs = 9, sec = 9;
    for (let c = 0; c < 107; c++) {
      const p = PN[c]; let s = 0;
      // edge to the same kind of edge: not changed by ink that spreads or a blurred picture
      for (let k = 0; k < 5; k++) s += Math.abs((r[i + k] + r[i + k + 1]) * z - p[k] - p[k + 1]);
      for (let k = 0; k < 6; k++) s += 0.35 * Math.abs(r[i + k] * z - p[k]);
      if (s < bs) { sec = bs; bs = s; best = c; } else if (s < sec) sec = s;
    }
    return bs < 3.1 && sec - bs > 0.12 ? { c: best, T, s: bs } : null;
  };
  // runs: widths, r[0] is white (before the first bar)
  function readRuns(r) {
    for (let i = 1; i + 24 < r.length + 1; i += 2) {
      const a = matchSym(r, i); if (!a || a.c < 103 || a.c > 105) continue;
      if (r[i - 1] < a.T / 11 * 4) continue; // quiet zone
      const L = [a.c]; let T = a.T, j = i + 6, ok = false;
      while (j + 5 < r.length) { const m = matchSym(r, j); if (!m || m.T < T * 0.75 || m.T > T * 1.33) break; if (m.c === 106) { ok = true; break; } if (m.c > 102 && m.c < 106) break; L.push(m.c); T = m.T; j += 6; if (L.length > 45) break; }
      if (!ok || L.length < 3) continue;
      const chk = L.pop(); let k = L[0]; for (let q = 1; q < L.length; q++) k += L[q] * q; if (k % 103 !== chk) continue;
      let set = L[0] === 103 ? 'A' : L[0] === 104 ? 'B' : 'C', out = '', shift = '';
      for (let q = 1; q < L.length; q++) {
        const c = L[q], S = shift || set; shift = '';
        if (S === 'C') { if (c < 100) out += (c < 10 ? '0' : '') + c; else if (c === 100) set = 'B'; else if (c === 101) set = 'A'; continue; }
        if (c < 96) out += S === 'B' || c < 64 ? String.fromCharCode(c + 32) : String.fromCharCode(c - 64);
        else if (c === 98) shift = S === 'A' ? 'B' : 'A'; else if (c === 99) set = 'C'; else if (c === 100 && S === 'A') set = 'B'; else if (c === 101 && S === 'B') set = 'A';
      }
      if (out) return out;
    }
    return '';
  }
  function readLine(v, n, win) {
    const ps = new Float64Array(n + 1); let lo = 255, hi = 0; for (let i = 0; i < n; i++) { ps[i + 1] = ps[i] + v[i]; if (v[i] < lo) lo = v[i]; if (v[i] > hi) hi = v[i]; }
    if (hi - lo < 28) return '';
    const c = (hi - lo) * 0.05, w = win >> 1, ed = [0]; let black = false, cross = 0, pd = 0;
    for (let i = 0; i < n; i++) {
      const a = Math.max(0, i - w), b = Math.min(n, i + w + 1), d = v[i] - (ps[b] - ps[a]) / (b - a);
      if (i && (d < 0) !== (pd < 0)) cross = i - 1 + pd / (pd - d);
      if (!black && d < -c) { ed.push(cross); black = true; } else if (black && d > c) { ed.push(cross); black = false; }
      pd = d;
    }
    ed.push(n); if (ed.length < 26) return '';
    const r = new Array(ed.length - 1); for (let i = 0; i < r.length; i++) r[i] = ed[i + 1] - ed[i];
    const x = readRuns(r); if (x) return x;
    // the other way round (the sticker is upside down)
    const q = r.slice().reverse(); return readRuns(black ? [0].concat(q) : q);
  }
  // gray picture -> { code: times read }. all = every direction (a photo), else a part of them each time (video)
  B.read = (g, W, H, turn) => {
    const hits = {}, cx = W / 2, cy = H / 2, buf = new Float32Array(Math.ceil(Math.hypot(W, H)) + 4), sh = new Float32Array(buf.length);
    const all = turn === undefined, D0 = [0, 15, -15], D1 = [90, 30, -30, 60, -60, 45, -45, 75, -75], k0 = (turn || 0) % 3 * 3, use = all ? D0.concat(D1) : D0.concat(D1.slice(k0, k0 + 3));
    let found = 0;
    for (const deg of use) {
      const t = deg * Math.PI / 180, dx = Math.cos(t), dy = Math.sin(t), nx = -dy, ny = dx, span = Math.abs(nx) * W + Math.abs(ny) * H, N = all ? 40 : 18;
      for (let k = 0; k < N; k++) {
        const o = ((k + 0.5) / N - 0.5) * span * (all ? 0.94 : 0.8), px = cx + nx * o, py = cy + ny * o;
        // the part of the line that is inside the picture
        let a = -1e9, b = 1e9;
        if (Math.abs(dx) > 1e-6) { const u = (1 - px) / dx, z = (W - 2 - px) / dx; a = Math.max(a, Math.min(u, z)); b = Math.min(b, Math.max(u, z)); } else if (px < 1 || px > W - 2) continue;
        if (Math.abs(dy) > 1e-6) { const u = (1 - py) / dy, z = (H - 2 - py) / dy; a = Math.max(a, Math.min(u, z)); b = Math.min(b, Math.max(u, z)); } else if (py < 1 || py > H - 2) continue;
        const n = Math.floor(b - a); if (n < 90) continue;
        for (let i = 0; i < n; i++) { const x = px + dx * (a + i), y = py + dy * (a + i), xi = x | 0, yi = y | 0, fx = x - xi, fy = y - yi, p = yi * W + xi; buf[i] = (g[p] * (1 - fx) + g[p + 1] * fx) * (1 - fy) + (g[p + W] * (1 - fx) + g[p + W + 1] * fx) * fy; }
        let code = readLine(buf, n, Math.max(30, n >> 3)) || readLine(buf, n, Math.max(20, n >> 5)) || (all ? readLine(buf, n, n * 2) : '');
        // a little out of focus: make the edges stronger
        if (!code && (k & 1 || all)) { for (let i = 0; i < n; i++) { const l = buf[i > 1 ? i - 2 : 0], r = buf[i < n - 2 ? i + 2 : n - 1]; sh[i] = buf[i] * 2.7 - (l + r) * 0.85; } code = readLine(sh, n, Math.max(24, n >> 4)) || readLine(sh, n, Math.max(14, n / 45 | 0)); }
        if (code) { hits[code] = (hits[code] || 0) + 1; found++; }
      }
      if (found > 2) break;
    }
    return hits;
  };
  const gray = (ctx, W, H) => { const d = ctx.getImageData(0, 0, W, H).data, g = new Uint8Array(W * H); for (let i = 0, j = 0; j < g.length; i += 4, j++) g[j] = (d[i] * 77 + d[i + 1] * 151 + d[i + 2] * 28) >> 8; return g; };
  B.readImage = async src => {
    const im = new Image(); await new Promise((ok, no) => { im.onload = ok; im.onerror = no; im.src = src; });
    for (const M of [1200, 700, 2000]) {
      const z = Math.min(1, M / Math.max(im.width, im.height)), W = Math.round(im.width * z), H = Math.round(im.height * z), c = document.createElement('canvas'); c.width = W; c.height = H;
      const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(im, 0, 0, W, H); const r = B.read(gray(x, W, H), W, H), k = Object.keys(r).sort((a, b) => r[b] - r[a])[0]; if (k && r[k] > 1) return k;
      if (z === 1 && M > 700) break;
    }
    return '';
  };

  // ================= sticker =================
  const DEF = { w: 50, h: 25, cols: 1, gap: 2, logo: 1, code: 1, price: 1, name: 0, dbl: 1, mode: 'raw' };
  // each branch has its own (settings.barcode_<branch>); one that never changed anything keeps the shared ones from before
  B.cfg = (db, bid) => Object.assign({}, DEF, (db.settings && ((bid && db.settings['barcode_' + bid]) || db.settings.barcode)) || {});
  B.isPair = code => /^Z/i.test(CC.normCode(code || ''));
  // how many stickers for a number of pieces (shoes: one for each shoe)
  B.stickers = (code, qty, cfg) => Math.max(0, Math.round(Number(qty) || 0)) * (cfg.dbl && B.isPair(code) ? 2 : 1);
  const DOT = 8; // dots in a millimetre (203 dpi)
  const imgs = {};
  const loadImg = src => imgs[src] || (imgs[src] = new Promise(ok => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => { delete imgs[src]; ok(null); }; i.src = src; }));
  // the sticker in the printer's own dots, pure black and white
  B.draw = async (it, cfg, db, bid) => {
    const W = Math.round(cfg.w * DOT), H = Math.round(cfg.h * DOT), c = document.createElement('canvas'); c.width = W; c.height = H;
    const x = c.getContext('2d', { willReadFrequently: true }); x.fillStyle = '#fff'; x.fillRect(0, 0, W, H); x.fillStyle = '#000';
    const px = Math.round(1.8 * DOT), py = Math.round(1.1 * DOT); let top = py, bot = H - py;
    const code = CC.normCode(it.code), R = App.receiptCfg(db, bid);
    const text = (s, size, y, hh, maxW, align, X, rtl) => { let z = size; x.textBaseline = 'middle'; x.direction = rtl ? 'rtl' : 'ltr'; x.textAlign = align; do { x.font = '800 ' + z + 'px Arial, "Segoe UI", Roboto, sans-serif'; if (x.measureText(s).width <= maxW) break; z -= 1; } while (z > 10); x.fillText(s, X, y + hh / 2 + z * 0.04); };
    if (cfg.logo) {
      const lh = Math.round(H * 0.235), src = R.top === 'logo' ? (R.logoBW || R.logoImg) : '', im = src ? await loadImg(src) : null;
      if (im && im.width) { const z = Math.min(lh / im.height, (W - 2 * px) / im.width); x.drawImage(im, Math.round((W - im.width * z) / 2), Math.round(top + (lh - im.height * z) / 2), Math.round(im.width * z), Math.round(im.height * z)); }
      else text(R.brand || 'Blank', Math.round(lh * 0.95), top, lh, W - 2 * px, 'center', W / 2);
      top += lh + Math.round(0.6 * DOT);
    }
    if (cfg.code || cfg.price) {
      const th = Math.max(20, Math.round(H * 0.17)); bot -= th;
      const pr = fmt(it.price) + ' ج', both = cfg.code && cfg.price;
      if (cfg.code) text(code, th, bot, th, both ? (W - 2 * px) * 0.55 : W - 2 * px, both ? 'left' : 'center', both ? px : W / 2);
      if (cfg.price) text(pr, th, bot, th, both ? (W - 2 * px) * 0.43 : W - 2 * px, both ? 'right' : 'center', both ? W - px : W / 2, true);
      bot -= Math.round(0.6 * DOT);
    }
    if (cfg.name && it.name) { const nh = Math.max(18, Math.round(H * 0.13)); bot -= nh; text(it.name, nh, bot, nh, W - 2 * px, 'center', W / 2, true); bot -= Math.round(0.4 * DOT); }
    { const d = x.getImageData(0, 0, W, H), p = d.data; for (let i = 0; i < p.length; i += 4) { const v = p[i] * 0.3 + p[i + 1] * 0.59 + p[i + 2] * 0.11 < 140 ? 0 : 255; p[i] = p[i + 1] = p[i + 2] = v; p[i + 3] = 255; } x.putImageData(d, 0, 0); }
    // bars: whole dots only, so every bar has its exact width
    const bars = B.encode(code), mods = [...bars].reduce((s, v) => s + Number(v), 0), m = Math.min(4, Math.floor(W / (mods + 16)));
    if (m < 1 || bot - top < 3 * DOT) { c._bad = 1; return c; }
    let X = Math.floor((W - mods * m) / 2); [...bars].forEach((w, i) => { w = Number(w) * m; if (i % 2 === 0) { x.fillStyle = '#000'; x.fillRect(X, top, w, bot - top); } X += w; });
    c._thin = m < 2; return c;
  };
  // the list of stickers -> rows of the roll; the same row printed many times is sent once
  B.rows = (items, cols) => {
    const out = []; let cur = [];
    const push = (r, n) => { const k = r.join(','), l = out[out.length - 1]; if (l && l.k === k) l.n += n; else out.push({ k, r, n }); };
    items.forEach((it, i) => { let n = it.n; while (n > 0 && cur.length) { cur.push(i); n--; if (cur.length === cols) { push(cur, 1); cur = []; } } const full = Math.floor(n / cols); if (full) push(Array(cols).fill(i), full); n -= full * cols; while (n-- > 0) cur.push(i); });
    if (cur.length) push(cur, 1); return out;
  };
  const ROWGAP = 2; // mm between stickers beside each other
  B.sheetOf = (cv, row, cfg) => { const w = Math.round(cfg.w * DOT), g = ROWGAP * DOT, c = document.createElement('canvas'); c.width = cfg.cols * w + (cfg.cols - 1) * g; c.height = Math.round(cfg.h * DOT); const x = c.getContext('2d', { willReadFrequently: true }); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); row.forEach((i, k) => x.drawImage(cv[i], k * (w + g), 0)); return c; };
  // the printer's own language (TSPL)
  B.tspl = (list, cfg) => {
    const parts = []; const t = s => parts.push(s); const wMm = cfg.cols * cfg.w + (cfg.cols - 1) * ROWGAP;
    t('SIZE ' + wMm + ' mm,' + cfg.h + ' mm\r\nGAP ' + cfg.gap + ' mm,0 mm\r\nDIRECTION 1\r\nREFERENCE 0,0\r\n');
    list.forEach(({ c, n }) => {
      const W = c.width, H = c.height, p = c.getContext('2d').getImageData(0, 0, W, H).data, bw = Math.ceil(W / 8); t('CLS\r\nBITMAP 0,0,' + bw + ',' + H + ',0,'); let s = '';
      for (let y = 0; y < H; y++) for (let b = 0; b < bw; b++) { let v = 255; for (let k = 0; k < 8; k++) { const X = b * 8 + k; if (X < W && p[(y * W + X) * 4] < 128) v &= ~(128 >> k); } s += String.fromCharCode(v); }
      t(s); t('\r\nPRINT ' + n + ',1\r\n');
    });
    return btoa(parts.join(''));
  };
  // prints on this PC's printer
  B.local = async (items, cfg, printer, db, bid) => {
    const a = AND(); if (!P.isPC() || !a) return { ok: false, msg: 'الجهاز ده مش كمبيوتر طباعة' };
    if (P.printerState(printer) === 'missing') return { ok: false, msg: 'طابعة الباركود ' + printer + ' مش موجودة على الكمبيوتر' };
    cfg = Object.assign({}, DEF, cfg); items = items.filter(x => x.n > 0);
    const cv = []; for (const it of items) { const c = await B.draw(it, cfg, db, bid); if (c._bad) return { ok: false, msg: 'مقاس الاستيكر صغير على الكود ' + it.code }; cv.push(c); }
    const list = B.rows(items, cfg.cols).map(r => ({ c: B.sheetOf(cv, r.r, cfg), n: r.n }));
    const late = (pr, ms) => new Promise(res => { const t = setTimeout(() => res({ ok: false, msg: 'الطابعة ما ردتش' }), ms); pr.then(x => { clearTimeout(t); res(x || { ok: false }); }).catch(() => { clearTimeout(t); res({ ok: false, msg: 'حصلت مشكلة في الطباعة' }); }); });
    if (cfg.mode !== 'drv') { if (!a.printRaw) return { ok: false, msg: 'حدّث البرنامج على الكمبيوتر' }; const r = await late(a.printRaw(B.tspl(list, cfg), printer), 40000); return { ok: !!r.ok, msg: r.msg || '' }; }
    if (!a.printLabels) return { ok: false, msg: 'حدّث البرنامج على الكمبيوتر' };
    const r = await late(a.printLabels(JSON.stringify(list.map(x => ({ s: x.c.toDataURL('image/png'), n: x.n }))), printer, cfg.cols * cfg.w + (cfg.cols - 1) * ROWGAP, cfg.h), 60000); return { ok: !!r.ok, msg: r.msg || '' };
  };
  B.where = (app, bid) => { const t = P.target('bar', bid); return t ? t.name : ''; };
  // prints the stickers on the printer chosen for the branch
  B.print = async (app, bid, items) => {
    const r = await B.print0(app, bid, items);
    if (!r.ok && App.logErr && !/اكتب عدد|حروف عربي|لسه ما اخترتش|مقاس/.test(r.msg || '')) App.logErr('print', r.msg || 'الاستيكر ما اتطبعش', { act: 'كان بيطبع باركود' });
    return r;
  };
  B.print0 = async (app, bid, items) => {
    items = items.map(x => ({ code: CC.normCode(x.code), name: String(x.name || ''), price: x.price, n: Math.max(0, Math.min(2000, Math.round(Number(x.n) || 0))) })).filter(x => x.n > 0);
    if (!items.length) return { ok: false, msg: 'اكتب عدد الاستيكرات' };
    const bad = items.filter(x => !B.canEncode(x.code)); if (bad.length) return { ok: false, msg: 'الأكواد دي فيها حروف عربي ومينفعش تتطبع باركود: ' + bad.map(x => x.code).join('، ') };
    const t = P.target('bar', bid), cfg = B.cfg(app.db, bid);
    if (!t) return { ok: false, msg: 'لسه ما اخترتش طابعة باركود لفرع ' + ((app.core.branch(bid) || {}).name || '') + '. من المزيد ← إعدادات الباركود' };
    if (t.dev === P.myDev().id) return B.local(items, cfg, t.name, app.db, bid);
    return P.send(t, { kind: 'bar', items: JSON.stringify(items), cfg: JSON.stringify(cfg), bid }, m => toast(m));
  };
  B.job = (j, app) => { let it = [], cfg = {}; try { it = JSON.parse(j.items || '[]'); cfg = JSON.parse(j.cfg || '{}'); } catch (e) { } return B.local(it, cfg, j.pr, app.db, j.bid); };

  B.preview = (it, cfg, db, bid, w) => { const box = h('div', { class: 'bcstage' }); B.draw(it, cfg, db, bid).then(c => { const mm = Math.min((w || 250) / cfg.w, 150 / cfg.h); c.style.width = cfg.w * mm + 'px'; c.style.height = cfg.h * mm + 'px'; c.className = 'bcst'; box.appendChild(c); if (c._bad) { box.innerHTML = ''; box.appendChild(h('div', { class: 't-bad' }, 'المقاس ده صغير على الكود')); } }); return box; };
  const stepper = (get, set, min) => {
    const v = h('input', { inputmode: 'numeric', value: get() }); const put = n => { n = Math.max(min || 0, Math.min(2000, Math.round(Number(n) || 0))); v.value = n; set(n); };
    v.addEventListener('input', () => { set(Math.max(0, Math.min(2000, Math.round(Number(CC.toEn(v.value).replace(/\D/g, '')) || 0)))); }); v.addEventListener('change', () => { v.value = get(); }); // the number itself is saved while typing
    return h('div', { class: 'bcstep' }, h('button', { class: 'rapid', onclick: () => { vib(6); put(get() + 1); } }, '+'), v, h('button', { class: 'rapid', onclick: () => { vib(6); put(get() - 1); } }, '−'));
  };
  B.stepper = stepper;

  // the PIN of who is using the program now (the owner who entered with someone's name can use his own)
  B.askPin = (app, msg) => {
    const us = [app.user, app.realUser].filter(Boolean);
    if (!app.user.pin) return confirmDlg('تأكيد الطباعة', msg + '\nمتأكد؟', 'اطبع');
    return new Promise(res => {
      let done = false; const inp = h('input', { class: 'inp big', type: 'password', inputmode: 'numeric', autocomplete: 'off', placeholder: '••••' }), er = h('div', { class: 't-bad', style: { textAlign: 'center', minHeight: '20px', margin: '6px 0' } });
      const go = () => { const v = CC.toEn(inp.value).replace(/\D/g, ''); if (us.some(u => app.core.checkPin(u.id, v))) { done = true; s.close(); res(true); } else { vib(60); inp.value = ''; er.textContent = 'الرقم السري غلط'; inp.focus(); } };
      inp.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); go(); } });
      const s = sheet('تأكيد الطباعة', () => [h('div', { class: 'muted', style: { marginBottom: '12px' } }, msg + '. اكتب الرقم السري بتاعك عشان يطبع.'), inp, er, h('button', { class: 'btn block rapid', onclick: go }, 'اطبع')], { onClose: () => { if (!done) res(false); } });
      setTimeout(() => inp.focus(), 350);
    });
  };
  // o: { title, items: [{ code, name, price, n, sub }], pin, bid }
  App.barSheet = (app, o) => {
    const bid = o.bid || app.branchId, items = o.items, cfg = B.cfg(app.db, bid); let busy = false;
    const pr = B.where(app, bid), tot = () => items.reduce((s, x) => s + (x.n || 0), 0);
    const btn = h('button', { class: 'btn block', onclick: async () => {
      if (busy) return; if (!tot()) { toast('اكتب عدد الاستيكرات'); return; }
      if (!P.target('bar', bid)) { alertDlg('طباعة الباركود', 'لسه ما اخترتش طابعة باركود للفرع ده. من المزيد ← إعدادات الباركود.'); return; }
      if (o.pin && !await B.askPin(app, (items.length === 1 ? '\u2066' + items[0].code + '\u2069 — ' : '') + tot() + ' استيكر على طابعة \u2066' + pr + '\u2069')) return;
      busy = true; btn.disabled = true; btn.textContent = 'بيطبع...';
      const n = tot(); let r; try { r = await B.print(app, bid, items); } catch (e) { r = { ok: false, msg: 'حصلت مشكلة في الطباعة' }; }
      busy = false; btn.disabled = false; draw();
      if (r.ok) { toast('اتطبع ' + n + ' استيكر'); s.close(); } else alertDlg('طباعة الباركود', r.msg || 'ما اتطبعتش');
    } });
    const draw = () => { btn.textContent = 'طباعة ' + tot() + ' استيكر'; };
    const s = sheet(o.title, () => [items.length === 1 && !o.list ? B.preview(items[0], cfg, app.db, bid) : null,
      items.length === 1 && !o.list ? line('عدد الاستيكرات', stepper(() => items[0].n, v => { items[0].n = v; draw(); }), items[0].sub) : h('div', { class: 'bclist' }, items.map(x => line(h('span', null, h('bdi', { dir: 'ltr' }, x.code), ' — ' + x.name), stepper(() => x.n, v => { x.n = v; draw(); }), x.sub))),
      h('div', { class: 'note ' + (pr ? 'blue' : 'red') }, pr ? h('span', null, 'هيطبع على طابعة ', h('bdi', { dir: 'ltr' }, pr), '. اتأكد إن رول الاستيكر راكب.') : 'لسه ما اخترتش طابعة باركود للفرع ده'), btn]);
    draw(); return s;
  };
  // the small icon before the code in the codes screen
  B.codeBtn = (app, code) => h('button', { class: 'bcb', title: 'طباعة باركود', onclick: e => { e.stopPropagation(); vib(8); const it = app.core.itemByCode(app.branchId, code); if (!it) return; App.barSheet(app, { title: 'طباعة باركود — ' + it.code, pin: true, items: [{ code: it.code, name: it.name, price: it.price, n: 1, sub: 'في المخزن ' + it.qty + ' قطعة' }] }); } }, B.icon('bc', 18));
  // the selling prices before a change, and after it: new stickers for what changed?
  App.priceSnap = app => new Map(app.core.items(app.branchId).map(i => [i.id, i.price]));
  App.askStickers = (app, P0) => {
    const bid = app.branchId, L = app.core.items(bid).filter(i => P0.has(i.id) && P0.get(i.id) !== i.price && i.qty > 0 && B.canEncode(i.code)).sort((a, b) => app.core.itemSort(a, b));
    if (!L.length || !P.target('bar', bid)) return; const cfg = B.cfg(app.db, bid);
    setTimeout(async () => {
      const t = L.slice(0, 6).map(i => '\u2066' + i.code + '\u2069: من ' + P0.get(i.id) + ' لـ' + i.price + ' — في المخزن ' + i.qty + ' قطعة').join('\n') + (L.length > 6 ? '\nو' + (L.length - 6) + ' كود كمان' : '');
      if (!await confirmDlg('سعر البيع اتغير', t + '\n\nتطبع استيكرات جديدة بالسعر الجديد؟', 'اطبع')) return;
      App.barSheet(app, { title: 'استيكرات بالسعر الجديد', list: true, bid, items: L.map(i => ({ code: i.code, name: i.name, price: i.price, n: B.stickers(i.code, i.qty, cfg), sub: 'في المخزن ' + i.qty + ' قطعة' })) });
    }, 400);
  };
  // after a purchase invoice is saved
  App.purchaseBar = (app, rec, P0) => {
    const cfg = B.cfg(app.db, rec.branchId), m = new Map();
    rec.lines.forEach(l => { const c = CC.normCode(l.code), it = app.core.itemByCode(rec.branchId, c) || l, x = m.get(c) || { code: c, name: it.name || l.name, price: it.price, q: 0 }; x.q += Number(l.qty) || 0; m.set(c, x); });
    const items = [...m.values()].map(x => { const it = app.core.itemByCode(rec.branchId, x.code), was = it && P0 && P0.get(it.id);
      // the price changed: the old pieces need new stickers too
      if (was != null && was !== it.price && it.qty > 0) return { code: x.code, name: x.name, price: x.price, n: B.stickers(x.code, it.qty, cfg), sub: 'السعر اتغير من ' + was + ' لـ' + it.price + ' — كل اللي في المخزن ' + it.qty };
      const n = B.stickers(x.code, x.q, cfg); return { code: x.code, name: x.name, price: x.price, n, sub: 'اشتريت ' + x.q + (n !== x.q ? ' — استيكر لكل فردة' : '') }; });
    return App.barSheet(app, { title: 'باركود فاتورة المشتريات', list: true, bid: rec.branchId, items });
  };

  // ================= settings: stickers =================
  const only = (app, t) => (app.isOwner() ? null : page({ title: t, back: true, body: [empty('لأصحاب المحل بس', 'lock')] }));
  const SIZES = [[50, 25], [40, 30], [40, 25], [38, 25], [58, 40]];
  App.screens.barcodeSet = function () {
    const app = this, no = only(this, 'إعدادات الباركود'); if (no) return no;
    const S = this.db.settings, br = this.br(), cfg = B.cfg(this.db, br.id);
    const save = (ch, label) => { S['barcode_' + br.id] = Object.assign({}, cfg, ch); app.save(); app.core.log(br.id, app.user.id, 'settings', 'edit', 'إعدادات الباركود: ' + label); app.refresh(); };
    const it = this.core.items(br.id).filter(i => B.canEncode(i.code) && i.price > 0)[0] || { code: 'S105', name: 'قميص كتان', price: 350 };
    const chip = (t, on, fn) => h('button', { class: 'chip' + (on ? ' on' : ''), dir: /\d/.test(t) ? 'ltr' : null, onclick: () => { vib(6); fn(); } }, t);
    const std = SIZES.some(([w, x]) => w === cfg.w && x === cfg.h);
    const other = () => {
      const st = { w: cfg.w, h: cfg.h, gap: cfg.gap }, f = (l, k) => field(l, U.inp({ num: true, value: st[k], oninput: e => { st[k] = CC.num(CC.toEn(e.target.value)); } }));
      const s = sheet('مقاس تاني', () => [h('div', { class: 'three' }, f('العرض (مم)', 'w'), f('الطول (مم)', 'h'), f('المسافة بينهم (مم)', 'gap')), h('div', { class: 'muted', style: { marginBottom: '12px' } }, 'المسافة هي الفراغ بين كل استيكر واللي تحته في الرول، غالبًا 2 مم.'),
        h('button', { class: 'btn block', onclick: () => { if (!(st.w >= 20 && st.w <= 108 && st.h >= 15 && st.h <= 150) || !(st.gap >= 0 && st.gap <= 10)) { toast('المقاس مش مظبوط: العرض من 20 لـ 108، والطول من 15 لـ 150'); return; } s.close(); save(st, 'مقاس ' + st.w + '×' + st.h); } }, 'تمام')]);
    };
    const tg = (k, t, sub) => line(t, sw(!!cfg[k], v => save({ [k]: v ? 1 : 0 }, t + (v ? ' شغال' : ' مقفول'))), sub);
    const test = h('button', { class: 'btn block', onclick: async () => { vib(); test.disabled = true; const r = await B.print(app, br.id, [{ code: it.code, name: it.name, price: it.price, n: cfg.cols }]); test.disabled = false; if (r.ok) toast('اتطبع استيكر تجربة'); else alertDlg('طباعة الباركود', r.msg || 'ما اتطبعتش'); } }, icon('receipt'), 'اطبع استيكر تجربة');
    // the way of printing belongs to the printer: it's copied only when both branches use the same one
    const pn = b => { const t = P.target('bar', b); return t ? t.dev + '|' + t.name : ''; }, forB = b => Object.assign({}, B.cfg(app.db, br.id), pn(b) === pn(br.id) ? {} : { mode: B.cfg(app.db, b).mode });
    const js = c => JSON.stringify(Object.keys(c).sort().map(k => [k, c[k]]));
    const syncB = App.applyToOthers({ app, label: 'إعدادات الباركود', get: b => { const c = B.cfg(app.db, b); if (pn(b) !== pn(br.id)) c.mode = cfg.mode; return js(c); }, put: b => { S['barcode_' + b] = forB(b); } });
    const bt = P.target('bar', br.id), bd = bt ? app.devOfPrinter(bt) : null, way = (m, t) => { S['pts_' + br.id + '_bar'] = CC.clock(); save({ mode: m }, 'طباعة ' + t); };
    const pcBox = app.devFrame('pc', (bd ? bd.name + ' — ' : '') + 'لفرع ' + br.name + ' بس', bt ? [card([line('طريقة الطباعة', h('div', { class: 'chips bcw', style: { margin: 0 } }, chip('مباشر', cfg.mode !== 'drv', () => way('raw', 'مباشر')), chip('عادي', cfg.mode === 'drv', () => way('drv', 'عادي'))), 'لو استيكر التجربة طلع فاضي أو رموز، جرّب التانية')]), app.devPrState(bt, br.id + '_bar')] : h('div', { class: 'note blue', style: { margin: 0 } }, 'اختار طابعة الباركود الأول من الكارت اللي تحت، وطريقة الطباعة هتظهر هنا.'));
    return page({ title: 'إعدادات الباركود', sub: 'لفرع ' + br.name + ' بس', back: true, body: [
      pcBox, App.printerCard(app, 'bar'),
      card([B.preview(it, cfg, this.db, br.id),
        line('المقاس', h('b', null, 'عرض ' + cfg.w + ' × طول ' + cfg.h + ' مم')),
        h('div', { class: 'chips bcw' }, SIZES.map(([w, x]) => chip(w + '×' + x, w === cfg.w && x === cfg.h, () => save({ w, h: x }, 'مقاس ' + w + '×' + x))), chip('مقاس تاني', !std, other)),
        line('الاستيكرات جنب بعض في الرول', h('div', { class: 'chips bcw', style: { margin: 0 } }, [1, 2, 3].map(n => chip(String(n), n === cfg.cols, () => save({ cols: n }, n + ' جنب بعض')))))]),
      card([tg('logo', 'اللوجو'), tg('code', 'الكود'), tg('price', 'السعر'), tg('name', 'اسم الصنف'), tg('dbl', 'الكوتشي (Z) يطبع ضعف العدد', 'استيكر لكل فردة في فاتورة المشتريات')]),
      test, syncB] });
  };

  // ================= sound =================
  let ac = null;
  B.beep = ok => { try { ac = ac || new (G.AudioContext || G.webkitAudioContext)(); if (ac.state === 'suspended') ac.resume(); const t = ac.currentTime; (ok ? [[1850, 0, 0.09]] : [[320, 0, 0.16], [240, 0.2, 0.26]]).forEach(([f, d, l]) => { const o = ac.createOscillator(), g = ac.createGain(); o.type = ok ? 'sine' : 'square'; o.frequency.value = f; g.gain.setValueAtTime(ok ? 0.5 : 0.25, t + d); g.gain.exponentialRampToValueAtTime(0.001, t + d + l); o.connect(g); g.connect(ac.destination); o.start(t + d); o.stop(t + d + l); }); B._beeps = (B._beeps || []).concat(ok ? 1 : 0).slice(-20); } catch (e) { } };
  const pr = (k, d) => { const v = App.pref(k); return v === '' ? d : v === '1'; };
  B.unknown = code => { const b = document.querySelector('.scanbad'); if (b) b.remove(); const e = h('div', { class: 'scanbad' }, h('b', null, 'الكود مش موجود'), h('bdi', { dir: 'ltr' }, code)); document.body.appendChild(e); setTimeout(() => e.remove(), 3200); };

  // ================= the PC's scanner gun: it types like a keyboard, very fast =================
  const KEYS = { Minus: '-', Slash: '/', Period: '.', Space: ' ', NumpadSubtract: '-', NumpadDivide: '/', NumpadDecimal: '.', Equal: '=', NumpadAdd: '+' };
  const keyOf = e => { const c = e.code || ''; let m; if ((m = /^Key([A-Z])$/.exec(c))) return m[1]; if ((m = /^(?:Digit|Numpad)(\d)$/.exec(c))) return m[1]; if (KEYS[c]) return c === 'Minus' && e.shiftKey ? '_' : KEYS[c]; return ''; };
  const Gun = B.gun = {
    buf: null, learn: null, last: null,
    gapMax() { return Math.max(45, Math.min(90, (Number(App.pref('gun_gap')) || 0) * 1.5 + 12)); },
    reset() { this.buf = null; clearTimeout(this._t); },
    top() { const a = G.App; return a.user && a.stack.length ? a.stack[a.stack.length - 1].name : ''; },
    start() { if (this._on || !P.isPC()) return; this._on = true; document.addEventListener('keydown', e => this.key(e), true); },
    key(e) {
      if (e.ctrlKey || e.altKey || e.metaKey) { this.reset(); return; }
      if (e.key === 'Shift' || e.key === 'CapsLock') return;
      const t = e.timeStamp || performance.now(), b = this.buf, end = e.key === 'Enter' || e.key === 'Tab';
      if (end) { if (b && this.done(b, t, e.key === 'Tab' ? 'tab' : 'enter')) { e.preventDefault(); e.stopImmediatePropagation(); } this.reset(); return; }
      const c = keyOf(e); if (!c || e.repeat) { this.reset(); return; }
      if (b && t - b.t[b.t.length - 1] <= (this.learn ? 400 : 140)) { b.s += c; b.t.push(t); } else { const el = document.activeElement, inp = el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA') ? el : null; this.buf = { s: c, t: [t], el: inp, v: inp ? inp.value : '' }; }
      clearTimeout(this._t); const B0 = this.buf;
      // a scanner that sends no Enter at the end
      if (this.learn || App.pref('gun_sfx') === 'none') this._t = setTimeout(() => { if (this.buf === B0) { this.done(B0, 0, 'none'); this.reset(); } }, this.learn ? 600 : 160);
    },
    done(b, t, sfx) {
      if (b.s.length < 3) return false;
      const T = b.t, gaps = T.slice(1).map((x, i) => x - T[i]), avg = gaps.reduce((s, x) => s + x, 0) / gaps.length, mx = Math.max(...gaps);
      if (this.learn) { if (avg > 90) { this.learn(null, b.s); return true; } App.pref('gun_gap', String(Math.round(avg))); App.pref('gun_sfx', sfx); App.pref('gun_ok', '1'); this.put(b); this.got(b.s); this.learn(b.s); return true; }
      if (avg > this.gapMax() || mx > this.gapMax() * 2.5) return false;
      const top = this.top(), a = G.App; if (!a.user || a._lockEl) return false; // the program is locked: nothing is added to the invoice behind
      if (top !== 'sales' && top !== 'gunSet') return false;
      this.put(b); this.got(b.s);
      if (U.overlays.length) { return true; } // a window is open over the invoice: nothing is added behind it
      const code = CC.normCode(b.s), it = a.core.itemByCode(a.branchId, code), snd = pr('gun_snd', true);
      if (top === 'gunSet') { if (snd) B.beep(!!it); a.refresh(); return true; }
      if (!a._saleAdd) return true;
      if (!it || !a._saleAdd(it)) { if (snd) B.beep(false); if (!it) B.unknown(code); return true; }
      if (snd) B.beep(true); return true;
    },
    // what the scanner typed inside a box is taken out of it
    put(b) { const el = b.el; if (!el || !el.isConnected || el.value === b.v) return; el.value = b.v; el.dispatchEvent(new Event('input', { bubbles: true })); },
    got(s) { this.last = { code: CC.normCode(s), ts: Date.now() }; App.pref('gun_ok', '1'); App.pref('gun_last', this.last.code); }
  };
  App.screens.gunSet = function (p) {
    const app = this, no = only(this, 'ماسح الكمبيوتر'); if (no) return no;
    const okk = this.pref('gun_ok') === '1', lc = this.pref('gun_last'), it = lc ? this.core.itemByCode(this.branchId, lc) : null;
    const learn = () => {
      const msg = h('div', { class: 'note blue' }, 'امسح بالماسح أي باركود دلوقتي...');
      const s = sheet('عرّف ماسح جديد', () => [h('div', { class: 'center', style: { color: 'var(--accent)', padding: '8px 0 14px' } }, B.icon('gun', 54)), msg], { onClose: () => { Gun.learn = null; } });
      Gun.learn = (code, slow) => { if (!code) { msg.className = 'note orange'; msg.textContent = 'اللي اتكتب ده جه بالراحة كأنه من الكيبورد (' + slow + '). امسح بالماسح نفسه.'; return; } Gun.learn = null; if (pr('gun_snd', true)) B.beep(true); s.close(); toast('الماسح اتعرّف — قرأ ' + CC.normCode(code)); setTimeout(() => app.refresh(), 300); };
    };
    // another PC: what it read last is asked from it while this screen is open
    const ask = id => { if (p._ask === id) return; p._ask = id; p._live = null; const t0 = Date.now(); (async () => { const t = await app.askOn(); while (t && p._ask === id && app.stack.some(x => x.name === 'gunSet') && Date.now() - t0 < 75000) { const d = await app.whoOn(t), x = d && d.find(y => y.id === id); if (x) { p._live = x; if (app.stack[app.stack.length - 1].name === 'gunSet') app.refresh(); return; } await new Promise(r => setTimeout(r, G.CASHIER_SYNC_MS ? 700 : 2500)); } })().catch(() => { }); };
    return page({ title: 'ماسح الكمبيوتر', back: true, body: [h('div', { style: { maxWidth: '560px', margin: '0 auto' } }, app.devBox('pc', 'الماسح بيوصل بالكمبيوتر بالـ USB، وكل كمبيوتر ليه ضبطه', c => {
      const live = c.me ? null : p._live, ok1 = c.me ? okk : live ? !!live.gok : !!c.live.gun, code = c.me ? lc : live ? live.gl : '', item = c.me ? it : null; if (!c.me) ask(c.id);
      return [card([h('div', { class: 'center', style: { padding: '10px 0 14px' } }, h('div', { style: { color: ok1 ? 'var(--ok)' : 'var(--sub)' } }, B.icon('gun', 58)), h('div', { style: { fontWeight: 800, fontSize: '17px' } }, ok1 ? 'الماسح شغال' : 'لسه ما قراش حاجة'), h('div', { class: 'muted' }, code ? h('span', null, 'آخر قراءة: ', h('bdi', { dir: 'ltr' }, code), c.me ? (item ? ' — ' + item.name : ' — مش موجود في الفرع ده') : '') : c.me ? 'وصّله بالـ USB وامسح أي باركود هنا' : live ? 'الكمبيوتر متصل دلوقتي' : 'آخر قراءة هتظهر لو الكمبيوتر متصل')), c.me ? h('button', { class: 'btn soft block', onclick: () => { vib(); learn(); } }, 'عرّف ماسح جديد (امسح بيه أي باركود)') : h('div', { class: 'muted center' }, 'تعريف ماسح جديد من الكمبيوتر نفسه.')]),
        card([line('صوت مع كل قراءة', sw(!!c.val('gun_snd'), v => { c.set('gun_snd', v, 'صوت الماسح' + (v ? ' شغال' : ' مقفول')); if (v && c.me) B.beep(true); })), line('نفس القطعة مرتين', h('b', null, 'العدد يزيد 1')), line('كود مش موجود', h('b', null, 'صوت مختلف وتنبيه'))])];
    }))] });
  };

  // ================= the phone's camera =================
  const camState = () => { try { const a = AND(); return a && a.cameraState ? a.cameraState() : ''; } catch (e) { return ''; } };
  B.openCam = async () => {
    const md = navigator.mediaDevices; if (!md || !md.getUserMedia) throw Object.assign(new Error('none'), { name: 'NoCamera' });
    const v = { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } };
    const st = await md.getUserMedia({ video: v, audio: false }), tr = st.getVideoTracks()[0];
    try { const c = tr.getCapabilities ? tr.getCapabilities() : {}; if (c.focusMode && c.focusMode.includes('continuous')) await tr.applyConstraints({ advanced: [{ focusMode: 'continuous' }] }); } catch (e) { }
    return st;
  };
  /* o: { title, onCode(code) -> false when it's unknown, list() -> nodes under the picture, okText(), onClose() }
     The same sticker is counted once until the camera leaves it. */
  App.scanCam = (app, o) => {
    if (document.querySelector('.camov')) return null;
    const video = h('video', { muted: true, playsinline: true, autoplay: true }); video.muted = true; video.setAttribute('playsinline', '');
    const hint = h('b', null, o.title), frame = h('div', { class: 'cf' }), list = h('div', { class: 'cl' }), okb = h('button', { class: 'btn block', onclick: () => { vib(10); ctl.close(); } });
    const tb = h('button', { class: 'cb', style: { visibility: 'hidden' }, onclick: () => torch(!lit) }, '⚡'), stage = h('div', { class: 'cv' }, video, frame), msg = h('div', { class: 'cm' });
    const el = h('div', { class: 'camov' }, h('div', { class: 'camh' }, h('button', { class: 'cb', onclick: () => ctl.close() }, icon('x')), hint, tb), stage, h('div', { class: 'cs' }, list, okb));
    let st = null, live = true, lit = false, turn = 0, timer = 0, hold = '', holdT = 0, prev = '', prevT = 0, det = null, busyDet = false;
    const cv = document.createElement('canvas'), cx = cv.getContext('2d', { willReadFrequently: true });
    const draw = () => { list.innerHTML = ''; U.add(list, o.list ? o.list() : null); okb.textContent = o.okText ? o.okText() : 'تمام'; };
    const torch = async on => { try { await st.getVideoTracks()[0].applyConstraints({ advanced: [{ torch: on }] }); lit = on; tb.classList.toggle('on', on); } catch (e) { } };
    const stop = () => { clearTimeout(timer); try { st && st.getTracks().forEach(t => t.stop()); } catch (e) { } st = null; };
    const ctl = { el, close() { if (!live) return; live = false; stop(); document.removeEventListener('visibilitychange', vis); const i = U.overlays.indexOf(ctl); if (i >= 0) U.overlays.splice(i, 1); el.classList.add('out'); setTimeout(() => el.remove(), 200); if (o.onClose) o.onClose(); }, draw };
    const got = code => {
      const t = performance.now(); app.lastTouch = Date.now();
      if (code === hold) { holdT = t; return; } // still on the same sticker
      hold = code; holdT = t; const ok = o.onCode(CC.normCode(code)) !== false;
      frame.className = 'cf ' + (ok ? 'ok' : 'bad'); hint.textContent = ok ? 'اتقرا — امسح اللي بعده' : 'الكود مش موجود';
      if (pr('cam_snd', true)) B.beep(ok); if (pr('cam_vib', true)) vib(ok ? 40 : 160); if (!ok) B.unknown(CC.normCode(code)); draw();
      if (ok && !pr('cam_keep', true)) setTimeout(() => ctl.close(), 350);
    };
    ctl.got = got;
    const tick = () => {
      if (!live) return; if (!el.isConnected || !app.user) { ctl.close(); return; }
      const t0 = performance.now();
      if (st && video.readyState >= 2 && video.videoWidth) {
        // the part of the picture inside the frame, a little wider
        const vw = video.videoWidth, vh = video.videoHeight, sr = stage.getBoundingClientRect(), k = Math.max(sr.width / vw, sr.height / vh), cw = Math.min(vw, sr.width / k), ch = Math.min(vh, sr.height / k * 0.8), z = Math.min(1, 960 / cw), W = Math.round(cw * z), H = Math.round(ch * z);
        if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
        cx.drawImage(video, (vw - cw) / 2, (vh - ch) / 2, cw, ch, 0, 0, W, H);
        const r = B.read(gray(cx, W, H), W, H, turn++), c = Object.keys(r).sort((a, b) => r[b] - r[a])[0];
        if (c) { if (r[c] > 1 || (prev === c && t0 - prevT < 700)) got(c); prev = c; prevT = t0; }
        else if (det && !busyDet) { busyDet = true; det.detect(cv).then(L => { busyDet = false; const x = L && L[0] && L[0].rawValue; if (x && live) { const t = performance.now(); if (prev === x && t - prevT < 900) got(x); prev = x; prevT = t; } }).catch(() => { busyDet = false; det = null; }); }
        if (hold && performance.now() - holdT > 1100) { hold = ''; frame.className = 'cf'; hint.textContent = o.title; }
      }
      timer = setTimeout(tick, Math.max(25, 90 - (performance.now() - t0)));
    };
    const fail = e => {
      if (App.logErr && !(e && (e.name === 'NotAllowedError' || e.name === 'SecurityError'))) App.logErr('camera', e && (e.name + ' ' + e.message));
      stop(); msg.innerHTML = ''; const den = e && (e.name === 'NotAllowedError' || e.name === 'SecurityError'), a = AND();
      const f = h('input', { type: 'file', accept: 'image/*', capture: 'environment', class: 'hidden' }); f.addEventListener('change', async () => { const x = f.files && f.files[0]; f.value = ''; if (!x) return; const u = URL.createObjectURL(x); let c = ''; try { c = await B.readImage(u); } catch (er) { } URL.revokeObjectURL(u); if (c) { hold = ''; got(c); } else toast('مش عارف أقرا الباركود من الصورة، قرّب وصوّر تاني'); });
      U.add(msg, [h('b', null, den ? 'الكاميرا مش مسموح بيها' : 'الكاميرا ما فتحتش'), h('div', null, den ? 'اسمح للبرنامج يستخدم الكاميرا عشان يقرا الباركود.' : 'اتأكد إن مفيش برنامج تاني فاتح الكاميرا، أو صوّر الباركود صورة.'),
        den && a && a.openAppSettings && camState() === 'denied' ? h('button', { class: 'btn', onclick: () => a.openAppSettings() }, 'افتح إعدادات الإذن') : h('button', { class: 'btn', onclick: () => { msg.remove(); begin(); clearTimeout(timer); tick(); } }, 'جرّب تاني'), den ? null : h('button', { class: 'btn soft', onclick: () => f.click() }, 'صوّر الباركود'), f]); stage.appendChild(msg);
    };
    const begin = async () => {
      try {
        const s = await B.openCam(); if (!live) { s.getTracks().forEach(t => t.stop()); return; }
        st = s; video.srcObject = s; try { await video.play(); } catch (e) { }
        try { const c = s.getVideoTracks()[0].getCapabilities && s.getVideoTracks()[0].getCapabilities(); if (c && c.torch) { tb.style.visibility = ''; if (pr('cam_torch', false)) torch(true); } } catch (e) { }
        try { if (G.BarcodeDetector) det = new G.BarcodeDetector({ formats: ['code_128'] }); } catch (e) { det = null; }
      } catch (e) { if (live) fail(e); }
    };
    // in the background the camera is let go
    const vis = () => { if (document.hidden) { stop(); clearTimeout(timer); } else if (live && !st) { msg.remove(); begin(); clearTimeout(timer); tick(); } };
    document.addEventListener('visibilitychange', vis);
    document.body.appendChild(el); U.overlays.push(ctl); draw(); begin(); tick(); return ctl;
  };
  // sales: every read is one piece
  App.scanSale = app => {
    const seen = []; let fresh = '';
    const cart = app.cart, rowOf = id => cart.rows.find(r => { const c = CC.normCode(r.code), it = c && app.core.itemByCode(app.branchId, c); return it && it.id === id; });
    return App.scanCam(app, { title: 'وجّه الكاميرا على الباركود',
      onCode: code => { const it = app.core.itemByCode(app.branchId, code); if (!it || !app._saleAdd || !app._saleAdd(it)) return false; const i = seen.indexOf(it.id); if (i >= 0) seen.splice(i, 1); seen.unshift(it.id); fresh = it.id; return true; },
      list: () => seen.length ? seen.map(id => { const it = app.core.item(id), r = rowOf(id); if (!it || !r) return null; return line(h('span', null, h('bdi', { dir: 'ltr' }, it.code), ' — ' + it.name), h('b', { class: id === fresh ? 't-ok' : '' }, fmt(it.price) + ' ج'), 'العدد ' + r.qty + (id === fresh ? ' — اتضاف دلوقتي' : '')); }) : h('div', { class: 'muted center', style: { padding: '10px' } }, 'كل قطعة تمسحها هتنزل هنا'),
      okText: () => { const t = app._saleTot ? app._saleTot() : null; return t && t.pcs ? 'تمام — ' + t.pcs + ' قطعة (' + fmt(t.total) + ' ج)' : 'تمام'; },
      onClose: () => { app.saveCart(); app.refresh(); } });
  };
  // count: every read adds one to the item
  App.scanCount = (app, c) => {
    const seen = [], core = app.core; let ctl = null;
    ctl = App.scanCam(app, { title: 'جرد بالكاميرا',
      onCode: code => { const it = core.itemByCode(app.branchId, code); if (!it || c.status !== 'open') return false; core.setCountEntry(c.id, it.id, (Number(c.entries[it.id]) || 0) + 1); const i = seen.indexOf(it.id); if (i >= 0) seen.splice(i, 1); seen.unshift(it.id); return true; },
      list: () => seen.length ? seen.map((id, i) => { const it = core.item(id); if (!it) return null; const n = Number(c.entries[id]) || 0; return line(h('span', null, h('bdi', { dir: 'ltr' }, it.code), ' — ' + it.name), stepper(() => Number(c.entries[id]) || 0, v => core.setCountEntry(c.id, id, v)), i ? 'اتعدّ ' + n : 'اتعدّ ' + n + ' لحد دلوقتي'); }) : h('div', { class: 'muted center', style: { padding: '10px' } }, 'كل مسحة بتزوّد قطعة، وتقدر تعدّل العدد هنا'),
      onClose: () => app.refresh() });
    return ctl;
  };
  App.screens.camSet = function () {
    const app = this, no = only(this, 'ماسح الموبايل'); if (no) return no;
    const a = AND(), last = [];
    return page({ title: 'ماسح الموبايل', back: true, body: [app.devBox('phone', 'كاميرا الهاتف، وكل هاتف ليه ضبطه', c => {
      const s = c.me ? camState() : c.live.cam || '', perm = h('b', { class: s === 'granted' ? 't-ok' : s === 'denied' ? 't-bad' : 'muted' }, s === 'granted' ? 'مسموح' : s === 'denied' ? 'مرفوض' : 'هيتطلب أول مرة');
      const tg = (k, t, sub) => line(t, sw(!!c.val(k), v => c.set(k, v, t + (v ? ' شغال' : ' مقفول'))), sub);
      return [card([line('إذن الكاميرا', perm, c.me ? 'البرنامج بيطلبه أول مرة بس' : 'من الهاتف نفسه'), c.me && s === 'denied' && a && a.openAppSettings ? h('button', { class: 'btn soft block', onclick: () => a.openAppSettings() }, 'افتح إعدادات الإذن') : null,
        tg('cam_keep', 'يفضل يمسح ورا بعض', 'الكاميرا ما تقفلش بعد كل قطعة'), tg('cam_torch', 'الكشاف يولّع لوحده'), tg('cam_snd', 'صوت'), tg('cam_vib', 'اهتزاز')]),
      c.me ? h('button', { class: 'btn block', onclick: () => { vib(); App.scanCam(app, { title: 'وجّه الكاميرا على أي باركود', onCode: c => { const it = app.core.itemByCode(app.branchId, c); last.unshift([c, it]); if (last.length > 4) last.pop(); return !!it; }, list: () => last.length ? last.map(([c, it]) => line(h('bdi', { dir: 'ltr' }, c), h('b', { class: it ? 't-ok' : 't-bad' }, it ? it.name : 'مش موجود'))) : h('div', { class: 'muted center', style: { padding: '10px' } }, 'دي تجربة بس، مش بتسجّل حاجة'), onClose: () => app.refresh() }); } }, B.icon('cam', 20), 'جرّب الكاميرا') : h('div', { class: 'muted center', style: { margin: '4px 0 6px' } }, 'تجربة الكاميرا من الهاتف نفسه.')]; })] });
  };
  App.Bar = B;
  Gun.start();
})(window);
