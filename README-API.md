# API da Órbita (para o Muse)

API REST (JSON, HTTPS) para o agente Muse ler e atualizar o progresso da Órbita — o mesmo
banco (Firebase Realtime Database) que o app já sincroniza entre seus aparelhos, sem
duplicar dados. A Forja ainda não entra aqui (ela só usa `localStorage` hoje, sem nuvem —
fica pra uma próxima etapa).

## Onde isso roda

O GitHub Pages só serve arquivos estáticos — não roda as funções da API. Este projeto usa a
[Vercel](https://vercel.com) pra isso, no **mesmo repositório**: a Vercel só olha para as
pastas `api/` e `api-lib/`; o GitHub Pages continua servindo `index.html` e `/forja/` como
sempre serviu, sem nenhuma mudança. São dois domínios distintos a partir do mesmo código:

- `https://guilhermedasilvarh-collab.github.io/dashboard-2026/` → continue usando para o app (GitHub Pages).
- `https://<seu-projeto>.vercel.app` → use para a API, a documentação e o painel de chaves (Vercel). A Vercel também vai publicar uma cópia do `index.html`/`forja` nesse domínio como efeito colateral de implantar a partir da raiz do repositório — isso é inofensivo, só não instale o app por ali.

### Passo a passo para colocar no ar

1. Em [vercel.com](https://vercel.com), **Add New → Project** e importe este repositório
   GitHub (`guilhermedasilvarh-collab/dashboard-2026`). Pode deixar todas as configurações
   de build no padrão (projeto sem framework / "Other").
2. Em **Settings → Environment Variables**, cadastre:
   | Variável | Valor |
   |---|---|
   | `FIREBASE_SERVICE_ACCOUNT` | JSON inteiro (uma linha) da conta de serviço do projeto `dashboard-2026-19660`. Gere em Firebase Console → ⚙️ Configurações do projeto → Contas de serviço → **Gerar nova chave privada**. |
   | `FIREBASE_DATABASE_URL` | `https://dashboard-2026-19660-default-rtdb.firebaseio.com` |
   | `APP_USER_UID` | `GbdFhJo4gIh1kgCfeI9ILG5NE6Z2` (o UID da sua conta de e-mail/senha — o mesmo das regras do Realtime Database) |
   | `API_KEY_PEPPER` | Um segredo longo e aleatório, só seu. Gere com `openssl rand -hex 32` (ou peça pra mim gerar um). |
3. Faça o deploy (a Vercel já dispara um automaticamente após o primeiro import, e depois a
   cada push no branch de produção).
4. Confirme que está no ar: `https://<seu-projeto>.vercel.app/api/v1/health` deve responder
   `{"status":"ok", ...}` sem precisar de chave.

A conta de serviço dá ao backend acesso total ao Realtime Database, **ignorando** as regras
de segurança do cliente (que só existem para travar o SDK do navegador). Por isso ela nunca
pode ir para o repositório nem para o front-end — só para a variável de ambiente da Vercel.

## Autenticação

Toda rota (exceto `/health`, `/api/openapi.json` e `/api/docs`) exige:

```
Authorization: Bearer <sua-chave>
```

Chaves têm dois escopos: **read** (só leitura) e **write** (leitura + escrita). Uma chave
`write` também lê; uma chave `read` nunca escreve (403 `escopo_insuficiente`).

### Gerando uma chave

**Pelo navegador** (mais fácil, cobre os dois escopos): acesse
`https://<seu-projeto>.vercel.app/admin-chaves.html`, faça login com a mesma conta de
e-mail/senha do app, escolha leitura ou escrita e clique em criar. A chave aparece **uma
única vez** — copie na hora para o cofre/variável de ambiente do Muse.

**Pelo terminal** (alternativa, exige as variáveis de ambiente acima no seu `.env.local` ou exportadas no shell):
```
npm install
npm run chaves -- criar --nome muse-leitura --escopo read
npm run chaves -- criar --nome muse-escrita --escopo write
npm run chaves -- listar
npm run chaves -- revogar <id>
npm run chaves -- rotacionar <id> --tolerancia-horas 24
```

A chave nunca fica salva em texto puro — só um hash (HMAC-SHA256 com `API_KEY_PEPPER`) é
gravado no banco, num nó que o app nunca lê (`api_chaves`). Revogar uma chave bloqueia o
acesso imediatamente.

## Endpoints

Base: `/api/v1`. Datas em `YYYY-MM-DD`; timestamps ISO 8601 com fuso fixo America/Manaus
(`-04:00`, sem horário de verão). Documentação completa e interativa em
`/api/docs` (gerada a partir de `/api/openapi.json`, OpenAPI 3.1).

| Método | Rota | Escopo | O que faz |
|---|---|---|---|
| GET | `/health` | público | status da API |
| GET | `/jogador` | read | nível, XP, título, ofensiva, escudos |
| GET | `/mundos` | read | os 6 mundos com nível, XP, zerados/total |
| GET | `/itens` | read | lista itens; filtros `mundo`, `status`, `chefao`, `page`, `per_page` |
| GET | `/itens/{id}` | read | detalhe de um item |
| GET | `/missoes` | read | missões de hoje, baú diário, desafio da semana |
| GET | `/trofeus` | read | os 12 troféus, desbloqueados e em progresso |
| GET | `/resumo` | read | visão geral: jogador, missões de hoje, itens em jogo, próximos prazos |
| POST | `/itens` | write | cria um item num mundo |
| PATCH | `/itens/{id}` | write | altera `status`, `nota`, `ordem` e/ou `chefao` |
| DELETE | `/itens/{id}` | write | exclui um item (não mexe em XP retroativamente) |
| POST | `/itens/{id}/avancar-fase` | write | avança 1 fase (aplica XP/missões/ofensiva/troféus) |

### Atividades do dia (app Órbita Hoje)

| Método | Rota | Escopo | O que faz |
|---|---|---|---|
| GET | `/atividades?data=hoje` | read | lista as atividades; filtros `data` e `status` |
| GET | `/atividades/{id}` | read | detalhe |
| POST | `/atividades` | write | cria: `titulo`, `detalhes`, `prioridade` (BAIXA/MEDIA/ALTA), `data` |
| PATCH | `/atividades/{id}` | write | altera; `status` = A FAZER, FAZENDO ou CONCLUIDA |
| DELETE | `/atividades/{id}` | write | exclui |

Concluir soma XP (baixa 10, média 15, alta 25; +30 ao concluir 3 ou mais no dia) e reabrir
devolve. O `GET /resumo` traz também `atividades_hoje`. Elas ficam em `orbita_hoje/tarefas`;
o app precisa que as regras do Realtime Database liberem o nó `orbita_hoje` para o seu UID.

### Mundos e status

Mundos: `metas`, `series`, `animes`, `filmes`, `jogos`, `livros` (os mesmos 6 do app).
Status, traduzidos da interface para a API: `NOVO` (ainda não começou), `NA FILA`
(aguardando), `EM JOGO` (aberto) e `ZERADO` (concluído). Fase vai de `0` a `4` (cada fase =
25%; fase 4 = zerado).

Cada item também devolve um objeto `campos`, com as colunas que são específicas daquele
mundo (ex.: `prazo` em metas, `streaming`/`tipo` em séries/animes/filmes, `console`/`tipo`
em jogos) — isso evita engessar a API num conjunto fixo de colunas, já que cada mundo tem
colunas próprias no app.

### Metas-chefão

Itens grandes divididos em golpes (ex.: "Platina geral" em jogos) não usam
`avancar-fase` (ele devolve 422 `item_e_chefao` nesse caso). Em vez disso, ajuste
`chefao.etapas_concluidas` via `PATCH /itens/{id}`:
```json
{ "chefao": { "etapas_total": 4, "etapas_concluidas": 2 } }
```
Isso redefine a meta inteira (total de golpes + quantos já foram dados) — mais simples do
que a tela do app, que também deixa nomear cada etapa; a API não expõe os nomes.

### O que toda escrita devolve em `ganhos`

Toda resposta de escrita (`POST /itens`, `PATCH /itens/{id}`, `POST .../avancar-fase`) traz
`dados` (o item atualizado) e `ganhos` — o mesmo que o app mostra na tela ao vivo, mas em
JSON: XP ganho, se subiu de nível, se zerou algo, missões concluídas na hora, se o baú diário
abriu, se o desafio da semana foi batido, troféus desbloqueados e a ofensiva atual.
`ganhos` vem `null` quando nada mudou (ex.: `PATCH` com um valor igual ao que já estava).

### Erros

```json
{ "erro": { "codigo": "nao_encontrado", "mensagem": "Item não encontrado." } }
```
`401 nao_autenticado`, `403 escopo_insuficiente`, `404 nao_encontrado`, `422 <código específico>`
(ex.: `campo_nao_permitido`, `parametro_invalido`, `fase_maxima`, `item_e_chefao`,
`idempotency_key_reutilizada`), `500 erro_interno`, `503 dados_indisponiveis` (os dados do
usuário ainda não existem no banco — veja a seção seguinte).

### Escrita idempotente

Mande um cabeçalho `Idempotency-Key: <qualquer-string-sua>` em requisições de escrita.
Repetir a mesma chave com o mesmo corpo devolve a resposta original (cabeçalho
`Idempotent-Replay: true`) sem executar de novo — útil se o Muse perder a resposta e tiver
que tentar de novo sem risco de duplicar.

## Limitações de concorrência (leia antes de automatizar demais)

O app e esta API escrevem no **mesmo** Realtime Database. Toda escrita da API lê os dois nós
(`dashboard2026` e `dashboard2026_jogo`), aplica a mudança em memória e regrava os dois
inteiros — **sem** uma transação de verdade do Realtime Database no meio (o método
`transaction()` do Admin SDK depende de uma conexão "aquecida" que uma função serverless não
tem a cada chamada; ele chegou a devolver `null` como se não houvesse dados, mesmo com os
dados lá, e foi por isso que trocamos por ler-mutar-regravar, mais simples e confiável). Isso
dá dois riscos, por design:

1. **Entre o app aberto no navegador e a API**: se o app estiver aberto numa aba com dados
   antigos quando a API grava algo, o próximo autosave do app pode sobrescrever o que a API
   gravou. Isso já existia antes da API (é como duas abas do próprio app se comportam) — só
   fica mais provável de acontecer agora que também o Muse escreve. Recarregue o app antes
   de editar manualmente algo que o Muse também mexeu.
2. **Entre duas chamadas de escrita quase simultâneas da própria API**: se duas chegarem ao
   mesmo tempo, a que terminar de gravar por último "vence" — não há tentativa automática nem
   erro de conflito. Na prática, para um único usuário chamando a API aos poucos (como o Muse
   faz), isso não costuma ser problema; só evite disparar várias escritas em paralelo ao mesmo
   tempo.

## Testes

```
npm install
npm test
```
42 testes (`node --test`), cobrindo autenticação/escopos, todas as rotas de leitura, criação/
alteração/avanço de fase, idempotência e auditoria — rodando contra um banco em memória
(`api-lib/store-memory.js`), sem precisar de credenciais do Firebase.

## Registrando no Muse

- **URL base**: `https://<seu-projeto>.vercel.app/api/v1`
- **Chave de leitura**: gere em `/admin-chaves.html` (escopo "Leitura") ou
  `npm run chaves -- criar --nome muse-leitura --escopo read`
- **Chave de escrita** (se o Muse também for escrever): mesma tela/comando, escopo "Escrita"
- **Exemplo de chamada de leitura**:
  ```
  curl -s https://<seu-projeto>.vercel.app/api/v1/resumo \
    -H "Authorization: Bearer <sua-chave>"
  ```
- **Especificação completa**: `https://<seu-projeto>.vercel.app/api/openapi.json`
  (documentação navegável em `/api/docs`)
