import {
  KOD_DESENI, YETKI_DESENI, tarihGecerli, gorevGecerli, kararGecerli, dolu, CIHAZ_PENCERE_MS, simdi, yanit, govdeOku, eskileriSil, guvenli, yetkiOzeti,
} from "../_lib/kurallar.js";

const SINIR = 512 * 1024;
const EN_COK_KOD = 2000;
const EN_COK_ONAY = 5000;
const EN_COK_KIMLIK = 500;

function onaylarGecerli(onaylar) {
  for (const o of onaylar) {
    if (!Array.isArray(o) || o.length !== 4) return false;
    const [k, gorev, d, onayli] = o;
    if (typeof k !== "string" || !KOD_DESENI.test(k) || !gorevGecerli(gorev) ||
        !tarihGecerli(d) || !kararGecerli(onayli)) {
      return false;
    }
  }
  return true;
}

function kimliklerGecerli(a) {
  return Array.isArray(a) && a.length <= EN_COK_KIMLIK && a.every((x) => Number.isSafeInteger(x) && x > 0);
}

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
  // Yeni biçim (3.56+): kodlar = [[kod, t], ...] ya da oku alanı var. Eski biçim: kodlar = [kod, ...].
  const yeniBicim = (g.kodlar.length > 0 && Array.isArray(g.kodlar[0])) || "oku" in g;
  if (!onaylarGecerli(g.onaylar)) return yanit({ hata: "gecersiz" }, 400);
  if (yeniBicim) return yeniDal(env, now, g);
  for (const k of g.kodlar) {
    if (typeof k !== "string" || !KOD_DESENI.test(k)) return yanit({ hata: "gecersiz" }, 400);
  }
  return eskiDal(env, now, g);
});

// 3.78: veritabanı sınırındayken (dolu) yeni koç kaydı ya da yeni işaret satırı açacak istek 503 alır; program sonra
// yeniden dener. Yalnız var olan kayıtları okuyan / değiştiren istekler sürer.
async function yeniSatirGerekir(env, kodlar, onaylar) {
  const eksik = async (sql, liste) => liste.length > 0 &&
    (await env.DB.prepare(sql).bind(JSON.stringify(liste)).first()).n > 0;
  return (await eksik("SELECT COUNT(*) AS n FROM json_each(?) WHERE value NOT IN (SELECT kod FROM koc)", kodlar)) ||
    (await eksik(
      "SELECT COUNT(*) AS n FROM json_each(?) j WHERE NOT EXISTS (SELECT 1 FROM isaret i " +
      "WHERE i.kod = json_extract(j.value, '$[0]') AND i.gorev = json_extract(j.value, '$[1]'))", onaylar));
}

// koc: true ise koc tablosunda kaydı olan kodlar sorguda süzülür (eski biçim; ek sorgu gerektirmez).
async function isaretleriOku(env, kodlar, kocSuz) {
  const isaretler = [];
  if (kodlar.length > 0) {
    const { results } = await env.DB
      .prepare(
        "SELECT kod, gorev, tamam, zaman, adet FROM isaret " +
        "WHERE kod IN (SELECT value FROM json_each(?)) AND (tamam = 1 OR zaman IS NOT NULL) " +
        (kocSuz ? "AND kod NOT IN (SELECT kod FROM koc) " : "") + "ORDER BY kod, gorev"
      )
      .bind(JSON.stringify(kodlar))
      .all();
    for (const r of results) isaretler.push([r.kod, r.gorev, r.tamam, r.zaman, r.adet]);
  }
  return isaretler;
}

