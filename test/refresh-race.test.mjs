import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

// config is read at import time, so point it at a temp file first
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "meli-test-"));
process.env.ML_TOKENS_FILE = path.join(dir, "tokens.json");
process.env.ML_SITE_ID = "MLA";
const { buildAuthUrl, refreshTokens } = await import("../dist/auth.js");

const write = (rt) =>
  fs.writeFileSync(
    process.env.ML_TOKENS_FILE,
    JSON.stringify({ access_token: `at-${rt}`, refresh_token: rt, expires_at: Date.now() + 6 * 3600e3 })
  );

test("refresh lost to another process reuses its newer tokens", async () => {
  write("rt-old");
  // the "other process" wins the race: it saves rt-new, then ML rejects our rt-old
  globalThis.fetch = async () => {
    write("rt-new");
    return new Response(JSON.stringify({ message: "invalid_grant" }), { status: 400 });
  };
  const tokens = await refreshTokens();
  assert.equal(tokens.refresh_token, "rt-new");
});

test("a real refresh failure still throws", async () => {
  write("rt-old");
  globalThis.fetch = async () =>
    new Response(JSON.stringify({ message: "invalid_grant" }), { status: 400 });
  await assert.rejects(refreshTokens(), /invalid_grant/);
});

test("login goes to the seller's country site", () => {
  assert.match(buildAuthUrl("s"), /^https:\/\/auth\.mercadolibre\.com\.ar\/authorization\?/);
});

test("a token answer without refresh_token is refused and nothing is saved", async () => {
  write("rt-old");
  globalThis.fetch = async () =>
    new Response(JSON.stringify({ access_token: "at-2", expires_in: 21600 }), { status: 200 });
  await assert.rejects(refreshTokens(), /Refresh Token/);
  assert.equal(JSON.parse(fs.readFileSync(process.env.ML_TOKENS_FILE, "utf8")).refresh_token, "rt-old");
});

test("successful refresh is saved", async () => {
  write("rt-old");
  globalThis.fetch = async () =>
    new Response(JSON.stringify({ access_token: "at-2", refresh_token: "rt-2", expires_in: 21600 }), { status: 200 });
  await refreshTokens();
  assert.equal(JSON.parse(fs.readFileSync(process.env.ML_TOKENS_FILE, "utf8")).refresh_token, "rt-2");
  assert.deepEqual(fs.readdirSync(dir), ["tokens.json"], "no leftover temp file");
});
