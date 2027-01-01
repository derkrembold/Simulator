const SVG_NS = 'http://www.w3.org/2000/svg';

// Maßstab wie beim Unterverteiler (view/schaltkasten.js): 1 mm = 2 px.
// Außenmaß Zählerschrank nach VDE-AR-N 4100: 50 cm x 105 cm = 1000 x 2100 px.
const MM = 2;
const SCHRANK_BREITE = 500 * MM;
const SCHRANK_HOEHE = 1050 * MM;

const RAHMEN_RAND = 16;
const FELD_ABSTAND = 8;

// Feldhöhen von oben nach unten (VDE-AR-N 4100, sim-q8h.1):
// BKE:       AAR 30 cm | RfZ 15 cm | ZF 30 cm | NAR 30 cm
// Dreipunkt: AAR 30 cm | ZF/RfZ 45 cm           | NAR 30 cm
const AAR_HOEHE = 300 * MM;
const RFZ_HOEHE = 150 * MM;
const ZF_HOEHE = 300 * MM;
const NAR_HOEHE = 300 * MM;

// Hutschienen im AAR: zwei durchgehende Schienen, je 24 TE ohne Mittelsteg.
const TE_PX = 36;
const HUTSCHIENE_TE = 24;
const HUTSCHIENE_LAENGE = HUTSCHIENE_TE * TE_PX; // 864 px
const HUTSCHIENE_HOEHE = 70;
const HUTSCHIENE_FLANSCH_HOEHE = 10;
const HUTSCHIENE_KANTE_HOEHE = 3;
const HUTSCHIENE_LOCH_BREITE = 22;
const HUTSCHIENE_LOCH_HOEHE = 8;
const HUTSCHIENE_LOCH_ABSTAND = 36;
const HUTSCHIENE_LOCH_START_X = 14;

// HLAK (Hauptleitungsabzweigklemmen, sim-q8h.5): 5 Einzelklemmen à ~1,2 TE
// (44 px, zusammen 220 px ≈ 6,1 TE) auf der unteren AAR-Hutschiene.
// Kompakt ohne Beschriftungsfelder über/unter den Schrauben (wie UV-Klemmen).
const HLAK_BREITE = 44;
const HLAK_HOEHE = 124;
const HLAK_STREIFEN_H = 5;
const HLAK_SCHRAUBE_SPALTEN = [13, 31];
const HLAK_EINGANG_REIHEN = [18, 42];
const HLAK_ABGANG_REIHEN = [82, 106];

const HLAK_STANDARD_FARBEN = {
  L1: 'braun',
  L2: 'schwarz',
  L3: 'grau',
  N: 'blau',
  PE: 'grün-gelb'
};

const HLAK_STIL = {
  L1: { gehaeuse: '#d8dde4', kappe: '#7c8594' },
  L2: { gehaeuse: '#d8dde4', kappe: '#7c8594' },
  L3: { gehaeuse: '#d8dde4', kappe: '#7c8594' },
  N:  { gehaeuse: '#3b66c4', kappe: '#264796' },
  PE: { gehaeuse: '#3a9b4e', kappe: '#236e33', gnge: true }
};

const FARBEN = {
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
  },
  feldLeer: '#f1f5f9',
  feldAar: '#e6ebf2',
  feldKontur: '#94a3b8',
  feldTitel: '#1e293b',
  feldText: '#475569',
  feldMass: '#64748b'
};

function svgEl(tag, attrs = {}) {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  return el;
}

function kreisPfad(cx, cy, r) {
  return `M ${cx - r} ${cy} a ${r} ${r} 0 1 0 ${2 * r} 0 a ${r} ${r} 0 1 0 ${-2 * r} 0`;
}

