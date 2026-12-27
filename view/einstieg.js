// Einstiegsseite (index.html ohne ?anlage=): horizontale Straßenansicht mit
// halbtransparenten Gebäuden (Röntgenblick auf UV und vorbereitete HV) aus
// anlagen/katalog.json. Jeder Eintrag verlinkt per Direkt-URL (?anlage=<pfad>).

const SVG_NS = 'http://www.w3.org/2000/svg';

// Gemeinsames Koordinatensystem der Haus-SVGs: Bodenlinie (EG-Unterkante)
// liegt bei y = 225, damit Keller (-1) darunter und bis zu 3 Geschosse
// darüber auf einer durchlaufenden Straßenlinie stehen.
const SVG_BREITE = 340;
const SVG_HOEHE = 310;
const BODEN_Y = 225;
const ETAGEN_HOEHE = 58;

function htmlEl(tag, attrs = {}, text) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  if (text !== undefined) e.textContent = text;
  return e;
}

function svgEl(tag, attrs = {}, text) {
  const e = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  if (text !== undefined) e.textContent = text;
  return e;
}

export function anlagenLink(pfad) {
  return `?anlage=${encodeURI(pfad)}`;
}

// Y-Bereich einer Etage (-1 = Keller, 0 = EG, 1 = OG, 2 = 2. OG)
function etagenY(etage) {
  const unten = BODEN_Y - etage * ETAGEN_HOEHE;
  return { oben: unten - ETAGEN_HOEHE, unten };
}

function zeichneStrasseUndGrund(svg, hatKeller) {
  // Himmel-Hintergrundfläche dezent
  svg.appendChild(svgEl('rect', {
    x: 0, y: 0, width: SVG_BREITE, height: BODEN_Y,
    fill: '#eef2f7'
  }));
  // Straßenfläche unter der Bodenlinie (einheitlich über alle Karten, damit
  // die Straße nahtlos durchläuft; Keller liegt halbtransparent darüber)
  svg.appendChild(svgEl('rect', {
    x: 0, y: BODEN_Y, width: SVG_BREITE, height: SVG_HOEHE - BODEN_Y,
    fill: '#cbd5e1'
  }));
  // Gehweg / Bordstein
  svg.appendChild(svgEl('rect', {
    x: 0, y: BODEN_Y, width: SVG_BREITE, height: 8,
    fill: '#94a3b8'
  }));
  svg.appendChild(svgEl('line', {
    x1: 0, y1: BODEN_Y, x2: SVG_BREITE, y2: BODEN_Y,
    stroke: '#475569', 'stroke-width': 2
  }));
  svg.appendChild(svgEl('line', {
    x1: 0, y1: BODEN_Y + 8, x2: SVG_BREITE, y2: BODEN_Y + 8,
    stroke: '#64748b', 'stroke-width': 1
  }));
  // Durchgehende Straßenmarkierung (bei Häusern mit Keller links/rechts voll
  // sichtbar und durch den halbtransparenten Keller dezent fortgeführt)
  svg.appendChild(svgEl('line', {
    x1: 0, y1: BODEN_Y + 38, x2: SVG_BREITE, y2: BODEN_Y + 38,
    stroke: '#f8fafc', 'stroke-width': 3, 'stroke-dasharray': '22 18',
    opacity: hatKeller ? 0.65 : 0.75
  }));
}

function hausGeometrie(gebaeude) {
  const maxEtage = Math.max(0, ...gebaeude.etagen);
  const hatKeller = gebaeude.etagen.includes(-1);
  const breite = gebaeude.typ === 'zfh' ? 256 : gebaeude.typ === 'gewerbe' ? 274 : 226;
  const links = (SVG_BREITE - breite) / 2;
  const rechts = links + breite;
  const dachTraufeY = BODEN_Y - (maxEtage + 1) * ETAGEN_HOEHE;
  return { maxEtage, hatKeller, breite, links, rechts, dachTraufeY };
}

function zeichneFenster(svg, x, y, w, h, mitSprosse = false, mitLaeden = false) {
  if (mitLaeden) {
    // Grüne Klappläden links und rechts neben dem Fenster
    const ladenW = 4.2;
    for (const lx of [x - ladenW - 1, x + w + 1]) {
      svg.appendChild(svgEl('rect', {
        x: lx, y: y + 0.5, width: ladenW, height: h - 1, rx: 0.5,
        fill: 'rgba(22, 101, 52, 0.52)', stroke: '#14532d', 'stroke-width': 0.7
      }));
    }
  }
  // Halbtransparentes Fenster mit Rahmen, Fensterbank und leichtem Glasreflex
  svg.appendChild(svgEl('rect', {
    x, y, width: w, height: h, rx: 1,
    fill: 'rgba(203, 213, 225, 0.34)', stroke: '#64748b', 'stroke-width': 1, opacity: 0.7
  }));
  svg.appendChild(svgEl('line', {
    x1: x - 1.5, y1: y + h + 0.5, x2: x + w + 1.5, y2: y + h + 0.5,
    stroke: '#475569', 'stroke-width': 1.6, opacity: 0.55
  }));
  if (mitSprosse) {
    svg.appendChild(svgEl('line', {
      x1: x + w / 2, y1: y, x2: x + w / 2, y2: y + h,
      stroke: '#64748b', 'stroke-width': 0.8, opacity: 0.6
    }));
    svg.appendChild(svgEl('line', {
      x1: x, y1: y + h * 0.45, x2: x + w, y2: y + h * 0.45,
      stroke: '#64748b', 'stroke-width': 0.8, opacity: 0.6
    }));
  } else {
    svg.appendChild(svgEl('line', {
      x1: x + 3, y1: y + h - 4, x2: x + w - 4, y2: y + 4,
      stroke: '#ffffff', 'stroke-width': 1, opacity: 0.45
    }));
  }
}

function zeichneSchornstein(svg, x, dachLinksY, dachRechtsY, hoehe) {
  // Gemauerter Klinker-Schornstein, dessen Unterkante exakt der Dachschräge folgt
  const w = 16;
  const obenY = Math.min(dachLinksY, dachRechtsY) - hoehe;
  svg.appendChild(svgEl('polygon', {
    points: `${x},${obenY} ${x + w},${obenY} ${x + w},${dachRechtsY} ${x},${dachLinksY}`,
    fill: 'rgba(180, 83, 9, 0.52)', stroke: '#7c2d12', 'stroke-width': 1.3, 'stroke-linejoin': 'round', opacity: 0.88
  }));
  const maxFugeY = Math.min(dachLinksY, dachRechtsY) - 2;
  for (let fy = obenY + 5; fy <= maxFugeY; fy += 5) {
    svg.appendChild(svgEl('line', {
      x1: x + 1, y1: fy, x2: x + w - 1, y2: fy,
      stroke: '#fef3c7', 'stroke-width': 0.7, opacity: 0.5
    }));
  }
  // Schornstein-Abdeckplatte oben
  svg.appendChild(svgEl('rect', {
    x: x - 2, y: obenY - 3.5, width: w + 4, height: 3.5, rx: 0.8,
    fill: 'rgba(71, 85, 105, 0.7)', stroke: '#334155', 'stroke-width': 1
  }));
}

