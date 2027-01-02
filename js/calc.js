/* Bolted Joint Calculator: calculation engine.
 * Follows the procedure of VDI 2230 Part 1 (2015) for a single, concentrically loaded
 * bolted joint (steps R0 to R13), plus thread stripping checks for nuts, tapped holes,
 * helical coil inserts and solid threaded inserts.
 * Units: mm, N, N·mm, MPa (N/mm²). Inputs for forces are in kN and converted here.
 */
(function (root) {
  'use strict';
  const D = (typeof module !== 'undefined' && module.exports) ? require('./data.js') : root.BJ_DATA;
  const PI = Math.PI;
  const TAN30 = Math.tan(PI / 6);
  const STD_LENGTHS = [4, 5, 6, 8, 10, 12, 14, 16, 18, 20, 22, 25, 28, 30, 35, 40, 45, 50, 55, 60, 65, 70, 75, 80, 90,
    100, 110, 120, 130, 140, 150, 160, 180, 200, 220, 240, 260, 280, 300];
  const C3 = 0.9; // standard nuts: thread bending / tolerance reduction factor for stripping (simplified VDI C2·C3)
  const RM_MAX = 1.2; // tapped holes and inserts: strongest bolt of a class, R_m,max = 1.2·R_m (VDI 2230)
  // limits of size that give the smallest thread overlap: external thread 6h, internal thread 6H (ISO 965-1 formulas, unrounded)
  function threadLimits(d, P) {
    const lim = [0.99, 1.4, 2.8, 5.6, 11.2, 22.4, 45, 90];
    let i = 0;
    while (i < lim.length - 2 && d > lim[i + 1]) i++;
    const dg = Math.sqrt(lim[i] * lim[i + 1]);
    const Td2 = 0.09 * Math.pow(P, 0.4) * Math.pow(dg, 0.1);
    const Td = (180 * Math.pow(P, 2 / 3) - 3.15 / Math.sqrt(P)) / 1000;
    const TD1 = (P >= 1 ? 230 * Math.pow(P, 0.7) : 433 * P - 190 * Math.pow(P, 1.22)) / 1000;
    const d2 = d - 0.649519 * P, D1 = d - 1.082532 * P;
    return { dmin: d - Td, d2min: d2 - Td2, D2max: d2 + 1.32 * Td2, D1max: D1 + TD1 };
  }
  // strength factors of VDI 2230 for the bolt thread (C2) and the internal thread (C3); RS = strength ratio internal / bolt thread
  const facC2 = RS => { const R = Math.min(2.2, RS); return R <= 1 ? 0.897 : 5.594 - 13.682 * R + 14.107 * R * R - 6.057 * R ** 3 + 0.9353 * R ** 4; };
  const facC3 = RS => { const R = Math.max(0.4, RS); return R >= 1 ? 0.897 : 0.728 + 1.769 * R - 2.896 * R * R + 1.296 * R ** 3; };

  // ---------------- geometry ----------------
  function threadGeometry(d, P) {
    const d2 = d - 0.649519 * P;        // pitch diameter
    const d3 = d - 1.226869 * P;        // minor diameter of the bolt
    const D1 = d - 1.082532 * P;        // minor diameter of the nut thread
    const ds = (d2 + d3) / 2;           // stress diameter
    return {
      d, P, d2, d3, D1, D2: d2, ds,
      As: PI / 4 * ds * ds,
      Ad3: PI / 4 * d3 * d3,
      AN: PI / 4 * d * d,
      d0: ds, di: 0, A0: PI / 4 * ds * ds,   // weakest section: the stress section, unless weakSection() changes it
    };
  }

  // Necked-down shank (diameter dT) and bore (di): the weakest section A_0 carries the stresses instead of A_S
  function weakSection(g, dT, di) {
    const d0 = dT > 0 ? Math.min(g.ds, dT) : g.ds, hole = PI / 4 * di * di;
    return Object.assign(g, { d0, di, dT, hole, A0: PI / 4 * d0 * d0 - hole });
  }

  function findThread(id) {
    return D.threadList().find(t => t.id === id) || D.threadList().find(t => t.id === 'M10');
  }

  function boltClass(key, d) {
    const c = D.BOLT_CLASSES[key] || D.BOLT_CLASSES['8.8'];
    const big = d > 16 && c.RpBig;
    return Object.assign({ key }, c, { Rp: big ? c.RpBig : c.Rp, Rm: big ? c.RmBig : c.Rm });
  }

  // Torque coefficient: MA = FM · K
  function torqueK(g, muG, muK, DKm) {
    return 0.16 * g.P + 0.58 * g.d2 * muG + muK * DKm / 2;
  }

  // Permissible assembly preload at utilisation nu of the yield point (VDI 2230 eq. R5)
  function FMzul(g, Rp, nu, muG) {
    // plastic torsion of the section: τ·A_0/F = 1.5·d_2/d_0·(…) for a solid one, with d_0³ − d_i³ for a bored one
    const k = 1.5 * (g.d2 / g.d0) * (g.P / (PI * g.d2) + 1.155 * muG) * (1 - Math.pow(g.di / g.d0, 2)) / (1 - Math.pow(g.di / g.d0, 3));
    return g.A0 * nu * Rp / Math.sqrt(1 + 3 * k * k);
  }

  // Plate resilience with the deformation cone / sleeve model (VDI 2230 eq. 5.1/39 to 5.1/45)
  function plateResilience(dW, dh, lK, DA, EP, esv) {
    const w = esv ? 2 : 1; // w = 1 through-bolt, w = 2 tapped thread joint
    const bL = lK / dW;
    const tanPhiOf = (y) => esv
      ? 0.348 + 0.013 * Math.log(bL) + 0.193 * Math.log(y)
      : 0.362 + 0.032 * Math.log(bL / 2) + 0.153 * Math.log(y);
    const DAeff0 = DA > 0 ? DA : Infinity;
    let tanPhi = Math.tan(30 * PI / 180);
    let DAGr = dW + w * lK * tanPhi;
    // y = D'_A / dW with the real outer diameter D'_A, also where the cone does not reach it (checked against VDI 2230
    // examples B1 and B2). Limited to 10, so that a very large plate does not give an ever wider cone.
    // Not given: the smallest body that holds the full cone, y = DA,Gr / dW (iterated); this gives the softest parts.
    for (let i = 0; i < (DA > 0 ? 1 : 30); i++) {
      const y = Math.max(1.0001, DA > 0 ? Math.min(10, DA / dW) : DAGr / dW);
      tanPhi = Math.max(0.2, tanPhiOf(y));
      DAGr = dW + w * lK * tanPhi;
    }
    let delta, model;
    if (DAeff0 >= DAGr) {
      model = 'cone';
      delta = 2 * Math.log(((dW + dh) * (dW + w * lK * tanPhi - dh)) / ((dW - dh) * (dW + w * lK * tanPhi + dh)))
        / (w * EP * PI * dh * tanPhi);
    } else if (DAeff0 > dW) {
      model = 'cone+sleeve';
      const DAx = DAeff0;
      const cone = 2 / (w * dh * tanPhi) * Math.log(((dW + dh) * (DAx - dh)) / ((dW - dh) * (DAx + dh)));
      const sleeve = 4 / (DAx * DAx - dh * dh) * (lK - (DAx - dW) / (w * tanPhi));
      delta = (cone + sleeve) / (EP * PI);
    } else {
      model = 'sleeve';
      delta = 4 * lK / (EP * PI * (DAeff0 * DAeff0 - dh * dh));
    }
    return { delta, tanPhi, phi: Math.atan(tanPhi) * 180 / PI, DAGr, model, w };
  }

  function stdLengthAtLeast(l) { return STD_LENGTHS.find(x => x >= l - 1e-9) || Math.ceil(l / 10) * 10; }
  function stdLengthAtMost(l) { let r = null; for (const x of STD_LENGTHS) if (x <= l + 1e-9) r = x; return r; }

  // ---------------- bolt pattern: load distribution over a rigid flange ----------------
  // Property class written in a bolt list: 8.8, 10.9, A2-70 / A4-70, A4-80, Ti5 (the library keys A2-50, A2-70, A4-80
  // cover both A2 and A4 grades).
  function normClass(t) {
    const u = String(t).toUpperCase().replace(',', '.');
    const alias = { 'A4-50': 'A2-50', 'A4-70': 'A2-70', 'A2-80': 'A4-80', 'TI5': 'Ti5', 'TI-5': 'Ti5', 'GR5': 'Ti5', 'OWN': 'own' };
    const k = alias[u] || u;
    return D.BOLT_CLASSES[k] ? k : null;
  }

  // Part stacks for a pattern: one per line, "name: part, part, ...", a part being "material thickness" (e.g.
  // 6082T6 8) or a thickness alone, which keeps the material at that position in section 2. Bolt lines use @name.
  function parseStacks(text, basePlates) {
    const stacks = {}, bad = [];
    const keys = Object.keys(D.MATERIALS), find = t => keys.find(k => k.toLowerCase() === String(t).toLowerCase());
    String(text || '').split(/\r?\n/).forEach((line, i) => {
      const s = line.replace(/#.*/, '').trim();
      if (!s) return;
      const m = s.match(/^@?([\w.-]+)\s*:\s*(.+)$/);
      if (!m) { bad.push(i + 1); return; }
      const plates = [];
      let ok = true;
      m[2].split(/[,;]/).map(e => e.trim()).filter(Boolean).forEach((e, j) => {
        const tok = e.split(/\s+/);
        const t = +tok[tok.length - 1], mat = tok.length > 1 ? find(tok.slice(0, -1).join(' ')) : (basePlates && basePlates[j] ? basePlates[j].mat : null);
        if (isFinite(t) && t > 0 && mat && tok.length <= 2) plates.push({ mat, t }); else ok = false;
      });
      if (ok && plates.length && plates.length <= 5) stacks[m[1]] = plates; else bad.push(i + 1);
    });
    return { stacks, bad };
  }

  // Joint type written in a bolt list: nut, tapped (tap), helicoil (heli-coil, hc), insert.
  const JOINT_LABEL = { nut: 'nut', tapped: 'tapped', helicoil: 'Heli-Coil', insert: 'insert' };
  function normJoint(t) {
    const u = String(t).toLowerCase().replace(/[\s_]/g, '');
    return { nut: 'nut', tapped: 'tapped', tap: 'tapped', helicoil: 'helicoil', 'heli-coil': 'helicoil', hc: 'helicoil', insert: 'insert' }[u] || null;
  }

  // Custom positions: one bolt per line, "x, y" (comma, semicolon, space or tab; pasted spreadsheet columns work).
  function parsePoints(text) {
    const pts = [], bad = [];
    // lines; a line holding several "x, y" pairs separated by ";" is split as well
    String(text || '').split(/\r?\n/).flatMap(l => (l.includes(',') && l.includes(';') ? l.split(';') : [l])).forEach((line, i) => {
      const s = line.replace(/#.*/, '').trim();
      if (!s) return;
      const tok = s.split(/[\s,;]+/).filter(Boolean);
      const m = tok.slice(0, 2).map(Number);
      let size = null, cls = null, joint = null, stack = null, ok = tok.length >= 2 && isFinite(m[0]) && isFinite(m[1]);
      // optional thread size (M6, M10x1.25), property class (8.8, 12.9, A4-70, Ti5) and joint type
      // (nut, tapped, helicoil, insert), in any order
      if (ok) tok.slice(2).forEach(t => {
        const id = t.replace(/^m/, 'M').replace(/[×X]/g, 'x');
        const th = /^M\d/.test(id) ? D.threadList().find(q => q.id === id) : null;
        const c = normClass(t), j = normJoint(t), st = /^@[\w.-]+$/.test(t) ? t.slice(1) : null;
        if (st && !stack) stack = st;
        else if (th && !size) size = th.id;
        else if (c && !cls) cls = c;
        else if (j && !joint) joint = j;
        else ok = false;
      });
      if (ok) { const p = { x: m[0], y: m[1] }; if (size) p.size = size; if (cls) p.cls = cls; if (joint) p.joint = joint; if (stack) p.stack = stack; pts.push(p); }
      else bad.push(i + 1);
    });
    return { pts, bad };
  }

  // Bolt positions for a circular, rectangular or custom pattern, centred on the bolt-group centroid (mm).
  // The returned array carries cx, cy: the centroid in the user's coordinates (0, 0 for circle and rect).
  function patternBolts(inp) {
    let pts = [];
    if (inp.patType === 'custom') {
      const pp = parsePoints(inp.patPts);
      const n = pp.pts.length;
      const cx = n ? pp.pts.reduce((s, p) => s + p.x, 0) / n : 0, cy = n ? pp.pts.reduce((s, p) => s + p.y, 0) / n : 0;
      pts = pp.pts.map(p => ({ x: p.x - cx, y: p.y - cy, size: p.size || null, cls: p.cls || null, joint: p.joint || null, stack: p.stack || null }));
      pts.cx = cx; pts.cy = cy; pts.bad = pp.bad;
      return pts;
    }
    if (inp.patType === 'rect') {
      const nx = Math.max(1, Math.round(+inp.patNx || 2)), ny = Math.max(1, Math.round(+inp.patNy || 2));
      const sx = Math.max(0, +inp.patSx || 0), sy = Math.max(0, +inp.patSy || 0);
      for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
        if (inp.patPerimeter && nx > 2 && ny > 2 && i > 0 && i < nx - 1 && j > 0 && j < ny - 1) continue;
        pts.push({ x: (i - (nx - 1) / 2) * sx, y: ((ny - 1) / 2 - j) * sy });
      }
    } else {
      const n = Math.max(2, Math.round(+inp.patN || 4)), R = Math.max(0, +inp.patPCD || 0) / 2, a0 = (+inp.patAngle || 0) * PI / 180;
      for (let i = 0; i < n; i++) { const a = a0 + 2 * PI * i / n; pts.push({ x: R * Math.cos(a), y: R * Math.sin(a) }); }
    }
    pts.cx = 0; pts.cy = 0; pts.bad = [];
    return pts;
  }
  // Solve A·x = b (dense, Gaussian elimination with partial pivoting); returns null if singular.
  function solveLin(A, b) {
    const n = b.length, M = A.map((r, i) => r.concat([b[i]]));
    for (let c = 0; c < n; c++) {
      let p = c;
      for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
      if (Math.abs(M[p][c]) < 1e-300) return null;
      [M[c], M[p]] = [M[p], M[c]];
      for (let r = c + 1; r < n; r++) { const f = M[r][c] / M[c][c]; if (f) for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k]; }
    }
    const x = new Array(n).fill(0);
    for (let r = n - 1; r >= 0; r--) { let s = M[r][n]; for (let k = r + 1; k < n; k++) s -= M[r][k] * x[k]; x[r] = s / M[r][r]; }
    return x;
  }

  // Flexible flange: the flange is a beam along x (Euler-Bernoulli, EI = E·L_y·t³/12) on elastic supports, one per
  // bolt column (stiffness = number of bolts · k, k = 1/δ_S + 1/δ_P of one closed joint). The base is rigid.
  // Loads: F_z at x_F and the moment M_y. Returns the column forces, deflection line and flange bending moments.
  function flexBeam(pts, opt) {
    const { k, EI, Fz, My, xF, half } = opt;
    const cols = [];
    pts.forEach((p, i) => { let c = cols.find(q => Math.abs(q.x - p.x) < 1e-6); if (!c) cols.push(c = { x: p.x, idx: [] }); c.idx.push(i); });
    cols.sort((a, b) => a.x - b.x);
    if (cols.length < 2 || !(k > 0) || !(EI > 0)) return null;
    const xs = [-half, half, xF].concat(cols.map(c => c.x)).sort((a, b) => a - b);
    const nodes = xs.filter((x, i) => i === 0 || x - xs[i - 1] > 1e-6);
    const nodeOf = x => nodes.findIndex(v => Math.abs(v - x) <= 1e-6);
    const N = nodes.length, K = Array.from({ length: 2 * N }, () => new Array(2 * N).fill(0)), F = new Array(2 * N).fill(0);
    const ke = L => {
      const a = EI / (L * L * L);
      return [[12 * a, 6 * L * a, -12 * a, 6 * L * a], [6 * L * a, 4 * L * L * a, -6 * L * a, 2 * L * L * a],
        [-12 * a, -6 * L * a, 12 * a, -6 * L * a], [6 * L * a, 2 * L * L * a, -6 * L * a, 4 * L * L * a]];
    };
    for (let e = 0; e < N - 1; e++) {
      const m = ke(nodes[e + 1] - nodes[e]), dof = [2 * e, 2 * e + 1, 2 * e + 2, 2 * e + 3];
      for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) K[dof[i]][dof[j]] += m[i][j];
    }
    cols.forEach(c => { c.node = nodeOf(c.x); c.k = k * c.idx.length; K[2 * c.node][2 * c.node] += c.k; });
    const jF = nodeOf(xF);
    F[2 * jF] += Fz;
    F[2 * jF + 1] += -My;                       // a positive M_y lifts the −x side (same sign as the rigid model)
    const u = solveLin(K, F);
    if (!u) return null;
    cols.forEach(c => { c.w = u[2 * c.node]; c.R = c.k * c.w; });
    // bending moments at the element ends and the deflection line (Hermite shape functions)
    let Mmax = 0, xM = 0;
    const line = [];
    for (let e = 0; e < N - 1; e++) {
      const L = nodes[e + 1] - nodes[e], m = ke(L), ue = [u[2 * e], u[2 * e + 1], u[2 * e + 2], u[2 * e + 3]];
      const f = m.map(r => r[0] * ue[0] + r[1] * ue[1] + r[2] * ue[2] + r[3] * ue[3]);
      if (Math.abs(f[1]) > Mmax) { Mmax = Math.abs(f[1]); xM = nodes[e]; }
      if (Math.abs(f[3]) > Mmax) { Mmax = Math.abs(f[3]); xM = nodes[e + 1]; }
      const steps = 8;
      for (let s = (e === 0 ? 0 : 1); s <= steps; s++) {
        const t = s / steps, h1 = 1 - 3 * t * t + 2 * t * t * t, h2 = L * (t - 2 * t * t + t * t * t), h3 = 3 * t * t - 2 * t * t * t, h4 = L * (t * t * t - t * t);
        line.push({ x: nodes[e] + t * L, w: h1 * ue[0] + h2 * ue[1] + h3 * ue[2] + h4 * ue[3] });
      }
    }
    return { cols, nodes, line, Mmax, xM };
  }

  // ---- plate flange (2-D) on elastic bolt supports, optionally on a flexible base ----
  // Kirchhoff plate, ACM rectangles (12 dof: w, ∂w/∂x, ∂w/∂y per corner) on a uniform grid over the flange outline.
  // Bolts are point springs k_i (VDI joint stiffness of the closed joint) between the flange and a rigid base, or
  // between the flange and a base plate of the same outline that is simply supported along its edge or bedded on an
  // elastic foundation (modulus k_s). Loads enter through a stiff hub / web footprint (3× thickness) around (x_F, y_F).
  const ACM = (() => {
    // monomials of the ACM element and their derivatives, in local coordinates
    const P = (x, y) => [1, x, y, x * x, x * y, y * y, x * x * x, x * x * y, x * y * y, y * y * y, x * x * x * y, x * y * y * y];
    const Px = (x, y) => [0, 1, 0, 2 * x, y, 0, 3 * x * x, 2 * x * y, y * y, 0, 3 * x * x * y, y * y * y];
    const Py = (x, y) => [0, 0, 1, 0, x, 2 * y, 0, x * x, 2 * x * y, 3 * y * y, x * x * x, 3 * x * y * y];
    const Pxx = (x, y) => [0, 0, 0, 2, 0, 0, 6 * x, 2 * y, 0, 0, 6 * x * y, 0];
    const Pyy = (x, y) => [0, 0, 0, 0, 0, 2, 0, 0, 2 * x, 6 * y, 0, 6 * x * y];
    const Pxy = (x, y) => [0, 0, 0, 0, 1, 0, 0, 2 * x, 2 * y, 0, 3 * x * x, 3 * y * y];
    const inv = A => {
      const n = A.length, M = A.map((r, i) => r.concat(Array.from({ length: n }, (_, j) => (i === j ? 1 : 0))));
      for (let c = 0; c < n; c++) {
        let p = c;
        for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
        [M[c], M[p]] = [M[p], M[c]];
        const d = M[c][c];
        for (let k = 0; k < 2 * n; k++) M[c][k] /= d;
        for (let r = 0; r < n; r++) if (r !== c) { const f = M[r][c]; if (f) for (let k = 0; k < 2 * n; k++) M[r][k] -= f * M[c][k]; }
      }
      return M.map(r => r.slice(n));
    };
    const GP = { 3: [[-Math.sqrt(0.6), 5 / 9], [0, 8 / 9], [Math.sqrt(0.6), 5 / 9]],
      5: [[-0.9061798459386640, 0.2369268850561891], [-0.5384693101056831, 0.4786286704993665], [0, 0.5688888888888889], [0.5384693101056831, 0.4786286704993665], [0.9061798459386640, 0.2369268850561891]] };
    // element matrices for half sizes a (x) and b (y); corners in the order (−a,−b), (a,−b), (a,b), (−a,b)
    function element(a, b, nu) {
      const cs = [[-a, -b], [a, -b], [a, b], [-a, b]];
      const C = [];
      cs.forEach(([x, y]) => { C.push(P(x, y)); C.push(Px(x, y)); C.push(Py(x, y)); });
      const Ci = inv(C);
      const mul = (row) => Ci[0].map((_, j) => row.reduce((s, v, i) => s + v * Ci[i][j], 0));   // row · C⁻¹
      const K = Array.from({ length: 12 }, () => new Array(12).fill(0)), Kf = Array.from({ length: 12 }, () => new Array(12).fill(0));
      GP[3].forEach(([gx, wx]) => GP[3].forEach(([gy, wy]) => {
        const x = gx * a, y = gy * b, w = wx * wy * a * b;
        const bx = mul(Pxx(x, y)), by = mul(Pyy(x, y)), bxy = mul(Pxy(x, y));
        for (let i = 0; i < 12; i++) for (let j = 0; j < 12; j++)
          K[i][j] += w * (bx[i] * bx[j] + by[i] * by[j] + nu * (bx[i] * by[j] + by[i] * bx[j]) + 2 * (1 - nu) * bxy[i] * bxy[j]);
      }));
      GP[5].forEach(([gx, wx]) => GP[5].forEach(([gy, wy]) => {
        const N = mul(P(gx * a, gy * b)), w = wx * wy * a * b;
        for (let i = 0; i < 12; i++) for (let j = 0; j < 12; j++) Kf[i][j] += w * N[i] * N[j];
      }));
      return { K, Kf, N: (x, y) => mul(P(x, y)), curv: (x, y) => [mul(Pxx(x, y)), mul(Pyy(x, y)), mul(Pxy(x, y))] };
    }
    return { element };
  })();

  // symmetric banded Cholesky (upper band storage: B[i][k] = A[i][i + k], k ≤ bw)
  function bandSolve(B, F, bw) {
    const n = F.length;
    for (let j = 0; j < n; j++) {
      const Bj = B[j];
      for (let i = j; i <= Math.min(n - 1, j + bw); i++) {
        let s = Bj[i - j];
        for (let k = Math.max(0, i - bw); k < j; k++) { const Bk = B[k]; s -= Bk[j - k] * Bk[i - k]; }
        if (i === j) { if (!(s > 0)) return null; Bj[0] = Math.sqrt(s); } else Bj[i - j] = s / Bj[0];
      }
    }
    const y = F.slice();
    for (let i = 0; i < n; i++) { let s = y[i]; for (let k = Math.max(0, i - bw); k < i; k++) s -= B[k][i - k] * y[k]; y[i] = s / B[i][0]; }
    for (let i = n - 1; i >= 0; i--) { let s = y[i]; for (let k = i + 1; k <= Math.min(n - 1, i + bw); k++) s -= B[i][k - i] * y[k]; y[i] = s / B[i][0]; }
    return y;
  }

  function flexPlate(pts, opt) {
    const { outline, hub, t, E, nu, kb, Fz, Mx0, My0, xF, yF, base, exclR } = opt;
    const inside = (o, x, y) => (o.type === 'disc' ? Math.hypot(x - o.x0, y - o.y0) <= o.R : Math.abs(x - o.x0) <= o.hx && Math.abs(y - o.y0) <= o.hy);
    const bb = outline.type === 'disc' ? { x0: outline.x0 - outline.R, x1: outline.x0 + outline.R, y0: outline.y0 - outline.R, y1: outline.y0 + outline.R }
      : { x0: outline.x0 - outline.hx, x1: outline.x0 + outline.hx, y0: outline.y0 - outline.hy, y1: outline.y0 + outline.hy };
    const Lx = bb.x1 - bb.x0, Ly = bb.y1 - bb.y0;
    if (!(Lx > 0 && Ly > 0 && t > 0 && E > 0)) return null;
    // the bolts must span an area, or the flange (held only by the bolts) could rotate about their line
    const span = Math.max(Lx, Ly);
    const area = pts.reduce((m, p, i) => Math.max(m, ...pts.slice(i + 1).flatMap((q, j) => pts.slice(i + j + 2).map(s => Math.abs((q.x - p.x) * (s.y - p.y) - (q.y - p.y) * (s.x - p.x))))), 0);
    if (pts.length < 3 || area < 1e-3 * span * span) return null;
    // graded grid with a grid line through every bolt, so each bolt sits on a node (with stiff bolts the load
    // split is sensitive to where a bolt falls inside an element); target element size h
    const ne = opt.ne || 32, h = Math.max(Lx, Ly) / ne;
    const lines = (a0, a1, keys) => {
      const k = keys.filter(v => v > a0 + 0.25 * h && v < a1 - 0.25 * h).sort((p, q) => p - q);
      const fix = [a0];
      k.forEach(v => { if (v - fix[fix.length - 1] >= 0.25 * h) fix.push(v); });
      if (a1 - fix[fix.length - 1] < 0.25 * h && fix.length > 1) fix.pop();
      fix.push(a1);
      const out = [a0];
      for (let i = 1; i < fix.length; i++) { const m = Math.max(1, Math.round((fix[i] - fix[i - 1]) / h)); for (let s = 1; s <= m; s++) out.push(fix[i - 1] + (fix[i] - fix[i - 1]) * s / m); }
      return out;
    };
    const xs = lines(bb.x0, bb.x1, pts.map(p => p.x)), ys = lines(bb.y0, bb.y1, pts.map(p => p.y));
    const nx = xs.length - 1, ny = ys.length - 1;
    const nx1 = nx + 1, nn = nx1 * (ny + 1), two = !!base, dpn = two ? 6 : 3, nd = nn * dpn;
    const node = (i, j) => j * nx1 + i;
    const X = i => { const k = Math.floor(i); return k >= nx ? xs[nx] : xs[k] + (i - k) * (xs[k + 1] - xs[k]); };
    const Y = j => { const k = Math.floor(j); return k >= ny ? ys[ny] : ys[k] + (j - k) * (ys[k + 1] - ys[k]); };
    const cache = new Map(), elem = (i, j, nv) => {
      const a = (xs[i + 1] - xs[i]) / 2, b = (ys[j + 1] - ys[j]) / 2, key = a.toFixed(9) + ',' + b.toFixed(9) + ',' + nv;
      if (!cache.has(key)) cache.set(key, ACM.element(a, b, nv));
      return cache.get(key);
    };
    const act = [], used = new Uint8Array(nn), fOut = [], fHub = [];
    const frac = (o, i, j) => { let c = 0; for (let a = 0; a < 5; a++) for (let b = 0; b < 5; b++) if (inside(o, X(i + (a + 0.5) / 5), Y(j + (b + 0.5) / 5))) c++; return c / 25; };
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const fo = frac(outline, i, j), on = fo > 0.2;
      act.push(on); fOut.push(fo); fHub.push(frac(hub, i, j));
      if (on) [node(i, j), node(i + 1, j), node(i + 1, j + 1), node(i, j + 1)].forEach(q => { used[q] = 1; });
    }
    const Dp = tt => E * tt * tt * tt / (12 * (1 - nu * nu));
    const bw = (nx1 + 2) * dpn;
    const B = Array.from({ length: nd }, () => new Float64Array(bw + 1)), F = new Array(nd).fill(0);
    const addK = (gi, gj, v) => { if (gj >= gi) B[gi][gj - gi] += v; };
    const dofs = (i, j, off) => [node(i, j), node(i + 1, j), node(i + 1, j + 1), node(i, j + 1)].flatMap(q => [q * dpn + off, q * dpn + off + 1, q * dpn + off + 2]);
    const isHubEl = (i, j) => fHub[j * nx + i] > 0;
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      if (!act[j * nx + i]) continue;
      // stiffness in proportion to the share of the element in the outline and in the hub
      const e = j * nx + i, d = dofs(i, j, 0), D1 = fOut[e] * ((1 - fHub[e]) * Dp(t) + fHub[e] * Dp((opt.hubF || 3) * t));
      const el = elem(i, j, nu);
      for (let a = 0; a < 12; a++) for (let b = 0; b < 12; b++) addK(d[a], d[b], D1 * el.K[a][b]);
      if (two) {
        const elB = elem(i, j, base.nu);
        const db = dofs(i, j, 3), DB = fOut[j * nx + i] * base.E * Math.pow(base.t, 3) / (12 * (1 - base.nu * base.nu));
        for (let a = 0; a < 12; a++) for (let b = 0; b < 12; b++) addK(db[a], db[b], DB * elB.K[a][b] + (base.support === 'bed' ? base.ks * elB.Kf[a][b] : 0));
      }
    }
    // unused nodes are fixed; a simply supported base has w = 0 on the edge nodes of the outline
    let big = 0;
    for (let q = 0; q < nd; q++) big = Math.max(big, B[q][0]);
    big = big * 1e6 + 1;
    for (let q = 0; q < nn; q++) if (!used[q]) for (let k = 0; k < dpn; k++) B[q * dpn + k][0] += big;
    const edge = [];
    if (two && base.support === 'edges') {
      const actAt = (i, j) => i >= 0 && j >= 0 && i < nx && j < ny && act[j * nx + i];
      for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) {
        const q = node(i, j);
        if (used[q] && !(actAt(i - 1, j - 1) && actAt(i, j - 1) && actAt(i - 1, j) && actAt(i, j))) { B[q * dpn + 3][0] += big; edge.push(q); }
      }
    }
    // bolts: springs at the bolt points (interpolated with the element shape functions)
    const find = (arr, v) => { let i = 0; while (i < arr.length - 2 && v >= arr[i + 1]) i++; return i; };
    const locate = (x, y) => {
      const i = find(xs, x), j = find(ys, y);
      return { i, j, N: elem(i, j, nu).N(x - X(i + 0.5), y - Y(j + 0.5)) };
    };
    const bl = pts.map((p, n) => {
      const L = locate(p.x, p.y), df = dofs(L.i, L.j, 0), db = two ? dofs(L.i, L.j, 3) : null;
      const g = df.map((q, a) => [q, L.N[a]]).concat(two ? db.map((q, a) => [q, -L.N[a]]) : []);
      g.forEach(([qa, va]) => g.forEach(([qb, vb]) => addK(qa, qb, kb[n] * va * vb)));
      return { g, inPlate: inside(outline, p.x, p.y) && act[L.j * nx + L.i] };
    });
    // loads on the nodes of the hub, with their resultant exactly at (x_F, y_F)
    let hn = [];
    for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) if (used[node(i, j)] && inside(hub, X(i), Y(j))) hn.push({ q: node(i, j), x: X(i), y: Y(j) });
    if (!hn.length) { const L = locate(xF, yF); hn = [{ q: node(L.i, L.j), x: X(L.i), y: Y(L.j) }]; }
    const xm = hn.reduce((s, p) => s + p.x, 0) / hn.length, ym = hn.reduce((s, p) => s + p.y, 0) / hn.length;
    const Mx = Mx0 + Fz * (yF - ym), My = My0 - Fz * (xF - xm);
    const sxx = hn.reduce((s, p) => s + (p.x - xm) * (p.x - xm), 0), syy = hn.reduce((s, p) => s + (p.y - ym) * (p.y - ym), 0);
    hn.forEach(p => { F[p.q * dpn] += Fz / hn.length + (syy > 0 ? Mx * (p.y - ym) / syy : 0) - (sxx > 0 ? My * (p.x - xm) / sxx : 0); });
    if (!(syy > 0)) F[hn[0].q * dpn + 2] += Mx;
    if (!(sxx > 0)) F[hn[0].q * dpn + 1] -= My;
    const u = bandSolve(B, F, bw);
    if (!u) return null;
    const R = bl.map((b, n) => kb[n] * b.g.reduce((s, [q, v]) => s + v * u[q], 0));
    // bending stresses at the element centres (von Mises of the plate surface stresses)
    const stress = (off, tt, Ev, nv, skip) => {
      let best = { sig: 0, x: 0, y: 0 };
      const D1 = Ev * tt * tt * tt / (12 * (1 - nv * nv));
      for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
        if (!act[j * nx + i]) continue;
        const cv = elem(i, j, nv).curv(0, 0);
        const xc = X(i + 0.5), yc = Y(j + 0.5);
        if (skip(i, j, xc, yc)) continue;
        const d = dofs(i, j, off).map(q => u[q]);
        const kx = cv[0].reduce((s, v, a) => s + v * d[a], 0), ky = cv[1].reduce((s, v, a) => s + v * d[a], 0), kxy = cv[2].reduce((s, v, a) => s + v * d[a], 0);
        const mx = D1 * (kx + nv * ky), my = D1 * (ky + nv * kx), mxy = D1 * (1 - nv) * kxy;
        const sx = 6 * mx / (tt * tt), sy = 6 * my / (tt * tt), tx = 6 * mxy / (tt * tt);
        const sig = Math.sqrt(sx * sx + sy * sy - sx * sy + 3 * tx * tx);
        if (sig > best.sig) best = { sig, x: xc, y: yc, mx, my, mxy };
      }
      return best;
    };
    // nominal stresses: read t/2 away from the hub (web toe) and from the bolt-head contact, where the plate
    // solution is singular (point supports, re-entrant hub corners)
    const nearBolt = (x, y, tt) => pts.some(p => Math.hypot(x - p.x, y - p.y) < exclR + tt / 2);
    const hubOff = hub.type === 'disc' ? Object.assign({}, hub, { R: hub.R + t / 2 }) : Object.assign({}, hub, { hx: hub.hx + t / 2, hy: hub.hy + t / 2 });
    const sF = stress(0, t, E, nu, (i, j, x, y) => isHubEl(i, j) || inside(hubOff, x, y) || nearBolt(x, y, t));
    const sB = two ? stress(3, base.t, base.E, base.nu, (i, j, x, y) => nearBolt(x, y, base.t)) : null;
    const wN = Array.from({ length: nn }, (_, q) => (used[q] ? u[q * dpn] : null));
    const wB = two ? Array.from({ length: nn }, (_, q) => (used[q] ? u[q * dpn + 3] : null)) : null;
    const wBolt = bl.map(b => b.g.slice(0, 12).reduce((s, [q, v]) => s + v * u[q], 0));
    return { R, nx, ny, xs, ys, x0: bb.x0, y0: bb.y0, act, used: Array.from(used), wN, wB, wBolt, sF, sB, hubNodes: hn.length, outline, hub, outside: bl.filter(b => !b.inPlate).length, nd, bw };
  }

  // Rigid-flange (bolt group) model. In-plane: direct shear F/n plus torsion Mz·r/Σr². Out of plane:
  //  - 'centroid': joint stays closed, bending about the bolt-group centroid: Fz/n + (Mx·y/Σy² − My·x/Σx²)
  //  - 'heel': flange tips about its edge after opening (prying not included): Fz/n + M·h/Σh², h = distance to the heel line
  // Loads: forces in kN, moments in N·m (converted to N and N·mm).
  // F_z acts at (x_F, y_F); its offset adds M_x = F_z·y_F and M_y = −F_z·x_F about the centroid.
  // stiff (optional) = { k } switches the rectangular pattern to the flexible-flange model along x.
  // wts (optional, mixed bolt sizes): { k: [...], A: [...] } per bolt. Tension is shared by the joint stiffness k
  // about the stiffness-weighted centroid, shear by the stress area A about the area-weighted centroid.
  // With equal weights both reduce to the formulas above.
  function boltPattern(inp, stiff, wts) {
    const pts = patternBolts(inp), n = pts.length;
    const Fx = (+inp.patFx || 0) * 1000, Fy = (+inp.patFy || 0) * 1000, Fz = (+inp.patFz || 0) * 1000;
    const xF = (+inp.patXF || 0) - pts.cx, yF = (+inp.patYF || 0) - pts.cy;      // relative to the centroid
    const Mx0 = (+inp.patMx || 0) * 1000, My0 = (+inp.patMy || 0) * 1000, Mz = (+inp.patMz || 0) * 1000;
    const Mx = Mx0 + Fz * yF, My = My0 - Fz * xF;
    const Sx2 = pts.reduce((s, p) => s + p.x * p.x, 0), Sy2 = pts.reduce((s, p) => s + p.y * p.y, 0), Sr2 = Sx2 + Sy2;
    const Sxy = pts.reduce((s, p) => s + p.x * p.y, 0);
    // Centroid model for any pattern: F_i = F_z/n + b·x_i + c·y_i with Σx²·b + Σxy·c = −M_y and Σxy·b + Σy²·c = M_x.
    // Bolts on one line cannot carry the moment about that line: only the component along the line is shared.
    const det = Sx2 * Sy2 - Sxy * Sxy;
    let bx = 0, cy_ = 0, lineDir = null, unresisted = 0;
    const method = inp.patMethod === 'heel' ? 'heel' : 'centroid';
    const Mb = Math.hypot(Mx, My);
    const u = Mb > 0 ? { x: -My / Mb, y: Mx / Mb } : { x: 0, y: 1 };      // direction towards the tension side
    if (Sr2 > 0 && det > 1e-9 * Sr2 * Sr2) { bx = (-My * Sy2 - Mx * Sxy) / det; cy_ = (Mx * Sx2 + My * Sxy) / det; }
    else if (Sr2 > 0) {
      const th = 0.5 * Math.atan2(2 * Sxy, Sx2 - Sy2), ex = Math.cos(th), ey = Math.sin(th);
      const Ss2 = pts.reduce((s, p) => s + Math.pow(p.x * ex + p.y * ey, 2), 0);
      const k = (-My * ex + Mx * ey) / Ss2;
      bx = k * ex; cy_ = k * ey; lineDir = { x: ex, y: ey };
      unresisted = Math.abs(My * ey + Mx * ex);
    } else unresisted = Math.hypot(Mx, My);
    let c = 0, Sh2 = 0;
    if (method === 'heel') {
      const maxProj = Math.max(...pts.map(p => -(p.x * u.x + p.y * u.y)));
      if (inp.patType === 'rect') c = Math.abs(u.x) * (+inp.patLx || 0) / 2 + Math.abs(u.y) * (+inp.patLy || 0) / 2;
      else if (inp.patType === 'custom') c = maxProj + Math.max(0, +inp.patEdge || 0);   // edge distance beyond the outermost bolt
      else c = (+inp.patDf || 0) / 2;
      c = Math.max(c, maxProj);                                              // heel at least at the outermost bolt
      Sh2 = pts.reduce((s, p) => s + Math.pow(p.x * u.x + p.y * u.y + c, 2), 0);
    }
    const bolts = pts.map((p, i) => {
      let FA;
      if (method === 'heel') { const h = p.x * u.x + p.y * u.y + c; FA = Fz / n + (Sh2 > 0 ? Mb * h / Sh2 : 0); p.h = h; }
      else FA = Fz / n + bx * p.x + cy_ * p.y;
      const qx = Fx / n - (Sr2 > 0 ? Mz * p.y / Sr2 : 0), qy = Fy / n + (Sr2 > 0 ? Mz * p.x / Sr2 : 0);
      return { i: i + 1, x: p.x, y: p.y, xu: p.x + pts.cx, yu: p.y + pts.cy, h: p.h, FA, FAt: Math.max(0, FA), qx, qy, FQ: Math.hypot(qx, qy) };
    });
    const mainId = findThread(inp.thread).id;
    bolts.forEach((b, i) => { b.size = pts[i].size || mainId; b.cls = pts[i].cls || inp.cls; b.joint = pts[i].joint || inp.joint; b.stack = pts[i].stack || ''; b.type = b.size + ' ' + b.cls + ' ' + b.joint + ' ' + b.stack; });
    let weighted = null;
    if (wts) {
      const k = wts.k, A = wts.A, sum = a => a.reduce((s, v) => s + v, 0);
      const K = sum(k), xG = sum(pts.map((p, i) => k[i] * p.x)) / K, yG = sum(pts.map((p, i) => k[i] * p.y)) / K;
      const MxG = Mx - Fz * yG, MyG = My + Fz * xG;                       // moments moved to the stiffness centroid G
      let sxx = 0, syy = 0, sxy = 0;
      pts.forEach((p, i) => { const X = p.x - xG, Y = p.y - yG; sxx += k[i] * X * X; syy += k[i] * Y * Y; sxy += k[i] * X * Y; });
      const dt = sxx * syy - sxy * sxy, s2 = sxx + syy;
      let wb = 0, wc = 0, wUn = 0;
      if (s2 > 0 && dt > 1e-9 * s2 * s2) { wb = (-MyG * syy - MxG * sxy) / dt; wc = (MxG * sxx + MyG * sxy) / dt; }
      else if (s2 > 0) {
        const th = 0.5 * Math.atan2(2 * sxy, sxx - syy), ex = Math.cos(th), ey = Math.sin(th);
        const Ss2 = sum(pts.map((p, i) => k[i] * Math.pow((p.x - xG) * ex + (p.y - yG) * ey, 2)));
        const kk = (-MyG * ex + MxG * ey) / Ss2;
        wb = kk * ex; wc = kk * ey; wUn = Math.abs(MyG * ey + MxG * ex);
      } else wUn = Math.hypot(MxG, MyG);
      const Skh2 = method === 'heel' ? sum(bolts.map((b, i) => k[i] * b.h * b.h)) : 0;
      const AS = sum(A), xS = sum(pts.map((p, i) => A[i] * p.x)) / AS, yS = sum(pts.map((p, i) => A[i] * p.y)) / AS;
      const MzS = Mz - xS * Fy + yS * Fx;                                   // torsion moved to the area centroid S
      const J = sum(pts.map((p, i) => A[i] * ((p.x - xS) ** 2 + (p.y - yS) ** 2)));
      bolts.forEach((b, i) => {
        b.FAeq = b.FA; b.FQeq = b.FQ; b.k = k[i]; b.A = A[i];
        b.FA = method === 'heel' ? k[i] * Fz / K + (Skh2 > 0 ? Mb * k[i] * b.h / Skh2 : 0) : k[i] * (Fz / K + wb * (b.x - xG) + wc * (b.y - yG));
        b.FAt = Math.max(0, b.FA);
        const X = b.x - xS, Y = b.y - yS;
        b.qx = Fx * A[i] / AS - (J > 0 ? MzS * A[i] * Y / J : 0);
        b.qy = Fy * A[i] / AS + (J > 0 ? MzS * A[i] * X / J : 0);
        b.FQ = Math.hypot(b.qx, b.qy);
      });
      unresisted = method === 'centroid' ? wUn : 0;
      weighted = { K, xG, yG, MxG, MyG, sxx, syy, sxy, wb, wc, Skh2, AS, xS, yS, MzS, J };
    }
    // flexible flange as a plate (any pattern, joint closed), optionally on a flexible base
    let flex = null, plate = null;
    const wantPlate = stiff && method === 'centroid' && (inp.patType !== 'rect' || inp.patFlexModel === 'plate');
    if (wantPlate) {
      const mat = D.MATERIALS[(inp.plates && inp.plates[0] && inp.plates[0].mat) || 'S235'] || D.MATERIALS.S235;
      const t = +inp.patFt > 0 ? +inp.patFt : Math.max(0, +(inp.plates && inp.plates[0] && inp.plates[0].t) || 0);
      const xs = pts.map(p => p.x), ys = pts.map(p => p.y);
      const xmin = Math.min(...xs), xmax = Math.max(...xs), ymin = Math.min(...ys), ymax = Math.max(...ys);
      let outline, hub;
      const hubA = +inp.patHubX > 0 ? +inp.patHubX : 0, hubB = +inp.patHubY > 0 ? +inp.patHubY : 0;
      if (inp.patType === 'circle') {
        const R = Math.max(+inp.patDf || 0, (+inp.patPCD || 0) + 2 * (+inp.patEdge || 15)) / 2;
        outline = { type: 'disc', x0: 0, y0: 0, R };
        hub = { type: 'disc', x0: xF, y0: yF, R: (hubA || 0.6 * (+inp.patPCD || 0)) / 2, auto: !hubA };
      } else {
        const ed = inp.patType === 'rect' ? 0 : Math.max(0, +inp.patEdge || 15);
        const ox = inp.patType === 'rect' ? 0 : (xmin + xmax) / 2, oy = inp.patType === 'rect' ? 0 : (ymin + ymax) / 2;
        const hxO = inp.patType === 'rect' && +inp.patLx > 0 ? +inp.patLx / 2 : (xmax - xmin) / 2 + (ed || Math.max(15, (+inp.patSx || 0) / 2));
        const hyO = inp.patType === 'rect' && +inp.patLy > 0 ? +inp.patLy / 2 : (ymax - ymin) / 2 + (ed || Math.max(15, (+inp.patSy || 0) / 2));
        outline = { type: 'rect', x0: ox, y0: oy, hx: hxO, hy: hyO };
        hub = { type: 'rect', x0: xF, y0: yF, hx: (hubA || 0.4 * Math.max(xmax - xmin, 20)) / 2, hy: (hubB || 0.4 * Math.max(ymax - ymin, 20)) / 2, auto: !hubA && !hubB };
      }
      let base = null;
      if (inp.patBase === 'edges' || inp.patBase === 'bed') {
        const lastP = inp.plates && inp.plates[inp.plates.length - 1];
        const bm = D.MATERIALS[inp.joint === 'nut' ? (lastP && lastP.mat) || 'S235' : inp.tapMat || 'S235'] || D.MATERIALS.S235;
        const bt = +inp.patBt > 0 ? +inp.patBt : (inp.joint === 'nut' ? +(lastP && lastP.t) || 0 : +inp.partT || +inp.engage || 0);
        base = { t: bt, E: bm.E, nu: 0.3, mat: bm, support: inp.patBase, ks: Math.max(0, +inp.patKs || 0) };
      }
      const kb = pts.map((p, i) => (wts ? wts.k[i] : stiff.k));
      if (t > 0 && (!base || (base.t > 0 && (base.support !== 'bed' || base.ks > 0)))) {
        const fp = flexPlate(pts, { outline, hub, t, E: mat.E, nu: 0.3, kb, Fz, Mx0, My0, xF, yF, base, exclR: Math.max(stiff.dW ? stiff.dW / 2 : 0, 1) });
        if (fp) {
          plate = Object.assign(fp, { t, mat, E: mat.E, base, fAllow: mat.Rp || mat.Rm, brittle: !mat.Rp,
            bAllow: base ? base.mat.Rp || base.mat.Rm : null, kb });
          bolts.forEach((bo, i) => { bo.FArigid = bo.FA; bo.FA = fp.R[i]; bo.FAt = Math.max(0, bo.FA); });
        }
      }
    }
    if (!plate && stiff && inp.patType === 'rect' && method === 'centroid' && inp.patFlexModel !== 'plate') {
      const mat = D.MATERIALS[(inp.plates && inp.plates[0] && inp.plates[0].mat) || 'S235'] || D.MATERIALS.S235;
      const t = +inp.patFt > 0 ? +inp.patFt : Math.max(0, +(inp.plates && inp.plates[0] && inp.plates[0].t) || 0);
      const b = +inp.patLy > 0 ? +inp.patLy : (Math.max(...pts.map(p => p.y)) - Math.min(...pts.map(p => p.y)) + 2 * (+inp.patSy || 20));
      const half = Math.max((+inp.patLx || 0) / 2, ...pts.map(p => Math.abs(p.x)), Math.abs(xF));
      const EI = mat.E * b * t * t * t / 12;
      const fb = flexBeam(pts, { k: stiff.k, EI, Fz, My: My0, xF, half });
      if (fb) {
        const W = b * t * t / 6, sig = fb.Mmax / W;
        flex = Object.assign(fb, { t, b, E: mat.E, EI, k: stiff.k, half, W, sig, mat, fAllow: mat.Rp || mat.Rm, brittle: !mat.Rp });
        bolts.forEach((bo, i) => {
          const c = fb.cols.find(q => q.idx.includes(i));
          bo.FArigid = bo.FA;
          bo.FA = c.R / c.idx.length + (Sy2 > 0 ? Mx * bo.y / Sy2 : 0);
          bo.FAt = Math.max(0, bo.FA);
        });
      }
    }
    const critA = bolts.reduce((a, b) => (b.FA > a.FA ? b : a), bolts[0]);
    let critQ = bolts.reduce((a, b) => (b.FQ > a.FQ ? b : a), bolts[0]);
    if (critA.FQ >= critQ.FQ * (1 - 1e-9)) critQ = critA;          // ties: report the max-tension bolt
    const ratio = Math.min(1, Math.max(0, +inp.patR || 0));
    const rigidMax = flex || plate ? Math.max(0, ...bolts.map(b => b.FArigid)) : null;
    return { n, bolts, method, Fx, Fy, Fz, Mx, My, Mz, Mx0, My0, xF, yF, Sx2, Sy2, Sxy, Sr2, Sh2, det, bx, cy: cy_, lineDir, unresisted,
      custom: inp.patType === 'custom', cx0: pts.cx, cy0: pts.cy, bad: pts.bad, c, u, Mb, critA, critQ, flex, plate, rigidMax, weighted, mainId,
      FAmax: Math.max(0, critA.FA), FQmax: critQ.FQ, ratio, sameBolt: critA.FQ >= critQ.FQ * (1 - 1e-9),
      compression: bolts.some(b => b.FA < 0) };
  }

  // Input for checking another bolt type of a mixed pattern: length-type inputs that scale with the bolt
  // (engagement, custom hole) are scaled by d; a given torque belongs to the main bolt, so the other types are
  // tightened to the utilisation ν instead; insert outer threads fall back to their defaults for another size.
  // Another joint type uses the same stack of parts (see jointParts).
  function sizeInput(inp, size, extra, cls, joint, plates) {
    if (plates) inp = Object.assign({}, inp, { plates: plates.map(p => Object.assign({}, p)) });
    const d1 = findThread(size).d, f = d1 / findThread(inp.thread).d;
    const o = Object.assign({}, inp, { thread: size, patOn: false }, cls ? { cls } : {});
    if (+inp.engage > 0) o.engage = +inp.engage * f;
    if (inp.holeFit === 'custom' && +inp.dhCustom > 0) o.dhCustom = +inp.dhCustom * f;
    if (f !== 1) { o.insD = ''; o.insP = ''; }
    if (size !== findThread(inp.thread).id) { o.ownDim = false; o.boltForm = 'full'; }   // own dimensions and bolt shape belong to the main thread
    if (inp.mode === 'torque') o.mode = 'nu';
    if (joint && joint !== inp.joint) Object.assign(o, jointParts(inp, joint, d1));
    if (o.joint === 'helicoil') o.engage = (parseFloat(inp.hcLen) || 1.5) * d1;
    return Object.assign(o, extra || {});
  }

  // The same stack of parts with another joint type. Through-bolt (nut) → screw joint: the last clamped part
  // becomes the threaded part (its material, thread depth = its thickness, at most 1.5·d for a plain tapped hole).
  // Screw joint → through-bolt: the threaded part is clamped as well, with the thickness it had before a switch
  // (partT), otherwise as thick as the engagement.
  function jointParts(inp, joint, d) {
    const plates = (inp.plates || []).map(p => Object.assign({}, p));
    const esvFrom = inp.joint !== 'nut', esvTo = joint !== 'nut';
    const o = { joint };
    if (!esvFrom && esvTo) {
      if (plates.length >= 2) {
        const last = plates.pop();
        o.plates = plates; o.tapMat = last.mat;
        o.engage = joint === 'tapped' ? Math.min(+last.t || 0, 1.5 * d) : +last.t || 0;
        o.partT = +last.t || 0;
      } else o.jointError = 'needs at least two clamped parts in section 2 (the last one becomes the threaded part)';
    } else if (esvFrom && !esvTo) {
      const t = +inp.partT > 0 ? +inp.partT : Math.max(+inp.engage || 0, d);   // thickness kept from a switch, else the engagement
      o.plates = plates.concat([{ mat: inp.tapMat || 'S235', t }]);
    }
    return o;
  }

  // ---------------- main ----------------
  const BAD_POINTS = bad => 'Custom bolt positions: line ' + bad.join(', ') + ' could not be read and is ignored. Enter x, y in mm, one bolt per line, optionally followed by a size and a property class such as M6, 12.9.';
  function calculate(inp) {
    const issues = [];
    const add = (level, text) => issues.push({ level, text });
    // Bolt pattern: the most loaded bolt (envelope of max tension and max shear) is checked as the single bolt.
    let pat = null;
    if (inp.patOn) {
      const pts0 = patternBolts(inp);
      if (!pts0.length) {                    // custom positions with no readable line yet
        if (pts0.bad.length) add('warn', BAD_POINTS(pts0.bad));
        add('error', 'The bolt pattern needs at least two bolts: enter one bolt per line as x, y (mm).');
        return { valid: false, issues };
      }
      let stiff = null;
      const wantFlex = !!inp.patFlex;
      if (wantFlex && inp.patMethod !== 'heel') {
        // joint stiffness of one bolt from a plain single-bolt run (closed joint: bolt and parts in parallel)
        const one = calculate(Object.assign({}, inp, { patOn: false, pryOn: false, eccOn: false, nasa: false, FAmax: 0, FAmin: 0, FQ: 0 }));
        if (one.valid) stiff = { k: 1 / one.res.deltaS + 1 / one.res.deltaP, deltaS: one.res.deltaS, deltaP: one.res.deltaP, dW: one.dW };
      }
      // mixed bolt types (custom positions with a size and/or property class per line): weights from each type's
      // joint stiffness and stress area, and a full check of every type under its own highest loads
      const mainId = findThread(inp.thread).id, mainType = mainId + ' ' + inp.cls + ' ' + inp.joint + ' ';
      const ptsS = patternBolts(inp);
      const stk = parseStacks(inp.patStacks, inp.plates);
      const typeOf = p => (p.size || mainId) + ' ' + (p.cls || inp.cls) + ' ' + (p.joint || inp.joint) + ' ' + (p.stack || '');
      const types = [...new Set(ptsS.map(typeOf))];
      const split = t => { const q = t.split(' '); return { size: q[0], cls: q[1], joint: q[2], stack: q[3] || '' }; };
      const platesOf = q => (q.stack ? stk.stacks[q.stack] : null);
      if (inp.patType === 'custom') {
        if (stk.bad.length) add('warn', 'Part stacks: line ' + stk.bad.join(', ') + ' could not be read and is ignored. Write name: material thickness, material thickness (e.g. boss: 6082T6 8, S235 12); a thickness alone keeps the material of section 2.');
        const unknown = [...new Set(ptsS.filter(p => p.stack && !stk.stacks[p.stack]).map(p => '@' + p.stack))];
        if (unknown.length) add('error', 'Bolt pattern: the part stack ' + unknown.join(', ') + ' is not defined. Add it to the part stacks, e.g. ' + unknown[0].slice(1) + ': S235 10, S235 20.');
      }
      const mixed = inp.patType === 'custom' && (types.length > 1 || types[0] !== mainType);
      let wts = null, plain = null;
      if (mixed && ptsS.length >= 2) {
        plain = {};
        types.forEach(t => { const q = split(t); if (q.stack && !platesOf(q)) { plain[t] = { valid: false, issues: [] }; return; } const si = sizeInput(inp, q.size, { pryOn: false, eccOn: false, nasa: false, FAmax: 0, FAmin: 0, FQ: 0 }, q.cls, q.joint, platesOf(q)); plain[t] = si.jointError ? { valid: false, issues: [{ level: 'error', text: si.jointError }] } : calculate(si); });
        if (types.every(t => plain[t].valid)) {
          const kOf = t => 1 / plain[t].res.deltaS + 1 / plain[t].res.deltaP;
          wts = { k: ptsS.map(p => kOf(typeOf(p))), A: ptsS.map(p => plain[typeOf(p)].g.As) };
        }
      }
      pat = boltPattern(inp, stiff, wts);
      if (stiff) pat.stiff = stiff;
      if (mixed) {
        pat.mixed = true;
        const clsOrder = Object.keys(D.BOLT_CLASSES), jOrder = Object.keys(JOINT_LABEL);
        pat.mixedSize = new Set(ptsS.map(p => p.size || mainId)).size > 1 || !ptsS.some(p => (p.size || mainId) === mainId);
        pat.mixedClass = new Set(ptsS.map(p => p.cls || inp.cls)).size > 1 || !ptsS.some(p => (p.cls || inp.cls) === inp.cls);
        pat.mixedJoint = new Set(ptsS.map(p => p.joint || inp.joint)).size > 1 || !ptsS.some(p => (p.joint || inp.joint) === inp.joint);
        pat.mixedStack = ptsS.some(p => p.stack);
        pat.stacks = stk.stacks;
        const labelOf = q => q.size + ' ' + q.cls + (pat.mixedJoint ? ' · ' + JOINT_LABEL[q.joint] : '') + (pat.mixedStack ? ' · ' + (q.stack ? '@' + q.stack : 'section 2 parts') : '');
        pat.bolts.forEach(b => { b.label = labelOf(b); });
        pat.groups = types.map(t => {
          const q = split(t), bs = pat.bolts.filter(b => b.type === t);
          const FA = Math.max(0, ...bs.map(b => b.FA)), FQ = Math.max(0, ...bs.map(b => b.FQ));
          return { type: t, label: labelOf(q), size: q.size, cls: q.cls, joint: q.joint, stack: q.stack, plates: platesOf(q) || inp.plates, d: findThread(q.size).d, main: t === mainType, bolts: bs, n: bs.length, FAmax: FA, FQmax: FQ,
            k: plain && plain[t].valid ? 1 / plain[t].res.deltaS + 1 / plain[t].res.deltaP : NaN, As: plain && plain[t].valid ? plain[t].g.As : NaN };
        }).sort((a, b) => a.d - b.d || (a.size < b.size ? -1 : a.size > b.size ? 1 : clsOrder.indexOf(a.cls) - clsOrder.indexOf(b.cls)) || jOrder.indexOf(a.joint) - jOrder.indexOf(b.joint) || (a.stack < b.stack ? -1 : a.stack > b.stack ? 1 : 0));
        const mg = pat.groups.find(g => g.main);
        if (mg) { pat.FAmax = mg.FAmax; pat.FQmax = mg.FQmax; pat.critA = mg.bolts.reduce((a, b) => (b.FA > a.FA ? b : a), mg.bolts[0]); pat.critQ = mg.bolts.reduce((a, b) => (b.FQ > a.FQ ? b : a), mg.bolts[0]); pat.sameBolt = pat.critA === pat.critQ || pat.critA.FQ >= pat.critQ.FQ * (1 - 1e-9); if (pat.sameBolt) pat.critQ = pat.critA; }
        else add('warn', 'Mixed bolts: no bolt in the pattern is the ' + labelOf(split(mainType)) + ' from sections 1–3' + (pat.mixedStack ? ' with the section 2 parts' : '') + ', so the detailed results are for that bolt under the highest load of the pattern. Each bolt type used is checked in the table of the bolt pattern card; open one with “Check in detail”.');
        // full check of every other type under its own worst loads
        pat.groups.filter(g => !g.main).forEach(g => {
          if (g.stack && !platesOf(g)) { g.r = { valid: false, issues: [] }; return; }
          const si = sizeInput(inp, g.size, { FAmax: g.FAmax / 1000, FAmin: pat.ratio * g.FAmax / 1000, FQ: g.FQmax / 1000 }, g.cls, g.joint, platesOf(g));
          const sub = si.jointError ? { valid: false, issues: [{ level: 'error', text: si.jointError }] } : calculate(si);
          g.r = sub; g.input = si;
          if (!sub.valid) { add('error', g.label + ' bolts in the pattern: ' + ((sub.issues[0] || {}).text || 'no valid result')); return; }
          const bad = sub.checks.find(c => c.status === 'error'), warnC = sub.checks.find(c => c.status === 'warn');
          const badI = sub.issues.find(i => i.level === 'error');
          if (bad || badI) add('error', g.label + ' bolts in the pattern (' + g.n + '×) fail: ' + (bad ? bad.id + ' ' + bad.label : badI.text) + '. Open them with “Check in detail”.');
          else if (sub.status === 'warn') add('warn', g.label + ' bolts in the pattern (' + g.n + '×) need a check: ' + (warnC ? warnC.id + ' ' + warnC.label : (sub.issues.find(i => i.level === 'warn') || {}).text) + '.');
        });
        if (inp.mode === 'torque' && pat.groups.some(g => !g.main)) add('info', 'Mixed bolts: the given torque applies to the ' + labelOf(split(mainType)) + ' bolts. The other bolt types are checked tightened to ν = ' + fmtN((+inp.nu || 0.9) * 100, 0) + ' % with their own torque (see the table).');
        if (pat.mixedClass && new Set(pat.groups.map(g => g.size)).size < pat.groups.length) add('info', 'Bolts of the same size but different property class look alike. Mark them (head marking, colour) and keep them apart in assembly, so a weaker bolt cannot end up in a position checked for a stronger one.');
      }
      if (wantFlex && !pat.flex && !pat.plate) add('warn', inp.patType === 'rect' && inp.patFlexModel !== 'plate'
        ? 'Flexible flange: needs a rectangular pattern with at least two bolt columns along x, the centroid model (joint closed) and a flange thickness. The rigid model is used.'
        : 'Plate flange: needs at least three bolts not on one line, the centroid model (joint closed), a flange thickness' + (inp.patBase && inp.patBase !== 'rigid' ? ', a base thickness' + (inp.patBase === 'bed' ? ' and a bedding modulus k<sub>s</sub>' : '') : '') + '. The rigid model is used.');
      if (pat.plate) {
        const PL = pat.plate;
        if (PL.outside) add('warn', 'Plate flange: ' + PL.outside + ' bolt(s) lie outside the flange outline; enlarge the flange size.');
        if (PL.hub.auto) add('info', 'Plate flange: the load enters through a stiff ' + (PL.hub.type === 'disc' ? 'hub of Ø ' + fmtN(2 * PL.hub.R, 0) : 'web footprint of ' + fmtN(2 * PL.hub.hx, 0) + ' × ' + fmtN(2 * PL.hub.hy, 0)) + ' mm (estimated); enter the real hub or web size for a better result.');
        if (PL.base && PL.base.support === 'edges') add('info', 'Flexible base: the base plate is simply supported along the flange outline. A base that is supported further out bends more.');
      }
      inp = Object.assign({}, inp, { FAmax: pat.FAmax / 1000, FAmin: pat.ratio * pat.FAmax / 1000, FQ: pat.FQmax / 1000 });
      if (pat.n < 2) add('error', 'The bolt pattern needs at least two bolts' + (pat.custom ? ': enter one bolt per line as x, y (mm).' : '.'));
      if (pat.bad && pat.bad.length) add('warn', BAD_POINTS(pat.bad));
      if (pat.method === 'centroid' && pat.unresisted > 1e-6 * (Math.abs(pat.Mx) + Math.abs(pat.My) + 1)) add('warn', 'Bolt pattern: all bolts lie on one line, so the moment about that line (' + fmtN(pat.unresisted / 1000, 1) + ' N·m) cannot be carried by bolt tension in the centroid model. It must be taken by contact at the flange edge: use the heel model or add bolts off the line.');
      if (!pat.sameBolt && pat.FQmax > 0 && pat.FAmax > 0) add('info', 'Bolt pattern: the highest tension (bolt ' + pat.critA.i + ') and the highest shear (bolt ' + pat.critQ.i + ') are on different bolts. Both maxima are applied to one bolt, which is conservative.');
      if (pat.method === 'centroid' && pat.compression && pat.Mb > 0) add('info', 'Bolt pattern: bending is taken about the bolt-group centroid, which assumes the joint stays closed (check that the residual clamp load stays positive). For a joint that may open, or for ultimate loads, use the heel model.');
    }
    const own = k => (inp.ownDim && +inp[k] > 0 ? +inp[k] : 0);   // own bolt dimensions; empty = standard
    const th0 = findThread(inp.thread), P0 = own('dimP');
    const th = P0 ? Object.assign({}, th0, { P: P0, label: 'M' + fmtN(th0.d) + ' × ' + fmtN(P0) }) : th0;
    const g = threadGeometry(th.d, th.P);
    const d = g.d;
    const sz = D.SIZES[d];
    // bolt shape: necked-down shank of length lT, bore through the whole bolt
    const necked = inp.boltForm === 'necked' || inp.boltForm === 'both', hollow = inp.boltForm === 'hollow' || inp.boltForm === 'both';
    const dNk = necked && +inp.neckD > 0 ? Math.min(d, +inp.neckD) : 0;
    const di = hollow && +inp.bore > 0 ? Math.min(0.9 * Math.min(g.d3, dNk || d), +inp.bore) : 0;
    const form = dNk || di ? { necked: dNk > 0, hollow: di > 0, dT: dNk, di } : null;
    weakSection(g, dNk, di);
    const stud = inp.head === 'stud';
    const bc = boltClass(inp.cls, d);
    const ES = bc.E;
    const esv = inp.joint !== 'nut';
    const sized = (o, dw) => (dw ? Object.assign({}, o, { dw, own: true }, o.s ? { s: Math.max(o.s, dw) } : { dk: Math.max(o.dk, dw) }) : o);
    // Head. Countersunk: 90° cone, flush with the surface. Its bearing face is the cone between the hole and the smallest head diameter;
    // the projected area carries the axial force, so p = F / A_projected as for a flat head. By ISO 10642 the head only has to carry
    // 80 % of the breaking load of the thread.
    const csk = inp.head === 'csk', headF = csk ? 0.8 : 1;
    const list = csk ? D.CSK_HEADS : inp.head === 'flange' ? D.FLANGE_HEADS : null;
    if (list && !list[d]) return { valid: false, issues: [{ level: 'error', text: csk ? 'Countersunk screws are listed from M2 to M20 (ISO 10642). Choose another head or thread size.' : 'Flange-head bolts are listed from M5 to M20 (EN 1665). Choose another head or thread size.' }] };
    const ownDw = own('dimDw');
    const head = stud ? Object.assign({ stud }, sized(sz.hex, ownDw), { k: sz.hex.m + 2 * g.P })   // a nut with two pitches of thread above it
      : !list ? sized(inp.head === 'shcs' ? sz.shcs : sz.hex, ownDw)
      : Object.assign({}, list[d], ownDw ? { dw: ownDw, own: true } : {}, csk ? { csk, dkt: Math.max(list[d].dkt, ownDw) } : { dc: Math.max(list[d].dc, ownDw) });
    const dW = head.dw;
    const holeIdx = { fine: 0, medium: 1, coarse: 2 }[inp.holeFit] ?? 1;
    const dh = inp.holeFit === 'custom' && inp.dhCustom > d ? +inp.dhCustom : sz.hole[holeIdx];
    let nut = esv ? sz.hex : sized(sz.hex, own('dimNutDw')); // ISO 4032 nut
    if (!esv && own('dimNutM')) nut = Object.assign({}, nut, { m: own('dimNutM'), own: true });

    // ---- prying of a T-stub or angle flange (Douty & McGuire elastic formula, as in Kulak, Fisher & Struik) ----
    //   Q/T = (1/2 − w·t⁴/(30·a·b²·A_b)) / ((a/b)·(a/(3b) + 1) + w·t⁴/(6·a·b²·A_b)),   a ≤ 1.25·b
    // a: bolt to flange edge (prying contact), b: bolt to web face / bend line, w: flange width per bolt, t: flange thickness.
    // The prying force adds to the external axial load on the bolt (as in ECSS-E-HB-32-23A).
    let pry = null;
    if (inp.pryOn) {
      const firstPlateMat = D.MATERIALS[(inp.plates && inp.plates[0] && inp.plates[0].mat) || 'S235'] || D.MATERIALS.S235;
      const t = +inp.pryT > 0 ? +inp.pryT : Math.max(0, +(inp.plates && inp.plates[0] && inp.plates[0].t) || 0);
      const a = Math.max(0, +inp.pryA || 0), b = Math.max(0, +inp.pryB || 0), w = Math.max(0, +inp.pryW || 0);
      if (a <= 0 || b <= 0 || w <= 0 || t <= 0) add('error', 'Prying: enter the edge distance a, the distance to the web b, the flange width per bolt w and the flange thickness t.');
      else {
        const aEff = Math.min(a, 1.25 * b);
        const Ab = g.A0;
        const X = w * Math.pow(t, 4) / (aEff * b * b * Ab);
        const raw = (0.5 - X / 30) / ((aEff / b) * (aEff / (3 * b) + 1) + X / 6);
        const ratio = Math.max(0, raw);
        const T = (+inp.FAmax || 0) * 1000, Q = ratio * T;
        const Mbolt = Q * aEff, Mweb = Math.abs(T * b - Q * aEff);
        const wNet = Math.max(1e-6, w - dh);
        const sigBolt = 6 * Mbolt / (wNet * t * t), sigWeb = 6 * Mweb / (w * t * t);
        const brittle = firstPlateMat.Rp === null || firstPlateMat.Rp === undefined;
        const fAllow = brittle ? firstPlateMat.Rm : firstPlateMat.Rp;
        pry = { a, aEff, b, w, t, Ab, X, raw, ratio, T, Q, Mbolt, Mweb, wNet, sigBolt, sigWeb, mat: firstPlateMat, fAllow, brittle };
        inp = Object.assign({}, inp, { FAmax: (+inp.FAmax || 0) * (1 + ratio), FAmin: (+inp.FAmin || 0) * (1 + ratio) });
        if (a > 1.25 * b) add('info', 'Prying: the edge distance a is limited to 1.25·b = ' + fmtN(1.25 * b, 1) + ' mm, as is usual for the prying formula (a longer edge does not reduce prying further).');
        if (ratio > 0) add('info', 'Prying raises the axial load on the bolt by ' + fmtN(ratio * 100, 0) + ' % (Q = ' + fmtN(Q / 1000, 2) + ' kN on T = ' + fmtN(T / 1000, 2) + ' kN). A thicker flange or a bolt closer to the web reduces it.');
        else add('info', 'Prying: the flange is stiff enough that no prying force develops (Q = 0).');
        if (brittle) add('warn', 'Prying: the flange material (' + firstPlateMat.label + ') is brittle; flange bending is checked against R<sub>m</sub>. Avoid prying in cast iron flanges.');
      }
    }
    const fr = D.FRICTION[inp.friction] || D.FRICTION['oxide-oil'];
    const muGmin = fr.custom ? +inp.muGmin : fr.muG[0];
    const muGmax = fr.custom ? +inp.muGmax : fr.muG[1];
    const muKmin = fr.custom ? +inp.muKmin : fr.muK[0];
    const muKmax = fr.custom ? +inp.muKmax : fr.muK[1];
    const meth = D.TIGHTENING[inp.method] || D.TIGHTENING['tw-table'];
    const aA = inp.aA > 0 ? +inp.aA : meth.aA;
    const torqueMethod = ['tw-test', 'tw-table', 'power', 'impact'].includes(inp.method);

    // ---- layers of the clamped part (washers included) ----
    const washerAny = inp.washer && inp.washer !== 'none' ? (inp.washer === '7093' ? sz.w7093 : sz.w7089) : null;
    const washer = csk ? null : washerAny;   // under the head
    const wg = D.WASHER_GRADES[inp.washerGrade] || D.WASHER_GRADES['200HV'];
    const layers = [];
    // ---- locking element under the head (on top of the flat washer, if any) ----
    const lockKey = D.LOCKING[inp.lock] ? inp.lock : 'none';
    const lockDef = D.LOCKING[lockKey];
    let lock = null;
    if (stud) add('info', 'Stud: only one nut is tightened, the one at the top of the drawing. Secure the other end, so that the stud does not turn with it.');
    if (csk) {
      add('info', 'Countersunk head: calculated as a 90° head that sits flush with the surface. It centres itself, so the holes must line up exactly.');
      if (washerAny) add('info', 'No washer fits under a countersunk head. The chosen washer only counts under the nut.');
    }
    if (csk && ['split', 'conical', 'wedge'].includes(lockKey)) add('warn', lockDef.short + ' cannot be used under a countersunk head, so it is left out of the calculation.');
    else if (lockKey === 'split' || lockKey === 'conical' || lockKey === 'wedge') {
      const ls_ = (D.LOCK_SIZES[d] || {})[lockKey];
      if (!ls_) add('warn', lockDef.short + ': no size for M' + fmtN(d) + ' in the library, so it is left out of the calculation.');
      else {
        const lm = bc.stainless ? { E: 193000, alpha: 16e-6 } : { E: 206000, alpha: 11.5e-6 };
        const conical = lockKey === 'conical';
        lock = { key: lockKey, def: lockDef, t: conical ? ls_[2] : ls_[0], D: conical ? ls_[0] : ls_[1], d1: sz.w7089[0], E: lm.E, alpha: lm.alpha };
        if (conical) { lock.h = ls_[1]; lock.travel = ls_[1] - ls_[2]; lock.Fflat = ls_[3]; lock.c = lock.Fflat / lock.travel; }
        layers.push({ kind: 'washer', lock: true, t: lock.t, E: lock.E, alpha: lock.alpha, label: lockDef.short, D: lock.D, d1: lock.d1 });
      }
    }
    if (washer) layers.push({ kind: 'washer', t: washer[2], E: wg.E, alpha: wg.alpha, label: 'Washer ISO ' + inp.washer, D: washer[1], d1: washer[0] });
    (inp.plates || []).forEach((p, i) => {
      const m = D.MATERIALS[p.mat] || D.MATERIALS.S235;
      layers.push({ kind: 'plate', t: Math.max(0, +p.t || 0), E: m.E, alpha: m.alpha, mat: p.mat, m, label: 'Part ' + (i + 1) + ': ' + m.label });
    });
    const nutWasher = !esv && washerAny && inp.washerNut;
    if (nutWasher) layers.push({ kind: 'washer', t: washerAny[2], E: wg.E, alpha: wg.alpha, label: 'Washer under nut', D: washerAny[1], d1: washerAny[0] });
    const plates = layers.filter(l => l.kind === 'plate');
    // countersunk: the clamp length counts from the mean depth of the conical bearing face; the part keeps its full thickness t0
    const cut = csk ? { depth: Math.max(0, (head.dkt - dh) / 2), zm: Math.max(0, (head.dkt - (dW + dh) / 2) / 2) } : null;
    if (cut && plates.length && plates[0].t > 0) {
      if (plates[0].t < cut.depth) return { valid: false, issues: [{ level: 'error', text: 'The countersink is ' + fmtN(cut.depth, 1) + ' mm deep, so part 1 must be at least that thick. It is ' + fmtN(plates[0].t, 2) + ' mm.' }] };
      plates[0].t0 = plates[0].t; plates[0].cut = cut.zm; plates[0].t -= cut.zm;
    }
    const lK = layers.reduce((s, l) => s + l.t, 0);
    if (!plates.length || lK <= 0) {
      return { valid: false, issues: [{ level: 'error', text: 'Add at least one clamped part with a thickness.' }] };
    }
    const EP = lK / layers.reduce((s, l) => s + l.t / l.E, 0);
    const alphaP = layers.reduce((s, l) => s + l.alpha * l.t, 0) / lK;

    // ---- R1: tightening factor (input) ----
    // ---- R5 / R13: assembly preload and tightening torque (independent of the resilience) ----
    const dhb = lock ? lock.d1 : washer ? washer[0] : dh;   // bore under the head bearing face
    if (!(dW > Math.max(dh, dhb))) return { valid: false, issues: [{ level: 'error', text: 'The ' + (stud ? 'nut' : 'head') + ' must be wider than the hole: its bearing diameter is ' + fmtN(dW, 2) + ' mm, the hole ' + fmtN(Math.max(dh, dhb), 2) + ' mm.' }] };
    if (!esv && !(nut.dw > (nutWasher ? washerAny[0] : dh))) return { valid: false, issues: [{ level: 'error', text: 'The nut must be wider than the hole: its bearing diameter is ' + fmtN(nut.dw, 2) + ' mm, the hole ' + fmtN(nutWasher ? washerAny[0] : dh, 2) + ' mm.' }] };
    // conical bearing face: the normal force is F / sin 45°, and so is the friction torque
    const DKm = (dW + dhb) / 2 / (csk ? Math.SQRT1_2 : 1);
    const Kmin = torqueK(g, muGmin, muKmin, DKm);
    const Kmax = torqueK(g, muGmax, muKmax, DKm);
    const nu = Math.min(1, Math.max(0.1, +inp.nu || 0.9));
    const FMzulNu = FMzul(g, bc.Rp, nu, muGmin);
    let FMmax, MA;
    if (inp.mode === 'torque' && +inp.MA > 0) {
      MA = +inp.MA * 1000;
      FMmax = MA / Kmin;
    } else {
      FMmax = FMzulNu;
      MA = FMmax * Kmin;
    }
    const FMatMuMax = MA / Kmax;
    let FMmin = FMmax / aA;
    if (torqueMethod) FMmin = Math.min(FMmin, FMatMuMax);
    const torqueParts = {
      pitch: 0.16 * g.P / Kmin, thread: 0.58 * g.d2 * muGmin / Kmin, head: muKmin * DKm / 2 / Kmin,
    };

    // ---- R3: bolt resilience ----
    const lG = 0.5 * d;
    const lSK = stud ? lG : (inp.head === 'shcs' || csk ? 0.4 : 0.5) * d;
    const ls = Math.min(Math.max(0, +inp.shank || 0), lK);
    const lT = dNk ? Math.min(Math.max(0, +inp.neckL || 0), lK - ls) : 0;
    const lGew = lK - ls - lT;
    let EM, lM;
    if (!esv) { EM = ES; lM = 0.4 * d; }
    else if (inp.joint === 'insert') { EM = 205000; lM = 0.33 * d; }
    else { EM = (D.MATERIALS[inp.tapMat] || D.MATERIALS.S235).E; lM = 0.33 * d; }
    // a bore takes its area from every section of the bolt. Stud: the tightened nut replaces the head, δ_G + δ_M as at the other end.
    const AN = g.AN - g.hole, Ad3 = g.Ad3 - g.hole;
    const dSK = stud ? lG / (ES * Ad3) + 0.4 * d / (ES * g.AN) : lSK / (ES * AN);
    const dShank = ls / (ES * AN);
    const dNeck = lT ? lT / (ES * (PI / 4 * dNk * dNk - g.hole)) : 0;
    const dGew = lGew / (ES * Ad3);
    const dG = lG / (ES * Ad3);
    const dM = lM / (EM * g.AN);
    // Conical spring washer: a spring in series with the bolt (linear secant to the flat point, an estimate).
    // If even F_M,max stays below its flat load it is a spring in every state; otherwise it is solid at assembly
    // and only becomes a spring once settling has brought the force down to F_flat (see the embedding below).
    const dC = lock && lock.key === 'conical' ? 1 / lock.c : 0;
    const springAlways = !!(lock && lock.key === 'conical' && FMmax < lock.Fflat);
    const deltaS0 = dSK + dShank + dNeck + dGew + dG + dM;
    const deltaS = deltaS0 + (springAlways ? dC : 0);

    // ---- plate resilience ----
    const DA = +inp.DA > 0 ? +inp.DA : 0;
    if (DA > 0 && DA <= dh) add('error', 'The outer diameter of the clamped parts D<sub>A</sub> must be larger than the hole.');
    const pr = plateResilience(dW, dh, lK, DA > dh ? DA : 0, EP, esv);
    const deltaP = pr.delta;

    // ---- R3: load factor ----
    const n = Math.min(1, Math.max(0, inp.n ?? 0.5));
    // tapped thread joints: the tapped region also gives way under the load, δ_PZu = (w − 1)·δ_M (VDI 2230, 2014 and later)
    const dPzu = esv ? dM : 0;
    const PhiK = (deltaP + dPzu) / (deltaS + deltaP);
    let Phi = n * PhiK;

    // ---- eccentric clamping and loading (VDI 2230 Part 1, joint still closed) ----
    // Signs: s_sym (bolt axis) and a (load line) measured from the axis of the symmetric deformation body
    // (centre of the interface), positive towards the edge U where the joint would open first; u = distance to U.
    let ecc = null;
    if (inp.eccOn) {
      const cT = Math.max(0, +inp.eccC || 0), bT = Math.max(0, +inp.eccB || 0);
      if (cT <= 0 || bT <= 0) add('error', 'Eccentric case: enter the interface length c<sub>T</sub> and width b<sub>T</sub>.');
      else {
        const ssym = +inp.eccS || 0, aL = +inp.eccA || 0;
        const u = +inp.eccU > 0 ? +inp.eccU : cT / 2;
        const AD = bT * cT - PI / 4 * dh * dh;                                   // interface area
        const IBT = bT * Math.pow(cT, 3) / 12 - PI / 64 * Math.pow(dh, 4);       // its moment of inertia
        // equivalent bending inertia of the deformation body: cylinder with the same axial resilience as δ_P
        const Aers = lK / (EP * deltaP);
        const Ders = Math.sqrt(4 * Aers / PI + dh * dh);
        const Iers = PI / 64 * (Math.pow(Ders, 4) - Math.pow(dh, 4));
        const IBauto = !(+inp.eccI > 0);
        const IBers = IBauto ? Math.min(Iers, IBT) : +inp.eccI;
        const betaP = lK / (EP * IBers);                                        // bending resilience of the parts
        const dPstar = deltaP + ssym * ssym * betaP;                            // eccentric clamping
        const dPss = deltaP + ssym * aL * betaP;                                // eccentric loading
        const PhiEn = n * (dPss + dPzu) / (deltaS + dPstar);
        // (necked or hollow bolts: referred to the weakest section, d_0 and d_i, in place of d_S)
        // bending substitute length of the bolt referred to d_S (bending stiffness ∝ d⁴). Keep d_S here: with it the bending
        // factor below equals the full β_P/β_S calculation (B5 with Ī_Bers = 101 370 mm⁴: 10.84 MPa). The printed 12.5 MPa
        // comes from a shortcut that mixes d_3 and d_S.
        const I0 = Math.pow(g.d0, 4) - Math.pow(g.di, 4), r4 = (x, solid) => I0 / (Math.pow(x, 4) - (solid ? 0 : Math.pow(g.di, 4)));
        const lers = (stud ? lSK * r4(g.d3) + 0.4 * d * r4(d, true) : lSK * r4(d)) + ls * r4(d) + (lT ? lT * r4(dNk) : 0) + lGew * r4(g.d3) + lG * r4(g.d3) + lM * r4(d, true);
        ecc = { cT, bT, ssym, a: aL, u, uAuto: !(+inp.eccU > 0), AD, IBT, Aers, Ders, Iers, IBers, IBauto, betaP, dPstar, dPss, PhiEn, PhiCon: n * PhiK, dP: deltaP, lers,
          MB: (+inp.eccMB || 0) * 1000 };
        Phi = PhiEn;
        if (Math.abs(ssym) > cT / 2 || Math.abs(aL) > cT) add('warn', 'Eccentric case: s<sub>sym</sub> or a lies outside the interface c<sub>T</sub>; check the geometry and the sign convention.');
        if (PhiEn < 0) add('warn', 'Eccentric case: the load factor Φ<sub>en</sub>* is negative (the load relieves the bolt); check the signs of s<sub>sym</sub> and a.');
        if (inp.pryOn) add('info', 'Prying and the eccentric case both describe a bending flange: using both counts the effect twice. Use one of them.');
      }
    }
    const deltaPe = ecc ? ecc.dPstar : deltaP;   // resilience of the parts for temperature changes (eccentric clamping)

    // ---- R4: preload changes: embedding and temperature ----
    const shear = (+inp.FQ || 0) > 0;
    const emb = D.EMBEDDING[inp.rough] || D.EMBEDDING.medium;
    const ev = shear ? emb.shear : emb.axial;
    const nThread = 1 + (stud ? 1 : 0) + (inp.joint === 'helicoil' || inp.joint === 'insert' ? 1 : 0);
    const nBear = esv ? 1 : 2;
    const nLockExtra = lock ? (lock.def.extraInterfaces || 0) : 0;   // split ends / cam faces: one more face
    const nInter = (esv ? layers.length : layers.length - 1) + nLockExtra;
    const fZum = nThread * ev[0] + nBear * ev[1] + nInter * ev[2];
    const fZ = fZum / 1000;
    // F_Z = f_Z/(δ_S + δ_P) with the centric δ_P, also for eccentric clamping (published B5: 8 µm/(1.130 + 0.259) = 5756 N).
    // Preload lost to embedding, evaluated at F_M,min (the case that matters for the residual clamp load).
    const FZ0 = fZ / (deltaS0 + deltaP);                // without any spring effect
    let FZ = fZ / (deltaS + deltaP);
    let springStage = null;
    if (lock && lock.key === 'conical' && !springAlways) {
      const stiff = deltaS0 + deltaP;
      const fToFlat = Math.max(0, FMmin - lock.Fflat) * stiff;   // settling taken while the washer is still flat
      if (fZ > fToFlat) {
        FZ = Math.max(0, FMmin - lock.Fflat) + (fZ - fToFlat) / (stiff + dC);
        springStage = { fToFlat };
      } else FZ = fZ / stiff;
    }
    const dT = +inp.dT || 0;
    const dFth = lK * (alphaP - bc.alpha) * dT / (deltaS + deltaPe); // + = preload gain
    const thLoss = Math.max(0, -dFth), thGain = Math.max(0, dFth);

    // ---- R2: required clamp load ----
    const FAmax = (+inp.FAmax || 0) * 1000;
    const FAmin = Math.min(FAmax, (+inp.FAmin || 0) * 1000);
    const FQ = (+inp.FQ || 0) * 1000;
    const muT = +inp.muT || 0.15;
    const qF = Math.max(1, Math.round(+inp.qF || 1));
    const SGreq = +inp.SGreq || 1.2;
    const FKQ = FQ > 0 ? FQ * SGreq / (qF * muT) : 0;
    const FKextra = (+inp.FKmin || 0) * 1000;
    // eccentric case: clamp load needed so that the joint does not open on one side (VDI 2230 F_KA)
    let FKA = 0;
    if (ecc) {
      const den = ecc.IBT / ecc.AD + ecc.ssym * ecc.u;
      FKA = den > 0 ? Math.max(0, (FAmax * (ecc.a * ecc.u - ecc.ssym * ecc.u) + ecc.MB * ecc.u) / den) : Infinity;
      ecc.FKA = FKA; ecc.den = den;
      if (!(den > 0)) add('error', 'Eccentric case: I<sub>BT</sub>/A<sub>D</sub> + s<sub>sym</sub>·u must be positive; the bolt is too far from the opening edge for this model.');
    }
    const FKerf = Math.max(FKQ, FKextra, isFinite(FKA) && !(ecc && inp.eccOpen) ? FKA : 0);
    const FPA = (1 - Phi) * FAmax;
    const FSA = Phi * FAmax;
    let FMerf = FKerf + FPA + FZ + thLoss;

    // ---- assembly stress (utilisation during tightening) ----
    const Wp = PI / 16 * (Math.pow(g.d0, 4) - Math.pow(g.di, 4)) / g.d0;
    const MG = FMmax * g.d2 / 2 * (g.P / (PI * g.d2) + 1.155 * muGmin);
    const sigM = FMmax / g.A0;
    const tauM = MG / Wp;
    // utilisation consistent with VDI eq. R5 (torsion with the partly plastic factor 3/2 instead of 2)
    const FM100 = FMzul(g, bc.Rp, 1.0, muGmin);
    const nuActual = FMmax / FM100;
    const sigRedM = nuActual * bc.Rp;

    // ---- R6 / R8: working stress ----
    let FSmax = FMmax + FSA + thGain;
    let sigZ = FSmax / g.A0;
    const ktau = 0.5;
    let sigRedB = Math.sqrt(sigZ * sigZ + 3 * Math.pow(ktau * tauM, 2));
    let SF = bc.Rp / sigRedB;

    // ---- residual clamp load, opening, slipping ----
    const FVmin = FMmin - FZ - thLoss;
    let FKRmin = FVmin - FPA;
    const FKRlin = FKRmin;
    let SG = FQ > 0 ? FKRmin * qF * muT / FQ : Infinity;

    // ---- R9: fatigue (alternating stress) ----
    // eccentric loading: tension plus bending in the bolt, σ_SAb = [1 + (a/Φ_en* − s_sym)·(l_K/l_ers)·(E_S/E_P)·π·d_S³/(8·Ī_Bers)]·Φ_en*·F_A/A_S
    // A bending moment M_B rises and falls with the axial load, as in the opened joint below: it moves the load line to
    // a + M_B/F_A,max. Equation (186) leaves it out (F. Ruoss, hexagon.de/rs/vdi2230f.htm). The small share that s_sym
    // turns into bolt tension is not modelled; the bending is not reduced for it.
    let bendFactor = 1;
    const aBend = ecc ? ecc.a + (FAmax > 0 ? ecc.MB / FAmax : 0) : 0;
    if (ecc && Math.abs(Phi) > 1e-9) {
      bendFactor = 1 + (aBend / Phi - ecc.ssym) * (lK / ecc.lers) * (ES / EP) * g.A0 * g.d0 / (2 * ecc.IBers);   // π·d_S³/8 = A_S·d_S/2
      ecc.bendFactor = bendFactor;
      ecc.sigSAbo = bendFactor * Phi * FAmax / g.A0; ecc.sigSAbu = bendFactor * Phi * FAmin / g.A0;
      ecc.sigSAo = Phi * FAmax / g.A0;
    }
    let sigA = Math.abs(bendFactor * Phi * (FAmax - FAmin) / (2 * g.A0));
    // moment without an axial load: it is taken to come and go between 0 and M_B
    if (ecc && !(FAmax > 0)) sigA = Math.abs(ecc.betaP * ecc.MB * ES * g.d0 / (2 * ecc.lers)) / 2;
    if (ecc) ecc.aBend = aBend;
    const sigASV = 0.85 * (150 / d + 45);
    const F02 = g.A0 * bc.Rp;
    let FSm = FMmax + Phi * (FAmax + FAmin) / 2;

    // ---- opened eccentric joint (beyond the opening limit F_Aab) ----
    // Up to F_Aab the VDI 2230 linear relations hold. Beyond it the interface opens at U and only a shrinking
    // contact zone towards the tipping edge V carries the clamp load, so the bolt force rises faster and tends to
    // the lever law F_S = F_A·ξ_A/ξ_B about V. The opened branch uses an elastic no-tension interface (rigid flange
    // on an elastic layer over c_T × b_T with the axial resilience δ_P, linear pressure, no tension), joined to the
    // VDI branch at F_Aab: F_S = F_V + Φ_en*·F_Aab + [F_S,int(F_A) − F_S,int(F_Aab)]. A bending moment M_B moves the
    // load line to a + M_B/F_A,max (load and moment grow together).
    if (ecc && isFinite(FKA) && ecc.den > 0 && FAmax > 0) {
      const cT = ecc.cT, xi0 = cT - ecc.u, xiB = xi0 + ecc.ssym;
      const aEff = ecc.a + ecc.MB / FAmax, xiA = xi0 + aEff;
      const dn = (1 - Phi) + ecc.u * (aEff - ecc.ssym) / ecc.den;
      const FabOf = FV => (dn > 0 ? FV / dn : Infinity);
      if (xiB > 0 && xiB < cT) {
        const kb = 1 / (deltaP * cT);                 // k·b, k = 1/(δ_P·A_D) per area, b = A_D/c_T
        // contact state for a compressive resultant N with moment Mv about V: w(ξ) = w0 − θ·ξ, ξ from V
        const state = (N, Mv) => {
          const e = Mv / N;
          if (e >= cT / 3 && e <= 2 * cT / 3) {
            const A1 = N / kb, A2 = Mv / kb;
            const th = (A1 * cT / 2 - A2) * 12 / Math.pow(cT, 3);
            return { w0: (A1 + th * cT * cT / 2) / cT, th, x: cT };
          }
          if (e < cT / 3) { const x = 3 * e, th = 2 * N / (kb * x * x); return { w0: th * x, th, x }; }
          const x = 3 * (cT - e), th = -2 * N / (kb * x * x);
          return { w0: th * (cT - x), th, x };
        };
        const solveW = (FV, FA) => {
          const s0 = state(FV, FV * xiB), C0 = FV * deltaS + s0.w0 - s0.th * xiB;
          const R = FS => { const s = state(FS - FA, FS * xiB - FA * xiA); return { r: FS * deltaS + s.w0 - s.th * xiB - C0, s }; };
          let lo = Math.max(FA, FA * xiA / xiB, xiA < cT ? FA * (cT - xiA) / (cT - xiB) : FA) * (1 + 1e-12) + 1e-9, hi = lo + FV + FA + 1;
          while (R(hi).r < 0 && hi < 1e12) hi *= 2;
          for (let i = 0; i < 200; i++) { const m = (lo + hi) / 2; if (R(m).r < 0) lo = m; else hi = m; }
          const FS = (lo + hi) / 2, s = R(FS).s;
          return { FS, th: s.th, x: s.x, gapU: Math.max(0, -(s.w0 - s.th * cT)), s0 };
        };
        // bolt bending: rotation of the head against the nut = bending of the parts β_P·M_P (VDI, M_P = F_A·a − ΔF_S·s_sym)
        // plus, once open, the tilt of the flange about the contact zone
        const kBend = ES * g.d0 / (2 * ecc.lers);
        const MP = (FA, dFS) => FA * aEff - dFS * ecc.ssym;
        const curve = (FV, FA) => {
          const Fab = FabOf(FV);
          if (!(FA > Fab)) return { FS: FV + Phi * FA, sig: bendFactor * Phi * FA / g.A0, open: false, Fab };
          const W = solveW(FV, FA), Wab = solveW(FV, Fab);
          const FS = FV + Phi * Fab + (W.FS - Wab.FS);
          const sigB = (bendFactor - 1) * Phi * Fab / g.A0 + kBend * (ecc.betaP * (MP(FA, FS - FV) - MP(Fab, Phi * Fab)) + (W.th - Wab.th));
          return { FS, sig: (FS - FV) / g.A0 + sigB, open: true, Fab, x: W.x, gapU: W.gapU - Wab.gapU };
        };
        const oMin = curve(FVmin, FAmax), oMax = curve(FMmax, FAmax);
        const eo = ecc.open = { xiA, xiB, aEff, lever: xiA / xiB, FabMin: FabOf(FVmin), FabMax: FabOf(FMmax), atMin: oMin, atMax: oMax,
          allowed: !!inp.eccOpen, sigAlin: sigA, FSmaxLin: FSmax };
        if (oMax.open) {
          FSmax = oMax.FS + thGain;
          sigZ = FSmax / g.A0;
          sigRedB = Math.sqrt(sigZ * sigZ + 3 * Math.pow(ktau * tauM, 2));
          SF = bc.Rp / sigRedB;
        }
        if (oMin.open) {
          // contact force left at the tipping side (the joint does not lift off as a whole while ξ_A > ξ_B)
          FKRmin = oMin.FS - FAmax;
          FMerf = FKerf + FMmin - FKRmin;
          SG = FQ > 0 ? FKRmin * qF * muT / FQ : Infinity;
          const lo = curve(FVmin, FAmin);
          sigA = Math.abs(oMin.sig - lo.sig) / 2;
          FSm = FMmax + (curve(FMmax, FAmax).FS + curve(FMmax, FAmin).FS) / 2 - FMmax;
          // sample the bolt force curve at F_V,min for the chart
          const top = Math.max(FAmax, eo.FabMin) * 1.25, pts = [];
          for (let i = 0; i <= 40; i++) { const FA = top * i / 40; pts.push({ FA, FS: curve(FVmin, FA).FS }); }
          eo.curve = pts; eo.top = top;
        }
      } else ecc.open = { outside: true, FabMin: FabOf(FVmin) };
    }
    const sigASG = Math.max(sigASV, (2 - FSm / F02) * sigASV);
    // limited life (VDI 2230 R9): between 10⁴ and N_D = 2·10⁶ load cycles the limit is σ_AS·(N_D/N_z)^(1/3), rolled after heat treatment ^(1/6).
    // The 1/3 and the range are confirmed by T. Roth et al., Tech. Mech. 44 (2024) 122; the 1/6 is the more cautious of the two.
    const ND = 2e6, NMIN = 1e4, lifeExp = inp.rolledAfter ? 1 / 6 : 1 / 3, sigASinf = inp.rolledAfter ? sigASG : sigASV;
    const cycles = +inp.cycles > 0 && +inp.cycles < ND ? +inp.cycles : 0;   // 0: endless life
    const life = cycles ? { N: cycles, Nz: Math.max(NMIN, cycles), k: Math.pow(ND / Math.max(NMIN, cycles), lifeExp) } : null;
    const sigAS = sigASinf * (life ? life.k : 1);
    const SD = sigA > 0 ? sigAS / sigA : Infinity;
    const SDreq = 1.2;
    // load cycles for which S_D just reaches the required value
    if (life && sigA > 0) life.Nmax = SDreq * sigA > sigASinf ? ND * Math.pow(sigASinf / (SDreq * sigA), 1 / lifeExp) : Infinity;

    // ---- R7: surface pressure ----
    const Fpress = Math.max(FMmax, FSmax);
    const pressures = [];
    const pushP = (where, dOut, dIn, mat, pG, est) => {
      const Ap = PI / 4 * (dOut * dOut - dIn * dIn);
      const p = Fpress / Ap;
      pressures.push({ where, dOut, dIn, Ap, p, pG, Sp: pG / p, mat, est });
    };
    const firstPlate = plates[0];
    const lastPlate = plates[plates.length - 1];
    if (lock) {
      // the hardened lock washer spreads the head load a little; it bears on the flat washer or the first part
      const De = Math.min(lock.D, dW + 2 * lock.t);
      if (washer) pushP(lock.def.short + ' on washer', De, washer[0], wg.label, wg.pG, wg.est);
      else pushP(lock.def.short + ' on ' + firstPlate.m.label, De, dh, firstPlate.m.label, firstPlate.m.pG, firstPlate.m.est);
    }
    if (washer) {
      if (!lock) pushP((stud ? 'Tightened nut' : 'Head') + ' on washer', dW, washer[0], wg.label, wg.pG, wg.est);
      const De = Math.min(washer[1], dW + 2 * washer[2]);
      pushP('Washer on ' + firstPlate.m.label, De, dh, firstPlate.m.label, firstPlate.m.pG, firstPlate.m.est);
    } else if (!lock) {
      pushP((stud ? 'Tightened nut on ' : 'Head on ') + firstPlate.m.label, dW, dh, firstPlate.m.label, firstPlate.m.pG, firstPlate.m.est);
    }
    if (!esv) {
      if (nutWasher) {
        pushP('Nut on washer', nut.dw, washerAny[0], wg.label, wg.pG, wg.est);
        const De = Math.min(washerAny[1], nut.dw + 2 * washerAny[2]);
        pushP('Washer on ' + lastPlate.m.label, De, dh, lastPlate.m.label, lastPlate.m.pG, lastPlate.m.est);
      } else {
        pushP('Nut on ' + lastPlate.m.label, nut.dw, dh, lastPlate.m.label, lastPlate.m.pG, lastPlate.m.est);
      }
    }

    // ---- thread stripping ----
    const Fbreak = (esv ? RM_MAX : 1) * g.A0 * bc.Rm;   // the bolt breaks at its weakest section
    const tauBS = 0.6 * bc.Rm;
    const ASGSper = PI * g.D1 * (0.5 + (g.d2 - g.D1) * TAN30 / g.P); // bolt thread, per mm
    const ASGMper = (dd, PP, D2) => PI * dd * (0.5 + (dd - D2) * TAN30 / PP); // internal thread, per mm
    const strip = { modes: [], strict: esv };
    // tapped holes and inserts: strength with the smallest overlap that the tolerances allow
    const mode = (key, label, tau, perA, C, meff, offset) => strip.modes.push({ key, label, F: tau * perA * meff * C, tau, A: perA * meff, C, per: tau * perA * C, offset });
    const TL = threadLimits(d, g.P);
    const MZU = 2 * g.P; // incomplete threads at both ends: 2·P, eq. (213) of VDI 2230-1:2015 (the 2014 edition had 1.2·P)
    const perM = (L, PP) => PI * L.dmin * (0.5 + (L.dmin - L.D2max) * TAN30 / PP);
    // bolt thread: it shears at the minor diameter D_1 of the internal thread. Eq. (213) prints d_min instead, reported as an
    // error by A. Kroker (hexagon.de/rs/vdi2230kroker.pdf): keep D_1.
    const perS = PI * TL.D1max * (0.5 + (TL.d2min - TL.D1max) * TAN30 / g.P);
    const ratioRS = tauM => (d * (g.P / 2 + (d - g.d2) * TAN30) * tauM) / (g.D1 * (g.P / 2 + (g.d2 - g.D1) * TAN30) * tauBS);
    if (esv) strip.limits = TL;
    let Le; // thread engagement length of the bolt
    if (!esv) {
      Le = nut.m;
      const meff = Le - g.P;
      const sd = nut.s / d;
      const C1 = Math.min(1, Math.max(0.5, 3.8 * sd - sd * sd - 2.61));
      const tauBM = 0.6 * bc.Rm; // nut of matching property class
      strip.meff = meff; strip.C1 = C1;
      strip.modes.push({ key: 'nut', label: 'Nut thread (ISO 4032, matching class)', F: tauBM * ASGMper(d, g.P, g.D2) * meff * C1 * C3, tau: tauBM, A: ASGMper(d, g.P, g.D2) * meff });
      strip.modes.push({ key: 'bolt', label: 'Bolt thread', F: tauBS * ASGSper * meff * C3, tau: tauBS, A: ASGSper * meff });
    } else {
      const pm = D.MATERIALS[inp.tapMat] || D.MATERIALS.S235;
      const tauBM = pm.ftau * pm.Rm;
      Le = Math.max(0, +inp.engage || 0);
      strip.parent = pm;
      if (inp.joint === 'tapped') {
        const meff = Math.max(0, Le - MZU);
        strip.meff = meff; strip.mzu = 2;
        const RS = ratioRS(tauBM);
        strip.RS = RS;
        mode('parent', 'Internal thread in ' + pm.label, tauBM, perM(TL, g.P), facC3(RS), meff, MZU);
        mode('bolt', 'Bolt thread', tauBS, perS, facC2(RS), meff, MZU);
      } else if (inp.joint === 'helicoil') {
        // STI tapped hole for the coil: major diameter about d + 1.3 P, same pitch
        const dO = d + 1.299 * g.P, PO = g.P;
        const meffO = Math.max(0, Le - 0.5 * PO);
        const meffI = Math.max(0, Le - 0.5 * g.P);
        strip.dO = dO; strip.PO = PO; strip.meff = meffI; strip.meffO = meffO; strip.mzu = 0.5;
        mode('parent', 'STI thread in ' + pm.label + ' (coil outer flanks)', tauBM, perM(threadLimits(dO, PO), PO), 0.897, meffO, 0.5 * PO);
        mode('bolt', 'Bolt thread in the coil', tauBS, perS, 0.897, meffI, 0.5 * g.P);
      } else {
        const dO = +inp.insD > d ? +inp.insD : d + 4;
        const PO = +inp.insP > 0 ? +inp.insP : 1.5;
        const meffO = Math.max(0, Le - PO);
        const meffI = Math.max(0, Le - MZU);
        strip.mzu = 2;
        const tauIns = 0.6 * 800; // steel insert body
        strip.dO = dO; strip.PO = PO; strip.meff = meffI; strip.meffO = meffO;
        const RS = ratioRS(tauIns);
        mode('parent', 'Outer thread M' + fmtN(dO) + '×' + fmtN(PO) + ' in ' + pm.label, tauBM, perM(threadLimits(dO, PO), PO), 0.897, meffO, PO);
        mode('insert', 'Inner thread of the steel insert', tauIns, perM(TL, g.P), facC3(RS), meffI, MZU);
        mode('bolt', 'Bolt thread in the insert', tauBS, perS, facC2(RS), meffI, MZU);
      }
    }
    const weakest = strip.modes.reduce((a, b) => (b.F < a.F ? b : a));
    strip.weakest = weakest;
    strip.Fbreak = Fbreak;
    strip.ratio = weakest.F / Fbreak;
    // engagement length for which every thread outlasts the strongest bolt
    if (esv && strip.modes.every(m => m.per > 0)) strip.LeReq = Math.max(...strip.modes.map(m => Fbreak / m.per + m.offset));

    // ---- bolt length ----
    let lenInfo;
    if (!esv) {
      const lReq = lK + (cut ? cut.zm : 0) + nut.m + 2 * g.P + (stud ? head.k : 0);
      lenInfo = { lReq, lStd: stdLengthAtLeast(lReq), note: stud ? 'clamp length + two nuts + 2 pitches protrusion at each end' : csk ? 'flush surface to nut + nut height + 2 pitches protrusion' : 'clamp length + nut height + 2 pitches protrusion' };
    } else if (stud) {
      const lReq = lK + Le + head.k;
      lenInfo = { lReq, lStd: stdLengthAtLeast(lReq), note: 'whole stud: clamp length + engagement length + nut height + 2 pitches protrusion' };
    } else {
      const top = lK + (cut ? cut.zm : 0), lReq = top + Le;   // a countersunk screw is measured with its head
      const lStd = stdLengthAtMost(lReq + 0.5);
      lenInfo = { lReq, lStd, note: csk ? 'flush surface to thread + engagement length (choose the hole depth deeper than the bolt end)' : 'clamp length + engagement length (choose the hole depth deeper than the bolt end)' };
      if (lStd && lReq - lStd > 0.25 * Le) add('info', 'No standard length matches exactly: a ' + lStd + ' mm bolt gives ' + fmtN(lStd - top) + ' mm engagement.');
    }

    // ---------------- bolt shear and hole bearing, in case the parts slip (VDI 2230 R12) ----------------
    // The slip plane is not known, so the worst one counts. Every friction interface is a shear plane with F_Q / q_F.
    // Shear: τ_B = 0.6·R_m; the thread section A_d3 unless the plain shank reaches the last interface. External tension at the same
    // time: (F_A / (R_m·A_S))² + (F_Q / (q_F·τ_B·A_τ))² ≤ 1, as an ellipse like NASA-STD-5020 (preload is relieved before fracture).
    // Bearing: EN 1993-1-8 table 3.4, F_b = 2.5·α_b·R_m·d·t with α_b = min(1, e_1/(3·d_h), R_m,bolt/R_m); 0.8 for oversized holes.
    const capA = Math.min(headF * g.As, g.A0), Aweak = Math.min(Ad3, dNk ? PI / 4 * dNk * dNk - g.hole : Infinity);   // tension; shear across thread or neck
    let sb = null;
    if (FQ > 0) {
      const perPlane = FQ / qF, tauB = 0.6 * bc.Rm;
      const end = layers.lastIndexOf(plates[plates.length - 1]);
      const depth = esv || plates.length < 2 ? lK : layers.slice(0, end).reduce((s, l) => s + l.t, 0);   // head to the last interface
      const inShank = !stud && +inp.shank >= depth - 1e-9, At = inShank ? AN : Aweak;
      const Fs = tauB * At, Rs = perPlane / Fs, Rt = Math.max(0, FAmax) / (capA * bc.Rm);
      const over = dh - d > (d <= 24 ? 2 : 3) + 1e-9 ? 0.8 : 1, e1 = +inp.edgeE > 0 ? +inp.edgeE : 0;
      const bear = (m, t, hole, F, over) => {
        const soft = m.Rp === null || m.Rp === undefined || !!m.polymer || !!m.pcb;   // brittle or polymer: no plastic reserve, R_m·d·t at most
        const ab = Math.min(1, e1 ? e1 / (3 * hole) : 1, bc.Rm / m.Rm), k = Math.min(2.5 * ab, soft ? 1 : 2.5) * over;
        return { m, t, hole, F, soft, ab, over, k, Fb: k * m.Rm * d * t, S: k * m.Rm * d * t / F };
      };
      // one interface: the outermost part on either side is the weakest grouping; two or more: inner parts take load from both faces
      // countersunk: the part counts with its thickness less half the countersink (EN 1993-1-8 table 3.4)
      const parts = plates.map((p, i) => bear(p.m, p.cut ? p.t0 - cut.depth / 2 : p.t, dh, perPlane * (qF > 1 && i > 0 && (esv || i < plates.length - 1) ? 2 : 1), over))
        .filter((p, i) => qF > 1 || i === 0 || (!esv && i === plates.length - 1));
      if (esv) parts.push(bear(strip.parent || (D.MATERIALS[inp.tapMat] || D.MATERIALS.S235), Le, d, perPlane, 1));
      const worst = parts.filter(p => p.t > 0).reduce((a, b) => (b.S < a.S ? b : a));
      sb = { perPlane, tauB, depth, inShank, At, Fs, Rs, Rt, SA: 1 / Math.hypot(Rs, Rt), SAreq: 1.1, parts, worst, SL: worst.S, SLreq: 1.25, e1 };
    }

    // ---------------- checks ----------------
    const checks = [];
    const ck = (id, label, value, limit, ok, warn, unit, safety) => {
      const status = ok ? 'ok' : (warn ? 'warn' : 'error');
      checks.push({ id, label, value, limit, status, unit, safety });
      return status;
    };
    ck('R5', 'Assembly utilisation ν (equivalent stress / R<sub>p0.2</sub>)', nuActual * 100, '≤ 100 %', nuActual <= 0.905 || (inp.mode !== 'torque' && nuActual <= 1.0001), nuActual <= 1.0, '%');
    ck('R2', 'Minimum assembly preload F<sub>M,min</sub> ≥ F<sub>M,erf</sub>', FMmin / 1000, '≥ ' + fmtN(FMerf / 1000, 2) + ' kN', FMmin >= FMerf, false, 'kN', FMmin / FMerf);
    ck('R10', 'Residual clamp load F<sub>KR,min</sub> ' + (ecc && ecc.open && ecc.open.atMin && ecc.open.atMin.open ? '(contact force at the tipping side, opened joint)' : '(joint must not open)'), FKRmin / 1000, '> 0', FKRmin > 0, false, 'kN');
    if (FQ > 0) ck('R12', 'Safety against slipping S<sub>G</sub>', SG, '≥ ' + fmtN(SGreq, 2), SG >= SGreq, SG >= 1.0, '', SG);
    if (sb) {
      // second line of defence: a failure is an error only when friction does not hold either
      ck('Shear', 'Bolt shear if the parts slip S<sub>A</sub>', sb.SA, '≥ ' + fmtN(sb.SAreq, 2), sb.SA >= sb.SAreq, sb.SA >= 1 || SG >= 1, '', sb.SA);
      ck('Bearing', 'Hole bearing if the parts slip: ' + sb.worst.m.label, sb.SL, '≥ ' + fmtN(sb.SLreq, 2), sb.SL >= sb.SLreq, sb.SL >= 1 || SG >= 1, '', sb.SL);
    }
    if (csk) { const cap = capA * bc.Rp; ck('Head', 'Countersunk head strength F<sub>S,max</sub> ≤ 0.8·R<sub>p0.2</sub>·A<sub>S</sub>', Fpress / 1000, '≤ ' + fmtN(cap / 1000, 2) + ' kN', Fpress <= cap, Fpress <= capA * bc.Rm, 'kN', cap / Fpress); }
    ck('R8', 'Working stress safety S<sub>F</sub> = R<sub>p0.2</sub> / σ<sub>red,B</sub>', SF, '≥ 1.0', SF >= 1.0, false, '', SF);
    if (sigA > 0) ck('R9', 'Fatigue safety S<sub>D</sub> = σ<sub>AS</sub> / σ<sub>a</sub>', SD, '≥ ' + SDreq, SD >= SDreq, SD >= 1.0, '', SD);
    for (const p of pressures) ck('R7', 'Surface pressure: ' + p.where, p.p, '≤ ' + fmtN(p.pG, 0) + ' MPa', p.Sp >= 1.0, p.Sp >= 0.9, 'MPa', p.Sp);
    if (pat && pat.plate) {
      const PL = pat.plate;
      ck('Pattern', 'Flange plate bending (plate model): σ<sub>v,max</sub> outside hub and bolt heads', PL.sF.sig, '≤ ' + (PL.brittle ? 'R<sub>m</sub> ' : 'R<sub>p</sub> ') + fmtN(PL.fAllow, 0) + ' MPa', PL.sF.sig <= PL.fAllow, false, 'MPa', PL.sF.sig > 0 ? PL.fAllow / PL.sF.sig : undefined);
      if (PL.sB) ck('Pattern', 'Base plate bending (flexible base): σ<sub>v,max</sub> outside bolt heads', PL.sB.sig, '≤ ' + fmtN(PL.bAllow, 0) + ' MPa', PL.sB.sig <= PL.bAllow, false, 'MPa', PL.sB.sig > 0 ? PL.bAllow / PL.sB.sig : undefined);
    }
    if (pat && pat.flex) {
      const fx = pat.flex;
      ck('Pattern', 'Flange bending (flexible flange): σ = M<sub>max</sub> / W', fx.sig, '≤ ' + (fx.brittle ? 'R<sub>m</sub> ' : 'R<sub>p</sub> ') + fmtN(fx.fAllow, 0) + ' MPa', fx.sig <= fx.fAllow, false, 'MPa', fx.sig > 0 ? fx.fAllow / fx.sig : undefined);
    }
    if (ecc && isFinite(FKA)) ck('R10', 'No one-sided opening: F<sub>KR,min</sub> ≥ F<sub>KA</sub> (eccentric)' + (inp.eccOpen ? ', opening allowed' : ''), FKRlin / 1000, '≥ ' + fmtN(FKA / 1000, 2) + ' kN', FKRlin >= FKA, !!inp.eccOpen, 'kN', FKA > 0 ? FKRlin / FKA : undefined);
    // ---- plastic T-stub models (ultimate limit state, per bolt = half a T-stub or one angle leg) ----
    if (pry && (inp.pryUlt === 'en' || inp.pryUlt === 'aisc' || inp.pryUlt === 'both')) {
      const gam = +inp.pryGamma > 0 ? +inp.pryGamma : 1.5;
      const T = pry.T, Fed = gam * T, fy = pry.mat.Rp, fu = pry.mat.Rm, t = pry.t, w = pry.w;
      const ult = pry.ult = { gam, Fed };
      if (pry.brittle || !(fy > 0) || !(fu > 0)) add('warn', 'Plastic T-stub models need a ductile flange with a yield strength; ' + pry.mat.label + ' has none, so they are skipped.');
      else {
        if (inp.pryUlt === 'en' || inp.pryUlt === 'both') {
          // EN 1993-1-8 Table 6.2, method 1, l_eff,1 = l_eff,2 = w; m = b − 0.8·r (r = fillet radius or 0.8·√2·a_w for a weld)
          const gM0 = 1.0, gM2 = 1.25, k2 = csk ? 0.63 : 0.9;
          const r = Math.max(0, +inp.pryR || 0), m = Math.max(1e-6, pry.b - 0.8 * r), n = Math.min(pry.a, 1.25 * m);
          const Mpl = 0.25 * w * t * t * fy / gM0;
          const FtRd = k2 * bc.Rm * g.A0 / gM2;
          const kHead = stud ? 0.84 * d : inp.head === 'shcs' ? d : csk ? 0 : 0.65 * d;
          const kNut = inp.joint === 'nut' ? 0.84 * d : Math.max(+inp.engage || 0, d);
          const Lb = lK + (kHead + kNut) / 2;
          const LbStar = 8.8 * Math.pow(m, 3) * g.A0 / (w * Math.pow(t, 3));
          const prying = Lb <= LbStar;
          const modes = prying
            ? [{ id: '1', label: 'Mode 1: flange yields completely', F: 2 * Mpl / m }, { id: '2', label: 'Mode 2: bolt fails with flange yielding', F: (Mpl + n * FtRd) / (m + n) }, { id: '3', label: 'Mode 3: bolt fails', F: FtRd }]
            : [{ id: '1-2', label: 'Modes 1–2 without prying: flange yields', F: Mpl / m }, { id: '3', label: 'Mode 3: bolt fails', F: FtRd }];
          const gov = modes.reduce((a, b) => (b.F < a.F ? b : a));
          ult.en = { m, n, r, Mpl, FtRd, Lb, LbStar, prying, modes, gov, FRd: gov.F, util: Fed / gov.F };
          if (n < pry.a && pry.a > 1.25 * m) add('info', 'T-stub (EN 1993-1-8): the edge distance is limited to n = 1.25·m = ' + fmtN(n, 1) + ' mm.');
        }
        if (inp.pryUlt === 'aisc' || inp.pryUlt === 'both') {
          // AISC Manual Part 9 (16th ed., LRFD): prying with the flange checked against F_u
          const phi = 0.75, phiF = 0.9, db = d;
          const Ab = PI / 4 * db * db, B = phi * Math.min(0.75 * bc.Rm * Ab, csk || form ? capA * bc.Rm : Infinity);     // φ·F_nt·A_b, F_nt = 0.75·F_u (AISC 360 Table J3.2)
          const bp = pry.b - db / 2, ap = Math.min(pry.a, 1.25 * pry.b) + db / 2, rho = bp / ap, delta = 1 - dh / w;
          if (bp <= 0 || delta <= 0) add('warn', 'AISC prying: b must exceed d/2 and the flange width per bolt must exceed the hole; check is skipped.');
          else {
            const tc = Math.sqrt(4 * B * bp / (phiF * w * fu));
            const al = ((tc / t) * (tc / t) - 1) / (delta * (1 + rho));
            const Tav = al < 0 ? B : B * Math.pow(t / tc, 2) * (1 + delta * Math.min(al, 1));
            const alU = t >= tc ? 0 : Math.min(1, Math.max(0, ((Fed / B) * (tc / t) * (tc / t) - 1) / delta));
            const q = t >= tc ? 0 : B * delta * alU * rho * Math.pow(t / tc, 2);
            const beta = (B / Fed - 1) / rho;
            const alP = beta >= 1 ? 1 : Math.max(0, Math.min(1, beta / (delta * (1 - beta))));
            const treq = Math.sqrt(4 * Fed * bp / (phiF * w * fu * (1 + delta * alP)));
            ult.aisc = { B, Ab, bp, ap, rho, delta, tc, al, Tav, q, treq, util: Fed / Tav };
          }
        }
      }
    }
    if (pry) {
      const lim = (pry.brittle ? 'R<sub>m</sub>' : 'R<sub>p</sub>') + ' = ' + fmtN(pry.fAllow, 0) + ' MPa';
      ck('Pry', 'Flange bending at the web face (prying)', pry.sigWeb, '≤ ' + lim, pry.sigWeb <= pry.fAllow, false, 'MPa', pry.fAllow / pry.sigWeb);
      if (pry.Q > 0) ck('Pry', 'Flange bending at the bolt line, net section (prying)', pry.sigBolt, '≤ ' + lim, pry.sigBolt <= pry.fAllow, false, 'MPa', pry.fAllow / pry.sigBolt);
      const U = pry.ult;
      if (U && U.en) ck('T-stub', 'EN 1993-1-8 T-stub (' + U.en.gov.label.replace(/:.*/, '') + '): γ·T ≤ F<sub>T,Rd</sub> per bolt', U.Fed / 1000, '≤ ' + fmtN(U.en.FRd / 1000, 2) + ' kN', U.Fed <= U.en.FRd, false, 'kN', U.en.FRd / U.Fed);
      if (U && U.aisc) ck('T-stub', 'AISC prying: γ·T ≤ available tension per bolt (t = ' + fmtN(pry.t, 1) + ' mm, t<sub>req</sub> = ' + fmtN(U.aisc.treq, 1) + ' mm)', U.Fed / 1000, '≤ ' + fmtN(U.aisc.Tav / 1000, 2) + ' kN', U.Fed <= U.aisc.Tav, false, 'kN', U.aisc.Tav / U.Fed);
      if (U && U.en && U.Fed > U.en.FRd) add('error', 'T-stub (EN 1993-1-8): the design load γ·T = ' + fmtN(U.Fed / 1000, 2) + ' kN per bolt exceeds the resistance ' + fmtN(U.en.FRd / 1000, 2) + ' kN (' + U.en.gov.label.toLowerCase() + '). ' + (/flange/.test(U.en.gov.label) ? 'Use a thicker flange or move the bolt closer to the web.' : 'Use a bigger or stronger bolt.'));
      if (U && U.aisc && U.Fed > U.aisc.Tav) add('error', 'AISC prying: the required tension ' + fmtN(U.Fed / 1000, 2) + ' kN per bolt exceeds the available ' + fmtN(U.aisc.Tav / 1000, 2) + ' kN; the flange needs t ≥ ' + fmtN(U.aisc.treq, 1) + ' mm' + (U.aisc.treq > U.aisc.tc ? ' (more than t<sub>c</sub>: use a stronger bolt)' : '') + '.');
    }
    ck('R13', 'Thread stripping: weakest thread ≥ bolt breaking load', weakest.F / 1000, '≥ ' + fmtN(Fbreak / 1000, 1) + ' kN', weakest.F >= Fbreak, weakest.F >= FSmax, 'kN', weakest.F / Fbreak);

    // ---------------- issues ----------------
    if (nuActual > 1.0) add('error', 'The bolt yields during tightening (utilisation ' + fmtN(nuActual * 100, 0) + ' %). Lower the torque or use a stronger property class.');
    else if (inp.mode === 'torque' && nuActual > 0.905) add('warn', 'The bolt is tightened above 90 % of its yield point. Fine for yield- or angle-controlled tightening only.');
    if (FMmin < FMerf) add('error', 'The minimum preload ' + fmtN(FMmin / 1000, 2) + ' kN is below the required ' + fmtN(FMerf / 1000, 2) + ' kN. Use a bigger or stronger bolt, a more accurate tightening method (lower α<sub>A</sub>), more bolts or a lower load.');
    if (ecc && ecc.open && ecc.open.outside) add('warn', 'Eccentric case: the bolt (s<sub>sym</sub>) lies outside the interface c<sub>T</sub>, so the bolt force after opening cannot be estimated. Check the geometry.');
    if (ecc && ecc.open && ecc.open.atMin && ecc.open.atMin.open) {
      const eo = ecc.open;
      add(inp.eccOpen ? 'warn' : 'error', 'Eccentric joint opens on one side at F<sub>A</sub> = ' + fmtN(eo.FabMin / 1000, 2) + ' kN (F<sub>A,max</sub> = ' + fmtN(FAmax / 1000, 2) + ' kN, at F<sub>V,min</sub>). After opening the bolt force rises faster: ' +
        fmtN(eo.atMin.FS / 1000, 2) + ' kN instead of ' + fmtN((FVmin + Phi * FAmax) / 1000, 2) + ' kN (lever law about the far edge: ' + fmtN(eo.lever * FAmax / 1000, 2) + ' kN), and the bolt bends more, so the stress amplitude grows from ' +
        fmtN(eo.sigAlin, 1) + ' to ' + fmtN(sigA, 1) + ' MPa. ' + (inp.eccOpen ? 'Opening is allowed here; the checks use the opened-joint bolt forces. Avoid opening under alternating loads: the gap also lets fretting and corrosion in.' : 'Raise the preload, move the bolt towards the load or widen the interface; or tick “opening allowed” if this is a rare overload (the checks use the opened-joint bolt forces either way).'));
    }
    if (FKRmin <= 0) add('error', 'The joint opens under the axial load: the residual clamp load is gone. Increase the preload or reduce the load per bolt.');
    if (FQ > 0 && SG < SGreq) add(SG >= 1 ? 'warn' : 'error', 'The transverse load can make the parts slip (S<sub>G</sub> = ' + fmtN(SG, 2) + '). Raise the preload, the interface friction or the number of bolts; or use dowel pins.');
    if (sb) {
      const lv = S => (S >= 1 || SG >= 1 ? 'warn' : 'error');
      if (sb.SA < sb.SAreq) add(lv(sb.SA), 'If the parts slip, the bolt could shear off (S<sub>A</sub> = ' + fmtN(sb.SA, 2) + ', needed ' + fmtN(sb.SAreq, 2) + '). Use a bigger or stronger bolt, more bolts, a plain shank through the interface or dowel pins.');
      if (sb.SL < sb.SLreq) add(lv(sb.SL), 'If the parts slip, the hole edge could tear or stretch (S<sub>L</sub> = ' + fmtN(sb.SL, 2) + ', needed ' + fmtN(sb.SLreq, 2) + '). Use a thicker or stronger part, more distance to the edge or a bigger bolt.');
      if (SG < 1 && sb.SA >= sb.SAreq && sb.SL >= sb.SLreq) add('info', 'After slipping, the bolt and the hole edges could still carry the transverse load. The parts move by the hole clearance first, so do not rely on this for loads that change direction.');
      if (sb.e1 && sb.e1 < 1.2 * dh) add('warn', 'The edge distance e<sub>1</sub> = ' + fmtN(sb.e1, 1) + ' mm is below the usual minimum of 1.2·d<sub>h</sub> = ' + fmtN(1.2 * dh, 1) + ' mm.');
    }
    if (SF < 1) add('error', 'The bolt yields in service (S<sub>F</sub> = ' + fmtN(SF, 2) + '). Reduce the preload or the axial load, or use a stronger bolt.');
    if (life && sigA > 0 && SDreq * sigA > sigASinf) {
      if (SD >= SDreq) add('warn', 'Fatigue passes only for limited life: ' + Math.round(life.N) + ' load cycles. In published tests, M10 bolts failed 5.2 to 8.4 times earlier than this VDI 2230 rule predicts. Enter at least 5 times the number of load cycles you expect.');
      if (life.N < NMIN) add('info', 'The limited-life rule starts at 10000 load cycles, so the limit for 10000 is used.');
    }
    if (sigA > 0 && SD < SDreq) add(SD >= 1 ? 'warn' : 'error', 'Fatigue: alternating stress ' + fmtN(sigA, 1) + ' MPa against ' + (life ? 'a limit of ' : 'an endurance limit of ') + fmtN(sigAS, 1) + ' MPa' + (life ? ' for ' + Math.round(life.Nz) + ' load cycles' : '') + ' (S<sub>D</sub> = ' + fmtN(SD, 2) + '). Use a more elastic bolt (reduced shank, longer clamp length), lower n or Φ, or threads rolled after heat treatment.');
    for (const p of pressures) if (p.Sp < 1) add(p.Sp >= 0.9 ? 'warn' : 'error', 'Surface pressure too high: ' + p.where + ' ' + fmtN(p.p, 0) + ' MPa > p<sub>G</sub> ' + fmtN(p.pG, 0) + ' MPa. Use a (larger, hardened) washer, a flange head or a lower preload.');
    if (weakest.F < FSmax) add('error', 'Thread stripping: the ' + lcFirst(weakest.label) + ' strips (' + fmtN(weakest.F / 1000, 1) + ' kN) below the maximum bolt force (' + fmtN(FSmax / 1000, 1) + ' kN). Increase the engagement length or use a thread insert.');
    else if (weakest.F < Fbreak) add('warn', 'The ' + lcFirst(weakest.label) + (esv ? ' could strip before the strongest bolt of this class breaks (' : ' would strip before the bolt breaks (') + fmtN(strip.ratio * 100, 0) + ' % of the breaking load). For a ductile, visible failure aim for ≥ 100 %' + (strip.LeReq ? ': engagement length ≥ ' + fmtN(strip.LeReq, 1) + ' mm' : '') + '.');
    if (esv && inp.joint === 'tapped' && strip.parent && strip.parent.Rm < 400 && strip.ratio < 1) add('info', 'In soft materials a Heli-Coil or a solid threaded insert moves the shear area to a larger diameter and is wear resistant for repeated assembly.');
    const pcb = layers.some(l => l.m && l.m.pcb);
    if (pcb) {
      add('warn', 'Printed circuit board in the clamp: FR-4 is soft through its thickness (E<sub>z</sub> ≈ 10 GPa, about 1/20 of steel) and creeps, more so above about 80 °C and near its glass transition T<sub>g</sub>. Solder mask and plating under the head settle and relax the preload. Clamp on bare copper or ENIG pads (a mask-free ring), use a washer or flange head, keep the torque moderate and keep strain-sensitive parts (MLCCs, BGAs) away from the mounting holes.');
      if (dT > 0) add('info', 'FR-4 expands about 60 ppm/K through its thickness below T<sub>g</sub> and about 250 ppm/K above it (not modelled). Heating raises the bolt force and the pressure on the board; above T<sub>g</sub> the laminate creeps and the preload drops when it cools again.');
    }
    if (esv && strip.parent && strip.parent.pcb) add('error', 'Do not tap threads into a PCB: use a nut, a standoff or a press-fit / SMD nut.');
    if (layers.some(l => l.m && l.m.polymer) || (esv && strip.parent && strip.parent.polymer)) add('warn', 'Polymer parts creep and relax: the preload will drop over time. Use compression limiters (metal sleeves) in clamped polymer parts, metal inserts for threads, and re-check the torque after some hours.');
    if ((bc.stainless || bc.titanium) && layers.concat(strip.parent ? [{ m: strip.parent }] : []).some(l => l.m && (l.m.group === 'Aluminium' || l.m.group === 'Magnesium'))) add('info', 'Stainless or titanium fasteners in aluminium or magnesium: check galvanic corrosion in wet environments (<a href="https://tools.ehcrea.com/galvanic-corrosion-checker/" target="_blank" rel="noopener">Galvanic Corrosion Checker</a>).');
    // ---- galling (cold welding of the threads during tightening) ----
    const gall = gallingCheck();
    if (gall) add(gall.level, gall.text);
    // own values: shown with the result, so that a printout says what it is based on
    const MPA = ' MPa', ownUsed = new Map();
    for (const m of plates.map(p => p.m).concat(strip.parent || [])) if (m.own) ownUsed.set(m.label, m);
    for (const m of ownUsed.values()) add('info', 'Values you entered for ' + m.label + ': E = ' + fmtN(m.E / 1000, 1) + ' GPa, α = ' + fmtN(m.alpha * 1e6, 1) + '·10⁻⁶/K, R<sub>m</sub> = ' + fmtN(m.Rm, 0) + MPA + (m.Rp === null ? '' : ', R<sub>p</sub> = ' + fmtN(m.Rp, 0) + MPA) + ', p<sub>G</sub> = ' + fmtN(m.pG, 0) + MPA + ', τ<sub>B</sub> = ' + fmtN(m.ftau * m.Rm, 0) + MPA + '. Check the values against the data sheet.');
    if (bc.own) add('info', 'Values you entered for ' + bc.label + ': R<sub>m</sub> = ' + fmtN(bc.Rm, 0) + MPA + ', R<sub>p0.2</sub> = ' + fmtN(bc.Rp, 0) + MPA + ', E = ' + fmtN(bc.E / 1000, 1) + ' GPa, α = ' + fmtN(bc.alpha * 1e6, 1) + '·10⁻⁶/K. Check the values against the data sheet.');
    const dims = [[P0, 'P = ' + fmtN(P0, 3)], [own('dimDw'), 'd<sub>W</sub> = ' + fmtN(dW, 2)]].concat(esv ? [] : [[own('dimNutDw'), 'd<sub>WN</sub> = ' + fmtN(nut.dw, 2)], [own('dimNutM'), 'm<sub>N</sub> = ' + fmtN(nut.m, 2)]]).filter(x => x[0]).map(x => x[1]);
    if (dims.length) add('info', 'Own bolt dimensions (mm): ' + dims.join(', ') + '. Everything else is the standard size.');
    if (DA > 0 && DA < dW) add('warn', 'D<sub>A</sub> is smaller than the head bearing diameter; the clamped part is treated as a sleeve.');
    // Clamp length ratio: a short, stiff bolt stretches little, so settling of a few µm costs much of the preload.
    // Common design rule (e.g. semiconductor equipment, vibration-loaded joints): l_K/d >= 3.
    const lKd = lK / d, fzShare = fmtN(Math.min(FZ / FMmin, 1) * 100, 0);
    if (lKd < 1) add('warn', 'Very short clamp length (l<sub>K</sub>/d = ' + fmtN(lKd, 2) + ' &lt; 1): the bolt stretches little, so embedding costs ' + fzShare + ' % of the minimum preload. Use a longer bolt with a spacer sleeve or a stiff washer stack to reach l<sub>K</sub>/d ≥ 3.');
    else if (lKd < 3) add('info', 'Short clamp length (l<sub>K</sub>/d = ' + fmtN(lKd, 2) + ' &lt; 3): embedding costs ' + fzShare + ' % of the minimum preload. A longer bolt with a spacer sleeve (l<sub>K</sub>/d ≥ 3) makes the preload less sensitive to settling and vibration.');
    if (lK / d > 10) add('warn', 'Very long clamp length (l<sub>K</sub>/d > 10): the cone model and the resilience formulas lose accuracy.');
    // Galling risk. Stainless steel and titanium have a thin oxide layer and harden fast; under thread pressure and
    // sliding the surfaces cold-weld, the torque jumps and the joint seizes before the preload is reached.
    // Risk = galling-prone bolt (stainless, titanium) × mating thread of a galling-prone material × lubrication.
    function gallingCheck() {
      const boltMat = bc.titanium ? 'titanium' : bc.stainless ? 'stainless' : null;
      if (!boltMat) return null;
      let mate = null, mateLabel = '';
      if (inp.joint === 'nut') { mate = boltMat; mateLabel = boltMat === 'titanium' ? 'a titanium nut' : 'a stainless nut (same property class)'; }
      else if (inp.joint === 'helicoil') { mate = 'stainless'; mateLabel = 'a Heli-Coil (stainless wire)'; }
      else if (inp.joint === 'tapped' && strip.parent) {
        const gp = strip.parent.group;
        if (gp === 'Stainless') { mate = 'stainless'; mateLabel = 'a tapped hole in ' + strip.parent.label; }
        else if (gp === 'Titanium') { mate = 'titanium'; mateLabel = 'a tapped hole in ' + strip.parent.label; }
      }
      const boltLabel = boltMat === 'titanium' ? 'Titanium bolt' : 'Stainless bolt';
      const fk = inp.friction;
      const lubed = ['ss-paste', 'ti-paste', 'mos2'].includes(fk);
      const locker = fk === 'locker-ss' || fk === 'locker-steel';
      const steelOnly = ['oxide-oil', 'zn-dry', 'zn-flake', 'al-oil', 'locker-steel'].includes(fk);
      const dry = !!(fr && fr.dry) || (fr && fr.custom && muGmax >= 0.2);
      const cure = 'Use an anti-seize paste (e.g. MoS<sub>2</sub>, nickel or PTFE based) on the thread and under the head, or a coated or silver-plated bolt; mix materials of different hardness (e.g. a Nitronic 60 or steel nut / coated Heli-Coil); tighten slowly and steadily (no impact or fast power drivers); do not reuse galled parts.';
      const pair = mate ? boltLabel.toLowerCase() + ' in ' + mateLabel : '';
      if (lubed) return null;
      if (steelOnly) return { level: 'warn', key: 'mismatch', text: 'Galling: the friction option “' + fr.label + '” is for steel bolts, but this is a ' + boltLabel.toLowerCase() + (mate ? ' in ' + mateLabel : '') + '. ' + (boltMat === 'titanium' ? 'Titanium' : 'Stainless steel') + ' galls (cold welds) when not lubricated, and its friction is higher and wider than these values. Choose a ' + boltMat + ' friction option. ' + cure };
      if (dry && mate) return { level: 'warn', key: 'dry-pair', text: 'High galling risk: ' + pair + ', threads not lubricated' + (fr && fr.custom ? ' (μ<sub>G,max</sub> = ' + fmtN(muGmax, 2) + ')' : '') + '. Like materials of this kind cold-weld under thread pressure: the torque jumps, the threads seize before the preload is reached, and the bolt may twist off. ' + cure };
      if (dry) return { level: 'warn', key: 'dry', text: 'Galling: ' + boltLabel.toLowerCase() + ' with dry threads' + (fr && fr.custom ? ' (μ<sub>G,max</sub> = ' + fmtN(muGmax, 2) + ')' : '') + ' can gall (cold weld) during tightening. ' + cure };
      if (locker && mate) return { level: 'info', key: 'locker', text: 'Galling: ' + pair + ' with a wet thread-locker. The locker lubricates only partly; with like materials, fine threads or fast tightening the threads can still gall. Tighten slowly, or use an anti-seize on the bearing face and a locking element instead.' };
      if (fr && fr.custom && mate) return { level: 'info', key: 'custom', text: 'Galling: ' + pair + '. Make sure the custom friction values belong to a lubricated thread (anti-seize paste or coating); dry, like materials of this kind gall.' };
      return null;
    }

    // ---- NASA-STD-5020 style check (optional) ----
    const nasa = inp.nasa ? nasaCheck() : null;
    function nasaCheck() {
      const num = (v, def) => (v === '' || v === null || v === undefined || !isFinite(+v)) ? def : +v;
      const dry = fr.custom || fr.dry || fr.locker;
      const GammaAuto = dry ? 0.35 : 0.25;
      const Gamma = num(inp.nGamma, 0) > 0 ? +inp.nGamma : GammaAuto;
      const tol = Math.max(0, num(inp.nTtol, 10)) / 100;
      const relax = Math.max(0, num(inp.nRelax, 5)) / 100;
      const TpvMin = Math.max(0, num(inp.nTpvMin, 0)) * 1000, TpvMax = Math.max(TpvMin, num(inp.nTpvMax, 0) * 1000);
      const FSy = num(inp.nFSy, 1.25), FSu = num(inp.nFSu, 1.4), FSsep = num(inp.nFSsep, 1.2), FSslip = num(inp.nFSslip, 1.2), FF = num(inp.nFF, 1.15);
      // nominal nut factor K = T / (F·d) at the mean friction coefficients
      const K = torqueK(g, (muGmin + muGmax) / 2, (muKmin + muKmax) / 2, DKm) / d;
      const Tnom = MA, Tmax = Tnom * (1 + tol), Tmin = Tnom * (1 - tol);
      // Prevailing (running) torque of a locking feature does not create preload. If the torque is specified
      // above the measured running torque, it is already excluded; otherwise subtract it (min / max crossed).
      const tpvAdded = !!inp.nTpvAdded;
      const Ppimax = (1 + Gamma) * Math.max(0, Tmax - (tpvAdded ? 0 : TpvMin)) / (K * d);
      const Ppimin = (1 - Gamma) * Math.max(0, Tmin - (tpvAdded ? 0 : TpvMax)) / (K * d);
      const Prelax = Math.max(relax * Ppimin, FZ);          // short-term relaxation, at least the VDI 2230 embedding
      const Ppmax = Ppimax + thGain;
      const Ppmin = Ppimin - Prelax - thLoss;
      const Pt = FAmax, Ps = FQ, nphi = Phi;
      const Pty = capA * bc.Rp, Ptu = capA * bc.Rm;
      const Psu = 0.6 * bc.Rm * Aweak;                      // threads in the shear plane (conservative)
      const Fstrip = strip.weakest ? strip.weakest.F : Infinity;
      const ms = (allow, load) => load > 0 ? allow / load - 1 : Infinity;
      const margins = [];
      const m = (key, label, allow, load, formula) => margins.push({ key, label, allow, load, MS: ms(allow, load), formula });
      m('sep', 'Separation', Math.max(0, Ppmin), FSsep * Pt * (1 - nphi), 'P<sub>p,min</sub> / (FS<sub>sep</sub>·P<sub>t</sub>·(1 − nφ))');
      m('yield', 'Bolt tension, yield', Pty, Ppmax + nphi * FF * FSy * Pt, (csk ? '0.8·' : '') + 'A<sub>S</sub>·R<sub>p0.2</sub> / (P<sub>p,max</sub> + nφ·FF·FS<sub>y</sub>·P<sub>t</sub>)');
      m('ult', 'Bolt tension, ultimate', Ptu, FF * FSu * Pt, csk ? '0.8·A<sub>S</sub>·R<sub>m</sub> / (FF·FS<sub>u</sub>·P<sub>t</sub>), countersunk head, preload neglected (ductile fastener)' : 'A<sub>S</sub>·R<sub>m</sub> / (FF·FS<sub>u</sub>·P<sub>t</sub>), preload neglected (ductile fastener)');
      m('strip', 'Thread shear-out, ultimate', Fstrip, FF * FSu * Pt, 'F<sub>strip,min</sub> / (FF·FS<sub>u</sub>·P<sub>t</sub>)');
      if (Ps > 0) {
        const avail = muT * qF * Math.max(0, Ppmin - (1 - nphi) * FSslip * Pt);
        m('slip', 'Slip', avail, FSslip * Ps, 'μ<sub>T</sub>·q<sub>F</sub>·(P<sub>p,min</sub> − (1 − nφ)·FS<sub>slip</sub>·P<sub>t</sub>) / (FS<sub>slip</sub>·P<sub>s</sub>)');
        m('shear', 'Bolt shear, ultimate', Psu, FF * FSu * Ps, '0.6·R<sub>m</sub>·A<sub>d3</sub> / (FF·FS<sub>u</sub>·P<sub>s</sub>), threads in the shear plane');
        if (Pt > 0) {
          const Rt = FF * FSu * Pt / Ptu, Rs = FF * FSu * Ps / Psu;
          margins.push({ key: 'inter', label: 'Tension + shear interaction, ultimate', allow: 1, load: Math.hypot(Rt, Rs), MS: 1 / Math.hypot(Rt, Rs) - 1, formula: '1 / √(R<sub>t</sub>² + R<sub>s</sub>²) (elliptical interaction)', Rt, Rs });
        }
      }
      const locked = (lock && lock.key !== 'split') || lockKey === 'locker' || fr.locker || TpvMax > 0;
      return { Gamma, GammaAuto, dry: !!dry, tol, relax, TpvMin, TpvMax, tpvAdded, FSy, FSu, FSsep, FSslip, FF, K, Tnom, Tmax, Tmin,
        Ppimax, Ppimin, Prelax, relaxFromVDI: FZ > relax * Ppimin, Ppmax, Ppmin, Pt, Ps, nphi, Pty, Ptu, Psu, Fstrip, margins, locked,
        worstMS: Math.min(...margins.map(x => x.MS)) };
    }
    if (nasa) {
      const neg = nasa.margins.filter(x => x.MS < 0);
      if (neg.length) add('error', 'NASA-STD-5020 check: negative margin of safety for ' + neg.map(x => x.label.toLowerCase() + ' (MS = ' + fmtN(x.MS, 2) + ')').join(', ') + '.');
      if (nasa.margins.find(x => x.key === 'yield').MS < 0 && nasa.Ppmax > 0.75 * nasa.Pty) add('info', 'With the preload uncertainty Γ = ±' + fmtN(nasa.Gamma * 100, 0) + ' % the maximum preload reaches ' + fmtN(nasa.Ppmax / nasa.Pty * 100, 0) + ' % of the bolt yield load. Aerospace joints are usually tightened to a lower nominal preload (often 50–75 % of yield), or the preload is measured to reduce Γ.');
      if (!nasa.locked) add('warn', 'NASA-STD-5020: fasteners in safety-critical joints need a locking feature (e.g. a prevailing-torque nut or insert, with its running torque measured at installation). Enter the prevailing torque or choose a locking element.');
      if (lock && lock.key === 'split') add('warn', 'NASA-STD-5020: a split lock washer is not a locking feature.');
      if (lockKey === 'locker' || fr.locker) add('info', 'NASA-STD-5020: liquid locking compound as the only locking feature needs approval and verification in most programmes; check your requirements.');
    }

    // ---- locking elements ----
    const fzLockUm = lock ? (1 + nLockExtra) * ev[2] : 0;
    if (lock && lock.key === 'split') add('warn', 'Split lock washers (DIN 127, withdrawn in 2003) do not secure a preloaded joint: they are pressed flat far below the preload and then only add contact faces that settle, here about ' + fmtN(fzLockUm, 1) + ' µm more embedding. VDI 2230 Part 1 advises against them (Junker vibration test, DIN 65151). Use enough preload, a thread-locker or a wedge-locking washer pair instead.');
    if (lock && lock.key === 'wedge') add('info', 'Wedge-locking washers stop the screw from turning loose under transverse vibration (tested to DIN 25201 / Junker test). They do not stop settling or creep: the preload loss is calculated as for a washer pair with one more contact face (' + fmtN(fzLockUm, 1) + ' µm). Dimensions are typical catalogue values.');
    if (lock && lock.key === 'conical') {
      const kept = FZ0 - FZ;
      const base = 'Conical spring washer (DIN 6796): flat at about ' + fmtN(lock.Fflat / 1000, 2) + ' kN, spring rate about ' + fmtN(lock.c / 1000, 0) + ' kN/mm (estimate, linearised). ';
      if (springAlways) add('info', base + 'It is not pressed flat by the preload, so it acts as a spring in series with the bolt: settling costs ' + fmtN(kept / 1000, 2) + ' kN less preload and the load factor drops to Φ<sub>K</sub> = ' + fmtN(PhiK, 2) + '.');
      else if (springStage) add('info', base + 'At F<sub>M,max</sub> it is pressed flat; once settling brings the force below the flat load it springs back and keeps ' + fmtN(kept / 1000, 2) + ' kN more preload than a plain washer.');
      else add('info', base + 'F<sub>M,min</sub> is so far above the flat load that settling never lets it spring back: here it works like a plain hardened washer. Choose a smaller or thinner spring washer, or a disc spring stack, to compensate settling.');
    }
    const lockerUsed = lockKey === 'locker' || fr.locker;
    if (lockKey === 'locker' && !fr.locker) add('info', 'Thread-locker selected: also pick a thread-locker friction entry, because the wet adhesive changes the friction during tightening and so the preload at a given torque.');
    if (lockerUsed) add('info', 'A cured thread-locker stops the screw from turning loose and seals the thread, but adds no preload and does not stop settling or creep. Stainless steel, aluminium and plated surfaces cure slowly: use an activator (primer). Most grades weaken above about 150 °C. Friction values for thread-lockers are estimates: use the supplier\'s torque-tension data.');

    if (inp.method === 'yield' || inp.method === 'angle') {
      if (inp.mode !== 'torque' && nu < 0.99) add('info', 'With yield- or angle-controlled tightening the bolt is tightened to its yield point: set ν = 1.0.');
    }
    if (thLoss > 0) add('info', 'Temperature change reduces the preload by ' + fmtN(thLoss / 1000, 2) + ' kN (bolt expands more than the clamped parts).');
    if (thGain > 0) add('info', 'Temperature change increases the bolt force by ' + fmtN(thGain / 1000, 2) + ' kN (clamped parts expand more than the bolt).');
    if (bc.stainless || bc.titanium) add('info', 'The fatigue limit formula of VDI 2230 is for heat-treated steel bolts; for ' + (bc.titanium ? 'titanium' : 'stainless') + ' bolts treat S<sub>D</sub> as indicative.');

    const worst = checks.some(c => c.status === 'error') || issues.some(i => i.level === 'error') ? 'error'
      : (checks.some(c => c.status === 'warn') || issues.some(i => i.level === 'warn') ? 'warn' : 'ok');

    return {
      valid: true, status: worst, issues, checks,
      thread: th, g, bc, sz, head, headType: inp.head, stud, form, cut, headF, dW, dh, dhb, DKm, nut, washer: washer || (nutWasher ? washerAny : null), wg, nutWasher, layers, plates, lK, lKd, EP, alphaP, DA,
      esv, joint: inp.joint,
      res: { lSK, ls, lT, dNeck, lGew, lG, lM, EM, dSK, dShank, dGew, dG, dM, dC, springAlways, deltaS0, deltaS, deltaP, dPzu, pr },
      lock, lockKey, lockerUsed, nasa, pat, pry, ecc, FKA, bendFactor, gall,
      n, PhiK, Phi,
      emb: { fZum, nThread, nBear, nInter, nLockExtra, values: ev, shear }, fZ, FZ, FZ0, springStage, dT, dFth, thLoss, thGain,
      FAmax, FAmin, FQ, muT, qF, SGreq, FKQ, FKextra, FKerf, FPA, FSA, FMerf,
      fr, muGmin, muGmax, muKmin, muKmax, meth, aA, torqueMethod, nu,
      Kmin, Kmax, FMzulNu, FMmax, FMmin, FMatMuMax, MA, torqueParts,
      Wp, MG, sigM, tauM, sigRedM, nuActual,
      FSmax, sigZ, ktau, sigRedB, SF,
      FVmin, FKRmin, FKRlin, SG, sb,
      sigA, sigASV, sigASG, sigAS, life, SD, SDreq, FSm, F02,
      pressures, Fpress, strip, Le, lenInfo,
    };
  }

  // FM as a function of thread friction for a fixed torque (head friction scales with it)
  function preloadVsFriction(r, muFrom, muTo, steps) {
    const out = [];
    const ratio = r.muKmin / r.muGmin;
    for (let i = 0; i <= steps; i++) {
      const mu = muFrom + (muTo - muFrom) * i / steps;
      out.push({ mu, F: r.MA / torqueK(r.g, mu, mu * ratio, r.DKm) });
    }
    return out;
  }

  function lcFirst(s) { return s.charAt(0).toLowerCase() + s.slice(1); }

  function fmtN(x, dec) {
    if (!isFinite(x)) return '∞';
    if (dec === undefined) dec = Math.abs(x) >= 100 ? 0 : Math.abs(x) >= 10 ? 1 : 2;
    const s = x.toFixed(dec);
    return dec > 0 ? s.replace(/\.?0+$/, '') || '0' : s;
  }

  const CALC = { calculate, flexPlate, bandSolve, boltPattern, patternBolts, parsePoints, parseStacks, sizeInput, jointParts, normClass, normJoint, JOINT_LABEL, threadGeometry, FMzul, torqueK, plateResilience, preloadVsFriction, fmtN, findThread, boltClass, STD_LENGTHS };
  if (typeof module !== 'undefined' && module.exports) module.exports = CALC;
  else root.BJ_CALC = CALC;
})(typeof window !== 'undefined' ? window : globalThis);
