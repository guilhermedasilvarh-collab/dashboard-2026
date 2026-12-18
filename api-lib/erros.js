'use strict';
class ApiErro extends Error {
  constructor(status, codigo, mensagem) { super(mensagem); this.status = status; this.codigo = codigo; }
}
const naoAutenticado = (m = 'Chave de API ausente ou inválida.') => new ApiErro(401, 'nao_autenticado', m);
const semEscopo = (m = 'A chave não tem o escopo necessário para esta operação.') => new ApiErro(403, 'escopo_insuficiente', m);
const naoEncontrado = (m = 'Recurso não encontrado.') => new ApiErro(404, 'nao_encontrado', m);
const invalido = (codigo, m) => new ApiErro(422, codigo, m);
module.exports = { ApiErro, naoAutenticado, semEscopo, naoEncontrado, invalido };