async function onaylariYaz(env, zaman, onaylar, kocSuz) {
  // Sabit sayıda sorgu: tüm onaylar tek ifadede.
  if (onaylar.length === 0) return;
  await env.DB
    .prepare(
      "INSERT INTO isaret (kod, gorev, tarih, tamam, onayli, zaman, degisme) " +
      "SELECT json_extract(value, '$[0]'), json_extract(value, '$[1]'), json_extract(value, '$[2]'), 0, " +
      "json_extract(value, '$[3]'), NULL, ? FROM json_each(?) " +
      (kocSuz ? "WHERE json_extract(value, '$[0]') NOT IN (SELECT kod FROM koc) " : "WHERE true ") +
      "ON CONFLICT(kod, gorev) DO UPDATE SET onayli = excluded.onayli, degisme = excluded.degisme"
    )
    .bind(zaman, JSON.stringify(onaylar))
    .run();
}

// Eski Hedef500 (3.52-3.55): yalnız koc tablosunda kaydı OLMAYAN kodlar bugünkü gibi işlenir.
async function eskiDal(env, now, g) {
  if (g.onaylar.length > 0 && (await dolu(env)) && (await yeniSatirGerekir(env, [], g.onaylar))) {
    return yanit({ hata: "dolu" }, 503);
  }
  await onaylariYaz(env, now.toISOString(), g.onaylar, true);
  return yanit({ isaretler: await isaretleriOku(env, g.kodlar, true) });
}

async function yeniDal(env, now, g) {
  if (g.oku !== undefined && g.oku !== 0 && g.oku !== 1 && g.oku !== 2) return yanit({ hata: "gecersiz" }, 400);
  if (g.alinan !== undefined && !kimliklerGecerli(g.alinan)) return yanit({ hata: "gecersiz" }, 400);
  if (g.okunan !== undefined && !kimliklerGecerli(g.okunan)) return yanit({ hata: "gecersiz" }, 400);
  const istenen = new Map(); // kod -> t (aynı kod yinelenirse ilki)
  for (const e of g.kodlar) {
    if (!Array.isArray(e) || e.length !== 2) return yanit({ hata: "gecersiz" }, 400);
    const [k, t] = e;
    if (typeof k !== "string" || !KOD_DESENI.test(k) || typeof t !== "string" || !YETKI_DESENI.test(t)) {
      return yanit({ hata: "gecersiz" }, 400);
    }
    if (!istenen.has(k)) istenen.set(k, await yetkiOzeti(t));
  }

  // 3.79: koçun yenileyip kapattığı kodlar (eski yedeği geri yüklenmiş program) işlenmez, yalnız bildirilir.
  const yenilenen = [];
  if (istenen.size > 0) {
    const { results } = await env.DB
      .prepare("SELECT kod FROM iptal WHERE kod IN (SELECT value FROM json_each(?))")
      .bind(JSON.stringify([...istenen.keys()]))
      .all();
    for (const r of results) { yenilenen.push(r.kod); istenen.delete(r.kod); }
  }

  if ((await dolu(env)) && (await yeniSatirGerekir(env, [...istenen.keys()], g.oku === 2 ? [] : g.onaylar.filter((o) => istenen.has(o[0]))))) {
    return yanit({ hata: "dolu" }, 503);
  }

  const zaman = now.toISOString();
  const yetkiler = [...istenen];
  const yetkili = new Set();
  const yetkisiz = [];
  if (yetkiler.length > 0) {
    // İlk gelen sahiplenir; sonra tek okumayla özetler karşılaştırılır.
    await env.DB
      .prepare(
        "INSERT INTO koc (kod, yetki, zaman) SELECT json_extract(value, '$[0]'), json_extract(value, '$[1]'), ? " +
        "FROM json_each(?) WHERE true ON CONFLICT(kod) DO NOTHING"
      )
      .bind(zaman, JSON.stringify(yetkiler))
      .run();
    const { results } = await env.DB
      .prepare("SELECT kod, yetki FROM koc WHERE kod IN (SELECT value FROM json_each(?))")
      .bind(JSON.stringify(yetkiler.map((y) => y[0])))
      .all();
    const kayit = new Map(results.map((r) => [r.kod, r.yetki]));
    for (const [k, y] of istenen) {
      if (kayit.get(k) === y) yetkili.add(k); else yetkisiz.push(k);
    }
    // Saklama: koç kaydının zamanı = sahibin son eşitlemesi (günde en çok bir yazma); 60 gün eşitlenmeyen
    // kayıt eskileriSil ile silinir.
    if (yetkili.size > 0) {
      await env.DB
        .prepare("UPDATE koc SET zaman = ? WHERE kod IN (SELECT value FROM json_each(?)) AND zaman < ?")
        .bind(zaman, JSON.stringify([...yetkili]), new Date(now.getTime() - 86400 * 1000).toISOString())
        .run();
    }
  }

  // oku=2 (Hedef500'ün 10 dakikalık yoklaması): yalnız notlar; onaylar yok sayılır, isaret tablosu okunmaz.
  const yalnizNot = g.oku === 2;
  if (!yalnizNot) await onaylariYaz(env, zaman, g.onaylar.filter((o) => yetkili.has(o[0])));
  const yetkiliKodlar = [...yetkili];
  await notlariGuncelle(env, zaman, yetkiliKodlar, g.alinan, g.okunan);
  const isaretler = g.oku === 0 || yalnizNot ? [] : await isaretleriOku(env, yetkiliKodlar);
  const notlar = g.oku === 0 ? [] : await notlariOku(env, yetkiliKodlar);
  const sonuc = { isaretler, notlar, yetkisiz, yenilenen };
  if (g.oku !== 0 && !yalnizNot) sonuc.cihazlar = await cihazlariOku(env, now, yetkiliKodlar);
  return yanit(sonuc);
}

