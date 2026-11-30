// D1 API'sini node:sqlite üstünde taklit eder (yalnızca testler için).
import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";

const SEMA = new URL("../sema.sql", import.meta.url);

export function sahteD1() {
  const db = new DatabaseSync(":memory:");
  db.exec(readFileSync(SEMA, "utf8"));
  const d1 = {
    _db: db,
    sorgu: 0,
    prepare(sql) {
      d1.sorgu++;
      const st = db.prepare(sql);
      let args = [];
      const nesne = {
        bind(...a) { args = a; return nesne; },
        async run() {
          const r = st.run(...args);
          return { success: true, meta: { changes: Number(r.changes) } };
        },
        async all() { return { results: st.all(...args).map((s) => ({ ...s })), success: true }; },
        async first() { const s = st.get(...args); return s ? { ...s } : null; },
      };
      return nesne;
    },
  };
  return d1;
}
