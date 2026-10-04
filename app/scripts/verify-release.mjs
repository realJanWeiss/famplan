import { authorizeMcp } from "./mcp-oauth.ts";
import { spawn } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import process from "node:process";

const appDirectory = resolve(import.meta.dirname, "..");
const wrangler = join(appDirectory, "node_modules", ".bin", "wrangler");
const vite = join(appDirectory, "node_modules", ".bin", "vite");
const seedDemo = join(appDirectory, "scripts", "seed-demo.ts");
const runtimeDirectory = await mkdtemp(join(tmpdir(), "famplan-release-"));
const stateDirectory = join(runtimeDirectory, "cloudflare-state");
const verificationConfig = join(runtimeDirectory, "wrangler.json");
const origin = "http://127.0.0.1:5197";
const secret = "famplan-release-secret-0123456789-abcdef";
const mcpHeaders = {
  Accept: "application/json, text/event-stream",
  "Content-Type": "application/json",
};

let server;
let serverOutput = "";

await writeFile(
  verificationConfig,
  JSON.stringify({
    name: "famplan-release-verification",
    compatibility_date: "2025-09-02",
    compatibility_flags: ["nodejs_compat"],
    main: "@tanstack/react-start/server-entry",
    d1_databases: [
      {
        binding: "DB",
        database_name: "famplan",
        database_id: "00000000-0000-0000-0000-000000000000",
        migrations_dir: join(appDirectory, "drizzle", "migrations"),
      },
    ],
  }),
);

function run(command, args, options = {}) {
  return new Promise((resolvePromise, reject) => {
    const child = spawn(command, args, {
      cwd: appDirectory,
      env: { ...process.env, ...options.env },
      stdio: options.capture ? ["ignore", "pipe", "pipe"] : "inherit",
    });
    let output = "";
    child.stdout?.on("data", (chunk) => {
      output += chunk;
    });
    child.stderr?.on("data", (chunk) => {
      output += chunk;
    });
    child.once("error", reject);
    child.once("exit", (code, signal) => {
      if (code === 0) {
        resolvePromise(output);
      } else {
        reject(new Error(`${command} exited with ${code ?? signal}\n${output}`));
      }
    });
  });
}

function runWrangler(args, options = {}) {
  return run(wrangler, ["--config", verificationConfig, ...args], options);
}

async function waitForHealth() {
  const deadline = Date.now() + 60_000;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(`${origin}/api/health`);
      if (response.ok) return;
    } catch {
      // The development server has not bound its port yet.
    }
    await new Promise((resolvePromise) => setTimeout(resolvePromise, 250));
  }
  throw new Error(`Worker did not become healthy at ${origin}`);
}

