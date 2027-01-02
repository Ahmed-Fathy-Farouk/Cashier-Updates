/* Printing: the PC prints on its thermal printer; a phone sends the invoice to its branch's PC through the cloud */
(function (G) {
  'use strict';
  const FB = G.FB;
  const A = () => G.Android || null;
  // internet time (corrected by the clock check), so a PC whose Windows clock is wrong still shows as connected
  // compared with the cloud's own time, so the owner's setting of the program's clock isn't in it
  const now = () => { const C = G.CashierCore, K = G.CashierClock; try { if (K) return K.now(); } catch (e) { } try { return C && C.clock ? C.clock() : Date.now(); } catch (e) { return Date.now(); } };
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
    // the adjustments of the printer (see prSet): picture width, shift right(+)/left(-), extra paper at the bottom (mm)
    adj(w, s) {
      s = s || {}; const narrow = Number(w) === 58, n = (k, d) => { const r = s[k], v = Number(r); return r === '' || r == null || isNaN(v) ? d : v; };
      return { w: n('w', narrow ? 48 : 72), off: n('off', 0), bot: n('bot', 3) };
    },
    // ---------- how the invoices of a branch come out: set from any device, for the branch with its printer ----------
    // settings['prpc_' + dev] = what that PC printed with before 1.69, settings['prst_' + branch|dev|printer] = what was chosen since.
    // Each one is on its own: two devices writing at the same moment never erase each other's
    pcSet() { const g = k => { try { return pref(k) || ''; } catch (e) { return ''; } }; return { mode: g('pr_mode'), dots: g('pr_dots'), w: g('pr_w'), off: g('pr_off'), bot: g('pr_bot') }; },
    prKey(bid) { const t = this.target('inv', bid); if (t) return t.dev + '|' + t.name; return this.isPC() && this.selected() ? this.myDev().id + '|' + this.selected() : ''; },
    // null: the branch's PC hasn't told the other devices how it prints yet
    prSet(bid) {
      const st = G.App.db.settings, k = this.prKey(bid); if (!k) return null; const dev = k.split('|')[0];
      return st['prst_' + bid + '|' + k] || st['prpc_' + dev] || (this.isPC() && dev === this.myDev().id ? this.pcSet() : null);
    },
    prSave(bid, ch) { const cur = this.prSet(bid), k = this.prKey(bid); if (!cur || !k) return false; G.App.db.settings['prst_' + bid + '|' + k] = Object.assign({ mode: '', dots: '', w: '', off: '', bot: '' }, cur, ch); G.App.db.settings['pts_' + bid + '_inv'] = G.CashierCore.clock(); G.App.save(); return true; },
    // a job that came without it (from a phone on an older version): the branch that uses this printer
    setOf(name) { const app = G.App, me = this.myDev().id, b = app.db.branches.find(b => { const t = this.target('inv', b.id); return t && t.dev === me && t.name === name; }); return (b && this.prSet(b.id)) || app.db.settings['prpc_' + me] || this.pcSet(); },
    // the way: '' through the Windows driver, or 'raw' = ESC/POS straight to the printer (its own width and cut)
    canRaw() { const a = A(); return !!(a && a.printRaw); },
    mode(s) { return s && s.mode === 'raw' ? 'raw' : ''; },
    rawDots(s) { return s && String(s.dots) === '512' ? 512 : 576; },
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
    page(inv, br, app) { const R = G.App.receiptCfg(app.db, br && br.id); return { html: '<style>' + G.App.receiptCSS + '</style>' + G.App.receiptHTML(inv, br, R, app.db), w: this.widthMm(R) }; },
    // the receipt as a pure black-and-white picture at the printer's own dots (no gray for the driver to turn into dots)
    async raster(html, w, raw, set) {
      const narrow = Number(w) === 58, dots = narrow ? 384 : (raw ? this.rawDots(set) : 576);
      const box = document.createElement('div');
      box.style.cssText = 'position:fixed;left:-20000px;top:0;background:#fff';
      box.innerHTML = html; document.body.appendChild(box);
      try {
        const rc = box.querySelector('.rcpt'); if (!rc) return null;
        try { await document.fonts.ready; } catch (e) { }
        await new Promise(r => setTimeout(r, 60));
        const cw = Math.ceil(rc.offsetWidth), ch = Math.ceil(box.scrollHeight);
        if (!cw || !ch) return null;
        { const J = this.adj(w, set); this._lastMm = Math.ceil(ch * J.w / cw) + J.bot; } // the paper length, even if the picture fails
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
        const J = this.adj(w, set);
        if (raw) return this.escpos(cut, J.bot);
        return '<img data-hmm="' + (Math.ceil(H2 * J.w / dots) + J.bot) + '" src="' + c.toDataURL('image/png') + '" style="display:block;width:' + J.w + 'mm;height:auto;margin:0 auto;position:relative;left:' + J.off + 'mm">';
      } catch (e) { return null; } finally { box.remove(); }
    },
    // ---------- which printer: each branch has its own for the invoices and for the stickers, on any PC that has the program ----------
    myDev() { const d = G.App.device(), S = G.CashierSync; return { id: d.id, name: S && S.linked && S.devName ? S.devName() : d.name }; },
    // settings.printers = { inv: { branch: { dev, devName, name } }, bar: {...}, old: [the branches that were there before this choice existed] }
    target(kind, bid) { const c = G.App.db.settings.printers, t = c && c[kind] && c[kind][bid]; return t && t.name ? t : null; },
    setTarget(kind, bid, t) { const st = G.App.db.settings, c = JSON.parse(JSON.stringify(st.printers || { inv: {}, bar: {}, old: [] })); c[kind] = c[kind] || {}; c[kind][bid] = { dev: t.dev, devName: t.devName, name: t.name }; st.printers = c; G.App.save(); },
    // the first time: the printers the shop already works with stay as they are (each PC writes its own)
    seed(S) {
      const app = G.App, st = app.db.settings; if (!S.linked || S.blocked || !app.db.branches.length) return;
      const was = st.printers, c = JSON.parse(JSON.stringify(was || { inv: {}, bar: {}, old: app.db.branches.map(b => b.id) })); let ch = !was;
      if (this.isPC()) {
        const me = this.myDev(), sel = this.selected(), pf = (S.dev && S.dev.printFor) || [], L = this.printers();
        if (sel) pf.forEach(b => { if ((c.old || []).includes(b) && !c.inv[b]) { c.inv[b] = { dev: me.id, devName: me.name, name: sel }; ch = true; } });
        const lab = L.find(p => /T ?-?371/i.test(p.name)); if (lab) (c.old || []).forEach(b => { if (!c.bar[b]) { c.bar[b] = { dev: me.id, devName: me.name, name: lab.name }; ch = true; } });
      }
      if (ch) { st.printers = c; app.save(); }
      // how this PC prints is written once for everybody, as it is
      if (this.isPC()) { const id = 'prpc_' + this.myDev().id; if (!st[id]) { st[id] = this.pcSet(); app.save(); } }
    },
    real(L) { return L.filter(p => !/PDF|XPS|OneNote|\bFax\b/i.test(p.name)); },
    // every printer on every PC that has the program: [{ dev, devName, name, ok, online }]
    async all() {
      const out = [], me = this.myDev(), S = G.CashierSync; let net = true;
      if (this.isPC()) this.real(this.printers()).forEach(p => out.push({ dev: me.id, devName: me.name, name: p.name, ok: !!p.ok, online: true }));
      if (S && S.linked) {
        const r = await FB.list('stat', 300); net = !!r.ok;
        if (r.ok) r.docs.forEach(d => { if (!/^pc_/.test(d._id) || d._id === 'pc_' + me.id) return; const seen = Date.parse(d._ut) || d.ts || 0; if (now() - seen > 30 * 86400000) return; let L = []; try { L = JSON.parse(d.printers || '[]'); } catch (e) { } this.real(L).forEach(p => out.push({ dev: d._id.slice(3), devName: d.dev || 'كمبيوتر', name: p.name, ok: !!p.ok, online: Math.abs(now() - seen) < 3 * 60000 })); });
      }
      return { net, list: out };
    },
    // how the chosen printer is now: { ok, msg }
    async state(t) {
      if (t.dev === this.myDev().id) { const s = this.printerState(t.name); return s === 'ok' ? { ok: true } : { ok: false, msg: s === 'missing' ? 'مش موجودة على الكمبيوتر ده' : 'مش متوصلة أو فيها مشكلة' }; }
      const S = G.CashierSync; if (!S || !S.linked) return { ok: false, msg: 'البرنامج مش متوصل بالنت' };
      const r = await FB.get('stat/pc_' + t.dev); if (!r.ok) return { ok: false, net: true, msg: 'مفيش نت' };
      const st = r.doc, pc = t.devName || 'الطابعة'; if (!st) return { ok: false, off: true, msg: 'كمبيوتر (' + pc + ') لسه ما اشتغلش عليه آخر نسخة من البرنامج' };
      const seen = Date.parse(st._ut) || st.ts || 0; if (Math.abs(now() - seen) >= 3 * 60000) return { ok: false, off: true, ts: seen, msg: 'كمبيوتر (' + pc + ') مش متوصل دلوقتي' };
      if (st.old) return { ok: false, off: true, ts: seen, msg: 'كمبيوتر (' + pc + ') شغال بس محتاج يتحدّث لآخر نسخة' };
      let L = []; try { L = JSON.parse(st.printers || '[]'); } catch (e) { } const p = L.find(x => x.name === t.name);
      return p && p.ok ? { ok: true, ts: seen } : { ok: false, ts: seen, on: !!p, msg: p ? 'الطابعة مش متوصلة أو فيها مشكلة' : 'الطابعة مش موجودة على كمبيوتر (' + pc + ')' };
    },
    // send a job to the PC that has the printer and wait for it
    async send(t, data, onStep) {
      const st = await this.state(t); if (!st.ok && !st.on) return { ok: false, msg: st.msg };
      const key = 'pc_' + t.dev;
      return this.post(key, Object.assign({ pr: t.name }, data), onStep, 'اتبعت لكمبيوتر ' + (t.devName || 'الطابعة') + '..', 'كمبيوتر (' + (t.devName || 'الطابعة') + ') ما ردش. اتأكد إنه شغال والبرنامج مفتوح عليه');
    },
    async post(key, data, onStep, say, late) {
      const id = 'j' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
      const S = G.CashierSync;
      const r = await FB.commit([{ set: 'print/' + id, data: Object.assign({ b: key, st: 'new', from: S.devName(), ts: Date.now() }, data) }, { set: 'sys/head', data: { ['p_' + key]: Date.now() }, mask: ['p_' + key] }]);
      if (!r.ok) return { ok: false, msg: r.err === 'offline' ? 'مفيش نت' : 'ما اتبعتش للطباعة' };
      onStep && onStep(say);
      for (let i = 0; i < 25; i++) {
        await new Promise(r2 => setTimeout(r2, 2000));
        const g = await FB.get('print/' + id);
        if (g.ok && g.doc && g.doc.st === 'done') { FB.commit([{ del: 'print/' + id }]); return { ok: true }; }
        if (g.ok && g.doc && g.doc.st === 'err') { FB.commit([{ del: 'print/' + id }]); return { ok: false, msg: 'الطابعة: ' + (g.doc.msg || 'حصلت مشكلة') }; }
      }
      FB.commit([{ del: 'print/' + id }]); // don't let it come out later by surprise
      return { ok: false, msg: late };
    },
    // print on this PC
    async local(html, w, name, set) {
      const a = A(); const pr = name || this.selected();
      if (!a || !a.printHtml) return { ok: false, msg: 'الجهاز ده مش كمبيوتر طباعة' };
      if (!pr) return { ok: false, msg: 'اختار الطابعة الأول من إعدادات الفاتورة' };
      set = set || this.setOf(pr);
      if (this.mode(set) === 'raw' && this.canRaw()) {
        const b = await this.raster(html, w, true, set);
        if (b) {
          const r = await new Promise(res => { const t = setTimeout(() => res({ ok: false, msg: 'الطابعة ما ردتش' }), 40000); a.printRaw(b, pr).then(x => { clearTimeout(t); res(x || { ok: false, none: true }); }).catch(() => { clearTimeout(t); res({ ok: false, none: true }); }); });
          if (r.ok || !r.none) return { ok: !!r.ok, msg: r.msg || '' };
        }
        // nothing reached the printer: print the normal way
      }
      this._lastMm = 0;
      const bw = await this.raster(html, w, false, set);
      if (bw) html = bw; else if (this._lastMm) html = '<div data-hmm="' + this._lastMm + '">' + html + '</div>';
      return new Promise(res => { const id = 'p' + (++seq); done[id] = res; setTimeout(() => { if (done[id]) { delete done[id]; res({ ok: false, msg: 'الطابعة ما ردتش' }); } }, 40000); try { a.printHtml(id, html, pr, w); } catch (e) { delete done[id]; res({ ok: false, msg: 'حصلت مشكلة في الطباعة' }); } });
    },
    // the branch's PC as the phone sees it
    async status(bid) {
      const S = G.CashierSync; if (!S || !S.linked) return { ok: false, msg: 'البرنامج مش متوصل بالنت' };
      const r = await FB.get('stat/' + bid); if (!r.ok) return { ok: false, msg: 'مفيش نت' };
      const st = r.doc; if (!st) return { ok: false, msg: 'لسه مفيش كمبيوتر بيطبع للفرع ده. اختار الطابعة من إعدادات الفاتورة' };
      // when the cloud itself received the PC's last sign (never the PC's own clock, it may be wrong)
      const seen = Date.parse(st._ut) || st.ts || 0;
      const online = Math.abs(now() - seen) < 3 * 60000;
      if (online && st.old) return { ok: false, online: false, ts: seen, msg: 'كمبيوتر الفرع (' + (st.dev || '') + ') شغال بس محتاج يتحدّث لآخر نسخة' };
      let prs = []; try { prs = JSON.parse(st.printers || '[]'); } catch (e) { prs = []; }
      const p = prs.find(x => x.name === st.sel);
      return { ok: online && !!p && p.ok, online, pc: st.dev || 'الكمبيوتر', ts: seen, printer: st.sel || '', printerOk: !!(p && p.ok), missing: !p };
    },
    // send to the branch's PC and wait for it
    async remote(bid, html, w, onStep, set) {
      const st = await this.status(bid);
      if (!st.online) return { ok: false, msg: st.msg || 'كمبيوتر الفرع مش متوصل دلوقتي' };
      if (!st.printer) return { ok: false, msg: 'كمبيوتر الفرع لسه ما اختارش طابعة' };
      return this.post(bid, Object.assign({ html, w }, set ? { set } : {}), onStep, 'اتبعت لكمبيوتر الفرع..', 'كمبيوتر الفرع ما ردش. اتأكد إنه شغال والبرنامج مفتوح عليه');
    },
    async printInvoice(app, inv) {
      const br = app.core.branch(inv.branchId) || app.br();
      const pg = this.page(inv, br, app), t = this.target('inv', br.id), c = app.db.settings.printers, set = this.prSet(br.id);
      if (t) {
        if (t.dev !== this.myDev().id) return this.send(t, Object.assign({ kind: 'inv', html: pg.html, w: pg.w }, set ? { set } : {}), m => G.UI.toast(m));
        if (this.printerState(t.name) === 'missing') return { ok: false, msg: 'الطابعة ' + t.name + ' مش موجودة على الكمبيوتر ده' };
        return this.local(pg.html, pg.w, t.name, set);
      }
      // a branch that never had a printer: nothing is guessed
      if (c && !(c.old || []).includes(br.id)) return { ok: false, msg: 'لسه ما اخترتش طابعة لفرع ' + br.name + '. من المزيد ← إعدادات الفاتورة' };
      if (this.isPC() && this.selected()) return this.local(pg.html, pg.w, '', set);
      return this.remote(br.id, pg.html, pg.w, m => G.UI.toast(m), set);
    },
    // PC: "I'm here" in the cloud, every minute (also when this PC is stopped waiting for an update)
    async beat(S, bids, old) {
      if (Date.now() - (this._statT || 0) <= 60000) return;
      const prs = JSON.stringify(this.printers().map(p => ({ name: p.name, ok: !!p.ok })));
      const r = await FB.commit([{ set: 'stat/pc_' + this.myDev().id, data: { ts: now(), dev: S.devName(), printers: prs, old: !!old, ver: S.ver() } }].concat(bids.map(b => ({ set: 'stat/' + b, data: { ts: now(), dev: S.devName(), sel: this.selected(), printers: prs, old: !!old, ver: S.ver() } }))));
      if (r.ok) { this._statT = Date.now(); this.beatErr = ''; } else this.beatErr = r.err === 'offline' ? 'مفيش نت' : String(r.err || r.status);
    },
    async onBlocked(S) { if (!this.isPC() || !S.dev || !S.linked) return; await this.beat(S, S.dev.printFor || [], true); },
    // PC: keep its status in the cloud and print the phones' jobs
    async onSync(S, head) {
      if (S.dev) { try { this.seed(S); } catch (e) { } }
      if (!this.isPC() || !S.dev) return;
      const bids = (S.dev.printFor || []).filter(b => S.conf.branches.some(x => x.id === b));
      // the old way (by branch) only for a branch whose printer wasn't written in the settings yet
      await this.beat(S, bids.filter(b => !this.target('inv', b)), !!S.blocked);
      this._seen = this._seen || {};
      for (const b of ['pc_' + this.myDev().id].concat(bids)) {
        const k = 'p_' + b; if (!head[k] || head[k] === this._seen[k]) continue;
        this._seen[k] = head[k];
        const q = await FB.query('print', [['b', '==', b], ['st', '==', 'new']]);
        if (!q.ok) { this._seen[k] = 0; continue; }
        for (const j of q.docs) {
          // an old order nobody waits for any more
          if (Math.abs(now() - (Date.parse(j._ut) || now())) > 5 * 60000) { await FB.commit([{ del: 'print/' + j._id }]); continue; }
          let r; try { r = j.kind === 'bar' ? await G.App.Bar.job(j, G.App) : j.pr && this.printerState(j.pr) === 'missing' ? { ok: false, msg: 'الطابعة مش موجودة على الكمبيوتر' } : await this.local(j.html, j.w || 80, j.pr, j.set); } catch (e) { r = { ok: false, msg: 'حصلت مشكلة في الطباعة' }; }
          await FB.commit([{ set: 'print/' + j._id, data: { st: r.ok ? 'done' : 'err', msg: r.msg || '' }, mask: ['st', 'msg'] }]);
        }
      }
    },
    forceStat() { this._statT = 0; }
  };
  G.CashierPrint = P;
})(window);
