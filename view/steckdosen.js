// Viertes View-Objekt, oberhalb des Schaltkastens: zeichnet Steckdosen,
// Anschlussdosen (3 Steckklemmen, für Lichtauslass-Endstellen),
// Drehstromsteckdosen (5-poliger CEE-Kontakt, für dreiphasige Festanschlüsse)
// und 5-polige Anschlussdosen (feste Verdrahtung statt Stecker, z.B. für
// einen Herdanschluss) im Raster, wie in der "## Steckdosen (Platzierung)"-
// Tabelle in bauteile.md festgelegt (geparst von generate_anlage.js ->
// anlage.steckdosen_platzierung). Die Kontaktpunkte (graue Kreise/Vierecke)
// sind klickbar wie eine Reihenklemmen-Schraube - `sk.leitung.adern` aus
// anlage.json trägt bereits dieselben Netz-IDs wie die Endstelle_SKx-Knoten
// im Verbindungsgraphen, keine eigene Datenquelle nötig. Der Klick-Callback
// wird 1:1 mit dem Schaltkasten geteilt (siehe controller/app.js
// onSchraubeKlick) - Popup bei ausgeschaltetem, Messspitzen bei
// eingeschaltetem Messgerät.
//
// Geometrie 1:1 aus den finalisierten Vorlagen docs/referenz/steckdose_vorlage.svg,
// docs/referenz/anschlussdose_vorlage.svg, docs/referenz/drehstromsteckdose_vorlage.svg
// und docs/referenz/herdanschlussdose_vorlage.svg übernommen (dort mit
// Playwright exakt vermessen bzw. direkt aus der Vorlage abgeleitet) - alle
// Maße in mm, relativ zum jeweiligen Gerätezentrum.

const SVG_NS = 'http://www.w3.org/2000/svg';

// 1mm = 2px, wie Schaltkasten/Messgerät (siehe docs/KONZEPT.md "Maßstab").
const MM = 2;

// Rastergröße pro Platzierungs-Zelle - deckt die größere der beiden Vorlagen
// (Steckdose, äußerer Rahmen ca. 79x76mm) plus Abstand zur nächsten Zelle.
const ZELLE_MM = 95;

function svgEl(tag, attrs = {}) {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  return el;
}

function findeStromkreis(anlage, sk) {
  for (const hutschiene of anlage.hutschienen) {
    for (const gruppe of hutschiene.gruppen) {
      for (const stromkreis of gruppe.stromkreise) {
        if (stromkreis.bezeichnung === sk) return stromkreis;
      }
    }
  }
  return null;
}

// `sk.leitung.adern` (aus anlage.json) trägt bereits dieselben Netz-IDs wie
// die Endstelle_SKx-Knoten im Verbindungsgraphen (siehe netzplan.md) - keine
// eigene Datenquelle für die Steckdosen-Kontakte nötig.
// Ader am Kontakt `funktion` der Dose. `ader.kontakt` (falls vorhanden) ist die
// Position an der Dose, wenn sie von der Funktion abweicht (vertauscht
// angeklemmte Außenleiter, sim-wme).
function findeAder(adern, funktion) {
  const position = (a) => a.kontakt ?? a.funktion;
  return adern?.find((a) => (funktion === 'L' ? position(a).startsWith('L') : position(a) === funktion)) ?? null;
}

// Macht ein SVG-Element (Kreis oder Rechteck) klickbar wie eine
// Reihenklemmen-Schraube (siehe view/schaltkasten.js schraube()) - ruft
// `onKlick(ader, clientX, clientY, element)` auf. Ohne `ader` (z.B. Endstelle
// ohne passende Funktion) bleibt das Element unklickbar.
// Kontakte tragen die Netz-ID ihrer Ader (`data-netz`), damit Werkzeug und
// Fahrplan-Replay eine Messspitze gezielt an eine Endstelle setzen können
// (siehe messspitzeSetzen() in tools/messgeraet_steuerung.js und
// controller/fahrplan_ausfuehrung.js).
function klickbar(el, ader, onKlick) {
  if (ader?.netz) el.setAttribute('data-netz', ader.netz);
  if (!ader || !onKlick) return el;
  el.style.cursor = 'pointer';
  el.addEventListener('click', (ev) => {
    ev.stopPropagation();
    onKlick(ader, ev.clientX, ev.clientY, el);
  });
  return el;
}

// --- Steckdose (Vorlage: docs/referenz/steckdose_vorlage.svg) ---

// Kontakt-Kerbe: eine Geometrie (oben links, relativ zum Gerätezentrum) plus
// Vorzeichen-Spiegelung für die anderen drei Ecken - siehe die <use>-Spiegelung
// in der Vorlage.
const NOTCH_DX = -20.668766, NOTCH_DY = -3.038159, NOTCH_H = 3.154004, NOTCH_V = -8.163306;
const SCHUKO_MULDE_ID = 'schuko-mulde';

function kreisPfad(cx, cy, r) {
  return `M ${cx - r} ${cy} a ${r} ${r} 0 1 0 ${2 * r} 0 a ${r} ${r} 0 1 0 ${-2 * r} 0`;
}

function abgerundetesRechteckPfad(x, y, w, h, r) {
  return `M ${x + r} ${y} H ${x + w - r} a ${r} ${r} 0 0 1 ${r} ${r} `
    + `V ${y + h - r} a ${r} ${r} 0 0 1 ${-r} ${r} `
    + `H ${x + r} a ${r} ${r} 0 0 1 ${-r} ${-r} `
    + `V ${y + r} a ${r} ${r} 0 0 1 ${r} ${-r} Z`;
}

function zeichneSteckdose(svg, cx, cy, rotationGrad, adern, onSchraubeKlick, klappdeckel = false, onKlappdeckelZu = null) {
  const g = svgEl('g', { transform: `rotate(${rotationGrad}, ${cx}, ${cy})` });

  const aussenW = 79.406654 * MM, aussenH = 76.067119 * MM, aussenRx = 3.6 * MM;
  const aussenX = cx - aussenW / 2, aussenY = cy - aussenH / 2;
  // Zarter Gehäuseschatten als <path> statt <rect rx>, damit g rect[rx]-Zähler
  // in tests/visuell/test_steckdosen.js unverändert bleiben.
  g.appendChild(svgEl('path', {
    d: abgerundetesRechteckPfad(aussenX + 1.5, aussenY + 2, aussenW, aussenH, aussenRx),
    fill: 'rgba(15, 23, 42, 0.12)', 'pointer-events': 'none'
  }));
  g.appendChild(svgEl('rect', {
    x: aussenX, y: aussenY, width: aussenW, height: aussenH, rx: aussenRx,
    fill: klappdeckel ? '#cfd5de' : '#ffffff', stroke: '#334155', 'stroke-width': 1.2
  }));
  g.appendChild(svgEl('rect', {
    x: cx - 55.102277 * MM / 2, y: cy - 53.223653 * MM / 2,
    width: 55.102277 * MM, height: 53.223653 * MM, rx: 2.7 * MM,
    fill: klappdeckel ? '#dfe4ec' : '#f8fafc', stroke: '#475569', 'stroke-width': 1.05648
  }));
  // Mulden-Tiefe als <path> hinter dem fill="none"-Kreis (so bleibt der
  // circle[fill="none"]-Zähler in den visuellen Tests unberührt).
  const muldeR = 21.057603 * MM;
  g.appendChild(svgEl('path', {
    d: kreisPfad(cx, cy, muldeR),
    fill: `url(#${SCHUKO_MULDE_ID})`, 'pointer-events': 'none'
  }));
  g.appendChild(svgEl('path', {
    d: kreisPfad(cx, cy, muldeR - 1.5),
    fill: 'none', stroke: 'rgba(148, 163, 184, 0.45)', 'stroke-width': 2, 'pointer-events': 'none'
  }));
  g.appendChild(svgEl('circle', {
    cx, cy, r: muldeR, fill: 'none', stroke: '#334155', 'stroke-width': 1.2
  }));

  for (const mx of [1, -1]) {
    for (const my of [1, -1]) {
      g.appendChild(svgEl('path', {
        d: `M ${cx + mx * NOTCH_DX * MM} ${cy + my * NOTCH_DY * MM} `
          + `h ${mx * NOTCH_H * MM} v ${my * NOTCH_V * MM}`,
        fill: 'none', stroke: '#475569', 'stroke-width': 1.05648
      }));
    }
  }

  // L/N-Kontaktkreise: r=2mm, derselbe reale Radius wie die
  // Reihenklemmen-Schraube (siehe view/schaltkasten.js schraube()).
  const lAder = findeAder(adern, 'L');
  const nAder = findeAder(adern, 'N');
  const peAder = findeAder(adern, 'PE');
  const lX = cx - 8.909838 * MM, nX = cx + 8.909838 * MM;
  g.appendChild(klickbar(svgEl('circle', { cx: lX, cy, r: 2 * MM, fill: '#666666' }), lAder, onSchraubeKlick));
  zeichnePruefbuchsenRand(g, lX, cy, 2 * MM);
  g.appendChild(klickbar(svgEl('circle', { cx: nX, cy, r: 2 * MM, fill: '#666666' }), nAder, onSchraubeKlick));
  zeichnePruefbuchsenRand(g, nX, cy, 2 * MM);

  // PE-Kontakte (zwei Vierecke oben/unten) - dieselbe Ader/Netz-ID an beiden,
  // physisch derselbe PE-Punkt; bleiben inklusive metallischem Bügel-Rand
  // vollständig innerhalb des Muldenkreises (muldeR).
  const peW = 2.267583 * MM, peH = 6.2 * MM;
  const buegelPad = 1.2;
  const peAussen = muldeR - 0.6 - buegelPad;
  const peY = peAussen - peH / 2;
  for (const sy of [-1, 1]) {
    const bx = cx - peW / 2;
    const by = cy + sy * peY - peH / 2;
    g.appendChild(svgEl('path', {
      d: abgerundetesRechteckPfad(bx - buegelPad, by - buegelPad, peW + 2 * buegelPad, peH + 2 * buegelPad, 1.4),
      fill: '#cbd5e1', stroke: '#475569', 'stroke-width': 0.9, 'pointer-events': 'none'
    }));
    g.appendChild(klickbar(svgEl('rect', { x: bx, y: by, width: peW, height: peH, fill: '#666666' }), peAder, onSchraubeKlick));
  }

  if (klappdeckel) {
    zeichneSchukoKlappdeckel(g, cx, cy, aussenY, onKlappdeckelZu);
  }

  svg.appendChild(g);
}

