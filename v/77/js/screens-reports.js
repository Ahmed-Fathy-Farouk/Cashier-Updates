/* Reports: menu, comprehensive, expenses, profit distribution, sales dashboard, sharing as images */
(function (G) {
  'use strict';
  const fmtJ = v => G.UI.fmtJ(v);
  const App = G.App, CC = G.CashierCore, IMG = G.ReportImg;
  const { h, icon, page, toast, sheet, confirmDlg, alertDlg, fmt, vib, monthLabel, MONTHS, field, inp, chips, empty, dateTime } = G.UI;
  const AND = G.Android;
  const REPS = [
    { k: 'full', perm: 'repFull', t: 'التقرير الشامل', s: 'رأس المال والأرباح — جدول كل الشهور', i: 'chart', c: 'c-blue', go: 'repFull' },
    { k: 'sales', perm: 'reports', t: 'تقرير المبيعات', s: 'يوم — أسبوع — شهر — تاريخ مخصص', i: 'cart', c: 'c-blue', go: 'repSales' },
    { k: 'exp', perm: 'repExp', t: 'تقرير المصاريف', s: 'كل اللي في سجل المصاريف للشهر', i: 'wallet', c: 'c-red', go: 'repExp' },
    { k: 'pur', perm: 'repPur', t: 'تقرير المشتريات', s: 'التجار والفئات والأكواد الجديدة', i: 'box', c: 'c-orange', go: 'repPur' },
    { k: 'ret', perm: 'repRet', t: 'تقرير المرتجعات', s: 'الأسباب والأكواد والتبديل', i: 'ret', c: 'c-red', go: 'repRet' },
    { k: 'dist', perm: 'repDist', t: 'تقرير توزيع الأرباح', s: 'لو اتوزع أرباح في الشهر', i: 'hand', c: 'c-green', go: 'repDist' },
    { k: 'dash', perm: 'repDash', t: 'داشبورد المبيعات', s: 'إزاي ترفع مبيعاتك', i: 'trend', c: 'c-green', go: 'repDash' }];
  const mName = ym => MONTHS[Number(ym.slice(5, 7)) - 1];
  const pctS = v => (Math.round(v * 100) / 100).toFixed(2) + '%';
  const sign = v => (v < 0 ? 't-bad' : '');
  const noPerm = t => page({ title: t, back: true, body: [empty('مش معاك صلاحية', 'lock')] });
  // month picker over a sorted (old → new) list
  function mpick(list, cur, onPick) {
    const i = list.indexOf(cur);
    return h('div', { class: 'mpick' },
      h('button', { disabled: i <= 0, onclick: () => { vib(8); onPick(list[i - 1]); } }, '›'),
      h('span', null, monthLabel(cur)),
      h('button', { disabled: i < 0 || i >= list.length - 1, onclick: () => { vib(8); onPick(list[i + 1]); } }, '‹'));
  }
  function monthsBetween(a, b) { const out = []; let m = a; let n = 0; while (m <= b && n < 600) { out.push(m); m = CC.Core.prototype.nextYm(m); n++; } return out; }
  const rr = (l, v, o) => { o = o || {}; return h('div', { class: 'rr' + (o.big ? ' big' : '') }, h('span', null, l, o.s ? h('span', { class: 'p' }, o.s) : null, o.tag ? h('span', { class: 'tagA' }, o.tag) : null), h('b', { class: o.c || '' }, h('bdi', null, v), o.p ? h('span', { class: 'p' }, h('bdi', null, o.p)) : null)); };
  const blk = (title, rows, cls) => h('div', { class: cls || 'rblk' }, title ? h('h4', null, title) : null, rows);

  // ================= MENU =================
  App.screens.reports = function () {
    const app = this;
    const list = REPS.filter(r => this.can(r.perm));
    if (!list.length) return noPerm('التقارير');
    const SH = { full: 'رأس المال والأرباح', pur: 'التجار والفئات', ret: 'الأسباب والأكواد', exp: 'سجل المصاريف للشهر', dist: 'لو اتوزع أرباح', sales: 'يوم — أسبوع — شهر', dash: 'إزاي ترفع مبيعاتك' };
    const NM = { dist: 'توزيع الأرباح' };
    const tiles = list.map(r => h('div', { class: 'mtile big2', 'data-perm': r.perm, onclick: () => { vib(); app.go(r.go); } }, h('div', { class: 'ic ' + r.c }, icon(r.i)), NM[r.k] || r.t, h('small', null, SH[r.k])));
    if (this.can('repShare')) tiles.push(h('div', { class: 'mtile big2 prim', 'data-perm': 'repShare', onclick: () => { vib(); shareSheet(app); } }, h('div', { class: 'ic' }, icon('share')), 'مشاركة تقرير', h('small', null, 'صور على واتساب')));
    return page({ title: 'التقارير', back: true, body: [h('div', { class: 'mbig' }, h('div', { class: 'mgrid two' }, tiles))] });
  };

  // ================= COMPREHENSIVE =================
  const ENTRY = [['total', 'إجمالي قيمة المحل (بالهالك)', 1], ['goods', 'قيمة البضاعة'], ['prevCash', 'سيولة نهاية الشهر اللي فات'], ['dist', 'أرباح اتوزعت'], ['cashIn', 'فلوس في الإيد'], ['assets', 'أصول ثابتة'], ['sunk', 'مصاريف تأسيس مهلكة']];
  function exitOf(rows, i, core, bid) {
    const r = rows[i]; if (r.exit) return r.exit;
    if (rows[i + 1]) return rows[i + 1];
    if (r.exitGoods != null || r.exitCash != null) { const g = r.exitGoods || 0, c = r.exitCash || 0; return { total: r.exitGoods != null && r.exitCash != null ? CC.r2(g + c + CC.num(r.assets) + CC.num(r.sunk)) : CC.r2(r.total + r.net), goods: g, prevCash: c, dist: 0, cashIn: c, assets: r.assets, sunk: r.sunk }; }
    return null;
  }
  App.screens.repFull = function (p) {
    const app = this, core = this.core, bid = this.branchId;
    if (!this.can('repFull')) return noPerm('التقرير الشامل');
    const rows = core.fullRows(bid); const yms = rows.map(r => r.ym);
    if (!p.ym || !yms.includes(p.ym)) p.ym = yms[yms.length - 1];
    const body = [];
    const rc = core.reconcile(bid);
    if (rc && rc.list.length) body.push(h('div', { class: 'note red' }, '⚠️ خروج ' + monthLabel(rc.last) + ' مش مطابق لدخول ' + monthLabel(rc.first) + ':', rc.list.map(x => h('div', null, x.l + ': المكتوب ' + fmtJ(x.want) + ' — الموجود ' + fmtJ(x.got) + ' — الفرق ' + fmtJ(x.diff)))));
    if (!rows.length) {
      const fm = core.firstMonth(bid);
      body.push(empty(fm ? 'أول شهر شغل ' + monthLabel(fm.ym) + '. التقرير بيظهر بعد تقفيل الشهر من "تقفيل الشهر وتوزيع الأرباح"' : 'لسه مفيش شهور. أول شهر شغل بيبدأ بأول فاتورة بيع', 'chart'));
    } else {
      const i = yms.indexOf(p.ym), r = rows[i], nm = mName(r.ym);
      body.push(mpick(yms, p.ym, v => { p.ym = v; app.refresh(); }));
      if (r.old) body.push(h('div', { class: 'note blue' }, 'شهر قبل البرنامج — للاطلاع بس', this.can('repFull') ? h('button', { class: 'btn soft sm', style: { marginTop: '8px' }, onclick: () => oldMonthSheet(app, r) }, icon('edit'), 'تعديل') : null));
      body.push(blk('دخول شهر ' + monthLabel(r.ym), ENTRY.map(([k, l, big]) => rr(l, fmtJ(r[k]), { big, c: k === 'dist' && r[k] ? 't-bad' : '' }))));
      body.push(blk('تفاصيل شهر ' + nm, [
        rr('المبيعات', fmtJ(r.sales), { s: 'جملة ' + fmtJ(r.cost) }),
        rr('المرتجعات', fmtJ(r.returns), { s: 'جملة ' + fmtJ(r.retCost), c: 't-bad' }),
        rr('صافي المبيعات', fmtJ(r.netSales), { s: 'جملة ' + fmtJ(r.netCost) }),
        rr('إجمالي الربح', fmtJ(r.gross), { c: r.gross < 0 ? 't-bad' : 't-ok', p: pctS(r.grossPct) }),
        rr('المصاريف الشهرية', fmtJ(r.expenses), { c: 't-bad' }),
        rr('صافي الربح', fmtJ(r.net), { big: 1, c: r.net < 0 ? 't-bad' : 't-ok', p: pctS(r.netPct) })]));
      const x = exitOf(rows, i, core, bid);
      if (x) {
        const nx = CC.Core.prototype.nextYm(r.ym);
        body.push(blk('خروج ' + nm + ' ← دخول ' + monthLabel(nx), ENTRY.map(([k, l, big]) => rr(k === 'prevCash' ? 'سيولة نهاية ' + nm : k === 'cashIn' ? 'فلوس في الإيد لـ' + mName(nx) : l, k === 'dist' && !x.dist ? 'لم يتم توزيع' : fmtJ(x[k]), { big }))
          .concat(r.old ? [] : [rr('صافي ربح ' + nm, fmtJ(r.net), {})]), 'rout'));
      }
    }
    if (this.can('repFull')) {
      body.push(h('button', { class: 'btn gray block mt', onclick: () => oldMonthSheet(app, null) }, icon('plus'), 'إضافة شهر قديم (قبل البرنامج)'));
      body.push(h('div', { class: 'muted center', style: { margin: '8px 12px' } }, 'الشهور القديمة للاطلاع بس. آخر شهر قديم اكتب فيه بضاعة وفلوس آخر الشهر عشان نطابقهم مع أول شهر على البرنامج.'));
    }
    const acts = this.can('repShare') && rows.length ? [G.UI.circle('share', () => shareNow(app, [bid], ['full'], p.ym))] : [];
    return page({ title: 'التقرير الشامل', sub: this.br().name, back: true, actions: acts, body });
  };
  function oldMonthSheet(app, o) {
    const core = app.core, bid = app.branchId;
    const F = [['ym', 'الشهر'], ['total', 'إجمالي قيمة المحل (بالهالك) — سيبه فاضي ويتحسب'], ['goods', 'قيمة البضاعة'], ['prevCash', 'سيولة نهاية الشهر اللي فات'], ['dist', 'أرباح اتوزعت'], ['assets', 'أصل ثابت'], ['sunk', 'مصاريف مهلكة'],
      ['sales', 'إجمالي المبيعات'], ['cost', 'جملة المبيعات'], ['returns', 'إجمالي المرتجعات'], ['retCost', 'جملة المرتجعات'], ['expenses', 'المصاريف الشهرية'], ['exitGoods', 'قيمة البضاعة آخر الشهر (لآخر شهر قديم)'], ['exitCash', 'الفلوس آخر الشهر بعد توزيع الأرباح (لآخر شهر قديم)']];
    const F0 = core.foundSums(bid);
    const d = o ? Object.assign({}, o) : { ym: '', assets: F0.assets, sunk: F0.sunk };
    const s = sheet(o ? 'تعديل ' + monthLabel(o.ym) : 'شهر قديم', () => {
      const els = F.map(([k, l]) => {
        const e = k === 'ym' ? h('input', { class: 'inp', type: 'month', value: d.ym || '', onchange: ev => { d.ym = ev.target.value; } }) : inp({ num: true, value: d[k] == null ? '' : d[k], oninput: ev => { d[k] = ev.target.value; } });
        return field(l, e);
      });
      return h('div', null, els,
        h('div', { class: 'btns mt' }, h('button', { class: 'btn', onclick: () => { if (app.run(() => core.saveOldMonth(app.user.id, bid, Object.assign({}, d, { id: o ? o.id : '' })), 'اتحفظ')) { s.close(); app.refresh(); } } }, 'حفظ'),
          o ? h('button', { class: 'btn redsoft', onclick: async () => { if (await confirmDlg('مسح الشهر', 'هتمسح ' + monthLabel(o.ym) + ' من التقرير؟', 'مسح', true)) { app.run(() => core.delOldMonth(app.user.id, o.id)); s.close(); app.refresh(); } } }, 'مسح') : null));
    });
  }

  // ================= EXPENSES =================
  function monthRangeList(core, bid) {
    const cur = core.today(bid).slice(0, 7); let first = cur; const C = core.old(); if (C && C.fd[bid] && C.fd[bid] < first) first = C.fd[bid];
    core.db.expenses.forEach(e => { if (e.branchId === bid && e.day && e.day.slice(0, 7) < first) first = e.day.slice(0, 7); });
    core.db.invoices.forEach(e => { if (e.branchId === bid && e.day && e.day.slice(0, 7) < first) first = e.day.slice(0, 7); });
    return monthsBetween(first, cur);
  }
  App.screens.repExp = function (p) {
    const app = this, core = this.core, bid = this.branchId;
    if (!this.can('repExp')) return noPerm('تقرير المصاريف');
    const yms = monthRangeList(core, bid); if (!p.ym || !yms.includes(p.ym)) p.ym = yms[yms.length - 1];
    const E = core.expenseReport(bid, p.ym);
    const body = [mpick(yms, p.ym, v => { p.ym = v; app.refresh(); })];
    if (!E.rows.length) body.push(empty('مفيش مصاريف في الشهر ده', 'wallet'));
    else body.push(blk('من سجل المصاريف — الإجمالي ' + fmtJ(E.total), E.rows.map(r => rr(r.name, fmtJ(r.amount), { tag: r.asset ? 'أصل ثابت' : '', s: r.n > 1 ? r.n + ' مرات' : '' }))));
    const acts = this.can('repShare') ? [G.UI.circle('share', () => shareNow(app, [bid], ['exp'], p.ym))] : [];
    return page({ title: 'تقرير المصاريف', sub: this.br().name, back: true, actions: acts, body });
  };

  // ================= PURCHASES =================
  App.screens.repPur = function (p) {
    const app = this, core = this.core, bid = this.branchId;
    if (!this.can('repPur')) return noPerm('تقرير المشتريات');
    const yms = monthRangeList(core, bid); if (!p.ym || !yms.includes(p.ym)) p.ym = yms[yms.length - 1];
    const R = core.purchaseReport(bid, p.ym);
    const body = [mpick(yms, p.ym, v => { p.ym = v; app.refresh(); })];
    if (!R.n && !R.tin.qty && !R.tout.qty) body.push(empty('مفيش مشتريات في الشهر ده', 'box'));
    else {
      body.push(blk(null, [rr('عدد الفواتير', String(R.n)), rr('عدد القطع', fmt(R.qty)), rr('الإجمالي بسعر الجملة', fmtJ(R.total), { big: 1 })]));
      if (R.sup.length) body.push(blk('حسب التاجر', R.sup.map(x => rr(x.name, fmtJ(x.v), { s: x.qty + ' قطعة' }))));
      if (R.cat.length) body.push(blk('حسب الفئة', R.cat.map(x => rr(x.name, fmtJ(x.v), { s: x.qty + ' قطعة' }))));
      if (R.news.length) body.push(blk('الأكواد الجديدة (' + R.news.length + ')', R.news.map(x => rr(x.code + ' — ' + x.name, x.qty + ' قطعة'))));
      if (R.tin.qty || R.tout.qty) body.push(blk('التحويلات بين الفروع', [R.tin.qty ? rr('جالنا', fmtJ(R.tin.v), { s: R.tin.qty + ' قطعة' }) : null, R.tout.qty ? rr('حوّلنا', fmtJ(R.tout.v), { s: R.tout.qty + ' قطعة' }) : null].filter(Boolean)));
    }
    const acts = this.can('repShare') ? [G.UI.circle('share', () => shareNow(app, [bid], ['pur'], p.ym))] : [];
    return page({ title: 'تقرير المشتريات', sub: this.br().name, back: true, actions: acts, body });
  };
  // ================= RETURNS =================
  App.screens.repRet = function (p) {
    const app = this, core = this.core, bid = this.branchId;
    if (!this.can('repRet')) return noPerm('تقرير المرتجعات');
    const yms = monthRangeList(core, bid); if (!p.ym || !yms.includes(p.ym)) p.ym = yms[yms.length - 1];
    const R = core.returnReport(bid, p.ym);
    const body = [mpick(yms, p.ym, v => { p.ym = v; app.refresh(); })];
    if (!R.n) body.push(empty('مفيش مرتجعات في الشهر ده', 'ret'));
    else {
      body.push(blk(null, [rr('عدد المرتجعات', String(R.n), { s: R.old ? R.old + ' منهم فواتير قديمة' : '' }), rr('عدد القطع', fmt(R.qty)), rr('رجع للزباين', fmtJ(R.refund), { big: 1, c: 't-bad' }), rr('نسبة المرتجع من المبيعات', pctS(R.pct))]));
      if (R.ex.n) body.push(blk('التبديل', [rr('عدد التبديلات', String(R.ex.n)), rr('فرق الفلوس', fmtJ(R.ex.diff), { s: R.ex.diff > 0 ? 'الزباين دفعوا زيادة' : R.ex.diff < 0 ? 'رجعنا للزباين' : 'من غير فرق' })]));
      body.push(blk('حسب السبب', R.why.map(x => rr(x.name, x.n + ' مرة'))));
      if (R.code.length) body.push(blk('أكتر الأكواد مرتجعًا', R.code.map(x => rr(x.name, x.qty + ' قطعة', { s: fmtJ(x.v) }))));
      if (R.cat.length) body.push(blk('حسب الفئة', R.cat.map(x => rr(x.name, x.qty + ' قطعة', { s: fmtJ(x.v) }))));
      if (R.seller.length) body.push(blk('حسب البائع اللي باع', R.seller.map(x => rr(x.name, x.qty + ' قطعة', { s: fmtJ(x.v) }))));
    }
    const acts = this.can('repShare') ? [G.UI.circle('share', () => shareNow(app, [bid], ['ret'], p.ym))] : [];
    return page({ title: 'تقرير المرتجعات', sub: this.br().name, back: true, actions: acts, body });
  };

  // ================= PROFIT DISTRIBUTION =================
  App.screens.repDist = function (p) {
    const app = this, core = this.core, bid = this.branchId;
    if (!this.can('repDist')) return noPerm('توزيع الأرباح');
    const L = core.distributions(bid).slice().reverse(); const yms = L.map(c => c.ym);
    const body = [];
    if (!L.length) body.push(empty('لم يتم توزيع أرباح لحد دلوقتي', 'hand'));
    else {
      if (!p.ym || !yms.includes(p.ym)) p.ym = yms[yms.length - 1];
      const c = L[yms.indexOf(p.ym)];
      body.push(mpick(yms, p.ym, v => { p.ym = v; app.refresh(); }));
      body.push(h('div', { class: 'note green center' }, 'تم توزيع أرباح ' + monthLabel(c.ym) + ' بتاريخ ' + CC.tsLabel(c.ts).split(' ')[0], h('br'), 'الإجمالي ' + fmt(c.distributed) + ' ج — كلٌّ بنسبته'));
      body.push(blk(null, (c.splits || []).map(sp => rr(sp.name, fmtJ(sp.amount), { p: CC.r2(sp.percent) + '%' }))));
    }
    const acts = this.can('repShare') && L.length ? [G.UI.circle('share', () => shareNow(app, [bid], ['dist'], p.ym))] : [];
    return page({ title: 'توزيع الأرباح', sub: this.br().name, back: true, actions: acts, body });
  };

  // ================= DASHBOARD =================
  const WD = ['حد', 'اتنين', 'تلات', 'أربع', 'خميس', 'جمعة', 'سبت'];
  function vbars(vals, labs) {
    const mx = Math.max(1, ...vals), top = vals.indexOf(Math.max(...vals));
    return h('div', null, h('div', { class: 'dbars' }, vals.map((v, i) => h('div', { class: i === top && v > 0 ? 't' : '', style: { height: Math.max(3, v / mx * 100) + '%' } }))),
      h('div', { class: 'dbl' }, labs.map(l => h('span', null, l))));
  }
  const chg = (a, b) => { if (!b) return null; const d = CC.r2((a - b) / Math.abs(b) * 100); return h('span', { class: 'p ' + (d >= 0 ? 't-ok' : 't-bad') }, (d >= 0 ? '▲ ' : '▼ ') + Math.abs(d) + '%'); };
  App.screens.repDash = function (p) {
    const app = this, core = this.core, bid = this.branchId;
    if (!this.can('repDash')) return noPerm('داشبورد المبيعات');
    const yms = monthRangeList(core, bid); if (!p.ym || !yms.includes(p.ym)) p.ym = yms[yms.length - 1];
    p.days = p.days || 60;
    const D = core.dashboard(bid, p.ym, p.days); const cost = this.can('viewCost');
    const body = [mpick(yms, p.ym, v => { p.ym = v; app.refresh(); })];
    const cmp = (l, k, money) => { const F = money ? fmtJ : fmt; return h('div', { class: 'rr' }, h('span', null, l, h('span', { class: 'p' }, 'الشهر اللي فات ' + F(D.prev[k]) + ' — السنة اللي فاتت ' + F(D.last[k]))), h('b', null, F(D.cur[k]), chg(D.cur[k], D.prev[k]))); };
    body.push(blk(D.part > 1 ? 'المقارنة (من يوم 1 لـ ' + D.part + ' في كل شهر)' : D.part ? 'المقارنة (يوم 1 في كل شهر)' : 'المقارنة', [cmp('صافي المبيعات', 'net', 1), cmp('عدد الفواتير', 'inv'), cmp('القطع', 'pieces'), cmp('متوسط الفاتورة', 'avg', 1), cmp('متوسط القطع في الفاتورة', 'ppi')]));
    const wd = [6, 0, 1, 2, 3, 4, 5]; // Saturday first
    body.push(blk('أحسن أيام الأسبوع', vbars(wd.map(i => D.wd[i]), wd.map(i => WD[i]))));
    const hs = D.hr.map((v, i) => ({ v, i })).filter(x => x.v > 0);
    if (hs.length) { const a = hs[0].i, b = hs[hs.length - 1].i, rg = []; for (let i = a; i <= b; i++) rg.push(i); body.push(blk('أحسن ساعات اليوم', vbars(rg.map(i => D.hr[i]), rg.map(i => String(i % 12 || 12))))); }
    body.push(chips([{ v: 30, t: '30 يوم' }, { v: 60, t: '60 يوم' }, { v: 90, t: '90 يوم' }], p.days, v => { p.days = v; app.refresh(); }));
    body.push(blk('الأصناف الراكدة (ما اتباعتش من ' + D.days + ' يوم)', D.stale.length ? D.stale.slice(0, 25).map(x => rr(x.code + ' ' + x.name, cost ? fmt(x.value) + ' ج' : x.qty + ' قطعة', { s: x.qty + ' قطعة' }))
      .concat(cost ? [rr('إجمالي الراكد بالجملة', fmtJ(D.staleValue), { big: 1, c: 't-bad' })] : []) : h('div', { class: 'muted center', style: { padding: '8px' } }, 'مفيش أصناف راكدة')));
    body.push(blk('بيخلص بسرعة — اطلبه', D.fast.length ? D.fast.slice(0, 20).map(x => h('div', { class: 'rr' }, h('span', null, x.code + ' ' + x.name + ' ', h('span', { class: x.qty <= x.rate / 6 ? 'tagB' : 'tagW' }, 'فاضل ' + x.qty)), h('b', null, x.rate + ' / شهر'))) : h('div', { class: 'muted center', style: { padding: '8px' } }, 'مفيش')));
    if (D.cats.length) { const mx = D.cats[0].sales || 1; body.push(blk('الأصناف — المبيعات' + (cost ? ' والربح' : ''), D.cats.map(c => h('div', { class: 'hbr' }, h('div', { class: 't' }, h('span', null, c.name + ' (' + c.qty + ')'), h('span', null, fmtJ(c.sales) + (cost ? ' — ' + c.pct + '%' : ''))), h('div', { class: 'b' }, h('i', { style: { width: Math.max(2, c.sales / mx * 100) + '%' } })))))); }
    if (D.sellers.length) body.push(blk('البائعين', D.sellers.map(s => rr(s.name, s.pieces + ' قطعة', { s: s.invoices + ' فاتورة — متوسط ' + fmtJ(s.avg) + ' — مرتجع ' + s.retPct + '%' }))));
    const acts = this.can('repShare') ? [G.UI.circle('share', () => shareNow(app, [bid], ['dash'], p.ym))] : [];
    return page({ title: 'داشبورد المبيعات', sub: this.br().name, back: true, actions: acts, body });
  };

  // ================= IMAGES =================
  const H1 = '#1f5fe0', H2 = '#3f8cff', H3 = '#5a9dff', H4 = '#7fb2ff';
  function fullImg(core, bid, upTo) {
    const br = core.branch(bid); const rows = core.fullRows(bid).filter(r => r.ym <= upTo); if (!rows.length) return null;
    const n = v => IMG.fmtJ(v), red = '#d33a3a', grn = '#14975a';
    const head = [
      [{ t: 'الشهر', rs: 4 }, { t: 'إجمالي قيمة\nالمحل الحالي\n(بالهالك)', rs: 4 }, { t: 'دخول الشهر', cs: 6, c: H2 }, { t: 'إجمالي\nالمبيعات', rs: 4 }, { t: 'جملة\nالمبيعات', rs: 4 }, { t: 'إجمالي\nالمرتجعات', rs: 4 }, { t: 'جملة\nالمرتجعات', rs: 4 }, { t: 'صافي إجمالي\nالمبيعات', rs: 4 }, { t: 'صافي جملة\nالمبيعات', rs: 4 }, { t: 'إجمالي الأرباح', cs: 2, rs: 2 }, { t: 'صافي الأرباح', cs: 2, rs: 2 }, { t: 'إجمالي مصاريف', rs: 2 }],
      [{ t: 'سيوله', cs: 4, c: H3 }, { t: 'تأسيس', cs: 2, c: H3 }],
      [{ t: 'قيمة البضاعة', rs: 2, c: H4 }, { t: 'سيوله نقديه', cs: 3, c: H4 }, { t: 'أصل ثابت', rs: 2, c: H4 }, { t: 'مصاريف مهلكة', rs: 2, c: H4 }, { t: 'مبلغ', rs: 2, c: H2 }, { t: 'نسبة', rs: 2, c: H2 }, { t: 'مبلغ', rs: 2, c: H2 }, { t: 'نسبة', rs: 2, c: H2 }, { t: 'مصاريف\nشهرية', rs: 2, c: H2 }],
      [{ t: 'سيولة نهاية\nالشهر السابق', c: H4 }, { t: 'أرباح تم توزيعها\nمن الشهر السابق', c: H4 }, { t: 'سيولة بداية\nالشهر الحالي', c: H4 }]];
    const cols = [78, 100, 96, 108, 124, 108, 84, 90, 90, 84, 86, 86, 100, 100, 82, 74, 82, 74, 90];
    const out = rows.map(r => ({ cells: [{ t: mName(r.ym), sub: r.ym.slice(0, 4), b: 1 }, { t: n(r.total), b: 1 }, { t: n(r.goods) }, { t: n(r.prevCash) }, { t: n(r.dist), c: r.dist ? red : null }, { t: n(r.cashIn) }, { t: n(r.assets) }, { t: n(r.sunk) },
      { t: n(r.sales) }, { t: n(r.cost) }, { t: n(r.returns), c: red }, { t: n(r.retCost), c: red }, { t: n(r.netSales) }, { t: n(r.netCost) },
      { t: n(r.gross), c: r.gross < 0 ? red : grn, b: 1 }, { t: pctS(r.grossPct) }, { t: n(r.net), c: r.net < 0 ? red : grn, b: 1 }, { t: pctS(r.netPct), c: r.net < 0 ? red : null }, { t: n(r.expenses), c: red }] }));
    // the next month's entry (after the last closed one)
    const last = rows[rows.length - 1], li = core.fullRows(bid).indexOf(last);
    const x = last.exit || null; const nx = CC.Core.prototype.nextYm(last.ym);
    if (x && nx <= upTo) out.push({ cells: [{ t: mName(nx), sub: nx.slice(0, 4), b: 1 }, { t: n(x.total), b: 1 }, { t: n(x.goods) }, { t: n(x.prevCash) }, { t: n(x.dist), c: x.dist ? red : null }, { t: n(x.cashIn) }, { t: n(x.assets) }, { t: n(x.sunk) }].concat(Array(11).fill({ t: '' })) });
    return IMG.table({ title: 'التقرير الشامل — ' + br.name, sub: 'من ' + monthLabel(rows[0].ym) + ' لحد ' + monthLabel(out.length > rows.length ? nx : last.ym), head, cols, rows: out });
  }
  function expImg(core, bid, ym) {
    const br = core.branch(bid), E = core.expenseReport(bid, ym);
    return IMG.doc({ title: 'تقرير المصاريف — ' + br.name, sub: monthLabel(ym), blocks: [E.rows.length ? { h: 'من سجل المصاريف — الإجمالي ' + IMG.fmtJ(E.total), rows: E.rows.map(r => ({ l: r.name, v: IMG.fmtJ(r.amount), tag: r.asset ? 'أصل ثابت' : '' })) } : { note: 'مفيش مصاريف في الشهر ده' }] });
  }
  function purImg(core, bid, ym) {
    const br = core.branch(bid), R = core.purchaseReport(bid, ym), F = IMG.fmtJ;
    const b = [{ rows: [{ l: 'عدد الفواتير', v: String(R.n) }, { l: 'عدد القطع', v: IMG.fmt(R.qty) }, { l: 'الإجمالي بسعر الجملة', v: F(R.total), big: 1 }] }];
    if (R.sup.length) b.push({ h: 'حسب التاجر', rows: R.sup.map(x => ({ l: x.name, p: x.qty + ' قطعة', v: F(x.v) })) });
    if (R.cat.length) b.push({ h: 'حسب الفئة', rows: R.cat.map(x => ({ l: x.name, p: x.qty + ' قطعة', v: F(x.v) })) });
    if (R.news.length) b.push({ h: 'الأكواد الجديدة (' + R.news.length + ')', rows: R.news.slice(0, 40).map(x => ({ l: x.code + ' — ' + x.name, v: x.qty + ' قطعة' })) });
    return IMG.doc({ title: 'تقرير المشتريات — ' + br.name, sub: monthLabel(ym), blocks: R.n ? b : [{ note: 'مفيش مشتريات في الشهر ده' }] });
  }
  function retImg(core, bid, ym) {
    const br = core.branch(bid), R = core.returnReport(bid, ym), F = IMG.fmtJ;
    const b = [{ rows: [{ l: 'عدد المرتجعات', v: String(R.n) }, { l: 'عدد القطع', v: IMG.fmt(R.qty) }, { l: 'رجع للزباين', v: F(R.refund), c: 'bad', big: 1 }, { l: 'نسبة المرتجع من المبيعات', v: pctS(R.pct) }] }];
    if (R.ex.n) b.push({ h: 'التبديل', rows: [{ l: 'عدد التبديلات', v: String(R.ex.n) }, { l: 'فرق الفلوس', v: F(R.ex.diff) }] });
    if (R.why.length) b.push({ h: 'حسب السبب', rows: R.why.map(x => ({ l: x.name, v: x.n + ' مرة' })) });
    if (R.code.length) b.push({ h: 'أكتر الأكواد مرتجعًا', rows: R.code.map(x => ({ l: x.name, p: F(x.v), v: x.qty + ' قطعة' })) });
    if (R.seller.length) b.push({ h: 'حسب البائع اللي باع', rows: R.seller.map(x => ({ l: x.name, p: F(x.v), v: x.qty + ' قطعة' })) });
    return IMG.doc({ title: 'تقرير المرتجعات — ' + br.name, sub: monthLabel(ym), blocks: R.n ? b : [{ note: 'مفيش مرتجعات في الشهر ده' }] });
  }
  function distImg(core, bid, ym) {
    const br = core.branch(bid), c = core.distributions(bid).find(x => x.ym === ym);
    if (!c) return IMG.doc({ title: 'توزيع الأرباح — ' + br.name, sub: monthLabel(ym), blocks: [{ note: 'لم يتم توزيع أرباح الشهر ده' }] });
    return IMG.doc({ title: 'توزيع الأرباح — ' + br.name, sub: monthLabel(ym), blocks: [{ blue: true, h: 'تم توزيع أرباح بتاريخ ' + CC.tsLabel(c.ts).split(' ')[0], rows: [{ l: 'الإجمالي — كلٌّ بنسبته', v: IMG.fmtJ(c.distributed), big: 1 }] }, { rows: (c.splits || []).map(s => ({ l: s.name, v: IMG.fmtJ(s.amount), p: CC.r2(s.percent) + '%' })) }] });
  }
  function salesImg(core, bid, ym, cost) {
    const br = core.branch(bid), [f, t] = core.monthRange(ym), R = core.report(bid, f, t);
    const k = [{ l: 'المبيعات', v: IMG.fmtJ(R.sales) }, { l: 'المرتجعات', v: IMG.fmtJ(R.returns), c: 'bad' }, { l: 'صافي المبيعات', v: IMG.fmtJ(R.netSales), big: 1 }];
    if (App.isOwner() && (R.ownN || R.ownSales)) k.push({ l: 'منها مبيعات للشركاء', v: IMG.fmtJ(R.ownSales) });
    if (cost) k.push({ l: 'إجمالي الربح', v: IMG.fmtJ(R.gross), c: 'ok', p: R.netSales ? pctS(R.gross / R.netSales * 100) : '' }, { l: 'المصاريف', v: IMG.fmtJ(R.expenses), c: 'bad' }, { l: 'صافي الربح', v: IMG.fmtJ(R.net), c: R.net < 0 ? 'bad' : 'ok', big: 1, p: R.netSales ? pctS(R.net / R.netSales * 100) : '' });
    k.push({ l: 'القطع', v: R.pieces - R.retPieces }, { l: 'الفواتير', v: R.invoices }, { l: 'متوسط الفاتورة', v: IMG.fmtJ(R.invoices ? Math.round(R.sales / R.invoices) : 0) });
    const sel = Object.values(R.bySeller).sort((a, b) => b.sales - a.sales).map(s => ({ l: s.name, s: s.invoices + ' فاتورة — ' + (s.pieces - s.retPieces) + ' قطعة', v: IMG.fmtJ(s.sales - s.returns) }));
    const top = Object.values(R.byItem).filter(i => i.qty > 0).sort((a, b) => b.qty - a.qty).slice(0, 10).map((i, n) => ({ l: (n + 1) + '. ' + i.code + ' ' + i.name, v: i.qty + ' قطعة' }));
    const blocks = [{ rows: k }]; if (sel.length) blocks.push({ h: 'البائعين', rows: sel }); if (top.length) blocks.push({ h: 'الأكتر مبيعًا', rows: top });
    return IMG.doc({ title: 'تقرير المبيعات — ' + br.name, sub: monthLabel(ym), blocks });
  }
  function dashImg(core, bid, ym, cost) {
    const br = core.branch(bid), D = core.dashboard(bid, ym, 60);
    const c = (l, k, m) => ({ l, s: 'اللي فات ' + (m ? IMG.fmtJ : IMG.fmt)(D.prev[k]), v: (m ? IMG.fmtJ : IMG.fmt)(D.cur[k]), p: D.prev[k] ? ((D.cur[k] >= D.prev[k] ? '▲' : '▼') + Math.abs(CC.r2((D.cur[k] - D.prev[k]) / Math.abs(D.prev[k]) * 100)) + '%') : '' });
    const wd = [6, 0, 1, 2, 3, 4, 5]; const bestD = wd.slice().sort((a, b) => D.wd[b] - D.wd[a]).slice(0, 3).filter(i => D.wd[i] > 0);
    const bestH = D.hr.map((v, i) => ({ v, i })).filter(x => x.v > 0).sort((a, b) => b.v - a.v).slice(0, 3);
    const blocks = [{ h: D.part ? 'المقارنة (لحد يوم ' + D.part + ' في كل شهر)' : 'المقارنة', rows: [c('صافي المبيعات', 'net', 1), c('عدد الفواتير', 'inv'), c('القطع', 'pieces'), c('متوسط الفاتورة', 'avg', 1), c('متوسط القطع في الفاتورة', 'ppi')] },
      { h: 'أوقات الزحمة', rows: bestD.map((i, n) => ({ l: (n + 1) + '. ' + WD[i], v: IMG.fmtJ(D.wd[i]) })).concat(bestH.map((x, n) => ({ l: 'ساعة ' + (x.i % 12 || 12) + (x.i < 12 ? ' ص' : ' م'), v: IMG.fmtJ(x.v) }))) },
      { h: 'الأصناف الراكدة (60 يوم)', rows: D.stale.slice(0, 8).map(x => ({ l: x.code + ' ' + x.name, s: x.qty + ' قطعة', v: cost ? IMG.fmtJ(x.value) : '' })).concat(cost && D.stale.length ? [{ l: 'إجمالي الراكد بالجملة', v: IMG.fmtJ(D.staleValue), c: 'bad', big: 1 }] : []), note: D.stale.length ? '' : 'مفيش' },
      { h: 'بيخلص بسرعة — اطلبه', rows: D.fast.slice(0, 8).map(x => ({ l: x.code + ' ' + x.name, s: 'فاضل ' + x.qty, v: x.rate + ' / شهر' })), note: D.fast.length ? '' : 'مفيش' },
      { h: 'البائعين', rows: D.sellers.map(s => ({ l: s.name, s: 'متوسط ' + IMG.fmtJ(s.avg) + ' — مرتجع ' + s.retPct + '%', v: s.pieces + ' قطعة' })) }];
    return IMG.doc({ title: 'داشبورد المبيعات — ' + br.name, sub: monthLabel(ym), blocks: blocks.filter(b => (b.rows && b.rows.length) || b.note) });
  }
  function buildImages(app, bids, types, ym) {
    const core = app.core, cost = app.can('viewCost'), out = [];
    bids.forEach(bid => types.forEach(t => {
      let u = null;
      if (t === 'full') u = fullImg(core, bid, ym);
      else if (t === 'exp') u = expImg(core, bid, ym);
      else if (t === 'dist') u = distImg(core, bid, ym);
      else if (t === 'pur') u = purImg(core, bid, ym);
      else if (t === 'ret') u = retImg(core, bid, ym);
      else if (t === 'sales') u = salesImg(core, bid, ym, cost);
      else if (t === 'dash') u = dashImg(core, bid, ym, cost);
      if (u) out.push(u);
    }));
    return out;
  }
  function shareNow(app, bids, types, ym) {
    let imgs; try { imgs = buildImages(app, bids, types, ym); } catch (e) { alertDlg('تنبيه', 'حصلت مشكلة في عمل الصورة: ' + e.message); return; }
    if (!imgs.length) { toast('مفيش بيانات للتقرير ده'); return; }
    if (AND && AND.shareImages) { if (!AND.shareImages(imgs.join('|'), 'مشاركة التقرير')) toast('مقدرتش أشارك الصور'); return; }
    imgs.forEach((u, i) => { const a = document.createElement('a'); a.href = u; a.download = 'Cashier-report-' + ym + '-' + (i + 1) + '.png'; document.body.appendChild(a); a.click(); a.remove(); });
    toast(imgs.length + ' صورة اتنزلت');
  }
  App._reportImages = buildImages;
  function shareSheet(app) {
    const core = app.core;
    const brs = app.myBranches(app.realUser && app.core.isBoss(app.realUser) ? app.realUser : app.user);
    const types = REPS.filter(r => app.can(r.perm));
    const st = { step: 1, brs: new Set([app.branchId]), types: new Set(), ym: core.today(app.branchId).slice(0, 7) };
    const cur = st.ym, yms = monthsBetween((Number(cur.slice(0, 4)) - 2) + cur.slice(4), cur);
    const s = sheet('مشاركة تقرير', () => {
      const steps = h('div', { class: 'steps' }, [1, 2, 3].map(i => h('i', { class: i <= st.step ? 'on' : '' })));
      const card = (on, t, sub, fn) => h('div', { class: 'scard' + (on ? ' on' : ''), onclick: () => { vib(8); fn(); s.refresh(); } }, t, sub ? h('small', null, sub) : null);
      if (st.step === 1) return h('div', null, steps, h('div', { class: 'muted', style: { margin: '0 4px 10px' } }, '1. اختار الفروع'),
        h('div', { class: 'scards' }, brs.map(b => card(st.brs.has(b.id), b.name, app.brCode(b.id), () => { st.brs.has(b.id) ? st.brs.delete(b.id) : st.brs.add(b.id); }))),
        h('button', { class: 'btn block mt', onclick: () => { if (!st.brs.size) { toast('اختار فرع'); return; } st.step = 2; s.refresh(); } }, 'التالي'));
      const n = st.brs.size * st.types.size;
      return h('div', null, steps, h('div', { class: 'muted', style: { margin: '0 4px 10px' } }, '2. اختار التقارير'),
        h('div', { class: 'scards' }, types.map(r => card(st.types.has(r.k), r.t, '', () => { st.types.has(r.k) ? st.types.delete(r.k) : st.types.add(r.k); st.step = st.types.size ? 3 : 2; }))),
        h('div', { class: 'muted', style: { margin: '16px 4px 8px' } }, '3. الشهر'),
        mpick(yms, st.ym, v => { st.ym = v; s.refresh(); }),
        h('div', { class: 'g2' }, h('button', { class: 'btn gray', onclick: () => { st.step = 1; s.refresh(); } }, 'رجوع'),
          h('button', { class: 'btn', onclick: () => { if (!st.types.size) { toast('اختار تقرير'); return; } s.close(); setTimeout(() => shareNow(app, [...st.brs], [...st.types], st.ym), 80); } }, 'مشاركة' + (n ? ' (' + n + ' صور)' : ''))));
    });
  }
})(window);
