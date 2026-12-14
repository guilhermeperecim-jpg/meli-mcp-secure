// End-to-end: starts the real server over stdio with a throwaway tokens dir,
// so no real account is ever touched (no tokens = every API call fails early;
// with `api`, fetch is replaced by the fake API in fake-api.mjs).
import { after, test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport, getDefaultEnvironment } from "@modelcontextprotocol/sdk/client/stdio.js";
import { ElicitRequestSchema } from "@modelcontextprotocol/sdk/types.js";

// a failed assertion skips the test's own close(); without this the server
// child keeps the test process (and CI) running forever
const clients = [];
after(() => Promise.all(clients.map((c) => c.close())));

async function start(env, elicit, api = false) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mcp-meli-test-"));
  if (api) {
    const tokens = { access_token: "fake", refresh_token: "fake", expires_at: Date.now() + 3600e3 };
    fs.writeFileSync(path.join(dir, "tokens.json"), JSON.stringify(tokens));
  }
  const client = new Client(
    { name: "test", version: "1" },
    elicit ? { capabilities: { elicitation: {} } } : {}
  );
  if (elicit) client.setRequestHandler(ElicitRequestSchema, elicit);
  clients.push(client);
  await client.connect(
    new StdioClientTransport({
      command: process.execPath,
      args: [
        ...(api ? ["--import", pathToFileURL(path.resolve("test/fake-api.mjs")).href] : []),
        path.resolve("dist/index.js"),
      ],
      env: {
        ...getDefaultEnvironment(),
        FAKE_API_LOG: path.join(dir, "api.log"),
        ML_TOKENS_FILE: path.join(dir, "tokens.json"),
        ML_SITE_ID: "MLB",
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
  const lines = (file) =>
    fs.readFileSync(path.join(dir, file), "utf8").trim().split("\n").map((l) => JSON.parse(l));
  return { client, audit: () => lines("audit.log"), requests: () => lines("api.log") };
}

const confirm = async () => ({ action: "accept", content: { confirm: true } });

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

test("parallel writes cannot get past the session budget", async () => {
  let asked = 0;
  const { client } = await start(
    { ML_READ_ONLY: "false", ML_MAX_WRITES_PER_SESSION: "1" },
    // the human takes a moment, so both calls are in flight at once
    async () => (asked++, await new Promise((r) => setTimeout(r, 200)), { action: "accept", content: { confirm: true } })
  );
  const results = await Promise.all([answer(client), answer(client), answer(client)]);
  assert.equal(results.filter((r) => /ML_MAX_WRITES_PER_SESSION/.test(text(r))).length, 2);
  assert.equal(asked, 1);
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

// Endpoints below follow developers.mercadolivre.com.br, read 2026-12-11.

test("get_my_items details every listing, 20 ids per /items/bulk call", async () => {
  const { client, requests } = await start({}, null, true);
  const r = await client.callTool({ name: "get_my_items", arguments: { limit: 45 } });
  assert.match(text(r), /MLB45/);
  const bulk = requests().filter((q) => q.path.startsWith("/items/bulk"));
  assert.deepEqual(bulk.map((q) => new URL(q.path, "http://x").searchParams.get("ids").split(",").length), [20, 20, 5]);
  await client.close();
});

test("messages: read by pack id without marking read, reply through the messaging agent", async () => {
  const { client, requests } = await start({ ML_READ_ONLY: "false" }, confirm, true);
  const read = await client.callTool({ name: "get_order_messages", arguments: { order_id: 555 } });
  assert.match(text(read), /2026-12-01T10:00:00Z/);
  const sent = await client.callTool({ name: "send_message", arguments: { order_id: 555, text: "Seu pedido saiu hoje." } });
  assert.ok(!sent.isError, text(sent));
  const log = requests();
  const reads = log.filter((q) => q.method === "GET" && q.path.startsWith("/messages/"));
  assert.ok(reads.length === 2 && reads.every((q) => q.path.startsWith("/messages/packs/2000000000000777/sellers/999?") && q.path.includes("mark_as_read=false")));
  const posts = log.filter((q) => q.method === "POST");
  assert.deepEqual(posts, [{
    method: "POST",
    path: "/messages/packs/2000000000000777/sellers/999/conversations/resale-seller?tag=post_sale",
    body: { from: { user_id: 999 }, to: { user_id: 3037675074 }, text: "Seu pedido saiu hoje." },
  }]);
  await client.close();
});

test("messages: outside MLB/MLC a plain conversation goes to the buyer; no pack falls back to the order id", async () => {
  const { client, requests } = await start({ ML_READ_ONLY: "false", ML_SITE_ID: "MLA" }, confirm, true);
  await client.callTool({ name: "send_message", arguments: { order_id: 556, text: "Obrigado!" } });
  const [post] = requests().filter((q) => q.method === "POST");
  assert.equal(post.path, "/messages/packs/556/sellers/999?tag=post_sale");
  assert.deepEqual(post.body.to, { user_id: 43 });
  await client.close();
});

test("question blacklist: block and unblock change the seller's own list", async () => {
  const { client, requests } = await start({ ML_READ_ONLY: "false" }, confirm, true);
  await client.callTool({ name: "manage_question_blacklist", arguments: { action: "block", user_id: 42 } });
  const unblock = await client.callTool({ name: "manage_question_blacklist", arguments: { action: "unblock", user_id: 42 } });
  assert.ok(!unblock.isError, "a 200 with an empty body is a success: " + text(unblock));
  const writes = requests().filter((q) => q.method !== "GET").map((q) => [q.method, q.path, q.body]);
  assert.deepEqual(writes, [
    ["POST", "/users/999/questions_blacklist", { user_id: 42 }],
    ["DELETE", "/users/999/questions_blacklist/42", undefined],
  ]);
  assert.equal(requests().filter((q) => q.path === "/users/me").length, 1, "seller id is cached");
  await client.close();
});

test("orders and questions carry the ids other tools need", async () => {
  const { client } = await start({}, null, true);
  const orders = text(await client.callTool({ name: "get_orders", arguments: {} }));
  assert.match(orders, /"buyer_id": 42/);
  assert.match(orders, /"shipping_id": 777/);
  const questions = text(await client.callTool({ name: "get_questions", arguments: {} }));
  assert.match(questions, /"buyer_id": 42/);
  await client.close();
});

test("create_item: uploaded picture ids go as {id}, URLs as {source}", async () => {
  const { client, requests } = await start({ ML_READ_ONLY: "false" }, confirm, true);
  const r = await client.callTool({
    name: "create_item",
    arguments: { title: "Caneca azul", category_id: "MLB1", price: 50, available_quantity: 3, pictures: ["pic1", "https://exemplo.com/caneca.jpg"] },
  });
  assert.ok(!r.isError, text(r));
  const [post] = requests().filter((q) => q.method === "POST" && q.path === "/items");
  assert.deepEqual(post.body.pictures, [{ id: "pic1" }, { source: "https://exemplo.com/caneca.jpg" }]);
  await client.close();
});

test("ids that would reach another endpoint are refused before any request", async () => {
  const { client, requests } = await start({}, null, true);
  for (const item_id of ["./MLB1", "MLB1/description"]) {
    const r = await client.callTool({ name: "get_item", arguments: { item_id } });
    assert.match(text(r), /suspicious id/, item_id);
  }
  assert.throws(() => requests(), /ENOENT/, "no request reached the API");
  await client.close();
});

test("a local picture goes to /pictures/items/upload; upload_video is gone", async () => {
  const img = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "mcp-meli-img-")), "foto.jpg");
  const fake = img.replace("foto.jpg", "tokens.jpg");
  fs.writeFileSync(img, Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0x10]));
  fs.writeFileSync(fake, '{"refresh_token":"x"}');
  const { client, requests } = await start({ ML_READ_ONLY: "false" }, confirm, true);
  assert.match(text(await client.callTool({ name: "upload_picture", arguments: { file_path: fake } })), /not a JPEG/);
  const r = await client.callTool({ name: "upload_picture", arguments: { file_path: img } });
  assert.match(text(r), /pic1/);
  assert.deepEqual(requests().filter((q) => q.method === "POST").map((q) => [q.path, q.body]), [["/pictures/items/upload", "multipart"]]);
  const { tools } = await client.listTools();
  assert.equal(tools.some((t) => t.name === "upload_video"), false);
  await client.close();
});

