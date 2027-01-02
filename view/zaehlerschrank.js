import {
  GERAET_H,
  RK_BREITE,
  RK_HOEHE,
  KLEMME_BREITE,
  SCHALTKASTEN_FARBEN,
  schraube,
  geraet,
  klemme,
  findeAder,
  zeichneSchaltvermoegen
} from './schaltkasten.js';

const SVG_NS = 'http://www.w3.org/2000/svg';

// Maßstab wie beim Unterverteiler (view/schaltkasten.js): 1 mm = 2 px.
// Dargestellt wird die linke Hälfte des 500 mm breiten Zählerschranks
// (Zählerplatz, 25 cm x 105 cm = 500 x 2100 px, Entscheidung Mensch sim-q8h.10).
const MM = 2;
const SCHRANK_BREITE = 250 * MM;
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

// Hutschienen im AAR: zwei Hutschienen à 12 TE im Abstand von 150 mm (300 px).
const TE_PX = 36;
const HUTSCHIENE_TE = 12;
const HUTSCHIENE_LAENGE = HUTSCHIENE_TE * TE_PX; // 432 px
const HUTSCHIENE_ABSTAND = 150 * MM;             // 300 px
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

// Verplombter NAR (sim-q8h.6): durchgehende Reihe herausnehmbarer Abdeckstreifen
// (45 mm = 90 px hoch) über die gesamte Feldbreite. SLS (81 mm = 162 px, 3
// einzelne Hebel wie zeichneSchalter() in view/schaltkasten.js) und SPD
// (53 mm = 106 px, neutraler Kombi-Ableiter Typ 1+2) sitzen bündig darin.
const NAR_STREIFEN_HOEHE = 45 * MM; // 90 px
const NAR_STREIFEN_TE = 18;         // 0,5 TE (9 mm) je Abdeckstreifen-Segment
const SLS_BREITE = 81 * MM;         // 162 px (4,5 TE)
const SPD_BREITE = 53 * MM;         // 106 px (~3 TE)

