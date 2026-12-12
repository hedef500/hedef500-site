// Öğrenci sayfası (p/) GERÇEK TARAYICIDA uçtan uca sınama (3.75): yerel API (sunucu/calistir.mjs, geçici veritabanı) +
// durağan dosya sunucusu + görünmez Microsoft Edge (DevTools protokolü). Ağ yok; canlı sunucuya dokunmaz.
// node --test bunu çalıştırmaz (adı *.test.mjs değil); elle:  node --no-warnings testler/tarayici_isaret.mjs [ekran.png]
// Sınanan (3.78): boş kutu uyarı verir; 0 gönderilir ve koç kararı bekler; 12 ile işaretlenir; koç reddedince görev kırmızı
// görünür, öğrenci sayıyı düzeltip yeniden gönderir; yapılmadı gri görünür; onaylı görev kilitlidir.
// 3.79: gönderen cihaz bir kez sayılır; kısa bağlantı internetsiz son açılan hâliyle açılır; koç bağlantıyı yenileyince açık
// sayfa da yeniden açılan sayfa da "yenilendi" der, telefondaki kopya silinir.
// Aynı telefonda iki öğrenci: kapalı bağlantıda hafta listesi çizilmez, geçerli bağlantıda yalnız o öğrencininkiler listelenir.
import { spawn } from "node:child_process";
import http from "node:http";
import { readFileSync, mkdtempSync, rmSync, existsSync, writeFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import path from "node:path";
import { deflateRawSync } from "node:zlib";
import os from "node:os";
import { fileURLToPath } from "node:url";

const SITE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const EKRAN = process.argv[2] || "";
const EDGE = ["C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
  "C:/Program Files/Microsoft/Edge/Application/msedge.exe"].find((y) => existsSync(y));
if (!EDGE) { console.error("Microsoft Edge bulunamadı"); process.exit(2); }
const API_PORT = 8791, WEB_PORT = 8790, CDP_PORT = 9333;
const gecici = mkdtempSync(path.join(os.tmpdir(), "h500-tarayici-"));
const vt = path.join(gecici, "isaret.db");
const [yuk] = readFileSync(path.join(SITE, "testler", "ornek_baglanti.txt"), "utf8").split("\n").map((x) => x.trim());
const GOREV = 123, KOD = "tHwhTBk0O7RC7OdU8wEAcA";       // örnek bağlantıda 25 soru hedefli Matematik görevi
const MSG_SIFIR = "0 soru gönderdin";
const bekle = (ms) => new Promise((r) => setTimeout(r, ms));
const surecler = [];

function bitir(kod) {
  for (const s of surecler) { try { s.kill(); } catch { /* zaten kapalı */ } }
  setTimeout(() => { try { rmSync(gecici, { recursive: true, force: true }); } catch { /* Edge dosyayı tutuyor */ } process.exit(kod); }, 800);
}

// ---- yerel API + durağan dosyalar (/api → API'ye aktarılır)
surecler.push(spawn(process.execPath, ["--no-warnings", path.join(SITE, "sunucu", "calistir.mjs")],
  { env: { ...process.env, HEDEF500_DB: vt, PORT: String(API_PORT), HOST: "127.0.0.1" }, stdio: "ignore" }));
const TUR = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml",
  ".png": "image/png", ".woff2": "font/woff2", ".json": "application/json" };
const web = http.createServer((q, y) => {
  if (q.url.startsWith("/api/")) {
    const ic = http.request({ host: "127.0.0.1", port: API_PORT, path: q.url, method: q.method, headers: q.headers }, (r) => {
      y.writeHead(r.statusCode, r.headers); r.pipe(y);
    });
    ic.on("error", () => { y.writeHead(502); y.end(); });
    q.pipe(ic);
    return;
  }
  let yol = decodeURIComponent(q.url.split("?")[0]);
  if (yol.endsWith("/")) yol += "index.html";
  const dosya = path.join(SITE, path.normalize(yol));
  if (!dosya.startsWith(SITE) || !existsSync(dosya)) { y.writeHead(404); y.end(); return; }
  y.writeHead(200, { "content-type": TUR[path.extname(dosya)] || "application/octet-stream", "cache-control": "no-store" });
  y.end(readFileSync(dosya));
}).listen(WEB_PORT, "127.0.0.1");

