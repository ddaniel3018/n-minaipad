// Motor de cálculo de tijerillas (sin interfaz). Unidades internas: kgf y cm.
// Resistencia: AISC 360 LRFD (D, E, F, H, J). Losa: ACI 318-19, una dirección.
const Motor = (() => {
  const E = 2.039e6, G = 7.84e5, IN = 2.54;
  const ACEROS = {
    A36: { fy: 2531, fu: 4078, nom: 'A36, Fy 36' },
    A572: { fy: 3515, fu: 4570, nom: 'Gr. 50, Fy 50' },
  };
  // Angulares de lados iguales: lado y espesores en pulgadas
  const CAT = [[1.5, ['1/8', '3/16', '1/4']], [2, ['1/8', '3/16', '1/4', '5/16', '3/8']], [2.5, ['3/16', '1/4', '5/16', '3/8', '1/2']],
    [3, ['3/16', '1/4', '5/16', '3/8', '1/2']], [3.5, ['1/4', '5/16', '3/8', '1/2']], [4, ['1/4', '5/16', '3/8', '1/2', '5/8', '3/4']],
    [5, ['5/16', '3/8', '1/2', '5/8', '3/4']], [6, ['3/8', '1/2', '5/8', '3/4', '1']]];
  const frac = s => { const [a, b] = s.split('/'); return b ? a / b : +a; };
  const pul = b => b % 1 ? `${Math.floor(b)}½` : `${b}`;

  // Propiedades de 2 angulares espalda con espalda, separados "gap" (la plancha de nudo).
  // Se calculan con la geometría recta, sin contar los filetes.
  function doble(b, t, gap, id, nom) {
    const A = t * (2 * b - t), y = (b * b + b * t - t * t) / (2 * (2 * b - t));
    const I = (t * (b - y) ** 3 + b * y ** 3 - (b - t) * (y - t) ** 3) / 3;
    const A1 = b * t, A2 = (b - t) * t;
    const Ixy = A1 * (b / 2 - y) * (t / 2 - y) + A2 * (t / 2 - y) * ((b + t) / 2 - y);
    const rz = Math.sqrt((I - Math.abs(Ixy)) / A), rx = Math.sqrt(I / A), dy = y + gap / 2;
    const ry = Math.sqrt(rx * rx + dy * dy), y0 = y - t / 2, r02 = y0 * y0 + rx * rx + ry * ry;
    return { id, nom, b, t, A: 2 * A, y, I: 2 * I, S: 2 * I / (b - y), rx, ry, rz, dy, r02,
      Hf: 1 - y0 * y0 / r02, J: 2 * (2 * b - t) * t ** 3 / 3, peso: 2 * A * 0.785 };
  }
  const memo = {};
  const catalogo = gap => memo[gap] ||= CAT.flatMap(([b, ts]) => ts.map(t =>
    doble(b * IN, frac(t) * IN, gap, `${b}x${t}`, `2L ${pul(b)}×${pul(b)}×${t}"`))).sort((a, b) => a.peso - b.peso);

  // ---------- geometría ----------
  function geometria(tipo, n, L, h) {
    const p = L / n, nodos = [], barras = [];
    for (let i = 0; i <= n; i++) nodos.push([i * p, 0]);
    const nodo = x => nodos.push([x, -h]) - 1;
    const barra = (a, b, g) => {
      const l = Math.hypot(nodos[a][0] - nodos[b][0], nodos[a][1] - nodos[b][1]);
      if (g === 'D') { const xm = (nodos[a][0] + nodos[b][0]) / 2; g = Math.min(xm, L - xm) < L / 4 ? 'DE' : 'DI'; }
      barras.push({ a, b, g, l });
    };
    for (let i = 0; i < n; i++) barra(i, i + 1, 'CS');
    const inf = [];
    if (tipo === 'warren') {
      for (let i = 0; i < n; i++) { const k = nodo((i + .5) * p); inf.push(k); barra(i, k, 'D'); barra(k, i + 1, 'D'); }
    } else if (tipo === 'warrenm') {
      for (let i = 1; i < n; i += 2) { const k = nodo(i * p); inf.push(k); barra(i - 1, k, 'D'); barra(k, i + 1, 'D'); barra(i, k, 'M'); }
    } else {
      for (let i = 1; i < n; i++) inf.push(nodo(i * p));
      const B = i => inf[i - 1];
      for (let i = 0; i < n; i++) i < n / 2 ? barra(i, B(i + 1), 'D') : barra(B(i), i + 1, 'D');
      for (let i = 1; i < n; i++) barra(i, B(i), 'M');
    }
    for (let i = 1; i < inf.length; i++) barra(inf[i - 1], inf[i], 'CI');
    return { nodos, barras, p, n, h };
  }

  // Rigidez directa: fuerza en cada barra por carga unitaria hacia abajo en cada nudo superior.
  function influencia(geo) {
    const { nodos, barras, n } = geo, N = nodos.length * 2;
    const K = Array.from({ length: N }, () => new Float64Array(N + n + 1));
    for (const m of barras) {
      const c = (nodos[m.b][0] - nodos[m.a][0]) / m.l, s = (nodos[m.b][1] - nodos[m.a][1]) / m.l;
      m.c = c; m.s = s;
      const d = [2 * m.a, 2 * m.a + 1, 2 * m.b, 2 * m.b + 1], v = [-c, -s, c, s];
      for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) K[d[i]][d[j]] += v[i] * v[j] / m.l;
    }
    for (let i = 0; i <= n; i++) K[2 * i + 1][N + i] = -1;
    for (const f of [0, 1, 2 * n + 1]) { K.forEach(r => r[f] = 0); K[f].fill(0); K[f][f] = 1; }
    for (let i = 0; i < N; i++) {
      let q = i; for (let r = i + 1; r < N; r++) if (Math.abs(K[r][i]) > Math.abs(K[q][i])) q = r;
      if (Math.abs(K[q][i]) < 1e-10) throw Error('Armadura inestable');
      [K[i], K[q]] = [K[q], K[i]];
      for (let r = i + 1; r < N; r++) { const f = K[r][i] / K[i][i]; if (f) for (let c = i; c < N + n + 1; c++) K[r][c] -= f * K[i][c]; }
    }
    for (let k = N; k < N + n + 1; k++) for (let i = N - 1; i >= 0; i--) {
      let v = K[i][k]; for (let c = i + 1; c < N; c++) v -= K[i][c] * K[c][k]; K[i][k] = v / K[i][i];
    }
    for (const m of barras) m.inf = Array.from({ length: n + 1 }, (_, k) => {
      const u = i => K[i][N + k];
      return ((u(2 * m.b) - u(2 * m.a)) * m.c + (u(2 * m.b + 1) - u(2 * m.a + 1)) * m.s) / m.l;
    });
    // Suma por carga uniforme unitaria (kg/cm) y carga viva parcial más desfavorable
    for (const m of barras) {
      m.u = m.up = m.un = 0;
      m.inf.forEach((v, i) => { const w = v * geo.p * (i % n ? 1 : .5); m.u += w; if (w > 0) m.up += w; else m.un += w; });
    }
    return geo;
  }

  // ---------- resistencias ----------
  function compresion(s, Lx, Ly, fy) {
    const kx = Lx / s.rx, ko = Ly / s.ry, L = Math.max(Lx, Ly), kmax = Math.max(kx, ko);
    let nf = 0; while ((L / (nf + 1)) / s.rz > .75 * kmax && nf < 40) nf++;   // E6.2: separadores
    const a = L / (nf + 1) / s.rz, km = a <= 40 ? ko : Math.hypot(ko, .5 * a); // E6.1
    const Fex = Math.PI ** 2 * E / kx ** 2, Fey = Math.PI ** 2 * E / km ** 2, Fez = G * s.J / (s.A * s.r02);
    const S = Fey + Fez, Fft = S / (2 * s.Hf) * (1 - Math.sqrt(Math.max(0, 1 - 4 * Fey * Fez * s.Hf / S ** 2))); // E4
    const Fe = Math.min(Fex, Fft);
    const Fcr = fy / Fe <= 2.25 ? .658 ** (fy / Fe) * fy : .877 * Fe;            // E3
    const la = s.b / s.t, lr = .45 * Math.sqrt(E / fy);
    let Ae = s.A;
    if (la > lr * Math.sqrt(fy / Fcr)) {                                         // E7
      const Fel = (1.49 * lr / la) ** 2 * fy, q = Math.sqrt(Fel / Fcr), be = Math.min(s.b, s.b * (1 - .22 * q) * q);
      Ae -= 4 * (s.b - be) * s.t;
    }
    return { P: .9 * Fcr * Ae, esb: Math.max(kx, km), nf, Fex };
  }
  function flexion(s, fy) { // F9/F10 conservador: Mn ≤ My en la punta del ala vertical
    const la = s.b / s.t, r = Math.sqrt(fy / E);
    let f = 1; if (la > .91 / r) f = .71 / (la * r) ** 2; else if (la > .54 / r) f = Math.min(1, 2.43 - 1.72 * la * r);
    return .9 * f * fy * s.S;
  }
  const traccion = (s, ac, U) => Math.min(.9 * ac.fy * s.A, .75 * ac.fu * U * s.A); // D2
  const h1 = (r, m) => r >= .2 ? r + 8 / 9 * m : r / 2 + m;
  function cordonSup(s, N, w, p, Ly, ac) {
    const c = compresion(s, p, Ly, ac.fy), Mn = flexion(s, ac.fy), Pe = c.Fex * s.A;
    if (N >= Pe) return { r: 99, ...c, M: 0, Mn };
    const M = w * p * p / 10 / (1 - N / Pe);
    return { r: h1(N / c.P, M / Mn), ...c, M, Mn };
  }

  const NOM = { CS: 'Cordón superior', CI: 'Cordón inferior', DE: 'Diagonales extremas', DI: 'Diagonales centrales', M: 'Montantes' };
  const TIPOS = { warrenm: 'W + montantes', warren: 'Warren', pratt: 'Pratt' };
  const DEF = { largo: 13, ancho: 12, luz: 14, sep: 1.2, tipo: 'warrenm', H: 100, n: 16, viva: 1300, losa: 10, muerta: 100, deck: 10,
    acero: 'A572', gap: .95, arr: 4, defL: 360, defT: 240, fc: 210, Hmax: 110, CS: '', CI: '', DE: '', DI: '', M: '' };

  function validar(d) {
    const lim = { largo: [2, 60, 'Largo del paño'], ancho: [1, 60, 'Ancho del paño'], luz: [3, 30, 'Luz de la tijerilla'], sep: [.4, 3, 'Separación'],
      H: [25, 250, 'Peralte'], n: [4, 40, 'Número de paneles'], viva: [0, 5000, 'Carga viva'], losa: [5, 30, 'Espesor de losa'],
      muerta: [0, 2000, 'Carga muerta adicional'], deck: [0, 100, 'Peso de la lámina'], gap: [.6, 2.5, 'Espesor de plancha'], arr: [0, 20, 'Líneas de arriostre'],
      defL: [100, 1000, 'Límite de deflexión viva'], defT: [100, 1000, 'Límite de deflexión total'], fc: [175, 500, "f'c"], Hmax: [30, 250, 'Peralte máximo'] };
    const e = [];
    for (const k in lim) if (!Number.isFinite(d[k]) || d[k] < lim[k][0] || d[k] > lim[k][1]) e.push(`${lim[k][2]}: debe estar entre ${lim[k][0]} y ${lim[k][1]}.`);
    if (d.n % 2) e.push('Número de paneles: debe ser par.');
    if (!Number.isInteger(d.arr)) e.push('Líneas de arriostre: debe ser un número entero.');
    return e;
  }

  function disenar(d) {
    const ac = ACEROS[d.acero], cat = catalogo(d.gap), L = d.luz * 100, claros = Math.max(1, Math.ceil(d.ancho / d.sep - 1e-9)), s = d.ancho / claros;
    const por = id => cat.find(x => x.id === id), arr = L / (d.arr + 1);
    let sec = { CS: por('3x3/8'), CI: por('3x3/8'), DE: por('2x1/4'), DI: por('2x1/4'), M: por('2x1/4') }, propio = 30, R;
    const geos = {};
    const evaluar = () => {
      const h = Math.round((d.H - sec.CS.y - sec.CI.y) * 100) / 100;
      const geo = geos[h] ||= influencia(geometria(d.tipo, d.n, L, h)), p = geo.p;
      const qD = 2400 * d.losa / 100 + d.deck + d.muerta, wD = (qD * s + propio) / 100, wL = d.viva * s / 100;
      const wu = Math.max(1.4 * wD, 1.2 * wD + 1.6 * wL);
      const wc = (1.2 * ((2400 * d.losa / 100 + d.deck) * s + propio) + 1.6 * 100 * s) / 100; // etapa de vaciado, 100 kg/m² de construcción
      const Ru = wu * L / 2, barras = geo.barras.map(m => ({ ...m,
        D: m.u * wD, Lmax: m.up * wL, Lmin: m.un * wL,
        T: Math.max(0, 1.4 * wD * m.u, 1.2 * wD * m.u + 1.6 * wL * m.up), C: Math.max(0, -1.4 * wD * m.u, -(1.2 * wD * m.u + 1.6 * wL * m.un)) }));
      const Ncs = Math.max(...barras.filter(m => m.g === 'CS').map(m => m.C));
      for (const m of barras) {
        if (m.g[0] === 'D') { const v = .25 * Ru / Math.abs(m.s); if (m.T > m.C) m.T = Math.max(m.T, v); else m.C = Math.max(m.C, v); } // mínimo 25 % de la reacción
        if (m.g === 'M') m.C += .02 * Ncs; // fuerza de arriostre del cordón
      }
      return { h, geo, p, s, claros, qD, wD, wL, wu, wc, Ru, barras, arr };
    };
    const revisar = (r, m, x) => {
      const o = { T: m.T, C: m.C, r: 0, nf: 0, esb: 0, modo: '' };
      const pon = (q, modo) => { if (q > o.r) { o.r = q; o.modo = modo; } };
      if (m.g === 'CS') {
        const f = cordonSup(x, m.C, r.wu, r.p, r.p, ac), c = cordonSup(x, -m.u * r.wc, r.wc, r.p, Math.max(r.p, arr), ac);
        pon(f.r, 'Flexocompresión en servicio'); pon(c.r, 'Flexocompresión durante el vaciado');
        o.phi = f.P; o.M = f.M; o.phiM = f.Mn; o.nf = Math.max(f.nf, Math.ceil(r.p / (Math.max(r.p, arr) / (c.nf + 1)) - 1 - 1e-9)); o.esb = Math.max(f.esb, c.esb);
        pon(o.esb / 200, 'Esbeltez');
      } else {
        const t = traccion(x, ac, m.g === 'CI' ? 1 : .8);
        if (m.T > 0) { pon(m.T / t, 'Tracción'); o.phi = t; }
        const e = m.g === 'CI' ? Math.max(m.l / x.rx, arr / x.ry) : Math.max(m.l / x.rx, m.l / x.ry);
        o.esb = e; pon(e / 240, 'Esbeltez');
        o.nf = Math.max(0, Math.ceil(m.l / (300 * x.rz) - 1), m.l > 100 ? 1 : 0);
        if (m.C > 0) { const c = compresion(x, m.l, m.l, ac.fy); if (m.C / c.P >= m.T / t) o.phi = c.P; pon(m.C / c.P, 'Compresión'); o.nf = Math.max(o.nf, c.nf); o.esb = Math.max(e, c.esb); pon(c.esb / 200, 'Esbeltez'); }
      }
      return o;
    };
    const flecha = r => { const k = d.n / 2; let D = 0, V = 0; for (const m of r.barras) { const f = m.inf[k] * m.l / (sec[m.g].A * E); D += m.D * f; V += m.u * r.wL * f; } return [D, V]; };
    const extra = { CS: 0, CI: 0 };
    let faltan;
    for (let it = 0; it < 40; it++) {
      R = evaluar(); faltan = [];
      const prev = Object.values(sec).map(x => x.id).join();
      for (const g of Object.keys(NOM)) {
        const ms = R.barras.filter(m => m.g === g); if (!ms.length) continue;
        if (d[g]) { sec[g] = por(d[g]); continue; }
        const cand = cat.filter(x => x.A >= (extra[g] || 0) && (g[0] !== 'C' || (x.b > 5 && x.t > .47)));
        const ok = cand.find(x => ms.every(m => revisar(R, m, x).r <= 1));
        if (!ok) faltan.push(g);
        sec[g] = ok || cat[cat.length - 1];
      }
      const [D, V] = flecha(R), cumple = V <= L / d.defL && D + V <= L / d.defT;
      const armz = R.barras.reduce((a, m) => a + sec[m.g].peso * m.l / 100, 0) * 1.1, pp = armz / d.luz;
      const quieto = prev === Object.values(sec).map(x => x.id).join() && Math.abs(pp - propio) < .5;
      propio = it > 12 ? Math.max(propio, pp) : pp;
      if (!quieto) continue;
      if (cumple) break;
      const g = ['CS', 'CI'].filter(k => !d[k] && sec[k].A < cat[cat.length - 1].A).sort((a, b) => sec[a].A - sec[b].A)[0];
      if (!g) break;
      extra[g] = Math.min(...cat.map(x => x.A).filter(A => A > sec[g].A + 1e-6));
    }
    R = evaluar();
    R.barras.forEach(m => m.rev = revisar(R, m, sec[m.g]));
    const [fD, fL] = flecha(R);
    const peso = R.barras.reduce((a, m) => a + sec[m.g].peso * m.l / 100, 0) * 1.1;
    const grupos = Object.keys(NOM).map(g => {
      const ms = R.barras.filter(m => m.g === g); if (!ms.length) return null;
      const c = ms.reduce((a, m) => m.rev.r > a.rev.r ? m : a), x = sec[g];
      return { g, nom: NOM[g], sec: x, cant: ms.length, largo: ms.reduce((a, m) => a + m.l, 0) / 100, T: Math.max(...ms.map(m => m.T)), C: Math.max(...ms.map(m => m.C)),
        r: c.rev.r, modo: c.rev.modo, esb: Math.max(...ms.map(m => m.rev.esb)), nf: Math.max(...ms.map(m => m.rev.nf)),
        sold: g[0] === 'C' ? null : soldadura(x, Math.max(...ms.map(m => Math.max(m.T, m.C))), d.gap, ac) };
    }).filter(Boolean);
    const losa = revLosa(d, R.s);
    const n0 = .18 * Math.sqrt(981 / Math.max(fD, 1e-6));
    const res = { ...R, d, sec, grupos, fD, fL, limL: L / d.defL, limT: L / d.defT, peso, propio: peso / d.luz, cant: R.claros + 1, losa, frec: n0,
      Mu: R.wu * L * L / 8, sinSeccion: faltan };

    res.RD = R.wD * L / 2; res.RL = R.wL * L / 2; res.total = peso * res.cant; res.kgm2 = res.total / (d.largo * d.ancho);
    const ang = Math.min(...R.barras.filter(m => m.g[0] === 'D').map(m => Math.asin(Math.abs(m.s)) * 180 / Math.PI)), angM = Math.max(...R.barras.filter(m => m.g[0] === 'D').map(m => Math.asin(Math.abs(m.s)) * 180 / Math.PI));
    res.ang = [ang, angM];
    const j = (nom, val, lim, ref, uni, inv) => ({ nom, val, lim, ref, uni, ok: inv ? val >= lim : val <= lim * 1.0001, inv });
    res.checks = [
      ...grupos.map(g => j(`${g.nom}: demanda/capacidad`, g.r, 1, `${g.modo}`, '')),
      j('Deflexión por carga viva', fL, res.limL, `Luz/${d.defL}`, 'cm'), j('Deflexión total', fD + fL, res.limT, `Luz/${d.defT}`, 'cm'),
      j('Relación luz/peralte', L / d.H, 24, 'Práctica SJI', ''),
      j('Losa: flexión, As requerida', losa.As, losa.Asmax, 'ACI 318-19, sección controlada por tracción', 'cm²/m'), j('Losa: cortante Vu/φVc', losa.rv, 1, 'ACI 318-19, 22.5', ''),
    ];
    res.ok = res.checks.every(c => c.ok);
    return res;
  }

  function soldadura(x, N, tg, ac) { // filete E70, J2; plancha de nudo A36
    const i16 = IN / 16, t = x.t, min = t <= .25 * IN + .001 ? 2 : t <= .5 * IN + .001 ? 3 : t <= .75 * IN + .001 ? 4 : 5;
    const max = t < .25 * IN - .001 ? Math.round(t / i16) : Math.round(t / i16) - 1, w = Math.max(min, Math.min(max, 5));
    const cap = .75 * .6 * Math.min(4921 * .707 * w * i16, ac.fu * t, ACEROS.A36.fu * tg / 2); // kg/cm por cordón
    const tot = Math.max(N / 2 / cap, 10 * x.y); // por angular; ≥10x̄ para garantizar U = 0.80
    const r = v => Math.ceil(Math.max(v, 4 * w * i16, 4) * 2) / 2;
    return { w, talon: r(tot * (1 - x.y / x.b)), punta: r(tot * x.y / x.b) };
  }

  function revLosa(d, s) {
    const S = s * 100, h = d.losa, b = 100, dd = h - 3, fy = 4200;
    const w = (1.2 * (2400 * h / 100 + d.deck + d.muerta) + 1.6 * d.viva) / 100, Mu = w * S * S / 10, Vu = 1.15 * w * S / 2; // kg/cm por metro de ancho
    const k = 1 - 2 * Mu / (.9 * .85 * d.fc * b * dd * dd), As0 = k > 0 ? .85 * d.fc * b * dd / fy * (1 - Math.sqrt(k)) : 99;
    const As = Math.max(As0, .0018 * b * h), b1 = d.fc <= 280 ? .85 : Math.max(.65, .85 - .05 * (d.fc - 280) / 70);
    const Vc = .75 * Math.min(2.12 * Math.cbrt(As / (b * dd)), 1.33) * Math.sqrt(d.fc) * b * dd;
    return { Mu, Vu, As, Asmin: .0018 * b * h, Asmax: .85 * b1 * d.fc / fy * .003 / (.003 + fy / 2.04e6 + .003) * b * dd, rv: Vu / Vc, dd };
  }

  // Busca peralte y número de paneles de menor peso con todo cumpliendo
  function optimizar(d, sep = d.sep) {
    let best = null; const L = d.luz * 100;
    const libre = { ...d, sep, CS: '', CI: '', DE: '', DI: '', M: '' };
    const Hs = new Set([d.Hmax]); for (let H = Math.ceil(Math.max(25, L / 24) / 5) * 5; H <= d.Hmax; H += 5) Hs.add(H);
    for (const H of Hs) for (let n = 4; n <= 40; n += 2) {
      const p = L / n; if (p < 45 || p > 200) continue;
      const a = Math.atan(H / (d.tipo === 'warren' ? p / 2 : p)) * 180 / Math.PI; if (a < 35 || a > 65) continue;
      const r = disenar({ ...libre, H, n });
      if (r.ok && (!best || r.peso < best.peso - .01)) best = r;
    }
    return best;
  }
  function comparar(d) {
    const out = [], vistos = new Set();
    for (const s of [.8, 1, 1.2, 1.5, 1.75, 2, 2.4]) {
      const k = Math.ceil(d.ancho / s - 1e-9); if (vistos.has(k) || d.ancho / k < .4) continue; vistos.add(k);
      const r = optimizar(d, d.ancho / k); out.push({ sep: d.ancho / k, r });
    }
    return out;
  }
  return { DEF, ACEROS, TIPOS, NOM, catalogo, disenar, optimizar, comparar, validar, compresion };
})();
if (typeof module !== 'undefined') module.exports = Motor;
