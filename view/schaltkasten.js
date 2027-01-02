const SVG_NS = 'http://www.w3.org/2000/svg';

const TE_PX = 36;
const GERAET_H = 180;
const HEADER_H = 20;
const RK_BREITE = 12;
const RK_HOEHE = 98;
const KLEMME_BREITE = 24;
const REIHENABSTAND = 250;
const HUTSCHIENE_HOEHE = 70;
const HUTSCHIENE_LAENGE = 600;
const HUTSCHIENE_FLANSCH_HOEHE = 10;
const HUTSCHIENE_KANTE_HOEHE = 3;
const HUTSCHIENE_LOCH_BREITE = 22;
const HUTSCHIENE_LOCH_HOEHE = 8;
const HUTSCHIENE_LOCH_ABSTAND = 36;
const HUTSCHIENE_LOCH_START_X = 14;
const HUTSCHIENE_MESSPUNKT_FREIRAUM = 24;
const KASTEN_PADDING = 20;

// Schalter-Symbol (LS/RCD/Leistungsschalter, siehe KONZEPT.md "Schalter") -
// aktuell nur eine leere, feste Box (Inhalt/Klick-Verhalten wird gerade neu
// entworfen, siehe zeichneSchalter()). W = Basisbreite beim 1-poligen LS;
// Leistungsschalter/LS skalieren linear mit der Polzahl (TE = Polzahl bei
// diesen Typen, siehe TE_TABELLE in generate_anlage.js) plus einen kleinen
// Zusatz ab 3 Polen (rein optisch, der 1- und 2-polige Fall bleiben exakt wie
// bisher). RCD: linker Rand bleibt fest (SCHALTER_RCD_RAND_LINKS), der rechte
// Rand ist ebenfalls fest statt proportional zur Polzahl zu wachsen - dadurch
// bleibt der 2-polige Fall exakt wie bisher (Breite = W), während der
// 4-polige Fall breiter wird als die ursprüngliche (Polzahl-1)*W-Formel.
const SCHALTER_BASISBREITE = 24;
const SCHALTER_HOEHE = 36;
const SCHALTER_RCD_RAND_LINKS = 8;
const SCHALTER_RCD_RAND_RECHTS = 40;
const SCHALTER_ZUSATZ_PRO_POL_AB_3 = 6;
// Hebel (Balken + Riffelung, siehe docs/referenz/hebel_beispiel_*.svg): eigener
// Rahmen, passt in die obere Hälfte der (festen) Box - SCHALTER_HEBEL_RAND ist
// der Abstand von der Box-Kante zum Hebel-Rahmen (oben/links/rechts), die
// untere Hebel-Rahmenkante liegt exakt auf dem Box-Mittelpunkt (Drehpunkt).
const SCHALTER_HEBEL_RAND = 4;
const SCHALTER_HEBEL_BALKEN_HOEHE = 4;
const SCHALTER_HEBEL_LINIEN_PADDING = 2;
// Prüftaste T des RCD (sim-q3h): quadratische Umrandung mit der Taste darin,
// kleiner als die Schalter-Box. Sitzt in der Spalte der rechten Schrauben,
// mittig zwischen oben und unten, im freien Rand rechts der Schalter-Box
// (SCHALTER_RCD_RAND_RECHTS).
const PRUEFTASTE_RAHMEN = 18;
const PRUEFTASTE_TASTE = 12;
const PRUEFTASTE_GEDRUECKT_MS = 150;

const FARBEN = {
  ls: { gehaeuse: '#eceff3', header: '#cbd2dc', text: '#1e293b', klemmeRand: 'rgba(15, 23, 42, 0.28)', glanz: 'rgba(255, 255, 255, 0.65)' },
  rcd: { gehaeuse: '#eceff3', header: '#cbd2dc', text: '#1e293b', klemmeRand: 'rgba(15, 23, 42, 0.28)', glanz: 'rgba(255, 255, 255, 0.65)' },
  hauptschalter: { gehaeuse: '#383e47', header: '#232830', text: '#f8fafc', klemmeRand: 'rgba(0, 0, 0, 0.45)', glanz: 'rgba(255, 255, 255, 0.14)' },
  reihenklemme_l: '#b4bac4',
  reihenklemme_n: '#3b66c4',
  reihenklemme_pe: '#3a9b4e',
  l_klemme: { gehaeuse: '#b4bac4', header: '#7c8594' },
  n_klemme: { gehaeuse: '#3b66c4', header: '#264796' },
  pe_klemme: { gehaeuse: '#3a9b4e', header: '#236e33' },
  hutschiene: {
    kanal: '#b8bcc1',
    flanschOben: '#d2d6da',
    flanschUnten: '#c9cdd2',
    glanz: '#e4e7ea',
    schatten: '#979ba1',
    aufhellung: '#c8ccd1',
    kontur: '#6f7378',
    loch: '#d6d8db',
    lochKontur: '#82868c'
  }
};

function svgEl(tag, attrs = {}) {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  return el;
}

// Vertikale Mittellinie der Hutschiene der Reihe i (0 = Reihenklemmen, 1..n = Gruppen, letzte = Hauptschalter)
function reihenMitteY(i) {
  return 90 + i * REIHENABSTAND;
}

