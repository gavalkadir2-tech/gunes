// Aşama 7: render ayarları (kalite, boyut, arka plan, firma imzası), kayıtlı kamera görünümleri, toplu render, 3B sunum modu
const path = require("path");
function kutu(T, g, a, b){
  const [x0, y0, z0] = a, [x1, y1, z1] = b, v = [[x0,y0,z0],[x1,y0,z0],[x1,y1,z0],[x0,y1,z0],[x0,y0,z1],[x1,y0,z1],[x1,y1,z1],[x0,y1,z1]];
  [[0,2,1],[0,3,2],[4,5,6],[4,6,7],[0,1,5],[0,5,4],[1,2,6],[1,6,5],[2,3,7],[2,7,6],[3,0,4],[3,4,7]].forEach(t => T.ucgen(g, v[t[0]], v[t[1]], v[t[2]]));
  [[0,1],[1,2],[2,3],[3,0],[4,5],[5,6],[6,7],[7,4],[0,4],[1,5],[2,6],[3,7]].forEach(e => T.cizgi(g, v[e[0]], v[e[1]], true));
}
const ac = (pg, durum) => pg.evaluate(async ([kutuKod, durum]) => {
  const kutu = new Function("return " + kutuKod)(), m = await import(new URL("cad3b.js", document.baseURI).href);
  window.__kaydet = window.__kaydet || [];
  m.cadGoster({ad:"Mutfak.dwg", render:Object.assign({ayarSor:true, boyutCarpan:.1, ornek:3, sure:120, adim:3}, window.__raEk || {}),
    kaydet:async (b, bilgi) => { window.__kaydet.push({boyut:b.size, ad:bilgi && bilgi.ad || ""}); }, kaydetYazi:"Projeye fotoğraf olarak ekle",
    sunum:{firma:"Güneş Mobilya", telefon:"0555 000 00 00", web:"", logo:"logo.png", baslik:"Akdima mutfak"},
    proje:{durum, zaman:0, kaydeden:"", kaydet:async d => { window.__durum = JSON.parse(JSON.stringify(d)); return {zaman:Date.now(), kaydeden:"Test"}; }, kaydetmeNedeni:"", paket:null},
    ornek(T){
      kutu(T, T.grup("Floor", 0x808080), [-500, -1000, -20], [2500, 700, 0]);
      for(let i = 0; i < 3; i++){ const x = i * 600; kutu(T, T.grup("Cabinets", 0xffffff), [x, 0, 100], [x + 600, 580, 870]); kutu(T, T.grup("Doors", 0x00ff00), [x + 2, -20, 103], [x + 598, 0, 867]); }
      kutu(T, T.grup("Worktop", 0x0000ff), [0, -40, 870], [1800, 600, 910]);
    }});
}, [kutu.toString(), durum || null]);

