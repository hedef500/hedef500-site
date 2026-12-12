// /api/program: kısa QR'nin şifreli haftalık programı (sunucu içeriği okuyamaz; yalnızca saklar).
import { test } from "node:test";
import assert from "node:assert/strict";
import { sahteD1 } from "./sahte_d1.mjs";
import { onRequestPost, onRequestGet } from "../functions/api/program.js";

const I = "abcdefghijklmnopqrstuv";
const Y = "ABCDEFGHIJKLMNOPQRSTU_";
const Y2 = "zzzzzzzzzzzzzzzzzzzzzz";
const SIMDI = "2026-12-02T09:00:00Z";

function ortam(db = sahteD1(), simdi = SIMDI) { return { DB: db, SIMDI: simdi, TEST_MODU: "1" }; }
async function yaz(env, g, ham) {
  const r = await onRequestPost({
    request: new Request("https://x/api/program", {
      method: "POST", headers: { "content-type": "application/json" }, body: ham ?? JSON.stringify(g),
    }), env,
  });
  return [r.status, await r.json()];
}
async function oku(env, i) {
  const r = await onRequestGet({ request: new Request("https://x/api/program?i=" + i), env });
  return [r.status, await r.json()];
}

test("ilk yazma kaydı oluşturur, okuma aynı veriyi verir", async () => {
  const env = ortam();
  const [s, j] = await yaz(env, { i: I, y: Y, c: "QUJD" });
  assert.equal(s, 200); assert.equal(j.ok, true);
  const [s2, j2] = await oku(env, I);
  assert.equal(s2, 200); assert.equal(j2.c, "QUJD"); assert.equal(j2.zaman, j.zaman);
});

test("aynı yazma belgesiyle güncellenir, farklı belge 403 ve veri değişmez", async () => {
  const env = ortam();
  await yaz(env, { i: I, y: Y, c: "QUJD" });
  assert.equal((await yaz(env, { i: I, y: Y, c: "REVG" }))[0], 200);
  assert.equal((await oku(env, I))[1].c, "REVG");
  const [s, j] = await yaz(env, { i: I, y: Y2, c: "WFla" });
  assert.equal(s, 403); assert.equal(j.hata, "yetki");
  assert.equal((await oku(env, I))[1].c, "REVG");
});

test("geçersiz biçimler 400, büyük gövde 413", async () => {
  const env = ortam();
  for (const g of [{ i: "kisa", y: Y, c: "QUJD" }, { i: I, y: "x", c: "QUJD" }, { i: I, y: Y, c: "" },
    { i: I, y: Y, c: "a+b/" }, { i: I, y: Y, c: "A".repeat(24001) }, { i: I, y: Y }, null]) {
    assert.equal((await yaz(env, g))[0], 400, JSON.stringify(g)?.slice(0, 60));
  }
  assert.equal((await yaz(env, null, "{bozuk"))[0], 400);
  assert.equal((await yaz(env, null, JSON.stringify({ i: I, y: Y, c: "A".repeat(30000) })))[0], 413);
  assert.equal((await yaz(env, { i: I, y: Y, c: "A".repeat(24000) }))[0], 200);
  assert.equal((await oku(env, "bozuk"))[0], 400);
});

test("olmayan kayıt 404; 60 günden eski kayıt silinir", async () => {
  const db = sahteD1();
  assert.equal((await oku(ortam(db), I))[0], 404);
  await yaz(ortam(db), { i: I, y: Y, c: "QUJD" });
  assert.equal((await oku(ortam(db, "2027-01-30T09:00:00Z"), I))[0], 200);   // 59 gün
  const [s, j] = await oku(ortam(db, "2027-02-02T09:00:00Z"), I);          // 62 gün
  assert.equal(s, 404); assert.equal(j.hata, "yok");
});

test("istek başına sabit sorgu sayısı", async () => {
  const db = sahteD1(); const env = ortam(db);
  db.sorgu = 0; await yaz(env, { i: I, y: Y, c: "QUJD" }); const a = db.sorgu;
  db.sorgu = 0; await yaz(env, { i: I, y: Y2, c: "QUJD" }); const b = db.sorgu;
  db.sorgu = 0; await oku(env, I); const c = db.sorgu;   // yazmada + veritabanı boyutu (3.78)
  assert.ok(a <= 4 && b <= 4 && c <= 2, [a, b, c]);
});
