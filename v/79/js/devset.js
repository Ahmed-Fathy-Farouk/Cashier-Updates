/* What belongs to one device only (a phone or a PC): two boxes at the top of the settings screens, seen and changed from any device,
   and the window of the devices connected right now.
   settings['dvs_' + id] : what the device itself says it is set to, written by it only   { k, n, v: { key: value }, a: { key: ts it did }, pa }
   settings['dvc_' + id] : what an owner asked it for from another device                { key: { v, ts } }
   Each device writes in its own place, so two devices never erase each other's. */
(function (G) {
  'use strict';
  const App = G.App, CC = G.CashierCore, S = G.CashierSync, FB = G.FB, P = G.CashierPrint, U = G.UI;
  const { h, icon, card, field, sheet, toast, vib, sw, seg } = U;
  const A = () => G.Android || null, pref = (k, v) => App.pref(k, v), on = (k, d) => { const x = pref(k); return x === '' ? d : x === '1'; };
  const isPC = () => P.isPC(), kindOf = k => (k === 'pc' ? 'pc' : 'phone');
  const sget = (f, d) => { try { const r = f(); return r == null ? d : r; } catch (e) { return d; } };
  // the settings of each kind: how the device reads it, and how it does it
  const flag = (k, d) => ({ get: () => on(k, d), set: v => pref(k, v ? '1' : '0') });
  const KEYS = {
    pc: { auto: { get: () => !!sget(() => A().getAutoStart(), false), set: v => { A().setAutoStart(!!v); } }, zoom: { get: () => Number(sget(() => A().getZoomStep(), 0)) || 0, set: v => { A().setZoomStep(Number(v) || 0); } }, gun_snd: flag('gun_snd', true) },
    phone: { swipe: flag('swipe_tabs', true), cam_keep: flag('cam_keep', true), cam_torch: flag('cam_torch', false), cam_snd: flag('cam_snd', true), cam_vib: flag('cam_vib', true) }
  };
  const mine = () => KEYS[isPC() ? 'pc' : 'phone'], myId = () => (S.linked && FB.Auth.uid) || 'me';
  const done = () => { try { return JSON.parse(pref('dv_done') || '{}') || {}; } catch (e) { return {}; } };
  const info = () => { const a = A(), o = {}; if (!G.CashierWeb && a && a.backupFolder) { o.bk = String(sget(() => a.backupFolder(), '')); o.bks = String(sget(() => a.backupPlace(), '')); } if (isPC()) o.gun = pref('gun_ok') === '1' ? 1 : 0; else o.cam = String(sget(() => a.cameraState && a.cameraState(), '') || ''); return o; };

  // ---------- on each device: do what was asked, and say how it is set ----------
  App.devApply = function () {
    if (!S.linked || !this.db || !this.db.settings) return false; const c = this.db.settings['dvc_' + myId()]; if (!c) return false;
    const K = mine(), d = done(); let ch = false;
    Object.keys(c).forEach(k => { const x = c[k]; if (!K[k] || !x || !(x.ts > (d[k] || 0))) return; try { K[k].set(x.v); } catch (e) { } d[k] = x.ts; ch = true; });
    if (ch) pref('dv_done', JSON.stringify(d)); return ch;
  };
  App.devReport = function (force) {
    if (!S.linked || S.blocked || S.gone || !S.dev || !FB.Auth.uid || !this.db.users.length) return; const t = Date.now(); if (!force && t - (this._dvAt || 0) < 30000) return; this._dvAt = t;
    const K = mine(), v = info(), st = this.db.settings; Object.keys(K).forEach(k => { v[k] = K[k].get(); });
    const pa = {}; if (isPC()) Object.keys(st).forEach(k => { if (/^pts_/.test(k)) pa[k.slice(4)] = st[k]; });
    const r = { k: isPC() ? 'pc' : G.CashierWeb ? 'ios' : 'phone', n: S.dev.name || S.devName(), did: this.device().id, v, a: done(), pa, ver: S.ver() }, key = 'dvs_' + FB.Auth.uid;
    const js = o => JSON.stringify([o.k, o.n, o.did, Object.keys(o.v || {}).sort().map(k => [k, o.v[k]]), Object.keys(o.a || {}).sort().map(k => [k, o.a[k]]), Object.keys(o.pa || {}).sort().map(k => [k, o.pa[k]]), o.ver]);
    if (st[key] && js(st[key]) === js(r)) return; st[key] = r; this.save();
  };
  // each time this device talked to the cloud
  App.devSync = async function (h) {
    const ch = this.devApply(); this.devReport(ch);
    const p = Number(h.p) || 0; if (p && p !== this._pinged && Math.abs(CC.clock() - p) < 150000) { const me = this.realUser, u = this.user; const r = await FB.commit([{ set: 'stat/on_' + FB.Auth.uid, data: { on: p, u: me ? me.name + (u && u.id !== me.id ? ' (داخل باسم ' + u.name + ')' : '') : '', b: me && this.branchId ? this.br().name : '', k: isPC() ? 'pc' : 'phone', gl: isPC() ? String(pref('gun_last') || '').slice(0, 40) : '', gok: isPC() && pref('gun_ok') === '1' ? 1 : 0 } }]); if (r.ok) this._pinged = p; }
  };

  // ---------- reading and changing one, from anywhere ----------
  const V = (app, id, k) => {
    const st = app.db.settings; if (id === myId()) return { v: mine()[k] ? mine()[k].get() : undefined, ok: true };
    const r = st['dvs_' + id], c = (st['dvc_' + id] || {})[k]; if (!r) return { ok: false }; const wait = !!c && !(((r.a || {})[k] || 0) >= c.ts);
    return { ok: true, v: wait ? c.v : (r.v || {})[k], wait };
  };
  const setV = (app, id, k, v, label) => {
    const st = app.db.settings;
    if (id === myId()) { try { mine()[k].set(v); } catch (e) { } const d = done(), c = (st['dvc_' + id] || {})[k]; d[k] = Math.max(CC.clock(), (c && c.ts || 0) + 1); pref('dv_done', JSON.stringify(d)); app.devReport(true); }
    else { const o = Object.assign({}, st['dvc_' + id]), was = o[k]; o[k] = { v, ts: Math.max(CC.clock(), (was && was.ts || 0) + 1, (((st['dvs_' + id] || {}).a || {})[k] || 0) + 1) }; st['dvc_' + id] = o; app.save(); if (label) app.core.log(app.branchId, app.user.id, 'settings', 'edit', label + ' — ' + nameOf(app, id)); toast('أول ما الجهاز يتصل هيتنفذ عليه'); }
  };
  // the list of the devices, with the names the owner gave them (kept for when there's no internet)
  let L = null; const cached = () => { if (!L) { try { const x = JSON.parse(S.file.load('devs.json') || '[]'); L = Array.isArray(x) ? x : []; } catch (e) { L = []; } } return L; };
  App.devLoad = async function () {
    if (!S.linked || !this.isOwner()) return false; const d = await S.devices(); if (!d || !S.linked) return false;
    L = d.filter(x => x.approved === true && !x.gone).map(x => ({ _id: x._id, name: x.name || '', kind: x.kind || '', userName: x.userName || '' })); S.file.save('devs.json', JSON.stringify(L));
    // what is left of the devices that aren't in the shop any more
    const st = this.db.settings, ids = new Set(L.map(x => x._id)); let ch = false; if (ids.has(FB.Auth.uid)) Object.keys(st).forEach(k => { if (/^dv[sc]_/.test(k) && !ids.has(k.slice(4))) { delete st[k]; ch = true; } }); if (ch) this.save(); return true;
  };
  App.devForget = function () { L = null; this._dvL = 0; this._dvSel = null; this._pinged = 0; this._dvAt = 0; };
  const nameOf = (app, id) => { const x = cached().find(d => d._id === id); return (x && x.name) || ((app.db.settings['dvs_' + id] || {}).n) || (id === myId() ? (S.dev && S.dev.name) || S.devName() : 'جهاز'); };
  const devsOf = (app, kind) => {
    const me = myId(), out = []; if (kindOf(S.devKind()) === kind) out.push(me);
    if (S.linked && app.isOwner()) { const c = cached(); (c.length ? c.filter(d => kindOf(d.kind) === kind).map(d => d._id) : Object.keys(app.db.settings).filter(k => /^dvs_/.test(k) && kindOf(app.db.settings[k].k) === kind).map(k => k.slice(4))).forEach(id => { if (!out.includes(id)) out.push(id); }); }
    return out;
  };
  App.devName = function (id) { return nameOf(this, id); };
  // the PC a printer is on, by the printer's setting: its name as the owner calls it, and whether what was chosen reached it
  App.devOfPrinter = function (t) { const st = this.db.settings, k = Object.keys(st).find(k => /^dvs_/.test(k) && st[k].did === t.dev && k.slice(4) !== 'me'); return { me: t.dev === P.myDev().id, name: k ? nameOf(this, k.slice(4)) : t.devName || 'الكمبيوتر', rep: k ? st[k] : null }; };
  App.devPrState = function (t, what) { const d = this.devOfPrinter(t); if (d.me || !d.rep) return null; const ts = this.db.settings['pts_' + what] || 0; return state(ts > (((d.rep.pa || {})[what]) || 0), d.name); };
  const PIC = { pc: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="12" rx="2"/><path d="M9 20h6M12 16v4"/></svg>', phone: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="7" y="2.5" width="10" height="19" rx="2.5"/><path d="M11 18.5h2"/></svg>' };
  const frame = (kind, sub, kids) => { const i = h('span', { class: 'dvi' }); i.innerHTML = PIC[kind]; return h('div', { class: 'dvb ' + kind }, h('div', { class: 'dvh' }, i, h('div', null, h('b', null, kind === 'pc' ? 'إعدادات خاصة بالكمبيوتر فقط' : 'إعدادات خاصة بالهاتف فقط'), h('small', null, sub))), kids); };
  const state = (wait, name) => (wait ? h('div', { class: 'dvs wait' }, '⏳ مستني (' + name + ') يتصل، وأول ما يتصل هيتنفذ عليه') : h('div', { class: 'dvs t-ok' }, '✓ الضبط ده شغال على (' + name + ')'));
  App.devFrame = frame; App.devState = state;

  // a box: choose the device, then its settings. build({ id, me, kind, val(k), set(k, v, label), rep }) -> nodes
  App.devBox = function (kind, sub, build) {
    const app = this, ids = devsOf(this, kind); if (!ids.length) { if (!S.linked || !this.isOwner()) return null; }
    if (!this._dvL && S.linked && this.isOwner()) { this._dvL = Date.now(); const was = JSON.stringify(cached()); this.devLoad().then(ok => { if (!ok) this._dvL = 0; else if (JSON.stringify(cached()) !== was) S.remoteChanged(); }).catch(() => { this._dvL = 0; }); }
    if (!ids.length) return frame(kind, sub, h('div', { class: 'note blue', style: { margin: 0 } }, kind === 'pc' ? 'لسه مفيش كمبيوتر متوصل بالمحل.' : 'لسه مفيش هاتف متوصل بالمحل.'));
    const sel = this._dvSel || (this._dvSel = {}); if (!ids.includes(sel[kind])) sel[kind] = ids[0]; const id = sel[kind], me = id === myId(), rep = this.db.settings['dvs_' + id], name = nameOf(this, id);
    const kids = []; if (ids.length > 1) kids.push(field(kind === 'pc' ? 'الكمبيوتر' : 'الهاتف', ids.length <= 3 ? seg(ids.map(x => ({ v: x, t: nameOf(this, x) + (x === myId() ? ' (ده)' : '') })), id, v => { sel[kind] = v; app.refresh(); }) : h('div', { class: 'chips bcw' }, ids.map(x => h('button', { class: 'chip' + (x === id ? ' on' : ''), onclick: () => { vib(6); sel[kind] = x; app.refresh(); } }, nameOf(this, x) + (x === myId() ? ' (ده)' : ''))))));
    if (!me && !rep) kids.push(h('div', { class: 'note blue', style: { margin: 0 } }, 'مستني (' + name + ') يتحدّث ويفتح وعليه نت، عشان ضبطه يظهر هنا زي ما هو.'));
    else { let wait = false, asked = false; const c = { id, me, kind, name, rep, live: me ? info() : rep.v || {}, val: k => { asked = true; const x = V(app, id, k); if (x.wait) wait = true; return x.v; }, set: (k, v, label) => { setV(app, id, k, v, label); app.refresh(); } }; kids.push(build(c)); if (!me && asked) kids.push(state(wait, name)); }
    return frame(kind, sub, kids);
  };
  const line = App.devLine = (t, sub, r) => h('div', { class: 'perm' }, h('div', { class: 'mid' }, h('b', null, t), sub ? h('small', { class: 'muted' }, sub) : null), r);
  const tg = App.devTg = (c, k, t, sub) => line(t, sub, sw(!!c.val(k), v => c.set(k, v, t + (v ? ' شغال' : ' مقفول'))));

  // the two boxes of the settings screen
  App.devSettings = function () {
    const app = this, own = this.isOwner();
    const ph = this.devBox('phone', 'كل هاتف ليه ضبطه لوحده', c => { const ios = c.me ? !!G.CashierWeb : c.rep.k === 'ios', dn = own && app.dayNotifLine && !ios ? app.dayNotifLine(c.id) : null; return card([tg(c, 'swipe', 'التنقل بالسحب', 'تتنقل بين الصفحات بصباعك'), dn]); });
    const pc = this.devBox('pc', 'كل كمبيوتر ليه ضبطه لوحده', c => {
      const n = Number(c.val('zoom')) || 0, b = (t, f) => h('button', { class: 'btn soft rapid', onclick: () => { vib(6); c.set('zoom', Math.max(-5, Math.min(6, f(n))), 'حجم البرنامج'); } }, t);
      return [own ? card([tg(c, 'auto', 'افتح البرنامج مع تشغيل الكمبيوتر', 'أول ما الويندوز يفتح، البرنامج يفتح لوحده. وزرار X يخفيه بس ويفضل شغال جنب الساعة')]) : null,
        card([h('b', { class: 'dvt' }, 'حجم البرنامج على الكمبيوتر'), h('div', { class: 'muted', style: { margin: '0 4px 10px', fontSize: '12.5px' } }, 'بيتظبط لوحده على مقاس الشاشة، وتقدر تكبّره أو تصغّره.' + (c.me ? ' وكمان Ctrl و+ أو Ctrl و-.' : '')), h('div', { class: 'dvz' }, b('أصغر', x => x - 1), h('b', null, n ? (n > 0 ? 'أكبر +' + n : 'أصغر ' + n) : 'تلقائي'), b('أكبر', x => x + 1), b('تلقائي', () => 0))])];
    });
    return [ph, pc];
  };

  // ---------- who is connected right now ----------
  App.askOn = async function () { const t = CC.clock(); const r = await FB.commit([{ set: 'sys/head', data: { p: t }, mask: ['p'] }]); if (r.ok) this._pinged = t; return r.ok ? t : 0; };
  App.whoOn = async function (from) { const r = await FB.query('stat', [['on', '>=', from]], 'on', 60); return r.ok ? r.docs.filter(d => /^on_/.test(d._id)).map(d => Object.assign(d, { id: d._id.slice(3) })) : null; };
  App.onlineSheet = function () {
    const app = this; let live = true, t0 = 0, ping = 0, docs = [], net = true, s = null, title = null; const at0 = Date.now(), hr = CC.cairoParts(CC.clock()).h, look = hr >= 5 && hr < 11 ? 75000 : 22000;
    const rows = () => {
      const c = cached(), me = myId(), out = [{ id: me, me: 1, kind: S.devKind() }];
      docs.forEach(d => { if (d.id === me || (c.length && !c.some(x => x._id === d.id)) || d.on < ping - look - 25000) return; out.push({ id: d.id, u: d.u, b: d.b, kind: d.k }); });
      return out.sort((a, b) => (a.me ? 1 : 0) - (b.me ? 1 : 0) || nameOf(app, a.id).localeCompare(nameOf(app, b.id), 'ar'));
    };
    const draw = () => { if (!live) return; if (s) s.refresh(); };
    s = sheet('الأجهزة المتصلة دلوقتي', () => {
      const R = rows(); if (title) title.textContent = 'الأجهزة المتصلة دلوقتي (' + R.length + ')'; const busy = Date.now() - at0 < look;
      return [h('div', { class: 'lvd' }, R.map(d => { const who = d.me ? app.realUser && app.realUser.name : d.u; return h('div', null, h('i'), h('span', null, h('b', null, nameOf(app, d.id) + (d.me ? ' (الجهاز ده)' : '')), h('small', null, who ? 'مفتوح عليه ' + who + ((d.me ? app.br().name : d.b) ? ' — ' + (d.me ? app.br().name : d.b) : '') : 'على شاشة الدخول'))); })),
        !net ? h('div', { class: 'note orange', style: { margin: '10px 0 0' } }, 'مفيش نت دلوقتي') : busy ? h('div', { class: 'lvw' }, h('span', { class: 'spin sm' }), 'بينادي على باقي الأجهزة...') : R.length === 1 ? h('div', { class: 'muted center', style: { marginTop: '12px' } }, 'مفيش جهاز تاني متصل') : null];
    }, { onClose: () => { live = false; clearTimeout(tm); } });
    s.el.classList.add('float'); title = s.el.querySelector('.sh'); let tm = 0;
    const loop = async () => {
      if (!live) return; const now = Date.now();
      if (!ping || now - (loop.p || 0) > 25000) { const p = await app.askOn(); if (p) { ping = p; loop.p = Date.now(); if (!t0) t0 = p; net = true; S.sync(true); } else net = false; }
      if (t0) { const d = await app.whoOn(t0); net = !!d; if (d) docs = d; }
      draw(); if (live) tm = setTimeout(loop, G.CASHIER_SYNC_MS ? 700 : now - at0 < look ? 2000 : 5000);
    };
    draw(); this.devLoad().then(draw).catch(() => { }); loop().catch(() => { net = false; draw(); }); return s;
  };
})(window);
