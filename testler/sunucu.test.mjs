import { test } from "node:test";
import assert from "node:assert/strict";
import { sahteD1 } from "./sahte_d1.mjs";
import { onRequestPost as isaretPost, onRequestGet as isaretGet } from "../functions/api/isaret.js";
import { onRequestPost as cekPost } from "../functions/api/cek.js";
import { bugunTR, isaretGecerli, ileriGunMu, KOD_DESENI, simdi } from "../functions/_lib/kurallar.js";

const K1 = "abcdefghijklmnopqrstuv";
const K2 = "ABCDEFGHIJKLMNOPQRSTU_";
const SIMDI = "2026-11-30T09:00:00Z";

function ortam(simdi = SIMDI) { return { DB: sahteD1(), SIMDI: simdi, TEST_MODU: "1" }; }
function post(govde, ham) {
  return new Request("https://x/api", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: ham ?? JSON.stringify(govde),
  });
}
async function ip(env, g, ham) {
  const r = await isaretPost({ request: post(g, ham), env });
  return [r.status, await r.json(), r];
}
async function cek(env, g, ham) {
  const r = await cekPost({ request: post(g, ham), env });
  return [r.status, await r.json(), r];
}
async function al(env, k) {
  const r = await isaretGet({ request: new Request("https://x/api/isaret?k=" + k), env });
  return [r.status, await r.json()];
}

test("kurallar: saf işlevler", () => {
  assert.ok(KOD_DESENI.test(K1));
  assert.equal(bugunTR(new Date("2026-11-30T21:30:00Z")), "2026-12-01");
  assert.equal(isaretGecerli({ k: K1, g: 0, d: "2026-11-30", t: 1 }), null);
  assert.equal(isaretGecerli({ k: K1, g: 1.5, d: "2026-11-30", t: 1 }), null);
  assert.equal(isaretGecerli({ k: K1, g: 1, d: "2026-13-40", t: 1 }), null);
  assert.deepEqual(isaretGecerli({ k: K1, g: 3, d: "2026-11-30", t: 0 }), { k: K1, g: 3, d: "2026-11-30", t: 0, a: null });
  assert.deepEqual(isaretGecerli({ k: K1, g: 3, d: "2026-11-30", t: 1, a: 40 }), { k: K1, g: 3, d: "2026-11-30", t: 1, a: 40 });
  assert.equal(ileriGunMu("2026-12-02", new Date("2026-11-30T21:30:00Z")), true);
});

test("geçerli işaret 200 ve JSON başlığı", async () => {
  const env = ortam();
  const [s, j, r] = await ip(env, { k: K1, g: 5, d: "2026-11-30", t: 1 });
  assert.equal(s, 200);
  assert.equal(j.ok, true);
  assert.equal(j.zaman, "2026-11-30T09:00:00.000Z");
  assert.equal(r.headers.get("content-type"), "application/json; charset=utf-8");
});

test("yanlış kod deseni 400, t=2 400, JSON olmayan 400", async () => {
  const env = ortam();
  let [s, j] = await ip(env, { k: "kisa", g: 5, d: "2026-11-30", t: 1 });
  assert.equal(s, 400); assert.deepEqual(j, { hata: "gecersiz" });
  [s] = await ip(env, { k: K1, g: 5, d: "2026-11-30", t: 2 });
  assert.equal(s, 400);
  [s] = await ip(env, null, "bu json degil");
  assert.equal(s, 400);
});

test("2 KB gövde 413", async () => {
  const env = ortam();
  const [s] = await ip(env, null, JSON.stringify({ k: K1, g: 1, d: "2026-11-30", t: 1, x: "a".repeat(2048) }));
  assert.equal(s, 413);
  const [s2] = await cek(env, null, "a".repeat(512 * 1024 + 1));
  assert.equal(s2, 413);
});

test("ileri gün TR saatine göre", async () => {
  const env = ortam("2026-11-30T21:30:00Z");
  let [s, j] = await ip(env, { k: K1, g: 1, d: "2026-12-01", t: 1 });
  assert.equal(s, 200);
  [s, j] = await ip(env, { k: K1, g: 2, d: "2026-12-02", t: 1 });
  assert.equal(s, 403); assert.deepEqual(j, { hata: "ileri" });
});