// Schlichte DIN-Hutschiene (Profil TH 35): erhabene Profilflansche oben/unten,
// leicht zurückgesetzter Mittelkanal und gestanzte Langlöcher. Rechts bleibt
// genügend blanke Fläche für den Hutschienen-Messpunkt (x = HUTSCHIENE_LAENGE - 12).
function zeichneHutschiene(svg, reihenIndex) {
  const mitteY = reihenMitteY(reihenIndex);
  const y0 = mitteY - HUTSCHIENE_HOEHE / 2;
  const f = FARBEN.hutschiene;
  const g = svgEl('g', {});

  // Grundkörper (zurückgesetzter Mittelkanal + Außenkontur)
  g.appendChild(svgEl('rect', {
    x: 0, y: y0,
    width: HUTSCHIENE_LAENGE, height: HUTSCHIENE_HOEHE,
    fill: f.kanal, stroke: f.kontur, 'stroke-width': 1
  }));

  // Oberer Flansch mit leichter Glanzkante und Schattenband in den Mittelkanal
  g.appendChild(svgEl('rect', {
    x: 0.5, y: y0 + 0.5,
    width: HUTSCHIENE_LAENGE - 1, height: HUTSCHIENE_FLANSCH_HOEHE - 0.5,
    fill: f.flanschOben
  }));
  g.appendChild(svgEl('line', {
    x1: 1, x2: HUTSCHIENE_LAENGE - 1, y1: y0 + 1.5, y2: y0 + 1.5,
    stroke: f.glanz, 'stroke-width': 1
  }));
  g.appendChild(svgEl('rect', {
    x: 0.5, y: y0 + HUTSCHIENE_FLANSCH_HOEHE,
    width: HUTSCHIENE_LAENGE - 1, height: HUTSCHIENE_KANTE_HOEHE,
    fill: f.schatten
  }));
  g.appendChild(svgEl('line', {
    x1: 0.5, x2: HUTSCHIENE_LAENGE - 0.5,
    y1: y0 + HUTSCHIENE_FLANSCH_HOEHE, y2: y0 + HUTSCHIENE_FLANSCH_HOEHE,
    stroke: f.kontur, 'stroke-width': 1
  }));

  // Unterer Flansch mit heller Innenkante und klarer Abkantung
  const untererFlanschY = y0 + HUTSCHIENE_HOEHE - HUTSCHIENE_FLANSCH_HOEHE;
  g.appendChild(svgEl('rect', {
    x: 0.5, y: untererFlanschY - HUTSCHIENE_KANTE_HOEHE,
    width: HUTSCHIENE_LAENGE - 1, height: HUTSCHIENE_KANTE_HOEHE,
    fill: f.aufhellung
  }));
  g.appendChild(svgEl('rect', {
    x: 0.5, y: untererFlanschY,
    width: HUTSCHIENE_LAENGE - 1, height: HUTSCHIENE_FLANSCH_HOEHE - 0.5,
    fill: f.flanschUnten
  }));
  g.appendChild(svgEl('line', {
    x1: 0.5, x2: HUTSCHIENE_LAENGE - 0.5,
    y1: untererFlanschY, y2: untererFlanschY,
    stroke: f.kontur, 'stroke-width': 1
  }));
  g.appendChild(svgEl('line', {
    x1: 1, x2: HUTSCHIENE_LAENGE - 1,
    y1: untererFlanschY + 1.5, y2: untererFlanschY + 1.5,
    stroke: f.glanz, 'stroke-width': 1
  }));

  // Gestanzte Befestigungs-Langlöcher im Mittelkanal (stoppen vor dem Messpunkt)
  const maxLochEnde = HUTSCHIENE_LAENGE - HUTSCHIENE_MESSPUNKT_FREIRAUM;
  const lochY = mitteY - HUTSCHIENE_LOCH_HOEHE / 2;
  const lochRadius = HUTSCHIENE_LOCH_HOEHE / 2;
  for (let lx = HUTSCHIENE_LOCH_START_X; lx + HUTSCHIENE_LOCH_BREITE <= maxLochEnde; lx += HUTSCHIENE_LOCH_ABSTAND) {
    g.appendChild(svgEl('rect', {
      x: lx, y: lochY,
      width: HUTSCHIENE_LOCH_BREITE, height: HUTSCHIENE_LOCH_HOEHE,
      rx: lochRadius, ry: lochRadius,
      fill: f.loch, stroke: f.lochKontur, 'stroke-width': 0.8
    }));
  }

  svg.appendChild(g);
}

// Messpunkt der Hutschiene für die Messspitze (sim-kfb, Rpe Hutschiene gegen
// PE-Klemme): am rechten Ende auf blanker Schiene (Wunsch des Menschen). Frei
// bleibt die Stelle, weil eine Hutschiene höchstens 16 TE trägt und eine
// eigene PE-Klemme dabei als 1 TE zählt (tools/demo_erstellung.js
// teDerGruppe()). Wird nach den Geräten der Reihe gezeichnet. `hutschiene` =
// { name, pe_netz } aus anlage.json; `pe_netz` ist null ohne PE-Anschluss,
// der Messpunkt bleibt trotzdem klickbar.
function zeichneHutschienenMesspunkt(svg, reihenIndex, hutschiene, onSchraubeKlick) {
  if (!hutschiene?.name || !onSchraubeKlick) return;
  const x = HUTSCHIENE_LAENGE - 12;
  const ader = { funktion: 'PE', netz: hutschiene.pe_netz ?? undefined, farbe: 'blank', querschnitt_mm2: null, hutschiene: hutschiene.name };
  schraube(svg, x, reihenMitteY(reihenIndex), ader, onSchraubeKlick, hutschiene.name);
}

function kreisPfad(cx, cy, r) {
  return `M ${cx - r} ${cy} a ${r} ${r} 0 1 0 ${2 * r} 0 a ${r} ${r} 0 1 0 ${-2 * r} 0`;
}

function schraube(svg, x, y, ader, onKlick, bauteilName) {
  // Tieferer Klemmen-Schacht als <path> (nicht <circle>), damit Selektoren wie
  // circle[cx][cy] eindeutig auf die klickbare Schraube zeigen.
  svg.appendChild(svgEl('path', {
    d: kreisPfad(x, y, 5.2), fill: '#2b3440', 'pointer-events': 'none'
  }));
  svg.appendChild(svgEl('path', {
    d: `M ${x - 4.7} ${y} a 4.7 4.7 0 0 1 9.4 0`,
    fill: 'none', stroke: 'rgba(0, 0, 0, 0.45)', 'stroke-width': 1.3, 'pointer-events': 'none'
  }));
  const attrs = { cx: x, cy: y, r: 4, fill: 'url(#schraube-metall)' };
  if (ader) {
    attrs['data-querschnitt'] = ader.querschnitt_mm2;
    attrs['data-farbe'] = ader.farbe;
    // Nur gesetzt, wenn die Ader eine Netz-ID trägt (siehe generiereAnlage() /
    // KONZEPT.md "Pfadverfolgung und Fehlersimulation") - nützlich zum
    // gezielten Ansteuern einer bestimmten Schraube in Tests/Debugging,
    // genau wie data-querschnitt/data-farbe schon für Popup-Zwecke.
    if (ader.netz) attrs['data-netz'] = ader.netz;
    // Eine physische Schraube kann mehr als eine Ader tragen (z.B. RCD1.o1,
    // das gleichzeitig LS1 und LS2 speist, siehe generate_anlage.js
    // baueLeitung()) - `data-netz` bleibt die "Haupt"-Ader, die zusätzlichen
    // Netz-IDs stehen kommagetrennt hier, ebenfalls fürs gezielte Ansteuern
    // in Tests/Debugging.
    if (ader.weitere?.length) attrs['data-netz-weitere'] = ader.weitere.map((w) => w.netz).join(',');
    // Bauteilname, zu dem diese Schraube gehört (z.B. "RCD1", "LS2",
    // "Reihenklemme_L1_SK1") - identisch zum `kante.bauteil`-Feld im
    // Verbindungsgraphen (siehe generate_anlage.js kantenFuerFunktion()).
    // Gebraucht vom Schraubendreher-Werkzeug (siehe KONZEPT.md "Schrauben
    // lösen"), um beim Lösen/Wiedereindrehen genau DIE Kante zu finden, die
    // zu dieser physischen Schraube gehört - eine Ader/Netz-ID allein reicht
    // dafür nicht, da mehrere Bauteile denselben Ausgangspin/dieselbe Ader
    // teilen können (siehe testcase_01 Annahme 2).
    if (bauteilName) attrs['data-bauteil'] = bauteilName;
  }
  const kreis = svgEl('circle', attrs);
  if (ader) {
    kreis.style.cursor = 'pointer';
    kreis.addEventListener('click', (ev) => {
      ev.stopPropagation();
      // kreis wird mitgegeben, damit der Aufrufer (controller/app.js) im
      // Messmodus eine Messspitzen-Markierung exakt an der Schraubenposition
      // platzieren kann (SVG-Koordinaten cx/cy, nicht die Client-Koordinaten
      // aus ev.clientX/Y, die nur fürs Popup-Positionieren gedacht sind).
      onKlick(ader, ev.clientX, ev.clientY, kreis);
    });
  }
  svg.appendChild(kreis);
  // Dezente Schlitz-Andeutung auf dem Schraubenkopf (pointer-events: none).
  svg.appendChild(svgEl('path', {
    d: `M ${x - 2.1} ${y - 1.4} L ${x + 2.1} ${y + 1.4}`,
    stroke: '#334155', 'stroke-width': 1.15, 'stroke-linecap': 'round', 'pointer-events': 'none'
  }));
}

