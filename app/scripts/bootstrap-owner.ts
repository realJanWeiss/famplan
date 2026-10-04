import { spawn } from "node:child_process";
import { createInterface } from "node:readline/promises";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { stdin, stdout } from "node:process";
import { hashPassword } from "better-auth/crypto";

const appDirectory = resolve(import.meta.dirname, "..");
const wrangler = join(appDirectory, "node_modules", ".bin", "wrangler");

function sqlValue(value: string | number) {
  return typeof value === "number" ? String(value) : `'${value.replaceAll("'", "''")}'`;
}

function run(command: string, args: string[], capture = false) {
  return new Promise<string>((resolvePromise, reject) => {
    const child = spawn(command, args, {
      cwd: appDirectory,
      stdio: capture ? ["ignore", "pipe", "pipe"] : "inherit",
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

async function promptSecret(question: string) {
  if (!stdin.isTTY || !stdout.isTTY || !stdin.setRawMode) {
    throw new Error("bootstrap-owner requires an interactive terminal for password entry");
  }

  stdout.write(question);
  stdin.setRawMode(true);
  stdin.resume();
  return new Promise<string>((resolvePromise, reject) => {
    let value = "";
    const onData = (chunk: Buffer | string) => {
      for (const character of String(chunk)) {
        if (character === "\u0003") {
          cleanup();
          reject(new Error("bootstrap cancelled"));
          return;
        }
        if (character === "\r" || character === "\n") {
          cleanup();
          stdout.write("\n");
          resolvePromise(value);
          return;
        }
        if (character === "\u007f") {
          value = value.slice(0, -1);
          continue;
        }
        value += character;
      }
    };
    const cleanup = () => {
      stdin.off("data", onData);
      stdin.setRawMode(false);
    };
    stdin.on("data", onData);
  });
}

function validateUsername(value: string) {
  const username = value.trim().toLowerCase();
  if (username.length < 3 || username.length > 30 || !/^[a-z0-9_.]+$/.test(username)) {
    throw new Error("username must be 3-30 characters using lowercase letters, numbers, _ or .");
  }
  return username;
}

function validateTimezone(value: string) {
  const timezone = value.trim();
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: timezone }).format();
  } catch {
    throw new Error(`invalid timezone: ${timezone}`);
  }
  return timezone;
}

async function collectInput() {
  const questions = createInterface({ input: stdin, output: stdout });
  try {
    const householdName =
      (await questions.question("Household name [Famplan Family]: ")).trim() || "Famplan Family";
    if (householdName.length > 100) {
      throw new Error("household name must be at most 100 characters");
    }
    const timezone = validateTimezone(
      (await questions.question("Household timezone [Europe/Vienna]: ")).trim() || "Europe/Vienna",
    );
    const username = validateUsername(await questions.question("Owner username: "));
    const displayName = (await questions.question("Owner display name: ")).trim();
    if (displayName.length < 1 || displayName.length > 100) {
      throw new Error("display name must be 1-100 characters");
    }
    questions.close();

    const password = await promptSecret("Owner password (12-128 characters): ");
    const confirmation = await promptSecret("Repeat owner password: ");
    if (password.length < 12 || password.length > 128) {
      throw new Error("password must be 12-128 characters");
    }
    if (password !== confirmation) {
      throw new Error("passwords do not match");
    }

    return { householdName, timezone, username, displayName, password };
  } finally {
    questions.close();
  }
}

async function buildSql(input: Awaited<ReturnType<typeof collectInput>>) {
  const now = Date.now();
  const userId = crypto.randomUUID();
  const accountId = crypto.randomUUID();
  const passwordHash = await hashPassword(input.password);
  const email = `${input.username}@famplan.local`;

  return `INSERT INTO households (name, timezone, created_at)
VALUES (${sqlValue(input.householdName)}, ${sqlValue(input.timezone)}, ${now});

INSERT INTO user (id, name, email, email_verified, username, display_username, created_at, updated_at)
VALUES (${sqlValue(userId)}, ${sqlValue(input.displayName)}, ${sqlValue(email)}, 1, ${sqlValue(input.username)}, ${sqlValue(input.displayName)}, ${now}, ${now});

INSERT INTO account (id, account_id, provider_id, issuer, user_id, password, created_at, updated_at)
VALUES (${sqlValue(accountId)}, ${sqlValue(userId)}, 'credential', 'local:credential', ${sqlValue(userId)}, ${sqlValue(passwordHash)}, ${now}, ${now});

INSERT INTO household_members (household_id, user_id, role)
SELECT id, ${sqlValue(userId)}, 'owner'
FROM households
WHERE name = ${sqlValue(input.householdName)};

INSERT INTO catalogs (name,created_by_user_id,created_at)
VALUES (${sqlValue(input.householdName + " recipes and products")}, ${sqlValue(userId)}, ${now});
INSERT INTO catalog_members (catalog_id,user_id,role)
VALUES (last_insert_rowid(), ${sqlValue(userId)}, 'owner');
INSERT INTO household_catalogs (household_id,catalog_id,access_role,is_default)
SELECT h.id,c.id,'editor',1 FROM households h,catalogs c
WHERE h.name=${sqlValue(input.householdName)} AND c.created_by_user_id=${sqlValue(userId)};

INSERT INTO shopping_lists (household_id, name, system_key, created_at, updated_at)
SELECT id, 'Grocery', 'grocery', ${now}, ${now}
FROM households
WHERE name = ${sqlValue(input.householdName)};
`;
}

if (process.argv.length !== 2) {
  throw new Error("bootstrap-owner accepts no arguments and always targets the remote D1 database");
}

console.log("This creates the first owner in the remote Famplan D1 database.");
console.log("Run it only after applying the production migrations.\n");

const existing = await run(
  wrangler,
  [
    "d1",
    "execute",
    "famplan",
    "--remote",
    "--command",
    "SELECT (SELECT COUNT(*) FROM user) AS user_count, (SELECT COUNT(*) FROM households) AS household_count",
  ],
  true,
);
if (!/"user_count"\s*:\s*0/.test(existing) || !/"household_count"\s*:\s*0/.test(existing)) {
  throw new Error("bootstrap refused: the production database is not empty");
}

const input = await collectInput();

const runtimeDirectory = await mkdtemp(join(tmpdir(), "famplan-owner-bootstrap-"));
const sqlFile = join(runtimeDirectory, "bootstrap.sql");
try {
  await writeFile(sqlFile, await buildSql(input), { mode: 0o600 });
  await run(wrangler, ["d1", "execute", "famplan", "--remote", "--file", sqlFile]);
  console.log(`Owner ${input.username} and household ${input.householdName} are ready.`);
} finally {
  await rm(runtimeDirectory, { recursive: true, force: true });
}
