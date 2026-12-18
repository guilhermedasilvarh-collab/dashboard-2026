'use strict';
// Regras do jogo da Órbita, portadas do index.html (cliente) para rodar no servidor.
// Tudo aqui é puro: recebe { appData, gameState } (clonados pelo chamador) e devolve o
// resultado, sem depender de DOM, localStorage ou variáveis globais — só assim dá pra
// aplicar as MESMAS regras de XP/missões/troféus dentro de uma transação do banco.
//
// appData: as 6 "abas" (metas, series, animes, filmes, jogos, livros), no mesmo formato
// que o app grava em dashboard2026.
// gameState: ofensiva, missões, escudos, troféus — mesmo formato de dashboard2026_jogo.
const D = require('./dates');

const TAB_ORDER = ['metas', 'series', 'animes', 'filmes', 'jogos', 'livros'];
const WORLDS = {
  metas: { name: 'Metas', xp: 80 },
  series: { name: 'Séries', xp: 40 },
  animes: { name: 'Animes', xp: 40 },
  filmes: { name: 'Filmes', xp: 25 },
  jogos: { name: 'Jogos', xp: 60 },
  livros: { name: 'Livros', xp: 60 },
};
const playerCost = (n) => 200 * n + 100;
const worldCost = (n) => 80 * n + 40;
const XP_FASE = 15, XP_NOTA = 10, XP_GOLPE = 50, XP_CHEFAO = 300, XP_BAU = 30, XP_SEMANA = 100;
const STATUS_PUBLICOS = ['NOVO', 'NA FILA', 'EM JOGO', 'ZERADO'];

function defaultGame() {
  return { v: 1, nome: 'Guilherme', titulo: '', bonusXP: 0, escudos: 0, recorde: 0, log: {}, missoes: {}, semanas: {}, trofeus: {} };
}

// ---------- mundos / colunas ----------
function orderedTabKeys(appData) {
  const isTab = (k) => appData[k] && Array.isArray(appData[k].columns);
  const known = TAB_ORDER.filter(isTab);
  const extra = Object.keys(appData).filter((k) => !TAB_ORDER.includes(k) && isTab(k));
  return known.concat(extra);
}
function worldInfo(appData, key) {
  if (WORLDS[key]) return WORLDS[key];
  const t = String((appData[key] && appData[key].title) || key);
  const parts = t.trim().split(' ');
  return { name: parts.slice(1).join(' ') || parts[0] || key, xp: 40 };
}
function cols(appData, key) {
  const c = (appData[key] && appData[key].columns) || [];
  return {
    status: c.find((x) => x.toUpperCase().includes('STATUS')),
    prog: c.find((x) => x.toUpperCase().includes('PROGRESSO')),
    nota: c.find((x) => x.toUpperCase().trim() === 'NOTA'),
    item: c.find((x) => x.toUpperCase().trim() === 'ITEM') || c[0],
  };
}
function normStatus(v) {
  let s = v === undefined || v === null ? '' : String(v).trim().toUpperCase();
  if (s === 'CONCLUÍDO' || s === 'REALIZADO') s = 'CONCLUIDO';
  if (s === 'STAND BY') s = 'AGUARDANDO';
  return s;
}
// status interno do app -> rótulo público da API (pedido assim pelo dono do app)
function statusPublico(norm) {
  if (norm === 'CONCLUIDO') return 'ZERADO';
  if (norm === 'ABERTO') return 'EM JOGO';
  if (norm === 'AGUARDANDO') return 'NA FILA';
  return 'NOVO';
}
function statusInterno(pub) {
  const m = { ZERADO: 'CONCLUIDO', 'EM JOGO': 'ABERTO', 'NA FILA': 'AGUARDANDO', NOVO: '' };
  return Object.prototype.hasOwnProperty.call(m, pub) ? m[pub] : undefined;
}
function findRow(appData, key, id) {
  return ((appData[key] && appData[key].rows) || []).find((r) => r && String(r.id) === String(id));
}
function isDone(appData, key, row) {
  const c = cols(appData, key);
  return !!c.status && normStatus(row[c.status]) === 'CONCLUIDO';
}
function isBoss(row) { return !!(row && row.chefao && Array.isArray(row.chefao.etapas) && row.chefao.etapas.length); }
function bossDone(row) { return row.chefao.etapas.filter((e) => e && e.feito).length; }
function rowPhase(appData, key, row) {
  if (isDone(appData, key, row)) return 4;
  const c = cols(appData, key);
  if (!c.prog) return 0;
  const p = parseInt(row[c.prog], 10) || 0;
  return Math.max(0, Math.min(4, Math.floor(p / 25)));
}
function rowNota(appData, key, row) {
  const c = cols(appData, key);
  if (!c.nota) return NaN;
  const v = parseFloat(String(row[c.nota] === undefined ? '' : row[c.nota]).replace(',', '.'));
  return Number.isNaN(v) ? NaN : v;
}
function rowXP(appData, key, row) {
  if (!row) return 0;
  if (isBoss(row)) {
    const d = bossDone(row), t = row.chefao.etapas.length;
    return d * XP_GOLPE + (d === t ? XP_CHEFAO : 0);
  }
  let xp = rowPhase(appData, key, row) * XP_FASE;
  if (isDone(appData, key, row)) {
    xp += worldInfo(appData, key).xp;
    if (!Number.isNaN(rowNota(appData, key, row))) xp += XP_NOTA;
  }
  return xp;
}
function worldXP(appData, key) { return ((appData[key] && appData[key].rows) || []).reduce((s, r) => s + rowXP(appData, key, r), 0); }
function totalXP(appData, gameState) { return orderedTabKeys(appData).reduce((s, k) => s + worldXP(appData, k), 0) + ((gameState && gameState.bonusXP) || 0); }
function levelInfo(xp, cost) {
  let lv = 1, rest = Math.max(0, xp);
  while (rest >= cost(lv) && lv < 999) { rest -= cost(lv); lv++; }
  return { lv, cur: rest, need: cost(lv), pct: Math.round((100 * rest) / cost(lv)) };
}
function snapshot(appData, gameState) { const xp = totalXP(appData, gameState); return { xp, lv: levelInfo(xp, playerCost).lv }; }