module.exports = ({test}) => {
  test("Render ayarları, kamera görünümleri, toplu render ve 3B sunum modu", async (o, a) => {
    if(!o.threeKok) return a.dogru(true, "three.js kurulu değil (npm install), atlandı");
    const pg = await o.sayfa();
    const nm = path.dirname(o.threeKok);
    await pg.route(/cdn\.jsdelivr\.net\/npm\/(three|three-mesh-bvh|three-gpu-pathtracer)@[\d.]+\/(.*)/, r => {
      const m = r.request().url().match(/npm\/(three|three-mesh-bvh|three-gpu-pathtracer)@[\d.]+\/(.*)$/); r.fulfill({path:path.join(nm, m[1], m[2]), contentType:"application/javascript"}); });
    if(process.env.RAEK) await pg.evaluate(e => { window.__raEk = JSON.parse(e); }, process.env.RAEK);
    await ac(pg);
    await pg.waitForSelector(".cad canvas", {timeout:20000});
    await pg.waitForFunction(() => window.__durum, null, {timeout:15000});   // ilk açılışta ölçüler kaydedilir

    // 1) Render al → ayar paneli; Kare + beyaz + imza
    await pg.click('.cad [data-m="render"]');
    a.dogru(await pg.isVisible(".cad-renderayar"), "Render al ayar panelini açar");
    a.dogru(!(await pg.$(".cad-render")), "Panel açılınca render hemen başlamaz");
    await pg.selectOption('.cad-renderayar [data-ra="boyut"]', "1:1");
    await pg.selectOption('.cad-renderayar [data-ra="arka"]', "beyaz");
    await pg.selectOption('.cad-renderayar [data-ra="kalite"]', "taslak");
    a.dogru(await pg.isChecked('.cad-renderayar [data-ra="imza"]'), "Firma imzası varsayılan açık");
    await pg.click('.cad-renderayar [data-ra="tek"]');
    await pg.waitForSelector(".cad-render img", {timeout:120000});
    if(process.env.RESIM) require("fs").writeFileSync(process.env.RESIM, Buffer.from(await pg.evaluate(async () => { const b = await (await fetch(document.querySelector(".cad-render img").src)).arrayBuffer(); return [...new Uint8Array(b)]; })));
    const r = await pg.evaluate(async () => {
      const img = document.querySelector(".cad-render img"); await img.decode();
      const c = document.createElement("canvas"); c.width = img.naturalWidth; c.height = img.naturalHeight; const g = c.getContext("2d"); g.drawImage(img, 0, 0);
      const ort = (x0, y0, x1, y1) => { const d = g.getImageData(x0, y0, x1 - x0, y1 - y0).data; let t = 0; for(let i = 0; i < d.length; i += 4) t += (d[i] + d[i + 1] + d[i + 2]) / 3; return t / (d.length / 4); };
      const bant = Math.round(Math.max(44, c.height * .07));
      return {w:c.width, h:c.height, kose:Math.round(ort(0, 0, 8, 8)), bant:Math.round(ort(0, c.height - bant + 2, c.width, c.height - 2)),
        bantKoyu:(() => { const d = g.getImageData(0, c.height - bant, c.width, bant).data; let n = 0; for(let i = 0; i < d.length; i += 4) if(d[i] + d[i + 1] + d[i + 2] < 300) n++; return n; })()};
    });
    a.dogru(r.w === 144 && r.h === 144, "Kare boyut (1440 × 0,1): " + JSON.stringify(r));
    a.dogru(r.kose > 210, "Beyaz arka plan: " + r.kose);
    a.dogru(r.bant > 180 && r.bantKoyu > 20, "Alt bantta firma imzası (açık zemin üstünde yazı / logo): " + JSON.stringify(r));
    await pg.click('.cad-render [data-r="kapat"]');

    // Ayarlar hatırlanır
    await pg.click('.cad [data-m="render"]');
    a.esit(await pg.inputValue('.cad-renderayar [data-ra="boyut"]'), "1:1", "Boyut seçimi hatırlanır");
    a.esit(await pg.inputValue('.cad-renderayar [data-ra="arka"]'), "beyaz", "Arka plan hatırlanır");

    // 2) Kamera görünümleri: iki açı kaydedilir, projeyle saklanır
    await pg.fill('.cad-renderayar [data-ra="ad"]', "Ön cephe");
    await pg.click('.cad-renderayar [data-ra="ekle"]');
    const kutuCanvas = await pg.$eval(".cad canvas", c => { const b = c.getBoundingClientRect(); return {x:b.x + b.width * .3, y:b.y + b.height / 2}; });
    await pg.mouse.move(kutuCanvas.x, kutuCanvas.y); await pg.mouse.down(); await pg.mouse.move(kutuCanvas.x + 160, kutuCanvas.y + 30, {steps:8}); await pg.mouse.up();
    await pg.fill('.cad-renderayar [data-ra="ad"]', "Köşeden");
    await pg.click('.cad-renderayar [data-ra="ekle"]');
    await pg.waitForFunction(() => window.__durum && window.__durum.gorunumler && window.__durum.gorunumler.length === 2, null, {timeout:15000});
    const gv = await pg.evaluate(() => window.__durum.gorunumler);
    a.esit(gv.map(v => v.ad).join(","), "Ön cephe,Köşeden", "Görünümler projeye kaydedilir");
    a.dogru(JSON.stringify(gv[0].konum) !== JSON.stringify(gv[1].konum), "İki görünüm farklı kamera konumunda");

    // 3) Toplu render: iki görünüm, her biri projeye eklenir
    a.dogru(await pg.isChecked('.cad-renderayar [data-ra="projeyeEkle"]'), "Projeye ekle varsayılan açık");
    await pg.click('.cad-renderayar [data-ra="toplu"]');
    await pg.waitForSelector(".cad-toplu figure", {timeout:180000});
    a.esit(await pg.$$eval(".cad-toplu figure", l => l.length), 2, "İki render hazır");
    const kd = await pg.evaluate(() => window.__kaydet);
    a.esit(kd.map(x => x.ad).join(","), "Ön cephe,Köşeden", "Her render görünüm adıyla projeye eklenir");
    a.dogru(kd.every(x => x.boyut > 1000), "Kaydedilen render dosyaları dolu");
    a.dogru(/2 tanesi projeye eklendi/.test(await pg.textContent(".cad-render")), "Sonuç penceresi eklenen sayısını gösterir");
    // Toplu render sonrası kamera eski yerine döner
    const kamSonra = await pg.evaluate(() => document.querySelector(".cad").projeDurumu().kamera.konum);
    a.esit(JSON.stringify(kamSonra), JSON.stringify(gv[1].konum), "Kamera render öncesi açıya döner");
    await pg.click('.cad-render [data-r="kapat"]');

    // 4) Yeniden açınca görünümler geri gelir
    const durum = await pg.evaluate(() => window.__durum);
    await pg.keyboard.press("Escape");
    await pg.waitForFunction(() => !document.querySelector(".cad"));
    await ac(pg, durum);
    await pg.waitForSelector(".cad canvas", {timeout:20000});
    await pg.click('.cad [data-m="render"]');
    a.esit(await pg.$$eval(".cad-renderayar .ra-gorunum", l => l.length), 2, "Kayıtlı görünümler yeniden açılışta listelenir");
    await pg.click('.cad-renderayar [data-ra="kapat"]');

    // 5) Sunum modu
    await pg.click('.cad [data-m="gosterim"]');
    await pg.waitForSelector(".cad-gosterim-ust");
    a.dogru(!(await pg.isVisible(".cad .cad-ust")), "Sunumda araç çubuğu gizli");
    a.dogru(/Akdima mutfak/.test(await pg.textContent(".cad-gosterim-ust")) && /0555/.test(await pg.textContent(".cad-gosterim-ust")), "Sunumda proje adı ve firma bilgisi");
    a.dogru(/Ön cephe \(1\/2\)/.test(await pg.textContent(".cad-gosterim-ust .cg-ad")), "Sunum ilk görünümle başlar");
    await pg.waitForTimeout(1400);
    const k1 = await pg.evaluate(() => document.querySelector(".cad").projeDurumu().kamera.konum);
    await pg.waitForTimeout(600);
    const k2 = await pg.evaluate(() => document.querySelector(".cad").projeDurumu().kamera.konum);
    a.dogru(JSON.stringify(k1) !== JSON.stringify(k2), "Sunumda model yavaşça döner");
    await pg.click('.cad-gosterim-ust [data-cg="don"]');
    await pg.waitForTimeout(100);
    const k3 = await pg.evaluate(() => document.querySelector(".cad").projeDurumu().kamera.konum);
    await pg.waitForTimeout(400);
    const k4 = await pg.evaluate(() => document.querySelector(".cad").projeDurumu().kamera.konum);
    a.esit(JSON.stringify(k3), JSON.stringify(k4), "Döndür kapatılınca durur");
    await pg.click('.cad-gosterim-ust [data-cg="ileri"]');
    await pg.waitForTimeout(1400);
    a.dogru(/Köşeden \(2\/2\)/.test(await pg.textContent(".cad-gosterim-ust .cg-ad")), "Sonraki görünüme geçilir");
    const k5 = await pg.evaluate(() => document.querySelector(".cad").projeDurumu().kamera.konum);
    a.dogru(k5.every((v, i) => Math.abs(v - durum.gorunumler[1].konum[i]) < 1e-3 * Math.max(1, Math.abs(v))), "Kamera kayıtlı görünüme yumuşak geçişle varır");
    if(process.env.EKRAN) await pg.screenshot({path:require("path").join(process.env.EKRAN, "sunum-modu.png")});
    await pg.keyboard.press("Escape");
    await pg.waitForTimeout(200);
    a.dogru(!(await pg.$(".cad-gosterim-ust")) && !!(await pg.$(".cad")), "Esc önce sunumdan çıkar, görüntüleyici açık kalır");
    a.dogru(await pg.isVisible(".cad .cad-ust"), "Araç çubuğu geri gelir");
    await pg.keyboard.press("Escape");
    await pg.waitForFunction(() => !document.querySelector(".cad"));
    await pg.kapat();
  });

  test("Telefonda render paneli ve sunum modu ekrana sığar", async (o, a) => {
    if(!o.threeKok) return a.dogru(true, "three.js kurulu değil (npm install), atlandı");
    const pg = await o.sayfa({boyut:{width:390, height:800}});
    const nm = path.dirname(o.threeKok);
    await pg.route(/cdn\.jsdelivr\.net\/npm\/(three|three-mesh-bvh|three-gpu-pathtracer)@[\d.]+\/(.*)/, r => {
      const m = r.request().url().match(/npm\/(three|three-mesh-bvh|three-gpu-pathtracer)@[\d.]+\/(.*)$/); r.fulfill({path:path.join(nm, m[1], m[2]), contentType:"application/javascript"}); });
    await ac(pg);
    await pg.waitForSelector(".cad canvas", {timeout:20000});
    await pg.click('.cad [data-m="render"]');
    const p = await pg.$eval(".cad-renderayar", e => { const b = e.getBoundingClientRect(); return {sol:b.left, sag:b.right, gen:document.documentElement.clientWidth}; });
    a.dogru(p.sol >= 0 && p.sag <= p.gen + 1, "Render paneli ekrana sığar: " + JSON.stringify(p));
    if(process.env.EKRAN) await pg.screenshot({path:require("path").join(process.env.EKRAN, "render-paneli-telefon.png")});
    await pg.click('.cad-renderayar [data-ra="kapat"]');
    await pg.click('.cad [data-m="gosterim"]');
    await pg.waitForSelector(".cad-gosterim-ust");
    const u = await pg.$eval(".cad-gosterim-ust", e => { const l = [...e.querySelectorAll("button")].map(b => b.getBoundingClientRect()); return {sag:Math.max(...l.map(b => b.right)), gen:document.documentElement.clientWidth}; });
    a.dogru(u.sag <= u.gen + 1, "Sunum düğmeleri ekrana sığar: " + JSON.stringify(u));
    await pg.kapat();
  });
};
