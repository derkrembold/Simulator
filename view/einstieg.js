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
  // Erdreich unter der Straßenlinie
  svg.appendChild(svgEl('rect', {
    x: 0, y: BODEN_Y, width: SVG_BREITE, height: SVG_HOEHE - BODEN_Y,
    fill: hatKeller ? '#cbd5e1' : '#d5dde8'
  }));
  // Gehweg / Straßenkante
  svg.appendChild(svgEl('rect', {
    x: 0, y: BODEN_Y, width: SVG_BREITE, height: 8,
    fill: '#94a3b8'
  }));
  svg.appendChild(svgEl('line', {
    x1: 0, y1: BODEN_Y, x2: SVG_BREITE, y2: BODEN_Y,
    stroke: '#475569', 'stroke-width': 2
  }));
  if (!hatKeller) {
    // Dezente Straßenmarkierung unten bei Gebäuden ohne Keller
    svg.appendChild(svgEl('line', {
      x1: 24, y1: BODEN_Y + 34, x2: 110, y2: BODEN_Y + 34,
      stroke: '#f8fafc', 'stroke-width': 3, 'stroke-dasharray': '22 18', 'stroke-linecap': 'round', opacity: 0.7
    }));
    svg.appendChild(svgEl('line', {
      x1: 150, y1: BODEN_Y + 34, x2: 316, y2: BODEN_Y + 34,
      stroke: '#f8fafc', 'stroke-width': 3, 'stroke-dasharray': '22 18', 'stroke-linecap': 'round', opacity: 0.7
    }));
  }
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

