/* Users, permissions, logs, settings, backup */
(function (G) {
  'use strict';
  const App = G.App, CC = G.CashierCore;
  const { h, icon, page, row, listCard, sec, toast, sheet, confirmDlg, alertDlg, prompt, fmt, money, vib, dayLabel, timeStr, dateTime, kv, card, field, inp, select, seg, chips, empty, sw, codeChip } = G.UI;

  // ================= USERS =================
  App.screens.users = function () {
    const app = this, core = this.core; if (!this.see('users')) return page({ title: 'المستخدمين', back: true });
    const list = this.db.users.filter(u => !u.deleted && !u.nameOnly);
    const editBtn = id => h('button', { class: 'ib', onclick: e => { e.stopPropagation(); app.go('userEdit', { id }); } }, icon('edit'));
    const body = [h('div', { class: 'note blue' }, 'دوس على أي حد عشان تفتح البرنامج بالأقفال وتحدد يقدر يعمل إيه. ✏️ للاسم والرقم السري والمرتب.'),
      listCard([row({ icon: 'shield', color: 'c-purple', title: 'الأكسس الأساسي للبائع', sub: 'اللي أي بائع جديد بياخده لوحده', onclick: () => app.enterPermMode('template') })]),
      listCard(list.map(u => row({ icon: h('b', null, u.name.charAt(0)), color: u.active === false ? 'c-gray' : (u.role === 'owner' ? 'c-purple' : (u.role === 'viewer' ? 'c-green' : 'c-blue')), title: u.name,
        sub: (core.isMain(u) ? 'صاحب البرنامج — كل حاجة مفتوحة' : (CC.ROLE_NAMES[u.role] || '')) + (u.device ? ' — حساب جهاز' : '') + (u.nameOnly ? ' — اسم بس (من غير دخول)' : (u.pin ? '' : ' — من غير رقم سري')) + (u.active === false ? ' — موقوف' : ''),
        right: editBtn(u.id), onclick: () => core.isMain(u) ? app.go('userEdit', { id: u.id }) : app.enterPermMode(u.id) })))];
    const fab = h('button', { class: 'fab nonav', onclick: () => app.go('userEdit', {}) }, icon('plus'), 'مستخدم جديد');
    return page({ title: 'المستخدمين والصلاحيات', back: true, actions: [this.logBtn('users')], body, fab });
  };
  App.screens.userEdit = function (p) {
    const app = this, core = this.core; if (!this.can('users')) return page({ title: 'مستخدم', back: true });
    const u = p.id ? core.user(p.id) : null;
    const st = p._st || (p._st = u ? { id: u.id, name: u.name, role: u.role, pin: '', branches: (u.branches || []).slice(), perms: Object.assign({}, u.perms), limits: Object.assign({ cancelMins: 0, editMins: 0 }, u.limits), cols: JSON.parse(JSON.stringify(u.cols || {})), salaryType: u.salaryType || 'monthly', salary: u.salary || '', hours: u.hours || '', active: u.active !== false, device: !!u.device }
      : { name: '', role: 'seller', pin: '', branches: [], device: false, perms: core.sellerDefaults(), limits: { cancelMins: 0, editMins: 0 }, cols: {}, salaryType: 'monthly', salary: '', hours: '', active: true });
    const body = [];
    body.push(card([field('الاسم', inp({ value: st.name, oninput: e => { st.name = e.target.value; } })),
      field('الوظيفة (بتظهر ليك بس)', seg([{ v: 'seller', t: 'بائع' }, { v: 'viewer', t: 'صاحب محل (اطلاع)' }, { v: 'owner', t: 'صاحب محل' }], st.role, v => { st.role = v; app.refresh(); })),
      field(u ? 'رقم سري جديد (سيبه فاضي لو مش هتغيره)' : 'الرقم السري', inp({ num: true, value: st.pin, ph: CC.PIN_MIN + ' أرقام أو أكتر', oninput: e => { st.pin = e.target.value.replace(/\D/g, ''); } }))]));
    // a new seller: which branches he works in (one or more)
    if (!u && st.role === 'seller') {
      const bx = h('div', { class: 'chips' });
      this.db.branches.forEach(b => bx.appendChild(h('button', { class: 'chip' + (st.branches.includes(b.id) ? ' on' : ''), onclick: e => { vib(8); const on = st.branches.includes(b.id); st.branches = on ? st.branches.filter(x => x !== b.id) : st.branches.concat(b.id); e.currentTarget.classList.toggle('on', !on); } }, b.name)));
      body.push(card([field('ليه أكسس على أنهي فرع؟ (اختار واحد أو أكتر)', bx)]));
    }
    if (st.role === 'seller') body.push(h('div', { class: 'card' }, row({ icon: 'store', color: 'c-blue', title: 'حساب جهاز', sub: 'زي كمبيوتر الفرع: بيدخل عادي، بس اسمه مش بيظهر في قايمة البائعين، والبائع بيختار اسمه في كل فاتورة', right: sw(st.device, v => { st.device = v; }) })));
    if (u && !core.isMain(u) && u.id !== (this.realUser || this.user).id) body.push(h('button', { class: 'btn soft block', style: { marginBottom: '10px' }, onclick: () => app.enterPermMode(u.id) }, icon('lock'), 'الصلاحيات والفروع (الأقفال)'));
    if (!u) body.push(h('div', { class: 'muted', style: { margin: '0 8px 10px' } }, st.role === 'owner' ? 'صاحب المحل بيبدأ ومعاه كل حاجة مفتوحة، وتقدر تقفل عليه بعدين.' : st.role === 'viewer' ? 'بيعمل اللي البائع بيعمله، ويشوف كل حاجة في كل الفروع من غير ما يعدّل. ولو عايزه يعدّل حاجة معينة افتحله قفلها.' : 'البائع الجديد بياخد الأكسس الأساسي، وتقدر تغيّره بعدين بالأقفال.'));
    if (u && u.id !== this.user.id) body.push(h('div', { class: 'card' }, row({ icon: 'lock', color: 'c-red', title: 'الحساب شغال', sub: 'لو قفلته مش هيقدر يدخل خالص', right: sw(st.active, v => { st.active = v; }) })));
    if (u && u.id !== this.user.id && !core.isMain(u)) body.push(h('button', { class: 'btn redsoft block', style: { marginBottom: '10px' }, onclick: async () => {
      if (!await confirmDlg('مسح المستخدم', 'متأكد إنك عايز تمسح ' + u.name + '؟ كل فواتيره وعملياته القديمة هتفضل موجودة باسمه.', 'مسح', true)) return;
      if (app.run(() => core.deleteUser(app.user.id, u.id), 'اتمسح')) { p._st = null; app.back(); }
    } }, icon('trash'), 'مسح المستخدم'));
    body.push(h('button', { class: 'btn block', onclick: async () => {
      if (u && u.nameOnly && !st.pin) { toast('اكتب رقم سري عشان يقدر يدخل'); return; }
      if (!u && st.role === 'seller' && !st.branches.length) { toast('اختار فرع واحد على الأقل'); return; }
      if (!u && st.name.trim()) { const sim = await app.similarAsk(app.db.users.filter(x => !x.nameOnly), st.name, 'الشخص'); if (!sim) return; if (sim.k === 'same') { core.reviveUser(app.user.id, sim.m.id, app.branchId); p._st = null; app.replace('userEdit', { id: sim.m.id }); return; } }
      if (app.run(() => core.saveUser(app.user.id, st), 'اتحفظ')) { p._st = null; app.back(); }
    } }, 'حفظ'));
    return page({ title: u ? u.name : 'مستخدم جديد', back: true, body });
  };

  // ================= CATEGORIES (الأصناف) =================
  App.screens.categories = function () {
    const app = this, core = this.core, bid = this.branchId; if (!this.see('categories')) return page({ title: 'الأصناف', back: true });
    const list = h('div', { class: 'card', style: { padding: 0, overflow: 'hidden' } });
    const draw = () => {
      list.innerHTML = '';
      // pieces there now and what they cost, for every category
      const cost = this.can('viewCost'), S = {}, T = { q: 0, v: 0 }, ids = {}; core.cats(bid).forEach(c => { ids[c.id] = 1; });
      core.items(bid).forEach(i => { const c = ids[i.catId] ? i.catId : (core.catForCode(i.code, bid) || {}).id || '', o = S[c] = S[c] || { q: 0, v: 0 }; [o, T].forEach(x => { x.q += i.qty; x.v += i.qty * i.cost; }); });
      const nums = o => [h('div', { class: 'cq' + (o && o.q < 0 ? ' neg' : '') }, fmt(o ? o.q : 0)), cost ? h('div', { class: 'cv' }, fmt(Math.round((o ? o.v : 0) * 100) / 100) + ' ج') : null];
      const line = (cls, t, two) => h('div', { class: 'cat-row ' + cls }, h('div', { class: 'pf' }), h('div', { class: 'nm' }, t), two, h('div', { class: 'ce' }));
      list.appendChild(line('cth', 'الصنف', [h('div', { class: 'cq' }, 'القطع'), cost ? h('div', { class: 'cv' }, 'التمن (جملة)') : null]));
      core.cats(bid).forEach((c, i) => {
        const pf = h('div', { class: 'pf cc c' + (c.prefix === 'TR' ? 'TR' : (c.prefix || '').charAt(0)) }, c.prefix || '—');
        const nm = h('div', { class: 'nm' }, c.name);
        const handle = h('div', { class: 'hd' }, '☰');
        const eye = h('button', { class: 'ib', title: 'إخفاء من الأكواد', style: { opacity: c.hidden ? .45 : 1 }, onclick: () => { if (app.run(() => core.setCatHidden(app.user.id, c.id, !c.hidden), c.hidden ? 'ظهر في الأكواد' : 'اتخفى من الأكواد')) draw(); } }, icon(c.hidden ? 'eyeoff' : 'eye'));
        const r = h('div', { class: 'cat-row' + (c.hidden ? ' hidden-cat' : '') }, pf, nm, nums(S[c.id]), eye, sw(c.inTarget !== false, v => { app.run(() => core.updateCategory(app.user.id, c.id, { inTarget: v }), v ? 'بقى محسوب في التارجت' : 'بقى مستثنى من التارجت'); }), handle);
        G.UI.longPress(pf, async () => { const v = await prompt('كود الصنف', 'الأكواد الموجودة هتفضل زي ما هي، والكود الجديد للأكواد الجديدة بس', { value: c.prefix, ok: 'حفظ' }); if (v === null) return; if (app.run(() => core.updateCategory(app.user.id, c.id, { prefix: v }), 'اتغير')) draw(); });
        G.UI.longPress(nm, async () => { const v = await prompt('اسم الصنف', '', { value: c.name, ok: 'حفظ' }); if (v === null) return; if (app.run(() => core.updateCategory(app.user.id, c.id, { name: v }), 'اتغير')) draw(); });
        dragSort(handle, r, i);
        list.appendChild(r);
      });
      if (S['']) list.appendChild(line('cno', 'من غير صنف', nums(S[''])));
      list.appendChild(line('ctot', 'الإجمالي', nums(T)));
    };
    // drag the ☰ handle up/down to reorder
    function dragSort(handle, rowEl, idx) {
      let startY = 0, dy = 0, hgt = 0, on = false;
      const down = e => { on = true; startY = (e.touches ? e.touches[0] : e).clientY; hgt = rowEl.offsetHeight; rowEl.classList.add('drag'); e.preventDefault(); };
      const move = e => { if (!on) return; dy = (e.touches ? e.touches[0] : e).clientY - startY; rowEl.style.transform = 'translateY(' + dy + 'px) scale(1.02)'; e.preventDefault(); };
      const up = () => { if (!on) return; on = false; rowEl.classList.remove('drag'); rowEl.style.transform = ''; const to = idx + Math.round(dy / hgt); dy = 0; if (to !== idx) { core.moveCategory(app.user.id, core.cats(bid)[idx].id, to); app.save(); vib(10); draw(); } };
      handle.addEventListener('touchstart', down, { passive: false }); handle.addEventListener('mousedown', down);
      window.addEventListener('touchmove', move, { passive: false }); window.addEventListener('mousemove', move);
      window.addEventListener('touchend', up); window.addEventListener('mouseup', up);
    }
    draw();
    const body = [h('div', { class: 'note blue' }, '👁 = يظهر في الأكواد ولا يتخفى (الكميات زي ما هي). الزرار: متفعّل = بيتحسب في التارجت. دوس كتير على الكود أو الاسم عشان تغيّره. اسحب ☰ لفوق أو لتحت عشان ترتّب الأصناف، والترتيب بيمشي على الأكواد والمخزن.'), list,
      h('button', { class: 'btn soft block mt', onclick: async () => {
        const n = await prompt('صنف جديد', 'اسم الصنف (مثلًا: ترينج)', { ok: 'التالي' }); if (n === null || !n.trim()) return;
        const sim = await app.similarAsk(core.cats(bid), n, 'الصنف'); if (!sim) return; if (sim.k === 'same') { toast('الصنف موجود: ' + sim.m.name); return; }
        const pf = await prompt('كود الصنف', 'حروف إنجليزي (مثلًا: TR)', { ok: 'إضافة' }); if (pf === null) return;
        if (app.run(() => core.addCategory(app.user.id, { branchId: bid, name: n, prefix: pf, inTarget: true }), 'الصنف اتضاف')) draw();
      } }, icon('plus'), 'إضافة صنف جديد'),
      this.db.branches.length > 1 ? h('button', { class: 'btn gray block mt', onclick: async () => {
        if (!await confirmDlg('طبّق على كل الفروع', 'الأصناف اللي ليها نفس الكود في الفروع التانية هتاخد نفس الاسم والتارجت والترتيب بتاع ' + app.br().name + '. الأصناف اللي مش موجودة هناك مش هتتضاف.', 'طبّق')) return;
        const n2 = app.run(() => core.applyCatsAll(app.user.id, bid)); if (n2 != null && n2 !== false) toast('اتطبق على ' + n2 + ' صنف');
      } }, icon('swap'), 'طبّق على كل الفروع') : null];
    return page({ title: 'الأصناف', sub: this.br().name, back: true, body });
  };

  // ================= EDIT HISTORY (per section) =================
  const EDIT_SECTIONS = {
    sales: { t: 'سجل تعديلات المبيعات', acts: ['edit', 'cancel'] },
    returns: { t: 'سجل تعديلات المرتجعات', acts: ['edit', 'cancel'] },
    expenses: { t: 'سجل تعديلات المصاريف', acts: ['edit', 'cancel', 'delete', 'add'], filter: l => l.action !== 'add' || (l.extra && l.extra.title === 'بنود المصاريف') },
    purchases: { t: 'سجل تعديلات المشتريات', acts: ['edit', 'cancel'] },
    stock: { t: 'سجل تعديلات المخزن', acts: ['edit', 'adjust', 'count', 'delete', 'transfer'] },
    cash: { t: 'سجل الخزنة', acts: ['add', 'closing', 'edit', 'cancel'] },
    users: { t: 'سجل المستخدمين', acts: ['add', 'edit', 'delete'] },
    settings: { t: 'سجل الإعدادات', acts: ['add', 'edit', 'delete'] }
  };
  const TAGS = { edit: ['تعديل', 'e'], cancel: ['إلغاء', 'c'], delete: ['حذف', 'c'], add: ['إضافة', 'a'], adjust: ['تسوية', 'e'], count: ['جرد', 'e'], transfer: ['تحويل', 'b'], closing: ['تقفيل', 'b'] };
  const fv = v => (typeof v === 'number' ? fmt(v) : String(v));
  App.screens.editLog = function (p) {
    const app = this, core = this.core;
    if (!this.can(this.logPerm(p.section))) return page({ title: 'سجل التعديلات', back: true, body: [empty('مش معاك صلاحية', 'lock')] });
    const sec0 = EDIT_SECTIONS[p.section] || EDIT_SECTIONS.sales;
    p.range = p.range || 'today'; p.user = p.user || ''; p.action = p.action || ''; p.limit = p.limit || 60;
    const [from, to] = App.rangeOf(core, this.branchId, p.range === 'week' ? 'week' : p.range);
    let list = this.db.logs.filter(l => l.branchId === this.branchId && l.section === p.section && sec0.acts.includes(l.action) && (!sec0.filter || sec0.filter(l)) && (app.isOwner() || !core.isOwnRef(l.extra && (l.extra.invoiceId || l.extra.returnId), l.text)));
    list = list.filter(l => { const d = CC.cymd(l.ts); return d >= from && d <= to; });
    if (p.user) list = list.filter(l => l.userId === p.user);
    if (p.action) list = list.filter(l => l.action === p.action);
    list = list.slice().reverse();
    const users = [{ v: '', t: 'كل اللي عدّلوا' }].concat(this.db.users.map(u => ({ v: u.id, t: u.name })));
    const acts = [{ v: '', t: 'كل العمليات' }].concat(sec0.acts.map(a => ({ v: a, t: (TAGS[a] || [a])[0] })));
    const body = [chips([{ v: 'today', t: 'النهارده' }, { v: 'week', t: 'آخر 7 أيام' }, { v: 'month', t: 'الشهر ده' }, { v: 'all', t: 'الكل' }], p.range, v => { p.range = v; app.refresh(); }),
      h('div', { class: 'two' }, field(null, select(users, p.user, v => { p.user = v; app.refresh(); })), field(null, select(acts, p.action, v => { p.action = v; app.refresh(); })))];
    if (!list.length) body.push(empty('مفيش تعديلات في الفترة دي', 'clock'));
    list.slice(0, p.limit).forEach(l => {
      const x = l.extra || {}; const tg = TAGS[l.action] || [l.action, 'b'];
      const tagText = l.action === 'edit' && x.price ? 'تعديل سعر' : tg[0];
      const it = x.itemId ? core.item(x.itemId) : null;
      const go = x.invoiceId && core.invoice(x.invoiceId) ? () => app.go('invoice', { id: x.invoiceId }) : x.returnId ? () => app.go('returnView', { id: x.returnId }) : x.purchaseId ? () => app.go('purchaseView', { id: x.purchaseId }) : it ? () => app.go('item', { id: it.id }) : null;
      const ch = x.changes && x.changes.length ? h('div', { class: 'ch' }, x.changes.map(c => [h('span', null, c.l), h('b', null, c.f != null ? [h('s', null, fv(c.f)), ' ← '] : null, fv(c.t))])) : h('div', { class: 'ch', style: { display: 'block' } }, l.text);
      body.push(h('div', { class: 'ent' + (go ? ' tap' : ''), onclick: go },
        h('div', { class: 'top' }, h('span', { class: 'who' }, app.userName(l.userId)), h('span', { class: 'tag2 ' + tg[1] }, tagText)),
        h('div', { class: 'ttl' }, it ? codeChip(it.code) : null, x.title || l.text), ch,
        h('div', { class: 'when' }, dateTime(l.ts))));
    });
    if (list.length > p.limit) body.push(h('button', { class: 'btn gray block', onclick: () => { p.limit += 100; app.refresh(); } }, 'عرض المزيد'));
    return page({ title: sec0.t, back: true, body });
  };

  App.clockText = () => { const t = CC.clock(), p = CC.cairoParts(t); return (p.h % 12 || 12) + ':' + String(p.mi).padStart(2, '0') + ':' + String(Math.floor(t / 1000) % 60).padStart(2, '0') + (p.h < 12 ? ' ص' : ' م'); };
  App.clockCard = function (app) {
    const core = app.core, K = G.CashierClock || {}, c = app.db.settings.clock || {}, mode = c.mode === 'manual' ? 'manual' : 'auto', dst = c.dst && c.dst.length ? c.dst[c.dst.length - 1].v : 'auto', me = app.realUser.id, t = CC.clock();
    const save = (d, msg) => { if (app.run(() => core.setClockCfg(me, d), msg || 'اتحفظ لكل الأجهزة')) { if (app.applyDayNotif) { app._dayAt = null; app.applyDayNotif(true); } app.refresh(); } };
    const inp2 = h('input', { class: 'inp', type: 'datetime-local', value: CC.cairoInput(t) });
    const set = async () => {
      if (K.state) { toast('الساعة دي بتتظبط لكل الأجهزة، فلازم يبقى فيه نت الأول'); return; }
      const v = CC.cairoToTs(inp2.value); if (!v) { toast('اكتب التاريخ والساعة'); return; } const adj = v - (CC.clock() - CC.clockAdj()), far = Math.abs(adj);
      if (far > 20 * 60000 && !await confirmDlg('تعديل الساعة', 'الوقت ده بعيد عن ساعة النت بـ ' + K.span(adj) + '.\nكل الفواتير الجديدة على كل الأجهزة هتتسجل بيه، وممكن يغيّر اليوم اللي بتتحسب عليه.', 'اظبط', true)) return;
      save({ mode: 'manual', adj }, 'الساعة اتظبطت لكل الأجهزة');
    };
    const net = K.netAt ? 'آخر مراجعة من النت: ' + dateTime(K.netAt + CC.clockAdj()) : 'لسه ما اتراجعتش من النت';
    return card([h('div', { class: 'clkbig' }, App.clockText()), h('div', { class: 'muted center' }, dayLabel(CC.cymd(t)) + ' — توقيت مصر ' + (CC.egyptOffset(t) === 3 ? 'الصيفي' : 'الشتوي')), h('div', { class: 'muted center', style: { fontSize: '12px', margin: '2px 0 12px' } }, net),
      field('الضبط', seg([{ v: 'auto', t: 'تلقائي من النت' }, { v: 'manual', t: 'يدوي' }], mode, v => { if (v !== mode) save({ mode: v, adj: 0 }); })),
      mode === 'manual' ? h('div', { class: 'clkset' }, inp2, h('button', { class: 'btn soft', onclick: set }, 'اظبط')) : null,
      mode === 'manual' ? h('div', { class: 'muted', style: { margin: '0 6px 10px' } }, CC.num(c.adj) ? (c.adj > 0 ? 'مقدّمة ' : 'متأخرة ') + (Math.abs(c.adj) < 60000 ? Math.round(Math.abs(c.adj) / 1000) + ' ثانية' : K.span(c.adj)) + ' عن ساعة النت' : 'زي ساعة النت دلوقتي') : null,
      field('التوقيت', seg([{ v: 'auto', t: 'تلقائي' }, { v: 'summer', t: 'صيفي' }, { v: 'winter', t: 'شتوي' }], dst, v => { if (v !== dst) save({ dst: v }); })),
      h('div', { class: 'muted', style: { margin: '-2px 6px 4px' } }, 'بتمشي على كل الأجهزة من دلوقتي، واللي اتسجل قبل كده زي ما هو. التلقائي: صيفي من آخر جمعة في أبريل لآخر خميس في أكتوبر.')]);
  };
  // ================= SETTINGS =================
  App.screens.settings = function () {
    const app = this, core = this.core, br = this.br(), S = this.db.settings;
    const own = this.see('settings');
    const body = [];
    const logSet = t => core.log(br.id, app.user.id, 'settings', 'edit', t);
    // what belongs to one phone or one PC
    if (!app.permEdit && app.devSettings) body.push(...app.devSettings());
    // appearance
    body.push(sec('الشكل'));
    body.push(card([field('الوضع', seg([{ v: 'auto', t: 'زي الموبايل' }, { v: 'light', t: 'فاتح' }, { v: 'dark', t: 'غامق' }], S.theme, v => { S.theme = v; app.save(); app.applyTheme(); })),
      field('الأنيميشن', seg([{ v: 'full', t: 'كامل' }, { v: 'reduced', t: 'خفيف' }, { v: 'off', t: 'مقفول' }], S.anim, v => { S.anim = v; app.save(); app.applyTheme(); })),
      h('div', { class: 'muted', style: { margin: '-2px 6px 4px' } }, 'لو الموبايل تقيل، خلّي الأنيميشن خفيف أو مقفول')]));
    // the program's clock (the main owner only)
    if (app.core.isMain(app.realUser) && app.isOwner() && !app.permEdit) body.push(sec('ساعة البرنامج'), App.clockCard(app));
    if (own) body.push(sec('القفل'));
    if (own) {
      const lockIn = inp({ num: true, value: S.lockMins }); lockIn.addEventListener('change', () => { S.lockMins = CC.num(lockIn.value); app.save(); toast('اتحفظ'); });
      const oIn = inp({ num: true, value: S.ownerLockMins }); oIn.addEventListener('change', () => { S.ownerLockMins = CC.num(oIn.value); app.save(); toast('اتحفظ'); });
      body.push(card([field('البائعين: يقفل لوحده بعد كام دقيقة؟ (0 = ميقفلش)', lockIn), field('صاحب المحل: يقفل لوحده بعد كام دقيقة؟ (0 = ميقفلش)', oIn)]));

    }
    if (!own) { body.push(h('div', { class: 'muted center mt' }, 'باقي الإعدادات لصاحب المحل')); return page({ title: 'الإعدادات', back: true, body }); }

    // returns
    body.push(sec('المرتجعات'));
    const rd = inp({ num: true, value: br.returnDays }); rd.addEventListener('change', () => { br.returnDays = CC.num(rd.value); logSet('مدة المرتجع ' + br.returnDays + ' يوم'); app.save(); toast('اتحفظ'); });
    body.push(card([field('مدة المرتجع (يوم)', rd), h('div', { class: 'muted', style: { margin: '0 6px' } }, 'أسباب المرتجع بتتعدل من شاشة المرتجع نفسها.')]));

    // targets
    body.push(sec('التارجت'));
    const t = br.targets;
    const tIn = (obj, k, label) => { const e = inp({ num: true, value: obj[k] }); e.addEventListener('change', () => { obj[k] = CC.num(e.value); logSet('إعدادات التارجت: ' + label + ' = ' + obj[k]); app.save(); toast('اتحفظ'); }); return field(label, e); };
    body.push(card([row({ icon: 'target', color: 'c-purple', title: 'تارجت 1 (عدد القطع)', right: sw(t.t1.on, v => { t.t1.on = v; logSet('تارجت 1 ' + (v ? 'شغال' : 'مقفول')); app.save(); }) }),
      h('div', { class: 'two' }, tIn(t.t1, 'value', 'قيمة التارجت للقطعة'), tIn(t.t1, 'threshold', 'يبدأ بعد عدد قطع'))]));
    body.push(card([row({ icon: 'target', color: 'c-blue', title: 'تارجت 2 (البيع فوق النهائي)', right: sw(t.t2.on, v => { t.t2.on = v; logSet('تارجت 2 ' + (v ? 'شغال' : 'مقفول')); app.save(); }) }),
      h('div', { class: 'two' }, tIn(t.t2, 'value', 'قيمة التارجت للقطعة'), tIn(t.t2, 'margin', 'أعلى من النهائي بأكتر من'))]));
    body.push(h('div', { class: 'note blue' }, 'التغيير بيسري على الفواتير الجديدة بس. والأقسام اللي مش داخلة في التارجت بتتحدد من الأقسام تحت.'));


    body.push(sec('البيانات'));
    const wipeCard = h('div', { class: 'card tap', style: { padding: '14px', margin: 0 }, onclick: () => wipe(app) }, h('div', { class: 'ic c-red', style: { marginBottom: '8px' } }, icon('trash')), h('b', null, 'مسح كل البيانات'), h('div', { class: 'muted', style: { fontSize: '12px', marginTop: '4px' } }, 'يمسح المبيعات والمخزن وكل الحركات ويسيب المستخدمين والإعدادات'));
    const syncCard = core.isMain(app.realUser || app.user) && this.db.branches.length > 1 ? h('div', { class: 'card tap', style: { padding: '14px', margin: 0 }, onclick: () => settingsSync(app) }, h('div', { class: 'ic c-blue', style: { marginBottom: '8px' } }, icon('swap')), h('b', null, 'مزامنة جميع الإعدادات'), h('div', { class: 'muted', style: { fontSize: '12px', marginTop: '4px' } }, 'انسخ إعدادات ' + br.name + ' للفروع التانية')) : null;
    body.push(syncCard ? h('div', { class: 'g2' }, syncCard, wipeCard) : wipeCard);
    return page({ title: 'الإعدادات', back: true, actions: [this.logBtn('settings')], body });
  };
  // copy the settings of the branch you're in to the other branches (with a checklist to review first)
  function settingsSync(app) {
    const core = app.core, br = app.br(), others = core.db.branches.filter(b => b.id !== br.id).map(b => b.name).join('، ');
    const L = [['sellers', 'البائعين', 'البائعين اللي في ' + br.name + ' يتضافوا هناك'], ['hours', 'مواعيد الشغل', 'الفتح والقفل'], ['targets', 'التارجت 1 و2', 'الحد وقيمة القطعة'], ['returns', 'المرتجع', 'مدة المرتجع وأسبابه'], ['footer', 'سياسة الاستبدال', 'الكلام اللي تحت الفاتورة'],
      ['cats', 'الفئات', 'الأسماء والحروف والترتيب والتارجت والمخفي'], ['expCats', 'بنود المصاريف', 'نفس البنود بالظبط'], ['excluded', 'العملاء المستثنيين', 'اللي مش بيتحسبوا في العملاء'], ['codeStats', 'إحصائيات الأكواد', 'إعدادات شاشة الأكواد']];
    const on = {}; L.forEach(x => { on[x[0]] = true; });
    const tos = {}; core.db.branches.forEach(b => { if (b.id !== br.id) tos[b.id] = true; });
    const toNames = () => core.db.branches.filter(b => tos[b.id]).map(b => b.name).join('، ');
    const s = sheet('مزامنة جميع الإعدادات', () => [
      h('div', { class: 'note blue', style: { marginBottom: '10px' } }, 'الإعدادات المعلّم عليها في ' + br.name + ' هتتنسخ على الفروع اللي تختارها وتبقى زيها بالظبط. البضاعة والفلوس والعنوان واللينكات مش بيتنسخوا.'),
      h('div', { style: { fontWeight: 700, margin: '0 6px 6px' } }, 'هتتنسخ على:'),
      listCard(core.db.branches.filter(b => b.id !== br.id).map(b => row({ icon: 'store', color: tos[b.id] ? 'c-blue' : 'c-gray', title: b.name, right: sw(tos[b.id], v => { tos[b.id] = v; s.refresh(); }) }))),
      h('div', { style: { fontWeight: 700, margin: '10px 6px 6px' } }, 'اللي هيتنسخ:'),
      listCard(L.map(([k, t, sub]) => row({ icon: 'check', color: on[k] ? 'c-green' : 'c-gray', title: t, sub, right: sw(on[k], v => { on[k] = v; s.refresh(); }) }))),
      h('button', { class: 'btn block', style: { marginTop: '12px' }, onclick: async () => {
        const keys = Object.keys(on).filter(k => on[k]); if (!keys.length) { toast('علّم على حاجة واحدة على الأقل'); return; }
        const to = Object.keys(tos).filter(k => tos[k]); if (!to.length) { toast('اختار فرع واحد على الأقل'); return; }
        if (!await confirmDlg('تأكيد المزامنة', keys.length + ' إعداد من ' + br.name + ' هيتنسخوا على ' + toNames() + '.\nالإعدادات القديمة هناك هتتغير.', 'مزامنة')) return;
        if (app.run(() => core.syncBranchSettings((app.realUser || app.user).id, br.id, keys, to), 'الإعدادات اتنسخت على ' + toNames())) s.close();
      } }, 'مزامنة')]);
  }
  async function wipe(app) {
    if (!await confirmDlg('مسح كل البيانات', 'هيتمسح المخزن والمبيعات والمرتجعات والمشتريات والمصاريف والخزنة والسجلات في الفرعين.\nالمستخدمين والإعدادات وبنود المصاريف هيفضلوا.\n\nخد نسخة احتياطية الأول لو محتاجها.', 'كمّل', true)) return;
    const code = String(Math.floor(1000 + Math.random() * 9000));
    const v = await prompt('تأكيد نهائي', 'اكتب الرقم ده للتأكيد: ' + code, { inputmode: 'numeric', big: true });
    if (v !== code) { if (v !== null) toast('الرقم غلط، متمسحش حاجة'); return; }
    app.scheduleBackup('force');
    if (app.run(() => app.core.wipeAll(app.user.id), 'كل البيانات اتمسحت')) { app.core.reindex(); app.flush(); app.tab(app.homeTab()); }
  }

  // ================= BACKUP =================
  App.screens.backup = function () {
    const app = this; if (!this.see('backup')) return page({ title: 'النسخ الاحتياطي', back: true, body: [empty('مش معاك صلاحية', 'lock')] });
    const AND = G.Android;
    const last = Number(this.pref('last_backup')) || this.db.settings.lastBackup;
    const enc = !!(AND && AND.hasBackupKey && AND.hasBackupKey());
    const restore = async db => {
      if (!db || !Array.isArray(db.branches) || !Array.isArray(db.users) || !Array.isArray(db.items)) { alertDlg('الملف ده مش نسخة صحيحة', 'اختار ملف Cashier-backup'); return; }
      const inv = (db.invoices || []).length, its = db.items.length;
      if (!await confirmDlg('استرجاع النسخة', 'النسخة فيها ' + its + ' صنف و' + inv + ' فاتورة.\nكل البيانات اللي على الجهاز دلوقتي هتتبدل بيها.', 'استرجاع', true)) return;
      app.scheduleBackup('force');
      app.core.db = db; app.core.migrate(); app.flush(); app.applyTheme();
      await alertDlg('تمام', 'النسخة اترجعت. ادخل تاني.');
      app.logout();
    };
    const fileIn = h('input', { type: 'file', accept: '*/*', class: 'hidden', multiple: true });
    fileIn.addEventListener('change', async () => {
      const fs = [...(fileIn.files || [])]; if (!fs.length) return;
      const objs = []; let pin = null, bad = 0;
      for (const f of fs) {
        let text = ''; try { text = String(await new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = no; r.readAsText(f); }) || '').trim(); } catch (e) { bad++; continue; }
        if (text.startsWith('CASHIER1:')) {
          if (!AND || !AND.decryptBackup) { alertDlg('نسخة متشفرة', 'النسخة دي متشفرة وبتتفتح من البرنامج على الموبايل أو الكمبيوتر بس.'); return; }
          if (pin === null) { const v = await prompt('النسخة متشفرة', 'اكتب الرقم السري بتاع صاحب المحل اللي كان وقت النسخة دي', { inputmode: 'numeric', type: 'password', big: true }); if (v === null) { fileIn.value = ''; return; } pin = CC.toEn(v).replace(/\D/g, ''); }
          text = AND.decryptBackup(text, pin); if (!text) { bad++; continue; }
        }
        try { objs.push(JSON.parse(text)); } catch (e) { bad++; }
      }
      fileIn.value = '';
      const R = app.readBackup(objs);
      if (!R) { alertDlg(bad && pin !== null ? 'الرقم السري غلط' : 'الملف ده مش نسخة صحيحة', bad && pin !== null ? 'مقدرتش أفتح النسخة بالرقم ده.' : 'اختار ملفات Cashier-backup و Cashier-month'); return; }
      if (R.missing) { alertDlg('ناقص ملفات', 'النسخة دي محتاجة كمان ملفات الشهور دي:\n' + R.missing.map(m => 'Cashier-month-' + m).join('\n') + '\n\nاختار كل الملفات اللي في فولدر Backup مع بعض.'); return; }
      restore(R.db);
    });
    // where the backups go: each device has its own place
    const place = () => {
      if (G.CashierWeb || !AND || !AND.chooseBackupFolder) return null;
      const st = AND.backupPlace(), done = (r, first) => { if (r === 'ok') { app._bkOk = true; app._lastBak = 0; app.pref('bk_months', ''); app.scheduleBackup('force'); toast(app._lastBak ? (first ? 'النسخ رجعت للمكان الأصلي' : 'النسخ هتتحفظ في المكان الجديد') : 'المكان اتغيّر، بس النسخة ما اتحفظتش'); } else if (r === 'bad') alertDlg('مكان النسخ', 'مقدرتش أكتب في المكان ده. اختار فولدر تاني، أو اعمل فولدر جديد واختاره.'); app.refresh(); };
      return card([h('div', { class: 'prt' }, 'مكان النسخ'),
        h('div', { class: 'bcl' }, h('div', { class: 'm' }, h('b', null, h('bdi', { dir: 'ltr' }, AND.backupFolder())), h('small', null, st === 'bad' ? 'المكان ده مش متاح دلوقتي، فالنسخ بتتحفظ في المكان الأصلي لحد ما يرجع' : G.CashierPrint.isPC() ? 'على الكمبيوتر ده' : 'على الموبايل ده')), h('b', { class: st === 'bad' ? 't-bad' : 't-ok' }, st === 'bad' ? 'مش متاح' : 'شغال')),
        h('div', { class: 'g2 pbt', style: { margin: '6px 0 0' } }, h('button', { class: 'btn soft', onclick: () => { G.UI.vib(); G.__bkDir = r => done(r); AND.chooseBackupFolder(); } }, 'اختار مكان تاني'),
          h('button', { class: 'btn gray', disabled: !st, style: st ? null : { opacity: 0.5 }, onclick: async () => { if (!st) return; if (!await confirmDlg('المكان الأصلي', 'النسخ الجديدة هترجع تتحفظ في المكان الأصلي. النسخ القديمة هتفضل في مكانها.', 'رجّعه')) return; AND.resetBackupFolder(); done('ok', true); } }, 'المكان الأصلي')),
        st ? h('div', { class: 'muted', style: { fontSize: '12px', margin: '8px 4px 0' } }, 'النسخ القديمة لسه في المكان اللي اتحفظت فيه.') : null]);
    };
    const spot = c => (c.me ? place() || h('div', { class: 'note blue', style: { margin: 0 } }, 'على الآيفون مفيش نسخ تلقائي في فولدر.') : c.rep.k === 'ios' ? h('div', { class: 'note blue', style: { margin: 0 } }, 'على الآيفون مفيش نسخ تلقائي في فولدر.') :
      card([h('div', { class: 'prt' }, 'مكان النسخ'), h('div', { class: 'bcl' }, h('div', { class: 'm' }, h('b', null, h('bdi', { dir: 'ltr' }, c.live.bk || '—')), h('small', null, 'بيتغير من ' + (c.kind === 'pc' ? 'الكمبيوتر' : 'الهاتف') + ' نفسه')), h('b', { class: c.live.bks === 'bad' ? 't-bad' : 't-ok' }, c.live.bks === 'bad' ? 'مش متاح' : 'شغال'))]));
    const spots = app.devBox ? [app.devBox('phone', 'مكان النسخ على كل هاتف', spot), app.devBox('pc', 'مكان النسخ على كل كمبيوتر', spot)] : [place()];
    const body = [...spots, G.CashierWeb ? h('div', { class: 'note blue' }, 'على الآيفون مفيش نسخ تلقائي في فولدر. الداتا على النت وعلى باقي الأجهزة، ولو عايز نسخة عندك: دوس الزرار، واختار "Save to Files".') : h('div', { class: 'note green' }, 'مع كل تغيير، البرنامج بيحفظ نسخة اليوم لوحده في المكان اللي فوق، وبيحتفظ بنسخ آخر 7 أيام. وكل شهر قديم ليه ملف لوحده بيتكتب لما يتغير بس. ولو مسحت الفولدر الأصلي، بيعمله تاني لوحده مع أول تغيير.'),
      h('div', { class: 'note ' + (enc ? 'green' : '') }, enc ? 'النسخ متشفرة بالرقم السري بتاع صاحب المحل، ومحدش يقدر يفتحها أو يرجّعها من غيره.' : 'النسخ لسه مش متشفرة. فعّل الرقم السري من الإعدادات ← الأمان، والنسخ هتتشفر بيه.'),
      card([kv('آخر نسخة', last ? dateTime(last) : 'لسه'), kv('عدد الأصناف', this.db.items.length), kv('عدد الفواتير', this.db.invoices.length + (this.core.old() ? this.core.old().n : 0))]),
      G.CashierWeb ? null : h('button', { class: 'btn block', onclick: () => { app._bkOk = true; app.flush(); app._lastBak = 0; app.scheduleBackup('force'); toast(app._lastBak ? 'النسخة اتحفظت' : 'مقدرتش أحفظ النسخة، اتأكد إن فيه مساحة فاضية'); app.refresh(); } }, icon('backup'), 'احفظ نسخة دلوقتي'),
      h('button', { class: 'btn ' + (G.CashierWeb ? '' : 'soft ') + 'block mt', onclick: () => { app.flush(); const s = JSON.stringify(Object.assign({}, app.db._miss ? app.store.whole() : app.db, { _ts: Date.now() })); if (AND && AND.shareFile) { if (!AND.shareFile(s, '')) toast('مقدرتش أشارك الملف'); } else toast('المشاركة شغالة على الموبايل بس'); } }, icon('share'), G.CashierWeb ? 'احفظ نسخة في الملفات' : 'مشاركة النسخة (واتساب / Drive)'),
      sec('استرجاع'),
      h('div', { class: 'note' }, 'لو البرنامج اتمسح أو نقلت لجهاز تاني: سطّب البرنامج، وتعالى هنا واختار كل الملفات اللي في فولدر النسخ مع بعض (لو ما غيّرتوش بيبقى Download/Cashier/Backup). لو النسخة متشفرة هيطلب الرقم السري بتاع صاحب البرنامج. والصور اللي بتتصور أو بتتشير من البرنامج بتتحفظ في Download/Cashier/Images.'),
      fileIn,
      h('button', { class: 'btn gray block', onclick: () => fileIn.click() }, icon('ret'), 'استرجاع من ملفات')].filter(Boolean);
    return page({ title: 'النسخ الاحتياطي', back: true, body });
  };
})(window);
