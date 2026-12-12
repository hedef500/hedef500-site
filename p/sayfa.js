import {
  sayiTemizle, gorevDurumu, yukuCoz, v2Ayir, sifreCoz, hamYukuCoz, programYanitTuru, bugunTR, gunKilitli, gorevTarihi, gunAdi, kuyrukBirlestir, kuyruktanCikar, yukGecerli, cozmeDestekli, gorevIsaretli, soruSayisiGecerli, gonderilecekAdet, notSifrele, notMetniGecerli, yeniNotKimligi, eskiNotlariAyikla,
  haftaEkle, haftalarimSec, cihazOzeti, cihazTuru, adTemizle, digerKodlar, haftaGruplari, adlariAyikla, adKullaniliyor,
  listeAdresi, haftaListesiCoz, listeBirlestir,
} from "./cekirdek.js";

const HAFTA_ANAHTAR = "h500_haftalar";
const KUYRUK_ANAHTAR = "h500_kuyruk";
const NOT_ANAHTAR = "h500_notlar";   // { "<kod>|<tarih>": [{n, metin, zaman, id, h, a?, red?}] }
const CIHAZ_ANAHTAR = "h500_cihaz";  // bu tarayıcının rastgele kimliği (sunucuya yalnız özeti gider)
const AD_ANAHTAR = "h500_adlar";      // öğrenci kodu -> takma ad (yalnız bu cihazda; sunucuya gitmez)
const EN_COK_HAFTA = 26;
const MSG_AD_VAR = "Bu adı başka bir programa yazmışsın. Farklı bir ad yaz.";
const ADSIZ = "Adı yazılmamış program";
const DERS_ADI = { TUR: "Türkçe", MAT: "Matematik", FEN: "Fen Bilimleri", INK: "İnkılap Tarihi", DIN: "Din Kültürü", ING: "İngilizce" };
const MSG_KILIT = "Günü gelince işaretleyebilirsin";
const MSG_ONAY = "Koçun onayladı ✓";
const ROZET_ONAY = "✓ Koçun onayladı";
const MSG_BEKLIYOR = "⏳ Koç onayı bekleniyor";
const MSG_KAYIT = "kaydedildi ✓";
const MSG_SAYI = "0 ile 999 arasında bir sayı yaz.";
// 3.78: koçun kararı
const MSG_SIFIR = "0 soru gönderdin · ⏳ Koçunun kararı bekleniyor";
const ROZET_RED = "✗ Koçun kabul etmedi";
const ROZET_YAPILMADI = "Yapılmadı olarak kaydedildi";
const MSG_YENIDEN = "Düzeltip yeniden göndermek için göreve dokun.";
const MSG_YENIDEN_SORU = "Çözdüğün soru sayısını yazıp göreve dokunarak yeniden gönderebilirsin.";
const MSG_NOT_KILIT = "Günü gelince yazabilirsin";
const MSG_NOT_IPUCU = "Adını, telefonunu yazmana gerek yok; notunu yalnızca koçun okuyabilir. Gönderilen not değiştirilemez.";
const MSG_NOT_COK = "Bugün çok not gönderildi.";
const MSG_NOT_BEKLIYOR = "Gönderilmeyi bekliyor…";
const MSG_NOT_GITTI = "Gönderildi ✓";
const MSG_NOT_OKUNDU = "Koçun okudu ✓";
const MSG_NOT_YAZ = "💬 Koçuma not yaz";
const MSG_NOT_SAKLANAMADI = "Not telefonuna kaydedilemedi; tarayıcı depolamaya izin vermiyor. Yazdığın metin kutuda duruyor, özel gezinmeyi kapatıp tekrar dene.";
const MSG_NOT_HATA = "Gönderilemedi (not çok eski ya da geçersiz).";
const MSG_OFFLINE = "İnternet yok — işaretlerin telefonunda bekliyor, bağlanınca gönderilecek.";

const $ = (id) => document.getElementById(id);

// ---- localStorage (özel modda bozulmasın) ----
function oku(anahtar, varsayilan) {
  try {
    const v = JSON.parse(localStorage.getItem(anahtar));
    return Array.isArray(v) ? v : varsayilan;
  } catch { return varsayilan; }
}
function okuNesne(anahtar) {
  try {
    const v = JSON.parse(localStorage.getItem(anahtar));
    return v && typeof v === "object" && !Array.isArray(v) ? v : {};
  } catch { return {}; }
}
function yaz(anahtar, deger) {
  try { localStorage.setItem(anahtar, JSON.stringify(deger)); return true; } catch { return false; } // false: depolama yok / dolu
}