// --- Anschlussdose mit drei Steckklemmen (Vorlage:
// docs/referenz/anschlussdose_vorlage.svg) - für Lichtauslass-Endstellen. ---

// Lichtanschlussdose: Klemmen gegenüber der Vorlage skaliert (sim-ulo), damit sie
// deutlich größer als bisher bleiben, aber kompakter als in der Herdanschlussdose.
const BLOCK_SKALIERUNG = 1.28;
const BLOCK_RADIUS_MM = 15.369092; // Abstand jeder Steckklemme vom Dosen-Zentrum
const BLOCK_BOX_W = 14.333682 * BLOCK_SKALIERUNG, BLOCK_BOX_H = 7.000174 * BLOCK_SKALIERUNG;
const BLOCK_GREY_DX = -3.147765 * BLOCK_SKALIERUNG, BLOCK_GREY_DY = 0.044551 * BLOCK_SKALIERUNG; // Messspitzen-Kontakt (grau)
const BLOCK_COLOR_DX = 3.09518 * BLOCK_SKALIERUNG, BLOCK_COLOR_DY = 0.182761 * BLOCK_SKALIERUNG; // Funktions-Kennzeichnung
const BLOCK_CAP_W = 5.666803 * BLOCK_SKALIERUNG, BLOCK_CAP_H = 1.500032 * BLOCK_SKALIERUNG;
const BLOCK_CAP1_DX = -3.66705 * BLOCK_SKALIERUNG, BLOCK_CAP1_DY = -4.250347 * BLOCK_SKALIERUNG;
const BLOCK_CAP2_DX = 3.30435 * BLOCK_SKALIERUNG, BLOCK_CAP2_DY = -4.250347 * BLOCK_SKALIERUNG;

const WAGO_GNGE_ID = 'wago-gnge';

// Farbtabelle für den Ader-Kennzeichnungspunkt auf Wago-Klemmen (sim-frs.3, sim-ulo).
// Kräftige, an view/popup.js angelehnte Aderfarben; Grau (#7c8594) hebt sich klar
// vom #d2d2d2-Gehäuse ab und unterscheidet sich von #666666 der Messkontakte.
const ADER_FARBEN = {
  schwarz: '#111111',
  blau: '#2563eb',
  'gn-ge': `url(#${WAGO_GNGE_ID})`,
  'grün-gelb': `url(#${WAGO_GNGE_ID})`,
  'gruen-gelb': `url(#${WAGO_GNGE_ID})`,
  'grün': '#16a34a',
  gruen: '#16a34a',
  braun: '#8b4513',
  grau: '#7c8594',
  rot: '#dc2626',
  gelb: '#facc15',
  'weiß': '#f8fafc',
  weiss: '#f8fafc'
};

function klemmenFarbe(ader, fallback) {
  const norm = (ader?.farbe ?? '').trim().toLowerCase();
  return ADER_FARBEN[norm] ?? fallback;
}

// Winkel und Fallback-Farbe je Funktion, siehe die symmetrische 120°-Anordnung
// in der Vorlage (oben=N bei -90°, unten rechts=L bei 30°, unten links=PE bei
// 150°). Die tatsächliche Punktfarbe kommt aus `ader.farbe` (sim-frs.3).
const KLEMMEN = [
  { funktion: 'N', winkelGrad: -90, farbe: '#2563eb' },
  { funktion: 'L', winkelGrad: 30, farbe: '#111111' },
  { funktion: 'PE', winkelGrad: 150, farbe: `url(#${WAGO_GNGE_ID})` }
];

// Darstellung der Wago-Klemmen (sim-s30, sim-ulo): Gehäuse grau mit Rand,
// Messkontakt behält #666666 mit dunklem Prüfbuchsen-Ring; der farbige
// Aderpunkt ist größer als der Messkontakt und mit kräftigem Rand versehen,
// damit auch Grau/Gelb/Grün-Gelb sofort erkennbar sind.
const WAGO_GEHAEUSE = { fill: '#d2d2d2', stroke: '#475569', 'stroke-width': 1 };
const MESSKONTAKT_RAND = { stroke: '#1a1a1a', 'stroke-width': 1.4 };
const ADERPUNKT_R_MM = 2.4;
const HERD_ADERPUNKT_R_MM = 3.0;
const ADERPUNKT_RAND = { stroke: '#334155', 'stroke-width': 1 };

// Dezenter Tiefeneffekt (sim-s30, sim-ulo): kreisförmiger Verlauf, hell in der
// Mitte, dunkler zum Rand, dazu ein schmaler Schattenring am Innenrand. Einmal
// je SVG in <defs> angelegt (siehe SteckdosenView.render()).
const TIEFE_VERLAUF_ID = 'dose-tiefe';
const HERD_TIEFE_ID = 'herd-tiefe';
const ABZWEIGKASTEN_GEHAEUSE_ID = 'abzweigkasten-gehaeuse';
const TIEFE_SCHATTEN = { fill: 'none', stroke: '#94a3b8', 'stroke-width': 2.2 };
const CEE_KRAGEN_ID = 'cee-kragen';
const CEE_INNEN_ID = 'cee-innen';
const IP44_SCHUKO_DECKEL_ID = 'ip44-schuko-deckel';
const IP44_CEE_DECKEL_ID = 'ip44-cee-deckel';
function legeTiefenVerlaufAn(svg) {
  const defs = svgEl('defs', {});
  const verlauf = svgEl('radialGradient', { id: TIEFE_VERLAUF_ID, cx: '50%', cy: '50%', r: '50%' });
  verlauf.appendChild(svgEl('stop', { offset: '0%', 'stop-color': '#f8f8f8' }));
  verlauf.appendChild(svgEl('stop', { offset: '70%', 'stop-color': '#f8f8f8' }));
  verlauf.appendChild(svgEl('stop', { offset: '100%', 'stop-color': '#d4d4d4' }));
  defs.appendChild(verlauf);

  const mulde = svgEl('radialGradient', { id: SCHUKO_MULDE_ID, cx: '50%', cy: '50%', r: '50%' });
  mulde.appendChild(svgEl('stop', { offset: '0%', 'stop-color': '#fbfcfd' }));
  mulde.appendChild(svgEl('stop', { offset: '68%', 'stop-color': '#f1f4f8' }));
  mulde.appendChild(svgEl('stop', { offset: '100%', 'stop-color': '#dce2ea' }));
  defs.appendChild(mulde);

  const ceeKragen = svgEl('radialGradient', { id: CEE_KRAGEN_ID, cx: '50%', cy: '50%', r: '50%' });
  ceeKragen.appendChild(svgEl('stop', { offset: '72%', 'stop-color': '#d63b38' }));
  ceeKragen.appendChild(svgEl('stop', { offset: '100%', 'stop-color': '#b42624' }));
  defs.appendChild(ceeKragen);

  const ceeInnen = svgEl('radialGradient', { id: CEE_INNEN_ID, cx: '50%', cy: '50%', r: '50%' });
  ceeInnen.appendChild(svgEl('stop', { offset: '0%', 'stop-color': '#e25854' }));
  ceeInnen.appendChild(svgEl('stop', { offset: '74%', 'stop-color': '#d1423e' }));
  ceeInnen.appendChild(svgEl('stop', { offset: '100%', 'stop-color': '#b8322f' }));
  defs.appendChild(ceeInnen);

  const schukoDeckel = svgEl('linearGradient', { id: IP44_SCHUKO_DECKEL_ID, x1: '0%', y1: '0%', x2: '0%', y2: '100%' });
  schukoDeckel.appendChild(svgEl('stop', { offset: '0%', 'stop-color': '#bfc7d3' }));
  schukoDeckel.appendChild(svgEl('stop', { offset: '60%', 'stop-color': '#aeb7c4' }));
  schukoDeckel.appendChild(svgEl('stop', { offset: '100%', 'stop-color': '#94a0b0' }));
  defs.appendChild(schukoDeckel);

  const ceeDeckel = svgEl('radialGradient', { id: IP44_CEE_DECKEL_ID, cx: '45%', cy: '40%', r: '60%' });
  ceeDeckel.appendChild(svgEl('stop', { offset: '0%', 'stop-color': '#eb4b4b' }));
  ceeDeckel.appendChild(svgEl('stop', { offset: '70%', 'stop-color': '#d93030' }));
  ceeDeckel.appendChild(svgEl('stop', { offset: '100%', 'stop-color': '#b01c1c' }));
  defs.appendChild(ceeDeckel);

  // Herdanschlussdose: deutlich heller und flacher als die tiefe Schuko-Mulde
  // (fast weiß in der Mitte, nur sanft zum Rand hin abgetönt, sim-ulo).
  const herdTiefe = svgEl('radialGradient', { id: HERD_TIEFE_ID, cx: '50%', cy: '50%', r: '65%' });
  herdTiefe.appendChild(svgEl('stop', { offset: '0%', 'stop-color': '#fdfdfe' }));
  herdTiefe.appendChild(svgEl('stop', { offset: '72%', 'stop-color': '#f7f9fc' }));
  herdTiefe.appendChild(svgEl('stop', { offset: '100%', 'stop-color': '#e4e9f0' }));
  defs.appendChild(herdTiefe);

  // Graues Aufputzgehäuse für den 5-poligen Kabelabzweigkasten (Hensel DK-Stil, sim-dq0).
  const abzweigGehaeuse = svgEl('linearGradient', { id: ABZWEIGKASTEN_GEHAEUSE_ID, x1: '0%', y1: '0%', x2: '0%', y2: '100%' });
  abzweigGehaeuse.appendChild(svgEl('stop', { offset: '0%', 'stop-color': '#dce2ea' }));
  abzweigGehaeuse.appendChild(svgEl('stop', { offset: '100%', 'stop-color': '#c3ccd8' }));
  defs.appendChild(abzweigGehaeuse);

  // Grün-Gelb-Muster für PE-Klemmen (wie .popup-punkt-gnge in index.html).
  const gnge = svgEl('linearGradient', { id: WAGO_GNGE_ID, x1: '0%', y1: '100%', x2: '100%', y2: '0%' });
  gnge.appendChild(svgEl('stop', { offset: '0%', 'stop-color': '#16a34a' }));
  gnge.appendChild(svgEl('stop', { offset: '34%', 'stop-color': '#16a34a' }));
  gnge.appendChild(svgEl('stop', { offset: '34%', 'stop-color': '#facc15' }));
  gnge.appendChild(svgEl('stop', { offset: '66%', 'stop-color': '#facc15' }));
  gnge.appendChild(svgEl('stop', { offset: '66%', 'stop-color': '#16a34a' }));
  gnge.appendChild(svgEl('stop', { offset: '100%', 'stop-color': '#16a34a' }));
  defs.appendChild(gnge);

  svg.appendChild(defs);
}

