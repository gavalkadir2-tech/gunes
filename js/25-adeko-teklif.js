/* ================= ADEKO LİSTELERİNDEN TEKLİF ================= */
// ADeko'nun (veya benzeri programın) verdiği kesim listesi ve aksesuar / malzeme listesi (Excel / CSV) okunur.
// Plaka sayısı (uygulamanın kesim planıyla), kenar bandı metresi, tezgah metretülü / m² ve aksesuar adetleri malzeme fiyat listesiyle
// eşleştirilip tek teklif kalemine dönüşür; kalem sonra "Malzemeden hesapla" ile düzenlenebilir.
// Okunamayan satırlar, eşleşmeyen ve fiyatı olmayan kalemler, birim farkları sessizce atlanmaz: pencerede ve aktarım raporunda yazar.
// Elle yapılan eşleştirmeler ayarlar tablosunda "adekoEslesme" anahtarıyla saklanır ve sonraki listelerde kullanılır (yeni tablo gerekmez).
const ADK_LISTE_ALAN = [["kod", "Ürün kodu", /kod|code|stok ?no|referans|^ref/i], ["birim", "Birim", /birim|unit/i],
  ["miktar", "Miktar / adet", /miktar|adet|qty|quantity|sayi|sayı|toplam/i], ["ad", "Ürün / açıklama", /aciklama|açıklama|tanim|tanım|urun|ürün|malzeme|aksesuar|isim|^ad|name|description/i]];
