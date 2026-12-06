"use strict";
// Güneş Mobilya — malzeme kütüphanesi (güncelleme 18)
// Güneş Mobilya'nın kendi, üreticiden bağımsız malzeme kataloğu. Kayıtlar "malzeme_kutuphanesi" tablosunda durur.
//  * ADeko 22 malzemeleri (.xmat / .xinfo + doku resimleri) içe aktarılır: ADeko dosyaları yalnız OKUNUR, hiçbir zaman değiştirilmez;
//    kütüphanedeki kayıt ayrı bir kopyadır, ham ADeko bilgileri "ek.adeko" içinde değiştirilmeden saklanır.
//  * Başka üreticiler (AGT, Kastamonu Entegre, Yıldız Entegre, Egger …) elle veya ileride kendi aktarıcılarıyla aynı tabloya eklenir.
//  * Doku resimleri özel "dosyalar" deposunda malzeme/<id>/ altında durur (lisanslı dokular herkese açık paylaşılmaz).
// Not: Bu ekranlar mevcut katalog ve 3B görüntüleyiciyi değiştirmez; yalnız katalogdan bir giriş düğmesi vardır.

const MALZEME_KATEGORI = ["MDF", "Suntalam", "Ahşap", "Lake", "Akrilik", "Membran", "Mermer", "Granit", "Kuvars", "Tezgâh", "Kapak modelleri", "Kulplar", "Aksesuarlar", "Zemin / duvar", "Diğer"];
const MALZEME_YUZEY = ["Mat", "Süper mat", "Yarı mat", "Parlak", "Süper parlak", "Dokulu"];
const MALZEME_YON = ["Yok", "Yatay", "Dikey"];
const URETICI_ORNEK = ["AGT", "Kastamonu Entegre", "Yıldız Entegre", "Egger", "Egepres", "Decodoor", "Starwood", "SFC"];
const KAYNAK_ADEKO = "ADeko 22", KAYNAK_ELLE = "Elle eklendi";
const MALZEME_KLASOR = "malzeme/";
// Dosya türü ve boyut sınırları (aktarımda uzantı + dosya imzası birlikte denetlenir)
const MALZEME_UZANTI = {xmat:"xml", xinfo:"xml", jpg:"jpeg", jpeg:"jpeg", png:"png", zip:"zip"};
// Resimde pratik bir boyut sınırı yok (yalnız tarayıcının açabileceği kadar); büyük dokular yüklenmeden önce küçültülür.
const MALZEME_SINIR = {resim:1024 * 1048576, xml:256 * 1024, zip:2048 * 1048576, dosyaSayisi:20000};
const DOKU_EN_BUYUK = 2048;          // bundan büyük dokular küçültülür (3B görüntüleyicide performans)
const DOKU_YUKLEME_SINIR = 45 * 1048576;   // Supabase ücretsiz planı dosya başına 50 MB; bunu aşan doku yine de küçültülür

const malzemeKucuk = s => String(s == null ? "" : s).toLocaleLowerCase("tr");
const malzemeKodNorm = s => malzemeKucuk(s).replace(/[\s\-_.\/]+/g, "");
const malzemeDokuYollari = m => { const d = (m && m.doku) || {}; return ["renk", "normal", "parlak", "onizleme"].map(k => d[k]).filter(x => typeof x === "string" && x.indexOf(MALZEME_KLASOR) === 0); };
const malzemeUreticileri = () => Array.from(new Set(URETICI_ORNEK.concat(veri.malzeme_kutuphanesi.map(m => m.uretici).filter(Boolean)))).sort((a, b) => a.localeCompare(b, "tr"));
const yuzdeYaz = n => "%" + Math.round(Number(n) || 0);
const olcekYaz = o => o && (o.u || o.v) ? sayiYaz(o.u || 0) + " × " + sayiYaz(o.v || 0) : "—";

function malzemeEksikUyari(baslik){
  return {baslik, geri:true, html:'<div class="uyari">Malzeme kütüphanesi için Supabase\'de <b>supabase-guncelleme-18.sql</b> dosyasını çalıştırın (veya supabase-tum-kurulum.sql), sonra sayfayı yenileyin.</div>'};
}

/* ================= KÜTÜPHANE EKRANI ================= */
let malzemeArama = "";
const malzemeFiltre = {kat:"hepsi", uretici:"", kaynak:"", yuzey:""};
const MALZEME_SIRA = {ad:["Ad (A–Z)", kiyas(m => m.ad)], yeni:["En yeni", kiyas(m => m.olusma, true)], uretici:["Üretici", (a, b) => kiyas(m => m.uretici)(a, b) || kiyas(m => m.ad)(a, b)],
  kod:["Ürün kodu", kiyas(m => m.kod)]};

// Arama: her kelime ad, üretici, seri, kod, kategori, etiket veya renkte geçmeli; ürün kodu boşluk / tire farkı gözetmeden bulunur
function malzemeAra(l, q){
  const kel = malzemeKucuk(q).split(/\s+/).filter(Boolean);
  if(!kel.length) return l;
  return l.filter(m => {
    const metin = malzemeKucuk([m.ad, m.uretici, m.seri, m.kod, m.kategori, m.etiketler, m.renk, m.yuzey, m.kaynakAd].join(" ")), kod = malzemeKodNorm(m.kod);
    return kel.every(k => metin.indexOf(k) >= 0 || (kod && malzemeKodNorm(k) && kod.indexOf(malzemeKodNorm(k)) >= 0));
  });
}
function malzemeSuzulmus(){
  const f = malzemeFiltre;
  return malzemeAra(veri.malzeme_kutuphanesi.filter(m => (f.kat === "hepsi" || m.kategori === f.kat) && (!f.uretici || m.uretici === f.uretici) &&
    (!f.kaynak || m.kaynak === f.kaynak) && (!f.yuzey || m.yuzey === f.yuzey)), malzemeArama);
}
// Kart görseli: küçük önizleme (kayıtta) yoksa ortalama renk
const malzemeKapak = m => {
  const k = (m.doku || {}).kucuk;
  return k && /^data:image\/(jpeg|png);base64,/.test(k) ? '<img src="' + esc(k) + '" alt="" loading="lazy">' : '<span class="mk-renk" style="background:' + esc(renkGecerli(m.renk) || "#d6d3d1") + '"></span>';
};
const renkGecerli = r => /^#[0-9a-f]{6}$/i.test(r || "") ? r : "";
function malzemeListesiHtml(){
  if(!veri.malzeme_kutuphanesi.length) return '<div class="kart">' + bos("katalog", "Kütüphanede henüz malzeme yok. “ADeko'dan aktar” ile ADeko 22 malzemelerinizi alın veya “Yeni malzeme” ile elle ekleyin.") + '</div>';
  const hz = listeHazirla("malzeme", MALZEME_SIRA, malzemeSuzulmus());
  if(!hz.toplam) return '<div class="kart">' + bos("ara", "Aramaya uyan malzeme bulunamadı.") + '</div>';
  return '<div class="proje-izgara malzeme-izgara">' + hz.l.map(m =>
    '<button class="proje-kart" data-git="malzeme/' + esc(m.id) + '"><span class="kapak">' + malzemeKapak(m) +
      (m.kaynak ? '<span class="sayi">' + esc(m.kaynak) + '</span>' : '') + '</span>' +
    '<span class="pk"><b>' + esc(m.ad) + '</b><span>' + (esc([m.uretici, m.kod].filter(Boolean).join(" · ")) || '<i>Üretici belirtilmemiş</i>') + '</span>' +
      '<span>' + esc([m.kategori, m.yuzey].filter(Boolean).join(" · ")) + '</span></span></button>').join("") + '</div>' + dahaFazla("malzeme", hz);
}
function ekranMalzemeKutuphanesi(){
  if(eksikTablo.malzeme_kutuphanesi) return malzemeEksikUyari("Malzeme kütüphanesi");
  const l = veri.malzeme_kutuphanesi, f = malzemeFiltre;
  const sayi = k => l.filter(m => m.kategori === k).length;
  const katlar = MALZEME_KATEGORI.filter(k => sayi(k)).concat(Array.from(new Set(l.map(m => m.kategori))).filter(k => k && MALZEME_KATEGORI.indexOf(k) < 0));
  if(f.kat !== "hepsi" && katlar.indexOf(f.kat) < 0) f.kat = "hepsi";
  const secim = (ad, bas, liste) => '<label>' + bas + '<select class="kutu" data-malzeme-filtre="' + ad + '"><option value="">Tümü</option>' +
    liste.map(x => '<option value="' + esc(x) + '"' + (x === f[ad] ? ' selected' : '') + '>' + esc(x) + '</option>').join("") + '</select></label>';
  const tekil = a => Array.from(new Set(l.map(m => m[a]).filter(Boolean))).sort((x, y) => x.localeCompare(y, "tr"));
  const html = '<div class="kart"><div class="alt-bilgi" style="margin:0">Güneş Mobilya\'nın kendi malzeme kataloğu · ' + l.length + ' malzeme. ' +
      'ADeko 22\'den aktarılan ve elle eklenen (AGT, Kastamonu Entegre, Yıldız Entegre, Egger …) malzemeler burada birlikte durur. ADeko\'daki özgün dosyalar değiştirilmez.</div></div>' +
    '<div class="buton-sira yonetici-ozel malzeme-dugmeler"><button class="buton" data-git="malzeme-aktar">' + ik("yukle") + 'ADeko\'dan aktar</button>' +
      '<button class="buton ikincil" data-git="malzeme-form/-">' + ik("arti") + 'Yeni malzeme</button>' +
      '<button class="buton ikincil" data-git="malzeme-eslesme">' + ik("kup") + 'Otomatik eşleştirmeler (' + Object.keys(eslesmeAyari().kurallar).length + ')</button></div>' +
    (yetki.yonetici ? '' : '<div class="alt-bilgi" style="margin:0 0 10px">ADeko\'dan aktarma ve malzeme ekleme yalnız yönetici hesabıyla yapılır.</div>') +
    bolum("Malzemeler") +
    '<div class="ara">' + ik("ara") + '<input id="mAra" class="kutu" placeholder="Ad, marka, ürün kodu, renk ara…" value="' + esc(malzemeArama) + '" autocomplete="off"></div>' +
    '<div class="secenekler" style="margin-bottom:10px">' + ["hepsi"].concat(katlar).map(k => '<button type="button" class="secenek' + (k === f.kat ? ' secili' : '') + '" data-is="malzemeKat" data-arg="' + esc(k) + '">' +
      (k === "hepsi" ? "Tümü (" + l.length + ")" : esc(k) + " (" + sayi(k) + ")") + '</button>').join("") + '</div>' +
    '<div class="liste-arac malzeme-suzgec">' + secim("uretici", "Üretici", tekil("uretici")) + secim("kaynak", "Kaynak", tekil("kaynak")) + secim("yuzey", "Yüzey", tekil("yuzey")) + '</div>' +
    listeArac("malzeme", MALZEME_SIRA) + '<div id="malzemeListe">' + malzemeListesiHtml() + '</div>';
  return {baslik:"Malzeme kütüphanesi", geri:true, html, sonra(){
    const a = document.getElementById("mAra"); let z = null;
    a.addEventListener("input", () => { clearTimeout(z); z = setTimeout(() => { malzemeArama = a.value; delete listeFazla.malzeme; document.getElementById("malzemeListe").innerHTML = malzemeListesiHtml(); }, 120); });
    document.querySelectorAll("[data-malzeme-filtre]").forEach(s => s.addEventListener("change", () => { malzemeFiltre[s.getAttribute("data-malzeme-filtre")] = s.value; delete listeFazla.malzeme; yerindeCiz(); }));
  }};
}
EYLEM.malzemeKat = (el, k) => { malzemeFiltre.kat = k; delete listeFazla.malzeme; yerindeCiz(); };

