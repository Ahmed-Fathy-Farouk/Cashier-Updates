/* Saving by month: the records of each month (invoices, returns, moves, cash...) live in their own file.
   A save writes only the months that changed, so saving stays fast even after years of data.
   The main file keeps everything else + the exact order of the records, so loading gives back the same data. */
(function (G) {
  const PARTS = ['invoices', 'returns', 'purchases', 'moves', 'expenses', 'cash', 'closings', 'notes', 'notifs', 'logs', 'counts'];
  const monthOf = r => {
    if (r && typeof r.day === 'string' && /^\d{4}-\d{2}/.test(r.day)) return r.day.slice(0, 7);
    const ts = r && Number(r.ts); if (ts > 0) return new Date(ts + 2 * 3600000).toISOString().slice(0, 7);
    return '0000-00';
  };
  const cairoMonth = (back) => { const d = new Date(Date.now() + 2 * 3600000); d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() - (back || 0)); return d.toISOString().slice(0, 7); };
  // collect the ids an operation names (so an edit to an old month is saved right away)
  function collect(args, set) {
    const walk = (v, d) => { if (v == null || d > 3) return; if (typeof v === 'string') { if (v.length >= 4 && v.length <= 48) set.add(v); return; } if (typeof v !== 'object') return;
      if (Array.isArray(v)) { for (let i = 0; i < v.length && i < 400; i++) walk(v[i], d + 1); return; } for (const k in v) walk(v[k], d + 1); };
    for (let i = 0; i < args.length; i++) walk(args[i], 0);
  }

  // short signature of a text (instead of keeping a copy of every file in memory)
  function sigOf(s) {
    let a = 0xdeadbeef, b = 0x41c6ce57; for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677); }
    a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909); b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
    return s.length + ':' + (4294967296 * (2097151 & b) + (a >>> 0)).toString(36);
  }
  // the whole data from the main part + its months
  function assemble(o, q, each) {
    const sp = o._split || {}; delete o._split;
    PARTS.forEach(k => {
      const out = [], pos = {};
      (sp.order && sp.order[k] || []).forEach(([m, n]) => { const L = q[m] && q[m][k]; if (!L) return; const i = pos[m] || 0; for (let j = i; j < i + n && j < L.length; j++) out.push(L[j]); pos[m] = Math.min(L.length, i + n); });
      Object.keys(q).forEach(m => { const L = q[m][k]; if (L && (pos[m] || 0) < L.length) for (let j = pos[m] || 0; j < L.length; j++) out.push(L[j]); });
      o[k] = out; if (each) each(out);
    });
    return o;
  }

  function make(io) {
    const P = io.prefix;
    const part = new WeakMap(), idMonth = new Map(); let cache = {}, sig = {}, mainCache = '', months = [], touched = new Set(), sweepI = 0, legacy = false;
    const S = {
      PARTS,
      track(core) { // remember ids named by every operation on this core
        if (!core || core.stTracked) return; core.stTracked = true;
        const proto = Object.getPrototypeOf(core); let depth = 0, chg = false;
        const ch = proto.changed; core.changed = function () { chg = true; return ch.apply(this, arguments); };
        Object.getOwnPropertyNames(proto).forEach(n => { const dd = Object.getOwnPropertyDescriptor(proto, n); const f = dd && dd.value; if (typeof f !== 'function' || n === 'constructor' || n === 'changed' || n[0] === '_') return;
          core[n] = function () {
            if (depth) return f.apply(this, arguments);
            depth = 1; chg = false;
            try { return f.apply(this, arguments); } finally { depth = 0; if (chg) collect(arguments, touched); if (core._tids) { core._tids.forEach(id => touched.add(id)); core._tids = null; } }
          }; });
      },
      touch(id) { if (id) touched.add(id); },
      load() {
        const raw = io.readMain(); if (!raw) return null;
        let o; try { o = JSON.parse(raw); } catch (e) { return null; }
        if (!o || !o._split) { legacy = true; return o; }
        const sp = o._split; mainCache = '';
        const q = {}; // month -> key -> records
        (sp.months || []).forEach(m => {
          let s = ''; try { s = io.read(P + m + '.json') || ''; } catch (e) { s = ''; }
          let c = null; try { c = s ? JSON.parse(s) : null; } catch (e) { c = null; }
          if (c) { q[m] = c; cache[m] = sigOf(s); }
        });
        assemble(o, q, out => out.forEach(r => { const m = monthOf(r); part.set(r, m); if (r && r.id) idMonth.set(r.id, m); }));
        Object.keys(q).forEach(m => { sig[m] = PARTS.map(k => (q[m][k] || []).length).join(','); });
        // a record whose month moved after it was first saved stays in the file it came from
        Object.keys(q).forEach(m => PARTS.forEach(k => (q[m][k] || []).forEach(r => { part.set(r, m); if (r && r.id) idMonth.set(r.id, m); })));
        months = Object.keys(q).sort();
        return o;
      },
      // mode: 'fast' (this and last month + what changed) or 'full' (every month)
      save(db, mode) {
        const by = {}, order = {}, nsig = {};
        PARTS.forEach(k => {
          const L = db[k] || []; const rl = []; let last = null;
          for (const r of L) {
            let m = part.get(r);
            if (!m) { m = monthOf(r); part.set(r, m); if (r && r.id) { const om = idMonth.get(r.id); if (om && om !== m) touched.add(r.id); idMonth.set(r.id, m); } touched.add('§' + m); }
            const b = by[m] || (by[m] = {}); (b[k] || (b[k] = [])).push(r);
            if (last && last[0] === m) last[1]++; else { last = [m, 1]; rl.push(last); }
          }
          order[k] = rl;
        });
        const ms = Object.keys(by).sort();
        ms.forEach(m => { nsig[m] = PARTS.map(k => (by[m][k] || []).length).join(','); });
        const check = new Set();
        if (mode === 'full' || legacy) ms.forEach(m => check.add(m));
        else {
          [cairoMonth(0), cairoMonth(1)].forEach(m => check.add(m));
          ms.forEach(m => { if (nsig[m] !== sig[m] || cache[m] == null) check.add(m); });
          touched.forEach(id => { if (id[0] === '§') check.add(id.slice(1)); else { const m = idMonth.get(id); if (m) check.add(m); } });
        }
        touched = new Set();
        let ok = true;
        check.forEach(m => {
          if (!by[m]) return;
          const s = JSON.stringify(by[m]);
          const g = sigOf(s); if (g !== cache[m]) { if (io.write(P + m + '.json', s) === false) ok = false; else cache[m] = g; }
        });
        // months that became empty
        months.filter(m => !by[m]).forEach(m => { io.write(P + m + '.json', '{}'); delete cache[m]; });
        months = ms; sig = nsig;
        const main = {}; for (const k in db) main[k] = PARTS.includes(k) ? [] : db[k];
        main._split = { v: 1, months: ms, order };
        const s = JSON.stringify(main);
        const g = sigOf(s); if (ok && g !== mainCache) { if (io.writeMain(s) === false) ok = false; else mainCache = g; }
        if (ok) legacy = false;
        return ok;
      },
      // check one old month in the background (edits that weren't caught get saved within a minute or two)
      sweep(db) {
        if (!months.length) return;
        sweepI = (sweepI + 1) % months.length; const m = months[sweepI];
        const sub = {}; PARTS.forEach(k => { const L = (db[k] || []).filter(r => part.get(r) === m); if (L.length) sub[k] = L; });
        if (!Object.keys(sub).length) return;
        const s = JSON.stringify(sub);
        const g = sigOf(s); if (g !== cache[m] && io.write(P + m + '.json', s) !== false) cache[m] = g;
      },
      // for the backup: the files as they are saved, the last two months apart from the older ones
      backupPlan() { return { recent: months.slice(-2), old: months.slice(0, -2).map(m => ({ m, sig: cache[m] || '' })) }; },
      rawMain() { return io.readMain() || ''; }, rawMonth(m) { return io.read(P + m + '.json') || ''; },
      reset() { cache = {}; sig = {}; mainCache = ''; months = []; touched = new Set(); legacy = true; }
    };
    return S;
  }
  G.CashierStore = { make, assemble, sigOf, PARTS, monthOf };
})(typeof window !== 'undefined' ? window : globalThis);
