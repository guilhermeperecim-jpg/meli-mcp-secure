// Preloaded into the server by server.test.mjs (node --import): replaces fetch
// with a fake Mercado Livre API that answers from fixtures and logs every
// request to FAKE_API_LOG, so tests can check the exact calls made.
import fs from "node:fs";

const SELLER = 999;
const MY_ITEMS = Array.from({ length: 45 }, (_, i) => `MLB${i + 1}`);

function answer(method, url) {
  const p = url.pathname;
  if (p === "/users/me") return { id: SELLER };
  if (p === `/users/${SELLER}/items/search`) return { paging: { total: 45 }, results: MY_ITEMS };
  if (p === "/items/bulk") {
    return url.searchParams.get("ids").split(",").map((id) => ({ id, status_code: 200, body: { id, title: `Item ${id}` } }));
  }
  if (p === "/orders/search") {
    return { paging: { total: 1 }, results: [{ id: 555, buyer: { id: 42, nickname: "COMPRADOR" }, shipping: { id: 777 }, order_items: [] }] };
  }
  if (p === "/questions/search") return { total: 1, questions: [{ id: 1, item_id: "MLB1", from: { id: 42 }, text: "Tem azul?" }] };
  if (method === "POST" && p === "/items") return { id: "MLB999", status: "active" };
  if (p === "/orders/555") return { id: 555, pack_id: 2000000000000777, buyer: { id: 42 } };
  if (p === "/orders/556") return { id: 556, pack_id: null, buyer: { id: 43 } };
  if (method === "GET" && p === `/messages/packs/2000000000000777/sellers/${SELLER}`) {
    return {
      conversation_status: { path: `/packs/2000000000000777/sellers/${SELLER}/conversations/resale-seller` },
      messages: [{ id: "m1", from: { user_id: 3037675074 }, to: { user_id: SELLER }, text: "Oi", message_date: { created: "2026-12-01T10:00:00Z", read: null } }],
    };
  }
  if (method === "GET" && p === `/messages/packs/556/sellers/${SELLER}`) {
    return { conversation_status: { path: `/packs/556/sellers/${SELLER}` }, messages: [] };
  }
  if (method === "POST" && p.startsWith("/messages/packs/")) return { id: "sent1", status: "available" };
  // unblock answers 200 with no body, which must count as success
  if (p.startsWith(`/users/${SELLER}/questions_blacklist`)) return method === "DELETE" ? "" : {};
  if (method === "POST" && p === "/pictures/items/upload") return { id: "pic1" };
  return null;
}

globalThis.fetch = async (input, init = {}) => {
  const url = new URL(input);
  const method = init.method ?? "GET";
  const body = init.body instanceof FormData ? "multipart" : init.body && JSON.parse(init.body);
  fs.appendFileSync(process.env.FAKE_API_LOG, JSON.stringify({ method, path: url.pathname + url.search, body }) + "\n");
  const data = answer(method, url);
  return new Response(data === "" ? "" : JSON.stringify(data ?? { message: "not found in fake API" }), {
    status: data === null ? 404 : 200,
    headers: { "content-type": "application/json" },
  });
};
