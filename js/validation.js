/*
 * Validation: examples B1 to B5 of VDI 2230 Part 1 (Annex B) as recalculated by an independent program,
 * HEXAGON SR1+ V19.8 (https://hexagon.de/rs/vdibspe.htm), against this calculator. The page runs the engine when
 * the section is opened, so the comparison always belongs to the current version. The tests check every row.
 *   row: [name, symbol, unit, published value, value from the result, allowed difference in % (tests)]
 *   allowed null: a known difference that the note of the example explains
 */
(function (root) {
  'use strict';
  // materials exactly as in the source (elastic modulus and limits differ slightly from the library)
  const MATS = {
    vCrMn: { label: '16MnCr5', group: 'Steel', E: 205000, alpha: 11.5e-6, Rm: 1000, Rp: 635, pG: 1300, ftau: 0.6 },
    vCq45: { label: 'Cq 45', group: 'Steel', E: 205000, alpha: 11.5e-6, Rm: 700, Rp: 430, pG: 770, ftau: 0.657 },
    vE295: { label: 'E295', group: 'Steel', E: 205000, alpha: 11.5e-6, Rm: 470, Rp: 270, pG: 710, ftau: 0.8 },
    vCrMnE: { label: '16MnCr5 (case-hardened)', group: 'Steel', E: 205000, alpha: 11.5e-6, Rm: 1000, Rp: 850, pG: 1300, ftau: 0.85 },
    vGJL: { label: 'GJL-250', group: 'Cast iron', E: 110000, alpha: 10e-6, Rm: 250, Rp: 165, pG: 850, ftau: 0.6 },
  };
  const mu = x => ({ friction: 'custom', muGmin: x, muGmax: x, muKmin: x, muKmax: x });
  const kN = x => x / 1000, res = x => x * 1e6;
  const press = r => Math.max(...r.pressures.map(p => p.p));
  const engage = r => Math.max(...r.strip.modes.map(m => r.strip.Fbreak / m.per));

  const CASES = [
    { id: 'B1', title: 'Piston and piston rod, M12 10.9, tapped, centric load',
      s: { joint: 'tapped', thread: 'M12', cls: '10.9', head: 'shcs', washer: 'none', shank: 24, plates: [{ mat: 'vCrMn', t: 42 }], DA: 80, tapMat: 'vCq45', engage: 18,
        ...mu(0.10), aA: 1.8, nu: 0.9, FAmax: 24.9, FAmin: 0, FQ: 0, FKmin: 1, n: 0.35, rough: 'medium' },
      rows: [
        ['Bolt resilience', 'δ<sub>S</sub>', '10⁻⁶ mm/N', 2.882, r => res(r.res.deltaS), 2.6],
        ['Load factor', 'Φ<sub>n</sub>', '', 0.063, r => r.Phi, null],
        ['Preload lost to settling', 'F<sub>Z</sub>', 'kN', 2.421, r => kN(r.FZ), 2.6],
        ['Highest preload', 'F<sub>M,max</sub>', 'kN', 64.902, r => kN(r.FMmax), 0.2],
        ['Tightening torque', 'M<sub>A</sub>', 'N·m', 109, r => kN(r.MA), 0.5],
        ['Preload required', 'F<sub>M,erf</sub>', 'kN', 26.758, r => kN(r.FMerf), 2.6],
        ['Clamping left under load', 'F<sub>KR,min</sub>', 'kN', 10.299, r => kN(r.FKRmin), 4],
        ['Highest bolt force', 'F<sub>S,max</sub>', 'kN', 66.466, r => kN(r.FSmax), 1],
        ['Stress in service', 'σ<sub>red,B</sub>', 'MPa', 823, r => r.sigRedB, 1],
        ['Surface pressure', 'p<sub>max</sub>', 'MPa', 738, press, 1],
        ['Engagement needed', 'm<sub>eff</sub>', 'mm', 9.5, engage, 2.5],
        ['Engagement available', 'm<sub>eff,avail</sub>', 'mm', 14.5, r => r.strip.meff, 0.5],
      ],
      note: 'The piston rod is only 25 mm wide. The calculator assumes a large tapped part, so its load factor is lower.' },
    { id: 'B2', title: 'Rigid coupling, M16 10.9 with nut, sideways load',
      s: { joint: 'nut', thread: 'M16', cls: '10.9', head: 'hex', washer: 'none', shank: 42, plates: [{ mat: 'vGJL', t: 30 }, { mat: 'vGJL', t: 30 }], DA: 99, holeFit: 'fine',
        ...mu(0.12), aA: 1.6, nu: 0.9, FAmax: 0, FAmin: 0, FQ: 8.398, muT: 0.15, qF: 1, SGreq: 1, rough: 'fine' },
      rows: [
        ['Bolt resilience', 'δ<sub>S</sub>', '10⁻⁶ mm/N', 2.195, r => res(r.res.deltaS), 2.6],
        ['Resilience of the parts', 'δ<sub>P</sub>', '10⁻⁶ mm/N', 0.783, r => res(r.res.deltaP), 0.5],
        ['Cone angle', 'φ', '°', 30.9, r => r.res.pr.phi, 0.5],
        ['Preload lost to settling', 'F<sub>Z</sub>', 'kN', 3.694, r => kN(r.FZ), 2.6],
        ['Highest preload', 'F<sub>M,max</sub>', 'kN', 118.931, r => kN(r.FMmax), 0.2],
        ['Tightening torque', 'M<sub>A</sub>', 'N·m', 303.4, r => kN(r.MA), 1.2],
        ['Preload required', 'F<sub>M,erf</sub>', 'kN', 59.680, r => kN(r.FMerf), 0.5],
        ['Clamping left under load', 'F<sub>KR,min</sub>', 'kN', 70.638, r => kN(r.FKRmin), 0.5],
        ['Slip safety', 'S<sub>G</sub>', '', 1.26, r => r.SG, 0.5],
        ['Stress in service', 'σ<sub>red,B</sub>', 'MPa', 799, r => r.sigRedB, 0.5],
        ['Surface pressure', 'p<sub>max</sub>', 'MPa', 697, press, 0.5],
      ],
      note: 'The source gives no surface roughness; the finest class matches its settling of 11 µm. The calculator does not model the chamfer of the bore, which lowers the torque slightly. With the chamfer, the source finds 785 MPa under the head.' },
    { id: 'B3', title: 'Flywheel on a crankshaft, hollow M27×2 8.8, tapped, sideways load',
      s: { joint: 'tapped', thread: 'M27x2', cls: '8.8', head: 'hex', washer: 'none', ownDim: true, dimDw: 36, boltForm: 'both', neckD: 24, neckL: 14.5, bore: 16, shank: 1.5,
        plates: [{ mat: 'vE295', t: 8.5 }, { mat: 'vCrMnE', t: 7.5 }], DA: 50, holeFit: 'custom', dhCustom: 28, tapMat: 'vCrMnE', engage: 20,
        friction: 'custom', muGmin: 0.12, muGmax: 0.12, muKmin: 0.10, muKmax: 0.10, aA: 1.6, nu: 0.9, FAmax: 0, FAmin: 0, FQ: 5.641, muT: 0.10, qF: 1, SGreq: 1, rough: 'medium' },
      rows: [
        ['Weakest section', 'A<sub>0</sub>', 'mm²', 251.3, r => r.g.A0, 0.1],
        ['Bolt resilience', 'δ<sub>S</sub>', '10⁻⁶ mm/N', 0.779, r => res(r.res.deltaS), 2.6],
        ['Resilience of the parts', 'δ<sub>P</sub>', '10⁻⁶ mm/N', 0.103, r => res(r.res.deltaP), 4.5],
        ['Preload lost to settling', 'F<sub>Z</sub>', 'kN', 14.174, r => kN(r.FZ), 2.6],
        ['Highest preload', 'F<sub>M,max</sub>', 'kN', 140.516, r => kN(r.FMmax), 0.2],
        ['Tightening torque', 'M<sub>A</sub>', 'N·m', 520.8, r => kN(r.MA), 0.5],
        ['Clamping left under load', 'F<sub>KR,min</sub>', 'kN', 73.648, r => kN(r.FKRmin), 1],
        ['Slip safety', 'S<sub>G</sub>', '', 1.31, r => r.SG, 1],
        ['Stress in service', 'σ<sub>red,B</sub>', 'MPa', 565, r => r.sigRedB, 1.5],
        ['Surface pressure', 'p<sub>max</sub>', 'MPa', 349, press, 0.5],
        ['Engagement needed', 'm<sub>eff</sub>', 'mm', 8.0, engage, 14],
        ['Engagement available', 'm<sub>eff,avail</sub>', 'mm', 16.0, r => r.strip.meff, 0.5],
      ], note: 'The printed example in the standard has reported errors, so each step is compared with the recalculation. The source gives every layer its own diameter, which changes the resilience of the parts. It also uses a higher thread shear strength for class 8.8 (0.65 instead of 0.6·R<sub>m</sub>), so it needs less engagement. Its torsion stress in service (91 MPa) is lower than the 135 MPa for this hollow section.' },
    { id: 'B4', title: 'Connecting rod bearing cap, necked-down M8 12.9 with nut, off-centre load',
      s: { joint: 'nut', thread: 'M8', cls: '12.9', head: 'shcs', washer: 'none', ownDim: true, dimDw: 12.3, boltForm: 'necked', neckD: 5.82, neckL: 37, shank: 6,
        plates: [{ mat: 'vCq45', t: 20 }, { mat: 'vCq45', t: 25 }], DA: 18.6, holeFit: 'medium',
        friction: 'custom', muGmin: 0.08, muGmax: 0.14, muKmin: 0.14, muKmax: 0.14, method: 'angle', aA: 1.11, nu: 1, FAmax: 5, FAmin: 0, FQ: 2.44, muT: 0.15, qF: 1, SGreq: 1, n: 0.58, rough: 'fine',
        eccOn: true, eccC: 13.16, eccB: 20.64, eccS: 0.5, eccA: 9.6, eccU: 6, eccI: 3278 },
      rows: [
        ['Weakest section', 'A<sub>0</sub>', 'mm²', 26.6, r => r.g.A0, 0.1],
        ['Bolt resilience', 'δ<sub>S</sub>', '10⁻⁶ mm/N', 8.624, r => res(r.res.deltaS), 3.2],
        ['Resilience of the parts', 'δ<sub>P</sub>', '10⁻⁶ mm/N', 1.407, r => res(r.res.deltaP), 4.5],
        ['Load factor', 'Φ<sub>en</sub>*', '', 0.098, r => r.Phi, 4],
        ['Preload lost to settling', 'F<sub>Z</sub>', 'kN', 1.097, r => kN(r.FZ), 2.6],
        ['Highest preload', 'F<sub>M,max</sub>', 'kN', 26.442, r => kN(r.FMmax), 0.2],
        ['Tightening torque', 'M<sub>A</sub>', 'N·m', 33.83, r => kN(r.MA), 0.5],
        ['Clamping left under load', 'F<sub>KR,min</sub>', 'kN', 18.217, r => kN(r.FKRmin), 1],
        ['Clamping needed against one-sided opening', 'F<sub>KA</sub>', 'kN', 13.443, r => kN(r.FKA), 0.5],
        ['Stress in service', 'σ<sub>red,B</sub>', 'MPa', 1103, r => r.sigRedB, 5],
        ['Alternating stress', 'σ<sub>ab</sub>', 'MPa', 31, r => r.sigA, 5],
        ['Surface pressure', 'p<sub>max</sub>', 'MPa', 638, press, 1],
      ], note: 'The printed example in the standard has reported errors, so each step is compared with the recalculation. The source includes a fitted shank of 9 mm and averages the bearing diameters of head and nut; the calculator uses 8 mm and the head. The source also adds the bending stress to the stress in service. The finest roughness class matches its settling of 11 µm.' },
    { id: 'B5', title: 'Cylinder cap, M20 10.9, tapped, off-centre load',
      // interface entered as the rectangle with the published area (843 mm²) and second moment (109 875 mm⁴)
      s: { joint: 'tapped', thread: 'M20', cls: '10.9', head: 'shcs', washer: 'none', shank: 7.5, plates: [{ mat: 'vE295', t: 35 }], DA: 39.1, tapMat: 'vE295', engage: 25,
        ...mu(0.10), aA: 1.7, nu: 0.9, FAmax: 20.525, FAmin: 6.158, FQ: 0, n: 0.28, rough: 'medium',
        eccOn: true, eccC: 34.5, eccB: 35.45, eccS: -1.7, eccA: 24, eccU: 13.8, eccI: 95985 },
      rows: [
        ['Bolt resilience', 'δ<sub>S</sub>', '10⁻⁶ mm/N', 1.13, r => res(r.res.deltaS), 2.6],
        ['Resilience of the parts', 'δ<sub>P</sub>', '10⁻⁶ mm/N', 0.259, r => res(r.res.deltaP), 0.5],
        ['Load factor', 'Φ<sub>en</sub>*', '', 0.063, r => r.Phi, 10],
        ['Preload lost to settling', 'F<sub>Z</sub>', 'kN', 5.756, r => kN(r.FZ), 2.6],
        ['Highest preload', 'F<sub>M,max</sub>', 'kN', 190.291, r => kN(r.FMmax), 0.2],
        ['Tightening torque', 'M<sub>A</sub>', 'N·m', 521, r => kN(r.MA), 0.5],
        ['Clamping left under load', 'F<sub>KR,min</sub>', 'kN', 86.940, r => kN(r.FKRmin), 0.5],
        ['Clamping needed against one-sided opening', 'F<sub>KA</sub>', 'kN', 68.110, r => kN(r.FKA), 0.5],
        ['Stress in service', 'σ<sub>red,B</sub>', 'MPa', 841, r => r.sigRedB, 4],
        ['Alternating stress', 'σ<sub>ab</sub>', 'MPa', 12, r => r.sigA, 6],
        ['Surface pressure', 'p<sub>max</sub>', 'MPa', 699, press, 0.5],
        ['Engagement needed', 'm<sub>eff</sub>', 'mm', 18.4, engage, 1.5],
        ['Engagement available', 'm<sub>eff,avail</sub>', 'mm', 20.0, r => r.strip.meff, 0.5],
      ],
      note: 'The program uses a slightly different bending body for the load factor, and adds the bending stress to the stress in service. The calculator, like VDI 2230, checks the bending stress in fatigue only.',
      note2: 'The standard prints 12.5 MPa for the alternating stress. That value comes from a shortcut formula that mixes two bolt diameters. The full calculation, and this calculator with the same bending inertia (101 370 mm⁴), give 10.84 MPa.' },
  ];

  // over: changed inputs, for the tests
  function run(over) {
    const D = root.BJ_DATA, base = JSON.parse(JSON.stringify(root.BJ_PRESETS.DEFAULT));
    Object.assign(D.MATERIALS, MATS);
    try {
      return CASES.map(c => {
        const r = root.BJ_CALC.calculate(Object.assign({}, base, JSON.parse(JSON.stringify(c.s)), over));
        return { id: c.id, title: c.title, note: c.note, note2: c.note2, valid: r.valid,
          rows: c.rows.map(([name, sym, unit, pub, get, tol]) => { const own = get(r); return { name, sym, unit, pub, own, diff: (own / pub - 1) * 100, tol }; }) };
      });
    } finally { for (const k of Object.keys(MATS)) delete D.MATERIALS[k]; }
  }
  root.BJ_VALIDATION = { run };
})(typeof window !== 'undefined' ? window : globalThis);
