import { afterEach } from "vitest";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import { readFileSync } from "node:fs";
import { drizzle } from "drizzle-orm/d1";
import { schema } from "../server/db/schema";
import type { AppContext } from "../server/context";

const databases: DatabaseSync[] = [];
afterEach(() => databases.splice(0).forEach((db) => db.close()));

/** Real SQLite behind the D1 methods used by Drizzle, with atomic, serialized batches. */
export function createTestDatabase(beforeBatch?: (firstStatement: string) => void) {
  const sqlite = new DatabaseSync(":memory:");
  databases.push(sqlite);
  sqlite.exec(
    readFileSync(
      new URL("../../drizzle/migrations/0000_famplan_foundation.sql", import.meta.url),
      "utf8",
    ),
  );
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
    identity: { householdId: 1, userId: "u", memberId: 1 },
  } as unknown as AppContext;
  return { sqlite, ctx, reads, batches };
}
