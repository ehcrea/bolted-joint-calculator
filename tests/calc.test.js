/* Tests for the bolted joint calculation engine. Run: node tests/calc.test.js */
'use strict';
global.window = globalThis;
const D = require('../js/data.js');
const C = require('../js/calc.js');
require('../js/presets.js');
const P = globalThis.BJ_PRESETS;

let pass = 0, fail = 0;
function ok(cond, msg) { if (cond) pass++; else { fail++; console.error('FAIL: ' + msg); } }
function near(a, b, tol, msg) { ok(Math.abs(a - b) <= tol * Math.abs(b), `${msg}: ${a} vs ${b} (±${tol * 100} %)`); }

function stateFrom(overrides) {
  const s = Object.assign(JSON.parse(JSON.stringify(P.DEFAULT)), JSON.parse(JSON.stringify(overrides || {})));
  const fr = D.FRICTION[s.friction];
  if (fr && !fr.custom) { s.muGmin = fr.muG[0]; s.muGmax = fr.muG[1]; s.muKmin = fr.muK[0]; s.muKmax = fr.muK[1]; }
  if (s.joint === 'helicoil') s.engage = s.hcLen * C.findThread(s.thread).d;
  return s;
}

// ---- thread geometry against ISO 898-1 stress areas ----
const AS = { M3: 5.03, M4: 8.78, M5: 14.2, M6: 20.1, M8: 36.6, M10: 58.0, M12: 84.3, M16: 157, M20: 245, M24: 353, M30: 561, M36: 817, 'M10x1.25': 61.2, 'M12x1.5': 88.1 };
for (const [id, As] of Object.entries(AS)) {
  const t = C.findThread(id);
  near(C.threadGeometry(t.d, t.P).As, As, 0.006, 'stress area ' + id);
}

// ---- permissible assembly preload against VDI 2230 table A1 ----
{
  const t = C.findThread('M10'), g = C.threadGeometry(t.d, t.P);
  near(C.FMzul(g, 940, 0.9, 0.12) / 1000, 43.4, 0.01, 'FMzul M10 10.9 muG 0.12');
}
// higher friction lowers the permissible preload
{
  const t = C.findThread('M12'), g = C.threadGeometry(t.d, t.P);
  ok(C.FMzul(g, 640, 0.9, 0.08) > C.FMzul(g, 640, 0.9, 0.14), 'FMzul decreases with friction');
}
// property class 8.8 above M16 uses the higher yield
ok(C.boltClass('8.8', 20).Rp === 660 && C.boltClass('8.8', 16).Rp === 640, '8.8 yield by diameter');

// ---- utilisation in nu-mode equals nu ----
{
  const r = C.calculate(stateFrom({ nu: 0.9 }));
  near(r.nuActual, 0.9, 1e-6, 'utilisation equals nu');
}

// ---- plate resilience model regimes ----
{
  const a = C.plateResilience(15, 11, 24, 0, 210000, false);
  ok(a.model === 'cone' && a.delta > 0, 'large DA gives cone');
  const b = C.plateResilience(15, 11, 24, 20, 210000, false);
  ok(b.model === 'cone+sleeve' && b.delta > a.delta, 'limited DA gives cone + sleeve and more resilience');
  const c = C.plateResilience(15, 11, 24, 14, 210000, false);
  ok(c.model === 'sleeve', 'DA below dW gives sleeve');
  ok(a.phi > 15 && a.phi < 45, 'cone angle in a sensible range: ' + a.phi);
}

// ---- load factor and embedding are sensible ----
{
  const r = C.calculate(stateFrom({}));
  ok(r.PhiK > 0 && r.PhiK < 0.5, 'PhiK between 0 and 0.5 for a steel joint: ' + r.PhiK);
  ok(r.FZ > 0, 'embedding loss positive');
  near(r.FMmin * r.aA >= r.FMmax - 1e-6 ? 1 : 0, 1, 0, 'FMmin <= FMmax / alphaA');
}

// ---- longer engagement makes the tapped thread stronger; inserts beat plain tapping ----
{
  const base = { joint: 'tapped', thread: 'M8', tapMat: '6082T6', head: 'shcs', plates: [{ mat: '6082T6', t: 10 }] };
  const r1 = C.calculate(stateFrom(Object.assign({}, base, { engage: 8 })));
  const r2 = C.calculate(stateFrom(Object.assign({}, base, { engage: 16 })));
  const p1 = r1.strip.modes.find(m => m.key === 'parent').F, p2 = r2.strip.modes.find(m => m.key === 'parent').F;
  ok(p2 > 1.9 * p1, 'parent thread strength grows with engagement');
  const hc = C.calculate(stateFrom(Object.assign({}, base, { joint: 'helicoil', hcLen: 1 })));
  ok(hc.strip.modes.find(m => m.key === 'parent').F > p1, 'Heli-Coil parent shear area larger than plain tapping');
  ok(r1.strip.LeReq > 8 && r1.strip.LeReq < 30, 'required engagement in aluminium is plausible: ' + r1.strip.LeReq);
}

// ---- temperature: aluminium parts with a steel bolt gain preload when heated ----
{
  const r = C.calculate(stateFrom({ joint: 'tapped', tapMat: 'S235', plates: [{ mat: '6082T6', t: 20 }], dT: 50 }));
  ok(r.dFth > 0 && r.thGain > 0 && r.thLoss === 0, 'Al parts + steel bolt heated: preload gain');
  const r2 = C.calculate(stateFrom({ joint: 'tapped', tapMat: 'S235', plates: [{ mat: '6082T6', t: 20 }], dT: -40 }));
  ok(r2.thLoss > 0, 'Al parts + steel bolt cooled: preload loss');
}

// ---- washer lowers the pressure on the part ----
{
  const without = C.calculate(stateFrom({ washer: 'none' }));
  const withW = C.calculate(stateFrom({ washer: '7093' }));
  const pPartNo = without.pressures[0].p;
  const pPartW = withW.pressures.find(p => p.where.startsWith('Washer on')).p;
  ok(pPartW < pPartNo, 'washer reduces surface pressure on the clamped part');
}

// ---- fatigue: no alternating load gives infinite safety ----
{
  const r = C.calculate(stateFrom({ FAmin: 8, FAmax: 8 }));
  ok(!isFinite(r.SD), 'static load: no fatigue check');
}

// ---- torque mode reproduces the nu-mode torque ----
{
  const r = C.calculate(stateFrom({}));
  const r2 = C.calculate(stateFrom({ mode: 'torque', MA: r.MA / 1000 }));
  near(r2.FMmax, r.FMmax, 1e-9, 'torque mode inverse');
}

// ---- PCB: FR-4 is soft through its thickness, so the board dominates the joint stiffness ----
{
  const pcb = C.calculate(stateFrom(P.PRESETS.find(p => p.id === 'm3-pcb-standoff').s));
  ok(pcb.PhiK > 0.5, 'FR-4 board makes the load factor large: ' + pcb.PhiK);
  ok(pcb.issues.some(i => /circuit board/.test(i.text)), 'PCB warning shown');
  const steel = C.calculate(stateFrom(Object.assign({}, P.PRESETS.find(p => p.id === 'm3-pcb-standoff').s, { plates: [{ mat: 'S235', t: 1.6 }] })));
  ok(steel.res.deltaP < pcb.res.deltaP / 5, 'steel plate far stiffer than FR-4');
  const tapPcb = C.calculate(stateFrom({ joint: 'tapped', thread: 'M3', tapMat: 'FR4', plates: [{ mat: 'S235', t: 2 }] }));
  ok(tapPcb.issues.some(i => i.level === 'error' && /tap threads into a PCB/.test(i.text)), 'tapping into a PCB is an error');
}
// ---- small fasteners: embedding takes a large share of the preload ----
{
  const r = C.calculate(stateFrom(P.PRESETS.find(p => p.id === 'm4-sheet').s));
  ok(r.FZ / r.FMmin > 0.3, 'M4 in thin sheets loses a large share of preload to embedding: ' + (r.FZ / r.FMmin));
}

// ---- clamp length ratio l_K/d: short joints lose more preload to settling and are flagged ----
{
  const short = C.calculate(stateFrom({ plates: [{ mat: 'S235', t: 4 }] }));   // M10: 4 mm + washers
  const long = C.calculate(stateFrom({ plates: [{ mat: 'S235', t: 40 }] }));
  near(short.lKd, short.lK / 10, 1e-9, 'lKd = lK / d');
  ok(short.lKd < 1 && short.issues.some(i => i.level === 'warn' && /l<sub>K<\/sub>\/d/.test(i.text)), 'lK/d < 1 warns: ' + short.lKd);
  ok(long.lKd >= 3 && !long.issues.some(i => /l<sub>K<\/sub>\/d = /.test(i.text)), 'lK/d >= 3 gives no clamp-length note: ' + long.lKd);
  ok(short.FZ / short.FMmin > long.FZ / long.FMmin, 'shorter clamp length loses a larger share to embedding');
  const mid = C.calculate(stateFrom({ plates: [{ mat: 'S235', t: 20 }] }));
  ok(mid.lKd >= 1 && mid.lKd < 3 && mid.issues.some(i => i.level === 'info' && /l<sub>K<\/sub>\/d = /.test(i.text)), '1 <= lK/d < 3 gives a note: ' + mid.lKd);
}

// ---- locking elements ----
{
  const base = P.PRESETS.find(p => p.id === 'def-m3-bracket').s;
  const run = lock => C.calculate(stateFrom(Object.assign({}, base, { lock })));
  const none = run('none'), split = run('split'), conical = run('conical'), wedge = run('wedge');
  ok(split.FZ > none.FZ && split.issues.some(i => i.level === 'warn' && /DIN 127/.test(i.text)), 'split lock washer adds embedding and warns');
  ok(wedge.FZ > none.FZ && wedge.issues.some(i => /DIN 25201/.test(i.text)), 'wedge-lock pair adds a contact face and a note');
  ok(conical.FZ < 0.5 * none.FZ, 'conical spring washer compensates settling: ' + conical.FZ + ' vs ' + none.FZ);
  ok(split.lK > none.lK && conical.layers[0].label.startsWith('Conical'), 'lock washer is a layer under the head');
  ok(none.MA === split.MA || Math.abs(none.MA - split.MA) / none.MA < 0.05, 'lock washer barely changes the torque');
  // spring washer that is never flat: compliance in the bolt, lower load factor
  const soft = C.calculate(stateFrom(Object.assign({}, base, { lock: 'conical', mode: 'torque', MA: 0.3 })));
  ok(soft.res.springAlways && soft.res.deltaS > soft.res.deltaS0, 'unflattened spring washer adds bolt resilience');
  // thread-locker: friction entry changes the torque; note shown
  const lk = C.calculate(stateFrom(Object.assign({}, base, { lock: 'locker', friction: 'locker-ss' })));
  ok(lk.MA > none.MA && lk.issues.some(i => /activator/.test(i.text)), 'thread-locker friction raises the torque, note shown');
  const lkNoFr = C.calculate(stateFrom(Object.assign({}, base, { lock: 'locker' })));
  ok(lkNoFr.issues.some(i => /pick a thread-locker friction/.test(i.text)), 'thread-locker without its friction entry gives a hint');
  const m2 = C.calculate(stateFrom({ thread: 'M2', joint: 'tapped', engage: 4, plates: [{ mat: 'S235', t: 3 }], lock: 'wedge' }));
  ok(m2.valid && m2.issues.some(i => /no size for M2/.test(i.text)), 'missing lock washer size is reported, not fatal');
}

// ---- NASA-STD-5020 check ----
{
  const off = C.calculate(stateFrom({}));
  ok(off.nasa === null, 'NASA check off by default');
  const r = C.calculate(stateFrom({ nasa: true, lock: 'wedge' }));
  const N = r.nasa;
  ok(N && N.margins.length >= 4, 'NASA margins computed');
  near(N.Gamma, 0.25, 1e-9, 'Gamma auto 0.25 for oiled steel');
  ok(C.calculate(stateFrom({ nasa: true, friction: 'zn-dry' })).nasa.Gamma === 0.35, 'Gamma auto 0.35 for dry');
  ok(C.calculate(stateFrom({ nasa: true, nGamma: 0.1 })).nasa.Gamma === 0.1, 'Gamma user value');
  // preload range: (1 ± Γ)·T(1 ± tol) / (K d)
  near(N.Ppimax / N.Ppimin, (1.25 * 1.1) / (0.75 * 0.9), 1e-9, 'preload range ratio from Γ and torque tolerance');
  ok(N.Ppmin <= N.Ppimin - r.FZ + 1e-6, 'service preload includes at least the VDI embedding loss');
  // margins follow their definitions
  const sep = N.margins.find(m => m.key === 'sep');
  near(sep.MS, N.Ppmin / (1.2 * r.FAmax * (1 - r.Phi)) - 1, 1e-9, 'separation MS definition');
  const y = N.margins.find(m => m.key === 'yield');
  near(y.MS, r.bc.Rp * r.g.As / (N.Ppmax + r.Phi * 1.15 * 1.25 * r.FAmax) - 1, 1e-9, 'yield MS definition');
  const u = N.margins.find(m => m.key === 'ult');
  near(u.MS, r.bc.Rm * r.g.As / (1.15 * 1.4 * r.FAmax) - 1, 1e-9, 'ultimate MS definition');
  ok(N.margins.some(m => m.key === 'slip') && N.margins.some(m => m.key === 'inter'), 'slip and interaction checked with a transverse load');
  // higher preload: separation margin up, yield margin down
  const hi = C.calculate(stateFrom({ nasa: true, lock: 'wedge', nu: 0.6 })).nasa, lo = C.calculate(stateFrom({ nasa: true, lock: 'wedge', nu: 0.4 })).nasa;
  ok(hi.margins[0].MS > lo.margins[0].MS && hi.margins[1].MS < lo.margins[1].MS, 'preload trades separation margin against yield margin');
  // running torque: subtracted unless the torque is specified above it
  const tpv = C.calculate(stateFrom({ nasa: true, nTpvMin: 2, nTpvMax: 5 })).nasa;
  const tpvAdded = C.calculate(stateFrom({ nasa: true, nTpvMin: 2, nTpvMax: 5, nTpvAdded: true })).nasa;
  ok(tpv.Ppimin < tpvAdded.Ppimin && tpv.locked, 'running torque lowers the preload unless excluded; counts as locking');
  ok(r.issues.every(i => !/need a locking feature/.test(i.text)) && C.calculate(stateFrom({ nasa: true })).issues.some(i => /need a locking feature/.test(i.text)), 'locking feature required');
  const neg = C.calculate(stateFrom({ nasa: true, lock: 'wedge', FAmax: 60, FQ: 0 }));
  ok(neg.status === 'error' && neg.issues.some(i => /negative margin/.test(i.text)), 'negative margin is an error');
}

