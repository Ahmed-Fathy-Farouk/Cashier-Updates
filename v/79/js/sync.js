/* Online sync between all devices (phones + PCs) through the shop's own Firebase.
   Every change is an operation (a core method call, or a small patch for settings changed on screen).
   Operations get one order in the cloud; every device replays them in that order, so all devices end up the same.
   Offline: operations wait on the device and go up when the internet is back. */
(function (G) {
  'use strict';
  const CC = G.CashierCore, FB = G.FB;
  // program build number (1.29 -> 29): every operation carries it; an older device stops until it updates
  const VER = (() => { try { const a = G.Android; const v = a && a.version ? String(a.version()) : ''; const m = /\.(\d+)/.exec(v); return m ? Number(m[1]) : 0; } catch (e) { return 0; } })();
  // the way the numbers are counted and saved. It goes up only when that changes: then the older devices must stop and update.
  // A version with the same number works beside the older ones (tools/datacheck.js watches it at every build).
  const DATA = 79;
  const CHUNK = 250000; // chars per cloud doc (Arabic text is 2 bytes per char; a doc holds 1 MB)
  const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const clone = o => JSON.parse(JSON.stringify(o));
  const pad = n => String(n).padStart(10, '0');
  const A = () => G.Android || null;

  // ---------- local files ----------
  const file = {
    load(name) { const a = A(); try { if (a && a.loadFile) return a.loadFile(name) || ''; return localStorage.getItem('F' + name) || ''; } catch (e) { return ''; } },
    save(name, s) { const a = A(); try { if (a && a.saveFile) return a.saveFile(name, s) !== false; localStorage.setItem('F' + name, s); return true; } catch (e) { return false; } }
  };
  const pref = (k, v) => { const a = A(); if (v === undefined) { try { return a ? (a.getPref(k) || '') : (localStorage.getItem('P' + k) || ''); } catch (e) { return ''; } } try { if (a) a.setPref(k, String(v)); else localStorage.setItem('P' + k, String(v)); } catch (e) { } };

  // ---------- serializing call arguments (undefined kept) ----------
  const U = '\u0000u';
  const ser = args => JSON.parse(JSON.stringify(Array.from(args).map(a => a === undefined ? U : a)));
  const deser = a => clone(a).map(x => x === U ? undefined : x);

  // ---------- patches (settings changed directly on screen) ----------
  const isRecArr = a => Array.isArray(a) && a.length > 0 && a.every(x => x && typeof x === 'object' && !Array.isArray(x) && x.id != null);
  function diff(a, b, path, ops, depth) {
    if (a === b) return;
    const ta = typeof a, tb = typeof b;
    if (ta !== 'object' || tb !== 'object' || a === null || b === null) { if (JSON.stringify(a) !== JSON.stringify(b)) ops.push(b === undefined ? { p: path, del: 1 } : { p: path, v: clone(b) }); return; }
    const sa = JSON.stringify(a), sb = JSON.stringify(b); if (sa === sb) return;
    if (depth > 5) { ops.push({ p: path, v: clone(b) }); return; }
    if (Array.isArray(a) && Array.isArray(b)) {
      if ((isRecArr(a) || !a.length) && isRecArr(b)) {
        const ia = {}; a.forEach(x => { ia[x.id] = x; });
        const ib = {}; b.forEach(x => { ib[x.id] = x; });
        const sub = [];
        a.forEach(x => { if (!(x.id in ib)) sub.push({ p: path, id: x.id, del: 1 }); });
        b.forEach(x => { if (!(x.id in ia)) sub.push({ p: path, id: x.id, v: clone(x) }); else if (JSON.stringify(ia[x.id]) !== JSON.stringify(x)) sub.push({ p: path, id: x.id, v: clone(x) }); });
        // order changed too (or too many changes): send the whole list
        const kept = a.filter(x => x.id in ib).map(x => x.id).concat(b.filter(x => !(x.id in ia)).map(x => x.id));
        if (kept.join('|') !== b.map(x => x.id).join('|') || sub.length > 50) ops.push({ p: path, v: clone(b) }); else sub.forEach(o => ops.push(o));
        return;
      }
      ops.push({ p: path, v: clone(b) }); return;
    }
    if (Array.isArray(a) !== Array.isArray(b)) { ops.push({ p: path, v: clone(b) }); return; }
    const keys = new Set(Object.keys(a).concat(Object.keys(b)));
    keys.forEach(k => { if (!(k in b)) ops.push({ p: path.concat(k), del: 1 }); else diff(a[k], b[k], path.concat(k), ops, depth + 1); });
  }
  function applyOps(db, ops) {
    ops.forEach(o => {
      let t = db; const p = o.p;
      if (o.id != null) {
        for (const k of p) { if (t[k] == null) t[k] = []; t = t[k]; }
        if (!Array.isArray(t)) return;
        const i = t.findIndex(x => x && x.id === o.id);
        if (o.del) { if (i >= 0) t.splice(i, 1); } else if (i >= 0) t[i] = clone(o.v); else t.push(clone(o.v));
        return;
      }
      if (!p.length) return;
      for (let j = 0; j < p.length - 1; j++) { if (t[p[j]] == null || typeof t[p[j]] !== 'object') t[p[j]] = {}; t = t[p[j]]; }
      const k = p[p.length - 1];
      if (o.del) { if (Array.isArray(t)) t.splice(k, 1); else delete t[k]; } else t[k] = clone(o.v);
    });
  }
  // only the parts the screens change directly are compared (the big lists change only through operations)
  const DIRECT = ['settings', 'branches', 'users', 'categories', 'expenseCats', 'oldMonths'];

  // what an edit touches: if the founder's phone and another device change the same thing without seeing each other, the founder's phone wins
  const KEYS = {
    setSellerDefaults: () => 'sdef', savePerms: a => 'perms:' + a[1], setOpeningCash: a => 'open:' + a[1], foundItem: a => a[3] && a[3].id ? 'found:' + a[3].id : '',
    savePartner: a => a[2] && a[2].id ? 'partner:' + a[2].id : '', setCatHidden: a => 'cathid:' + a[1], saveUser: a => a[1] && a[1].id ? 'user:' + a[1].id : '',
    applyHoursAll: () => 'hours', updateBranch: a => 'branch:' + a[1], editInvoice: a => 'inv:' + a[0], cancelInvoice: a => 'inv:' + a[0],
    updateCategory: a => 'cat:' + a[1], moveCategory: () => 'catorder', applyCatsAll: () => 'catorder', cancelReturn: a => 'ret:' + a[0], editReturn: a => 'ret:' + a[0],
    cancelPurchase: a => 'pur:' + a[0], editPurchase: a => 'pur:' + a[0], saveItem: a => a[2] && a[2].id ? 'item:' + a[2].id : '', saveExpenseCat: a => a[2] && a[2].id ? 'ecat:' + a[2].id : '',
    cancelExpense: a => 'exp:' + a[0], editExpense: a => 'exp:' + a[0], transferExpense: a => 'exp:' + a[1], setClockCfg: () => 'clock', setDistribution: a => 'dist:' + a[1] + a[2], hrSaveStaff: a => a[1] && a[1].id ? 'hrs:' + a[1].id : '', hrEdit: a => 'hrd:' + a[1] + a[2], hrSet: () => 'hrset', editMonthClose: a => 'mon:' + a[1] + a[2]
  };
  const opKey = o => 'p:' + o.p.slice(0, 3).join('/') + (o.id != null ? '#' + o.id : '');
  const S = {
    app: null, core: null, conf: null, confCore: null, shadow: null,
    confSeq: 0, pending: [], snapSeq: 0, linked: false, dev: null, head: null, _incN: 0,
    busy: false, timer: 0, lastPull: 0, status: 'off', err: '', n: 0, devPollN: 0,
    printFor: [], listeners: [],

    // ---------- context of an operation ----------
    devCode() { return (FB.Auth.uid || pref('dev_id') || 'x').slice(0, 8); },
    ctx() {
      const d = this.dev || {};
      // two operations never share a moment (their records' ids are made from it)
      const K = G.CashierClock; if (K) { K.tick(); K.soon(); }
      const n0 = CC.clock ? CC.clock() : Date.now(); const t = Math.max(n0, this._lastTs && this._lastTs - n0 < 1000 ? this._lastTs + 1 : 0); this._lastTs = t;
      return { id: this.devCode() + Date.now().toString(36) + (++this.n).toString(36), ts: t, dev: this.devCode(), n: 0, letter: d.letter || '', main: d.mainOf || [] };
    },
    exec(core, c, seq) {
      const ctx = Object.assign({}, c.ctx, { n: 0, v: c.v });
      const db = core.db; const prio = db.settings && db.settings.prioDev;
      const P = db.syncPrio || (db.syncPrio = {});
      const mine = !!prio && c.ctx.dev === prio;
      const fresh = k => !!k && !mine && c.base != null && (P[k] || 0) > c.base;
      this._xerr = ''; CC.setCtx(ctx); core._noRec = true; core._depth = 0;
      try {
        if (c.m === 'patch') {
          const ops = c.a[0].filter(o => !fresh(opKey(o)));
          applyOps(db, ops);
          if (seq && mine) ops.forEach(o => { P[opKey(o)] = seq; });
          return ops.length === c.a[0].length;
        }
        if (typeof core[c.m] !== 'function') { if (c.v > VER && VER) this._strange = c.v; return false; }
        const k = KEYS[c.m] ? KEYS[c.m](c.a) : '';
        if (fresh(k)) return false;
        const a = deser(c.a);
        if (core.db._miss && CC.mutators().has(c.m)) { core.prepare(c.m, [a, c.ctx.ts]); }
        core[c.m].apply(core, a);
        if (seq && mine && k) P[k] = seq;
        return true;
      } catch (e) { if (e.old) throw e; this._xerr = e.message || 'x'; return false; } finally { CC.setCtx(null); core._noRec = false; }
    },
    // two devices without internet did something to the same record: the first that arrives wins, the other is refused — say so
    noteRefused(c) {
      const why = this._xerr; if (this.gone && why && c) (this._ref || (this._ref = {}))[c.id] = why;
      if (!why || !c || c.x || c.v < 58 || (CC.clock ? CC.clock() : Date.now()) - c.ctx.ts > 3 * 86400000) return;
      if (!/^(create|cancel|edit|add|transfer|cashOp|itemCount|adjustStock|approveCount|partner|setDistribution)/.test(c.m)) return;
      let L = []; try { L = JSON.parse(pref('sync_refused') || '[]'); } catch (e) { L = []; }
      if (L.some(x => x.id === c.id)) return; let t = ''; try { t = this.app.refusedText(c); } catch (e) { t = 'عملية'; }
      L.push({ id: c.id, ts: c.ctx.ts, dev: c.ctx.dev, t, why, u: (c.a || []).map(a => (a && typeof a === 'object' ? a.userId : a)).find(a => typeof a === 'string' && this.confCore.user(a)) || '' });
      try { pref('sync_refused', JSON.stringify(L.slice(-20))); } catch (e) { } this.ntRefused(L[L.length - 1]); setTimeout(() => { try { this.app.showRefused(); } catch (e) { } }, 300);
    },
    mkCore(db) { const c = new CC.Core(db); c.io = { sums: miss => this.cstore().sums(miss) }; c._noRec = true; return c; },

    // ---------- hooking the core ----------
    attach(app) {
      this.app = app; this.core = app.core; if (CC.setClockSrc) CC.setClockSrc(() => app.core.db.settings && app.core.db.settings.clock);
      const proto = CC.Core.prototype, self = this;
      CC.mutators();
      const skip = new Set(['constructor', 'migrate', 'changed', 'log', 'stamp']);
      // the operations that can change the data (they call changed(), themselves or through another one)
      const src = {}; Object.getOwnPropertyNames(proto).forEach(n => { const d = Object.getOwnPropertyDescriptor(proto, n); if (d && typeof d.value === 'function' && n !== 'constructor') src[n] = String(d.value); });
      const changes = this._changes || (this._changes = (() => { const S0 = new Set(Object.keys(src).filter(n => src[n].includes('this.changed('))); for (let more = true; more;) { more = false; Object.keys(src).forEach(n => { if (S0.has(n)) return; const re = /this\.([A-Za-z_]\w*)\(/g; let m; while ((m = re.exec(src[n]))) if (S0.has(m[1])) { S0.add(n); more = true; break; } }); } return S0; })());
      Object.getOwnPropertyNames(proto).forEach(name => {
        const d = Object.getOwnPropertyDescriptor(proto, name);
        if (skip.has(name) || !d || typeof d.value !== 'function' || d.value._wrapped) return;
        const orig = d.value;
        const w = function () {
          if (this._noRec || this._depth || !self.linked || this !== self.core) {
            this._depth = (this._depth || 0) + 1;
            try { return orig.apply(this, arguments); } finally { this._depth--; }
          }
          if (name === 'createPurchase' && arguments[0] && Array.isArray(arguments[0].images)) arguments[0].images = arguments[0].images.map(x => self.imgPut(x));
          if (name === 'purchaseImages' && Array.isArray(arguments[2])) arguments[2] = arguments[2].map(x => self.imgPut(x));
          // settings changed on the screen just before go up first, on their own
          const mut = changes.has(name); if (mut) self.beforeSave();
          const ctx = self.ctx(); CC.setCtx(ctx); this._depth = 1; this._chg = false;
          let r, err = null;
          try { r = orig.apply(this, arguments); } catch (e) { err = e; } finally { this._depth = 0; CC.setCtx(null); }
          if (this._chg) { if (!mut) self._needRebuild = true; self.record(name, arguments, ctx, !!err); self.mark(); }
          if (err) throw err;
          return r;
        };
        w._wrapped = true; w._orig = orig; proto[name] = w;
      });
      this.load();
    },
    record(m, args, ctx, bad) {
      const c = { id: ctx.id, m, a: ser(args), ctx: { ts: ctx.ts, dev: ctx.dev, letter: ctx.letter, main: ctx.main }, v: VER, dv: DATA, base: this.confSeq }; if (bad) c.x = 1; // refused here too (the user already saw why)
      this.pending.push(c);
      // owner PIN: the key that lets the owner open the program on a new device without approval
      if (m === 'changePin' || (m === 'saveUser' && args[1] && args[1].pin)) {
        const uid = m === 'changePin' ? args[0] : (args[1].id || (this.core.db.users.find(u => u.name === String(args[1].name || '').trim()) || {}).id);
        const pin = CC.toEn(String(m === 'changePin' ? args[1] : args[1].pin)).replace(/\D/g, '');
        const u = this.core.user(uid); if (u && (u.role === 'owner' || u.role === 'viewer') && pin) this.queueKey(uid, pin);
      }
      this.saveMeta(); this.kick();
    },
    // the settings as the operations left them (what differs later was changed directly on the screen)
    mark() { const db = this.core.db, o = {}; DIRECT.forEach(k => { if (db[k] !== undefined) o[k] = clone(db[k]); }); this.shadow = o; },
    // settings changed directly on screen: compare with what the operations give
    beforeSave() {
      if (!this.linked || !this.shadow) return;
      const db = this.core.db, ops = [];
      DIRECT.forEach(k => diff(this.shadow[k], db[k], [k], ops, 1));
      if (!ops.length) return;
      const ctx = this.ctx();
      const c = { id: ctx.id, m: 'patch', a: [ops], ctx: { ts: ctx.ts, dev: ctx.dev, letter: ctx.letter, main: ctx.main }, v: VER, dv: DATA, base: this.confSeq };
      this.pending.push(c); applyOps(this.shadow, ops); this.saveMeta(); this.kick();
    },

    // ---------- local state ----------
    load() {
      this.linked = pref('sync_linked') === '1';
      if (!this.linked) return;
      try { this.dev = JSON.parse(pref('sync_dev') || 'null'); } catch (e) { this.dev = null; }
      let meta = {}; try { meta = JSON.parse(file.load('sync-meta.json') || '{}'); } catch (e) { meta = {}; }
      this.confSeq = meta.confSeq || 0; this.snapSeq = meta.snapSeq || 0; this.pending = meta.pending || []; const mine = this.pending.slice();
      let conf = null; try { conf = this.cstore().load(); } catch (e) { conf = null; }
      // this device lost its files: the data comes from the cloud again (what it hadn't sent yet is kept)
      if ((!conf || !(conf.users || []).length) && !this.core.db.users.length) { this.lost = true; this._keep = mine; }
      if (!conf) { conf = clone(this.core.db); this.pending = []; }
      this.setConf(conf);
      this.rebuild(false);
    },
    // the confirmed copy is saved by month too (see store.js)
    cstore() { if (!this._cst) this._cst = G.CashierStore ? G.CashierStore.make({ prefix: 'scf-', readMain: () => file.load('sync-conf.json'), writeMain: x => file.save('sync-conf.json', x), read: n => file.load(n), write: (n, x) => file.save(n, x) }) : null; return this._cst; },
    setConf(conf) { this.conf = conf; this.confCore = this.mkCore(conf); // its loader comes with track()
      const st = this.cstore(); if (st) st.track(this.confCore); },
    saveConf() { const st = this.cstore(); if (st) st.save(this.conf, 'fast'); else file.save('sync-conf.json', JSON.stringify(this.conf)); },
    saveMeta() { if (!this.linked) return; file.save('sync-meta.json', JSON.stringify({ confSeq: this.confSeq, snapSeq: this.snapSeq, pending: this.pending })); },
    // the data on screen = confirmed + my operations that didn't reach the cloud yet
    // the "who wins" record must be the same on the screen copy as on the confirmed copy
    prioCopy() { const P = this.conf && this.conf.syncPrio; if (!P) return; const s0 = JSON.stringify(P); if (this.core && this.core.db) this.core.db.syncPrio = JSON.parse(s0); },
    rebuild(intoApp) {
      if (intoApp !== false) this._needRebuild = false;
      // the months open on the screen stay open
      if (this.conf._miss && intoApp !== false) { const mine = this.core.db._miss || [], x = this.conf._miss.filter(m => !mine.includes(m)); if (x.length) this.confCore.needOld(x[0]); }
      let cur, core;
      for (let i = 0; ; i++) {
        cur = clone(this.conf); core = this.mkCore(cur);
        try { this.pending.forEach(c => { this.exec(core, c); }); break; } catch (e) { if (!e.old || i > 5) throw e; this.confCore.needOld(e.old === '0' ? '' : e.old); }
      }
      if (this.app && this.app.store && (this.app.store.opened || (this._cst && this._cst.opened))) this.app.store.all();
      if (intoApp !== false) {
        const db = this.core.db;
        Object.keys(db).forEach(k => { delete db[k]; }); Object.assign(db, cur);
        Object.keys(this.core).forEach(k => { if (k[0] === '_' && !['_depth', '_chg', '_noRec'].includes(k)) this.core[k] = null; });
        this.core.migrate();
      } else {
        const db = this.core.db; Object.keys(db).forEach(k => { delete db[k]; }); Object.assign(db, cur); this.core.migrate();
      }
      this.mark();
    },

    // ---------- loop ----------
    start() {
      if (!this.linked) return;
      clearInterval(this.timer);
      // the PC checks the cloud by Cairo time: 3pm-2am every 8s, 2am-5am every 10s, 5am-11am every minute, 11am-3pm every 15s.
      // Whenever there is work (someone touched this PC, or something came from another device, in the last 10 minutes): every 8s
      const pcEvery = () => { const hr = CC.cairoParts(CC.clock ? CC.clock() : Date.now()).h; if (this.atWork()) return 8000; return hr >= 5 && hr < 11 ? 60000 : hr >= 11 && hr < 15 ? 15000 : (hr >= 15 || hr < 2) ? 8000 : 10000; };
      const every = () => G.CASHIER_SYNC_MS || (this.isPC() ? pcEvery() : 15000);
      const tick = () => { if (G.document && G.document.hidden && !this.isPC()) return; this.sync(); };
      this.timer = setInterval(tick, G.CASHIER_SYNC_MS || 1000);
      this._every = every;
      setTimeout(() => this.sync(true), 300);
      if (G.document) G.document.addEventListener('visibilitychange', () => { if (!G.document.hidden) this.sync(true); });
    },
    atWork() { return Date.now() - Math.max((this.app && this.app.lastTouch) || 0, this._actAt || 0) < 10 * 60000; },
    isPC() { const a = A(); return !!(a && a.isDesktop && a.isDesktop()); },
    kick() { clearTimeout(this._kick); this._kick = setTimeout(() => this.sync(true), 800); },
    async sync(force) {
      if (this.blocked) { if (G.CashierPrint && G.CashierPrint.onBlocked) G.CashierPrint.onBlocked(this).catch(() => { }); return; }
      if (!this.linked || this.busy) { if (this.busy) this._again = true; return; }
      if (!force && Date.now() - this.lastPull < this._every() - 200 && !this.pending.length) return;
      this.busy = true;
      try {
        this.lastPull = Date.now();
        const ok = await this.pullPush();
        this.setStatus(ok ? (this.pending.length ? 'wait' : 'ok') : 'off');
        if (ok && Date.now() - (this._okAt || 0) > 60000) { this._okAt = Date.now(); pref('sync_okat', String(CC.clock ? CC.clock() : Date.now())); }
        if (ok && this.gone) { if (!this.pending.length) await this.goneDone(); }
        else if (ok) { await this.afterSync(); if (this.app && this.app.applyDayNotif) this.app.applyDayNotif(); }
      } catch (e) { this.err = String(e && e.message || e); this.setStatus('off'); }
      finally { this.busy = false; if (this._again) { this._again = false; setTimeout(() => this.sync(true), 200); } }
    },
    setStatus(s) { this.status = s; this.listeners.forEach(f => { try { f(s); } catch (e) { } }); },
    async pullPush() {
      for (let round = 0; round < 6; round++) {
        const h = await FB.get('sys/head'); if (!h.ok) { if (h.status === 403) await this.amIGone(true); return false; }
        this.head = h.doc || { seq: 0 };
        // a device was taken off just now (or this is the first look since the program opened): is it this one? Asked before anything is sent
        { const g = String(this.head.g || 0); if (this._g !== g) { const r = await this.amIGone(false); if (r === 'net' || r === 'gone') return false; this._g = g; } }
        const hs = [this.head.seq, this.head.req].concat(Object.keys(this.head).filter(k => /^p_/.test(k)).sort().map(k => this.head[k])).join('|'); if (this._hs !== undefined && this._hs !== hs) this._actAt = Date.now(); this._hs = hs;
        // the iPhone version always runs exactly the version the shop is on (it moves by itself)
        if (G.CashierWeb && this.head.ver && this.head.ver < VER && !this.gone) { this.webMove(this.head.ver); return false; }
        // the iPhone takes a small update by itself too, when nobody is logged in
        if (G.CashierWeb && VER && (this.head.ver || 0) > VER && !(this.app && this.app.user) && !this.pending.length) { this.webMove(this.head.ver); }
        if (VER && (this.head.dv || 0) > DATA && this.gone) { await this.pushBlocked(h); this.pending = this.pending.filter(c => !c.sent); return true; }
        if (VER && (this.head.dv || 0) > DATA) { await this.pushBlocked(h); this.block(this.head.ver || 1); return true; }
        if (VER && h.doc && ((this.head.ver || 0) < VER || (this.head.dv || 0) < DATA)) { await FB.commit([{ set: 'sys/head', data: { ver: Math.max(VER, this.head.ver || 0), dv: DATA }, mask: ['ver', 'dv'] }]); }
        if ((this.head.seq || 0) > this.confSeq) { const ok = await this.pull(this.head.seq); if (!ok) return false; continue; }
        if (!this.pending.length) return true;
        // my operations get the next numbers, only if nobody wrote in between (else read again)
        this.beforeSave();
        const batch = []; let size = 0;
        for (const c of this.pending.filter(x => !x.sent)) { const s = JSON.stringify(c).length; if (batch.length && (size + s > 2000000 || batch.length >= 120)) break; batch.push(c); size += s; }
        const writes = []; let seq = this.confSeq;
        batch.forEach(c => {
          seq++; const p = JSON.stringify(c);
          if (p.length <= CHUNK) writes.push({ set: 'cmds/' + pad(seq), data: { seq, id: c.id, dev: c.ctx.dev, p }, exists: false });
          else { const parts = Math.ceil(p.length / CHUNK); writes.push({ set: 'cmds/' + pad(seq), data: { seq, id: c.id, dev: c.ctx.dev, parts }, exists: false }); for (let i = 0; i < parts; i++) writes.push({ set: 'cmdp/' + pad(seq) + '_' + i, data: { d: p.slice(i * CHUNK, (i + 1) * CHUNK) } }); }
        });
        const hw = { set: 'sys/head', data: { seq }, mask: ['seq'] };
        if (h.doc) hw.ut = h.doc._ut; else hw.exists = false;
        writes.push(hw);
        const r = await FB.commit(writes);
        if (r.ok) {
          let q = this.confSeq; batch.forEach(c => { if (!this.exec(this.confCore, c, ++q)) { this._needRebuild = true; this.noteRefused(c); } });
          this.prioCopy();
          this.confSeq = seq; this.pending = this.pending.filter(c => !batch.includes(c));
          this.saveConf(); this.saveMeta();
          continue;
        }
        if (r.err === 'offline') return false;
        // somebody else wrote first: read again and retry
      }
      return true;
    },
    async pull(upTo) {
      let changed = false;
      // nothing of mine waiting: the screen data = the confirmed data, so new operations are applied to it directly (no full copy)
      this.beforeSave(); const inc = !this.pending.length && !!this.shadow && !this._needRebuild;
      while (this.confSeq < upTo) {
        const q = await FB.query('cmds', [['seq', '>', this.confSeq]], 'seq', 150);
        if (!q.ok) return false;
        if (!q.docs.length) break;
        if (inc) this.beforeSave();
        for (const d of q.docs) {
          if (d.seq !== this.confSeq + 1) break;
          let p = d.p;
          if (d.parts) { if (inc) this.mark(); p = ''; for (let i = 0; i < d.parts; i++) { const g = await FB.get('cmdp/' + pad(d.seq) + '_' + i); if (!g.ok || !g.doc) return false; p += g.doc.d; } if (inc) this.beforeSave(); }
          let c = null; try { c = JSON.parse(p); } catch (e) { c = null; }
          if (c && VER && ((c.dv || 0) > DATA || (c.v > VER && c.m !== 'patch' && typeof this.core[c.m] !== 'function'))) { if (inc) this.mark(); this.block(c.v); return true; }
          const P0 = inc ? JSON.stringify(this.conf.syncPrio || {}) : '';
          if (c && !this.exec(this.confCore, c, d.seq)) this.noteRefused(c);
          if (c && inc) { this.core.db.syncPrio = JSON.parse(P0); this.exec(this.core, c, d.seq); }
          this.confSeq = d.seq; changed = true;
          const i = c ? this.pending.findIndex(x => x.id === c.id) : -1; if (i >= 0) this.pending.splice(i, 1);
        }
        if (inc) this.mark();
        if (q.docs.length < 150) break;
      }
      if (changed) {
        this.saveConf(); this.saveMeta();
        if (inc && !this.pending.length && ++this._incN % 200) { /* already applied */ } else this.rebuild(true);
        this.app.flushLocal && this.app.flushLocal();
        this.remoteChanged();
      }
      return true;
    },
    remoteChanged() {
      const app = this.app; if (!app || !app.user) return;
      // the logged-in user may have been changed or removed on another device
      const u = app.core.user(app.realUser ? app.realUser.id : app.user.id);
      if (!u || u.active === false || u.deleted) { app.logout(); return; }
      app.user = app.core.user(app.user.id) || u; app.realUser = u;
      const busy = () => { const ae = G.document && G.document.activeElement; return ae && /INPUT|TEXTAREA|SELECT/.test(ae.tagName); };
      const go = () => { if (busy()) { this._rt = setTimeout(go, 1500); return; } try { app.refresh(); } catch (e) { } };
      clearTimeout(this._rt); go();
    },
    async afterSync() {
      const h = this.head || {};
      // the program's clock looks at the internet's time (see clock.js)
      if (G.CashierClock && (G.CashierClock.need || G.CashierClock.age() > 10 * 60000)) G.CashierClock.check(true);
      // my device doc (approval, letter, main branches), every few rounds
      // owner rights given for a session that ended (logged out, or the program closed) are taken back
      if (pref('sync_elev') === '1') { const ru = this.app && this.app.realUser; if (!ru || ru.role !== 'owner') await this.unelevate(); }
      if (++this.devPollN === 1 || Date.now() - (this._devAt || 0) > (G.CASHIER_SYNC_MS ? 3000 : 120000)) { this._devAt = Date.now();
        const r = await this.amIGone(false); if (r === 'gone' || r === 'up') { if (r === 'up') this._again = true; return; }
      }
      await this.pushImgs();
      // the phone that set up the shop wins when two devices change the same thing at once
      if (this.dev && this.dev.founder && this.conf && this.conf.settings && this.conf.settings.prioDev !== this.devCode() && !(this.core.db.settings || {}).prioDev) { this.core.db.settings.prioDev = this.devCode(); this.app.save(); }
      const me = this.app && this.app.realUser;
      const owner = me && me.role === 'owner';
      if (owner) {
        await this.pushKeys();
        await this.updateDir();
        if (this.confSeq - this.snapSeq >= 400 && !this.pending.length) await this.snapshot();
        if ((h.req || 0) !== this._req) { this._req = h.req || 0; await this.checkRequests(); }
        if ((h.e || 0) !== this._en && this.app.Err && this.app.Err.pull) { if (await this.app.Err.pull()) this._en = h.e || 0; }
        if ((h.n || 0) !== this._nt && this.app.ntLoad) { if (await this.app.ntLoad()) this._nt = h.n || 0; }
      }
      await this.pushNt();
      if (this.app.devSync) await this.app.devSync(h);
      if (G.CashierPrint) await G.CashierPrint.onSync(this, h);
    },
    // a newer program is running on another device: stop here (my operations still go up) until this device updates
    webMove(v) { if (this._moving) return; this._moving = true; G.CashierWeb.switchTo(v).then(r => { this._moving = false; if (r === 'none') if (this.head && this.head.ver < VER) this.block(-1); }).catch(() => { this._moving = false; }); },
    // may this device move to a new version by itself? only the program owner's phone; the others follow it
    leads() { if (!this.linked) return true; if (this.isPC() || G.CashierWeb) return false; const d = this.dev || {}; return !!d.owner && !!this.app && !!this.app.core && this.app.core.isMain({ id: d.userId }); },
    block(v) {
      if (this.blocked) return; this.blocked = v || 1; this.newer = true; if (G.CashierPrint) G.CashierPrint.forceStat();
      try { this.app && this.app.flushLocal && this.app.flushLocal(); } catch (e) { }
      if (this.app && this.app.syncBlocked) this.app.syncBlocked(v);
    },
    async pushBlocked(h) {
      const list = this.pending.filter(x => !x.sent); if (!list.length) return;
      let seq = h.doc.seq || 0; const writes = [];
      list.slice(0, 100).forEach(c => { seq++; const p = JSON.stringify(c); if (p.length <= CHUNK) writes.push({ set: 'cmds/' + pad(seq), data: { seq, id: c.id, dev: c.ctx.dev, p }, exists: false }); else { const parts = Math.ceil(p.length / CHUNK); writes.push({ set: 'cmds/' + pad(seq), data: { seq, id: c.id, dev: c.ctx.dev, parts }, exists: false }); for (let i = 0; i < parts; i++) writes.push({ set: 'cmdp/' + pad(seq) + '_' + i, data: { d: p.slice(i * CHUNK, (i + 1) * CHUNK) } }); } });
      writes.push({ set: 'sys/head', data: { seq }, mask: ['seq'], ut: h.doc._ut });
      const r = await FB.commit(writes);
      if (r.ok) { list.slice(0, 100).forEach(c => { c.sent = true; }); this.saveMeta(); }
    },
    ver() { return VER; }, data() { return DATA; },
    // ---------- invoice photos: kept in the cloud, downloaded only when someone opens them ----------
    imgPut(src) {
      if (typeof src !== 'string' || !/^data:image\//.test(src) || !this.linked) return src;
      const id = CC.sha256(src).slice(0, 24);
      file.save('img-' + id, src);
      let q = []; try { q = JSON.parse(pref('sync_imgs') || '[]'); } catch (e) { q = []; } if (!q.includes(id)) q.push(id); pref('sync_imgs', JSON.stringify(q));
      return 'img:' + id;
    },
    async pushImgs() {
      let q = []; try { q = JSON.parse(pref('sync_imgs') || '[]'); } catch (e) { q = []; } if (!q.length) return;
      for (const id of q.slice()) {
        const d = file.load('img-' + id); if (!d) { q = q.filter(x => x !== id); continue; }
        const parts = Math.ceil(d.length / CHUNK); const w = [];
        for (let i = 0; i < parts; i++) w.push({ set: 'snaps/img_' + id + '_' + i, data: { d: d.slice(i * CHUNK, (i + 1) * CHUNK), parts } });
        const r = await FB.commit(w); if (!r.ok) break;
        q = q.filter(x => x !== id); pref('sync_imgs', JSON.stringify(q));
      }
    },
    async imgGet(ref) {
      if (typeof ref !== 'string' || ref.indexOf('img:') !== 0) return ref;
      const id = ref.slice(4); const local = file.load('img-' + id); if (local) return local;
      const g = await FB.get('snaps/img_' + id + '_0'); if (!g.ok || !g.doc) return '';
      let d = g.doc.d; for (let i = 1; i < (g.doc.parts || 1); i++) { const x = await FB.get('snaps/img_' + id + '_' + i); if (!x.ok || !x.doc) return ''; d += x.doc.d; }
      file.save('img-' + id, d); return d;
    },
    // ---------- a device the shop's owner took off ----------
    // looks at this device's own document: '' still in the shop, 'net' no answer, 'up' sends what it has then leaves, 'gone' it left
    async amIGone(refused) {
      const d = await FB.get('devices/' + FB.Auth.uid); if (!d.ok) return 'net'; const x = d.doc;
      if (x && x.approved === true && !x.gone) { this.dev = x; this._devAt = Date.now(); pref('sync_dev', JSON.stringify(x)); return refused ? 'net' : ''; }
      if (x && x.gone && x.approved === true) { this.goneStart(x); return 'up'; }
      if (x && x.gone) { await this.wipe(); this.left('now', 0); return 'gone'; }
      // taken off the old way (its document was deleted): what it didn't send is kept, for the day it's accepted again.
      // Another account than the one that joined = the phone lost its account, nobody took it off: nothing is erased
      // Erasing needs three things: the cloud refused the shop's data, said itself that this device isn't there, and said it twice
      if (!x && this.dev && this.dev._id === FB.Auth.uid) {
        if (!refused || !d.sure) return 'net'; await new Promise(r => setTimeout(r, 1500)); const d2 = await FB.get('devices/' + FB.Auth.uid); if (!d2.ok || d2.doc || !d2.sure) return 'net';
        this.beforeSave(); const L = this.pending.filter(c => !c.sent && !c.x), lines = L.map(c => this.goneLine(c, 0)); await this.wipe();
        if (L.length) file.save('late.json', JSON.stringify({ L, lines })); this.left('old', L.length); return 'gone';
      }
      this.removed(); return 'gone';
    },
    // one operation in plain words, for the owner's notice (with its record, so it opens from there)
    goneLine(c, ts) {
      const app = this.app, db = this.core.db, a = c.a || []; let x = {}; try { x = app.pendingText.call(Object.assign(Object.create(app), { isBoss: () => true }), c) || {}; } catch (e) { }
      const pre = c.ctx.ts.toString(36) + c.ctx.dev; let k = '', id = '';
      for (const [n, L] of [['inv', db.invoices], ['ret', db.returns], ['exp', db.expenses], ['pur', db.purchases]]) { const r = (L || []).slice(-3000).find(r => r && typeof r.id === 'string' && (r.id.startsWith(pre) || (/^(edit|cancel|transfer)/.test(c.m) && (r.id === a[0] || r.id === a[1])))); if (r) { k = n; id = r.id; break; } }
      return { id: c.id, t: x.t || 'عملية', d: String(x.d || '').slice(0, 80), v: x.v == null || isNaN(x.v) ? '' : x.v, b: x.br || '', w: x.who && this.core.user(x.who) ? app.userName(x.who) : '', at: c.ctx.ts, k, r: id, l: ts && c.ctx.ts > ts ? 1 : 0 };
    },
    // the screen closes first (nobody adds to it any more), then everything waiting goes up, then the shop's data is erased from here
    goneStart(x) {
      if (this.gone) return; let g = null; try { g = JSON.parse(file.load('gone.json') || 'null'); } catch (e) { g = null; }
      pref('sync_elev', ''); this.gone = { ts: x.gone }; this.blocked = false;
      if (this.app && this.app.syncLeaving) this.app.syncLeaving();
      this.beforeSave();
      if (!g || g.ts !== x.gone) { g = { ts: x.gone, by: x.goneBy || '', L: this.pending.filter(c => !c.x).map(c => this.goneLine(c, x.gone)) }; file.save('gone.json', JSON.stringify(g)); }
      this.gone = g;
    },
    async goneDone() {
      const g = this.gone, d = this.dev || {}; if (!g || this._leaving) return; this._leaving = true;
      try {
        await this.pushImgs(); if ((pref('sync_imgs') || '[]') !== '[]' && pref('sync_imgs')) return;
        const no = this._ref || {}, L = g.L.map(x => no[x.id] ? Object.assign({}, x, { no: no[x.id] }) : x), t = CC.clock();
        const r = await FB.commit([{ set: 'stat/nt_g_' + FB.Auth.uid, data: { k: 'gone', nt: t, id: FB.Auth.uid, name: d.name || this.devName(), kind: this.devKind(), user: d.userName || '', ts: g.ts, by: g.by, mode: 'up', st: 'done', done: t, n: L.length, L: JSON.stringify(L.slice(-300)) } }, { set: 'sys/head', data: { n: t }, mask: ['n'] }]);
        if (!r.ok) return; await this.wipe(); this.left('up', L.length);
      } finally { this._leaving = false; }
    },
    left(how, n) { pref('sync_gone', JSON.stringify({ how, n })); if (this.app && this.app.syncRemoved) this.app.syncRemoved(how, n); },
    // the shop's data leaves this device (every file twice: the PC and the phone keep the copy before the last one)
    async wipe() {
      clearInterval(this.timer); this.linked = false; this.gone = null; this.shadow = null; this.pending = []; pref('sync_linked', '0');
      const app = this.app, db = this.core.db, w = n => { file.save(n, '{}'); file.save(n, '{}'); };
      const imgs = new Set(); [this.conf, db].forEach(o => (o && o.purchases || []).forEach(p => (p.images || []).forEach(i => { if (/^img:/.test(i)) imgs.add(i.slice(4)); }))); imgs.forEach(i => w('img-' + i));
      (db.users || []).forEach(u => (db.branches || []).forEach(b => pref('cart_' + u.id + '_' + b.id, '')));
      if (app) { app._bkOk = false; if (app.user) app.logout(); app.user = app.realUser = null; app.stack = []; [app._saveT, app._bakT, app._bakM, this._rt, this._kick].forEach(clearTimeout); app._saveT = app._bakT = 0; if (app.store && app.store.wipe) app.store.wipe(); }
      const st = this.cstore(); if (st && st.wipe) st.wipe();
      ['sync-meta.json', 'sync-conf.json', 'gone.json', 'late.json', 'back.json', 'nt.json', 'devs.json', 'err.json'].forEach(w); if (app && app.Err) app.Err.L = null;
      ['sync_dev', 'sync_keys', 'sync_dirsig', 'sync_elev', 'sync_refused', 'sync_imgs', 'sync_okat', 'last_user', 'bio_users', 'nt_q', 'sync_vdoc', 'dv_done'].forEach(k => pref(k, ''));
      Object.keys(db).forEach(k => { delete db[k]; }); Object.assign(db, CC.freshDb(null)); Object.keys(this.core).forEach(k => { if (k[0] === '_' && !['_depth', '_chg', '_noRec'].includes(k)) this.core[k] = null; }); this.core.migrate();
      this.conf = null; this.confCore = null; this.confSeq = 0; this.snapSeq = 0; this.dev = null; this.devPollN = 0; this._g = undefined; this._ref = null; this._nt = undefined; this._en = undefined; this.head = null; if (app && app.devForget) app.devForget();
      if (app && app.applyDayNotif) { try { app.applyDayNotif(true); } catch (e) { } }
      FB.Auth.reset(); if (G.CashierWeb) await G.CashierWeb.settle();
    },
    removed() {
      this.beforeSave(); const L = this.pending.filter(c => !c.sent && !c.x); if (L.length) file.save('late.json', JSON.stringify({ L, lines: L.map(c => this.goneLine(c, 0)) }));
      this.linked = false; pref('sync_linked', '0'); clearInterval(this.timer);
      if (this.app && this.app.applyDayNotif) this.app.applyDayNotif();
      if (this.app && this.app.syncRemoved) this.app.syncRemoved();
    },

    // ---------- the cloud copy for new devices ----------
    async snapshot() {
      // by month: a month that didn't change since the last copy isn't uploaded again
      const st = this.cstore(), seq = this.confSeq; if (st.save(this.conf, 'full') === false) return false;
      const main = st.rawMain(), ms = st.months().map(m => [m, st.sigs(m).replace(/[^0-9a-z]/g, '-')]);
      const old = await FB.get('sys/snap'); if (!old.ok) return false; let had = []; try { had = old.doc && old.doc.months ? JSON.parse(old.doc.months) : []; } catch (e) { had = []; }
      const cut = s => { const L = []; for (let i = 0; i < s.length || !L.length;) { let e = Math.min(s.length, i + CHUNK); const c = s.charCodeAt(e - 1); if (e < s.length && c >= 0xD800 && c < 0xDC00) e--; L.push(s.slice(i, e)); i = e; } return L; }; // never through the middle of an emoji
      const up = async (name, s) => { const L = cut(s); for (let i = 0; i < L.length; i += 8) { const r = await FB.commit(L.slice(i, i + 8).map((d, j) => ({ set: 'snaps/' + name + '_' + (i + j), data: { d } }))); if (!r.ok) return 0; } return L.length; };
      const texts = {}; ms.forEach(([m, g]) => { if (!had.some(x => x[0] === m && x[1] === g)) texts[m] = st.rawMonth(m); }); // read now: nothing changes them in between
      const list = [];
      for (const [m, g] of ms) { const x = had.find(y => y[0] === m && y[1] === g); if (x) { list.push(x); continue; } const n = await up('m' + m + '_' + g, texts[m]); if (!n) return false; list.push([m, g, n]); }
      const np = await up(pad(seq) + 'n', main); if (!np) return false;
      // parts: 0 = an older program can't open this copy (it has to update first)
      const r = await FB.commit([{ set: 'sys/snap', data: { seq, parts: 0, np, months: JSON.stringify(list), ts: Date.now() } }]);
      if (!r.ok) return false;
      this.snapSeq = seq; this.saveMeta();
      const del = []; if (old.doc) { if (old.doc.seq !== seq || !old.doc.np) for (let j = 0; j < (old.doc.parts || 0); j++) del.push({ del: 'snaps/' + pad(old.doc.seq) + '_' + j }); if (old.doc.seq !== seq) for (let j = 0; j < (old.doc.np || 0); j++) del.push({ del: 'snaps/' + pad(old.doc.seq) + 'n_' + j }); had.forEach(x => { if (!list.some(y => y[0] === x[0] && y[1] === x[1])) for (let j = 0; j < x[2]; j++) del.push({ del: 'snaps/m' + x[0] + '_' + x[1] + '_' + j }); }); }
      for (let i = 0; i < del.length; i += 100) await FB.commit(del.slice(i, i + 100));
      return true;
    },
    async download() {
      const sn = await FB.get('sys/snap'); if (!sn.ok) return null;
      let db = null, seq = 0;
      if (sn.doc) {
        const down = async (name, n) => { let s = ''; for (let j = 0; j < n; j++) { const g = await FB.get('snaps/' + name + '_' + j); if (!g.ok || !g.doc) return null; s += g.doc.d; } return s; };
        try {
          if (sn.doc.np) { const q = {}; for (const [m, g, n] of JSON.parse(sn.doc.months)) { const s = await down('m' + m + '_' + g, n); if (s === null) return null; q[m] = s ? JSON.parse(s) : {}; } const s = await down(pad(sn.doc.seq) + 'n', sn.doc.np); if (s === null) return null; db = G.CashierStore.assemble(JSON.parse(s), q); }
          else { const s = await down(pad(sn.doc.seq), sn.doc.parts); if (s === null) return null; db = JSON.parse(s); }
        } catch (e) { return null; } seq = sn.doc.seq;
      } else db = CC.freshDb(null);
      return { db, seq };
    },

    // ---------- directory (names for the join screen) ----------
    dirOf(db) { return (db.users || []).filter(u => u.active !== false && !u.deleted && !u.nameOnly).map(u => ({ id: u.id, name: u.name, role: u.role, main: u.id === (db.settings || {}).mainOwner ? 1 : 0 })); },
    async updateDir() {
      const sig = JSON.stringify(this.dirOf(this.conf)) + '|' + ((this.conf.branches || [])[0] || {}).name;
      if (sig === pref('sync_dirsig')) return;
      const r = await FB.commit([{ set: 'sys/dir', data: { users: JSON.stringify(this.dirOf(this.conf)), shop: ((this.conf.branches || [])[0] || {}).name || '', ts: Date.now() } }]);
      if (r.ok) pref('sync_dirsig', sig);
    },
    // ---------- owner keys ----------
    keyOf(uid, pin) { return 'k' + CC.sha256('cashier-key|' + uid + '|' + pin); },
    queueKey(uid, pin) { let q = []; try { q = JSON.parse(pref('sync_keys') || '[]'); } catch (e) { q = []; } q = q.filter(x => x.u !== uid); q.push({ u: uid, k: this.keyOf(uid, pin) }); pref('sync_keys', JSON.stringify(q)); },
    async pushKeys() {
      let q = []; try { q = JSON.parse(pref('sync_keys') || '[]'); } catch (e) { q = []; } if (!q.length) return;
      for (const x of q.slice()) {
        const old = await FB.query('ownerKeys', [['u', '==', x.u]]);
        const w = [{ set: 'ownerKeys/' + x.k, data: { u: x.u, ts: Date.now() } }];
        if (old.ok) old.docs.forEach(d => { if (d._id !== x.k) w.push({ del: 'ownerKeys/' + d._id }); });
        const r = await FB.commit(w); if (!r.ok) return;
        q = q.filter(y => y !== x); pref('sync_keys', JSON.stringify(q));
      }
    },

    // ---------- devices ----------
    devName() { const a = A(); try { return (a && a.deviceName && a.deviceName()) || (this.isPC() ? 'كمبيوتر' : 'موبايل'); } catch (e) { return 'جهاز'; } },
    devKind() { return this.isPC() ? 'pc' : G.CashierWeb ? 'ios' : 'phone'; },
    // first device: the cloud is empty, this device's data goes up
    async found() {
      if (!await FB.Auth.ensure()) return { ok: false, err: 'offline' };
      this.core.needOld(''); const db = this.core.db; const allB = (db.branches || []).map(b => b.id);
      const owner = db.users.find(u => u.id === (db.settings || {}).mainOwner) || db.users.find(u => u.role === 'owner') || {};
      db.settings.prioDev = this.devCode();
      const dev = { name: this.devName(), kind: this.devKind(), userId: owner.id || '', userName: owner.name || '', approved: true, owner: true, founder: true, letter: 'A', mainOf: allB, printFor: this.isPC() ? allB : [], ts: Date.now() };
      let r = await FB.commit([{ set: 'devices/' + FB.Auth.uid, data: dev }]);
      if (!r.ok) return r;
      r = await FB.commit([{ set: 'sys/head', data: { seq: 0, req: 0, ver: VER, dv: DATA }, exists: false }]);
      if (!r.ok) return { ok: false, err: 'exists' };
      this.dev = dev; pref('sync_dev', JSON.stringify(dev));
      this.setConf(clone(db)); this.confSeq = 0; this.snapSeq = 0; this.pending = [];
      this.linked = true; pref('sync_linked', '1'); this.saveConf(); this.saveMeta();
      await this.snapshot();
      pref('sync_dirsig', ''); await this.updateDir();
      const o = db.users.filter(u => u.role === 'owner' && u.pin);
      if (o.length) G.App && G.App.toast && 0;
      this.rebuild(true); this.start();
      return { ok: true };
    },
    async readDir() {
      const r = await FB.get('sys/dir'); if (!r.ok) return r;
      if (!r.doc) return { ok: true, empty: true };
      let users = []; try { users = JSON.parse(r.doc.users || '[]'); } catch (e) { users = []; }
      return { ok: true, users, shop: r.doc.shop || '' };
    },
    // join: owner with the right PIN gets in at once; everybody else waits for an owner's approval
    async join(user, pin) {
      if (!await FB.Auth.ensure()) return { ok: false, err: 'offline' };
      const base = { name: this.devName(), kind: this.devKind(), userId: user.id, userName: user.name, ts: Date.now(), letter: '', mainOf: [], printFor: [] };
      // owners and view-only owners get in with their PIN; sellers wait for an owner's approval
      if (user.role === 'owner' || user.role === 'viewer') {
        const r = await FB.commit([{ set: 'devices/' + FB.Auth.uid, data: Object.assign({}, base, { approved: true, owner: true, key: this.keyOf(user.id, pin) }) }]);
        if (r.ok) return { ok: true, approved: true };
        if (r.err === 'offline') return r;
      }
      const r = await FB.commit([{ set: 'devices/' + FB.Auth.uid, data: Object.assign({}, base, { approved: false, owner: false, pinHash: CC.hashPin(pin) }) }]);
      if (!r.ok) return r;
      await FB.commit([{ set: 'sys/head', data: { req: Date.now() }, mask: ['req'] }]);
      return { ok: true, approved: false, ownerFailed: user.role === 'owner' || user.role === 'viewer' };
    },
    async myDevice() { const d = await FB.get('devices/' + FB.Auth.uid); return d; },
    // approved: download everything and start
    async finishJoin() {
      const d = await this.myDevice(); if (!d.ok || !d.doc || !d.doc.approved) return { ok: false };
      if (G.CashierWeb) { const hd = await FB.get('sys/head'); const v = hd.ok && hd.doc && hd.doc.ver; if (v && v !== VER) { const r = await G.CashierWeb.switchTo(v); if (r === 'ok') return new Promise(() => { }); if (r === 'none') this.block(v < VER ? -1 : v); return { ok: false, err: 'offline' }; } }
      const got = await this.download(); if (!got) return { ok: false, err: 'offline' };
      // an owner who opened it himself picks his invoice letter now
      if (!d.doc.letter) {
        const all = await this.devices() || [];
        const used = new Set(all.map(x => x.letter).filter(Boolean));
        const letter = LETTERS.split('').find(l => !used.has(l)) || 'Z';
        const r = await FB.commit([{ set: 'devices/' + FB.Auth.uid, data: { letter }, mask: ['letter'] }]);
        if (r.ok) d.doc.letter = letter;
      }
      this.dev = d.doc; pref('sync_dev', JSON.stringify(d.doc));
      this.setConf(got.db); this.confSeq = got.seq; this.snapSeq = got.seq; this.pending = [];
      const ok = await this.pull(Number.MAX_SAFE_INTEGER - 1).catch(() => false);
      if (ok === false) return { ok: false, err: 'offline' };
      this.linked = true; pref('sync_linked', '1');
      this.saveConf(); this.saveMeta();
      // it was taken off the old way with things it hadn't sent: accepted again, they go up now
      let late = {}; try { late = JSON.parse(file.load('late.json') || '{}'); } catch (e) { late = {}; }
      if (late.L && late.L.length) { this.pending = late.L; this.saveMeta(); this._bk = undefined; file.save('back.json', JSON.stringify({ L: late.lines || [] })); file.save('late.json', '{}'); file.save('late.json', '{}'); }
      this.rebuild(true); this.app.flushLocal && this.app.flushLocal();
      this.start();
      return { ok: true };
    },
    // a device that lost its files (it's still one of the shop's devices): everything comes back from the cloud
    async restore() {
      const d = await this.myDevice(); if (!d.ok) return { ok: false, err: 'offline' };
      if (!d.doc || !d.doc.approved) { this.linked = false; pref('sync_linked', '0'); return { ok: false, err: 'gone' }; }
      const keep = (this._keep || []).filter(c => !c.sent); this.linked = false; this.shadow = null; // nothing on this device counts until the cloud's copy is here
      const r = await this.finishJoin(); if (!r.ok) { this.linked = true; return r; }
      this.lost = false; this._keep = null;
      if (keep.length) { this.pending = keep; this.saveMeta(); this.rebuild(true); this.app.flushLocal && this.app.flushLocal(); this.kick(); }
      return { ok: true };
    },
    async checkRequests() {
      const q = await FB.query('devices', [['approved', '==', false]]);
      if (!q.ok) return;
      this.requests = q.docs; if (this.app && this.app.syncRequests) this.app.syncRequests(q.docs);
    },
    async devices() { const q = await FB.list('devices'); if (!q.ok) return null; this.fixKinds(q.docs); return q.docs; },
    // what a device is (PC or phone), as the program on it says: a list that lost it, or has it wrong, gets it back
    fixKinds(docs) {
      const st = (this.core && this.core.db && this.core.db.settings) || {}, w = [];
      docs.forEach(d => { const r = st['dvs_' + d._id], k = d._id === FB.Auth.uid ? this.devKind() : r && r.k; if (!k || d.kind === k || d.approved !== true || d.gone) return; d.kind = k; w.push({ set: 'devices/' + d._id, data: { kind: k }, mask: ['kind'], exists: true }); });
      if (w.length && this.dev && this.dev.owner && !this.gone && !this.blocked) FB.commit(w).catch(() => { });
    },
    async approve(d) {
      const all = await this.devices() || [];
      const used = new Set(all.map(x => x.letter).filter(Boolean));
      const letter = LETTERS.split('').find(l => !used.has(l)) || 'Z';
      const u = this.conf.users.find(x => x.id === d.userId);
      const r = await FB.commit([{ set: 'devices/' + d._id, data: { approved: true, owner: !!(u && u.role === 'owner'), letter, pinHash: '' }, mask: ['approved', 'owner', 'letter', 'pinHash'] }]);
      if (r.ok) await this.ntReq(d, 'ok');
      return r.ok;
    },
    // why a cloud write failed, in words
    errText(r) { r = r || this.lastErr || {}; const e = String(r.err || ''); if (!e || e === 'offline') return 'مفيش نت'; if (e === 'PERMISSION_DENIED') return 'مرفوض: الجهاز ده مش جهاز صاحب محل — ادخل بحسابك والرقم السري'; if (e === 'FAILED_PRECONDITION' || e === 'ABORTED') return 'حد غيّرها في نفس الوقت، جرّب تاني'; return 'حصلت مشكلة (' + e + ')'; },
    _ok(r) { if (!r.ok) this.lastErr = r; return r.ok; },
    // ---------- general notices (kept in the cloud, every owner sees them on any device) ----------
    ntRefused(x) {
      const me = x.dev === this.devCode(), o = this.app && this.app.realUser && this.app.realUser.role === 'owner'; if (!me && !o) return;
      let q = []; try { q = JSON.parse(pref('nt_q') || '[]'); } catch (e) { q = []; }
      q.push({ id: 'nt_r_' + x.id, me: me ? 1 : 0, d: { k: 'ref', nt: CC.clock(), ts: x.ts, t: x.t, why: x.why, user: x.u ? this.app.userName(x.u) : '', dev: x.dev, name: me ? (this.dev && this.dev.name) || this.devName() : '' } }); pref('nt_q', JSON.stringify(q.slice(-30)));
    },
    async pushNt() {
      let q = []; try { q = JSON.parse(pref('nt_q') || '[]'); } catch (e) { q = []; }
      for (const x of q.slice()) { const r = await FB.commit([Object.assign({ set: 'stat/' + x.id, data: x.d }, x.me ? {} : { exists: false }), { set: 'sys/head', data: { n: x.d.nt }, mask: ['n'] }]); if (!r.ok && (r.err === 'offline' || r.status >= 500 || r.status === 429)) break; q = q.filter(y => y !== x); pref('nt_q', JSON.stringify(q)); }
      // the version on this device: the owner's phone knows from it if it can send what it has before it leaves
      if (VER && this.dev) { const v = VER + '|' + FB.Auth.uid; if (pref('sync_vdoc') !== v) { const r = await FB.commit([{ set: 'stat/v_' + FB.Auth.uid, data: { ver: VER, ts: Date.now() } }]); if (r.ok) pref('sync_vdoc', v); } }
      if (this._bk === undefined) { try { this._bk = JSON.parse(file.load('back.json') || '{}'); } catch (e) { this._bk = {}; } } const bk = this._bk;
      if (bk.L && !this.pending.length) { const t = CC.clock(), d = this.dev || {}; const r = await FB.commit([{ set: 'stat/nt_b_' + FB.Auth.uid, data: { k: 'gone', nt: t, id: FB.Auth.uid, name: d.name || this.devName(), kind: this.devKind(), user: d.userName || '', ts: t, by: '', mode: 'back', st: 'back', done: t, n: bk.L.length, L: JSON.stringify(bk.L.slice(-300)) } }, { set: 'sys/head', data: { n: t }, mask: ['n'] }]); if (r.ok) { file.save('back.json', '{}'); this._bk = {}; } }
    },
    // the version running on a device (0 = older than 1.69)
    async devVer(id) { const r = await FB.get('stat/v_' + id); return !r.ok ? null : r.doc ? Number(r.doc.ver) || 0 : 0; },
    // mode 'up': it sends what it has, then erases itself and closes. 'now': the door closes at once, nothing comes from it
    async dropDevice(d, mode) {
      const t = CC.clock(), by = this.app.realUser ? this.app.realUser.name : ''; const now = mode === 'now';
      const x = now ? { approved: 'gone', owner: false, key: '', gone: t, goneBy: by, mainOf: [], printFor: [] } : { owner: false, key: '', gone: t, goneBy: by };
      const r = await FB.commit([{ set: 'devices/' + d._id, data: x, mask: Object.keys(x), exists: true }, { set: 'stat/nt_g_' + d._id, data: { k: 'gone', nt: t, id: d._id, name: d.name || 'جهاز', kind: d.kind || '', user: d.userName || '', ts: t, by, mode: now ? 'now' : 'up', st: now ? 'cut' : 'wait' } }, { set: 'sys/head', data: { g: t, n: t }, mask: ['g', 'n'] }]);
      return this._ok(r);
    },
    async ntReq(d, res) { const t = CC.clock(); await FB.commit([{ set: 'stat/nt_q_' + d._id + '_' + t, data: { k: 'req', nt: t, ts: d.ts || t, name: d.name || '', kind: d.kind || '', user: d.userName || '', res, by: this.app.realUser ? this.app.realUser.name : '' } }, { set: 'sys/head', data: { n: t }, mask: ['n'] }]); },
    async refuse(d) { const ok = await this.removeDevice(d._id); if (ok) await this.ntReq(d, 'no'); return ok; },
    async removeDevice(id) { const r = await FB.commit([{ del: 'devices/' + id }]); return this._ok(r); },
    // name / letter of a device (the program's owner only)
    async renameDevice(id, name, letter, all) {
      const d = {}, mask = [];
      if (name != null) { d.name = String(name).trim().slice(0, 40); mask.push('name'); }
      if (letter != null) { const L = String(letter).trim().toUpperCase(); if (!/^[A-Z]{1,2}$/.test(L)) { this.lastErr = { err: 'x' }; throw new Error('الحرف لازم يكون حرف إنجليزي (A لـ Z)'); }
        if ((all || []).some(x => x._id !== id && String(x.letter || '').toUpperCase() === L)) throw new Error('الحرف ' + L + ' مستخدم في جهاز تاني'); d.letter = L; mask.push('letter'); }
      if (!mask.length) return true;
      const r = await FB.commit([{ set: 'devices/' + id, data: d, mask }]);
      if (r.ok && id === FB.Auth.uid) { this.dev = Object.assign({}, this.dev, d); pref('sync_dev', JSON.stringify(this.dev)); }
      return this._ok(r);
    },
    // the owner opens with his PIN on a normal device: it gets owner rights until he logs out
    async elevate(user, pin) {
      if (!this.linked || this.blocked || this.gone || !user || user.role !== 'owner' || !pin || !this.dev) return;
      // what is missing of its own record is completed here (its kind, and who it was given to)
      const d = this.dev, x = {}; if (d.kind !== this.devKind()) x.kind = this.devKind(); if (!d.userId) { x.userId = user.id; x.userName = user.name || ''; } if (!d.name) x.name = this.devName();
      if (d.owner && !Object.keys(x).length) return; if (!d.owner) Object.assign(x, { owner: true, key: this.keyOf(user.id, pin) });
      // only a device that is still one of the shop's: one that was taken off doesn't come back this way, it has to join again
      const r = await FB.commit([{ set: 'devices/' + FB.Auth.uid, data: x, mask: Object.keys(x), exists: true }]);
      if (r.ok) { const k = !d.owner; delete x.key; this.dev = Object.assign({}, this.dev, x); pref('sync_dev', JSON.stringify(this.dev)); if (k) pref('sync_elev', '1'); }
    },
    async unelevate() {
      if (pref('sync_elev') !== '1' || !this.linked) return;
      const r = await FB.commit([{ set: 'devices/' + FB.Auth.uid, data: { owner: false, key: '' }, mask: ['owner', 'key'] }]);
      if (r.ok) { pref('sync_elev', ''); this.dev = Object.assign({}, this.dev, { owner: false }); pref('sync_dev', JSON.stringify(this.dev)); }
    },
    async setMain(bid, devId, all) {
      const w = []; const chosen = (all || []).find(d => d._id === devId); const pcMain = !!(chosen && chosen.kind === 'pc');
      (all || []).forEach(d => {
        const has = (d.mainOf || []).includes(bid), want = d._id === devId;
        const data = {}; if (has !== want) data.mainOf = want ? (d.mainOf || []).concat(bid) : (d.mainOf || []).filter(x => x !== bid);
        // a PC made the branch's main device also prints the branch's phone invoices (and only it does)
        const pf = d.printFor || [], pHas = pf.includes(bid);
        if (pcMain && want && !pHas) data.printFor = pf.concat(bid);
        if (pcMain && !want && pHas) data.printFor = pf.filter(x => x !== bid);
        if (Object.keys(data).length) w.push({ set: 'devices/' + d._id, data, mask: Object.keys(data) });
        if (d._id === FB.Auth.uid && data.printFor) { this.dev = Object.assign({}, this.dev, { printFor: data.printFor }); pref('sync_dev', JSON.stringify(this.dev)); }
      });
      if (!w.length) return true;
      const r = await FB.commit(w); if (r.ok) this.devPollN = 0; return this._ok(r);
    },
    async setPrintFor(list) {
      const r = await FB.commit([{ set: 'devices/' + FB.Auth.uid, data: { printFor: list }, mask: ['printFor'] }]);
      if (r.ok) { this.dev = Object.assign({}, this.dev, { printFor: list }); pref('sync_dev', JSON.stringify(this.dev)); }
      return r.ok;
    },
    pendingCount() { return this.pending.length; },
    // take back an operation that hasn't left this device. Refused when a later one needs it (or would change its number).
    async dropPending(id) {
      for (let i = 0; this.busy && i < 150; i++) await new Promise(r => setTimeout(r, 200));
      if (this.busy) return { ok: false, msg: 'البرنامج بيحاول يتصل دلوقتي، جرّب كمان شوية' };
      this.beforeSave();
      const at = this.pending.findIndex(x => x.id === id); if (at < 0 || this.pending[at].sent) return { ok: false, gone: true, msg: 'العملية دي اترفعت خلاص' };
      const made = (db, c) => { const pre = c.ctx.ts.toString(36) + c.ctx.dev; const f = L => (L || []).filter(x => x && typeof x.id === 'string' && x.id.startsWith(pre)).map(x => x.id + ':' + (x.no != null ? x.no : x.code || '')).join(); return ['invoices', 'returns', 'purchases', 'expenses', 'items', 'moves', 'counts'].map(k => f(db[k])).join('|'); };
      if (this.conf._miss) this.pending.forEach(c => { this.confCore.prepare(c.m, [deser(c.a), c.ctx.ts]); });
      const run = list => { const db = clone(this.conf), core = this.mkCore(db); const r = {}; list.forEach(c => { r[c.id] = this.exec(core, c); }); list.forEach(c => { r[c.id] = r[c.id] + '~' + made(db, c); }); return r; };
      const rest = this.pending.filter(x => x.id !== id); const after = this.pending.slice(at + 1);
      if (after.length) { const a = run(this.pending), b = run(rest); const need = after.filter(c => a[c.id] !== b[c.id]); if (need.length) return { ok: false, need, msg: 'فيه عمليات بعدها معتمدة عليها' }; }
      this.pending = rest; this.saveMeta(); this.rebuild(true);
      if (this.app.flushLocal) this.app.flushLocal();
      this.remoteChanged(); this.setStatus(this.status === 'off' ? 'off' : this.pending.length ? 'wait' : this.status);
      return { ok: true };
    }
  };
  S.file = file; S.diff = diff; S.applyOps = applyOps;
  G.CashierSync = S;
})(window);
