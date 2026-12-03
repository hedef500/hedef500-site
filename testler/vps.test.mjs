// Türkiye sunucusu katmanı (sunucu/calistir.mjs + d1.mjs): gerçek HTTP üstünden uçtan uca.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { d1Ac } from "../sunucu/d1.mjs";
import { sunucuOlustur } from "../sunucu/calistir.mjs";
import { bugunTR } from "../functions/_lib/kurallar.js";

const K = "abcdefghijklmnopqrstuv";

async function ortam(t) {
  const klasor = mkdtempSync(join(tmpdir(), "h500vps-"));
  const yol = join(klasor, "isaret.db");
  let env = { DB: d1Ac(yol, new URL("../sema.sql", import.meta.url)) };
  let sunucu = sunucuOlustur(env);
  await new Promise((c) => sunucu.listen(0, "127.0.0.1", c));
  const adres = () => `http://127.0.0.1:${sunucu.address().port}`;
  const kapat = () => new Promise((c) => sunucu.close(() => { env.DB.kapat(); c(); }));
  t.after(async () => { await kapat(); rmSync(klasor, { recursive: true, force: true }); });
  return {
    adres, yol,
    async yenidenBaslat() {
      await kapat();
      env = { DB: d1Ac(yol, new URL("../sema.sql", import.meta.url)) };
      sunucu = sunucuOlustur(env);
      await new Promise((c) => sunucu.listen(0, "127.0.0.1", c));
    },
  };
}

test("işaret gönder, oku; sunucu yeniden başlayınca veri kalır", async (t) => {
  const o = await ortam(t);
  const d = bugunTR(new Date());
  let r = await fetch(o.adres() + "/api/isaret", {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ k: K, g: 3, d, t: 1, a: 12 }),
  });
  assert.equal(r.status, 200);
  assert.equal(r.headers.get("cache-control"), "no-store");
  assert.equal((await r.json()).ok, true);
  await o.yenidenBaslat();
  r = await fetch(o.adres() + "/api/isaret?k=" + K);
  assert.equal(r.status, 200);
  const j = await r.json();
  assert.equal(j.isaretler.length, 1);
  assert.deepEqual(j.isaretler[0].slice(0, 3), [3, 1, 0]);
  assert.equal(j.isaretler[0][4], 12);
});

test("bilinmeyen yol 404, desteklenmeyen yöntem 405, sondaki / kabul edilir", async (t) => {
  const o = await ortam(t);
  assert.equal((await fetch(o.adres() + "/api/yok")).status, 404);
  assert.equal((await fetch(o.adres() + "/api/isaret", { method: "DELETE" })).status, 405);
  assert.equal((await fetch(o.adres() + "/api/isaret/?k=" + K)).status, 200);
});

test("geçersiz gövde 400, çok büyük gövde 413", async (t) => {
  const o = await ortam(t);
  let r = await fetch(o.adres() + "/api/isaret", { method: "POST", body: "{bozuk" });
  assert.equal(r.status, 400);
  r = await fetch(o.adres() + "/api/cek", { method: "POST", body: "x".repeat(700 * 1024) });
  assert.equal(r.status, 413);
  r = await fetch(o.adres() + "/api/isaret", { method: "POST", body: "x".repeat(2000) });
  assert.equal(r.status, 413); // işleyicinin kendi sınırı (1 KB)
});

test("program: kayıt yokken 404 benzeri yanıt, sunucu çökmez", async (t) => {
  const o = await ortam(t);
  const r = await fetch(o.adres() + "/api/program?i=" + K);
  assert.ok([200, 400, 404].includes(r.status), String(r.status));
  assert.ok(r.headers.get("content-type").startsWith("application/json"));
});
