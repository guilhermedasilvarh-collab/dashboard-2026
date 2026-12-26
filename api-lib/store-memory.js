'use strict';
// Armazenamento em memória: usado nos testes e como referência da interface do store.
// O documento do usuário aqui é { appData, gameState } — os dois nós que o app sincroniza
// na nuvem (dashboard2026 e dashboard2026_jogo) — tratados como uma unidade só para a API.
const { clone } = require('./util');
class MemoryStore {
  constructor(doc) { this.doc = clone(doc); this.keys = new Map(); this.idem = new Map(); this.audit = []; this.seq = 0; this.tarefas = new Map(); }
  async listTarefas() { return [...this.tarefas.values()].map(clone); }
  async getTarefa(id) { return clone(this.tarefas.get(id)) || null; }
  async setTarefa(id, t) { this.tarefas.set(id, clone(t)); }
  async removeTarefa(id) { this.tarefas.delete(id); }
  async transactGame(fn) { const g = clone(this.doc.gameState); const out = fn(g); this.doc.gameState = g; return out; }
  async getUserDoc() { return clone(this.doc); }
  // fn(doc) recebe um clone de { appData, gameState }, mutando-o à vontade (ou reatribuindo
  // doc.appData/doc.gameState), e devolve { result }. O doc inteiro é regravado depois.
  async transactUserDoc(fn) {
    const doc = clone(this.doc);
    const r = await fn(doc);
    this.doc = doc;
    return r.result;
  }
  async findKeyByHash(hash) { for (const k of this.keys.values()) if (k.hash === hash) return clone(k); return null; }
  async createKey(rec) { const id = `k${++this.seq}`; this.keys.set(id, { ...clone(rec), id }); return id; }
  async listKeys() { return [...this.keys.values()].map(clone); }
  async getKey(id) { return clone(this.keys.get(id)) || null; }
  async updateKey(id, patch) { Object.assign(this.keys.get(id), clone(patch)); }
  async getIdem(id) { return clone(this.idem.get(id)) || null; }
  async putIdem(id, rec) { this.idem.set(id, clone(rec)); }
  async addAudit(rec) { this.audit.push(clone(rec)); }
}
module.exports = { MemoryStore };