test("onaylı göreve yazış 409; onay kalkınca 200", async () => {
  const env = ortam();
  await ip(env, { k: K1, g: 7, d: "2026-11-30", t: 1 });
  let [s] = await cek(env, { kodlar: [K1], onaylar: [[K1, 7, "2026-11-30", 1]] });
  assert.equal(s, 200);
  let [s2, j2] = await ip(env, { k: K1, g: 7, d: "2026-11-30", t: 0 });
  assert.equal(s2, 409); assert.deepEqual(j2, { hata: "onayli" });
  const [, a] = await al(env, K1);
  assert.deepEqual(a.isaretler.map((x) => [x[0], x[1], x[2]]), [[7, 1, 1]]);
  await cek(env, { kodlar: [K1], onaylar: [[K1, 7, "2026-11-30", 0]] });
  [s2] = await ip(env, { k: K1, g: 7, d: "2026-11-30", t: 0 });
  assert.equal(s2, 200);
  const [, b] = await al(env, K1);
  assert.equal(b.isaretler[0][1], 0);
});

test("iki cihaz: t=1 sonra t=0 -> GET tamam=0", async () => {
  const env = ortam();
  await ip(env, { k: K1, g: 3, d: "2026-11-30", t: 1 });
  await ip(env, { k: K1, g: 3, d: "2026-11-30", t: 0 });
  const [, a] = await al(env, K1);
  assert.equal(a.isaretler.length, 1);
  assert.equal(a.isaretler[0][0], 3);
  assert.equal(a.isaretler[0][1], 0);
});

test("GET geçersiz kod 400", async () => {
  const env = ortam();
  const [s] = await al(env, "kisa");
  assert.equal(s, 400);
});

test("cek: onaylar uygulanır, işaretler döner, bilinmeyen kod boş", async () => {
  const env = ortam();
  await ip(env, { k: K1, g: 1, d: "2026-11-30", t: 1 });
  await ip(env, { k: K1, g: 2, d: "2026-11-30", t: 0 });
  const [s, j] = await cek(env, {
    kodlar: [K1, K2],
    onaylar: [[K1, 1, "2026-11-30", 1], [K2, 9, "2026-11-30", 1]],
  });
  assert.equal(s, 200);
  const by = Object.fromEntries(j.isaretler.map((x) => [x[0] + ":" + x[1], x]));
  assert.equal(by[K1 + ":1"][2], 1);
  assert.equal(by[K1 + ":2"][2], 0);
  assert.ok(by[K1 + ":2"][3]);
  assert.equal(by[K2 + ":9"], undefined);
  const satir = await env.DB.prepare("SELECT tamam, onayli, zaman FROM isaret WHERE kod=? AND gorev=9").bind(K2).first();
  assert.deepEqual(satir, { tamam: 0, onayli: 1, zaman: null });
  const [, bos] = await cek(env, { kodlar: ["zzzzzzzzzzzzzzzzzzzzzz"], onaylar: [] });
  assert.deepEqual(bos, { isaretler: [] });
});

test("cek: onay mevcut satırın tamam/zaman değerini değiştirmez; kötü satır 400", async () => {
  const env = ortam();
  await ip(env, { k: K1, g: 4, d: "2026-11-30", t: 1 });
  const once = await env.DB.prepare("SELECT tamam, zaman FROM isaret WHERE kod=? AND gorev=4").bind(K1).first();
  await cek(env, { kodlar: [], onaylar: [[K1, 4, "2026-11-30", 1]] });
  const sonra = await env.DB.prepare("SELECT tamam, zaman FROM isaret WHERE kod=? AND gorev=4").bind(K1).first();
  assert.deepEqual(sonra, once);
  const [s] = await cek(env, { kodlar: [], onaylar: [[K1, 4, "2026-11-30", 5]] });
  assert.equal(s, 400);
  const [s2] = await cek(env, { kodlar: "x", onaylar: [] });
  assert.equal(s2, 400);
});

test("60 günlük saklama: 61 günlük silinir, 59 günlük kalır", async () => {
  const env = ortam();
  const gun = (n) => new Date(Date.parse(SIMDI) - n * 86400000).toISOString();
  const ekle = (g, n) => env.DB.prepare(
    "INSERT INTO isaret (kod, gorev, tarih, tamam, onayli, zaman, degisme) VALUES (?,?,?,?,?,?,?)"
  ).bind(K2, g, "2026-10-01", 1, 0, gun(n), gun(n)).run();
  await ekle(1, 61); await ekle(2, 59);
  await al(env, K1);
  const kalan = await env.DB.prepare("SELECT gorev FROM isaret WHERE kod=?").bind(K2).all();
  assert.deepEqual(kalan.results.map((x) => x.gorev), [2]);
});

