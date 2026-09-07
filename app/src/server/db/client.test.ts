import { env } from "cloudflare:workers";
import { afterEach, describe, expect, it } from "vitest";
import { ensureDevelopmentSeed } from "./client";

function inaccessibleDatabase(): Parameters<typeof ensureDevelopmentSeed>[0] {
  return new Proxy(
    {},
    {
      get() {
        throw new Error("the database must not be accessed");
      },
    },
  ) as Parameters<typeof ensureDevelopmentSeed>[0];
}

afterEach(() => {
  for (const key of Object.keys(env)) {
    delete env[key];
  }
});

describe("ensureDevelopmentSeed", () => {
  it("does nothing unless demo seeding is explicitly enabled", async () => {
    await expect(ensureDevelopmentSeed(inaccessibleDatabase())).resolves.toBeUndefined();
  });

  it.each([
    "https://famplan.example.com",
    "http://localhost.attacker.example.com",
    "http://localhost:5173/not-the-origin",
  ])("rejects demo seeding outside an exact local HTTP origin: %s", async (baseURL) => {
    env.SEED_DEMO_DATA = "true";
    env.BETTER_AUTH_URL = baseURL;
    await expect(ensureDevelopmentSeed(inaccessibleDatabase())).rejects.toThrow(
      "SEED_DEMO_DATA is only allowed with a local HTTP BETTER_AUTH_URL",
    );
  });
});
