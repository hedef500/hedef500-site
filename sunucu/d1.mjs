// Türkiye'deki sunucu için D1 API'sinin dosyadaki SQLite (node:sqlite) üstünde karşılığı.
// functions/ altındaki işleyiciler yalnızca prepare().bind().run()/all()/first() kullanır; hepsi burada.
import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";

export function d1Ac(yol, semaYolu) {
  const db = new DatabaseSync(yol);
  db.exec("PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; PRAGMA busy_timeout = 5000;");
  if (semaYolu) db.exec(readFileSync(semaYolu, "utf8")); // CREATE ... IF NOT EXISTS: mevcut veriye dokunmaz
  const hazir = new Map();
  return {
    _db: db,
    prepare(sql) {
      let st = hazir.get(sql);
      if (!st) {
        st = db.prepare(sql);
        hazir.set(sql, st);
      }
      let args = [];
      const nesne = {
        bind(...a) { args = a; return nesne; },
        async run() {
          const r = st.run(...args);
          return { success: true, meta: { changes: Number(r.changes), last_row_id: Number(r.lastInsertRowid) } };
        },
        async all() { return { results: st.all(...args).map((s) => ({ ...s })), success: true }; },
        async first() { const s = st.get(...args); return s ? { ...s } : null; },
      };
      return nesne;
    },
    kapat() { db.close(); },
  };
}