/* --- Malzeme kartı (ayrıntı) --- */
function ekranMalzemeKart(id){
  if(eksikTablo.malzeme_kutuphanesi) return malzemeEksikUyari("Malzeme");
  const m = bul("malzeme_kutuphanesi", id);
  if(!m) return {baslik:"Malzeme", geri:true, html:'<div class="kart">' + bos("ara", "Malzeme bulunamadı (silinmiş olabilir).") + '</div>'};
  const d = m.doku || {}, ad = (m.ek || {}).adeko, tahmin = (m.ek || {}).tahmin;
  const resim = d.onizleme || d.renk;
  // İmzalı bağlantı alınamazsa / resim açılamazsa küçük önizleme (o da yoksa renk) gösterilir
  const yedek = d.kucuk && /^data:image\/(jpeg|png);base64,/.test(d.kucuk) ? d.kucuk : "";
  const buyuk = resim && cevrimici && yedek ? '<img data-yol="' + esc(resim) + '" alt="' + esc(m.ad) + '" src="' + esc(yedek) + '" onerror="this.onerror=null;this.removeAttribute(\'data-yol\');this.src=this.getAttribute(\'data-yedek\')" data-yedek="' + esc(yedek) + '">' : malzemeKapak(m);
  const doku = [["renk", "Renk dokusu"], ["normal", "Normal haritası"], ["parlak", "Parlaklık haritası"], ["onizleme", "Önizleme"]].filter(([k]) => d[k]);
  let html = '<div class="kart"><div class="kapak malzeme-buyuk">' + buyuk + '</div>' +
      '<h2 class="malzeme-ad">' + esc(m.ad) + '</h2>' +
      bilgiSatir("Üretici", esc(m.uretici || "—")) + (m.seri ? bilgiSatir("Seri / koleksiyon", esc(m.seri)) : '') + bilgiSatir("Ürün kodu", esc(m.kod || "—")) +
      bilgiSatir("Kategori", esc(m.kategori || "—")) +
      bilgiSatir("Renk", renkGecerli(m.renk) ? '<span class="mk-nokta" style="background:' + esc(m.renk) + '"></span>' + esc(m.renk) : "—") +
      bilgiSatir("Yüzey tipi", esc(m.yuzey || "—")) +
      bilgiSatir("Parlaklık" + (tahmin ? " (tahmini)" : ""), yuzdeYaz(m.parlaklik)) + bilgiSatir("Pürüzlülük" + (tahmin ? " (tahmini)" : ""), yuzdeYaz(m.puruzluluk)) +
      bilgiSatir("Doku ölçeği", olcekYaz(m.olcek)) + bilgiSatir("Doku yönü", esc(m.yon || "—")) +
      (m.etiketler ? bilgiSatir("Etiketler", esc(m.etiketler)) : '') +
      bilgiSatir("Kaynak", esc([m.kaynak, m.kaynakAd && m.kaynakAd !== m.ad ? "“" + m.kaynakAd + "”" : ""].filter(Boolean).join(" ") || "—")) +
      (m.olusma ? bilgiSatir("Eklenme", tarihYaz(new Date(m.olusma).toISOString().slice(0, 10))) : '') +
      (m.aciklama ? '<div class="alt-bilgi" style="white-space:pre-wrap">' + esc(m.aciklama) + '</div>' : '') +
      '<div class="buton-sira yonetici-ozel" style="margin-top:12px"><button class="buton ikincil kucuk" data-git="malzeme-form/' + esc(m.id) + '">' + ik("kalem") + 'Düzenle</button>' +
      '<button class="buton ikincil kucuk" data-is="malzemeSil" data-arg="' + esc(m.id) + '">' + ik("sil") + 'Sil</button></div></div>';
  if(doku.length) html += '<div class="kart">' + kartBaslik("Doku dosyaları") + '<div class="alt-bilgi" style="margin:0 0 6px">Özel depoda durur; yalnız giriş yapanlar açabilir.</div>' +
    doku.map(([k, y]) => bilgiSatir(y, typeof d[k] === "string" && d[k].indexOf(MALZEME_KLASOR) === 0 && cevrimici ? '<a data-yol="' + esc(d[k]) + '" target="_blank" rel="noopener">Aç</a>' : "—")).join("") + '</div>';
  if(ad) html += '<div class="kart"><details><summary class="kart-baslik" style="cursor:pointer">Özgün ADeko bilgileri (değiştirilmeden saklanır)</summary>' +
    '<pre class="malzeme-ham">' + esc(JSON.stringify(ad, null, 2)) + '</pre></details></div>';
  return {baslik:"Malzeme", geri:true, html, sonra(){ galeriDoldur(); }};
}
EYLEM.malzemeSil = (el, id) => {
  if(!yetki.yonetici) return;
  const m = bul("malzeme_kutuphanesi", id); if(!m) return;
  onayla("Malzeme silinsin mi?", "“" + m.ad + "” kütüphaneden çöp kutusuna taşınır; " + sistem().copGun + " gün içinde geri yüklenebilir. ADeko'daki özgün dosyalar etkilenmez.", "Sil", () => islem(null, async () => {
    await Depo.sil("malzeme_kutuphanesi", id);
    bildir("Malzeme çöp kutusuna taşındı"); git("malzemekutuphanesi");
  }));
};

