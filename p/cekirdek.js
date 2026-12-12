// Öğrenci sayfasının saf çekirdeği (DOM yok): yük çözme, tarih ve kuyruk kuralları.
// Yük biçimi: LGS Koçluk Programı / kocluk/ogrenci_baglanti.py (v1).

const DERSLER = ["TUR", "MAT", "FEN", "INK", "DIN", "ING"];
const VARSAYILAN = [0, 0, -1, -1, "", -1, 0, 0, ""];
const TR_KAYMA_MS = 3 * 3600 * 1000; // Türkiye saati sabit UTC+3 (sunucudaki kurallar.js ile aynı)
const GUN_ADLARI = ["Pazar", "Pazartesi", "Salı", "Çarşamba", "Perşembe", "Cuma", "Cumartesi"];

function b64urlBayt(s) {
  const b = atob(s.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (s.length % 4)) % 4));
  const out = new Uint8Array(b.length);
  for (let i = 0; i < b.length; i++) out[i] = b.charCodeAt(i);
  return out;
}

// base64url -> ham deflate -> JSON; Python yuk_coz ile aynı genişletilmiş yapıyı döndürür.
export async function yukuCoz(yuk) {
  if (typeof yuk !== "string" || !/^[A-Za-z0-9_-]+$/.test(yuk)) throw new Error("gecersiz yuk");
  return hamYukuCoz(b64urlBayt(yuk));
}

// Kısa QR (v2): "2.<i>.<anahtar>" (ikisi de 22 karakter base64url); değilse null.
export function v2Ayir(h) {
  const m = /^2\.([A-Za-z0-9_-]{22})\.([A-Za-z0-9_-]{22})$/.exec(typeof h === "string" ? h : "");
  return m ? { i: m[1], a: m[2] } : null;
}

// /api/program'dan gelen şifreli veri: base64url(nonce 12 bayt + AES-GCM şifreli metin + etiket) → ham deflate baytları.
// Anahtar yalnızca bağlantının '#' kısmındadır; sunucu bu veriyi çözemez.
export async function sifreCoz(aB64, cB64) {
  const ham = b64urlBayt(cB64);
  if (ham.length < 29) throw new Error("gecersiz veri");
  const anahtar = await crypto.subtle.importKey("raw", b64urlBayt(aB64), "AES-GCM", false, ["decrypt"]);
  const acik = await crypto.subtle.decrypt({ name: "AES-GCM", iv: ham.slice(0, 12) }, anahtar, ham.slice(12));
  return new Uint8Array(acik);
}

// /api/program yanıtı: "tamam" | "yok" (kayıt yok / bozuk bağlantı) | "ag" (internet ya da sunucu sorunu; bağlantı doğru,
// sonra yeniden denenir). Ağ hatasında durum 0 / null verilir.
export function programYanitTuru(durum) {
  if (durum === 200) return "tamam";
  if (durum === 410) return "yenilendi";   // 3.79: koç bağlantıyı yeniledi, bu QR artık geçersiz
  if (durum === 404 || durum === 400) return "yok";
  return "ag";
}

