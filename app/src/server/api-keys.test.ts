import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { authenticateApiKey, issueApiKey } from "./api-keys";

async function apiKeyHash(secret: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(secret));
  return Buffer.from(digest).toString("base64url");
}

function authenticationDatabase(rows: Array<Record<string, unknown>>) {
  const updateWhere = vi.fn().mockResolvedValue(undefined);
  return {
    db: {
      select: vi.fn(() => ({
        from: vi.fn(() => ({
          innerJoin: vi.fn(() => ({
            where: vi.fn(() => ({ limit: vi.fn().mockResolvedValue(rows) })),
          })),
        })),
      })),
      update: vi.fn(() => ({
        set: vi.fn(() => ({ where: updateWhere })),
      })),
    } as never,
    updateWhere,
  };
}

describe("issueApiKey", () => {
  it("returns a strong secret while storing only its hash and a short prefix", async () => {
    let stored: Record<string, unknown> | undefined;
    const db = {
      insert: vi.fn(() => ({
        values: vi.fn(async (values: Record<string, unknown>) => {
          stored = values;
        }),
      })),
    } as never;
    const expiresAt = new Date(Date.now() + 60_000);

    const issued = await issueApiKey(db, {
      userId: "user-1",
      name: "Assistant",
      expiresAt,
    });

    expect(stored).not.toHaveProperty("householdId");
    expect(issued.secret).toMatch(/^fp_[A-Za-z0-9_-]{43}$/);
    expect(stored?.keyHash).toBe(await apiKeyHash(issued.secret));
    expect(stored?.keyHash).not.toBe(issued.secret);
    expect(stored?.keyPrefix).toBe(issued.secret.slice(0, 15));
    expect(JSON.stringify(stored)).not.toContain(issued.secret);
  });
});

describe("authenticateApiKey", () => {
  it("rejects malformed credentials without querying the database", async () => {
    const inaccessibleDatabase = new Proxy(
      {},
      {
        get() {
          throw new Error("the database must not be accessed");
        },
      },
    ) as never;
    await expect(authenticateApiKey(inaccessibleDatabase, "fp_short")).resolves.toBeNull();
  });

  it("rejects a key whose hash does not match without recording its use", async () => {
    const secret = `fp_${"a".repeat(43)}`;
    const { db, updateWhere } = authenticationDatabase([
      { id: "key-1", userId: "user-1", keyHash: "wrong-hash" },
    ]);

    await expect(authenticateApiKey(db, secret)).resolves.toBeNull();
    expect(updateWhere).not.toHaveBeenCalled();
  });

  it("returns only the principal and records use for a matching key", async () => {
    const secret = `fp_${"a".repeat(43)}`;
    const { db, updateWhere } = authenticationDatabase([
      {
        id: "key-1",
        userId: "user-1",
        keyHash: await apiKeyHash(secret),
      },
    ]);

    await expect(authenticateApiKey(db, secret)).resolves.toEqual({
      apiKeyId: "key-1",
      userId: "user-1",
    });
    expect(updateWhere).toHaveBeenCalledOnce();
  });
});

describe("user-owned key migration", () => {
  it("preserves existing credentials and removes their dependency on household deletion", () => {
    const sqlite = new DatabaseSync(":memory:");
    try {
      for (const file of ["0000_famplan_foundation.sql", "0001_simplify_units.sql"]) {
        sqlite.exec(
          readFileSync(new URL(`../../drizzle/migrations/${file}`, import.meta.url), "utf8"),
        );
      }
      sqlite.exec(`PRAGMA foreign_keys=ON;
        INSERT INTO user(id,name,email,email_verified,created_at,updated_at,username) VALUES('u','User','u@example.com',1,0,0,'user');
        INSERT INTO households VALUES(1,'Home','UTC',0);
        INSERT INTO api_keys(id,user_id,household_id,name,key_prefix,key_hash,expires_at,last_used_at,revoked_at,created_at)
          VALUES('key','u',1,'Existing','prefix','hash',12345,100,200,0);`);
      sqlite.exec(
        readFileSync(
          new URL("../../drizzle/migrations/0002_shared_catalogs.sql", import.meta.url),
          "utf8",
        ),
      );
      sqlite.exec("DELETE FROM households WHERE id=1");
      expect(sqlite.prepare("SELECT * FROM api_keys").get()).toEqual({
        id: "key",
        user_id: "u",
        name: "Existing",
        key_prefix: "prefix",
        key_hash: "hash",
        expires_at: 12345,
        last_used_at: 100,
        revoked_at: 200,
        created_at: 0,
      });
      expect(sqlite.prepare("PRAGMA foreign_key_check").all()).toEqual([]);
    } finally {
      sqlite.close();
    }
  });
});