// ---- bolt pattern (rigid flange) ----
{
  // 6 bolts on Ø100, bolt 1 at 0°: Fz = 6 kN, Mx = 300 N·m → bolts at y = ±43.3 mm; Σy² = 7500 mm²
  const p = C.boltPattern({ patType: 'circle', patN: 6, patPCD: 100, patAngle: 0, patFz: 6, patMx: 300 });
  near(p.FAmax, 1000 + 300000 * 43.30127 / 7500, 1e-5, 'centroid model: max tension by hand');
  near(p.bolts.reduce((s, b) => s + b.FA, 0), 6000, 1e-9, 'tensions sum to Fz');
  near(p.bolts.reduce((s, b) => s + b.FA * b.y, 0), 300000, 1e-9, 'tension moments sum to Mx');
  // torsion: Mz = 150 N·m on r = 50 mm, 6 bolts → 150000 / (6·50) = 500 N per bolt, tangential
  const t = C.boltPattern({ patType: 'circle', patN: 6, patPCD: 100, patMz: 150 });
  ok(t.bolts.every(b => Math.abs(b.FQ - 500) < 1e-6 && Math.abs(b.qx * b.x + b.qy * b.y) < 1e-6), 'torsion gives equal tangential shear');
  near(t.bolts.reduce((s, b) => s + (b.x * b.qy - b.y * b.qx), 0), 150000, 1e-9, 'shear moments sum to Mz');
  // direct shear shared equally
  const q = C.boltPattern({ patType: 'rect', patNx: 2, patNy: 2, patSx: 60, patSy: 40, patFx: 4 });
  ok(q.bolts.every(b => Math.abs(b.FQ - 1000) < 1e-9), 'direct shear shared equally');
  // My: positive My puts the −x side in tension
  const m = C.boltPattern({ patType: 'rect', patNx: 3, patNy: 3, patSx: 50, patSy: 40, patPerimeter: true, patMy: 200 });
  ok(m.n === 8 && m.critA.x < 0, 'perimeter grid has 8 bolts; +My loads −x side');
  // heel model: moment about the flange edge
  const h = C.boltPattern({ patType: 'circle', patN: 6, patPCD: 100, patAngle: 0, patFz: 6, patMx: 300, patMethod: 'heel', patDf: 130 });
  near(h.bolts.reduce((s, b) => s + (b.FA - 1000) * b.h, 0), 300000, 1e-9, 'heel model: tension moments about the heel equal M');
  ok(h.bolts.every(b => b.FA >= 1000 - 1e-9), 'heel model: no bolt relieved below Fz/n');
  // hand-off to the single-bolt check
  const r = C.calculate(stateFrom({ patOn: true, patType: 'circle', patN: 6, patPCD: 100, patAngle: 0, patFz: 6, patMx: 300, patFx: 3, patR: 0.5 }));
  near(r.FAmax, p.FAmax, 1e-9, 'worst bolt tension used as FA,max');
  near(r.FAmin, 0.5 * p.FAmax, 1e-9, 'load ratio gives FA,min');
  near(r.FQ, 500, 1e-9, 'pattern shear used as FQ');
  ok(r.pat && r.pat.n === 6, 'pattern returned with the result');
}

// ---- prying (Douty & McGuire) ----
{
  const base = { FAmax: 8, FQ: 0, plates: [{ mat: 'S235', t: 10 }, { mat: 'S235', t: 12 }], pryOn: true, pryA: 30, pryB: 25, pryW: 60 };
  const r = C.calculate(stateFrom(base)), p = r.pry;
  const As = r.g.As, X = 60 * Math.pow(10, 4) / (30 * 625 * As);
  near(p.ratio, (0.5 - X / 30) / ((30 / 25) * (30 / 75 + 1) + X / 6), 1e-12, 'Q/T by hand');
  near(r.FAmax, 8000 * (1 + p.ratio), 1e-12, 'prying added to the bolt axial load');
  near(p.sigWeb, 6 * Math.abs(8000 * 25 - p.Q * 30) / (60 * 100), 1e-12, 'flange bending at the web face');
  ok(r.checks.some(c => /web face/.test(c.label)), 'flange bending check listed');
  const thick = C.calculate(stateFrom(Object.assign({}, base, { pryT: 30 }))).pry;
  const thin = C.calculate(stateFrom(Object.assign({}, base, { pryT: 6 }))).pry;
  ok(thick.ratio === 0 && thin.ratio > p.ratio, 'thicker flange: less prying, none when very stiff');
  const longA = C.calculate(stateFrom(Object.assign({}, base, { pryA: 80 }))).pry;
  ok(longA.aEff === 1.25 * 25, 'edge distance limited to 1.25 b');
  const thinFail = C.calculate(stateFrom(Object.assign({}, base, { pryT: 5 })));
  ok(thinFail.checks.some(c => /web face/.test(c.label) && c.status === 'error'), 'thin flange fails in bending');
  // with a pattern: prying acts on the most loaded bolt
  const pp = C.calculate(stateFrom(Object.assign({}, base, { patOn: true, patType: 'rect', patNx: 2, patNy: 2, patSx: 60, patSy: 40, patFz: 8 })));
  near(pp.FAmax, 2000 * (1 + pp.pry.ratio), 1e-12, 'prying on the pattern bolt load');
}

// ---- galling ----
{
  const g = o => C.calculate(stateFrom(Object.assign({ thread: 'M8', FAmax: 2, FQ: 0, plates: [{ mat: 'S235', t: 10 }, { mat: 'S235', t: 10 }] }, o))).gall;
  const key = o => { const r = g(o); return r ? r.level + ':' + r.key : null; };
  ok(key({ cls: 'A2-70', joint: 'nut', friction: 'ss-dry' }) === 'warn:dry-pair', 'galling: dry stainless bolt and nut');
  ok(key({ cls: 'A2-70', joint: 'helicoil', friction: 'ss-dry', tapMat: '5083' }) === 'warn:dry-pair', 'galling: dry stainless bolt in a Heli-Coil');
  ok(key({ cls: 'A2-70', joint: 'tapped', friction: 'ss-dry', tapMat: '1.4301' }) === 'warn:dry-pair', 'galling: dry stainless bolt tapped into stainless');
  ok(key({ cls: 'A2-70', joint: 'tapped', friction: 'ss-dry', tapMat: 'S235' }) === 'warn:dry', 'galling: dry stainless bolt into steel (milder message)');
  ok(key({ cls: 'A2-70', joint: 'helicoil', friction: 'zn-dry' }) === 'warn:mismatch', 'galling: stainless bolt with a steel friction option');
  ok(key({ cls: 'A2-70', joint: 'nut', friction: 'custom', muGmin: 0.25, muGmax: 0.40, muKmin: 0.2, muKmax: 0.3 }) === 'warn:dry-pair', 'galling: custom friction in the dry range');
  ok(key({ cls: 'A2-70', joint: 'nut', friction: 'custom', muGmin: 0.10, muGmax: 0.14, muKmin: 0.1, muKmax: 0.14 }) === 'info:custom', 'galling: custom lubricated friction, note only');
  ok(key({ cls: 'A2-70', joint: 'helicoil', friction: 'locker-ss' }) === 'info:locker', 'galling: thread-locker on stainless, note');
  ok(key({ cls: 'A2-70', joint: 'helicoil', friction: 'ss-paste' }) === null, 'galling: stainless with anti-seize, no message');
  ok(key({ cls: 'Ti5', joint: 'nut', friction: 'ti-dry' }) === 'warn:dry-pair', 'galling: dry titanium bolt and nut');
  ok(key({ cls: 'Ti5', joint: 'nut', friction: 'ti-paste' }) === null, 'galling: titanium with paste, no message');
  ok(key({ cls: '8.8', joint: 'nut', friction: 'zn-dry' }) === null, 'galling: steel bolt, no message');
  ok(D.FRICTION['ti-dry'] && D.FRICTION['ti-dry'].dry, 'dry titanium friction option exists');
}

// ---- custom bolt positions ----
{
  const pp = C.parsePoints('0, 0\n60\t0\n# comment\n120 0\nabc\n0,50; 0,100');
  ok(pp.pts.length === 5 && pp.bad.length === 1, 'custom positions: comma, tab, space, ";" pairs and comments read; bad line reported');
  const base = { patOn: true, patR: 0, FQ: 0 };
  // a 3 x 2 grid entered as custom positions (shifted origin) gives the rectangular result
  const rectS = Object.assign({}, base, { patType: 'rect', patNx: 3, patNy: 2, patSx: 50, patSy: 40, patPerimeter: false, patFz: 6, patMx: 80, patMy: -40, patFx: 1, patMz: 30, patXF: 10, patYF: -5 });
  const pts = C.patternBolts(stateFrom(rectS)).map(p => (p.x + 200) + ', ' + (p.y + 100)).join('\n');
  const cuS = Object.assign({}, rectS, { patType: 'custom', patPts: pts, patXF: 210, patYF: 95 });
  const R = C.calculate(stateFrom(rectS)).pat, U = C.calculate(stateFrom(cuS)).pat;
  near(U.cx0, 200, 1e-12, 'custom: centroid x'); near(U.cy0, 100, 1e-12, 'custom: centroid y');
  R.bolts.forEach((b, i) => { near(U.bolts[i].FA, b.FA, 1e-9, 'custom grid = rect, tension bolt ' + b.i); near(U.bolts[i].FQ, b.FQ, 1e-9, 'custom grid = rect, shear bolt ' + b.i); });
  // irregular pattern (Σxy ≠ 0): equilibrium of force and both moments
  const irr = C.calculate(stateFrom(Object.assign({}, base, { patType: 'custom', patPts: '0, 0\n70, 0\n140, 10\n0, 60\n100, 80', patFz: 6, patXF: 130, patYF: 70, patMx: 50, patMy: -30 }))).pat;
  ok(Math.abs(irr.Sxy) > 1, 'irregular pattern has Σxy ≠ 0');
  near(irr.bolts.reduce((s, b) => s + b.FA, 0), 6000, 1e-9, 'irregular: Σ F_A = F_z');
  near(irr.bolts.reduce((s, b) => s + b.FA * b.y, 0), 50000 + 6000 * irr.yF, 1e-9, 'irregular: Σ F_A·y = M_x');
  near(irr.bolts.reduce((s, b) => s + b.FA * b.x, 0), 30000 + 6000 * irr.xF, 1e-9, 'irregular: Σ F_A·x = −M_y');
  // the result does not depend on the origin the user picks
  const sh = C.calculate(stateFrom(Object.assign({}, base, { patType: 'custom', patPts: '-500, 300\n-430, 300\n-360, 310\n-500, 360\n-400, 380', patFz: 6, patXF: -370, patYF: 370, patMx: 50, patMy: -30 }))).pat;
  irr.bolts.forEach((b, i) => near(sh.bolts[i].FA, b.FA, 1e-9, 'origin-independent, bolt ' + b.i));
  // bolts on a diagonal line: moment across the line cannot be carried → warning; along the line it is
  const line = C.calculate(stateFrom(Object.assign({}, base, { patType: 'custom', patPts: '0, 0\n30, 30\n60, 60', patMx: 60 })));
  ok(line.issues.some(i => /one line/.test(i.text)), 'collinear bolts: warning for the moment about the line');
  near(line.pat.bolts.reduce((s, b) => s + b.FA * (b.x + b.y) / Math.SQRT2, 0), 60000 / Math.SQRT2, 1e-9, 'collinear bolts: moment component along the line carried');
  // heel model: heel at the outermost bolt plus the edge distance
  const heel = C.calculate(stateFrom(Object.assign({}, base, { patType: 'custom', patPts: '0, 0\n0, 100\n50, 50', patMethod: 'heel', patMx: 100, patEdge: 20 }))).pat;
  near(heel.c, 50 + 20, 1e-12, 'custom heel line at outermost bolt + edge');
  const bad = C.calculate(stateFrom(Object.assign({}, base, { patType: 'custom', patPts: '10, 10' })));
  ok(bad.issues.some(i => i.level === 'error'), 'custom pattern with one bolt is an error');
}

