import {
  KOD_DESENI, notGecerli, bugunTR, dolu, iptalMi, yenilendi, cihazYaz, simdi, yanit, govdeOku, eskileriSil, guvenli,
} from "../_lib/kurallar.js";

const SINIR = 8192;
const GUNLUK_EN_COK = 30;
const TR_KAYMA_MS = 3 * 3600 * 1000;

export const onRequestPost = guvenli(async (context) => {
  const { request, env } = context;
  const now = simdi(env);
  await eskileriSil(env, now);

  const oku = await govdeOku(request, SINIR);
  if (oku.yanit) return oku.yanit;
  const nt = notGecerli(oku.govde, now);
  if (!nt) return yanit({ hata: "gecersiz" }, 400);

  if (await iptalMi(env, nt.k)) return yenilendi();

  // Yeniden gönderim (bağlantı koptuysa): aynı (kod, n) ilk kaydın kimliğini döndürür, yeni satır açmaz.
  const mevcut = await env.DB
    .prepare("SELECT id, zaman FROM notlar WHERE kod = ? AND n = ?")
    .bind(nt.k, nt.n)
    .first();
  if (mevcut) return yanit({ id: mevcut.id, zaman: mevcut.zaman });

  // Türkiye gününün sınırları (UTC+3) ISO olarak.
  const baslangic = new Date(Date.parse(bugunTR(now) + "T00:00:00Z") - TR_KAYMA_MS);
  const bitis = new Date(baslangic.getTime() + 86400 * 1000);
  const say = await env.DB
    .prepare("SELECT COUNT(*) AS n FROM notlar WHERE kod = ? AND zaman >= ? AND zaman < ?")
    .bind(nt.k, baslangic.toISOString(), bitis.toISOString())
    .first();
  if (say.n >= GUNLUK_EN_COK) return yanit({ hata: "cok" }, 429);
  if (await dolu(env)) return yanit({ hata: "dolu" }, 503);

  const zaman = now.toISOString();
  await env.DB
    .prepare(
      "INSERT INTO notlar (kod, n, hafta, tarih, c, zaman, iletildi) VALUES (?, ?, ?, ?, ?, ?, 0) " +
      "ON CONFLICT(kod, n) DO NOTHING"
    )
    .bind(nt.k, nt.n, nt.h, nt.d, nt.c, zaman)
    .run();
  await cihazYaz(env, nt.k, oku.govde, now);
  const kayit = await env.DB
    .prepare("SELECT id, zaman FROM notlar WHERE kod = ? AND n = ?")
    .bind(nt.k, nt.n)
    .first();
  return yanit({ id: kayit.id, zaman: kayit.zaman });
});

export const onRequestGet = guvenli(async (context) => {
  const { request, env } = context;
  const now = simdi(env);
  await eskileriSil(env, now);

  const k = new URL(request.url).searchParams.get("k");
  if (typeof k !== "string" || !KOD_DESENI.test(k)) return yanit({ hata: "gecersiz" }, 400);
  if (await iptalMi(env, k)) return yenilendi();
  const { results } = await env.DB
    .prepare("SELECT id, tarih, zaman, okundu FROM notlar WHERE kod = ? ORDER BY id")
    .bind(k)
    .all();
  return yanit({ notlar: results.map((r) => [r.id, r.tarih, r.zaman, r.okundu]) });
});
