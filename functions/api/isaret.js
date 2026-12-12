import {
  KOD_DESENI, isaretGecerli, ileriGunMu, cokEskiMi, yeniIsaretDenetle, iptalMi, yenilendi, cihazYaz, simdi, yanit, govdeOku, eskileriSil, guvenli,
} from "../_lib/kurallar.js";

const SINIR = 1024;

export const onRequestPost = guvenli(async (context) => {
  const { request, env } = context;
  const now = simdi(env);
  await eskileriSil(env, now);

  const oku = await govdeOku(request, SINIR);
  if (oku.yanit) return oku.yanit;
  const is = isaretGecerli(oku.govde);
  if (!is) return yanit({ hata: "gecersiz" }, 400);
  if (ileriGunMu(is.d, now)) return yanit({ hata: "ileri" }, 403);
  if (cokEskiMi(is.d, now)) return yanit({ hata: "gecersiz" }, 400);
  if (await iptalMi(env, is.k)) return yenilendi();
  const engel = await yeniIsaretDenetle(env, is.k, is.g, is.d);
  if (engel) return engel;

  const zaman = now.toISOString();
  // Tek ifade: onaylı satıra yazış yarışsa bile engellenir; mevcut satırın tarihi korunur.
  // 3.78: koçun reddettiği (2) ya da yapılmadı saydığı (3) görev yeniden gönderilince karar kalkar (koç yeniden bakar).
  const sonuc = await env.DB
    .prepare(
      "INSERT INTO isaret (kod, gorev, tarih, tamam, onayli, zaman, degisme, adet) VALUES (?, ?, ?, ?, 0, ?, ?, ?) " +
      "ON CONFLICT(kod, gorev) DO UPDATE SET tamam = excluded.tamam, zaman = excluded.zaman, " +
      "degisme = excluded.degisme, adet = excluded.adet, " +
      "onayli = CASE WHEN excluded.tamam = 1 THEN 0 ELSE isaret.onayli END WHERE isaret.onayli <> 1"
    )
    .bind(is.k, is.g, is.d, is.t, zaman, zaman, is.a)
    .run();
  if (sonuc.meta.changes === 0) return yanit({ hata: "onayli" }, 409);
  await cihazYaz(env, is.k, oku.govde, now);
  return yanit({ ok: true, zaman });
});

export const onRequestGet = guvenli(async (context) => {
  const { request, env } = context;
  const now = simdi(env);
  await eskileriSil(env, now);

  const k = new URL(request.url).searchParams.get("k");
  if (typeof k !== "string" || !KOD_DESENI.test(k)) return yanit({ hata: "gecersiz" }, 400);
  if (await iptalMi(env, k)) return yenilendi();
  const { results } = await env.DB
    .prepare("SELECT gorev, tamam, onayli, zaman, adet FROM isaret WHERE kod = ? ORDER BY gorev")
    .bind(k)
    .all();
  return yanit({ isaretler: results.map((r) => [r.gorev, r.tamam, r.onayli, r.zaman, r.adet]) });
});