function zeichneFachwerkhaus(svg, gebaeude, geo) {
  const { links, rechts, breite, dachTraufeY, maxEtage } = geo;
  const firstY = dachTraufeY - 50;
  const mitteX = (links + rechts) / 2;

  // Schornstein exakt auf der rechten Dachschräge
  const schornsteinX = rechts - 60;
  const schornsteinW = 16;
  const dachYBei = (px) => firstY + ((px - mitteX) / (rechts + 10 - mitteX)) * (dachTraufeY - firstY);
  zeichneSchornstein(svg, schornsteinX, dachYBei(schornsteinX), dachYBei(schornsteinX + schornsteinW), 20);

  // Halbtransparente Gefach-Fassade (warmer Kalkputz)
  svg.appendChild(svgEl('rect', {
    x: links, y: dachTraufeY, width: breite, height: BODEN_Y - dachTraufeY,
    fill: 'rgba(250, 247, 240, 0.56)', stroke: '#57534e', 'stroke-width': 2
  }));

  // Sockelband am EG-Boden
  svg.appendChild(svgEl('rect', {
    x: links + 1, y: BODEN_Y - 5, width: breite - 2, height: 5,
    fill: 'rgba(120, 113, 108, 0.28)'
  }));

  // Holzfachwerk (halbtransparent, damit Innenleben/Steigleitung durchscheint;
  // rechter Bereich um UV-Beschriftung bleibt frei von diagonalen Streben)
  const holz = 'rgba(120, 72, 36, 0.45)';
  const holzRand = 'rgba(92, 52, 24, 0.55)';
  const balken = (x, y, w, h) => svg.appendChild(svgEl('rect', {
    x, y, width: w, height: h, fill: holz, stroke: holzRand, 'stroke-width': 0.6
  }));
  const strebe = (x1, y1, x2, y2) => svg.appendChild(svgEl('line', {
    x1, y1, x2, y2, stroke: holz, 'stroke-width': 3.5, 'stroke-linecap': 'butt'
  }));

  // Vertikale Ständer: links, rechts und Trennständer vor dem Verteilerbereich
  const trennX = links + 74;
  balken(links, dachTraufeY, 4.5, BODEN_Y - dachTraufeY);
  balken(rechts - 4.5, dachTraufeY, 4.5, BODEN_Y - dachTraufeY);
  balken(trennX, dachTraufeY, 4, BODEN_Y - dachTraufeY);

  // Horizontale Schwellen & Rähme pro Etage
  for (let e = 0; e <= maxEtage; e++) {
    const { oben, unten } = etagenY(e);
    balken(links, oben, breite, 4);
    if (e === 0) balken(links, unten - 4, breite, 4);
    // Waagerechter Brüstungsriegel unter den Fenstern im OG
    if (e > 0) {
      balken(links + 4, unten - 14, trennX - links - 4, 3);
    }
  }

  // Satteldach mit Fachwerk-Giebel und breiter Ortgang-Leiste
  svg.appendChild(svgEl('polygon', {
    points: `${links - 10},${dachTraufeY} ${mitteX},${firstY} ${rechts + 10},${dachTraufeY}`,
    fill: 'rgba(180, 83, 9, 0.24)', stroke: '#475569', 'stroke-width': 2, 'stroke-linejoin': 'round'
  }));
  // Fachwerk-Ständer im Giebeldreieck (laufen sauber bis unter Dachschräge/Ortgang)
  const giegelRiegelY = firstY + 20;
  const riegelHalbB = ((giegelRiegelY - firstY) / (dachTraufeY - firstY)) * (mitteX - (links - 10));
  svg.appendChild(svgEl('line', {
    x1: mitteX, y1: firstY + 1, x2: mitteX, y2: dachTraufeY,
    stroke: holz, 'stroke-width': 3.5
  }));
  svg.appendChild(svgEl('line', {
    x1: mitteX - riegelHalbB + 2, y1: giegelRiegelY, x2: mitteX + riegelHalbB - 2, y2: giegelRiegelY,
    stroke: holz, 'stroke-width': 3
  }));
  svg.appendChild(svgEl('line', {
    x1: mitteX - 42, y1: dachTraufeY, x2: mitteX, y2: giegelRiegelY,
    stroke: holz, 'stroke-width': 2.5
  }));
  svg.appendChild(svgEl('line', {
    x1: mitteX + 42, y1: dachTraufeY, x2: mitteX, y2: giegelRiegelY,
    stroke: holz, 'stroke-width': 2.5
  }));
  // Breitere Dachrand-Leiste (Ortgang), damit die Giebelbalken sauber abschließen
  svg.appendChild(svgEl('polyline', {
    points: `${links - 11},${dachTraufeY} ${mitteX},${firstY} ${rechts + 11},${dachTraufeY}`,
    fill: 'none', stroke: '#475569', 'stroke-width': 4.5, 'stroke-linecap': 'round', 'stroke-linejoin': 'round'
  }));

  // Haustür im EG links + Sprossenfenster mit grünen Klappläden
  svg.appendChild(svgEl('rect', {
    x: links + 31, y: BODEN_Y - 44, width: 17, height: 40, rx: 1,
    fill: 'rgba(120, 72, 36, 0.28)', stroke: '#64748b', 'stroke-width': 1.2
  }));
  svg.appendChild(svgEl('rect', {
    x: links + 34.5, y: BODEN_Y - 39, width: 10, height: 13, rx: 0.5,
    fill: 'rgba(203, 213, 225, 0.45)', stroke: '#64748b', 'stroke-width': 0.8
  }));
  for (const etage of gebaeude.etagen.filter((e) => e >= 0)) {
    const { oben } = etagenY(etage);
    const fensterX = etage === 0 ? [links + 55] : [links + 31, links + 55];
    for (const fx of fensterX) zeichneFenster(svg, fx, oben + 14, 14, 21, true, true);
  }
}

