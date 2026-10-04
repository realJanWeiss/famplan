import { spawn } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { hashPassword } from "better-auth/crypto";

const appDirectory = resolve(import.meta.dirname, "..");
const wrangler = join(appDirectory, "node_modules", ".bin", "wrangler");
const householdName = "Famplan Family";
const now = Date.now();

const demoUsers: {
  username: string;
  displayName: string;
  password: string;
  role: string | null;
}[] = [
  { username: "jan", displayName: "Jan", password: "jan-password", role: "owner" },
  { username: "lena", displayName: "Lena", password: "lena-password", role: "member" },
  { username: "mathilda", displayName: "Mathilda", password: "mathilda-password", role: "member" },
];

if (process.env.FAMPLAN_SEED_UNASSIGNED_USER === "1") {
  demoUsers.push({ username: "alex", displayName: "Alex", password: "alex-password", role: null });
}

function sqlValue(value: string | number) {
  return typeof value === "number" ? String(value) : `'${value.replaceAll("'", "''")}'`;
}

function run(command: string, args: string[]) {
  return new Promise<void>((resolvePromise, reject) => {
    const child = spawn(command, args, { cwd: appDirectory, stdio: "inherit" });
    child.once("error", reject);
    child.once("exit", (code, signal) => {
      if (code === 0) {
        resolvePromise();
      } else {
        reject(new Error(`${command} exited with ${code ?? signal}`));
      }
    });
  });
}

async function buildSeedSql() {
  const statements = [
    "PRAGMA foreign_keys = ON;",
    `INSERT INTO households (name, timezone, created_at)
       VALUES (${sqlValue(householdName)}, 'Europe/Vienna', ${now})
       ON CONFLICT(name) DO NOTHING;`,
    `INSERT INTO shopping_lists (household_id, name, system_key, created_at, updated_at)
       SELECT id, 'Grocery', 'grocery', ${now}, ${now}
       FROM households
       WHERE name = ${sqlValue(householdName)}
       ON CONFLICT(household_id, system_key) DO NOTHING;`,
  ];

  for (const demoUser of demoUsers) {
    const userId = crypto.randomUUID();
    const accountId = crypto.randomUUID();
    const passwordHash = await hashPassword(demoUser.password);
    const email = `${demoUser.username}@famplan.local`;

    statements.push(
      `INSERT INTO user (id, name, email, email_verified, username, display_username, created_at, updated_at)
         VALUES (${sqlValue(userId)}, ${sqlValue(demoUser.displayName)}, ${sqlValue(email)}, 1, ${sqlValue(demoUser.username)}, ${sqlValue(demoUser.displayName)}, ${now}, ${now})
         ON CONFLICT(username) DO NOTHING;`,
      `INSERT INTO account (id, account_id, provider_id, issuer, user_id, password, created_at, updated_at)
         SELECT ${sqlValue(accountId)}, id, 'credential', 'local:credential', id, ${sqlValue(passwordHash)}, ${now}, ${now}
         FROM user
         WHERE username = ${sqlValue(demoUser.username)}
           AND NOT EXISTS (
             SELECT 1 FROM account
             WHERE account.user_id = user.id AND account.provider_id = 'credential'
           );`,
    );
    if (demoUser.role)
      statements.push(
        `INSERT INTO household_members (household_id, user_id, role)
         SELECT households.id, user.id, ${sqlValue(demoUser.role)}
         FROM households, user
         WHERE households.name = ${sqlValue(householdName)} AND user.username = ${sqlValue(demoUser.username)}
         ON CONFLICT(household_id, user_id) DO UPDATE SET role = excluded.role;`,
      );
  }

  statements.push(
    `INSERT INTO catalogs (id,name,created_by_user_id,created_at)
       SELECT h.id, 'Famplan Family recipes and products', u.id, ${now} FROM households h,user u
       WHERE h.name=${sqlValue(householdName)} AND u.username='jan'
       ON CONFLICT(id) DO NOTHING;`,
    `INSERT INTO household_catalogs (household_id,catalog_id,access_role,is_default)
       SELECT id,id,'editor',1 FROM households WHERE name=${sqlValue(householdName)}
       ON CONFLICT(household_id,catalog_id) DO NOTHING;`,
    `INSERT INTO catalog_members (catalog_id,user_id,role)
       SELECT h.id,m.user_id,CASE m.role WHEN 'owner' THEN 'owner' ELSE 'editor' END
       FROM households h JOIN household_members m ON m.household_id=h.id
       WHERE h.name=${sqlValue(householdName)}
       ON CONFLICT(catalog_id,user_id) DO NOTHING;`,
  );

  return `${statements.join("\n\n")}\n`;
}

const scriptArgs = process.argv.slice(2);
let configPath: string | undefined;
if (scriptArgs.length > 0) {
  if (scriptArgs.length !== 2 || scriptArgs[0] !== "--config" || !scriptArgs[1]) {
    throw new Error("seed-demo accepts only an optional --config <path> argument");
  }
  configPath = scriptArgs[1];
}

const runtimeDirectory = await mkdtemp(join(tmpdir(), "famplan-demo-seed-"));
const seedFile = join(runtimeDirectory, "seed.sql");

try {
  await writeFile(seedFile, await buildSeedSql(), { mode: 0o600 });
  const args = ["d1", "execute", "famplan", "--local"];
  const persistStatePath = process.env.CLOUDFLARE_VITE_PERSIST_STATE_PATH;
  if (persistStatePath) {
    args.push("--persist-to", persistStatePath);
  }
  if (configPath) {
    args.push("--config", configPath);
  }
  args.push("--file", seedFile);
  await run(wrangler, args);
  console.log("Demo household and users are ready in the local D1 database.");
} finally {
  await rm(runtimeDirectory, { recursive: true, force: true });
}