test("category, claims, returns, promotions and ads use Meli's current endpoints", async () => {
  const { client, requests } = await start({ ML_READ_ONLY: "false" }, confirm, true);
  const call = async (name, args) => {
    const r = await client.callTool({ name, arguments: args });
    assert.ok(!r.isError, `${name}: ${text(r)}`);
    return text(r);
  };
  assert.match(await call("predict_category", { title: "Caneca azul" }), /"id": "MLB1"[\s\S]*"value_name": "Azul"/);
  assert.match(await call("get_claims", { status: "opened", date_from: "2026-12-01T00:00:00.000-03:00" }), /"id": 5001/);
  assert.match(await call("get_claim_detail", { claim_id: 5001 }), /"related_entities": \[\s*"return"[\s\S]*"to": "respondent"/);
  // the answer is plain text: a sent message must not be reported as a failure
  assert.match(await call("send_claim_message", { claim_id: 5001, text: "Já enviamos a troca." }), /"sent": true/);
  const ret = await call("get_returns", { claim_id: 5001 });
  assert.match(ret, /"tracking_number": "BR123"/);
  assert.doesNotMatch(ret, /Rua X/, "the return address is not passed on");
  const promos = await call("get_promotions", { status: "candidate" });
  assert.match(promos, /P-MLB1/);
  assert.doesNotMatch(promos, /P-MLB2/);
  assert.match(await call("get_promotion_items", { promotion_id: "P-MLB1", promotion_type: "DEAL" }), /"search_after": "next1"/);
  assert.match(
    await call("add_item_to_promotion", { item_id: "MLB1", promotion_id: "P-MLB1", promotion_type: "DEAL", deal_price: 45 }),
    /"original_price": 50/
  );
  assert.match(await call("get_ads_campaigns", { status: "active" }), /"acos_target": 9/);
  assert.match(await call("get_ads_campaign_metrics", { campaign_id: 111, date_from: "2026-12-01", date_to: "2026-12-10" }), /"impressions": 1000/);

  const log = requests();
  const calls = log.map((q) => `${q.method} ${decodeURIComponent(q.path.replace(/\+/g, " "))}${q.version ? ` (Api-Version ${q.version})` : ""}`);
  for (const expected of [
    "GET /sites/MLB/domain_discovery/search?q=Caneca azul&limit=3",
    "GET /post-purchase/v1/claims/search?players.user_id=999&players.role=respondent&status=opened&range=date_created:after:2026-12-01T00:00:00.000-03:00&limit=10",
    "GET /post-purchase/v1/claims/5001",
    "GET /post-purchase/v1/claims/5001/messages",
    "POST /post-purchase/v1/claims/5001/actions/send-message",
    "GET /post-purchase/v2/claims/5001/returns",
    "GET /seller-promotions/users/999?app_version=v2",
    "GET /seller-promotions/promotions/P-MLB1/items?promotion_type=DEAL&limit=20&app_version=v2",
    "POST /seller-promotions/items/MLB1?app_version=v2",
    "GET /advertising/advertisers?product_id=PADS (Api-Version 1)",
    "GET /advertising/MLB/advertisers/123/product_ads/campaigns/search?filters[status]=active&limit=20 (Api-Version 2)",
    "GET /advertising/MLB/product_ads/campaigns/111?date_from=2026-12-01&date_to=2026-12-10&metrics=prints,clicks,ctr,cost,cpc,acos,roas,units_quantity,total_amount (Api-Version 2)",
  ]) {
    assert.ok(calls.includes(expected), `missing: ${expected}\ngot:\n${calls.join("\n")}`);
  }
  const posts = log.filter((q) => q.method === "POST").map((q) => q.body);
  assert.deepEqual(posts, [
    { receiver_role: "complainant", message: "Já enviamos a troca.", attachments: [] },
    { promotion_id: "P-MLB1", promotion_type: "DEAL", deal_price: 45 },
  ]);
  await client.close();
});
