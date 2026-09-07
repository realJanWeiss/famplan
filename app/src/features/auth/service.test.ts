import { describe, expect, it } from "vitest";
import { provisionUser } from "./service";

function memberContext(): Parameters<typeof provisionUser>[0] {
  return {
    db: new Proxy(
      {},
      {
        get() {
          throw new Error("the database must not be accessed before authorization");
        },
      },
    ),
    identity: { role: "member" },
  } as Parameters<typeof provisionUser>[0];
}

describe("provisionUser", () => {
  it("rejects a user without administrator rights before accessing the database", async () => {
    await expect(
      provisionUser(memberContext(), {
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
});
