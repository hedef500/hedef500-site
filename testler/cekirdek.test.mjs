import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  yukuCoz, bugunTR, gunKilitli, gorevTarihi, kuyrukBirlestir, gunAdi, kuyruktanCikar, yukGecerli, cozmeDestekli, gorevIsaretli, soruSayisiGecerli, gonderilecekAdet,
  notSifrele, notCoz, notMetniGecerli, yeniNotKimligi, haftaEkle, haftalarimSec, cihazOzeti, cihazTuru,
  adTemizle, digerKodlar, haftaGruplari, adlariAyikla, adKullaniliyor, listeAdresi, haftaListesiCoz, listeBirlestir,
} from "../p/cekirdek.js";
import { bugunTR as sunucuBugunTR } from "../functions/_lib/kurallar.js";

const [yuk, beklenen] = readFileSync(new URL("./ornek_baglanti.txt", import.meta.url), "utf8").split("\n");

test("yukuCoz: Python yuk_coz ile aynı yapı", async () => {
  assert.deepEqual(await yukuCoz(yuk), JSON.parse(beklenen));
});

test("yukuCoz: bozuk yük reddedilir", async () => {
  await assert.rejects(() => yukuCoz("bozuk!!"));
});

test("bugunTR: UTC+3", () => {
  assert.equal(bugunTR(new Date("2026-11-30T21:30:00Z")), "2026-12-01");
  assert.equal(bugunTR(new Date("2026-11-30T20:59:00Z")), "2026-11-30");
});

test("bugunTR sunucudakiyle aynı", () => {
  for (const s of ["2026-11-30T21:00:00Z", "2026-12-31T20:59:59Z", "2027-01-01T00:00:00Z", "2026-03-01T12:00:00Z"]) {
    assert.equal(bugunTR(new Date(s)), sunucuBugunTR(new Date(s)));
  }
});

test("gunKilitli", () => {
  assert.equal(gunKilitli("2026-12-02", "2026-12-01"), true);
  assert.equal(gunKilitli("2026-12-01", "2026-12-01"), false);
  assert.equal(gunKilitli("2026-11-30", "2026-12-01"), false);
});

test("gorevTarihi", () => {
  assert.equal(gorevTarihi("2026-11-30", 0), "2026-11-30");
  assert.equal(gorevTarihi("2026-11-30", 6), "2026-12-06");
  assert.equal(gorevTarihi("2026-12-28", 6), "2027-01-03");
});

test("gunAdi: gerçek haftaiçi sırasıyla", () => {
  assert.equal(gunAdi("2026-11-30"), "Pazartesi");
  assert.equal(gunAdi("2026-12-06"), "Pazar");
});

test("kuyrukBirlestir: yeni kuyruk kazanır, onaylıya ait atılır", () => {
  const sunucu = new Map([
    [1, { t: 0, onayli: 0, zaman: "2026-11-30T08:00:00.000Z" }],
    [2, { t: 1, onayli: 1, zaman: "2026-11-30T08:00:00.000Z" }],
    [3, { t: 1, onayli: 0, zaman: "2026-11-30T10:00:00.000Z" }],
  ]);
  const kuyruk = [
    { g: 1, t: 1, zaman: "2026-11-30T09:00:00.000Z" }, // daha yeni -> kazanır
    { g: 2, t: 0, zaman: "2026-11-30T09:00:00.000Z" }, // onaylı -> atılır
    { g: 3, t: 0, zaman: "2026-11-30T09:00:00.000Z" }, // sunucu daha yeni -> sunucu kalır
    { g: 4, t: 1, zaman: "2026-11-30T09:00:00.000Z" }, // sunucuda yok
  ];
  const s = kuyrukBirlestir(sunucu, kuyruk);
  assert.equal(s.get(1).t, 1);
  assert.equal(s.get(2).t, 1);
  assert.equal(s.get(2).onayli, 1);
  assert.equal(s.get(3).t, 1);
  assert.equal(s.get(4).t, 1);
  assert.equal(sunucu.get(1).t, 0, "girdi değişmez");
});

