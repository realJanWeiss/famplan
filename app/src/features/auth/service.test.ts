import { describe, expect, it } from "vitest";
import { createApiKey, createHousehold, provisionUser } from "./service";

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
  it("prevents a member from creating a household", async () => {
    await expect(
      createHousehold(context("member"), {
        name: "Another household",
        timezone: "Europe/Vienna",
      }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("prevents a member from issuing an API key for another user", async () => {
    await expect(
      createApiKey(context("member"), {
        name: "Someone else's key",
        userId: "another-user",
      }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
  });
});