const ADK_TEZGAH = /tezgah|tezgâh|kuvars|granit|mermer|cimstone|çimstone|compact|kompakt|solid ?surface|corian/i;
const ADK_SINIR = 20 * 1024 * 1024;
const ADK_PLAKA_AYAR = {testere:4, pay:10, yontem:"kolay"};
const adkEslesmeler = () => { const a = veri.ayarlar.find(x => x.anahtar === "adekoEslesme"); return a && a.deger && typeof a.deger === "object" && !Array.isArray(a.deger) ? a.deger : {}; };
const adkSade = s => sade(s).replace(/\s+/g, "");
const adkYuvarla = (n, b) => Math.round(n * Math.pow(10, b || 2)) / Math.pow(10, b || 2);
// Listedeki birim yazısı → uygulamanın birimleri (adet, mtül, m², plaka, takım, kg, lt)
function adkBirim(b){
  const s = sade(b).replace(/[.\s]/g, "");
  if(!s) return "";
  if(/^(ad|adt|adet|pcs|pc|ea|tane)$/.test(s)) return "adet";
  if(/^(tk|takim|set)$/.test(s)) return "takım";
  if(/^(m|mt|mtr|mtul|metre|ml|metretul)$/.test(s)) return "mtül";
  if(/^(m2|m²|metrekare)$/.test(s)) return "m²";
  if(/^plaka$/.test(s)) return "plaka";
  if(/^kg$/.test(s)) return "kg";
  if(/^(lt|l|litre)$/.test(s)) return "lt";
  return String(b).trim();
}
// Dosya türü denetimi: uzantı + içerik imzası
async function adkDosyaOku(f){
  if(!/\.(xlsx|xls|csv|txt)$/i.test(f.name)) throw new Error(f.name + ": desteklenmeyen dosya türü (Excel veya CSV seçin)");
  if(f.size > ADK_SINIR) throw new Error(f.name + ": dosya 20 MB'tan büyük");
  const b = new Uint8Array(await f.arrayBuffer());
  if(/\.(csv|txt)$/i.test(f.name)){
    if(b.slice(0, 4096).some(x => x === 0)) throw new Error(f.name + ": metin dosyası değil");
    // ADeko / Excel'in eski Türkçe kod sayfası (Windows-1254) desteklenir
    let t; try{ t = new TextDecoder("utf-8", {fatal:true}).decode(b); }catch(e){ t = new TextDecoder("windows-1254").decode(b); }
    t = t.replace(/^﻿/, "");
    const ilk = t.split("\n")[0], ayr = ilk.indexOf("\t") >= 0 && !(ilk.match(/;/g) || []).length ? "\t" : (ilk.match(/;/g) || []).length >= (ilk.match(/,/g) || []).length ? ";" : ",";
    return [{ad:f.name, satirlar:t.split(/\r?\n/).filter(s => s.trim()).map(s => s.split(ayr).map(x => x.replace(/^"|"$/g, "").trim()))}];
  }
  const zip = b[0] === 0x50 && b[1] === 0x4b, ole = b[0] === 0xd0 && b[1] === 0xcf && b[2] === 0x11 && b[3] === 0xe0;
  if(/\.xlsx$/i.test(f.name) ? !zip : !(ole || zip)) throw new Error(f.name + ": uzantısı Excel ama içeriği Excel değil");
  const X = await kutuphane("xlsx"), wb = X.read(b, {type:"array"});
  return wb.SheetNames.map(n => ({ad:f.name + (wb.SheetNames.length > 1 ? " · " + n : ""),
    satirlar:X.utils.sheet_to_json(wb.Sheets[n], {header:1, raw:false, defval:""}).map(r => r.map(x => String(x == null ? "" : x).trim()))})).filter(s => s.satirlar.filter(r => r.some(Boolean)).length >= 2);
}
// Malzeme / aksesuar listesinin başlığı: en çok alan eşleşen ilk 10 satırdan biri; bir sütun tek alana gider
function adkListeBaslik(sat){
  let en = {i:0, p:-1};
  sat.slice(0, 10).forEach((r, i) => { const p = ADK_LISTE_ALAN.filter(([, , re]) => r.some(h => re.test(h))).length; if(p > en.p) en = {i, p}; });
  const h = sat[en.i] || [], es = {};
  ADK_LISTE_ALAN.forEach(([a, , re]) => { es[a] = h.findIndex((x, k) => re.test(x) && !Object.values(es).includes(k)); });
  return {satir:en.i, es, basliklar:h};
}
// Liste türü: boy + en sütunu varsa parça (kesim) listesi, yoksa ad + miktar varsa malzeme / aksesuar listesi
function adkListeTani(l){
  const p = aktarBaslik(l.satirlar), m = adkListeBaslik(l.satirlar);
  const pv = p.eslesme.boy >= 0 && p.eslesme.en >= 0, mv = m.es.ad >= 0 && m.es.miktar >= 0;
  const veri_ = l.satirlar.slice(p.satir + 1), j = p.eslesme.boy, boylar = j >= 0 ? veri_.map(r => sayiHucre(r[j])).filter(x => x > 0) : [];
  return Object.assign(l, {tur:pv ? "parca" : mv ? "liste" : "yok", parca:{satir:p.satir, es:p.eslesme, basliklar:p.basliklar}, liste:m,
    cm:boylar.length > 0 && Math.max(...boylar) < 300});
}
const adkTokenlar = s => sade(s).split(/[^a-z0-9]+/).filter(t => t.length >= 3);
function adkBenzer(a, b){ const x = adkTokenlar(a), y = adkTokenlar(b); if(!x.length || !y.length) return 0; return x.filter(t => y.includes(t)).length / Math.min(x.length, y.length); }
// Plaka malzemesi tahmini (kesim listesi aktarmasıyla aynı mantık)
function adkPlakaTahmin(ad, pm){
  const s = adkSade(ad); if(!s) return null;
  let m = pm.find(x => adkSade(x.ad) === s); if(m) return {id:m.id, neden:"Ad aynı"};
  m = pm.find(x => adkSade(x.ad).indexOf(s) >= 0 || s.indexOf(adkSade(x.ad)) >= 0); if(m) return {id:m.id, neden:"Ad benzer"};
  m = pm.slice().sort((a, b) => adkBenzer(ad, b.ad) - adkBenzer(ad, a.ad))[0];
  const kal = x => (sade(x).match(/(\d+(?:[.,]\d+)?)\s*mm/) || [])[1];
  if(m && adkBenzer(ad, m.ad) >= .6 && kal(ad) === kal(m.ad)) return {id:m.id, neden:"Benzer ad (kontrol edin)", supheli:true};
  return null;
}
// Fiyat listesinden ürün tahmini: koda göre, ada göre, benzer ada göre
function adkListeTahmin(kod, ad, ml, sart){
  const l = ml.filter(sart || (() => true)), k = adkSade(kod);
  if(k.length >= 3){ const m = l.find(x => adkSade(x.ad).indexOf(k) >= 0 || adkSade(x.kod || "") === k); if(m) return {id:m.id, neden:"Ürün kodu"}; }
  const s = adkSade(ad); if(!s) return null;
  let m = l.find(x => adkSade(x.ad) === s); if(m) return {id:m.id, neden:"Ad aynı"};
  m = l.find(x => s.length >= 4 && (adkSade(x.ad).indexOf(s) >= 0 || s.indexOf(adkSade(x.ad)) >= 0)); if(m) return {id:m.id, neden:"Ad benzer"};
  m = l.slice().sort((a, b) => adkBenzer(ad, b.ad) - adkBenzer(ad, a.ad))[0];
  if(m && adkBenzer(ad, m.ad) >= .6) return {id:m.id, neden:"Benzer ad (kontrol edin)", supheli:true};
  return null;
}

