/* Cashier UI toolkit: DOM helpers, router, sheets, dialogs, icons */
(function (G) {
  'use strict';
  const $ = (s, r) => (r || document).querySelector(s);

  function h(tag, props) {
    const el = document.createElement(tag);
    if (props) {
      for (const k in props) {
        const v = props[k];
        if (v == null || v === false) continue;
        if (k === 'class') el.className = v;
        else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
        else if (k === 'html') el.innerHTML = v;
        else if (k === 'text') el.textContent = v;
        else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
        else if (k === 'value') el.value = v;
        else if (v === true) el.setAttribute(k, '');
        else el.setAttribute(k, v);
      }
    }
    for (let i = 2; i < arguments.length; i++) add(el, arguments[i]);
    return el;
  }
  function add(el, c) {
    if (c == null || c === false) return;
    if (Array.isArray(c)) { c.forEach(x => add(el, x)); return; }
    if (c instanceof Node) el.appendChild(c); else el.appendChild(document.createTextNode(String(c)));
  }

  // ---------- icons (inline svg, stroke style) ----------
  const P = {
    home: 'M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z',
    cart: 'M3 4h2l2.4 11.2a1 1 0 0 0 1 .8h9.2a1 1 0 0 0 1-.8L21 8H6.2M9 20.5a.5.5 0 1 0 0-1 .5.5 0 0 0 0 1zm9 0a.5.5 0 1 0 0-1 .5.5 0 0 0 0 1z',
    box: 'M21 8 12 3 3 8v8l9 5 9-5zM3 8l9 5 9-5M12 13v8',
    chart: 'M4 20V10m6 10V4m6 16v-7m4 7H2',
    menu: 'M4 6h16M4 12h16M4 18h16',
    back: 'M9 5l7 7-7 7',
    bell: 'M6 16V11a6 6 0 1 1 12 0v5l2 2H4zM10 20a2 2 0 0 0 4 0',
    plus: 'M12 5v14M5 12h14',
    minus: 'M5 12h14',
    search: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zm9 3-4.2-4.2',
    x: 'M6 6l12 12M18 6 6 18',
    ret: 'M9 14 4 9l5-5M4 9h11a5 5 0 0 1 0 10h-3',
    wallet: 'M3 7a2 2 0 0 1 2-2h13v4M3 7v11a2 2 0 0 0 2 2h15V9H5a2 2 0 0 1-2-2zm14 7h.01',
    money: 'M3 6h18v12H3zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM6 9v.01M18 15v.01',
    truck: 'M3 6h11v10H3zM14 9h4l3 3v4h-7M7 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4zm10 0a2 2 0 1 0 0-4 2 2 0 0 0 0 4z',
    lock: 'M6 11h12v9H6zM8 11V8a4 4 0 0 1 8 0v3',
    unlock: 'M6 11h12v9H6zM8 11V8a4 4 0 0 1 7.7-1.5',
    users: 'M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM2 21a7 7 0 0 1 14 0M17 11a3 3 0 1 0 0-6M22 21a6 6 0 0 0-4-5.7',
    user: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0',
    gear: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z',
    list: 'M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01',
    receipt: 'M5 3h14v18l-3-2-2 2-2-2-2 2-2-2-3 2zM9 8h6M9 12h6',
    target: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zm0-4a5 5 0 1 0 0-10 5 5 0 0 0 0 10zm0-4a1 1 0 1 0 0-2 1 1 0 0 0 0 2z',
    note: 'M4 4h16v12l-4 4H4zM16 20v-4h4M8 9h8M8 13h5',
    calendar: 'M4 6h16v14H4zM4 10h16M8 3v4M16 3v4',
    shield: 'M12 3 4 6v6c0 5 3.5 8 8 9 4.5-1 8-4 8-9V6z',
    backup: 'M12 3v12m0 0 4-4m-4 4-4-4M4 17v3h16v-3',
    share: 'M18 8a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM6 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zm12 7a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM8.6 13.5l6.8 4M15.4 6.5l-6.8 4',
    swap: 'M7 4 3 8l4 4M3 8h14M17 20l4-4-4-4M21 16H7',
    trash: 'M4 7h16M10 11v6M14 11v6M5 7l1 13h12l1-13M9 7V4h6v3',
    edit: 'M4 20h4L19 9l-4-4L4 16zM14 6l4 4',
    check: 'M5 12l5 5L20 7',
    store: 'M3 9l2-5h14l2 5M3 9v11h18V9M3 9h18M9 20v-6h6v6',
    drawer: 'M4 4h16v7H4zM4 11v9h16v-9M10 7.5h4M10 15.5h4',
    logout: 'M15 4h4v16h-4M10 8l-4 4 4 4M6 12h10',
    alert: 'M12 3 2 20h20zM12 10v4m0 3v.01',
    clock: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zm0-13v5l3 2',
    tag: 'M3 12V3h9l9 9-9 9zM8 8h.01',
    count: 'M9 5H5v4M15 5h4v4M9 19H5v-4M15 19h4v-4M9 12h6',
    founding: 'M3 21h18M5 21V10l7-6 7 6v11M10 21v-6h4v6',
    sun: 'M12 17a5 5 0 1 0 0-10 5 5 0 0 0 0 10zM12 1v2m0 18v2M4.2 4.2l1.4 1.4m12.8 12.8 1.4 1.4M1 12h2m18 0h2M4.2 19.8l1.4-1.4M18.4 5.6l1.4-1.4',
    pie: 'M21 12A9 9 0 1 1 12 3v9z M14 3.3A9 9 0 0 1 20.7 10H14z',
    chev: 'M15 6l-6 6 6 6',
    eye: 'M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z',
    eyeoff: 'M3 3l18 18 M10.6 5.1A10.8 10.8 0 0 1 12 5c6.5 0 10 7 10 7a17 17 0 0 1-3.2 4.2 M6.6 6.6C3.8 8.4 2 12 2 12s3.5 7 10 7a10 10 0 0 0 5.4-1.6 M9.9 9.9a3 3 0 0 0 4.2 4.2',
    hand: 'M2 11l4-4 3 1 3-2 3 1 4-1 3 4 M6 7l-4 4 5 6 2-1 M12 9l-3 3a1.6 1.6 0 0 0 2.3 2.2l1.7-1.2 4.5 3.5 2.5-2.5 M14.5 15.5l-1.5 1.5 M11.5 16.5l-1 1',
    trend: 'M3 17l6-6 4 4 8-8 M15 7h6v6',
    dots: 'M5 13a1 1 0 1 0 0-2 1 1 0 0 0 0 2zm7 0a1 1 0 1 0 0-2 1 1 0 0 0 0 2zm7 0a1 1 0 1 0 0-2 1 1 0 0 0 0 2z'
  };
  function icon(name, cls) {
    const ns = 'http://www.w3.org/2000/svg';
    const s = document.createElementNS(ns, 'svg');
    s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('fill', 'none'); s.setAttribute('stroke', 'currentColor');
    s.setAttribute('stroke-width', '1.9'); s.setAttribute('stroke-linecap', 'round'); s.setAttribute('stroke-linejoin', 'round');
    if (cls) s.setAttribute('class', cls);
    (P[name] || P.box).split(' M').forEach((d, i) => { const p = document.createElementNS(ns, 'path'); p.setAttribute('d', (i ? 'M' : '') + d); s.appendChild(p); });
    return s;
  }

  // ---------- formatting ----------
  const fmt = n => { n = Number(n) || 0; return n.toLocaleString('en-US', { maximumFractionDigits: 2 }); };
  const money = n => fmt(n) + ' ج';
  const fmtJ = n => fmt(n) + ' ج';
  const DAYS = ['الأحد', 'الإثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
  const MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
  const dayName = s => { const [y, m, d] = s.split('-').map(Number); return DAYS[new Date(y, m - 1, d).getDay()]; };
  const dayLabel = s => { const [y, m, d] = s.split('-').map(Number); return dayName(s) + ' ' + d + ' ' + MONTHS[m - 1]; };
  const CP = ts => (G.CashierCore && G.CashierCore.cairoParts ? G.CashierCore.cairoParts(ts) : (d => ({ y: d.getFullYear(), m: d.getMonth() + 1, d: d.getDate(), h: d.getHours(), mi: d.getMinutes() }))(new Date(ts)));
  const timeStr = ts => { const p = CP(ts); let hh = p.h; const ap = hh < 12 ? 'ص' : 'م'; hh = hh % 12 || 12; return hh + ':' + String(p.mi).padStart(2, '0') + ' ' + ap; };
  const dmy = s => { if (!s) return ''; const [y, m, d] = String(s).split('-'); return '\u2066' + d + '-' + m + '-' + y + '\u2069'; };
  const dateTime = ts => { const p = CP(ts); return '\u2066' + String(p.d).padStart(2, '0') + '-' + String(p.m).padStart(2, '0') + '-' + p.y + '\u2069 — ' + timeStr(ts); };
  const monthLabel = ym => { const [y, m] = ym.split('-').map(Number); return MONTHS[m - 1] + ' ' + y; };

  // ---------- haptics ----------
  const vib = ms => { try { if (G.Android && G.Android.vibrate && document.body.dataset.haptic !== 'off') G.Android.vibrate(ms || 12); } catch (e) { } };

  // ---------- overlays ----------
  const overlays = [];
  function closeTop() { const o = overlays.pop(); if (o) { o.close(true); return true; } return false; }
  function sheet(title, build, opts) {
    opts = opts || {};
    const ov = h('div', { class: 'ov' });
    const body = h('div', { class: 'sb' });
    const sh = h('div', { class: 'sheet' }, h('div', { class: 'grab' }), title ? h('div', { class: 'sh' }, title) : null, body);
    const ctl = {
      el: sh, body,
      close(fromBack) {
        const i = overlays.indexOf(ctl); if (i >= 0) overlays.splice(i, 1);
        ov.classList.add('out'); sh.classList.add('out');
        setTimeout(() => { ov.remove(); sh.remove(); }, 260);
        if (opts.onClose) opts.onClose(fromBack);
      },
      refresh() { const a = sh.scrollTop, b = body.scrollTop; body.innerHTML = ''; add(body, build(ctl)); sh.scrollTop = a; body.scrollTop = b; }
    };
    ov.addEventListener('click', () => ctl.close());
    let sy = null, dy = 0;
    sh.querySelector('.grab').addEventListener('touchstart', e => { sy = e.touches[0].clientY; });
    sh.addEventListener('touchmove', e => { if (sy == null) return; dy = Math.max(0, e.touches[0].clientY - sy); sh.style.transform = 'translateY(' + dy + 'px)'; }, { passive: true });
    sh.addEventListener('touchend', () => { if (sy == null) return; if (dy > 90) ctl.close(); else sh.style.transform = ''; sy = null; dy = 0; });
    add(body, build(ctl));
    document.body.append(ov, sh); overlays.push(ctl);
    return ctl;
  }
  function dialog(title, msg, buttons) {
    return new Promise(res => {
      const ov = h('div', { class: 'ov top' });
      const btns = h('div', { class: 'btns' });
      const d = h('div', { class: 'dlg' }, h('h3', { text: title }), msg ? h('p', { text: msg }) : null, btns);
      const ctl = { close(fromBack) { const i = overlays.indexOf(ctl); if (i >= 0) overlays.splice(i, 1); ov.classList.add('out'); d.classList.add('out'); setTimeout(() => { ov.remove(); d.remove(); }, 220); if (fromBack) res(null); } };
      buttons.forEach(b => btns.appendChild(h('button', { class: 'btn ' + (b.cls || ''), onclick: () => { ctl.close(); res(b.v); } }, b.t)));
      ov.addEventListener('click', () => { ctl.close(); res(null); });
      document.body.append(ov, d); overlays.push(ctl);
    });
  }
  const confirmDlg = (title, msg, okText, danger) => dialog(title, msg, [{ t: 'إلغاء', v: false, cls: 'gray' }, { t: okText || 'تمام', v: true, cls: danger ? 'red' : '' }]);
  const alertDlg = (title, msg) => dialog(title, msg, [{ t: 'تمام', v: true }]);
  // two (or more) choices; first option is on the right (RTL), cancel by tapping outside
  const choiceDlg = (title, msg, opts) => dialog(title, msg, opts.map((o, i) => ({ t: o.t, v: o.v, cls: o.danger ? 'red' : (i === 0 ? '' : 'soft') })));
  function prompt(title, label, opts) {
    opts = opts || {};
    return new Promise(res => {
      let val = opts.value || '';
      const inp = h('input', { class: 'inp' + (opts.big ? ' big' : ''), value: val, type: opts.type || 'text', inputmode: opts.inputmode || null, placeholder: opts.placeholder || '' });
      let done = false;
      const s = sheet(title, () => [h('div', { class: 'fld' }, label ? h('label', { text: label }) : null, inp),
        h('button', { class: 'btn block', onclick: () => { done = true; s.close(); res(inp.value); } }, opts.ok || 'تمام')], { onClose: () => { if (!done) res(null); } });
      setTimeout(() => inp.focus(), 350);
    });
  }
  let toastEl = null, toastT = 0;
  function toast(msg, ms) {
    if (toastEl) toastEl.remove();
    toastEl = h('div', { class: 'toast', text: msg }); document.body.appendChild(toastEl);
    clearTimeout(toastT); const el = toastEl;
    toastT = setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 260); }, ms || 2200);
  }

  // ---------- page scaffold ----------
  function page(opts) {
    // compact header: [back] [branch pill] [title pill] [action circles]
    const scroll = h('div', { class: 'scroll' + (opts.nav ? '' : ' nonav') });
    let hdr;
    if (opts.head) hdr = h('div', { class: 'chd' }, opts.head);
    else {
      const bcode = G.App && G.App.branchId ? G.App.brCode(G.App.branchId) : '';
      hdr = h('div', { class: 'chd' },
        opts.back ? h('button', { class: 'ci', onclick: () => G.App.back() }, icon('back')) : null,
        bcode && opts.branch !== false ? (G.App.brPill ? G.App.brPill('bp') : h('div', { class: 'bp' + (G.App.brHasLogo() ? ' lg' : '') }, G.App.brMark())) : null,
        h('div', { class: 'tp' + (opts.titleOn ? ' on' : '') + (opts.titleClick ? ' tap' : ''), 'data-perm': opts.titlePerm || null, onclick: opts.titleClick || null }, h('span', null, opts.title), opts.sub ? h('small', null, opts.sub) : null),
        (opts.actions || []).filter(Boolean));
    }
    const body = h('div', { class: 'stagger' }, opts.body || []);
    scroll.appendChild(body);
    const scr = h('div', { class: 'screen' }, hdr, scroll, opts.fab || null, opts.extra || null);
    scr._scroll = scroll;
    setTimeout(() => fitAll(scr), 0);
    return scr;
  }
  function circle(ic, onclick, title) { return h('button', { class: 'ci', onclick, title: title || null }, typeof ic === 'string' ? icon(ic) : ic); }
  // the list is drawn again under the finger, so the tap that comes when it is lifted must not choose anything
  let lpOff = null;
  function longPress(el, fn) {
    let t = 0, last = 0;
    const go = touch => { clearTimeout(t); if (Date.now() - last < 800) return; last = Date.now(); vib(25); fn();
      if (!touch) return; if (lpOff) lpOff();
      const eat = e => { e.stopPropagation(); e.preventDefault(); off(); }, up = () => setTimeout(off, 350), off = () => { document.removeEventListener('click', eat, true); window.removeEventListener('pointerup', up, true); window.removeEventListener('pointercancel', up, true); lpOff = null; };
      lpOff = off; document.addEventListener('click', eat, true); window.addEventListener('pointerup', up, true); window.addEventListener('pointercancel', up, true); };
    let touching = false;
    el.addEventListener('touchstart', () => { touching = true; clearTimeout(t); t = setTimeout(() => go(true), 550); }, { passive: true });
    el.addEventListener('touchmove', () => clearTimeout(t), { passive: true });
    ['touchend', 'touchcancel'].forEach(k => el.addEventListener(k, () => { touching = false; clearTimeout(t); }));
    el.addEventListener('contextmenu', e => { e.preventDefault(); go(touching); });
  }
  const CODE_COLORS = { B: 'cB', T: 'cT', S: 'cS', J: 'cJ', C: 'cC', X: 'cX', H: 'cH', D: 'cD', K: 'cK', R: 'cR', Z: 'cZ', P: 'cP', A: 'cA', F: 'cF', E: 'cE', TR: 'cTR' };
  function codeChip(code) { const c = String(code || ''); const k = c.startsWith('TR') ? 'TR' : c.charAt(0); return h('span', { class: 'cc ' + (CODE_COLORS[k] || 'cX') }, c); }
  function row(o) {
    // o: icon, color, title, sub, end, endSub, onclick, chev
    return h('div', { class: 'row' + (o.onclick ? ' tap' : ''), onclick: o.onclick || null },
      o.icon ? h('div', { class: 'ic ' + (o.color || 'c-blue') }, typeof o.icon === 'string' ? icon(o.icon) : o.icon) : null,
      h('div', { class: 'mid' }, h('div', { class: 'tt' }, o.title), o.sub ? h('div', { class: 'st' }, o.sub) : null),
      (o.end != null || o.endSub) ? h('div', { class: 'end ' + (o.endCls || '') }, o.end, o.endSub ? h('small', null, o.endSub) : null) : null,
      o.chev ? icon('chev', 'chev') : null,
      o.right || null);
  }
  const card = (children, cls) => h('div', { class: 'card ' + (cls || '') }, children);
  const listCard = rows => h('div', { class: 'card tight' }, rows);
  const sec = t => h('div', { class: 'sec', text: t });
  const kv = (k, v, cls) => h('div', { class: 'kv ' + (cls || '') }, h('span', { text: k }), h('b', null, v));
  const empty = (txt, ic) => h('div', { class: 'empty' }, icon(ic || 'box'), h('div', { text: txt }));
  function field(label, input) { return h('div', { class: 'fld' }, label ? h('label', { text: label }) : null, input); }
  function inp(o) {
    o = o || {};
    return h('input', { class: 'inp' + (o.big ? ' big' : ''), type: o.type || 'text', inputmode: o.num ? 'decimal' : (o.tel ? 'tel' : null), value: o.value != null ? o.value : '', placeholder: o.ph || '', oninput: o.oninput || null, onkeydown: o.onkeydown || null, maxlength: o.max || null });
  }
  function select(options, value, onchange) {
    const s = h('select', { class: 'inp', onchange: e => onchange && onchange(e.target.value) });
    options.forEach(o => { const op = h('option', { value: o.v }, o.t); if (String(o.v) === String(value)) op.selected = true; s.appendChild(op); });
    return s;
  }
  function seg(options, value, onchange) {
    const el = h('div', { class: 'seg' });
    options.forEach(o => el.appendChild(h('button', { class: o.v === value ? 'on' : '', onclick: () => { [...el.children].forEach(b => b.classList.remove('on')); el.children[options.indexOf(o)].classList.add('on'); vib(8); onchange(o.v); } }, o.t)));
    return el;
  }
  function chips(options, value, onchange) {
    const el = h('div', { class: 'chips' });
    options.forEach(o => el.appendChild(h('button', { class: 'chip' + (o.v === value ? ' on' : ''), onclick: e => { [...el.children].forEach(b => b.classList.remove('on')); e.currentTarget.classList.add('on'); vib(8); onchange(o.v); } }, o.t)));
    return el;
  }
  function sw(on, onchange) {
    const el = h('div', { class: 'sw' + (on ? ' on' : '') });
    el.addEventListener('click', e => { e.stopPropagation(); on = !on; el.classList.toggle('on', on); vib(10); onchange(on); });
    return el;
  }
  // big boxes: whole pounds only, and the text gets smaller until the whole number shows (never cut)
  const fmtB = n => fmt(Math.round(Number(n) || 0) || 0) + ' ج';
  function fit(el) {
    if (!el.isConnected || !el.clientWidth) return; el.style.fontSize = '';
    if (el.scrollWidth <= el.clientWidth) return; let z = parseFloat(getComputedStyle(el).fontSize) || 16;
    while (el.scrollWidth > el.clientWidth && z > 9) { z -= .5; el.style.fontSize = z + 'px'; }
  }
  const FIT = '.kpi .v,.ck b,.dt3 b,.shd .tot b,.b5 .v,.b2g .b:not(.nm) .v,.tot-box .v'; const fitAll = root => (root || document).querySelectorAll(FIT).forEach(fit);
  G.addEventListener('resize', () => fitAll());
  function countUp(el, to, fmtFn) {
    fmtFn = fmtFn || fmt; el.textContent = fmtFn(to); if (el.matches(FIT)) fit(el);
    if (document.body.classList.contains('anim-off') || !to) { el.textContent = fmtFn(to); return; }
    const dur = 650, t0 = performance.now();
    const step = t => { const p = Math.min(1, (t - t0) / dur); const e = 1 - Math.pow(1 - p, 3); el.textContent = fmtFn(Math.round(to * e * 100) / 100); if (p < 1) requestAnimationFrame(step); };
    requestAnimationFrame(step);
  }
  function bars(values, labels) {
    const max = Math.max(1, ...values);
    return h('div', null,
      h('div', { class: 'bars' }, values.map((v, i) => h('div', { class: 'b', style: { height: (v / max * 100) + '%', animationDelay: (i * 0.02) + 's' }, title: labels[i] + ': ' + fmt(v) }))),
      h('div', { class: 'bars-l' }, labels.map(l => h('span', { text: l }))));
  }
  function hbar(label, value, max, end) {
    return h('div', { style: { padding: '8px 2px' } },
      h('div', { style: { display: 'flex', justifyContent: 'space-between', fontSize: '14px' } }, h('span', { style: { fontWeight: 600 } }, label), h('b', null, end)),
      h('div', { class: 'hbar' }, h('i', { style: { width: Math.max(2, value / Math.max(1, max) * 100) + '%' } })));
  }


  // ---------- Excel-like data table ----------
  // cfg: { columns:[{k,t,num,fmt,w,sum}], rows:[obj], state:{}, onRow:fn, page:100, sums:true, onRows:fn(rows shown), pcs:true = pieces of what is filtered,
  //        tight:true = rows as tall as the writing, frame:true = a line around the rows of one operation (_id), while they stand together }
  // sum: true = the column is added up in the last row, or a function that gives what a row adds (cancelled rows add nothing)
  function dataTable(cfg) {
    const st = cfg.state || {}; st.f = st.f || {}; st.q = st.q || ''; st.limit = st.limit || (cfg.page || 100);
    const cols = cfg.columns;
    const wrap = h('div');
    const val = (r, c) => { const v = r[c.k]; return v == null ? '' : v; };
    const isMoney = c => c.money != null ? c.money : (c.num && !/عدد|قطع|القطع|رقم|كمية|الفواتير|%|نسبة|الكود|المتبقي|الباقي|مخزن|مشتريات$|مبيعات$|مرتجعات$/.test(String(c.t || '')));
    const show = (r, c) => c.fmt ? c.fmt(val(r, c), r) : (c.num ? (isMoney(c) && val(r, c) !== '' && val(r, c) != null ? fmt(val(r, c)) + ' ج' : fmt(val(r, c))) : String(val(r, c)));
    const q = h('input', { class: 'inp', placeholder: 'دوّر في كل الأعمدة', value: st.q });
    q.addEventListener('input', () => { st.q = q.value; st.limit = cfg.page || 100; draw(); });
    function filtered() {
      let rows = cfg.rows;
      const qq = st.q.trim().toLowerCase();
      if (qq) rows = rows.filter(r => cols.some(c => String(show(r, c)).toLowerCase().includes(qq) || String(val(r, c)).toLowerCase().includes(qq)));
      cols.forEach(c => { const f = st.f[c.k]; if (f && f.length) { const set = new Set(f); rows = rows.filter(r => set.has(String(show(r, c)))); } });
      if (st.sort) { const c = cols.find(x => x.k === st.sort.k); if (c) { const d = st.sort.d; rows = rows.slice().sort((a, b) => { const x = val(a, c), y = val(b, c); return (c.num ? (Number(x) || 0) - (Number(y) || 0) : String(x).localeCompare(String(y), 'ar', { numeric: true })) * d; }); } }
      return rows;
    }
    function colSheet(c) {
      const all = []; const seen = new Set();
      cfg.rows.forEach(r => { const v = String(show(r, c)); if (!seen.has(v)) { seen.add(v); all.push(v); } });
      all.sort((a, b) => a.localeCompare(b, 'ar', { numeric: true }));
      let sel = new Set(st.f[c.k] || []); // nothing is chosen until he chooses
      let fq = '';
      const list = h('div'), cnt = h('div', { class: 'muted', style: { margin: '0 6px 6px' } }), hit = () => all.filter(v => !fq || v.toLowerCase().includes(fq));
      const bAll = h('button', { class: 'btn sm soft rapid', onclick: () => { hit().forEach(v => sel.add(v)); drawList(); } });
      const bNone = h('button', { class: 'btn sm soft rapid', onclick: () => { hit().forEach(v => sel.delete(v)); drawList(); } });
      const drawList = () => {
        list.innerHTML = '';
        const H = hit(), vis = H.slice(0, 400), n = all.filter(v => sel.has(v)).length;
        cnt.textContent = n ? 'متحدد ' + n + ' من ' + all.length : 'مفيش حاجة متحددة';
        bAll.textContent = fq ? 'تحديد نتايج البحث (' + H.length + ')' : 'تحديد الكل'; bNone.textContent = fq ? 'إلغاء نتايج البحث' : 'إلغاء الكل';
        vis.forEach(v => list.appendChild(h('div', { class: 'perm', onclick: () => { if (sel.has(v)) sel.delete(v); else sel.add(v); drawList(); } },
          h('div', { class: 'chk' + (sel.has(v) ? ' on' : '') }, icon('check')), h('div', { class: 'mid', text: v || '(فاضي)' }))));
        if (H.length > vis.length) list.appendChild(h('div', { class: 'muted center', style: { padding: '10px' } }, 'وفيه ' + (H.length - vis.length) + ' كمان، دوّر عليهم فوق'));
      };
      drawList();
      const fin = h('input', { class: 'inp', placeholder: 'دوّر' }); fin.addEventListener('input', () => { fq = fin.value.trim().toLowerCase(); drawList(); });
      const s = sheet('فلتر: ' + c.t, () => [
        h('div', { class: 'btns', style: { marginBottom: '10px' } },
          h('button', { class: 'btn sm gray', onclick: () => { st.sort = { k: c.k, d: 1 }; s.close(); draw(); } }, c.num ? 'من الصغير للكبير' : 'ترتيب أ ← ي'),
          h('button', { class: 'btn sm gray', onclick: () => { st.sort = { k: c.k, d: -1 }; s.close(); draw(); } }, c.num ? 'من الكبير للصغير' : 'ترتيب ي ← أ')),
        field(null, fin),
        h('div', { class: 'btns', style: { marginBottom: '6px' } },
          bAll, bNone),
        cnt, list,
        h('div', { class: 'btns mt' },
          h('button', { class: 'btn gray', onclick: () => { delete st.f[c.k]; s.close(); st.limit = cfg.page || 100; draw(); } }, 'مسح الفلتر'),
          h('button', { class: 'btn', onclick: () => { st.f[c.k] = all.every(v => sel.has(v)) ? [] : [...sel]; s.close(); st.limit = cfg.page || 100; draw(); } }, 'تطبيق'))]);
    }
    const body = h('div');
    function draw() {
      body.innerHTML = '';
      const rows = filtered();
      if (cfg.onRows) cfg.onRows(rows);
      const active = Object.keys(st.f).filter(k => st.f[k] && st.f[k].length);
      if (active.length || st.sort) body.appendChild(h('div', { class: 'chips' },
        active.map(k => h('button', { class: 'chip on', onclick: () => { delete st.f[k]; draw(); } }, (cols.find(c => c.k === k) || {}).t + ' ✕')),
        st.sort ? h('button', { class: 'chip', onclick: () => { st.sort = null; draw(); } }, 'ترتيب: ' + (cols.find(c => c.k === st.sort.k) || {}).t + ' ✕') : null));
      const vis = rows.slice(0, st.limit), frame = cfg.frame && !st.sort, same = (a, b) => !!a && !!b && a._id === b._id;
      const table = h('table', { class: 'dt' + (cfg.tight ? ' tight' : '') + (frame ? ' frm' : '') });
      table.appendChild(h('tr', null, cols.map(c => h('th', { onclick: () => colSheet(c), class: (st.f[c.k] && st.f[c.k].length) || (st.sort && st.sort.k === c.k) ? 'on' : '' },
        h('span', null, c.t), h('i', null, st.sort && st.sort.k === c.k ? (st.sort.d > 0 ? ' ▲' : ' ▼') : ' ▾')))));
      vis.forEach((r, i) => table.appendChild(h('tr', { class: (r._cls || '') + (frame ? (same(r, vis[i - 1]) ? '' : ' f1') + (same(r, vis[i + 1]) ? '' : ' fz') : '') + (cfg.onRow ? ' tr-tap' : ''), onclick: cfg.onRow ? () => cfg.onRow(r) : null }, cols.map(c => h('td', { class: c.num ? 'n' : (c.wrap ? 'w' : '') }, c.node ? c.node(val(r, c), r) : show(r, c))))));
      if (cfg.sums !== false && rows.length) {
        const any = cols.some(c => c.sum);
        if (any) table.appendChild(h('tr', { class: 'sum' }, cols.map((c, i) => h('td', { class: c.num ? 'n' : '' }, c.sum ? fmt(rows.reduce((a, r) => a + (/(^| )cancel( |$)/.test(r._cls || '') ? 0 : Number(typeof c.sum === 'function' ? c.sum(r) : val(r, c)) || 0), 0)) : (i === 0 ? 'الإجمالي' : '')))));
      }
      body.appendChild(h('div', { class: 'muted', style: { margin: '0 8px 8px' } }, cfg.pcs && rows.length !== cfg.rows.length ? rows.length + (rows.length > 2 && rows.length < 11 ? ' سطور' : ' سطر') + ' — إجمالي عدد القطع: ' + fmt(rows.reduce((a, r) => a + (Number(r.qty) || 0), 0)) : rows.length + ' سطر' + (rows.length !== cfg.rows.length ? ' من ' + cfg.rows.length : '') + ' — اضغط على اسم العمود للفلتر والترتيب'));
      body.appendChild(rows.length ? h('div', { class: 'tbl-wrap' }, table) : empty('مفيش نتايج', 'search'));
      if (rows.length > st.limit) body.appendChild(h('button', { class: 'btn gray block mt', onclick: () => { st.limit += 200; draw(); } }, 'عرض المزيد (' + (rows.length - st.limit) + ')'));
    }
    draw();
    wrap.append(field(null, q), body);
    return wrap;
  }

  // pick photos (camera or gallery), shrunk to a light JPEG
  function pickImages(cb) {
    const inp0 = h('input', { type: 'file', accept: 'image/*', multiple: true, style: { display: 'none' } }); document.body.appendChild(inp0);
    inp0.addEventListener('change', async () => {
      const files = [...(inp0.files || [])]; inp0.remove(); const out = [];
      for (const f of files) { try { out.push(await shrink(f)); } catch (e) { } }
      if (out.length) cb(out);
    });
    inp0.click();
  }
  function shrink(file) {
    return new Promise((res, rej) => { const r = new FileReader(); r.onerror = rej; r.onload = () => { const im = new Image(); im.onerror = rej; im.onload = () => {
      const M = 1400, k = Math.min(1, M / Math.max(im.width, im.height)); const c = document.createElement('canvas'); c.width = Math.round(im.width * k); c.height = Math.round(im.height * k);
      const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(im, 0, 0, c.width, c.height); res(c.toDataURL('image/jpeg', 0.7)); }; im.src = r.result; }; r.readAsDataURL(file); });
  }
  // a photo kept in the cloud ("img:...") is downloaded only when it's shown
  function lazyImg(src, attrs) {
    const im = h('img', Object.assign({}, attrs || {}));
    if (typeof src === 'string' && src.indexOf('img:') === 0 && G.CashierSync) { im.style.opacity = '.35'; G.CashierSync.imgGet(src).then(d => { if (d) { im.src = d; im.style.opacity = ''; } else im.alt = 'مفيش نت'; }); }
    else im.src = src;
    return im;
  }
  function viewImage(src) {
    const ov = h('div', { class: 'imgview', onclick: () => { ov.classList.add('out'); setTimeout(() => ov.remove(), 200); } }, lazyImg(src), h('div', { class: 'ivx' }, '✕'));
    document.body.appendChild(ov);
  }
  const tagp = (el, k) => { if (el && el.setAttribute) el.setAttribute('data-perm', k); return el; };
  // reorder a list by dragging a small handle (∧ over ∨): the item follows the finger/mouse, the others slide out of the way,
  // and the list scrolls only when the item is held near its edge
  const HANDLE = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M7 9.5l5-5 5 5M7 14.5l5 5 5-5"/></svg>';
  function sortHandle() { const b = h('span', { class: 'sorth', title: 'اسحب لفوق أو لتحت' }); b.innerHTML = HANDLE; b.addEventListener('click', e => e.stopPropagation()); return b; }
  function sortable(box, rowSel, onDone) {
    box.addEventListener('pointerdown', e => {
      const hd = e.target.closest('.sorth'); if (!hd || !box.contains(hd)) return;
      const item = hd.closest(rowSel); if (!item) return;
      e.preventDefault(); e.stopPropagation();
      const rows = [...box.querySelectorAll(rowSel)]; const from = rows.indexOf(item); if (from < 0) return;
      const rects = rows.map(r => r.getBoundingClientRect()); const hgt = rects[from].height + (rows[1] ? Math.max(0, rects[1].top - rects[0].bottom) : 0);
      let sc = item.parentElement; while (sc && sc !== document.body) { const st = getComputedStyle(sc); if (/(auto|scroll)/.test(st.overflowY) && sc.scrollHeight > sc.clientHeight) break; sc = sc.parentElement; }
      if (sc === document.body) sc = null;
      const sc0 = sc ? sc.scrollTop : 0; const y0 = e.clientY; let y = y0, to = from, raf = 0, done = false;
      item.classList.add('sorting'); rows.forEach(r => { if (r !== item) r.style.transition = 'transform .18s ease'; });
      try { hd.setPointerCapture(e.pointerId); } catch (x) { }
      const place = () => {
        const dy = y - y0 + (sc ? sc.scrollTop - sc0 : 0); item.style.transform = 'translateY(' + dy + 'px)';
        const mid = rects[from].top + rects[from].height / 2 + dy; let t = from;
        rects.forEach((r, i) => { if (i < from && mid < r.top + r.height / 2) t = Math.min(t, i); if (i > from && mid > r.top + r.height / 2) t = Math.max(t, i); });
        to = t; rows.forEach((r, i) => { if (r === item) return; let m = 0; if (from < to && i > from && i <= to) m = -hgt; if (from > to && i >= to && i < from) m = hgt; r.style.transform = m ? 'translateY(' + m + 'px)' : ''; });
      };
      const tick = () => { if (done) return; if (sc) { const r = sc.getBoundingClientRect(); const edge = 46; let v = 0; if (y < r.top + edge) v = -Math.ceil((r.top + edge - y) / 5); else if (y > r.bottom - edge) v = Math.ceil((y - (r.bottom - edge)) / 5); if (v) { sc.scrollTop += v; place(); } } raf = requestAnimationFrame(tick); };
      const mv = ev => { y = ev.clientY; place(); };
      const up = () => {
        done = true; cancelAnimationFrame(raf); hd.removeEventListener('pointermove', mv); hd.removeEventListener('pointerup', up); hd.removeEventListener('pointercancel', up);
        rows.forEach(r => { r.style.transition = ''; r.style.transform = ''; }); item.classList.remove('sorting');
        if (to !== from) { const ord = rows.slice(); ord.splice(to, 0, ord.splice(from, 1)[0]); vib(10); onDone(ord); }
      };
      hd.addEventListener('pointermove', mv); hd.addEventListener('pointerup', up); hd.addEventListener('pointercancel', up);
      raf = requestAnimationFrame(tick);
    });
  }
  // every action button ignores a second tap that comes right after the first (double tap / double click),
  // and stays off while its work is still running
  document.addEventListener('click', e => {
    const b = e.target && e.target.closest && e.target.closest('button.btn'); if (!b || b.classList.contains('rapid')) return;
    const t = Date.now(); if (b._lastTap && t - b._lastTap < 900) { e.stopImmediatePropagation(); e.preventDefault(); return; } b._lastTap = t;
  }, true);
  G.UI = { fmtB, fit, fitAll, sortHandle, sortable, fmtJ, pickImages, viewImage, lazyImg, tagp, $, h, add, icon, fmt, money, dayName, dayLabel, timeStr, dateTime, monthLabel, MONTHS, vib, sheet, dialog, confirmDlg, alertDlg, choiceDlg, prompt, toast, page, row, card, listCard, sec, kv, empty, field, inp, select, seg, chips, sw, countUp, bars, hbar, overlays, closeTop, dataTable, circle, longPress, codeChip, dmy };
})(window);