test("kuyruktanCikar: aynı (k, g) kayıtları silinir, diğerleri kalır", () => {
  const K = "tHwhTBk0O7RC7OdU8wEAcA";
  // çevrimdışı t=1 kuyruğa girdi; bağlanınca t=0 başarıyla gitti -> bayat t=1 kuyruktan çıkmalı
  const kuyruk = [
    { k: K, g: 121, d: "2026-11-30", t: 1, zaman: "2026-12-01T08:00:00.000Z" },
    { k: K, g: 122, d: "2026-11-30", t: 1, zaman: "2026-12-01T08:00:00.000Z" },
    { k: "BBBBBBBBBBBBBBBBBBBBBB", g: 121, d: "2026-11-30", t: 1, zaman: "2026-12-01T08:00:00.000Z" },
  ];
  const s = kuyruktanCikar(kuyruk, K, 121);
  assert.deepEqual(s.map((x) => [x.k, x.g]), [[K, 122], ["BBBBBBBBBBBBBBBBBBBBBB", 121]]);
  assert.equal(kuyruk.length, 3, "girdi değişmez");
});

test("yukGecerli", async () => {
  const iyi = await yukuCoz(yuk);
  assert.equal(yukGecerli(iyi), true);
  assert.equal(yukGecerli({ ...iyi, h: "2026-13-45" }), false);
  assert.equal(yukGecerli({ ...iyi, h: "bozuk" }), false);
  assert.equal(yukGecerli({ ...iyi, k: "kisa" }), false);
  assert.equal(yukGecerli({ ...iyi, t: undefined }), false);
  assert.equal(yukGecerli({ ...iyi, K: undefined }), false);
  assert.equal(yukGecerli(null), false);
});

test("cozmeDestekli: DecompressionStream / deflate-raw yoksa false", () => {
  assert.equal(cozmeDestekli(), true, "Node 24 destekler");
  assert.equal(cozmeDestekli({}), false);
  assert.equal(cozmeDestekli({ DecompressionStream: class { constructor(b) { if (b !== "gzip") throw new TypeError(b); } } }), false);
  assert.equal(cozmeDestekli({ DecompressionStream: class { constructor() {} } }), true);
});

test("gorevIsaretli: koç onayı öğrenci işaretlemese de işaretli gösterir", () => {
  assert.equal(gorevIsaretli({ t: 0, onayli: 1 }), true);
  assert.equal(gorevIsaretli({ t: 1, onayli: 0 }), true);
  assert.equal(gorevIsaretli({ t: 0, onayli: 0 }), false);
  assert.equal(gorevIsaretli(undefined), false);
});

test("öğrenci sayfası: eski tarayıcı iletisi ve gizlilik metni (tasarım 6.8)", () => {
  const html = readFileSync(new URL("../p/index.html", import.meta.url), "utf8");
  assert.match(html, /id="eski"[^>]*hidden>Tarayıcın bu sayfayı açmak için çok eski\. Telefonundaki tarayıcıyı güncelle ya da başka bir tarayıcıyla aç\.</);
  const alt = html.slice(html.indexOf("<footer"), html.indexOf("</footer>"));
  for (const parca of ["rastgele bir kod", "görevin numarası ve günü", "koçunun kararı (onaylandı, kabul edilmedi, yapılmadı)", "çözülen soru sayısı", "işaret zamanı",
    "son değişiklikten 60 gün sonra", "IP adresi", "kaydedilmez"]) assert.ok(alt.includes(parca), parca);
  assert.ok(!/mesaj/i.test(alt), "mesajdan söz edilmez (Aşama 2)");
  const site = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  assert.ok(site.includes("son değişiklikten 60 gün sonra silinir"));
  assert.ok(site.includes("görev numarası ve günü (tarih)"));
});

test("soruSayisiGecerli: yalnız 0-999 tam sayı metni kabul edilir", () => {
  assert.equal(soruSayisiGecerli("30"), 30);
  assert.equal(soruSayisiGecerli(" 45 "), 45);
  assert.equal(soruSayisiGecerli("0"), 0);
  assert.equal(soruSayisiGecerli("999"), 999);
  assert.equal(soruSayisiGecerli("007"), 7);
  for (const k of ["", "  ", "abc", "-1", "1000", "12.5", "1,5", "1e2", "+5", "0x10", "٣", null, undefined, 30]) {
    assert.equal(soruSayisiGecerli(k), null, String(k));
  }
});

