# Bolted Joint Calculator

**Live:** https://tools.ehcrea.com/bolted-joint-calculator/

**Status:** v0.5. The calculation core and visuals work; inch units and more joint types are still to come (see the roadmap).

A browser-based tool for engineers, makers, designers and students to **size and check bolted joints**. Pick the joint type, the bolt, the stack of clamped parts, the friction and the tightening method, and the loads. It returns the **tightening torque** and runs the checks of the **VDI 2230 Part 1** method, showing every formula with your numbers.

## What it calculates

- **Preload and tightening torque**: permissible assembly preload at a chosen yield utilisation ν (VDI 2230 R5), or the preload from a given torque. The scatter from the friction range and the tightening factor α<sub>A</sub> gives F<sub>M,min</sub> and F<sub>M,max</sub>. The torque is split into pitch, thread friction and head friction
- **Resilience of the bolt** (head, shank, free thread, engaged thread, nut or tapped thread zones) and of the **clamped parts** with the deformation cone and sleeve model, including stacks of different materials and washers
- **Load factor** Φ<sub>K</sub>, Φ<sub>n</sub> with the load introduction factor n, and the **joint diagram**
- **Preload losses** from **embedding** (VDI 2230 table 5 by roughness, axial or transverse load) and from **temperature** (different expansion of bolt and parts)
- **Required clamp load** for friction grip against transverse loads (slip safety S<sub>G</sub>) and for sealing or other needs; **residual clamp load** and joint opening
- **Working stress** (tension + residual torsion) and the yield safety S<sub>F</sub>
- **Bolt shear and hole bearing** in case the parts slip (VDI 2230 R12, EN 1993-1-8 table 3.4), with axial load, shear plane in thread or shank, and edge distance
- **Fatigue**: alternating stress against the thread endurance limit, rolled before or after heat treatment, for endless life or a limited number of load cycles (10⁴ to 2·10⁶)
- **Surface pressure** under the head, nut and washers against the limiting pressure p<sub>G</sub> of each material
- **Thread stripping and engagement length** for a nut, a tapped hole, a **Heli-Coil** (wire thread insert, STI hole) or a **solid threaded insert**: strength of each thread against the bolt breaking load and the engagement length needed for the bolt to break first
- **Studs, necked-down and hollow bolts**: stresses, breaking load and fatigue use the weakest section A<sub>0</sub>; a stud has a tightened nut in place of the head
- **Countersunk heads**: friction on the 90° cone, clamp length from the middle of the bearing face, and a head check at 80 % of the thread's strength (ISO 10642)
- **Bolt length** from clamp length and engagement, rounded to a standard length
- **Bolt patterns**: circular, rectangular or **custom bolt positions** (pasted x, y list from any origin, general Σxy solution for unsymmetric patterns) with **mixed bolt sizes, property classes, joint types and clamped parts** (nut, tapped, Heli-Coil, insert in one pattern, named part stacks such as a thicker boss at some bolts; tension shared by joint stiffness, shear by stress area, every bolt type checked with VDI 2230) with forces and moments on the flange; rigid-flange load distribution (centroid model for closed joints, heel model for opened joints) or a **flexible flange** (beam or **2-D plate** on elastic bolt supports with the VDI 2230 joint stiffness, optionally on a **flexible base plate** supported along its edge or bedded on an elastic foundation, compared with the rigid result, flange and base bending checks, deflection map), off-centre axial load, plan view with the tension and shear on each bolt, and the most loaded bolt checked with all the methods above
- **Eccentric clamping and loading** (VDI 2230 Part 1): load factor Φ<sub>en</sub>* from the bending resilience of the parts, clamp load F<sub>KA</sub> against one-sided opening, and the bolt bending factor on the alternating stress; bending inertia estimated or entered. **Opened eccentric joints**: opening limit F<sub>Aab</sub>, non-linear bolt force beyond it towards the lever law (elastic no-tension interface), opened-joint stress amplitude with flange tilt, contact force, gap, bolt force chart, and an “opening allowed” option for rare overloads
- **Galling warnings** for stainless and titanium bolts: like-material mating threads (nut, Heli-Coil, tapped stainless or titanium), dry or steel-only friction options, thread-locker and custom friction notes, with prevention advice
- **Prying** of T-stub and angle flanges: Douty & McGuire prying ratio, prying force added to the bolt load, flange bending checks at the web face and the bolt line; **plastic T-stub checks** at the ultimate limit state per bolt: EN 1993-1-8 failure modes 1–3 (with the no-prying case for long bolts) and AISC Manual Part 9 (available tension with prying, t<sub>c</sub>, required flange thickness)
- **Aerospace check (NASA-STD-5020)**, optional: preload range from the torque range and the preload uncertainty Γ, relaxation, running torque of locking features, factors of safety and fitting factor, and margins of safety for separation, slip, yield, ultimate tension, thread shear-out, bolt shear and tension–shear interaction
- **Locking elements** under the head: split lock washer (DIN 127, flagged as ineffective), conical spring washer (DIN 6796, modelled as a spring that recovers settling once below its flat load), wedge-locking washer pair (DIN 25201), and thread-locking adhesive with its own friction ranges
- **Clamp length ratio** l<sub>K</sub>/d with the share of preload lost to settling: a note below 3 (the common design rule, e.g. in semiconductor equipment) and a warning below 1

