/* iPhone version, first page: from Safari it explains how to add the icon; from the icon it opens the program (also with no internet). */
(function () {
  'use strict';
  var m = document.getElementById('m'), s = document.getElementById('s');
  var icon = navigator.standalone === true || (window.matchMedia && matchMedia('(display-mode: standalone)').matches);
  var sw = 'serviceWorker' in navigator ? navigator.serviceWorker.register('sw.js').catch(function () { }) : Promise.resolve();
  if (!icon) {
    m.innerHTML = '<img src="icon-192.png" alt=""><h1>ضيف Cashier على الآيفون</h1><p>البرنامج بيشتغل من الأيقونة بتاعته بس، مش من المتصفح.</p>' +
      '<ol><li><b class="n">1</b><span>افتح اللينك ده من <b>Safari</b></span></li><li><b class="n">2</b><span>دوس زرار <b>المشاركة</b> (المربع اللي طالع منه سهم)</span></li>' +
      '<li><b class="n">3</b><span>اختار <b>إضافة إلى الشاشة الرئيسية</b><br><small dir="ltr">Add to Home Screen</small></span></li><li><b class="n">4</b><span>افتح <b>Cashier</b> من الأيقونة وادخل باسمك ورقمك السري</span></li></ol>';
    return;
  }
  function fail(t) { m.innerHTML = '<img src="icon-192.png" alt=""><h1>مقدرش يفتح</h1><p>' + t + '</p><button onclick="location.reload()">جرّب تاني</button>'; }
  function open(n) { location.replace('v/' + n + '/index.html'); }
  var cur = Number(localStorage.getItem('web_cur')) || 0;
  // a phone that was taken off the shop before v1.69 can't read the shop's version from the cloud any more: once, it takes the newest by itself
  // (a phone that is still in the shop goes back to the shop's version by itself, if the owner's phone isn't on the new one yet)
  if (cur && cur < 69 && navigator.onLine !== false && !localStorage.getItem('web_t69')) {
    s.textContent = 'بيفتح...'; localStorage.setItem('web_t69', '1');
    var done = false, go = function (n) { if (!done) { done = true; open(n); } }; setTimeout(function () { if (!done) localStorage.removeItem('web_t69'); go(cur); }, 15000);
    fetch('latest.json', { cache: 'no-store' }).then(function (r) { return r.json(); }).then(function (j) { if (!(j.v >= 69)) throw 0; return CashierGet(j.v).then(function () { if (!done) { localStorage.setItem('web_cur', String(j.v)); go(j.v); } }); })
      .catch(function () { localStorage.removeItem('web_t69'); go(cur); });
    return;
  }
  if (cur) { open(cur); return; }
  s.textContent = 'بيجهّز البرنامج أول مرة...';
  sw.then(function () { return navigator.serviceWorker ? navigator.serviceWorker.ready : null; })
    .then(function () { return fetch('latest.json', { cache: 'no-store' }); }).then(function (r) { return r.json(); })
    .then(function (j) { return CashierGet(j.v).then(function () { localStorage.setItem('web_cur', String(j.v)); open(j.v); }); })
    .catch(function () { fail('اتأكد إن النت شغال وجرّب تاني.'); });
  // keeps a whole version on the phone, so it opens with no internet
  function CashierGet(n) {
    var base = 'v/' + n + '/';
    return fetch(base + 'files.json', { cache: 'no-store' }).then(function (r) { if (!r.ok) throw 0; return r.json(); })
      .then(function (L) { return caches.open('cashier-v' + n).then(function (c) { return c.addAll(L.map(function (f) { return new Request(base + f, { cache: 'reload' }); })); }); });
  }
})();
