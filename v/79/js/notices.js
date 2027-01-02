/* General notices: one floating window with a card for each kind. Nothing here is shown anywhere else.
   Sales under the final price and the months come from the data itself; the join requests, the devices taken off and the refused
   operations are kept in the cloud (stat/nt_...), so every owner sees them on any device. */
(function (G) {
  'use strict';
  const App = G.App, CC = G.CashierCore, S = G.CashierSync, FB = G.FB, U = G.UI;
  const { h, icon, page, card, empty, toast, vib, dateTime, fmtJ, sheet, timeStr, dayLabel } = U;
  const FILE = 'nt.json', KEEP = 90 * 86400000, now = () => CC.clock();
  const read = () => { try { const x = JSON.parse(S.file.load(FILE) || '{}'); return Array.isArray(x.L) ? x : { L: [], R: [] }; } catch (e) { return { L: [], R: [] }; } };
  let D = null; const data = () => D || (D = read());
  const kind = k => (k === 'pc' ? 'كمبيوتر' : k === 'ios' ? 'آيفون' : 'موبايل');
  // what was seen: for each user on this device
  const key = (app, k) => 'nt_seen_' + (app.realUser || app.user).id + '_' + k, seen = (app, k) => Number(app.pref(key(app, k))) || 0, see = (app, k) => app.pref(key(app, k), String(now()));

  // from the cloud: when something new came (sys/head n), or the window is opened
  App.ntLoad = async function () {
    if (!S.linked || S.blocked || S.gone || !this.realUser || this.realUser.role !== 'owner') return false;
    const [a, b] = await Promise.all([FB.query('stat', [['nt', '>', now() - KEEP]], 'nt', 500), FB.query('devices', [['approved', '==', false]])]);
    if (!a.ok || !b.ok || !S.linked) return false;
    let L = a.docs.filter(x => /^nt_/.test(x._id)).reverse(); const old = L.slice(100); L = L.slice(0, 100);
    D = { L, R: b.docs.filter(x => !x.gone) }; S.file.save(FILE, JSON.stringify(D)); this.ntDraw();
    // a device that sent what it had and erased itself: its place in the shop is closed too
    if (S.dev && S.dev.owner) { const w = []; L.filter(x => x.k === 'gone' && x.st === 'done' && !x.clr).forEach(x => w.push({ del: 'devices/' + x.id }, { set: 'stat/' + x._id, data: { clr: 1 }, mask: ['clr'] })); old.slice(0, 100).forEach(x => w.push({ del: 'stat/' + x._id })); if (w.length) await FB.commit(w); }
    return true;
  };
  App.ntAgain = function () { this.ntLoad().catch(() => { }); };
  // the number on the tile changes by itself, when nothing is open over it
  App.ntDraw = function () { try { const t = this.stack[this.stack.length - 1]; if (this.user && !this.permEdit && !U.overlays.length && t && (/^nt(Req|Gone|Ref)$/.test(t.name) || (this.stack.length === 1 && this.tabName === 'more'))) this.refresh(); } catch (e) { } };

  const under = (app, from) => {
    const L = app.db.invoices, bid = app.branchId; let n = 0, last = 0;
    for (let i = L.length - 1, far = 0; i >= 0 && far < 200; i--) { const v = L[i]; if (v.ts < from - 86400000) far++; if (v.branchId !== bid || v.own || v.status !== 'ok' || !v.lines.some(l => l.price < l.final)) continue; if (!last || v.ts > last) last = v.ts; if (v.ts > from) n++; }
    return { n, last };
  };
  const months = app => { const out = []; app.myBranches(app.realUser).forEach(b => app.core.monthWarns(b.id).forEach(C => out.push({ b, C }))); return out; };
  const at = t => { const d = CC.cymd(t); return (d === CC.cymd(now()) ? '' : dayLabel(d) + ' ') + timeStr(t); };

  // the cards of this user: [{ k, t, ic, c, sub, n, go }]
  App.ntCards = function () {
    const app = this, out = [], own = this.isOwner(), d = data();
    if (this.see('belowFinal')) {
      if (!seen(this, 'below')) see(this, 'below'); const x = under(this, seen(this, 'below'));
      out.push({ t: 'البيع بسعر أقل من النهائي', ic: 'alert', c: 'c-red', n: x.n, sub: x.last ? 'آخر واحد ' + at(x.last) : 'مفيش قريب', go: () => { see(app, 'below'); app.go('belowFinal'); } });
    }
    if (own) {
      const f = k => d.L.filter(x => x.k === k), nw = k => f(k).filter(x => x.nt > seen(app, k)).length, w = d.R.length, wait = f('gone').filter(x => x.st === 'wait').length;
      out.push({ t: 'طلبات الدخول', ic: 'users', c: 'c-blue', n: w, sub: w ? w + ' مستني موافقتك' : 'مفيش حد مستني', go: () => app.go('ntReq') },
        { t: 'أجهزة اتشالت', ic: 'store', c: 'c-green', n: nw('gone'), sub: wait ? wait + ' لسه ما اتصلش بالنت' : 'واللي اترفع منها قبل ما تتمسح', go: () => app.go('ntGone') },
        { t: 'عمليات اترفضت', ic: 'swap', c: 'c-orange', n: nw('ref'), sub: 'اتعملت على جهازين في نفس الوقت', go: () => app.go('ntRef') });
      if (this.see('monthClose')) { const m = months(this).length; out.push({ t: 'تقفيل الشهر', ic: 'lock', c: 'c-purple', n: m, sub: 'شهر اتغيرت عملياته بعد ما عدّلت أرقامه', go: () => app.go('ntMonth') }); }
      if (App.Err) out.push({ t: 'سجل الأعطال', ic: 'alert', c: 'c-red', n: App.Err.count(), sub: 'أعطال كل جهاز وحلّها', go: () => { App._errS = null; app.go('errLog'); } });
    }
    if (this.hrNotices) out.push(...this.hrNotices(k => seen(app, k), k => see(app, k)));
    return out;
  };
  App.ntSheet = function () {
    let s = null; const T = x => h('div', { class: 'mtile', onclick: () => { vib(); s.close(); setTimeout(x.go, 60); } }, x.n ? h('span', { class: 'nb' }, x.n > 99 ? '99+' : x.n) : null, h('div', { class: 'ic ' + x.c }, icon(x.ic)), x.t, h('small', null, x.sub));
    s = sheet('إشعارات عامة', () => h('div', { class: 'nx' }, this.ntCards().map(T))); s.el.classList.add('float');
    this.ntLoad().then(ok => { if (ok && s.el.isConnected && !s.el.classList.contains('out')) s.refresh(); }).catch(() => { });
  };
  App.ntTile = function (tile) {
    const L = this.ntCards(); if (!L.length) return null; const n = L.reduce((a, x) => a + x.n, 0);
    const t = tile('إشعارات عامة', 'alert', 'c-red', () => this.ntSheet()); if (n) t.appendChild(h('span', { class: 'nb' }, n > 99 ? '99+' : n)); return t;
  };

  // ---------- the lists ----------
  // 1 عملية، عمليتين، 3 عمليات، 11 عملية
  App.opsN = n => (n === 1 ? 'عملية واحدة' : n === 2 ? 'عمليتين' : n + (n >= 3 && n <= 10 ? ' عمليات' : ' عملية'));
  const list = (title, k, build) => function (p) {
    const app = this; if (!this.isOwner()) return page({ title, back: true, body: [empty('لأصحاب المحل بس', 'lock')] });
    if (p._from === undefined) { p._from = seen(this, k); if (k !== 'month') this.ntAgain(); }
    see(this, k); const body = build(app, data(), p._from);
    return page({ title, sub: 'إشعارات عامة', back: true, body: body.length ? body : [empty('مفيش إشعارات', 'check')] });
  };
  const head = (ic, c, t, sub, isNew, kids) => card([h('div', { class: 'nh' }, h('div', { class: 'ic ' + c }, icon(ic)), h('div', { class: 'm' }, h('b', null, t), h('small', null, sub)), isNew ? h('span', { class: 'errn' }, 'جديد') : null), kids || null]);

  App.screens.ntReq = list('طلبات الدخول', 'req', (app, d, from) => {
    const may = app.core.can(app.user, 'devices');
    const answer = async (x, ok, e) => { e.currentTarget.disabled = true; const r = ok ? await S.approve(x) : await S.refuse(x); toast(r ? (ok ? 'اتوافق على الجهاز' : 'اترفض') : 'مفيش نت، جرب تاني'); S._req = -1; if (r) { d.R = d.R.filter(y => y !== x); app._reqOpen = null; } app.refresh(); app.ntAgain(); };
    return d.R.map(x => { const u = app.core.user(x.userId), pin = u && u.pin && x.pinHash && u.pin === x.pinHash;
      return head('users', 'c-orange', (x.userName || 'مستخدم') + ' عايز يدخل', kind(x.kind) + ' — ' + (x.name || '') + ' — ' + dateTime(x.ts), true, [h('div', { class: pin ? 'nt t-ok' : 'nt t-bad' }, pin ? 'الرقم السري اللي كتبه صح' : 'الرقم السري اللي كتبه غلط (أو المستخدم ده مالوش رقم سري)'),
        may ? h('div', { class: 'btns' }, h('button', { class: 'btn', onclick: e => { vib(); answer(x, true, e); } }, 'موافقة'), h('button', { class: 'btn redsoft', onclick: e => { vib(); answer(x, false, e); } }, 'رفض')) : null]); })
      .concat(d.L.filter(x => x.k === 'req').map(x => head('users', x.res === 'ok' ? 'c-green' : 'c-red', (x.user || 'مستخدم') + (x.res === 'ok' ? ' — دخل بموافقة ' : ' — رفضه ') + (x.by || 'صاحب المحل'), kind(x.kind) + ' — ' + (x.name || '') + ' — ' + dateTime(x.nt), x.nt > from)));
  });

  const GO = { inv: 'invoice', ret: 'returnView', pur: 'purchaseView' };
  App.screens.ntGone = list('أجهزة اتشالت', 'gone', (app, d, from) => d.L.filter(x => x.k === 'gone').map(x => {
    let L = []; try { L = JSON.parse(x.L || '[]'); } catch (e) { }
    const line = o => { const rec = o.k === 'exp' ? app.db.expenses.find(e => e.id === o.r) : o.k === 'inv' ? app.core.invoice ? app.core.invoice(o.r) : app.db.invoices.find(e => e.id === o.r) : null; const no = rec && o.k === 'inv' && !new RegExp(String(rec.no)).test(o.t) ? ' (رقمها ' + rec.no + ')' : '', open = GO[o.k] && !o.no; const b = o.b && app.core.branch(o.b);
      return h('div', { class: open ? 'tap' : '', onclick: open ? () => { vib(); app.go(GO[o.k], { id: o.r }); } : null }, h('span', null, h('b', null, o.t + no + (o.v !== '' && o.v != null ? ' — ' + fmtJ(o.v) : '')), h('small', null, [o.d, b && app.db.branches.length > 1 ? b.name : '', o.w, at(o.at)].filter(Boolean).join(' — ')), o.l ? h('small', { class: 't-bad' }, 'بعد ما اتشال') : null, o.no ? h('small', { class: 't-bad' }, 'ما اتقبلتش: ' + o.no) : null), open ? h('span', { class: 'muted' }, '‹') : null); };
    const by = 'شاله ' + (x.by || 'صاحب المحل') + ' ' + dateTime(x.ts), boss = app.core.isMain(app.realUser);
    if (x.st === 'wait') return head('store', 'c-orange', (x.name || 'جهاز') + ' — مستني يتصل بالنت', by, x.nt > from, [h('div', { class: 'nt' }, 'أول ما يتصل هيرفع اللي عليه، وبعدها يتمسح ويتقفل.'), boss ? h('button', { class: 'btn redsoft block', onclick: async e => { vib(); const b = e.currentTarget; if (!await U.confirmDlg('اقفله فورًا', 'مش هيرفع أي حاجة من اللي محفوظة عليه، وهيتمسح أول ما يتصل.', 'اقفله', true)) return; b.disabled = true; const ok = await S.dropDevice({ _id: x.id, name: x.name, kind: x.kind, userName: x.user }, 'now'); toast(ok ? 'الجهاز اتقفل' : S.errText()); b.disabled = false; app.ntAgain(); } }, 'اقفله فورًا') : null]);
    if (x.st === 'cut') return head('lock', 'c-red', (x.name || 'جهاز') + ' — اتقفل فورًا', by, x.nt > from, h('div', { class: 'nt' }, 'ما بقاش يوصله أي حاجة من المحل، واللي كان محفوظ عليه ما اترفعش. وبيتمسح أول ما يتصل بالنت.'));
    const back = x.st === 'back';
    return head('store', 'c-green', (x.name || 'جهاز') + (back ? ' — رجع بموافقتك' : ' — اتقفل واتمسح'), back ? dateTime(x.nt) : by + '\nاتصل بالنت ' + dateTime(x.done), x.nt > from,
      [h('div', { class: 'nt' }, L.length ? (back ? 'رفع اللي كان محفوظ عليه: ' : 'قبل ما يتمسح رفع ') + App.opsN(x.n || L.length) + ' كانت محفوظة عليه:' : 'ما كانش عليه أي حاجة محفوظة.'), L.length ? h('div', { class: 'tl' }, L.map(line)) : null]);
  }));

  App.screens.ntRef = list('عمليات اترفضت', 'ref', (app, d, from) => d.L.filter(x => x.k === 'ref').map(x => head('swap', 'c-orange', x.t || 'عملية', [x.name || 'جهاز تاني', x.user, dateTime(x.ts)].filter(Boolean).join(' — '), x.nt > from,
    [h('div', { class: 'nt' }, 'السبب: ' + (x.why || '')), h('div', { class: 'nt' }, 'جهاز تاني كان سجّل حاجة على نفس العملية قبلها، فدي ما اتسجلتش. لو فيه فلوس خرجت أو دخلت بيها، راجعها.')])));

  App.screens.ntMonth = list('تقفيل الشهر', 'month', app => months(app).map(({ b, C }) => [app.db.branches.length > 1 ? U.sec(b.name) : null, App.monthWarnNote(app, b.id, C, () => app.refresh())]));
})(window);