// Schalter-Geometrie exakt wie zeichneSchalter() in view/schaltkasten.js:
// feste weiße Box (bewegt sich nie), Hebel rotiert um 180° um die Box-Mitte.
const SCHALTER_BREITE = 26;
const SCHALTER_HOEHE = 36;
const SCHALTER_HEBEL_RAND = 4;
const SCHALTER_HEBEL_BALKEN_HOEHE = 4;
const SCHALTER_HEBEL_LINIEN_PADDING = 2;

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
  feldAar: '#e6ebf2',
  feldKontur: '#94a3b8'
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
// Attrappe (mittlere Schraubenreihen der HLAK): gleiche Optik, aber ohne
// Bauteil, Netz und Klick, darum weder lösbar noch Ziel einer Messspitze.
function zeichneHlakSchraube(parent, { x, y, ader, attrappe = false, bauteilName, schraubeId, onSchraubeKlick }) {
  parent.appendChild(svgEl('path', {
    d: kreisPfad(x, y, 5.0), fill: '#2b3440', 'pointer-events': 'none'
  }));
  parent.appendChild(svgEl('path', {
    d: `M ${x - 4.5} ${y} a 4.5 4.5 0 0 1 9 0`,
    fill: 'none', stroke: 'rgba(0, 0, 0, 0.45)', 'stroke-width': 1.2, 'pointer-events': 'none'
  }));
  const attrs = attrappe
    ? { cx: x, cy: y, r: 3.8, fill: 'url(#zs-schraube-metall)', 'data-schraube': schraubeId, 'data-attrappe': 'true' }
    : {
      cx: x, cy: y, r: 3.8,
      fill: 'url(#zs-schraube-metall)',
      'data-bauteil': bauteilName,
      'data-schraube': schraubeId,
      'data-querschnitt': ader.querschnitt_mm2,
      'data-farbe': ader.farbe
    };
  if (ader.netz && !attrappe) attrs['data-netz'] = ader.netz;

  const kreis = svgEl('circle', attrs);
  if (onSchraubeKlick && !attrappe) {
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

    // Eine Leitung je Schraube (Entscheidung Mensch 2027-01-01, sim-q8h.14):
    // Wirksam sind nur die äußeren Reihen, oben die Eingänge e1/e2, unten die
    // Ausgänge a3/a4; sie halten die erste und zweite Ader aus leitung.adern
    // (e1 Zählerleitung, a3 Hauptleitung zur UV, a4 Abgang im AAR). Eine
    // freie Schraube hat kein Netz, Lösen trennt dort nichts.
    const schraubenAder = (seite, i) => {
      const a = klemme[seite]?.leitung?.adern?.[i];
      if (a) return { funktion, farbe: a.farbe ?? farbe, querschnitt_mm2: a.querschnitt_mm2 ?? querschnitt, ...(a.kabeltyp ? { kabeltyp: a.kabeltyp } : {}), netz: a.netz ?? null };
      return { funktion, farbe, querschnitt_mm2: querschnitt, netz: i === 0 ? klemme[seite]?.netz ?? null : null };
    };
    // Ader der Messfläche einer Schraubenspalte (sim-q8h.19): links = e1/a3
    // (Index 0), rechts = e2/a4 (Index 1). Klemmt dort keine eigene Leitung
    // (freie Schraube, z.B. e2), misst die Fläche das Potential des
    // Klemmenkörpers (`klemme.netz`, sim-q8h.20; ältere Anlagen ohne Körper:
    // das Netz der Klemmenseite) und markiert `frei: true` (kein Popup bei
    // ausgeschaltetem Messgerät).
    const flaechenAder = (seite, spalte) => {
      const a = klemme[seite]?.leitung?.adern?.[spalte];
      if (a) {
        return {
          funktion,
          farbe: a.farbe ?? farbe,
          querschnitt_mm2: a.querschnitt_mm2 ?? querschnitt,
          ...(a.kabeltyp ? { kabeltyp: a.kabeltyp } : {}),
          netz: a.netz ?? null
        };
      }
      const hatAdern = Array.isArray(klemme[seite]?.leitung?.adern);
      const frei = hatAdern || spalte > 0;
      return {
        funktion,
        farbe,
        querschnitt_mm2: querschnitt,
        netz: (frei ? klemme.netz : null) ?? klemme[seite]?.netz ?? null,
        ...(frei ? { frei: true } : {})
      };
    };

    // 8 Einzelschrauben (4 Reihen x 2 Spalten): e1..e4 oben, a1..a4 unten.
    // Die beiden mittleren Reihen (e3/e4, a1/a2) sind Attrappen ohne Netz und
    // ohne Klick; im Mess- und Popup-Modus liegen die vier Spalten-Messflächen
    // darüber. Die wirksamen Schrauben sind im Schraubendreher-Modus direkt
    // klickbar (Messflächen darüber erhalten dann pointer-events: none via CSS).
    const eingangSchrauben = [];
    let nr = 1;
    HLAK_EINGANG_REIHEN.forEach((ry, reihe) => {
      HLAK_SCHRAUBE_SPALTEN.forEach((sx, spalte) => {
        eingangSchrauben.push(zeichneHlakSchraube(kg, {
          x: kx + sx, y: y0 + ry,
          ader: schraubenAder('eingang', spalte),
          attrappe: reihe === 1,
          bauteilName,
          schraubeId: `e${nr++}`,
          onSchraubeKlick
        }));
      });
    });
    const abgangSchrauben = [];
    nr = 1;
    HLAK_ABGANG_REIHEN.forEach((ry, reihe) => {
      HLAK_SCHRAUBE_SPALTEN.forEach((sx, spalte) => {
        abgangSchrauben.push(zeichneHlakSchraube(kg, {
          x: kx + sx, y: y0 + ry,
          ader: schraubenAder('abgang', spalte),
          attrappe: reihe === 0,
          bauteilName,
          schraubeId: `a${nr++}`,
          onSchraubeKlick
        }));
      });
    });

    // Vier Klick-/Messflächen je Klemme (sim-q8h.19): links/rechts je
    // Eingangs- und Abgangsseite (links immer vor rechts im DOM, damit
    // querySelector ohne Spaltenangabe wie bisher links trifft). Jede Fläche
    // deckt eine Spaltenhälfte (20 × 50 px) ab und übergibt ihre wirksame
    // Schraube (e1, e2, a3 oder a4) an onSchraubeKlick, damit Messspitze und
    // Schraubendreher-Sperre exakt auf dieser Schraube liegen.
    const flaecheBreite = 20;
    for (const [seite, spalteName, spalteIdx, fx, sy, zielSchraube] of [
      ['eingang', 'links', 0, kx + 2, y0 + 6, eingangSchrauben[0]],
      ['eingang', 'rechts', 1, kx + 22, y0 + 6, eingangSchrauben[1]],
      ['abgang', 'links', 0, kx + 2, y0 + 68, abgangSchrauben[2]],
      ['abgang', 'rechts', 1, kx + 22, y0 + 68, abgangSchrauben[3]]
    ]) {
      const ader = flaechenAder(seite, spalteIdx);
      const flaecheAttrs = {
        x: fx, y: sy, width: flaecheBreite, height: 50, rx: 3,
        fill: 'transparent',
        'data-hlak-seite': seite,
        'data-hlak-spalte': spalteName,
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

// Plombe (Draht + kleine Kunststoff-/Bleiplombe) auf verplombten Abdeckungen
// (RfZ, ZF, NAR).
function zeichnePlombe(parent, x, y) {
  const g = svgEl('g', { 'data-plombe': 'true', 'pointer-events': 'none' });
  // Verplombte Befestigungsschraube
  g.appendChild(svgEl('circle', {
    cx: x, cy: y, r: 6.5, fill: '#cbd5e1', stroke: '#475569', 'stroke-width': 1.1
  }));
  g.appendChild(svgEl('line', {
    x1: x - 3.5, y1: y - 2, x2: x + 3.5, y2: y + 2,
    stroke: '#334155', 'stroke-width': 1.2, 'stroke-linecap': 'round'
  }));
  // Plombendraht zur Plombe
  g.appendChild(svgEl('path', {
    d: `M ${x + 5} ${y + 2} C ${x + 14} ${y + 4}, ${x + 16} ${y + 12}, ${x + 22} ${y + 14}`,
    fill: 'none', stroke: '#64748b', 'stroke-width': 1.3
  }));
  // Plombenkörper (dezentes Rot/Orange-Siegel wie EVU-Plombe)
  g.appendChild(svgEl('circle', {
    cx: x + 26, cy: y + 16, r: 7.5, fill: '#b91c1c', stroke: '#7f1d1d', 'stroke-width': 1
  }));
  g.appendChild(svgEl('circle', {
    cx: x + 26, cy: y + 16, r: 4.2, fill: 'none', stroke: 'rgba(255, 255, 255, 0.55)', 'stroke-width': 0.9
  }));
  parent.appendChild(g);
}

// Geschlossene, verplombte Abdeckhaube für RfZ, ZF oder NAR.
function zeichneVerplombteAbdeckung(parent, { id, x, y, breite, hoehe }) {
  const g = svgEl('g', { 'data-feld': id, 'data-verplombt': 'true' });

  // Grundfläche der Abdeckung
  g.appendChild(svgEl('rect', {
    x, y, width: breite, height: hoehe, rx: 3,
    fill: '#e9eef4', stroke: '#64748b', 'stroke-width': 1.4
  }));
  // Dezente innere Prägekante (Kunststoff-Abdeckhaube)
  g.appendChild(svgEl('rect', {
    x: x + 6, y: y + 6, width: breite - 12, height: hoehe - 12, rx: 2.5,
    fill: '#f1f5f9', stroke: '#cbd5e1', 'stroke-width': 1
  }));

  // Unverplombte Ecken-Befestigung links + verplombte Schraube unten rechts
  for (const [sx, sy] of [[x + 22, y + hoehe - 22], [x + breite - 50, y + hoehe - 28]]) {
    if (sx === x + 22) {
      g.appendChild(svgEl('circle', {
        cx: sx, cy: sy, r: 5.5, fill: '#cbd5e1', stroke: '#64748b', 'stroke-width': 1
      }));
    } else {
      zeichnePlombe(g, sx, sy);
    }
  }

  parent.appendChild(g);
  return g;
}

// Angedeuteter Zähler hinter einem Sichtfenster im verplombten ZF (sim-q8h.6).
function zeichneZaehlerSichtfenster(parent, { x, y, breite, hoehe, befestigung, zaehler }) {
  const fensterW = 320;
  const fensterH = 260;
  const fx = Math.round(x + (breite - fensterW) / 2);
  const fy = Math.round(y + (hoehe - fensterH) / 2);

  const g = svgEl('g', { 'data-sichtfenster': 'zaehler' });
  // Fensterrahmen in der Abdeckung
  g.appendChild(svgEl('rect', {
    x: fx - 6, y: fy - 6, width: fensterW + 12, height: fensterH + 12, rx: 6,
    fill: '#cbd5e1', stroke: '#64748b', 'stroke-width': 1.2
  }));
  // Dunkler Innenraum hinter dem Glas
  g.appendChild(svgEl('rect', {
    x: fx, y: fy, width: fensterW, height: fensterH, rx: 4,
    fill: '#dce3ec', stroke: '#475569', 'stroke-width': 1.4
  }));

  // Schlichtes Zählergehäuse (neutral ohne Herstellerlogo)
  const zw = 220;
  const zh = 200;
  const zx = Math.round(fx + (fensterW - zw) / 2);
  const zy = Math.round(fy + (fensterH - zh) / 2);
  g.appendChild(svgEl('rect', {
    x: zx, y: zy, width: zw, height: zh, rx: 6,
    fill: '#f8fafc', stroke: '#475569', 'stroke-width': 1.4
  }));
  // Oberes Labelband
  g.appendChild(svgEl('rect', {
    x: zx + 1, y: zy + 1, width: zw - 2, height: 24, rx: 5,
    fill: '#e2e8f0'
  }));
  const typText = svgEl('text', {
    x: zx + zw / 2, y: zy + 17,
    'text-anchor': 'middle', 'font-size': 11, 'font-weight': '600', fill: '#334155'
  });
  typText.textContent = befestigung === 'Dreipunkt' ? 'Drehstromzähler (3-Punkt)' : 'eHZ (BKE)';
  g.appendChild(typText);

  // LCD-Display
  g.appendChild(svgEl('rect', {
    x: zx + 22, y: zy + 38, width: zw - 44, height: 52, rx: 3,
    fill: '#c8d6c3', stroke: '#475569', 'stroke-width': 1.2
  }));
  const stand = svgEl('text', {
    x: zx + zw - 30, y: zy + 72,
    'text-anchor': 'end', 'font-family': 'monospace', 'font-size': 17, 'font-weight': '700', fill: '#1e293b'
  });
  stand.textContent = '012485 kWh';
  g.appendChild(stand);

  // Optische Schnittstelle + Status-LED (dezente Details)
  g.appendChild(svgEl('circle', {
    cx: zx + zw - 34, cy: zy + 114, r: 10, fill: '#e2e8f0', stroke: '#64748b', 'stroke-width': 1
  }));
  g.appendChild(svgEl('circle', {
    cx: zx + 32, cy: zy + 114, r: 3.5, fill: '#ef4444'
  }));

  // Zählernummer-Schild (vom Prüfer durch das Sichtfenster ablesbar)
  const nummer = zaehler?.nummer ?? '1EMH0012345678';
  g.appendChild(svgEl('rect', {
    x: zx + 18, y: zy + 142, width: zw - 36, height: 34, rx: 2,
    fill: '#ffffff', stroke: '#94a3b8', 'stroke-width': 1
  }));
  const nrLabel = svgEl('text', {
    x: zx + 24, y: zy + 154,
    'font-size': 8.5, 'font-weight': '600', fill: '#64748b'
  });
  nrLabel.textContent = 'Zähler-Nr.';
  g.appendChild(nrLabel);
  const nrText = svgEl('text', {
    x: zx + zw / 2, y: zy + 170,
    'text-anchor': 'middle', 'font-family': 'monospace', 'font-size': 12.5, 'font-weight': '700',
    fill: '#0f172a', 'data-zaehler-nummer': nummer
  });
  nrText.textContent = nummer;
  g.appendChild(nrText);

  // Dezente Glas-Reflexion über das Sichtfenster
  g.appendChild(svgEl('path', {
    d: `M ${fx + 10} ${fy + 10} L ${fx + 110} ${fy + 10} L ${fx + 40} ${fy + fensterH - 10} L ${fx + 10} ${fy + fensterH - 10} Z`,
    fill: 'rgba(255, 255, 255, 0.18)', 'pointer-events': 'none'
  }));

  parent.appendChild(g);
}

// Einzelschalter-Hebel im Stil von zeichneSchalter() in view/schaltkasten.js:
// feste weiße Box (bewegt sich nie), Hebel dreht um 180° um die Box-Mitte.
function zeichneSlsHebel(parent, { mitteX, mitteY, schalterId, bauteilName, pol, onKlick, initialGeschlossen = true }) {
  const x = mitteX - SCHALTER_BREITE / 2;
  const boxY = mitteY - SCHALTER_HOEHE / 2;

  const g = svgEl('g', {
    'data-schalter': schalterId,
    'data-bauteil': bauteilName,
    'data-pol': pol
  });
  g.appendChild(svgEl('rect', {
    x, y: boxY, width: SCHALTER_BREITE, height: SCHALTER_HOEHE,
    fill: '#f5f5f5', stroke: '#555555', 'stroke-width': 1.2
  }));

  const hebelBreite = SCHALTER_BREITE - 2 * SCHALTER_HEBEL_RAND;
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

  parent.appendChild(g);

  return {
    setGeschlossen(neu) {
      if (neu === geschlossen) return;
      geschlossen = neu;
      hebelAnwenden();
      onKlick?.(geschlossen);
    }
  };
}

// Zeichnet einen zusammenhängenden Bereich aus Abdeckstreifen in der 45-mm-Reihe.
function zeichneAbdeckstreifen(parent, x, y, breite, hoehe) {
  if (breite <= 0) return;
  const g = svgEl('g', { 'data-abdeckstreifen': 'true', 'pointer-events': 'none' });
  g.appendChild(svgEl('rect', {
    x, y, width: breite, height: hoehe,
    fill: '#dde3ec', stroke: '#94a3b8', 'stroke-width': 1
  }));
  // Vertikale Trennfugen der einzelnen herausnehmbaren Streifen
  for (let sx = x + NAR_STREIFEN_TE; sx < x + breite - 4; sx += NAR_STREIFEN_TE) {
    g.appendChild(svgEl('line', {
      x1: sx, y1: y + 1, x2: sx, y2: y + hoehe - 1,
      stroke: '#b6c0cf', 'stroke-width': 0.9
    }));
  }
  // Dezente obere Lichtkante und untere Schattenkante der Streifenreihe
  g.appendChild(svgEl('line', {
    x1: x + 1, y1: y + 1.5, x2: x + breite - 1, y2: y + 1.5,
    stroke: 'rgba(255, 255, 255, 0.7)', 'stroke-width': 1
  }));
  g.appendChild(svgEl('line', {
    x1: x + 1, y1: y + hoehe - 1.5, x2: x + breite - 1, y2: y + hoehe - 1.5,
    stroke: 'rgba(15, 23, 42, 0.12)', 'stroke-width': 1
  }));
  parent.appendChild(g);
}

// SLS-Front (81 x 45 mm = 162 x 90 px, weiß) mit 3 einzeln schaltbaren Hebeln.
function zeichneSls(parent, { x, y, sls, onSchalterKlick, schalterHandles }) {
  const bauteilName = sls.name ?? 'SLS';
  const char = sls.charakteristik ?? 'E';
  const nennstrom = sls.nennstrom_a ?? 35;
  const g = svgEl('g', { 'data-sls': bauteilName });

  // Weißes Gehäuse bündig in der 45-mm-Reihe
  g.appendChild(svgEl('rect', {
    x, y, width: SLS_BREITE, height: NAR_STREIFEN_HOEHE,
    fill: '#f1f4f8', stroke: '#334155', 'stroke-width': 1.2
  }));
  // Dezente Pol-Trennlinien (3 Pole à 54 px)
  const polBreite = SLS_BREITE / 3;
  for (let i = 1; i < 3; i++) {
    const px = x + i * polBreite;
    g.appendChild(svgEl('line', {
      x1: px, y1: y + 1, x2: px, y2: y + NAR_STREIFEN_HOEHE - 1,
      stroke: 'rgba(15, 23, 42, 0.16)', 'stroke-width': 0.9
    }));
  }

  // Aufdruck Charakteristik + Bemessungsstrom (z.B. "E 35")
  const aufdruck = svgEl('text', {
    x: x + 8, y: y + 16,
    'font-size': 12, 'font-weight': '700', fill: '#0f172a'
  });
  aufdruck.textContent = `${char} ${nennstrom}`;
  g.appendChild(aufdruck);

  const slsTag = svgEl('text', {
    x: x + SLS_BREITE - 8, y: y + 15,
    'text-anchor': 'end', 'font-size': 10, 'font-weight': '600', fill: '#475569'
  });
  slsTag.textContent = 'SLS';
  g.appendChild(slsTag);

  if (sls.schaltvermoegen_ka != null) {
    zeichneSchaltvermoegen(g, x, y, SLS_BREITE, sls.schaltvermoegen_ka, y + 8);
  }

  // Drei einzelne Schalthebel (L1, L2, L3)
  const pole = ['L1', 'L2', 'L3'];
  pole.forEach((pol, i) => {
    const mitteX = x + i * polBreite + polBreite / 2;
    const schalterId = `${bauteilName}_${pol}`;
    const handle = zeichneSlsHebel(g, {
      mitteX,
      mitteY: y + 48,
      schalterId,
      bauteilName,
      pol,
      onKlick: (geschlossen) => onSchalterKlick?.(schalterId, geschlossen)
    });
    schalterHandles?.set(schalterId, handle);

    const polLabel = svgEl('text', {
      x: mitteX, y: y + NAR_STREIFEN_HOEHE - 6,
      'text-anchor': 'middle', 'font-size': 9.5, 'font-weight': '600', fill: '#475569',
      'pointer-events': 'none'
    });
    polLabel.textContent = pol;
    g.appendChild(polLabel);
  });

  parent.appendChild(g);
}

// SPD-Front (Kombi-Ableiter Typ 1+2, 53 x 45 mm = 106 x 90 px, rot, neutral
// ohne Herstellerlogo) mit waagrechtem Anzeigestreifen links unten (gruen/rot).
function zeichneSpd(parent, { x, y, spd }) {
  const anzeige = spd.anzeige === 'rot' ? 'rot' : 'gruen';
  const typ = spd.typ ?? '1+2';
  const g = svgEl('g', { 'data-spd': 'true', 'data-spd-anzeige': anzeige });

  // Rotes Gehäuse bündig neben dem SLS
  g.appendChild(svgEl('rect', {
    x, y, width: SPD_BREITE, height: NAR_STREIFEN_HOEHE,
    fill: '#c81e1e', stroke: '#7f1d1d', 'stroke-width': 1.2
  }));
  // Dezente innere Lichtkante
  g.appendChild(svgEl('rect', {
    x: x + 1.5, y: y + 1.5, width: SPD_BREITE - 3, height: NAR_STREIFEN_HOEHE - 3,
    fill: 'none', stroke: 'rgba(255, 255, 255, 0.22)', 'stroke-width': 1
  }));

  // Neutrale Typ-Beschriftung (ohne Herstellerlogo)
  const titel = svgEl('text', {
    x: x + 10, y: y + 20,
    'font-size': 12, 'font-weight': '700', fill: '#ffffff'
  });
  titel.textContent = 'SPD';
  g.appendChild(titel);

  const sub = svgEl('text', {
    x: x + 10, y: y + 35,
    'font-size': 10, 'font-weight': '600', fill: 'rgba(255, 255, 255, 0.88)'
  });
  sub.textContent = `Typ ${typ}`;
  g.appendChild(sub);

  // Waagrechter Status-Anzeigestreifen links unten im hellen Kontrastrahmen,
  // damit sowohl Grün als auch Rot auf dem roten Gehäuse sofort erkennbar sind.
  g.appendChild(svgEl('rect', {
    x: x + 9, y: y + NAR_STREIFEN_HOEHE - 22, width: 34, height: 13, rx: 2,
    fill: '#f8fafc', stroke: '#475569', 'stroke-width': 1
  }));
  g.appendChild(svgEl('rect', {
    x: x + 11.5, y: y + NAR_STREIFEN_HOEHE - 19.5, width: 29, height: 8, rx: 1,
    fill: anzeige === 'rot' ? '#ef4444' : '#16a34a',
    'data-spd-status': anzeige
  }));

  parent.appendChild(g);
}

// Verplombter NAR mit durchgehender 45-mm-Abdeckstreifen-Reihe, SLS und SPD.
function zeichneNar(parent, { x, y, breite, hoehe, sls, spd, onSchalterKlick, schalterHandles }) {
  const g = zeichneVerplombteAbdeckung(parent, {
    id: 'nar', x, y, breite, hoehe
  });

  // 45-mm-Streifenreihe mittig über die gesamte Breite (innerhalb der 6-px-Prägekante)
  const reiheX = x + 6;
  const reiheBreite = breite - 12;
  const reiheY = Math.round(y + (hoehe - NAR_STREIFEN_HOEHE) / 2);

  // Rahmen der 45-mm-Aussparung
  g.appendChild(svgEl('rect', {
    x: reiheX, y: reiheY - 3, width: reiheBreite, height: NAR_STREIFEN_HOEHE + 6,
    fill: '#cbd5e1', stroke: '#94a3b8', 'stroke-width': 1
  }));

  // SLS und SPD liegen bündig nebeneinander in der 250-mm-Streifenreihe; links
  // und rechts davon verbleiben die herausnehmbaren Abdeckstreifen.
  const linksStreifen = 36; // 2 x 0,5 TE links vom SLS
  let curX = reiheX;
  zeichneAbdeckstreifen(g, curX, reiheY, linksStreifen, NAR_STREIFEN_HOEHE);
  curX += linksStreifen;

  if (sls) {
    zeichneSls(g, { x: curX, y: reiheY, sls, onSchalterKlick, schalterHandles });
    curX += SLS_BREITE;
  }
  if (spd) {
    zeichneSpd(g, { x: curX, y: reiheY, spd });
    curX += SPD_BREITE;
  }

  zeichneAbdeckstreifen(g, curX, reiheY, reiheX + reiheBreite - curX, NAR_STREIFEN_HOEHE);
}

// Messpunkt am rechten Ende einer AAR-Hutschiene (analog view/schaltkasten.js).
function zeichneAarHutschienenMesspunkt(parent, schieneX, mitteY, hutschiene, onSchraubeKlick) {
  if (!hutschiene?.name || !onSchraubeKlick) return;
  const x = schieneX + HUTSCHIENE_LAENGE - 12;
  const ader = {
    funktion: 'PE',
    netz: hutschiene.pe_netz ?? undefined,
    farbe: 'blank',
    querschnitt_mm2: null,
    hutschiene: hutschiene.name
  };
  schraube(parent, x, mitteY, ader, onSchraubeKlick, hutschiene.name);
}

// Zeichnet die Bauteile aus anlage.hutschienen auf den beiden AAR-Hutschienen
// (sim-q8h.12): RCD und LS auf der oberen Hutschiene, die zugehörigen
// Anschlussklemmen (L, N, PE) rechts neben der HLAK auf der unteren Hutschiene.
// Nutzt dieselben Zeichenfunktionen und data-Attribute wie view/schaltkasten.js.
function zeichneAarBauteile(parent, { schieneX, schiene1Y, schiene2Y, hlakBreite, anlage, onSchraubeKlick, onSchalterKlick, schalterHandles, onPruefTaste }) {
  const hutschienen = anlage.hutschienen ?? [];
  if (hutschienen.length === 0) return;

  // Obere AAR-Hutschiene: RCD, LS (inkl. RCBO/AFDD) und optionale PE-Klemme
  const rowY = schiene1Y - GERAET_H / 2;
  let gx = schieneX;
  for (const hutschiene of hutschienen) {
    for (const gruppe of hutschiene.gruppen ?? []) {
      if (gruppe.rcd) {
        gx += geraet(parent, {
          x: gx, y: rowY, teAnzahl: gruppe.rcd.te, farben: SCHALTKASTEN_FARBEN.rcd,
          label: [`${gruppe.rcd.typ} ${gruppe.rcd.in_ma}mA`, `${gruppe.rcd.nennstrom_a}A`],
          adernEingang: gruppe.rcd.eingang?.leitung?.adern,
          adernAusgang: gruppe.rcd.ausgang?.leitung?.adern,
          onSchraubeKlick, schalterTyp: 'rcd', bauteilName: gruppe.rcd.name,
          onSchalterKlick, schalterHandles, onPruefTaste,
          kennzeichen: gruppe.rcd.kennzeichen,
          schaltvermoegenKa: gruppe.rcd.schaltvermoegen_ka
        });
      }
      for (const sk of gruppe.stromkreise ?? []) {
        const ls = sk.ls;
        if (!ls) continue;
        const zweiteZeile = ls.rcbo ? `${ls.rcbo.typ} ${ls.rcbo.in_ma}mA` : ls.afdd ? 'AFDD' : null;
        gx += geraet(parent, {
          x: gx, y: rowY, teAnzahl: ls.te, farben: SCHALTKASTEN_FARBEN.ls,
          label: zweiteZeile ? [`${ls.char}${ls.in}`, zweiteZeile] : `${ls.char}${ls.in}`,
          adernEingang: ls.eingang?.leitung?.adern,
          adernAusgang: ls.ausgang?.leitung?.adern,
          onSchraubeKlick, schalterTyp: zweiteZeile ? 'rcd' : 'einfach', bauteilName: ls.name,
          onSchalterKlick, schalterHandles,
          onPruefTaste: ls.rcbo ? onPruefTaste : undefined,
          kennzeichen: ls.kennzeichen,
          schaltvermoegenKa: ls.schaltvermoegen_ka
        });
      }
    }
    if (hutschiene.pe_klemme) {
      klemme(parent, {
        x: gx, y: schiene1Y - RK_HOEHE / 2, breite: KLEMME_BREITE, hoehe: RK_HOEHE,
        farben: SCHALTKASTEN_FARBEN.pe_klemme,
        aderEingang: hutschiene.pe_klemme.eingang?.leitung?.adern?.[0],
        aderAusgang: hutschiene.pe_klemme.ausgang?.leitung?.adern?.[0],
        onSchraubeKlick, bauteilName: hutschiene.pe_klemme.name
      });
      gx += KLEMME_BREITE;
    }
    zeichneAarHutschienenMesspunkt(parent, schieneX, schiene1Y, hutschiene, onSchraubeKlick);
  }

  // Untere AAR-Hutschiene: Anschlussklemmen je Stromkreis (L, N, PE) rechts neben der HLAK
  const klemmenY = schiene2Y - RK_HOEHE / 2;
  let kx = hlakBreite > 0 ? schieneX + hlakBreite + 16 : schieneX;
  for (const hutschiene of hutschienen) {
    for (const gruppe of hutschiene.gruppen ?? []) {
      for (const sk of gruppe.stromkreise ?? []) {
        const adern = sk.leitung?.adern ?? [];
        const lAusgangListe = adern.filter((a) => a.funktion.startsWith('L'));
        const nAusgang = findeAder(adern, 'N');
        const peAusgang = findeAder(adern, 'PE');

        const eingang = sk.reihenklemmen_eingang;
        const lEingangListe = lAusgangListe.map((lAusgang, i) => eingang?.l?.[i] ?? lAusgang);
        const nEingang = eingang?.n ?? nAusgang;
        const peEingang = eingang?.pe ?? peAusgang;

        lAusgangListe.forEach((lAusgang, i) => {
          const suffix = lAusgangListe.length > 1 ? lAusgang.funktion.replace('L', '') : '';
          klemme(parent, {
            x: kx, y: klemmenY, breite: RK_BREITE, hoehe: RK_HOEHE,
            farben: { gehaeuse: SCHALTKASTEN_FARBEN.reihenklemme_l },
            aderEingang: lEingangListe[i], aderAusgang: lAusgang,
            onSchraubeKlick, bauteilName: `Reihenklemme_L${suffix}_${sk.bezeichnung}`
          });
          kx += RK_BREITE;
        });
        klemme(parent, {
          x: kx, y: klemmenY, breite: RK_BREITE, hoehe: RK_HOEHE,
          farben: { gehaeuse: SCHALTKASTEN_FARBEN.reihenklemme_n },
          aderEingang: nEingang, aderAusgang: nAusgang,
          onSchraubeKlick, bauteilName: `Reihenklemme_N_${sk.bezeichnung}`
        });
        kx += RK_BREITE;
        klemme(parent, {
          x: kx, y: klemmenY, breite: RK_BREITE, hoehe: RK_HOEHE,
          farben: { gehaeuse: SCHALTKASTEN_FARBEN.reihenklemme_pe },
          aderEingang: peEingang, aderAusgang: peAusgang,
          onSchraubeKlick, bauteilName: `Reihenklemme_PE_${sk.bezeichnung}`
        });
        kx += RK_BREITE;
      }
    }
  }
  zeichneAarHutschienenMesspunkt(parent, schieneX, schiene2Y, anlage.hutschiene_reihenklemmen, onSchraubeKlick);
}

export const ZaehlerschrankView = {
  render(anlage, container, onSchraubeKlick, onSchalterKlick, onPruefTaste) {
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

    // Dieselbe Metall-Verlaufs-ID wie in view/schaltkasten.js, damit die
    // wiederverwendete schraube()-Funktion ihren Verlauf direkt findet.
    const schraubeMetallUv = svgEl('radialGradient', { id: 'schraube-metall', cx: '38%', cy: '35%', r: '62%' });
    schraubeMetallUv.appendChild(svgEl('stop', { offset: '0%', 'stop-color': '#e2e8f0' }));
    schraubeMetallUv.appendChild(svgEl('stop', { offset: '65%', 'stop-color': '#b0b8c4' }));
    schraubeMetallUv.appendChild(svgEl('stop', { offset: '100%', 'stop-color': '#7c8594' }));
    defs.appendChild(schraubeMetallUv);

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

    // 1. AAR (oberer Anschlussraum, 30 cm): zwei 12-TE-Hutschienen im 150-mm-Abstand
    const aarG = svgEl('g', { 'data-feld': 'aar' });
    aarG.appendChild(svgEl('rect', {
      x: feldX, y: aarY, width: feldBreite, height: aarHoehe, rx: 3,
      fill: FARBEN.feldAar, stroke: FARBEN.feldKontur, 'stroke-width': 1.25
    }));
    if (anlage.bezeichnung) {
      zeichneAnlagenSchild(aarG, feldX + 18, aarY + 16, anlage.bezeichnung);
    }

    const schieneX = Math.round((SCHRANK_BREITE - HUTSCHIENE_LAENGE) / 2);
    const schiene1Y = Math.round(aarY + 170);
    const schiene2Y = schiene1Y + HUTSCHIENE_ABSTAND;
    zeichneHutschiene(aarG, schieneX, schiene1Y, HUTSCHIENE_LAENGE, 1);
    zeichneHutschiene(aarG, schieneX, schiene2Y, HUTSCHIENE_LAENGE, 2);
    const hlakBreite = (anlage.hlak?.klemmen?.length ?? 0) * HLAK_BREITE;
    if (anlage.hlak) {
      zeichneHlak(aarG, { x0: schieneX, mitteY: schiene2Y, hlak: anlage.hlak, onSchraubeKlick });
    }
    zeichneAarBauteile(aarG, {
      schieneX,
      schiene1Y,
      schiene2Y,
      hlakBreite,
      anlage,
      onSchraubeKlick,
      onSchalterKlick,
      schalterHandles,
      onPruefTaste
    });
    svg.appendChild(aarG);

    // 2./3. RfZ und ZF (abhängig von zaehlerschrank.befestigung): verplombt,
    // ZF mit Sichtfenster für den Zähler und lesbarer Zählernummer (sim-q8h.6).
    if (befestigung === 'Dreipunkt') {
      const zfRfzY = AAR_HOEHE + FELD_ABSTAND / 2;
      const zfRfzHoehe = RFZ_HOEHE + ZF_HOEHE - FELD_ABSTAND;
      const zfRfzG = zeichneVerplombteAbdeckung(svg, {
        id: 'zf-rfz',
        x: feldX, y: zfRfzY, breite: feldBreite, hoehe: zfRfzHoehe
      });
      zeichneZaehlerSichtfenster(zfRfzG, {
        x: feldX, y: zfRfzY, breite: feldBreite, hoehe: zfRfzHoehe,
        befestigung, zaehler: anlage.zaehler
      });
    } else {
      const rfzY = AAR_HOEHE + FELD_ABSTAND / 2;
      const rfzHoehe = RFZ_HOEHE - FELD_ABSTAND;
      zeichneVerplombteAbdeckung(svg, {
        id: 'rfz',
        x: feldX, y: rfzY, breite: feldBreite, hoehe: rfzHoehe
      });

      const zfY = AAR_HOEHE + RFZ_HOEHE + FELD_ABSTAND / 2;
      const zfHoehe = ZF_HOEHE - FELD_ABSTAND;
      const zfG = zeichneVerplombteAbdeckung(svg, {
        id: 'zf',
        x: feldX, y: zfY, breite: feldBreite, hoehe: zfHoehe
      });
      zeichneZaehlerSichtfenster(zfG, {
        x: feldX, y: zfY, breite: feldBreite, hoehe: zfHoehe,
        befestigung, zaehler: anlage.zaehler
      });
    }

    // 4. NAR (unterer Anschlussraum, 30 cm): verplombte Abdeckung mit 45-mm-
    // Abdeckstreifen-Reihe, SLS (3 Einzelschalter) und optionalem SPD.
    zeichneNar(svg, {
      x: feldX, y: narY, breite: feldBreite, hoehe: narHoehe,
      sls: anlage.sls,
      spd: anlage.spd,
      onSchalterKlick,
      schalterHandles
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
