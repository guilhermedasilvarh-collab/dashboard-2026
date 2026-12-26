'use strict';
// Atividades do dia (app "Órbita Hoje"). Cada uma é um nó próprio em orbita_hoje/tarefas,
// então o app e a IA podem escrever ao mesmo tempo sem sobrescrever a lista um do outro.
const D = require('./dates');
const M = require('./model-orbita');
const R = require('./regras-hoje');
const { invalido, naoEncontrado } = require('./erros');

const STATUS = { 'A FAZER': 'pendente', FAZENDO: 'fazendo', CONCLUIDA: 'feito' };
const PRIORIDADE = { BAIXA: 'baixa', MEDIA: 'media', ALTA: 'alta' };
const chaveDe = (mapa, v) => Object.keys(mapa).find((k) => mapa[k] === v);

const paraApi = (t) => ({
  id: t.id, titulo: t.title, detalhes: t.desc || '', prioridade: chaveDe(PRIORIDADE, t.priority) || 'MEDIA',
  status: chaveDe(STATUS, t.column) || 'A FAZER', data: t.date,
  criada_em: t.createdAt ? D.isoManaus(new Date(t.createdAt)) : null,
});

function criarAtividades({ store, now, hojeStr, lerCorpo, comIdempotencia, auditar }) {
  const data = (v) => {
    if (v === 'hoje') return hojeStr();
    if (!D.dataValida(v)) throw invalido('data_invalida', 'data deve ser YYYY-MM-DD ou "hoje".');
    return v;
  };

  function validar(c, permitidos) {
    if (!c || typeof c !== 'object' || Array.isArray(c)) throw invalido('corpo_invalido', 'O corpo deve ser um objeto JSON.');
    for (const k of Object.keys(c)) if (!permitidos.includes(k)) throw invalido('campo_nao_permitido', `Campo não permitido: ${k}.`);
    const out = {};
    if (c.titulo !== undefined) {
      if (typeof c.titulo !== 'string' || !c.titulo.trim() || c.titulo.trim().length > 80) throw invalido('titulo_invalido', 'titulo deve ter de 1 a 80 caracteres.');
      out.title = c.titulo.trim();
    }
    if (c.detalhes !== undefined) {
      if (typeof c.detalhes !== 'string' || c.detalhes.length > 240) throw invalido('detalhes_invalido', 'detalhes deve ser um texto de até 240 caracteres.');
      out.desc = c.detalhes.trim();
    }
    if (c.prioridade !== undefined) {
      if (!Object.prototype.hasOwnProperty.call(PRIORIDADE, c.prioridade)) throw invalido('prioridade_invalida', `prioridade deve ser: ${Object.keys(PRIORIDADE).join(', ')}.`);
      out.priority = PRIORIDADE[c.prioridade];
    }
    if (c.status !== undefined) {
      if (!Object.prototype.hasOwnProperty.call(STATUS, c.status)) throw invalido('status_invalido', `status deve ser: ${Object.keys(STATUS).join(', ')}.`);
      out.column = STATUS[c.status];
    }
    if (c.data !== undefined) out.date = data(c.data);
    return out;
  }

  // Mesmas regras de XP do app: o id da atividade impede somar duas vezes.
  async function premiar(id, datas) {
    const todas = await store.listTarefas();
    return store.transactGame((game) => {
      const antes = game.bonusXP || 0;
      const premios = (game.kanban && game.kanban.premios) || {};
      for (const dia of new Set(datas)) {
        const doDia = todas.filter((t) => t.date === dia);
        const ops = R.diferencas(doDia, premios, hojeStr()).ops.filter((o) => o.id === id || o.id === `bau-${dia}`);
        // diferencas só enxerga as atividades do dia; um baú de dia esvaziado também sai
        if (!doDia.length && premios[`bau-${dia}`]) ops.push({ tipo: 'tirar', id: `bau-${dia}` });
        R.aplicar(game, ops);
      }
      return { xp_ganho: (game.bonusXP || 0) - antes };
    });
  }

  const achar = async (id) => {
    const t = /^[A-Za-z0-9_-]{1,64}$/.test(id) ? await store.getTarefa(id) : null;
    if (!t) throw naoEncontrado('Atividade não encontrada.');
    return t;
  };

  async function listar(ctx) {
    const filtroData = ctx.query.get('data'), status = ctx.query.get('status');
    if (status && !Object.prototype.hasOwnProperty.call(STATUS, status)) throw invalido('parametro_invalido', `status deve ser: ${Object.keys(STATUS).join(', ')}.`);
    let lista = await store.listTarefas();
    if (filtroData) { const d = data(filtroData); lista = lista.filter((t) => t.date === d); }
    if (status) lista = lista.filter((t) => t.column === STATUS[status]);
    lista.sort((a, b) => (a.date === b.date ? (b.createdAt || 0) - (a.createdAt || 0) : a.date < b.date ? 1 : -1));
    const dados = lista.map(paraApi);
    return { status: 200, body: { dados, meta: { page: 1, per_page: dados.length, total: dados.length } } };
  }

  async function detalhe(ctx) { return { status: 200, body: { dados: paraApi(await achar(ctx.params.id)) } }; }

  async function criar(ctx) {
    const c = await lerCorpo(ctx.req);
    const campos = validar(c, ['titulo', 'detalhes', 'prioridade', 'status', 'data']);
    if (!campos.title) throw invalido('campo_obrigatorio', 'titulo é obrigatório.');
    return comIdempotencia(ctx, c, async () => {
      const t = {
        id: `api_${now().getTime()}_${Math.random().toString(36).slice(2, 8)}`,
        desc: '', priority: 'media', column: 'pendente', date: hojeStr(), createdAt: now().getTime(), ...campos,
      };
      await store.setTarefa(t.id, t);
      const ganhos = t.column === 'feito' ? await premiar(t.id, [t.date]) : null;
      await auditar(ctx, 'criar_atividade', t.id, null, { status: t.column, data: t.date }, 201);
      return { status: 201, body: { dados: paraApi(t), ganhos }, headers: { Location: `/api/v1/atividades/${t.id}` } };
    });
  }

  async function alterar(ctx) {
    const c = await lerCorpo(ctx.req);
    const campos = validar(c, ['titulo', 'detalhes', 'prioridade', 'status', 'data']);
    if (!Object.keys(campos).length) throw invalido('corpo_vazio', 'Informe ao menos um campo para alterar.');
    return comIdempotencia(ctx, c, async () => {
      const antes = await achar(ctx.params.id);
      const depois = { ...antes, ...campos };
      await store.setTarefa(depois.id, depois);
      const mexeuNoXP = antes.column !== depois.column || antes.date !== depois.date;
      const ganhos = mexeuNoXP ? await premiar(depois.id, [antes.date, depois.date]) : null;
      await auditar(ctx, 'alterar_atividade', depois.id, { status: antes.column, data: antes.date }, { status: depois.column, data: depois.date }, 200);
      return { status: 200, body: { dados: paraApi(depois), ganhos } };
    });
  }

  async function excluir(ctx) {
    return comIdempotencia(ctx, {}, async () => {
      const t = await achar(ctx.params.id);
      await store.removeTarefa(t.id); // como no app, excluir não tira o XP já ganho
      await auditar(ctx, 'excluir_atividade', t.id, { status: t.column, data: t.date }, null, 200);
      return { status: 200, body: { dados: paraApi(t), excluido: true } };
    });
  }

  // Para o GET /resumo: o assistente vê o dia sem precisar de outra chamada.
  async function deHoje() {
    const h = hojeStr();
    return (await store.listTarefas()).filter((t) => t.date === h).map(paraApi);
  }

  return {
    deHoje,
    rotas: [
      { metodo: 'GET', caminho: '/atividades', escopo: 'read', h: listar },
      { metodo: 'GET', caminho: '/atividades/:id', escopo: 'read', h: detalhe },
      { metodo: 'POST', caminho: '/atividades', escopo: 'write', h: criar },
      { metodo: 'PATCH', caminho: '/atividades/:id', escopo: 'write', h: alterar },
      { metodo: 'DELETE', caminho: '/atividades/:id', escopo: 'write', h: excluir },
    ],
  };
}
module.exports = { criarAtividades };