let hafta = null;       // çözülmüş yük
let durum = new Map();  // g -> {t, onayli, zaman, adet}
let taslak = new Map(); // g -> sayı kutusuna yazılan (henüz gönderilmemiş) metin
let tepki = new Map();  // g -> {metin, red}
let v2Anahtar = null;      // v2 bağlantıdaki hafta anahtarı (not alanı yalnız v2'de vardır)
let notTaslak = new Map(); // tarih -> not kutusundaki henüz gönderilmemiş metin
let notAcik = new Set();   // yazma alanı açık günler (yeniden çizimde korunur)
let notMesaj = new Map();  // tarih -> hata iletisi
let sunucuNot = new Map(); // tarih -> [{id, okundu}] (GET /api/not)
let hataGoster = false;
let eskiTarayici = false; // bağlantıyı açmaya gereken DecompressionStream yok
let programYok = false;   // kısa QR: sunucuda kayıt yok ya da çözülemedi
let yenilendi = false;    // koç bağlantıyı yeniledi: bu QR kapalı (410)
let agBekle = false;      // kısa QR: internet / sunucu sorunu — bağlantı gelince yeniden açılır
let adSor = false;        // "Bu program kimin?" kutusu açık
let cokOgrenci = false;   // bu cihazda bağlantısı geçerli başka bir öğrenci daha var
const PROGRAM_ONBELLEK = "hedef500_program";   // i -> şifreli veri (son açılanlar; internetsizken yeniden açmak için)

function haftaKaydet(yuk, h, k) {
  yaz(HAFTA_ANAHTAR, haftaEkle(oku(HAFTA_ANAHTAR, []), yuk, h, k, new Date().toISOString(), EN_COK_HAFTA));
}

// Bağlantısı kapanan öğrencinin bu cihazdaki izleri: "Haftalarım" kayıtları, program kopyaları ve takma adı.
function haftalariSil(uyar, ekKayitlar = []) {
  const liste = oku(HAFTA_ANAHTAR, []).filter(Boolean), kalan = liste.filter((w) => !uyar(w));
  yaz(HAFTA_ANAHTAR, kalan);
  const onbellek = okuNesne(PROGRAM_ONBELLEK);
  const silinen = ekKayitlar.concat(liste.filter(uyar).map((w) => (v2Ayir(w.yuk) || {}).i)).filter((i) => i in onbellek);
  if (silinen.length) {
    for (const i of silinen) delete onbellek[i];
    yaz(PROGRAM_ONBELLEK, onbellek);
  }
  const adlar = adlariAyikla(okuNesne(AD_ANAHTAR), kalan);
  if (adlar) yaz(AD_ANAHTAR, adlar);
}

// Bu cihazda başka bir öğrencinin programı da açılıyor mu? Yenilenmiş (kapalı) kodlar sayılmaz ve temizlenir: bağlantısı
// yenilenen tek öğrenci eski ve yeni koduyla iki kişi sanılmasın. Çevrimdışıyken bilinmez, ad sorulmaz.
async function ogrencileriDenetle() {
  if (yenilendi) return;
  const k = hafta ? hafta.k : null, adres = location.hash;
  const kodlar = digerKodlar(oku(HAFTA_ANAHTAR, []), k, bugunTR(new Date()));
  if (!k && kodlar.length < 2) return;
  let canli = false;
  for (const x of kodlar) {
    let r;
    try { r = await fetch("/api/isaret?k=" + encodeURIComponent(x), { cache: "no-store" }); } catch { break; }
    if (r.status === 410) haftalariSil((w) => w.k === x);
    else if (r.ok) { canli = true; if (k) break; }       // açık hafta varken bir canlı öğrenci yeter
  }
  if (location.hash !== adres || (hafta ? hafta.k : null) !== k) return;   // bu arada başka bağlantı açıldı
  if (k) {
    cokOgrenci = canli;
    if (canli && okuNesne(AD_ANAHTAR)[k] === undefined) adSor = true;
  }
  ciz();
}

// Koçun programı öğrencinin son haftalarını şifreli bir listede tutar: hangi QR açılırsa açılsın "Haftalarım"a eklenir.
// Liste yoksa (tek hafta, eski program) ya da internet yoksa sayfa olduğu gibi çalışır.
async function haftalariAl() {
  const l = listeAdresi(hafta), k = hafta ? hafta.k : null;
  if (!l) return;
  try {
    const r = await fetch("/api/program?i=" + l.i, { cache: "no-store" });
    if (!r.ok) return;
    const H = await haftaListesiCoz(l.a, (await r.json()).c, k);
    if (!H || !hafta || hafta.k !== k) return;             // bu arada başka bağlantı açıldı / yenilendi
    const yeni = listeBirlestir(oku(HAFTA_ANAHTAR, []), k, H, bugunTR(new Date()), new Date().toISOString(), EN_COK_HAFTA);
    if (yeni && yaz(HAFTA_ANAHTAR, yeni)) ciz();
  } catch { /* çevrimdışı: telefondaki liste kalır */ }
}

function adCiz() {
  const ad = hafta ? okuNesne(AD_ANAHTAR)[hafta.k] : undefined;
  $("ad-kart").hidden = !hafta || !adSor;
  $("ad-satir").hidden = !hafta || adSor || !(ad || cokOgrenci);
  $("ad-yazi").textContent = ad || "";
  $("ad-degistir").textContent = ad ? "Değiştir" : "Ad yaz";
}

function adKaydet(ad) {
  const adlar = okuNesne(AD_ANAHTAR), k = hafta.k;
  if (adKullaniliyor(adlar, k, ad)) {
    $("ad-hata").textContent = MSG_AD_VAR;
    $("ad-hata").hidden = false;
    return;
  }
  adlar[k] = ad;
  yaz(AD_ANAHTAR, adlar);
  adKapat();
}

