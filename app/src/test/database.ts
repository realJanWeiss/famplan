import { afterEach } from "vitest";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import { readFileSync, readdirSync } from "node:fs";
import { drizzle } from "drizzle-orm/d1";
import { schema } from "../server/db/schema";
import type { CatalogContext } from "../server/catalog-context";
import type { AppContext } from "../server/context";

const databases: DatabaseSync[] = [];
afterEach(() => databases.splice(0).forEach((db) => db.close()));

/** Real SQLite behind the D1 methods used by Drizzle, with atomic, serialized batches. */
export function createTestDatabase(beforeBatch?: (firstStatement: string) => void) {
  const sqlite = new DatabaseSync(":memory:");
  databases.push(sqlite);
  const migrations = new URL("../../drizzle/migrations/", import.meta.url);
  const migrationFiles = readdirSync(migrations).filter((name) => name.endsWith(".sql"));
  // oxlint-disable-next-line unicorn/no-array-sort -- This fresh list can be sorted in place on ES2022.
  migrationFiles.sort();
  for (const filename of migrationFiles) {
    sqlite.exec(readFileSync(new URL(filename, migrations), "utf8"));
  }
  const reads: { sql: string; parameters: number }[] = [];
  const batches: number[] = [];
  class Statement {
    params: SQLInputValue[] = [];
    constructor(readonly sql: string) {}
    bind(...params: SQLInputValue[]) {
      this.params = params;
      return this;
    }
    async all() {
      reads.push({ sql: this.sql, parameters: this.params.length });
      return { results: sqlite.prepare(this.sql).all(...this.params) };
    }
    async raw() {
      reads.push({ sql: this.sql, parameters: this.params.length });
      const statement = sqlite.prepare(this.sql);
      statement.setReturnArrays(true);
      return statement.all(...this.params);
    }
    async run() {
      return sqlite.prepare(this.sql).run(...this.params);
    }
  }
  let pendingBatch: Promise<unknown> = Promise.resolve();
  const binding = {
    prepare: (sql: string) => new Statement(sql),
    batch: (statements: Statement[]) => {
      const result = pendingBatch.then(async () => {
        beforeBatch?.(statements[0]?.sql ?? "");
        batches.push(statements.length);
        sqlite.exec("BEGIN");
        try {
          const rows = [];
          for (const statement of statements) rows.push(await statement.all());
          sqlite.exec("COMMIT");
          return rows;
        } catch (error) {
          sqlite.exec("ROLLBACK");
          throw error;
        }
      });
      pendingBatch = result.catch(() => {});
      return result;
    },
  };
  const ctx = {
    db: drizzle(binding as unknown as D1Database, { schema }),
    identity: { householdId: 1, catalogId: 1, catalogRole: "owner", userId: "u", memberId: 1 },
  } as unknown as AppContext & CatalogContext;
  return { sqlite, ctx, reads, batches };
}
