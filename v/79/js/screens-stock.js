/* Stock, items, purchases, count, transfers */
(function (G) {
  'use strict';
  const fmtJ = v => G.UI.fmtJ(v);
  const App = G.App, CC = G.CashierCore;
  const { h, icon, page, row, listCard, sec, toast, sheet, confirmDlg, alertDlg, prompt, fmt, money, vib, dayLabel, timeStr, dateTime, kv, card, field, inp, select, seg, chips, empty, sw, circle, codeChip, dmy } = G.UI;

  const MOVE_NAMES = { sale: 'بيع', return: 'مرتجع', return_cancel: 'إلغاء مرتجع', return_edit: 'تعديل مرتجع', purchase: 'مشتريات', purchase_cancel: 'إلغاء مشتريات', purchase_edit: 'تعديل مشتريات', adjust: 'تسوية', count: 'جرد', transfer_out: 'تحويل للفرع التاني', transfer_in: 'تحويل من الفرع التاني', cancel: 'إلغاء فاتورة', edit: 'تعديل فاتورة', import: 'رصيد افتتاحي' };

  // ================= STOCK LIST =================
  const pctOf = (cost, final) => { cost = CC.num(cost); final = CC.num(final); return cost > 0 && final > 0 ? Math.round((final - cost) / cost * 100) : null; };
  App.pctOf = pctOf;
  App.screens.stock = function () {
    const app = this, core = this.core, bid = this.branchId;
    if (!this.can('stockView')) return page({ title: 'المخزن', back: true, body: [empty('مش معاك صلاحية', 'lock')] });
    const st = this._stockF || (this._stockF = { t: {} });
    const showCost = this.can('viewCost');
    const items = core.items(bid).slice().sort((a, b) => core.itemSort(a, b));
    // the two cards follow what is filtered, and go back to the whole shop without a filter
    const k1 = h('div', { class: 'l' }), v1 = h('div', { class: 'v' }), k2 = h('div', { class: 'l' }), v2 = h('div', { class: 'v' });
    const cards = R => { const f = R.length !== items.length, x = f ? ' (المفلتر)' : ''; k1.textContent = 'القطع' + x; v1.textContent = fmt(R.reduce((s, i) => s + i.qty, 0)); v2.textContent = '';
      if (showCost) { k2.textContent = f ? 'قيمة البضاعة (المفلتر)' : 'قيمة البضاعة (جملة)'; v2.append(G.UI.fmtB(R.reduce((s, i) => s + i.qty * i.cost, 0))); } else { k2.textContent = 'الأصناف' + x; v2.textContent = fmt(R.length); } };
    const rows = items.map(i => ({ _id: i.id, _cls: App.famCls(i.code), code: i.code, name: i.name, qty: i.qty, price: i.price, final: i.final, cost: i.cost }));
    const cols = [{ k: 'code', t: 'الكود', node: v => codeChip(v) }, { k: 'name', t: 'اسم الصنف', wrap: true }, { k: 'qty', t: 'العدد', num: true, node: v => App.qtyNode(v) }, { k: 'price', t: 'البيع', num: true }, { k: 'final', t: 'النهائي', num: true }];
    if (showCost) cols.push({ k: 'cost', t: 'الجملة', num: true });
    const body = [
      h('div', { class: 'kpis' }, h('div', { class: 'kpi' }, k1, v1), h('div', { class: 'kpi' }, k2, v2)),
      G.UI.dataTable({ columns: cols, rows, state: st.t, page: 100000, sums: false, tight: true, onRows: cards, onRow: r => app.go('item', { id: r._id }) })];
    return page({ title: 'المخزن', back: true, actions: [this.logBtn('stock')], body });
  };

  // ================= ITEM CARD =================
  App.screens.item = function (p) {
    const app = this, core = this.core; const it = core.item(p.id);
    if (!it) return page({ title: 'صنف', back: true, body: [empty('الصنف مش موجود')] });
    const cat = core.cat(it.catId); const showCost = this.can('viewCost');
    const S = core.itemSummary(it.id); const moves = core.itemMoves(it.id).filter(m => app.isOwner() || !core.isOwnRef(m.ref, m.note));
    const sg = n => (n > 0 ? '+' : n < 0 ? '−' : '') + fmt(Math.abs(n));
    const box = (l, v, cls, color) => h('div', { class: 'b ' + (cls || '') }, h('div', { class: 'l' }, l), h('div', { class: 'v', style: color ? { color } : null }, v));
    const body = [
      h('div', { class: 'b2g' }, h('div', { class: 'b nm' }, h('div', { class: 'l' }, it.code + ' — ' + (cat ? cat.name : 'بدون قسم')), h('div', { class: 'v' }, it.name)), box('إجمالي المشتريات', fmt(S.bought))),
      h('div', { class: 'b5' }, box('تحويل لفرع', sg(-S.out), '', 'var(--purple)'), box('المبيعات', sg(-S.sold), '', 'var(--bad)'), box('المرتجعات', sg(S.ret), '', 'var(--ok)'), box('الجرد', sg(S.count), '', '#b37400'), box('الحالية', fmt(it.qty), 'cur')),
      h('div', { class: 'muted center', style: { marginBottom: '12px' } }, h('span', { class: 'eqn' }, fmt(S.bought) + ' − ' + fmt(S.out) + ' − ' + fmt(S.sold) + ' + ' + fmt(S.ret) + (S.count ? (S.count > 0 ? ' + ' : ' − ') + fmt(Math.abs(S.count)) : '') + ' = ' + fmt(it.qty))),
      card([kv('سعر البيع', money(it.price)), kv('النهائي', money(it.final)), showCost ? G.UI.tagp(kv('سعر الجملة', money(it.cost)), 'viewCost') : null, showCost ? kv('نسبة الربح على النهائي', (pctOf(it.cost, it.final) == null ? '—' : pctOf(it.cost, it.final) + '%')) : null,
        kv('آخر بيع', it.lastSale ? dateTime(it.lastSale) : '—')].filter(Boolean))
    ];
    const btns = [];
    if (this.can('items')) btns.push(h('button', { class: 'btn gray', 'data-perm': 'items', onclick: () => app.go('itemEdit', { id: it.id }) }, icon('edit'), 'تعديل'));
    if (this.can('adjust')) btns.push(h('button', { class: 'btn gray', 'data-perm': 'adjust', style: { whiteSpace: 'nowrap', fontSize: '14.5px' }, onclick: () => itemCountSheet(app, it) }, icon('count'), 'جرد الصنف'));
    if (this.can('transfer') && this.db.branches.length > 1) btns.push(h('button', { class: 'btn soft', 'data-perm': 'transfer', onclick: () => transferSheet(app, it) }, icon('swap'), 'تحويل'));
    if (btns.length) body.push(h('div', { class: 'btns' }, btns));
    body.push(sec('كل الحركات'));
    body.push(moves.length ? listCard(moves.slice(0, 300).map(m => row({ icon: m.qty > 0 ? 'plus' : 'minus', color: m.qty > 0 ? 'c-green' : 'c-red', title: (MOVE_NAMES[m.type] || m.type) + (m.note ? ' — ' + m.note : ''), sub: dateTime(m.ts) + ' — ' + app.userName(m.userId), end: (m.qty > 0 ? '+' : '') + m.qty,
      onclick: (m.type === 'sale' || m.type === 'cancel' || m.type === 'edit') && core.invoice(m.ref) ? () => app.go('invoice', { id: m.ref }) : null })))   : empty('مفيش حركات'));
    body.push(app.olderBtn());
    return page({ title: it.code, sub: it.name, back: true, body });
  };

  App.screens.itemEdit = function (p) {
    const app = this, core = this.core; const it = core.item(p.id);
    if (!it) return page({ title: 'تعديل', back: true, body: [empty('الصنف مش موجود')] });
    const st = p._st || (p._st = { code: it.code, name: it.name, catId: it.catId, cost: it.cost, price: it.price, final: it.final });
    const showCost = this.can('viewCost');
    const ok = c => core.canEditCol(app.user, 'items', c);
    const prof = h('div', { class: 'prof' });
    const drawProf = () => { const v = pctOf(st.cost, st.final); prof.className = 'prof' + (v != null && v < 0 ? ' bad' : ''); prof.innerHTML = ''; prof.append(h('span', null, 'نسبة الربح على النهائي'), h('span', null, v == null ? '—' : v + '%')); };
    const f = (k, col, o) => { const e = inp(Object.assign({ value: st[k], oninput: () => { st[k] = e.value; drawProf(); } }, o || {})); e.setAttribute('data-perm', 'items:' + col); if (!ok(col)) { e.disabled = true; e.classList.add('lock'); } return e; };
    const catSel = select([{ v: '', t: 'بدون قسم' }].concat(core.cats(it.branchId).map(c => ({ v: c.id, t: c.name }))), st.catId, v => { st.catId = v; }); if (!ok('cat')) { catSel.disabled = true; catSel.classList.add('lock'); }
    drawProf();
    const body = [card([
      h('div', { class: 'two' }, field('الكود', f('code', 'code')), field('الفئة', catSel)), field('اسم الصنف', f('name', 'name')),
      h('div', { class: showCost ? 'three' : 'two' }, showCost ? field('الجملة', f('cost', 'cost', { num: true })) : null, field('البيع', f('price', 'prices', { num: true })), field('النهائي', f('final', 'prices', { num: true }))),
      showCost ? prof : null]),
      h('div', { class: 'note blue' }, 'العدد بيتظبط من "جرد الصنف" أو الجرد، عشان كل حركة تتسجل.'),
      h('button', { class: 'btn block', onclick: () => { const P0 = App.priceSnap(app); if (app.run(() => core.saveItem(app.user.id, app.branchId, { id: it.id, code: st.code, name: st.name, catId: st.catId, cost: showCost ? st.cost : it.cost, price: st.price, final: st.final }), 'اتحفظ')) { app.back(); App.askStickers(app, P0); } } }, 'حفظ')];
    return page({ title: 'تعديل ' + it.code, back: true, body });
  };

  function itemCountSheet(app, it) {
    let doer = app.user.id;
    const q = inp({ num: true, big: true, ph: 'العدد اللي على الرف' });
    const s = sheet('جرد ' + it.code, () => [h('div', { class: 'muted', style: { margin: '0 6px 10px' } }, it.name + ' — في البرنامج: ' + it.qty),
      field('العدد اللي على الرف', q), field('القائم بالعملية', app.doerSelect(doer, v => { doer = v; })),
      h('div', { class: 'note blue' }, 'الكمية هتتظبط على طول، والجرد هيتسجل في سجل الجرد وسجل تعديلات الجرد.'),
      h('button', { class: 'btn block', onclick: () => { const c = app.run(() => app.core.itemCount(app.user.id, it.id, q.value, doer)); if (c) { const d = c.lines[0].counted - c.lines[0].sys; toast(d ? 'اتظبط: ' + (d > 0 ? '+' : '') + d : 'العدد مظبوط'); s.close(); app.refresh(); } } }, 'تسجيل')]);
    setTimeout(() => q.focus(), 350);
  }
  function transferSheet(app, it) {
    const core = app.core; const others = core.db.branches.filter(b => b.id !== app.branchId);
    const st = { step: others.length === 1 ? 2 : 1, to: others.length === 1 ? others[0].id : '', mode: '', code: it.code, qty: '', cost: it.cost, price: it.price, final: it.final, doer: app.user.id };
    const s = sheet('تحويل ' + it.code, () => {
      const to = core.branch(st.to);
      if (st.step === 1) return [h('div', { class: 'muted', style: { margin: '0 6px 10px' } }, 'هتحوّل على أنهي فرع؟'), listCard(others.map(b => row({ icon: app.brIcon(b), color: 'c-blue', title: b.name, chev: true, onclick: () => { st.to = b.id; st.step = 2; s.refresh(); } })))];
      if (st.step === 2) return [h('div', { class: 'muted', style: { margin: '0 6px 10px' } }, 'الصنف ده موجود في ' + to.name + '؟'),
        h('div', { class: 'g2' }, h('button', { class: 'btn soft', onclick: () => { st.mode = 'old'; st.code = core.itemByCode(st.to, it.code) ? it.code : ''; st.step = 3; s.refresh(); } }, 'موجود'),
          h('button', { class: 'btn gray', onclick: () => { st.mode = 'new'; st.code = core.itemByCode(st.to, it.code) ? core.nextCode(st.to, CC.codeParts(it.code)[0]) : it.code; st.step = 3; s.refresh(); } }, 'لأ، جديد'))];
      const info = h('div');
      const codeIn = inp({ value: st.code, ph: 'الكود في ' + to.name });
      const chk = () => { st.code = CC.normCode(codeIn.value); info.innerHTML = ''; const d = core.itemByCode(st.to, st.code); if (!st.code) return;
        if (st.mode === 'old') info.appendChild(d ? h('div', { class: 'note green' }, d.name + ' — رصيده هناك ' + d.qty + (it.cost > d.cost ? '\nسعر الجملة هناك هيبقى ' + fmtJ(it.cost) + ' (الأعلى)' : '')) : h('div', { class: 'note red' }, 'الكود ده مش موجود في ' + to.name));
        else if (d) info.appendChild(h('div', { class: 'note red' }, 'الكود ده موجود هناك لصنف تاني: ' + d.name)); };
      codeIn.addEventListener('input', chk); setTimeout(chk, 0);
      const qIn = inp({ num: true, value: st.qty, ph: 'العدد', oninput: e => { st.qty = e.target.value; } });
      const out = [h('div', { class: 'muted', style: { margin: '0 6px 10px' } }, (st.mode === 'old' ? 'صنف موجود في ' : 'صنف جديد في ') + to.name + ' — المتاح هنا ' + it.qty),
        h('div', { class: 'two' }, field('الكود', codeIn), field('العدد', qIn)), info];
      if (st.mode === 'new') {
        const prof = h('div', { class: 'prof' }); const dp = () => { const v = pctOf(st.cost, st.final); prof.innerHTML = ''; prof.append(h('span', null, 'نسبة الربح على النهائي'), h('span', null, v == null ? '—' : v + '%')); };
        const pf = k => inp({ num: true, value: st[k], oninput: e => { st[k] = e.target.value; dp(); } }); dp();
        out.push(field('الاسم', h('div', { class: 'inp', style: { display: 'flex', alignItems: 'center' } }, it.name)), h('div', { class: 'three' }, field('الجملة', pf('cost')), field('البيع', pf('price')), field('النهائي', pf('final'))), prof);
      }
      out.push(field('القائم بالعملية', app.doerSelect(st.doer, v => { st.doer = v; })),
        h('div', { class: 'g2' }, h('button', { class: 'btn gray', onclick: () => { st.step = 2; s.refresh(); } }, 'رجوع'),
          h('button', { class: 'btn', onclick: () => { st.code = CC.normCode(codeIn.value); if (app.run(() => core.transfer(app.user.id, app.branchId, st.to, it.id, st.qty, { mode: st.mode, code: st.code, cost: st.cost, price: st.price, final: st.final, doerId: st.doer }), 'التحويل اتسجل')) { s.close(); app.refresh(); } } }, 'تحويل')));
      return out;
    });
  }

  // ================= COUNT (جرد) =================
  const diffNode = d => h('span', { class: 'qn ' + (d > 0 ? 'pos' : d < 0 ? 'neg' : 'ok') }, d === 0 ? 'مظبوطة' : (d > 0 ? '+' + d : String(d)));
  App.diffNode = diffNode;
  const COUNT_ST = { open: 'شغال', done: 'تم انتهاء الجرد', approved: 'اتعتمد', cancelled: 'اتلغى' };
  App.screens.count = function () {
    const app = this, core = this.core, bid = this.branchId;
    if (!this.can('count')) return page({ title: 'جرد', back: true, body: [empty('مش معاك صلاحية', 'lock')] });
    const c = core.openCount(bid);
    const actions = [this.can('countLog') ? G.UI.tagp(circle('list', () => app.go('countLog')), 'countLog') : null, this.can('countEdits') ? G.UI.tagp(circle('clock', () => app.go('countEdits')), 'countEdits') : null].filter(Boolean);
    if (!c) {
      const waiting = this.db.counts.filter(x => x.branchId === bid && x.status === 'done').reverse();
      const body = [h('div', { class: 'note blue' }, 'الجرد مش بيغيّر المخزن. بتكتب العدد اللي على الرف، وبعد "تم انتهاء الجرد" يتحفظ في سجل الجرد. الكميات بتتصلح بس لما حد معاه الصلاحية يدوس "اعتماد الجرد".'),
        h('button', { class: 'btn block', onclick: () => { if (app.run(() => core.startCount(app.user.id, bid))) app.refresh(); } }, icon('plus'), 'جرد جديد')];
      if (waiting.length) { body.push(sec('مستني الاعتماد')); body.push(listCard(waiting.map(x => row({ icon: 'count', color: 'c-orange', title: 'جرد رقم ' + x.no, sub: dmy(x.day) + ' — ' + x.lines.length + ' كود — ' + app.userName(x.doneBy), chev: true, onclick: () => app.go('countView', { id: x.id }) })))); }
      return page({ title: 'جرد', back: true, actions, body });
    }
    const st = this._cntF || (this._cntF = { q: '', cat: '' });
    let items = core.items(bid);
    if (st.cat) items = items.filter(i => i.catId === st.cat);
    if (st.q) { const qc = CC.normCode(st.q); items = items.filter(i => i.code.startsWith(qc) || i.name.includes(st.q)); }
    items.sort((a, b) => core.itemSort(a, b));
    const sumEl = h('div', { class: 'note blue' });
    const drawSum = () => { sumEl.textContent = 'جرد رقم ' + c.no + ' — اتعدّ ' + Object.keys(c.entries).length + ' كود من ' + core.items(bid).length; };
    const searchIn = inp({ ph: 'دوّر بالكود أو الاسم', value: st.q });
    let tmr; searchIn.addEventListener('input', () => { clearTimeout(tmr); tmr = setTimeout(() => { st.q = searchIn.value; app.refresh(); setTimeout(() => { const i = app.stack[app.stack.length - 1].el.querySelector('input'); if (i) i.focus(); }, 50); }, 400); });
    const body = [sumEl, field('القائم بالجرد', app.doerSelect(c.doerId || c.userId, v => core.setCountDoer(c.id, v))), field(null, G.CashierPrint.isPC() ? searchIn : h('div', { class: 'scr' }, searchIn, h('button', { class: 'camb', title: 'جرد بالكاميرا', onclick: () => { vib(8); App.scanCount(app, c); } }, App.Bar.icon('cam', 27)))), chips([{ v: '', t: 'الكل' }].concat(core.cats(bid).map(x => ({ v: x.id, t: x.name }))), st.cat, v => { st.cat = v; app.refresh(); })];
    body.push(listCard(items.map(it => {
      const v = c.entries[it.id];
      const inEl = h('input', { class: 'price-inp', inputmode: 'numeric', value: v != null ? v : '', placeholder: '—' });
      inEl.addEventListener('input', () => { core.setCountEntry(c.id, it.id, inEl.value.replace(/\D/g, '')); drawSum(); });
      inEl.addEventListener('keydown', e => { if (e.key === 'Enter') { const all = [...app.stack[app.stack.length - 1].el.querySelectorAll('.price-inp')]; const n = all[all.indexOf(inEl) + 1]; if (n) n.focus(); } });
      return h('div', { class: 'line' }, codeChip(it.code), h('div', { style: { flex: 1, minWidth: 0, margin: '0 10px' } }, h('div', { class: 'tt', style: { fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, it.name)), inEl);
    })));
    body.push(h('button', { class: 'btn redsoft block mt', onclick: async () => { if (await confirmDlg('إلغاء الجرد', 'هتلغي جرد رقم ' + c.no + ' واللي اتكتب فيه؟', 'إلغاء الجرد', true)) { if (app.run(() => core.cancelCount(app.user.id, c.id), 'اتلغى')) app.refresh(); } } }, 'إلغاء الجرد'));
    body.push(h('div', { style: { height: '80px' } }));
    drawSum();
    const fab = h('button', { class: 'fab nonav', onclick: async () => {
      const n = Object.keys(c.entries).length; if (!n) { toast('مكتبتش أي عدد'); return; }
      if (!await confirmDlg('تم انتهاء الجرد', 'اتعدّ ' + n + ' كود. الجرد هيتحفظ في سجل الجرد، والمخزن مش هيتغير لحد ما يتعتمد.', 'تم')) return;
      const r = app.run(() => core.finishCount(app.user.id, c.id)); if (r) { app._cntF = null; app.replace('countView', { id: r.id }); }
    } }, icon('check'), 'تم انتهاء الجرد');
    return page({ title: 'جرد رقم ' + c.no, back: true, actions, body, fab });
  };
  function countSummary(app, c) {
    const S = c.summary, v = app.core.countVerdict(c), cost = app.can('viewCost');
    const dcell = (a, b, isMoney) => { const d = CC.r2(b - a); return h('td', { class: 'n' }, h('span', { class: 'qn ' + (d > 0 ? 'pos' : d < 0 ? 'neg' : 'ok') }, (d > 0 ? '+' : '') + fmt(d))); };
    const tr = (l, k) => h('tr', null, h('td', null, l), h('td', { class: 'n' }, fmt(S.before[k])), h('td', { class: 'n' }, fmt(S.after[k])), dcell(S.before[k], S.after[k]));
    const tbl = h('div', { class: 'tbl-wrap' }, h('table', { class: 'dt' }, h('tr', null, ['', 'قبل الاعتماد', 'بعد الاعتماد', 'الفرق'].map(t => h('th', null, t))),
      tr('إجمالي القطع', 'pieces'), cost ? tr('قيمة البضاعة (جملة)', 'value') : null, cost ? tr('رأس مال المحل', 'capital') : null));
    let txt, cls;
    if (v.k === 'ok') { txt = 'مظبوط: القطع ورأس المال زي ما هما'; cls = 'green'; }
    else if (v.k === 'mix') { txt = 'لخبطة أعداد بس: إجمالي القطع زي ما هو، بس فيه أكواد زادت وأكواد نقصت' + (cost ? (v.dv ? ' — واللخبطة دي غيّرت رأس المال بـ ' + (v.dv > 0 ? '+' : '') + fmt(v.dv) + ' ج' : ' — ومغيّرتش رأس المال') : ''); cls = ''; }
    else { txt = (v.k === 'short' ? 'فيه قطع ناقصة: ' : 'فيه قطع زيادة: ') + Math.abs(v.dp) + ' قطعة' + (cost ? ' بقيمة ' + fmt(Math.abs(v.dv)) + ' ج' : ''); cls = 'red'; }
    return [tbl, h('div', { class: 'note ' + cls }, txt), catsTable(app, c)];
  }
  // pieces and wholesale value of every category, before and after the count
  function countCats(app, c) {
    const S = c.summary, A = S && S.before.cats, B = S && S.after.cats; if (!A || !B) return [];
    const L = Object.keys(Object.assign({}, A, B)).map(k => { const a = A[k] || { p: 0, v: 0 }, b = B[k] || { p: 0, v: 0 }; const cat = app.core.cat(k); return { n: (cat && cat.name) || (B[k] || A[k]).n, p0: a.p, p1: b.p, v0: a.v, v1: b.v }; });
    return L.filter(x => (c.single ? x.p0 !== x.p1 || x.v0 !== x.v1 : x.p0 || x.p1)).sort((a, b) => b.p1 - a.p1);
  }
  function catsTable(app, c) {
    const L = countCats(app, c), cost = app.can('viewCost'); if (!L.length) return null;
    const d = (a, b) => (a === b ? { class: 'n' } : { class: 'n ' + (b > a ? 't-ok' : 't-bad'), style: { fontWeight: 700 } });
    return h('div', { class: 'tbl-wrap cats' }, h('table', { class: 'dt' }, h('tr', null, ['الفئة', 'القطع قبل', 'القطع بعد'].concat(cost ? ['الجملة قبل', 'الجملة بعد'] : []).map(t => h('th', null, t))),
      L.map(x => h('tr', null, [h('td', null, x.n), h('td', { class: 'n' }, fmt(x.p0)), h('td', d(x.p0, x.p1), fmt(x.p1))].concat(cost ? [h('td', { class: 'n' }, fmt(x.v0)), h('td', d(x.v0, x.v1), fmt(x.v1))] : [])))));
  }
  function shareCount(app, c) {
    const I = G.ReportImg, S = c.summary, cost = app.can('viewCost'), L = countCats(app, c);
    const rows = [{ l: 'القطع قبل الجرد', v: I.fmt(S.before.pieces) }, { l: 'القطع بعد الجرد', v: I.fmt(S.after.pieces), big: 1 }].concat(cost ? [{ l: 'قيمة البضاعة قبل (جملة)', v: I.fmtJ(S.before.value) }, { l: 'قيمة البضاعة بعد (جملة)', v: I.fmtJ(S.after.value), big: 1 }] : []);
    const blocks = [{ rows }]; if (L.length) blocks.push({ h: 'بالفئات', table: { head: ['الفئة', 'القطع قبل', 'القطع بعد'].concat(cost ? ['الجملة قبل', 'الجملة بعد'] : []), rows: L.map(x => [x.n, I.fmt(x.p0), I.fmt(x.p1)].concat(cost ? [I.fmt(x.v0), I.fmt(x.v1)] : [])) } });
    let u; try { u = I.doc({ title: 'جرد رقم ' + c.no + ' — ' + app.core.branch(c.branchId).name, sub: dateTime(c.approvedAt), blocks }); } catch (e) { alertDlg('تنبيه', 'مقدرتش أعمل الصورة: ' + e.message); return; }
    const A = G.Android; if (A && A.shareImages) { if (!A.shareImages(u, 'مشاركة الجرد')) toast('مقدرتش أشارك'); return; }
    const a = document.createElement('a'); a.href = u; a.download = 'Cashier-count-' + c.no + '.png'; document.body.appendChild(a); a.click(); a.remove(); toast('الصورة اتنزلت');
  }
  function countDone(app, c) { const s = sheet('الجرد اتعتمد — رقم ' + c.no, () => [countSummary(app, c), h('div', { class: 'g2 mt' }, h('button', { class: 'btn gray', onclick: () => shareCount(app, c) }, icon('share'), 'مشاركة'), h('button', { class: 'btn', onclick: () => s.close() }, 'تمام'))]); }
  function changesTable(app, c) {
    if (!c.changes.length) return h('div', { class: 'muted center', style: { padding: '10px' } }, 'مفيش أكواد اتعدلت');
    const cost = app.can('viewCost');
    return h('div', { class: 'tbl-wrap' }, h('table', { class: 'dt' }, h('tr', null, ['الكود', 'الصنف', 'كان', 'بقى', 'الفرق'].concat(cost ? ['قيمة الفرق'] : []).map(t => h('th', null, t))),
      c.changes.slice().sort((a, b) => app.core.codeSort(a.code, b.code, c.branchId)).map(x => h('tr', { class: App.famCls(x.code) }, [h('td', null, codeChip(x.code)), h('td', null, x.name), h('td', { class: 'n' }, x.from), h('td', { class: 'n' }, x.to), h('td', { class: 'n' }, diffNode(x.diff))].concat(cost ? [h('td', { class: 'n' }, fmtJ(x.value))] : [])))));
  }
  App.screens.countView = function (p) {
    const app = this, core = this.core, c = this.db.counts.find(x => x.id === p.id);
    if (!c) return page({ title: 'جرد', back: true, body: [empty('مش موجود')] });
    const body = [card([kv('الحالة', (c.single ? 'جرد صنف — ' : '') + (COUNT_ST[c.status] || c.status)), kv('القائم بالجرد', app.userName(c.doerId || c.userId)), kv('الحساب الذي تم منه الجرد', app.userName(c.userId) + ' — ' + dateTime(c.ts)), c.doneAt ? kv('خلّصه', app.userName(c.doneBy) + ' — ' + dateTime(c.doneAt)) : null, c.approvedAt ? kv('اعتمده', app.userName(c.approvedBy) + ' — ' + dateTime(c.approvedAt)) : null, kv('اتعدّ', c.lines.length + ' كود')].filter(Boolean))];
    if (c.status === 'done' && this.can('countApprove')) body.push(h('button', { class: 'btn block', 'data-perm': 'countApprove', onclick: async () => {
      const off = c.lines.filter(l => l.counted !== l.sys).length;
      if (!await confirmDlg('اعتماد الجرد', off ? 'هيتصلح ' + off + ' كود في المخزن حسب العدد اللي على الرف.' : 'كل الأكواد مظبوطة، مفيش حاجة هتتغير.', 'اعتماد')) return;
      if (app.run(() => core.approveCount(app.user.id, c.id), 'الجرد اتعتمد')) { app.refresh(); countDone(app, c); }
    } }, icon('check'), 'اعتماد الجرد'));
    if (c.status === 'approved') { body.push(sec('الملخص')); body.push(countSummary(app, c)); body.push(h('button', { class: 'btn gray block', onclick: () => shareCount(app, c) }, icon('share'), 'مشاركة (صورة)')); body.push(sec('الأكواد اللي اتعدلت')); body.push(changesTable(app, c)); }
    if (c.lines.length) {
      body.push(sec('الجرد'));
      body.push(h('div', { class: 'tbl-wrap' }, h('table', { class: 'dt' }, h('tr', null, ['الكود', 'الصنف', 'في المحل', 'في البرنامج', 'الفرق'].map(t => h('th', null, t))),
        c.lines.map(l => h('tr', { class: App.famCls(l.code) }, h('td', null, codeChip(l.code)), h('td', null, l.name), h('td', { class: 'n' }, l.counted), h('td', { class: 'n' }, l.sys), h('td', { class: 'n' }, diffNode(l.counted - l.sys)))))));
    }
    return page({ title: 'جرد رقم ' + c.no, sub: dmy(c.day), back: true, body });
  };
  App.screens.countLog = function () {
    const app = this, bid = this.branchId;
    if (!this.can('countLog')) return page({ title: 'سجل الجرد', back: true });
    const st = this._cntL || (this._cntL = { t: {} });
    const rows = [];
    this.db.counts.filter(c => c.branchId === bid && (c.status === 'done' || c.status === 'approved')).slice().reverse().forEach(c => c.lines.forEach(l => rows.push({ _id: c.id, _cls: App.famCls(l.code), no: c.no, day: dmy(c.day), code: l.code, name: l.name, shop: l.counted, sys: l.sys, diff: l.counted - l.sys, st: (c.single ? 'جرد صنف — ' : '') + COUNT_ST[c.status], doer: app.userName(c.doerId || c.userId), by: app.userName(c.userId) })));
    rows.forEach(r => { r._cls = ''; });
    const cols = [{ k: 'no', t: 'رقم الجرد', num: true, fmt: v => String(v) }, { k: 'day', t: 'التاريخ' }, { k: 'code', t: 'الكود', node: v => codeChip(v) }, { k: 'name', t: 'الصنف' }, { k: 'shop', t: 'في المحل', num: true, money: false, sum: true }, { k: 'sys', t: 'في البرنامج', num: true, money: false, sum: true },
      { k: 'diff', t: 'الفرق', num: true, sum: true, node: v => diffNode(v), fmt: v => v === 0 ? 'مظبوطة' : (v > 0 ? '+' + v : String(v)) }, { k: 'st', t: 'الحالة' }, { k: 'doer', t: 'القائم بالجرد' }, { k: 'by', t: 'الحساب الذي تم منه الجرد' }];
    return page({ title: 'سجل الجرد', back: true, body: [G.UI.dataTable({ columns: cols, rows, state: st.t, onRows: App.logTint, tight: true, frame: true, onRow: r => app.go('countView', { id: r._id }) }), this.olderBtn()] });
  };
  App.screens.countEdits = function () {
    const app = this, bid = this.branchId;
    if (!this.can('countEdits')) return page({ title: 'سجل تعديلات الجرد', back: true });
    const list = this.db.counts.filter(c => c.branchId === bid && c.status === 'approved').slice().reverse();
    const body = list.length ? list.map(c => h('div', { class: 'ent' }, h('div', { class: 'top' }, h('span', { class: 'who' }, 'جرد رقم ' + c.no), h('span', { class: 'tag2 b' }, 'اتعتمد')),
      h('div', { class: 'when', style: { margin: '0 0 8px' } }, 'اعتمده ' + app.userName(c.approvedBy) + ' — ' + dateTime(c.approvedAt)),
      c.summary ? countSummary(app, c) : null, changesTable(app, c))) : [empty('مفيش جرد اتعتمد لسه', 'count')];
    body.push(this.olderBtn());
    return page({ title: 'سجل تعديلات الجرد', back: true, body });
  };

  // ================= PURCHASES =================
  App.screens.purchases = function () { return App.screens.purchasesLog.call(this); };
  const KIND = { buy: 'شراء', transfer_in: 'تحويل وارد', transfer_out: 'تحويل صادر' };
  App.screens.purchasesLog = function () {
    const app = this, core = this.core, bid = this.branchId;
    if (!this.can('purchasesLog')) return page({ title: 'سجل المشتريات', back: true, body: [empty('مش معاك صلاحية', 'lock')] });
    const st = this._purL || (this._purL = { range: 'month', t: {} });
    const [from, to] = App.rangeOf(core, bid, st.range);
    const cost = this.can('viewCost');
    const rows = [];
    this.db.purchases.filter(x => x.branchId === bid && x.day >= from && x.day <= to).slice().sort((a, b) => b.ts - a.ts).forEach(x => x.lines.forEach(l => rows.push({
      _id: x.id, _cls: x.status !== 'ok' ? 'cancel' : (x.kind === 'transfer_out' ? 'ret' : App.famCls(l.code)), code: l.code, name: l.name, qty: l.qty, sup: l.supplier || x.supplier || '', cost: l.cost, final: l.final, pct: pctOf(l.cost, l.final),
      kind: KIND[x.kind || 'buy'], day: dmy(x.day), time: timeStr(x.ts), no: x.no, doer: app.userName(x.doerId || x.userId), by: app.userName(x.userId) })));
    rows.forEach((r, i) => { r.sn = i + 1; if (r._cls !== 'cancel') r._cls = r._cls === 'ret' ? 'ret' : ''; });
    let cols = [{ k: 'sn', t: 'م', num: true, fmt: v => String(v) }, { k: 'code', t: 'الكود', node: v => codeChip(v) }, { k: 'name', t: 'اسم الصنف' }, { k: 'qty', t: 'العدد', num: true, sum: true, node: v => App.qtyNode(v) }, { k: 'sup', t: 'التاجر' }];
    if (cost) cols.push({ k: 'cost', t: 'سعر الجملة', num: true });
    cols.push({ k: 'final', t: 'النهائي', num: true });
    if (cost) cols.push({ k: 'pct', t: 'نسبة الربح', num: true, fmt: v => v == null ? '—' : v + '%' });
    cols = cols.concat([{ k: 'kind', t: 'النوع' }, { k: 'day', t: 'التاريخ' }, { k: 'time', t: 'الوقت' }, { k: 'no', t: 'رقم الفاتورة', num: true, fmt: v => String(v) }, { k: 'doer', t: 'القائم بالعملية' }, { k: 'by', t: 'الحساب الذي تم منه الشراء' }]);
    const body = [App.rangeChips(app, st), G.UI.dataTable({ columns: cols, rows, state: st.t, onRows: App.logTint, tight: true, frame: true, onRow: r => app.go('purchaseView', { id: r._id }) })];
    return page({ title: 'سجل المشتريات', back: true, actions: [this.logBtn('purchases')], body });
  };
  // photos of the supplier's invoice: x = saved purchase (or null while making a new one)
  function imgBox(app, list, x) {
    const core = app.core; const canAdd = !x || (x.status === 'ok' && (app.can('purEdit') || app.can('purchase')));
    const wrap = h('div', { class: 'mbig', 'data-perm': x ? 'purEdit' : null });
    const draw = () => {
      wrap.innerHTML = ''; const L = x ? (x.images || []) : list;
      wrap.appendChild(h('h4', null, 'صورة فاتورة التاجر' + (L.length ? ' (' + L.length + ')' : '')));
      wrap.appendChild(h('div', { class: 'thumbs' }, L.map((src, i) => h('div', { class: 'thumb', onclick: () => G.UI.viewImage(src) }, G.UI.lazyImg(src),
        canAdd ? h('button', { class: 'tx', onclick: async e => { e.stopPropagation(); if (!await confirmDlg('مسح الصورة', 'هتمسح الصورة دي؟', 'مسح', true)) return; if (x) { if (app.run(() => core.purchaseImages(app.user.id, x.id, null, i))) draw(); } else { list.splice(i, 1); draw(); } } }, '✕') : null))));
      if (canAdd && L.length < 10) wrap.appendChild(h('button', { class: 'btn soft block', onclick: () => G.UI.pickImages(imgs => { if (x) { if (app.run(() => core.purchaseImages(app.user.id, x.id, imgs), 'الصورة اتحفظت')) draw(); } else { imgs.forEach(u => list.push(u)); draw(); } }) }, '📎 إرفاق صورة الفاتورة'));
      if (!L.length && !canAdd) wrap.appendChild(h('div', { class: 'muted center', style: { padding: '8px' } }, 'مفيش صور'));
    };
    draw(); return wrap;
  }
  App.screens.purchaseView = function (p) {
    const app = this, core = this.core, x = this.db.purchases.find(r => r.id === p.id); if (!x) return page({ title: 'مشتريات', back: true });
    const cost = this.can('viewCost'); const isBuy = (x.kind || 'buy') === 'buy';
    const paid = x.paid || { [x.source || 'safe']: x.total };
    const body = [card([kv('النوع', KIND[x.kind || 'buy']), kv('رقم', x.no), kv('الوقت', dateTime(x.ts)), kv('القائم بالعملية', app.userName(x.doerId || x.userId)), kv('الحساب الذي تم منه الشراء', app.userName(x.userId)),
      isBuy && cost ? kv('من خزنة الفرع', money(paid.safe || 0)) : null, isBuy && cost ? kv('من الدرج', money(paid.drawer || 0)) : null, isBuy && cost ? kv('الإجمالي', money(x.total), 'total') : null].filter(Boolean)),
      h('div', { class: 'tbl-wrap' }, h('table', { class: 'dt' }, h('tr', null, ['الكود', 'الصنف', 'العدد', 'التاجر'].concat(cost ? ['الجملة'] : []).concat(['البيع', 'النهائي']).concat(cost ? ['نسبة الربح'] : []).map(t => h('th', null, t))),
        x.lines.map(l => h('tr', { class: App.famCls(l.code) }, [h('td', null, codeChip(l.code)), h('td', null, l.name), h('td', { class: 'n' }, App.qtyNode(l.qty)), h('td', null, l.supplier || x.supplier || '—')].concat(cost ? [h('td', { class: 'n' }, fmtJ(l.cost))] : []).concat([h('td', { class: 'n' }, fmtJ(l.price)), h('td', { class: 'n' }, fmtJ(l.final))]).concat(cost ? [h('td', { class: 'n' }, (pctOf(l.cost, l.final) == null ? '—' : pctOf(l.cost, l.final) + '%'))] : [])))))];
    if (isBuy) body.push(imgBox(app, x.images || [], x));
    if (x.status !== 'ok') body.unshift(h('div', { class: 'note red' }, 'الفاتورة دي ملغية'));
    if (!isBuy) body.unshift(h('div', { class: 'note blue' }, x.kind === 'transfer_in' ? 'بضاعة جاية من ' + x.supplier + ' (من غير فلوس)' : 'بضاعة رايحة لـ ' + x.supplier + ' (من غير فلوس)'));
    const lock = isBuy && x.status === 'ok' ? app.lockNote(x) : null; if (lock) body.unshift(lock);
    if (isBuy && x.status === 'ok' && !lock && core.canEdit(this.user, 'purEdit')) {
      body.push(h('button', { class: 'btn gray block mt', onclick: () => purchaseEditSheet(app, x) }, icon('edit'), 'تعديل الفاتورة'));
      body.push(h('button', { class: 'btn redsoft block mt', onclick: async () => { if (await confirmDlg('إلغاء المشتريات', 'هيتشال العدد ده من المخزن والفلوس ترجع، وأسعار الأكواد ترجع زي ما كانت قبل الفاتورة دي.', 'إلغاء الفاتورة', true)) { const P0 = App.priceSnap(app); if (await app.runMoney(box => core.cancelPurchase(x.id, app.user.id, box), 'اتلغت')) { app.refresh(); App.askStickers(app, P0); } } } }, 'إلغاء الفاتورة'));
    }
    return page({ title: (isBuy ? 'مشتريات ' : KIND[x.kind] + ' ') + x.no, back: true, body });
  };
  function purchaseEditSheet(app, x) {
    const core = app.core, ok = c => core.canEditCol(app.user, 'purEdit', c), cost = app.can('viewCost');
    const L = x.lines.map(l => ({ qty: l.qty, name: l.name, supplier: l.supplier || '', cost: l.cost, price: l.price, final: l.final }));
    let doer = x.doerId || x.userId, ts = x.ts;
    const lk = (e, c) => { e.setAttribute('data-perm', 'purEdit:' + c); if (!ok(c)) { e.disabled = true; e.classList.add('lock'); } return e; };
    // a code's prices change only from its newest purchase
    const newer = x.lines.map(l => { const lp = core.lastPurchase(l.itemId); return lp && lp !== x ? lp.no : 0; });
    const s = sheet('تعديل مشتريات ' + x.no, () => [
      newer.some(Boolean) ? h('div', { class: 'note blue' }, 'أسعار ' + x.lines.filter((l, i) => newer[i]).map(l => l.code + ' (فاتورة ' + newer[x.lines.indexOf(l)] + ')').join('، ') + ' بتتعدل من أحدث فاتورة مشتريات ليها.') : null,
      h('div', { class: 'tbl-wrap' }, h('table', { class: 'pt' }, h('tr', null, ['#', 'الكود', 'اسم الصنف', 'العدد', 'التاجر'].concat(cost ? ['الجملة'] : []).concat(['البيع', 'النهائي']).map(t => h('th', null, t))),
        x.lines.map((l, i) => { const n = L[i]; const inn = (k, c, cls, numb) => { const e = lk(h('input', { class: cls, value: n[k], inputmode: numb ? 'decimal' : null, oninput: e => { n[k] = e.target.value; } }), c); if (c === 'prices' && newer[i]) { e.disabled = true; e.classList.add('lock'); } return e; };
          const sb = h('button', { class: 'supb', onclick: () => supplierSheet(app, n.supplier, v => { n.supplier = v; sb.firstChild.textContent = v || 'اختار'; }) }, h('span', null, n.supplier || 'اختار'), '▾'); lk(sb, 'supplier');
          return h('tr', null, h('td', null, i + 1), h('td', null, codeChip(l.code)), h('td', null, inn('name', 'name', 'w150')), h('td', null, inn('qty', 'qty', 'w60', 1)), h('td', null, sb), cost ? h('td', null, inn('cost', 'prices', 'w70', 1)) : null, h('td', null, inn('price', 'prices', 'w70', 1)), h('td', null, inn('final', 'prices', 'w70', 1))); }))),
      field('القائم بالعملية', lk(app.doerSelect(doer, v => { doer = v; }), 'doer')),
      field('التاريخ والوقت', lk(h('input', { class: 'inp', type: 'datetime-local', value: CC.cairoInput(x.ts), onchange: e => { ts = CC.cairoToTs(e.target.value) || ts; } }), 'date')),
      h('button', { class: 'btn block', onclick: async () => { const P0 = App.priceSnap(app); if (await app.runMoney(box => core.editPurchase(x.id, app.user.id, { lines: L.map(n => cost ? n : Object.assign({}, n, { cost: undefined })), doerId: doer, ts, box }), 'اتعدلت')) { s.close(); app.refresh(); App.askStickers(app, P0); } } }, 'حفظ التعديل')]);
  }
  function supplierSheet(app, cur, pick) {
    const s = sheet('اختار التاجر', () => {
      const box = h('div', { class: 'dd', style: { maxHeight: 'none', boxShadow: 'none', margin: 0, background: 'var(--card2)' } });
      app.core.suppliers().forEach(t => box.appendChild(h('div', { class: 'it' + (t.name === cur ? ' on' : ''), onclick: () => { vib(8); s.close(); pick(t.name); } }, h('span', null, t.name))));
      box.appendChild(h('div', { class: 'it add', onclick: async () => { const n = await prompt('تاجر جديد', 'اسم التاجر', { ok: 'إضافة' }); if (n === null || !n.trim()) return;
        const sim = await app.similarAsk(app.db.suppliers, n, 'التاجر'); if (!sim) return;
        const t = sim.k === 'same' ? app.core.reviveSupplier(sim.m.id) : app.run(() => app.core.addSupplier(app.user.id, n, true)); if (t) { s.close(); pick(t.name); toast('اتضاف ' + t.name); } } }, '＋ إضافة تاجر جديد'));
      return box;
    });
  }
  App.supplierSheet = supplierSheet;

  App.screens.purchaseNew = function (p) {
    const app = this, core = this.core, bid = this.branchId;
    if (!this.can('purchase')) return page({ title: 'مشتريات', back: true, body: [empty('مش معاك صلاحية', 'lock')] });
    const cash = this.can('cashManage'), cost = true;
    const nl = prev => ({ kind: '', catId: '', code: '', name: '', qty: '', supplier: prev ? prev.supplier : '', cost: '', price: '', final: '' });
    const st = p._st || (p._st = { source: cash ? 'safe' : 'drawer', other: '', doer: this.user.id, lines: [nl()] });
    const totEl = h('div');
    const drawTot = () => {
      const t = CC.r2(st.lines.reduce((s, l) => s + (l.kind ? CC.num(l.qty) * CC.num(l.cost) : 0), 0));
      const o = Math.min(t, Math.max(0, CC.num(st.other)));
      const nm = { safe: 'من خزنة الفرع', drawer: 'من الدرج' }; const ot = st.source === 'safe' ? 'drawer' : 'safe';
      totEl.innerHTML = ''; totEl.append(h('div', { class: 'tot big' }, h('span', null, 'إجمالي الفاتورة'), h('b', null, fmt(t) + ' ج')), h('div', { class: 'tot' }, h('span', { class: 'muted' }, nm[st.source]), h('b', null, fmt(t - o) + ' ج')), h('div', { class: 'tot' }, h('span', { class: 'muted' }, nm[ot]), h('b', null, fmt(o) + ' ج')));
    };
    const tbody = h('tbody');
    const taken = ex => st.lines.filter(x => x !== ex && x.kind === 'new').map(x => x.code);
    const ensure = () => { const last = st.lines[st.lines.length - 1]; if (last.kind) { st.lines.push(nl(last)); drawRows(); } };
    function rowEl(l, i) {
      const tg = h('div', { class: 'tg' }, [['old', 'قديم'], ['new', 'جديد']].map(([k, t]) => h('span', { class: l.kind === k ? 'on' : '', onclick: () => {
        if (l.kind === k) return; vib(8); l.kind = k; if (!l.supplier && i > 0) l.supplier = st.lines[i - 1].supplier; l.code = ''; l.name = ''; l.catId = ''; if (k === 'old') { l.cost = ''; l.price = ''; l.final = ''; } drawRows(); ensure(); drawTot();
        setTimeout(() => { const r = tbody.children[i]; const e = r && r.querySelector(k === 'old' ? 'input' : 'select'); if (e) e.focus(); }, 40);
      } }, t)));
      const del = h('button', { class: 'ib', style: { width: '34px', height: '34px' }, onclick: () => { st.lines.splice(i, 1); if (!st.lines.length) st.lines.push(nl()); drawRows(); ensure(); drawTot(); } }, icon('x'));
      if (!l.kind) return h('tr', null, h('td', null, i + 1), h('td', null, tg), h('td', { colspan: 9, class: 'muted' }, 'اختار قديم ولا جديد'));
      const prof = h('td', { class: 'pr' });
      const dp = () => { const v = pctOf(l.cost, l.final); prof.textContent = v == null ? '—' : v + '%'; prof.style.color = v != null && v < 0 ? 'var(--bad)' : ''; };
      const mk = (k, cls, numb) => { const e = h('input', { class: cls, value: l[k], inputmode: numb ? 'decimal' : null, autocomplete: 'off' }); e.addEventListener('input', () => { l[k] = e.value; dp(); drawTot(); }); return e; };
      const nameIn = mk('name', 'w150'), qIn = mk('qty', 'w60', 1), cIn = mk('cost', 'w70', 1), pIn = mk('price', 'w70', 1), fIn = mk('final', 'w70', 1);
      let codeCell;
      if (l.kind === 'old') {
        const cIn0 = mk('code', 'w80'); cIn0.setAttribute('autocapitalize', 'characters');
        const look = () => { l.code = CC.normCode(cIn0.value); cIn0.value = l.code; const it = core.itemByCode(bid, l.code); cIn0.classList.toggle('bad', !!l.code && !it);
          if (it) { l.name = it.name; nameIn.value = it.name; ['cost', 'price', 'final'].forEach(k => { if (!l[k]) { l[k] = it[k]; ({ cost: cIn, price: pIn, final: fIn })[k].value = it[k]; } }); } dp(); drawTot(); };
        cIn0.addEventListener('change', look); cIn0.addEventListener('keydown', e => { if (e.key === 'Enter') { look(); qIn.focus(); } });
        codeCell = cIn0;
      } else {
        const sel = h('select', { class: 'w80', style: { width: '96px' } }, h('option', { value: '' }, 'الفئة'), core.cats(bid).filter(c => c.prefix).map(c => { const o = h('option', { value: c.id }, c.name); if (c.id === l.catId) o.selected = true; return o; }));
        const cIn0 = mk('code', 'w70'); cIn0.addEventListener('change', () => { l.code = CC.normCode(cIn0.value); cIn0.value = l.code; cIn0.classList.toggle('bad', !!core.itemByCode(bid, l.code)); });
        sel.addEventListener('change', () => { l.catId = sel.value; const c = core.cat(l.catId); if (c) { l.code = core.nextCode(bid, c.prefix, taken(l)); cIn0.value = l.code; cIn0.classList.remove('bad'); nameIn.focus(); } });
        codeCell = h('div', { style: { display: 'flex', gap: '4px' } }, sel, cIn0);
      }
      const sb = h('button', { class: 'supb' + (l.supplier ? '' : ' empty'), onclick: () => supplierSheet(app, l.supplier, v => { const old = l.supplier; l.supplier = v; sb.classList.remove('empty'); sb.firstChild.textContent = v; st.lines.slice(i + 1).forEach(x => { if (!x.kind || !x.supplier || x.supplier === old) x.supplier = v; }); drawRows(); }) }, h('span', null, l.supplier || 'التاجر'), '▾');
      dp();
      return h('tr', null, h('td', null, i + 1), h('td', null, tg), h('td', null, codeCell), h('td', null, nameIn), h('td', null, qIn), h('td', null, sb), h('td', null, cIn), h('td', null, pIn), h('td', null, fIn), prof, h('td', null, del));
    }
    function drawRows() { tbody.innerHTML = ''; st.lines.forEach((l, i) => tbody.appendChild(rowEl(l, i))); }
    drawRows(); drawTot();
    const ot = () => st.source === 'safe' ? 'الدرج' : 'خزنة الفرع';
    const otherIn = h('input', { inputmode: 'decimal', value: st.other, placeholder: '0', oninput: e => { st.other = e.target.value; drawTot(); } });
    const otherLbl = h('span', null, 'ومبلغ من ' + ot());
    const top = card([cash ? seg([{ v: 'safe', t: 'من خزنة الفرع' }, { v: 'drawer', t: 'من الدرج' }], st.source, v => { st.source = v; otherLbl.textContent = 'ومبلغ من ' + ot(); drawTot(); }) : h('div', { class: 'muted' }, 'الفلوس هتطلع من الدرج'),
      cash ? h('div', { class: 'sub2' }, otherLbl, otherIn) : null,
      h('div', { style: { marginTop: '12px' } }, field('القائم بالعملية', app.doerSelect(st.doer, v => { st.doer = v; }))),
      G.XLSX && !core.firstMonth(bid) ? h('button', { class: 'btn soft block', style: { marginTop: '10px' }, onclick: () => App.importStockSheet(app, st, () => { st.lines.push(nl(st.lines[st.lines.length - 1])); drawRows(); drawTot(); }) }, '📥 استيراد البضاعة من شيت الإكسل') : null]);
    const body = [top,
      h('div', { class: 'tbl-wrap' }, h('table', { class: 'pt' }, h('thead', null, h('tr', null, ['#', 'قديم/جديد', 'الكود', 'اسم الصنف', 'العدد', 'التاجر', 'الجملة', 'البيع', 'النهائي', 'الربح', ''].map(t => h('th', null, t)))), tbody)),
      card([totEl], 'mt'), imgBox(app, st.images || (st.images = []), null),
      h('div', { class: 'g2 pbt' }, h('button', { class: 'btn', onclick: () => savePur(false) }, 'حفظ الفاتورة'), h('button', { class: 'btn soft', onclick: () => savePur(true) }, App.Bar.icon('bc', 19), 'حفظ وطباعة الباركود'))];
    let saving = false;
    async function savePur(print) { if (saving) return; saving = true; try { await savePur0(print); } finally { saving = false; } }
    async function savePur0(print) {
        const lines = st.lines.filter(l => l.kind && (l.code || l.qty));
        if (!lines.length) { toast('ضيف صنف'); return; }
        const tot = lines.reduce((s2, l) => s2 + CC.num(l.qty) * CC.num(l.cost), 0);
        const o = Math.min(tot, Math.max(0, CC.num(st.other))); const ot2 = st.source === 'safe' ? 'drawer' : 'safe';
        const bal = core.balance(bid, st.source), bal2 = core.balance(bid, ot2);
        if ((tot - o > bal || o > bal2) && !await confirmDlg('الفلوس مش كفاية', 'خزنة الفرع فيها ' + fmtJ(core.balance(bid, 'safe')) + ' والدرج فيه ' + fmtJ(core.balance(bid, 'drawer')) + '.\nالرصيد هيبقى بالسالب. تكمل؟', 'كمّل')) return;
        const P0 = App.priceSnap(app); const rec = app.run(() => core.createPurchase({ branchId: bid, userId: app.user.id, doerId: st.doer, source: st.source, other: o, lines, images: st.images || [] }));
        if (!rec) return;
        const n = core.db.notes.filter(x => x.src === 'فاتورة مشتريات ' + rec.no);
        if (n.length) await alertDlg('ملاحظة تغيير الأسعار', n.map(x => x.code + ': ' + x.oldCost + ' ← ' + x.newCost + ' على ' + x.qty + ' قطعة = ' + (x.diff >= 0 ? 'زيادة' : 'نقص') + ' ' + fmtJ(Math.abs(x.diff))).join('\n') + '\n\nاتسجلت في شاشة الملاحظات');
        toast('فاتورة المشتريات اتسجلت'); p._st = null; app.replace('purchaseView', { id: rec.id });
        if (!print) App.askStickers(app, P0); if (print) setTimeout(() => App.purchaseBar(app, rec, P0), 400); // a double tap must not close it
    }
    return page({ title: 'فاتورة مشتريات', back: true, actions: [this.can('purchasesLog') ? G.UI.tagp(circle('list', () => app.go('purchasesLog')), 'purchasesLog') : null], body });
  };


  // ================= STOCK FROM EXCEL (old sheet: "مشتريات" + its stock column "مخزن") =================
  App.stockFromXlsx = function (core, bid, X) {
    const nz = v => String(v == null ? '' : v).replace(/\s+/g, ' ').trim();
    const findHead = rows => { for (let i = 0; i < Math.min(rows.length, 15); i++) { const r = rows[i].map(nz); if (r.includes('الكود') && r.some(x => x.includes('سعر الجملة'))) return i; } return -1; };
    let rows = null, hi = -1;
    const order = ['مشتريات'].concat(X.names.filter(n => n !== 'مشتريات'));
    for (const n of order) { const r = X.sheet(n); if (!r) continue; const k = findHead(r); if (k >= 0) { rows = r; hi = k; break; } }
    if (!rows) throw new Error('مش لاقي شيت فيه "الكود" و"سعر الجملة"');
    const H = rows[hi].map(nz); const at = f => H.findIndex(f);
    const cCode = H.indexOf('الكود'), cName = at(x => x === 'الصنف' || x === 'اسم الصنف'), cSup = at(x => x.includes('التاجر')), cCost = at(x => x.includes('سعر الجملة'));
    const cPrice = at(x => /سعر (ال)?مبيع|سعر البيع/.test(x)), cFinal = at(x => /[اأ]قل سعر|السعر النهائي/.test(x));
    // stock count: "مخزن" column (with its own code column on its left); else sheet "الاكواد" column "العدد"
    const stock = {}; let haveStock = false;
    const cM = H.indexOf('مخزن');
    if (cM >= 0) { let cc = -1; for (let i = cM - 1; i >= 0; i--) if (H[i] === 'الكود') { cc = i; break; }
      if (cc >= 0) { haveStock = true; for (let i = hi + 1; i < rows.length; i++) { const c = CC.normCode(nz(rows[i][cc])); if (c && typeof rows[i][cM] === 'number') stock[c] = rows[i][cM]; } } }
    if (!haveStock) { const r = X.sheet('الاكواد'); if (r) { const k = r.findIndex(x => x.map(nz).includes('الكود')); if (k >= 0) { const h2 = r[k].map(nz), a = h2.indexOf('الكود'), q = h2.indexOf('العدد'); if (q >= 0) { haveStock = true; for (let i = k + 1; i < r.length; i++) { const c = CC.normCode(nz(r[i][a])); if (c && typeof r[i][q] === 'number') stock[c] = r[i][q]; } } } } }
    if (!haveStock) throw new Error('مش لاقي عمود العدد اللي في المخزن');
    if (cCost < 0 || cPrice < 0) throw new Error('مش لاقي عمود سعر الجملة أو سعر البيع');
    const by = {};
    for (let i = hi + 1; i < rows.length; i++) { const r = rows[i]; const code = CC.normCode(nz(r[cCode])); if (!code) continue; by[code] = r; }
    const lines = [], zero = [], probs = [];
    Object.keys(by).forEach(code => {
      const r = by[code]; const q = Math.round(CC.num(stock[code]));
      if (!q) { zero.push({ code, q }); return; }
      const name = nz(r[cName]) || code, cost = CC.r2(CC.num(r[cCost])), price = CC.r2(CC.num(r[cPrice]));
      let final = cFinal >= 0 ? CC.r2(CC.num(r[cFinal])) : 0; if (!(final > 0)) final = price;
      const cat = core.catForCode(code, bid);
      let why = '';
      if (core.itemByCode(bid, code)) why = 'موجود في البرنامج قبل كده';
      else if (!cat) why = 'مفيش فئة لأول حرف من الكود';
      else if (!(cost > 0)) why = 'سعر الجملة مش مكتوب';
      else if (!(price > 0)) why = 'سعر البيع مش مكتوب';
      else if (final > price) why = 'النهائي أكبر من سعر البيع';
      if (why) { probs.push(code + ': ' + why); return; }
      lines.push({ kind: 'new', catId: cat.id, code, name, qty: String(q), supplier: cSup >= 0 ? nz(r[cSup]) : '', cost: String(cost), price: String(price), final: String(final) });
    });
    return { lines, zero, probs, pieces: lines.reduce((a, l) => a + (+l.qty), 0), value: CC.r2(lines.reduce((a, l) => a + l.qty * l.cost, 0)) };
  };
  App.importStockSheet = function (app, st, done) {
    const inp0 = h('input', { type: 'file', accept: '*/*', style: { display: 'none' } }); document.body.appendChild(inp0);
    inp0.addEventListener('change', async () => {
      const f = inp0.files && inp0.files[0]; inp0.remove(); if (!f) return;
      let R; try { const X = G.XLSX.read(await f.arrayBuffer()); R = App.stockFromXlsx(app.core, app.branchId, X); } catch (e) { alertDlg('مقدرتش أقرا الملف', String(e.message || e)); return; }
      if (!R.lines.length) { alertDlg('مفيش أصناف', 'مفيش ولا صنف عدده مش صفر' + (R.probs.length ? '\n\n' + R.probs.slice(0, 30).join('\n') : '')); return; }
      let msg = R.lines.length + ' كود — ' + R.pieces + ' قطعة — بضاعة بالجملة ' + fmtJ(R.value) + '\n\nهيتحطوا في الفاتورة دي، راجعهم وبعدين دوس حفظ.';
      const neg = R.lines.filter(x => Number(x.qty) < 0);
      if (neg.length) msg += '\n\nبالسالب (هيتنقلوا بعددهم): ' + neg.map(x => x.code + ' ناقص ' + (-Number(x.qty))).join('، ');
      if (R.zero.length) msg += '\n\nمش هيتنقلوا لأن عددهم صفر: ' + R.zero.length + ' كود';
      if (R.probs.length) msg += '\n\nفيهم مشكلة ومش هيتنقلوا (ضيفهم بإيدك):\n' + R.probs.slice(0, 40).join('\n') + (R.probs.length > 40 ? '\n... و' + (R.probs.length - 40) + ' كمان' : '');
      if (!await confirmDlg('استيراد البضاعة', msg, 'حطهم في الفاتورة')) return;
      st.lines = st.lines.filter(l => l.kind && (l.code || l.qty)).concat(R.lines); done();
    });
    inp0.click();
  };

  // ================= REVALUATION NOTES =================
  App.screens.notes = function () {
    const list = this.db.notes.filter(n => n.branchId === this.branchId).slice().reverse(), src = n => (n.src && (this.isOwner() || !this.core.isOwnRef('', n.src)) ? ' — ' + n.src : '');
    const ym = this.core.today(this.branchId).slice(0, 7);
    const monthTot = list.filter(n => n.day.startsWith(ym)).reduce((s, n) => s + n.diff, 0);
    const body = [h('div', { class: 'note' }, 'لما سعر الجملة لصنف يتغير، القطع القديمة بتاخد السعر الجديد، فقيمة المخزن بتزيد أو تقل من غير بيع. الملاحظات دي عشان تبقى عارفها وانت بتقفل الشهر.'),
      h('div', { class: 'kpis' }, h('div', { class: 'kpi' }, h('div', { class: 'l' }, 'فرق الشهر ده'), h('div', { class: 'v ' + (monthTot >= 0 ? 't-ok' : 't-bad') }, G.UI.fmtB(monthTot))), h('div', { class: 'kpi' }, h('div', { class: 'l' }, 'عدد الملاحظات'), h('div', { class: 'v' }, list.length)))];
    body.push(list.length ? listCard(list.map(n => row({ icon: 'note', color: n.diff >= 0 ? 'c-green' : 'c-red', title: n.code + ' — ' + n.name, sub: (n.oldCost == null ? Math.abs(n.qty) + ' قطعة متباعة بجملة ' + fmt(n.back) + ' ' + (n.qty < 0 ? 'خرجت' : 'رجعت') + ' والجملة ' + fmt(n.newCost) : 'كان فيه ' + n.qty + ' قطعة: ' + fmt(n.oldCost) + ' ← ' + fmt(n.newCost)) + ' — ' + dayLabel(n.day) + src(n), end: (n.diff >= 0 ? '+' : '') + fmt(n.diff) }))) : empty('مفيش ملاحظات', 'note')); body.push(this.olderBtn());
    return page({ title: 'ملاحظات تغيير الأسعار', back: true, body });
  };

  App.MOVE_NAMES = MOVE_NAMES;
})(window);
