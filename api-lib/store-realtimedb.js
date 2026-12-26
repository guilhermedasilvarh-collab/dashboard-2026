'use strict';
// Armazenamento no Firebase Realtime Database — o MESMO banco que o app usa para
// sincronizar entre aparelhos, só que aqui com uma credencial de conta de serviço
// (firebase-admin), que ignora as regras de segurança do cliente (isso é esperado: as
// regras do cliente só existem para travar o SDK do navegador; o backend precisa de
// acesso total ao mesmo dado). Chaves, idempotência e auditoria ficam em nós próprios,
// que o app nunca lê nem grava.
const { clone } = require('./util');
const { ApiErro } = require('./erros');
const { defaultGame } = require('./model-orbita');

const NO_APPDATA = 'dashboard2026';
const NO_GAMESTATE = 'dashboard2026_jogo';
const COL_CHAVES = 'api_chaves';
const COL_CHAVES_HASH = 'api_chaves_por_hash';
const COL_IDEM = 'api_idempotencia';
const COL_AUDIT = 'api_auditoria';
const NO_TAREFAS = 'orbita_hoje/tarefas';

function criarStore({ db, uid }) {
  if (!uid) throw new Error('APP_USER_UID não informado.');
  const dataRef = () => db.ref(NO_APPDATA);
  const gameRef = () => db.ref(NO_GAMESTATE);

  async function getUserDoc() {
    const [dSnap, gSnap] = await Promise.all([dataRef().once('value'), gameRef().once('value')]);
    const appData = dSnap.val();
    if (!appData) return null;
    return { appData, gameState: gSnap.val() || defaultGame() };
  }

  // fn(doc) recebe um clone de { appData, gameState } (mutável) e devolve { result }.
  //
  // Lê os dois nós, roda fn, e regrava os dois inteiros — sem usar Reference.transaction()
  // do Realtime Database. Isso é de propósito: o transaction() do Admin SDK se apoia num
  // cache local que a conexão da biblioteca mantém "aquecido"; numa função serverless (cada
  // chamada pode cair num processo novo, sem essa conexão já estabelecida), esse cache começa
  // vazio e o transaction() recebe `null` como valor atual mesmo quando o dado existe de
  // verdade no banco — foi exatamente esse sintoma que apareceu (leitura via once('value')
  // funcionando, escrita via transaction() vendo null e devolvendo 503). Ler-mutar-regravar
  // não tem essa proteção contra duas escritas simultâneas colidirem, mas funciona de forma
  // confiável em qualquer ambiente — ver README-API.md > "Limitações de concorrência".
  async function transactUserDoc(fn) {
    const [dSnap, gSnap] = await Promise.all([dataRef().once('value'), gameRef().once('value')]);
    const appDataAtual = dSnap.val();
    if (appDataAtual == null) throw new ApiErro(503, 'dados_indisponiveis', 'Os dados do usuário ainda não foram encontrados na nuvem.');
    const doc = { appData: clone(appDataAtual), gameState: clone(gSnap.val() || defaultGame()) };
    const out = fn(doc); // pode lançar (ApiErro 404/422); nesse caso nada é gravado
    await Promise.all([dataRef().set(doc.appData), gameRef().set(doc.gameState)]);
    return out.result;
  }

  // Chaves de API: guardadas por um id aleatório; um índice secundário por hash permite
  // achar a chave usada em cada requisição sem varrer todas (Realtime Database não tem
  // "where" fora de índices explícitos).
  async function findKeyByHash(hash) {
    const idSnap = await db.ref(`${COL_CHAVES_HASH}/${hash}`).once('value');
    const id = idSnap.val();
    if (!id) return null;
    const snap = await db.ref(`${COL_CHAVES}/${id}`).once('value');
    const v = snap.val();
    return v ? { id, ...v } : null;
  }
  async function createKey(rec) {
    const ref = db.ref(COL_CHAVES).push();
    await ref.set(rec);
    await db.ref(`${COL_CHAVES_HASH}/${rec.hash}`).set(ref.key);
    return ref.key;
  }
  async function listKeys() {
    const snap = await db.ref(COL_CHAVES).once('value');
    const v = snap.val() || {};
    return Object.keys(v).map((id) => ({ id, ...v[id] }));
  }
  async function getKey(id) {
    const snap = await db.ref(`${COL_CHAVES}/${id}`).once('value');
    const v = snap.val();
    return v ? { id, ...v } : null;
  }
  async function updateKey(id, patch) { await db.ref(`${COL_CHAVES}/${id}`).update(patch); }

  async function getIdem(id) {
    const snap = await db.ref(`${COL_IDEM}/${id}`).once('value');
    return snap.val();
  }
  async function putIdem(id, rec) { await db.ref(`${COL_IDEM}/${id}`).set(rec); }
  async function addAudit(rec) { await db.ref(COL_AUDIT).push(rec); }

  async function listTarefas() {
    const snap = await db.ref(NO_TAREFAS).once('value');
    return Object.values(snap.val() || {});
  }
  async function getTarefa(id) { return (await db.ref(`${NO_TAREFAS}/${id}`).once('value')).val(); }
  async function setTarefa(id, t) { await db.ref(`${NO_TAREFAS}/${id}`).set(t); }
  async function removeTarefa(id) { await db.ref(`${NO_TAREFAS}/${id}`).remove(); }
  // Regrava só o progresso do jogo, sem tocar nos itens (dashboard2026).
  async function transactGame(fn) {
    const game = (await gameRef().once('value')).val() || defaultGame();
    const out = fn(game);
    await gameRef().set(game);
    return out;
  }

  return { listTarefas, getTarefa, setTarefa, removeTarefa, transactGame, getUserDoc, transactUserDoc, findKeyByHash, createKey, listKeys, getKey, updateKey, getIdem, putIdem, addAudit };
}

function storeDoAmbiente(env = process.env) {
  const admin = require('firebase-admin');
  if (!admin.apps.length) {
    const raw = env.FIREBASE_SERVICE_ACCOUNT;
    if (!raw) throw new Error('Defina FIREBASE_SERVICE_ACCOUNT (JSON da conta de serviço, em uma variável de ambiente).');
    const databaseURL = env.FIREBASE_DATABASE_URL;
    if (!databaseURL) throw new Error('Defina FIREBASE_DATABASE_URL (ex: https://SEU-PROJETO-default-rtdb.firebaseio.com).');
    admin.initializeApp({
      credential: admin.credential.cert(JSON.parse(raw.trim().startsWith('{') ? raw : Buffer.from(raw, 'base64').toString('utf8'))),
      databaseURL,
    });
  }
  if (!env.APP_USER_UID) throw new Error('Defina APP_USER_UID (UID do seu usuário no Firebase Auth).');
  return criarStore({ db: admin.database(), uid: env.APP_USER_UID });
}
module.exports = { criarStore, storeDoAmbiente, NO_APPDATA, NO_GAMESTATE, COL_CHAVES, COL_IDEM, COL_AUDIT };