// ---- mixed bolt sizes in one pattern ----
{
  const pp = C.parsePoints('0, 0, M6\n10 0 m10x1.25\n5, 5, M7\n3, 3');
  ok(pp.pts.length === 3 && pp.pts[0].size === 'M6' && pp.pts[1].size === 'M10x1.25' && !pp.pts[2].size && pp.bad[0] === 3, 'size column parsed; unknown size rejected');
  const base = { thread: 'M10', cls: '10.9', plates: [{ mat: 'S235', t: 15 }, { mat: 'S235', t: 20 }], FQ: 0, patOn: true, patType: 'custom', patR: 0,
    patFz: 12, patXF: 80, patYF: 50, patMx: 400, patMy: -150, patFx: 1, patFy: 3, patMz: 120 };
  const plainPts = '0, 0\n160, 0\n0, 100\n160, 100\n80, 0\n80, 100';
  const mixPts = '0, 0\n160, 0\n0, 100\n160, 100\n80, 0, M6\n80, 100, M6';
  // equal weights reproduce the unweighted formulas (centroid and heel)
  for (const method of ['centroid', 'heel']) {
    const s = stateFrom(Object.assign({}, base, { patPts: '0, 0\n70, 0\n140, 10\n0, 60\n100, 80', patMethod: method }));
    const a = C.boltPattern(s), b = C.boltPattern(s, null, { k: [2, 2, 2, 2, 2], A: [5, 5, 5, 5, 5] });
    a.bolts.forEach((x, i) => { near(b.bolts[i].FA, x.FA, 1e-9, 'equal weights = unweighted (' + method + '), tension ' + x.i); near(b.bolts[i].FQ, x.FQ, 1e-9, 'equal weights = unweighted (' + method + '), shear ' + x.i); });
  }
  const tagged = C.calculate(stateFrom(Object.assign({}, base, { patPts: plainPts.split('\n').map(l => l + ', M10').join('\n') }))).pat;
  const plain = C.calculate(stateFrom(Object.assign({}, base, { patPts: plainPts }))).pat;
  ok(!tagged.mixed, 'all bolts tagged with the section-1 size: not mixed');
  plain.bolts.forEach((x, i) => near(tagged.bolts[i].FA, x.FA, 1e-12, 'tagged same size = untagged, bolt ' + x.i));
  const r = C.calculate(stateFrom(Object.assign({}, base, { patPts: mixPts }))), P = r.pat;
  ok(P.mixed && P.weighted && P.groups.length === 2, 'mixed sizes: two size groups, weighted sharing');
  near(P.bolts.reduce((s, b) => s + b.FA, 0), 12000, 1e-9, 'mixed: Σ F_A = F_z');
  near(P.bolts.reduce((s, b) => s + b.FA * b.y, 0), P.Mx, 1e-9, 'mixed: Σ F_A·y = M_x');
  near(P.bolts.reduce((s, b) => s + b.FA * b.x, 0), -P.My, 1e-9, 'mixed: Σ F_A·x = −M_y');
  near(P.bolts.reduce((s, b) => s + b.qx, 0), 1000, 1e-9, 'mixed: Σ q_x = F_x');
  near(P.bolts.reduce((s, b) => s + b.qy, 0), 3000, 1e-9, 'mixed: Σ q_y = F_y');
  near(P.bolts.reduce((s, b) => s + b.x * b.qy - b.y * b.qx, 0), 120000, 1e-9, 'mixed: Σ (x q_y − y q_x) = M_z about C');
  const m10 = P.groups.find(g => g.size === 'M10'), m6 = P.groups.find(g => g.size === 'M6');
  ok(m10.k > m6.k && m10.As > m6.As, 'M10 stiffer and larger than M6');
  ok(P.bolts[3].FA > plain.bolts[3].FA && P.bolts[5].FA < plain.bolts[5].FA, 'stiffer bolts take more, the smaller ones less');
  near(r.FAmax, m10.FAmax, 1e-12, 'detailed results use the section-1 size group');
  ok(m6.r && m6.r.valid && m6.r.g.d === 6, 'the other size is checked on its own');
  near(m6.r.FAmax, m6.FAmax, 1e-9, 'sub-check uses the group maximum tension');
  const fail = C.calculate(stateFrom(Object.assign({}, base, { patPts: mixPts, patFz: 40, patMx: 1500 })));
  ok(fail.issues.some(i => i.level === 'error' && /^M6 10\.9 bolts/.test(i.text)), 'a failing other size is reported');
  const none = C.calculate(stateFrom(Object.assign({}, base, { patPts: '0, 0, M8\n100, 0, M8\n50, 60, M12' })));
  ok(none.issues.some(i => /no bolt in the pattern is the M10 10\.9 from sections 1–3/.test(i.text)), 'section-1 size not used: warned');
  const si = C.sizeInput({ thread: 'M10', engage: 15, mode: 'torque', MA: 50, holeFit: 'custom', dhCustom: 11 }, 'M6');
  ok(si.thread === 'M6' && Math.abs(si.engage - 9) < 1e-9 && si.mode === 'nu' && Math.abs(si.dhCustom - 6.6) < 1e-9 && !si.patOn, 'size input scales engagement and hole, torque → ν');
}

// ---- different property classes in one pattern ----
{
  ok(C.normClass('12.9') === '12.9' && C.normClass('a4-70') === 'A2-70' && C.normClass('A2-80') === 'A4-80' && C.normClass('ti5') === 'Ti5' && C.normClass('9.9') === null, 'property class names and aliases');
  const pp = C.parsePoints('0, 0, M6, 12.9\n1, 0, 12.9, M6\n2, 0, A4-70\n3, 0, M6, M8\n4, 0, 12.9, 8.8\n5, 0, 9.9');
  ok(pp.pts.length === 3 && pp.pts[0].size === 'M6' && pp.pts[0].cls === '12.9' && pp.pts[1].size === 'M6' && pp.pts[1].cls === '12.9' && !pp.pts[2].size && pp.pts[2].cls === 'A2-70', 'size and class in either order');
  ok(pp.bad.join() === '4,5,6', 'two sizes, two classes or an unknown class are rejected');
  const base = { joint: 'nut', thread: 'M10', cls: '8.8', plates: [{ mat: 'S235', t: 15 }, { mat: 'S235', t: 20 }], FQ: 0, washerGrade: '300HV',
    patOn: true, patType: 'custom', patEdge: 15, patFz: 30, patXF: 100, patYF: 40, patMx: 3000, patFy: 6, patR: 0.6 };
  const all = C.calculate(stateFrom(Object.assign({}, base, { patPts: '0, 0\n100, 0\n200, 0\n0, 80\n100, 80\n200, 80' })));
  const up = C.calculate(stateFrom(Object.assign({}, base, { patPts: '0, 0\n100, 0\n200, 0\n0, 80, 12.9\n100, 80, 12.9\n200, 80, 12.9' })));
  ok(up.pat.mixed && up.pat.mixedClass && !up.pat.mixedSize && up.pat.groups.length === 2, 'same size, two classes: two bolt types');
  const g129 = up.pat.groups.find(g => g.cls === '12.9');
  ok(g129 && g129.r.valid && g129.r.bc.key === '12.9' && g129.r.g.d === 10, 'the 12.9 bolts are checked as 12.9');
  near(g129.k, up.pat.groups.find(g => g.cls === '8.8').k, 1e-9, 'steel classes have the same stiffness (same E)');
  all.pat.bolts.forEach((b, i) => near(up.pat.bolts[i].FA, b.FA, 1e-9, 'equal stiffness: sharing unchanged, bolt ' + b.i));
  ok(all.status === 'error' && up.status !== 'error', 'upgrading the loaded row to 12.9 makes the pattern pass');
  ok(up.issues.some(i => /look alike/.test(i.text)), 'same size, different class: marking note');
  const ss = C.calculate(stateFrom(Object.assign({}, base, { friction: 'ss-paste', patFz: 6, patMx: 300, patFy: 1, patPts: '0, 0\n100, 0\n200, 0\n0, 80, A2-70\n100, 80, A2-70\n200, 80, A2-70' }))).pat;
  const kS = ss.groups.find(g => g.cls === 'A2-70').k, kC = ss.groups.find(g => g.cls === '8.8').k;
  ok(kS < kC, 'stainless bolts (lower E) are a little softer and take a little less');
  const none = C.calculate(stateFrom(Object.assign({}, base, { patPts: '0, 0, 10.9\n100, 0, 10.9\n50, 60, 10.9' })));
  ok(none.issues.some(i => /no bolt in the pattern is the M10 8\.8 from sections 1–3/.test(i.text)), 'section-1 bolt type not used: warned');
  const si = C.sizeInput({ thread: 'M10', cls: '8.8' }, 'M10', null, '12.9');
  ok(si.cls === '12.9' && si.thread === 'M10', 'size input sets the class');
}

// ---- plastic T-stub models ----
{
  const ang = P.PRESETS.find(p => p.id === 'pry-angle').s;
  const r = C.calculate(stateFrom(Object.assign({}, ang, { pryUlt: 'both', pryGamma: 1.5 }))), U = r.pry.ult, E = U.en, A = U.aisc;
  near(U.Fed, 12000, 1e-9, 'design load γ·T');
  near(E.Mpl, 0.25 * 60 * 100 * 235, 1e-9, 'M_pl,Rd = 0.25·l_eff·t²·f_y');
  near(E.modes[0].F, 2 * E.Mpl / 25, 1e-9, 'mode 1 per bolt = 2·M_pl/m');
  near(E.modes[1].F, (E.Mpl + 30 * E.FtRd) / 55, 1e-9, 'mode 2 per bolt = (M_pl + n·F_t,Rd)/(m + n)');
  near(E.FtRd, 0.9 * 800 * r.g.As / 1.25, 1e-9, 'F_t,Rd = 0.9·f_ub·A_s/γM2');
  near(E.LbStar, 8.8 * Math.pow(25, 3) * r.g.As / (60 * 1000), 1e-9, 'L_b* = 8.8·m³·A_s/(l_eff·t³)');
  ok(E.prying && E.gov.id === '2' && Math.abs(E.FRd - 24628) < 5, 'angle: mode 2 governs, 24.6 kN per bolt');
  near(A.B, 0.75 * 0.75 * 800 * Math.PI * 25, 1e-9, 'AISC: B = φ·0.75·F_u·A_b');
  ok(Math.abs(A.tc - 12.06) < 0.01 && Math.abs(A.Tav - 31330) < 20 && Math.abs(A.treq - 5.21) < 0.01 && A.q === 0, 'AISC: t_c, available tension, t_req, no prying at γ·T');
  ok(r.checks.filter(c => c.id === 'T-stub').length === 2 && r.status !== 'error', 'two T-stub checks, both pass');
  const thin = C.calculate(stateFrom(Object.assign({}, ang, { pryUlt: 'aisc', pryT: 6 }))).pry.ult.aisc;
  ok(thin.q > 0 && thin.Tav < A.Tav, 'AISC: a thin flange pries (q > 0) and carries less');
  const over = C.calculate(stateFrom(Object.assign({}, ang, { pryUlt: 'en', FAmax: 20 })));
  ok(over.issues.some(i => i.level === 'error' && /T-stub \(EN 1993-1-8\)/.test(i.text)), 'EN T-stub overloaded: error');
  const ts = P.PRESETS.find(p => p.id === 'pry-tstub').s;
  const thick = C.calculate(stateFrom(Object.assign({}, ts, { plates: [{ mat: 'S235', t: 15 }, { mat: 'S235', t: 20 }] }))).pry.ult.en;
  ok(!thick.prying && thick.modes.length === 2 && Math.abs(thick.modes[0].F - thick.Mpl / thick.m) < 1e-6, 'long bolt (L_b > L_b*): no prying, modes 1–2 = M_pl/m');
  const ex = C.calculate(stateFrom(ts));
  ok(ex.status !== 'error' && ex.pry.ult.en.m === 30 - 0.8 * 12, 'T-stub example passes, m = b − 0.8·r');
  ok(!C.calculate(stateFrom(ang)).pry.ult, 'no plastic check unless chosen');
  const gj = C.calculate(stateFrom(Object.assign({}, ang, { pryUlt: 'both', plates: [{ mat: 'GJL250', t: 10 }, { mat: 'S235', t: 15 }] })));
  ok(!gj.pry.ult.en && gj.issues.some(i => /ductile flange/.test(i.text)), 'brittle flange: plastic models skipped with a warning');
}

// ---- opened eccentric joint ----
{
  const ex = P.PRESETS.find(p => p.id === 'ecc-bracket').s;
  const closed = C.calculate(stateFrom(ex));
  ok(closed.ecc.open && !closed.ecc.open.atMin.open && closed.ecc.open.FabMin > 4000, 'bracket at 4 kN stays closed: unchanged');
  const at = FA => C.calculate(stateFrom(Object.assign({}, ex, { FAmax: FA, FAmin: FA })));
  const Fab = closed.ecc.open.FabMin / 1000;
  near(Fab * 1000 * (1 - closed.ecc.PhiEn) + Fab * 1000 * closed.ecc.u * (closed.ecc.a - closed.ecc.ssym) / closed.ecc.den, closed.FVmin, 1e-9, 'F_Aab: closed-joint residual clamp load = F_KA');
  const r1 = at(Fab * 0.999), r2 = at(Fab * 1.001);
  ok(!r1.ecc.open.atMin.open && r2.ecc.open.atMin.open, 'opens just above F_Aab');
  ok(Math.abs(r2.ecc.open.atMin.FS - (r2.FVmin + r2.ecc.PhiEn * r2.FAmax)) < 5, 'bolt force continuous at the opening limit');
  const r3 = at(30), o = r3.ecc.open.atMin;
  ok(o.FS > r3.FVmin + r3.ecc.PhiEn * 30000 && o.FS > r3.ecc.open.lever * 30000, 'opened: bolt force above the linear line and above the lever law');
  const big = at(300).ecc.open;
  ok(Math.abs(big.atMin.FS / 300000 / big.lever - 1) < 0.05, 'large loads: bolt force tends to the lever law F_A·ξ_A/ξ_B');
  ok(o.x > 0 && o.x < 60 && o.gapU > 0, 'contact zone shorter than c_T, gap at U');
  ok(r3.FSmax >= r3.ecc.open.FSmaxLin && at(45).FSmax > at(45).ecc.open.FSmaxLin && r3.FKRmin > 0 && Math.abs(r3.FKRmin - (o.FS - 30000)) < 1e-6, 'opened: higher F_S,max, contact force F_S − F_A stays positive');
  ok(r3.status === 'error' && r3.checks.some(c => /one-sided/.test(c.label) && c.status === 'error'), 'opening not allowed: error');
  const allowed = C.calculate(stateFrom(P.PRESETS.find(p => p.id === 'ecc-open').s));
  ok(allowed.status === 'warn' && allowed.checks.some(c => /opening allowed/.test(c.label) && c.status === 'warn'), 'opening allowed example: warning only');
  ok(allowed.FKerf < allowed.ecc.FKA, 'opening allowed: F_KA not in the required clamp load');
  const cyc = C.calculate(stateFrom(Object.assign({}, ex, { FAmax: 30, FAmin: 0 })));
  ok(cyc.sigA > cyc.ecc.open.sigAlin * 1.3, 'cyclic load through the opening: larger stress amplitude than the closed formula');
  const mb = C.calculate(stateFrom(Object.assign({}, ex, { FAmax: 30, FAmin: 30, eccMB: 150 })));
  ok(mb.ecc.open.FabMin < r3.ecc.open.FabMin && mb.ecc.open.atMin.FS > o.FS, 'a bending moment M_B opens the joint earlier and raises the bolt force');
  const out = C.calculate(stateFrom(Object.assign({}, ex, { FAmax: 30, eccS: 40 })));
  ok(out.ecc.open.outside && out.issues.some(i => /outside the interface/.test(i.text)), 'bolt outside the interface: warned');
}

