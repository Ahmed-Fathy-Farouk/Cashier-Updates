/* Printing: the PC prints on its thermal printer; a phone sends the invoice to its branch's PC through the cloud */
(function (G) {
  'use strict';
  const FB = G.FB;
  const A = () => G.Android || null;
  // internet time (corrected by the clock check), so a PC whose Windows clock is wrong still shows as connected
  const now = () => { const C = G.CashierCore; try { return C && C.clock ? C.clock() : Date.now(); } catch (e) { return Date.now(); } };
  const pref = (k, v) => G.App.pref(k, v);
  const done = {}; let seq = 0;
  G.__printDone = (id, ok, msg) => { const f = done[id]; if (f) { delete done[id]; f({ ok: !!ok && ok !== 'false', msg: msg || '' }); } };

  const P = {
    isPC() { const a = A(); return !!(a && a.isDesktop && a.isDesktop()); },
    // the PC's printers: [{ name, ok, state }]
    printers() { const a = A(); try { return JSON.parse((a && a.listPrinters && a.listPrinters()) || '[]'); } catch (e) { return []; } },
    selected() { return pref('printer') || ''; },
    select(name) { pref('printer', name); },
    printerState(name) { const p = this.printers().find(x => x.name === name); return p ? (p.ok ? 'ok' : 'bad') : 'missing'; },
    widthMm(R) { return R.paper === '58' ? 58 : 80; },
    // this PC's own adjustments for its printer: picture width, shift right(+)/left(-), extra paper at the bottom (mm)
    adj(w) {
      const narrow = Number(w) === 58, n = (k, d) => { let r = ''; try { r = pref(k); } catch (e) { } const v = Number(r); return r === '' || r == null || isNaN(v) ? d : v; };
      return { w: n('pr_w', narrow ? 48 : 72), off: n('pr_off', 0), bot: n('pr_bot', 3) };
    },
    setAdj(k, v) { pref(k, String(v)); },
    // how this PC prints: '' through the Windows driver, or 'raw' = ESC/POS straight to the printer (its own width and cut)
    canRaw() { const a = A(); return !!(a && a.printRaw); },
    mode() { return this.canRaw() && pref('pr_mode') === 'raw' ? 'raw' : ''; },
    rawDots() { return pref('pr_dots') === '512' ? 512 : 576; },
    // black-and-white picture -> ESC/POS: in short strips (small printer memory), then feed to the cutter and cut
    escpos(img, bottomMm) {
      const W = img.width, H = img.height, p = img.data, bw = Math.ceil(W / 8), out = [0x1B, 0x40];
      for (let y0 = 0; y0 < H; y0 += 96) {
        const n = Math.min(96, H - y0);
        out.push(0x1D, 0x76, 0x30, 0, bw & 255, bw >> 8, n & 255, n >> 8);
        for (let y = y0; y < y0 + n; y++) for (let b = 0; b < bw; b++) { let v = 0; for (let k = 0; k < 8; k++) { const x = b * 8 + k; if (x < W && p[(y * W + x) * 4] < 128) v |= 128 >> k; } out.push(v); }
      }
      out.push(0x1D, 0x56, 66, Math.max(0, Math.min(255, Math.round((bottomMm || 0) * 8))));
      let s = ''; for (let i = 0; i < out.length; i += 8192) s += String.fromCharCode.apply(null, out.slice(i, i + 8192));
      return btoa(s);
    },
    page(inv, br, app) { const R = G.App.receiptCfg(app.db); return { html: '<style>' + G.App.receiptCSS + '</style>' + G.App.receiptHTML(inv, br, R, app.db), w: this.widthMm(R) }; },
    // the receipt as a pure black-and-white picture at the printer's own dots (no gray for the driver to turn into dots)
    async raster(html, w, raw) {
      const narrow = Number(w) === 58, dots = narrow ? 384 : (raw ? this.rawDots() : 576);
      const box = document.createElement('div');
      box.style.cssText = 'position:fixed;left:-20000px;top:0;background:#fff';
      box.innerHTML = html; document.body.appendChild(box);
      try {
        const rc = box.querySelector('.rcpt'); if (!rc) return null;
        try { await document.fonts.ready; } catch (e) { }
        await new Promise(r => setTimeout(r, 60));
        const cw = Math.ceil(rc.offsetWidth), ch = Math.ceil(box.scrollHeight);
        if (!cw || !ch) return null;
        { const J = this.adj(w); this._lastMm = Math.ceil(ch * J.w / cw) + J.bot; } // the paper length, even if the picture fails
        const z = dots / cw, H = Math.round(ch * z);
        const xml = new XMLSerializer().serializeToString(box).replace(/position:\s*fixed;\s*left:\s*-20000px;\s*top:\s*0(px)?;?/, '');
        const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="' + dots + '" height="' + H + '" viewBox="0 0 ' + cw + ' ' + ch + '"><foreignObject x="0" y="0" width="' + cw + '" height="' + ch + '">' + xml + '</foreignObject></svg>';
        const img = new Image();
        await new Promise((ok, bad) => { img.onload = ok; img.onerror = bad; img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg); });
        const c = document.createElement('canvas'); c.width = dots; c.height = H;
        const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, dots, H); x.drawImage(img, 0, 0, dots, H);
        const d = x.getImageData(0, 0, dots, H), p = d.data; let ink = 0;
        for (let i = 0; i < p.length; i += 4) { const v = (p[i] * 299 + p[i + 1] * 587 + p[i + 2] * 114) / 1000 < 150 ? 0 : 255; if (!v) ink++; p[i] = p[i + 1] = p[i + 2] = v; p[i + 3] = 255; }
        if (ink < 500) return null; // drew nothing: print the normal way
        // the page leaves white space under (and over) the receipt: keep 1 mm only
        const inkRow = y => { for (let i = y * dots * 4, e = i + dots * 4; i < e; i += 4) if (!p[i]) return true; return false; };
        let y0 = 0, y1 = H - 1; while (y0 < y1 && !inkRow(y0)) y0++; while (y1 > y0 && !inkRow(y1)) y1--;
        y0 = Math.max(0, y0 - 8); y1 = Math.min(H - 1, y1 + 8);
        const H2 = y1 - y0 + 1, cut = x.createImageData(dots, H2); cut.data.set(p.subarray(y0 * dots * 4, (y1 + 1) * dots * 4));
        c.height = H2; x.putImageData(cut, 0, 0);
        const J = this.adj(w);
        if (raw) return this.escpos(cut, J.bot);
        return '<img data-hmm="' + (Math.ceil(H2 * J.w / dots) + J.bot) + '" src="' + c.toDataURL('image/png') + '" style="display:block;width:' + J.w + 'mm;height:auto;margin:0 auto;position:relative;left:' + J.off + 'mm">';
      } catch (e) { return null; } finally { box.remove(); }
    },
    // print on this PC
    async local(html, w) {
      const a = A(); const pr = this.selected();
      if (!a || !a.printHtml) return { ok: false, msg: 'الجهاز ده مش كمبيوتر طباعة' };
      if (!pr) return { ok: false, msg: 'اختار الطابعة الأول من شكل الفاتورة' };
      if (this.mode() === 'raw') {
        const b = await this.raster(html, w, true);
        if (b) {
          const r = await new Promise(res => { const t = setTimeout(() => res({ ok: false, msg: 'الطابعة ما ردتش' }), 40000); a.printRaw(b, pr).then(x => { clearTimeout(t); res(x || { ok: false, none: true }); }).catch(() => { clearTimeout(t); res({ ok: false, none: true }); }); });
          if (r.ok || !r.none) return { ok: !!r.ok, msg: r.msg || '' };
        }
        // nothing reached the printer: print the normal way
      }
      this._lastMm = 0;
      const bw = await this.raster(html, w);
      if (bw) html = bw; else if (this._lastMm) html = '<div data-hmm="' + this._lastMm + '">' + html + '</div>';
      return new Promise(res => { const id = 'p' + (++seq); done[id] = res; setTimeout(() => { if (done[id]) { delete done[id]; res({ ok: false, msg: 'الطابعة ما ردتش' }); } }, 40000); try { a.printHtml(id, html, pr, w); } catch (e) { delete done[id]; res({ ok: false, msg: 'حصلت مشكلة في الطباعة' }); } });
    },
    // the branch's PC as the phone sees it
    async status(bid) {
      const S = G.CashierSync; if (!S || !S.linked) return { ok: false, msg: 'البرنامج مش متوصل بالنت' };
      const r = await FB.get('stat/' + bid); if (!r.ok) return { ok: false, msg: 'مفيش نت' };
      const st = r.doc; if (!st) return { ok: false, msg: 'لسه مفيش كمبيوتر بيطبع للفرع ده. من الكمبيوتر: شكل الفاتورة ← "بيطبع فواتير الموبايلات بتاعة" ← اختار الفرع' };
      // when the cloud itself received the PC's last sign (never the PC's own clock, it may be wrong)
      const seen = Date.parse(st._ut) || st.ts || 0;
      const online = Math.abs(now() - seen) < 3 * 60000;
      if (online && st.old) return { ok: false, online: false, ts: seen, msg: 'كمبيوتر الفرع (' + (st.dev || '') + ') شغال بس محتاج يتحدّث لآخر نسخة' };
      let prs = []; try { prs = JSON.parse(st.printers || '[]'); } catch (e) { prs = []; }
      const p = prs.find(x => x.name === st.sel);
      return { ok: online && !!p && p.ok, online, pc: st.dev || 'الكمبيوتر', ts: seen, printer: st.sel || '', printerOk: !!(p && p.ok), missing: !p };
    },
    // send to the branch's PC and wait for it
    async remote(bid, html, w, onStep) {
      const st = await this.status(bid);
      if (!st.online) return { ok: false, msg: st.msg || 'كمبيوتر الفرع مش متوصل دلوقتي' };
      if (!st.printer) return { ok: false, msg: 'كمبيوتر الفرع لسه ما اختارش طابعة' };
      const id = 'j' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
      const S = G.CashierSync;
      const r = await FB.commit([{ set: 'print/' + id, data: { b: bid, st: 'new', html, w, from: S.devName(), ts: Date.now() } }, { set: 'sys/head', data: { ['p_' + bid]: Date.now() }, mask: ['p_' + bid] }]);
      if (!r.ok) return { ok: false, msg: r.err === 'offline' ? 'مفيش نت' : 'ما اتبعتش للطباعة' };
      onStep && onStep('اتبعت لكمبيوتر الفرع..');
      for (let i = 0; i < 25; i++) {
        await new Promise(r2 => setTimeout(r2, 2000));
        const g = await FB.get('print/' + id);
        if (g.ok && g.doc && g.doc.st === 'done') { FB.commit([{ del: 'print/' + id }]); return { ok: true }; }
        if (g.ok && g.doc && g.doc.st === 'err') { FB.commit([{ del: 'print/' + id }]); return { ok: false, msg: 'الطابعة: ' + (g.doc.msg || 'حصلت مشكلة') }; }
      }
      FB.commit([{ del: 'print/' + id }]); // don't let it come out later by surprise
      return { ok: false, msg: 'كمبيوتر الفرع ما ردش. اتأكد إنه شغال والبرنامج مفتوح عليه' };
    },
    async printInvoice(app, inv) {
      const br = app.core.branch(inv.branchId) || app.br();
      const pg = this.page(inv, br, app);
      if (this.isPC() && this.selected()) return this.local(pg.html, pg.w);
      return this.remote(br.id, pg.html, pg.w, m => G.UI.toast(m));
    },
    // PC: "I'm here" in the cloud, every minute (also when this PC is stopped waiting for an update)
    async beat(S, bids, old) {
      if (Date.now() - (this._statT || 0) <= 60000) return;
      const prs = JSON.stringify(this.printers().map(p => ({ name: p.name, ok: !!p.ok })));
      const r = await FB.commit(bids.map(b => ({ set: 'stat/' + b, data: { ts: now(), dev: S.devName(), sel: this.selected(), printers: prs, old: !!old, ver: S.ver() } })));
      if (r.ok) { this._statT = Date.now(); this.beatErr = ''; } else this.beatErr = r.err === 'offline' ? 'مفيش نت' : String(r.err || r.status);
    },
    async onBlocked(S) { if (!this.isPC() || !S.dev || !S.linked) return; const b = S.dev.printFor || []; if (b.length) await this.beat(S, b, true); },
    // PC: keep its status in the cloud and print the phones' jobs
    async onSync(S, head) {
      if (!this.isPC() || !S.dev) return;
      const bids = (S.dev.printFor || []).filter(b => S.conf.branches.some(x => x.id === b));
      if (!bids.length) return;
      await this.beat(S, bids, !!S.blocked);
      this._seen = this._seen || {};
      for (const b of bids) {
        const k = 'p_' + b; if (!head[k] || head[k] === this._seen[k]) continue;
        this._seen[k] = head[k];
        const q = await FB.query('print', [['b', '==', b], ['st', '==', 'new']]);
        if (!q.ok) { this._seen[k] = 0; continue; }
        for (const j of q.docs) {
          // an old order nobody waits for any more
          if (Math.abs(now() - (Date.parse(j._ut) || now())) > 5 * 60000) { await FB.commit([{ del: 'print/' + j._id }]); continue; }
          const r = await this.local(j.html, j.w || 80);
          await FB.commit([{ set: 'print/' + j._id, data: { st: r.ok ? 'done' : 'err', msg: r.msg || '' }, mask: ['st', 'msg'] }]);
        }
      }
    },
    forceStat() { this._statT = 0; }
  };
  G.CashierPrint = P;
})(window);