// Dunkler Prüfbuchsen-Ring als eigenes dekoratives <path>-Element statt
// stroke am Kontaktkreis: so bleibt der Ring sichtbar, wenn CSS den
// klickbaren Kreis über einen transparenten Stroke vergrößert (sim-mi0),
// und Kreis-/Rechteck-Zähler in den Tests bleiben unberührt.
function zeichnePruefbuchsenRand(g, cx, cy, r) {
  g.appendChild(svgEl('path', {
    d: kreisPfad(cx, cy, r),
    fill: 'none', ...MESSKONTAKT_RAND, 'pointer-events': 'none'
  }));
}

function zeichneWagoKlemme(g, bcx, bcy, farbe, ader, onSchraubeKlick) {
  g.appendChild(svgEl('rect', {
    x: bcx - BLOCK_BOX_W * MM / 2, y: bcy - BLOCK_BOX_H * MM / 2,
    width: BLOCK_BOX_W * MM, height: BLOCK_BOX_H * MM, ...WAGO_GEHAEUSE
  }));
  g.appendChild(svgEl('rect', {
    x: bcx + BLOCK_CAP1_DX * MM - BLOCK_CAP_W * MM / 2, y: bcy + BLOCK_CAP1_DY * MM - BLOCK_CAP_H * MM / 2,
    width: BLOCK_CAP_W * MM, height: BLOCK_CAP_H * MM, fill: '#ff7f2a'
  }));
  g.appendChild(svgEl('rect', {
    x: bcx + BLOCK_CAP2_DX * MM - BLOCK_CAP_W * MM / 2, y: bcy + BLOCK_CAP2_DY * MM - BLOCK_CAP_H * MM / 2,
    width: BLOCK_CAP_W * MM, height: BLOCK_CAP_H * MM, fill: '#ff7f2a'
  }));
  // Messspitzen-Kontakt (grau) - r=2mm, derselbe reale Radius wie die
  // Reihenklemmen-Schraube. Der farbige Kreis daneben ist nur eine
  // Funktions-Kennzeichnung, kein eigener Kontakt - nicht klickbar.
  const kx = bcx + BLOCK_GREY_DX * MM, ky = bcy + BLOCK_GREY_DY * MM;
  g.appendChild(klickbar(svgEl('circle', { cx: kx, cy: ky, r: 2 * MM, fill: '#666666' }), ader, onSchraubeKlick));
  zeichnePruefbuchsenRand(g, kx, ky, 2 * MM);
  g.appendChild(svgEl('circle', { cx: bcx + BLOCK_COLOR_DX * MM, cy: bcy + BLOCK_COLOR_DY * MM, r: ADERPUNKT_R_MM * MM, fill: farbe, ...ADERPUNKT_RAND }));
}

function zeichneAnschlussdose(svg, cx, cy, rotationGrad, adern, onSchraubeKlick) {
  const g = svgEl('g', { transform: `rotate(${rotationGrad}, ${cx}, ${cy})` });

  g.appendChild(svgEl('circle', { cx, cy, r: 31.084093 * MM, fill: `url(#${TIEFE_VERLAUF_ID})`, stroke: '#000000', 'stroke-width': 1.05648 }));
  g.appendChild(svgEl('circle', { cx, cy, r: 31.084093 * MM - 1.5, ...TIEFE_SCHATTEN }));
  g.appendChild(svgEl('circle', { cx, cy, r: 32.500786 * MM, fill: 'none', stroke: '#000000', 'stroke-width': 1.05648 }));

  for (const { funktion, winkelGrad, farbe } of KLEMMEN) {
    const rad = winkelGrad * Math.PI / 180;
    const bcx = cx + BLOCK_RADIUS_MM * MM * Math.cos(rad);
    const bcy = cy + BLOCK_RADIUS_MM * MM * Math.sin(rad);
    const ader = findeAder(adern, funktion);
    zeichneWagoKlemme(g, bcx, bcy, klemmenFarbe(ader, farbe), ader, onSchraubeKlick);
  }

  svg.appendChild(g);
}

// --- Drehstromsteckdose (Vorlage: docs/referenz/drehstromsteckdose_vorlage.svg)
// - 5-poliger CEE-Kontakt für dreiphasige Festanschlüsse (siehe testcase_05,
// 3-poliger LS). Vorlage ist mit 99mm Außendurchmesser gezeichnet, das würde
// die 95mm-Raster-Zelle knapp überschreiten - deshalb hier um den Faktor 0,85
// verkleinert (Außendurchmesser 84,15mm), passt bequem in die bestehende
// Zellengröße, keine Änderung an anderen Testcases nötig. Der klickbare
// Kontaktradius bleibt bewusst bei 2mm (nicht mitskaliert) - derselbe reale
// Radius wie überall sonst im Schaltkasten (Reihenklemmen-Schraube).
const DREHSTROM_SKALIERUNG = 0.85;
const DREHSTROM_R_AUSSEN = 49.5 * DREHSTROM_SKALIERUNG;
const DREHSTROM_R_SCHWARZ = 42 * DREHSTROM_SKALIERUNG;
const DREHSTROM_R_INNEN = 34.5 * DREHSTROM_SKALIERUNG;
const DREHSTROM_R_MITTE = 3.5 * DREHSTROM_SKALIERUNG;
const DREHSTROM_R_KONTAKTRING = 5.8 * DREHSTROM_SKALIERUNG;
const DREHSTROM_NASE_R = 5 * DREHSTROM_SKALIERUNG;
const DREHSTROM_NASE_START_DX = 5.17138 * DREHSTROM_SKALIERUNG, DREHSTROM_NASE_START_DY = 41.329479 * DREHSTROM_SKALIERUNG;
const DREHSTROM_NASE_BREITE = 10 * DREHSTROM_SKALIERUNG;

// Kontakt-Mittelpunkte relativ zum Dosen-Zentrum, PE unten, im Uhrzeigersinn
// L1/L2/L3/N alle 72° (siehe Vorlage) - ebenfalls um den Skalierungsfaktor
// verkleinert.
const DREHSTROM_KONTAKTE = [
  { funktion: 'PE', dx: 0, dy: 21 },
  { funktion: 'L1', dx: -19.97, dy: 6.49 },
  { funktion: 'L2', dx: -12.34, dy: -16.99 },
  { funktion: 'L3', dx: 12.34, dy: -16.99 },
  { funktion: 'N', dx: 19.97, dy: 6.49 }
].map(({ funktion, dx, dy }) => ({ funktion, dx: dx * DREHSTROM_SKALIERUNG, dy: dy * DREHSTROM_SKALIERUNG }));

function erstelleKlappdeckel(baueZu, baueOffen, onZu = null) {
  let offen = false;
  const deckel = svgEl('g', {
    'data-klappdeckel': 'zu',
    role: 'button',
    tabindex: '0',
    'aria-expanded': 'false',
    'aria-label': 'Klappdeckel öffnen',
    style: 'cursor: pointer'
  });
  const zuGruppe = svgEl('g', {});
  const offenGruppe = svgEl('g', { display: 'none' });
  baueZu(zuGruppe);
  baueOffen(offenGruppe);
  deckel.appendChild(zuGruppe);
  deckel.appendChild(offenGruppe);

  const umschalten = (ev) => {
    ev.preventDefault();
    ev.stopPropagation();
    offen = !offen;
    deckel.setAttribute('data-klappdeckel', offen ? 'offen' : 'zu');
    deckel.setAttribute('aria-expanded', String(offen));
    deckel.setAttribute('aria-label', offen ? 'Klappdeckel schließen' : 'Klappdeckel öffnen');
    zuGruppe.setAttribute('display', offen ? 'none' : '');
    offenGruppe.setAttribute('display', offen ? '' : 'none');
    if (!offen && onZu) onZu();
  };
  deckel.addEventListener('click', umschalten);
  deckel.addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter' || ev.key === ' ') umschalten(ev);
  });
  return deckel;
}

