// Fünftes View-Objekt, neben dem Messgerät (siehe KONZEPT.md "Schrauben
// lösen" / Projekt-Memory "Schrauben lösen Idee"). Klickbar, um es
// "aufzunehmen" (siehe controller/app.js) - Schrauben lösen/wieder
// eindrehen folgt in einem späteren Schritt.
//
// Geometrie 1:1 aus der Vorlage
// C:\Users\rembo\Documents\Classes\Pics\schraubendreher-1.svg übernommen
// (Inkscape-Export, ein Pfad + sechs Rechtecke in einer gemeinsamen Gruppe
// mit Verschiebung) - dieselbe Technik wie bei den Steckdosen-Vorlagen
// (siehe view/steckdosen.js).

const SVG_NS = 'http://www.w3.org/2000/svg';

// Interne Koordinaten (= die viewBox-Einheiten der Vorlage, dort mm).
const BREITE = 19.380453;
const HOEHE = 143.24223;

function svgEl(tag, attrs = {}) {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  return el;
}

const GRIFF_PFAD = 'm 96.20033,110.96119 c -0.986946,0 -1.781287,0.79485 -1.781287,1.7818 v 7.46311 a 21.75964,29.394602 0 0 1 0,19.18901 v 28.85767 a 7.8484478,7.889173 0 0 1 0,6.62233 v 3.01946 c 0,0.98694 0.794341,1.78128 1.781287,1.78128 h 14.76086 c 0.98694,0 1.7818,-0.79434 1.7818,-1.78128 v -2.40296 a 8.015192,7.889173 0 0 1 0,-6.90965 v -27.36112 a 17.533375,28.122091 0 0 1 0,-21.02353 v -7.45432 c 0,-0.98695 -0.79486,-1.7818 -1.7818,-1.7818 z';

// Gestrichelte Ablage-Silhouette als Data-URI-SVG für <img> in einem <button>:
// so bleibt `#schraubendreher svg` im aufgenommenen Zustand frei, damit
// Replay/Werkzeuge (`#schraubendreher svg g` bzw. `#schraubendreher svg`) ein
// bereits aufgenommenes Werkzeug nicht versehentlich wieder ablegen (sim-as0).
const SILHOUETTE_SVG_URI = 'data:image/svg+xml,' + encodeURIComponent(
  `<svg xmlns="${SVG_NS}" viewBox="0 0 ${BREITE} ${HOEHE}">`
  + `<g transform="translate(-93.890768,-37.049365)" fill="rgba(200,75,40,0.08)" stroke="#64748b" stroke-width="1" stroke-dasharray="3.5 2.5">`
  + `<path d="${GRIFF_PFAD}"/>`
  + '<rect width="7.1259632" height="43.773781" x="100.33904" y="67.703255" rx="1.5269923" ry="1.5269923"/>'
  + '<rect width="5.8534703" height="30.539846" x="101.036" y="37.197151"/>'
  + '</g></svg>'
);

