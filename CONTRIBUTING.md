# Contribuindo

Obrigado pelo interesse em contribuir com o MCP Mercado Livre! Este guia é curto e prático.

## Rodando localmente

```bash
git clone https://github.com/guilhermeperecim-jpg/meli-mcp-secure.git
cd meli-mcp-secure
npm ci --ignore-scripts
cp .env.example .env   # preencha com suas credenciais de dev do Meli
npm test               # compila e roda todos os testes
npm run auth           # autenticação OAuth (opcional para testar o build)
npm start              # sobe o servidor em stdio
```

Verificação rápida sem credenciais: o comando abaixo deve listar as 32 ferramentas de leitura (com `ML_READ_ONLY=false`, as 41).

```bash
printf '%s\n%s\n%s\n' \
'{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2024-11-05","capabilities":{},"clientInfo":{"name":"smoke","version":"0.1"}}}' \
'{"jsonrpc":"2.0","method":"notifications/initialized"}' \
'{"jsonrpc":"2.0","id":2,"method":"tools/list"}' | node dist/index.js
```

## Padrões do código

- **zod com `.describe()` em todos os campos** — o schema é a documentação que o LLM lê.
- **Descrições das ferramentas em inglês** (são consumidas pelo LLM); README e docs em pt-BR.
- **Erros graciosos**: todo handler envolto em try/catch, retornando `isError: true` com a mensagem clara — nunca derrubar o servidor. Erros do Meli devem incluir o corpo da resposta quando disponível.
- **Respostas compactas**: `JSON.stringify` de objetos reduzidos (só os campos úteis), nunca o payload bruto inteiro da API.
- **Sem dependências novas sem necessidade** — o projeto usa apenas `@modelcontextprotocol/sdk` e `zod`; HTTP é `fetch` nativo.
- Comentários no código só onde a lógica não é óbvia.

## Adicionando uma nova ferramenta (checklist)

1. **Schema zod** com `.describe()` em cada parâmetro (tipos, enums e formatos documentados).
2. **Descrição rica em inglês**: o que faz, QUANDO usar vs. ferramentas relacionadas, significado dos parâmetros, o que retorna e pegadinhas (irreversibilidade, escopos, limites).
3. **Handler** seguindo o padrão `try/catch` + `ok()`/`fail()`, resolvendo o seller id com `getMyUserId()` quando necessário e usando os helpers de `meli-client.ts`.
4. Se precisar de um novo método HTTP ou formato (binário, multipart), adicione o helper em `src/meli-client.ts` seguindo os existentes.
5. **Documentação**: adicione a ferramenta na tabela do `README.md` (grupo correto + marcador 📖/✏️ + contagem total) e crie a seção completa em `docs/tools.md` (parâmetros, endpoint, notas). Atualize `docs/api-map.md` se um endpoint novo for usado.
6. **Segurança**: toda ferramenta passa por `registerTool`. Se ela altera a conta, adicione o nome em `WRITE_TOOLS` (`src/safety.ts`) e nos perfis certos, para ganhar confirmação humana, limite e audit log. Monte o caminho da API com `apiPath`, para que um ID não alcance outro endpoint. Se recebe um caminho de arquivo, confira o tipo pelo conteúdo, não só pela extensão. Se envia texto a compradores, aplique `containsContactInfo`.
7. **Verificação**: `npm test` passa, e um handshake stdio mostra a nova ferramenta no `tools/list`.
8. Operações de escrita devem ter aviso explícito na descrição ("real write operation...").

## Issues e Pull Requests

- **Issues**: descreva o problema, o que você esperava e, se possível, a resposta de erro completa da ferramenta (sem tokens nem dados pessoais!). Sugestões de novas ferramentas são bem-vindas — indique o endpoint da API do Meli correspondente.
- **Vulnerabilidades**: não abra issue pública. Veja o [SECURITY.md](SECURITY.md).
- **PRs**: pequenos e focados. Siga o checklist acima e garanta que `npm test` passa antes de abrir. Descreva no PR como você testou (handshake, chamada real com conta de teste etc.).
