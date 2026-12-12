// 3.79: koçun QR bağlantısını yenilemesi (eski kod kapanır) ve işaret / not gönderen cihaz sayısı.
import { test } from "node:test";
import assert from "node:assert/strict";
import { sahteD1 } from "./sahte_d1.mjs";
import * as isaret from "../functions/api/isaret.js";
import * as not from "../functions/api/not.js";
import * as program from "../functions/api/program.js";
import * as cek from "../functions/api/cek.js";
import * as yenile from "../functions/api/yenile.js";

const K1 = "abcdefghijklmnopqrstuv", K2 = "ABCDEFGHIJKLMNOPQRSTU_", T = "TTTTTTTTTTTTTTTTTTTTTT", T2 = "BBBBBBBBBBBBBBBBBBBBBB";
const I1 = "iiiiiiiiiiiiiiiiiiiiii", Y1 = "yyyyyyyyyyyyyyyyyyyyyy", I2 = "jjjjjjjjjjjjjjjjjjjjjj", Y2 = "zzzzzzzzzzzzzzzzzzzzzz";
const GUN = "2026-11-30";
const cihaz = (n) => String(n).padStart(22, "c");
const ortam = (ek) => ({ DB: sahteD1(), SIMDI: "2026-11-30T09:00:00Z", TEST_MODU: "1", ...ek });
async function post(m, env, g) {
  const r = await m.onRequestPost({ request: new Request("https://x/api", { method: "POST", body: JSON.stringify(g) }), env });
  return [r.status, await r.json()];
}
async function al(m, env, sorgu) {
  const r = await m.onRequestGet({ request: new Request("https://x/api?" + sorgu), env });
  return [r.status, await r.json()];
}
const ip = (env, ek) => post(isaret, env, { k: K1, g: 5, d: GUN, t: 1, ...ek });
const notG = (env, ek) => post(not, env, { k: K1, n: "n".repeat(22), h: GUN, d: GUN, c: "abcd", ...ek });
const oku = (env, k = K1, t = T, ek = {}) => post(cek, env, { kodlar: [[k, t]], oku: 1, onaylar: [], ...ek });
const yen = (env, ek) => post(yenile, env, { k: K1, t: T, programlar: [[I1, Y1]], ...ek });
const say = (env, tablo) => env.DB._db.prepare(`SELECT COUNT(*) AS n FROM ${tablo}`).get().n;
const KAPALI = [410, { hata: "yenilendi" }];

async function dolu1(env) {
  await post(program, env, { i: I1, y: Y1, c: "abcd" });
  await ip(env, { cihaz: cihaz(1), tur: "t" });
  await notG(env);
  await oku(env);
}

test("yenile: eski kodla hiçbir şey okunmaz / yazılmaz, veriler silinir", async () => {
  const env = ortam();
  await dolu1(env);
  assert.deepEqual(await yen(env), [200, { ok: true }]);
  for (const t of ["isaret", "notlar", "cihaz", "koc", "program"]) assert.equal(say(env, t), 0, t);
  assert.deepEqual(await ip(env), KAPALI);
  assert.deepEqual(await notG(env), KAPALI);
  assert.deepEqual(await al(isaret, env, "k=" + K1), KAPALI);
  assert.deepEqual(await al(not, env, "k=" + K1), KAPALI);
  assert.deepEqual(await al(program, env, "i=" + I1), KAPALI);
  assert.deepEqual(await post(program, env, { i: I1, y: Y1, c: "abcd" }), KAPALI);
});

test("yenile: başka öğrenciye dokunmaz; yeni kod olağan çalışır", async () => {
  const env = ortam();
  await dolu1(env);
  await ip(env, { k: K2 });
  await yen(env);
  assert.equal((await al(isaret, env, "k=" + K2))[1].isaretler.length, 1);
  assert.equal((await ip(env, { k: K2, g: 6 }))[0], 200);
});

test("yenile: başka programa kayıtlı kod 403, hiçbir şey değişmez", async () => {
  const env = ortam();
  await dolu1(env);
  assert.deepEqual(await yen(env, { t: T2 }), [403, { hata: "yetki" }]);
  assert.equal(say(env, "iptal"), 0);
  assert.equal((await al(isaret, env, "k=" + K1))[0], 200);
});

test("yenile: yazma belgesi tutmayan program kaydı kapatılmaz", async () => {
  const env = ortam();
  await post(program, env, { i: I2, y: Y2, c: "abcd" });
  assert.equal((await yen(env, { programlar: [[I2, Y1]] }))[0], 200);
  assert.equal((await al(program, env, "i=" + I2))[0], 200);
});

