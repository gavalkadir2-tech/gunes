// 6. aşama: 3B proje kaydı (görünüm, katmanlar, ölçüler, malzeme eşleşmeleri) ve proje paketi; doku ölçeğinin çizim birimine göre ayarlanması.
const path = require("path");
const fs = require("fs");
const {dxf} = require("./model-aktarma.test.js");

const threeRota = async (pg, o) => {
  const nm = path.dirname(o.threeKok);
  await pg.route(/cdn\.jsdelivr\.net\/npm\/(three|three-mesh-bvh|three-gpu-pathtracer)@[\d.]+\/(.*)/, r => {
    const m = r.request().url().match(/npm\/(three|three-mesh-bvh|three-gpu-pathtracer)@[\d.]+\/(.*)$/); r.fulfill({path:path.join(nm, m[1], m[2]), contentType:"application/javascript"}); });
};
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGP4//8/AAX+Av4N70a4AAAAAElFTkSuQmCC", "base64");
const mal = (id, ad, kaynak, doku) => ({id, ad, uretici:"Test", seri:"", kod:id.toUpperCase(), kategori:"MDF", renk:"#ddccbb", yuzey:"Mat", parlaklik:10, puruzluluk:60, olcek:{u:1, v:1}, yon:"Yok",
  etiketler:"", aciklama:"", kaynak, kaynakAd:kaynak === "ADeko 22" ? ad : "", doku, ek:{}, olusma:1});