test("kuyrukBirlestir: adet sunucudan gelir, kuyruktaki a kazanır", () => {
  const sunucu = new Map([
    [1, { t: 1, onayli: 0, zaman: "2026-11-30T08:00:00.000Z", adet: 20 }],
    [2, { t: 1, onayli: 1, zaman: "2026-11-30T08:00:00.000Z", adet: 30 }],
  ]);
  const kuyruk = [
    { g: 1, t: 1, a: 35, zaman: "2026-11-30T09:00:00.000Z" },
    { g: 2, t: 1, a: 99, zaman: "2026-11-30T09:00:00.000Z" },
    { g: 3, t: 1, zaman: "2026-11-30T09:00:00.000Z" },
  ];
  const s = kuyrukBirlestir(sunucu, kuyruk);
  assert.equal(s.get(1).adet, 35);
  assert.equal(s.get(2).adet, 30, "onaylıda sunucu adedi kalır");
  assert.equal(s.get(3).adet, null);
});

test("gonderilecekAdet: yazılmış ama gönderilmemiş sayıyı yakalar", () => {
  assert.equal(gonderilecekAdet("45", { t: 1, onayli: 0, adet: 30 }), 45);   // işaretli, sunucuda 30
  assert.equal(gonderilecekAdet("30", { t: 1, onayli: 0, adet: 30 }), null); // aynı: gönderilecek yok
  assert.equal(gonderilecekAdet("30", { t: 1, onayli: 0, adet: null }), 30); // sayısız işaretin üstüne sayı
  assert.equal(gonderilecekAdet("45", { t: 0, onayli: 0 }), null);           // işaretsiz: yalnız taslak
  assert.equal(gonderilecekAdet("45", { t: 1, onayli: 1, adet: 30 }), null); // onaylı: kilitli
  assert.equal(gonderilecekAdet("abc", { t: 1, onayli: 0, adet: 30 }), null);
  assert.equal(gonderilecekAdet("1000", { t: 1, onayli: 0, adet: 30 }), null);
  assert.equal(gonderilecekAdet("45", undefined), null);
  assert.equal(gonderilecekAdet("0", { t: 1, onayli: 0, adet: 30 }), 0);     // 3.78: 0 da gönderilir
  assert.equal(gonderilecekAdet("0", { t: 1, onayli: 0, adet: 0 }), null);
  assert.equal(gonderilecekAdet("45", { t: 1, onayli: 2, adet: 30 }), null); // reddedilen: yalnız dokununca gider
});

// ---- kısa QR (v2): "#2.<i>.<anahtar>", şifreli veri /api/program'dan gelir
import { v2Ayir, sifreCoz, hamYukuCoz } from "../p/cekirdek.js";
import { readFileSync as _oku } from "node:fs";

test("v2Ayir: kısa bağlantıyı ayırır, bozuk biçimde null", () => {
  const i = "abcdefghijklmnopqrstuv", a = "ABCDEFGHIJKLMNOPQRSTU_";
  assert.deepEqual(v2Ayir(`2.${i}.${a}`), { i, a });
  for (const h of ["", "2.", `2.${i}`, `2.${i}.kisa`, `3.${i}.${a}`, `2.${i}.${a}.x`, "fY7PTsJAEIdfZTPnrdlukSI3io00RYugImkaspY"]) {
    assert.equal(v2Ayir(h), null, h);
  }
});

test("v2: Python'un şifrelediği yük JS'te çözülür ve v1 ile aynı sonucu verir", async () => {
  const o = JSON.parse(_oku(new URL("./ornek_v2.json", import.meta.url), "utf8"));
  const d = await hamYukuCoz(await sifreCoz(o.anahtar, o.c));
  assert.deepEqual(d, await yukuCoz(o.v1));
  await assert.rejects(() => sifreCoz("AAAAAAAAAAAAAAAAAAAAAA", o.c));          // yanlış anahtar
});

