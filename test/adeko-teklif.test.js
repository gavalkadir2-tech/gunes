// ADeko listelerinden teklif: parça (kesim) listesi + aksesuar listesi → plaka, bant, tezgah, aksesuar maliyeti → teklif kalemi
const ornekVeri = require("./ornek-veri");
const PARCA = "﻿Modül;Parça Adı;Malzeme;Boy;En;Adet;Uzun Bant;Kısa Bant\n" +
  "Alt 60;Yan;18 mm Beyaz Sunta;72;56;2;1;0\nAlt 60;Kapak;18mm beyaz sunta;71,6;59,6;1;2;2\nAlt 60;Arkalık;8 mm Duralit;71,6;59,6;1;0;0\n" +
  "Tezgah;Tezgah;Kuvars Beyaz 20 mm;240;60;1;0;0\nToplam;;;;;5;;\n";
const hazirla = async ([parca]) => {
  await Depo.kaydet("ayarlar", {anahtar:"malzemeler", deger:malzemeListesi().concat([
    {id:"mz4", ad:"Kenar bandı 0,8 mm", birim:"mtül", fiyat:6, min:0}, {id:"mz5", ad:"Kuvars tezgah", birim:"mtül", fiyat:4000, min:0},
    {id:"mz6", ad:"Kulp 128 mm KLP-128", birim:"adet", fiyat:35, min:0}])});
  // Aksesuar listesi Excel olarak (ADeko raporu gibi: üstte başlık satırı, sonda toplam)
  const X = await kutuphane("xlsx"), wb = X.utils.book_new();
  X.utils.book_append_sheet(wb, X.utils.aoa_to_sheet([["AKSESUAR LİSTESİ"], ["Kod", "Açıklama", "Miktar", "Birim"], ["KLP-128", "Kulp 128", "4", "Ad"], ["", "Menteşe", "8", "adet"],
    ["ZZ-9", "Bilinmeyen aksesuar", "2", "Ad"], ["", "Toplam", "14", ""]]), "Aksesuar");
  const xl = new File([X.write(wb, {bookType:"xlsx", type:"array"})], "aksesuar.xlsx");
  const sahte = new File(["bu bir excel degil"], "sahte.xlsx");
  const l = [], hata = [];
  for(const f of [new File([parca], "kesim.csv", {type:"text/csv"}), xl, sahte]){ try{ l.push(...await adkDosyaOku(f)); }catch(e){ hata.push(hataMesaji(e)); } }
  window.__adk = {l, hata};
  return {turler:l.map(x => adkListeTani(x).tur), hata};
};
module.exports = ({test}) => {
  test("ADeko listelerinden teklif: plaka, bant, tezgah, aksesuar; eşleşmeyenler raporda; seçim hatırlanır; parçalar kesim listesine", async (o, a) => {
    const pg = await o.sayfa(); await pg.evaluate(ornekVeri);
    await pg.git("is-form/i2");
    const r0 = await pg.evaluate(hazirla, [PARCA]);
    a.esit(r0.turler, ["parca", "liste"], "Liste türleri tanınır");
    a.dogru(r0.hata.length === 1 && /içeriği Excel değil/.test(r0.hata[0]), "Sahte Excel reddedilir: " + r0.hata);
    a.dogru(await pg.isVisible('[data-is="adekoTeklif"]'), "İş emri formunda ADeko listesinden düğmesi");
    await pg.evaluate(() => adkPencere(window.__adk.l, window.__adk.hata));
    await pg.waitForSelector(".adk-tablo");
    const satir = () => pg.evaluate(() => [...document.querySelectorAll(".adk-tablo tbody tr")].map(tr => ({ad:tr.cells[0].textContent, m:tr.querySelector(".adk-m").value,
      miktar:tr.querySelector(".adk-miktar").value, fiyat:tr.querySelector(".adk-fiyat").value, durum:tr.cells[5].textContent})));
    const s = await satir();
    const bul_ = re => s.find(x => re.test(x.ad)) || {};
    // Beklenen plaka sayıları uygulamanın kesim planıyla
    const bek = await pg.evaluate(() => { const n = (mid, ps) => Object.values(kesimHesapla(ps.map(p => Object.assign({}, p, {malzemeId:mid})), {testere:4, pay:10, yontem:"kolay"}))[0].plakalar.length;
      return {sunta:n("mz1", [{en:560, boy:720, adet:2}, {en:596, boy:716, adet:1}]), duralit:n("mz2", [{en:596, boy:716, adet:1}])}; });
    a.esit([bul_(/Beyaz Sunta/).m, bul_(/Beyaz Sunta/).miktar], ["mz1", String(bek.sunta)], "18 mm sunta (iki yazılış tek malzeme) eşleşir, plaka sayısı");
    a.esit([bul_(/Duralit/).m, bul_(/Duralit/).miktar], ["mz2", String(bek.duralit)], "Duralit");
    a.esit([bul_(/Kenar bandı/).m, bul_(/Kenar bandı/).miktar], ["mz4", "4,5"], "Kenar bandı: 4,064 m + %10 → 4,5 mtül");
    a.esit([bul_(/Kuvars/).m, bul_(/Kuvars/).miktar], ["mz5", "2,4"], "Tezgah metretül, plakaya katılmaz");
    a.esit([bul_(/Kulp/).m, bul_(/Kulp/).miktar, bul_(/Kulp/).durum], ["mz6", "4", "Ürün kodu"], "Kulp ürün koduyla eşleşir");
    a.esit([bul_(/Menteşe/).m, bul_(/Menteşe/).miktar], ["mz3", "8"], "Menteşe adla eşleşir");
    a.esit([bul_(/Bilinmeyen/).m, bul_(/Bilinmeyen/).durum], ["", "Eşleşmedi"], "Eşleşmeyen satır işaretlenir");
    if(process.env.EKRAN) await pg.screenshot({path:require("path").join(process.env.EKRAN, "adeko-teklif.png")});
    const rapor = await pg.textContent("#adkRapor");
    a.dogru(/Eşleşmedi: Bilinmeyen aksesuar/.test(rapor) && /satır okunmadı/.test(rapor) && /toplam satırı/.test(rapor) && /sahte\.xlsx/.test(rapor), "Rapor: eşleşmeyen, okunmayan satırlar, reddedilen dosya");
    a.dogru(await pg.evaluate(() => !!document.querySelector("#adkRapor details[open]")), "Sorun varsa rapor açık gelir");
    // Eşleşmeyeni elle seç: Menteşe
    await pg.evaluate(() => { const tr = [...document.querySelectorAll(".adk-tablo tbody tr")].find(t => /Bilinmeyen/.test(t.cells[0].textContent)); const s = tr.querySelector(".adk-m"); s.value = "mz3"; s.dispatchEvent(new Event("change", {bubbles:true})); });
    a.esit((await satir()).find(x => /Bilinmeyen/.test(x.ad)).durum, "Siz seçtiniz", "Elle seçim");
    await pg.fill("#adkIscilik", "5000"); await pg.fill("#adkKar", "30");
    const bekFiyat = await pg.evaluate(() => { const s = [...document.querySelectorAll(".adk-tablo tbody tr")].reduce((t, tr) => t + sayiOku(tr.querySelector(".adk-miktar").value) * sayiOku(tr.querySelector(".adk-fiyat").value), 0);
      return Math.round((s + 5000) * 1.3 * 100) / 100; });
    a.dogru(await pg.isChecked("#adkKesim"), "Kesim listesi boşken parçalar varsayılan olarak eklenir");
    await pg.click('.perde [data-c="ekle"]');
    await pg.waitForTimeout(300);
    const k = await pg.evaluate(() => form.ikalemler[form.ikalemler.length - 1]);
    a.esit(k.ad, "Gardırop teklifi (ADeko)", "Kalem adı");
    a.esit(Math.round(k.fiyat * 100) / 100, bekFiyat, "Teklif fiyatı = (malzeme + işçilik) × (1 + kâr)");
    a.esit(k.hesap.satirlar.length, 7, "Hesap satırları kalemde (Malzemeden hesapla ile düzenlenebilir)");
    a.dogru(k.hesap.kaynak === "adeko" && k.hesap.rapor.length > 3, "Kaynak ve rapor kalemde saklanır");
    // Malzemeden hesapla penceresi bu kalemi açar
    await pg.evaluate(i => EYLEM.kalemHesap(null, i), await pg.evaluate(() => form.ikalemler.length - 1));
    a.esit(await pg.$$eval(".perde #hSatir .kalem", l => l.length), 7, "Malzemeden hesapla satırları gösterir");
    await pg.click('.perde [data-k="kapat"]');
    // Kaydet: parçalar kesim listesine, not düşülür
    await pg.click('[data-is="isKaydet"]');
    await pg.waitForTimeout(500);
    const ie = await pg.evaluate(() => { const i = bul("is_emirleri", "i2"); return {kesim:(i.kesim.parcalar || []).map(p => [p.ad, p.en, p.boy, p.adet, p.malzemeId, p.bantU, p.bantK]),
      kalem:i.kalemler.find(x => /ADeko/.test(x.ad)), not:isNotlari("i2").map(n => n.metin || n.yazi || "").join("|"), es:adkEslesmeler()}; });
    a.esit(ie.kesim, [["Alt 60 · Yan", 560, 720, 2, "mz1", 1, 0], ["Alt 60 · Kapak", 596, 716, 1, "mz1", 2, 2], ["Alt 60 · Arkalık", 596, 716, 1, "mz2", 0, 0]], "Kesim listesi (tezgah hariç)");
    a.dogru(ie.kalem && ie.kalem.hesap && ie.kalem.maliyet > 0, "Kalem hesabıyla kaydedilir");
    a.dogru(/ADeko listesinden 3 satır parça/.test(ie.not), "İş emrine not: " + ie.not);
    a.dogru(Object.values(ie.es).includes("mz3"), "Elle eşleştirme hatırlanır");
    // Yeni listede hatırlanan eşleştirme
    await pg.git("is-form/i2");
    await pg.evaluate(hazirla, [PARCA]);
    await pg.evaluate(() => adkPencere(window.__adk.l, []));
    const s2 = await satir();
    a.esit([s2.find(x => /Bilinmeyen/.test(x.ad)).m, s2.find(x => /Bilinmeyen/.test(x.ad)).durum], ["mz3", "Önceki eşleştirme"], "Sonraki listede hatırlanan eşleştirme");
    a.dogru(!(await pg.isChecked("#adkKesim")), "Kesim listesi doluyken parça ekleme varsayılan kapalı");
    await pg.click('.perde [data-c="hayir"]');
    await pg.kapat();
  });

  test("ADeko listesinden teklif: telefonda pencere sığar; Windows-1254 CSV okunur", async (o, a) => {
    const pg = await o.sayfa({boyut:{width:390, height:800}}); await pg.evaluate(ornekVeri);
    await pg.git("is-form/i2");
    const r = await pg.evaluate(async () => {
      // "Parça Adı;Boy;En;Adet;Malzeme" + "Kapı;72;40;1;Meşe" Windows-1254 ile (ç, ı, ş tek bayt)
      const yazi = "Parça Adı;Boy;En;Adet;Malzeme\nKapı;720;400;1;18 mm beyaz sunta\nÇekmece önü;400;150;2;18 mm beyaz sunta\n";
      const tablo = {"ç":0xe7, "ı":0xfd, "ş":0xfe, "Ç":0xc7, "ö":0xf6}, b = new Uint8Array([...yazi].map(c => tablo[c] || c.charCodeAt(0)));
      const l = await adkDosyaOku(new File([b], "ansi.csv"));
      adkPencere(l.map(adkListeTani), []);
      return l[0].satirlar.map(x => x[0]);
    });
    a.esit(r, ["Parça Adı", "Kapı", "Çekmece önü"], "Türkçe karakterler");
    await pg.waitForSelector(".adk-tablo");
    const w = await pg.evaluate(() => ({sayfa:document.documentElement.scrollWidth, gen:document.documentElement.clientWidth, pencere:document.querySelector(".perde .pencere").getBoundingClientRect().right}));
    a.dogru(w.sayfa <= w.gen + 1 && w.pencere <= w.gen + 1, "Sayfa yatay taşmaz: " + JSON.stringify(w));
    if(process.env.EKRAN) await pg.screenshot({path:require("path").join(process.env.EKRAN, "adeko-teklif-telefon.png"), fullPage:false});
    await pg.kapat();
  });
};