function adKapat() {
  adSor = false;
  $("ad-giris").value = "";
  $("ad-hata").hidden = true;
  ciz();
}

$("ad-kart").addEventListener("submit", (o) => { o.preventDefault(); if (hafta) adKaydet(adTemizle($("ad-giris").value)); });
$("ad-gec").addEventListener("click", () => {
  if (hafta && okuNesne(AD_ANAHTAR)[hafta.k] === undefined) adKaydet("");   // bir daha sorulmaz; "Ad yaz" düğmesi kalır
  else adKapat();
});
$("ad-degistir").addEventListener("click", () => {
  if (!hafta) return;
  adSor = true;
  $("ad-giris").value = okuNesne(AD_ANAHTAR)[hafta.k] || "";
  ciz();
  $("ad-giris").focus();
});

// Koç bağlantıyı yeniledi: açık hafta kapanır, telefondaki kopyası ve bu öğrenci koduna ait "Haftalarım" kayıtları silinir.
function yenilendiGoster() {
  const yuk = baglantiYuku(), v2 = v2Ayir(yuk), liste = oku(HAFTA_ANAHTAR, []);
  const kayit = liste.find((w) => w && w.yuk === yuk);          // kapalı bağlantı açılırken hafta çözülmez: kod listeden
  const k = hafta ? hafta.k : (kayit && kayit.k) || null;
  haftalariSil((w) => w.yuk === yuk || (k && w.k === k), v2 ? [v2.i] : []);
  hafta = null; v2Anahtar = null; hataGoster = true; yenilendi = true;
  bildir("");
  ciz();
}

// Gönderime eklenen cihaz bilgisi. Tarayıcı saklamaya izin vermiyorsa (gizli pencere) boş: her açılış yeni cihaz sayılmasın.
async function cihazBilgisi(k) {
  try {
    let kimlik = localStorage.getItem(CIHAZ_ANAHTAR);
    if (!kimlik) {
      kimlik = yeniNotKimligi();
      localStorage.setItem(CIHAZ_ANAHTAR, kimlik);
    }
    return { cihaz: await cihazOzeti(kimlik, k), tur: cihazTuru(navigator) };
  } catch { return {}; }
}

// Öğrenci kodu (k) yazılmadan kaydedilmiş eski "Haftalarım" kayıtları: bağlantı telefonda çözülebiliyorsa (v1 kendi
// içinde, v2 son açılanlar önbelleğinde) kod eklenir; çözülemeyenler bir öğrencinin haftası açıkken gösterilmez.
async function kimliksizleriTamamla() {
  const liste = oku(HAFTA_ANAHTAR, []);
  if (!Array.isArray(liste) || !liste.some((w) => w && !w.k)) return;
  const onbellek = okuNesne(PROGRAM_ONBELLEK);
  let degisti = false;
  for (const w of liste) {
    if (!w || w.k || typeof w.yuk !== "string") continue;
    try {
      const v = v2Ayir(w.yuk);
      let y = null;
      if (v) { if (typeof onbellek[v.i] === "string") y = await hamYukuCoz(await sifreCoz(v.a, onbellek[v.i])); }
      else y = await yukuCoz(w.yuk);
      if (yukGecerli(y)) { w.k = y.k; degisti = true; }
    } catch { /* çözülemedi: kodsuz kalır */ }
  }
  if (degisti) yaz(HAFTA_ANAHTAR, liste);
}

function bildir(metin) {
  const e = $("bildirim");
  e.textContent = metin || "";
  e.hidden = !metin;
}

function ggAa(tarih) { return tarih.slice(8, 10) + "." + tarih.slice(5, 7); }

function el(etiket, sinif, metin) {
  const e = document.createElement(etiket);
  if (sinif) e.className = sinif;
  if (metin !== undefined) e.textContent = metin;
  return e;
}

