'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { iniciar } = require('./helpers');

test('atividades', async (t) => {
  const s = await iniciar();
  t.after(s.fechar);
  const chave = s.escrita.chave;
  const xp = () => s.store.doc.gameState.bonusXP;
  const criar = (corpo) => s.req('POST', '/api/v1/atividades', { chave, corpo });
  const mudar = (id, corpo) => s.req('PATCH', '/api/v1/atividades/' + id, { chave, corpo });

  await t.test('chave de leitura não cria', async () => {
    const r = await s.req('POST', '/api/v1/atividades', { chave: s.leitura.chave, corpo: { titulo: 'x' } });
    assert.equal(r.status, 403);
  });

  await t.test('valida os campos', async () => {
    assert.equal((await criar({})).status, 422);
    assert.equal((await criar({ titulo: 'x', prioridade: 'toString' })).status, 422);
    assert.equal((await criar({ titulo: 'x', data: '2026-13-40' })).status, 422);
    assert.equal((await mudar('nao-existe', { status: 'CONCLUIDA' })).status, 404);
  });

  await t.test('cria com data de hoje, conclui, soma XP uma vez e devolve ao reabrir', async () => {
    const r = await criar({ titulo: 'Proposta', prioridade: 'ALTA' });
    assert.equal(r.status, 201);
    assert.equal(r.json.dados.data, '2026-12-18');
    const id = r.json.dados.id;
    const feito = await mudar(id, { status: 'CONCLUIDA' });
    assert.equal(feito.json.ganhos.xp_ganho, 25);
    await mudar(id, { status: 'CONCLUIDA' });
    assert.equal(xp(), 25);
    await mudar(id, { status: 'A FAZER' });
    assert.equal(xp(), 0);
  });

  await t.test('baú do dia com 3 concluídas e resumo com as atividades de hoje', async () => {
    const lista = (await s.req('GET', '/api/v1/atividades?data=hoje', { chave })).json.dados;
    const outras = [await criar({ titulo: 'B' }), await criar({ titulo: 'C' })].map((r) => r.json.dados.id);
    for (const id of [lista[0].id, ...outras]) await mudar(id, { status: 'CONCLUIDA' });
    assert.equal(xp(), 25 + 15 + 15 + 30);
    const resumo = await s.req('GET', '/api/v1/resumo', { chave });
    assert.equal(resumo.json.dados.atividades_hoje.length, 3);
    const del = await s.req('DELETE', '/api/v1/atividades/' + outras[0], { chave });
    assert.equal(del.json.excluido, true);
  });
});
