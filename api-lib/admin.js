'use strict';
// Painel sem terminal pra criar/listar/revogar chaves de API — pensado pra quem não é
// programador. Em vez de rodar scripts/chaves.js no terminal, loga com a MESMA conta do
// app (Firebase Auth) e chama este endpoint pelo navegador. Só o dono da conta (o UID
// configurado em APP_USER_UID) pode usar; qualquer outro token é rejeitado.
const K = require('./chaves');
const ESCOPOS = ['read', 'write'];
const { ApiErro, naoAutenticado, invalido } = require('./erros');

function criarAdminApp({ store, pepper, verificarToken, uidDono, now = () => new Date() }) {
  function enviar(res, status, body, headers = {}) {
    res.statusCode = status;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    for (const [k, v] of Object.entries(headers)) res.setHeader(k, v);
    res.end(JSON.stringify(body));
  }
  const enviarErro = (res, e, headers = {}) => enviar(res, e.status, { erro: { codigo: e.codigo, mensagem: e.message } }, headers);

  async function autenticarDono(req) {
    const h = req.headers.authorization || '';
    const m = /^Bearer\s+(\S+)$/i.exec(h);
    if (!m) throw naoAutenticado('Faça login no app e tente de novo.');
    let decoded;
    try { decoded = await verificarToken(m[1]); } catch { throw naoAutenticado('Sessão expirada — saia e entre de novo no app.'); }
    if (!decoded || !uidDono || decoded.uid !== uidDono) throw naoAutenticado('Esta conta não tem permissão para administrar chaves.');
    return decoded;
  }

  async function lerCorpo(req) {
    if (req.body !== undefined && req.body !== null) {
      if (Buffer.isBuffer(req.body)) req.body = req.body.toString('utf8');
      if (typeof req.body === 'string') { try { return req.body.trim() ? JSON.parse(req.body) : {}; } catch { throw invalido('corpo_invalido', 'O corpo da requisição não é um JSON válido.'); } }
      return req.body;
    }
    const partes = []; let tam = 0;
    for await (const c of req) { tam += c.length; if (tam > 8192) throw invalido('corpo_grande', 'Corpo da requisição grande demais.'); partes.push(c); }
    const txt = Buffer.concat(partes).toString('utf8');
    if (!txt.trim()) return {};
    try { return JSON.parse(txt); } catch { throw invalido('corpo_invalido', 'O corpo da requisição não é um JSON válido.'); }
  }

  async function handler(req, res) {
    try {
      await autenticarDono(req);
      const url = new URL(req.url, 'http://localhost');
      if (req.method === 'GET') {
        const lista = await K.listar(store);
        return enviar(res, 200, { dados: lista });
      }
      if (req.method === 'POST') {
        const corpo = await lerCorpo(req);
        const nome = String((corpo && corpo.nome) || '').trim();
        if (!nome) throw invalido('campo_obrigatorio', 'Informe um nome pra identificar essa chave (ex: "muse-leitura").');
        const escopo = corpo && corpo.escopo ? String(corpo.escopo) : 'read';
        if (!ESCOPOS.includes(escopo)) throw invalido('escopo_invalido', `escopo deve ser um de: ${ESCOPOS.join(', ')}.`);
        const r = await K.criar(store, { nome, escopo, pepper, now: now() });
        return enviar(res, 201, { dados: r });
      }
      if (req.method === 'DELETE') {
        const id = url.searchParams.get('id');
        if (!id) throw invalido('parametro_invalido', 'Informe ?id= da chave a revogar.');
        await K.revogar(store, id, now());
        return enviar(res, 200, { dados: { revogada: true } });
      }
      throw new ApiErro(405, 'metodo_nao_permitido', 'Método não permitido.');
    } catch (e) {
      if (e instanceof ApiErro) return enviarErro(res, e, e.status === 401 ? { 'WWW-Authenticate': 'Bearer' } : {});
      console.error('erro interno (admin chaves):', e && e.message);
      return enviar(res, 500, { erro: { codigo: 'erro_interno', mensagem: 'Erro interno. Tente novamente.' } });
    }
  }
  return handler;
}
module.exports = { criarAdminApp };
