// 3B görüntüleyicide içe aktarma (cad-ice.js): DXF, OBJ + MTL + doku, GLB, FBX (ASCII), ZIP model paketi, dosya türü denetimi, aktarım raporu.
// Tüm dosyalar test sırasında yapay olarak üretilir; ADeko dosyası kullanılmaz.
const path = require("path");

// --- DXF: katmanlar, 3DFACE, kalınlıklı LWPOLYLINE, blok içinde çokyüzlü POLYLINE, MESH, TEXT (gösterilmez), kağıt alanı nesnesi
const dxf = (() => {
  const s = [];
  const g = (...l) => { for(let i = 0; i < l.length; i += 2) s.push(String(l[i]), String(l[i + 1])); };
  g(0, "SECTION", 2, "HEADER", 9, "$ACADVER", 1, "AC1015", 9, "$INSUNITS", 70, 4, 0, "ENDSEC");
  g(0, "SECTION", 2, "TABLES", 0, "TABLE", 2, "LAYER", 70, 3);
  g(0, "LAYER", 2, "Kapak", 70, 0, 62, 3, 6, "CONTINUOUS");
  g(0, "LAYER", 2, "Gövde", 70, 0, 62, 5, 6, "CONTINUOUS");
  g(0, "LAYER", 2, "Gizli", 70, 0, 62, -1, 6, "CONTINUOUS");
  g(0, "ENDTAB", 0, "ENDSEC");
  g(0, "SECTION", 2, "BLOCKS", 0, "BLOCK", 8, "0", 2, "DOLAP", 70, 0, 10, 0, 20, 0, 30, 0);
  // 600 × 500 × 700 kutu, çokyüzlü mesh (PFACE)
  g(0, "POLYLINE", 8, "Gövde", 66, 1, 10, 0, 20, 0, 30, 0, 70, 64, 71, 8, 72, 6);
  [[0,0,0],[600,0,0],[600,500,0],[0,500,0],[0,0,700],[600,0,700],[600,500,700],[0,500,700]].forEach(p => g(0, "VERTEX", 8, "Gövde", 10, p[0], 20, p[1], 30, p[2], 70, 192));
  [[1,2,3,4],[5,6,7,8],[1,2,6,5],[2,3,7,6],[3,4,8,7],[4,1,5,8]].forEach(f => g(0, "VERTEX", 8, "Gövde", 10, 0, 20, 0, 30, 0, 70, 128, 71, f[0], 72, f[1], 73, f[2], 74, f[3]));
  g(0, "SEQEND", 8, "Gövde", 0, "ENDBLK", 8, "0");
  g(0, "ENDSEC");
  g(0, "SECTION", 2, "ENTITIES");
  g(0, "INSERT", 8, "0", 2, "DOLAP", 10, 0, 20, 0, 30, 0);
  g(0, "INSERT", 8, "0", 2, "DOLAP", 10, 700, 20, 0, 30, 0, 50, 0);
  g(0, "3DFACE", 8, "Kapak", 10, 0, 20, -20, 30, 0, 11, 600, 21, -20, 31, 0, 12, 600, 22, -20, 32, 700, 13, 0, 23, -20, 33, 700);
  g(0, "LWPOLYLINE", 8, "Kapak", 90, 4, 70, 1, 39, 18, 10, 700, 20, -20, 10, 1300, 20, -20, 10, 1300, 20, -2, 10, 700, 20, -2);
  g(0, "MESH", 8, "Tezgah", 71, 2, 72, 0, 91, 0, 92, 4, 10, 0, 20, 0, 30, 700, 10, 1300, 20, 0, 30, 700, 10, 1300, 20, 600, 30, 740, 10, 0, 20, 600, 30, 740, 93, 5, 90, 4, 90, 0, 90, 1, 90, 2, 90, 3);
  g(0, "TEXT", 8, "Kapak", 10, 0, 20, 0, 30, 0, 40, 10, 1, "Not");
  g(0, "LINE", 8, "Gizli", 10, 0, 20, 0, 30, 0, 11, 99999, 21, 0, 31, 0);
  g(0, "LINE", 8, "Kapak", 67, 1, 10, 0, 20, 0, 30, 0, 11, 50000, 21, 0, 31, 0);
  g(0, "ENDSEC", 0, "EOF");
  // 2007 öncesi DXF gibi Türkçe ANSI (windows-1254) kodlu: "ö" = 0xF6
  return Buffer.from(s.join("\r\n") + "\r\n", "latin1").toString("base64");
})();

