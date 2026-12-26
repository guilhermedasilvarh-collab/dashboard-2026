'use strict';
const D = require('./dates');
const M = require('./model-orbita');
const { hashChave } = require('./chaves');
const { ApiErro, naoAutenticado, semEscopo, naoEncontrado, invalido } = require('./erros');
const { sha256, estavel } = require('./util');
const { criarAtividades } = require('./atividades');

const VERSAO = '1.0.0';
const MAX_CORPO = 64 * 1024;

function criarApp({ store, pepper, now = () => new Date(), openapi, docsHtml }) {
  const hojeStr = () => D.hoje(now());

  // ---------- utilidades HTTP ----------
  function enviar(res, status, body, headers = {}) {
    const txt = typeof body === 'string' ? body : JSON.stringify(body);
    res.statusCode = status;
    const tipo = headers['Content-Type'] || 'application/json; charset=utf-8';
    res.setHeader('Content-Type', tipo);
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    for (const [k, v] of Object.entries(headers)) if (k !== 'Content-Type') res.setHeader(k, v);
    res.end(txt);
  }
  const enviarErro = (res, e, extra = {}) => enviar(res, e.status, { erro: { codigo: e.codigo, mensagem: e.message } }, extra);

  async function lerCorpo(req) {
    if (req.body !== undefined && req.body !== null) { // a Vercel já interpreta o JSON
      if (Buffer.isBuffer(req.body)) req.body = req.body.toString('utf8');
      if (typeof req.body === 'string') { try { return req.body.trim() ? JSON.parse(req.body) : {}; } catch { throw invalido('corpo_invalido', 'O corpo da requisição não é um JSON válido.'); } }
      return req.body;
    }
    const partes = []; let tam = 0;
    for await (const c of req) { tam += c.length; if (tam > MAX_CORPO) throw invalido('corpo_grande', 'Corpo da requisição grande demais.'); partes.push(c); }
    const txt = Buffer.concat(partes).toString('utf8');
    if (!txt.trim()) return {};
    try { return JSON.parse(txt); } catch { throw invalido('corpo_invalido', 'O corpo da requisição não é um JSON válido.'); }
  }

  // ---------- autenticação ----------
  async function autenticar(req) {
    const h = req.headers.authorization || '';
    const m = /^Bearer\s+(\S+)$/i.exec(h);
    if (!m) throw naoAutenticado();
    const k = await store.findKeyByHash(hashChave(m[1], pepper));
    const agora = D.isoManaus(now());
    if (!k || (k.revogada_em && k.revogada_em <= agora) || (k.expira_em && k.expira_em <= agora)) throw naoAutenticado();
    const ult = k.ultimo_uso_em ? Date.parse(k.ultimo_uso_em) : 0;
    if (now().getTime() - ult > 10 * 60 * 1000) { try { await store.updateKey(k.id, { ultimo_uso_em: agora }); } catch { /* melhor esforço */ } }
    return k;
  }
  const exigir = (chave, escopo) => {
    if (escopo === 'write' && chave.escopo !== 'write') throw semEscopo('Esta operação exige uma chave com escopo "write".');
  };

  // ---------- validação ----------
  function paginacao(q) {
    const page = q.get('page') == null ? 1 : Number(q.get('page'));
    const per = q.get('per_page') == null ? 50 : Number(q.get('per_page'));
    if (!Number.isInteger(page) || page < 1) throw invalido('parametro_invalido', 'page deve ser um inteiro maior ou igual a 1.');
    if (!Number.isInteger(per) || per < 1 || per > 200) throw invalido('parametro_invalido', 'per_page deve ser um inteiro entre 1 e 200.');
    return { page, per_page: per };
  }
  function localizarItemMundo(appData, id) {
    for (const k of M.orderedTabKeys(appData)) if (M.findRow(appData, k, id)) return k;
    return null;
  }

  // ---------- auditoria ----------
  const resumoItem = (it) => (it ? { mundo: it.mundo, status: it.status, fase: it.fase, nota: it.nota, ordem: it.ordem } : null);
  async function auditar(ctx, acao, itemId, antes, depois, status) {
    await store.addAudit({
      em: D.isoManaus(now()), chave_id: ctx.chave.id, chave_nome: ctx.chave.nome, escopo: ctx.chave.escopo, acao,
      item_id: itemId, metodo: ctx.req.method, caminho: ctx.path, status_http: status,
      ip: ((ctx.req.headers['x-forwarded-for'] || '').split(',')[0].trim()) || (ctx.req.socket && ctx.req.socket.remoteAddress) || null,
      idempotency_key: ctx.req.headers['idempotency-key'] || null, antes: antes || null, depois: depois || null,
    });
  }

  async function comIdempotencia(ctx, corpo, exec) {
    const bruto = ctx.req.headers['idempotency-key'];
    if (!bruto) return exec();
    if (bruto.length > 200) throw invalido('idempotency_key_invalida', 'Idempotency-Key deve ter até 200 caracteres.');
    const id = sha256(`${ctx.chave.id}:${bruto}`);
    const reqHash = sha256(`${ctx.req.method} ${ctx.path}\n${estavel(corpo)}`);
    const prev = await store.getIdem(id);
    if (prev) {
      if (prev.req_hash !== reqHash) throw invalido('idempotency_key_reutilizada', 'Esta Idempotency-Key já foi usada com outra requisição.');
      return { ...prev.resposta, headers: { ...(prev.resposta.headers || {}), 'Idempotent-Replay': 'true' } };
    }
    const r = await exec();
    if (r.status >= 200 && r.status < 300) await store.putIdem(id, { req_hash: reqHash, resposta: { status: r.status, body: r.body, headers: r.headers || {} }, criado_em: D.isoManaus(now()) });
    return r;
  }

  const atividades = criarAtividades({ store, now, hojeStr, lerCorpo, comIdempotencia, auditar });

  // ---------- handlers de leitura ----------
  async function docOuErro() {
    const doc = await store.getUserDoc();
    if (!doc) throw new ApiErro(503, 'dados_indisponiveis', 'Os dados do usuário ainda não foram encontrados na nuvem.');
    return doc;
  }
  const hHealth = async () => ({ status: 200, body: { status: 'ok', versao: VERSAO, hora: D.isoManaus(now()), fuso: D.TZ } });
  const hJogador = async () => { const doc = await docOuErro(); return { status: 200, body: { dados: M.jogadorApi(doc.appData, doc.gameState, hojeStr()) } }; };
  const hMundos = async () => {
    const doc = await docOuErro();
    const dados = M.orderedTabKeys(doc.appData).map((k) => M.mundoApi(doc.appData, k));
    return { status: 200, body: { dados, meta: { page: 1, per_page: dados.length, total: dados.length } } };
  };
  const hItens = async (ctx) => {
    const q = ctx.query;
    const { page, per_page } = paginacao(q);
    const mundo = q.get('mundo'), status = q.get('status'), chefaoParam = q.get('chefao');
    const doc = await docOuErro();
    const mundos = M.orderedTabKeys(doc.appData);
    if (mundo && !mundos.includes(mundo)) throw invalido('parametro_invalido', `mundo deve ser um de: ${mundos.join(', ')}.`);
    if (status && !M.STATUS_PUBLICOS.includes(status)) throw invalido('parametro_invalido', `status deve ser um de: ${M.STATUS_PUBLICOS.join(', ')}.`);
    if (chefaoParam !== null && !['true', 'false'].includes(chefaoParam)) throw invalido('parametro_invalido', 'chefao deve ser true ou false.');
    let dados = [];
    (mundo ? [mundo] : mundos).forEach((k) => {
      (doc.appData[k].rows || []).forEach((r) => { if (r) dados.push(M.itemParaApi(doc.appData, k, r)); });
    });
    if (status) dados = dados.filter((it) => it.status === status);
    if (chefaoParam !== null) dados = dados.filter((it) => !!it.chefao === (chefaoParam === 'true'));
    const total = dados.length;
    const pag = dados.slice((page - 1) * per_page, page * per_page);
    return { status: 200, body: { dados: pag, meta: { page, per_page, total } } };
  };
  const hItemDetalhe = async (ctx) => {
    const doc = await docOuErro();
    const k = localizarItemMundo(doc.appData, ctx.params.id);
    if (!k) throw naoEncontrado('Item não encontrado.');
    return { status: 200, body: { dados: M.itemParaApi(doc.appData, k, M.findRow(doc.appData, k, ctx.params.id)) } };
  };
  const hMissoes = async () => {
    const doc = await docOuErro();
    const h = hojeStr();
    return {
      status: 200,
      body: {
        dados: {
          missoes: M.todaysMissions(doc.appData, doc.gameState, h),
          bau_diario_aberto: !!(doc.gameState.missoes && doc.gameState.missoes.bau),
          desafio_semana: M.weekly(doc.gameState, h),
        },
      },
    };
  };
  const hTrofeus = async () => {
    const doc = await docOuErro();
    const h = hojeStr();
    const dados = M.trophyList(doc.appData, doc.gameState, h).map((t) => M.trofeuApi(doc.appData, doc.gameState, h, t));
    return { status: 200, body: { dados, meta: { page: 1, per_page: dados.length, total: dados.length } } };
  };
  const hResumo = async () => {
    const doc = await docOuErro();
    return { status: 200, body: { dados: { ...M.resumoApi(doc.appData, doc.gameState, hojeStr()), atividades_hoje: await atividades.deHoje() } } };
  };

  // ---------- handlers de escrita ----------
  function mergeGanhos(a, b) {
    if (!a) return b;
    if (!b) return a;
    return {
      xp_ganho: a.xp_ganho + b.xp_ganho,
      nivel_anterior: a.nivel_anterior,
      nivel_atual: b.nivel_atual,
      subiu_de_nivel: a.subiu_de_nivel || b.subiu_de_nivel,
      zerou: b.zerou || a.zerou,
      missoes_concluidas: [...a.missoes_concluidas, ...b.missoes_concluidas],
      bau_diario_aberto: a.bau_diario_aberto || b.bau_diario_aberto,
      bau_diario_xp: a.bau_diario_xp + b.bau_diario_xp,
      desafio_semana_concluido: a.desafio_semana_concluido || b.desafio_semana_concluido,
      desafio_semana_xp: a.desafio_semana_xp + b.desafio_semana_xp,
      escudo_ganho_na_semana: a.escudo_ganho_na_semana || b.escudo_ganho_na_semana,
      trofeus_desbloqueados: [...a.trofeus_desbloqueados, ...b.trofeus_desbloqueados],
      streak_atual: b.streak_atual,
    };
  }

  async function hCriarItem(ctx) {
    const c = await lerCorpo(ctx.req);
    if (!c || typeof c !== 'object' || Array.isArray(c)) throw invalido('corpo_invalido', 'O corpo deve ser um objeto JSON.');
    const permitidos = ['mundo', 'nome', 'status', 'fase', 'nota', 'campos'];
    for (const k of Object.keys(c)) if (!permitidos.includes(k)) throw invalido('campo_nao_permitido', `Campo não permitido: ${k}.`);
    return comIdempotencia(ctx, c, async () => {
      if (typeof c.nome !== 'string' || !c.nome.trim()) throw invalido('campo_obrigatorio', 'nome é obrigatório.');
      if (typeof c.mundo !== 'string') throw invalido('campo_obrigatorio', 'mundo é obrigatório.');
      if (c.status !== undefined && !M.STATUS_PUBLICOS.includes(c.status)) throw invalido('status_invalido', `status deve ser um de: ${M.STATUS_PUBLICOS.join(', ')}.`);
      if (c.fase !== undefined && (!Number.isInteger(c.fase) || c.fase < 0 || c.fase > 4)) throw invalido('fase_invalida', 'fase deve ser um inteiro entre 0 e 4.');
      if (c.campos !== undefined && (typeof c.campos !== 'object' || Array.isArray(c.campos) || c.campos === null)) throw invalido('campos_invalido', 'campos deve ser um objeto { "nome da coluna": valor }.');
      const h = hojeStr();
      const out = await store.transactUserDoc((doc) => {
        const mundos = M.orderedTabKeys(doc.appData);
        if (!mundos.includes(c.mundo)) throw invalido('mundo_invalido', `mundo deve ser um de: ${mundos.join(', ')}.`);
        const r = M.criarItem(doc.appData, doc.gameState, c.mundo, c, h, now());
        if (!r) throw invalido('mundo_invalido', 'Não foi possível criar o item nesse mundo.');
        if (r.erro) throw invalido(r.erro, 'Dados inválidos para criar o item.');
        return { result: { item: M.itemParaApi(doc.appData, c.mundo, r.row), ganhos: r.ganhos } };
      });
      await auditar(ctx, 'criar_item', out.item.id, null, resumoItem(out.item), 201);
      return { status: 201, body: { dados: out.item, ganhos: out.ganhos }, headers: { Location: `/api/v1/itens/${encodeURIComponent(out.item.id)}` } };
    });
  }

  async function hAlterarItem(ctx) {
    const c = await lerCorpo(ctx.req);
    if (!c || typeof c !== 'object' || Array.isArray(c)) throw invalido('corpo_invalido', 'O corpo deve ser um objeto JSON.');
    const permitidos = ['status', 'nota', 'ordem', 'chefao'];
    for (const k of Object.keys(c)) if (!permitidos.includes(k)) throw invalido('campo_nao_permitido', `Só é possível alterar: ${permitidos.join(', ')}. Campo recebido: ${k}.`);
    if (!Object.keys(c).length) throw invalido('corpo_vazio', 'Informe ao menos um campo para alterar.');
    if (c.status !== undefined && !M.STATUS_PUBLICOS.includes(c.status)) throw invalido('status_invalido', `status deve ser um de: ${M.STATUS_PUBLICOS.join(', ')}.`);
    if (c.ordem !== undefined && (!Number.isInteger(c.ordem) || c.ordem < 0)) throw invalido('ordem_invalida', 'ordem deve ser um inteiro maior ou igual a 0.');
    if (c.chefao !== undefined) {
      if (typeof c.chefao !== 'object' || c.chefao === null || !Number.isInteger(c.chefao.etapas_total) || !Number.isInteger(c.chefao.etapas_concluidas)) {
        throw invalido('chefao_invalido', 'chefao deve ser { "etapas_total": inteiro (2 a 8), "etapas_concluidas": inteiro }.');
      }
    }
    return comIdempotencia(ctx, c, async () => {
      const id = ctx.params.id;
      const h = hojeStr();
      const out = await store.transactUserDoc((doc) => {
        const k = localizarItemMundo(doc.appData, id);
        if (!k) throw naoEncontrado('Item não encontrado.');
        const antes = M.itemParaApi(doc.appData, k, M.findRow(doc.appData, k, id));
        let ganhos = null;
        if (c.ordem !== undefined) { M.moverOrdem(doc.appData, k, id, c.ordem); }
        if (c.chefao !== undefined) {
          const r = M.definirChefao(doc.appData, doc.gameState, k, id, c.chefao.etapas_total, c.chefao.etapas_concluidas, h, now());
          if (r && r.ganhos) ganhos = mergeGanhos(ganhos, r.ganhos);
        }
        if (c.status !== undefined) {
          const r = M.setStatusRow(doc.appData, doc.gameState, k, id, c.status, h, now());
          if (r && r.erro) throw invalido(r.erro, 'Não é possível aplicar esse status a esse item.');
          if (r && r.ganhos) ganhos = mergeGanhos(ganhos, r.ganhos);
        }
        if (c.nota !== undefined) {
          const r = M.setNotaRow(doc.appData, doc.gameState, k, id, c.nota, h, now());
          if (r && r.erro) throw invalido(r.erro, 'Esse mundo não tem coluna de nota.');
          if (r && r.ganhos) ganhos = mergeGanhos(ganhos, r.ganhos);
        }
        const depois = M.itemParaApi(doc.appData, k, M.findRow(doc.appData, k, id));
        return { result: { antes, depois, ganhos } };
      });
      await auditar(ctx, 'alterar_item', id, resumoItem(out.antes), resumoItem(out.depois), 200);
      return { status: 200, body: { dados: out.depois, ganhos: out.ganhos } };
    });
  }

  async function hAvancarFase(ctx) {
    const c = await lerCorpo(ctx.req);
    if (c && typeof c === 'object' && !Array.isArray(c) && Object.keys(c).length) throw invalido('campo_nao_permitido', 'Esta operação não aceita campos no corpo.');
    return comIdempotencia(ctx, {}, async () => {
      const id = ctx.params.id;
      const h = hojeStr();
      const out = await store.transactUserDoc((doc) => {
        const k = localizarItemMundo(doc.appData, id);
        if (!k) throw naoEncontrado('Item não encontrado.');
        const antes = M.itemParaApi(doc.appData, k, M.findRow(doc.appData, k, id));
        const r = M.avancarFase(doc.appData, doc.gameState, k, id, h, now());
        if (r && r.erro === 'fase_maxima') throw invalido('fase_maxima', 'Esse item já está na fase máxima (zerado).');
        if (r && r.erro === 'item_e_chefao') throw invalido('item_e_chefao', 'Esse item é uma meta-chefão: use PATCH /itens/{id} com "chefao" para aplicar golpes.');
        const depois = M.itemParaApi(doc.appData, k, M.findRow(doc.appData, k, id));
        return { result: { antes, depois, ganhos: r.ganhos } };
      });
      await auditar(ctx, 'avancar_fase', id, resumoItem(out.antes), resumoItem(out.depois), 200);
      return { status: 200, body: { dados: out.depois, ganhos: out.ganhos } };
    });
  }

  async function hExcluirItem(ctx) {
    const c = await lerCorpo(ctx.req);
    if (c && typeof c === 'object' && !Array.isArray(c) && Object.keys(c).length) throw invalido('campo_nao_permitido', 'Esta operação não aceita campos no corpo.');
    return comIdempotencia(ctx, {}, async () => {
      const id = ctx.params.id;
      const out = await store.transactUserDoc((doc) => {
        const k = localizarItemMundo(doc.appData, id);
        if (!k) throw naoEncontrado('Item não encontrado.');
        const antes = M.itemParaApi(doc.appData, k, M.findRow(doc.appData, k, id));
        M.excluirItem(doc.appData, k, id);
        return { result: { antes } };
      });
      await auditar(ctx, 'excluir_item', id, resumoItem(out.antes), null, 200);
      return { status: 200, body: { dados: out.antes, excluido: true } };
    });
  }

  // ---------- rotas ----------
  const ROTAS = [
    { metodo: 'GET', caminho: '/health', publica: true, h: hHealth },
    { metodo: 'GET', caminho: '/jogador', escopo: 'read', h: hJogador },
    { metodo: 'GET', caminho: '/mundos', escopo: 'read', h: hMundos },
    { metodo: 'GET', caminho: '/itens', escopo: 'read', h: hItens },
    { metodo: 'GET', caminho: '/itens/:id', escopo: 'read', h: hItemDetalhe },
    { metodo: 'GET', caminho: '/missoes', escopo: 'read', h: hMissoes },
    { metodo: 'GET', caminho: '/trofeus', escopo: 'read', h: hTrofeus },
    { metodo: 'GET', caminho: '/resumo', escopo: 'read', h: hResumo },
    { metodo: 'POST', caminho: '/itens', escopo: 'write', h: hCriarItem },
    { metodo: 'PATCH', caminho: '/itens/:id', escopo: 'write', h: hAlterarItem },
    { metodo: 'DELETE', caminho: '/itens/:id', escopo: 'write', h: hExcluirItem },
    { metodo: 'POST', caminho: '/itens/:id/avancar-fase', escopo: 'write', h: hAvancarFase },
    ...atividades.rotas,
  ];
  function casar(caminho) {
    const partes = caminho.split('/').filter(Boolean);
    const achadas = [];
    for (const r of ROTAS) {
      const rp = r.caminho.split('/').filter(Boolean);
      if (rp.length !== partes.length) continue;
      const params = {}; let ok = true;
      rp.forEach((seg, i) => { if (seg.startsWith(':')) { try { params[seg.slice(1)] = decodeURIComponent(partes[i]); } catch { ok = false; } } else if (seg !== partes[i]) ok = false; });
      if (ok) achadas.push({ r, params });
    }
    return achadas;
  }

  async function handler(req, res) {
    try {
      const url = new URL(req.url, 'http://localhost');
      const caminho = url.pathname.replace(/\/+$/, '') || '/';
      if (req.method === 'GET' && caminho === '/api/openapi.json') return enviar(res, 200, openapi || {});
      if (req.method === 'GET' && caminho === '/api/docs') return enviar(res, 200, docsHtml || '', { 'Content-Type': 'text/html; charset=utf-8' });
      if (caminho !== '/api/v1' && !caminho.startsWith('/api/v1/')) throw naoEncontrado('Rota não encontrada.');
      const rel = caminho.slice('/api/v1'.length) || '/';
      const achadas = casar(rel);
      if (!achadas.length) throw naoEncontrado('Rota não encontrada.');
      const a = achadas.find((x) => x.r.metodo === req.method);
      if (!a) return enviarErro(res, new ApiErro(405, 'metodo_nao_permitido', 'Método não permitido para esta rota.'), { Allow: achadas.map((x) => x.r.metodo).join(', ') });
      const ctx = { req, path: caminho, query: url.searchParams, params: a.params, chave: null };
      if (!a.r.publica) { ctx.chave = await autenticar(req); exigir(ctx.chave, a.r.escopo); }
      const r = await a.r.h(ctx);
      return enviar(res, r.status, r.body, r.headers || {});
    } catch (e) {
      if (e instanceof ApiErro) return enviarErro(res, e, e.status === 401 ? { 'WWW-Authenticate': 'Bearer' } : {});
      console.error('erro interno:', e && e.message);
      return enviar(res, 500, { erro: { codigo: 'erro_interno', mensagem: 'Erro interno. Tente novamente.' } });
    }
  }
  handler.rotas = ROTAS;
  return handler;
}
module.exports = { criarApp, VERSAO };