// Schalter-Symbol (siehe KONZEPT.md "Schalter", Vorlage
// docs/referenz/hebel_beispiel_geschlossen.svg/hebel_beispiel_offen.svg):
// eine **feste** weiße Box (Position/Größe ändert sich nie, Rand `#555555`
// wie der Bauteil-Rand) mit einem klickbaren Hebel darin (eigener Rahmen um
// Balken + drei Riffel-Linien). Der Hebel füllt geschlossen (Default,
// `initialGeschlossen`) die obere Boxhälfte, ein Klick auf die Box dreht ihn
// um 180° um den Box-Mittelpunkt (`mitteX`/`mitteY`) - danach füllt er die
// untere Boxhälfte, Balken und Riffelung haben die Seite getauscht, Größe/
// Form des Hebels bleiben dabei unverändert (reine Rotation, keine
// Neupositionierung einzelner Elemente). `mitteX`/`mitteY` sind die feste
// Mitte der Box - die Aufrufer entscheiden, ob mittig oder (beim RCD)
// linksversetzt. `onKlick` (optional) wird mit dem neuen Zustand
// (`geschlossen: true/false`) beim Klick aufgerufen - der Aufrufer verbindet
// das mit dem Verbindungsgraphen (siehe controller/app.js). Rückgabewert ist
// ein Handle `{ setGeschlossen(bool) }`, mit dem derselbe Zustandswechsel
// auch PROGRAMMATISCH ausgelöst werden kann (ruft denselben `onKlick`-Pfad
// auf wie ein echter Mausklick - beides landet im selben Callback, siehe
// controller/app.js `schalterHandles`). No-op, wenn der Zielzustand bereits
// erreicht ist.
function zeichneSchalter(svg, mitteX, mitteY, breite, onKlick, initialGeschlossen = true, bauteilName = null) {
  const x = mitteX - breite / 2;
  const boxY = mitteY - SCHALTER_HOEHE / 2;

  // data-schalter: eindeutige Zuordnung Hebel -> Bauteil für die Hebel-Suche
  // im Fahrplan (sim-024), statt über die Nähe zu einer Schraube.
  const g = svgEl('g', bauteilName ? { 'data-schalter': bauteilName } : {});
  // Rand-Farbe #555555 - dieselbe Grau-Farbe wie der Bauteil-Rand selbst
  // (siehe `stroke: '#555555'` am äußeren Gehäuse-Rect in geraet()).
  g.appendChild(svgEl('rect', {
    x, y: boxY, width: breite, height: SCHALTER_HOEHE,
    fill: '#f5f5f5', stroke: '#555555', 'stroke-width': 1.2
  }));

  const hebelBreite = breite - 2 * SCHALTER_HEBEL_RAND;
  const hebelHoehe = SCHALTER_HOEHE / 2 - SCHALTER_HEBEL_RAND;
  const hebelX = mitteX - hebelBreite / 2;
  const hebelY = mitteY - hebelHoehe;

  const hebel = svgEl('g', {});
  hebel.appendChild(svgEl('rect', {
    x: hebelX, y: hebelY, width: hebelBreite, height: hebelHoehe,
    fill: '#e2e8f0', stroke: '#1e293b', 'stroke-width': 1
  }));
  hebel.appendChild(svgEl('rect', {
    x: hebelX, y: hebelY, width: hebelBreite, height: SCHALTER_HEBEL_BALKEN_HOEHE, fill: '#1e293b'
  }));
  const linienBereichHoehe = hebelHoehe - SCHALTER_HEBEL_BALKEN_HOEHE;
  for (let i = 0; i < 3; i++) {
    const ly = hebelY + SCHALTER_HEBEL_BALKEN_HOEHE + SCHALTER_HEBEL_LINIEN_PADDING
      + i * ((linienBereichHoehe - 2 * SCHALTER_HEBEL_LINIEN_PADDING) / 2);
    hebel.appendChild(svgEl('line', {
      x1: hebelX + SCHALTER_HEBEL_LINIEN_PADDING, x2: hebelX + hebelBreite - SCHALTER_HEBEL_LINIEN_PADDING,
      y1: ly, y2: ly, stroke: '#334155', 'stroke-width': 1
    }));
  }
  g.appendChild(hebel);

  let geschlossen = initialGeschlossen;

  function hebelAnwenden() {
    if (geschlossen) {
      hebel.removeAttribute('transform');
    } else {
      hebel.setAttribute('transform', `rotate(180, ${mitteX}, ${mitteY})`);
    }
  }
  hebelAnwenden();

  g.style.cursor = 'pointer';
  g.addEventListener('click', (ev) => {
    ev.stopPropagation();
    geschlossen = !geschlossen;
    hebelAnwenden();
    onKlick?.(geschlossen);
  });

  svg.appendChild(g);

  return {
    setGeschlossen(neu) {
      if (neu === geschlossen) return;
      geschlossen = neu;
      hebelAnwenden();
      onKlick?.(geschlossen);
    }
  };
}