/* --- Elle ekleme / düzenleme --- */
function ekranMalzemeForm(id){
  if(eksikTablo.malzeme_kutuphanesi) return malzemeEksikUyari("Malzeme");
  if(!yetki.yonetici) return {baslik:"Malzeme", geri:true, html:'<div class="uyari">Malzeme eklemek ve düzenlemek yalnız yöneticiye açıktır.</div>'};
  const m = bul("malzeme_kutuphanesi", id);
  const v = m || {kategori:"MDF", yuzey:"Mat", yon:"Yok", parlaklik:20, puruzluluk:60, olcek:{u:1, v:1}, renk:"#d6d3d1"};
  form = {kategori:v.kategori || "Diğer", yuzey:v.yuzey || "", yon:v.yon || "Yok", doku:null, _surum: m ? m._surum : null};
  const kat = MALZEME_KATEGORI.concat(v.kategori && MALZEME_KATEGORI.indexOf(v.kategori) < 0 ? [v.kategori] : []);
  const alan = (id_, et, deger_, ek) => '<label class="etiket" for="' + id_ + '">' + et + '</label><input id="' + id_ + '" class="kutu" ' + (ek || 'maxlength="120"') + ' value="' + esc(deger_ == null ? "" : deger_) + '">';
  const o = v.olcek || {};
  const html = '<div class="kart form-kart">' +
    '<label class="etiket" for="mAd" style="margin-top:0">Malzeme adı</label><input id="mAd" class="kutu" maxlength="120" value="' + esc(v.ad || "") + '" placeholder="Örn: Beyaz parlak lake">' +
    alan("mUretici", 'Üretici <span class="ist">(marka)</span>', v.uretici, 'maxlength="80" list="mUreticiler" placeholder="AGT, Kastamonu Entegre, Yıldız Entegre, Egger…"') +
    '<datalist id="mUreticiler">' + malzemeUreticileri().map(u => '<option value="' + esc(u) + '">').join("") + '</datalist>' +
    alan("mSeri", 'Seri / koleksiyon <span class="ist">(isteğe bağlı)</span>', v.seri, 'maxlength="80"') +
    alan("mKod", 'Ürün kodu <span class="ist">(üreticinin kodu)</span>', v.kod, 'maxlength="60"') +
    '<label class="etiket">Kategori</label>' + secenekler("kategori", kat, form.kategori) +
    '<label class="etiket" for="mRenk">Renk</label><div style="display:flex;gap:10px;align-items:center"><input type="color" id="mRenkSec" value="' + esc(renkGecerli(v.renk) || "#d6d3d1") + '" style="width:48px;height:40px;border:0;background:none;padding:0">' +
      '<input id="mRenk" class="kutu" maxlength="7" value="' + esc(renkGecerli(v.renk) || "") + '" placeholder="#rrggbb"></div>' +
    '<label class="etiket">Yüzey tipi</label>' + secenekler("yuzey", MALZEME_YUZEY.concat(v.yuzey && MALZEME_YUZEY.indexOf(v.yuzey) < 0 ? [v.yuzey] : []), form.yuzey) +
    '<div class="iki-sutun" style="display:grid;grid-template-columns:1fr 1fr;gap:10px">' +
      '<div>' + alan("mParlak", 'Parlaklık <span class="ist">(0–100)</span>', Math.round(Number(v.parlaklik) || 0), 'inputmode="numeric" maxlength="3"') + '</div>' +
      '<div>' + alan("mPuruz", 'Pürüzlülük <span class="ist">(0–100)</span>', Math.round(Number(v.puruzluluk) || 0), 'inputmode="numeric" maxlength="3"') + '</div>' +
      '<div>' + alan("mOlcekU", 'Doku ölçeği U', o.u != null ? sayiYaz(o.u) : "1", 'inputmode="decimal" maxlength="10"') + '</div>' +
      '<div>' + alan("mOlcekV", 'Doku ölçeği V', o.v != null ? sayiYaz(o.v) : "1", 'inputmode="decimal" maxlength="10"') + '</div></div>' +
    '<label class="etiket">Doku yönü</label>' + secenekler("yon", MALZEME_YON, form.yon) +
    alan("mEtiket", 'Etiketler <span class="ist">(isteğe bağlı)</span>', v.etiketler, 'maxlength="200" placeholder="mutfak kapağı, parlak"') +
    '<label class="etiket" for="mAciklama">Açıklama <span class="ist">(isteğe bağlı)</span></label><textarea id="mAciklama" class="kutu" maxlength="1000">' + esc(v.aciklama || "") + '</textarea>' +
    '<div class="form-bolum">Doku resmi</div>' +
    '<button type="button" class="buton ikincil kucuk" style="margin-top:10px" onclick="document.getElementById(\'mDoku\').click()">' + ik("yukle") + ((v.doku || {}).renk ? 'Doku resmini değiştir' : 'Doku resmi seç') + '</button>' +
    '<input type="file" id="mDoku" accept=".jpg,.jpeg,.png,image/jpeg,image/png" style="display:none">' +
    '<div class="alt-bilgi" id="mDokuYazi">JPG veya PNG; büyük resimler kendiliğinden küçültülür. ' + (cevrimici ? 'Resim özel depoya yüklenir.' : 'Bu cihaz modunda yalnız küçük önizleme ve ortalama renk saklanır.') + '</div>' +
    (m && m.kaynak && m.kaynak !== KAYNAK_ELLE ? '<div class="alt-bilgi">Kaynak: ' + esc(m.kaynak) + '. Burada yaptığınız değişiklik yalnız Güneş Mobilya kütüphanesindeki kopyayı değiştirir; özgün ' + esc(m.kaynak) + ' dosyalarına dokunulmaz.</div>' : '') +
    '<div class="hata" id="hata"></div><button class="buton" data-is="malzemeKaydet" data-arg="' + esc(m ? m.id : "") + '">' + ik("tamam") + 'Kaydet</button></div>';
  return {baslik: m ? "Malzemeyi düzenle" : "Yeni malzeme", geri:true, html, sonra(){
    secenekBagla();
    const r = document.getElementById("mRenk"), rs = document.getElementById("mRenkSec");
    rs.addEventListener("input", () => { r.value = rs.value; });
    r.addEventListener("input", () => { if(renkGecerli(r.value)) rs.value = r.value; });
    const f = document.getElementById("mDoku");
    f.addEventListener("change", async () => {
      const d = (f.files || [])[0]; f.value = ""; form.doku = null;
      const y = document.getElementById("mDokuYazi"); if(!d) return;
      const s = await malzemeDosyaDenetle({ad:d.name, boyut:d.size, al:async () => d});
      if(s.hata || (s.tur !== "jpeg" && s.tur !== "png")){ y.textContent = d.name + ": " + (s.hata || "yalnız JPG veya PNG seçilebilir."); return; }
      const bilgi = await resimBilgi(d);
      if(!bilgi){ y.textContent = d.name + ": resim okunamadı."; return; }
      form.doku = {dosya:d, tur:s.tur, bilgi};
      if(!renkGecerli(r.value) || !m) { r.value = bilgi.renk; rs.value = bilgi.renk; }
      y.textContent = d.name + " seçildi (" + bilgi.en + "×" + bilgi.boy + "). Kaydedince " + (cevrimici ? "yüklenecek." : "önizlemesi saklanacak.");
    });
    document.getElementById("mAd").focus();
  }};
}
EYLEM.malzemeKaydet = (btn, id) => {
  if(!yetki.yonetici) return;
  const ad = deger("mAd");
  if(!ad) return hataYaz("Lütfen malzeme adını yazın.");
  const renk = deger("mRenk").toLowerCase();
  if(renk && !renkGecerli(renk)) return hataYaz("Rengi #rrggbb biçiminde yazın (örn. #f5f5f0).");
  const yuzde = (x, ad_) => { const n = sayiOku(deger(x) || "0"); return n >= 0 && n <= 100 ? Math.round(n) : (hataYaz(ad_ + " 0 ile 100 arasında olmalı."), null); };
  const p = yuzde("mParlak", "Parlaklık"); if(p == null) return;
  const pr = yuzde("mPuruz", "Pürüzlülük"); if(pr == null) return;
  const u = sayiOku(deger("mOlcekU") || "1"), v = sayiOku(deger("mOlcekV") || "1");
  if(!(u > 0 && u < 10000 && v > 0 && v < 10000)) return hataYaz("Doku ölçeği 0'dan büyük olmalı.");
  const eski = bul("malzeme_kutuphanesi", id), yeni = form.doku;
  const k = Object.assign({}, eski || {}, {id: id || yeniId(), ad, uretici:deger("mUretici"), seri:deger("mSeri"), kod:deger("mKod"), kategori:form.kategori || "Diğer",
    renk, yuzey:form.yuzey || "", parlaklik:p, puruzluluk:pr, olcek:{u:yuvarla(u), v:yuvarla(v)}, yon:form.yon || "Yok", etiketler:deger("mEtiket"), aciklama:deger("mAciklama"),
    kaynak: eski ? eski.kaynak : KAYNAK_ELLE, kaynakAd: eski ? eski.kaynakAd : "", doku:Object.assign({}, (eski && eski.doku) || {}), ek:(eski && eski.ek) || {}, olusma: eski ? eski.olusma : Date.now()});
  if(eski && eski.ek && eski.ek.tahmin && (p !== Math.round(eski.parlaklik) || pr !== Math.round(eski.puruzluluk))) k.ek = Object.assign({}, eski.ek, {tahmin:false});
  delete k._surum; delete k._degisme; delete k._degistiren;
  if(form._surum != null) k._surum = form._surum;
  islem(btn, async () => {
    let yuklenen = null; const eskiYol = k.doku.renk;
    try{
      if(yeni){
        k.doku.kucuk = yeni.bilgi.kucuk;
        if(cevrimici){
          const f = await dokuHazirla(yeni.dosya, yeni.tur, yeni.bilgi);
          yuklenen = await malzemeYukle(k.id, "renk", f, yeni.tur);
          k.doku.renk = yuklenen;
        }
      }
      await Depo.kaydet("malzeme_kutuphanesi", k);
    }catch(e){ if(yuklenen) sb.storage.from(BUCKET).remove([yuklenen]).catch(() => {}); throw e; }
    if(yuklenen && eskiYol && eskiYol !== yuklenen && eskiYol.indexOf(MALZEME_KLASOR) === 0) sb.storage.from(BUCKET).remove([eskiYol]).catch(() => {});
    bildir(id ? "Kaydedildi" : "Malzeme eklendi");
    if(id) geri(); else { history.replaceState(null, "", "#malzeme/" + k.id); ciz(); }
  });
};
// Büyük dokuyu küçültür: en uzun kenar DOKU_EN_BUYUK piksel; PNG saydamlığı (parlaklık haritası alfa kanalı) korunur.
// Küçültülmesi gerekmeyen dosya olduğu gibi döner.
async function dokuHazirla(blob, tur, bilgi){
  const buyuk = bilgi.en > DOKU_EN_BUYUK || bilgi.boy > DOKU_EN_BUYUK;
  if(!buyuk && blob.size <= DOKU_YUKLEME_SINIR) return blob;
  let olcu = Math.min(1, DOKU_EN_BUYUK / Math.max(bilgi.en, bilgi.boy));
  for(let deneme = 0; deneme < 4; deneme++){
    let bmp;
    try{ bmp = await createImageBitmap(blob, {premultiplyAlpha:"none", colorSpaceConversion:"none"}); }catch(e){ throw new Error("resim küçültülemedi (çok büyük olabilir)"); }
    const c = document.createElement("canvas"); c.width = Math.max(1, Math.round(bilgi.en * olcu)); c.height = Math.max(1, Math.round(bilgi.boy * olcu));
    const g = c.getContext("2d"); g.imageSmoothingQuality = "high";
    if(tur !== "png"){ g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); }
    g.drawImage(bmp, 0, 0, c.width, c.height); if(bmp.close) bmp.close();
    const yeni = await new Promise(r => c.toBlob(r, tur === "png" ? "image/png" : "image/jpeg", .9));
    if(!yeni) throw new Error("resim küçültülemedi");
    if(yeni.size <= DOKU_YUKLEME_SINIR) return yeni;
    olcu *= .7;
  }
  throw new Error("resim küçültüldükten sonra da çok büyük");
}
async function malzemeYukle(id, rol, f, tur){
  const uz = (f.type || "") === "image/png" || tur === "png" ? "png" : "jpg";
  const anahtar = MALZEME_KLASOR + id + "/" + rol + "_" + yeniId() + "." + uz;
  const r = await sb.storage.from(BUCKET).upload(anahtar, f, {contentType: uz === "png" ? "image/png" : "image/jpeg", upsert:false});
  if(r.error) throw r.error;
  return anahtar;
}

