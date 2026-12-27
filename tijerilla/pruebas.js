// node tijerilla/pruebas.js
const M = require('./motor.js');
M.DEF.modo = 'uno'; M.DEF.luz = 14; // las pruebas de una sola tijerilla usan luz y claros directos
const as = require('assert');
const cerca = (a, b, tol, m) => as(Math.abs(a - b) <= tol * Math.abs(b), `${m}: ${a} vs ${b}`);
// Propiedades contra el Manual AISC: L3x3x1/4 (A 1.44 in², rx 0.926, rz 0.585, ȳ 0.836)
const s = M.catalogo(.9525).find(x => x.id === '3x1/4');
cerca(s.A / 2 / 6.4516, 1.44, .01, 'A'); cerca(s.rx / 2.54, .926, .02, 'rx'); cerca(s.rz / 2.54, .585, .02, 'rz'); cerca(s.y / 2.54, .836, .02, 'y');
// HSS4x4x1/4 (A 3.37, I 7.80, Z 4.69) y HSS6x4x1/4 (A 4.30, Ix 20.9, Z 8.53)
for (const [id, A, I, Z] of [['H4x4x1/4', 3.37, 7.8, 4.69], ['H6x4x1/4', 4.3, 20.9, 8.53]]) { const h = M.perfiles('H', 'P').find(x => x.id === id); cerca(h.A / 6.4516, A, .01, id); cerca(h.I / 41.623, I, .015, id); cerca(h.Z / 16.387, Z, .015, id); }
// Laminados: el área calculada debe dar el peso nominal; W12x26 (Ix 204, Zx 37.2, ry 1.51) y C8x11.5 (Ix 32.6, ry .625)
for (const f of ['W', 'C']) for (const x of M.perfiles(f, 'P')) cerca(x.A * .785, x.peso, .04, x.id);
{ const w = M.perfiles('W', 'P').find(x => x.id === 'W12x26'), c = M.perfiles('C', 'P').find(x => x.id === 'C8x11.5');
  cerca(w.I / 41.623, 204, .02, 'Ix W'); cerca(w.Z / 16.387, 37.2, .02, 'Zx W'); cerca(w.ry / 2.54, 1.51, .02, 'ry W'); cerca(c.I / 41.623, 32.6, .03, 'Ix C'); as(c.ry / 2.54 <= .626 && c.ry / 2.54 > .58, 'ry C');
  // Manual AISC, W12x26 A992: φMp = 140 kip·ft; con Lb = 14 ft, φMn ≈ 96 kip·ft; φPn con KL = 10 ft ≈ 212 kip (sección esbelta aparte)
  cerca(M.flexion(w, 3515) / 13825.5, 140, .02, 'φMp'); cerca(w.Cw / 268.5, 607, .03, 'Cw'); as(c.Cw / 268.5 <= 16.6 && c.Cw / 268.5 > 12, 'Cw C ' + c.Cw / 268.5); }