function zeichneSchukoKlappdeckel(g, cx, cy, aussenY, onZu = null) {
  const deckelW = 60 * MM, deckelH = 57 * MM, deckelRx = 2.6 * MM;
  const deckelX = cx - deckelW / 2;
  const scharnierY = aussenY + 9 * MM;
  const offenH = 26 * MM;
  const offenY = scharnierY - offenH;

  // Feste Scharnier-Mulde oben im Feuchtraumgehäuse (wie lokale Vorlage).
  g.appendChild(svgEl('rect', {
    x: cx - 22 * MM, y: aussenY + 2 * MM, width: 44 * MM, height: 6 * MM, rx: 1.5 * MM,
    fill: '#b8c1ce', stroke: '#475569', 'stroke-width': 0.9, 'pointer-events': 'none'
  }));

  g.appendChild(erstelleKlappdeckel(
    (zu) => {
      zu.appendChild(svgEl('path', {
        d: abgerundetesRechteckPfad(deckelX + 1, scharnierY + 2.5, deckelW, deckelH, deckelRx),
        fill: 'rgba(15, 23, 42, 0.22)', 'pointer-events': 'none'
      }));
      zu.appendChild(svgEl('path', {
        d: abgerundetesRechteckPfad(deckelX, scharnierY, deckelW, deckelH, deckelRx),
        fill: `url(#${IP44_SCHUKO_DECKEL_ID})`, stroke: '#475569', 'stroke-width': 1.2
      }));
      // Scharnierband oben
      zu.appendChild(svgEl('rect', {
        x: deckelX + 3, y: scharnierY + 2, width: deckelW - 6, height: 6, rx: 1.5,
        fill: '#94a0b0', stroke: '#64748b', 'stroke-width': 0.7
      }));
      // Gebogene Griffmulde unten
      const muldeY = scharnierY + deckelH - 2;
      zu.appendChild(svgEl('path', {
        d: `M ${cx - 21 * MM} ${muldeY} Q ${cx} ${muldeY - 12 * MM} ${cx + 21 * MM} ${muldeY} Z`,
        fill: '#8592a3', stroke: '#64748b', 'stroke-width': 0.8
      }));
    },
    (offen) => {
      const dicke = 8;
      // Leichter Schatten auf das Gehäuse direkt über dem Scharnier
      offen.appendChild(svgEl('rect', {
        x: deckelX + 3, y: scharnierY - 1, width: deckelW - 6, height: 7, rx: 2,
        fill: 'rgba(15, 23, 42, 0.2)', 'pointer-events': 'none'
      }));
      // Stirnwand / Wandstärke oben drüber (an der freien Vorderkante, weg vom Scharnier)
      offen.appendChild(svgEl('path', {
        d: abgerundetesRechteckPfad(deckelX, offenY, deckelW, offenH - dicke + 4, deckelRx),
        fill: '#7d8a9c', stroke: '#475569', 'stroke-width': 1.2
      }));
      // Sichtbare Griffmulde an der oberen Stirnwand
      offen.appendChild(svgEl('path', {
        d: `M ${cx - 18 * MM} ${offenY + 1} Q ${cx} ${offenY + 7} ${cx + 18 * MM} ${offenY + 1} Z`,
        fill: '#64748b', stroke: '#475569', 'stroke-width': 0.7
      }));
      // Deckel-Fläche vom Scharnier bis unter die Stirnwand
      offen.appendChild(svgEl('path', {
        d: abgerundetesRechteckPfad(deckelX, offenY + dicke, deckelW, offenH - dicke, deckelRx),
        fill: `url(#${IP44_SCHUKO_DECKEL_ID})`, stroke: '#475569', 'stroke-width': 1.2
      }));
      // Scharnierband unten am aufgeklappten Deckel
      offen.appendChild(svgEl('rect', {
        x: deckelX + 3, y: scharnierY - 7, width: deckelW - 6, height: 6, rx: 1.5,
        fill: '#94a0b0', stroke: '#64748b', 'stroke-width': 0.7
      }));
      // Griffmulde auf der Deckel-Fläche zur oberen Kante
      offen.appendChild(svgEl('path', {
        d: `M ${cx - 19 * MM} ${offenY + dicke + 1} Q ${cx} ${offenY + dicke + 9} ${cx + 19 * MM} ${offenY + dicke + 1} Z`,
        fill: '#8592a3', stroke: '#64748b', 'stroke-width': 0.7
      }));
    },
    onZu
  ));
}

function zeichneCeeKlappdeckel(g, cx, cy, aussenR, onZu = null) {
  const deckelR = 44 * DREHSTROM_SKALIERUNG * MM;
  const scharnierY = cy - aussenR + 5;
  const offenRy = deckelR * 0.30;
  const cyOffen = scharnierY - offenRy - 1;

  // Fester Scharnierbock oben am roten Kragen mit Metallstift
  g.appendChild(svgEl('path', {
    d: abgerundetesRechteckPfad(cx - 14, scharnierY - 4, 28, 12, 3),
    fill: '#bf2c2c', stroke: '#451212', 'stroke-width': 1.1, 'pointer-events': 'none'
  }));
  g.appendChild(svgEl('circle', {
    cx, cy: scharnierY + 1, r: 2.4, fill: '#cbd5e1', stroke: '#334155', 'stroke-width': 0.8, 'pointer-events': 'none'
  }));

  g.appendChild(erstelleKlappdeckel(
    (zu) => {
      // Schatten hinter geschlossenem Deckel
      zu.appendChild(svgEl('path', {
        d: kreisPfad(cx + 1, cy + 3, deckelR),
        fill: 'rgba(15, 23, 42, 0.25)', 'pointer-events': 'none'
      }));
      // Griffnase unten (6 Uhr, ragt wie in der Vorlage über den Kragen hinaus)
      zu.appendChild(svgEl('path', {
        d: abgerundetesRechteckPfad(cx - 9, cy + deckelR - 4, 18, aussenR - deckelR + 9, 4),
        fill: '#b01c1c', stroke: '#451212', 'stroke-width': 1.1
      }));
      // Scharnierlasche oben (12 Uhr)
      zu.appendChild(svgEl('path', {
        d: abgerundetesRechteckPfad(cx - 10, scharnierY - 2, 20, deckelR - aussenR + 12, 3),
        fill: '#c92a2a', stroke: '#451212', 'stroke-width': 1
      }));
      // Runder Klappdeckel
      zu.appendChild(svgEl('circle', {
        cx, cy, r: deckelR,
        fill: `url(#${IP44_CEE_DECKEL_ID})`, stroke: '#451212', 'stroke-width': 1.3
      }));
      // Dezenter Profilring ohne Logo
      zu.appendChild(svgEl('path', {
        d: kreisPfad(cx, cy, deckelR - 6),
        fill: 'none', stroke: 'rgba(255, 255, 255, 0.22)', 'stroke-width': 1.2, 'pointer-events': 'none'
      }));
    },
    (offen) => {
      const dicke = 7;
      // Scharnierlasche nach oben zum geöffneten Deckel
      offen.appendChild(svgEl('path', {
        d: abgerundetesRechteckPfad(cx - 10, cyOffen + offenRy - 2, 20, scharnierY - (cyOffen + offenRy) + 5, 3),
        fill: '#c92a2a', stroke: '#451212', 'stroke-width': 1
      }));
      // Griffnase zeigt oben aus der Stirnwand des hochgeklappten Deckels
      offen.appendChild(svgEl('path', {
        d: abgerundetesRechteckPfad(cx - 8, cyOffen - offenRy - dicke - 6, 16, 11, 3.5),
        fill: '#9f1a1a', stroke: '#451212', 'stroke-width': 1.1
      }));
      // Umlaufende Deckel-Wandstärke oben drüber (weg vom Scharnier)
      offen.appendChild(svgEl('path', {
        d: `M ${cx - deckelR} ${cyOffen + 1} L ${cx - deckelR} ${cyOffen - dicke} A ${deckelR} ${offenRy} 0 0 1 ${cx + deckelR} ${cyOffen - dicke} L ${cx + deckelR} ${cyOffen + 1} Z`,
        fill: '#a61b1b', stroke: '#451212', 'stroke-width': 1.3
      }));
      // Perspektivisch gekippter roter Deckel (Deckel-Fläche)
      offen.appendChild(svgEl('ellipse', {
        cx, cy: cyOffen + 1, rx: deckelR, ry: offenRy,
        fill: `url(#${IP44_CEE_DECKEL_ID})`, stroke: '#451212', 'stroke-width': 1.3
      }));
      // Dezenter Profilring auf der Deckel-Fläche für zusätzliche Plastizität
      offen.appendChild(svgEl('ellipse', {
        cx, cy: cyOffen + 1, rx: deckelR - 6, ry: Math.max(4, offenRy - 3),
        fill: 'none', stroke: 'rgba(255, 255, 255, 0.22)', 'stroke-width': 1.1, 'pointer-events': 'none'
      }));
    },
    onZu
  ));
}

