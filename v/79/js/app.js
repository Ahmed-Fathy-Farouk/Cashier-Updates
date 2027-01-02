/* Cashier app controller */
(function (G) {
  'use strict';
  const { h, icon, page, row, listCard, sec, toast, sheet, confirmDlg, alertDlg, fmt, money, vib, dayLabel, timeStr, countUp, closeTop, overlays } = G.UI;
  const CC = G.CashierCore;
  const AND = G.Android || null;

  // kept for every branch apart (see keepBranch): what is being written and the filters
  const WS_VARS = ['cart', 'ownCart', '_expForm', '_expL', '_cashF', '_custF', '_repF', '_fdF', '_codesF', '_bfF', '_retTab', '_retF', '_ownF', '_salesF', '_retL', '_stockF', '_cntF', '_cntL', '_purL'];
  const WS_ONE = new Set(['invoice', 'returnView', 'item', 'itemEdit', 'countView', 'purchaseView', 'closingView', 'customer', 'foundImport']); // one record of one branch
  const WS_LIVE = new Set(['returns', 'returnFind', 'month']); // half written things that live only on the screen; the others are drawn again from what is kept
  const App = {
    core: null, user: null, realUser: null, branchId: null, stack: [], tabName: 'home', screens: {}, cart: null, lastTouch: Date.now(),
    _saveT: 0, _bakT: 0, _lastBak: 0,

    // ---------- boot ----------
    init() {
      const ls = (k, v) => { try { if (v === undefined) return localStorage.getItem(k) || ''; localStorage.setItem(k, v); return true; } catch (e) { return false; } };
      if (G.CashierWeb) { try { Object.keys(localStorage).forEach(k => { if (k.indexOf('cashier-backup-') === 0) localStorage.removeItem(k); }); } catch (e) { } }
      this.store = G.CashierStore.make({ prefix: 'dbm-',
        readMain: () => { try { return AND ? AND.loadDb() : ls('cashier-db'); } catch (e) { return ''; } },
        writeMain: x => AND ? AND.saveDb(x) !== false : ls('cashier-db', x),
        read: n => { try { return AND && AND.loadFile ? AND.loadFile(n) : ls('cashier-f-' + n); } catch (e) { return ''; } },
        write: (n, x) => AND && AND.saveFile ? AND.saveFile(n, x) !== false : ls('cashier-f-' + n, x), now: CC.clock });
      let db = null; try { db = this.store.load(); } catch (e) { db = null; }
      const raw = !!db;
      if (!db || !db.branches) db = CC.freshDb(G.CASHIER_SEED || null);
      this.core = new CC.Core(db);
      this.core.devId = this.device().id;
      this.core.listeners.push(() => this.save());
      if (G.CashierSync && !G.CASHIER_NOSYNC) G.CashierSync.attach(this);
      this.store.track(this.core);
      // woken in the background only to prepare the daily notification: no screen, nothing is saved
      if (AND && AND.headless && AND.headless()) { this.headlessDay(); return; }
      // old months are checked in the background, one at a time
      setInterval(() => { if (!this._saveT && Date.now() - (this.lastTouch || 0) > 1500) { try { this.store.sweep(this.core.db); } catch (e) { } } }, 4000);
      this.autoCloseAll();
      if (!raw) this.flush();
      this.applyTheme();
      ['touchstart', 'keydown', 'click'].forEach(ev => document.addEventListener(ev, () => { this.lastTouch = Date.now(); }, { passive: true, capture: true }));
      setInterval(() => this.checkLock(), 20000);
      G.__back = () => this.onBack();
      G.__flush = () => this.flush(true);
      // the PC's program was hidden near the clock: when it's opened again it asks for the PIN of the last user
      G.__toTray = () => { try { if (this.realUser) this.lockScreen(true); else if (document.getElementById('upd-login')) this.showLogin(); } catch (e) { } this.saveCart(); this.flush(true); return 1; };
      // tap on a number box selects all of it, so typing replaces the old value
      const isNum = t => t && t.tagName === 'INPUT' && /^(numeric|decimal)$/.test(t.getAttribute('inputmode') || '');
      const selAll = t => setTimeout(() => { try { t.select(); } catch (x) { } }, 0);
      document.addEventListener('focusin', e => { if (isNum(e.target)) { e.target._selPending = true; selAll(e.target); } });
      ['mouseup', 'touchend'].forEach(ev => document.addEventListener(ev, e => { const t = e.target; if (isNum(t) && t._selPending) { t._selPending = false; if (ev === 'mouseup') e.preventDefault(); selAll(t); } }, true));
      document.addEventListener('focusout', e => { if (e.target) e.target._selPending = false; });
      G.__bio = r => { const f = this._bioCb; this._bioCb = null; if (f) f(r); };
      document.addEventListener('visibilitychange', () => { if (document.hidden) { this._hiddenAt = Date.now(); this.saveCart(); this.flush(true); this.scheduleBackup(true); } else { this.checkLock(true); this._hiddenAt = 0; } });
      document.addEventListener('input', e => { const t = e.target; if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA') && /[٠-٩۰-۹]/.test(t.value)) { const p0 = t.selectionStart; t.value = CC.toEn(t.value); try { t.setSelectionRange(p0, p0); } catch (x) { } } }, true);
      const typed = e => { const el = e.target && e.target.closest && e.target.closest('.screen'); if (el && !(e.target.closest('.chd,.shd,.nav'))) el._typed = true; }; document.addEventListener('input', typed, true); document.addEventListener('change', typed, true); document.addEventListener('click', typed, true);
      document.addEventListener('input', () => { clearTimeout(this._cartT); this._cartT = setTimeout(() => this.saveCart(), 400); }, true);
      if (G.matchMedia) { try { G.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => this.applyTheme()); } catch (e) { } }
      if (G.CashierUpdate && !G.CASHIER_NOSYNC) G.CashierUpdate.start();
      if (G.CashierSync && !G.CASHIER_NOSYNC) this.syncBoot(); else if (!this.db.users.length) this.showSetup(); else this.showLogin();
      if (this.applyDayNotif) { this.applyDayNotif(true); this.takeDayOpen(); }
    },
    showSetup() {
      const app = document.getElementById('app'); app.innerHTML = '';
      const d = { owner: '', branch: '', short: '' };
      const f = (l, k, ph, o) => G.UI.field(l, G.UI.inp(Object.assign({ ph, oninput: e => { d[k] = e.target.value; } }, o || {})));
      app.appendChild(h('div', { class: 'screen enter-fade' }, h('div', { class: 'login', style: { maxWidth: '420px', margin: '0 auto' } },
        h('div', { class: 'logo' }, icon('receipt')), h('div', { style: { fontSize: '24px', fontWeight: 800, margin: '14px 0 4px' } }, 'أهلًا بيك في Cashier'),
        h('div', { class: 't-sub', style: { marginBottom: '18px', textAlign: 'center' } }, 'جهّز محلك في خطوة واحدة'),
        h('div', { style: { width: '100%' } }, f('اسمك (صاحب المحل)', 'owner', 'مثلًا: أحمد'), f('اسم أول فرع', 'branch', 'مثلًا: بلانك 1'), f('رمز الفرع (اختياري)', 'short', 'مثلًا: B1', { style: { textTransform: 'uppercase' } }),
          h('div', { class: 'muted', style: { margin: '4px 4px 14px' } }, 'تقدر تضيف فروع تانية بعدين من المزيد، وتفعّل الرقم السري والبصمة من الأمان.'),
          h('button', { class: 'btn block', onclick: () => { if (this.run(() => this.core.setupShop(Object.assign({ cats: G.CASHIER_CATS || [] }, d)), 'البرنامج اتجهز')) { this.flush(); if (this._founding && G.CashierSync) { this._founding = false; this.syncFound(); } else this.showLogin(); } } }, 'ابدأ')))));
    },
    get db() { return this.core.db; },
    pref(k, v) {
      if (v === undefined) { try { return AND && AND.getPref ? (AND.getPref(k) || '') : (localStorage.getItem('pref-' + k) || ''); } catch (e) { return ''; } }
      try { if (AND && AND.setPref) AND.setPref(k, String(v)); else localStorage.setItem('pref-' + k, String(v)); } catch (e) { }
    },
    device() {
      let id = this.pref('dev_id'); if (!id) { id = 'd' + CC.uid(); this.pref('dev_id', id); }
      return { id, name: this.pref('dev_name') || (AND ? 'الموبايل' : 'الكمبيوتر'), letter: this.pref('dev_letter') || (AND ? 'م' : 'ك') };
    },
    bioUsers() { return this.pref('bio_users').split(',').filter(Boolean); },
    setBio(uid, on) { let l = this.bioUsers().filter(x => x !== uid); if (on) l.push(uid); this.pref('bio_users', l.join(',')); },
    bioOk() { try { return !!(AND && AND.bioAvailable && AND.bioAvailable()); } catch (e) { return false; } },
    bioAsk(title, cb) { if (!this.bioOk()) { cb('none'); return; } this._bioCb = cb; try { AND.bioAuth(title || 'Cashier'); } catch (e) { this._bioCb = null; cb('none'); } },
    br() { return this.core.branch(this.branchId); },
    can(p) { if (this.permEdit) return true; return this.core.can(this.user, p); },
    // a view-only owner can open some screens just to look at them
    see(p) { if (this.permEdit) return true; return this.core.canSee(this.user, p); },
    // the screens he opens only to look at: everything on them is shown but nothing can be changed
    roScreen(name) {
      const P = { categories: 'categories', month: 'monthClose', founding: 'founding', settings: 'settings', users: 'users', receiptDesign: 'receipt', devices: 'devices', backup: 'backup' };
      return !this.permEdit && this.core.isViewer(this.user) && !!P[name] && !this.core.can(this.user, P[name]);
    },
    isBoss() { return this.core.isBoss(this.realUser || this.user); },
    // ===== lock mode: the whole app opens with a lock next to everything =====
    enterPermMode(target) {
      const core = this.core; let draft;
      if (target === (this.realUser || this.user).id) { toast('مينفعش تعدّل الأقفال بتاعتك'); return; }
      const all = this.db.branches.map(b => b.id);
      if (target === 'template') draft = { kind: 'seller', name: 'الأكسس الأساسي للبائع', perms: core.sellerDefaults(), cols: {}, deny: {}, branches: all.slice() };
      else { const u = core.user(target); if (!u) return; draft = { kind: u.role === 'owner' ? 'owner' : (u.role === 'viewer' ? 'viewer' : 'seller'), name: u.name, perms: Object.assign({}, u.perms || {}), cols: JSON.parse(JSON.stringify(u.cols || {})), deny: Object.assign({}, u.deny || {}), branches: (u.branches || all).slice() }; }
      while (overlays.length) closeTop();
      this.permEdit = { target, draft, prevTab: this.tabName };
      document.body.classList.add('permmode');
      const bar = h('div', { class: 'permbar' }, h('span', null, '🔐 ', draft.name),
        h('div', { class: 'pbb' }, h('button', { class: 'pb gray', onclick: () => this.exitPermMode(false) }, 'إلغاء'), h('button', { class: 'pb', onclick: () => this.exitPermMode(true) }, 'حفظ وخروج')));
      document.body.appendChild(bar); this._permBar = bar;
      this._permObs = new MutationObserver(() => { if (this._permRaf) return; this._permRaf = requestAnimationFrame(() => { this._permRaf = 0; this.decoratePerms(); }); }); this._permObs.observe(document.body, { childList: true, subtree: true });
      this.tabName = this.homeTab(); this.mountShell(); this.decoratePerms();
      toast('القفل المقفول = مقفول عليه، والمفتوح = مسموحله'); 
    },
    permState(k) {
      const d = this.permEdit.draft;
      if (k.startsWith('br:')) return d.kind === 'viewer' ? true : d.branches.includes(k.slice(3));
      const [p, col] = k.split(':');
      if (d.kind === 'owner') return !d.deny[p] && !(col && d.deny[k]);
      if (!d.perms[p]) return false; if (!col) return true;
      const c = d.cols[p]; return !c || c[col] !== 0;
    },
    permToggle(k) {
      const d = this.permEdit.draft; const on = this.permState(k);
      if (k.startsWith('br:')) { if (d.kind === 'viewer') return; const id = k.slice(3); if (on) { if (d.branches.length <= 1) { toast('لازم فرع واحد على الأقل مفتوح'); return; } d.branches = d.branches.filter(x => x !== id); } else d.branches.push(id); return; }
      const [p, col] = k.split(':');
      if (d.kind === 'owner') { if (col) { if (on) d.deny[k] = 1; else { delete d.deny[k]; delete d.deny[p]; } } else { if (on) d.deny[p] = 1; else delete d.deny[p]; } return; }
      if (col) { if (!d.perms[p]) { d.perms[p] = 1; } const c = d.cols[p] || (d.cols[p] = {}); c[col] = on ? 0 : 1; return; }
      d.perms[p] = on ? 0 : 1;
    },
    decoratePerms() {
      if (!this.permEdit) return;
      document.querySelectorAll('[data-perm]').forEach(el => {
        const k = el.getAttribute('data-perm');
        if (this.permEdit.draft.kind === 'seller' && CC.OWNER_ONLY.includes(k.split(':')[0])) return;
        // view-only owner: what a seller does and what he only looks at have no lock (always his); branches too
        if (this.permEdit.draft.kind === 'viewer' && (k.startsWith('br:') || this.core.viewerBase(k.split(':')[0]))) return;
        const host = /^(INPUT|SELECT|TEXTAREA)$/.test(el.tagName) ? el.parentElement : el; if (!host) return;
        let b = [...host.children].find(x => x.classList.contains('plk') && x.dataset.k === k);
        if (!b) {
          b = h('span', { class: 'plk', onclick: e => { e.stopPropagation(); e.preventDefault(); vib(10); this.permToggle(k); this.decoratePerms(); } });
          b.addEventListener('mousedown', e => e.stopPropagation()); b.addEventListener('touchstart', e => e.stopPropagation(), { passive: true });
          b.dataset.k = k; host.appendChild(b); host.classList.add('plhost');
        }
        const on = this.permState(k); if (b.dataset.on !== String(on)) { b.dataset.on = String(on); b.innerHTML = ''; b.appendChild(icon(on ? 'unlock' : 'lock')); }
        if (el.disabled) { el.disabled = false; el.classList.remove('lock'); }
      });
    },
    exitPermMode(save) {
      const pe = this.permEdit; if (!pe) return;
      if (save) { try { this.core.savePerms(this.realUser.id, pe.target, pe.draft); this.save(); toast('الصلاحيات اتحفظت'); } catch (e) { alertDlg('تنبيه', e.message); return; } }
      this.permEdit = null; document.body.classList.remove('permmode');
      if (this._permObs) this._permObs.disconnect(); if (this._permBar) this._permBar.remove();
      document.querySelectorAll('.plk').forEach(x => x.remove());
      while (overlays.length) closeTop();
      this.tabName = 'more'; this.mountShell(); this.go('users');
    },
    isOwner() { return this.user && this.user.role === 'owner'; },
    isOwnerOrViewer() { return this.user && (this.user.role === 'owner' || this.user.role === 'viewer'); },
    // adding / removing a seller or an expense item: this branch only, or every branch?
    async askBranches(title, what) {
      if (this.db.branches.length < 2) return 'one';
      const v = await G.UI.choiceDlg(title, what, [{ t: 'كل الفروع', v: 'all' }, { t: 'الفرع ده بس (' + (this.br() || {}).name + ')', v: 'one' }, { t: 'إلغاء', v: '' }]);
      return v === 'all' || v === 'one' ? v : null;
    },
    // ---------- persistence ----------
    save() {
      clearTimeout(this._saveT);
      this._saveT = setTimeout(() => this.flush(), 250);
    },
    flushLocal() { this.flush(); },
    flush(full) {
      clearTimeout(this._saveT); this._saveT = 0;
      if (G.CashierSync) { try { G.CashierSync.beforeSave(); } catch (e) { } }
      try { if (this.store.save(this.core.db, full ? 'full' : 'fast') === false) { toast('حصلت مشكلة في الحفظ! جرّب تاني'); if (App.logErr) App.logErr('save', ''); } }
      catch (e) { toast('حصلت مشكلة في الحفظ'); if (App.logErr) App.logErr('save', e && e.message); }
      this.scheduleBackup();
      this.saveCart();
      if (this.applyDayNotif) this.applyDayNotif();
    },
    // the open invoice stays even if the app closes (per user and branch)
    cartKey() { return this.user && this.branchId ? 'cart_' + this.user.id + '_' + this.branchId : ''; },
    saveCart() { const k = this.cartKey(); if (!k) return; try { const c = this.cart; const has = c && c.branchId === this.branchId && c.rows && (c.rows.some(r => String(r.code || '').trim()) || c.editId || c.exchange); this.pref(k, has ? JSON.stringify(c) : ''); } catch (e) { } },
    loadCart() { const k = this.cartKey(); if (!k) return null; try { const v = this.pref(k); if (!v) return null; const c = JSON.parse(v); return c && c.branchId === this.branchId && Array.isArray(c.rows) ? c : null; } catch (e) { return null; } },
    // the backup: today's file has the main data + the last two months; every older month has its own file, written only when it changes
    scheduleBackup(now) {
      if (G.CashierWeb) return; // the iPhone doesn't let a web program write files by itself
      const run = () => {
        clearTimeout(this._bakT); this._bakT = 0;
        try {
          if (!this._bkOk) return;
          if (AND && AND.backupPart) { if (this.backupNow()) this._lastBak = Date.now(); else if (App.logErr && this.store.rawMain()) App.logErr('backup', ''); return; }
          const s = JSON.stringify(this.core.db);
          if (AND && AND.backup) { const u = AND.backup(s); if (u) { this.pref('last_backup', String(Date.now())); } }
          else localStorage.setItem('cashier-backup-' + CC.cymd(CC.clock()), s);
          this._lastBak = Date.now();
        } catch (e) { }
      };
      if (now) { if (!this._lastBak || Date.now() - this._lastBak > 60000 || now === 'force') run(); return; }
      if (this._bakT) return;
      const wait = Math.max(3000, 10 * 60000 - (Date.now() - (this._lastBak || 0)));
      this._bakT = setTimeout(run, wait);
    },
    backupNow() {
      const st = this.store, P = st.backupPlan(), main = st.rawMain(); if (!main) return false;
      const ts = Date.now(), have = P.recent.map(m => [m, st.rawMonth(m)]).filter(x => x[1]);
      if (!AND.backup('{"_bk":2,"ts":' + ts + ',"old":' + JSON.stringify(P.old.map(x => x.m)) + ',"months":{' + have.map(([m, s]) => JSON.stringify(m) + ':' + s).join(',') + '},"main":' + main + '}')) return false;
      this.pref('last_backup', String(ts));
      // the older months, one at a time, only the ones that changed (or whose file was deleted)
      let sent = {}; try { sent = JSON.parse(this.pref('bk_months') || '{}') || {}; } catch (e) { sent = {}; }
      const key = AND.hasBackupKey && AND.hasBackupKey() ? 'e' : 'p'; let files = ''; try { files = AND.backupList(); } catch (e) { files = ''; }
      const todo = P.old.filter(x => sent[x.m] !== key + x.sig || !files.includes('Cashier-month-' + x.m)); clearTimeout(this._bakM);
      const next = () => { const x = todo.shift(); if (!x) return; try { const s = st.rawMonth(x.m); if (s && AND.backupPart('Cashier-month-' + x.m, '{"_bkm":"' + x.m + '","ts":' + Date.now() + ',"d":' + s + '}')) { sent[x.m] = key + x.sig; this.pref('bk_months', JSON.stringify(sent)); } } catch (e) { } this._bakM = setTimeout(next, 400); };
      this._bakM = setTimeout(next, 400); return true;
    },
    // backup files chosen by the user -> the whole data. { db } or { missing: [months] } or null
    readBackup(objs) {
      const full = objs.filter(o => o && Array.isArray(o.branches) && !o._bk).sort((a, b) => (a._ts || 0) - (b._ts || 0)), day = objs.filter(o => o && o._bk === 2 && o.main).sort((a, b) => b.ts - a.ts)[0];
      const F = full[full.length - 1]; if (F && (!day || (F._ts || 0) > day.ts)) { delete F._ts; return { db: F }; } if (!day) return null; // a shared copy newer than the daily file
      const q = Object.assign({}, day.months), miss = [];
      (day.old || []).forEach(m => { if (q[m]) return; const f = objs.filter(o => o && o._bkm === m).sort((a, b) => b.ts - a.ts)[0]; if (f) q[m] = f.d; else miss.push(m); });
      return miss.length ? { missing: miss } : { db: G.CashierStore.assemble(day.main, q) };
    },

    // ---------- theme ----------
    applyTheme() {
      const st = this.core ? this.core.db.settings : { theme: 'auto', anim: 'full' };
      let dark = st.theme === 'dark';
      if (st.theme === 'auto' && G.matchMedia) dark = G.matchMedia('(prefers-color-scheme: dark)').matches;
      document.body.classList.toggle('dark', dark);
      document.body.classList.remove('anim-full', 'anim-reduced', 'anim-off');
      document.body.classList.add('anim-' + (st.anim || 'full'));
      try { if (AND && AND.setBars) AND.setBars(dark, dark ? '#000000' : '#F4F5F9'); } catch (e) { }
    },

    // ---------- auth ----------
    checkLock(back) {
      if (this.autoCloseAll() && this.user && this.stack.length) { const top = this.stack[this.stack.length - 1]; if (top && (top.name === 'sales' || top.name === 'expenses' || top.name === 'returns') && !overlays.length) this.refresh(); }
      if (!this.user) return;
      const own = this.realUser && (this.realUser.role === 'owner' || this.realUser.role === 'viewer');
      const mins = CC.num(own ? this.db.settings.ownerLockMins : this.db.settings.lockMins);
      const idle = Date.now() - (this.lastTouch || 0), away = back && this._hiddenAt ? Date.now() - this._hiddenAt : 0;
      if (mins > 0 && (idle > mins * 60000 || away > mins * 60000)) this.lockScreen();
    },
    // PIN pad: typing on the keyboard works too (digits, Num Pad, Arabic digits, Backspace, Enter)
    padKeys(padEl, enter) {
      const AR = '٠١٢٣٤٥٦٧٨٩', FA = '۰۱۲۳۴۵۶۷۸۹';
      const hnd = e => {
        if (!padEl.isConnected) { document.removeEventListener('keydown', hnd, true); return; }
        const t = e.target; if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA') && !padEl.contains(t)) return;
        let k = e.key; if (AR.includes(k)) k = String(AR.indexOf(k)); else if (FA.includes(k)) k = String(FA.indexOf(k));
        if (/^[0-9]$/.test(k)) { const b = [...padEl.querySelectorAll('button')].find(x => x.textContent === k); if (b) b.click(); e.preventDefault(); }
        else if (k === 'Backspace' || k === 'Delete') { const b = [...padEl.querySelectorAll('button')].find(x => x.textContent === '⌫'); if (b) b.click(); e.preventDefault(); }
        else if (k === 'Enter') { enter(); e.preventDefault(); }
      };
      document.addEventListener('keydown', hnd, true);
    },
    // lock on top of everything: the work underneath stays as it is
    lockScreen(tray) {
      if (this._lockEl && tray) { const b = this._lockEl.querySelector('.btn.gray'); if (b) b.textContent = 'رجوع'; }
      if (this._lockEl || !this.realUser) return;
      const u = this.realUser; if (!u.pin) return;
      try { if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur(); } catch (e) { } // the PIN is typed here, not in the box underneath
      const day0 = this.branchId ? this.core.today(this.branchId) : '';
      this.saveCart(); this.flush();
      const bio = this.bioUsers().includes(u.id) && this.bioOk();
      let pin = '';
      const ov = h('div', { class: 'lockov' }); this._lockEl = ov;
      const dots = h('div', { class: 'dots' }); const err = h('div', { class: 't-bad', style: { minHeight: '20px', fontWeight: 600, fontSize: '14px' } });
      const draw = () => { dots.innerHTML = ''; const n = Math.max(CC.PIN_MIN, pin.length); for (let i = 0; i < n; i++) dots.appendChild(h('i', { class: i < pin.length ? 'f' : '' })); };
      const open = () => { vib(20); ov.classList.add('out'); this._lockEl = null; this.lastTouch = Date.now(); this._hiddenAt = 0; setTimeout(() => ov.remove(), 250); if (day0 && !overlays.length && !this.permEdit && this.stack.length === 1 && this.core.today(this.branchId) !== day0) this.refresh(); if (this.showDayOpen) this.showDayOpen(); };
      const askBio = () => this.bioAsk('فتح البرنامج', r => { if (r === 'ok') open(); });
      const tries = { n: 0, until: 0 };
      const tryPin = () => {
        if (tries.until > Date.now()) { err.textContent = 'استنى ' + Math.ceil((tries.until - Date.now()) / 1000) + ' ثانية'; return; }
        if (this.core.checkPin(u.id, pin)) { open(); return; }
        tries.n++; if (tries.n >= 5) { tries.until = Date.now() + 30000; tries.n = 0; err.textContent = 'غلط كتير.. استنى 30 ثانية'; } else err.textContent = 'الرقم السري غلط';
        vib(60); dots.classList.remove('shake'); void dots.offsetWidth; dots.classList.add('shake'); pin = ''; draw();
      };
      const pad = h('div', { class: 'pad' });
      ['1', '2', '3', '4', '5', '6', '7', '8', '9', bio ? 'بصمة' : '', '0', '⌫'].forEach(k => pad.appendChild(h('button', { class: k.length > 1 || k === '' || k === '⌫' ? 'x' : '', onclick: () => {
        vib(8); err.textContent = '';
        if (k === 'بصمة') { askBio(); return; } if (k === '⌫') { pin = pin.slice(0, -1); draw(); return; } if (!k || pin.length >= 12) return;
        pin += k; draw(); if (pin.length >= CC.PIN_MIN && this.core.checkPin(u.id, pin)) tryPin();
      } }, k)));
      draw(); this.padKeys(pad, () => tryPin());
      ov.appendChild(h('div', { class: 'login' }, h('div', { class: 'logo' }, icon('lock')),
        h('div', { style: { marginTop: '16px', fontWeight: 800, fontSize: '20px' } }, u.name),
        h('div', { class: 't-sub', style: { marginTop: '4px' } }, 'البرنامج مقفول — ' + (bio ? 'البصمة أو الرقم السري' : 'اكتب الرقم السري')),
        dots, err, pad,
        h('div', { class: 'btns', style: { marginTop: '14px', width: '100%', maxWidth: '320px' } }, h('button', { class: 'btn soft', onclick: tryPin }, 'فتح'), h('button', { class: 'btn gray', onclick: () => { ov.remove(); this._lockEl = null; this.logout(); } }, tray ? 'رجوع' : 'تسجيل خروج'))));
      document.body.appendChild(ov);
      if (bio) setTimeout(askBio, 350);
    },
    logout(auto) {
      this.flush();
      if (this._lockEl) { this._lockEl.remove(); this._lockEl = null; }
      while (overlays.length) closeTop();
      this.user = null; this.realUser = null; this.stack = [];
      if (G.CashierSync && G.CashierSync.unelevate) G.CashierSync.unelevate().catch(() => { });
      this.showLogin(auto ? 'البرنامج اتقفل لوحده عشان محدش استخدمه فترة' : '', !auto);
    },
    showLogin(msg, pick) {
      const app = document.getElementById('app'); app.innerHTML = '';
      const free = this.core.noPinOwner();
      if (free) { this.login(free, ''); return; }
      const users = this.db.users.filter(u => u.active !== false && !u.deleted && (u.pin || this.core.isMain(u)));
      const colors = ['#2f7bf5', '#22a45d', '#f08c00', '#7a5af5', '#e5484d', '#0fa3b1', '#d6409f'];
      const lastId = this.pref('last_user');
      let chosen = pick && users.length ? null : (users.find(u => u.id === lastId) || (users.length === 1 ? users[0] : null));
      const wrap = h('div', { class: 'screen enter-fade' });
      const build = () => {
        wrap.innerHTML = '';
        const box = h('div', { class: 'login' });
        box.appendChild(h('div', { class: 'logo' }, icon('receipt')));
        box.appendChild(h('div', { style: { fontSize: '26px', fontWeight: 800, marginTop: '16px' } }, 'Cashier'));
        if (msg) box.appendChild(h('div', { class: 'note blue', style: { marginTop: '14px' } }, msg));
        if (!chosen) {
          box.appendChild(h('div', { class: 't-sub', style: { margin: '8px 0 22px', fontWeight: 600 } }, 'انت مين؟'));
          const grid = h('div', { class: 'users stagger' });
          users.forEach((u, i) => grid.appendChild(h('div', { class: 'ucard tap', onclick: () => { vib(); chosen = u; build(); } },
            h('div', { class: 'av', style: { background: colors[i % colors.length] } }, u.name.trim().charAt(0)),
            h('div', null, u.name))));
          box.appendChild(grid);
        } else if (!chosen.pin) { setTimeout(() => { this.login(chosen, ''); toast('الحساب ده مفيهوش رقم سري — فعّله من الأمان'); }, 0); return;
        } else {
          let pin = '';
          const bio = this.bioUsers().includes(chosen.id) && this.bioOk();
          const dots = h('div', { class: 'dots' });
          const draw = () => { dots.innerHTML = ''; const n = Math.max(CC.PIN_MIN, pin.length); for (let i = 0; i < n; i++) dots.appendChild(h('i', { class: i < pin.length ? 'f' : '' })); };
          draw();
          box.appendChild(h('div', { style: { marginTop: '18px', fontWeight: 700, fontSize: '18px' } }, chosen.name));
          box.appendChild(h('div', { class: 't-sub', style: { marginTop: '4px' } }, bio ? 'البصمة أو الرقم السري' : 'اكتب الرقم السري'));
          box.appendChild(dots);
          const err = h('div', { class: 't-bad', style: { minHeight: '20px', fontWeight: 600, fontSize: '14px' } });
          box.appendChild(err);
          const askBio = () => this.bioAsk('دخول ' + chosen.name, r => { if (r === 'ok') { vib(20); this.login(chosen, ''); } });
          const lockKey = 'lock_' + chosen.id;
          const tryLogin = () => {
            const lk = this._locks || (this._locks = {});
            if (lk[lockKey] && lk[lockKey].until > Date.now()) { err.textContent = 'استنى ' + Math.ceil((lk[lockKey].until - Date.now()) / 1000) + ' ثانية'; return; }
            if (this.core.checkPin(chosen.id, pin)) { vib(20); this.login(chosen, pin); return; }
            const L = lk[lockKey] || (lk[lockKey] = { n: 0, until: 0 }); L.n++;
            if (L.n >= 5) { L.until = Date.now() + 30000; L.n = 0; err.textContent = 'غلط كتير.. استنى 30 ثانية'; }
            else err.textContent = 'الرقم السري غلط';
            vib(60); dots.classList.remove('shake'); void dots.offsetWidth; dots.classList.add('shake'); pin = ''; draw();
          };
          const padEl = h('div', { class: 'pad' });
          ['1', '2', '3', '4', '5', '6', '7', '8', '9', bio ? 'بصمة' : '', '0', '⌫'].forEach(k => {
            padEl.appendChild(h('button', { class: k.length > 1 || k === '' || k === '⌫' ? 'x' : '', onclick: () => {
              vib(8); err.textContent = '';
              if (k === 'بصمة') { askBio(); return; }
              if (k === '⌫') { pin = pin.slice(0, -1); draw(); return; }
              if (!k) return;
              if (pin.length >= 12) return;
              pin += k; draw();
              if (pin.length >= CC.PIN_MIN && this.core.checkPin(chosen.id, pin)) tryLogin();
            } }, k));
          });
          box.appendChild(padEl); this.padKeys(padEl, () => tryLogin());
          box.appendChild(h('div', { class: 'btns', style: { marginTop: '18px', width: '100%', maxWidth: '320px' } },
            users.length > 1 ? h('button', { class: 'btn gray', onclick: () => { chosen = null; build(); } }, 'مستخدم تاني') : null,
            h('button', { class: 'btn soft', onclick: tryLogin }, 'دخول')));
          if (bio) setTimeout(askBio, 350);
        }
        box.appendChild(h('div', { id: 'upd-login' }));
        wrap.appendChild(box);
        if (G.CashierUpdate) setTimeout(() => G.CashierUpdate.drawLogin(), 0);
      };
      build();
      app.appendChild(wrap);
      // keyboard typing for the PC
      wrap.tabIndex = -1;
    },
    login(u, pin) {
      this.realUser = u; this.user = u; this.lastTouch = Date.now();
      this.pref('last_user', u.id); this._ws = {}; this._wsKey = '';
      setTimeout(() => { if (this.showRefused) this.showRefused(); }, 1500);
      // backups: owners with the access, and every PC (always encrypted with the main owner's PIN)
      this._bkOk = this.core.can(u, 'backup') || !!(AND && AND.isDesktop && AND.isDesktop() && AND.hasBackupKey && AND.hasBackupKey());
      if (this.core.isMain(u) && pin && AND && AND.setBackupKey && AND.hasBackupKey && (!AND.hasBackupKey() || this.pref('bk_ph') !== CC.hashPin(pin))) { try { AND.setBackupKey(pin); this.pref('bk_ph', CC.hashPin(pin)); } catch (e) { } }
      if (pin && u.role === 'owner' && G.CashierSync && G.CashierSync.elevate) G.CashierSync.elevate(u, pin).catch(() => { });
      this.pickBranch();
      if (this.showDayOpen) this.showDayOpen();
    },
    defSeller() { return this.core.defaultSeller(this.branchId, this.user); },
    myBranches(u) { u = u || this.user; return this.db.branches.filter(b => !u || this.core.isMain(u) || !Array.isArray(u.branches) || u.branches.includes(b.id)); },
    pickBranch() {
      const mine = this.myBranches();
      if (mine.length === 1 && !(this.realUser && this.core.isBoss(this.realUser))) { this.setBranch(mine[0].id); return; }
      const app = document.getElementById('app'); app.innerHTML = '';
      const last = (this.db.settings.lastBranch || {})[this.user.id];
      const owner = this.realUser && this.realUser.role === 'owner';
      const greet = h('div', { class: 'greet' + (owner ? ' tap' : ''), onclick: owner ? () => this.asUserSheet() : null },
        h('span', null, 'أهلًا بيك ', h('b', null, this.user.name)), owner ? h('i', null, '▾') : null);
      const scr = h('div', { class: 'screen enter-fade' },
        h('div', { class: 'login' },
          h('div', { class: 'logo' }, icon('store')),
          h('div', { style: { fontSize: '22px', fontWeight: 800, margin: '16px 0 22px' } }, 'هتدخل على أنهي فرع؟'),
          h('div', { class: 'stagger', style: { width: '100%', maxWidth: '480px' } },
            mine.map(b => h('div', { class: 'card tap', onclick: () => { vib(); this.setBranch(b.id); } },
              row({ icon: this.brIcon(b), color: b.id === last ? 'c-green' : 'c-blue', title: b.name, sub: b.id === last ? 'آخر فرع دخلته' : (b.address || 'اضغط للدخول'), chev: true })))),
          h('div', { style: { flex: 1 } }), greet));
      app.appendChild(scr);
    },
    asUserSheet() {
      const s = sheet('ادخل باسم مين؟', () => listCard(this.db.users.filter(u => u.active !== false && !u.deleted && !u.nameOnly).map(u => row({ icon: h('b', null, u.name.charAt(0)), color: u.id === this.user.id ? 'c-green' : (u.role === 'owner' ? 'c-purple' : 'c-blue'), title: u.name,
        sub: (CC.ROLE_NAMES[u.role] || '') + (u.id === this.user.id ? ' — دلوقتي' : ''), onclick: () => { s.close(); vib(); this.user = u; this._bkOk = this.core.can(u, 'backup') || this.core.can(this.realUser, 'backup'); this.pickBranch(); } }))));
    },
    brIcon(b) { return b.logo ? h('img', { src: b.logo, style: { width: '100%', height: '100%', objectFit: 'cover', borderRadius: 'inherit' } }) : 'store'; },
    autoCloseAll() { if (G.CashierClock && G.CashierClock.wait) return false; try { let ch = false; const by = this.user ? this.user.id : ''; this.db.branches.forEach(b => { if (this.core.autoClose(b.id, by)) ch = true; if (this.core.autoMonthClose(b.id)) ch = true; }); return ch; } catch (e) { return false; } },
    // the branch's logo (if uploaded) in place of its code at the top of the screens
    brMark(bid) { const b = this.core.branch(bid || this.branchId); if (b && b.logo) return h('img', { src: b.logo, alt: '' }); return this.brCode(bid); },
    brHasLogo(bid) { const b = this.core.branch(bid || this.branchId); return !!(b && b.logo); },
    brCode(bid) { const b = this.core.branch(bid || this.branchId); return b ? (b.short || String(b.id).toUpperCase()) : ''; },
    // runs a money-changing edit/cancel; if the record is old (or paid from the safe) asks where the money goes
    async runMoney(fn, okMsg) {
      if (this.permEdit) { toast('ده وضع الأقفال، مفيش حاجة بتتحفظ'); return null; }
      try { const r = fn(undefined); if (okMsg) toast(okMsg); this.save(); return r || true; }
      catch (e) {
        if (!e.needBox) { this.run(() => { throw e; }); return null; }
        const nb = e.needBox; const msg = nb.dir === 'in' ? 'فيه ' + G.UI.fmt(nb.amount) + ' ج هتدخل. تدخل فين؟' : 'فيه ' + G.UI.fmt(nb.amount) + ' ج هتطلع. تطلع منين؟';
        const box = await G.UI.choiceDlg('الفلوس', msg, [{ v: 'drawer', t: 'درج النهارده' }, { v: 'safe', t: 'الخزنة' }]);
        if (!box) return null;
        return this.run(() => fn(box), okMsg);
      }
    },
    // a record of a month whose profit was given out: nothing in it changes
    lockNote(rec) {
      const m = this.core.lockedBy(rec.branchId, rec.day); if (!m) return null;
      return h('div', { class: 'note blue' }, 'شهر ' + G.UI.monthLabel(rec.day.slice(0, 7)) + ' اتقفل بعد توزيع الأرباح، ومفيش حاجة فيه بتتغير. لو فيه غلطة سجّلها بعملية جديدة.');
    },
    // before adding a name: is there a similar one (also deleted ones)? resolves 'same' | 'new' | null(cancel)
    async similarAsk(list, name, label) {
      const m = CC.findSimilar(list, name); if (!m) return { k: 'new' };
      const dead = m.active === false;
      const v = await G.UI.choiceDlg('اسم شبهه', 'فيه "' + m.name + '"' + (dead ? ' (اتمسح قبل كده)' : '') + '. هو نفس ' + (label || 'الاسم') + ' ولا ده جديد؟', [{ v: 'same', t: 'نفسه' }, { v: 'new', t: 'جديد' }]);
      return v ? { k: v, m } : null;
    },
    // ---------- from one branch to the other by its logo ----------
    // what is being written in a branch (the invoice, an expense, the filters, the open screens) stays with it until he comes back
    keepBranch() {
      const k = this._wsKey; if (!k || !this._ws) return null;
      this.saveCart(); const v = {}; WS_VARS.forEach(n => { v[n] = this[n]; });
      return (this._ws[k] = { v, tab: this.tabName, stack: this.stack, to: '' });
    },
    takeBranch(id) {
      if (!this._ws) this._ws = {};
      const k = this.user.id + '|' + id, ws = this._ws[k] || null; this._wsKey = k;
      WS_VARS.forEach(n => { this[n] = ws ? ws.v[n] : undefined; });
      return ws;
    },
    otherBranches() { return this.user && !this.permEdit && this.stage && this.stack.length ? this.myBranches().filter(b => b.id !== this.branchId) : []; },
    // the logo at the top of a screen
    brPill(cls, style) {
      const go = this.otherBranches().length > 0;
      return h('div', { class: cls + (this.brHasLogo() ? ' lg' : '') + (go ? ' go' : ''), style: style || null, onclick: go ? () => this.logoTap() : null }, this.brMark());
    },
    logoTap() {
      const L = this.otherBranches(); if (!L.length || this._swTo) return; vib(12);
      if (L.length === 1) { this.switchBranch(L[0].id); return; }
      const s = sheet('تروح أنهي فرع؟', () => listCard(this.myBranches().map(b => row({ icon: this.brIcon(b), color: b.id === this.branchId ? 'c-green' : 'c-blue', title: b.name, sub: b.id === this.branchId ? 'انت هنا' : '', chev: b.id !== this.branchId, onclick: () => { s.close(); if (b.id !== this.branchId) this.switchBranch(b.id); } }))));
    },
    // the same screen in the other branch
    switchBranch(id) {
      if (id === this.branchId || !this.core.branch(id)) return;
      if (this._swipe) this._swipe.end();
      if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
      this._swTo = true; setTimeout(() => { this._swTo = false; }, 350);
      const sig = () => this.tabName + '>' + this.stack.map(s => s.name).join('>');
      const from = this.keepBranch(), here = sig(), tab = this.tabName, old = this.stack;
      old.forEach(s => { s.scrollTop = s.el && s.el._scroll ? s.el._scroll.scrollTop : s.scrollTop || 0; }); old.forEach(s => { if (s.el) s.el.remove(); });
      const ws = this.setBranch(id, { same: true, kept: true });
      let keep = null;
      if (ws && ws.to === here) { this.stack = ws.stack; this.tabName = ws.tab; keep = this.stack[this.stack.length - 1]; } // he left the other branch for this very screen: everything in it comes back
      else {
        // a record of this branch (an invoice, a code...) isn't in the other one: its list opens
        const st = []; for (const s of old) { if (st.length && (WS_ONE.has(s.name) || (s.name === 'sales' && from.v.cart && from.v.cart.editId))) break;
          const mine = ws && ws.stack.find(x => x.name === s.name); const p = mine && mine.params._st ? mine.params : Object.assign({}, s.params); if (!(mine && p === mine.params)) { delete p._st; } st.push({ name: s.name, params: p, scrollTop: s.scrollTop }); }
        this.stack = st; this.tabName = tab;
        if (st.length === 1 && ws) { const m = ws.stack[0]; if (m && m.name === st[0].name && ws.stack.length === 1) { st[0] = m; keep = m; } }
      }
      // the period he is looking at goes with him, the other filters stay with their branch
      WS_VARS.forEach(n => { const a = from.v[n]; if (!a || typeof a !== 'object' || a.range === undefined) return; const b = this[n] || (this[n] = { t: {} }); b.range = a.range; ['from', 'to'].forEach(k => { if (a[k] !== undefined) b[k] = a[k]; }); });
      if (this._cashF && from.v._cashF) this._cashF.bid = id; else if (from.v._cashF) this._cashF = Object.assign({}, from.v._cashF, { bid: id });
      if (from.v._fdF && !this._fdF) this._fdF = Object.assign({}, from.v._fdF);
      this.drawNav();
      const top = this.stack[this.stack.length - 1];
      if (keep && keep.el && keep.el._typed && WS_LIVE.has(keep.name)) { // something half written that lives only on the screen
        const el = keep.el; el.classList.remove('enter-fwd', 'enter-back', 'leave-fwd', 'leave-back'); el.classList.add('enter-fade'); el.style.display = ''; this.stage.appendChild(el); this.navEl.style.display = this.stack.length === 1 ? '' : 'none'; if (el._scroll) el._scroll.scrollTop = keep.scrollTop || 0;
      } else { top.el = null; this.renderTop('fade', top.scrollTop); }
      from.to = sig();
      toast('انت دلوقتي في ' + this.br().name);
    },
    // stay: { tab, y } the tab to stay on, at the same place
    setBranch(id, stay) {
      if (!stay || !stay.kept) this.keepBranch();
      const ws = this.takeBranch(id);
      this.branchId = id;
      this.autoCloseAll();
      const lb = this.db.settings.lastBranch || (this.db.settings.lastBranch = {}); lb[this.user.id] = id; this.save();
      if (!ws || !ws.v.cart) this.cart = this.loadCart();
      if (stay && stay.same) return ws;
      this.mountShell(stay && stay.tab);
      if (stay && this.stack[0] && this.stack[0].el && this.stack[0].el._scroll) this.stack[0].el._scroll.scrollTop = stay.y || 0;
    },

    // ---------- shell & routing ----------
    tabs() {
      const t = [];
      if (this.can('sell')) t.push({ k: 'sales', t: 'المبيعات', i: 'cart', p: 'sell' });
      if (this.can('ret')) t.push({ k: 'returns', t: 'المرتجعات', i: 'ret', p: 'ret' });
      if (this.can('expense')) t.push({ k: 'expenses', t: 'المصاريف', i: 'wallet', p: 'expense' });
      if (this.can('codes')) t.push({ k: 'codes', t: 'الأكواد', i: 'tag', p: 'codes' });
      if (this.hrTab && this.hrTab()) t.push({ k: 'hr', t: 'HR', i: 'users' });
      t.push({ k: 'more', t: 'المزيد', i: 'dots' });
      return t;
    },
    homeTab() { return this.tabs()[0].k; },
    mountShell(tab) {
      const app = document.getElementById('app'); app.innerHTML = '';
      this.stage = h('div', { style: { position: 'absolute', top: '0', right: '0', bottom: '0', left: '0' } });
      this.navEl = h('div', { class: 'nav' });
      app.append(this.stage, this.navEl);
      this.stack = []; this._swipe = null;
      this.swipeTabs();
      this.tab(tab || this.homeTab(), true);
    },
    drawNav() {
      this.navEl.innerHTML = '';
      this.tabs().forEach(t => this.navEl.appendChild(h('button', { class: t.k === this.tabName ? 'on' : '', 'data-perm': t.p || null, 'data-t': t.k, onclick: () => { vib(8); this.tab(t.k); } },
        h('div', { class: 'pill' }, icon(t.i)), t.t)));
      this.ntDot();
    },
    // the program's owner only: a red dot on المزيد while something in the general notices waits for him
    ntDot() {
      // the HR tab may have been switched from another device
      if (this.navEl && this.user && !this._swipe && [...this.navEl.children].map(b => b.dataset.t).join() !== this.tabs().map(t => t.k).join()) { this.drawNav(); return; }
      const p = this.navEl && this.navEl.querySelector('[data-t=more] .pill'); if (!p) return; let on = false, d = p.querySelector('.rd');
      try { on = !!this.user && !this.permEdit && !!this.ntCards && this.core.isMain(this.user) && this.ntCards().some(x => x.n > 0); } catch (e) { on = false; }
      if (on && !d) p.appendChild(h('span', { class: 'rd' })); else if (!on && d) d.remove();
    },
    tab(name, first) {
      if (this._swipe) this._swipe.end();
      if (!first && name === this.tabName && this.stack.length === 1) { const sc = this.stack[0].el && this.stack[0].el._scroll; if (sc) sc.scrollTo({ top: 0, behavior: 'smooth' }); return; }
      this.tabName = name;
      this.stack.forEach(s => s.el && s.el.remove());
      this.stack = [{ name, params: {} }];
      this.drawNav(); this.navEl.style.display = '';
      this.renderTop('fade');
    },
    // records older than a year stay in their files: opened when a screen asks for them
    olderBtn() { return this.db._miss ? h('button', { class: 'btn gray block mt', onclick: () => { toast('بيفتح الشهور القديمة...'); setTimeout(() => { this.core.needOld(''); this.refresh(); }, 60); } }, 'عرض الأقدم من سنة') : null; },
    go(name, params) {
      if (this.db._miss && params) { try { this.core.prepare(name, [params]); } catch (e) { } }
      if (this._swipe) this._swipe.end();
      vib(8);
      const prev = this.stack[this.stack.length - 1];
      if (prev && prev.el) { prev.scrollTop = prev.el._scroll ? prev.el._scroll.scrollTop : 0; const old = prev.el; old.classList.remove('enter-fwd', 'enter-back', 'enter-fade'); old.classList.add('leave-fwd'); setTimeout(() => { if (old.parentNode) old.style.display = 'none'; old.classList.remove('leave-fwd'); }, 330); }
      this.stack.push({ name, params: params || {} });
      this.renderTop('fwd');
    },
    replace(name, params) { const cur = this.stack.pop(); if (cur && cur.el) cur.el.remove(); this.stack.push({ name, params: params || {} }); this.renderTop('fade'); },
    back() {
      if (closeTop()) return true;
      if (this._swipe) this._swipe.end();
      if (this.stack.length <= 1) { if (this.tabName !== this.homeTab()) { this.tab(this.homeTab()); return true; } return false; }
      const cur = this.stack.pop();
      if (cur.el) { const el = cur.el; el.classList.remove('enter-fwd', 'enter-back', 'enter-fade'); el.classList.add('leave-back'); setTimeout(() => el.remove(), 320); }
      const top = this.stack[this.stack.length - 1];
      if (top.el) top.el.remove();
      this.renderTop('back', top.scrollTop);
      return true;
    },
    // phones: drag sideways to move between the bottom tabs (each phone has its own on/off)
    swipeOn() { return !(AND && AND.isDesktop && AND.isDesktop()) && this.pref('swipe_tabs') !== '0'; },
    swipeTabs() {
      const st = this.stage, app = this; let s = null; // a finger that is down, before we know what it wants
      // something under the finger that scrolls sideways itself (the invoice table) keeps the drag
      const sideways = el => { for (; el && el !== st; el = el.parentElement) if (el.scrollWidth > el.clientWidth + 4 && /auto|scroll/.test(getComputedStyle(el).overflowX)) return true; return false; };
      const setX = (el, x) => { el.style.transform = 'translate3d(' + x + 'px,0,0)'; };
      const begin = dx => {
        const T = app.tabs(), i = T.findIndex(t => t.k === app.tabName), to = T[dx > 0 ? i + 1 : i - 1], cur = app.stack[0].el; // right to left: the next tab is on the left
        if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
        cur.classList.remove('enter-fwd', 'enter-back', 'enter-fade'); const W = st.clientWidth, side = dx > 0 ? -W : W;
        let el = null; if (to) { el = app.buildScreen(to.k, {}); setX(el, side); st.appendChild(el); }
        const w = { cur, el, to, W, side, x: 0, dirty: false, done: false,
          move(x) { w.x = to ? (dx > 0 ? Math.max(0, Math.min(W, x)) : Math.min(0, Math.max(-W, x))) : x * .22; setX(cur, w.x); if (el) setX(el, side + w.x); },
          // finish now, with no animation
          end() { if (w.done) return; w.done = true; clearTimeout(w.t); app._swipe = null; [cur, el].forEach(e => { if (e) { e.style.transition = ''; e.style.transform = ''; } });
            if (w.go) { cur.remove(); app.stack = [{ name: to.k, params: {}, el }]; if (el._after) setTimeout(el._after, 30); } else if (el) el.remove();
            if (w.dirty) app.refresh(); },
          drop(go) { w.go = go && !!el; const ms = document.body.classList.contains('anim-off') ? 0 : 230; if (w.go) { vib(8); app.tabName = to.k; app.drawNav(); }
            [cur, el].forEach(e => { if (e) e.style.transition = 'transform ' + ms + 'ms cubic-bezier(.22,.8,.3,1)'; });
            setX(cur, w.go ? -side : 0); if (el) setX(el, w.go ? 0 : side); w.t = setTimeout(() => w.end(), ms + 20); } };
        return w;
      };
      st.addEventListener('touchstart', e => {
        s = null; if (e.touches.length !== 1 || app._swipe || !app.user || app.stack.length !== 1 || G.UI.overlays.length || !app.swipeOn()) return;
        const t = e.touches[0]; if (t.clientX < 26 || t.clientX > st.clientWidth - 26 || e.target === document.activeElement || sideways(e.target)) return; // the edges belong to the phone's back gesture
        s = { x: t.clientX, y: t.clientY, at: Date.now() };
      }, { passive: true });
      st.addEventListener('touchmove', e => {
        if (!s) return; const t = e.touches[0], dx = t.clientX - s.x, dy = t.clientY - s.y;
        if (!s.w) {
          if (Math.abs(dx) < 12 && Math.abs(dy) < 12) return;
          if (e.touches.length !== 1 || !e.cancelable || Math.abs(dx) < Math.abs(dy) * 1.6) { s = null; return; }
          s.w = app._swipe = begin(dx); s.x0 = dx;
        }
        if (s.w.done) { s = null; return; }
        if (e.cancelable) e.preventDefault(); s.dx = dx - s.x0; s.w.move(s.dx);
      }, { passive: false });
      const up = cancel => { const q = s; s = null; if (!q || !q.w || q.w.done) return; const x = q.w.x, v = Math.abs(x) / Math.max(1, Date.now() - q.at); q.w.drop(!cancel && (Math.abs(x) > q.w.W * .33 || (v > .45 && Math.abs(x) > 50))); };
      st.addEventListener('touchend', () => up(false), { passive: true }); st.addEventListener('touchcancel', () => up(true), { passive: true });
    },
    onBack() { if (!this.user) return false; return this.back(); },
    refresh() { if (this._swipe) { this._swipe.dirty = true; return; } const top = this.stack[this.stack.length - 1]; if (!top) return; const y = top.el && top.el._scroll ? top.el._scroll.scrollTop : 0; if (top.el) top.el.remove(); this.renderTop(null, y); },
    buildScreen(name, params) {
      const fn = this.screens[name];
      let el;
      try { el = fn ? fn.call(this, params) : page({ title: 'مش موجود', back: true }); }
      catch (e) { console.error(e); el = page({ title: 'حصلت مشكلة', back: true, body: [h('div', { class: 'note red' }, String(e && e.message || e))] }); }
      if (this.roScreen(name)) { el.classList.add('ro'); if (el._scroll && el._scroll.firstChild) el._scroll.firstChild.prepend(h('div', { class: 'note blue rohint' }, '👁️ للاطلاع بس — مش هتقدر تغيّر حاجة هنا')); }
      return el;
    },
    renderTop(anim, scrollTop) {
      const top = this.stack[this.stack.length - 1];
      const el = this.buildScreen(top.name, top.params); top.el = el;
      if (anim === 'fwd') el.classList.add('enter-fwd'); else if (anim === 'back') el.classList.add('enter-back'); else if (anim === 'fade') el.classList.add('enter-fade');
      this.stage.appendChild(el);
      const root = this.stack.length === 1;
      this.navEl.style.display = root ? '' : 'none';
      if (el._scroll) { el._scroll.classList.toggle('nonav', !root); if (scrollTop) el._scroll.scrollTop = scrollTop; }
      if (el._after) setTimeout(el._after, 30);
    },
    guard(perm) { if (!this.can(perm)) { toast('مش معاك صلاحية للحتة دي'); return false; } return true; },
    run(fn, okMsg) {
      if (this.permEdit) { toast('ده وضع الأقفال، مفيش حاجة بتتحفظ'); return false; }
      try { const r = fn(); if (okMsg) toast(okMsg); vib(15); return r === undefined ? true : r; }
      catch (e) { vib(60); if (App.isBug && App.isBug(e)) { App.logErr('bug', e && e.message ? e.message : String(e), { stack: e && e.stack }); alertDlg('تنبيه', 'حصل خطأ في البرنامج واتسجل لصاحب المحل. جرّب تاني.'); return false; } alertDlg('تنبيه', e && e.message ? e.message : String(e)); return false; }
    },
    bellBtn() { return null; },
    logPerm(section) { return ({ stock: 'stockLog', purchases: 'purchasesEditLog' })[section] || 'logs'; },
    logBtn(section) { const p = this.logPerm(section); return this.can(p) ? G.UI.tagp(G.UI.circle('clock', () => this.go('editLog', { section })), p) : null; },
    // "القائم بالعملية" picker: defaults to the open account
    doerSelect(val, onChange) { const list = this.core.sellersFor(this.branchId); if (val && !list.some(u => u.id === val) && this.core.user(val)) list.push(this.core.user(val)); return G.UI.select(list.map(u => ({ v: u.id, t: u.name })), val || this.user.id, onChange); },
    userName(id) { const u = this.core.user(id); return u ? u.name : '—'; },
    branchUsers() { return this.db.users.filter(u => u.active !== false && (u.role === 'owner' || (u.branches || []).includes(this.branchId))); }
  };

  // ================= MORE =================
  App.screens.more = function () {
    const app = this; const groups = [];
    const can = p => !p || this.can(p);
    const owner = this.can('branchManage');
    const tile = (t, i, c, fn, perm, extra) => (!perm || this.see(perm)) ? h('div', Object.assign({ class: 'mtile', 'data-perm': perm || null, onclick: () => { vib(); fn(); } }, extra || {}), h('div', { class: 'ic ' + c }, typeof i === 'string' ? icon(i) : i), t) : null;
    const big = (tiles, two) => { tiles = tiles.filter(Boolean); if (tiles.length) groups.push(h('div', { class: 'mbig' }, h('div', { class: 'mgrid' + (two ? ' two' : '') }, tiles))); };
    // a card with 2 big tiles on top and 3 normal ones under them
    const big23 = (two, three) => { two = two.filter(Boolean); three = three.filter(Boolean); if (!two.length && !three.length) return;
      groups.push(h('div', { class: 'mbig' }, two.length ? h('div', { class: 'mgrid two' }, two) : null, three.length ? h('div', { class: 'mgrid', style: { marginTop: two.length ? '10px' : 0 } }, three) : null)); };
    const anyRep = this.can('reportsMenu') && ['repFull', 'repExp', 'repDist', 'repPur', 'repRet', 'reports', 'repDash'].some(k => this.can(k));
    // what you feed the program
    // what you read from it
    big([
      tile('الخزنة', 'money', 'c-green', () => this.go('cash'), 'cashView'),
      anyRep ? tile('التقارير', 'chart', 'c-blue', () => this.go('reports'), 'reportsMenu') : null,
      tile('تقفيلات الأيام', 'lock', 'c-purple', () => this.go('closing'), 'closingDays'),
      tile('قاعدة العملاء', 'users', 'c-blue', () => this.go('customers'), 'customers'),
      tile('إشعارات تغيير الأسعار', 'note', 'c-orange', () => this.go('notes'), 'viewCost'),
      this.permEdit || !this.ntTile ? tile('إشعارات البيع بسعر أقل من النهائي', 'alert', 'c-red', () => this.go('belowFinal'), 'belowFinal') : this.ntTile(tile)]);
    // what you feed the program: 2 big on top, 3 smaller under them
    const own = this.isOwner(), put = L => (own ? big23(L.slice(0, 2), L.slice(2)) : big(L, true));
    put([
      tile('التأسيس ورأس المال ونسبة الشركاء', 'founding', 'c-blue', () => this.go('founding'), 'founding'),
      tile('تقفيل الشهر وتوزيع الأرباح', 'hand', 'c-green', () => this.go('month'), 'monthClose'),
      tile('الأصناف', 'tag', 'c-purple', () => this.go('categories'), 'categories'),
      tile('الجرد', 'count', 'c-blue', () => this.go('count'), 'count'),
      this.isOwner() ? tile('مبيعات للشركاء', 'cart', 'c-green', () => { if (this.ownCart && this.ownCart.editId) this.ownCart = null; this.go('ownSales'); }) : null]);
    // management
    big([
      tile('الإعدادات', 'gear', 'c-gray', () => this.go('settings'), 'settings'),
      tile('الأمان', 'lock', 'c-blue', () => { App._secSheet = sheet('الأمان', () => App.securityBlock(app)); }),
      tile('المستخدمين والصلاحيات', 'shield', 'c-purple', () => this.go('users'), 'users'),
      tile('الأجهزة', 'store', 'c-green', () => this.go('devices'), 'devices')], true);
    // the invoice, the stickers and the scanners
    big([
      tile('إعدادات الفاتورة', 'receipt', 'c-orange', () => this.go('receiptDesign'), 'receipt'),
      own && App.Bar ? tile('إعدادات الباركود', App.Bar.icon('bc'), 'c-purple', () => this.go('barcodeSet')) : null,
      own && App.Bar ? tile('ماسح الكمبيوتر', App.Bar.icon('gun'), 'c-blue', () => this.go('gunSet')) : null,
      own && App.Bar ? tile('ماسح الموبايل', App.Bar.icon('cam'), 'c-green', () => this.go('camSet')) : null], true);
    // branches: 3 per row, add after the last one
    const brTiles = this.myBranches(this.realUser && this.core.isBoss(this.realUser) ? this.realUser : this.user).map(b => {
      const cur = b.id === this.branchId;
      return h('div', { class: 'mtile' + (cur ? ' cur' : ''), 'data-perm': 'br:' + b.id, onclick: () => { if (cur) { toast('انت موجود فيه بالفعل'); return; } vib(); const sc = this.stack[0] && this.stack[0].el && this.stack[0].el._scroll; this.setBranch(b.id, { tab: 'more', y: sc ? sc.scrollTop : 0 }); toast('دخلت على ' + b.name); } },
        owner ? h('span', { class: 'gr', onclick: e => { e.stopPropagation(); vib(); branchSheet(app, b); } }, icon('gear')) : null,
        h('div', { class: 'ic ' + (cur ? 'c-green' : 'c-blue') }, this.brIcon(b) === 'store' ? icon('store') : this.brIcon(b)), b.name, h('small', null, cur ? 'انت هنا' : this.brCode(b.id)));
    });
    if (owner) brTiles.push(h('div', { class: 'mtile add', 'data-perm': 'branchManage', onclick: () => branchSheet(app, null) }, h('div', { class: 'ic c-blue' }, icon('plus')), 'إضافة فرع'));
    big(brTiles);
    big([
      h('div', { class: 'mtile lo', onclick: () => this.logout() }, h('div', { class: 'ic c-red' }, icon('logout')), 'تسجيل خروج'),
      tile('النسخ الاحتياطي', 'backup', 'c-green', () => this.go('backup'), 'backup')], true);
    groups.push(h('div', { class: 'center muted', style: { margin: '18px 0' } }, 'Cashier ' + (AND && AND.version ? AND.version() : '')));

    const imp = this.realUser && this.realUser.id !== this.user.id;
    const showRole = this.realUser && this.core.isBoss(this.realUser);
    if (this.permEdit) return page({ title: this.permEdit.draft.name, sub: 'وضع الأقفال', nav: true, body: groups });
    return page({ title: this.user.name, sub: showRole ? (CC.ROLE_NAMES[this.user.role] || '') + (imp ? ' — دخلت باسمه' : '') : '', nav: true, body: groups, actions: [App.syncSquare ? App.syncSquare.call(this) : null] });
  };
  App.securityBlock = function (app) {
    const core = app.core, me = app.user, own = me.role === 'owner', AND0 = G.Android;
    const bioOn = app.bioUsers().includes(me.id);
    const pinBtn = own ? h('button', { class: 'sq', onclick: async () => {
      const a = await G.UI.prompt(me.pin ? 'رقم سري جديد' : 'تفعيل الرقم السري', CC.PIN_MIN + ' أرقام أو أكتر', { inputmode: 'numeric', type: 'password', big: true }); if (a === null) return;
      const b = await G.UI.prompt('اكتبه تاني', '', { inputmode: 'numeric', type: 'password', big: true }); if (b === null) return;
      if (CC.toEn(a) !== CC.toEn(b)) { G.UI.alertDlg('تنبيه', 'الرقمين مش زي بعض'); return; }
      const pin = CC.toEn(a).replace(/\D/g, '');
      if (app.run(() => core.changePin(me.id, pin), me.pin ? 'الرقم السري اتغير' : 'الرقم السري اتفعّل')) {
        core.log(app.branchId, me.id, 'settings', 'edit', 'تغيير الرقم السري لـ ' + me.name);
        if (core.isMain(me) && AND0 && AND0.setBackupKey) { try { AND0.setBackupKey(pin); app.scheduleBackup('force'); } catch (e) { } }
        app.refresh(); App._secSheet && App._secSheet.refresh && App._secSheet.refresh();
      }
    } }, icon('lock'), h('b', null, me.pin ? 'تغيير الرقم السري' : 'تفعيل الرقم السري'), h('small', null, me.pin ? 'متفعّل' : 'البرنامج بيفتح من غير رقم سري')) : null;
    const bioBtn = h('button', { class: 'sq' + (bioOn ? ' on' : ''), onclick: () => {
      if (!me.pin) { toast('فعّل الرقم السري الأول'); return; }
      if (bioOn) { app.setBio(me.id, false); toast('البصمة اتشالت'); app.refresh(); App._secSheet && App._secSheet.refresh && App._secSheet.refresh(); return; }
      if (!app.bioOk()) { G.UI.alertDlg('البصمة', 'الجهاز ده مفيهوش بصمة متسجلة، أو مش بيدعمها.'); return; }
      app.bioAsk('تفعيل البصمة', r => { if (r === 'ok') { app.setBio(me.id, true); toast('البصمة اتفعّلت'); app.refresh(); App._secSheet && App._secSheet.refresh && App._secSheet.refresh(); } });
    } }, icon('shield'), h('b', null, bioOn ? 'البصمة شغالة' : 'إضافة بصمة'), h('small', null, bioOn ? 'دوس عشان تشيلها' : 'على الجهاز ده'));
    if (!App.devFrame) return h('div', { class: own ? 'g2' : '' }, pinBtn, bioBtn);
    const pc = !!(AND0 && AND0.isDesktop && AND0.isDesktop());
    return h('div', null, App.devFrame('phone', pc ? 'البصمة' : 'على الهاتف ده بس', pc ? h('div', { class: 'note blue', style: { margin: 0 } }, 'البصمة بتتفعّل من الهاتف نفسه.') : bioBtn), pinBtn);
  };
  function branchSheet(app, b) {
    const isNew = !b;
    const d = b ? { name: b.name, short: b.short || String(b.id).toUpperCase(), logo: b.logo || '', address: b.address || '', phone: b.phone || '', fb: (b.links || {}).fb || '', ig: (b.links || {}).ig || '', tt: (b.links || {}).tt || '', footer: (b.footer || []).join('\n'), open: (b.hours || {}).open || '11:00', close: (b.hours || {}).close || '00:00' }
      : { name: '', short: '', logo: '', address: app.br().address || '', phone: app.br().phone || '', fb: (app.br().links || {}).fb || '', ig: (app.br().links || {}).ig || '', tt: (app.br().links || {}).tt || '', footer: (app.br().footer || []).join('\n'), open: (app.br().hours || {}).open || '11:00', close: (app.br().hours || {}).close || '00:00' };
    const fileIn = h('input', { type: 'file', accept: 'image/*', class: 'hidden' });
    const logo = h('button', { class: 'logo2' });
    const drawLogo = () => { logo.innerHTML = ''; logo.classList.toggle('empty', !d.logo); logo.appendChild(d.logo ? h('img', { src: d.logo }) : icon('plus')); };
    drawLogo();
    fileIn.addEventListener('change', () => {
      const f = fileIn.files && fileIn.files[0]; if (!f) return;
      const r = new FileReader(); r.onload = () => { const img = new Image(); img.onload = () => { const c = document.createElement('canvas'); const S = 160; c.width = S; c.height = S; const x = c.getContext('2d'); const m = Math.min(img.width, img.height); x.drawImage(img, (img.width - m) / 2, (img.height - m) / 2, m, m, 0, 0, S, S); d.logo = c.toDataURL('image/jpeg', 0.85); drawLogo(); }; img.src = String(r.result); }; r.readAsDataURL(f);
      fileIn.value = '';
    });
    logo.onclick = async () => { if (!d.logo) { fileIn.click(); return; } const v = await G.UI.choiceDlg('الصورة', '', [{ v: 'ch', t: 'تغيير الصورة' }, { v: 'del', t: 'حذف الصورة', danger: true }]); if (v === 'ch') fileIn.click(); if (v === 'del') { d.logo = ''; drawLogo(); } };
    const I = (k, ph, o) => { const e = h('input', Object.assign({ class: 'inp', value: d[k], placeholder: ph }, o || {})); e.addEventListener('input', () => { d[k] = e.value; }); return e; };
    const foot = h('textarea', { class: 'inp' }); foot.value = d.footer; foot.addEventListener('input', () => { d.footer = foot.value; });
    const T = k => { const e = h('input', { class: 'inp', type: 'time', value: d[k] }); e.addEventListener('change', () => { d[k] = e.value || d[k]; }); return e; };
    const s = sheet(isNew ? 'حساب جديد' : 'تعديل حساب ' + b.name, () => [
      h('div', { class: 'top2' }, logo, I('name', 'الاسم', { class: 'inp nm2' }), I('short', 'الرمز', { class: 'inp cd2', maxlength: 4, autocapitalize: 'characters' })), fileIn,
      G.UI.field('العنوان (في الفاتورة)', I('address', '')),
      G.UI.field('رقم الواتساب', I('phone', '', { inputmode: 'tel' })),
      G.UI.field('لينك الفيسبوك (QR)', I('fb', 'https://...', { dir: 'ltr' })), G.UI.field('لينك الإنستجرام (QR)', I('ig', 'https://...', { dir: 'ltr' })), G.UI.field('لينك التيك توك (QR)', I('tt', 'https://...', { dir: 'ltr' })),
      h('div', { class: 'muted', style: { margin: '-4px 6px 10px' } }, 'اللي تسيبه فاضي ما يطلعش له QR في الفاتورة.'),
      G.UI.field('سياسة الاستبدال آخر الفاتورة (كل سطر لوحده)', foot),
      sec('مواعيد الفرع'),
      h('div', { class: 'two' }, G.UI.field('بيفتح الساعة', T('open')), G.UI.field('بيقفل الساعة', T('close'))),
      h('div', { class: 'muted', style: { margin: '-4px 6px 10px' } }, 'لو بيقفل بعد نص الليل، البيع اللي بعد 12 بيتحسب على يومية اليوم اللي قبله.'),
      h('button', { class: 'btn soft block', style: { marginBottom: '10px' }, onclick: () => { if (app.run(() => app.core.applyHoursAll(app.user.id, { open: d.open, close: d.close }), 'كل الفروع بقت بنفس الميعاد')) app.save(); } }, 'طبّق الميعاد ده على كل الفروع'),
      h('button', { class: 'btn block', onclick: async () => {
        const data = { name: d.name, short: d.short, logo: d.logo, address: d.address, phone: d.phone, links: { fb: d.fb, ig: d.ig, tt: d.tt }, footer: d.footer, hours: { open: d.open, close: d.close } };
        if (isNew) {
          if (!d.name.trim()) { toast('اكتب الاسم'); return; }
          const sim = await app.similarAsk(app.db.branches, d.name, 'الحساب'); if (!sim) return;
          if (sim.k === 'same') { toast('الحساب موجود: ' + sim.m.name); return; }
          const nb = app.run(() => app.core.addBranch(app.user.id, d.name, app.branchId, { short: d.short, logo: d.logo }));
          if (!nb) return; app.run(() => app.core.updateBranch(app.user.id, nb.id, data)); toast('الحساب اتضاف: ' + nb.name); s.close(); app.refresh(); return;
        }
        if (app.run(() => app.core.updateBranch(app.user.id, b.id, data), 'اتحفظ')) { s.close(); app.refresh(); }
      } }, 'حفظ')]);
  }
  G.App = App;
  setInterval(() => { if (!document.hidden) App.ntDot(); }, 3000);
})(window);