// ---- çizim ----
function ciz() {
  const gunler = $("gunler");
  const odak = document.activeElement;
  const odakId = odak && odak.dataset && odak.dataset.adet ? odak.dataset.adet : null;
  const odakBas = odakId ? odak.selectionStart : null, odakSon = odakId ? odak.selectionEnd : null;
  const notOdak = odak && odak.dataset && odak.dataset.not ? odak.dataset.not : null;
  const notBas = notOdak ? odak.selectionStart : null, notSon = notOdak ? odak.selectionEnd : null;
  gunler.replaceChildren();
  const liste = oku(HAFTA_ANAHTAR, []);
  $("yardim").hidden = true;
  $("hata").hidden = true;
  $("yok").hidden = true;
  $("yenilendi").hidden = !yenilendi;
  $("ag").hidden = true;
  $("eski").hidden = true;
  if (!hafta) {
    $("hafta-bilgi").hidden = true;
    $("hata").hidden = !hataGoster || eskiTarayici || programYok || yenilendi;
    $("yok").hidden = !hataGoster || !programYok || agBekle;
    $("ag").hidden = !hataGoster || !agBekle;
    $("eski").hidden = !hataGoster || !eskiTarayici;
    $("yardim").hidden = hataGoster || liste.length > 0;
  } else {
    const bas = hafta.h;
    $("hafta-bilgi").textContent = ggAa(bas) + " – " + ggAa(gorevTarihi(bas, 6)) + " haftası";
    $("hafta-bilgi").hidden = false;
    const bugun = bugunTR(new Date());
    for (let gun = 0; gun < 7; gun++) {
      const gorevler = hafta.t.filter((g) => g[1] === gun);
      if (!gorevler.length && !v2Anahtar) continue; // v1 bağlantıda not alanı yok: görevsiz gün çizilmez
      const tarih = gorevTarihi(bas, gun);
      const kilitli = gunKilitli(tarih, bugun);
      const kutu = el("div", "gun" + (tarih === bugun ? " bugun" : ""));
      const baslik = el("div", "gun-baslik", gunAdi(tarih));
      baslik.append(el("small", "", ggAa(tarih)));
      if (tarih === bugun) baslik.append(el("span", "gun-etiket", "Bugün"));
      kutu.append(baslik);
      if (!gorevler.length) kutu.append(el("p", "gun-yok", "Görev yok"));
      else if (kilitli) kutu.append(el("p", "gun-not", MSG_KILIT));
      for (const g of gorevler) kutu.append(gorevCiz(g, tarih, kilitli));
      if (v2Anahtar) kutu.append(notCiz(tarih, kilitli));
      gunler.append(kutu);
    }
  }
  adCiz();
  // Kapalı bağlantıda liste çizilmez: kalan haftalar bu telefonda açılmış başka bir öğrencinindir. Program yüklenemediyse
  // (internet yok / süresi dolmuş) öğrenci, bağlantının listedeki kaydından bilinir.
  const acik = hafta || liste.find((w) => w && w.yuk === baglantiYuku());
  haftalarimCiz(yenilendi ? [] : haftalarimSec(liste, (acik && acik.k) || null));
  if (notOdak) { // yeniden çizim, yazmakta olan not kutusunun odağını almasın
    const yeni = gunler.querySelector('textarea[data-not="' + notOdak + '"]');
    if (yeni) {
      yeni.focus();
      try { yeni.setSelectionRange(notBas, notSon); } catch { /* seçim desteklenmiyor */ }
    }
  }
  if (odakId) { // yeniden çizim, yazmakta olan sayı kutusunun odağını almasın
    const yeni = gunler.querySelector('input[data-adet="' + odakId + '"]');
    if (yeni && !yeni.disabled) {
      yeni.focus();
      try { yeni.setSelectionRange(odakBas, odakSon); } catch { /* seçim desteklenmiyor */ }
    }
  }
}

function gorevCiz(g, tarih, kilitli) {
  const [id, , ders, konuI, alt, etkI, sure, soru, aciklama] = g;
  const d = durum.get(id) || { t: 0, onayli: 0 };
  const konu = konuI >= 0 ? hafta.K[konuI] : "";
  const etkinlik = etkI >= 0 ? hafta.E[etkI] : "";
  const gd = gorevDurumu(d);
  const kap = el("div", "gorev-kap" + (gd === "bos" || gd === "bekliyor" ? "" : " " + gd));
  const b = el("button", "gorev" + (gd === "bos" || gd === "bekliyor" ? "" : " " + gd) + (kilitli ? " kilitli" : ""));
  b.type = "button";
  b.setAttribute("role", "checkbox");
  b.setAttribute("aria-checked", gorevIsaretli(d) ? "true" : "false"); // koç onayladıysa da işaretli
  if (kilitli) b.setAttribute("aria-disabled", "true");
  b.append(el("span", "kutu"));
  const m = el("span", "metin");
  if (ders) m.append(el("span", "ders", DERS_ADI[ders] || ders));
  m.append(el("b", "", konu || etkinlik || "Görev"));
  if (alt) m.append(el("span", "alt-baslik", "› " + alt));
  const ek = [];
  if (konu && etkinlik) ek.push(etkinlik);
  if (sure) ek.push(sure + " dk");
  if (soru) ek.push(soru + " soru");
  if (ek.length) m.append(el("span", "detay", ek.join(" • ")));
  if (aciklama) m.append(el("span", "acik", aciklama));
  const t = tepki.get(id);
  // 3.54: koçun onayı öğrencinin işaretinden açıkça ayrılır (yeşil rozet + kartın solunda yeşil şerit)
  if (gd === "onayli") m.append(el("span", "rozet onay", ROZET_ONAY));
  else if (gd === "red" || gd === "yapilmadi") {
    m.append(el("span", "rozet " + gd, gd === "red" ? ROZET_RED : ROZET_YAPILMADI));
    m.append(el("span", "durum" + (t && t.red ? " red" : " bekliyor"), t && t.red ? t.metin : soru > 0 ? MSG_YENIDEN_SORU : MSG_YENIDEN));
  }
  else if (gd === "sifir" && !(t && t.red)) m.append(el("span", "durum bekliyor", MSG_SIFIR));
  else if (t) m.append(el("span", "durum" + (t.red ? " red" : ""), t.metin));
  else if (gd === "bekliyor") m.append(el("span", "durum bekliyor", MSG_BEKLIYOR));
  b.append(m);
  b.addEventListener("click", () => dokun(id, tarih, kilitli, soru));
  kap.append(b);
  if (soru > 0) kap.append(adetCiz(id, tarih, kilitli, soru, d));
  return kap;
}