function zeichneDrehstromsteckdose(svg, cx, cy, rotationGrad, adern, onSchraubeKlick, klappdeckel = false, onKlappdeckelZu = null) {
  const g = svgEl('g', { transform: `rotate(${rotationGrad}, ${cx}, ${cy})` });

  const aussenR = DREHSTROM_R_AUSSEN * MM;
  const schwarzR = DREHSTROM_R_SCHWARZ * MM;
  const innenR = DREHSTROM_R_INNEN * MM;
  // Zarter Gehäuseschatten hinter dem CEE-Kragen.
  g.appendChild(svgEl('path', {
    d: kreisPfad(cx + 1.5, cy + 2, aussenR),
    fill: 'rgba(15, 23, 42, 0.14)', 'pointer-events': 'none'
  }));
  g.appendChild(svgEl('circle', { cx, cy, r: aussenR, fill: `url(#${CEE_KRAGEN_ID})`, stroke: '#451212', 'stroke-width': 1.3 }));
  // Feine Außenfase am roten Kragen für CAD-Tiefe.
  g.appendChild(svgEl('path', {
    d: kreisPfad(cx, cy, aussenR - 1.6),
    fill: 'none', stroke: 'rgba(255, 255, 255, 0.22)', 'stroke-width': 1.1, 'pointer-events': 'none'
  }));
  // Abgemilderter Anthrazit-Dichtring (analog Leistungsschalter-Palette).
  g.appendChild(svgEl('circle', { cx, cy, r: schwarzR, fill: '#333b46', stroke: '#1e293b', 'stroke-width': 1.1 }));
  g.appendChild(svgEl('path', {
    d: kreisPfad(cx, cy, schwarzR - 1.4),
    fill: 'none', stroke: 'rgba(255, 255, 255, 0.12)', 'stroke-width': 1, 'pointer-events': 'none'
  }));
  g.appendChild(svgEl('circle', { cx, cy, r: innenR, fill: `url(#${CEE_INNEN_ID})`, stroke: '#1e293b', 'stroke-width': 1.1 }));
  // Dezenter Innenschatten im Kontaktfeld für Mulden-Tiefe.
  g.appendChild(svgEl('path', {
    d: kreisPfad(cx, cy, innenR - 1.8),
    fill: 'none', stroke: 'rgba(15, 23, 42, 0.24)', 'stroke-width': 2.6, 'pointer-events': 'none'
  }));

  // Führungsnase unten (6h-Keying): Anthrazit-Halbkreis mit feiner Kontur.
  const naseStartX = cx + DREHSTROM_NASE_START_DX * MM, naseStartY = cy + DREHSTROM_NASE_START_DY * MM;
  g.appendChild(svgEl('path', {
    d: `M ${naseStartX} ${naseStartY} a ${DREHSTROM_NASE_R * MM} ${DREHSTROM_NASE_R * MM} 0 0 1 ${-DREHSTROM_NASE_BREITE * MM} 0 z`,
    fill: '#232830', stroke: '#0f172a', 'stroke-width': 1
  }));

  // Mittlerer Zentrierpunkt: rein dekorativ, keine Funktion (fill="#800000" für Test-Selector beibehalten).
  g.appendChild(svgEl('circle', { cx, cy, r: DREHSTROM_R_MITTE * 0.8 * MM, fill: '#800000', stroke: '#451212', 'stroke-width': 1 }));
  g.appendChild(svgEl('path', {
    d: kreisPfad(cx, cy, DREHSTROM_R_MITTE * 0.8 * MM + 1.1),
    fill: 'none', stroke: 'rgba(255, 255, 255, 0.18)', 'stroke-width': 0.8, 'pointer-events': 'none'
  }));

  // 5 funktionale Kontakte: dunkelroter Buchsenring (#800000), metallischer
  // Kontaktring für klare Sichtbarkeit, plus grauer Klickpunkt. Nach IEC 60309
  // ist die PE-Buchse (6h-Position) sichtbar größer als L1/L2/L3/N (sim-cm1).
  for (const { funktion, dx, dy } of DREHSTROM_KONTAKTE) {
    const kx = cx + dx * MM, ky = cy + dy * MM;
    const istPe = funktion === 'PE';
    const buchsenR = (istPe ? DREHSTROM_R_KONTAKTRING * 1.26 : DREHSTROM_R_KONTAKTRING) * MM;
    const metallR = (istPe ? 3.55 : 2.75) * MM;
    const klickR = (istPe ? 2.55 : 2) * MM;

    g.appendChild(svgEl('circle', { cx: kx, cy: ky, r: buchsenR, fill: '#800000', stroke: '#451212', 'stroke-width': 1.1 }));
    g.appendChild(svgEl('path', {
      d: kreisPfad(kx, ky, buchsenR + 1.1),
      fill: 'none', stroke: 'rgba(255, 255, 255, 0.2)', 'stroke-width': 0.9, 'pointer-events': 'none'
    }));
    g.appendChild(svgEl('path', {
      d: kreisPfad(kx, ky, metallR),
      fill: 'none', stroke: '#e2e8f0', 'stroke-width': istPe ? 2.1 : 1.7, 'pointer-events': 'none'
    }));
    g.appendChild(klickbar(svgEl('circle', { cx: kx, cy: ky, r: klickR, fill: '#666666' }), findeAder(adern, funktion), onSchraubeKlick));
    zeichnePruefbuchsenRand(g, kx, ky, klickR);
  }

  if (klappdeckel) {
    zeichneCeeKlappdeckel(g, cx, cy, aussenR, onKlappdeckelZu);
  }

  svg.appendChild(g);
}

// --- 5-polige Anschlussdose (Vorlage: docs/referenz/herdanschlussdose_vorlage.svg)
// - feste Verdrahtung (kein Stecker) mit 5 Wago-Klemmen (L1/L2/L3/N/PE), z.B.
// für einen Herdanschluss. Quadratisches Gehäuse mit 89mm Kantenlänge - passt
// ohne Skalierung in die 95mm-Raster-Zelle (anders als die Drehstromsteckdose).
// Layout wie in der Vorlage: 2 Reihen (3 Klemmen oben: N/PE/L1, 2 Klemmen
// unten: L3/L2), keine kreisförmige Anordnung wie bei Steckdose/
// Drehstromsteckdose, da hier keine Steckverbindung mit Führungsnase nötig ist.

const HERD_GEHAEUSE_MM = 89, HERD_GEHAEUSE_RX = 2;
const HERD_BOX_W = 21.886889, HERD_BOX_H = 10.688946;
const HERD_GREY_DX = -4.806, HERD_GREY_DY = 0.068; // Messspitzen-Kontakt (grau)
const HERD_COLOR_DX = 4.726, HERD_COLOR_DY = 0.279; // Funktions-Kennzeichnung
const HERD_CAP_W = 8.652956, HERD_CAP_H = 2.2904885;
const HERD_CAP1_DX = -5.599, HERD_CAP2_DX = 5.046, HERD_CAP_DY = -6.644;

// Klemmen-Mittelpunkte relativ zum Gehäuse-Zentrum (siehe Vorlage, exakt
// vermessen und pro Reihe ausgerichtet); Fallback-Farben entsprechen dem Modell
// (L1=schwarz, L2=braun, L3=grau), tatsächliche Punktfarbe kommt aus `ader.farbe`.
const HERD_KLEMMEN = [
  { funktion: 'N', dx: -26.7, dy: -26.25, farbe: '#2563eb' },
  { funktion: 'PE', dx: 0, dy: -26.25, farbe: `url(#${WAGO_GNGE_ID})` },
  { funktion: 'L1', dx: 26.7, dy: -26.25, farbe: '#111111' },
  { funktion: 'L3', dx: -13.85, dy: 30.9, farbe: '#7c8594' },
  { funktion: 'L2', dx: 13.85, dy: 30.9, farbe: '#8b4513' }
];

function zeichneHerdKlemme(g, bcx, bcy, farbe, ader, onSchraubeKlick) {
  g.appendChild(svgEl('rect', {
    x: bcx - HERD_BOX_W * MM / 2, y: bcy - HERD_BOX_H * MM / 2,
    width: HERD_BOX_W * MM, height: HERD_BOX_H * MM, ...WAGO_GEHAEUSE
  }));
  g.appendChild(svgEl('rect', {
    x: bcx + HERD_CAP1_DX * MM - HERD_CAP_W * MM / 2, y: bcy + HERD_CAP_DY * MM - HERD_CAP_H * MM / 2,
    width: HERD_CAP_W * MM, height: HERD_CAP_H * MM, fill: '#ff7f2a'
  }));
  g.appendChild(svgEl('rect', {
    x: bcx + HERD_CAP2_DX * MM - HERD_CAP_W * MM / 2, y: bcy + HERD_CAP_DY * MM - HERD_CAP_H * MM / 2,
    width: HERD_CAP_W * MM, height: HERD_CAP_H * MM, fill: '#ff7f2a'
  }));
  // Messspitzen-Kontakt (grau) - r=2mm, derselbe reale Radius wie die
  // Reihenklemmen-Schraube (die Vorlage selbst zeichnet ihn größer, siehe
  // docs/referenz/herdanschlussdose_vorlage.svg - hier wie überall sonst im
  // Schaltkasten auf den realen Schraubenradius vereinheitlicht). Der
  // farbige Kreis daneben ist nur eine Funktions-Kennzeichnung, kein eigener
  // Kontakt - nicht klickbar.
  const kx = bcx + HERD_GREY_DX * MM, ky = bcy + HERD_GREY_DY * MM;
  g.appendChild(klickbar(svgEl('circle', { cx: kx, cy: ky, r: 2 * MM, fill: '#666666' }), ader, onSchraubeKlick));
  zeichnePruefbuchsenRand(g, kx, ky, 2 * MM);
  g.appendChild(svgEl('circle', { cx: bcx + HERD_COLOR_DX * MM, cy: bcy + HERD_COLOR_DY * MM, r: HERD_ADERPUNKT_R_MM * MM, fill: farbe, ...ADERPUNKT_RAND }));
}