// --- FBX (ASCII 7.4): Z yukarı, 1 birim = 1 mm (UnitScaleFactor 0.1), malzeme + harici doku adı
const fbx = `; FBX 7.4.0 project file
FBXHeaderExtension:  {
	FBXHeaderVersion: 1003
	FBXVersion: 7400
}
GlobalSettings:  {
	Version: 1000
	Properties70:  {
		P: "UpAxis", "int", "Integer", "",2
		P: "UpAxisSign", "int", "Integer", "",1
		P: "FrontAxis", "int", "Integer", "",1
		P: "FrontAxisSign", "int", "Integer", "",-1
		P: "CoordAxis", "int", "Integer", "",0
		P: "CoordAxisSign", "int", "Integer", "",1
		P: "UnitScaleFactor", "double", "Number", "",0.1
	}
}
Objects:  {
	Geometry: 1000, "Geometry::Kutu", "Mesh" {
		Vertices: *24 {
			a: 0,0,0,600,0,0,600,500,0,0,500,0,0,0,700,600,0,700,600,500,700,0,500,700
		}
		PolygonVertexIndex: *24 {
			a: 0,3,2,-2,4,5,6,-8,0,1,5,-5,1,2,6,-6,2,3,7,-7,3,0,4,-8
		}
		LayerElementUV: 0 {
			Version: 101
			Name: "UVMap"
			MappingInformationType: "ByPolygonVertex"
			ReferenceInformationType: "IndexToDirect"
			UV: *8 {
				a: 0,0,1,0,1,1,0,1
			}
			UVIndex: *24 {
				a: 0,1,2,3,0,1,2,3,0,1,2,3,0,1,2,3,0,1,2,3,0,1,2,3
			}
		}
		LayerElementMaterial: 0 {
			Version: 101
			Name: ""
			MappingInformationType: "AllSame"
			ReferenceInformationType: "IndexToDirect"
			Materials: *1 {
				a: 0
			}
		}
		Layer: 0 {
			Version: 100
			LayerElement:  {
				Type: "LayerElementUV"
				TypedIndex: 0
			}
		}
	}
	Model: 2000, "Model::Kutu", "Mesh" {
		Version: 232
		Properties70:  {
		}
	}
	Material: 3000, "Material::004 ash brown", "" {
		Version: 102
		ShadingModel: "phong"
		Properties70:  {
			P: "DiffuseColor", "Color", "", "A",0.6,0.4,0.25
			P: "Shininess", "double", "Number", "",20
		}
	}
	Texture: 4000, "Texture::Ahsap", "" {
		Type: "TextureVideoClip"
		Version: 202
		TextureName: "Texture::Ahsap"
		FileName: "C:\\Adeko 22\\materials\\ash_color.png"
		RelativeFilename: "ash_color.png"
	}
	Video: 5000, "Video::Ahsap", "Clip" {
		Type: "Clip"
		FileName: "C:\\Adeko 22\\materials\\ash_color.png"
		RelativeFilename: "C:\\Adeko 22\\materials\\ash_color.png"
	}
}
Connections:  {
	C: "OO",2000,0
	C: "OO",1000,2000
	C: "OO",3000,2000
	C: "OO",5000,4000
	C: "OP",4000,3000, "DiffuseColor"
}
`;

