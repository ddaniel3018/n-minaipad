// Motor de cálculo de tijerillas (sin interfaz). Unidades internas: kgf y cm.
// Resistencia: AISC 360 LRFD (D, E, F, H, J). Losa: ACI 318-19, una dirección.
const Motor = (() => {
  const E = 2.039e6, G = 7.84e5, IN = 2.54;
  const ACEROS = {
    A36: { fy: 2531, fu: 4078, nom: 'A36, Fy 36' },
    A572: { fy: 3515, fu: 4570, nom: 'Gr. 50, Fy 50' },
  };
  const TUBOS = { A500B: { fy: 3234, fu: 4078, nom: 'A500 B, Fy 46' }, A500C: { fy: 3515, fu: 4359, nom: 'A500 C, Fy 50' } };
  const A992 = { fy: 3515, fu: 4570, nom: 'A992, Fy 50' };
  const FAM = { L: 'Angular doble', H: 'Tubo estructural', W: 'Perfil W' };
  const CORR = { '': 'Sin correas', H: 'Tubo estructural', C: 'Canal C', W: 'Perfil W' };
  const acero = (d, x) => x.fam === 'H' ? TUBOS[d.aceroT] : x.fam === 'W' ? A992 : x.fam === 'C' ? ACEROS.A36 : ACEROS[d.acero];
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
    return { fam: 'L', id, nom, b, t, B: 2 * b + gap, prof: b, rmin: rz, A: 2 * A, y, I: 2 * I, S: 2 * I / (b - y), rx, ry, rz, dy, r02,
      Hf: 1 - y0 * y0 / r02, J: 2 * (2 * b - t) * t ** 3 / 3, peso: 2 * A * 0.785 };
  }
  const memo = {};
  const catalogo = gap => memo[gap] ||= CAT.flatMap(([b, ts]) => ts.map(t =>
    doble(b * IN, frac(t) * IN, gap, `${b}x${t}`, `2L ${pul(b)}×${pul(b)}×${t}"`))).sort((a, b) => a.peso - b.peso);

  // Tubo A500: espesor de diseño 0.93 del nominal, radio exterior 2t. H = lado vertical.
  function tubo(H, B, t) {
    const tn = frac(t), h = H * IN, b = B * IN, e = .93 * tn * IN;
    const rec = (b, h, r) => { const c = r * r * (1 - Math.PI / 4), y = h / 2 - .2234 * r;
      return { A: b * h - 4 * c, I: b * h ** 3 / 12 - 4 * (.00755 * r ** 4 + c * y * y), Z: b * h * h / 4 - 4 * c * y }; };
    const X = rec(b, h, 2 * e), x = rec(b - 2 * e, h - 2 * e, e), Y = rec(h, b, 2 * e), y = rec(h - 2 * e, b - 2 * e, e);
    const A = X.A - x.A, I = X.I - x.I, rx = Math.sqrt(I / A), ry = Math.sqrt((Y.I - y.I) / A);
    return { fam: 'H', id: `H${H}x${B}x${t}`, nom: `HSS ${pul(H)}×${pul(B)}×${t}"`, b, t: e, B: b, prof: h, y: h / 2, A, I, S: I / (h / 2), Z: X.Z - x.Z, rx, ry, rmin: Math.min(rx, ry),
      la: (Math.max(b, h) - 3 * e) / e, Av: 2 * (h - 3 * e) * e, peso: A * .785 / .93 };
  }
  const HSS = [[[1.5, 1.5], ['1/8', '3/16']], [[2, 2], ['1/8', '3/16', '1/4']], [[2.5, 2.5], ['1/8', '3/16', '1/4', '5/16']], [[3, 3], ['1/8', '3/16', '1/4', '5/16', '3/8']],
    [[3.5, 3.5], ['3/16', '1/4', '5/16', '3/8']], [[4, 4], ['3/16', '1/4', '5/16', '3/8', '1/2']], [[5, 5], ['3/16', '1/4', '5/16', '3/8', '1/2']], [[6, 6], ['1/4', '5/16', '3/8', '1/2', '5/8']], [[8, 8], ['5/16', '3/8', '1/2', '5/8']],
    [[3, 2], ['1/8', '3/16', '1/4']], [[4, 2], ['3/16', '1/4', '5/16']], [[4, 3], ['3/16', '1/4', '5/16', '3/8']], [[5, 3], ['3/16', '1/4', '5/16', '3/8', '1/2']], [[6, 3], ['1/4', '5/16', '3/8', '1/2']], [[6, 4], ['1/4', '5/16', '3/8', '1/2']], [[8, 4], ['5/16', '3/8', '1/2']]]
    .flatMap(([[h, b], ts]) => ts.map(t => tubo(h, b, t))).filter(x => x.la <= 1.12 * Math.sqrt(E / 3515)).sort((a, b) => a.peso - b.peso); // solo compactos
  // Tubos altos solo para correas: ala compacta y alma compacta en flexión
  const ALTOS = [[8, 4, '1/4'], [8, 4, '3/16'], [10, 4, '1/4'], [10, 4, '5/16'], [10, 4, '3/8'], [12, 4, '1/4'], [12, 4, '5/16'], [12, 4, '3/8'], [12, 6, '3/8']].map(a => tubo(...a))
    .filter(x => (x.B - 3 * x.t) / x.t <= 27 && x.la <= 1.1 * Math.sqrt(5 * E / 3515));
  // Perfiles laminados: d, bf, tw, tf en pulgadas (Manual AISC). Se calculan sin filetes de laminación.
  function laminado(fam, nom, d, bf, tw, tf) {
    [d, bf, tw, tf] = [d, bf, tw, tf].map(v => v * IN);
    const hw = d - 2 * tf, A = 2 * bf * tf + hw * tw, I = (bf * d ** 3 - (bf - tw) * hw ** 3) / 12, ho = d - tf, S = I / (d / 2), J = (2 * bf * tf ** 3 + hw * tw ** 3) / 3;
    let Iy, Cw;
    if (fam === 'W') { Iy = (2 * tf * bf ** 3 + hw * tw ** 3) / 12; Cw = Iy * ho * ho / 4; }
    else {
      const xb = (bf * bf * tf + hw * tw * tw / 2) / A; Iy = 2 * (tf * bf ** 3 / 12 + bf * tf * (bf / 2 - xb) ** 2) + hw * tw ** 3 / 12 + hw * tw * (xb - tw / 2) ** 2;
      const b = bf - tw / 2; Cw = tf * b ** 3 * ho ** 2 / 12 * (3 * b * tf + 2 * ho * tw) / (6 * b * tf + ho * tw);
      Iy *= .78; Cw *= .78; // el ala real es inclinada: ajuste conservador
    }
    const rx = Math.sqrt(I / A), ry = Math.sqrt(Iy / A);
    return { fam, id: nom, nom: nom.replace('x', '×'), b: bf, t: tf, B: bf, prof: d, y: d / 2, A, I, S, Z: bf * tf * ho + tw * hw * hw / 4, rx, ry, rmin: Math.min(rx, ry), J, Cw, ho, Iy, Ip: I + Iy,
      laf: fam === 'W' ? bf / 2 / tf : bf / tf, law: hw / tw, Av: d * tw, peso: +nom.split('x')[1] * 1.488 };
  }
  const WS = [['W4x13', 4.16, 4.06, .28, .345], ['W5x16', 5.01, 5, .24, .36], ['W5x19', 5.15, 5.03, .27, .43], ['W6x9', 5.9, 3.94, .17, .215], ['W6x12', 6.03, 4, .23, .28], ['W6x15', 5.99, 5.99, .23, .26], ['W6x16', 6.28, 4.03, .26, .405], ['W6x20', 6.2, 6.02, .26, .365], ['W6x25', 6.38, 6.08, .32, .455],
    ['W8x10', 7.89, 3.94, .17, .205], ['W8x13', 7.99, 4, .23, .255], ['W8x15', 8.11, 4.015, .245, .315], ['W8x18', 8.14, 5.25, .23, .33], ['W8x21', 8.28, 5.27, .25, .4], ['W8x24', 7.93, 6.495, .245, .4], ['W8x28', 8.06, 6.535, .285, .465], ['W8x31', 8, 7.995, .285, .435], ['W8x35', 8.12, 8.02, .31, .495], ['W8x40', 8.25, 8.07, .36, .56],
    ['W10x12', 9.87, 3.96, .19, .21], ['W10x15', 9.99, 4, .23, .27], ['W10x17', 10.1, 4.01, .24, .33], ['W10x19', 10.2, 4.02, .25, .395], ['W10x22', 10.2, 5.75, .24, .36], ['W10x26', 10.3, 5.77, .26, .44], ['W10x30', 10.5, 5.81, .3, .51], ['W10x33', 9.73, 7.96, .29, .435],
    ['W12x14', 11.9, 3.97, .2, .225], ['W12x16', 12, 3.99, .22, .265], ['W12x19', 12.2, 4.01, .235, .35], ['W12x22', 12.3, 4.03, .26, .425], ['W12x26', 12.2, 6.49, .23, .38], ['W12x30', 12.3, 6.52, .26, .44], ['W14x22', 13.7, 5, .23, .335], ['W14x26', 13.9, 5.03, .255, .42],
    ['W8x48', 8.5, 8.11, .4, .685], ['W8x58', 8.75, 8.22, .51, .81], ['W10x39', 9.92, 7.99, .315, .53], ['W10x45', 10.1, 8.02, .35, .62], ['W10x49', 10, 10, .34, .56], ['W10x54', 10.1, 10, .37, .615], ['W10x60', 10.2, 10.1, .42, .68], ['W12x40', 11.9, 8.01, .295, .515], ['W12x45', 12.1, 8.05, .335, .575], ['W12x50', 12.2, 8.08, .37, .64], ['W12x53', 12.1, 10, .345, .575], ['W12x65', 12.1, 12, .39, .605],
    ['W14x43', 13.7, 8, .305, .53], ['W16x26', 15.7, 5.5, .25, .345], ['W16x31', 15.9, 5.53, .275, .44], ['W16x36', 16, 6.99, .295, .43], ['W18x35', 17.7, 6, .3, .425], ['W18x40', 17.9, 6.02, .315, .525], ['W18x50', 18, 7.5, .355, .57]].map(a => laminado('W', ...a)).sort((a, b) => a.peso - b.peso);
  const CS = [['C3x4.1', 3, 1.41, .17, .273], ['C4x5.4', 4, 1.58, .184, .296], ['C5x6.7', 5, 1.75, .19, .32], ['C6x8.2', 6, 1.92, .2, .343], ['C6x10.5', 6, 2.03, .314, .343], ['C7x9.8', 7, 2.09, .21, .366], ['C8x11.5', 8, 2.26, .22, .39], ['C8x13.75', 8, 2.34, .303, .39], ['C9x13.4', 9, 2.43, .233, .413], ['C10x15.3', 10, 2.6, .24, .436], ['C10x20', 10, 2.74, .379, .436], ['C12x20.7', 12, 2.94, .282, .501], ['C12x25', 12, 3.05, .387, .501]]
    .map(a => laminado('C', ...a)).sort((a, b) => a.peso - b.peso);
  // Perfiles disponibles según familia y uso: 'C' cordón, 'A' alma (diagonales y montantes), 'P' correa
  const perfiles = (fam, uso, gap = .95) => fam === 'L' ? catalogo(gap) : fam === 'H' ? (uso === 'A' ? HSS.filter(x => x.b === x.prof) : uso === 'P' ? [...HSS, ...ALTOS].sort((a, b) => a.peso - b.peso) : HSS)
    : fam === 'C' ? CS : uso === 'P' ? WS : WS.filter(x => x.law <= 1.49 * Math.sqrt(E / 3515)); // alma no esbelta en compresión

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
  function influencia(geo, k = 1) { // k: la carga llega cada k nudos superiores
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
      m.inf.forEach((v, i) => { if (i % k) return; const w = v * geo.p * k * (i % n ? 1 : .5); m.u += w; if (w > 0) m.up += w; else m.un += w; });
    }
    return geo;
  }

  // ---------- resistencias ----------
  function compresion(s, Lx, Ly, fy) {
    if (s.fam !== 'L') { // tubos compactos y W de alma no esbelta: E3, y E4 torsional en W
      const kx = Lx / s.rx, ky = Ly / s.ry, Fex = Math.PI ** 2 * E / kx ** 2; let Fe = Math.min(Fex, Math.PI ** 2 * E / ky ** 2);
      if (s.fam === 'W') Fe = Math.min(Fe, (Math.PI ** 2 * E * s.Cw / Math.max(Lx, Ly) ** 2 + G * s.J) / s.Ip);
      return { P: .9 * s.A * (fy / Fe <= 2.25 ? .658 ** (fy / Fe) * fy : .877 * Fe), esb: Math.max(kx, ky), nf: 0, Fex };
    }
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
  function flexion(s, fy, Lb = 0) {
    if (s.fam === 'H') return .9 * fy * s.Z; // F7, sección compacta
    if (s.fam !== 'L') { // F2 y F3, Cb = 1
      const Mp = fy * s.Z, My = .7 * fy * s.S, q = Math.sqrt(E / fy), c = s.fam === 'W' ? 1 : s.ho / 2 * Math.sqrt(s.Iy / s.Cw);
      const rts = Math.sqrt(Math.sqrt(s.Iy * s.Cw) / s.S), jc = s.J * c / (s.S * s.ho), Lp = 1.76 * s.ry * q;
      const Lr = 1.95 * rts * E / (.7 * fy) * Math.sqrt(jc + Math.sqrt(jc * jc + 6.76 * (.7 * fy / E) ** 2));
      let M = Mp;
      if (Lb > Lr) { const z = (Lb / rts) ** 2; M = Math.min(Mp, Math.PI ** 2 * E / z * Math.sqrt(1 + .078 * jc * z) * s.S); }
      else if (Lb > Lp) M = Mp - (Mp - My) * (Lb - Lp) / (Lr - Lp);
      if (s.laf > .38 * q) M = Math.min(M, Mp - (Mp - My) * (s.laf - .38 * q) / (.62 * q));
      return .9 * M;
    } // F9/F10 conservador: Mn ≤ My en la punta del ala vertical
    const la = s.b / s.t, r = Math.sqrt(fy / E);
    let f = 1; if (la > .91 / r) f = .71 / (la * r) ** 2; else if (la > .54 / r) f = Math.min(1, 2.43 - 1.72 * la * r);
    return .9 * f * fy * s.S;
  }
  const traccion = (s, ac, U) => Math.min(.9 * ac.fy * s.A, .75 * ac.fu * U * s.A); // D2
  const h1 = (r, m) => r >= .2 ? r + 8 / 9 * m : r / 2 + m;
  function cordonSup(s, N, w, p, Ly, ac) {
    const c = compresion(s, p, Ly, ac.fy), Mn = flexion(s, ac.fy, Ly), Pe = c.Fex * s.A;
    if (N >= Pe) return { r: 99, ...c, M: 0, Mn };
    const M = w * p * p / 10 / (1 - N / Pe);
    return { r: h1(N / c.P, M / Mn), ...c, M, Mn };
  }

  // Nudo tubo con tubo, soldado directo (AISC 360 cap. K): plastificación de la cara del cordón.
  // K con separación para diagonales; T para el montante que llega solo al cordón.
  function nudo(cor, b, U, sen, fy, tipoT) {
    const beta = b.B / cor.B, Qf = U > 0 ? Math.max(.1, Math.min(1, 1.3 - .4 * U / beta)) : 1;
    if (beta > 1.0001) return 0;
    if (tipoT) { const q = Math.min(beta, .85); return fy * cor.t ** 2 * (2 * beta / (1 - q) + 4 / Math.sqrt(1 - q)) * Qf / sen; }
    return beta < .35 ? 0 : .9 * fy * cor.t ** 2 * 9.8 * beta * Math.sqrt(cor.B / (2 * cor.t)) * Qf / sen;
  }

  // Correa simplemente apoyada de tijerilla a tijerilla; tr = ancho tributario (cm)
  function revCorrea(d, s, tr) {
    const cat = perfiles(d.corr, 'P'), S = s * 100, fija = cat.find(x => x.id === d.corrSec);
    const ver = x => {
      const ac = acero(d, x), qS = 2400 * d.losa / 100 + d.deck, wD = ((qS + d.muerta) * tr / 100 + x.peso) / 100, wL = d.viva * tr / 1e4;
      const wu = Math.max(1.4 * wD, 1.2 * wD + 1.6 * wL), wc = (1.2 * (qS * tr / 100 + x.peso) + 160 * tr / 100) / 100;
      const Mu = wu * S * S / 8, Vu = wu * S / 2, k = 5 * S ** 4 / (384 * E * x.I);
      const rM = Mu / flexion(x, ac.fy), rC = wc * S * S / 8 / flexion(x, ac.fy, S), rV = Vu / (.9 * .6 * ac.fy * x.Av);
      const fL = wL * k, fT = (wL + wD) * k, limL = S / d.defL, limT = S / d.defT;
      return { sec: x, wu, Mu, Vu, r: Math.max(rM, rC, rV), modo: rV > Math.max(rM, rC) ? 'Cortante' : rC > rM ? 'Flexión durante el vaciado' : 'Flexión', fL, fT, limL, limT,
        ok: Math.max(rM, rC, rV) <= 1 && fL <= limL && fT <= limT };
    };
    if (fija) return ver(fija);
    for (const x of cat) { const v = ver(x); if (v.ok) return v; }
    return ver(cat[cat.length - 1]);
  }

  const NOM = { CS: 'Cordón superior', CI: 'Cordón inferior', DE: 'Diagonales extremas', DI: 'Diagonales centrales', M: 'Montantes' };
  const TIPOS = { warrenm: 'W + montantes', warren: 'Warren', pratt: 'Pratt' };
  const DEF = { largo: 13, ancho: 12, luz: 14, sep: 1.2, tipo: 'warrenm', H: 140, n: 12, viva: 1300, losa: 10, muerta: 100, deck: 10,
    acero: 'A572', gap: .95, arr: 4, defL: 360, defT: 240, fc: 210, Hmax: 150, CS: '', CI: '', DE: '', DI: '', M: '',
    famC: 'W', famA: 'H', aceroT: 'A500C', corr: 'W', corrSec: '', corrCada: '1', modo: 'planta', claroA: 5.1, claroB: 5.1, dir: 'largo', tij: '6', bordes: 'viga' };

  // Planta del paño: líneas de tijerillas (posición desde el borde) y claros de las vigas secundarias a cada lado
  function planta(d) {
    const alLargo = d.dir !== 'ancho' || d.modo === 'rep', luz = alLargo ? d.largo : d.ancho, fondo = alLargo ? d.ancho : d.largo, rep = d.modo === 'rep';
    const k = Math.max(1, Math.ceil(d.ancho / d.sep - 1e-9));
    const pos = rep ? Array.from({ length: k - 1 }, (_, i) => (i + 1) * fondo / k) : String(d.tij).split(',').filter(x => x.trim() !== '').map(Number).sort((a, b) => a - b);
    const cortes = [0, ...pos, fondo], vanos = cortes.slice(1).map((v, i) => v - cortes[i]), bordes = rep || d.bordes === 'tij';
    const lineas = cortes.map((y, i) => ({ pos: y, a: i ? vanos[i - 1] : 0, b: vanos[i] || 0, borde: !i || i === cortes.length - 1 })).filter(l => bordes || !l.borde);
    lineas.forEach((l, i) => l.nom = `T${i + 1}`);
    const errores = pos.some(v => !Number.isFinite(v)) ? ['Posición de tijerilla no válida.'] : vanos.some(v => v < .4 - 1e-9) ? ['Las tijerillas deben quedar dentro del paño y separadas al menos 0.40 m entre sí y de los bordes.'] : vanos.some(v => v > 15) ? ['Hay un claro de vigas secundarias mayor de 15 m: agrega otra tijerilla.'] : [];
    return { luz, fondo, pos, vanos, lineas, errores };
  }
  const deLinea = (d, P, l) => ({ ...d, modo: 'uno', luz: P.luz, claroA: l.a, claroB: l.b });
  // Diseña todas las tijerillas de la planta y la viga secundaria de cada claro
  function disenarPlanta(d) {
    const P = planta(d), R = P.lineas.map(l => disenar(deLinea(d, P, l)));
    const cada = +d.corrCada, tr = P.luz * 100 / d.n * cada, n = d.n / cada + 1;
    const vigas = d.corr ? P.vanos.map(v => revCorrea(d, v, tr)) : [];
    const pesoVigas = vigas.reduce((a, v, i) => a + v.sec.peso * P.vanos[i] * n, 0), pesoTij = R.reduce((a, r) => a + r.peso, 0);
    return { P, R, vigas, nVigas: d.corr ? n : 0, sepVigas: tr / 100, pesoVigas, pesoTij, total: pesoVigas + pesoTij, ok: R.length > 0 && R.every(r => r.ok) && vigas.every(v => v.ok) };
  }
  // Respeta las vigas secundarias colocadas: con m espacios, m paneles (si es par) o 2m
  function optimizarPlanta(d, fijo) {
    const m = d.n / +d.corrCada, L = planta(d).luz * 100, Hs = new Set([fijo ? d.H : d.Hmax]); let best = null;
    if (!fijo) for (let H = Math.ceil(Math.max(25, L / 24) / 5) * 5; H <= d.Hmax; H += 5) Hs.add(H);
    const op = [[2 * m, '2']]; if (m % 2 === 0) op.unshift([m, '1']);
    for (const H of Hs) for (const [n, corrCada] of op) {
      if (n < 4 || n > 40) continue;
      const e = { ...d, H, n, corrCada, CS: '', CI: '', DE: '', DI: '', M: '' }, r = disenarPlanta(e);
      if (r.ok && (!best || r.total < best.total - .01)) best = { ...r, d: e };
    }
    return best;
  }

  function validar(d) {
    const lim = { largo: [2, 60, 'Largo del paño'], ancho: [1, 60, 'Ancho del paño'], claroA: [0, 15, 'Claro de correas a un lado'], claroB: [0, 15, 'Claro de correas al otro lado'], luz: [3, 30, 'Luz de la tijerilla'], sep: [.4, 8, 'Separación'],
      H: [25, 400, 'Peralte'], n: [4, 40, 'Número de paneles'], viva: [0, 5000, 'Carga viva'], losa: [5, 30, 'Espesor de losa'],
      muerta: [0, 2000, 'Carga muerta adicional'], deck: [0, 100, 'Peso de la lámina'], gap: [.6, 2.5, 'Espesor de plancha'], arr: [0, 20, 'Líneas de arriostre'],
      defL: [100, 1000, 'Límite de deflexión viva'], defT: [100, 1000, 'Límite de deflexión total'], fc: [175, 500, "f'c"], Hmax: [30, 400, 'Peralte máximo'] };
    const e = [], pl = d.modo === 'planta';
    if (pl) d = { ...d, luz: d.dir === 'ancho' ? d.ancho : d.largo };
    for (const k in lim) if (!Number.isFinite(d[k]) || d[k] < lim[k][0] || d[k] > lim[k][1]) e.push(`${lim[k][2]}: debe estar entre ${lim[k][0]} y ${lim[k][1]}.`);
    if (d.n % 2) e.push('Número de paneles: debe ser par.');
    if (!Number.isInteger(d.arr)) e.push('Líneas de arriostre: debe ser un número entero.');
    if (d.famA === 'W' && d.famC !== 'W') e.push('Diagonales y montantes en perfil W: solo con cordones en perfil W.');
    if (pl && !e.length) e.push(...planta(d).errores);
    if (d.modo === 'uno' && d.claroA + d.claroB < .8) e.push('Claros de correas: escribe al menos uno.');
    return e;
  }

  function disenar(d) {
    const cats = { C: perfiles(d.famC, 'C', d.gap), A: perfiles(d.famA, 'A', d.gap) }, catDe = g => cats[g[0] === 'C' ? 'C' : 'A'], L = d.luz * 100, uno = d.modo === 'uno', claros = uno ? 0 : Math.max(1, Math.ceil(d.ancho / d.sep - 1e-9)), s = uno ? (d.claroA + d.claroB) / 2 : d.ancho / claros, luzC = uno ? Math.max(d.claroA, d.claroB) : s;
    const por = (g, id) => catDe(g).find(x => x.id === id), arr = L / (d.arr + 1);
    const cada = d.corr ? +d.corrCada : 1, tr = L / d.n * cada, correa = d.corr ? revCorrea(d, luzC, tr) : null, luzLosa = correa ? tr / 100 : luzC;
    const directo = d.famC === 'H' && d.famA === 'H';
    const med = g => catDe(g)[Math.floor(catDe(g).length / 2)];
    let sec = { CS: med('CS'), CI: med('CI'), DE: med('DE'), DI: med('DI'), M: med('M') }, propio = 30, R;
    const geos = {};
    const evaluar = () => {
      const h = Math.round((d.H - sec.CS.y - sec.CI.y) * 100) / 100;
      const geo = geos[h] ||= influencia(geometria(d.tipo, d.n, L, h), cada), p = geo.p;
      const qD = 2400 * d.losa / 100 + d.deck + d.muerta, pc = correa ? correa.sec.peso * s / (tr / 100) : 0, wD = (qD * s + propio + pc) / 100, wL = d.viva * s / 100;
      const wu = Math.max(1.4 * wD, 1.2 * wD + 1.6 * wL);
      const wc = (1.2 * ((2400 * d.losa / 100 + d.deck) * s + propio + pc) + 1.6 * 100 * s) / 100; // etapa de vaciado, 100 kg/m² de construcción
      const Ru = wu * L / 2, barras = geo.barras.map(m => ({ ...m,
        D: m.u * wD, Lmax: m.up * wL, Lmin: m.un * wL,
        T: Math.max(0, 1.4 * wD * m.u, 1.2 * wD * m.u + 1.6 * wL * m.up), C: Math.max(0, -1.4 * wD * m.u, -(1.2 * wD * m.u + 1.6 * wL * m.un)) }));
      const Ncs = Math.max(...barras.filter(m => m.g === 'CS').map(m => m.C));
      const Nn = geo.nodos.map(() => 0); // mayor compresión del cordón en cada nudo
      for (const m of barras) if (m.g[0] === 'C') for (const q of [m.a, m.b]) Nn[q] = Math.max(Nn[q], m.C);
      for (const m of barras) {
        m.Nn = [Nn[m.a], Nn[m.b]];
        if (m.g[0] === 'D') { const v = .25 * Ru / Math.abs(m.s); if (m.T > m.C) m.T = Math.max(m.T, v); else m.C = Math.max(m.C, v); } // mínimo 25 % de la reacción
        if (m.g === 'M') m.C += .02 * Ncs; // fuerza de arriostre del cordón
      }
      return { h, geo, p, s, claros, qD, wD, wL, wu, wc, Ru, barras, arr };
    };
    const revisar = (r, m, x) => {
      const o = { T: m.T, C: m.C, r: 0, nf: 0, esb: 0, modo: '' };
      const ac = acero(d, x), wl = correa ? 0 : r.wu, wlc = correa ? 0 : r.wc, Lb = r.p * cada; // con correas la carga entra por los nudos
      const pon = (q, modo) => { if (q > o.r) { o.r = q; o.modo = modo; } };
      if (m.g === 'CS') {
        const f = cordonSup(x, m.C, wl, r.p, Lb, ac), c = cordonSup(x, -m.u * r.wc, wlc, r.p, Math.max(Lb, arr), ac);
        pon(f.r, correa ? 'Compresión en servicio' : 'Flexocompresión en servicio'); pon(c.r, correa ? 'Compresión durante el vaciado' : 'Flexocompresión durante el vaciado');
        o.phi = f.P; o.M = f.M; o.phiM = f.Mn; o.nf = x.fam !== 'L' ? 0 : Math.max(Math.ceil((f.nf + 1) / cada) - 1, Math.ceil(r.p / (Math.max(Lb, arr) / (c.nf + 1)) - 1 - 1e-9)); o.esb = Math.max(f.esb, c.esb);
        pon(o.esb / 200, 'Esbeltez');
      } else {
        const t = traccion(x, ac, m.g === 'CI' || directo || (x.fam === 'H' && d.famC === 'W') ? 1 : .8);
        if (m.T > 0) { pon(m.T / t, 'Tracción'); o.phi = t; }
        const e = m.g === 'CI' ? Math.max(m.l / x.rx, arr / x.ry) : Math.max(m.l / x.rx, m.l / x.ry);
        o.esb = e; pon(e / 240, 'Esbeltez');
        o.nf = x.fam !== 'L' ? 0 : Math.max(0, Math.ceil(m.l / (300 * x.rz) - 1), m.l > 100 ? 1 : 0);
        if (m.C > 0) { const c = compresion(x, m.l, m.l, ac.fy); if (m.C / c.P >= m.T / t) o.phi = c.P; pon(m.C / c.P, 'Compresión'); o.nf = Math.max(o.nf, c.nf); o.esb = Math.max(e, c.esb); pon(c.esb / 200, 'Esbeltez'); }
      }
      if (m.g[0] !== 'C') {
        if (d.famC !== 'L') { const B = Math.min(sec.CS.B, sec.CI.B); if (x.fam !== 'L' && x.B > B * 1.0001) pon(9 * x.B / B, 'Más ancha que el cordón'); }
        if (directo) for (const q of [m.a, m.b]) {
          if (q === 0 || q === d.n) continue; // el nudo de apoyo lleva plancha y se detalla aparte
          const sup = q <= d.n, cor = sup ? sec.CS : sec.CI, fy = acero(d, cor).fy;
          const U = sup ? m.Nn[q === m.a ? 0 : 1] / (fy * cor.A) + (correa ? 0 : r.wu * r.p ** 2 / 10 / (fy * cor.S)) : 0;
          const P = nudo(cor, x, U, Math.abs(m.s), fy, m.g === 'M' && d.tipo === 'warrenm'), N = Math.max(m.T, m.C);
          pon(P ? N / P : 9, sup ? 'Nudo con el cordón superior' : 'Nudo con el cordón inferior');
        }
      }
      return o;
    };
    const flecha = r => { const k = d.n / 2; let D = 0, V = 0; for (const m of r.barras) { const f = m.inf[k] * m.l / (sec[m.g].A * E); D += m.D * f; V += m.u * r.wL * f; } return [D, V]; };
    const rig = x => x.A * Math.max(1, d.H - 2 * x.y) ** 2; // aporte del cordón a la inercia: un perfil muy alto acerca los ejes
    const extra = { CS: 0, CI: 0 }, tmin = { CS: 0, CI: 0 }, bmin = { CS: 0, CI: 0 };
    let faltan;
    for (let it = 0; it < 200; it++) {
      R = evaluar(); faltan = [];
      const lim = () => [tmin.CS, tmin.CI, bmin.CS, bmin.CI].join(), prev = Object.values(sec).map(x => x.id).join() + lim();
      for (const g of Object.keys(NOM)) {
        const ms = R.barras.filter(m => m.g === g); if (!ms.length) continue;
        if (por(g, d[g])) { sec[g] = por(g, d[g]); continue; }
        const cat = catDe(g);
        const cand = cat.filter(x => (g[0] !== 'C' || rig(x) >= extra[g]) && (g[0] !== 'C' || (x.fam === 'W' || (x.fam === 'H' ? x.b > 6 && x.prof > 6 : x.b > 5 && x.t > .47) && x.t > tmin[g]) && x.B > bmin[g]));
        const peor = x => ms.reduce((a, m) => { const v = revisar(R, m, x); return v.r > a.r ? v : a; }, { r: 0, modo: '' });
        // La altura entre ejes cambia con el perfil del cordón y la elección puede oscilar:
        // tras unas vueltas se conserva el perfil que cumple y solo se permite subir de peso.
        const fijo = it > 14 && cand.includes(sec[g]);
        const ok = fijo && peor(sec[g]).r <= 1 ? sec[g] : cand.find(x => (!fijo || x.peso > sec[g].peso) && peor(x).r <= 1);
        if (ok) { sec[g] = ok; continue; }
        faltan.push(g);
        let mj = null; for (const x of cand.length ? cand : cat.slice(-1)) { const v = peor(x); if (!mj || v.r < mj.v.r) mj = { x, v }; }
        sec[g] = mj.x;
        const c = { 'Nudo con el cordón superior': 'CS', 'Nudo con el cordón inferior': 'CI' }[mj.v.modo]; // cordón más grueso si el nudo no alcanza
        if (c && !por(c, d[c])) { const ts = cats.C.map(x => x.t).filter(t => t > sec[c].t + .01); if (ts.length) tmin[c] = Math.min(...ts) - .005; }
        // cordón más ancho si el alma que hace falta no cabe en él
        if (g[0] !== 'C' && d.famC !== 'L' && d.famA !== 'L' && !c) {
          const k = sec.CS.B <= sec.CI.B ? 'CS' : 'CI', bs = cats.C.map(x => x.B).filter(b => b > sec[k].B + .01);
          if (!por(k, d[k]) && bs.length) bmin[k] = Math.min(...bs) - .005;
        }
      }
      const [D, V] = flecha(R), cumple = V <= L / d.defL && D + V <= L / d.defT;
      const armz = R.barras.reduce((a, m) => a + sec[m.g].peso * m.l / 100, 0) * 1.1, pp = armz / d.luz;
      const quieto = prev === Object.values(sec).map(x => x.id).join() + lim() && (it > 6 ? pp - propio : Math.abs(pp - propio)) < .02;
      propio = it > 6 ? Math.max(propio, pp) : pp;
      if (!quieto) continue;
      if (cumple) break;
      const g = ['CS', 'CI'].filter(k => !por(k, d[k]) && rig(sec[k]) < Math.max(...cats.C.map(rig)) - 1e-6).sort((a, b) => rig(sec[a]) - rig(sec[b]))[0];
      if (!g) break;
      const falta = Math.max(V / (L / d.defL), (D + V) / (L / d.defT)), rs = cats.C.map(rig), tope = Math.max(...rs);
      extra[g] = Math.min(...rs.filter(v => v > rig(sec[g]) + 1e-6 && v >= Math.min(tope, rig(sec[g]) * (1 + (falta - 1) / 2))));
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
        sold: g[0] === 'C' ? null : soldar(d, x, Math.max(...ms.map(m => Math.max(m.T, m.C)))) };
    }).filter(Boolean);
    const losa = revLosa(d, luzLosa);
    const n0 = .18 * Math.sqrt(981 / Math.max(fD, 1e-6));
    const res = { ...R, d, sec, grupos, fD, fL, limL: L / d.defL, limT: L / d.defT, peso, propio: peso / d.luz, cant: R.claros + 1, losa, luzLosa, correa, cada, directo, frec: n0,
      Mu: R.wu * L * L / 8, sinSeccion: faltan };

    res.RD = R.wD * L / 2; res.RL = R.wL * L / 2; res.lineas = correa ? d.n / cada + 1 : 0; res.pesoCorr = correa ? res.lineas * (uno ? s : d.ancho) * correa.sec.peso : 0;
    res.uno = uno; res.luzC = luzC; res.area = uno ? d.luz * s : d.largo * d.ancho; res.totTij = peso * res.cant; res.total = res.totTij + res.pesoCorr; res.kgm2 = res.total / res.area;
    const ang = Math.min(...R.barras.filter(m => m.g[0] === 'D').map(m => Math.asin(Math.abs(m.s)) * 180 / Math.PI)), angM = Math.max(...R.barras.filter(m => m.g[0] === 'D').map(m => Math.asin(Math.abs(m.s)) * 180 / Math.PI));
    res.ang = [ang, angM];
    if (directo) { // espacio libre en el nudo inferior con los ejes concéntricos
      const t = angM * Math.PI / 180, b = sec.DE.B, H = sec.CI.prof;
      res.libre = d.tipo === 'warren' ? H / Math.tan(t) - b / Math.sin(t) : d.tipo === 'pratt' ? H / 2 / Math.tan(t) - b / 2 / Math.sin(t) - sec.M.B / 2 : H / 2 / Math.tan(t) - b / 2 / Math.sin(t) - sec.M.B / 2;
    }
    const j = (nom, val, lim, ref, uni, inv) => ({ nom, val, lim, ref, uni, ok: inv ? val >= lim : val <= lim * 1.0001, inv });
    res.checks = [
      ...grupos.map(g => j(`${g.nom}: demanda/capacidad`, g.r, 1, `${g.modo}`, '')),
      j('Deflexión por carga viva', fL, res.limL, `Luz/${d.defL}`, 'cm'), j('Deflexión total', fD + fL, res.limT, `Luz/${d.defT}`, 'cm'),
      j('Relación luz/peralte', L / d.H, 24, 'Práctica SJI', ''),
      ...(correa ? [j('Correa: demanda/capacidad', correa.r, 1, correa.modo, ''), j('Correa: deflexión viva', correa.fL, correa.limL, `Luz/${d.defL}`, 'cm'), j('Correa: deflexión total', correa.fT, correa.limT, `Luz/${d.defT}`, 'cm')] : []),
      j('Losa: flexión, As requerida', losa.As, losa.Asmax, 'ACI 318-19, sección controlada por tracción', 'cm²/m'), j('Losa: cortante Vu/φVc', losa.rv, 1, 'ACI 318-19, 22.5', ''),
    ];
    res.ok = res.checks.every(c => c.ok);
    return res;
  }

  function soldar(d, x, N) {
    const F = { 2: '1/8', 3: '3/16', 4: '1/4', 5: '5/16', 6: '3/8', 7: '7/16', 8: '1/2' }, cm = v => v.toFixed(1);
    if (x.fam === 'L') { const w = soldadura(x, N, d.gap, acero(d, x)); return `${F[w.w]}", ${cm(w.talon)} cm talón + ${cm(w.punta)} cm punta por angular`; }
    const u = .75 * .6 * 4921 * .707 * IN / 16, min = x.t <= .25 * IN ? 2 : x.t <= .5 * IN ? 3 : 4;
    if (x.fam === 'H' && d.famC === 'L') { // tubo ranurado en la plancha, 4 cordones
      const w = Math.max(min, 3), cap = Math.min(w * u, .45 * acero(d, x).fu * x.t, .45 * ACEROS.A36.fu * d.gap / 2);
      return `${F[w]}", 4 cordones de ${cm(Math.ceil(Math.max(N / 4 / cap, 1.875 * x.B) * 2) / 2)} cm, tubo ranurado`;
    }
    const le = x.fam === 'H' ? 2 * (x.prof - 1.2 * x.t) + (x.B - 1.2 * x.t) : 2 * x.B + x.prof; // longitud efectiva conservadora
    const w = Math.max(min, Math.ceil(N / le / u - 1e-9));
    return F[w] ? `${F[w]}", todo el contorno` : 'Penetración, todo el contorno';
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
  function optimizar(d, sep = d.sep, fijo = false) { // fijo: respeta el peralte del usuario
    let best = null; const L = d.luz * 100;
    const libre = { ...d, sep, CS: '', CI: '', DE: '', DI: '', M: '' };
    const Hs = new Set([fijo ? d.H : d.Hmax]); if (!fijo) for (let H = Math.ceil(Math.max(25, L / 24) / 5) * 5; H <= d.Hmax; H += 5) Hs.add(H);
    for (const H of Hs) for (let n = 4; n <= 40; n += 2) {
      const p = L / n; if (p < 45 || p > 200) continue;
      const a = Math.atan(H / (d.tipo === 'warren' ? p / 2 : p)) * 180 / Math.PI; if (a < 35 || a > 68) continue;
      const r = disenar({ ...libre, H, n });
      if (r.ok && (!best || r.total < best.total - .01)) best = r;
    }
    return best;
  }
  // Menor peralte (cm) con el que cumple todo, con los paneles y perfiles elegidos.
  // Devuelve { H } o { H: null, ajenos } si lo que falla no depende del peralte (losa o correa).
  function peralteMin(d) {
    const L = d.luz * 100, h0 = Math.max(25, Math.ceil(L / 24)), prueba = H => disenar({ ...d, H });
    const r0 = prueba(h0); if (r0.ok) return { H: h0 };
    const ajenos = r0.checks.filter(c => !c.ok && /^(Losa|Correa)/.test(c.nom)).map(c => c.nom);
    if (ajenos.length) return { H: null, ajenos };
    let a = h0;
    for (let H = h0 + 10; H <= 400; H += 10) {
      if (prueba(H).ok) { for (let k = a + 1; k < H; k++) if (prueba(k).ok) return { H: k }; return { H }; }
      a = H;
    }
    return { H: null, ajenos: [] };
  }
  function comparar(d) {
    const out = [], vistos = new Set();
    for (const s of d.corr ? [1.5, 2, 2.4, 3, 4, 6] : [.8, 1, 1.2, 1.5, 1.75, 2, 2.4]) {
      const k = Math.ceil(d.ancho / s - 1e-9); if (vistos.has(k) || d.ancho / k < .4) continue; vistos.add(k);
      const r = optimizar(d, d.ancho / k); out.push({ sep: d.ancho / k, r });
    }
    return out;
  }
  return { planta, deLinea, disenarPlanta, optimizarPlanta, DEF, ACEROS, TUBOS, FAM, CORR, perfiles, acero, flexion, nudo, revCorrea, TIPOS, NOM, catalogo, disenar, optimizar, peralteMin, comparar, validar, compresion };
})();
if (typeof module !== 'undefined') module.exports = Motor;