function zeichneFuenfpoligeAnschlussdose(svg, cx, cy, rotationGrad, adern, onSchraubeKlick) {
  const g = svgEl('g', { transform: `rotate(${rotationGrad}, ${cx}, ${cy})` });
  const w = HERD_GEHAEUSE_MM * MM;
  const x = cx - w / 2, y = cy - w / 2;
  const rx = HERD_GEHAEUSE_RX * MM;

  // Zarter Gehäuseschatten (analog Schuko/CEE) als <path>, um rect[rx]-Zähler unberührt zu lassen.
  g.appendChild(svgEl('path', {
    d: abgerundetesRechteckPfad(x + 1.5, y + 2, w, w, rx),
    fill: 'rgba(15, 23, 42, 0.12)', 'pointer-events': 'none'
  }));
  // Hauptgehäuse (fill="url(#herd-tiefe)" bleibt für test_steckdosen.js erhalten).
  g.appendChild(svgEl('rect', {
    x, y, width: w, height: w, rx,
    fill: `url(#${HERD_TIEFE_ID})`, stroke: '#334155', 'stroke-width': 1.3
  }));
  // Abgesetzte Anschlusskammer im Inneren als <path>.
  const rand = 4.5 * MM;
  g.appendChild(svgEl('path', {
    d: abgerundetesRechteckPfad(x + rand, y + rand, w - 2 * rand, w - 2 * rand, 2 * MM),
    fill: '#f1f5f9', stroke: '#94a3b8', 'stroke-width': 1.1, 'pointer-events': 'none'
  }));
  g.appendChild(svgEl('path', {
    d: abgerundetesRechteckPfad(x + rand + 1.4, y + rand + 1.4, w - 2 * (rand + 1.4), w - 2 * (rand + 1.4), 1.5 * MM),
    fill: 'none', stroke: 'rgba(255, 255, 255, 0.75)', 'stroke-width': 1, 'pointer-events': 'none'
  }));

  // Zwei seitliche Geräte-Befestigungsschrauben (links/rechts mittig im freien Mittelbereich).
  for (const sx of [cx - 35.5 * MM, cx + 35.5 * MM]) {
    const sy = cy + 2 * MM;
    g.appendChild(svgEl('path', {
      d: kreisPfad(sx, sy, 3.1 * MM),
      fill: '#cbd5e1', stroke: '#475569', 'stroke-width': 0.9, 'pointer-events': 'none'
    }));
    g.appendChild(svgEl('line', {
      x1: sx - 2 * MM, y1: sy - 1.5 * MM, x2: sx + 2 * MM, y2: sy + 1.5 * MM,
      stroke: '#475569', 'stroke-width': 1.1, 'stroke-linecap': 'round', 'pointer-events': 'none'
    }));
  }

  // Dezente Zugentlastungs-Schelle mittig zwischen oberer und unterer Klemmenreihe.
  const zugW = 28 * MM, zugH = 7.5 * MM;
  const zugX = cx - zugW / 2, zugY = cy + 2 * MM - zugH / 2;
  g.appendChild(svgEl('path', {
    d: abgerundetesRechteckPfad(zugX, zugY, zugW, zugH, 2.2 * MM),
    fill: '#dce2ea', stroke: '#64748b', 'stroke-width': 1, 'pointer-events': 'none'
  }));
  g.appendChild(svgEl('path', {
    d: abgerundetesRechteckPfad(cx - 7 * MM, zugY + 1.4, 14 * MM, zugH - 2.8, 1.2 * MM),
    fill: '#cbd5e1', stroke: '#94a3b8', 'stroke-width': 0.8, 'pointer-events': 'none'
  }));
  for (const zx of [cx - 10.5 * MM, cx + 10.5 * MM]) {
    g.appendChild(svgEl('path', {
      d: kreisPfad(zx, cy + 2 * MM, 1.8 * MM),
      fill: '#f8fafc', stroke: '#475569', 'stroke-width': 0.8, 'pointer-events': 'none'
    }));
    g.appendChild(svgEl('line', {
      x1: zx - 1.1 * MM, y1: cy + 2 * MM, x2: zx + 1.1 * MM, y2: cy + 2 * MM,
      stroke: '#475569', 'stroke-width': 0.9, 'pointer-events': 'none'
    }));
  }

  for (const { funktion, dx, dy, farbe } of HERD_KLEMMEN) {
    const ader = findeAder(adern, funktion);
    zeichneHerdKlemme(g, cx + dx * MM, cy + dy * MM, klemmenFarbe(ader, farbe), ader, onSchraubeKlick);
  }

  svg.appendChild(g);
}

// --- 5-poliger Kabelabzweigkasten (sim-dq0, sim-h7p, Vorbild: Hensel DK 0606 G) ---
// Graues Aufputzgehäuse mit waagerechter 5-poliger Schraub-Klemmleiste
// (5 senkrechte Klemmen L1, L2, L3, N, PE nebeneinander, passend zu den
// Kabeleinführungen oben und unten), ohne orange WAGO-Hebel. Messpunkte und
// data-Attribute entsprechen der 5-poligen Anschlussdose.
const KASTEN_GEHAEUSE_MM = 86;
const KASTEN_KLEMMEN = [
  { funktion: 'L1', dx: -26, farbe: '#111111' },
  { funktion: 'L2', dx: -13, farbe: '#8b4513' },
  { funktion: 'L3', dx: 0, farbe: '#7c8594' },
  { funktion: 'N', dx: 13, farbe: '#2563eb' },
  { funktion: 'PE', dx: 26, farbe: `url(#${WAGO_GNGE_ID})` }
];

function zeichneKabelabzweigkasten(svg, cx, cy, rotationGrad, adern, onSchraubeKlick) {
  const g = svgEl('g', { transform: `rotate(${rotationGrad}, ${cx}, ${cy})` });
  const halb = KASTEN_GEHAEUSE_MM * MM / 2;

  // Zuleitung/Abgang: dezente Kabeleinführungs-Stutzen oben und unten (bleiben
  // innerhalb der 95-mm-Zelle).
  for (const sy of [cy - halb - 2.5 * MM, cy + halb]) {
    g.appendChild(svgEl('rect', {
      x: cx - 7 * MM, y: sy, width: 14 * MM, height: 2.5 * MM, rx: 1 * MM,
      fill: '#94a0b0', stroke: '#475569', 'stroke-width': 1, 'pointer-events': 'none'
    }));
  }

  // Graues quadratisches Aufputzgehäuse
  g.appendChild(svgEl('rect', {
    x: cx - halb, y: cy - halb, width: KASTEN_GEHAEUSE_MM * MM, height: KASTEN_GEHAEUSE_MM * MM, rx: 3.5 * MM,
    fill: `url(#${ABZWEIGKASTEN_GEHAEUSE_ID})`, stroke: '#475569', 'stroke-width': 1.4
  }));
  // Abgesetzter Innenraum des Kastens
  const innenHalb = halb - 5 * MM;
  g.appendChild(svgEl('rect', {
    x: cx - innenHalb, y: cy - innenHalb, width: innenHalb * 2, height: innenHalb * 2, rx: 2 * MM,
    fill: '#eef2f6', stroke: '#94a3b8', 'stroke-width': 1.1, 'pointer-events': 'none'
  }));
  // Vier Befestigungsschrauben in den Gehäuse-Ecken (Hensel-Stil)
  for (const sx of [-1, 1]) {
    for (const sy of [-1, 1]) {
      g.appendChild(svgEl('circle', {
        cx: cx + sx * (halb - 3.2 * MM), cy: cy + sy * (halb - 3.2 * MM), r: 2.2 * MM,
        fill: '#94a0b0', stroke: '#475569', 'stroke-width': 0.9, 'pointer-events': 'none'
      }));
    }
  }

  // Durchgehender Träger der waagerechten 5-poligen Klemmleiste
  g.appendChild(svgEl('rect', {
    x: cx - 33 * MM, y: cy - 15 * MM, width: 66 * MM, height: 30 * MM, rx: 2 * MM,
    fill: '#cbd5e1', stroke: '#64748b', 'stroke-width': 1, 'pointer-events': 'none'
  }));

  for (const { funktion, dx, farbe } of KASTEN_KLEMMEN) {
    const kx = cx + dx * MM;
    const ader = findeAder(adern, funktion);

    // Einzelner senkrechter Klemmblock (grau, ohne WAGO-Orange)
    g.appendChild(svgEl('rect', {
      x: kx - 5.2 * MM, y: cy - 13 * MM, width: 10.4 * MM, height: 26 * MM, rx: 1.2 * MM,
      fill: '#d3d7de', stroke: '#64748b', 'stroke-width': 0.9, 'pointer-events': 'none'
    }));

    // Klickbarer Messspitzen-Kontakt (grau, wie bei der 5-poligen Anschlussdose)
    const ky = cy - 4.5 * MM;
    g.appendChild(klickbar(svgEl('circle', { cx: kx, cy: ky, r: 2 * MM, fill: '#666666' }), ader, onSchraubeKlick));
    zeichnePruefbuchsenRand(g, kx, ky, 2 * MM);

    // Farbiger Ader-Punkt unter dem Messkontakt
    g.appendChild(svgEl('circle', {
      cx: kx, cy: cy + 5.5 * MM, r: HERD_ADERPUNKT_R_MM * MM,
      fill: klemmenFarbe(ader, farbe), ...ADERPUNKT_RAND, 'pointer-events': 'none'
    }));
  }

  svg.appendChild(g);
}

// Rahmen um die Geräte: doppelte Umrandung im selben Look wie die äußere Box
// des Schaltkastens (siehe view/schaltkasten.js SchaltkastenView.render()) -
// Außenrahmen leichtes Grau, Innenrahmen liegt direkt an der weißen
// Gerätefläche an (kein zusätzlicher grauer Rand dazwischen).
const RAHMEN_INSET = 8;
const STANDORT_STREIFEN = 34;
// Legende der Betriebsmittelkennzeichen (sim-mb5, sim-2t2) unter den Dosen.
const LEGENDE_ZEILE = 15;
const LEGENDE_EINTRAG_ABSTAND = 4;
const LEGENDE_KOPF = 28;
const LEGENDE_ABSTAND = 10;

// Misst die tatsächliche gerenderte Breite eines SVG-Textes in `svg` (hängt
// bereits im DOM), damit auch breite Zeichen wie "W" nicht überlaufen.
function erstelleTextMesser(svg, attrs) {
  const messEl = svgEl('text', { x: 0, y: 0, visibility: 'hidden', ...attrs });
  svg.appendChild(messEl);
  return {
    messe(text) {
      if (!text) return 0;
      messEl.textContent = text;
      return messEl.getComputedTextLength();
    },
    entferne() {
      messEl.remove();
    }
  };
}

