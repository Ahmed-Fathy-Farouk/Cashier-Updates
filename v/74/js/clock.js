/* The program's own clock (Egypt time). It doesn't follow the clock of the computer or the phone: that one is only a reference.
   time now = device clock + the difference this device keeps. The difference is measured from the internet whenever there is internet,
   and when someone changes the device clock (right or wrong) a counter inside the device tells by how much, so the time stays right without internet.
   While the program was closed: the same counter if the device wasn't restarted, and on Windows its own record of clock changes.
   Selling never stops because of the clock. */
(function (G) {
  'use strict';
  const CC = G.CashierCore, MIN = 60000, STEP = 1500;
  const A = () => G.Android || null;
  const headless = () => { const a = A(); return !!(a && a.headless && a.headless()); };
  const pref = (k, v) => { const a = A(); try { if (v === undefined) return a && a.getPref ? a.getPref(k) || '' : localStorage.getItem('P' + k) || ''; if (headless()) return ''; if (a && a.setPref) a.setPref(k, String(v)); else localStorage.setItem('P' + k, String(v)); } catch (e) { } return ''; };
  const perf = () => (G.performance && G.performance.now ? G.performance.now() : 0);
  const page = Math.random().toString(36).slice(2); let seenZ = 0;
  if (G.document) G.document.addEventListener('visibilitychange', () => { seenZ++; });

  const K = {
    off: 0, state: '', netAt: 0, how: '', last: null, a: null, need: true, tried: 0, okM: -1e12, startM: 0, wait: false, gFrom: 0, Q: [],
    now() { return Date.now() + this.off; }, // the internet's time as far as this device knows (without the owner's own setting)
    // device clock + the counter that nobody can change, read at the same moment
    raw() {
      const a = A();
      for (let i = 0; i < 3; i++) {
        const w0 = Date.now(); let m = 0, z = 0, b = '';
        if (a && a.mono) { const p = String(a.mono()).split('|'); m = Number(p[0]); z = Number(p[1]) || 0; b = p[2] || ''; } else { m = perf(); z = seenZ; b = page; }
        const w1 = Date.now(); if (Math.abs(w1 - w0) < 250 || i === 2) return { w: w1, m, z, b };
      }
    },
    real() { const a = A(); return !!(a && a.mono); },
    set(off) { this.off = Math.round(off); CC.setClock(this.off); },
    // what is kept on this device: the difference, and where the clocks were at that moment
    save() {
      const r = this.last || this.raw(); const w = Date.now();
      this.a = { o: this.off, w: r.w, m: r.m, b: r.b, r: this.rec || 0, p: this.owe || 0, t: w + this.off, s: this.state, g: this.gFrom, n: this.netAt, h: this.how };
      this.saveM = r.m; pref('clk_a', JSON.stringify(this.a)); if (pref('clk_off') !== String(this.off)) pref('clk_off', String(this.off));
    },
    soon() { if (this._s) return; this._s = setTimeout(() => { this._s = 0; this.save(); }, 60); },
    say(m) { this.Q.push(m); this.drain(); },
    drain() { const f = G.App && G.App.logErr; if (!f || !G.App.Err) return; while (this.Q.length) { try { f('clock', this.Q.shift(), { act: '', screen: '' }); } catch (e) { } } },
    // Windows writes every change of its clock (old time, new time), sometimes a little late: the ones after the last we counted.
    // owe: what the counter already told us and Windows hasn't written yet
    changes() {
      const a = A(); if (!a || !a.clockLog) return null;
      try {
        const x = JSON.parse(a.clockLog(this.rec || 0) || 'null'); if (!x || !x.max) return null; const known = this.rec > 0 && x.max >= this.rec; this.rec = x.max; if (!known) return null;
        let s = 0, done = this.owe ? null : 0; x.ev.filter(e => e.r === 1).forEach(e => { s += e.d; if (done === null && Math.abs(s - this.owe) < 3000) done = s; });
        if (done !== null) { this.owe = 0; return s - done; } return s;
      } catch (e) { return null; }
    },
    init() {
      let a = null; try { a = JSON.parse(pref('clk_a') || 'null'); } catch (e) { a = null; }
      const r = this.last = this.raw(); this.startM = r.m;
      if (!a) { this.set(Number(pref('clk_off')) || 0); this.changes(); this.save(); return; }
      this.netAt = a.n || 0; this.how = a.h || ''; this.state = a.s || ''; this.gFrom = a.g || 0; this.rec = a.r || 0; this.owe = a.p || 0;
      const J = [], same = a.b && a.b === r.b && r.m >= a.m;
      if (same) { const j = (r.w - a.w) - (r.m - a.m); J.push(Math.abs(j) < 2000 + (r.m - a.m) * 2e-4 ? 0 : j); }
      const L = this.changes(); if (L != null) J.push(Math.abs(L) < STEP ? 0 : L);
      const j = J.length ? J.reduce((x, y) => Math.abs(y) < Math.abs(x) ? y : x) : 0;
      this.set(a.o - j); if (Math.abs(j) >= MIN) this.say('الساعة اتغيرت والبرنامج مقفول: ' + K.diff(j) + '. البرنامج ظبط نفسه.');
      const back = a.t - this.now();
      // earlier than the last thing the program saw: the device clock can't be trusted, so it goes on from there
      if (back > 0) { this.set(this.off + back + 1000); if (back > 2 * MIN) this.guess(back); }
      else if (!same && -back > 3 * 86400000 && !this.state) { this.state = 'check'; this.gFrom = this.now(); this.wait = true; }
      this.save();
    },
    guess(back) { if (this.state !== 'guess') { this.state = 'guess'; this.gFrom = this.now(); } this.say('ساعة الجهاز رجعت لورا ' + K.span(back) + ' والنت فاصل. البرنامج كمّل من وقت آخر عملية لحد ما النت يرجع.'); },
    span(ms) { const m = Math.round(Math.abs(ms) / MIN), h = Math.floor(m / 60), d = Math.floor(h / 24); return d ? d + ' يوم' + (h % 24 ? ' و' + (h % 24) + ' ساعة' : '') : h ? h + ' ساعة' + (m % 60 ? ' و' + (m % 60) + ' دقيقة' : '') : m + ' دقيقة'; },
    diff(ms) { return (ms > 0 ? 'اتقدّمت ' : 'اتأخرت ') + this.span(ms); },
    // runs every second and before every operation
    tick() {
      const p = this.last, r = this.raw(); this.last = r; if (!p) return 0;
      let j = (r.w - p.w) - (r.m - p.m); if (Math.abs(j) < STEP) return 0;
      if (r.z !== p.z) { // the device slept in between
        if (this.real()) { const L = this.changes(); if (L != null && Math.abs(L) < Math.abs(j)) j = Math.abs(L) < STEP ? 0 : L; } else if (j > 0) j = 0; // a phone's page doesn't count while it sleeps
        this.need = true; if (!j) { this.check(true); return 0; }
      }
      this.jump(j); return j;
    },
    jump(j) {
      this.set(this.off - j); this.shift(j); this.need = true; if (A() && A().clockLog) { this.owe = (this.owe || 0) + j; if (Math.abs(this.owe) < STEP) this.owe = 0; } if (Math.abs(j) >= MIN) this.say('حد غيّر ساعة الجهاز: ' + this.diff(j) + '. البرنامج فضل على الساعة الصح.');
      this.save(); clearTimeout(this._r); if (A() && A().clockLog) { let n = 0; const f = () => { this.changes(); this.save(); if (this.owe && ++n < 6) this._r = setTimeout(f, 15000); }; this._r = setTimeout(f, 2500); }
      setTimeout(() => this.check(true), 50); this.draw();
    },
    // the waiting times of the program are counted with the device clock: they move with it
    shift(j) {
      const mv = (o, k) => { if (o && typeof o[k] === 'number' && o[k] > 1e12) o[k] += j; }, P = G.App || {}, S = G.CashierSync || {}, R = G.CashierPrint || {}, F = (G.FB && G.FB.Auth) || {};
      ['lastTouch', '_hiddenAt', '_lastBak'].forEach(k => mv(P, k)); ['lastPull', '_devAt', '_okAt', '_actAt'].forEach(k => mv(S, k)); mv(R, '_statT'); mv(F, 'exp'); if (P.Err) { mv(P.Err, 'sent'); mv(P.Err, 'actAt'); }
    },
    // the right time came from the internet. srv: its time, loc: the device clock at that moment
    sample(srv, loc, how) {
      if (!(srv > 1.7e12)) return; const off = srv - loc, d = off - this.off, was = this.state;
      if (how === 'http' && this.netAt && !was && !this.need && Math.abs(d) < 2500) { this.ok(srv, how); return; }
      if (was === 'guess' || was === 'check' || was === 'hand') { if (Math.abs(d) >= 2 * MIN) this.say('الساعة اتظبطت من النت. العمليات اللي اتعملت على الجهاز ده من ' + CC.tsLabel(this.gFrom) + ' لحد ' + CC.tsLabel(this.now()) + ' وقتها كان ' + (d > 0 ? 'متأخر ' : 'متقدّم ') + this.span(d) + '. راجع تاريخها.'); }
      else if (this.netAt && Math.abs(d) >= MIN) this.say('الساعة كان فيها فرق ' + this.span(d) + ' واتظبطت من النت.');
      this.state = ''; this.gFrom = 0; this.set(off); this.ok(srv, how); if (was || Math.abs(d) >= MIN) this.draw();
    },
    ok(srv, how) { const first = !this.netAt || this.need; this.netAt = srv; this.how = how || 'net'; this.need = false; this.wait = false; this.okM = (this.last || this.raw()).m; if (first || this.okM - (this.saveM || 0) > 30000) this.save(); },
    age() { return this.raw().m - this.okM; }, // since the last look at the internet's time
    // asks the internet for the time
    async check(force) {
      const m = this.raw().m; if (this._c || (!force && m - this.tried < 45000)) return; if (force && m - this.tried < 1500) { clearTimeout(this._cf); this._cf = setTimeout(() => this.check(true), 1600); return; }
      this._c = true; this.tried = m;
      try {
        const a = A(); let got = false;
        if (a && a.netTime) { const x = await a.netTime(); if (x && x.srv) { this.tick(); const r = this.raw(); this.sample(x.srv + (r.m - x.m), r.w, 'http'); got = true; } } // plain requests: they work even when the device clock is years away
        const S = G.CashierSync; if (!got && S && S.linked && G.FB) await G.FB.query('cmds', [['seq', '>', 9e15]], null, 1);
      } catch (e) { } this._c = false; this.wait = false;
    },
    // typed by who is standing at the device, when there is no internet and the clock can't be trusted
    hand(ts) {
      const adj = CC.clockAdj(); if (ts < this.a.t + adj - 2 * MIN) throw new Error('الوقت ده قبل آخر عملية اتسجلت'); this.set(ts - adj - Date.now());
      if (!this.gFrom) this.gFrom = this.now(); this.state = 'hand'; this.say('الساعة اتكتبت بالإيد: ' + CC.tsLabel(ts)); this.save(); this.draw();
    },
    // a small red note above: the clock needs a look (it stops nothing)
    alert() {
      if (this.state === 'guess' || this.state === 'check') return 'guess';
      const S = G.CashierSync; return Math.abs(this.off) > 86400000 && S && S.linked && S.status === 'off' ? 'far' : '';
    },
    draw() {
      const D = G.document, U = G.UI; if (!D || !U || !D.body || headless()) return; const k = this.alert(); let e = D.querySelector('.clkbar'); if (!k) { if (e) e.remove(); return; }
      if (e && e._k === k) return; if (e) e.remove();
      e = U.h('button', { class: 'clkbar', onclick: () => this.sheet(k) }, U.icon('clock'), k === 'far' ? 'ساعة الجهاز غلط' : 'الساعة محتاجة مراجعة'); e._k = k; D.body.appendChild(e);
    },
    sheet(k) {
      const U = G.UI, h = U.h; if (k === 'far') { U.alertDlg('ساعة الجهاز غلط', 'فيها فرق ' + this.span(this.off) + '.\nالبرنامج شغال بالساعة الصح والبيع عادي، بس النت مش بيشتغل والساعة كده.\nمن إعدادات الجهاز خلّي التاريخ والساعة "تلقائي".'); return; }
      const inp = h('input', { class: 'inp', type: 'datetime-local', value: CC.cairoInput(CC.clock()) });
      const s = U.sheet('الساعة كام دلوقتي في مصر؟', () => [h('div', { class: 'note blue' }, 'النت فاصل وساعة الجهاز مش مظبوطة. اكتب التاريخ والساعة لو عارفهم، أو اقفل وكمّل بيع عادي. أول ما النت يرجع هتتظبط لوحدها.'), inp,
        h('button', { class: 'btn block mt', onclick: () => { try { this.hand(CC.cairoToTs(inp.value)); s.close(); U.toast('الساعة اتظبطت'); if (G.App && G.App.user) G.App.refresh(); } catch (e) { U.toast(e.message); } } }, 'اظبط')]);
    },
    beat() {
      this.tick(); this.drain(); const m = this.last.m; if (m - (this.saveM || 0) > 60000) this.save();
      if ((this.need || this.state) && m - this.tried > 45000) this.check(); this.draw();
      const e = G.document && G.document.querySelector('.clkbig'); if (e) { const t = G.App && G.App.clockText ? G.App.clockText() : ''; if (e.textContent !== t) e.textContent = t; }
    },
    start() {
      this.init();
      if (G.FB) G.FB.onTime = (srv, loc) => { this.tick(); this.sample(srv, loc, 'net'); };
      if (G.setInterval && !G.CASHIER_NOCLOCK) { setInterval(() => { try { this.beat(); } catch (e) { } }, 1000); setTimeout(() => this.check(true), 1200); setTimeout(() => { this.wait = false; }, 12000); }
      if (G.document) { const f = () => { if (G.document.hidden) this.save(); else { this.tick(); if (!this.real() && this.age() > MIN) this.check(); } }; G.document.addEventListener('visibilitychange', f); G.addEventListener('pagehide', () => this.save()); G.addEventListener('online', () => { if (this.need || this.state || this.age() > 10 * MIN) this.check(); }); }
    }
  };
  G.CashierClock = K; K.start();
})(typeof window !== 'undefined' ? window : globalThis);
