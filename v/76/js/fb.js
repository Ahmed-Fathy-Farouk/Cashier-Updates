/* Network + Firebase (anonymous sign-in + Firestore REST). No SDK: requests go through the app shell (no CORS limits). */
(function (G) {
  'use strict';
  const CFG = G.CASHIER_FB || {
    apiKey: 'AIzaSyDzwkdAty2KOwD_on9C9tG4ILrQd7tsZ98',
    projectId: 'cashier-blank'
  };
  const HOSTS = G.CASHIER_FB_HOSTS || {
    auth: 'https://identitytoolkit.googleapis.com',
    token: 'https://securetoken.googleapis.com',
    fs: 'https://firestore.googleapis.com'
  };

  // ---------- raw HTTP ----------
  // Android: Android.httpAsync(id, method, url, headersJson, body) -> window.__net(id, status, text)
  // Desktop: same bridge from the preload. Browser (tests): fetch.
  const waiting = {}; let seq = 0;
  G.__net = (id, status, text) => { const w = waiting[id]; if (!w) return; delete waiting[id]; clearTimeout(w.t); w.res({ status: Number(status) || 0, text: text || '' }); };
  function http(method, url, headers, body, timeoutMs) {
    const A = G.Android;
    if (A && A.httpAsync) {
      return new Promise(res => {
        const id = 'n' + (++seq);
        waiting[id] = { res, t: setTimeout(() => { if (waiting[id]) { delete waiting[id]; res({ status: 0, text: '' }); } }, timeoutMs || 30000) };
        try { A.httpAsync(id, method, url, JSON.stringify(headers || {}), body == null ? '' : body); } catch (e) { delete waiting[id]; res({ status: 0, text: '' }); }
      });
    }
    const ctl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const t = setTimeout(() => ctl && ctl.abort(), timeoutMs || 30000);
    return fetch(url, { method, headers: headers || {}, body: body == null ? undefined : body, signal: ctl ? ctl.signal : undefined })
      .then(r => r.text().then(text => ({ status: r.status, text })))
      .catch(() => ({ status: 0, text: '' })).finally(() => clearTimeout(t));
  }
  const parse = t => { try { return JSON.parse(t); } catch (e) { return null; } };

  // ---------- auth ----------
  const pref = (k, v) => { const A = G.Android; if (v === undefined) { try { return A ? (A.getPref(k) || '') : (localStorage.getItem('P' + k) || ''); } catch (e) { return ''; } } try { if (A) A.setPref(k, v); else localStorage.setItem('P' + k, v); } catch (e) { } };
  const Auth = {
    uid: '', token: '', exp: 0, refresh: '',
    load() { const a = parse(pref('fb_auth')) || {}; this.uid = a.uid || ''; this.refresh = a.refresh || ''; this.token = a.token || ''; this.exp = a.exp || 0; },
    store() { pref('fb_auth', JSON.stringify({ uid: this.uid, refresh: this.refresh, token: this.token, exp: this.exp })); },
    async ensure() {
      if (!this.uid && !this.refresh) this.load();
      if (this.token && this.exp - Date.now() > 120000) return true;
      if (this.refresh) {
        const r = await http('POST', HOSTS.token + '/v1/token?key=' + CFG.apiKey, { 'Content-Type': 'application/x-www-form-urlencoded' }, 'grant_type=refresh_token&refresh_token=' + encodeURIComponent(this.refresh));
        const j = parse(r.text);
        if (r.status === 200 && j && j.id_token) { this.token = j.id_token; this.refresh = j.refresh_token || this.refresh; this.uid = j.user_id || this.uid; this.exp = Date.now() + (Number(j.expires_in) || 3600) * 1000; this.store(); return true; }
        if (r.status === 0) return false;
        if (r.status >= 400 && r.status < 500) { this.refresh = ''; this.token = ''; }
        else return false;
      }
      const r = await http('POST', HOSTS.auth + '/v1/accounts:signUp?key=' + CFG.apiKey, { 'Content-Type': 'application/json' }, JSON.stringify({ returnSecureToken: true }));
      const j = parse(r.text);
      this.lastErr = r.status === 0 ? 'offline' : r.status === 200 ? '' : ('AUTH ' + ((j && j.error && j.error.message) || r.status));
      if (r.status === 200 && j && j.idToken) { this.uid = j.localId; this.token = j.idToken; this.refresh = j.refreshToken; this.exp = Date.now() + (Number(j.expiresIn) || 3600) * 1000; this.store(); return true; }
      return false;
    },
    reset() { this.uid = this.token = this.refresh = ''; this.exp = 0; this.store(); }
  };

  // ---------- Firestore values ----------
  function enc(v) {
    if (v === null || v === undefined) return { nullValue: null };
    if (typeof v === 'boolean') return { booleanValue: v };
    if (typeof v === 'number') return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
    if (typeof v === 'string') return { stringValue: v };
    if (Array.isArray(v)) return { arrayValue: { values: v.map(enc) } };
    const f = {}; Object.keys(v).forEach(k => { f[k] = enc(v[k]); }); return { mapValue: { fields: f } };
  }
  function dec(v) {
    if (!v) return null;
    if ('stringValue' in v) return v.stringValue;
    if ('integerValue' in v) return Number(v.integerValue);
    if ('doubleValue' in v) return Number(v.doubleValue);
    if ('booleanValue' in v) return !!v.booleanValue;
    if ('nullValue' in v) return null;
    if ('timestampValue' in v) return Date.parse(v.timestampValue);
    if ('arrayValue' in v) return ((v.arrayValue && v.arrayValue.values) || []).map(dec);
    if ('mapValue' in v) return decFields((v.mapValue && v.mapValue.fields) || {});
    return null;
  }
  const decFields = f => { const o = {}; Object.keys(f || {}).forEach(k => { o[k] = dec(f[k]); }); return o; };
  const encFields = o => { const f = {}; Object.keys(o).forEach(k => { f[k] = enc(o[k]); }); return f; };

  const root = () => 'projects/' + CFG.projectId + '/databases/(default)/documents';
  const base = () => HOSTS.fs + '/v1/' + root();
  const docOut = d => d ? Object.assign(decFields(d.fields), { _id: d.name.split('/').pop(), _path: d.name.slice(root().length + 1), _ut: d.updateTime }) : null;

  // result: { ok, status, err, data }
  async function call(method, url, body) {
    if (!await Auth.ensure()) return { ok: false, status: 0, err: Auth.lastErr || 'offline' };
    const t0 = Date.now(), p0 = performance.now();
    let r = await http(method, url, { 'Content-Type': 'application/json', Authorization: 'Bearer ' + Auth.token }, body == null ? null : JSON.stringify(body));
    const t1 = Date.now(), steady = Math.abs((t1 - t0) - (performance.now() - p0)) < 1000; // nobody changed the device clock while it was asking
    if (r.status === 401) { Auth.token = ''; Auth.exp = 0; if (await Auth.ensure()) r = await http(method, url, { 'Content-Type': 'application/json', Authorization: 'Bearer ' + Auth.token }, body == null ? null : JSON.stringify(body)); }
    const j = parse(r.text);
    if (r.status >= 200 && r.status < 300) {
      // the cloud's time (to check the device clock)
      const st = j && (j.commitTime || (Array.isArray(j) && j[0] && j[0].readTime) || j.readTime);
      if (st && steady && FB.onTime && t1 - t0 < 10000) { const srv = Date.parse(st); if (srv > 0) { try { FB.onTime(srv, (t0 + t1) / 2); } catch (e) { } } }
      return { ok: true, status: r.status, data: j };
    }
    const err = (j && (Array.isArray(j) ? j[0] && j[0].error : j.error)) || {};
    if (r.status >= 400 && r.status !== 404 && r.status !== 409 && !/FAILED_PRECONDITION|ABORTED|ALREADY_EXISTS|NOT_FOUND/.test(err.status || '') && FB.onFail) { try { FB.onFail(r.status, err.status || 'HTTP ' + r.status, String(err.message || '').slice(0, 120)); } catch (e) { } }
    return { ok: false, status: r.status, err: r.status === 0 ? 'offline' : (err.status || ('HTTP ' + r.status)), msg: err.message || '' };
  }

  const FB = {
    CFG, Auth, enc, dec, http,
    online: true,
    async get(path) {
      const r = await call('GET', base() + '/' + path);
      if (r.ok) return { ok: true, doc: docOut(r.data) };
      if (r.status === 404) return { ok: true, doc: null, sure: r.err === 'NOT_FOUND' }; // sure: the cloud itself said so
      return r;
    },
    // writes: [{ set: path, data, mask?: [fields], exists?: bool, ut?: updateTime }, { del: path }]
    async commit(writes) {
      const w = writes.map(x => {
        if (x.del) return { delete: root() + '/' + x.del };
        const o = { update: { name: root() + '/' + x.set, fields: encFields(x.data) } };
        if (x.mask) o.updateMask = { fieldPaths: x.mask };
        if (x.ut) o.currentDocument = { updateTime: x.ut }; else if (x.exists != null) o.currentDocument = { exists: x.exists };
        return o;
      });
      return call('POST', base() + ':commit', { writes: w });
    },
    // where: [[field, op, value]] ops: == > >= < <=
    async query(coll, where, order, limit) {
      const OPS = { '==': 'EQUAL', '>': 'GREATER_THAN', '>=': 'GREATER_THAN_OR_EQUAL', '<': 'LESS_THAN', '<=': 'LESS_THAN_OR_EQUAL' };
      const ff = (where || []).map(([f, op, v]) => ({ fieldFilter: { field: { fieldPath: f }, op: OPS[op], value: enc(v) } }));
      const q = { from: [{ collectionId: coll }] };
      if (ff.length === 1) q.where = ff[0]; else if (ff.length > 1) q.where = { compositeFilter: { op: 'AND', filters: ff } };
      if (order) q.orderBy = [{ field: { fieldPath: order }, direction: 'ASCENDING' }];
      if (limit) q.limit = limit;
      const r = await call('POST', base() + ':runQuery', { structuredQuery: q });
      if (!r.ok) return r;
      return { ok: true, docs: (r.data || []).filter(x => x.document).map(x => docOut(x.document)) };
    },
    async list(coll, pageSize) {
      const r = await call('GET', base() + '/' + coll + '?pageSize=' + (pageSize || 300));
      if (!r.ok) return r;
      return { ok: true, docs: ((r.data && r.data.documents) || []).map(docOut) };
    }
  };
  G.FB = FB;
})(window);
