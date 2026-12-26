// Cópia de orbita/regras.js do repositório kanban-atividades: as regras de XP precisam ser as mesmas.
/* Regras puras da ponte com a Órbita (sem DOM), testáveis no Node.
   As fórmulas de XP e nível são as mesmas do index.html da Órbita. */
(function (root) {
  "use strict";

  var XP_PRIORIDADE = { baixa: 10, media: 15, alta: 25 };
  var XP_DIA_COMPLETO = 30;
  var MIN_PARA_BAU = 3;
  var XP_MUNDO = { metas: 80, series: 40, animes: 40, filmes: 25, jogos: 60, livros: 60 };

  function list(v) { return !v ? [] : Array.isArray(v) ? v : Object.keys(v).map(function (k) { return v[k]; }); }

  function cols(tab) {
    var c = list(tab && tab.columns);
    function find(fn) { return c.filter(fn)[0]; }
    return {
      status: find(function (x) { return x.toUpperCase().indexOf("STATUS") >= 0; }),
      prog: find(function (x) { return x.toUpperCase().indexOf("PROGRESSO") >= 0; }),
      nota: find(function (x) { return x.toUpperCase().trim() === "NOTA"; }),
      item: find(function (x) { return x.toUpperCase().trim() === "ITEM"; }) || c[0]
    };
  }
  function normStatus(v) {
    var s = v === undefined || v === null ? "" : String(v).trim().toUpperCase();
    if (s === "CONCLUÍDO" || s === "REALIZADO") s = "CONCLUIDO";
    if (s === "STAND BY") s = "AGUARDANDO";
    return s;
  }
  function rowXP(key, tab, row) {
    if (!row) return 0;
    var c = cols(tab);
    var etapas = list(row.chefao && row.chefao.etapas);
    if (etapas.length) {
      var d = etapas.filter(function (e) { return e && e.feito; }).length;
      return d * 50 + (d === etapas.length ? 300 : 0);
    }
    var done = !!c.status && normStatus(row[c.status]) === "CONCLUIDO";
    var fase = done ? 4 : c.prog ? Math.max(0, Math.min(4, Math.floor((parseInt(row[c.prog], 10) || 0) / 25))) : 0;
    var xp = fase * 15;
    if (done) {
      xp += XP_MUNDO[key] || 40;
      var n = c.nota ? parseFloat(String(row[c.nota] === undefined ? "" : row[c.nota]).replace(",", ".")) : NaN;
      if (!isNaN(n)) xp += 10;
    }
    return xp;
  }
  function totalXP(appData, game) {
    var soma = Object.keys(appData || {}).reduce(function (s, key) {
      var tab = appData[key];
      if (!tab || !tab.columns) return s;
      return s + list(tab.rows).reduce(function (a, r) { return a + rowXP(key, tab, r); }, 0);
    }, 0);
    return soma + ((game && game.bonusXP) || 0);
  }
  function levelInfo(xp) {
    var lv = 1, rest = Math.max(0, xp);
    while (rest >= 200 * lv + 100 && lv < 999) { rest -= 200 * lv + 100; lv++; }
    return { lv: lv, cur: rest, need: 200 * lv + 100, pct: Math.round(100 * rest / (200 * lv + 100)) };
  }
  function addDays(s, n) {
    var p = s.split("-").map(Number);
    var d = new Date(p[0], p[1] - 1, p[2] + n);
    return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
  }
  function streak(game, hoje) {
    function covered(d) { var l = ((game && game.log) || {})[d]; return !!(l && (l.f || l.z || l.n || l.q || l.escudo)); }
    var d = covered(hoje) ? hoje : addDays(hoje, -1), n = 0;
    while (covered(d) && n < 3650) { n++; d = addDays(d, -1); }
    return n;
  }

  /* Aplica operações pendentes no estado do jogo. Cada prêmio tem um id, então
     repetir a mesma operação (ou fazê-la em dois aparelhos) não soma duas vezes. */
  function aplicar(game, ops) {
    game.kanban = game.kanban || {};
    var premios = game.kanban.premios = game.kanban.premios || {};
    ops.forEach(function (op) {
      var atual = premios[op.id];
      if (op.tipo === "dar" && !atual) {
        premios[op.id] = { xp: op.xp, dia: op.dia };
        game.bonusXP = (game.bonusXP || 0) + op.xp;
      } else if (op.tipo === "tirar" && atual) {
        game.bonusXP = Math.max(0, (game.bonusXP || 0) - atual.xp);
        delete premios[op.id];
      }
    });
    return game;
  }

  /* Compara as atividades com o que já foi visto: o que acabou de ser concluído
     dá XP, o que voltou para "a fazer" devolve. Excluir não tira XP. */
  function diferencas(tasks, vistos, hoje) {
    var ops = [], novos = {};
    var porDia = {}, reabertos = {};
    tasks.forEach(function (t) {
      var d = porDia[t.date] = porDia[t.date] || { total: 0, feitas: 0 };
      d.total++;
      if (t.column === "feito") {
        d.feitas++;
        novos[t.id] = true;
        if (!vistos[t.id]) ops.push({ tipo: "dar", id: t.id, xp: XP_PRIORIDADE[t.priority] || XP_PRIORIDADE.media, dia: hoje });
      } else if (vistos[t.id]) {
        ops.push({ tipo: "tirar", id: t.id });
        reabertos[t.date] = true;
      }
    });
    Object.keys(porDia).forEach(function (dia) {
      var d = porDia[dia], id = "bau-" + dia, completo = d.total >= MIN_PARA_BAU && d.feitas === d.total;
      if (completo) {
        novos[id] = true;
        if (!vistos[id]) ops.push({ tipo: "dar", id: id, xp: XP_DIA_COMPLETO, dia: hoje, bau: true });
      } else if (vistos[id]) {
        // Atividade nova não tira o baú já aberto; só reabrir uma concluída tira.
        if (reabertos[dia]) ops.push({ tipo: "tirar", id: id });
        else novos[id] = true;
      }
    });
    Object.keys(vistos).forEach(function (id) {
      if (id.indexOf("bau-") === 0 && !porDia[id.slice(4)]) novos[id] = true;
      var existe = tasks.some(function (t) { return t.id === id; });
      if (!existe && id.indexOf("bau-") !== 0) novos[id] = true;
    });
    return { ops: ops, vistos: novos };
  }

  /* ---- Sincronização das atividades (app <-> nuvem <-> IA) ---- */
  function limpa(t) {
    if (!t || typeof t.id !== "string" || typeof t.title !== "string" || typeof t.date !== "string") return null;
    return {
      id: t.id, title: t.title, desc: typeof t.desc === "string" ? t.desc : "",
      priority: XP_PRIORIDADE[t.priority] ? t.priority : "media",
      column: t.column === "fazendo" || t.column === "feito" ? t.column : "pendente",
      date: t.date, createdAt: Number(t.createdAt) || 0
    };
  }
  function igual(a, b) { return JSON.stringify(a || null) === JSON.stringify(b || null); }

  /* Mescla de três vias. base = último estado confirmado pela nuvem.
     O que mudou aqui desde a base vence e é enviado; o resto segue a nuvem. */
  function mesclar(local, remoto, base) {
    var l = {}, r = {}, ids = {}, tasks = [], enviar = {}, confirmados = {}, mudou = false;
    local.forEach(function (t) { var c = limpa(t); if (c) l[c.id] = c; });
    list(remoto).forEach(function (t) { var c = limpa(t); if (c) r[c.id] = c; });
    [l, r, base].forEach(function (m) { Object.keys(m).forEach(function (id) { ids[id] = true; }); });
    Object.keys(ids).forEach(function (id) {
      var daqui = !igual(l[id], base[id]);
      var fim = daqui ? l[id] : r[id];
      if (fim) tasks.push(fim);
      if (!igual(fim, r[id])) enviar[id] = fim || null;
      else if (fim) confirmados[id] = fim;
      if (!igual(fim, l[id])) mudou = true;
    });
    return { tasks: tasks, enviar: enviar, confirmados: confirmados, mudou: mudou };
  }

  var api = {
    limpa: limpa, mesclar: mesclar,
    XP_PRIORIDADE: XP_PRIORIDADE, XP_DIA_COMPLETO: XP_DIA_COMPLETO, list: list, cols: cols,
    normStatus: normStatus, totalXP: totalXP, levelInfo: levelInfo, streak: streak,
    aplicar: aplicar, diferencas: diferencas
  };
  if (typeof module !== "undefined") module.exports = api;
  else root.Regras = api;
})(this);