module.exports = ({test}) => {
  test("Doku ölçeği çizim birimine göre: cm çizimde doku 10 kat sık tekrarlanır (zemin parkesi ve kütüphane malzemesi)", async (o, a) => {
    if(!o.threeKok) return a.dogru(true, "three.js kurulu değil, atlandı");
    const pg = await o.sayfa(); await threeRota(pg, o);
    await pg.evaluate(async m => { await Depo.kaydet("malzeme_kutuphanesi", [m]); }, mal("lak", "Lake", "Elle eklendi", {}));
    const olc = birim => pg.evaluate(async birim => {
      document.querySelectorAll(".cad").forEach(x => x.remove());
      const m = await import(new URL("cad3b.js", document.baseURI).href);
      // 4 m × 3 m zemin ve 60 × 72 kapak; birim mm ise sayılar mm, cm ise cm
      const c = birim === "cm" ? .1 : 1;
      const mk = cadMalzemeSaglayici(""); mk.dokuUrl = async () => ({renk:"data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGP4//8/AAX+Av4N70a4AAAAAElFTkSuQmCC"});
      m.cadGoster({ad:"t.dwg", ornekBirim:birim, malzeme:mk, ornek(T){
        const z = T.grup("Floor", 0xffffff); T.ucgen(z, [0, 0, 0], [4000 * c, 0, 0], [4000 * c, 3000 * c, 0]); T.ucgen(z, [0, 0, 0], [4000 * c, 3000 * c, 0], [0, 3000 * c, 0]);
        const d = T.grup("Doors", 0x00ff00); T.ucgen(d, [0, 0, 0], [600 * c, 0, 0], [600 * c, 0, 720 * c]); T.ucgen(d, [0, 0, 0], [600 * c, 0, 720 * c], [0, 0, 720 * c]);
      }});
      for(let i = 0; i < 200 && !(document.querySelector(".cad") || {}).katmanYuzeyleri; i++) await new Promise(r => setTimeout(r, 50));
      const k = document.querySelector(".cad"); await k.malzemeAta("Doors", "lak");
      const aralik = ad => { const u = k.katmanYuzeyleri(ad)[0].geometry.getAttribute("uv").array; let mn = Infinity, mx = -Infinity; for(let i = 0; i < u.length; i += 2){ mn = Math.min(mn, u[i]); mx = Math.max(mx, u[i]); } return Math.round((mx - mn) * 1000) / 1000; };
      return {zemin:aralik("Floor"), kapak:aralik("Doors"), mm:k.dataset.mmBirim};
    }, birim);
    const mm = await olc("mm"), cm = await olc("cm");
    a.esit(mm, {zemin:Math.round(4000 / 1200 * 1000) / 1000, kapak:.6, mm:"1"}, "mm çizim");
    a.esit(cm, {zemin:mm.zemin, kapak:.6, mm:"10"}, "cm çizimde de doku aynı gerçek boyutta (10 kat büyük değil)");
    await pg.kapat();
  });

  test("Proje kaydı: ölçüler ilk açılışta, görünüm / katmanlar / tel kafes kaydedilir ve geri gelir; malzeme seçimiyle birleşir; katalogda görünür; proje paketi", async (o, a) => {
    if(!o.threeKok || !o.kutuphane.zip) return a.dogru(true, "three.js / JSZip kurulu değil, atlandı");
    const pg = await o.sayfa({bulut:true}); await threeRota(pg, o);
    await pg.route(/\/g1_Mutfak\.dxf$/, r => r.fulfill({body:Buffer.from(dxf, "base64"), contentType:"application/octet-stream"}));
    await pg.route(/\/(lak|ege)_renk\.png$/, r => r.fulfill({body:PNG, contentType:"image/png"}));
    await pg.evaluate(async ([m1, m2]) => {
      await Depo.kaydet("katalog", {id:"p1", baslik:"Akdima mutfak", kategori:"Mutfak", olusma:1});
      await Depo.kaydet("katalog_gorseller", {id:"g1", projeId:"p1", ad:"Mutfak.dxf", tur:"image/vnd.dxf", boyut:1234, yol:"katalog/p1/g1_Mutfak.dxf", sira:10, olusma:1});
      await Depo.kaydet("malzeme_kutuphanesi", [m1, m2]);
    }, [mal("lak", "Beyaz lake", "Elle eklendi", {renk:"malzeme/lak/lak_renk.png"}), mal("ege", "001Beyaz Lak EgePres", "ADeko 22", {renk:"malzeme/ege/ege_renk.png"})]);
    const bekle = (n, fn, arg, op) => pg.waitForFunction(fn, arg, op).catch(async e => { throw new Error("Adım " + n + ": " + e.message.split("\n")[0] + " " + await pg.evaluate(() => JSON.stringify([...document.querySelectorAll(".cad")].map(x => x.dataset)))); });
    const deger = () => pg.evaluate(() => JSON.parse(JSON.stringify((veri.ayarlar.find(x => x.anahtar === "cadMalzeme:g1") || {}).deger || null)));
    const ac = async () => {
      await pg.evaluate(() => { document.querySelectorAll(".cad").forEach(x => x.remove()); EYLEM.cadKatalog(null, "g1"); });
      await bekle(1, () => { const k = document.querySelector(".cad"); return k && k.querySelector("canvas") && k.projeDurumu; }, null, {timeout:20000});
    };
    await ac();
    a.dogru(await pg.isVisible('.cad [data-m="proje"]'), "Proje düğmesi");
    // İlk açılışta ölçüler kendiliğinden kaydedilir
    await bekle(2, () => document.querySelector(".cad").dataset.projeKayit === "tamam", null, {timeout:15000})
      .catch(async e => { throw new Error("Otomatik kayıt yok: " + await pg.evaluate(() => JSON.stringify(document.querySelector(".cad").dataset))); });
    let d = await deger();
    a.esit(d.durum.olculer, {en:1300, derinlik:620, yukseklik:740, birim:"mm", mm:[1300, 620, 740]});
    a.dogru(d.durum.otomatik === true && d.durum.ozet.bicim === "DXF" && d.durum.ozet.yuzey === 36, JSON.stringify(d.durum.ozet));
    // Kullanıcı değişiklikleri: Tezgah gizlenir, tel kafes, üst görünüm; malzeme: Kapak → lake (elle), Gövde → ADeko malzemesi
    await pg.click('.cad [data-m="katman"]'); await pg.uncheck('.cad-katman input[data-k="Tezgah"]');
    await pg.click('.cad [data-m="tel"]'); await pg.click('.cad [data-g="ust"]');
    await pg.evaluate(async () => { const k = document.querySelector(".cad"); await k.malzemeAta("Kapak", "lak"); await k.malzemeAta("Gövde", "ege"); });
    await bekle(3, () => document.querySelector(".cad").dataset.malzemeKayit === "tamam", null, {timeout:15000});
    await pg.click('.cad [data-m="proje"]');
    a.dogru(/1300 × 620 × 740 mm/.test(await pg.textContent(".cad-proje")), "Panelde ölçüler");
    a.dogru(/Kapak[\s\S]*Beyaz lake · LAK · Elle seçildi/.test(await pg.textContent(".cad-proje")), "Panelde eşleşmeler");
    await pg.click('.cad-proje [data-cp="kaydet"]');
    await bekle(4, () => document.querySelector(".cad").dataset.projeKayit === "tamam" && /Kaydedildi/.test(document.querySelector(".cad-proje .cp-durum").textContent), null, {timeout:15000});
    d = await deger();
    a.esit(d.durum.katmanlar, {Tezgah:false}); a.esit(d.durum.tel, true); a.esit(d.durum.sunum, true);
    a.esit(d.katmanlar, {Kapak:"lak", "Gövde":"ege"}, "Malzeme seçimleri korunur (aynı kayıtta birleşir)");
    a.esit(Object.keys(d.durum.malzemeler).sort(), ["Gövde", "Kapak"]);
    a.dogru(d.projeZaman > 0 && d.projeKaydeden !== undefined && !d.durum.otomatik);
    const kamera = d.durum.kamera;
    // Malzeme değişikliği proje durumunu silmez
    await pg.evaluate(() => document.querySelector(".cad").malzemeAta("Kapak", "-"));
    await bekle(5, () => document.querySelector(".cad").dataset.malzemeKayit === "tamam", null, {timeout:15000});
    d = await deger(); a.esit(d.katmanlar.Kapak, "-"); a.esit(d.durum.katmanlar, {Tezgah:false}, "Durum silinmedi");
    // Yeniden açılınca geri gelir
    await ac();
    await bekle(6, () => document.querySelector(".cad").dataset.projeYuklendi === "1", null, {timeout:15000});
    const g = await pg.evaluate(() => { const k = document.querySelector(".cad"), s = k.projeDurumu(); return {katmanlar:s.katmanlar, tel:s.tel, kamera:s.kamera, telDugme:k.querySelector('[data-m="tel"]').classList.contains("acik")}; });
    a.esit(g, {katmanlar:{Tezgah:false}, tel:true, kamera, telDugme:true}, "Geri yüklenen durum");
    // Katalog sayfasında çizim satırı
    await pg.evaluate(() => document.querySelectorAll(".cad").forEach(x => x.remove()));
    await pg.git("proje/p1");
    const satir = await pg.textContent("main");
    a.dogru(/1300 × 620 × 740 mm/.test(satir) && /1 malzeme eşleşmesi/.test(satir) && /kaydedildi/.test(satir), satir.slice(0, 600));
    // Proje paketi
    await ac(); await pg.click('.cad [data-m="proje"]');
    await pg.evaluate(() => document.querySelector(".cad").malzemeAta("Kapak", "lak"));
    const [ind] = await Promise.all([pg.waitForEvent("download"), pg.click('.cad-proje [data-cp="paket"]')]);
    a.esit(ind.suggestedFilename(), "Mutfak-proje.zip");
    const JSZip = require("jszip");
    const z = await JSZip.loadAsync(fs.readFileSync(await ind.path()));
    const adlar = Object.keys(z.files).filter(n => !z.files[n].dir).sort();
    a.dogru(adlar.includes("orijinal/Mutfak.dxf") && adlar.includes("proje.json") && adlar.includes("onizleme.jpg") && adlar.includes("aktarim-raporu.txt"), adlar.join(", "));
    a.dogru(Buffer.from(await z.file("orijinal/Mutfak.dxf").async("uint8array")).equals(Buffer.from(dxf, "base64")), "Orijinal dosya bayt bayt aynı");
    const pj = JSON.parse(await z.file("proje.json").async("string"));
    a.esit([pj.bicim, pj.olculer.mm, pj.dosya.baslik, pj.dosya.yer, pj.gorunum.katmanlar], ["gunes-mobilya-3b-proje", [1300, 620, 740], "Akdima mutfak", "katalog", {Tezgah:false}]);
    a.esit(pj.malzemeEslesmeleri.Kapak.id, "lak");
    const lak = pj.malzemeler.find(m => m.id === "lak"), ege = pj.malzemeler.find(m => m.id === "ege");
    a.dogru(lak.dokular.renk.pakette && adlar.includes(lak.dokular.renk.dosya), "Kütüphane dokusu pakette: " + JSON.stringify(lak.dokular));
    a.esit(ege.dokular.renk, {dosya:"ege_renk.png", pakette:false, neden:"ADeko lisanslı doku, pakete konmadı"});
    a.dogru(!adlar.some(n => /ege/.test(n)), "ADeko dokusu pakette yok");
    a.dogru(pj.notlar.some(n => /lisans/.test(n)));
    await pg.kapat();
  });
};
