/*
 * Input check: runs before the calculation. The engine falls back to a default or clamps a value that
 * makes no sense, so a result is only shown when every visible number field passes this check.
 *   errors(state, unreadable)  [{ key, text }]: wrong values; key is the data-key of the field, or plate-0, plate-1, …
 *   warnings(state, r)         [text]: values that are allowed but need attention
 * Every text needs an entry in js/i18n/*.js.
 */
(function (root) {
  'use strict';
  const T = {
    number: 'Enter a number.',
    whole: 'Must be a whole number.',
    above: x => `Must be above ${x}.`,
    min: x => `Must be ${x} or more.`,
    between: (a, b) => `Must be between ${a} and ${b}.`,
    share: 'Must be above 0 and at most 1.',
    nu: 'Must be between 0.1 and 1, for example 0.9 for 90 %.',
    slip: 'Must be 1 or more: below 1 the parts can slip.',
    pull: 'Must be 0 or more: a load that presses the parts together is not covered.',
    minLoad: 'The minimum cannot be above the maximum.',
    maxLow: 'The maximum cannot be below the minimum.',
    bolt: d => `Must be larger than the bolt: above ${d} mm.`,
    weak: 'Cannot be above the tensile strength.',
    pitch: x => `Must be at most ${x} mm for this thread.`,
    wall: x => `Must be at most ${x} mm, so that enough wall is left.`,
    two: 'The pattern needs at least two bolts.',
  };

  // ---- rules: each returns a text, or null when the value is fine ----
  const above = (x, text) => v => (v > x ? null : text || T.above(x));
  const min = (x, text) => v => (v >= x ? null : text || T.min(x));
  const between = (a, b, text) => v => (v >= a && v <= b ? null : text || T.between(a, b));
  const share = v => (v > 0 && v <= 1 ? null : T.share);
  const whole = a => v => (v < a ? T.min(a) : Number.isInteger(v) ? null : T.whole);
  const any = () => null;

  // ---- when a field is on the page (the same conditions as data-show in the form) ----
  const always = () => true;
  const noPat = s => !s.patOn, pat = s => !!s.patOn;
  const type = s => s.patType || 'circle';
  const circle = s => pat(s) && type(s) === 'circle', rect = s => pat(s) && type(s) === 'rect', custom = s => pat(s) && type(s) === 'custom';
  const flex = s => pat(s) && !!s.patFlex;
  const plate = s => flex(s) && (type(s) !== 'rect' || s.patFlexModel === 'plate');
  const base = s => plate(s) && !!s.patBase && s.patBase !== 'rigid';
  const pry = s => !!s.pryOn, pryUlt = s => pry(s) && !!s.pryUlt && s.pryUlt !== 'none';
  const ecc = s => !!s.eccOn, nasa = s => !!s.nasa;
  const insert = s => s.joint === 'insert';
  const ownCls = s => s.cls === 'own', ownDim = s => !!s.ownDim, ownNut = s => ownDim(s) && s.joint === 'nut';
  const neck = s => s.boltForm === 'necked' || s.boltForm === 'both', bored = s => s.boltForm === 'hollow' || s.boltForm === 'both';
  const ownFriction = s => s.friction === 'custom';

  // [field, when it is shown, what an empty field means, rule]
  //   REQUIRED: empty is an error, because the engine would fill in a value of its own
  //   BLANK:    empty is fine: it means 0, or "automatic" where the field says so
  const REQUIRED = true, BLANK = false;
  const FIELDS = [
    ['clsRm', ownCls, REQUIRED, between(100, 3000)],
    ['clsRp', ownCls, REQUIRED, between(50, 3000)],
    ['clsE', ownCls, REQUIRED, between(10, 400)],
    ['clsAl', ownCls, REQUIRED, between(0, 40)],
    ['dimP', ownDim, BLANK, above(0)],
    ['dimDw', ownDim, BLANK, above(0)],
    ['dimNutDw', ownNut, BLANK, above(0)],
    ['dimNutM', ownNut, BLANK, above(0)],
    ['shank', always, BLANK, min(0)],
    ['neckD', neck, REQUIRED, above(0)],
    ['neckL', neck, REQUIRED, above(0)],
    ['bore', bored, REQUIRED, above(0)],
    ['dhCustom', s => s.holeFit === 'custom', REQUIRED, any],
    ['DA', always, BLANK, min(0)],
    ['engage', s => s.joint === 'tapped' || insert(s), REQUIRED, above(0)],
    ['insD', insert, REQUIRED, any],
    ['insP', insert, REQUIRED, above(0)],
    ['muGmin', ownFriction, REQUIRED, share],
    ['muGmax', ownFriction, REQUIRED, share],
    ['muKmin', ownFriction, REQUIRED, share],
    ['muKmax', ownFriction, REQUIRED, share],
    ['aA', always, BLANK, min(1)],
    ['nu', s => s.mode !== 'torque', REQUIRED, between(0.1, 1, T.nu)],
    ['MA', s => s.mode === 'torque', REQUIRED, above(0)],
    ['FAmax', noPat, BLANK, min(0, T.pull)],
    ['FAmin', noPat, BLANK, min(0, T.pull)],
    ['FQ', noPat, BLANK, min(0)],
    ['cycles', always, BLANK, min(1)],
    ['muT', always, REQUIRED, share],
    ['qF', always, REQUIRED, whole(1)],
    ['SGreq', always, REQUIRED, min(1, T.slip)],
    ['edgeE', always, BLANK, above(0)],
    ['FKmin', always, BLANK, min(0)],
    ['dT', always, BLANK, between(-290, 1000)],
    ['n', always, REQUIRED, between(0, 1)],
    ['pryB', pry, REQUIRED, above(0)],
    ['pryA', pry, REQUIRED, above(0)],
    ['pryW', pry, REQUIRED, above(0)],
    ['pryT', pry, BLANK, above(0)],
    ['pryGamma', pryUlt, REQUIRED, min(1)],
    ['pryR', pryUlt, BLANK, min(0)],
    ['eccC', ecc, REQUIRED, above(0)],
    ['eccB', ecc, REQUIRED, above(0)],
    ['eccS', ecc, BLANK, any],
    ['eccA', ecc, BLANK, any],
    ['eccU', ecc, BLANK, above(0)],
    ['eccMB', ecc, BLANK, any],
    ['eccI', ecc, BLANK, above(0)],
    ['patN', circle, REQUIRED, whole(2)],
    ['patPCD', circle, REQUIRED, above(0)],
    ['patAngle', circle, BLANK, any],
    ['patDf', circle, BLANK, min(0)],
    ['patNx', rect, REQUIRED, whole(1)],
    ['patNy', rect, REQUIRED, whole(1)],
    ['patSx', s => rect(s) && +s.patNx > 1, REQUIRED, above(0)],
    ['patSy', s => rect(s) && +s.patNy > 1, REQUIRED, above(0)],
    ['patLx', rect, BLANK, min(0)],
    ['patLy', rect, BLANK, min(0)],
    ['patEdge', custom, BLANK, min(0)],
    ['patFx', pat, BLANK, any], ['patFy', pat, BLANK, any], ['patFz', pat, BLANK, any],
    ['patMx', pat, BLANK, any], ['patMy', pat, BLANK, any], ['patMz', pat, BLANK, any],
    ['patXF', pat, BLANK, any], ['patYF', pat, BLANK, any],
    ['patR', pat, BLANK, between(0, 1)],
    ['patFt', flex, BLANK, above(0)],
    ['patHubX', plate, BLANK, above(0)],
    ['patHubY', s => plate(s) && type(s) !== 'circle', BLANK, above(0)],
    ['patBt', base, BLANK, above(0)],
    ['patKs', s => base(s) && s.patBase === 'bed', REQUIRED, above(0)],
    ['nGamma', nasa, BLANK, between(0, 0.9)],
    ['nTtol', nasa, REQUIRED, between(0, 100)],
    ['nRelax', nasa, REQUIRED, between(0, 100)],
    ['nFF', nasa, REQUIRED, min(1)],
    ['nTpvMin', nasa, BLANK, min(0)],
    ['nTpvMax', nasa, BLANK, min(0)],
    ['nFSy', nasa, REQUIRED, min(1)],
    ['nFSu', nasa, REQUIRED, min(1)],
    ['nFSsep', nasa, REQUIRED, min(1)],
    ['nFSslip', nasa, REQUIRED, min(1)],
  ];

  // own materials: [value, required, rule]; only the ones in use are checked
  const MAT = [['E', true, between(0.01, 1000)], ['alpha', true, between(0, 300)], ['Rm', true, between(1, 5000)], ['Rp', false, between(1, 5000)], ['pG', true, between(1, 10000)], ['tauB', true, between(1, 5000)]];
  const ownUsed = (s, id) => (s.plates || []).some(p => p.mat === id) || (s.joint !== 'nut' && s.tapMat === id) || (!!s.patOn && new RegExp('\\b' + id + '\\b', 'i').test(s.patStacks || ''));

  const empty = v => v === '' || v === null || v === undefined;
  function errors(s, unreadable) {
    const out = [], bad = new Set();
    const add = (key, text) => { if (!bad.has(key)) { bad.add(key); out.push({ key, text }); } };
    const shown = new Set();
    for (const [key, when, required, rule] of FIELDS) {
      if (!when(s)) continue;
      shown.add(key);
      const v = s[key];
      if ((unreadable || []).includes(key)) add(key, T.number);
      else if (empty(v)) { if (required) add(key, T.number); }
      else if (!Number.isFinite(+v)) add(key, T.number);
      else { const t = rule(+v); if (t) add(key, t); }
    }
    (s.plates || []).forEach((p, i) => { if (!(+p.t > 0 && Number.isFinite(+p.t))) add('plate-' + i, T.above(0)); });

    for (const m of s.ownMats || []) {
      if (!ownUsed(s, m.id)) continue;
      for (const [k, required, rule] of MAT) {
        const v = m[k], t = empty(v) ? (required ? T.number : null) : Number.isFinite(+v) ? rule(+v) : T.number;
        if (t) add(m.id + '-' + k, t);
      }
      for (const k of ['Rp', 'tauB']) if (!empty(m[k]) && +m[k] > +m.Rm) add(m.id + '-' + k, T.weak);
    }

    // ---- fields that depend on each other ----
    const both = (a, b) => shown.has(a) && shown.has(b) && !bad.has(a) && !bad.has(b);
    const d = root.BJ_CALC.findThread(s.thread).d;
    if (both('clsRp', 'clsRm') && +s.clsRp > +s.clsRm) add('clsRp', T.weak);
    if (shown.has('dimP') && !bad.has('dimP') && +s.dimP > 0.25 * d) add('dimP', T.pitch(0.25 * d));
    if (shown.has('neckD') && !bad.has('neckD') && !(+s.neckD >= 0.5 * d && +s.neckD <= d)) add('neckD', T.between(0.5 * d, d));
    if (shown.has('bore') && !bad.has('bore')) {
      const P = ownDim(s) && +s.dimP > 0 && !bad.has('dimP') ? +s.dimP : root.BJ_CALC.findThread(s.thread).P, d3 = root.BJ_CALC.threadGeometry(d, P).d3;
      const most = Math.floor(8 * Math.min(d3, neck(s) && !bad.has('neckD') ? +s.neckD : d3)) / 10;
      if (+s.bore > most) add('bore', T.wall(most));
    }
    if (!empty(s.edgeE) && !bad.has('edgeE') && !(+s.edgeE > d / 2)) add('edgeE', T.above(d / 2));
    for (const key of ['dimDw', 'dimNutDw', 'dhCustom', 'insD']) if (!empty(s[key]))
      if (shown.has(key) && !bad.has(key) && !(+s[key] > d)) add(key, T.bolt(d));
    if (both('FAmin', 'FAmax') && +s.FAmin > +s.FAmax) add('FAmin', T.minLoad);
    for (const [lo, hi] of [['muGmin', 'muGmax'], ['muKmin', 'muKmax'], ['nTpvMin', 'nTpvMax']]) if (both(lo, hi) && +s[lo] > +s[hi]) add(hi, T.maxLow);
    if (both('patNx', 'patNy') && s.patNx * s.patNy < 2) add('patNx', T.two);
    return out;
  }

  // ISO 898-1 gives the strength of steel bolts at room temperature and covers use from about −50 to +150 °C
  const HOT = 130, COLD = -70;
  function warnings(s, r) {
    const out = [], dT = +s.dT || 0;
    if (dT > HOT || dT < COLD) out.push(`Temperature change of ${dT} K: the calculation covers the expansion of the parts, but uses strengths at room temperature. Hot materials lose strength and preload, and cold ones can become brittle. Check the bolt and part materials at the working temperature.`);
    if (+s.shank > r.lK) out.push(`The plain shank (${+s.shank} mm) is longer than the clamped parts (${root.BJ_CALC.fmtN(r.lK, 1)} mm), so the thread ends before the parts are clamped. The calculation uses the clamped length. Choose a shorter shank.`);
    else if (neck(s) && (+s.shank || 0) + +s.neckL > r.lK + 1e-9) out.push(`The plain shank and the neck together (${(+s.shank || 0) + +s.neckL} mm) are longer than the clamped parts (${root.BJ_CALC.fmtN(r.lK, 1)} mm). The calculation uses the clamped length. Choose a shorter neck.`);
    return out;
  }

  root.BJ_INPUTS = { errors, warnings, FIELDS, ownUsed };
})(typeof window !== 'undefined' ? window : globalThis);
