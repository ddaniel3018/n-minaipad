// node tijerilla/pruebas.js
const M = require('./motor.js'), as = require('assert');
const cerca = (a, b, tol, m) => as(Math.abs(a - b) <= tol * Math.abs(b), `${m}: ${a} vs ${b}`);
// Propiedades contra el Manual AISC: L3x3x1/4 (A 1.44 in², rx 0.926, rz 0.585, ȳ 0.836)
const s = M.catalogo(.9525).find(x => x.id === '3x1/4');
cerca(s.A / 2 / 6.4516, 1.44, .01, 'A'); cerca(s.rx / 2.54, .926, .02, 'rx'); cerca(s.rz / 2.54, .585, .02, 'rz'); cerca(s.y / 2.54, .836, .02, 'y');
for (const tipo of Object.keys(M.TIPOS)) {
  const r = M.disenar({ ...M.DEF, tipo }), L = 1400;
  // Equilibrio: cortante en el primer panel y momento al centro (método de las secciones)
  const x0 = r.barras.find(m => m.g[0] === 'D' && m.a === 0);
  cerca(x0.u * Math.abs(x0.s), L / 2 - r.p / 2, 1e-6, tipo + ' cortante');
  const ci = Math.max(...r.barras.filter(m => m.g === 'CI').map(m => m.u)), cs = Math.min(...r.barras.filter(m => m.g === 'CS').map(m => m.u));
  as(ci * r.h <= L * L / 8 * 1.0001 && ci * r.h > L * L / 8 * .95, tipo + ' momento CI ' + ci * r.h);
  as(-cs * r.h <= L * L / 8 * 1.0001 && -cs * r.h > L * L / 8 * .95, tipo + ' momento CS');
  // Equilibrio de todos los nudos bajo carga uniforme
  const f = r.geo.nodos.map(() => [0, 0]);
  r.barras.forEach(m => { f[m.a][0] += m.u * m.c; f[m.a][1] += m.u * m.s; f[m.b][0] -= m.u * m.c; f[m.b][1] -= m.u * m.s; });
  f.forEach(([x, y], i) => { const n = r.geo.n, ex = i > n ? 0 : i % n ? r.p : r.p / 2 - L / 2; as(Math.abs(x) < 1e-6 && Math.abs(y - ex) < 1e-6, `${tipo} nudo ${i}`); });
  // Flecha mayor que la de una viga equivalente (deformación por cortante de la celosía)
  const I = 1 / (1 / r.sec.CS.A + 1 / r.sec.CI.A) * r.h ** 2, v = 5 * r.wL * L ** 4 / (384 * 2.039e6 * I);
  as(r.fL > .95 * v && r.fL < 1.6 * v, `${tipo} flecha ${r.fL} vs ${v}`);
  as(r.barras.every(m => m.up + m.un - m.u < 1e-6));
  const t = Date.now(), o = M.optimizar({ ...M.DEF, tipo }); as(o && o.ok);
  const show = q => console.log(tipo, 'H', q.d.H, 'n', q.d.n, 'ok', q.ok, 'peso', q.peso.toFixed(0), 'wu', (q.wu / 10).toFixed(2), 'Mu', (q.Mu / 1e5).toFixed(1), 'Ru', q.Ru.toFixed(0), 'δ', q.fL.toFixed(2), q.fD.toFixed(2), 'f', q.frec.toFixed(1), q.grupos.map(g => `${g.g}:${g.sec.nom} T${(g.T/1e3).toFixed(1)} C${(g.C/1e3).toFixed(1)} r${g.r.toFixed(2)} ${g.modo} nf${g.nf} ${g.sold ? `w${g.sold.w} ${g.sold.talon}/${g.sold.punta}` : ''}`).join(' | '));
  show(r); show(o); console.log(Date.now() - t, 'ms');
}
let t = Date.now(); console.log(M.comparar(M.DEF).map(c => `${c.sep.toFixed(2)}m: ${c.r ? `${c.r.cant}u ${c.r.total.toFixed(0)}kg H${c.r.d.H} n${c.r.d.n}` : '—'}`).join('\n'), Date.now() - t, 'ms');
const l = M.disenar(M.DEF).losa; console.log(l);
as(M.validar({ ...M.DEF, n: 7 }).length === 1 && !M.validar(M.DEF).length);
as(!M.disenar({ ...M.DEF, CI: '2x3/16' }).ok);
console.log('Todas las pruebas pasan');
