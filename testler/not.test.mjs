import { test } from "node:test";
import assert from "node:assert/strict";
import { sahteD1 } from "./sahte_d1.mjs";
import { onRequestPost as cekPost } from "../functions/api/cek.js";
import { onRequestPost as notPost, onRequestGet as notGet } from "../functions/api/not.js";
import { eskileriSil } from "../functions/_lib/kurallar.js";

const K1 = "abcdefghijklmnopqrstuv";
const K2 = "ABCDEFGHIJKLMNOPQRSTU_";
const T1 = "AAAAAAAAAAAAAAAAAAAAAA";
const T2 = "BBBBBBBBBBBBBBBBBBBBBB";
const SIMDI = "2026-11-30T09:00:00Z"; // Türkiye 12:00, 30 Kasım Pazartesi
const HAFTA = "2026-11-30";
const N = (i) => String(i).padStart(22, "n");

function ortam(simdi = SIMDI) { return { DB: sahteD1(), SIMDI: simdi, TEST_MODU: "1" }; }
function istek(govde, ham) {
  return new Request("https://x/api/not", {
    method: "POST", headers: { "content-type": "application/json" }, body: ham ?? JSON.stringify(govde),
  });
}
async function yaz(env, ek = {}) {
  const g = { k: K1, n: N(1), h: HAFTA, d: HAFTA, c: "gizli_icerik", ...ek };
  const r = await notPost({ request: istek(g), env });
  return [r.status, await r.json()];
}
async function durum(env, k = K1) {
  const r = await notGet({ request: new Request("https://x/api/not?k=" + k), env });
  return [r.status, await r.json()];
}
async function cek(env, kodlar, ek = {}) {
  const r = await cekPost({ request: istek({ kodlar, oku: 1, onaylar: [], alinan: [], okunan: [], ...ek }), env });
  return [r.status, await r.json()];
}

test("not yaz → cek ile gelir → alinan sonrası içerik gelmez, GET durumu kalır", async () => {
  const env = ortam();
  const [s, y] = await yaz(env);
  assert.equal(s, 200);
  assert.ok(Number.isInteger(y.id) && typeof y.zaman === "string");
  const [, c1] = await cek(env, [[K1, T1]]);
  assert.deepEqual(c1.notlar, [[y.id, K1, HAFTA, HAFTA, "gizli_icerik", y.zaman]]);
  const [, c2] = await cek(env, [[K1, T1]], { alinan: [y.id] });
  assert.deepEqual(c2.notlar, []);
  const [, c3] = await cek(env, [[K1, T1]]);
  assert.deepEqual(c3.notlar, []);
  const [gs, g] = await durum(env);
  assert.equal(gs, 200);
  assert.deepEqual(g.notlar, [[y.id, HAFTA, y.zaman, null]]);
  assert.ok(!JSON.stringify(g).includes("gizli_icerik"));
});

test("aynı n ile ikinci gönderim yeni satır açmaz, aynı id döner", async () => {
  const env = ortam();
  const [, a] = await yaz(env);
  env.SIMDI = "2026-11-30T09:05:00Z";
  const [s, b] = await yaz(env, { c: "baska" });
  assert.equal(s, 200);
  assert.deepEqual(b, a);
  const { results } = await env.DB.prepare("SELECT COUNT(*) AS n FROM notlar").all();
  assert.equal(results[0].n, 1);
});