// ---- different clamped parts in one pattern ----
{
  const base = [{ mat: 'S235', t: 10 }, { mat: '6082T6', t: 15 }];
  const ps = C.parseStacks('boss: S235 10, S235 45\n@spacer: 8, 30 # comment\nbad line\nx: S999 5\n\nlong: 1, 1, 1, 1, 1, 1', base);
  ok(ps.stacks.boss && ps.stacks.boss[1].mat === 'S235' && ps.stacks.boss[1].t === 45, 'stack with materials parsed');
  ok(ps.stacks.spacer && ps.stacks.spacer[0].mat === 'S235' && ps.stacks.spacer[1].mat === '6082T6' && ps.stacks.spacer[1].t === 30, 'thickness alone keeps the section-2 material at that position');
  ok(ps.bad.join() === '3,4,6', 'unreadable line, unknown material, more than 5 parts rejected');
  ok(C.parseStacks('b: s235 5, 6082t6 7').stacks.b[1].mat === '6082T6', 'material names ignore case');
  const pp = C.parsePoints('0, 0, @boss\n1, 0, M6, @boss, tapped\n2, 0, @a, @b');
  ok(pp.pts[0].stack === 'boss' && pp.pts[1].stack === 'boss' && pp.pts[1].size === 'M6' && pp.pts[1].joint === 'tapped' && pp.bad[0] === 3, '@stack token parsed, two stacks rejected');
  ok(C.sizeInput({ thread: 'M10', plates: base }, 'M10', null, null, null, ps.stacks.boss).plates[1].t === 45, 'size input takes the stack');
  const ex = P.PRESETS.find(p => p.id === 'pat-stacks').s;
  const r = C.calculate(stateFrom(ex)), PT = r.pat;
  ok(PT.mixed && PT.mixedStack && !PT.mixedSize && !PT.mixedClass && !PT.mixedJoint && PT.groups.length === 2, 'two part stacks: two bolt types');
  const gM = PT.groups.find(g => g.main), gB = PT.groups.find(g => g.stack === 'boss');
  ok(gB.r.valid && Math.abs(gB.r.lK - r.lK - 30) < 1e-9, 'the boss bolts are checked with their own clamp length (30 mm longer)');
  ok(gB.k < gM.k && PT.bolts[2].FA < PT.bolts[2].FAeq, 'the longer, softer boss bolts take less than equal sharing');
  near(PT.bolts.reduce((s, b) => s + b.FA, 0), 30000, 1e-9, 'part stacks: Σ F_A = F_z');
  ok(r.status !== 'error', 'part stack example passes');
  ok(/@boss/.test(gB.label) && /section 2 parts/.test(gM.label), 'labels name the stack');
  const same = C.calculate(stateFrom(Object.assign({}, ex, { patStacks: 'boss: S235 10, S235 15' }))).pat;
  const plainP = C.calculate(stateFrom(Object.assign({}, ex, { patPts: ex.patPts.replace(/, @boss/g, '') }))).pat;
  same.bolts.forEach((b, i) => near(b.FA, plainP.bolts[i].FA, 1e-9, 'stack equal to section 2: same sharing, bolt ' + b.i));
  const unk = C.calculate(stateFrom(Object.assign({}, ex, { patStacks: '' })));
  ok(unk.issues.some(i => i.level === 'error' && /@boss is not defined/.test(i.text)), 'undefined stack: error');
  const tp = C.calculate(stateFrom(Object.assign({}, ex, { patPts: ex.patPts.replace(/@boss/g, '@boss, tapped') }))).pat;
  const gT = tp.groups.find(g => g.stack === 'boss');
  ok(gT.joint === 'tapped' && gT.r.valid && gT.input.tapMat === 'S235' && gT.input.plates.length === 1 && gT.r.lK < r.lK, 'stack + tapped: the last part of the stack becomes the threaded part');
}

// ---- different joint types in one pattern ----
{
  ok(C.normJoint('Tapped') === 'tapped' && C.normJoint('hc') === 'helicoil' && C.normJoint('Heli-Coil') === 'helicoil' && C.normJoint('nut') === 'nut' && C.normJoint('bolt') === null, 'joint type names');
  const pp = C.parsePoints('0, 0, tapped\n1, 0, M6, hc, 12.9\n2, 0, nut, tapped');
  ok(pp.pts.length === 2 && pp.pts[0].joint === 'tapped' && pp.pts[1].joint === 'helicoil' && pp.pts[1].size === 'M6' && pp.pts[1].cls === '12.9' && pp.bad[0] === 3, 'joint column parsed, two joints rejected');
  const inp = { joint: 'nut', thread: 'M10', plates: [{ mat: 'S235', t: 12 }, { mat: '6082T6', t: 25 }], engage: 15, tapMat: 'S235', hcLen: 1.5 };
  const toT = C.jointParts(inp, 'tapped', 10);
  ok(toT.plates.length === 1 && toT.tapMat === '6082T6' && toT.engage === 15 && toT.partT === 25, 'nut → tapped: last part becomes the tapped part (engagement ≤ 1.5 d)');
  ok(C.sizeInput(inp, 'M10', null, null, 'helicoil').engage === 15, 'nut → Heli-Coil: coil length h·d');
  const back = C.jointParts(Object.assign({}, inp, { joint: 'tapped', plates: [{ mat: 'S235', t: 12 }], tapMat: '6082T6', engage: 15 }), 'nut', 10);
  ok(back.plates.length === 2 && back.plates[1].mat === '6082T6' && back.plates[1].t === 15, 'tapped → nut: tapped part clamped, as thick as the engagement');
  ok(!!C.jointParts(Object.assign({}, inp, { plates: [{ mat: 'S235', t: 12 }] }), 'tapped', 10).jointError, 'nut → tapped with one part: error');
  const round = C.jointParts(Object.assign({}, inp, toT), 'nut', 10);
  ok(round.plates.length === 2 && round.plates[1].t === 25 && round.plates[1].mat === '6082T6', 'nut → tapped → nut keeps the part thickness');
  ok(C.sizeInput({ thread: 'M10', insD: 14, insP: 1.5 }, 'M10').insD === 14, 'same size keeps the insert outer thread');
  const ex = P.PRESETS.find(p => p.id === 'pat-joints').s;
  const r = C.calculate(stateFrom(ex)), PT = r.pat;
  ok(PT.mixed && PT.mixedJoint && !PT.mixedSize && !PT.mixedClass && PT.groups.length === 2, 'nut + tapped: two bolt types');
  const gN = PT.groups.find(g => g.joint === 'nut'), gT = PT.groups.find(g => g.joint === 'tapped');
  ok(gT.k > 1.5 * gN.k, 'the tapped screw (short clamp length) is much stiffer than the through-bolt');
  ok(gT.r.valid && gT.r.esv && gT.r.lK < r.lK, 'the tapped type is checked as a screw joint with its shorter clamp length');
  ok(PT.bolts[2].FA > PT.bolts[2].FAeq && PT.bolts[0].FA < PT.bolts[0].FAeq, 'stiffer tapped screws take more than equal sharing');
  near(PT.bolts.reduce((s, b) => s + b.FA, 0), 30000, 1e-9, 'nut + tapped: Σ F_A = F_z');
  ok(r.status !== 'error', 'mixed joint example passes');
  const one = C.calculate(stateFrom(Object.assign({}, ex, { plates: [{ mat: 'S235', t: 12 }] })));
  ok(one.issues.some(i => i.level === 'error' && /two clamped parts/.test(i.text)), 'tapped lines with one clamped part: error');
}

// ---- flexible flange (beam on elastic bolt supports) ----
{
  const base = { thread: 'M8', cls: '8.8', plates: [{ mat: 'S235', t: 10 }, { mat: 'S235', t: 20 }], FQ: 0,
    patOn: true, patType: 'rect', patNx: 5, patNy: 1, patSx: 60, patSy: 0, patLx: 280, patLy: 40, patPerimeter: false, patFz: 12, patXF: 90, patR: 0 };
  const rig = C.calculate(stateFrom(base)).pat;
  const fl = C.calculate(stateFrom(Object.assign({}, base, { patFlex: true }))).pat;
  ok(fl.flex && !rig.flex, 'flexible model only when ticked');
  near(fl.bolts.reduce((s, b) => s + b.FA, 0), 12000, 1e-9, 'flexible: bolt loads add up to F_z');
  near(fl.bolts.reduce((s, b) => s + b.FA * b.x, 0), 12000 * 90, 1e-9, 'flexible: moment equilibrium about the centre');
  near(rig.bolts[4].FA, 12000 / 5 + 12000 * 90 * 120 / rig.Sx2, 1e-12, 'rigid: load offset x_F acts as a moment');
  fl.bolts.forEach((b, i) => near(b.FArigid, rig.bolts[i].FA, 1e-12, 'rigid comparison stored, bolt ' + b.i));
  ok(fl.FAmax > 1.2 * rig.FAmax && fl.critA.i === 4, 'thin flange: the bolt next to the load carries much more than the rigid model says');
  const stiffF = C.calculate(stateFrom(Object.assign({}, base, { patFlex: true, patFt: 3000 }))).pat;
  stiffF.bolts.forEach((b, i) => near(b.FA, rig.bolts[i].FA, 1e-3, 'very stiff flange approaches the rigid model, bolt ' + b.i));
  const sym = C.calculate(stateFrom(Object.assign({}, base, { patFlex: true, patXF: 0 }))).pat;
  near(sym.bolts[0].FA, sym.bolts[4].FA, 1e-9, 'symmetric load: symmetric bolt loads');
  const ex = C.calculate(stateFrom(Object.assign({}, base, { patFlex: true })));
  ok(ex.checks.some(c => /Flange bending \(flexible/.test(c.label)), 'flange bending check listed');
  near(ex.pat.flex.sig, ex.pat.flex.Mmax / (40 * 100 / 6), 1e-12, 'flange stress M / (b t^2 / 6)');
  // two rows: x from the beam, y rigid
  const two = C.calculate(stateFrom(Object.assign({}, base, { patFlex: true, patNy: 2, patSy: 30, patYF: 10 }))).pat;
  near(two.bolts.reduce((s, b) => s + b.FA * b.y, 0), 12000 * 10, 1e-9, 'two rows: M_x from y_F shared rigidly');
  const circ = C.calculate(stateFrom(Object.assign({}, base, { patFlex: true, patType: 'circle' })));
  ok(!circ.pat.flex && circ.pat.plate, 'circular pattern: plate model instead of the beam');
  const row = C.calculate(stateFrom(Object.assign({}, base, { patFlex: true, patFlexModel: 'plate' })));
  ok(!row.pat.plate && row.issues.some(i => /Plate flange: needs at least three bolts not on one line/.test(i.text)), 'plate model with one bolt row: rigid model, warned');
}

// ---- plate flange (2-D) and flexible base ----
{
  const base = { thread: 'M10', cls: '8.8', plates: [{ mat: 'S235', t: 12 }, { mat: 'S235', t: 20 }], FQ: 0,
    patOn: true, patType: 'rect', patNx: 3, patNy: 2, patSx: 80, patSy: 80, patLx: 220, patLy: 140, patPerimeter: false,
    patFz: 30, patXF: 40, patYF: 10, patMx: 200, patMy: -150, patR: 0, patFlex: true, patFlexModel: 'plate' };
  const rig = C.calculate(stateFrom(Object.assign({}, base, { patFlex: false }))).pat;
  const sumF = p => p.bolts.reduce((s, b) => s + b.FA, 0), sumX = p => p.bolts.reduce((s, b) => s + b.FA * b.x, 0), sumY = p => p.bolts.reduce((s, b) => s + b.FA * b.y, 0);
  const eq = (p, lab) => {
    near(sumF(p), 30000, 1e-9, lab + ': Σ F_A = F_z');
    near(sumY(p), sumY(rig), 1e-9, lab + ': Σ F_A·y = M_x + F_z·y_F');
    near(sumX(p), sumX(rig), 1e-9, lab + ': Σ F_A·x = −M_y + F_z·x_F');
  };
  const pl = C.calculate(stateFrom(base));
  ok(pl.pat.plate && !pl.pat.flex, 'plate model chosen');
  eq(pl.pat, 'plate');
  const dev = p => Math.max(...p.bolts.map(b => Math.abs(b.FA - b.FArigid)));
  ok(dev(pl.pat) > 0.1 * rig.FAmax, 'plate: load split differs from the rigid model');
  pl.pat.bolts.forEach((b, i) => near(b.FArigid, rig.bolts[i].FA, 1e-12, 'plate: rigid comparison stored, bolt ' + b.i));
  ok(pl.checks.some(c => /Flange plate bending/.test(c.label)) && !pl.checks.some(c => /Base plate bending/.test(c.label)), 'plate: flange check, no base check on a rigid base');
  const stiff = C.calculate(stateFrom(Object.assign({}, base, { patFt: 3000 }))).pat;
  stiff.bolts.forEach((b, i) => near(b.FA, rig.bolts[i].FA, 2e-3, 'very stiff plate approaches the rigid model, bolt ' + b.i));
  const thin = C.calculate(stateFrom(Object.assign({}, base, { patFt: 6 }))).pat;
  ok(thin.plate.sF.sig > 2 * pl.pat.plate.sF.sig && dev(thin) > dev(pl.pat), 'thinner plate: higher stress, further from the rigid model');
  // symmetric load on a symmetric pattern
  const sym = C.calculate(stateFrom(Object.assign({}, base, { patXF: 0, patYF: 0, patMx: 0, patMy: 0 }))).pat;
  sym.bolts.forEach(b => near(b.FA, sym.bolts.find(o => Math.abs(o.x + b.x) < 1e-9 && Math.abs(o.y + b.y) < 1e-9).FA, 1e-6, 'symmetric plate: point-symmetric bolt loads, bolt ' + b.i));
  // circular flange, load at the centre: all bolts equal
  const circ = C.calculate(stateFrom(Object.assign({}, base, { patType: 'circle', patN: 8, patPCD: 160, patDf: 200, patXF: 0, patYF: 0, patMx: 0, patMy: 0 }))).pat;
  circ.bolts.forEach(b => near(b.FA, 30000 / 8, 0.04, 'circular plate, central load: F_z/n within the mesh scatter, bolt ' + b.i));
  const circM = C.calculate(stateFrom(Object.assign({}, base, { patType: 'circle', patN: 8, patPCD: 160, patDf: 200, patXF: 0, patYF: 0 }))).pat;
  near(sumY(circM), 200000, 1e-9, 'circular plate: Σ F_A·y = M_x');
  // flexible base: limits and equilibrium
  const bedStiff = C.calculate(stateFrom(Object.assign({}, base, { patBase: 'bed', patKs: 1e5, patBt: 20 }))).pat;
  bedStiff.bolts.forEach((b, i) => ok(Math.abs(b.FA - pl.pat.bolts[i].FA) < 30, 'very stiff bed: rigid-base result, bolt ' + b.i));
  const edgeStiff = C.calculate(stateFrom(Object.assign({}, base, { patBase: 'edges', patBt: 2000 }))).pat;
  edgeStiff.bolts.forEach((b, i) => ok(Math.abs(b.FA - pl.pat.bolts[i].FA) < 30, 'very thick edge-supported base: rigid-base result, bolt ' + b.i));
  const soft = C.calculate(stateFrom(Object.assign({}, base, { patBase: 'bed', patKs: 2, patBt: 20 })));
  eq(soft.pat, 'soft bed');
  ok(soft.pat.plate.sB && soft.checks.some(c => /Base plate bending/.test(c.label)), 'flexible base: base bending check');
  const edges = C.calculate(stateFrom(Object.assign({}, base, { patBase: 'edges', patBt: 15 })));
  eq(edges.pat, 'edge-supported base');
  ok(edges.issues.some(i => /simply supported along the flange outline/.test(i.text)), 'edge-supported base: note');
  ok(C.calculate(stateFrom(Object.assign({}, base, { patBase: 'bed', patKs: 0, patBt: 20 }))).issues.some(i => /bedding modulus/.test(i.text)), 'bed without k_s: rigid model, warned');
  // custom positions, load right on bolt 1: bolt 1 takes nearly everything
  const cu = C.calculate(stateFrom(Object.assign({}, base, { patType: 'custom', patPts: '0,0\n100,0\n100,80\n0,80', patXF: 0, patYF: 0, patMx: 0, patMy: 0 }))).pat;
  ok(cu.plate && cu.bolts[0].FA > 0.9 * 30000, 'custom plate: load over bolt 1 goes into bolt 1');
  near(sumF(cu), 30000, 1e-9, 'custom plate: Σ F_A = F_z');
  // mesh convergence of the bolt loads
  const pts = [-80, 0, 80].flatMap(x => [-40, 40].map(y => ({ x, y })));
  const run = ne => C.flexPlate(pts, { outline: { type: 'rect', x0: 0, y0: 0, hx: 110, hy: 70 }, hub: { type: 'rect', x0: 40, y0: 10, hx: 20, hy: 20 }, t: 12, E: 210000, nu: 0.3, kb: pts.map(() => 1e6), Fz: 30000, Mx0: 0, My0: 0, xF: 40, yF: 10, base: null, exclR: 8, ne });
  const r24 = run(32), r48 = run(64);
  r24.R.forEach((v, i) => ok(Math.abs(v - r48.R[i]) < 0.03 * 30000 / 6 * 6 * 0.1 + 0.03 * Math.abs(r48.R[i]), 'mesh 32 vs 64 within 3 %, bolt ' + (i + 1)));
  near(r24.sF.sig, r48.sF.sig, 0.2, 'mesh 32 vs 64: nominal stress within 20 %');
  // banded Cholesky against a dense solve
  const n = 7, bw = 2, A = Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => (i === j ? 4 + i : Math.abs(i - j) <= bw ? 1 / (1 + i + j) : 0)));
  const B = A.map((r, i) => Float64Array.from({ length: bw + 1 }, (_, k) => (i + k < n ? r[i + k] : 0)));
  const x = C.bandSolve(B, [1, 2, 3, 4, 5, 6, 7], bw);
  A.forEach((r, i) => near(r.reduce((s, v, j) => s + v * x[j], 0), i + 1, 1e-12, 'banded Cholesky: A·x = b, row ' + i));
  // the example
  const ex = C.calculate(stateFrom(P.PRESETS.find(e => e.id === 'pat-plate-base').s));
  ok(ex.pat.plate && ex.pat.plate.base && ex.status !== 'error', 'plate base example: plate on a flexible base, passes');
}

