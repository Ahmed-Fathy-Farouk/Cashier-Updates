/* Draws reports as PNG images (canvas) for sharing */
(function (G) {
  'use strict';
  const FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, "Noto Sans Arabic", Tahoma, sans-serif';
  const C = { bg: '#ffffff', text: '#16181d', sub: '#6b6f78', line: '#e3e7ee', h1: '#1f5fe0', h2: '#3f8cff', h3: '#5a9dff', h4: '#7fb2ff', zebra: '#f5f8ff', ok: '#14975a', bad: '#d33a3a', blk: '#f4f6fa' };
  const fmt = n => { if (n === '' || n == null) return ''; const v = Math.round(Number(n) * 100) / 100; return (v < 0 ? '-' : '') + Math.abs(v).toLocaleString('en-US', { maximumFractionDigits: 2 }); };
  const mk = (w, h, sc) => { const c = document.createElement('canvas'); c.width = Math.ceil(w * sc); c.height = Math.ceil(h * sc); const x = c.getContext('2d'); x.scale(sc, sc); x.direction = 'rtl'; x.textBaseline = 'middle'; return [c, x]; };
  const font = (x, px, w) => { x.font = (w || 600) + ' ' + px + 'px ' + FONT; };
  const rr = (x, X, Y, W, H, r) => { x.beginPath(); x.moveTo(X + r, Y); x.arcTo(X + W, Y, X + W, Y + H, r); x.arcTo(X + W, Y + H, X, Y + H, r); x.arcTo(X, Y + H, X, Y, r); x.arcTo(X, Y, X + W, Y, r); x.closePath(); };
  const tw = (x, t) => x.measureText(String(t)).width;

  // wide table with grouped headers. head: rows of cells {t, cs, rs, c}; cols: widths; rows: [{cells:[{t, sub, c, b}]}]
  function table(o) {
    const sc = 2, pad = 18, titleH = 64, hdH = 36, rowH = o.rowH || 44;
    const W = o.cols.reduce((a, b) => a + b, 0) + pad * 2;
    const nh = o.head.length, H = pad + titleH + nh * hdH + o.rows.length * rowH + pad + 16;
    const [cv, x] = mk(W, H, sc);
    x.fillStyle = C.bg; x.fillRect(0, 0, W, H);
    x.textAlign = 'right'; x.fillStyle = C.text; font(x, 24, 800); x.fillText(o.title, W - pad, pad + 18);
    font(x, 14, 600); x.fillStyle = C.sub; x.fillText(o.sub || '', W - pad, pad + 46);
    const top = pad + titleH, right = W - pad;
    const colX = []; let cx = right; o.cols.forEach(w => { colX.push(cx); cx -= w; });
    // clip rounded frame
    x.save(); rr(x, pad, top, W - pad * 2, nh * hdH + o.rows.length * rowH, 14); x.clip();
    // header grid placement
    const occ = []; for (let r = 0; r < nh; r++) occ.push(Array(o.cols.length).fill(false));
    o.head.forEach((hr, r) => {
      let ci = 0;
      hr.forEach(cell => {
        while (ci < o.cols.length && occ[r][ci]) ci++;
        const cs = cell.cs || 1, rs = cell.rs || 1;
        for (let a = 0; a < rs; a++) for (let b = 0; b < cs; b++) if (occ[r + a]) occ[r + a][ci + b] = true;
        const xr = colX[ci], w = o.cols.slice(ci, ci + cs).reduce((a, b) => a + b, 0), y = top + r * hdH, hh = rs * hdH;
        x.fillStyle = cell.c || C.h1; x.fillRect(xr - w, y, w, hh);
        x.strokeStyle = 'rgba(255,255,255,.35)'; x.lineWidth = 1; x.strokeRect(xr - w + .5, y + .5, w - 1, hh - 1);
        x.fillStyle = '#fff'; font(x, 12.5, 700); x.textAlign = 'center';
        const lines = String(cell.t).split('\n'); lines.forEach((ln, k) => x.fillText(ln, xr - w / 2, y + hh / 2 + (k - (lines.length - 1) / 2) * 15));
        ci += cs;
      });
    });
    const by = top + nh * hdH;
    o.rows.forEach((r, i) => {
      const y = by + i * rowH;
      x.fillStyle = i % 2 ? C.zebra : '#fff'; x.fillRect(pad, y, W - pad * 2, rowH);
      r.cells.forEach((c, k) => {
        const xr = colX[k], w = o.cols[k];
        x.strokeStyle = C.line; x.lineWidth = 1; x.beginPath(); x.moveTo(xr - w + .5, y); x.lineTo(xr - w + .5, y + rowH); x.stroke();
        x.textAlign = 'center'; x.fillStyle = c.c || C.text; font(x, c.b ? 14 : 13.5, c.b ? 800 : 600);
        const t = c.t == null ? '' : String(c.t);
        if (c.sub) { x.fillText(t, xr - w / 2, y + rowH / 2 - 8); font(x, 11, 600); x.fillStyle = C.sub; x.fillText(c.sub, xr - w / 2, y + rowH / 2 + 10); }
        else x.fillText(t, xr - w / 2, y + rowH / 2);
      });
      x.strokeStyle = C.line; x.beginPath(); x.moveTo(pad, y + rowH + .5); x.lineTo(W - pad, y + rowH + .5); x.stroke();
    });
    x.restore();
    x.strokeStyle = '#dfe3ea'; x.lineWidth = 1; rr(x, pad + .5, top + .5, W - pad * 2 - 1, nh * hdH + o.rows.length * rowH - 1, 14); x.stroke();
    font(x, 11, 600); x.fillStyle = C.sub; x.textAlign = 'left'; x.fillText('Cashier', pad, H - 14);
    return cv.toDataURL('image/png');
  }

  // vertical "document" report: title, sub, blocks [{h, rows:[{l, v, c, s, big}] , blue, note}]
  function doc(o) {
    const sc = 2, W = 760, pad = 26, rowH = 40;
    const tileRows = b => b.tiles ? Math.ceil(b.tiles.length / 3) : 0;
    const hb = b => (b.h ? 40 : 10) + (b.rows || []).length * rowH + tileRows(b) * 86 + (b.table ? 38 + b.table.rows.length * 38 : 0) + (b.note ? 44 : 0) + 14;
    const H = pad + 80 + o.blocks.reduce((a, b) => a + hb(b) + 14, 0) + 30;
    const [cv, x] = mk(W, H, sc);
    x.fillStyle = '#f2f4f8'; x.fillRect(0, 0, W, H);
    x.textAlign = 'right'; x.fillStyle = C.text; font(x, 26, 800); x.fillText(o.title, W - pad, pad + 20);
    font(x, 15, 600); x.fillStyle = C.sub; x.fillText(o.sub || '', W - pad, pad + 52);
    let y = pad + 80;
    o.blocks.forEach(b => {
      const bh = hb(b);
      if (b.blue) { const g = x.createLinearGradient(0, y, W, y + bh); g.addColorStop(0, '#3f8cff'); g.addColorStop(1, '#1f5fe0'); x.fillStyle = g; } else x.fillStyle = '#fff';
      rr(x, pad, y, W - pad * 2, bh, 20); x.fill();
      let yy = y + 10;
      if (b.h) { x.textAlign = 'right'; font(x, 16, 800); x.fillStyle = b.blue ? '#fff' : C.h1; x.fillText(b.h, W - pad - 18, yy + 16); yy += 40; }
      if (b.tiles) {
        const TC = { y: ['#fff6d8', '#9a6b00'], r: ['#fdecec', '#c62f2f'], g: ['#e3f5ea', '#14804b'], n: ['#e6effe', '#1f5fe0'] };
        const gw = (W - pad * 2 - 20 - 16) / 3;
        b.tiles.forEach((t, i) => {
          const col = i % 3, row = Math.floor(i / 3); const tx = W - pad - 10 - (col + 1) * gw - col * 8, ty = yy + row * 86;
          const cc = TC[t.k] || ['#f2f4f8', C.text];
          x.fillStyle = cc[0]; rr(x, tx, ty, gw, 78, 16); x.fill();
          x.textAlign = 'center'; font(x, 13, 700); x.fillStyle = t.k ? cc[1] : C.sub; x.fillText(t.l, tx + gw / 2, ty + 25);
          font(x, 21, 800); x.fillStyle = cc[1]; x.fillText(String(t.v), tx + gw / 2, ty + 54);
        });
        yy += tileRows(b) * 86;
      }
      if (b.table) {
        const n = b.table.head.length, cw = (W - pad * 2 - 32) / n; const cx = k => W - pad - 16 - k * cw - cw / 2;
        font(x, 13, 700); x.fillStyle = C.sub; x.textAlign = 'center'; b.table.head.forEach((t, k) => x.fillText(t, cx(k), yy + 18));
        x.strokeStyle = C.line; x.beginPath(); x.moveTo(pad + 16, yy + 36); x.lineTo(W - pad - 16, yy + 36); x.stroke(); yy += 38;
        b.table.rows.forEach((r, i) => { r.forEach((v, k) => { font(x, k === n - 1 ? 15 : 14, k === n - 1 ? 800 : 700); x.fillStyle = C.text; x.fillText(String(v), cx(k), yy + 19); });
          if (i < b.table.rows.length - 1) { x.setLineDash([4, 4]); x.beginPath(); x.moveTo(pad + 16, yy + 38); x.lineTo(W - pad - 16, yy + 38); x.stroke(); x.setLineDash([]); } yy += 38; });
      }
      (b.rows || []).forEach((r, i) => {
        const cy = yy + rowH / 2;
        x.textAlign = 'right'; font(x, r.big ? 16 : 15, r.big ? 800 : 600); x.fillStyle = b.blue ? '#fff' : C.text;
        x.fillText(r.l, W - pad - 18, cy);
        if (r.s) { const lw = tw(x, r.l); font(x, 12.5, 700); x.fillStyle = b.blue ? '#dfe9ff' : C.sub; x.fillText(r.s, W - pad - 18 - lw - 10, cy); }
        if (r.tag) { font(x, 15, 600); const lw = tw(x, r.l); font(x, 12, 800); const tW = tw(x, r.tag) + 14; const tx = W - pad - 18 - lw - 10 - tW; x.fillStyle = '#e6effe'; rr(x, tx, cy - 11, tW, 22, 8); x.fill(); x.fillStyle = C.h1; x.textAlign = 'center'; x.fillText(r.tag, tx + tW / 2, cy + 1); }
        x.textAlign = 'left'; font(x, r.big ? 19 : 16, 800); x.fillStyle = b.blue ? '#fff' : (r.c === 'ok' ? C.ok : r.c === 'bad' ? C.bad : C.text);
        x.fillText(r.v == null ? '' : String(r.v), pad + 18, cy);
        if (r.p) { const vw = tw(x, String(r.v)); font(x, 12.5, 700); x.fillStyle = b.blue ? '#dfe9ff' : C.sub; x.fillText(r.p, pad + 18 + vw + 8, cy); }
        if (i < b.rows.length - 1) { x.strokeStyle = b.blue ? 'rgba(255,255,255,.25)' : C.line; x.setLineDash([4, 4]); x.beginPath(); x.moveTo(pad + 16, yy + rowH); x.lineTo(W - pad - 16, yy + rowH); x.stroke(); x.setLineDash([]); }
        yy += rowH;
      });
      if (b.note) { x.textAlign = 'center'; font(x, 15, 700); x.fillStyle = b.blue ? '#fff' : C.sub; x.fillText(b.note, W / 2, yy + 22); }
      y += bh + 14;
    });
    font(x, 11, 600); x.fillStyle = C.sub; x.textAlign = 'left'; x.fillText('Cashier', pad, H - 14);
    return cv.toDataURL('image/png');
  }
  const fmtJ = v => { const t = fmt(v); return t === '' ? '' : t + ' ج'; };
  G.ReportImg = { table, doc, fmt, fmtJ };
})(window);
