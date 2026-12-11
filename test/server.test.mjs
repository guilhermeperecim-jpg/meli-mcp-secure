// End-to-end: starts the real server over stdio with a throwaway tokens dir,
// so no real account is ever touched (no tokens = every API call fails early).
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport, getDefaultEnvironment } from "@modelcontextprotocol/sdk/client/stdio.js";
import { ElicitRequestSchema } from "@modelcontextprotocol/sdk/types.js";

async function start(env, elicit) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mcp-meli-test-"));
  const client = new Client(
    { name: "test", version: "1" },
    elicit ? { capabilities: { elicitation: {} } } : {}
  );
  if (elicit) client.setRequestHandler(ElicitRequestSchema, elicit);
  await client.connect(
    new StdioClientTransport({
      command: process.execPath,
      args: [path.resolve("dist/index.js")],
      env: {
        ...getDefaultEnvironment(),
        ML_TOKENS_FILE: path.join(dir, "tokens.json"),
        ML_CLIENT_ID: "test",
        ML_CLIENT_SECRET: "test",
        // explicit, so a local .env cannot change what is being tested
        ML_READ_ONLY: "true",
        ML_TOOL_PROFILE: "all",
        ML_HUMAN_CONFIRMATION: "true",
        ML_MAX_WRITES_PER_SESSION: "50",
        ...env,
      },
      stderr: "ignore",
    })
  );
  const audit = () =>
    fs.readFileSync(path.join(dir, "audit.log"), "utf8").trim().split("\n").map((l) => JSON.parse(l));
  return { client, audit };
}

const answer = (client, text = "Temos sim, na cor azul.") =>
  client.callTool({ name: "answer_question", arguments: { question_id: 123, text } });
const text = (r) => r.content.map((c) => c.text).join("\n");

test("read-only: no write tool is exposed", async () => {
  const { client } = await start({}, null);
  const { tools } = await client.listTools();
  const names = tools.map((t) => t.name);
  assert.equal(names.includes("update_item"), false);
  assert.equal(names.includes("answer_question"), false);
  assert.equal(names.includes("get_orders"), true);
  await client.close();
});

test("writes are refused when the client cannot ask the human", async () => {
  const { client, audit } = await start({ ML_READ_ONLY: "false" }, null);
  const r = await answer(client);
  assert.equal(r.isError, true);
  assert.match(text(r), /confirmation dialog/);
  assert.equal(audit()[0].result, "refused");
  await client.close();
});

test("human declines: nothing is sent", async () => {
  let shown = "";
  const { client } = await start({ ML_READ_ONLY: "false" }, async (req) => {
    shown = req.params.message;
    return { action: "decline" };
  });
  const r = await answer(client);
  assert.match(text(r), /did not confirm/);
  assert.match(shown, /answer_question/);
  assert.match(shown, /Temos sim, na cor azul\./);
  await client.close();
});

test("accept without ticking the box is still a refusal", async () => {
  const { client } = await start({ ML_READ_ONLY: "false" }, async () => ({
    action: "accept",
    content: { confirm: false },
  }));
  assert.match(text(await answer(client)), /did not confirm/);
  await client.close();
});

test("human confirms: the call goes through, then the session budget stops it", async () => {
  let asked = 0;
  const { client, audit } = await start(
    { ML_READ_ONLY: "false", ML_MAX_WRITES_PER_SESSION: "1" },
    async () => (asked++, { action: "accept", content: { confirm: true } })
  );
  // passes the gate and reaches the API layer, which fails for lack of tokens
  assert.match(text(await answer(client)), /No tokens stored/);
  const second = await answer(client);
  assert.match(text(second), /ML_MAX_WRITES_PER_SESSION/);
  assert.equal(asked, 1, "budget is checked before bothering the human");
  assert.deepEqual(audit().map((e) => e.result), ["error", "refused"]);
  await client.close();
});

test("the human sees what is sent: invisible characters removed before the dialog", async () => {
  let shown = "";
  const { client } = await start({ ML_READ_ONLY: "false" }, async (req) => {
    shown = req.params.message;
    return { action: "decline" };
  });
  await answer(client, "Preço‮ 001‬ ok");
  assert.ok(!shown.includes("‮"));
  assert.match(shown, /Preço 001 ok/);
  await client.close();
});

test("contact info is still blocked after confirmation", async () => {
  const { client } = await start({ ML_READ_ONLY: "false" }, async () => ({
    action: "accept",
    content: { confirm: true },
  }));
  assert.match(text(await answer(client, "chama no whatsapp")), /contact info/);
  await client.close();
});