// Schraube im Stil von view/schaltkasten.js (Klemmen-Schacht, Metallkopf,
// Schlitz). Trägt data-bauteil, data-netz und data-schraube (e1..e4 / a1..a4)
// für das gezielte Lösen einzelner HLAK-Schrauben im Schraubendreher-Modus.
function zeichneHlakSchraube(parent, { x, y, ader, bauteilName, schraubeId, onSchraubeKlick }) {
  parent.appendChild(svgEl('path', {
    d: kreisPfad(x, y, 5.0), fill: '#2b3440', 'pointer-events': 'none'
  }));
  parent.appendChild(svgEl('path', {
    d: `M ${x - 4.5} ${y} a 4.5 4.5 0 0 1 9 0`,
    fill: 'none', stroke: 'rgba(0, 0, 0, 0.45)', 'stroke-width': 1.2, 'pointer-events': 'none'
  }));
  const attrs = {
    cx: x, cy: y, r: 3.8,
    fill: 'url(#zs-schraube-metall)',
    'data-bauteil': bauteilName,
    'data-schraube': schraubeId,
    'data-querschnitt': ader.querschnitt_mm2,
    'data-farbe': ader.farbe
  };
  if (ader.netz) attrs['data-netz'] = ader.netz;

  const kreis = svgEl('circle', attrs);
  if (onSchraubeKlick) {
    kreis.style.cursor = 'pointer';
    kreis.addEventListener('click', (ev) => {
      ev.stopPropagation();
      onSchraubeKlick(ader, ev.clientX, ev.clientY, kreis);
    });
  }
  parent.appendChild(kreis);
  parent.appendChild(svgEl('path', {
    d: `M ${x - 2} ${y - 1.3} L ${x + 2} ${y + 1.3}`,
    stroke: '#334155', 'stroke-width': 1.1, 'stroke-linecap': 'round', 'pointer-events': 'none'
  }));
  return kreis;
}