// ---- eccentric clamping and loading ----
{
  const base = { FAmax: 6, FQ: 0, plates: [{ mat: 'S235', t: 15 }, { mat: 'S235', t: 15 }] };
  const con = C.calculate(stateFrom(base));
  const z = C.calculate(stateFrom(Object.assign({}, base, { eccOn: true, eccC: 60, eccB: 40, eccS: 0, eccA: 0 })));
  near(z.Phi, con.Phi, 1e-12, 'eccentric s = a = 0 gives the concentric load factor');
  near(z.FZ, con.FZ, 1e-12, 'eccentric s = 0: embedding loss unchanged');
  near(z.bendFactor, 1, 1e-12, 'eccentric a = 0, s = 0: no bending factor');
  ok(z.ecc.FKA === 0, 'centric load: F_KA = 0');
  const e = z.ecc;
  near(e.AD, 60 * 40 - Math.PI / 4 * z.dh * z.dh, 1e-12, 'interface area A_D');
  near(e.IBT, 40 * 60 ** 3 / 12 - Math.PI / 64 * z.dh ** 4, 1e-12, 'interface inertia I_BT');
  const r = C.calculate(stateFrom(Object.assign({}, base, { eccOn: true, eccC: 60, eccB: 40, eccS: 5, eccA: 12 })));
  const E = r.ecc;
  near(E.dPstar, r.res.deltaP + 25 * E.betaP, 1e-12, 'delta_P* = delta_P + s^2 beta_P');
  near(E.dPss, r.res.deltaP + 60 * E.betaP, 1e-12, 'delta_P** = delta_P + s a beta_P');
  near(r.Phi, r.n * E.dPss / (r.res.deltaS + E.dPstar), 1e-12, 'Phi_en* formula');
  ok(r.Phi > con.Phi, 'load beyond the bolt raises the load factor');
  near(E.FKA, 6000 * (12 * 30 - 5 * 30) / (E.IBT / E.AD + 5 * 30), 1e-9, 'F_KA formula (u = c_T/2)');
  ok(r.FKerf >= E.FKA, 'F_KA enters the required clamp load');
  ok(r.bendFactor > 1, 'load further out than the bolt bends the bolt (factor > 1)');
  ok(r.checks.some(c => /eccentric/.test(c.label)), 'opening check listed');
  const ov = C.calculate(stateFrom(Object.assign({}, base, { eccOn: true, eccC: 60, eccB: 40, eccS: 5, eccA: 12, eccI: E.IBers * 4 })));
  ok(!ov.ecc.IBauto && ov.bendFactor < r.bendFactor, 'entered stiffer I_Bers: less bolt bending');
  const mb = C.calculate(stateFrom(Object.assign({}, base, { eccOn: true, eccC: 60, eccB: 40, eccS: 5, eccA: 12, eccMB: 20 })));
  ok(mb.ecc.FKA > E.FKA, 'extra bending moment raises F_KA');
  const bad = C.calculate(stateFrom(Object.assign({}, base, { eccOn: true, eccC: 0 })));
  ok(bad.issues.some(i => i.level === 'error'), 'missing interface size is an error');
}

// ---- load explorer: closed and opened joint ----
{
  require('../js/drawing.js');
  const DR = globalThis.BJ_DRAW, r = C.calculate(stateFrom({})), FV = r.FVmin;
  const own = DR.loadState(r, r.FAmax, FV);
  near(own.FS, FV + r.FSA, 1e-9, 'explorer bolt force at the design load');
  near(own.FK, FV - r.FPA, 1e-9, 'explorer clamp force at the design load');
  const o = DR.loadState(r, own.Fopen, FV);
  ok(o.open && o.FK === 0, 'explorer: joint opens at F_V/(1 − Φ)');
  near(FV + r.Phi * own.Fopen, own.Fopen, 1e-9, 'explorer: bolt force is continuous at opening');
  near(DR.loadState(r, 5000, 0).FS, 5000, 1e-9, 'explorer: a loose bolt carries the whole load');
}
// ---- example gallery and check explanations are complete ----
{
  require('../js/guide.js');
  const G = globalThis.BJ_GUIDE, ids = P.PRESETS.map(p => p.id).sort();
  ok(JSON.stringify(G.GROUPS.flatMap(g => g[1]).sort()) === JSON.stringify(ids), 'every example is in the gallery exactly once');
  for (const p of P.PRESETS) {
    ok(!!G.LOOK[p.id], 'gallery text: ' + p.id);
    for (const c of C.calculate(stateFrom(p.s)).checks) ok(!!G.checkInfo(c), 'explanation for check ' + c.id);
  }
}

// ---- the numbers and steps quoted in Help (Your first joint, Which value should I enter?) ----
{
  const run = o => C.calculate(stateFrom(o)), kN = x => (x / 1000).toFixed(1);
  const failing = r => [...new Set(r.checks.filter(c => c.status === 'error').map(c => c.id))].join();
  const start = run({}), html = require('fs').readFileSync(require('path').join(__dirname, '../index.html'), 'utf8');
  ok(kN(start.MA) === '65.1' && start.status === 'ok' && start.FAmax === 8000, 'Help: starting joint');
  ok(failing(run({ FAmax: 12 })) === 'R2,R12', 'Help: 12 kN fails on minimum preload and slipping');
  const wrench = run({ FAmax: 12, method: 'tw-test' }), m12 = run({ FAmax: 12, thread: 'M12' });
  ok(wrench.status === 'ok' && kN(wrench.MA) === '65.1', 'Help: tested friction fixes it at the same torque');
  ok(m12.status === 'ok' && kN(m12.MA) === '112.5', 'Help: M12 fixes it');
  ok(kN(start.FMmin) === '25.6' && kN(run({ method: 'impact' }).FMmin) === '14.5' && failing(run({ method: 'impact' })) !== '', 'Help: tightening method numbers');
  for (const x of ['65.1 N·m', '112.5 N·m', '25.6 kN', '14.5 kN']) ok(html.includes(x), 'Help quotes ' + x);
  for (const m of html.matchAll(/href="#(help-[a-z]+)"/g)) ok(html.includes('id="' + m[1] + '"'), 'Help link target ' + m[1]);
}

// ---- "Watch it" animations: every scene uses the calculated forces ----
{
  globalThis.BJ_CALC = C; globalThis.BJ_DATA = D;
  require('../js/anim.js');
  const A = globalThis.BJ_ANIM, G = globalThis.BJ_GUIDE;
  for (const p of P.PRESETS) {
    const s = stateFrom(p.s), r = C.calculate(s), list = A.scenes(r, s), sc = id => list.find(x => x.id === id);
    ok(!!sc(G.SCENE[p.id]), 'animation of example ' + p.id + ' is available: ' + G.SCENE[p.id]);
    for (const x of list) {
      for (const t of [0, 0.1, 0.33, 0.5, 0.71, 0.9, 1, x.poster]) {
        const v = x.at(t);
        ok(x.lines.every(l => Number.isFinite(v[l.key])) && !!v.cap, `animation values ${p.id}/${x.id} at ${t}`);
        ok(!/NaN|undefined|Infinity/.test(x.draw(t) + A.graph(x, t) + v.cap + x.marks.map(k => k.text)), `animation drawing ${p.id}/${x.id} at ${t}`);
      }
      const jump = [...Array(400).keys()].every(i => x.lines.every(l => { const a = x.at(i / 400)[l.key], b = x.at((i + 1) / 400)[l.key], mx = Math.max(...[0, .25, .5, .75, 1].map(t => Math.abs(x.at(t)[l.key])), 1e-9); return Math.abs(b - a) < 0.08 * mx + 1e-6; }));
      ok(jump, `animation runs without jumps: ${p.id}/${x.id}`);
    }
    near(sc('tighten').at(0.75).F, r.FMmin, 1e-9, 'animation: preload after tightening ' + p.id);
    if (r.dT === 0 && r.FVmin > 0) near(sc('tighten').at(1).F, r.FVmin, 1e-9, 'animation: preload after settling ' + p.id);
    if (sc('cycle')) { near(sc('cycle').at(1).P, r.FAmax, 1e-9, 'animation: cycle peak'); near(sc('cycle').at(1).K, r.FKRmin, 1e-6, 'animation: clamping left at the peak ' + p.id); }
    if (sc('slide')) near(sc('slide').at(1).R / r.FQ, r.SG, 1e-6, 'animation: friction limit matches the slip check ' + p.id);
    if (sc('ecc') && r.ecc.open.curve) { const x = sc('ecc'), t = 0.92 * r.FAmax / r.ecc.open.top; near(x.at(t).S, r.ecc.open.atMin.FS, 0.005, 'animation: opened bolt force ' + p.id); near(x.at(t).K, r.FKRmin, 0.02, 'animation: opened clamp force ' + p.id); }
    if (sc('ecc') && !r.ecc.open.curve) near(sc('ecc').at(1).K, r.FKRmin, 1e-6, 'animation: off-centre clamp force ' + p.id);
    if (sc('pry')) near(sc('pry').at(1).B, r.pry.T + r.pry.Q, 1e-6, 'animation: bolt load with prying ' + p.id);
    if (sc('heat')) near(sc('heat').at(1).F - sc('heat').at(0).F, r.dFth, 1e-6, 'animation: thermal change ' + p.id);
  }
}

// ---- every example computes, has no NaN and is not failing ----
for (const p of P.PRESETS) {
  const r = C.calculate(stateFrom(p.s));
  ok(r.valid, 'preset valid: ' + p.id);
  const nums = ['MA', 'FMmax', 'FMmin', 'FKRmin', 'SF', 'Phi', 'FZ'].map(k => r[k]);
  ok(nums.every(x => Number.isFinite(x)), 'preset numbers finite: ' + p.id);
  ok(r.status !== 'error', 'preset has no errors: ' + p.id + ' ' + r.issues.filter(i => i.level === 'error').map(i => i.text).join(' | '));
}

// ---- custom bolt positions: nothing readable entered yet gives a clear message ----
for (const [pts, bad] of [['', 0], ['abc', 1], [undefined, 0]]) {
  for (const flex of [false, true]) {
    const r = C.calculate(stateFrom({ patOn: true, patType: 'custom', patPts: pts, patFlex: flex }));
    ok(!r.valid && r.issues.some(i => i.level === 'error' && /at least two bolts/.test(i.text)), 'empty custom pattern asks for bolts: ' + pts);
    ok(r.issues.filter(i => /could not be read/.test(i.text)).length === bad, 'unreadable line is named: ' + pts);
  }
}

