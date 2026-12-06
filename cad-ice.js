// Güneş Mobilya — 3B görüntüleyici için dosya içe aktarma: tür denetimi, DXF okuma, OBJ / MTL, FBX, GLB / GLTF yükleme.
// cad3b.js gerektiğinde yükler. Orijinal dosyalar yalnız okunur; hiçbir şey değiştirilmez veya bir yere gönderilmez.
// Her aktarımda bir rapor doldurulur: okunamayan / atlanan / bulunamayan her şey kullanıcıya gösterilir.
import * as THREE from "three";

export const MODEL_UZANTI = /\.(fbx|obj|glb|gltf)$/i;
export const ANA_UZANTI = /\.(dwg|dxf|stl|fbx|obj|glb|gltf)$/i;
const RESIM_UZANTI = /\.(png|jpe?g|tga)$/i;

export function yeniRapor(bicim){
  return {bicim, birim:"", eksen:"", notlar:[], uyarilar:[], malzemeler:[], eksik:[], kullanilmayan:[], atlanan:{}};
}

/* ---------- Dosya türü denetimi (uzantı + içerik imzası) ---------- */
const bas = (u8, n) => { let s = ""; for(let i = 0; i < Math.min(n, u8.length); i++) s += String.fromCharCode(u8[i]); return s; };
const metinMi = u8 => { const n = Math.min(u8.length, 65536); for(let i = 0; i < n; i++) if(u8[i] === 0) return false; return true; };
export function turDenetle(ad, veri){
  const u8 = new Uint8Array(veri), ilk = bas(u8, 64), uz = (String(ad).match(/\.(\w+)$/) || [])[1];
  const t = (uz || "").toLowerCase();
  const red = n => { throw new Error((ad || "Dosya") + ": " + n); };
  if(!u8.length) red("dosya boş");
  switch(t){
    case "dwg": if(!/^AC10\d\d/.test(ilk)) red("DWG dosyası değil (dosya imzası uyuşmuyor)"); return "dwg";
    case "dxf":
      if(ilk.startsWith("AutoCAD Binary DXF")) red("İkili (binary) DXF desteklenmiyor; çizimi ASCII DXF olarak kaydedin");
      if(!metinMi(u8) || !/^\s*0\s*\r?\n\s*(SECTION|SECTİON)|\n\s*0\s*\r?\n\s*SECTION/i.test(bas(u8, 4096))) red("DXF dosyası değil (SECTION başlığı yok)");
      return "dxf";
    case "stl": return "stl";
    case "glb": if(!ilk.startsWith("glTF")) red("GLB dosyası değil (glTF imzası yok)"); return "glb";
    case "gltf": if(!metinMi(u8) || !/^\s*\{/.test(new TextDecoder().decode(u8.subarray(0, 64)).replace(/^﻿/, ""))) red("GLTF dosyası değil (JSON değil)"); return "gltf";
    case "fbx":
      if(ilk.startsWith("Kaydara FBX Binary")) return "fbx";
      if(metinMi(u8) && /FBXHeaderExtension|^\s*;\s*FBX/m.test(bas(u8, 8192))) return "fbx";
      red("FBX dosyası değil (dosya imzası uyuşmuyor)");
    case "obj": if(!metinMi(u8)) red("OBJ dosyası metin değil"); return "obj";
    default: red("desteklenmeyen dosya türü");
  }
}
// Yardımcı dosya (doku, MTL, BIN) imzası
export function ekDenetle(ad, veri){
  const u8 = new Uint8Array(veri), b = bas(u8, 4);
  if(/\.png$/i.test(ad)) return b === "\x89PNG";
  if(/\.jpe?g$/i.test(ad)) return u8[0] === 0xff && u8[1] === 0xd8;
  if(/\.tga$/i.test(ad)) return u8.length > 18;
  if(/\.mtl$/i.test(ad)) return metinMi(u8);
  if(/\.bin$/i.test(ad)) return true;
  return false;
}
// Birlikte seçilen dosyalardan açılacak modeli seç, yardımcı dosyaları (MTL, BIN, dokular) imzalarıyla denetle
const ONCELIK = ["fbx", "glb", "gltf", "obj", "dwg", "dxf", "stl"];
export function paketHazirla(liste, red){
  const uz = d => (String(d.ad).match(/\.(\w+)$/) || [])[1] ? String(d.ad).match(/\.(\w+)$/)[1].toLowerCase() : "";
  const adaylar = liste.filter(d => ANA_UZANTI.test(d.ad)).sort((a, b) => ONCELIK.indexOf(uz(a)) - ONCELIK.indexOf(uz(b)));
  if(!adaylar.length) throw new Error("Açılacak model veya çizim yok (DWG, DXF, STL, FBX, OBJ, GLB, GLTF)");
  const ana = adaylar[0], ekler = new Map();
  adaylar.slice(1).forEach(d => red.push(d.ad + ": açılmadı (aynı anda tek model açılır; “" + ana.ad + "” açıldı)"));
  liste.filter(d => !ANA_UZANTI.test(d.ad)).forEach(d => {
    const k = dosyaAdi(d.ad);
    if(!/\.(mtl|bin|png|jpe?g|tga)$/i.test(k)) return red.push(d.ad + ": desteklenmeyen dosya türü");
    if(!ekDenetle(k, d.veri)) return red.push(d.ad + ": dosya içeriği uzantısıyla uyuşmuyor, kullanılmadı");
    if(ekler.has(k)) return red.push(d.ad + ": aynı adlı ikinci dosya, kullanılmadı");
    ekler.set(k, {ad:d.ad, veri:d.veri});
  });
  return {ana, ekler};
}
export const dosyaAdi = u => { let s = String(u || "").split(/[?#]/)[0]; try{ s = decodeURIComponent(s); }catch(e){} return s.split(/[\\/]/).pop().toLowerCase(); };

/* ---------- DXF (ASCII) ---------- */
// Çıktı LibreDWG'nin dönüştürdüğü yapıya benzer: {header, tables:{LAYER, BLOCK_RECORD}, entities}; çizim kodu ortaktır.
function metinCoz(veri){
  const u8 = new Uint8Array(veri);
  let s;
  try{ s = new TextDecoder("utf-8", {fatal:true}).decode(u8); }
  catch(e){ s = new TextDecoder("windows-1254").decode(u8); }     // 2007 öncesi DXF: ANSI kod sayfası (Türkçe)
  return s.replace(/\\U\+([0-9a-f]{4})/gi, (m, h) => String.fromCharCode(parseInt(h, 16)));
}
const RAD = Math.PI / 180;
export function dxfOku(veri, rapor){
  const satir = metinCoz(veri).split(/\r?\n/), n = satir.length;
  let i = 0;
  const kod = [], deger = [];
  for(; i + 1 < n; i += 2){ const c = parseInt(satir[i], 10); if(isNaN(c)) continue; kod.push(c); deger.push(satir[i + 1].replace(/\s+$/, "")); }
  const db = {header:{}, tables:{LAYER:{entries:[]}, BLOCK_RECORD:{entries:[]}}, entities:[]};
  const say = (t, k) => { rapor.atlanan[t] = (rapor.atlanan[t] || 0) + (k || 1); };
  let p = 0;
  const N = kod.length;
  const sayi = v => { const x = parseFloat(v); return isFinite(x) ? x : 0; };
  // Bir nesnenin grup kodlarını (sonraki 0 koduna kadar) topla
  const nesneAl = () => { const l = []; p++; while(p < N && kod[p] !== 0){ l.push([kod[p], deger[p]]); p++; } return l; };
  const ilk = (l, c, v) => { for(const x of l) if(x[0] === c) return x[1]; return v; };
  const nokta = (l, c) => ({x:sayi(ilk(l, c, 0)), y:sayi(ilk(l, c + 10, 0)), z:sayi(ilk(l, c + 20, 0))});
  const ortak = (tip, l) => {
    const e = {type:tip, layer:ilk(l, 8, "0"), colorIndex:parseInt(ilk(l, 62, "256"), 10)};
    const tr = ilk(l, 420); if(tr !== undefined) e.color = parseInt(tr, 10) & 0xffffff;
    if(ilk(l, 60) === "1") e.isVisible = false;
    const k = ilk(l, 39); if(k !== undefined) e.thickness = sayi(k);
    if(ilk(l, 210) !== undefined) e.extrusionDirection = nokta(l, 210);
    e._kagit = ilk(l, 67) === "1";
    return e;
  };
  // Sıralı tekrar eden noktalar (LWPOLYLINE, SPLINE)
  const noktalar = (l, c) => { const r = []; let s = null; for(const [k, v] of l){ if(k === c){ s = {x:sayi(v), y:0, z:0}; r.push(s); } else if(s && k === c + 10) s.y = sayi(v); else if(s && k === c + 20) s.z = sayi(v); } return r; };
  const acisCoz = l => {
    const satirlar = []; for(const [k, v] of l){ if(k === 1) satirlar.push(v); else if(k === 3 && satirlar.length) satirlar[satirlar.length - 1] += v; }
    if(!satirlar.length) return undefined;
    // R2000–R2004: her karakter 159 - c ile şifreli (boşluk hariç)
    const sifreli = !/^\d+ \d+ \d+ \d+/.test(satirlar[0]);
    const coz = s => sifreli ? Array.from(s, ch => ch === " " ? " " : String.fromCharCode(159 - ch.charCodeAt(0))).join("") : s;
    return satirlar.map(coz).join("\n") + "\n";
  };
  // Bir nesne listesi oku (ENTITIES bölümü veya BLOCK içi); POLYLINE köşeleri ve INSERT öznitelikleri birlikte işlenir
  const nesneler = (bitis) => {
    const out = [];
    while(p < N && !(kod[p] === 0 && bitis.test(deger[p]))){
      if(kod[p] !== 0){ p++; continue; }
      const tip = deger[p].toUpperCase(), l = nesneAl();
      try{
        const e = nesneYap(tip, l);
        if(e && e._kagit){ say(tip + " (kağıt alanı)"); continue; }
        if(e) out.push(e);
      }catch(h){ say(tip + " (hatalı)"); }
    }
    return out;
  };
  const nesneYap = (tip, l) => {
    switch(tip){
      case "LINE": return Object.assign(ortak(tip, l), {startPoint:nokta(l, 10), endPoint:nokta(l, 11)});
      case "CIRCLE": return Object.assign(ortak(tip, l), {center:nokta(l, 10), radius:sayi(ilk(l, 40, 0))});
      case "ARC": return Object.assign(ortak(tip, l), {center:nokta(l, 10), radius:sayi(ilk(l, 40, 0)), startAngle:sayi(ilk(l, 50, 0)) * RAD, endAngle:sayi(ilk(l, 51, 360)) * RAD});
      case "ELLIPSE": return Object.assign(ortak(tip, l), {center:nokta(l, 10), majorAxisEndPoint:nokta(l, 11), axisRatio:sayi(ilk(l, 40, 1)), startAngle:sayi(ilk(l, 41, 0)), endAngle:sayi(ilk(l, 42, 2 * Math.PI))});
      case "LWPOLYLINE": {
        const v = []; let s = null;
        for(const [k, d] of l){ if(k === 10){ s = {x:sayi(d), y:0, bulge:0}; v.push(s); } else if(s && k === 20) s.y = sayi(d); else if(s && k === 42) s.bulge = sayi(d); }
        return Object.assign(ortak(tip, l), {vertices:v, flag:parseInt(ilk(l, 70, "0"), 10), elevation:sayi(ilk(l, 38, 0))});
      }
      case "3DFACE": return Object.assign(ortak(tip, l), {corner1:nokta(l, 10), corner2:nokta(l, 11), corner3:nokta(l, 12), corner4:nokta(l, 13)});
      case "SOLID": case "TRACE": return Object.assign(ortak(tip, l), {corner1:nokta(l, 10), corner2:nokta(l, 11), corner3:nokta(l, 12), corner4:nokta(l, 13)});
      case "SPLINE": return Object.assign(ortak(tip, l), {degree:parseInt(ilk(l, 71, "3"), 10), knots:l.filter(x => x[0] === 40).map(x => sayi(x[1])), controlPoints:noktalar(l, 10), fitPoints:noktalar(l, 11)});
      case "INSERT": {
        const e = Object.assign(ortak(tip, l), {name:ilk(l, 2, ""), insertionPoint:nokta(l, 10), xScale:sayi(ilk(l, 41, 1)), yScale:sayi(ilk(l, 42, 1)), zScale:sayi(ilk(l, 43, 1)),
          rotation:sayi(ilk(l, 50, 0)) * RAD, columnCount:parseInt(ilk(l, 70, "1"), 10), rowCount:parseInt(ilk(l, 71, "1"), 10), columnSpacing:sayi(ilk(l, 44, 0)), rowSpacing:sayi(ilk(l, 45, 0))});
        if(ilk(l, 66) === "1"){ while(p < N && !(kod[p] === 0 && deger[p] === "SEQEND")){ if(kod[p] === 0){ say("ATTRIB"); nesneAl(); } else p++; } if(p < N) nesneAl(); }
        return e;
      }
      case "POLYLINE": {
        const e = ortak(tip, l), f = parseInt(ilk(l, 70, "0"), 10), v = [];
        while(p < N && kod[p] === 0 && deger[p] === "VERTEX"){ const vl = nesneAl(); v.push({...nokta(vl, 10), bulge:sayi(ilk(vl, 42, 0)), f:parseInt(ilk(vl, 70, "0"), 10),
          ix:[71, 72, 73, 74].map(c => parseInt(ilk(vl, c, "0"), 10))}); }
        if(p < N && kod[p] === 0 && deger[p] === "SEQEND") nesneAl();
        if(f & 64){   // çokyüzlü mesh
          const kose = v.filter(x => x.f & 64).map(x => [x.x, x.y, x.z]), yuz = v.filter(x => (x.f & 128) && !(x.f & 64)).map(x => x.ix);
          return Object.assign(e, {type:"PFACE", kose, yuz});
        }
        if(f & 16){   // M × N çokgen ağ
          const M = parseInt(ilk(l, 71, "0"), 10), K = parseInt(ilk(l, 72, "0"), 10), kose = v.map(x => [x.x, x.y, x.z]), yuz = [];
          if(M * K !== kose.length) throw new Error("ağ boyutu");
          const mk = f & 1, nk = f & 32;
          for(let a = 0; a < (mk ? M : M - 1); a++) for(let b = 0; b < (nk ? K : K - 1); b++){
            const a2 = (a + 1) % M, b2 = (b + 1) % K; yuz.push([a * K + b + 1, a * K + b2 + 1, a2 * K + b2 + 1, a2 * K + b + 1]);
          }
          return Object.assign(e, {type:"PFACE", kose, yuz});
        }
        if(f & 8) return Object.assign(e, {type:"POLYLINE3D", vertices:v.map(x => ({x:x.x, y:x.y, z:x.z})), flag:f});
        return Object.assign(e, {type:"POLYLINE2D", vertices:v.map(x => ({x:x.x, y:x.y, bulge:x.bulge})), flag:f, elevation:nokta(l, 10).z});
      }
      case "MESH": {
        const e = ortak(tip, l), kose = [], yuz = [];
        let q = 0;
        while(q < l.length && l[q][0] !== 92) q++;
        const vs = q < l.length ? parseInt(l[q][1], 10) : 0; q++;
        for(let s = 0; s < vs && q < l.length; q++){ if(l[q][0] === 10){ kose.push([sayi(l[q][1]), sayi((l[q + 1] || [])[1]), sayi((l[q + 2] || [])[1])]); s++; q += 2; } }
        while(q < l.length && l[q][0] !== 93) q++;
        const fs = q < l.length ? parseInt(l[q][1], 10) : 0; q++;
        const liste = []; for(let s = 0; s < fs && q < l.length; s++, q++) if(l[q][0] === 90) liste.push(parseInt(l[q][1], 10));
        for(let r = 0; r < liste.length;){
          const k = liste[r], ix = liste.slice(r + 1, r + 1 + k).map(x => x + 1); r += k + 1;
          // Çokgen üçgen yelpazesine bölünür; iç köşegenler görünmez kenardır
          for(let t = 1; t < ix.length - 1; t++) yuz.push([(t === 1 ? 1 : -1) * ix[0], ix[t], (t === ix.length - 2 ? 1 : -1) * ix[t + 1], 0]);
        }
        return Object.assign(e, {type:"PFACE", kose, yuz});
      }
      case "3DSOLID": case "REGION": case "BODY": return Object.assign(ortak(tip, l), {_acis:acisCoz(l)});
      default: { const e = ortak(tip, l); say(tip); return e._kagit ? e : null; }
    }
  };
  while(p < N){
    if(kod[p] === 0 && deger[p] === "SECTION"){
      p++; while(p < N && kod[p] !== 2) p++;
      const bolum = deger[p]; p++;
      if(bolum === "HEADER"){
        while(p < N && !(kod[p] === 0 && deger[p] === "ENDSEC")){
          if(kod[p] === 9 && deger[p] === "$INSUNITS"){ db.header.INSUNITS = parseInt(deger[p + 1], 10); }
          p++;
        }
      } else if(bolum === "TABLES"){
        while(p < N && !(kod[p] === 0 && deger[p] === "ENDSEC")){
          if(kod[p] === 0 && deger[p] === "LAYER"){
            const l = nesneAl(), ad = ilk(l, 2); if(ad === undefined) continue;
            const r = parseInt(ilk(l, 62, "7"), 10), f = parseInt(ilk(l, 70, "0"), 10);
            db.tables.LAYER.entries.push({name:ad, colorIndex:r, off:r < 0, frozen:(f & 1) === 1});
          } else p++;
        }
      } else if(bolum === "BLOCKS"){
        while(p < N && !(kod[p] === 0 && deger[p] === "ENDSEC")){
          if(kod[p] === 0 && deger[p] === "BLOCK"){
            const l = nesneAl(), ad = ilk(l, 2, "");
            const ent = nesneler(/^ENDBLK$/);
            if(p < N) nesneAl();
            if(!/^\*paper_space/i.test(ad) && !/^\*model_space$/i.test(ad)) db.tables.BLOCK_RECORD.entries.push({name:ad, basePoint:nokta(l, 10), entities:ent});
          } else p++;
        }
      } else if(bolum === "ENTITIES"){
        db.entities = nesneler(/^ENDSEC$/);
      } else {
        while(p < N && !(kod[p] === 0 && deger[p] === "ENDSEC")) p++;
      }
    }
    p++;
  }
  // 2013 ve sonrası DXF: katı verisi ACDSDATA bölümünde (SAB) durur, okunamaz
  const bos = l => l.filter(e => /^(3DSOLID|REGION|BODY)$/.test(e.type) && !e._acis).length;
  const kb = bos(db.entities) + db.tables.BLOCK_RECORD.entries.reduce((s, b) => s + bos(b.entities), 0);
  if(kb) rapor.uyarilar.push(kb + " katının (3DSOLID) verisi DXF'te yok veya 2013+ biçiminde; AutoCAD 2010 DXF olarak kaydedin");
  return db;
}

/* ---------- OBJ / MTL, FBX, GLB / GLTF ---------- */
// ekler: Map(küçük harf dosya adı → {ad, veri:ArrayBuffer}) — aynı klasörden / ZIP'ten gelen MTL, doku, BIN dosyaları.
// Dış bağlantılar (http…) hiç açılmaz; bulunamayan doku raporlanır, yerine boş doku konur.
const BOS_PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGP4//8/AAX+Av4N70a4AAAAAElFTkSuQmCC";   // 1×1 beyaz
function yoneticiKur(ekler, rapor, kullanilan){
  const urller = [], yon = new THREE.LoadingManager(), adlar = new Map();
  let bekleyen = 0, bitti = null;
  yon.onStart = () => {}; yon.itemStart = (f => u => { bekleyen++; f(u); })(yon.itemStart.bind(yon));
  yon.itemEnd = (f => u => { f(u); if(--bekleyen <= 0 && bitti) bitti(); })(yon.itemEnd.bind(yon));
  yon.itemError = (f => u => { f(u); const a = adlar.get(u) || dosyaAdi(u); if(!/^(data|blob):/.test(a) && !rapor.eksik.includes(a)) rapor.uyarilar.push("“" + a + "” okunamadı (bozuk veya desteklenmeyen resim)"); })(yon.itemError.bind(yon));
  const bul = ad => ekler && ekler.get(dosyaAdi(ad));
  yon.setURLModifier(url => {
    if(/^(data|blob):/i.test(url)) return url;
    const ad = dosyaAdi(url), e = bul(url);
    if(e){
      kullanilan.add(ad);
      if(!e.url){ e.url = URL.createObjectURL(new Blob([e.veri])); urller.push(e.url); adlar.set(e.url, e.ad); }
      return e.url;
    }
    if(!rapor.eksik.includes(ad)) rapor.eksik.push(ad);
    return RESIM_UZANTI.test(ad) ? BOS_PNG : "data:application/octet-stream;base64,";
  });
  // Dokular arka planda yüklenir; rapor ve malzemeler için hepsinin bitmesi beklenir (en çok 60 sn)
  const bekle = () => bekleyen <= 0 ? Promise.resolve() : new Promise(r => { bitti = r; setTimeout(r, 60000); });
  const dokuAdi = t => { if(!t) return ""; const src = t.image && t.image.src; return src === BOS_PNG ? "" : (src && adlar.get(src)) || t.name || "gömülü doku"; };
  return {yon, bekle, dokuAdi, bos:t => !!(t && t.image && t.image.src === BOS_PNG), birak:() => urller.forEach(u => URL.revokeObjectURL(u))};
}
async function sahneYukle(tur, veri, ekler, rapor, kullanilan, y){
  const {yon} = y;
  {
    if(tur === "obj"){
      const [{OBJLoader}, {MTLLoader}] = await Promise.all([import("three/addons/loaders/OBJLoader.js"), import("three/addons/loaders/MTLLoader.js")]);
      const metin = new TextDecoder().decode(veri), ob = new OBJLoader(yon);
      const mtller = [...metin.matchAll(/^\s*mtllib\s+(.+?)\s*$/gm)].map(m => m[1]);
      for(const m of mtller){
        const e = ekler && ekler.get(dosyaAdi(m));
        if(!e){ rapor.eksik.push(dosyaAdi(m)); rapor.uyarilar.push("Malzeme dosyası (" + m + ") bulunamadı: malzeme adları korunur, renk ve dokular gelmez. MTL ve doku dosyalarını OBJ ile birlikte (veya ZIP içinde) seçin"); continue; }
        kullanilan.add(dosyaAdi(m));
        const ml = new MTLLoader(yon), mc = ml.parse(new TextDecoder().decode(e.veri), "");
        mc.preload(); ob.setMaterials(mc);
      }
      return ob.parse(metin);
    }
    if(tur === "fbx"){
      const {FBXLoader} = await import("three/addons/loaders/FBXLoader.js");
      const {TGALoader} = await import("three/addons/loaders/TGALoader.js");
      yon.addHandler(/\.tga$/i, new TGALoader(yon));
      return new FBXLoader(yon).parse(veri, "");
    }
    const {GLTFLoader} = await import("three/addons/loaders/GLTFLoader.js");
    const gl = new GLTFLoader(yon);
    const json = tur === "gltf" ? JSON.parse(new TextDecoder().decode(veri)) : null;
    const uzanti = json ? (json.extensionsRequired || []) : glbUzantilari(veri);
    if(uzanti.includes("KHR_draco_mesh_compression")){
      const {DRACOLoader} = await import("three/addons/loaders/DRACOLoader.js");
      const d = new DRACOLoader(); d.setDecoderPath("https://cdn.jsdelivr.net/npm/three@0.186.0/examples/jsm/libs/draco/gltf/"); gl.setDRACOLoader(d);
    }
    if(uzanti.includes("EXT_meshopt_compression")){ const {MeshoptDecoder} = await import("three/addons/libs/meshopt_decoder.module.js"); gl.setMeshoptDecoder(MeshoptDecoder); }
    const g = await new Promise((tamam, hata) => gl.parse(tur === "gltf" ? JSON.stringify(json) : veri, "", tamam, hata));
    if(g.animations && g.animations.length) rapor.notlar.push(g.animations.length + " animasyon gösterilmiyor (yalnız duruş)");
    if(g.cameras && g.cameras.length) rapor.notlar.push(g.cameras.length + " kamera kullanılmadı");
    return g.scene;
  }
}
function glbUzantilari(veri){
  try{ const dv = new DataView(veri), uz = dv.getUint32(12, true); const j = JSON.parse(new TextDecoder().decode(new Uint8Array(veri, 20, uz))); return j.extensionsRequired || []; }catch(e){ return []; }
}

// Y yukarı (glTF, OBJ, FBX standardı) → görüntüleyicinin Z yukarı düzeni
const Y_DEN_Z = new THREE.Matrix4().makeRotationX(Math.PI / 2);
const BIRIM_CARPAN = {mm:1, cm:10, m:1000};

/* Sahnedeki tüm yüzeyler malzeme adlarına göre gruplanır (görüntüleyicide "katman" = malzeme adı).
   Böylece ADeko'nun dosyaya yazdığı malzeme adı kütüphanedeki ADeko adı / ürün koduyla eşleştirilebilir. */
export async function modelOku(tur, ad, veri, ekler, T, rapor, secenek = {}){
  const kullanilan = new Set(), y = yoneticiKur(ekler, rapor, kullanilan);
  let sahne;
  try{ sahne = await sahneYukle(tur, veri, ekler, rapor, kullanilan, y); await y.bekle(); }
  finally { setTimeout(y.birak, 120000); }
  sahne.updateMatrixWorld(true);
  // Birim: glTF metre; FBX dosyadaki birim katsayısı (UnitScaleFactor, cm); OBJ belirsiz → boyuttan tahmin
  const kutu = new THREE.Box3().setFromObject(sahne), boyut = kutu.isEmpty() ? 0 : Math.max(...kutu.getSize(new THREE.Vector3()).toArray());
  let carpan, birimNot;
  if(secenek.birim && BIRIM_CARPAN[secenek.birim]){ carpan = BIRIM_CARPAN[secenek.birim]; birimNot = "Birim elle seçildi: " + secenek.birim; }
  else if(tur === "glb" || tur === "gltf"){ carpan = 1000; birimNot = "glTF birimi metre (standart)"; }
  else if(tur === "fbx" && sahne.userData.unitScaleFactor){ carpan = sahne.userData.unitScaleFactor * 10; birimNot = "FBX birim katsayısı: 1 birim = " + (carpan / 10) + " cm"; }
  else if(boyut > 0 && boyut < 50){ carpan = 1000; birimNot = "Birim dosyada yazmıyor; model küçük (" + Math.round(boyut * 100) / 100 + ") olduğundan metre kabul edildi"; }
  else { carpan = 1; birimNot = "Birim dosyada yazmıyor; milimetre kabul edildi"; }
  rapor.birim = birimNot;
  const zYukari = secenek.eksen === "z";
  rapor.eksen = zYukari ? "Z ekseni yukarı (elle seçildi)" : tur === "fbx" ? "Dosyadaki yukarı eksen ayarına göre" : "Y ekseni yukarı (standart)";
  const donusum = new THREE.Matrix4().makeScale(carpan, carpan, carpan);
  if(!zYukari) donusum.premultiply(Y_DEN_Z);

  const malzemeler = new Map();
  const malBilgi = m => {
    if(malzemeler.has(m)) return malzemeler.get(m);
    const ad_ = (m && m.name || "").trim() || "Adsız malzeme";
    if(m && y.bos(m.map)) m.map = null;
    // Dosya adı olmayan doku (FBX'te Video bağlantısı yok vb.): boş doku yerine düz renk, raporda belirtilir
    if(m && m.map && !m.map.image){ m.map = null; rapor.uyarilar.push("“" + ((m.name || "").trim() || "Adsız malzeme") + "” malzemesinin dokusu dosyada tanımlı ama dosya adı yok; düz renk gösterilir"); }
    if(m && y.bos(m.normalMap)) m.normalMap = null;
    const b = {ad:ad_, renk:m && m.color ? m.color.getHex() : 0xcccccc, doku:y.dokuAdi(m && m.map), normal:y.dokuAdi(m && (m.normalMap || m.bumpMap)),
      puruz:m && m.roughness !== undefined ? m.roughness : m && m.shininess !== undefined ? Math.max(.05, Math.min(1, 1 - Math.sqrt(m.shininess / 100))) : .6,
      metal:m && m.metalness || 0, opaklik:m && m.transparent ? (m.opacity === undefined ? 1 : m.opacity) : 1, map:m && m.map || null, normalMap:m && m.normalMap || null, yuzey:0};
    if(b.map) b.map.colorSpace = THREE.SRGBColorSpace;
    malzemeler.set(m, b); return b;
  };
  const tmp = new THREE.Vector3(), nm = new THREE.Matrix3();
  let meshSay = 0, atlanan = 0;
  sahne.traverse(o => {
    if(o.isLine || o.isPoints){ atlanan++; return; }
    if(!o.isMesh || !o.geometry || !o.geometry.getAttribute("position")) return;
    if(o.isSkinnedMesh) rapor.notlar.indexOf("İskeletli (skinned) modeller duruş hâlinde gösterilir") < 0 && rapor.notlar.push("İskeletli (skinned) modeller duruş hâlinde gösterilir");
    meshSay++;
    const M = new THREE.Matrix4().multiplyMatrices(donusum, o.matrixWorld); nm.getNormalMatrix(M);
    const geo = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry;
    const poz = geo.getAttribute("position"), nr = geo.getAttribute("normal"), uv = geo.getAttribute("uv");
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    const parcalar = Array.isArray(o.material) && geo.groups.length ? geo.groups : [{start:0, count:poz.count, materialIndex:0}];
    parcalar.forEach(pr => {
      const m = mats[pr.materialIndex] || mats[0], b = malBilgi(m);
      const g = T.grup(b.ad, b.renk);
      if(!g.orijinal) g.orijinal = b;
      if(!g.uv) g.uv = []; if(!g.normal) g.normal = [];
      const son = Math.min(poz.count, pr.start + pr.count);
      for(let v = pr.start; v + 2 < son; v += 3){
        const ucg = [0, 1, 2].map(q => { tmp.fromBufferAttribute(poz, v + q).applyMatrix4(M); return [tmp.x, tmp.y, tmp.z]; });
        const once = g.ucgen.length; T.ucgen(g, ...ucg); if(g.ucgen.length === once) continue;
        for(let q = 0; q < 3; q++){
          if(uv){ g.uv.push(uv.getX(v + q), uv.getY(v + q)); b.uvVar = true; } else g.uv.push(0, 0);
          if(nr){ tmp.fromBufferAttribute(nr, v + q).applyMatrix3(nm).normalize(); g.normal.push(tmp.x, tmp.y, tmp.z); }
        }
        if(!nr) g.normalYok = true;
      }
    });
    if(geo !== o.geometry) geo.dispose();
  });
  if(!meshSay) rapor.uyarilar.push("Dosyada yüzey (mesh) bulunamadı");
  if(atlanan) rapor.notlar.push(atlanan + " çizgi / nokta nesnesi gösterilmiyor");
  T.gruplar.forEach(g => { if(g.normalYok) g.normal = null; });
  malzemeler.forEach(b => {
    if(!rapor.malzemeler.some(x => x.ad === b.ad)) rapor.malzemeler.push({ad:b.ad, renk:"#" + new THREE.Color(b.renk).getHexString(), doku:b.doku, normal:b.normal,
      puruzluluk:Math.round(b.puruz * 100), metal:Math.round(b.metal * 100), opaklik:Math.round(b.opaklik * 100)});
    if(b.map && !b.uvVar) rapor.uyarilar.push("“" + b.ad + "” dokulu ama modelde doku koordinatı (UV) yok; düz renk gösterilir");
  });
  if(ekler) ekler.forEach((e, k) => { if(!kullanilan.has(k) && k !== dosyaAdi(ad)) rapor.kullanilmayan.push(e.ad); });
  if(rapor.eksik.length) rapor.uyarilar.push(rapor.eksik.length + " bağlı dosya bulunamadı (" + rapor.eksik.slice(0, 6).join(", ") + (rapor.eksik.length > 6 ? "…" : "") + "); bu dokular gösterilmiyor");
  return {T, birim:"mm"};
}
