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
  // Só o nó "dashboard2026" entra numa transação de verdade do Realtime Database (protegida
  // contra o app gravar ao mesmo tempo, com nova tentativa automática se isso acontecer);
  // "dashboard2026_jogo" é lido antes e regravado inteiro logo depois, sem a mesma proteção —
  // ver README-API.md > "Limitações de concorrência" para o porquê.
  async function transactUserDoc(fn) {
    const gameSnap = await gameRef().once('value');
    const gameAtual = gameSnap.val() || defaultGame();
    let erro = null;
    let resultado;
    let gameFinal = null;
    const r = await dataRef().transaction(
      (appDataAtual) => {
        if (appDataAtual == null) {
          erro = new ApiErro(503, 'dados_indisponiveis', 'Os dados do usuário ainda não foram encontrados na nuvem.');
          return undefined; // aborta
        }
        try {
          const doc = { appData: clone(appDataAtual), gameState: clone(gameAtual) };
          const out = fn(doc);
          resultado = out.result;
          gameFinal = doc.gameState;
          return doc.appData;
        } catch (e) {
          erro = e;
          return undefined; // aborta a transação; o Realtime Database não tenta de novo
        }
      },
      undefined,
      false,
    );
    if (erro) throw erro;
    if (!r.committed) throw new ApiErro(409, 'conflito_concorrencia', 'Não foi possível salvar: os dados mudaram ao mesmo tempo. Tente de novo.');
    if (gameFinal) await gameRef().set(gameFinal);
    return resultado;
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

  return { getUserDoc, transactUserDoc, findKeyByHash, createKey, listKeys, getKey, updateKey, getIdem, putIdem, addAudit };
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
