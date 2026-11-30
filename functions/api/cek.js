import {
  KOD_DESENI, tarihGecerli, gorevGecerli, simdi, yanit, govdeOku, eskileriSil,
} from "../_lib/kurallar.js";

const SINIR = 512 * 1024;
const EN_COK_KOD = 2000;
const EN_COK_ONAY = 5000;

export async function onRequestPost(context) {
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
  const sql =
    "INSERT INTO isaret (kod, gorev, tarih, tamam, onayli, zaman, degisme) VALUES (?, ?, ?, 0, ?, NULL, ?) " +
    "ON CONFLICT(kod, gorev) DO UPDATE SET onayli = excluded.onayli, degisme = excluded.degisme";
  for (const [k, gorev, d, onayli] of g.onaylar) {
    await env.DB.prepare(sql).bind(k, gorev, d, onayli, zaman).run();
  }

  const isaretler = [];
  for (const k of g.kodlar) {
    const { results } = await env.DB
      .prepare("SELECT gorev, tamam, zaman FROM isaret WHERE kod = ? AND (tamam = 1 OR zaman IS NOT NULL) ORDER BY gorev")
      .bind(k)
      .all();
    for (const r of results) isaretler.push([k, r.gorev, r.tamam, r.zaman]);
  }
  return yanit({ isaretler });
}