async function jsonAc(bayt) {
  const akis = new Blob([bayt]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
  return JSON.parse(await new Response(akis).text());
}

// Ham deflate baytları -> JSON (v1 yapısı).
export async function hamYukuCoz(bayt) {
  const d = await jsonAc(bayt);
  if (!d || d.v !== 1 || !Array.isArray(d.t)) throw new Error("gecersiz yuk");
  let onceki = 0;
  d.t = d.t.map((g) => {
    const t = g.concat(VARSAYILAN.slice(g.length));
    t[0] += onceki;
    onceki = t[0];
    t[2] = t[2] >= 0 ? DERSLER[t[2]] : "";
    return t;
  });
  return d;
}

export function bugunTR(now) {
  return new Date(now.getTime() + TR_KAYMA_MS).toISOString().slice(0, 10);
}

// Sayı kutusu: yalnız 0-9 rakamları, en çok 3 hane (yazarken / yapıştırırken temizlenir).
export function sayiTemizle(metin) {
  return String(metin ?? "").replace(/[^0-9]/g, "").slice(0, 3);
}

// Görevin öğrencideki görünümü (onayli = koç kararı: 0 yok, 1 onaylı, 2 reddedildi, 3 yapılmadı): "onayli" (koç onayladı /
// Tamamlandı yaptı), "red" (koç kabul etmedi), "yapilmadi" (koç yapılmadı saydı), "sifir" (öğrenci 0 soru gönderdi, karar
// bekleniyor), "bekliyor" (öğrenci yaptım dedi, onay bekleniyor), "bos".
export function gorevDurumu(d) {
  if (!d) return "bos";
  if (d.onayli === 1) return "onayli";
  if (d.onayli === 2) return "red";
  if (d.onayli === 3) return "yapilmadi";
  if (d.t) return d.adet === 0 ? "sifir" : "bekliyor";
  return "bos";
}

export function gunKilitli(gorevTarihiStr, bugun) {
  return gorevTarihiStr > bugun;
}

export function gorevTarihi(haftaISO, gun) {
  const t = new Date(haftaISO + "T00:00:00Z");
  t.setUTCDate(t.getUTCDate() + gun);
  return t.toISOString().slice(0, 10);
}

export function gunAdi(tarih) {
  return GUN_ADLARI[new Date(tarih + "T00:00:00Z").getUTCDay()];
}

// Sunucu durumu (g -> {t, onayli, zaman, adet}) ile telefondaki bekleyen işaretleri birleştirir.
// Kuyruktaki daha yeni işaret öne geçer; onaylı göreve ait kuyruk kaydı atılır.
export function kuyrukBirlestir(sunucu, kuyruk) {
  const sonuc = new Map();
  for (const [g, v] of sunucu) sonuc.set(g, { ...v });
  for (const k of kuyruk) {
    const s = sonuc.get(k.g);
    if (s && s.onayli === 1) continue;               // reddedilen / yapılmadı görev yeniden gönderilebilir
    if (s && s.zaman && s.zaman >= k.zaman) continue;
    sonuc.set(k.g, { t: k.t, onayli: 0, zaman: k.zaman, adet: typeof k.a === "number" ? k.a : null });
  }
  return sonuc;
}

// Çözülen soru kutusundaki metin: 0-999 tam sayı ise sayı, değilse null.
export function soruSayisiGecerli(metin) {
  if (typeof metin !== "string") return null;
  const m = metin.trim();
  if (!/^\d{1,3}$/.test(m)) return null;
  const n = Number(m);
  return n <= 999 ? n : null;
}

// İşaretli (onaysız) görevde kutudaki yazı, sunucudaki sayıdan farklı geçerli bir sayıysa gönderilecek sayı; yoksa null.
// Kutu yeniden çizilip "change" olayı kaybolsa bile yazılan sayı bu denetimle yakalanır (taslak gönderilmeden gösterilmez).
export function gonderilecekAdet(taslakMetin, d) {
  // reddedilen / yapılmadı görev kendiliğinden gönderilmez: öğrenci göreve dokunarak gönderir
  if (!d || !d.t || d.onayli || typeof taslakMetin !== "string") return null;
  const n = soruSayisiGecerli(taslakMetin);
  if (n === null) return null;
  return n === (typeof d.adet === "number" ? d.adet : null) ? null : n;
}

// Başarılı gönderimden sonra aynı (kod, görev) için bekleyen bayat kayıtları kuyruktan çıkarır.
export function kuyruktanCikar(kuyruk, k, g) {
  return kuyruk.filter((x) => !(x.k === k && x.g === g));
}

// Çözülen yükün sayfayı bozmayacak biçimde olup olmadığı.
export function yukGecerli(o) {
  if (!o || typeof o !== "object") return false;
  if (typeof o.h !== "string" || !/^\d{4}-\d\d-\d\d$/.test(o.h)) return false;
  const t = new Date(o.h + "T00:00:00Z");
  if (Number.isNaN(t.getTime()) || t.toISOString().slice(0, 10) !== o.h) return false;
  if (typeof o.k !== "string" || !/^[A-Za-z0-9_-]{22}$/.test(o.k)) return false;
  return Array.isArray(o.t) && Array.isArray(o.K) && Array.isArray(o.E);
}

// Tarayıcı bağlantıyı açabilir mi (DecompressionStream + "deflate-raw")? Eski tarayıcıda false.
export function cozmeDestekli(ortam = globalThis) {
  try {
    if (typeof ortam.DecompressionStream !== "function") return false;
    new ortam.DecompressionStream("deflate-raw");
    return true;
  } catch { return false; }
}

// Görev işaretli mi görünür: öğrenci yaptım dediyse ya da koç onayladıysa (öğrenci hiç işaretlemese de); koçun
// reddettiği / yapılmadı saydığı görev işaretsiz görünür.
export function gorevIsaretli(d) {
  return ["onayli", "bekliyor", "sifir"].includes(gorevDurumu(d));
}

// ---- Öğrenci notu (v2 bağlantı): koça giden not telefonda şifrelenir, sunucu açık metni görmez. ----
// not_anahtari = HMAC-SHA256(hafta anahtarı 16 bayt, "not")[:16]; AES-128-GCM, nonce 12 bayt,
// AAD = "<kod>|<hafta>|<tarih>"; c = base64url(nonce + şifreli metin + etiket). Masaüstü (Python) ile aynıdır.
function bayt64url(b) {
  let s = "";
  for (const x of b) s += String.fromCharCode(x);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export async function notAnahtari(aB64) {
  const hmac = await crypto.subtle.importKey("raw", b64urlBayt(aB64), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const ozet = new Uint8Array(await crypto.subtle.sign("HMAC", hmac, new TextEncoder().encode("not")));
  return crypto.subtle.importKey("raw", ozet.slice(0, 16), "AES-GCM", false, ["encrypt", "decrypt"]);
}

export async function notSifrele(aB64, kod, hafta, tarih, metin, nonce) {
  const iv = nonce || crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt(
    { name: "AES-GCM", iv, additionalData: new TextEncoder().encode(`${kod}|${hafta}|${tarih}`) },
    await notAnahtari(aB64), new TextEncoder().encode(metin)));
  const out = new Uint8Array(12 + ct.length);
  out.set(iv, 0);
  out.set(ct, 12);
  return bayt64url(out);
}

export async function notCoz(aB64, kod, hafta, tarih, c) {
  const ham = b64urlBayt(c);
  if (ham.length < 29) throw new Error("gecersiz not");
  const acik = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: ham.slice(0, 12), additionalData: new TextEncoder().encode(`${kod}|${hafta}|${tarih}`) },
    await notAnahtari(aB64), ham.slice(12));
  return new TextDecoder().decode(acik);
}

