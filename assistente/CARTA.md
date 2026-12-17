# Assistente pessoal — carta do projeto

> Nome provisório: **Assistente**. Projeto longo e contínuo. Este arquivo é a
> constituição: muda pouco e só por decisão registrada em `DECISOES.md`.

## Objetivo

Uma IA própria que assume minhas demandas operacionais e cresce comigo:
fala por voz, me conhece, conecta com aplicativos e e-mails e melhora a cada
interação.

| Fase | O que faz | Critério de saída (mensurável) |
| --- | --- | --- |
| 1. Operacional | agenda, lembretes, rotina, triagem de e-mail, resumo do dia | 30 dias de uso diário; ≥ 80% dos rascunhos aceitos sem edição grande |
| 2. Conversação | diálogo contínuo por voz, com memória de contexto | conversa de 10+ turnos sem perder o fio; memória citada com a fonte |
| 3. Pensamento complexo | planejar, comparar opções, resolver problemas abertos | régua de qualidade v1 aprovada por mim em 20 casos reais |
| 4. Autonomia contínua | age sozinho nas classes de ação que conquistaram confiança | promoção de autonomia por histórico, nunca por decreto |

## Os seis critérios de toda decisão

Toda bifurcação é discutida contra estes critérios, nesta ordem de desempate:

1. **Custo mínimo ou zero** — camada gratuita primeiro; pago só medido.
2. **Inteligência e automação** — tirar trabalho de mim, não mudar o trabalho de lugar.
3. **Praticidade** — funcionar no celular, em 2 toques ou 1 frase.
4. **Evolução contínua** — cada interação vira dado que melhora a próxima.
5. **Design amigável** — última etapa, no Claude Design System.
6. **Benchmark mundial** — revisão periódica de tendências antes de cada camada nova.

## As regras herdadas (de `LICOES_CONSTRUIR_IA.md`)

Não são sugestões: cada uma custou um defeito real.

- **O número é do código, a frase é da IA.** Horário, conflito de agenda,
  prioridade, contagem: função pura e ensaiada. O modelo só redige.
- **Todo texto nomeia seu recorte.** "Agenda de amanhã (qui 18/12), Google
  pessoal", nunca "Sua agenda".
- **Nunca mudo.** Todo caminho de falha termina em mensagem; "demorou" ≠ "não entendi".
- **Lacuna visível vence palpite.** "Não sei de quem é este e-mail. Me diga."
  — vale em dobro para a memória: o assistente nunca inventa fato sobre mim.
- **Normalize, nunca invente.** Contato, nome, data: arruma por regra e para.
- **Opinião só quando pedida.** O prompt diz o que *não* dizer.
- **A régua é dado, não código.** Critérios, preferências e níveis de
  autonomia são linhas versionadas.
- **Uma pergunta, uma fonte.** Regra de negócio num módulo só, consumido por
  bot, tela e voz.
- **Ensaio puro, sem banco.** Os decisores recebem a forma e devolvem a
  decisão; a asserção guarda o defeito, não o acerto.

## Arquitetura — as engrenagens

```
 Canais           Núcleo                         Mundo externo
 ─────────        ──────────────────────         ──────────────
 voz  ─┐          1. Entrada (STT → texto)
 texto ├──────▶   2. Roteador de intenção  ───▶  Conectores
 botão ┘          3. Decisores PUROS  ◀───────   (Calendar, Gmail,
   ▲              4. Redator (LLM)               Tasks, ...)
   │              5. Executor c/ permissão ───▶  cada ação com nível
   └── saída ◀─── 6. Resposta (texto/TTS)        de autonomia
                         │
              ┌──────────┴───────────┐
              Memória          Motor de evolução
              (perfil, episódios,  (feedback → preferências,
               procedimentos)       régua, promoção de autonomia)
                         │
                   Observabilidade (custo por tarefa, falhas, cache)
```

1. **Canais** — onde eu falo com ele. Começa por um, os outros consomem o mesmo núcleo.
2. **Roteador** — classifica a intenção (barato e rápido). A maioria dos
   pedidos é uma chamada só; agente com laço só para tarefa aberta.
3. **Decisores puros** — agenda livre, conflito, prioridade de e-mail, rotina.
   Sem banco, sem rede, testados em `_check-*.ts`.
4. **Redator** — recebe números prontos e escreve. Não sabe somar.
5. **Executor com permissão** — toda ação tem um nível:
   `ler` → `rascunhar` → `executar com confirmação` → `executar e avisar`.
   Começa tudo em `rascunhar`. Sobe por histórico de acertos (fase 4).
6. **Memória** em três camadas:
   - *perfil*: fatos sobre mim, cada um com **fonte, data e confiança**; lacuna marcada como lacuna;
   - *episódios*: log de interações e resultados;
   - *procedimentos*: "como eu gosto que X seja feito", versionados.
7. **Motor de evolução** — o "algoritmo que cresce". Não é retreinar o
   modelo (caro e desnecessário): é **dado que melhora**.
   - feedback explícito (👍/👎/correção) e implícito (aceitei? editei? ignorei?);
   - correções viram preferências e procedimentos versionados;
   - régua de qualidade versionada mede cada versão contra casos reais;
   - níveis de autonomia sobem e descem pelo histórico de cada classe de ação.
8. **Observabilidade** — custo por tarefa concluída, cache, falhas, saldo.

## Ordem de construção

1. Engrenagens: núcleo, decisores puros, memória, ensaios.
2. Esqueleto: um canal funcionando ponta a ponta com um conector.
3. Modelo de programação: convenções, módulos, como adicionar conector/habilidade.
4. Conexões: Calendar, Gmail, depois o que a rotina pedir.
5. Design: Claude Design System, por último.

## Ritual de benchmark

A cada camada nova (e no mínimo mensal): o que mudou em modelos, voz,
conectores (MCP), preços e camadas gratuitas? Cada achado relevante vira uma
entrada em `DECISOES.md` com opções e custo — nunca troca silenciosa.
