'use strict';
// Datas da API. Manaus fica em UTC-4 o ano todo (sem horário de verão).
const TZ = 'America/Manaus';
const OFFSET_MS = -4 * 3600 * 1000;

function hoje(now = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}
function isoManaus(now = new Date()) {
  return new Date(now.getTime() + OFFSET_MS).toISOString().slice(0, 19) + '-04:00';
}
function dataValida(s) {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const [a, m, d] = s.split('-').map(Number);
  const dt = new Date(Date.UTC(a, m - 1, d));
  return dt.getUTCFullYear() === a && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}
function addDias(s, n) {
  const [a, m, d] = s.split('-').map(Number);
  return new Date(Date.UTC(a, m - 1, d + n)).toISOString().slice(0, 10);
}
function diaDaSemana(s) { // 0 = segunda ... 6 = domingo
  const [a, m, d] = s.split('-').map(Number);
  return (new Date(Date.UTC(a, m - 1, d)).getUTCDay() + 6) % 7;
}
function inicioDaSemana(s) { return addDias(s, -diaDaSemana(s)); }
module.exports = { TZ, hoje, isoManaus, dataValida, addDias, diaDaSemana, inicioDaSemana };
