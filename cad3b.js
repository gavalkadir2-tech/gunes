// Güneş Mobilya — 3B çizim görüntüleyici (DWG / DXF / STL / FBX / OBJ / GLB / GLTF; içe aktarma cad-ice.js)
// DWG: LibreDWG (GPL-3.0, @mlightcad/libredwg-web) ile okunur; 3B katılar (3DSOLID, REGION, BODY) acis.js ile yüzlere çevrilir.
// Çizim: three.js. Kütüphaneler ancak bir çizim açıldığında CDN'den yüklenir.
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { STLLoader } from "three/addons/loaders/STLLoader.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { GTAOPass } from "three/addons/postprocessing/GTAOPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { FullScreenQuad } from "three/addons/postprocessing/Pass.js";
import { acisGeometri } from "./acis.js";

const DWG_CDN = "https://cdn.jsdelivr.net/npm/@mlightcad/libredwg-web@0.7.17/";
const BIRIM = {1:"inç", 2:"ft", 4:"mm", 5:"cm", 6:"m"};

/* ---------- DWG okuma ---------- */
let dwgHazir = null;
// WebAssembly belleğine erişmek için modül kendimiz başlatılır (katı verisi bellekte işaretçi olarak gelir).
function dwgYukle(){
  if(dwgHazir) return dwgHazir;
  dwgHazir = (async () => {
    const [{default:createModule}, kutuphane, wasm] = await Promise.all([
      import(DWG_CDN + "wasm/libredwg-web.js"), import(DWG_CDN + "dist/libredwg-web.js"),
      fetch(DWG_CDN + "wasm/libredwg-web.wasm").then(r => { if(!r.ok) throw new Error("DWG okuyucu indirilemedi"); return r.arrayBuffer(); })]);
    let bellek = null;
    const mod = await createModule({instantiateWasm(imports, tamam){
      WebAssembly.instantiate(wasm, imports).then(r => { bellek = r.instance.exports.memory; tamam(r.instance, r.module); });
      return {};
    }});
    return {lib:kutuphane.LibreDwg.createByWasmInstance(mod), tur:kutuphane.Dwg_File_Type, mod, bellek:() => bellek};
  })();
  dwgHazir.catch(() => { dwgHazir = null; });
  return dwgHazir;
}
// Katı verisi: SAT metni (R2000–R2004) veya SAB baytları (R2007+). Bellek serbest bırakılmadan kopyalanmalı.
function acisKopyala(d, ptr){
  if(typeof ptr !== "number" || !ptr) return null;
  const H = new Uint8Array(d.bellek().buffer);
  const bas = String.fromCharCode(H[ptr], H[ptr + 1], H[ptr + 2], H[ptr + 3]);
  if(bas === "ACIS" || bas === "ASM ") return H.slice(ptr, Math.min(H.length, ptr + 64 * 1024 * 1024));
  return d.mod.UTF8ToString(ptr);
}
async function dwgOku(veri){
  const d = await dwgYukle();
  const dwg = d.lib.dwg_read_data(veri, d.tur.DWG);
  if(!dwg) throw new Error("DWG dosyası okunamadı");
  try{
    const db = d.lib.convert(dwg);
    const kati = e => e.type === "3DSOLID" || e.type === "REGION" || e.type === "BODY";
    const isle = l => (l || []).forEach(e => { if(kati(e)) e._acis = acisKopyala(d, e.data); });
    isle(db.entities);
    ((db.tables.BLOCK_RECORD || {}).entries || []).forEach(b => isle(b.entities));
    cokyuzluEkle(d, dwg, db);
    return db;
  } finally { try{ d.lib.dwg_free(dwg); }catch(e){} }
}
// Çokyüzlü mesh (POLYLINE_PFACE) dönüştürücüde yok: ham nesnelerden okunur. ADeko gibi programlar dolapları böyle kaydeder.
// Her bloğun sahip olduğu nesneler dolaşılır (sahip bilgisi kayıp nesneler de böylece doğru bloğa düşer).
const TUR_BLOK = 49, TUR_PFACE = 29, TUR_PFACE_KOSE = 13, TUR_PFACE_YUZ = 14;
const kimlik = v => v.toString(16).toUpperCase();
function cokyuzluEkle(d, dwg, db){
  const L = d.lib, w = L.wasmInstance;
  const katmanAdi = {}; ((db.tables.LAYER || {}).entries || []).forEach(k => { katmanAdi[k.handle] = k.name; });
  const bloklar = {}; let model = null;
  ((db.tables.BLOCK_RECORD || {}).entries || []).forEach(b => { bloklar[b.handle] = b; if(/^\*model_space$/i.test(b.name)) model = b.handle; });
  let ofset = null;
  const n = w.dwg_get_num_objects(dwg);
  for(let i = 0; i < n; i++){
    const o = w.dwg_get_object(dwg, i);
    if(!o || L.dwg_object_get_fixedtype(o) !== TUR_BLOK) continue;
    const bh = kimlik(L.dwg_object_get_handle_object(o).value);
    let e = w.get_first_owned_entity(o), k = 0;
    while(e && k++ < 1e6){
      if(L.dwg_object_get_fixedtype(e) === TUR_PFACE){
        try{
          const ent = L.dwg_object_to_entity(e), c = L.dwg_object_entity_get_color_object(ent);
          const pf = {type:"PFACE", ownerBlockRecordSoftId:bh, isVisible:!L.dwg_object_entity_get_invisible(ent),
            layer: katmanAdi[kimlik(L.dwg_object_entity_get_layer_object_ref(ent).handleref.value)] || "0",
            colorIndex:c.index, color: c.method == 194 || (c.rgb >>> 24 & 255) === 194 ? c.rgb & 0xffffff : undefined, kose:[], yuz:[]};
          let s = w.get_first_owned_subentity(e), m = 0;
          while(s && m++ < 1e6){
            const ft = L.dwg_object_get_fixedtype(s), t = L.dwg_object_to_entity_tio(s);
            if(ft === TUR_PFACE_KOSE){ const p = L.dwg_dynapi_entity_data(t, "point"); pf.kose.push([p.x, p.y, p.z]); }
            else if(ft === TUR_PFACE_YUZ){
              if(ofset === null) ofset = w.dwg_dynapi_entity_field_offset(t, "vertind");
              if(ofset >= 0){ const dv = new DataView(d.bellek().buffer); pf.yuz.push([0, 1, 2, 3].map(q => dv.getInt16(t + ofset + q * 2, true))); }
            }
            s = w.get_next_owned_subentity(e, s);
          }
          if(pf.kose.length && pf.yuz.length){
            if(bh === model) db.entities.push(pf); else if(bloklar[bh]) (bloklar[bh].entities = bloklar[bh].entities || []).push(pf);
          }
        }catch(hata){}
      }
      e = w.get_next_owned_entity(o, e);
    }
  }
}

/* ---------- Renk (AutoCAD renk dizini) ---------- */
const ACI_TEMEL = {1:0xff0000, 2:0xffff00, 3:0x00ff00, 4:0x00ffff, 5:0x0000ff, 6:0xff00ff, 7:0x2b2b2b, 8:0x808080, 9:0xc0c0c0,
  250:0x333333, 251:0x505050, 252:0x696969, 253:0x828282, 254:0xbebebe, 255:0xe6e6e6};
function aciRenk(i){
  if(ACI_TEMEL[i] !== undefined) return ACI_TEMEL[i];
  if(i < 10 || i > 249) return 0x2b2b2b;
  const k = i - 10, ton = Math.floor(k / 10) * 15, j = k % 10;
  const deger = [1, 1, .8, .8, .6, .6, .5, .5, .3, .3][j], doygun = j % 2 ? .5 : 1;
  return new THREE.Color().setHSL(ton / 360, 1, 0.5).lerp(new THREE.Color(1, 1, 1), 1 - doygun).multiplyScalar(deger).getHex();
}

/* ---------- Matris yardımcıları (4x4, sütun öncelikli) ---------- */
const birim = () => [1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1];
function carp(a, b){
  const r = new Array(16);
  for(let i = 0; i < 4; i++) for(let j = 0; j < 4; j++){ let s = 0; for(let k = 0; k < 4; k++) s += a[k * 4 + i] * b[j * 4 + k]; r[j * 4 + i] = s; }
  return r;
}
const uygula = (m, p) => [m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12], m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13], m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14]];
const oteleme = (x, y, z) => [1,0,0,0, 0,1,0,0, 0,0,1,0, x,y,z,1];
const olcek = (x, y, z) => [x,0,0,0, 0,y,0,0, 0,0,z,0, 0,0,0,1];
const donZ = a => { const c = Math.cos(a), s = Math.sin(a); return [c,s,0,0, -s,c,0,0, 0,0,1,0, 0,0,0,1]; };
// Nesne koordinat sistemi (OCS): AutoCAD "keyfi eksen" kuralı
function ocs(n){
  if(!n) return birim();
  let z = [n.x || 0, n.y || 0, n.z || 0];
  const u = Math.hypot(...z); if(u < 1e-9) return birim();
  z = z.map(v => v / u);
  if(Math.abs(z[0]) < 1e-9 && Math.abs(z[1]) < 1e-9 && z[2] > 0) return birim();
  let x = Math.abs(z[0]) < 1 / 64 && Math.abs(z[1]) < 1 / 64 ? [z[2], 0, -z[0]] : [-z[1], z[0], 0];
  const xu = Math.hypot(...x); x = x.map(v => v / xu);
  const y = [z[1] * x[2] - z[2] * x[1], z[2] * x[0] - z[0] * x[2], z[0] * x[1] - z[1] * x[0]];
  return [x[0],x[1],x[2],0, y[0],y[1],y[2],0, z[0],z[1],z[2],0, 0,0,0,1];
}
const P = p => [p.x || 0, p.y || 0, p.z || 0];

/* ---------- Geometri toplama ---------- */
class Toplayici {
  constructor(){ this.gruplar = new Map(); this.min = [Infinity, Infinity, Infinity]; this.max = [-Infinity, -Infinity, -Infinity];
    this.ymin = [Infinity, Infinity, Infinity]; this.ymax = [-Infinity, -Infinity, -Infinity]; this.sayac = {cizgi:0, yuz:0, kati:0, katiSorun:0, katiBos:0, atlanan:{}}; }
  grup(katman, renk){
    const k = katman + "|" + renk;
    let g = this.gruplar.get(k);
    if(!g){ g = {katman, renk, cizgi:[], ucgen:[], kenar:[]}; this.gruplar.set(k, g); }
    return g;
  }
  sinir(p){ for(let i = 0; i < 3; i++){ if(p[i] < this.min[i]) this.min[i] = p[i]; if(p[i] > this.max[i]) this.max[i] = p[i]; } }
  cizgi(g, a, b, kenar){ if(!isFinite(a[0] + a[1] + a[2] + b[0] + b[1] + b[2])) return; (kenar ? g.kenar : g.cizgi).push(...a, ...b); this.sinir(a); this.sinir(b); this.sayac.cizgi++; }
  cokCizgi(g, l, kapali, kenar){ for(let i = 0; i < l.length - 1; i++) this.cizgi(g, l[i], l[i + 1], kenar); if(kapali && l.length > 2) this.cizgi(g, l[l.length - 1], l[0], kenar); }
  ucgen(g, a, b, c){ if(!isFinite(a[0] + a[1] + a[2] + b[0] + b[1] + b[2] + c[0] + c[1] + c[2])) return; g.ucgen.push(...a, ...b, ...c);
    [a, b, c].forEach(p => { this.sinir(p); for(let i = 0; i < 3; i++){ if(p[i] < this.ymin[i]) this.ymin[i] = p[i]; if(p[i] > this.ymax[i]) this.ymax[i] = p[i]; } }); this.sayac.yuz++; }
}

function yay(cx, cy, r, a1, a2, cz){
  let s = a2 - a1; if(s <= 0) s += 2 * Math.PI;
  const n = Math.max(8, Math.ceil(s / (2 * Math.PI) * 64)), l = [];
  for(let i = 0; i <= n; i++){ const a = a1 + s * i / n; l.push([cx + r * Math.cos(a), cy + r * Math.sin(a), cz]); }
  return l;
}
// Çoklu çizgi kavisi (bulge): iki köşe arasında yay noktaları
function kavis(a, b, bulge, z){
  if(!bulge) return [[a.x, a.y, z]];
  const dx = b.x - a.x, dy = b.y - a.y, c = Math.hypot(dx, dy); if(c < 1e-12) return [[a.x, a.y, z]];
  const teta = 4 * Math.atan(bulge), r = c / (2 * Math.sin(teta / 2)), h = r * Math.cos(teta / 2);
  const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2, cx = mx - h * dy / c, cy = my + h * dx / c;
  const a0 = Math.atan2(a.y - cy, a.x - cx), n = Math.max(4, Math.ceil(Math.abs(teta) / (2 * Math.PI) * 64)), l = [];
  for(let i = 0; i < n; i++){ const t = a0 + teta * i / n; l.push([cx + Math.abs(r) * Math.cos(t), cy + Math.abs(r) * Math.sin(t), z]); }
  return l;
}
// B-spline (de Boor); düğüm yoksa uydurma noktalarından geçen eğri yaklaşık çizilir.
function splineNoktalari(e){
  const kn = e.knots || [], cp = (e.controlPoints || []).map(P), d = e.degree || 3;
  if(cp.length > d && kn.length === cp.length + d + 1){
    const l = [], t0 = kn[d], t1 = kn[cp.length], n = Math.max(16, cp.length * 8);
    for(let s = 0; s <= n; s++){
      const t = s === n ? t1 - 1e-9 * (t1 - t0) : t0 + (t1 - t0) * s / n;
      let k = d; while(k < cp.length - 1 && t >= kn[k + 1]) k++;
      const dd = []; for(let j = 0; j <= d; j++) dd.push(cp[j + k - d].slice());
      for(let r = 1; r <= d; r++) for(let j = d; j >= r; j--){
        const i = j + k - d, al = (t - kn[i]) / ((kn[i + d - r + 1] - kn[i]) || 1);
        dd[j] = [0, 1, 2].map(q => (1 - al) * dd[j - 1][q] + al * dd[j][q]);
      }
      l.push(dd[d]);
    }
    return l;
  }
  const fp = (e.fitPoints || []).map(P);
  if(fp.length >= 2){
    const v = new THREE.CatmullRomCurve3(fp.map(p => new THREE.Vector3(...p)));
    return v.getPoints(Math.max(16, fp.length * 8)).map(p => [p.x, p.y, p.z]);
  }
  return cp;
}

