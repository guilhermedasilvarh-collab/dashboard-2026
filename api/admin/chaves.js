'use strict';
const { criarAdminApp } = require('../../api-lib/admin');
let instancia = null;

function app() {
  if (instancia) return instancia;
  const pepper = process.env.API_KEY_PEPPER;
  if (!pepper) throw new Error('API_KEY_PEPPER não definida.');
  const { storeDoAmbiente } = require('../../api-lib/store-realtimedb');
  const store = storeDoAmbiente(); // já chama admin.initializeApp com o service account
  const admin = require('firebase-admin');
  instancia = criarAdminApp({
    store,
    pepper,
    uidDono: process.env.APP_USER_UID,
    verificarToken: (token) => admin.auth().verifyIdToken(token),
  });
  return instancia;
}

module.exports = (req, res) => {
  try {
    return app()(req, res);
  } catch (e) {
    console.error('configuração inválida (admin chaves):', e.message);
    res.statusCode = 500;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.end(JSON.stringify({ erro: { codigo: 'erro_configuracao', mensagem: 'A API não está configurada corretamente no servidor.' } }));
  }
};
