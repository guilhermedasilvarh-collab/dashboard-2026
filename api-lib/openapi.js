'use strict';
// Especificação OpenAPI 3.1 (servida em /api/openapi.json).
const erro = (desc) => ({ description: desc, content: { 'application/json': { schema: { $ref: '#/components/schemas/Erro' } } } });
const resp = (ref, desc = 'OK') => ({ description: desc, content: { 'application/json': { schema: { type: 'object', properties: { dados: { $ref: ref }, ganhos: { $ref: '#/components/schemas/Ganhos' } }, required: ['dados'] } } } });
const respSimples = (ref, desc = 'OK') => ({ description: desc, content: { 'application/json': { schema: { type: 'object', properties: { dados: { $ref: ref } }, required: ['dados'] } } } });
const respLista = (ref) => ({ description: 'OK', content: { 'application/json': { schema: { type: 'object', properties: { dados: { type: 'array', items: { $ref: ref } }, meta: { $ref: '#/components/schemas/Meta' } }, required: ['dados', 'meta'] } } } });
const q = (name, schema, description) => ({ name, in: 'query', required: false, schema, description });
const pag = [q('page', { type: 'integer', minimum: 1, default: 1 }, 'Página.'), q('per_page', { type: 'integer', minimum: 1, maximum: 200, default: 50 }, 'Itens por página.')];
const idParam = { name: 'id', in: 'path', required: true, schema: { type: 'string', example: 'series_0' }, description: 'Identificador do item (sem dois-pontos — usa "_").' };
const idAtividade = { name: 'id', in: 'path', required: true, schema: { type: 'string' }, description: 'Identificador da atividade.' };
const idem = { name: 'Idempotency-Key', in: 'header', required: false, schema: { type: 'string', maxLength: 200 }, description: 'Repetir a mesma chave com o mesmo corpo devolve a resposta original sem executar de novo (cabeçalho Idempotent-Replay: true).' };
const errosLeitura = { 401: erro('Chave ausente, inválida, revogada ou expirada.'), 422: erro('Parâmetro inválido.') };
const errosEscrita = { 401: erro('Chave ausente, inválida, revogada ou expirada.'), 403: erro('A chave não tem escopo "write".'), 422: erro('Dados inválidos ou operação não permitida.') };
const MUNDOS = ['metas', 'series', 'animes', 'filmes', 'jogos', 'livros'];
const STATUS = ['NOVO', 'NA FILA', 'EM JOGO', 'ZERADO'];

