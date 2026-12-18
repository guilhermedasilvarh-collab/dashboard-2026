'use strict';
// Gestão de chaves de API. A chave em texto puro só existe no momento da criação;
// no banco fica apenas HMAC-SHA256(pepper, chave), e o pepper fica em variável de ambiente.
const crypto = require('crypto');
const D = require('./dates');

const ESCOPOS = ['read', 'write'];
const PREFIXO = 'orb_';

function hashChave(chave, pepper) {
  if (!pepper || pepper.length < 16) throw new Error('API_KEY_PEPPER ausente ou curto demais (mínimo 16 caracteres).');
  return crypto.createHmac('sha256', pepper).update(chave).digest('hex');
}
function gerarChave() { return PREFIXO + crypto.randomBytes(32).toString('base64url'); }

async function criar(store, { nome, escopo, pepper, now = new Date(), expiraEm = null }) {
  if (!ESCOPOS.includes(escopo)) throw new Error('Escopo inválido: use read ou write.');
  if (!nome) throw new Error('Informe um nome para a chave.');
  const chave = gerarChave();
  const id = await store.createKey({
    nome, escopo, hash: hashChave(chave, pepper), prefixo: chave.slice(0, 10),
    criada_em: D.isoManaus(now), revogada_em: null, expira_em: expiraEm, ultimo_uso_em: null,
  });
  return { id, chave, escopo, nome };
}
async function revogar(store, id, now = new Date()) {
  const k = await store.getKey(id);
  if (!k) throw new Error('Chave não encontrada.');
  if (!k.revogada_em) await store.updateKey(id, { revogada_em: D.isoManaus(now) });
}
// Cria a nova chave e revoga a antiga (com tolerância opcional para trocar o segredo no Muse).
async function rotacionar(store, id, { pepper, now = new Date(), toleranciaHoras = 0 }) {
  const k = await store.getKey(id);
  if (!k) throw new Error('Chave não encontrada.');
  const nova = await criar(store, { nome: k.nome, escopo: k.escopo, pepper, now });
  const fim = new Date(now.getTime() + toleranciaHoras * 3600e3);
  await store.updateKey(id, { revogada_em: D.isoManaus(fim) });
  return nova;
}
async function listar(store) {
  return (await store.listKeys()).map((k) => ({
    id: k.id, nome: k.nome, escopo: k.escopo, prefixo: k.prefixo, criada_em: k.criada_em,
    revogada_em: k.revogada_em, expira_em: k.expira_em, ultimo_uso_em: k.ultimo_uso_em,
  }));
}
module.exports = { ESCOPOS, hashChave, gerarChave, criar, revogar, rotacionar, listar };