// LS/Leistungsschalter: Breite skaliert linear mit der Polzahl (1-/2-polig
// bleiben dadurch exakt wie ursprünglich), ab 3 Polen kommt ein kleiner fixer
// Zusatz pro Pol dazu (rein optisch etwas breiter, kein Überlappen mit dem
// Bauteilrand). RCD: linker Rand fest, rechter Rand ebenfalls fest statt
// proportional - der 2-polige Fall bleibt dadurch exakt bei Basisbreite,
// größere Polzahlen (z.B. 4-polig) werden breiter als die reine
// (Polzahl-1)*Basisbreite-Formel.
function schalterBreite(schalterTyp, teAnzahl) {
  if (schalterTyp === 'rcd') {
    return teAnzahl * TE_PX - SCHALTER_RCD_RAND_LINKS - SCHALTER_RCD_RAND_RECHTS;
  }
  const zusatz = teAnzahl > 2 ? (teAnzahl - 2) * SCHALTER_ZUSATZ_PRO_POL_AB_3 : 0;
  return teAnzahl * SCHALTER_BASISBREITE + zusatz;
}

// Prüftaste (sim-q3h): Klick ruft `onKlick` auf, die Taste wird kurz grau.
// Ob der RCD dann auslöst, entscheidet der Aufrufer (controller/app.js). Das
// "T" ist bewusst klein und blass wie auf echten Geräten. Der Zeiger-Cursor
// sitzt auf den Rechtecken, nicht auf der Gruppe: die Hebel-Suche im Fahrplan
// (findeHebel()) wertet nur Gruppen mit Zeiger-Cursor aus.
function zeichnePruefTaste(svg, mitteX, mitteY, bauteilName, onKlick) {
  const g = svgEl('g', { 'data-prueftaste': bauteilName });
  const rahmen = svgEl('rect', {
    x: mitteX - PRUEFTASTE_RAHMEN / 2, y: mitteY - PRUEFTASTE_RAHMEN / 2, width: PRUEFTASTE_RAHMEN, height: PRUEFTASTE_RAHMEN,
    rx: 2, fill: '#e2e8f0', stroke: '#475569', 'stroke-width': 1
  });
  const tasteX = mitteX - PRUEFTASTE_TASTE / 2;
  const tasteY = mitteY - PRUEFTASTE_TASTE / 2;
  // Zarter Schatten als <path> (nicht <rect>), damit g rect:last-of-type in
  // tools/messgeraet_steuerung.js weiterhin die innere Taste trifft.
  const schatten = svgEl('path', {
    d: `M ${tasteX + 1} ${tasteY + PRUEFTASTE_TASTE + 1} h ${PRUEFTASTE_TASTE - 1}`,
    stroke: 'rgba(15, 23, 42, 0.25)', 'stroke-width': 1.5, 'pointer-events': 'none'
  });
  const taste = svgEl('rect', {
    x: tasteX, y: tasteY, width: PRUEFTASTE_TASTE, height: PRUEFTASTE_TASTE,
    rx: 1.5, fill: '#f8fafc', stroke: '#64748b', 'stroke-width': 0.9
  });
  const t = svgEl('text', {
    x: mitteX, y: mitteY + 2.6, 'text-anchor': 'middle', 'font-size': 7.5, 'font-weight': '700', fill: '#475569', 'pointer-events': 'none'
  });
  t.textContent = 'T';
  for (const el of [rahmen, taste]) el.style.cursor = 'pointer';
  g.append(rahmen, schatten, taste, t);
  g.addEventListener('click', (ev) => {
    ev.stopPropagation();
    taste.setAttribute('fill', '#cbd5e1');
    setTimeout(() => taste.setAttribute('fill', '#f8fafc'), PRUEFTASTE_GEDRUECKT_MS);
    onKlick();
  });
  svg.appendChild(g);
}

// Beschriftungsschild: helles Feld mit dunklem Text, Breite nach Textlänge
// Schätzt die Schildbreite großzügig für sans-serif (ohne DOM-Messung,
// damit das Referenzbild stabil bleibt) und zentriert den Text (sim-3jr / sim-w2v.1).
function zeichneAnlagenSchild(svg, text) {
  const hoehe = 22;
  const breite = Math.round(text.length * 7.2 + 16);
  const g = svgEl('g', { 'data-anlagen-schild': text });
  g.appendChild(svgEl('rect', {
    x: KASTEN_PADDING, y: 16, width: breite, height: hoehe, rx: 2,
    fill: '#ffffff', stroke: '#64748b', 'stroke-width': 1
  }));
  const t = svgEl('text', {
    x: KASTEN_PADDING + breite / 2, y: 16 + hoehe / 2 + 4,
    'text-anchor': 'middle', 'font-size': 11, 'font-weight': '600', fill: '#1e293b'
  });
  t.textContent = text;
  g.appendChild(t);
  svg.appendChild(g);
}

// Kennzeichen-Schild (sim-mb5, sim-2t2, sim-7dx): weißer Aufkleber im unteren
// Teil der Front, zwischen Schalter und unterem Klemmenbereich, im schlichten
// Stil des Anlagen-Schilds. Auf mehrpoligen Geräten links bündig mit kleinem
// Einzug und nur so breit wie der Text; auf 1 TE mittig über die Gerätebreite
// (Schriftgröße passt sich langen Kennzeichen an).
function zeichneKennzeichenSchild(svg, x, y, breite, kennzeichen) {
  const hoehe = 15;
  const oben = y + GERAET_H - HEADER_H - hoehe - 7;
  const einzug = breite > TE_PX ? 5 : 3;
  const maxBreite = breite - 2 * einzug;
  const laenge = Math.max(1, String(kennzeichen).length);
  const wunschBreite = Math.max(24, Math.ceil(laenge * 9 * 0.62 + 10));
  const vollBreite = breite <= TE_PX || wunschBreite >= maxBreite;
  const schildBreite = vollBreite ? maxBreite : wunschBreite;
  const schildX = vollBreite ? x + (breite - schildBreite) / 2 : x + einzug;
  const innenBreite = Math.max(12, schildBreite - 4);
  const fontSize = Math.min(9, Math.max(6.2, Math.floor((innenBreite / (laenge * 0.62)) * 10) / 10));

  const g = svgEl('g', { 'data-kennzeichen': kennzeichen });
  g.appendChild(svgEl('rect', {
    x: schildX, y: oben, width: schildBreite, height: hoehe, rx: 2,
    fill: '#ffffff', stroke: '#64748b', 'stroke-width': 0.9
  }));
  g.appendChild(svgEl('line', {
    x1: schildX + 1.5, y1: oben + hoehe - 1.2, x2: schildX + schildBreite - 1.5, y2: oben + hoehe - 1.2,
    stroke: '#e2e8f0', 'stroke-width': 1
  }));
  const textAttrs = {
    x: schildX + schildBreite / 2, y: oben + hoehe / 2 + fontSize * 0.36,
    'text-anchor': 'middle', 'font-size': fontSize, 'font-weight': '700', fill: '#0f172a'
  };
  if (laenge * fontSize * 0.62 > innenBreite) {
    textAttrs.textLength = innenBreite;
    textAttrs.lengthAdjust = 'spacingAndGlyphs';
  }
  const t = svgEl('text', textAttrs);
  t.textContent = kennzeichen;
  g.appendChild(t);
  svg.appendChild(g);
}