/* ================= 3B GÖRÜNTÜLEYİCİYE MALZEME (aşama 3) ================= */
// cad3b.js'e kütüphaneyi verir. Seçimler çizim başına "ayarlar" tablosunda "cadMalzeme:<dosya id>" anahtarıyla saklanır
// ({katmanlar:{katman adı: malzeme id}}). Orijinal DWG / ADeko dosyası değişmez. anahtar boşsa (bilgisayardan açılan dosya) kaydedilmez.
const CAD_MALZEME = "cadMalzeme:";

/* --- Otomatik eşleştirme (aşama 4) ---
   "ayarlar" tablosunda "malzemeEslesme" anahtarı: {acik, kurallar:{normalAd:{katman, id, zaman}}}
   Bir çizimde katmana malzeme seçilince (“hatırla” işaretliyse) kural olur; aynı adlı katman yeni çizimlerde otomatik alır.
   Kural yoksa katman adı bir malzemenin ADeko adı, kendi adı veya ürün koduyla aynıysa o malzeme önerilir. */
const ESLESME_ANAHTAR = "malzemeEslesme";
// Katman adı karşılaştırması: büyük / küçük harf, boşluk, tire, alt çizgi fark etmez ("Doors", "DOORS", "doors_")
const katmanNorm = s => malzemeKucuk(s).replace(/[^0-9a-zçğıöşü]+/g, "");
const sonSayisiz = s => s.replace(/\d+$/, "");   // "doors2" → "doors"
function eslesmeAyari(){
  const k = veri.ayarlar.find(x => x.anahtar === ESLESME_ANAHTAR), d = k && k.deger && typeof k.deger === "object" ? k.deger : {};
  return {acik:d.acik !== false, kurallar:d.kurallar && typeof d.kurallar === "object" ? d.kurallar : {}};
}
async function eslesmeKaydet(a){ await Depo.kaydet("ayarlar", {anahtar:ESLESME_ANAHTAR, deger:{acik:a.acik, kurallar:a.kurallar}}); }
// Katman adlarına malzeme bulur: {katman:{id, neden}}
function otomatikEslesme(adlar){
  const a = eslesmeAyari(), r = {};
  if(!a.acik) return r;
  const varMi = id => !!bul("malzeme_kutuphanesi", id);
  const adla = {}, kodla = {};
  veri.malzeme_kutuphanesi.forEach(m => {
    [m.kaynakAd, m.ad].forEach(x => { const n = katmanNorm(x); if(n.length >= 3 && !adla[n]) adla[n] = m.id; });
    const kn = katmanNorm(m.kod); if(kn.length >= 3 && !kodla[kn]) kodla[kn] = m.id;
  });
  adlar.forEach(ad => {
    const n = katmanNorm(ad), ns = sonSayisiz(n); if(!n) return;
    const kural = a.kurallar[n] || (ns && a.kurallar[ns]);
    if(kural && varMi(kural.id)) r[ad] = {id:kural.id, neden:"hatırlanan eşleşme"};
    else if(adla[n]) r[ad] = {id:adla[n], neden:"ad eşleşmesi"};
    else if(kodla[n]) r[ad] = {id:kodla[n], neden:"ürün kodu eşleşmesi"};
  });
  return r;
}
async function eslesmeHatirla(katman, id){
  if(!yetki.yonetici || yetki.salt) return;
  const n = katmanNorm(katman); if(!n || !bul("malzeme_kutuphanesi", id)) return;
  const a = eslesmeAyari();
  if(a.kurallar[n] && a.kurallar[n].id === id) return;
  a.kurallar = Object.assign({}, a.kurallar, {[n]:{katman:String(katman).slice(0, 120), id, zaman:Date.now()}});
  await eslesmeKaydet(a);
}
function cadMalzemeSaglayici(anahtar){
  if(eksikTablo.malzeme_kutuphanesi) return null;
  const kayit = anahtar ? veri.ayarlar.find(x => x.anahtar === anahtar) : null;
  const deger = kayit && kayit.deger && typeof kayit.deger === "object" ? kayit.deger : {};
  const liste = veri.malzeme_kutuphanesi.map(m => {
    const o = m.olcek || {}, k = (m.doku || {}).kucuk;
    return {id:m.id, ad:m.ad, uretici:m.uretici, kod:m.kod, kategori:m.kategori, renk:renkGecerli(m.renk) || "#cccccc", parlaklik:Number(m.parlaklik) || 0,
      puruzluluk:Number(m.puruzluluk) || 0, olcek:{u:Number(o.u) || 1, v:Number(o.v) || 1}, yon:m.yon || "", kucuk:k && /^data:image\/(jpeg|png);base64,/.test(k) ? k : ""};
  }).sort((a, b) => a.ad.localeCompare(b.ad, "tr"));
  return {
    liste, atamalar:Object.assign({}, deger.katmanlar || {}),
    async dokuUrl(mal){
      const d = ((bul("malzeme_kutuphanesi", mal.id) || {}).doku) || {}, r = {};
      const yollar = ["renk", "normal"].filter(k => typeof d[k] === "string" && d[k].indexOf(MALZEME_KLASOR) === 0);
      if(!yollar.length || !cevrimici) return r;
      await urlleriGetir(yollar.map(k => ({yol:d[k]})));
      yollar.forEach(k => { const u = urlOnbellek[d[k]]; if(u) r[k] = u.url; });
      return r;
    },
    otomatik: otomatikEslesme,
    hatirla: yetki.yonetici && !yetki.salt ? eslesmeHatirla : null,
    // Aynı kayıtta proje durumu da durur (cadProjeSaglayici): yalnız katmanlar alanı değişir
    kaydet: anahtar && yetki.yonetici && !yetki.salt ? async katmanlar => { await Depo.kaydet("ayarlar", {anahtar, deger:Object.assign({}, cadKayitDegeri(anahtar), {katmanlar, zaman:Date.now()})}); } : null,
    kaydetmeNedeni: !anahtar ? "Bilgisayardan açılan dosyada seçimler kaydedilmez" : !yetki.yonetici || yetki.salt ? "Seçimleri yalnız yönetici kaydedebilir" : ""
  };
}

