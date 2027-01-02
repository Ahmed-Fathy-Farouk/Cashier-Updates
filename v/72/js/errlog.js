/* Faults log: every device writes what went wrong on it (who, which branch, what he was doing), sends it when there is internet, and the owners read it in plain words */
(function (G) {
  'use strict';
  const App = G.App, CC = G.CashierCore, S = G.CashierSync, FB = G.FB, U = G.UI;
  const { h, icon, page, card, empty, toast, vib, dateTime } = U;
  const AND = G.Android || null, KEEP = 30 * 86400000, MAX = 80, FILE = 'err.json';
  if (AND && AND.headless && AND.headless()) { App.logErr = () => { }; return; }
  const now = () => (CC.clock ? CC.clock() : Date.now());
  const read = () => { try { const s = AND && AND.loadFile ? AND.loadFile(FILE) : localStorage.getItem('F' + FILE); return JSON.parse(s || '[]') || []; } catch (e) { return []; } };
  const write = L => { try { const s = JSON.stringify(L); if (AND && AND.saveFile) AND.saveFile(FILE, s); else localStorage.setItem('F' + FILE, s); } catch (e) { } };
  const E = App.Err = { L: null, dirty: false, sent: 0, act: '' };
  const list = () => (E.L || (E.L = read().filter(x => now() - x.t < KEEP)));

  // what he pressed last, and on which screen (never what is typed, and never the PIN buttons)
  const TABS = { sales: 'المبيعات', returns: 'المرتجعات', expenses: 'المصاريف', codes: 'الأكواد', more: 'المزيد', ownSales: 'مبيعات للشركاء' };
  const title = () => { const sh = [...document.querySelectorAll('.sheet:not(.out) h3')].pop(); if (sh) return sh.innerText.trim(); const t = App.stack && App.stack.length && App.stack[App.stack.length - 1].el; const x = t && t.querySelector('.tp span'); if (x) return x.innerText.trim(); return App.user ? TABS[App.stack && App.stack.length && App.stack[App.stack.length - 1].name] || '' : 'شاشة الدخول'; };
  document.addEventListener('click', e => {
    try {
      const b = e.target && e.target.closest && e.target.closest('button,.mtile,.row,.tap,.chip,.sw,.ropt'); if (!b || b.closest('.pad')) return;
      const t = String(b.innerText || b.title || '').replace(/\s+/g, ' ').trim().slice(0, 40); if (/^[\d٠-٩]*$/.test(t)) return; E.act = 'داس على "' + t + '"'; E.actAt = Date.now();
    } catch (x) { }
  }, true);

  // kind: bug, save, print, cloud, quota, clock, update, backup, crash, camera, lost
  let inside = false;
  App.logErr = (kind, msg, o) => {
    if (inside) return; inside = true;
    try {
      o = o || {}; msg = String(msg == null ? '' : msg).slice(0, 220); const L = list(), t = now(), me = App.user, real = App.realUser;
      const same = L.slice(-6).find(x => x.k === kind && x.m === msg && t - x.t < 15 * 60000);
      if (same) { same.n = (same.n || 1) + 1; same.t = t; }
      else L.push({ t, k: kind, m: msg, st: String(o.stack || '').slice(0, 420), u: me ? me.name + (real && real.id !== me.id ? ' (اللي داخل: ' + real.name + ')' : '') : '', b: App.branchId && me ? (App.br() || {}).name || '' : '', s: o.screen || title(), act: o.act || (E.act && Date.now() - E.actAt < 120000 ? E.act : ''), v: AND && AND.version ? AND.version() : '', n: 1 });
      if (L.length > MAX) L.splice(0, L.length - MAX);
      write(L); E.dirty = true;
    } catch (e) { } finally { inside = false; }
  };
  // sent with the other things that go to the cloud, once a minute at most
  E.push = async () => {
    if (!S || !S.linked || S.blocked || !E.dirty || E.busy || Date.now() - E.sent < (G.CASHIER_SYNC_MS ? 1500 : 60000)) return; E.busy = true; E.sent = Date.now(); E.dirty = false;
    try { const r = await FB.commit([{ set: 'stat/err_' + FB.Auth.uid, data: { L: JSON.stringify(list()), dev: S.devName(), kind: S.devKind(), ts: now(), er: now() } }, { set: 'sys/head', data: { e: now() }, mask: ['e'] }]); if (!r.ok) E.dirty = true; } catch (e) { E.dirty = true; } E.busy = false;
  };
  if (S) S.listeners.push(s => { if (s === 'ok') E.push(); });

  // ---------- what is watched ----------
  const NOISE = /ResizeObserver|Script error\.?$|AbortError|play\(\) request/;
  G.addEventListener('error', e => { if (!e.message || NOISE.test(e.message)) return; App.logErr('bug', e.message, { stack: e.error && e.error.stack || (e.filename || '').split('/').pop() + ':' + e.lineno }); });
  G.addEventListener('unhandledrejection', e => { const r = e.reason, m = r && r.message ? r.message : String(r); if (NOISE.test(m)) return; App.logErr('bug', m, { stack: r && r.stack }); });
  // an error thrown by the program itself, not a message for the user ("write the price")
  App.isBug = e => !(e && e.name === 'Error' && /[\u0600-\u06FF]/.test(e.message || ''));
  FB.onFail = (st, err, msg) => { if (!S || !S.linked) return; if (st === 429 || err === 'RESOURCE_EXHAUSTED') App.logErr('quota', '', { act: '' }); else App.logErr('cloud', err + (msg ? ' — ' + msg : '')); };
  { const c = App.pref('crash'); if (c) { App.pref('crash', ''); setTimeout(() => App.logErr('crash', '', { screen: '', act: '' }), 1500); } }

  // ---------- in plain words ----------
  const has = (m, re) => re.test(m);
  const WORDS = {
    bug: () => ['خطأ برمجي', 'حاجة في البرنامج نفسه محتاجة تصليح، مش غلطة من اللي شغال.', 'دوس "ابعت التفاصيل" وابعتها للي بيصلّح البرنامج.'],
    print: m => ['الطباعة ما نفعتش', m, has(m, /يتحدّث|آخر نسخة/) ? 'حدّث البرنامج على كمبيوتر الطابعة.' : has(m, /نت/) ? 'اتأكد من النت على الجهاز ده.' : has(m, /ما ردش|مش متوصل دلوقتي/) ? 'اتأكد إن كمبيوتر الطابعة شغال والبرنامج مفتوح عليه.' : 'اتأكد إن الطابعة شغالة، وسلكها متوصل، وفيها ورق.'],
    save: () => ['الحفظ ما نفعش', 'الجهاز ما رضيش يحفظ البيانات عليه. اللي اتعمل لسه بيتبعت للسحابة طول ما البرنامج مفتوح وفيه نت.', 'فضّي مساحة على الجهاز، وما تقفلش البرنامج لحد ما علامة السحابة تبقى "متصل".'],
    quota: () => ['حد السحابة المجاني خلص', 'الأجهزة سألت السحابة أكتر من المسموح في اليوم، فالمزامنة والطباعة من الموبايل واقفين.', 'البيع شغال عادي، والمزامنة هترجع لوحدها الصبح. لو اتكررت، لازم تتراجع.'],
    cloud: m => ['السحابة رفضت طلب', 'البرنامج طلب حاجة من السحابة وما اتنفذتش' + (/PERMISSION/.test(m) ? ' (مفيش صلاحية).' : '.'), 'لو حصلت مرة واحدة سيبها. لو بتتكرر، ابعت التفاصيل.'],
    clock: m => ['ساعة الجهاز', m || 'ساعة الجهاز كانت مختلفة عن الساعة الصح.', /راجع تاريخها/.test(m) ? 'افتح سجل المبيعات والمصاريف وراجع اللي اتعمل في الوقت ده.' : 'مفيش حاجة مطلوبة، والبيع ما وقفش.'],
    update: m => ['التحديث ما كملش', m, 'اتأكد من النت والمساحة، وجرّب التحديث تاني.'],
    backup: () => ['النسخة الاحتياطية ما اتحفظتش', 'الجهاز ما رضيش يكتب ملف النسخة. بياناتك على السحابة سليمة.', 'افتح النسخ الاحتياطي من المزيد وشوف "مكان النسخ" شغال ولا لأ.'],
    crash: () => ['البرنامج قفل فجأة', 'البرنامج وقف وفتح نفسه تاني لوحده.', 'لو حصلت مرة سيبها. لو بتتكرر على نفس الجهاز، اعمله إعادة تشغيل وابعت التفاصيل.'],
    camera: () => ['الكاميرا ما فتحتش', 'الموبايل ما رضيش يفتح الكاميرا لمسح الباركود.', 'اقفل أي برنامج تاني فاتح الكاميرا وجرّب تاني.'],
    lost: () => ['بيانات الجهاز رجعت من السحابة', 'ملفات البرنامج على الجهاز كانت ضايعة، ونزلت تاني من السحابة.', 'مفيش حاجة مطلوبة. لو اتكررت، الجهاز نفسه فيه مشكلة في التخزين.']
  };
  const SEND = new Set(['bug', 'cloud', 'crash', 'update']);
  E.words = x => (WORDS[x.k] || WORDS.bug)(x.m || '');
  E.text = (x, dev) => ['Cashier v' + (x.v || '?') + ' — ' + dev, dateTime(x.t) + (x.n > 1 ? ' (×' + x.n + ')' : ''), [x.u, x.b, x.s].filter(Boolean).join(' — '), x.act, x.k + ': ' + x.m, x.st].filter(Boolean).join('\n');
  const seenK = id => 'err_seen_' + id, fresh = (id, L) => { const s = Number(App.pref(seenK(id))) || 0; return L.filter(x => x.t > s).length; };
  E.hasNew = () => { const e = S && S.head && Number(S.head.e); return !!e && e > (Number(App.pref('err_seen')) || 0); };
  // how many new ones there are on all the devices (the card in the general notices)
  let ER = null;
  E.pull = async () => { const q = await FB.query('stat', [['er', '>', now() - KEEP]], 'er', 60); if (!q.ok) return false; ER = {}; q.docs.forEach(x => { if (/^err_/.test(x._id)) { try { ER[x._id.slice(4)] = JSON.parse(x.L || '[]'); } catch (e) { } } }); if (App.ntDraw) App.ntDraw(); return true; };
  E.count = () => { const me = S && S.linked ? FB.Auth.uid : 'me', D = Object.assign({}, ER || {}, { [me]: list() }); return Object.keys(D).reduce((a, id) => a + fresh(id, D[id].filter(y => y.k !== 'refused' && now() - y.t < KEEP)), 0); };

  const load = async () => {
    const mine = { _id: S && S.linked ? FB.Auth.uid : 'me', name: S && S.linked ? S.devName() : App.device().name, kind: S ? S.devKind() : '', L: list().slice() };
    if (!S || !S.linked) return { net: true, devs: [mine] };
    const [a, d] = await Promise.all([FB.list('stat', 300), S.devices()]); if (!a.ok || !d) return { net: false, devs: [Object.assign(mine, { me: 1 })] };
    const by = {}; a.docs.forEach(x => { if (/^err_/.test(x._id)) { try { by[x._id.slice(4)] = JSON.parse(x.L || '[]'); } catch (e) { } } });
    const devs = d.filter(x => x.approved === true && !x.gone).map(x => ({ _id: x._id, name: x.name || 'جهاز', user: x.userName, kind: x.kind, me: x._id === FB.Auth.uid, L: (x._id === FB.Auth.uid ? list() : by[x._id] || []).filter(y => y.k !== 'refused' && now() - y.t < KEEP) }));
    App.pref('err_seen', String(Number(S.head && S.head.e) || now())); return { net: true, devs };
  };
  const closed = () => page({ title: 'سجل الأعطال', back: true, body: [empty('لأصحاب المحل بس', 'lock')] });
  App.screens.errLog = function () {
    const app = this; if (!this.isOwner()) return closed();
    const st = App._errS || (App._errS = {}); const body = [];
    if (!st.d) { body.push(h('div', { class: 'muted center', style: { margin: '20px' } }, 'بيحمّل...')); if (!st.on) { st.on = true; load().catch(() => ({ net: false, devs: [] })).then(d => { st.d = d; st.on = false; if (App._errS === st) app.refresh(); }); } }
    else {
      if (!st.d.net) body.push(h('div', { class: 'note orange' }, 'مفيش نت، فظاهر أعطال الجهاز ده بس.'));
      st.d.devs.map(d => Object.assign(d, { last: d.L.length ? Math.max(...d.L.map(x => x.t)) : 0 })).sort((a, b) => b.last - a.last).forEach(d => {
        const n = fresh(d._id, d.L);
        body.push(h('div', { class: 'card tap errd', onclick: () => { vib(); st.id = d._id; app.go('errDev'); } }, h('div', { class: 'ic ' + (d.kind === 'pc' ? 'c-purple' : 'c-blue') }, icon('store')),
          h('div', { class: 'm' }, h('b', null, d.name + (d.me ? ' (الجهاز ده)' : '')), h('small', null, d.last ? 'آخر عطل: ' + E.words(d.L.find(x => x.t === d.last))[0] + ' — ' + dateTime(d.last) : 'مفيش أعطال')),
          n ? h('span', { class: 'errn' }, n + ' جديد') : d.L.length ? h('b', { class: 'muted' }, d.L.length) : h('b', { class: 't-ok' }, '✓')));
      });
      body.push(h('div', { class: 'muted center', style: { margin: '14px 10px', fontSize: '12.5px', lineHeight: 1.7 } }, 'الأعطال بتوصل من كل جهاز لوحدها، وبتتمسح بعد 30 يوم.'));
    }
    return page({ title: 'سجل الأعطال', back: true, actions: [U.circle('swap', () => { App._errS = null; app.refresh(); })], body });
  };
  App.screens.errDev = function () {
    if (!this.isOwner()) return closed();
    const st = App._errS || {}, d = st.d && st.d.devs.find(x => x._id === st.id); if (!d) return page({ title: 'سجل الأعطال', back: true, body: [empty('ارجع وافتح السجل تاني', 'alert')] });
    const seen = st['s' + d._id] === undefined ? (st['s' + d._id] = Number(App.pref(seenK(d._id))) || 0) : st['s' + d._id]; if (d.last) App.pref(seenK(d._id), String(d.last));
    const L = d.L.slice().sort((a, b) => b.t - a.t);
    return page({ title: d.name, sub: 'سجل الأعطال', back: true, body: L.length ? L.map(x => { const w = E.words(x);
      return card([h('div', { class: 'errh' }, h('b', null, w[0]), x.t > seen ? h('span', { class: 'errn' }, 'جديد') : null, x.n > 1 ? h('span', { class: 'muted' }, 'اتكرر ' + x.n + ' مرات') : null),
        h('div', { class: 'muted errl' }, dateTime(x.t) + (x.v ? ' — نسخة ' + x.v : '')),
        h('div', { class: 'errl' }, h('b', null, x.u || 'محدش كان داخل'), (x.b ? ' في ' + x.b : '') + (x.s ? '، شاشة ' + x.s : '') + (x.act ? '، ' + x.act : '')),
        h('div', { class: 'errl' }, w[1]), h('div', { class: 'errl errf' }, h('b', null, 'الحل: '), w[2]),
        SEND.has(x.k) ? h('button', { class: 'btn gray sm', style: { marginTop: '10px' }, onclick: () => { vib(); App.shareText(E.text(x, d.name)); if (G.CashierPrint.isPC()) toast('التفاصيل اتنسخت'); } }, icon('share'), 'ابعت التفاصيل') : null]); }) : [empty('مفيش أعطال على الجهاز ده', 'check')] });
  };
})(window);
