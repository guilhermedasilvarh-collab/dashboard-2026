'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { iniciar } = require('./helpers');

test('leitura', async (t) => {
  const s = await iniciar();
  t.after(s.fechar);
  const chave = s.leitura.chave;

  await t.test('GET /jogador', async () => {
    const r = await s.req('GET', '/api/v1/jogador', { chave });
    assert.equal(r.status, 200);
    assert.equal(r.json.dados.nome, 'Guilherme');
    assert.ok(r.json.dados.nivel >= 1);
    assert.equal(r.json.dados.escudos, 1);
  });

  await t.test('GET /mundos lista os 6 mundos em ordem fixa', async () => {
    const r = await s.req('GET', '/api/v1/mundos', { chave });
    assert.equal(r.status, 200);
    assert.deepEqual(r.json.dados.map((m) => m.chave), ['metas', 'series', 'animes', 'filmes', 'jogos', 'livros']);
    assert.equal(r.json.meta.total, 6);
  });

  await t.test('GET /itens sem filtro traz de todos os mundos', async () => {
    const r = await s.req('GET', '/api/v1/itens', { chave });
    assert.equal(r.status, 200);
    assert.equal(r.json.meta.total, 6); // 2 metas + 2 series + 1 animes + 0 filmes + 1 jogos + 0 livros
  });

  await t.test('GET /itens?mundo=series filtra por mundo', async () => {
    const r = await s.req('GET', '/api/v1/itens?mundo=series', { chave });
    assert.equal(r.json.meta.total, 2);
    assert.ok(r.json.dados.every((it) => it.mundo === 'series'));
  });

  await t.test('GET /itens?status=ZERADO filtra por status público', async () => {
    const r = await s.req('GET', '/api/v1/itens?status=ZERADO', { chave });
    assert.ok(r.json.dados.every((it) => it.status === 'ZERADO'));
    assert.ok(r.json.dados.some((it) => it.id === 'series_1'));
  });

  await t.test('GET /itens?chefao=true só traz metas-chefão', async () => {
    const r = await s.req('GET', '/api/v1/itens?chefao=true', { chave });
    assert.equal(r.json.meta.total, 1);
    assert.equal(r.json.dados[0].id, 'jogos_0');
    assert.deepEqual(r.json.dados[0].chefao, { etapas_total: 4, etapas_concluidas: 1 });
  });

  await t.test('GET /itens parâmetro inválido é 422', async () => {
    const r = await s.req('GET', '/api/v1/itens?mundo=xpto', { chave });
    assert.equal(r.status, 422);
    assert.equal(r.json.erro.codigo, 'parametro_invalido');
  });

  await t.test('GET /itens/{id} detalhe', async () => {
    const r = await s.req('GET', '/api/v1/itens/series_0', { chave });
    assert.equal(r.status, 200);
    assert.equal(r.json.dados.nome, 'Origem 4ª Temporada');
    assert.equal(r.json.dados.campos.streaming, 'Globo Play');
  });

  await t.test('GET /itens/{id} 404 quando não existe', async () => {
    const r = await s.req('GET', '/api/v1/itens/nao-existe', { chave });
    assert.equal(r.status, 404);
  });

  await t.test('GET /missoes traz 3 missões do dia + desafio da semana', async () => {
    const r = await s.req('GET', '/api/v1/missoes', { chave });
    assert.equal(r.status, 200);
    assert.equal(r.json.dados.missoes.length, 3);
    assert.ok(r.json.dados.desafio_semana.meta > 0);
  });

  await t.test('GET /trofeus traz os 12 troféus', async () => {
    const r = await s.req('GET', '/api/v1/trofeus', { chave });
    assert.equal(r.status, 200);
    assert.equal(r.json.meta.total, 12);
    assert.ok(r.json.dados.every((t2) => t2.tier >= 0 && t2.tier <= 3));
  });

  await t.test('GET /resumo traz jogador, missões, itens em jogo e prazos', async () => {
    const r = await s.req('GET', '/api/v1/resumo', { chave });
    assert.equal(r.status, 200);
    assert.ok(r.json.dados.jogador);
    assert.ok(Array.isArray(r.json.dados.itens_em_jogo));
    assert.ok(r.json.dados.itens_em_jogo.some((it) => it.id === 'series_0'));
    assert.ok(r.json.dados.proximos_prazos.some((p) => p.item_id === 'metas_1'));
  });
});
