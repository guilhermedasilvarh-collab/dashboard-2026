# Registro de decisões

Cada bifurcação: opções, avaliação nos seis critérios, escolha e data.
Decisão revisada não é apagada: ganha nova entrada que a substitui.

Status: 🟡 aberta · 🟢 decidida · 🔁 substituída

---

## D-001 🟡 Onde o núcleo roda (hospedagem e linguagem)

| Opção | Custo | Prós | Contras |
| --- | --- | --- | --- |
| **A. Cloudflare Workers + D1 + Cron (TypeScript)** | camada gratuita | sempre ligado, agendamento nativo, mesmo TS das lições, ensaio `_check-*.ts` | limite de CPU por requisição (exige streaming e teto de resposta) |
| B. Servidor em casa (PC/Raspberry) + Python | energia | controle total, roda modelo local | depende da máquina ligada; acesso externo e segurança por minha conta |
| C. Supabase/Vercel (TypeScript) | camada gratuita | banco Postgres bom, painel pronto | dois fornecedores; projeto gratuito pausa por inatividade |

Recomendação: **A**. Continuidade com o que já funciona e custo zero real.

## D-002 🟡 O cérebro (modelo e custo)

O Claude **não** é coberto pela assinatura do claude.ai: a API é paga por uso.
Estimativa para a fase 1, ~100 interações/dia, ~3 mil tokens de entrada e
500 de saída cada (preços de 17/12/2026, confira antes de orçar):

| Opção | Custo estimado/mês | Observação |
| --- | --- | --- |
| Haiku 5.5 para tudo | ~US$ 2 | ótimo para triar, extrair, rascunhar curto |
| Haiku no dia a dia + Opus 5.5 só quando pedido for complexo | ~US$ 5–15 | roteamento por intenção; dois caches |
| Opus 5.5 para tudo, `effort` baixo, cache de prompt | ~US$ 20–60 | o mais capaz; cache reduz a entrada a ~5% |
| Modelo local (Ollama) | ~0 | bem mais fraco em pt-BR e ferramentas; exige máquina |

Regra das lições: **medir antes de descer de modelo**. Proposta: começar com
uma camada barata para a fase 1, medir custo **por tarefa concluída** e taxa
de rascunho aceito, e só então decidir.

## D-003 🟡 Canal e voz da fase 1

| Opção | Custo | Voz |
| --- | --- | --- |
| **A. Bot no Telegram** | zero | áudio nativo no app; transcrição (Whisper) em camada gratuita; resposta em texto e, depois, áudio |
| B. PWA própria (como Dashboard/Forja) | zero | Web Speech API do navegador; exige o design pronto antes |
| C. WhatsApp | API paga por conversa | familiar, mas custo e burocracia de conta comercial |

Recomendação: **A** agora, **B** quando chegarmos ao design. Ambos consomem o
mesmo núcleo (regra "uma pergunta, uma fonte").

## D-004 🟡 Onde o código mora

| Opção | Prós | Contras |
| --- | --- | --- |
| **A. Repositório próprio, privado** | ciclo de vida e segredos separados, histórico limpo | mais um repositório |
| B. Pasta `assistente/` no `dashboard-2026` | tudo num lugar | mistura um app estático público com um serviço que guarda tokens de e-mail |

Recomendação: **A**. Esta carta pode ir junto na mudança.

## D-005 🟡 Contas a conectar primeiro

Google (Calendar + Gmail) e/ou Microsoft 365 (Outlook + Teams)? Quais contas:
pessoal, trabalho, ambas? Define o primeiro conector e o escopo de permissão OAuth.
