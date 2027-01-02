/* Bolted Joint Calculator: SVG drawings.
 * jointSection: cross-section of the joint with deformation cone, resilience zones and engagement
 * jointDiagram: force / elongation diagram (joint triangle)
 * threadDetail: ISO basic thread profile and stress cross-section
 * frictionChart: preload against thread friction for the tightening torque
 * torqueBar: how the tightening torque is split
 */
(function (root) {
  'use strict';
  const f = (x, d) => root.BJ_CALC.fmtN(x, d);
  const r1 = x => Math.round(x * 10) / 10;
  let uid = 0;

  function matClass(l) {
    if (l.kind === 'washer') return 'm-washer';
    const g = (l.m && l.m.group) || 'Steel';
    return 'm-' + g.toLowerCase().replace(/\s+/g, '');
  }

  function hatchDefs(id) {
    const pat = (name, angle, gap) =>
      `<pattern id="${id}-${name}" patternUnits="userSpaceOnUse" width="${gap}" height="${gap}" patternTransform="rotate(${angle})"><line x1="0" y1="0" x2="0" y2="${gap}" class="hatch-line"/></pattern>`;
    return `<defs>${pat('h45', 45, 6)}${pat('h135', 135, 6)}${pat('h45w', 45, 10)}${pat('h135w', 135, 3.5)}
      <marker id="${id}-arr" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 1L10 5L0 9z" class="arrow-head"/></marker>
      <marker id="${id}-arrF" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="8" markerHeight="8" orient="auto-start-reverse"><path d="M0 1L10 5L0 9z" class="force-head"/></marker>
      <linearGradient id="${id}-steel" x1="0" x2="1" y1="0" y2="0"><stop offset="0" class="sh-dark"/><stop offset=".32" class="sh-light"/><stop offset=".62" class="sh-mid"/><stop offset="1" class="sh-dark"/></linearGradient></defs>`;
  }

  function dimV(x, y1, y2, label, id, side) {
    const tx = side === 'left' ? x - 6 : x + 6;
    const anchor = side === 'left' ? 'end' : 'start';
    return `<line x1="${x}" y1="${y1}" x2="${x}" y2="${y2}" class="dim" marker-start="url(#${id}-arr)" marker-end="url(#${id}-arr)"/>
      <text x="${tx}" y="${(y1 + y2) / 2 + 4}" class="dim-text" text-anchor="${anchor}">${label}</text>`;
  }
  function dimH(y, x1, x2, label, id, above) {
    return `<line x1="${x1}" y1="${y}" x2="${x2}" y2="${y}" class="dim" marker-start="url(#${id}-arr)" marker-end="url(#${id}-arr)"/>
      <text x="${(x1 + x2) / 2}" y="${above ? y - 7 : y + 14}" class="dim-text" text-anchor="middle">${label}</text>`;
  }

  // ------------------------------------------------------------------
  function jointSection(r, opts) {
    opts = opts || {};
    const id = 'js' + (++uid);
    const g = r.g, d = g.d;
    const head = r.head;
    const headW = head.dkt || head.dc || head.s || head.dk;
    const k = r.cut ? r.cut.zm : head.k;   // countersunk: the top of the first part is the top of the drawing
    const lK = r.lK;
    const pr = r.res.pr;
    const DAgr = pr.DAGr;
    const W = Math.max(r.DA > 0 ? r.DA : Math.min(DAgr * 1.25, Math.max(DAgr, 3.2 * r.dW)), r.dW * 1.8, (r.washer ? r.washer[1] : 0) * 1.2, headW * 1.4);
    let lower, tapDepth = 0, blockH = 0;
    if (!r.esv) lower = r.nut.m + 2 * g.P + 0.6 * d;
    else { tapDepth = r.Le + Math.max(1.5 * g.P, 0.3 * d); blockH = tapDepth + 0.45 * d + 0.3 * d; lower = blockH; }
    const Htot = k + lK + lower;
    // narrow: phones, without the bolt zones. The part names are listed under the drawing.
    const narrow = !!opts.narrow;
    const VW = narrow ? 380 : 460, left = narrow ? 76 : 152, right = 44;
    const sc = Math.min((VW - left - right) / W, 400 / Htot);
    const cx = left + (VW - left - right) / 2;
    const top = 46;
    const steel = `style="fill:url(#${id}-steel)"`;
    const X = mm => cx + mm * sc;
    const Y = mm => top + mm * sc;     // mm measured from the top of the head
    const yH = k;                       // head bearing face
    const yK = k + lK;                  // end of clamp length
    const dimDrop = r.esv && r.FAmax > 0 ? 58 : 22;
    const VH = Math.ceil(Y(Htot) + dimDrop + 22);
    const out = [];
    out.push(`<svg viewBox="0 0 ${VW} ${VH}" role="img" aria-label="Cross-section of the bolted joint">${hatchDefs(id)}`);

    // ---- clamped layers ----
    let y = yH;
    const labels = [];
    r.layers.forEach((l, i) => {
      const w = l.kind === 'washer' ? l.D : W, full = l.t0 || l.t;
      const hole = l.kind === 'washer' ? l.d1 : r.dh;
      const y1 = Y(y - (l.cut || 0)), y2 = Y(y + l.t);
      const cls = matClass(l);
      const hatch = i % 2 ? 'h135' : 'h45';
      for (const s of [-1, 1]) {
        const xa = X(s * hole / 2), xb = X(s * w / 2);
        const xl = Math.min(xa, xb), wpx = Math.abs(xb - xa);
        out.push(`<rect x="${r1(xl)}" y="${r1(y1)}" width="${r1(wpx)}" height="${r1(y2 - y1)}" class="layer ${cls}"/>`);
        out.push(`<rect x="${r1(xl)}" y="${r1(y1)}" width="${r1(wpx)}" height="${r1(y2 - y1)}" fill="url(#${id}-${hatch})" class="hatch-fill"/>`);
      }
      labels.push({ y: (y1 + y2) / 2, x: X(w / 2), text: (l.kind === 'washer' ? l.label : (l.m ? l.m.label : l.label)) + ' · ' + f(full) + ' mm' });
      y += l.t;
    });

    // ---- tapped part / nut ----
    if (r.esv) {
      const yb1 = Y(yK), yb2 = Y(yK + blockH);
      const tapMat = r.strip.parent;
      const holeR = r.joint === 'tapped' ? d / 2 : (r.strip.dO || d) / 2;
      const drillR = r.joint === 'tapped' ? g.D1 / 2 : holeR - 0.6 * (r.strip.PO || g.P);
      const yT = yK + tapDepth;
      const cone = drillR * Math.tan(31 * Math.PI / 180);
      const blockCls = 'layer m-' + (tapMat.group || 'Steel').toLowerCase().replace(/\s+/g, '');
      const pathBlock = (s) => `M${X(s * W / 2)} ${yb1} H${X(s * holeR)} V${Y(yT)} L${X(s * drillR)} ${Y(yT)} L${X(0)} ${Y(yT + cone)} V${yb2} H${X(s * W / 2)} Z`;
      for (const s of [-1, 1]) {
        out.push(`<path d="${pathBlock(s)}" class="${blockCls}"/>`);
        out.push(`<path d="${pathBlock(s)}" fill="url(#${id}-h45w)" class="hatch-fill"/>`);
      }
      labels.push({ y: (yb1 + Y(yT)) / 2, x: X(W / 2), text: 'Tapped part: ' + tapMat.label });
      // insert visuals
      if (r.joint === 'helicoil') {
        const P = g.P, n = Math.floor(r.Le / P);
        for (let i = 0; i < n; i++) {
          const yy = yK + (i + 0.5) * P;
          for (const s of [-1, 1]) {
            const xi = X(s * d / 2), xo = X(s * holeR);
            out.push(`<path d="M${r1(xi)} ${r1(Y(yy - P * 0.32))} L${r1(xo)} ${r1(Y(yy))} L${r1(xi)} ${r1(Y(yy + P * 0.32))} Z" class="coil"/>`);
          }
        }
        labels.push({ y: Y(yK + r.Le / 2), x: X(W / 2), text: 'Heli-Coil insert · ' + f(r.Le) + ' mm (STI Ø' + f(r.strip.dO, 1) + ')' });
      } else if (r.joint === 'insert') {
        for (const s of [-1, 1]) {
          const xa = X(s * d / 2), xb = X(s * holeR);
          out.push(`<rect x="${r1(Math.min(xa, xb))}" y="${r1(Y(yK))}" width="${r1(Math.abs(xb - xa))}" height="${r1(r.Le * sc)}" class="insert"/>`);
          out.push(`<rect x="${r1(Math.min(xa, xb))}" y="${r1(Y(yK))}" width="${r1(Math.abs(xb - xa))}" height="${r1(r.Le * sc)}" fill="url(#${id}-h135w)" class="hatch-fill"/>`);
        }
        labels.push({ y: Y(yK + r.Le / 2), x: X(W / 2), text: 'Threaded insert M' + f(r.strip.dO) + '×' + f(r.strip.PO) + ' · ' + f(r.Le) + ' mm' });
      }
    } else {
      // nut (hex, section through flats)
      const yn1 = Y(yK), yn2 = Y(yK + r.nut.m);
      for (const s of [-1, 1]) {
        const xa = X(s * d / 2), xb = X(s * r.nut.s / 2);
        out.push(`<rect x="${r1(Math.min(xa, xb))}" y="${r1(yn1)}" width="${r1(Math.abs(xb - xa))}" height="${r1(yn2 - yn1)}" class="layer m-nut"/>`);
        out.push(`<rect x="${r1(Math.min(xa, xb))}" y="${r1(yn1)}" width="${r1(Math.abs(xb - xa))}" height="${r1(yn2 - yn1)}" fill="url(#${id}-h135w)" class="hatch-fill"/>`);
      }
      labels.push({ y: (yn1 + yn2) / 2, x: X(r.nut.s / 2), text: (r.nut.own ? 'Nut · m = ' : 'Nut ISO 4032 · m = ') + f(r.nut.m) + ' mm' });
    }

    // ---- deformation cone ----
    const tp = pr.tanPhi;
    const capR = r.DA > 0 ? r.DA / 2 : Infinity;
    const coneSide = (s) => {
      const pts = [];
      const rAt = (z) => {
        // z: depth from head bearing face, 0..lK
        const zz = r.esv ? z : Math.min(z, lK - z);
        return Math.min(capR, r.dW / 2 + zz * tp);
      };
      const N = 24;
      for (let i = 0; i <= N; i++) { const z = lK * i / N; pts.push([X(s * rAt(z)), Y(yH + z)]); }
      for (let i = N; i >= 0; i--) { const z = lK * i / N; pts.push([X(s * r.dh / 2), Y(yH + z)]); }
      return 'M' + pts.map(p => r1(p[0]) + ' ' + r1(p[1])).join('L') + 'Z';
    };
    out.push(`<path d="${coneSide(-1)}" class="cone"/><path d="${coneSide(1)}" class="cone"/>`);

    // ---- bolt ----
    const yEnd = r.esv ? yK + r.Le : yK + r.nut.m + 2 * g.P;
    const yShankEnd = yH + r.res.ls;
    const yTop = head.stud ? 0.6 * g.P : yH, yNeckEnd = yShankEnd + r.res.lT, rT = r.form && r.form.necked ? r.form.dT / 2 : d / 2;
    if (r.res.lT > 0) {
      const t = Math.min((d / 2 - rT) * 0.6, r.res.lT / 4), side = s => [[d / 2, yTop], [d / 2, yShankEnd], [rT, yShankEnd + t], [rT, yNeckEnd - t], [d / 2, yNeckEnd], [d / 2, yEnd]].map(p => r1(X(s * p[0])) + ' ' + r1(Y(p[1])));
      out.push(`<path d="M${side(-1).concat(side(1).reverse()).join('L')}Z" class="bolt" ${steel}/>`);
      labels.push({ y: Y(yNeckEnd - Math.min(r.res.lT * 0.2, 0.5 * d)), x: X(rT) + 1, text: 'Neck Ø ' + f(r.form.dT) + ' mm · ' + f(r.res.lT) + ' mm long' });
    } else out.push(`<rect x="${r1(X(-d / 2))}" y="${r1(Y(yTop))}" width="${r1(d * sc)}" height="${r1((yEnd - yTop) * sc)}" class="bolt" ${steel}/>`);
    // chamfered end
    out.push(`<path d="M${r1(X(-d / 2))} ${r1(Y(yEnd))} L${r1(X(-g.d3 / 2))} ${r1(Y(yEnd + 0.6 * g.P))} H${r1(X(g.d3 / 2))} L${r1(X(d / 2))} ${r1(Y(yEnd))}Z" class="bolt" ${steel}/>`);
    // thread minor diameter lines (drawing convention)
    out.push(`<line x1="${r1(X(-g.d3 / 2))}" y1="${r1(Y(yNeckEnd))}" x2="${r1(X(-g.d3 / 2))}" y2="${r1(Y(yEnd))}" class="thread-line"/>`);
    out.push(`<line x1="${r1(X(g.d3 / 2))}" y1="${r1(Y(yNeckEnd))}" x2="${r1(X(g.d3 / 2))}" y2="${r1(Y(yEnd))}" class="thread-line"/>`);
    if (r.res.ls > 0) out.push(`<line x1="${r1(X(-d / 2))}" y1="${r1(Y(yShankEnd))}" x2="${r1(X(d / 2))}" y2="${r1(Y(yShankEnd))}" class="thread-line"/>`);
    // engaged thread zone
    const engR = r.joint === 'helicoil' || r.joint === 'insert' ? d / 2 : d / 2;
    const engLen = r.esv ? r.Le : r.nut.m;
    for (const s of [-1, 1]) {
      const xa = X(s * g.d3 / 2), xb = X(s * engR);
      out.push(`<rect x="${r1(Math.min(xa, xb))}" y="${r1(Y(yK))}" width="${r1(Math.abs(xb - xa))}" height="${r1(engLen * sc)}" class="engaged"/>`);
    }
    // head, or the tightened nut of a stud
    if (head.stud) {
      const yn = yH - head.m;
      out.push(`<path d="M${r1(X(-d / 2))} ${r1(Y(yTop))} L${r1(X(-g.d3 / 2))} ${r1(Y(0))} H${r1(X(g.d3 / 2))} L${r1(X(d / 2))} ${r1(Y(yTop))}Z" class="bolt" ${steel}/>`);
      for (const s of [-1, 1]) {
        const xa = X(s * d / 2), xb = X(s * head.s / 2), x = r1(Math.min(xa, xb)), w = r1(Math.abs(xb - xa)), xt = X(s * g.d3 / 2);
        out.push(`<rect x="${x}" y="${r1(Y(yn))}" width="${w}" height="${r1(head.m * sc)}" class="layer m-nut"/><rect x="${x}" y="${r1(Y(yn))}" width="${w}" height="${r1(head.m * sc)}" fill="url(#${id}-h135w)" class="hatch-fill"/>`);
        out.push(`<rect x="${r1(Math.min(xa, xt))}" y="${r1(Y(yn))}" width="${r1(Math.abs(xa - xt))}" height="${r1(head.m * sc)}" class="engaged"/><line x1="${r1(xt)}" y1="${r1(Y(0))}" x2="${r1(xt)}" y2="${r1(Y(yH))}" class="thread-line"/>`);
      }
      labels.push({ y: Y(yH - head.m / 2), x: X(head.s / 2), text: 'Nut ISO 4032 (tightened) · m = ' + f(head.m) + ' mm' });
    } else if (head.csk) {
      const cone = (head.dkt - d) / 2, sock = 0.5 * d * 0.6, depth = 0.55 * head.k;
      out.push(`<path d="M${r1(X(-head.dkt / 2))} ${r1(Y(0))} H${r1(X(head.dkt / 2))} L${r1(X(d / 2))} ${r1(Y(cone))} H${r1(X(-d / 2))}Z" class="bolt" ${steel}/>`);
      out.push(`<path d="M${r1(X(-sock))} ${r1(Y(0))} V${r1(Y(depth))} L${r1(X(0))} ${r1(Y(depth + sock * 0.5))} L${r1(X(sock))} ${r1(Y(depth))} V${r1(Y(0))}" class="socket"/>`);
    } else if (head.dc) {
      const a = head.s / 2, b = head.dc / 2, yF = yH - head.c, yS = yH - Math.min(0.38 * k, head.c + (b - a) * 0.45);
      out.push(`<path d="M${r1(X(-b))} ${r1(Y(yH))} V${r1(Y(yF))} L${r1(X(-a))} ${r1(Y(yS))} V${r1(Y(0.12 * k))} L${r1(X(-a + 0.12 * k))} ${r1(Y(0))} H${r1(X(a - 0.12 * k))} L${r1(X(a))} ${r1(Y(0.12 * k))} V${r1(Y(yS))} L${r1(X(b))} ${r1(Y(yF))} V${r1(Y(yH))}Z" class="bolt" ${steel}/>`);
      for (const q of [-a / 2, a / 2]) out.push(`<line x1="${r1(X(q))}" y1="${r1(Y(0.05 * k))}" x2="${r1(X(q))}" y2="${r1(Y(yS))}" class="thread-line"/>`);
    } else if (opts.headType === 'shcs' || head.dk) {
      const hw = head.dk;
      out.push(`<path d="M${r1(X(-hw / 2))} ${r1(Y(yH))} V${r1(Y(0.08 * k))} Q${r1(X(-hw / 2))} ${r1(Y(0))} ${r1(X(-hw / 2 + 0.08 * k))} ${r1(Y(0))} H${r1(X(hw / 2 - 0.08 * k))} Q${r1(X(hw / 2))} ${r1(Y(0))} ${r1(X(hw / 2))} ${r1(Y(0.08 * k))} V${r1(Y(yH))}Z" class="bolt" ${steel}/>`);
      const sock = 0.5 * d * 0.85, depth = 0.55 * k;
      out.push(`<path d="M${r1(X(-sock))} ${r1(Y(0))} V${r1(Y(depth))} L${r1(X(0))} ${r1(Y(depth + sock * 0.5))} L${r1(X(sock))} ${r1(Y(depth))} V${r1(Y(0))}" class="socket"/>`);
    } else {
      const hw = head.s;
      out.push(`<path d="M${r1(X(-hw / 2))} ${r1(Y(yH))} V${r1(Y(0.15 * k))} L${r1(X(-hw / 2 + 0.15 * k))} ${r1(Y(0))} H${r1(X(hw / 2 - 0.15 * k))} L${r1(X(hw / 2))} ${r1(Y(0.15 * k))} V${r1(Y(yH))}Z" class="bolt" ${steel}/>`);
      out.push(`<line x1="${r1(X(-hw / 4))}" y1="${r1(Y(0.05 * k))}" x2="${r1(X(-hw / 4))}" y2="${r1(Y(yH))}" class="thread-line"/><line x1="${r1(X(hw / 4))}" y1="${r1(Y(0.05 * k))}" x2="${r1(X(hw / 4))}" y2="${r1(Y(yH))}" class="thread-line"/>`);
    }
    if (r.form && r.form.hollow) {
      const b = r.form.di / 2, y2 = yEnd + 0.6 * g.P;
      out.push(`<rect x="${r1(X(-b))}" y="${r1(Y(0))}" width="${r1(2 * b * sc)}" height="${r1(y2 * sc)}" class="socket"/>`);
      labels.push({ y: Y(yEnd - 0.25 * d), x: X(b) + 1, text: 'Bore Ø ' + f(r.form.di) + ' mm through the bolt' });
    }
    // axis
    out.push(`<line x1="${cx}" y1="${r1(Y(0) - 5)}" x2="${cx}" y2="${r1(Y(Htot) + 8)}" class="axis"/>`);

    // ---- resilience zones (left) ----
    const zx = 44;
    const zones = [
      { a: Math.max(0, yH - r.res.lSK), b: yH, k: 'δ<tspan baseline-shift="sub" font-size="9">SK</tspan>', c: 'z1', t: 'head' },
      r.res.ls > 0 ? { a: yH, b: yShankEnd, k: 'δ<tspan baseline-shift="sub" font-size="9">1</tspan>', c: 'z2', t: 'shank' } : null,
      r.res.lT > 0 ? { a: yShankEnd, b: yNeckEnd, k: 'δ<tspan baseline-shift="sub" font-size="9">T</tspan>', c: 'z2', t: 'neck' } : null,
      r.res.lGew > 0 ? { a: yNeckEnd, b: yK, k: 'δ<tspan baseline-shift="sub" font-size="9">Gew</tspan>', c: 'z3', t: 'free thread' } : null,
      { a: yK, b: yK + r.res.lG, k: 'δ<tspan baseline-shift="sub" font-size="9">G</tspan>', c: 'z4', t: 'engaged' },
    ].filter(Boolean);
    if (!narrow) {
    let zy = -99;
    zones.forEach(z => {
      zy = Math.max(zy + 15, Y((z.a + z.b) / 2) + 4);   // labels of short zones stay apart
      out.push(`<rect x="${zx}" y="${r1(Y(z.a))}" width="7" height="${r1(Math.max(1.5, (z.b - z.a) * sc))}" class="zone ${z.c}"/>`);
      out.push(`<text x="${zx - 5}" y="${r1(zy)}" class="zone-text" text-anchor="end">${z.k}</text>`);
    });
    out.push(`<rect x="${zx + 9}" y="${r1(Y(yK))}" width="7" height="${r1(r.res.lM * sc)}" class="zone z5"/>`);
    out.push(`<text x="${zx + 20}" y="${r1(Y(yK + r.res.lM) + 12)}" class="zone-text">δ<tspan baseline-shift="sub" font-size="9">M</tspan></text>`);
    out.push(`<text x="4" y="12" class="zone-title">Bolt zones</text>`);
    }

    // ---- dimensions ----
    const xDim = X(-W / 2) - 14;
    out.push(dimV(xDim, Y(yH), Y(yK), 'l<tspan baseline-shift="sub" font-size="9">K</tspan> = ' + f(lK), id, 'left'));
    if (r.esv) out.push(dimV(xDim, Y(yK), Y(yK + r.Le), 'l<tspan baseline-shift="sub" font-size="9">e</tspan> = ' + f(r.Le), id, 'left'));
    out.push(dimH(top - 14, X(-r.dW / 2), X(r.dW / 2), 'd<tspan baseline-shift="sub" font-size="9">W</tspan> = ' + f(r.dW, 1), id, true).replace(/y="[\d.]+" class="dim-text"/, `y="${top - 23}" class="dim-text"`));
    const yB = Y(Htot) + dimDrop;
    const DAshow = r.DA > 0 ? r.DA : DAgr;
    out.push(dimH(yB, X(-Math.min(DAshow, W) / 2), X(Math.min(DAshow, W) / 2), (r.DA > 0 ? 'D<tspan baseline-shift="sub" font-size="9">A</tspan> = ' : 'D<tspan baseline-shift="sub" font-size="9">A,Gr</tspan> = ') + f(DAshow, 1), id, false));
    let topWashers = 0;
    for (const l of r.layers) { if (l.kind !== 'washer') break; topWashers += l.t; }

    // ---- axial load: pulls the clamped parts apart, on both sides of the axis ----
    if (r.FAmax > 0) {
      const zt = (r.cut ? 0 : yH) + topWashers;
      let zb = yK;
      if (r.esv) zb = yK + blockH;
      else for (let i = r.layers.length - 1; i >= 0 && r.layers[i].kind === 'washer'; i--) zb -= r.layers[i].t;
      for (const s of [-1, 1]) {
        const fx = r1(X(s * W / 2) - s * 13);
        out.push(`<line x1="${fx}" y1="${r1(Y(zt))}" x2="${fx}" y2="${r1(Y(zt) - 38)}" class="force" marker-end="url(#${id}-arrF)"/>`);
        out.push(`<line x1="${fx}" y1="${r1(Y(zb))}" x2="${fx}" y2="${r1(Y(zb) + 38)}" class="force" marker-end="url(#${id}-arrF)"/>`);
      }
      const tx = r1(X(-W / 2) + 5), FA = 'F<tspan baseline-shift="sub" font-size="9">A</tspan>/2';
      out.push(`<text x="${tx}" y="${r1(Y(zt) - 27)}" class="force-text halo" text-anchor="end">${FA}</text><text x="${tx}" y="${r1(Y(zb) + 36)}" class="force-text halo" text-anchor="end">${FA}</text>`);
    }

    // ---- numbered parts (right), named in the list under the drawing ----
    const lx = VW - 18;
    let lastY = -99;
    labels.sort((a, b) => a.y - b.y).forEach((L, i) => {
      const ty = Math.max(L.y, lastY + 23);
      lastY = ty;
      out.push(`<line x1="${r1(L.x - 5)}" y1="${r1(L.y)}" x2="${lx - 10}" y2="${r1(ty)}" class="leader"/><circle cx="${r1(L.x - 5)}" cy="${r1(L.y)}" r="1.8" class="leader-dot"/>`);
      out.push(`<circle cx="${lx}" cy="${r1(ty)}" r="10" class="num-bg"/><text x="${lx}" y="${r1(ty + 4)}" class="num-text" text-anchor="middle">${i + 1}</text>`);
    });
    out.push('</svg>');
    out.push('<ol class="part-key">' + labels.map(L => `<li>${esc(L.text)}</li>`).join('') + `<li class="sym-key"><b>φ</b>Cone angle ${f(pr.phi, 1)}°</li></ol>`);
    return out.join('');
  }

  // Head in the small side views: y is the surface of the part, w and h the size of a plain head, bw the bolt width
  function headShape(type, cx, y, w, h, bw, extra) {
    const at = `class="bolt" ${extra || ''}/>`;
    if (type === 'csk') return `<path d="M${r1(cx - w / 2)} ${r1(y)} H${r1(cx + w / 2)} L${r1(cx + bw / 2)} ${r1(y + (w - bw) / 2)} H${r1(cx - bw / 2)}Z" ${at}`;
    const box = (ww, yy, hh, rx) => `<rect x="${r1(cx - ww / 2)}" y="${r1(yy)}" width="${r1(ww)}" height="${r1(hh)}" rx="${rx}" ${at}`;
    if (type === 'stud') return box(bw, y - h * 1.3, h * 0.35, 0) + box(w, y - h, h, extra ? 2 : 0);
    return type === 'flange' ? box(w, y - h, h * 0.75, 3) + box(w * 1.3, y - h * 0.27, h * 0.27, 1.5) : box(w, y - h, h, extra ? 3 : 0);
  }

  // ------------------------------------------------------------------
  const sub = t => `<tspan baseline-shift="sub" font-size="9">${t}</tspan>`;
  function niceStep(max, n) {
    const raw = max / n, p = Math.pow(10, Math.floor(Math.log10(raw))), m = raw / p;
    return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 5 ? 5 : 10) * p;
  }
  const tickText = (v, step) => f(v, Math.max(0, -Math.floor(Math.log10(step) + 1e-9)));

  const kn = F => f(F / 1000, Math.abs(F) < 10000 ? 2 : 1);

  function jointDiagram(r) {
    const id = 'jd' + (++uid);
    const VW = 460, VH = 340, L = 44, R = 116, T = 26, B = 44;
    const dS = r.res.deltaS, dP = r.res.deltaP;
    const FV = Math.max(r.FVmin, 1);
    const FMx = r.FMmax;
    const fS = FMx * dS * 1000, fP = FMx * dP * 1000; // µm at FMmax
    const umax = (fS + fP) * 1.03;
    const Fmax = Math.max(FMx, r.FVmin + r.FSA, r.FSmax) * 1.06;
    const X = u => r1(L + u / umax * (VW - L - R));
    const Yf = F => r1(VH - B - F / Fmax * (VH - T - B));
    const o = [];
    o.push(`<svg viewBox="0 0 ${VW} ${VH}" role="img" aria-label="Joint diagram: force against elongation of bolt and clamped parts">${hatchDefs(id)}`);
    const sF = niceStep(Fmax / 1000, 5), sU = niceStep(umax, 5);
    for (let v = 0; v <= Fmax / 1000 + 1e-9; v += sF) o.push(`<line x1="${L}" y1="${Yf(v * 1000)}" x2="${VW - R}" y2="${Yf(v * 1000)}" class="grid"/><text x="${L - 6}" y="${Yf(v * 1000) + 4}" class="tick" text-anchor="end">${tickText(v, sF)}</text>`);
    for (let u = sU; u <= umax; u += sU) o.push(`<line x1="${X(u)}" y1="${VH - B}" x2="${X(u)}" y2="${VH - B + 4}" class="ax"/><text x="${X(u)}" y="${VH - B + 16}" class="tick" text-anchor="middle">${tickText(u, sU)}</text>`);
    o.push(`<text x="${VW - R}" y="${VH - 6}" class="ax-text" text-anchor="end">elongation (µm)</text><text x="4" y="12" class="ax-text">force (kN)</text>`);
    // triangle right after tightening with the highest preload (dashed)
    o.push(`<path d="M${X(0)} ${Yf(0)} L${X(fS)} ${Yf(FMx)} L${X(fS + fP)} ${Yf(0)}" class="tri-max"/>`);
    // working triangle at the lowest preload after settling
    const fSV = FV * dS * 1000, fPV = FV * dP * 1000;
    o.push(`<path d="M${X(0)} ${Yf(0)} L${X(fSV)} ${Yf(FV)} L${X(fSV)} ${Yf(0)}Z" class="tri-bolt"/><path d="M${X(fSV)} ${Yf(0)} L${X(fSV)} ${Yf(FV)} L${X(fSV + fPV)} ${Yf(0)}Z" class="tri-plate"/>`);
    const xl = X(fSV + r.FSA * dS * 1000);
    const FS = FV + r.FSA, FK = FV - r.FPA, FK0 = Math.max(0, FK);
    const items = [
      [FMx, `F${sub('M,max')} ${kn(FMx)} kN`, 'muted', X(fS)],
      [FV, `F${sub('V,min')} ${kn(FV)} kN`, 'bolt', X(fSV)],
    ];
    if (r.FAmax > 0) {
      items.push([FS, `F${sub('V')} + F${sub('SA')} ${kn(FS)} kN`, 'fa', xl]);
      items.push([FK0, `F${sub('KR,min')} ${kn(FK)} kN`, FK > 0 ? 'ok' : 'err', xl]);
    }
    items.sort((p, q) => q[0] - p[0]);
    // spread the labels, then push them up again if they run below the axis
    const ys = [];
    items.forEach((it, i) => ys.push(Math.max(Yf(it[0]), i ? ys[i - 1] + 18 : -99)));
    for (let i = ys.length - 1, lim = VH - B - 2; i >= 0; i--, lim -= 18) ys[i] = Math.min(ys[i], lim);
    const ax = VW - R + 10;
    items.forEach((it, i) => o.push(`<path d="M${it[3]} ${Yf(it[0])} H${VW - R - 8} L${ax - 3} ${ys[i]}" class="guide"/><text x="${ax}" y="${ys[i] + 4}" class="ann ${it[2]}">${it[1]}</text>`));
    o.push(`<path d="M${X(0)} ${Yf(0)} L${X(fSV)} ${Yf(FV)}" class="bolt-line"/><path d="M${X(fSV)} ${Yf(FV)} L${X(fSV + fPV)} ${Yf(0)}" class="plate-line"/>`);
    if (r.FAmax > 0) {
      o.push(`<line x1="${X(fSV)}" y1="${Yf(FV)}" x2="${xl}" y2="${Yf(FS)}" class="bolt-line"/>`);
      o.push(`<line x1="${xl}" y1="${Yf(FK0)}" x2="${xl}" y2="${Yf(0)}" class="fkr-line"/><line x1="${xl}" y1="${Yf(FS)}" x2="${xl}" y2="${Yf(FK0)}" class="fa-line"/>`);
      if (Yf(FK0) - Yf(FS) > 24) o.push(`<text x="${xl - 7}" y="${r1((Yf(FS) + Yf(FK0)) / 2 + 6)}" class="ann fa halo" text-anchor="end">F${sub('A')}</text>`);
    }
    o.push(`<circle cx="${X(fSV)}" cy="${Yf(FV)}" r="3.2" class="pt"/>`);
    o.push(`<line x1="${L}" y1="${VH - B}" x2="${VW - R}" y2="${VH - B}" class="ax"/><line x1="${L}" y1="${VH - B}" x2="${L}" y2="${T - 6}" class="ax"/>`);
    o.push('</svg>');
    return o.join('');
  }

  // ------------------------------------------------------------------
  // Load explorer: bolt and clamp force for a centred pull F and a preload FV.
  // Closed joint: F_S = F_V + Φ·F, F_K = F_V − (1 − Φ)·F. Open joint: the bolt carries all of F.
  function loadState(r, F, FV) {
    const Fopen = FV / (1 - r.Phi), open = F >= Fopen;
    return { F, FV, Fopen, open, FS: open ? F : FV + r.Phi * F, FK: open ? 0 : FV - (1 - r.Phi) * F };
  }

  function loadSketch(r, st, Fmax) {
    const id = 'ls' + (++uid), cx = 140, steel = `style="fill:url(#${id}-steel)"`;
    const gap = st.open && st.F > 0 ? 7 + 15 * Math.min(1, (st.F - st.Fopen) / Math.max(Fmax - st.Fopen, 1e-9)) : 0;
    const u = -gap / 2, d = gap / 2, yi = 150;
    const o = [`<svg viewBox="0 0 280 300" role="img" aria-label="${st.open ? 'The joint has opened' : 'The joint is closed'}">${hatchDefs(id)}`];
    // plates
    for (const [y, h] of [[yi - 46 + u, 'h45'], [yi + d, 'h135']]) {
      o.push(`<rect x="40" y="${r1(y)}" width="200" height="46" rx="2" class="layer m-steel"/><rect x="40" y="${r1(y)}" width="200" height="46" fill="url(#${id}-${h})" class="hatch-fill"/>`);
    }
    // clamping between the plates: arrows shrink with the clamp force
    const k = Math.max(0, Math.min(1, st.FK / Math.max(r.FVmin, 1e-9)));
    if (k > 0.01) {
      o.push(`<rect x="${r1(cx - 24 - 46 * 1)}" y="${yi - 2.5}" width="140" height="5" class="press" style="opacity:${r1(k * 10) / 10}"/>`);
      const len = 8 + 26 * k;
      for (const x of [cx - 56, cx - 36, cx + 36, cx + 56]) {
        o.push(`<path d="M${x} ${r1(yi - 4 - len)} V${yi - 4}" class="press-arrow" marker-end="url(#${id}-p)"/><path d="M${x} ${r1(yi + 4 + len)} V${yi + 4}" class="press-arrow" marker-end="url(#${id}-p)"/>`);
      }
    }
    o.push(`<defs><marker id="${id}-big" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="5" markerHeight="5" orient="auto"><path d="M0 1L10 5L0 9z" class="force-head"/></marker><marker id="${id}-p" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="4.5" markerHeight="4.5" orient="auto"><path d="M0 1L10 5L0 9z" class="press-head"/></marker></defs>`);
    // bolt
    const yh = yi - 46 + u, yn = yi + 46 + d;
    o.push(`<rect x="${cx - 13}" y="${r1(yh)}" width="26" height="${r1(yn - yh + 34)}" class="bolt" ${steel}/>`);
    for (let y = yn + 26; y < yn + 33; y += 3) o.push(`<line x1="${cx - 13}" y1="${r1(y)}" x2="${cx + 13}" y2="${r1(y)}" class="thread-line"/>`);
    o.push(`<rect x="${cx - 13}" y="${r1(yh)}" width="26" height="${r1(yn - yh)}" class="tension" style="opacity:${r1(Math.min(0.85, 0.85 * st.FS / r.F02) * 100) / 100}"/>`);
    o.push(`${headShape(r.headType, cx, yh, 54, 22, 26, steel)}<rect x="${cx - 27}" y="${r1(yn)}" width="54" height="24" rx="2" class="bolt" ${steel}/>`);
    // pull
    if (st.F > 0) {
      const len = 24 + 30 * Math.min(1, st.F / Fmax);
      for (const x of [58, 222]) o.push(`<line x1="${x}" y1="${r1(yh)}" x2="${x}" y2="${r1(yh - len)}" class="force big" marker-end="url(#${id}-big)"/><line x1="${x}" y1="${r1(yn)}" x2="${x}" y2="${r1(yn + len)}" class="force big" marker-end="url(#${id}-big)"/>`);
      o.push(`<text x="${cx}" y="24" class="force-text" text-anchor="middle">pull ${f(st.F / 1000)} kN</text>`);
    }
    const msg = st.FS > r.F02 ? 'Bolt past its yield point' : gap ? 'Joint open' : 'Joint closed';
    o.push(`<text x="${cx}" y="290" class="sketch-state ${st.FS > r.F02 || gap ? 'err' : 'ok'}" text-anchor="middle">${msg}</text></svg>`);
    return o.join('');
  }

  function loadGraph(r, st, Fmax) {
    const VW = 460, VH = 300, L = 44, R = 14, T = 26, B = 42;
    const top0 = Math.max(Fmax, st.FV, r.FVmin), showY = r.F02 < 2.2 * top0;
    const ymax = (showY ? Math.max(top0, r.F02) : top0) * 1.1;
    const X = F => r1(L + F / Fmax * (VW - L - R)), Yf = F => r1(VH - B - F / ymax * (VH - T - B));
    const o = [`<svg viewBox="0 0 ${VW} ${VH}" role="img" aria-label="Bolt force and clamp force against the outside pull">`];
    const sy = niceStep(ymax / 1000, 5), sx = niceStep(Fmax / 1000, 6);
    for (let v = 0; v <= ymax / 1000 + 1e-9; v += sy) o.push(`<line x1="${L}" y1="${Yf(v * 1000)}" x2="${VW - R}" y2="${Yf(v * 1000)}" class="grid"/><text x="${L - 6}" y="${Yf(v * 1000) + 4}" class="tick" text-anchor="end">${tickText(v, sy)}</text>`);
    for (let v = 0; v <= Fmax / 1000 + 1e-9; v += sx) o.push(`<text x="${X(v * 1000)}" y="${VH - B + 16}" class="tick" text-anchor="middle">${tickText(v, sx)}</text>`);
    o.push(`<text x="4" y="12" class="ax-text">force (kN)</text><text x="${VW - R}" y="${VH - 6}" class="ax-text" text-anchor="end">outside pull (kN)</text>`);
    if (st.Fopen < Fmax) o.push(`<rect x="${X(st.Fopen)}" y="${T}" width="${r1(X(Fmax) - X(st.Fopen))}" height="${VH - T - B}" class="open-zone"/>`);
    if (showY) o.push(`<line x1="${L}" y1="${Yf(r.F02)}" x2="${VW - R}" y2="${Yf(r.F02)}" class="yield-line"/><text x="${VW - R - 4}" y="${Yf(r.F02) - 6}" class="ann err halo" text-anchor="end">bolt yields</text>`);
    if (r.FAmax > 0 && r.FAmax <= Fmax) o.push(`<line x1="${X(r.FAmax)}" y1="${T}" x2="${X(r.FAmax)}" y2="${VH - B}" class="dl"/>`);
    o.push(`<line x1="${X(0)}" y1="${Yf(0)}" x2="${X(Fmax)}" y2="${Yf(Fmax)}" class="nopre-line"/>`);
    const fo = Math.min(st.Fopen, Fmax), at = F => loadState(r, F, st.FV);
    o.push(`<path d="M${X(0)} ${Yf(st.FV)} L${X(fo)} ${Yf(at(fo * 0.999999).FK)} H${X(Fmax)}" class="plate-line"/>`);
    o.push(`<path d="M${X(0)} ${Yf(st.FV)} L${X(fo)} ${Yf(at(fo).FS)} L${X(Fmax)} ${Yf(at(Fmax).FS)}" class="bolt-line"/>`);
    if (st.FV > 0 && st.Fopen < Fmax) {
      const left = X(fo) > L + 150;
      o.push(`<circle cx="${X(fo)}" cy="${Yf(fo)}" r="3.5" class="pt"/><text x="${left ? X(fo) - 8 : X(fo) + 12}" y="${left ? Yf(fo) - 10 : Yf(fo) + 18}" class="ann halo" text-anchor="${left ? 'end' : 'start'}">joint opens at ${f(st.Fopen / 1000)} kN</text>`);
    }
    if (r.FAmax > 0 && r.FAmax <= Fmax) o.push(`<text x="${X(r.FAmax) + 5}" y="${VH - B - 7}" class="ann muted halo">your load</text>`);
    o.push(`<line x1="${X(st.F)}" y1="${T}" x2="${X(st.F)}" y2="${VH - B}" class="cursor"/><circle cx="${X(st.F)}" cy="${Yf(st.FK)}" r="5" class="dot-clamp"/><circle cx="${X(st.F)}" cy="${Yf(st.FS)}" r="5" class="dot-bolt"/>`);
    o.push(`<line x1="${L}" y1="${VH - B}" x2="${VW - R}" y2="${VH - B}" class="ax"/><line x1="${L}" y1="${VH - B}" x2="${L}" y2="${T - 6}" class="ax"/></svg>`);
    return o.join('');
  }

  // ------------------------------------------------------------------
  // Small picture of an example for the gallery (not to scale).
  function thumb(s, D) {
    const o = ['<svg viewBox="0 0 120 76" aria-hidden="true">'];
    if (s.patOn) {
      const pts = root.BJ_CALC.patternBolts(s), xs = pts.map(p => p.x), ys = pts.map(p => p.y);
      const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
      const sc = Math.min(84 / Math.max(x1 - x0, 1), 44 / Math.max(y1 - y0, 1));
      const X = x => r1(60 + (x - (x0 + x1) / 2) * sc), Y = y => r1(38 - (y - (y0 + y1) / 2) * sc);
      if (s.patType === 'circle') o.push('<circle cx="60" cy="38" r="33" class="pat-flange"/><circle cx="60" cy="38" r="22" class="pat-axis" fill="none"/>');
      else o.push(`<rect x="${X(x0) - 11}" y="${Y(y1) - 11}" width="${r1((x1 - x0) * sc + 22)}" height="${r1((y1 - y0) * sc + 22)}" rx="3" class="pat-flange"/>`);
      pts.forEach(p => o.push(`<circle cx="${X(p.x)}" cy="${Y(p.y)}" r="4.2" class="bolt"/>`));
      return o.join('') + '</svg>';
    }
    const nut = s.joint === 'nut', ecc = s.eccOn ? -14 : 0, cx = 60 + ecc;
    const tot = s.plates.reduce((a, p) => a + p.t, 0), H = nut ? 32 : 22;
    const cls = m => 'layer m-' + String((D.MATERIALS[m] || {}).group || 'Steel').toLowerCase().replace(/\s+/g, '');
    let y = 20;
    s.plates.forEach(p => { const h = Math.max(4, H * p.t / tot); o.push(`<rect x="18" y="${r1(y)}" width="84" height="${r1(h)}" class="${cls(p.mat)}"/>`); y += h; });
    if (!nut) {
      o.push(`<rect x="18" y="${r1(y)}" width="84" height="28" class="${cls(s.tapMat)}"/>`);
      if (s.joint === 'insert') o.push(`<rect x="${cx - 11}" y="${r1(y)}" width="22" height="20" class="insert"/>`);
      if (s.joint === 'helicoil') for (let i = 0; i < 5; i++) o.push(`<rect x="${cx - 9}" y="${r1(y + 1 + i * 4)}" width="18" height="2" class="coil"/>`);
    }
    o.push(`<rect x="${cx - 6}" y="20" width="12" height="${r1(y - 20 + (nut ? 16 : 19))}" class="bolt"/><rect x="${cx - 11}" y="10" width="22" height="10" rx="1.5" class="bolt"/>`);
    if (nut) o.push(`<rect x="${cx - 11}" y="${r1(y)}" width="22" height="11" rx="1" class="bolt"/>`);
    if (s.pryOn) o.push('<rect x="88" y="2" width="14" height="19" class="layer m-steel"/>');
    const up = (x, yy) => `<path d="M${x} ${yy} v-9" class="force"/><path d="M${x - 4} ${yy - 8} h8 l-4 -7z" class="force-head"/>`;
    if (s.eccOn) o.push(up(92, 18));
    return o.join('') + '</svg>';
  }

  // ------------------------------------------------------------------
  function threadDetail(r) {
    const g = r.g;
    const VW = 560, VH = 230;
    const o = [];
    const id = 'td' + (++uid);
    o.push(`<svg viewBox="0 0 ${VW} ${VH}" role="img" aria-label="Thread profile and stress area">${hatchDefs(id)}`);
    // left: ISO basic profile over two pitches; the scale follows P so the 60° geometry is true
    const P = g.P;
    const yTop = 34, yBot = 222;
    const rLo = g.d3 / 2 - 0.45 * P, rHi = g.d / 2 + 0.45 * P;
    const sc = (yBot - yTop) / (rHi - rLo);
    const x0 = 24;
    const Yr = rad => yBot - (rad - rLo) * sc;
    const yAxis = yBot - 8;
    const fw = (g.d / 2 - g.d3 / 2) * Math.tan(Math.PI / 6);
    const crest = P / 8, root = Math.max(0, P - 2 * fw - crest);
    const xEnd = x0 + 2 * P * sc;
    const clip = (x) => r1(Math.min(Math.max(x, x0), xEnd));
    const prof = [];
    for (let i = 0; i < 3; i++) {
      const xs = x0 + i * P * sc;
      prof.push([xs, g.d3 / 2], [xs + root * sc, g.d3 / 2], [xs + (root + fw) * sc, g.d / 2], [xs + (root + fw + crest) * sc, g.d / 2], [xs + P * sc, g.d3 / 2]);
    }
    o.push(`<path d="M${x0} ${yAxis + 8} L${prof.map(p => clip(p[0]) + ' ' + r1(Yr(p[1]))).join(' L')} L${r1(xEnd)} ${yAxis + 8}Z" class="bolt"/>`);
    const fwN = (g.d / 2 - g.D1 / 2) * Math.tan(Math.PI / 6);
    const prof2 = [];
    for (let i = -1; i < 3; i++) {
      const xs = x0 + (i * P + root / 2 - P / 8) * sc;
      prof2.push([xs, g.D1 / 2], [xs + (P / 4) * sc, g.D1 / 2], [xs + (P / 4 + fwN) * sc, g.d / 2], [xs + (P / 4 + fwN + P / 8) * sc, g.d / 2]);
    }
    o.push(`<path d="M${x0} ${yTop} L${prof2.map(p => clip(p[0]) + ' ' + r1(Yr(p[1]))).join(' L')} L${r1(xEnd)} ${yTop}Z" class="nut-prof"/>`);
    o.push(`<text x="${x0 + 6}" y="${yTop + 14}" class="lbl">nut</text><text x="${x0 + 6}" y="${yBot - 6}" class="lbl" style="fill:var(--text);paint-order:stroke;stroke:var(--surface);stroke-width:3;stroke-linejoin:round">bolt</text>`);
    // pitch dimension
    const xp1 = x0 + (root + fw + crest / 2) * sc, xp2 = xp1 + P * sc, yp = Yr(g.d / 2) - 10;
    o.push(`<line x1="${r1(xp1)}" y1="${r1(yp)}" x2="${r1(xp2)}" y2="${r1(yp)}" class="dim" marker-start="url(#${id}-arr)" marker-end="url(#${id}-arr)"/><text x="${r1((xp1 + xp2) / 2)}" y="${r1(yp - 4)}" class="dim-text" text-anchor="middle">P</text>`);
    // diameter lines with labels spread to avoid overlap
    const dls = [
      [g.d / 2, 'd = ' + f(g.d, 3), 'dl'],
      [g.d2 / 2, 'd₂ = ' + f(g.d2, 3), 'dl pitch'],
      [g.ds / 2, 'd<tspan baseline-shift="sub" font-size="9">S</tspan> = ' + f(g.ds, 3) + ' (A<tspan baseline-shift="sub" font-size="9">S</tspan>)', 'dl stress'],
      [g.d3 / 2, 'd₃ = ' + f(g.d3, 3), 'dl'],
    ];
    let lastLY = -99;
    for (const [rad, t, cls] of dls) {
      const yl = Yr(rad);
      const ty = Math.max(yl + 4, lastLY + 18);
      lastLY = ty;
      o.push(`<line x1="${x0}" y1="${r1(yl)}" x2="${r1(xEnd + 8)}" y2="${r1(yl)}" class="${cls}"/><line x1="${r1(xEnd + 8)}" y1="${r1(yl)}" x2="${r1(xEnd + 16)}" y2="${r1(ty - 4)}" class="leader"/><text x="${r1(xEnd + 19)}" y="${r1(ty)}" class="dim-text">${t}</text>`);
    }
    o.push(`<text x="${x0}" y="16" class="lbl">ISO basic profile · P = ${f(P, 2)} mm · 60°</text>`);
    // right: cross-section circles
    const cx = 470, cy = 122, R = 78;
    const s2 = R / (g.d / 2);
    o.push(`<circle cx="${cx}" cy="${cy}" r="${r1(R)}" class="c-nom"/>`);
    o.push(`<circle cx="${cx}" cy="${cy}" r="${r1(g.ds / 2 * s2)}" class="c-as"/>`);
    o.push(`<circle cx="${cx}" cy="${cy}" r="${r1(g.d3 / 2 * s2)}" class="c-d3"/>`);
    if (r.form) o.push(`<text x="${cx}" y="${cy + 26}" class="lbl" style="fill:var(--text)" text-anchor="middle">A<tspan baseline-shift="sub" font-size="9">0</tspan> = ${f(g.A0, 1)} mm²</text>`);
    o.push(`<text x="${cx}" y="${cy - 6}" class="lbl" style="fill:var(--text)" text-anchor="middle">A<tspan baseline-shift="sub" font-size="9">S</tspan> = ${f(g.As, 1)} mm²</text>`);
    o.push(`<text x="${cx}" y="${cy + 10}" class="dim-text" style="fill:var(--text)" text-anchor="middle">A<tspan baseline-shift="sub" font-size="9">d3</tspan> = ${f(g.Ad3, 1)} mm²</text>`);
    o.push(`<text x="${cx}" y="${cy + R + 18}" class="dim-text" text-anchor="middle">A<tspan baseline-shift="sub" font-size="9">N</tspan> = ${f(g.AN, 1)} mm² (nominal)</text>`);
    o.push(`<text x="${cx}" y="16" class="lbl" text-anchor="middle">Section through the thread</text>`);
    o.push('</svg>');
    return o.join('');
  }

  // ------------------------------------------------------------------
  function frictionChart(r) {
    const VW = 560, VH = 260, L = 50, R = 20, T = 28, B = 38;
    const muA = 0.05, muB = Math.max(0.3, r.muGmax + 0.06);
    const C = root.BJ_CALC;
    const pts = C.preloadVsFriction(r, muA, muB, 60);
    const yieldPts = pts.map(p => ({ mu: p.mu, F: C.FMzul(r.g, r.bc.Rp, 1.0, p.mu) }));
    const Fmax = Math.max(...pts.map(p => p.F), ...yieldPts.map(p => p.F), r.FMerf) * 1.08;
    const X = mu => L + (mu - muA) / (muB - muA) * (VW - L - R);
    const Yf = F => VH - B - Math.min(F, Fmax) / Fmax * (VH - T - B);
    const o = [];
    o.push(`<svg viewBox="0 0 ${VW} ${VH}" role="img" aria-label="Preload against thread friction">`);
    o.push(`<rect x="${X(r.muGmin)}" y="${T}" width="${Math.max(1, X(r.muGmax) - X(r.muGmin))}" height="${VH - T - B}" class="band"/>`);
    o.push(`<line x1="${L}" y1="${VH - B}" x2="${VW - R}" y2="${VH - B}" class="ax"/><line x1="${L}" y1="${VH - B}" x2="${L}" y2="${T}" class="ax"/>`);
    const step = niceStep(Fmax / 1000, 5);
    for (let v = 0; v <= Fmax / 1000 + 1e-9; v += step) {
      const F = v * 1000;
      o.push(`<line x1="${L}" y1="${Yf(F)}" x2="${VW - R}" y2="${Yf(F)}" class="grid"/><text x="${L - 6}" y="${Yf(F) + 4}" class="tick" text-anchor="end">${tickText(v, step)}</text>`);
    }
    for (let mu = 0.05; mu <= muB + 1e-9; mu += 0.05) o.push(`<text x="${X(mu)}" y="${VH - B + 14}" class="tick" text-anchor="middle">${mu.toFixed(2)}</text>`);
    o.push(`<text x="${VW - R}" y="${VH - 6}" class="ax-text" text-anchor="end">thread friction μ<tspan baseline-shift="sub" font-size="9">G</tspan> (μ<tspan baseline-shift="sub" font-size="9">K</tspan> scaled)</text>`);
    o.push(`<text x="4" y="13" class="ax-text">F<tspan baseline-shift="sub" font-size="9">M</tspan> (kN)</text>`);
    const line = (arr, cls) => `<path d="M${arr.map(p => r1(X(p.mu)) + ' ' + r1(Yf(p.F))).join('L')}" class="${cls}"/>`;
    o.push(line(yieldPts, 'yield-line'));
    o.push(`<line x1="${L}" y1="${Yf(r.FMerf)}" x2="${VW - R}" y2="${Yf(r.FMerf)}" class="req-line"/>`);
    o.push(line(pts, 'fm-line'));
    const lbl = (x, y, t, cls) => `<text x="${x}" y="${y}" class="ann halo ${cls}">${t}</text>`;
    o.push(`<text x="${VW - R - 4}" y="${r1(Yf(yieldPts[34].F) - 6)}" class="ann err halo" text-anchor="end">yield point (ν = 100 %)</text>`);
    o.push(lbl(L + 6, Yf(r.FMerf) + 14, 'F<tspan baseline-shift="sub" font-size="9">M,erf</tspan> required ' + f(r.FMerf / 1000, 1) + ' kN', 'warn'));
    const pMin = { mu: r.muGmin, F: r.MA / r.Kmin }, pMax = { mu: r.muGmax, F: r.MA / r.Kmax };
    o.push(`<circle cx="${X(pMin.mu)}" cy="${Yf(pMin.F)}" r="4" class="pt"/><circle cx="${X(pMax.mu)}" cy="${Yf(pMax.F)}" r="4" class="pt"/>`);
    // beside the point on the other side when it would cover the label of the required preload
    if (Math.abs(Yf(pMin.F) - Yf(r.FMerf)) < 16) o.push(lbl(X(pMin.mu) + 7, Yf(pMin.F) - 7, kn(pMin.F) + ' kN', 'bolt'));
    else o.push(`<text x="${X(pMin.mu) - 7}" y="${Yf(pMin.F) + 15}" class="ann halo bolt" text-anchor="end">${kn(pMin.F)} kN</text>`);
    o.push(lbl(X(pMax.mu) + 7, Yf(pMax.F) - 7, kn(pMax.F) + ' kN', 'bolt'));
    o.push(lbl(X(muB) - 190, Yf(pts[pts.length - 1].F) + 16, 'preload at M<tspan baseline-shift="sub" font-size="9">A</tspan> = ' + f(r.MA / 1000, 1) + ' N·m', 'bolt'));
    o.push('</svg>');
    return o.join('');
  }

  function torqueBar(r) {
    const t = r.torqueParts;
    const parts = [['Pitch (useful preload)', t.pitch, 's3'], ['Thread friction', t.thread, 's2'], ['Head friction', t.head, 's4']];
    return `<div class="tbar">${parts.map(p => `<div class="tseg ${p[2]}" style="flex:${p[1]}" title="${p[0]}: ${f(p[1] * 100, 0)} %"><span>${f(p[1] * 100, 0)} %</span></div>`).join('')}</div>
      <div class="tlegend">${parts.map(p => `<span><i class="${p[2]}"></i>${p[0]}</span>`).join('')}</div>`;
  }

  // ---------------- bolt pattern: plan view with the load on each bolt ----------------
  function patternView(r, inp) {
    const P = r.pat;
    if (!P) return '';
    const id = 'pv' + (++uid);
    const VW = 460, VH = 380, cx = 200, cy = 190, half = 150;
    const rect = inp.patType === 'rect', custom = P.custom;
    const fl = rect ? { w: +inp.patLx || 0, h: +inp.patLy || 0 } : custom ? {} : { d: +inp.patDf || 0 };
    const ext = Math.max(rect ? Math.max(fl.w, fl.h) / 2 : custom ? 0 : fl.d / 2, ...P.bolts.map(b => Math.hypot(b.x, b.y) + r.dW / 2), 1);
    const sc = half / ext;
    const X = x => cx + x * sc, Y = y => cy - y * sc;
    const out = [`<svg viewBox="0 0 ${VW} ${VH}" role="img" aria-label="Bolt pattern with the load on each bolt">${hatchDefs(id)}
      <defs><marker id="${id}-q" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0 1L10 5L0 9z" class="pat-shear-head"/></marker></defs>`];
    // flange outline
    if (rect && fl.w > 0 && fl.h > 0) out.push(`<rect x="${r1(X(-fl.w / 2))}" y="${r1(Y(fl.h / 2))}" width="${r1(fl.w * sc)}" height="${r1(fl.h * sc)}" rx="4" class="pat-flange"/>`);
    else if (!rect && !custom && fl.d > 0) out.push(`<circle cx="${cx}" cy="${cy}" r="${r1(fl.d / 2 * sc)}" class="pat-flange"/>`);
    if (custom && P.n >= 3) {
      // convex hull of the bolts (monotone chain) as a guide, centroid C and the user's origin
      const ps = P.bolts.map(b => [b.x, b.y]).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
      const cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
      const lo = [], hi = [];
      ps.forEach(p => { while (lo.length > 1 && cr(lo[lo.length - 2], lo[lo.length - 1], p) <= 0) lo.pop(); lo.push(p); });
      ps.slice().reverse().forEach(p => { while (hi.length > 1 && cr(hi[hi.length - 2], hi[hi.length - 1], p) <= 0) hi.pop(); hi.push(p); });
      const hull = lo.slice(0, -1).concat(hi.slice(0, -1));
      if (hull.length >= 3) out.push(`<polygon points="${hull.map(p => r1(X(p[0])) + ',' + r1(Y(p[1]))).join(' ')}" class="pat-flange" style="fill-opacity:.35"/>`);
    }
    if (custom) {
      out.push(`<path d="M${cx - 6},${cy} h12 M${cx},${cy - 6} v12" class="pat-axis" style="stroke-dasharray:none"/><text x="${cx + 7}" y="${cy + 14}" class="pat-axis-text">C</text>`);
      const ox = X(-P.cx0), oy = Y(-P.cy0);
      const onBolt = P.bolts.some(b => Math.hypot(X(b.x) - ox, Y(b.y) - oy) < Math.max(7, r.dW / 2 * sc) + 2);
      if (!onBolt && Math.hypot(P.cx0, P.cy0) > 1e-6 && ox > 0 && ox < VW && oy > 0 && oy < VH) out.push(`<circle cx="${r1(ox)}" cy="${r1(oy)}" r="3" class="pat-axis" style="stroke-dasharray:none"/><text x="${r1(ox + 6)}" y="${r1(oy - 5)}" class="pat-axis-text">0, 0</text>`);
    }
    if (!rect && !custom) out.push(`<circle cx="${cx}" cy="${cy}" r="${r1((+inp.patPCD || 0) / 2 * sc)}" class="guide" fill="none"/>`);
    // bending axis: neutral axis through the centroid, or the heel line at the flange edge
    if (P.Mb > 0) {
      let v = { x: -P.u.y, y: P.u.x };
      if (v.x < 0 || (v.x === 0 && v.y < 0)) v = { x: -v.x, y: -v.y };   // label at the right-hand end
      const L = ext * 1.05;
      const o = P.method === 'heel' ? { x: -P.c * P.u.x, y: -P.c * P.u.y } : { x: 0, y: 0 };
      out.push(`<line x1="${r1(X(o.x - L * v.x))}" y1="${r1(Y(o.y - L * v.y))}" x2="${r1(X(o.x + L * v.x))}" y2="${r1(Y(o.y + L * v.y))}" class="pat-axis"/>`);
      const lx = X(o.x + L * v.x), ly = Y(o.y + L * v.y);
      out.push(`<text x="${r1(lx + 4)}" y="${r1(v.y < -0.05 ? ly + 16 : ly - 4)}" class="pat-axis-text halo">${P.method === 'heel' ? 'heel line' : 'neutral axis'}</text>`);
    }
    // bolts
    const maxQ = Math.max(...P.bolts.map(b => b.FQ), 1e-9);
    const rb = Math.max(7, r.dW / 2 * sc);
    const rbOf = b => P.mixed ? Math.max(5, rb * root.BJ_CALC.findThread(b.size).d / r.g.d) : rb;
    P.bolts.forEach(b => {
      const rb = rbOf(b);
      const t = P.FAmax > 0 ? b.FAt / P.FAmax : 0;
      const crit = b === P.critA && P.FAmax > 0;
      out.push(`<circle cx="${r1(X(b.x))}" cy="${r1(Y(b.y))}" r="${r1(rb)}" class="pat-bolt${crit ? ' crit' : ''}" style="fill-opacity:${(0.08 + 0.8 * t).toFixed(2)}"/>`);
      out.push(`<text x="${r1(X(b.x))}" y="${r1(Y(b.y) + 4)}" class="pat-num">${b.i}</text>`);
      if (b.FQ > 0) {
        const len = 18 + 40 * b.FQ / maxQ, ux = b.qx / b.FQ, uy = b.qy / b.FQ;
        const x0 = X(b.x) + ux * rb, y0 = Y(b.y) - uy * rb;
        out.push(`<line x1="${r1(x0)}" y1="${r1(y0)}" x2="${r1(x0 + ux * len)}" y2="${r1(y0 - uy * len)}" class="pat-shear" marker-end="url(#${id}-q)"/>`);
      }
      let ang = Math.atan2(b.y, b.x);
      const lr = rb + 13;
      // keep the value clear of the shear arrow: turn it aside when both point the same way
      if (b.FQ > 0 && Math.hypot(b.x, b.y) > 0 && Math.cos(ang) * b.qx / b.FQ + Math.sin(ang) * b.qy / b.FQ > 0.7) ang += (b.x >= 0 ? -1 : 1) * Math.PI / 2;
      const tx = X(b.x) + (Math.hypot(b.x, b.y) > 0 ? Math.cos(ang) : 1) * lr, ty = Y(b.y) - (Math.hypot(b.x, b.y) > 0 ? Math.sin(ang) : 0) * lr;
      const anchor = Math.cos(ang) > 0.3 ? 'start' : Math.cos(ang) < -0.3 ? 'end' : 'middle';
      out.push(`<text x="${r1(tx)}" y="${r1(ty + 4)}" text-anchor="${anchor}" class="pat-val${crit ? ' crit' : ''}">${f(b.FA / 1000, 2)}</text>`);
    });
    // point of action of an off-centre axial load
    if (P.Fz && Math.hypot(P.xF, P.yF) > 1e-6) {
      const fx = X(P.xF), fy = Y(P.yF);
      out.push(`<circle cx="${r1(fx)}" cy="${r1(fy)}" r="6" class="force" style="fill:none"/><circle cx="${r1(fx)}" cy="${r1(fy)}" r="1.8" class="force-head"/><text x="${r1(fx + 9)}" y="${r1(fy + 4)}" class="force-text">F<tspan baseline-shift="sub" font-size="9">z</tspan></text>`);
    }
    // axes and legend
    out.push(`<line x1="24" y1="${VH - 24}" x2="58" y2="${VH - 24}" class="dim" marker-end="url(#${id}-arr)"/><text x="62" y="${VH - 20}" class="lbl">x</text>`);
    out.push(`<line x1="24" y1="${VH - 24}" x2="24" y2="${VH - 58}" class="dim" marker-end="url(#${id}-arr)"/><text x="20" y="${VH - 62}" class="lbl">y</text>`);
    out.push(`<text x="${VW - 6}" y="20" text-anchor="end" class="lbl">numbers: bolt tension F<tspan baseline-shift="sub" font-size="9">A</tspan> (kN)</text>`);
    out.push(`<text x="${VW - 6}" y="36" text-anchor="end" class="pat-axis-text">arrows: shear on each bolt</text>`);
    out.push('</svg>');
    return out.join('');
  }

  // ---------------- prying: half T-stub with web, flange, bolt and the forces T, B = T + Q, Q ----------------
  function pryView(r) {
    const p = r.pry;
    if (!p) return '';
    const id = 'pr' + (++uid);
    const VW = 460, VH = 276;
    const webT = Math.max(p.t * 0.8, 4);                       // drawn web thickness (not an input)
    const span = webT / 2 + p.b + p.a;
    const sc = Math.min(300 / span, 70 / p.t);
    const x0 = 70, yTop = 110;                                 // web centre line x, flange top y
    const X = mm => x0 + mm * sc;
    const yBot = yTop + p.t * sc;
    const xWeb = X(webT / 2), xBolt = X(webT / 2 + p.b), xEdge = X(webT / 2 + p.b + p.a);
    const dh = r.dh * sc, out = [`<svg viewBox="0 0 ${VW} ${VH}" role="img" aria-label="Prying of a T-stub flange">${hatchDefs(id)}`];
    // support below, flange, web
    out.push(`<rect x="${r1(X(-webT / 2) - 10)}" y="${r1(yBot)}" width="${r1(xEdge - X(-webT / 2) + 30)}" height="26" class="layer m-steel"/><rect x="${r1(X(-webT / 2) - 10)}" y="${r1(yBot)}" width="${r1(xEdge - X(-webT / 2) + 30)}" height="26" fill="url(#${id}-h45)" class="hatch-fill"/>`);
    out.push(`<path d="M${r1(X(-webT / 2))} ${r1(yTop - 70)} V${r1(yTop)} H${r1(xBolt - dh / 2)} V${r1(yBot)} H${r1(X(-webT / 2))} Z" class="layer m-aluminium"/>`);
    out.push(`<path d="M${r1(xBolt + dh / 2)} ${r1(yTop)} H${r1(xEdge)} V${r1(yBot)} H${r1(xBolt + dh / 2)} Z" class="layer m-aluminium"/>`);
    out.push(`<rect x="${r1(X(-webT / 2))}" y="${r1(yTop - 70)}" width="${r1(webT * sc)}" height="70" class="layer m-aluminium"/>`);
    // bolt
    const bw = r.g.d * sc, hk = r.cut ? 0 : Math.max(6, r.g.d * 0.7 * sc);
    out.push(`<rect x="${r1(xBolt - bw / 2)}" y="${r1(yTop - hk)}" width="${r1(bw)}" height="${r1(yBot - yTop + hk + 22)}" class="bolt"/>`);
    out.push(headShape(r.headType, xBolt, yTop, bw * 1.7, hk, bw));
    // forces
    const arr = (x, y1, y2, cls, label, anchor) => `<line x1="${r1(x)}" y1="${r1(y1)}" x2="${r1(x)}" y2="${r1(y2)}" class="force${cls}" marker-end="url(#${id}-arrF)"/><text x="${r1(x + (anchor === 'end' ? -6 : 6))}" y="${r1((y1 + y2) / 2)}" text-anchor="${anchor || 'start'}" class="force-text">${label}</text>`;
    out.push(arr(x0, yTop - 72, yTop - 106, '', 'T = ' + f(p.T / 1000, 2) + ' kN'));
    out.push(arr(xBolt, yTop - hk - 4, yTop - hk - 44, '', 'B = T + Q = ' + f((p.T + p.Q) / 1000, 2) + ' kN'));
    if (p.Q > 0) out.push(arr(xEdge - 3, yBot + 44, yBot + 4, '', 'Q = ' + f(p.Q / 1000, 2) + ' kN', 'end'));
    // dimensions
    out.push(dimH(yBot + 62, xWeb, xBolt, 'b = ' + f(p.b, 1), id, false));
    out.push(dimH(yBot + 62, xBolt, xEdge, 'a = ' + f(p.aEff, 1) + (p.a > p.aEff ? ' (limited)' : ''), id, false));
    out.push(dimV(xEdge + 22, yTop, yBot, 't = ' + f(p.t, 1), id, 'right'));
    out.push(`<text x="${VW - 6}" y="18" text-anchor="end" class="lbl">per bolt, flange width w = ${f(p.w, 1)} mm</text>`);
    out.push('</svg>');
    return out.join('');
  }

  // ---------------- eccentric case: side view of the interface with bolt, load line and opening point ----------------
  function eccView(r) {
    const e = r.ecc;
    if (!e) return '';
    const id = 'ec' + (++uid);
    const VW = 460, d = r.g.d;
    // x in mm from the axis of the symmetric body; the interface runs from V (u − c_T) to U (u)
    const xV = e.u - e.cT, xU = e.u;
    const eo = e.open && e.open.atMin, aEff = e.open && isFinite(e.open.aEff) ? e.open.aEff : e.a;
    const lo = Math.min(xV, e.a, e.ssym - d), hi = Math.max(xU, e.a, e.ssym + d);
    const sc = 330 / Math.max(hi - lo, 1);
    const X = mm => 65 + (mm - lo) * sc;
    const cx = X(0);
    const yTop = 104, h = Math.min(64, Math.max(30, r.lK * sc * 0.5)), yI = yTop + h, hL = 38, yBot = yI + hL;
    const out = [`<svg viewBox="0 0 ${VW} VHX" role="img" aria-label="Eccentric clamping and loading">${hatchDefs(id)}`];
    const opened = eo && eo.open;
    // parts: upper part (tilted a little when opened), lower part hatched
    const gapW = opened ? Math.min(10, 4 + 6 * (1 - eo.x / e.cT)) : 0;          // exaggerated gap at U
    const xC = opened ? X(xV + eo.x) : X(xU);
    const up = opened
      ? `<path d="M${r1(X(xV))},${r1(yTop)} L${r1(X(xU))},${r1(yTop - gapW)} L${r1(X(xU))},${r1(yI - gapW)} L${r1(xC)},${r1(yI)} L${r1(X(xV))},${r1(yI)} Z" class="layer m-steel"/>`
      : `<rect x="${r1(X(xV))}" y="${yTop}" width="${r1(e.cT * sc)}" height="${r1(h)}" class="layer m-steel"/>`;
    out.push(up);
    out.push(`<rect x="${r1(X(xV))}" y="${r1(yI)}" width="${r1(e.cT * sc)}" height="${hL}" class="layer m-aluminium"/><rect x="${r1(X(xV))}" y="${r1(yI)}" width="${r1(e.cT * sc)}" height="${hL}" fill="url(#${id}-h45)" class="hatch-fill"/>`);
    if (opened) out.push(`<path d="M${r1(xC)},${r1(yI)} L${r1(X(xU))},${r1(yI - gapW)} L${r1(X(xU))},${r1(yI)} Z" fill="var(--err)" fill-opacity=".25" stroke="var(--err)" stroke-width="1"/>`);
    // bolt with head and nut (or screwed into the lower part)
    const xb = X(e.ssym), bw = Math.max(6, d * sc), hk = Math.max(6, 0.6 * d * sc), hw = bw * 1.7;
    const nutJ = r.esv ? false : true;
    out.push(`<rect x="${r1(xb - bw / 2)}" y="${r1(yTop)}" width="${r1(bw)}" height="${r1(h + hL * (nutJ ? 1 : 0.7))}" class="bolt"/>`);
    out.push(headShape(r.headType, xb, yTop, hw, hk, bw));
    if (nutJ) out.push(`<rect x="${r1(xb - hw / 2)}" y="${r1(yBot)}" width="${r1(hw)}" height="${r1(hk)}" class="bolt"/>`);
    // axis of the symmetric body
    const hTop = r.cut ? 0 : hk, yAx = yTop - hTop - 26;
    out.push(`<line x1="${r1(cx)}" y1="${yAx}" x2="${r1(cx)}" y2="${yBot + 20}" class="pat-axis"/>`);
    // load line with F_A pulling the parts apart (up on the upper part, down on the lower part)
    const xa = X(e.a), overHead = Math.abs(xa - xb) < hw / 2 + 3;
    const yAu = (overHead ? yTop - hTop : yTop - (opened && e.a > xV ? gapW * (e.a - xV) / e.cT : 0)) - 2;
    const yAd = yBot + (overHead && nutJ ? hk : 0) + 2;
    out.push(`<line x1="${r1(xa)}" y1="${r1(yAu)}" x2="${r1(xa)}" y2="${r1(yAd)}" stroke="var(--hot)" stroke-width="1" stroke-dasharray="8 3 2 3" stroke-opacity=".8"/>`);
    out.push(`<line x1="${r1(xa)}" y1="${r1(yAu)}" x2="${r1(xa)}" y2="${r1(yAu - 34)}" class="force" marker-end="url(#${id}-arrF)"/><text x="${r1(xa + 6)}" y="${r1(yAu - 20)}" class="force-text">F<tspan baseline-shift="sub" font-size="9">A</tspan></text>`);
    out.push(`<line x1="${r1(xa)}" y1="${r1(yAd)}" x2="${r1(xa)}" y2="${r1(yAd + 26)}" class="force" marker-end="url(#${id}-arrF)"/><text x="${r1(xa + 6)}" y="${r1(yAd + 20)}" class="force-text">F<tspan baseline-shift="sub" font-size="9">A</tspan></text>`);
    // bending moment M_B (opening sense, towards U)
    if (e.MB) {
      const mx = X(xU) + 16, my = yTop + h / 2, R = 13, s = e.MB > 0 ? 1 : -1;
      out.push(`<path d="M${r1(mx - 4)},${r1(my + s * R)} A${R},${R} 0 1 ${s > 0 ? 0 : 1} ${r1(mx - 4)},${r1(my - s * R)}" fill="none" class="force" marker-end="url(#${id}-arrF)"/><text x="${r1(mx + R + 2)}" y="${r1(my + 4)}" class="force-text">M<tspan baseline-shift="sub" font-size="9">B</tspan></text>`);
    }
    // edges U (opens first) and V (tipping edge)
    out.push(`<circle cx="${r1(X(xU))}" cy="${r1(yI)}" r="3.5" class="pat-bolt crit" style="fill-opacity:.15"/><text x="${r1(X(xU) + 6)}" y="${r1(yI + 14)}" class="lbl">U</text>`);
    out.push(`<circle cx="${r1(X(xV))}" cy="${r1(yI)}" r="3" fill="var(--text-2)"/><text x="${r1(X(xV) - 6)}" y="${r1(yI + 14)}" text-anchor="end" class="lbl">V</text>`);
    // dimensions from the axis, one row each, with extension lines
    let y = yBot + (nutJ ? hk : 0) + 44;
    const dims = [];
    const dimRow = (x, from, label) => {
      if (Math.abs(x - cx) < 1) return;
      const x1 = Math.min(cx, x), x2 = Math.max(cx, x), wide = x2 - x1 > 70;
      dims.push(`<line x1="${r1(x)}" y1="${r1(from)}" x2="${r1(x)}" y2="${r1(y + 4)}" class="ext"/>`);
      dims.push(`<line x1="${r1(x1)}" y1="${y}" x2="${r1(x2)}" y2="${y}" class="dim" marker-start="url(#${id}-arr)" marker-end="url(#${id}-arr)"/>`);
      dims.push(wide ? `<text x="${r1((x1 + x2) / 2)}" y="${y - 5}" text-anchor="middle" class="dim-text">${label}</text>`
        : `<text x="${r1(x2 + 6)}" y="${y + 4}" class="dim-text">${label}</text>`);
      y += 24;
    };
    dimRow(xb, yBot + (nutJ ? hk : 0) + 2, 's<tspan baseline-shift="sub" font-size="9">sym</tspan> = ' + f(e.ssym, 1));
    dimRow(xa, yAd + 28, 'a = ' + f(e.a, 1));
    dimRow(X(xU), yBot + 2, 'u = ' + f(e.u, 1));
    // c_T from V to U
    dims.push(`<line x1="${r1(X(xV))}" y1="${yBot + 2}" x2="${r1(X(xV))}" y2="${y + 4}" class="ext"/><line x1="${r1(X(xU))}" y1="${y - 20}" x2="${r1(X(xU))}" y2="${y + 4}" class="ext"/>`);
    dims.push(`<line x1="${r1(X(xV))}" y1="${y}" x2="${r1(X(xU))}" y2="${y}" class="dim" marker-start="url(#${id}-arr)" marker-end="url(#${id}-arr)"/><text x="${r1((X(xV) + X(xU)) / 2)}" y="${y - 8}" text-anchor="middle" class="dim-text">c<tspan baseline-shift="sub" font-size="9">T</tspan> = ${f(e.cT, 0)} (b<tspan baseline-shift="sub" font-size="9">T</tspan> = ${f(e.bT, 0)})</text>`);
    // extension lines from the axis
    dims.unshift(`<line x1="${r1(cx)}" y1="${yBot + 20}" x2="${r1(cx)}" y2="${y - 20}" class="ext"/>`);
    out.push(dims.join(''));
    const axR = e.a < 0;   // label on the side away from the load arrow
    out.push(`<text x="${r1(cx + (axR ? 5 : -5))}" y="${yAx + 4}" text-anchor="${axR ? 'start' : 'end'}" class="pat-axis-text">axis of the symmetric body</text>`);
    const VH = y + (opened ? 42 : 26);
    out.push(`<text x="6" y="${y + 20}" class="lbl">distances from the axis, + towards U (the edge that opens first)</text>`);
    if (opened) out.push(`<text x="6" y="${y + 36}" class="lbl" style="fill:var(--err)">opened at F<tspan baseline-shift="sub" font-size="9">A,max</tspan>: contact ${f(eo.x, 0)} of ${f(e.cT, 0)} mm from V, gap at U (exaggerated)</text>`);
    out.push('</svg>');
    return out.join('').replace('VHX', VH);
  }

  // ---------------- opened eccentric joint: bolt force against the axial load ----------------
  function eccCurve(r) {
    const e = r.ecc, eo = e && e.open;
    if (!eo || !eo.curve) return '';
    const VW = 460, VH = 268, x0 = 52, x1 = 440, y0 = 210, y1 = 20;
    const FV = r.FVmin, top = eo.top;
    const fsMax = Math.max(...eo.curve.map(p => p.FS), FV + e.PhiEn * top) * 1.05;
    const X = F => x0 + F / top * (x1 - x0), Y = F => y0 - F / fsMax * (y0 - y1);
    const out = [`<svg viewBox="0 0 ${VW} ${VH}" role="img" aria-label="Bolt force against axial load, opened joint">`];
    out.push(`<line x1="${x0}" y1="${y0}" x2="${x1}" y2="${y0}" class="pat-axis" style="stroke-dasharray:none"/><line x1="${x0}" y1="${y0}" x2="${x0}" y2="${y1}" class="pat-axis" style="stroke-dasharray:none"/>`);
    // lever law (rigid tipping about the far edge) and the linear VDI line
    const FL = Math.min(top, fsMax / eo.lever);
    out.push(`<line x1="${X(0)}" y1="${Y(0)}" x2="${r1(X(FL))}" y2="${r1(Y(eo.lever * FL))}" stroke="currentColor" stroke-opacity=".55" stroke-dasharray="1.5 3.5" stroke-width="1.6"/>`);
    out.push(`<line x1="${X(0)}" y1="${r1(Y(FV))}" x2="${X(top)}" y2="${r1(Y(FV + e.PhiEn * top))}" stroke="currentColor" stroke-opacity=".45" stroke-dasharray="6 4"/>`);
    out.push(`<polyline points="${eo.curve.map(p => r1(X(p.FA)) + ',' + r1(Y(p.FS))).join(' ')}" fill="none" stroke="var(--accent)" stroke-width="2.5"/>`);
    // opening limit and F_A,max
    const xa = X(eo.FabMin);
    out.push(`<line x1="${r1(xa)}" y1="${y0}" x2="${r1(xa)}" y2="${y1}" class="pat-axis"/><text x="${r1(xa - 4)}" y="${y1 + 10}" text-anchor="end" class="lbl">opens at ${f(eo.FabMin / 1000, 1)} kN</text>`);
    const xm = X(r.FAmax), ym = Y(eo.atMin.FS), lab = `${f(eo.atMin.FS / 1000, 1)} kN at F<tspan baseline-shift="sub" font-size="9">A,max</tspan>`;
    out.push(`<circle cx="${r1(xm)}" cy="${r1(ym)}" r="4.5" class="pat-bolt crit"/>`);
    const lx = Math.min(x1, Math.max(xm, xa + 100));
    out.push(`<text x="${r1(lx)}" y="${y1 + 10}" text-anchor="end" class="lbl">${lab}</text>`);
    if (ym > y1 + 24) out.push(`<line x1="${r1(xm)}" y1="${y1 + 15}" x2="${r1(xm)}" y2="${r1(ym - 6)}" stroke="currentColor" stroke-opacity=".4"/>`);
    out.push(`<text x="${x1}" y="${y0 + 16}" text-anchor="end" class="lbl">axial load F<tspan baseline-shift="sub" font-size="9">A</tspan> up to ${f(top / 1000, 1)} kN</text>`);
    out.push(`<text x="${x0 - 6}" y="${y1 + 4}" text-anchor="end" class="lbl">${f(fsMax / 1000, 0)}</text><text x="${x0 - 6}" y="${y0}" text-anchor="end" class="lbl">0</text>`);
    out.push(`<text x="${x0}" y="${VH - 20}" class="lbl">bolt force F<tspan baseline-shift="sub" font-size="9">S</tspan> (kN) at F<tspan baseline-shift="sub" font-size="9">V,min</tspan></text>`);
    out.push(`<text x="${x0}" y="${VH - 4}" class="lbl">solid = opened joint · dashed = closed (linear) · dotted = lever law</text>`);
    out.push('</svg>');
    return out.join('');
  }

  // ---------------- flexible flange: deflection line and bolt column loads (flexible vs rigid) ----------------
  function flexView(r) {
    const P = r.pat, FX = P && P.flex;
    if (!FX) return '';
    const id = 'fx' + (++uid);
    const VW = 460, VH = 330, x0 = 40, x1 = 420;
    const X = x => x0 + (x + FX.half) / (2 * FX.half) * (x1 - x0);
    const yB = 80;                                           // undeformed flange line
    const wMax = Math.max(1e-12, ...FX.line.map(p => Math.abs(p.w)));
    const ws = 34 / wMax;                                    // exaggerated deflection
    const out = [`<svg viewBox="0 0 ${VW} ${VH}" role="img" aria-label="Flexible flange deflection and bolt loads">${hatchDefs(id)}`];
    out.push(`<line x1="${x0}" y1="${yB}" x2="${x1}" y2="${yB}" class="pat-axis"/>`);
    out.push(`<polyline points="${FX.line.map(p => r1(X(p.x)) + ',' + r1(yB - p.w * ws)).join(' ')}" fill="none" stroke="var(--accent)" stroke-width="2.5"/>`);
    out.push(`<text x="${x0}" y="16" class="lbl">flange deflection (exaggerated) with one spring per bolt column</text>`);
    FX.cols.forEach(c => {
      const x = X(c.x), y = yB - c.w * ws;
      out.push(`<path d="M${r1(x)},${r1(y)} l0,4 l-5,3 l10,4 l-10,4 l10,4 l-5,3 l0,4" fill="none" class="pat-axis" style="stroke-dasharray:none"/>`);
    });
    const xa = X(P.xF), ya = yB - FX.line.reduce((a, p) => Math.abs(p.x - P.xF) < Math.abs(a.x - P.xF) ? p : a, FX.line[0]).w * ws;
    if (P.Fz) out.push(`<line x1="${r1(xa)}" y1="${r1(ya - 4)}" x2="${r1(xa)}" y2="${r1(ya - 40)}" class="force" marker-end="url(#${id}-arrF)"/><text x="${r1(xa + 6)}" y="${r1(ya - 26)}" class="force-text">F<tspan baseline-shift="sub" font-size="9">z</tspan></text>`);
    // bar chart: column loads, flexible (filled) vs rigid (outline)
    const yBase = 210, hMax = 80;
    const rig = FX.cols.map(c => c.idx.reduce((s, i) => s + P.bolts[i].FArigid, 0));
    const vals = FX.cols.map(c => c.R);
    const vMax = Math.max(1e-9, ...vals.map(Math.abs), ...rig.map(Math.abs));
    const bw = Math.min(26, (x1 - x0) / FX.cols.length / 3);
    out.push(`<line x1="${x0}" y1="${yBase}" x2="${x1}" y2="${yBase}" class="pat-axis" style="stroke-dasharray:none"/>`);
    FX.cols.forEach((c, j) => {
      const x = X(c.x), hf = vals[j] / vMax * hMax, hr = rig[j] / vMax * hMax;
      out.push(`<rect x="${r1(x - bw)}" y="${r1(Math.min(yBase, yBase - hf))}" width="${r1(bw)}" height="${r1(Math.abs(hf))}" fill="var(--accent)"/>`);
      out.push(`<rect x="${r1(x)}" y="${r1(Math.min(yBase, yBase - hr))}" width="${r1(bw)}" height="${r1(Math.abs(hr))}" fill="none" stroke="currentColor" stroke-opacity=".6"/>`);
      const below = Math.max(0, -hf, -hr);
      out.push(`<text x="${r1(x)}" y="${r1(yBase + below + 14)}" text-anchor="middle" class="lbl">${f(vals[j] / 1000, 2)}</text>`);
    });
    out.push(`<text x="${x0}" y="${VH - 6}" class="lbl">kN per bolt column: filled = flexible flange, outline = rigid model</text>`);
    out.push('</svg>');
    return out.join('');
  }

  // plate flange: top view with the deflection map, the hub and the bolt loads (and the base plate beside it)
  function plateView(r) {
    const P = r.pat, PL = P && P.plate;
    if (!PL) return '';
    const two = !!PL.base;
    const Lx = PL.xs[PL.nx] - PL.xs[0], Ly = PL.ys[PL.ny] - PL.ys[0];
    const VW = 460, panW = two ? 205 : 330, panH = 250;
    const sc = Math.min(panW / Lx, panH / Ly);
    const VH = Ly * sc + 84;
    const out = [`<svg viewBox="0 0 ${VW} ${r1(VH)}" role="img" aria-label="Plate flange deflection and bolt loads">`];
    const all = PL.wN.concat(two ? PL.wB : []).filter(v => v != null);
    const wM = Math.max(1e-15, ...all.map(Math.abs));
    const panel = (ox, w, title) => {
      const X = x => ox + (x - PL.x0) * sc, Y = y => 30 + (PL.y0 + Ly - y) * sc;
      out.push(`<text x="${r1(ox)}" y="16" class="lbl">${title}</text>`);
      for (let j = 0; j < PL.ny; j++) for (let i = 0; i < PL.nx; i++) {
        if (!PL.act[j * PL.nx + i]) continue;
        const q = [j * (PL.nx + 1) + i, j * (PL.nx + 1) + i + 1, (j + 1) * (PL.nx + 1) + i + 1, (j + 1) * (PL.nx + 1) + i];
        const v = q.reduce((s, k) => s + (w[k] || 0), 0) / 4, a = Math.min(1, Math.abs(v) / wM);
        out.push(`<rect x="${r1(X(PL.xs[i]))}" y="${r1(Y(PL.ys[j + 1]))}" width="${r1((PL.xs[i + 1] - PL.xs[i]) * sc + (i < PL.nx - 1 ? 0.8 : 0))}" height="${r1((PL.ys[j + 1] - PL.ys[j]) * sc + (j > 0 ? 0.8 : 0))}" shape-rendering="crispEdges" style="fill:color-mix(in srgb, ${v >= 0 ? 'var(--accent)' : 'var(--text-3)'} ${(6 + 80 * a).toFixed(0)}%, var(--surface))"/>`);
      }
      const o = PL.outline;
      out.push(o.type === 'disc' ? `<circle cx="${r1(X(o.x0))}" cy="${r1(Y(o.y0))}" r="${r1(o.R * sc)}" fill="none" stroke="currentColor" stroke-opacity=".7"/>`
        : `<rect x="${r1(X(o.x0 - o.hx))}" y="${r1(Y(o.y0 + o.hy))}" width="${r1(2 * o.hx * sc)}" height="${r1(2 * o.hy * sc)}" fill="none" stroke="currentColor" stroke-opacity=".7"/>`);
      return { X, Y };
    };
    const A = panel(10, PL.wN, 'flange: lift w (darker = more)');
    const h = PL.hub;
    out.push(h.type === 'disc' ? `<circle cx="${r1(A.X(h.x0))}" cy="${r1(A.Y(h.y0))}" r="${r1(h.R * sc)}" fill="none" stroke="currentColor" stroke-dasharray="4 3"/>`
      : `<rect x="${r1(A.X(h.x0 - h.hx))}" y="${r1(A.Y(h.y0 + h.hy))}" width="${r1(2 * h.hx * sc)}" height="${r1(2 * h.hy * sc)}" fill="none" stroke="currentColor" stroke-dasharray="4 3"/>`);
    out.push(`<text x="${r1(A.X(h.x0))}" y="${r1(A.Y(h.y0) + 4)}" text-anchor="middle" class="force-text">F<tspan baseline-shift="sub" font-size="9">z</tspan></text>`);
    const B = two ? panel(10 + panW + 30, PL.wB, 'base plate: deflection w') : null;
    P.bolts.forEach((b, i) => {
      const crit = P.critA && P.critA.i === b.i;
      [A, B].filter(Boolean).forEach((T, k) => {
        out.push(`<circle cx="${r1(T.X(b.x))}" cy="${r1(T.Y(b.y))}" r="4" fill="var(--bg, #fff)" stroke="${crit ? 'var(--error, #c0392b)' : 'currentColor'}" stroke-width="${crit ? 2 : 1}"/>`);
        if (!k) out.push(`<text x="${r1(T.X(b.x))}" y="${r1(T.Y(b.y) - 7)}" text-anchor="middle" class="lbl">${f(b.FA / 1000, 2)}</text>`);
      });
    });
    out.push(`<text x="10" y="${r1(VH - 24)}" class="lbl">bolt loads F<tspan baseline-shift="sub" font-size="9">A</tspan> in kN, red ring = most loaded bolt</text>`);
    out.push(`<text x="10" y="${r1(VH - 8)}" class="lbl">blue = lifts, grey = moves down; dashed = hub / web with F<tspan baseline-shift="sub" font-size="9">z</tspan></text>`);
    out.push('</svg>');
    return out.join('');
  }

  function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;'); }

  root.BJ_DRAW = { hatchDefs, headShape, niceStep, tickText, loadState, loadSketch, loadGraph, thumb, jointSection, jointDiagram, threadDetail, frictionChart, torqueBar, patternView, pryView, eccView, eccCurve, flexView, plateView };
})(window);
