'use strict';
// Monta o app a partir das variáveis de ambiente (usado pelas funções da Vercel).
const { criarApp, VERSAO } = require('./app');
const openapi = require('./openapi');
const docsHtml = require('./docs-html');
let instancia = null;

function app() {
  if (instancia) return instancia;
  const pepper = process.env.API_KEY_PEPPER;
  if (!pepper) throw new Error('API_KEY_PEPPER não definida.');
  const { storeDoAmbiente } = require('./store-realtimedb');
  instancia = criarApp({ store: storeDoAmbiente(), pepper, openapi: openapi(VERSAO), docsHtml });
  return instancia;
}
function porRota(urlFixa) {
  return (req, res) => {
    try {
      if (urlFixa) req.url = urlFixa;
      return app()(req, res);
    } catch (e) {
      console.error('configuração inválida:', e.message);
      res.statusCode = 500; res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.end(JSON.stringify({ erro: { codigo: 'erro_configuracao', mensagem: 'A API não está configurada corretamente no servidor.' } }));
    }
  };
}
module.exports = { app, porRota };
