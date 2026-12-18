'use strict';
// Testa api-lib/store-realtimedb.js contra um Realtime Database falso (sem precisar de
// credenciais reais do Firebase), garantindo em especial que transactUserDoc NUNCA volte a
// usar Reference.transaction() — foi exatamente esse método que, rodando numa função
// serverless, devolvia `null` como dado atual mesmo com os dados existindo de verdade no
// banco (o cache local que ele depende começa "frio" a cada chamada), causando um 503
// dados_indisponiveis na escrita enquanto a leitura (que usa once('value')) funcionava.
const test = require('node:test');
const assert = require('node:assert/strict');
const { criarStore } = require('../api-lib/store-realtimedb');

function criarDbFalso(arvoreInicial) {
  const arvore = JSON.parse(JSON.stringify(arvoreInicial));
  const getPath = (path) => path.split('/').filter(Boolean);
  function ler(path) {
    let cur = arvore;
    for (const seg of getPath(path)) { if (cur == null) return null; cur = cur[seg]; }
    return cur === undefined ? null : cur;
  }
  function escrever(path, valor) {
    const segs = getPath(path);
    if (!segs.length) { Object.keys(arvore).forEach((k) => delete arvore[k]); Object.assign(arvore, valor); return; }
    let cur = arvore;
    for (let i = 0; i < segs.length - 1; i++) { if (cur[segs[i]] == null || typeof cur[segs[i]] !== 'object') cur[segs[i]] = {}; cur = cur[segs[i]]; }
    cur[segs[segs.length - 1]] = JSON.parse(JSON.stringify(valor));
  }
  let seq = 0;
  // Propositalmente sem `.transaction()` — se o código voltar a chamá-lo, o teste quebra
  // com "ref.transaction is not a function" em vez de passar escondido.
  function ref(path) {
    return {
      once: async (evento) => { if (evento !== 'value') throw new Error('evento inesperado'); return { val: () => ler(path) }; },
      set: async (valor) => { escrever(path, valor); },
      update: async (patch) => { escrever(path, { ...(ler(path) || {}), ...patch }); },
      push: (valorOpcional) => {
        const key = `fake_${++seq}`;
        const promessa = valorOpcional === undefined ? Promise.resolve() : Promise.resolve(escrever(`${path}/${key}`, valorOpcional));
        return Object.assign(promessa, { key, set: async (valor) => escrever(`${path}/${key}`, valor) });
      },
    };
  }
  return { ref, _arvore: arvore };
}

test('store-realtimedb: leitura e escrita sem Reference.transaction()', async (t) => {
  await t.test('getUserDoc devolve appData + gameState (com defaultGame quando falta)', async () => {
    const db = criarDbFalso({ dashboard2026: { metas: { columns: ['Item'], rows: [] } } });
    const store = criarStore({ db, uid: 'uid-teste' });
    const doc = await store.getUserDoc();
    assert.deepEqual(doc.appData, { metas: { columns: ['Item'], rows: [] } });
    assert.equal(doc.gameState.v, 1);
    assert.equal(doc.gameState.bonusXP, 0);
  });

  await t.test('getUserDoc devolve null quando dashboard2026 ainda não existe', async () => {
    const db = criarDbFalso({});
    const store = criarStore({ db, uid: 'uid-teste' });
    assert.equal(await store.getUserDoc(), null);
  });

  await t.test('transactUserDoc lê com once(value), muta, e grava os dois nós com set()', async () => {
    const db = criarDbFalso({
      dashboard2026: { livros: { columns: ['Item', 'STATUS '], rows: [{ id: 'livros_1', Item: 'Duna', 'STATUS ': '' }] } },
      dashboard2026_jogo: { v: 1, bonusXP: 10 },
    });
    const store = criarStore({ db, uid: 'uid-teste' });
    const resultado = await store.transactUserDoc((doc) => {
      doc.appData.livros.rows[0]['STATUS '] = 'CONCLUIDO';
      doc.gameState.bonusXP += 5;
      return { result: { ok: true } };
    });
    assert.deepEqual(resultado, { ok: true });
    assert.equal(db._arvore.dashboard2026.livros.rows[0]['STATUS '], 'CONCLUIDO');
    assert.equal(db._arvore.dashboard2026_jogo.bonusXP, 15);
  });

  await t.test('transactUserDoc dá 503 dados_indisponiveis quando dashboard2026 está vazio, sem gravar nada', async () => {
    const db = criarDbFalso({});
    const store = criarStore({ db, uid: 'uid-teste' });
    await assert.rejects(
      () => store.transactUserDoc(() => ({ result: {} })),
      (e) => { assert.equal(e.status, 503); assert.equal(e.codigo, 'dados_indisponiveis'); return true; },
    );
    assert.equal(db._arvore.dashboard2026, undefined);
  });

  await t.test('transactUserDoc propaga erro de fn (ex.: item não encontrado) sem gravar nada', async () => {
    const original = { dashboard2026: { livros: { columns: ['Item'], rows: [] } }, dashboard2026_jogo: { v: 1 } };
    const db = criarDbFalso(original);
    const store = criarStore({ db, uid: 'uid-teste' });
    await assert.rejects(() => store.transactUserDoc(() => { throw new Error('não encontrado'); }));
    assert.deepEqual(db._arvore, original);
  });

  await t.test('chaves de API: criar, achar por hash, listar, atualizar', async () => {
    const db = criarDbFalso({ dashboard2026: { x: { columns: [], rows: [] } } });
    const store = criarStore({ db, uid: 'uid-teste' });
    const id = await store.createKey({ nome: 'teste', escopo: 'read', hash: 'abc123' });
    assert.ok(id);
    const achada = await store.findKeyByHash('abc123');
    assert.equal(achada.id, id);
    assert.equal(achada.nome, 'teste');
    assert.equal(await store.findKeyByHash('nao-existe'), null);
    await store.updateKey(id, { ultimo_uso_em: '2026-12-18T00:00:00-04:00' });
    const lista = await store.listKeys();
    assert.equal(lista.length, 1);
    assert.equal(lista[0].ultimo_uso_em, '2026-12-18T00:00:00-04:00');
  });

  await t.test('idempotência e auditoria', async () => {
    const db = criarDbFalso({ dashboard2026: { x: { columns: [], rows: [] } } });
    const store = criarStore({ db, uid: 'uid-teste' });
    assert.equal(await store.getIdem('id1'), null);
    await store.putIdem('id1', { req_hash: 'h', resposta: { status: 200, body: {} } });
    assert.equal((await store.getIdem('id1')).req_hash, 'h');
    await store.addAudit({ acao: 'criar_item' });
    assert.equal(Object.keys(db._arvore.api_auditoria || {}).length, 1);
  });
});
