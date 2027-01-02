/* Bolted Joint Calculator: "Watch it" animations.
 * scenes(r, inp) returns the scenes that apply to a calculated joint. A scene is a pure function of its
 * progress t = 0…1, so the player can play, pause and scrub it, and the tests can check its forces:
 *   lines      what is shown: { key, cls: load | bolt | clamp | nopre, name, unit?, graph? }
 *   at(t)      the values of the lines (N, or N·m for unit 'Nm'), plus cap (caption) and tag [text, ok | warn | err]
 *   draw(t)    the sketch as SVG; movements are exaggerated, forces are those of the joint at its lowest preload
 *   marks      vertical marks in the graph: { t, text, top? }
 */
(function (root) {
  'use strict';
  const r1 = x => Math.round(x * 10) / 10;
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  const ease = x => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
  const kN = x => { const a = Math.abs(x) / 1000; return root.BJ_CALC.fmtN(x / 1000, a < 1 ? 2 : a < 100 ? 1 : 0) + ' kN'; };
  const pct = x => root.BJ_CALC.fmtN(x * 100, x < 0.1 ? 1 : 0) + ' %';
  const W = 300, H = 300, CX = 150, YI = 150, PH = 46;
  let uid = 0;

  function open(label) {
    const id = 'an' + (++uid);
    const mk = (n, c, s) => `<marker id="${id}-${n}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="${s}" markerHeight="${s}" orient="auto"><path d="M0 1L10 5L0 9z" class="${c}"/></marker>`;
    return { id, o: [`<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${label}">${root.BJ_DRAW.hatchDefs(id)}<defs>${mk('f', 'force-head', 5)}${mk('p', 'press-head', 4.5)}${mk('b', 'an-turn-head', 5)}</defs>`] };
  }
  const force = (id, x1, y1, x2, y2) => Math.hypot(x2 - x1, y2 - y1) < 3 ? '' : `<path d="M${r1(x1)} ${r1(y1)}L${r1(x2)} ${r1(y2)}" class="force big" marker-end="url(#${id}-f)"/>`;
  const text = (x, y, t, cls, anchor) => `<text x="${r1(x)}" y="${r1(y)}" class="${cls}" text-anchor="${anchor || 'middle'}">${t}</text>`;
  const state = (o, tag) => o.push(text(CX, 292, tag[0], 'sketch-state ' + tag[1]));
  function block(o, id, x, y, w, h, mat, hatch) {
    if (w <= 0 || h <= 0) return;
    const a = `x="${r1(x)}" y="${r1(y)}" width="${r1(w)}" height="${r1(h)}"`;
    o.push(`<rect ${a} class="layer ${mat}"/><rect ${a} fill="url(#${id}-${hatch})" class="hatch-fill"/>`);
  }
  // hexagon flats seen from the side; the angle makes the head or nut look as if it turns
  function flats(o, cx, y, w, h, ang) {
    for (let k = 0; k < 6; k++) {
      const a = ang + k * Math.PI / 3;
      if (Math.cos(a) > 0.12) o.push(`<line x1="${r1(cx + w / 2 * Math.sin(a))}" x2="${r1(cx + w / 2 * Math.sin(a))}" y1="${r1(y + 2)}" y2="${r1(y + h - 2)}" class="thread-line"/>`);
    }
  }
  function mats(r, inp) {
    const cls = g => 'm-' + String(g || 'Steel').toLowerCase().replace(/\s+/g, '');
    const M = root.BJ_DATA.MATERIALS, grp = k => (Array.isArray(M) ? M.find(m => m.id === k) : M[k] || {}) || {};
    const ps = inp.plates || [], a = ps[0] || {}, b = ps[ps.length - 1] || a;
    return [cls(grp(a.mat).group), cls(grp(r.joint === 'nut' ? b.mat : inp.tapMat).group)];
  }

  // Side view of the joint. p: { k clamping 0…1, use bolt stress 0…1, gap, lift, squeeze, ang, turning, shift, three, tilt, bx }
  function joint(id, o, r, m, p) {
    const steel = `style="fill:url(#${id}-steel)"`, nut = r.joint === 'nut', cx = CX + (p.bx || 0);
    const sq = p.squeeze || 0, gap = p.gap || 0, sh = p.shift || 0, hole = 18;
    const yt = YI - PH + sq - gap, low = nut ? PH - sq : 70, yb = YI + low;
    // one part on both sides of its hole
    const part = (y, h, dx, mat, ht, hw) => { block(o, id, 60 + dx, y, cx + dx - hw - (60 + dx), h, mat, ht); block(o, id, cx + dx + hw, y, 240 - cx - hw, h, mat, ht); };
    const tiltOpen = p.tilt ? `<g transform="rotate(${r1(-p.tilt * 10) / 10} 60 ${YI})">` : '<g>';
    if (p.three) {
      part(YI - PH, 26, -sh, m[0], 'h45', hole); part(YI - 20, 40, sh, m[1], 'h135', hole); part(YI + 20, 26, -sh, m[0], 'h45', hole);
    } else {
      if (nut) part(YI, low, -sh, m[1], 'h135', hole); else block(o, id, 60, YI, 180, low, m[1], 'h135');
      o.push(tiltOpen); part(yt, PH - sq, sh, m[0], 'h45', hole); o.push('</g>');
    }
    // clamping force between the parts
    const k = clamp(p.k || 0, 0, 1);
    if (k > 0.01 && !p.tilt && gap === 0) {
      const len = 8 + 22 * k;
      for (const yf of p.three ? [YI - 20, YI + 20] : [YI]) {
        o.push(`<rect x="${cx - 70}" y="${yf - 2.5}" width="${70 - hole - 1}" height="5" class="press" style="opacity:${r1(k * 10) / 10}"/><rect x="${cx + hole + 1}" y="${yf - 2.5}" width="${70 - hole - 1}" height="5" class="press" style="opacity:${r1(k * 10) / 10}"/>`);
      }
      const y1 = p.three ? YI - 23 : YI - 4, y2 = p.three ? YI + 23 : YI + 4, l = p.three ? Math.min(len, 20) : len;
      for (const x of [cx - 58, cx - 38, cx + 38, cx + 58]) o.push(`<path d="M${x} ${r1(y1 - l)}V${y1}" class="press-arrow" marker-end="url(#${id}-p)"/><path d="M${x} ${r1(y2 + l)}V${y2}" class="press-arrow" marker-end="url(#${id}-p)"/>`);
    }
    // bolt: shank, tension colour, head, nut or threaded end
    const yh = yt - (p.lift || 0), end = nut ? yb + 34 : YI + 52 - (p.lift || 0);
    const rad = (p.tilt || 0) * Math.PI / 180, ty = yh - (cx - 60) * Math.sin(rad);
    const xt = cx - (YI - yh) * Math.sin(rad);
    const shank = (y2, cls, st) => `<path d="M${r1(xt - 10)} ${r1(ty)}L${r1(xt + 10)} ${r1(ty)}L${cx + 10} ${r1(y2)}L${cx - 10} ${r1(y2)}Z" class="${cls}" ${st}/>`;
    o.push(shank(end, 'bolt', steel));
    o.push(shank(nut ? yb : YI + 6, 'tension', `style="opacity:${r1(clamp(p.use || 0, 0, 1) * 85) / 100}"`));
    for (let y = nut ? yb + 26 : YI + 8; y < end - 1; y += 4) o.push(`<line x1="${cx - 10}" y1="${r1(y)}" x2="${cx + 10}" y2="${r1(y)}" class="thread-line"/>`);
    o.push(p.tilt ? `<g transform="rotate(${r1(-p.tilt * 10) / 10} 60 ${YI})">` : '<g>');
    o.push(root.BJ_DRAW.headShape(r.headType, cx, yh, 54, 22, 20, steel));
    if (r.headType !== 'csk') flats(o, cx, yh - 22, 54, r.headType === 'flange' ? 16 : 22, nut ? 0.3 : p.ang || 0.3);
    o.push('</g>');
    if (nut) { o.push(`<rect x="${cx - 27}" y="${r1(yb)}" width="54" height="24" rx="2" class="bolt" ${steel}/>`); flats(o, cx, yb, 54, 24, p.ang || 0.3); }
    if (p.turning) {
      const y = nut ? yb + 12 : yh - 11;
      o.push(`<path d="M${cx - 38} ${r1(y - 4)}A40 11 0 0 0 ${cx + 37} ${r1(y - 1)}" class="an-turn" marker-end="url(#${id}-b)"/>`);
    }
    return { yt, yb, yh };
  }

  // ---------------- scenes ----------------
  function scenes(r, inp) {
    if (!r || !r.valid) return [];
    const D = root.BJ_DRAW, m = mats(r, inp), out = [], use = F => F / r.F02;
    const FV = r.FVmin, FM = r.FMmin, FS0 = Math.max(0, FM - r.FZ), nut = r.joint === 'nut', turn = nut ? 'nut' : 'screw';
    const kOf = F => F / Math.max(FM, 1e-9);

    // 1. tightening and settling
    out.push({
      id: 'tighten', name: 'Tighten', dur: 7, poster: 0.72,
      lines: [{ key: 'M', cls: 'nopre', name: 'Wrench torque', unit: 'Nm', graph: false }, { key: 'F', cls: 'bolt', name: 'Force in the bolt = clamping force' }],
      marks: [{ t: 0.78, text: 'settling' }],
      at(t) {
        const u = clamp((t - 0.2) / 0.5, 0, 1), s = ease((t - 0.78) / 0.14), F = u < 1 ? FM * u : FM + (FS0 - FM) * s;
        const cap = t < 0.2 ? `The ${turn} runs down freely. Nothing is clamped yet.`
          : u < 1 ? `Now every bit of turning stretches the bolt like a very stiff spring, and it squeezes the parts with the same force.`
          : t < 0.78 ? `At ${root.BJ_CALC.fmtN(r.MA / 1000, r.MA < 10000 ? 2 : 1)} N·m the bolt pulls with at least ${kN(FM)}. With low friction it can be up to ${kN(r.FMmax)}.`
          : `The rough surfaces flatten a little and the bolt relaxes: ${kN(FM - FS0)} of clamping is lost to settling, ${pct((FM - FS0) / FM)} of the lowest preload.`;
        return { M: r.MA * u, F, cap, tag: t < 0.2 ? ['Loose', 'warn'] : u < 1 ? ['Tightening', 'ok'] : ['Clamped', 'ok'] };
      },
      draw(t) {
        const v = this.at(t), run = ease(t / 0.2), { id, o } = open('Tightening the bolt');
        joint(id, o, r, m, { k: kOf(v.F), use: use(v.F), squeeze: 5 * kOf(v.F), lift: nut ? 0 : 12 * (1 - run), ang: 0.3 + 14 * Math.min(t, 0.7), turning: t > 0 && t < 0.7 });
        state(o, v.tag); return o.join('') + '</svg>';
      },
    });

    const pullArrows = (o, id, g, F, top, xs) => { const l = F <= 0 ? 0 : 16 + 32 * F / top; for (const x of xs) o.push(force(id, x, g.yt, x, g.yt - l) + force(id, x, g.yb, x, g.yb + l)); };
    if (FV > 0 && !r.ecc && r.Phi < 1) {
      const pulled = (t, F, top, label) => {
        const st = D.loadState(r, F, FV), { id, o } = open(label);
        const gap = st.open && F > 0 ? 6 + 16 * clamp((F - st.Fopen) / Math.max(top - st.Fopen, 1e-9), 0, 1) : 0;
        const g = joint(id, o, r, m, { k: st.FK / FV, use: use(st.FS), squeeze: gap ? 0 : 5 * st.FK / FV, gap });
        pullArrows(o, id, g, F, top, [74, 226]);
        if (F > 0) o.push(text(CX, 20, 'pull ' + kN(F), 'force-text'));
        state(o, st.FS > r.F02 ? ['Bolt past its yield point', 'err'] : gap ? ['Joint open', 'err'] : ['Joint closed', 'ok']);
        return o.join('') + '</svg>';
      };
      const val = F => { const st = D.loadState(r, F, FV); return { P: F, S: st.FS, K: st.FK, open: st.open && F > 0 }; };
      const lines = [{ key: 'P', cls: 'load', name: 'Outside pull' }, { key: 'S', cls: 'bolt', name: 'Force in the bolt' }, { key: 'K', cls: 'clamp', name: 'Clamping left' }];
      // 2. load that comes and goes
      if (r.FAmax > r.FAmin) {
        const lo = r.FAmin, sw = r.FAmax - r.FAmin, load = t => lo + sw * (1 - Math.cos(2 * Math.PI * 3.5 * t)) / 2;
        const dS = val(r.FAmax).S - val(lo).S;
        out.push({
          id: 'cycle', name: 'Load comes and goes', dur: 9, poster: 1, lines, marks: [],
          at(t) {
            const v = val(load(t));
            v.cap = v.open || val(r.FAmax).open ? `The parts separate at the peak of each cycle, so the bolt feels a swing of ${kN(dS)}. That soon leads to fatigue. More preload would keep the joint closed.`
              : `The outside load swings by ${kN(sw)}, but the bolt feels a swing of only ${kN(dS)} (${pct(dS / sw)}). The clamped parts take the rest. That is why a tight joint resists fatigue.`;
            return v;
          },
          draw(t) { return pulled(t, load(t), r.FAmax, 'The joint under a load that comes and goes'); },
        });
      }
      // 3. pull until the joint opens
      const Fo = FV / (1 - r.Phi), top = 1.4 * Math.max(Fo, r.FAmax * 0.95), tl = F => 0.92 * F / top;
      out.push({
        id: 'open', name: 'Pull too hard', dur: 8, poster: 1, lines,
        marks: [{ t: tl(Fo), text: 'opens at ' + kN(Fo), top: true }].concat(r.FAmax > 0 ? [{ t: tl(r.FAmax), text: 'your load' }] : []),
        at(t) {
          const v = val(top * clamp(t / 0.92, 0, 1));
          v.cap = v.open ? `The parts have separated at ${kN(Fo)}. From here the bolt carries the whole pull, and its force climbs as fast as the load.`
            : `The pull rises, but the bolt hardly notices. The load first uses up the squeeze between the parts.`;
          return v;
        },
        draw(t) { return pulled(t, this.at(t).P, top, 'Pulling the joint until it opens'); },
      });
    }

    // 4. off-centre load: closed line, or the opened curve of the calculation
    if (r.ecc && FV > 0 && r.FAmax > 0) {
      const e = r.ecc, eo = e.open || {}, pts = eo.curve, Fab = eo.FabMin > 0 && isFinite(eo.FabMin) ? eo.FabMin : Infinity;
      const top = pts ? eo.top : r.FAmax, tl = F => 0.92 * F / top;
      const FS = F => {
        if (!pts) return FV + r.Phi * F;
        const i = clamp(Math.floor(F / top * (pts.length - 1)), 0, pts.length - 2), a = pts[i], b = pts[i + 1];
        return a.FS + (b.FS - a.FS) * (F - a.FA) / (b.FA - a.FA);
      };
      const px = v => clamp(v / e.cT * 180, -60, 60), bx = px(e.ssym);
      let lx = clamp(e.a / e.cT * 180, -82, 82);
      if (Math.abs(lx - bx) < 42) lx = bx + (e.a < e.ssym ? -42 : 42);
      out.push({
        id: 'ecc', name: 'Off-centre pull', dur: 8, poster: 1,
        lines: [{ key: 'P', cls: 'load', name: 'Outside pull' }, { key: 'S', cls: 'bolt', name: 'Force in the bolt' }, { key: 'K', cls: 'clamp', name: 'Clamping left in total' }],
        marks: (Fab < top ? [{ t: tl(Fab), text: 'edge lifts at ' + kN(Fab), top: true }] : []).concat(pts ? [{ t: tl(r.FAmax), text: 'your load' }] : []),
        at(t) {
          const F = top * clamp(t / 0.92, 0, 1), S = FS(F), lifted = F > Fab;
          return { P: F, S, K: Math.max(0, S - F), open: lifted,
            cap: lifted ? 'Edge U has lifted. The parts now tilt about the far edge like a lever, which bends the bolt and raises its force faster.'
              : 'The pull does not act in the middle, so it squeezes one side less than the other. Edge U is always the first to lift.' + (Fab < Infinity && !pts ? ` Here that would take ${kN(Fab)}.` : '') };
        },
        draw(t) {
          const v = this.at(t), { id, o } = open('Off-centre pull on the joint');
          const tilt = v.open ? 1.2 + 4.3 * clamp((v.P - Fab) / Math.max(top - Fab, 1e-9), 0, 1) : 0, rise = Math.sin(tilt * Math.PI / 180);
          const g = joint(id, o, r, m, { bx, k: 0, use: use(v.S), tilt, squeeze: 0 });
          // squeeze along the contact face: less towards U
          const u = clamp(v.P / Math.min(Fab, top * 2), 0, 1);
          for (const x of [72, 96, 204, 228]) {
            if (Math.abs(x - CX - bx) < 22) continue;
            const q = tilt ? (x < 84 ? 1 : 0) : 1 - u * (x - 60) / 180;
            if (q > 0.05) { const l = 7 + 20 * q; o.push(`<path d="M${x} ${r1(YI - 4 - l)}V${YI - 4}" class="press-arrow" marker-end="url(#${id}-p)"/><path d="M${x} ${r1(YI + 4 + l)}V${YI + 4}" class="press-arrow" marker-end="url(#${id}-p)"/>`); }
          }
          const x = CX + lx, l = v.P <= 0 ? 0 : 16 + 28 * v.P / top, y = g.yt - (x - 60) * rise;
          o.push(force(id, x, y, x, y - l) + force(id, x, g.yb, x, g.yb + l));
          if (v.P > 0) o.push(text(CX, 20, 'pull ' + kN(v.P), 'force-text'));
          o.push(text(247, YI + 4, 'U', 'ann', 'start'));
          state(o, v.open ? ['Open on one side', 'err'] : ['Joint closed', 'ok']); return o.join('') + '</svg>';
        },
      });
    }

    // 5. prying
    if (r.pry && r.pry.T > 0) {
      const p = r.pry, pr = p.ratio > 0.005;
      out.push({
        id: 'pry', name: 'Prying', dur: 7, poster: 1, marks: [],
        lines: [{ key: 'T', cls: 'load', name: 'Pull per bolt' }, { key: 'B', cls: 'bolt', name: 'Pull the bolt really gets' }, { key: 'Q', cls: 'clamp', name: 'Extra from prying' }],
        at(t) {
          const T = p.T * ease(t / 0.9);
          return { T, Q: T * p.ratio, B: T * (1 + p.ratio), cap: pr ? `The web pulls the flange up. The flange bends, its outer edges press down on the support, and like a crowbar this adds ${pct(p.ratio)} to the load on the bolt.`
            : 'This flange is thick enough to lift without bending much, so its edges do not press on the support and there is no extra bolt load.' };
        },
        draw(t) {
          const v = this.at(t), u = p.T ? v.T / p.T : 0, { id, o } = open('A flange that bends and levers on its edges');
          const up = 20 * u, bolt = pr ? 5 * u : 12 * u, edge = pr ? 0 : 10 * u, yb = 190, th = 20;
          block(o, id, 22, yb, 256, 44, 'm-steel', 'h135');
          // flange: edge, bolt line and web lifted by different amounts
          const yF = [[34, edge], [84, bolt], [138, up], [162, up], [216, bolt], [266, edge]].map(q => [q[0], yb - q[1]]);
          const c = (a, b) => `C${(a[0] + b[0]) / 2} ${r1(a[1])} ${(a[0] + b[0]) / 2} ${r1(b[1])} ${b[0]} ${r1(b[1])}`;
          const lower = yF, upper = yF.map(q => [q[0], q[1] - th]).reverse();
          const run = a => a.slice(1).map((q, i) => c(a[i], q)).join('');
          o.push(`<path d="M${lower[0][0]} ${r1(lower[0][1])}${run(lower)}L${upper[0][0]} ${r1(upper[0][1])}${run(upper)}Z" class="layer ${m[0]}"/>`);
          o.push(`<rect x="138" y="${r1(yb - up - th - 62)}" width="24" height="63" class="layer ${m[0]}"/>`);
          for (const x of [84, 216]) {
            const y = yb - bolt - th;
            o.push(`<rect x="${x - 8}" y="${r1(y)}" width="16" height="${r1(yb + 44 - y)}" class="bolt" style="fill:url(#${id}-steel)"/><rect x="${x - 8}" y="${r1(y)}" width="16" height="${r1(yb + 44 - y)}" class="tension" style="opacity:${r1(clamp(use(FV + r.Phi * v.B), 0, 1) * 85) / 100}"/><rect x="${x - 18}" y="${r1(y - 14)}" width="36" height="14" rx="2" class="bolt" style="fill:url(#${id}-steel)"/>`);
          }
          if (v.T > 0) o.push(force(id, CX, yb - up - th - 64, CX, yb - up - th - 64 - 14 - 26 * u), text(CX, 20, 'pull ' + kN(v.T) + ' per bolt', 'force-text'));
          if (pr && u > 0.05) for (const x of [40, 260]) o.push(force(id, x, yb + 12 + 26 * u, x, yb + 3), text(x, yb + 62, 'Q ' + kN(v.Q), 'force-text'));
          state(o, pr ? ['Edges press on the support', 'warn'] : ['No prying', 'ok']); return o.join('') + '</svg>';
        },
      });
    }

    // 6. sideways load
    const cap = r.FKRmin * r.qF * r.muT;
    if (r.FQ > 0 && cap > 0 && isFinite(cap)) {
      const top = 1.35 * Math.max(cap, r.FQ), tl = F => 0.92 * F / top, three = r.qF >= 2;
      out.push({
        id: 'slide', name: 'Push sideways', dur: 8, poster: 1,
        lines: [{ key: 'P', cls: 'load', name: 'Sideways push' }, { key: 'R', cls: 'clamp wide', name: 'Held by friction' }, { key: 'B', cls: 'bolt', name: 'Pushing on the bolt shank' }],
        marks: [{ t: tl(cap), text: 'slips at ' + kN(cap), top: true }, { t: tl(r.FQ), text: 'your load' }],
        at(t) {
          const P = top * clamp(t / 0.92, 0, 1), slip = P > cap;
          return { P, R: Math.min(P, cap), B: Math.max(0, P - cap), slip, cap: slip ? `Friction has run out at ${kN(cap)}. The parts slide until they hit the bolt, which is now bent and sheared. Repeated slipping also turns the bolt loose.`
            : `The parts do not move, and the bolt does not feel the push at all. Friction holds it, thanks to the clamping force.` };
        },
        draw(t) {
          const v = this.at(t), { id, o } = open('Pushing the parts sideways'), s = v.slip ? 8 * ease((t - tl(cap)) / 0.05) : 0;
          joint(id, o, r, m, { k: r.FKRmin / Math.max(FV, 1e-9), use: use(FV), squeeze: 0, shift: s, three });
          const l = v.P <= 0 ? 0 : 12 + 28 * v.P / top;
          if (three) o.push(force(id, 240 + s, YI, 240 + s + l, YI), force(id, 60 - s, YI - 33, 60 - s - l * 0.8, YI - 33), force(id, 60 - s, YI + 33, 60 - s - l * 0.8, YI + 33));
          else { const lo = nut ? s : 0; o.push(force(id, 240 + s, YI - 23, 240 + s + l, YI - 23), force(id, 60 - lo, YI + 23, 60 - lo - l, YI + 23)); }
          if (v.P > 0) o.push(text(CX, 20, 'push ' + kN(v.P), 'force-text'));
          state(o, v.slip ? ['Slipped', 'err'] : ['Held by friction', 'ok']); return o.join('') + '</svg>';
        },
      });
    }

    // 7. temperature
    if (r.dT && Math.abs(r.dFth) > 0) {
      const hot = r.dT > 0, up = r.dFth > 0, lost = FS0 + r.dFth <= 0;
      out.push({
        id: 'heat', name: hot ? 'Heat up' : 'Cool down', dur: 7, poster: 1, marks: [],
        lines: [{ key: 'dT', cls: 'nopre', name: 'Temperature change', unit: 'K', graph: false }, { key: 'F', cls: 'bolt', name: 'Force in the bolt = clamping force' }],
        at(t) {
          const u = ease(t / 0.9);
          return { dT: r.dT * u, F: Math.max(0, FS0 + r.dFth * u), cap: lost ? `The bolt and the parts change length by different amounts. Here that takes away all of the lowest preload: the joint comes loose.`
            : hot === up ? `The clamped parts ${hot ? 'grow' : 'shrink'} more than the bolt, so the bolt force ${up ? 'rises' : 'falls'} by ${kN(Math.abs(r.dFth))}${up ? ' without anyone touching it.' : ' and the joint gets looser.'}`
            : `The bolt ${hot ? 'grows' : 'shrinks'} more than the clamped parts, so its force ${up ? 'rises' : 'falls'} by ${kN(Math.abs(r.dFth))}.` };
        },
        draw(t) {
          const v = this.at(t), u = r.dT ? v.dT / r.dT : 0, { id, o } = open(hot ? 'The joint heats up' : 'The joint cools down');
          const g = joint(id, o, r, m, { k: v.F / Math.max(FS0, FS0 + r.dFth, 1e-9), use: use(v.F), squeeze: 4 - (hot ? 7 : -5) * u });
          o.push(`<rect x="60" y="${r1(g.yt)}" width="180" height="${r1(g.yb - g.yt)}" class="${hot ? 'an-hot' : 'an-cold'}" style="opacity:${r1(u * 28) / 100}"/>`);
          o.push(text(CX, 20, (v.dT > 0 ? '+' : v.dT < 0 ? '−' : '') + Math.abs(Math.round(v.dT)) + ' K', 'an-temp ' + (hot ? 'hot' : 'cold')));
          state(o, v.F <= 0 ? ['Loose', 'err'] : u < 0.02 ? ['As assembled', 'ok'] : up ? ['Bolt force rises', 'ok'] : ['Clamping falls', 'warn']); return o.join('') + '</svg>';
        },
      });
    }

    // 8. bolt pattern: how the load is shared
    const P = r.pat, B = P && P.bolts;
    if (B && B.length > 1) {
      const tens = Math.max(...B.map(b => b.FAt)) > 0, q = b => tens ? b.FAt : b.FQ, max = Math.max(...B.map(q)), top = b => q(b) > 0.995 * max, nTop = B.filter(top).length;
      if (max > 0) {
        const avg = B.reduce((s, b) => s + q(b), 0) / B.length, even = max < 1.02 * avg, word = tens ? 'pull' : 'sideways load';
        const rect = inp.patType === 'rect', fw = rect ? +inp.patLx || 0 : 0, fh = rect ? +inp.patLy || 0 : 0, fd = !rect && !P.custom ? +inp.patDf || 0 : 0;
        const hx = Math.max(fw / 2, fd / 2, ...B.map(b => Math.abs(b.x) * 1.15)), hy = Math.max(fh / 2, fd / 2, ...B.map(b => Math.abs(b.y) * 1.15)), sc = Math.min(125 / Math.max(hx, 1e-9), 105 / Math.max(hy, 1e-9));
        const near = Math.min(...B.map((b, j) => Math.min(...B.map((c, k) => j === k ? 1e9 : Math.hypot(b.x - c.x, b.y - c.y))))) * sc, R = clamp(near * 0.3, 5, 13), maxQ = Math.max(...B.map(b => b.FQ), 1e-9);
        out.push({
          id: 'pattern', name: 'Share the load', dur: 7, poster: 1, marks: [],
          lines: [{ key: 'X', cls: 'bolt', name: 'Most loaded bolt' }, { key: 'A', cls: 'nopre', name: 'Average bolt' }],
          at(t) {
            const u = ease(t / 0.9);
            return { X: max * u, A: avg * u, u, cap: even ? `All bolts get the same ${word}: ${kN(max)} each. This is the best case.`
              : `The bolts do not share evenly. ${nTop > 1 ? 'The ' + nTop + ' marked bolts get' : 'The marked bolt gets'} ${kN(max)} of ${word}${nTop > 1 ? ' each' : ''}, ${root.BJ_CALC.fmtN(max / avg, 1)} times the average. Dividing the load by the number of bolts would miss this.` };
          },
          draw(t) {
            const u = this.at(t).u, { id, o } = open('How the bolts share the load'), cy = 140;
            if (fd) o.push(`<circle cx="${CX}" cy="${cy}" r="${r1(fd / 2 * sc)}" class="pat-flange"/>`);
            else { const w = (fw || 2 * hx + 2 * R / sc) * sc, h = (fh || 2 * hy + 2 * R / sc) * sc; o.push(`<rect x="${r1(CX - w / 2)}" y="${r1(cy - h / 2)}" width="${r1(w)}" height="${r1(h)}" rx="4" class="pat-flange"/>`); }
            B.forEach(b => {
              const x = CX + b.x * sc, y = cy - b.y * sc, s = q(b) / max * u;
              o.push(`<circle cx="${r1(x)}" cy="${r1(y)}" r="${r1(R)}" class="bolt"/><circle cx="${r1(x)}" cy="${r1(y)}" r="${r1(R)}" class="tension" style="opacity:${r1(s * 85) / 100}"/>`);
              if (s > 0.02) o.push(`<circle cx="${r1(x)}" cy="${r1(y)}" r="${r1(R + 1.5 + Math.min(7, R * 0.6) * s)}" class="an-ring" style="opacity:${r1(30 + 70 * s) / 100}"/>`);
              if (!tens && s > 0.05) { const l = (R + 14) * b.FQ / maxQ * u; o.push(force(id, x, y, x + b.qx / b.FQ * l, y - b.qy / b.FQ * l)); }
              if (top(b) && !even && u > 0.5) o.push(`<circle cx="${r1(x)}" cy="${r1(y)}" r="${r1(R + 5 + Math.min(7, R * 0.6))}" class="an-mark"/>`);
            });
            state(o, even ? ['Shared evenly', 'ok'] : [nTop > 1 ? 'Dashed rings: most loaded bolts' : 'Dashed ring: most loaded bolt', 'warn']); return o.join('') + '</svg>';
          },
        });
      }
    }
    return out;
  }

  // ---------------- graph of a scene up to t ----------------
  function graph(sc, t) {
    const VW = 460, VH = 230, L = 46, R = 14, T = 26, B = 30, N = 160, ls = sc.lines.filter(l => l.graph !== false).sort((a, b) => /wide/.test(b.cls) - /wide/.test(a.cls));
    if (!sc.cache) {
      const s = []; for (let i = 0; i <= N; i++) s.push(sc.at(i / N));
      sc.cache = { s, max: Math.max(1e-9, ...s.map(v => Math.max(...ls.map(l => v[l.key])))) * 1.1 };
    }
    const { s, max } = sc.cache, X = u => r1(L + u * (VW - L - R)), Y = F => r1(VH - B - F / max * (VH - T - B)), U = root.BJ_DRAW, now = sc.at(t);
    const o = [`<svg viewBox="0 0 ${VW} ${VH}" role="img" aria-label="Forces during the animation">`], st = U.niceStep(max / 1000, 4);
    for (let v = 0; v <= max / 1000 + 1e-9; v += st) o.push(`<line x1="${L}" y1="${Y(v * 1000)}" x2="${VW - R}" y2="${Y(v * 1000)}" class="grid"/><text x="${L - 6}" y="${Y(v * 1000) + 4}" class="tick" text-anchor="end">${U.tickText(v, st)}</text>`);
    o.push('<text x="4" y="12" class="ax-text">force (kN)</text>');
    for (const k of sc.marks) {
      const x = X(k.t), end = x > VW - 90;
      if (k.t > 1) continue;
      o.push(`<line x1="${x}" y1="${T - 6}" x2="${x}" y2="${VH - B}" class="${k.top ? 'an-event' : 'dl'}"/>`);
      o.push(k.top ? text(clamp(x, 150, VW - 70), 14, k.text, 'ann err') : text(end ? VW - R : Math.max(x, L + 28), VH - B + 17, k.text, 'ann muted', end ? 'end' : 'middle'));
    }
    const path = (l, n) => 'M' + s.slice(0, n + 1).map((v, i) => X(i / N) + ' ' + Y(v[l.key])).join('L');
    for (const l of ls) o.push(`<path d="${path(l, N)}" class="an-l ${l.cls}" style="opacity:.22"/>`);
    const n = Math.floor(t * N);
    for (const l of ls) o.push(`<path d="${path(l, n)}L${X(t)} ${Y(now[l.key])}" class="an-l ${l.cls}"/>`);
    o.push(`<line x1="${X(t)}" y1="${T}" x2="${X(t)}" y2="${VH - B}" class="cursor"/>`);
    for (const l of ls) o.push(`<circle cx="${X(t)}" cy="${Y(now[l.key])}" r="4.5" class="an-dot ${l.cls}"/>`);
    o.push(`<line x1="${L}" y1="${VH - B}" x2="${VW - R}" y2="${VH - B}" class="ax"/><line x1="${L}" y1="${VH - B}" x2="${L}" y2="${T - 6}" class="ax"/></svg>`);
    return o.join('');
  }
  function reading(l, v) {
    const x = v[l.key];
    return l.unit === 'Nm' ? root.BJ_CALC.fmtN(x / 1000, x < 10000 ? 2 : 1) + ' N·m' : l.unit === 'K' ? (x > 0 ? '+' : x < 0 ? '−' : '') + Math.abs(Math.round(x)) + ' K' : kN(x);
  }
  root.BJ_ANIM = { scenes, graph, reading };
})(typeof window !== 'undefined' ? window : globalThis);
