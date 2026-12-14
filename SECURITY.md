# Segurança

## Como reportar uma vulnerabilidade

Não abra uma issue pública. Use **Report a vulnerability** na aba **Security** deste repositório (GitHub private vulnerability reporting). Inclua:

- os passos para reproduzir;
- a versão ou o commit;
- o impacto que você vê.

Não envie tokens, client secret nem dados de compradores.

## O que este servidor protege

- **A conta de vendedor:** anúncios, preços, estoque, respostas públicas, mensagens e reputação.
- **Os dados de compradores:** nomes, endereços e conversas.
- **As credenciais:** client secret do aplicativo e tokens OAuth.

## Ameaças consideradas e defesas

| Ameaça | Defesa | Onde |
|---|---|---|
| **Prompt injection indireta.** Um comprador ou concorrente escreve, numa pergunta, mensagem, reclamação ou anúncio, instruções que o agente vai ler. | Confirmação humana de cada escrita, via elicitation do MCP. A janela é respondida pela pessoa, no cliente, e o modelo não consegue respondê-la. | `writeRefusal` em `src/index.ts` |
| | Quarentena de texto com instruções dirigidas a IA. | `looksLikeInjection` / `cleanResultText` em `src/safety.ts` |
| | Remoção de caracteres invisíveis: zero-width, bidi e tags Unicode. | `stripInvisible` |
| | Respostas cercadas por uma marcação com código aleatório por processo. | `fenceUntrusted` |
| | Instruções do servidor ao modelo, avisando que esses textos são dados. | `instructions` em `src/index.ts` |
| **Agente manipulado ou em loop fazendo estrago aos poucos.** | Limite de variação de preço contra o primeiro preço visto na sessão. | `checkPriceChange` |
| | Limite de alterações por sessão. | `ML_MAX_WRITES_PER_SESSION` |
| | Perfis de ferramentas e somente leitura por padrão. | `toolAllowed` |
| **Dialog spoofing.** Parâmetros feitos para enganar quem confirma. | Os parâmetros aparecem como JSON, então quebras de linha ficam dentro das aspas. Caracteres invisíveis e bidi são removidos antes da janela, e o que você aprova é exatamente o que é enviado. | wrapper `registerTool` |
| **Vazamento por mensagem ao comprador.** | Bloqueio de e-mail, telefone, link, CPF/CNPJ formatado e WhatsApp, Telegram e Instagram. | `containsContactInfo` |
| **Projeto malicioso onde o agente trabalha.** | O `.env` só é lido da pasta do servidor. Os tokens ficam fora do projeto. | `src/config.ts` |
| **Configuração digitada errado.** | Valor inválido impede o servidor de subir (fail closed). | `resolveSafety` |
| **Path traversal na URL da API.** | Todo ID que entra no caminho precisa ser um trecho simples (letras, números, `_` e `-`), então `MLB1/description` ou `./MLB1` não alcançam outro endpoint. No caminho final, `..`, `%`, `?`, `#` e `\` também são recusados. | `apiPath` e `buildUrl` em `src/meli-client.ts` |
| **Leitura de arquivos arbitrários.** | `upload_picture` só lê arquivos comuns de até 10 MB, com extensão .jpg, .jpeg, .png ou .webp e conteúdo de imagem conferido pelos primeiros bytes: um `tokens.json` renomeado para `.jpg` é recusado. | `src/index.ts` |
| **CSRF no login.** | Parâmetro `state` aleatório, conferido no callback. O login escuta só em `127.0.0.1` e responde a um único callback. | `src/auth-cli.ts` |
| **Vários agentes com os mesmos tokens.** | Gravação atômica. Quem perde a corrida da renovação reaproveita o token novo. | `src/auth.ts`, `src/token-store.ts` |
| **Dependências comprometidas.** | Lockfile com integridade e `npm ci --ignore-scripts`. A CI roda `npm audit`, as actions são fixadas por SHA e o Dependabot está ativo. | `.github/` |

Cada defesa tem teste em `test/`. Os de ponta a ponta sobem o servidor de verdade e simulam a pessoa aceitando ou recusando.

## O que NÃO é coberto

Leia antes de liberar a escrita.

- **Quem aprova é você.** Confirmar sem ler anula a barreira principal. Os demais limites só reduzem o estrago.
- **A quarentena é heurística.** Ela pega ataques copiados e colados, não um atacante determinado, que pode escrever de forma que nenhuma lista de palavras reconhece. Também pode ocultar, por engano, um texto legítimo; o aviso manda conferir o original no Mercado Livre.
- **Leituras não pedem confirmação.** Um agente manipulado pode ler dados de compradores. Se a mesma sessão tiver outra ferramenta que envia dados para fora (e-mail, web, outro MCP), esses dados podem vazar. Rode o agente da loja numa sessão sem conectores de saída.
- **Com `ML_HUMAN_CONFIRMATION=false`,** a proteção de escrita passa a depender inteiramente do seu cliente MCP.
- **Os limites de preço e de alterações valem por processo do servidor:** reiniciá-lo zera a contagem. O limite de preço não se aplica a `create_item` (não há preço anterior) nem ao estoque.
- **Tokens e client secret ficam em texto puro no disco.** São protegidos pela permissão do arquivo, não por criptografia. No Windows, o modo `0600` não tem efeito, e a proteção é a pasta do seu usuário.
- **A confirmação depende do cliente** mostrar fielmente a janela que o servidor envia.
