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
  const monthBack = (back, t) => { const d = new Date(t + 2 * 3600000); d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() - (back || 0)); return d.toISOString().slice(0, 7); };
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
      // the program closed while records were moving between files: each one once
      const seen = new Set(); let twice = false; for (const r of out) if (r && r.id != null) { if (seen.has(r.id)) { twice = true; break; } seen.add(r.id); }
      if (twice) { seen.clear(); const u = out.filter(r => !r || r.id == null || (!seen.has(r.id) && seen.add(r.id))); out.length = 0; for (const r of u) out.push(r); }
      o[k] = out; if (each) each(out);
    });
    return o;
  }

  // the file of a record = the month it was typed (its id starts with that moment): it never moves to another file
  // (some ids of v1.60-1.63 have a fraction after the 8 letters: my6e341v.iuid...)
  const ymOf = t => new Date(t + 2 * 3600000).toISOString().slice(0, 7);
  function idTime(id) { if (typeof id !== 'string' || !/^[0-9a-z]{8}[0-9A-Za-z._-]{2,}$/.test(id)) return 0; const t = parseInt(id.slice(0, 8), 36); return t > 1.6e12 && t < 4.2e12 ? t : 0; }
  const fileOfId = id => { const t = idTime(id); return t ? ymOf(t) : '0000-00'; };
  const KEEP = 12; // months open with the program, beside the running one

  // ---------- what a closed (not opened) month still has to say: sums only ----------
  const P = x => Math.round((Number(x) || 0) * 100);
  function sumMonth(q, sig) {
    const A = { v: 2, sig, last: '', cash: {}, ok: {}, first: {}, fd: {}, sigs: {}, items: {}, cust: {}, ci: {}, rf: {}, n: (q.invoices || []).length };
    const it = id => A.items[id] || (A.items[id] = [0, 0, 0, 0, 0, 0, 0, 0, '', 0, 0, null]); // bought, out, sold, ret, count, last sale, first in, last buy ts/id, last supply ts/qty, import
    const day = (r, d) => { const k = String(d || r.day || '').slice(0, 7); if (k > A.last) A.last = k; };
    const g = (b, d) => { const k = String(d || '').slice(0, 7), B = A.sigs[b] || (A.sigs[b] = {}); return B[k] || (B[k] = [0, 0, 0, 0]); };
    const fd = r => { const k = String(r.day || '').slice(0, 7); if (k && (!A.fd[r.branchId] || k < A.fd[r.branchId])) A.fd[r.branchId] = k; };
    PARTS.forEach(k => (q[k] || []).forEach(r => day(r)));
    (q.cash || []).forEach(c => { const k = c.branchId + '|' + c.box; A.cash[k] = (A.cash[k] || 0) + P(c.amount); });
    (q.invoices || []).forEach(i => {
      fd(i); if (i.status !== 'ok') return; const b = i.branchId; A.ok[b] = (A.ok[b] || 0) + 1; if (!A.first[b] || i.ts < A.first[b][0]) A.first[b] = [i.ts, i.day];
      let pcs = 0, back = false; (i.lines || []).forEach(l => { const x = it(l.itemId); if (i.ts > x[5]) x[5] = i.ts; pcs += l.qty - (l.ret || 0); if (l.ret) back = true; });
      const c = i.customer || {}, ph = String(c.phone || '').replace(/\D/g, ''), nm = String(c.name || '').trim(); if (!ph && !nm) return;
      const B = A.cust[b] || (A.cust[b] = {}), key = ph + '|' + (c.name || ''); const x = B[key] || (B[key] = [ph, c.name || '', 0, 0, 0, [], 0]);
      x[2]++; x[3] += P(i.total); x[4] += pcs; if (!x[5].includes(i.day)) x[5].push(i.day); if (i.ts > x[6]) x[6] = i.ts; if (back) A.ci[i.id] = [b, key];
    });
    (q.returns || []).forEach(r => { if (r.status === 'ok' && r.invoiceId) A.rf[r.invoiceId] = (A.rf[r.invoiceId] || 0) + P(r.refund); });
    (q.expenses || []).forEach(fd);
    (q.purchases || []).forEach(p => { if (p.status !== 'ok') return; const buy = (p.kind || 'buy') === 'buy'; p.lines.forEach(l => { const x = it(l.itemId); if (buy && p.ts >= x[7]) { x[7] = p.ts; x[8] = p.id; } if (p.ts >= x[9] && p.kind !== 'transfer_out') { x[9] = p.ts; x[10] = l.qty; } }); });
    (q.moves || []).forEach(m => { const x = it(m.itemId); x[G.CashierCore.moveKind(m.type)] += m.type === 'transfer_out' || G.CashierCore.moveKind(m.type) === 2 ? -m.qty : m.qty; if (m.qty > 0 && (!x[6] || m.ts < x[6])) x[6] = m.ts; if (m.type === 'import' && x[11] == null) x[11] = m.qty; });
    const add = G.CashierCore.sigAdd(g); ['invoices', 'returns', 'expenses', 'purchases', 'notes', 'counts'].forEach(k => (q[k] || []).forEach(r => { add(k, r); if (k === 'counts' && r.apDay) day(r, r.apDay); }));
    return A;
  }
  function mergeSums(L) {
    const C = { last: '', cash: {}, ok: {}, first: {}, fd: {}, sigs: {}, items: {}, cust: {}, ci: {}, rf: {}, n: 0 };
    L.forEach(A => {
      C.n += A.n; if (A.last > C.last) C.last = A.last; for (const k in A.cash) C.cash[k] = (C.cash[k] || 0) + A.cash[k]; for (const k in A.ok) C.ok[k] = (C.ok[k] || 0) + A.ok[k];
      for (const b in A.first) if (!C.first[b] || A.first[b][0] < C.first[b][0]) C.first[b] = A.first[b];
      for (const b in A.fd) if (!C.fd[b] || A.fd[b] < C.fd[b]) C.fd[b] = A.fd[b];
      for (const b in A.sigs) { const B = C.sigs[b] || (C.sigs[b] = {}); for (const y in A.sigs[b]) { const x = B[y] || (B[y] = [0, 0, 0, 0]); A.sigs[b][y].forEach((v, i) => { x[i] += v; }); } }
      for (const id in A.items) { const y = A.items[id], x = C.items[id]; if (!x) { C.items[id] = y.slice(); continue; } for (let i = 0; i < 5; i++) x[i] += y[i]; if (y[5] > x[5]) x[5] = y[5]; if (y[6] && (!x[6] || y[6] < x[6])) x[6] = y[6]; if (y[7] && y[7] >= x[7]) { x[7] = y[7]; x[8] = y[8]; } if (y[9] && y[9] >= x[9]) { x[9] = y[9]; x[10] = y[10]; } if (x[11] == null) x[11] = y[11]; }
      for (const b in A.cust) { const B = C.cust[b] || (C.cust[b] = {}); for (const k in A.cust[b]) { const y = A.cust[b][k], x = B[k]; if (!x) { B[k] = [y[0], y[1], y[2], y[3], y[4], y[5].slice(), y[6]]; continue; } x[2] += y[2]; x[3] += y[3]; x[4] += y[4]; y[5].forEach(d => { if (!x[5].includes(d)) x[5].push(d); }); if (y[6] > x[6]) x[6] = y[6]; } }
      Object.assign(C.ci, A.ci); for (const id in A.rf) C.rf[id] = (C.rf[id] || 0) + A.rf[id];
    });
    return C;
  }

  function make(io) {
    const cairoMonth = back => monthBack(back, io.now ? io.now() : Date.now());
    const P1 = io.prefix, P = P1 + '2-', SUMS = P + 'sums.json';
    const part = new WeakMap(); let cache = {}, sig = {}, mainCache = '', months = [], lastOrder = {}, touched = new Set(), sweepI = 0, legacy = false, old1 = null, sums = {}, forceFull = false;
    const read = n => { try { return io.read(n) || ''; } catch (e) { return ''; } };
    const fileOf = r => { let m = part.get(r); if (!m) { m = fileOfId(r && r.id); part.set(r, m); } return m; };
    const parse = s => { try { return s ? JSON.parse(s) : null; } catch (e) { return null; } };
    const saveSums = () => io.write(SUMS, JSON.stringify(sums));
    const sumOf = m => { if (sums[m] && sums[m].v === 2) return sums[m]; const s = read(P + m + '.json'); const q = parse(s) || {}; sums[m] = sumMonth(q, sigOf(s)); sums._new = 1; return sums[m]; };
    const putSums = () => { if (!sums._new) return; delete sums._new; saveSums(); };
    // a month that is written again: its sums are made again the next time they are needed
    const put = (m, s) => { if (sums[m]) { delete sums[m]; delete sums._new; saveSums(); } return io.write(P + m + '.json', s) !== false; };
    const S = {
      PARTS,
      track(core) { // remember ids named by every operation on this core
        if (!core || core.stTracked) return; core.stTracked = true;
        core.io = { load: ym => S.open(core.db, ym), sums: miss => S.sums(miss), all: () => { forceFull = true; } };
        const proto = Object.getPrototypeOf(core); let depth = 0, chg = false; const mut = G.CashierCore.mutators();
        const ch = proto.changed; core.changed = function () { chg = true; return ch.apply(this, arguments); };
        Object.getOwnPropertyNames(proto).forEach(n => { const dd = Object.getOwnPropertyDescriptor(proto, n); const f = dd && dd.value; if (typeof f !== 'function' || n === 'constructor' || n === 'changed' || n[0] === '_') return;
          core[n] = function () {
            if (depth) return f.apply(this, arguments);
            if (mut.has(n) && this.db._miss) this.prepare(n, arguments);
            depth = 1; chg = false; const m0 = (this.db._miss || []).length;
            try { return f.apply(this, arguments); } finally { depth = 0; if (chg) { collect(arguments, touched); if ((this.db._miss || []).length !== m0) forceFull = true; } if (core._tids) { core._tids.forEach(id => touched.add(id)); core._tids = null; }
              // something older than the last two months changed: every open month is checked in this save
              if (chg && !forceFull) { const lm = cairoMonth(1); for (const id of touched) { const m = fileOfId(id); if (m < lm && m !== '0000-00' && !(this.itemById && this.itemById.has(id))) { forceFull = true; break; } } } }
          }; });
      },
      touch(id) { if (id) touched.add(id); },
      all() { forceFull = true; },
      // opens with the last year; what is older stays in its files until something asks for it
      load() {
        const raw = io.readMain(); if (!raw) return null;
        let o; try { o = JSON.parse(raw); } catch (e) { return null; }
        if (!o || !o._split) { legacy = true; return o; }
        const sp = o._split; mainCache = ''; const q = {};
        if (sp.v !== 2) { // the files of v1.59 and before: read once, then written the new way
          (sp.months || []).forEach(m => { const c = parse(read(P1 + m + '.json')); if (c) q[m] = c; });
          assemble(o, q); legacy = true; old1 = (sp.months || []).slice(); return o;
        }
        sums = parse(read(SUMS)) || {}; months = (sp.months || []).slice(); lastOrder = sp.order || {};
        const d = new Date((io.now ? io.now() : Date.now()) + 2 * 3600000); d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() - KEEP); const from = d.toISOString().slice(0, 7);
        const miss = months.filter(m => m !== '0000-00' && m < from && sumOf(m).last < from); putSums();
        months.forEach(m => { if (miss.includes(m)) { cache[m] = sums[m].sig; return; } const s = read(P + m + '.json'), c = parse(s); if (c) { q[m] = c; cache[m] = sigOf(s); } });
        assemble(o, q);
        Object.keys(q).forEach(m => { sig[m] = PARTS.map(k => (q[m][k] || []).length).join(','); PARTS.forEach(k => (q[m][k] || []).forEach(r => part.set(r, m))); });
        // v1.60-1.63 could put records in the file without a month: each one goes to its own month in the next save
        const Z = q['0000-00']; if (Z) { let mv = false; PARTS.forEach(k => (Z[k] || []).forEach(r => { const m = fileOfId(r && r.id); if (m !== '0000-00' && !miss.includes(m)) { part.set(r, m); mv = true; } })); if (mv) forceFull = true; }
        months.forEach(m => { if (miss.includes(m)) sig[m] = '-'; });
        if (miss.length) o._miss = miss;
        return o;
      },
      // opens the closed months that hold anything from this month on ('' = all of them)
      open(db, ym) {
        const M = db._miss || []; const L = M.filter(m => !ym || m >= ym || sumOf(m).last >= ym); if (!L.length) return 0;
        S.opened = true; const q = {}; L.forEach(m => { const s = read(P + m + '.json'), c = parse(s) || {}; q[m] = c; cache[m] = sigOf(s); sig[m] = PARTS.map(k => (c[k] || []).length).join(','); PARTS.forEach(k => (c[k] || []).forEach(r => part.set(r, m))); });
        const order = {}; PARTS.forEach(k => { order[k] = (lastOrder[k] || []).filter(x => q[x[0]]); });
        const o = assemble({ _split: { order } }, q); PARTS.forEach(k => { if (o[k].length) db[k] = o[k].concat(db[k] || []); });
        const rest = M.filter(m => !q[m]); if (rest.length) db._miss = rest; else delete db._miss;
        return L.length;
      },
      sums(miss) { const C = mergeSums((miss || []).map(sumOf)); putSums(); return C; },
      // mode: 'fast' (this and last month + what changed) or 'full' (every open month)
      save(db, mode) {
        const by = {}, order = {}, nsig = {}, miss = new Set(db._miss || []); let low = '';
        if (miss.size) low = months.filter(m => !miss.has(m) && m !== '0000-00')[0] || cairoMonth(0);
        PARTS.forEach(k => {
          const L = db[k] || []; const rl = (lastOrder[k] || []).filter(x => miss.has(x[0])).map(x => x.slice()); let last = null;
          for (const r of L) {
            let m = fileOf(r); if (miss.has(m)) { m = low; part.set(r, m); }
            const b = by[m] || (by[m] = {}); (b[k] || (b[k] = [])).push(r);
            if (last && last[0] === m) last[1]++; else { last = [m, 1]; rl.push(last); }
          }
          order[k] = rl;
        });
        const ms = [...new Set(Object.keys(by).concat([...miss]))].sort();
        ms.forEach(m => { nsig[m] = by[m] ? PARTS.map(k => (by[m][k] || []).length).join(',') : '-'; });
        const check = new Set();
        if (mode === 'full' || legacy || forceFull) Object.keys(by).forEach(m => check.add(m));
        else {
          [cairoMonth(0), cairoMonth(1)].forEach(m => check.add(m));
          ms.forEach(m => { if (nsig[m] !== sig[m] || cache[m] == null) check.add(m); });
          touched.forEach(id => check.add(fileOfId(id)));
        }
        touched = new Set();
        let ok = true;
        // the file without a month last: a record leaves it only after it's written in its own month
        [...check].sort().reverse().forEach(m => {
          if (!by[m]) return;
          const s = JSON.stringify(by[m]);
          const g = sigOf(s); if (g !== cache[m]) { if (!put(m, s)) ok = false; else cache[m] = g; }
        });
        // months that became empty
        months.filter(m => !by[m] && !miss.has(m)).forEach(m => { put(m, '{}'); delete cache[m]; });
        months = ms; sig = nsig; lastOrder = order;
        const main = {}; for (const k in db) if (k !== '_miss') main[k] = PARTS.includes(k) ? [] : db[k];
        main._split = { v: 2, months: ms, order };
        const s = JSON.stringify(main);
        const g = sigOf(s); if (ok && g !== mainCache) { if (io.writeMain(s) === false) ok = false; else mainCache = g; }
        if (ok) { legacy = false; forceFull = false; if (old1) { old1.forEach(m => io.write(P1 + m + '.json', '{}')); old1 = null; } }
        return ok;
      },
      // check one old month in the background (edits that weren't caught get saved within a minute or two)
      sweep(db) {
        const miss = db._miss || [], L0 = months.filter(m => !miss.includes(m)); if (!L0.length) return;
        sweepI = (sweepI + 1) % L0.length; const m = L0[sweepI];
        const sub = {}; PARTS.forEach(k => { const L = (db[k] || []).filter(r => part.get(r) === m); if (L.length) sub[k] = L; });
        if (!Object.keys(sub).length) return;
        const s = JSON.stringify(sub);
        const g = sigOf(s); if (g !== cache[m] && put(m, s)) cache[m] = g;
      },
      // for the backup: the files as they are saved, the last two months apart from the older ones
      backupPlan() { return { recent: months.slice(-2), old: months.slice(0, -2).map(m => ({ m, sig: cache[m] || '' })) }; },
      rawMain() { return io.readMain() || ''; }, rawMonth(m) { return read(P + m + '.json'); }, months() { return months.slice(); }, sigs(m) { return cache[m] || ''; },
      // everything, from the files (the program itself keeps only the last year open)
      whole() { const o = parse(io.readMain()); if (!o || !o._split) return o; const q = {}; o._split.months.forEach(m => { q[m] = parse(read(P + m + '.json')) || {}; }); return assemble(o, q); },
      // everything saved here is erased (each file twice: the copy before the last one goes too)
      wipe() { const sp = (parse(io.readMain()) || {})._split || {}; const L = new Set(months.concat(sp.months || [], ['0000-00'])); for (let i = 0; i < 2; i++) { L.forEach(m => io.write(P + m + '.json', '{}')); (old1 || (sp.v !== 2 ? sp.months : null) || []).forEach(m => io.write(P1 + m + '.json', '{}')); io.write(SUMS, '{}'); io.writeMain('{}'); } sums = {}; old1 = null; S.reset(); },
      reset() { cache = {}; sig = {}; mainCache = ''; months = []; lastOrder = {}; touched = new Set(); legacy = true; }
    };
    return S;
  }
  G.CashierStore = { make, assemble, sigOf, PARTS, monthOf, idTime, fileOfId };
})(typeof window !== 'undefined' ? window : globalThis);
