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
  // endpoints as documented by Meli in Dec 2026
  if (p === "/sites/MLB/domain_discovery/search") {
    return [{ domain_id: "MLB-MUGS", domain_name: "Canecas", category_id: "MLB1", category_name: "Canecas", attributes: [{ id: "COLOR", value_id: "52028", value_name: "Azul" }] }];
  }
  if (p === "/post-purchase/v1/claims/search") {
    return { paging: { total: 1 }, data: [{ id: 5001, type: "mediations", status: "opened", stage: "claim", resource_id: 555, reason_id: "PDD9549" }] };
  }
  if (p === "/post-purchase/v1/claims/5001") return { id: 5001, status: "opened", stage: "claim", players: [], related_entities: ["return"] };
  if (method === "GET" && p === "/post-purchase/v1/claims/5001/messages") {
    return [{ sender_role: "complainant", receiver_role: "respondent", message: "Veio quebrada", message_date: "2026-12-02T10:00:00.000-03:00" }];
  }
  // the documented answer to send-message is plain text, not JSON
  if (method === "POST" && p === "/post-purchase/v1/claims/5001/actions/send-message") return "status 201 created";
  if (p === "/post-purchase/v2/claims/5001/returns") {
    return {
      id: 7001, claim_id: 5001, status: "shipped", subtype: "return_total", status_money: "retained",
      orders: [{ order_id: 555, item_id: "MLB1", return_quantity: 1 }],
      shipments: [{ shipment_id: 888, status: "shipped", tracking_number: "BR123", type: "return", destination: { name: "seller_address", shipping_address: { street_name: "Rua X" } } }],
    };
  }
  if (p === `/seller-promotions/users/${SELLER}`) {
    return { results: [{ id: "P-MLB1", type: "DEAL", status: "candidate", name: "Natal" }, { id: "P-MLB2", type: "MARKETPLACE_CAMPAIGN", status: "started", name: "Cofinanciada" }] };
  }
  if (p === "/seller-promotions/promotions/P-MLB1/items") {
    return { results: [{ id: "MLB1", status: "started", price: 45, original_price: 50 }], paging: { searchAfter: "next1" } };
  }
  if (method === "GET" && p === "/items/MLB1") return { id: "MLB1", price: 50 };
  if (method === "POST" && p === "/seller-promotions/items/MLB1") return { price: 45, original_price: 50 };
  if (p === "/advertising/advertisers") return { advertisers: [{ advertiser_id: 321, site_id: "MLA" }, { advertiser_id: 123, site_id: "MLB" }] };
  if (p === "/advertising/MLB/advertisers/123/product_ads/campaigns/search") {
    return { paging: { total: 1 }, results: [{ id: 111, name: "Canecas", status: "active", budget: 28, currency_id: "BRL", strategy: "PROFITABILITY", acos_target: 9 }] };
  }
  if (p === "/advertising/MLB/product_ads/campaigns/111") {
    return { id: 111, name: "Canecas", metrics: { prints: 1000, clicks: 10, ctr: 1, cost: 5, cpc: 0.5, acos: 10, roas: 10, units_quantity: 2, total_amount: 50 } };
  }
  return null;
}

globalThis.fetch = async (input, init = {}) => {
  const url = new URL(input);
  const method = init.method ?? "GET";
  const body = init.body instanceof FormData ? "multipart" : init.body && JSON.parse(init.body);
  const version = init.headers?.["Api-Version"];
  fs.appendFileSync(process.env.FAKE_API_LOG, JSON.stringify({ method, path: url.pathname + url.search, body, version }) + "\n");
  const data = answer(method, url);
  return new Response(typeof data === "string" ? data : JSON.stringify(data ?? { message: "not found in fake API" }), {
    status: data === null ? 404 : 200,
    headers: { "content-type": "application/json" },
  });
};