test("şema sütunları birebir; IP/user-agent saklanmaz", async () => {
  const env = ortam();
  const r = new Request("https://x/api/isaret", {
    method: "POST",
    headers: { "content-type": "application/json", "user-agent": "GIZLI-UA", "cf-connecting-ip": "203.0.113.9" },
    body: JSON.stringify({ k: K1, g: 1, d: "2026-11-30", t: 1 }),
  });
  const yanit = await isaretPost({ request: r, env });
  const metin = await yanit.text();
  assert.ok(!metin.includes("GIZLI-UA") && !metin.includes("203.0.113.9"));
  const sut = env.DB._db.prepare("PRAGMA table_info(isaret)").all().map((c) => c.name);
  assert.deepEqual(sut, ["kod", "gorev", "tarih", "tamam", "onayli", "zaman", "degisme", "adet"]);
  const tum = JSON.stringify(env.DB._db.prepare("SELECT * FROM isaret").all());
  assert.ok(!tum.includes("GIZLI-UA") && !tum.includes("203.0.113.9"));
});

test("her uç en çok 6 sorgu (5000 onay, 2000 kod)", async () => {
  const env = ortam();
  const kod = (i) => "K" + String(i).padStart(21, "0");
  const kodlar = Array.from({ length: 2000 }, (_, i) => kod(i));
  const onaylar = Array.from({ length: 5000 }, (_, i) => [kod(i % 2000), i + 1, "2026-11-30", 1]);
  env.DB.sorgu = 0;
  const [s, j] = await cek(env, { kodlar, onaylar });
  assert.equal(s, 200);
  assert.ok(env.DB.sorgu <= 6, "cek sorgu: " + env.DB.sorgu);
  assert.equal(j.isaretler.length, 0);
  const n = env.DB._db.prepare("SELECT COUNT(*) AS n FROM isaret").get().n;
  assert.equal(Number(n), 5000);
  env.DB.sorgu = 0;
  await ip(env, { k: K1, g: 1, d: "2026-11-30", t: 1 });
  assert.ok(env.DB.sorgu <= 5, "isaret POST sorgu: " + env.DB.sorgu);
  env.DB.sorgu = 0;
  await al(env, K1);
  assert.ok(env.DB.sorgu <= 5, "isaret GET sorgu: " + env.DB.sorgu);
});

test("saklama silmesi degisme dizinini kullanır", () => {
  const env = ortam();
  const plan = env.DB._db
    .prepare("EXPLAIN QUERY PLAN SELECT rowid FROM isaret WHERE degisme < ? LIMIT 200")
    .all("2026-01-01T00:00:00.000Z")
    .map((r) => r.detail).join(" ");
  assert.match(plan, /isaret_degisme/);
});

test("onaylı satıra yazış tek ifadede engellenir (yarış yok)", async () => {
  const env = ortam();
  await ip(env, { k: K1, g: 8, d: "2026-11-30", t: 1 });
  env.DB._db.prepare("UPDATE isaret SET onayli = 1 WHERE kod = ? AND gorev = 8").run(K1);
  const [s, j] = await ip(env, { k: K1, g: 8, d: "2026-11-30", t: 0 });
  assert.equal(s, 409); assert.deepEqual(j, { hata: "onayli" });
  const sat = await env.DB.prepare("SELECT tamam FROM isaret WHERE kod = ? AND gorev = 8").bind(K1).first();
  assert.equal(sat.tamam, 1);
});

test("çok baytlı gövde bayt olarak sınırlanır (413)", async () => {
  const env = ortam();
  // 600 x "ş" = 600 karakter ama 1200 bayt; iki katı ile 1 KB üstü
  const govde = JSON.stringify({ k: K1, g: 1, d: "2026-11-30", t: 1, x: "ş".repeat(600) });
  assert.ok(govde.length < 1024 && new TextEncoder().encode(govde).length > 1024);
  const r = await isaretPost({ request: new Request("https://x/api", { method: "POST", body: govde }), env });
  assert.equal(r.status, 413);
});

