// hedef500.tr /api/* — Türkiye'deki sunucuda functions/api/*.js işleyicilerini değiştirmeden çalıştırır.
// Caddy statik dosyaları sunar ve /api/* isteklerini buraya (127.0.0.1:8787) iletir.
// Günlük TUTULMAZ: istek, IP ya da içerik hiçbir yere yazılmaz (gizlilik metni: kalıcı ziyaretçi günlüğü yok).
import http from "node:http";
import { pathToFileURL } from "node:url";
import { realpathSync } from "node:fs";
import { d1Ac } from "./d1.mjs";
import * as isaret from "../functions/api/isaret.js";
import * as not from "../functions/api/not.js";
import * as program from "../functions/api/program.js";
import * as cek from "../functions/api/cek.js";
import * as yenile from "../functions/api/yenile.js";

const YOLLAR = new Map([["/api/isaret", isaret], ["/api/not", not], ["/api/program", program], ["/api/cek", cek],
  ["/api/yenile", yenile]]);
const GOVDE_SINIRI = 600 * 1024; // en büyük işleyici sınırı (cek: 512 KB) + pay

function json(res, durum, nesne) {
  res.writeHead(durum, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" });
  res.end(JSON.stringify(nesne));
}

function govdeAl(req) {
  return new Promise((coz, reddet) => {
    const parcalar = [];
    let boy = 0;
    req.on("data", (p) => {
      boy += p.length;
      if (boy > GOVDE_SINIRI) { reddet(new Error("buyuk")); req.destroy(); return; }
      parcalar.push(p);
    });
    req.on("end", () => coz(Buffer.concat(parcalar)));
    req.on("error", reddet);
  });
}

export function sunucuOlustur(env) {
  return http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url, "https://hedef500.tr");
      const modul = YOLLAR.get(url.pathname.replace(/\/+$/, ""));
      if (!modul) return json(res, 404, { hata: "yok" });
      const yontem = (req.method || "GET").toUpperCase();
      const isleyici = modul["onRequest" + yontem[0] + yontem.slice(1).toLowerCase()];
      if (!isleyici) return json(res, 405, { hata: "yontem" });

      const basliklar = new Headers();
      if (req.headers["content-type"]) basliklar.set("content-type", req.headers["content-type"]);
      let govde;
      if (yontem !== "GET" && yontem !== "HEAD") {
        const bildirilen = Number(req.headers["content-length"]);
        if (Number.isFinite(bildirilen) && bildirilen > GOVDE_SINIRI) return json(res, 413, { hata: "buyuk" });
        try {
          govde = await govdeAl(req);
        } catch {
          if (!res.headersSent) json(res, 413, { hata: "buyuk" });
          return;
        }
        basliklar.set("content-length", String(govde.length));
      }
      const request = new Request(url, { method: yontem, headers: basliklar, body: govde });
      const r = await isleyici({ request, env, params: {}, waitUntil() {}, next() {} });
      const bas = {};
      r.headers.forEach((v, k) => { bas[k] = v; });
      res.writeHead(r.status, bas);
      res.end(Buffer.from(await r.arrayBuffer()));
    } catch {
      if (!res.headersSent) json(res, 500, { hata: "sunucu" });
      else res.end();
    }
  });
}

// Sunucuda /opt/hedef500/guncel bir bağdır; Node ana modülün bağını çözer, argv[1] çözmez → gerçek yollar karşılaştırılır.
if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  const vt = process.env.HEDEF500_DB || "/var/lib/hedef500/isaret.db";
  const env = { DB: d1Ac(vt, new URL("../sema.sql", import.meta.url)) };
  const sunucu = sunucuOlustur(env);
  sunucu.listen(Number(process.env.PORT || 8787), process.env.HOST || "127.0.0.1");
  const kapat = () => sunucu.close(() => { env.DB.kapat(); process.exit(0); });
  process.on("SIGTERM", kapat);
  process.on("SIGINT", kapat);
}