// Bricht lange Legendentexte anhand der gemessenen Textbreite um (Wortgrenzen,
// und bei überlangen Einzelwörtern zeichenweise).
function umbrecheLegendenText(text, textMaxBreite, messeBreite) {
  const worte = String(text ?? '').trim().split(/\s+/).filter(Boolean);
  if (worte.length === 0) return [''];
  const zeilen = [];
  let aktuell = '';

  const schiebeLangesWort = (wort) => {
    let teil = '';
    for (const ch of wort) {
      const naechster = teil + ch;
      if (teil && messeBreite(naechster) > textMaxBreite) {
        zeilen.push(teil);
        teil = ch;
      } else {
        teil = naechster;
      }
    }
    return teil;
  };

  for (const wort of worte) {
    if (!aktuell) {
      if (messeBreite(wort) <= textMaxBreite) {
        aktuell = wort;
      } else {
        aktuell = schiebeLangesWort(wort);
      }
    } else if (messeBreite(`${aktuell} ${wort}`) <= textMaxBreite) {
      aktuell += ` ${wort}`;
    } else {
      zeilen.push(aktuell);
      if (messeBreite(wort) <= textMaxBreite) {
        aktuell = wort;
      } else {
        aktuell = schiebeLangesWort(wort);
      }
    }
  }
  if (aktuell) zeilen.push(aktuell);
  return zeilen;
}

// Berechnet Spaltenbreite, Zeilenumbrüche und Gesamthöhe der Legende anhand der
// tatsächlichen Textbreite in `svg`.
function berechneLegendenLayout(svg, breite, legende) {
  if (legende.length === 0) return { hoehe: 0, kzSpalteBreite: 0, eintraege: [] };
  const kzMesser = erstelleTextMesser(svg, { 'font-size': 11, 'font-weight': '700' });
  const maxKzBreite = Math.max(...legende.map((e) => kzMesser.messe(String(e.kennzeichen ?? ''))));
  const kzSpalteBreite = Math.min(Math.floor(breite * 0.45), Math.max(52, Math.ceil(maxKzBreite + 16)));
  const kzMaxTextBreite = Math.max(36, kzSpalteBreite - 12);
  const textMaxBreite = Math.max(60, breite - 12 - kzSpalteBreite - 12);

  const textMesser = erstelleTextMesser(svg, { 'font-size': 11 });
  const eintraege = legende.map((e) => ({
    kennzeichen: e.kennzeichen,
    kzZeilen: umbrecheLegendenText(e.kennzeichen, kzMaxTextBreite, (s) => kzMesser.messe(s)),
    zeilen: umbrecheLegendenText(e.text, textMaxBreite, (s) => textMesser.messe(s))
  }));
  kzMesser.entferne();
  textMesser.entferne();

  const inhaltHoehe = eintraege.reduce(
    (summe, e, i) => summe + Math.max(e.kzZeilen.length, e.zeilen.length) * LEGENDE_ZEILE + (i > 0 ? LEGENDE_EINTRAG_ABSTAND : 0),
    0
  );
  return { hoehe: LEGENDE_KOPF + inhaltHoehe + 8, kzSpalteBreite, eintraege };
}

// Standort-Schild oben links im Steckdosen-Panel, im selben schlichten Stil
// wie das Anlagen-Schild im Schaltkasten (sim-2t2).
function zeichneStandortSchild(svg, x, y, text) {
  const hoehe = 22;
  const messer = erstelleTextMesser(svg, { 'font-size': 11, 'font-weight': '600' });
  const breite = Math.max(40, Math.ceil(messer.messe(text) + 16));
  messer.entferne();

  const g = svgEl('g', {});
  g.appendChild(svgEl('rect', {
    x, y, width: breite, height: hoehe, rx: 2,
    fill: '#ffffff', stroke: '#64748b', 'stroke-width': 1
  }));
  const raum = svgEl('text', {
    x: x + breite / 2, y: y + hoehe / 2 + 4,
    'text-anchor': 'middle', 'font-size': 11, 'font-weight': '600', fill: '#1e293b',
    'data-standort': text
  });
  raum.textContent = text;
  g.appendChild(raum);
  svg.appendChild(g);
}

// Schild mit dem Stromkreis-Kennzeichen an der Dose (sim-2ax, sim-7dx), im selben
// schlichten Stil wie das Standort-Schild. Sitzt als Aufkleber knapp über dem
// jeweiligen Dosenrahmen, links bündig mit dem Einsatz (ca. 55 px links der
// Mitte), und dreht sich nicht mit der Dose. Es fängt keine Klicks ab.
const DOSEN_SCHILD_HOEHE = 16;
const DOSEN_SCHILD_STREIFEN = 16;
const DOSEN_SCHILD_EINSATZ_LINKS_MM = 55.102277 / 2;

// Oberkante des Dosenrahmens relativ zu `cy` (ohne Schatten, der nach unten
// versetzt ist), damit das Schild unabhängig von Typ und Drehung knapp über
// dem Rahmen sitzt.
function dosenRahmenObenRelativ(typ, rotationGrad) {
  if (typ === 'Steckdose') {
    const rad = (rotationGrad || 0) * Math.PI / 180;
    return (Math.abs(Math.cos(rad)) * 76.067119 + Math.abs(Math.sin(rad)) * 79.406654) * MM / 2;
  }
  if (typ === 'Drehstromsteckdose') return DREHSTROM_R_AUSSEN * MM;
  if (typ === '5-polige Anschlussdose') {
    const rad = (rotationGrad || 0) * Math.PI / 180;
    return (Math.abs(Math.cos(rad)) + Math.abs(Math.sin(rad))) * HERD_GEHAEUSE_MM * MM / 2;
  }
  return 32.500786 * MM;
}

function zeichneDosenSchild(svg, cx, cy, typ, rotationGrad, text) {
  const messer = erstelleTextMesser(svg, { 'font-size': 11, 'font-weight': '700' });
  const breite = Math.max(32, Math.ceil(messer.messe(text) + 12));
  messer.entferne();
  const x = cx - DOSEN_SCHILD_EINSATZ_LINKS_MM * MM;
  // 5.5 px Geometrie-Abstand ergibt inkl. Strichstärken ca. 4 px sichtbaren Abstand.
  const y = cy - dosenRahmenObenRelativ(typ, rotationGrad) - DOSEN_SCHILD_HOEHE - 5.5;
  const g = svgEl('g', { 'data-dosen-schild': text, 'pointer-events': 'none' });
  // Zarter Aufkleber-Schatten als <path> (damit [data-dosen-schild] rect eindeutig bleibt).
  g.appendChild(svgEl('path', {
    d: abgerundetesRechteckPfad(x + 0.8, y + 1.2, breite, DOSEN_SCHILD_HOEHE, 2.5),
    fill: 'rgba(15, 23, 42, 0.1)', 'pointer-events': 'none'
  }));
  g.appendChild(svgEl('rect', {
    x, y, width: breite, height: DOSEN_SCHILD_HOEHE, rx: 2.5,
    fill: '#ffffff', stroke: '#64748b', 'stroke-width': 1
  }));
  const t = svgEl('text', {
    x: x + breite / 2, y: y + DOSEN_SCHILD_HOEHE / 2 + 4,
    'text-anchor': 'middle', 'font-size': 11, 'font-weight': '700', fill: '#0f172a'
  });
  t.textContent = text;
  g.appendChild(t);
  svg.appendChild(g);
}

// Weiße Karte mit Überschrift, Trennlinie und dynamisch umbrochenen Einträgen.
function zeichneLegende(svg, x, y, breite, layout) {
  const g = svgEl('g', { 'data-legende': '' });
  g.appendChild(svgEl('rect', {
    x, y, width: breite, height: layout.hoehe, rx: 2,
    fill: '#ffffff', stroke: '#64748b', 'stroke-width': 1
  }));
  const kopf = svgEl('text', { x: x + 12, y: y + 17, 'font-size': 11.5, 'font-weight': '700', fill: '#1e293b' });
  kopf.textContent = 'Legende';
  g.appendChild(kopf);
  g.appendChild(svgEl('line', {
    x1: x + 10, y1: y + 23, x2: x + breite - 10, y2: y + 23,
    stroke: '#cbd5e1', 'stroke-width': 0.9
  }));

  let zeilenY = y + LEGENDE_KOPF + 12;
  layout.eintraege.forEach((eintrag, idx) => {
    if (idx > 0) {
      g.appendChild(svgEl('line', {
        x1: x + 10, y1: zeilenY - 12, x2: x + breite - 10, y2: zeilenY - 12,
        stroke: '#f1f5f9', 'stroke-width': 0.8
      }));
    }
    const kz = svgEl('text', {
      x: x + 12, y: zeilenY, 'font-size': 11, 'font-weight': '700', fill: '#0f172a',
      'data-legende-kennzeichen': eintrag.kennzeichen
    });
    if (eintrag.kzZeilen.length <= 1) {
      kz.textContent = eintrag.kennzeichen;
    } else {
      eintrag.kzZeilen.forEach((teil, zi) => {
        const span = svgEl('tspan', { x: x + 12, dy: zi === 0 ? 0 : LEGENDE_ZEILE });
        span.textContent = teil;
        kz.appendChild(span);
      });
    }
    g.appendChild(kz);

    eintrag.zeilen.forEach((zeile, zi) => {
      const text = svgEl('text', {
        x: x + 12 + layout.kzSpalteBreite, y: zeilenY + zi * LEGENDE_ZEILE,
        'font-size': 11, fill: '#334155'
      });
      text.textContent = zeile;
      g.appendChild(text);
    });
    zeilenY += Math.max(eintrag.kzZeilen.length, eintrag.zeilen.length) * LEGENDE_ZEILE + LEGENDE_EINTRAG_ABSTAND;
  });
  svg.appendChild(g);
}