test("ileri gün 400; hafta dışı tarih 400; 61 gün önce 400; c 4097 kr. 400", async () => {
  const env = ortam();
  assert.equal((await yaz(env, { d: "2026-12-01", h: "2026-11-30" }))[0], 400); // ileri gün
  assert.equal((await yaz(env, { d: "2026-12-07", h: "2026-11-30" }))[0], 400); // hafta dışı (ve ileri)
  assert.equal((await yaz(env, { h: "2026-11-30", d: "2026-11-29" }))[0], 400); // hafta öncesi
  assert.equal((await yaz(env, { h: "2026-09-30", d: "2026-09-30" }))[0], 400); // 61 gün önce
  assert.equal((await yaz(env, { h: "2026-10-01", d: "2026-10-01" }))[0], 200); // 60 gün önce serbest
  assert.equal((await yaz(env, { n: N(2), c: "a".repeat(4097) }))[0], 400);
  assert.equal((await yaz(env, { n: N(3), c: "a".repeat(4096) }))[0], 200);
  assert.equal((await yaz(env, { n: "kisa" }))[0], 400);
  assert.equal((await yaz(env, { k: "kisa" }))[0], 400);
  assert.equal((await yaz(env, { n: N(4), c: "" }))[0], 400);
  const r = await notPost({ request: istek(null, "{bozuk"), env });
  assert.equal(r.status, 400);
  const b = await notPost({ request: istek(null, JSON.stringify({ k: K1, n: N(5), h: HAFTA, d: HAFTA, c: "a".repeat(9000) })), env });
  assert.equal(b.status, 413);
});

test("günde 31. not 429", async () => {
  const env = ortam();
  for (let i = 1; i <= 30; i++) assert.equal((await yaz(env, { n: N(i) }))[0], 200);
  assert.equal((await yaz(env, { n: N(31) }))[0], 429);
  // aynı n yeniden gönderimi sınırda da çalışır
  assert.equal((await yaz(env, { n: N(5) }))[0], 200);
  // başka kod etkilenmez
  assert.equal((await yaz(env, { k: K2, n: N(1) }))[0], 200);
  // ertesi Türkiye günü (UTC 21:00 sonrası) sayaç sıfırlanır
  env.SIMDI = "2026-11-30T21:30:00Z";
  assert.equal((await yaz(env, { n: N(32), h: "2026-11-30", d: "2026-12-01" }))[0], 200);
});

test("okunan → GET okundu dolu; yetkisiz kodla okunan/alinan etkisiz", async () => {
  const env = ortam();
  const [, y] = await yaz(env);
  await cek(env, [[K1, T1]]); // K1'i T1 sahiplenir
  const [, kotu] = await cek(env, [[K1, T2]], { okunan: [y.id], alinan: [y.id] });
  assert.deepEqual(kotu.yetkisiz, [K1]);
  assert.deepEqual(kotu.notlar, []);
  // başka yetkili kodun isteği K1'in notuna dokunamaz
  await cek(env, [[K2, T2]], { okunan: [y.id], alinan: [y.id] });
  let [, g] = await durum(env);
  assert.equal(g.notlar[0][3], null);
  const { results } = await env.DB.prepare("SELECT c, iletildi FROM notlar").all();
  assert.deepEqual(results, [{ c: "gizli_icerik", iletildi: 0 }]);
  env.SIMDI = "2026-11-30T10:00:00Z";
  await cek(env, [[K1, T1]], { okunan: [y.id] });
  [, g] = await durum(env);
  assert.equal(g.notlar[0][3], "2026-11-30T10:00:00.000Z");
  env.SIMDI = "2026-11-30T11:00:00Z";
  await cek(env, [[K1, T1]], { okunan: [y.id] });
  [, g] = await durum(env);
  assert.equal(g.notlar[0][3], "2026-11-30T10:00:00.000Z"); // değişmez
});

test("eskileriSil: iletilmemiş c 30 günde NULL, satır 60 günde silinir", async () => {
  const env = ortam();
  await yaz(env);
  const gun = (n) => new Date(Date.parse(SIMDI) + n * 86400000).toISOString();
  await eskileriSil(env, new Date(gun(29)));
  let { results } = await env.DB.prepare("SELECT c FROM notlar").all();
  assert.equal(results[0].c, "gizli_icerik");
  await eskileriSil(env, new Date(gun(31)));
  ({ results } = await env.DB.prepare("SELECT c FROM notlar").all());
  assert.equal(results.length, 1); assert.equal(results[0].c, null);
  await eskileriSil(env, new Date(gun(59)));
  ({ results } = await env.DB.prepare("SELECT c FROM notlar").all());
  assert.equal(results.length, 1);
  await eskileriSil(env, new Date(gun(61)));
  ({ results } = await env.DB.prepare("SELECT c FROM notlar").all());
  assert.equal(results.length, 0);
});