function zeichneFachwerkTrauf(svg, gebaeude, geo) {
  const { links, rechts, breite, dachTraufeY, maxEtage } = geo;
  const firstY = dachTraufeY - 44;

  zeichneSchornstein(svg, rechts - 62, firstY, firstY, 16);

  // EG: grauer Putz, OG: warmer Kalkputz mit Fachwerk
  const egOben = BODEN_Y - ETAGEN_HOEHE;
  svg.appendChild(svgEl('rect', {
    x: links, y: egOben, width: breite, height: BODEN_Y - egOben,
    fill: 'rgba(226, 232, 240, 0.54)', stroke: '#57534e', 'stroke-width': 2
  }));
  if (maxEtage >= 1) {
    svg.appendChild(svgEl('rect', {
      x: links, y: dachTraufeY, width: breite, height: egOben - dachTraufeY,
      fill: 'rgba(250, 247, 240, 0.58)', stroke: '#57534e', 'stroke-width': 2
    }));
    const holz = 'rgba(120, 72, 36, 0.48)';
    const balken = (x, y, w, h) => svg.appendChild(svgEl('rect', {
      x, y, width: w, height: h, fill: holz
    }));
    balken(links, dachTraufeY, breite, 4);
    balken(links, egOben - 3.5, breite, 3.5);
    for (const sx of [links, links + 52, links + 96, rechts - 4.5]) {
      balken(sx, dachTraufeY, 4.5, egOben - dachTraufeY);
    }
    balken(links + 4, egOben - 14, 92, 3);
  }

  // Traufständiges Satteldach mit Zwerchhaus-Giebel links-mittig
  svg.appendChild(svgEl('polygon', {
    points: `${links - 8},${dachTraufeY} ${links + 18},${firstY} ${rechts - 18},${firstY} ${rechts + 8},${dachTraufeY}`,
    fill: 'rgba(180, 83, 9, 0.27)', stroke: '#475569', 'stroke-width': 2, 'stroke-linejoin': 'round'
  }));
  // Zwerchhaus (Giebelaufsatz über dem linken Bereich)
  const zwLinks = links + 26;
  const zwBreite = 64;
  const zwSpitzeY = firstY - 10;
  svg.appendChild(svgEl('polygon', {
    points: `${zwLinks},${dachTraufeY} ${zwLinks},${firstY + 8} ${zwLinks + zwBreite / 2},${zwSpitzeY} ${zwLinks + zwBreite},${firstY + 8} ${zwLinks + zwBreite},${dachTraufeY}`,
    fill: 'rgba(241, 245, 249, 0.72)', stroke: '#475569', 'stroke-width': 1.8, 'stroke-linejoin': 'round'
  }));
  zeichneFenster(svg, zwLinks + 14, firstY + 13, 14, 19, true);
  zeichneFenster(svg, zwLinks + 36, firstY + 13, 14, 19, true);

  // Überdachte Eingangstür im EG links + Fenster im EG/OG
  svg.appendChild(svgEl('rect', {
    x: links + 32, y: BODEN_Y - 40, width: 18, height: 40, rx: 1,
    fill: 'rgba(120, 72, 36, 0.30)', stroke: '#64748b', 'stroke-width': 1.2
  }));
  svg.appendChild(svgEl('polygon', {
    points: `${links + 28},${BODEN_Y - 40} ${links + 41},${BODEN_Y - 49} ${links + 54},${BODEN_Y - 40}`,
    fill: 'rgba(180, 83, 9, 0.32)', stroke: '#475569', 'stroke-width': 1.2
  }));
  for (const etage of gebaeude.etagen.filter((e) => e >= 0)) {
    const { oben } = etagenY(etage);
    const fensterX = etage === 0 ? [links + 62] : [links + 32, links + 62];
    for (const fx of fensterX) zeichneFenster(svg, fx, oben + 14, 16, 20, false);
  }
}

function zeichnePutzhaus(svg, gebaeude, geo) {
  const { links, rechts, breite, dachTraufeY } = geo;
  const firstY = dachTraufeY - 52;

  zeichneSchornstein(svg, rechts - 64, firstY, firstY, 16);

  // Weißes Putzhaus mit dezentem Sockel
  svg.appendChild(svgEl('rect', {
    x: links, y: dachTraufeY, width: breite, height: BODEN_Y - dachTraufeY,
    fill: 'rgba(255, 255, 255, 0.62)', stroke: '#475569', 'stroke-width': 2
  }));
  svg.appendChild(svgEl('rect', {
    x: links + 1, y: BODEN_Y - 6, width: breite - 2, height: 6,
    fill: 'rgba(148, 163, 184, 0.28)'
  }));

  // Hohes rotes Ziegeldach (traufständig) mit Dachflächenfenstern
  svg.appendChild(svgEl('polygon', {
    points: `${links - 8},${dachTraufeY} ${links + 14},${firstY} ${rechts - 14},${firstY} ${rechts + 8},${dachTraufeY}`,
    fill: 'rgba(180, 83, 9, 0.28)', stroke: '#475569', 'stroke-width': 2, 'stroke-linejoin': 'round'
  }));
  for (const dx of [links + 68, links + 116]) {
    svg.appendChild(svgEl('rect', {
      x: dx, y: firstY + 18, width: 16, height: 18, rx: 1,
      fill: 'rgba(226, 232, 240, 0.52)', stroke: '#475569', 'stroke-width': 1.2
    }));
  }

  // Eingangstür mit kleinem Rundbogen-Vordach + Sprossenfenster
  svg.appendChild(svgEl('rect', {
    x: links + 34, y: BODEN_Y - 42, width: 19, height: 42, rx: 1,
    fill: 'rgba(100, 116, 139, 0.28)', stroke: '#64748b', 'stroke-width': 1.2
  }));
  svg.appendChild(svgEl('path', {
    d: `M ${links + 31} ${BODEN_Y - 44} Q ${links + 43.5} ${BODEN_Y - 52} ${links + 56} ${BODEN_Y - 44}`,
    fill: 'none', stroke: '#475569', 'stroke-width': 2, opacity: 0.75
  }));
  for (const etage of gebaeude.etagen.filter((e) => e >= 0)) {
    const { oben } = etagenY(etage);
    const fensterX = etage === 0 ? [links + 64] : [links + 35, links + 64];
    for (const fx of fensterX) zeichneFenster(svg, fx, oben + 14, 17, 22, true);
  }
}

function zeichneGelbesWohnhaus(svg, gebaeude, geo) {
  const { links, rechts, breite, dachTraufeY } = geo;
  const firstY = dachTraufeY - 42;

  zeichneSchornstein(svg, rechts - 68, firstY, firstY, 16);

  // Warmgelbe Putzfassade mit Grausockel
  svg.appendChild(svgEl('rect', {
    x: links, y: dachTraufeY, width: breite, height: BODEN_Y - dachTraufeY,
    fill: 'rgba(254, 243, 199, 0.62)', stroke: '#57534e', 'stroke-width': 2
  }));
  svg.appendChild(svgEl('rect', {
    x: links + 1, y: BODEN_Y - 7, width: breite - 2, height: 7,
    fill: 'rgba(100, 116, 139, 0.30)'
  }));

  // Rotes Satteldach mit Mittel-Zwerchhaus
  svg.appendChild(svgEl('polygon', {
    points: `${links - 8},${dachTraufeY} ${links + 18},${firstY} ${rechts - 18},${firstY} ${rechts + 8},${dachTraufeY}`,
    fill: 'rgba(180, 83, 9, 0.28)', stroke: '#475569', 'stroke-width': 2, 'stroke-linejoin': 'round'
  }));
  const zwMitte = (links + rechts) / 2 - 14;
  const zwBreite = 62;
  svg.appendChild(svgEl('polygon', {
    points: `${zwMitte - zwBreite / 2},${dachTraufeY} ${zwMitte - zwBreite / 2},${firstY + 6} ${zwMitte},${firstY - 12} ${zwMitte + zwBreite / 2},${firstY + 6} ${zwMitte + zwBreite / 2},${dachTraufeY}`,
    fill: 'rgba(254, 243, 199, 0.72)', stroke: '#57534e', 'stroke-width': 1.8, 'stroke-linejoin': 'round'
  }));
  zeichneFenster(svg, zwMitte - 18, firstY + 11, 14, 20, true);
  zeichneFenster(svg, zwMitte + 4, firstY + 11, 14, 20, true);

  // Freitreppe & Eingangstür im EG links-mittig
  svg.appendChild(svgEl('rect', {
    x: links + 40, y: BODEN_Y - 45, width: 20, height: 37, rx: 1,
    fill: 'rgba(120, 72, 36, 0.30)', stroke: '#57534e', 'stroke-width': 1.2
  }));
  for (let s = 0; s < 3; s++) {
    svg.appendChild(svgEl('rect', {
      x: links + 38 - s * 2, y: BODEN_Y - 8 + s * 2.6, width: 24 + s * 4, height: 2.6,
      fill: 'rgba(148, 163, 184, 0.55)', stroke: '#475569', 'stroke-width': 0.6
    }));
  }

  for (const etage of gebaeude.etagen.filter((e) => e >= 0)) {
    const { oben } = etagenY(etage);
    const fensterX = etage === 0 ? [links + 74] : [links + 38, links + 74];
    for (const fx of fensterX) zeichneFenster(svg, fx, oben + 13, 17, 23, true);
  }
}