## Visuals

- Cross-section of the joint with the **deformation cone** (angle φ, D<sub>A,Gr</sub>), each clamped part and washer, the engaged thread, the coil or insert, and the **bolt zones** used for the resilience
- **Joint diagram** (force against elongation) with F<sub>M,max</sub>, F<sub>V,min</sub>, F<sub>SA</sub>, F<sub>PA</sub> and F<sub>KR</sub>
- **See what happens in your joint**: animations of the situations that apply (tightening, changing load, opening, slipping, prying, temperature, bolt patterns), and **Try it yourself** sliders to pull on the joint and change its preload
- **Basic view** with the inputs every joint needs and a list of the standard values used for the rest; an input that differs from its standard value is always shown. **Undo**, **redo** and **reset** for the whole design
- **Calculation report** to print or save as PDF: project details, all inputs, assumptions, checks, drawings and formulas
- **Design checks** with a bar for the share of each limit used, and a plain-language explanation and remedy for every check
- **ISO thread profile** with d, d<sub>2</sub>, d<sub>S</sub>, d<sub>3</sub> and the stress area A<sub>S</sub> compared with A<sub>d3</sub> and the nominal area
- **Preload against friction** at the tightening torque, with the yield limit and the required preload
- **Calculation steps** R0 to R13 with formulas and substituted values

## Examples

31 application examples in a searchable gallery with pictures, grouped by topic, each with a note on what to look for. They run from M2.5 up to M16 slip-critical splices. Small fasteners: M4 bolt and nut through thin sheets, M4 stainless into aluminium, M3 with a Heli-Coil in magnesium, four **electronics enclosure** joints (stainless M2.5 to M4 screws in 5083 / 6061 aluminium with Heli-Coils, including a −55 K cold soak and a spacer sleeve that brings l<sub>K</sub>/d above 3), and two **PCB mounts** (M3 to a brass standoff, M3 into an aluminium housing with +50 K). The PCB cases show why circuit boards need care: FR-4 is soft through its thickness, so the board dominates the joint stiffness, and embedding and creep take a large share of the small preload.

## Libraries

| Library | Contents |
|---|---|
| Threads | ISO 261 metric coarse M2 to M36 and fine threads, with ISO 4017 / 4032 hex, ISO 4762 socket, EN 1665 flange (bearing diameter from ISO 4161) and ISO 10642 countersunk head dimensions, ISO 273 clearance holes and ISO 7089 / 7093 washers |
| Property classes | 4.6, 5.6, 5.8, 8.8, 10.9, 12.9 (ISO 898-1), A2/A4-50, -70, -80 (ISO 3506-1), titanium grade 5 |
| Materials | Structural and quenched-and-tempered steels, stainless steels, grey and ductile cast iron, aluminium alloys (wrought and die-cast), magnesium, titanium, brass, POM, PA6-GF30 and FR-4 circuit boards (through-thickness values): E, α, R<sub>m</sub>, R<sub>p</sub>, p<sub>G</sub>, shear strength |
| Friction | Oiled black oxide, zinc plated, zinc flake, MoS₂, stainless dry and with paste, aluminium parts, titanium, thread-locker on steel and stainless (VDI 2230 table A5, ISO 16047 coating ranges) |
| Locking elements | Split lock washers, conical spring washers (size, free height, flat load), wedge-locking washer pairs: typical catalogue values |
| Tightening | Yield- and angle-controlled, ultrasonic, hydraulic tensioner, torque wrench, power tool, impact wrench (VDI 2230 table A8) |