export const SchraubendreherView = {
  // `anzeigeHoehe`: reale Zielhöhe in px - soll der Höhe des Messgeräts
  // entsprechen (siehe controller/app.js, liest dafür die tatsächlich
  // gerenderte Messgerät-SVG-Höhe aus dem DOM, analog zur bereits
  // bestehenden Breiten-Angleichung zwischen Schaltkasten und Messgerät).
  // `onKlick` (optional): macht die ganze Zeichnung klickbar (Werkzeug
  // "aufnehmen" bzw. bei `aufgenommen: true` wieder ablegen).
  render(container, anzeigeHoehe, { onKlick, aufgenommen = false } = {}) {
    const anzeigeBreite = BREITE * (anzeigeHoehe / HOEHE);
    container.innerHTML = '';

    if (aufgenommen) {
      const ablage = document.createElement('button');
      ablage.type = 'button';
      ablage.className = 'schraubendreher-ablage';
      ablage.dataset.zustand = 'aufgenommen';
      ablage.title = 'Klick oder Esc zum Ablegen';
      ablage.setAttribute('aria-label', 'Schraubendreher ablegen');
      if (onKlick) ablage.addEventListener('click', onKlick);

      const bild = document.createElement('img');
      bild.src = SILHOUETTE_SVG_URI;
      bild.width = anzeigeBreite;
      bild.height = anzeigeHoehe;
      bild.alt = '';
      bild.draggable = false;
      ablage.appendChild(bild);
      container.appendChild(ablage);
      return { svg: null, ablage };
    }

    const svg = svgEl('svg', {
      width: anzeigeBreite,
      height: anzeigeHoehe,
      viewBox: `0 0 ${BREITE} ${HOEHE}`,
      'data-zustand': 'abgelegt',
      'aria-label': 'Schraubendreher aufnehmen'
    });
    const titel = svgEl('title', {});
    titel.textContent = 'Schraubendreher aufnehmen';
    svg.appendChild(titel);
    container.appendChild(svg);

    const defs = svgEl('defs');
    const griffVerlauf = svgEl('linearGradient', { id: 'sd-griff', x1: '0%', y1: '0%', x2: '100%', y2: '0%' });
    griffVerlauf.appendChild(svgEl('stop', { offset: '0%', 'stop-color': '#b84222' }));
    griffVerlauf.appendChild(svgEl('stop', { offset: '35%', 'stop-color': '#d65a37' }));
    griffVerlauf.appendChild(svgEl('stop', { offset: '100%', 'stop-color': '#9f3418' }));
    defs.appendChild(griffVerlauf);

    const gelbVerlauf = svgEl('linearGradient', { id: 'sd-gelb', x1: '0%', y1: '0%', x2: '100%', y2: '0%' });
    gelbVerlauf.appendChild(svgEl('stop', { offset: '0%', 'stop-color': '#d49d0e' }));
    gelbVerlauf.appendChild(svgEl('stop', { offset: '38%', 'stop-color': '#f0c43e' }));
    gelbVerlauf.appendChild(svgEl('stop', { offset: '100%', 'stop-color': '#b9830a' }));
    defs.appendChild(gelbVerlauf);

    const klingeVerlauf = svgEl('linearGradient', { id: 'sd-klinge', x1: '0%', y1: '0%', x2: '100%', y2: '0%' });
    klingeVerlauf.appendChild(svgEl('stop', { offset: '0%', 'stop-color': '#94a3b8' }));
    klingeVerlauf.appendChild(svgEl('stop', { offset: '40%', 'stop-color': '#e2e8f0' }));
    klingeVerlauf.appendChild(svgEl('stop', { offset: '100%', 'stop-color': '#64748b' }));
    defs.appendChild(klingeVerlauf);
    svg.appendChild(defs);

    // Gruppe mit derselben Verschiebung wie in der Vorlage - die
    // Pfad-/Rechteck-Koordinaten unten bleiben dadurch unverändert
    // übernehmbar, ohne sie einzeln in den 0..BREITE/0..HOEHE-Bereich
    // umzurechnen.
    const g = svgEl('g', {
      transform: 'translate(-93.890768,-37.049365)',
      style: onKlick ? 'cursor:pointer' : ''
    });
    if (onKlick) g.addEventListener('click', onKlick);
    svg.appendChild(g);

    // Klinge (blanker Stahl, oben mit angefaster Schlitz-Spitze).
    g.appendChild(svgEl('rect', {
      fill: 'url(#sd-klinge)', stroke: '#334155', 'stroke-width': 0.65,
      width: 5.4, height: 30.2, x: 101.26, y: 37.6, rx: 0.4
    }));
    // Angefaste Schlitz-Spitze: trapezförmige Abflachung + feine Lichtkante oben.
    g.appendChild(svgEl('polygon', {
      points: '101.55,37.6 106.37,37.6 105.7,44.2 102.22,44.2',
      fill: '#64748b', stroke: '#334155', 'stroke-width': 0.55, 'stroke-linejoin': 'round'
    }));
    g.appendChild(svgEl('line', {
      x1: 101.9, y1: 38.4, x2: 106.0, y2: 38.4,
      stroke: '#e2e8f0', 'stroke-width': 0.6
    }));

    // Isolierter VDE-Schaft.
    g.appendChild(svgEl('rect', {
      fill: 'url(#sd-griff)', stroke: '#334155', 'stroke-width': 0.7,
      width: 7.1259632, height: 43.773781, x: 100.33904, y: 67.703255, rx: 1.4, ry: 1.4
    }));
    // Griffkörper (mattes VDE-Rot-Orange mit feiner CAD-Kontur).
    g.appendChild(svgEl('path', {
      fill: 'url(#sd-griff)', stroke: '#334155', 'stroke-width': 0.75, 'stroke-linejoin': 'round',
      d: GRIFF_PFAD
    }));
    // Griffring oben (VDE-Gelb).
    g.appendChild(svgEl('rect', {
      fill: 'url(#sd-gelb)', stroke: '#475569', 'stroke-width': 0.65,
      width: 18.0, height: 7.4, x: 94.58, y: 110.8, rx: 1.3, ry: 1.3
    }));
    // Griff-Einlage unten (VDE-Gelb).
    g.appendChild(svgEl('rect', {
      fill: 'url(#sd-gelb)', stroke: '#475569', 'stroke-width': 0.6,
      width: 7.6, height: 26.0, x: 99.78, y: 153.6, rx: 2.0, ry: 2.0
    }));

    return { svg };
  }
};
