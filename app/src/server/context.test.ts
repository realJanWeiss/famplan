import { describe, expect, it } from "vitest";
import {
  bearerToken,
  selectedMembership,
  publicMe,
  requireHouseholdContext,
  type SessionContext,
  type HouseholdMembership,
} from "./context";

const memberships: HouseholdMembership[] = [
  {
    memberId: 10,
    householdId: 1,
    userId: "user-1",
    username: "jan",
    displayName: "Jan",
    role: "owner",
    householdName: "First",
    householdTimezone: "Europe/Vienna",
  },
  {
    memberId: 20,
    householdId: 2,
    userId: "user-1",
    username: "jan",
    displayName: "Jan",
    role: "member",
    householdName: "Second",
    householdTimezone: "Europe/Vienna",
  },
];

describe("bearerToken", () => {
  it.each(["Basic abc", "Bearer", "Bearer token with-spaces"])(
    "rejects a malformed authorization header: %s",
    (authorization) => {
      const request = new Request("https://famplan.example.com/mcp", {
        headers: { authorization },
      });
      expect(() => bearerToken(request)).toThrowError(
        expect.objectContaining({ code: "UNAUTHORIZED", message: "unauthorized" }),
      );
    },
  );

  it("returns only the bearer credential", () => {
    const request = new Request("https://famplan.example.com/mcp", {
      headers: { authorization: "Bearer session-token" },
    });
    expect(bearerToken(request)).toBe("session-token");
  });
});

describe("selectedMembership", () => {
  it("rejects a household header outside the authenticated user's memberships", () => {
    const request = new Request("https://famplan.example.com/mcp", {
      headers: { "x-famplan-household-id": "3" },
    });
    expect(() => selectedMembership(memberships, request)).toThrowError(
      expect.objectContaining({ code: "FORBIDDEN", message: "household access denied" }),
    );
  });

  it("rejects invalid household identifiers", () => {
    const request = new Request("https://famplan.example.com/mcp", {
      headers: { "x-famplan-household-id": "1.5" },
    });
    expect(() => selectedMembership(memberships, request)).toThrowError(
      expect.objectContaining({ code: "BAD_REQUEST", message: "invalid household selection" }),
    );
  });

  it("selects another membership for the same authenticated user", () => {
    const request = new Request("https://famplan.example.com/mcp", {
      headers: { "x-famplan-household-id": "2" },
    });
    expect(selectedMembership(memberships, request)).toBe(memberships[1]);
  });
});

describe("account without a household", () => {
  const context = {
    identity: {
      userId: "user-1",
      username: "jan",
      displayName: "Jan",
      credential: { kind: "session", id: "session-1" },
      memberships: [],
      membership: null,
    },
  } as unknown as SessionContext;

  it("exposes the signed-in account independently of membership", () => {
    expect(publicMe(context.identity)).toEqual({
      user: { id: "user-1", username: "jan", display_name: "Jan" },
      household: null,
      membership: null,
      households: [],
    });
  });

  it("requires a membership before allowing household data access", () => {
    expect(() => requireHouseholdContext(context)).toThrowError(
      expect.objectContaining({ code: "FORBIDDEN" }),
    );
  });
});