// Soru hedefli görevde "Çözdüğün soru:" sayı kutusu (hedef hazır yazılı).
function adetCiz(id, tarih, kilitli, soru, d) {
  const satir = el("label", "adet");
  satir.append(el("span", "", "Çözdüğün soru:"));
  const giris = document.createElement("input");
  giris.type = "text";
  giris.inputMode = "numeric";
  giris.pattern = "[0-9]*";
  giris.maxLength = 3;
  giris.autocomplete = "off";
  giris.dataset.adet = String(id);
  giris.setAttribute("aria-label", "Çözdüğün soru sayısı");
  giris.value = taslak.has(id) ? taslak.get(id) : typeof d.adet === "number" ? String(d.adet) : d.onayli === 1 ? "" : String(soru);
  giris.disabled = d.onayli === 1 || kilitli;
  giris.addEventListener("input", () => {      // yalnız rakam, en çok 3 hane (yapıştırılan metin de temizlenir)
    const temiz = sayiTemizle(giris.value);
    if (temiz !== giris.value) giris.value = temiz;
    taslak.set(id, giris.value);
  });
  giris.addEventListener("change", () => adetDegisti(id, tarih, soru));
  giris.addEventListener("blur", () => adetDegisti(id, tarih, soru)); // değişmemişse adetDegisti bir şey yapmaz
  satir.append(giris);
  return satir;
}

// ---- Koçuma not (yalnız v2 bağlantıda) ----
const notVar = (x) => x.id !== null && x.id !== undefined;

function notCiz(tarih, kilitli) {
  const kap = el("div", "notkap");
  const depo = okuNesne(NOT_ANAHTAR)[hafta.k + "|" + tarih];
  const yerel = Array.isArray(depo) ? depo : [];
  const sunucu = sunucuNot.get(tarih) || [];
  const yerelIdler = new Set(yerel.filter(notVar).map((x) => x.id));
  for (const x of yerel) {
    const satir = el("div", "not-satir");
    satir.append(el("p", "not-metin", x.metin));
    const s = notVar(x) ? sunucu.find((y) => y.id === x.id) : null;
    let d = x.red ? MSG_NOT_HATA : notVar(x) ? MSG_NOT_GITTI : MSG_NOT_BEKLIYOR;
    if (s && s.okundu) d += " · " + MSG_NOT_OKUNDU;
    satir.append(el("p", "not-durum" + (x.red ? " red" : notVar(x) ? "" : " bekliyor"), d));
    kap.append(satir);
  }
  // başka cihazdan gönderilenler: içerik bu telefonda yok, yalnız sayı ve durum
  const baska = sunucu.filter((y) => !yerelIdler.has(y.id));
  if (baska.length) {
    const okunan = baska.filter((y) => y.okundu).length;
    let d = yerel.length ? "Bu güne başka cihazdan " + baska.length + " not daha gönderildi" : "Bu güne " + baska.length + " not gönderildi";
    if (okunan === baska.length) d += " · " + MSG_NOT_OKUNDU;
    else if (okunan) d += " · " + okunan + " tanesini koç okudu";
    kap.append(el("p", "not-durum", d));
  }
  const m = notMesaj.get(tarih);
  if (m) kap.append(el("p", "not-durum red", m));
  if (kilitli) {
    kap.append(el("p", "not-kilit", "💬 " + MSG_NOT_KILIT));
    return kap;
  }
  if (!notAcik.has(tarih) && !notTaslak.get(tarih)) {
    const ac = el("button", "not-ac", MSG_NOT_YAZ);
    ac.type = "button";
    ac.addEventListener("click", () => {
      notAcik.add(tarih);
      ciz();
      const alan = $("gunler").querySelector('textarea[data-not="' + tarih + '"]');
      if (alan) alan.focus();
    });
    kap.append(ac);
    return kap;
  }
  notAcik.add(tarih);
  const alan = document.createElement("textarea");
  alan.className = "not-alan";
  alan.rows = 3;
  alan.maxLength = 500;
  alan.placeholder = "Not yaz… (en çok 500 karakter)";
  alan.dataset.not = tarih;
  alan.setAttribute("aria-label", gunAdi(tarih) + " için koçuma not");
  alan.value = notTaslak.get(tarih) || "";
  const alt = el("div", "not-alt");
  const sayac = el("span", "not-sayac", alan.value.length + "/500");
  const dugme = el("button", "not-gonder", "Gönder");
  dugme.type = "button";
  dugme.disabled = !notMetniGecerli(alan.value);
  alan.addEventListener("input", () => {
    notTaslak.set(tarih, alan.value);
    sayac.textContent = alan.value.length + "/500";
    dugme.disabled = !notMetniGecerli(alan.value);
  });
  dugme.addEventListener("click", () => notGonder(tarih));
  alt.append(sayac, dugme);
  kap.append(alan, alt);
  kap.append(el("p", "not-ipucu", MSG_NOT_IPUCU));
  return kap;
}