function zeichneModernesWohnhaus(svg, gebaeude, geo) {
  const { links, rechts, breite, dachTraufeY } = geo;
  const firstY = dachTraufeY - 42;

  // Moderne weiße Putzfassade
  svg.appendChild(svgEl('rect', {
    x: links, y: dachTraufeY, width: breite, height: BODEN_Y - dachTraufeY,
    fill: 'rgba(255, 255, 255, 0.66)', stroke: '#475569', 'stroke-width': 2
  }));

  // Anthrazit-Satteldach mit PV-Anlage
  svg.appendChild(svgEl('polygon', {
    points: `${links - 8},${dachTraufeY} ${links + 20},${firstY} ${rechts - 20},${firstY} ${rechts + 8},${dachTraufeY}`,
    fill: 'rgba(30, 41, 59, 0.34)', stroke: '#334155', 'stroke-width': 2, 'stroke-linejoin': 'round'
  }));
  // PV-Modulfeld auf dem Dach
  const pvX = links + 34;
  const pvY = firstY + 7;
  const pvW = 92;
  const pvH = 28;
  svg.appendChild(svgEl('rect', {
    x: pvX, y: pvY, width: pvW, height: pvH, rx: 1.5,
    fill: 'rgba(30, 58, 138, 0.52)', stroke: '#1e3a8a', 'stroke-width': 1.2
  }));
  for (let px = pvX + 23; px < pvX + pvW; px += 23) {
    svg.appendChild(svgEl('line', {
      x1: px, y1: pvY, x2: px, y2: pvY + pvH,
      stroke: '#93c5fd', 'stroke-width': 0.8, opacity: 0.55
    }));
  }
  svg.appendChild(svgEl('line', {
    x1: pvX, y1: pvY + pvH / 2, x2: pvX + pvW, y2: pvY + pvH / 2,
    stroke: '#93c5fd', 'stroke-width': 0.8, opacity: 0.55
  }));

  // Wärmepumpen-Außengerät links am Haus (am Boden)
  const wpX = links + 32;
  const wpY = BODEN_Y - 22;
  svg.appendChild(svgEl('rect', {
    x: wpX, y: wpY, width: 22, height: 22, rx: 1.5,
    fill: 'rgba(241, 245, 249, 0.85)', stroke: '#475569', 'stroke-width': 1.2
  }));
  svg.appendChild(svgEl('circle', {
    cx: wpX + 11, cy: wpY + 11, r: 6.5,
    fill: 'rgba(148, 163, 184, 0.35)', stroke: '#475569', 'stroke-width': 1
  }));

  // Breite moderne Fenster + graue Balkonbrüstung im OG links
  for (const etage of gebaeude.etagen.filter((e) => e >= 0)) {
    const { oben } = etagenY(etage);
    const fensterX = etage === 0 ? [links + 68] : [links + 36, links + 74];
    for (const fx of fensterX) zeichneFenster(svg, fx, oben + 13, 24, 22, false);
    if (etage === 1) {
      svg.appendChild(svgEl('rect', {
        x: links + 32, y: oben + 29, width: 70, height: 11, rx: 1,
        fill: 'rgba(100, 116, 139, 0.42)', stroke: '#475569', 'stroke-width': 1
      }));
    }
  }
}

function zeichneModernesGewerbe(svg, gebaeude, geo) {
  const { links, rechts, breite, dachTraufeY } = geo;

  // Weiß-graue Büro-/Gewerbefassade mit Flachdach-Attika
  svg.appendChild(svgEl('rect', {
    x: links, y: dachTraufeY, width: breite, height: BODEN_Y - dachTraufeY,
    fill: 'rgba(248, 250, 252, 0.62)', stroke: '#475569', 'stroke-width': 2
  }));
  svg.appendChild(svgEl('rect', {
    x: links - 4, y: dachTraufeY - 8, width: breite + 8, height: 8, rx: 1,
    fill: 'rgba(51, 65, 85, 0.42)', stroke: '#334155', 'stroke-width': 1.5
  }));

  // Dunkle Fensterbänder im OG (links bis Mitte, damit rechts Platz für UV bleibt)
  if (geo.maxEtage >= 1) {
    const { oben } = etagenY(1);
    svg.appendChild(svgEl('rect', {
      x: links + 30, y: oben + 13, width: 118, height: 22, rx: 1,
      fill: 'rgba(30, 41, 59, 0.36)', stroke: '#334155', 'stroke-width': 1.2
    }));
    for (const sx of [links + 60, links + 90, links + 120]) {
      svg.appendChild(svgEl('line', {
        x1: sx, y1: oben + 13, x2: sx, y2: oben + 35,
        stroke: '#334155', 'stroke-width': 1
      }));
    }
  }

  // EG: Glaseingang + zwei Rolltore links/mittig
  svg.appendChild(svgEl('rect', {
    x: links + 30, y: BODEN_Y - 40, width: 26, height: 40, rx: 1,
    fill: 'rgba(148, 163, 184, 0.30)', stroke: '#475569', 'stroke-width': 1.2
  }));
  for (const tx of [links + 62, links + 94]) {
    svg.appendChild(svgEl('rect', {
      x: tx, y: BODEN_Y - 38, width: 26, height: 38, rx: 1,
      fill: 'rgba(100, 116, 139, 0.34)', stroke: '#475569', 'stroke-width': 1.2
    }));
    for (let r = 1; r <= 3; r++) {
      svg.appendChild(svgEl('line', {
        x1: tx + 1, y1: BODEN_Y - 38 + r * 9, x2: tx + 25, y2: BODEN_Y - 38 + r * 9,
        stroke: '#475569', 'stroke-width': 0.8, opacity: 0.65
      }));
    }
  }
}

