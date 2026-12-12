// 3.78: koç kararı (onayli 0 yok / 1 onaylı / 2 reddedildi / 3 yapılmadı), 0 soru gönderimi, kayıt sınırları.
import { test } from "node:test";
import assert from "node:assert/strict";
import { sahteD1 } from "./sahte_d1.mjs";
import { onRequestPost as isaretPost, onRequestGet as isaretGet } from "../functions/api/isaret.js";
import { onRequestPost as cekPost } from "../functions/api/cek.js";
import { onRequestPost as notPost } from "../functions/api/not.js";
import { onRequestPost as programPost } from "../functions/api/program.js";
import { HAFTALIK_EN_COK } from "../functions/_lib/kurallar.js";

const K1 = "abcdefghijklmnopqrstuv", K2 = "ABCDEFGHIJKLMNOPQRSTU_", T = "TTTTTTTTTTTTTTTTTTTTTT", GUN = "2026-11-30";
const ortam = () => ({ DB: sahteD1(), SIMDI: "2026-11-30T09:00:00Z", TEST_MODU: "1" });
const istek = (g) => new Request("https://x/api", { method: "POST", body: JSON.stringify(g) });
async function gonder(islev, env, g) { const r = await islev({ request: istek(g), env }); return [r.status, await r.json()]; }
const ip = (env, g) => gonder(isaretPost, env, { k: K1, g: 5, d: GUN, t: 1, ...g });
const karar = (env, onayli, g = 5, k = K1) => gonder(cekPost, env, { kodlar: [[k, T]], oku: 1, onaylar: [[k, g, GUN, onayli]] });
async function al(env) {
  const r = await isaretGet({ request: new Request("https://x/api/isaret?k=" + K1), env });
  return (await r.json()).isaretler;
}
const doldur = (env, adet, gun = GUN, bas = 1000) => env.DB._db.exec(
  `WITH RECURSIVE r(x) AS (SELECT 0 UNION ALL SELECT x + 1 FROM r WHERE x < ${adet - 1})
   INSERT INTO isaret (kod, gorev, tarih, tamam, zaman, degisme) SELECT '${K1}', ${bas} + x, '${gun}', 1, '2026-11-30T08:00:00Z', '2026-11-30T08:00:00Z' FROM r`);

test("0 soru gönderilir ve koça gider", async () => {
  const env = ortam();
  assert.equal((await ip(env, { a: 0 }))[0], 200);
  const [, j] = await gonder(cekPost, env, { kodlar: [[K1, T]], oku: 1, onaylar: [] });
  assert.deepEqual(j.isaretler.map((x) => [x[1], x[2], x[4]]), [[5, 1, 0]]);
});

test("koç kararı: 2 ve 3 kabul, 4 / -1 / metin ret", async () => {
  const env = ortam();
  await ip(env, { a: 20 });
  for (const o of [2, 3]) {
    assert.equal((await karar(env, o))[0], 200);
    assert.deepEqual((await al(env)).map((x) => [x[1], x[2], x[4]]), [[1, o, 20]]);
  }
  for (const o of [4, -1, "2", true, null, 1.5]) assert.equal((await karar(env, o))[0], 400, String(o));
});

test("reddedilen / yapılmadı görev yeniden gönderilince karar kalkar; işaret kaldırılınca karar durur", async () => {
  for (const o of [2, 3]) {
    const env = ortam();
    await ip(env, { a: 20 }); await karar(env, o);
    assert.equal((await ip(env, { t: 0 }))[0], 200);
    assert.equal((await al(env))[0][2], o);
    assert.equal((await ip(env, { a: 30 }))[0], 200);
    assert.deepEqual((await al(env)).map((x) => [x[1], x[2], x[4]]), [[1, 0, 30]]);
  }
});

test("hiç yanıt gelmemiş görev reddedilir, öğrenci sonra gönderebilir; onaylı görev kilitli", async () => {
  const env = ortam();
  await karar(env, 2);
  assert.deepEqual((await al(env)).map((x) => [x[0], x[1], x[2]]), [[5, 0, 2]]);
  assert.equal((await ip(env, { a: 10 }))[0], 200);
  await karar(env, 1);
  assert.deepEqual(await ip(env, { a: 50 }), [409, { hata: "onayli" }]);
});

test("öğrenci başına 7 günde en çok 300 yeni kayıt; var olan değişir, başka hafta ve öğrenci etkilenmez", async () => {
  assert.equal(HAFTALIK_EN_COK, 300);
  const env = ortam();
  doldur(env, 299);
  assert.equal((await ip(env, { a: 5 }))[0], 200);                     // 300.
  assert.deepEqual(await ip(env, { g: 6, a: 5 }), [429, { hata: "cok" }]);
  assert.equal((await ip(env, { a: 9 }))[0], 200);                     // düzeltme her zaman
  assert.equal((await ip(env, { g: 6, a: 5, k: K2 }))[0], 200);
  assert.equal((await ip(env, { g: 7, a: 5, d: "2026-11-20" }))[0], 200);
});

test("90 günden eski görev tarihi reddedilir", async () => {
  const env = ortam();
  assert.equal((await ip(env, { d: "2026-09-01" }))[0], 200);          // tam 90 gün
  assert.equal((await ip(env, { g: 6, d: "2026-08-31" }))[0], 400);
});

test("veritabanı sınırında yeni kayıt 503, var olan kayıt değişir, okuma sürer", async () => {
  const env = ortam();
  const program = (i, c) => gonder(programPost, env, { i, y: T, c });
  await ip(env, { a: 5 }); await program(K1, "abc");
  await gonder(cekPost, env, { kodlar: [[K1, T]], oku: 1, onaylar: [] });
  env.EN_COK_BAYT = 1;
  assert.deepEqual(await ip(env, { g: 6, a: 5 }), [503, { hata: "dolu" }]);
  assert.equal((await ip(env, { a: 8 }))[0], 200);
  assert.equal((await program(K2, "abc"))[0], 503);
  assert.equal((await program(K1, "abcd"))[0], 200);
  assert.equal((await gonder(notPost, env, { k: K1, n: K2, h: GUN, d: GUN, c: "abc" }))[0], 503);
  assert.equal((await gonder(cekPost, env, { kodlar: [[K2, T]], oku: 1, onaylar: [] }))[0], 503);
  assert.equal((await gonder(cekPost, env, { kodlar: [[K1, T]], oku: 1, onaylar: [[K1, 99, GUN, 1]] }))[0], 503);
  const [s, j] = await gonder(cekPost, env, { kodlar: [[K1, T]], oku: 1, onaylar: [[K1, 5, GUN, 1]] });
  assert.equal(s, 200); assert.equal(j.isaretler.length, 1);
});