function zeichneSchaltvermoegen(svg, x, y, breite, schaltvermoegenKa, svY = y + 55) {
  const wert = String(Math.round(Number(schaltvermoegenKa) * 1000));
  const svW = 20;
  const svH = 8.5;
  const svX = x + (breite - svW) / 2;
  const g = svgEl('g', { 'data-schaltvermoegen': wert, 'pointer-events': 'none' });
  g.appendChild(svgEl('rect', {
    x: svX, y: svY, width: svW, height: svH, rx: 1,
    fill: 'none', stroke: '#475569', 'stroke-width': 0.65
  }));
  const t = svgEl('text', {
    x: x + breite / 2, y: svY + 6.2,
    'text-anchor': 'middle', 'font-size': 5.5, 'font-weight': '600', fill: '#334155'
  });
  t.textContent = wert;
  g.appendChild(t);
  svg.appendChild(g);
}

function geraet(svg, { x, y, teAnzahl, farben, label, adernEingang, adernAusgang, onSchraubeKlick, schalterTyp, bauteilName, onSchalterKlick, schalterHandles, onPruefTaste, kennzeichen = null, schaltvermoegenKa = null }) {
  const breite = teAnzahl * TE_PX;
  // Äußeres Modulgehäuse + abgesetzte Klemmenbereiche oben und unten.
  svg.appendChild(svgEl('rect', { x, y, width: breite, height: GERAET_H, fill: farben.gehaeuse, stroke: '#334155', 'stroke-width': 1 }));
  svg.appendChild(svgEl('rect', { x, y, width: breite, height: HEADER_H, fill: farben.header }));
  svg.appendChild(svgEl('rect', { x, y: y + GERAET_H - HEADER_H, width: breite, height: HEADER_H, fill: farben.header }));

  // Kanten zwischen Klemmenbereichen und erhabenem Mittelteil.
  svg.appendChild(svgEl('line', {
    x1: x, y1: y + HEADER_H, x2: x + breite, y2: y + HEADER_H,
    stroke: farben.klemmeRand ?? '#64748b', 'stroke-width': 0.9
  }));
  svg.appendChild(svgEl('line', {
    x1: x + 1, y1: y + HEADER_H + 1, x2: x + breite - 1, y2: y + HEADER_H + 1,
    stroke: farben.glanz ?? 'rgba(255, 255, 255, 0.5)', 'stroke-width': 1
  }));
  svg.appendChild(svgEl('line', {
    x1: x, y1: y + GERAET_H - HEADER_H, x2: x + breite, y2: y + GERAET_H - HEADER_H,
    stroke: farben.klemmeRand ?? '#64748b', 'stroke-width': 0.9
  }));

  // Dezente Pol-Trennung in den Klemmenbereichen bei mehrpoligen Geräten.
  for (let i = 1; i < teAnzahl; i++) {
    const px = x + i * TE_PX;
    svg.appendChild(svgEl('line', {
      x1: px, y1: y + 1, x2: px, y2: y + HEADER_H,
      stroke: farben.klemmeRand ?? '#64748b', 'stroke-width': 0.8
    }));
    svg.appendChild(svgEl('line', {
      x1: px, y1: y + GERAET_H - HEADER_H, x2: px, y2: y + GERAET_H - 1,
      stroke: farben.klemmeRand ?? '#64748b', 'stroke-width': 0.8
    }));
  }

  // Rahmen-Neuzeichnung außen für saubere Ecken über den Header-Flächen.
  svg.appendChild(svgEl('rect', { x, y, width: breite, height: GERAET_H, fill: 'none', stroke: '#334155', 'stroke-width': 1 }));

  // Direkt unter dem Header-Balken statt vertikal mittig in der ganzen Box -
  // näher an der Typenschild-Position auf echten Geräten. `label` ist
  // normalerweise ein einzelner String, kann aber auch ein Array sein
  // (mehrzeilige Aufschrift, z.B. "B20" + "AFDD" beim LS-AFDD-Kombigerät -
  // siehe KONZEPT.md "AFDD") - eine Zeile pro Array-Element.
  const text = svgEl('text', {
    x: x + breite / 2, y: y + HEADER_H + 14,
    'text-anchor': 'middle', 'font-size': 9.5, 'font-weight': '600', fill: farben.text ?? '#1e293b'
  });
  const labelZeilen = Array.isArray(label) ? label : [label];
  labelZeilen.forEach((zeile, i) => {
    const tspan = svgEl('tspan', i === 0
      ? { x: x + breite / 2, dy: 0 }
      : { x: x + breite / 2, dy: 11, 'font-size': 8.5, 'font-weight': '500' }
    );
    tspan.textContent = zeile;
    text.appendChild(tspan);
  });
  svg.appendChild(text);

  if (schaltvermoegenKa != null) zeichneSchaltvermoegen(svg, x, y, breite, schaltvermoegenKa);

  if (kennzeichen && kennzeichen !== 'fehlt') zeichneKennzeichenSchild(svg, x, y, breite, kennzeichen);

  if (schalterTyp) {
    const sBreite = schalterBreite(schalterTyp, teAnzahl);
    const sMitteY = y + GERAET_H / 2;
    const sMitteX = schalterTyp === 'rcd'
      ? x + SCHALTER_RCD_RAND_LINKS + sBreite / 2
      : x + breite / 2;
    const handle = zeichneSchalter(svg, sMitteX, sMitteY, sBreite, (geschlossen) => onSchalterKlick?.(bauteilName, geschlossen), true, bauteilName);
    schalterHandles?.set(bauteilName, handle);
  }

  if (onPruefTaste) {
    zeichnePruefTaste(svg, x + (teAnzahl - 1) * TE_PX + TE_PX / 2, y + GERAET_H / 2, bauteilName, () => onPruefTaste(bauteilName));
  }

  for (let i = 0; i < teAnzahl; i++) {
    const cx = x + i * TE_PX + TE_PX / 2;
    schraube(svg, cx, y + 10, adernEingang?.[i], onSchraubeKlick, bauteilName);
    schraube(svg, cx, y + GERAET_H - 10, adernAusgang?.[i], onSchraubeKlick, bauteilName);
  }
  return breite;
}

