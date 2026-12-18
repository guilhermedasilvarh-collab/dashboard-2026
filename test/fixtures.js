'use strict';
// Dados fictícios no mesmo formato do que o app grava em dashboard2026 / dashboard2026_jogo.
const AGORA = new Date('2026-12-18T15:00:00Z'); // 18/12/2026 11:00 em Manaus
const PEPPER = 'pepper-de-teste-com-mais-de-16-chars';

function docBase() {
  const appData = {
    metas: { title: '🎯 Metas 2026', columns: ['Item', 'PRAZO', 'Progresso', 'STATUS '], rows: [
      { id: 'metas_0', Item: 'Pagar o IPTU', PRAZO: '2026-12-31', Progresso: '100', 'STATUS ': 'CONCLUIDO', zeradoEm: '2026-12-01' },
      { id: 'metas_1', Item: 'Trocar óculos', PRAZO: '2027-01-15', Progresso: '0', 'STATUS ': '' },
    ] },
    series: { title: '📺 Séries', columns: ['Item', 'Tipo', 'Streaming', 'Progresso', 'STATUS ', 'NOTA'], rows: [
      { id: 'series_0', Item: 'Origem 4ª Temporada', Tipo: 'Terror', Streaming: 'Globo Play', Progresso: '25', 'STATUS ': 'ABERTO', NOTA: '' },
      { id: 'series_1', Item: 'Euphoria 3', Tipo: 'Drama', Streaming: 'HBO', Progresso: '100', 'STATUS ': 'CONCLUIDO', NOTA: '9' },
    ] },
    animes: { title: '⛩️ Animes', columns: ['Item', 'Tipo', 'Streaming', 'Progresso', 'STATUS ', 'NOTA'], rows: [
      { id: 'animes_0', Item: 'Frieren', Tipo: 'Aventura', Streaming: 'Crunchyroll', Progresso: '0', 'STATUS ': 'AGUARDANDO', NOTA: '' },
    ] },
    filmes: { title: '🎬 Filmes', columns: ['Item', 'Tipo', 'Streaming', 'Progresso', 'STATUS ', 'NOTA'], rows: [] },
    jogos: {
      title: '🎮 Jogos', columns: ['Item', 'Tipo', 'Console ', 'Progresso', 'STATUS ', 'NOTA'],
      rows: [{ id: 'jogos_0', Item: 'Platina geral', Progresso: '50', 'STATUS ': 'ABERTO', NOTA: '', chefao: { etapas: [{ nome: 'Etapa 1', feito: true }, { nome: 'Etapa 2', feito: false }, { nome: 'Etapa 3', feito: false }, { nome: 'Etapa 4', feito: false }] } }],
    },
    livros: { title: '📚 Livros', columns: ['Item', 'Tipo', 'Progresso', 'STATUS ', 'NOTA'], rows: [
      { id: 'livros_1', Item: 'Akira Vol 5', Tipo: 'Mangá', Progresso: '75', 'STATUS ': 'ABERTO', NOTA: '' },
      { id: 'livros_2', Item: 'Boa Noite Punpun', Tipo: 'Mangá', Progresso: '0', 'STATUS ': '', NOTA: '' },
      { id: 'livros_3', Item: 'Trilogia dos Espinhos', Tipo: 'Drama', Progresso: '0', 'STATUS ': '', NOTA: '' },
    ] },
  };
  const gameState = { v: 1, nome: 'Guilherme', titulo: '', bonusXP: 0, escudos: 1, recorde: 3, log: {
    '2026-12-17': { f: 2, ft: { series: 2 } },
  }, missoes: {}, semanas: {}, trofeus: {} };
  return { appData, gameState };
}
module.exports = { AGORA, PEPPER, docBase };
