'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { iniciar } = require('./helpers');
const K = require('../api-lib/chaves');
const { PEPPER, AGORA } = require('./fixtures');

test('autenticação e escopos', async (t) => {
  const s = await iniciar();
  t.after(s.fechar);

  await t.test('health é público', async () => {
    const r = await s.req('GET', '/api/v1/health');
    assert.equal(r.status, 200); assert.equal(r.json.status, 'ok');
    assert.match(r.json.hora, /-04:00$/);
  });
  await t.test('401 sem chave, com chave errada ou formato errado', async () => {
    for (const h of [{}, { Authorization: 'Bearer orb_errada' }, { Authorization: 'Basic abc' }, { Authorization: 'Bearer' }]) {
      const r = await s.req('GET', '/api/v1/jogador', { headers: h });
      assert.equal(r.status, 401);
      assert.equal(r.json.erro.codigo, 'nao_autenticado');
      assert.equal(r.headers.get('www-authenticate'), 'Bearer');
    }
  });
  await t.test('a chave em texto puro não fica no banco, só o hash', async () => {
    const k = (await s.store.listKeys()).find((x) => x.nome === 'leitura');
    assert.notEqual(k.hash, s.leitura.chave);
    assert.equal(k.hash, K.hashChave(s.leitura.chave, PEPPER));
    assert.ok(!JSON.stringify(await s.store.listKeys()).includes(s.leitura.chave));
  });
  await t.test('chave read lê, mas não escreve (403)', async () => {
    assert.equal((await s.req('GET', '/api/v1/itens', { chave: s.leitura.chave })).status, 200);
    const w = await s.req('POST', '/api/v1/itens/series_0/avancar-fase', { chave: s.leitura.chave });
    assert.equal(w.status, 403); assert.equal(w.json.erro.codigo, 'escopo_insuficiente');
    assert.equal((await s.req('POST', '/api/v1/itens', { chave: s.leitura.chave, corpo: {} })).status, 403);
    assert.equal((await s.req('PATCH', '/api/v1/itens/series_0', { chave: s.leitura.chave, corpo: { nota: 9 } })).status, 403);
  });
  await t.test('chave write também lê', async () => {
    assert.equal((await s.req('GET', '/api/v1/resumo', { chave: s.escrita.chave })).status, 200);
  });
  await t.test('revogar bloqueia na hora', async () => {
    const k = await K.criar(s.store, { nome: 'temp', escopo: 'read', pepper: PEPPER, now: AGORA });
    assert.equal((await s.req('GET', '/api/v1/itens', { chave: k.chave })).status, 200);
    await K.revogar(s.store, k.id, new Date('2026-12-18T14:59:00Z'));
    assert.equal((await s.req('GET', '/api/v1/itens', { chave: k.chave })).status, 401);
  });
  await t.test('rotacionar: nova chave funciona e a antiga deixa de funcionar', async () => {
    const k = await K.criar(s.store, { nome: 'rot', escopo: 'write', pepper: PEPPER, now: AGORA });
    const nova = await K.rotacionar(s.store, k.id, { pepper: PEPPER, now: new Date('2026-12-18T14:00:00Z') });
    assert.equal(nova.escopo, 'write');
    assert.equal((await s.req('GET', '/api/v1/itens', { chave: nova.chave })).status, 200);
    assert.equal((await s.req('GET', '/api/v1/itens', { chave: k.chave })).status, 401);
  });
  await t.test('pepper curto é recusado', () => {
    assert.throws(() => K.hashChave('x', 'curto'));
  });
  await t.test('404 e 405 em JSON', async () => {
    const a = await s.req('GET', '/api/v1/nada', { chave: s.leitura.chave });
    assert.equal(a.status, 404); assert.equal(a.json.erro.codigo, 'nao_encontrado');
    const b = await s.req('DELETE', '/api/v1/itens/series_0', { chave: s.escrita.chave });
    assert.equal(b.status, 405);
  });
  await t.test('docs e openapi públicos', async () => {
    const d = await s.req('GET', '/api/docs'); assert.equal(d.status, 200); assert.match(d.headers.get('content-type'), /text\/html/);
    const o = await s.req('GET', '/api/openapi.json'); assert.equal(o.status, 200); assert.equal(o.json.openapi, '3.1.0');
  });
  await t.test('todas as rotas estão no OpenAPI', async () => {
    const { criarApp } = require('../api-lib/app');
    const h = criarApp({ store: s.store, pepper: PEPPER });
    const spec = require('../api-lib/openapi')('t');
    for (const r of h.rotas) {
      const p = r.caminho.replace(/:(\w+)/g, '{$1}');
      assert.ok(spec.paths[p] && spec.paths[p][r.metodo.toLowerCase()], `${r.metodo} ${p} falta no OpenAPI`);
    }
  });
});