export const SteckdosenView = {
  render(container, breitePx, anlage, onSchraubeKlick, onKlappdeckelZu = null) {
    const platzierung = anlage.steckdosen_platzierung ?? [];
    container.innerHTML = '';

    // Kein Raster hinterlegt (z.B. die handgepflegte beispiel_eg.json ohne
    // bauteile.md) -> View-Objekt bleibt unsichtbar, kein Fehlerfall.
    // Ausnahme HV (sim-q8h.2): leeres Steckdosenfeld im gewohnten Rahmen zeigen.
    if (platzierung.length === 0) {
      if (anlage.art !== 'hv') {
        container.style.display = 'none';
        return;
      }
      container.style.display = '';
      const gesamtBreite = Number(breitePx);
      const gesamtHoehe = 140;
      const svg = svgEl('svg', {
        width: gesamtBreite,
        height: gesamtHoehe,
        viewBox: `0 0 ${gesamtBreite} ${gesamtHoehe}`,
        'data-steckdosenfeld': 'leer'
      });
      container.appendChild(svg);
      svg.appendChild(svgEl('rect', {
        x: 0, y: 0, width: gesamtBreite, height: gesamtHoehe,
        rx: 6, fill: '#d6dbe3', stroke: '#888888', 'stroke-width': 2
      }));
      svg.appendChild(svgEl('rect', {
        x: RAHMEN_INSET, y: RAHMEN_INSET, width: gesamtBreite - 2 * RAHMEN_INSET, height: gesamtHoehe - 2 * RAHMEN_INSET,
        rx: 4, fill: '#e8ecf2', stroke: '#b4bcc8', 'stroke-width': 1.5
      }));
      if (anlage.standort) {
        zeichneStandortSchild(svg, RAHMEN_INSET + 10, RAHMEN_INSET + 6, anlage.standort);
      }
      const hinweis = svgEl('text', {
        x: gesamtBreite / 2, y: gesamtHoehe / 2 + 5,
        'text-anchor': 'middle', 'font-size': 15, 'font-weight': '500', fill: '#64748b'
      });
      hinweis.textContent = 'Steckdosenfeld (noch leer)';
      svg.appendChild(hinweis);
      return;
    }
    container.style.display = '';

    const maxRow = Math.max(...platzierung.map((p) => p.row));
    const maxCol = Math.max(...platzierung.map((p) => p.col));
    const zellePx = ZELLE_MM * MM;
    const hatKlappdeckel = platzierung.some((p) => p.klappdeckel === true);
    // Geöffnete IP44-Klappdeckel ragen über die 95-mm-Zelle hinaus. Damit sie
    // weder am SVG-Rand abgeschnitten werden noch Kontakte von Nachbardosen
    // verdecken, erhalten Anlagen mit Klappdeckel zusätzlichen Zellen- und
    // Randabstand; ohne Klappdeckel bleibt das Raster unverändert.
    const klappdeckelAbstand = hatKlappdeckel ? 56 : 0;
    const spalteBreite = zellePx + klappdeckelAbstand;
    const seitenRand = hatKlappdeckel ? klappdeckelAbstand / 2 : 0;
    const inhaltBreite = (maxCol + 1) * spalteBreite + 2 * seitenRand;
    // Hat eine Dose ein Schild (sim-2ax), bekommt jede Reihe oben einen
    // Streifen dafür; ohne Schilder bleibt das Raster wie vorher.
    const schildStreifen = platzierung.some((p) => p.schild) ? DOSEN_SCHILD_STREIFEN : 0;
    const obenStreifen = Math.max(schildStreifen, klappdeckelAbstand);
    const untenStreifen = klappdeckelAbstand;
    const reiheHoehe = zellePx + obenStreifen;
    const roheInhaltHoehe = (maxRow + 1) * reiheHoehe + untenStreifen;

    // Breite exakt wie der Schaltkasten (von controller/app.js durchgereicht,
    // wie schon bei Messgerät/Protokoll) - Höhe wächst mit dem Raster.
    const gesamtBreite = Number(breitePx);
    const verfuegbareBreite = gesamtBreite - 2 * RAHMEN_INSET;
    const skala = inhaltBreite > verfuegbareBreite ? verfuegbareBreite / inhaltBreite : 1;
    const inhaltHoehe = roheInhaltHoehe * skala;
    // Mit Standort (sim-3jr) ein eigener Streifen oben für die Raumbezeichnung,
    // damit sie die Dosen der ersten Reihe nicht überdeckt.
    const kopfHoehe = anlage.standort ? STANDORT_STREIFEN : 0;
    const legende = anlage.kennzeichnung?.legende ?? [];
    const legendeBreite = gesamtBreite - 2 * RAHMEN_INSET - 20;

    // SVG zuerst anhängen, damit berechneLegendenLayout() und zeichneStandortSchild()
    // reale Textbreiten über getComputedTextLength() messen können.
    const svg = svgEl('svg', { width: gesamtBreite });
    container.appendChild(svg);

    const legendenLayout = berechneLegendenLayout(svg, legendeBreite, legende);
    const legendeHoehe = legende.length > 0 ? legendenLayout.hoehe + LEGENDE_ABSTAND : 0;
    const gesamtHoehe = inhaltHoehe + kopfHoehe + legendeHoehe + 2 * RAHMEN_INSET;
    svg.setAttribute('height', gesamtHoehe);
    svg.setAttribute('viewBox', `0 0 ${gesamtBreite} ${gesamtHoehe}`);
    legeTiefenVerlaufAn(svg);

    // Äußere Rahmenlinie, leichtes Grau.
    svg.appendChild(svgEl('rect', {
      x: 0, y: 0, width: gesamtBreite, height: gesamtHoehe,
      rx: 6, fill: '#d6dbe3', stroke: '#888888', 'stroke-width': 2
    }));
    // Innere Rahmenlinie liegt DIREKT an der leicht abgetönten Gerätefläche
    // an (sim-nwe.1), damit sich weiße Schuko-Dosen sauber vom Panel abheben.
    svg.appendChild(svgEl('rect', {
      x: RAHMEN_INSET, y: RAHMEN_INSET, width: gesamtBreite - 2 * RAHMEN_INSET, height: gesamtHoehe - 2 * RAHMEN_INSET,
      rx: 4, fill: '#e8ecf2', stroke: '#b4bcc8', 'stroke-width': 1.5
    }));

    // Raum des Verteilers oben links als Schild (sim-3jr, sim-2t2); der Prüfling
    // überträgt ihn in die Kopfdaten "Standort".
    if (anlage.standort) {
      zeichneStandortSchild(svg, RAHMEN_INSET + 10, RAHMEN_INSET + 6, anlage.standort);
    }

    // Raster horizontal mittig in der weißen Fläche platziert.
    const inhaltX = RAHMEN_INSET + (verfuegbareBreite - inhaltBreite * skala) / 2;
    const gTransform = skala < 1
      ? `translate(${inhaltX}, ${RAHMEN_INSET + kopfHoehe}) scale(${skala})`
      : `translate(${inhaltX}, ${RAHMEN_INSET + kopfHoehe})`;
    const g = svgEl('g', { transform: gTransform });
    svg.appendChild(g);

    for (const platz of platzierung) {
      const cx = seitenRand + platz.col * spalteBreite + spalteBreite / 2;
      const cy = platz.row * reiheHoehe + obenStreifen + zellePx / 2;
      const stromkreis = findeStromkreis(anlage, platz.sk);
      const adern = stromkreis?.leitung?.adern;
      // Eigene Gruppe je Gerät mit seiner Rasterposition (`data-endstelle` =
      // "Reihe-Spalte"), damit mehrere Dosen desselben Stromkreises (gleiche
      // Netz-IDs) unterscheidbar bleiben.
      const geraet = svgEl('g', { 'data-endstelle': `${platz.row}-${platz.col}` });
      g.appendChild(geraet);
      // Typ je Dose (`platz.endstelle`, sim-lfi), sonst der des Stromkreises.
      const typ = platz.endstelle ?? stromkreis?.endstelle;
      const klappdeckel = platz.klappdeckel === true;
      // Schild mit Kennzeichen (sim-2ax, sim-7dx), nur wenn die Anlage eins vorgibt.
      // Vor der Dose zeichnen, damit ein geöffneter Klappdeckel (sim-k3j) es
      // überdecken darf.
      if (platz.schild) zeichneDosenSchild(geraet, cx, cy, typ, platz.rotation, platz.schild);
      if (typ === 'Steckdose') {
        zeichneSteckdose(geraet, cx, cy, platz.rotation, adern, onSchraubeKlick, klappdeckel, onKlappdeckelZu);
      } else if (typ === 'Drehstromsteckdose') {
        zeichneDrehstromsteckdose(geraet, cx, cy, platz.rotation, adern, onSchraubeKlick, klappdeckel, onKlappdeckelZu);
      } else if (typ === '5-polige Anschlussdose') {
        zeichneFuenfpoligeAnschlussdose(geraet, cx, cy, platz.rotation, adern, onSchraubeKlick);
      } else if (typ === '5-poliger Kabelabzweigkasten' || typ === 'Kabelabzweigkasten') {
        zeichneKabelabzweigkasten(geraet, cx, cy, platz.rotation, adern, onSchraubeKlick);
      } else {
        // Lichtauslass (und alle anderen, noch nicht eigens gezeichneten
        // Endstellen-Typen) -> Anschlussdose mit drei Steckklemmen.
        zeichneAnschlussdose(geraet, cx, cy, platz.rotation, adern, onSchraubeKlick);
      }
    }

    if (legende.length > 0) {
      zeichneLegende(svg, RAHMEN_INSET + 10, RAHMEN_INSET + kopfHoehe + inhaltHoehe,
        legendeBreite, legendenLayout);
    }
  }
};