// Kırpılmış not 1-500 karakter mi.
export function notMetniGecerli(metin) {
  if (typeof metin !== "string") return false;
  const n = metin.trim().length;
  return n >= 1 && n <= 500;
}

// İstemci not kimliği: 16 rastgele bayt, 22 karakter base64url (yeniden gönderimde çift not olmasın diye).
export function yeniNotKimligi() {
  return bayt64url(crypto.getRandomValues(new Uint8Array(16)));
}

// Telefondaki notlar (h500_notlar, "<kod>|<tarih>" -> [...]): tarihi `bugun`den `gun` günden eski olanlar atılır
// (ortak kullanılan telefonda açık metin süresiz kalmasın; sunucu 60 günden eski notu zaten kabul etmez).
// Değişiklik yoksa null döner; bozuk anahtarlar da atılır.
export function eskiNotlariAyikla(depo, bugun, gun = 70) {
  const esik = gorevTarihi(bugun, -gun);
  let degisti = false;
  const sonuc = {};
  for (const [anahtar, deger] of Object.entries(depo || {})) {
    const tarih = anahtar.split("|")[1] || "";
    if (/^\d{4}-\d{2}-\d{2}$/.test(tarih) && tarih >= esik) sonuc[anahtar] = deger;
    else degisti = true;
  }
  return degisti ? sonuc : null;
}

// "Haftalarım" (h500_haftalar: [{yuk, h, k, eklenme}], en yeni başta). Liste telefona değil ÖĞRENCİYE göre: aynı telefonda
// birden çok öğrencinin bağlantısı açılmış olabilir (kardeş, koçun denemesi). Bir hafta, öğrenci kodu (k) + başlangıç
// (h) ile tanınır: farklı öğrencilerin aynı tarihte başlayan haftaları birbirinin yerine geçmez. Kodu bilinmeyen eski
// kayıtlar (k yok) yalnızca aynı bağlantı yeniden açılınca güncellenir.
export function haftaEkle(liste, yuk, h, k, eklenme, enCok = 26) {
  const kalan = (Array.isArray(liste) ? liste : []).filter((x) => x && x.yuk !== yuk && !(k && x.k === k && x.h === h));
  return [{ yuk, h, k, eklenme }, ...kalan].slice(0, enCok);
}

// ---- 3.79: gönderen cihaz (koç kaç ayrı telefon / bilgisayardan gönderildiğini görür) ----
// Sunucuya telefondaki rastgele kimliğin kendisi değil, öğrenci koduyla birlikte özeti gider: aynı telefondan açılan iki
// öğrencinin (kardeş) kayıtları birbirine bağlanamaz.
export async function cihazOzeti(kimlik, kod) {
  const ozet = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`cihaz|${kimlik}|${kod}`));
  return bayt64url(new Uint8Array(ozet).slice(0, 16));
}

// "t" telefon / tablet, "b" bilgisayar. iPad kendini Mac olarak tanıtır; dokunmatik olmasından anlaşılır.
export function cihazTuru(nav) {
  const ua = String((nav && nav.userAgent) || "");
  if (nav && nav.userAgentData && nav.userAgentData.mobile) return "t";
  if (/Android|iPhone|iPad|iPod|Mobi/i.test(ua)) return "t";
  return /Macintosh/.test(ua) && nav.maxTouchPoints > 1 ? "t" : "b";
}