// ---- görünmez Edge + DevTools protokolü
surecler.push(spawn(EDGE, ["--headless=new", `--remote-debugging-port=${CDP_PORT}`, `--user-data-dir=${path.join(gecici, "edge")}`,
  "--no-first-run", "--no-default-browser-check", "--window-size=420,900", "about:blank"], { stdio: "ignore" }));
let hedef;
for (let i = 0; i < 60 && !hedef; i++) {
  await bekle(250);
  try { hedef = (await (await fetch(`http://127.0.0.1:${CDP_PORT}/json/list`)).json()).find((t) => t.type === "page"); } catch { /* açılıyor */ }
}
if (!hedef) { console.error("Edge DevTools'a bağlanılamadı"); bitir(2); }
const ws = new WebSocket(hedef.webSocketDebuggerUrl);
await new Promise((r) => ws.addEventListener("open", r, { once: true }));
let no = 0;
const yanitlar = new Map();
ws.addEventListener("message", (m) => { const j = JSON.parse(m.data); if (j.id && yanitlar.has(j.id)) { yanitlar.get(j.id)(j); yanitlar.delete(j.id); } });
const cdp = (method, params = {}) => new Promise((r) => { const id = ++no; yanitlar.set(id, r); ws.send(JSON.stringify({ id, method, params })); });
async function js(ifade) {
  const r = await cdp("Runtime.evaluate", { expression: ifade, awaitPromise: true, returnByValue: true });
  if (r.result.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails));
  return r.result.result.value;
}
function kayit() {
  const d = new DatabaseSync(vt, { readOnly: true });
  try { return d.prepare("SELECT tamam, adet, onayli FROM isaret WHERE kod = ? AND gorev = ?").get(KOD, GOREV) || null; }
  catch { return null; } finally { d.close(); }
}
// Koçun kararı (program eşitlemesinin yaptığı gibi) yazılır, öğrenci sayfayı yeniden açar.
async function kararVer(onayli) {
  const d = new DatabaseSync(vt);
  d.prepare("UPDATE isaret SET onayli = ? WHERE kod = ? AND gorev = ?").run(onayli, KOD, GOREV);
  d.close();
  await cdp("Page.reload"); await bekle(1200);
}
async function goruntu(ek) {
  if (!EKRAN) return;
  await js(`document.querySelector('input[data-adet="${GOREV}"]').closest('.gorev-kap').scrollIntoView({ block: 'center' })`);
  await bekle(150);
  const r = await cdp("Page.captureScreenshot", { format: "png" });
  const yol = EKRAN.replace(/\.png$/, "_" + ek + ".png");
  writeFileSync(yol, Buffer.from(r.result.data, "base64"));
  console.log("  ekran görüntüsü:", yol);
}
const durum = () => js(`(() => { const k = document.querySelector('input[data-adet="${GOREV}"]').closest('.gorev-kap');
  const d = k.querySelector('.durum'), z = k.querySelector('.rozet');
  return { yazi: d ? d.textContent : '', rozet: z ? z.textContent : '', sinif: k.className, kilitli: k.querySelector('input').disabled, kutu: k.querySelector('input').value,
  isaretli: k.querySelector('button.gorev').getAttribute('aria-checked') }; })()`);
const yaz = (deger, olay) => js(`(() => { const g = document.querySelector('input[data-adet="${GOREV}"]'); g.value = ${JSON.stringify(deger)};
  g.dispatchEvent(new Event('input', { bubbles: true })); ${olay ? `g.dispatchEvent(new Event('${olay}', { bubbles: true }));` : ""} })()`);
