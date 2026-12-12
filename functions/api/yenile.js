// 3.79: koç öğrencinin QR bağlantısını yeniler. Eski kod ve o kodla yüklenmiş haftalar kapatılır (iptal), verileri silinir;
// eski QR'ı açan 410 "yenilendi" alır. Yeni kodu program üretir, sunucu bilmez.
// POST {k, t, programlar: [[i, y], ...]}: k eski öğrenci kodu, t koç yetkisi, i / y program kaydı ve yazma belgesi.
// Yinelenebilir: kod zaten kapalıysa yetki aranmadan 200 döner (yanıt yolda kaybolduysa program yeniden dener).
import {
  KOD_DESENI, YETKI_DESENI, iptalMi, dolu, simdi, yanit, govdeOku, eskileriSil, guvenli, yetkiOzeti,
} from "../_lib/kurallar.js";

const SINIR = 32 * 1024;
const EN_COK_PROGRAM = 200;

function gecerli(g) {
  if (!g || typeof g !== "object" || Array.isArray(g)) return null;
  const { k, t, programlar } = g;
  if (typeof k !== "string" || !KOD_DESENI.test(k) || typeof t !== "string" || !YETKI_DESENI.test(t)) return null;
  if (!Array.isArray(programlar) || programlar.length > EN_COK_PROGRAM) return null;
  const uygun = (p) => Array.isArray(p) && p.length === 2 && p.every((x) => typeof x === "string" && KOD_DESENI.test(x));
  return programlar.every(uygun) ? { k, t, programlar } : null;
}

export const onRequestPost = guvenli(async (context) => {
  const { request, env } = context;
  const now = simdi(env);
  await eskileriSil(env, now);
  const oku = await govdeOku(request, SINIR);
  if (oku.yanit) return oku.yanit;
  const g = gecerli(oku.govde);
  if (!g) return yanit({ hata: "gecersiz" }, 400);

  if (!(await iptalMi(env, g.k))) {
    // Hiç eşitlenmemiş kod da kapatılabilir; başka bir programa kayıtlı kod kapatılamaz.
    const kayit = await env.DB.prepare("SELECT yetki FROM koc WHERE kod = ?").bind(g.k).first();
    if (kayit && kayit.yetki !== (await yetkiOzeti(g.t))) return yanit({ hata: "yetki" }, 403);
    if (!kayit && (await dolu(env))) return yanit({ hata: "dolu" }, 503);
  }

  const zaman = now.toISOString();
  const kapat = (kod) => env.DB
    .prepare("INSERT INTO iptal (kod, zaman) VALUES (?, ?) ON CONFLICT(kod) DO NOTHING").bind(kod, zaman).run();
  // Önce kapatılır (yeni yazış engellensin), sonra silinir.
  await kapat(g.k);
  for (const [i, y] of g.programlar) {
    const p = await env.DB.prepare("SELECT yazma FROM program WHERE i = ?").bind(i).first();
    if (!p || p.yazma !== (await yetkiOzeti(y))) continue; // kayıt yok (404 zaten) ya da başkasının kaydı
    await kapat(i);
    await env.DB.prepare("DELETE FROM program WHERE i = ?").bind(i).run();
  }
  for (const tablo of ["isaret", "notlar", "cihaz", "koc"]) {
    await env.DB.prepare(`DELETE FROM ${tablo} WHERE kod = ?`).bind(g.k).run();
  }
  return yanit({ ok: true });
});
