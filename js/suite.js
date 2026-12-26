/* Shared by all ehcrea engineering tools; keep this file identical in every repository.
   - footer links in the page language, with the link to all tools
   - "What to check next": three tools that usually follow this one in a design
   - phone toolbar: secondary buttons move behind one Menu button
   - Help dialog for tools that supply its text in window.SUITE_HELP
   The page sets the tool on its own script tag: <script src="js/suite.js" data-tool="bolt">. */
(function () {
  'use strict';
  var LANGS = ['en', 'de', 'nl', 'tr', 'es'];
  var UI = {
    tools: ['More engineering tools', 'Weitere Ingenieur-Rechner', 'Meer engineeringtools', 'Diğer mühendislik araçları', 'Más herramientas de ingeniería'],
    license: ['MIT License', 'MIT-Lizenz', 'MIT-licentie', 'MIT Lisansı', 'Licencia MIT'],
    help: ['Help', 'Hilfe', 'Help', 'Yardım', 'Ayuda'],
    about: ['About', 'Über', 'Over', 'Hakkında', 'Acerca de'],
    menu: ['Menu', 'Menü', 'Menu', 'Menü', 'Menú'],
    close: ['Close', 'Schließen', 'Sluiten', 'Kapat', 'Cerrar'],
    next: ['What to check next', 'Was als Nächstes zu prüfen ist', 'Wat je hierna controleert', 'Sırada neyi kontrol etmeli?', 'Qué comprobar a continuación'],
    all: ['See all eleven tools', 'Alle elf Rechner ansehen', 'Bekijk alle elf tools', 'On bir aracın tümünü gör', 'Ver las once herramientas']
  };
  // id: [address, languages with their own page, icon, names, the question it answers, related tools]
  var T = {
    tol: ['https://tools.ehcrea.com/tolerance-chain-calculator/', 'de nl tr es', 'M3 5h18M5 5v13l3-3V5M14 5v10l3 3V5M8 12h6',
      ['Tolerance Chain Calculator', 'Toleranzketten-Rechner', 'Tolerantieketen-calculator', 'Tolerans Zinciri Hesaplayıcı', 'Calculadora de cadenas de tolerancias'],
      ['Will the parts still fit when every dimension is slightly off?', 'Passen die Teile noch, wenn jedes Maß ein wenig abweicht?', 'Passen de onderdelen nog als elke maat iets afwijkt?', 'Her ölçü biraz saptığında parçalar yine de uyar mı?', '¿Encajarán las piezas si cada medida se desvía un poco?'],
      ['bolt', 'oring', 'prec']],
    prec: ['https://precision.ehcrea.com/', 'de nl tr es', 'M4 20h16M4 4h16v4H4zM7 8c0 6 3 6 3 12M14 8c0 6 3 6 3 12',
      ['Precision Engineering Calculators', 'Rechner für Präzisionstechnik', 'Rekenmodules voor precisietechniek', 'Hassas Mühendislik Hesaplayıcıları', 'Calculadoras de ingeniería de precisión'],
      ['How stiff and how strong is this flexure, beam or contact?', 'Wie steif und wie fest ist dieses Festkörpergelenk, dieser Balken oder Kontakt?', 'Hoe stijf en hoe sterk is deze flexure, balk of dit contact?', 'Bu esnek mafsal, kiriş veya temas ne kadar rijit ve dayanıklı?', '¿Qué rigidez y resistencia tiene esta flexión, viga o contacto?'],
      ['mech', 'opto', 'tol']],
    opto: ['https://tools.ehcrea.com/opto-mechanical-calculators/', 'de nl tr', 'M9 3c4 5 4 13 0 18M9 3c-4 5-4 13 0 18M13 12h9M2 12h3M13 12l8-5M13 12l8 5',
      ['Opto-Mechanical Calculators', 'Optomechanik-Rechner', 'Optomechanica-calculators', 'Optomekanik Hesaplayıcıları', 'Calculadoras optomecánicas'],
      ['How do you hold the glass without bending or breaking it?', 'Wie hält man das Glas, ohne es zu verbiegen oder zu brechen?', 'Hoe houd je het glas vast zonder het te buigen of te breken?', 'Cam, eğilmeden ve kırılmadan nasıl tutulur?', '¿Cómo sujetar el vidrio sin deformarlo ni romperlo?'],
      ['prec', 'tol', 'mech']],
    mech: ['https://tools.ehcrea.com/mechatronics-design-toolkit/', '', 'M3 19h18M5 14h6v5H5zM3 9c3 0 3-6 6-6s3 8 6 8 2-3 6-3',
      ['Mechatronics Design Toolkit', 'Mechatronics Design Toolkit', 'Mechatronics Design Toolkit', 'Mechatronics Design Toolkit', 'Mechatronics Design Toolkit'],
      ['How fast can it move, and how still does it stand afterwards?', 'Wie schnell bewegt es sich, und wie ruhig steht es danach?', 'Hoe snel kan het bewegen, en hoe stil staat het daarna?', 'Ne kadar hızlı hareket eder, sonra ne kadar sabit durur?', '¿Con qué rapidez se mueve y qué tan quieto queda después?'],
      ['prec', 'emi', 'opto']],
    cold: ['https://tools.ehcrea.com/cold-plate-calculator/', 'de nl tr es', 'M4 4h16v16H4zM4 8h12v4H8v4h12',
      ['Cold Plate Calculator', 'Kühlplatten-Rechner', 'Koelplaatcalculator', 'Soğutma Plakası Hesaplayıcı', 'Calculadora de placas frías'],
      ['Does the heat get out, and can the pump keep up?', 'Kommt die Wärme heraus, und schafft das die Pumpe?', 'Kan de warmte weg, en kan de pomp het aan?', 'Isı dışarı atılıyor mu, pompa buna yetiyor mu?', '¿Sale el calor y puede la bomba con ello?'],
      ['oring', 'bolt', 'emi']],
    bolt: ['https://tools.ehcrea.com/bolted-joint-calculator/', 'de nl tr', 'M7 3h10v5H7zM10 8v13M14 8v13M10 12l4-1M10 16l4-1M10 20l4-1',
      ['Bolted Joint Calculator', 'Schraubenverbindungs-Rechner', 'Boutverbindingcalculator', 'Cıvata Bağlantısı Hesaplayıcı', 'Calculadora de uniones atornilladas'],
      ['How tight should the bolt be, and will the joint hold?', 'Wie fest muss die Schraube angezogen werden, und hält die Verbindung?', 'Hoe vast moet de bout, en houdt de verbinding?', 'Cıvata ne kadar sıkılmalı, bağlantı dayanır mı?', '¿Cuánto hay que apretar el tornillo y aguantará la unión?'],
      ['galv', 'tol', 'mil']],
    galv: ['https://tools.ehcrea.com/galvanic-corrosion-checker/', 'de nl tr es', 'M4 9v10a2 2 0 002 2h12a2 2 0 002-2V9M4 13h16M8 4v13M16 4v13M8 4h8',
      ['Galvanic Corrosion Checker', 'Kontaktkorrosions-Prüfer', 'Galvanische-corrosiecheck', 'Galvanik Korozyon Kontrolü', 'Comprobador de corrosión galvánica'],
      ['Which of these two metals will corrode where they touch?', 'Welches der beiden Metalle korrodiert, wo sie sich berühren?', 'Welk van deze twee metalen corrodeert waar ze elkaar raken?', 'Birbirine değen bu iki metalden hangisi korozyona uğrar?', '¿Cuál de estos dos metales se corroe donde se tocan?'],
      ['bolt', 'oring', 'mil']],
    oring: ['https://tools.ehcrea.com/o-ring-groove-designer/', 'de nl tr es', 'M12 3a9 9 0 100 18 9 9 0 000-18zM12 8a4 4 0 100 8 4 4 0 000-8z',
      ['O-Ring Groove Designer', 'O-Ring-Nutauslegung', 'O-ring-groefontwerp', 'O-Ring Kanal Tasarımı', 'Diseño de ranuras para juntas tóricas'],
      ['Which groove makes this seal tight, at every temperature?', 'Welche Nut macht diese Dichtung dicht, bei jeder Temperatur?', 'Welke groef maakt deze afdichting dicht, bij elke temperatuur?', 'Hangi kanal bu contayı her sıcaklıkta sızdırmaz yapar?', '¿Qué ranura hace estanca esta junta a cualquier temperatura?'],
      ['vac', 'tol', 'bolt']],
    vac: ['https://tools.ehcrea.com/vacuum-chamber-calculator/', 'de nl tr es', 'M12 4a8 8 0 100 16 8 8 0 000-16zM12 12l4-4M8 8.500v0M20 12h2M2 12h2M12 15h.01',
      ['Vacuum Chamber Calculator', 'Vakuumkammer-Rechner', 'Vacuümkamer-calculator', 'Vakum Haznesi Hesaplayıcısı', 'Calculadora de cámaras de vacío'],
      ['How long is the pump-down, and will the walls hold?', 'Wie lange dauert das Abpumpen, und halten die Wände?', 'Hoe lang duurt het afpompen, en houden de wanden het?', 'Vakuma alma ne kadar sürer, duvarlar dayanır mı?', '¿Cuánto tarda el vaciado y aguantarán las paredes?'],
      ['oring', 'bolt', 'cold']],
    emi: ['https://tools.ehcrea.com/emi-emc-calculators/', '', 'M12 12v9M8.500 8.500a5 5 0 000 7M15.500 8.500a5 5 0 010 7M5.500 5.500a9 9 0 000 13M18.500 5.500a9 9 0 010 13M12 12h.01',
      ['EMI/EMC Design Calculators', 'EMV-Designrechner', 'EMI/EMC-ontwerpcalculators', 'EMI/EMC Tasarım Hesaplayıcıları', 'Calculadoras de diseño EMI/EMC'],
      ['Will the electronics stay under the emission limit?', 'Bleibt die Elektronik unter dem Grenzwert der Störaussendung?', 'Blijft de elektronica onder de emissielimiet?', 'Elektronik, yayılım sınırının altında kalır mı?', '¿Se mantendrá la electrónica por debajo del límite de emisión?'],
      ['mech', 'cold', 'mil']],
    mil: ['https://tools.ehcrea.com/mil-std-810-toolkit/', 'de nl tr', 'M8 8h8v8H8zM5 8v8M2 10v4M19 8v8M22 10v4M6 20h12',
      ['MIL-STD-810 Vibration & Shock Selector', 'MIL-STD-810 Vibrations- und Schockauswahl', 'MIL-STD-810 tril- en schokkiezer', 'MIL-STD-810 Titreşim ve Şok Seçici', 'Selector de vibración y choque MIL-STD-810'],
      ['Which vibration and shock tests must it survive?', 'Welche Vibrations- und Schockprüfungen muss es überstehen?', 'Welke tril- en schoktests moet het doorstaan?', 'Hangi titreşim ve şok testlerine dayanmalı?', '¿Qué ensayos de vibración y choque debe superar?'],
      ['bolt', 'emi', 'cold']]
  };
  if (typeof module !== 'undefined' && module.exports) { module.exports = { LANGS: LANGS, UI: UI, T: T }; return; }

  var tool = document.currentScript && document.currentScript.dataset.tool;
  var root = document.documentElement;
  function li() { return Math.max(0, LANGS.indexOf((root.lang || 'en').slice(0, 2))); }
  function ui(k) { return UI[k][li()]; }
  function esc(s) { return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;'); }
  function url(base, own) { var l = LANGS[li()]; return base + (own.split(' ').indexOf(l) >= 0 ? l + '/' : ''); }
  function hub() { return url('https://tools.ehcrea.com/', 'de nl tr'); }
  function $(s, r) { return (r || document).querySelector(s); }
  function each(s, f) { Array.prototype.forEach.call(document.querySelectorAll(s), f); }

  var strip = null, menu = null, bar = null, dlg = null;

  function render() {
    each('.site-footer [data-suite]', function (a) {
      a.textContent = ui(a.dataset.suite);
      if (a.dataset.suite === 'tools') a.href = hub();
    });
    if (strip) {
      strip.innerHTML = '<div class="suite-head"><h2>' + esc(ui('next')) + '</h2><a href="' + hub() + '">' + esc(ui('all')) + '</a></div><div class="suite-cards">' +
        T[tool][5].map(function (id) {
          var x = T[id], i = li();
          return '<a class="suite-card" href="' + url(x[0], x[1]) + '"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="' + x[2] + '"/></svg><span><b>' + esc(x[4][i]) + '</b><small>' + esc(x[3][i]) + '</small></span></a>';
        }).join('') + '</div>';
      strip.setAttribute('aria-label', ui('next'));
    }
    if (menu) { menu.title = ui('menu'); menu.setAttribute('aria-label', ui('menu')); }
    each('[data-suite-help]', function (b) { b.textContent = ui('help'); });
    if (dlg) {
      $('.suite-help-body', dlg).innerHTML = window.SUITE_HELP[LANGS[li()]] || window.SUITE_HELP.en;
      var x = $('button', dlg); x.title = ui('close'); x.setAttribute('aria-label', ui('close'));
    }
  }

  function openHelp() { if (dlg && !dlg.open) { dlg.showModal(); dlg.scrollTop = 0; } }

  function start() {
    var foot = $('.site-footer');
    if (foot && T[tool]) {
      strip = document.createElement('section');
      strip.className = 'suite-next';
      strip.setAttribute('translate', 'no');
      foot.parentNode.insertBefore(strip, foot);
    }
    // phone toolbar: buttons marked data-more open with one Menu button
    bar = $('.toolbar');
    if (bar && $('[data-more]', bar)) {
      menu = document.createElement('button');
      menu.type = 'button';
      menu.className = 'btn suite-menu';
      menu.setAttribute('translate', 'no');
      menu.setAttribute('aria-expanded', 'false');
      menu.innerHTML = '<svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true"><path d="M1 3h12M1 7h12M1 11h12" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>';
      bar.insertBefore(menu, $('[data-more]', bar));
      bar.classList.add('suite-bar');
      menu.addEventListener('click', function () {
        menu.setAttribute('aria-expanded', String(bar.classList.toggle('open')));
      });
    }
    if (window.SUITE_HELP) {
      dlg = document.createElement('dialog');
      dlg.className = 'suite-help';
      dlg.id = 'help';
      dlg.setAttribute('translate', 'no');
      dlg.setAttribute('aria-labelledby', 'help-title');
      dlg.innerHTML = '<form method="dialog"><button class="btn btn-icon suite-help-close">✕</button></form><div class="suite-help-body"></div>';
      document.body.appendChild(dlg);
      dlg.addEventListener('click', function (e) {
        if (e.target === dlg) return dlg.close();
        var go = e.target.closest('[data-go]');
        if (!go) return;
        e.preventDefault();
        dlg.close();
        if (go.dataset.hash) location.hash = go.dataset.hash;
        setTimeout(function () { var el = $(go.dataset.go); if (el) el.click(); }, go.dataset.hash ? 60 : 0);
      });
      if (location.hash === '#help') openHelp();
    }
    document.addEventListener('click', function (e) {
      if (e.target.closest('[data-suite-help]')) return openHelp();
      var a = e.target.closest('.site-footer a[data-suite="help"]');
      if (!a || a.getAttribute('href') !== '#help') return;
      e.preventDefault();
      var b = $('#help-open, [data-suite-help], .toolbar [data-dialog="help"]');
      if (b) b.click();
    });
    render();
    new MutationObserver(render).observe(root, { attributes: true, attributeFilter: ['lang'] });
  }
  start();
})();