// Combinaciones de perfiles: todas deben resolverse, cumplir al optimizar y conservar el equilibrio
const parte = process.argv[2]; // vacío: todas; 'perfiles' o 'general' para correrlas en paralelo
if (parte !== 'general') for (const [famC, famA] of [['L', 'L'], ['H', 'H'], ['W', 'H'], ['W', 'W'], ['W', 'L'], ['H', 'L'], ['L', 'H']]) for (const corr of ['', 'H', 'C', 'W']) for (const tipo of corr ? ['warrenm'] : Object.keys(M.TIPOS)) {
  const sep = corr ? 2.4 : 1.2, o = M.optimizar({ ...M.DEF, famC, famA, corr, sep, tipo, modo: 'rep', Hmax: 110 });
  console.log(famC + famA, corr || '-', tipo, o ? `H${o.d.H} n${o.d.n} ${(o.total / 1e3).toFixed(2)}t (correas ${(o.pesoCorr / 1e3).toFixed(2)} ${o.correa?.sec.nom || ''} ${o.correa ? o.correa.r.toFixed(2) : ''}) ` + o.grupos.map(g => `${g.g} ${g.sec.nom} ${g.r.toFixed(2)} ${g.modo}`).join(' | ') : 'NINGUNA');
  if (!o) continue;
  as(o.barras.filter(m => m.g === 'CI').every(m => m.u * o.h <= 1400 ** 2 / 8 * 1.0001));
  as(o.barras.every(m => m.rev.r <= 1.0001));
}
if (parte === 'perfiles') { console.log('Pruebas de perfiles: pasan'); process.exit(); }
{ const a = M.revCorrea({ ...M.DEF, corr: 'W', corrSec: 'W8x18' }, 3, 175); const wu = 1.2 * (350 * 1.75 + 18 * 1.488) + 1.6 * 1300 * 1.75; cerca(a.Mu / 100, wu * 9 / 8, 1e-6, 'Mu correa'); }
as(M.validar({ ...M.DEF, famC: 'L', famA: 'W' }).length === 1);
const SC = { ...M.DEF, famC: 'L', famA: 'L', corr: '', sep: 1.2, modo: 'rep', H: 100, n: 16, Hmax: 110 };
for (const tipo of Object.keys(M.TIPOS)) {
  const r = M.disenar({ ...SC, tipo }), L = 1400;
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
  const t = Date.now(), o = M.optimizar({ ...SC, tipo }); as(o && o.ok);
  const show = q => console.log(tipo, 'H', q.d.H, 'n', q.d.n, 'ok', q.ok, 'peso', q.peso.toFixed(0), 'wu', (q.wu / 10).toFixed(2), 'Mu', (q.Mu / 1e5).toFixed(1), 'Ru', q.Ru.toFixed(0), 'δ', q.fL.toFixed(2), q.fD.toFixed(2), 'f', q.frec.toFixed(1), q.grupos.map(g => `${g.g}:${g.sec.nom} T${(g.T/1e3).toFixed(1)} C${(g.C/1e3).toFixed(1)} r${g.r.toFixed(2)} ${g.modo} nf${g.nf} ${g.sold || ''}`).join(' | '));
  show(r); show(o); console.log(Date.now() - t, 'ms');
}
let t = Date.now(); console.log(M.comparar({ ...M.DEF, sep: 2.4, modo: 'rep', Hmax: 110 }).map(c => `${c.sep.toFixed(2)}m: ${c.r ? `${c.r.cant}u ${c.r.total.toFixed(0)}kg H${c.r.d.H} n${c.r.d.n}` : '—'}`).join('\n'), Date.now() - t, 'ms');
const l = M.disenar(M.DEF).losa; console.log(l);
as(M.validar({ ...M.DEF, n: 7 }).length === 1 && !M.validar(M.DEF).length);
as(!M.disenar({ ...M.DEF, famC: 'L', famA: 'L', CI: '2x3/16' }).ok);
{ const a = M.disenar({ ...M.DEF, claroA: 5, claroB: 3 }); as(Math.abs(a.s - 4) < 1e-9 && a.cant === 1 && a.luzC === 5); }
for (const [a, b] of [[5.1, 5.1], [5.1, 8.9], [3.7, 5.1], [0, 5.1]]) { // peralte mínimo: cumple, y un centímetro menos no
  const d = { ...M.DEF, claroA: a, claroB: b }, t = Date.now(), m = M.peralteMin(d); console.log('mínimo', a, b, m, Date.now() - t, 'ms');
  as(M.disenar({ ...d, H: m.H }).ok && !M.disenar({ ...d, H: m.H - 1 }).ok); for (const f of ['WH', 'HH', 'LL', 'WW']) { const e = { ...d, famC: f[0], famA: f[1] }; for (let H = M.peralteMin(e).H; H <= 400; H += 7) as(M.disenar({ ...e, H }).ok, `${f} ${a}/${b}: ${H} cm supera el mínimo y no cumple`); }
}
as(M.optimizar({ ...M.DEF, H: 173 }, 1, true).d.H === 173); as(M.peralteMin({ ...M.DEF, corr: 'C', corrSec: 'C3x4.1' }).ajenos.length);
{ // planta 13 × 12: posiciones, claros y suma de cargas
  const d = { ...M.DEF, modo: 'planta', tij: '8,4' }, q = M.disenarPlanta(d);
  as.deepStrictEqual(q.P.lineas.map(l => [l.pos, l.a, l.b]), [[4, 4, 4], [8, 4, 4]]); as(q.P.luz === 13 && q.ok);
  as(M.planta({ ...d, dir: 'ancho' }).luz === 12 && M.planta({ ...d, dir: 'ancho' }).fondo === 13);
  const b = M.disenarPlanta({ ...d, bordes: 'tij' }); as(b.R.length === 4); cerca(b.R.reduce((a, r) => a + 2 * r.RL, 0), 1300 * 13 * 12, 1e-6, 'viva total de la planta');
  cerca(q.R[0].Ru, M.disenar({ ...M.DEF, luz: 13, claroA: 4, claroB: 4 }).Ru, 1e-9, 'misma tijerilla');
  as(M.validar({ ...d, tij: '4,4.1' }).length === 1 && M.validar({ ...d, tij: '14' }).length === 1 && !M.validar(d).length);
  const o = M.optimizarPlanta(d, true); as(o.ok && o.d.H === d.H && o.d.n / +o.d.corrCada === d.n / +d.corrCada);
}
console.log('Todas las pruebas pasan');