// Hesap: durum (st) → satırlar, kesim parçaları, rapor
function adkHesapla(st){
  const pm = plakaMalzemeleri(), ml = malzemeListesi(), es = Object.assign({}, adkEslesmeler(), st.secim), rapor = [], atlanan = [];
  const plakaGrup = {}, tezgahGrup = {}, liste = {};
  let parcaListesi = 0, bantSutunu = false;
  st.dosyalar.forEach(d => {
    if(d.tur === "parca"){
      parcaListesi++;
      const e = d.parca.es, kat = d.cm ? 10 : 1, h = (r, a) => e[a] >= 0 ? String(r[e[a]] || "").trim() : "";
      if(e.bantU >= 0 || e.bantK >= 0) bantSutunu = true;
      let n = 0, adetT = 0;
      d.satirlar.slice(d.parca.satir + 1).forEach((r, i) => {
        if(!r.some(Boolean)) return;
        const no = d.parca.satir + i + 2, boy = Math.round(sayiHucre(h(r, "boy")) * kat), en = Math.round(sayiHucre(h(r, "en")) * kat);
        if(!(boy > 0 && en > 0)){ atlanan.push(d.ad + ", satır " + no + " (" + (r.filter(Boolean).slice(0, 3).join(" · ") || "boş") + "): boy / en yok"); return; }
        const adet = e.adet >= 0 ? Math.round(sayiHucre(h(r, "adet"))) : 1;
        if(!(adet > 0)){ atlanan.push(d.ad + ", satır " + no + ": adet yok"); return; }
        const mAd = h(r, "malzeme"), pAd = [h(r, "modul"), h(r, "ad")].filter(Boolean).join(" · ").slice(0, 60) || "Parça";
        const bant = x => { const v = Math.round(sayiHucre(x)); return v >= 0 && v <= 2 ? v : 0; }, dm = sade(h(r, "damar"));
        n++; adetT += adet;
        if(ADK_TEZGAH.test(mAd) || ADK_TEZGAH.test(h(r, "ad"))){
          const k = "tezgah:" + adkSade(mAd || "tezgah"); (tezgahGrup[k] = tezgahGrup[k] || {ad:mAd || "Tezgah", parcalar:[]}).parcalar.push({boy, en, adet}); return; }
        const k = "plaka:" + adkSade(mAd || "-");
        (plakaGrup[k] = plakaGrup[k] || {ad:mAd || "(malzemesi yazılmamış)", parcalar:[]}).parcalar.push({id:yeniId(), ad:pAd, en, boy, adet,
          bantU:bant(h(r, "bantU")), bantK:bant(h(r, "bantK")), damar:!!dm && !/^(0|yok|hayir|no|false|-)$/.test(dm)});
      });
      rapor.push(d.ad + ": parça listesi, " + n + " satır, " + adetT + " parça (" + (d.cm ? "cm" : "mm") + ")");
    } else if(d.tur === "liste"){
      const e = d.liste.es, h = (r, a) => e[a] >= 0 ? String(r[e[a]] || "").trim() : "";
      let n = 0;
      d.satirlar.slice(d.liste.satir + 1).forEach((r, i) => {
        if(!r.some(Boolean)) return;
        const no = d.liste.satir + i + 2, ad = h(r, "ad"), kod = h(r, "kod"), miktar = sayiHucre(h(r, "miktar"));
        if(!ad && !kod){ atlanan.push(d.ad + ", satır " + no + " (" + r.filter(Boolean).slice(0, 3).join(" · ") + "): ürün adı / kodu yok"); return; }
        if(/^(genel )?toplam|^ara toplam/i.test(ad)){ atlanan.push(d.ad + ", satır " + no + ": toplam satırı"); return; }
        if(!(miktar > 0)){ atlanan.push(d.ad + ", satır " + no + " (" + (ad || kod) + "): miktar yok"); return; }
        const birim = adkBirim(h(r, "birim")), k = "liste:" + adkSade(kod || ad) + (birim ? "|" + birim : "");
        const x = liste[k] = liste[k] || {ad:ad || kod, kod, birim, miktar:0};
        x.miktar += miktar; n++;
      });
      rapor.push(d.ad + ": malzeme / aksesuar listesi, " + n + " satır");
    } else rapor.push(d.ad + ": kullanılmadı (" + (d.elleKapali ? "siz kapattınız" : "parça veya malzeme listesi olarak tanınmadı; türünü elle seçebilirsiniz") + ")");
  });
  const satirlar = [], parcalar = [];
  const sec = (k, tahmin) => { if(es[k] !== undefined) return es[k] ? {id:es[k], neden:st.secim[k] !== undefined ? "Siz seçtiniz" : "Önceki eşleştirme"} : null; return tahmin; };
  const ekle = (s) => { const el = st.elle[s.anahtar] || {}; if(el.miktar != null) s.miktar = el.miktar; if(el.fiyat != null){ s.fiyat = el.fiyat; s.elleFiyat = true; } satirlar.push(s); };
  // Plakalar: her ADeko malzemesi ayrı hesaplanır (eşleşmeyen iki malzeme aynı plakaya konmasın)
  let bantM = 0;
  Object.entries(plakaGrup).forEach(([k, g]) => {
    const t = sec(k, adkPlakaTahmin(g.ad, pm)), m = t && pm.find(x => x.id === t.id), mid = m ? m.id : "";
    const ps = g.parcalar.map(p => Object.assign({}, p, {malzemeId:mid}));
    const r = Object.values(kesimHesapla(ps, ADK_PLAKA_AYAR))[0] || {plakalar:[], bant:0, sigmayan:[]};
    parcalar.push(...ps); bantM += r.bant;
    const m2 = adkYuvarla(ps.reduce((a, p) => a + p.en * p.boy * p.adet, 0) / 1e6), adet = ps.reduce((a, p) => a + p.adet, 0), pl = m || varsayilanPlaka();
    if(r.sigmayan.length) rapor.push(g.ad + ": " + r.sigmayan.length + " parça " + pl.en + "×" + pl.boy + " plakaya sığmıyor (" + r.sigmayan.slice(0, 3).map(p => p.ad + " " + p.en + "×" + p.boy).join(", ") + ")");
    ekle({anahtar:k, tur:"plaka", kaynak:g.ad, malzemeId:mid, ad:m ? m.ad : g.ad, birim:"plaka", miktar:r.plakalar.length, fiyat:m ? m.fiyat || 0 : 0,
      not:adet + " parça · " + String(m2).replace(".", ",") + " m² · plaka " + pl.en + "×" + pl.boy + (m ? "" : " (varsayılan)"), neden:t && m ? t.neden : "", supheli:!!(t && t.supheli)});
  });
  if(bantM > 0){
    const k = "bant:kenar", t = sec(k, adkListeTahmin("", "kenar bandı", ml, x => /bant|band/i.test(sade(x.ad)))), m = t && ml.find(x => x.id === t.id);
    ekle({anahtar:k, tur:"bant", kaynak:"Kenar bandı (parça listesinden)", malzemeId:m ? m.id : "", ad:m ? m.ad : "Kenar bandı", birim:m ? m.birim : "mtül",
      miktar:adkYuvarla(Math.ceil(bantM * 1.1 * 10) / 10, 1), fiyat:m ? m.fiyat || 0 : 0, not:String(adkYuvarla(bantM, 1)).replace(".", ",") + " m + %10 pay", neden:t && m ? t.neden : "", supheli:!!(t && t.supheli)});
  } else if(parcaListesi) rapor.push(bantSutunu ? "Parça listesinde bantlı kenar yok; kenar bandı hesaplanmadı" : "Parça listesinde bant sütunu bulunamadı; kenar bandı hesaplanmadı (sütunu elle seçebilirsiniz)");
  // Tezgah: fiyat listesindeki birimine göre metretül veya m²
  Object.entries(tezgahGrup).forEach(([k, g]) => {
    const t = sec(k, adkListeTahmin("", g.ad, ml, x => x.birim === "mtül" || x.birim === "m²") || (x => x && Object.assign(x, {neden:"Tezgah malzemesi (kontrol edin)", supheli:true}))(adkListeTahmin("", "tezgah", ml, x => (x.birim === "mtül" || x.birim === "m²") && ADK_TEZGAH.test(x.ad))));
    const m = t && ml.find(x => x.id === t.id), birim = m && m.birim === "m²" ? "m²" : "mtül";
    const mtul = g.parcalar.reduce((a, p) => a + Math.max(p.en, p.boy) * p.adet, 0) / 1000, m2 = g.parcalar.reduce((a, p) => a + p.en * p.boy * p.adet, 0) / 1e6;
    ekle({anahtar:k, tur:"tezgah", kaynak:g.ad, malzemeId:m ? m.id : "", ad:m ? m.ad : g.ad, birim, miktar:adkYuvarla(birim === "m²" ? m2 : mtul), fiyat:m ? m.fiyat || 0 : 0,
      not:g.parcalar.reduce((a, p) => a + p.adet, 0) + " parça · " + String(adkYuvarla(mtul)).replace(".", ",") + " mtül · " + String(adkYuvarla(m2)).replace(".", ",") + " m²", neden:t && m ? t.neden : "", supheli:!!(t && t.supheli)});
  });
  // Aksesuar / malzeme listesi
  Object.entries(liste).forEach(([k, x]) => {
    const t = sec(k, adkListeTahmin(x.kod, x.ad, ml, y => y.birim !== "plaka")), m = t && ml.find(y => y.id === t.id);
    const s = {anahtar:k, tur:"liste", kaynak:x.ad + (x.kod && x.kod !== x.ad ? " (" + x.kod + ")" : ""), malzemeId:m ? m.id : "", ad:m ? m.ad : x.ad, birim:m ? m.birim : x.birim || "adet",
      miktar:adkYuvarla(x.miktar, 3), fiyat:m ? m.fiyat || 0 : 0, not:x.birim ? "Listede: " + String(adkYuvarla(x.miktar, 3)).replace(".", ",") + " " + x.birim : "", neden:t && m ? t.neden : "", supheli:!!(t && t.supheli)};
    if(m && x.birim && x.birim !== m.birim) s.birimFarki = "listede " + x.birim + ", fiyat listesinde " + m.birim;
    ekle(s);
  });
  satirlar.forEach(s => {
    if(!s.malzemeId && !s.elleFiyat) rapor.push("Eşleşmedi: " + s.kaynak + " → fiyat listesinden seçin veya birim maliyet yazın");
    else if(!(s.fiyat > 0)) rapor.push("Fiyatı yok: " + s.ad + " (fiyat listesinde birim maliyet 0)");
    if(s.supheli && !s.elleFiyat) rapor.push("Kontrol edin: " + s.kaynak + " → " + s.ad + " (benzer ada göre eşleşti)");
    if(s.birimFarki) rapor.push("Birim farkı: " + s.kaynak + " (" + s.birimFarki + "); miktarı kontrol edin");
  });
  if(atlanan.length) rapor.push(atlanan.length + " satır okunmadı: " + atlanan.slice(0, 8).join("; ") + (atlanan.length > 8 ? " … (+" + (atlanan.length - 8) + ")" : ""));
  if(Object.keys(plakaGrup).length) rapor.push("Plaka sayısı uygulamanın kesim planıyla hesaplandı (kolay kesim, testere " + ADK_PLAKA_AYAR.testere + " mm, kenar payı " + ADK_PLAKA_AYAR.pay + " mm); ADeko'nun optimizasyonundan farklı olabilir");
  if(Object.keys(tezgahGrup).length) rapor.push("Tezgah parçaları plaka hesabına katılmadı; fiyat listesindeki birimine göre metretül veya m² ile hesaplandı");
  return {satirlar, parcalar, rapor, atlanan};
}

