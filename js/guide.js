/* Bolted Joint Calculator: plain-language explanations of the checks and the example gallery texts. */
(function (root) {
  'use strict';
  // key: [short name used in the summary, what the check means, what helps when it fails]
  const CHECKS = {
    R5: ['tightening stress', 'How much of the bolt\'s yield strength is used while tightening, from tension and twisting together. 90 % is the usual target: it gets the most clamping out of the bolt and still leaves a margin.', 'Lower the torque, or use a stronger property class or a bigger thread.'],
    R2: ['minimum preload', 'A torque wrench never gives the same preload twice, because friction varies. The lowest preload you can get must still cover the clamping the joint needs, plus the part the load takes away and the loss from settling.', 'Use a bigger or stronger bolt, a more accurate tightening method (lower α<sub>A</sub>), a longer clamp length or more bolts.'],
    R10: ['clamping left under load', 'The clamping force that still presses the parts together at full load. If it reaches zero, a gap opens: the bolt then takes the whole load, and the joint can leak, rattle and fail by fatigue.', 'Raise the preload or lower the load per bolt.'],
    R10e: ['one-sided opening', 'With an off-centre bolt or load, one edge of the joint lifts first. This check compares the clamping left with the force needed to keep that edge closed.', 'Raise the preload, move the bolt closer to the load or widen the contact face.'],
    R12: ['slipping', 'Sideways load should be carried by friction between the clamped parts, not by the bolt shank. This is the margin before the parts slide.', 'Raise the preload, roughen or coat the interface for more friction, add bolts, or carry the shear with dowel pins.'],
    Shear: ['bolt shear', 'If friction does not hold, the parts slide until they hit the bolt, and the load tries to cut it. This is the margin before it shears off, with the axial load included.', 'Use a bigger or stronger bolt, more bolts, or a plain shank that reaches through the interface.'],
    Head: ['countersunk head strength', 'The socket leaves little material in a countersunk head, so the head breaks before the thread does. ISO 10642 only asks for 80 % of the normal breaking load.', 'Lower the yield utilisation (0.8 is a common choice), use a bigger or stronger screw, or choose a socket head in a counterbore.'],
    Bearing: ['hole bearing', 'If the parts slide, the bolt presses on the edge of the hole. Thin or soft parts can stretch or tear there. This is the margin for the weakest part.', 'Use a thicker or stronger part, keep the hole further from the edge, or use a bigger bolt.'],
    R8: ['bolt stress in service', 'The stress in the bolt with the preload and the working load together, compared with its yield strength. The preload uses most of it, so a value just above 1 is normal and acceptable.', 'Lower the tightening target or the load, or use a stronger bolt.'],
    R9: ['fatigue', 'Only the part of the load that goes up and down in the bolt causes fatigue. It is usually small, because the clamped parts take most of the change. Steel strength hardly helps here: a 12.9 bolt has about the same limit as an 8.8.', 'Make the bolt springier (longer, or with a reduced shank), keep the preload high, or use threads rolled after heat treatment.'],
    R7: ['surface pressure', 'The pressure under the head, nut or washer. If it is too high the surface creeps under the head and the preload fades away over time.', 'Use a larger or harder washer, a flange-head bolt or less preload.'],
    R13: ['thread stripping', 'If something has to break, it should be the bolt: a broken bolt is noticed at once, a stripped thread often is not. The threads should therefore be stronger than the bolt.', 'Lengthen the thread engagement, or use a wire thread insert or solid insert in soft materials.'],
    Pattern: ['flange bending', 'The flange between the bolts bends under the load. This compares its bending stress with the yield strength.', 'Use a thicker flange, move the bolts closer to the load or add ribs.'],
    Pry: ['flange bending from prying', 'A thin flange bends and presses on its outer edge like a crowbar, which adds load to the bolt. This is the bending stress in that flange.', 'Use a thicker flange or move the bolt closer to the web.'],
    'T-stub': ['T-stub resistance', 'The ultimate strength of the flange and bolt together, with the design load factor included.', 'Use a thicker flange, move the bolt closer to the web, or use a stronger bolt.'],
  };
  const checkInfo = c => CHECKS[c.id === 'R10' && /eccentric/.test(c.label) ? 'R10e' : c.id] || null;

  const GROUPS = [
    ['Start here', ['flange', 'al-tapped', 'fatigue', 'slip']],
    ['Threads in soft materials', ['al-helicoil', 'diecast-insert', 'm4-alu', 'm3-helicoil', 'maker-pom']],
    ['Sheet metal, stainless and heat', ['m4-sheet', 'stainless', 'thermal']],
    ['Electronics and enclosures', ['m3-pcb-standoff', 'm3-pcb-housing', 'def-m25-cover', 'def-m3-bracket', 'def-m4-lru', 'def-m4-sleeve']],
    ['Bolt patterns', ['pat-flange', 'pat-bracket', 'pat-custom', 'pat-mixed', 'pat-classes', 'pat-joints', 'pat-stacks', 'pat-strip', 'pat-plate-base']],
    ['Off-centre loads and prying', ['ecc-bracket', 'ecc-open', 'pry-angle', 'pry-tstub']],
  ];
  const LOOK = {
    flange: 'The classic case. Watch how little of the load reaches the bolt, then choose “Try it yourself” and pull on the joint.',
    'al-tapped': 'A 12.9 screw in soft aluminium: compare the thread stripping check with the bolt breaking load.',
    fatigue: 'The load swings between 2 and 18 kN, yet the fatigue check passes easily. The load factor Φ shows why.',
    slip: 'No pull at all, only sideways load. Friction carries it, so preload is everything.',
    'al-helicoil': 'A wire insert uses the wider outer thread in the aluminium, so the parent thread holds more.',
    'diecast-insert': 'A solid steel insert spreads the load in weak die-cast metal.',
    'm4-alu': 'A stainless screw in aluminium. Note the galling advice and the share of preload lost to settling.',
    'm3-helicoil': 'Magnesium is soft: even a long 3d insert is just too short to outlast the strongest possible 12.9 screw.',
    'maker-pom': 'In plastic the outer thread strips before the bolt breaks, and creep lowers the preload over time.',
    'm4-sheet': 'Two thin sheets make a very short, stiff bolt. See how much preload settling takes away.',
    stainless: 'Stainless on stainless needs paste. Try a dry surface and watch the friction range.',
    thermal: 'Aluminium expands more than steel, so heating raises the bolt force. Try a cold case with −50 K.',
    'm3-pcb-standoff': 'The board limits the torque, not the screw. Help has a full section on circuit boards.',
    'm3-pcb-housing': 'The same soft board with a 50 K temperature rise and a stainless screw.',
    'def-m25-cover': 'With such a short clamp length, settling removes nearly all of the lowest preload.',
    'def-m3-bracket': 'No washer means one contact face fewer to settle. Add one and compare the preload loss.',
    'def-m4-lru': 'Cooling by 55 K shrinks the aluminium more than the screw, which lowers the preload.',
    'def-m4-sleeve': 'A spacer sleeve makes the screw longer and springier, so the clamp ratio rises above 3.',
    'pat-flange': 'Bending loads the bolts on one side of the circle. The most loaded bolt has the red ring.',
    'pat-bracket': 'A load hanging off a bracket pulls on the upper bolts and shears all four.',
    'pat-custom': 'Enter any bolt positions as a list. The load is off-centre, so it also twists the pattern.',
    'pat-mixed': 'Stiffer bolts attract more load: compare the M10 and M6 bolts in the table.',
    'pat-classes': 'Only the loaded row uses 12.9 bolts. Each class is checked under its own highest load.',
    'pat-joints': 'Bolts with nuts and screws in tapped holes share one load according to their stiffness.',
    'pat-stacks': 'The longer bolts through the boss are springier and take less of the load.',
    'pat-strip': 'The flange bends, so the bolts next to the load carry much more than the far ones.',
    'pat-plate-base': 'Flange and base both bend. The colour map shows where, and which bolt suffers.',
    'ecc-bracket': 'Bolt and load are both off-centre: one edge would lift first. See the opening check.',
    'ecc-open': 'A rare overload opens the joint. The curve shows the bolt force rising faster afterwards.',
    'pry-angle': 'The thin leg levers on its edge and adds load to the bolt. Try a thicker leg.',
    'pry-tstub': 'The same hanger checked to EN 1993-1-8 and AISC, with the failure mode that governs.',
  };
  // the "Watch it" scene that shows the point of each example
  const SCENE = {
    flange: 'cycle', 'al-tapped': 'tighten', fatigue: 'cycle', slip: 'slide', 'al-helicoil': 'tighten', 'diecast-insert': 'open',
    'm4-alu': 'tighten', 'm3-helicoil': 'cycle', 'maker-pom': 'tighten', 'm4-sheet': 'tighten', stainless: 'slide', thermal: 'heat',
    'm3-pcb-standoff': 'tighten', 'm3-pcb-housing': 'heat', 'def-m25-cover': 'tighten', 'def-m3-bracket': 'tighten', 'def-m4-lru': 'heat', 'def-m4-sleeve': 'heat',
    'pat-flange': 'pattern', 'pat-bracket': 'pattern', 'pat-custom': 'pattern', 'pat-mixed': 'pattern', 'pat-classes': 'pattern', 'pat-joints': 'pattern', 'pat-stacks': 'pattern', 'pat-strip': 'pattern', 'pat-plate-base': 'pattern',
    'ecc-bracket': 'ecc', 'ecc-open': 'ecc', 'pry-angle': 'pry', 'pry-tstub': 'pry',
  };
  root.BJ_GUIDE = { CHECKS, checkInfo, GROUPS, LOOK, SCENE };
})(window);