// 3.79: [[kod, telefon, bilgisayar]] — son 7 günde işaret / not gönderen ayrı cihaz sayısı.
async function cihazlariOku(env, now, yetkiliKodlar) {
  if (yetkiliKodlar.length === 0) return [];
  const { results } = await env.DB
    .prepare(
      "SELECT kod, SUM(tur = 't') AS t, SUM(tur = 'b') AS b FROM cihaz " +
      "WHERE kod IN (SELECT value FROM json_each(?)) AND son >= ? GROUP BY kod ORDER BY kod"
    )
    .bind(JSON.stringify(yetkiliKodlar), new Date(now.getTime() - CIHAZ_PENCERE_MS).toISOString())
    .all();
  return results.map((r) => [r.kod, r.t, r.b]);
}

// alinan / okunan yalnız bu istekte yetkili olan kodların notlarına uygulanır (en çok iki sabit sorgu).
async function notlariGuncelle(env, zaman, yetkiliKodlar, alinan, okunan) {
  if (yetkiliKodlar.length === 0) return;
  if (alinan && alinan.length > 0) {
    await env.DB
      .prepare(
        "UPDATE notlar SET c = NULL, iletildi = 1 WHERE id IN (SELECT value FROM json_each(?)) " +
        "AND kod IN (SELECT value FROM json_each(?))"
      )
      .bind(JSON.stringify(alinan), JSON.stringify(yetkiliKodlar))
      .run();
  }
  if (okunan && okunan.length > 0) {
    await env.DB
      .prepare(
        "UPDATE notlar SET okundu = COALESCE(okundu, ?) WHERE id IN (SELECT value FROM json_each(?)) " +
        "AND kod IN (SELECT value FROM json_each(?))"
      )
      .bind(zaman, JSON.stringify(okunan), JSON.stringify(yetkiliKodlar))
      .run();
  }
}

async function notlariOku(env, yetkiliKodlar) {
  if (yetkiliKodlar.length === 0) return [];
  const { results } = await env.DB
    .prepare(
      "SELECT id, kod, hafta, tarih, c, zaman FROM notlar " +
      "WHERE kod IN (SELECT value FROM json_each(?)) AND c IS NOT NULL ORDER BY id LIMIT 500"
    )
    .bind(JSON.stringify(yetkiliKodlar))
    .all();
  return results.map((r) => [r.id, r.kod, r.hafta, r.tarih, r.c, r.zaman]);
}
