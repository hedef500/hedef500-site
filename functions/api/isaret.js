import {
  KOD_DESENI, isaretGecerli, ileriGunMu, simdi, yanit, govdeOku, eskileriSil, guvenli,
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

  const zaman = now.toISOString();
  // Tek ifade: onaylı satıra yazış yarışsa bile engellenir; mevcut satırın tarihi korunur.
  const sonuc = await env.DB
    .prepare(
      "INSERT INTO isaret (kod, gorev, tarih, tamam, onayli, zaman, degisme, adet) VALUES (?, ?, ?, ?, 0, ?, ?, ?) " +
      "ON CONFLICT(kod, gorev) DO UPDATE SET tamam = excluded.tamam, zaman = excluded.zaman, " +
      "degisme = excluded.degisme, adet = excluded.adet WHERE isaret.onayli = 0"
    )
    .bind(is.k, is.g, is.d, is.t, zaman, zaman, is.a)
    .run();
  if (sonuc.meta.changes === 0) return yanit({ hata: "onayli" }, 409);
  return yanit({ ok: true, zaman });
});

export const onRequestGet = guvenli(async (context) => {
  const { request, env } = context;
  const now = simdi(env);
  await eskileriSil(env, now);

  const k = new URL(request.url).searchParams.get("k");
  if (typeof k !== "string" || !KOD_DESENI.test(k)) return yanit({ hata: "gecersiz" }, 400);
  const { results } = await env.DB
    .prepare("SELECT gorev, tamam, onayli, zaman, adet FROM isaret WHERE kod = ? ORDER BY gorev")
    .bind(k)
    .all();
  return yanit({ isaretler: results.map((r) => [r.gorev, r.tamam, r.onayli, r.zaman, r.adet]) });
});
