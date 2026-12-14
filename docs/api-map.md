# Mapa da API do Mercado Livre

Todos os endpoints são relativos a `https://api.mercadolibre.com` (exceto a autorização OAuth, no domínio do país de `ML_SITE_ID`: `auth.mercadolivre.com.br` para MLB, `auth.mercadolibre.com.ar` para MLA, e assim por diante). `{site}` = `ML_SITE_ID` (padrão `MLB`), `{me}` = id do vendedor autenticado via `GET /users/me`.

## Endpoints utilizados

| Método + Endpoint | Ferramenta(s) |
|---|---|
| `GET /sites/{site}/search` | `search_products` |
| `GET /items/{id}` | `get_item` |
| `GET /users/me` | usado por 12 ferramentas para resolver o seller id (`get_my_items`, `get_questions`, `get_orders`, `get_order_messages`, `send_message`, `get_claims`, `get_seller_reputation`, `manage_question_blacklist`, `get_promotions`, `get_fulfillment_stock`, `get_mercado_shop`, `get_warehouses`) |
| `GET /users/{id}/items/search` | `get_my_items` |
| `GET /items/bulk?ids=...` (até 20 por chamada) | `get_my_items` |
| `GET /questions/search` | `get_questions` |
| `GET /orders/search` | `get_orders` |
| `GET /sites/{site}/domain_discovery/search` | `predict_category` |
| `GET /categories/{id}/attributes` | `get_category_attributes` |
| `GET /sites/{site}/listing_types` | `get_listing_types` |
| `GET /sites/{site}/listing_prices` | `get_listing_prices` |
| `POST /items` | `create_item` |
| `PUT /items/{id}` | `update_item`, `update_item_status` |
| `POST /answers` | `answer_question` |
| `POST /pictures`, `POST /pictures/items/upload` | `upload_picture` |
| `GET /shipments/{id}` | `get_shipment` |
| `GET /shipment_labels` | `get_shipment_label` |
| `GET /messages/packs/{pack_id}/sellers/{me}?tag=post_sale&mark_as_read=false` | `get_order_messages`, `send_message` |
| `POST /messages/packs/{pack_id}/sellers/{me}[/conversations/{type}]?tag=post_sale` | `send_message` |
| `GET /orders/{order_id}` | `get_order_messages`, `send_message` (descobrir `pack_id` e `buyer.id`) |
| `GET /post-purchase/v1/claims/search` | `get_claims` |
| `GET /post-purchase/v1/claims/{id}` | `get_claim_detail` |
| `GET /post-purchase/v1/claims/{id}/messages` | `get_claim_detail` |
| `POST /post-purchase/v1/claims/{id}/actions/send-message` | `send_claim_message` |
| `GET /post-purchase/v2/claims/{id}/returns` | `get_returns` |
| `GET /users/{id}` | `get_seller_reputation` |
| `GET /items/visits` | `get_item_visits` |
| `GET /products/search` | `search_catalog` |
| `GET /products/{id}` | `get_catalog_product` |
| `POST /items/catalog_listings` | `create_catalog_listing` |
| `GET /suggestions/items/{id}/details` | `get_price_suggestion` |
| `GET /trends/{site}`, `GET /trends/{site}/{category_id}` | `get_trends` |
| `GET /currency_conversions/search` | `convert_currency` |
| `GET /sites/{site}/categories` | `get_site_categories` |
| `GET /categories/{id}` | `get_category` |
| `GET /users/{me}/questions_blacklist` | `manage_question_blacklist` (list) |
| `POST /users/{me}/questions_blacklist` | `manage_question_blacklist` (block) |
| `DELETE /users/{me}/questions_blacklist/{user_id}` | `manage_question_blacklist` (unblock) |
| `GET /seller-promotions/users/{me}?app_version=v2` | `get_promotions` |
| `GET /seller-promotions/promotions/{id}/items?app_version=v2` | `get_promotion_items` |
| `POST /seller-promotions/items/{item_id}?app_version=v2` | `add_item_to_promotion` |
| `GET /advertising/advertisers?product_id=PADS` (`Api-Version: 1`) | `get_ads_campaigns` (acha a conta de Ads do site) |
| `GET /advertising/{site}/advertisers/{advertiser_id}/product_ads/campaigns/search` (`Api-Version: 2`) | `get_ads_campaigns` |
| `GET /advertising/{site}/product_ads/campaigns/{id}` (`Api-Version: 2`) | `get_ads_campaign_metrics` |
| `GET /fulfillment/stock` | `get_fulfillment_stock` |
| `GET /users/{me}/shop` | `get_mercado_shop` |
| `GET /shops/search` | `get_mercado_shop` (fallback) |
| `GET /user-warehouses` | `get_warehouses` |
| `GET https://auth.mercadolivre.com.br/authorization` (ou o domínio do país) | fluxo OAuth (`auth-cli`) |
| `POST /oauth/token` | fluxo OAuth (`auth-cli`, refresh em `auth.ts`) |

## Cobertura

### Áreas cobertas

- **Busca e itens**: search público, detalhe, multiget, visitas
- **Publicação de anúncios**: previsão de categoria, atributos obrigatórios, tipos/taxas de anúncio, criação, upload de fotos
- **Gestão de anúncios**: atualização de preço/estoque/título, pausa/ativação/fechamento
- **Perguntas**: busca, resposta, blacklist
- **Pedidos e envios**: busca de pedidos, detalhe do envio, etiqueta (PDF/ZPL2)
- **Mensageria pós-venda**: leitura e envio (orders + claims)
- **Pós-compra**: reclamações (v1) e devoluções (v2)
- **Reputação e métricas**: termômetro do vendedor, visitas por anúncio
- **Catálogo**: busca de produtos, buy box, opt-in de anúncio
- **Preço e mercado**: sugestão de preço, tendências, câmbio
- **Categorias**: navegação pela árvore e configurações
- **Promoções**: campanhas, itens participantes, inscrição de itens
- **Mercado Ads (Product Ads)**: campanhas e métricas (somente leitura)
- **Fulfillment (Full)**: consulta de estoque
- **Mercado Shops & depósitos**: dados da loja e origens de estoque

### Áreas intencionalmente não cobertas

- **Webhooks / notificações**: exigem um endpoint HTTPS público para receber callbacks — fora do escopo de um servidor MCP local (stdio). O modelo aqui é pull (o LLM consulta sob demanda).
- **Mercado Pago / pagamentos**: escopo financeiro separado, com credenciais e APIs próprias.
- **Mercado Envios Flex / logística própria**: configuração operacional específica de cada conta.
- **Gestão de campanhas de Ads (escrita)**: criar/pausar campanhas e alterar orçamento ficou de fora deliberadamente — apenas leitura, para evitar alterações de gasto publicitário por comando de voz/texto.
- **Moderação e reputação de compradores**: endpoints administrativos não relacionados à operação do vendedor.
- **Classificados (imóveis/veículos/serviços)**: fluxo de anúncio distinto, com regras próprias.
- **Multi-conta**: o servidor opera uma única conta autenticada por instalação (um `tokens.json`).