async function startServer(environment) {
  serverOutput = "";
  server = spawn(vite, ["dev", "--host", "127.0.0.1", "--port", "5197"], {
    cwd: appDirectory,
    env: {
      ...process.env,
      BETTER_AUTH_SECRET: secret,
      CLOUDFLARE_VITE_CONFIG_PATH: verificationConfig,
      CLOUDFLARE_VITE_PERSIST_STATE_PATH: stateDirectory,
      ...environment,
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  const capture = (chunk) => {
    const text = chunk.toString();
    serverOutput += text;
    process.stdout.write(text);
  };
  server.stdout.on("data", capture);
  server.stderr.on("data", capture);
  await waitForHealth();
}

async function stopServer() {
  if (!server || server.exitCode !== null) return;
  const stopped = new Promise((resolvePromise) => server.once("exit", resolvePromise));
  server.kill("SIGTERM");
  await stopped;
  server = undefined;
}

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

function sessionCookie(response) {
  const setCookies = response.headers.getSetCookie?.() ?? [response.headers.get("set-cookie")];
  const rawCookie = setCookies.find((value) => value?.includes("session_token="));
  assert(rawCookie, "Sign-in did not issue a session cookie");
  return rawCookie.split(";", 1)[0];
}

async function signIn(requestOrigin = origin) {
  const response = await fetch(`${origin}/api/auth/sign-in/username`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: requestOrigin },
    body: JSON.stringify({ username: "jan", password: "jan-password" }),
  });
  if (!response.ok) {
    throw new Error(`Sign-in failed with HTTP ${response.status}: ${await response.text()}`);
  }
  return { cookie: sessionCookie(response), setCookie: response.headers.get("set-cookie") ?? "" };
}

async function callMcp(accessToken, method, params, requestId) {
  const response = await fetch(`${origin}/mcp`, {
    method: "POST",
    headers: { ...mcpHeaders, Authorization: `Bearer ${accessToken}`, "X-Request-ID": requestId },
    body: JSON.stringify({ jsonrpc: "2.0", id: requestId, method, params }),
  });
  if (!response.ok) {
    throw new Error(`MCP ${method} failed with HTTP ${response.status}: ${await response.text()}`);
  }
  assert(response.headers.get("x-request-id") === requestId, "MCP request ID was not preserved");
  return response.json();
}

function toolData(message) {
  assert(!message.error, `MCP protocol error: ${JSON.stringify(message.error)}`);
  assert(!message.result?.isError, `MCP tool error: ${JSON.stringify(message.result)}`);
  const text = message.result?.content?.[0]?.text;
  assert(typeof text === "string", "MCP tool result did not contain JSON text");
  return JSON.parse(text);
}

try {
  console.log("\nVerifying migrations against a fresh local D1 database...");
  await runWrangler([
    "d1",
    "migrations",
    "apply",
    "famplan",
    "--local",
    "--persist-to",
    stateDirectory,
  ]);
  const migrationStatus = await runWrangler(
    ["d1", "migrations", "list", "famplan", "--local", "--persist-to", stateDirectory],
    { capture: true },
  );
  assert(
    /no migrations to apply/i.test(migrationStatus),
    `Fresh database still has pending migrations:\n${migrationStatus}`,
  );
  const schemaCheck = await runWrangler(
    [
      "d1",
      "execute",
      "famplan",
      "--local",
      "--persist-to",
      stateDirectory,
      "--command=SELECT COUNT(*) AS table_count FROM sqlite_schema WHERE type = 'table'",
    ],
    { capture: true },
  );
  assert(
    /"table_count": [1-9][0-9]*/.test(schemaCheck),
    `Migrated D1 database has no tables:\n${schemaCheck}`,
  );

  console.log("\nVerifying deep links and creating data through MCP...");
  await run(process.execPath, [seedDemo, "--config", verificationConfig], {
    env: { CLOUDFLARE_VITE_PERSIST_STATE_PATH: stateDirectory },
  });
  await startServer({ BETTER_AUTH_URL: origin });
  const signedOutDeepLink = await fetch(`${origin}/app/products`, { redirect: "manual" });
  assert(
    signedOutDeepLink.status === 307 && signedOutDeepLink.headers.get("location") === "/",
    "Signed-out deep link must redirect to sign-in",
  );

  const localSession = await signIn();
  const deepLink = await fetch(`${origin}/app/products`, {
    headers: { Cookie: localSession.cookie },
  });
  const deepLinkHtml = await deepLink.text();
  assert(
    deepLink.ok && deepLinkHtml.includes("Products"),
    "Authenticated product deep-link SSR failed",
  );
  const localOAuth = await authorizeMcp(origin, localSession.cookie, "Famplan release verifier");
  await callMcp(
    localOAuth.accessToken,
    "initialize",
    {
      protocolVersion: "2025-06-18",
      capabilities: {},
      clientInfo: { name: "famplan-release-verifier", version: "1.0" },
    },
    "release-initialize",
  );
  const created = toolData(
    await callMcp(
      localOAuth.accessToken,
      "tools/call",
      { name: "create_product", arguments: { catalog_id: 1, name: "Restart persistence product" } },
      "release-create-product",
    ),
  );
  assert(
    serverOutput.includes('"event":"mcp_request"'),
    "Structured MCP request log was not emitted",
  );
  assert(
    serverOutput.includes('"requestId":"release-create-product"'),
    "MCP log lost its request ID",
  );
  await stopServer();

  console.log("\nRestarting with production auth settings and the same D1 state...");
  const productionOrigin = "https://famplan.example.com";
  await startServer({ BETTER_AUTH_URL: productionOrigin });
  const productionSession = await signIn(productionOrigin);
  assert(
    /;\s*Secure(?:;|$)/i.test(productionSession.setCookie),
    "Production session cookie is not Secure",
  );
  assert(
    /;\s*HttpOnly(?:;|$)/i.test(productionSession.setCookie),
    "Session cookie is not HttpOnly",
  );
  assert(
    /;\s*SameSite=Lax(?:;|$)/i.test(productionSession.setCookie),
    "Session cookie is not SameSite=Lax",
  );
  const productionOAuth = await authorizeMcp(
    origin,
    productionSession.cookie,
    "Famplan release verifier",
  );
  const persisted = toolData(
    await callMcp(
      productionOAuth.accessToken,
      "tools/call",
      { name: "get_product", arguments: { catalog_id: 1, product_id: created.id } },
      "release-read-after-restart",
    ),
  );
  assert(persisted.name === "Restart persistence product", "MCP data did not survive restart");

  console.log("\nLocal release verification passed.");
} finally {
  await stopServer();
  await rm(runtimeDirectory, { recursive: true, force: true });
}
