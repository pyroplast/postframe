// Manage REST API keys: npm run api-key -- create "n8n" | list | revoke <id>
import { createApiKey, listApiKeys, revokeApiKey } from "../lib/server/api-keys";

const [cmd, arg] = process.argv.slice(2);
if (cmd === "create") {
  const k = createApiKey(arg ?? "API key");
  console.log(`Created "${arg ?? "API key"}" (${k.id}).\nKey (shown once, store it safely):\n\n  ${k.key}\n`);
} else if (cmd === "list") {
  for (const k of listApiKeys()) console.log(`${k.id}  ${k.prefix}…  ${k.name}  ${k.revokedAt ? "revoked" : k.lastUsedAt ? `last used ${k.lastUsedAt.toISOString()}` : "never used"}`);
} else if (cmd === "revoke" && arg) {
  console.log(revokeApiKey(arg) ? "Revoked." : "Not found or already revoked.");
} else {
  console.log('Usage: npm run api-key -- create "<name>" | list | revoke <id>');
  process.exitCode = 1;
}