// Zeichnet die 5 Hauptleitungsabzweigklemmen (HLAK: L1, L2, L3, N, PE, 16 mm²)
// auf der unteren AAR-Hutschiene (sim-q8h.5). Ohne gezeichnete Leitungen und
// ohne Textfelder (Kabeldaten erscheinen wie bei der UV über die Popups).
function zeichneHlak(parent, { x0, mitteY, hlak, onSchraubeKlick }) {
  const klemmen = hlak?.klemmen ?? [];
  if (klemmen.length === 0) return;

  const y0 = Math.round(mitteY - HLAK_HOEHE / 2);
  const querschnitt = hlak.querschnitt_mm2 ?? 16;
  const g = svgEl('g', { 'data-hlak': hlak.name ?? 'HLAK' });

  // Einzelne Klemmenblöcke
  klemmen.forEach((klemme, i) => {
    const kx = x0 + i * HLAK_BREITE;
    const funktion = klemme.funktion;
    const farbe = klemme.farbe ?? HLAK_STANDARD_FARBEN[funktion] ?? 'grau';
    const stil = HLAK_STIL[funktion] ?? HLAK_STIL.L3;
    const bauteilName = `HLAK_${funktion}`;
    const kg = svgEl('g', { 'data-hlak-klemme': bauteilName });

    // Grundkörper + schmaler Farbabschluss oben und unten
    kg.appendChild(svgEl('rect', {
      x: kx, y: y0, width: HLAK_BREITE, height: HLAK_HOEHE,
      fill: stil.gehaeuse, stroke: '#334155', 'stroke-width': 1
    }));
    kg.appendChild(svgEl('rect', {
      x: kx, y: y0, width: HLAK_BREITE, height: HLAK_STREIFEN_H,
      fill: stil.kappe
    }));
    kg.appendChild(svgEl('rect', {
      x: kx, y: y0 + HLAK_HOEHE - HLAK_STREIFEN_H, width: HLAK_BREITE, height: HLAK_STREIFEN_H,
      fill: stil.kappe
    }));
    if (stil.gnge) {
      kg.appendChild(svgEl('rect', {
        x: kx + 1, y: y0 + HLAK_STREIFEN_H - 2, width: HLAK_BREITE - 2, height: 2,
        fill: '#facc15', 'pointer-events': 'none'
      }));
      kg.appendChild(svgEl('rect', {
        x: kx + 1, y: y0 + HLAK_HOEHE - HLAK_STREIFEN_H, width: HLAK_BREITE - 2, height: 2,
        fill: '#facc15', 'pointer-events': 'none'
      }));
    }

    // Lichtkante links zur sauberen Trennung der 5 Blöcke
    kg.appendChild(svgEl('line', {
      x1: kx + 1, y1: y0 + 1, x2: kx + 1, y2: y0 + HLAK_HOEHE - 1,
      stroke: 'rgba(255, 255, 255, 0.32)', 'stroke-width': 1, 'pointer-events': 'none'
    }));

    // Schmaler Trennsteg zwischen Eingangs- (oben) und Abgangsseite (unten)
    const trennY = y0 + HLAK_HOEHE / 2;
    kg.appendChild(svgEl('rect', {
      x: kx + 2, y: trennY - 5, width: HLAK_BREITE - 4, height: 10,
      fill: 'rgba(15, 23, 42, 0.10)', stroke: 'rgba(15, 23, 42, 0.22)', 'stroke-width': 0.8,
      'pointer-events': 'none'
    }));

    // Außenrahmen erneut ziehen für saubere Kanten über den Farbstreifen
    kg.appendChild(svgEl('rect', {
      x: kx, y: y0, width: HLAK_BREITE, height: HLAK_HOEHE,
      fill: 'none', stroke: '#334155', 'stroke-width': 1, 'pointer-events': 'none'
    }));

    const aderEingang = {
      funktion,
      farbe,
      querschnitt_mm2: querschnitt,
      netz: klemme.eingang?.netz ?? null
    };
    const aderAbgang = {
      funktion,
      farbe,
      querschnitt_mm2: querschnitt,
      netz: klemme.abgang?.netz ?? null
    };

    // 8 Einzelschrauben (4 Reihen x 2 Spalten): e1..e4 oben, a1..a4 unten.
    // Im Schraubendreher-Modus direkt klickbar (Messflächen darüber erhalten
    // dann pointer-events: none via CSS).
    const eingangSchrauben = [];
    let nr = 1;
    for (const ry of HLAK_EINGANG_REIHEN) {
      for (const sx of HLAK_SCHRAUBE_SPALTEN) {
        eingangSchrauben.push(zeichneHlakSchraube(kg, {
          x: kx + sx, y: y0 + ry,
          ader: aderEingang,
          bauteilName,
          schraubeId: `e${nr++}`,
          onSchraubeKlick
        }));
      }
    }
    const abgangSchrauben = [];
    nr = 1;
    for (const ry of HLAK_ABGANG_REIHEN) {
      for (const sx of HLAK_SCHRAUBE_SPALTEN) {
        abgangSchrauben.push(zeichneHlakSchraube(kg, {
          x: kx + sx, y: y0 + ry,
          ader: aderAbgang,
          bauteilName,
          schraubeId: `a${nr++}`,
          onSchraubeKlick
        }));
      }
    }

    // Gemeinsame Klick-/Messfläche je Eingangs- und Abgangsseite (gleiches
    // Potential der 4 Schrauben einer Seite, Entscheidung Mensch 2027-01-01).
    // Übergibt direkt die belegte Schraube (e1 oben links bzw. a3 unten links)
    // an onSchraubeKlick, damit die Messspitze exakt dort sitzt UND die
    // gegenseitige Sperre mit dem Schraubendreher in controller/app.js greift.
    for (const [seite, sy, zielSchraube, ader] of [
      ['eingang', y0 + 6, eingangSchrauben[0], aderEingang],
      ['abgang', y0 + 68, abgangSchrauben[2], aderAbgang]
    ]) {
      const flaecheAttrs = {
        x: kx + 3, y: sy, width: HLAK_BREITE - 6, height: 50, rx: 3,
        fill: 'transparent',
        'data-hlak-seite': seite,
        'data-bauteil': bauteilName,
        'data-querschnitt': ader.querschnitt_mm2,
        'data-farbe': ader.farbe
      };
      if (ader.netz) flaecheAttrs['data-netz'] = ader.netz;
      const flaeche = svgEl('rect', flaecheAttrs);
      if (onSchraubeKlick) {
        flaeche.style.cursor = 'pointer';
        flaeche.addEventListener('click', (ev) => {
          ev.stopPropagation();
          onSchraubeKlick(ader, ev.clientX, ev.clientY, zielSchraube);
        });
      }
      kg.appendChild(flaeche);
    }

    g.appendChild(kg);
  });

  parent.appendChild(g);
}

