// Katalog 3B görüntüleyici (cad3b.js): gerçekçi görünüm (gölge, ortam kapanması, dokular) ve "Render al"
const path = require("path");
function kutu(T, g, a, b){
  const [x0, y0, z0] = a, [x1, y1, z1] = b, v = [[x0,y0,z0],[x1,y0,z0],[x1,y1,z0],[x0,y1,z0],[x0,y0,z1],[x1,y0,z1],[x1,y1,z1],[x0,y1,z1]];
  [[0,2,1],[0,3,2],[4,5,6],[4,6,7],[0,1,5],[0,5,4],[1,2,6],[1,6,5],[2,3,7],[2,7,6],[3,0,4],[3,4,7]].forEach(t => T.ucgen(g, v[t[0]], v[t[1]], v[t[2]]));
  [[0,1],[1,2],[2,3],[3,0],[4,5],[5,6],[6,7],[7,4],[0,4],[1,5],[2,6],[3,7]].forEach(e => T.cizgi(g, v[e[0]], v[e[1]], true));
}
module.exports = ({test}) => {
  test("3B görüntüleyici: gerçekçi görünüm ve render alma", async (o, a) => {
    if(!o.threeKok) return a.dogru(true, "three.js kurulu değil (npm install), atlandı");
    const pg = await o.sayfa();
    // CDN paketleri test/node_modules'tan verilir (three, three-mesh-bvh, three-gpu-pathtracer)
    const nm = path.dirname(o.threeKok);
    await pg.route(/cdn\.jsdelivr\.net\/npm\/(three|three-mesh-bvh|three-gpu-pathtracer)@[\d.]+\/(.*)/, r => {
      const m = r.request().url().match(/npm\/(three|three-mesh-bvh|three-gpu-pathtracer)@[\d.]+\/(.*)$/); r.fulfill({path:path.join(nm, m[1], m[2]), contentType:"application/javascript"}); });
    await pg.evaluate(() => { window.__ra = {enUzun:240, ornek:3, sure:120}; });
    await pg.evaluate(async kutuKod => {
      const kutu = new Function("return " + kutuKod)(), m = await import(new URL("cad3b.js", document.baseURI).href);
      m.cadGoster({ad:"Mutfak.dwg", render:window.__ra, kaydet:async b => { window.__kaydedilen = b.size; }, kaydetYazi:"Kataloğa ekle", ornek(T){
        kutu(T, T.grup("Floor", 0x808080), [-500, -1000, -20], [2500, 700, 0]);
        kutu(T, T.grup("Walls", 0xffffff), [-500, 600, 0], [2500, 700, 2500]);
        for(let i = 0; i < 3; i++){ const x = i * 600; kutu(T, T.grup("Cabinets", 0xffffff), [x, 0, 100], [x + 600, 580, 870]); kutu(T, T.grup("Doors", 0x00ff00), [x + 2, -20, 103], [x + 598, 0, 867]); }
        kutu(T, T.grup("Worktop", 0x0000ff), [0, -40, 870], [1800, 600, 910]);
        kutu(T, T.grup("Ceviz raf", 0xffff00), [200, 300, 1500], [1200, 600, 1530]);
      }});
    }, kutu.toString());
    await pg.waitForSelector(".cad canvas", {timeout:20000});
    a.dogru(await pg.isVisible('.cad [data-m="render"]'), "Gerçekçi görünümde Render al düğmesi");
    await pg.evaluate(() => setTimeout(() => document.querySelector('.cad [data-m="render"]').click(), 0));
    await pg.waitForSelector(".cad-render img", {timeout:120000});
    // Render boş / tek renk değil: açık ve koyu (gölge) pikseller birlikte var
    const r = await pg.evaluate(async () => {
      const img = document.querySelector(".cad-render img"); await img.decode();
      const c = document.createElement("canvas"); c.width = img.naturalWidth; c.height = img.naturalHeight; const g = c.getContext("2d"); g.drawImage(img, 0, 0);
      const d = g.getImageData(0, 0, c.width, c.height).data; let en = 255, ek = 0;
      for(let i = 0; i < d.length; i += 16){ const l = (d[i] + d[i + 1] + d[i + 2]) / 3; if(l < en) en = l; if(l > ek) ek = l; }
      return {w:c.width, fark:ek - en};
    });
    a.dogru(r.w === 240 && r.fark > 60, "Render görüntüsü: " + JSON.stringify(r));
    a.esit(await pg.getAttribute(".cad", "data-render"), "isin", "Işın izleme ile render");
    await pg.click('.cad-render [data-r="kaydet"]'); await pg.waitForTimeout(300);
    a.dogru(await pg.evaluate(() => window.__kaydedilen > 1000), "Render kataloğa kaydedilir");
    await pg.click('.cad-render [data-r="kapat"]');
    // Işın izleme kullanılamazsa hızlı render'a düşer
    await pg.evaluate(() => { Object.assign(window.__ra, {yontem:"hizli", enUzun:300, adim:4}); setTimeout(() => document.querySelector('.cad [data-m="render"]').click(), 0); });
    await pg.waitForSelector(".cad-render img", {timeout:120000});
    a.esit(await pg.getAttribute(".cad", "data-render"), "hizli", "Hızlı render");
    await pg.click('.cad-render [data-r="kapat"]');
    await pg.click('.cad [data-m="sunum"]');
    a.dogru(!(await pg.isVisible('.cad [data-m="render"]')) && /CAD renkleri/.test(await pg.textContent('.cad [data-m="sunum"]')), "CAD görünümünde render düğmesi gizli");
    a.esit(await pg.evaluate(() => [...document.querySelectorAll(".cad")].length), 1);
    await pg.kapat();
  });
};
