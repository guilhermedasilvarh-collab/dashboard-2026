#!/usr/bin/env node
'use strict';
// Gerencia chaves de API. Roda no SEU terminal, com as variáveis de ambiente definidas.
//   node scripts/chaves.js criar --nome muse-leitura --escopo read
//   node scripts/chaves.js listar
//   node scripts/chaves.js revogar <id>
//   node scripts/chaves.js rotacionar <id> [--tolerancia-horas 24]
// A chave nova é mostrada UMA vez, só no terminal. Guarde-a direto no cofre/variável do Muse.
const K = require('../api-lib/chaves');
const { storeDoAmbiente } = require('../api-lib/store-realtimedb');

function arg(nome, padrao) { const i = process.argv.indexOf('--' + nome); return i > -1 ? process.argv[i + 1] : padrao; }

async function main() {
  const [cmd, id] = process.argv.slice(2);
  const pepper = process.env.API_KEY_PEPPER;
  const store = storeDoAmbiente();
  if (cmd === 'criar') {
    const r = await K.criar(store, { nome: arg('nome'), escopo: arg('escopo'), pepper });
    console.error(`Chave criada (id ${r.id}, escopo ${r.escopo}). Copie agora; ela não será mostrada de novo:\n`);
    console.log(r.chave);
  } else if (cmd === 'listar') {
    console.table(await K.listar(store));
  } else if (cmd === 'revogar' && id) {
    await K.revogar(store, id); console.error('Chave revogada.');
  } else if (cmd === 'rotacionar' && id) {
    const r = await K.rotacionar(store, id, { pepper, toleranciaHoras: Number(arg('tolerancia-horas', 0)) });
    console.error(`Nova chave criada (id ${r.id}, escopo ${r.escopo}); a antiga ${id} será revogada. Copie agora:\n`);
    console.log(r.chave);
  } else {
    console.error('Uso: chaves.js criar --nome <nome> --escopo read|write | listar | revogar <id> | rotacionar <id> [--tolerancia-horas N]');
    process.exit(1);
  }
}
main().then(() => process.exit(0)).catch((e) => { console.error('Erro:', e.message); process.exit(1); });
