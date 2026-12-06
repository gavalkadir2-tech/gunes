// Malzeme kütüphanesi (js/24): ADeko .xmat / .xinfo aktarımı, dosya türü denetimi, aktarım raporu, elle ekleme, arama ve süzme.
// Gerçek (lisanslı) ADeko dosyaları kullanılmaz: tüm dosyalar test sırasında yapay olarak üretilir.

// Tarayıcıda yapay ADeko dosyaları üretir; [{name, mimeType, b64}] döndürür
const dosyalariUret = () => (async () => {
  const resim = async (en, boy, renk, tur) => {
    const c = document.createElement("canvas"); c.width = en; c.height = boy; const g = c.getContext("2d");
    const d = g.createImageData(en, boy);
    for(let i = 0; i < d.data.length; i += 4){ const r = typeof renk === "function" ? renk(i / 4) : renk; d.data.set(r, i); }
    g.putImageData(d, 0, 0);
    return new Promise(r => c.toBlob(r, tur || "image/png", .9));
  };
  const metin = s => new Blob([s], {type:"text/plain"});
  const xmat = (renk, spec, norm, olcek) => '<?xml version="1.0"?>\n<material version="6.1">\n  <color>' + renk + '</color>\n' + (spec ? '  <specular>' + spec + '</specular>\n' : '') +
    (norm ? '  <normal>' + norm + '</normal>\n' : '') + '  <transform>\n    <rotation>1 0 0 0 1 0 0 0 1</rotation>\n    <translation>0 0 0</translation>\n    <scale>' + olcek + '</scale>\n  </transform>\n' +
    '  <isTranslucent>false</isTranslucent>\n  <hint/>\n</material>';
  const l = {
    "001Beyaz Lak EgePres.xmat": metin(xmat("001Beyaz Lak EgePres_color.png", "001Beyaz Lak EgePres_specular.png", "001Beyaz Lak EgePres_normal.png", "2.5 2.5 1")),
    "001Beyaz Lak EgePres.xinfo": metin('<info version="1"><tags>Egepres Lake</tags><grain>none</grain><code>EP-001 B</code><name/></info>'),
    "001Beyaz Lak EgePres_color.png": await resim(1, 1, [245, 245, 240, 255]),
    "001Beyaz Lak EgePres_specular.png": await resim(1, 1, [100, 100, 100, 229]),
    "001Beyaz Lak EgePres_normal.png": await resim(1, 1, [128, 128, 255, 255]),
    "004 ash brown.xmat": metin(xmat("004 ash brown_color.jpg", "004 ash brown_specular.png", "", "1 1.5 1")),
    "004 ash brown.xinfo": metin('<info><tags>Wood</tags><grain>yy</grain><code></code><name>Dişbudak kahve</name></info>'),
    "004 ash brown_color.jpg": await resim(64, 64, i => (i % 7 < 3 ? [120, 80, 50, 255] : [100, 66, 40, 255]), "image/jpeg"),
    "004 ash brown_thumb.png": await resim(32, 32, [110, 72, 45, 255]),
    "sahte.png": metin("bu bir resim değil"),
    "notlar.txt": metin("ADeko notları"),
    "yetim.xinfo": metin('<info><tags>x</tags><grain>none</grain></info>'),
    "bozuk.xmat": metin("<material><color>eksik"),
    "kullanilmayan.png": await resim(2, 2, [0, 0, 0, 255])
  };
  const tur = ad => /\.png$/.test(ad) ? "image/png" : /\.jpe?g$/.test(ad) ? "image/jpeg" : "application/octet-stream";
  const sonuc = [];
  for(const [ad, b] of Object.entries(l)){
    const u = new Uint8Array(await b.arrayBuffer()); let s = ""; u.forEach(x => { s += String.fromCharCode(x); });
    sonuc.push({name:ad, mimeType:tur(ad), b64:btoa(s)});
  }
  return sonuc;
})();
const dosyalar = l => l.map(d => ({name:d.name, mimeType:d.mimeType, buffer:Buffer.from(d.b64, "base64")}));

