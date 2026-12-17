# Registro de decisões

Cada bifurcação: opções, avaliação nos seis critérios, escolha e data.
Decisão revisada não é apagada: ganha nova entrada que a substitui.

Status: 🟡 aberta · 🟢 decidida · 🔁 substituída

---

## D-001 🟢 Onde o núcleo roda (hospedagem e linguagem)

| Opção | Custo | Prós | Contras |
| --- | --- | --- | --- |
| **A. Cloudflare Workers + D1 + Cron (TypeScript)** | camada gratuita | sempre ligado, agendamento nativo, mesmo TS das lições, ensaio `_check-*.ts` | limite de CPU por requisição (exige streaming e teto de resposta) |
| B. Servidor em casa (PC/Raspberry) + Python | energia | controle total, roda modelo local | depende da máquina ligada; acesso externo e segurança por minha conta |
| C. Supabase/Vercel (TypeScript) | camada gratuita | banco Postgres bom, painel pronto | dois fornecedores; projeto gratuito pausa por inatividade |

Recomendação: **A**. Continuidade com o que já funciona e custo zero real.

**Decidido em 17/12/2026: A — Cloudflare Workers + D1 + Cron, TypeScript.**

## D-002 🟢 O cérebro (modelo e custo)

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

**Decidido em 17/12/2026: Haiku 5.5 na fase 1, medindo custo por tarefa e
aceitação dos rascunhos; sobe de modelo só onde a medida mostrar falta de
qualidade.** O custo e o modelo usados aparecem no diagnóstico do sistema
(lição 13: saldo antes de código).

## D-003 🟢 Canal e voz da fase 1

| Opção | Custo | Voz |
| --- | --- | --- |
| **A. Bot no Telegram** | zero | áudio nativo no app; transcrição (Whisper) em camada gratuita; resposta em texto e, depois, áudio |
| B. PWA própria (como Dashboard/Forja) | zero | Web Speech API do navegador; exige o design pronto antes |
| C. WhatsApp | API paga por conversa | familiar, mas custo e burocracia de conta comercial |

Recomendação: **A** agora, **B** quando chegarmos ao design. Ambos consomem o
mesmo núcleo (regra "uma pergunta, uma fonte").

**Decidido em 17/12/2026: B — PWA própria.** Consequências aceitas:
- a fase 1 ganha uma interface **funcional mínima** (sem acabamento); o
  design de verdade continua sendo a última etapa, no Claude Design System;
- voz pela Web Speech API do navegador (grátis). Bom no Chrome/Android; no
  iPhone o suporte é parcial — se falhar, o plano B é gravar o áudio e
  transcrever no servidor (Whisper em camada gratuita);
- lembrete proativo exige notificação push da PWA (Web Push, grátis).

## D-004 🟡 Onde o código mora

| Opção | Prós | Contras |
| --- | --- | --- |
| **A. Repositório próprio, privado** | ciclo de vida e segredos separados, histórico limpo | mais um repositório |
| B. Pasta `assistente/` no `dashboard-2026` | tudo num lugar | mistura um app estático público com um serviço que guarda tokens de e-mail |

Recomendação: **A**. Esta carta pode ir junto na mudança.

## D-005 🟢 Contas a conectar primeiro

Google (Calendar + Gmail) e/ou Microsoft 365 (Outlook + Teams)? Quais contas:
pessoal, trabalho, ambas? Define o primeiro conector e o escopo de permissão OAuth.

**Decidido em 17/12/2026: Google pessoal + Microsoft 365.**
- Google: Calendar + Gmail via OAuth, começando com escopo de leitura e rascunho.
- Microsoft: Outlook + agenda via Microsoft Graph. Se a conta for de
  trabalho, o administrador da empresa pode precisar aprovar o acesso —
  verificar antes de construir o conector.
- Os dois conectores implementam a mesma interface (agenda, e-mail), para o
  núcleo não saber de qual fornecedor veio o dado — e o texto sempre diz
  (lição 2: "Agenda Google pessoal", "Outlook").