test("mevcut satırın tarihi değişmez", async () => {
  const env = ortam();
  await ip(env, { k: K1, g: 2, d: "2026-11-29", t: 1 });
  await ip(env, { k: K1, g: 2, d: "2026-11-30", t: 0 });
  const sat = await env.DB.prepare("SELECT tarih, tamam FROM isaret WHERE kod = ? AND gorev = 2").bind(K1).first();
  assert.deepEqual(sat, { tarih: "2026-11-29", tamam: 0 });
});

test("D1 hatası JSON 500 sunucu", async () => {
  const env = { SIMDI: SIMDI, TEST_MODU: "1", DB: { prepare() { throw new Error("d1 coktu"); } } };
  for (const f of [
    () => isaretPost({ request: post({ k: K1, g: 1, d: "2026-11-30", t: 1 }), env }),
    () => isaretGet({ request: new Request("https://x/api/isaret?k=" + K1), env }),
    () => cekPost({ request: post({ kodlar: [], onaylar: [] }), env }),
  ]) {
    const r = await f();
    assert.equal(r.status, 500);
    assert.equal(r.headers.get("content-type"), "application/json; charset=utf-8");
    assert.deepEqual(await r.json(), { hata: "sunucu" });
  }
});

test("SIMDI yalnızca TEST_MODU=1 iken kullanılır", () => {
  assert.equal(simdi({ SIMDI, TEST_MODU: "1" }).toISOString(), "2026-11-30T09:00:00.000Z");
  for (const env of [{ SIMDI }, { SIMDI, TEST_MODU: "0" }, { SIMDI, TEST_MODU: 1 }, {}]) {
    assert.ok(Math.abs(simdi(env).getTime() - Date.now()) < 60000, JSON.stringify(env));
  }
});

test("cek: kodlar boşken (yalnız gönderim) okuma sorgusu yapılmaz", async () => {
  const env = ortam();
  await ip(env, { k: K1, g: 5, d: "2026-11-30", t: 1 });
  env.DB.sorgu = 0;
  const [s, j] = await cek(env, { kodlar: [], onaylar: [[K1, 5, "2026-11-30", 1]] });
  assert.equal(s, 200);
  assert.deepEqual(j, { isaretler: [] });
  assert.equal(env.DB.sorgu, 5, "saklama silmeleri (işaret + not içeriği + not satırı + koç) + onay yazımı");
  const sat = await env.DB.prepare("SELECT onayli FROM isaret WHERE kod = ? AND gorev = 5").bind(K1).first();
  assert.equal(sat.onayli, 1);
});

const adetSatir = (env, k, g) => env.DB.prepare("SELECT adet, tamam FROM isaret WHERE kod = ? AND gorev = ?").bind(k, g).first();

test("adet: t=1 ile a saklanır, GET ve cek 5. öğe olarak döner", async () => {
  const env = ortam();
  const [s] = await ip(env, { k: K1, g: 10, d: "2026-11-30", t: 1, a: 30 });
  assert.equal(s, 200);
  assert.equal((await adetSatir(env, K1, 10)).adet, 30);
  const [, a] = await al(env, K1);
  assert.equal(a.isaretler[0].length, 5);
  assert.equal(a.isaretler[0][4], 30);
  const [, c] = await cek(env, { kodlar: [K1], onaylar: [] });
  assert.deepEqual(c.isaretler.map((x) => [x[1], x[4]]), [[10, 30]]);
  assert.equal(c.isaretler[0].length, 5);
});

test("adet: a'sız işaret adet NULL; 3.75: t=1 ile 0 reddedilir; t=0 adeti siler; sayı değişince güncellenir", async () => {
  const env = ortam();
  await ip(env, { k: K1, g: 11, d: "2026-11-30", t: 1 });
  assert.equal((await adetSatir(env, K1, 11)).adet, null);
  const [s0, j0] = await ip(env, { k: K1, g: 11, d: "2026-11-30", t: 1, a: 0 });
  assert.equal(s0, 400, "0 soru ile 'yaptım' kabul edilmez");
  assert.deepEqual(j0, { hata: "gecersiz" });
  assert.equal((await adetSatir(env, K1, 11)).adet, null, "önceki kayıt değişmez");
  await ip(env, { k: K1, g: 11, d: "2026-11-30", t: 1, a: 1 });
  assert.equal((await adetSatir(env, K1, 11)).adet, 1);
  await ip(env, { k: K1, g: 11, d: "2026-11-30", t: 1, a: 999 });
  assert.equal((await adetSatir(env, K1, 11)).adet, 999);
  await ip(env, { k: K1, g: 11, d: "2026-11-30", t: 1, a: 25 });
  assert.equal((await adetSatir(env, K1, 11)).adet, 25);
  const [s] = await ip(env, { k: K1, g: 11, d: "2026-11-30", t: 0, a: 25 });
  assert.equal(s, 200);
  const son = await adetSatir(env, K1, 11);
  assert.deepEqual(son, { adet: null, tamam: 0 });
  const [, a] = await al(env, K1);
  assert.equal(a.isaretler[0][4], null);
});

