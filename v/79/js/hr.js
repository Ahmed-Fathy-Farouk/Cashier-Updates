/* HR: who came, when he left, and what his day is worth. A watcher in the owner's place, nothing more: it never touches the money.
   The owners: the log, the employees, signing for somebody. Anybody else, on the shop's PC: four buttons, his name, the camera. */
(function (G) {
  'use strict';
  const App = G.App, CC = G.CashierCore, U = G.UI, F = App.Face;
  const { h, icon, page, card, listCard, row, sec, field, inp, seg, sw, kv, empty, toast, vib, sheet, confirmDlg, alertDlg, dataTable, timeStr, dateTime, dayName, fmt, chips } = U;
  const now = () => CC.clock(), today = () => CC.cymd(now()), isPC = () => { const a = G.Android; return !!(a && a.isDesktop && a.isDesktop()); };
  const NAMES = { i: 'تسجيل حضور', o: 'تسجيل انصراف', l: 'الذهاب للغداء', b: 'العودة من الغداء' }, SAY = { i: 'حضور', o: 'انصراف', l: 'ذهاب للغداء', b: 'عودة من الغداء' };
  const LOOK = { i: ['check', 'c-green'], o: ['logout', 'c-red'], l: ['clock', 'c-orange'], b: ['ret', 'c-blue'] };
  const mins = n => { n = Math.round(n); const H = Math.floor(n / 60), M = n % 60, a = H ? (H === 1 ? 'ساعة' : H === 2 ? 'ساعتين' : H + (H <= 10 ? ' ساعات' : ' ساعة')) : '', b = M ? (M === 1 ? 'دقيقة' : M === 2 ? 'دقيقتين' : M + (M <= 10 ? ' دقايق' : ' دقيقة')) : ''; return a && b ? a + ' و' + b : a || b || '0'; };
  const short = n => n ? (n >= 60 ? Math.floor(n / 60) + ' س' + (n % 60 ? ' و' + n % 60 + ' د' : '') : n + ' د') : '—';
  const t12 = x => { const H = +x.slice(0, 2); return (H % 12 || 12) + x.slice(2) + (H < 12 ? ' ص' : ' م'); };
  const dayOf = d => dayName(d) + ' ' + Number(d.slice(8)) + '/' + Number(d.slice(5, 7)) + (d.slice(0, 4) === today().slice(0, 4) ? '' : '/' + d.slice(0, 4));
  const pic = (s, cls) => h('div', { class: 'hav ' + (cls || '') }, s.ref ? h('img', { src: s.ref, alt: '' }) : h('b', null, String(s.name || '').trim().charAt(0)));
  const nm1 = s => String(s.name).trim().split(/\s+/)[0];

  // ---------- where it shows ----------
  App.hrTab = function () { return !!this.core && !this.permEdit && this.core.hrOn(this.branchId) && (this.isOwnerOrViewer() || isPC()); };
  // the card in the settings: one branch = a switch, more = a window with every branch
  App.hrCard = function () {
    const app = this, core = this.core, B = this.db.branches, me = this.user.id, me2 = this.isOwner(); const done = () => { app.drawNav(); app.refresh(); };
    const set = (ids, on) => { if (app.run(() => core.hrSet(me, ids, on), on ? 'اتفعّل' : 'اتقفل')) done(); };
    const on = B.filter(b => core.hrOn(b.id)), sub = B.length === 1 ? (on.length ? 'ظاهر وشغال بكل وظايفه' : 'مخفي ومقفول بكل وظايفه') : !on.length ? 'مقفول في كل الفروع' : on.length === B.length ? 'شغال في كل الفروع' : 'شغال في: ' + on.map(b => b.name).join('، ');
    const body = [h('div', { class: 'ic c-green' }, icon('users')), h('div', { class: 'm' }, h('b', null, 'قسم الـ HR'), h('small', null, 'حضور وانصراف الموظفين — ' + sub))];
    if (B.length === 1) return h('div', { class: 'card hrc' }, body, sw(!!on.length, v => { if (me2) set([B[0].id], v); }));
    return h('div', { class: 'card tap hrc', onclick: () => {
      vib(); const s = sheet('قسم الـ HR', () => [h('div', { class: 'nx', style: { marginBottom: '12px' } },
        ...[['تفعيل الجميع', 'check', 'c-green', 1], ['إلغاء تفعيل الجميع', 'x', 'c-red', 0]].map(([t, i, c, v]) => h('div', { class: 'mtile', onclick: () => { vib(); if (!me2) return; set(B.map(b => b.id), v); s.refresh(); } }, h('div', { class: 'ic ' + c }, icon(i)), t))),
      B.map(b => { const o = core.hrOn(b.id); return row({ icon: 'store', color: o ? 'c-green' : 'c-gray', title: b.name, sub: o ? 'شغال بكل وظايفه' : 'مقفول بكل وظايفه', right: sw(o, v => { if (me2) set([b.id], v); s.refresh(); }) }); }),
      h('div', { class: 'muted', style: { margin: '10px 6px 2px', fontSize: '12.5px' } }, 'القفل بيخفي القسم بس. الموظفين والسجلات بيفضلوا محفوظين.')]); s.el.classList.add('float');
    } }, body, icon('chev', 'chev'));
  };
  const off = t => page({ title: t || 'HR', nav: true, body: [empty('قسم الـ HR مقفول في الفرع ده', 'lock')] });
  const mine = app => app.isOwner(), look = app => app.isOwnerOrViewer(), lock = t => page({ title: t, back: true, body: [empty('لأصحاب المحل بس', 'lock')] });

  App.screens.hr = function () {
    const app = this, core = this.core; if (!core.hrOn(this.branchId)) return off(); if (!look(this)) return isPC() ? signPage(app) : page({ title: 'HR', nav: true, body: [empty('الإمضاء من كمبيوتر المحل بس', 'lock')] });
    const L = core.hrStaff(), tile = (t, i, c, fn) => h('div', { class: 'mtile', onclick: () => { vib(); fn(); } }, h('div', { class: 'ic ' + c }, icon(i)), t);
    return page({ title: 'HR', nav: true, body: [h('div', { class: 'mbig' }, h('div', { class: 'mgrid' + (mine(app) ? '' : ' one') }, tile('سجل الحضور والانصراف', 'calendar', 'c-blue', () => app.go('hrLog')), mine(app) ? [tile('إضافة موظف', 'plus', 'c-green', () => app.go('hrStaff')), tile('تسجيل لموظف', 'edit', 'c-orange', () => signFor(app))] : null)),
      sec('الموظفين الحاليين'), L.length ? listCard(L.map(s => row({ icon: pic(s), color: 'hi', title: s.name, sub: t12(s.in) + ' لـ ' + t12(s.out) + (s.br ? ' — غداء ' + mins(s.br) : '') + (s.rs === 'wait' ? ' — صورته مستنية موافقتك' : ''), end: fmt(s.wage) + ' ج', endSub: 'اليومية', onclick: () => app.go(mine(app) ? 'hrStaff' : 'hrLog', mine(app) ? { id: s.id } : { sid: s.id }) }))) : empty('لسه مفيش موظفين. ضيف أول موظف من فوق.', 'users')] });
  };

  // ---------- an employee ----------
  App.screens.hrStaff = function (p) {
    const app = this, core = this.core; if (!mine(this)) return lock('الموظف'); const s = p.id ? core.hrPerson(p.id) : null, last = core.hrStaff().slice(-1)[0];
    const st = p._st || (p._st = s ? { name: s.name, in: s.in, out: s.out, br: s.br, wage: s.wage } : { name: '', in: last ? last.in : '14:00', out: last ? last.out : '00:00', br: last ? last.br : 60, wage: '' });
    const T = k => { const e = h('input', { class: 'inp', type: 'time', value: st[k] }); e.addEventListener('change', () => { st[k] = e.value; }); return e; }, N = k => inp({ num: true, value: st[k], oninput: e => { st[k] = e.target.value; } });
    const save = () => { if (!String(st.wage).trim()) { toast('اكتب اليومية'); return; } if (app.run(() => core.hrSaveStaff(app.user.id, Object.assign({ id: s ? s.id : '' }, st, { br: CC.num(st.br), wage: CC.num(st.wage) }), app.branchId), s ? 'اتحفظ' : 'الموظف اتضاف')) app.back(); };
    const body = [card([field('اسم الموظف', inp({ value: st.name, max: 40, oninput: e => { st.name = e.target.value; } })), h('div', { class: 'two' }, field('ميعاد الحضور', T('in')), field('ميعاد الانصراف', T('out'))), h('div', { class: 'two' }, field('مدة الغداء (دقيقة)', N('br')), field('اليومية (جنيه)', N('wage'))),
      s ? h('div', { class: 'muted', style: { margin: '0 6px 4px' } }, 'أي تغيير بيمشي من أول حضور جديد، والأيام اللي فاتت زي ما هي.') : h('div', { class: 'muted', style: { margin: '0 6px 4px' } }, 'هيظهر في كل الفروع اللي الـ HR شغال فيها.')])];
    if (s && s.ref) body.push(card([row({ icon: pic(s, 'big'), color: 'hi', title: 'الصورة المرجعية', sub: s.rs === 'wait' ? 'مستنية موافقتك' : 'اتوافق عليها' }), h('div', { class: 'btns' }, s.rs === 'wait' ? h('button', { class: 'btn', onclick: () => { if (app.run(() => core.hrRef(app.user.id, s.id, true, app.branchId), 'اتوافق عليها')) app.refresh(); } }, 'موافقة') : null, h('button', { class: 'btn redsoft', onclick: async () => { if (!await confirmDlg('صورة جديدة', 'هتتاخد لوحدها في أول إمضاء جاي لـ ' + s.name + '.', 'تمام')) return; if (app.run(() => core.hrRef(app.user.id, s.id, false, app.branchId), 'هتتاخد من جديد')) app.refresh(); } }, 'صوّره تاني'))]));
    else body.push(card([row({ icon: 'user', color: 'c-gray', title: 'الصورة المرجعية', sub: 'بتتاخد لوحدها أول إمضاء قدام الكاميرا، وبتستنى موافقتك' })]));
    body.push(h('button', { class: 'btn block mt', onclick: save }, icon('check'), s ? 'حفظ' : 'إضافة الموظف'));
    if (s) body.push(h('button', { class: 'btn soft block mt', onclick: () => app.go('hrLog', { sid: s.id }) }, icon('calendar'), 'سجل الحضور بتاعه'), h('button', { class: 'btn redsoft block mt', onclick: async () => { if (!await confirmDlg('شيل ' + s.name, 'مش هيظهر في الموظفين ولا يقدر يمضي. سجله بيفضل محفوظ، ولو ضفته تاني بنفس الاسم هيرجع بيه.', 'شيله', true)) return; if (app.run(() => core.hrDropStaff(app.user.id, s.id, app.branchId), 'اتشال')) app.back(); } }, icon('trash'), 'شيل الموظف'));
    return page({ title: s ? s.name : 'إضافة موظف', back: true, body });
  };

  // ---------- the log ----------
  const range = r => { const t = today(), lme = CC.addDays(t.slice(0, 7) + '-01', -1); return ({ today: [t, t], yday: [CC.addDays(t, -1), CC.addDays(t, -1)], week: [CC.addDays(t, -6), t], month: [t.slice(0, 7) + '-01', t], last: [lme.slice(0, 7) + '-01', lme], all: ['0000', '9999'] })[r]; };
  const notes = (app, r) => { const o = [], w = r.w || {}; ['i', 'l', 'b', 'o'].forEach(k => { const x = w[k]; if (!x || !r[k]) return; const t = SAY[k]; if (x[2] === 'own') o.push(t + ': سجّله ' + app.userName(x[1])); else if (x[2] === 'edit') o.push(t + ': عدّله ' + app.userName(x[1])); else if (x[2] === 'no') o.push(t + ': وش مش مطابق'); else if (x[2] === 'none') o.push(t + ': من غير صورة'); }); return o.join(' — '); };
  App.hrLogRows = function (from, to, sid) {
    const app = this; return this.core.hrRows(from, to, sid).map(({ day, s, r, c, wait }) => {
      const x = { _id: s.id + '_' + day, _sid: s.id, _day: day, day: dayOf(day), n: s.name, _cls: '', i: r ? timeStr(r.i) : wait ? 'لسه ما جاش' : 'غايب', l: r && r.l ? timeStr(r.l) : '—', b: r && r.b ? timeStr(r.b) : '—', o: r && r.o ? timeStr(r.o) : '—', late: '—', made: '—', work: '—', pay: '', p: '—', br: '', note: r ? notes(app, r) : '', bad: {} };
      if (!r) { if (!wait) { x.bad.i = 1; x.p = '0 ج'; x.pay = 0; } return x; }
      const L = c.late + c.lunch + c.early; x.late = short(L); if (L) x.bad.late = 1; x.br = [...new Set(['i', 'l', 'b', 'o'].map(k => r.w && r.w[k] && r[k] && r.w[k][0]).filter(Boolean))].map(b => (app.core.branch(b) || {}).name || '').join('، ');
      if (c.st === 'miss') { x.o = 'ما سجّلش'; x.bad.o = 1; } else if (c.st === 'lunch') { x.b = 'ما سجّلش'; x.bad.b = 1; } else if (c.st === 'done') { x.made = short(c.made); x.work = short(c.work) === '—' ? '0' : short(c.work); x.pay = c.pay; x.p = fmt(c.pay) + ' ج'; x.good = 1; }
      return x;
    });
  };
  App.screens.hrLog = function (p) {
    const app = this, core = this.core; if (!look(this)) return lock('سجل الحضور'); const who = p.sid ? core.hrPerson(p.sid) : null; if (p.sid && !who) return page({ title: 'سجل الحضور', back: true, body: [empty('الموظف ده مش موجود', 'users')] });
    const st = this._hrF || (this._hrF = { range: 'week', by: 'd', t: {} }), act = [this.logBtn('hr')]; if (who) p._t = p._t || {};
    const head = who ? [] : [seg([{ v: 'd', t: 'باليوم' }, { v: 'e', t: 'بالموظف' }], st.by, v => { st.by = v; app.refresh(); })];
    if (!who && st.by === 'e') { const L = core.hrStaff(true).slice().sort((a, b) => (a.gone ? 1 : 0) - (b.gone ? 1 : 0)); return page({ title: 'سجل الحضور والانصراف', back: true, actions: act, body: head.concat(L.length ? listCard(L.map(s => row({ icon: pic(s), color: 'hi', title: s.name, sub: s.gone ? 'اتشال من الموظفين' : t12(s.in) + ' لـ ' + t12(s.out), chev: true, onclick: () => app.go('hrLog', { sid: s.id }) }))) : empty('لسه مفيش موظفين', 'users')) }); }
    const [from, to] = range(st.range), rows = this.hrLogRows(from, to, who && who.id), N = k => (v, r) => r.bad[k] ? h('b', { class: 't-bad' }, v) : v;
    let cols = [{ k: 'day', t: 'اليوم' }, { k: 'n', t: 'الموظف' }, { k: 'i', t: 'حضور', node: N('i') }, { k: 'l', t: 'ذهاب للغداء' }, { k: 'b', t: 'عودة من الغداء', node: N('b') }, { k: 'o', t: 'انصراف', node: N('o') }, { k: 'late', t: 'تأخير', node: N('late') }, { k: 'made', t: 'اتعوّض' }, { k: 'work', t: 'ساعات الشغل' }, { k: 'pay', t: 'يستحق', num: true, sum: true, fmt: (v, r) => r ? r.p : String(v), node: (v, r) => r.good ? h('b', { class: 't-ok' }, r.p) : r.p }];
    if (who) cols.splice(1, 1); if (this.db.branches.length > 1) cols.push({ k: 'br', t: 'الفرع' }); cols.push({ k: 'note', t: 'ملاحظات' });
    return page({ title: who ? 'حضور ' + who.name : 'سجل الحضور والانصراف', back: true, actions: act, body: head.concat([App.rangeChips(app, st), rows.length ? dataTable({ columns: cols, rows, state: who ? p._t : st.t, onRows: App.logTint, tight: true, frame: true, onRow: r => app.go('hrEdit', { sid: r._sid, day: r._day }) }) : empty('مفيش حضور في الفترة دي', 'calendar')]) });
  };

  // ---------- one day of one employee ----------
  App.screens.hrEdit = function (p) {
    const app = this, core = this.core; if (!look(this)) return lock('الحضور'); const s = core.hrPerson(p.sid), r = core.hrDay(p.sid, p.day), c = r && core.hrCalc(r), ro = !mine(this); if (!s) return lock('الحضور'); const hm = x => x ? CC.cairoInput(x).slice(11) : '';
    const sig = r ? r.mt : 0; if (!p._v || p._sig !== sig) { p._v = { i: hm(r && r.i), l: hm(r && r.l), b: hm(r && r.b), o: hm(r && r.o) }; p._sig = sig; } const v = p._v, S = r ? r.s : [s.in, s.out, s.br, s.wage];
    const T = k => { const e = h('input', { class: 'inp', type: 'time', value: v[k], disabled: ro ? true : null }), x = h('button', { class: 'btn sm gray hx', title: 'امسح', onclick: () => { v[k] = ''; e.value = ''; } }, icon('x')); e.addEventListener('input', () => { v[k] = e.value; }); return h('div', { class: 'hti' }, e, ro ? null : x); };
    const body = []; if (!r) body.push(h('div', { class: 'note' }, 'مفيش حضور متسجل لـ ' + s.name + ' في اليوم ده.')); else if (c.st === 'miss') body.push(h('div', { class: 'note red' }, 'انصراف ناقص: ' + s.name + ' ما سجّلش انصراف. اكتب الميعاد عشان اليوم يتحسب.')); else if (c.st === 'lunch') body.push(h('div', { class: 'note red' }, s.name + ' ما سجّلش عودة من الغداء. اكتب الميعاد عشان اليوم يتحسب.'));
    body.push(card([h('div', { class: 'two' }, field('حضور', T('i')), field('انصراف', T('o'))), h('div', { class: 'two' }, field('ذهاب للغداء', T('l')), field('عودة من الغداء', T('b')))]));
    if (r) { const nt = notes(app, r); body.push(h('div', { class: 'card' }, kv('المفروض', t12(S[0]) + ' لـ ' + t12(S[1]) + (S[2] ? '، غداء ' + mins(S[2]) : '')), kv('تأخير الحضور', mins(c.late)), kv('تأخير الغداء', mins(c.lunch)), c.st === 'done' ? [c.early ? kv('مشي بدري', mins(c.early)) : null, kv('اتعوّض بالليل', mins(c.made)), c.over > c.made ? kv('قعد زيادة', mins(c.over - c.made)) : null, kv('اشتغل', mins(c.work)), kv('يستحق', fmt(c.pay) + ' ج من ' + fmt(c.wage) + ' ج')] : null, nt ? kv('ملاحظات', nt) : null)); }
    if (!ro) { const save = V => { if (app.run(() => core.hrEdit(app.user.id, s.id, p.day, V, app.branchId), 'اتحفظ')) { p._v = null; app.refresh(); } }; body.push(h('button', { class: 'btn block mt', onclick: () => save(v) }, icon('check'), 'حفظ التعديل')); if (r) body.push(h('button', { class: 'btn redsoft block mt', onclick: async () => { if (await confirmDlg('امسح حضور اليوم ده', s.name + ' هيبقى غايب يوم ' + dayOf(p.day) + '.', 'امسح', true)) save({ i: '', l: '', b: '', o: '' }); } }, 'امسح اليوم (غايب)')); }
    const L = this.db.logs.filter(l => l.section === 'hr' && l.extra && l.extra.hr === s.id + '_' + p.day).reverse(); if (L.length) body.push(sec('سجل التعديل'), ...L.map(l => h('div', { class: 'ent' }, h('div', { class: 'top' }, h('span', { class: 'who' }, app.userName(l.userId)), h('span', { class: 'tag2 e' }, 'تعديل')), h('div', { class: 'ch' }, l.extra.changes.map(x => [h('span', null, x.l), h('b', null, h('s', null, x.f), ' ← ', x.t)])), h('div', { class: 'when' }, dateTime(l.ts)))));
    return page({ title: s.name, sub: dayOf(p.day), back: true, body });
  };

  // ---------- signing ----------
  const can = (app, s, k) => { try { app.core.hrCheck(s.id, k); return ''; } catch (e) { return e.message; } };
  const big = (kids, title) => { const s = sheet(title || '', kids); s.el.classList.add('float'); return s; };
  // what the one who signed is told. Lateness: everything, by the numbers. Nothing against him: "done", with no details
  function told(app, s, r, k, own) {
    const c = app.core.hrCalc(r), L = []; let t = 'تم تسجيل ' + SAY[k], worth = '', msg = '';
    if (k === 'i' && c.late) L.push(['الميعاد', timeStr(c.a)], ['الحضور', timeStr(r.i)], ['التأخير', mins(c.late)]);
    if (k === 'l') { L.push(['الوقت', timeStr(r.l)]); if (r.s[2]) L.push(['ميعاد الرجوع', timeStr(r.l + r.s[2] * 60000)]); }
    if (k === 'b' && c.lunch) L.push(['ميعاد الرجوع', timeStr(r.l + r.s[2] * 60000)], ['الرجوع', timeStr(r.b)], ['التأخير', mins(c.lunch)]);
    if (k === 'o') { if (c.st === 'lunch') msg = 'العودة من الغداء ما اتسجلتش النهارده، فاليوم هيتحسب بعد ما صاحب المحل يراجعه.'; else if (c.net > 0) { L.push(['اليومية', fmt(c.wage) + ' ج عن ' + mins(c.total)]); if (c.late) L.push(['تأخير الحضور', mins(c.late)]); if (c.lunch) L.push(['تأخير الغداء', mins(c.lunch)]); if (c.early) L.push(['انصراف بدري', mins(c.early)]); if (c.made) L.push(['اتعوّض', mins(c.made)]); L.push(['ساعات الشغل', mins(c.work)]); worth = 'يستحق النهارده: ' + fmt(c.pay) + ' ج'; } else t = 'تم'; }
    if (own) L.push(['سجّله', app.userName(app.user.id)]);
    const s2 = big(() => [h('div', { class: 'hok' }, icon('check')), h('div', { class: 'hot' }, t, t === 'تم' ? null : h('small', null, s.name)), L.length ? h('div', { class: 'hkv' }, L.map(x => kv(x[0], x[1]))) : null, msg ? h('div', { class: 'note', style: { marginTop: '10px' } }, msg) : null, worth ? h('div', { class: 'how' }, worth) : null, h('button', { class: 'btn block mt', onclick: () => s2.close() }, 'تمام')]);
    vib(20); setTimeout(() => { if (U.overlays.includes(s2)) s2.close(); }, L.length ? 15000 : 4000); return s2;
  }
  // an owner signs for somebody: no photo, and the log says who did it
  function signFor(app) {
    const L = app.core.hrStaff(); if (!L.length) { toast('ضيف موظف الأول'); return; }
    const s1 = big(() => L.map(s => row({ icon: pic(s), color: 'hi', title: s.name, onclick: () => { vib(); s1.close(); setTimeout(() => {
      const s2 = big(() => h('div', { class: 'nx' }, ['i', 'o', 'l', 'b'].map(k => { const no = can(app, s, k); return h('div', { class: 'mtile' + (no ? ' hno' : ''), onclick: () => { vib(); if (no) { toast(no); return; } s2.close(); let r = null; if (app.run(() => { r = app.core.hrSign({ sid: s.id, k, branchId: app.branchId, userId: app.user.id, own: 1 }); })) setTimeout(() => { told(app, s, r, k, true); app.refresh(); }, 200); } }, h('div', { class: 'ic ' + LOOK[k][1] }, icon(LOOK[k][0])), NAMES[k]); })), s.name);
    }, 200); } })), 'هتسجل لمين؟');
  }
  // the employee, on the shop's PC
  function signPage(app) {
    if (F) setTimeout(() => F.load(), 400);
    return page({ title: 'الحضور والانصراف', nav: true, body: [h('div', { class: 'card hq' }, h('h2', null, 'عايز إيه؟'), h('div', { class: 'hqg' }, ['i', 'o', 'l', 'b'].map(k => h('button', { class: 'hqb', onclick: () => { vib(); pick(app, k); } }, h('div', { class: 'ic ' + LOOK[k][1] }, icon(LOOK[k][0])), NAMES[k]))))] });
  }
  function pick(app, k) {
    const L = app.core.hrStaff(); if (!L.length) { alertDlg('مفيش موظفين', 'صاحب المحل لسه ما ضافش الموظفين.'); return; }
    const s1 = big(() => h('div', { class: 'hpk' }, L.map(s => { const no = can(app, s, k); return h('button', { class: 'hpb' + (no ? ' hno' : ''), onclick: () => { vib(); if (no) { alertDlg(s.name, no); return; } s1.close(); setTimeout(() => shoot(app, s, k), 220); } }, pic(s, 'big'), s.name); })), 'إنت مين؟');
  }
  function shoot(app, s, k) {
    let live = true; const video = h('video', { playsinline: true, autoplay: true }); video.muted = true; const say = h('div', { class: 'hsy' }, 'الكاميرا بتفتح...'), box = h('div', { class: 'hcm' }, video, h('i')), more = h('div');
    const sh = sheet(s.name + ' — ' + SAY[k], () => [box, say, more], { onClose: () => { live = false; F.close(); } }); sh.el.classList.add('float');
    const tell = (t, c) => { say.textContent = t; box.className = 'hcm ' + (c || ''); };
    const sign = x => { if (!live) return; sh.close(); let r = null; if (app.run(() => { r = app.core.hrSign(Object.assign({ sid: s.id, k, branchId: app.branchId, userId: app.user.id, pc: 1 }, x)); })) setTimeout(() => told(app, s, r, k), 220); };
    const go = async () => {
      more.innerHTML = ''; tell('الكاميرا بتفتح...');
      try { await F.open(video); } catch (e) { if (!live) return; tell('الكاميرا مش شغالة', 'bad'); if (App.logErr) try { App.logErr('camera', (e && e.name) || 'camera'); } catch (x) { } more.appendChild(h('div', { class: 'btns mt' }, h('button', { class: 'btn', onclick: go }, 'جرّب تاني'), h('button', { class: 'btn gray', onclick: () => sign({ face: 'none' }) }, 'امضي من غير صورة'))); return; }
      if (!live) { F.close(); return; } let x = null; try { x = await F.take(video, s, tell, () => !live); } catch (e) { x = { face: 'none' }; if (App.logErr) try { App.logErr('bug', 'face: ' + (e && e.message), { stack: e && e.stack }); } catch (y) { } } if (x) sign(x);
    };
    go();
  }

  // ---------- the general notices: two cards, while the section is on ----------
  App.hrNotices = function (seen, see) {
    const app = this, core = this.core; if (!this.isOwner() || !core.hrAny()) return []; const M = core.hrMissing(), end = x => x.c.st === 'lunch' ? x.r.o : x.c.z + 3 * 3600000, sn = seen('hrm'), n = M.filter(x => end(x) > sn).length, f = this.db.hrFlags.length, w = core.hrStaff().filter(s => s.rs === 'wait').length;
    return [{ t: 'انصراف ناقص', ic: 'clock', c: 'c-orange', n, sub: M.length ? 'آخر واحد: ' + M[0].s.name : 'كله سجّل انصراف', go: () => { see('hrm'); app.go('hrMiss'); } }, { t: 'صور الموظفين', ic: 'users', c: 'c-purple', n: f + w, sub: f ? 'وش مش مطابق' : w ? 'صورة مستنية موافقتك' : 'مفيش حاجة مستنية', go: () => app.go('hrFaces') }];
  };
  App.screens.hrMiss = function () {
    const app = this; if (!mine(this)) return lock('انصراف ناقص'); const M = this.core.hrMissing();
    return page({ title: 'انصراف ناقص', sub: 'إشعارات عامة', back: true, body: M.length ? [listCard(M.map(x => row({ icon: pic(x.s), color: 'hi', title: x.s.name, sub: dayOf(x.r.day) + ' — ' + (x.c.st === 'lunch' ? 'ما سجّلش عودة من الغداء' : 'حضر ' + timeStr(x.r.i) + ' وما سجّلش انصراف'), chev: true, onclick: () => app.go('hrEdit', { sid: x.s.id, day: x.r.day }) }))), h('div', { class: 'muted', style: { margin: '8px' } }, 'دوس على الموظف واكتب الميعاد، واليوم يتحسب.')] : [empty('كل الموظفين سجّلوا انصراف', 'check')] });
  };
  App.screens.hrFaces = function () {
    const app = this, core = this.core; if (!mine(this)) return lock('صور الموظفين'); const body = [], big2 = (src, t) => h('div', { class: 'hfx' }, src ? h('img', { src, alt: '' }) : h('div', { class: 'hf0' }, icon('user')), t), W = core.hrStaff().filter(s => s.rs === 'wait'), L = this.db.hrFlags.slice().reverse();
    if (L.length) body.push(sec('وش مش مطابق'), ...L.map(f => { const s = core.hrPerson(f.sid) || { name: '—' }; return card([h('div', { class: 'hfp' }, big2(s.ref, 'المرجعية'), big2(f.img, 'اللي مضى')), h('div', { class: 'center', style: { fontWeight: 800 } }, SAY[f.k] + ' باسم ' + s.name), h('div', { class: 'muted center', style: { margin: '4px 0 12px' } }, dateTime(f.ts) + ' — ' + ((core.branch(f.branchId) || {}).name || '')), h('button', { class: 'btn block', onclick: () => { if (app.run(() => core.hrFlagSeen(app.user.id, f.id), 'الصورة اتمسحت')) app.refresh(); } }, 'شوفتها (الصورة تتمسح)')]); }));
    if (W.length) body.push(sec('صور مرجعية مستنية موافقتك'), ...W.map(s => card([h('div', { class: 'hfp' }, big2(s.ref, s.name)), h('div', { class: 'muted center', style: { margin: '0 0 12px' } }, 'اتاخدت ' + dateTime(s.rt)), h('div', { class: 'btns' }, h('button', { class: 'btn', onclick: () => { if (app.run(() => core.hrRef(app.user.id, s.id, true, app.branchId), 'اتوافق عليها')) app.refresh(); } }, 'موافقة'), h('button', { class: 'btn redsoft', onclick: () => { if (app.run(() => core.hrRef(app.user.id, s.id, false, app.branchId), 'هتتاخد من جديد في أول إمضاء')) app.refresh(); } }, 'صوّره تاني'))])));
    return page({ title: 'صور الموظفين', sub: 'إشعارات عامة', back: true, body: body.length ? body : [empty('مفيش حاجة مستنية', 'check')] });
  };
})(window);
