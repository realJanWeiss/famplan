import { describe, expect, it } from "vitest";
import { requireSameOriginForCookieAuth } from "./request-security";

describe("requireSameOriginForCookieAuth", () => {
  it("accepts a same-origin cookie-authenticated request", () => {
    const request = new Request("https://famplan.example.com/api/users", {
      method: "POST",
      headers: { origin: "https://famplan.example.com" },
    });
    expect(() => requireSameOriginForCookieAuth(request)).not.toThrow();
  });

  it.each([undefined, "https://attacker.example.com"])(
    "rejects a cookie-authenticated request with origin %s",
    (origin) => {
      const headers = origin ? { origin } : undefined;
      const request = new Request("https://famplan.example.com/api/users", {
        method: "POST",
        headers,
      });
      expect(() => requireSameOriginForCookieAuth(request)).toThrowError(
        expect.objectContaining({ code: "FORBIDDEN", message: "origin not allowed" }),
      );
    },
  );

  it("does not apply browser CSRF checks to bearer-authenticated requests", () => {
    const request = new Request("https://famplan.example.com/api/users", {
      method: "POST",
      headers: { authorization: "Bearer credential" },
    });
    expect(() => requireSameOriginForCookieAuth(request)).not.toThrow();
  });
});