test("adet: geçersiz a (negatif, 1000, kesirli, metin, bool, null olmayan nesne) 400 ve kayıt yok", async () => {
  const env = ortam();
  for (const a of [-1, 1000, 1.5, "30", true, false, [3], {}, 1e9]) {
    const [s, j] = await ip(env, null, JSON.stringify({ k: K1, g: 12, d: "2026-11-30", t: 1, a }));
    assert.equal(s, 400, JSON.stringify(a));
    assert.deepEqual(j, { hata: "gecersiz" });
  }
  const [sz] = await ip(env, { k: K1, g: 12, d: "2026-11-30", t: 1, a: 0 });
  assert.equal(sz, 400, "3.75: t=1 iken 0 reddedilir");
  const [s0] = await ip(env, { k: K1, g: 12, d: "2026-11-30", t: 0, a: -5 });
  assert.equal(s0, 400, "t=0 iken de geçersiz a reddedilir");
  assert.equal(await adetSatir(env, K1, 12), null);
});

test("adet: açık null kabul edilir (adet yok)", async () => {
  const env = ortam();
  const [s] = await ip(env, { k: K1, g: 13, d: "2026-11-30", t: 1, a: null });
  assert.equal(s, 200);
  assert.equal((await adetSatir(env, K1, 13)).adet, null);
});

test("adet: onaylı satırda a değişimi 409, adet ve tamam değişmez", async () => {
  const env = ortam();
  await ip(env, { k: K1, g: 14, d: "2026-11-30", t: 1, a: 30 });
  await cek(env, { kodlar: [], onaylar: [[K1, 14, "2026-11-30", 1]] });
  let [s, j] = await ip(env, { k: K1, g: 14, d: "2026-11-30", t: 1, a: 50 });
  assert.equal(s, 409); assert.deepEqual(j, { hata: "onayli" });
  [s] = await ip(env, { k: K1, g: 14, d: "2026-11-30", t: 0 });
  assert.equal(s, 409);
  assert.deepEqual(await adetSatir(env, K1, 14), { adet: 30, tamam: 1 });
  // koç onayı kalkınca yeniden değişebilir
  await cek(env, { kodlar: [], onaylar: [[K1, 14, "2026-11-30", 0]] });
  [s] = await ip(env, { k: K1, g: 14, d: "2026-11-30", t: 1, a: 50 });
  assert.equal(s, 200);
  assert.equal((await adetSatir(env, K1, 14)).adet, 50);
});

test("adet: cek onayı mevcut adeti değiştirmez; onaysız satırda adet NULL", async () => {
  const env = ortam();
  await ip(env, { k: K1, g: 15, d: "2026-11-30", t: 1, a: 12 });
  await cek(env, { kodlar: [], onaylar: [[K1, 15, "2026-11-30", 1], [K2, 16, "2026-11-30", 1]] });
  assert.equal((await adetSatir(env, K1, 15)).adet, 12);
  assert.equal((await adetSatir(env, K2, 16)).adet, null);
});

test("adet: göç dosyası mevcut tabloya sütunu ekler", async () => {
  const { DatabaseSync } = await import("node:sqlite");
  const { readFileSync } = await import("node:fs");
  const db = new DatabaseSync(":memory:");
  db.exec(readFileSync(new URL("../sema.sql", import.meta.url), "utf8").replace(/,\s*adet INTEGER/, ""));
  assert.ok(!db.prepare("PRAGMA table_info(isaret)").all().some((c) => c.name === "adet"));
  db.exec(readFileSync(new URL("../goc/0001_adet.sql", import.meta.url), "utf8"));
  assert.ok(db.prepare("PRAGMA table_info(isaret)").all().some((c) => c.name === "adet"));
});