// son denetim I3: ağ sorunu "kayıt yok" sayılmaz (öğrenciye boşuna "yeni bağlantı iste" denmesin)
import { programYanitTuru } from "../p/cekirdek.js";
test("programYanitTuru: 200 tamam, 404/400 yok, ağ / 5xx / 429 ağ", () => {
  assert.equal(programYanitTuru(200), "tamam");
  assert.equal(programYanitTuru(404), "yok");
  assert.equal(programYanitTuru(400), "yok");
  for (const s of [0, 429, 500, 502, 503, null, undefined]) assert.equal(programYanitTuru(s), "ag", String(s));
});

// 3.54 (kullanıcı): sayı kutusu yalnız rakam, en çok 3 hane (9999 ve yapıştırılan metin girilemesin)
import { sayiTemizle, gorevDurumu } from "../p/cekirdek.js";
test("sayiTemizle: rakam dışını atar, en çok 3 hane", () => {
  assert.equal(sayiTemizle("9999"), "999");
  assert.equal(sayiTemizle("abc12x3"), "123");
  assert.equal(sayiTemizle("  45 soru"), "45");
  assert.equal(sayiTemizle("merhaba"), "");
  assert.equal(sayiTemizle("-5"), "5");
  assert.equal(sayiTemizle("٣٤"), "");            // yalnız 0-9
  assert.equal(sayiTemizle(undefined), "");
});

// 3.54 (kullanıcı): koçun onayı öğrencinin işaretinden ayırt edilsin
test("gorevDurumu: onayli > bekliyor > bos", () => {
  assert.equal(gorevDurumu({ t: 1, onayli: 1 }), "onayli");
  assert.equal(gorevDurumu({ t: 0, onayli: 1 }), "onayli");      // koç kendisi Tamamlandı yaptı
  assert.equal(gorevDurumu({ t: 1, onayli: 0 }), "bekliyor");
  assert.equal(gorevDurumu({ t: 0, onayli: 0 }), "bos");
  assert.equal(gorevDurumu(undefined), "bos");
  // 3.78: koç kararları ve 0 soru
  assert.equal(gorevDurumu({ t: 1, onayli: 2, adet: 20 }), "red");
  assert.equal(gorevDurumu({ t: 0, onayli: 2 }), "red");
  assert.equal(gorevDurumu({ t: 1, onayli: 3, adet: 0 }), "yapilmadi");
  assert.equal(gorevDurumu({ t: 1, onayli: 0, adet: 0 }), "sifir");
  assert.equal(gorevDurumu({ t: 1, onayli: 1, adet: 0 }), "onayli");
  for (const o of [2, 3]) assert.equal(gorevIsaretli({ t: 1, onayli: o }), false);
  assert.equal(gorevIsaretli({ t: 1, onayli: 0, adet: 0 }), true);
});

test("kuyrukBirlestir (3.78): internetsizken gönderilen düzeltme reddedilmiş görevin önüne geçer", () => {
  const s = new Map([[1, { t: 1, onayli: 2, zaman: "2026-11-30T08:00:00.000Z", adet: 5 }]]);
  const yeni = { k: "x", g: 1, t: 1, a: 20, zaman: "2026-11-30T09:00:00.000Z" };
  assert.deepEqual(kuyrukBirlestir(s, [yeni]).get(1), { t: 1, onayli: 0, zaman: yeni.zaman, adet: 20 });
  assert.equal(kuyrukBirlestir(s, [{ ...yeni, zaman: "2026-11-30T07:00:00.000Z" }]).get(1).onayli, 2);
});

const A64 = (b) => Buffer.from(b).toString("base64url");

test("not şifrele/çöz gidiş-dönüş; AAD farklı tarihte çözülmez", async () => {
  const a = A64(new Uint8Array(16).fill(7));
  const kod = "K".repeat(22);
  const c = await notSifrele(a, kod, "2026-11-30", "2026-12-01", "Merhaba öğretmenim ğüşiçö");
  assert.equal(await notCoz(a, kod, "2026-11-30", "2026-12-01", c), "Merhaba öğretmenim ğüşiçö");
  await assert.rejects(() => notCoz(a, kod, "2026-11-30", "2026-12-02", c));
  await assert.rejects(() => notCoz(a, kod, "2026-12-07", "2026-12-01", c));
  await assert.rejects(() => notCoz(A64(new Uint8Array(16).fill(8)), kod, "2026-11-30", "2026-12-01", c));
  assert.notEqual(c, await notSifrele(a, kod, "2026-11-30", "2026-12-01", "Merhaba öğretmenim ğüşiçö")); // rastgele nonce
});

