/* Tiny Excel (.xlsx / .xlsm) reader: unzip + read the cell values of a sheet. No libraries. */
(function (G) {
  // ---------- inflate (raw DEFLATE) ----------
  function inflate(src, outLen) {
    const out = new Uint8Array(outLen); let op = 0, bp = 0, tag = 0, cnt = 0;
    const bit = () => { if (!cnt) { tag = src[bp++]; cnt = 8; } const b = tag & 1; tag >>>= 1; cnt--; return b; };
    const bits = n => { let v = 0; for (let i = 0; i < n; i++) v |= bit() << i; return v; };
    function build(lens) {
      const t = { counts: new Uint16Array(16), syms: new Uint16Array(lens.length) };
      for (const l of lens) t.counts[l]++; t.counts[0] = 0;
      const offs = new Uint16Array(16); for (let i = 1, s = 0; i < 16; i++) { offs[i] = s; s += t.counts[i]; }
      lens.forEach((l, i) => { if (l) t.syms[offs[l]++] = i; });
      return t;
    }
    function sym(t) { let code = 0, first = 0, idx = 0; for (let len = 1; len < 16; len++) { code |= bit(); const c = t.counts[len]; if (code - c < first) return t.syms[idx + code - first]; idx += c; first += c; first <<= 1; code <<= 1; } throw new Error('bad'); }
    const LB = [3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31, 35, 43, 51, 59, 67, 83, 99, 115, 131, 163, 195, 227, 258], LX = [0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 0];
    const DB = [1, 2, 3, 4, 5, 7, 9, 13, 17, 25, 33, 49, 65, 97, 129, 193, 257, 385, 513, 769, 1025, 1537, 2049, 3073, 4097, 6145, 8193, 12289, 16385, 24577], DX = [0, 0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 10, 10, 11, 11, 12, 12, 13, 13];
    const fl = []; for (let i = 0; i < 288; i++) fl.push(i < 144 ? 8 : i < 256 ? 9 : i < 280 ? 7 : 8);
    const FL = build(fl), FD = build(new Array(30).fill(5));
    let last;
    do {
      last = bit(); const type = bits(2);
      if (type === 0) { cnt = 0; const len = src[bp] | (src[bp + 1] << 8); bp += 4; out.set(src.subarray(bp, bp + len), op); op += len; bp += len; continue; }
      let lt = FL, dt = FD;
      if (type === 2) {
        const hl = bits(5) + 257, hd = bits(5) + 1, hc = bits(4) + 4; const ORD = [16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15];
        const cl = new Array(19).fill(0); for (let i = 0; i < hc; i++) cl[ORD[i]] = bits(3);
        const ct = build(cl); const lens = [];
        while (lens.length < hl + hd) { const s = sym(ct); if (s < 16) lens.push(s); else if (s === 16) { const p = lens[lens.length - 1]; for (let r = bits(2) + 3; r; r--) lens.push(p); } else if (s === 17) { for (let r = bits(3) + 3; r; r--) lens.push(0); } else { for (let r = bits(7) + 11; r; r--) lens.push(0); } }
        lt = build(lens.slice(0, hl)); dt = build(lens.slice(hl));
      } else if (type !== 1) throw new Error('bad block');
      for (;;) {
        let s = sym(lt); if (s === 256) break;
        if (s < 256) { out[op++] = s; continue; }
        s -= 257; const len = LB[s] + bits(LX[s]); const ds = sym(dt); const d = DB[ds] + bits(DX[ds]);
        for (let i = 0; i < len; i++, op++) out[op] = out[op - d];
      }
    } while (!last);
    return out;
  }
  // ---------- zip ----------
  function unzip(buf) {
    const b = new Uint8Array(buf), v = new DataView(buf); let e = b.length - 22;
    while (e >= 0 && v.getUint32(e, true) !== 0x06054b50) e--; if (e < 0) throw new Error('الملف مش إكسل');
    const n = v.getUint16(e + 10, true); let p = v.getUint32(e + 16, true); const files = {};
    const dec = new TextDecoder('utf-8');
    for (let i = 0; i < n; i++) {
      const method = v.getUint16(p + 10, true), csize = v.getUint32(p + 20, true), usize = v.getUint32(p + 24, true);
      const nl = v.getUint16(p + 28, true), xl = v.getUint16(p + 30, true), cl = v.getUint16(p + 32, true), lo = v.getUint32(p + 42, true);
      const name = dec.decode(b.subarray(p + 46, p + 46 + nl));
      files[name] = { method, csize, usize, lo }; p += 46 + nl + xl + cl;
    }
    return name => {
      const f = files[name]; if (!f) return null;
      const s = f.lo + 30 + v.getUint16(f.lo + 26, true) + v.getUint16(f.lo + 28, true);
      const raw = b.subarray(s, s + f.csize);
      return dec.decode(f.method === 0 ? raw : inflate(raw, f.usize));
    };
  }
  const unesc = s => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (m, d) => String.fromCharCode(+d)).replace(/&amp;/g, '&');
  const colN = ref => { let c = 0; for (const ch of ref) { if (ch >= 'A' && ch <= 'Z') c = c * 26 + ch.charCodeAt(0) - 64; else break; } return c - 1; };
  // read(buffer) -> { names: [...], sheet(name) -> rows[][] }
  function read(buf) {
    const get = unzip(buf);
    const ss = []; const sx = get('xl/sharedStrings.xml') || '';
    sx.replace(/<si>([\s\S]*?)<\/si>/g, (m, si) => { let t = ''; si.replace(/<t[^>]*>([\s\S]*?)<\/t>/g, (m2, x) => { t += x; }); ss.push(unesc(t)); });
    const wb = get('xl/workbook.xml') || '', rels = get('xl/_rels/workbook.xml.rels') || '';
    const target = {}; rels.replace(/<Relationship\b[^>]*>/g, r => { const id = (r.match(/Id="([^"]+)"/) || [])[1], t = (r.match(/Target="([^"]+)"/) || [])[1]; if (id && t) target[id] = t.replace(/^\/?xl\//, '').replace(/^\//, ''); });
    const sheets = []; wb.replace(/<sheet\b[^>]*>/g, s => { const nm = (s.match(/name="([^"]+)"/) || [])[1], id = (s.match(/r:id="([^"]+)"/) || [])[1]; if (nm && id && target[id]) sheets.push({ name: unesc(nm), path: 'xl/' + target[id] }); });
    return {
      names: sheets.map(s => s.name),
      sheet(name) {
        const sh = sheets.find(s => s.name === name); if (!sh) return null;
        const x = get(sh.path) || ''; const rows = [];
        x.replace(/<row\b[^>]*>([\s\S]*?)<\/row>|<row\b[^>]*\/>/g, (m, inner) => {
          const ri = (m.match(/^<row\b[^>]*\br="(\d+)"/) || [])[1]; const row = [];
          (inner || '').replace(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g, (m2, at, body) => {
            const ref = (at.match(/r="([A-Z]+)\d+"/) || [])[1]; const t = (at.match(/t="([^"]+)"/) || [])[1]; body = body || '';
            let val = null; const vv = body.match(/<v>([\s\S]*?)<\/v>/);
            if (t === 's') val = vv ? ss[+vv[1]] : ''; else if (t === 'inlineStr') { let s2 = ''; body.replace(/<t[^>]*>([\s\S]*?)<\/t>/g, (q, z) => { s2 += z; }); val = unesc(s2); }
            else if (t === 'str' || t === 'e') val = vv ? unesc(vv[1]) : ''; else if (t === 'b') val = vv ? vv[1] === '1' : null; else if (vv) { const n = Number(vv[1]); val = isNaN(n) ? unesc(vv[1]) : n; }
            if (ref) row[colN(ref)] = val;
          });
          rows[(ri ? +ri : rows.length + 1) - 1] = row;
        });
        for (let i = 0; i < rows.length; i++) if (!rows[i]) rows[i] = [];
        return rows;
      }
    };
  }
  G.XLSX = { read, inflate };
})(typeof window !== 'undefined' ? window : globalThis);