const tikla = () => js(`document.querySelector('input[data-adet="${GOREV}"]').closest('.gorev-kap').querySelector('button.gorev').click()`);

let hata = 0;
function denetle(kosul, ad, ayrinti) { console.log((kosul ? "  ✔ " : "  ✘ ") + ad + (kosul ? "" : "  → " + JSON.stringify(ayrinti))); if (!kosul) hata++; }

try {
  await cdp("Page.enable"); await cdp("Runtime.enable");
  await cdp("Page.navigate", { url: `http://127.0.0.1:${WEB_PORT}/p/#${yuk}` });
  for (let i = 0; i < 80; i++) { await bekle(100); if (await js(`!!document.querySelector('input[data-adet="${GOREV}"]')`)) break; }
  denetle(await js(`!!document.querySelector('input[data-adet="${GOREV}"]')`), "sayfa açıldı, soru kutusu var", null);

  await yaz(""); await tikla(); await bekle(600);
  let d = await durum();
  denetle(d.yazi.includes("0 ile 999") && d.isaretli === "false" && kayit() === null, "boş kutu: sayı uyarısı, kayıt yok", d);

  await yaz("0"); await tikla(); await bekle(900);
  d = await durum();
  let k = kayit();
  denetle(d.yazi.includes(MSG_SIFIR) && d.sinif.includes("sifir") && k && k.tamam === 1 && k.adet === 0, "0 gönderildi, karar bekliyor", { d, k });
  await goruntu("sifir");

  await yaz("12", "change"); await bekle(900);
  d = await durum(); k = kayit();
  denetle(d.isaretli === "true" && !d.sinif.includes("sifir") && k.adet === 12, "12'ye düzeltildi", { d, k });

  await kararVer(2);
  d = await durum();
  denetle(d.rozet.includes("kabul etmedi") && d.sinif.includes("red") && d.isaretli === "false" && !d.kilitli && d.kutu === "12",
    "reddedilen görev kırmızı, kutu açık", d);
  await goruntu("red");
  await yaz("20", "change"); await bekle(700);
  denetle(kayit().adet === 12 && kayit().onayli === 2, "reddedilen görevde sayı kendiliğinden gitmez", kayit());
  await tikla(); await bekle(900);
  d = await durum(); k = kayit();
  denetle(d.isaretli === "true" && !d.sinif.includes("red") && k.adet === 20 && k.onayli === 0 && k.tamam === 1, "yeniden gönderildi, karar kalktı", { d, k });

  await kararVer(2); await tikla(); await bekle(900);
  k = kayit();
  denetle(k.tamam === 1 && k.onayli === 0 && k.adet === 20, "sayı değişmeden de yeniden gönderilir", k);

  await kararVer(3);
  d = await durum();
  denetle(d.rozet.includes("Yapılmadı") && d.sinif.includes("yapilmadi") && !d.kilitli, "yapılmadı gri", d);
  await goruntu("yapilmadi");

  await kararVer(1); await tikla(); await bekle(600);
  d = await durum(); k = kayit();
  denetle(d.rozet.includes("onayladı") && d.kilitli && k.onayli === 1 && k.tamam === 1, "onaylı görev kilitli", { d, k });

  // ---- 3.79: cihaz sayısı ve yenilenen bağlantı (kısa QR)
  const sorgu = (sql) => { const v = new DatabaseSync(vt, { readOnly: true }); try { return v.prepare(sql).all(); } finally { v.close(); } };
  const c = sorgu("SELECT kod, tur, length(c) AS n FROM cihaz");
  denetle(c.length === 1 && c[0].kod === KOD && c[0].tur === "b" && c[0].n === 22, "gönderen cihaz bir kez sayıldı", c);
  denetle(!sorgu("SELECT c FROM cihaz").some((x) => x.c === "") && (await js("localStorage.getItem('h500_cihaz')")) !== sorgu("SELECT c FROM cihaz")[0].c,
    "cihaz kimliğinin kendisi sunucuya gitmez", null);

  const v2 = JSON.parse(readFileSync(path.join(SITE, "testler", "ornek_v2.json"), "utf8"));
  const I = "iiiiiiiiiiiiiiiiiiiiii", Y = "yyyyyyyyyyyyyyyyyyyyyy", T = "TTTTTTTTTTTTTTTTTTTTTT";
  const api = async (yol, g) => (await fetch(`http://127.0.0.1:${API_PORT}/api/${yol}`, { method: "POST", body: JSON.stringify(g) })).status;
  denetle(await api("program", { i: I, y: Y, c: v2.c }) === 200, "kısa bağlantı yüklendi", null);
  const git = async (h) => { await js(`location.hash = ${JSON.stringify(h)}`); await bekle(900); };
  const gorunen = () => js(`({ gorev: document.querySelectorAll('.gorev').length, yen: !document.getElementById('yenilendi').hidden,
    hatalar: ['hata','yok','ag','eski'].filter((x) => !document.getElementById(x).hidden) })`);
  const bag = "#2." + I + "." + v2.anahtar;
  await git(bag);
  let g = await gorunen();
  denetle(g.gorev > 0 && !g.yen, "kısa bağlantı açıldı", g);
  await git("#");
  await cdp("Network.enable");
  await cdp("Network.emulateNetworkConditions", { offline: true, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
  await git(bag);
  g = await gorunen();
  denetle(g.gorev > 0, "internetsiz son açılan hâli açılır", g);
  await cdp("Network.emulateNetworkConditions", { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
  // Aynı telefonda iki öğrenci: geçerli bağlantıda yalnız o öğrencinin haftaları listelenir.
  const BASKA = "bbbbbbbbbbbbbbbbbbbbbb", ESKI = "2.eeeeeeeeeeeeeeeeeeeeee.eeeeeeeeeeeeeeeeeeeeee";
  const haftaYaz = (l) => js(`localStorage.setItem('h500_haftalar', ${JSON.stringify(JSON.stringify(l))})`);
  const liste = () => js(`({ acik: !document.getElementById('haftalarim').hidden, n: document.querySelectorAll('#hafta-listesi li').length,
    kodlar: JSON.parse(localStorage.getItem('h500_haftalar')).map((w) => w.k) })`);
  await git("#");
  await haftaYaz([{ yuk, h: "2026-12-01", k: BASKA }]);
  await git(bag);
  g = await gorunen();
  let l = await liste();
  denetle(g.gorev > 0 && l.kodlar.length === 2 && l.acik && l.n === 1, "iki öğrencili telefonda yalnız açık öğrencinin haftası listelenir", { g, l });
  const kod2 = await js(`JSON.parse(localStorage.getItem('h500_haftalar')).find((w) => w.yuk.startsWith('2.')).k`);
  denetle(await api("yenile", { k: kod2, t: T, programlar: [[I, Y]] }) === 200, "koç bağlantıyı yeniledi", null);
  await js("document.querySelector('button.gorev:not(.kilitli)').click()"); await bekle(900);
  g = await gorunen();
  denetle(g.gorev === 0 && g.yen && !g.hatalar.length, "açık sayfada göreve dokununca: yenilendi", g);
  await cdp("Page.reload"); await bekle(1200);
  g = await gorunen();
  const depo = await js(`({ h: localStorage.getItem('h500_haftalar'), p: localStorage.getItem('hedef500_program') })`);
  denetle(g.gorev === 0 && g.yen && !g.hatalar.length, "yeniden açınca: yenilendi", g);
  denetle(!depo.h.includes(I) && !(depo.p || "").includes(I), "telefondaki kopya silindi", depo);

  // ---- Aynı telefonda iki öğrenci (12.12.2026): kapalı bağlantı açılınca başka öğrencinin haftası gösterilmez
  await haftaYaz([{ yuk: bag.slice(1), h: "2026-12-07", k: kod2 }, { yuk: ESKI, h: "2026-11-30", k: kod2 },
    { yuk, h: "2026-12-01", k: BASKA }]);
  await cdp("Page.reload"); await bekle(1200);
  g = await gorunen();
  l = await liste();
  denetle(g.yen && !l.acik && l.n === 0, "kapalı bağlantıda hafta listesi görünmez", { g, l });
  denetle(l.kodlar.length === 1 && l.kodlar[0] === BASKA, "kapatılan öğrencinin bütün haftaları silinir, ötekininki durur", l);
  if (EKRAN) {
    const r = await cdp("Page.captureScreenshot", { format: "png" });
    writeFileSync(EKRAN.replace(/\.png$/, "_yenilendi.png"), Buffer.from(r.result.data, "base64"));
  }

  // ---- Takma ad ("Bu program kimin?"): yalnız telefonda birden çok öğrenci varken sorulur, sunucuya gitmez
  const cek = async (ad) => { if (!EKRAN) return; const r = await cdp("Page.captureScreenshot", { format: "png" });
    writeFileSync(EKRAN.replace(/\.png$/, "_" + ad + ".png"), Buffer.from(r.result.data, "base64")); };
  const adGor = () => js(`({ sor: document.getElementById('ad-kart').offsetHeight > 0, satir: document.getElementById('ad-satir').offsetHeight > 0,
    yazi: document.getElementById('ad-yazi').textContent, hata: document.getElementById('ad-hata').hidden ? '' : document.getElementById('ad-hata').textContent,
    basliklar: [...document.querySelectorAll('#hafta-listesi h3')].map((x) => x.textContent), adlar: localStorage.getItem('h500_adlar') })`);
  const adYaz = async (ad) => { await js(`(() => { document.getElementById('ad-giris').value = ${JSON.stringify(ad)}; document.getElementById('ad-kaydet').click(); })()`); await bekle(150); };
  {  // önceki adım bu öğrencinin kodunu kapattı: sınama veritabanında yeniden açılır
    const v = new DatabaseSync(vt); v.prepare("DELETE FROM iptal").run(); v.close();
  }
  const bugun = new Date(Date.now() + 3 * 3600e3).toISOString().slice(0, 10);
  const KAPALI = "kkkkkkkkkkkkkkkkkkkkkk";
  const ac = async (l, adlar = {}) => { await js("location.hash = '#'"); await bekle(300); await haftaYaz(l);
    await js(`localStorage.setItem('h500_adlar', ${JSON.stringify(JSON.stringify(adlar))})`); await git("#" + yuk); };
  await ac([]);
  let ad = await adGor();
  denetle(!ad.sor && !ad.satir, "tek öğrencili telefonda ad sorulmaz", ad);
  // İlk öğrenci tek başınayken ad sorulmadı; sayfası sekmede açık dururken ikinci öğrenci başka sekmede açılıp adlandırıldı.
  // İlk öğrencinin sekmesine dönünce ona da sorulur.
  await haftaYaz([{ yuk: ESKI, h: bugun, k: BASKA }, ...JSON.parse(await js("localStorage.getItem('h500_haftalar')"))]);
  await js(`localStorage.setItem('h500_adlar', ${JSON.stringify(JSON.stringify({ [BASKA]: "Ayşe" }))})`);
  await js("document.dispatchEvent(new Event('visibilitychange'))"); await bekle(500);
  ad = await adGor();
  denetle(ad.sor, "ikinci öğrenciden sonra ilk öğrencinin açık sayfasına dönünce ona da ad sorulur", ad);
  await js("document.getElementById('ad-giris').value = 'Al'; document.dispatchEvent(new Event('visibilitychange'))"); await bekle(500);
  denetle(await js("document.getElementById('ad-giris').value") === "Al", "yazılmakta olan ad sekme değişince silinmez", null);
  await adYaz("İnek Şaban");
  await js("document.getElementById('ad-degistir').click()"); await adYaz("Ali");
  ad = await adGor();
  denetle(ad.yazi === "Ali" && !ad.adlar.includes("Şaban"), "yazılan ad sonradan değiştirilir", ad);
  await js("document.getElementById('ad-degistir').click()"); await adYaz("  ");
  ad = await adGor();
  denetle(!ad.sor && ad.yazi === "" && ad.satir, "ad boş bırakılınca silinir, 'Ad yaz' düğmesi kalır", ad);
  denetle(await api("yenile", { k: KAPALI, t: T, programlar: [] }) === 200, "başka bir kod kapatıldı", null);
  await ac([{ yuk: ESKI, h: bugun, k: KAPALI }]);
  ad = await adGor(); l = await liste();
  denetle(!ad.sor && !ad.satir && l.kodlar.length === 1, "eski kodu yenilenmiş tek öğrenciye ad sorulmaz, eski kayıt temizlenir", { ad, l });
  await ac([{ yuk: ESKI, h: bugun, k: BASKA }]);
  ad = await adGor();
  denetle(ad.sor, "ikinci öğrenci varken 'Bu program kimin?' sorulur", ad);
  await cek("ad_sor");
  await adYaz("  Ali  ");
  ad = await adGor();
  denetle(!ad.sor && ad.satir && ad.yazi === "Ali", "yazılan ad üstte görünür", ad);
  await cek("ad_gorunur");
  await cdp("Page.reload"); await bekle(1000);
  ad = await adGor();
  denetle(!ad.sor && ad.yazi === "Ali", "ad yeniden açınca durur, bir daha sorulmaz", ad);
  await js("document.getElementById('ad-degistir').click()");
  await js(`(() => { const d = JSON.parse(localStorage.getItem('h500_adlar')); d[${JSON.stringify(BASKA)}] = 'Ayşe'; localStorage.setItem('h500_adlar', JSON.stringify(d)); })()`);
  await adYaz("ayşe");
  ad = await adGor();
  denetle(ad.sor && ad.hata.includes("başka"), "başka öğrencinin adı ikinci kez kullanılamaz", ad);
  await js("document.getElementById('ad-gec').click()");
  ad = await adGor();
  denetle(!ad.sor && ad.yazi === "Ali", "vazgeçince eski ad kalır", ad);
  await git("#");
  ad = await adGor();
  denetle(!ad.sor && !ad.satir && ad.basliklar.join() === "Ali,Ayşe", "bağlantısız açılışta haftalar adlara göre ayrılır", ad);
  await cek("ad_liste");
  await ac([{ yuk: ESKI, h: bugun, k: BASKA }]);
  await js("document.getElementById('ad-gec').click()");
  await cdp("Page.reload"); await bekle(1000);
  ad = await adGor();
  denetle(!ad.sor && ad.satir, "'Şimdi değil' denince bir daha sorulmaz, 'Ad yaz' düğmesi kalır", ad);
  await js("document.getElementById('ad-degistir').click()");
  await adYaz("<b>x</b>" + "w".repeat(40));
  ad = await adGor();
  denetle(ad.yazi.startsWith("<b>x</b>") && ad.yazi.length === 24 && await js("document.documentElement.scrollWidth <= innerWidth"), "uzun / işaretli ad sayfayı bozmaz", ad);
  await cek("ad_uzun");
  denetle(!sorgu("SELECT * FROM isaret").some((x) => JSON.stringify(x).includes("Ali")), "ad sunucuda yok", null);

  // ---- 3.80: tek QR ile son haftalar. Yenilenen bağlantının yeni QR'ı bir kez açılınca öteki haftalar da listelenir.
  const OL = JSON.parse(readFileSync(path.join(SITE, "testler", "ornek_liste.json"), "utf8"));
  const iL = Buffer.alloc(16, 9).toString("base64url"), tarih = (n) => new Date(Date.now() + 3 * 3600e3 + n * 864e5).toISOString().slice(0, 10);
  const sifrele = async (nesne) => {     // programın biçimi: base64url(nonce + AES-GCM(ham deflate(JSON)))
    const anahtar = await crypto.subtle.importKey("raw", Buffer.from(OL.anahtar, "base64url"), "AES-GCM", false, ["encrypt"]);
    const iv = crypto.getRandomValues(new Uint8Array(12));
    return Buffer.concat([iv, Buffer.from(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, anahtar, deflateRawSync(JSON.stringify(nesne))))]).toString("base64url");
  };
  const kimlik = (n) => Buffer.alloc(16, n).toString("base64url");
  const haftaYuku = (n) => ({ v: 1, k: OL.k, a: "x", h: tarih(n), K: ["Üslü"], E: ["Soru çözümü"], t: [[900 + Math.abs(n), 0, 1, 0, "", 0, 0, 20]], L: [iL, OL.anahtar] });
  for (const [no, n] of [[21, 0], [22, -7], [23, -14], [24, 7]]) await api("program", { i: kimlik(no), y: Y, c: await sifrele(haftaYuku(n)) });
  const H = [[24, 7], [21, 0], [22, -7], [23, -14]].map(([no, n]) => [tarih(n), kimlik(no), OL.anahtar]);
  await js("location.hash = '#'"); await bekle(300); await js("localStorage.clear()");
  await git(`#2.${kimlik(21)}.${OL.anahtar}`);
  l = await liste();
  denetle((await gorunen()).gorev === 1 && l.n === 1, "hafta listesi henüz yoksa sayfa yine açılır", l);
  denetle(await api("program", { i: iL, y: Y, c: await sifrele({ v: 1, k: OL.k, H }) }) === 200, "hafta listesi yüklendi", null);
  await js("localStorage.clear()"); await cdp("Page.reload"); await bekle(1200);
  const dugmeler = () => js("[...document.querySelectorAll('#hafta-listesi button')].map((x) => x.textContent.slice(0, 5))");
  const gg = (n) => tarih(n).slice(8, 10) + "." + tarih(n).slice(5, 7);
  let dg = await dugmeler();
  denetle(dg.join() === [gg(0), gg(-7), gg(-14)].join(), "tek QR açılınca son haftalar yeniden eskiye listelenir, başlamamış hafta görünmez", dg);
  ad = await adGor();
  denetle(!ad.sor && !ad.satir, "aynı öğrencinin haftaları ikinci öğrenci sayılmaz", ad);
  await cek("haftalar");
  await js("document.querySelectorAll('#hafta-listesi button')[1].click()"); await bekle(900);
  g = await gorunen(); dg = await dugmeler();
  denetle(g.gorev === 1 && !g.hatalar.length && dg.length === 3 && (await js("document.getElementById('hafta-bilgi').textContent")).startsWith(gg(-7)),
    "listeden eski hafta açılır", { g, dg });
  await js("document.querySelector('button.gorev').click()"); await bekle(700);
  denetle(sorgu(`SELECT * FROM isaret WHERE kod = '${OL.k}' AND gorev = 907`).length === 1, "eski haftadaki işaret doğru göreve gider", null);
  denetle(await api("yenile", { k: OL.k, t: T, programlar: [iL, kimlik(21), kimlik(22), kimlik(23), kimlik(24)].map((x) => [x, Y]) }) === 200, "bağlantı yenilendi", null);
  await cdp("Page.reload"); await bekle(1200);
  g = await gorunen(); l = await liste();
  denetle(g.yen && l.n === 0 && l.kodlar.length === 0, "yenilenince listeden gelen haftalar da kapanır", { g, l });
} catch (e) {
  console.error(e); hata++;
}
web.close(); ws.close();
console.log(hata ? `TARAYICI SINAMASI: ${hata} HATA` : "tarayici_isaret tamam");
bitir(hata ? 1 : 0);