test("ornek_not.json: sabit nonce ile notSifrele beklenen c'yi verir", async () => {
  const o = JSON.parse(readFileSync(new URL("./ornek_not.json", import.meta.url), "utf8"));
  const nonce = new Uint8Array(Buffer.from(o.nonce, "base64url"));
  assert.equal(nonce.length, 12);
  assert.equal(await notSifrele(o.a, o.kod, o.hafta, o.tarih, o.metin, nonce), o.c);
  assert.equal(await notCoz(o.a, o.kod, o.hafta, o.tarih, o.c), o.metin);
});

test("notMetniGecerli: '' ve 501 kr. false, '  a ' true", () => {
  assert.equal(notMetniGecerli(""), false);
  assert.equal(notMetniGecerli("   "), false);
  assert.equal(notMetniGecerli("x".repeat(501)), false);
  assert.equal(notMetniGecerli("x".repeat(500)), true);
  assert.equal(notMetniGecerli("  a "), true);
  assert.equal(notMetniGecerli(null), false);
});

test("yeniNotKimligi: 22 karakter base64url, her seferinde farklı", () => {
  const a = yeniNotKimligi(), b = yeniNotKimligi();
  assert.match(a, /^[A-Za-z0-9_-]{22}$/);
  assert.notEqual(a, b);
});

import { eskiNotlariAyikla } from "../p/cekirdek.js";

test("eskiNotlariAyikla: 70 günden eski ve bozuk anahtarlı notlar atılır, değişiklik yoksa null", () => {
  const K = "K".repeat(22);
  const depo = {
    [K + "|2026-12-01"]: [{ n: "a" }],
    [K + "|2026-09-23"]: [{ n: "b" }],   // tam 70 gün önce: kalır
    [K + "|2026-09-22"]: [{ n: "c" }],   // 71 gün önce: atılır
    bozuk: [{ n: "d" }],
  };
  assert.deepEqual(eskiNotlariAyikla(depo, "2026-12-02"), {
    [K + "|2026-12-01"]: [{ n: "a" }],
    [K + "|2026-09-23"]: [{ n: "b" }],
  });
  assert.equal(eskiNotlariAyikla({ [K + "|2026-12-01"]: [] }, "2026-12-02"), null);
  assert.equal(eskiNotlariAyikla({}, "2026-12-02"), null);
});

// Haftalarım: liste öğrenciye göre (aynı telefonda birden çok öğrencinin bağlantısı açılabilir)
const KA = "A".repeat(22), KB = "B".repeat(22);
test("haftaEkle: farklı öğrencilerin aynı tarihli haftaları birbirinin yerine geçmez", () => {
  let l = haftaEkle([], "y1", "2026-11-30", KA, "t1");
  l = haftaEkle(l, "y2", "2026-11-30", KB, "t2");
  assert.deepEqual(l.map((x) => x.yuk), ["y2", "y1"]);
  l = haftaEkle(l, "y3", "2026-11-30", KA, "t3");            // aynı öğrenci + aynı hafta: yenisi eskinin yerine
  assert.deepEqual(l.map((x) => x.yuk), ["y3", "y2"]);
  l = haftaEkle(l, "y2", "2026-11-30", KB, "t4");            // aynı bağlantı yeniden: başa gelir, kod eklenir
  assert.deepEqual(l.map((x) => [x.yuk, x.k]), [["y2", KB], ["y3", KA]]);
  assert.equal(haftaEkle(l, "y9", "2026-12-07", KA, "t", 2).length, 2);
});

