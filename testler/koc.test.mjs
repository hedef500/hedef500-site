import { test } from "node:test";
import assert from "node:assert/strict";
import { sahteD1 } from "./sahte_d1.mjs";
import { onRequestPost as cekPost } from "../functions/api/cek.js";
import { onRequestPost as isaretPost } from "../functions/api/isaret.js";
import { yetkiOzeti, YETKI_DESENI } from "../functions/_lib/kurallar.js";

const K1 = "abcdefghijklmnopqrstuv";
const K2 = "ABCDEFGHIJKLMNOPQRSTU_";
const T1 = "AAAAAAAAAAAAAAAAAAAAAA";
const T2 = "BBBBBBBBBBBBBBBBBBBBBB";
const SIMDI = "2026-11-30T09:00:00Z";

function ortam() { return { DB: sahteD1(), SIMDI, TEST_MODU: "1" }; }
function post(govde, ham) {
  return new Request("https://x/api", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: ham ?? JSON.stringify(govde),
  });
}
async function cek(env, g) {
  const r = await cekPost({ request: post(g), env });
  return [r.status, await r.json()];
}
async function ip(env, g) {
  const r = await isaretPost({ request: post(g), env });
  return r.status;
}
const yeni = (kodlar, ek = {}) => ({ kodlar, oku: 1, onaylar: [], alinan: [], okunan: [], ...ek });
async function onayli(env, k) {
  const { results } = await env.DB.prepare("SELECT gorev, onayli FROM isaret WHERE kod = ?").bind(k).all();
  return results.map((r) => [r.gorev, r.onayli]);
}

test("yetkiOzeti: SHA-256 hex, desen", async () => {
  assert.equal(await yetkiOzeti("abc"), "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  assert.ok(YETKI_DESENI.test(T1));
  assert.ok(!YETKI_DESENI.test("kisa"));
});

test("ilk gelen kodu sahiplenir, ikinci t yetkisiz", async () => {
  const env = ortam();
  let [s, y] = await cek(env, yeni([[K1, T1]]));
  assert.equal(s, 200); assert.deepEqual(y.yetkisiz, []); assert.deepEqual(y.notlar, []);
  [s, y] = await cek(env, yeni([[K1, T2]]));
  assert.deepEqual(y.yetkisiz, [K1]);
  [s, y] = await cek(env, yeni([[K1, T1]]));
  assert.deepEqual(y.yetkisiz, []);
});

test("yetkisiz kodun onayı yazılmaz, işareti okunmaz", async () => {
  const env = ortam();
  await cek(env, yeni([[K1, T1]]));
  assert.equal(await ip(env, { k: K1, g: 5, d: "2026-11-30", t: 1 }), 200);
  await cek(env, yeni([[K1, T1]], { onaylar: [[K1, 5, "2026-11-30", 1]] }));
  assert.deepEqual(await onayli(env, K1), [[5, 1]]);
  const [, y] = await cek(env, yeni([[K1, T2]], { onaylar: [[K1, 5, "2026-11-30", 0]] }));
  assert.deepEqual(y.yetkisiz, [K1]);
  assert.deepEqual(y.isaretler, []);
  assert.deepEqual(await onayli(env, K1), [[5, 1]]);
  const [, d] = await cek(env, yeni([[K1, T1]]));
  assert.equal(d.isaretler.length, 1);
  assert.equal(d.isaretler[0][0], K1);
});

test("eski biçim: kayıtsız kod bugünkü gibi; kayıtlı kod yok sayılır", async () => {
  const env = ortam();
  await cek(env, yeni([[K1, T1]]));
  await ip(env, { k: K1, g: 5, d: "2026-11-30", t: 1 });
  await ip(env, { k: K2, g: 5, d: "2026-11-30", t: 1 });
  let [s, y] = await cek(env, { kodlar: [K2], onaylar: [[K2, 5, "2026-11-30", 1]] });
  assert.equal(s, 200);
  assert.deepEqual(await onayli(env, K2), [[5, 1]]);
  assert.deepEqual(y.isaretler.map((r) => r[0]), [K2]);
  [s, y] = await cek(env, { kodlar: [K1], onaylar: [[K1, 5, "2026-11-30", 1]] });
  assert.equal(s, 200);
  assert.deepEqual(await onayli(env, K1), [[5, 0]]);
  assert.deepEqual(y.isaretler, []);
  // eski biçimde kod sahiplenilmez
  const { results } = await env.DB.prepare("SELECT kod FROM koc").all();
  assert.deepEqual(results.map((r) => r.kod), [K1]);
});

test("oku=0: kayıt/doğrulama ve onay yazılır, isaret dönmez", async () => {
  const env = ortam();
  await ip(env, { k: K1, g: 5, d: "2026-11-30", t: 1 });
  const [s, y] = await cek(env, yeni([[K1, T1]], { oku: 0, onaylar: [[K1, 5, "2026-11-30", 1]] }));
  assert.equal(s, 200);
  assert.deepEqual(y.isaretler, []);
  assert.deepEqual(y.yetkisiz, []);
  assert.deepEqual(await onayli(env, K1), [[5, 1]]);
  const [, z] = await cek(env, yeni([[K1, T2]], { oku: 0 }));
  assert.deepEqual(z.yetkisiz, [K1]);
});

test("geçersiz istekler 400", async () => {
  const env = ortam();
  const kotu = [
    yeni([[K1, "kisa"]]),
    yeni([[K1, T1, "x"]]),
    yeni([[K1, T1], K2]),
    yeni([[K1, T1]], { alinan: ["a"] }),
    yeni([[K1, T1]], { okunan: [1.5] }),
    yeni([[K1, T1]], { alinan: "x" }),
    yeni([[K1, T1]], { oku: 3 }),
    yeni([[K1, T1]], { oku: "2" }),
    yeni([["kisa", T1]]),
  ];
  for (const g of kotu) assert.equal((await cek(env, g))[0], 400, JSON.stringify(g));
});

test("yeni biçim: boş kodlar + oku alanı da yeni sayılır", async () => {
  const env = ortam();
  const [s, y] = await cek(env, { kodlar: [], oku: 1, onaylar: [] });
  assert.equal(s, 200);
  assert.deepEqual(y, { isaretler: [], notlar: [], yetkisiz: [] });
});
