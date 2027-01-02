/* iPhone version: the same bridge the phone program has (window.Android), made from what the browser offers.
   Data files live in IndexedDB; they are read into memory before the program starts, and every change is written back at once. */
(function (G) {
  'use strict';
  const N = Number((/\/v\/(\d+)\//.exec(location.pathname) || [])[1]) || 0;
  const mem = new Map(); let db = null; const dirty = new Set(); let writing = null, failed = 0;
  const open = () => new Promise((ok, no) => {
    const t = setTimeout(() => no(new Error('idb')), 4000); // some iOS versions hang on the first try
    const r = indexedDB.open('cashier', 1); r.onupgradeneeded = () => r.result.createObjectStore('f');
    r.onsuccess = () => { clearTimeout(t); ok(r.result); }; r.onerror = () => { clearTimeout(t); no(r.error); };
  });
  const start = async () => {
    for (let i = 0; !db && i < 3; i++) { try { db = await open(); } catch (e) { if (i === 2) throw e; } }
    db.onclose = db.onversionchange = () => { try { db.close(); } catch (e) { } db = null; };
    await new Promise((ok, no) => { const c = db.transaction('f').objectStore('f').openCursor(); c.onsuccess = () => { const k = c.result; if (!k) return ok(); mem.set(k.key, k.value); k.continue(); }; c.onerror = () => no(c.error); });
    try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => { }); } catch (e) { }
  };
  // all files changed together are written together (all or nothing)
  const flush = () => {
    if (writing || !dirty.size) return writing || Promise.resolve();
    const L = [...dirty]; dirty.clear();
    writing = (async () => {
      try {
        if (!db) db = await open();
        await new Promise((ok, no) => { const t = db.transaction('f', 'readwrite'), s = t.objectStore('f'); L.forEach(k => s.put(mem.get(k), k)); t.oncomplete = ok; t.onerror = t.onabort = () => no(t.error); });
        failed = 0;
      } catch (e) { L.forEach(k => dirty.add(k)); db = null; if (++failed === 3 && G.UI) G.UI.alertDlg('الحفظ على الآيفون', 'مقدرتش أحفظ على الموبايل. اتأكد إن فيه مساحة فاضية وإن النت شغال، وما تقفلش البرنامج.'); }
      writing = null; if (dirty.size) setTimeout(flush, failed ? 1500 : 0);
    })();
    return writing;
  };
  const put = (k, v) => { mem.set(k, v); if (!dirty.size) setTimeout(flush, 0); dirty.add(k); return true; };
  ['visibilitychange', 'pagehide'].forEach(ev => (ev === 'pagehide' ? G : document).addEventListener(ev, () => { flush(); }));
  const settle = async () => { for (let i = 0; i < 50 && (writing || dirty.size); i++) { await flush(); await new Promise(r => setTimeout(r, 20)); } };

  const toFile = (u, i) => { const m = /^data:([^;,]+)[^,]*;base64,(.*)$/.exec(u); const b = atob(m[2]), a = new Uint8Array(b.length); for (let k = 0; k < b.length; k++) a[k] = b.charCodeAt(k); return new File([a], 'Cashier-' + (i + 1) + (m[1] === 'image/jpeg' ? '.jpg' : '.png'), { type: m[1] }); };
  const share = d => { try { if (!navigator.share || (d.files && navigator.canShare && !navigator.canShare(d))) return false; navigator.share(d).catch(() => { }); return true; } catch (e) { return false; } };
  const save = f => { const a = document.createElement('a'); a.href = URL.createObjectURL(f); a.download = f.name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); return true; };

  G.Android = {
    version: () => '1.' + N, isDesktop: () => false, isIPhone: () => true, deviceName: () => (/iPad/.test(navigator.userAgent) ? 'آيباد' : 'آيفون'),
    loadDb: () => mem.get('db') || '', saveDb: s => put('db', s), loadFile: n => mem.get('f/' + n) || '', saveFile: (n, s) => put('f/' + n, s),
    getPref: k => localStorage.getItem('p_' + k) || '', setPref: (k, v) => { localStorage.setItem('p_' + k, v == null ? '' : String(v)); },
    vibrate() { }, setBars(dark, c) { document.querySelectorAll('meta[name=theme-color]').forEach(m => { m.content = c; }); },
    shareImages: (u, t) => { const L = u.split('|').map(toFile); return share({ files: L }) || L.every(save); },
    shareText: t => { if (!share({ text: t })) { try { navigator.clipboard.writeText(t); G.UI.toast('اتنسخ'); } catch (e) { } } },
    shareFile: s => { const f = new File([s], 'Cashier-Backup.txt', { type: 'text/plain' }); return share({ files: [f] }) || save(f); }
  };
  G.CashierWeb = {
    n: N, settle,
    // moves this iPhone to another version of the program (all of it is brought first)
    async switchTo(n) {
      const base = new URL('../' + n + '/', location.href).href;
      const r = await fetch(base + 'files.json', { cache: 'no-store' }).catch(() => null); if (!r) return 'net'; if (r.status === 404) return 'none'; if (!r.ok) return 'net';
      try { const L = await r.json(); const c = await caches.open('cashier-v' + n); await c.addAll(L.map(f => new Request(base + f, { cache: 'reload' }))); } catch (e) { return 'net'; }
      try { G.App && G.App.flush && G.App.flush(true); } catch (e) { } await settle(); if (dirty.size) return 'save';
      localStorage.setItem('web_cur', String(n));
      try { for (const k of await caches.keys()) if (/^cashier-v\d+$/.test(k) && k !== 'cashier-v' + n) await caches.delete(k); } catch (e) { }
      location.replace(base + 'index.html'); return 'ok';
    }
  };
  document.documentElement.classList.add('iphone');
  G.CASHIER_READY = start();
})(window);