test("yenile: yeniden denenebilir; eksik kalan haftayı da kapatır", async () => {
  const env = ortam();
  await dolu1(env);
  assert.equal((await yen(env, { programlar: [] }))[0], 200);
  assert.equal((await yen(env))[0], 200);
  assert.deepEqual(await al(program, env, "i=" + I1), KAPALI);
  assert.equal(say(env, "iptal"), 2);
});

test("yenile: hiç eşitlenmemiş kod da kapatılır; geçersiz istek 400", async () => {
  const env = ortam();
  assert.equal((await yen(env, { programlar: [] }))[0], 200);
  for (const g of [null, {}, { k: K1 }, { k: "kisa", t: T, programlar: [] }, { k: K1, t: T, programlar: [[I1]] },
    { k: K1, t: T, programlar: Array(201).fill([I1, Y1]) }, { k: K1, t: T, programlar: "x" }]) {
    assert.equal((await post(yenile, env, g))[0], 400, JSON.stringify(g)?.slice(0, 60));
  }
});

test("cek: kapalı kod yenilenen olarak bildirilir, onayı yazılmaz, yeniden sahiplenilmez", async () => {
  const env = ortam();
  await dolu1(env);
  await yen(env);
  const [s, j] = await post(cek, env, { kodlar: [[K1, T], [K2, T]], oku: 1, onaylar: [[K1, 5, GUN, 1], [K2, 7, GUN, 1]] });
  assert.equal(s, 200);
  assert.deepEqual([j.yenilenen, j.yetkisiz], [[K1], []]);
  assert.deepEqual(env.DB._db.prepare("SELECT kod FROM isaret").all().map((r) => r.kod), [K2]);
  assert.deepEqual(env.DB._db.prepare("SELECT kod FROM koc").all().map((r) => r.kod), [K2]);
});

test("cihaz: ayrı cihazlar türüyle sayılır; aynı cihaz bir kez; 7 günden eski sayılmaz", async () => {
  const env = ortam({ SIMDI: "2026-11-30T09:00:00Z" });
  await ip(env, { cihaz: cihaz(1), tur: "t" });
  await ip(env, { g: 6, cihaz: cihaz(1), tur: "t" });
  await notG(env, { cihaz: cihaz(2), tur: "b" });
  await ip(env, { g: 7, cihaz: cihaz(3), tur: "t" });
  assert.deepEqual((await oku(env))[1].cihazlar, [[K1, 2, 1]]);
  env.SIMDI = "2026-12-06T09:00:00Z";
  await ip(env, { g: 8, cihaz: cihaz(3), tur: "t" });
  env.SIMDI = "2026-12-08T09:00:00Z";
  assert.deepEqual((await oku(env))[1].cihazlar, [[K1, 1, 0]]);
});

test("cihaz: eksik / bozuk bilgi gönderimi engellemez ve sayılmaz; reddedilen gönderim sayılmaz", async () => {
  const env = ortam();
  for (const ek of [{}, { cihaz: "kisa", tur: "t" }, { cihaz: cihaz(1) }, { cihaz: cihaz(1), tur: "x" }, { cihaz: 5, tur: "t" }]) {
    assert.equal((await ip(env, ek))[0], 200);
  }
  assert.equal((await ip(env, { d: "2026-12-05", cihaz: cihaz(1), tur: "t" }))[0], 403);
  assert.deepEqual((await oku(env))[1].cihazlar, []);
});

test("cihaz: kod başına en çok 20 satır; veritabanı doluyken yeni cihaz yazılmaz ama işaret değişir", async () => {
  const env = ortam();
  for (let n = 0; n < 30; n++) await ip(env, { cihaz: cihaz(n), tur: "t" });
  assert.equal(say(env, "cihaz"), 20);
  env.EN_COK_BAYT = 1;
  assert.equal((await ip(env, { k: K1, a: 9, cihaz: cihaz(99), tur: "t" }))[0], 200);
  assert.equal(say(env, "cihaz"), 20);
});

test("cihaz: yalnız yetkili koça ve yalnız oku=1 iken döner", async () => {
  const env = ortam();
  await ip(env, { cihaz: cihaz(1), tur: "t" });
  await oku(env);
  assert.deepEqual((await oku(env, K1, T2))[1].cihazlar, []);
  for (const o of [0, 2]) assert.equal("cihazlar" in (await oku(env, K1, T, { oku: o }))[1], false);
});

test("saklama: cihaz 60, iptal 120 gün", async () => {
  const env = ortam();
  await ip(env, { k: K2, cihaz: cihaz(1), tur: "t" });
  await yen(env);
  env.SIMDI = "2027-02-01T09:00:00Z";
  await oku(env, K2);
  assert.deepEqual([say(env, "cihaz"), say(env, "iptal")], [0, 1]);
  env.SIMDI = "2027-04-05T09:00:00Z";
  await oku(env, K2);
  assert.equal(say(env, "iptal"), 0);
});
