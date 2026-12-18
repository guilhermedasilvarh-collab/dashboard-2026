'use strict';
const http = require('http');
const { criarApp } = require('../api-lib/app');
const { MemoryStore } = require('../api-lib/store-memory');
const K = require('../api-lib/chaves');
const openapi = require('../api-lib/openapi');
const { AGORA, PEPPER, docBase } = require('./fixtures');

async function iniciar() {
  const store = new MemoryStore(docBase());
  const handler = criarApp({ store, pepper: PEPPER, now: () => AGORA, openapi: openapi('test'), docsHtml: '<html>docs</html>' });
  const server = http.createServer(handler);
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const leitura = await K.criar(store, { nome: 'leitura', escopo: 'read', pepper: PEPPER, now: AGORA });
  const escrita = await K.criar(store, { nome: 'escrita', escopo: 'write', pepper: PEPPER, now: AGORA });
  async function req(metodo, caminho, { chave, corpo, headers = {} } = {}) {
    const h = { ...headers };
    if (chave) h.Authorization = `Bearer ${chave}`;
    if (corpo !== undefined) h['Content-Type'] = 'application/json';
    const r = await fetch(base + caminho, { method: metodo, headers: h, body: corpo === undefined ? undefined : typeof corpo === 'string' ? corpo : JSON.stringify(corpo) });
    const txt = await r.text();
    let json = null; try { json = JSON.parse(txt); } catch { /* html */ }
    return { status: r.status, json, txt, headers: r.headers };
  }
  return { store, server, base, leitura, escrita, req, fechar: () => new Promise((r) => server.close(r)) };
}
module.exports = { iniciar };