module.exports = function openapi(versao) {
  return {
    openapi: '3.1.0',
    info: {
      title: 'API Órbita',
      version: versao,
      description:
        'API REST para o agente Muse acompanhar e atualizar o progresso da Órbita (metas e mídia gamificados). Lê e grava o MESMO banco (Firebase Realtime Database) que o app sincroniza entre aparelhos, sem duplicar dados.\n\n' +
        '**Mundos**: metas, series, animes, filmes, jogos, livros. **Status**: NOVO, NA FILA (aguardando), EM JOGO (aberto), ZERADO (concluído). **Fase**: 0 a 4 (cada fase = 25% de progresso; fase 4 = zerado).\n\n' +
        '**Datas** em `YYYY-MM-DD`; timestamps ISO 8601 com fuso America/Manaus (-04:00).\n\n' +
        '**Metas-chefão** (itens grandes divididos em golpes) não usam `avancar-fase`: ajuste `chefao.etapas_concluidas` via `PATCH /itens/{id}`.\n\n' +
        '**Atenção (concorrência):** o app e esta API escrevem no mesmo banco; não há bloqueio contra os dois gravarem ao mesmo tempo além do próprio nó de itens (`dashboard2026`), que usa uma transação do Realtime Database. O progresso do jogo (XP, ofensiva, missões) é regravado por inteiro logo depois, sem a mesma proteção — ver README-API.md.',
    },
    servers: [{ url: '/api/v1' }],
    security: [{ chaveApi: [] }],
    tags: [{ name: 'Leitura', description: 'Escopo read' }, { name: 'Escrita', description: 'Escopo write' }],
    paths: {
      '/health': { get: { tags: ['Leitura'], summary: 'Status da API (público)', security: [], responses: { 200: { description: 'OK', content: { 'application/json': { schema: { type: 'object', properties: { status: { type: 'string', example: 'ok' }, versao: { type: 'string' }, hora: { type: 'string', format: 'date-time' }, fuso: { type: 'string' } } } } } } } } },
      '/jogador': { get: { tags: ['Leitura'], summary: 'Nível, XP, título, ofensiva e escudos do jogador', responses: { 200: respSimples('#/components/schemas/Jogador'), ...errosLeitura } } },
      '/mundos': { get: { tags: ['Leitura'], summary: 'Os 6 mundos com nível, XP e contagem de zerados', responses: { 200: respLista('#/components/schemas/Mundo'), ...errosLeitura } } },
      '/itens': {
        get: {
          tags: ['Leitura'], summary: 'Lista itens de um ou todos os mundos',
          parameters: [
            q('mundo', { type: 'string', enum: MUNDOS }, 'Filtra por mundo.'),
            q('status', { type: 'string', enum: STATUS }, 'Filtra por status.'),
            q('chefao', { type: 'boolean' }, 'Filtra itens que são (true) ou não são (false) metas-chefão.'),
            ...pag,
          ],
          responses: { 200: respLista('#/components/schemas/Item'), ...errosLeitura },
        },
        post: {
          tags: ['Escrita'], summary: 'Cria um item em um mundo', parameters: [idem],
          requestBody: { required: true, content: { 'application/json': { schema: { $ref: '#/components/schemas/NovoItem' } } } },
          responses: { 201: resp('#/components/schemas/Item', 'Criado'), ...errosEscrita },
        },
      },
      '/itens/{id}': {
        get: { tags: ['Leitura'], summary: 'Detalhe de um item', parameters: [idParam], responses: { 200: respSimples('#/components/schemas/Item'), 404: erro('Item não encontrado.'), 401: errosLeitura[401] } },
        patch: {
          tags: ['Escrita'], summary: 'Altera status, nota, chefão ou ordem de um item', parameters: [idParam, idem],
          requestBody: { required: true, content: { 'application/json': { schema: { $ref: '#/components/schemas/AlterarItem' } } } },
          responses: { 200: resp('#/components/schemas/Item'), 404: erro('Item não encontrado.'), ...errosEscrita },
        },
        delete: {
          tags: ['Escrita'], summary: 'Exclui um item', parameters: [idParam, idem],
          description: 'Idempotente via `Idempotency-Key`: repetir a mesma chave devolve a mesma resposta (`Idempotent-Replay: true`) sem tentar excluir de novo. Sem essa chave, excluir um item já excluído devolve 404. Não afeta XP retroativamente (o XP é calculado a partir dos itens existentes, então ele só deixa de contar a partir daqui).',
          responses: {
            200: { description: 'Excluído', content: { 'application/json': { schema: { type: 'object', properties: { dados: { $ref: '#/components/schemas/Item' }, excluido: { type: 'boolean', example: true } } } } } },
            404: erro('Item não encontrado.'), ...errosEscrita,
          },
        },
      },
      '/itens/{id}/avancar-fase': {
        post: {
          tags: ['Escrita'], summary: 'Avança 1 fase (aplica XP, missões, ofensiva e troféus)', parameters: [idParam, idem],
          description: 'Não vale para metas-chefão (422 `item_e_chefao`) nem para itens já zerados (422 `fase_maxima`). Devolve em `ganhos` tudo o que foi concedido por essa ação.',
          responses: { 200: resp('#/components/schemas/Item'), 404: erro('Item não encontrado.'), ...errosEscrita },
        },
      },
      '/atividades': {
        get: { tags: ['Leitura'], summary: 'Atividades do dia (app Órbita Hoje)', parameters: [q('data', { type: 'string', example: 'hoje' }, 'YYYY-MM-DD ou "hoje".'), q('status', { type: 'string', enum: ['A FAZER', 'FAZENDO', 'CONCLUIDA'] }, 'Filtra por status.')], responses: { 200: respLista('#/components/schemas/Atividade'), ...errosLeitura } },
        post: { tags: ['Escrita'], summary: 'Cria uma atividade (data padrão: hoje)', parameters: [idem], requestBody: { required: true, content: { 'application/json': { schema: { allOf: [{ $ref: '#/components/schemas/CamposAtividade' }], required: ['titulo'] } } } }, responses: { 201: resp('#/components/schemas/Atividade', 'Criada'), ...errosEscrita } },
      },
      '/atividades/{id}': {
        get: { tags: ['Leitura'], summary: 'Detalhe de uma atividade', parameters: [idAtividade], responses: { 200: respSimples('#/components/schemas/Atividade'), 404: erro('Atividade não encontrada.'), 401: errosLeitura[401] } },
        patch: { tags: ['Escrita'], summary: 'Altera uma atividade; status CONCLUIDA soma XP (baixa 10, média 15, alta 25; +30 ao concluir 3 ou mais no dia)', parameters: [idAtividade, idem], requestBody: { required: true, content: { 'application/json': { schema: { $ref: '#/components/schemas/CamposAtividade' } } } }, responses: { 200: resp('#/components/schemas/Atividade'), 404: erro('Atividade não encontrada.'), ...errosEscrita } },
        delete: { tags: ['Escrita'], summary: 'Exclui uma atividade', parameters: [idAtividade, idem], responses: { 200: { description: 'Excluída' }, 404: erro('Atividade não encontrada.'), ...errosEscrita } },
      },
      '/missoes': { get: { tags: ['Leitura'], summary: 'Missões de hoje, baú diário e desafio da semana', responses: { 200: respSimples('#/components/schemas/Missoes'), ...errosLeitura } } },
      '/trofeus': { get: { tags: ['Leitura'], summary: 'Troféus desbloqueados e progresso dos bloqueados', responses: { 200: respLista('#/components/schemas/Trofeu'), ...errosLeitura } } },
      '/resumo': { get: { tags: ['Leitura'], summary: 'Visão geral para o assistente: jogador, missões de hoje, itens em jogo e próximos prazos', responses: { 200: respSimples('#/components/schemas/Resumo'), ...errosLeitura } } },
    },
    components: {
      securitySchemes: { chaveApi: { type: 'http', scheme: 'bearer', description: 'Authorization: Bearer <chave>. Escopos: read (leitura) e write (leitura + escrita).' } },
      schemas: {
        Erro: { type: 'object', required: ['erro'], properties: { erro: { type: 'object', required: ['codigo', 'mensagem'], properties: { codigo: { type: 'string', example: 'nao_autenticado' }, mensagem: { type: 'string' } } } } },
        Meta: { type: 'object', required: ['page', 'per_page', 'total'], properties: { page: { type: 'integer' }, per_page: { type: 'integer' }, total: { type: 'integer' } } },
        Jogador: {
          type: 'object',
          properties: {
            nome: { type: 'string' }, titulo: { type: 'string' }, nivel: { type: 'integer' }, xp_total: { type: 'integer' },
            xp_nivel_atual: { type: 'integer' }, xp_para_proximo_nivel: { type: 'integer' }, progresso_nivel_pct: { type: 'integer' },
            streak_dias: { type: 'integer' }, recorde_streak_dias: { type: 'integer' }, escudos: { type: 'integer' },
          },
        },
        Mundo: { type: 'object', properties: { chave: { type: 'string', enum: MUNDOS }, nome: { type: 'string' }, nivel: { type: 'integer' }, xp: { type: 'integer' }, zerados: { type: 'integer' }, total: { type: 'integer' } } },
        Item: {
          type: 'object',
          properties: {
            id: { type: 'string' }, mundo: { type: 'string', enum: MUNDOS }, nome: { type: 'string' }, fase: { type: 'integer', minimum: 0, maximum: 4 },
            status: { type: 'string', enum: STATUS }, nota: { type: ['number', 'null'] }, ordem: { type: ['integer', 'null'] },
            chefao: { type: ['object', 'null'], properties: { etapas_total: { type: 'integer' }, etapas_concluidas: { type: 'integer' } } },
            campos: { type: 'object', description: 'Outras colunas do mundo (ex.: prazo, streaming, tipo, console), em minúsculas.', additionalProperties: true },
            zerado_em: { type: ['string', 'null'], format: 'date' }, atualizado_em: { type: ['string', 'null'], format: 'date-time' },
          },
        },
        NovoItem: {
          type: 'object', additionalProperties: false, required: ['mundo', 'nome'],
          properties: { mundo: { type: 'string', enum: MUNDOS }, nome: { type: 'string' }, status: { type: 'string', enum: STATUS }, fase: { type: 'integer', minimum: 0, maximum: 4 }, nota: { type: 'number' }, campos: { type: 'object', additionalProperties: true, description: 'Valores para as outras colunas do mundo (ex.: {"PRAZO": "2027-01-01"}).' } },
          example: { mundo: 'livros', nome: 'Duna', status: 'NA FILA' },
        },
        AlterarItem: {
          type: 'object', additionalProperties: false, minProperties: 1,
          properties: {
            status: { type: 'string', enum: STATUS }, nota: { type: 'number' }, ordem: { type: 'integer', minimum: 0, description: 'Nova posição (0 = primeiro) entre os itens do mesmo mundo.' },
            chefao: { type: 'object', properties: { etapas_total: { type: 'integer', minimum: 2, maximum: 8 }, etapas_concluidas: { type: 'integer', minimum: 0 } }, description: 'Define/redefine a meta-chefão: total de golpes e quantos já foram dados.' },
          },
          example: { nota: 9 },
        },
        CamposAtividade: {
          type: 'object', additionalProperties: false, minProperties: 1,
          properties: { titulo: { type: 'string', maxLength: 80 }, detalhes: { type: 'string', maxLength: 240 }, prioridade: { type: 'string', enum: ['BAIXA', 'MEDIA', 'ALTA'] }, status: { type: 'string', enum: ['A FAZER', 'FAZENDO', 'CONCLUIDA'] }, data: { type: 'string', example: 'hoje', description: 'YYYY-MM-DD ou "hoje".' } },
          example: { titulo: 'Enviar proposta', prioridade: 'ALTA', data: 'hoje' },
        },
        Atividade: {
          type: 'object',
          properties: { id: { type: 'string' }, titulo: { type: 'string' }, detalhes: { type: 'string' }, prioridade: { type: 'string', enum: ['BAIXA', 'MEDIA', 'ALTA'] }, status: { type: 'string', enum: ['A FAZER', 'FAZENDO', 'CONCLUIDA'] }, data: { type: 'string', format: 'date' }, criada_em: { type: ['string', 'null'], format: 'date-time' } },
        },
        Ganhos: {
          type: ['object', 'null'],
          description: 'O que foi concedido por uma ação de escrita (null quando nada mudou).',
          properties: {
            xp_ganho: { type: 'integer' }, nivel_anterior: { type: 'integer' }, nivel_atual: { type: 'integer' }, subiu_de_nivel: { type: 'boolean' },
            zerou: { type: ['object', 'null'], properties: { mundo: { type: 'string' }, item_id: { type: 'string' } } },
            missoes_concluidas: { type: 'array', items: { type: 'object', properties: { id: { type: 'string' }, texto: { type: 'string' }, xp: { type: 'integer' } } } },
            bau_diario_aberto: { type: 'boolean' }, bau_diario_xp: { type: 'integer' },
            desafio_semana_concluido: { type: 'boolean' }, desafio_semana_xp: { type: 'integer' }, escudo_ganho_na_semana: { type: 'boolean' },
            trofeus_desbloqueados: { type: 'array', items: { type: 'object', properties: { id: { type: 'string' }, nome: { type: 'string' }, tier: { type: 'integer' } } } },
            streak_atual: { type: 'integer' },
          },
        },
        Missoes: {
          type: 'object',
          properties: {
            missoes: { type: 'array', items: { type: 'object', properties: { id: { type: 'string' }, texto: { type: 'string' }, xp: { type: 'integer' }, meta: { type: 'integer' }, atual: { type: 'integer' }, concluida: { type: 'boolean' } } } },
            bau_diario_aberto: { type: 'boolean' },
            desafio_semana: { type: 'object', properties: { inicio: { type: 'string', format: 'date' }, fim: { type: 'string', format: 'date' }, id: { type: 'string' }, texto: { type: 'string' }, meta: { type: 'integer' }, atual: { type: 'integer' }, concluido: { type: 'boolean' } } },
          },
        },
        Trofeu: {
          type: 'object',
          properties: {
            id: { type: 'string' }, nome: { type: 'string' }, titulo: { type: ['string', 'null'] }, unidade: { type: 'string' }, descricao: { type: 'string' },
            tier: { type: 'integer', minimum: 0, maximum: 3 }, tier_nome: { type: 'string', enum: ['BLOQUEADO', 'BRONZE', 'PRATA', 'OURO'] },
            valor_atual: { type: 'number' }, proxima_meta: { type: ['number', 'null'] }, metas: { type: 'array', items: { type: 'number' } },
          },
        },
        Resumo: {
          type: 'object',
          properties: {
            jogador: { $ref: '#/components/schemas/Jogador' },
            missoes_hoje: { type: 'array', items: { type: 'object' } },
            bau_diario_aberto: { type: 'boolean' },
            desafio_semana: { type: 'object' },
            itens_em_jogo: { type: 'array', items: { $ref: '#/components/schemas/Item' } },
            proximos_prazos: { type: 'array', items: { type: 'object', properties: { item_id: { type: 'string' }, nome: { type: 'string' }, prazo: { type: 'string' } } } },
          },
        },
      },
    },
  };
};