// ---------- ofensiva (streak) / log diário ----------
function logEvent(gameState, type, key, hojeStr) {
  gameState.log = gameState.log || {};
  const l = gameState.log[hojeStr] || (gameState.log[hojeStr] = {});
  l[type] = (l[type] || 0) + 1;
  if (key) {
    const k = type + 't';
    l[k] = l[k] || {};
    l[k][key] = (l[k][key] || 0) + 1;
  }
}
function isActive(gameState, s) { const l = (gameState.log || {})[s]; return !!(l && (l.f || l.z || l.n || l.q)); }
function covered(gameState, s) { const l = (gameState.log || {})[s]; return isActive(gameState, s) || !!(l && l.escudo); }
function streak(gameState, hojeStr) {
  let d = hojeStr;
  if (!covered(gameState, d)) d = D.addDias(d, -1);
  let n = 0;
  while (covered(gameState, d) && n < 3650) { n++; d = D.addDias(d, -1); }
  return n;
}
function applyShields(gameState, hojeStr) {
  const y = D.addDias(hojeStr, -1), yy = D.addDias(y, -1);
  if (!covered(gameState, y) && covered(gameState, yy) && (gameState.escudos || 0) > 0) {
    gameState.log[y] = gameState.log[y] || {};
    gameState.log[y].escudo = true;
    gameState.escudos--;
    return true;
  }
  return false;
}
function updateRecord(gameState, hojeStr) { gameState.recorde = Math.max(gameState.recorde || 0, streak(gameState, hojeStr)); }

