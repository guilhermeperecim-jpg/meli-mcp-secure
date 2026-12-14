# Guia de instalação (para iniciantes)

Este guia assume que você **nunca** usou MCP nem a API do Mercado Livre. Siga os passos na ordem e, ao final, você terá um assistente de IA (Claude, Cursor ou Kimi Code) conversando com a sua conta de vendedor do Mercado Livre.

> **Não use `npx @gustavohssouza/mcp-mercadolivre`.** Esse comando instala o projeto original, sem as proteções desta edição. Instale a partir do código-fonte, como abaixo.

---

## Pré-requisitos

### Node.js 22 ou superior

1. Baixe e instale a versão LTS em [nodejs.org](https://nodejs.org/) (o botão grande verde já serve).
2. Verifique no terminal:
   ```bash
   node -v
   ```
   Deve aparecer algo como `v22.x.x` — qualquer versão **22 ou maior** funciona.

### Git

- macOS: `git --version` (o sistema oferece instalar as ferramentas de linha de comando se necessário).
- Windows: instale por [git-scm.com](https://git-scm.com/).
- Linux: `sudo apt install git` (Debian/Ubuntu) ou equivalente.

> **Alternativa:** se preferir não instalar Node, dá para rodar tudo com Docker — veja a seção [Alternativa: Docker](#alternativa-docker). Os passos 2 e 3 (app no Meli e `.env`) são necessários de qualquer forma.

---

## Passo 1 — Clonar o repositório

```bash
git clone https://github.com/guilhermeperecim-jpg/meli-mcp-secure.git
cd meli-mcp-secure
```

## Passo 2 — Criar o aplicativo no portal de desenvolvedores do Mercado Livre

1. Acesse [developers.mercadolivre.com.br](https://developers.mercadolivre.com.br) e entre com a **mesma conta que você usa para vender** no Mercado Livre.
2. Se for a primeira vez, aceite os termos para ativar sua conta de desenvolvedor.
3. Clique em **Criar nova aplicação** ("Create new application") e preencha:
   - **Nome**: algo como `meu-mcp` (só você verá).
   - **Tipo de solução**: pode escolher a opção genérica/outros.
   - **URIs de redirect**: o formulário exige `https` e recusa `localhost`. Cadastre um endereço `https` que seja seu, como `https://SEU-USUARIO.github.io/callback` (todo usuário do GitHub tem esse domínio, mesmo sem site publicado), e clique em **Adicionar URI de redirect**. Esse endereço vai no `.env` (passo 3) e faz o login ter um passo manual (passo 5).
   - **Fluxos OAuth**: marque **Authorization Code** e **Refresh Token**. Sem Refresh Token, o acesso expira em 6 horas e você teria que autorizar de novo. Desmarque **Client Credentials**, que o projeto não usa.
   - **PKCE necessário**: deixe desmarcado. O login do projeto não usa PKCE, e com ele marcado o login falha.
   - **Negócios**: só **Mercado Livre**. VIS é para classificados de veículos, imóveis e serviços.
   - **Permissões funcionais**: comece com **Somente leitura**. Assim, o próprio Mercado Livre recusa qualquer alteração, mesmo que algo dê errado.

     | Permissão | Para quê, no MCP |
     |---|---|
     | Publicação e sincronização | Anúncios, categorias, catálogo |
     | Comunicação pré e pós-venda | Perguntas, mensagens, reclamações, devoluções |
     | Vendas e envios | Pedidos, envios, etiquetas |
     | Métricas do negócio | Visitas, tendências, reputação |
     | Promoções, cupons e descontos | Promoções |
     | Publicidade | Mercado Ads (só se você usa) |

     Deixe **Faturamento** desligado: o MCP não usa, e ela dá acesso a notas fiscais, saldo e relatórios financeiros. Para liberar alterações depois, troque só a área necessária para **Leitura e escrita**. Para responder perguntas, por exemplo, basta "Comunicação pré e pós-venda".
   - **URL de retornos de chamada de notificação**: deixe em branco, sem nenhum tópico marcado. O MCP consulta a API quando o agente pede e não recebe avisos.
4. Salve. O aplicativo pode ficar **em revisão** por algumas horas ou dias. Quando for aprovado, anote o **Client ID** (também chamado de *App ID*) e o **Client Secret** (*Secret Key*), que ficam na tela de detalhes do aplicativo. O Client Secret é uma senha: não compartilhe nem suba no git.

## Passo 3 — Configurar o arquivo .env

```bash
cp .env.example .env
```

Abra o `.env` num editor e preencha:

```
ML_CLIENT_ID=1234567890123456        # seu Client ID (App ID)
ML_CLIENT_SECRET=aBcDeFgHiJkLmNoPqR  # seu Client Secret
ML_SITE_ID=MLB                       # site: MLB = Brasil (não mude se vende no BR)
ML_REDIRECT_URI=https://SEU-USUARIO.github.io/callback   # o mesmo endereço cadastrado no aplicativo
```

## Passo 4 — Instalar dependências e compilar

```bash
npm ci --ignore-scripts
npm run build
```

Saída esperada: o `npm ci` termina com algo como `added N packages` e o `npm run build` termina **sem mensagens de erro** (o TypeScript é silencioso quando dá tudo certo). Isso gera a pasta `dist/`.

## Passo 5 — Autenticar (conectar sua conta do Meli)

```bash
npm run auth
```

O que vai acontecer:

1. O terminal mostra uma URL longa de autorização e o navegador abre sozinho nela.
2. Faça login no Mercado Livre (se ainda não estiver logado) e clique em **Autorizar**.
3. O navegador vai para o endereço cadastrado e mostra uma página de erro (um 404, no caso do GitHub). É esperado. A barra de endereço fica assim:
   `https://SEU-USUARIO.github.io/callback?code=TG-...&state=...`
4. Troque só o começo, `https://SEU-USUARIO.github.io`, por `http://localhost:3333`, mantendo o resto, e aperte Enter:
   `http://localhost:3333/callback?code=TG-...&state=...`
   Faça isso logo, porque o código expira em poucos minutos.
5. Aparece **"Autenticacao concluida!"**, e pode fechar a aba. No terminal aparece `Tokens saved to .../tokens.json`.

Pronto! O servidor guarda os tokens em `~/.mcp-mercadolivre/tokens.json` e os renova sozinho. O access token dura 6 horas, e a renovação automática vem do fluxo Refresh Token marcado no aplicativo.

## Passo 6 — Conectar no seu cliente MCP

Escolha o seu cliente abaixo. Em todos os casos, substitua `/caminho/absoluto/para/meli-mcp-secure` pelo caminho real da pasta (rode `pwd` dentro dela para descobrir).

### Claude Desktop

Arquivo de configuração:

- **macOS**: `~/Library/Application Support/Claude/claude_desktop_config.json`
- **Windows**: `%APPDATA%\Claude\claude_desktop_config.json`
- **Linux**: `~/.config/Claude/claude_desktop_config.json`

Conteúdo (se o arquivo já existir, adicione só a entrada `"mercadolivre"` dentro de `mcpServers`):

```json
{
  "mcpServers": {
    "mercadolivre": {
      "command": "node",
      "args": ["/caminho/absoluto/para/meli-mcp-secure/dist/index.js"]
    }
  }
}
```

As credenciais ficam só no `.env` do Passo 3, nunca no JSON do cliente: esse arquivo costuma ser lido por outros programas e às vezes vai parar em backups ou no git.

Feche e reabra o Claude Desktop completamente. As ferramentas aparecem pelo ícone de ferramentas na conversa.

### Cursor

Arquivo de configuração (crie se não existir):

- **Global** (todos os projetos): `~/.cursor/mcp.json`
- **Por projeto**: `.cursor/mcp.json` na pasta do projeto

Mesmo JSON do Claude Desktop acima. Depois: **Settings → MCP** e verifique se o servidor `mercadolivre` aparece como ativo (pode ser preciso clicar em refresh/restart).

### Kimi Code

Arquivo de configuração:

- **Global** (todos os projetos): `~/.kimi-code/mcp.json`
- **Por projeto**: `.kimi-code/mcp.json` na pasta do projeto

Mesmo JSON acima. Alternativamente, rode `/mcp-config` dentro do Kimi Code para adicionar de forma interativa, e `/mcp` para ver o status da conexão.

---

## Alternativa: Docker

Se preferir Docker em vez de Node local:

```bash
docker compose build
docker compose --profile auth run --rm --service-ports auth   # autenticação (equivale ao npm run auth)
docker compose run --rm mcp-mercadolivre                      # teste manual do servidor
```

E no cliente MCP, use a variante Docker do JSON (veja [Uso com Docker Compose no README](../README.md#uso-com-docker-compose)). Os tokens ficam no volume `meli-data`, compartilhado entre a autenticação e o servidor.

---

## Primeiros comandos para testar

Abra uma conversa nova no seu cliente e experimente pedir:

- **"Liste meus anúncios ativos"** → usa `get_my_items`
- **"Quais perguntas eu tenho sem resposta?"** → usa `get_questions` com `UNANSWERED`
- **"Mostre meus últimos 5 pedidos"** → usa `get_orders`
- **"Como está minha reputação no Mercado Livre?"** → usa `get_seller_reputation`
- **"Busque o preço médio de 'cafeteira espresso' no Mercado Livre"** → usa `search_products`
- **"Quero anunciar um iPhone 13 128GB. Me ajude a criar o anúncio"** → o assistente segue o fluxo `predict_category` → `get_category_attributes` → `create_item` (confirme os dados antes de publicar!)

> O servidor começa em **somente leitura**. Quando você liberar a escrita (`ML_READ_ONLY=false`), cada alteração real (criar anúncio, responder pergunta, enviar mensagem) abre uma janela de confirmação no seu cliente. Leia o que ela mostra antes de aceitar.

## Problemas?

Consulte a seção [Solução de problemas do README](../README.md#solução-de-problemas) — cobre redirect URI rejeitada, tokens expirados, erros 401, erros de escopo (Ads/Full/Shops) e erros de validação na criação de anúncios. Veja também a seção [Configuração](../README.md#configuração) para o modo somente leitura e os perfis de ferramentas — úteis enquanto você ganha confiança com a ferramenta.