function zeichneZweifamilienhaus(svg, gebaeude, geo) {
  const { links, rechts, breite, dachTraufeY } = geo;
  const firstY = dachTraufeY - 40;

  // Schornstein auf dem Walmdach (auf der Firstkante sitzend)
  zeichneSchornstein(svg, rechts - 66, firstY, firstY, 16);

  // Halbtransparente Putzfassade mit Lisenen & Sockel
  svg.appendChild(svgEl('rect', {
    x: links, y: dachTraufeY, width: breite, height: BODEN_Y - dachTraufeY,
    fill: 'rgba(255, 255, 255, 0.52)', stroke: '#475569', 'stroke-width': 2
  }));
  svg.appendChild(svgEl('rect', {
    x: links + 1, y: BODEN_Y - 6, width: breite - 2, height: 6,
    fill: 'rgba(100, 116, 139, 0.25)'
  }));
  // Dezente Ecklisenen
  for (const lx of [links + 2, rechts - 8]) {
    svg.appendChild(svgEl('rect', {
      x: lx, y: dachTraufeY + 2, width: 6, height: BODEN_Y - dachTraufeY - 8,
      fill: 'rgba(148, 163, 184, 0.16)'
    }));
  }

  // Walmdach (Schiefergrau, halbtransparent) mit Firstlinie & Traufkante
  svg.appendChild(svgEl('polygon', {
    points: `${links - 8},${dachTraufeY} ${links + 34},${firstY} ${rechts - 34},${firstY} ${rechts + 8},${dachTraufeY}`,
    fill: 'rgba(71, 85, 105, 0.26)', stroke: '#475569', 'stroke-width': 2, 'stroke-linejoin': 'round'
  }));
  svg.appendChild(svgEl('line', {
    x1: links + 34, y1: firstY, x2: rechts - 34, y2: firstY,
    stroke: '#334155', 'stroke-width': 2.5
  }));
  // Kleines Dachflächenfenster
  svg.appendChild(svgEl('rect', {
    x: (links + rechts) / 2 - 12, y: firstY + 12, width: 24, height: 15, rx: 1,
    fill: 'rgba(226, 232, 240, 0.5)', stroke: '#475569', 'stroke-width': 1.2
  }));

  // Zweifamilienhaus-Eingang im EG links: Tür + Vordach (ab links+35, damit 1.OG/EG frei bleiben)
  svg.appendChild(svgEl('rect', {
    x: links + 35, y: BODEN_Y - 42, width: 20, height: 42, rx: 1,
    fill: 'rgba(148, 163, 184, 0.30)', stroke: '#64748b', 'stroke-width': 1.2
  }));
  svg.appendChild(svgEl('rect', {
    x: links + 40, y: BODEN_Y - 36, width: 6, height: 22, rx: 0.5,
    fill: 'rgba(226, 232, 240, 0.45)', stroke: '#64748b', 'stroke-width': 0.8
  }));
  // Vordach über der Haustür
  svg.appendChild(svgEl('line', {
    x1: links + 32, y1: BODEN_Y - 44, x2: links + 58, y2: BODEN_Y - 44,
    stroke: '#475569', 'stroke-width': 2.2, opacity: 0.7
  }));

  // Fenster pro oberirdischer Etage (im OG mit kleinem französischen Balkongeländer)
  for (const etage of gebaeude.etagen.filter((e) => e >= 0)) {
    const { oben } = etagenY(etage);
    const fensterX = etage === 0 ? [links + 65] : [links + 36, links + 64];
    for (const fx of fensterX) zeichneFenster(svg, fx, oben + 13, 19, 23, false);
    if (etage === 1) {
      svg.appendChild(svgEl('rect', {
        x: links + 34, y: oben + 28, width: 23, height: 9,
        fill: 'none', stroke: '#475569', 'stroke-width': 1, opacity: 0.55
      }));
    }
  }
}

function zeichneGewerbehalle(svg, gebaeude, geo) {
  const { links, rechts, breite, dachTraufeY } = geo;

  // Halbtransparente Hallenfassade mit Betonsockel und Stahlstützen-Andeutung
  svg.appendChild(svgEl('rect', {
    x: links, y: dachTraufeY, width: breite, height: BODEN_Y - dachTraufeY,
    fill: 'rgba(248, 250, 252, 0.52)', stroke: '#475569', 'stroke-width': 2
  }));
  svg.appendChild(svgEl('rect', {
    x: links + 1, y: BODEN_Y - 6, width: breite - 2, height: 6,
    fill: 'rgba(100, 116, 139, 0.28)'
  }));
  for (const sx of [links + 18, links + 108, links + 144]) {
    svg.appendChild(svgEl('line', {
      x1: sx, y1: dachTraufeY + 2, x2: sx, y2: BODEN_Y - 6,
      stroke: '#94a3b8', 'stroke-width': 1.5, opacity: 0.35
    }));
  }

  // Pultdach mit Trapezblech-Rippen
  svg.appendChild(svgEl('polygon', {
    points: `${links - 6},${dachTraufeY} ${links - 6},${dachTraufeY - 22} ${rechts + 6},${dachTraufeY - 8} ${rechts + 6},${dachTraufeY}`,
    fill: 'rgba(51, 65, 85, 0.28)', stroke: '#475569', 'stroke-width': 2, 'stroke-linejoin': 'round'
  }));
  for (let rx = links + 14; rx < rechts - 8; rx += 22) {
    const t = (rx - links) / breite;
    const obenY = dachTraufeY - 22 + t * 14;
    svg.appendChild(svgEl('line', {
      x1: rx, y1: obenY + 2, x2: rx, y2: dachTraufeY - 1,
      stroke: '#475569', 'stroke-width': 0.8, opacity: 0.4
    }));
  }

  // Großes Sektionaltor links mit Lichtband + Nebentür + Oberlichtband
  svg.appendChild(svgEl('rect', {
    x: links + 30, y: BODEN_Y - 45, width: 72, height: 45, rx: 1.5,
    fill: 'rgba(148, 163, 184, 0.28)', stroke: '#64748b', 'stroke-width': 1.2
  }));
  for (let i = 1; i <= 3; i++) {
    const ry = BODEN_Y - 45 + i * 11;
    svg.appendChild(svgEl('line', {
      x1: links + 31, y1: ry, x2: links + 101, y2: ry,
      stroke: '#64748b', 'stroke-width': 1, opacity: 0.65
    }));
  }
  // Verglasungsstreifen im Tor
  svg.appendChild(svgEl('rect', {
    x: links + 35, y: BODEN_Y - 31, width: 62, height: 6, rx: 0.5,
    fill: 'rgba(226, 232, 240, 0.5)', stroke: '#64748b', 'stroke-width': 0.7
  }));

  // Nebentür mit Glasausschnitt
  svg.appendChild(svgEl('rect', {
    x: links + 114, y: BODEN_Y - 42, width: 22, height: 42, rx: 1,
    fill: 'rgba(148, 163, 184, 0.28)', stroke: '#64748b', 'stroke-width': 1.2
  }));
  svg.appendChild(svgEl('rect', {
    x: links + 118, y: BODEN_Y - 37, width: 14, height: 14, rx: 0.5,
    fill: 'rgba(226, 232, 240, 0.45)', stroke: '#64748b', 'stroke-width': 0.8
  }));

  // Oberlichtband rechts hoch unter der Decke
  svg.appendChild(svgEl('rect', {
    x: links + 150, y: dachTraufeY + 5, width: 64, height: 10, rx: 1,
    fill: 'rgba(203, 213, 225, 0.34)', stroke: '#64748b', 'stroke-width': 1
  }));
  for (const sx of [links + 171, links + 193]) {
    svg.appendChild(svgEl('line', {
      x1: sx, y1: dachTraufeY + 5, x2: sx, y2: dachTraufeY + 15,
      stroke: '#64748b', 'stroke-width': 0.8, opacity: 0.6
    }));
  }
}

