import { describe, expect, it } from "vitest";
import { createApiKey, createHousehold, listApiKeys, revokeApiKey, provisionUser } from "./service";

import { createTestDatabase } from "../../test/database";

function context(role: string, userId = "current-user"): Parameters<typeof provisionUser>[0] {
  return {
    db: new Proxy(
      {},
      {
        get() {
          throw new Error("the database must not be accessed before authorization");
        },
      },
    ),
    identity: { role, userId },
  } as Parameters<typeof provisionUser>[0];
}

describe("provisionUser", () => {
  it("rejects a user without administrator rights before accessing the database", async () => {
    await expect(
      provisionUser(context("member"), {
        username: "maria",
        displayName: "Maria",
        password: "maria-password",
      }),
    ).rejects.toMatchObject({
      name: "AppError",
      code: "FORBIDDEN",
      message: "administrator permission required",
    });
  });

  it("prevents an administrator from granting administrator rights", async () => {
    await expect(
      provisionUser(context("admin"), {
        username: "maria",
        displayName: "Maria",
        password: "maria-password",
        role: "admin",
      }),
    ).rejects.toMatchObject({
      code: "FORBIDDEN",
      message: "only an owner can grant administrator permission",
    });
  });
});

describe("other administrative operations", () => {
  it("prevents a household owner from issuing an API key for another user", async () => {
    await expect(
      createApiKey(context("owner"), {
        name: "Someone else's key",
        userId: "another-user",
      }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
  });
});

function accounts() {
  const { sqlite, ctx } = createTestDatabase();
  sqlite.exec(`INSERT INTO user(id,name,email,email_verified,created_at,updated_at,username)
      VALUES ('u','User','u@example.com',1,0,0,'user'), ('v','Other','v@example.com',1,0,0,'other');`);
  return { sqlite, ctx };
}

describe("account services", () => {
  it("creates a household for an account without any prior membership", async () => {
    const { sqlite, ctx } = accounts();
    const created = await createHousehold(ctx, { name: "New home", timezone: "Europe/Vienna" });
    expect(created.role).toBe("owner");
    expect(
      sqlite
        .prepare("SELECT user_id,role FROM household_members WHERE household_id=?")
        .get(created.id),
    ).toMatchObject({ user_id: "u", role: "owner" });
    expect(
      sqlite.prepare("SELECT system_key FROM shopping_lists WHERE household_id=?").get(created.id),
    ).toMatchObject({ system_key: "grocery" });
  });

  it("allows personal keys without membership and keeps other users' keys private even from household owners", async () => {
    const { ctx } = accounts();
    const own = await createApiKey(ctx, { name: "Personal" });
    const other = await createApiKey(
      { ...ctx, identity: { ...ctx.identity, userId: "v" } },
      { name: "Other" },
    );
    const owner = { ...ctx, identity: { ...ctx.identity, role: "owner" } };
    expect((await listApiKeys(owner)).api_keys.map((key) => key.id)).toEqual([own.id]);
    await expect(revokeApiKey(owner, other.id)).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(revokeApiKey(owner, own.id)).resolves.toMatchObject({ revoked: true });
  });
});