// Yeni not: telefona açık metinle kaydedilir (id yok = gönderilmedi), sonra gönderilmesi denenir.
async function notGonder(tarih) {
  const metin = (notTaslak.get(tarih) || "").trim();
  if (!hafta || !v2Anahtar || !notMetniGecerli(metin)) return;
  if (gunKilitli(tarih, bugunTR(new Date()))) return;
  const depo = okuNesne(NOT_ANAHTAR);
  const anahtar = hafta.k + "|" + tarih;
  depo[anahtar] = (Array.isArray(depo[anahtar]) ? depo[anahtar] : []).concat([{
    n: yeniNotKimligi(), metin, zaman: new Date().toISOString(), id: null, h: hafta.h, a: v2Anahtar,
  }]);
  if (!yaz(NOT_ANAHTAR, depo)) { // telefon notu saklayamadı (özel mod / dolu depo): yazı kaybolmasın
    notMesaj.set(tarih, MSG_NOT_SAKLANAMADI);
    ciz();
    return;
  }
  notTaslak.delete(tarih);
  notAcik.delete(tarih); // gönderilince alan yeniden kapanır
  notMesaj.delete(tarih);
  ciz();
  await notKuyruguBosalt();
}

function notGuncelle(kod, tarih, n, degistir) {
  const depo = okuNesne(NOT_ANAHTAR);
  const y = (depo[kod + "|" + tarih] || []).find((z) => z.n === n);
  if (y) { degistir(y); yaz(NOT_ANAHTAR, depo); }
}

let notBosaltiliyor = false, notTekrar = false;
// Çalışırken yeni not eklenirse (notTekrar) bir geçiş daha yapılır; böylece hiçbir not bir sonraki tetiğe kalmaz.
async function notKuyruguBosalt() {
  if (notBosaltiliyor) { notTekrar = true; return; }
  notBosaltiliyor = true;
  let devam = true;
  try {
    do {
      notTekrar = false;
      devam = await notGecis();
    } while (devam && notTekrar);
  } finally { notBosaltiliyor = false; }
  if (devam) await notDurumOku();
}

// Depodaki gönderilmemiş notları bir kez dener; false: çevrimdışı ya da günlük sınır (durdur).
async function notGecis() {
  const depo = okuNesne(NOT_ANAHTAR);
  for (const anahtar of Object.keys(depo)) {
    const [kod, tarih] = anahtar.split("|");
    for (const x of depo[anahtar]) {
      if (notVar(x) || x.red || !x.a || !x.h) continue;
      let r;
      try {
        const c = await notSifrele(x.a, kod, x.h, tarih, x.metin);
        r = await fetch("/api/not", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ k: kod, n: x.n, h: x.h, d: tarih, c, ...(await cihazBilgisi(kod)) }),
        });
      } catch { return false; } // çevrimdışı: notlar telefonda bekler
      if (r.status === 200) {
        let j = null;
        try { j = await r.json(); } catch { /* gövde okunamadı */ }
        if (!j || typeof j.id !== "number") continue; // belirsiz: kuyrukta kalır, aynı kimlikle yeniden denenir
        notGuncelle(kod, tarih, x.n, (y) => { y.id = j.id; delete y.a; });
        notMesaj.delete(tarih);
      } else if (r.status === 429) {
        notMesaj.set(tarih, MSG_NOT_COK);
        ciz();
        return false;
      } else if (r.status === 400 || r.status === 413 || r.status === 410) {
        notGuncelle(kod, tarih, x.n, (y) => { y.red = true; delete y.a; });
        if (r.status === 410 && hafta && hafta.k === kod) yenilendiGoster();
      } // 5xx ve diğerleri: kuyrukta kalır
    }
  }
  return true;
}

// Sunucudaki not durumları (okundu bilgisi, başka cihazdan gelenler).
async function notDurumOku() {
  if (!hafta || !v2Anahtar) return;
  const k = hafta.k;
  try {
    const r = await fetch("/api/not?k=" + encodeURIComponent(k), { cache: "no-store" });
    if (r.status === 410 && hafta && hafta.k === k) { yenilendiGoster(); return; }
    if (!r.ok || !hafta || hafta.k !== k) return;
    const j = await r.json();
    const yeni = new Map();
    for (const [id, tarih, , okundu] of j.notlar || []) {
      if (!yeni.has(tarih)) yeni.set(tarih, []);
      yeni.get(tarih).push({ id, okundu: okundu || null });
    }
    sunucuNot = yeni;
    ciz();
  } catch { /* çevrimdışı: yerel durum kalır */ }
}

function haftalarimCiz(liste) {
  $("haftalarim").hidden = !liste.length;
  const kap = $("hafta-listesi"), gruplar = haftaGruplari(liste), adlar = okuNesne(AD_ANAHTAR);
  kap.replaceChildren();
  for (const { k, haftalar } of gruplar) {
    if (gruplar.length > 1) kap.append(el("h3", "", adlar[k] || ADSIZ));   // birden çok öğrenci: adlarıyla ayrılır
    const ul = el("ul");
    for (const w of haftalar) {
      const li = document.createElement("li");
      const b = el("button", "", ggAa(w.h) + " – " + ggAa(gorevTarihi(w.h, 6)) + " haftası");
      b.type = "button";
      if (hafta && hafta.h === w.h) b.setAttribute("aria-current", "true");
      b.addEventListener("click", () => { location.hash = "#" + w.yuk; });
      li.append(b);
      ul.append(li);
    }
    kap.append(ul);
  }
}