function zeichneFassade(svg, gebaeude, geo) {
  const { links, rechts, breite, hatKeller, maxEtage } = geo;
  const kellerUnten = hatKeller ? BODEN_Y + ETAGEN_HOEHE : BODEN_Y;

  // Keller-Aussparung im Erdreich (halbtransparent über der Straßenmarkierung)
  if (hatKeller) {
    svg.appendChild(svgEl('rect', {
      x: links + 4, y: BODEN_Y + 4, width: breite - 8, height: ETAGEN_HOEHE - 4,
      fill: 'rgba(241, 245, 249, 0.74)', stroke: '#64748b', 'stroke-width': 1.5
    }));
    // Fundamentsohle
    svg.appendChild(svgEl('line', {
      x1: links + 2, y1: kellerUnten, x2: rechts - 2, y2: kellerUnten,
      stroke: '#475569', 'stroke-width': 2.2
    }));
    // Kleines Kellerfenster / Lichtschacht links
    zeichneFenster(svg, links + 30, BODEN_Y + 12, 22, 12, false);
  }

  const stil = gebaeude.stil || gebaeude.typ;
  if (stil === 'fachwerk-trauf') {
    zeichneFachwerkTrauf(svg, gebaeude, geo);
  } else if (stil === 'putzhaus-weiss') {
    zeichnePutzhaus(svg, gebaeude, geo);
  } else if (stil === 'wohnhaus-gelb') {
    zeichneGelbesWohnhaus(svg, gebaeude, geo);
  } else if (stil === 'wohnhaus-modern') {
    zeichneModernesWohnhaus(svg, gebaeude, geo);
  } else if (stil === 'gewerbe-modern') {
    zeichneModernesGewerbe(svg, gebaeude, geo);
  } else if (stil === 'efh' || stil === 'fachwerk-giebel') {
    zeichneFachwerkhaus(svg, gebaeude, geo);
  } else if (stil === 'zfh') {
    zeichneZweifamilienhaus(svg, gebaeude, geo);
  } else {
    zeichneGewerbehalle(svg, gebaeude, geo);
  }

  // Geschossdecken im Röntgenblick
  for (let e = 1; e <= maxEtage; e++) {
    const y = BODEN_Y - e * ETAGEN_HOEHE;
    svg.appendChild(svgEl('line', {
      x1: links + 2, y1: y, x2: rechts - 2, y2: y,
      stroke: '#64748b', 'stroke-width': 1.5, 'stroke-dasharray': '5 4'
    }));
  }

  // Kleine Etagen-Kürzel am linken Rand im Röntgenblick
  for (const etage of gebaeude.etagen) {
    const { oben, unten } = etagenY(etage);
    const label = etage === -1 ? 'KG' : etage === 0 ? 'EG' : `${etage}.OG`;
    svg.appendChild(svgEl('text', {
      x: links + 8, y: (oben + unten) / 2 + 4,
      'font-size': 10, 'font-weight': 600, fill: '#475569', opacity: 0.9
    }, label));
  }

  return kellerUnten;
}

function zeichneSteigleitung(svg, punkte) {
  if (punkte.length < 2) return;
  const sortiert = [...punkte].sort((a, b) => b.y - a.y);
  const leitungX = sortiert[0].x;
  svg.appendChild(svgEl('line', {
    x1: leitungX, y1: sortiert[0].y, x2: leitungX, y2: sortiert[sortiert.length - 1].y,
    stroke: '#2563eb', 'stroke-width': 1.8, 'stroke-dasharray': '4 3', opacity: 0.5
  }));
}

function zeichneMiniGeraet(gruppe, x, y, w, h, gehaeuse, header, schalterFarbe) {
  gruppe.appendChild(svgEl('rect', {
    x, y, width: w, height: h, rx: 0.7,
    fill: gehaeuse, stroke: '#64748b', 'stroke-width': 0.7
  }));
  gruppe.appendChild(svgEl('rect', {
    x: x + 0.4, y: y + 0.4, width: w - 0.8, height: 3.2,
    fill: header
  }));
  // Schalter-Box mittig
  const sw = Math.max(2.6, w - 2.6);
  gruppe.appendChild(svgEl('rect', {
    x: x + (w - sw) / 2, y: y + h * 0.42, width: sw, height: 4.5, rx: 0.4,
    fill: schalterFarbe
  }));
}

function zeichneVerteilerKasten(svg, verteiler, x, mitteY, callbacks) {
  const istHV = verteiler.art === 'hv';
  const kastenW = istHV ? 50 : 48;
  const kastenH = istHV ? 42 : 38;
  const kx = x - kastenW / 2;
  const ky = mitteY - kastenH / 2;

  const anlage = verteiler.anlagen[0];
  const gruppe = svgEl('g', {
    class: 'verteiler-kasten',
    role: 'button',
    tabindex: '0',
    'data-verteiler': verteiler.id,
    'data-etage': String(verteiler.etage),
    'data-verteiler-art': verteiler.art,
    'aria-label': `${verteiler.label}: ${anlage.titel} (${anlage.art === 'demo' ? 'Demo' : 'Testcase'})`
  });

  // Durchsichtige Klickfläche über Kasten und Beschriftung, damit auch
  // Klicks zwischen Label und Kasten sicher treffen.
  gruppe.appendChild(svgEl('rect', {
    x: kx - 96, y: ky - 6, width: kastenW + 102, height: kastenH + 12, rx: 4,
    fill: 'transparent'
  }));

  // Komplett deckender Schaltschrank-Körper im Stil von view/schaltkasten.js
  gruppe.appendChild(svgEl('rect', {
    class: 'verteiler-rahmen',
    x: kx, y: ky, width: kastenW, height: kastenH, rx: 3,
    fill: '#ffffff', stroke: '#1e293b', 'stroke-width': 1.8
  }));
  // Inneres Gehäusefeld
  gruppe.appendChild(svgEl('rect', {
    x: kx + 3.5, y: ky + 3.5, width: kastenW - 7, height: kastenH - 7, rx: 1.5,
    fill: '#f1f5f9', stroke: '#cbd5e1', 'stroke-width': 0.9
  }));

  // Klemmschiene oben (L grau, N blau, PE grün wie in view/schaltkasten.js)
  const klemmen = ['#b4bac4', '#b4bac4', '#3b66c4', '#3a9b4e'];
  const klemmenStartX = kx + 7.5;
  for (let i = 0; i < klemmen.length; i++) {
    gruppe.appendChild(svgEl('rect', {
      x: klemmenStartX + i * 8.5, y: ky + 5.5, width: 7, height: 5, rx: 0.6,
      fill: klemmen[i], stroke: '#475569', 'stroke-width': 0.5
    }));
  }

  if (istHV) {
    // HV / Zählerplatz: Zählerfeld links + Hauptschalter/LS rechts
    gruppe.appendChild(svgEl('rect', {
      x: kx + 7, y: ky + 13, width: 15, height: 19, rx: 1,
      fill: '#ffffff', stroke: '#475569', 'stroke-width': 0.9
    }));
    gruppe.appendChild(svgEl('circle', {
      cx: kx + 14.5, cy: ky + 22.5, r: 3.5,
      fill: 'none', stroke: '#2563eb', 'stroke-width': 1.1
    }));
    zeichneMiniGeraet(gruppe, kx + 25, ky + 14, 7.5, 20, '#383e47', '#232830', '#cbd5e1');
    zeichneMiniGeraet(gruppe, kx + 34, ky + 14, 5.5, 20, '#eceff3', '#cbd2dc', '#1e293b');
  } else {
    // Miniatur-UV: aufgeräumt mit Hauptschalter, RCD (mit Prüftaster) und einem LS
    const geraetY = ky + 14;
    const geraetH = 19;
    // Hauptschalter (dunkelgrau)
    zeichneMiniGeraet(gruppe, kx + 7.5, geraetY, 8, geraetH, '#383e47', '#232830', '#cbd5e1');
    // RCD mit Schalter links und Prüftaster rechts
    const rcdX = kx + 18;
    gruppe.appendChild(svgEl('rect', {
      x: rcdX, y: geraetY, width: 13, height: geraetH, rx: 0.7,
      fill: '#eceff3', stroke: '#64748b', 'stroke-width': 0.7
    }));
    gruppe.appendChild(svgEl('rect', {
      x: rcdX + 0.4, y: geraetY + 0.4, width: 12.2, height: 3.2,
      fill: '#cbd2dc'
    }));
    gruppe.appendChild(svgEl('rect', {
      x: rcdX + 2, y: geraetY + 7.5, width: 4.5, height: 4.5, rx: 0.4,
      fill: '#1e293b'
    }));
    gruppe.appendChild(svgEl('rect', {
      x: rcdX + 8, y: geraetY + 8, width: 3.5, height: 3.5, rx: 0.4,
      fill: '#2563eb'
    }));
    // Ein schmaler LS rechts
    zeichneMiniGeraet(gruppe, kx + 33.5, geraetY, 7, geraetH, '#eceff3', '#cbd2dc', '#1e293b');
  }

  // Beschriftung links neben dem Verteilerkasten (Anzahl steht im Hover/Popover)
  gruppe.appendChild(svgEl('text', {
    x: kx - 6, y: mitteY + 3.5,
    'text-anchor': 'end', 'font-size': 10, 'font-weight': 600, fill: '#0f172a'
  }, verteiler.label));

  const aktivieren = (e) => {
    e.preventDefault();
    e.stopPropagation();
    callbacks.onKlick(verteiler, gruppe);
  };
  gruppe.addEventListener('click', aktivieren);
  gruppe.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') aktivieren(e);
  });
  gruppe.addEventListener('pointerenter', () => callbacks.onHover(verteiler, gruppe));
  gruppe.addEventListener('pointerleave', () => callbacks.onLeave());
  gruppe.addEventListener('focus', () => callbacks.onHover(verteiler, gruppe));
  gruppe.addEventListener('blur', () => callbacks.onLeave());

  svg.appendChild(gruppe);
}

