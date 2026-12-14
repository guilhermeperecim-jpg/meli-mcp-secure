import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const rootDir = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  ".."
);

// .env is loaded only from the server's own folder, never the cwd: MCP clients
// start the server inside arbitrary projects whose .env could loosen the
// safety settings. Missing .env is fine when the MCP client config sets env.
function loadDotEnv(): void {
  let content: string;
  try {
    content = fs.readFileSync(path.join(rootDir, ".env"), "utf8");
  } catch {
    return;
  }
  for (const line of content.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    let value = trimmed.slice(eq + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    } else {
      value = value.replace(/\s+#.*$/, ""); // inline comment, as in KEY=value # note
    }
    if (!(key in process.env)) process.env[key] = value;
  }
}

loadDotEnv();

// Tokens live in a fixed per-user folder, never in the cwd: MCP clients start
// the server from arbitrary (often git-tracked) project folders.
const tokensFile =
  process.env.ML_TOKENS_FILE ||
  path.join(os.homedir(), ".mcp-mercadolivre", "tokens.json");

export const config = {
  clientId: process.env.ML_CLIENT_ID ?? "",
  clientSecret: process.env.ML_CLIENT_SECRET ?? "",
  siteId: process.env.ML_SITE_ID || "MLB",
  redirectUri: process.env.ML_REDIRECT_URI || "http://localhost:3333/callback",
  tokensFile,
  // audit.log and labels/ sit next to the tokens (the package dir is the npx cache)
  dataDir: path.dirname(tokensFile),
  // raw values, validated (fail-closed) by resolveSafety()
  readOnly: process.env.ML_READ_ONLY,
  toolProfile: process.env.ML_TOOL_PROFILE,
  maxPriceChangePct: process.env.ML_MAX_PRICE_CHANGE_PCT,
  humanConfirmation: process.env.ML_HUMAN_CONFIRMATION,
  maxWritesPerSession: process.env.ML_MAX_WRITES_PER_SESSION,
};