const threeRota = async (pg, o) => {
  const nm = path.dirname(o.threeKok);
  await pg.route(/cdn\.jsdelivr\.net\/npm\/(three|three-mesh-bvh|three-gpu-pathtracer)@[\d.]+\/(.*)/, r => {
    const m = r.request().url().match(/npm\/(three|three-mesh-bvh|three-gpu-pathtracer)@[\d.]+\/(.*)$/); r.fulfill({path:path.join(nm, m[1], m[2]), contentType:"application/javascript"}); });
};
// Sayfada: dosyaları üret (OBJ / MTL / PNG / GLB) ve görüntüleyiciyi açan yardımcıları kur
const hazirla = async ([dxf64, fbxMetin]) => {
  const png = async (en, renk) => { const c = document.createElement("canvas"); c.width = c.height = en; const g = c.getContext("2d"); g.fillStyle = renk; g.fillRect(0, 0, en, en); g.fillStyle = "#000"; g.fillRect(0, 0, en / 2, en / 2);
    return (await new Promise(r => c.toBlob(r, "image/png"))).arrayBuffer(); };
  const metin = s => new TextEncoder().encode(s).buffer;
  const b64 = s => { const b = atob(s), u = new Uint8Array(b.length); for(let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u.buffer; };
  // OBJ: metre cinsinden 0.6 × 0.5 × 0.7 dolap, ön yüz kapak malzemesi, diğerleri gövde. Y yukarı (OBJ standardı).
  const v = [[0,0,0],[.6,0,0],[.6,.7,0],[0,.7,0],[0,0,-.5],[.6,0,-.5],[.6,.7,-.5],[0,.7,-.5]];
  const obj = "# test\nmtllib dolap.mtl\no Dolap\n" + v.map(p => "v " + p.join(" ")).join("\n") + "\nvt 0 0\nvt 1 0\nvt 1 1\nvt 0 1\n" +
    "usemtl 001Beyaz Lak EgePres\nf 1/1 2/2 3/3 4/4\nusemtl Govde\nf 5/1 8/4 7/3 6/2\nf 1/1 4/4 8/3 5/2\nf 2/1 6/2 7/3 3/4\nf 4/1 3/2 7/3 8/4\nf 1/1 5/2 6/3 2/4\n";
  const mtl = "newmtl 001Beyaz Lak EgePres\nKd 0.95 0.95 0.92\nNs 300\nmap_Kd Dokular\\kapak.png\n\nnewmtl Govde\nKd 0.5 0.35 0.2\nNs 10\nmap_Kd yok.jpg\n";
  window.__d = {dxf:b64(dxf64), fbx:metin(fbxMetin), obj:metin(obj), mtl:metin(mtl), kapak:await png(8, "#f0f0e8"), fazla:await png(2, "#123456"), ash:await png(4, "#996644")};
  // GLB: GLTFExporter ile metre cinsinden 0.6 (x) × 0.9 (y, yukarı) × 0.5 (z) kutu
  const THREE = await import("three"), {GLTFExporter} = await import("three/addons/exporters/GLTFExporter.js");
  const m = new THREE.Mesh(new THREE.BoxGeometry(.6, .9, .5), new THREE.MeshStandardMaterial({name:"Tezgah Beyaz", color:0xeeeeee, roughness:.2}));
  m.position.set(.3, .45, .25); const sc = new THREE.Scene(); sc.add(m);
  window.__d.glb = await new GLTFExporter().parseAsync(sc, {binary:true});
  window.__ac = async (o) => {
    document.querySelectorAll(".cad").forEach(x => x.remove());
    const mod = await import(new URL("cad3b.js", document.baseURI).href);
    mod.cadGoster(o);
    const t0 = Date.now();
    while(Date.now() - t0 < 20000){
      const k = document.querySelector(".cad");
      if(k && (k.querySelector("canvas") && k.aktarimRaporu !== undefined || /açılamadı|bulunamadı/.test(k.querySelector(".cad-alan").textContent))) break;
      await new Promise(r => setTimeout(r, 50));
    }
    const k = document.querySelector(".cad");
    return {hata:(k.querySelector(".cad-yuk") || {}).textContent || "", bilgi:k.querySelector(".cad-bilgi").textContent, rapor:k.aktarimRaporu || null, baslik:k.querySelector("b").textContent};
  };
};

const boyut = b => (b.match(/boyutu: ([\d.]+) × ([\d.]+) × ([\d.]+)/) || []).slice(1).map(Number);

const tumu = ({test}) => {
  test("DXF: katmanlar, bloklar, çokyüzlü mesh, MESH, kalınlık; Türkçe ANSI; atlananlar raporda", async (o, a) => {
    if(!o.threeKok) return a.dogru(true, "three.js kurulu değil, atlandı");
    const pg = await o.sayfa(); await threeRota(pg, o); await pg.evaluate(hazirla, [dxf, fbx]);
    const r = await pg.evaluate(() => __ac({ad:"Mutfak.dxf", veri:__d.dxf}));
    a.esit(r.hata, "", "Açılmalı");
    a.esit(boyut(r.bilgi), [1300, 620, 740], "Model boyutu (mm): " + r.bilgi);
    const katmanlar = await pg.evaluate(() => { document.querySelector('.cad [data-m="katman"]').click(); return [...document.querySelectorAll(".cad-katman label")].map(l => l.textContent); });
    a.esit(katmanlar.sort(), ["Gövde", "Kapak", "Tezgah"], "Katmanlar (Türkçe ad, gizli katman yok)");
    a.esit(r.rapor.atlanan.TEXT, 1, "TEXT atlandı ve sayıldı");
    a.esit(r.rapor.atlanan["LINE (kağıt alanı)"], 1, "Kağıt alanı nesnesi sayıldı");
    a.esit(Number((r.bilgi.match(/(\d+) yüzey/) || [])[1]), 2 * 12 + 2 + 8 + 2, "Yüzey sayısı: " + r.bilgi);
    // Rapor paneli
    await pg.click('.cad [data-m="rapor"]');
    const t = await pg.textContent(".cad-rapor");
    a.dogru(/TEXT: 1/.test(t) && /DXF/.test(t), "Rapor paneli: " + t.slice(0, 200));
    // İkili DXF ve sahte dosyalar reddedilir
    const ikili = await pg.evaluate(() => __ac({ad:"x.dxf", veri:new TextEncoder().encode("AutoCAD Binary DXF\r\n\x1a\0....").buffer}));
    a.dogru(/İkili \(binary\) DXF desteklenmiyor/.test(ikili.hata), ikili.hata);
    const sahte = await pg.evaluate(() => __ac({ad:"x.glb", veri:__d.kapak}));
    a.dogru(/GLB dosyası değil/.test(sahte.hata), sahte.hata);
    const sahte2 = await pg.evaluate(() => __ac({ad:"resim.dwg", veri:__d.kapak}));
    a.dogru(/DWG dosyası değil/.test(sahte2.hata), sahte2.hata);
    const exe = await pg.evaluate(() => __ac({ad:"virus.exe", veri:__d.kapak}));
    a.dogru(/desteklenmeyen dosya türü/.test(exe.hata), exe.hata);
    await pg.kapat();
  });

  test("OBJ + MTL + doku: malzeme adları katman olur, doku ve UV uygulanır, eksik / fazla dosya raporlanır, kütüphaneyle otomatik eşleşir", async (o, a) => {
    if(!o.threeKok) return a.dogru(true, "three.js kurulu değil, atlandı");
    const pg = await o.sayfa(); await threeRota(pg, o); await pg.evaluate(hazirla, [dxf, fbx]);
    await pg.evaluate(async () => {
      await Depo.kaydet("malzeme_kutuphanesi", [{id:"ege", ad:"Beyaz lake", uretici:"Egepres", kod:"EP-001", kategori:"Lake", renk:"#fafaf5", yuzey:"Parlak", parlaklik:80, puruzluluk:10,
        olcek:{u:1, v:1}, yon:"Yok", etiketler:"", aciklama:"", kaynak:"ADeko 22", kaynakAd:"001Beyaz Lak EgePres", doku:{}, ek:{}, olusma:1}]);
    });
    await pg.evaluate(() => __ac({ad:"dolap.obj", dosyalar:Promise.resolve({red:[], dosyalar:[{ad:"dolap.obj", veri:__d.obj}, {ad:"dolap.mtl", veri:__d.mtl}, {ad:"kapak.png", veri:__d.kapak}]})}));
    // Dosyadaki malzemeler: Govde'nin dokusu bulunamadı → dosyadaki düz renk; kapak dokulu + UV
    const d = await pg.evaluate(() => { const k = document.querySelector(".cad"), g = k.katmanMalzemesi("Govde"), kp = k.katmanMalzemesi("001Beyaz Lak EgePres");
      return {govdeRenk:g.color.getHexString(), govdeHarita:!!g.map, kapakHarita:!!(kp.map && kp.map.image && kp.map.image.width === 8)}; });
    a.esit(d, {govdeRenk:"805933", govdeHarita:false, kapakHarita:true}, "Dosyadaki malzemeler");
    const r = await pg.evaluate(() => __ac({ad:"dolap.obj", malzeme:cadMalzemeSaglayici("cadMalzeme:obj1"), dosyalar:Promise.resolve({red:[], dosyalar:[
      {ad:"dolap.obj", veri:__d.obj}, {ad:"dolap.mtl", veri:__d.mtl}, {ad:"kapak.png", veri:__d.kapak}, {ad:"fazla.png", veri:__d.fazla}, {ad:"sahte.jpg", veri:__d.mtl}, {ad:"ikinci.stl", veri:__d.mtl}]})}));
    a.esit(r.hata, ""); a.esit(r.baslik, "dolap.obj");
    a.esit(boyut(r.bilgi), [600, 500, 700], "Metre → mm, Y yukarı → Z yukarı: " + r.bilgi);
    a.dogru(/metre kabul edildi/.test(r.rapor.birim), r.rapor.birim);
    a.esit(r.rapor.malzemeler.map(m => m.ad).sort(), ["001Beyaz Lak EgePres", "Govde"]);
    a.esit(r.rapor.malzemeler.find(m => m.ad === "001Beyaz Lak EgePres").doku, "kapak.png", "Doku adı raporda");
    a.esit(r.rapor.eksik, ["yok.jpg"], "Eksik doku");
    a.esit(r.rapor.kullanilmayan, ["fazla.png"], "Kullanılmayan dosya");
    a.dogru(r.rapor.uyarilar.some(x => /sahte\.jpg: dosya içeriği uzantısıyla uyuşmuyor/.test(x)), "İmzası uyuşmayan ek reddedildi");
    a.dogru(r.rapor.uyarilar.some(x => /ikinci\.stl: açılmadı/.test(x)), "İkinci model açılmadı");
    a.dogru(/aktarım uyarısı/.test(r.bilgi), "Bilgi satırında uyarı düğmesi");
    // Kütüphanedeki ADeko adıyla otomatik eşleşme
    a.esit(await pg.getAttribute(".cad", "data-otomatik"), "1");
    a.esit(await pg.evaluate(() => document.querySelector(".cad").katmanMalzemesi("001Beyaz Lak EgePres").color.getHexString()), "fafaf5");
    // Birim elle değiştirilir → yeniden açılır
    await pg.click('.cad [data-m="rapor"]');
    a.dogru(/yok\.jpg/.test(await pg.textContent(".cad-rapor")), "Eksik dosya panelde");
    await pg.click('.cad-rapor [data-cr="birim"][data-v="cm"]');
    await pg.waitForFunction(() => { const k = document.querySelector(".cad"); return k && k.querySelector("canvas") && /cm/.test((k.aktarimRaporu || {}).birim || ""); }, null, {timeout:20000});
    a.esit(boyut(await pg.textContent(".cad-bilgi")), [6, 5, 7], "cm seçilince");
    // Z yukarı
    await pg.click('.cad [data-m="rapor"]'); await pg.click('.cad-rapor [data-cr="eksen"]');
    await pg.waitForFunction(() => { const k = document.querySelector(".cad"); return k && k.querySelector("canvas") && /Z ekseni/.test((k.aktarimRaporu || {}).eksen || ""); }, null, {timeout:20000});
    a.esit(boyut(await pg.textContent(".cad-bilgi")), [6, 7, 5], "Z yukarı seçilince");
    // Rapor .txt olarak indirilir
    await pg.click('.cad [data-m="rapor"]');
    const [ind] = await Promise.all([pg.waitForEvent("download"), pg.click('.cad-rapor [data-cr="indir"]')]);
    const yol = await ind.path(), txt = require("fs").readFileSync(yol, "utf8");
    a.dogru(/BULUNAMAYAN BAĞLI DOSYALAR[\s\S]*yok\.jpg/.test(txt) && /DOSYADAKİ MALZEMELER \(2\)/.test(txt), txt.slice(0, 300));
    await pg.kapat();
  });

  test("GLB ve FBX: birim (metre / FBX birim katsayısı), yukarı eksen, malzeme adı, harici doku", async (o, a) => {
    if(!o.threeKok) return a.dogru(true, "three.js kurulu değil, atlandı");
    const pg = await o.sayfa(); await threeRota(pg, o); await pg.evaluate(hazirla, [dxf, fbx]);
    const g = await pg.evaluate(() => __ac({ad:"tezgah.glb", veri:__d.glb}));
    a.esit(g.hata, ""); a.esit(boyut(g.bilgi), [600, 500, 900], "GLB: " + g.bilgi);
    a.esit(g.rapor.malzemeler.map(m => [m.ad, m.puruzluluk]), [["Tezgah Beyaz", 20]]);
    a.esit(g.rapor.uyarilar, [], "GLB uyarısız");
    // FBX: doku dosyası verilmeden → eksik raporlanır
    const f = await pg.evaluate(() => __ac({ad:"ada.fbx", veri:__d.fbx}));
    a.esit(f.hata, "", "FBX açılmalı");
    a.esit(boyut(f.bilgi), [600, 500, 700], "FBX (Z yukarı, mm): " + f.bilgi);
    a.dogru(/1 birim = 0\.1 cm/.test(f.rapor.birim), f.rapor.birim);
    a.esit(f.rapor.malzemeler.map(m => m.ad), ["004 ash brown"]);
    a.esit(f.rapor.eksik, ["ash_color.png"]);
    // FBX + doku birlikte (ZIP yerine dosya listesi)
    const f2 = await pg.evaluate(() => __ac({ad:"ada.fbx", dosyalar:Promise.resolve({red:[], dosyalar:[{ad:"ada.fbx", veri:__d.fbx}, {ad:"ash_color.png", veri:__d.ash}]})}));
    a.esit(f2.rapor.eksik, []); a.esit(f2.rapor.malzemeler[0].doku, "ash_color.png");
    a.esit(await pg.evaluate(() => { const m = document.querySelector(".cad").katmanMalzemesi("004 ash brown"); return !!(m.map && m.map.image && m.map.image.width === 4); }), true, "FBX dokusu uygulandı");
    await pg.kapat();
  });

  test("Yükleme: OBJ + MTL + doku tek model paketi olur; paket ZIP'ten açılır; bilgisayardan çoklu seçim", async (o, a) => {
    if(!o.threeKok || !o.kutuphane.zip) return a.dogru(true, "three.js / JSZip kurulu değil, atlandı");
    const pg = await o.sayfa(); await threeRota(pg, o); await pg.evaluate(hazirla, [dxf, fbx]);
    const p = await pg.evaluate(async () => {
      const f = (ad, b, t) => new File([b], ad, {type:t || ""});
      const sorunlu = [];
      const l = await cadPaketle([f("dolap.obj", __d.obj), f("dolap.mtl", __d.mtl), f("kapak.png", __d.kapak, "image/png"), f("foto.png", __d.fazla, "image/png"), f("bos.zip", new Uint8Array([80, 75, 5, 6, ...new Array(18).fill(0)]))], sorunlu);
      const zip = l.find(x => /\.model\.zip$/.test(x.name)), z = await JSZip.loadAsync(zip);
      window.__paket = zip;
      return {adlar:l.map(x => x.name), icerik:Object.keys(z.files).sort(), sorunlu, cad:CAD_UZANTI.test(zip.name), tur:cadTuru(zip.name)};
    });
    a.esit(p.adlar, ["dolap.model.zip", "foto.png"], "Paket + bağımsız fotoğraf");
    a.esit(p.icerik, ["dolap.mtl", "dolap.obj", "kapak.png"]);
    a.dogru(p.sorunlu.length === 1 && /bos\.zip \(içinde 3B model yok\)/.test(p.sorunlu[0]), JSON.stringify(p.sorunlu));
    a.dogru(p.cad && p.tur === "application/zip");
    // Kayıtlı paket açılır (cadAc ZIP'i açar)
    await pg.evaluate(async () => { await cadAc("dolap.model.zip", __paket.arrayBuffer()); });
    await pg.waitForFunction(() => { const k = document.querySelector(".cad"); return k && k.querySelector("canvas") && k.aktarimRaporu; }, null, {timeout:20000});
    const r = await pg.evaluate(() => { const k = document.querySelector(".cad"); return {baslik:k.querySelector("b").textContent, eksik:k.aktarimRaporu.eksik, bilgi:k.querySelector(".cad-bilgi").textContent}; });
    a.esit(r.baslik, "dolap.obj"); a.esit(r.eksik, ["yok.jpg"]); a.esit(boyut(r.bilgi), [600, 500, 700]);
    // Bilgisayardan çoklu seçim (ZIP + ayrı dosya)
    await pg.evaluate(() => document.querySelectorAll(".cad").forEach(x => x.remove()));
    const [sec] = await Promise.all([pg.waitForEvent("filechooser"), pg.evaluate(() => EYLEM.cadYerel())]);
    a.dogru(sec.isMultiple(), "Çoklu seçim");
    await sec.setFiles([{name:"tezgah.zip", mimeType:"application/zip", buffer:Buffer.from(await pg.evaluate(async () => { await jszipYukle(); const z = new JSZip(); z.file("model/tezgah.glb", __d.glb); z.file("oku.txt", "x");
      const b = new Uint8Array(await z.generateAsync({type:"arraybuffer"})); let s = ""; b.forEach(x => { s += String.fromCharCode(x); }); return btoa(s); }), "base64")}]);
    await pg.waitForFunction(() => { const k = document.querySelector(".cad"); return k && k.querySelector("canvas") && k.aktarimRaporu; }, null, {timeout:20000});
    const y = await pg.evaluate(() => { const k = document.querySelector(".cad"); return {baslik:k.querySelector("b").textContent, uyari:k.aktarimRaporu.uyarilar}; });
    a.esit(y.baslik, "tezgah.glb");
    a.dogru(y.uyari.some(x => /oku\.txt: desteklenmeyen dosya türü/.test(x)), JSON.stringify(y.uyari));
    await pg.kapat();
  });
};
module.exports = Object.assign(tumu, {hazirla, dxf, fbx});