// ---- ağ ----
async function sunucuyuOku() {
  if (!hafta) return;
  const k = hafta.k;
  try {
    const r = await fetch("/api/isaret?k=" + encodeURIComponent(k), { cache: "no-store" });
    if (r.status === 410 && hafta && hafta.k === k) { yenilendiGoster(); return; }
    if (!r.ok || !hafta || hafta.k !== k) return;
    const j = await r.json();
    const sunucu = new Map(j.isaretler.map(([g, t, o, z, a]) => [g, { t, onayli: o, zaman: z, adet: typeof a === "number" ? a : null }]));
    durum = kuyrukBirlestir(sunucu, oku(KUYRUK_ANAHTAR, []).filter((x) => x.k === k));
    ciz();
  } catch { /* çevrimdışı: yerel durum kalır */ }
}

function kuyrugaEkle(kayit) {
  const q = oku(KUYRUK_ANAHTAR, []).filter((x) => !(x.g === kayit.g && x.k === kayit.k));
  q.push(kayit);
  yaz(KUYRUK_ANAHTAR, q);
}

async function gonder(k, g, d, t, a) {
  const govde = { k, g, d, t };
  if (t === 1 && typeof a === "number") govde.a = a;
  Object.assign(govde, await cihazBilgisi(k));
  return fetch("/api/isaret", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(govde),
  });
}

// Kutudaki sayı: soru hedefsiz görevde null (gönderilmez); geçersizse false.
function adetOku(g, soru) {
  if (!(soru > 0)) return null;
  const d = durum.get(g);
  const metin = taslak.has(g) ? taslak.get(g) : String(d && typeof d.adet === "number" ? d.adet : soru);
  const n = soruSayisiGecerli(metin);
  return n === null ? false : n;
}

async function dokun(g, tarih, kilitli, soru) {
  if (kilitli) { tepki.set(g, { metin: MSG_KILIT, red: true }); ciz(); return; }
  const onceki = durum.get(g) || { t: 0, onayli: 0 };
  if (onceki.onayli === 1) { ciz(); return; }
  const yeni = gorevIsaretli(onceki) ? 0 : 1;          // reddedilen / yapılmadı görevde dokunmak yeniden gönderir
  let a = null;
  if (yeni === 1) {
    a = adetOku(g, soru);
    if (a === false) { tepki.set(g, { metin: MSG_SAYI, red: true }); ciz(); return; }
  }
  await isaretle(g, tarih, yeni, a, onceki);
}

// Sayı kutusu değişti: işaretliyse yeni sayıyı gönderir; işaretli değilse yalnız taslakta kalır.
async function adetDegisti(g, tarih, soru) {
  const onceki = durum.get(g) || { t: 0, onayli: 0 };
  if (onceki.onayli || !onceki.t) return;              // reddedilen görev yalnız dokununca yeniden gider
  const a = adetOku(g, soru);
  if (a === false) { tepki.set(g, { metin: MSG_SAYI, red: true }); ciz(); return; }
  if (a === (typeof onceki.adet === "number" ? onceki.adet : null)) return; // sunucudakiyle aynı: gönderilecek yok
  await isaretle(g, tarih, 1, a, onceki);
}

// Sayfa gizlenirken / kapanırken: yazılmış ama gönderilmemiş sayıları (işaretli görevlerde) gönder.
function taslaklariGonder() {
  if (!hafta) return;
  for (const [g, metin] of [...taslak]) {
    const gorev = hafta.t.find((x) => x[0] === g);
    if (!gorev || !(gorev[7] > 0)) continue;
    if (gonderilecekAdet(metin, durum.get(g)) !== null) adetDegisti(g, gorevTarihi(hafta.h, gorev[1]), gorev[7]);
  }
}

async function isaretle(g, tarih, yeni, a, onceki) {
  const zaman = new Date().toISOString();
  const k = hafta.k;
  durum.set(g, { t: yeni, onayli: 0, zaman, adet: yeni === 1 ? a : null });
  taslak.delete(g);
  tepki.delete(g);
  ciz();
  let r;
  try { r = await gonder(k, g, tarih, yeni, a); } catch {
    kuyrugaEkle({ k, g, d: tarih, t: yeni, a, zaman });
    bildir(MSG_OFFLINE);
    return;
  }
  if (!hafta || hafta.k !== k) return;
  if (r.ok) {
    yaz(KUYRUK_ANAHTAR, kuyruktanCikar(oku(KUYRUK_ANAHTAR, []), k, g));
    tepki.set(g, { metin: MSG_KAYIT, red: false }); bildir("");
  }
  else if (r.status === 410) { yenilendiGoster(); return; }
  else if (r.status === 403) { durum.set(g, onceki); tepki.set(g, { metin: MSG_KILIT, red: true }); }
  else if (r.status === 409) { durum.set(g, { t: 1, onayli: 1, adet: onceki.adet ?? null }); tepki.set(g, { metin: MSG_ONAY, red: false }); }
  else { durum.set(g, onceki); tepki.set(g, { metin: "Şimdi kaydedilemedi, biraz sonra tekrar dene.", red: true }); }
  ciz();
}

