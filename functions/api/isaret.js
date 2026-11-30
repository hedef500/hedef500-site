import {
  KOD_DESENI, isaretGecerli, ileriGunMu, simdi, yanit, govdeOku, eskileriSil,
} from "../_lib/kurallar.js";

const SINIR = 1024;

export async function onRequestPost(context) {
  const { request, env } = context;
  const now = simdi(env);
  await eskileriSil(env, now);

  const oku = await govdeOku(request, SINIR);
  if (oku.yanit) return oku.yanit;
  const is = isaretGecerli(oku.govde);
  if (!is) return yanit({ hata: "gecersiz" }, 400);
  if (ileriGunMu(is.d, now)) return yanit({ hata: "ileri" }, 403);

  const var_ = await env.DB
    .prepare("SELECT onayli FROM isaret WHERE kod = ? AND gorev = ?")
    .bind(is.k, is.g)
    .first();
  if (var_ && var_.onayli === 1) return yanit({ hata: "onayli" }, 409);

  const zaman = now.toISOString();
  await env.DB
    .prepare(
      "INSERT INTO isaret (kod, gorev, tarih, tamam, onayli, zaman, degisme) VALUES (?, ?, ?, ?, 0, ?, ?) " +
      "ON CONFLICT(kod, gorev) DO UPDATE SET tarih = excluded.tarih, tamam = excluded.tamam, " +
      "zaman = excluded.zaman, degisme = excluded.degisme"
    )
    .bind(is.k, is.g, is.d, is.t, zaman, zaman)
    .run();
  return yanit({ ok: true, zaman });
}

export async function onRequestGet(context) {
  const { request, env } = context;
  const now = simdi(env);
  await eskileriSil(env, now);

  const k = new URL(request.url).searchParams.get("k");
  if (typeof k !== "string" || !KOD_DESENI.test(k)) return yanit({ hata: "gecersiz" }, 400);
  const { results } = await env.DB
    .prepare("SELECT gorev, tamam, onayli, zaman FROM isaret WHERE kod = ? ORDER BY gorev")
    .bind(k)
    .all();
  return yanit({ isaretler: results.map((r) => [r.gorev, r.tamam, r.onayli, r.zaman]) });
}
