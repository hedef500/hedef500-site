import {
  KOD_DESENI, tarihGecerli, gorevGecerli, simdi, yanit, govdeOku, eskileriSil, guvenli,
} from "../_lib/kurallar.js";

const SINIR = 512 * 1024;
const EN_COK_KOD = 2000;
const EN_COK_ONAY = 5000;

export const onRequestPost = guvenli(async (context) => {
  const { request, env } = context;
  const now = simdi(env);
  await eskileriSil(env, now);

  const oku = await govdeOku(request, SINIR);
  if (oku.yanit) return oku.yanit;
  const g = oku.govde;
  if (!g || typeof g !== "object" || !Array.isArray(g.kodlar) || !Array.isArray(g.onaylar)) {
    return yanit({ hata: "gecersiz" }, 400);
  }
  if (g.kodlar.length > EN_COK_KOD || g.onaylar.length > EN_COK_ONAY) {
    return yanit({ hata: "gecersiz" }, 400);
  }
  for (const k of g.kodlar) {
    if (typeof k !== "string" || !KOD_DESENI.test(k)) return yanit({ hata: "gecersiz" }, 400);
  }
  for (const o of g.onaylar) {
    if (!Array.isArray(o) || o.length !== 4) return yanit({ hata: "gecersiz" }, 400);
    const [k, gorev, d, onayli] = o;
    if (typeof k !== "string" || !KOD_DESENI.test(k) || !gorevGecerli(gorev) ||
        !tarihGecerli(d) || (onayli !== 0 && onayli !== 1)) {
      return yanit({ hata: "gecersiz" }, 400);
    }
  }

  const zaman = now.toISOString();
  // Sabit sayıda sorgu: tüm onaylar tek ifadede, tüm kodlar tek okumada.
  if (g.onaylar.length > 0) {
    await env.DB
      .prepare(
        "INSERT INTO isaret (kod, gorev, tarih, tamam, onayli, zaman, degisme) " +
        "SELECT json_extract(value, '$[0]'), json_extract(value, '$[1]'), json_extract(value, '$[2]'), 0, " +
        "json_extract(value, '$[3]'), NULL, ? FROM json_each(?) WHERE true " +
        "ON CONFLICT(kod, gorev) DO UPDATE SET onayli = excluded.onayli, degisme = excluded.degisme"
      )
      .bind(zaman, JSON.stringify(g.onaylar))
      .run();
  }

  const isaretler = [];
  if (g.kodlar.length > 0) {
    const { results } = await env.DB
      .prepare(
        "SELECT kod, gorev, tamam, zaman, adet FROM isaret " +
        "WHERE kod IN (SELECT value FROM json_each(?)) AND (tamam = 1 OR zaman IS NOT NULL) ORDER BY kod, gorev"
      )
      .bind(JSON.stringify(g.kodlar))
      .all();
    for (const r of results) isaretler.push([r.kod, r.gorev, r.tamam, r.zaman, r.adet]);
  }
  return yanit({ isaretler });
});
