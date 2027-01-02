/* Screens for the online part: first connection, joining, approvals, devices, printing */
(function (G) {
  'use strict';
  const App = G.App, CC = G.CashierCore, S = G.CashierSync, P = G.CashierPrint;
  const { h, icon, page, row, listCard, sec, toast, sheet, confirmDlg, alertDlg, vib, card, field, empty, seg, dateTime, dayLabel, timeStr, fmtJ, kv } = G.UI;

  const screen = (...kids) => { const app = document.getElementById('app'); app.innerHTML = ''; const box = h('div', { class: 'login', style: { maxWidth: '420px', margin: '0 auto' } }, h('div', { class: 'logo' }, icon('receipt')), h('div', { style: { fontSize: '24px', fontWeight: 800, margin: '14px 0 6px' } }, 'Cashier'), ...kids); app.appendChild(h('div', { class: 'screen enter-fade' }, box)); return box; };
  const IPH = 'https://ahmed-fathy-farouk.github.io/Cashier-Updates/';
  const spin = t => h('div', { class: 't-sub', style: { margin: '18px 0', textAlign: 'center' } }, t);

  // ---------- start: decide between setup, joining the shop, or the usual login ----------
  App.syncBoot = function () {
    const app = this;
    { let g = null; try { g = JSON.parse(app.pref('sync_gone') || 'null'); } catch (e) { g = null; } if (g && !S.linked) { app.syncRemoved(g.how, g.n); return; } }
    if (S.linked && /"ts"/.test(S.file.load('gone.json') || '')) { app.syncLeaving(); S.start(); return; } // it was sending what it has when the program closed
    if (S.linked && !app.db.users.length) { app.syncRestore(); return; }
    if (S.linked) { S.start(); app.showLogin(); return; }
    screen(spin('بيتوصل بالنت...'));
    S.readDir().then(r => {
      if (!r.ok) {
        const hasLocal = app.db.users.length > 0;
        screen(h('div', { class: 'note blue', style: { margin: '10px 0 16px', textAlign: 'center' } }, 'أول مرة البرنامج بيتفتح على الجهاز ده لازم يبقى فيه نت، عشان يتوصل ببيانات المحل.'),
          h('div', { class: 'muted', style: { textAlign: 'center', margin: '-6px 0 12px', direction: 'ltr' } }, 'code: ' + (r.err || '?') + (r.msg ? ' — ' + String(r.msg).slice(0, 120) : '')),
          h('button', { class: 'btn block', onclick: () => app.syncBoot() }, 'حاول تاني'),
          hasLocal ? h('button', { class: 'btn gray block mt', onclick: () => app.showLogin() }, 'كمّل من غير نت (هيتوصل بعدين)') : null);
        if (hasLocal) app._needLink = true;
        return;
      }
      if (r.empty) {
        // nobody set up the shop yet: this device starts it
        if (app.db.users.length) { app.syncFound(); return; }
        app._founding = true; app.showSetup(); return;
      }
      app.syncJoin(r.users, r.shop);
    });
  };
  // this device's files are gone, but it's one of the shop's devices: like a new phone, everything comes from the cloud
  App.syncRestore = function () {
    const app = this; screen(spin('بيانات الجهاز ده مش موجودة. بيرجّعها من السحابة...'));
    S.restore().catch(() => ({ ok: false, err: 'offline' })).then(r => {
      if (r.ok) { if (App.logErr) App.logErr('lost', ''); toast('البيانات رجعت'); app.showLogin(); return; }
      if (r.err === 'gone') { app.syncBoot(); return; }
      screen(h('div', { class: 'note red', style: { margin: '10px 0 16px', textAlign: 'center', lineHeight: 1.7 } }, 'بيانات الجهاز ده مش موجودة، ومحتاج نت عشان يرجّعها من السحابة. بيانات المحل نفسها سليمة.'), h('button', { class: 'btn block', onclick: () => app.syncRestore() }, 'حاول تاني'));
    });
  };
  // first device: its data becomes the shop's data in the cloud
  App.syncFound = function () {
    const app = this;
    screen(spin('بيجهّز بيانات المحل على النت...'));
    S.found().then(r => {
      if (r.ok) { toast('المحل اتوصل بالنت'); app.showLogin(); return; }
      if (r.err === 'exists') { app.syncBoot(); return; }
      screen(h('div', { class: 'note red', style: { margin: '10px 0 16px', textAlign: 'center' } }, r.err === 'offline' ? 'النت فصل' : 'حصلت مشكلة: ' + (r.msg || r.err)), h('button', { class: 'btn block', onclick: () => app.syncFound() }, 'حاول تاني'), h('button', { class: 'btn gray block mt', onclick: () => app.showLogin() }, 'كمّل من غير نت'));
    });
  };
  // the shop already exists: pick your name, PIN, then (if needed) wait for the owner
  App.syncJoin = function (users, shop) {
    const app = this;
    if (app.db.users.length && !app._joinOk) {
      screen(h('div', { class: 'note blue', style: { margin: '10px 0 16px', textAlign: 'center' } }, 'المحل ' + (shop ? '(' + shop + ') ' : '') + 'متجهز على النت قبل كده. لو كمّلت، بيانات الجهاز ده هتتشال ويتنزل مكانها بيانات المحل.'),
        h('button', { class: 'btn block', onclick: () => { app._joinOk = true; app.syncJoin(users, shop); } }, 'كمّل'),
        h('button', { class: 'btn gray block mt', onclick: () => app.showLogin() }, 'لأ، افتح من غير ربط'));
      return;
    }
    const colors = ['#2f7bf5', '#22a45d', '#f08c00', '#7a5af5', '#e5484d', '#0fa3b1', '#d6409f'];
    const pickUser = () => {
      const grid = h('div', { class: 'users stagger' });
      users.forEach((u, i) => grid.appendChild(h('div', { class: 'ucard tap', onclick: () => { vib(); askPin(u); } }, h('div', { class: 'av', style: { background: colors[i % colors.length] } }, u.name.trim().charAt(0)), h('div', null, u.name))));
      screen(h('div', { class: 't-sub', style: { margin: '4px 0 18px', fontWeight: 600 } }, (shop ? shop + ' — ' : '') + 'انت مين؟'), grid);
    };
    const askPin = u => {
      const inp = h('input', { class: 'inp', type: 'password', inputmode: 'numeric', placeholder: 'الرقم السري', style: { textAlign: 'center', fontSize: '22px', letterSpacing: '4px' } });
      const err = h('div', { class: 't-bad', style: { minHeight: '20px', fontWeight: 600, margin: '8px 0' } });
      const go = async () => {
        const pin = CC.toEn(inp.value).replace(/\D/g, ''); if (pin.length < CC.PIN_MIN) { err.textContent = 'الرقم السري ' + CC.PIN_MIN + ' أرقام على الأقل'; return; }
        btn.disabled = true; err.textContent = '';
        const r = await S.join(u, pin);
        btn.disabled = false;
        if (!r.ok) { err.textContent = r.err === 'offline' ? 'مفيش نت' : 'حصلت مشكلة: ' + (r.msg || r.err); return; }
        if (r.approved) { app.syncDownload(); return; }
        app.syncWait(u, r.ownerFailed);
      };
      const btn = h('button', { class: 'btn block', onclick: go }, 'دخول');
      inp.addEventListener('keydown', e => { if (e.key === 'Enter') go(); });
      screen(h('div', { style: { fontWeight: 800, fontSize: '19px', margin: '6px 0 14px' } }, u.name), inp, err, btn, h('button', { class: 'btn gray block mt', onclick: pickUser }, 'رجوع'));
      setTimeout(() => inp.focus(), 200);
    };
    pickUser();
  };
  App.syncWait = function (u, ownerFailed) {
    const app = this; let stop = false;
    screen(h('div', { class: 'note blue', style: { margin: '10px 0 14px', textAlign: 'center', lineHeight: 1.7 } }, (ownerFailed ? 'الرقم السري مش مطابق، أو صاحب المحل لسه ما فعّلش الرقم السري بتاعه. ' : '') + 'الطلب اتبعت لصاحب المحل. أول ما يوافق من جهازه، البرنامج هيفتح لوحده.'),
      spin('مستني الموافقة...'), h('button', { class: 'btn gray block', onclick: () => { stop = true; app.syncBoot(); } }, 'رجوع'));
    const poll = async () => {
      if (stop) return;
      const d = await S.myDevice();
      if (d.ok && !d.doc) { stop = true; screen(h('div', { class: 'note red', style: { margin: '10px 0 16px', textAlign: 'center' } }, 'صاحب المحل رفض الطلب.'), h('button', { class: 'btn block', onclick: () => app.syncBoot() }, 'رجوع')); return; }
      if (d.ok && d.doc && d.doc.approved) { stop = true; app.syncDownload(); return; }
      setTimeout(poll, 5000);
    };
    setTimeout(poll, 3000);
  };
  App.syncDownload = function () {
    const app = this;
    screen(spin('بينزّل بيانات المحل... (أول مرة بس)'));
    S.finishJoin().then(r => {
      if (r.ok) { toast('الجهاز اتوصل بالمحل'); app.showLogin(); return; }
      screen(h('div', { class: 'note red', style: { margin: '10px 0 16px', textAlign: 'center' } }, 'النت فصل وهو بينزّل البيانات'), h('button', { class: 'btn block', onclick: () => app.syncDownload() }, 'حاول تاني'));
    });
  };
  // another device runs a newer program: this one waits for the update (nothing is lost)
  const kindName = d => d.kind === 'pc' ? 'كمبيوتر' : d.kind === 'ios' ? 'آيفون' : 'موبايل';
  App.syncBlocked = function (v) {
    if (document.getElementById('upd-block')) return;
    const wait = v === -1, web = !!G.CashierWeb;
    const ov = h('div', { id: 'upd-block', class: 'lockov' }, h('div', { class: 'login' }, h('div', { class: 'logo' }, icon('receipt')),
      h('div', { style: { marginTop: '16px', fontWeight: 800, fontSize: '20px' } }, wait ? 'استنى شوية' : web ? 'بيحدّث نفسه' : 'لازم تحدّث البرنامج'),
      h('div', { class: 't-sub', style: { margin: '10px 0 18px', textAlign: 'center', lineHeight: 1.7, maxWidth: '320px' } }, wait ? 'نسخة الآيفون هتشتغل أول ما صاحب المحل يحدّث البرنامج على موبايله.' : web ? 'المحل نقل على نسخة أحدث، والآيفون بينقل عليها لوحده. كل اللي اتعمل عليه محفوظ.' : 'جهاز تاني في المحل اتحدّث لنسخة أحدث، فالجهاز ده وقف لحد ما يتحدّث هو كمان. كل اللي اتعمل عليه محفوظ ومش هيضيع.'),
      h('button', { class: 'btn block', style: { maxWidth: '320px' }, onclick: () => { if (wait) { location.reload(); return; } if (G.CashierUpdate) G.CashierUpdate.run(); } }, wait || web ? 'جرّب تاني' : 'حدّث دلوقتي'),
      h('div', { id: 'upd-msg', style: { minHeight: '48px', marginTop: '16px', maxWidth: '320px', textAlign: 'center', fontWeight: 700, lineHeight: 1.7 } })));
    document.body.appendChild(ov); if (web && !wait) G.CashierUpdate.run();
  };
  // the owner took this device off: it can't be used any more; what it had goes up first
  App.syncLeaving = function () {
    const app = this; app._bkOk = false; if (app.user) app.logout(); { const b = document.getElementById('upd-block'); if (b) b.remove(); }
    app.user = app.realUser = null; app.stack = [];
    screen(h('div', { class: 'note red', style: { margin: '10px 0 6px', textAlign: 'center', lineHeight: 1.7 } }, 'صاحب المحل شال الجهاز ده.'), spin('بيرفع اللي محفوظ عليه، وبعدها هيقفل لوحده. ما تقفلش البرنامج والنت.'));
  };
  App.syncRemoved = function (how, n) {
    const t = how === 'up' && n ? 'اللي كان محفوظ عليه اترفع للمحل (' + App.opsN(n) + ')، وبيانات المحل اتمسحت من عليه.' : how === 'old' && n ? 'بيانات المحل اتمسحت من عليه. فيه ' + App.opsN(n) + ' ما اترفعتش، محفوظة وهتترفع لو صاحب المحل وافق عليه تاني.' : how ? 'بيانات المحل اتمسحت من عليه.' : '';
    screen(h('div', { class: 'note red', style: { margin: '10px 0 16px', textAlign: 'center', lineHeight: 1.7 } }, h('b', null, 'الجهاز ده اتشال من أجهزة المحل.'), t ? h('div', null, t) : null, h('div', null, 'علشان يرجع، لازم يبعت طلب جديد وصاحب المحل يوافق.')),
      h('button', { class: 'btn block', onclick: () => { G.FB.Auth.reset(); App.pref('sync_gone', ''); App._joinOk = true; App.syncBoot(); } }, 'ابعت طلب جديد'));
  };

  // ---------- owner: approval requests ----------
  App.syncRequests = function (list) {
    const app = this;
    const me = app.realUser; if (!me || me.role !== 'owner' || !app.core.can(me, 'devices') || !list || !list.length) return;
    const d = list[0];
    if (app._reqOpen === d._id) return; app._reqOpen = d._id;
    const u = app.core.user(d.userId);
    const pinOk = u && u.pin && d.pinHash && u.pin === d.pinHash;
    sheet('طلب دخول من جهاز جديد', () => [
      card([row({ icon: 'store', color: 'c-blue', title: d.userName || (u && u.name) || 'مستخدم', sub: kindName(d) + ' — ' + (d.name || '') + ' — ' + dateTime(d.ts) })]),
      h('div', { class: 'note ' + (pinOk ? 'green' : 'red'), style: { marginBottom: '12px' } }, pinOk ? 'الرقم السري اللي كتبه صح' : 'الرقم السري اللي كتبه غلط (أو المستخدم ده مالوش رقم سري)'),
      h('div', { class: 'btns' },
        h('button', { class: 'btn', onclick: async e => { e.currentTarget.disabled = true; const ok = await S.approve(d); G.UI.closeTop(); app._reqOpen = null; toast(ok ? 'اتوافق على الجهاز' : 'مفيش نت، جرب تاني'); S._req = -1; app.ntAgain(); } }, 'موافقة'),
        h('button', { class: 'btn redsoft', onclick: async e => { e.currentTarget.disabled = true; const ok = await S.refuse(d); G.UI.closeTop(); app._reqOpen = null; toast(ok ? 'اترفض' : 'مفيش نت، جرب تاني'); S._req = -1; app.ntAgain(); } }, 'رفض'))
    ]);
    vib(40);
  };

  // taking a device off: after it sends what it has, or at once (a stolen or lost one)
  App.dropSheet = async function (app, d, done) {
    const v = await S.devVer(d._id); if (v === null) { toast('مفيش نت'); return; } const old = v < 69;
    const go = async mode => { if (busy) return; busy = true; const ok = await S.dropDevice(d, mode); busy = false; if (!ok) { toast(S.errText()); return; } s.close(); { const st = app.db.settings; delete st['dvs_' + d._id]; delete st['dvc_' + d._id]; app.save(); app._dvL = 0; } toast(mode === 'now' ? 'الجهاز اتقفل' : 'أول ما يتصل بالنت هيرفع اللي عليه ويتقفل'); app.ntAgain(); done(); }; let busy = false;
    const opt = (ic, c, t, sub, on) => h('div', { class: 'card dropo' + (on ? ' tap' : ' off'), onclick: on ? () => { vib(); go(on); } : null }, h('div', { class: 'nh' }, h('div', { class: 'ic ' + c }, icon(ic)), h('div', { class: 'm' }, h('b', null, t), h('small', null, sub))));
    const s = sheet('شيل الجهاز: ' + (d.name || 'جهاز'), () => [
      opt('check', 'c-green', 'شيله بعد ما يرفع اللي عليه', old ? 'الجهاز ده لسه على نسخة قديمة. حدّثه الأول عشان يعرف يرفع اللي عليه ويمسح نفسه.' : 'العادي. يرفع كل اللي محفوظ عليه، وبعدها يتمسح ويتقفل.', old ? '' : 'up'),
      opt('lock', 'c-red', 'اقفله فورًا', 'للمسروق أو الضايع. ما يرفعش أي حاجة، ' + (old ? 'وبياناته تتمسح لما ياخد التحديث.' : 'ويتمسح أول ما يتصل.'), 'now'),
      h('button', { class: 'btn gray block mt', onclick: () => s.close() }, 'إلغاء')]);
    s.el.classList.add('float');
  };

  // ---------- devices ----------
  App.screens.devices = function () {
    const app = this;
    if (!this.see('devices')) return page({ title: 'الأجهزة', back: true, body: [empty('مش معاك صلاحية', 'lock')] });
    const st = this._devS || (this._devS = { list: null, loading: false });
    const body = [];
    if (!S.linked) body.push(h('div', { class: 'note blue' }, 'الجهاز ده لسه مش متوصل بالنت.'));
    else if (!st.list) {
      body.push(h('div', { class: 'muted center', style: { margin: '20px' } }, 'بيحمّل...'));
      if (!st.loading) { st.loading = true; S.devices().then(l => { st.loading = false; st.list = l || []; if (!l) toast('مفيش نت'); app.refresh(); }); }
    } else {
      const mine = G.FB.Auth.uid;
      const ok = st.list.filter(d => d.approved === true && !d.gone);
      body.push(sec('الأجهزة المتوصلة'));
      const boss = app.core.isMain(app.realUser);
      ok.forEach(d => {
        const info = h('div', { style: { display: 'flex', gap: '10px', alignItems: 'flex-start', minWidth: 0 } },
          h('div', { class: 'ic ' + (d.kind === 'pc' ? 'c-purple' : 'c-blue') }, icon('store')),
          h('div', { style: { minWidth: 0 } }, h('b', null, (d.name || 'جهاز') + (d._id === mine ? ' (الجهاز ده)' : '')),
            h('div', { class: 'muted', style: { fontSize: '12.5px', marginTop: '3px', lineHeight: 1.6 } }, kindName(d) + ' — ' + (d.userName || ''), h('br'),
              'حرف الفواتير: ' + (d.letter || '—') + ((d.mainOf || []).length ? ' — الأساسي لـ ' + d.mainOf.map(b => (app.core.branch(b) || {}).name || b).join('، ') : ''))));
        let side = null;
        if (boss) {
          const nIn = G.UI.inp({ value: '', ph: 'اسم جديد' }), lIn = G.UI.inp({ value: '', ph: 'حرف جديد', max: 2 }); lIn.maxLength = 2; lIn.setAttribute('autocapitalize', 'characters'); lIn.style.textTransform = 'uppercase';
          side = h('div', { style: { display: 'grid', gap: '6px' } }, nIn, h('div', { style: { display: 'grid', gridTemplateColumns: '1fr auto', gap: '6px' } }, lIn,
            h('button', { class: 'btn soft', style: { height: '44px', padding: '0 14px' }, onclick: async () => {
              const nm = nIn.value.trim(), lt = lIn.value.trim();
              if (!nm && !lt) { toast('اكتب الاسم أو الحرف الجديد'); return; }
              try { if (await S.renameDevice(d._id, nm || null, lt || null, ok)) { toast('اتحفظ'); st.list = null; app.refresh(); } else toast(S.errText()); } catch (e) { toast(e.message); }
            } }, 'حفظ')),
            d._id !== mine ? h('button', { class: 'btn gray', style: { height: '38px', fontSize: '13px' }, onclick: async () => {
              App.dropSheet(app, d, () => { st.list = null; app.refresh(); });
            } }, 'شيل الجهاز') : null);
        }
        body.push(card([side ? h('div', { class: 'two', style: { alignItems: 'start' } }, info, side) : info]));
      });
      // main device of each branch: its invoices have plain numbers, the others add their letter
      body.push(sec('الجهاز الأساسي لكل فرع'));
      body.push(h('div', { class: 'muted', style: { margin: '0 8px 8px' } }, 'فواتير الجهاز الأساسي بأرقام عادية (2398)، وأي جهاز تاني بيزوّد حرفه (2398B) عشان الأرقام ما تتكررش أبدًا.'));
      app.db.branches.forEach(b => {
        const cur = ok.find(d => (d.mainOf || []).includes(b.id));
        body.push(card([field(b.name, G.UI.select(ok.map(d => ({ v: d._id, t: (d.name || 'جهاز') + ' — ' + (d.userName || '') })).concat(cur ? [] : [{ v: '', t: 'مفيش' }]), cur ? cur._id : '', async v => {
          if (!v) return; if (await S.setMain(b.id, v, ok)) { toast('اتحفظ'); st.list = null; app.refresh(); } else toast(S.errText());
        }))]));
      });
    }
    // the iPhone version's link
    if (S.linked && app.isOwner()) body.push(sec('نسخة الآيفون'), card([h('div', { class: 'muted', style: { marginBottom: '10px', lineHeight: 1.7 } }, 'ابعت اللينك للي معاه آيفون: يفتحه من Safari ويضيفه للشاشة الرئيسية، وبعدين يدخل باسمه ورقمه السري.'),
      h('button', { class: 'btn soft block', onclick: () => { vib(); App.shareText(IPH); if (P.isPC()) toast('اللينك اتنسخ'); } }, icon('share'), 'ابعت لينك الآيفون')]));
    return page({ title: 'الأجهزة', back: true, actions: [G.UI.circle('swap', () => { st.list = null; app.refresh(); })], body });
  };

  // ---------- sync status square (top of More, left) ----------
  const CLOUD = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M7 18a5 5 0 1 1 .9-9.9A6 6 0 0 1 19 10a4 4 0 0 1-1 8z"/>';
  App.syncSquare = function () {
    const app = this;
    if (!S.linked && !app._needLink) return null;
    const waiting = () => S.linked && !S.newer && S.status !== 'ok' && S.pendingCount() > 0;
    const el = h('div', { class: 'syncsq', onclick: async () => { vib(8); if (!waiting() && G.CashierUpdate && G.CashierUpdate.available()) { await G.CashierUpdate.check(); if (await confirmDlg('فيه نسخة جديدة', 'نسخة v1.' + G.CashierUpdate.target() + ' جاهزة. تحدّث دلوقتي؟ كل اللي اتعمل محفوظ.', 'حدّث')) G.CashierUpdate.run(); return; } if (!S.linked) { app.syncBoot(); return; } S.sync(true); if (S.pendingCount()) { app.pendingSheet(); return; } if (S.status === 'ok' && app.isOwner() && app.onlineSheet) { app.onlineSheet(); return; } toast(S.status === 'ok' ? 'متزامن مع كل الأجهزة' : 'مفيش نت دلوقتي'); } });
    const draw = () => {
      const n = S.pendingCount();
      let cls, ic, t;
      if (!S.linked) { cls = 'off'; ic = '<path d="M4 4l16 16"/>'; t = 'مش متوصل'; }
      else if (S.newer || (!waiting() && G.CashierUpdate && G.CashierUpdate.available())) { cls = 'new'; ic = '<path d="M12 9v4M12 16h.01"/>'; t = 'فيه<br>تحديث'; }
      else if (S.status === 'ok') { cls = 'ok'; ic = '<path d="M9.5 13.5l2 2 3.5-3.5"/>'; t = 'متصل'; }
      else if (S.status === 'wait') { cls = 'wait'; ic = '<path d="M12 15V10M9.5 12.5L12 10l2.5 2.5"/>'; t = 'بيرفع ' + n; }
      else { cls = 'off'; ic = '<path d="M4 4l16 16"/>'; t = 'مش متصل' + (n ? '<br>' + n + ' عملية' : ''); }
      el.className = 'syncsq ' + cls; el.innerHTML = CLOUD + ic + '</svg><div>' + t + '</div>';
    };
    draw(); App._sqDraw = draw;
    if (!App._sqHooked) { App._sqHooked = true; S.listeners.push(() => { try { App._sqDraw && App._sqDraw(); } catch (e) { } }); }
    return el;
  };
  // ---------- what is waiting to be sent to the other devices ----------
  const PART = { settings: 'الإعدادات', branches: 'بيانات الفرع', users: 'المستخدمين', categories: 'فئات الأصناف', expenseCats: 'بنود المصاريف', oldMonths: 'الشهور القديمة' };
  const FOUND = { sunk: 'المصاريف المهلكة', assets: 'الأصول الثابتة' };
  // one waiting operation in plain words: { ic, c, t (what), d (details), v (amount), who, br }
  App.pendingText = function (c) {
    const core = this.core, db = this.db, a = c.a || [], pre = c.ctx.ts.toString(36) + c.ctx.dev, boss = this.isBoss();
    const mk = (ic, cl, t, d, o) => Object.assign({ ic, c: cl, t, d: d || '' }, o || {});
    const made = L => (L || []).find(x => x && typeof x.id === 'string' && x.id.startsWith(pre)); const byId = (L, id) => (L || []).find(x => x.id === id);
    const it = id => { const x = byId(db.items, id); return x ? x.code : ''; };
    const p0 = a[0] && typeof a[0] === 'object' ? a[0] : {}; const box = x => x ? { v: x, br: x.branchId, who: x.userId } : {};
    const inv = x => x ? { v: x.total, br: x.branchId, who: x.sellerId || x.userId } : { br: p0.branchId, who: p0.userId };
    const ret = x => x ? { v: x.refund, br: x.branchId, who: x.byId || x.userId } : { br: p0.branchId, who: p0.userId };
    const pur = x => x ? { v: boss ? x.total : null, br: x.branchId, who: x.doerId || x.userId } : { br: p0.branchId, who: p0.userId };
    const exp = x => x ? { v: x.amount, br: x.branchId, who: x.doerId || x.userId } : { br: p0.branchId, who: p0.userId };
    let x;
    switch (c.m) {
      case 'createSale': x = made(db.invoices); return mk('cart', 'c-green', (x && x.own ? 'مبيعات للشركاء ' : 'فاتورة مبيعات ') + (x ? x.no : ''), x ? x.lines.map(l => l.code + (l.qty > 1 ? ' ×' + l.qty : '')).join('، ') : '', inv(x));
      case 'editInvoice': x = byId(db.invoices, a[0]); return mk('edit', 'c-blue', 'تعديل فاتورة ' + (x ? x.no : ''), '', inv(x));
      case 'cancelInvoice': x = byId(db.invoices, a[0]); return mk('x', 'c-red', 'إلغاء فاتورة ' + (x ? x.no : ''), a[2] || '', inv(x));
      case 'createReturn': case 'createOldReturn': x = made(db.returns); return mk('ret', 'c-orange', (p0.exchange && (p0.exchange.lines || []).length ? 'استبدال ' : 'مرتجع ') + (x ? x.no : ''), x ? (x.lines || []).map(l => l.code + (l.qty > 1 ? ' ×' + l.qty : '')).join('، ') : '', ret(x));
      case 'editReturn': x = byId(db.returns, a[0]); return mk('edit', 'c-blue', 'تعديل مرتجع ' + (x ? x.no : ''), '', ret(x));
      case 'cancelReturn': x = byId(db.returns, a[0]); return mk('x', 'c-red', 'إلغاء مرتجع ' + (x ? x.no : ''), '', ret(x));
      case 'createPurchase': x = made(db.purchases); return mk('truck', 'c-purple', 'فاتورة مشتريات ' + (x ? x.no : ''), x ? x.lines.length + ' صنف' : '', pur(x));
      case 'editPurchase': x = byId(db.purchases, a[0]); return mk('edit', 'c-blue', 'تعديل مشتريات ' + (x ? x.no : ''), '', pur(x));
      case 'cancelPurchase': x = byId(db.purchases, a[0]); return mk('x', 'c-red', 'إلغاء مشتريات ' + (x ? x.no : ''), '', pur(x));
      case 'purchaseImages': return mk('edit', 'c-blue', 'صور فاتورة مشتريات', '', { who: a[0] });
      case 'addExpense': x = made(db.expenses); return mk('wallet', 'c-red', 'مصروف', x ? x.catName : '', exp(x));
      case 'editExpense': x = byId(db.expenses, a[0]); return mk('edit', 'c-blue', 'تعديل مصروف', x ? x.catName : '', exp(x));
      case 'cancelExpense': x = byId(db.expenses, a[0]); return mk('x', 'c-red', 'إلغاء مصروف', x ? x.catName : '', exp(x));
      case 'transferExpense': x = byId(db.expenses, a[1]); return mk('swap', 'c-purple', 'تحويل مصروف لفرع تاني', (x ? x.catName + ' ' : '') + 'لـ' + ((core.branch(a[2]) || {}).name || ''), Object.assign(exp(x), { who: a[0] }));
      case 'setClockCfg': return mk('clock', 'c-blue', 'ساعة البرنامج', '', { who: a[0] });
      case 'monthWarnOk': return mk('edit', 'c-blue', 'مراجعة تنبيه شهر', a[2], { br: a[1], who: a[0] });
      case 'cashOp': return mk('wallet', 'c-green', 'حركة فلوس', a[4] || '', { v: boss ? Number(a[3]) : null, br: a[1], who: a[0] });
      case 'transfer': return mk('swap', 'c-purple', 'تحويل بين الفروع', it(a[3]) + ' ×' + a[4] + ' إلى ' + ((core.branch(a[2]) || {}).name || ''), { br: a[1], who: a[0] });
      case 'saveItem': return mk('tag', 'c-blue', 'تعديل صنف', (a[2] && a[2].code) || it(a[2] && a[2].id), { br: a[1], who: a[0] });
      case 'deleteItem': return mk('tag', 'c-red', 'مسح صنف', it(a[1]), { who: a[0] });
      case 'adjustStock': case 'itemCount': return mk('tag', 'c-orange', 'تعديل عدد صنف', it(a[1]), { who: a[0] });
      case 'startCount': case 'setCountEntry': case 'setCountDoer': case 'finishCount': case 'approveCount': case 'cancelCount': return mk('tag', 'c-orange', 'جرد', c.m === 'setCountEntry' ? it(a[1]) : { startCount: 'بداية', finishCount: 'خلص', approveCount: 'اعتماد', cancelCount: 'إلغاء' }[c.m] || '', {});
      case 'autoClose': case 'closeDay': return mk('clock', 'c-gray', 'تقفيل يوم', '', { br: typeof a[0] === 'string' ? a[0] : p0.branchId });
      case 'autoMonthClose': return mk('clock', 'c-gray', 'تقفيل شهر', '', { br: a[0] });
      case 'editMonthClose': return mk('edit', 'c-blue', 'تعديل تقفيل شهر', '', { br: a[1], who: a[0] });
      case 'setDistribution': return mk('hand', 'c-green', 'توزيع أرباح', '', { v: boss ? Number(a[3]) : null, br: a[1], who: a[0] });
      case 'saveOldMonth': case 'delOldMonth': return mk('edit', 'c-blue', 'شهر قديم', '', { who: a[0] });
      case 'foundImport': return mk('founding', 'c-blue', 'استيراد ' + (FOUND[a[2]] || 'التأسيس'), (a[3] || []).length + ' بند', { br: a[1], who: a[0] });
      case 'foundItem': case 'foundDel': return mk('founding', 'c-blue', (c.m === 'foundDel' ? 'مسح بند من ' : 'بند في ') + (FOUND[a[2]] || 'التأسيس'), boss && a[3] && a[3].name ? a[3].name : '', { br: a[1], who: a[0] });
      case 'setOpeningCash': return mk('founding', 'c-blue', 'الفلوس اللي في الإيد', '', { v: boss ? Number(a[2]) : null, br: a[1], who: a[0] });
      case 'savePartner': case 'delPartner': case 'partnerCapital': case 'partnerTransfer': return mk('hand', 'c-green', 'تعديل الشركاء', boss && a[2] && a[2].name ? a[2].name : '', { br: a[1], who: a[0] });
      case 'addSeller': return mk('users', 'c-green', 'إضافة بائع', a[2], { br: a[1], who: a[0] });
      case 'removeSeller': return mk('users', 'c-red', 'مسح بائع', this.userName(a[2]), { br: a[1], who: a[0] });
      case 'saveUser': case 'reviveUser': case 'deleteUser': case 'savePerms': case 'setSellerDefaults': return mk('users', 'c-blue', 'تعديل المستخدمين', a[1] && a[1].name ? a[1].name : '', { who: a[0] });
      case 'changePin': return mk('lock', 'c-gray', 'تغيير رقم سري', '', { who: a[0] });
      case 'addSupplier': case 'reviveSupplier': return mk('truck', 'c-purple', 'تاجر', c.m === 'addSupplier' ? a[1] : '', {});
      case 'addCategory': case 'updateCategory': case 'moveCategory': case 'setCatHidden': case 'applyCatsAll': return mk('tag', 'c-blue', 'فئات الأصناف', (a[1] && a[1].name) || (a[2] && a[2].name) || '', { who: a[0] });
      case 'saveExpenseCat': case 'saveExpenseCatAll': case 'deleteExpenseCat': case 'reviveExpenseCat': return mk('wallet', 'c-blue', 'بنود المصاريف', (a[2] && a[2].name) || (c.m === 'saveExpenseCatAll' ? a[2] : ''), { who: a[0] });
      case 'hrSign': return mk('users', 'c-green', 'HR: ' + ({ i: 'حضور', o: 'انصراف', l: 'ذهاب للغداء', b: 'عودة من الغداء' }[p0.k] || 'إمضاء'), (core.hrPerson(p0.sid) || {}).name || '', { br: p0.branchId, who: p0.userId });
      case 'hrSaveStaff': case 'hrDropStaff': case 'hrEdit': case 'hrRef': case 'hrFlagSeen': case 'hrSet': return mk('users', 'c-blue', 'HR: تعديل', c.m === 'hrSaveStaff' ? (a[1] || {}).name || '' : c.m === 'hrSet' ? '' : (core.hrPerson(a[1]) || {}).name || '', { who: a[0] });
      case 'addBranch': return mk('founding', 'c-green', 'فرع جديد', a[1], { who: a[0] });
      case 'wipeAll': return mk('x', 'c-red', 'مسح كل البيانات', '', { who: a[0] });
      case 'patch': { const k = [...new Set((a[0] || []).map(o => PART[o.p[0]] || 'الإعدادات'))]; const l = this.patchLines(a[0]); if (!l.length) return mk('clock', 'c-gray', 'تحديث داخلي', 'البرنامج عمله لوحده'); return mk('gear', 'c-gray', 'تعديل ' + k.join(' و'), boss ? [...new Set(l.map(y => y.l))].slice(0, 3).join('، ') : ''); }
      default: return mk('gear', 'c-gray', 'تعديل الإعدادات', '', { who: typeof a[0] === 'string' ? a[0] : '' });
    }
  };
  App.pendingSheet = function () {
    const app = this; let open = true;
    const s = sheet('مستني يتزامن', () => {
      const L = S.pending.filter(c => app.isOwner() || !(c.a && c.a[0] && c.a[0].own)).reverse(); const now = CC.clock ? CC.clock() : Date.now(); const td = CC.cymd(now);
      if (!L.length) return h('div', { class: 'pdone' }, h('div', { class: 'ic c-green' }, icon('check')), h('b', null, 'كله اتزامن'), h('div', { class: 'muted' }, 'كل الأجهزة عليها نفس البيانات'));
      const off = S.status === 'off';
      return [h('div', { class: 'note ' + (off ? 'orange' : 'blue') }, off ? 'مفيش نت. ' + L.length + ' عملية محفوظة على الجهاز ده، وهتترفع لوحدها أول ما النت يرجع.' : 'بيرفع ' + L.length + ' عملية دلوقتي...'),
        h('div', { class: 'pend' }, listCard(L.slice(0, 200).map(c => { let x; try { x = app.pendingText(c); } catch (e) { x = { ic: 'gear', c: 'c-gray', t: 'تعديل', d: '' }; }
          const day = CC.cymd(c.ctx.ts); const b = x.br && app.core.branch(x.br); const who = x.who && app.db.users.some(u => u.id === x.who) ? app.userName(x.who) : '';
          return row({ onclick: () => { vib(8); app.pendingDetail(c); }, right: app.canDrop(c) ? h('button', { class: 'xb', title: 'إلغاء', onclick: e => { e.stopPropagation(); vib(); app.dropAsk(c); } }, icon('x')) : null, icon: x.ic, color: x.c, title: x.t, sub: [x.d, [b && app.db.branches.length > 1 ? b.name : '', who, (day !== td ? dayLabel(day) + ' ' : '') + timeStr(c.ctx.ts)].filter(Boolean).join(' — ')].filter(Boolean).join('\n'), end: x.v != null && !isNaN(x.v) ? fmtJ(x.v) : null }); }))),
        L.length > 200 ? h('div', { class: 'muted center' }, 'و' + (L.length - 200) + ' كمان') : null,
        off ? h('button', { class: 'btn soft block mt', onclick: () => { vib(); S.sync(true); toast('بيجرّب يتصل...'); } }, 'جرّب دلوقتي') : null];
    }, { onClose: () => { open = false; S.listeners = S.listeners.filter(f => f !== on); } });
    s.el.classList.add('float');
    let last = ''; const key = () => S.status + S.pending.map(c => c.id).join(); last = key();
    const on = () => { if (open && key() !== last) { last = key(); s.refresh(); } };
    S.listeners.push(on);
  };
  // ---------- an operation the cloud refused (another device got there first) ----------
  App.refusedText = function (c) {
    const db = this.db, a = c.a || [], p0 = a[0] && typeof a[0] === 'object' ? a[0] : {}; const inv = id => { const i = (S.conf.invoices || []).find(x => x.id === id); return i ? 'فاتورة ' + i.no : 'فاتورة'; };
    if (c.m === 'createReturn') return ((p0.exchange && (p0.exchange.lines || []).length) ? 'تبديل' : 'مرتجع') + ' من ' + inv(p0.invoiceId);
    if (c.m === 'editInvoice') return 'تعديل ' + inv(a[0]); if (c.m === 'cancelInvoice') return 'إلغاء ' + inv(a[0]);
    if (c.m === 'createSale') return (p0.own ? 'مبيعات للشركاء ' : 'فاتورة مبيعات ') + (p0._no || ''); if (c.m === 'createPurchase') return 'فاتورة مشتريات'; void db;
    return App.pendingText.call(this, c).t;
  };
  App.showRefused = async function () {
    if (this._refOpen || !this.user || this.headless) return; const P = k => { try { return JSON.parse(this.pref(k) || '[]'); } catch (e) { return []; } };
    const me = S.devCode(), L = P('sync_refused').filter(x => x.dev === me || this.isOwner()); if (!L.length) return;
    this._refOpen = true; let D = null; try { D = await S.devices(); } catch (e) { D = null; }
    const nm = x => { if (x.dev === me) return 'الجهاز ده'; const d = (D || []).find(d => String(d._id || d.id || '').startsWith(x.dev)); return d && d.name ? d.name : 'جهاز تاني'; };
    await alertDlg('عملية ما اتقبلتش', L.slice(-5).map(x => '• ' + x.t + '\nمن: ' + nm(x) + (x.u ? ' — ' + this.userName(x.u) : '') + ' — ' + dateTime(x.ts) + '\nالسبب: ' + x.why).join('\n\n') + '\n\nجهاز تاني كان سجّل حاجة على نفس العملية قبلها، فدي ما اتسجلتش. لو فيه فلوس خرجت أو دخلت بيها، راجعها.');
    const ids = new Set(L.map(x => x.id)); this.pref('sync_refused', JSON.stringify(P('sync_refused').filter(x => !ids.has(x.id)))); this._refOpen = false;
  };
    // only an owner takes back an operation (a seller must not be able to erase a sale without a trace)
  App.canDrop = function (c) {
    if (!this.isOwner() || c.sent || ['autoClose', 'closeDay', 'autoMonthClose', 'changePin'].includes(c.m)) return false;
    if (c.m === 'patch' && !this.patchLines(c.a[0]).length) return false;
    return !(c.m === 'saveUser' && c.a[1] && c.a[1].pin);
  };
  App.dropAsk = async function (c, done) {
    const x = this.pendingText(c);
    if (!await confirmDlg('إلغاء العملية', x.t + (x.d ? '\n' + x.d : '') + (x.v != null && !isNaN(x.v) ? '\n' + fmtJ(x.v) : '') + '\n\nهتتمسح من على الجهاز ده كأنها ما حصلتش، ومش هتتبعت لباقي الأجهزة.', 'الغيها', true)) return;
    const r = await S.dropPending(c.id);
    if (r.ok) { toast('اتلغت'); if (done) done(); this.refresh(); return; }
    if (r.need) alertDlg('مش هينفع تتلغي من هنا', 'فيه بعدها ' + r.need.length + ' عملية معتمدة عليها أو رقمها هيتغير:\n' + r.need.slice(0, 6).map(n => '• ' + this.pendingText(n).t).join('\n') + '\n\nالغي دول الأول، أو الغيها عادي من السجل بتاعها.');
    else toast(r.msg);
  };
  const LBL = { name: 'الاسم', address: 'العنوان', phone: 'رقم الواتساب', social: 'السوشيال', links: 'لينكات السوشيال', logo: 'اللوجو', icon: 'أيقونة الفرع', footer: 'سياسة الاستبدال', hours: 'المواعيد', short: 'اختصار الفرع', returnDays: 'مدة المرتجع بالأيام', targets: 'التارجت', codeStats: 'إعدادات حالة الأكواد', returnReasons: 'أسباب المرتجع', partners: 'الشركاء', excludedCustomers: 'الزباين المستثنيين', order: 'الترتيب', receipt: 'شكل الفاتورة', founding: 'التأسيس', capFrozen: 'تثبيت رأس المال', seq: 'العدادات',
    theme: 'المظهر', anim: 'الحركة', lockMins: 'قفل البائع بعد (دقيقة)', ownerLockMins: 'قفل صاحب المحل بعد (دقيقة)', dayNotif: 'إشعار تقفيل اليوم', held: 'الفواتير المعلقة', sellerDefaults: 'صلاحيات البائع الأساسية', perms: 'الصلاحيات', limits: 'الحدود', pin: 'الرقم السري', active: 'شغال', deleted: 'ممسوح', branches: 'الفروع', role: 'النوع', prefix: 'حرف الكود', inTarget: 'داخل في التارجت', hidden: 'مخفي', asset: 'أصل ثابت',
    on: 'التشغيل', at: 'الساعة', devs: 'الأجهزة', open: 'الفتح', close: 'القفل', t1: 'تارجت القطع', t2: 'تارجت السعر', threshold: 'بعد كام قطعة', value: 'المبلغ', margin: 'أعلى من النهائي بـ', sel: 'البائعين', exp: 'بنود المصاريف', paper: 'مقاس الورق' };
  // what a settings change did: [{ l, f, t }]
  App.patchLines = function (ops) {
    const out = []; const val = (k, v) => v == null || v === '' ? 'فاضي' : k === 'pin' || k === 'logo' || k === 'icon' ? 'اتغير' : typeof v === 'boolean' ? (v ? 'أيوه' : 'لأ') : Array.isArray(v) ? (v.every(x => typeof x === 'string' && !/^[a-z0-9_]{6,}$/i.test(x)) ? v.join('، ') : v.length + ' عنصر') : typeof v === 'object' ? 'اتحدد' : String(v).slice(0, 80);
    const cmp = (path, a, b, d) => { if (JSON.stringify(a) === JSON.stringify(b)) return; const k = path[path.length - 1];
      if (d < 3 && b && typeof b === 'object' && !Array.isArray(b) && (a == null || (typeof a === 'object' && !Array.isArray(a)))) { a = a || {}; new Set(Object.keys(a).concat(Object.keys(b))).forEach(x => cmp(path.concat(x), a[x], b[x], d + 1)); return; }
      const l = path.map(x => LBL[x]).filter(Boolean).join(' — '); if (!l) return; out.push({ l, f: val(k, a), t: val(k, b) }); };
    (ops || []).forEach(o => {
      let old = S.conf; for (const k of o.p) old = old == null ? undefined : old[k];
      if (o.id != null) { const was = Array.isArray(old) ? old.find(x => x && x.id === o.id) : null; const nm = (o.v && o.v.name) || (was && was.name) || ''; const w = PART[o.p[0]] || '';
        if (o.del) out.push({ l: w, t: 'اتمسح ' + nm }); else if (!was) out.push({ l: w, t: 'اتضاف ' + nm }); else { const n0 = out.length; cmp([], was, o.v, 0); out.slice(n0).forEach(x => { x.l = nm + ' — ' + x.l; }); } return; }
      if (PART[o.p[0]] && o.p.length === 1) { out.push({ l: PART[o.p[0]], t: 'الترتيب أو أكتر من حاجة اتغيرت' }); return; }
      cmp(o.p.slice(1), old, o.del ? undefined : o.v, 0);
    });
    return out;
  };
  App.pendingDetail = function (c) {
    const app = this, db = this.db, core = this.core, boss = this.isBoss(), a = c.a || [], x = this.pendingText(c), pre = c.ctx.ts.toString(36) + c.ctx.dev;
    const made = L => (L || []).filter(y => y && typeof y.id === 'string' && y.id.startsWith(pre)); const nameOf = l => { const i = (db.items || []).find(z => z.id === l.itemId); return l.name || (i && i.name) || ''; };
    const tbl = (H, R) => card([h('table', { class: 'pdt' }, h('tr', null, H.map(t => h('th', null, t))), R.map(r => h('tr', null, r.map(t => h('td', null, t == null ? '' : t)))))]);
    const kvs = L => card(L.filter(r => r && r[1] != null && r[1] !== '').map(([l, v]) => kv(l, v)));
    const b = x.br && core.branch(x.br); const who = x.who && db.users.some(u => u.id === x.who) ? this.userName(x.who) : '';
    const out = [kvs([['الفرع', b && b.name], ['مين', who], ['الوقت', dateTime(c.ctx.ts)], ['المبلغ', x.v != null && !isNaN(x.v) ? fmtJ(x.v) : ''], !x.d || ['createSale', 'createReturn', 'createOldReturn', 'createPurchase'].includes(c.m) ? null : ['التفاصيل', x.d]])];
    const sale = v => { out.push(tbl(['الكود', 'الصنف', 'العدد', 'الإجمالي'], v.lines.map(l => [l.code, nameOf(l), l.qty, fmtJ(CC.r2(l.qty * l.price))]))); out.push(kvs([['فاتورة', v.no], ['نقدي', fmtJ(v.cash)], ['فودافون كاش', v.voda ? fmtJ(v.voda) : ''], ['العميل', v.customer && [v.customer.name, v.customer.phone].filter(Boolean).join(' — ')]])); };
    const idIn = L => (L || []).find(y => y.id === a[0]);
    if (['createSale', 'createReturn', 'createOldReturn'].includes(c.m)) {
      made(db.returns).forEach(r => { out.push(tbl(['الكود', 'الصنف', 'العدد', 'المسترد'], (r.lines || []).map(l => [l.code, nameOf(l), l.qty, fmtJ(CC.r2(l.qty * l.price))]))); out.push(kvs([['السبب', r.reason], ['المسترد', fmtJ(r.refund)], ['بدل بفاتورة', r.exchangeTotal ? fmtJ(r.exchangeTotal) : '']])); });
      made(db.invoices).forEach(sale);
    }
    if (c.m === 'createPurchase') made(db.purchases).forEach(p => { out.push(tbl(['الكود', 'الصنف', 'العدد', boss ? 'الجملة' : 'البيع'], p.lines.map(l => [l.code, nameOf(l), l.qty, fmtJ(boss ? l.cost : l.price)]))); out.push(kvs([['التاجر', [...new Set(p.lines.map(l => l.supplier).filter(Boolean))].join('، ')]])); });
    if (c.m === 'cancelInvoice' || c.m === 'editInvoice') { const v = idIn(db.invoices); if (v) sale(v); }
    if (c.m === 'addExpense' || c.m === 'editExpense' || c.m === 'cancelExpense') { const e = made(db.expenses)[0] || idIn(db.expenses); if (e) out.push(kvs([['البند', e.catName], ['ملاحظة', e.note], ['من', e.box === 'safe' ? 'خزنة الفرع' : 'الدرج'], ['أصل ثابت', e.asset ? e.assetName || 'أيوه' : '']])); }
    if (c.m === 'foundImport' && boss) out.push(tbl(['البند', 'النوع', 'المبلغ'], (a[3] || []).map(r => [r.name, (r.kind || a[2]) === 'sunk' ? 'مهلكة' : 'ثابتة', fmtJ(CC.num(r.amount))])));
    let ch = []; if (c.m === 'patch') ch = this.patchLines(a[0]);
    if (boss && ch.length) out.push(card(ch.slice(0, 60).map(y => h('div', { class: 'rr' }, h('span', null, y.l), h('b', { style: { textAlign: 'left' } }, y.f != null ? y.f + ' ← ' + y.t : y.t)))));
    if (boss && c.m !== 'foundImport') { const lg = made(db.logs); if (lg.length) out.push(card(lg.map(l => h('div', { style: { padding: '6px 0' } }, h('div', { style: { fontWeight: 700 } }, l.text), ((l.extra && Array.isArray(l.extra.changes) && l.extra.changes) || []).map(y => h('div', { class: 'muted' }, y.l + ': ' + (y.f != null && y.f !== '' ? 'كان ' + y.f + ' — بقى ' + y.t : y.t))))))); }
    const s = sheet(x.t, () => [out, app.canDrop(c) ? h('button', { class: 'btn redsoft block mt', onclick: () => { vib(); app.dropAsk(c, () => s.close()); } }, 'إلغاء العملية') : null]);
    s.el.classList.add('float');
  };
  // ---------- sync status (old card, kept for other places) ----------
  App.syncCard = function () {
    if (!S.linked) return this._needLink ? h('div', { class: 'note blue tap', onclick: () => this.syncBoot() }, 'البرنامج مش متوصل بالنت. دوس هنا عشان يتوصل.') : null;
    const n = S.pendingCount();
    const t = S.status === 'ok' ? 'متزامن مع كل الأجهزة' : S.status === 'wait' ? 'بيرفع ' + n + ' عملية...' : (n ? 'مفيش نت — ' + n + ' عملية مستنية النت' : 'مفيش نت دلوقتي');
    return h('div', { class: 'note ' + (S.status === 'ok' ? 'green' : S.status === 'wait' ? 'blue' : 'orange'), style: { marginBottom: '10px' }, onclick: () => S.sync(true) }, t + (S.newer ? ' — فيه نسخة أحدث من البرنامج على جهاز تاني، حدّثه' : ''));
  };

  // ---------- printing ----------
  App.printReceipt = async (app, inv) => {
    const r = await P.printInvoice(app, inv);
    if (r.ok) toast('اتطبعت'); else { alertDlg('الطباعة', r.msg || 'ما اتطبعتش'); if (App.logErr && !/لسه ما اخترتش/.test(r.msg || '')) App.logErr('print', r.msg || 'ما اتطبعتش', { act: 'كان بيطبع فاتورة ' + (inv.no || '') }); }
    return r;
  };
  // the printer of the open branch (invoices or stickers), chosen from any device
  App.printerCard = function (app, kind) {
    const br = app.br(), t = P.target(kind, br.id), title = (kind === 'bar' ? 'طابعة الباركود لفرع ' : 'طابعة فواتير ') + br.name;
    const st = h('b', { class: 'muted' }, t ? '...' : '!'), sub = h('small', null, t ? 'على ' + app.devOfPrinter(t).name : 'اختار الطابعة اللي هتطبع للفرع ده');
    if (t) P.state(t).then(r => { st.className = r.ok ? 't-ok' : 't-bad'; st.textContent = r.ok ? 'شغالة' : r.net ? 'مفيش نت' : r.off ? 'الكمبيوتر مش متوصل' : 'مش متوصلة'; if (!r.ok && r.msg) sub.textContent = r.msg + (r.ts ? ' — آخر ظهور ' + dateTime(r.ts) : ''); }).catch(() => { });
    else st.className = 't-bad';
    return h('div', { class: 'card prc' }, h('div', { class: 'prt' }, title),
      h('div', { class: 'bcl' }, h('div', { class: 'm' }, h('b', null, t ? h('bdi', { dir: 'ltr' }, t.name) : 'لسه ما اخترتش طابعة'), sub), st),
      h('button', { class: 'btn block' + (t ? ' soft' : ''), onclick: () => { G.UI.vib(); App.printerPick(app, kind, title); } }, t ? 'غيّر الطابعة' : 'اختار الطابعة'));
  };
  App.printerPick = function (app, kind, title) {
    const br = app.br(); let data = null, cur = P.target(kind, br.id);
    const s = G.UI.sheet(title, () => {
      if (!data) return h('div', { class: 'muted center', style: { padding: '20px' } }, 'بيشوف الطابعات...');
      const same = x => cur && cur.dev === x.dev && cur.name === x.name;
      return [data.list.map(x => h('div', { class: 'prp' + (same(x) ? ' on' : ''), onclick: () => { G.UI.vib(8); cur = x; s.refresh(); } }, h('div', { class: 'm' }, h('b', null, h('bdi', { dir: 'ltr' }, x.name)), h('small', null, app.devOfPrinter(x).name)), h('b', { class: x.online && x.ok ? 't-ok' : 'muted' }, !x.online ? 'الكمبيوتر مقفول' : x.ok ? 'شغالة' : 'مش متوصلة'))),
        data.list.length ? null : h('div', { class: 'note red' }, 'مفيش ولا طابعة ظاهرة. افتح البرنامج على الكمبيوتر اللي عليه الطابعة واستنى دقيقة.'),
        h('div', { class: 'note ' + (data.net ? 'blue' : 'orange') }, data.net ? 'كل الطابعات المتوصلة بأي كمبيوتر عليه البرنامج بتظهر هنا.' : 'مفيش نت، فطابعات الأجهزة التانية مش ظاهرة.'),
        h('button', { class: 'btn block', onclick: () => {
          const o = P.target(kind, br.id); s.close(); if (!cur || (o && o.dev === cur.dev && o.name === cur.name)) return;
          P.setTarget(kind, br.id, cur); app.core.log(br.id, app.user.id, 'settings', 'edit', title + ': ' + cur.name); toast('اتحفظت'); P.forceStat(); app.refresh();
        } }, 'تمام')];
    });
    P.all().then(d => { data = d; if (cur) cur = d.list.find(x => x.dev === cur.dev && x.name === cur.name) || cur; s.refresh(); }).catch(() => { data = { net: false, list: [] }; s.refresh(); });
  };
  // how the invoices of the open branch are printed: the same card on the PC and on the phones
  App.printerBlock = function (app) {
    const br = app.br(), key = P.prKey(br.id), t = P.target('inv', br.id), d = t ? app.devOfPrinter(t) : null, wrap = (...k) => app.devFrame('pc', (d ? d.name + ' — ' : '') + 'لفرع ' + br.name + ' بس', k);
    if (!key) return wrap(h('div', { class: 'note blue', style: { margin: 0 } }, 'اختار طابعة الفواتير الأول من الكارت اللي تحت، وطريقة الطباعة هتظهر هنا.'));
    const box = h('div', { class: 'mbig' }), set = P.prSet(br.id);
    box.appendChild(h('h4', null, 'طريقة الطباعة'));
    if (!set) { box.appendChild(h('div', { class: 'note blue', style: { margin: '8px 0 0' } }, 'مستني الكمبيوتر يتصل. أول ما (' + (d ? d.name : 'كمبيوتر الفرع') + ') يتحدّث ويفتح وعليه نت، الضبط اللي عليه هيظهر هنا زي ما هو.')); return wrap(box); }
    const J = P.adj(P.widthMm(App.receiptCfg(app.db, br.id)), set), raw = P.mode(set) === 'raw';
    const save = (ch, label) => { if (P.prSave(br.id, ch)) { app.core.log(br.id, app.user.id, 'settings', 'edit', 'طريقة الطباعة: ' + label); app.refresh(); } };
    const step = (label, k, v, d, min, max, fmtV) => h('div', { class: 'perm' }, h('div', { class: 'mid' }, label),
      h('div', { style: { display: 'flex', alignItems: 'center', gap: '8px' } },
        h('button', { class: 'btn soft rapid sm', onclick: () => { const n = Math.max(min, v - d); save({ [k]: String(n) }, label + ' ' + fmtV(n)); } }, '−'),
        h('b', { style: { minWidth: '70px', textAlign: 'center' } }, fmtV(v)),
        h('button', { class: 'btn soft rapid sm', onclick: () => { const n = Math.min(max, v + d); save({ [k]: String(n) }, label + ' ' + fmtV(n)); } }, '+')));
    box.appendChild(h('div', { class: 'muted' }, 'لو الفاتورة طالعة مزاحة أو مقصوصة أو تحتها ورق كتير، ظبّط هنا واطبع فاتورة تجريبية.'));
    box.appendChild(field(null, G.UI.seg([{ v: '', t: 'عادي' }, { v: 'raw', t: 'مباشر' }], raw ? 'raw' : '', v => save({ mode: v }, v ? 'مباشر' : 'عادي'))));
    if (raw) {
      box.appendChild(h('div', { class: 'note blue' }, 'البرنامج بيبعت للطابعة على طول وبيقص الورقة لوحده. لطابعات الفواتير بس (زي XP-Q807K). لو ما طبعتش أو طلعت رموز غريبة رجّعها "عادي".'));
      box.appendChild(field('عرض الطباعة (لو الجنب مقصوص اختار 64)', G.UI.seg([{ v: '576', t: '72 مم' }, { v: '512', t: '64 مم' }], String(P.rawDots(set)), v => save({ dots: v }, 'عرض ' + (v === '512' ? '64' : '72') + ' مم'))));
    } else {
      box.appendChild(step('الإزاحة', 'off', J.off, 1, -20, 20, v => v === 0 ? 'في النص' : Math.abs(v) + ' مم ' + (v > 0 ? 'يمين' : 'شمال')));
      box.appendChild(step('عرض الفاتورة', 'w', J.w, 2, 40, 80, v => v + ' مم'));
    }
    box.appendChild(step('ورق زيادة تحت', 'bot', J.bot, 1, 0, 40, v => v + ' مم'));
    box.appendChild(h('div', { class: 'btns mt' },
      h('button', { class: 'btn soft', onclick: () => { vib(); App.printReceipt(app, App.sampleInvoice(br)); } }, 'جرّب'),
      h('button', { class: 'btn gray', onclick: () => save({ mode: '', dots: '', w: '', off: '', bot: '' }, 'الافتراضي') }, 'رجّع الافتراضي')));
    return wrap(box, t ? app.devPrState(t, br.id + '_inv') : null);
  };
})(window);