function baueHausKarte(gebaeude, callbacks) {
  const karte = htmlEl('article', {
    class: 'haus-karte',
    'data-gebaeude': gebaeude.id,
    'data-typ': gebaeude.typ
  });

  const kopf = htmlEl('div', { class: 'haus-kopf' });
  kopf.appendChild(htmlEl('h2', { class: 'haus-name' }, gebaeude.name));
  const typLabel = gebaeude.typ === 'efh' ? 'Einfamilienhaus'
    : gebaeude.typ === 'zfh' ? 'Zweifamilienhaus' : 'Gewerbe';
  kopf.appendChild(htmlEl('span', { class: 'haus-typ-badge' }, typLabel));
  karte.appendChild(kopf);

  const svg = svgEl('svg', {
    class: 'haus-svg',
    viewBox: `0 0 ${SVG_BREITE} ${SVG_HOEHE}`,
    role: 'img',
    'aria-label': `${gebaeude.name} (${typLabel})`
  });

  const geo = hausGeometrie(gebaeude);
  zeichneStrasseUndGrund(svg, geo.hatKeller);
  zeichneFassade(svg, gebaeude, geo);

  // Verteiler rechts im Gebäude auf Höhe der jeweiligen Etage platzieren
  const verteilerX = geo.rechts - 30;
  const leitungsPunkte = gebaeude.verteiler.map((v) => {
    const { oben, unten } = etagenY(v.etage);
    return { x: verteilerX, y: (oben + unten) / 2 };
  });
  zeichneSteigleitung(svg, leitungsPunkte);

  for (const verteiler of gebaeude.verteiler) {
    const { oben, unten } = etagenY(verteiler.etage);
    zeichneVerteilerKasten(svg, verteiler, verteilerX, (oben + unten) / 2, {
      onKlick: (v, el) => callbacks.onKlick(gebaeude, v, el),
      onHover: (v, el) => callbacks.onHover(gebaeude, v, el),
      onLeave: () => callbacks.onLeave()
    });
  }

  karte.appendChild(svg);
  return karte;
}

function positioniereSchwebend(panel, ankerEl) {
  const rect = ankerEl.getBoundingClientRect();
  const panelRect = panel.getBoundingClientRect();
  const abstand = 8;
  let left = rect.left + rect.width / 2 - panelRect.width / 2;
  left = Math.max(8, Math.min(left, window.innerWidth - panelRect.width - 8));
  let top = rect.top - panelRect.height - abstand;
  if (top < 8) top = Math.min(rect.bottom + abstand, window.innerHeight - panelRect.height - 8);
  panel.style.left = `${Math.round(left)}px`;
  panel.style.top = `${Math.round(top)}px`;
}