// ---------- missões do dia ----------
function hashStr(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
function seeded(seed) { let x = seed || 1; return () => { x ^= x << 13; x ^= x >>> 17; x ^= x << 5; return (x >>> 0) / 4294967296; }; }
function anyRow(appData, pred) { return orderedTabKeys(appData).some((k) => ((appData[k].rows) || []).some((r) => r && pred(k, r))); }
function missionDefs(appData) {
  const defs = {
    fase1: { text: 'Avance uma fase em qualquer mundo', xp: 15, goal: 1, prog: (l) => l.f || 0, grp: 'a', ok: true },
    fase3: { text: 'Avance 3 fases hoje', xp: 25, goal: 3, prog: (l) => l.f || 0, grp: 'b', ok: true },
    zerar: { text: 'Zere um item', xp: 25, goal: 1, prog: (l) => l.z || 0, grp: 'b', ok: anyRow(appData, (k, r) => !isDone(appData, k, r) && !!cols(appData, k).status) },
    nota: { text: 'Dê nota a algo que você zerou', xp: 10, goal: 1, prog: (l) => l.n || 0, grp: 'c', ok: anyRow(appData, (k, r) => isDone(appData, k, r) && !!cols(appData, k).nota && Number.isNaN(rowNota(appData, k, r))) },
    fila: { text: 'Comece algo da sua fila', xp: 10, goal: 1, prog: (l) => l.q || 0, grp: 'c', ok: anyRow(appData, (k, r) => !!cols(appData, k).status && normStatus(r[cols(appData, k).status]) === 'AGUARDANDO') },
  };
  orderedTabKeys(appData).forEach((k) => {
    defs['mundo_' + k] = {
      text: 'Avance uma fase em ' + worldInfo(appData, k).name, xp: 15, goal: 1, grp: 'a',
      prog: (l) => (l.ft && l.ft[k]) || 0,
      ok: !!cols(appData, k).prog && (appData[k].rows || []).some((r) => r && !isDone(appData, k, r) && !isBoss(r)),
    };
  });
  return defs;
}
function todaysMissions(appData, gameState, hojeStr) {
  const defs = missionDefs(appData);
  let m = gameState.missoes || {};
  if (m.dia !== hojeStr || !Array.isArray(m.ids) || !m.ids.length) {
    const rnd = seeded(hashStr(hojeStr));
    const ok = Object.keys(defs).filter((id) => defs[id].ok);
    const pick = (grp) => { const c = ok.filter((id) => defs[id].grp === grp); return c.length ? c[Math.floor(rnd() * c.length)] : null; };
    const ids = [pick('a'), pick('b'), pick('c')].filter(Boolean);
    const rest = ok.filter((id) => !ids.includes(id));
    while (ids.length < 3 && rest.length) ids.push(rest.splice(Math.floor(rnd() * rest.length), 1)[0]);
    m = { dia: hojeStr, ids, feitas: {}, bau: false };
    gameState.missoes = m;
  }
  const l = (gameState.log || {})[hojeStr] || {};
  return m.ids.filter((id) => defs[id]).map((id) => {
    const d = defs[id];
    return { id, texto: d.text, xp: d.xp, meta: d.goal, atual: Math.min(d.goal, d.prog(l)), concluida: !!(m.feitas && m.feitas[id]) };
  });
}
function checkMissions(appData, gameState, hojeStr) {
  const list = todaysMissions(appData, gameState, hojeStr);
  const m = gameState.missoes;
  m.feitas = m.feitas || {};
  const concluidas = [];
  list.forEach((x) => {
    if (!x.concluida && x.atual >= x.meta) {
      m.feitas[x.id] = true;
      gameState.bonusXP = (gameState.bonusXP || 0) + x.xp;
      concluidas.push({ id: x.id, texto: x.texto, xp: x.xp });
    }
  });
  let bauAberto = false;
  if (!m.bau && list.length && list.every((x) => m.feitas[x.id])) {
    m.bau = true;
    gameState.bonusXP += XP_BAU;
    bauAberto = true;
  }
  return { missoes_concluidas: concluidas, bau_aberto: bauAberto };
}

// ---------- desafio da semana ----------
const WEEKLY = [
  { id: 'mundos', text: 'Zere 2 itens de mundos diferentes', goal: 2, prog: (days) => { const s = new Set(); days.forEach((l) => Object.keys(l.zt || {}).forEach((k) => s.add(k))); return s.size; } },
  { id: 'fases', text: 'Avance 10 fases na semana', goal: 10, prog: (days) => days.reduce((s, l) => s + (l.f || 0), 0) },
  { id: 'notas', text: 'Dê nota a 3 itens zerados', goal: 3, prog: (days) => days.reduce((s, l) => s + (l.n || 0), 0) },
];
function weekly(gameState, hojeStr) {
  const ws = D.inicioDaSemana(hojeStr);
  const def = WEEKLY[hashStr(ws) % WEEKLY.length];
  const days = [...Array(7)].map((_, i) => (gameState.log || {})[D.addDias(ws, i)] || {});
  return { inicio: ws, fim: D.addDias(ws, 6), id: def.id, texto: def.text, meta: def.goal, atual: Math.min(def.goal, def.prog(days)), concluido: !!(gameState.semanas || {})[ws] };
}
function checkWeekly(gameState, hojeStr) {
  const w = weekly(gameState, hojeStr);
  if (!w.concluido && w.atual >= w.meta) {
    gameState.semanas = gameState.semanas || {};
    gameState.semanas[w.inicio] = true;
    gameState.bonusXP = (gameState.bonusXP || 0) + XP_SEMANA;
    gameState.escudos = Math.min(2, (gameState.escudos || 0) + 1);
    return { concluido_agora: true, xp: XP_SEMANA, escudo_ganho: true };
  }
  return { concluido_agora: false };
}

// ---------- troféus ----------
function stats(appData) {
  const s = { done: {}, total: 0, notas: 0, lend: 0, bosses: 0 };
  orderedTabKeys(appData).forEach((k) => {
    let c = 0;
    (appData[k].rows || []).forEach((r) => {
      if (!r || !isDone(appData, k, r)) return;
      c++; s.total++;
      const n = rowNota(appData, k, r);
      if (!Number.isNaN(n)) { s.notas++; if (n >= 10) s.lend++; }
      if (isBoss(r)) s.bosses++;
    });
    s.done[k] = c;
  });
  return s;
}
function trophyDefs(appData, gameState, hojeStr) {
  return [
    { id: 'fogo', name: 'Fogo aceso', title: 'Imparável', tiers: [7, 30, 100], unit: 'dias seguidos', desc: 'Mantenha a ofensiva: 7, 30 e 100 dias seguidos.', val: () => Math.max(gameState.recorde || 0, streak(gameState, hojeStr)) },
    { id: 'series', name: 'Maratonista', world: 'series', tiers: [5, 15, 30], unit: 'séries zeradas', desc: 'Zere séries: 5, 15 e 30 temporadas.' },
    { id: 'animes', name: 'Otaku', world: 'animes', tiers: [5, 15, 30], unit: 'animes zerados', desc: 'Zere animes: 5, 15 e 30.' },
    { id: 'filmes', name: 'Cinéfilo', world: 'filmes', tiers: [5, 15, 30], unit: 'filmes zerados', desc: 'Zere filmes: 5, 15 e 30.' },
    { id: 'jogos', name: 'Zerador', world: 'jogos', tiers: [3, 10, 25], unit: 'jogos zerados', desc: 'Zere jogos: 3, 10 e 25.' },
    { id: 'livros', name: 'Rato de biblioteca', world: 'livros', tiers: [3, 10, 25], unit: 'livros zerados', desc: 'Zere livros: 3, 10 e 25.' },
    { id: 'metas', name: 'Decidido', world: 'metas', tiers: [5, 15, 24], unit: 'metas batidas', desc: 'Bata metas do ano: 5, 15 e 24.' },
    { id: 'critico', name: 'Crítico', tiers: [10, 50, 100], unit: 'notas dadas', desc: 'Dê nota aos itens que você zerou: 10, 50 e 100.', val: (s) => s.notas },
    { id: 'lenda', name: 'Lenda', tiers: [1, 5, 10], unit: 'cards lendários', desc: 'Junte cards lendários (nota 10): 1, 5 e 10.', val: (s) => s.lend },
    { id: 'chefoes', name: 'Caçador de chefões', tiers: [1, 3, 10], unit: 'chefões derrotados', desc: 'Derrote metas-chefão: 1, 3 e 10.', val: (s) => s.bosses },
    { id: 'colecao', name: 'Colecionador', tiers: [25, 75, 150], unit: 'itens zerados', desc: 'Zere itens em qualquer mundo: 25, 75 e 150.', val: (s) => s.total },
    { id: 'nivel', name: 'Veterano', tiers: [5, 10, 20], unit: 'níveis', desc: 'Suba de nível: 5, 10 e 20.', val: () => levelInfo(totalXP(appData, gameState), playerCost).lv },
  ];
}
function trophyList(appData, gameState, hojeStr) { return trophyDefs(appData, gameState, hojeStr).filter((t) => !t.world || appData[t.world]); }
function trophyState(t, s) {
  const v = t.world ? (s.done[t.world] || 0) : t.val(s);
  const tier = v >= t.tiers[2] ? 3 : v >= t.tiers[1] ? 2 : v >= t.tiers[0] ? 1 : 0;
  return { v, tier, next: t.tiers[Math.min(tier, 2)] };
}
function checkTrophies(appData, gameState, hojeStr) {
  const s = stats(appData);
  gameState.trofeus = gameState.trofeus || {};
  const desbloqueados = [];
  trophyList(appData, gameState, hojeStr).forEach((t) => {
    const st = trophyState(t, s);
    const prev = gameState.trofeus[t.id] || 0;
    if (st.tier > prev) {
      gameState.trofeus[t.id] = st.tier;
      desbloqueados.push({ id: t.id, nome: t.name, tier: st.tier });
    }
  });
  return desbloqueados;
}
function unlockedTitles(appData, gameState, hojeStr) {
  const s = stats(appData);
  const titles = ['Novato'];
  trophyList(appData, gameState, hojeStr).forEach((t) => { if (trophyState(t, s).tier > 0) titles.push(t.title || t.name); });
  return titles;
}
function currentTitle(appData, gameState, hojeStr) {
  const titles = unlockedTitles(appData, gameState, hojeStr);
  return titles.includes(gameState.titulo) ? gameState.titulo : titles[titles.length > 1 ? 1 : 0];
}

// ---------- efeitos de toda escrita (equivalente ao commit() do cliente) ----------
function touch(row, now) { row.tocadoEm = D.isoManaus(now); }
function aplicarEfeitos(appData, gameState, hojeStr, before, zerou, now) {
  applyShields(gameState, hojeStr);
  const missoesR = checkMissions(appData, gameState, hojeStr);
  const semanaR = checkWeekly(gameState, hojeStr);
  updateRecord(gameState, hojeStr);
  const trofeusR = checkTrophies(appData, gameState, hojeStr);
  const after = snapshot(appData, gameState);
  return {
    xp_ganho: after.xp - before.xp,
    nivel_anterior: before.lv,
    nivel_atual: after.lv,
    subiu_de_nivel: after.lv > before.lv,
    zerou: zerou ? { mundo: zerou.k, item_id: String(zerou.id) } : null,
    missoes_concluidas: missoesR.missoes_concluidas,
    bau_diario_aberto: missoesR.bau_aberto,
    bau_diario_xp: missoesR.bau_aberto ? XP_BAU : 0,
    desafio_semana_concluido: semanaR.concluido_agora,
    desafio_semana_xp: semanaR.concluido_agora ? semanaR.xp : 0,
    escudo_ganho_na_semana: !!semanaR.escudo_ganho,
    trofeus_desbloqueados: trofeusR,
    streak_atual: streak(gameState, hojeStr),
  };
}

// ---------- escrita ----------
function avancarFase(appData, gameState, key, id, hojeStr, now) {
  const row = findRow(appData, key, id);
  if (!row) return null;
  if (isBoss(row)) return { erro: 'item_e_chefao' };
  const old = rowPhase(appData, key, row);
  if (old >= 4) return { erro: 'fase_maxima' };
  return changePhase(appData, gameState, key, id, old + 1, hojeStr, now);
}
function changePhase(appData, gameState, key, id, newPhRaw, hojeStr, now) {
  const row = findRow(appData, key, id);
  if (!row) return null;
  const c = cols(appData, key);
  const old = rowPhase(appData, key, row);
  const newPh = Math.max(0, Math.min(4, Math.round(newPhRaw)));
  if (newPh === old) return { sem_mudanca: true };
  const before = snapshot(appData, gameState);
  const wasDone = isDone(appData, key, row);
  if (c.prog) row[c.prog] = String(newPh * 25);
  let zerou = null;
  if (c.status) {
    const st = normStatus(row[c.status]);
    if (newPh === 4) row[c.status] = 'CONCLUIDO';
    else if (newPh > 0) {
      if (st === 'AGUARDANDO') logEvent(gameState, 'q', key, hojeStr);
      row[c.status] = 'ABERTO';
    } else if (wasDone) row[c.status] = '';
  }
  for (let i = old; i < newPh; i++) logEvent(gameState, 'f', key, hojeStr);
  if (newPh === 4 && !wasDone) {
    row.zeradoEm = hojeStr;
    logEvent(gameState, 'z', key, hojeStr);
    zerou = { k: key, id };
  }
  touch(row, now);
  return { ganhos: aplicarEfeitos(appData, gameState, hojeStr, before, zerou, now) };
}
function setStatusRow(appData, gameState, key, id, valorPublico, hojeStr, now) {
  const row = findRow(appData, key, id);
  const c = cols(appData, key);
  if (!row) return null;
  if (!c.status) return { erro: 'mundo_sem_status' };
  const value = statusInterno(valorPublico);
  if (value === undefined) return { erro: 'status_invalido' };
  const old = normStatus(row[c.status]), nv = normStatus(value);
  if (old === nv) return { sem_mudanca: true };
  const before = snapshot(appData, gameState);
  const wasDone = old === 'CONCLUIDO', nowDone = nv === 'CONCLUIDO';
  row[c.status] = value;
  let zerou = null;
  if (nowDone && !wasDone) {
    if (c.prog) {
      const oldPh = Math.min(4, Math.floor((parseInt(row[c.prog], 10) || 0) / 25));
      for (let i = oldPh; i < 4; i++) logEvent(gameState, 'f', key, hojeStr);
      row[c.prog] = '100';
    }
    row.zeradoEm = hojeStr;
    logEvent(gameState, 'z', key, hojeStr);
    zerou = { k: key, id };
  }
  if (wasDone && !nowDone && c.prog && (parseInt(row[c.prog], 10) || 0) >= 100) row[c.prog] = '75';
  if (old === 'AGUARDANDO' && nv === 'ABERTO') logEvent(gameState, 'q', key, hojeStr);
  touch(row, now);
  return { ganhos: aplicarEfeitos(appData, gameState, hojeStr, before, zerou, now) };
}
function setNotaRow(appData, gameState, key, id, valor, hojeStr, now) {
  const row = findRow(appData, key, id);
  const c = cols(appData, key);
  if (!row) return null;
  if (!c.nota) return { erro: 'mundo_sem_nota' };
  const clean = String(valor).replace(/[^0-9.,]/g, '').replace(',', '.').trim();
  if (String(row[c.nota] === undefined ? '' : row[c.nota]) === clean) return { sem_mudanca: true };
  const before = snapshot(appData, gameState);
  const had = !Number.isNaN(rowNota(appData, key, row));
  row[c.nota] = clean;
  if (isDone(appData, key, row) && !had && clean !== '') logEvent(gameState, 'n', key, hojeStr);
  touch(row, now);
  return { ganhos: aplicarEfeitos(appData, gameState, hojeStr, before, null, now) };
}
function syncBossStatus(row, c, gameState, key, hojeStr) {
  const d = bossDone(row), t = row.chefao.etapas.length;
  const wasDone = !!c.status && normStatus(row[c.status]) === 'CONCLUIDO';
  if (c.prog) row[c.prog] = String(Math.round((100 * d) / t));
  if (!c.status) return null;
  if (d === t) {
    if (!wasDone) { row[c.status] = 'CONCLUIDO'; row.zeradoEm = hojeStr; logEvent(gameState, 'z', key, hojeStr); return { k: key, id: row.id }; }
  } else {
    row[c.status] = d > 0 ? 'ABERTO' : wasDone ? '' : row[c.status];
  }
  return null;
}
// Define (ou redefine) a meta-chefão do item: total de etapas e quantas já foram concluídas.
// Simplificação da UI (que também deixa nomear cada etapa) — aqui só a contagem importa.
function definirChefao(appData, gameState, key, id, etapasTotal, etapasConcluidas, hojeStr, now) {
  const row = findRow(appData, key, id);
  if (!row) return null;
  const c = cols(appData, key);
  const before = snapshot(appData, gameState);
  const total = Math.max(2, Math.min(8, Math.round(etapasTotal)));
  const feitas = Math.max(0, Math.min(total, Math.round(etapasConcluidas)));
  row.chefao = { etapas: Array.from({ length: total }, (_, i) => ({ nome: `Etapa ${i + 1}`, feito: i < feitas })) };
  const zerou = syncBossStatus(row, c, gameState, key, hojeStr);
  touch(row, now);
  return { ganhos: aplicarEfeitos(appData, gameState, hojeStr, before, zerou, now) };
}
// Remove um item do mundo. Não mexe em XP/missões/troféus (o XP é calculado a partir dos
// dados atuais, então ele só deixa de contar porque a linha some — igual ao botão excluir
// do app, que também não chama o commit()).
function excluirItem(appData, key, id) {
  const tab = appData[key];
  if (!tab) return false;
  const antes = (tab.rows || []).length;
  tab.rows = (tab.rows || []).filter((r) => !(r && String(r.id) === String(id)));
  return tab.rows.length < antes;
}
function moverOrdem(appData, key, id, novoIndiceRaw) {
  const tab = appData[key];
  const rows = (tab && tab.rows) || [];
  const idx = rows.findIndex((r) => r && String(r.id) === String(id));
  if (idx < 0) return false;
  const n = Math.max(0, Math.min(rows.length - 1, Math.round(novoIndiceRaw)));
  if (n !== idx) {
    const [row] = rows.splice(idx, 1);
    rows.splice(n, 0, row);
    tab.rows = rows;
  }
  return true;
}
function gerarIdItem(now) { return `id_${now.getTime()}_${Math.random().toString(36).slice(2, 8)}`; }
// corpo: { mundo, nome, fase, status, nota, campos: {<coluna original>: valor} }
function criarItem(appData, gameState, key, corpo, hojeStr, now) {
  const tab = appData[key];
  if (!tab || !Array.isArray(tab.columns)) return null;
  const c = cols(appData, key);
  const before = snapshot(appData, gameState);
  const row = { id: gerarIdItem(now) };
  tab.columns.forEach((col) => { row[col] = ''; });
  if (c.item) row[c.item] = corpo.nome || '';
  if (c.status && corpo.status !== undefined) {
    const interno = statusInterno(corpo.status);
    if (interno === undefined) return { erro: 'status_invalido' };
    row[c.status] = interno;
  }
  if (c.prog && corpo.fase !== undefined) row[c.prog] = String(Math.max(0, Math.min(4, Math.round(corpo.fase))) * 25);
  if (c.nota && corpo.nota !== undefined) row[c.nota] = String(corpo.nota);
  Object.keys(corpo.campos || {}).forEach((nomeCol) => {
    const achada = tab.columns.find((col) => col.trim().toLowerCase() === nomeCol.trim().toLowerCase());
    if (achada) row[achada] = corpo.campos[nomeCol];
  });
  if (c.status && normStatus(row[c.status]) === 'CONCLUIDO') {
    if (c.prog) row[c.prog] = '100';
    row.zeradoEm = hojeStr;
    logEvent(gameState, 'z', key, hojeStr);
  }
  touch(row, now);
  tab.rows = tab.rows || [];
  tab.rows.push(row);
  return { row, ganhos: aplicarEfeitos(appData, gameState, hojeStr, before, null, now) };
}

// ---------- shape das respostas da API ----------
function itemParaApi(appData, key, row) {
  const c = cols(appData, key);
  const campos = {};
  (appData[key].columns || []).forEach((col) => {
    if (col === c.item || col === c.status || col === c.prog || col === c.nota) return;
    campos[col.trim().toLowerCase()] = row[col] === undefined || row[col] === '' ? null : row[col];
  });
  const rows = appData[key].rows || [];
  const ordem = rows.findIndex((r) => r && String(r.id) === String(row.id));
  const notaVal = rowNota(appData, key, row);
  return {
    id: String(row.id),
    mundo: key,
    nome: (c.item && row[c.item]) || '',
    fase: rowPhase(appData, key, row),
    status: statusPublico(normStatus(c.status ? row[c.status] : '')),
    nota: Number.isNaN(notaVal) ? null : notaVal,
    ordem: ordem < 0 ? null : ordem,
    chefao: isBoss(row) ? { etapas_total: row.chefao.etapas.length, etapas_concluidas: bossDone(row) } : null,
    campos,
    zerado_em: row.zeradoEm || null,
    atualizado_em: row.tocadoEm || null,
  };
}
function jogadorApi(appData, gameState, hojeStr) {
  const snap = snapshot(appData, gameState);
  const lvInfo = levelInfo(snap.xp, playerCost);
  return {
    nome: gameState.nome || 'Jogador',
    titulo: currentTitle(appData, gameState, hojeStr),
    nivel: lvInfo.lv,
    xp_total: snap.xp,
    xp_nivel_atual: lvInfo.cur,
    xp_para_proximo_nivel: lvInfo.need,
    progresso_nivel_pct: lvInfo.pct,
    streak_dias: streak(gameState, hojeStr),
    recorde_streak_dias: gameState.recorde || 0,
    escudos: gameState.escudos || 0,
  };
}
function mundoApi(appData, key) {
  const w = worldInfo(appData, key);
  const rows = (appData[key] && appData[key].rows) || [];
  const lvInfo = levelInfo(worldXP(appData, key), worldCost);
  return {
    chave: key,
    nome: w.name,
    nivel: lvInfo.lv,
    xp: worldXP(appData, key),
    zerados: rows.filter((r) => isDone(appData, key, r)).length,
    total: rows.length,
  };
}
function trofeuApi(appData, gameState, hojeStr, t) {
  const s = stats(appData);
  const st = trophyState(t, s);
  return {
    id: t.id, nome: t.name, titulo: t.title || null, unidade: t.unit, descricao: t.desc,
    tier: st.tier, tier_nome: ['BLOQUEADO', 'BRONZE', 'PRATA', 'OURO'][st.tier],
    valor_atual: st.v, proxima_meta: st.tier >= 3 ? null : st.next, metas: t.tiers,
  };
}
function resumoApi(appData, gameState, hojeStr) {
  const jogador = jogadorApi(appData, gameState, hojeStr);
  const missoes = todaysMissions(appData, gameState, hojeStr);
  const sem = weekly(gameState, hojeStr);
  const itensEmJogo = [];
  orderedTabKeys(appData).forEach((k) => {
    const c = cols(appData, k);
    (appData[k].rows || []).forEach((r) => {
      if (r && !isDone(appData, k, r) && c.status && normStatus(r[c.status]) === 'ABERTO') itensEmJogo.push(itemParaApi(appData, k, r));
    });
  });
  const prazos = [];
  if (appData.metas) {
    const c = cols(appData, 'metas');
    const prazoCol = (appData.metas.columns || []).find((col) => col.toUpperCase().trim() === 'PRAZO');
    (appData.metas.rows || []).forEach((r) => {
      if (!r || isDone(appData, 'metas', r)) return;
      const prazo = prazoCol ? r[prazoCol] : null;
      if (prazo) prazos.push({ item_id: String(r.id), nome: (c.item && r[c.item]) || '', prazo });
    });
  }
  prazos.sort((a, b) => (a.prazo < b.prazo ? -1 : a.prazo > b.prazo ? 1 : 0));
  return {
    jogador,
    missoes_hoje: missoes,
    bau_diario_aberto: !!(gameState.missoes && gameState.missoes.bau),
    desafio_semana: sem,
    itens_em_jogo: itensEmJogo,
    proximos_prazos: prazos.slice(0, 10),
  };
}

module.exports = {
  TAB_ORDER, WORLDS, XP_FASE, XP_NOTA, XP_GOLPE, XP_CHEFAO, XP_BAU, XP_SEMANA, STATUS_PUBLICOS,
  playerCost, worldCost, defaultGame,
  orderedTabKeys, cols, normStatus, statusPublico, statusInterno, findRow, isDone, isBoss, bossDone,
  rowPhase, rowNota, rowXP, worldXP, totalXP, levelInfo, snapshot,
  streak, applyShields, todaysMissions, weekly, stats, trophyList, trophyState, currentTitle,
  avancarFase, changePhase, setStatusRow, setNotaRow, definirChefao, moverOrdem, criarItem, excluirItem, gerarIdItem,
  itemParaApi, jogadorApi, mundoApi, trofeuApi, resumoApi,
};