let bosaltiliyor = false;
async function kuyruguBosalt() {
  if (bosaltiliyor) return;
  bosaltiliyor = true;
  try {
    for (const x of oku(KUYRUK_ANAHTAR, [])) {
      let r;
      try { r = await gonder(x.k, x.g, x.d, x.t, x.a); } catch { return; } // hâlâ çevrimdışı
      if (r.status >= 500 || r.status === 413) continue; // sunucu sorunu: kuyrukta kalsın
      // 200, 400, 403, 409, 410: işlendi ya da hiç kabul edilmeyecek; kuyruktan çıkar
      yaz(KUYRUK_ANAHTAR, oku(KUYRUK_ANAHTAR, []).filter((y) => !(y.g === x.g && y.k === x.k && y.zaman === x.zaman)));
    }
    if (!oku(KUYRUK_ANAHTAR, []).length) bildir("");
  } finally { bosaltiliyor = false; }
  await sunucuyuOku();
}

// ---- açılış ----
function baglantiYuku() {
  const yuk = location.hash.slice(1);
  try { return decodeURIComponent(yuk); } catch { return yuk; }
}

async function ac() {
  const yuk = baglantiYuku();
  hafta = null; hataGoster = false; eskiTarayici = false; programYok = false; agBekle = false; yenilendi = false; tepki = new Map(); durum = new Map(); taslak = new Map();
  v2Anahtar = null; notTaslak = new Map(); notAcik = new Set(); notMesaj = new Map(); sunucuNot = new Map();
  adSor = false; cokOgrenci = false; $("ad-giris").value = ""; $("ad-hata").hidden = true;
  const ayiklanmis = eskiNotlariAyikla(okuNesne(NOT_ANAHTAR), bugunTR(new Date()));   // ~70 günden eski notlar silinir
  if (ayiklanmis) yaz(NOT_ANAHTAR, ayiklanmis);
  const v2 = v2Ayir(yuk);
  if (yuk && (!cozmeDestekli() || (v2 && !(globalThis.crypto && crypto.subtle)))) {
    hataGoster = true; eskiTarayici = true;
  } else if (v2) {
    // kısa QR: şifreli program sunucudan gelir, anahtar bağlantıda (sunucuya gitmez)
    const onbellek = okuNesne(PROGRAM_ONBELLEK);
    let c = null, tur;
    try {
      const r = await fetch("/api/program?i=" + v2.i, { cache: "no-store" });
      tur = programYanitTuru(r.status);
      if (tur === "tamam") c = (await r.json()).c;
    } catch { tur = "ag"; }
    if (tur === "yenilendi") yenilendiGoster();
    if (tur === "ag" && typeof onbellek[v2.i] === "string") c = onbellek[v2.i];   // internetsiz: son açılan hali
    try {
      if (!c) throw new Error(tur);
      hafta = await hamYukuCoz(await sifreCoz(v2.a, c));
      if (!yukGecerli(hafta)) { hafta = null; throw new Error("gecersiz"); }
      haftaKaydet(yuk, hafta.h, hafta.k);
      v2Anahtar = v2.a;
      if (tur === "tamam") {
        const yeni = { ...onbellek, [v2.i]: c };
        const anahtarlar = Object.keys(yeni);
        for (const k of anahtarlar.slice(0, Math.max(0, anahtarlar.length - 12))) delete yeni[k];   // en çok 12 hafta
        yaz(PROGRAM_ONBELLEK, yeni);
      }
    } catch (h) {
      hataGoster = true; programYok = !yenilendi; agBekle = h && h.message === "ag";
    }
  } else if (yuk) {
    try {
      hafta = await yukuCoz(yuk);
      if (!yukGecerli(hafta)) { hafta = null; throw new Error("gecersiz"); }
      haftaKaydet(yuk, hafta.h, hafta.k);
    } catch { hataGoster = true; }
  }
  if (hafta) {
    const q = oku(KUYRUK_ANAHTAR, []);
    durum = kuyrukBirlestir(new Map(), q.filter((x) => x.k === hafta.k));
    if (q.length) bildir(MSG_OFFLINE);
  }
  await kimliksizleriTamamla();
  ciz();
  ogrencileriDenetle();   // beklenmez: görevler hemen kullanılabilsin
  haftalariAl();
  await kuyruguBosalt();
  await notKuyruguBosalt();
}

window.addEventListener("hashchange", ac);
window.addEventListener("online", () => { if (agBekle) ac(); else { kuyruguBosalt(); notKuyruguBosalt(); } });
window.addEventListener("pagehide", taslaklariGonder);
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") taslaklariGonder();
  else if (hafta) { ogrencileriDenetle(); haftalariAl(); }   // bu sekme beklerken ikinci öğrenci / yeni hafta gelmiş olabilir
});
ac();
