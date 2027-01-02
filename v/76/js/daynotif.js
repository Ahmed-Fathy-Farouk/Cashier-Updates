/* Daily "day closing" notification (phones only).
   The phone wakes this same program in the background at the chosen hour (DayService.java, read-only: it never writes
   data and never sends anything), gets the latest numbers, and shows each branch's drawer. Tapping it opens one picture per branch. */
(function (G) {
  'use strict';
  const { h, icon, row, listCard, card, field, sheet, toast, dayLabel, timeStr, fmtJ, vib, viewImage } = G.UI;
  const App = G.App, CC = G.CashierCore, S = G.CashierSync, FB = G.FB;
  const A = () => G.Android || null;
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const phone = () => { const a = A(); return !!(a && a.setDayAlarm && !(a.isDesktop && a.isDesktop())); };
  const linked = () => !!(S && S.linked);
  const myId = () => { if (!linked()) return 'local'; if (!FB.Auth.uid) FB.Auth.load(); return FB.Auth.uid || ''; };
  const conf = app => Object.assign({ on: false, at: '23:30', devs: [] }, app.db.settings.dayNotif || {});
  const wantAt = app => { const c = conf(app); return c.on && /^\d\d:\d\d$/.test(c.at) && c.devs.includes(myId()) ? c.at : ''; };
  const at12 = t => { const [a, b] = t.split(':').map(Number); return (a % 12 || 12) + ':' + String(b).padStart(2, '0') + (a < 12 ? ' ص' : ' م'); };

  // tell the phone's alarm about the setting (only when it changed)
  App.applyDayNotif = function (force) {
    if (!phone() || !this.core) return;
    const at = wantAt(this); if (!force && at === this._dayAt) return;
    this._dayAt = at;
    // the phone rings by its own Egypt time: moved if the owner's clock setting is different
    let ring = at; try { if (at && Intl && Intl.DateTimeFormat) { const t = Date.now(), p = new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Cairo', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(t).split(':').map(Number), q = CC.cairoParts(t + CC.clockAdj()); let d = (q.h * 60 + q.mi) - (p[0] * 60 + p[1]); if (d) { const x = (Number(at.slice(0, 2)) * 60 + Number(at.slice(3)) - d + 2880) % 1440; ring = String(Math.floor(x / 60)).padStart(2, '0') + ':' + String(x % 60).padStart(2, '0'); } } } catch (e) { ring = at; }
    try { A().setDayAlarm(ring); } catch (e) { }
  };

  // the numbers of every branch: the day running now, or the one that just ended
  App.dayNotifData = function () {
    const days = {}, lines = [];
    this.db.branches.forEach(b => { const d = this.core.notifDay(b.id); days[b.id] = d; lines.push(b.name + ': الدرج ' + (fmtJ(this.core.daySummary(b.id, d).cashNet) || '0 ج')); });
    const ds = Object.values(days);
    return { title: 'تقفيل اليوم — ' + dayLabel(ds[0]), lines, days };
  };

  // ---------- in the background (no screen) ----------
  App.headlessDay = async function () {
    const done = o => A().dayDone(o ? JSON.stringify(o) : '');
    this.syncBlocked = this.syncRemoved = () => { };
    try {
      const test = !!A().dayTest(); let fresh = !linked();
      for (let i = 0; linked() && i < 5; i++) {
        const r = await FB.get('sys/head');
        if (r.ok) {
          const seq = (r.doc && r.doc.seq) || 0;
          if (seq > S.confSeq) await S.pull(seq);
          if (S.confSeq >= seq) { fresh = true; break; }
          if (S.blocked) break; // this phone needs an update first
        } else if (r.status === 403 || r.status === 401) { done(null); return; } // the device was removed
        await wait(4000);
      }
      const at = wantAt(this);
      if (!at && !test) { done({ cancel: true }); return; }
      const o = this.dayNotifData(); if (at) o.at = at;
      if (!fresh) { const t = Number(this.pref('sync_okat')); o.lines.push((S.blocked ? 'البرنامج محتاج تحديث' : 'مفيش نت') + ' — الأرقام دي من ' + (t ? timeStr(t) + ' ' + dayLabel(CC.cymd(t)) : 'آخر مرة فتحت البرنامج')); }
      done(o);
    } catch (e) { done({ title: 'تقفيل اليوم', lines: ['دوس هنا عشان تشوف التقفيل'], days: {} }); }
  };

  // ---------- after tapping the notification ----------
  App.takeDayOpen = function () { try { const s = A() && A().takeDayOpen ? A().takeDayOpen() : ''; if (s) this._dayOpen = JSON.parse(s); } catch (e) { } this.showDayOpen(); };
  G.__dayOpen = () => App.takeDayOpen();
  App.showDayOpen = function () {
    if (!this._dayOpen || !this.user || this._lockEl) return;
    const o = this._dayOpen; this._dayOpen = null;
    if (!this.isBoss()) { toast('التقفيل بيفتح بحساب صاحب المحل'); return; }
    this.dayImagesSheet(o.days || {});
  };
  App.dayImagesSheet = function (days) {
    const app = this; let loading = linked(), closed = false;
    const imgs = () => app.myBranches(app.realUser).map(b => { const d = days[b.id] || app.core.notifDay(b.id); return { b, d, src: App.dayImage(app, app.core.daySummary(b.id, d), b.id) }; });
    const share = list => { const u = list.map(x => x.src); if (A() && A().shareImages) { if (!A().shareImages(u.join('|'), 'مشاركة التقفيل')) toast('مقدرتش أشارك الصور'); } };
    const s = sheet('تقفيل اليوم', () => {
      if (loading) return [h('div', { class: 'muted center', style: { padding: '40px 10px' } }, 'بيجيب آخر أرقام...')];
      const L = imgs();
      return [L.map(x => h('div', { class: 'dnimg' }, h('div', { class: 'dnh' }, h('b', null, x.b.name), h('button', { class: 'btn soft', onclick: () => { vib(); share([x]); } }, icon('share'), 'مشاركة')),
        h('img', { src: x.src, onclick: () => viewImage(x.src) }))),
        L.length > 1 ? h('button', { class: 'btn block', onclick: () => { vib(); share(L); } }, icon('share'), 'مشاركة الكل') : null];
    }, { onClose: () => { closed = true; } });
    if (loading) (async () => {
      const t0 = Date.now();
      try { S.sync(true); while (S.busy && Date.now() - t0 < 8000) await wait(200); } catch (e) { }
      loading = false; if (!closed) s.refresh();
    })();
  };

  // ---------- settings ----------
  App.dayNotifLine = function (id) {
    if (!this.isOwner()) return null; if (id === 'me') id = 'local';
    const c = conf(this), on = c.on && c.devs.includes(id);
    return h('div', { class: 'perm tap', onclick: () => { vib(); this.dayNotifSheet(id); } }, h('div', { class: 'mid' }, h('b', null, 'إشعار تقفيل اليوم'), h('small', { class: 'muted' }, on ? 'كل يوم ' + at12(c.at) : c.on ? 'شغال على هاتف تاني' : 'درج كل فرع كل يوم في معاد تختاره')), h('b', { class: on ? 't-ok' : 'muted' }, (on ? 'شغال' : 'مقفول') + ' ‹'));
  };
  App.dayNotifSheet = function (forId) {
    const app = this; let devs = null, err = false;
    const save = p => { app.db.settings.dayNotif = Object.assign(conf(app), p); app.save(); app.applyDayNotif(); if (s) s.refresh(); };
    let s = null;
    const sw = G.UI.sw;
    s = sheet('إشعار تقفيل اليوم', () => {
      const c = conf(app); const st = phone() && A().notifState ? A().notifState() : 'ok'; const mine = c.on && c.devs.includes(myId());
      const time = h('input', { type: 'time', class: 'inp', value: c.at }); time.addEventListener('change', () => { if (time.value) save({ at: time.value.slice(0, 5) }); });
      const list = linked() ? (devs || []) : [{ _id: 'local', name: 'الموبايل ده' }];
      return [
        listCard([row({ icon: 'clock', color: c.on ? 'c-green' : 'c-gray', title: 'ابعت الإشعار كل يوم', sub: 'درج كل فرع، ولما تدوس عليه تفتح صورة تقفيل كل فرع', right: sw(c.on, v => save({ on: v, devs: v && !c.devs.length ? [forId || myId()] : c.devs })) })]),
        c.on ? [
          card([field('الساعة (بتوقيت مصر)', time)]),
          h('div', { style: { fontWeight: 700, margin: '10px 6px 6px' } }, 'يجي على أنهي جهاز؟'),
          linked() && !devs ? h('div', { class: 'muted center', style: { padding: '14px' } }, err ? 'مفيش نت، مقدرتش أجيب الأجهزة' : 'بيجيب الأجهزة...') :
            listCard(list.map(d => row({ icon: 'phone', color: c.devs.includes(d._id) ? 'c-green' : 'c-gray', title: d.name || 'موبايل', sub: [d.userName, d._id === myId() && linked() ? 'الموبايل ده' : ''].filter(Boolean).join(' — '),
              right: sw(c.devs.includes(d._id), v => { const n = conf(app).devs.filter(x => x !== d._id); if (v) n.push(d._id); save({ devs: n }); }) }))),
          c.devs.some(x => x !== myId()) ? h('div', { class: 'muted', style: { margin: '6px' } }, 'الموبايل التاني لازم يفتح البرنامج مرة بعد التغيير ده عشان يتظبط.') : null,
          mine && st === 'off' ? h('div', { class: 'note red tap', onclick: () => A().openNotifSettings() }, 'الإشعارات مقفولة للبرنامج على الموبايل ده. دوس هنا وافتحها.') : null,
          mine && st === 'battery' ? h('div', { class: 'note blue tap', onclick: () => A().askBattery() }, 'عشان الإشعار يجي في معاده والبرنامج مقفول، دوس هنا واسمح للبرنامج يشتغل من غير توفير البطارية.') : null,
          phone() && h('button', { class: 'btn soft block', style: { marginTop: '10px' }, onclick: () => { vib(); if ((A().notifState ? A().notifState() : 'ok') === 'off') { A().openNotifSettings(); return; } A().testDayNotif(); toast('الإشعار هيوصلك خلال ثواني'); } }, 'جرّب الإشعار دلوقتي')
        ].filter(Boolean) : null];
    }, { onClose: () => { closed = true; document.removeEventListener('visibilitychange', vis); app.refresh(); } });
    let closed = false; const vis = () => { if (!document.hidden && !closed) s.refresh(); };
    document.addEventListener('visibilitychange', vis);
    if (linked()) S.devices().then(l => { if (l) devs = l.filter(d => d.kind !== 'pc' && d.kind !== 'ios' && d.approved === true && !d.gone); else err = true; if (!closed) s.refresh(); }).catch(() => { err = true; });
  };
})(window);