export const EinstiegView = {
  render(katalog, container) {
    container.replaceChildren();

    const kopf = htmlEl('header', { class: 'einstieg-kopf' });
    kopf.appendChild(htmlEl('h1', { class: 'einstieg-titel' }, 'TREI Prüfungs-Simulator'));
    kopf.appendChild(htmlEl('p', { class: 'einstieg-untertitel' },
      'Straße entlangwischen und einen Verteiler im Gebäude auswählen.'));
    container.appendChild(kopf);

    // Kompakter Schnellzugriff
    const werkzeuge = htmlEl('div', { class: 'einstieg-werkzeuge' });

    const schnellSelect = htmlEl('select', {
      class: 'schnellzugriff-select',
      'data-schnellzugriff': '1',
      'aria-label': 'Anlage direkt öffnen'
    });
    schnellSelect.appendChild(htmlEl('option', { value: '' }, 'Direkt öffnen …'));
    for (const g of katalog.gebaeude) {
      for (const v of g.verteiler) {
        const gruppe = htmlEl('optgroup', { label: `${g.name} · ${v.label}` });
        for (const a of v.anlagen) {
          gruppe.appendChild(htmlEl('option', {
            value: anlagenLink(a.pfad),
            'data-anlage': a.pfad
          }, `${a.titel} (${a.art === 'demo' ? 'Demo' : 'Testcase'})`));
        }
        schnellSelect.appendChild(gruppe);
      }
    }
    schnellSelect.addEventListener('change', () => {
      if (schnellSelect.value) window.location.assign(schnellSelect.value);
    });
    werkzeuge.appendChild(schnellSelect);
    container.appendChild(werkzeuge);

    const bereich = htmlEl('div', { class: 'strasse-bereich' });
    const linksBtn = htmlEl('button', {
      type: 'button',
      class: 'strasse-pfeil strasse-pfeil-links',
      'aria-label': 'Nach links scrollen'
    }, '‹');
    const rechtsBtn = htmlEl('button', {
      type: 'button',
      class: 'strasse-pfeil strasse-pfeil-rechts',
      'aria-label': 'Nach rechts scrollen'
    }, '›');

    const scrollLeiste = htmlEl('div', {
      class: 'strasse-scroll',
      tabindex: '0',
      'aria-label': 'Gebäude in der Straßenansicht'
    });

    // Hover-Tooltip (Desktop) + Auswahl-Popover
    const tooltip = htmlEl('div', { class: 'verteiler-tooltip', hidden: '' });
    const popoverBackdrop = htmlEl('div', { class: 'verteiler-popover-backdrop', hidden: '' });
    const popover = htmlEl('div', {
      class: 'verteiler-popover',
      role: 'dialog',
      'aria-modal': 'false',
      hidden: ''
    });

    let popoverAusloeser = null;
    const versteckeTooltip = () => {
      tooltip.hidden = true;
      tooltip.replaceChildren();
    };
    const schliessePopover = (fokusZurueck = false) => {
      const ausloeser = popoverAusloeser;
      popoverAusloeser = null;
      popover.hidden = true;
      popoverBackdrop.hidden = true;
      popover.removeAttribute('data-verteiler-popover');
      popover.replaceChildren();
      if (fokusZurueck && ausloeser && ausloeser.isConnected) {
        ausloeser.focus();
      }
    };

    const hatHover = () => window.matchMedia('(hover: hover)').matches;

    const zeigeTooltip = (gebaeude, verteiler, ankerEl) => {
      if (!hatHover() || !popover.hidden) return;
      const a = verteiler.anlagen[0];
      tooltip.replaceChildren();
      tooltip.appendChild(htmlEl('div', { class: 'tooltip-titel' }, `${gebaeude.name} · ${verteiler.label}`));
      tooltip.appendChild(htmlEl('div', { class: 'tooltip-info' },
        `${a.titel} (${a.art === 'demo' ? 'Demo' : 'Testcase'})`));
      if (a.beschreibung) {
        tooltip.appendChild(htmlEl('div', { class: 'tooltip-beschreibung' }, a.beschreibung));
      }
      tooltip.appendChild(htmlEl('div', { class: 'tooltip-hinweis' }, 'Klicken zum Starten'));
      tooltip.hidden = false;
      positioniereSchwebend(tooltip, ankerEl);
    };

    const oeffnePopover = (gebaeude, verteiler, ankerEl) => {
      versteckeTooltip();
      popoverAusloeser = ankerEl;
      popover.replaceChildren();
      popover.setAttribute('data-verteiler-popover', verteiler.id);

      const pKopf = htmlEl('div', { class: 'popover-kopf' });
      const pTitel = htmlEl('div');
      pTitel.appendChild(htmlEl('div', { class: 'popover-ort' }, gebaeude.name));
      pTitel.appendChild(htmlEl('h3', { class: 'popover-titel' }, verteiler.label));
      pKopf.appendChild(pTitel);

      const zuBtn = htmlEl('button', {
        type: 'button',
        class: 'popover-schliessen',
        'aria-label': 'Auswahl schließen'
      }, '×');
      zuBtn.addEventListener('click', () => schliessePopover(true));
      pKopf.appendChild(zuBtn);
      popover.appendChild(pKopf);

      const liste = htmlEl('ul', { class: 'popover-anlagen-liste' });
      for (const anlage of verteiler.anlagen) {
        const eintrag = htmlEl('li');
        const link = htmlEl('a', {
          href: anlagenLink(anlage.pfad),
          'data-anlage': anlage.pfad,
          class: 'anlage-link'
        });
        const textWrap = htmlEl('div', { class: 'anlage-text' });
        textWrap.appendChild(htmlEl('span', { class: 'anlage-titel' }, anlage.titel));
        if (anlage.beschreibung) {
          textWrap.appendChild(htmlEl('span', { class: 'anlage-beschreibung' }, anlage.beschreibung));
        }
        link.appendChild(textWrap);
        link.appendChild(htmlEl('span', {
          class: `anlage-art anlage-art-${anlage.art}`
        }, anlage.art === 'demo' ? 'Demo' : 'Testcase'));
        eintrag.appendChild(link);
        liste.appendChild(eintrag);
      }
      popover.appendChild(liste);

      popover.hidden = false;
      popoverBackdrop.hidden = window.innerWidth > 640;
      if (window.innerWidth > 640) {
        popover.style.position = 'fixed';
        positioniereSchwebend(popover, ankerEl);
      } else {
        popover.style.left = '';
        popover.style.top = '';
      }
      const ersterLink = popover.querySelector('a[data-anlage]');
      (ersterLink || zuBtn).focus();
    };

    const callbacks = {
      onKlick: (gebaeude, verteiler, ankerEl) => {
        if (hatHover()) {
          window.location.assign(anlagenLink(verteiler.anlagen[0].pfad));
          return;
        }
        oeffnePopover(gebaeude, verteiler, ankerEl);
      },
      onHover: zeigeTooltip,
      onLeave: versteckeTooltip
    };

    for (const gebaeude of katalog.gebaeude) {
      scrollLeiste.appendChild(baueHausKarte(gebaeude, callbacks));
    }

    const schrittweite = () => {
      const karte = scrollLeiste.querySelector('.haus-karte');
      return karte ? karte.getBoundingClientRect().width + 16 : 360;
    };
    const aktualisierePfeile = () => {
      const maxScroll = Math.max(0, scrollLeiste.scrollWidth - scrollLeiste.clientWidth);
      linksBtn.disabled = scrollLeiste.scrollLeft <= 4;
      rechtsBtn.disabled = scrollLeiste.scrollLeft >= maxScroll - 4;
    };

    linksBtn.addEventListener('click', () => {
      scrollLeiste.scrollBy({ left: -schrittweite(), behavior: 'smooth' });
    });
    rechtsBtn.addEventListener('click', () => {
      scrollLeiste.scrollBy({ left: schrittweite(), behavior: 'smooth' });
    });
    scrollLeiste.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        scrollLeiste.scrollBy({ left: -schrittweite(), behavior: 'smooth' });
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        scrollLeiste.scrollBy({ left: schrittweite(), behavior: 'smooth' });
      }
    });
    scrollLeiste.addEventListener('scroll', () => {
      versteckeTooltip();
      if (!popover.hidden) schliessePopover();
      aktualisierePfeile();
    }, { passive: true });
    window.addEventListener('resize', () => {
      versteckeTooltip();
      if (!popover.hidden) schliessePopover();
      aktualisierePfeile();
    }, { passive: true });

    popoverBackdrop.addEventListener('click', () => schliessePopover());
    document.addEventListener('click', (e) => {
      if (!popover.hidden && !popover.contains(e.target)) schliessePopover();
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && !popover.hidden) schliessePopover(true);
    });

    bereich.appendChild(linksBtn);
    bereich.appendChild(scrollLeiste);
    bereich.appendChild(rechtsBtn);
    container.appendChild(bereich);
    container.appendChild(tooltip);
    container.appendChild(popoverBackdrop);
    container.appendChild(popover);

    requestAnimationFrame(aktualisierePfeile);
  },

  renderFehler(container, nochmal) {
    container.replaceChildren();
    container.appendChild(htmlEl('h1', { class: 'einstieg-titel' }, 'TREI Prüfungs-Simulator'));
    const meldung = htmlEl('p', { 'data-einstieg-fehler': '1' },
      'Der Anlagen-Katalog konnte nicht geladen werden.');
    const knopf = htmlEl('button', { type: 'button', 'data-einstieg-nochmal': '1' }, 'Erneut versuchen');
    knopf.addEventListener('click', nochmal);
    container.appendChild(meldung);
    container.appendChild(knopf);
  }
};
