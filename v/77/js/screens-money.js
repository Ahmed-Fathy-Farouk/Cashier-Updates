/* Expenses, cash, closing, targets, customers, reports, month close, founding */
(function (G) {
  'use strict';
  const fmtJ = v => G.UI.fmtJ(v);
  const App = G.App, CC = G.CashierCore;
  const { h, icon, page, row, listCard, sec, toast, sheet, confirmDlg, alertDlg, prompt, fmt, money, vib, dayLabel, timeStr, dateTime, monthLabel, kv, card, field, inp, select, seg, chips, empty, sw, bars, hbar, countUp, circle, longPress, codeChip, dmy } = G.UI;

  // ================= EXPENSES (tab) =================
  function catCombo(app, f, onChange) {
    const core = app.core, bid = app.branchId, owner = app.can('expCats');
    let open = false, delMode = null;
    const wrap = h('div');
    const input = h('input', { placeholder: 'اكتب أو اختار البند', value: (core.db.expenseCats.find(c => c.id === f.catId) || {}).name || '' });
    const arrow = h('button', null, '▾');
    const combo = h('div', { class: 'combo' }, input, arrow);
    const dd = h('div');
    const draw = () => {
      const o = dd.querySelector('.dd'), top = o ? o.scrollTop : 0; // the list stays where it was
      dd.innerHTML = ''; combo.classList.toggle('open', open); arrow.textContent = open ? '▴' : '▾';
      if (!open) return;
      const cats = core.smartOrder(bid, 'exp', core.allowedExpenseCats(app.user, bid));
      const boss = core.isMain(app.realUser || app.user);
      const q = input.value.trim();
      const exact = cats.find(c => c.name === q);
      const list = cats.filter(c => !q || exact || c.name.includes(q));
      const box = h('div', { class: 'dd' });
      list.forEach(c => {
        const it = h('div', { class: 'it' + (c.id === f.catId ? ' on' : ''), 'data-id': c.id, onclick: () => { if (delMode === c.id) { delMode = null; draw(); return; } f.catId = c.id; input.value = c.name; open = false; vib(8); draw(); onChange && onChange(); } },
          h('span', null, c.name), boss && !q && list.length > 1 && delMode !== c.id ? G.UI.sortHandle() : null,
          delMode === c.id ? h('button', { class: 'x', onclick: async e => { e.stopPropagation(); const w = core.db.expenseCats.some(x => x.id !== c.id && x.name === c.name && x.active !== false) ? await app.askBranches('مسح "' + c.name + '"', 'تمسحه من كل الفروع ولا من الفرع ده بس؟\nالمصاريف القديمة اللي عليه هتفضل زي ما هي.') : 'one'; if (w && (w === 'all' || await confirmDlg('مسح البند', 'هتمسح "' + c.name + '" من البنود؟\nالمصاريف القديمة اللي عليه هتفضل زي ما هي.', 'امسح', true))) { if (app.run(() => core.deleteExpenseCat(app.user.id, c.id, w === 'all'), 'البند اتمسح')) { if (f.catId === c.id) { f.catId = ''; input.value = ''; } delMode = null; draw(); } } } }, '✕') : null);
        if (owner) longPress(it, () => { delMode = c.id; draw(); });
        box.appendChild(it);
      });
      if (!list.length) box.appendChild(h('div', { class: 'it', style: { color: 'var(--sub)' } }, 'مفيش بند بالاسم ده'));
      if (owner) box.appendChild(h('div', { class: 'it add', 'data-perm': 'expCats', onclick: async () => {
        const n = await prompt('بند جديد', 'اسم البند', { value: q && !exact ? q : '', ok: 'إضافة' }); if (n === null) return;
        if (!n.trim()) return;
        const sim = await app.similarAsk(core.db.expenseCats.filter(x => x.branchId === bid), n, 'البند'); if (!sim) return;
        let c;
        if (sim.k === 'same' && sim.m.active !== false) c = sim.m;
        else { const w = await app.askBranches('بند جديد: ' + (sim.k === 'same' ? sim.m.name : n.trim()), 'يتضاف في كل الفروع ولا في الفرع ده بس؟'); if (!w) return;
          c = sim.k === 'same' && w === 'one' ? core.reviveExpenseCat(app.user.id, sim.m.id) : app.run(() => w === 'all' ? core.saveExpenseCatAll(app.user.id, bid, sim.k === 'same' ? sim.m.name : n) : core.saveExpenseCat(app.user.id, bid, { name: n })); }
        if (c) { f.catId = c.id; input.value = c.name; open = false; draw(); toast('البند اتضاف'); }
      } }, '＋ إضافة بند جديد'));
      dd.appendChild(box); box.scrollTop = top;
      if (boss && !q) G.UI.sortable(box, '.it[data-id]', ord => { app.run(() => core.setOrder((app.realUser || app.user).id, bid, 'exp', ord.map(r => r.dataset.id))); draw(); });
      if (owner) dd.appendChild(h('div', { class: 'muted', style: { margin: '-4px 6px 10px' } }, 'دوس كتير على أي بند عشان تمسحه'));
    };
    input.addEventListener('focus', () => { open = true; draw(); });
    input.addEventListener('input', () => { f.catId = ''; const c = core.allowedExpenseCats(app.user, bid).find(x => x.name === input.value.trim()); if (c) f.catId = c.id; open = true; draw(); });
    arrow.addEventListener('click', () => { open = !open; if (open && f.catId) { const keep = input.value; input.value = ''; draw(); input.value = keep; } else draw(); });
    wrap.append(combo, dd);
    return wrap;
  }
  App.catCombo = catCombo;
  App.screens.expenses = function () {
    const app = this, core = this.core, bid = this.branchId;
    const root = this.stack.length === 1;
    const owner = this.can('expSafe');
    const f = this._expForm || (this._expForm = { catId: '', box: 'drawer', asset: false, assetName: '', doer: this.user.id });
    const canAsset = this.can('expAsset');
    const amt = h('input', { class: 'inp big', inputmode: 'decimal', placeholder: '0' });
    amt.value = f.amt || ''; amt.addEventListener('input', () => { f.amt = amt.value; });
    const assetName = inp({ ph: 'اسم الأصل (مثلًا: تكييف، 20 شماعة)', value: f.assetName, oninput: () => { f.assetName = assetName.value; } });
    const assetWrap = h('div', { class: f.asset ? '' : 'hidden' }, field(null, assetName));
    const save = () => {
      if (!f.catId) { toast('اختار البند'); return; }
      const e = app.run(() => core.addExpense({ branchId: bid, userId: app.user.id, catId: f.catId, amount: (f.neg ? -1 : 1) * Math.abs(CC.num(amt.value)), box: owner ? f.box : 'drawer', asset: canAsset && f.asset, assetName: f.assetName, doerId: f.doer }));
      if (!e) return;
      toast('اتسجل: ' + e.catName + ' — ' + fmt(e.amount) + ' ج');
      this._expForm = { catId: '', box: 'drawer', asset: false, assetName: '', doer: f.doer, neg: false };
      app.refresh();
    };
    amt.addEventListener('keydown', e => { if (e.key === 'Enter') save(); });
    const today = core.today(bid);
    const mine = this.can('cashView') ? null : this.user.id;
    const todays = this.db.expenses.filter(e => e.branchId === bid && e.day === today && (!mine || e.userId === mine)).reverse();
    const okTot = todays.filter(e => e.status === 'ok').reduce((a, e) => a + e.amount, 0);
    const head = [h('div', { class: 'bp' + (app.brHasLogo(bid) ? ' lg' : ''), style: { height: '50px' } }, app.brMark(bid)),
      h('div', { class: 'tp', style: { height: '50px', flexDirection: 'row', justifyContent: 'space-between', background: 'linear-gradient(135deg,#ffad33,#f08c00)', color: '#fff', padding: '0 14px' } }, h('span', { style: { fontSize: '13px', fontWeight: 600 } }, 'مصاريف النهارده'), h('b', { style: { fontSize: '18px' } }, fmt(okTot) + ' ج')),
      app.can('expLog') ? G.UI.tagp(circle('list', () => app.go('expensesLog')), 'expLog') : h('div', { style: { width: '50px' } })];
    const form = card([
      h('div', { class: 'lbl' }, 'البند'), catCombo(app, f),
      h('div', { class: 'lbl', style: { marginTop: '10px' } }, 'التكلفة'), h('div', { style: { display: 'flex', gap: '8px', alignItems: 'stretch' } }, h('div', { style: { flex: 1 } }, amt),
        h('button', { class: 'btn ' + (f.neg ? 'red' : 'gray'), style: { width: '92px', flex: '0 0 auto', fontSize: '13px', padding: '0 6px' }, onclick: () => { f.neg = !f.neg; vib(8); app.refresh(); } }, f.neg ? 'سالب (−)' : 'سالب؟')),
      f.neg ? h('div', { class: 'note red', style: { marginTop: '8px' } }, 'مصروف بالسالب: المبلغ هيرجع للدرج (أو الخزنة) وهيتخصم من مصاريف الشهر.') : null,
      owner ? h('div', { style: { marginTop: '12px' }, 'data-perm': 'expSafe' }, field('من', seg([{ v: 'drawer', t: 'الدرج' }, { v: 'safe', t: 'خزنة الفرع' }], f.box, v => { f.box = v; }))) : null,
      h('div', { style: { marginTop: '10px' } }, field('القائم بالعملية', app.doerSelect(f.doer, v => { f.doer = v; }))),
      canAsset ? h('div', { class: 'card', 'data-perm': 'expAsset', style: { background: 'var(--card2)', boxShadow: 'none', padding: 0 } }, row({ icon: 'founding', color: 'c-blue', title: 'أصل ثابت', sub: 'يتسجل في قايمة الأصول الثابتة بس', right: sw(f.asset, v => { f.asset = v; assetWrap.classList.toggle('hidden', !v); }) })) : null,
      canAsset ? assetWrap : null,
      h('button', { class: 'btn block', style: { marginTop: '12px' }, onclick: save }, icon('check'), 'حفظ المصروف')]);
    const body = [form];
    if (todays.length) {
      body.push(sec('مصاريف النهارده'));
      const canEd = core.canEdit(this.user, 'expEdit');
      body.push(h('div', { class: 'tbl-wrap' }, h('table', { class: 'dt' }, h('tr', null, ['البند', 'التكلفة', 'الوقت', 'القائم بالعملية', 'الحساب الذي تم منه المصروف'].concat(owner ? ['من'] : []).map(t => h('th', null, t))),
        todays.filter(e => e.status !== 'moved').map(e => h('tr', { class: (e.status !== 'ok' ? 'cancel' : '') + (e.status === 'ok' && canEd ? ' tr-tap' : ''), onclick: e.status === 'ok' && canEd ? () => App.expenseEditSheet(app, e) : null },
          [h('td', null, e.catName + (e.asset ? ' (أصل)' : '')), h('td', { class: 'n' }, fmtJ(e.amount)), h('td', null, timeStr(e.ts)), h('td', null, app.userName(e.doerId || e.userId)), h('td', null, app.userName(e.userId))].concat(owner ? [h('td', null, e.box === 'safe' ? 'الخزنة' : 'الدرج')] : []))))));
    }
    return page({ head, back: !root, nav: root, body });
  };
  App.expenseEditSheet = function (app, e) {
    const LK = app.lockNote(e); if (LK) { alertDlg('الشهر اتقفل', LK.textContent); return; }
    const core = app.core, ok = c => core.canEditCol(app.user, 'expEdit', c), owner = app.can('expSafe');
    const lk = (el, c) => { el.setAttribute('data-perm', 'expEdit:' + c); if (!ok(c)) { el.classList.add('lock'); if ('disabled' in el) el.disabled = true; } return el; };
    const f = { catId: e.catId, doer: e.doerId || e.userId, box: e.box, asset: !!e.asset, assetName: e.assetName || '', ts: e.ts };
    const amt = lk(inp({ num: true, big: true, value: e.amount }), 'amount');
    const s = sheet('تعديل مصروف', () => [h('div', { class: 'muted', style: { margin: '0 6px 10px' } }, 'الحساب الذي تم منه المصروف: ' + app.userName(e.userId)),
      h('div', { class: 'lbl' }, 'البند'), lk(catCombo(app, f), 'cat'), h('div', { class: 'lbl', style: { marginTop: '10px' } }, 'التكلفة'), amt,
      h('div', { style: { marginTop: '10px' } }, field('القائم بالعملية', lk(app.doerSelect(f.doer, v => { f.doer = v; }), 'doer'))),
      owner ? field('من', seg([{ v: 'drawer', t: 'الدرج' }, { v: 'safe', t: 'خزنة الفرع' }], f.box, v => { f.box = v; })) : null,
      app.can('expAsset') ? lk(h('div', { class: 'card', style: { background: 'var(--card2)', boxShadow: 'none', padding: 0 } }, row({ icon: 'founding', color: 'c-blue', title: 'أصل ثابت', right: sw(f.asset, v => { f.asset = v; }) })), 'asset') : null,
      app.can('expAsset') ? lk(inp({ value: f.assetName, ph: 'اسم الأصل', oninput: ev => { f.assetName = ev.target.value; } }), 'asset') : null,
      field('التاريخ والوقت', lk(h('input', { class: 'inp', type: 'datetime-local', value: CC.cairoInput(e.ts), onchange: ev => { f.ts = CC.cairoToTs(ev.target.value) || f.ts; } }), 'date')),
      h('button', { class: 'btn block mt', onclick: async () => { if (await app.runMoney(cashBox => core.editExpense(e.id, app.user.id, { catId: f.catId || e.catId, amount: amt.value, doerId: f.doer, box: owner ? f.box : undefined, asset: app.can('expAsset') ? f.asset : undefined, assetName: app.can('expAsset') ? f.assetName : undefined, ts: f.ts, cashBox }), 'اتعدل')) { s.close(); app.refresh(); } } }, 'حفظ التعديل'),
      h('button', { class: 'btn redsoft block mt', onclick: async () => { if (await confirmDlg('إلغاء المصروف', e.catName + ' — ' + fmt(e.amount) + ' ج', 'إلغاء المصروف', true)) { if (await app.runMoney(box => core.cancelExpense(e.id, app.user.id, box), 'اتلغى')) { s.close(); app.refresh(); } } } }, 'إلغاء المصروف')]);
  };
  // a cost one branch paid for the other: it goes there with the day it was paid (owners only)
  App.moveExpense = async function (app, e) {
    const core = app.core, oth = app.db.branches.filter(b => b.id !== e.branchId), from = core.branch(e.branchId); let to = oth[0]; if (!to) return;
    if (oth.length > 1) { const v = await G.UI.choiceDlg('تحويل مصروف', e.catName + ' — ' + fmt(e.amount) + ' ج. يتحوّل لأنهي فرع؟', oth.map(b => ({ v: b.id, t: b.name }))); if (!v) return; to = core.branch(v); }
    const no = core.canMoveExpense(app.user, e, to.id); if (no) { alertDlg('تحويل مصروف', no); return; }
    const box = e.box === 'safe' || core._past(e) ? 'خزنة' : 'درج', neg = e.amount < 0, a = fmt(Math.abs(e.amount));
    if (!await confirmDlg('تحويل مصروف لـ' + to.name, e.catName + ' — ' + fmt(e.amount) + ' ج — ' + app.userName(e.doerId || e.userId) + ' — ' + dayLabel(e.day) + '\n\nهيتشال من ' + from.name + ' ويتحسب على ' + to.name + ' بنفس التاريخ.\n' + box + ' ' + from.name + (neg ? ' هتقل ' : ' هتزيد ') + a + ' ج، و' + box + ' ' + to.name + (neg ? ' هتزيد ' : ' هتقل ') + a + ' ج.', 'حوّل')) return;
    if (app.run(() => core.transferExpense(app.user.id, e.id, to.id), 'اتحوّل لـ' + to.name)) app.refresh();
  };
  App.screens.expensesLog = function () {
    const app = this, core = this.core, bid = this.branchId; const owner = this.can('expSafe');
    if (!this.can('expLog')) return page({ title: 'سجل المصاريف', back: true, body: [empty('مش معاك صلاحية', 'lock')] });
    const st = this._expL || (this._expL = { range: 'month', t: {} });
    const [from, to] = App.rangeOf(core, bid, st.range);
    const mine = this.can('cashView') ? null : this.user.id;
    const bn = id => (core.branch(id) || {}).name || ''; const mvOn = this.isOwner() && !this.permEdit && this.db.branches.length > 1;
    const rows = this.db.expenses.filter(e => e.branchId === bid && e.day >= from && e.day <= to && (!mine || e.userId === mine)).slice().reverse()
      .map(e => ({ _e: e, _cls: e.status !== 'ok' ? 'cancel' : '', day: dmy(e.day), time: timeStr(e.ts), cat: e.catName, amount: e.status === 'ok' ? e.amount : 0, doer: app.userName(e.doerId || e.userId), by: app.userName(e.userId), box: e.box === 'safe' ? 'الخزنة' : 'الدرج', asset: e.asset ? (e.assetName || 'أصل ثابت') : '', mv: e.status === 'moved' ? 'اتحوّل لـ' + bn(e.movedTo) : e.from ? 'جه من ' + bn(e.fromBranch) : '' }));
    App.dayTint(rows, 'day');
    let cols = [{ k: 'day', t: 'التاريخ' }, { k: 'time', t: 'الوقت' }, { k: 'cat', t: 'البند' }, { k: 'amount', t: 'التكلفة', num: true, sum: true }, { k: 'doer', t: 'القائم بالعملية' }, { k: 'by', t: 'الحساب الذي تم منه المصروف' }];
    if (owner) cols = cols.concat([{ k: 'box', t: 'من' }, { k: 'asset', t: 'أصل ثابت' }]);
    if (mvOn) cols.splice(3, 0, { k: 'mv', t: 'تحويل لفرع', node: (v, r) => h('span', { class: 'mvx' }, r._e.status === 'ok' ? h('button', { class: 'mvb', title: 'تحويل المصروف لفرع تاني', onclick: ev => { ev.stopPropagation(); vib(8); App.moveExpense(app, r._e); } }, icon('swap')) : null, v) });
    const canEd = core.canEdit(this.user, 'expEdit');
    const body = [App.rangeChips(app, st), G.UI.dataTable({ columns: cols, rows, state: st.t, onRow: canEd ? r => { if (r._e.status === 'ok') App.expenseEditSheet(app, r._e); } : null })];
    return page({ title: 'سجل المصاريف', back: true, actions: [this.logBtn('expenses')], body });
  };

  // ================= CASH =================
  App.screens.cash = function () {
    const app = this, core = this.core;
    if (!this.can('cashView')) return page({ title: 'الخزنة', back: true, body: [empty('مش معاك صلاحية', 'lock')] });
    const brs = this.myBranches(this.realUser && this.core.isBoss(this.realUser) ? this.realUser : this.user);
    const st = this._cashF || (this._cashF = { bid: this.branchId, box: 'safe', limit: 80 });
    if (!brs.some(b => b.id === st.bid)) st.bid = this.branchId;
    const NAMES = { sale: 'بيع', exchange_sale: 'بيع استبدال', return: 'مرتجع', expense: 'مصروف', expense_cancel: 'إلغاء مصروف', purchase: 'مشتريات', purchase_cancel: 'إلغاء مشتريات', cancel: 'إلغاء فاتورة', edit: 'تعديل فاتورة', closing: 'تقفيل', closing_diff: 'فرق تقفيل', deposit: 'إيداع', withdraw: 'سحب', move: 'تحويل', distribution: 'توزيع أرباح', opening: 'الفلوس اللي في الإيد أول ما بدأنا', capital_in: 'زيادة رأس مال', capital_out: 'سحب رأس مال' };
    const listWrap = h('div'), lblEl = h('div', { class: 'muted', style: { margin: '6px 6px 8px', fontWeight: 700 } });
    const cards = [];
    const drawList = () => {
      const br = core.branch(st.bid);
      lblEl.textContent = 'حركة ' + (st.box === 'safe' ? 'خزنة ' : 'درج ') + br.name;
      cards.forEach(c => c.el.classList.toggle('on', c.bid === st.bid && c.box === st.box));
      const list = app.db.cash.filter(c => c.branchId === st.bid && c.box === st.box && (app.isOwner() || !core.isOwnRef(c.ref, c.note))).slice().reverse();
      const nodes = [];
      if (list.length) nodes.push(listCard(list.slice(0, st.limit).map(c => row({ icon: c.amount >= 0 ? 'plus' : 'minus', color: c.amount >= 0 ? 'c-green' : 'c-red', title: (NAMES[c.type] || c.type) + (c.note ? ' — ' + c.note : ''), sub: dateTime(c.ts) + ' — ' + (c.doerId && c.doerId !== c.userId ? app.userName(c.doerId) + ' (سجّلها ' + app.userName(c.userId) + ')' : app.userName(c.userId)), end: (c.amount > 0 ? '+' : '') + fmtJ(c.amount), endCls: c.amount >= 0 ? 't-ok' : 't-bad' }))));
      else nodes.push(empty('مفيش حركة لسه', 'money'));
      if (list.length > st.limit) nodes.push(h('button', { class: 'btn gray block', onclick: () => { st.limit += 150; drawList(); } }, 'عرض المزيد')); else if (app.db._miss) nodes.push(app.olderBtn());
      listWrap.classList.remove('swapin'); void listWrap.offsetWidth; listWrap.classList.add('swapin');
      listWrap.innerHTML = ''; nodes.forEach(n => listWrap.appendChild(n));
    };
    const kcard = (b, box) => {
      const v = core.balance(b.id, box); const vEl = h('b', null, '0'); setTimeout(() => countUp(vEl, v, G.UI.fmtB), 80);
      const el = h('div', { class: 'ck ' + (box === 'safe' ? 'safe' : 'drw'), onclick: () => { if (st.bid === b.id && st.box === box) return; vib(8); st.bid = b.id; st.box = box; st.limit = 80; drawList(); } },
        h('small', null, (box === 'safe' ? 'خزنة ' : 'درج ') + b.name), vEl, h('i', null, 'دوس تشوف الحركة'));
      cards.push({ el, bid: b.id, box }); return el;
    };
    const body = [
      h('div', { class: 'muted', style: { margin: '2px 6px 8px', fontWeight: 700 } }, 'الخزنة (الفلوس اللي معاك برا المحل)'),
      h('div', { class: 'ckg' }, brs.map(b => kcard(b, 'safe'))),
      h('div', { class: 'muted', style: { margin: '4px 6px 8px', fontWeight: 700 } }, 'الدرج (فلوس النهارده اللي لسه في المحل)'),
      h('div', { class: 'ckg' }, brs.map(b => kcard(b, 'drawer'))),
      lblEl, listWrap];
    drawList();
    return page({ title: 'الخزنة', back: true, actions: [this.logBtn('cash')], body });
  };
  function cashSheet(app, kind, title) {
    let box = 'safe', doer = app.user.id;
    const amt = inp({ num: true, big: true, ph: 'المبلغ' }); const note = inp({ ph: 'ملاحظة' });
    const s = sheet(title, () => [
      (kind === 'deposit' || kind === 'withdraw') ? field('في', seg([{ v: 'safe', t: 'خزنة الفرع' }, { v: 'drawer', t: 'الدرج' }], box, v => { box = v; })) : null,
      kind === 'deposit' ? h('div', { class: 'note blue' }, 'الإيداع زي رصيد البداية أو فلوس دخلت المحل من برة') : null,
      field(null, amt), field(null, note), field('القائم بالعملية', app.doerSelect(doer, v => { doer = v; })),
      h('button', { class: 'btn block', onclick: () => { if (app.run(() => app.core.cashOp(app.user.id, app.branchId, kind, amt.value, note.value, box, doer), 'اتسجل')) { s.close(); app.refresh(); } } }, 'تسجيل')]);
  }

  // ================= CLOSING =================
  function summaryCard(app, s) { return App.dayCard(s); }
  function summaryText(app, s, extra) {
    const L = ['تقفيل ' + app.br().name + ' — ' + dayLabel(s.day), 'المبيعات: ' + fmtJ(s.sales), 'المرتجعات: ' + fmtJ(s.returns), 'المصاريف: ' + fmtJ(s.expenses), 'الإيراد: ' + fmtJ(s.revenue), 'فودافون كاش: ' + fmtJ(s.voda), 'النقدي: ' + fmtJ(s.cashNet), 'عدد القطع: ' + s.pieces + (s.excluded ? ' (شراب/بادي ' + s.excluded + ')' : ''), '— البائعين —'];
    Object.values(s.sellers).forEach(x => L.push(x.name + ': ' + x.eligible + ' قطعة | تارجت ' + fmtJ(x.net)));
    if (Object.keys(s.expByCat).length) { L.push('— المصاريف —'); Object.keys(s.expByCat).forEach(k => L.push(k + ': ' + fmtJ(s.expByCat[k]))); }
    if (extra) L.push(extra);
    return L.join('\n');
  }
  function sellersCard(app, s) {
    const list = Object.values(s.sellers);
    if (!list.length) return null;
    return listCard(list.map(x => row({ icon: 'user', color: 'c-purple', title: x.name, sub: x.eligible + ' قطعة' + (x.ded ? ' — خصم مرتجع ' + fmtJ(x.ded) : ''), end: fmtJ(x.net), endSub: 'تارجت' })));
  }
  App.screens.closing = function () {
    const app = this, core = this.core, bid = this.branchId;
    if (!this.can('closingDays')) return page({ title: 'تقفيلات الأيام', back: true, body: [empty('مش معاك صلاحية', 'lock')] });
    const day = core.today(bid); const s = core.daySummary(bid, day);
    const body = [h('div', { class: 'note blue' }, 'اليوم بيتقفل لوحده مع بداية اليوم الجديد (حسب مواعيد الفرع)، والفلوس اللي في الدرج بتتحسب إنها اتنقلت لصاحب المحل في خزنة الفرع.'),
      sec('النهارده — ' + dayLabel(day)), summaryCard(app, s)];
    if (this.can('cashView')) body.push(card([kv('المفروض في الدرج دلوقتي', money(core.balance(bid, 'drawer')), 'total')]));
    body.push(App.dayExtra(s));
    body.push(h('div', { class: 'btns' }, h('button', { class: 'btn gray', onclick: () => App.shareDay(app, s, bid) }, icon('share'), 'مشاركة'), h('button', { class: 'btn gray', onclick: () => app.go('dayReport', {}) }, icon('calendar'), 'أي يوم تاني')));
    const prev = this.db.closings.filter(c => c.branchId === bid).slice(-60).reverse();
    if (prev.length) { body.push(sec('الأيام اللي اتقفلت')); body.push(listCard(prev.map(c => row({ icon: 'lock', color: 'c-green', title: dayLabel(c.day), sub: (c.now ? 'اتعدّل بعد التقفيل — ' : '') + 'مبيعات ' + (fmtJ((c.now || c.summary).sales) || '0 ج') + ' — فودافون ' + (fmtJ((c.now || c.summary).voda) || '0 ج') + (c.auto ? ' — تلقائي' : ''), end: fmtJ(c.transferred || 0), endSub: 'اتنقل لك', onclick: () => app.go('closingView', { id: c.id }) })))); }
    return page({ title: 'تقفيلات الأيام', back: true, actions: [this.logBtn('cash')], body });
  };
  function shareText(t) { if (G.Android && G.Android.shareText) G.Android.shareText(t); else { try { navigator.clipboard.writeText(t); } catch (e) { } toast('اتنسخ'); } }
  App.screens.closingView = function (p) {
    const app = this, c = this.db.closings.find(x => x.id === p.id); if (!c) return page({ title: 'تقفيل', back: true });
    const lastInv = this.db.invoices.filter(i => i.branchId === c.branchId && i.day === c.day && i.status === 'ok' && !i.own).sort((a, b) => b.ts - a.ts)[0];
    const body = [card([kv('اليوم', dayLabel(c.day)), kv('اتقفل', c.auto ? 'أوتوماتيك' : app.userName(c.userId)), kv('وقت التقفيل', dateTime(c.ts)),
      c.auto ? kv('الحساب الذي تم منه التقفيل', c.byId ? app.userName(c.byId) : '—') : null,
      kv('آخر بائع في اليوم', lastInv ? lastInv.sellerName + ' — ' + timeStr(lastInv.ts) : '—'),
      c.auto ? null : kv('الفعلي', money(c.counted)), kv('اتنقل للخزنة', money(c.transferred || 0), 'total'), kv('فودافون كاش (راجعه على المحفظة)', money(c.voda))].filter(Boolean)),
      sec(c.now ? 'التقفيل الأصلي' : 'ملخص اليوم'), summaryCard(app, c.summary)];
    body.push(App.dayExtra(c.summary));
    body.push(h('button', { class: 'btn gray block', onclick: () => App.shareDay(app, c.summary, c.branchId, 'اتقفل ' + CC.tsLabel(c.ts).split(' ').slice(1).join(' ') + (c.auto ? ' (أوتوماتيك)' : '')) }, icon('share'), 'مشاركة (صورة)'));
    if (c.now) {
      const N = c.now, S0 = c.summary, d = CC.r2((N.cashNet + N.voda) - (S0.cashNet + S0.voda));
      body.push(h('div', { class: 'adjs' }, sec('اللي اتعدّل بعد التقفيل'), listCard((c.adj || []).map(x => row({ icon: 'edit', color: 'c-orange', wrap: true, title: x.t, sub: dateTime(x.ts) + (x.by && x.by !== 'auto' ? ' — ' + app.userName(x.by) : '') })))),
        sec('التقفيل الجديد'), summaryCard(app, N), d ? card([kv('فرق فلوس اليوم', (d > 0 ? '+' : '') + money(d), 'total')]) : null, App.dayExtra(N),
        h('button', { class: 'btn gray block', onclick: () => App.shareDay(app, N, c.branchId, 'التقفيل الجديد بعد التعديل') }, icon('share'), 'مشاركة التقفيل الجديد (صورة)'));
    }
    return page({ title: 'تقفيل ' + dayLabel(c.day), back: true, body });
  };
  App.screens.dayReport = function (p) {
    const app = this, core = this.core, bid = this.branchId;
    p.day = p.day || CC.addDays(core.today(bid), -1);
    const s = core.daySummary(bid, p.day);
    const dayIn = h('input', { class: 'inp', type: 'date', value: p.day, onchange: e => { p.day = e.target.value || p.day; app.refresh(); } });
    const body = [h('div', { class: 'btns', style: { marginBottom: '12px' } }, h('button', { class: 'btn gray sm', onclick: () => { p.day = core.today(bid); app.refresh(); } }, 'النهارده'), h('button', { class: 'btn gray sm', onclick: () => { p.day = CC.addDays(core.today(bid), -1); app.refresh(); } }, 'امبارح')),
      field(null, dayIn), summaryCard(app, s)];
    body.push(App.dayExtra(s));
    body.push(h('button', { class: 'btn gray block', onclick: () => App.shareDay(app, s, bid) }, icon('share'), 'مشاركة (صورة)'));
    return page({ title: 'تقرير يوم', sub: dayLabel(p.day), back: true, body });
  };

  // ================= CUSTOMERS =================
  App.screens.customers = function () {
    const app = this, core = this.core;
    const st = this._custF || (this._custF = { q: '' });
    let list = core.customers(this.branchId);
    if (st.q) list = list.filter(c => c.phone.includes(st.q) || c.name.includes(st.q));
    const searchIn = inp({ ph: 'دوّر بالاسم أو الرقم', value: st.q });
    let tmr; searchIn.addEventListener('input', () => { clearTimeout(tmr); tmr = setTimeout(() => { st.q = searchIn.value.trim(); app.refresh(); setTimeout(() => { const i = app.stack[app.stack.length - 1].el.querySelector('input'); if (i) i.focus(); }, 50); }, 400); });
    const body = [];
    // excluded from the customers' numbers (moved here from the settings)
    if (this.can('settings')) {
      const br = this.br();
      const ex = h('textarea', { class: 'inp', style: { direction: 'ltr', textAlign: 'right' } }); ex.value = (br.excludedCustomers || []).join('\n');
      ex.addEventListener('change', () => { br.excludedCustomers = ex.value.split('\n').map(x => x.trim()).filter(Boolean); core.log(br.id, app.user.id, 'settings', 'edit', 'الاستثناء من حسابات الزباين'); app.save(); toast('اتحفظ'); app.refresh(); });
      body.push(h('div', { class: 'card', 'data-perm': 'settings', style: { padding: '12px', marginBottom: '10px' } }, h('div', { style: { fontWeight: 800, marginBottom: '4px' } }, 'استثناء من حسابات الزباين'),
        h('div', { class: 'muted', style: { fontSize: '12px', marginBottom: '8px' } }, 'اسم أو رقم تليفون، كل واحد في سطر (زي رقمك أو أرقام الفروع). والفاتورة اللي من غير اسم ولا رقم مش بتتحسب زبون أصلًا.'), ex));
    }
    body.push(field(null, searchIn));
    body.push(list.length ? listCard(list.slice(0, 300).map(c => row({ icon: 'user', color: 'c-blue', title: (c.name || 'بدون اسم') + (c.phone ? ' — ' + c.phone : ''), sub: c.count + ' مرة — ' + c.pieces + ' قطعة — آخر مرة ' + dmy(c.last), end: fmtJ(c.total), onclick: () => app.go('customer', { key: c.key }) }))) : empty('مفيش زباين متسجلين', 'users'));
    return page({ title: 'الزباين', back: true, body });
  };
  App.screens.customer = function (p) {
    const app = this, core = this.core, br = this.br();
    const invs = core.customerInvoices(this.branchId, p.key).slice().reverse();
    const ok = invs.filter(i => i.status === 'ok');
    const name = (ok.find(i => i.customer.name) || {}).customer ? ok.find(i => i.customer.name).customer.name : '';
    const phone = (invs[0] && invs[0].customer.phone) || '';
    const token = phone || name;
    const ex = core.isExcludedCustomer(br, { name, phone });
    const body = [];
    if (ok.length) {
      const okIds = new Set(ok.map(i => i.id)); const back = CC.r2(this.db.returns.reduce((a, r) => a + (r.status === 'ok' && okIds.has(r.invoiceId) ? r.refund : 0), 0));
      const tot = CC.r2(ok.reduce((s, i) => s + i.total, 0) - back), pcs = ok.reduce((s, i) => s + i.lines.reduce((a, l) => a + l.qty - l.ret, 0), 0);
      const days = [...new Set(ok.map(i => i.day))].sort();
      body.push(card([kv('الاسم', name || '—'), kv('التليفون', phone || '—'), kv('عدد مرات الشراء', ok.length), kv('إجمالي المشتريات (بعد المرتجع)', money(tot)), back ? kv('رجّع بـ', money(back)) : null, kv('عدد القطع', pcs), kv('أول مرة', dmy(days[0])), kv('تواريخ الشراء', days.reverse().map(dmy).join('، '))].filter(Boolean)));
    }
    if (this.can('customers') && token) body.push(h('div', { class: 'card' }, row({ icon: 'shield', color: 'c-orange', title: 'استثناء من حسابات الزباين', sub: 'زي فواتير الفرع التاني أو تعاملات خاصة', right: sw(ex, v => { br.excludedCustomers = (br.excludedCustomers || []).filter(x => x !== phone && x !== name); if (v) br.excludedCustomers.push(token); core.log(br.id, app.user.id, 'settings', 'edit', 'استثناء زبون', { title: 'الاستثناء من حسابات الزباين', changes: [{ l: token, t: v ? 'اتضاف' : 'اتشال' }] }); app.save(); app.refresh(); }) })));
    body.push(sec('الفواتير'));
    body.push(listCard(invs.map(i => row({ icon: 'receipt', color: i.status === 'ok' ? 'c-blue' : 'c-gray', title: 'فاتورة ' + i.no, sub: dmy(i.day) + ' — ' + i.sellerName, end: fmt(i.total), onclick: () => app.go('invoice', { id: i.id }) }))));
    return page({ title: name || phone || 'زبون', sub: name && phone ? phone : '', back: true, body });
  };

  // ================= REPORTS =================
  App.screens.repSales = function () {
    const app = this, core = this.core, bid = this.branchId;
    if (!this.can('reports')) return page({ title: 'تقرير المبيعات', back: this.stack.length > 1, nav: this.stack.length === 1, body: [empty('مش معاك صلاحية', 'lock')] });
    const st = this._repF || (this._repF = { range: 'month', from: '', to: '' });
    const today = core.today(bid);
    const lastMonthEnd = CC.addDays(today.slice(0, 7) + '-01', -1);
    const ranges = { today: [today, today], yday: [CC.addDays(today, -1), CC.addDays(today, -1)], week: [CC.addDays(today, -6), today], month: [today.slice(0, 7) + '-01', today], last: [lastMonthEnd.slice(0, 7) + '-01', lastMonthEnd], custom: [st.from || today, st.to || today] };
    const [from, to] = ranges[st.range];
    const R = core.report(bid, from, to);
    const cost = this.can('viewCost');
    const root = this.stack.length === 1;
    const body = [chips([{ v: 'today', t: 'النهارده' }, { v: 'yday', t: 'امبارح' }, { v: 'week', t: '7 أيام' }, { v: 'month', t: 'الشهر ده' }, { v: 'last', t: 'الشهر اللي فات' }, { v: 'custom', t: 'تاريخ مخصص' }], st.range, v => { st.range = v; app.refresh(); })];
    if (st.range === 'custom') body.push(h('div', { class: 'two' }, field('من', h('input', { class: 'inp', type: 'date', value: from, onchange: e => { st.from = e.target.value; app.refresh(); } })), field('لحد', h('input', { class: 'inp', type: 'date', value: to, onchange: e => { st.to = e.target.value; app.refresh(); } }))));
    const heroV = h('div', { class: 'v' }); setTimeout(() => countUp(heroV, cost ? R.net : R.netSales, G.UI.fmtB), 100);
    body.push(h('div', { class: 'kpis' },
      h('div', { class: 'kpi hero' }, h('div', { class: 'l' }, cost ? 'صافي الربح' : 'صافي المبيعات'), heroV),
      h('div', { class: 'kpi' }, h('div', { class: 'l' }, 'المبيعات'), h('div', { class: 'v' }, G.UI.fmtB(R.sales))),
      h('div', { class: 'kpi' }, h('div', { class: 'l' }, 'المرتجعات'), h('div', { class: 'v t-bad' }, G.UI.fmtB(R.returns))),
      h('div', { class: 'kpi' }, h('div', { class: 'l' }, 'القطع'), h('div', { class: 'v' }, fmt(R.pieces - R.retPieces))),
      h('div', { class: 'kpi' }, h('div', { class: 'l' }, 'متوسط الفاتورة'), h('div', { class: 'v' }, fmt(R.invoices ? Math.round(R.sales / R.invoices) : 0)))));
    const rows = [kv('إجمالي المبيعات', money(R.sales)), kv('إجمالي المرتجعات', money(R.returns)), kv('صافي المبيعات', money(R.netSales), 'total')];
    if (cost) rows.push(kv('جملة البضاعة المباعة (صافي)', money(R.netCost)), kv('مجمل الربح', money(R.gross) + (R.netSales ? '  (' + CC.r2(R.gross / R.netSales * 100) + '% من المبيعات)' : '')), kv('المصاريف', money(R.expenses)), kv('صافي الربح', money(R.net), 'total'));
    rows.push(kv('الخصومات', money(R.discount)), kv('عدد الفواتير', R.invoices));
    if (this.isOwner() && (R.ownN || R.ownSales)) rows.push(kv('منها مبيعات للشركاء (مش في تقفيل اليوم)', money(R.ownSales) + (cost ? ' — ربحها ' + fmtJ(R.ownProfit) : '')));
    if (R.assets) rows.push(kv('منها أصول ثابتة في المصاريف', money(R.assets)));
    body.push(card(rows));
    const days = Object.keys(R.byDay).sort();
    if (days.length > 1) { body.push(sec('المبيعات كل يوم')); body.push(card(bars(days.map(d => R.byDay[d].sales - R.byDay[d].returns), days.map(d => d.slice(8))))); }
    const hours = R.byHour.map((v, i) => ({ v, i })).filter(x => x.v > 0);
    if (hours.length) { const mn = hours[0].i, mx = hours[hours.length - 1].i; const hs = []; for (let i = mn; i <= mx; i++) hs.push(i); body.push(sec('ساعات الذروة')); body.push(card(bars(hs.map(i => R.byHour[i]), hs.map(i => (i % 12 || 12) + (i < 12 ? 'ص' : 'م'))))); }
    const sel = Object.values(R.bySeller).sort((a, b) => b.sales - a.sales);
    if (sel.length) { body.push(sec('البائعين')); body.push(listCard(sel.map(s => row({ icon: 'user', color: 'c-purple', title: s.name, sub: s.invoices + ' فاتورة — ' + (s.pieces - s.retPieces) + ' قطعة — خصومات ' + fmt(s.discount) + (s.returns ? ' — مرتجع ' + fmtJ(s.returns) : ''), end: fmtJ(s.sales - s.returns) })))); }
    const cats = Object.keys(R.byCat).map(k => Object.assign({ name: k }, R.byCat[k])).sort((a, b) => b.sales - a.sales);
    if (cats.length) { body.push(sec('الأقسام')); const mx = cats[0].sales; body.push(card(cats.map(c => hbar(c.name + ' (' + c.qty + ')', c.sales, mx, fmtJ(c.sales) + (cost ? ' — ربح ' + fmtJ(c.profit) : ''))))); }
    const top = Object.values(R.byItem).filter(i => i.qty > 0).sort((a, b) => b.qty - a.qty).slice(0, 15);
    if (top.length) { body.push(sec('الأكتر مبيعًا')); body.push(listCard(top.map((i, k) => row({ icon: h('b', null, k + 1), color: k < 3 ? 'c-green' : 'c-gray', title: i.code + ' — ' + i.name, sub: fmt(i.sales) + ' ج' + (cost ? ' — ربح ' + fmt(i.profit) : ''), end: i.qty, endSub: 'قطعة' })))); }
    const exps = Object.keys(R.byExp).sort((a, b) => R.byExp[b] - R.byExp[a]);
    if (exps.length) { body.push(sec('المصاريف')); const mx = R.byExp[exps[0]]; body.push(card(exps.map(k => hbar(k, R.byExp[k], mx, fmtJ(R.byExp[k]))))); }
    if (cost) {
      body.push(sec('المخزن'));
      body.push(card([kv('قيمة البضاعة دلوقتي (جملة)', money(core.stockValue(bid))), kv('عدد القطع', fmt(core.stockPieces(bid)))]));
    }
    body.push(h('button', { class: 'btn gray block mt', onclick: () => shareText(reportText(app, R, cost)) }, icon('share'), 'مشاركة التقرير'));
    if (this.see('monthClose')) body.push(h('button', { class: 'btn soft block mt', 'data-perm': 'monthClose', onclick: () => app.go('month') }, icon('pie'), 'تقفيل الشهر وتوزيع الأرباح'));
    return page({ title: 'تقرير المبيعات', sub: this.br().name + ' — ' + (from === to ? dayLabel(from) : from + ' ← ' + to), back: !root, nav: root, body });
  };
  function reportText(app, R, cost) {
    const L = ['تقرير ' + app.br().name + ' من ' + R.from + ' لـ ' + R.to, 'المبيعات: ' + fmtJ(R.sales), 'المرتجعات: ' + fmtJ(R.returns), 'صافي المبيعات: ' + fmtJ(R.netSales)];
    if (cost) L.push('مجمل الربح: ' + fmtJ(R.gross), 'المصاريف: ' + fmtJ(R.expenses), 'صافي الربح: ' + fmtJ(R.net));
    L.push('القطع: ' + (R.pieces - R.retPieces), 'الفواتير: ' + R.invoices);
    return L.join('\n');
  }

  // ================= MONTH CLOSE =================
  App.screens.month = function (p) {
    const app = this, core = this.core, bid = this.branchId, br = this.br();
    if (!this.see('monthClose')) return page({ title: 'تقفيل الشهر', back: true });
    const cur = core.today(bid).slice(0, 7);
    p.ym = p.ym || cur;
    const months = []; let d = CC.parseYmd(cur + '-01'); for (let i = 0; i < 8; i++) { months.push(CC.ymd(d).slice(0, 7)); d.setMonth(d.getMonth() - 1); }
    core.autoMonthClose(bid);
    const M = core.monthReport(bid, p.ym); const C = M.closed; const R = C || M.R;
    const mch = chips(months.map(m => ({ v: m, t: monthLabel(m) })), p.ym, v => { p.ym = v; app.refresh(); }); mch.classList.add('ro-ok');
    const body = [mch];
    if (C) body.push(h('div', { class: 'note green' }, 'الشهر ده اتقفل لوحده بأرقام آخر يوم فيه' + (C.edited ? ' — وفيه أرقام اتعدّلت يدوي' : '') + (C.distributed ? ' — اتوزع ' + fmtJ(C.distributed) : ' — الربح مترحّل')));
    else body.push(h('div', { class: 'note blue' }, p.ym === cur ? 'الشهر لسه شغال، وهيتقفل لوحده أول ما آخر يوم فيه يخلص.' : 'الشهر ده قبل أول فاتورة بيع.'));
    if (C && C.warn) body.push(h('div', { class: 'note red' + (app.isOwner() ? ' tap' : ''), onclick: app.isOwner() ? () => { vib(); app.go('ntMonth'); } : null }, '⚠️ أرقام الشهر ده محتاجة مراجعة' + (app.isOwner() ? ' ‹' : '')));
    body.push(sec('رأس المال'));
    body.push(card([C ? kv('البضاعة آخر الشهر (جملة)', money(C.endGoods)) : kv('البضاعة دلوقتي (جملة)', money(M.goods)),
      C ? kv('الكاش آخر الشهر (درج + خزنة)', money(C.endCash)) : kv('الكاش دلوقتي (درج + خزنة)', money(M.cash)),
      C && C.distributed ? kv('التوزيع', money(-C.distributed)) : null,
      kv('رأس المال', money(C ? C.capital : M.capital), 'total')].filter(Boolean)));
    body.push(sec('حسابات ' + monthLabel(p.ym)));
    const OW = M.R;
    body.push(card([kv('المبيعات', money(R.sales)), this.isOwner() && (OW.ownN || OW.ownSales) ? kv('منها مبيعات للشركاء (مش في تقفيل الأيام)', money(OW.ownSales)) : null, kv('المرتجعات', money(R.returns)), kv('صافي المبيعات', money(R.netSales)), kv('جملة المبيعات (صافي)', money(R.netCost)), kv('إجمالي المكسب', money(R.gross) + (R.netSales ? ' (' + CC.r2(R.gross / R.netSales * 100) + '%)' : '')),
      kv('المصاريف', money(R.expenses)), kv('صافي المكسب', money(R.net), 'total'), R.netSales ? kv('نسبة صافي الربح (من المبيعات)', CC.r2(R.net / R.netSales * 100) + '%') : null].filter(Boolean)));
    if (C && this.can('monthEdit')) body.push(h('button', { class: 'btn gray block', 'data-perm': 'monthEdit', style: { marginBottom: '10px' }, onclick: () => monthEditSheet(app, bid, C) }, icon('edit'), 'تعديل أرقام الشهر'));
    const reval = C ? C.reval : M.reval, countDiff = C ? C.countDiff : M.countDiff;
    if (reval || countDiff) {
      body.push(sec('ملاحظات لازم تاخد بالك منها'));
      const n = [];
      if (reval) n.push(h('div', { class: 'note' }, 'تغيير أسعار الجملة: ' + (reval >= 0 ? 'زيادة' : 'نقص') + ' في قيمة المخزن ' + fmt(Math.abs(reval)) + ' جنيه من غير بيع (بيغيّر رأس المال مش الربح)'));
      if (countDiff) n.push(h('div', { class: 'note red' }, 'فرق الجرد في الشهر ده: ' + fmt(countDiff) + ' جنيه'));
      body.push(n);
    }
    if (C) {
      const amt = inp({ num: true, big: true, ph: 'مبلغ التوزيع', value: C.distributed ? String(C.distributed) : '' });
      const splitEl = h('div');
      const drawSplit = () => { splitEl.innerHTML = ''; const a = CC.num(amt.value); if (!a) return; const P = core.pctsFor(bid, p.ym); if (!P.length) return; splitEl.appendChild(card(P.map(pp => kv(pp.name + ' (' + pp.percent + '%)', money(CC.r2(a * pp.percent / 100)))))); };
      amt.addEventListener('input', drawSplit); drawSplit();
      body.push(sec('توزيع الأرباح'));
      body.push(card([h('div', { class: 'muted', style: { marginBottom: '10px' } }, 'صافي ربح الشهر ' + money(C.net) + '. خزنة الفرع فيها دلوقتي ' + money(core.balance(bid, 'safe')) + '. لو مش هتوزع سيبها صفر والربح يفضل في فلوس المحل. وتقدر تغيّر المبلغ بعدين.'),
        field(null, amt), splitEl,
        h('button', { class: 'btn block', 'data-perm': 'monthClose', onclick: async () => { const a = CC.num(amt.value); if (a === (C.distributed || 0)) { toast('مفيش تغيير'); return; }
          const less = CC.r2(core.balance(bid, 'safe') - (a - (C.distributed || 0))); // more than what is in the safe: allowed, after he is told
          if (a > (C.distributed || 0) && less < 0 && !await confirmDlg('الفلوس مش كفاية', 'خزنة الفرع فيها ' + fmtJ(core.balance(bid, 'safe')) + '، وبعد التوزيع هتبقى بالسالب: ' + fmtJ(less) + '.\nتكمّل؟', 'كمّل')) return;
          if (await confirmDlg('توزيع أرباح ' + monthLabel(p.ym), a > (C.distributed || 0) ? 'هيطلع ' + fmt(CC.r2(a - (C.distributed || 0))) + ' جنيه من خزنة الفرع.\n\nبعدها الشهر ده وكل الشهور اللي قبله بيتقفلوا: مفيش فاتورة ولا مصروف ولا مرتجع ولا مشتريات فيهم هتتعدل.' : 'هيرجع ' + fmt(CC.r2((C.distributed || 0) - a)) + ' جنيه لخزنة الفرع' + (a ? '' : '.\n\nالشهر هيتفتح للتعديل تاني.'), 'تأكيد')) { if (app.run(() => core.setDistribution(app.user.id, bid, p.ym, a), 'اتحفظ')) app.refresh(); } } }, 'حفظ التوزيع')]));
    }
    body.push(sec('الشركاء'));
    body.push(br.partners.length ? card(br.partners.map(pp => kv(pp.name, fmt(core.partnerAmount(bid, pp)) + ' ج — ' + pp.percent + '%'))) : h('div', { class: 'note' }, 'مفيش شركاء متسجلين'));
    const hist = this.db.monthCloses.filter(m => m.branchId === bid).slice().reverse();
    if (hist.length) { body.push(sec('الشهور المتقفلة')); body.push(listCard(hist.map(m => row({ icon: 'pie', color: 'c-green', title: monthLabel(m.ym), sub: 'صافي ' + fmtJ(m.net) + (m.distributed ? ' — توزيع ' + fmtJ(m.distributed) : ' — مترحّل'), end: fmtJ(m.capital), endSub: 'رأس المال', onclick: () => { p.ym = m.ym; app.refresh(); } })))); }
    return page({ title: 'تقفيل الشهر وتوزيع الأرباح', sub: br.name, back: true, body });
  };

  // a month whose numbers were typed by hand, and something in it changed after that
  App.monthWarnNote = function (app, bid, C, done) {
    const w = C.warn, d = [['المبيعات', 'sales'], ['المرتجعات', 'returns'], ['المصاريف', 'expenses'], ['صافي الربح', 'net']].filter(([, k]) => CC.r2(w[k]) !== CC.r2(C[k]));
    return h('div', { class: 'note red' }, h('b', null, '⚠️ شهر ' + monthLabel(C.ym) + ' فيه حاجة اتغيرت'), h('div', null, 'انت كنت معدّل أرقامه بإيدك، وبعدها حصل تعديل أو إلغاء في عملياته (' + dateTime(w.ts) + '). أرقامك زي ما هي، راجعها.'),
      d.map(([l, k]) => h('div', { style: { fontWeight: 700 } }, l + ': المكتوب ' + fmt(C[k]) + ' ج — من العمليات ' + fmt(w[k]) + ' ج')),
      app.can('monthEdit') ? h('div', { class: 'btns', style: { marginTop: '10px' } }, h('button', { class: 'btn sm', 'data-perm': 'monthEdit', onclick: () => monthEditSheet(app, bid, C) }, icon('edit'), 'عدّل الأرقام'),
        h('button', { class: 'btn sm gray', 'data-perm': 'monthEdit', onclick: () => { if (app.run(() => app.core.monthWarnOk(app.user.id, bid, C.ym), 'تمام')) done(); } }, 'سيبها زي ما هي')) : null);
  };
  function monthEditSheet(app, bid, C) {
    const d = {}; const F = [['sales', 'المبيعات'], ['cost', 'تكلفة المبيعات (جملة)'], ['returns', 'المرتجعات'], ['retCost', 'تكلفة المرتجعات (جملة)'], ['expenses', 'المصاريف'], ['endGoods', 'قيمة البضاعة آخر الشهر'], ['endCash', 'الكاش آخر الشهر (قبل التوزيع)']];
    const E = {}; const fe = C.entry ? [['goods', 'بضاعة أول شهر'], ['cashIn', 'كاش أول شهر']] : [];
    const s = sheet('تعديل أرقام ' + monthLabel(C.ym), () => [
      h('div', { class: 'note blue', style: { marginBottom: '10px' } }, 'التعديل بيغيّر أرقام الشهر في التقارير بس، والفواتير زي ما هي. وأي تعديل بيتسجل.'),
      ...F.map(([k, l]) => field(l, inp({ num: true, value: String(C[k] != null ? C[k] : ''), oninput: e => { d[k] = e.target.value; } }))),
      ...fe.map(([k, l]) => field(l, inp({ num: true, value: String(C.entry[k] != null ? C.entry[k] : ''), oninput: e => { E[k] = e.target.value; } }))),
      h('button', { class: 'btn block', onclick: () => { if (Object.keys(E).length) d.entry = E; if (app.run(() => app.core.editMonthClose(app.user.id, bid, C.ym, d), 'اتحفظ')) { s.close(); app.refresh(); } } }, 'حفظ')]);
  }

  // ================= FOUNDING & PARTNERS =================
  App.screens.founding = function () {
    const app = this, core = this.core, br = this.br(), bid = br.id;
    if (!this.see('founding')) return page({ title: 'التأسيس', back: true });
    const f = br.founding; br.partners = br.partners || [];
    const st = this._fdF || (this._fdF = { k: 'partners' });
    const sum = L => (L || []).reduce((a, x) => a + (x.amount || 0), 0);
    const cap = core.foundCapital(bid); const anyAuto = !br.capFrozen && br.partners.some(p => p.auto);
    const capEl = h('b', null, fmtJ(cap));
    const detail = h('div'); const tiles = [];
    const fv = v => typeof v === 'number' ? fmtJ(v) : String(v);
    const logBlock = kind => {
      const L = core.foundLogs(bid, kind);
      return h('div', { class: 'mbig' }, h('h4', null, 'سجل التعديلات'), L.length ? L.slice(0, 60).map(l => h('div', { class: 'rr', style: { display: 'block' } },
        h('div', { style: { fontWeight: 800 } }, l.text), h('div', { class: 'muted', style: { fontSize: '12px' } }, dateTime(l.ts) + ' — ' + app.userName(l.userId)),
        ((l.extra && l.extra.changes) || []).map(c => h('div', { style: { fontSize: '12.5px', fontWeight: 600 } }, c.l + ': ' + (c.f != null && c.f !== '' ? 'كان ' + fv(c.f) + ' — بقى ' + fv(c.t) : fv(c.t)))))) : h('div', { class: 'muted center', style: { padding: '10px' } }, 'مفيش تعديلات لسه'));
    };
    const itemSheet = (kind, x) => {
      const T = { sunk: 'مصاريف مهلكة', assets: 'الأصول الثابتة' }[kind];
      const n = inp({ ph: 'البند', value: x ? x.name : '' }), am = inp({ num: true, ph: 'المبلغ', value: x ? x.amount : '' });
      const sh = sheet(x ? 'تعديل — ' + T : T, () => [field('البند', n), field('المبلغ', am),
        h('button', { class: 'btn block', onclick: () => { if (app.run(() => core.foundItem(app.user.id, bid, kind, { id: x ? x.id : '', name: n.value, amount: am.value }), 'اتحفظ')) { sh.close(); app.refresh(); } } }, 'حفظ'),
        x ? h('button', { class: 'btn redsoft block mt', onclick: async () => { if (await confirmDlg('مسح', 'هتمسح ' + x.name + '؟', 'مسح', true)) { app.run(() => core.foundDel(app.user.id, bid, kind, x.id)); sh.close(); app.refresh(); } } }, 'مسح') : null]);
    };
    const drawDetail = () => {
      tiles.forEach(t => t.el.classList.toggle('on', t.k === st.k));
      const nodes = [];
      if (st.k === 'partners') {
        nodes.push(h('div', { class: 'mbig' }, h('h4', null, 'الشركاء'), br.partners.length ? br.partners.map(p => h('div', { class: 'rr tap', onclick: () => partnerSheet(app, br, p) }, h('span', null, p.name, h('span', { class: 'p' }, (p.auto && !br.capFrozen ? 'نصيبه ' : 'دفع ') + fmtJ(core.partnerAmount(bid, p)))), h('b', { class: 'tagA', style: { fontSize: '13px' } }, CC.r2(p.percent) + '%'))) : h('div', { class: 'muted center', style: { padding: '10px' } }, 'ضيف الشركاء'),
          h('button', { class: 'btn soft block mt', onclick: () => partnerSheet(app, br, null) }, icon('plus'), 'إضافة شريك')));
        if (anyAuto) nodes.push(h('div', { class: 'note blue' }, 'نصيب كل شريك بيتحسب لوحده من نسبته × رأس مال الفرع، وبيتحدث مع أي بضاعة أو فلوس أو مصاريف تضيفها، ويتثبت مع أول فاتورة.'));
        const tp = CC.r2(br.partners.reduce((a, p) => a + p.percent, 0)); if (br.partners.length && Math.abs(tp - 100) >= 0.05) nodes.push(h('div', { class: 'note red' }, 'إجمالي النسب ' + tp + '% مش 100%'));
        if (br.partners.length) nodes.push(h('div', { class: 'g2', style: { marginBottom: '11px' } }, h('button', { class: 'btn soft', onclick: () => capSheet(app, br) }, icon('plus'), 'زيادة / سحب رأس مال'), h('button', { class: 'btn gray', onclick: () => moveSheet(app, br) }, icon('swap'), 'نقل نسبة بين شريكين')));
        nodes.push(logBlock('partners'));
      } else {
        const L = f[st.k] || []; const T = { sunk: 'مصاريف مهلكة', assets: 'الأصول الثابتة' }[st.k];
        const after1 = !!core.firstMonth(bid);
        nodes.push(h('div', { class: 'mbig' }, h('h4', null, T + ' — ' + fmtJ(sum(L))), L.map(x => h('div', { class: 'rr tap', onclick: () => itemSheet(st.k, x) }, h('span', null, x.name), h('b', null, fmtJ(x.amount)))),
          after1 ? h('div', { class: 'muted', style: { margin: '8px 4px 2px', fontSize: '12.5px' } }, 'بعد أول فاتورة، أي حاجة جديدة تتسجل من المصاريف بعلامة "أصل ثابت" وتبقى للاطلاع بس.') : h('button', { class: 'btn soft block mt', onclick: () => itemSheet(st.k, null) }, icon('plus'), 'إضافة'),
          !after1 && G.XLSX ? h('button', { class: 'btn soft block mt', onclick: () => App.importFoundSheet(app, st.k) }, '📥 استيراد من شيت الإكسل') : null));
        if (st.k === 'assets') { const ex = core.laterAssets(bid); if (ex.length) nodes.push(h('div', { class: 'mbig' }, h('h4', null, 'اشتريناها بعد الافتتاح (للاطلاع — مش داخلة في رأس المال) — ' + fmtJ(sum(ex))), ex.map(e => h('div', { class: 'rr' }, h('span', null, e.assetName || e.catName, h('span', { class: 'p' }, dayLabel(e.day))), h('b', null, fmtJ(e.amount)))))); }
        nodes.push(logBlock(st.k));
      }
      detail.classList.remove('swapin'); void detail.offsetWidth; detail.classList.add('swapin');
      detail.innerHTML = ''; nodes.forEach(n => detail.appendChild(n));
    };
    const tile = (k, ic, c, t, v) => { const el = h('div', { class: 'dt3 tap ' + (k === st.k ? 'on' : ''), onclick: () => { if (st.k === k) return; vib(8); st.k = k; drawDetail(); } }, h('div', { class: 'ic ' + c, style: { width: '38px', height: '38px', borderRadius: '12px', display: 'grid', placeItems: 'center', margin: '0 auto 4px' } }, icon(ic)), h('small', null, t), h('b', null, fmtJ(v))); tiles.push({ el, k }); return el; };
    const body = [
      h('div', { class: 'rout', style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center' } }, h('div', null, h('div', { style: { fontSize: '12.5px', opacity: .85 } }, 'رأس مال المحل اللي بدأ بيه'), h('div', { style: { fontWeight: 800 } }, anyAuto ? 'البضاعة + الفلوس اللي في الإيد + المصاريف المهلكة + الأصول' : 'مجموع اللي دفعه الشركاء')), h('div', { style: { fontSize: '22px', fontWeight: 800 } }, capEl)),
      h('div', { class: 'mbig' }, h('div', { class: 'dgrid' }, tile('partners', 'hand', 'c-green', 'الشركاء', cap), tile('sunk', 'receipt', 'c-red', 'مصاريف مهلكة', sum(f.sunk)), tile('assets', 'founding', 'c-blue', 'الأصول الثابتة', sum(f.assets)))),
      detail,
      h('div', { class: 'mbig' }, h('h4', null, 'الفلوس اللي في الإيد (دخول أول شهر)'), h('div', { class: 'rr' }, h('span', null, 'المبلغ'), h('b', null, f.openingCash != null ? fmtJ(f.openingCash) : 'لسه ما اتكتبش')),
        h('div', { class: 'muted', style: { margin: '4px 4px 8px', fontSize: '12.5px' } }, 'الفلوس اللي معاك أول ما تبدأ البيع. خزنة الفرع بتتظبط عليها، والدرج بيبدأ من صفر.'),
        h('button', { class: 'btn soft block', onclick: () => openSheet(app, br) }, icon('edit'), f.openingCash != null ? 'تعديل المبلغ' : 'اكتب المبلغ'))];
    drawDetail();
    return page({ title: 'التأسيس ورأس المال ونسبة الشركاء', sub: br.name, back: true, body });
  };
  // ---------- founding lists from the old Excel sheet ("مصاريف التأسيس": the sunk list and the fixed assets, side by side) ----------
  App.foundFromXlsx = function (X, kind) {
    const nz = v => String(v == null ? '' : v).replace(/\s+/g, ' ').trim();
    const is = kind === 'sunk' ? (x => /مهلك/.test(x)) : (x => /(ال)?[اأ]صول.*ثابت|[اأ]صل ثابت/.test(x));
    const names = X.names.filter(n => /ت[اأ]سيس/.test(n)).concat(X.names.filter(n => !/ت[اأ]سيس/.test(n)));
    for (const n of names) {
      const rows = X.sheet(n); if (!rows) continue;
      for (let hi = 0; hi < Math.min(rows.length, 20); hi++) {
        const H = rows[hi].map(nz); if (!H.includes('البند') || !H.some(x => /^(ال)?(سعر|مبلغ|تكلفة)$/.test(x))) continue;
        // the list's title is over it, in one of the rows above
        let col = -1; for (let r = hi - 1; r >= 0 && col < 0; r--) col = rows[r].map(nz).findIndex(is);
        if (col < 0) continue;
        let cN = -1; for (let c = col; c >= Math.max(0, col - 1) && cN < 0; c--) if (H[c] === 'البند') cN = c; if (cN < 0) cN = H.indexOf('البند', col);
        if (cN < 0) continue; const cA = cN + 1;
        const out = [], skip = [];
        for (let r = hi + 1; r < rows.length; r++) { const nm = nz(rows[r][cN]), v = rows[r][cA]; if (!nm && (v == null || v === '')) continue;
          const a = CC.r2(CC.num(v)); if (a > 0) out.push({ kind, name: nm, amount: String(a) }); else skip.push(nm); }
        if (out.length) return { rows: out, skip };
      }
    }
    return null;
  };
  App.importFoundSheet = function (app, kind) {
    const f0 = h('input', { type: 'file', accept: '*/*', style: { display: 'none' } }); document.body.appendChild(f0);
    f0.addEventListener('change', async () => {
      const f = f0.files && f0.files[0]; f0.remove(); if (!f) return; let R;
      try { R = App.foundFromXlsx(G.XLSX.read(await f.arrayBuffer()), kind); } catch (e) { alertDlg('مقدرتش أقرا الملف', String(e.message || e)); return; }
      if (!R) { alertDlg('مفيش بنود', 'مش لاقي في الملف قايمة "' + (kind === 'sunk' ? 'المصاريف المهلكة' : 'الأصول الثابتة') + '" وتحتها البند والسعر'); return; }
      app.go('foundImport', { kind, rows: R.rows, skip: R.skip });
    });
    f0.click();
  };
  App.screens.foundImport = function (p) {
    const app = this, core = this.core, bid = this.branchId, br = this.br(); const T = { sunk: 'مصاريف مهلكة', assets: 'الأصول الثابتة' };
    if (!this.can('founding')) return page({ title: 'استيراد', back: true, body: [empty('مش معاك صلاحية', 'lock')] });
    const L = p.rows; const old = (br.founding[p.kind] || []); if (p.rep == null) p.rep = '1';
    const tot = h('div'), tb = h('tbody');
    const drawTot = () => { tot.innerHTML = ''; ['sunk', 'assets'].forEach(k => { const M = L.filter(x => x.kind === k); if (k !== p.kind && !M.length) return; tot.appendChild(h('div', { class: 'tot' + (k === p.kind ? ' big' : '') }, h('span', null, T[k] + ' — ' + M.length + ' بند'), h('b', null, fmtJ(CC.r2(M.reduce((a, x) => a + CC.num(x.amount), 0)))))); }); };
    const draw = () => { tb.innerHTML = ''; L.forEach((x, i) => {
      const n = h('input', { class: 'nm', value: x.name, oninput: e => { x.name = e.target.value; } });
      const a = h('input', { class: 'am' + (CC.num(x.amount) > 0 ? '' : ' bad'), value: x.amount, inputmode: 'decimal', oninput: e => { x.amount = e.target.value; e.target.classList.toggle('bad', !(CC.num(x.amount) > 0)); drawTot(); } });
      const k = h('div', { class: 'tg' }, [['sunk', 'مهلكة'], ['assets', 'ثابتة']].map(([v, t]) => h('span', { class: x.kind === v ? 'on' : '', onclick: ev => { if (x.kind === v) return; vib(8); x.kind = v; [...ev.target.parentNode.children].forEach(c => c.classList.toggle('on', c === ev.target)); drawTot(); } }, t)));
      tb.appendChild(h('tr', null, h('td', null, i + 1), h('td', null, n), h('td', null, a), h('td', null, k), h('td', null, h('button', { class: 'ib', style: { width: '34px', height: '34px' }, onclick: () => { L.splice(i, 1); draw(); drawTot(); } }, icon('x'))))); }); };
    draw(); drawTot();
    const body = [
      h('div', { class: 'note blue' }, 'راجع البنود وعدّل اللي عايزه. مفيش حاجة هتتسجل غير لما تدوس حفظ.'),
      p.skip && p.skip.length ? h('div', { class: 'note' }, 'سطور من غير مبلغ ومش هتتنقل: ' + p.skip.join('، ')) : null,
      card([tot]),
      old.length ? card([field('فيه ' + old.length + ' بند متسجلين قبل كده في ' + T[p.kind], G.UI.seg([{ v: '1', t: 'امسحهم وحط دول' }, { v: '0', t: 'زوّد عليهم' }], p.rep, v => { p.rep = v; }))]) : null,
      h('div', { class: 'tbl-wrap' }, h('table', { class: 'pt fimp' }, h('thead', null, h('tr', null, ['#', 'البند', 'المبلغ', 'النوع', ''].map(t => h('th', null, t)))), tb)),
      h('button', { class: 'btn soft block mt', onclick: () => { L.push({ kind: p.kind, name: '', amount: '' }); draw(); drawTot(); const e = tb.lastChild.querySelector('input'); if (e) e.focus(); } }, icon('plus'), 'سطر جديد'),
      h('button', { class: 'btn block mt', onclick: () => { const n = app.run(() => core.foundImport(app.user.id, bid, p.kind, L.map(x => ({ kind: x.kind, name: x.name, amount: CC.num(x.amount) })), old.length > 0 && p.rep === '1')); if (n) { toast('اتسجل ' + n + ' بند'); app.back(); app.refresh(); } } }, 'حفظ')];
    return page({ title: 'استيراد ' + T[p.kind], sub: br.name, back: true, body });
  };
  // from which month the new percents count
  const pctFromTxt = (core, br) => 'النسب الجديدة هتشتغل من شهر ' + monthLabel(core.pctFrom(br.id)) + '، والشهور اللي قبله زي ما هي. (يوم 1 و2 بيتحسبوا على نفس الشهر، ومن يوم 3 على الشهر اللي بعده)';
  function partnerSheet(app, br, x) {
    const core = app.core, locked = (br.partnerOps || []).some(o => o.kind !== 'pct');
    const n = inp({ value: x ? x.name : '', ph: 'الاسم' }), a = inp({ num: true, value: x && !(x.auto && !br.capFrozen) ? x.amount : '', ph: 'المبلغ' }), pc = inp({ num: true, value: x ? x.percent : '', ph: 'النسبة %' });
    const s = sheet(x ? 'تعديل شريك' : 'شريك جديد', () => [field('الاسم', n),
      locked ? h('div', { class: 'note blue' }, 'النسب بتتغير من "زيادة / سحب رأس مال" أو "نقل نسبة".') : field('النسبة %', pc), !locked && core.firstMonth(br.id) ? h('div', { class: 'note blue' }, pctFromTxt(core, br)) : null,
      field(br.capFrozen ? 'رأس المال المدفوع' : 'المبلغ (اختياري — لو سبته فاضي بيتحسب لوحده من النسبة)', a),
      h('button', { class: 'btn block', onclick: () => { if (app.run(() => core.savePartner(app.user.id, br.id, { id: x ? x.id : '', name: n.value, amount: a.value, percent: locked ? null : pc.value }), 'اتحفظ')) { s.close(); app.refresh(); } } }, 'حفظ'),
      x ? h('button', { class: 'btn redsoft block mt', onclick: async () => { if (await confirmDlg('مسح شريك', 'هتمسح ' + x.name + '؟', 'مسح', true)) { app.run(() => core.delPartner(app.user.id, br.id, x.id)); s.close(); app.refresh(); } } }, 'مسح') : null]);
  }
  // cash in hand at the start; a branch that starts in debt is typed as an amount under "مديون" (phones have no minus key)
  function openSheet(app, br) {
    const f = br.founding || {}, d = { neg: CC.num(f.openingCash) < 0 }, lbl = h('div', { class: 'muted', style: { margin: '0 4px 10px', fontSize: '12.5px' } });
    const am = inp({ num: true, ph: '0', value: f.openingCash != null ? String(Math.abs(f.openingCash)) : '' });
    const say = () => { lbl.textContent = d.neg ? 'اكتب صافي الدين: الدين كله ناقص الكاش اللي معاك. خزنة الفرع هتبدأ بالسالب. وسداد الدين بعد كده ما يتسجلش مصروف.' : 'الفلوس اللي معاك أول ما تبدأ البيع.'; }; say();
    const s = sheet('الفلوس اللي في الإيد — ' + br.name, () => [G.UI.seg([{ v: 'a', t: 'معايا فلوس' }, { v: 'b', t: 'المحل مديون' }], d.neg ? 'b' : 'a', v => { d.neg = v === 'b'; say(); }), field('المبلغ', am), lbl,
      h('button', { class: 'btn block', onclick: () => { const t = String(am.value).replace(/[−–—]/g, '-'), v = Math.abs(CC.num(t.replace(/-/g, ''))), neg = v > 0 && (d.neg || t.includes('-')); if (d.neg && !v) { toast('اكتب مبلغ الدين'); return; }
        if (app.run(() => app.core.setOpeningCash(app.user.id, br.id, neg ? -v : v), 'خزنة ' + br.name + ' اتظبطت')) { s.close(); app.refresh(); } } }, 'حفظ')]);
  }
  function capSheet(app, br) {
    const core = app.core; const d = { dir: 'in', am: {} };
    const s = sheet('زيادة / سحب رأس مال', () => {
      let P = null, err = ''; try { P = core.partnerPreview(br.id, d.dir, d.am); } catch (e) { err = e.message; }
      const prev = h('div');
      const drawPrev = () => { prev.innerHTML = ''; let Q = null, e2 = ''; try { Q = core.partnerPreview(br.id, d.dir, d.am); } catch (e) { e2 = e.message; }
        if (e2) { prev.appendChild(h('div', { class: 'note red' }, e2)); return; }
        prev.appendChild(h('div', { class: 'mbig' }, h('div', { class: 'rr' }, h('span', null, 'قيمة المحل دلوقتي'), h('b', null, fmtJ(Q.V))), h('div', { class: 'rr' }, h('span', null, 'بعد ' + (d.dir === 'in' ? 'الزيادة' : 'السحب')), h('b', null, fmtJ(Q.NV))),
          h('h4', null, 'النسب الجديدة'), Q.rows.map(r => h('div', { class: 'rr' }, h('span', null, r.name), h('b', null, 'كان ' + r.before + '% — بقى ' + r.after + '%'))))); };
      const inputs = br.partners.map(p => field(p.name, inp({ num: true, value: d.am[p.id] || '', ph: '0', oninput: e => { d.am[p.id] = e.target.value; drawPrev(); } })));
      drawPrev();
      return [G.UI.seg([{ v: 'in', t: 'زيادة (فلوس داخلة)' }, { v: 'out', t: 'سحب (فلوس خارجة)' }], d.dir, v => { d.dir = v; drawPrev(); }), inputs, prev,
        h('div', { class: 'muted', style: { margin: '0 4px 8px', fontSize: '12.5px' } }, pctFromTxt(core, br)),
        h('button', { class: 'btn block', onclick: async () => { if (!await confirmDlg('تأكيد', 'الفلوس ' + (d.dir === 'in' ? 'هتدخل' : 'هتطلع من') + ' خزنة ' + br.name + ' والنسب هتتغير.', 'تأكيد')) return; if (app.run(() => core.partnerCapital(app.user.id, br.id, d.dir, d.am), 'النسب اتغيرت')) { s.close(); app.refresh(); } } }, 'تأكيد')];
    });
  }
  function moveSheet(app, br) {
    const core = app.core; const d = { from: (br.partners[0] || {}).id, to: (br.partners[1] || {}).id, pct: '' };
    const opts = br.partners.map(p => ({ v: p.id, t: p.name + ' (' + p.percent + '%)' }));
    const s = sheet('نقل نسبة بين شريكين', () => [field('من', G.UI.select(opts, d.from, v => { d.from = v; })), field('لـ', G.UI.select(opts, d.to, v => { d.to = v; })), field('النسبة %', inp({ num: true, value: d.pct, oninput: e => { d.pct = e.target.value; } })),
      h('div', { class: 'muted', style: { margin: '0 4px 8px', fontSize: '12.5px' } }, 'الفلوس بين الشريكين برا المحل، وفلوس المحل ما بتتلمسش. ' + pctFromTxt(core, br)),
      h('button', { class: 'btn block', onclick: () => { if (app.run(() => core.partnerTransfer(app.user.id, br.id, d.from, d.to, CC.num(d.pct)), 'النسبة اتنقلت')) { s.close(); app.refresh(); } } }, 'نقل')]);
  }

  App.shareText = shareText; App.daySummaryText = summaryText;

  // ================= CODES (tab) =================
  // adjacent categories get very different colors: color index follows the category order (warm / cool alternate)
  App.famCls = code => {
    const c = CC.normCode(code || ''); const core = App.core, bid = App.branchId; let idx = -1;
    if (core && bid) { const L = core.cats(bid); let best = -1, bl = 0; L.forEach((x, i) => { if (x.prefix && c.startsWith(x.prefix) && x.prefix.length > bl) { best = i; bl = x.prefix.length; } }); idx = best; }
    if (idx < 0) { const k = CC.codeParts(c)[0] || c.charAt(0) || '?'; idx = 0; for (const ch of k) idx = (idx * 7 + ch.charCodeAt(0)) % 8; }
    return 'fam p' + (idx % 8);
  };
  App.qtyNode = v => h('span', { class: 'qn ' + (v > 0 ? 'pos' : v < 0 ? 'neg' : 'zero') }, fmt(v));
  App.screens.codes = function () {
    const app = this, core = this.core, bid = this.branchId;
    const root = this.stack.length === 1;
    const st = this._codesF || (this._codesF = { box: '', t: {}, zeros: false });
    let items = core.items(bid).slice().sort((a, b) => core.itemSort(a, b));
    if (st.zeros && !this.can('codesZero')) st.zeros = false;
    items = st.zeros ? items.filter(i => i.qty === 0) : items.filter(i => i.qty !== 0);
    const owner = this.can('categories'); const hid = it => core.isHiddenItem(it);
    if (!(owner && st.showHidden)) items = items.filter(i => !hid(i));
    const body = [];
    const BP = { top: 'cbTop', near: 'cbNear', low: 'cbLow' };
    if (['cbTop', 'cbNear', 'cbLow'].some(k => this.can(k))) {
      const cs = core.codeStats(bid);
      const boxes = [['top', 'الأكثر مبيعًا', cs.top, 'g'], ['near', 'قربت تخلص', cs.near, 'o'], ['low', 'الأقل مبيعًا', cs.low, 'r']].filter(b => this.can(BP[b[0]]));
      if (st.box && !this.can(BP[st.box])) st.box = '';
      body.push(h('div', { class: 'cbx' }, boxes.map(([k, t, set, c]) => h('div', { class: 'b ' + c + (st.box === k ? ' on' : ''), 'data-perm': BP[k], onclick: () => { vib(8); st.box = st.box === k ? '' : k; st.t = {}; app.refresh(); } },
        h('b', null, set.size), h('span', null, t)))));
      if (st.box) { const set = cs[st.box]; items = items.filter(i => set.has(i.id)); body.push(h('div', { class: 'muted', style: { margin: '-2px 8px 8px' } }, st.box === 'near' ? 'الكمية وصلت ' + cs.cfg.nearPct + '% أو أقل من آخر فاتورة مشتريات' : (st.box === 'top' ? 'أعلى ' : 'أقل ') + cs.cfg.pct + '% في كل قسم — آخر ' + cs.cfg.days + ' يوم' + ' — دوس تاني على المربع عشان تلغي الفلتر')); }
    }
    const rows = items.map(i => ({ _id: i.id, code: i.code, name: i.name, qty: i.qty, _cls: App.famCls(i.code) + (hid(i) ? ' hidrow' : '') }));
    const cols = [{ k: 'code', t: 'الكود', node: v => h('span', { class: 'bcc' }, App.Bar.codeBtn(app, v), codeChip(v)) }, { k: 'name', t: 'اسم الصنف', wrap: true }, { k: 'qty', t: 'عدد القطع', num: true, node: v => App.qtyNode(v) }];
    body.push(G.UI.dataTable({ columns: cols, rows, state: st.t, page: 100000, sums: false, pcs: true, onRow: this.can('codeCard') ? r => app.go('item', { id: r._id }) : null }));
    const actions = [];
    if (owner && core.cats(bid).some(c => c.hidden)) actions.push(circle(st.showHidden ? 'eye' : 'eyeoff', () => { vib(8); st.showHidden = !st.showHidden; st.t = {}; app.refresh(); toast(st.showHidden ? 'المخفي ظاهر دلوقتي' : 'المخفي اتخفى'); }));
    if (this.can('stockView')) actions.push(G.UI.tagp(circle('box', () => app.go('stock')), 'stockView'));
    if (this.can('purchase')) actions.push(G.UI.tagp(circle('truck', () => app.go('purchaseNew')), 'purchase'));
    return page({ title: st.zeros ? 'الأكواد اللي بالصفر' : 'الأكواد', titleOn: st.zeros, titlePerm: 'codesZero', titleClick: this.can('codesZero') ? () => { vib(8); st.zeros = !st.zeros; st.t = {}; app.refresh(); } : null, back: !root, nav: root, actions, body });
  };

  // ================= BELOW FINAL PRICE =================
  App.screens.belowFinal = function () {
    const app = this, core = this.core, bid = this.branchId;
    if (!this.can('belowFinal')) return page({ title: 'تحت السعر النهائي', back: true, body: [empty('مش معاك صلاحية', 'lock')] });
    const st = this._bfF || (this._bfF = { range: 'month', t: {} });
    const [from, to] = App.rangeOf(core, bid, st.range);
    const rows = [];
    this.db.invoices.forEach(i => {
      if (i.branchId !== bid || i.own || i.day < from || i.day > to) return;
      i.lines.forEach(l => { if (l.price < l.final) rows.push({ _id: i.id, _cls: i.status !== 'ok' ? 'cancel' : App.famCls(l.code), day: dmy(i.day), time: timeStr(i.ts), no: i.no, code: l.code, name: l.name, qty: l.qty, price: l.price, final: l.final, diff: CC.r2((l.final - l.price) * l.qty), seller: i.sellerName, by: app.userName(i.userId) }); });
    });
    rows.reverse(); rows.forEach(r => { if (r._cls !== 'cancel') r._cls = ''; }); App.dayTint(rows, 'day');
    const cols = [{ k: 'day', t: 'التاريخ' }, { k: 'time', t: 'الوقت' }, { k: 'no', t: 'رقم الفاتورة', num: true, fmt: v => String(v) }, { k: 'code', t: 'الكود', node: v => codeChip(v) }, { k: 'name', t: 'الصنف' }, { k: 'qty', t: 'العدد', num: true, sum: true },
      { k: 'price', t: 'اتباع بـ', num: true }, { k: 'final', t: 'النهائي', num: true }, { k: 'diff', t: 'الفرق', num: true, sum: true }, { k: 'seller', t: 'البائع' }, { k: 'by', t: 'الحساب الذي تم منه البيع' }];
    const body = [App.rangeChips(app, st), G.UI.dataTable({ columns: cols, rows, state: st.t, onRow: r => app.go('invoice', { id: r._id }) })];
    return page({ title: 'البيع تحت السعر النهائي', back: true, body });
  };

})(window);
