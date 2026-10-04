import { beforeEach, expect, it, vi } from "vitest";
import { createTestDatabase } from "../../test/database";
import { disconnectMcpClient } from "./oauth-server";

const mocks = vi.hoisted(() => ({ getAuthContext: vi.fn() }));
vi.mock("../../server/context", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getAuthContext: mocks.getAuthContext,
}));
// Exercise the handler against real SQLite without the RPC transport.
vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    const builder = {
      validator: () => builder,
      handler: (handler: unknown) => handler,
    };
    return builder;
  },
}));
vi.mock("@tanstack/react-start/server", () => ({
  getRequest: vi.fn(),
  setResponseHeader: vi.fn(),
}));

let database: ReturnType<typeof createTestDatabase>;
beforeEach(() => {
  database = createTestDatabase();
  mocks.getAuthContext.mockResolvedValue(database.ctx);
  database.sqlite.exec(`
    INSERT INTO user(id,name,email,username,created_at,updated_at)
      VALUES('u','User','u@local','user',0,0),('other','Other','other@local','other',0,0);
    INSERT INTO oauth_client(id,client_id,name,redirect_uris,disabled)
      VALUES('client','client-id','Client','[]',0);
    INSERT INTO oauth_consent(id,client_id,user_id,scopes,created_at,updated_at)
      VALUES('grant','client-id','u','["mcp:tools"]',0,0),
            ('other-grant','client-id','other','["mcp:tools"]',0,0);
    INSERT INTO oauth_refresh_token(id,token,client_id,user_id,expires_at,created_at,scopes,
      rotated_at,rotation_replay_response,rotation_replay_expires_at)
      VALUES('refresh','token','client-id','u',9999999999999,0,'["mcp:tools"]',1,'cached',2);
  `);
});

function addVerification(id: string, value: unknown) {
  database.sqlite
    .prepare("INSERT INTO verification VALUES(?,?,?,9999999999999,0,0)")
    .run(id, id, typeof value === "string" ? value : JSON.stringify(value));
}

it("invalidates all pending codes only for the disconnected user and client", async () => {
  const code = { type: "authorization_code", userId: "u", query: { client_id: "client-id" } };
  addVerification("pending-1", code);
  addVerification("pending-2", code);
  addVerification("other-user", { ...code, userId: "other" });
  addVerification("other-client", { ...code, query: { client_id: "other-client" } });
  addVerification("other-type", { ...code, type: "password_reset" });
  addVerification("plain-text", "non-JSON verification value");

  await expect(disconnectMcpClient({ data: { id: "grant" } })).resolves.toEqual({
    disconnected: true,
  });

  expect(database.sqlite.prepare("SELECT id FROM verification ORDER BY id").all()).toEqual([
    { id: "other-client" },
    { id: "other-type" },
    { id: "other-user" },
    { id: "plain-text" },
  ]);
  expect(database.sqlite.prepare("SELECT id FROM oauth_consent").all()).toEqual([
    { id: "other-grant" },
  ]);
  expect(database.sqlite.prepare("SELECT * FROM oauth_refresh_token").get()).toMatchObject({
    revoked: expect.any(Number),
    rotated_at: null,
    rotation_replay_response: null,
    rotation_replay_expires_at: null,
  });
  expect(database.batches).toEqual([3]);
});

it("rejects disconnecting another user's grant before invalidating any code", async () => {
  addVerification("pending", {
    type: "authorization_code",
    userId: "other",
    query: { client_id: "client-id" },
  });
  await expect(disconnectMcpClient({ data: { id: "other-grant" } })).rejects.toMatchObject({
    code: "NOT_FOUND",
  });
  expect(database.sqlite.prepare("SELECT id FROM verification").all()).toEqual([{ id: "pending" }]);
  expect(database.batches).toEqual([]);
});
