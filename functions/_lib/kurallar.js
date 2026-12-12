// Saf kurallar ve ortak yardımcılar. Sunucu yalnızca anonim işaret tutar:
// (rastgele kod, görev no, görev tarihi, yapıldı, onaylı, sunucu zamanı, çözülen soru sayısı).

export const KOD_DESENI = /^[A-Za-z0-9_-]{22}$/;
const TARIH_DESENI = /^\d{4}-\d{2}-\d{2}$/;
const TR_KAYMA_MS = 3 * 3600 * 1000; // Türkiye saati sabit UTC+3
const SAKLAMA_MS = 60 * 86400 * 1000;
const NOT_ICERIK_MS = 30 * 86400 * 1000;
// 3.78 kayıt sınırları: öğrenci başına herhangi 7 günde en çok bu kadar YENİ işaret satırı (gerçek en yoğun hafta 53 görev);
// görev tarihi en çok 90 gün eski; veritabanı bu boyutu geçince yeni kayıt açılmaz (14 günlük yedek diski doldurmasın).
export const HAFTALIK_EN_COK = 300;
const EN_ESKI_GUN = 90;
const EN_COK_BAYT = 500 * 1024 * 1024;
const IPTAL_SAKLAMA_MS = 120 * 86400 * 1000; // görev tarihi en çok 90 gün eski olabilir; sonrasında eski bağlantı zaten işlemez
const EN_COK_CIHAZ = 20;                     // kod başına sayılan en çok cihaz
export const CIHAZ_PENCERE_MS = 7 * 86400 * 1000;

export function bugunTR(now) {
  return new Date(now.getTime() + TR_KAYMA_MS).toISOString().slice(0, 10);
}

export function tarihGecerli(d) {
  if (typeof d !== "string" || !TARIH_DESENI.test(d)) return false;
  const t = new Date(d + "T00:00:00Z");
  return !Number.isNaN(t.getTime()) && t.toISOString().slice(0, 10) === d;
}

export function gorevGecerli(g) {
  return Number.isSafeInteger(g) && g > 0;
}

export function isaretGecerli(govde) {
  if (!govde || typeof govde !== "object" || Array.isArray(govde)) return null;
  const { k, g, d, t, a } = govde;
  if (typeof k !== "string" || !KOD_DESENI.test(k)) return null;
  if (!gorevGecerli(g) || !tarihGecerli(d)) return null;
  if (t !== 0 && t !== 1) return null;
  // a: isteğe bağlı çözülen soru sayısı (tam sayı 0-999); yoksa ya da null ise null.
  // Yalnız işaretliyken (t=1) saklanır; t=0 adedi siler.
  if (a !== undefined && a !== null && !(typeof a === "number" && Number.isInteger(a) && a >= 0 && a <= 999)) return null;
  // 3.78: 0 soru da gönderilir; görev tamamlanmış sayılmaz, kararı koç verir.
  return { k, g, d, t, a: t === 1 && typeof a === "number" ? a : null };
}

export function ileriGunMu(d, now) {
  return d > bugunTR(now);
}

export function cokEskiMi(d, now) {
  return (Date.parse(bugunTR(now) + "T00:00:00Z") - Date.parse(d + "T00:00:00Z")) / 86400000 > EN_ESKI_GUN;
}

// Koç kararı (isaret.onayli): 0 yok, 1 onaylı, 2 reddedildi, 3 yapılmadı.
export function kararGecerli(o) {
  return o === 0 || o === 1 || o === 2 || o === 3;
}

// Veritabanının kullanılan boyutu sınırı geçti mi (silinen kayıtların boş sayfaları sayılmaz)?
export async function dolu(env) {
  const s = await env.DB
    .prepare(
      "SELECT ((SELECT page_count FROM pragma_page_count) - (SELECT freelist_count FROM pragma_freelist_count)) * " +
      "(SELECT page_size FROM pragma_page_size) AS bayt"
    )
    .first();
  return s.bayt > (env.EN_COK_BAYT || EN_COK_BAYT);
}

// Yeni işaret satırı açılabilir mi? null ya da hata yanıtı. Var olan satırın değişmesi sınıra girmez.
export async function yeniIsaretDenetle(env, kod, gorev, tarih) {
  const var_ = await env.DB.prepare("SELECT 1 AS v FROM isaret WHERE kod = ? AND gorev = ?").bind(kod, gorev).first();
  if (var_) return null;
  const say = await env.DB
    .prepare("SELECT COUNT(*) AS n FROM isaret WHERE kod = ? AND tarih BETWEEN date(?, '-3 days') AND date(?, '+3 days')")
    .bind(kod, tarih, tarih)
    .first();
  if (say.n >= HAFTALIK_EN_COK) return yanit({ hata: "cok" }, 429);
  return (await dolu(env)) ? yanit({ hata: "dolu" }, 503) : null;
}

// 3.79: koç bu kodu (ya da program kaydını) yenileyip kapattı mı?
export async function iptalMi(env, kod) {
  return (await env.DB.prepare("SELECT 1 AS v FROM iptal WHERE kod = ?").bind(kod).first()) !== null;
}

export function yenilendi() {
  return yanit({ hata: "yenilendi" }, 410);
}

