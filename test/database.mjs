import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";

export function database() {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec(readFileSync("migrations/0001_demo.sql", "utf8"));
  return {
    prepare(sql) {
      const order = [];
      const stmt = sqlite.prepare(
        sql.replace(/\?(\d+)/g, (_, n) => {
          order.push(Number(n) - 1);
          return "?";
        }),
      );
      return {
        bind(...values) {
          const params = order.length ? order.map((i) => values[i]) : values;
          return {
            first: async () => stmt.get(...params) ?? null,
            all: async () => ({ results: stmt.all(...params) }),
            run: async () => stmt.run(...params),
          };
        },
      };
    },
    sqlite,
  };
}