**Own values:** own materials (up to eight), an own bolt strength, and own pitch, head or nut dimensions can be entered. They are stored in the browser with the design and in copied links, and the result lists them.

Values marked ~ are typical estimates and not from VDI 2230: check them against your supplier's data.

## Validation

The *Validation* section of the page calculates five examples of VDI 2230 Part 1 (Annex B) live and shows them next to published results; the tests check every value.

- **B1, B2 and B5**, as recalculated by the independent program [HEXAGON SR1+](https://hexagon.de/rs/vdibspe.htm): highest preload, torque and surface pressure agree within 1 %, bolt resilience within 2.6 % (the program uses E = 210 GPa for the bolt, this calculator 205 GPa)
- **B3 (hollow bolt) and B4 (necked-down bolt)**, compared step by step with the same program, because errors are [reported](https://hexagon.de/rs/vdi2230f.htm) in the printed examples: preload and torque agree within 0.2 %; the page explains the larger differences
- **Preload and torque table** for M4 to M36 after VDI 2230 ([Würth Industrie](https://prueflabor.wuerth-industrie.com/web/media/en/pictures/wuerthindustrie/technikportal/dinokapitel/Kapitel_06_DINO_techn_Teil.pdf)): 315 cases, preload within 1.3 %, torque within 2.1 %, leaving out two torques that look like misprints
- **Thread engagement** needed in B1 and B5: within 1 %, with 1.2·R<sub>m</sub> for the bolt, the least favourable 6H/6h tolerances and 2·P for incomplete threads
- **Known difference:** the standard prints 12.5 MPa for the alternating stress in B5, from a shortcut that mixes d<sub>3</sub> and d<sub>S</sub>; the full calculation gives 10.84 MPa
- **Not compared yet:** B3 (hollow bolt), B4 (necked-down bolt), bolt patterns, plate flanges, prying and opened joints

## Scope and limits

- Single bolt with a concentric or eccentric axial load. Bolt patterns use a rigid flange, a flexible flange as a beam along x (rectangular grids) or a Kirchhoff plate (any pattern, rigid or flexible base, joint closed, about ±3 % mesh scatter); prying uses an elastic T-stub formula; an opened eccentric joint uses the tool's own elastic no-tension interface model (not VDI 2230 Annex D), and its bending inertia Ī<sub>Bers</sub> is a simplified estimate. A bending moment M<sub>B</sub> enters the alternating stress, but not the small extra bolt tension it causes when s<sub>sym</sub> ≠ 0
- Clamped parts of different materials are combined with one series modulus in the cone model (VDI 2230 treats each layer separately)
- The compliance of a soft material around a threaded insert is not included in the bolt resilience
- Thread stripping in tapped holes and inserts follows VDI 2230 (1.2·R<sub>m</sub>, smallest thread overlap, C<sub>2</sub> and C<sub>3</sub>); the outer threads of Heli-Coils and inserts use the same tolerance formulas as an estimate. Standard nuts are checked with nominal values and simplified factors

> The results are design guidance. Safety-critical joints need a full VDI 2230 analysis and testing.

## Run it

It's a static site with no build step and no dependencies. Serve the folder and open it in a browser:

```bash
python3 -m http.server 8771
```

Then go to http://localhost:8771. It can be hosted on GitHub Pages as is.

## Tests

```bash
node tests/calc.test.js
```

The tests check the stress areas against ISO 898-1, the permissible preload against VDI 2230 table A1, the cone / sleeve regimes, load factor, embedding, temperature effects, washers, the torque-mode inverse, stripping trends for tapped holes and Heli-Coils, every application example and every thread with every joint type.

## Project layout

| File | Purpose |
|---|---|
| `js/data.js` | Threads, head / nut / washer / hole dimensions, property classes, materials, friction, tightening factors, embedding |
| `js/calc.js` | VDI 2230 calculation (R0 to R13) and thread stripping |
| `js/anim.js` | "Watch it" animations: scenes as functions of time, driven by the calculated forces |
| `js/guide.js` | Plain-language check explanations (design checks table and Help) and the example gallery texts |
| `js/drawing.js` | SVG cross-section, joint diagram, load explorer, example pictures, thread profile, friction chart, torque split |
| `js/form.js` | Undo history and the rule for the basic view |
| `js/inputs.js` | Input check: no result is shown while a visible field holds a value that makes no sense |
| `js/validation.js` | Published examples, calculated live and compared |
| `js/presets.js` | Default design and application examples |
| `js/app.js` | User interface and calculation steps |
| `css/style.css` | Styles (shared design system of the ehcrea engineering tools) |

## Roadmap

- Spanish pages and inch units / UNC-UNF threads, like the other ehcrea tools
- Contact between flange and base outside the bolts (the plate model keeps every joint closed); T-stub effective lengths for end bolts and stiffened flanges (EN 1993-1-8 Tables 6.4–6.6: the tool uses l<sub>eff</sub> = w)
- Per-layer cone model
- Heat-set and press-in inserts for plastics and 3D prints, self-tapping screws in plastics
- PDF report, unit converter and social image

## References

- VDI 2230 Blatt 1:2015, *Systematic calculation of highly stressed bolted joints: joints with one cylindrical bolt*
- ISO 898-1, ISO 3506-1, ISO 261, ISO 724, ISO 273, ISO 4017, ISO 4032, ISO 4762, ISO 7089, ISO 7093-1, ISO 16047
- DIN 8140 (wire thread inserts), FED-STD-H28/2B (thread shear areas)
- G. L. Kulak, J. W. Fisher, J. H. A. Struik, *Guide to Design Criteria for Bolted and Riveted Joints* (prying, Douty & McGuire)
- EN 1993-1-8, *Eurocode 3: Design of steel structures, Part 1-8: Design of joints* (T-stub, Table 6.2)
- AISC *Steel Construction Manual*, Part 9 (prying action), and AISC 360 Table J3.2
- NASA-STD-5020B, *Requirements for Threaded Fastening Systems in Spaceflight Hardware*; ECSS-E-HB-32-23A, *Threaded fasteners handbook*; NASA RP-1228, *Fastener Design Manual*
- DIN 127 (withdrawn), DIN 6796, DIN 25201, DIN 65151 / ISO 16130 (Junker test), ISO 10964 and ASTM D5363 / MIL-S-22473 (anaerobic thread-lockers)
- J. H. Bickford, *Introduction to the Design and Behavior of Bolted Joints*

This project is not affiliated with or endorsed by VDI, NASA or any fastener manufacturer. Heli-Coil is a trademark of its owner and is used here only to name the insert type.

## Languages

English is at the root; German, Dutch and Turkish are at `de/`, `nl/` and `tr/`. The app itself is written in English only. On a language page `js/i18n.js` translates every text as it reaches the page, using `js/i18n/<lang>.js`:

- `I18N_DICT`: the English text as key, with each number written as `#`; `{0}`, `{1}`, … put the numbers back in the translation.
- `I18N_PATTERNS`: texts built from other texts, such as `Head on {A}`; each part is looked up on its own.
- `I18N_WORDS`: single words inside a pattern (not used here).

A text without an entry stays in English, so new texts need an entry in all three files. To list what is missing, set `window.I18N_MISSING = (key) => console.log(key)` before the scripts load.

`de/`, `nl/`, `tr/` and `sitemap.xml` are generated: after changing `index.html` or `tools/pages.config.js` (titles and descriptions), run `node tools/build-pages.js`, then `node tools/build-sw.js`. The tests fail if they are out of date.

## Install as an app and use it offline

The calculator is a Progressive Web App: after the first visit it works without an internet connection, in light and dark mode.

- **In the app:** the About page has an *Install app* button (and Chrome/Edge also show one in the toolbar); browsers without an install prompt get short instructions there instead.
- **Chrome or Edge (macOS, Windows, Linux):** click the install icon at the right of the address bar, or menu › *Cast, save and share* › *Install page as app*.
- **Safari on macOS (Sonoma or later):** *File* › *Add to Dock*.
- **iPhone / iPad:** Share › *Add to Home Screen*. **Android:** menu › *Install app*.

Updates install themselves: when you are online the newest version is always loaded, and the offline copy is refreshed in the background.

**Maintainers:** `sw.js` is generated. After changing, adding or removing any file of the site, run `node tools/build-sw.js` and commit `sw.js` (the cache version is a hash of all files, so this is what makes the update reach installed copies). The tests fail if it is out of date (`node tools/build-sw.js --check`).

## License

[MIT](LICENSE) © 2026 E. Tozlu · [ehcrea.com](https://ehcrea.com) · more tools at [tools.ehcrea.com](https://tools.ehcrea.com)