// 3.79: işaret / not gönderen cihazı sayar (gövdedeki isteğe bağlı cihaz + tur). Bozuk ya da eksikse yok sayılır; gönderimi
// hiçbir zaman engellemez.
export async function cihazYaz(env, kod, govde, now) {
  const { cihaz, tur } = govde;
  if (typeof cihaz !== "string" || !KOD_DESENI.test(cihaz) || (tur !== "t" && tur !== "b")) return;
  const zaman = now.toISOString();
  const sonuc = await env.DB
    .prepare("UPDATE cihaz SET son = ?, tur = ? WHERE kod = ? AND c = ?").bind(zaman, tur, kod, cihaz).run();
  if (sonuc.meta.changes > 0 || (await dolu(env))) return;
  await env.DB
    .prepare(
      "INSERT INTO cihaz (kod, c, tur, son) SELECT ?, ?, ?, ? WHERE (SELECT COUNT(*) FROM cihaz WHERE kod = ?) < ? " +
      "ON CONFLICT(kod, c) DO NOTHING"
    )
    .bind(kod, cihaz, tur, zaman, kod, EN_COK_CIHAZ)
    .run();
}

// Sabit "şimdi" (SIMDI) yalnızca test ortamında (TEST_MODU === "1") kullanılır; canlıda yok sayılır.
export function simdi(env) {
  if (env && env.TEST_MODU === "1" && env.SIMDI) {
    const t = new Date(env.SIMDI);
    if (!Number.isNaN(t.getTime())) return t;
  }
  return new Date();
}

export function yanit(nesne, durum = 200) {
  return new Response(JSON.stringify(nesne), {
    status: durum,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });
}

// Gövdeyi metin olarak okur, uzunluğu ayrıştırmadan önce denetler.
// Dönüş: {govde} | {yanit} (hata yanıtı)
export async function govdeOku(request, sinir) {
  const bildirilen = Number(request.headers.get("content-length"));
  if (Number.isFinite(bildirilen) && bildirilen > sinir) return { yanit: yanit({ hata: "buyuk" }, 413) };
  const metin = await request.text();
  if (new TextEncoder().encode(metin).length > sinir) return { yanit: yanit({ hata: "buyuk" }, 413) };
  try {
    return { govde: JSON.parse(metin) };
  } catch {
    return { yanit: yanit({ hata: "gecersiz" }, 400) };
  }
}

// Her istekte eski satırları (60 gün) en fazla 200 adet siler.
// Notlar: iletilmemiş içerik 30 günde (c = NULL), not satırı 60 günde silinir; her ifade en çok 200 satır.
export async function eskileriSil(env, now) {
  const sinir = new Date(now.getTime() - SAKLAMA_MS).toISOString();
  const icerikSiniri = new Date(now.getTime() - NOT_ICERIK_MS).toISOString();
  await env.DB
    .prepare("DELETE FROM isaret WHERE rowid IN (SELECT rowid FROM isaret WHERE degisme < ? LIMIT 200)")
    .bind(sinir)
    .run();
  await env.DB
    .prepare("UPDATE notlar SET c = NULL WHERE id IN (SELECT id FROM notlar WHERE c IS NOT NULL AND zaman < ? LIMIT 200)")
    .bind(icerikSiniri)
    .run();
  await env.DB
    .prepare("DELETE FROM notlar WHERE id IN (SELECT id FROM notlar WHERE zaman < ? LIMIT 200)")
    .bind(sinir)
    .run();
  // Koç kaydı: zaman = sahibin son eşitlemesi (cek.js); 60 gün eşitlenmeyen kayıt silinir.
  await env.DB
    .prepare("DELETE FROM koc WHERE rowid IN (SELECT rowid FROM koc WHERE zaman < ? LIMIT 200)")
    .bind(sinir)
    .run();
  await env.DB
    .prepare("DELETE FROM cihaz WHERE rowid IN (SELECT rowid FROM cihaz WHERE son < ? LIMIT 200)")
    .bind(sinir)
    .run();
  await env.DB
    .prepare("DELETE FROM iptal WHERE rowid IN (SELECT rowid FROM iptal WHERE zaman < ? LIMIT 200)")
    .bind(new Date(now.getTime() - IPTAL_SAKLAMA_MS).toISOString())
    .run();
}

// Beklenmeyen D1/çalışma zamanı hatalarında günlük tutmadan JSON 500 döner.
export function guvenli(isleyici) {
  return async (context) => {
    try {
      return await isleyici(context);
    } catch {
      return yanit({ hata: "sunucu" }, 500);
    }
  };
}

// Koç yetkisi: t (22 karakter) sunucuda yalnız SHA-256 özeti olarak saklanır.
export const YETKI_DESENI = /^[A-Za-z0-9_-]{22}$/;

export async function yetkiOzeti(t) {
  const ozet = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(t));
  return [...new Uint8Array(ozet)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

// Öğrenci notu: {k, n, h, d, c} (kod, istemci not kimliği, hafta, tarih, şifreli içerik).
// Geçersiz, ileri gün ya da aralık dışı ise null. İçerik şifreli (base64url, en çok 4096 karakter).
const NOT_ICERIK_DESENI = /^[A-Za-z0-9_-]{1,4096}$/;
const GUN_MS = 86400 * 1000;

export function notGecerli(govde, now) {
  if (!govde || typeof govde !== "object" || Array.isArray(govde)) return null;
  const { k, n, h, d, c } = govde;
  if (typeof k !== "string" || !KOD_DESENI.test(k)) return null;
  if (typeof n !== "string" || !KOD_DESENI.test(n)) return null;
  if (!tarihGecerli(h) || !tarihGecerli(d)) return null;
  if (typeof c !== "string" || !NOT_ICERIK_DESENI.test(c)) return null;
  const gun = (x) => Date.parse(x + "T00:00:00Z");
  const fark = (gun(d) - gun(h)) / GUN_MS;
  if (fark < 0 || fark > 6) return null; // tarih ∈ [hafta, hafta+6]
  if (ileriGunMu(d, now)) return null;
  if ((gun(bugunTR(now)) - gun(d)) / GUN_MS > 60) return null;
  return { k, n, h, d, c };
}
