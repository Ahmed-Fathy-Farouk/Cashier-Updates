/* Program updates: checks the latest release; phone downloads the APK and opens Android's installer, PC installs by itself */
(function (G) {
  'use strict';
  const REPO = 'Ahmed-Fathy-Farouk/Cashier-Updates';
  const A = () => G.Android || null;
  const U = {
    latest: null,
    mine() { return G.CashierSync ? G.CashierSync.ver() : 0; },
    async check() {
      try {
        const r = await G.FB.http('GET', 'https://api.github.com/repos/' + REPO + '/releases/latest', { Accept: 'application/vnd.github+json' }, null, 20000);
        if (r.status !== 200) return null;
        const j = JSON.parse(r.text); const m = /\.(\d+)/.exec(j.tag_name || ''); if (!m) return null;
        const asset = n => ((j.assets || []).find(x => x.name === n) || {}).browser_download_url || '';
        this.latest = { n: Number(m[1]), tag: j.tag_name, apk: asset('Cashier.apk'), exe: asset('Cashier-Setup.exe') };
        return this.latest;
      } catch (e) { return null; }
    },
    // the program owner's phone sees every new version; the other devices only the one his phone is already on
    target() { const S = G.CashierSync, L = this.latest; if (G.CashierWeb) return (S && S.head && S.head.ver) || 0; if (!L) return 0; if (!S || S.leads()) return L.n; return Math.min(L.n, (S.head && S.head.ver) || 0); },
    available() { return !!this.mine() && this.target() > this.mine(); },
    url(n, desk) { const L = this.latest; return n === L.n ? (desk ? L.exe : L.apk) : 'https://github.com/' + REPO + '/releases/download/v1.' + n + '/' + (desk ? 'Cashier-Setup.exe' : 'Cashier.apk'); },
    // iPhone: brings the shop's version and opens it
    async runWeb() {
      const v = G.CashierSync.head && G.CashierSync.head.ver; if (!v || this._wb) return; this._wb = true; this.say('بيحدّث نفسه...');
      const r = await G.CashierWeb.switchTo(v).catch(() => 'net'); this._wb = false;
      if (r !== 'ok') this.say(r === 'none' ? 'النسخة الجديدة لسه بتتجهز، جرّب كمان دقيقتين' : r === 'save' ? 'مقدرتش أحفظ على الموبايل، اتأكد إن فيه مساحة' : 'مفيش نت، جرّب تاني', true);
    },
    async run() {
      if (G.CashierWeb) return this.runWeb();
      const a = A(); if (!a || !a.downloadUpdate) { G.UI.alertDlg('التحديث', 'حمّل النسخة الجديدة من لينك GitHub وسطّبها فوق القديمة.'); return; }
      this.say('بيدوّر على آخر نسخة...');
      await this.check();
      const L = this.latest; if (!L) { this.say('مفيش نت، جرّب تاني'); return; }
      const desk = a.isDesktop && a.isDesktop();
      const n = this.target(); if (n <= this.mine()) { this.say('إنت على آخر نسخة'); return; }
      const url = this.url(n, desk); if (!url) { this.say('النسخة الجديدة لسه بتتجهز، جرّب كمان شوية'); return; }
      try { G.App && G.App.flush && G.App.flush(); } catch (e) { }
      this.say(desk ? 'بيحمّل التحديث... البرنامج هيقفل ويتسطب ويفتح لوحده' : 'بيحمّل التحديث... أول ما يخلص دوس "تثبيت"');
      a.downloadUpdate(url);
    },
    // messages: on the "must update" screen under its button, else a normal toast
    say(msg, bad) {
      if (bad && G.App && G.App.logErr && !/^مفيش نت/.test(msg)) G.App.logErr('update', msg);
      const b = document.getElementById('upd-msg');
      if (b) { b.textContent = msg; b.style.color = bad ? '#d33a3a' : ''; return; }
      if (bad) G.UI.alertDlg('التحديث', msg); else G.UI.toast(msg);
    },
    // "there's an update" on the who-are-you screen
    drawLogin() {
      const s = document.getElementById('upd-login'); if (!s) return; s.innerHTML = '';
      if (this.available()) s.appendChild(G.UI.h('button', { class: 'btn soft', style: { marginTop: '18px' }, onclick: () => this.run() }, 'فيه تحديث v1.' + this.target() + ' — حدّث دلوقتي'));
    },
    start() {
      const go = () => this.check().then(() => this.changed());
      setTimeout(go, 8000); setInterval(go, 30 * 60 * 1000);
      let last = 0; document.addEventListener('visibilitychange', () => { if (!document.hidden && Date.now() - last > 60000) { last = Date.now(); go(); } });
    },
    changed() { try { this.drawLogin(); } catch (e) { } try { G.App && G.App._sqDraw && G.App._sqDraw(); } catch (e) { } }
  };
  G.__updMsg = (m, bad) => U.say(m, bad);
  G.CashierUpdate = U;
})(window);