test("haftaEkle: kodsuz eski kayıt aynı bağlantı açılınca kod alır, başka kayıt silinmez", () => {
  const eski = [{ yuk: "e1", h: "2026-12-01", eklenme: "t0" }, { yuk: "e2", h: "2026-11-30", eklenme: "t0" }, null];
  const l = haftaEkle(eski, "e2", "2026-11-30", KA, "t1");
  assert.deepEqual(l.map((x) => [x.yuk, x.k]), [["e2", KA], ["e1", undefined]]);
});

test("haftalarimSec: açık haftanın öğrencisininkiler; hafta açık değilse hepsi", () => {
  const l = [{ yuk: "a1", h: "2026-11-30", k: KA }, { yuk: "b1", h: "2026-12-01", k: KB },
             { yuk: "e1", h: "2026-12-01" }, { yuk: 5, h: "x" }, null];
  assert.deepEqual(haftalarimSec(l, KA).map((x) => x.yuk), ["a1"]);
  assert.deepEqual(haftalarimSec(l, KB).map((x) => x.yuk), ["b1"]);
  assert.deepEqual(haftalarimSec(l, null).map((x) => x.yuk), ["a1", "b1", "e1"]);
  assert.deepEqual(haftalarimSec(undefined, KA), []);
});

// Takma ad: aynı telefonda birden çok öğrenci (ad yalnız telefonda durur)
test("adTemizle: boşluklar sadeleşir, en çok 24 karakter", () => {
  assert.equal(adTemizle("  Küçük \n  kızım "), "Küçük kızım");
  assert.equal(adTemizle("   "), "");
  assert.equal(adTemizle(null), "");
  assert.equal(adTemizle("a".repeat(40)).length, 24);
  assert.equal(adTemizle("a".repeat(23) + "😀😀"), "a".repeat(23) + "😀");   // emoji ortadan bölünmez
});

test("digerKodlar: son 60 günde haftası olan öteki öğrenciler, tekrarsız; kodsuz kayıt sayılmaz", () => {
  const KC = "C".repeat(22);
  const l = [{ yuk: "a", h: "2026-12-07", k: KA }, { yuk: "b", h: "2026-12-07", k: KB }, { yuk: "b2", h: "2026-11-30", k: KB },
    { yuk: "c", h: "2026-10-01", k: KC }, { yuk: "d", h: "2026-12-07" }, null];
  assert.deepEqual(digerKodlar(l, KA, "2026-12-12"), [KB]);
  assert.deepEqual(digerKodlar(l, null, "2026-12-12"), [KA, KB]);
  assert.deepEqual(digerKodlar([l[0]], KA, "2026-12-12"), []);
});

test("haftaGruplari: öğrenciye göre ayrılır, kodu bilinmeyenler en sonda", () => {
  const l = [{ yuk: "x", h: "2026-12-07" }, { yuk: "b", h: "2026-12-07", k: KB }, { yuk: "a", h: "2026-12-07", k: KA },
    { yuk: "b2", h: "2026-11-30", k: KB }];
  assert.deepEqual(haftaGruplari(l).map((g) => [g.k, g.haftalar.map((w) => w.yuk)]), [[KB, ["b", "b2"]], [KA, ["a"]], [null, ["x"]]]);
  assert.deepEqual(haftaGruplari([]), []);
});

test("adlariAyikla: listede haftası kalmayan öğrencinin adı silinir; değişiklik yoksa null", () => {
  const l = [{ yuk: "a", h: "2026-12-07", k: KA }];
  assert.deepEqual(adlariAyikla({ [KA]: "Ali", [KB]: "Ayşe" }, l), { [KA]: "Ali" });
  assert.equal(adlariAyikla({ [KA]: "" }, l), null);
});

test("adKullaniliyor: aynı ad başka öğrencide (büyük/küçük harf Türkçe)", () => {
  const adlar = { [KA]: "IŞIL", [KB]: "" };
  assert.equal(adKullaniliyor(adlar, KB, "ışıl"), true);
  assert.equal(adKullaniliyor(adlar, KA, "ışıl"), false);
  assert.equal(adKullaniliyor(adlar, KA, ""), false);
});

