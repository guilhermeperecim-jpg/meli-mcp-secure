import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";

// config.js reads the .env next to its own folder, so a copy in a temp dir
// reads a test .env and never the real one.
test(".env: inline comments are dropped, empty values fall back to defaults", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "meli-env-"));
  fs.mkdirSync(path.join(dir, "dist"));
  fs.copyFileSync("dist/config.js", path.join(dir, "dist", "config.js"));
  fs.writeFileSync(path.join(dir, "package.json"), '{"type":"module"}');
  fs.writeFileSync(
    path.join(dir, ".env"),
    [
      "# comment line",
      "ML_CLIENT_ID=1234567890   # seu Client ID",
      'ML_CLIENT_SECRET="abc #def"',
      "ML_SITE_ID=MLB # Brasil",
      "ML_REDIRECT_URI=https://exemplo.github.io/callback # o mesmo do app",
      "ML_TOKENS_FILE=",
    ].join("\n")
  );
  for (const key of Object.keys(process.env)) if (key.startsWith("ML_")) delete process.env[key];
  const { config } = await import(pathToFileURL(path.join(dir, "dist", "config.js")).href);
  assert.equal(config.clientId, "1234567890");
  assert.equal(config.clientSecret, "abc #def", "a quoted # is part of the value");
  assert.equal(config.siteId, "MLB");
  assert.equal(config.redirectUri, "https://exemplo.github.io/callback");
  assert.equal(config.tokensFile, path.join(os.homedir(), ".mcp-mercadolivre", "tokens.json"));
});
