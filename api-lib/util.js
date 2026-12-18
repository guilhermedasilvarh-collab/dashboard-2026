'use strict';
const crypto = require('crypto');
const clone = (o) => (o === undefined ? undefined : JSON.parse(JSON.stringify(o)));
function setPath(obj, path, value) {
  let cur = obj;
  for (let i = 0; i < path.length - 1; i++) {
    if (cur[path[i]] == null || typeof cur[path[i]] !== 'object') cur[path[i]] = {};
    cur = cur[path[i]];
  }
  cur[path[path.length - 1]] = clone(value);
}
function aplicarUpdates(doc, updates) { const d = clone(doc); for (const [p, v] of updates) setPath(d, p, v); return d; }
const sha256 = (s) => crypto.createHash('sha256').update(s).digest('hex');
function estavel(o) { // JSON com chaves ordenadas, para comparar corpos de requisições
  if (Array.isArray(o)) return `[${o.map(estavel).join(',')}]`;
  if (o && typeof o === 'object') return `{${Object.keys(o).sort().map((k) => JSON.stringify(k) + ':' + estavel(o[k])).join(',')}}`;
  return JSON.stringify(o === undefined ? null : o);
}
module.exports = { clone, setPath, aplicarUpdates, sha256, estavel };