// DIN-Hutschiene (Profil TH 35), optisch passend zu view/schaltkasten.js.
function zeichneHutschiene(parent, x0, mitteY, laenge, index) {
  const y0 = mitteY - HUTSCHIENE_HOEHE / 2;
  const f = FARBEN.hutschiene;
  const g = svgEl('g', { 'data-hutschiene': `aar-${index}` });

  g.appendChild(svgEl('rect', {
    x: x0, y: y0,
    width: laenge, height: HUTSCHIENE_HOEHE,
    fill: f.kanal, stroke: f.kontur, 'stroke-width': 1
  }));

  // Oberer Flansch mit Lichtkante und Schattenband in den Mittelkanal
  g.appendChild(svgEl('rect', {
    x: x0 + 0.5, y: y0 + 0.5,
    width: laenge - 1, height: HUTSCHIENE_FLANSCH_HOEHE - 0.5,
    fill: f.flanschOben
  }));
  g.appendChild(svgEl('line', {
    x1: x0 + 1, x2: x0 + laenge - 1, y1: y0 + 1.5, y2: y0 + 1.5,
    stroke: f.glanz, 'stroke-width': 1
  }));
  g.appendChild(svgEl('rect', {
    x: x0 + 0.5, y: y0 + HUTSCHIENE_FLANSCH_HOEHE,
    width: laenge - 1, height: HUTSCHIENE_KANTE_HOEHE,
    fill: f.schatten
  }));
  g.appendChild(svgEl('line', {
    x1: x0 + 0.5, x2: x0 + laenge - 0.5,
    y1: y0 + HUTSCHIENE_FLANSCH_HOEHE, y2: y0 + HUTSCHIENE_FLANSCH_HOEHE,
    stroke: f.kontur, 'stroke-width': 1
  }));

  // Unterer Flansch mit Schatten- und Lichtkante
  const untererFlanschY = y0 + HUTSCHIENE_HOEHE - HUTSCHIENE_FLANSCH_HOEHE;
  g.appendChild(svgEl('rect', {
    x: x0 + 0.5, y: untererFlanschY - HUTSCHIENE_KANTE_HOEHE,
    width: laenge - 1, height: HUTSCHIENE_KANTE_HOEHE,
    fill: f.aufhellung
  }));
  g.appendChild(svgEl('rect', {
    x: x0 + 0.5, y: untererFlanschY,
    width: laenge - 1, height: HUTSCHIENE_FLANSCH_HOEHE - 0.5,
    fill: f.flanschUnten
  }));
  g.appendChild(svgEl('line', {
    x1: x0 + 0.5, x2: x0 + laenge - 0.5,
    y1: untererFlanschY, y2: untererFlanschY,
    stroke: f.kontur, 'stroke-width': 1
  }));

  // Gestanzte Langlöcher über die gesamte 24-TE-Länge
  const lochY = mitteY - HUTSCHIENE_LOCH_HOEHE / 2;
  for (let lx = HUTSCHIENE_LOCH_START_X; lx + HUTSCHIENE_LOCH_BREITE <= laenge - 14; lx += HUTSCHIENE_LOCH_ABSTAND) {
    g.appendChild(svgEl('rect', {
      x: x0 + lx, y: lochY,
      width: HUTSCHIENE_LOCH_BREITE, height: HUTSCHIENE_LOCH_HOEHE,
      rx: HUTSCHIENE_LOCH_HOEHE / 2,
      fill: f.loch, stroke: f.lochKontur, 'stroke-width': 1
    }));
  }

  parent.appendChild(g);
}

function zeichneAnlagenSchild(svg, x, y, text) {
  const hoehe = 26;
  const breite = Math.round(text.length * 8 + 20);
  const g = svgEl('g', { 'data-anlagen-schild': text });
  g.appendChild(svgEl('rect', {
    x, y, width: breite, height: hoehe, rx: 2,
    fill: '#ffffff', stroke: '#64748b', 'stroke-width': 1.2
  }));
  const t = svgEl('text', {
    x: x + breite / 2, y: y + hoehe / 2 + 4.5,
    'text-anchor': 'middle', 'font-size': 13, 'font-weight': '600', fill: '#1e293b'
  });
  t.textContent = text;
  g.appendChild(t);
  svg.appendChild(g);
}

function zeichneFeldKopf(parent, { x, y, breite, kurz, untertitel, hoeheCm }) {
  const titel = svgEl('text', {
    x: x + 18, y: y + 28,
    'font-size': 16, 'font-weight': '700', fill: FARBEN.feldTitel
  });
  titel.textContent = kurz;
  parent.appendChild(titel);

  const sub = svgEl('text', {
    x: x + 18 + kurz.length * 10.5 + 10, y: y + 28,
    'font-size': 13, 'font-weight': '500', fill: FARBEN.feldText
  });
  sub.textContent = untertitel;
  parent.appendChild(sub);

  const mass = svgEl('text', {
    x: x + breite - 18, y: y + 28,
    'text-anchor': 'end', 'font-size': 12.5, 'font-weight': '500', fill: FARBEN.feldMass
  });
  mass.textContent = `${hoeheCm} cm`;
  parent.appendChild(mass);
}