const temelTestler = ({test}) => {
  test("ADeko aktarımı: .xmat/.xinfo okunur, dosya türleri denetlenir, rapor gösterilir, kütüphaneye ayrı kopya eklenir", async (o, a) => {
    const pg = await o.sayfa({bulut:true});
    await pg.evaluate(() => { window.__yuklenen = []; const f = sb.storage.from.bind(sb.storage);
      sb.storage.from = b => Object.assign(f(b), {upload:async (y, dosya, op) => { window.__yuklenen.push({y, tur:op.contentType, boyut:dosya.size}); return {error:null}; }}); });
    const uret = await pg.evaluate(dosyalariUret);
    await pg.git("malzeme-aktar");
    a.dogru(await pg.isVisible("text=ADeko dosyaları yalnız okunur"), "Özgün dosyaların değiştirilmeyeceği yazmalı");
    await pg.setInputFiles("#aDosya", dosyalar(uret));
    await pg.waitForSelector(".aktarim-liste", {timeout:15000});
    const on = await pg.evaluate(() => aktarim.malzemeler.map(m => ({ad:m.ad, kat:m.kategori, ur:m.uretici, kod:m.kod || "", yon:m.yon, yuzey:m.yuzey, p:m.parlaklik, r:m.puruzluluk, o:m.olcek, sec:m.sec})));
    a.esit(on.length, 2, "İki geçerli malzeme bulunmalı");
    const lak = on.find(m => m.ad === "001Beyaz Lak EgePres"), ag = on.find(m => m.ad === "Dişbudak kahve");
    a.esit([lak.kat, lak.ur, lak.kod, lak.yon, lak.o], ["Lake", "Egepres", "EP-001 B", "Yok", {u:2.5, v:2.5}], "Lake malzemesi alanları");
    a.yakin(lak.p, 39, "Parlaklık (specular RGB 100)", 2); a.yakin(lak.r, 10, "Pürüzlülük (specular alfa 229)", 3);
    a.esit(lak.yuzey, "Parlak");
    a.esit([ag.kat, ag.yon, ag.o, ag.yuzey], ["Ahşap", "Dikey", {u:1, v:1.5}, "Mat"], "Ahşap malzemesi: ad xinfo'dan, damar dikey, specular yok → varsayılan");
    // Rapor: hiçbir sorun sessizce geçilmez
    const rap = await pg.textContent(".aktarim-rapor");
    [["sahte.png", "gerçek bir PNG resmi değil"], ["notlar.txt", "desteklenmeyen tür"], ["yetim.xinfo", ".xmat dosyası olmadığı"], ["bozuk.xmat", "XML bozuk"],
     ["kullanilmayan.png", "hiçbir .xmat"], ["004 ash brown", "004 ash brown_specular.png bulunamadı"], ["Parlaklık", "tahmin edildi"]].forEach(([d, m]) =>
      a.dogru(rap.indexOf(d) >= 0 && rap.indexOf(m) >= 0, "Raporda olmalı: " + d + " / " + m));
    // Üretici düzeltilip aktarılır
    await pg.fill('[data-aktar="1|uretici"]', "AGT"); await pg.dispatchEvent('[data-aktar="1|uretici"]', "change");
    await pg.click('[data-is="aktarimBaslat"]');
    await pg.waitForSelector("text=Aktarım tamamlandı", {timeout:15000});
    const k = await pg.evaluate(() => veri.malzeme_kutuphanesi.map(m => ({ad:m.ad, ur:m.uretici, kaynak:m.kaynak, kAd:m.kaynakAd, doku:Object.keys(m.doku).sort(), kucuk:/^data:image\/jpeg/.test(m.doku.kucuk || ""),
      renk:m.renk, olcek:m.ek.adeko.xmat.scale, tahmin:m.ek.tahmin})).sort((x, y) => x.ad.localeCompare(y.ad)));
    a.esit(k.map(m => [m.ad, m.ur, m.kaynak, m.kAd]), [["001Beyaz Lak EgePres", "Egepres", "ADeko 22", "001Beyaz Lak EgePres"], ["Dişbudak kahve", "AGT", "ADeko 22", "004 ash brown"]]);
    a.esit(k[0].doku, ["kucuk"], "1×1 düz dokular dosya olarak yüklenmez (değerler kayıtta)");
    a.esit(k[1].doku, ["kucuk", "renk"], "Ahşap renk dokusu yüklenir");
    a.dogru(k[0].kucuk && k[1].kucuk, "Kart önizlemesi");
    a.esit([k[0].renk, k[0].olcek, k[0].tahmin], ["#f5f5f0", "2.5 2.5 1", true], "Ortalama renk ve ham ADeko ölçeği saklanmalı");
    const yuk = await pg.evaluate(() => window.__yuklenen);
    a.esit(yuk.length, 1); a.dogru(/^malzeme\/[\w]+\/renk_\w+\.jpg$/.test(yuk[0].y) && yuk[0].tur === "image/jpeg", "Özel depoda malzeme/<id>/ altına: " + yuk[0].y);
    a.dogru(await pg.evaluate(() => (__db.malzeme_kutuphanesi || []).length === 2 && __db.malzeme_kutuphanesi[0].kaynak_ad !== undefined), "Veritabanına snake_case sütunlarla yazılmalı");
    // Aynı dosyalar yeniden seçilince "kütüphanede var" olarak seçilmeden gelir
    await pg.click('[data-is="aktarimIptal"]');
    await pg.setInputFiles("#aDosya", dosyalar(uret));
    await pg.waitForSelector(".aktarim-liste", {timeout:15000});
    a.esit(await pg.evaluate(() => aktarim.malzemeler.map(m => [m.sec, !!m.mevcut])), [[false, true], [false, true]], "Tekrar aktarımda çift kayıt önlenmeli");
    a.dogru(/kütüphanede var/.test(await pg.textContent(".aktarim-liste")), "Mevcut uyarısı");
    // Kütüphane ekranı ve kart
    await pg.git("malzemekutuphanesi");
    a.esit(await pg.locator(".malzeme-izgara .proje-kart").count(), 2);
    const id = await pg.evaluate(() => veri.malzeme_kutuphanesi.find(m => m.uretici === "AGT").id);
    await pg.git("malzeme/" + id);
    const t = await pg.textContent("main");
    a.dogru(/Dişbudak kahve/.test(t) && /AGT/.test(t) && /Dikey/.test(t) && /Özgün ADeko bilgileri/.test(t), "Malzeme kartı");
    await pg.kapat();
  });

  test("20 MB'tan büyük doku alınır; yüklemeden önce 2048 piksele küçültülür, PNG saydamlığı korunur", async (o, a) => {
    const pg = await o.sayfa({bulut:true});
    const r = await pg.evaluate(async () => {
      window.__yuklenen = []; const f = sb.storage.from.bind(sb.storage);
      sb.storage.from = b => Object.assign(f(b), {upload:async (y, dosya) => { window.__yuklenen.push({y, dosya}); return {error:null}; }});
      // 3000×3000 gürültülü, yarı saydam PNG (sıkışmaz, 20 MB'tan büyük)
      const c = document.createElement("canvas"); c.width = 3000; c.height = 3000; const g = c.getContext("2d"), d = g.createImageData(3000, 3000);
      for(let i = 0; i < d.data.length; i += 65536) crypto.getRandomValues(d.data.subarray(i, i + 65536));
      for(let i = 3; i < d.data.length; i += 4) d.data[i] = 200;
      g.putImageData(d, 0, 0);
      const png = await new Promise(r => c.toBlob(r, "image/png"));
      const xmat = '<material version="6.1"><color>Buyuk_color.png</color><transform><scale>1 1 1</scale></transform></material>';
      const s = await adekoOku([new File([xmat], "Buyuk.xmat"), new File([png], "Buyuk_color.png", {type:"image/png"})]);
      aktarim = s; await new Promise(r => { EYLEM.aktarimBaslat(null); const i = setInterval(() => { if(aktarim.sonuc){ clearInterval(i); r(); } }, 100); });
      const y = window.__yuklenen[0], bmp = await createImageBitmap(y.dosya, {premultiplyAlpha:"none"});
      const k = document.createElement("canvas"); k.width = 1; k.height = 1; const kg = k.getContext("2d"); kg.drawImage(bmp, 0, 0, 1, 1, 0, 0, 1, 1);
      return {kaynakMB:Math.round(png.size / 1048576), hata:s.rapor.filter(x => x.tur === "hata").length, eklenen:aktarim.sonuc.eklenen, yol:y.y, tur:y.dosya.type, en:bmp.width, boy:bmp.height, alfa:kg.getImageData(0, 0, 1, 1).data[3]};
    });
    a.dogru(r.kaynakMB > 20, "Kaynak resim 20 MB'tan büyük olmalı: " + r.kaynakMB);
    a.esit([r.hata, r.eklenen, r.tur, r.en, r.boy], [0, 1, "image/png", 2048, 2048], "Reddedilmeden aktarılıp küçültülmeli");
    a.dogru(/\.png$/.test(r.yol) && Math.abs(r.alfa - 200) <= 3, "PNG saydamlığı korunmalı: " + JSON.stringify(r));
    await pg.kapat();
  });

  test("ZIP içinden ADeko aktarımı ve ZIP imza denetimi", async (o, a) => {
    if(!o.kutuphane.zip) return a.dogru(true, "jszip kurulu değil, atlandı");
    const pg = await o.sayfa();
    const uret = await pg.evaluate(dosyalariUret);
    const r = await pg.evaluate(async l => {
      await jszipYukle();
      const z = new JSZip(), kl = z.folder("materials").folder("Lake");
      l.filter(d => /EgePres/.test(d.name)).forEach(d => kl.file(d.name, Uint8Array.from(atob(d.b64), c => c.charCodeAt(0))));
      z.file("materials/Thumbs.db", "x");
      const zip = new File([await z.generateAsync({type:"blob"})], "adeko.zip"), sahte = new File(["merhaba"], "sahte.zip");
      const s = await adekoOku([zip, sahte]);
      return {ad:s.malzemeler.map(m => m.ad), kat:s.malzemeler.map(m => m.kategori), rapor:s.rapor.map(x => x.tur + ":" + x.dosya + ":" + x.mesaj)};
    }, uret);
    a.esit([r.ad, r.kat], [["001Beyaz Lak EgePres"], ["Lake"]]);
    a.dogru(r.rapor.some(x => /^hata:sahte\.zip:.*gerçek bir ZIP/.test(x)), "Sahte ZIP reddedilmeli: " + r.rapor.join(" | "));
    a.dogru(r.rapor.some(x => /desteklenmeyen tür.*Thumbs\.db/.test(x)), "ZIP içindeki desteklenmeyen dosya raporlanmalı");
    await pg.kapat();
  });

  test("Elle malzeme ekleme (AGT, Kastamonu Entegre …), ürün koduyla arama, süzme; katalog ekranı bozulmaz", async (o, a) => {
    const pg = await o.sayfa();
    await pg.git("katalog");
    a.dogru(await pg.isVisible('[data-git="malzemekutuphanesi"]'), "Katalogda kütüphane girişi");
    a.dogru(await pg.isVisible('[data-is="cadYerel"]') && await pg.isVisible('[data-is="katalogSunum"]'), "Katalogdaki mevcut düğmeler yerinde");
    await pg.click('[data-git="malzemekutuphanesi"]'); await pg.waitForTimeout(150);
    a.dogru(/henüz malzeme yok/.test(await pg.textContent("main")), "Boş kütüphane");
    const ekle = async (ad, ur, kod, kat, yuzey) => {
      await pg.git("malzeme-form/-");
      await pg.fill("#mAd", ad); await pg.fill("#mUretici", ur); await pg.fill("#mKod", kod);
      await pg.click('.secenekler[data-ad="kategori"] [data-deger="' + kat + '"]');
      await pg.click('.secenekler[data-ad="yuzey"] [data-deger="' + yuzey + '"]');
      await pg.click('[data-is="malzemeKaydet"]'); await pg.waitForTimeout(250);
    };
    await ekle("Antrasit mat", "AGT", "AGT 715", "MDF", "Süper mat");
    a.dogru(/^#malzeme\//.test(await pg.evaluate(() => location.hash)), "Kayıttan sonra malzeme kartı açılmalı");
    await ekle("Beyaz suntalam", "Kastamonu Entegre", "KE-1010", "Suntalam", "Mat");
    await ekle("Calacatta", "Yıldız Entegre", "YE 55", "Mermer", "Parlak");
    // Hatalı değerler kaydedilmez
    await pg.git("malzeme-form/-"); await pg.fill("#mAd", "Deneme"); await pg.fill("#mParlak", "150"); await pg.click('[data-is="malzemeKaydet"]'); await pg.waitForTimeout(150);
    a.dogru(/0 ile 100/.test(await pg.textContent("#hata")), "Parlaklık sınırı");
    await pg.fill("#mParlak", "20"); await pg.fill("#mRenk", "beyaz"); await pg.click('[data-is="malzemeKaydet"]'); await pg.waitForTimeout(150);
    a.dogru(/#rrggbb/.test(await pg.textContent("#hata")), "Renk biçimi");
    const r = await pg.evaluate(() => veri.malzeme_kutuphanesi.map(m => [m.ad, m.uretici, m.kategori, m.yuzey, m.kaynak]).sort());
    a.esit(r, [["Antrasit mat", "AGT", "MDF", "Süper mat", "Elle eklendi"], ["Beyaz suntalam", "Kastamonu Entegre", "Suntalam", "Mat", "Elle eklendi"],
      ["Calacatta", "Yıldız Entegre", "Mermer", "Parlak", "Elle eklendi"]]);
    // Arama: ürün kodu boşluk / tire farkı gözetmeden, marka adıyla, Türkçe küçük harf
    a.esit(await pg.evaluate(() => [malzemeAra(veri.malzeme_kutuphanesi, "agt715").map(m => m.ad), malzemeAra(veri.malzeme_kutuphanesi, "ke 1010").map(m => m.ad),
      malzemeAra(veri.malzeme_kutuphanesi, "YILDIZ").map(m => m.ad), malzemeAra(veri.malzeme_kutuphanesi, "kastamonu mat").map(m => m.ad)]),
      [["Antrasit mat"], ["Beyaz suntalam"], ["Calacatta"], ["Beyaz suntalam"]]);
    await pg.git("malzemekutuphanesi");
    await pg.fill("#mAra", "ke-1010"); await pg.waitForTimeout(300);
    a.esit(await pg.locator(".malzeme-izgara .proje-kart").count(), 1, "Ekranda arama");
    await pg.fill("#mAra", ""); await pg.waitForTimeout(300);
    await pg.click('[data-is="malzemeKat"][data-arg="Mermer"]'); await pg.waitForTimeout(150);
    a.esit(await pg.locator(".malzeme-izgara .proje-kart").count(), 1, "Kategori süzgeci");
    await pg.click('[data-is="malzemeKat"][data-arg="hepsi"]'); await pg.waitForTimeout(150);
    await pg.selectOption('[data-malzeme-filtre="uretici"]', "AGT"); await pg.waitForTimeout(150);
    a.esit(await pg.locator(".malzeme-izgara .proje-kart").count(), 1, "Üretici süzgeci");
    // Düzenleme ve silme (çöp kutusuna)
    const id = await pg.evaluate(() => veri.malzeme_kutuphanesi.find(m => m.ad === "Calacatta").id);
    await pg.git("malzeme-form/" + id); await pg.fill("#mKod", "YE-56"); await pg.click('[data-is="malzemeKaydet"]'); await pg.waitForTimeout(250);
    a.esit(await pg.evaluate(i => bul("malzeme_kutuphanesi", i).kod, id), "YE-56");
    await pg.git("malzeme/" + id); await pg.click('[data-is="malzemeSil"]'); await pg.click('.perde [data-c="evet"]'); await pg.waitForTimeout(300);
    a.esit(await pg.evaluate(() => veri.malzeme_kutuphanesi.length), 2);
    a.dogru(await pg.evaluate(() => cop.some(e => /Calacatta/.test(e.baslik))), "Silinen malzeme çöp kutusunda");
    await pg.kapat();
  });

  test("Usta kütüphaneyi görür ama aktaramaz / düzenleyemez; tablo yoksa kurulum uyarısı", async (o, a) => {
    const pg = await o.sayfa({bulut:true});
    await pg.evaluate(() => {
      __db.malzeme_kutuphanesi = [{id:"m1", ad:"Ceviz", uretici:"Egger", kod:"H3700", kategori:"Ahşap", renk:"#7a5230", yuzey:"Mat", parlaklik:10, puruzluluk:70, olcek:{u:1, v:1}, yon:"Dikey",
        etiketler:"", aciklama:"", kaynak:"Elle eklendi", kaynak_ad:"", doku:{}, ek:{}, olusma:1, surum:1, degisme:Date.now(), degistiren:""}];
      localStorage.setItem("__sahte_db", JSON.stringify(__db)); localStorage.setItem("__yonetici", "0"); localStorage.setItem("__eposta", "ali@gunesmobilya.app");
    });
    await pg.reload(); await pg.waitForFunction(() => typeof hazir !== "undefined" && hazir);
    await pg.waitForFunction(() => veri.malzeme_kutuphanesi.length === 1 && !yetki.yonetici, null, {timeout:10000});
    await pg.git("malzemekutuphanesi");
    a.esit(await pg.locator(".malzeme-izgara .proje-kart").count(), 1, "Usta listeyi görür");
    a.dogru(!(await pg.isVisible('[data-git="malzeme-aktar"]')), "Usta aktarım düğmesini görmez");
    await pg.git("malzeme-aktar");
    a.dogru(await pg.evaluate(() => !yetki.yonetici && !document.getElementById("aKlasor")), "Usta aktarım ekranına giremez");
    await pg.git("malzeme/m1");
    a.dogru(!(await pg.isVisible('[data-is="malzemeSil"]')), "Usta silemez");
    await pg.evaluate(() => { eksikTablo.malzeme_kutuphanesi = 1; });
    await pg.git("malzemekutuphanesi");
    a.dogru(/supabase-guncelleme-18\.sql/.test(await pg.textContent("main")), "Kurulum uyarısı");
    await pg.kapat();
  });
};

// Aşama 3: 3B görüntüleyicide kütüphaneden malzeme atama
const path = require("path");
module.exports = arg => {
  temelTestler(arg);
  const {test} = arg;
  test("3B çizimde katmana kütüphaneden malzeme atanır, doku uygulanır, seçim kaydedilir ve yeniden açınca gelir", async (o, a) => {
    if(!o.threeKok) return a.dogru(true, "three.js kurulu değil (npm install), atlandı");
    const pg = await o.sayfa();
    const nm = path.dirname(o.threeKok);
    await pg.route(/cdn\.jsdelivr\.net\/npm\/(three|three-mesh-bvh|three-gpu-pathtracer)@[\d.]+\/(.*)/, r => {
      const m = r.request().url().match(/npm\/(three|three-mesh-bvh|three-gpu-pathtracer)@[\d.]+\/(.*)$/); r.fulfill({path:path.join(nm, m[1], m[2]), contentType:"application/javascript"}); });
    // Kütüphane: düz renkli lake ve dokulu ahşap
    await pg.evaluate(async () => {
      await Depo.kaydet("malzeme_kutuphanesi", [
        {id:"lak", ad:"Beyaz parlak lake", uretici:"AGT", kod:"L-01", kategori:"Lake", renk:"#f4f1ea", yuzey:"Parlak", parlaklik:60, puruzluluk:8, olcek:{u:1, v:1}, yon:"Yok", etiketler:"", aciklama:"", kaynak:"Elle eklendi", kaynakAd:"", doku:{}, ek:{}, olusma:1},
        {id:"ceviz", ad:"Ceviz", uretici:"Egger", kod:"H3700", kategori:"Ahşap", renk:"#6b482c", yuzey:"Mat", parlaklik:10, puruzluluk:70, olcek:{u:1, v:1.5}, yon:"Yatay", etiketler:"", aciklama:"", kaynak:"Elle eklendi", kaynakAd:"", doku:{renk:"malzeme/ceviz/renk_x.jpg"}, ek:{}, olusma:2}]);
      const c = document.createElement("canvas"); c.width = c.height = 8; const g = c.getContext("2d"); g.fillStyle = "#7a5230"; g.fillRect(0, 0, 8, 8);
      window.__dokuUrl = c.toDataURL("image/png");
    });
    const ac = () => pg.evaluate(async () => {
      document.querySelectorAll(".cad").forEach(x => x.remove());
      const m = await import(new URL("cad3b.js", document.baseURI).href), mk = cadMalzemeSaglayici("cadMalzeme:g1");
      mk.dokuUrl = async mal => mal.id === "ceviz" ? {renk:window.__dokuUrl} : {};
      const kutu = (T, g, a, b) => { const [x0, y0, z0] = a, [x1, y1, z1] = b, v = [[x0,y0,z0],[x1,y0,z0],[x1,y1,z0],[x0,y1,z0],[x0,y0,z1],[x1,y0,z1],[x1,y1,z1],[x0,y1,z1]];
        [[0,2,1],[0,3,2],[4,5,6],[4,6,7],[0,1,5],[0,5,4],[1,2,6],[1,6,5],[2,3,7],[2,7,6],[3,0,4],[3,4,7]].forEach(t => T.ucgen(g, v[t[0]], v[t[1]], v[t[2]])); };
      m.cadGoster({ad:"Mutfak.dwg", malzeme:mk, ornek(T){
        kutu(T, T.grup("Cabinets", 0xffffff), [0, 0, 100], [1800, 580, 870]);
        kutu(T, T.grup("Doors", 0x00ff00), [2, -20, 103], [1798, 0, 867]);
        kutu(T, T.grup("Worktop", 0x0000ff), [0, -40, 870], [1800, 600, 910]);
      }});
    });
    await ac(); await pg.waitForSelector(".cad canvas", {timeout:20000});
    a.dogru(await pg.isVisible('.cad [data-m="malzeme"]'), "Malzeme düğmesi");
    const ilk = await pg.evaluate(() => { const m = document.querySelector(".cad").katmanMalzemesi("Doors"); window.__ilkMat = m; return m.color.getHexString(); });
    await pg.click('.cad [data-m="malzeme"]');
    a.dogru(await pg.isVisible(".cad-malzeme"), "Malzeme paneli açılır");
    // Modelde kapağa dokununca katmanı seçilir
    const kutuK = await pg.locator(".cad canvas").boundingBox();
    await pg.mouse.click(kutuK.x + kutuK.width / 2, kutuK.y + kutuK.height / 2);
    a.dogru(/için malzeme seçin/.test(await pg.textContent(".cad-malzeme .cm-baslik")), "Dokunulan parçanın katmanı seçilir");
    await pg.click('.cad-malzeme [data-ck="Doors"]');
    a.dogru(await pg.isVisible('.cad-malzeme [data-cs="lak"]') && await pg.isVisible('.cad-malzeme [data-cs="ceviz"]'), "Kütüphane listesi");
    await pg.fill(".cad-malzeme input[type=search]", "h 3700"); await pg.waitForTimeout(50);
    a.esit(await pg.locator(".cad-malzeme .cm-liste [data-cs]:not([data-cs='']):not([data-cs='-'])").count(), 1, "Panelde ürün koduyla arama");
    await pg.fill(".cad-malzeme input[type=search]", "");
    await pg.click('.cad-malzeme [data-cs="lak"]'); await pg.waitForTimeout(100);
    const lak = await pg.evaluate(() => { const m = document.querySelector(".cad").katmanMalzemesi("Doors"); return {renk:m.color.getHexString(), p:m.roughness, cila:m.clearcoat > 0}; });
    a.esit(lak.renk, "f4f1ea", "Lake rengi"); a.yakin(lak.p, .08, "Pürüzlülük", .001); a.dogru(lak.cila, "Parlak lakeye cila");
    a.dogru(/Beyaz parlak lake/.test(await pg.textContent('.cad-malzeme [data-ck="Doors"]')), "Katman satırında atanan malzeme");
    // Dokulu malzeme: doku yüklenir, doku koordinatları ölçekle, damar yatay (90°)
    await pg.click('.cad-malzeme [data-ck="Cabinets"]'); await pg.click('.cad-malzeme [data-cs="ceviz"]');
    await pg.waitForFunction(() => { const m = document.querySelector(".cad").katmanMalzemesi("Cabinets"); return m && m.map; }, null, {timeout:10000});
    const cv = await pg.evaluate(() => { const m = document.querySelector(".cad").katmanMalzemesi("Cabinets"); return {renk:m.color.getHexString(), don:Math.round(m.map.rotation * 100) / 100}; });
    a.esit(cv, {renk:"ffffff", don:1.57}, "Doku rengi verir, yatay damar 90°");
    // Seçimler çizim başına kaydedilir
    await pg.waitForFunction(() => document.querySelector(".cad").dataset.malzemeKayit === "tamam", null, {timeout:5000});
    a.esit(await pg.evaluate(() => veri.ayarlar.find(x => x.anahtar === "cadMalzeme:g1").deger.katmanlar), {Doors:"lak", Cabinets:"ceviz"});
    // Yeniden açınca kayıtlı seçimler gelir
    await ac(); await pg.waitForSelector(".cad canvas", {timeout:20000});
    await pg.waitForFunction(() => { const m = document.querySelector(".cad").katmanMalzemesi("Cabinets"); return m && m.map; }, null, {timeout:10000});
    a.esit(await pg.evaluate(() => document.querySelector(".cad").katmanMalzemesi("Doors").color.getHexString()), "f4f1ea", "Kayıtlı seçim yeniden uygulanır");
    // Otomatik: katmanın ilk malzemesine döner
    await pg.click('.cad [data-m="malzeme"]'); await pg.click('.cad-malzeme [data-ck="Doors"]'); await pg.click('.cad-malzeme [data-cs="-"]'); await pg.waitForTimeout(100);
    a.esit(await pg.evaluate(() => document.querySelector(".cad").katmanMalzemesi("Doors").color.getHexString()), ilk, "Çizimdeki renk: ilk malzemeye döner");
    await pg.waitForFunction(() => document.querySelector(".cad").dataset.malzemeKayit === "tamam" && veri.ayarlar.find(x => x.anahtar === "cadMalzeme:g1").deger.katmanlar.Doors === "-", null, {timeout:5000});
    // Katalogdaki çizim kendi anahtarıyla açılır
    const arg = await pg.evaluate(async () => { await Depo.kaydet("katalog", {id:"p1", baslik:"Mutfak", kategori:"Mutfak", aciklama:"", malzeme:"", olcu:"", fiyat:0, olusma:1});
      await Depo.kaydet("katalog_gorseller", {id:"g9", projeId:"p1", ad:"Mutfak.dwg", tur:"application/acad", boyut:1, yol:"p1/x.dwg", sira:0, olusma:1});
      let x = null; const eski = cadAc; cadAc = (...a) => { x = a; if(a[1] && a[1].catch) a[1].catch(() => {}); }; try{ EYLEM.cadKatalog(null, "g9"); }finally{ cadAc = eski; } return x[4]; });
    a.esit(arg, "cadMalzeme:g9");
    await pg.kapat();
  });

  test("Otomatik eşleştirme: seçim hatırlanır, yeni çizimde aynı adlı katmana uygulanır; ADeko adı / ürün kodu eşleşmesi; yönetim ekranı", async (o, a) => {
    if(!o.threeKok) return a.dogru(true, "three.js kurulu değil (npm install), atlandı");
    const pg = await o.sayfa();
    const nm = path.dirname(o.threeKok);
    await pg.route(/cdn\.jsdelivr\.net\/npm\/(three|three-mesh-bvh|three-gpu-pathtracer)@[\d.]+\/(.*)/, r => {
      const m = r.request().url().match(/npm\/(three|three-mesh-bvh|three-gpu-pathtracer)@[\d.]+\/(.*)$/); r.fulfill({path:path.join(nm, m[1], m[2]), contentType:"application/javascript"}); });
    await pg.evaluate(async () => {
      const t = (id, ad, kod, kaynakAd, renk) => ({id, ad, uretici:"", kod, kategori:"MDF", renk, yuzey:"Mat", parlaklik:10, puruzluluk:60, olcek:{u:1, v:1}, yon:"Yok", etiketler:"", aciklama:"",
        kaynak:kaynakAd ? "ADeko 22" : "Elle eklendi", kaynakAd, doku:{}, ek:{}, olusma:1});
      await Depo.kaydet("malzeme_kutuphanesi", [t("lak", "Beyaz parlak lake", "L-01", "", "#f4f1ea"), t("antrasit", "Antrasit", "AGT 715", "", "#3a3a3c"),
        t("ege", "001Beyaz Lak EgePres", "", "001Beyaz Lak EgePres", "#fafaf5")]);
    });
    const ac = (anahtar, katmanlar) => pg.evaluate(async ([anahtar, katmanlar]) => {
      document.querySelectorAll(".cad").forEach(x => x.remove());
      const m = await import(new URL("cad3b.js", document.baseURI).href);
      m.cadGoster({ad:"Mutfak.dwg", malzeme:cadMalzemeSaglayici(anahtar), ornek(T){
        katmanlar.forEach((ad, i) => { const g = T.grup(ad, 0x00ff00), x = i * 700, v = [[x,0,0],[x+600,0,0],[x+600,500,0],[x,500,0],[x,0,700],[x+600,0,700],[x+600,500,700],[x,500,700]];
          [[0,2,1],[0,3,2],[4,5,6],[4,6,7],[0,1,5],[0,5,4],[1,2,6],[1,6,5],[2,3,7],[2,7,6],[3,0,4],[3,4,7]].forEach(t => T.ucgen(g, v[t[0]], v[t[1]], v[t[2]])); });
      }});
    }, [anahtar, katmanlar]);
    const renk = ad => pg.evaluate(ad => document.querySelector(".cad").katmanMalzemesi(ad).color.getHexString(), ad);
    // 1. çizim: Doors'a lake seçilir (hatırla işaretli)
    await ac("cadMalzeme:c1", ["Doors", "Body"]); await pg.waitForSelector(".cad canvas", {timeout:20000});
    await pg.click('.cad [data-m="malzeme"]'); await pg.click('.cad-malzeme [data-ck="Doors"]');
    a.dogru(await pg.isChecked(".cad-malzeme .cm-hatirla input"), "Hatırla varsayılan işaretli");
    await pg.click('.cad-malzeme [data-cs="lak"]');
    await pg.waitForFunction(() => { const k = veri.ayarlar.find(x => x.anahtar === "malzemeEslesme"); return k && k.deger.kurallar.doors && k.deger.kurallar.doors.id === "lak"; }, null, {timeout:5000});
    // Hatırla işaretsiz seçim kural olmaz
    await pg.click('.cad-malzeme [data-ck="Body"]'); await pg.uncheck(".cad-malzeme .cm-hatirla input"); await pg.click('.cad-malzeme [data-cs="antrasit"]'); await pg.waitForTimeout(300);
    a.esit(await pg.evaluate(() => Object.keys(veri.ayarlar.find(x => x.anahtar === "malzemeEslesme").deger.kurallar)), ["doors"], "İşaretsiz seçim hatırlanmaz");
    // 2. çizim: "DOORS_2" katmanı otomatik lake alır; ADeko adlı katman ve ürün kodlu katman da eşleşir; tanınmayan katman olduğu gibi kalır
    await ac("cadMalzeme:c2", ["DOORS_2", "001Beyaz Lak EgePres", "agt-715", "Body"]); await pg.waitForSelector(".cad canvas", {timeout:20000});
    await pg.waitForTimeout(200);
    a.esit([await renk("DOORS_2"), await renk("001Beyaz Lak EgePres"), await renk("agt-715")], ["f4f1ea", "fafaf5", "3a3a3c"], "Otomatik eşleşmeler uygulanmalı");
    a.dogru(await renk("Body") !== "3a3a3c", "Hatırlanmayan seçim yeni çizime taşınmaz");
    a.esit(await pg.getAttribute(".cad", "data-otomatik"), "3");
    a.dogru(/3 katmana kayıtlı eşleşmelerle/.test(await pg.textContent(".cad-bilgi")), "Bilgi satırında yazar");
    await pg.click('.cad [data-m="malzeme"]');
    const satir = await pg.textContent('.cad-malzeme [data-ck="DOORS_2"]');
    a.dogru(/Beyaz parlak lake/.test(satir) && /hatırlanan eşleşme/.test(satir), "Panelde eşleşme nedeni: " + satir);
    a.dogru(/ad eşleşmesi/.test(await pg.textContent('.cad-malzeme [data-ck="001Beyaz Lak EgePres"]')) && /ürün kodu/.test(await pg.textContent('.cad-malzeme [data-ck="agt-715"]')));
    // Otomatik eşleşmeler çizime kaydedilmez (kural değişirse çizim de değişir); "Çizimdeki renk" bu çizimde kapatır
    await pg.click('.cad-malzeme [data-ck="DOORS_2"]'); await pg.click('.cad-malzeme [data-cs="-"]'); await pg.waitForTimeout(100);
    a.dogru(await renk("DOORS_2") !== "f4f1ea", "Çizimdeki renk eşleşmeyi bu çizimde kapatır");
    await pg.waitForFunction(() => { const k = veri.ayarlar.find(x => x.anahtar === "cadMalzeme:c2"); return k && k.deger.katmanlar.DOORS_2 === "-" && Object.keys(k.deger.katmanlar).length === 1; }, null, {timeout:5000});
    await ac("cadMalzeme:c2", ["DOORS_2", "Body"]); await pg.waitForSelector(".cad canvas", {timeout:20000}); await pg.waitForTimeout(200);
    a.dogru(await renk("DOORS_2") !== "f4f1ea", "Kapatma kalıcı");
    // Yönetim ekranı: kural listelenir, kapatılır, silinir
    await pg.evaluate(() => document.querySelectorAll(".cad").forEach(x => x.remove()));
    await pg.git("malzemekutuphanesi");
    a.dogru(/Otomatik eşleştirmeler \(1\)/.test(await pg.textContent("main")), "Kütüphanede eşleştirme düğmesi");
    await pg.git("malzeme-eslesme");
    const t = await pg.textContent("main");
    a.dogru(/Doors/.test(t) && /Beyaz parlak lake/.test(t), "Kural listesi");
    await pg.uncheck("#eAcik"); await pg.waitForTimeout(300);
    a.esit(await pg.evaluate(() => otomatikEslesme(["Doors", "agt715"])), {}, "Kapalıyken eşleşme yok");
    await pg.check("#eAcik"); await pg.waitForTimeout(300);
    a.esit(await pg.evaluate(() => Object.keys(otomatikEslesme(["Doors", "agt715", "Bilinmeyen"]))), ["Doors", "agt715"]);
    await pg.click('[data-is="eslesmeSil"]'); await pg.waitForTimeout(300);
    a.esit(await pg.evaluate(() => Object.keys(eslesmeAyari().kurallar).length), 0, "Kural silinir");
    await pg.kapat();
  });
};