function zeichneFassade(svg, gebaeude, geo) {
  const { links, rechts, breite, dachTraufeY, hatKeller, maxEtage } = geo;
  const kellerUnten = hatKeller ? BODEN_Y + ETAGEN_HOEHE : BODEN_Y;

  // Keller-Aussparung im Erdreich (Schnitt)
  if (hatKeller) {
    svg.appendChild(svgEl('rect', {
      x: links + 4, y: BODEN_Y + 4, width: breite - 8, height: ETAGEN_HOEHE - 4,
      fill: 'rgba(241, 245, 249, 0.78)', stroke: '#64748b', 'stroke-width': 1.5
    }));
  }

  // Halbtransparente Gebäudefassade (Röntgenblick)
  svg.appendChild(svgEl('rect', {
    x: links, y: dachTraufeY, width: breite, height: BODEN_Y - dachTraufeY,
    fill: 'rgba(255, 255, 255, 0.46)', stroke: '#475569', 'stroke-width': 2
  }));

  // Geschossdecken im Röntgenblick
  for (let e = 1; e <= maxEtage; e++) {
    const y = BODEN_Y - e * ETAGEN_HOEHE;
    svg.appendChild(svgEl('line', {
      x1: links + 2, y1: y, x2: rechts - 2, y2: y,
      stroke: '#64748b', 'stroke-width': 1.5, 'stroke-dasharray': '5 4'
    }));
  }

  // Dach je Gebäudetyp
  if (gebaeude.typ === 'efh') {
    const firstY = dachTraufeY - 46;
    const mitteX = (links + rechts) / 2;
    svg.appendChild(svgEl('rect', {
      x: rechts - 56, y: firstY + 6, width: 14, height: 24,
      fill: 'rgba(148, 163, 184, 0.55)', stroke: '#475569', 'stroke-width': 1.5
    }));
    svg.appendChild(svgEl('polygon', {
      points: `${links - 10},${dachTraufeY} ${mitteX},${firstY} ${rechts + 10},${dachTraufeY}`,
      fill: 'rgba(180, 83, 9, 0.24)', stroke: '#475569', 'stroke-width': 2, 'stroke-linejoin': 'round'
    }));
  } else if (gebaeude.typ === 'zfh') {
    const firstY = dachTraufeY - 38;
    svg.appendChild(svgEl('polygon', {
      points: `${links - 8},${dachTraufeY} ${links + 34},${firstY} ${rechts - 34},${firstY} ${rechts + 8},${dachTraufeY}`,
      fill: 'rgba(71, 85, 105, 0.25)', stroke: '#475569', 'stroke-width': 2, 'stroke-linejoin': 'round'
    }));
  } else {
    // Gewerbe / Schreinerei / Werkstatt: Pultdach + Hallen-Optik
    svg.appendChild(svgEl('polygon', {
      points: `${links - 6},${dachTraufeY} ${links - 6},${dachTraufeY - 22} ${rechts + 6},${dachTraufeY - 8} ${rechts + 6},${dachTraufeY}`,
      fill: 'rgba(51, 65, 85, 0.28)', stroke: '#475569', 'stroke-width': 2, 'stroke-linejoin': 'round'
    }));
  }

  // Dezente Fassaden-Elemente (Fenster, Türen) mit niedriger Deckkraft,
  // damit die Verteilerkästen im Vordergrund klar herausstechen.
  if (gebaeude.typ === 'gewerbe') {
    // Großes Werkstatttor links + Nebentür rechts
    svg.appendChild(svgEl('rect', {
      x: links + 30, y: BODEN_Y - 44, width: 72, height: 44, rx: 2,
      fill: 'rgba(148, 163, 184, 0.28)', stroke: '#94a3b8', 'stroke-width': 1.2
    }));
    for (let i = 1; i <= 3; i++) {
      const ry = BODEN_Y - 44 + i * 11;
      svg.appendChild(svgEl('line', {
        x1: links + 31, y1: ry, x2: links + 101, y2: ry,
        stroke: '#94a3b8', 'stroke-width': 1, opacity: 0.7
      }));
    }
    svg.appendChild(svgEl('rect', {
      x: links + 114, y: BODEN_Y - 42, width: 22, height: 42, rx: 1,
      fill: 'rgba(148, 163, 184, 0.26)', stroke: '#94a3b8', 'stroke-width': 1.2
    }));
    // Oberlichtband hoch unter der Decke, über dem Text
    svg.appendChild(svgEl('rect', {
      x: links + 148, y: dachTraufeY + 5, width: 56, height: 10, rx: 1,
      fill: 'rgba(148, 163, 184, 0.24)', stroke: '#94a3b8', 'stroke-width': 1
    }));
  } else {
    // Haustür im EG links
    svg.appendChild(svgEl('rect', {
      x: links + 30, y: BODEN_Y - 40, width: 22, height: 40, rx: 1,
      fill: 'rgba(148, 163, 184, 0.30)', stroke: '#94a3b8', 'stroke-width': 1.2
    }));
    // Dezente Fenster pro oberirdischer Etage (links, Verteiler + Beschriftung sitzen rechts)
    for (const etage of gebaeude.etagen.filter((e) => e >= 0)) {
      const { oben } = etagenY(etage);
      const fensterX = etage === 0 ? [links + 64] : [links + 30, links + 60];
      for (const fx of fensterX) {
        svg.appendChild(svgEl('rect', {
          x: fx, y: oben + 14, width: 20, height: 22, rx: 1,
          fill: 'rgba(148, 163, 184, 0.22)', stroke: '#94a3b8', 'stroke-width': 1
        }));
      }
    }
  }

  // Kleine Etagen-Kürzel am linken Rand im Röntgenblick
  for (const etage of gebaeude.etagen) {
    const { oben, unten } = etagenY(etage);
    const label = etage === -1 ? 'KG' : etage === 0 ? 'EG' : `${etage}.OG`;
    svg.appendChild(svgEl('text', {
      x: links + 8, y: (oben + unten) / 2 + 4,
      'font-size': 10, 'font-weight': 600, fill: '#64748b', opacity: 0.85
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
    stroke: '#2563eb', 'stroke-width': 1.8, 'stroke-dasharray': '4 3', opacity: 0.45
  }));
}

function zeichneVerteilerKasten(svg, verteiler, x, mitteY, callbacks) {
  const istHV = verteiler.art === 'hv';
  const kastenW = istHV ? 44 : 40;
  const kastenH = istHV ? 40 : 32;
  const kx = x - kastenW / 2;
  const ky = mitteY - kastenH / 2;

  const gruppe = svgEl('g', {
    class: 'verteiler-kasten',
    role: 'button',
    tabindex: '0',
    'data-verteiler': verteiler.id,
    'data-etage': String(verteiler.etage),
    'data-verteiler-art': verteiler.art,
    'aria-label': `${verteiler.label} (${verteiler.anlagen.length} ${verteiler.anlagen.length === 1 ? 'Anlage' : 'Anlagen'})`
  });

  // Durchsichtige Klickfläche über Kasten, Badge und Beschriftung, damit auch
  // Klicks in die Mitte der Gruppe sicher treffen.
  gruppe.appendChild(svgEl('rect', {
    x: kx - 96, y: ky - 6, width: kastenW + 104, height: kastenH + 12, rx: 4,
    fill: 'transparent'
  }));

  // Weiß/hellgrauer Schaltschrank-Körper (angelehnt an view/schaltkasten.js)
  gruppe.appendChild(svgEl('rect', {
    class: 'verteiler-rahmen',
    x: kx, y: ky, width: kastenW, height: kastenH, rx: 3,
    fill: '#ffffff', stroke: '#1e293b', 'stroke-width': 1.8
  }));
  // Inneres Feld
  gruppe.appendChild(svgEl('rect', {
    x: kx + 4, y: ky + 4, width: kastenW - 8, height: kastenH - 8, rx: 1.5,
    fill: '#f1f5f9', stroke: '#cbd5e1', 'stroke-width': 1
  }));

  if (istHV) {
    // Vorbereitet für HV / Zählerplatz (sim-q8h): Zählerfeld-Symbol
    gruppe.appendChild(svgEl('rect', {
      x: kx + 9, y: ky + 7, width: kastenW - 18, height: 14, rx: 1,
      fill: '#ffffff', stroke: '#475569', 'stroke-width': 1
    }));
    gruppe.appendChild(svgEl('circle', {
      cx: x, cy: ky + 14, r: 3.5,
      fill: 'none', stroke: '#2563eb', 'stroke-width': 1.2
    }));
    gruppe.appendChild(svgEl('line', {
      x1: kx + 8, y1: ky + 27, x2: kx + kastenW - 8, y2: ky + 27,
      stroke: '#334155', 'stroke-width': 1.5
    }));
  } else {
    // UV: Hutschiene + drei kleine Automaten-Symbole
    gruppe.appendChild(svgEl('line', {
      x1: kx + 7, y1: ky + 16, x2: kx + kastenW - 7, y2: ky + 16,
      stroke: '#64748b', 'stroke-width': 1.5
    }));
    for (let i = 0; i < 3; i++) {
      gruppe.appendChild(svgEl('rect', {
        x: kx + 8 + i * 9, y: ky + 10, width: 6, height: 12, rx: 0.8,
        fill: i === 0 ? '#2563eb' : '#334155'
      }));
    }
  }

  // Kleiner Anzahl-Badge oben rechts am Verteiler
  const badgeX = kx + kastenW - 1;
  const badgeY = ky + 1;
  gruppe.appendChild(svgEl('circle', {
    cx: badgeX, cy: badgeY, r: 8,
    fill: '#1e40af', stroke: '#ffffff', 'stroke-width': 1.5
  }));
  gruppe.appendChild(svgEl('text', {
    x: badgeX, y: badgeY + 3.5,
    'text-anchor': 'middle', 'font-size': 9.5, 'font-weight': 700, fill: '#ffffff'
  }, String(verteiler.anlagen.length)));

  // Beschriftung links neben dem Verteilerkasten
  gruppe.appendChild(svgEl('text', {
    x: kx - 7, y: mitteY + 3.5,
    'text-anchor': 'end', 'font-size': 10.5, 'font-weight': 600, fill: '#0f172a'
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
  const verteilerX = geo.rechts - 40;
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

    // Filter-Chips + kompakter Schnellzugriff
    const werkzeuge = htmlEl('div', { class: 'einstieg-werkzeuge' });
    const filterLeiste = htmlEl('div', { class: 'einstieg-filter', role: 'group', 'aria-label': 'Gebäude filtern' });
    const filterOptionen = [
      ['alle', 'Alle'],
      ['wohnen', 'Wohnen'],
      ['gewerbe', 'Gewerbe']
    ];
    const filterKnoepfe = new Map();
    for (const [key, text] of filterOptionen) {
      const btn = htmlEl('button', {
        type: 'button',
        class: `filter-knopf${key === 'alle' ? ' ist-aktiv' : ''}`,
        'data-filter': key,
        'aria-pressed': key === 'alle' ? 'true' : 'false'
      }, text);
      filterLeiste.appendChild(btn);
      filterKnoepfe.set(key, btn);
    }
    werkzeuge.appendChild(filterLeiste);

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
      tooltip.replaceChildren();
      tooltip.appendChild(htmlEl('div', { class: 'tooltip-titel' }, `${gebaeude.name} · ${verteiler.label}`));
      if (verteiler.anlagen.length === 1) {
        const a = verteiler.anlagen[0];
        const zeile = htmlEl('div', { class: 'tooltip-info' },
          `${a.titel} (${a.art === 'demo' ? 'Demo' : 'Testcase'})`);
        tooltip.appendChild(zeile);
        if (a.beschreibung) {
          tooltip.appendChild(htmlEl('div', { class: 'tooltip-beschreibung' }, a.beschreibung));
        }
        tooltip.appendChild(htmlEl('div', { class: 'tooltip-hinweis' }, 'Klicken zum Starten'));
      } else {
        tooltip.appendChild(htmlEl('div', { class: 'tooltip-info' },
          `${verteiler.anlagen.length} Anlagen hinterlegt`));
        tooltip.appendChild(htmlEl('div', { class: 'tooltip-hinweis' }, 'Klicken zum Auswählen'));
      }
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
        if (verteiler.anlagen.length === 1 && hatHover()) {
          window.location.assign(anlagenLink(verteiler.anlagen[0].pfad));
          return;
        }
        oeffnePopover(gebaeude, verteiler, ankerEl);
      },
      onHover: zeigeTooltip,
      onLeave: versteckeTooltip
    };

    const hausKarten = [];
    for (const gebaeude of katalog.gebaeude) {
      const karte = baueHausKarte(gebaeude, callbacks);
      hausKarten.push({ gebaeude, karte });
      scrollLeiste.appendChild(karte);
    }

    const schrittweite = () => {
      const karte = scrollLeiste.querySelector('.haus-karte:not([hidden])');
      return karte ? karte.getBoundingClientRect().width + 16 : 360;
    };
    const aktualisierePfeile = () => {
      const maxScroll = Math.max(0, scrollLeiste.scrollWidth - scrollLeiste.clientWidth);
      linksBtn.disabled = scrollLeiste.scrollLeft <= 4;
      rechtsBtn.disabled = scrollLeiste.scrollLeft >= maxScroll - 4;
    };

    for (const [key, btn] of filterKnoepfe.entries()) {
      btn.addEventListener('click', () => {
        schliessePopover();
        versteckeTooltip();
        for (const [k, b] of filterKnoepfe.entries()) {
          const aktiv = k === key;
          b.classList.toggle('ist-aktiv', aktiv);
          b.setAttribute('aria-pressed', aktiv ? 'true' : 'false');
        }
        for (const { gebaeude, karte } of hausKarten) {
          const sichtbar = key === 'alle'
            || (key === 'wohnen' && (gebaeude.typ === 'efh' || gebaeude.typ === 'zfh'))
            || (key === 'gewerbe' && gebaeude.typ === 'gewerbe');
          karte.hidden = !sichtbar;
        }
        scrollLeiste.scrollLeft = 0;
        requestAnimationFrame(aktualisierePfeile);
      });
    }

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
