/* The camera at signing: takes the employee's picture and says if he is the same person as his reference photo.
   All of it happens on this PC: no picture goes to any outside service. The comparing part (the "engine") is a separate file
   beside the program, opened only when it is needed; without it the photo is still taken, and the signing says it wasn't compared. */
(function (G) {
  'use strict';
  const App = G.App, F = App.Face = { E: null, st: null }; const wait = ms => new Promise(r => setTimeout(r, ms));
  const NEAR = 0.48, SIDE = 240; // how alike two faces must be (0 = the same picture); the size of a kept photo
  // the engine: { read(picture, least) -> { x, y, w, h, d } of the biggest face (d = the numbers that tell him from others, when he is near enough), or null }
  const script = src => new Promise((ok, no) => { const e = document.createElement('script'); e.onload = ok; e.onerror = () => no(new Error('face file')); e.src = src; document.head.appendChild(e); });
  const isPC = () => { const a = G.Android; return !!(a && a.isDesktop && a.isDesktop()); };
  async function engine() {
    if (!isPC()) return null; const dir = G.CASHIER_FACE || '../face/'; if (!G.faceapi) await script(dir + 'face-api.js'); if (!G.__faceW) await script(dir + 'face-w.js');
    const A = G.faceapi, tf = A.tf, N = A.nets, W = G.__faceW; let be = 'cpu';
    try { const c = document.createElement('canvas').getContext('webgl2') || document.createElement('canvas').getContext('webgl'), x = c && c.getExtension('WEBGL_debug_renderer_info'), n = c ? String(c.getParameter(x ? x.UNMASKED_RENDERER_WEBGL : c.RENDERER)) : ''; if (c && !/swiftshader|basic render|llvmpipe|software/i.test(n)) be = 'webgl'; } catch (e) { }
    const start = async b => { if (!await tf.setBackend(b)) throw new Error('backend'); await tf.ready();
      for (const [net, n] of [[N.tinyFaceDetector, 'tiny_face_detector_model'], [N.faceLandmark68Net, 'face_landmark_68_model'], [N.faceRecognitionNet, 'face_recognition_model']]) { const w = W[n], t = atob(w.b), a = new Uint8Array(t.length); for (let i = 0; i < t.length; i++) a[i] = t.charCodeAt(i); net.loadFromWeightMap(await tf.io.decodeWeights(a.buffer, w.m)); }
      const c = document.createElement('canvas'); c.width = c.height = 150; c.getContext('2d').fillRect(0, 0, 150, 150); await A.detectAllFaces(c, opt); await N.faceLandmark68Net.detectLandmarks(c); const d = await N.faceRecognitionNet.computeFaceDescriptor(c); if (!d || !isFinite(d[0])) throw new Error('bad numbers'); };
    const opt = new A.TinyFaceDetectorOptions({ inputSize: 320, scoreThreshold: .45 }), near = new A.TinyFaceDetectorOptions({ inputSize: 224, scoreThreshold: .4 });
    try { await start(be); } catch (e) { if (be === 'cpu') throw e; await start('cpu'); }
    G.__faceW = null; // the program doesn't need the file's text any more
    return { be: tf.getBackend(), read: async (v, least) => {
      const w = v.videoWidth || v.width, hh = v.videoHeight || v.height, L = await A.detectAllFaces(v, opt); if (!L.length) return null; const b = L.map(x => x.box).sort((p, q) => q.width * q.height - p.width * p.height)[0], o = { x: b.x, y: b.y, w: b.width, h: b.height, d: null }; if (least && o.w < least) return o;
      const s = Math.min(w, hh, Math.max(o.w, o.h) * 1.8), c = document.createElement('canvas'); c.width = c.height = 300; c.getContext('2d').drawImage(v, Math.max(0, Math.min(w - s, o.x + o.w / 2 - s / 2)), Math.max(0, Math.min(hh - s, o.y + o.h / 2 - s / 2)), s, s, 0, 0, 300, 300);
      const r = await A.detectSingleFace(c, near).withFaceLandmarks().withFaceDescriptor(); if (r) o.d = r.descriptor; return o;
    } };
  }
  F.load = () => F._p || (F._p = (async () => { try { F.E = await (G.CashierFaceEngine || engine)(); } catch (e) { F.E = null; F._p = null; F.why = e && e.message; if (App.logErr && isPC()) try { App.logErr('bug', 'face: ' + F.why); } catch (x) { } } return F.E; })());
  F.open = async video => {
    const md = navigator.mediaDevices; if (!md || !md.getUserMedia) throw new Error('none');
    F.close(); const st = F.st = await md.getUserMedia({ video: { width: { ideal: 640 }, height: { ideal: 480 }, facingMode: 'user' }, audio: false });
    video.srcObject = st; await video.play(); for (let i = 0; i < 40 && !video.videoWidth; i++) await wait(50); if (!video.videoWidth) throw new Error('dark'); return st;
  };
  F.close = () => { try { F.st && F.st.getTracks().forEach(t => t.stop()); } catch (e) { } F.st = null; };
  // a square photo of the face (or of the middle of the picture)
  F.shot = (v, b) => {
    const W = v.videoWidth || v.width, H = v.videoHeight || v.height; let s = Math.min(W, H), x = (W - s) / 2, y = (H - s) / 2;
    if (b) { s = Math.min(W, H, Math.max(b.w, b.h) * 1.7); x = Math.max(0, Math.min(W - s, b.x + b.w / 2 - s / 2)); y = Math.max(0, Math.min(H - s, b.y + b.h / 2 - s * .52)); }
    const c = document.createElement('canvas'); c.width = c.height = SIDE; c.getContext('2d').drawImage(v, x, y, s, s, 0, 0, SIDE, SIDE); return c.toDataURL('image/jpeg', .82);
  };
  F.pack = d => { const a = new Uint8Array(new Float32Array(d).buffer); let s = ''; a.forEach(b => { s += String.fromCharCode(b); }); return btoa(s); };
  F.unpack = s => { const b = atob(s), a = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) a[i] = b.charCodeAt(i); return new Float32Array(a.buffer); };
  F.far = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) s += (a[i] - b[i]) * (a[i] - b[i]); return Math.sqrt(s); };
  const refs = {};
  F.refOf = async s => { // the numbers of his reference photo
    if (s.fd) return F.unpack(s.fd); if (refs[s.id] && refs[s.id][0] === s.rt) return refs[s.id][1]; const im = new Image(); await new Promise((ok, no) => { im.onload = ok; im.onerror = no; im.src = s.ref; });
    const c = document.createElement('canvas'); c.width = c.height = 480; c.getContext('2d').drawImage(im, 0, 0, 480, 480); const q = await F.E.read(c), d = q && q.d; refs[s.id] = [s.rt, d]; return d;
  };
  /* one signing. say(text, state) talks to the employee; stop() = he closed the window.
     Gives { face: first / ok / no / none, img, fd }, or null when it was closed */
  F.take = async (video, s, say, stop) => {
    await F.load(); if (stop()) return null; const E = F.E; let box = null, img = '';
    if (!E) { // no comparing on this PC: the reference photo only
      for (let n = 3; n > 0; n--) { say('بص للكاميرا... ' + n); await wait(800); if (stop()) return null; }
      return s.ref ? { face: 'none' } : { face: 'first', img: F.shot(video) };
    }
    const mine = s.ref ? await F.refOf(s).catch(() => null) : null, first = !s.ref || !mine;
    for (let n = 1; n <= 3; n++) {
      const end = Date.now() + 6000; let hit = 0, seen = 0; say('بص للكاميرا' + (n > 1 ? ' — محاولة ' + n + ' من 3' : ''), n > 1 ? 'bad' : '');
      while (Date.now() < end || (seen < 3 && seen && Date.now() < end + 9000)) {
        const b = await E.read(video, video.videoWidth * .16); if (stop()) return null;
        if (b && b.d) { box = b; img = F.shot(video, b); seen++;
          if (first) { if (++hit >= 2) return { face: 'first', img, fd: F.pack(b.d) }; }
          else { if (F.far(b.d, mine) <= NEAR) { say('تمام', 'ok'); return { face: 'ok' }; } if (seen >= 6) break; } }
        else say(!b ? 'وشك مش باين، اقف قدام الكاميرا' : b.w < video.videoWidth * .16 ? 'قرّب شوية' : 'بص للكاميرا على طول', 'bad');
        await wait(120);
      }
    }
    return { face: 'no', img: img || F.shot(video, box) };
  };
})(window);