// Açık haftanın öğrencisine (k) ait haftalar; hafta açık değilse (k yok) hepsi. Kodu bilinmeyen eski kayıtlar bir
// öğrencinin haftası açıkken gösterilmez (başka öğrencinin olabilir).
export function haftalarimSec(liste, k) {
  const gecerli = (Array.isArray(liste) ? liste : []).filter((x) => x && typeof x.yuk === "string" && typeof x.h === "string");
  return k ? gecerli.filter((x) => x.k === k) : gecerli;
}

// ---- Takma ad (h500_adlar: {öğrenci kodu: ad}): aynı telefonda birden çok öğrencinin programı açılıyorsa hangisinin kimin
// olduğu görünsün. Yalnız telefonda durur, sunucuya hiç gitmez. "" = kişi "Şimdi değil" dedi, bir daha sorulmaz.
export const AD_EN_COK = 24;

export function adTemizle(metin) {
  return Array.from(String(metin ?? "").replace(/\s+/g, " ").trim()).slice(0, AD_EN_COK).join("").trim();
}

// Bu telefonda son `gun` günde haftası olan öteki öğrencilerin kodları (listedeki sırayla, tekrarsız).
export function digerKodlar(liste, k, bugun, gun = 60) {
  const esik = gorevTarihi(bugun, -gun);
  return [...new Set(haftalarimSec(liste, null).filter((x) => x.k && x.k !== k && x.h >= esik).map((x) => x.k))];
}

// Haftaları öğrenciye göre ayırır: [{k, haftalar}], haftalar yeniden eskiye; kodu bilinmeyen eski kayıtlar (k: null) en sonda.
export function haftaGruplari(liste) {
  const gruplar = new Map();
  for (const w of liste) {
    const k = w.k || null;
    if (!gruplar.has(k)) gruplar.set(k, []);
    gruplar.get(k).push(w);
  }
  return [...gruplar].map(([k, haftalar]) => ({ k, haftalar: haftalar.sort((a, b) => b.h.localeCompare(a.h)) })).sort((a, b) => (a.k === null) - (b.k === null));
}

// Listede haftası kalmayan öğrencilerin adlarını atar; değişiklik yoksa null.
export function adlariAyikla(adlar, liste) {
  const kodlar = new Set(haftalarimSec(liste, null).map((x) => x.k));
  const kalan = Object.entries(adlar || {}).filter(([k]) => kodlar.has(k));
  return kalan.length === Object.keys(adlar || {}).length ? null : Object.fromEntries(kalan);
}

export function adKullaniliyor(adlar, k, ad) {
  const kucuk = (x) => String(x).toLocaleLowerCase("tr");
  return !!ad && Object.entries(adlar || {}).some(([b, x]) => b !== k && x && kucuk(x) === kucuk(ad));
}

// ---- 3.80: tek QR ile son haftalar. Her haftanın yükünde (L) öğrencinin şifreli hafta listesinin adresi durur; liste
// /api/program'dan haftalar gibi alınır: {v: 1, k: kod, H: [[hafta, i, anahtar], ...]}. Sunucu içeriği okuyamaz.
const KIMLIK = /^[A-Za-z0-9_-]{22}$/;
const kimlikMi = (x) => typeof x === "string" && KIMLIK.test(x);

export function listeAdresi(hafta) {
  const L = hafta && hafta.L;
  return Array.isArray(L) && kimlikMi(L[0]) && kimlikMi(L[1]) ? { i: L[0], a: L[1] } : null;
}

// Listeyi çözer; çözülemezse ya da başka bir öğrencininse null.
export async function haftaListesiCoz(anahtar, c, k) {
  try {
    const d = await jsonAc(await sifreCoz(anahtar, c));
    return d && d.v === 1 && d.k === k && Array.isArray(d.H) ? d.H : null;
  } catch { return null; }
}

// "Haftalarım"a listeden eksik haftaları ekler (yeni dizi; eklenecek yoksa null). Başlamamış hafta eklenmez: koç onu hâlâ
// hazırlıyor olabilir (kendi QR'ıyla açılırsa görünür). Yer yoksa telefondaki kayıtlar atılmaz.
export function listeBirlestir(liste, k, H, bugun, eklenme, enCok = 26) {
  const sonuc = (Array.isArray(liste) ? liste : []).filter(Boolean), once = sonuc.length;
  for (const s of H) {
    if (sonuc.length >= enCok) break;
    if (!Array.isArray(s) || !/^\d{4}-\d\d-\d\d$/.test(s[0]) || !kimlikMi(s[1]) || !kimlikMi(s[2]) || s[0] > bugun) continue;
    if (!sonuc.some((x) => x.k === k && x.h === s[0])) sonuc.push({ yuk: `2.${s[1]}.${s[2]}`, h: s[0], k, eklenme });
  }
  return sonuc.length > once ? sonuc : null;
}