// 3.80: tek QR ile son haftalar — öğrencinin şifreli hafta listesi (örnek, programın kendisiyle üretildi)
const OL = JSON.parse(readFileSync(new URL("./ornek_liste.json", import.meta.url), "utf8"));
test("haftaListesiCoz: programın ürettiği liste çözülür; başka öğrencininki, bozuk satır ve yanlış anahtar alınmaz", async () => {
  assert.deepEqual(await haftaListesiCoz(OL.anahtar, OL.c, OL.k), OL.H);
  assert.equal(await haftaListesiCoz(OL.anahtar, OL.c, KA), null);
  assert.equal(await haftaListesiCoz("A".repeat(22), OL.c, OL.k), null);
  assert.equal(await haftaListesiCoz(OL.anahtar, OL.hafta, OL.k), null);          // liste değil, haftalık program
  assert.equal(await haftaListesiCoz(OL.anahtar, "bozuk", OL.k), null);
});

test("listeAdresi: haftanın yükündeki L; yoksa ya da bozuksa null", () => {
  assert.deepEqual(listeAdresi({ L: [KA, KB] }), { i: KA, a: KB });
  for (const L of [undefined, null, [], [KA], [KA, 5], ["x", KB], "x"]) assert.equal(listeAdresi({ L }), null);
});

test("listeBirlestir: eksik haftalar eklenir; başlamamış hafta, var olan hafta ve bozuk satır eklenmez", () => {
  const l = [{ yuk: "v1", h: "2026-12-07", k: KA, eklenme: "t0" }, { yuk: "b", h: "2026-11-30", k: KB, eklenme: "t0" }];
  const H = [["2026-12-14", KA, KB], ["2026-12-07", KA, KB], ["2026-11-30", KB, KA], ["bozuk", KA, KB], ["2026-11-23", "x", KB], null];
  const y = listeBirlestir(l, KA, H, "2026-12-12", "t1");
  assert.deepEqual(y, [...l, { yuk: "2." + KB + "." + KA, h: "2026-11-30", k: KA, eklenme: "t1" }]);
  assert.equal(listeBirlestir(y, KA, H, "2026-12-12", "t2"), null);               // yeni bir şey yok
  assert.equal(listeBirlestir(y, KA, H, "2026-12-14", "t2").length, 4);           // günü gelen hafta görünür
  assert.equal(listeBirlestir(l, KA, H, "2026-12-12", "t1", 2), null);            // yer yoksa var olanlar atılmaz
});

test("haftaGruplari: öğrencinin haftaları yeniden eskiye sıralanır", () => {
  const l = [{ yuk: "a", h: "2026-11-30", k: KA }, { yuk: "b", h: "2026-12-07", k: KA }, { yuk: "c", h: "2026-11-23", k: KA }];
  assert.deepEqual(haftaGruplari(l)[0].haftalar.map((w) => w.yuk), ["b", "a", "c"]);
});

test("cihazOzeti: aynı cihaz + öğrenci aynı, başka öğrencide farklı; 22 karakter, kimliği içermez", async () => {
  const a = await cihazOzeti("kimlik", "k1");
  assert.match(a, /^[A-Za-z0-9_-]{22}$/);
  assert.equal(a, await cihazOzeti("kimlik", "k1"));
  assert.notEqual(a, await cihazOzeti("kimlik", "k2"));
  assert.notEqual(a, await cihazOzeti("baska", "k1"));
});

test("cihazTuru: telefon / tablet t, bilgisayar b", () => {
  const ua = (userAgent, ek = {}) => cihazTuru({ userAgent, ...ek });
  assert.equal(ua("Mozilla/5.0 (Linux; Android 14; SM-A546E) Chrome/130 Mobile Safari/537.36"), "t");
  assert.equal(ua("Mozilla/5.0 (Linux; Android 13; SM-X200) Chrome/130 Safari/537.36"), "t");
  assert.equal(ua("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)"), "t");
  assert.equal(ua("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)", { maxTouchPoints: 5 }), "t");
  assert.equal(ua("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)", { maxTouchPoints: 0 }), "b");
  assert.equal(ua("Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/130"), "b");
  assert.equal(cihazTuru(undefined), "b");
});

test("programYanitTuru: 410 yenilendi", () => {
  assert.deepEqual([200, 410, 404, 400, 500].map(programYanitTuru), ["tamam", "yenilendi", "yok", "yok", "ag"]);
});
