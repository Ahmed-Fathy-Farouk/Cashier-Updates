/* Printed invoice (thermal receipt): each branch has its own design, live preview, test print */
(function (G) {
  'use strict';
  const App = G.App, CC = G.CashierCore;
  const { h, icon, page, sec, toast, fmt, vib, field, seg, sw, dateTime } = G.UI;
  const DEF = { paper: '80', font: 'md', brand: 'Blank', top: G.RCPT_LOGO ? 'logo' : 'word', logoImg: G.RCPT_LOGO || '', logoBW: G.RCPT_LOGO || '', logoDark: 70, qr: 1, address: 1, phone: 1, no: 1, date: 1, seller: 1, customer: 1, disc: 1, pieces: 1, pay: 1, footer: 1 };
  // each branch has its own settings (settings.receipt_<branch>); one that never changed anything keeps the shared ones from before
  App.receiptCfg = (db, bid) => Object.assign({}, DEF, (db.settings && ((bid && db.settings['receipt_' + bid]) || db.settings.receipt)) || {});
  // "same settings on the other branch": o = { app, kind, label, get(bid), put(bid) }
  App.applyToOthers = o => {
    const app = o.app, br = app.br(), others = app.myBranches(app.realUser && app.core.isBoss(app.realUser) ? app.realUser : app.user).filter(b => b.id !== br.id); if (!others.length) return null;
    const same = b => o.get(b.id) === o.get(br.id), diff = others.filter(b => !same(b));
    if (!diff.length) return h('div', { class: 'note green', style: { textAlign: 'center' } }, others.length === 1 ? o.label + ' في ' + others[0].name + ' زي هنا بالظبط' : o.label + ' في كل الفروع زي هنا بالظبط');
    const go = async L => {
      const nm = L.map(b => b.name).join(' و');
      if (!await G.UI.confirmDlg('تطبيق على ' + nm, o.label + ' في ' + nm + ' هتبقى زي ' + br.name + ' بالظبط، واللي متظبط هناك هيتبدّل.\nالطابعة نفسها مش هتتغير.', 'طبّق')) return;
      L.forEach(b => o.put(b.id)); app.save(); L.forEach(b => app.core.log(b.id, app.user.id, 'settings', 'edit', o.label + ': اتنقلت من ' + br.name)); toast('اتطبقت على ' + nm); app.refresh();
    };
    return h('button', { class: 'btn soft block mt', onclick: () => {
      vib(); if (others.length === 1) { go(others); return; }
      const s = G.UI.sheet('تطبّق الإعدادات دي على مين؟', () => diff.map(b => h('button', { class: 'btn gray block', style: { marginBottom: '8px' }, onclick: () => { s.close(); go([b]); } }, b.name)).concat(diff.length > 1 ? h('button', { class: 'btn block', onclick: () => { s.close(); go(diff); } }, 'كلهم') : []));
    } }, others.length === 1 ? 'طبّق الإعدادات دي على ' + others[0].name : 'طبّق الإعدادات دي على فرع تاني');
  };
  const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const n = v => fmt(v);
  const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const dmyEn = ts => { const d = CC.cairoParts(ts || CC.clock()); return String(d.d).padStart(2, '0') + '-' + MON[d.m - 1] + '-' + String(d.y).slice(2); };
  // the small mark under the brand: nothing for the first branch, its number for the others
  App.receiptMark = (db, br) => { if (br.mark != null && br.mark !== '') return br.mark; const i = (db.branches || []).findIndex(b => b.id === br.id); return i > 0 ? String(i + 1) : ''; };
  // the receipt as a self-contained HTML (also what the PC will print)
  // thermal printers have no gray: white cards with a thin black frame, or solid black
  App.receiptHTML = (inv, br, R, db) => {
    db = db || (G.App && G.App.db) || { branches: [] };
    const W = R.paper === '58' ? 220 : 300, F = { sm: 11, md: 12, lg: 13.5 }[R.font] || 12;
    const lines = inv.lines || [];
    const list = l => (l.list != null ? l.list + (l.adj || 0) : l.price); const ldisc = l => (l.disc != null ? l.disc : Math.max(0, list(l) - l.price)) * l.qty;
    const pieces = lines.reduce((a, l) => a + l.qty, 0);
    const disc = lines.reduce((a, l) => a + ldisc(l), 0);
    const mark = App.receiptMark(db, br);
    const rows = lines.map((l, i) => { const d = ldisc(l);
      return '<div class="row"><b class="c">' + esc(l.code) + '</b><div>' + l.qty + '</div><div>' + n(list(l)) + ' ج</div><div>' + (d ? n(d) + ' ج' : '—') + '</div><div>' + n(l.price * l.qty) + ' ج</div></div>'; }).join('');
    const foot = R.footer ? (br.footer || []).filter(Boolean).map(esc).join('<br>') : '';
    const left = [R.no ? ['رقم الفاتورة', esc(inv.no)] : null, R.seller ? [inv.own ? 'الشريك' : 'البائع', esc(inv.sellerName || '')] : null].filter(Boolean);
    const right = [R.date ? ['التاريخ', '<bdi dir="ltr">' + dmyEn(inv.ts) + '</bdi>'] : null, R.customer ? ['العميل', inv.customer && inv.customer.name ? esc(inv.customer.name) : '—'] : null].filter(Boolean);
    const card = xs => xs.length ? '<div class="ic">' + xs.map(x => '<div><span>' + x[0] + '</span><b>' + x[1] + '</b></div>').join('') + '</div>' : '';
    const contact = [R.address && br.address ? 'العنوان: ' + esc(br.address) : '', R.phone && br.phone ? '<div class="lt"><span class="en">WhatsApp</span>: ' + esc(br.phone) + '</div>' : ''].filter(Boolean).join('');
    const L = br.links || {}; const qs = R.paper === '58' ? 52 : 64;
    const qrs = R.qr && G.QR ? [['fb', 'Facebook'], ['ig', 'Instagram'], ['tt', 'TikTok']].filter(([k]) => L[k]).map(([k, t]) => '<div><i style="width:' + (qs + 6) + 'px">' + G.QR.svg(L[k], qs) + '</i><span class="en">' + t + '</span></div>').join('') : '';
    const useLogo = R.top === 'logo' && R.logoBW;
    const sub = (R.pieces || (R.disc && disc)) ? '<div class="sub">' + (R.pieces ? '<span>عدد القطع: <b>' + pieces + '</b></span>' : '<span></span>') + (R.disc && disc ? '<span>إجمالي الخصم: <b>' + n(disc) + ' ج</b></span>' : '') + '</div>' : '';
    return '<div class="rcpt' + (R.paper === '58' ? ' p58' : '') + '" style="width:' + W + 'px;font-size:' + F + 'px">' +
      '<div class="brand"><span class="w">' + (useLogo ? '<img class="lgi" src="' + R.logoBW + '">' : '<b>' + esc(R.brand || br.name) + '</b>') + (mark ? '<i>' + esc(mark) + '</i>' : '') + '</span></div>' +
      (left.length || right.length ? '<div class="info">' + card(left) + card(right) + '</div>' : '') +
      '<div class="row th"><div>الكود</div><div>العدد</div><div>السعر</div><div>الخصم</div><div>الإجمالي</div></div>' + rows + sub +
      '<div class="tot"><span>الإجمالي</span><b>' + n(inv.total) + ' ج</b></div>' +
      (R.pay ? '<div class="pay"><div><span>فودافون كاش</span><b>' + n(inv.voda || 0) + ' ج</b></div><div><span>نقدي</span><b>' + n((inv.total || 0) - (inv.voda || 0)) + ' ج</b></div></div>' : '') +
      (contact ? '<div class="ft">' + contact + '</div>' : '') +
      (qrs ? '<div class="qrs">' + qrs + '</div>' : '') +
      (foot ? '<div class="pol">' + foot + '</div>' : '') + '</div>';
  };
  const EX = '-webkit-print-color-adjust:exact;print-color-adjust:exact;';
  App.receiptCSS = (G.RCPT_FONT ? '@font-face{font-family:RcptEn;src:url(' + G.RCPT_FONT + ') format("woff")}' : '') +
    '.rcpt{background:#fff;color:#000;direction:rtl;font-family:"Segoe UI",Tahoma,sans-serif;padding:12px 10px 14px;margin:0 auto;line-height:1.4;box-sizing:border-box}.rcpt *{box-sizing:border-box;' + EX + '}' +
    '.rcpt .en{font-family:RcptEn,"Segoe UI",sans-serif;text-transform:uppercase;letter-spacing:.04em;direction:ltr;unicode-bidi:isolate}' +
    '.rcpt .brand{text-align:center;line-height:1;background:#fff;border:1.6px solid #000;border-radius:14px;padding:.8em .5em 1.1em}.rcpt .brand .w{display:inline-block;position:relative;direction:ltr}.rcpt .brand b{font-family:Montserrat,"Segoe UI Black","Arial Black",Arial,sans-serif;font-weight:900;font-size:3.5em;letter-spacing:.14em}' +
    '.rcpt .brand i{font-style:normal;font-family:Arial,sans-serif;font-size:.55em;font-weight:400;position:absolute;right:.5em;bottom:-.85em}' +
    '.rcpt .lgi{display:block;max-width:min(200px,100%);max-height:110px;margin:0 auto;mix-blend-mode:multiply}.rcpt .brand .w img+i{bottom:-1em}' +
    '.rcpt .info{display:flex;gap:6px;margin-top:6px}.rcpt .ic{flex:1;background:#fff;border:1.6px solid #000;border-radius:10px;padding:.35em .65em}.rcpt .ic div{display:flex;justify-content:space-between;gap:4px;padding:.15em 0;font-size:.95em}.rcpt .ic span{opacity:1}.rcpt .ic b{font-weight:800;font-size:1.05em}' +
    '.rcpt .row{display:grid;grid-template-columns:1.1fr .7fr 1fr 1fr 1.1fr;align-items:center;border-radius:8px;padding:.1em .2em;margin-top:3px;min-height:0;gap:0;text-align:center;font-weight:600;background:#fff;border:1.6px solid #000}.rcpt .row.th{border-color:#000;background:#000;color:#fff;font-weight:700;font-size:.9em;padding:.15em .2em;margin-top:6px}.rcpt .row::before,.rcpt .row::after{display:none}.rcpt .row b.c{font-family:Arial,sans-serif;font-weight:700}' +
    '.rcpt .sub{display:flex;justify-content:space-between;font-size:.95em;background:#fff;border:1.6px solid #000;border-radius:10px;padding:.4em .8em;margin-top:6px}' +
    '.rcpt .tot{font-size:1em;display:flex;justify-content:space-between;align-items:center;background:#000;color:#fff;border-radius:14px;margin-top:8px;padding:.5em .9em}.rcpt .tot span{font-weight:700;font-size:1.05em}.rcpt .tot b{font-size:1.65em;font-weight:800}' +
    '.rcpt .pay{display:flex;gap:6px;margin-top:6px}.rcpt .pay div{flex:1;display:flex;justify-content:space-between;background:#fff;border:1.6px solid #000;border-radius:8px;padding:.2em .65em;font-size:.9em}' +
    '.rcpt .ft{text-align:center;font-size:.92em;line-height:1.75;background:#fff;border:1.6px solid #000;border-radius:12px;padding:.5em .6em;margin-top:10px}.rcpt .ft .lt{direction:ltr}' +
    '.rcpt .qrs{display:flex;gap:6px;margin-top:8px}.rcpt .qrs>div{flex:1;text-align:center;background:#fff;border:1.6px solid #000;border-radius:12px;padding:.4em 0 .3em}.rcpt .qrs i{display:inline-block;background:#fff;border-radius:6px;padding:3px}.rcpt .qrs svg{width:100% !important;height:auto !important;display:block}.rcpt .qrs span{display:block;font-weight:700;font-size:.8em;margin-top:2px}' +
    '.rcpt.p58 .info,.rcpt.p58 .pay{flex-direction:column;gap:4px}' +
    '.rcpt .pol{background:#000;color:#fff;border-radius:12px;padding:.55em .6em;text-align:center;font-size:.88em;font-weight:700;line-height:1.6;margin-top:8px}';
  App.sampleInvoice = br => ({ no: 2397, ts: Date.now(), sellerName: 'علي', customer: { name: '', phone: '' }, voda: 0,
    lines: [{ code: 'B151', name: 'بنطلون', qty: 1, list: 650, price: 600 }, { code: 'S032', name: 'قميص', qty: 2, list: 450, price: 450 }], total: 1500 });
  App.printReceipt = App.printReceipt || ((app, inv) => { toast('لسه مفيش كمبيوتر طباعة متوصل للفرع ده'); });

  App.screens.receiptDesign = function () {
    const app = this, core = this.core, br = this.br();
    if (!this.see('receipt')) return page({ title: 'إعدادات الفاتورة', back: true });
    const S = this.db.settings; const KEY = 'receipt_' + br.id, R = App.receiptCfg(this.db, br.id);
    const prev = h('div', { class: 'rprev' });
    const draw = () => { prev.innerHTML = '<style>' + App.receiptCSS + '</style>' + App.receiptHTML(App.sampleInvoice(br), br, R, app.db); };
    const saveR = (k, v, label) => { R[k] = v; S[KEY] = Object.assign({}, R); app.save(); core.log(br.id, app.user.id, 'settings', 'edit', 'إعدادات الفاتورة: ' + label); draw(); drawSync(); };
    const syncBox = h('div'), drawSync = () => { syncBox.innerHTML = ''; G.UI.add(syncBox, App.applyToOthers({ app, label: 'إعدادات الفاتورة', get: b => { const c = App.receiptCfg(app.db, b); return JSON.stringify(Object.keys(c).sort().map(k => [k, c[k]])); }, put: b => { S['receipt_' + b] = JSON.parse(JSON.stringify(App.receiptCfg(app.db, br.id))); } })); }; drawSync();
    const tg = (k, t) => h('div', { class: 'perm' }, h('div', { class: 'mid' }, t), sw(!!R[k], v => saveR(k, v ? 1 : 0, t + (v ? ' يظهر' : ' مخفي'))));
    // the top of the invoice: the big word, or an uploaded logo (printed black and white)
    const bw = (src, dark, done) => {
      const im = new Image(); im.onload = () => {
        const W = Math.min(380, im.width), H = Math.round(im.height * W / im.width); const c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d');
        x.fillStyle = '#fff'; x.fillRect(0, 0, W, H); x.drawImage(im, 0, 0, W, H); const d = x.getImageData(0, 0, W, H); const th = 40 + (Number(dark) || 0) * 2.1;
        for (let i = 0; i < d.data.length; i += 4) { const a = d.data[i + 3] / 255; const g = (0.3 * d.data[i] + 0.59 * d.data[i + 1] + 0.11 * d.data[i + 2]) * a + 255 * (1 - a); const v = g < th ? 0 : 255; d.data[i] = d.data[i + 1] = d.data[i + 2] = v; d.data[i + 3] = 255; }
        x.putImageData(d, 0, 0); done(c.toDataURL('image/png'));
      }; im.src = src;
    };
    const topBlock = () => {
      const fileIn = h('input', { type: 'file', accept: 'image/*', class: 'hidden' });
      fileIn.addEventListener('change', () => {
        const f = fileIn.files && fileIn.files[0]; if (!f) return;
        const r = new FileReader(); r.onload = () => { const im = new Image(); im.onload = () => { const W = Math.min(600, im.width), H = Math.round(im.height * W / im.width); const c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, W, H); x.drawImage(im, 0, 0, W, H); const src = c.toDataURL('image/jpeg', 0.9);
          bw(src, R.logoDark, out => { R.logoImg = src; R.logoBW = out; R.top = 'logo'; saveR('top', 'logo', 'لوجو جديد'); app.refresh(); }); }; im.src = r.result; }; r.readAsDataURL(f); fileIn.value = '';
      });
      const wordIn = G.UI.inp({ value: R.brand }); wordIn.addEventListener('change', () => saveR('brand', wordIn.value.trim() || 'Blank', 'الكلمة الكبيرة'));
      const opt = (k, pv, t, extra, onclick) => h('div', { class: 'ropt' + (R.top === k ? ' on' : ''), onclick }, R.top === k ? h('span', { class: 'ck' }, '✓') : null, h('div', { class: 'pv' }, pv), h('b', null, t), extra);
      const kids = [h('div', { class: 'ropts' },
        opt('word', h('b', { class: 'w' }, R.brand || 'Blank'), 'الكلمة الكبيرة', wordIn, e => { if (e.target === wordIn) return; if (R.top !== 'word') { saveR('top', 'word', 'الكلمة الكبيرة فوق'); app.refresh(); } }),
        opt('logo', R.logoImg ? h('img', { src: R.logoImg }) : h('div', { class: 'plus' }, '+'), 'لوجو (صورة)', R.logoImg ? h('small', null, 'تغيّرها أو تشيلها من تحت') : h('small', null, 'دوس وارفع الصورة'), () => { if (!R.logoImg) { fileIn.click(); return; } if (R.top !== 'logo') { saveR('top', 'logo', 'اللوجو فوق'); app.refresh(); } })), fileIn];
      if (R.logoImg) {
        const rng = h('input', { type: 'range', min: '0', max: '100', value: String(R.logoDark), class: 'rng' });
        rng.addEventListener('change', () => { const v = Number(rng.value); bw(R.logoImg, v, out => { R.logoBW = out; saveR('logoDark', v, 'تغميق اللوجو'); }); });
        kids.push(field('تغميق اللوجو في الطباعة', rng), h('div', { class: 'btns' }, h('button', { class: 'btn gray sm', onclick: () => fileIn.click() }, 'تغيير الصورة'), h('button', { class: 'btn redsoft sm', onclick: () => { R.logoImg = ''; R.logoBW = ''; saveR('top', 'word', 'شيل اللوجو'); app.refresh(); } }, 'شيل الصورة')));
      }
      kids.push(h('div', { class: 'muted', style: { margin: '8px 4px 0', fontSize: '12px' } }, 'اختار واحدة منهم تظهر فوق الفاتورة. الطابعة بتطبع أبيض وأسود بس، والمعاينة فوق هي اللي هتطلع على الورق بالظبط. الرقم الصغير بتاع الفرع التاني بيظهر تحتها لوحده.'));
      const box = h('div', { class: 'mbig' }); kids.forEach(k => box.appendChild(k)); return box;
    };
    draw();
    const body = [
      App.printerBlock ? App.printerBlock(app) : null,
      App.printerCard ? App.printerCard(app, 'inv') : null,
      h('div', { class: 'card ncs' }, h('div', { class: 'perm' }, h('div', { class: 'mid' }, 'لازم اسم العميل ورقم التليفون', h('small', null, 'مفتوح: الفاتورة ما تتحفظش ولا تطبع من غيرهم. الرقم 11 رقم ويبدأ بـ 01')), sw(!!R.needCust, v => saveR('needCust', v ? 1 : 0, 'لازم اسم العميل ورقم التليفون: ' + (v ? 'مفتوح' : 'مقفول'))))),
      h('div', { class: 'mbig' }, h('h4', null, 'المعاينة (نفس الطباعة)'), prev),
      h('div', { class: 'mbig' }, field('مقاس الورق', seg([{ v: '80', t: '80 مم' }, { v: '58', t: '58 مم' }], R.paper, v => saveR('paper', v, 'ورق ' + v + ' مم'))),
        field('حجم الخط', seg([{ v: 'sm', t: 'صغير' }, { v: 'md', t: 'عادي' }, { v: 'lg', t: 'كبير' }], R.font, v => saveR('font', v, 'حجم الخط')))),
      sec('فوق الفاتورة'),
      topBlock(),
      sec('جوه الفاتورة'),
      h('div', { class: 'card', style: { padding: 0 } }, tg('no', 'رقم الفاتورة'), tg('date', 'التاريخ والوقت'), tg('seller', 'اسم البائع'), tg('customer', 'اسم العميل'), tg('disc', 'الخصم'), tg('pieces', 'عدد القطع'), tg('pay', 'فودافون كاش والنقدي')),
      sec('تحت الفاتورة'),
      h('div', { class: 'card', style: { padding: 0 } }, tg('address', 'العنوان'), tg('phone', 'رقم الواتساب'), tg('qr', 'QR الفيسبوك والإنستجرام والتيك توك'), tg('footer', 'سياسة الاستبدال (في بطاقة)')),
      h('div', { class: 'muted', style: { margin: '0 8px 10px' } }, 'العنوان والواتساب ولينكات الـ QR والسياسة بتتعدّل من ترس كل فرع.'),
      h('button', { class: 'btn block mt', onclick: () => { vib(); App.printReceipt(app, App.sampleInvoice(br)); } }, icon('receipt'), 'طباعة فاتورة تجريبية'), syncBox];
    return page({ title: 'إعدادات الفاتورة', sub: 'لفرع ' + br.name + ' بس', back: true, body });
  };
})(window);