function klemme(svg, { x, y, breite, hoehe, farben, aderEingang, aderAusgang, onSchraubeKlick, bauteilName }) {
  svg.appendChild(svgEl('rect', { x, y, width: breite, height: hoehe, fill: farben.gehaeuse, stroke: '#334155', 'stroke-width': 1 }));
  // Dezente linke Lichtkante zur klaren Modultrennung.
  svg.appendChild(svgEl('line', {
    x1: x + 1, y1: y + 1, x2: x + 1, y2: y + hoehe - 1,
    stroke: 'rgba(255, 255, 255, 0.28)', 'stroke-width': 1
  }));
  if (farben.header) {
    svg.appendChild(svgEl('rect', { x, y, width: breite, height: 10, fill: farben.header }));
    svg.appendChild(svgEl('line', {
      x1: x, y1: y + 10, x2: x + breite, y2: y + 10,
      stroke: 'rgba(15, 23, 42, 0.25)', 'stroke-width': 0.8
    }));
  } else {
    // Schlichte Mittelkerbe bei Reihenklemmen.
    svg.appendChild(svgEl('line', {
      x1: x + 2, y1: y + hoehe / 2, x2: x + breite - 2, y2: y + hoehe / 2,
      stroke: 'rgba(15, 23, 42, 0.22)', 'stroke-width': 1
    }));
  }
  const cx = x + breite / 2;
  schraube(svg, cx, y + 8, aderEingang, onSchraubeKlick, bauteilName);
  schraube(svg, cx, y + hoehe - 8, aderAusgang, onSchraubeKlick, bauteilName);
}

function findeAder(adern, funktion) {
  return adern?.find((a) => a.funktion === funktion);
}

