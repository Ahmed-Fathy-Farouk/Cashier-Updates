/* Sales sheet, invoices, returns/exchange, logs */
(function (G) {
  'use strict';
  const fmtJ = v => G.UI.fmtJ(v);
  const App = G.App, CC = G.CashierCore;
  const { h, icon, page, row, listCard, sec, toast, sheet, confirmDlg, alertDlg, prompt, fmt, money, vib, dayLabel, timeStr, dateTime, kv, card, field, inp, select, seg, chips, empty, sw, dataTable, circle, longPress, codeChip, dmy } = G.UI;

  const newRow = () => ({ code: '', qty: '', disc: '', voda: '', adj: '' });
  // the partners' sale has a cart of its own (app.ownCart): what is being written on the sales screen stays as it is
  const freshOwn = app => ({ branchId: app.branchId, rows: [newRow()], customer: { name: '', phone: '' }, editId: '', exchange: null, sellerId: '', own: null });
  function freshCart(app) { const prev = app.cart && app.cart.branchId === app.branchId ? app.cart.sellerId : ''; return { branchId: app.branchId, rows: [newRow()], customer: { name: '', phone: '' }, editId: '', exchange: null, sellerId: prev || app.defSeller() }; }
  function rowItem(app, r) { const c = CC.normCode(r.code); return c ? app.core.itemByCode(app.branchId, c) : null; }
  function rowCalc(app, r) {
    const it = rowItem(app, r); if (!it) return null;
    const q = Math.max(0, Math.round(CC.num(r.qty) || 0));
    const unit = CC.r2(it.price + CC.num(r.adj) - CC.num(r.disc));
    return { it, q, unit, total: CC.r2(unit * q) };
  }
  function cartTotals(app, cart) {
    let total = 0, pcs = 0, voda = 0;
    cart.rows.forEach(r => { const c = rowCalc(app, r); if (c) { total += c.total; pcs += c.q; voda += CC.num(r.voda); } });
    return { total: CC.r2(total), pcs, voda: CC.r2(voda) };
  }

  // a customer's number: 11 digits that start with 01 (Arabic digits count too)
  const latin = v => String(v || '').replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/[۰-۹]/g, d => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d)).replace(/\D/g, '');
  const okPhone = v => /^01\d{9}$/.test(latin(v)), custOk = c => !!(c && String(c.name || '').trim() && okPhone(c.phone));

  // ================= SALES (sheet) =================
  App.screens.ownSales = function () {
    if (!this.isOwner()) return page({ title: 'مبيعات للشركاء', back: true, body: [empty('لأصحاب المحل بس', 'lock')] });
    return App.screens.sales.call(this, { own: true });
  };
  App.screens.sales = function (p0) {
    const own = !!(p0 && p0.own);
    const app = this, core = this.core, br = this.br(), CK = own ? 'ownCart' : 'cart', fresh = () => (own ? freshOwn(app) : freshCart(app));
    if (!this[CK] || this[CK].branchId !== this.branchId || !this[CK].rows) this[CK] = (!own && this.loadCart()) || fresh();
    const cart = this[CK];
    const editing = cart.editId ? core.invoice(cart.editId) : null;
    const ex = cart.exchange;
    const root = this.stack.length === 1;
    const day = core.today(this.branchId);
    const colOk = c => !editing || core.canEditCol(app.user, 'invEdit', c);
    const totV = h('b', null, '0');
    const totSub = h('span');
    const exBox = h('div');
    const drawTotals = () => {
      const t = cartTotals(app, cart);
      totV.textContent = fmt(t.total) + ' ج';
      totSub.textContent = 'الإجمالي' + (t.pcs ? ' (' + t.pcs + ')' : ''); G.UI.fit(totV); if (parseFloat(totV.style.fontSize) < 16 && t.pcs) { totSub.textContent = '(' + t.pcs + ')'; G.UI.fit(totV); }
      if (ex) {
        exBox.innerHTML = '';
        const d = CC.r2(t.total - ex.credit);
        exBox.appendChild(h('div', { class: 'ex-banner' }, h('b', null, 'تبديل من فاتورة ' + ex.invoiceNo), h('br'),
          'راجع: ' + ex.code + ' × ' + ex.qty + ' = ' + fmt(ex.credit) + ' ج (' + ex.reason + ')', h('br'),
          h('b', { class: d >= 0 ? '' : 't-bad' }, d >= 0 ? 'الزبون يدفع: ' + fmt(d) + ' ج' : 'ترجّع للزبون: ' + fmt(-d) + ' ج'),
          h('div', { style: { marginTop: '6px' } }, h('button', { class: 'btn sm gray', onclick: () => { cart.exchange = null; app.refresh(); } }, 'إلغاء التبديل'))));
      }
    };
    // --- table ---
    const tbody = h('tbody');
    // the PC's wide screen has room for the item's name in its own column (view only)
    const wide = !!(G.Android && G.Android.isDesktop && G.Android.isDesktop()) && G.innerWidth >= 900;
    const table = h('table', { class: 'st' + (wide ? ' wide' : '') }, h('thead', null, h('tr', null, ['الكود'].concat(wide ? ['الصنف'] : [], ['العدد', 'السعر'].concat(own ? ['الجملة', 'الخصم', 'الإجمالي', ''] : ['الخصم', 'الإجمالي', 'ملاحظات الكاش', 'تعديل السعر', ''])).map(t => h('th', null, t)))), tbody);
    const drawRows = () => { tbody.innerHTML = ''; cart.rows.forEach((r, i) => tbody.appendChild(rowEl(r, i))); };
    const ensureEmpty = () => { const last = cart.rows[cart.rows.length - 1]; if (!last || last.code.trim()) { cart.rows.push(newRow()); tbody.appendChild(rowEl(cart.rows[cart.rows.length - 1], cart.rows.length - 1, true)); } };
    function rowEl(r, i, isNew) {
      const nm = h('div', { class: 'nm' }), nmc = h('div', { class: 'iname' });
      const code = h('input', { class: 'code', value: r.code, autocomplete: 'off', autocapitalize: 'characters' });
      const qty = h('input', { inputmode: 'numeric', value: r.qty, style: { width: '56px' } });
      const price = h('div', { class: 'ro' }, '—');
      const wh = own ? h('div', { class: 'ro' }, '—') : null; // wholesale price
      const disc = h('input', { inputmode: 'decimal', value: r.disc, placeholder: '0' });
      const tot = h('div', { class: 'ro' }, '—');
      const voda = h('input', { inputmode: 'decimal', value: r.voda, placeholder: '0' });
      const adj = h('input', { inputmode: 'decimal', value: r.adj, placeholder: '0' });
      if (editing) { const L = (el, c) => { el.setAttribute('data-perm', 'invEdit:' + c); if (!colOk(c)) { el.disabled = true; el.classList.add('lock'); } }; L(code, 'lines'); L(qty, 'lines'); L(disc, 'disc'); L(voda, 'voda'); L(adj, 'adj'); }
      const upd = () => {
        const it = rowItem(app, r); nmc.textContent = it ? it.name + ' (' + it.qty + ')' : '';
        nm.className = 'nm'; code.classList.remove('bad'); tot.style.color = '';
        if (wh) wh.textContent = it ? fmtJ(it.cost) || '0 ج' : '—';
        if (!r.code.trim()) { nm.textContent = ''; price.textContent = '—'; tot.textContent = '—'; }
        else if (!it) { nm.textContent = 'كود مش موجود'; nm.className = 'nm bad'; code.classList.add('bad'); price.textContent = '—'; tot.textContent = '—'; }
        else {
          const c = rowCalc(app, r);
          nm.textContent = wide ? '' : it.name + ' (' + it.qty + ')';
          price.textContent = fmtJ(it.price);
          tot.textContent = fmtJ(c.total);
          if (own) { if (c.unit < it.cost) { tot.style.color = 'var(--bad)'; nm.textContent = 'أقل من الجملة'; nm.className = 'nm bad'; } }
          else if (c.unit < it.final) { tot.style.color = 'var(--bad)'; nm.textContent = 'أقل من النهائي ' + fmtJ(it.final); nm.className = 'nm bad'; }
        }
        drawTotals();
      };
      code.addEventListener('input', () => { r.code = code.value; if (r.code.trim() && !r.qty) { r.qty = '1'; qty.value = '1'; } if (!r.code.trim()) { r.qty = ''; qty.value = ''; } upd(); ensureEmpty(); });
      code.addEventListener('change', () => { r.code = CC.normCode(code.value); code.value = r.code; upd(); });
      code.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); r.code = CC.normCode(code.value); code.value = r.code; upd(); const idx = cart.rows.indexOf(r); const nxt = tbody.children[idx + 1]; if (nxt) nxt.querySelector('input').focus(); } });
      [[qty, 'qty'], [disc, 'disc'], [voda, 'voda'], [adj, 'adj']].forEach(([el, k]) => el.addEventListener('input', () => { r[k] = el.value; upd(); }));
      const del = h('button', { class: 'ib', style: { width: '36px', height: '36px' }, onclick: () => { vib(10); const idx = cart.rows.indexOf(r); if (idx >= 0) cart.rows.splice(idx, 1); if (!cart.rows.length) cart.rows.push(newRow()); drawRows(); ensureEmpty(); drawTotals(); } }, icon('x'));
      setTimeout(upd, 0);
      return h('tr', { class: isNew ? 'new' : '' }, h('td', null, code, nm), wide ? h('td', { class: 'tdn' }, nmc) : null, h('td', null, qty), h('td', null, price), own ? h('td', null, wh) : null, h('td', null, disc), h('td', null, tot), own ? null : h('td', null, voda), own ? null : h('td', null, adj), h('td', null, del));
    }
    drawRows(); ensureEmpty();
    const phone = !G.CashierPrint.isPC();
    // one piece read by the scanner or the camera
    app._saleAdd = own || !colOk('lines') ? null : it => {
      const r = cart.rows.find(x => (rowItem(app, x) || {}).id === it.id);
      if (r) r.qty = String(Math.max(0, Math.round(CC.num(r.qty))) + 1);
      else { const e = cart.rows.findIndex(x => !x.code.trim()); cart.rows.splice(e < 0 ? cart.rows.length : e, e < 0 ? 0 : 1, Object.assign(newRow(), { code: it.code, qty: '1' })); }
      drawRows(); ensureEmpty(); drawTotals(); const tr = tbody.children[cart.rows.findIndex(x => (rowItem(app, x) || {}).id === it.id)]; if (tr) { tr.classList.add('scn'); if (tr.scrollIntoView && !phone) tr.scrollIntoView({ block: 'nearest' }); }
      app.saveCart(); return true;
    };
    app._saleTot = () => cartTotals(app, cart);

    // --- customer ---
    const custInfo = h('div');
    if (own) { if (!cart.own) cart.own = editing ? editing.own : null; }
    else if (!cart.sellerId || !core.user(cart.sellerId)) cart.sellerId = editing ? editing.sellerId : app.defSeller();
    const phoneIn = inp({ tel: true, ph: 'رقم تليفون العميل', value: cart.customer.phone, oninput: () => { cart.customer.phone = phoneIn.value; phoneIn.classList.remove('need'); showCust(); } });
    const nameIn = inp({ ph: 'اسم العميل', value: cart.customer.name, oninput: () => { cart.customer.name = nameIn.value; nameIn.classList.remove('need'); } });
    if (!colOk('customer')) [phoneIn, nameIn].forEach(e => { e.disabled = true; e.classList.add('lock'); });
    function showCust() {
      custInfo.innerHTML = '';
      const st = core.customerStats(app.branchId, phoneIn.value); if (!st) return;
      if (st.excluded) { custInfo.appendChild(h('div', { class: 'note blue' }, 'الرقم ده مستثنى من حسابات الزباين')); return; }
      if (!st.count) { custInfo.appendChild(h('div', { class: 'note blue' }, 'عميل جديد')); return; }
      if (st.name && !nameIn.value) { nameIn.value = st.name; cart.customer.name = st.name; }
      custInfo.appendChild(h('div', { class: 'note green' }, h('b', null, (st.name || 'عميل') + ' — عميل قديم'), h('br'),
        'اشترى ' + st.count + ' مرة بإجمالي ' + money(st.total) + ' — ' + st.pieces + ' قطعة', h('br'),
        h('div', { class: 'cdates' }, 'تواريخ الشراء (' + st.dates.length + '): ' + st.dates.map(dmy).join('، '))));
    }
    setTimeout(showCust, 0);

    // --- save ---
    // a double tap can't save the same invoice twice: the invoice being written is saved once, then a new one starts
    async function doSave(print) {
      if (cart._saving || cart._saved || (app[CK] && app[CK] !== cart)) return;
      cart._saving = true;
      try { if (await doSave0(print)) cart._saved = true; } finally { cart._saving = false; }
    }
    async function doSave0(print) {
      const filled = cart.rows.filter(r => r.code.trim());
      if (!filled.length) { toast('اكتب كود صنف'); return; }
      if (own && !cart.own) { toast('اختار الشريك الأول'); ownSheet(app, cart, () => app.refresh()); return; }
      if (!own && (!cart.sellerId || !core.user(cart.sellerId))) { toast('اختار البائع الأول'); sellerSheet(app, cart, () => app.refresh()); return; }
      const bad = filled.filter(r => !rowItem(app, r)); if (bad.length) { alertDlg('كود غلط', 'الأكواد دي مش موجودة: ' + bad.map(r => r.code).join('، ')); return; }
      const zero = filled.filter(r => !(Math.round(CC.num(r.qty)) > 0)); if (zero.length) { alertDlg('العدد', 'اكتب العدد للكود ' + zero[0].code); return; }
      const lines = filled.map(r => ({ itemId: rowItem(app, r).id, qty: Math.round(CC.num(r.qty)), disc: CC.num(r.disc), adj: CC.num(r.adj), voda: CC.num(r.voda) }));
      const need = {}; lines.forEach(l => need[l.itemId] = (need[l.itemId] || 0) + l.qty);
      const short = Object.keys(need).filter(id => { const it = core.item(id); const back = editing ? editing.lines.filter(x => x.itemId === id).reduce((s, x) => s + x.qty, 0) : 0; return need[id] > it.qty + back; });
      if (short.length && !await confirmDlg('الكمية مش كفاية', 'المخزن مش فيه الكمية دي من: ' + short.map(id => core.item(id).code + ' (' + core.item(id).qty + ')').join('، ') + '\nتكمل برضه؟', 'كمّل')) return;
      const customer = { name: String(cart.customer.name || '').trim(), phone: latin(cart.customer.phone) };
      // the setting: nothing is saved or printed before the customer's name and number are written. An exchange keeps its first invoice's customer
      if (!own && !ex && colOk('customer') && App.receiptCfg(app.db, app.branchId).needCust && (!editing || custOk(editing.customer))) {
        const nOk = !!customer.name, pOk = okPhone(customer.phone); nameIn.classList.toggle('need', !nOk); phoneIn.classList.toggle('need', !pOk);
        if (!nOk || !pOk) { vib(60); toast(!nOk && !pOk ? 'اكتب اسم العميل ورقم التليفون' : !nOk ? 'اكتب اسم العميل' : 'رقم التليفون لازم 11 رقم ويبدأ بـ 01'); (nOk ? phoneIn : nameIn).focus(); return; }
      }
      let res;
      if (ex) {
        const t = cartTotals(app, cart); const d = CC.r2(t.total - ex.credit);
        if (!await confirmDlg('تأكيد التبديل', d >= 0 ? 'الزبون يدفع ' + fmt(d) + ' ج' : 'ترجّع للزبون ' + fmt(-d) + ' ج من الدرج', 'تأكيد')) return;
        res = app.run(() => ex.old ? core.createOldReturn({ branchId: app.branchId, userId: app.user.id, oldNo: ex.oldNo, oldDate: ex.oldDate, items: ex.items, reason: ex.reason, exchange: { lines, sellerId: cart.sellerId } })
          : core.createReturn({ invoiceId: ex.invoiceId, userId: app.user.id, byId: ex.byId || cart.sellerId, items: [{ lineIdx: ex.lineIdx, qty: ex.qty }], reason: ex.reason, exchange: { lines, sellerId: cart.sellerId } }));
        if (!res) return;
        toast('التبديل اتسجل — فاتورة ' + (core.invoice(res.exchangeInvoiceId) || {}).no);
      } else if (editing) {
        res = await app.runMoney(box => core.editInvoice(editing.id, app.user.id, Object.assign({ lines, customer, ts: cart.editTs || editing.ts, box }, own ? { own: cart.own } : { sellerId: cart.sellerId })));
        if (!res) return;
        toast('فاتورة ' + res.no + ' اتعدلت');
      } else {
        res = app.run(() => core.createSale(Object.assign({ branchId: app.branchId, userId: app.user.id, lines, customer }, own ? { own: cart.own } : { sellerId: cart.sellerId })));
        if (!res) return;
        toast('فاتورة ' + res.no + ' اتحفظت — ' + fmt(res.total) + ' ج' + (own ? ' دخلت الخزنة' : ''));
      }
      vib(30);
      if (print) setTimeout(() => App.printReceipt(app, ex ? core.invoice(res.exchangeInvoiceId) : res), 2300);
      app[CK] = fresh();
      if (editing && !root) { app.back(); return true; }
      app.refresh(); return true;
    }

    // --- head (compact grid) ---
    const sellerName = own ? (cart.own ? cart.own.name : 'اختار الشريك') : cart.sellerId && core.user(cart.sellerId) ? core.user(cart.sellerId).name : 'اختار البائع';
    const head = h('div', { class: 'shd' },
      h('div', { class: 'c1' },
        h('div', { class: 'pr' }, app.brPill('cell blue'), h('div', { class: 'cell' }, own ? '' : 'فاتورة ', h('b', { style: { marginRight: '4px' } }, editing ? editing.no : own ? 'ش' + ((br.seq.own || 0) + 1) : br.seq.invoice + 1))),
        editing ? h('div', { class: 'cell' + (colOk('date') ? ' tap' : ''), onclick: colOk('date') ? () => {
          const din = h('input', { class: 'inp', type: 'datetime-local', value: CC.cairoInput(cart.editTs || editing.ts) });
          const sd = sheet('تاريخ ووقت الفاتورة', () => [field(null, din), h('button', { class: 'btn block', onclick: () => { const t = CC.cairoToTs(din.value); if (t) { cart.editTs = t; sd.close(); app.refresh(); } } }, 'تمام')]);
        } : null }, dayLabel(core.bizDay(this.branchId, cart.editTs || editing.ts)) + (colOk('date') ? ' ✎' : '')) : h('div', { class: 'cell' }, dayLabel(day))),
      h('div', { class: 'c2' },
        h('div', { class: 'cell sel tap' + (colOk('seller') ? '' : ' lock'), onclick: () => (own ? ownSheet : sellerSheet)(app, cart, () => app.refresh()) }, h('b', { style: { overflow: 'hidden', textOverflow: 'ellipsis' } }, sellerName), h('span', null, '▾')),
        h('div', { class: 'cell tot' }, totSub, totV)),
      own ? h('div', { class: 'c3' }, circle('back', () => app.back()), circle('search', () => searchSheet(app, 'item', cart)), circle('list', () => app.go('ownLog'))) : h('div', { class: 'c3' },
        circle('search', () => searchSheet(app)),
        this.can('closing') ? G.UI.tagp(circle('drawer', () => daySheet(app)), 'closing') : h('div', { style: { height: '32px' } }),
        this.can('salesLog') ? G.UI.tagp(circle('list', () => app.go('salesLog')), 'salesLog') : h('div', { style: { height: '32px' } })));
    head.querySelectorAll('.ci').forEach(b => b.classList.add('sm'));
    const held = (this.db.settings.held || []).filter(x => x.branchId === this.branchId);
    const body = [
      own ? h('div', { class: 'note green' }, 'مبيعات للشركاء — الفلوس بتدخل الخزنة على طول') : null,
      editing ? h('div', { class: 'note blue' }, 'بتعدّل فاتورة رقم ' + editing.no) : null,
      exBox,
      h('div', { class: 'tbl-wrap' }, table),
      own ? null : h('div', { class: 'g2' }, nameIn, phoneIn), custInfo,
      h('div', { class: 'b3' }, h('button', { class: 'btn', onclick: () => doSave(false) }, icon('check'), editing ? 'حفظ التعديل' : 'حفظ'), h('button', { class: 'btn soft', onclick: () => doSave(true) }, 'حفظ وطباعة'),
        h('button', { class: 'btn gray', onclick: () => { vib(); const last = core.db.invoices.filter(i => i.branchId === app.branchId && i.status === 'ok' && !!i.own === own).reduce((a, i) => (!a || i.ts > a.ts ? i : a), null); if (!last) { toast('لسه مفيش فواتير في الفرع ده'); return; } toast('بيطبع فاتورة ' + last.no); App.printReceipt(app, last); } }, 'طباعة آخر فاتورة')),
      (editing || ex) ? h('button', { class: 'btn redsoft block', onclick: async () => { if (await confirmDlg(editing ? 'إلغاء التعديل' : 'إلغاء التبديل', 'هتخرج من غير ما تحفظ؟', 'أيوه', true)) { app[CK] = fresh(); if (editing && !root) app.back(); else app.refresh(); } } }, editing ? 'إلغاء التعديل' : 'إلغاء التبديل')
        : (!own && app.can('hold') ? h('div', { class: phone ? 'b3 hb' : 'g2', 'data-perm': 'hold' }, h('button', { class: 'btn gray', onclick: () => { if (!cart.rows.some(r => r.code.trim())) { toast('الفاتورة فاضية'); return; } hold(app); } }, icon('clock'), 'تعليق الفاتورة'), h('button', { class: 'btn gray', onclick: () => holdSheet(app) }, 'الفواتير المعلقة' + (held.length ? ' (' + held.length + ')' : '')), phone ? h('button', { class: 'btn soft', onclick: () => { vib(8); App.scanSale(app); } }, App.Bar.icon('cam', 19), 'مسح باركود') : null)
        : !own && phone ? h('button', { class: 'btn soft block', onclick: () => { vib(8); App.scanSale(app); } }, App.Bar.icon('cam', 19), 'مسح باركود') : null)
    ];
    drawTotals();
    return page({ head, back: own ? false : !root, nav: root, body });
  };

  function ownSheet(app, cart, onPick) {
    const s = sheet('اختار الشريك', () => { const L = app.core.ownPeople(app.branchId);
      return h('div', { class: 'dd', style: { maxHeight: 'none', boxShadow: 'none', margin: 0, background: 'var(--card2)' } }, L.map(p => h('div', { class: 'it' + (cart.own && cart.own.id === p.id ? ' on' : ''), onclick: () => { cart.own = p; vib(10); s.close(); onPick(); } }, h('span', null, p.name)))); });
  }
  function sellerSheet(app, cart, onPick) {
    const canAdd = app.can('sellerAdd'), canDel = app.can('sellerDel'); let delMode = null;
    const s = sheet('اختار البائع', () => {
      const list = app.core.smartOrder(app.branchId, 'sel', app.core.sellersFor(app.branchId));
      const boss = app.core.isMain(app.realUser || app.user);
      const box = h('div', { class: 'dd', style: { maxHeight: 'none', boxShadow: 'none', margin: 0, background: 'var(--card2)' } });
      if (boss && list.length > 1) G.UI.sortable(box, '.it[data-id]', ord => { app.run(() => app.core.setOrder((app.realUser || app.user).id, app.branchId, 'sel', ord.map(r => r.dataset.id))); s.refresh(); });
      list.forEach(u => {
        const it = h('div', { class: 'it' + (u.id === cart.sellerId ? ' on' : ''), 'data-id': u.id, onclick: () => { if (delMode === u.id) { delMode = null; s.refresh(); return; } cart.sellerId = u.id; vib(10); s.close(); onPick(); } },
          h('span', null, u.name), boss && list.length > 1 && delMode !== u.id ? G.UI.sortHandle() : null,
          delMode === u.id ? h('button', { class: 'x', onclick: async e => { e.stopPropagation(); const w = (u.branches || []).length > 1 ? await app.askBranches('مسح ' + u.name, 'تمسحه من كل الفروع ولا من الفرع ده بس؟') : 'one'; if (w && (w === 'all' || await confirmDlg('مسح البائع', 'هتمسح ' + u.name + ' من قايمة البائعين؟', 'امسح', true))) { if (app.run(() => app.core.removeSeller(app.user.id, app.branchId, u.id, w === 'all'), 'اتمسح')) { if (cart.sellerId === u.id) cart.sellerId = app.defSeller(); delMode = null; s.refresh(); onPick(); } } } }, '✕') : null);
        if (canDel && u.role !== 'owner' && u.id !== app.user.id) longPress(it, () => { delMode = u.id; s.refresh(); });
        box.appendChild(it);
      });
      if (canAdd) box.appendChild(h('div', { class: 'it add', 'data-perm': 'sellerAdd', onclick: async () => { const n = await prompt('بائع جديد', 'اسم البائع', { ok: 'إضافة' }); if (n === null || !n.trim()) return;
        const sim = await app.similarAsk(app.db.users.filter(x => x.nameOnly && !x.deleted), n, 'البائع'); if (!sim) return;
        const w = await app.askBranches('إضافة ' + (sim.k === 'same' ? sim.m.name : n.trim()), 'يتضاف في كل الفروع ولا في الفرع ده بس؟'); if (!w) return;
        const u = app.run(() => app.core.addSeller(app.user.id, app.branchId, sim.k === 'same' ? sim.m.name : n, sim.k !== 'same', w === 'all')); if (u) { cart.sellerId = u.id; s.close(); onPick(); toast('اتضاف ' + u.name); } } }, '＋ إضافة بائع'));
      return [box, canDel ? h('div', { class: 'muted', 'data-perm': 'sellerDel', style: { margin: '10px 6px', padding: '6px 34px 6px 6px' } }, 'مسح بائع: دوس كتير على اسمه') : null];
    });
  }
  App.sellerSheet = sellerSheet;

  function hold(app) {
    const st = app.db.settings; st.held = st.held || [];
    st.held.push({ id: CC.uid(), ts: CC.clock(), branchId: app.branchId, userId: app.user.id, cart: JSON.parse(JSON.stringify(app.cart)) });
    app.cart = freshCart(app); app.save(); toast('الفاتورة اتعلّقت'); app.refresh();
  }
  function holdSheet(app) {
    const st = app.db.settings; st.held = st.held || [];
    sheet('الفواتير المعلّقة', s => {
      const list = st.held.filter(x => x.branchId === app.branchId && x.cart && x.cart.rows);
      if (!list.length) return empty('مفيش فواتير معلّقة', 'clock');
      return listCard(list.map(x => {
        const t = cartTotals(app, x.cart);
        return row({ icon: 'clock', color: 'c-orange', title: x.cart.rows.filter(r => r.code).map(r => r.code).join('، ') || 'فاتورة', sub: timeStr(x.ts) + ' — ' + app.userName(x.userId) + (x.cart.customer.name ? ' — ' + x.cart.customer.name : ''), end: fmtJ(t.total),
          right: h('button', { class: 'ib', onclick: e => { e.stopPropagation(); st.held.splice(st.held.indexOf(x), 1); app.save(); s.refresh(); } }, icon('trash')),
          onclick: () => {
            if (app.cart && app.cart.rows && app.cart.rows.some(r => r.code.trim()) && !app.cart.editId && !app.cart.exchange) hold(app);
            st.held.splice(st.held.indexOf(x), 1); app.cart = x.cart; app.cart.editId = ''; app.cart.exchange = null; app.save(); s.close(); app.refresh();
          } });
      }));
    });
  }

  // ---------- day summary (تقفيل اليوم) ----------
  function daySheet(app) {
    const core = app.core, bid = app.branchId; const day = core.today(bid);
    const s = core.daySummary(bid, day);
    const sellers = Object.values(s.sellers);
    sheet('تقفيل اليوم — ' + dayLabel(day), () => [
      App.dayCard(s), App.dayExtra(s),
      h('div', { class: 'note blue' }, 'اليوم بيتقفل لوحده مع بداية اليوم الجديد، والفلوس بتتحسب إنها اتنقلت لصاحب المحل.'),
      h('button', { class: 'btn gray block', onclick: () => App.shareDay(app, s, bid) }, icon('share'), 'مشاركة (صورة)')
    ]);
  }
  App.daySheet = daySheet;
  // day summary card: expenses red, returns yellow, cash and Vodafone green
  // day close: big card of 6 tiles + big card of 3 piece tiles (same look on screen and in the shared image)
  App.dayCard = s => {
    const t = (l, v, c) => h('div', { class: 'dt3 ' + (c || '') }, h('small', null, l), h('b', null, v));
    const inT = (s.pieces || 0) - (s.excluded || 0);
    return h('div', null,
      h('div', { class: 'mbig' }, h('div', { class: 'dgrid' }, t('المبيعات', G.UI.fmtB(s.sales)), t('المرتجعات', G.UI.fmtB(s.returns), 'y'), t('المصاريف', G.UI.fmtB(s.expenses + (s.purDrawer || 0)), 'r'),
        t('صافي الإيراد', G.UI.fmtB(s.revenue), 'n'), t('فودافون كاش', G.UI.fmtB(s.voda), 'g'), t('النقدي', G.UI.fmtB(s.cashNet), 'g'))),
      h('div', { class: 'mbig' }, h('div', { class: 'dgrid' }, t('إجمالي القطع المباعة', fmt(s.pieces || 0)), t('داخل التارجت', fmt(inT)), t('خارج التارجت', fmt(s.excluded || 0)))));
  };
  App.dayExtra = s => {
    const sellers = Object.values(s.sellers || {});
    const out = [h('div', { class: 'mbig' }, h('h4', null, 'التارجت بتاع الكل'), sellers.length ? h('table', { class: 'dtab' }, h('tr', null, ['البائع', 'القطع', 'تارجت 1', 'تارجت 2', 'خصم', 'الصافي'].map(x => h('th', null, x))),
      sellers.map(x => h('tr', null, h('td', null, x.name), h('td', null, x.eligible), h('td', null, fmtJ(x.t1)), h('td', null, fmtJ(x.t2)), h('td', null, fmtJ(x.ded)), h('td', null, h('b', null, fmtJ(x.net)))))) : h('div', { class: 'muted center', style: { padding: '10px' } }, 'محدش باع'))];
    const ek = Object.keys(s.expByCat || {});
    const rr = L => L.map(([k, v]) => h('div', { class: 'rr' }, h('span', null, k), h('b', null, fmtJ(v))));
    const dr = ek.map(k => [k, s.expByCat[k]]).concat((s.purs || []).map(p => ['فاتورة مشتريات رقم ' + p.no, p.v]));
    if (dr.length) out.push(h('div', { class: 'mbig' }, h('h4', null, 'المصاريف'), rr(dr)));
    const sk = Object.keys(s.safeByCat || {});
    if (sk.length) out.push(h('div', { class: 'mbig safeexp' }, h('h4', null, 'مصاريف من الخزنة (بعيد عن حساب الدرج)'), rr(sk.map(k => [k, s.safeByCat[k]]).concat(sk.length > 1 ? [['الإجمالي', s.expSafe]] : []))));
    return out;
  };
  // the same day close as a PNG
  App.dayImage = (app, s, bid, sub) => {
    const F = G.ReportImg.fmt, FJ = G.ReportImg.fmtJ, br = app.core.branch(bid);
    const sellers = Object.values(s.sellers || {});
    const blocks = [
      { tiles: [{ l: 'المبيعات', v: FJ(s.sales) }, { l: 'المرتجعات', v: FJ(s.returns), k: 'y' }, { l: 'المصاريف', v: FJ(CC.r2(s.expenses + (s.purDrawer || 0))), k: 'r' }, { l: 'صافي الإيراد', v: FJ(s.revenue), k: 'n' }, { l: 'فودافون كاش', v: FJ(s.voda), k: 'g' }, { l: 'النقدي', v: FJ(s.cashNet), k: 'g' }] },
      { tiles: [{ l: 'إجمالي القطع المباعة', v: F(s.pieces || 0) }, { l: 'داخل التارجت', v: F((s.pieces || 0) - (s.excluded || 0)) }, { l: 'خارج التارجت', v: F(s.excluded || 0) }] },
      { h: 'التارجت بتاع الكل', table: { head: ['البائع', 'القطع', 'تارجت 1', 'تارجت 2', 'خصم', 'الصافي'], rows: sellers.map(x => [x.name, x.eligible, FJ(x.t1), FJ(x.t2), FJ(x.ded), FJ(x.net)]) }, note: sellers.length ? '' : 'محدش باع' }];
    const ek = Object.keys(s.expByCat || {}); const dr = ek.map(k => ({ l: k, v: FJ(s.expByCat[k]) })).concat((s.purs || []).map(p => ({ l: 'فاتورة مشتريات رقم ' + p.no, v: FJ(p.v) }))); if (dr.length) blocks.push({ h: 'المصاريف', rows: dr });
    const sk = Object.keys(s.safeByCat || {}); if (sk.length) blocks.push({ h: 'مصاريف من الخزنة (بعيد عن حساب الدرج)', rows: sk.map(k => ({ l: k, v: FJ(s.safeByCat[k]) })) });
    return G.ReportImg.doc({ title: 'تقفيل يوم — ' + br.name, sub: dayLabel(s.day) + ' ' + s.day.slice(0, 4) + (sub ? ' — ' + sub : ''), blocks });
  };
  App.shareDay = (app, s, bid, sub) => {
    let u; try { u = App.dayImage(app, s, bid, sub); } catch (e) { alertDlg('تنبيه', 'مقدرتش أعمل الصورة: ' + e.message); return; }
    const A = G.Android; if (A && A.shareImages) { if (!A.shareImages(u, 'مشاركة التقفيل')) toast('مقدرتش أشارك'); return; }
    const a = document.createElement('a'); a.href = u; a.download = 'Cashier-day-' + s.day + '.png'; document.body.appendChild(a); a.click(); a.remove(); toast('الصورة اتنزلت');
  };


  // ---------- search sheet ----------
  function searchSheet(app, mode, ownCart) {
    mode = mode || 'item';
    const s = sheet('بحث', () => {
      const out = h('div');
      const input = inp({ ph: mode === 'item' ? 'الكود أو اسم الصنف' : 'رقم الفاتورة' });
      if (mode === 'inv') input.setAttribute('inputmode', 'numeric');
      const run = () => {
        out.innerHTML = '';
        const q = input.value.trim(); if (!q) return;
        if (mode === 'item') {
          const qc = CC.normCode(q);
          const list = app.core.items(app.branchId).filter(i => i.code.startsWith(qc) || i.name.includes(q)).sort((a, b) => ((b.code === qc) - (a.code === qc)) || a.code.localeCompare(b.code, 'en', { numeric: true })).slice(0, 30);
          if (!list.length) { out.appendChild(empty('مفيش صنف كده', 'search')); return; }
          out.appendChild(listCard(list.map(it => row({ icon: h('b', { style: { fontSize: '11.5px' } }, it.code), color: it.qty > 0 ? 'c-blue' : 'c-red', title: it.name, sub: 'السعر ' + fmtJ(it.price) + ' — النهائي (الأقارب والعاملين) ' + fmtJ(it.final), end: it.qty, endSub: 'قطعة',
            onclick: ownCart ? () => { const at = ownCart.rows.findIndex(r => !r.code.trim()), r = Object.assign(newRow(), { code: it.code, qty: '1' }); if (at >= 0) ownCart.rows.splice(at, 1, r); else ownCart.rows.push(r); s.close(); app.refresh(); toast(it.code + ' اتضاف للفاتورة'); } : app.can('sell') ? () => {
              if (!app.cart || app.cart.branchId !== app.branchId || !app.cart.rows) app.cart = freshCart(app);
              const rows = app.cart.rows; const emptyIdx = rows.findIndex(r => !r.code.trim());
              const r = { code: it.code, qty: '1', disc: '', voda: '', adj: '' };
              if (emptyIdx >= 0) rows.splice(emptyIdx, 1, r); else rows.push(r);
              s.close(); if (app.tabName !== 'sales' || app.stack.length > 1) app.tab('sales'); else app.refresh(); toast(it.code + ' اتضاف للفاتورة');
            } : null }))));
        } else {
          const found = App.findInvs(app, app.branchId, q);
          if (!found.length) { out.appendChild(empty('مفيش فاتورة بالرقم ده', 'receipt')); return; }
          if (found.length > 1) { out.appendChild(App.invChoice(app, found, x => { out.innerHTML = ''; out.appendChild(invoicePanel(app, x, () => s.close())); })); return; }
          out.appendChild(invoicePanel(app, found[0], () => s.close()));
        }
      };
      input.addEventListener('input', () => { if (mode === 'item') run(); });
      input.addEventListener('keydown', e => { if (e.key === 'Enter') run(); });
      setTimeout(() => input.focus(), 350);
      return [ownCart ? null : seg([{ v: 'item', t: 'بحث عن صنف' }, { v: 'inv', t: 'بحث عن فاتورة' }], mode, v => { mode = v; s.refresh(); }),
        h('div', { style: { display: 'flex', gap: '8px', marginBottom: '12px' } }, h('div', { style: { flex: 1 } }, input), mode === 'inv' ? h('button', { class: 'btn', style: { height: '52px' }, onclick: run }, icon('search')) : null),
        out];
    });
  }
  App.searchSheet = searchSheet;

  // ---------- invoice lines panel with return / exchange buttons ----------
  function invoicePanel(app, inv, onAction) {
    const core = app.core;
    const chk = core.returnCheck(app.user, inv);
    const canRet = inv.status === 'ok' && chk.ok;
    const wrap = h('div');
    wrap.appendChild(h('div', { class: 'info-row' },
      h('div', { class: 'pill' }, 'فاتورة:', h('b', null, inv.no)), h('div', { class: 'pill' }, h('b', null, dayLabel(inv.day))),
      h('div', { class: 'pill' }, inv.own ? 'الشريك:' : 'البائع:', h('b', null, inv.sellerName)), inv.customer && inv.customer.name ? h('div', { class: 'pill' }, 'العميل:', h('b', null, inv.customer.name)) : null,
      h('div', { class: 'pill' }, 'الإجمالي:', h('b', null, fmtJ(inv.total)))));
    if (inv.status !== 'ok') wrap.appendChild(h('div', { class: 'note red' }, 'الفاتورة دي ملغية'));
    else if (inv.exchangeOf && chk.ok) wrap.appendChild(h('div', { class: 'note blue' }, 'دي فاتورة تبديل، وينفع ترجع أو تتبدل تاني عادي'));
    else if (!chk.ok && core.can(app.user, 'ret')) wrap.appendChild(h('div', { class: 'note red' }, chk.msg));
    else if (chk.late) wrap.appendChild(h('div', { class: 'note' }, 'الفاتورة عدّت مدة المرتجع، بس انت معاك صلاحية'));
    const box = h('div', { class: 'card tight' });
    inv.lines.forEach((l, idx) => {
      const avail = l.qty - l.ret;
      box.appendChild(h('div', { class: 'line', style: { flexWrap: 'wrap' } },
        h('div', { style: { flex: '1 1 100%', minWidth: 0 } },
          h('div', { style: { display: 'flex', justifyContent: 'space-between', gap: '8px' } }, h('b', null, l.code), h('span', { class: 'muted', style: { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, l.name)),
          h('div', { class: 'info-row', style: { margin: '8px 0 0', gap: '6px' } },
            h('div', { class: 'pill', style: { boxShadow: 'none', background: 'var(--card2)' } }, 'العدد:', h('b', null, l.qty + (l.ret ? ' (رجع ' + l.ret + ')' : ''))),
            h('div', { class: 'pill', style: { boxShadow: 'none', background: 'var(--card2)' } }, 'الإجمالي:', h('b', null, fmt(l.qty * l.price))),
            h('div', { class: 'pill', style: { boxShadow: 'none', background: 'var(--card2)' } }, 'الحتة:', h('b', null, fmtJ(l.price))))),
        canRet ? h('div', { style: { display: 'flex', gap: '8px', flex: '1 1 100%', marginTop: '8px' } }, avail > 0 ? [
          h('button', { class: 'btn sm redsoft', style: { flex: 1 }, onclick: () => returnSheet(app, inv, idx, 'return', onAction) }, icon('ret'), 'مرتجع'),
          app.can('sell') && !inv.own ? h('button', { class: 'btn sm soft', style: { flex: 1, background: 'var(--purpleSoft)', color: 'var(--purple)' }, onclick: () => returnSheet(app, inv, idx, 'exchange', onAction) }, icon('swap'), 'تبديل') : null]
          : h('span', { class: 'muted' }, 'القطع دي رجعت كلها')) : null));
    });
    wrap.appendChild(box);
    if (app.isOwnerOrViewer()) wrap.appendChild(h('button', { class: 'btn gray block', onclick: () => { if (onAction) onAction(); app.go('invoice', { id: inv.id }); } }, 'تفاصيل الفاتورة'));
    return wrap;
  }
  App.invoicePanel = invoicePanel;

  // return reasons: tap = choose, long press / right click = edit or delete, + = add (needs retReasons access)
  function reasonChips(app, br, get, set) {
    const wrap = h('div', { class: 'rsn' });
    const can = app.can('retReasons');
    const draw = () => {
      wrap.innerHTML = '';
      (br.returnReasons || []).forEach((r, i) => {
        const b = h('button', { class: 'chip' + (get() === r ? ' on' : ''), onclick: () => { vib(8); set(r); draw(); } }, r);
        if (can) G.UI.longPress(b, () => reasonEdit(app, br, i, () => { if (get() === r && !br.returnReasons.includes(r)) set(''); draw(); }));
        wrap.appendChild(b);
      });
      if (can) wrap.appendChild(h('button', { class: 'chip add', 'data-perm': 'retReasons', onclick: async () => { const n = await prompt('سبب جديد', 'السبب', { ok: 'إضافة' }); if (n === null || !n.trim()) return;
        const sim = await app.similarAsk((br.returnReasons || []).map(x => ({ name: x })), n, 'السبب'); if (!sim) return; if (sim.k === 'same') { set(sim.m.name); draw(); return; } br.returnReasons = (br.returnReasons || []).concat([n.trim()]); app.core.log(br.id, app.user.id, 'settings', 'add', 'سبب مرتجع جديد: ' + n.trim(), { title: 'أسباب المرتجع', changes: [{ l: 'سبب جديد', t: n.trim() }] }); app.save(); set(n.trim()); draw(); } }, '＋'));
    };
    draw();
    return [wrap, can ? h('div', { class: 'muted', style: { margin: '-6px 6px 10px' } }, 'دوس كتير على أي سبب عشان تعدّله أو تمسحه') : null];
  }
  function reasonEdit(app, br, i, done) {
    const old = br.returnReasons[i]; const ti = inp({ value: old });
    const s = sheet('تعديل السبب', () => [field(null, ti),
      h('button', { class: 'btn block', onclick: () => { const v = ti.value.trim(); if (!v) return; br.returnReasons[i] = v; app.core.log(br.id, app.user.id, 'settings', 'edit', 'تعديل سبب مرتجع', { title: 'أسباب المرتجع', changes: [{ l: 'السبب', f: old, t: v }] }); app.save(); s.close(); done(); } }, 'حفظ'),
      h('button', { class: 'btn redsoft block mt', onclick: () => { br.returnReasons.splice(i, 1); app.core.log(br.id, app.user.id, 'settings', 'delete', 'مسح سبب مرتجع', { title: 'أسباب المرتجع', changes: [{ l: 'اتمسح', t: old }] }); app.save(); s.close(); done(); } }, 'مسح السبب')]);
  }
  App.reasonChips = reasonChips;
  // color rows by day: every day one tint, next day another
  App.dayTint = (rows, key) => { let last = null, n = -1; rows.forEach(r => { const d = r[key]; if (d !== last) { n++; last = d; } r._cls = ((r._cls || '') + ' fam d' + (n % 6)).trim(); }); return rows; };
  function returnSheet(app, inv, idx, kind, onDone) {
    const core = app.core, br = core.branch(inv.branchId), l = inv.lines[idx];
    const avail = l.qty - l.ret;
    let q = 1, reason = '', byId = app.user.id;
    const qEl = h('span', null, '1');
    const amt = h('b', { style: { fontSize: '22px' } });
    const drawAmt = () => { amt.textContent = fmt(q * l.price) + ' ج'; };
    drawAmt();
    const s = sheet((kind === 'return' ? 'مرتجع ' : 'تبديل ') + l.code, () => [
      h('div', { class: 'muted', style: { margin: '0 6px 12px' } }, l.name + ' — اتباع ' + l.qty + ' بـ ' + fmtJ(l.price) + ' للحتة' + (l.ret ? ' — رجع قبل كده ' + l.ret : '') + (inv.own ? ' — الشريك: ' : ' — البائع: ') + inv.sellerName),
      card([h('div', { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between' } }, h('b', null, 'هيرجّع كام قطعة؟'),
        h('div', { class: 'qty' }, h('button', { onclick: () => { if (q > 1) { q--; qEl.textContent = q; drawAmt(); vib(8); } } }, '−'), qEl, h('button', { onclick: () => { if (q < avail) { q++; qEl.textContent = q; drawAmt(); vib(8); } } }, '+')))]),
      sec('السبب'),
      reasonChips(app, br, () => reason, v => { reason = v; }),
      field(kind === 'return' ? 'القائم بالمرتجع' : 'القائم بالتبديل', app.doerSelect(byId, v => { byId = v; })),
      card([h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center' } }, h('span', { class: 'muted' }, kind === 'return' ? (inv.own ? 'الشريك ياخد (من الخزنة)' : 'الزبون ياخد') : 'رصيد الزبون للتبديل'), amt)]),
      h('button', { class: 'btn block ' + (kind === 'return' ? 'red' : ''), onclick: async () => {
        if (!reason) { toast('اختار السبب'); return; }
        if (kind === 'return') {
          if (!await confirmDlg('تأكيد المرتجع', 'هترجّع ' + q + ' قطعة ' + l.code + (inv.own ? '\nهيطلع ' + fmt(q * l.price) + ' ج من الخزنة' : '\nالزبون ياخد ' + fmt(q * l.price) + ' ج من الدرج'), 'تأكيد')) return;
          const rec = app.run(() => core.createReturn({ invoiceId: inv.id, userId: app.user.id, byId, items: [{ lineIdx: idx, qty: q }], reason }));
          if (!rec) return;
          toast('المرتجع اتسجل — ' + (inv.own ? 'من الخزنة ' : 'الزبون ياخد ') + fmt(rec.refund) + ' ج');
          if (app._retTab) app._retTab.no = '';
          s.close(); if (onDone) onDone(); app.refresh();
        } else {
          app.cart = freshCart(app);
          app.cart.exchange = { invoiceId: inv.id, invoiceNo: inv.no, lineIdx: idx, qty: q, reason, byId, code: l.code, credit: CC.r2(q * l.price) };
          app.cart.sellerId = byId; if (app._retTab) app._retTab.no = '';
          s.close(); if (onDone) onDone();
          app.tab('sales'); toast('اكتب الأصناف اللي الزبون هياخدها');
        }
      } }, kind === 'return' ? 'تسجيل المرتجع' : 'كمّل على شاشة البيع')]);
  }

  // return from an invoice made before the program
  function oldReturnSheet(app) {
    const core = app.core, br = app.br();
    const st = { no: '', date: '', reason: '', rows: [{ code: '', qty: '1', price: '', ni: null }] };
    const body = h('div');
    const draw = () => {
      body.innerHTML = '';
      const noIn = inp({ ph: 'مثلًا 2310', value: st.no, oninput: e => { st.no = e.target.value; } }); noIn.setAttribute('inputmode', 'numeric');
      const dIn = h('input', { class: 'inp', type: 'date', value: st.date }); dIn.addEventListener('change', () => { st.date = dIn.value; });
      body.appendChild(h('div', { class: 'two' }, field('رقم الفاتورة القديمة', noIn), field('تاريخها', dIn)));
      body.appendChild(sec('القطع اللي راجعة'));
      body.appendChild(h('div', { class: 'muted', style: { display: 'grid', gridTemplateColumns: '1.3fr .7fr 1fr', gap: '6px', margin: '0 4px 4px', fontSize: '12px', fontWeight: 700 } }, h('span', null, 'الكود'), h('span', null, 'العدد'), h('span', null, 'السعر اللي دفعه')));
      st.rows.forEach((r, i) => {
        const it = r.code.trim() ? core.itemByCode(br.id, r.code) : null;
        const cIn = inp({ ph: 'الكود', value: r.code }); cIn.style.textTransform = 'uppercase';
        cIn.addEventListener('change', () => { r.code = CC.normCode(cIn.value); const f = core.itemByCode(br.id, r.code); if (f && !r.price) r.price = String(f.price); if (!f && r.code && !r.ni) r.ni = { name: '', cost: '', price: '', final: '' }; if (f) r.ni = null; if (i === st.rows.length - 1 && r.code) st.rows.push({ code: '', qty: '1', price: '', ni: null }); draw(); });
        const qIn = inp({ num: true, ph: 'العدد', value: r.qty, oninput: e => { r.qty = e.target.value; } });
        const pIn = inp({ num: true, ph: 'السعر', value: r.price, oninput: e => { r.price = e.target.value; } });
        body.appendChild(h('div', { style: { display: 'grid', gridTemplateColumns: '1.3fr .7fr 1fr', gap: '6px', marginBottom: '6px' } }, cIn, qIn, pIn));
        if (it) body.appendChild(h('div', { class: 'muted', style: { margin: '-2px 6px 8px' } }, it.name + ' — سعر البيع ' + fmtJ(it.price)));
        else if (r.code && r.ni) {
          const ni = r.ni; const f = (k, ph) => inp({ num: k !== 'name', ph, value: ni[k], oninput: e => { ni[k] = e.target.value; } });
          body.appendChild(h('div', { class: 'card', style: { padding: '10px', marginBottom: '8px' } }, h('div', { class: 'note blue', style: { marginBottom: '8px' } }, 'الكود ' + r.code + ' مش موجود في البرنامج، هيتضاف:'), f('name', 'اسم الصنف'),
            h('div', { style: { display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '6px', marginTop: '6px' } }, f('cost', 'سعر الجملة'), f('price', 'سعر البيع'), f('final', 'النهائي'))));
        }
      });
      body.appendChild(sec('السبب'));
      reasonChips(app, br, () => st.reason, v => { st.reason = v; }).forEach(e => e && body.appendChild(e));
      const items = () => st.rows.filter(r => r.code.trim()).map(r => ({ code: r.code, qty: r.qty, price: r.price, newItem: r.ni ? { name: r.ni.name, cost: r.ni.cost, price: r.ni.price, final: r.ni.final } : null }));
      const total = () => items().reduce((a, r) => a + Math.round(CC.num(r.qty)) * CC.num(r.price), 0);
      body.appendChild(h('div', { class: 'note blue', style: { margin: '6px 0 10px' } }, 'القطع هترجع المخزن، والفلوس هتطلع من الدرج. المرتجع ده مش بيتخصم من تارجت حد.'));
      const check = () => { if (!st.no.trim()) { toast('اكتب رقم الفاتورة القديمة'); return false; } if (!items().length) { toast('اكتب الكود'); return false; } if (!st.reason) { toast('اختار السبب'); return false; } return true; };
      body.appendChild(h('div', { class: 'two' },
        h('button', { class: 'btn red', onclick: async () => {
          if (!check()) return;
          if (!await confirmDlg('تأكيد المرتجع', 'الزبون ياخد ' + fmt(total()) + ' ج من الدرج', 'تأكيد')) return;
          const rec = app.run(() => core.createOldReturn({ branchId: br.id, userId: app.user.id, oldNo: st.no, oldDate: st.date, items: items(), reason: st.reason }));
          if (!rec) return; toast('المرتجع اتسجل — الزبون ياخد ' + fmt(rec.refund) + ' ج'); s.close(); app.refresh();
        } }, 'مرتجع (فلوس)'),
        h('button', { class: 'btn soft', onclick: () => {
          if (!check()) return;
          const its = items(); const bad = its.find(r => !(Math.round(CC.num(r.qty)) > 0) || !(CC.num(r.price) > 0)); if (bad) { toast('اكتب العدد والسعر للكود ' + bad.code); return; }
          app.cart = freshCart(app);
          app.cart.exchange = { old: true, oldNo: st.no.trim(), oldDate: st.date, items: its, reason: st.reason, invoiceNo: 'قديمة ' + st.no.trim(), code: its.map(r => r.code).join('، '), qty: its.reduce((a, r) => a + Math.round(CC.num(r.qty)), 0), credit: CC.r2(total()) };
          s.close(); app.tab('sales'); toast('اكتب الأصناف اللي الزبون هياخدها');
        } }, 'استبدال')));
    };
    draw();
    const s = sheet('مرتجع فاتورة قديمة', () => [body]);
  }

  // ================= RETURNS TAB =================
  App.screens.returns = function () {
    const app = this, core = this.core, bid = this.branchId;
    const root = this.stack.length === 1;
    const st = this._retTab || (this._retTab = { no: '' });
    const out = h('div');
    const noIn = h('input', { inputmode: 'numeric', placeholder: 'رقم الفاتورة', value: st.no });
    const run = () => {
      out.innerHTML = ''; st.no = noIn.value.trim(); if (!st.no) return;
      const found = App.findInvs(app, bid, st.no);
      if (!found.length) { out.appendChild(empty('مفيش فاتورة بالرقم ده', 'receipt')); return; }
      if (found.length > 1) { out.appendChild(App.invChoice(app, found, x => { out.innerHTML = ''; out.appendChild(invoicePanel(app, x, null)); })); return; }
      out.appendChild(invoicePanel(app, found[0], null));
    };
    noIn.addEventListener('keydown', e => { if (e.key === 'Enter') run(); });
    const head = [app.brPill('bp', { height: '50px' }),
      h('div', { class: 'srchbar' }, noIn, h('button', { onclick: run }, icon('search'))),
      app.can('retLog') ? G.UI.tagp(circle('list', () => app.go('returnsLog')), 'retLog') : h('div', { style: { width: '50px' } })];
    const today = core.today(bid);
    const todays = this.db.returns.filter(r => r.branchId === bid && r.day === today && r.status === 'ok' && !r.own).reverse();
    const body = [out,
      h('button', { class: 'btn gray block', style: { height: '44px', fontSize: '14px', marginBottom: '12px' }, onclick: () => app.go('returnFind') }, icon('search'), 'مش عارف رقم الفاتورة؟ دوّر بالكود'),
      app.can('retOld') ? h('button', { class: 'btn soft block', 'data-perm': 'retOld', style: { height: '44px', fontSize: '14px', marginBottom: '12px' }, onclick: () => oldReturnSheet(app) }, icon('ret'), 'مرتجع فاتورة قديمة (قبل البرنامج)') : null];
    if (todays.length) {
      body.push(sec('مرتجعات النهارده'));
      const trs = [];
      todays.forEach(r => r.lines.forEach(l => trs.push(h('tr', { class: 'tr-tap', onclick: () => app.go('returnView', { id: r.id }) }, h('td', null, r.invoiceNo), h('td', null, codeChip(l.code)), h('td', { class: 'n' }, l.qty), h('td', { class: 'n' }, fmt(l.qty * l.price)), h('td', null, r.exchangeInvoiceId ? 'تبديل' : 'مرتجع'), h('td', null, r.reason), h('td', null, r.sellerName), h('td', null, app.userName(r.byId || r.userId))))));
      body.push(h('div', { class: 'tbl-wrap' }, h('table', { class: 'dt' }, h('tr', null, ['الفاتورة', 'الكود', 'العدد', 'المبلغ', 'النوع', 'السبب', 'البائع', 'القائم بالمرتجع'].map(t => h('th', null, t))), trs)));
    }
    const pg = page({ head, back: !root, nav: root, body });
    pg._after = () => { if (st.no) run(); };
    return pg;
  };

  // find by code + date
  App.screens.returnFind = function () {
    const app = this, bid = this.branchId;
    const st = this._retF || (this._retF = { code: '', date: '' });
    const out = h('div');
    const codeIn = inp({ ph: 'كود الحتة', value: st.code });
    const dateIn = h('input', { class: 'inp', type: 'date', value: st.date });
    const search = () => {
      out.innerHTML = '';
      st.code = codeIn.value; st.date = dateIn.value;
      const code = CC.normCode(st.code); if (!code) return;
      const list = this.db.invoices.filter(i => i.branchId === bid && !i.own && i.status === 'ok' && (!st.date || i.day === st.date) && i.lines.some(l => l.code === code && l.qty > l.ret)).reverse().slice(0, 50);
      if (!list.length && app.db._miss && app.core.needOld(st.date || '')) { search(); return; }
      if (!list.length) { out.appendChild(empty('مفيش فواتير فيها الكود ده' + (st.date ? ' في اليوم ده' : ''), 'receipt')); return; }
      out.appendChild(listCard(list.map(i => row({ icon: 'receipt', color: 'c-blue', title: 'فاتورة ' + i.no, sub: i.day + ' ' + timeStr(i.ts) + ' — ' + i.sellerName, end: fmt(i.total), chev: true,
        onclick: () => { const s2 = sheet('فاتورة ' + i.no, () => invoicePanel(app, i, () => s2.close())); } }))));
    };
    const body = [card([field('الكود', codeIn), field('تاريخ البيع (سيبه فاضي عشان تدوّر في كل الأيام)', dateIn), h('button', { class: 'btn block', onclick: search }, icon('search'), 'دوّر')]), out];
    const pg = page({ title: 'دوّر بالكود', back: true, body });
    pg._after = () => { if (st.code) search(); };
    return pg;
  };

  // invoice by number: exact match first; a plain number also finds the same number made on another device (2398A, 2398B)
  App.findInvs = (app, bid, q) => {
    q = CC.toEn(String(q || '')).trim().toUpperCase(); if (!q) return [];
    const all = app.db.invoices.filter(i => i.branchId === bid && !i.own);
    const ex = all.filter(i => String(i.no).toUpperCase() === q); if (ex.length) return ex;
    if (app.db._miss) { app.core.needOld(''); return App.findInvs(app, bid, q); }
    return /^\d+$/.test(q) ? all.filter(i => String(i.no).replace(/[^0-9]/g, '') === q) : [];
  };
  App.invChoice = (app, list, pick) => h('div', null, h('div', { class: 'muted', style: { margin: '0 8px 8px' } }, 'فيه أكتر من فاتورة بالرقم ده، اختار:'),
    listCard(list.map(i => row({ icon: 'receipt', color: 'c-blue', title: 'فاتورة ' + i.no, sub: dmy(i.day) + ' — ' + i.sellerName, end: fmt(i.total), chev: true, onclick: () => pick(i) }))));
  // ================= INVOICE VIEW =================
  function invoiceText(app, inv) {
    const br = app.core.branch(inv.branchId);
    const L = [br.name, 'فاتورة رقم ' + inv.no + ' — ' + dateTime(inv.ts), (inv.own ? 'الشريك: ' : 'البائع: ') + inv.sellerName];
    if (inv.customer && inv.customer.name) L.push('العميل: ' + inv.customer.name);
    L.push('------------------');
    inv.lines.forEach(l => L.push(l.code + ' ' + l.name + '  ×' + l.qty + '  ' + fmt(l.price * l.qty)));
    L.push('------------------', 'الإجمالي: ' + fmt(inv.total) + ' جنيه');
    if (br.address) L.push(br.address); if (br.phone) L.push(br.phone);
    (br.footer || []).forEach(f => f && L.push(f));
    return L.join('\n');
  }
  App.invoiceText = invoiceText;
  App.screens.invoice = function (p) {
    const app = this, core = this.core; const inv = core.invoice(p.id);
    if (!inv) return page({ title: 'فاتورة', back: true, body: [empty('الفاتورة مش موجودة')] });
    if (inv.own && !this.isOwner()) return page({ title: 'فاتورة', back: true, body: [empty('لأصحاب المحل بس', 'lock')] });
    const br = core.branch(inv.branchId);
    const body = [];
    if (inv.status !== 'ok') body.push(h('div', { class: 'note red' }, 'الفاتورة دي ملغية — لغاها ' + app.userName(inv.cancelledBy) + ' ' + dateTime(inv.cancelledAt) + (inv.cancelReason ? '\nالسبب: ' + inv.cancelReason : '')));
    if (inv.exchangeOf) body.push(h('div', { class: 'note blue' }, 'دي فاتورة تبديل'));
    if (inv.own) body.push(h('div', { class: 'note green' }, 'مبيعات للشركاء — فلوسها في الخزنة'));
    body.push(h('div', { class: 'info-row' }, h('div', { class: 'pill' }, 'التاريخ:', h('b', null, dateTime(inv.ts))), h('div', { class: 'pill' }, inv.own ? 'الشريك:' : 'البائع:', h('b', null, inv.sellerName)), h('div', { class: 'pill' }, 'الحساب الذي تم منه البيع:', h('b', null, app.userName(inv.userId))),
      inv.customer && (inv.customer.name || inv.customer.phone) ? h('div', { class: 'pill' }, 'العميل:', h('b', null, (inv.customer.name || '') + ' ' + (inv.customer.phone || ''))) : null));
    body.push(h('div', { class: 'tbl-wrap' }, h('table', { class: 'dt' },
      h('tr', null, ['الكود', 'العدد', 'السعر', 'الخصم', 'الإجمالي'].concat(inv.own ? [] : ['ملاحظات الكاش', 'تعديل السعر']).map(t => h('th', null, t))),
      inv.lines.map(l => h('tr', { class: l.ret ? 'ret' : '' }, h('td', null, h('b', null, l.code), h('div', { class: 'muted', style: { fontSize: '11px' } }, l.name + (l.ret ? ' — رجع ' + l.ret : ''))),
        h('td', { class: 'n' }, l.qty), h('td', { class: 'n' }, fmtJ(l.list)), h('td', { class: 'n' }, fmtJ(l.disc != null ? l.disc : Math.max(0, l.list - l.price))), h('td', { class: 'n' }, fmt(l.qty * l.price)), inv.own ? null : h('td', { class: 'n' }, fmtJ(l.voda || 0)), inv.own ? null : h('td', { class: 'n' }, fmtJ(l.adj || 0)))),
      h('tr', { class: 'sum' }, h('td', null, 'الإجمالي'), h('td', { class: 'n' }, inv.lines.reduce((s, l) => s + l.qty, 0)), h('td'), h('td'), h('td', { class: 'n' }, fmtJ(inv.total)), inv.own ? null : h('td', { class: 'n' }, fmtJ(inv.voda)), inv.own ? null : h('td')))));
    if (this.can('viewCost')) {
      const cost = inv.lines.reduce((s, l) => s + (l.qty - l.ret) * l.cost, 0), sales = inv.lines.reduce((s, l) => s + (l.qty - l.ret) * l.price, 0);
      body.push(card([kv('تكلفة الجملة', money(cost)), kv('المكسب', money(sales - cost))]));
    }
    const tl = inv.lines.reduce((s, l) => s + (l.t2 || 0) * l.qty, 0);
    if (tl && (this.can('closing') || inv.sellerId === this.user.id)) body.push(h('div', { class: 'note' }, 'تارجت 2 على الفاتورة دي: ' + money(tl)));
    if (inv.edits && inv.edits.length) {
      body.push(sec('التعديلات'));
      body.push(listCard(inv.edits.map(e => row({ icon: 'edit', color: 'c-orange', title: app.userName(e.userId) + ': ' + fmtJ(e.before.total) + ' ← ' + fmtJ(e.after.total), sub: dateTime(e.ts) + ' — قبل: ' + e.before.lines.map(l => l.code + '×' + l.qty + '@' + l.price).join('، ') }))));
    }
    const rets = this.db.returns.filter(r => r.invoiceId === inv.id);
    if (rets.length) { body.push(sec('المرتجعات')); body.push(listCard(rets.map(r => row({ icon: 'ret', color: 'c-red', title: (r.exchangeInvoiceId ? 'تبديل ' : 'مرتجع ') + r.no + ' — ' + fmt(r.refund) + ' ج', sub: dateTime(r.ts) + ' — ' + r.reason, onclick: () => app.go('returnView', { id: r.id }) })))); }
    const btns = [h('button', { class: 'btn gray', onclick: () => App.shareText(invoiceText(app, inv)) }, icon('share'), 'مشاركة')];
    if (inv.status === 'ok' && this.can('ret') && (!inv.own || (this.isOwner() && core.lockedBy(inv.branchId, inv.day)))) btns.push(h('button', { class: 'btn soft', 'data-perm': 'ret', onclick: () => { const s = sheet('مرتجع / تبديل', () => invoicePanel(app, inv, () => s.close())); } }, icon('ret'), inv.own ? 'مرتجع' : 'مرتجع / تبديل'));
    body.push(h('div', { class: 'btns mt' }, btns));
    const lock = inv.status === 'ok' ? app.lockNote(inv) : null;
    if (lock) {
      body.unshift(lock);
      if (!inv.own && core.canEditCol(this.user, 'invEdit', 'customer') && !inv.exchangeOf && !core.hasReturns(inv)) body.push(h('button', { class: 'btn gray block mt', 'data-perm': 'invEdit', onclick: () => {
        const cu = { name: inv.customer.name || '', phone: inv.customer.phone || '' };
        const cs = sheet('بيانات الزبون', () => [field('الاسم', inp({ value: cu.name, oninput: e => { cu.name = e.target.value; } })), field('التليفون', inp({ value: cu.phone, num: true, oninput: e => { cu.phone = e.target.value; } })),
          h('button', { class: 'btn block', onclick: () => { if (app.run(() => core.editInvoice(inv.id, app.user.id, { lines: inv.lines, customer: cu }), 'اتعدل')) { cs.close(); app.refresh(); } } }, 'حفظ')]);
      } }, icon('edit'), 'تعديل بيانات الزبون'));
    }
    if (inv.status === 'ok' && !lock && !inv.exchangeOf && !core.hasReturns(inv)) {
      const ce = core.canActOnInvoice(this.user, inv, 'edit'), cc = core.canActOnInvoice(this.user, inv, 'cancel');
      const b2 = [];
      if (ce.ok) b2.push(h('button', { class: 'btn gray', 'data-perm': 'invEdit', onclick: () => {
        app[inv.own ? 'ownCart' : 'cart'] = { own: inv.own || null, branchId: inv.branchId, rows: inv.lines.map(l => ({ code: l.code, qty: String(l.qty), disc: String((l.disc != null ? l.disc : Math.max(0, l.list - l.price)) || ''), voda: inv.own ? '' : String(l.voda || ''), adj: String((l.adj != null ? l.adj : Math.max(0, l.price - l.list)) || '') })).concat([newRow()]), customer: Object.assign({}, inv.customer), editId: inv.id, exchange: null, sellerId: inv.sellerId, editTs: 0 };
        app.go(inv.own ? 'ownSales' : 'sales');
      } }, icon('edit'), 'تعديل'));
      // a wrong invoice is given back with a return, never cancelled; only a partner's purchase is taken back whole
      if (inv.own && cc.ok) b2.push(h('button', { class: 'btn redsoft', onclick: () => cancelOwn(app, inv, () => app.refresh()) }, icon('trash'), 'إلغاء'));
      if (b2.length) body.push(h('div', { class: 'btns mt' }, b2));
    }
    return page({ title: 'فاتورة ' + inv.no, sub: br.name + ' — الإجمالي ' + fmt(inv.total) + ' ج', back: true, body });
  };

  // the partner gave it back: the pieces go to the stock and the money leaves the safe
  async function cancelOwn(app, inv, done) {
    if (!await confirmDlg('إلغاء فاتورة ' + inv.no, inv.sellerName + ' — ' + inv.lines.map(l => l.code + '×' + l.qty).join('، ') + '\n\nالقطع هترجع المخزن، و' + fmt(inv.total) + ' ج هتنزل من الخزنة.', 'الغيها', true)) return;
    if (app.run(() => app.core.cancelInvoice(inv.id, app.user.id, 'رجوع من الشريك'), 'الفاتورة اتلغت')) done();
  }
  App.screens.returnView = function (p) {
    const app = this, r = this.db.returns.find(x => x.id === p.id);
    if (!r) return page({ title: 'مرتجع', back: true, body: [empty('مش موجود')] });
    if (r.own && !this.isOwner()) return page({ title: 'مرتجع', back: true, body: [empty('لأصحاب المحل بس', 'lock')] });
    const ex = r.exchangeInvoiceId ? this.core.invoice(r.exchangeInvoiceId) : null;
    const body = [card([kv('رقم', r.no), kv('من فاتورة', r.invoiceNo), kv('الوقت', dateTime(r.ts)), kv(r.own ? 'الشريك' : 'البائع', r.sellerName), kv('القائم بالمرتجع', app.userName(r.byId || r.userId)), kv('الحساب الذي تم منه المرتجع', app.userName(r.userId)), kv('السبب', r.reason), r.late ? kv('ملاحظة', 'بعد المدة المسموحة') : null].filter(Boolean)),
      sec('القطع الراجعة'), listCard(r.lines.map(l => row({ icon: 'ret', color: 'c-red', title: l.code + ' — ' + l.name, sub: l.qty + ' × ' + fmtJ(l.price), end: fmt(l.qty * l.price) }))),
      card([kv('المسترد', money(r.refund)), ex ? kv('الفاتورة الجديدة', money(ex.total)) : null, kv(r.net >= 0 ? 'الزبون دفع' : r.own ? 'رجع للشريك (من الخزنة)' : 'رجع للزبون', money(Math.abs(r.net)), 'total')].filter(Boolean)),
      h('div', { class: 'btns' }, r.invoiceId ? h('button', { class: 'btn gray', onclick: () => app.go('invoice', { id: r.invoiceId }) }, 'الفاتورة الأصلية') : h('div', { class: 'note blue' }, 'من فاتورة قديمة (قبل البرنامج)' + (r.oldDate ? ' — ' + r.oldDate : '')), ex ? h('button', { class: 'btn soft', onclick: () => app.go('invoice', { id: ex.id }) }, 'فاتورة التبديل') : null)];
    if (r.status !== 'ok') body.unshift(h('div', { class: 'note red' }, 'ده اتلغى — لغاه ' + app.userName(r.cancelledBy) + ' ' + dateTime(r.cancelledAt)));
    const lock = r.status === 'ok' ? app.lockNote(r) : null; if (lock) body.unshift(lock);
    if (r.status === 'ok' && !lock && this.core.canEdit(this.user, this.core.retPerm(r))) {
      const b2 = [];
      if (!ex) b2.push(h('button', { class: 'btn gray', 'data-perm': this.core.retPerm(r), onclick: () => returnEditSheet(app, r) }, icon('edit'), 'تعديل'));
      b2.push(h('button', { class: 'btn redsoft', 'data-perm': this.core.retPerm(r), onclick: async () => { if (await confirmDlg('إلغاء ' + (ex ? 'التبديل' : 'المرتجع'), (ex ? 'هيتلغي المرتجع وفاتورة التبديل كمان.\n' : '') + 'القطع هتتشال من المخزن تاني.', 'إلغاء', true)) { if (await app.runMoney(box => this.core.cancelReturn(r.id, app.user.id, box), 'اتلغى')) app.refresh(); } } }, icon('trash'), 'إلغاء'));
      body.push(h('div', { class: 'btns mt' }, b2));
    }
    return page({ title: (ex ? 'تبديل ' : 'مرتجع ') + r.no, back: true, body });
  };
  function returnEditSheet(app, r) {
    const core = app.core, br = core.branch(r.branchId), inv = core.invoice(r.invoiceId), ok = c => core.canEditCol(app.user, core.retPerm(r), c);
    const lk = (el, c) => { el.setAttribute('data-perm', core.retPerm(r) + ':' + c); if (!ok(c)) { el.classList.add('lock'); if ('disabled' in el) el.disabled = true; } return el; };
    const qtys = {}, prices = {}; r.lines.forEach((l, i) => { qtys[i] = l.qty; prices[i] = l.price; }); let reason = r.reason, byId = r.byId || r.userId, ts = r.ts;
    const s = sheet('تعديل مرتجع ' + r.no, () => [
      listCard(r.lines.map((l, i) => { const line = inv ? inv.lines[l.lineIdx] : null; const mx = line ? line.qty - line.ret + l.qty : 9999; const q = h('span', null, qtys[i]);
        const pr = lk(inp({ num: true, value: prices[i], oninput: e => { prices[i] = e.target.value; } }), 'price'); pr.style.width = '90px';
        return h('div', { class: 'line', style: { gap: '8px' } }, h('div', { style: { flex: 1 } }, h('b', null, l.code), h('div', { class: 'st' }, 'أقصى ' + mx + ' — سعر الحتة')), pr,
          lk(h('div', { class: 'qty' }, h('button', { onclick: () => { if (qtys[i] > 0) { qtys[i]--; q.textContent = qtys[i]; } } }, '−'), q, h('button', { onclick: () => { if (qtys[i] < mx) { qtys[i]++; q.textContent = qtys[i]; } } }, '+')), 'qty')); })),
      sec('السبب'), lk(h('div', null, reasonChips(app, br, () => reason, v => { reason = v; })), 'reason'),
      field('القائم بالمرتجع', lk(app.doerSelect(byId, v => { byId = v; }), 'doer')),
      field('التاريخ والوقت', lk(h('input', { class: 'inp', type: 'datetime-local', value: CC.cairoInput(r.ts), onchange: e => { ts = CC.cairoToTs(e.target.value) || ts; } }), 'date')),
      h('button', { class: 'btn block', onclick: async () => { if (await app.runMoney(box => core.editReturn(r.id, app.user.id, { qtys, prices, reason, byId, ts, box }), 'اتعدل')) { s.close(); app.refresh(); } } }, 'حفظ التعديل')]);
  }

  // ================= LOGS (Excel-like) =================
  function rangeChips(app, st) {
    return chips([{ v: 'today', t: 'النهارده' }, { v: 'yday', t: 'امبارح' }, { v: 'week', t: 'آخر 7 أيام' }, { v: 'month', t: 'الشهر ده' }, { v: 'last', t: 'الشهر اللي فات' }, { v: 'all', t: 'الكل' }], st.range, v => { st.range = v; st.t = {}; app.refresh(); });
  }
  function rangeOf(core, bid, r) {
    const g = rangeOf0(core, bid, r); core.needOld(g[0]); return g;
  }
  function rangeOf0(core, bid, r) {
    const today = core.today(bid); const lme = CC.addDays(today.slice(0, 7) + '-01', -1);
    return ({ today: [today, today], yday: [CC.addDays(today, -1), CC.addDays(today, -1)], week: [CC.addDays(today, -6), today], month: [today.slice(0, 7) + '-01', today], last: [lme.slice(0, 7) + '-01', lme], all: ['0000', '9999'] })[r];
  }
  // the sales log: one day on the screen = a colour for every invoice, more than one day = a colour for every day
  const logTint = rows => {
    const one = rows.length && rows.every(r => r.day === rows[0].day), C = {}; let n = 0;
    rows.forEach(r => { const k = one ? r._id : r.day; if (C[k] == null) C[k] = n++ % 6; r._cls = (r._cls || '').replace(/\s*\bfam d\d/, '') + ' fam d' + C[k]; });
  };
  App.rangeChips = rangeChips; App.rangeOf = rangeOf;

  App.screens.ownLog = function () {
    if (!this.isOwner()) return page({ title: 'سجل مبيعات الشركاء', back: true, body: [empty('لأصحاب المحل بس', 'lock')] });
    return App.screens.salesLog.call(this, { own: true });
  };
  App.screens.salesLog = function (p0) {
    const own = !!(p0 && p0.own);
    const app = this, core = this.core, bid = this.branchId;
    if (!own && !this.can('salesLog')) return page({ title: 'سجل المبيعات', back: true, body: [empty('مش معاك صلاحية', 'lock')] });
    const st = own ? this._ownF || (this._ownF = { range: 'month', t: {} }) : this._salesF || (this._salesF = { range: 'today', t: {} });
    const [from, to] = rangeOf(core, bid, st.range);
    const rows = [];
    // did the piece earn the target of selling above the final price? In an exchange the pieces that replace returned ones earn nothing (same as the day close)
    const back = {}; if (!own) this.db.returns.forEach(r => { if (r.exchangeInvoiceId && r.status === 'ok' && !r.old && r.sellerId) back[r.exchangeInvoiceId] = r.lines.reduce((a, l) => a + (l.inTarget ? l.qty : 0), 0); });
    const hit = (i, l) => { let skip = back[i.id] || 0; for (const x of i.lines) { if (!x.inTarget) { if (x === l) return false; continue; } const k = Math.min(skip, x.qty); skip -= k; if (x === l) return l.t2 > 0 && l.qty > k; } return false; };
    this.db.invoices.forEach(i => {
      if (i.branchId !== bid || !!i.own !== own || i.day < from || i.day > to) return;
      i.lines.forEach(l => rows.push({ _id: i.id, _cls: i.status !== 'ok' ? 'cancel' : '', no: i.no, day: dmy(i.day), time: timeStr(i.ts), by: app.userName(i.userId), code: l.code, name: l.name, qty: l.qty, list: l.list, cost: l.cost, disc: l.disc != null ? l.disc : Math.max(0, l.list - l.price), adj: l.adj || 0, final: l.final, tg: own || i.status !== 'ok' ? '—' : hit(i, l) ? '✓' : '✗',
        total: i.status === 'ok' ? CC.r2(l.qty * l.price) : 0, voda: i.status === 'ok' ? (l.voda || 0) : 0, seller: i.sellerName, cust: (i.customer && i.customer.name) || '', phone: (i.customer && i.customer.phone) || '', ret: l.ret || 0 }));
    });
    rows.reverse(); App.dayTint(rows, 'day');
    const cols = [{ k: 'no', t: 'رقم الفاتورة', num: true, fmt: v => String(v) }, { k: 'day', t: 'التاريخ' }, { k: 'time', t: 'الوقت' }, { k: 'code', t: 'الكود', node: v => codeChip(v) }, { k: 'name', t: 'الصنف' }, { k: 'qty', t: 'العدد', num: true, sum: true },
      { k: 'list', t: 'السعر', num: true }, { k: 'disc', t: 'الخصم', num: true, sum: r => r.disc * r.qty }, { k: 'total', t: 'الإجمالي', num: true, sum: true }, { k: 'final', t: 'السعر النهائي', num: true }, { k: 'tg', t: 'التارجت', node: v => h('b', { class: 'tgm ' + (v === '✓' ? 't-ok' : v === '✗' ? 't-bad' : '') }, v) }, { k: 'voda', t: 'ملاحظات الكاش', num: true, sum: true }, { k: 'adj', t: 'تعديل السعر', num: true, sum: r => r.adj * r.qty },
      { k: 'seller', t: 'البائع' }, { k: 'cust', t: 'اسم العميل' }, { k: 'phone', t: 'تليفون العميل' }, { k: 'ret', t: 'قطع مرتجعة', num: true, sum: true, fmt: v => v ? String(v) : '—' }, { k: 'by', t: 'الحساب الذي تم منه البيع' }];
    if (own) { cols.splice(cols.findIndex(c => c.k === 'disc'), 0, { k: 'cost', t: 'الجملة', num: true }); cols.find(c => c.k === 'seller').t = 'الشريك'; ['cust', 'phone', 'voda', 'adj', 'ret', 'final', 'tg'].forEach(k => cols.splice(cols.findIndex(c => c.k === k), 1)); const seen = new Set(); rows.forEach(r => { if (!seen.has(r._id)) { seen.add(r._id); const i = core.invoice(r._id); if (i.status === 'ok' && !core.hasReturns(i)) r._x = i; } });
      cols.splice(1, 0, { k: '_x', t: 'إلغاء', fmt: () => '', node: (v, r) => (r && r._x ? h('button', { class: 'xb', title: 'إلغاء', onclick: e => { e.stopPropagation(); vib(); cancelOwn(app, r._x, () => app.refresh()); } }, icon('x')) : '') }); }
    const body = [rangeChips(app, st), dataTable({ columns: cols, rows, state: st.t, onRows: own ? null : logTint, onRow: r => app.go('invoice', { id: r._id }) })];
    return page({ title: own ? 'سجل مبيعات الشركاء' : 'سجل المبيعات', back: true, actions: own ? [] : [this.logBtn('sales')], body });
  };

  App.screens.returnsLog = function () {
    const app = this, core = this.core, bid = this.branchId;
    if (!this.can('retLog')) return page({ title: 'سجل المرتجعات', back: true, body: [empty('مش معاك صلاحية', 'lock')] });
    const st = this._retL || (this._retL = { range: 'month', t: {} });
    const [from, to] = rangeOf(core, bid, st.range);
    const rows = [];
    this.db.returns.forEach(r => {
      if (r.branchId !== bid || r.own || r.day < from || r.day > to) return;
      r.lines.forEach(l => rows.push({ _id: r.id, _cls: r.status !== 'ok' ? 'cancel' : '', no: r.no, day: dmy(r.day), time: timeStr(r.ts), inv: r.invoiceNo, doer: app.userName(r.byId || r.userId), code: l.code, name: l.name, qty: l.qty, price: l.price, total: r.status === 'ok' ? CC.r2(l.qty * l.price) : 0, kind: r.exchangeInvoiceId ? 'تبديل' : 'مرتجع', reason: r.reason, seller: r.sellerName, by: app.userName(r.userId) }));
    });
    rows.reverse(); App.dayTint(rows, 'day');
    const cols = [{ k: 'no', t: 'رقم المرتجع', num: true, fmt: v => String(v) }, { k: 'day', t: 'التاريخ' }, { k: 'time', t: 'الوقت' }, { k: 'inv', t: 'رقم الفاتورة', num: true, fmt: v => String(v) }, { k: 'code', t: 'الكود' }, { k: 'name', t: 'الصنف' },
      { k: 'qty', t: 'العدد', num: true, sum: true }, { k: 'price', t: 'سعر الحتة', num: true }, { k: 'total', t: 'المبلغ', num: true, sum: true }, { k: 'kind', t: 'النوع' }, { k: 'reason', t: 'السبب' }, { k: 'seller', t: 'البائع' }, { k: 'doer', t: 'القائم بالمرتجع' }, { k: 'by', t: 'الحساب الذي تم منه المرتجع' }];
    const body = [rangeChips(app, st), dataTable({ columns: cols, rows, state: st.t, onRow: r => app.go('returnView', { id: r._id }) })];
    return page({ title: 'سجل المرتجعات', back: true, actions: [this.logBtn('returns')], body });
  };

  App.freshCart = freshCart;
})(window);
