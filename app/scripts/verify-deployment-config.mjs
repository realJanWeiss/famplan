import { readFile } from "node:fs/promises";
import { resolve } from "node:path";

const configPath = resolve(import.meta.dirname, "..", "wrangler.jsonc");
const config = await readFile(configPath, "utf8");
const failures = [];

if (config.includes('"database_id": "00000000-0000-0000-0000-000000000000"')) {
  failures.push("replace the placeholder D1 database_id");
}
if (!/"compatibility_flags"\s*:\s*\[[^\]]*"nodejs_compat"/s.test(config)) {
  failures.push('include "nodejs_compat" in compatibility_flags');
}
if (!/"main"\s*:\s*"@tanstack\/react-start\/server-entry"/.test(config)) {
  failures.push("use the TanStack Start server entry");
}
if (!/"migrations_dir"\s*:\s*"drizzle\/migrations"/.test(config)) {
  failures.push("configure the committed D1 migrations directory");
}

if (failures.length > 0) {
  throw new Error(`Deployment configuration is not ready:\n- ${failures.join("\n- ")}`);
}

console.log("Deployment configuration is ready.");