test("eski biçim cek not döndürmez", async () => {
  const env = ortam();
  await yaz(env, { k: K2 });
  const r = await cekPost({ request: istek({ kodlar: [K2], onaylar: [] }), env });
  const y = await r.json();
  assert.equal(r.status, 200);
  assert.ok(!("notlar" in y));
  assert.ok(!JSON.stringify(y).includes("gizli_icerik"));
});

test("içeriği duran notları okuyan sorgular kısmi dizini kullanır (iletilmiş satırlar taranmaz)", async () => {
  const env = ortam();
  await yaz(env);
  env.DB.sqller.length = 0;
  await eskileriSil(env, new Date(SIMDI));
  await cek(env, [[K1, T1]]);
  const plan = (sql) => env.DB._db.prepare("EXPLAIN QUERY PLAN " + sql).all().map((r) => r.detail).join(" | ");
  const icerik = [...new Set(env.DB.sqller.filter((s) => /FROM notlar WHERE .*c IS NOT NULL/.test(s)))];
  assert.equal(icerik.length, 2, icerik.join("\n"));
  const sure = icerik.find((s) => s.includes("zaman <"));
  const bekleyen = icerik.find((s) => s.includes("kod IN"));
  assert.match(plan(sure), /USING INDEX notlar_icerik_zaman/);
  assert.match(plan(bekleyen), /USING INDEX notlar_icerik_kod/);
});

test("oku=2 (yoklama): notlar ve yetkisiz döner, alinan/okunan işlenir; onay yazılmaz, isaret okunmaz", async () => {
  const env = ortam();
  const [, y] = await yaz(env);
  const [, y2] = await yaz(env, { n: N(2), c: "ikinci" });
  await cek(env, [[K1, T1]]); // K1'i T1 sahiplenir
  env.DB.sqller.length = 0;
  const [s, a] = await cek(env, [[K1, T1], [K2, T2]], { oku: 2, onaylar: [[K1, 5, HAFTA, 1]] });
  assert.equal(s, 200);
  assert.deepEqual(a.isaretler, []);
  assert.deepEqual(a.yetkisiz, []);
  assert.deepEqual(a.notlar.map((n) => [n[0], n[1], n[4]]), [[y.id, K1, "gizli_icerik"], [y2.id, K1, "ikinci"]]);
  assert.ok(!env.DB.sqller.some((q) => /^\s*SELECT .* FROM isaret\b/.test(q)), env.DB.sqller.join("\n"));
  assert.ok(!env.DB.sqller.some((q) => /INSERT INTO isaret/.test(q)), "onay yazılmamalı");
  const { results: isr } = await env.DB.prepare("SELECT COUNT(*) AS n FROM isaret").all();
  assert.equal(isr[0].n, 0);
  // alinan + okunan uygulanır; alınan not bir daha gelmez
  env.SIMDI = "2026-11-30T10:00:00Z";
  const [, b] = await cek(env, [[K1, T1]], { oku: 2, alinan: [y.id], okunan: [y.id] });
  assert.deepEqual(b.notlar.map((n) => n[0]), [y2.id]); // alinan, notlar okunmadan önce işlenir
  const [, c] = await cek(env, [[K1, T1]], { oku: 2 });
  assert.deepEqual(c.notlar.map((n) => n[0]), [y2.id]);
  const [, g] = await durum(env);
  assert.equal(g.notlar[0][3], "2026-11-30T10:00:00.000Z");
  // başka t ile yetkisiz; not dönmez, alinan etkisiz
  const [, d] = await cek(env, [[K1, T2]], { oku: 2, alinan: [y2.id] });
  assert.deepEqual(d.yetkisiz, [K1]);
  assert.deepEqual(d.notlar, []);
  const { results } = await env.DB.prepare("SELECT c FROM notlar WHERE id = ?").bind(y2.id).all();
  assert.equal(results[0].c, "ikinci");
});