// Otomatik eşleştirmeler ekranı: hatırlanan kurallar (katman adı → malzeme), açma / kapama, silme
function ekranMalzemeEslesme(){
  if(eksikTablo.malzeme_kutuphanesi) return malzemeEksikUyari("Otomatik eşleştirmeler");
  if(!yetki.yonetici) return {baslik:"Otomatik eşleştirmeler", geri:true, html:'<div class="uyari">Eşleştirmeleri yalnız yönetici yönetebilir.</div>'};
  const a = eslesmeAyari(), l = Object.entries(a.kurallar).sort((x, y) => String(x[1].katman).localeCompare(String(y[1].katman), "tr"));
  const html = '<div class="kart">' + kartBaslik("Otomatik eşleştirme") +
      '<div class="alt-bilgi" style="margin:0 0 10px">3B çizimde bir katmana malzeme seçtiğinizde (“Seçimi hatırla” işaretliyse) burada kural olur. ' +
      'Aynı adlı katman başka bir çizimde açılınca malzeme kendiliğinden uygulanır. Kural yoksa katman adı bir malzemenin ADeko adı, kendi adı veya ürün koduyla aynıysa o malzeme kullanılır. ' +
      'Çizimde elle yaptığınız seçim her zaman önceliklidir.</div>' +
      '<label class="satir-sec" style="display:flex;gap:8px;align-items:center"><input type="checkbox" id="eAcik"' + (a.acik ? ' checked' : '') + '> Otomatik eşleştirme açık</label></div>' +
    bolum("Hatırlanan eşleşmeler (" + l.length + ")", l.length ? '<button data-is="eslesmeTemizle">Tümünü sil</button>' : '') +
    '<div class="kart">' + (l.length ? l.map(([n, x]) => {
      const m = bul("malzeme_kutuphanesi", x.id);
      return '<div class="eslesme-satir"><span class="es-katman"><b>' + esc(x.katman || n) + '</b><small>katmanı</small></span><span class="es-ok">→</span>' +
        '<span class="es-malzeme">' + (m ? malzemeKapak(m) : '') + '<span><b>' + esc(m ? m.ad : "Silinmiş malzeme") + '</b><small>' + esc(m ? [m.uretici, m.kod].filter(Boolean).join(" · ") : "Bu kural uygulanmaz") + '</small></span></span>' +
        '<button class="ikon-buton" data-is="eslesmeSil" data-arg="' + esc(n) + '" aria-label="Sil">' + ik("sil") + '</button></div>';
    }).join("") : bos("kup", "Henüz hatırlanan eşleşme yok. 3B çizimde “Malzeme” düğmesiyle bir katmana malzeme seçin.")) + '</div>';
  return {baslik:"Otomatik eşleştirmeler", geri:true, html, sonra(){
    document.getElementById("eAcik").addEventListener("change", e => { const x = eslesmeAyari(); x.acik = e.target.checked; islem(null, async () => { await eslesmeKaydet(x); bildir(x.acik ? "Otomatik eşleştirme açıldı" : "Otomatik eşleştirme kapatıldı"); }); });
  }};
}
EYLEM.eslesmeSil = (el, n) => {
  if(!yetki.yonetici) return;
  const a = eslesmeAyari(); if(!a.kurallar[n]) return;
  const k = Object.assign({}, a.kurallar); delete k[n]; a.kurallar = k;
  islem(el, async () => { await eslesmeKaydet(a); bildir("Eşleşme silindi"); yerindeCiz(); });
};
EYLEM.eslesmeTemizle = () => {
  if(!yetki.yonetici) return;
  onayla("Tüm eşleşmeler silinsin mi?", "Çizimlerde daha önce elle seçtiğiniz malzemeler etkilenmez; yalnız yeni çizimlere otomatik uygulama durur.", "Sil", () => islem(null, async () => {
    const a = eslesmeAyari(); a.kurallar = {}; await eslesmeKaydet(a); bildir("Eşleşmeler silindi"); yerindeCiz();
  }));
};

/* ================= DOSYA DENETİMİ VE RESİM OKUMA ================= */
const dosyaUzanti = ad => { const m = /\.([a-z0-9]+)$/i.exec(ad || ""); return m ? m[1].toLowerCase() : ""; };
const dosyaTabanAdi = yol_ => String(yol_ || "").split(/[\\/]/).pop();
const dosyaKlasoru = yol_ => { const p = String(yol_ || "").replace(/\\/g, "/").split("/"); p.pop(); return p.join("/").toLowerCase(); };
// Uzantı, boyut ve dosya imzası (ilk baytlar) birlikte denetlenir. Dönüş: {tur} veya {hata}
async function malzemeDosyaDenetle(d){
  const uz = dosyaUzanti(d.ad), tur = MALZEME_UZANTI[uz];
  if(!tur) return {hata:"desteklenmeyen dosya türü (." + (uz || "?") + ")", desteklenmez:true};
  const sinir = tur === "xml" ? MALZEME_SINIR.xml : tur === "zip" ? MALZEME_SINIR.zip : MALZEME_SINIR.resim;
  if(d.boyut > sinir) return {hata:"dosya çok büyük (" + mbYaz(d.boyut) + "; en çok " + (sinir >= 1048576 ? mbYaz(sinir) : Math.round(sinir / 1024) + " KB") + ")"};
  if(!d.boyut) return {hata:"dosya boş"};
  let b;
  try{ b = new Uint8Array(await (await d.al()).slice(0, 16).arrayBuffer()); }catch(e){ return {hata:"dosya okunamadı"}; }
  const imza = (...x) => x.every((v, i) => b[i] === v);
  if(tur === "jpeg" && !imza(0xFF, 0xD8, 0xFF)) return {hata:"JPG uzantılı ama gerçek bir JPG resmi değil"};
  if(tur === "png" && !imza(0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A)) return {hata:"PNG uzantılı ama gerçek bir PNG resmi değil"};
  if(tur === "zip" && !(imza(0x50, 0x4B, 0x03, 0x04) || imza(0x50, 0x4B, 0x05, 0x06))) return {hata:"ZIP uzantılı ama gerçek bir ZIP arşivi değil"};
  if(tur === "xml"){
    let i = b[0] === 0xEF && b[1] === 0xBB && b[2] === 0xBF ? 3 : 0;
    while(i < b.length && (b[i] === 0x20 || b[i] === 0x09 || b[i] === 0x0A || b[i] === 0x0D)) i++;
    if(b[i] !== 0x3C) return {hata:"XML dosyası değil"};
  }
  return {tur};
}
// XML güvenli okuma: DOCTYPE / ENTITY içeren dosyalar reddedilir
async function xmlOku(blob){
  const t = await blob.text();
  if(/<!(DOCTYPE|ENTITY)/i.test(t)) throw new Error("XML içinde izin verilmeyen tanım (DOCTYPE/ENTITY) var");
  const x = new DOMParser().parseFromString(t.replace(/^\uFEFF/, ""), "application/xml");
  if(x.getElementsByTagName("parsererror").length) throw new Error("XML bozuk, okunamadı");
  return x;
}
const xmlMetin = (x, ad) => { const e = x.getElementsByTagName(ad)[0]; return e ? (e.textContent || "").trim() : null; };
const sayilar = s => String(s || "").trim().split(/[\s,;]+/).filter(Boolean).map(Number);
const hex2 = n => ("0" + Math.max(0, Math.min(255, Math.round(n))).toString(16)).slice(-2);
// Resmin boyutu, ortalama rengi (ve saydamlığı) ve kart için küçük önizlemesi
async function resimBilgi(blob, o = {}){
  let bmp;
  try{ bmp = await createImageBitmap(blob, {premultiplyAlpha:"none", colorSpaceConversion:"none"}); }catch(e){ return null; }
  try{
    const en = bmp.width, boy = bmp.height;
    const n = Math.min(16, en, boy) || 1, c = document.createElement("canvas"); c.width = n; c.height = n;
    const g = c.getContext("2d", {willReadFrequently:true}); g.imageSmoothingQuality = "high"; g.drawImage(bmp, 0, 0, n, n);
    const p = g.getImageData(0, 0, n, n).data; let r = 0, gr = 0, bl = 0, a = 0;
    for(let i = 0; i < p.length; i += 4){ r += p[i]; gr += p[i + 1]; bl += p[i + 2]; a += p[i + 3]; }
    const say = p.length / 4, ort = [r / say, gr / say, bl / say, a / say];
    let kucuk = "";
    if(o.kucuk !== false){
      const k = document.createElement("canvas"), s = 96; k.width = s; k.height = s;
      const kg = k.getContext("2d"); kg.fillStyle = "#fff"; kg.fillRect(0, 0, s, s);
      const kenar = Math.min(en, boy); kg.drawImage(bmp, (en - kenar) / 2, (boy - kenar) / 2, kenar, kenar, 0, 0, s, s);
      kucuk = k.toDataURL("image/jpeg", .72);
    }
    return {en, boy, ort, renk:"#" + hex2(ort[0]) + hex2(ort[1]) + hex2(ort[2]), kucuk, tekRenk: en * boy <= 16};
  }finally{ if(bmp.close) bmp.close(); }
}

/* ================= ADEKO AKTARIMI ================= */
// Malzeme klasöründe her malzeme: Ad.xmat (dokular ve ölçek), Ad.xinfo (etiket, damar yönü, kod, ad),
// Ad_color.jpg/png, Ad_normal.png, Ad_specular.png, Ad_thumb.png, Ad_preview.jpg
const ADEKO_YON = {none:"Yok", "":"Yok", xx:"Yatay", yy:"Dikey"};
const KATEGORI_TAHMIN = [
  [/kulp|handle/, "Kulplar"], [/\blak|lake|lacquer/, "Lake"], [/akrilik|acryl/, "Akrilik"], [/membran|membrane/, "Membran"],
  [/mermer|marble/, "Mermer"], [/granit/, "Granit"], [/kuvars|quartz/, "Kuvars"], [/tezgah|tezgâh|worktop|countertop/, "Tezgâh"],
  [/suntalam|melamin/, "Suntalam"], [/floor|parke|plaster|s[ıi]va|fabric|carpet|hal[ıi]|kuma[sş]|duvar|wall|tile|fayans|seramik/, "Zemin / duvar"],
  [/kapak|door|decodoor/, "Kapak modelleri"],
  [/alder|ash|apple|oak|walnut|cherry|beech|pine|teak|maple|wood|me[sş]e|ceviz|kay[ıi]n|[çc]am|ah[sş]ap|kiraz|ak[çc]aa[ğg]a[çc]|di[şs]budak/, "Ahşap"],
  [/mdf|egepres|lam\b/, "MDF"]];
const URETICI_TAHMIN = [[/ege\s*pres/, "Egepres"], [/decodoor/, "Decodoor"], [/\bagt\b/, "AGT"], [/kastamonu/, "Kastamonu Entegre"], [/y[ıi]ld[ıi]z\s*entegre/, "Yıldız Entegre"],
  [/egger/, "Egger"], [/starwood/, "Starwood"]];