function zeichneLeeresFeld(parent, { id, x, y, breite, hoehe, kurz, untertitel, hoeheCm, hinweis }) {
  const g = svgEl('g', { 'data-feld': id });

  g.appendChild(svgEl('rect', {
    x, y, width: breite, height: hoehe, rx: 3,
    fill: FARBEN.feldLeer, stroke: FARBEN.feldKontur, 'stroke-width': 1.25
  }));
  // Zarte Trennlinie unter dem Feldkopf
  g.appendChild(svgEl('line', {
    x1: x + 14, y1: y + 40, x2: x + breite - 14, y2: y + 40,
    stroke: '#cbd5e1', 'stroke-width': 1
  }));

  zeichneFeldKopf(g, { x, y, breite, kurz, untertitel, hoeheCm });

  if (hinweis) {
    const t = svgEl('text', {
      x: x + breite / 2, y: y + 40 + (hoehe - 40) / 2 + 5,
      'text-anchor': 'middle', 'font-size': 14, 'font-weight': '500', fill: '#64748b'
    });
    t.textContent = hinweis;
    g.appendChild(t);
  }

  parent.appendChild(g);
}

export const ZaehlerschrankView = {
  render(anlage, container, onSchraubeKlick) {
    container.innerHTML = '';

    const befestigung = anlage.zaehlerschrank?.befestigung === 'Dreipunkt' ? 'Dreipunkt' : 'BKE';
    const schalterHandles = new Map();

    const svg = svgEl('svg', {
      width: SCHRANK_BREITE,
      height: SCHRANK_HOEHE,
      viewBox: `0 0 ${SCHRANK_BREITE} ${SCHRANK_HOEHE}`,
      'data-schrank': 'hv',
      'data-befestigung': befestigung
    });
    container.appendChild(svg);

    const defs = svgEl('defs', {});
    const rahmenVerlauf = svgEl('linearGradient', { id: 'zs-rahmen', x1: '0%', y1: '0%', x2: '0%', y2: '100%' });
    rahmenVerlauf.appendChild(svgEl('stop', { offset: '0%', 'stop-color': '#f4f6f9' }));
    rahmenVerlauf.appendChild(svgEl('stop', { offset: '100%', 'stop-color': '#dce2ea' }));
    defs.appendChild(rahmenVerlauf);

    const innenVerlauf = svgEl('linearGradient', { id: 'zs-innen', x1: '0%', y1: '0%', x2: '0%', y2: '100%' });
    innenVerlauf.appendChild(svgEl('stop', { offset: '0%', 'stop-color': '#dce3ec' }));
    innenVerlauf.appendChild(svgEl('stop', { offset: '35%', 'stop-color': '#e8edf4' }));
    innenVerlauf.appendChild(svgEl('stop', { offset: '100%', 'stop-color': '#eef2f7' }));
    defs.appendChild(innenVerlauf);

    const schattenOben = svgEl('linearGradient', { id: 'zs-schatten-oben', x1: '0%', y1: '0%', x2: '0%', y2: '100%' });
    schattenOben.appendChild(svgEl('stop', { offset: '0%', 'stop-color': 'rgba(15, 23, 42, 0.20)' }));
    schattenOben.appendChild(svgEl('stop', { offset: '100%', 'stop-color': 'rgba(15, 23, 42, 0)' }));
    defs.appendChild(schattenOben);

    const schattenLinks = svgEl('linearGradient', { id: 'zs-schatten-links', x1: '0%', y1: '0%', x2: '100%', y2: '0%' });
    schattenLinks.appendChild(svgEl('stop', { offset: '0%', 'stop-color': 'rgba(15, 23, 42, 0.15)' }));
    schattenLinks.appendChild(svgEl('stop', { offset: '100%', 'stop-color': 'rgba(15, 23, 42, 0)' }));
    defs.appendChild(schattenLinks);

    const schraubeMetall = svgEl('radialGradient', { id: 'zs-schraube-metall', cx: '38%', cy: '35%', r: '62%' });
    schraubeMetall.appendChild(svgEl('stop', { offset: '0%', 'stop-color': '#e2e8f0' }));
    schraubeMetall.appendChild(svgEl('stop', { offset: '65%', 'stop-color': '#b0b8c4' }));
    schraubeMetall.appendChild(svgEl('stop', { offset: '100%', 'stop-color': '#7c8594' }));
    defs.appendChild(schraubeMetall);

    svg.appendChild(defs);

    // Äußeres Schrankgehäuse (CAD-/DIN-Look analog view/schaltkasten.js)
    svg.appendChild(svgEl('rect', {
      x: 0, y: 0, width: SCHRANK_BREITE, height: SCHRANK_HOEHE,
      rx: 6, fill: 'url(#zs-rahmen)', stroke: '#64748b', 'stroke-width': 2
    }));
    svg.appendChild(svgEl('rect', {
      x: 2, y: 2, width: SCHRANK_BREITE - 4, height: SCHRANK_HOEHE - 4,
      rx: 5, fill: 'none', stroke: 'rgba(255, 255, 255, 0.85)', 'stroke-width': 1.2
    }));
    svg.appendChild(svgEl('rect', {
      x: 8.5, y: 8.5, width: SCHRANK_BREITE - 17, height: SCHRANK_HOEHE - 17,
      rx: 4.5, fill: 'none', stroke: '#cbd5e1', 'stroke-width': 3
    }));
    svg.appendChild(svgEl('rect', {
      x: 11, y: 11, width: SCHRANK_BREITE - 22, height: SCHRANK_HOEHE - 22,
      rx: 3.5, fill: 'url(#zs-innen)', stroke: '#64748b', 'stroke-width': 1.25
    }));
    svg.appendChild(svgEl('rect', {
      x: 11.5, y: 11.5, width: SCHRANK_BREITE - 23, height: 12,
      rx: 3, fill: 'url(#zs-schatten-oben)', 'pointer-events': 'none'
    }));
    svg.appendChild(svgEl('rect', {
      x: 11.5, y: 11.5, width: 10, height: SCHRANK_HOEHE - 23,
      rx: 3, fill: 'url(#zs-schatten-links)', 'pointer-events': 'none'
    }));

    // Maßstäbliche Feldberechnung: Die Grenzen der vier (bzw. drei) Felder
    // entsprechen exakt 30 / 15 / 30 / 30 cm auf der 105-cm-Außenhöhe.
    const feldX = RAHMEN_RAND;
    const feldBreite = SCHRANK_BREITE - 2 * RAHMEN_RAND;

    const aarY = RAHMEN_RAND;
    const aarHoehe = AAR_HOEHE - RAHMEN_RAND - FELD_ABSTAND / 2;

    const narStart = AAR_HOEHE + RFZ_HOEHE + ZF_HOEHE;
    const narY = narStart + FELD_ABSTAND / 2;
    const narHoehe = NAR_HOEHE - RAHMEN_RAND - FELD_ABSTAND / 2;

    // 1. AAR (oberer Anschlussraum, 30 cm): zwei durchgehende 24-TE-Hutschienen
    const aarG = svgEl('g', { 'data-feld': 'aar' });
    aarG.appendChild(svgEl('rect', {
      x: feldX, y: aarY, width: feldBreite, height: aarHoehe, rx: 3,
      fill: FARBEN.feldAar, stroke: FARBEN.feldKontur, 'stroke-width': 1.25
    }));
    aarG.appendChild(svgEl('line', {
      x1: feldX + 14, y1: aarY + 40, x2: feldX + feldBreite - 14, y2: aarY + 40,
      stroke: '#cbd5e1', 'stroke-width': 1
    }));
    zeichneFeldKopf(aarG, {
      x: feldX, y: aarY, breite: feldBreite,
      kurz: 'AAR', untertitel: 'Oberer Anschlussraum · 2 × 24 TE', hoeheCm: 30
    });
    if (anlage.bezeichnung) {
      zeichneAnlagenSchild(aarG, feldX + 18, aarY + 48, anlage.bezeichnung);
    }

    const schieneX = Math.round((SCHRANK_BREITE - HUTSCHIENE_LAENGE) / 2);
    const schiene1Y = Math.round(aarY + 185);
    const schiene2Y = Math.round(aarY + 435);
    zeichneHutschiene(aarG, schieneX, schiene1Y, HUTSCHIENE_LAENGE, 1);
    zeichneHutschiene(aarG, schieneX, schiene2Y, HUTSCHIENE_LAENGE, 2);
    if (anlage.hlak) {
      zeichneHlak(aarG, { x0: schieneX, mitteY: schiene2Y, hlak: anlage.hlak, onSchraubeKlick });
    }
    svg.appendChild(aarG);

    // 2./3. RfZ und ZF (abhängig von zaehlerschrank.befestigung)
    if (befestigung === 'Dreipunkt') {
      const zfRfzY = AAR_HOEHE + FELD_ABSTAND / 2;
      const zfRfzHoehe = RFZ_HOEHE + ZF_HOEHE - FELD_ABSTAND;
      zeichneLeeresFeld(svg, {
        id: 'zf-rfz',
        x: feldX, y: zfRfzY, breite: feldBreite, hoehe: zfRfzHoehe,
        kurz: 'ZF / RfZ', untertitel: 'Zählerfeld (Dreipunktbefestigung)', hoeheCm: 45,
        hinweis: 'Leerfeld – Dreipunktzähler und Zusatzanwendungen folgen'
      });
    } else {
      const rfzY = AAR_HOEHE + FELD_ABSTAND / 2;
      const rfzHoehe = RFZ_HOEHE - FELD_ABSTAND;
      zeichneLeeresFeld(svg, {
        id: 'rfz',
        x: feldX, y: rfzY, breite: feldBreite, hoehe: rfzHoehe,
        kurz: 'RfZ', untertitel: 'Raum für Zusatzanwendungen', hoeheCm: 15,
        hinweis: 'Leerfeld – SMGW und Steuerbox folgen'
      });

      const zfY = AAR_HOEHE + RFZ_HOEHE + FELD_ABSTAND / 2;
      const zfHoehe = ZF_HOEHE - FELD_ABSTAND;
      zeichneLeeresFeld(svg, {
        id: 'zf',
        x: feldX, y: zfY, breite: feldBreite, hoehe: zfHoehe,
        kurz: 'ZF', untertitel: 'Zählerfeld (BKE)', hoeheCm: 30,
        hinweis: 'Leerfeld – Zählerplatz folgt'
      });
    }

    // 4. NAR (unterer Anschlussraum, 30 cm): keine Hutschienen, vorerst leer
    zeichneLeeresFeld(svg, {
      id: 'nar',
      x: feldX, y: narY, breite: feldBreite, hoehe: narHoehe,
      kurz: 'NAR', untertitel: 'Unterer Anschlussraum', hoeheCm: 30,
      hinweis: 'Leerfeld – 5 Sammelschienen und SLS folgen'
    });

    return { svg, schalterHandles };
  },

  // Leerer Platzhalter-Bereich für die spätere Haupterdungsschiene (HES)
  // außerhalb des Zählerschranks, zwischen Schrank und Messgerät (sim-q8h.2).
  // Reserviert die Höhe schon in Schritt 1, damit sich Messgerät und Werkzeuge
  // beim Einbau der HES nicht verschieben.
  renderHesPlatzhalter(container, breitePx = SCHRANK_BREITE) {
    container.innerHTML = '';
    container.hidden = false;
    const gesamtBreite = Number(breitePx);
    const gesamtHoehe = 140;
    const inset = 6;
    const svg = svgEl('svg', {
      width: gesamtBreite,
      height: gesamtHoehe,
      viewBox: `0 0 ${gesamtBreite} ${gesamtHoehe}`,
      'data-hes': 'leer'
    });
    svg.appendChild(svgEl('rect', {
      x: 0, y: 0, width: gesamtBreite, height: gesamtHoehe,
      rx: 6, fill: '#d6dbe3', stroke: '#888888', 'stroke-width': 2
    }));
    svg.appendChild(svgEl('rect', {
      x: inset, y: inset, width: gesamtBreite - 2 * inset, height: gesamtHoehe - 2 * inset,
      rx: 4, fill: '#e8ecf2', stroke: '#b4bcc8', 'stroke-width': 1.5
    }));
    const hinweis = svgEl('text', {
      x: gesamtBreite / 2, y: gesamtHoehe / 2 + 5,
      'text-anchor': 'middle', 'font-size': 15, 'font-weight': '500', fill: '#64748b'
    });
    hinweis.textContent = 'HES – Haupterdungsschiene (folgt)';
    svg.appendChild(hinweis);
    container.appendChild(svg);
  }
};
