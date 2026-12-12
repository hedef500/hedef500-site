// Kısa QR (3.53): öğrencinin haftalık programı ŞİFRELİ saklanır. Şifreyi çözecek anahtar yalnızca QR'deki bağlantının
// '#' kısmındadır (tarayıcı bunu sunucuya göndermez); sunucu içeriği okuyamaz, ad / okul / telefon almaz.
// POST {i, y, c}: i kayıt kimliği, y yazma belgesi (yalnızca SHA-256 özeti saklanır), c şifreli veri (base64url).
// GET ?i= → {c, zaman}. Kayıtlar son değişiklikten 60 gün sonra silinir.
import { KOD_DESENI, dolu, iptalMi, yenilendi, simdi, yanit, govdeOku, guvenli } from "../_lib/kurallar.js";

const SINIR = 26000;
const VERI_SINIRI = 24000;
const VERI_DESENI = /^[A-Za-z0-9_-]+$/;
const SAKLAMA_MS = 60 * 86400 * 1000;

async function ozet(metin) {
  const b = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(metin)));
  return Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
}

async function eskileriSil(env, now) {
  const sinir = new Date(now.getTime() - SAKLAMA_MS).toISOString();
  await env.DB
    .prepare("DELETE FROM program WHERE rowid IN (SELECT rowid FROM program WHERE degisme < ? LIMIT 200)")
    .bind(sinir)
    .run();
}

function gecerli(g) {
  if (!g || typeof g !== "object") return null;
  const { i, y, c } = g;
  if (typeof i !== "string" || !KOD_DESENI.test(i)) return null;
  if (typeof y !== "string" || !KOD_DESENI.test(y)) return null;
  if (typeof c !== "string" || !c || c.length > VERI_SINIRI || !VERI_DESENI.test(c)) return null;
  return { i, y, c };
}

export const onRequestPost = guvenli(async (context) => {
  const { request, env } = context;
  const now = simdi(env);
  await eskileriSil(env, now);
  const oku = await govdeOku(request, SINIR);
  if (oku.yanit) return oku.yanit;
  const g = gecerli(oku.govde);
  if (!g) return yanit({ hata: "gecersiz" }, 400);
  if (await iptalMi(env, g.i)) return yenilendi();
  const zaman = now.toISOString();
  if ((await dolu(env)) && !(await env.DB.prepare("SELECT 1 AS v FROM program WHERE i = ?").bind(g.i).first())) {
    return yanit({ hata: "dolu" }, 503);
  }
  // Tek ifade: kayıt yoksa oluşur; varsa yalnızca aynı yazma belgesiyle değişir.
  const sonuc = await env.DB
    .prepare(
      "INSERT INTO program (i, yazma, veri, degisme) VALUES (?, ?, ?, ?) " +
      "ON CONFLICT(i) DO UPDATE SET veri = excluded.veri, degisme = excluded.degisme " +
      "WHERE program.yazma = excluded.yazma"
    )
    .bind(g.i, await ozet(g.y), g.c, zaman)
    .run();
  if (sonuc.meta.changes === 0) return yanit({ hata: "yetki" }, 403);
  return yanit({ ok: true, zaman });
});

export const onRequestGet = guvenli(async (context) => {
  const { request, env } = context;
  const now = simdi(env);
  await eskileriSil(env, now);
  const i = new URL(request.url).searchParams.get("i");
  if (typeof i !== "string" || !KOD_DESENI.test(i)) return yanit({ hata: "gecersiz" }, 400);
  const s = await env.DB.prepare("SELECT veri, degisme FROM program WHERE i = ?").bind(i).first();
  if (!s) return (await iptalMi(env, i)) ? yenilendi() : yanit({ hata: "yok" }, 404);
  return yanit({ c: s.veri, zaman: s.degisme });
});