EYLEM.adekoTeklif = () => {
  const i = document.createElement("input"); i.type = "file"; i.multiple = true; i.accept = ".xlsx,.xls,.csv,.txt";
  i.onchange = async () => {
    const l = [], hatalar = [];
    for(const f of i.files){ try{ l.push(...(await adkDosyaOku(f))); }catch(e){ hatalar.push(hataMesaji(e)); } }
    if(!l.length) return uyar("Liste okunamadı", hatalar.join("\n") || "Dosyada okunabilir satır yok.");
    adkPencere(l.map(adkListeTani), hatalar);
  };
  i.click();
};
function adkPencere(dosyalar, hatalar){
  const st = {dosyalar, secim:{}, elle:{}, iscilik:0, kar:firma().kar || 0}, ml = malzemeListesi(), pm = plakaMalzemeleri(), Y = yetki.yonetici && !yetki.salt;
  const ie = form.isId ? bul("is_emirleri", form.isId) : null, mevcutKesim = ie && ie.kesim && Array.isArray(ie.kesim.parcalar) ? ie.kesim.parcalar.length : 0;
  let h = adkHesapla(st);
  const p = document.createElement("div"); p.className = "perde";
  const sutunSec = (d, ne, alanlar) => '<div class="izgara uc" style="margin:6px 0 0">' + alanlar.map(([a, t]) => '<div><label class="etiket">' + t + '</label><select class="kutu" data-ds="' + d + '" data-ne="' + ne + '" data-a="' + a + '"><option value="-1">— yok —</option>' +
    dosyalar[d][ne === "parca" ? "parca" : "liste"].basliklar.map((x, k) => '<option value="' + k + '"' + (k === dosyalar[d][ne === "parca" ? "parca" : "liste"].es[a] ? ' selected' : '') + '>' + esc(x || "Sütun " + (k + 1)) + '</option>').join("") + '</select></div>').join("") + '</div>';
  const dosyaHtml = () => dosyalar.map((d, i) => '<div class="kart" style="margin:8px 0 0;padding:10px 12px"><div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap"><b style="flex:1;min-width:140px;word-break:break-word">' + esc(d.ad) + '</b>' +
    '<select class="kutu" style="width:auto" data-tur="' + i + '">' + [["parca", "Parça (kesim) listesi"], ["liste", "Malzeme / aksesuar listesi"], ["yok", "Kullanma"]].map(([v, t]) => '<option value="' + v + '"' + (v === d.tur ? ' selected' : '') + '>' + t + '</option>').join("") + '</select>' +
    (d.tur === "parca" ? '<select class="kutu" style="width:auto" data-cm="' + i + '"><option value="mm"' + (d.cm ? '' : ' selected') + '>mm</option><option value="cm"' + (d.cm ? ' selected' : '') + '>cm</option></select>' : '') + '</div>' +
    (d.tur === "yok" ? '' : '<details style="margin-top:6px"><summary class="alt-bilgi" style="cursor:pointer;margin:0">Sütunlar</summary>' +
      (d.tur === "parca" ? sutunSec(i, "parca", AKTAR_ALAN) : sutunSec(i, "liste", ADK_LISTE_ALAN)) + '</details>') + '</div>').join("");
  const secenekler = s => {
    const l = s.tur === "plaka" ? pm : ml.filter(m => m.birim !== "plaka");
    return '<select class="kutu adk-m" data-k="' + esc(s.anahtar) + '"><option value="">— eşleşmedi —</option>' + l.map(m => '<option value="' + m.id + '"' + (m.id === s.malzemeId ? ' selected' : '') + '>' + esc(m.ad + " (" + m.birim + (m.fiyat ? " · " + para(m.fiyat) : "") + ")") + '</option>').join("") + '</select>';
  };
  const durum = s => !s.malzemeId && !s.elleFiyat ? '<span class="t-cikis">Eşleşmedi</span>' : !(s.fiyat > 0) ? '<span class="t-cikis">Fiyat yok</span>' :
    s.supheli && !s.elleFiyat ? '<span class="t-cikis">Kontrol edin</span>' : s.birimFarki ? '<span class="t-cikis">Birim farkı</span>' : '<span class="ist">' + esc(s.elleFiyat ? "Elle fiyat" : s.neden) + '</span>';
  const TUR = {plaka:"Plaka", bant:"Bant", tezgah:"Tezgah", liste:"Liste"};
  const tabloHtml = () => h.satirlar.length ? '<table class="kesim-ozet adk-tablo"><thead><tr><th>ADeko</th><th>Fiyat listesinden</th><th>Miktar</th><th>Birim maliyet</th><th>Tutar</th><th></th></tr></thead><tbody>' +
    h.satirlar.map((s, i) => '<tr data-i="' + i + '"><td><span class="ist">' + TUR[s.tur] + '</span> ' + esc(s.kaynak) + (s.not ? '<div class="s2">' + esc(s.not) + '</div>' : '') + '</td><td style="min-width:180px">' + secenekler(s) + '</td>' +
      '<td data-l="Miktar (' + esc(s.birim) + ')" style="white-space:nowrap"><input class="kutu adk-miktar" inputmode="decimal" value="' + sayiYaz(s.miktar) + '"> <span class="adk-birim">' + esc(s.birim) + '</span></td>' +
      '<td data-l="Birim maliyet"><input class="kutu adk-fiyat" inputmode="decimal" value="' + sayiYaz(s.fiyat) + '"></td><td data-l="Tutar" class="adk-tutar" style="white-space:nowrap">' + para((s.miktar || 0) * (s.fiyat || 0)) + '</td><td class="adk-durum">' + durum(s) + '</td></tr>').join("") +
    '</tbody></table>' : '<div class="alt-bilgi">Hesaplanacak satır yok. Listelerin türünü ve sütunlarını kontrol edin.</div>';
  const hesap = () => ({satirlar:h.satirlar.map(s => ({malzemeId:s.malzemeId, ad:s.ad, birim:s.birim, fiyat:adkYuvarla(s.fiyat || 0), miktar:s.miktar || 0})), iscilik:st.iscilik, kar:st.kar});
  const ozetCiz = () => {
    const r = malzemeHesap(hesap());
    p.querySelector("#adkOzet").innerHTML = bilgiSatir("Malzeme", para(r.malzeme)) + bilgiSatir("İşçilik / montaj", para(st.iscilik || 0)) + bilgiSatir("Maliyet", para(r.maliyet)) +
      '<div class="bilgi-satir genel"><span style="color:var(--yazi)">Teklif fiyatı <span class="ist" style="font-weight:400">(KDV hariç, %' + (sayiYaz(st.kar) || "0") + ' kâr)</span></span><b>' + para(r.satis) + '</b></div>';
  };
  const raporCiz = () => {
    const sorun = h.rapor.filter(x => /^(Eşleşmedi|Fiyatı yok|Kontrol edin|Birim farkı)|okunmadı|sığmıyor|hesaplanmadı|kullanılmadı/.test(x)).length;
    p.querySelector("#adkRapor").innerHTML = '<details' + (sorun ? ' open' : '') + '><summary style="cursor:pointer;font-weight:600">Aktarım raporu' + (sorun ? ' · <span class="t-cikis">' + sorun + ' konu</span>' : '') + '</summary><ul class="adk-rapor">' +
      hatalar.concat(h.rapor).map(x => '<li>' + esc(x) + '</li>').join("") + '</ul></details>';
  };
  const yeniden = () => { h = adkHesapla(st); p.querySelector("#adkTablo").innerHTML = tabloHtml(); ozetCiz(); raporCiz(); };
  const kesimYazi = n => mevcutKesim ? ' <span class="ist">(iş emrindeki ' + mevcutKesim + ' satırın sonuna eklenir)</span>' : '';
  p.innerHTML = '<div class="pencere" style="max-width:860px;max-height:92vh;overflow:auto"><p>ADeko listesinden teklif</p>' +
    '<div class="alt-bilgi">ADeko\'dan aldığınız kesim listesi ve aksesuar / malzeme listesi okundu. Plaka sayısı kesim planıyla, kenar bandı parça kenarlarından, tezgah metretül / m² ile hesaplanır; fiyatlar <b>malzeme fiyat listenizden</b> gelir (KDV hariç maliyet). Eşleşmeyenleri seçin; seçimleriniz sonraki listelerde hatırlanır.</div>' +
    (ml.length ? '' : '<div class="uyari" style="margin:10px 0 0">Malzeme fiyat listeniz boş; birim maliyetleri elle yazabilir veya önce Ayarlar → Malzeme fiyat listesi\'ni doldurabilirsiniz.</div>') +
    '<div id="adkDosya">' + dosyaHtml() + '</div>' +
    '<div class="form-bolum">Maliyet</div><div id="adkTablo" style="overflow:auto">' + tabloHtml() + '</div>' +
    '<div class="iki-alan"><div><label class="etiket" for="adkIscilik">İşçilik / montaj / nakliye (₺)</label><input id="adkIscilik" class="kutu" inputmode="decimal" value=""></div>' +
      '<div><label class="etiket" for="adkKar">Kâr oranı (%)</label><input id="adkKar" class="kutu" inputmode="decimal" value="' + sayiYaz(st.kar) + '"></div></div>' +
    '<div class="toplamlar" id="adkOzet"></div><div id="adkRapor" style="margin-top:10px"></div>' +
    '<label class="etiket" for="adkAd">Teklif kalemi adı</label><input id="adkAd" class="kutu" maxlength="120" value="' + esc((deger("baslik") || "Mobilya") + " (ADeko)") + '">' +
    '<label style="display:flex;gap:8px;align-items:center;margin-top:10px;font-size:14px"><input type="checkbox" id="adkKesim"' + (mevcutKesim ? '' : ' checked') + '> Parçaları iş emrinin kesim listesine de ekle' + kesimYazi() + '</label>' +
    '<div class="hata" id="adkHata"></div><div class="buton-sira"><button class="buton ikincil" data-c="hayir">Vazgeç</button><button class="buton ikincil" data-c="rapor">' + ik("indir") + 'Raporu indir</button>' +
    '<button class="buton" data-c="ekle">' + ik("arti") + 'Teklife ekle</button></div></div>';
  p.addEventListener("input", e => {
    const t = e.target;
    if(t.id === "adkIscilik") st.iscilik = Math.max(0, sayiOku(t.value) || 0);
    else if(t.id === "adkKar") st.kar = Math.max(0, sayiOku(t.value) || 0);
    else if(t.classList.contains("adk-miktar") || t.classList.contains("adk-fiyat")){
      const tr = t.closest("tr"), s = h.satirlar[Number(tr.getAttribute("data-i"))], v = Math.max(0, sayiOku(t.value) || 0), el = st.elle[s.anahtar] = st.elle[s.anahtar] || {};
      if(t.classList.contains("adk-miktar")){ s.miktar = v; el.miktar = v; } else { s.fiyat = v; el.fiyat = v; s.elleFiyat = true; }
      tr.querySelector(".adk-tutar").textContent = para(s.miktar * s.fiyat);
    } else return;
    ozetCiz();
  });
  p.addEventListener("change", e => {
    const t = e.target;
    if(t.classList.contains("adk-m")){ const k = t.getAttribute("data-k"); st.secim[k] = t.value; delete st.elle[k]; return yeniden(); }
    if(t.classList.contains("adk-miktar") || t.classList.contains("adk-fiyat")) return yeniden();
    const ds = t.getAttribute("data-ds"), tr = t.getAttribute("data-tur"), cm = t.getAttribute("data-cm");
    if(tr != null){ const d = dosyalar[Number(tr)]; d.tur = t.value; d.elleKapali = t.value === "yok"; p.querySelector("#adkDosya").innerHTML = dosyaHtml(); return yeniden(); }
    if(cm != null){ dosyalar[Number(cm)].cm = t.value === "cm"; return yeniden(); }
    if(ds != null){ const d = dosyalar[Number(ds)]; d[t.getAttribute("data-ne") === "parca" ? "parca" : "liste"].es[t.getAttribute("data-a")] = Number(t.value); return yeniden(); }
  });
  const raporMetni = () => ["ADeko listesinden teklif — aktarım raporu", new Date().toLocaleString("tr-TR"), ""].concat(hatalar, h.rapor, ["", "Satırlar:"],
    h.satirlar.map(s => "- " + s.kaynak + " → " + (s.malzemeId || s.elleFiyat ? s.ad : "EŞLEŞMEDİ") + ": " + String(s.miktar).replace(".", ",") + " " + s.birim + " × " + para(s.fiyat) + " = " + para(s.miktar * s.fiyat))).join("\r\n");
  p.addEventListener("click", e => {
    const b = e.target.closest("[data-c]"); if(!b){ if(e.target === p) p.remove(); return; }
    const c = b.getAttribute("data-c");
    if(c === "hayir") return p.remove();
    if(c === "rapor") return dosyaIndir(raporMetni(), "adeko-aktarim-raporu.txt", "text/plain;charset=utf-8");
    const hs = hesap(), r = malzemeHesap(hs);
    if(!h.satirlar.length) return p.querySelector("#adkHata").textContent = "Aktarılacak satır yok.";
    if(!(r.satis > 0)) return p.querySelector("#adkHata").textContent = "Hiçbir satırın fiyatı yok; fiyat listesinden seçin veya birim maliyet yazın.";
    const fiyatsiz = h.satirlar.filter(s => !(s.fiyat > 0) || !(s.miktar > 0));
    const uygula = () => {
      hs.kaynak = "adeko"; hs.dosyalar = dosyalar.filter(d => d.tur !== "yok").map(d => d.ad); hs.rapor = hatalar.concat(h.rapor).slice(0, 60);
      const k = {ad:(deger("adkAd") || "ADeko teklifi").slice(0, 120), olcu:"", renk:"", adet:1, fiyat:r.satis, maliyet:r.maliyet, hesap:hs};
      if(form.ikalemler.length === 1 && !String(form.ikalemler[0].ad || "").trim()) form.ikalemler = [];
      form.ikalemler.push(k);
      if(p.querySelector("#adkKesim").checked && h.parcalar.length) form.adekoKesim = (form.adekoKesim || []).concat(h.parcalar.map(x => Object.assign({}, x, {id:yeniId()})));
      // Elle seçilen eşleştirmeler hatırlanır
      const yeni = Object.entries(st.secim).filter(([k_, v]) => adkEslesmeler()[k_] !== v);
      if(yeni.length && Y) Depo.kaydet("ayarlar", {anahtar:"adekoEslesme", deger:Object.assign({}, adkEslesmeler(), st.secim)}).catch(e => console.warn("Eşleştirme kaydedilemedi", e));
      p.remove(); ikalemleriCiz();
      bildir(h.satirlar.length + " satırdan teklif kalemi eklendi" + (form.adekoKesim ? "; parçalar kaydedince kesim listesine yazılır" : ""));
    };
    if(fiyatsiz.length) return onayla("Fiyatı olmayan " + fiyatsiz.length + " satır var", fiyatsiz.slice(0, 6).map(s => s.kaynak).join(", ") + (fiyatsiz.length > 6 ? " …" : "") + ". Bunlar teklif fiyatına 0 ₺ olarak girer; kalemin “Malzemeden hesapla” penceresinde sonra düzenleyebilirsiniz.", "Yine de ekle", uygula, false);
    uygula();
  });
  document.body.appendChild(p); ozetCiz(); raporCiz();
}