export const SchaltkastenView = {
  render(anlage, container, onSchraubeKlick, onSchalterKlick, onPruefTaste) {
    const svg = svgEl('svg', {});
    container.innerHTML = '';
    container.appendChild(svg);

    // Ein Handle je Schalter-Bauteil (RCD/LS/Hauptschalter), mit dem
    // controller/app.js den Hebel auch PROGRAMMATISCH umschalten kann (z.B.
    // FI/RCD: Hebel öffnet automatisch nach erfolgreichem TEST) - siehe
    // zeichneSchalter() oben. Läuft über denselben `onSchalterKlick`-Pfad
    // wie ein echter Mausklick, keine zweite Zustandsquelle.
    const schalterHandles = new Map();

    const letzteReihenIndex = anlage.hutschienen.length + 1;
    const inhaltBreite = HUTSCHIENE_LAENGE;
    const inhaltHoehe = reihenMitteY(letzteReihenIndex) + GERAET_H / 2;
    const gesamtBreite = inhaltBreite + 2 * KASTEN_PADDING;
    const gesamtHoehe = inhaltHoehe + 2 * KASTEN_PADDING;

    const defs = svgEl('defs', {});
    const rahmenVerlauf = svgEl('linearGradient', { id: 'kasten-rahmen', x1: '0%', y1: '0%', x2: '0%', y2: '100%' });
    rahmenVerlauf.appendChild(svgEl('stop', { offset: '0%', 'stop-color': '#f4f6f9' }));
    rahmenVerlauf.appendChild(svgEl('stop', { offset: '100%', 'stop-color': '#dce2ea' }));
    defs.appendChild(rahmenVerlauf);

    const innenVerlauf = svgEl('linearGradient', { id: 'kasten-innen', x1: '0%', y1: '0%', x2: '0%', y2: '100%' });
    innenVerlauf.appendChild(svgEl('stop', { offset: '0%', 'stop-color': '#dce3ec' }));
    innenVerlauf.appendChild(svgEl('stop', { offset: '35%', 'stop-color': '#e8edf4' }));
    innenVerlauf.appendChild(svgEl('stop', { offset: '100%', 'stop-color': '#eef2f7' }));
    defs.appendChild(innenVerlauf);

    const schattenOben = svgEl('linearGradient', { id: 'kasten-schatten-oben', x1: '0%', y1: '0%', x2: '0%', y2: '100%' });
    schattenOben.appendChild(svgEl('stop', { offset: '0%', 'stop-color': 'rgba(15, 23, 42, 0.20)' }));
    schattenOben.appendChild(svgEl('stop', { offset: '100%', 'stop-color': 'rgba(15, 23, 42, 0)' }));
    defs.appendChild(schattenOben);

    const schattenLinks = svgEl('linearGradient', { id: 'kasten-schatten-links', x1: '0%', y1: '0%', x2: '100%', y2: '0%' });
    schattenLinks.appendChild(svgEl('stop', { offset: '0%', 'stop-color': 'rgba(15, 23, 42, 0.15)' }));
    schattenLinks.appendChild(svgEl('stop', { offset: '100%', 'stop-color': 'rgba(15, 23, 42, 0)' }));
    defs.appendChild(schattenLinks);

    const schraubeMetall = svgEl('radialGradient', { id: 'schraube-metall', cx: '38%', cy: '35%', r: '62%' });
    schraubeMetall.appendChild(svgEl('stop', { offset: '0%', 'stop-color': '#e2e8f0' }));
    schraubeMetall.appendChild(svgEl('stop', { offset: '65%', 'stop-color': '#b0b8c4' }));
    schraubeMetall.appendChild(svgEl('stop', { offset: '100%', 'stop-color': '#7c8594' }));
    defs.appendChild(schraubeMetall);
    svg.appendChild(defs);

    const kasten = svgEl('rect', {
      x: 0, y: 0, width: gesamtBreite, height: gesamtHoehe,
      rx: 6, fill: 'url(#kasten-rahmen)', stroke: '#64748b', 'stroke-width': 2
    });
    svg.appendChild(kasten);
    // Abgeschrägte Rahmenfase (Lichtkante außen, leichte Schräge zur Innenwand).
    svg.appendChild(svgEl('rect', {
      x: 2, y: 2, width: gesamtBreite - 4, height: gesamtHoehe - 4,
      rx: 5, fill: 'none', stroke: 'rgba(255, 255, 255, 0.85)', 'stroke-width': 1.2
    }));
    svg.appendChild(svgEl('rect', {
      x: 8.5, y: 8.5, width: gesamtBreite - 17, height: gesamtHoehe - 17,
      rx: 4.5, fill: 'none', stroke: '#cbd5e1', 'stroke-width': 3
    }));

    const innenRand = svgEl('rect', {
      x: 11, y: 11, width: gesamtBreite - 22, height: gesamtHoehe - 22,
      rx: 3.5, fill: 'url(#kasten-innen)', stroke: '#64748b', 'stroke-width': 1.25
    });
    svg.appendChild(innenRand);
    // Deutlicher, aber ruhiger Innenschatten oben und links für echte Schranktiefe.
    svg.appendChild(svgEl('rect', {
      x: 11.5, y: 11.5, width: gesamtBreite - 23, height: 12,
      rx: 3, fill: 'url(#kasten-schatten-oben)', 'pointer-events': 'none'
    }));
    svg.appendChild(svgEl('rect', {
      x: 11.5, y: 11.5, width: 10, height: gesamtHoehe - 23,
      rx: 3, fill: 'url(#kasten-schatten-links)', 'pointer-events': 'none'
    }));

    // Schild mit der Anlagenbezeichnung oben links (sim-3jr), über den
    // Reihenklemmen; der Prüfling überträgt sie in die Kopfdaten "Anlage".
    if (anlage.bezeichnung) zeichneAnlagenSchild(svg, anlage.bezeichnung);

    const g = svgEl('g', { transform: `translate(${KASTEN_PADDING}, ${KASTEN_PADDING})` });
    svg.appendChild(g);

    // Reihe 1: Reihenklemmen pro Stromkreis (L + N + PE)
    const reihe1Y = reihenMitteY(0) - RK_HOEHE / 2;
    zeichneHutschiene(g, 0);
    let x = 0;
    for (const hutschiene of anlage.hutschienen) {
      for (const gruppe of hutschiene.gruppen) {
        for (const sk of gruppe.stromkreise) {
          // Ausgangsseite (zur Endstelle) kommt aus sk.leitung - immer vorhanden.
          // lAusgangListe hat normalerweise ein Element, bei einem mehrpoligen
          // LS (siehe testcase_05) eines pro Phase (L1/L2/L3).
          const adern = sk.leitung?.adern ?? [];
          const lAusgangListe = adern.filter((a) => a.funktion.startsWith('L'));
          const nAusgang = findeAder(adern, 'N');
          const peAusgang = findeAder(adern, 'PE');

          // Eingangsseite kann abweichen (z.B. PE-Reihenklemme ohne eigenes
          // Zubringerkabel, siehe reihenklemmen_eingang in generate_anlage.js).
          // Fällt PRO FELD (bzw. pro Phase bei `l`) auf die Ausgangsseite
          // zurück - nicht nur, wenn das ganze `reihenklemmen_eingang`-Objekt
          // fehlt (ältere/handgeschriebene anlage.json ohne Netzplan-Ursprung),
          // sondern auch, wenn ein einzelnes Feld darin `null` ist (z.B. PE
          // ohne eigenes Zubringerkabel - elektrisch trotzdem erreichbar über
          // den Hutschienen-Bond, die Schraube muss also trotzdem klickbar sein).
          const eingang = sk.reihenklemmen_eingang;
          const lEingangListe = lAusgangListe.map((lAusgang, i) => eingang?.l?.[i] ?? lAusgang);
          const nEingang = eingang?.n ?? nAusgang;
          const peEingang = eingang?.pe ?? peAusgang;

          // Eine Reihenklemme pro L-Phase (bei einem mehrpoligen LS also
          // mehrere nebeneinander - bewusst normale, einzelne Reihenklemmen
          // statt eines neuen Mehrphasen-Bauteils, siehe KONZEPT.md).
          // Bauteilnamen exakt nach der bauteile.md-Konvention rekonstruiert
          // (siehe generate_anlage.js: Suffix nur bei mehr als einer Phase) -
          // gebraucht vom Schraubendreher-Werkzeug, um die richtige Kante im
          // Verbindungsgraphen zu finden.
          lAusgangListe.forEach((lAusgang, i) => {
            const suffix = lAusgangListe.length > 1 ? lAusgang.funktion.replace('L', '') : '';
            klemme(g, { x, y: reihe1Y, breite: RK_BREITE, hoehe: RK_HOEHE, farben: { gehaeuse: FARBEN.reihenklemme_l }, aderEingang: lEingangListe[i], aderAusgang: lAusgang, onSchraubeKlick, bauteilName: `Reihenklemme_L${suffix}_${sk.bezeichnung}` });
            x += RK_BREITE;
          });
          klemme(g, { x, y: reihe1Y, breite: RK_BREITE, hoehe: RK_HOEHE, farben: { gehaeuse: FARBEN.reihenklemme_n }, aderEingang: nEingang, aderAusgang: nAusgang, onSchraubeKlick, bauteilName: `Reihenklemme_N_${sk.bezeichnung}` });
          x += RK_BREITE;
          klemme(g, { x, y: reihe1Y, breite: RK_BREITE, hoehe: RK_HOEHE, farben: { gehaeuse: FARBEN.reihenklemme_pe }, aderEingang: peEingang, aderAusgang: peAusgang, onSchraubeKlick, bauteilName: `Reihenklemme_PE_${sk.bezeichnung}` });
          x += RK_BREITE;
        }
      }
    }
    zeichneHutschienenMesspunkt(g, 0, anlage.hutschiene_reihenklemmen, onSchraubeKlick);

    // Reihe 2..n: pro Hutschiene alle ihre Gruppen (RCD + LS) nebeneinander
    anlage.hutschienen.forEach((hutschiene, i) => {
      const reihenIndex = i + 1;
      const rowY = reihenMitteY(reihenIndex) - GERAET_H / 2;
      zeichneHutschiene(g, reihenIndex);
      let gx = 0;
      for (const gruppe of hutschiene.gruppen) {
        if (gruppe.rcd) {
          // Zweizeiliges Label: Typ+Fehlerstrom (z.B. "A 30mA"), darunter der
          // Nennstrom (z.B. "40A") - reale RCDs sind immer mit beiden Werten
          // beschriftet, siehe KONZEPT.md "AFDD" für den Array-Label-Mechanismus.
          gx += geraet(g, {
            x: gx, y: rowY, teAnzahl: gruppe.rcd.te, farben: FARBEN.rcd,
            label: [`${gruppe.rcd.typ} ${gruppe.rcd.in_ma}mA`, `${gruppe.rcd.nennstrom_a}A`],
            adernEingang: gruppe.rcd.eingang.leitung.adern,
            adernAusgang: gruppe.rcd.ausgang.leitung.adern,
            onSchraubeKlick, schalterTyp: 'rcd', bauteilName: gruppe.rcd.name, onSchalterKlick, schalterHandles, onPruefTaste,
            kennzeichen: gruppe.rcd.kennzeichen,
            schaltvermoegenKa: gruppe.rcd.schaltvermoegen_ka
          });
        }
        for (const sk of gruppe.stromkreise) {
          const ls = sk.ls;
          // "LS mit AFDD"-Kombigerät (siehe KONZEPT.md "AFDD") und RCBO
          // (KONZEPT.md "RCBO"): baulich wie ein RCD (schalterTyp 'rcd' statt
          // 'einfach'), Aufschrift zweizeilig: LS-Charakteristik + Nennstrom,
          // darunter "AFDD" bzw. RCD-Typ + Fehlerstrom. Der RCBO hat die
          // Prüftaste T wie ein RCD.
          const zweiteZeile = ls.rcbo ? `${ls.rcbo.typ} ${ls.rcbo.in_ma}mA` : ls.afdd ? 'AFDD' : null;
          gx += geraet(g, {
            x: gx, y: rowY, teAnzahl: ls.te, farben: FARBEN.ls,
            label: zweiteZeile ? [`${ls.char}${ls.in}`, zweiteZeile] : `${ls.char}${ls.in}`,
            adernEingang: ls.eingang.leitung.adern,
            adernAusgang: ls.ausgang.leitung.adern,
            onSchraubeKlick, schalterTyp: zweiteZeile ? 'rcd' : 'einfach', bauteilName: ls.name, onSchalterKlick, schalterHandles,
            onPruefTaste: ls.rcbo ? onPruefTaste : undefined,
            kennzeichen: ls.kennzeichen,
            schaltvermoegenKa: ls.schaltvermoegen_ka
          });
        }
      }
      // Eigene PE-Klemme dieser Hutschiene (sim-kfb), per Ader von der unteren
      // PE-Klemme versorgt; sie gibt der Hutschiene PE-Potential.
      if (hutschiene.pe_klemme) {
        klemme(g, {
          x: gx, y: reihenMitteY(reihenIndex) - RK_HOEHE / 2, breite: KLEMME_BREITE, hoehe: RK_HOEHE, farben: FARBEN.pe_klemme,
          aderEingang: hutschiene.pe_klemme.eingang.leitung.adern[0],
          aderAusgang: hutschiene.pe_klemme.ausgang.leitung.adern[0],
          onSchraubeKlick, bauteilName: hutschiene.pe_klemme.name
        });
        gx += KLEMME_BREITE;
      }
      zeichneHutschienenMesspunkt(g, reihenIndex, hutschiene, onSchraubeKlick);
    });

    // Letzte Reihe: Hauptsicherung + L-Klemme + N-Klemme + PE-Klemme
    const letzteY = reihenMitteY(letzteReihenIndex) - GERAET_H / 2;
    const letzteKlemmeY = reihenMitteY(letzteReihenIndex) - RK_HOEHE / 2;
    zeichneHutschiene(g, letzteReihenIndex);
    const hs = anlage.hauptsicherung;
    let hx = geraet(g, {
      x: 0, y: letzteY, teAnzahl: hs.te, farben: FARBEN.hauptschalter,
      label: `${hs.in}A`,
      adernEingang: hs.eingang.leitung.adern,
      adernAusgang: hs.ausgang.leitung.adern,
      onSchraubeKlick, schalterTyp: 'einfach', bauteilName: hs.name, onSchalterKlick, schalterHandles,
      kennzeichen: hs.kennzeichen
    });
    for (const feld of ['l1_klemme', 'l2_klemme', 'l3_klemme']) {
      if (anlage[feld]) {
        // Bauteilname exakt nach bauteile.md-Konvention (z.B. "L1-Klemme").
        const bauteilName = `${feld.replace('_klemme', '').toUpperCase()}-Klemme`;
        klemme(g, {
          x: hx, y: letzteKlemmeY, breite: KLEMME_BREITE, hoehe: RK_HOEHE, farben: FARBEN.l_klemme,
          aderEingang: anlage[feld].eingang.leitung.adern[0],
          aderAusgang: anlage[feld].ausgang.leitung.adern[0],
          onSchraubeKlick, bauteilName
        });
        hx += KLEMME_BREITE;
      }
    }
    if (anlage.l_klemme) {
      klemme(g, {
        x: hx, y: letzteKlemmeY, breite: KLEMME_BREITE, hoehe: RK_HOEHE, farben: FARBEN.l_klemme,
        aderEingang: anlage.l_klemme.eingang.leitung.adern[0],
        aderAusgang: anlage.l_klemme.ausgang.leitung.adern[0],
        onSchraubeKlick, bauteilName: 'L-Klemme'
      });
      hx += KLEMME_BREITE;
    }
    if (anlage.n_klemme) {
      klemme(g, {
        x: hx, y: letzteKlemmeY, breite: KLEMME_BREITE, hoehe: RK_HOEHE, farben: FARBEN.n_klemme,
        aderEingang: anlage.n_klemme.eingang.leitung.adern[0],
        aderAusgang: anlage.n_klemme.ausgang.leitung.adern[0],
        onSchraubeKlick, bauteilName: 'N-Klemme'
      });
      hx += KLEMME_BREITE;
    }
    if (anlage.pe_klemme) {
      klemme(g, {
        x: hx, y: letzteKlemmeY, breite: KLEMME_BREITE, hoehe: RK_HOEHE, farben: FARBEN.pe_klemme,
        aderEingang: anlage.pe_klemme.eingang.leitung.adern[0],
        aderAusgang: anlage.pe_klemme.ausgang.leitung.adern[0],
        onSchraubeKlick, bauteilName: 'PE-Klemme'
      });
      hx += KLEMME_BREITE;
    }
    zeichneHutschienenMesspunkt(g, letzteReihenIndex, anlage.hutschiene_hauptschalter, onSchraubeKlick);

    svg.setAttribute('width', gesamtBreite);
    svg.setAttribute('height', gesamtHoehe);
    svg.setAttribute('viewBox', `0 0 ${gesamtBreite} ${gesamtHoehe}`);

    return { svg, schalterHandles };
  }
};

export {
  TE_PX,
  GERAET_H,
  RK_BREITE,
  RK_HOEHE,
  KLEMME_BREITE,
  FARBEN as SCHALTKASTEN_FARBEN,
  schraube,
  geraet,
  klemme,
  findeAder,
  zeichneSchaltvermoegen
};