function sahneTopla(db){
  const T = new Toplayici();
  const katmanlar = {}; ((db.tables.LAYER || {}).entries || []).forEach(k => { katmanlar[k.name] = k; });
  const bloklar = {}; let modelHandle = null;
  ((db.tables.BLOCK_RECORD || {}).entries || []).forEach(b => { bloklar[b.name] = b; if(/^\*model_space$/i.test(b.name)) modelHandle = b.handle; });
  const katmanRenk = ad => { const k = katmanlar[ad]; return k ? aciRenk(Math.abs(k.colorIndex || 7)) : 0x2b2b2b; };
  const gizli = ad => { const k = katmanlar[ad]; return k && (k.off || k.frozen || k.colorIndex < 0); };

  function ciz(e, M, ust){
    if(e.isVisible === false) return;
    const katman = e.layer === "0" && ust ? ust.katman : e.layer || "0";
    if(gizli(katman)) return;
    const ci = e.colorIndex;
    const renk = typeof e.color === "number" ? e.color : ci === 0 && ust ? ust.renk : ci === 256 || ci === undefined || ci === 0 ? katmanRenk(katman) : aciRenk(ci);
    const g = () => T.grup(katman, renk), W = p => uygula(M, p);
    switch(e.type){
      case "LINE": {
        const a = W(P(e.startPoint)), b = W(P(e.endPoint)); T.cizgi(g(), a, b);
        if(e.thickness){ const n = e.extrusionDirection || {x:0, y:0, z:1}, t = [n.x * e.thickness, n.y * e.thickness, n.z * e.thickness];
          const a2 = W(P(e.startPoint).map((v, i) => v + t[i])), b2 = W(P(e.endPoint).map((v, i) => v + t[i])); T.ucgen(g(), a, b, b2); T.ucgen(g(), a, b2, a2); }
        break;
      }
      case "CIRCLE": case "ARC": {
        const O = carp(M, ocs(e.extrusionDirection)), c = P(e.center);
        const l = e.type === "CIRCLE" ? yay(c[0], c[1], e.radius, 0, 2 * Math.PI, c[2]) : yay(c[0], c[1], e.radius, e.startAngle, e.endAngle, c[2]);
        T.cokCizgi(g(), l.map(p => uygula(O, p)), false);
        if(e.thickness){ const ust_ = l.map(p => uygula(O, [p[0], p[1], p[2] + e.thickness])), alt = l.map(p => uygula(O, p));
          for(let i = 0; i < l.length - 1; i++){ T.ucgen(g(), alt[i], alt[i + 1], ust_[i + 1]); T.ucgen(g(), alt[i], ust_[i + 1], ust_[i]); } }
        break;
      }
      case "ELLIPSE": {
        const c = P(e.center), ma = P(e.majorAxisEndPoint), n = P(e.extrusionDirection || {z:1});
        const nu = Math.hypot(...n) || 1, nn = n.map(v => v / nu), r = e.axisRatio || 1;
        const mi = [(nn[1] * ma[2] - nn[2] * ma[1]) * r, (nn[2] * ma[0] - nn[0] * ma[2]) * r, (nn[0] * ma[1] - nn[1] * ma[0]) * r];
        let a1 = e.startAngle || 0, a2 = e.endAngle; if(a2 === undefined) a2 = 2 * Math.PI; if(a2 <= a1) a2 += 2 * Math.PI;
        const l = [], k = Math.max(16, Math.ceil((a2 - a1) / (2 * Math.PI) * 64));
        for(let i = 0; i <= k; i++){ const t = a1 + (a2 - a1) * i / k; l.push(W([0, 1, 2].map(q => c[q] + ma[q] * Math.cos(t) + mi[q] * Math.sin(t)))); }
        T.cokCizgi(g(), l, false); break;
      }
      case "LWPOLYLINE": case "POLYLINE2D": {
        const O = carp(M, ocs(e.extrusionDirection)), v = e.vertices || [], z = e.elevation || 0, kapali = (e.flag & 1) === 1;
        const l = [];
        for(let i = 0; i < v.length; i++){ const b = v[(i + 1) % v.length]; if(i === v.length - 1 && !kapali){ l.push([v[i].x, v[i].y, z]); break; } l.push(...kavis(v[i], b, v[i].bulge || 0, z)); }
        if(kapali && l.length) l.push(l[0]);
        const w = l.map(p => uygula(O, p)); T.cokCizgi(g(), w, false);
        if(e.thickness){ const u = l.map(p => uygula(O, [p[0], p[1], p[2] + e.thickness]));
          for(let i = 0; i < l.length - 1; i++){ T.ucgen(g(), w[i], w[i + 1], u[i + 1]); T.ucgen(g(), w[i], u[i + 1], u[i]); } }
        break;
      }
      case "POLYLINE3D": T.cokCizgi(g(), (e.vertices || []).map(v => W(P(v))), (e.flag & 1) === 1); break;
      case "SPLINE": T.cokCizgi(g(), splineNoktalari(e).map(W), false); break;
      case "3DFACE": {
        const c = [e.corner1, e.corner2, e.corner3, e.corner4].map(p => W(P(p || e.corner3)));
        T.ucgen(g(), c[0], c[1], c[2]);
        if(Math.hypot(c[3][0] - c[2][0], c[3][1] - c[2][1], c[3][2] - c[2][2]) > 1e-9) T.ucgen(g(), c[0], c[2], c[3]);
        T.cokCizgi(g(), c, true, true); break;
      }
      case "SOLID": case "TRACE": {
        const O = carp(M, ocs(e.extrusionDirection)), z = e.elevation || 0;
        const c = [e.corner1, e.corner2, e.corner4 || e.corner3, e.corner3].map(p => uygula(O, [p.x, p.y, p.z !== undefined ? p.z : z]));
        T.ucgen(g(), c[0], c[1], c[3]); T.ucgen(g(), c[1], c[2], c[3]); break;
      }
      case "INSERT": {
        const b = bloklar[e.name]; if(!b || !b.entities || (ust && ust.derinlik > 16)) break;
        // Yerleştirme noktası OCS'dedir: M · OCS · Öteleme(nokta + dizi kayması) · Dönme · Ölçek · Öteleme(-taban)
        const taban = b.basePoint || {x:0, y:0, z:0}, R = donZ(e.rotation || 0);
        const temel = carp(carp(R, olcek(e.xScale || 1, e.yScale || 1, e.zScale || 1)), oteleme(-taban.x, -taban.y, -(taban.z || 0)));
        const MO = carp(M, ocs(e.extrusionDirection)), ip = P(e.insertionPoint);
        const sut = Math.max(1, e.columnCount || 1), sat = Math.max(1, e.rowCount || 1);
        for(let i = 0; i < sut; i++) for(let j = 0; j < sat; j++){
          const kay = uygula(R, [i * (e.columnSpacing || 0), j * (e.rowSpacing || 0), 0]);
          const M2 = carp(MO, carp(oteleme(ip[0] + kay[0], ip[1] + kay[1], ip[2] + kay[2]), temel));
          b.entities.forEach(c => ciz(c, M2, {katman, renk, derinlik:(ust ? ust.derinlik : 0) + 1}));
        }
        break;
      }
      case "PFACE": {
        // Yüz köşe numaraları 1'den başlar; eksi = o kenar görünmez, 0 = dördüncü köşe yok
        const gg = g(), kg = T.grup(katman, koyulas(renk)), K = e.kose.map(W);
        e.yuz.forEach(f => {
          const ix = f.filter(v => v !== 0).map(v => Math.abs(v) - 1);
          if(ix.length < 3 || ix.some(v => !K[v])) return;
          T.ucgen(gg, K[ix[0]], K[ix[1]], K[ix[2]]);
          if(ix.length === 4) T.ucgen(gg, K[ix[0]], K[ix[2]], K[ix[3]]);
          const fv = f.filter(v => v !== 0);
          for(let q = 0; q < fv.length; q++) if(fv[q] > 0) T.cizgi(kg, K[Math.abs(fv[q]) - 1], K[Math.abs(fv[(q + 1) % fv.length]) - 1], true);
        });
        break;
      }
      case "3DSOLID": case "REGION": case "BODY": {
        if(!e._acis){ T.sayac.katiBos++; break; }
        let geo; try{ geo = acisGeometri(e._acis); }catch(hata){ T.sayac.katiSorun++; break; }
        T.sayac.kati++;
        const gg = g();
        geo.yuzler.forEach(y => yuzUcgenle(T, gg, y, W));
        const kenarRengi = T.grup(katman, koyulas(renk));
        geo.kenarlar.forEach(l => T.cokCizgi(kenarRengi, l.map(W), false, true));
        if(geo.hata) T.sayac.katiSorun++;
        break;
      }
      default: T.sayac.atlanan[e.type] = (T.sayac.atlanan[e.type] || 0) + 1;
    }
  }
  const ust = (db.entities || []).filter(e => !modelHandle || e.ownerBlockRecordSoftId === modelHandle);
  ust.forEach(e => { try{ ciz(e, birim(), null); }catch(h){ T.sayac.atlanan[e.type + " (hatalı)"] = (T.sayac.atlanan[e.type + " (hatalı)"] || 0) + 1; } });
  return {T, birim:BIRIM[db.header && db.header.INSUNITS] || ""};
}
const koyulas = h => new THREE.Color(h).multiplyScalar(0.45).getHex();
// Düz ACIS yüzünü (delikli olabilir) üçgenlere böl
function yuzUcgenle(T, g, y, W){
  const n = y.normal, nu = Math.hypot(...n); if(!nu) return;
  const z = n.map(v => v / nu), yard = Math.abs(z[0]) < .9 ? [1, 0, 0] : [0, 1, 0];
  const u = [z[1] * yard[2] - z[2] * yard[1], z[2] * yard[0] - z[0] * yard[2], z[0] * yard[1] - z[1] * yard[0]], uu = Math.hypot(...u);
  const ux = u.map(v => v / uu), vy = [z[1] * ux[2] - z[2] * ux[1], z[2] * ux[0] - z[0] * ux[2], z[0] * ux[1] - z[1] * ux[0]];
  const iki = d => d.map(p => new THREE.Vector2(p[0] * ux[0] + p[1] * ux[1] + p[2] * ux[2], p[0] * vy[0] + p[1] * vy[1] + p[2] * vy[2]));
  const alan = l => { let s = 0; for(let i = 0; i < l.length; i++){ const a = l[i], b = l[(i + 1) % l.length]; s += a.x * b.y - b.x * a.y; } return s / 2; };
  const dl = y.donguler.map(d => ({d, v:iki(d)})).sort((a, b) => Math.abs(alan(b.v)) - Math.abs(alan(a.v)));
  const dis = dl[0], delikler = dl.slice(1);
  const tum = dis.d.concat(...delikler.map(h => h.d));
  let ucgenler;
  try{ ucgenler = THREE.ShapeUtils.triangulateShape(dis.v, delikler.map(h => h.v)); }catch(e){ return; }
  ucgenler.forEach(t => T.ucgen(g, W(tum[t[0]]), W(tum[t[1]]), W(tum[t[2]])));
}

/* ---------- STL ---------- */
function stlTopla(veri){
  const T = new Toplayici(), geo = new STLLoader().parse(veri), p = geo.getAttribute("position"), g = T.grup("STL", 0xc8a27a);
  for(let i = 0; i < p.count; i += 3) T.ucgen(g, [p.getX(i), p.getY(i), p.getZ(i)], [p.getX(i + 1), p.getY(i + 1), p.getZ(i + 1)], [p.getX(i + 2), p.getY(i + 2), p.getZ(i + 2)]);
  geo.dispose();
  return {T, birim:""};
}

/* ---------- Sunum malzemeleri ---------- */
// ADeko, IntelliCAD vb. mutfak programlarının katman adlarına göre gerçekçi malzeme seçilir.
// Eşleşmeyen katmanlar CAD rengini korur. "CAD renkleri" düğmesi orijinal renklere döner.
// doku: yordamsal doku (ahşap, parke, taş, sıva); cila: vernik / lake parlaklığı (clearcoat)
const KREM = 0xdfdbc4, PASLANMAZ = {renk:0xc4c7c9, metal:.75, puruz:.32};
const SUNUM = [
  [/hitbox|ceiling|tavan|^defpoints$/i, null],
  [/glass|cam/i, {renk:0xd4e6ea, puruz:.05, saydam:.3, cila:1}],
  [/handle|knob|kulp|alumin/i, {renk:0x9a9a9a, metal:.85, puruz:.3}],
  [/worktop|tezgah|counter|backsplash/i, {renk:0xffffff, puruz:.22, doku:"tas", cila:.5}],
  [/floor|zemin|döşeme|doseme/i, {renk:0xffffff, puruz:.42, doku:"parke", cila:.25}],
  [/^(walls?|duvar)/i, {renk:0xf3f1ec, puruz:.92, doku:"siva"}],
  [/leg|ayak/i, {renk:0x2f2f2f, metal:.4, puruz:.45}],
  [/refrig|buzdolab|app|hood|davlumbaz|sink|evye|sanitary|batarya|_defaultmaterial/i, "cihaz"],
  [/wood|ahşap|ahsap|meşe|mese|ceviz|walnut|oak|kaplama|masif|ahşap/i, {renk:0xffffff, puruz:.55, doku:"ahsap", cila:.2}],
  [/cab|door|kapak|govde|gövde|cornice|korniş|kornis|plinth|baza|panel|shel|raf|dolap/i, {renk:KREM, puruz:.5, cila:.18}],
];
function sunumMalzemesi(katman, renk){
  for(const [d, m] of SUNUM){
    if(!d.test(katman)) continue;
    if(m === "cihaz"){ const c = new THREE.Color(renk), l = c.r * .3 + c.g * .59 + c.b * .11; return l < .3 ? {renk:0x262626, puruz:.15} : renk === 0xbce1ff ? {renk:0x2c3438, puruz:.1} : PASLANMAZ; }
    return m;
  }
  return undefined;
}
/* ---------- Yordamsal dokular ---------- */
// Çizimlerde doku koordinatı yok: yüzün baktığı eksene göre kutu izdüşümüyle (mm cinsinden) hesaplanır.
function rastgele(t){ let s = t; return () => (s = (s * 16807) % 2147483647) / 2147483647; }
function damarCiz(g, x0, y0, w, h, r, ton, koyu){
  g.fillStyle = ton; g.fillRect(x0, y0, w, h);
  const dalga = 140 + r() * 160;
  for(let i = 0; i < w * .8; i++){
    const x = x0 + r() * w, a = .04 + r() * .12, faz = r() * 6.28, gen = 2 + r() * 9;
    g.strokeStyle = "rgba(" + koyu + "," + a.toFixed(3) + ")"; g.lineWidth = .5 + r() * 1.8; g.beginPath();
    for(let y = 0; y <= h; y += 12){ const xx = x + Math.sin((y + y0) / dalga + faz) * gen + Math.sin((y + y0) / 37 + faz * 2) * .8; y ? g.lineTo(xx, y0 + y) : g.moveTo(xx, y0); }
    g.stroke();
  }
  for(let i = 0; i < w * h / 90; i++){ g.fillStyle = "rgba(" + koyu + "," + (r() * .07).toFixed(3) + ")"; g.fillRect(x0 + r() * w, y0 + r() * h, 1, 2 + r() * 6); }
}
function dokuUret(tur){
  const c = document.createElement("canvas"), r = rastgele(11 + tur.length * 7), g = c.getContext("2d");
  let tekrar;
  if(tur === "ahsap"){ c.width = 512; c.height = 1024; damarCiz(g, 0, 0, 512, 1024, r, "#b58a60", "92,56,24"); tekrar = [600, 1200]; }
  else if(tur === "parke"){
    c.width = c.height = 1024; const n = 6, w = 1024 / n, tonlar = ["#97714f", "#9d7652", "#8f6b4a", "#a27b57", "#94704d", "#9a7350"];
    for(let i = 0; i < n; i++){
      let y = -r() * 700;
      while(y < 1024){ const boy = 600 + r() * 500; g.save(); g.beginPath(); g.rect(i * w, Math.max(0, y), w, Math.min(1024, y + boy) - Math.max(0, y)); g.clip();
        damarCiz(g, i * w, y, w, boy, r, tonlar[Math.floor(r() * tonlar.length)], "58,32,12"); g.restore();
        g.fillStyle = "rgba(40,25,12,.55)"; g.fillRect(i * w, y + boy - 1.5, w, 3); y += boy; }
      g.fillStyle = "rgba(40,25,12,.6)"; g.fillRect(i * w - 1, 0, 2.5, 1024);
    }
    tekrar = [1200, 1200];
  } else if(tur === "tas"){
    c.width = c.height = 512; g.fillStyle = "#f2f0eb"; g.fillRect(0, 0, 512, 512);
    for(let i = 0; i < 9000; i++){ const v = 150 + Math.floor(r() * 80); g.fillStyle = "rgba(" + v + "," + (v - 3) + "," + (v - 8) + "," + (r() * .35).toFixed(3) + ")"; const s = r() * 2.2; g.fillRect(r() * 512, r() * 512, s, s); }
    for(let i = 0; i < 5; i++){ g.strokeStyle = "rgba(160,155,148," + (.06 + r() * .1).toFixed(3) + ")"; g.lineWidth = .6 + r() * 1.4; g.beginPath(); let x = r() * 512, y = 0; g.moveTo(x, y);
      while(y < 512){ x += (r() - .5) * 40; y += 10 + r() * 30; g.lineTo(x, y); } g.stroke(); }
    tekrar = [900, 900];
  } else {
    c.width = c.height = 256; g.fillStyle = "#ffffff"; g.fillRect(0, 0, 256, 256);
    for(let i = 0; i < 6000; i++){ g.fillStyle = "rgba(120,110,100," + (r() * .06).toFixed(3) + ")"; g.fillRect(r() * 256, r() * 256, 1.5, 1.5); }
    tekrar = [500, 500];
  }
  const tex = new THREE.CanvasTexture(c); tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
  return {tex, tekrar};
}
// Kutu izdüşümü: her üçgen, normalinin en büyük olduğu eksene dik düzleme izdüşer (kapak / yan: damar dikey; üst: derinlik yönünde)
function kutuUV(poz, tekrar){
  const uv = new Float32Array(poz.length / 3 * 2);
  for(let i = 0; i < poz.length; i += 9){
    const ax = poz[i + 3] - poz[i], ay = poz[i + 4] - poz[i + 1], az = poz[i + 5] - poz[i + 2], bx = poz[i + 6] - poz[i], by = poz[i + 7] - poz[i + 1], bz = poz[i + 8] - poz[i + 2];
    const nx = Math.abs(ay * bz - az * by), ny = Math.abs(az * bx - ax * bz), nz = Math.abs(ax * by - ay * bx);
    for(let q = 0; q < 3; q++){
      const x = poz[i + q * 3], y = poz[i + q * 3 + 1], z = poz[i + q * 3 + 2], j = (i / 3 + q) * 2;
      if(nz >= nx && nz >= ny){ uv[j] = x / tekrar[0]; uv[j + 1] = y / tekrar[1]; }
      else if(ny >= nx){ uv[j] = x / tekrar[0]; uv[j + 1] = z / tekrar[1]; }
      else { uv[j] = y / tekrar[0]; uv[j + 1] = z / tekrar[1]; }
    }
  }
  return uv;
}

const ODA = /floor|zemin|döşeme|doseme|ceiling|tavan|hitbox|^(walls?|duvar)/i;
const sunumGizli = katman => SUNUM.some(([d, m]) => m === null && d.test(katman));
const ZEMIN = /floor|zemin|döşeme|doseme/i;