// ---- every thread and joint type computes ----
for (const t of D.threadList()) {
  for (const joint of ['nut', 'tapped', 'helicoil', 'insert']) {
    const r = C.calculate(stateFrom({ thread: t.id, joint, engage: 2 * t.d, insD: t.d + 6, insP: 1.5 }));
    ok(r.valid && Number.isFinite(r.MA) && r.MA > 0, `computes ${t.id} ${joint}`);
  }
}

// ---- published values: preload and torque table after VDI 2230 (Würth Industrie, DINO chapter 6) ----
// 90 % of the yield point, hexagon and socket heads, medium hole, μ_G = μ_K. Per size: preload in kN, then torque in N·m;
// for each friction value 0.08 … 0.24 the classes 8.8, 10.9, 12.9.
{
  const T = {
    M4: [4.6, 6.8, 8, 4.5, 6.7, 7.8, 4.4, 6.5, 7.6, 4.3, 6.3, 7.4, 4.2, 6.1, 7.1, 3.9, 5.7, 6.7, 3.7, 5.4, 6.3, 2.3, 3.3, 3.9, 2.6, 3.9, 4.5, 3, 4.6, 5.1, 3.3, 4.8, 5.6, 3.6, 5.3, 6.2, 4.1, 6, 7, 4.5, 6.6, 7.8],
    M5: [7.6, 11.1, 13, 7.4, 10.8, 12.7, 7.2, 10.6, 12.4, 7, 10.3, 12, 6.8, 10, 11.7, 6.4, 9.4, 11, 6, 8.8, 10.3, 4.4, 6.5, 7.6, 5.2, 7.6, 8.9, 5.9, 8.6, 10, 6.5, 9.5, 11.2, 7.1, 10.4, 12.2, 8.1, 11.9, 14, 9, 13.2, 15.5],
    M6: [10.7, 15.7, 18.4, 10.4, 15.3, 17.9, 10.2, 14.9, 17.5, 9.9, 14.5, 17, 9.6, 14.1, 16.5, 9, 13.2, 15.5, 8.4, 12.4, 14.5, 7.7, 11.3, 13.2, 9, 13.2, 15.4, 10.1, 14.9, 17.4, 11.3, 16.5, 19.3, 12.3, 18, 21.1, 14.1, 20.7, 24.2, 15.6, 22.9, 26.8],
    M8: [19.5, 28.7, 33.6, 19.1, 28, 32.8, 18.6, 27.3, 32, 18.1, 26.6, 31.1, 17.6, 25.8, 30.2, 16.5, 24.3, 28.4, 15.5, 22.7, 26.6, 18.5, 27.2, 31.8, 21.6, 31.8, 37.2, 24.6, 36.1, 42.2, 27.3, 40.1, 46.9, 29.8, 43.8, 51.2, 34.3, 50.3, 58.9, 38, 55.8, 65.3],
    M10: [31, 45.6, 53.3, 30.3, 44.5, 52.1, 29.6, 43.4, 50.8, 28.8, 42.2, 49.4, 27.9, 41, 48, 26.3, 38.6, 45.2, 24.7, 36.2, 42.4, 36, 53, 62, 43, 63, 73, 48, 71, 83, 54, 79, 93, 59, 87, 101, 68, 100, 116, 75, 110, 129],
    M12: [45.2, 66.3, 77.6, 44.1, 64.8, 75.9, 43, 63.2, 74, 41.9, 61.5, 72, 40.7, 59.8, 70, 38.3, 56.3, 65.8, 35.9, 52.8, 61.8, 63, 92, 108, 73, 108, 126, 84, 123, 144, 93, 137, 160, 102, 149, 175, 117, 172, 201, 130, 191, 223],
    M14: [62, 91, 106.5, 60.6, 88.9, 104.1, 59.1, 86.7, 101.5, 57.5, 84.4, 98.8, 55.9, 82.1, 96, 52.6, 77.2, 90.4, 49.3, 72.5, 84.8, 100, 146, 171, 117, 172, 201, 133, 195, 229, 148, 218, 255, 162, 238, 279, 187, 274, 321, 207, 304, 356],
    M16: [84.7, 124.4, 145.5, 82.9, 121.7, 142.4, 80.9, 118.8, 139, 78.8, 115.7, 135.4, 76.6, 112.6, 131.7, 72.2, 106.1, 124.1, 67.8, 99.6, 116.6, 153, 224, 262, 180, 264, 309, 206, 302, 354, 230, 338, 395, 252, 370, 433, 291, 428, 501, 325, 477, 558],
    M18: [107, 152, 178, 104, 149, 174, 102, 145, 170, 99, 141, 165, 96, 137, 160, 91, 129, 151, 85, 121, 142, 220, 314, 367, 259, 369, 432, 295, 421, 492, 329, 469, 549, 360, 513, 601, 415, 592, 692, 462, 657, 769],
    M20: [136, 194, 227, 134, 190, 223, 130, 186, 217, 127, 181, 212, 123, 176, 206, 116, 166, 194, 109, 156, 182, 308, 438, 513, 363, 517, 605, 415, 592, 692, 464, 661, 773, 509, 725, 848, 588, 838, 980, 655, 933, 1092],
    M22: [170, 242, 283, 166, 237, 277, 162, 231, 271, 158, 225, 264, 154, 219, 257, 145, 207, 242, 137, 194, 228, 417, 595, 696, 495, 704, 824, 567, 807, 945, 634, 904, 1057, 697, 993, 1162, 808, 1151, 1347, 901, 1284, 1502],
    M24: [196, 280, 327, 192, 274, 320, 188, 267, 313, 183, 260, 305, 178, 253, 296, 168, 239, 279, 157, 224, 262, 529, 754, 882, 625, 890, 1041, 714, 1017, 1190, 798, 1136, 1329, 875, 1246, 1458, 1011, 1440, 1685, 1126, 1604, 1877],
    M27: [257, 367, 429, 252, 359, 420, 246, 351, 410, 240, 342, 400, 234, 333, 389, 220, 314, 367, 207, 295, 345, 772, 1100, 1287, 915, 1304, 1526, 1050, 1496, 1750, 1176, 1674, 1959, 1292, 1840, 2153, 1498, 2134, 2497, 1672, 2381, 2787],
    M30: [313, 446, 522, 307, 437, 511, 300, 427, 499, 292, 416, 487, 284, 405, 474, 268, 382, 447, 252, 359, 420, 1053, 1500, 1755, 1246, 1775, 2077, 1428, 2033, 2380, 1597, 2274, 2662, 1754, 2498, 2923, 2931, 2893, 3386, 2265, 3226, 3775],
    M36: [458, 652, 763, 448, 638, 747, 438, 623, 729, 427, 608, 711, 415, 591, 692, 392, 558, 653, 368, 524, 614, 1825, 2600, 3042, 2164, 3082, 3607, 2482, 3535, 4136, 2778, 3957, 4631, 3054, 4349, 5089, 3541, 5043, 5902, 3951, 5627, 6585]
  };
  // two printed torques do not fit their neighbours: M4 10.9 at 0.12 (4.6 between 3.9 and 4.8) and M30 8.8 at 0.20
  // (2931, more than the 2893 of the stronger class 10.9)
  const misprint = ['M4 10.9 0.12', 'M30 8.8 0.2'];
  let n = 0, worstF = 0, worstM = 0;
  for (const [t, v] of Object.entries(T)) [0.08, 0.10, 0.12, 0.14, 0.16, 0.20, 0.24].forEach((mu, i) => ['8.8', '10.9', '12.9'].forEach((cls, j) => {
    const r = C.calculate(stateFrom({ thread: t, cls, washer: 'none', friction: 'custom', muGmin: mu, muGmax: mu, muKmin: mu, muKmax: mu, FAmax: 0, FQ: 0 }));
    n++;
    worstF = Math.max(worstF, Math.abs(r.FMmax / 1000 / v[3 * i + j] - 1));
    if (!misprint.includes(`${t} ${cls} ${mu}`)) worstM = Math.max(worstM, Math.abs(r.MA / 1000 / v[21 + 3 * i + j] - 1));
  }));
  // the numbers quoted in the Validation section
  ok(n === 315 && worstF < 0.0135 && worstM < 0.0215, `published preload and torque table: ${n} cases, preload within ${(worstF * 100).toFixed(2)} %, torque within ${(worstM * 100).toFixed(2)} %`);
}
// ---- undo history and basic view ----
{
  const F = require('../js/form.js'), h = F.history(3), e = s => ({ s }), box = {};
  h.record(e('a')); ok(!h.canUndo && !h.canRedo, 'history starts empty');
  h.record(e('b'), box); h.record(e('c'), box); ok(h.undo().s === 'a', 'typing one number is one step');
  ok(h.redo().s === 'c' && !h.canRedo, 'redo'); h.pause(); h.record(e('d'), box); ok(h.undo().s === 'c', 'the same field later is a new step');
  h.record(e('x')); ok(!h.canRedo, 'a new change ends redo'); ok(!h.record(e('x')), 'no step without a change');
  for (const s of '12345') h.record(e(s)); let n = 0; while (h.undo()) n++; ok(n === 3, 'history has a limit');
  const g = F.history(); g.record(e('link')); g.before(e('mine')); ok(g.undo().s === 'mine', 'a design replaced by a link comes back');
  const html = require('fs').readFileSync(require('path').join(__dirname, '../index.html'), 'utf8'), DEF = P.DEFAULT;
  const form = html.slice(html.indexOf('id="form"'), html.indexOf('</form>'));
  const adv = [...form.matchAll(/data-adv="([^"]+)"/g)].flatMap(m => m[1].split(' ')), std = [...form.matchAll(/data-std="([^"]+)">([^<]+)</g)];
  ok(adv.length > 20 && adv.every(k => k.split('=')[0] in DEF), 'every hidden input has a standard value');
  for (const p of P.PRESETS) for (const k of adv) { const key = k.split('=')[0]; if (key in p.s && !k.includes('=')) ok((F.changed(k, Object.assign({}, DEF, p.s), DEF).length > 0) === (JSON.stringify(p.s[key]) !== JSON.stringify(DEF[key])), `basic view shows ${k} of ${p.id} when it is not standard`); }
  ok(F.changed('friction=custom', { friction: 'custom' }, DEF).length === 1 && !F.changed('friction=custom', DEF, DEF).length, 'own friction values are shown');
  // the class that hides inputs must not hide anything else, such as a validation row with a known difference (class off)
  const css = require('fs').readFileSync(require('path').join(__dirname, '../css/style.css'), 'utf8');
  ok(/\.view-off \{ display: none/.test(css) && !/(^|\n)\.off \{[^}]*display: none/.test(css), 'only the basic view hides with view-off');
  // the listed standard values are the real ones
  const txt = Object.fromEntries(std.map(m => [m[1], m[2]]));
  ok(std.every(m => m[1].split(' ').every(k => adv.includes(k))), 'only hidden inputs are listed');
  ok(txt['nu mode'].includes(DEF.nu * 100 + ' %') && DEF.mode === 'nu' && txt.muT.endsWith(DEF.muT) && txt.SGreq.endsWith(DEF.SGreq) && txt.n.endsWith(DEF.n) && txt.FAmin.endsWith(DEF.FAmin) && txt.qF.startsWith(DEF.qF)
    && DEF.dT === 0 && DEF.DA === 0 && DEF.lock === 'none' && DEF.holeFit === 'medium' && DEF.rough === 'medium' && /10.40/.test(D.EMBEDDING.medium.label) && DEF.washerGrade === '300HV', 'listed standard values match the defaults');
}
// ---- own materials, strength and dimensions ----
{
  const IN = require('../js/inputs.js') && globalThis.BJ_INPUTS, run = o => { const s = stateFrom(o); D.setOwn(s); const r = C.calculate(s); return { s, r }; };
  const mats = Object.keys(D.MATERIALS).length, classes = Object.keys(D.BOLT_CLASSES).length;
  const copy = (id, k) => { const m = D.MATERIALS[k]; return { id, name: 'Copy', base: k, E: m.E / 1000, alpha: m.alpha * 1e6, Rm: m.Rm, Rp: m.Rp === null ? '' : m.Rp, pG: m.pG, tauB: m.ftau * m.Rm }; };
  for (const k of ['S235', 'GJL250', '6082T6']) {
    const base = { joint: 'tapped', tapMat: k, engage: 20, plates: [{ mat: k, t: 12 }] }, a = run(base).r;
    const b = run(Object.assign({}, base, { tapMat: 'own1', plates: [{ mat: 'own1', t: 12 }], ownMats: [copy('own1', k)] })).r;
    ok(a.valid && b.valid && ['MA', 'FMmax', 'FZ', 'FKRmin'].every(q => Math.abs(a[q] - b[q]) < 1e-6 * Math.abs(a[q])) && Math.abs(a.strip.ratio / b.strip.ratio - 1) < 1e-9, 'a copy of ' + k + ' gives the same result');
    ok(b.issues.some(x => x.text.startsWith('Values you entered for Copy:')), 'an own material is listed with the result');
  }
  const c = D.BOLT_CLASSES['10.9'], own = { cls: 'own', clsName: 'X', clsRm: c.Rm, clsRp: c.Rp, clsE: c.E / 1000, clsAl: c.alpha * 1e6 };
  near(run(own).r.MA, run({ cls: '10.9' }).r.MA, 1e-6, 'own strength equal to 10.9 gives the same torque');
  const g = D.SIZES[10], std = run({ thread: 'M10' }).r, same = run({ thread: 'M10', ownDim: true, dimP: 1.5, dimDw: g.hex.dw, dimNutDw: g.hex.dw, dimNutM: g.hex.m }).r;
  near(same.MA, std.MA, 1e-6, 'own dimensions equal to the standard change nothing');
  near(run({ thread: 'M10', ownDim: true, dimP: 1.25 }).r.MA, run({ thread: 'M10x1.25' }).r.MA, 1e-6, 'own pitch equals the fine thread');
  ok(run({ thread: 'M10', ownDim: true, dimDw: 20 }).r.MA > std.MA, 'a wider head needs more torque');
  ok(run({ thread: 'M10', dimDw: 20 }).r.MA === std.MA, 'own dimensions only count when they are switched on');
  ok(!run({ thread: 'M10', ownDim: true, dimDw: 10.5 }).r.valid, 'a head narrower than the hole is refused');
  const bad = (o, key) => { const s = stateFrom(o); return IN.errors(s).some(e => e.key === key); };
  const m = copy('own1', 'S235'), use = x => ({ plates: [{ mat: 'own1', t: 10 }, { mat: 'S235', t: 10 }], ownMats: [Object.assign({}, m, x)] });
  ok(!IN.errors(stateFrom(use({}))).length && bad(use({ E: '' }), 'own1-E') && bad(use({ Rp: 999 }), 'own1-Rp') && bad(use({ pG: -1 }), 'own1-pG') && !bad(use({ Rp: '' }), 'own1-Rp'), 'own material values are checked');
  ok(!IN.errors(stateFrom({ ownMats: [Object.assign({}, m, { E: '' })] })).length, 'an unused own material does not block the result');
  ok(bad(Object.assign({}, own, { clsRp: 2000 }), 'clsRp') && bad({ cls: 'own' }, 'clsRm') && bad({ ownDim: true, dimP: 5 }, 'dimP') && bad({ ownDim: true, dimDw: 5 }, 'dimDw'), 'own bolt values are checked');
  D.setOwn(P.DEFAULT);
  ok(Object.keys(D.MATERIALS).length === mats && Object.keys(D.BOLT_CLASSES).length === classes, 'own values do not stay in the library');
}
// ---- bolt shear and hole bearing ----
{
  const base = { thread: 'M16', cls: '10.9', joint: 'nut', washer: 'none', plates: [{ mat: 'S235', t: 15 }, { mat: 'S235', t: 10 }], FAmax: 0, FAmin: 0, FQ: 20, qF: 1, muT: 0.2 };
  const run = o => C.calculate(stateFrom(Object.assign({}, base, o))), a = run({}), Ad3 = Math.PI / 4 * 13.546 ** 2, id = (r, k) => r.checks.find(c => c.id === k);
  near(a.sb.SA, 0.6 * 1040 * Ad3 / 20000, 0.01, 'shear in the thread, by hand');
  near(a.sb.SL, 2.5 * 360 * 16 * 10 / 20000, 1e-6, 'bearing of the thinner plate, by hand');
  near(run({ shank: 15 }).sb.SA, 0.6 * 1040 * Math.PI * 64 / 20000, 1e-6, 'shank through the interface');
  ok(!run({ shank: 14.9 }).sb.inShank, 'a shank ending before the interface counts as thread');
  near(run({ qF: 2 }).sb.SA, 2 * a.sb.SA, 1e-6, 'two shear planes halve the load on each');
  const three = run({ qF: 2, plates: [{ mat: 'S235', t: 15 }, { mat: 'S235', t: 10 }, { mat: 'S235', t: 15 }] });
  near(three.sb.SL, 2.5 * 360 * 16 * 10 / 20000, 1e-6, 'the middle plate of a double-shear joint takes the whole load');
  near(run({ edgeE: 1.5 * a.dh }).sb.SL, a.sb.SL / 2, 1e-6, 'half the bearing strength at 1.5 hole diameters to the edge');
  const t = run({ FAmax: 30 }); near(1 / t.sb.SA ** 2, (20000 / (624 * Ad3)) ** 2 + (30000 / (1040 * t.g.As)) ** 2, 1e-4, 'shear and tension together');
  ok(!run({ FQ: 0 }).sb && !id(run({ FQ: 0 }), 'Shear'), 'no shear check without transverse load');
  const weak = run({ FQ: 15, muT: 0.35, plates: [{ mat: 'S235', t: 1 }, { mat: 'S235', t: 30 }] });
  ok(weak.SG >= 1.2 && id(weak, 'Bearing').status === 'warn', 'weak hole edge behind a good friction grip: warning');
  ok(id(run({ FQ: 200 }), 'Shear').status === 'error' && id(run({ FQ: 200 }), 'R12').status === 'error', 'neither friction nor bolt holds: error');
  const slid = run({ FQ: 60, muT: 0.1 }); ok(slid.SG < 1 && id(slid, 'Shear').status === 'ok' && slid.status === 'error', 'slipping stays an error when the bolt would hold');
  const tap = run({ joint: 'tapped', tapMat: '6082T6', engage: 24, plates: [{ mat: 'S235', t: 15 }] }); ok(tap.sb.parts.length === 2 && tap.sb.depth === tap.lK, 'tapped joint: the threaded part is checked too');
  ok(run({ plates: [{ mat: 'GJL250', t: 15 }, { mat: 'GJL250', t: 10 }] }).sb.worst.k <= 1, 'brittle part without plastic reserve');
}
// ---- flange and countersunk heads ----
{
  const run = o => C.calculate(stateFrom(Object.assign({ washer: 'none' }, o)));
  const fl = run({ head: 'flange' }), hx = run({ head: 'hex' }), cs = run({ head: 'csk' });
  near(fl.DKm, (19.6 + 11) / 2, 1e-9, 'flange head M10: friction diameter');
  ok(fl.pressures[0].p < 0.4 * hx.pressures[0].p, 'a flange head presses less than a hexagon head');
  ok(!fl.checks.some(c => c.id === 'Head') && !hx.checks.some(c => c.id === 'Head'), 'the head check is only for countersunk heads');
  near(cs.DKm, (19.22 + 11) / 2 * Math.SQRT2, 1e-9, 'countersunk M10: friction on the 90° cone');
  const zm = (22.4 - (19.22 + 11) / 2) / 2, t = stateFrom({}).plates.reduce((a, p) => a + +p.t, 0);
  near(cs.lK, t - zm, 1e-9, 'countersunk: the clamp length starts in the middle of the bearing face');
  near(cs.plates[0].t0, +stateFrom({}).plates[0].t, 1e-9, 'countersunk: the part keeps its full thickness');
  near(cs.pressures[0].Ap, Math.PI / 4 * (19.22 ** 2 - 11 ** 2), 1e-9, 'countersunk: projected bearing area');
  ok(cs.lenInfo.lReq > cs.lK + cs.nut.m + 2 * 1.5 + zm - 1e-9, 'countersunk: the length includes the head');
  // published minimum breaking loads of countersunk screws (ISO 10642, N)
  for (const [th, c, F] of [['M3', '8.8', 3220], ['M5', '10.9', 11800], ['M6', '12.9', 19600], ['M8', '8.8', 23400], ['M10', '10.9', 48200], ['M12', '12.9', 82400], ['M16', '10.9', 130000]]) {
    const r = run({ head: 'csk', thread: th, cls: c, joint: 'tapped', plates: [{ mat: 'S355', t: 20 }] });
    near(r.headF * r.g.As * r.bc.Rm / F, 1, 0.012, 'countersunk ' + th + ' ' + c + ': published breaking load');
  }
  const thin = run({ head: 'csk', plates: [{ mat: 'S235', t: 5 }, { mat: 'S235', t: 12 }] });
  ok(!thin.valid && /countersink is 5\.7 mm deep/.test(thin.issues[0].text), 'countersunk: part 1 must be as thick as the countersink');
  ok(!run({ head: 'csk', thread: 'M30' }).valid && !run({ head: 'flange', thread: 'M4' }).valid, 'sizes that are not listed give no result');
  const w = run({ head: 'csk', washer: '7089', washerNut: true }), lk = run({ head: 'csk', lock: 'wedge' });
  ok(w.layers.filter(l => l.kind === 'washer').length === 1 && w.layers[w.layers.length - 1].kind === 'washer', 'countersunk: a washer only under the nut');
  ok(!lk.lock && lk.issues.some(i => i.level === 'warn' && /countersunk/.test(i.text)), 'countersunk: no lock washer under the head');
  const q = run({ head: 'csk', FQ: 3, FAmax: 0 }), q0 = run({ head: 'hex', FQ: 3, FAmax: 0 }), e1 = (22.4 - 11) / 2;
  near(q.sb.parts[0].t, q0.sb.parts[0].t - e1 / 2, 1e-9, 'countersunk: bearing thickness less half the countersink');
  for (const nu of [0.5, 0.9]) { const r = run({ head: 'csk', nu }), c = r.checks.find(x => x.id === 'Head'); near(c.safety, 0.8 * r.bc.Rp * r.g.As / Math.max(r.FMmax, r.FSmax), 1e-9, 'countersunk head check at ν = ' + nu); }
}
// ---- studs, necked-down and hollow bolts ----
{
  const run = o => C.calculate(stateFrom(Object.assign({ washer: 'none' }, o))), PI = Math.PI, base = run({});
  const nk = run({ boltForm: 'necked', neckD: 7, neckL: 16 }), ho = run({ boltForm: 'hollow', bore: 4 });
  const A = PI / 4 * 49, E = nk.bc.E;
  near(nk.g.A0, A, 1e-9, 'necked: weakest section'); near(nk.sigZ, nk.FSmax / A, 1e-9, 'necked: stress on A_0');
  near(nk.sigA, nk.Phi * (nk.FAmax - nk.FAmin) / (2 * A), 1e-9, 'necked: fatigue stress on A_0, not A_S');
  near(nk.res.deltaS - base.res.deltaS, 16 / E * (1 / A - 1 / nk.g.Ad3), 1e-9, 'necked: the neck replaces free thread');
  ok(nk.res.deltaS > base.res.deltaS && nk.Phi < base.Phi && nk.FMmax < base.FMmax, 'necked: more elastic, smaller share of the load, less preload');
  near(nk.strip.Fbreak, A * nk.bc.Rm, 1e-9, 'necked: breaks at the neck');
  near(ho.g.A0, base.g.As - PI * 4, 1e-9, 'hollow: weakest section');
  // assembly stress of the hollow bolt: fully plastic torsion of a ring, W = π/12·(d_0³ − d_i³)
  const MG = ho.FMmax * ho.g.d2 / 2 * (ho.g.P / (PI * ho.g.d2) + 1.155 * ho.muGmin), W = PI / 12 * (ho.g.ds ** 3 - 64);
  near(Math.hypot(ho.FMmax / ho.g.A0, Math.sqrt(3) * MG / W), ho.nu * ho.bc.Rp, 1e-9, 'hollow: equivalent stress at the chosen utilisation');
  ok(!/N\(g\.As, 1\)/.test(require('fs').readFileSync(require('path').join(__dirname, '../js/app.js'), 'utf8').split("step('R1'")[1].split("step('R13'")[0].replace(/PT\.groups[^\n]*/g, '')), 'the formula steps print the weakest section, not A_S');
  // a shape that changes nothing gives the same result
  const same = run({ boltForm: 'necked', neckD: 10, neckL: 0 }); near(same.MA, base.MA, 1e-12, 'a full-width neck changes nothing');
  ok(run({ boltForm: 'full', neckD: 7, neckL: 16, bore: 4 }).MA === base.MA, 'leftover values of a standard bolt do not count');
  const eb = { eccOn: true, eccC: 60, eccB: 40, eccS: 2, eccA: 10, FQ: 0, boltForm: 'both', neckD: 7.5, neckL: 15, bore: 3 }, ec = run(eb);
  const I = x => PI / 64 * (x ** 4 - 81), bS = (ec.res.lSK / I(10) + 15 / I(7.5) + (ec.res.lGew + ec.res.lG) / I(ec.g.d3) + ec.res.lM / (PI / 64 * 1e4)) / E;
  near(ec.ecc.sigSAbo, ec.Phi * ec.FAmax / ec.g.A0 + ec.ecc.betaP / bS * (ec.FAmax * 10 - ec.Phi * ec.FAmax * 2) / (I(7.5) / 3.75), 1e-6, 'necked and hollow: bending from β_P/β_S');
  // studs
  const s2 = run({ head: 'stud' }), st = run({ head: 'stud', joint: 'tapped', tapMat: 'S355', engage: 16 }), tp = run({ joint: 'tapped', tapMat: 'S355', engage: 16 });
  near(s2.res.dSK, 5 / (E * s2.g.Ad3) + 4 / (E * s2.g.AN), 1e-9, 'stud: thread and nut in place of the head');
  ok(s2.emb.nThread === 2 && st.emb.nThread === 2 && tp.emb.nThread === 1, 'stud: two threads settle');
  near(s2.lenInfo.lReq, s2.lK + 2 * 8.4 + 4 * 1.5, 1e-9, 'stud with two nuts: length'); near(st.lenInfo.lReq, st.lK + 16 + 8.4 + 3, 1e-9, 'stud in a tapped hole: length');
  near(st.MA, tp.MA, 1e-9, 'a nut with the same bearing face needs the same torque'); ok(/^Tightened nut on/.test(st.pressures[0].where), 'stud: pressure under the nut');
  // inputs
  const IN = globalThis.BJ_INPUTS, bad = o => IN.errors(stateFrom(o)).map(e => e.key).join();
  ok(bad({ boltForm: 'necked' }) === 'neckD,neckL' && bad({ boltForm: 'hollow' }) === 'bore' && bad({ boltForm: 'both', neckD: 7, neckL: 9, bore: 6 }) === 'bore' && bad({ boltForm: 'necked', neckD: 11, neckL: 9 }) === 'neckD' && !bad({ boltForm: 'both', neckD: 7, neckL: 9, bore: 4 }), 'bolt shape: wrong inputs are blocked');
  const long = { boltForm: 'necked', neckD: 7, neckL: 90 }; ok(IN.warnings(stateFrom(long), run(long)).some(t => /neck together/.test(t)), 'a neck longer than the clamped parts is reported');
  ok(run({ patOn: true, patType: 'custom', patPts: '-50 0\n50 0\n0 60 M8', patFz: 9, boltForm: 'necked', neckD: 7, neckL: 16 }).valid, 'mixed pattern with a necked bolt');
}
// ---- limited number of load cycles ----
{
  const run = o => C.calculate(stateFrom(Object.assign({ FAmax: 9, FAmin: 0, FQ: 0, n: 1 }, o))), inf = run({}), has = (r, re) => r.issues.some(i => re.test(i.text));
  ok(inf.life === null && run({ cycles: 2e6 }).sigAS === inf.sigAS && run({ cycles: 5e7 }).life === null, 'empty or 2 million load cycles: endless life');
  near(run({ cycles: 250000 }).sigAS, 2 * inf.sigAS, 1e-9, 'an eighth of the load cycles doubles the limit');
  const af = run({ cycles: 31250, rolledAfter: true }); near(af.sigAS, 2 * af.sigASG, 1e-9, 'rolled after heat treatment: exponent 1/6');
  // Roth et al., Tech. Mech. 44 (2024) 122, table 2: M10, mean curve (150/d + 45), 96 MPa gives 488281 and 144 MPa 144676 load cycles
  for (const [sig, N] of [[96, 488281], [144, 144676]]) near(run({ cycles: N }).sigAS / 0.85, sig, 1e-4, 'published life at ' + sig + ' MPa');
  ok(run({ cycles: 500 }).sigAS === run({ cycles: 10000 }).sigAS, 'below 10000 load cycles the limit stays');
  const sA = inf.sigA, d = o => run(Object.assign({ FAmax: 9 * 60 / sA }, o)), lim = d({ cycles: 50000 });   // alternating stress of about 60 MPa
  ok(d({}).SD < 1 && lim.SD >= 1.2 && has(lim, /only for limited life/) && !has(run({ cycles: 50000, FAmax: 1 }), /limited life/), 'the warning appears only when limited life decides');
  near(d({ cycles: lim.life.Nmax }).SD, 1.2, 1e-6, 'load cycles for S_D = 1.2'); ok(has(d({ cycles: 500 }), /starts at 10000/) && has(d({ cycles: 1.5e6 }), /for 1500000 load cycles/), 'limited-life messages');
  const IN = globalThis.BJ_INPUTS; ok(IN.errors(stateFrom({ cycles: 0 })).length === 1 && !IN.errors(stateFrom({ cycles: '' })).length, 'load cycles: 0 is refused, empty is fine');
}
// ---- calculation report ----
{
  const fs = require('fs'), path = require('path'), h = fs.readFileSync(path.join(__dirname, '../index.html'), 'utf8'), app = fs.readFileSync(path.join(__dirname, '../js/app.js'), 'utf8');
  const form = h.slice(h.indexOf('id="report-form"'), h.indexOf('</form>', h.indexOf('id="report-form"')));
  const names = [...form.matchAll(/name="(\w+)"/g)].map(m => m[1]).filter(n => n !== 'steps'), cells = [...h.matchAll(/data-rep="(\w+)"/g)].map(m => m[1]);
  ok(names.length === 7 && names.slice().sort().join() === cells.slice().sort().join(), 'every report detail has a place in the report');
  ok(/REPORT = 'bolt\.report'/.test(app) && /JSON\.stringify\(state\)/.test(app.match(/function encodeHash.*/)[0]), 'report details are not part of the design or its link');
  ok(h.includes('VDI 2230 method · ' + h.match(/Bolted Joint Calculator (v[\d.]+)</)[1]), 'the report names the version of the page');
}
// ---- page order: verdict, messages, checks; formulas folded ----
{
  const h = require('fs').readFileSync(require('path').join(__dirname, '../index.html'), 'utf8'), at = x => h.indexOf(`id="${x}"`);
  const order = ['hero', 'issues', 'checks-card', 'section', 'anim-card', 'pat-card', 'steps-card'];
  ok(order.every((x, i) => at(x) > 0 && (!i || at(x) > at(order[i - 1]))), 'results order: checks directly after the verdict and messages');
  ok(/<details class="[^"]*" id="steps-card">/.test(h), 'formulas start folded');
}
// ---- bolt bending, settling and thread allowance after the published corrections ----
{
  require('../js/validation.js');
  const V = o => globalThis.BJ_VALIDATION.run(o).find(c => c.id === 'B5').rows, val = (rows, n) => rows.find(q => q.name === n).own;
  near(val(V({ eccI: 101370 }), 'Alternating stress'), 10.84, 0.002, 'B5: bending with d_S equals the full β_P/β_S calculation, not the printed 12.5 MPa');
  const ex = { joint: 'nut', eccOn: true, eccC: 60, eccB: 40, eccS: 5, eccA: 12, FAmax: 4, FAmin: 1, FQ: 0 }, at = o => C.calculate(stateFrom(Object.assign({}, ex, o)));
  const r0 = at({}), rm = at({ eccMB: 20 }), e = rm.ecc;
  near(r0.FZ, r0.fZ / (r0.res.deltaS + r0.res.deltaP), 1e-9, 'settling uses the centric δ_P, also off-centre');
  // M_B in the bolt: β_P·M_B·E_S·d_S/(2·l_ers), swinging with the axial load
  const sMB = m => e.betaP * m * 205000 * rm.g.ds / (2 * e.lers);
  ok(!(e.open && e.open.atMin && e.open.atMin.open), 'the moment example stays closed');
  near(rm.sigA - r0.sigA, sMB(20000) * (4 - 1) / 4 / 2, 1e-6, 'bending moment adds to the alternating stress');
  ok(at({ eccMB: -20 }).sigA !== r0.sigA, 'a moment the other way counts too');
  near(at({ eccMB: 20, FAmax: 0, FAmin: 0 }).sigA, sMB(20000) / 2, 1e-6, 'a moment alone: between 0 and M_B');
  // no jump where the joint starts to open
  const Fo = e.open.FabMin / 1000, near2 = k => at({ eccMB: 20 * k * Fo / 4, FAmax: k * Fo, FAmin: 0, eccOpen: true }).sigA;
  near(near2(1.0005), near2(0.9995), 0.01, 'alternating stress is continuous at the opening limit');
  // 2·P for incomplete threads; the bolt thread shears at D_1 of the internal thread, not at d_min
  const t = at({ joint: 'tapped', eccOn: false, tapMat: 'C45', engage: 15 }), L = t.strip.limits, b = t.strip.modes.find(m => m.key === 'bolt');
  near(t.strip.meff, 15 - 2 * t.g.P, 1e-9, 'tapped hole: 2·P do not carry');
  near(b.A / t.strip.meff, Math.PI * L.D1max * (0.5 + (L.d2min - L.D1max) * Math.tan(Math.PI / 6) / t.g.P), 1e-9, 'bolt thread area with D_1');
}

// ---- strict thread check: strongest bolt, smallest overlap ----
{
  const at = o => C.calculate(stateFrom(o));
  for (const o of [{ joint: 'tapped' }, { joint: 'helicoil' }, { joint: 'insert', insD: 14, insP: 1.5 }]) {
    const a = at(Object.assign({ thread: 'M10', tapMat: '6082T6', engage: 15 }, o)), need = a.strip.LeReq;
    near(a.strip.Fbreak, 1.2 * a.g.As * a.bc.Rm, 1e-9, o.joint + ': strongest bolt of the class');
    near(at(Object.assign({ thread: 'M10', tapMat: '6082T6' }, o, { engage: need, hcLen: need / 10 })).strip.ratio, 1, 1e-6, o.joint + ': the engagement asked for is exactly enough');
    const L = a.strip.limits;
    ok(L.dmin < a.g.d && L.D2max > a.g.d2 && L.d2min < a.g.d2 && L.D1max > a.g.D1, o.joint + ': tolerances reduce the overlap');
  }
  const nut = at({ joint: 'nut' });
  near(nut.strip.Fbreak, nut.g.As * nut.bc.Rm, 1e-9, 'standard nuts keep the nominal check'); ok(!nut.strip.strict, 'nut check is not the strict one');
  // the first-try lengths quoted in Help, class 8.8, and "up to 1.5 times as much" for 12.9
  for (const [mat, x] of [['C45', 1.2], ['S235', 1.6], ['GJL250', 1.4], ['6082T6', 1.7], ['AlSi9Cu3', 2.1]]) for (const t of ['M5', 'M8', 'M12', 'M20']) {
    const d = +t.slice(1), q = cls => at({ joint: 'tapped', thread: t, cls, tapMat: mat, engage: 2 * d }).strip.LeReq / d;
    ok(q('8.8') <= x && q('8.8') > x - 0.25, `Help first try ${mat} ${t}: ${q('8.8').toFixed(2)} d`); ok(q('12.9') <= 1.5 * q('8.8'), `Help 12.9 factor ${mat} ${t}`);
  }
}
// ---- published examples B1, B2 and B5 of VDI 2230 ----
{
  require('../js/validation.js');
  const count = Object.keys(D.MATERIALS).length;
  for (const c of globalThis.BJ_VALIDATION.run()) {
    ok(c.valid, 'published example computes: ' + c.id);
    for (const q of c.rows) if (q.tol !== null) ok(Math.abs(q.diff) <= q.tol, `${c.id} ${q.name}: ${q.own} vs published ${q.pub} (${q.diff.toFixed(2)} %, allowed ${q.tol} %)`);
    const e = c.rows.find(q => q.name === 'Engagement needed');
    ok(!e || e.tol !== null, c.id + ': the engagement is compared');
  }
  ok(Object.keys(D.MATERIALS).length === count, 'the validation materials do not stay in the library');
  // cone angle with the real outer diameter and the mean bearing diameter of B1; load factor of tapped joints with δ_PZu
  const p = C.plateResilience((17.23 + 25) / 2, 13.5, 42, 80, 205000, false);
  near(p.phi, 29.5, 0.002, 'B1 cone angle'); near(p.DAGr, 44.87, 0.001, 'B1 limiting diameter');
  const r = C.calculate(stateFrom({ joint: 'tapped', engage: 20 }));
  near(r.PhiK, (r.res.deltaP + r.res.dM) / (r.res.deltaS + r.res.deltaP), 1e-9, 'tapped joints: load factor with the tapped region');
}

// ---- wrong inputs never reach the calculation ----
{
  require('../js/inputs.js');
  const IN = globalThis.BJ_INPUTS, keys = o => IN.errors(stateFrom(o)).map(e => e.key).join();
  for (const p of [{ id: 'default', s: {} }, ...P.PRESETS]) ok(!IN.errors(stateFrom(p.s)).length && !IN.warnings(stateFrom(p.s), C.calculate(stateFrom(p.s))).length, 'example has valid inputs: ' + p.id + ' ' + JSON.stringify(IN.errors(stateFrom(p.s))));
  const bad = {
    FAmax: { FAmax: -8 }, FAmin: { FAmin: 12 }, nu: { nu: 9 }, muT: { muT: 0 }, SGreq: { SGreq: 0.5 }, dT: { dT: 2000 }, n: { n: 3 }, aA: { aA: 0.5 },
    qF: { qF: 1.5 }, MA: { mode: 'torque', MA: 0 }, 'plate-1': { plates: [{ mat: 'S235', t: 12 }, { mat: 'S235', t: 0 }] }, dhCustom: { holeFit: 'custom', dhCustom: 9 },
    engage: { joint: 'tapped', engage: '' }, insD: { joint: 'insert', insD: 8 }, muGmax: { friction: 'custom', muGmin: 0.2, muGmax: 0.1 }, muGmin: { friction: 'custom', muGmin: 0 },
    pryB: { pryOn: true, pryB: -1 }, eccC: { eccOn: true, eccC: 0 }, patN: { patOn: true, patN: 1 }, patNx: { patOn: true, patType: 'rect', patNx: 1, patNy: 1 },
    patKs: { patOn: true, patFlex: true, patBase: 'bed', patKs: 0 }, nTpvMax: { nasa: true, nTpvMin: 3, nTpvMax: 1 }, nFSu: { nasa: true, nFSu: 0.5 },
  };
  for (const [k, o] of Object.entries(bad)) ok(keys(o) === k, `wrong input is caught: ${k} (${keys(o)})`);
  // a field that is not on the page cannot block the result
  ok(keys({ FAmax: -8, patOn: true }) === '' && keys({ eccC: 0, pryB: 0, patN: 0, nFF: 0, MA: 0, insD: 0 }) === '', 'hidden fields are ignored');
  // empty: an error where the engine would fill in its own value, otherwise 0 or automatic
  ok(['nu', 'muT', 'qF', 'SGreq', 'n'].every(k => keys({ [k]: '' }) === k) && keys({ FAmax: '', FQ: '', FAmin: '', dT: '', DA: '', aA: '' }) === '', 'empty fields');
  ok(IN.errors(stateFrom({ FAmax: '' }), ['FAmax'])[0].text === 'Enter a number.', 'unreadable text in a field is caught');
  const warn = o => IN.warnings(stateFrom(o), C.calculate(stateFrom(o))).length;
  ok(warn({ dT: 300 }) === 1 && warn({ dT: -100 }) === 1 && warn({ dT: 100 }) === 0 && warn({ shank: 60 }) === 1 && warn({ shank: 20 }) === 0, 'warnings for hot, cold and a shank that is too long');
  // every number field of the form has a rule
  const html = require('fs').readFileSync(require('path').join(__dirname, '../index.html'), 'utf8');
  const form = [...html.matchAll(/<input type="number"[^>]*data-key="(\w+)"/g)].map(m => m[1]), rules = IN.FIELDS.map(f => f[0]);
  ok(form.length > 50 && form.sort().join() === rules.slice().sort().join(), 'every number field has a rule');
  // every message is translated
  const src = require('fs').readFileSync(require('path').join(__dirname, '../js/i18n/de.js'), 'utf8'), w = {};
  new Function('window', src)(w);
  const texts = Object.values(bad).flatMap(o => IN.errors(stateFrom(o)).map(e => e.text)).concat(IN.warnings(stateFrom({ dT: 300, shank: 60 }), { lK: 28 }));
  const lost = texts.filter(t => !(t.replace(/[-−]?\d+(\.\d+)?/g, '#') in w.I18N_DICT));
  ok(!lost.length, 'input messages are translated: ' + lost[0]);
}

// ---- language pages: up to date, and the same texts and numbers in every language.
{
  const fs = require('fs'), path = require('path'), root = path.join(__dirname, '..');
  const run = require('child_process').spawnSync(process.execPath, [path.join(root, 'tools/build-pages.js'), '--check']);
  ok(run.status === 0, 'language pages are up to date (node tools/build-pages.js)');
  const dict = {};
  for (const l of ['de', 'nl', 'tr']) {
    const w = {};
    new Function('window', fs.readFileSync(path.join(root, 'js/i18n', l + '.js'), 'utf8'))(w);
    dict[l] = w.I18N_DICT;
    const bad = [...Object.entries(w.I18N_DICT), ...w.I18N_PATTERNS].filter(([k, t]) => [...t.matchAll(/\{(\d+)\}/g)].some((m) => +m[1] >= k.split('#').length - 1));
    ok(!bad.length, `${l}: every number in a translation exists in the English text ${bad.length ? bad[0][0] : ''}`);
  }
  const keys = (l) => Object.keys(dict[l]).sort().join('\n');
  ok(keys('de') === keys('nl') && keys('de') === keys('tr'), 'the three languages have the same texts');
}

console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
