/* Cashier core: data model + business logic (no DOM) */
(function (G) {
  'use strict';
  const OLD_MASTER = '20012026';
  const DB_VERSION = 2;
  const PIN_MIN = 6;

  // ---------- small utils ----------
  const r2 = n => Math.round((Number(n) || 0) * 100) / 100;
  const num = v => { const n = parseFloat(String(v == null ? '' : v).replace(/,/g, '').replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d))); return isFinite(n) ? n : 0; };
  let _c = 0;
  // sync: while a recorded operation runs (or is replayed on another device), time and ids come from its context
  let CTX = null;
  const setCtx = c => { CTX = c; };
  // device clock corrected by the internet time (the difference is measured when online)
  let CLOCK = 0; const setClock = ms => { CLOCK = Math.round(Number(ms) || 0); }; // whole milliseconds: the ids and the months' files are made from it
  // the owner's own setting (settings.clock): his minutes over the internet's time, and summer/winter time from the moment he chose it
  let SRC = null; const setClockSrc = f => { SRC = f; };
  const clockAdj = () => { let c = null; try { c = SRC && SRC(); } catch (e) { } return c && c.mode === 'manual' ? Math.round(Number(c.adj) || 0) : 0; };
  const clock = () => Date.now() + CLOCK + clockAdj();
  let TZR = []; const addTz = L => { (L || []).forEach(r => { if (r && r.from && !TZR.some(x => x.from === r.from && x.v === r.v)) TZR = TZR.concat([{ from: r.from, v: r.v }]).sort((a, b) => a.from - b.from); }); };
  // true while an operation made by a program older than build v is replayed (it must give what it gave then)
  const oldOp = v => !!(CTX && CTX.v && CTX.v < v);
  const MN = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
  const now = () => (CTX ? CTX.ts : clock());
  const uid = () => CTX ? CTX.ts.toString(36) + (CTX.dev || 'x') + (++CTX.n).toString(36) : Date.now().toString(36) + (++_c).toString(36) + Math.random().toString(36).slice(2, 6);
  const pad = n => String(n).padStart(2, '0');
  const ymd = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  // Egypt time computed from UTC (no dependency on the device time zone)
  function lastWd(y, m, wd) { const d = new Date(Date.UTC(y, m + 1, 0)); while (d.getUTCDay() !== wd) d.setUTCDate(d.getUTCDate() - 1); return d.getUTCDate(); }
  function egyptOffset(ts) {
    if (TZR.length && ts >= TZR[0].from) { let v = 'auto'; for (const r of TZR) if (r.from <= ts) v = r.v; if (v !== 'auto') return v === 'summer' ? 3 : 2; }
    const y = new Date(ts).getUTCFullYear(); if (y < 2023) return 2;
    const start = Date.UTC(y, 3, lastWd(y, 3, 5)) - 2 * 3600000; // last Friday of April, 00:00 Cairo
    const end = Date.UTC(y, 9, lastWd(y, 9, 4) + 1) - 3 * 3600000; // end of last Thursday of October
    return ts >= start && ts < end ? 3 : 2;
  }
  function cairoParts(ts) {
    const d = new Date(Number(ts) + egyptOffset(Number(ts)) * 3600000);
    return { y: d.getUTCFullYear(), m: d.getUTCMonth() + 1, d: d.getUTCDate(), h: d.getUTCHours(), mi: d.getUTCMinutes() };
  }
  const cairoInput = ts => { const p = cairoParts(ts); return p.y + '-' + pad(p.m) + '-' + pad(p.d) + 'T' + pad(p.h) + ':' + pad(p.mi); };
  function cairoToTs(str) {
    const m = String(str || '').match(/^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?/); if (!m) return null;
    const g = Date.UTC(+m[1], +m[2] - 1, +m[3], +(m[4] || 12), +(m[5] || 0));
    let t = g - egyptOffset(g) * 3600000; t = g - egyptOffset(t) * 3600000; return t;
  }
  // similar-name detection (hamza, taa marbuta, alef maqsura, spaces, one typo)
  const normName = x => String(x || '').replace(/[\u064B-\u0652\u0640]/g, '').replace(/[أإآٱ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').replace(/ؤ/g, 'و').replace(/ئ/g, 'ي').replace(/\s+/g, ' ').trim().toLowerCase();
  function lev1(a, b) { if (a === b) return true; if (Math.abs(a.length - b.length) > 1) return false; let i = 0, j = 0, d = 0; while (i < a.length && j < b.length) { if (a[i] === b[j]) { i++; j++; continue; } if (++d > 1) return false; if (a.length > b.length) i++; else if (b.length > a.length) j++; else { i++; j++; } } return d + (a.length - i) + (b.length - j) <= 1; }
  function findSimilar(list, name, get) { const n = normName(name); if (!n) return null; get = get || (x => x.name); let best = null;
    const dg = t => t.replace(/\D/g, '');
    for (const x of list) { const m = normName(get(x)); if (m === n) return x; if (!best && dg(m) === dg(n) && n.replace(/ /g, '').length >= 4 && lev1(m.replace(/ /g, ''), n.replace(/ /g, ''))) best = x; } return best; }
  const tsLabel = ts => { const p = cairoParts(ts); const h = p.h % 12 || 12; return pad(p.d) + '-' + pad(p.m) + '-' + p.y + ' ' + h + ':' + pad(p.mi) + (p.h < 12 ? ' ص' : ' م'); };
  const cymd = ts => { const p = cairoParts(ts); return p.y + '-' + pad(p.m) + '-' + pad(p.d); };
  const parseYmd = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
  const addDays = (s, n) => { const d = parseYmd(s); d.setDate(d.getDate() + n); return ymd(d); };
  const daysBetween = (a, b) => Math.round((parseYmd(b) - parseYmd(a)) / 86400000);
  const codeParts = c => { const m = String(c || '').match(/^([A-Z]*)(\d*)(.*)$/) || ['', '', '', '']; return [m[1], m[2] === '' ? -1 : Number(m[2]), m[3]]; };
  const codeCmp = (a, b) => { const x = codeParts(a), y = codeParts(b); return x[0].localeCompare(y[0]) || (x[1] - y[1]) || x[2].localeCompare(y[2]); };
  const normCode = c => String(c == null ? '' : c).replace(/\s+/g, '').replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).toUpperCase();

  // sha-256 (small implementation, for PIN hashing)
  function sha256(ascii) {
    const rr = (v, a) => (v >>> a) | (v << (32 - a));
    const maxWord = Math.pow(2, 32); let result = ''; const words = []; const bitLen = ascii.length * 8;
    let hash = [], k = []; let primeCounter = 0; const isComposite = {};
    for (let c = 2; primeCounter < 64; c++) {
      if (!isComposite[c]) {
        for (let i = 0; i < 313; i += c) isComposite[i] = c;
        hash[primeCounter] = (Math.pow(c, .5) * maxWord) | 0;
        k[primeCounter++] = (Math.pow(c, 1 / 3) * maxWord) | 0;
      }
    }
    hash = hash.slice(0, 8);
    ascii += '\x80';
    while (ascii.length % 64 - 56) ascii += '\x00';
    for (let i = 0; i < ascii.length; i++) {
      const j = ascii.charCodeAt(i);
      words[i >> 2] |= j << ((3 - i) % 4) * 8;
    }
    words[words.length] = ((bitLen / maxWord) | 0);
    words[words.length] = (bitLen);
    for (let j = 0; j < words.length;) {
      const w = words.slice(j, j += 16); const oldHash = hash; hash = hash.slice(0, 8);
      for (let i = 0; i < 64; i++) {
        const w15 = w[i - 15], w2 = w[i - 2]; const a = hash[0], e = hash[4];
        const temp1 = hash[7] + (rr(e, 6) ^ rr(e, 11) ^ rr(e, 25)) + ((e & hash[5]) ^ ((~e) & hash[6])) + k[i] +
          (w[i] = (i < 16) ? w[i] : (w[i - 16] + (rr(w15, 7) ^ rr(w15, 18) ^ (w15 >>> 3)) + w[i - 7] + (rr(w2, 17) ^ rr(w2, 19) ^ (w2 >>> 10))) | 0);
        const temp2 = (rr(a, 2) ^ rr(a, 13) ^ rr(a, 22)) + ((a & hash[1]) ^ (a & hash[2]) ^ (hash[1] & hash[2]));
        hash = [(temp1 + temp2) | 0].concat(hash); hash[4] = (hash[4] + temp1) | 0;
      }
      for (let i = 0; i < 8; i++) hash[i] = (hash[i] + oldHash[i]) | 0;
    }
    for (let i = 0; i < 8; i++) for (let j = 3; j + 1; j--) { const b = (hash[i] >> (j * 8)) & 255; result += ((b < 16) ? 0 : '') + b.toString(16); }
    return result;
  }
  // Arabic-Indic / Persian digits typed on an Arabic keyboard count as normal digits
  const toEn = v => String(v == null ? '' : v).replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/[۰-۹]/g, d => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d));
  const hashPin = p => sha256('cashier:' + String(p));

  // ---------- permissions ----------
  const PERMS = [
    { g: 'البيع', k: 'sell', t: 'يبيع ويعمل فاتورة' },
    { g: 'البيع', k: 'hold', t: 'تعليق الفاتورة والفواتير المعلقة' },
    { g: 'البيع', k: 'sellerAdd', t: 'إضافة بائع جديد' },
    { g: 'البيع', k: 'sellerDel', t: 'مسح بائع' },
    { g: 'البيع', k: 'salesLog', t: 'يشوف سجل المبيعات' },
    { g: 'البيع', k: 'belowFinal', t: 'يشوف إشعارات البيع بسعر أقل من النهائي' },
    { g: 'المرتجعات', k: 'ret', t: 'يعمل مرتجع واستبدال' },
    { g: 'المرتجعات', k: 'retLog', t: 'سجل المرتجعات' },
    { g: 'المرتجعات', k: 'retLate', t: 'يعمل مرتجع بعد المدة المسموحة' },
    { g: 'المرتجعات', k: 'retReasons', t: 'يضيف ويعدّل أسباب المرتجع' },
    { g: 'المرتجعات', k: 'retOld', t: 'مرتجع فاتورة قديمة (قبل البرنامج)' },
    { g: 'الأكواد والمخزن', k: 'codes', t: 'يشوف الأكواد' },
    { g: 'الأكواد والمخزن', k: 'cbTop', t: 'الأكثر مبيعًا' },
    { g: 'الأكواد والمخزن', k: 'cbNear', t: 'قربت تخلص' },
    { g: 'الأكواد والمخزن', k: 'cbLow', t: 'الأقل مبيعًا' },
    { g: 'الأكواد والمخزن', k: 'codesZero', t: 'الأكواد اللي بالصفر' },
    { g: 'الأكواد والمخزن', k: 'stockView', t: 'يشوف المخزن' },
    { g: 'الأكواد والمخزن', k: 'codeCard', t: 'يفتح كارت الصنف من الأكواد' },
    { g: 'الأكواد والمخزن', k: 'stockLog', t: 'يشوف سجل تعديلات المخزن' },
    { g: 'الأكواد والمخزن', k: 'items', t: 'يعدّل الأصناف والأسعار', cols: 'items' },
    { g: 'الأكواد والمخزن', k: 'adjust', t: 'يعمل جرد صنف من كارت الصنف (بيعدّل الكمية على طول)' },
    { g: 'الأكواد والمخزن', k: 'transfer', t: 'يحوّل بضاعة للفرع التاني' },
    { g: 'المشتريات', k: 'purchase', t: 'يعمل فاتورة مشتريات' },
    { g: 'المشتريات', k: 'purchasesLog', t: 'يشوف سجل المشتريات' },
    { g: 'المشتريات', k: 'purchasesEditLog', t: 'يشوف سجل تعديلات المشتريات' },
    { g: 'الجرد', k: 'count', t: 'يعمل جرد' },
    { g: 'الجرد', k: 'countLog', t: 'سجل الجرد' },
    { g: 'الجرد', k: 'countEdits', t: 'سجل تعديلات الجرد' },
    { g: 'الجرد', k: 'countApprove', t: 'يعتمد الجرد (يصلّح الكميات)' },
    { g: 'الفلوس', k: 'expense', t: 'يسجل مصروف' },
    { g: 'الفلوس', k: 'expLog', t: 'سجل المصاريف' },
    { g: 'الفلوس', k: 'expAsset', t: 'يعلّم المصروف أصل ثابت' },
    { g: 'الفلوس', k: 'cashView', t: 'يشوف الدرج والخزنة' },
    { g: 'الفلوس', k: 'cashManage', t: 'إيداع وسحب وتحويل فلوس' },
    { g: 'الفلوس', k: 'closing', t: 'تقفيل النهارده (في المبيعات)' },
    { g: 'الفلوس', k: 'closingDays', t: 'تقفيلات الأيام (كل الأيام)' },
    { g: 'التقارير', k: 'reportsMenu', t: 'التقارير' },
    { g: 'التقارير', k: 'repFull', t: 'التقرير الشامل' },
    { g: 'التقارير', k: 'repExp', t: 'تقرير المصاريف' },
    { g: 'التقارير', k: 'repDist', t: 'تقرير توزيع الأرباح' },
    { g: 'التقارير', k: 'repPur', t: 'تقرير المشتريات' },
    { g: 'التقارير', k: 'repRet', t: 'تقرير المرتجعات' },
    { g: 'التقارير', k: 'reports', t: 'تقرير المبيعات' },
    { g: 'التقارير', k: 'repDash', t: 'داشبورد المبيعات' },
    { g: 'التقارير', k: 'repShare', t: 'مشاركة التقارير' },
    { g: 'التقارير', k: 'viewCost', t: 'يشوف سعر الجملة والأرباح' },
    { g: 'التقارير', k: 'customers', t: 'يشوف قاعدة العملاء ومشترياتهم' },
    { g: 'التقارير', k: 'logs', t: 'يشوف سجلات التعديلات (المبيعات والمرتجعات والمصاريف)' },
    { g: 'التعديل', k: 'invEdit', t: 'يعدّل فواتير المبيعات', lim: 'editMins', cols: 'invEdit' },
    { g: 'التعديل', k: 'invCancel', t: 'يلغي فواتير المبيعات', lim: 'cancelMins' },
    { g: 'التعديل', k: 'retEdit', t: 'يعدّل ويلغي مرتجعات النهارده', cols: 'retEdit' },
    { g: 'التعديل', k: 'retEditOld', t: 'يعدّل ويلغي المرتجعات القديمة', cols: 'retEditOld' },
    { g: 'التعديل', k: 'expEdit', t: 'يعدّل ويلغي المصاريف', cols: 'expEdit' },
    { g: 'التعديل', k: 'purEdit', t: 'يعدّل ويلغي المشتريات', cols: 'purEdit' },
    { g: 'الإدارة', k: 'backup', t: 'يعمل نسخة احتياطية ويرجّعها' },
    { g: 'الإدارة', k: 'categories', t: 'الأصناف' },
    { g: 'الإدارة', k: 'founding', t: 'التأسيس والشركاء' },
    { g: 'الإدارة', k: 'monthClose', t: 'تقفيل الشهر وتوزيع الأرباح' },
    { g: 'الإدارة', k: 'monthEdit', t: 'تعديل أرقام الشهر المتقفل' },
    { g: 'الإدارة', k: 'users', t: 'المستخدمين والصلاحيات' },
    { g: 'الإدارة', k: 'settings', t: 'الإعدادات' },
    { g: 'الإدارة', k: 'receipt', t: 'إعدادات الفاتورة' },
    { g: 'الإدارة', k: 'branchManage', t: 'إضافة فرع وتعديل بياناته' },
    { g: 'الإدارة', k: 'devices', t: 'الأجهزة والموافقة عليها' },
    { g: 'الفلوس', k: 'expSafe', t: 'يصرف من خزنة الفرع' },
    { g: 'الفلوس', k: 'expCats', t: 'يضيف ويعدّل بنود المصاريف' }
  ];
  // editing / cancelling sales invoices and returns: never for sellers
  const OWNER_ONLY = ['invEdit', 'invCancel', 'retEdit', 'retEditOld', 'monthEdit'];
  const EDIT_COLS = {
    invEdit: [['lines', 'الأصناف (الكود والعدد)'], ['disc', 'الخصم'], ['adj', 'تعديل السعر'], ['voda', 'ملاحظات الكاش'], ['seller', 'البائع'], ['customer', 'العميل'], ['date', 'التاريخ والوقت']],
    retEdit: [['qty', 'العدد'], ['price', 'سعر الحتة'], ['reason', 'السبب'], ['doer', 'القائم بالمرتجع'], ['date', 'التاريخ والوقت']],
    retEditOld: [['qty', 'العدد'], ['price', 'سعر الحتة'], ['reason', 'السبب'], ['doer', 'القائم بالمرتجع'], ['date', 'التاريخ والوقت']],
    expEdit: [['cat', 'البند'], ['amount', 'المبلغ'], ['doer', 'القائم بالعملية'], ['asset', 'أصل ثابت'], ['date', 'التاريخ والوقت']],
    purEdit: [['qty', 'العدد'], ['name', 'اسم الصنف'], ['supplier', 'التاجر'], ['prices', 'الأسعار (جملة وبيع ونهائي)'], ['doer', 'القائم بالعملية'], ['date', 'التاريخ والوقت']],
    items: [['code', 'الكود'], ['name', 'الاسم'], ['cat', 'الفئة'], ['prices', 'سعر البيع والنهائي'], ['cost', 'سعر الجملة']]
  };
  const ROLE_NAMES = { owner: 'صاحب المحل', viewer: 'صاحب محل (اطلاع)', seller: 'بائع' };
  // "owner (view only)": does what a seller does, sees everything, and changes only what is unlocked for him
  const VIEW_PERMS = ['salesLog', 'belowFinal', 'retLog', 'codes', 'cbTop', 'cbNear', 'cbLow', 'codesZero', 'stockView', 'codeCard', 'stockLog', 'purchasesLog', 'purchasesEditLog', 'countLog', 'countEdits',
    'expLog', 'cashView', 'closingDays', 'reportsMenu', 'repFull', 'repExp', 'repDist', 'repPur', 'repRet', 'reports', 'repDash', 'repShare', 'viewCost', 'customers', 'logs'];
  // screens he can open to look at (read only unless unlocked)
  const SEE_SCREENS = ['categories', 'monthClose', 'founding', 'settings', 'users', 'receipt', 'devices', 'backup'];
  const ROLE_DEFAULTS = {
    seller: { sell: 1, ret: 1, expense: 1, codes: 1, closing: 1, closingDays: 1, hold: 1, count: 1 },
    manager: { sell: 1, ret: 1, expense: 1, closing: 1, salesLog: 1, stockView: 1, purchase: 1, purchasesLog: 1, reports: 1, customers: 1, cashView: 1, codeBoxes: 1, count: 1 }
  };

  // ---------- seed ----------
  const DEF_CODESTATS = { pct: 10, days: 30, nearPct: 20 };
  function mkBranch(id, name) {
    return {
      id, name, address: 'الفيوم - رفعت عزمي - أمام مسجد المعلمين - رابع شارع شمال - بجوار محلات ابو عمار', phone: '01283888143', social: '', links: { fb: 'https://www.facebook.com/share/1AVR5a7516/', ig: 'https://www.instagram.com/blank.stoore', tt: 'https://www.tiktok.com/@blankstore28' }, logo: '',
      footer: ['الإستبدال أو الإسترجاع خلال 14 يوم بأصل الفاتورة', 'وغير ساري فى فترة العروض'],
      hours: { open: '11:00', close: '00:00' }, short: String(id).toUpperCase(),
      returnDays: 14,
      seq: { invoice: 0, ret: 0, purchase: 0, count: 0 },
      targets: { t1: { on: true, threshold: 6, value: 5 }, t2: { on: true, margin: 15, value: 5 } },
      codeStats: Object.assign({}, DEF_CODESTATS),
      returnReasons: ['المقاس مش مظبوط', 'عيب في القطعة', 'الزبون غيّر رأيه', 'استبدال بموديل تاني'],
      founding: { date: '', capital: 0, sunk: [], assets: [] },
      partners: [], excludedCustomers: []
    };
  }
  function freshDb(seed) {
    const t0 = now();
    const db = {
      v: DB_VERSION, createdAt: t0,
      settings: { theme: 'auto', anim: 'full', lockMins: 15, ownerLockMins: 2, editMins: 0, cancelMins: 0 },
      branches: [], users: [], categories: [], items: [], invoices: [], returns: [], purchases: [], moves: [],
      expenseCats: [], expenses: [], cash: [], closings: [], notes: [], monthCloses: [], notifs: [], logs: [], counts: [], suppliers: []
    };
    if (!seed) return db; // a clean install: the first-run screen asks for the owner and the first branch
    db.branches.push(mkBranch('b1', 'بلانك 1'), mkBranch('b2', 'بلانك 2'));
    db.users.push({ id: 'owner1', name: 'أحمد فتحي', role: 'owner', pin: '', branches: ['b1', 'b2'], perms: {}, limits: {}, salaryType: 'monthly', salary: 0, hours: 0, active: true, createdAt: t0 });
    const cats = (seed && seed.cats) || [];
    ['b1', 'b2'].forEach(bid => cats.forEach(c => db.categories.push({ id: 'cat_' + bid + '_' + c.prefix, branchId: bid, name: c.name, prefix: c.prefix, inTarget: !!c.inTarget })));
    if (seed) {
      ['b1', 'b2'].forEach(bid => {
        const s = seed[bid]; if (!s) return;
        const br = db.branches.find(b => b.id === bid);
        (s.items || []).forEach(it => {
          const cat = db.categories.find(c => c.prefix === it.cat && c.branchId === bid);
          const item = { id: uid(), branchId: bid, code: normCode(it.code), name: it.name, catId: cat ? cat.id : '', cost: r2(it.cost), price: r2(it.price), final: r2(it.final), qty: Math.round(it.qty), createdAt: t0, active: true };
          db.items.push(item);
          db.moves.push({ id: uid(), branchId: bid, itemId: item.id, ts: t0, type: 'import', qty: item.qty, ref: '', userId: 'owner1', note: 'رصيد افتتاحي من الشيت' });
        });
        (s.expenseCats || []).forEach(n => {
          db.expenseCats.push({ id: uid(), branchId: bid, name: n, type: 'normal', active: true });
        });
        br.partners = (s.partners || []).map(p => ({ id: uid(), name: p.name, amount: r2(p.amount), percent: r2(p.percent) }));
        br.founding.capital = r2(s.capital || 0);
        br.founding.sunk = (s.sunk || []).map(x => ({ id: uid(), name: x.name, amount: r2(x.amount) }));
        br.founding.assets = (s.assets || []).map(x => ({ id: uid(), name: x.name, amount: r2(x.amount) }));
      });
    }
    return db;
  }

  // ---------- the closed old months (see store.js): what is asked of them ----------
  const PI = x => Math.round((Number(x) || 0) * 100);
  const moveKind = t => ['import', 'purchase', 'purchase_edit', 'purchase_cancel', 'transfer_in'].includes(t) ? 0 : t === 'transfer_out' ? 1 : ['sale', 'edit', 'cancel'].includes(t) ? 2 : ['return', 'return_cancel', 'return_edit'].includes(t) ? 3 : 4;
  // the numbers a month's signature is made of, in whole piasters (the order of the records doesn't matter)
  const SF = { invoices: ['total', 2, 1], returns: ['refund', 3, 1], expenses: ['amount', 5, 0], purchases: ['total', 7, 1] };
  const sigAdd = g => (k, x) => {
    const F = SF[k];
    if (F) { const m = g(x.branchId, x.day); m[0]++; if (x.status !== 'ok') return; m[1] += PI(x[F[0]]) * F[1]; if (F[2]) for (const l of x.lines) m[2] += F[1] * l.qty * PI(l.cost); return; }
    if (k === 'notes') { g(x.branchId, x.day)[3] += PI(x.diff) * 2; return; }
    if (x.status === 'approved') { const m = g(x.branchId, x.apDay || x.day); m[0]++; m[3] += (x.changes || []).reduce((a, y) => a + PI(y.value), 0) * 3; }
  };
  const idTime = id => { if (typeof id !== 'string' || !/^[0-9a-z]{8}[0-9A-Za-z._-]{2,}$/.test(id)) return 0; const t = parseInt(id.slice(0, 8), 36); return t > 1.6e12 && t < 4.2e12 ? t : 0; };
  // money and goods that belong to the month's profit (not to what the shop started with)
  const isPL = t => /^(expense|return)/.test(t || '');
  // the operations that can change the data (they call changed(), themselves or through another one)
  let MUT = null;
  const mutators = () => { if (MUT) return MUT; const src = {}, pr = Core.prototype; Object.getOwnPropertyNames(pr).forEach(n => { const d = Object.getOwnPropertyDescriptor(pr, n); if (d && typeof d.value === 'function' && n !== 'constructor') src[n] = String((d.value._orig || d.value)); });
    const S0 = new Set(Object.keys(src).filter(n => src[n].includes('this.changed('))); for (let more = true; more;) { more = false; Object.keys(src).forEach(n => { if (S0.has(n)) return; const re = /this\.([A-Za-z_]\w*)\(/g; let m; while ((m = re.exec(src[n]))) if (S0.has(m[1])) { S0.add(n); more = true; return; } }); } return MUT = S0; };

  // ---------- core class ----------
  class Core {
    constructor(db) { this.db = db; this.listeners = []; this.migrate(); }
    migrate() {
      const d = this.db;
      ['branches', 'users', 'categories', 'items', 'invoices', 'returns', 'purchases', 'moves', 'expenseCats', 'expenses', 'cash', 'closings', 'notes', 'monthCloses', 'notifs', 'logs', 'counts', 'suppliers', 'hrStaff', 'hrDays', 'hrFlags']
        .forEach(k => { if (!Array.isArray(d[k])) d[k] = []; });
      d.settings = Object.assign({ theme: 'auto', anim: 'full', lockMins: 15, ownerLockMins: 2 }, d.settings || {}); if (d.settings.clock) addTz(d.settings.clock.dst);
      d.users.forEach(u => { if (u.role === 'manager') u.role = 'seller'; });
      d.branches.forEach(b => { if (!b.short) b.short = String(b.id).toUpperCase(); if (b.hours && !b.hours.open) { const hh = b.hours[b.hours.active] || b.hours.winter || { open: '11:00', close: '00:00' }; b.hours = { open: hh.open, close: hh.close }; } });
      d.categories.forEach((c, i) => { if (c.inTarget == null) c.inTarget = true; if (c.active == null) c.active = true; });
      if (d.categories.some(c => !c.branchId)) {
        const glob = d.categories.filter(c => !c.branchId), out = d.categories.filter(c => c.branchId);
        d.branches.forEach((b, bi) => glob.forEach(c => { const nc = Object.assign({}, c, { id: bi === 0 ? c.id : c.id + '_' + b.id, branchId: b.id }); out.push(nc);
          d.items.forEach(it => { if (it.branchId === b.id && it.catId === c.id) it.catId = nc.id; }); }));
        d.categories = out;
      }
      const oldPerms = !d.settings.permV; d.users.forEach(u => { if (!Array.isArray(u.branches) || !u.branches.length) u.branches = d.branches.map(b => b.id); u.perms = u.perms || {}; if (!oldPerms) return; if (u.perms.closing) u.perms.closingDays = 1; if (u.perms.count) { u.perms.countLog = 1; u.perms.countEdits = 1; } if (u.perms.codes == null) u.perms.codes = 1; ['hold', 'retLog', 'expLog', 'codesZero'].forEach(k => { if (u.perms[k] == null) u.perms[k] = 1; }); if (u.perms.codeBoxes && u.perms.cbTop == null) { u.perms.cbTop = u.perms.cbNear = u.perms.cbLow = 1; } if (u.perms.reportsMenu == null && ['repFull', 'repExp', 'repDist', 'reports', 'repDash'].some(k => u.perms[k])) u.perms.reportsMenu = 1; if (u.perms.retEdit && u.perms.retEditOld == null) { u.perms.retEditOld = 1; if (u.cols && u.cols.retEdit) u.cols.retEditOld = JSON.parse(JSON.stringify(u.cols.retEdit)); } });
      d.settings.permV = 2;
      if (!Array.isArray(d.oldMonths)) d.oldMonths = [];
      d.branches.forEach(b => {
        b.codeStats = Object.assign({}, DEF_CODESTATS, b.codeStats || {});
        b.seq = Object.assign({ invoice: 0, ret: 0, purchase: 0, count: 0 }, b.seq || {});
        if (b.logo == null) b.logo = '';
        if (!b.links) b.links = { fb: 'https://www.facebook.com/share/1AVR5a7516/', ig: 'https://www.instagram.com/blank.stoore', tt: 'https://www.tiktok.com/@blankstore28' };
        if (!Array.isArray(b.excludedCustomers)) b.excludedCustomers = [];
      });
      d.counts.forEach(c => {
        if (c.status) return;
        c.status = 'approved'; c.no = c.no || 0; c.approvedAt = c.ts; c.approvedBy = c.userId; c.apDay = c.day;
        c.lines = (c.lines || []).map(l => ({ itemId: l.itemId, code: l.code, name: l.name, sys: l.before, counted: l.counted, cost: l.diff ? l.value / l.diff : 0 }));
        c.changes = c.lines.filter(l => l.counted !== l.sys).map(l => ({ itemId: l.itemId, code: l.code, name: l.name, from: l.sys, to: l.counted, diff: l.counted - l.sys, value: r2((l.counted - l.sys) * l.cost) }));
      });
      d.purchases.forEach(x => { if (!x.kind) x.kind = 'buy'; (x.lines || []).forEach(l => { if (l.supplier == null) l.supplier = x.supplier || ''; }); });
      d.purchases.forEach(x => (x.lines || []).forEach(l => { if (l.supplier && !d.suppliers.some(t => t.name === l.supplier)) d.suppliers.push({ id: uid(), name: l.supplier }); }));
      d.v = DB_VERSION;
      this.reindex();
    }
    reindex() {
      this.itemById = new Map(); this.db.items.forEach(i => this.itemById.set(i.id, i));
      this.invById = new Map(); this.db.invoices.forEach(i => this.invById.set(i.id, i));
    }
    // ===== only the last year is open; the older months are opened when something needs them =====
    // needs every record from this day / month on ('' = everything)
    needOld(day) {
      const M = this.db._miss; if (!M || !M.length) return 0;
      const ym = day ? String(day).slice(0, 7) : ''; if (!this.io || !this.io.load) { if (ym && !M.some(m => m >= ym) && ym > this.old().last) return 0; const e = new Error('OLD'); e.old = ym || '0'; throw e; }
      const n = this.io.load(ym); if (!n) return 0;
      Object.keys(this).forEach(k => { if (k[0] === '_' && !['_depth', '_chg', '_noRec', '_tids', '_lastReval'].includes(k)) this[k] = null; });
      this.reindex(); return n;
    }
    // the sums of the months that are still closed (null when everything is open)
    old() { const M = this.db._miss; if (!M || !M.length || !this.io || !this.io.sums) return null; const k = M.join(); if (!this._old || this._old.k !== k) { this._old = this.io.sums(M); this._old.k = k; } return this._old; }
    // before an operation: opens the months of what it names (ids, dates, months)
    prepare(m, args) {
      const M = this.db._miss; if (!M || !M.length || m === 'saveOldMonth' || m === 'delOldMonth') return 0;
      const max = M[M.length - 1], ids = new Set(); let lo = '';
      const low = y => { if (!lo || y < lo) lo = y; }; const ymT = t => new Date(t + 2 * 3600000).toISOString().slice(0, 7);
      const known = v => this.itemById.has(v) || this.invById.has(v) || ['users', 'categories', 'expenseCats', 'suppliers', 'branches', 'monthCloses'].some(k => this.db[k].some(x => x.id === v));
      const walk = (v, d) => { if (v == null || d > 4) return; if (typeof v === 'number') { if (v > 1.6e12 && v < 4.2e12 && ymT(v) <= max) low(ymT(v)); return; } if (typeof v === 'string') { if (/^\d{4}-\d{2}(-\d{2})?$/.test(v)) { if (v.slice(0, 7) <= max) low(v.slice(0, 7)); } else if (idTime(v)) ids.add(v); return; }
        if (typeof v === 'object') for (const k in v) walk(v[k], d + 1); };
      for (let i = 0; i < (args || []).length; i++) walk(args[i], 0);
      let n = 0, seen = new Set();
      for (let round = 0; round < 5; round++) {
        ids.forEach(v => { if (!seen.has(v) && !known(v)) { const y = ymT(idTime(v)); if (M.includes(y)) low(y); } });
        if (lo) { n += this.needOld(lo) || 0; } lo = '';
        const more = []; ids.forEach(v => { if (seen.has(v)) return; seen.add(v); const r = this.invById.get(v) || (this.itemById.has(v) ? null : ['returns', 'purchases', 'expenses', 'counts'].map(k => this.db[k].find(x => x.id === v)).find(Boolean)); if (!r) return; if (r.day) low(String(r.day).slice(0, 7)); [r.invoiceId, r.exchangeInvoiceId, r.exchangeOf, r.from].forEach(x => { if (x && !seen.has(x)) more.push(x); }); });
        more.forEach(x => ids.add(x)); if (!more.length && !(lo && lo <= max)) break;
      }
      if (n && this.io && this.io.all) this.io.all();
      return n;
    }
    _hasSales(bid) { const C = this.old(); return !!(C && C.ok[bid]) || this.db.invoices.some(x => x.branchId === bid && x.status === 'ok'); }
    // goods that move now but belong to a day (a return, a cancelled or edited sale, a moved date): the wholesale price then and now
    // may differ from the price they were sold at. The difference is a price difference of the stock, not a profit.
    _revalAt(bid, L, day, userId, src) {
      if (oldOp(60)) return; this.needOld(day);
      let cur = this.today(bid); this.db.notes.forEach(n => { if (n.branchId === bid && n.day > cur) cur = n.day; }); cur = cur.slice(0, 7); const D = {};
      const costAt = (it, ym) => { if (ym >= cur) return it.cost; const to = this.monthRange(ym)[1]; let f = null; this.db.notes.forEach(n => { if (n.itemId === it.id && n.oldCost != null && n.day > to && (!f || n.ts < f.ts)) f = n; }); return f ? f.oldCost : it.cost; };
      L.forEach(x => { const it = this.item(x.itemId); if (!it || !x.qty) return; let was = num(x.cost), ym = String(day).slice(0, 7);
        for (; ;) { const v = costAt(it, ym); if (v !== was) { const k = it.id + '|' + ym; const d = D[k] || (D[k] = { it, ym, diff: 0, qty: 0, was, v }); d.diff = r2(d.diff + x.qty * (v - was)); d.qty += x.qty; } was = v; if (ym >= cur) break; ym = this.nextYm(ym); } });
      Object.values(D).forEach(d => { if (!d.diff) return; const it = d.it; this.db.notes.push(this.stamp({ id: uid(), branchId: bid, ts: now(), day: d.ym === String(day).slice(0, 7) ? day : d.ym >= cur ? this.today(bid) : this.monthRange(d.ym)[1], itemId: it.id, code: it.code, name: it.name, qty: d.qty, oldCost: null, back: d.was, newCost: d.v, diff: d.diff, userId, src })); });
    }
    // where does money for an edit/cancel go? today's record → drawer; old record (or paid from safe) → ask
    _box(rec, amount, box, safe) {
      if (rec.own) return 'safe';
      if (!oldOp(58)) {
        // the day of the record is over: its drawer went to the safe, so the difference is the safe's (today's drawer isn't touched)
        if (this._past(rec)) return 'safe';
        amount = r2(amount); if (!amount || !safe) return 'drawer'; if (safe === 'own') return 'safe';
      }
      amount = r2(amount); if (!amount) return 'drawer';
      if (box === 'drawer' || box === 'safe') return box;
      if (rec.day === this.today(rec.branchId) && !safe) return 'drawer';
      const e = new Error('NEED_BOX'); e.needBox = { amount: Math.abs(amount), dir: amount > 0 ? 'in' : 'out' }; throw e;
    }
    // is the record's day already closed?
    _past(rec) { const br = this.branch(rec.branchId) || {}; return rec.day < this.today(rec.branchId) || rec.day < (br.autoClosed || ''); }
    // profit given out = the month is locked, with every month before it
    lockedBy(bid, day) { const ym = String(day || '').slice(0, 7); let x = null; this.db.monthCloses.forEach(m => { if (m.branchId === bid && m.distributed > 0 && m.ym >= ym && (!x || m.ym > x.ym)) x = m; }); return x; }
    _lockGuard(rec, ts) {
      if (oldOp(58)) return;
      const chk = day => { const m = this.lockedBy(rec.branchId, day); if (m) throw new Error('شهر ' + MN[Number(String(day).slice(5, 7)) - 1] + ' اتقفل بعد توزيع الأرباح' + (m.ym !== String(day).slice(0, 7) ? ' (اتوزّع شهر ' + MN[Number(m.ym.slice(5, 7)) - 1] + ' بعده)' : '') + '، ومفيش حاجة فيه بتتغير. لو فيه غلطة سجّلها بعملية جديدة بتاريخ النهارده.'); };
      chk(rec.day);
      if (ts && Number(ts) !== rec.ts) { const d = this.bizDay(rec.branchId, Number(ts)); if (d > this.today(rec.branchId)) throw new Error('التاريخ ده لسه ما جاش'); chk(d); }
    }
    // money of a record that reached here after its day was closed (a phone that was offline): it is in the safe with the rest of that day
    _late(rec, drawerAmt, txt) {
      if (oldOp(58) || !(rec.day < ((this.branch(rec.branchId) || {}).autoClosed || ''))) return;
      this._drawerToSafe(rec, drawerAmt); this.refreshClosings(rec.branchId, [rec.day], txt + ' وصلت بعد التقفيل (الجهاز كان من غير نت)', rec.userId);
    }
    _drawerToSafe(rec, amt) {
      amt = r2(amt); if (!amt) return;
      this.cashAdd(rec.branchId, 'drawer', -amt, 'closing', rec.id, 'auto', 'من درج ' + rec.day + ' للخزنة'); this.cashAdd(rec.branchId, 'safe', amt, 'closing', rec.id, 'auto', 'من درج ' + rec.day + ' للخزنة');
      this.db.cash.slice(-2).forEach(c => { c.day = rec.day; });
    }
    _vodaCheck(voda, total) { if (voda < 0) throw new Error('مبلغ فودافون كاش غلط'); if (voda > total) throw new Error('ملاحظات الكاش (' + voda + ') أكبر من إجمالي الفاتورة (' + total + ')'); }
    // the new invoice of an exchange is checked before the return is made: both are saved, or nothing is
    _exCheck(user, ex, exLines) {
      if (!exLines) return; if (!this.can(user, 'sell')) throw new Error('مش مسموحلك تبيع');
      const lv = r2(exLines.reduce((s, l) => s + (l.voda || 0), 0)); this._vodaCheck(lv || r2(ex.voda), r2(exLines.reduce((s, l) => s + l.qty * l.price, 0)));
    }
    stamp(o) { o.dev = (CTX && CTX.dev) || this.devId || ''; o.mt = now(); return o; }
    changed(kind) { this._chg = true; this.listeners.forEach(f => { try { f(kind); } catch (e) { } }); }

    // --- lookups
    branch(id) { return this.db.branches.find(b => b.id === id); }
    user(id) { return this.db.users.find(u => u.id === id); }
    cat(id) { return this.db.categories.find(c => c.id === id); }
    cats(bid) { return this.db.categories.filter(c => c.branchId === bid); }
    catForCode(code, bid) {
      code = normCode(code); let best = null;
      this.db.categories.forEach(c => { if (bid && c.branchId !== bid) return; if (c.prefix && code.startsWith(c.prefix) && (!best || c.prefix.length > best.prefix.length)) best = c; });
      return best;
    }
    items(bid) { return this.db.items.filter(i => i.branchId === bid && i.active !== false); }
    itemByCode(bid, code) { code = normCode(code); return this.db.items.find(i => i.branchId === bid && i.code === code && i.active !== false); }
    item(id) { return this.itemById.get(id); }
    invoice(id) { return this.invById.get(id); }

    // --- users & permissions
    // the owner who set up the program has everything; other owners have everything except what is locked on them
    mainOwnerId() { const s = this.db.settings; if (s.mainOwner && this.user(s.mainOwner)) return s.mainOwner; const o = this.db.users.find(u => u.role === 'owner' && !u.deleted); return o ? o.id : ''; }
    isMain(user) { return !!user && user.id === this.mainOwnerId(); }
    isViewer(u) { return !!u && u.role === 'viewer'; }
    // owners and view-only owners see every branch
    isBoss(u) { return !!u && (u.role === 'owner' || u.role === 'viewer'); }
    viewerBase(perm) { const d = this.sellerDefaults(); return !!d[perm] || VIEW_PERMS.includes(perm); }
    canSee(user, perm) { return this.can(user, perm) || (this.isViewer(user) && SEE_SCREENS.includes(perm)); }
    can(user, perm) {
      if (!user) return false;
      if (this.isMain(user)) return true;
      if (user.role === 'owner') return !(user.deny && user.deny[perm]);
      if (user.role === 'viewer') return this.viewerBase(perm) || !!(user.perms && user.perms[perm]);
      if (OWNER_ONLY.includes(perm)) return false;
      return !!(user.perms && user.perms[perm]);
    }
    userBranches(user) { if (!user) return []; return this.db.branches.map(b => b.id); }
    checkPin(userId, pin) { const u = this.user(userId); return !!u && u.active !== false && !!u.pin && u.pin === hashPin(toEn(pin)); }
    // smart order of a branch's lists (expense items 'exp', sellers 'sel'): the owner's order is the base,
    // and what is used a lot in the last 30 days climbs up by itself (one place for every 5 uses)
    useCounts(bid, kind) {
      const from = now() - 30 * 86400000, n = {};
      if (kind === 'exp') { for (const e of this.db.expenses) if (e.branchId === bid && e.status !== 'cancelled' && (e.ts || 0) >= from) n[e.catId] = (n[e.catId] || 0) + 1; }
      else { for (const i of this.db.invoices) if (i.branchId === bid && i.status === 'ok' && (i.ts || 0) >= from) n[i.sellerId] = (n[i.sellerId] || 0) + 1; }
      return n;
    }
    smartOrder(bid, kind, list) {
      const br = this.branch(bid); const R = (br && br.order && br.order[kind]) || {}; const U = this.useCounts(bid, kind);
      const key = (x, i) => (R[x.id] != null ? R[x.id] : 1000 + i) - Math.floor((U[x.id] || 0) / 5);
      return list.map((x, i) => ({ x, k: key(x, i), i })).sort((a, b) => a.k - b.k || a.i - b.i).map(o => o.x);
    }
    setOrder(actorId, bid, kind, ids) {
      const a = this.user(actorId); if (!this.isMain(a)) throw new Error('الترتيب لصاحب البرنامج بس');
      const br = this.branch(bid); if (!br) return; const U = this.useCounts(bid, kind);
      br.order = br.order || {}; const R = br.order[kind] = br.order[kind] || {};
      ids.forEach((id, pos) => { R[id] = pos + Math.floor((U[id] || 0) / 5); });
      this.changed('branches');
    }
    // sellers are names only (no login) and are kept apart from the users who log in
    isSellerName(u) { return !!u && !!u.nameOnly; }
    sellersFor(bid) { return this.db.users.filter(u => u.nameOnly && u.active !== false && !u.deleted && (u.branches || []).includes(bid)); }
    // the seller a new invoice starts with: the only seller of the branch, else empty (the seller picks his name)
    defaultSeller(bid) { const l = this.sellersFor(bid); return l.length === 1 ? l[0].id : ''; }
    sellerDefaults() { const o = {}; PERMS.forEach(p => { o[p.k] = 0; }); return Object.assign(o, (this.db.settings && this.db.settings.sellerDefaults) || ROLE_DEFAULTS.seller); }
    setSellerDefaults(actorId, perms) { const a = this._need(actorId, 'users'); this.db.settings.sellerDefaults = Object.assign({}, perms); this.log('b1', actorId, 'users', 'edit', 'تعديل الأكسس الأساسي للبائع', { title: 'الأكسس الأساسي للبائع', changes: [{ l: 'اتعدل', t: Object.keys(perms).filter(k => perms[k]).length + ' أكسس' }] }); this.changed('users'); }
    reviveUser(actorId, id, bid) { const u = this.user(id); if (!u) return null; u.active = true; u.deleted = false; if (bid && !(u.branches || []).includes(bid)) (u.branches = u.branches || []).push(bid); this.log(bid || 'b1', actorId, 'users', 'edit', 'رجوع: ' + u.name, { title: 'المستخدمين', changes: [{ l: 'رجع تاني', t: u.name }] }); this.changed('users'); return u; }
    addSeller(actorId, bid, name, forceNew, allBranches) {
      const a = this._need(actorId, 'sellerAdd');
      name = String(name || '').trim(); if (!name) throw new Error('اكتب اسم البائع');
      const brs = allBranches ? this.db.branches.map(b => b.id) : [bid];
      const add = u => { brs.forEach(b => { if (!(u.branches || (u.branches = [])).includes(b)) u.branches.push(b); }); };
      const ex = forceNew ? null : this.db.users.find(u => u.nameOnly && !u.deleted && u.name === name);
      if (ex) { ex.active = true; add(ex); this.changed('users'); return ex; }
      const u = { id: uid(), name, role: 'seller', pin: '', branches: brs.slice(), perms: this.sellerDefaults(), limits: {}, salaryType: 'monthly', salary: 0, hours: 0, active: true, nameOnly: true, createdAt: now() };
      this.db.users.push(u);
      this.log(bid, actorId, 'users', 'add', 'إضافة بائع: ' + name, { title: 'البائعين', changes: [{ l: 'بائع جديد', t: name }] });
      this.changed('users'); return u;
    }
    removeSeller(actorId, bid, id, allBranches) {
      const a = this._need(actorId, 'sellerDel');
      const u = this.user(id); if (!u) return;
      if (u.role === 'owner') throw new Error('مينفعش تمسح صاحب المحل من هنا');
      if (u.id === actorId) throw new Error('مينفعش تمسح نفسك');
      if (!u.nameOnly) throw new Error('ده مستخدم مش بائع');
      u.branches = allBranches ? [] : (u.branches || []).filter(b => b !== bid); if (!u.branches.length) u.active = false;
      this.log(bid, actorId, 'users', 'delete', 'حذف بائع: ' + u.name, { title: 'البائعين', changes: [{ l: 'اتمسح', t: u.name }] });
      this.changed('users');
    }
    // permissions from the lock mode (sellers: perms/cols; other owners: deny); branches for both
    savePerms(actorId, target, d) {
      this._need(actorId, 'users');
      if (target === 'template') { this.db.settings.sellerDefaults = Object.assign({}, d.perms || {}); this.log((this.db.branches[0] || {}).id, actorId, 'users', 'edit', 'الأكسس الأساسي للبائع اتعدّل'); this.changed('users'); return; }
      const u = this.user(target); if (!u) throw new Error('المستخدم مش موجود'); if (this.isMain(u)) throw new Error('صاحب البرنامج مالوش أقفال');
      if (u.id === actorId) throw new Error('مينفعش تعدّل الأقفال بتاعتك'); if (u.role === 'viewer') d = Object.assign({}, d, { branches: this.db.branches.map(b => b.id) }); if (u.role === 'owner') u.deny = Object.assign({}, d.deny || {}); else { u.perms = Object.assign({}, d.perms || {}); u.cols = JSON.parse(JSON.stringify(d.cols || {})); }
      const all = this.db.branches.map(b => b.id); const br = (d.branches || []).filter(x => all.includes(x)); if (!br.length) throw new Error('لازم فرع واحد على الأقل مفتوح'); u.branches = br;
      this.log(br[0], actorId, 'users', 'edit', 'صلاحيات ' + u.name + ' اتعدّلت'); this.changed('users');
    }
    // delete from every list; everything he did stays as it is
    deleteUser(actorId, id) {
      const a = this._need(actorId, 'users');
      const u = this.user(id); if (!u) throw new Error('المستخدم مش موجود');
      if (this.isMain(u)) throw new Error('صاحب البرنامج ميتمسحش'); if (u.id === actorId) throw new Error('مينفعش تمسح نفسك');
      u.active = false; u.deleted = true; u.deletedAt = now();
      this.log((u.branches || [])[0] || (this.db.branches[0] || {}).id, actorId, 'users', 'delete', 'مسح مستخدم: ' + u.name, { title: 'المستخدمين', changes: [{ l: 'اتمسح', t: u.name }] });
      this.changed('users');
    }
    // cash in hand when the first month starts (typed by hand): the branch safe is set to it
    setOpeningCash(actorId, bid, amount) {
      const a = this._need(actorId, 'founding');
      amount = r2(amount); if (amount < 0 && oldOp(75)) throw new Error('المبلغ غلط'); // under zero = the branch starts in debt
      const br = this.branch(bid); br.founding = br.founding || {}; const old = br.founding.openingCash; br.founding.openingCash = amount; if (!oldOp(66)) br.founding.openingTs = now();
      const adj = this._applyOpening(bid, actorId);
      this._flog(bid, actorId, 'assets', 'الفلوس اللي في الإيد أول شهر', [{ l: 'المبلغ', f: old != null ? old : '', t: amount }]);
      this.log(bid, actorId, 'cash', 'edit', 'الفلوس اللي في الإيد أول شهر: ' + amount);
      this.changed('cash'); return adj;
    }
    // ===== founding cards: partners / sunk / assets — every change is logged per card
    _own(actorId, perm) { return this._need(actorId, perm || 'founding'); }
    _need(actorId, perm) { const a = this.user(actorId); if (!a || !this.can(a, perm)) throw new Error('مش مسموحلك'); return a; }
    _flog(bid, actorId, kind, text, changes) { this.log(bid, actorId, 'founding', 'edit', text, { kind, title: text, changes: changes || [] }); }
    foundLogs(bid, kind) { this.needOld(''); return this.db.logs.filter(l => l.branchId === bid && l.section === 'founding' && l.extra && l.extra.kind === kind).slice().reverse(); }
    foundItem(actorId, bid, kind, d) {
      this._own(actorId); const br = this.branch(bid); const L = br.founding[kind] = br.founding[kind] || [];
      const name = String(d.name || '').trim(), amount = r2(d.amount); if (!name) throw new Error('اكتب البند'); if (!(amount > 0)) throw new Error('اكتب المبلغ');
      const KN = { sunk: 'مصاريف مهلكة', assets: 'الأصول الثابتة' }[kind];
      let x = d.id ? L.find(i => i.id === d.id) : null;
      if (!x && this.firstMonth(bid)) throw new Error('بعد أول فاتورة، الأصل الجديد يتسجل من المصاريف بعلامة "أصل ثابت"، وبيبقى للاطلاع بس');
      if (x) { const ch = []; if (x.name !== name) ch.push({ l: 'البند', f: x.name, t: name }); if (x.amount !== amount) ch.push({ l: 'المبلغ', f: x.amount, t: amount }); x.name = name; x.amount = amount; if (ch.length) this._flog(bid, actorId, kind, 'تعديل ' + name, ch); }
      else { x = { id: uid(), name, amount }; L.push(x); this._flog(bid, actorId, kind, 'إضافة ' + name, [{ l: KN, t: name + ' — ' + amount }]); }
      this.changed('founding'); return x;
    }
    // a whole list from the old Excel sheet (before the first invoice only); replace: clear this list first
    foundImport(actorId, bid, kind, rows, replace) {
      this._own(actorId); const br = this.branch(bid); const KN = { sunk: 'مصاريف مهلكة', assets: 'الأصول الثابتة' };
      if (this.firstMonth(bid)) throw new Error('الاستيراد قبل أول فاتورة بس');
      const add = { sunk: [], assets: [] };
      (rows || []).forEach((d, i) => { const name = String(d.name || '').trim(), amount = r2(d.amount); if (!name && !amount) return;
        if (!name) throw new Error('سطر ' + (i + 1) + ': اكتب البند'); if (!(amount > 0)) throw new Error('سطر ' + (i + 1) + ' (' + name + '): اكتب المبلغ');
        add[d.kind === 'sunk' || d.kind === 'assets' ? d.kind : kind].push({ id: uid(), name, amount }); });
      const n = add.sunk.length + add.assets.length; if (!n) throw new Error('مفيش بنود');
      ['sunk', 'assets'].forEach(k => {
        const old = br.founding[k] || []; const wipe = replace && k === kind && old.length; if (!add[k].length && !wipe) return;
        br.founding[k] = (wipe ? [] : old).concat(add[k]); const ch = [];
        if (wipe) ch.push({ l: 'اتمسح القديم', t: old.length + ' بند — ' + r2(old.reduce((a, x) => a + num(x.amount), 0)) });
        ch.push({ l: KN[k], t: add[k].length + ' بند — ' + r2(add[k].reduce((a, x) => a + x.amount, 0)) });
        this._flog(bid, actorId, k, 'استيراد من شيت الإكسل', ch);
      });
      this.changed('founding'); return n;
    }
    foundDel(actorId, bid, kind, id) {
      this._own(actorId); const br = this.branch(bid); const L = br.founding[kind] || []; const i = L.findIndex(x => x.id === id); if (i < 0) return;
      const [x] = L.splice(i, 1); this._flog(bid, actorId, kind, 'مسح ' + x.name, [{ l: 'اتمسح', t: x.name + ' — ' + x.amount }]); this.changed('founding');
    }
    // a partner saved with his percent only: his amount = percent × the branch's value at the start
    // (goods at wholesale + cash in hand + sunk costs + fixed assets); it follows every change until the first invoice, then it's fixed
    foundValue(bid) { const br = this.branch(bid) || {}; const F = this.foundSums(bid); return r2(this.stockValue(bid) + num((br.founding || {}).openingCash) + F.assets + F.sunk); }
    partnerAmount(bid, p) { const br = this.branch(bid) || {}; return p.auto && !br.capFrozen ? r2(num(p.percent) / 100 * this.foundValue(bid)) : num(p.amount); }
    foundCapital(bid) { const br = this.branch(bid) || {}; return r2((br.partners || []).reduce((a, p) => a + this.partnerAmount(bid, p), 0)); }
    _freezePartners(bid, v0) {
      const br = this.branch(bid); if (!br || br.capFrozen) return; const V = v0 != null ? v0 : this.foundValue(bid);
      (br.partners || []).forEach(p => { if (p.auto) p.amount = r2(num(p.percent) / 100 * V); });
      br.capFrozen = true; br.founding = br.founding || {}; br.founding.capital = r2((br.partners || []).reduce((a, p) => a + num(p.amount), 0));
    }
    pctList(br) { return (br.partners || []).map(p => p.name + ' ' + r2(p.percent) + '%').join(' / '); }
    savePartner(actorId, bid, d) {
      this._own(actorId); const br = this.branch(bid); br.partners = br.partners || []; br.partnerOps = br.partnerOps || [];
      const name = String(d.name || '').trim(), amount = r2(d.amount); if (!name) throw new Error('اكتب الاسم'); if (amount < 0) throw new Error('المبلغ غلط');
      if (!br.capFrozen && this._hasSales(bid)) br.capFrozen = true;
      const auto = !br.capFrozen && !(amount > 0) && d.percent != null && d.percent !== '' && num(d.percent) > 0;
      if (!(amount > 0) && !auto && !br.capFrozen) throw new Error('اكتب النسبة أو المبلغ');
      if (br.partners.some(p => p.name === name && p.id !== d.id)) throw new Error('فيه شريك بنفس الاسم');
      const before = this.pctList(br); let x = d.id ? br.partners.find(p => p.id === d.id) : null; const ch = []; const snap = this._pctSnap(br);
      const ops = oldOp(66) ? br.partnerOps : br.partnerOps.filter(o => o.kind !== 'pct');
      if (x) { if (x.name !== name) ch.push({ l: 'الاسم', f: x.name, t: name }); if (!auto && x.amount !== amount) ch.push({ l: 'المدفوع', f: x.amount, t: amount }); if (auto && !x.auto) ch.push({ l: 'المدفوع', t: 'بيتحسب لوحده من النسبة' }); x.name = name; x.amount = auto ? 0 : amount; x.auto = auto; }
      else { x = { id: uid(), name, amount: auto ? 0 : amount, percent: 0, auto }; br.partners.push(x); ch.push({ l: 'شريك جديد', t: name + (auto ? ' — ' + r2(d.percent) + '%' : ' — دفع ' + amount) }); }
      if (d.percent != null && d.percent !== '' && !ops.length) { const pc = r2(d.percent); br.manualPct = true; if (pc !== x.percent) { ch.push({ l: 'النسبة', f: x.percent + '%', t: pc + '%' }); x.percent = pc; } }
      else if (!ops.length && !br.manualPct) { const tot = br.partners.reduce((a, p) => a + p.amount, 0); if (tot) br.partners.forEach(p => { p.percent = r2(p.amount / tot * 100); }); }
      const after = this.pctList(br); if (after !== before) ch.push({ l: 'النسب', f: before, t: after }); this._pctOp(bid, snap, ch);
      if (ch.length) this._flog(bid, actorId, 'partners', (d.id ? 'تعديل ' : 'إضافة ') + name, ch);
      br.founding.capital = r2(br.partners.reduce((a, p) => a + p.amount, 0));
      this.changed('founding'); return x;
    }
    delPartner(actorId, bid, id) {
      this._own(actorId); const br = this.branch(bid); const i = (br.partners || []).findIndex(p => p.id === id); if (i < 0) return;
      const before = this.pctList(br), snap = this._pctSnap(br), ch = []; const [x] = br.partners.splice(i, 1);
      if (!(br.partnerOps || []).filter(o => oldOp(66) || o.kind !== 'pct').length && !br.manualPct) { const tot = br.partners.reduce((a, p) => a + p.amount, 0); if (tot) br.partners.forEach(p => { p.percent = r2(p.amount / tot * 100); }); }
      br.founding.capital = r2(br.partners.reduce((a, p) => a + p.amount, 0)); this._pctOp(bid, snap, ch);
      this._flog(bid, actorId, 'partners', 'مسح ' + x.name, [{ l: 'اتمسح', t: x.name }, { l: 'النسب', f: before, t: this.pctList(br) }].concat(ch)); this.changed('founding');
    }
    // new percents: on the 1st or the 2nd of a month they count for that month, after that from the next one. The months before keep theirs.
    pctFrom(bid) { const t = this.today(bid), ym = t.slice(0, 7); return !oldOp(66) && t.slice(8) <= '02' ? ym : this.nextYm(ym); }
    _pctSnap(br) { return (br.partners || []).map(p => ({ id: p.id, name: p.name, percent: p.percent })); }
    _pctOp(bid, snap, ch) {
      if (oldOp(66) || !this._hasSales(bid)) return; const br = this.branch(bid), k = L => L.map(p => p.id + ':' + r2(p.percent)).sort().join(); if (k(snap) === k(this._pctSnap(br))) return;
      const from = this.pctFrom(bid); br.partnerOps = br.partnerOps || []; br.partnerOps.push({ id: uid(), ts: now(), kind: 'pct', from, before: snap }); ch.push({ l: 'النسب الجديدة من', t: from });
    }
    shopValue(bid) { const F = this.foundSums(bid); return r2(this.stockValue(bid) + this.balance(bid, 'drawer') + this.balance(bid, 'safe') + F.assets + F.sunk); }
    // a partner (or more) adds / takes money: shares are re-figured on the shop's value now
    partnerPreview(bid, dir, amounts) {
      const br = this.branch(bid); const V = this.shopValue(bid); const sg = dir === 'out' ? -1 : 1;
      const sum = r2(Object.values(amounts || {}).reduce((a, v) => a + num(v), 0));
      const NV = r2(V + sg * sum); if (NV <= 0) throw new Error('قيمة المحل بعد السحب هتبقى صفر أو أقل');
      const rows = (br.partners || []).map(p => { const share = p.percent / 100 * V + sg * num(amounts[p.id] || 0); if (share < -0.5) throw new Error(p.name + ' هيسحب أكتر من نصيبه'); return { id: p.id, name: p.name, before: p.percent, after: r2(Math.max(0, share) / NV * 100), amt: num(amounts[p.id] || 0) }; });
      return { V, NV, sum, rows };
    }
    partnerCapital(actorId, bid, dir, amounts) {
      this._own(actorId); const br = this.branch(bid); br.partnerOps = br.partnerOps || [];
      const P = this.partnerPreview(bid, dir, amounts); if (!P.sum) throw new Error('اكتب المبلغ');
      if (dir === 'out' && P.sum > this.balance(bid, 'safe')) throw new Error('خزنة الفرع فيها ' + this.balance(bid, 'safe') + ' بس');
      const snap = br.partners.map(p => ({ id: p.id, name: p.name, percent: p.percent }));
      P.rows.forEach(r => { const p = br.partners.find(x => x.id === r.id); p.percent = r.after; if (r.amt) p.amount = r2(p.amount + (dir === 'out' ? -r.amt : r.amt)); });
      const ts = now(), from = this.pctFrom(bid);
      br.partnerOps.push({ id: uid(), ts, kind: dir === 'out' ? 'withdraw' : 'add', sum: P.sum, value: P.V, from, before: snap, rows: P.rows });
      this.cashAdd(bid, 'safe', dir === 'out' ? -P.sum : P.sum, dir === 'out' ? 'capital_out' : 'capital_in', '', actorId, (dir === 'out' ? 'سحب رأس مال: ' : 'زيادة رأس مال: ') + P.rows.filter(r => r.amt).map(r => r.name + ' ' + r.amt).join('، '));
      br.founding.capital = r2(br.partners.reduce((a, p) => a + p.amount, 0));
      this._flog(bid, actorId, 'partners', (dir === 'out' ? 'سحب رأس مال — ' : 'زيادة رأس مال — ') + P.sum.toLocaleString('en-US'), [{ l: 'قيمة المحل وقتها', t: P.V }].concat(P.rows.map(r => ({ l: r.name + (r.amt ? ' (' + (dir === 'out' ? '-' : '+') + r.amt + ')' : ''), f: r.before + '%', t: r.after + '%' }))).concat([{ l: 'النسب الجديدة من', t: from }]));
      this.changed('founding'); return P;
    }
    partnerTransfer(actorId, bid, fromId, toId, pct) {
      this._own(actorId); const br = this.branch(bid); br.partnerOps = br.partnerOps || []; pct = r2(pct);
      const a = br.partners.find(p => p.id === fromId), b = br.partners.find(p => p.id === toId);
      if (!a || !b || a === b) throw new Error('اختار الشريكين'); if (!(pct > 0) || pct > a.percent) throw new Error(a.name + ' نسبته ' + a.percent + '% بس');
      const snap = br.partners.map(p => ({ id: p.id, name: p.name, percent: p.percent }));
      const fa = a.percent, fb = b.percent; a.percent = r2(a.percent - pct); b.percent = r2(b.percent + pct);
      const from = this.pctFrom(bid);
      br.partnerOps.push({ id: uid(), ts: now(), kind: 'transfer', pct, from, before: snap });
      this._flog(bid, actorId, 'partners', 'نقل ' + pct + '% من ' + a.name + ' لـ ' + b.name, [{ l: a.name, f: fa + '%', t: a.percent + '%' }, { l: b.name, f: fb + '%', t: b.percent + '%' }, { l: 'النسب الجديدة من', t: from }]);
      this.changed('founding');
    }
    // the percents in force for a month: what they were before the first change that counts after it
    pctsFor(bid, ym) {
      const br = this.branch(bid); const ops = (br.partnerOps || []).filter(o => o.from > ym).sort((a, b) => a.ts - b.ts);
      if (!ops.length) return (br.partners || []).map(p => ({ name: p.name, percent: p.percent }));
      return ops[0].before.map(p => ({ name: p.name, percent: p.percent }));
    }
    // the safe is set so that the money at the first invoice = the typed "cash in hand"
    _applyOpening(bid, actorId) {
      this.needOld(''); const br = this.branch(bid); const amount = r2(br.founding.openingCash);
      this.db.cash = this.db.cash.filter(c => !(c.branchId === bid && c.type === 'opening'));
      const fm = this.firstMonth(bid); const ts = fm ? fm.ts - 1 : now();
      // an expense typed before the first invoice is the month's: it comes out of the opening money, it isn't put back
      const have = this.cashAt(bid, Object.assign({ ts: fm ? fm.ts : now() + 1 }, fm && !oldOp(66) ? { pl: fm.ym, plTs: num(br.founding.openingTs) } : {})); const adj = r2(amount - have);
      if (adj) this.db.cash.push(this.stamp({ id: uid(), branchId: bid, ts, day: this.bizDay(bid, ts), box: 'safe', amount: adj, type: 'opening', ref: '', userId: actorId || 'owner1', note: 'الفلوس اللي في الإيد أول ما بدأنا' }));
      return adj;
    }
    setCatHidden(actorId, id, hidden) { const a = this._need(actorId, 'categories'); const c = this.cat(id); if (!c) return; c.hidden = !!hidden; this.log(c.branchId, actorId, 'settings', 'edit', (hidden ? 'إخفاء' : 'إظهار') + ' صنف ' + c.name + ' من الأكواد'); this.changed('categories'); }
    isHiddenItem(it) { const c = this.cat(it.catId) || this.catForCode(it.code, it.branchId); return !!(c && c.hidden); }
    saveUser(actorId, data) {
      if (data.pin) data = Object.assign({}, data, { pin: toEn(data.pin).replace(/\D/g, '') });
      const d = this.db; let u = data.id ? this.user(data.id) : null;
      const name = String(data.name || '').trim(); if (!name) throw new Error('اكتب اسم المستخدم');
      if (d.users.some(x => !x.nameOnly && !x.deleted && x.name === name && x.id !== data.id)) throw new Error('فيه مستخدم بنفس الاسم');
      if (!u) {
        if (!data.pin || String(data.pin).length < PIN_MIN) throw new Error('الرقم السري لازم ' + PIN_MIN + ' أرقام على الأقل');
        u = { id: uid(), createdAt: now(), active: true }; d.users.push(u);
        this.log(data.branches && data.branches[0] || 'b1', actorId, 'users', 'add', 'إضافة مستخدم: ' + name);
      } else {
        this.log(u.branches && u.branches[0] || 'b1', actorId, 'users', 'edit', 'تعديل مستخدم: ' + name);
      }
      if (u.role === 'owner' && data.role !== 'owner' && d.users.filter(x => x.role === 'owner' && x.active !== false).length <= 1) throw new Error('لازم يفضل صاحب محل واحد على الأقل');
      if (data.pin && String(data.pin).length < PIN_MIN) throw new Error('الرقم السري لازم ' + PIN_MIN + ' أرقام على الأقل');
      const editing = !!data.id, oldRole = u.role;
      u.name = name; u.role = data.role || 'seller';
      { const all = d.branches.map(b => b.id);
        const boss = u.role === 'owner' || u.role === 'viewer';
        if (!editing) { const want = boss ? all : (Array.isArray(data.branches) ? data.branches.filter(x => all.includes(x)) : []);
          if (!want.length) throw new Error('اختار فرع واحد على الأقل'); u.branches = want; }
        else if (boss && oldRole !== u.role) u.branches = all;
        if (this.isMain(u)) u.branches = all; } u.nameOnly = false;
      // editing a user never touches his locks and branches (they are saved from the lock mode)
      if (!editing) { if (data.perms && u.role !== 'owner' && u.role !== 'viewer') u.perms = Object.assign(this.sellerDefaults(), data.perms); if (data.cols) u.cols = JSON.parse(JSON.stringify(data.cols)); }
      // a view-only owner starts with everything extra locked (he only looks)
      if (u.role === 'viewer' && (!editing || oldRole !== 'viewer')) { u.perms = {}; u.cols = {}; }
      if (!u.perms || (u.role === 'seller' && oldRole !== 'seller' && editing)) u.perms = (u.role === 'owner' || u.role === 'viewer') ? {} : this.sellerDefaults();
      if (u.role === 'owner' && !u.perms) u.perms = {};
      if (!u.deny) u.deny = {};
      u.device = u.role === 'seller' && !!data.device;
      if (data.limits) u.limits = { cancelMins: num(data.limits.cancelMins), editMins: num(data.limits.editMins) };
      u.salaryType = data.salaryType || 'monthly'; u.salary = r2(data.salary); u.hours = r2(data.hours);
      if (data.pin) u.pin = hashPin(data.pin);
      if (data.active !== undefined) u.active = !!data.active;
      this.changed('users'); return u;
    }
    changePin(userId, pin) { const u = this.user(userId); if (!u) return; pin = toEn(pin).replace(/\D/g, ''); if (pin.length < PIN_MIN) throw new Error('الرقم السري لازم ' + PIN_MIN + ' أرقام على الأقل'); u.pin = hashPin(pin); this.changed('users'); }
    // open without a PIN only when nobody at all has a PIN yet (a fresh install)
    noPinOwner() { const act = this.db.users.filter(u => u.active !== false && !u.deleted); if (act.some(u => u.pin)) return null; return act.find(u => u.role === 'owner') || null; }

    // first run on a clean install: owner + first branch
    setupShop(d) {
      if (this.db.users.length) throw new Error('البرنامج متجهز قبل كده');
      const owner = String(d.owner || '').trim(), name = String(d.branch || '').trim();
      if (!owner) throw new Error('اكتب اسمك'); if (!name) throw new Error('اكتب اسم الفرع');
      const u = { id: 'owner1', name: owner, role: 'owner', pin: '', branches: [], perms: {}, limits: {}, salaryType: 'monthly', salary: 0, hours: 0, active: true, createdAt: now() };
      this.db.users.push(u);
      this.db.settings.mainOwner = u.id;
      const b = mkBranch('b1', name); b.short = String(d.short || '').trim().toUpperCase() || 'B1'; this.db.branches.push(b); u.branches = ['b1'];
      (d.cats || []).forEach(c => this.db.categories.push({ id: 'cat_' + uid(), branchId: 'b1', name: c.name, prefix: normCode(c.prefix), inTarget: c.inTarget !== false, active: true }));
      this.migrate(); this.log('b1', u.id, 'settings', 'add', 'تجهيز البرنامج: ' + name);
      this.changed('all'); return u;
    }
    // --- branches (accounts)
    applyHoursAll(actorId, hours) { const a = this._need(actorId, 'branchManage'); this.db.branches.forEach(b => { b.hours = { open: hours.open, close: hours.close }; }); this.log('b1', actorId, 'settings', 'edit', 'نفس المواعيد لكل الفروع', { title: 'المواعيد', changes: [{ l: 'كل الفروع', t: hours.open + ' - ' + hours.close }] }); this.changed('branches'); }
    addBranch(actorId, name, fromId, opts) {
      const a = this._need(actorId, 'branchManage');
      name = String(name || '').trim(); if (!name) throw new Error('اكتب اسم الحساب');
      if (this.db.branches.some(b => b.name === name)) throw new Error('فيه حساب بنفس الاسم');
      let n = this.db.branches.length + 1; while (this.branch('b' + n)) n++;
      const b = mkBranch('b' + n, name); const src = this.branch(fromId); b.short = 'B' + n;
      if (src) { b.hours = JSON.parse(JSON.stringify(src.hours)); b.targets = JSON.parse(JSON.stringify(src.targets)); b.footer = src.footer.slice(); b.address = src.address || ''; b.phone = src.phone || ''; b.links = Object.assign({}, src.links || {}); b.returnReasons = src.returnReasons.slice(); b.returnDays = src.returnDays; b.codeStats = Object.assign({}, src.codeStats); }
      if (opts && opts.short) b.short = String(opts.short).trim().toUpperCase();
      if (opts && opts.logo) b.logo = opts.logo;
      this.db.branches.push(b);
      if (src) this.cats(src.id).forEach(c => this.db.categories.push({ id: 'cat_' + uid(), branchId: b.id, name: c.name, prefix: c.prefix, inTarget: c.inTarget !== false, hidden: !!c.hidden, active: true })); this._rank = null;
      this.db.users.forEach(u => { if ((u.role === 'owner' || u.role === 'viewer') && Array.isArray(u.branches) && !u.branches.includes(b.id)) u.branches.push(b.id); });
      this.log(b.id, actorId, 'settings', 'add', 'حساب جديد: ' + name, { title: 'الحسابات', changes: [{ l: 'حساب جديد', t: name }] });
      this.changed('branches'); return b;
    }
    updateBranch(actorId, id, data) {
      const a = this._need(actorId, 'branchManage');
      const b = this.branch(id); if (!b) throw new Error('الحساب مش موجود');
      const changes = [];
      if (data.name != null) { const n = String(data.name).trim(); if (!n) throw new Error('اكتب الاسم'); if (this.db.branches.some(x => x.name === n && x.id !== id)) throw new Error('فيه حساب بنفس الاسم'); if (n !== b.name) { changes.push({ l: 'الاسم', f: b.name, t: n }); b.name = n; } }
      if (data.logo != null && data.logo !== b.logo) { changes.push({ l: 'اللوجو', t: data.logo ? 'اتغير' : 'اتشال' }); b.logo = data.logo; }
      if (data.short != null) { const sh = String(data.short).trim().toUpperCase(); if (!sh) throw new Error('اكتب الرمز'); if (this.db.branches.some(x => x.id !== id && (x.short || '').toUpperCase() === sh)) throw new Error('الرمز ده مستخدم لحساب تاني'); if (sh !== b.short) { changes.push({ l: 'الرمز', f: b.short, t: sh }); b.short = sh; } }
      if (data.links) { const L = b.links || {}; [['fb', 'لينك الفيسبوك'], ['ig', 'لينك الإنستجرام'], ['tt', 'لينك التيك توك']].forEach(([k, l]) => { const v = String(data.links[k] || '').trim(); if (v !== (L[k] || '')) changes.push({ l, f: L[k] || '—', t: v || '—' }); L[k] = v; }); b.links = L; }
      [['address', 'العنوان'], ['phone', 'رقم الواتساب']].forEach(([k, l]) => { if (data[k] != null && String(data[k]).trim() !== (b[k] || '')) { changes.push({ l, f: b[k] || '—', t: String(data[k]).trim() || '—' }); b[k] = String(data[k]).trim(); } });
      if (data.footer != null) { const f = String(data.footer).split('\n').map(x => x.trim()).filter(Boolean); if (f.join('|') !== (b.footer || []).join('|')) { changes.push({ l: 'كلام آخر الفاتورة', t: 'اتعدل' }); b.footer = f; } }
      if (data.hours) { const o = b.hours || {}; if (data.hours.open !== o.open || data.hours.close !== o.close) { changes.push({ l: 'المواعيد', f: (o.open || '') + ' - ' + (o.close || ''), t: data.hours.open + ' - ' + data.hours.close }); b.hours = { open: data.hours.open, close: data.hours.close }; } }
      if (changes.length) this.log(id, actorId, 'settings', 'edit', 'تعديل الحساب ' + b.name, { title: 'الحسابات', changes });
      this.changed('branches'); return b;
    }

    // --- business day
    bizDay(bid, ts) {
      const b = this.branch(bid); const h = (b && b.hours && (b.hours.open ? b.hours : b.hours[b.hours.active])) || { open: '00:00', close: '23:59' };
      const toM = s => { const [a, c] = String(s || '0:0').split(':').map(Number); return (a || 0) * 60 + (c || 0); };
      const o = toM(h.open), c = toM(h.close); let shift = 0;
      if (c <= o) shift = Math.round((c + o) / 2);
      return cymd((ts || now()) - shift * 60000);
    }
    today(bid) { return this.bizDay(bid, now()); }
    // the day the daily notification talks about: the one running now, or the one that just ended (never one that hasn't opened yet)
    notifDay(bid) {
      const t = this.today(bid), b = this.branch(bid);
      const has = L => L.some(x => x.branchId === bid && x.day === t);
      if (has(this.db.invoices) || has(this.db.returns) || has(this.db.expenses)) return t;
      const hr = (b && b.hours && (b.hours.open ? b.hours : b.hours[b.hours.active])) || { open: '00:00' };
      const [oh, om] = String(hr.open || '0:0').split(':').map(Number); const p = cairoParts(now());
      return cymd(now()) > t || p.h * 60 + p.mi >= (oh || 0) * 60 + (om || 0) ? t : addDays(t, -1);
    }

    // --- logging & notifications
    log(bid, userId, section, action, text, extra) {
      this.db.logs.push(this.stamp({ id: uid(), branchId: bid, ts: now(), userId, section, action, text, extra: extra || null }));
    }
    notify() { /* notifications removed */ }

    // --- cash
    // day: the business day it belongs to, when it isn't the day it was typed
    cashAdd(bid, box, amount, type, ref, userId, note, ts, day) {
      if (!amount) return;
      const t = ts || now(); if (oldOp(58)) day = '';
      this.db.cash.push(this.stamp({ id: uid(), branchId: bid, ts: t, day: day || this.bizDay(bid, t), box, amount: r2(amount), type, ref: ref || '', userId, note: note || '' }));
    }
    balance(bid, box) { const C = this.old(); let s = C ? (C.cash[bid + '|' + box] || 0) / 100 : 0; for (const c of this.db.cash) if (c.branchId === bid && c.box === box) s += c.amount; return r2(s); }
    stockValue(bid) { let s = 0; for (const i of this.db.items) if (i.branchId === bid && i.active !== false && i.qty) s += i.qty * i.cost; return r2(s); }
    stockPieces(bid) { let s = 0; for (const i of this.db.items) if (i.branchId === bid && i.active !== false && i.qty > 0) s += i.qty; return s; }

    move(bid, itemId, type, qty, ref, userId, note, day) {
      const m = this.stamp({ id: uid(), branchId: bid, itemId, ts: now(), type, qty, ref: ref || '', userId, note: note || '' }); if (day && !oldOp(58)) m.day = day; this.db.moves.push(m);
    }

    // --- targets (per piece T2, snapshot config on line)
    _t2At(inv) {
      const cur = this.branch(inv.branchId).targets.t2; const hit = inv.lines.find(l => l.t2 > 0);
      return { on: inv.lines.some(l => l.t2 > 0) ? true : !!cur.on, margin: num(cur.margin), value: hit ? num(hit.t2) : num(cur.value) };
    }
    lineT2(branch, price, final, inTarget, cfg) {
      const t2 = cfg || branch.targets.t2; if (!t2.on || !inTarget) return 0;
      return (num(price) - num(final)) > num(t2.margin) ? r2(t2.value) : 0;
    }

    // ================= SALES =================
    // keep: lines of the invoice being edited — an item that was already in it keeps the prices of the day it was sold
    buildLines(bid, lines, user, keep, t2cfg) {
      const br = this.branch(bid);
      const out = []; const old = {}; (keep || []).forEach(k => { if (!old[k.itemId]) old[k.itemId] = k; });
      for (const l of lines) {
        const it0 = this.item(l.itemId); if (!it0) throw new Error('صنف مش موجود');
        const o = old[l.itemId]; const it = o ? Object.assign({}, it0, { price: o.list, final: o.final, cost: o.cost, catId: o.catId || it0.catId }) : it0;
        const qty = Math.round(num(l.qty)); if (qty <= 0) throw new Error('العدد لازم يكون أكبر من صفر: ' + it.code);
        const list = r2(it.price);
        let adj = r2(num(l.adj)), disc = r2(num(l.disc));
        if (l.price != null && l.adj == null && l.disc == null) { const pp = r2(l.price); if (pp >= list) adj = r2(pp - list); else disc = r2(list - pp); }
        if (adj < 0) throw new Error('تعديل السعر غلط في ' + it.code);
        if (disc < 0) throw new Error('الخصم غلط في ' + it.code);
        const price = r2(list + adj - disc);
        if (price <= 0) throw new Error('السعر بعد الخصم غلط في ' + it.code);
        const voda = r2(num(l.voda)); if (voda < 0) throw new Error('ملاحظات الكاش غلط في ' + it.code);
        const cat = this.cat(it.catId); const inTarget = o ? o.inTarget !== false : (cat ? cat.inTarget !== false : true);
        out.push({ itemId: it.id, code: it.code, name: it.name, catId: it.catId, qty, list, adj, disc, price, final: it.final, cost: it.cost, voda, inTarget, t2: this.lineT2(br, price, it.final, inTarget, t2cfg), ret: 0 });
      }
      if (!out.length) throw new Error('الفاتورة فاضية');
      return out;
    }
    // invoice number: fixed when the invoice is made (kept in the operation so every device shows the same number);
    // a device that isn't the branch's main device adds its letter, so two devices never make the same number
    nextInvNo(br, p) {
      if (p && p._no != null && p._no !== '') { const base = parseInt(p._no, 10) || 0; if (base > (br.seq.invoice || 0)) br.seq.invoice = base; return p._no; }
      const base = (br.seq.invoice || 0) + 1; br.seq.invoice = base;
      const L = CTX && CTX.letter && !(CTX.main || []).includes(br.id) ? CTX.letter : '';
      const no = L ? base + L : base; if (p) p._no = no; return no;
    }
    // ===== sales to the partners: own numbers, a partner instead of a seller, no target, the money goes straight to the safe, never in the day close =====
    _ownWho(br, user, own) {
      if (!user || user.role !== 'owner') throw new Error('مبيعات الشركاء لأصحاب المحل بس');
      const x = this.ownPeople(br.id).find(z => z.id === (own && own.id)); if (!x) throw new Error('اختار اسم الشريك'); return { id: x.id, name: x.name };
    }
    // a movement / a log line of a partners' sale: shown to the owners only
    isOwnRef(id, txt) { const i = id && this.invById.get(id); if (i) return !!i.own; const r = id && this.db.returns.find(x => x.id === id); if (r) return !!r.own; return /للشركاء|فاتورة ش\d/.test(txt || ''); }
    // the branch's partners (or the owners, when no partners were written yet)
    ownPeople(bid) { const L = ((this.branch(bid) || {}).partners || []).map(p => ({ id: p.id, name: p.name })); return L.length ? L : this.db.users.filter(u => u.role === 'owner' && !u.deleted).map(u => ({ id: u.id, name: u.name })); }
    nextOwnNo(br, p) {
      if (p && p._no) { const n = parseInt(String(p._no).replace(/\D/g, ''), 10) || 0; if (n > (br.seq.own || 0)) br.seq.own = n; return p._no; }
      br.seq.own = (br.seq.own || 0) + 1; const L = CTX && CTX.letter && !(CTX.main || []).includes(br.id) ? CTX.letter : ''; const no = 'ش' + br.seq.own + L; if (p) p._no = no; return no;
    }
    createSale(p) {
      const d = this.db; const br = this.branch(p.branchId); const user = this.user(p.userId);
      if (!this.can(user, 'sell')) throw new Error('مش مسموحلك تبيع');
      // the branch's value just before its first sale (for the partners' shares)
      const v0 = br && !br.capFrozen && !this._hasSales(p.branchId) ? this.foundValue(p.branchId) : null;
      const lines = this.buildLines(p.branchId, p.lines, user);
      const total = r2(lines.reduce((s, l) => s + l.qty * l.price, 0));
      const lv = r2(lines.reduce((s, l) => s + (l.voda || 0), 0));
      const voda = lv ? lv : r2(p.voda);
      if (voda < 0) throw new Error('مبلغ فودافون كاش غلط');
      if (voda > total) throw new Error('ملاحظات الكاش (' + voda + ') أكبر من إجمالي الفاتورة (' + total + ')');
      const own = p.own ? this._ownWho(br, user, p.own) : null; if (own) lines.forEach(l => { l.t2 = 0; l.inTarget = false; });
      this.autoClose(br.id);
      const ts = now();
      const no = own ? this.nextOwnNo(br, p) : this.nextInvNo(br, p);
      const seller = this.user(p.sellerId) || user;
      const inv = {
        id: uid(), branchId: br.id, no, ts, day: this.bizDay(br.id, ts), userId: user.id, sellerId: own ? '' : seller.id, sellerName: own ? own.name : seller.name,
        customer: { name: String((p.customer && p.customer.name) || '').trim(), phone: String((p.customer && p.customer.phone) || '').replace(/\D/g, '') },
        lines, total, voda, cash: r2(total - voda), status: 'ok', edits: [], exchangeOf: p.exchangeOf || '',
        t1: { th: br.targets.t1.on ? num(br.targets.t1.threshold) : 0, v: br.targets.t1.on ? num(br.targets.t1.value) : 0, on: !!br.targets.t1.on },
        t2c: { on: !!br.targets.t2.on, margin: num(br.targets.t2.margin), value: num(br.targets.t2.value) }
      };
      if (own) inv.own = own;
      this.stamp(inv); d.invoices.push(inv); this.invById.set(inv.id, inv);
      for (const l of lines) {
        const it = this.item(l.itemId); it.qty -= l.qty; it.lastSale = ts;
        this.move(br.id, it.id, 'sale', -l.qty, inv.id, user.id, 'فاتورة ' + inv.no);
        if (l.price < l.final && !own) this.notify(br.id, 'sales', 'بيع تحت السعر النهائي: ' + l.code + ' بـ ' + l.price + ' (النهائي ' + l.final + ') — ' + user.name, inv.id);
      }
      this.cashAdd(br.id, own ? 'safe' : 'drawer', total, p.exchangeOf ? 'exchange_sale' : 'sale', inv.id, user.id, (own ? 'مبيعات للشركاء — ' + own.name + ' — ' : '') + 'فاتورة ' + inv.no, ts);
      if (inv.day < (br.autoClosed || '')) this._revalAt(br.id, lines.map(l => ({ itemId: l.itemId, cost: l.cost, qty: -l.qty })), inv.day, user.id, 'فاتورة ' + inv.no);
      if (!own) this._late(inv, total, 'فاتورة ' + inv.no + ' (' + total + ' ج)');
      this.log(br.id, user.id, 'sales', 'add', (own ? 'مبيعات للشركاء (' + own.name + ') رقم ' : 'فاتورة بيع رقم ') + inv.no + ' بإجمالي ' + total, { invoiceId: inv.id });
      if (!(this.old() || { ok: {} }).ok[br.id] && this.db.invoices.filter(x => x.branchId === br.id && x.status === 'ok').length === 1) { if (br.founding && br.founding.openingCash != null) this._applyOpening(br.id); this._freezePartners(br.id, v0); }
      this.changed('sale');
      return inv;
    }
    hasReturns(inv) { return inv.lines.some(l => l.ret > 0); }
    canActOnInvoice(user, inv, kind) {
      if (!user) return { ok: false, msg: 'مش مسموح' };
      const perm = kind === 'cancel' ? 'invCancel' : 'invEdit';
      if (!this.can(user, perm)) return { ok: false, msg: 'مش معاك صلاحية' };
      return { ok: true };
    }
    cancelInvoice(invId, userId, reason, box) {
      const inv = this.invoice(invId); const user = this.user(userId);
      if (!inv || inv.status !== 'ok') throw new Error('الفاتورة مش موجودة أو ملغية');
      const chk = this.canActOnInvoice(user, inv, 'cancel'); if (!chk.ok) throw new Error(chk.msg);
      if (this.hasReturns(inv)) throw new Error('الفاتورة دي عليها مرتجع، مينفعش تتلغي');
      if (inv.exchangeOf) throw new Error('دي فاتورة استبدال، الغيها من المرتجعات');
      this._lockGuard(inv);
      box = this._box(inv, -inv.total, box);
      inv.status = 'cancelled'; inv.cancelledBy = userId; inv.cancelledAt = now(); inv.cancelReason = reason || '';
      for (const l of inv.lines) { const it = this.item(l.itemId); if (it) { it.qty += l.qty; this.move(inv.branchId, it.id, 'cancel', l.qty, inv.id, userId, 'إلغاء فاتورة ' + inv.no, inv.day); } }
      this._revalAt(inv.branchId, inv.lines, inv.day, userId, 'إلغاء فاتورة ' + inv.no);
      this.cashAdd(inv.branchId, box, -inv.total, 'cancel', inv.id, userId, 'إلغاء فاتورة ' + inv.no, 0, inv.day);
      if (!oldOp(58)) this.refreshClosings(inv.branchId, [inv.day], 'فاتورة ' + inv.no + ' (' + inv.total + ' ج) اتلغت', userId);
      this.log(inv.branchId, userId, 'sales', 'cancel', 'إلغاء فاتورة رقم ' + inv.no + ' (' + inv.total + ')' + (reason ? ' — ' + reason : ''), { invoiceId: inv.id, title: 'فاتورة ' + inv.no, changes: [{ l: 'الإجمالي', t: inv.total }, { l: 'البائع', t: inv.sellerName }].concat(reason ? [{ l: 'السبب', t: reason }] : []) });
      this.notify(inv.branchId, 'sales', user.name + ' لغى فاتورة رقم ' + inv.no + ' بـ ' + inv.total, inv.id);
      this.changed('sale');
    }
    editInvoice(invId, userId, p) {
      const inv = this.invoice(invId); const user = this.user(userId);
      if (!inv || inv.status !== 'ok') throw new Error('الفاتورة مش موجودة أو ملغية');
      const chk = this.canActOnInvoice(user, inv, 'edit'); if (!chk.ok) throw new Error(chk.msg);
      if (this.hasReturns(inv)) throw new Error('الفاتورة دي عليها مرتجع، مينفعش تتعدل');
      const br = this.branch(inv.branchId);
      { // column permissions
        const key = ls => ls.map(l => (l.itemId || '') + ':' + Math.round(num(l.qty))).sort().join('|');
        const sum = (ls, k) => r2(ls.reduce((a, l) => a + num(l[k]), 0));
        if (key(p.lines) !== key(inv.lines)) this._colGuard(user, 'invEdit', 'lines');
        ['disc', 'adj', 'voda'].forEach(k => { const o = {}; inv.lines.forEach(l => { o[l.itemId] = (o[l.itemId] || 0) + num(l[k]); }); const n = {}; p.lines.forEach(l => { n[l.itemId] = (n[l.itemId] || 0) + num(l[k]); }); if (Object.keys(Object.assign({}, o, n)).some(x => r2(o[x] || 0) !== r2(n[x] || 0))) this._colGuard(user, 'invEdit', k); void sum; });
        if (p.sellerId && p.sellerId !== inv.sellerId) this._colGuard(user, 'invEdit', 'seller');
        if (p.customer && (String(p.customer.name || '').trim() !== (inv.customer.name || '') || String(p.customer.phone || '').replace(/\D/g, '') !== (inv.customer.phone || ''))) this._colGuard(user, 'invEdit', 'customer');
        if (p.ts && Number(p.ts) !== inv.ts) this._colGuard(user, 'invEdit', 'date');
      }
      // in a locked month only the customer's name and phone can change
      if (!oldOp(58)) {
        const kL = ls => ls.map(l => [l.itemId, Math.round(num(l.qty)), r2(num(l.disc)), r2(num(l.adj)), r2(num(l.voda))].join(':')).sort().join('|');
        if (this.lockedBy(inv.branchId, inv.day) && kL(p.lines) === kL(inv.lines) && (!p.sellerId || p.sellerId === inv.sellerId) && (!p.ts || Number(p.ts) === inv.ts)) return this._editCustomer(inv, user, p.customer);
        this._lockGuard(inv, p.ts);
      }
      // everything is checked first; nothing moves until the whole edit is known to be right
      const t2c = inv.t2c || this._t2At(inv);
      const lines = this.buildLines(inv.branchId, p.lines, user, inv.lines, t2c); const own = inv.own ? (p.own && p.own.id !== inv.own.id ? this._ownWho(br, user, p.own) : inv.own) : null; if (own) lines.forEach(l => { l.t2 = 0; l.inTarget = false; });
      const total = r2(lines.reduce((s, l) => s + l.qty * l.price, 0));
      const lv = r2(lines.reduce((s, l) => s + (l.voda || 0), 0));
      if (!oldOp(57)) this._vodaCheck(lv || r2(p.voda), total);
      const diff = r2(total - inv.total);
      const ebox = this._box(inv, diff, p.box);
      for (const l of inv.lines) { const it = this.item(l.itemId); if (it) it.qty += l.qty; }
      const before = { lines: inv.lines.map(l => ({ code: l.code, qty: l.qty, price: l.price })), total: inv.total, voda: inv.voda, seller: inv.sellerName };
      const oldLines = inv.lines.map(l => Object.assign({}, l)); const oldCust = Object.assign({ name: '', phone: '' }, inv.customer);
      for (const l of inv.lines) this.move(inv.branchId, l.itemId, 'edit', l.qty, inv.id, userId, 'تعديل فاتورة ' + inv.no + ' (رجوع)', inv.day);
      for (const l of lines) { const it = this.item(l.itemId); it.qty -= l.qty; this.move(inv.branchId, it.id, 'edit', -l.qty, inv.id, userId, 'تعديل فاتورة ' + inv.no, inv.day); }
      this._revalAt(inv.branchId, inv.lines.concat(lines.map(l => ({ itemId: l.itemId, cost: l.cost, qty: -l.qty }))), inv.day, userId, 'تعديل فاتورة ' + inv.no);
      inv.lines = lines; inv.total = total; inv.voda = Math.min(lv || r2(p.voda), total); inv.cash = r2(total - inv.voda);
      if (p.customer) inv.customer = { name: String(p.customer.name || '').trim(), phone: String(p.customer.phone || '').replace(/\D/g, '') };
      if (own) { inv.own = own; inv.sellerName = own.name; }
      else if (p.sellerId && this.user(p.sellerId)) { inv.sellerId = p.sellerId; inv.sellerName = this.user(p.sellerId).name; }
      const after = { lines: lines.map(l => ({ code: l.code, qty: l.qty, price: l.price })), total, voda: inv.voda, seller: inv.sellerName };
      inv.edits.push({ ts: now(), userId, before, after }); inv.mt = now();
      if (diff) this.cashAdd(inv.branchId, ebox, diff, 'edit', inv.id, userId, 'تعديل فاتورة ' + inv.no, 0, inv.day);
      const day0 = inv.day; const changes = [];
      const oldBy = {}; oldLines.forEach(l => { oldBy[l.code] = l; }); const newBy = {}; lines.forEach(l => { newBy[l.code] = l; });
      Object.keys(Object.assign({}, oldBy, newBy)).forEach(code => {
        const o = oldBy[code], n = newBy[code];
        if (!o) { changes.push({ l: code, f: '—', t: 'اتضاف ' + n.qty + ' قطعة' }); return; }
        if (!n) { changes.push({ l: code, f: o.qty + ' قطعة', t: 'اتشال' }); return; }
        [['qty', 'العدد'], ['disc', 'الخصم'], ['adj', 'تعديل السعر'], ['voda', 'ملاحظات الكاش']].forEach(([k, lb]) => { if ((o[k] || 0) !== (n[k] || 0)) changes.push({ l: code + ' ' + lb, f: o[k] || 0, t: n[k] || 0 }); });
      });
      if (before.seller !== after.seller) changes.push({ l: own ? 'الشريك' : 'البائع', f: before.seller, t: after.seller });
      if (oldCust.name !== inv.customer.name) changes.push({ l: 'اسم العميل', f: oldCust.name || '—', t: inv.customer.name || '—' });
      if (oldCust.phone !== inv.customer.phone) changes.push({ l: 'تليفون العميل', f: oldCust.phone || '—', t: inv.customer.phone || '—' });
      if (before.total !== total) changes.push({ l: 'الإجمالي', f: before.total, t: total });
      if (p.ts && Number(p.ts) !== inv.ts) { const old = inv.ts; this._moveTs(inv, p.ts); changes.push({ l: 'التاريخ', f: tsLabel(old), t: tsLabel(inv.ts) }); }
      this.refreshClosings(inv.branchId, [day0, inv.day], 'فاتورة ' + inv.no + (before.total !== total ? ' اتعدلت من ' + before.total + ' لـ ' + total : ' اتعدلت') + this._chTxt(changes), userId);
      this.log(inv.branchId, userId, 'sales', 'edit', 'تعديل فاتورة رقم ' + inv.no + ': ' + before.total + ' ← ' + total, { invoiceId: inv.id, before, after, title: 'فاتورة ' + inv.no, changes });
      this.notify(inv.branchId, 'sales', user.name + ' عدّل فاتورة رقم ' + inv.no + ' (' + before.total + ' ← ' + total + ')', inv.id);
      this.changed('sale');
      return inv;
    }

    _chTxt(ch) { const L = ch.filter(c => c.l !== 'الإجمالي' && !/العميل/.test(c.l)).slice(0, 4).map(c => c.l + ': ' + (c.f != null ? c.f + ' ← ' : '') + c.t); return L.length ? ' (' + L.join('، ') + ')' : ''; }
    _editCustomer(inv, user, cu) {
      cu = { name: String((cu && cu.name) || '').trim(), phone: String((cu && cu.phone) || '').replace(/\D/g, '') }; const o = Object.assign({ name: '', phone: '' }, inv.customer); const changes = [];
      if (o.name !== cu.name) changes.push({ l: 'اسم العميل', f: o.name || '—', t: cu.name || '—' }); if (o.phone !== cu.phone) changes.push({ l: 'تليفون العميل', f: o.phone || '—', t: cu.phone || '—' });
      if (!changes.length) return inv; inv.customer = cu; inv.mt = now();
      this.log(inv.branchId, user.id, 'sales', 'edit', 'تعديل عميل فاتورة رقم ' + inv.no, { invoiceId: inv.id, title: 'فاتورة ' + inv.no, changes }); this.changed('sale'); return inv;
    }

    // ================= RETURNS / EXCHANGE =================
    returnCheck(user, inv) {
      const br = this.branch(inv.branchId);
      const age = daysBetween(inv.day, this.today(inv.branchId));
      const late = age > num(br.returnDays);
      if (!this.can(user, 'ret')) return { ok: false, msg: 'مش مسموحلك تعمل مرتجع' };
      if (late && !this.can(user, 'retLate')) return { ok: false, late, msg: 'الفاتورة عدّى عليها ' + age + ' يوم، والمسموح ' + br.returnDays + ' يوم' };
      return { ok: true, late, age };
    }
    createReturn(p) {
      const inv = this.invoice(p.invoiceId); const user = this.user(p.userId);
      if (!inv || inv.status !== 'ok') throw new Error('الفاتورة مش موجودة أو ملغية');
      const chk = this.returnCheck(user, inv); if (!chk.ok) throw new Error(chk.msg);
      const br = this.branch(inv.branchId);
      if (inv.own) { if (user.role !== 'owner') throw new Error('مبيعات الشركاء لأصحاب المحل بس'); if (p.exchange && p.exchange.lines && p.exchange.lines.length) throw new Error('اعمل مرتجع، وبعده فاتورة جديدة للشريك'); }
      const rlines = [], took = {};
      for (const r of p.items || []) {
        const q = Math.round(num(r.qty)); if (q <= 0) continue;
        const l = inv.lines[r.lineIdx]; if (!l) throw new Error('سطر غلط');
        took[r.lineIdx] = (took[r.lineIdx] || 0) + q;
        if (took[r.lineIdx] > l.qty - l.ret) throw new Error('العدد المرتجع من ' + l.code + ' أكبر من المتاح (' + (l.qty - l.ret) + ')');
        rlines.push({ lineIdx: r.lineIdx, itemId: l.itemId, code: l.code, name: l.name, qty: q, price: l.price, cost: l.cost, inTarget: l.inTarget, t2: l.t2 });
      }
      if (!rlines.length) throw new Error('اختار القطع اللي هترجع');
      const reason = String(p.reason || '').trim(); if (!reason) throw new Error('اختار سبب المرتجع');
      // validate exchange before mutating
      let exLines = null;
      if (p.exchange && p.exchange.lines && p.exchange.lines.length) exLines = this.buildLines(inv.branchId, p.exchange.lines, user);
      this._exCheck(user, p.exchange, exLines);
      this.autoClose(br.id);
      const ts = now();
      br.seq.ret += 1;
      const refund = r2(rlines.reduce((s, l) => s + l.qty * l.price, 0));
      const rec = { id: uid(), branchId: br.id, no: br.seq.ret, ts, day: this.bizDay(br.id, ts), userId: user.id, invoiceId: inv.id, invoiceNo: inv.no, invoiceDay: inv.day,
        sellerId: inv.sellerId, sellerName: inv.sellerName, byId: (p.byId && this.user(p.byId)) ? p.byId : user.id, lines: rlines, refund, reason, late: !!chk.late, exchangeInvoiceId: '', status: 'ok' };
      if (inv.own) rec.own = inv.own;
      for (const r of rlines) {
        inv.lines[r.lineIdx].ret += r.qty;
        const it = this.item(r.itemId); if (it) { it.qty += r.qty; this.move(br.id, it.id, 'return', r.qty, rec.id, user.id, 'مرتجع ' + rec.no + ' من فاتورة ' + inv.no); }
      }
      this.stamp(rec); this.db.returns.push(rec); this._revalAt(br.id, rlines, rec.day, user.id, 'مرتجع ' + rec.no);
      this.cashAdd(br.id, rec.own ? 'safe' : 'drawer', -refund, 'return', rec.id, user.id, (rec.own ? 'مبيعات للشركاء — ' + rec.own.name + ' — ' : '') + 'مرتجع ' + rec.no, ts); if (!rec.own) this._late(rec, -refund, 'مرتجع ' + rec.no + ' (' + refund + ' ج)');
      if (exLines) {
        const ex = this.createSale({ branchId: br.id, userId: user.id, sellerId: p.exchange.sellerId || rec.byId || inv.sellerId, lines: p.exchange.lines, voda: p.exchange.voda, customer: inv.customer, exchangeOf: rec.id, _no: p.exchange._no });
        p.exchange._no = ex.no;
        rec.exchangeInvoiceId = ex.id; rec.exchangeTotal = ex.total; rec.net = r2(ex.total - refund);
      } else rec.net = -refund;
      this.log(br.id, user.id, 'returns', 'add', (exLines ? 'استبدال' : 'مرتجع') + ' رقم ' + rec.no + ' من فاتورة ' + inv.no + ' — مسترد ' + refund + (exLines ? ' / فاتورة جديدة ' + rec.exchangeTotal : ''), { returnId: rec.id });
      this.notify(br.id, 'returns', (exLines ? 'استبدال' : 'مرتجع') + ' من فاتورة ' + inv.no + ' بـ ' + refund + (chk.late ? ' (بعد المدة)' : '') + ' — ' + user.name, rec.id);
      this.changed('return');
      return rec;
    }

    // a return from an invoice made before the program (from the old sheet): the pieces go back to stock, the money leaves the drawer
    createOldReturn(p) {
      const user = this.user(p.userId); if (!this.can(user, 'retOld')) throw new Error('مش مسموحلك');
      const br = this.branch(p.branchId); if (!br) throw new Error('الفرع مش موجود');
      const oldNo = String(p.oldNo || '').trim(); if (!oldNo) throw new Error('اكتب رقم الفاتورة القديمة');
      const rlines = [], newItems = [];
      for (const r of p.items || []) {
        const code = normCode(r.code); const q = Math.round(num(r.qty)); if (!code && !q) continue;
        if (!code) throw new Error('اكتب الكود'); if (q <= 0) throw new Error('اكتب العدد للكود ' + code);
        const price = r2(r.price); if (!(price > 0)) throw new Error('اكتب السعر اللي الزبون دفعه في ' + code);
        let it = this.itemByCode(br.id, code);
        if (!it) {
          const n = r.newItem || {}; const name = String(n.name || '').trim(); const cost = r2(n.cost), pr = r2(n.price), fin = r2(n.final);
          if (!name || !(cost > 0) || !(pr > 0)) throw new Error('الكود ' + code + ' مش موجود في البرنامج — اكتب اسمه وسعر الجملة والبيع');
          newItems.push({ code, name, cost, price: pr, final: fin > 0 ? Math.min(fin, pr) : pr });
          it = { code, name, cost, _new: true };
        }
        rlines.push({ lineIdx: -1, itemId: it.id || '', code, name: it.name, qty: q, price, cost: it.cost, inTarget: false, t2: 0 });
      }
      if (!rlines.length) throw new Error('اكتب القطع اللي راجعة');
      const reason = String(p.reason || '').trim(); if (!reason) throw new Error('اختار سبب المرتجع');
      let exLines = null;
      if (p.exchange && p.exchange.lines && p.exchange.lines.length) exLines = this.buildLines(br.id, p.exchange.lines, user);
      this._exCheck(user, p.exchange, exLines);
      this.autoClose(br.id);
      const ts = now();
      newItems.forEach(n => {
        const cat = this.catForCode(n.code, br.id);
        const it = { id: uid(), branchId: br.id, code: n.code, name: n.name, catId: cat ? cat.id : '', cost: n.cost, price: n.price, final: n.final, qty: 0, createdAt: ts, active: true };
        this.db.items.push(it); this.itemById.set(it.id, it);
        rlines.filter(l => l.code === n.code).forEach(l => { l.itemId = it.id; });
        this.log(br.id, user.id, 'stock', 'add', 'إضافة صنف ' + n.code + ' — ' + n.name + ' (من مرتجع فاتورة قديمة)');
      });
      br.seq.ret += 1;
      const refund = r2(rlines.reduce((a, l) => a + l.qty * l.price, 0));
      const rec = { id: uid(), branchId: br.id, no: br.seq.ret, ts, day: this.bizDay(br.id, ts), userId: user.id, invoiceId: '', invoiceNo: 'قديمة ' + oldNo, invoiceDay: String(p.oldDate || ''), old: true, oldNo, oldDate: String(p.oldDate || ''),
        sellerId: '', sellerName: '', byId: (p.byId && this.user(p.byId)) ? p.byId : user.id, lines: rlines, refund, reason, late: false, exchangeInvoiceId: '', status: 'ok' };
      rlines.forEach(r => { const it = this.item(r.itemId); if (it) { it.qty += r.qty; this.move(br.id, it.id, 'return', r.qty, rec.id, user.id, 'مرتجع ' + rec.no + ' من فاتورة قديمة ' + oldNo); } });
      this.stamp(rec); this.db.returns.push(rec);
      this.cashAdd(br.id, 'drawer', -refund, 'return', rec.id, user.id, 'مرتجع ' + rec.no + ' (فاتورة قديمة)', ts); this._late(rec, -refund, 'مرتجع ' + rec.no + ' (' + refund + ' ج)');
      if (exLines) {
        const ex = this.createSale({ branchId: br.id, userId: user.id, sellerId: p.exchange.sellerId || user.id, lines: p.exchange.lines, voda: p.exchange.voda, customer: {}, exchangeOf: rec.id, _no: p.exchange._no });
        p.exchange._no = ex.no;
        rec.exchangeInvoiceId = ex.id; rec.exchangeTotal = ex.total; rec.net = r2(ex.total - refund);
      } else rec.net = -refund;
      this.log(br.id, user.id, 'returns', 'add', (exLines ? 'استبدال' : 'مرتجع') + ' رقم ' + rec.no + ' من فاتورة قديمة ' + oldNo + ' — مسترد ' + refund + (exLines ? ' / فاتورة جديدة ' + rec.exchangeTotal : ''), { returnId: rec.id });
      this.notify(br.id, 'returns', (exLines ? 'استبدال' : 'مرتجع') + ' من فاتورة قديمة ' + oldNo + ' بـ ' + refund + ' — ' + user.name, rec.id);
      this.changed('return');
      return rec;
    }

    canEdit(user, perm) { return this.can(user, perm); }
    canEditCol(user, perm, col) {
      if (!user) return false; if (this.isMain(user)) return true;
      if (user.role === 'owner') return !(user.deny && (user.deny[perm] || user.deny[perm + ':' + col]));
      if (user.role === 'viewer') { if (this.viewerBase(perm)) return true; if (!(user.perms && user.perms[perm])) return false; const cv = user.cols && user.cols[perm]; return !cv || cv[col] !== 0; }
      if (OWNER_ONLY.includes(perm) || !(user.perms && user.perms[perm])) return false;
      const c = user.cols && user.cols[perm]; return !c || !!c[col];
    }
    _colGuard(user, perm, col) { if (!this.canEditCol(user, perm, col)) throw new Error('مش مسموحلك تعدّل: ' + ((EDIT_COLS[perm] || []).find(x => x[0] === col) || [col, col])[1]); }
    // move a record to another time; keeps its cash entries in step and refreshes the affected day closings
    _moveTs(rec, ts) {
      ts = Number(ts); if (!ts || ts === rec.ts) return null;
      const oldDay = rec.day, wasPast = this._past(rec); rec.ts = ts; rec.day = this.bizDay(rec.branchId, ts);
      const main = ['sale', 'exchange_sale', 'return', 'expense', 'purchase'];
      this.db.cash.forEach(c => { if (c.ref !== rec.id) return; if (main.includes(c.type)) { c.ts = ts; c.day = rec.day; } else if (!oldOp(58) && c.day === oldDay) c.day = rec.day; });
      if (oldOp(58)) { this.refreshClosings(rec.branchId, [oldDay, rec.day]); return { f: oldDay, t: rec.day }; }
      // the goods move with the money
      this.db.moves.forEach(m => { if (m.ref !== rec.id) return; if (['sale', 'return', 'purchase'].includes(m.type)) m.ts = ts; m.day = rec.day; });
      // from today's drawer to a closed day (its money is in the safe), or the other way
      if (rec.invoiceId || rec.cash != null) { const g = rec.invoiceId ? 1 : -1, W = q => rec.lines.map(l => ({ itemId: l.itemId, cost: l.cost, qty: q * l.qty })); this._revalAt(rec.branchId, W(-g), oldDay, 'auto', 'تغيير تاريخ ' + rec.no); this._revalAt(rec.branchId, W(g), rec.day, 'auto', 'تغيير تاريخ ' + rec.no); }
      const past = this._past(rec);
      if (past !== wasPast && !rec.own) { const amt = rec.paid ? -num(rec.paid.drawer) : rec.refund != null ? -rec.refund : rec.catId ? (rec.box === 'drawer' ? -rec.amount : 0) : rec.total; this._drawerToSafe(rec, past ? amt : -amt); }
      return { f: oldDay, t: rec.day };
    }
    // a closed day changed: the first closing stays as it was, with what changed and the new closing after it
    refreshClosings(bid, days, txt, userId) {
      const KS = ['sales', 'returns', 'expenses', 'voda', 'cashNet', 'pieces', 'excluded', 'expSafe', 'purDrawer'];
      const key = (x, y) => KS.map(k => (y[k] === undefined ? '' : r2(num(x[k])))).join('|') + Object.keys(Object.assign({}, x.sellers, y.sellers)).sort().map(k => k + ':' + r2(num((x.sellers[k] || {}).net)) + ':' + num((x.sellers[k] || {}).eligible)).join('|');
      days.forEach(d => this.needOld(d));
      this.db.closings.forEach(c => {
        if (c.branchId !== bid || !days.includes(c.day)) return;
        const S = this.daySummary(bid, c.day); if (oldOp(58)) { c.summary = S; c.voda = S.voda; return; }
        const was = c.now || c.summary; if (key(S, was) === key(was, was)) return;
        c.now = S; (c.adj = c.adj || []).push({ ts: now(), by: userId || '', t: txt || 'تعديل' }); c.mt = now(); (this._tids = this._tids || []).push(c.id);
      });
    }
    doerName(id) { return (this.user(id) || {}).name || '—'; }
    // --- suppliers
    suppliers() { return this.db.suppliers.filter(x => x.active !== false); }
    addSupplier(userId, name, forceNew) {
      name = String(name || '').trim(); if (!name) throw new Error('اكتب اسم التاجر');
      const ex = forceNew ? null : this.db.suppliers.find(x => x.name === name); if (ex) { ex.active = true; return ex; }
      const t = this.stamp({ id: uid(), name, active: true }); this.db.suppliers.push(t);
      this.log('b1', userId, 'purchases', 'add', 'تاجر جديد: ' + name, { title: 'التجار', changes: [{ l: 'تاجر جديد', t: name }] });
      this.changed('suppliers'); return t;
    }
    // categories (الأصناف): order matters for sorting
    catRank(bid) { const m = {}; this.cats(bid).forEach((c, i) => { m[c.id] = i; if (c.prefix && m['p:' + c.prefix] == null) m['p:' + c.prefix] = i; }); return m; }
    _rk(bid) { if (!this._rank) this._rank = {}; return this._rank[bid] || (this._rank[bid] = this.catRank(bid)); }
    itemSort(a, b) { const R = this._rk(a.branchId || b.branchId || (this.db.branches[0] || {}).id); const ra = R[a.catId] != null ? R[a.catId] : (R['p:' + codeParts(a.code)[0]] != null ? R['p:' + codeParts(a.code)[0]] : 999), rb = R[b.catId] != null ? R[b.catId] : (R['p:' + codeParts(b.code)[0]] != null ? R['p:' + codeParts(b.code)[0]] : 999); return (ra - rb) || codeCmp(a.code, b.code); }
    codeSort(a, b, bid) { const R = this._rk(bid || (this.db.branches[0] || {}).id); const pa = R['p:' + codeParts(a)[0]], pb = R['p:' + codeParts(b)[0]]; return ((pa != null ? pa : 999) - (pb != null ? pb : 999)) || codeCmp(a, b); }
    addCategory(actorId, data) {
      const a = this._need(actorId, 'categories');
      const bid = data.branchId || (this.db.branches[0] || {}).id;
      const name = String(data.name || '').trim(), prefix = normCode(data.prefix).replace(/[^A-Z]/g, '');
      if (!name) throw new Error('اكتب اسم الصنف'); if (!prefix) throw new Error('اكتب كود الصنف (حروف إنجليزي)');
      if (this.cats(bid).some(c => c.prefix === prefix)) throw new Error('الكود ' + prefix + ' مستخدم لصنف تاني');
      const c = { id: 'cat_' + uid(), branchId: bid, name, prefix, inTarget: data.inTarget !== false, active: true }; this.db.categories.push(c); this._rank = null;
      this.log(bid, actorId, 'settings', 'add', 'صنف جديد: ' + name, { title: 'الأصناف', changes: [{ l: 'صنف جديد', t: prefix + ' — ' + name }] });
      this.changed('categories'); return c;
    }
    updateCategory(actorId, id, data) {
      const a = this._need(actorId, 'categories');
      const c = this.cat(id); if (!c) throw new Error('الصنف مش موجود'); const ch = [];
      if (data.name != null) { const n = String(data.name).trim(); if (!n) throw new Error('اكتب الاسم'); if (n !== c.name) { ch.push({ l: 'الاسم', f: c.name, t: n }); c.name = n; } }
      if (data.prefix != null) { const p = normCode(data.prefix).replace(/[^A-Z]/g, ''); if (!p) throw new Error('اكتب الكود'); if (this.cats(c.branchId).some(x => x.id !== id && x.prefix === p)) throw new Error('الكود ' + p + ' مستخدم لصنف تاني'); if (p !== c.prefix) { ch.push({ l: 'الكود', f: c.prefix, t: p + ' (للأكواد الجديدة بس)' }); c.prefix = p; } }
      if (data.inTarget != null && !!data.inTarget !== (c.inTarget !== false)) { ch.push({ l: 'التارجت', f: c.inTarget !== false ? 'محسوب' : 'مستثنى', t: data.inTarget ? 'محسوب' : 'مستثنى' }); c.inTarget = !!data.inTarget; }
      if (ch.length) this.log(c.branchId || 'b1', actorId, 'settings', 'edit', 'تعديل صنف ' + c.name, { title: 'الأصناف — ' + c.name, changes: ch });
      this._rank = null; this.changed('categories'); return c;
    }
    moveCategory(actorId, id, toIdx) {
      const c0 = this.cat(id); if (!c0) return; const bid = c0.branchId;
      const L = this.cats(bid); const i = L.findIndex(c => c.id === id); if (i < 0) return;
      toIdx = Math.max(0, Math.min(L.length - 1, toIdx)); if (i === toIdx) return;
      const [c] = L.splice(i, 1); L.splice(toIdx, 0, c); this._setCats(bid, L); this.changed('categories');
    }
    _setCats(bid, L) { this.db.categories = this.db.categories.filter(c => c.branchId !== bid).concat(L); this._rank = null; }
    // copy names/target/order of matching categories (same code) from one branch to all others
    applyCatsAll(actorId, bid, only) {
      const a = this._need(actorId, 'categories');
      const src = this.cats(bid); let n = 0;
      this.db.branches.forEach(b => {
        if (b.id === bid || (only && !only.includes(b.id))) return; const L = this.cats(b.id);
        const match = L.filter(c => src.some(s => s.prefix === c.prefix));
        match.forEach(c => { const s = src.find(x => x.prefix === c.prefix); c.name = s.name; c.inTarget = s.inTarget; c.hidden = !!s.hidden; n++; });
        const ordered = match.slice().sort((x, y) => src.findIndex(s => s.prefix === x.prefix) - src.findIndex(s => s.prefix === y.prefix));
        let k = 0; const out = L.map(c => match.includes(c) ? ordered[k++] : c); this._setCats(b.id, out);
      });
      this.log(bid, actorId, 'settings', 'edit', 'تطبيق ترتيب الأصناف على كل الفروع', { title: 'الأصناف', changes: [{ l: 'اتطبق على', t: n + ' صنف في الفروع التانية' }] });
      this.changed('categories'); return n;
    }
    // settings sync: copy the chosen settings of one branch to every other branch (owner of the program only)
    syncBranchSettings(actorId, bid, keys, toIds) {
      const a = this.user(actorId); if (!this.isMain(a)) throw new Error('ده لصاحب البرنامج بس');
      const src = this.branch(bid); if (!src) throw new Error('الفرع مش موجود');
      const K = new Set(keys || []); if (!K.size) throw new Error('اختار حاجة واحدة على الأقل');
      const cp = x => JSON.parse(JSON.stringify(x));
      const done = [];
      const tos = new Set((toIds && toIds.length ? toIds : this.db.branches.map(b => b.id)).filter(x => x !== bid));
      if (!tos.size) throw new Error('اختار فرع واحد على الأقل');
      this.db.branches.forEach(b => {
        if (b.id === bid || !tos.has(b.id)) return;
        if (K.has('sellers')) this.sellersFor(bid).forEach(u => { if (!u.branches.includes(b.id)) u.branches.push(b.id); });
        if (K.has('hours')) b.hours = cp(src.hours);
        if (K.has('targets')) b.targets = cp(src.targets);
        if (K.has('returns')) { b.returnDays = src.returnDays; b.returnReasons = cp(src.returnReasons || []); }
        if (K.has('footer')) b.footer = cp(src.footer || []);
        if (K.has('excluded')) b.excludedCustomers = cp(src.excludedCustomers || []);
        if (K.has('codeStats')) b.codeStats = cp(src.codeStats || {});
        if (K.has('cats')) this.cats(bid).forEach(c => { if (!this.cats(b.id).some(x => x.prefix === c.prefix)) this._destCat(c.id, b.id, c.prefix + '1'); });
        if (K.has('expCats')) {
          const S = this.db.expenseCats.filter(c => c.branchId === bid && (c.type || 'normal') === 'normal' && c.active !== false).map(c => c.name);
          S.forEach(n => { const ex = this.db.expenseCats.find(c => c.branchId === b.id && c.name === n); if (ex) ex.active = true; else this.db.expenseCats.push({ id: uid(), branchId: b.id, name: n, type: 'normal', active: true }); });
          this.db.expenseCats.forEach(c => { if (c.branchId === b.id && (c.type || 'normal') === 'normal' && c.active !== false && !S.includes(c.name)) c.active = false; });
        }
        done.push(b.name);
      });
      if (K.has('cats')) this.applyCatsAll(actorId, bid, [...tos]);
      const NM = { sellers: 'البائعين', hours: 'مواعيد الشغل', targets: 'التارجت', returns: 'المرتجع', footer: 'سياسة الاستبدال', cats: 'الفئات', expCats: 'بنود المصاريف', excluded: 'العملاء المستثنيين', codeStats: 'إحصائيات الأكواد' };
      this.log(bid, actorId, 'settings', 'edit', 'مزامنة الإعدادات من ' + src.name, { title: 'مزامنة الإعدادات', changes: [{ l: 'من', t: src.name }, { l: 'على', t: done.join('، ') }, { l: 'اللي اتنسخ', t: [...K].map(k => NM[k] || k).join('، ') }] });
      this._rank = null; this.changed('branches'); return done;
    }
    // category for an item moved to another branch: same code there, or create it at the same relative place
    _destCat(srcCatId, toId, code) {
      const sc = this.cat(srcCatId) || this.catForCode(code, (this.db.items.find(i => i.code === normCode(code)) || {}).branchId);
      if (!sc) return (this.catForCode(code, toId) || {}).id || '';
      const ex = this.cats(toId).find(c => c.prefix === sc.prefix); if (ex) return ex.id;
      const src = this.cats(sc.branchId), L = this.cats(toId); const si = src.findIndex(c => c.id === sc.id);
      let pos = 0; for (let j = si - 1; j >= 0; j--) { const k = L.findIndex(c => c.prefix === src[j].prefix); if (k >= 0) { pos = k + 1; break; } }
      const nc = { id: 'cat_' + uid(), branchId: toId, name: sc.name, prefix: sc.prefix, inTarget: sc.inTarget, active: true };
      L.splice(pos, 0, nc); this._setCats(toId, L); return nc.id;
    }
    nextCode(bid, prefix, taken) {
      const used = new Set(); (taken || []).forEach(c => used.add(normCode(c)));
      this.items(bid).forEach(i => used.add(i.code));
      for (let n = 1; n < 100000; n++) { const c = prefix + n; if (!used.has(c)) return c; }
      return prefix + now();
    }
    retPerm(r) { return r.day === this.today(r.branchId) ? 'retEdit' : 'retEditOld'; }
    cancelReturn(id, userId, box) {
      const user = this.user(userId);
      const r = this.db.returns.find(x => x.id === id); if (!r || r.status !== 'ok') throw new Error('مش موجود');
      if (!this.canEdit(user, this.retPerm(r))) throw new Error('مش معاك صلاحية تلغي المرتجع ده');
      const inv = this.invoice(r.invoiceId);
      let ex = r.exchangeInvoiceId ? this.invoice(r.exchangeInvoiceId) : null;
      if (ex && ex.status === 'ok' && this.hasReturns(ex)) throw new Error('فاتورة التبديل عليها مرتجع، الغي المرتجع ده الأول');
      this._lockGuard(r);
      box = this._box(r, r.refund - (ex && ex.status === 'ok' ? ex.total : 0), box);
      (this._tids = this._tids || []).push(r.invoiceId || '', r.exchangeInvoiceId || '');
      r.status = 'cancelled'; r.cancelledBy = userId; r.cancelledAt = now();
      r.lines.forEach(l => { if (inv && inv.lines[l.lineIdx]) inv.lines[l.lineIdx].ret = Math.max(0, inv.lines[l.lineIdx].ret - l.qty); const it = this.item(l.itemId); if (it) { it.qty -= l.qty; this.move(r.branchId, it.id, 'return_cancel', -l.qty, r.id, userId, 'إلغاء مرتجع ' + r.no, r.day); } });
      this._revalAt(r.branchId, r.lines.map(l => ({ itemId: l.itemId, cost: l.cost, qty: -l.qty })), r.day, userId, 'إلغاء مرتجع ' + r.no);
      this.cashAdd(r.branchId, box, r.refund, 'return_cancel', r.id, userId, 'إلغاء مرتجع ' + r.no, 0, r.day);
      if (ex && ex.status === 'ok') {
        ex.status = 'cancelled'; ex.cancelledBy = userId; ex.cancelledAt = now(); ex.cancelReason = 'إلغاء التبديل';
        ex.lines.forEach(l => { const it = this.item(l.itemId); if (it) { it.qty += l.qty; this.move(ex.branchId, it.id, 'cancel', l.qty, ex.id, userId, 'إلغاء فاتورة تبديل ' + ex.no, ex.day); } });
        this._revalAt(ex.branchId, ex.lines, ex.day, userId, 'إلغاء فاتورة تبديل ' + ex.no);
        this.cashAdd(ex.branchId, box, -ex.total, 'cancel', ex.id, userId, 'إلغاء فاتورة تبديل ' + ex.no, 0, ex.day);
      }
      if (!oldOp(58)) this.refreshClosings(r.branchId, [r.day], (ex ? 'تبديل ' : 'مرتجع ') + r.no + ' (' + r.refund + ' ج) اتلغى', userId);
      this.log(r.branchId, userId, 'returns', 'cancel', 'إلغاء ' + (ex ? 'تبديل' : 'مرتجع') + ' ' + r.no, { returnId: r.id, title: (ex ? 'تبديل ' : 'مرتجع ') + r.no + ' (فاتورة ' + r.invoiceNo + ')',
        changes: [{ l: 'المبلغ', t: r.refund }, { l: 'القطع', t: r.lines.map(l => l.code + '×' + l.qty).join('، ') + ' اتشالت من المخزن تاني' }].concat(ex ? [{ l: 'فاتورة التبديل', t: 'اتلغت (' + ex.total + ')' }] : []) });
      this.notify(r.branchId, 'returns', user.name + ' لغى ' + (ex ? 'تبديل ' : 'مرتجع ') + r.no, r.id);
      this.changed('return');
    }
    editReturn(id, userId, d) {
      const user = this.user(userId);
      const r = this.db.returns.find(x => x.id === id); if (!r || r.status !== 'ok') throw new Error('مش موجود');
      const RP = this.retPerm(r); if (!this.canEdit(user, RP)) throw new Error('مش معاك صلاحية تعدّل المرتجع ده');
      if (r.exchangeInvoiceId) throw new Error('التبديل مينفعش يتعدل، الغيه واعمله من جديد');
      const inv = this.invoice(r.invoiceId); const changes = [];
      const newQ = {}, newP = {};
      r.lines.forEach((l, i) => { newQ[i] = Math.round(num(d.qtys && d.qtys[i] != null ? d.qtys[i] : l.qty)); newP[i] = r2(d.prices && d.prices[i] != null ? d.prices[i] : l.price); });
      r.lines.forEach((l, i) => { const q = newQ[i]; const line = inv ? inv.lines[l.lineIdx] : null; const maxQ = line ? line.qty - line.ret + l.qty : 9999; if (q < 0 || q > maxQ) throw new Error('العدد غلط في ' + l.code + ' (أقصى ' + maxQ + ')'); if (newP[i] < 0) throw new Error('السعر غلط في ' + l.code);
        if (q !== l.qty) this._colGuard(user, RP, 'qty'); if (newP[i] !== l.price) this._colGuard(user, RP, 'price'); });
      if (!Object.values(newQ).some(q => q > 0)) throw new Error('لو هتخلي كل الأعداد صفر، الغي المرتجع');
      if (d.reason && d.reason !== r.reason) this._colGuard(user, RP, 'reason');
      if (d.byId && d.byId !== r.byId) this._colGuard(user, RP, 'doer');
      if (d.ts && Number(d.ts) !== r.ts) this._colGuard(user, RP, 'date');
      this._lockGuard(r, d.ts);
      const oldRefund = r.refund, day0 = r.day;
      const newRefund = r2(r.lines.reduce((a, l, i) => a + newQ[i] * newP[i], 0));
      const rbox = this._box(r, -(newRefund - oldRefund), d.box);
      this._revalAt(r.branchId, r.lines.map((l, i) => ({ itemId: l.itemId, cost: l.cost, qty: newQ[i] - l.qty })), r.day, userId, 'تعديل مرتجع ' + r.no);
      r.lines.forEach((l, i) => {
        const q = newQ[i]; const dq = q - l.qty;
        if (dq) { if (inv && inv.lines[l.lineIdx]) inv.lines[l.lineIdx].ret += dq; const it = this.item(l.itemId); if (it) { it.qty += dq; this.move(r.branchId, it.id, 'return_edit', dq, r.id, userId, 'تعديل مرتجع ' + r.no, r.day); } changes.push({ l: l.code + ' العدد', f: l.qty, t: q }); l.qty = q; }
        if (newP[i] !== l.price) { changes.push({ l: l.code + ' سعر الحتة', f: l.price, t: newP[i] }); l.price = newP[i]; }
      });
      (this._tids = this._tids || []).push(r.invoiceId || '', r.exchangeInvoiceId || '');
      r.lines = r.lines.filter(l => l.qty > 0);
      r.refund = r2(r.lines.reduce((a, l) => a + l.qty * l.price, 0)); r.net = -r.refund;
      const delta = r2(r.refund - oldRefund);
      if (delta) { this.cashAdd(r.branchId, rbox, -delta, 'return_edit', r.id, userId, 'تعديل مرتجع ' + r.no, 0, r.day); changes.push({ l: 'المبلغ', f: oldRefund, t: r.refund }); }
      if (d.reason && d.reason !== r.reason) { changes.push({ l: 'السبب', f: r.reason, t: d.reason }); r.reason = d.reason; }
      if (d.byId && d.byId !== r.byId && this.user(d.byId)) { changes.push({ l: 'القائم بالمرتجع', f: this.doerName(r.byId), t: this.user(d.byId).name }); r.byId = d.byId; }
      if (d.ts && Number(d.ts) !== r.ts) { const old = r.ts; this._moveTs(r, d.ts); changes.push({ l: 'التاريخ', f: tsLabel(old), t: tsLabel(r.ts) }); }
      if (!changes.length) return r;
      r.mt = now(); this.refreshClosings(r.branchId, [day0, r.day], 'مرتجع ' + r.no + (delta ? ' اتعدل من ' + oldRefund + ' لـ ' + r.refund : ' اتعدل'), userId);
      this.log(r.branchId, userId, 'returns', 'edit', 'تعديل مرتجع ' + r.no, { returnId: r.id, title: 'مرتجع ' + r.no + ' (فاتورة ' + r.invoiceNo + ')', changes });
      this.changed('return'); return r;
    }

    // ================= PURCHASES & ITEMS =================
    _pay(bid, rec, sign, userId, note, ts) {
      Object.keys(rec.paid || {}).forEach(box => { const a = rec.paid[box]; if (a) this.cashAdd(bid, box, sign * a, sign < 0 ? 'purchase' : 'purchase_cancel', rec.id, userId, note, ts); });
    }
    _applyPriceChange(bid, it, l, userId, src, title) {
      const ch = [];
      if (it.cost !== l.cost) { this.addRevalNote(bid, it, it.cost, l.cost, userId, src); ch.push({ l: 'سعر الجملة', f: it.cost, t: l.cost }); const rv = this._lastReval; if (rv && rv.q) ch.push({ l: 'ملاحظة', t: 'كان فيه ' + rv.q + ' قطعة ← ' + (rv.diff >= 0 ? 'زيادة ' : 'نقص ') + Math.abs(rv.diff) + ' ج في قيمة المخزن' }); }
      if (it.price !== l.price) ch.push({ l: 'سعر البيع', f: it.price, t: l.price });
      if (it.final !== l.final) ch.push({ l: 'النهائي', f: it.final, t: l.final });
      if (l.name && l.name !== it.name) ch.push({ l: 'الاسم', f: it.name, t: l.name });
      if (ch.length) this.log(bid, userId, 'stock', 'edit', 'تعديل ' + it.code + ' من ' + src, { itemId: it.id, title: it.code + ' — ' + (l.name || it.name) + ' (' + title + ')', changes: ch, price: true });
      it.cost = l.cost; it.price = l.price; it.final = l.final; if (l.name) it.name = l.name;
    }
    purchaseImages(userId, id, imgs, delIdx) {
      const user = this.user(userId); if (!this.can(user, 'purEdit') && !this.can(user, 'purchase')) throw new Error('مش مسموحلك');
      const x = this.db.purchases.find(r => r.id === id); if (!x) throw new Error('الفاتورة مش موجودة'); x.images = x.images || [];
      if (delIdx != null) x.images.splice(delIdx, 1); else x.images = x.images.concat(imgs || []).slice(0, 10);
      this.log(x.branchId, userId, 'purchases', 'edit', (delIdx != null ? 'مسح صورة من' : 'إرفاق صورة في') + ' فاتورة مشتريات ' + x.no, { purchaseId: x.id, title: 'مشتريات ' + x.no, changes: [{ l: 'صور الفاتورة', t: x.images.length + ' صورة' }] });
      this.changed('purchase');
    }
    createPurchase(p) {
      const user = this.user(p.userId); if (!this.can(user, 'purchase')) throw new Error('مش مسموحلك تعمل مشتريات');
      const br = this.branch(p.branchId);
      // before the branch's first sale, a new code may come in with a negative count (as it was in the old sheet)
      const opening = !this._hasSales(br.id);
      const lines = [];
      for (const l of p.lines || []) {
        const code = normCode(l.code); if (!code) throw new Error('فيه سطر من غير كود');
        const qty = Math.round(num(l.qty));
        if (qty === 0 || (qty < 0 && !(opening && !this.itemByCode(br.id, code)))) throw new Error('العدد غلط في ' + code);
        const cost = r2(l.cost), price = r2(l.price), final = r2(l.final);
        if (cost <= 0 || price <= 0 || final <= 0) throw new Error('اكتب كل الأسعار للكود ' + code);
        if (final > price) throw new Error('السعر النهائي أكبر من سعر البيع في ' + code);
        const kind = l.kind || (this.itemByCode(br.id, code) ? 'old' : 'new');
        if (kind === 'old' && !this.itemByCode(br.id, code)) throw new Error('الكود ' + code + ' مش موجود. لو صنف جديد اختار "جديد"');
        if (kind === 'new' && this.itemByCode(br.id, code)) throw new Error('الكود ' + code + ' موجود قبل كده. اختار "قديم" أو غيّر الكود');
        lines.push({ kind, code, name: String(l.name || '').trim(), catId: l.catId || '', qty, cost, price, final, supplier: String(l.supplier || p.supplier || '').trim() });
      }
      if (!lines.length) throw new Error('الفاتورة فاضية');
      const seen = {}; lines.forEach(l => { if (seen[l.code]) throw new Error('الكود ' + l.code + ' متكرر في الفاتورة'); seen[l.code] = 1; });
      lines.forEach(l => { if (l.kind === 'new' && !l.name) throw new Error('اكتب اسم الصنف الجديد ' + l.code); });
      const total = r2(lines.reduce((s, l) => s + l.qty * l.cost, 0));
      const main = p.source === 'drawer' ? 'drawer' : 'safe', other = main === 'safe' ? 'drawer' : 'safe';
      const otherAmt = Math.min(total, Math.max(0, r2(p.other)));
      const ts = now(); br.seq.purchase += 1;
      const sups = [...new Set(lines.map(l => l.supplier).filter(Boolean))];
      const rec = { id: uid(), branchId: br.id, no: br.seq.purchase, ts, day: this.bizDay(br.id, ts), userId: user.id, doerId: (p.doerId && this.user(p.doerId)) ? p.doerId : user.id, kind: 'buy',
        supplier: sups.length === 1 ? sups[0] : (sups.length ? 'أكتر من تاجر' : ''), images: (p.images || []).slice(0, 10), source: main, paid: { [main]: r2(total - otherAmt), [other]: otherAmt }, lines: [], total, status: 'ok' };
      for (const l of lines) {
        let it = this.itemByCode(br.id, l.code);
        const prev = it && !oldOp(58) ? { cost: it.cost, price: it.price, final: it.final, name: it.name } : null;
        if (it) { this._applyPriceChange(br.id, it, l, user.id, 'فاتورة مشتريات ' + rec.no, 'مشتريات ' + rec.no); it.qty += l.qty; }
        else {
          const cat = l.catId ? this.cat(l.catId) : this.catForCode(l.code, br.id);
          it = { id: uid(), branchId: br.id, code: l.code, name: l.name, catId: cat ? cat.id : '', cost: l.cost, price: l.price, final: l.final, qty: l.qty, createdAt: ts, active: true };
          this.db.items.push(it); this.itemById.set(it.id, it);
        }
        l.supplier && !this.db.suppliers.some(t => t.name === l.supplier) && this.db.suppliers.push({ id: uid(), name: l.supplier, active: true });
        this.move(br.id, it.id, 'purchase', l.qty, rec.id, user.id, 'مشتريات ' + rec.no + (l.supplier ? ' — ' + l.supplier : ''));
        rec.lines.push({ itemId: it.id, code: it.code, name: it.name, qty: l.qty, cost: l.cost, price: l.price, final: l.final, supplier: l.supplier, isNew: l.kind === 'new' }); if (prev) rec.lines[rec.lines.length - 1].prev = prev;
      }
      this.stamp(rec); this.db.purchases.push(rec);
      this._pay(br.id, rec, -1, user.id, 'مشتريات ' + rec.no, ts); this._late(rec, -num(rec.paid.drawer), 'فاتورة مشتريات ' + rec.no);
      this.log(br.id, user.id, 'purchases', 'add', 'فاتورة مشتريات رقم ' + rec.no + (rec.supplier ? ' من ' + rec.supplier : '') + ' بإجمالي ' + rec.total, { purchaseId: rec.id });
      this.changed('purchase');
      return rec;
    }
    // the newest purchase invoice of a code (its prices are changed only from there)
    lastPurchase(itemId) {
      const find = () => { let x = null; for (const p of this.db.purchases) if (p.status === 'ok' && (p.kind || 'buy') === 'buy' && (!x || p.ts >= x.ts) && p.lines.some(l => l.itemId === itemId)) x = p; return x; };
      const x = find(), C = this.old(), y = C && C.items[itemId]; if (!y || !y[7] || (x && x.ts >= y[7])) return x;
      this.needOld(new Date(idTime(y[8]) + 2 * 3600000).toISOString().slice(0, 7)); return find();
    }
    // a cancelled purchase takes its prices with it: the code goes back to what it was before
    _undoPrices(rec, userId) {
      this.needOld('');
      const PK = ['cost', 'price', 'final', 'name'];
      rec.lines.forEach(l => {
        const it = this.item(l.itemId); if (!it) return;
        if (l.isNew && !this.db.moves.some(m => m.itemId === it.id && m.ref !== rec.id)) { it.active = false; return; } // it came only with this invoice
        const L = this.db.purchases.filter(p => p !== rec && p.branchId === rec.branchId && p.status === 'ok' && (p.kind || 'buy') === 'buy').sort((a, b) => a.ts - b.ts).map(p => ({ ts: p.ts, l: p.lines.find(x => x.itemId === it.id) })).filter(x => x.l);
        const next = L.find(x => x.ts > rec.ts), before = L.filter(x => x.ts <= rec.ts).pop();
        const prev = l.prev || (before && !l.isNew ? { cost: before.l.cost, price: before.l.price, final: before.l.final, name: before.l.name } : null);
        if (next) { if (prev && next.l.prev) { const np = this.db.purchases.find(p => p.lines.includes(next.l)); if (np) (this._tids = this._tids || []).push(np.id); } if (prev && next.l.prev) PK.forEach(k => { if (next.l.prev[k] === l[k]) next.l.prev[k] = prev[k]; }); return; }
        if (!prev) return;
        const to = {}; PK.forEach(k => { to[k] = it[k] === l[k] ? prev[k] : it[k]; }); // changed by hand after it: stays
        if (to.final > to.price) to.final = to.price; if (!PK.some(k => to[k] !== it[k])) return;
        const n0 = this.db.notes.length; this._applyPriceChange(rec.branchId, it, to, userId, 'إلغاء مشتريات ' + rec.no, 'إلغاء مشتريات ' + rec.no); this.db.notes.slice(n0).forEach(n => { n.day = rec.day; });
      });
    }
    cancelPurchase(id, userId, box) {
      const user = this.user(userId); if (!this.canEdit(user, 'purEdit')) throw new Error('مش معاك صلاحية تعدّل المشتريات');
      const rec = this.db.purchases.find(x => x.id === id); if (!rec || rec.status !== 'ok') throw new Error('مش موجودة');
      if (rec.kind !== 'buy') throw new Error('التحويل مينفعش يتلغي من هنا');
      if (!rec.paid) rec.paid = { [rec.source || 'safe']: rec.total };
      this._lockGuard(rec); const isNow = !oldOp(58) && !this._past(rec);
      if (!isNow) box = this._box(rec, rec.total, box, (rec.paid.safe || 0) > 0);
      rec.status = 'cancelled'; rec.mt = now();
      rec.lines.forEach(l => { const it = this.item(l.itemId); if (it) { it.qty -= l.qty; this.move(rec.branchId, it.id, 'purchase_cancel', -l.qty, rec.id, userId, 'إلغاء مشتريات ' + rec.no, rec.day); } });
      // same day: every box takes back what it paid
      if (isNow) ['safe', 'drawer'].forEach(b => this.cashAdd(rec.branchId, b, num(rec.paid[b]), 'purchase_cancel', rec.id, userId, 'إلغاء مشتريات ' + rec.no));
      else this.cashAdd(rec.branchId, box, rec.total, 'purchase_cancel', rec.id, userId, 'إلغاء مشتريات ' + rec.no, 0, rec.day);
      if (!oldOp(58)) { this._undoPrices(rec, userId); this.refreshClosings(rec.branchId, [rec.day], 'فاتورة مشتريات ' + rec.no + ' اتلغت', userId); }
      this.log(rec.branchId, userId, 'purchases', 'cancel', 'إلغاء فاتورة مشتريات رقم ' + rec.no + ' (' + rec.total + ')', { purchaseId: rec.id, title: 'مشتريات ' + rec.no + (rec.supplier ? ' — ' + rec.supplier : ''), changes: [{ l: 'الإجمالي', t: rec.total }, { l: 'الكمية', t: 'اتشالت من المخزن' }].concat(oldOp(58) ? [] : [{ l: 'الأسعار', t: 'رجعت زي ما كانت قبلها' }]) });
      this.changed('purchase');
    }
    editPurchase(id, userId, d) {
      const user = this.user(userId); if (!this.canEdit(user, 'purEdit')) throw new Error('مش معاك صلاحية تعدّل المشتريات');
      const rec = this.db.purchases.find(x => x.id === id); if (!rec || rec.status !== 'ok') throw new Error('مش موجودة');
      if (rec.kind !== 'buy') throw new Error('التحويل مينفعش يتعدل من هنا');
      const G = c => this._colGuard(user, 'purEdit', c);
      const changes = []; const L = d.lines || [];
      if (!rec.paid) rec.paid = { [rec.source || 'safe']: rec.total };
      const newTot = r2(rec.lines.reduce((a, l, i) => { const n = L[i] || {}; return a + (n.qty != null ? Math.round(num(n.qty)) : l.qty) * (n.cost != null ? r2(n.cost) : l.cost); }, 0));
      rec.lines.forEach((l, i) => {
        const n = L[i] || {}; const v = k => n[k] != null ? r2(n[k]) : l[k]; const q = n.qty != null ? Math.round(num(n.qty)) : l.qty; if (q < 0) throw new Error('العدد غلط في ' + l.code);
        if (q !== l.qty) G('qty'); if (n.name != null && String(n.name).trim() !== l.name) G('name'); if (n.supplier != null && String(n.supplier).trim() !== (l.supplier || '')) G('supplier');
        if (['cost', 'price', 'final'].some(k => v(k) !== l[k])) G('prices');
        if (!oldOp(58) && ['cost', 'price', 'final'].some(k => v(k) !== l[k])) { const lp = this.lastPurchase(l.itemId); if (lp && lp !== rec) throw new Error('سعر ' + l.code + ' بيتعدل من أحدث فاتورة مشتريات ليه بس (رقم ' + lp.no + ')'); }
        if (v('cost') <= 0 || v('price') <= 0 || v('final') <= 0) throw new Error('اكتب كل الأسعار للكود ' + l.code);
        if (v('final') > v('price')) throw new Error('السعر النهائي أكبر من سعر البيع في ' + l.code);
      });
      if (d.doerId && d.doerId !== rec.doerId) G('doer');
      if (d.ts && Number(d.ts) !== rec.ts) G('date');
      this._lockGuard(rec, d.ts); const day0 = rec.day;
      const pbox = !oldOp(58) && !this._past(rec) && !(rec.paid.safe > 0 && rec.paid.drawer > 0) ? (rec.paid.drawer > 0 ? 'drawer' : 'safe') : this._box(rec, -(newTot - rec.total), d.box, (rec.paid.safe || 0) > 0);
      rec.lines.forEach((l, i) => {
        const n = L[i] || {};
        const q = n.qty != null ? Math.round(num(n.qty)) : l.qty; if (q < 0) throw new Error('العدد غلط في ' + l.code);
        const nm = n.name != null ? String(n.name).trim() : l.name, sup = n.supplier != null ? String(n.supplier).trim() : (l.supplier || '');
        const cost = n.cost != null ? r2(n.cost) : l.cost, price = n.price != null ? r2(n.price) : l.price, final = n.final != null ? r2(n.final) : l.final;
        if (q !== l.qty) G('qty'); if (nm !== l.name) G('name'); if (sup !== (l.supplier || '')) G('supplier'); if (cost !== l.cost || price !== l.price || final !== l.final) G('prices');
        if (cost <= 0 || price <= 0 || final <= 0) throw new Error('اكتب كل الأسعار للكود ' + l.code);
        if (final > price) throw new Error('السعر النهائي أكبر من سعر البيع في ' + l.code);
        const it = this.item(l.itemId);
        const dq = q - l.qty;
        if (dq) { if (it) { it.qty += dq; this.move(rec.branchId, it.id, 'purchase_edit', dq, rec.id, userId, 'تعديل مشتريات ' + rec.no, rec.day); } changes.push({ l: l.code + ' العدد', f: l.qty, t: q }); l.qty = q; }
        if (nm !== l.name) { changes.push({ l: l.code + ' الاسم', f: l.name, t: nm }); l.name = nm; if (it) it.name = nm; }
        if (sup !== (l.supplier || '')) { changes.push({ l: l.code + ' التاجر', f: l.supplier || '—', t: sup || '—' }); l.supplier = sup; }
        if (cost !== l.cost || price !== l.price || final !== l.final) {
          [['cost', 'الجملة', cost], ['price', 'البيع', price], ['final', 'النهائي', final]].forEach(([k, lb, v]) => { if (l[k] !== v) changes.push({ l: l.code + ' ' + lb, f: l[k], t: v }); });
          // only what was changed here goes to the code (a price typed by hand later stays)
          const T = { cost, price, final }; if (it && !oldOp(58)) { ['cost', 'price', 'final'].forEach(k => { if (l[k] === T[k]) T[k] = it[k]; }); if (T.final > T.price) { T.price = price; T.final = final; } }
          l.cost = cost; l.price = price; l.final = final;
          if (it) this._applyPriceChange(rec.branchId, it, T, userId, 'تعديل مشتريات ' + rec.no, 'تعديل مشتريات ' + rec.no);
        }
      });
      if (d.doerId && d.doerId !== rec.doerId) { G('doer'); changes.push({ l: 'القائم بالعملية', f: this.doerName(rec.doerId), t: this.doerName(d.doerId) }); rec.doerId = d.doerId; }
      const sups = [...new Set(rec.lines.map(l => l.supplier).filter(Boolean))]; rec.supplier = sups.length === 1 ? sups[0] : (sups.length ? 'أكتر من تاجر' : '');
      const old = rec.total; rec.total = r2(rec.lines.reduce((s, l) => s + l.qty * l.cost, 0));
      if (old !== rec.total) { const diff = r2(rec.total - old); rec.paid[pbox] = r2((rec.paid[pbox] || 0) + diff); this.cashAdd(rec.branchId, pbox, -diff, 'purchase_edit', rec.id, userId, 'تعديل مشتريات ' + rec.no, 0, rec.day); changes.push({ l: 'الإجمالي', f: old, t: rec.total }); }
      if (d.ts && Number(d.ts) !== rec.ts) { G('date'); const o = rec.ts; this._moveTs(rec, d.ts); changes.push({ l: 'التاريخ', f: tsLabel(o), t: tsLabel(rec.ts) }); }
      if (!changes.length) return rec;
      rec.mt = now(); if (!oldOp(58)) this.refreshClosings(rec.branchId, [day0, rec.day], 'فاتورة مشتريات ' + rec.no + ' اتعدلت', userId);
      this.log(rec.branchId, userId, 'purchases', 'edit', 'تعديل مشتريات ' + rec.no, { purchaseId: rec.id, title: 'مشتريات ' + rec.no + (rec.supplier ? ' — ' + rec.supplier : ''), changes });
      this.changed('purchase'); return rec;
    }
    addRevalNote(bid, it, oldCost, newCost, userId, src) {
      const q = oldOp(66) ? Math.max(it.qty, 0) : it.qty;
      const diff = r2((newCost - oldCost) * q);
      this.db.notes.push({ id: uid(), branchId: bid, ts: now(), day: this.today(bid), itemId: it.id, code: it.code, name: it.name, qty: q, oldCost, newCost, diff, userId, src: src || '' });
      this._lastReval = { q, diff };
    }
    saveItem(userId, bid, data) {
      const user = this.user(userId); if (!this.can(user, 'items')) throw new Error('مش مسموحلك تعدل الأصناف');
      const code = normCode(data.code); if (!code) throw new Error('اكتب الكود');
      const name = String(data.name || '').trim(); if (!name) throw new Error('اكتب اسم الصنف');
      const cost = r2(data.cost), price = r2(data.price), final = r2(data.final);
      if (price <= 0 || final <= 0) throw new Error('اكتب سعر البيع والسعر النهائي');
      if (final > price) throw new Error('السعر النهائي أكبر من سعر البيع');
      const dup = this.itemByCode(bid, code);
      let it = data.id ? this.item(data.id) : null;
      if (dup && (!it || dup.id !== it.id)) throw new Error('الكود ' + code + ' موجود قبل كده');
      if (it) { const G = c => this._colGuard(user, 'items', c); if (it.code !== code) G('code'); if (it.name !== name) G('name'); if (data.catId !== undefined && data.catId !== it.catId) G('cat'); if (it.price !== price || it.final !== final) G('prices'); if (it.cost !== cost) G('cost'); }
      if (!it) {
        const q = Math.round(num(data.qty));
        const cat = data.catId ? this.cat(data.catId) : this.catForCode(code, bid);
        it = { id: uid(), branchId: bid, code, name, catId: cat ? cat.id : '', cost, price, final, qty: q, createdAt: now(), active: true };
        this.db.items.push(it); this.itemById.set(it.id, it);
        if (q) this.move(bid, it.id, 'adjust', q, '', userId, 'رصيد أول المدة');
        this.log(bid, userId, 'stock', 'add', 'إضافة صنف ' + code + ' — ' + name + (q ? ' (' + q + ' قطعة)' : ''));
      } else {
        const changes = [];
        if (it.code !== code) changes.push({ l: 'الكود', f: it.code, t: code });
        if (it.name !== name) changes.push({ l: 'الاسم', f: it.name, t: name });
        if (it.price !== price) changes.push({ l: 'سعر البيع', f: it.price, t: price });
        if (it.final !== final) changes.push({ l: 'النهائي', f: it.final, t: final });
        if (data.catId !== undefined && it.catId !== data.catId) changes.push({ l: 'القسم', f: (this.cat(it.catId) || {}).name || '—', t: (this.cat(data.catId) || {}).name || '—' });
        if (it.cost !== cost) { if (!this.can(user, 'viewCost')) throw new Error('مش مسموحلك تعدل سعر الجملة'); this.addRevalNote(bid, it, it.cost, cost, userId, 'تعديل يدوي'); changes.push({ l: 'سعر الجملة', f: it.cost, t: cost }); const rv = this._lastReval; if (rv && rv.q) changes.push({ l: 'ملاحظة', t: 'كان فيه ' + rv.q + ' قطعة ← ' + (rv.diff >= 0 ? 'زيادة ' : 'نقص ') + Math.abs(rv.diff) + ' ج في قيمة المخزن' }); }
        it.code = code; it.name = name; it.price = price; it.final = final; it.cost = cost;
        if (data.catId !== undefined) it.catId = data.catId;
        if (changes.length) this.log(bid, userId, 'stock', 'edit', 'تعديل صنف ' + code, { itemId: it.id, title: code + ' — ' + name, changes, price: changes.some(c => /سعر|النهائي/.test(c.l)) });
      }
      this.changed('items'); return it;
    }
    deleteItem(userId, id) {
      const it = this.item(id); const user = this.user(userId);
      if (!this.can(user, 'items')) throw new Error('مش مسموح');
      if (it.qty !== 0) throw new Error('مينفعش تمسح صنف فيه كمية. اعمل تسوية الأول');
      it.active = false; this.log(it.branchId, userId, 'stock', 'delete', 'حذف صنف ' + it.code + ' — ' + it.name); this.changed('items');
    }
    adjustStock(userId, itemId, delta, reason, note) {
      const user = this.user(userId); if (!this.can(user, 'adjust')) throw new Error('مش مسموحلك تعمل تسوية');
      const it = this.item(itemId); delta = Math.round(num(delta)); if (!delta) throw new Error('اكتب العدد');
      it.qty += delta; this.move(it.branchId, it.id, 'adjust', delta, '', userId, reason + (note ? ' — ' + note : ''));
      this.log(it.branchId, userId, 'stock', 'adjust', 'تسوية ' + it.code + ': ' + (delta > 0 ? '+' : '') + delta + ' (' + reason + ')' + (note ? ' ' + note : ''), { itemId: it.id, title: it.code + ' — ' + it.name, changes: [{ l: 'العدد', f: it.qty - delta, t: it.qty }, { l: 'السبب', t: reason + (note ? ' — ' + note : '') }] });
      if (delta < 0) this.notify(it.branchId, 'stock', 'تسوية ' + reason + ': ' + it.code + ' ' + delta + ' قطعة — ' + user.name, it.id);
      this.changed('items');
    }
    // ================= COUNT (جرد) =================
    // pieces and wholesale value of every category
    stockByCat(bid) { const o = {}; this.items(bid).forEach(i => { const k = i.catId || ''; const x = o[k] || (o[k] = { n: (this.cat(i.catId) || {}).name || 'بدون قسم', p: 0, v: 0 }); x.p += i.qty; x.v += i.qty * i.cost; }); Object.values(o).forEach(x => { x.v = r2(x.v); }); return o; }
    stockTotals(bid) {
      let pieces = 0, value = 0;
      for (const i of this.db.items) if (i.branchId === bid && i.active !== false) { pieces += i.qty; value += i.qty * i.cost; }
      const cash = r2(this.balance(bid, 'drawer') + this.balance(bid, 'safe'));
      return { pieces, value: r2(value), cash, capital: r2(value + cash) };
    }
    openCount(bid) { return this.db.counts.find(c => c.branchId === bid && c.status === 'open') || null; }
    setCountDoer(countId, doerId) { const c = this.db.counts.find(x => x.id === countId); if (c && this.user(doerId)) { c.doerId = doerId; c.mt = now(); this.changed('count'); } }
    startCount(userId, bid) {
      const user = this.user(userId); if (!this.can(user, 'count')) throw new Error('مش مسموحلك تعمل جرد');
      const ex = this.openCount(bid); if (ex) return ex;
      const br = this.branch(bid); br.seq.count = (br.seq.count || 0) + 1;
      const ts = now();
      const rec = this.stamp({ id: uid(), branchId: bid, no: br.seq.count, ts, day: this.bizDay(bid, ts), userId, status: 'open', entries: {}, lines: [], changes: [] });
      this.db.counts.push(rec);
      this.log(bid, userId, 'stock', 'count', 'بداية جرد رقم ' + rec.no, { countId: rec.id, title: 'جرد رقم ' + rec.no, changes: [{ l: 'الحالة', t: 'بدأ' }] });
      this.changed('count'); return rec;
    }
    setCountEntry(countId, itemId, value) {
      const c = this.db.counts.find(x => x.id === countId); if (!c || c.status !== 'open') return;
      const v = String(value == null ? '' : value).trim();
      if (v === '') delete c.entries[itemId]; else c.entries[itemId] = Math.max(0, Math.round(num(v)));
      // what the program had at the moment of counting: pieces sold after it are not a difference
      if (!oldOp(58)) { const it = this.item(itemId); c.at = c.at || {}; if (v === '' || !it) delete c.at[itemId]; else c.at[itemId] = it.qty; }
      c.mt = now(); this.changed('count');
    }
    cancelCount(userId, countId) {
      const c = this.db.counts.find(x => x.id === countId); if (!c || c.status !== 'open') throw new Error('الجرد ده مش مفتوح');
      const user = this.user(userId); if (!this.can(user, 'count')) throw new Error('مش مسموح');
      c.status = 'cancelled'; c.mt = now();
      this.log(c.branchId, userId, 'stock', 'count', 'إلغاء جرد رقم ' + c.no, { countId: c.id, title: 'جرد رقم ' + c.no, changes: [{ l: 'الحالة', t: 'اتلغى' }] });
      this.changed('count');
    }
    finishCount(userId, countId) {
      const user = this.user(userId); if (!this.can(user, 'count')) throw new Error('مش مسموحلك تعمل جرد');
      const c = this.db.counts.find(x => x.id === countId); if (!c || c.status !== 'open') throw new Error('الجرد ده مش مفتوح');
      const ids = Object.keys(c.entries || {}); if (!ids.length) throw new Error('مكتبتش أي عدد');
      c.lines = ids.map(id => { const it = this.item(id); return it ? { itemId: it.id, code: it.code, name: it.name, cost: it.cost, sys: c.at && c.at[id] != null ? c.at[id] : it.qty, counted: c.entries[id] } : null; }).filter(Boolean)
        .sort((a, b) => this.itemSort(this.item(a.itemId) || a, this.item(b.itemId) || b));
      c.status = 'done'; c.doneAt = now(); c.doneBy = userId; c.doneDay = this.today(c.branchId); c.mt = now();
      const off = c.lines.filter(l => l.counted !== l.sys);
      this.log(c.branchId, userId, 'stock', 'count', 'انتهاء جرد رقم ' + c.no, { countId: c.id, title: 'جرد رقم ' + c.no, changes: [{ l: 'الحالة', t: 'تم انتهاء الجرد' }, { l: 'اتعدّ', t: c.lines.length + ' كود' }, { l: 'فيه فرق', t: off.length + ' كود' }] });
      this.changed('count'); return c;
    }
    approveCount(userId, countId) {
      const user = this.user(userId); if (!this.can(user, 'countApprove')) throw new Error('مش معاك صلاحية تعتمد الجرد');
      const c = this.db.counts.find(x => x.id === countId); if (!c || c.status !== 'done') throw new Error('الجرد لازم يكون منتهي الأول');
      this._applyCount(c, userId); this.changed('count'); return c;
    }
    itemCount(userId, itemId, counted, doerId) {
      const user = this.user(userId); if (!this.can(user, 'adjust')) throw new Error('مش مسموحلك تعمل جرد صنف');
      const it = this.item(itemId); if (!it) throw new Error('الصنف مش موجود');
      const v = String(counted == null ? '' : counted).trim(); if (v === '') throw new Error('اكتب العدد اللي على الرف');
      const n = Math.max(0, Math.round(num(v)));
      const br = this.branch(it.branchId); br.seq.count = (br.seq.count || 0) + 1; const ts = now();
      const c = this.stamp({ id: uid(), branchId: it.branchId, no: br.seq.count, ts, day: this.bizDay(it.branchId, ts), userId, doerId: doerId || userId, single: true, status: 'done', entries: {}, doneAt: ts, doneBy: userId, doneDay: this.today(it.branchId),
        lines: [{ itemId: it.id, code: it.code, name: it.name, cost: it.cost, sys: it.qty, counted: n }], changes: [] });
      this.db.counts.push(c);
      this._applyCount(c, userId); this.changed('count'); return c;
    }
    _applyCount(c, userId) {
      const bid = c.branchId; const before = this.stockTotals(bid); const cats0 = oldOp(59) ? null : this.stockByCat(bid); const changes = [];
      c.lines.forEach(l => {
        const d = l.counted - l.sys; if (!d) return;
        const it = this.item(l.itemId); if (!it) return;
        const from = it.qty; it.qty += d;
        this.move(bid, it.id, 'count', d, c.id, userId, 'اعتماد جرد ' + c.no);
        changes.push({ itemId: it.id, code: it.code, name: it.name, from, to: it.qty, diff: d, value: r2(d * it.cost) });
      });
      const after = this.stockTotals(bid); if (cats0) { before.cats = cats0; after.cats = this.stockByCat(bid); }
      c.status = 'approved'; c.approvedAt = now(); c.approvedBy = userId; c.apDay = this.today(bid); c.summary = { before, after }; c.changes = changes; c.mt = now();
      this.log(bid, userId, 'stock', 'count', (c.single ? 'جرد صنف ' + (c.lines[0] || {}).code : 'اعتماد جرد رقم ' + c.no), { countId: c.id, title: c.single ? 'جرد صنف (رقم ' + c.no + ')' : 'اعتماد جرد رقم ' + c.no,
        changes: changes.map(x => ({ l: x.code + ' العدد', f: x.from, t: x.to })).concat([{ l: 'القطع', f: before.pieces, t: after.pieces }, { l: 'قيمة البضاعة', f: before.value, t: after.value }]) });
    }
    countVerdict(c) {
      if (!c || !c.summary) return null;
      const dp = c.summary.after.pieces - c.summary.before.pieces, dv = r2(c.summary.after.value - c.summary.before.value);
      if (!c.changes.length) return { k: 'ok', dp, dv };
      if (!dp) return { k: 'mix', dp, dv };
      return { k: dp < 0 ? 'short' : 'extra', dp, dv };
    }

    // o: { mode:'old'|'new', code, cost, price, final, doerId }
    transfer(userId, fromId, toId, itemId, qty, o) {
      const user = this.user(userId); if (!this.can(user, 'transfer')) throw new Error('مش مسموحلك تحوّل بضاعة');
      o = o || {};
      const it = this.item(itemId); qty = Math.round(num(qty));
      if (!it || it.branchId !== fromId) throw new Error('الصنف مش موجود');
      if (fromId === toId || !this.branch(toId)) throw new Error('اختار الفرع التاني');
      if (qty <= 0) throw new Error('اكتب العدد'); if (qty > it.qty) throw new Error('الكمية المتاحة ' + it.qty + ' بس');
      const code = normCode(o.code || it.code); if (!code) throw new Error('اكتب الكود');
      const from = this.branch(fromId), to = this.branch(toId);
      let dest = this.itemByCode(toId, code);
      const mode = o.mode || (dest ? 'old' : 'new');
      if (mode === 'old' && !dest) throw new Error('الكود ' + code + ' مش موجود في ' + to.name);
      if (mode === 'new' && dest) throw new Error('الكود ' + code + ' موجود في ' + to.name + ' لصنف تاني: ' + dest.name);
      const ts = now(), ref = uid();
      if (mode === 'new') {
        const cost = r2(o.cost != null ? o.cost : it.cost), price = r2(o.price != null ? o.price : it.price), final = r2(o.final != null ? o.final : it.final);
        if (cost <= 0 || price <= 0 || final <= 0) throw new Error('اكتب كل الأسعار'); if (final > price) throw new Error('السعر النهائي أكبر من سعر البيع');
        const cat = this._destCat(it.catId, toId, code);
        dest = { id: uid(), branchId: toId, code, name: it.name, catId: cat, cost, price, final, qty: 0, createdAt: ts, active: true };
        this.db.items.push(dest); this.itemById.set(dest.id, dest);
      } else if (it.cost > dest.cost) {
        this.addRevalNote(toId, dest, dest.cost, it.cost, userId, 'تحويل من ' + from.name); dest.cost = it.cost;
      }
      it.qty -= qty; dest.qty += qty;
      this.move(fromId, it.id, 'transfer_out', -qty, ref, userId, 'تحويل لـ ' + to.name);
      this.move(toId, dest.id, 'transfer_in', qty, ref, userId, 'تحويل من ' + from.name);
      const doerId = (o.doerId && this.user(o.doerId)) ? o.doerId : userId;
      const mk = (br, kind, item, q, sup) => { br.seq.purchase += 1; const r = this.stamp({ id: uid(), branchId: br.id, no: br.seq.purchase, ts, day: this.bizDay(br.id, ts), userId, doerId, kind, ref, supplier: sup, source: '', paid: {}, total: 0, status: 'ok',
        lines: [{ itemId: item.id, code: item.code, name: item.name, qty: q, cost: item.cost, price: item.price, final: item.final, supplier: sup }] }); this.db.purchases.push(r); return r; };
      mk(from, 'transfer_out', it, -qty, to.name); mk(to, 'transfer_in', dest, qty, from.name);
      this.log(fromId, userId, 'stock', 'transfer', 'تحويل ' + qty + ' قطعة ' + it.code + ' لـ ' + to.name, { itemId: it.id, title: it.code + ' — ' + it.name, changes: [{ l: 'تحويل لـ ' + to.name, t: qty + ' قطعة' }, { l: 'العدد', f: it.qty + qty, t: it.qty }] });
      this.log(toId, userId, 'stock', 'transfer', 'استلام ' + qty + ' قطعة ' + code + ' من ' + from.name, { itemId: dest.id, title: dest.code + ' — ' + dest.name, changes: [{ l: 'استلام من ' + from.name, t: qty + ' قطعة' }, { l: 'العدد', f: dest.qty - qty, t: dest.qty }] });
      this.changed('items'); return dest;
    }
    itemSummary(itemId) {
      const C = this.old(), y = (C && C.items[itemId]) || [0, 0, 0, 0, 0], K = ['bought', 'out', 'sold', 'ret', 'count'], S = {}; K.forEach((k, i) => { S[k] = y[i]; });
      this.db.moves.forEach(m => { if (m.itemId !== itemId) return; const k = moveKind(m.type); S[K[k]] += k === 1 || k === 2 ? -m.qty : m.qty; });
      return S;
    }

    // ================= EXPENSES & CASH =================
    allowedExpenseCats(user, bid) {
      return this.db.expenseCats.filter(c => c.branchId === bid && c.active !== false);
    }
    reviveExpenseCat(userId, id) { const c = this.db.expenseCats.find(x => x.id === id); if (!c) return null; c.active = true; this.log(c.branchId, userId, 'expenses', 'edit', 'رجوع بند ' + c.name, { title: 'بنود المصاريف', changes: [{ l: 'رجع تاني', t: c.name }] }); this.changed('expenses'); return c; }
    reviveSupplier(id) { const t = this.db.suppliers.find(x => x.id === id); if (t) { t.active = true; this.changed('suppliers'); } return t; }
    // a new expense item, in this branch or in every branch
    saveExpenseCatAll(userId, bid, name) {
      const c = this.saveExpenseCat(userId, bid, { name });
      this.db.branches.forEach(b => { if (b.id === bid) return; const ex = this.db.expenseCats.find(x => x.branchId === b.id && x.name === c.name && (x.type || 'normal') === 'normal'); if (ex) ex.active = true; else this.db.expenseCats.push({ id: uid(), branchId: b.id, name: c.name, type: 'normal', active: true }); });
      this.changed('expenses'); return c;
    }
    saveExpenseCat(userId, bid, data) {
      const user = this.user(userId); if (!this.can(user, 'expCats')) throw new Error('مش مسموحلك تعدّل البنود');
      const name = String(data.name || '').trim(); if (!name) throw new Error('اكتب اسم البند');
      let c = data.id ? this.db.expenseCats.find(x => x.id === data.id) : null;
      if (this.db.expenseCats.some(x => x.branchId === bid && x.name === name && x.active !== false && (!c || x.id !== c.id))) throw new Error('البند موجود قبل كده');
      if (!c) { c = { id: uid(), branchId: bid, active: true }; this.db.expenseCats.push(c); }
      c.name = name; c.type = 'normal';
      this.log(bid, userId, 'expenses', data.id ? 'edit' : 'add', (data.id ? 'تعديل' : 'إضافة') + ' بند مصروف: ' + name, { title: 'بنود المصاريف', changes: [{ l: data.id ? 'تعديل بند' : 'بند جديد', t: name }] });
      this.changed('expenses'); return c;
    }
    addExpense(p) {
      const user = this.user(p.userId); if (!this.can(user, 'expense')) throw new Error('مش مسموحلك تسجل مصروف');
      const cat = this.db.expenseCats.find(c => c.id === p.catId);
      if (!cat || !this.allowedExpenseCats(user, p.branchId).includes(cat)) throw new Error('اختار بند المصروف');
      const amount = r2(p.amount); if (!amount) throw new Error('اكتب المبلغ');
      this.autoClose(p.branchId);
      const box = (p.box === 'safe' && this.can(user, 'expSafe')) ? 'safe' : 'drawer';
      const ts = now();
      const e = { id: uid(), branchId: p.branchId, ts, day: this.bizDay(p.branchId, ts), userId: user.id, doerId: (p.doerId && this.user(p.doerId)) ? p.doerId : user.id, catId: cat.id, catName: cat.name, type: 'normal', amount, box, asset: !!p.asset && this.can(user, 'expAsset'), assetName: String(p.assetName || '').trim(), status: 'ok' };
      this.stamp(e); this.db.expenses.push(e);
      this.cashAdd(p.branchId, box, -amount, 'expense', e.id, user.id, cat.name, ts); this._late(e, box === 'drawer' ? -amount : 0, 'مصروف ' + cat.name + ' (' + amount + ' ج)');
      this.log(p.branchId, user.id, 'expenses', 'add', 'مصروف ' + cat.name + ' بـ ' + amount + (box === 'safe' ? ' (من الخزنة)' : ''), { expenseId: e.id });
      this.changed('expense'); return e;
    }
    cancelExpense(id, userId, box) {
      const user = this.user(userId); if (!this.canEdit(user, 'expEdit')) throw new Error('مش مسموحلك تلغي مصروف');
      const e = this.db.expenses.find(x => x.id === id); if (!e || e.status !== 'ok') throw new Error('مش موجود');
      this._lockGuard(e);
      box = this._box(e, e.amount, box, e.box === 'safe' && (oldOp(58) || 'own'));
      e.status = 'cancelled'; e.cancelledBy = userId;
      this.cashAdd(e.branchId, box, e.amount, 'expense_cancel', e.id, userId, 'إلغاء ' + e.catName, 0, e.day);
      if (!oldOp(58)) this.refreshClosings(e.branchId, [e.day], 'مصروف ' + e.catName + ' (' + e.amount + ' ج) اتلغى', userId);
      this.log(e.branchId, userId, 'expenses', 'cancel', 'إلغاء مصروف ' + e.catName + ' بـ ' + e.amount, { expenseId: e.id, title: e.catName, changes: [{ l: 'التكلفة', t: e.amount }, { l: 'سجّله', t: (this.user(e.userId) || {}).name || '—' }] });
      this.notify(e.branchId, 'expenses', user.name + ' لغى مصروف ' + e.catName + ' بـ ' + e.amount, e.id);
      this.changed('expense');
    }
    editExpense(id, userId, d) {
      const user = this.user(userId); if (!this.canEdit(user, 'expEdit')) throw new Error('مش مسموحلك تعدّل المصاريف');
      const e = this.db.expenses.find(x => x.id === id); if (!e || e.status !== 'ok') throw new Error('مش موجود');
      const G = c => this._colGuard(user, 'expEdit', c);
      const changes = [];
      const na = d.amount != null ? r2(d.amount) : e.amount; if (!na) throw new Error('اكتب التكلفة');
      if (d.catId && d.catId !== e.catId) { G('cat'); if (!this.db.expenseCats.some(x => x.id === d.catId)) throw new Error('البند مش موجود'); }
      if (na !== e.amount) G('amount'); if (d.doerId && d.doerId !== (e.doerId || e.userId)) G('doer');
      if (d.box && d.box !== e.box && !this.can(user, 'expSafe')) throw new Error('مش مسموحلك تختار الخزنة');
      if (d.asset != null && !!d.asset !== !!e.asset) { G('asset'); if (!this.can(user, 'expAsset')) throw new Error('مش مسموحلك'); }
      if (d.assetName != null && String(d.assetName).trim() !== (e.assetName || '')) G('asset');
      if (d.ts && Number(d.ts) !== e.ts) G('date');
      this._lockGuard(e, d.ts); const day0 = e.day;
      const xbox = this._box(e, -(na - e.amount), d.cashBox, e.box === 'safe' && (oldOp(58) || 'own'));
      if (d.catId && d.catId !== e.catId) { G('cat'); const c = this.db.expenseCats.find(x => x.id === d.catId); if (!c) throw new Error('البند مش موجود'); changes.push({ l: 'البند', f: e.catName, t: c.name }); e.catId = c.id; e.catName = c.name; }
      if (d.amount != null) { const a = r2(d.amount); if (!a) throw new Error('اكتب التكلفة'); if (a !== e.amount) { G('amount'); this.cashAdd(e.branchId, xbox, -(a - e.amount), 'expense_edit', e.id, userId, 'تعديل ' + e.catName, 0, e.day); changes.push({ l: 'التكلفة', f: e.amount, t: a }); e.amount = a; } }
      if (d.doerId && d.doerId !== (e.doerId || e.userId)) { G('doer'); changes.push({ l: 'القائم بالعملية', f: this.doerName(e.doerId || e.userId), t: this.doerName(d.doerId) }); e.doerId = d.doerId; }
      if (d.box && d.box !== e.box) { if (!this.can(user, 'expSafe')) throw new Error('مش مسموحلك تختار الخزنة'); if (oldOp(58) || !this._past(e)) this.db.cash.forEach(c => { if (c.ref === e.id && c.box === e.box) c.box = d.box; }); changes.push({ l: 'من', f: e.box === 'safe' ? 'الخزنة' : 'الدرج', t: d.box === 'safe' ? 'الخزنة' : 'الدرج' }); e.box = d.box; }
      if (d.asset != null && !!d.asset !== !!e.asset) { G('asset'); if (!this.can(user, 'expAsset')) throw new Error('مش مسموحلك'); changes.push({ l: 'أصل ثابت', f: e.asset ? 'أيوه' : 'لأ', t: d.asset ? 'أيوه' : 'لأ' }); e.asset = !!d.asset; }
      if (d.assetName != null && String(d.assetName).trim() !== (e.assetName || '')) { G('asset'); changes.push({ l: 'اسم الأصل', f: e.assetName || '—', t: String(d.assetName).trim() || '—' }); e.assetName = String(d.assetName).trim(); }
      if (d.ts && Number(d.ts) !== e.ts) { G('date'); const o = e.ts; this._moveTs(e, d.ts); changes.push({ l: 'التاريخ', f: tsLabel(o), t: tsLabel(e.ts) }); }
      if (!changes.length) return e;
      e.mt = now(); this.refreshClosings(e.branchId, [day0, e.day], 'مصروف ' + e.catName + ' اتعدل' + this._chTxt(changes), userId);
      const cp = cairoParts(e.ts); const hh = cp.h % 12 || 12;
      this.log(e.branchId, userId, 'expenses', 'edit', 'تعديل مصروف ' + e.catName, { expenseId: e.id, title: 'مصروف الساعة ' + hh + ':' + pad(cp.mi) + (cp.h < 12 ? ' ص' : ' م'), changes });
      this.changed('expense'); return e;
    }
    // an expense paid by a branch for another one (a seller's day wage): it leaves this branch as if it was never in it,
    // and goes to the other one with the same item, amount and day
    canMoveExpense(user, e, toId) {
      if (!user || user.role !== 'owner') return 'لأصحاب المحل بس'; if (!e || e.status !== 'ok') return 'المصروف مش موجود';
      const to = this.branch(toId); if (!to || toId === e.branchId) return 'اختار الفرع التاني';
      for (const b of [e.branchId, toId]) { const m = this.lockedBy(b, e.day); if (m) return 'مينفعش يتحوّل: أرباح شهر ' + MN[Number(m.ym.slice(5, 7)) - 1] + ' اتوزعت في ' + this.branch(b).name; }
      const fm = this.firstMonth(toId); if (!fm || e.day.slice(0, 7) < fm.ym) return to.name + ' لسه ما كانش بدأ شغل في الشهر ده';
      return '';
    }
    transferExpense(userId, id, toId) {
      const user = this.user(userId), e = this.db.expenses.find(x => x.id === id); const no = this.canMoveExpense(user, e, toId); if (no) throw new Error(no);
      const from = this.branch(e.branchId), to = this.branch(toId), day = e.day; this.autoClose(from.id); this.autoClose(to.id);
      const c0 = this.db.expenseCats.find(x => x.id === e.catId) || { name: e.catName }, name = c0.name || e.catName;
      let cat = this.db.expenseCats.find(x => x.branchId === toId && x.name === name && (x.type || 'normal') === 'normal'); if (!cat) { cat = { id: uid(), branchId: toId, name, type: 'normal', active: true }; this.db.expenseCats.push(cat); }
      const amt = e.amount, T = this._tids = this._tids || [], bA = e.box === 'safe' || this._past(e) ? 'safe' : 'drawer';
      // out of this branch
      e.status = 'moved'; e.movedTo = toId; e.movedAt = now(); e.movedBy = userId; e.mt = now(); T.push(e.id);
      this.cashAdd(from.id, bA, amt, 'expense_cancel', e.id, userId, 'اتحوّل لـ' + to.name + ' — ' + name, 0, day);
      this.refreshClosings(from.id, [day], 'مصروف ' + name + ' (' + amt + ' ج) اتحوّل لـ' + to.name, userId);
      // into the other one (sent back: the first record comes back with what it says now)
      const back = e.from && this.db.expenses.find(x => x.id === e.from && x.branchId === toId && x.status === 'moved');
      const n = back || { id: uid(), branchId: toId, userId: e.userId, type: 'normal' };
      Object.assign(n, { ts: e.ts, day, doerId: e.doerId || e.userId, catId: cat.id, catName: cat.name, amount: amt, box: e.box, asset: !!e.asset, assetName: e.assetName || '', status: 'ok', mt: now() });
      if (back) { delete n.movedTo; delete n.movedAt; delete n.movedBy; } else { n.from = e.id; n.fromBranch = from.id; }
      if (this._past(n) && !this.db.closings.some(x => x.branchId === toId && x.day === day)) { const sm = this.daySummary(toId, day); this.db.closings.push({ id: uid(), branchId: toId, day, ts: now(), userId: 'auto', byId: '', auto: true, voda: sm.voda, summary: sm, transferred: 0 }); this.db.closings.sort((a, b) => a.day < b.day ? -1 : a.day > b.day ? 1 : 0); }
      if (!back) { this.stamp(n); this.db.expenses.push(n); } else T.push(n.id);
      this.cashAdd(toId, n.box === 'safe' || this._past(n) ? 'safe' : 'drawer', -amt, 'expense', n.id, userId, 'اتحوّل من ' + from.name + ' — ' + name, 0, day);
      this.refreshClosings(toId, [day], 'مصروف ' + name + ' (' + amt + ' ج) اتحوّل من ' + from.name, userId);
      const ch = [{ l: 'المصروف', t: name }, { l: 'المبلغ', t: amt }, { l: 'بتاريخ', t: day }, { l: 'الفرع', f: from.name, t: to.name }];
      this.log(from.id, userId, 'expenses', 'edit', 'تحويل مصروف ' + name + ' (' + amt + ') لـ' + to.name, { expenseId: e.id, title: name, changes: ch });
      this.log(toId, userId, 'expenses', 'edit', 'مصروف ' + name + ' (' + amt + ') اتحوّل من ' + from.name, { expenseId: n.id, title: name, changes: ch });
      this.changed('expense'); return n;
    }
    deleteExpenseCat(userId, id, allBranches) {
      const user = this.user(userId); if (!user || !this.can(user, 'expCats')) throw new Error('مش مسموحلك');
      const c = this.db.expenseCats.find(x => x.id === id); if (!c) return; c.active = false;
      if (allBranches) this.db.expenseCats.forEach(x => { if (x.name === c.name && (x.type || 'normal') === 'normal') x.active = false; });
      this.log(c.branchId, userId, 'expenses', 'delete', 'حذف بند ' + c.name, { title: 'بنود المصاريف', changes: [{ l: 'بند اتمسح', t: c.name }] });
      this.changed('expenses');
    }
    cashOp(userId, bid, kind, amount, note, box, doerId) {
      const user = this.user(userId); if (!this.can(user, 'cashManage')) throw new Error('مش مسموح');
      amount = r2(amount); if (amount <= 0) throw new Error('اكتب المبلغ');
      const labels = { deposit: 'إيداع', withdraw: 'سحب', toSafe: 'تحويل من الدرج للخزنة', toDrawer: 'تحويل من الخزنة للدرج' };
      if (kind === 'deposit') this.cashAdd(bid, box, amount, 'deposit', '', userId, note);
      else if (kind === 'withdraw') this.cashAdd(bid, box, -amount, 'withdraw', '', userId, note);
      else if (kind === 'toSafe') { this.cashAdd(bid, 'drawer', -amount, 'move', '', userId, note); this.cashAdd(bid, 'safe', amount, 'move', '', userId, note); }
      else if (kind === 'toDrawer') { this.cashAdd(bid, 'safe', -amount, 'move', '', userId, note); this.cashAdd(bid, 'drawer', amount, 'move', '', userId, note); }
      else throw new Error('عملية غلط');
      const dz = (doerId && this.user(doerId)) ? doerId : userId; this.db.cash.slice(kind === 'toSafe' || kind === 'toDrawer' ? -2 : -1).forEach(c => { c.doerId = dz; });
      this.log(bid, userId, 'cash', 'add', labels[kind] + ' ' + amount + (kind === 'deposit' || kind === 'withdraw' ? (box === 'safe' ? ' (الخزنة)' : ' (الدرج)') : '') + (note ? ' — ' + note : ''));
      this.changed('cash');
    }

    // ================= DAY SUMMARY & CLOSING =================
    daySummary(bid, day) {
      this.needOld(day);
      const inv = this.db.invoices.filter(i => i.branchId === bid && i.day === day && i.status === 'ok' && !i.own);
      const rets = this.db.returns.filter(r => r.branchId === bid && r.day === day && r.status === 'ok' && !r.own);
      const exps = this.db.expenses.filter(e => e.branchId === bid && e.day === day && e.status === 'ok' && e.box === 'drawer');
      const exSafe = this.db.expenses.filter(e => e.branchId === bid && e.day === day && e.status === 'ok' && e.box !== 'drawer');
      const purs = this.db.purchases.filter(p => p.branchId === bid && p.day === day && p.status === 'ok' && p.paid && p.paid.drawer);
      const s = { day, sales: 0, voda: 0, pieces: 0, excluded: 0, invoices: inv.length, returns: 0, retPieces: 0, expenses: 0, sellers: {}, expByCat: {} };
      inv.forEach(i => {
        s.sales += i.total; s.voda += i.voda;
        i.lines.forEach(l => { s.pieces += l.qty; if (!l.inTarget) s.excluded += l.qty; });
      });
      rets.forEach(r => { s.returns += r.refund; r.lines.forEach(l => s.retPieces += l.qty); });
      exps.forEach(e => { s.expenses += e.amount; s.expByCat[e.catName] = r2((s.expByCat[e.catName] || 0) + e.amount); });
      const tg = this.targetsForDay(bid, day);
      Object.keys(tg).forEach(sid => { s.sellers[sid] = tg[sid]; });
      s.sales = r2(s.sales); s.voda = r2(s.voda); s.returns = r2(s.returns); s.expenses = r2(s.expenses);
      if (!oldOp(58)) {
      // goods paid from the drawer (not an expense of the month: it became stock), and expenses paid from the safe (not the drawer's)
      s.purs = purs.map(p => ({ no: p.no, v: r2(p.paid.drawer) })); s.purDrawer = r2(s.purs.reduce((a, x) => a + x.v, 0));
      s.safeByCat = {}; exSafe.forEach(e => { s.safeByCat[e.catName] = r2((s.safeByCat[e.catName] || 0) + e.amount); }); s.expSafe = r2(exSafe.reduce((a, e) => a + e.amount, 0));
      }
      s.revenue = r2(s.sales - s.returns - s.expenses - (s.purDrawer || 0));
      s.cashNet = r2(s.revenue - s.voda);
      return s;
    }
    autoClose(bid, byId) {
      const br = this.branch(bid); if (!br) return false;
      const today = this.today(bid);
      if (!br.autoClosed) { br.autoClosed = today; return false; }
      if (br.autoClosed >= today) return false;
      const from = br.autoClosed;
      const days = new Set();
      const inRange = d => d >= from && d < today;
      this.db.invoices.forEach(i => { if (i.branchId === bid && !i.own && inRange(i.day)) days.add(i.day); });
      this.db.returns.forEach(r => { if (r.branchId === bid && !r.own && inRange(r.day)) days.add(r.day); });
      this.db.expenses.forEach(e => { if (e.branchId === bid && inRange(e.day)) days.add(e.day); });
      const list = [...days].sort();
      const bal = this.balance(bid, 'drawer');
      let last = null;
      list.forEach(d => {
        if (this.db.closings.some(c => c.branchId === bid && c.day === d)) return;
        const sm = this.daySummary(bid, d);
        last = { id: uid(), branchId: bid, day: d, ts: now(), userId: 'auto', byId: byId || '', auto: true, voda: sm.voda, summary: sm, transferred: 0 };
        this.db.closings.push(last);
      });
      if (bal) {
        const ts = now(); const dday = list.length ? list[list.length - 1] : addDays(today, -1);
        this.cashAdd(bid, 'drawer', -bal, 'closing', last ? last.id : '', 'auto', 'تقفيل تلقائي — اتنقل لصاحب المحل', ts);
        this.cashAdd(bid, 'safe', bal, 'closing', last ? last.id : '', 'auto', 'تقفيل تلقائي — من الدرج', ts);
        this.db.cash.slice(-2).forEach(c => { c.day = dday; });
        if (last) last.transferred = bal;
      }
      if (last) this.notify(bid, 'cash', 'تقفيل ' + last.day + ' — مبيعات ' + last.summary.sales + ' — فودافون كاش ' + last.voda + ' (راجعه على المحفظة) — اتنقل لك ' + bal, last.id);
      br.autoClosed = today;
      this.changed('cash');
      return true;
    }
    closeDay(p) {
      const user = this.user(p.userId); if (!this.can(user, 'closing')) throw new Error('مش مسموحلك تقفل اليومية');
      const bid = p.branchId; const day = this.today(bid);
      const expected = this.balance(bid, 'drawer');
      const counted = r2(p.counted); if (counted < 0) throw new Error('المبلغ غلط');
      const float = Math.min(r2(p.float), counted); if (float < 0) throw new Error('الفكة غلط');
      const diff = r2(counted - expected);
      const summary = this.daySummary(bid, day);
      const ts = now();
      const rec = { id: uid(), branchId: bid, day, ts, userId: user.id, expected, counted, diff, float, transferred: r2(counted - float), voda: summary.voda, summary };
      if (diff) this.cashAdd(bid, 'drawer', diff, 'closing_diff', rec.id, user.id, diff < 0 ? 'عجز تقفيل' : 'زيادة تقفيل', ts);
      if (rec.transferred) { this.cashAdd(bid, 'drawer', -rec.transferred, 'closing', rec.id, user.id, 'تقفيل يومية ' + day, ts); this.cashAdd(bid, 'safe', rec.transferred, 'closing', rec.id, user.id, 'تقفيل يومية ' + day, ts); }
      this.db.closings.push(rec);
      this.log(bid, user.id, 'cash', 'closing', 'تقفيل يومية ' + day + ': المفروض ' + expected + '، الفعلي ' + counted + (diff ? '، ' + (diff < 0 ? 'عجز ' : 'زيادة ') + Math.abs(diff) : '') + '، اتنقل للخزنة ' + rec.transferred);
      this.notify(bid, 'cash', 'تقفيل يومية ' + day + ' — ' + user.name + (diff ? (diff < 0 ? ' — عجز ' : ' — زيادة ') + Math.abs(diff) : ' — مظبوط') + ' — فودافون كاش ' + summary.voda, rec.id);
      this.changed('cash'); return rec;
    }

    // ================= TARGETS =================
    // returns { sellerId: { name, sold, eligible, t1, t2, ded, net } } for a business day
    targetsForDay(bid, day) {
      this.needOld(day);
      // a return is taken off the day it was sold (through every exchange before it)
      const seen = new Set(), open = r => { if (!r || seen.has(r.id)) return; seen.add(r.id); if (r.old || !r.invoiceDay) return; this.needOld(r.invoiceDay); const i = this.invoice(r.invoiceId); if (i && i.exchangeOf) open(this.db.returns.find(x => x.id === i.exchangeOf)); };
      this.db.returns.filter(r => r.branchId === bid && r.day === day && r.status === 'ok').forEach(open);
      const all = this.targetLedger(bid);
      const out = {};
      Object.keys(all.days).forEach(k => { const [sid, d] = k.split('|'); if (d === day) out[sid] = all.days[k]; });
      return out;
    }
    targetLedger(bid) {
      const days = {}; // key sellerId|day
      const T1 = (n, th, v) => Math.max(0, n - th) * v;
      const get = (sid, day, name) => { const k = sid + '|' + day; if (!days[k]) days[k] = { sellerId: sid, name: name || (this.user(sid) || {}).name || '', day, sold: 0, eligible: 0, t1: 0, t2: 0, ded: 0, net: 0, th: 0, v: 0, gross: 0, returned: 0 }; return days[k]; };
      const invs = this.db.invoices.filter(i => i.branchId === bid && i.status === 'ok');
      // every piece of an invoice belongs to who sold it. In an exchange the pieces given back pass their owner to the same number of new pieces
      // (nobody gains or loses, however many times it is exchanged); extra pieces belong to who made the exchange,
      // and pieces that came back without a new one are taken off from their owner
      const rets = this.db.returns.filter(x => x.branchId === bid && x.status === 'ok').sort((a, b) => a.ts - b.ts);
      const units = new Map(), given = new Map(), took = [];
      const unitsOf = (i, give) => { let U = units.get(i.id); if (U) return U; U = []; give = give || []; let n = 0;
        i.lines.forEach((l, k) => { if (!l.inTarget) return; for (let q = 0; q < l.qty; q++) U.push(n < give.length ? { li: k, o: give[n++], own: false } : { li: k, o: { sid: i.sellerId, name: i.sellerName, day: i.day, t2: l.t2 || 0 }, own: true }); });
        units.set(i.id, U); given.set(i.id, n); return U; };
      const take = (U, li) => { let k = U.findIndex(u => u.li === li && u.own); if (k < 0) k = U.findIndex(u => u.own); if (k < 0) k = U.findIndex(u => u.li === li); if (k < 0) k = 0; return U.splice(k, 1)[0]; };
      rets.forEach(rt => {
        const L = [], inv = rt.old || !rt.sellerId ? null : this.invoice(rt.invoiceId), U = inv && inv.status === 'ok' && inv.exchangeOf ? unitsOf(inv) : null;
        if (!rt.old && rt.sellerId) rt.lines.forEach(l => { if (!l.inTarget) return; for (let q = 0; q < l.qty; q++) { const u = U && U.length ? take(U, l.lineIdx) : null; L.push(u ? u.o : { sid: rt.sellerId, name: rt.sellerName, day: rt.invoiceDay, t2: l.t2 || 0 }); } });
        const ex = rt.exchangeInvoiceId ? this.invoice(rt.exchangeInvoiceId) : null;
        if (ex && ex.status === 'ok') { const n = unitsOf(ex, L).length; L.splice(0, n); }
        if (L.length) took.push({ rt, L });
      });
      invs.forEach(i => {
        if (i.own) return;
        const r = get(i.sellerId, i.day, i.sellerName); r.last = Math.max(r.last || 0, i.ts);
        if (i.t1 && i.t1.on && !r.cfg) { r.cfg = 1; r.th = i.t1.th; r.v = i.t1.v; }
        let skip = i.exchangeOf && units.has(i.id) ? given.get(i.id) || 0 : 0;
        i.lines.forEach(l => { r.sold += l.qty; if (l.inTarget) { const k = Math.min(skip, l.qty); skip -= k; const q = l.qty - k; r.gross += q; r.t2 += (l.t2 || 0) * q; } });
      });
      Object.values(days).forEach(r => { r.eligible = r.gross; r.t1 = T1(r.gross, r.th, r.v); });
      rets.forEach(rt => { if (!rt.old && rt.sellerId) { get(rt.sellerId, rt.invoiceDay, rt.sellerName); get(rt.sellerId, rt.day, rt.sellerName); } });
      took.forEach(({ rt, L }) => L.forEach(o => {
        const orig = get(o.sid, o.day, o.name), today = get(o.sid, rt.day, o.name);
        const before = T1(orig.gross - orig.returned, orig.th, orig.v);
        orig.returned++;
        today.ded += before - T1(orig.gross - orig.returned, orig.th, orig.v) + o.t2;
      }));
      const sellers = {};
      Object.values(days).forEach(r => {
        r.t1 = r2(r.t1); r.t2 = r2(r.t2); r.ded = r2(r.ded); r.net = r2(r.t1 + r.t2 - r.ded);
        const s = sellers[r.sellerId] || (sellers[r.sellerId] = { sellerId: r.sellerId, name: r.name, earned: 0, ded: 0, paid: 0, balance: 0 });
        s.earned += r.t1 + r.t2; s.ded += r.ded;
      });
      Object.values(sellers).forEach(s => { s.earned = r2(s.earned); s.ded = r2(s.ded); s.paid = r2(s.paid); s.balance = r2(s.earned - s.ded - s.paid); });
      return { days, sellers };
    }

    // ================= CUSTOMERS =================
    isExcludedCustomer(br, cust) {
      const ex = (br.excludedCustomers || []).map(x => String(x).trim().toLowerCase()).filter(Boolean); if (!ex.length || !cust) return false;
      const ph = String(cust.phone || '').replace(/\D/g, ''), nm = String(cust.name || '').trim().toLowerCase();
      return ex.some(x => (ph && x.replace(/\D/g, '') === ph && /\d/.test(x)) || (nm && x === nm));
    }
    custKey(c) { if (!c) return ''; const ph = String(c.phone || '').replace(/\D/g, ''); if (ph) return ph; const nm = String(c.name || '').trim(); return nm ? 'اسم:' + nm : ''; }
    customerStats(bid, phone) {
      phone = String(phone || '').replace(/\D/g, ''); if (phone.length < 6) return null;
      const br = this.branch(bid);
      if (this.isExcludedCustomer(br, { phone })) return { excluded: true };
      const invs = this.db.invoices.filter(i => i.branchId === bid && i.status === 'ok' && i.customer && i.customer.phone === phone && !this.isExcludedCustomer(br, i.customer));
      const C = this.old(), OL = C ? Object.values(C.cust[bid] || {}).filter(x => x[0] === phone && !this.isExcludedCustomer(br, { phone: x[0], name: x[1] })).sort((a, b) => a[6] - b[6]) : [];
      if (!invs.length && !OL.length) return { count: 0 };
      let total = 0, pieces = 0, n0 = 0; const dates = []; let name = '';
      OL.forEach(x => { n0 += x[2]; total += x[3] / 100; pieces += x[4]; dates.push(...x[5].filter(d => !dates.includes(d))); if (x[1]) name = x[1]; });
      if (OL.length) { const back = this._oldRefunds(bid); OL.forEach(x => { total -= (back[x[0] + '|' + x[1]] || 0) / 100; }); }
      invs.forEach(i => { total += i.total; i.lines.forEach(l => pieces += l.qty - (l.ret || 0)); if (!dates.includes(i.day)) dates.push(i.day); if (i.customer.name) name = i.customer.name; });
      const rets = this.db.returns.filter(r => r.branchId === bid && r.status === 'ok' && invs.some(i => i.id === r.invoiceId));
      let refunded = 0; rets.forEach(r => { refunded += r.refund; }); if (C) invs.forEach(i => { refunded += (C.rf[i.id] || 0) / 100; });
      return { count: n0 + invs.length, name, total: r2(total - refunded), pieces, dates: dates.sort().reverse(), first: dates[dates.length - 1] };
    }
    // what the customers of the closed months gave back, by customer
    _oldRefunds(bid) {
      const C = this.old(), o = {}; if (!C) return o; const add = (id, v) => { const x = C.ci[id]; if (x && x[0] === bid) o[x[1]] = (o[x[1]] || 0) + v; };
      for (const id in C.rf) add(id, C.rf[id]); this.db.returns.forEach(r => { if (r.branchId === bid && r.status === 'ok' && r.invoiceId && !this.invById.has(r.invoiceId)) add(r.invoiceId, PI(r.refund)); }); return o;
    }
    customerInvoices(bid, key) { const C = this.old(); if (C) { let d = ''; Object.values(C.cust[bid] || {}).forEach(x => { if (this.custKey({ phone: x[0], name: x[1] }) === key) x[5].forEach(y => { if (!d || y < d) d = y; }); }); if (d) this.needOld(d); } return this.db.invoices.filter(i => i.branchId === bid && this.custKey(i.customer) === key); }
    customers(bid) {
      const br = this.branch(bid);
      const map = {}, refund = {}; this.db.returns.forEach(r => { if (r.branchId === bid && r.status === 'ok' && r.invoiceId) refund[r.invoiceId] = (refund[r.invoiceId] || 0) + r.refund; });
      const C = this.old(), RF = C ? this._oldRefunds(bid) : {}; if (C) for (const id in C.rf) refund[id] = (refund[id] || 0) + C.rf[id] / 100;
      if (C) Object.keys(C.cust[bid] || {}).map(k => [k, C.cust[bid][k]]).sort((a, b) => a[1][6] - b[1][6]).forEach(([k, x]) => {
        const cu = { phone: x[0], name: x[1] }, key = this.custKey(cu); if (!key || this.isExcludedCustomer(br, cu)) return;
        const c = map[key] || (map[key] = { key, phone: x[0], name: '', total: 0, pieces: 0, count: 0, last: '' });
        c.total += (x[3] - (RF[k] || 0)) / 100; c.count += x[2]; c.pieces += x[4]; if (x[1]) c.name = x[1]; x[5].forEach(d => { if (d > c.last) c.last = d; });
      });
      this.db.invoices.forEach(i => {
        if (i.branchId !== bid || i.status !== 'ok') return;
        const key = this.custKey(i.customer); if (!key || this.isExcludedCustomer(br, i.customer)) return;
        const c = map[key] || (map[key] = { key, phone: String(i.customer.phone || '').replace(/\D/g, ''), name: '', total: 0, pieces: 0, count: 0, last: '' });
        c.total += i.total - (refund[i.id] || 0); c.count++; i.lines.forEach(l => c.pieces += l.qty - (l.ret || 0)); if (i.customer.name) c.name = i.customer.name; if (i.day > c.last) c.last = i.day;
      });
      return Object.values(map).map(c => (c.total = r2(c.total), c)).sort((a, b) => b.total - a.total || (a.key < b.key ? -1 : 1));
    }

    // ================= CODE STATS (الأكثر / قربت تخلص / الأقل) =================
    family(it) { const c = this.cat(it.catId); if (c && c.prefix) return c.prefix; return codeParts(it.code)[0] || '?'; }
    codeStats(bid) {
      const br = this.branch(bid); const cfg = Object.assign({}, DEF_CODESTATS, br.codeStats || {});
      const since = now() - num(cfg.days) * 86400000; this.needOld(cymd(since)); const C = this.old();
      const sold = {};
      this.db.invoices.forEach(i => { if (i.branchId === bid && i.status === 'ok' && i.ts >= since) i.lines.forEach(l => { sold[l.itemId] = (sold[l.itemId] || 0) + l.qty - (l.ret || 0); }); });
      const items = this.items(bid); const fams = {};
      items.forEach(it => { const f = this.family(it); (fams[f] = fams[f] || []).push(it); });
      const top = new Set(), low = new Set(), near = new Set();
      const pct = Math.max(1, num(cfg.pct)) / 100;
      Object.values(fams).forEach(list => {
        const n = Math.max(1, Math.ceil(list.length * pct));
        list.filter(i => (sold[i.id] || 0) > 0).sort((a, b) => (sold[b.id] || 0) - (sold[a.id] || 0)).slice(0, n).forEach(i => top.add(i.id));
        const inStock = list.filter(i => i.qty > 0 && !top.has(i.id));
        const m = Math.max(1, Math.ceil(list.filter(i => i.qty > 0).length * pct));
        inStock.sort((a, b) => ((sold[a.id] || 0) - (sold[b.id] || 0)) || ((a.lastSale || a.createdAt || 0) - (b.lastSale || b.createdAt || 0))).slice(0, m).forEach(i => low.add(i.id));
      });
      const lastPur = {}, imp = {}; if (C) items.forEach(i => { const y = C.items[i.id]; if (!y) return; if (y[9]) lastPur[i.id] = { ts: y[9], qty: y[10] }; if (y[11] != null) imp[i.id] = y[11]; });
      this.db.purchases.forEach(p => { if (p.branchId === bid && p.status === 'ok' && p.kind !== 'transfer_out') p.lines.forEach(l => { const o = lastPur[l.itemId]; if (!o || p.ts >= o.ts) lastPur[l.itemId] = { ts: p.ts, qty: l.qty }; }); });
      this.db.moves.forEach(m => { if (m.branchId === bid && m.type === 'import' && imp[m.itemId] == null) imp[m.itemId] = m.qty; });
      items.forEach(it => {
        const ref = lastPur[it.id] ? lastPur[it.id].qty : imp[it.id];
        if (!ref || ref <= 0) return;
        if (it.qty === 0 && now() - Math.max(it.lastSale || 0, (lastPur[it.id] || {}).ts || 0, it.createdAt || 0) > 60 * 86400000) return; // finished long ago and never bought again
        if (it.qty <= ref * num(cfg.nearPct) / 100) near.add(it.id);
      });
      return { top, low, near, sold, cfg };
    }

    // ================= REPORTS =================
    report(bid, from, to) {
      this.needOld(from);
      const inv = this.db.invoices.filter(i => i.branchId === bid && i.status === 'ok' && i.day >= from && i.day <= to);
      const rets = this.db.returns.filter(r => r.branchId === bid && r.status === 'ok' && r.day >= from && r.day <= to);
      const exps = this.db.expenses.filter(e => e.branchId === bid && e.status === 'ok' && e.day >= from && e.day <= to);
      const R = { from, to, sales: 0, voda: 0, invoices: inv.length, pieces: 0, cost: 0, listTotal: 0, returns: 0, retCost: 0, retPieces: 0, expenses: 0, byDay: {}, byHour: Array(24).fill(0), bySeller: {}, byItem: {}, byCat: {}, byExp: {}, assets: 0, ownN: 0, ownSales: 0, ownProfit: 0 };
      inv.forEach(i => {
        R.sales += i.total; R.voda += i.voda;
        const dd = R.byDay[i.day] || (R.byDay[i.day] = { sales: 0, profit: 0, pieces: 0, returns: 0 });
        dd.sales += i.total;
        R.byHour[cairoParts(i.ts).h] += i.total;
        if (i.own) { R.ownN++; R.ownSales += i.total; i.lines.forEach(l => { R.ownProfit += l.qty * (l.price - l.cost); }); }
        const s = i.own ? {} : R.bySeller[i.sellerId] || (R.bySeller[i.sellerId] = { name: i.sellerName, sales: 0, pieces: 0, invoices: 0, discount: 0, returns: 0, retPieces: 0 });
        s.sales += i.total; s.invoices++;
        i.lines.forEach(l => {
          R.pieces += l.qty; R.cost += l.qty * l.cost; R.listTotal += l.qty * l.list; dd.pieces += l.qty; dd.profit += l.qty * (l.price - l.cost);
          s.pieces += l.qty; s.discount += l.qty * Math.max(0, l.list - l.price);
          const it = R.byItem[l.itemId] || (R.byItem[l.itemId] = { code: l.code, name: l.name, qty: 0, sales: 0, profit: 0 });
          it.qty += l.qty; it.sales += l.qty * l.price; it.profit += l.qty * (l.price - l.cost);
          const cn = (this.cat(l.catId) || {}).name || 'بدون قسم';
          const c = R.byCat[cn] || (R.byCat[cn] = { qty: 0, sales: 0, profit: 0 });
          c.qty += l.qty; c.sales += l.qty * l.price; c.profit += l.qty * (l.price - l.cost);
        });
      });
      rets.forEach(r => {
        R.returns += r.refund;
        const dd = R.byDay[r.day] || (R.byDay[r.day] = { sales: 0, profit: 0, pieces: 0, returns: 0 });
        dd.returns += r.refund;
        if (r.own) { R.ownSales -= r.refund; r.lines.forEach(l => { R.ownProfit -= l.qty * (l.price - l.cost); }); }
        const s = r.own ? {} : R.bySeller[r.sellerId] || (R.bySeller[r.sellerId] = { name: r.old ? 'فواتير قبل البرنامج' : r.sellerName, sales: 0, pieces: 0, invoices: 0, discount: 0, returns: 0, retPieces: 0 });
        s.returns += r.refund;
        r.lines.forEach(l => {
          R.retCost += l.qty * l.cost; R.retPieces += l.qty; s.retPieces += l.qty; dd.profit -= l.qty * (l.price - l.cost);
          const ci = this.item(l.itemId), cn = (this.cat(ci && ci.catId) || {}).name || 'بدون قسم';
          const c = R.byCat[cn] || (R.byCat[cn] = { qty: 0, sales: 0, profit: 0 }); c.qty -= l.qty; c.sales -= l.qty * l.price; c.profit -= l.qty * (l.price - l.cost);
          const it = R.byItem[l.itemId]; if (it) { it.qty -= l.qty; it.sales -= l.qty * l.price; it.profit -= l.qty * (l.price - l.cost); }
        });
      });
      exps.forEach(e => { R.expenses += e.amount; R.byExp[e.catName] = (R.byExp[e.catName] || 0) + e.amount; if (e.asset) R.assets += e.amount; });
      R.netSales = R.sales - R.returns; R.netCost = R.cost - R.retCost;
      R.gross = R.netSales - R.netCost; R.net = R.gross - R.expenses;
      R.discount = R.listTotal - R.sales;
      ['sales', 'voda', 'cost', 'returns', 'retCost', 'expenses', 'netSales', 'netCost', 'gross', 'net', 'discount', 'listTotal', 'assets', 'ownSales', 'ownProfit'].forEach(k => R[k] = r2(R[k]));
      return R;
    }

    // ================= MONTH CLOSE =================
    monthRange(ym) { const [y, m] = ym.split('-').map(Number); const last = new Date(y, m, 0).getDate(); return [ym + '-01', ym + '-' + pad(last)]; }
    monthReport(bid, ym) {
      const [from, to] = this.monthRange(ym); this.needOld(from);
      const R = this.report(bid, from, to);
      const notes = this.db.notes.filter(n => n.branchId === bid && n.day >= from && n.day <= to);
      const reval = r2(notes.reduce((s, n) => s + n.diff, 0));
      const counts = this.db.counts.filter(c => c.branchId === bid && c.status === 'approved' && (c.apDay || c.day) >= from && (c.apDay || c.day) <= to);
      const countDiff = r2(counts.reduce((s, c) => s + c.changes.reduce((a, x) => a + x.value, 0), 0));
      const prev = this.db.monthCloses.filter(m => m.branchId === bid && m.ym < ym).sort((a, b) => b.ym < a.ym ? -1 : 1)[0];
      const goods = this.stockValue(bid), drawer = this.balance(bid, 'drawer'), safe = this.balance(bid, 'safe');
      const distributed = r2(this.db.cash.filter(c => c.branchId === bid && c.type === 'distribution' && c.day >= from && c.day <= to).reduce((s, c) => s - c.amount, 0));
      return { ym, from, to, R, notes, reval, countDiff, goods, drawer, safe, cash: r2(drawer + safe), capital: r2(goods + drawer + safe),
        prevCapital: prev ? prev.capital : null, closed: this.db.monthCloses.find(m => m.branchId === bid && m.ym === ym) || null, distributed };
    }
    // month of the first sale invoice = first working month
    firstMonth(bid) { const C = this.old(); let f = C && C.first[bid] ? { ts: C.first[bid][0], day: C.first[bid][1] } : null; this.db.invoices.forEach(i => { if (i.branchId === bid && i.status === 'ok' && (!f || i.ts < f.ts)) f = i; }); return f ? { ym: f.day.slice(0, 7), ts: f.ts, day: f.day } : null; }
    nextYm(ym) { const [y, m] = ym.split('-').map(Number); return m === 12 ? (y + 1) + '-01' : y + '-' + pad(m + 1); }
    prevYm(ym) { const [y, m] = ym.split('-').map(Number); return m === 1 ? (y - 1) + '-12' : y + '-' + pad(m - 1); }
    // goods value / cash at a point: before ts (cutTs) or up to the end of business day (toDay)
    goodsAt(bid, cut) {
      this.needOld(cut.ts != null ? cymd(cut.ts - 86400000) : cut.day);
      const after = {};
      this.db.moves.forEach(m => { if (m.branchId !== bid) return; const late = cut.ts != null ? m.ts >= cut.ts || (cut.pl && isPL(m.type) && (m.day || this.bizDay(bid, m.ts)).slice(0, 7) >= cut.pl) : (m.day || this.bizDay(bid, m.ts)) > cut.day; if (late) after[m.itemId] = (after[m.itemId] || 0) + m.qty; });
      const cost = {}; // the wholesale price at that point = the old price of the first change after it
      this.db.notes.filter(n => n.branchId === bid && n.oldCost != null && (cut.ts != null ? n.ts >= cut.ts : n.day > cut.day)).sort((a, b) => a.ts - b.ts).forEach(n => { if (cost[n.itemId] == null) cost[n.itemId] = n.oldCost; });
      let s = 0; this.db.items.forEach(i => { if (i.branchId !== bid) return; const q = i.qty - (after[i.id] || 0); if (q) s += q * (cost[i.id] != null ? cost[i.id] : i.cost); }); return r2(s);
    }
    cashAt(bid, cut) { this.needOld(cut.ts != null ? cymd(cut.ts - 86400000) : cut.day); const C = this.old(); let s = C ? ['drawer', 'safe'].reduce((a, k) => a + (C.cash[bid + '|' + k] || 0), 0) / 100 : 0; this.db.cash.forEach(c => { if (c.branchId !== bid) return; const late = cut.ts != null ? c.ts >= cut.ts || (cut.pl && c.ts > (cut.plTs || 0) && isPL(c.type) && c.day.slice(0, 7) >= cut.pl) : c.day > cut.day; if (!late) s += c.amount; }); return r2(s); }
    foundSums(bid) { const f = (this.branch(bid) || {}).founding || {}; const sm = L => r2((L || []).reduce((a, x) => a + num(x.amount), 0)); return { assets: sm(f.assets), sunk: sm(f.sunk) }; }
    // entry (دخول) of a month: first month = snapshot before the first invoice, else the previous close
    monthEntry(bid, ym) {
      const fm = this.firstMonth(bid); if (!fm) return null;
      const F = this.foundSums(bid);
      if (ym === fm.ym) { const cut = { ts: fm.ts, pl: oldOp(66) ? '' : fm.ym }, goods = this.goodsAt(bid, cut), cash = this.cashAt(bid, cut);
        return { goods, prevCash: cash, dist: 0, cashIn: cash, assets: F.assets, sunk: F.sunk, total: r2(goods + cash + F.assets + F.sunk) }; }
      const pc = this.db.monthCloses.find(m => m.branchId === bid && m.ym === this.prevYm(ym)); if (!pc) return null;
      const x = this.closeExit(pc); return x;
    }
    closeExit(c) {
      const F = c.found || this.foundSums(c.branchId);
      const goods = c.endGoods != null ? c.endGoods : c.goods, endCash = c.endCash != null ? c.endCash : r2((c.cash || 0) + (c.distributed || 0));
      const cashIn = r2(endCash - (c.distributed || 0));
      return { goods, prevCash: endCash, dist: c.distributed || 0, cashIn, assets: F.assets, sunk: F.sunk, total: r2(goods + cashIn + F.assets + F.sunk) };
    }
    // the month closes by itself when its last day is over; numbers as they were on that last day
    autoMonthClose(bid) {
      const fm = this.firstMonth(bid); if (!fm) return false;
      const cur = this.today(bid).slice(0, 7); let ym = fm.ym, did = false, again = false; const SG = oldOp(58) ? null : this._monthSigs(bid);
      // the signatures of v1.59 and before are written the new way (the numbers of the month don't change)
      if (!oldOp(60) && this.db.monthCloses.some(m => m.branchId === bid && String(m.sig || '').startsWith('v2:') && !m.edited)) { this.needOld(''); const S2 = this._monthSigs2(bid); this.db.monthCloses.forEach(m => { if (m.branchId === bid && !m.edited && m.sig === S2[m.ym]) { m.sig = SG[m.ym] || ''; did = true; } }); }
      while (ym < cur) {
        const c = this.db.monthCloses.find(m => m.branchId === bid && m.ym === ym);
        if (!c) { this._closeMonth(bid, ym, null); did = true; }
        else if (c.edited) { if (!oldOp(66) && this._warnMonth(bid, c, SG[ym] || '')) did = true; }
        else if (!c.edited && (again || c.sig !== (SG ? SG[ym] || '' : this._monthSig(bid, ym)))) { this._closeMonth(bid, ym, c); did = true; again = !oldOp(58); } // the months after it start from its end // a device that was offline sent late operations of that month
        ym = this.nextYm(ym);
      }
      if (did) this.changed('cash');
      return did;
    }
    // the numbers of this month were typed by an owner, so they stay; something in it changed after that: a red note until he looks at them again
    _warnMonth(bid, c, sig) {
      if (sig === c.sig) { if (!c.warn) return false; delete c.warn; c.mt = now(); return true; }
      if (c.warn && c.warn.sig === sig) return false;
      const [from, to] = this.monthRange(c.ym), R = this.report(bid, from, to); c.warn = { ts: now(), sig, sales: R.sales, returns: R.returns, expenses: R.expenses, net: R.net }; c.mt = now(); return true;
    }
    monthWarns(bid) { return this.db.monthCloses.filter(m => m.branchId === bid && m.warn).sort((a, b) => a.ym < b.ym ? 1 : -1); }
    // the owner saw it and his numbers stay
    monthWarnOk(userId, bid, ym) {
      if (!this.can(this.user(userId), 'monthEdit')) throw new Error('مش مسموحلك تعدّل أرقام الشهر'); const c = this.db.monthCloses.find(m => m.branchId === bid && m.ym === ym); if (!c || !c.warn) return;
      c.sig = c.warn.sig; delete c.warn; c.mt = now(); this.log(bid, userId, 'cash', 'edit', 'راجع تنبيه شهر ' + ym + ' وساب الأرقام زي ما هي', { title: 'تقفيل ' + ym, changes: [] }); this.changed('cash');
    }
    // the program's clock: 'auto' from the internet or the owner's own time, and summer / winter time. It counts from now on; what was recorded keeps its time and day
    setClockCfg(userId, d) {
      if (!this.isMain(this.user(userId))) throw new Error('لصاحب البرنامج بس'); const S = this.db.settings, o = S.clock || {}, c = { mode: o.mode === 'manual' ? 'manual' : 'auto', adj: num(o.adj), dst: (o.dst || []).slice() };
      const eff = x => x.mode === 'manual' ? x.adj : 0, a0 = eff(c), v0 = c.dst.length ? c.dst[c.dst.length - 1].v : 'auto', ch = [], MD = { auto: 'تلقائي من النت', manual: 'يدوي' }, DS = { auto: 'تلقائي', summer: 'صيفي', winter: 'شتوي' };
      if (d.mode && MD[d.mode] && d.mode !== c.mode) { ch.push({ l: 'الضبط', f: MD[c.mode], t: MD[d.mode] }); c.mode = d.mode; if (d.mode === 'auto') c.adj = 0; }
      if (d.adj != null && c.mode === 'manual') { const a = Math.round(num(d.adj)); if (Math.abs(a) > 400 * 86400000) throw new Error('الفرق كبير، راجع التاريخ'); c.adj = a; }
      const t = now() - a0 + eff(c); if (eff(c) !== a0) ch.push({ l: 'الساعة', f: tsLabel(now()), t: tsLabel(t) });
      if (d.dst && DS[d.dst] && d.dst !== v0) { c.dst.push({ from: Math.min(now(), t), v: d.dst }); ch.push({ l: 'التوقيت', f: DS[v0], t: DS[d.dst] }); }
      if (!ch.length) return; S.clock = c; addTz(c.dst); this.log('b1', userId, 'settings', 'edit', 'ساعة البرنامج: ' + ch.map(x => x.l + ' ' + x.t).join('، '), { title: 'ساعة البرنامج', changes: ch }); this.changed('settings');
    }
    // every month in one pass: amounts, wholesale cost and stock (a swap at the same price is seen too)
    _monthSigs(bid) {
      if (oldOp(60)) return this._monthSigs2(bid);
      const M = {}, C = this.old(); if (C && C.sigs[bid]) for (const y in C.sigs[bid]) M[y] = C.sigs[bid][y].slice();
      const add = sigAdd((b, day) => { const k = String(day || '').slice(0, 7); return M[k] || (M[k] = [0, 0, 0, 0]); });
      ['invoices', 'returns', 'expenses', 'purchases', 'notes', 'counts'].forEach(k => { for (const x of this.db[k]) if (x.branchId === bid) add(k, x); });
      const out = {}; Object.keys(M).forEach(k => { out[k] = 'v3:' + M[k].join(':'); }); return out;
    }
    _monthSigs2(bid) {
      const M = {}; const g = day => { const k = String(day || '').slice(0, 7); return M[k] || (M[k] = { n: 0, t: 0, c: 0, q: 0 }); };
      const add = (L, f, amt, lines) => L.forEach(x => { if (x.branchId !== bid) return; const m = g(x.day); m.n++; if (x.status !== 'ok') return; m.t += x[amt] * f; if (lines) for (const l of x.lines) m.c += f * l.qty * (l.cost || 0); });
      add(this.db.invoices, 1, 'total', 1); add(this.db.returns, 1.5, 'refund', 1); add(this.db.expenses, 2.5, 'amount'); add(this.db.purchases, 3.5, 'total', 1);
      this.db.notes.forEach(x => { if (x.branchId === bid) g(x.day).q += num(x.diff); });
      this.db.counts.forEach(x => { if (x.branchId === bid && x.status === 'approved') { const m = g(x.apDay || x.day); m.n++; m.q += (x.changes || []).reduce((a, y) => a + y.value, 0) * 1.5; } });
      const out = {}; Object.keys(M).forEach(k => { const m = M[k]; out[k] = 'v2:' + m.n + ':' + r2(m.t) + ':' + r2(m.c) + ':' + r2(m.q); }); return out;
    }
    _monthSig(bid, ym) {
      const [from, to] = this.monthRange(ym); let n = 0, t = 0;
      if (!oldOp(58)) return this._monthSigs(bid)[ym] || '';
      const add = (x, v) => { n++; t += v; };
      this.db.invoices.forEach(i => { if (i.branchId === bid && i.day >= from && i.day <= to) add(i, i.status === 'ok' ? i.total : 0.5); });
      this.db.returns.forEach(r => { if (r.branchId === bid && r.day >= from && r.day <= to) add(r, r.status === 'ok' ? r.refund : 0.5); });
      this.db.expenses.forEach(e => { if (e.branchId === bid && e.day >= from && e.day <= to) add(e, e.status === 'ok' ? e.amount : 0.5); });
      this.db.purchases.forEach(p => { if (p.branchId === bid && p.day >= from && p.day <= to) add(p, p.status === 'ok' ? p.total : 0.5); });
      return n + ':' + r2(t);
    }
    _closeMonth(bid, ym, old) {
      const [from, to] = this.monthRange(ym); this.needOld(from);
      const Rr = this.report(bid, from, to);
      const notes = this.db.notes.filter(n => n.branchId === bid && n.day >= from && n.day <= to);
      const counts = this.db.counts.filter(c => c.branchId === bid && c.status === 'approved' && (c.apDay || c.day) >= from && (c.apDay || c.day) <= to);
      const fm = this.firstMonth(bid);
      const rec = old || { id: uid(), branchId: bid, ym, distributed: 0, splits: [] };
      // the cash at the end of the month, without this month's own profit distribution (it is taken out separately)
      const endGoods = this.goodsAt(bid, { day: to });
      const endCash = r2(this.cashAt(bid, { day: to }) + this.db.cash.filter(c => c.branchId === bid && c.type === 'distribution' && c.ref === rec.id).reduce((a, c) => a - c.amount, 0));
      Object.assign(rec, { ts: rec.ts || now(), userId: 'auto', auto: true, from, to, sig: this._monthSig(bid, ym),
        entry: fm && ym === fm.ym ? this.monthEntry(bid, ym) : null, endGoods, endCash, found: this.foundSums(bid),
        sales: Rr.sales, cost: Rr.cost, returns: Rr.returns, retCost: Rr.retCost, expenses: Rr.expenses,
        reval: r2(notes.reduce((a, n) => a + n.diff, 0)), countDiff: r2(counts.reduce((a, c) => a + c.changes.reduce((x, y) => x + y.value, 0), 0)) });
      this._monthCalc(rec);
      if (!old) { this.db.monthCloses.push(rec); this.log(bid, 'auto', 'cash', 'closing', 'تقفيل شهر ' + ym + ' لوحده: صافي ربح ' + rec.net); }
      return rec;
    }
    _monthCalc(c) {
      c.netSales = r2(c.sales - c.returns); c.netCost = r2(c.cost - c.retCost); c.gross = r2(c.netSales - c.netCost); c.net = r2(c.gross - c.expenses);
      c.goods = c.endGoods; c.cash = r2(c.endCash - (c.distributed || 0)); c.capital = r2(c.endGoods + c.endCash - (c.distributed || 0)); c.carried = r2(c.net - (c.distributed || 0));
      c.splits = (c.distributed || 0) > 0 ? this.pctsFor(c.branchId, c.ym).map(p => ({ name: p.name, percent: p.percent, amount: r2(c.distributed * p.percent / 100) })) : [];
    }
    // profit distribution of a closed month: the only thing done after the close (it can be changed later)
    setDistribution(userId, bid, ym, amount) {
      const user = this.user(userId); if (!this.can(user, 'monthClose')) throw new Error('مش مسموحلك توزّع أرباح');
      const c = this.db.monthCloses.find(m => m.branchId === bid && m.ym === ym); if (!c) throw new Error('الشهر ده لسه ما اتقفلش');
      amount = r2(amount); if (amount < 0) throw new Error('المبلغ غلط');
      const delta = r2(amount - (c.distributed || 0)); if (!delta) return c;
      if (!amount && !oldOp(58) && !this.isMain(user)) throw new Error('صاحب البرنامج بس اللي يقدر يلغي التوزيع ويفتح الشهر');
      if (oldOp(77) && delta > 0 && delta > this.balance(bid, 'safe')) throw new Error('خزنة الفرع فيها ' + this.balance(bid, 'safe') + ' بس');
      this.db.cash = this.db.cash.filter(x => !(x.branchId === bid && x.type === 'distribution' && x.ref === c.id));
      const to = this.monthRange(ym)[1];
      if (amount > 0) { this.cashAdd(bid, 'safe', -amount, 'distribution', c.id, userId, 'توزيع أرباح شهر ' + ym); const e = this.db.cash[this.db.cash.length - 1]; e.day = to; }
      const before = c.distributed || 0; c.distributed = amount; this._monthCalc(c);
      // the money left the safe at the end of that month, so the later closed months had that much less cash
      this.db.monthCloses.filter(m => m.branchId === bid && m.ym > ym).forEach(m => { m.endCash = r2(m.endCash - delta); this._monthCalc(m); });
      this.log(bid, userId, 'cash', 'closing', 'توزيع أرباح شهر ' + ym + ': ' + amount, { title: 'توزيع أرباح ' + ym, changes: [{ l: 'التوزيع', f: before, t: amount }] });
      this.changed('cash'); return c;
    }
    // an owner corrects a number of a closed month (the invoices stay as they are)
    editMonthClose(userId, bid, ym, d) {
      const user = this.user(userId); if (!this.can(user, 'monthEdit')) throw new Error('مش مسموحلك تعدّل أرقام الشهر');
      const c = this.db.monthCloses.find(m => m.branchId === bid && m.ym === ym); if (!c) throw new Error('الشهر ده لسه ما اتقفلش');
      const L = { sales: 'المبيعات', cost: 'تكلفة المبيعات', returns: 'المرتجعات', retCost: 'تكلفة المرتجعات', expenses: 'المصاريف', endGoods: 'قيمة البضاعة آخر الشهر', endCash: 'الكاش آخر الشهر' };
      const changes = [];
      Object.keys(L).forEach(k => { if (d[k] == null || d[k] === '') return; const v = r2(d[k]); if (v !== r2(c[k])) { changes.push({ l: L[k], f: c[k], t: v }); c[k] = v; } });
      if (c.entry && d.entry) [['goods', 'بضاعة أول شهر'], ['cashIn', 'كاش أول شهر']].forEach(([k, l]) => { if (d.entry[k] == null || d.entry[k] === '') return; const v = r2(d.entry[k]); if (v !== r2(c.entry[k])) { changes.push({ l, f: c.entry[k], t: v }); c.entry[k] = v; if (k === 'cashIn') c.entry.prevCash = v; c.entry.total = r2(c.entry.goods + c.entry.cashIn + c.entry.assets + c.entry.sunk); } });
      if (!changes.length) return c;
      c.edited = true; if (!oldOp(66)) { c.sig = this._monthSig(bid, ym); delete c.warn; } this._monthCalc(c);
      this.log(bid, userId, 'cash', 'edit', 'تعديل أرقام شهر ' + ym, { title: 'تقفيل ' + ym, changes });
      this.changed('cash'); return c;
    }
    // one row of the comprehensive table for a closed month
    fullRow(c) {
      const fm = this.firstMonth(c.branchId); const e = (fm && c.ym === fm.ym && c.entry) ? c.entry : (this.monthEntry(c.branchId, c.ym) || c.entry || this.closeExit(c));
      const ns = c.netSales || 0, pct = v => ns ? r2(v / ns * 100) : 0;
      return { ym: c.ym, old: false, total: e.total, goods: e.goods, prevCash: e.prevCash, dist: e.dist, cashIn: e.cashIn, assets: e.assets, sunk: e.sunk,
        sales: c.sales, cost: c.cost != null ? c.cost : r2((c.netCost || 0)), returns: c.returns, retCost: c.retCost || 0, netSales: ns, netCost: c.netCost, gross: c.gross, grossPct: pct(c.gross), net: c.net, netPct: pct(c.net), expenses: c.expenses,
        exit: this.closeExit(c), distributed: c.distributed || 0, splits: c.splits || [], closedAt: c.ts };
    }
    fullRows(bid) {
      const old = (this.db.oldMonths || []).filter(o => o.branchId === bid).map(o => Object.assign({ old: true }, o, { grossPct: o.netSales ? r2(o.gross / o.netSales * 100) : 0, netPct: o.netSales ? r2(o.net / o.netSales * 100) : 0 }));
      const live = this.db.monthCloses.filter(c => c.branchId === bid).map(c => this.fullRow(c));
      const fm = this.firstMonth(bid);
      return old.filter(o => !fm || o.ym < fm.ym).concat(live).sort((a, b) => a.ym < b.ym ? -1 : 1);
    }
    // old months (before the program) typed by hand — for viewing only
    saveOldMonth(userId, bid, d) {
      const u = this.user(userId); if (!u || !this.can(u, 'repFull')) throw new Error('مش مسموحلك');
      if (!/^\d{4}-\d{2}$/.test(d.ym || '')) throw new Error('اختار الشهر');
      const fm = this.firstMonth(bid); if (fm && d.ym >= fm.ym) throw new Error('الشهر ده على البرنامج، بيتحسب لوحده');
      const L = this.db.oldMonths || (this.db.oldMonths = []);
      const ks = ['total', 'goods', 'prevCash', 'dist', 'cashIn', 'assets', 'sunk', 'sales', 'cost', 'returns', 'retCost', 'netSales', 'netCost', 'gross', 'net', 'expenses', 'exitGoods', 'exitCash'];
      let o = L.find(x => x.branchId === bid && x.ym === d.ym);
      if (o && d.id && o.id !== d.id) throw new Error('الشهر ده متسجل قبل كده');
      if (!o && d.id) o = L.find(x => x.id === d.id);
      if (!o) { o = { id: uid(), branchId: bid }; L.push(o); }
      o.ym = d.ym; ks.forEach(k => { o[k] = d[k] === '' || d[k] == null ? (k.startsWith('exit') ? null : 0) : r2(d[k]); });
      if (!o.netSales) o.netSales = r2(o.sales - o.returns); if (!o.netCost) o.netCost = r2(o.cost - o.retCost);
      if (!o.gross) o.gross = r2(o.netSales - o.netCost); if (!o.net) o.net = r2(o.gross - o.expenses);
      if (!o.cashIn) o.cashIn = r2(o.prevCash - o.dist); if (!o.total) o.total = r2(o.goods + o.cashIn + o.assets + o.sunk);
      this.log(bid, userId, 'cash', 'edit', 'شهر قديم ' + o.ym + ' اتسجل في التقرير الشامل');
      this.changed('cash'); return o;
    }
    delOldMonth(userId, id) { const u = this.user(userId); if (!u || !this.can(u, 'repFull')) throw new Error('مش مسموحلك'); this.db.oldMonths = (this.db.oldMonths || []).filter(o => o.id !== id); this.changed('cash'); }
    // does the last old month's exit match the first working month's entry?
    reconcile(bid) {
      const fm = this.firstMonth(bid); if (!fm) return null;
      const last = (this.db.oldMonths || []).filter(o => o.branchId === bid && o.ym < fm.ym).sort((a, b) => a.ym < b.ym ? 1 : -1)[0]; if (!last) return null;
      const e = this.monthEntry(bid, fm.ym); if (!e) return null;
      const out = [];
      const chk = (l, want, got) => { if (want == null) return; const d = r2(got - want); if (Math.abs(d) >= 1) out.push({ l, want, got, diff: d }); };
      chk('قيمة البضاعة', last.exitGoods, e.goods);
      chk('الفلوس', last.exitCash, e.cashIn);
      // the profit of the last old month may have been given out before the start, so the total is made of what was typed after it
      if (last.exitGoods != null && last.exitCash != null) chk('إجمالي قيمة المحل', r2(last.exitGoods + last.exitCash + num(last.assets) + num(last.sunk)), e.total);
      return { last: last.ym, first: fm.ym, list: out };
    }
    // purchases of a month: totals, by supplier, by category, new codes, transfers
    purchaseReport(bid, ym) {
      this.needOld(ym);
      const inM = r => r.branchId === bid && r.status !== 'cancelled' && String(r.day || '').slice(0, 7) === ym;
      const buys = this.db.purchases.filter(r => inM(r) && (r.kind || 'buy') === 'buy');
      const R = { n: buys.length, qty: 0, total: 0, sup: {}, cat: {}, news: [], tin: { qty: 0, v: 0 }, tout: { qty: 0, v: 0 } };
      buys.forEach(p => p.lines.forEach(l => {
        const v = r2(l.qty * l.cost); R.qty += l.qty; R.total = r2(R.total + v);
        const s = l.supplier || 'من غير تاجر'; const S = R.sup[s] || (R.sup[s] = { name: s, qty: 0, v: 0 }); S.qty += l.qty; S.v = r2(S.v + v);
        const it = this.item(l.itemId); const c = it ? this.cat(it.catId) : null; const cn = c ? c.name : 'من غير فئة';
        const K = R.cat[cn] || (R.cat[cn] = { name: cn, qty: 0, v: 0 }); K.qty += l.qty; K.v = r2(K.v + v);
        if (l.isNew) R.news.push({ code: l.code, name: l.name, qty: l.qty });
      }));
      this.db.purchases.filter(r => inM(r) && (r.kind === 'transfer_in' || r.kind === 'transfer_out')).forEach(p => p.lines.forEach(l => { const T = p.kind === 'transfer_in' ? R.tin : R.tout; T.qty += l.qty; T.v = r2(T.v + l.qty * l.cost); }));
      const srt = o => Object.values(o).sort((a, b) => b.v - a.v);
      return Object.assign(R, { sup: srt(R.sup), cat: srt(R.cat) });
    }
    // returns of a month: totals, exchanges, reasons, codes, categories, sellers
    returnReport(bid, ym) {
      this.needOld(ym);
      const L = this.db.returns.filter(r => r.branchId === bid && r.status === 'ok' && String(r.day || '').slice(0, 7) === ym);
      const sales = r2(this.db.invoices.filter(i => i.branchId === bid && i.status === 'ok' && String(i.day || '').slice(0, 7) === ym).reduce((a, i) => a + i.total, 0));
      const R = { n: L.length, qty: 0, refund: 0, sales, ex: { n: 0, diff: 0 }, old: 0, why: {}, code: {}, cat: {}, seller: {} };
      L.forEach(rt => {
        R.refund = r2(R.refund + rt.refund); if (rt.old) R.old++;
        R.why[rt.reason || '—'] = (R.why[rt.reason || '—'] || 0) + 1;
        if (rt.exchangeInvoiceId) { const ex = this.invoice(rt.exchangeInvoiceId); if (ex && ex.status === 'ok') { R.ex.n++; R.ex.diff = r2(R.ex.diff + ex.total - rt.refund); } }
        rt.lines.forEach(l => {
          R.qty += l.qty; const v = r2(l.qty * l.price);
          const C0 = R.code[l.code] || (R.code[l.code] = { name: l.code + (l.name ? ' — ' + l.name : ''), qty: 0, v: 0 }); C0.qty += l.qty; C0.v = r2(C0.v + v);
          const it = this.item(l.itemId); const c = it ? this.cat(it.catId) : null; const cn = c ? c.name : 'من غير فئة';
          const K = R.cat[cn] || (R.cat[cn] = { name: cn, qty: 0, v: 0 }); K.qty += l.qty; K.v = r2(K.v + v);
          if (!rt.old && !rt.own) { const sn = rt.sellerName || (this.user(rt.sellerId) || {}).name || '—'; const S = R.seller[sn] || (R.seller[sn] = { name: sn, qty: 0, v: 0 }); S.qty += l.qty; S.v = r2(S.v + v); }
        });
      });
      const srt = o => Object.values(o).sort((a, b) => b.qty - a.qty || b.v - a.v);
      return Object.assign(R, { pct: sales ? r2(R.refund / sales * 100) : 0, why: Object.keys(R.why).map(k => ({ name: k, n: R.why[k] })).sort((a, b) => b.n - a.n), code: srt(R.code).slice(0, 10), cat: srt(R.cat), seller: srt(R.seller) });
    }
    expenseReport(bid, ym) {
      const [from, to] = this.monthRange(ym); this.needOld(from);
      const list = this.db.expenses.filter(e => e.branchId === bid && e.status === 'ok' && e.day >= from && e.day <= to).sort((a, b) => a.ts - b.ts);
      const g = {}; list.forEach(e => { const k = e.catName + (e.asset ? '|a' : ''); const x = g[k] || (g[k] = { name: e.catName, amount: 0, asset: !!e.asset, n: 0 }); x.amount += e.amount; x.n++; });
      const rows = Object.values(g).map(x => (x.amount = r2(x.amount), x)).sort((a, b) => b.amount - a.amount);
      return { ym, rows, list, total: r2(list.reduce((a, e) => a + e.amount, 0)) };
    }
    laterAssets(bid) { this.needOld(''); return this.db.expenses.filter(e => e.branchId === bid && e.status === 'ok' && e.asset).sort((a, b) => b.ts - a.ts); }
    distributions(bid) { return this.db.monthCloses.filter(c => c.branchId === bid && c.distributed > 0).sort((a, b) => a.ym < b.ym ? 1 : -1); }
    // sales dashboard for a month
    dashboard(bid, ym, staleDays) {
      // a month that is still running is compared with the same days of the other months (day 1-10 with day 1-10)
      const td = this.today(bid), part = ym === td.slice(0, 7) && td < this.monthRange(ym)[1] ? td.slice(8) : '';
      const mr = y => { const [f, t] = this.monthRange(y); const c = y + '-' + part; return this.report(bid, f, part && c < t ? c : t); };
      const ly = (Number(ym.slice(0, 4)) - 1) + ym.slice(4);
      const cur = mr(ym), prev = mr(this.prevYm(ym)), last = mr(ly);
      const [from, to] = this.monthRange(ym); this.needOld(from);
      const wd = Array(7).fill(0), hr = Array(24).fill(0);
      this.db.invoices.forEach(i => { if (i.branchId !== bid || i.status !== 'ok' || i.day < from || i.day > to) return; wd[parseYmd(i.day).getDay()] += i.total; hr[cairoParts(i.ts).h] += i.total; });
      const tNow = now(), days = num(staleDays) || 60;
      const lastSold = {}, firstIn = {}, C = this.old(); if (C) this.items(bid).forEach(i => { const y = C.items[i.id]; if (!y) return; if (y[5]) lastSold[i.id] = y[5]; if (y[6]) firstIn[i.id] = y[6]; }); this.db.invoices.forEach(i => { if (i.branchId === bid && i.status === 'ok') i.lines.forEach(l => { if (!lastSold[l.itemId] || i.ts > lastSold[l.itemId]) lastSold[l.itemId] = i.ts; }); });
      this.db.moves.forEach(m => { if (m.branchId === bid && m.qty > 0 && (!firstIn[m.itemId] || m.ts < firstIn[m.itemId])) firstIn[m.itemId] = m.ts; });
      const stale = this.items(bid).filter(i => i.qty > 0 && tNow - (lastSold[i.id] || firstIn[i.id] || i.createdAt || tNow) >= days * 86400000)
        .map(i => ({ id: i.id, code: i.code, name: i.name, qty: i.qty, value: r2(i.qty * i.cost), since: lastSold[i.id] || null })).sort((a, b) => b.value - a.value);
      const sold30 = {}; const since30 = tNow - 30 * 86400000;
      this.db.invoices.forEach(i => { if (i.branchId === bid && i.status === 'ok' && i.ts >= since30) i.lines.forEach(l => { sold30[l.itemId] = (sold30[l.itemId] || 0) + l.qty - (l.ret || 0); }); });
      const fast = this.items(bid).filter(i => (sold30[i.id] || 0) >= 3 && i.qty < (sold30[i.id] || 0) / 2)
        .map(i => ({ id: i.id, code: i.code, name: i.name, qty: i.qty, rate: sold30[i.id] })).sort((a, b) => (a.qty / a.rate) - (b.qty / b.rate));
      const cats = Object.keys(cur.byCat).map(k => ({ name: k, qty: cur.byCat[k].qty, sales: r2(cur.byCat[k].sales), profit: r2(cur.byCat[k].profit), pct: cur.byCat[k].sales ? r2(cur.byCat[k].profit / cur.byCat[k].sales * 100) : 0 })).sort((a, b) => b.sales - a.sales);
      const sellers = Object.values(cur.bySeller).map(x => ({ name: x.name, invoices: x.invoices, pieces: x.pieces - x.retPieces, sales: r2(x.sales - x.returns), avg: x.invoices ? Math.round(x.sales / x.invoices) : 0, retPct: x.sales ? r2(x.returns / x.sales * 100) : 0 })).sort((a, b) => b.sales - a.sales);
      const k = R => ({ net: R.netSales, inv: R.invoices, pieces: R.pieces - R.retPieces, avg: R.invoices ? Math.round(R.sales / R.invoices) : 0, ppi: R.invoices ? r2((R.pieces) / R.invoices) : 0 });
      return { ym, cur: k(cur), prev: k(prev), last: k(last), wd, hr, stale, staleValue: r2(stale.reduce((a, x) => a + x.value, 0)), fast, cats, sellers, days, part: Number(part) || 0 };
    }

    // ================= HR: who came, when, and what his day is worth. It only tells: nothing here touches the drawer, the safe or the profit =================
    hrOn(bid) { return !!this.db.settings['hr_' + bid]; }
    hrAny() { return this.db.branches.some(b => this.hrOn(b.id)); }
    hrStaff(all) { return (this.db.hrStaff || []).filter(s => all || !s.gone); }
    hrPerson(id) { return (this.db.hrStaff || []).find(s => s.id === id) || null; }
    hrDay(sid, day) { return (this.db.hrDays || []).find(r => r.sid === sid && r.day === day) || null; }
    _hrOwner(userId) { const u = this.user(userId); if (!u || u.role !== 'owner') throw new Error('لأصحاب المحل بس'); return u; }
    // the start and the end of a day of work. s = [in, out, lunch minutes, wage]
    hrSpan(day, s) { const a = cairoToTs(day + 'T' + s[0]), z = cairoToTs((s[1] <= s[0] ? addDays(day, 1) : day) + 'T' + s[1]); return [a, z]; }
    // everything by the minute. Staying later makes up for coming late; what is more than that isn't counted
    hrCalc(r, t) {
      const M = x => Math.floor(x / 60000), [a, z] = this.hrSpan(r.day, r.s), total = M(z) - M(a), wage = num(r.s[3]), o = { a, z, total, wage, late: 0, lunch: 0, early: 0, over: 0, made: 0, net: 0, work: 0, pay: null, st: 'done' };
      if (!r.i) { o.st = 'none'; return o; }
      o.late = Math.max(0, M(r.i) - M(a)); if (r.l && r.b) o.lunch = Math.max(0, M(r.b) - M(r.l) - num(r.s[2]));
      if (!r.o) { o.st = (t || now()) < z + 3 * 3600000 ? 'open' : 'miss'; return o; }
      if (r.l && !r.b) { o.st = 'lunch'; return o; } // he went to lunch and never said he was back: the owner completes it
      o.early = Math.max(0, M(z) - M(r.o)); o.over = Math.max(0, M(r.o) - M(z)); o.made = Math.min(o.over, o.late + o.lunch);
      o.net = Math.min(total, o.late + o.lunch + o.early - o.made); o.work = total - o.net; o.pay = total > 0 ? r2(wage * o.work / total) : 0; return o;
    }
    // the day of work a moment belongs to: today, or yesterday when his shift runs past midnight
    hrDayAt(s, t) { const d = cymd(t), y = addDays(d, -1), [a, z] = this.hrSpan(d, s); if (t >= a - 4 * 3600000) return d; const [b, c] = this.hrSpan(y, s); return t >= b && t < c ? y : d; }
    // can he sign this now? gives the record it goes to (null = a new one), or says why not
    hrCheck(sid, k, t) {
      const s = this.hrPerson(sid); if (!s || s.gone) throw new Error('الموظف ده مش موجود'); t = t || now();
      const tm = x => { const p = cairoParts(x); return (p.h % 12 || 12) + ':' + pad(p.mi) + (p.h < 12 ? ' ص' : ' م'); };
      if (k === 'i') { const r = this.hrDay(sid, this.hrDayAt([s.in, s.out, s.br, s.wage], t)); if (r && r.i) throw new Error('حضورك متسجل النهارده الساعة ' + tm(r.i)); return r; }
      let r = null; (this.db.hrDays || []).forEach(x => { if (x.sid === sid && x.i && x.i <= t + 60000 && t - x.i < 20 * 3600000 && (!r || x.i > r.i)) r = x; });
      if (!r) throw new Error('لازم تسجّل حضور الأول'); if (r.o) throw new Error('انصرافك متسجل خلاص الساعة ' + tm(r.o));
      if (k === 'l') { if (r.l) throw new Error(r.b ? 'وقت الغداء بتاعك النهارده خلص' : 'إنت متسجل في الغداء من الساعة ' + tm(r.l)); }
      else if (k === 'b') { if (!r.l) throw new Error('ما سجّلتش ذهاب للغداء'); if (r.b) throw new Error('رجوعك متسجل الساعة ' + tm(r.b)); }
      else if (k !== 'o') throw new Error('عملية مش معروفة');
      return r;
    }
    // d: { sid, k: i in / l to lunch / b back / o out, branchId, userId, own: an owner signs for him, pc: on the shop's PC, face: ok / no / none / first, img, fd }
    hrSign(d) {
      const u = this.user(d.userId), t = now(); if (!u || u.role === 'viewer') throw new Error('مش مسموحلك');
      if (!this.hrOn(d.branchId)) throw new Error('قسم الـ HR مقفول في الفرع ده');
      const own = !!d.own && u.role === 'owner'; if (!own && !d.pc) throw new Error('الإمضاء من كمبيوتر المحل بس');
      const s = this.hrPerson(d.sid); let r = this.hrCheck(d.sid, d.k, t);
      if (!r) { const day = this.hrDayAt([s.in, s.out, s.br, s.wage], t); r = this.stamp({ id: s.id + '_' + day, sid: s.id, day, s: [s.in, s.out, s.br, s.wage], w: {} }); this.db.hrDays.push(r); }
      r[d.k] = t; r.w = r.w || {}; r.w[d.k] = [d.branchId, own ? u.id : '', own ? 'own' : ['ok', 'no', 'none', 'first'].includes(d.face) ? d.face : 'none']; this.stamp(r);
      if (!own && d.img) {
        if (d.face === 'first' && !s.ref) { s.ref = d.img; s.fd = d.fd || ''; s.rs = 'wait'; s.rt = t; this.stamp(s); }
        if (d.face === 'no') { this.db.hrFlags.push(this.stamp({ id: uid(), sid: s.id, day: r.day, k: d.k, ts: t, branchId: d.branchId, img: d.img })); if (this.db.hrFlags.length > 60) this.db.hrFlags.splice(0, this.db.hrFlags.length - 60); }
      }
      this.changed('hr'); return r;
    }
    // the owner sees the photo that didn't match: it is erased
    hrFlagSeen(userId, id) { this._hrOwner(userId); const i = this.db.hrFlags.findIndex(f => f.id === id); if (i < 0) return; this.db.hrFlags.splice(i, 1); this.changed('hr'); }
    // the photo an employee is compared with: approved, or taken again at his next signing
    hrRef(userId, sid, ok, bid) {
      this._hrOwner(userId); const s = this.hrPerson(sid); if (!s || !s.ref) return; if (ok) s.rs = 'ok'; else { delete s.ref; delete s.fd; delete s.rs; delete s.rt; } this.stamp(s);
      this.log(bid || (this.db.branches[0] || {}).id, userId, 'hr', 'edit', (ok ? 'وافق على صورة ' : 'طلب صورة جديدة لـ ') + s.name, { title: s.name, changes: [{ l: 'الصورة المرجعية', t: ok ? 'اتوافق عليها' : 'هتتاخد من جديد' }] }); this.changed('hr');
    }
    hrSaveStaff(userId, d, bid) {
      this._hrOwner(userId); const name = String(d.name || '').trim().slice(0, 40), T = /^([01]\d|2[0-3]):[0-5]\d$/; if (!name) throw new Error('اكتب اسم الموظف');
      if (!T.test(d.in) || !T.test(d.out)) throw new Error('اكتب ميعاد الحضور والانصراف'); if (d.in === d.out) throw new Error('ميعاد الحضور زي ميعاد الانصراف');
      const br = Math.round(num(d.br)), wage = r2(d.wage), [a, z] = this.hrSpan('2027-01-15', [d.in, d.out]); if (br < 0 || br * 60000 >= z - a) throw new Error('مدة الغداء مش مظبوطة'); if (wage < 0) throw new Error('اليومية مش مظبوطة');
      let s = d.id ? this.hrPerson(d.id) : null; if (d.id && !s) throw new Error('الموظف ده مش موجود');
      const same = this.hrStaff(true).find(x => normName(x.name) === normName(name) && (!s || x.id !== s.id)); if (same && (s || !same.gone)) throw new Error('فيه موظف بنفس الاسم');
      const B = bid || (this.db.branches[0] || {}).id, back = !s && same; if (back) s = same;
      const L = [['name', 'الاسم'], ['in', 'ميعاد الحضور'], ['out', 'ميعاد الانصراف'], ['br', 'مدة الغداء (دقيقة)'], ['wage', 'اليومية']], n = { name, in: d.in, out: d.out, br, wage };
      if (s) { const ch = L.filter(([k]) => s[k] !== n[k]).map(([k, l]) => ({ l, f: s[k], t: n[k] })); Object.assign(s, n); if (back) { delete s.gone; s.from = cymd(now()); ch.unshift({ l: 'الموظف', t: 'رجع' }); } this.stamp(s); if (!ch.length) return s; this.log(B, userId, 'hr', 'edit', 'موظف: ' + name, { title: name, changes: ch }); }
      else { s = this.stamp(Object.assign({ id: uid(), from: cymd(now()), ts: now() }, n)); this.db.hrStaff.push(s); this.log(B, userId, 'hr', 'add', 'إضافة موظف: ' + name, { title: name, changes: L.slice(1).map(([k, l]) => ({ l, t: n[k] })) }); }
      this.changed('hr'); return s;
    }
    hrDropStaff(userId, id, bid) { this._hrOwner(userId); const s = this.hrPerson(id); if (!s || s.gone) return; s.gone = cymd(now()); this.stamp(s); this.log(bid || (this.db.branches[0] || {}).id, userId, 'hr', 'delete', 'شال الموظف: ' + s.name, { title: s.name, changes: [{ l: 'الموظف', t: 'اتشال، وسجله موجود' }] }); this.changed('hr'); }
    // the owner corrects a day. v = { i, l, b, o } as HH:MM, '' = not there. Nothing at all = he didn't come
    hrEdit(userId, sid, day, v, bid) {
      this._hrOwner(userId); const s = this.hrPerson(sid); if (!s) throw new Error('الموظف ده مش موجود'); if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) throw new Error('اليوم مش مظبوط');
      const old = this.hrDay(sid, day), S = old ? old.s : [s.in, s.out, s.br, s.wage], [a] = this.hrSpan(day, S), hm = x => x ? cairoInput(x).slice(11) : '', N = {}, ch = [], n12 = x => { if (!x) return '—'; const h = +x.slice(0, 2); return (h % 12 || 12) + x.slice(2) + (h < 12 ? ' ص' : ' م'); };
      [['i', 'حضور'], ['l', 'ذهاب للغداء'], ['b', 'عودة من الغداء'], ['o', 'انصراف']].forEach(([k, l]) => {
        const x = String(v[k] || '').slice(0, 5), was = old ? old[k] : 0; if (x === hm(was)) { if (was) N[k] = was; return; }
        ch.push({ l, f: n12(hm(was)), t: n12(x), k }); if (!x) return; if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(x)) throw new Error('ميعاد ' + l + ' مش مظبوط');
        let t = cairoToTs(day + 'T' + x); if (t < a - 6 * 3600000) t = cairoToTs(addDays(day, 1) + 'T' + x); if (t > now() + 60000) throw new Error('ميعاد ' + l + ' لسه ما جاش'); N[k] = t;
      });
      if (!ch.length) return old; if (!N.i && (N.l || N.b || N.o)) throw new Error('اكتب ميعاد الحضور'); if (N.b && !N.l) throw new Error('اكتب ميعاد الذهاب للغداء');
      let p = 0; [['i', 'الحضور'], ['l', 'الذهاب للغداء'], ['b', 'العودة من الغداء'], ['o', 'الانصراف']].forEach(([k, l]) => { if (!N[k]) return; if (N[k] < p) throw new Error('ميعاد ' + l + ' قبل اللي قبله'); p = N[k]; });
      const B = bid || (this.db.branches[0] || {}).id; let r = old; if (!N.i) { this.db.hrDays.splice(this.db.hrDays.indexOf(old), 1); r = null; }
      else { if (!r) { r = { id: sid + '_' + day, sid, day, s: S, w: {} }; this.db.hrDays.push(r); } r.w = r.w || {}; ['i', 'l', 'b', 'o'].forEach(k => { if (N[k]) r[k] = N[k]; else { delete r[k]; delete r.w[k]; } }); ch.forEach(c => { if (N[c.k]) r.w[c.k] = [B, userId, 'edit']; }); this.stamp(r); }
      this.log(B, userId, 'hr', 'edit', 'حضور ' + s.name + ' ' + day, { title: s.name + ' — ' + day.split('-').reverse().join('-'), hr: sid + '_' + day, changes: ch.map(({ l, f, t }) => ({ l, f, t })) }); this.changed('hr'); return r;
    }
    hrSet(userId, bids, on) {
      this._hrOwner(userId); const S = this.db.settings; let n = 0;
      (bids || []).forEach(b => { const br = this.branch(b); if (!br || !!S['hr_' + b] === !!on) return; if (on) S['hr_' + b] = 1; else delete S['hr_' + b]; n++; this.log(b, userId, 'settings', 'edit', 'قسم الـ HR: ' + (on ? 'اتفعّل' : 'اتقفل')); });
      if (n) this.changed('settings');
    }
    // the log: every employee on every day somebody signed in (a day nobody did = the shop was closed, or the section was off)
    hrRows(from, to, sid) {
      const D = {}, t = now(), today = cymd(t); (this.db.hrDays || []).forEach(r => { if (r.day >= from && r.day <= to) (D[r.day] = D[r.day] || {})[r.sid] = r; });
      const out = []; Object.keys(D).sort().reverse().forEach(day => this.hrStaff(true).forEach(s => {
        if (sid && s.id !== sid) return; const r = D[day][s.id]; if (r) { out.push({ day, s, r, c: this.hrCalc(r, t) }); return; }
        if (day < s.from || (s.gone && day >= s.gone)) return; const [a] = this.hrSpan(day, [s.in, s.out]); out.push({ day, s, r: null, c: null, wait: day >= today && t < a + 4 * 3600000 });
      })); return out;
    }
    // what waits for the owner: a day without its end (or without the way back from lunch), in the last 30 days
    hrMissing() { const t = now(), f = addDays(cymd(t), -30); return (this.db.hrDays || []).filter(r => r.day >= f && r.i).map(r => ({ r, c: this.hrCalc(r, t), s: this.hrPerson(r.sid) })).filter(x => x.s && (x.c.st === 'miss' || x.c.st === 'lunch')).sort((a, b) => b.r.i - a.r.i); }

    // ================= MISC =================
    itemMoves(itemId) { return this.db.moves.filter(m => m.itemId === itemId).sort((a, b) => b.ts - a.ts); }
    unread(bid) { return this.db.notifs.filter(n => n.branchId === bid && !n.read).length; }
    wipeAll(userId, seed) {
      const user = this.user(userId); if (!this.isMain(user)) throw new Error('لصاحب البرنامج بس');
      const keepUsers = this.db.users; const keepSettings = this.db.settings;
      const fresh = freshDb(null); fresh.settings = keepSettings; fresh.users = keepUsers;
      fresh.categories = this.db.categories; fresh.expenseCats = this.db.expenseCats; fresh.hrStaff = this.db.hrStaff || [];
      while (fresh.branches.length < this.db.branches.length) { const o = this.db.branches[fresh.branches.length]; fresh.branches.push(mkBranch(o.id, o.name)); }
      fresh.branches.forEach((b, i) => { const old = this.db.branches[i]; if (old) { b.name = old.name; b.address = old.address; b.phone = old.phone; b.links = old.links; b.footer = old.footer; b.hours = old.hours; b.returnDays = old.returnDays; b.targets = old.targets; b.codeStats = old.codeStats; b.logo = old.logo; b.returnReasons = old.returnReasons; b.partners = old.partners; b.founding = old.founding; b.excludedCustomers = old.excludedCustomers; } });
      this.db = fresh; this.migrate(); this.changed('all');
    }
  }

  const API = { VIEW_PERMS, SEE_SCREENS, setCtx, setClock, setClockSrc, clockAdj, clock, sha256, toEn, OWNER_ONLY, normName, findSimilar, cairoParts, cairoInput, cairoToTs, egyptOffset, tsLabel, EDIT_COLS, cymd, Core, freshDb, hashPin, moveKind, sigAdd, mutators, idTime, PIN_MIN, codeCmp, codeParts, PERMS, ROLE_NAMES, ROLE_DEFAULTS, r2, num, uid, ymd, parseYmd, addDays, daysBetween, normCode };
  if (typeof module !== 'undefined' && module.exports) module.exports = API; else G.CashierCore = API;
})(typeof window !== 'undefined' ? window : globalThis);
