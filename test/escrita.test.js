'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { iniciar } = require('./helpers');

test('escrita', async (t) => {
  const s = await iniciar();
  t.after(s.fechar);
  const chave = s.escrita.chave;

  await t.test('POST /itens/{id}/avancar-fase avança 1 fase e devolve ganhos', async () => {
    const r = await s.req('POST', '/api/v1/itens/series_0/avancar-fase', { chave });
    assert.equal(r.status, 200);
    assert.equal(r.json.dados.fase, 2); // estava em 25% (fase 1)
    assert.equal(r.json.dados.status, 'EM JOGO');
    assert.ok(r.json.ganhos.xp_ganho > 0);
  });

  await t.test('avancar-fase até zerar marca zerado_em e "zerou" em ganhos', async () => {
    await s.req('POST', '/api/v1/itens/animes_0/avancar-fase', { chave }); // 0 -> 1
    await s.req('POST', '/api/v1/itens/animes_0/avancar-fase', { chave }); // 1 -> 2
    await s.req('POST', '/api/v1/itens/animes_0/avancar-fase', { chave }); // 2 -> 3
    const r = await s.req('POST', '/api/v1/itens/animes_0/avancar-fase', { chave }); // 3 -> 4
    assert.equal(r.json.dados.status, 'ZERADO');
    assert.ok(r.json.dados.zerado_em);
    assert.equal(r.json.ganhos.zerou.item_id, 'animes_0');
  });

  await t.test('avancar-fase num item já zerado é 422 fase_maxima', async () => {
    const r = await s.req('POST', '/api/v1/itens/series_1/avancar-fase', { chave });
    assert.equal(r.status, 422);
    assert.equal(r.json.erro.codigo, 'fase_maxima');
  });

  await t.test('avancar-fase numa meta-chefão é 422 item_e_chefao', async () => {
    const r = await s.req('POST', '/api/v1/itens/jogos_0/avancar-fase', { chave });
    assert.equal(r.status, 422);
    assert.equal(r.json.erro.codigo, 'item_e_chefao');
  });

  await t.test('avancar-fase em item inexistente é 404', async () => {
    const r = await s.req('POST', '/api/v1/itens/nao-existe/avancar-fase', { chave });
    assert.equal(r.status, 404);
  });

  await t.test('POST /itens cria item com campos extras do mundo', async () => {
    const r = await s.req('POST', '/api/v1/itens', { chave, corpo: { mundo: 'livros', nome: 'Duna', status: 'NA FILA', campos: { Tipo: 'Ficção' } } });
    assert.equal(r.status, 201);
    assert.equal(r.json.dados.nome, 'Duna');
    assert.equal(r.json.dados.status, 'NA FILA');
    assert.equal(r.json.dados.campos.tipo, 'Ficção');
    assert.ok(r.headers.get('location').includes(r.json.dados.id));
  });

  await t.test('POST /itens valida mundo e campos obrigatórios', async () => {
    assert.equal((await s.req('POST', '/api/v1/itens', { chave, corpo: { mundo: 'livros' } })).status, 422);
    assert.equal((await s.req('POST', '/api/v1/itens', { chave, corpo: { nome: 'x' } })).status, 422);
    assert.equal((await s.req('POST', '/api/v1/itens', { chave, corpo: { mundo: 'xpto', nome: 'x' } })).status, 422);
    assert.equal((await s.req('POST', '/api/v1/itens', { chave, corpo: { mundo: 'livros', nome: 'x', extra: 1 } })).status, 422);
  });

  await t.test('PATCH /itens/{id} altera nota', async () => {
    const r = await s.req('PATCH', '/api/v1/itens/series_0', { chave, corpo: { nota: 8.5 } });
    assert.equal(r.status, 200);
    assert.equal(r.json.dados.nota, 8.5);
  });

  await t.test('PATCH /itens/{id} altera status diretamente para ZERADO', async () => {
    const r = await s.req('PATCH', '/api/v1/itens/metas_1', { chave, corpo: { status: 'ZERADO' } });
    assert.equal(r.status, 200);
    assert.equal(r.json.dados.status, 'ZERADO');
    assert.equal(r.json.dados.fase, 4);
    assert.ok(r.json.ganhos.zerou);
  });

  await t.test('PATCH /itens/{id} reordena dentro do mundo', async () => {
    const antes = await s.req('GET', '/api/v1/itens?mundo=series', { chave });
    const r = await s.req('PATCH', '/api/v1/itens/series_1', { chave, corpo: { ordem: 0 } });
    assert.equal(r.status, 200);
    assert.equal(r.json.dados.ordem, 0);
    const depois = await s.req('GET', '/api/v1/itens?mundo=series', { chave });
    assert.notDeepEqual(antes.json.dados.map((i) => i.id), depois.json.dados.map((i) => i.id));
  });

  await t.test('PATCH /itens/{id} define chefão (etapas_total/etapas_concluidas)', async () => {
    const r = await s.req('PATCH', '/api/v1/itens/jogos_0', { chave, corpo: { chefao: { etapas_total: 4, etapas_concluidas: 4 } } });
    assert.equal(r.status, 200);
    assert.deepEqual(r.json.dados.chefao, { etapas_total: 4, etapas_concluidas: 4 });
    assert.equal(r.json.dados.status, 'ZERADO');
    assert.ok(r.json.ganhos.trofeus_desbloqueados.some((tr) => tr.id === 'chefoes'));
  });

  await t.test('PATCH /itens/{id} rejeita campo não permitido e corpo vazio', async () => {
    assert.equal((await s.req('PATCH', '/api/v1/itens/series_0', { chave, corpo: { nome: 'x' } })).status, 422);
    assert.equal((await s.req('PATCH', '/api/v1/itens/series_0', { chave, corpo: {} })).status, 422);
  });

  await t.test('PATCH /itens/{id} 404 em item inexistente', async () => {
    const r = await s.req('PATCH', '/api/v1/itens/nao-existe', { chave, corpo: { nota: 5 } });
    assert.equal(r.status, 404);
  });

  await t.test('Idempotency-Key: repetir o mesmo corpo não duplica', async () => {
    const h = { 'Idempotency-Key': 'chave-teste-1' };
    const a = await s.req('POST', '/api/v1/itens', { chave, corpo: { mundo: 'filmes', nome: 'Duna 2' }, headers: h });
    const b = await s.req('POST', '/api/v1/itens', { chave, corpo: { mundo: 'filmes', nome: 'Duna 2' }, headers: h });
    assert.equal(a.status, 201);
    assert.equal(b.status, 201);
    assert.equal(b.headers.get('idempotent-replay'), 'true');
    assert.equal(a.json.dados.id, b.json.dados.id);
    const lista = await s.req('GET', '/api/v1/itens?mundo=filmes', { chave });
    assert.equal(lista.json.dados.filter((it) => it.nome === 'Duna 2').length, 1);
  });

  await t.test('Idempotency-Key reutilizada com corpo diferente é 422', async () => {
    const h = { 'Idempotency-Key': 'chave-teste-2' };
    await s.req('POST', '/api/v1/itens', { chave, corpo: { mundo: 'filmes', nome: 'A' }, headers: h });
    const r = await s.req('POST', '/api/v1/itens', { chave, corpo: { mundo: 'filmes', nome: 'B' }, headers: h });
    assert.equal(r.status, 422);
    assert.equal(r.json.erro.codigo, 'idempotency_key_reutilizada');
  });

  await t.test('DELETE /itens/{id} exclui e devolve o item excluído', async () => {
    const antes = await s.req('GET', '/api/v1/itens?mundo=livros', { chave });
    const totalAntes = antes.json.meta.total;
    const r = await s.req('DELETE', '/api/v1/itens/livros_1', { chave });
    assert.equal(r.status, 200);
    assert.equal(r.json.dados.id, 'livros_1');
    assert.equal(r.json.excluido, true);
    const depois = await s.req('GET', '/api/v1/itens?mundo=livros', { chave });
    assert.equal(depois.json.meta.total, totalAntes - 1);
    assert.ok(!depois.json.dados.some((it) => it.id === 'livros_1'));
  });

  await t.test('DELETE /itens/{id} 404 em item inexistente ou já excluído (sem Idempotency-Key)', async () => {
    assert.equal((await s.req('DELETE', '/api/v1/itens/nao-existe', { chave })).status, 404);
    await s.req('DELETE', '/api/v1/itens/livros_2', { chave });
    assert.equal((await s.req('DELETE', '/api/v1/itens/livros_2', { chave })).status, 404);
  });

  await t.test('DELETE /itens/{id} com chave read é 403', async () => {
    const r = await s.req('DELETE', '/api/v1/itens/livros_3', { chave: s.leitura.chave });
    assert.equal(r.status, 403);
  });

  await t.test('DELETE /itens/{id} com Idempotency-Key: repetir devolve a mesma resposta', async () => {
    const h = { 'Idempotency-Key': 'del-livros-3' };
    const a = await s.req('DELETE', '/api/v1/itens/livros_3', { chave, headers: h });
    const b = await s.req('DELETE', '/api/v1/itens/livros_3', { chave, headers: h });
    assert.equal(a.status, 200);
    assert.equal(b.status, 200);
    assert.equal(b.headers.get('idempotent-replay'), 'true');
    assert.deepEqual(a.json, b.json);
  });

  await t.test('toda escrita gera um registro de auditoria', async () => {
    await s.req('PATCH', '/api/v1/itens/series_0', { chave, corpo: { nota: 7 } });
    const ultimos = await s.store.listKeys(); // sanity: store ainda íntegro
    assert.ok(ultimos.length >= 2);
    assert.ok(s.store.audit.length > 0);
    assert.equal(s.store.audit[s.store.audit.length - 1].chave_nome, 'escrita');
  });
});