const ilkUyan = (liste, metin) => { const x = liste.find(([r]) => r.test(metin)); return x ? x[1] : ""; };

// Seçilen dosyaları (klasör, tek tek veya ZIP) ortak biçime çevirir: [{yol, ad, boyut, al()}]
async function malzemeGirdileri(dosyalar, rapor){
  const l = [];
  for(const f of dosyalar){
    const yol_ = f.webkitRelativePath || f.name;
    if(dosyaUzanti(f.name) === "zip"){
      const s = await malzemeDosyaDenetle({ad:f.name, boyut:f.size, al:async () => f});
      if(s.hata){ rapor.push({tur:"hata", dosya:yol_, mesaj:s.hata}); continue; }
      try{
        await jszipYukle();
        const z = await JSZip.loadAsync(f), girdiler = Object.values(z.files).filter(e => !e.dir);
        if(girdiler.length > MALZEME_SINIR.dosyaSayisi){ rapor.push({tur:"hata", dosya:yol_, mesaj:"ZIP içinde çok fazla dosya var (" + girdiler.length + ")"}); continue; }
        girdiler.forEach(e => {
          const ad = e.name.replace(/\\/g, "/");
          if(/(^|\/)(__MACOSX)\//.test(ad)) return;
          const boyut = e._data && e._data.uncompressedSize != null ? e._data.uncompressedSize : 1;
          let onbellek = null;
          l.push({yol:yol_ + "/" + ad, ad:dosyaTabanAdi(ad), boyut, al:() => onbellek || (onbellek = e.async("blob"))});
        });
      }catch(e){ rapor.push({tur:"hata", dosya:yol_, mesaj:"ZIP açılamadı: " + (e && e.message || e)}); }
    } else l.push({yol:yol_, ad:f.name, boyut:f.size, al:async () => f});
  }
  return l;
}

// Dosyaları denetler, .xmat / .xinfo ile resimleri eşleştirir; aktarım önizlemesi ve raporu döndürür. Hiçbir dosya değiştirilmez.
async function adekoOku(dosyalar, ilerleme){
  const rapor = [];
  const ham = await malzemeGirdileri(dosyalar, rapor);
  const gecerli = [], desteklenmeyen = [];
  for(let i = 0; i < ham.length; i++){
    if(ilerleme && i % 25 === 0) ilerleme("Dosyalar denetleniyor " + (i + 1) + "/" + ham.length + "…");
    const d = ham[i], s = await malzemeDosyaDenetle(d);
    if(s.desteklenmez){ desteklenmeyen.push(d.yol); continue; }
    if(s.hata){ rapor.push({tur:"hata", dosya:d.yol, mesaj:s.hata}); continue; }
    gecerli.push(Object.assign(d, {tur:s.tur, klasor:dosyaKlasoru(d.yol), anahtar:d.ad.toLowerCase()}));
  }
  if(desteklenmeyen.length) rapor.push({tur:"uyari", dosya:desteklenmeyen.length + " dosya", mesaj:"desteklenmeyen tür, alınmadı (yalnız .xmat, .xinfo, .jpg, .jpeg, .png, .zip): " +
    desteklenmeyen.slice(0, 8).map(dosyaTabanAdi).join(", ") + (desteklenmeyen.length > 8 ? " …" : "")});
  // Aynı klasördeki dosyaya göre bul (yoksa tek eşleşme varsa başka klasörden)
  const dizin = {}; gecerli.forEach(d => { (dizin[d.anahtar] = dizin[d.anahtar] || []).push(d); });
  const kullanilan = new Set();
  const bulDosya = (klasor, ad) => {
    if(!ad) return null;
    const l = dizin[dosyaTabanAdi(ad).toLowerCase()] || [];
    return l.find(d => d.klasor === klasor) || (l.length === 1 ? l[0] : null);
  };
  const xmatlar = gecerli.filter(d => dosyaUzanti(d.ad) === "xmat"), malzemeler = [];
  for(let i = 0; i < xmatlar.length; i++){
    const x = xmatlar[i]; kullanilan.add(x);
    if(ilerleme) ilerleme("Malzemeler okunuyor " + (i + 1) + "/" + xmatlar.length + "…");
    const taban = x.ad.replace(/\.xmat$/i, ""), sorun = [], m = {sec:true, kaynakAd:taban, ad:taban, sorun, dosya:{}, ham:{}};
    let xml;
    try{ xml = await xmlOku(await x.al()); }
    catch(e){ rapor.push({tur:"hata", dosya:x.yol, mesaj:"malzeme okunamadı: " + e.message}); continue; }
    const kok = xml.documentElement;
    if(!kok || kok.nodeName !== "material"){ rapor.push({tur:"hata", dosya:x.yol, mesaj:"ADeko malzeme dosyası değil (<material> yok)"}); continue; }
    const xm = {surum:kok.getAttribute("version") || "", color:xmlMetin(xml, "color"), specular:xmlMetin(xml, "specular"), normal:xmlMetin(xml, "normal"),
      rotation:xmlMetin(xml, "rotation"), translation:xmlMetin(xml, "translation"), scale:xmlMetin(xml, "scale"), isTranslucent:xmlMetin(xml, "isTranslucent"), hint:xmlMetin(xml, "hint")};
    m.ham.xmat = xm;
    // Bilinmeyen alanlar da raporlanır (sessizce yok sayılmaz)
    const bilinen = {color:1, specular:1, normal:1, transform:1, rotation:1, translation:1, scale:1, isTranslucent:1, hint:1};
    const bilinmeyen = Array.from(kok.getElementsByTagName("*")).map(e => e.nodeName).filter(n => !bilinen[n]);
    if(bilinmeyen.length) sorun.push({tur:"bilgi", mesaj:"tanınmayan alanlar saklandı ama kullanılmadı: " + Array.from(new Set(bilinmeyen)).join(", ")});
    if(bilinmeyen.length) m.ham.xmatEk = Array.from(new Set(bilinmeyen));
    // xinfo
    const xi = bulDosya(x.klasor, taban + ".xinfo");
    if(xi){
      kullanilan.add(xi);
      try{
        const ix = await xmlOku(await xi.al());
        const inf = {surum:ix.documentElement.getAttribute("version") || "", tags:xmlMetin(ix, "tags") || "", grain:xmlMetin(ix, "grain"), code:xmlMetin(ix, "code") || "", name:xmlMetin(ix, "name") || ""};
        m.ham.xinfo = inf;
        if(inf.name) m.ad = inf.name;
        m.kod = inf.code; m.etiketler = inf.tags;
        const g = (inf.grain || "").toLowerCase();
        if(ADEKO_YON[g] != null) m.yon = ADEKO_YON[g];
        else { m.yon = "Yok"; sorun.push({tur:"uyari", mesaj:"doku yönü tanınmadı (“" + inf.grain + "”), “Yok” alındı"}); }
      }catch(e){ sorun.push({tur:"uyari", mesaj:taban + ".xinfo okunamadı: " + e.message}); m.yon = "Yok"; }
    } else { m.yon = "Yok"; sorun.push({tur:"bilgi", mesaj:".xinfo yok; ad dosya adından, doku yönü “Yok” alındı"}); }
    // Dokular
    const rol = {color:"renk", normal:"normal", specular:"parlak"};
    for(const k of ["color", "normal", "specular"]){
      if(!xm[k]){ if(k === "color") sorun.push({tur:"uyari", mesaj:"renk dokusu tanımlı değil"}); continue; }
      const d = bulDosya(x.klasor, xm[k]);
      if(!d){ sorun.push({tur:"uyari", mesaj:xm[k] + " bulunamadı (" + {color:"renk dokusu", normal:"normal haritası", specular:"parlaklık haritası"}[k] + " aktarılmadı)"}); continue; }
      if(d.tur !== "jpeg" && d.tur !== "png"){ sorun.push({tur:"uyari", mesaj:xm[k] + " resim değil"}); continue; }
      kullanilan.add(d);
      const b = await d.al(), bilgi = await resimBilgi(b, {kucuk:k === "color"});
      if(!bilgi){ sorun.push({tur:"hata", mesaj:xm[k] + " çözümlenemedi (bozuk resim)"}); continue; }
      m.dosya[rol[k]] = {kaynak:d, bilgi};
    }
    for(const [ek, r] of [["_preview.jpg", "onizleme"], ["_preview.png", "onizleme"], ["_thumb.png", "kucuk"], ["_thumb.jpg", "kucuk"]]){
      if(m.dosya[r]) continue;
      const d = bulDosya(x.klasor, taban + ek); if(!d || (d.tur !== "jpeg" && d.tur !== "png")) continue;
      kullanilan.add(d);
      const bilgi = await resimBilgi(await d.al(), {kucuk:true});
      if(bilgi) m.dosya[r] = {kaynak:d, bilgi}; else sorun.push({tur:"uyari", mesaj:dosyaTabanAdi(d.ad) + " çözümlenemedi"});
    }
    adekoAlanlar(m, xm, sorun);
    malzemeler.push(m);
  }
  // xmat'ı olmayan xinfo ve hiçbir malzemeye bağlanmayan resimler
  const artan = gecerli.filter(d => !kullanilan.has(d) && d.tur !== "zip");
  const yalnizInfo = artan.filter(d => dosyaUzanti(d.ad) === "xinfo"), artanResim = artan.filter(d => d.tur !== "xml");
  yalnizInfo.forEach(d => rapor.push({tur:"uyari", dosya:d.yol, mesaj:".xmat dosyası olmadığı için malzeme oluşturulamadı"}));
  if(artanResim.length) rapor.push({tur:"bilgi", dosya:artanResim.length + " resim", mesaj:"hiçbir .xmat dosyasında geçmediği için aktarılmadı: " +
    artanResim.slice(0, 8).map(d => d.ad).join(", ") + (artanResim.length > 8 ? " …" : "")});
  if(!xmatlar.length && gecerli.length) rapor.push({tur:"hata", dosya:"Seçim", mesaj:"hiç .xmat malzeme dosyası bulunamadı. ADeko 22 klasöründeki “materials” klasörünü seçin."});
  // Kütüphanede zaten olanlar (aynı kaynak ve özgün ad) varsayılan olarak seçilmez
  const var_ = new Set(veri.malzeme_kutuphanesi.filter(k => k.kaynak === KAYNAK_ADEKO).map(k => malzemeKucuk(k.kaynakAd)));
  const gorulen = new Set();
  malzemeler.forEach(m => {
    const a = malzemeKucuk(m.kaynakAd);
    if(var_.has(a)){ m.sec = false; m.mevcut = true; }
    else if(gorulen.has(a)){ m.sec = false; m.mevcut = true; m.sorun.push({tur:"uyari", mesaj:"aynı adla seçimde birden fazla malzeme var; yalnız ilki seçildi"}); }
    gorulen.add(a);
  });
  return {malzemeler, rapor, dosyaSayisi:ham.length};
}
// xmat + resim değerlerinden kütüphane alanları (tahminler işaretlenir)
function adekoAlanlar(m, xm, sorun){
  const renk = m.dosya.renk, parlak = m.dosya.parlak;
  m.renk = renk ? renk.bilgi.renk : "#cccccc";
  if(!renk) sorun.push({tur:"uyari", mesaj:"renk dokusu olmadığı için renk #cccccc alındı"});
  if(renk && renk.bilgi.tekRenk) m.renkDuz = true;   // 1×1 gibi düz renk: doku dosyası yüklenmez, renk yeterli
  // Specular: RGB = yansıma gücü, alfa = parlaklık keskinliği (ADeko'nun malzemelerinden çıkarılan tahmin)
  const sp = parlak ? parlak.bilgi.ort : null;
  if(sp){
    const s = (sp[0] + sp[1] + sp[2]) / 3 / 255, g = sp[3] / 255;
    m.parlaklik = Math.round(s * 100);
    m.puruzluluk = Math.round((1 - g * Math.min(1, s * 4)) * 100);
    m.yuzey = s < .1 ? "Mat" : s >= .35 ? "Parlak" : "Yarı mat";
    m.tahmin = true;
    m.ham.specular = {r:Math.round(sp[0]), g:Math.round(sp[1]), b:Math.round(sp[2]), a:Math.round(sp[3])};
  } else { m.parlaklik = 10; m.puruzluluk = 80; m.yuzey = "Mat"; sorun.push({tur:"uyari", mesaj:"parlaklık haritası yok; parlaklık %10, pürüzlülük %80, yüzey “Mat” varsayıldı"}); }
  const sc = sayilar(xm.scale);
  m.olcek = sc.length >= 2 && sc[0] > 0 && sc[1] > 0 ? {u:sc[0], v:sc[1]} : {u:1, v:1};
  if(xm.scale && !(sc.length >= 2 && sc[0] > 0 && sc[1] > 0)) sorun.push({tur:"uyari", mesaj:"ölçek okunamadı (“" + xm.scale + "”), 1 × 1 alındı"});
  const rot = sayilar(xm.rotation), tr = sayilar(xm.translation);
  if(rot.length && rot.join(" ") !== "1 0 0 0 1 0 0 0 1") sorun.push({tur:"bilgi", mesaj:"doku döndürmesi saklandı; kütüphane henüz uygulamıyor"});
  if(tr.length && tr.some(Boolean)) sorun.push({tur:"bilgi", mesaj:"doku kaydırması saklandı; kütüphane henüz uygulamıyor"});
  if(/^true$/i.test(xm.isTranslucent || "")) sorun.push({tur:"bilgi", mesaj:"yarı saydam malzeme; saydamlık saklandı ama henüz uygulanmıyor"});
  if(xm.hint) sorun.push({tur:"bilgi", mesaj:"ADeko ipucu (hint) saklandı: " + xm.hint});
  const metin = malzemeKucuk([m.ad, m.kaynakAd, m.etiketler].join(" "));
  m.kategori = ilkUyan(KATEGORI_TAHMIN, metin) || "Diğer";
  m.uretici = ilkUyan(URETICI_TAHMIN, metin);
}

/* --- Aktarım ekranı --- */
let aktarim = null;   // {malzemeler, rapor, dosyaSayisi, sonuc}
function ekranMalzemeAktar(){
  if(eksikTablo.malzeme_kutuphanesi) return malzemeEksikUyari("ADeko'dan aktar");
  if(!yetki.yonetici) return {baslik:"ADeko'dan aktar", geri:true, html:'<div class="uyari">Malzeme aktarımı yalnız yöneticiye açıktır.</div>'};
  let html = '<div class="kart">' + kartBaslik("ADeko 22 malzemelerini kütüphaneye aktar") +
    '<div class="alt-bilgi" style="margin:0 0 10px">Bilgisayarınızda <b>C:\\Adeko 22\\materials</b> klasörünü (veya içinden bir alt klasörü) seçin ya da bu klasörün ZIP\'ini yükleyin. ' +
    'Her malzeme için .xmat, .xinfo ve doku resimleri (_color, _normal, _specular, _thumb, _preview) okunur. ' +
    '<b>ADeko dosyaları yalnız okunur, hiçbir zaman değiştirilmez</b>; Güneş Mobilya kütüphanesine ayrı bir kopya eklenir. ' +
    (cevrimici ? 'Dokular özel depoya yüklenir, herkese açık paylaşılmaz.' : 'Bu cihaz modunda doku resimleri yüklenmez; yalnız değerler ve küçük önizleme saklanır.') + '</div>' +
    '<div class="buton-sira"><button class="buton" onclick="document.getElementById(\'aKlasor\').click()">' + ik("yukle") + 'Klasör seç</button>' +
    '<button class="buton ikincil" onclick="document.getElementById(\'aDosya\').click()">' + ik("yukle") + 'Dosya veya ZIP seç</button></div>' +
    '<input type="file" id="aKlasor" webkitdirectory directory multiple style="display:none">' +
    '<input type="file" id="aDosya" multiple accept=".xmat,.xinfo,.jpg,.jpeg,.png,.zip" style="display:none">' +
    '<div class="alt-bilgi">Kabul edilen türler: .xmat, .xinfo, .jpg, .jpeg, .png, .zip (büyük resimler kendiliğinden küçültülür). Dosya içerikleri de denetlenir.</div></div>';
  if(aktarim && aktarim.sonuc) html += aktarimSonucHtml();
  else if(aktarim) html += aktarimOnizlemeHtml();
  return {baslik:"ADeko'dan aktar", geri:true, html, sonra(){
    const sec = async input => {
      const l = Array.from(input.files || []); input.value = "";
      if(!l.length) return;
      try{ aktarim = await adekoOku(l, yuklemeGoster); }
      catch(e){ aktarim = null; uyar("Dosyalar okunamadı", hataMesaji(e)); }
      finally{ yuklemeKapat(); }
      if(yol()[0] === "malzeme-aktar") ciz();
    };
    document.getElementById("aKlasor").addEventListener("change", e => sec(e.target));
    document.getElementById("aDosya").addEventListener("change", e => sec(e.target));
    document.querySelectorAll("[data-aktar]").forEach(el => el.addEventListener("change", () => {
      const [i, a] = el.getAttribute("data-aktar").split("|"), m = aktarim.malzemeler[Number(i)]; if(!m) return;
      if(a === "sec") m.sec = el.checked; else m[a] = el.value.trim();
      const s = document.getElementById("aSecSayi"); if(s) s.textContent = aktarim.malzemeler.filter(x => x.sec).length;
    }));
  }};
}
const RAPOR_SIRA = {hata:0, uyari:1, bilgi:2}, RAPOR_AD = {hata:"Hata", uyari:"Uyarı", bilgi:"Bilgi"}, RAPOR_SINIF = {hata:"d-kirmizi", uyari:"d-sari", bilgi:"d-gri"};
// Tüm sorunlar tek listede: genel rapor + malzeme bazlı sorunlar
function aktarimRaporu(){
  const l = aktarim.rapor.slice();
  aktarim.malzemeler.forEach(m => m.sorun.forEach(s => l.push({tur:s.tur, dosya:m.kaynakAd, mesaj:s.mesaj})));
  if(aktarim.malzemeler.some(m => m.tahmin)) l.push({tur:"bilgi", dosya:"Parlaklık", mesaj:"parlaklık, pürüzlülük ve yüzey tipi ADeko'nun parlaklık (specular) resminden tahmin edildi; kütüphanede düzeltebilirsiniz"});
  if(!cevrimici) l.push({tur:"uyari", dosya:"Bu cihaz", mesaj:"çevrimdışı / yalnız bu cihaz modunda doku resimleri yüklenmez; yalnız renk, değerler ve küçük önizleme saklanır"});
  return l.sort((a, b) => RAPOR_SIRA[a.tur] - RAPOR_SIRA[b.tur]);
}
function raporHtml(l){
  if(!l.length) return '<div class="alt-bilgi">Sorun bulunmadı.</div>';
  const say = t => l.filter(x => x.tur === t).length;
  return '<div class="alt-bilgi" style="margin:0 0 8px">' + ["hata", "uyari", "bilgi"].map(t => say(t) + " " + RAPOR_AD[t].toLocaleLowerCase("tr")).join(" · ") + '</div>' +
    '<div class="aktarim-rapor">' + l.slice(0, 300).map(x => '<div class="ar-satir"><span class="etiket-rozet ' + RAPOR_SINIF[x.tur] + '">' + RAPOR_AD[x.tur] + '</span><span><b>' + esc(x.dosya) + '</b>: ' + esc(x.mesaj) + '</span></div>').join("") +
    (l.length > 300 ? '<div class="alt-bilgi">… ve ' + (l.length - 300) + ' satır daha (tamamı için raporu indirin)</div>' : '') + '</div>' +
    '<button class="baglanti" data-is="aktarimRaporIndir" style="margin-top:8px">' + ik("indir") + 'Raporu indir (.txt)</button>';
}
function aktarimOnizlemeHtml(){
  const l = aktarim.malzemeler, rap = aktarimRaporu();
  const katSec = (i, v) => '<select class="kutu" data-aktar="' + i + '|kategori">' + MALZEME_KATEGORI.map(k => '<option' + (k === v ? ' selected' : '') + '>' + esc(k) + '</option>').join("") + '</select>';
  let h = '<div class="kart">' + kartBaslik("Aktarım raporu", "(" + aktarim.dosyaSayisi + " dosya incelendi)") + raporHtml(rap) + '</div>';
  if(!l.length) return h + '<div class="kart">' + bos("ara", "Aktarılabilecek malzeme bulunamadı.") + '</div>';
  h += bolum("Aktarılacak malzemeler (" + l.length + ")") +
    '<div class="kart"><div class="alt-bilgi" style="margin:0 0 8px">Üretici ve kategoriyi aktarmadan önce düzeltebilirsiniz. Kütüphanede zaten olanlar seçili gelmez.</div>' +
    '<datalist id="aUreticiler">' + malzemeUreticileri().map(u => '<option value="' + esc(u) + '">').join("") + '</datalist>' +
    '<div class="aktarim-liste">' + l.map((m, i) => {
      const k = (m.dosya.kucuk || m.dosya.renk || m.dosya.onizleme || {}).bilgi;
      return '<div class="aktarim-satir' + (m.sorun.some(s => s.tur === "hata") ? ' sorunlu' : '') + '">' +
        '<label class="as-sec"><input type="checkbox" data-aktar="' + i + '|sec"' + (m.sec ? ' checked' : '') + '></label>' +
        '<span class="as-resim">' + (k && k.kucuk ? '<img src="' + k.kucuk + '" alt="">' : '<span class="mk-renk" style="background:' + esc(m.renk) + '"></span>') + '</span>' +
        '<span class="as-bilgi"><b>' + esc(m.ad) + '</b><small>' + esc([m.kod, m.yuzey, "parlaklık " + yuzdeYaz(m.parlaklik), "ölçek " + olcekYaz(m.olcek), "yön " + m.yon].filter(Boolean).join(" · ")) +
          (m.mevcut ? ' · <span class="t-borc">kütüphanede var</span>' : '') + '</small></span>' +
        '<span class="as-alan"><input class="kutu" list="aUreticiler" placeholder="Üretici" maxlength="80" data-aktar="' + i + '|uretici" value="' + esc(m.uretici || "") + '">' + katSec(i, m.kategori) + '</span></div>';
    }).join("") + '</div>' +
    '<div class="hata" id="hata"></div><button class="buton" data-is="aktarimBaslat">' + ik("tamam") + '<span id="aSecSayi">' + l.filter(m => m.sec).length + '</span>&nbsp;malzemeyi kütüphaneye aktar</button>' +
    '<button class="buton ikincil" data-is="aktarimIptal">Vazgeç</button></div>';
  return h;
}
function aktarimSonucHtml(){
  const s = aktarim.sonuc;
  return '<div class="kart">' + kartBaslik("Aktarım tamamlandı") +
    bilgiSatir("Kütüphaneye eklenen", s.eklenen + " malzeme") + bilgiSatir("Yüklenen doku dosyası", String(s.dosya)) +
    bilgiSatir("Seçilmeyen / atlanan", String(s.atlanan)) + bilgiSatir("Aktarılamayan", '<span class="' + (s.hatali ? 't-borc' : '') + '">' + s.hatali + '</span>') +
    '<div class="buton-sira" style="margin-top:12px"><button class="buton" data-git="malzemekutuphanesi">' + ik("katalog") + 'Kütüphaneyi aç</button>' +
    '<button class="buton ikincil" data-is="aktarimIptal">Yeni aktarım</button></div></div>' +
    '<div class="kart">' + kartBaslik("Aktarım raporu") + raporHtml(aktarimRaporu()) + '</div>';
}
EYLEM.aktarimIptal = () => { aktarim = null; ciz(); };
EYLEM.aktarimRaporIndir = () => {
  if(!aktarim) return;
  const l = aktarimRaporu(), s = aktarim.sonuc;
  const metin = "Güneş Mobilya — ADeko malzeme aktarım raporu\n" + new Date().toLocaleString("tr-TR") + "\n" + aktarim.dosyaSayisi + " dosya incelendi, " + aktarim.malzemeler.length + " malzeme bulundu\n" +
    (s ? "Eklenen: " + s.eklenen + ", yüklenen doku: " + s.dosya + ", atlanan: " + s.atlanan + ", aktarılamayan: " + s.hatali + "\n" : "") + "\n" +
    l.map(x => "[" + RAPOR_AD[x.tur] + "] " + x.dosya + ": " + x.mesaj).join("\n") + "\n";
  const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([metin], {type:"text/plain;charset=utf-8"})); a.download = "adeko-aktarim-raporu.txt";
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
};
EYLEM.aktarimBaslat = btn => {
  if(!yetki.yonetici || !aktarim) return;
  const secili = aktarim.malzemeler.filter(m => m.sec);
  if(!secili.length) return hataYaz("Aktarılacak malzeme seçin.");
  islem(btn, async () => {
    const sonuc = {eklenen:0, dosya:0, atlanan:aktarim.malzemeler.length - secili.length, hatali:0}, simdi = Date.now();
    try{
      for(let i = 0; i < secili.length; i++){
        const m = secili[i], id = yeniId(), yuklenen = [];
        yuklemeGoster("Aktarılıyor " + (i + 1) + "/" + secili.length + "…");
        try{
          const doku = {}, k = m.dosya.kucuk || m.dosya.renk || m.dosya.onizleme;
          if(k && k.bilgi.kucuk) doku.kucuk = k.bilgi.kucuk;
          if(cevrimici){
            for(const r of ["renk", "normal", "parlak", "onizleme"]){
              const d = m.dosya[r]; if(!d) continue;
              if(d.bilgi.tekRenk) continue;   // 1×1 düz değerler dosya olarak yüklenmez (renk / parlaklık değerlerinde saklı)
              let f = await d.kaynak.al();
              f = await dokuHazirla(f, d.kaynak.tur, d.bilgi);
              const y = await malzemeYukle(id, r, f, d.kaynak.tur); yuklenen.push(y); doku[r] = y;
            }
          }
          const ham = Object.assign({}, m.ham, {klasor:(m.dosya.renk || {}).kaynak ? dosyaKlasoru(m.dosya.renk.kaynak.yol) : "",
            dosyalar:Object.fromEntries(Object.entries(m.dosya).map(([r, d]) => [r, {ad:d.kaynak.ad, en:d.bilgi.en, boy:d.bilgi.boy}]))});
          await Depo.kaydet("malzeme_kutuphanesi", {id, ad:m.ad.slice(0, 120), uretici:(m.uretici || "").slice(0, 80), seri:"", kod:(m.kod || "").slice(0, 60), kategori:m.kategori || "Diğer",
            renk:m.renk, yuzey:m.yuzey, parlaklik:m.parlaklik, puruzluluk:m.puruzluluk, olcek:m.olcek, yon:m.yon, etiketler:(m.etiketler || "").slice(0, 200), aciklama:"",
            kaynak:KAYNAK_ADEKO, kaynakAd:m.kaynakAd, doku, ek:{adeko:ham, tahmin:!!m.tahmin}, olusma:simdi + i});
          sonuc.eklenen++; sonuc.dosya += yuklenen.length; m.sec = false; m.mevcut = true;
        }catch(e){
          if(yuklenen.length && sb) sb.storage.from(BUCKET).remove(yuklenen).catch(() => {});
          if(e && e.cakisma) throw e;
          sonuc.hatali++; m.sorun.push({tur:"hata", mesaj:"aktarılamadı: " + hataMesaji(e)});
        }
      }
    }finally{ yuklemeKapat(); }
    aktarim.sonuc = sonuc;
    bildir(sonuc.eklenen + " malzeme kütüphaneye eklendi");
    if(yol()[0] === "malzeme-aktar") ciz();
  });
};