/* ---------- Görüntüleyici ---------- */
const CSS = `
.cad{position:fixed;inset:0;z-index:76;background:#eceae6;display:flex;flex-direction:column;font-family:inherit;color:#1c1917}
.cad-ust{display:flex;align-items:center;gap:6px;padding:8px 10px;background:#fff;border-bottom:1px solid #e7e5e4;flex-wrap:wrap}
.cad-ust b{flex:1;min-width:120px;font-size:15px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.cad button{border:1px solid #e7e5e4;background:#fff;border-radius:9px;height:34px;padding:0 10px;font:inherit;font-size:13px;font-weight:500;color:#1c1917;cursor:pointer}
.cad button.acik{background:#1c1917;color:#fff;border-color:#1c1917}
.cad-ust b{order:0}.cad-ust button{order:2}.cad-ust button[data-m="kapat"]{order:1}
.cad-alan{flex:1;min-height:0;position:relative;touch-action:none}
.cad-alan canvas{display:block;width:100%;height:100%}
.cad-bilgi{padding:6px 12px calc(6px + env(safe-area-inset-bottom));font-size:12px;color:#57534e;background:#fff;border-top:1px solid #e7e5e4;display:flex;gap:12px;flex-wrap:wrap;align-items:center}
.cad-bilgi .uyari{color:#b45309}
.cad-katman{position:absolute;right:10px;top:10px;background:#fff;border:1px solid #e7e5e4;border-radius:12px;padding:8px 12px;max-height:60%;overflow:auto;font-size:13px;box-shadow:0 8px 24px rgba(0,0,0,.12)}
.cad-katman label{display:flex;gap:8px;align-items:center;padding:3px 0;white-space:nowrap}
.cad-katman i{width:12px;height:12px;border-radius:3px;display:inline-block}
.cad-render{position:absolute;inset:0;z-index:2;background:rgba(28,25,23,.82);display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px;padding:14px}
.cad-render img{max-width:100%;max-height:calc(100% - 60px);border-radius:8px;box-shadow:0 12px 40px rgba(0,0,0,.4);background:#fff}
.cad-render .cad-ilerleme{color:#fff;font-size:14px;text-align:center}
.cad-render .cad-ilerleme i{display:block;width:240px;height:6px;border-radius:3px;background:rgba(255,255,255,.2);margin:10px auto 0;overflow:hidden}
.cad-render .cad-ilerleme i b{display:block;height:100%;width:0;background:#fff}
.cad-render div.sira{display:flex;gap:8px;flex-wrap:wrap;justify-content:center}
/* Malzeme kütüphanesinden atama paneli */
.cad-malzeme{position:absolute;right:10px;top:10px;bottom:10px;width:min(340px,calc(100% - 20px));background:#fff;border:1px solid #e7e5e4;border-radius:12px;box-shadow:0 8px 24px rgba(0,0,0,.14);display:flex;flex-direction:column;font-size:13px;overflow:hidden;z-index:1}
.cad-malzeme .cm-ust{display:flex;align-items:center;gap:8px;padding:8px 8px 8px 12px;border-bottom:1px solid #f0eeec}
.cad-malzeme .cm-ust b{flex:1;font-size:14px}
.cad-malzeme .cm-durum{color:#78716c;font-size:12px}
.cad-malzeme .cm-ipucu{padding:6px 12px;color:#78716c;font-size:12px}
.cad-malzeme .cm-katmanlar{overflow:auto;flex:1;min-height:60px;padding:0 6px 6px}
.cad-malzeme .cm-secici{display:flex;flex-direction:column;min-height:0;flex:1.4;border-top:1px solid #f0eeec}
.cad-malzeme .cm-secici[hidden]{display:none}
.cad-malzeme .cm-baslik{padding:8px 12px 4px;font-weight:600}
.cad-malzeme input{margin:0 10px 6px;height:34px;border:1px solid #e7e5e4;border-radius:9px;padding:0 10px;font:inherit;font-size:13px}
.cad-malzeme .cm-hatirla{display:flex;gap:6px;align-items:center;padding:0 12px 6px;font-size:12px;color:#57534e}
.cad-malzeme .cm-hatirla input{margin:0;height:auto;width:auto}
.cad-bilgi .cad-oto{color:#15803d}
.cad-malzeme .cm-liste{overflow:auto;flex:1;padding:0 6px 6px}
.cad .cad-malzeme .cm-satir{display:flex;width:100%;align-items:center;gap:8px;height:auto;min-height:40px;padding:4px 6px;border:0;border-radius:8px;text-align:left;background:none;font-weight:400}
.cad .cad-malzeme .cm-satir:hover{background:#f5f5f4}
.cad .cad-malzeme .cm-satir.secili{background:#fef3c7}
.cad-malzeme .cm-satir i,.cad-malzeme .cm-satir img{width:30px;height:30px;border-radius:6px;flex-shrink:0;border:1px solid #e7e5e4;object-fit:cover;display:block}
.cad-malzeme .cm-satir span{min-width:0;flex:1}
.cad-malzeme .cm-satir span b{display:block;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.cad-malzeme .cm-satir small{display:block;color:#78716c;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.cad-malzeme .cr-govde{overflow:auto;flex:1;padding-bottom:8px}
.cad-malzeme .cr-baslik{padding:10px 12px 4px;font-weight:600}
.cad-malzeme ul{margin:0;padding:0 12px 0 28px}.cad-malzeme li{margin:2px 0;overflow-wrap:anywhere}
.cad-rapor .cr-uyari li{color:#b45309}
.cad-malzeme .cr-tamam{padding:8px 12px;color:#15803d}
.cad-malzeme .cr-satir{display:flex;gap:8px;padding:4px 12px}.cad-malzeme .cr-satir span{font-weight:600;flex-shrink:0}.cad-malzeme .cr-satir small{color:#57534e}
.cad-malzeme .cr-sec{display:flex;flex-wrap:wrap;gap:6px;align-items:center;padding:2px 12px 6px;color:#78716c;font-size:12px}
.cad .cad-malzeme .cr-sec button,.cad .cad-rapor .cm-ust button[data-cr="indir"]{height:28px;padding:0 10px;font-size:12px}
.cad-rapor .cr-mal{display:flex;gap:8px;align-items:center;padding:4px 12px}
.cad-rapor .cr-mal i{width:26px;height:26px;border-radius:6px;border:1px solid #e7e5e4;flex-shrink:0}
.cad-rapor .cr-mal span{min-width:0}.cad-rapor .cr-mal b{display:block;overflow-wrap:anywhere;font-weight:600}.cad-rapor .cr-mal small{color:#78716c}
.cad-renderayar .ra-satir{display:flex;align-items:center;gap:8px;padding:5px 12px}.cad-renderayar .ra-satir span{width:78px;flex-shrink:0;font-weight:600}
.cad-renderayar select,.cad-renderayar .ra-ekle input{flex:1;min-width:0;height:34px;border:1px solid #e7e5e4;border-radius:9px;padding:0 8px;font:inherit;font-size:13px;background:#fff;margin:0}
.cad-renderayar .ra-isaret{display:flex;gap:8px;align-items:center;padding:6px 12px;font-size:12px;color:#57534e}.cad-renderayar .ra-isaret input{margin:0}
.cad-renderayar .ra-gorunum{display:flex;align-items:center;gap:6px;padding:2px 12px}.cad-renderayar .ra-gorunum input{margin:0}
.cad .cad-renderayar .ra-gorunum button{height:30px;font-size:13px}.cad .cad-renderayar .ra-gorunum button[data-ra="git"]{flex:1;text-align:left;font-weight:500}
.cad-renderayar .ra-ekle{display:flex;gap:6px;padding:6px 12px}.cad .cad-renderayar .ra-ekle button{height:34px;font-size:12px;white-space:nowrap}
.cad .cad-renderayar .cr-sec button{height:34px;font-size:13px}.cad .cad-renderayar .cp-ana{background:#1c1917;color:#fff;border-color:#1c1917}
.cad-toplu{display:flex;gap:10px;flex-wrap:wrap;justify-content:center;overflow:auto;max-height:70%}
.cad-toplu figure{margin:0;background:#fff;border-radius:10px;padding:6px;display:flex;flex-direction:column;gap:4px;align-items:center;width:min(240px,42vw)}
.cad-toplu img{width:100%;border-radius:6px;display:block}.cad-toplu figcaption{font-size:12px;color:#44403c}
.cad.cad-gosterim .cad-ust,.cad.cad-gosterim .cad-bilgi{display:none}
.cad-gosterim-ust{position:absolute;left:12px;right:12px;top:12px;display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;pointer-events:none;z-index:1}
.cad-gosterim-ust>span{pointer-events:auto;background:rgba(255,255,255,.88);border-radius:12px;padding:6px 10px;display:flex;align-items:center;gap:8px;box-shadow:0 4px 16px rgba(0,0,0,.08)}
.cad-gosterim-ust img{height:30px;display:block}.cad-gosterim-ust b{display:block;font-size:15px}.cad-gosterim-ust small{display:block;color:#57534e;font-size:12px}
.cad .cad-gosterim-ust button{height:34px;min-width:34px;font-size:15px}.cad-gosterim-ust .cg-ad{font-size:13px;font-weight:600;min-width:80px;text-align:center}
.cad .cad-proje .cr-sec button{height:32px;font-size:13px}.cad .cad-proje .cp-ana{background:#1c1917;color:#fff;border-color:#1c1917}
.cad-proje .cr-satir small{overflow-wrap:anywhere}
.cad .cad-bilgi .cad-rapor-uyari{height:auto;padding:2px 8px;border:1px solid #fcd34d;background:#fffbeb;color:#b45309;border-radius:8px;font-size:12px;font-weight:600}
@media(max-width:600px){.cad-malzeme{left:8px;right:8px;top:auto;bottom:8px;width:auto;height:58%}}
.cad-yuk{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;flex-direction:column;gap:8px;font-size:14px;color:#57534e;text-align:center;padding:20px}
`;
let cssEklendi = false;

/**
 * Tam ekran 3B görüntüleyici açar.
 * @param {{ad:string, veri:ArrayBuffer|Promise<ArrayBuffer>, kaydet?:(blob:Blob)=>Promise<void>, kaydetYazi?:string}} o
 */
