// Öğrenci sayfası (p/) GERÇEK TARAYICIDA uçtan uca sınama (3.75): yerel API (sunucu/calistir.mjs, geçici veritabanı) +
// durağan dosya sunucusu + görünmez Microsoft Edge (DevTools protokolü). Ağ yok; canlı sunucuya dokunmaz.
// node --test bunu çalıştırmaz (adı *.test.mjs değil); elle:  node --no-warnings testler/tarayici_isaret.mjs [ekran.png]
// Sınanan: "Çözdüğün soru" 0 iken görev işaretlenemez (uyarı çıkar, sunucuya bir şey gitmez); boş kutu uyarı verir;
// 12 ile işaretlenir; işaretli görevde sayı 0'a çekilirse gönderilmez, kutu kayıtlı sayıya döner.
import { spawn } from "node:child_process";
import http from "node:http";
import { readFileSync, mkdtempSync, rmSync, existsSync, writeFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import path from "node:path";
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
const MSG_SIFIR = "Hiç soru çözmediysen işaretleyemezsin";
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
  try { return d.prepare("SELECT tamam, adet FROM isaret WHERE kod = ? AND gorev = ?").get(KOD, GOREV) || null; }
  catch { return null; } finally { d.close(); }
}
const durum = () => js(`(() => { const k = document.querySelector('input[data-adet="${GOREV}"]').closest('.gorev-kap');
  const d = k.querySelector('.durum'); return { yazi: d ? d.textContent : '', kutu: k.querySelector('input').value,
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

  await yaz("0"); await tikla(); await bekle(600);
  let d = await durum();
  denetle(d.yazi.includes(MSG_SIFIR) && d.isaretli === "false", "0 yazınca işaretlenmiyor, uyarı çıkıyor", d);
  denetle(kayit() === null, "0 ile sunucuya kayıt gitmedi", kayit());

  await yaz(""); await tikla(); await bekle(600);
  d = await durum();
  denetle(d.yazi.includes("1 ile 999") && d.isaretli === "false", "boş kutu: sayı uyarısı", d);

  await yaz("12"); await tikla(); await bekle(900);
  d = await durum();
  const k1 = kayit();
  denetle(d.isaretli === "true" && k1 && k1.tamam === 1 && k1.adet === 12, "12 ile işaretlendi ve kaydedildi", { d, k1 });

  await yaz("0", "change"); await bekle(900);
  d = await durum();
  const k2 = kayit();
  denetle(d.yazi.includes(MSG_SIFIR) && d.kutu === "12" && k2 && k2.adet === 12 && k2.tamam === 1,
    "işaretliyken 0'a çekilince gönderilmedi, kutu 12'ye döndü", { d, k2 });

  if (EKRAN) {
    await yaz("0"); await js(`document.querySelector('input[data-adet="${GOREV}"]').closest('.gorev-kap').scrollIntoView({ block: 'center' })`);
    await yaz("0", "change"); await bekle(300);
    const r = await cdp("Page.captureScreenshot", { format: "png" });
    writeFileSync(EKRAN, Buffer.from(r.result.data, "base64"));
    console.log("  ekran görüntüsü:", EKRAN);
  }
} catch (e) {
  console.error(e); hata++;
}
web.close(); ws.close();
console.log(hata ? `TARAYICI SINAMASI: ${hata} HATA` : "tarayici_isaret tamam");
bitir(hata ? 1 : 0);