export async function cadGoster(o){
  if(!cssEklendi){ const s = document.createElement("style"); s.textContent = CSS; document.head.appendChild(s); cssEklendi = true; }
  const k = document.createElement("div"); k.className = "cad";
  k.innerHTML = '<div class="cad-ust"><b></b>' +
    '<button data-g="iso">3B</button><button data-g="ust">Üst</button><button data-g="on">Ön</button><button data-g="sag">Yan</button><button data-g="tum">Tümü</button>' +
    '<button data-m="sunum" class="acik">Gerçekçi</button><button data-m="render">Render al</button><button data-m="kati" class="acik">Katı</button><button data-m="tel">Tel kafes</button><button data-m="katman">Katmanlar</button>' +
    (o.malzeme ? '<button data-m="malzeme">Malzeme</button>' : '') + (o.kaydet ? '<button data-m="kaydet"></button>' : '') + (o.proje ? '<button data-m="proje">Proje</button>' : '') + '<button data-m="gosterim">Sunum</button>' + '<button data-m="rapor">Aktarım raporu</button><button data-m="indir">Görüntü indir</button><button data-m="kapat" aria-label="Kapat">✕</button></div>' +
    '<div class="cad-alan"><div class="cad-yuk">Çizim hazırlanıyor…</div></div><div class="cad-bilgi"></div>';
  k.querySelector("b").textContent = o.ad || "Çizim";
  if(o.kaydet) k.querySelector('[data-m="kaydet"]').textContent = o.kaydetYazi || "Görüntüyü kaydet";
  document.body.appendChild(k);
  const alan = k.querySelector(".cad-alan"), bilgi = k.querySelector(".cad-bilgi"), yuk = k.querySelector(".cad-yuk");
  let renderer = null, kapandi = false, gozlemci = null;
  const kapat = () => {
    kapandi = true; window.removeEventListener("hashchange", kapat); document.removeEventListener("keydown", tus);
    if(sunumCik) sunumCik();
    if(gozlemci) gozlemci.disconnect();
    if(renderer){ renderer.dispose(); renderer.forceContextLoss && renderer.forceContextLoss(); }
    k.remove();
  };
  let sunumCik = null;   // 3B sunum modundayken Esc önce sunumdan çıkar
  const tus = e => { if(e.key === "Escape"){ if(sunumCik) sunumCik(); else kapat(); } };
  window.addEventListener("hashchange", kapat); document.addEventListener("keydown", tus);
  k.querySelector('[data-m="kapat"]').onclick = kapat;

  let sonuc, tur = "ornek", rapor = null;
  try{
    let veri = await o.veri;
    if(kapandi) return;
    if(o.ornek) sonuc = (() => { const T = new Toplayici(); o.ornek(T); return {T, birim:o.ornekBirim || "mm"}; })();
    else {
      const ice = await import("./cad-ice.js");
      // Birlikte seçilen dosyalar / ZIP: model seçilir, MTL / BIN / dokular yardımcı dosya olur
      let paket = null, red = [];
      if(o.dosyalar){
        const d = await o.dosyalar; red = (d.red || []).slice(); paket = ice.paketHazirla(d.dosyalar, red);
        veri = paket.ana.veri; o = Object.assign({}, o, {ad:paket.ana.ad}); k.querySelector("b").textContent = paket.ana.ad;
      }
      tur = ice.turDenetle(o.ad || "", veri); rapor = ice.yeniRapor(tur.toUpperCase());
      red.forEach(x => rapor.uyarilar.push(x));
      if(paket && !/^(fbx|obj|glb|gltf)$/.test(tur) && paket.ekler.size) paket.ekler.forEach(e => rapor.kullanilmayan.push(e.ad));
      if(tur === "dwg"){ yuk.textContent = "DWG okuyucu yükleniyor (ilk açılışta ~3 MB)…"; sonuc = sahneTopla(await dwgOku(veri)); }
      else if(tur === "dxf"){ yuk.textContent = "DXF okunuyor…"; sonuc = sahneTopla(ice.dxfOku(veri, rapor)); }
      else if(tur === "stl") sonuc = stlTopla(veri);
      else { yuk.textContent = tur.toUpperCase() + " modeli okunuyor…"; sonuc = await ice.modelOku(tur, o.ad, veri, paket ? paket.ekler : await o.ekler, new Toplayici(), rapor, {birim:o.birim, eksen:o.eksen}); }
    }
  }catch(e){
    if(kapandi) return;
    const m = String(e && e.message || e);
    yuk.innerHTML = "<b>Çizim açılamadı.</b><div>" + (/memory|Memory|RangeError/.test(m) ? "Cihazın belleği yetmedi; bilgisayarda açmayı deneyin." : m.replace(/[<>&]/g, "")) + "</div>" +
      (tur === "dwg" ? "<div>DWG dosyasını IntelliCAD'de <b>Farklı Kaydet → AutoCAD 2010 Çizimi (*.dwg)</b> olarak kaydedip tekrar deneyin.</div>" : "");
    return;
  }
  if(kapandi) return;
  const {T, birim:br} = sonuc;
  // Doku ölçüleri milimetredir; çizim birimi cm / m / inç ise çevrilir (birim yazmayan çok küçük modeller metre sayılır)
  const mmBirim = {"inç":25.4, ft:304.8, mm:1, cm:10, m:1000}[br] || (Math.max(T.max[0] - T.min[0], T.max[1] - T.min[1], T.max[2] - T.min[2]) < 30 ? 1000 : 1);
  const olcekle = t => [t[0] / mmBirim, t[1] / mmBirim];
  k.dataset.mmBirim = mmBirim;
  if(rapor){ Object.entries(T.sayac.atlanan).forEach(([t, n]) => { rapor.atlanan[t] = (rapor.atlanan[t] || 0) + n; }); T.sayac.atlanan = rapor.atlanan; }
  k.aktarimRaporu = rapor;
  if(!isFinite(T.min[0])){ yuk.innerHTML = "<b>Çizimde gösterilecek 3B geometri bulunamadı.</b>" + uyariYazisi(T); return; }

  // Kadraj: 3B yüzeyler varsa onlara, yoksa çizgilerin %1–%99 aralığına göre (uzaktaki tek tük çizgiler modeli küçültmesin).
  // Hassasiyet için çizim bu kutunun merkezine taşınır.
  let omin = T.ymin, omax = T.ymax;
  // Zemin, tavan, duvar gibi oda parçaları kadraja katılmaz; mobilya ekranı doldursun
  { const a = [Infinity, Infinity, Infinity], b = [-Infinity, -Infinity, -Infinity];
    T.gruplar.forEach(g => { if(ODA.test(g.katman)) return; const u = g.ucgen; for(let i = 0; i < u.length; i += 3) for(let q = 0; q < 3; q++){ const v = u[i + q]; if(v < a[q]) a[q] = v; if(v > b[q]) b[q] = v; } });
    if(isFinite(a[0])){ omin = a; omax = b; } }
  if(!isFinite(omin[0])){
    const l = []; T.gruplar.forEach(g => { const c = g.cizgi.length ? g.cizgi : g.kenar, adim = Math.max(1, Math.floor(c.length / 3 / 50000)) * 3; for(let i = 0; i < c.length; i += adim) l.push([c[i], c[i + 1], c[i + 2]]); });
    const q = (eks, o) => { const v = l.map(p => p[eks]).sort((a, b) => a - b); return v[Math.min(v.length - 1, Math.max(0, Math.round(o * (v.length - 1))))]; };
    omin = [0, 1, 2].map(i => q(i, .01)); omax = [0, 1, 2].map(i => q(i, .99));
  }
  const mrk = [0, 1, 2].map(i => (omin[i] + omax[i]) / 2), boy = [0, 1, 2].map(i => omax[i] - omin[i]);
  const tumBoy = [0, 1, 2].map(i => T.max[i] - T.min[i]), tumMrk = [0, 1, 2].map(i => (T.min[i] + T.max[i]) / 2 - mrk[i]);
  const cap = Math.max(...boy) || Math.max(...tumBoy) || 1, kosegen = Math.hypot(...boy) || cap;
  const sahne = new THREE.Scene(); sahne.background = new THREE.Color(0xf2f0ec);
  const kamera = new THREE.PerspectiveCamera(40, 1, cap / 1000, Math.max(cap * 100, Math.hypot(...tumBoy) * 4)); kamera.up.set(0, 0, 1);
  const hemi = new THREE.HemisphereLight(0xffffff, 0x8a8580, 1.6); hemi.position.set(0, 0, 1); sahne.add(hemi);
  // CAD görünümünde ışık kameraya bağlı (her yön aydınlık); gerçekçi görünümde güneş gibi sabit, gölge düşüren bir ana ışık
  const isik = new THREE.DirectionalLight(0xffffff, 1.6); isik.position.set(0.4, 0.3, 1); kamera.add(isik); sahne.add(kamera);
  const ana = new THREE.DirectionalLight(0xfff4e6, 2.4), anaYon = new THREE.Vector3(-0.55, -1, 1.35).normalize(), anaUzak = kosegen * 2.5;
  ana.position.copy(anaYon).multiplyScalar(anaUzak); ana.castShadow = true; sahne.add(ana); sahne.add(ana.target);
  { const c = ana.shadow.camera, e = kosegen * .75; c.left = -e; c.right = e; c.top = e; c.bottom = -e; c.near = anaUzak - kosegen * 1.2; c.far = anaUzak + kosegen * 1.5;
    ana.shadow.mapSize.set(2048, 2048); ana.shadow.bias = -0.0004; ana.shadow.normalBias = kosegen * .0006; ana.shadow.radius = 3; }
  const katmanNesne = {}, kenarlar = [], yuzeyler = [], cizgiler = [], dokular = {};
  const doku = tur => dokular[tur] || (dokular[tur] = dokuUret(tur));
  let sunum = true, zeminVar = false;
  const diz = (l) => { const a = new Float32Array(l.length); for(let i = 0; i < l.length; i += 3){ a[i] = l[i] - mrk[0]; a[i + 1] = l[i + 1] - mrk[1]; a[i + 2] = l[i + 2] - mrk[2]; } return a; };
  T.gruplar.forEach(g => {
    const grup = katmanNesne[g.katman] || (katmanNesne[g.katman] = {g:new THREE.Group(), renk:g.renk});
    if(g.ucgen.length){
      const geo = new THREE.BufferGeometry(), poz = diz(g.ucgen); geo.setAttribute("position", new THREE.BufferAttribute(poz, 3));
      // İçe aktarılan modeller (FBX / OBJ / GLB) kendi yüzey normallerini, doku koordinatlarını ve malzemelerini getirir
      const or = g.orijinal, uvVar = g.uv && g.uv.length === poz.length / 3 * 2;
      if(g.normal && g.normal.length === poz.length) geo.setAttribute("normal", new THREE.Float32BufferAttribute(g.normal, 3)); else geo.computeVertexNormals();
      if(uvVar && or && or.map) geo.setAttribute("uv", new THREE.Float32BufferAttribute(g.uv, 2));
      // AutoCAD'in 7 numaralı rengi (siyah / beyaz) yüzeylerde açık gri gösterilir; çizgiler koyu kalır
      const ortak = {side:THREE.DoubleSide, flatShading:!(g.normal && g.normal.length === poz.length), polygonOffset:true, polygonOffsetFactor:1, polygonOffsetUnits:1};
      const cadRenk = g.renk === ACI_TEMEL[7] ? 0xd9d5cf : g.renk;
      const orHarita = or && uvVar ? or.map : null, orSaydam = or && or.opaklik < 1;
      const cad = or ? new THREE.MeshStandardMaterial({...ortak, color:or.renk, map:orHarita, normalMap:or.normalMap && uvVar ? or.normalMap : null, roughness:or.puruz, metalness:or.metal,
          transparent:orSaydam, opacity:or.opaklik, depthWrite:!orSaydam})
        : new THREE.MeshStandardMaterial({...ortak, color:cadRenk, roughness:.85, metalness:0});
      // İçe aktarılan modelde dosyadaki malzeme (renk, doku, parlaklık) kullanılır; DWG / DXF'te katman adından gerçekçi malzeme tahmin edilir
      const s = or ? {renk:or.renk, puruz:or.puruz, metal:or.metal, saydam:orSaydam ? or.opaklik : 0, cila:or.puruz < .3 ? .3 : .1} : sunumMalzemesi(g.katman, g.renk) || {renk:cadRenk, puruz:.6, cila:.1};
      const d = s.doku && doku(s.doku);
      if(d) geo.setAttribute("uv", new THREE.BufferAttribute(kutuUV(poz, olcekle(d.tekrar)), 2));
      const gercek = new THREE.MeshPhysicalMaterial({...ortak, color:s.renk, roughness:s.puruz, metalness:s.metal || 0, map:d ? d.tex : orHarita,
        normalMap:!d && orHarita && or.normalMap ? or.normalMap : null,
        clearcoat:s.cila || 0, clearcoatRoughness:.3, transparent:!!s.saydam, opacity:s.saydam || 1, depthWrite:!s.saydam});
      const m = new THREE.Mesh(geo, gercek); m.userData = {cad, gercek, katman:g.katman};
      m.castShadow = !s.saydam && !ZEMIN.test(g.katman); m.receiveShadow = true;
      if(ZEMIN.test(g.katman) && !sunumGizli(g.katman)) zeminVar = true;
      grup.g.add(m); yuzeyler.push(m);
      if(grup.sunumRenk === undefined) grup.sunumRenk = d ? ({ahsap:0xb58a60, parke:0x97714f, tas:0xf2f0eb}[s.doku] || s.renk) : s.renk;
    }
    [["cizgi", false], ["kenar", true]].forEach(([alanAdi, kenar]) => {
      if(!g[alanAdi].length) return;
      const geo = new THREE.BufferGeometry(); geo.setAttribute("position", new THREE.BufferAttribute(diz(g[alanAdi]), 3));
      // Gerçekçi görünümde kenarlar malzemenin koyu tonunda ve çok hafif: panel aralıkları seçilir ama çizim gibi durmaz
      const s = sunumMalzemesi(g.katman, g.renk), cad = new THREE.LineBasicMaterial({color:g.renk});
      const gercek = kenar && s ? new THREE.LineBasicMaterial({color:new THREE.Color(s.doku ? 0x6b5038 : s.renk).multiplyScalar(.5), transparent:true, opacity:.22}) : cad;
      const l = new THREE.LineSegments(geo, gercek); l.userData = {cad, gercek, katman:g.katman}; grup.g.add(l); (kenar ? kenarlar : cizgiler).push(l);
    });
  });
  Object.entries(katmanNesne).forEach(([ad, x]) => { if(sunumGizli(ad)) x.g.visible = false; sahne.add(x.g); });
  // Zemin katmanı yoksa modelin altına yalnız gölgeyi gösteren görünmez bir studyo zemini konur
  const studyo = new THREE.Mesh(new THREE.PlaneGeometry(kosegen * 8, kosegen * 8), new THREE.ShadowMaterial({color:0x2a2420, opacity:.3}));
  studyo.position.z = omin[2] - mrk[2] - kosegen * .0005; studyo.receiveShadow = true; sahne.add(studyo);

  yuk.remove();
  renderer = new THREE.WebGLRenderer({antialias:true, preserveDrawingBuffer:true});
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = .95;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
  // Yansımalar için yumuşak oda ışığı (metal kulplar, cam, parlak zemin, lake kapaklar)
  const pmrem = new THREE.PMREMGenerator(renderer), ortam = pmrem.fromScene(new RoomEnvironment(), .04).texture; pmrem.dispose();
  // Ortam kapanması (GTAO): köşelerde, dolap altlarında, birleşim yerlerinde yumuşak kararma — render görüntüsünü veren asıl etki
  const hedef = new THREE.WebGLRenderTarget(1, 1, {type:THREE.HalfFloatType, samples:4});
  const kompozit = new EffectComposer(renderer, hedef), gtao = new GTAOPass(sahne, kamera, 1, 1), cikis = new OutputPass();
  kompozit.addPass(new RenderPass(sahne, kamera)); kompozit.addPass(gtao); kompozit.addPass(cikis);
  gtao.updateGtaoMaterial({radius:kosegen * .035, thickness:kosegen * .02, distanceExponent:1.4, scale:1.1, samples:16});
  gtao.updatePdMaterial({lumaPhi:10, depthPhi:2, normalPhi:3, radius:6, rings:2, samples:16});
  gtao.blendIntensity = .95;
  const ortamAyarla = () => {
    sahne.environment = sunum ? ortam : null; sahne.environmentIntensity = .85;
    hemi.intensity = sunum ? .45 : 1.6; isik.intensity = sunum ? 0 : 1.6; ana.visible = sunum; studyo.visible = sunum && !zeminVar && yuzeyler.length > 0 && yuzeyler[0].visible;
    sahne.background.set(sunum ? 0xf4f2ee : 0xeceae6);
  };
  ortamAyarla();
  alan.appendChild(renderer.domElement);
  const kontrol = new OrbitControls(kamera, renderer.domElement); kontrol.screenSpacePanning = true;
  const ciz = () => { if(sunum && yuzeyler.length) kompozit.render(); else renderer.render(sahne, kamera); };
  kontrol.addEventListener("change", ciz);
  const boyutla = () => { const w = alan.clientWidth, h = alan.clientHeight; if(!w || !h) return; renderer.setSize(w, h, false); kompozit.setPixelRatio(renderer.getPixelRatio()); kompozit.setSize(w, h);
    kamera.aspect = w / h; kamera.updateProjectionMatrix(); ciz(); };
  gozlemci = new ResizeObserver(boyutla); gozlemci.observe(alan);
  // Kutunun çevrel küresi görüş açısına sığacak uzaklık
  const gorunum = (ad, hepsi) => {
    const y = {iso:[1, -1.2, 0.9], ust:[0, -0.0001, 1], on:[0, -1, 0], sag:[1, 0, 0], tum:[1, -1.2, 0.9]}[ad], u = Math.hypot(...y);
    const yaricap = (hepsi ? Math.hypot(...tumBoy) : kosegen) / 2, mesafe = yaricap / Math.sin(THREE.MathUtils.degToRad(kamera.fov / 2)) * 1.05;
    const h = hepsi ? tumMrk : [0, 0, 0];
    kamera.position.set(h[0] + y[0] / u * mesafe, h[1] + y[1] / u * mesafe, h[2] + y[2] / u * mesafe);
    kamera.up.set(0, 0, 1); kontrol.target.set(...h); kontrol.update();
    k.querySelectorAll("[data-g]").forEach(b => b.classList.toggle("acik", b.getAttribute("data-g") === ad)); ciz();
  };
  boyutla(); gorunum(yuzeyler.length ? "iso" : "ust");
  const renderDugme = k.querySelector('[data-m="render"]'), renderGoster = () => { renderDugme.style.display = sunum && yuzeyler.length ? "" : "none"; };
  renderGoster();

  const say = T.sayac, ol = v => Math.round(v * 10) / 10;
  bilgi.innerHTML = '<span>' + (isFinite(T.ymin[0]) ? 'Model' : 'Çizim') + ' boyutu: <b>' + ol(boy[0]) + ' × ' + ol(boy[1]) + ' × ' + ol(boy[2]) + (br ? ' ' + br : '') + '</b> (en × derinlik × yükseklik)</span>' +
    '<span>' + (say.kati ? say.kati + ' katı · ' : '') + say.yuz + ' yüzey · ' + say.cizgi + ' çizgi</span>' + uyariYazisi(say) +
    '<span style="margin-left:auto">Döndür: sürükle · Kaydır: iki parmak / sağ tık · Yakınlaş: tekerlek' +
    (tur !== "dwg" ? '' : ' · DWG okuma: <a href="https://github.com/mlightcad/libredwg-web" target="_blank" rel="noopener" style="color:inherit">LibreDWG</a> (GPL-3.0)') + '</span>';

  /* --- Malzeme kütüphanesinden malzeme atama ---
     o.malzeme: {liste:[{id, ad, uretici, kod, kategori, renk:"#rrggbb", parlaklik, puruzluluk (0–100), olcek:{u,v}, yon, kucuk}],
                 atamalar:{katman: malzemeId | "-"}, dokuUrl:async m => ({renk, normal}), kaydet:async atamalar => …, kaydetmeNedeni,
                 otomatik?:katmanAdlari => ({katman:{id, neden}}), hatirla?:(katman, malzemeId) => …}
     Öncelik: bu çizimde seçilen malzeme > otomatik eşleşme (hatırlanan / ad / ürün kodu) > katman adından tahmin.
     "-": bu çizimde eşleştirme uygulanmaz, çizimdeki (tahmin edilen) malzeme kalır.
     Katmandaki tüm yüzeylere aynı malzeme uygulanır. Doku ölçeği: 1 = doku resmi 1 m × 1 m alanı kaplar.
     "Otomatik" seçilince katmanın ilk (katman adından tahmin edilen) malzemesine dönülür. Orijinal çizim dosyası değişmez. */
  const mk = o.malzeme || null, atama = {}, otoAtama = {}, dokuBellek = {}, malzemeBul = id => mk && id && id !== "-" ? mk.liste.find(x => x.id === id) : null;
  let secKatman = null, vurgulu = null, kaydetZaman = null;
  const katmanYuzey = ad => yuzeyler.filter(y => y.userData.katman === ad);
  const yazHtml = t => String(t == null ? "" : t).replace(/[&<>"']/g, c => ({"&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;"}[c]));
  const yukleyici = new THREE.TextureLoader(); yukleyici.setCrossOrigin("anonymous");
  const resimDoku = (url, renkli, yatay) => !url ? Promise.resolve(null) : new Promise(res => yukleyici.load(url, t => {
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    if(renkli) t.colorSpace = THREE.SRGBColorSpace;
    if(yatay){ t.center.set(.5, .5); t.rotation = Math.PI / 2; }   // damar yatay: doku 90° çevrilir
    res(t);
  }, undefined, () => res(null)));
  const malzemeDokulari = mal => dokuBellek[mal.id] || (dokuBellek[mal.id] = (async () => {
    let u = {}; try{ u = (mk.dokuUrl && await mk.dokuUrl(mal)) || {}; }catch(e){ u = {}; }
    const yatay = mal.yon === "Yatay";
    const [renk, normal] = await Promise.all([resimDoku(u.renk, true, yatay), resimDoku(u.normal, false, yatay)]);
    return {renk, normal};
  })());
  const vurgula = ad => {
    if(vurgulu) katmanYuzey(vurgulu).forEach(y => { const g = y.userData.gercek; if(g.emissive) g.emissive.setHex(0); });
    vurgulu = ad;
    if(ad) katmanYuzey(ad).forEach(y => { const g = y.userData.gercek; if(g.emissive) g.emissive.setHex(0x3a2a00); });
  };
  const kenarRengi = (ad, renk) => kenarlar.forEach(l => {
    if(l.userData.katman !== ad || l.userData.gercek === l.userData.cad) return;
    const m = l.userData.gercek; if(m.userData.ilkRenk === undefined) m.userData.ilkRenk = m.color.getHex();
    m.color.setHex(renk == null ? m.userData.ilkRenk : renk);
  });
  const malzemeUygula = async (ad, mal) => {
    const kn = katmanNesne[ad]; if(!kn) return;
    const yuz = katmanYuzey(ad), eskiVurgu = vurgulu === ad;
    if(eskiVurgu) vurgula(null);
    yuz.forEach(y => { if(!y.userData.ilk) y.userData.ilk = {gercek:y.userData.gercek, uv:y.geometry.getAttribute("uv") || null}; });
    if(kn.ilkSunumRenk === undefined) kn.ilkSunumRenk = kn.sunumRenk;
    const eski = kn.kmat; kn.kmat = null;
    if(!mal){
      yuz.forEach(y => { const i = y.userData.ilk; y.userData.gercek = i.gercek; if(i.uv) y.geometry.setAttribute("uv", i.uv); else y.geometry.deleteAttribute("uv"); if(sunum) y.material = i.gercek; });
      kenarRengi(ad, null); kn.sunumRenk = kn.ilkSunumRenk;
    } else {
      const renk = new THREE.Color(/^#[0-9a-f]{6}$/i.test(mal.renk || "") ? mal.renk : "#cccccc");
      const p = Math.min(1, Math.max(.03, (Number(mal.puruzluluk) || 0) / 100)), parl = Math.min(1, Math.max(0, (Number(mal.parlaklik) || 0) / 100));
      const mat = new THREE.MeshPhysicalMaterial({side:THREE.DoubleSide, flatShading:true, polygonOffset:true, polygonOffsetFactor:1, polygonOffsetUnits:1,
        color:renk, roughness:p, metalness:0, clearcoat:parl >= .3 ? Math.min(1, parl * 1.6) * (1 - p) : 0, clearcoatRoughness:Math.min(1, p * .6 + .05)});
      kn.kmat = mat;
      yuz.forEach(y => { y.userData.gercek = mat; if(sunum) y.material = mat; });
      kenarRengi(ad, renk.clone().multiplyScalar(.5).getHex()); kn.sunumRenk = renk.getHex();
      ciz();
      const d = await malzemeDokulari(mal);
      if(kn.kmat === mat && (d.renk || d.normal)){
        const ol = mal.olcek || {}, tekrar = olcekle([1000 * (Number(ol.u) || 1), 1000 * (Number(ol.v) || 1)]);
        yuz.forEach(y => y.geometry.setAttribute("uv", new THREE.BufferAttribute(kutuUV(y.geometry.getAttribute("position").array, tekrar), 2)));
        if(d.renk){ mat.map = d.renk; mat.color.setHex(0xffffff); }
        if(d.normal) mat.normalMap = d.normal;
        mat.needsUpdate = true;
      }
    }
    if(eski) eski.dispose();   // dokular önbellekte kalır (aynı malzeme başka katmanda da kullanılabilir)
    if(eskiVurgu) vurgula(ad);
    ciz();
  };
  const malzemePaneli = () => alan.querySelector(".cad-malzeme:not(.cad-rapor):not(.cad-proje):not(.cad-renderayar)");
  function malzemePaneliKapat(){ const p = malzemePaneli(); if(p){ p.remove(); vurgula(null); secKatman = null; const b = k.querySelector('[data-m="malzeme"]'); if(b) b.classList.remove("acik"); ciz(); } }
  const atamaKaydet = () => {
    const d = malzemePaneli() && malzemePaneli().querySelector(".cm-durum");
    if(!mk.kaydet){ if(d) d.textContent = mk.kaydetmeNedeni || "Kaydedilmez"; return; }
    clearTimeout(kaydetZaman); if(d) d.textContent = "Kaydediliyor…"; k.dataset.malzemeKayit = "bekliyor";
    kaydetZaman = setTimeout(async () => {
      try{ await mk.kaydet(Object.assign({}, atama)); const x = malzemePaneli(); if(x) x.querySelector(".cm-durum").textContent = "Kaydedildi"; k.dataset.malzemeKayit = "tamam"; }
      catch(e){ const x = malzemePaneli(); if(x) x.querySelector(".cm-durum").textContent = "Kaydedilemedi"; k.dataset.malzemeKayit = "hata"; }
    }, 400);
  };
  const renkKutusu = hex => '<i style="background:#' + Number(hex || 0).toString(16).padStart(6, "0") + '"></i>';
  const katmanlarHtml = () => Object.keys(katmanNesne).filter(ad => katmanYuzey(ad).length && katmanNesne[ad].g.visible).sort((a, b) => a.localeCompare(b, "tr")).map(ad => {
    const oto = atama[ad] === undefined && otoAtama[ad], mal = malzemeBul(atama[ad]) || (oto && malzemeBul(oto.id));
    const alt = mal ? mal.ad + (mal.uretici ? " · " + mal.uretici : "") + (oto ? " · " + oto.neden : "") : atama[ad] === "-" ? "Çizimdeki renk (eşleştirme kapalı)" :
      atama[ad] ? "Silinmiş malzeme (otomatik gösteriliyor)" : "Otomatik";
    return '<button class="cm-satir' + (ad === secKatman ? ' secili' : '') + '" data-ck="' + yazHtml(ad) + '">' + (mal && mal.kucuk ? '<img src="' + yazHtml(mal.kucuk) + '" alt="">' : renkKutusu(katmanNesne[ad].sunumRenk)) +
      '<span><b>' + yazHtml(ad) + '</b><small>' + yazHtml(alt) + '</small></span></button>';
  }).join("") || '<div class="cm-ipucu">Bu çizimde yüzeyi olan katman yok.</div>';
  const malzemeListeHtml = q => {
    const kel = String(q || "").toLocaleLowerCase("tr").split(/\s+/).filter(Boolean), kod = s => String(s || "").toLocaleLowerCase("tr").replace(/[\s\-_.\/]+/g, "");
    const l = mk.liste.filter(m => { const t = [m.ad, m.uretici, m.kod, m.kategori].join(" ").toLocaleLowerCase("tr"); return kel.every(w => t.indexOf(w) >= 0 || (kod(w) && kod(m.kod).indexOf(kod(w)) >= 0)); });
    const ozel = (cs, bas, alt, sec) => '<button class="cm-satir' + (sec ? ' secili' : '') + '" data-cs="' + cs + '"><i style="background:repeating-linear-gradient(45deg,#e7e5e4 0 4px,#fff 4px 8px)"></i><span><b>' + bas + '</b><small>' + alt + '</small></span></button>';
    return ozel("", "Otomatik", mk.otomatik ? "Hatırlanan eşleşme, yoksa katman adına göre" : "Çizimdeki katman adına göre", atama[secKatman] === undefined) +
      (mk.otomatik ? ozel("-", "Çizimdeki renk", "Bu çizimde eşleştirme uygulanmaz", atama[secKatman] === "-") : '') +
      l.slice(0, 300).map(m => '<button class="cm-satir' + (atama[secKatman] === m.id ? ' secili' : '') + '" data-cs="' + yazHtml(m.id) + '">' +
        (m.kucuk ? '<img src="' + yazHtml(m.kucuk) + '" alt="" loading="lazy">' : '<i style="background:' + yazHtml(m.renk) + '"></i>') +
        '<span><b>' + yazHtml(m.ad) + '</b><small>' + yazHtml([m.uretici, m.kod, m.kategori].filter(Boolean).join(" · ")) + '</small></span></button>').join("") +
      (l.length > 300 ? '<div class="cm-ipucu">İlk 300 malzeme gösteriliyor; aramayı daraltın.</div>' : '') +
      (!mk.liste.length ? '<div class="cm-ipucu">Malzeme kütüphanesi boş. Katalog → Malzeme kütüphanesi\'nden malzeme ekleyin.</div>' : !l.length ? '<div class="cm-ipucu">Bulunamadı.</div>' : '');
  };
  const katmanSec = ad => {
    const p = malzemePaneli(); if(!p || !katmanNesne[ad]) return;
    secKatman = ad; vurgula(ad); ciz();
    p.querySelector(".cm-katmanlar").innerHTML = katmanlarHtml();
    const s = p.querySelector(".cm-secici"); s.hidden = false;
    s.querySelector(".cm-baslik").textContent = "“" + ad + "” için malzeme seçin";
    s.querySelector(".cm-liste").innerHTML = malzemeListeHtml(s.querySelector('input[type="search"]').value);
    const sec = p.querySelector('.cm-katmanlar .secili'); if(sec && sec.scrollIntoView) sec.scrollIntoView({block:"nearest"});
  };
  const malzemePaneliAc = () => {
    if(!sunum) k.querySelector('[data-m="sunum"]').click();
    const kp = alan.querySelector(".cad-katman"); if(kp){ kp.remove(); k.querySelector('[data-m="katman"]').classList.remove("acik"); }
    k.querySelector('[data-m="malzeme"]').classList.add("acik");
    const p = document.createElement("div"); p.className = "cad-malzeme";
    p.innerHTML = '<div class="cm-ust"><b>Malzeme ata</b><span class="cm-durum">' + yazHtml(mk.kaydet ? "" : mk.kaydetmeNedeni || "") + '</span><button data-cm="kapat" aria-label="Kapat">✕</button></div>' +
      '<div class="cm-ipucu">Modelde bir parçaya dokunun veya listeden katman seçin; malzeme o katmanın tüm parçalarına uygulanır.</div>' +
      '<div class="cm-katmanlar">' + katmanlarHtml() + '</div>' +
      '<div class="cm-secici" hidden><div class="cm-baslik"></div>' +
      (mk.hatirla ? '<label class="cm-hatirla"><input type="checkbox" checked> Seçimi hatırla: bu adlı katmana yeni çizimlerde otomatik uygula</label>' : '') +
      '<input type="search" placeholder="Ad, marka, ürün kodu ara…"><div class="cm-liste"></div></div>';
    p.addEventListener("click", e => {
      const b = e.target.closest("button"); if(!b) return;
      e.stopPropagation();
      if(b.getAttribute("data-cm") === "kapat") return malzemePaneliKapat();
      if(b.hasAttribute("data-ck")) return katmanSec(b.getAttribute("data-ck"));
      if(b.hasAttribute("data-cs") && secKatman){
        const ad = secKatman, hk = p.querySelector(".cm-hatirla input");
        malzemeSec(ad, b.getAttribute("data-cs"), !!(hk && hk.checked)).then(() => katmanSec(ad));
      }
    });
    p.querySelector('input[type="search"]').addEventListener("input", e => { p.querySelector(".cm-liste").innerHTML = malzemeListeHtml(e.target.value); });
    alan.appendChild(p);
  };
  if(mk){
    // Kayıtlı seçimler: katman hâlâ varsa ve malzeme kütüphanede duruyorsa uygulanır
    Object.entries(mk.atamalar || {}).forEach(([ad, id]) => { atama[ad] = id; const mal = malzemeBul(id); if(mal && katmanNesne[ad]) malzemeUygula(ad, mal); });
    // Bu çizimde seçim yapılmamış katmanlara otomatik eşleşme (hatırlanan kural, ADeko adı veya ürün kodu)
    const n = otomatikUygula(Object.keys(katmanNesne).filter(ad => atama[ad] === undefined && katmanYuzey(ad).length));
    if(n){ k.dataset.otomatik = n; const sp = document.createElement("span"); sp.className = "cad-oto";
      sp.textContent = n + " katmana kayıtlı eşleşmelerle malzeme uygulandı (değiştirmek için “Malzeme”)"; bilgi.insertBefore(sp, bilgi.lastElementChild); }
    // Modelde dokunulan parçanın katmanı seçilir (sürüklemede değil)
    const isin = new THREE.Raycaster(); let bas = null;
    renderer.domElement.addEventListener("pointerdown", e => { bas = [e.clientX, e.clientY]; });
    renderer.domElement.addEventListener("pointerup", e => {
      if(!bas || !malzemePaneli() || renderSurdu || Math.hypot(e.clientX - bas[0], e.clientY - bas[1]) > 6) return;
      const r = renderer.domElement.getBoundingClientRect();
      isin.setFromCamera(new THREE.Vector2((e.clientX - r.left) / r.width * 2 - 1, -(e.clientY - r.top) / r.height * 2 + 1), kamera);
      const hedefler = yuzeyler.filter(y => y.visible && y.parent && y.parent.visible), v = isin.intersectObjects(hedefler, false)[0];
      if(v) katmanSec(v.object.userData.katman);
    });
  }
  // Katmanlara otomatik eşleşme uygular; uygulanan katman sayısını döndürür
  function otomatikUygula(adlar){
    if(!mk || !mk.otomatik || !adlar.length) return 0;
    let r = {}; try{ r = mk.otomatik(adlar) || {}; }catch(e){ r = {}; }
    let n = 0;
    adlar.forEach(ad => { const x = r[ad], mal = x && malzemeBul(x.id);
      if(mal && katmanNesne[ad]){ otoAtama[ad] = {id:x.id, neden:x.neden || "Otomatik eşleşme"}; malzemeUygula(ad, mal); n++; } else delete otoAtama[ad]; });
    return n;
  }
  // Katmana seçim: id = malzeme, "" = otomatik, "-" = çizimdeki renk. hatirla: kural olarak sakla (yeni çizimlerde uygulanır)
  async function malzemeSec(ad, id, hatirla){
    const mal = malzemeBul(id);
    if(mal){ atama[ad] = id; delete otoAtama[ad]; await malzemeUygula(ad, mal); if(hatirla && mk.hatirla){ try{ await mk.hatirla(ad, id); }catch(e){} } }
    else if(id === "-"){ atama[ad] = "-"; delete otoAtama[ad]; await malzemeUygula(ad, null); }
    else { delete atama[ad]; if(!otomatikUygula([ad])) await malzemeUygula(ad, null); }
    atamaKaydet();
  }
  // Testler ve uygulama için: katmana malzeme ata (id: malzeme, "" otomatik, "-" çizimdeki renk)
  k.malzemeAta = (ad, id, hatirla) => mk ? malzemeSec(ad, id || "", hatirla) : Promise.resolve();
  k.katmanMalzemesi = ad => { const y = katmanYuzey(ad)[0]; return y ? y.userData.gercek : null; };
  k.katmanYuzeyleri = ad => katmanYuzey(ad);

  const blobIsle = async (blob, ne, b, ek) => {
    if(!blob) return;
    if(ne === "indir"){ const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = (o.ad || "cizim").replace(/\.\w+$/, "") + (ek || "") + ".jpg"; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000); }
    else { b.disabled = true; try{ await o.kaydet(blob); } finally { b.disabled = false; } }
  };

  /* --- Render al ---
     1) Işın izleme (three-gpu-pathtracer): ışık yüzeylerden seker (dolaylı aydınlatma), alan ışığı yumuşak gölge verir,
        lake / tezgah / cam gerçek yansıma yapar. ADeko gibi programların render motorlarının yaptığı iş budur.
     2) Desteklenmezse (eski telefon, yükleme hatası): ışık ve piksel kaydırılarak çok kare toplanan hızlı render. */
  let renderSurdu = false;
  /* --- Render ---
     Ayarlar (kalite, boyut, arka plan, firma imzası) render öncesi panelde seçilir; kamera görünümleri projeyle kaydedilir ve topluca render alınabilir.
     o.render: testler / API için doğrudan ayar (panel açılmaz; ayarSor:true ise açılır). */
  const RENDER_KALITE = {taslak:{ad:"Taslak", not:"~1 dk", ornek:[60, 100], sure:[40, 50], adim:[16, 24], enUzun:[1000, 1600]},
    standart:{ad:"Standart", not:"~2–3 dk"}, yuksek:{ad:"Yüksek", not:"~5–8 dk", ornek:[300, 1000], sure:[240, 480], adim:[48, 128]}};
  const RENDER_BOYUT = {ekran:{ad:"Ekran oranı"}, "16:9":{ad:"16:9 Full HD (1920 × 1080)", W:1920, H:1080}, "4:3":{ad:"4:3 (1600 × 1200)", W:1600, H:1200},
    "1:1":{ad:"Kare (1440 × 1440)", W:1440, H:1440}, "4:5":{ad:"Dikey 4:5 (1440 × 1800)", W:1440, H:1800}, a4:{ad:"A4 yatay (2339 × 1654)", W:2339, H:1654}};
  // Not: ışın izleyici tam beyaz (0xffffff) arka planı güncellemiyor (varsayılan beyaz→siyah geçiş kalıyor); bu yüzden 0xfefefe
  const RENDER_ARKA = {studyo:{ad:"Stüdyo (açık gri)", bg:0xf1efeb, zemin:0xe6e3de}, beyaz:{ad:"Beyaz", bg:0xfefefe, zemin:0xf8f8f8}, sicak:{ad:"Sıcak bej", bg:0xeee5d8, zemin:0xe3d7c5}};
  const ayarOku = () => { try{ return Object.assign({kalite:"standart", boyut:"ekran", arka:"studyo", imza:!!o.sunum}, JSON.parse(localStorage.getItem("cadRenderAyar") || "{}")); }catch(e){ return {kalite:"standart", boyut:"ekran", arka:"studyo", imza:!!o.sunum}; } };
  const ayarYaz = a => { try{ localStorage.setItem("cadRenderAyar", JSON.stringify(a)); }catch(e){} };
  // Ayardan işleyicinin okuduğu değerler (ra): örnek sayısı, süre, boyut, arka plan
  const raYap = (ayar, telefon) => {
    const q = RENDER_KALITE[ayar.kalite] || {}, b = RENDER_BOYUT[ayar.boyut] || {}, ra = {}, sec = v => v && v[telefon ? 0 : 1];
    if(q.ornek){ ra.ornek = sec(q.ornek); ra.sure = sec(q.sure); ra.adim = sec(q.adim); if(q.enUzun) ra.enUzun = sec(q.enUzun); }
    if(b.W){ const c = (telefon ? Math.min(1, 1600 / Math.max(b.W, b.H)) : 1) * ((o.render && o.render.boyutCarpan) || 1); ra.W = Math.round(b.W * c); ra.H = Math.round(b.H * c); }
    ra.arka = RENDER_ARKA[ayar.arka] || RENDER_ARKA.studyo;
    return Object.assign(ra, o.render || {});
  };
  const resimYukle = src => new Promise((tamam, hata) => { const i = new Image(); i.onload = () => tamam(i); i.onerror = hata; i.src = src; });
  // Firma imzası: alt bantta logo / firma adı, telefon; sağda proje adı ve tarih
  const imzala = async blob => {
    const S = o.sunum || {}, img = await createImageBitmap(blob), c = document.createElement("canvas"); c.width = img.width; c.height = img.height;
    const g = c.getContext("2d"); g.drawImage(img, 0, 0);
    const bant = Math.round(Math.max(44, c.height * .07)), ust = c.height - bant;
    g.fillStyle = "rgba(255,255,255,.88)"; g.fillRect(0, ust, c.width, bant);
    const pay = bant * .45, yazi = "px system-ui, -apple-system, Segoe UI, sans-serif"; g.textBaseline = "middle"; g.fillStyle = "#1c1917";
    let logo = null; if(S.logo){ try{ logo = await resimYukle(S.logo); }catch(e){ logo = null; } }
    // Logo ve yazılar dar resimde sığacak kadar küçültülür; yine sığmazsa sağdaki proje adı / tarih bırakılır
    const sol = [logo ? "" : S.firma, S.telefon, S.web].filter(Boolean).join(" · "), sag = [S.baslik, new Date().toLocaleDateString("tr-TR")].filter(Boolean).join(" · ");
    let olc = 1, lw = 0, lh = 0, solG = 0, sagG = 0;
    for(; olc > .4; olc -= .1){
      lh = bant * .56 * olc; lw = logo ? logo.width * lh / logo.height : 0;
      g.font = "600 " + Math.round(bant * .27 * olc) + yazi; solG = sol ? g.measureText(sol).width : 0;
      g.font = Math.round(bant * .25 * olc) + yazi; sagG = sag ? g.measureText(sag).width : 0;
      if(pay * 2 + lw + (lw && solG ? bant * .35 : 0) + solG + (sagG ? bant * .6 + sagG : 0) <= c.width) break;
    }
    let x = pay;
    if(logo){ g.drawImage(logo, x, ust + (bant - lh) / 2, lw, lh); x += lw + bant * .35; }
    g.font = "600 " + Math.round(bant * .27 * olc) + yazi; if(sol) g.fillText(sol, x, ust + bant / 2);
    x += solG + bant * .6;
    g.textAlign = "right"; g.font = Math.round(bant * .25 * olc) + yazi;
    if(sag && x + sagG <= c.width - pay + 1) g.fillText(sag, c.width - pay, ust + bant / 2);
    img.close && img.close();
    return new Promise(r => c.toBlob(r, "image/jpeg", .93));
  };
  // Tek render: ışın izleme, olmazsa hızlı render. Kamera o anki görünümdür.
  const renderCek = async (ayar, ilerle, bitirD, durum) => {
    const w0 = alan.clientWidth, h0 = alan.clientHeight, oran0 = renderer.getPixelRatio();
    const telefon = Math.min(screen.width, screen.height) < 700, ra = raYap(ayar, telefon);
    let blob = null;
    kontrol.enabled = false;
    try{
      let pt = null;
      if(ra.yontem !== "hizli"){ try{ pt = await import("three-gpu-pathtracer"); }catch(e){ console.warn("Işın izleme yüklenemedi", e); } }
      if(kapandi) return null;
      if(pt && renderer.capabilities.isWebGL2){
        try{ blob = await isinIzle(pt, {telefon, ra, w0, h0, ilerle, bitirD, durum}); if(blob) k.dataset.render = "isin"; }catch(e){ console.warn("Işın izleme başarısız, hızlı render", e); blob = null; }
      }
      if(!blob && !kapandi){ bitirD.style.display = "none"; blob = await hizliRender({telefon, ra, w0, h0, ilerle}); if(blob) k.dataset.render = "hizli"; }
    } finally {
      if(!kapandi){ renderer.setPixelRatio(oran0); renderer.setSize(w0, h0, false); kompozit.setPixelRatio(oran0); kompozit.setSize(w0, h0); kamera.aspect = w0 / h0; kamera.updateProjectionMatrix();
        kontrol.enabled = true; ciz(); }
    }
    if(blob && ayar.imza && o.sunum && !kapandi){ try{ blob = await imzala(blob); }catch(e){ console.warn("İmza eklenemedi", e); } }
    return blob;
  };
  const renderPenceresi = () => {
    const pencere = document.createElement("div"); pencere.className = "cad-render";
    pencere.innerHTML = '<div class="cad-ilerleme"><span class="y">Render motoru yükleniyor…</span><i><b></b></i></div><div class="sira"><button data-r="bitir" style="display:none">Bitir</button><button data-r="iptal" style="display:none">Durdur</button></div>';
    alan.appendChild(pencere);
    const yazi = pencere.querySelector(".y"), cubuk = pencere.querySelector("i b");
    return {pencere, bitirD:pencere.querySelector('[data-r="bitir"]'), iptalD:pencere.querySelector('[data-r="iptal"]'),
      ilerle:(t, p) => { yazi.textContent = t; cubuk.style.width = Math.min(100, Math.round(p * 100)) + "%"; }};
  };
  const renderAl = async (ayar) => {
    if(renderSurdu) return; renderSurdu = true; malzemePaneliKapat(); renderAyarKapat();
    ayar = ayar || ayarOku();
    const {pencere, bitirD, ilerle} = renderPenceresi();
    const durum = {bitir:false}; bitirD.onclick = () => { durum.bitir = true; bitirD.disabled = true; };
    let blob = null, hata = null;
    try{ blob = await renderCek(ayar, ilerle, bitirD, durum); }catch(e){ hata = e; }
    finally{ renderSurdu = false; }
    if(kapandi) return;
    if(!blob){
      pencere.innerHTML = '<div class="cad-ilerleme">Render alınamadı' + (/memory|context/i.test(String(hata && hata.message)) ? ': cihazın belleği yetmedi' : '') + '.</div><div class="sira"><button data-r="kapat">Kapat</button></div>';
      pencere.querySelector("[data-r]").onclick = () => pencere.remove(); return;
    }
    const url = URL.createObjectURL(blob);
    pencere.innerHTML = '<img alt="Render"><div class="sira"><button data-r="indir">İndir</button>' + (o.kaydet ? '<button data-r="kaydet"></button>' : '') + '<button data-r="kapat">Kapat</button></div>';
    pencere.querySelector("img").src = url;
    if(o.kaydet) pencere.querySelector('[data-r="kaydet"]').textContent = o.kaydetYazi || "Görüntüyü kaydet";
    pencere.addEventListener("click", e => { const b = e.target.closest("[data-r]"); if(!b) return; const ne = b.getAttribute("data-r");
      if(ne === "kapat"){ URL.revokeObjectURL(url); pencere.remove(); } else blobIsle(blob, ne, b, "-render"); });
  };
  // Toplu render: seçili kamera görünümleri sırayla; istenirse her biri projeye eklenir
  const topluRender = async (ayar, liste, ekle) => {
    if(renderSurdu || !liste.length) return; renderSurdu = true; malzemePaneliKapat(); renderAyarKapat();
    const {pencere, bitirD, iptalD, ilerle} = renderPenceresi(), sonuclar = [];
    const durum = {bitir:false, iptal:false};
    bitirD.onclick = () => { durum.bitir = true; bitirD.disabled = true; };
    iptalD.style.display = ""; iptalD.onclick = () => { durum.iptal = true; durum.bitir = true; iptalD.disabled = true; };
    const kamera0 = {konum:kamera.position.toArray(), hedef:kontrol.target.toArray()};
    try{
      for(let i = 0; i < liste.length && !durum.iptal && !kapandi; i++){
        const v = liste[i]; kameraKoy(v); durum.bitir = false; bitirD.disabled = false;
        const blob = await renderCek(ayar, (t, p) => ilerle((i + 1) + " / " + liste.length + " · " + v.ad + " — " + t, (i + p) / liste.length), bitirD, durum);
        if(!blob) continue;
        let eklendi = false;
        if(ekle && o.kaydet){ try{ await o.kaydet(blob, {ad:v.ad}); eklendi = true; }catch(e){ console.warn(e); } }
        sonuclar.push({ad:v.ad, blob, url:URL.createObjectURL(blob), eklendi});
      }
    } finally { renderSurdu = false; if(!kapandi){ kameraKoy(kamera0); } }
    if(kapandi) return;
    k.dataset.topluRender = String(sonuclar.length);
    pencere.innerHTML = '<div class="cad-ilerleme">' + sonuclar.length + ' render hazır' + (ekle && o.kaydet ? ' · ' + sonuclar.filter(x => x.eklendi).length + ' tanesi projeye eklendi' : '') + '</div>' +
      '<div class="cad-toplu">' + sonuclar.map((x, i) => '<figure><img src="' + x.url + '" alt=""><figcaption>' + yazHtml(x.ad) + '</figcaption><button data-r="indir" data-i="' + i + '">İndir</button></figure>').join("") + '</div>' +
      '<div class="sira"><button data-r="kapat">Kapat</button></div>';
    pencere.addEventListener("click", e => { const b = e.target.closest("[data-r]"); if(!b) return;
      if(b.getAttribute("data-r") === "kapat"){ sonuclar.forEach(x => URL.revokeObjectURL(x.url)); pencere.remove(); }
      else { const x = sonuclar[Number(b.getAttribute("data-i"))]; if(x){ blobIsle(x.blob, "indir", b, "-" + x.ad.replace(/[^\wçğıöşüÇĞİÖŞÜ-]+/g, "_")); } } });
  };

  /* --- Kamera görünümleri (projeyle kaydedilir) --- */
  const kameraKoy = v => { kamera.position.fromArray(v.konum); kontrol.target.fromArray(v.hedef); kamera.up.set(0, 0, 1); kontrol.update(); k.querySelectorAll("[data-g]").forEach(x => x.classList.remove("acik")); ciz(); };
  let gecisKare = 0;
  const kameraGecis = (v, ms = 900) => new Promise(res => {
    cancelAnimationFrame(gecisKare);
    const p0 = kamera.position.clone(), t0 = kontrol.target.clone(), p1 = new THREE.Vector3().fromArray(v.konum), t1 = new THREE.Vector3().fromArray(v.hedef), bas = performance.now();
    const adim = () => { const x = Math.min(1, (performance.now() - bas) / ms), e = x < .5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2;
      kamera.position.lerpVectors(p0, p1, e); kontrol.target.lerpVectors(t0, t1, e); kontrol.update(); ciz();
      if(x < 1 && !kapandi) gecisKare = requestAnimationFrame(adim); else res(); };
    adim();
  });
  const simdikiGorunum = ad => ({ad, konum:yuvarla(kamera.position.toArray()), hedef:yuvarla(kontrol.target.toArray())});

  /* --- Render ayar paneli --- */
  const renderAyarKapat = () => { const p = alan.querySelector(".cad-renderayar"); if(p){ p.remove(); k.querySelector('[data-m="render"]').classList.remove("acik"); } };
  const renderAyarAc = () => {
    malzemePaneliKapat(); raporKapat(); projeKapat();
    const kp = alan.querySelector(".cad-katman"); if(kp){ kp.remove(); k.querySelector('[data-m="katman"]').classList.remove("acik"); }
    k.querySelector('[data-m="render"]').classList.add("acik");
    const a = ayarOku(), p = document.createElement("div"); p.className = "cad-malzeme cad-renderayar";
    const secim = (ad, l, v) => '<select data-ra="' + ad + '">' + Object.entries(l).map(([k_, x]) => '<option value="' + k_ + '"' + (k_ === v ? ' selected' : '') + '>' + yazHtml(x.ad + (x.not ? " (" + x.not + ")" : "")) + '</option>').join("") + '</select>';
    const ciz_ = () => {
      p.innerHTML = '<div class="cm-ust"><b>Render</b><button data-ra="kapat" aria-label="Kapat">✕</button></div><div class="cr-govde">' +
        '<label class="ra-satir"><span>Kalite</span>' + secim("kalite", RENDER_KALITE, a.kalite) + '</label>' +
        '<label class="ra-satir"><span>Boyut</span>' + secim("boyut", RENDER_BOYUT, a.boyut) + '</label>' +
        '<label class="ra-satir"><span>Arka plan</span>' + secim("arka", RENDER_ARKA, a.arka) + '</label>' +
        (o.sunum ? '<label class="ra-isaret"><input type="checkbox" data-ra="imza"' + (a.imza ? ' checked' : '') + '> Alt banda logo, telefon, proje adı ve tarih ekle</label>' : '') +
        '<div class="cr-sec"><button data-ra="tek" class="cp-ana">Bu görünümü render al</button></div>' +
        '<div class="cr-baslik">Kamera görünümleri (' + gorunumler.length + ')</div>' +
        '<div class="cm-ipucu">Müşteriye göstermek istediğiniz açıları kaydedin; hepsini tek seferde render alabilir, Sunum modunda aralarında geçebilirsiniz.' + (pj && pj.kaydet ? ' Projeyle birlikte saklanır.' : pj ? '' : ' Bu dosyada kalıcı saklanmaz.') + '</div>' +
        gorunumler.map((v, i) => '<div class="ra-gorunum"><input type="checkbox" data-rg="' + i + '" checked><button data-ra="git" data-i="' + i + '">' + yazHtml(v.ad) + '</button><button data-ra="sil" data-i="' + i + '" aria-label="Sil">✕</button></div>').join("") +
        '<div class="ra-ekle"><input type="text" data-ra="ad" placeholder="Görünüm adı (ör. Ön cephe)" value="Görünüm ' + (gorunumler.length + 1) + '"><button data-ra="ekle">Şu anki açıyı ekle</button></div>' +
        (gorunumler.length ? (o.kaydet ? '<label class="ra-isaret"><input type="checkbox" data-ra="projeyeEkle" checked> Her render\'ı ' + yazHtml((o.kaydetYazi || "projeye ekle").replace(/ olarak ekle$/, "").toLocaleLowerCase("tr")) + ' olarak ekle</label>' : '') +
          '<div class="cr-sec"><button data-ra="toplu">Seçili görünümleri render al</button></div>' : '') + '</div>';
    };
    ciz_();
    p.addEventListener("change", e => { const n = e.target.getAttribute("data-ra"); if(n === "kalite" || n === "boyut" || n === "arka"){ a[n] = e.target.value; ayarYaz(a); } else if(n === "imza"){ a.imza = e.target.checked; ayarYaz(a); } });
    p.addEventListener("click", e => {
      const b = e.target.closest("button"); if(!b) return; e.stopPropagation();
      const c = b.getAttribute("data-ra"), i = Number(b.getAttribute("data-i"));
      if(c === "kapat") renderAyarKapat();
      else if(c === "tek") renderAl(Object.assign({}, a));
      else if(c === "git") kameraGecis(gorunumler[i], 600);
      else if(c === "sil"){ gorunumler.splice(i, 1); gorunumKaydet(); ciz_(); }
      else if(c === "ekle"){ const ad = (p.querySelector('[data-ra="ad"]').value || "").trim().slice(0, 60) || "Görünüm " + (gorunumler.length + 1); gorunumler.push(simdikiGorunum(ad)); gorunumKaydet(); ciz_(); }
      else if(c === "toplu"){
        const l = gorunumler.filter((v, j) => { const x = p.querySelector('[data-rg="' + j + '"]'); return !x || x.checked; });
        const ek = p.querySelector('[data-ra="projeyeEkle"]');
        topluRender(Object.assign({}, a), l, !!(ek && ek.checked));
      }
    });
    alan.appendChild(p);
  };
  const boyutAyarla = (W, H) => { renderer.setPixelRatio(1); renderer.setSize(W, H, false); };
  const kareBekle = () => new Promise(res => requestAnimationFrame(res));

  // Stüdyo ortam ışığı (HDR): üstte aydınlık tavan, ufukta açık ton, altta sıcak koyu zemin yansıması ve iki büyük softbox.
  // Ortam y-yukarı tanımlanır, sahne z-yukarı: ortam x ekseninde 90° çevrilir (dünya (x,y,z) → ortam (x,z,-y)).
  const studyoOrtami = pt => {
    const t = new pt.ProceduralEquirectTexture(512, 256), v = new THREE.Vector3();
    const kutu = (w, guc, boyut) => { const d = new THREE.Vector3(w[0], w[2], -w[1]).normalize(); return {d, guc, cos:Math.cos(boyut)}; };
    const kutular = [kutu([-0.55, -1, 1.35], 3, .3), kutu([1, -0.6, 0.9], 1.2, .38), kutu([0.2, 0.9, 1.4], .8, .45)];
    t.generationCallback = (polar, uv, coord, renk) => {
      v.setFromSpherical(polar); const y = v.y;
      if(y >= 0){ const k = Math.pow(y, .6); renk.setRGB(.95 + .25 * k, .94 + .25 * k, .92 + .26 * k); }
      else { const k = Math.min(1, -y * 3); renk.setRGB(.62 - .3 * k, .58 - .28 * k, .53 - .26 * k); }
      for(const s of kutular){ const c = v.dot(s.d); if(c > s.cos){ const yumus = Math.min(1, (c - s.cos) / (1 - s.cos) * 4); renk.r += s.guc * yumus; renk.g += s.guc * yumus * .97; renk.b += s.guc * yumus * .92; } }
    };
    t.update(); return t;
  };

  const isinIzle = async (pt, {telefon, ra, w0, h0, ilerle, bitirD, durum}) => {
    const enUzun = ra.enUzun || (telefon ? 1400 : 2200), kat = Math.min(enUzun / Math.max(w0, h0), 3), W = ra.W || Math.round(w0 * kat), H = ra.H || Math.round(h0 * kat);
    const arka = ra.arka || {bg:0xf1efeb, zemin:0xe6e3de};
    const HEDEF = ra.ornek || (telefon ? 160 : 400), SURE = (ra.sure || (telefon ? 120 : 180)) * 1000;
    // Işın izleyicinin hassasiyeti için model ~3 birimlik ölçeğe getirilir (çizimler mm cinsinden binlerce birim)
    const s = 3 / kosegen, ptSahne = new THREE.Scene(), kok = new THREE.Group(); kok.scale.setScalar(s); ptSahne.add(kok);
    const gruplar = Object.values(katmanNesne).map(x => x.g), gizli = kenarlar.concat(cizgiler).filter(l => l.visible);
    const geriAl = [], cop = [];
    gruplar.forEach(g => kok.add(g)); gizli.forEach(l => { l.visible = false; });
    geriAl.push(() => { gruplar.forEach(g => sahne.add(g)); gizli.forEach(l => { l.visible = true; }); });
    // Cam: ışın izlemede gerçek geçirgenlik (kırılma ve yansıma)
    yuzeyler.forEach(m => { const g = m.userData.gercek; if(g.transparent && g.opacity < 1){ const eski = [g.transmission, g.opacity, g.transparent];
      g.transmission = 1; g.opacity = 1; g.transparent = false; g.ior = 1.5; geriAl.push(() => { [g.transmission, g.opacity, g.transparent] = eski; }); } });
    const zeminZ = (omin[2] - mrk[2]) * s;
    if(!zeminVar){ const z = new THREE.Mesh(new THREE.PlaneGeometry(60, 60), new THREE.MeshStandardMaterial({color:arka.zemin, roughness:.75})); z.position.z = zeminZ - .0004; ptSahne.add(z); cop.push(z.geometry, z.material); }
    const ortamT = studyoOrtami(pt); cop.push(ortamT);
    ptSahne.environment = ortamT; ptSahne.environmentIntensity = .6; ptSahne.environmentRotation.set(Math.PI / 2, 0, 0);
    ptSahne.background = new THREE.Color(arka.bg);
    // Ana ışık: büyük, yumuşak alan ışığı (softbox) — önden-soldan-yukarıdan
    const anahtar = new THREE.RectAreaLight(0xfff1df, 6.5, 2.2, 1.5);
    anahtar.position.copy(anaYon).multiplyScalar(5.5); anahtar.lookAt(0, 0, 0); ptSahne.add(anahtar);
    const kam = kamera.clone(); kam.position.multiplyScalar(s); kam.near = Math.max(1e-4, kamera.near * s); kam.far = kamera.far * s;
    kam.aspect = W / H; kam.updateProjectionMatrix(); kam.lookAt(kontrol.target.clone().multiplyScalar(s)); kam.up.set(0, 0, 1); kam.lookAt(kontrol.target.clone().multiplyScalar(s));
    boyutAyarla(W, H);
    const iz = new pt.WebGLPathTracer(renderer);
    try{
      iz.bounces = 6; iz.transmissiveBounces = 6; iz.filterGlossyFactor = .5; iz.minSamples = 1; iz.renderDelay = 0; iz.fadeDuration = 0;
      iz.rasterizeScene = false; iz.dynamicLowRes = false; iz.multipleImportanceSampling = true; iz.tiles.set(telefon ? 3 : 2, telefon ? 3 : 2);
      ilerle("Sahne hazırlanıyor…", 0); await kareBekle(); await kareBekle();
      iz.setScene(ptSahne, kam);
      if(kapandi) return null;
      bitirD.style.display = "";
      const bas = performance.now(); let adim = 1, son = bas;
      while(iz.samples < HEDEF && !durum.bitir && !kapandi){
        for(let i = 0; i < adim; i++) iz.renderSample();
        await kareBekle(); if(kapandi) return null;
        const simdi = performance.now(), sure = simdi - son; son = simdi;
        if(!iz.isCompiling){ if(sure < 45) adim = Math.min(adim + 1, 16); else if(sure > 90 && adim > 1) adim--; }
        const gecen = simdi - bas;
        ilerle(iz.isCompiling ? "Render motoru derleniyor…" : "Render alınıyor… " + Math.floor(iz.samples) + " / " + HEDEF + " örnek · " + Math.round(gecen / 1000) + " sn", iz.samples / HEDEF);
        if(gecen > SURE && iz.samples >= 16) break;
        if(gecen > 60000 && iz.samples < 1) throw new Error("Işın izleme başlamadı");
      }
      if(iz.samples < 1) throw new Error("Örnek alınamadı");
      iz.renderSample();
      // Az örnekle bitirilirse kalan karıncalanmayı kenarları koruyan hafif bir filtreyle temizle (çok örnekte doku ayrıntısı korunsun)
      if(iz.samples < 200){
        const g = Math.max(0, 1 - iz.samples / 200), dq = new FullScreenQuad(new pt.DenoiseMaterial({premultipliedAlpha:renderer.getContextAttributes().premultipliedAlpha})), u = dq.material.uniforms;
        u.map.value = iz.target.texture; u.sigma.value = 2 + 4 * g; u.threshold.value = .02 + .08 * g; u.kSigma.value = 1;
        renderer.setRenderTarget(null); dq.render(renderer); dq.dispose(); dq.material.dispose();
      }
      return await new Promise(res => renderer.domElement.toBlob(res, "image/jpeg", .93));
    } finally {
      iz.dispose(); geriAl.forEach(f => f()); cop.forEach(x => x.dispose());
    }
  };

  // Hızlı render: yüksek çözünürlükte, ışık ve piksel kaydırılarak çok kare üst üste toplanır (yumuşak gölge, pürüzsüz kenar).
  const hizliRender = async ({telefon, ra, w0, h0, ilerle}) => {
    const enUzun = ra.enUzun || (telefon ? 2000 : 3000);
    const kat = Math.min(enUzun / Math.max(w0, h0), 3), W = ra.W || Math.round(w0 * kat), H = ra.H || Math.round(h0 * kat), ADIM = ra.adim || (telefon ? 32 : 64);
    const arkaRenk = sahne.background.getHex();
    const hedefler = [0, 1].map(() => new THREE.WebGLRenderTarget(W, H, {type:THREE.HalfFloatType}));
    const karis = new FullScreenQuad(new THREE.ShaderMaterial({uniforms:{yeni:{value:null}, eski:{value:null}, w:{value:1}},
      vertexShader:"varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
      fragmentShader:"uniform sampler2D yeni, eski; uniform float w; varying vec2 vUv; void main(){ gl_FragColor = mix(texture2D(eski, vUv), texture2D(yeni, vUv), w); }", depthTest:false, depthWrite:false}));
    const eskiHarita = ana.shadow.mapSize.x;
    try{
      renderer.setPixelRatio(1); renderer.setSize(W, H, false); kompozit.setPixelRatio(1); kompozit.setSize(W, H);
      kamera.aspect = W / H; kamera.updateProjectionMatrix(); if(ra.arka) sahne.background.set(ra.arka.bg);
      ana.shadow.mapSize.set(4096, 4096); if(ana.shadow.map){ ana.shadow.map.dispose(); ana.shadow.map = null; }
      gtao.updateGtaoMaterial({samples:24});
      cikis.enabled = false; kompozit.renderToScreen = false;
      const u1 = new THREE.Vector3(), u2 = new THREE.Vector3(); u1.crossVectors(anaYon, new THREE.Vector3(0, 0, 1)).normalize(); u2.crossVectors(anaYon, u1).normalize();
      const r = rastgele(97), hal = (n, b) => { let f = 1, t = 0; while(n > 0){ f /= b; t += f * (n % b); n = Math.floor(n / b); } return t; };
      for(let i = 0; i < ADIM; i++){
        kamera.setViewOffset(W, H, hal(i + 1, 2) - .5, hal(i + 1, 3) - .5, W, H);
        const aci = r() * Math.PI * 2, yr = Math.sqrt(r()) * kosegen * .12;
        ana.position.copy(anaYon).multiplyScalar(anaUzak).addScaledVector(u1, Math.cos(aci) * yr).addScaledVector(u2, Math.sin(aci) * yr);
        kompozit.render();
        const [oku, yaz] = i % 2 ? hedefler : [hedefler[1], hedefler[0]];
        karis.material.uniforms.yeni.value = kompozit.readBuffer.texture; karis.material.uniforms.eski.value = oku.texture; karis.material.uniforms.w.value = 1 / (i + 1);
        renderer.setRenderTarget(yaz); karis.render(renderer); renderer.setRenderTarget(null);
        if(i % 4 === 3 || i === ADIM - 1){ ilerle("Render alınıyor… %" + Math.round((i + 1) / ADIM * 100), (i + 1) / ADIM); await kareBekle(); if(kapandi) return null; }
      }
      cikis.enabled = true; cikis.renderToScreen = true; cikis.render(renderer, null, hedefler[(ADIM - 1) % 2 ? 1 : 0]);
      return await new Promise(res => renderer.domElement.toBlob(res, "image/jpeg", .93));
    } finally {
      hedefler.forEach(x => x.dispose()); karis.dispose(); karis.material.dispose();
      kamera.clearViewOffset(); ana.position.copy(anaYon).multiplyScalar(anaUzak);
      ana.shadow.mapSize.set(eskiHarita, eskiHarita); if(ana.shadow.map){ ana.shadow.map.dispose(); ana.shadow.map = null; }
      gtao.updateGtaoMaterial({samples:16}); kompozit.renderToScreen = true; cikis.renderToScreen = false; sahne.background.set(arkaRenk);
    }
  };

  /* --- Aktarım raporu: okunamayan, atlanan, bulunamayan her şey; dosyadaki malzemeler; birim / eksen varsayımları --- */
  const raporBtn = k.querySelector('[data-m="rapor"]');
  if(!rapor) raporBtn.style.display = "none";
  const modelMi = /^(fbx|obj|glb|gltf)$/.test(tur);
  const okunanYazi = () => "Okunan: " + say.yuz + " yüzey, " + say.cizgi + " çizgi" + (say.kati ? ", " + say.kati + " katı" : "") + ", " + Object.keys(katmanNesne).length + (modelMi ? " malzeme grubu" : " katman");
  const raporSatirlari = () => {
    const r = rapor, l = [];
    l.push("Dosya: " + (o.ad || "") + " (" + r.bicim + ")");
    if(r.birim) l.push("Birim: " + r.birim);
    if(r.eksen) l.push("Yukarı eksen: " + r.eksen);
    l.push(okunanYazi());
    const uy = r.uyarilar.slice(); uyariYazisi(say, true).forEach(x => uy.push(x));
    if(uy.length){ l.push("", "UYARILAR"); uy.forEach(x => l.push("- " + x)); }
    if(r.notlar.length){ l.push("", "NOTLAR"); r.notlar.forEach(x => l.push("- " + x)); }
    const at = Object.entries(r.atlanan); if(at.length){ l.push("", "GÖSTERİLMEYEN NESNELER"); at.forEach(([t, n]) => l.push("- " + t + ": " + n)); }
    if(r.malzemeler.length){ l.push("", "DOSYADAKİ MALZEMELER (" + r.malzemeler.length + ")");
      r.malzemeler.forEach(m => l.push("- " + m.ad + " · renk " + m.renk + (m.doku ? " · doku " + m.doku : " · dokusuz") + (m.normal ? " · normal " + m.normal : "") + " · pürüzlülük " + m.puruzluluk + (m.opaklik < 100 ? " · opaklık " + m.opaklik : ""))); }
    if(r.eksik.length){ l.push("", "BULUNAMAYAN BAĞLI DOSYALAR"); r.eksik.forEach(x => l.push("- " + x)); }
    if(r.kullanilmayan.length){ l.push("", "KULLANILMAYAN DOSYALAR"); r.kullanilmayan.forEach(x => l.push("- " + x)); }
    return l;
  };
  const raporAc = () => {
    malzemePaneliKapat(); projeKapat();
    const kp = alan.querySelector(".cad-katman"); if(kp){ kp.remove(); k.querySelector('[data-m="katman"]').classList.remove("acik"); }
    raporBtn.classList.add("acik");
    const p = document.createElement("div"); p.className = "cad-malzeme cad-rapor";
    const r = rapor, uy = r.uyarilar.concat(uyariYazisi(say, true));
    const liste = (bas, l, sinif) => l.length ? '<div class="cr-baslik">' + bas + '</div><ul class="' + (sinif || "") + '">' + l.map(x => '<li>' + yazHtml(x) + '</li>').join("") + '</ul>' : '';
    p.innerHTML = '<div class="cm-ust"><b>Aktarım raporu</b><button data-cr="indir">İndir</button><button data-cr="kapat" aria-label="Kapat">✕</button></div><div class="cr-govde">' +
      '<div class="cm-ipucu">' + yazHtml((o.ad || "") + " · " + r.bicim) + '<br>' + yazHtml(okunanYazi()) + '</div>' +
      (r.birim ? '<div class="cr-satir"><span>Birim</span><small>' + yazHtml(r.birim) + '</small></div>' : '') +
      (modelMi ? '<div class="cr-sec">Ölçüler yanlışsa birimi seçin: <button data-cr="birim" data-v="mm">mm</button><button data-cr="birim" data-v="cm">cm</button><button data-cr="birim" data-v="m">m</button></div>' +
        '<div class="cr-satir"><span>Yukarı eksen</span><small>' + yazHtml(r.eksen) + '</small></div><div class="cr-sec">Model yan yatmışsa: <button data-cr="eksen">' + (o.eksen === "z" ? "Y ekseni yukarı aç" : "Z ekseni yukarı aç") + '</button></div>' : '') +
      (uy.length ? liste("Uyarılar (" + uy.length + ")", uy, "cr-uyari") : '<div class="cr-tamam">Aktarılamayan bilgi bulunmadı.</div>') +
      liste("Notlar", r.notlar) +
      liste("Gösterilmeyen nesneler", Object.entries(r.atlanan).map(([t, n]) => t + ": " + n)) +
      (r.malzemeler.length ? '<div class="cr-baslik">Dosyadaki malzemeler (' + r.malzemeler.length + ')</div>' + r.malzemeler.map(m => '<div class="cr-mal"><i style="background:' + yazHtml(m.renk) + '"></i><span><b>' + yazHtml(m.ad) + '</b><small>' +
        yazHtml([m.doku ? "Doku: " + m.doku : "Dokusuz", m.normal ? "Normal: " + m.normal : "", "Pürüzlülük " + m.puruzluluk, m.opaklik < 100 ? "Opaklık " + m.opaklik : ""].filter(Boolean).join(" · ")) + '</small></span></div>').join("") +
        (mk ? '<div class="cm-ipucu">Malzeme adları kütüphanedeki ADeko adı / ürün koduyla otomatik eşleştirilir; “Malzeme” düğmesiyle değiştirilebilir.</div>' : '') : '') +
      liste("Bulunamayan bağlı dosyalar", r.eksik, "cr-uyari") + liste("Kullanılmayan dosyalar", r.kullanilmayan) + '</div>';
    p.addEventListener("click", e => {
      const b = e.target.closest("button"); if(!b) return; e.stopPropagation();
      const c = b.getAttribute("data-cr");
      if(c === "kapat"){ p.remove(); raporBtn.classList.remove("acik"); }
      else if(c === "indir"){
        const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([raporSatirlari().join("\r\n")], {type:"text/plain;charset=utf-8"}));
        a.download = (o.ad || "cizim").replace(/\.\w+$/, "") + "-aktarim-raporu.txt"; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
      }
      else if(c === "birim" || c === "eksen"){ const ek = c === "birim" ? {birim:b.getAttribute("data-v")} : {eksen:o.eksen === "z" ? "y" : "z"}; kapat(); cadGoster(Object.assign({}, o, ek)); }
    });
    alan.appendChild(p);
  };
  const raporKapat = () => { const p = alan.querySelector(".cad-rapor"); if(p){ p.remove(); raporBtn.classList.remove("acik"); } };
  if(rapor && (rapor.uyarilar.length || rapor.eksik.length || uyariYazisi(say, true).length)){
    const a = document.createElement("button"); a.className = "cad-rapor-uyari"; a.setAttribute("data-m", "rapor");
    a.textContent = "⚠ " + (rapor.uyarilar.length + uyariYazisi(say, true).length) + " aktarım uyarısı — raporu gör"; bilgi.insertBefore(a, bilgi.firstChild);
  }

  /* --- Proje kaydetme ---
     o.proje: {durum (kayıtlı durum veya null), zaman, kaydeden, kaydet:async durum => …, kaydetmeNedeni, paket?:async ({durum, ekran, rapor}) => …}
     Durum: kamera görünümü, katman görünürlüğü, gerçekçi / CAD, katı / tel, birim ve eksen seçimi, ölçüler, malzeme eşleşmeleri, aktarım özeti.
     Malzeme seçimleri ayrıca anında kaydedilir. Orijinal dosya hiçbir zaman değiştirilmez. */
  const pj = o.proje || null;
  let pjZaman = pj && pj.zaman || 0, pjKaydeden = pj && pj.kaydeden || "";
  const yuvarla = a => a.map(v => Math.round(v * 1000) / 1000);
  const olculer = () => ({en:ol(boy[0]), derinlik:ol(boy[1]), yukseklik:ol(boy[2]), birim:br || "", mm:boy.map(v => Math.round(v * mmBirim))});
  // Kayıtlı kamera görünümleri (ölçüler aynıysa geçerli)
  const kd0 = pj && pj.durum, gorunumler = kd0 && Array.isArray(kd0.gorunumler) && kd0.olculer && JSON.stringify(kd0.olculer.mm) === JSON.stringify(olculer().mm)
    ? kd0.gorunumler.filter(v => v && Array.isArray(v.konum) && Array.isArray(v.hedef) && v.konum.concat(v.hedef).every(isFinite)).map(v => ({ad:String(v.ad || "Görünüm").slice(0, 60), konum:v.konum, hedef:v.hedef})) : [];
  const gorunumKaydet = () => { k.dataset.gorunumSayisi = gorunumler.length; if(pj && pj.kaydet) projeKaydet(false); };
  const durumAl = () => {
    const katmanlar = {}; Object.keys(katmanNesne).forEach(ad => { const v = katmanNesne[ad].g.visible; if(v === sunumGizli(ad)) katmanlar[ad] = v; });
    const malzemeler = {};
    Object.keys(katmanNesne).forEach(ad => {
      const id = atama[ad] !== undefined ? atama[ad] : otoAtama[ad] && otoAtama[ad].id, m = malzemeBul(id);
      if(m) malzemeler[ad] = {id:m.id, ad:m.ad, kod:m.kod || "", neden:atama[ad] !== undefined ? "Elle seçildi" : otoAtama[ad].neden};
      else if(id === "-") malzemeler[ad] = {id:"-", ad:"Çizimdeki renk", neden:"Elle seçildi"};
    });
    return {surum:1, kamera:{konum:yuvarla(kamera.position.toArray()), hedef:yuvarla(kontrol.target.toArray())}, katmanlar, sunum, tel:!!(yuzeyler.length && !yuzeyler[0].visible),
      birim:o.birim || "", eksen:o.eksen || "", olculer:olculer(), malzemeler, gorunumler:gorunumler.slice(),
      ozet:{bicim:rapor ? rapor.bicim : tur.toUpperCase(), yuzey:say.yuz, cizgi:say.cizgi, kati:say.kati, katman:Object.keys(katmanNesne).length,
        uyari:rapor ? rapor.uyarilar.length + uyariYazisi(say, true).length : 0, eksikDosya:rapor ? rapor.eksik.slice(0, 50) : []}};
  };
  const tarihYaz = t => t ? new Date(t).toLocaleString("tr-TR", {day:"2-digit", month:"2-digit", year:"numeric", hour:"2-digit", minute:"2-digit"}) : "";
  const projeKaydet = async otomatik => {
    if(!pj || !pj.kaydet) return false;
    const p = alan.querySelector(".cad-proje .cp-durum");
    if(p && !otomatik) p.textContent = "Kaydediliyor…";
    k.dataset.projeKayit = "bekliyor";
    try{
      const d = durumAl(); if(otomatik) d.otomatik = true;
      const r = await pj.kaydet(d); pjZaman = (r && r.zaman) || Date.now(); pjKaydeden = (r && r.kaydeden) || pjKaydeden;
      k.dataset.projeKayit = "tamam";
      if(p && !otomatik) p.textContent = "Kaydedildi · " + tarihYaz(pjZaman);
      return true;
    }catch(e){ k.dataset.projeKayit = "hata"; if(p) p.textContent = "Kaydedilemedi: " + String(e && e.message || e).slice(0, 120); return false; }
  };
  const projeKapat = () => { const p = alan.querySelector(".cad-proje"); if(p){ p.remove(); const b = k.querySelector('[data-m="proje"]'); if(b) b.classList.remove("acik"); } };
  const projeAc = () => {
    malzemePaneliKapat();
    const kp = alan.querySelector(".cad-katman"); if(kp){ kp.remove(); k.querySelector('[data-m="katman"]').classList.remove("acik"); }
    k.querySelector('[data-m="proje"]').classList.add("acik");
    const d = durumAl(), ml = Object.entries(d.malzemeler), olc = d.olculer;
    const p = document.createElement("div"); p.className = "cad-malzeme cad-proje";
    p.innerHTML = '<div class="cm-ust"><b>Proje</b><button data-cp="kapat" aria-label="Kapat">✕</button></div><div class="cr-govde">' +
      '<div class="cm-ipucu">Projeyle birlikte saklananlar: orijinal dosya (değiştirilmez), ölçüler, malzeme eşleşmeleri, görünüm (kamera, katmanlar, görünüm biçimi), birim / eksen seçimi ve aktarım özeti. ' +
      'Malzeme seçimleri anında kaydedilir; görünümü kaydetmek için “Projeyi kaydet”e basın.</div>' +
      '<div class="cr-satir"><span>Ölçüler</span><small>' + olc.en + ' × ' + olc.derinlik + ' × ' + olc.yukseklik + (olc.birim ? ' ' + olc.birim : '') + ' (en × derinlik × yükseklik)</small></div>' +
      '<div class="cr-satir"><span>Son kayıt</span><small class="cp-durum">' + (pjZaman ? yazHtml(tarihYaz(pjZaman) + (pjKaydeden ? " · " + pjKaydeden : "")) : "Henüz kaydedilmedi") + '</small></div>' +
      (pj.kaydet ? '<div class="cr-sec"><button data-cp="kaydet" class="cp-ana">Projeyi kaydet</button></div>' : '<div class="cm-ipucu">' + yazHtml(pj.kaydetmeNedeni || "Kaydedilemez") + '</div>') +
      (pj.paket ? '<div class="cr-sec"><button data-cp="paket">Proje paketini indir (.zip)</button></div><div class="cm-ipucu">Paket: orijinal dosya, proje.json (ölçüler, eşleşmeler, görünüm, rapor), önizleme resmi ve kütüphane dokuları. ADeko\'dan aktarılan (lisanslı) dokular pakete konmaz, yalnız adları yazılır.</div>' : '') +
      '<div class="cr-baslik">Malzeme eşleşmeleri (' + ml.length + ')</div>' +
      (ml.length ? ml.map(([kt, m]) => '<div class="cr-satir"><span>' + yazHtml(kt) + '</span><small>' + yazHtml(m.ad + (m.kod ? " · " + m.kod : "") + " · " + m.neden) + '</small></div>').join("") : '<div class="cm-ipucu">Kütüphaneden malzeme atanmadı.</div>') + '</div>';
    p.addEventListener("click", async e => {
      const b = e.target.closest("button"); if(!b) return; e.stopPropagation();
      const c = b.getAttribute("data-cp");
      if(c === "kapat") projeKapat();
      else if(c === "kaydet"){ b.disabled = true; await projeKaydet(false); b.disabled = false; }
      else if(c === "paket"){
        b.disabled = true; const yazi = b.textContent; b.textContent = "Paket hazırlanıyor…";
        try{
          ciz(); const ekran = await new Promise(r => renderer.domElement.toBlob(r, "image/jpeg", .9));
          await pj.paket({durum:durumAl(), ekran, rapor:rapor ? raporSatirlari().join("\r\n") : ""});
          k.dataset.projePaket = "tamam";
        }catch(h){ k.dataset.projePaket = "hata"; const x = p.querySelector(".cp-durum"); if(x) x.textContent = "Paket hazırlanamadı: " + String(h && h.message || h).slice(0, 120); }
        b.disabled = false; b.textContent = yazi;
      }
    });
    alan.appendChild(p);
  };
  k.projeDurumu = durumAl;

  /* --- 3B sunum modu (müşteriye gösterim): tam ekran, araç çubuğu gizli, yavaş dönüş, kayıtlı görünümler arasında yumuşak geçiş --- */
  let sunumKare = 0, sunumSira = -1;
  const sunumAc = () => {
    if(sunumCik) return;
    malzemePaneliKapat(); raporKapat(); projeKapat(); renderAyarKapat();
    const kp = alan.querySelector(".cad-katman"); if(kp){ kp.remove(); k.querySelector('[data-m="katman"]').classList.remove("acik"); }
    if(!sunum) k.querySelector('[data-m="sunum"]').click();
    k.classList.add("cad-gosterim");
    const S = o.sunum || {}, ust = document.createElement("div"); ust.className = "cad-gosterim-ust";
    ust.innerHTML = '<span class="cg-marka">' + (S.logo ? '<img src="' + yazHtml(S.logo) + '" alt="">' : '') + '<span><b>' + yazHtml(S.baslik || o.ad || "") + '</b>' + (S.firma || S.telefon ? '<small>' + yazHtml([S.logo ? "" : S.firma, S.telefon].filter(Boolean).join(" · ")) + '</small>' : '') + '</span></span>' +
      '<span class="cg-dugmeler">' + (gorunumler.length ? '<button data-cg="geri" aria-label="Önceki görünüm">‹</button><span class="cg-ad"></span><button data-cg="ileri" aria-label="Sonraki görünüm">›</button>' : '') +
      '<button data-cg="don" class="acik">Döndür</button><button data-cg="cik" aria-label="Sunumdan çık">✕</button></span>';
    alan.appendChild(ust);
    const adYaz = () => { const e = ust.querySelector(".cg-ad"); if(e) e.textContent = sunumSira >= 0 ? gorunumler[sunumSira].ad + " (" + (sunumSira + 1) + "/" + gorunumler.length + ")" : "Serbest görünüm"; };
    kontrol.autoRotate = true; kontrol.autoRotateSpeed = .6;
    const dongu = () => { if(kontrol.autoRotate) kontrol.update(); sunumKare = requestAnimationFrame(dongu); };
    dongu();
    const git = async yon => {
      if(!gorunumler.length) return;
      sunumSira = (sunumSira + yon + gorunumler.length) % gorunumler.length; adYaz();
      const don = kontrol.autoRotate; kontrol.autoRotate = false; await kameraGecis(gorunumler[sunumSira], 1100); kontrol.autoRotate = don && ust.querySelector('[data-cg="don"]').classList.contains("acik");
    };
    ust.addEventListener("click", e => {
      const b = e.target.closest("button"); if(!b) return; e.stopPropagation();
      const c = b.getAttribute("data-cg");
      if(c === "cik") sunumCik();
      else if(c === "geri") git(-1);
      else if(c === "ileri") git(1);
      else if(c === "don"){ b.classList.toggle("acik"); kontrol.autoRotate = b.classList.contains("acik"); }
    });
    // Elle döndürmeye başlayınca otomatik dönüş durur
    const dur = () => { kontrol.autoRotate = false; const b = ust.querySelector('[data-cg="don"]'); if(b) b.classList.remove("acik"); };
    renderer.domElement.addEventListener("pointerdown", dur);
    const tamEkranCik = () => { if(!document.fullscreenElement && sunumCik && tamEkranVardi) sunumCik(); };
    let tamEkranVardi = false;
    try{ if(k.requestFullscreen) k.requestFullscreen().then(() => { tamEkranVardi = true; }).catch(() => {}); }catch(e){}
    document.addEventListener("fullscreenchange", tamEkranCik);
    sunumCik = () => {
      const f = sunumCik; sunumCik = null;
      cancelAnimationFrame(sunumKare); cancelAnimationFrame(gecisKare); kontrol.autoRotate = false;
      renderer.domElement.removeEventListener("pointerdown", dur); document.removeEventListener("fullscreenchange", tamEkranCik);
      ust.remove(); k.classList.remove("cad-gosterim");
      try{ if(document.fullscreenElement && document.exitFullscreen) document.exitFullscreen().catch(() => {}); }catch(e){}
      if(!kapandi) requestAnimationFrame(() => { boyutla(); ciz(); });
      return f;
    };
    adYaz(); k.dataset.gosterim = "1";
    requestAnimationFrame(() => { boyutla(); ciz(); });
    if(gorunumler.length) git(1);
  };

  k.addEventListener("click", e => {
    const b = e.target.closest("button"); if(!b || b.hasAttribute("data-r")) return;
    const gAd = b.getAttribute("data-g"), m = b.getAttribute("data-m");
    if(renderSurdu && m !== "kapat") return;
    if(gAd) return gorunum(gAd, gAd === "tum");
    if(m === "render"){ if(o.render && !o.render.ayarSor) return renderAl(); if(alan.querySelector(".cad-renderayar")) return renderAyarKapat(); return renderAyarAc(); }
    if(m === "gosterim") return sunumAc();
    if(m === "rapor"){ projeKapat(); renderAyarKapat(); if(alan.querySelector(".cad-rapor")) return raporKapat(); return raporAc(); }
    if(m === "proje"){ raporKapat(); renderAyarKapat(); if(alan.querySelector(".cad-proje")) return projeKapat(); return projeAc(); }
    if(m === "sunum"){
      sunum = !sunum; b.classList.toggle("acik", sunum); b.textContent = sunum ? "Gerçekçi" : "CAD renkleri";
      yuzeyler.concat(kenarlar, cizgiler).forEach(x => { x.material = sunum ? x.userData.gercek : x.userData.cad; });
      ortamAyarla(); renderGoster();
      const p = alan.querySelector(".cad-katman"); if(p){ p.remove(); k.querySelector('[data-m="katman"]').classList.remove("acik"); }
      ciz();
    } else if(m === "kati" || m === "tel"){
      yuzeyler.forEach(x => { x.visible = m === "kati"; }); kenarlar.forEach(x => { x.visible = true; });
      k.querySelector('[data-m="kati"]').classList.toggle("acik", m === "kati"); k.querySelector('[data-m="tel"]').classList.toggle("acik", m === "tel"); ortamAyarla(); ciz();
    } else if(m === "malzeme"){
      raporKapat(); projeKapat(); renderAyarKapat();
      if(malzemePaneli()) malzemePaneliKapat(); else malzemePaneliAc();
    } else if(m === "katman"){
      const p = alan.querySelector(".cad-katman"); if(p){ p.remove(); b.classList.remove("acik"); return; }
      malzemePaneliKapat(); raporKapat(); projeKapat(); renderAyarKapat();
      b.classList.add("acik");
      const d = document.createElement("div"); d.className = "cad-katman";
      d.innerHTML = Object.keys(katmanNesne).sort().map(ad => '<label><input type="checkbox" data-k="' + ad.replace(/"/g, "&quot;") + '"' + (katmanNesne[ad].g.visible ? ' checked' : '') + '><i style="background:#' +
        (sunum && katmanNesne[ad].sunumRenk !== undefined ? katmanNesne[ad].sunumRenk : katmanNesne[ad].renk).toString(16).padStart(6, "0") + '"></i>' + ad.replace(/[<>&]/g, "") + '</label>').join("");
      d.addEventListener("change", ev => { const ad = ev.target.getAttribute("data-k"); if(katmanNesne[ad]){ katmanNesne[ad].g.visible = ev.target.checked; ciz(); } });
      alan.appendChild(d);
    } else if(m === "indir" || m === "kaydet"){
      ciz();
      renderer.domElement.toBlob(blob => blobIsle(blob, m, b), "image/jpeg", 0.92);
    }
  });

  // Kayıtlı proje durumu geri yüklenir: katmanlar, görünüm biçimi, kamera (ölçüler aynıysa)
  const kd = pj && pj.durum;
  if(kd){
    Object.entries(kd.katmanlar || {}).forEach(([ad, v]) => { if(katmanNesne[ad]) katmanNesne[ad].g.visible = !!v; });
    if(kd.sunum === false && sunum) k.querySelector('[data-m="sunum"]').click();
    if(kd.tel && yuzeyler.length) k.querySelector('[data-m="tel"]').click();
    const ayni = kd.olculer && JSON.stringify(kd.olculer.mm) === JSON.stringify(olculer().mm);
    if(ayni && kd.kamera && Array.isArray(kd.kamera.konum) && kd.kamera.konum.every(isFinite) && Array.isArray(kd.kamera.hedef) && kd.kamera.hedef.every(isFinite)){
      kamera.position.fromArray(kd.kamera.konum); kontrol.target.fromArray(kd.kamera.hedef); kontrol.update();
      k.querySelectorAll("[data-g]").forEach(x => x.classList.remove("acik"));
    }
    ortamAyarla(); ciz();
    k.dataset.projeYuklendi = "1";
  }
  // İlk açılışta ölçüler ve özet kendiliğinden kaydedilir (katalog sayfasında görünsün diye)
  if(pj && pj.kaydet && !(kd && kd.olculer)) setTimeout(() => projeKaydet(true), 500);
}
function uyariYazisi(say, liste){
  const l = [];
  if(say.katiBos) l.push(say.katiBos + " katı okunamadı (DWG 2013 ve sonrası katı verisi desteklenmiyor: IntelliCAD'de “AutoCAD 2010 Çizimi” olarak kaydedin)");
  if(say.katiSorun) l.push(say.katiSorun + " katının bir kısmı çözülemedi");
  const at = Object.keys(say.atlanan || {}).filter(t => !/^(TEXT|MTEXT|DIMENSION|ATTRIB|ATTDEF|HATCH|POINT|VIEWPORT|XLINE|RAY|MULTILEADER|LEADER|TOLERANCE|ACAD_TABLE|TABLE|WIPEOUT|IMAGE|MLINE|SHAPE|ARC_DIMENSION|OLE2FRAME|OLEFRAME)$/.test(t));
  if(at.length) l.push("Gösterilmeyen: " + at.map(t => t + " (" + say.atlanan[t] + ")").join(", "));
  if(liste) return l;
  return l.length ? '<span class="uyari">' + l.join(" · ").replace(/[<>&]/g, "") + '</span>' : '';
}
