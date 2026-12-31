// Tests für das Steckdosen-View-Objekt (view/steckdosen.js), oberhalb des
// Schaltkastens. Kontaktpunkte teilen sich denselben Klick-Callback wie der
// Schaltkasten (Popup bei ausgeschaltetem, Messspitzen bei eingeschaltetem
// Messgerät) - siehe KONZEPT.md "Steckdosen (View-Objekt)".
// Aufruf: node tests/visuell/test_steckdosen.js

const http = require('http');
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');

const PROJEKT_ROOT = path.resolve(__dirname, '..', '..');
const MIME_TYPEN = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.json': 'application/json',
  '.svg': 'image/svg+xml'
};

function starteServer() {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const urlPfad = decodeURIComponent(req.url.split('?')[0]);
      const dateiPfad = path.join(PROJEKT_ROOT, urlPfad === '/' ? '/index.html' : urlPfad);
      fs.readFile(dateiPfad, (err, data) => {
        if (err) {
          res.writeHead(404);
          res.end('not found');
          return;
        }
        res.writeHead(200, { 'Content-Type': MIME_TYPEN[path.extname(dateiPfad)] || 'application/octet-stream' });
        res.end(data);
      });
    });
    server.listen(0, () => resolve(server));
  });
}

let alleBestanden = true;

async function pruefe(name, fn) {
  try {
    await fn();
    console.log(`${name}: PASS`);
  } catch (err) {
    console.log(`${name}: FAIL – ${err.message}`);
    alleBestanden = false;
  }
}

async function main() {
  const server = await starteServer();
  const port = server.address().port;
  const browser = await chromium.launch();

  async function seiteMitTestcase(testcaseName) {
    const page = await browser.newPage();
    await page.goto(`http://localhost:${port}/index.html?anlage=tests/visuell/${testcaseName}/anlage.json`);
    await page.waitForSelector('#steckdosen svg');
    return page;
  }

  async function klick(page, label) {
    await page.getByText(label, { exact: true }).click();
  }

  async function klickeMitte(page, locator) {
    const box = await locator.boundingBox();
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  }

  async function drehknopfKlick(page) {
    await page.locator('#messgeraet svg circle[fill="#1a1a1a"]').click({ force: true });
  }

  async function displayTexte(page) {
    return page.evaluate(() => [...document.querySelectorAll('#messgeraet svg text')].map((t) => t.textContent));
  }

  async function indikatorDurchgestrichen(page) {
    return page.evaluate(() =>
      [...document.querySelectorAll('#messgeraet svg line')].some((l) => l.getAttribute('stroke-width') === '1.5')
    );
  }

  // Klickt die Schalter-Box (RCD/LS/Hauptschalter) an ihrer festen
  // Rechteck-Position (siehe view/schaltkasten.js zeichneSchalter()).
  async function schalterKlick(page, x, y) {
    const g = page.locator('#schaltkasten svg g[style*="cursor: pointer"]')
      .filter({ has: page.locator(`rect[x="${x}"][y="${y}"]`) });
    await g.click();
  }

  async function rlowHauptwert(page) {
    return page.evaluate(() =>
      [...document.querySelectorAll('#messgeraet svg text')].find((t) => t.textContent.startsWith('R:'))?.textContent
    );
  }

  function erwarte(texte, wert, kontext) {
    if (!texte.includes(wert)) {
      throw new Error(`${kontext}: erwarte "${wert}" im Display, gefunden: [${texte.join(', ')}]`);
    }
  }

  await pruefe('Steckdosen: ohne Platzierungstabelle (Default-Anlage) bleibt der Container leer und unsichtbar', async () => {
    const page = await browser.newPage();
    await page.goto(`http://localhost:${port}/index.html?anlage=anlagen/beispiel_eg.json`);
    await page.waitForSelector('#messgeraet svg');
    const info = await page.evaluate(() => ({
      display: getComputedStyle(document.getElementById('steckdosen')).display,
      hatSvg: !!document.querySelector('#steckdosen svg')
    }));
    if (info.display !== 'none') throw new Error(`erwarte display:none, gefunden ${info.display}`);
    if (info.hatSvg) throw new Error('erwarte kein <svg> ohne Platzierungstabelle');
    await page.close();
  });

  // Absichtlich ein breiterer Viewport als die Schaltkasten-Breite - sonst
  // fällt eine versehentliche Zentrierung nicht auf (siehe die analoge
  // Protokoll-Regression in ARCHITEKTUR.md "Linksbündig, nicht zentriert").
  await pruefe('Steckdosen: linke Kante steht bündig unter der Schaltkasten-Kante (nicht zentriert)', async () => {
    const page = await browser.newPage({ viewport: { width: 1400, height: 1000 } });
    await page.goto(`http://localhost:${port}/index.html?anlage=tests/visuell/testcase_01/anlage.json`);
    await page.waitForSelector('#steckdosen svg');
    const positionen = await page.evaluate(() => ({
      schaltkasten: document.getElementById('schaltkasten').getBoundingClientRect().left,
      steckdosen: document.getElementById('steckdosen').getBoundingClientRect().left
    }));
    if (positionen.schaltkasten !== positionen.steckdosen) {
      throw new Error(`erwarte gleiche linke Kante (${positionen.schaltkasten}px), Steckdosen steht bei ${positionen.steckdosen}px`);
    }
    await page.close();
  });

  await pruefe('Steckdosen: Breite entspricht exakt der gerenderten Schaltkasten-Breite', async () => {
    const page = await seiteMitTestcase('testcase_01');
    const breiten = await page.evaluate(() => ({
      schaltkasten: document.querySelector('#schaltkasten svg').getAttribute('width'),
      steckdosen: document.querySelector('#steckdosen svg').getAttribute('width')
    }));
    if (breiten.schaltkasten !== breiten.steckdosen) {
      throw new Error(`erwarte Steckdosen-Breite ${breiten.schaltkasten}px, gefunden ${breiten.steckdosen}px`);
    }
    await page.close();
  });

  await pruefe('Steckdosen: Anschlussdose - orangene Klemmdeckel sitzen jeweils direkt über ihrem Kontaktkreis, nicht daneben', async () => {
    const page = await seiteMitTestcase('testcase_01');
    const info = await page.evaluate(() => {
      const svg = document.querySelector('#steckdosen svg');
      const alleKreise = [...svg.querySelectorAll('circle')];
      const grau = alleKreise.filter((c) => c.getAttribute('fill') === '#666666');
      const farbig = alleKreise.filter((c) => ['#2563eb', 'url(#wago-gnge)', '#111111'].includes(c.getAttribute('fill')));
      const deckel = [...svg.querySelectorAll('rect')].filter((r) => r.getAttribute('fill') === '#ff7f2a');

      // Nur graue Kreise einer Wago-Klemme (= mit farbigem Nachbarkreis in der
      // Nähe) betrachten - die grauen Steckdosen-Pins haben keinen Deckel und
      // würden den Test sonst fälschlich über die gesamte Rasterbreite prüfen.
      const klemmenGrau = grau.filter((g) => {
        const gx = parseFloat(g.getAttribute('cx')), gy = parseFloat(g.getAttribute('cy'));
        return farbig.some((f) => Math.hypot(parseFloat(f.getAttribute('cx')) - gx, parseFloat(f.getAttribute('cy')) - gy) < 30);
      });

      return klemmenGrau.map((kreis) => {
        const kx = parseFloat(kreis.getAttribute('cx'));
        const abstaende = deckel.map((d) => Math.abs(parseFloat(d.getAttribute('x')) + parseFloat(d.getAttribute('width')) / 2 - kx));
        return Math.min(...abstaende);
      });
    });
    if (info.length !== 3) throw new Error(`erwarte 3 Wago-Klemmen-Kontaktkreise, gefunden ${info.length}`);
    // Klemmblock ist ca. 28-29px breit (14.33mm*2) - ein sauber zugeordneter
    // Deckel muss deutlich näher als die halbe Blockbreite am eigenen Kreis liegen.
    for (const abstand of info) {
      if (abstand > 8) throw new Error(`Kontaktkreis ohne nah liegenden Klemmdeckel gefunden (Abstand ${abstand}px)`);
    }
    await page.close();
  });

  await pruefe('Steckdosen: testcase_01 zeichnet 3 Geräte (2 Steckdosen für SK1, 1 Anschlussdose für SK2)', async () => {
    const page = await seiteMitTestcase('testcase_01');
    const info = await page.evaluate(() => {
      const svg = document.querySelector('#steckdosen svg');
      // Steckdose hat einen abgerundeten Innen- UND Außenrahmen (2 <rect> mit rx),
      // Anschlussdose keinen <rect> - so lassen sich die beiden Gerätetypen zählen.
      // Nur Rahmen INNERHALB der Geräte-Gruppen zählen (nicht den äußeren
      // Rahmen-Kasten, der jetzt ebenfalls rx-Rechtecke hat, siehe unten).
      const rechteckRahmen = svg.querySelectorAll('g rect[rx]').length;
      const kreisRinge = [...svg.querySelectorAll('circle')].filter((c) => c.getAttribute('fill') === 'none').length;
      return { rechteckRahmen, kreisRinge };
    });
    // 2 Steckdosen x 2 Rahmen-Rects = 4; 2 Steckdosen x 1 Kreis + 1 Anschlussdose x 2 Ringe = 4
    if (info.rechteckRahmen !== 4) throw new Error(`erwarte 4 Rahmen-Rechtecke (2 Steckdosen), gefunden ${info.rechteckRahmen}`);
    if (info.kreisRinge !== 4) throw new Error(`erwarte 4 ungefüllte Kreise (2 Steckdosen-Außenkreis + 2 Anschlussdose-Ringe), gefunden ${info.kreisRinge}`);
    await page.close();
  });

  // sim-lfi: gemischte Endstellen in einem Stromkreis - jede Dose wird mit
  // ihrem eigenen Typ gezeichnet (Platzierung "SK1:Lichtauslass").
  await pruefe('Steckdosen: testcase_10 - SK3 mit zwei Steckdosen und einem Lichtauslass (gemischte Typen)', async () => {
    const page = await browser.newPage({ viewport: { width: 1200, height: 900 } });
    await page.goto(`http://localhost:${port}/index.html?anlage=tests/visuell/testcase_10/anlage.json`);
    await page.waitForSelector('#steckdosen svg [data-endstelle]');
    const typen = await page.evaluate(() => Object.fromEntries([...document.querySelectorAll('#steckdosen [data-endstelle]')]
      .map((g) => [g.getAttribute('data-endstelle'), g.querySelectorAll('rect[rx]').length === 2 ? 'Steckdose' : 'Anschlussdose'])));
    const erwartet = { '0-2': 'Steckdose', '1-2': 'Steckdose', '2-2': 'Anschlussdose', '3-1': 'Anschlussdose' };
    if (JSON.stringify(typen, Object.keys(erwartet)) !== JSON.stringify(erwartet)) {
      throw new Error(`Typen je Dose: ${JSON.stringify(typen)}, erwartet ${JSON.stringify(erwartet)}`);
    }
    await page.close();
  });

  await pruefe('Steckdosen: testcase_01 - Anschlussdose (SK2) hat drei Steckklemmen in Blau/Grün/Schwarz', async () => {
    const page = await seiteMitTestcase('testcase_01');
    const farben = await page.evaluate(() => {
      const svg = document.querySelector('#steckdosen svg');
      return [...svg.querySelectorAll('circle')]
        .map((c) => c.getAttribute('fill'))
        .filter((f) => f === '#2563eb' || f === 'url(#wago-gnge)' || f === '#111111');
    });
    if (farben.length !== 3) throw new Error(`erwarte je einen blauen/grünen/schwarzen Kontaktkreis, gefunden ${JSON.stringify(farben)}`);
    await page.close();
  });

  await pruefe('Steckdosen: testcase_02 - SK4 ist um 90° rotiert, die anderen drei nicht', async () => {
    const page = await seiteMitTestcase('testcase_02');
    const rotationen = await page.evaluate(() => {
      const svg = document.querySelector('#steckdosen svg');
      return [...svg.querySelectorAll('g')]
        .map((g) => g.getAttribute('transform'))
        .filter((t) => t && t.startsWith('rotate('));
    });
    const gedreht = rotationen.filter((t) => !t.startsWith('rotate(0,'));
    if (gedreht.length !== 1) throw new Error(`erwarte genau ein rotiertes Gerät, gefunden ${JSON.stringify(rotationen)}`);
    if (!gedreht[0].startsWith('rotate(90,')) throw new Error(`erwarte rotate(90,...), gefunden ${gedreht[0]}`);
    await page.close();
  });

  await pruefe('Steckdosen: testcase_03 hat 6 Geräte im 2x3-Raster (4 Steckdosen, 2 Anschlussdosen)', async () => {
    const page = await seiteMitTestcase('testcase_03');
    const info = await page.evaluate(() => {
      const svg = document.querySelector('#steckdosen svg');
      return {
        rechteckRahmen: svg.querySelectorAll('g rect[rx]').length,
        breite: svg.getAttribute('width'),
        schaltkastenBreite: document.querySelector('#schaltkasten svg').getAttribute('width'),
        hoehe: svg.getAttribute('height')
      };
    });
    if (info.rechteckRahmen !== 8) throw new Error(`erwarte 8 Rahmen-Rechtecke (4 Steckdosen x 2), gefunden ${info.rechteckRahmen}`);
    if (info.breite !== info.schaltkastenBreite) throw new Error(`erwarte Breite = Schaltkasten-Breite (${info.schaltkastenBreite}), gefunden ${info.breite}`);
    // 3 Zeilen a 190px (ZELLE_MM=95 * MM=2) + 2x Rahmen-Inset (8px, Rahmen
    // liegt direkt an der weißen Gerätefläche an, kein zusätzliches Padding)
    if (info.hoehe !== '586') throw new Error(`erwarte Höhe 586 (3 Zeilen + Rahmen-Inset), gefunden ${info.hoehe}`);
    await page.close();
  });

  await pruefe('Steckdosen: Klick auf grauen L-Kontakt zeigt bei ausgeschaltetem Messgerät das Popup mit Querschnitt/Farbe', async () => {
    const page = await seiteMitTestcase('testcase_01');
    // Messgerät ist per Default aus - kein ON/OFF-Klick nötig.
    const kreis = page.locator('#steckdosen circle[fill="#666666"]').first();
    await klickeMitte(page, kreis);
    const popup = await page.evaluate(() => {
      const p = document.querySelector('.popup');
      return { display: getComputedStyle(p).display, text: p.textContent };
    });
    if (popup.display !== 'block') throw new Error(`erwarte sichtbares Popup, display: ${popup.display}`);
    if (!popup.text.includes('mm²') || !popup.text.includes('schwarz')) {
      throw new Error(`erwarte Querschnitt+Farbe im Popup, gefunden: "${popup.text}"`);
    }
    await page.close();
  });

  await pruefe('Steckdosen: Anschlussdose - alle grauen Kontaktkreise klickbar, der farbige Kennzeichnungskreis nicht', async () => {
    const page = await seiteMitTestcase('testcase_01');
    const cursors = await page.evaluate(() => {
      const grau = [...document.querySelectorAll('#steckdosen circle[fill="#666666"]')].map((c) => getComputedStyle(c).cursor);
      const blau = getComputedStyle(document.querySelector('#steckdosen circle[fill="#2563eb"]')).cursor;
      return { grau, blau };
    });
    if (!cursors.grau.every((c) => c === 'pointer')) {
      throw new Error(`erwarte alle grauen Kontaktkreise klickbar (cursor:pointer), gefunden ${JSON.stringify(cursors.grau)}`);
    }
    if (cursors.blau === 'pointer') throw new Error('erwarte farbigen Kennzeichnungskreis NICHT klickbar');
    await page.close();
  });

  await pruefe('Steckdosen: bei eingeschaltetem Messgerät legt ein Klick eine Messspitze an (kein Popup, dafür farbiges Overlay)', async () => {
    const page = await seiteMitTestcase('testcase_01');
    await klick(page, 'ON/OFF');
    const kreis = page.locator('#steckdosen circle[fill="#666666"]').first();
    await kreis.click({ force: true });
    const info = await page.evaluate(() => ({
      popupSichtbar: !!document.querySelector('.popup') && getComputedStyle(document.querySelector('.popup')).display === 'block',
      overlayAnzahl: document.querySelectorAll('#steckdosen circle[stroke="#ffffff"]').length
    }));
    if (info.popupSichtbar) throw new Error('erwarte kein Popup bei eingeschaltetem Messgerät');
    if (info.overlayAnzahl !== 1) throw new Error(`erwarte 1 Messspitzen-Overlay, gefunden ${info.overlayAnzahl}`);
    await page.close();
  });

  await pruefe('Steckdosen: V~ über L/N-Kontakte derselben Steckdose zeigt echte 230V (Verbindungsgraph ohne Zusatzarbeit angebunden)', async () => {
    const page = await seiteMitTestcase('testcase_01');
    await klick(page, 'ON/OFF');
    for (let i = 0; i < 5; i++) await drehknopfKlick(page); // RLOW -> RISO -> ZI -> ZS -> FI/RCD -> V~

    const kreise = page.locator('#steckdosen circle[fill="#666666"]');
    await kreise.nth(0).click({ force: true }); // L (erste Steckdose, SK1)
    await kreise.nth(1).click({ force: true }); // N (erste Steckdose, SK1)

    const texte = await page.evaluate(() => [...document.querySelectorAll('#messgeraet text')].map((t) => t.textContent));
    const ulnIndex = texte.indexOf('Uln:');
    if (ulnIndex === -1 || texte[ulnIndex + 1] !== '230V') {
      throw new Error(`erwarte Uln: 230V, gefunden: [${texte.join(', ')}]`);
    }
    await page.close();
  });

  await pruefe('Steckdosen: Messspitze auf einem PE-Kontakt (Rechteck) erscheint mittig darauf, nicht oben links im Bild', async () => {
    const page = await seiteMitTestcase('testcase_01');
    await klick(page, 'ON/OFF');
    const peRect = page.locator('#steckdosen rect[fill="#666666"]').first();
    await peRect.click({ force: true });
    const info = await page.evaluate(() => {
      const r = document.querySelector('#steckdosen rect[fill="#666666"]');
      const o = document.querySelector('#steckdosen circle[stroke="#ffffff"]');
      return {
        rectMitte: { cx: parseFloat(r.getAttribute('x')) + parseFloat(r.getAttribute('width')) / 2, cy: parseFloat(r.getAttribute('y')) + parseFloat(r.getAttribute('height')) / 2 },
        overlay: o ? { cx: parseFloat(o.getAttribute('cx')), cy: parseFloat(o.getAttribute('cy')) } : null
      };
    });
    if (!info.overlay) throw new Error('erwarte ein Messspitzen-Overlay');
    if (Math.abs(info.overlay.cx - info.rectMitte.cx) > 0.01 || Math.abs(info.overlay.cy - info.rectMitte.cy) > 0.01) {
      throw new Error(`erwarte Overlay auf Rechteck-Mitte ${JSON.stringify(info.rectMitte)}, gefunden ${JSON.stringify(info.overlay)}`);
    }
    await page.close();
  });

  await pruefe('Steckdosen: testcase_05 - Drehstromsteckdose zeichnet 5 klickbare Kontakte (PE/L1/L2/L3/N) plus 6 dunkelrote Ringe (5 Kontakte + 1 dekorativer Mittelpunkt)', async () => {
    const page = await seiteMitTestcase('testcase_05');
    // testcase_05 hat seit Gruppe G2 (LS-AFDD, siehe KONZEPT.md "AFDD")
    // inzwischen 3 Geräte im Steckdosen-View (SK1 = Drehstromsteckdose, SK2/
    // SK3 = normale Steckdosen) - auf die Drehstromsteckdose scopen (einziges
    // Gerät mit dunkelroten `#800000`-Kreisen) statt auf die ganze SVG.
    const info = await page.evaluate(() => {
      const marker = document.querySelector('#steckdosen svg circle[fill="#800000"]');
      const gruppe = marker.closest('g');
      return {
        grau: gruppe.querySelectorAll('circle[fill="#666666"]').length,
        dunkelrot: gruppe.querySelectorAll('circle[fill="#800000"]').length
      };
    });
    if (info.grau !== 5) throw new Error(`erwarte 5 graue Kontaktkreise, gefunden ${info.grau}`);
    if (info.dunkelrot !== 6) throw new Error(`erwarte 6 dunkelrote Kreise (5 Kontaktringe + 1 dekorativer Mittelpunkt), gefunden ${info.dunkelrot}`);
    await page.close();
  });

  await pruefe('Steckdosen: testcase_05 - Popup-Reihenfolge der Drehstromsteckdose ist PE, L1, L2, L3, N mit den richtigen Aderfarben', async () => {
    const page = await seiteMitTestcase('testcase_05');
    // Messgerät ist per Default aus - kein ON/OFF-Klick nötig.
    const kreise = page.locator('#steckdosen circle[fill="#666666"]');
    const erwartet = ['gn-ge', 'schwarz', 'braun', 'grau', 'blau']; // PE, L1, L2, L3, N
    for (let i = 0; i < erwartet.length; i++) {
      await klickeMitte(page, kreise.nth(i));
      const popupText = await page.evaluate(() => document.querySelector('.popup')?.textContent ?? '');
      if (!popupText.includes(erwartet[i])) {
        throw new Error(`Kontakt ${i} (erwarte Farbe "${erwartet[i]}"): Popup zeigt "${popupText}"`);
      }
    }
    await page.close();
  });

  await pruefe('Steckdosen: testcase_06 - 5-polige Anschlussdose zeichnet 5 klickbare Kontakte plus 5 farbige Kennzeichnungskreise (N/PE/L1/L3/L2)', async () => {
    const page = await seiteMitTestcase('testcase_06');
    // testcase_06 hat inzwischen 3 Geräte im Steckdosen-View (SK1 = 5-polige
    // Anschlussdose, SK2 = Steckdose, SK3 = Lichtauslass/Anschlussdose) -
    // auf das quadratische Gehäuse der 5-poligen Anschlussdose scopen
    // (einziges Gerät mit `rect[rx="4"]`, siehe HERD_GEHAEUSE_RX in
    // view/steckdosen.js) statt auf die ganze SVG.
    const info = await page.evaluate(() => {
      // rx="4" matcht auch die äußere Steckdosen-Rahmenfläche (fill="#ffffff")
      // - fill="url(#herd-tiefe)" grenzt gezielt auf das Herdanschlussdose-Gehäuse ein
      // (siehe zeichneFuenfpoligeAnschlussdose()).
      const gehaeuse = document.querySelector('#steckdosen svg rect[rx="4"][fill="url(#herd-tiefe)"]');
      const gruppe = gehaeuse.closest('g');
      return {
        grau: gruppe.querySelectorAll('circle[fill="#666666"]').length,
        farbig: [...gruppe.querySelectorAll('circle')].map((c) => c.getAttribute('fill')).filter((f) => f !== '#666666')
      };
    });
    if (info.grau !== 5) throw new Error(`erwarte 5 graue Kontaktkreise, gefunden ${info.grau}`);
    // Zeichenreihenfolge (HERD_KLEMMEN in view/steckdosen.js): N, PE, L1, L3, L2.
    // Farben kommen aus ader.farbe (sim-frs.3, sim-ulo): L1=schwarz, L2=braun, L3=grau.
    const erwarteteFarben = ['#2563eb', 'url(#wago-gnge)', '#111111', '#7c8594', '#8b4513'];
    if (JSON.stringify(info.farbig) !== JSON.stringify(erwarteteFarben)) {
      throw new Error(`erwarte Kennzeichnungsfarben ${JSON.stringify(erwarteteFarben)}, gefunden ${JSON.stringify(info.farbig)}`);
    }
    await page.close();
  });

  await pruefe('Steckdosen: testcase_06 - Popup-Reihenfolge der 5-poligen Anschlussdose ist N, PE, L1, L3, L2 mit den richtigen Aderfarben', async () => {
    const page = await seiteMitTestcase('testcase_06');
    // Messgerät ist per Default aus - kein ON/OFF-Klick nötig.
    const kreise = page.locator('#steckdosen circle[fill="#666666"]');
    const erwartet = ['blau', 'gn-ge', 'schwarz', 'grau', 'braun']; // N, PE, L1, L3, L2
    for (let i = 0; i < erwartet.length; i++) {
      await klickeMitte(page, kreise.nth(i));
      const popupText = await page.evaluate(() => document.querySelector('.popup')?.textContent ?? '');
      if (!popupText.includes(erwartet[i])) {
        throw new Error(`Kontakt ${i} (erwarte Farbe "${erwartet[i]}"): Popup zeigt "${popupText}"`);
      }
    }
    await page.close();
  });

  // testcase_03: SK1 (obere linke Steckdose, @180 rotiert) hängt an RCD1.
  // Durch die Rotation erscheint der N-Kontakt (blau) visuell LINKS und der
  // L-Kontakt (schwarz) visuell RECHTS - deckt also nebenbei ab, dass die
  // Ader-Zuordnung auch bei rotierten Geräten korrekt bleibt. Klick-
  // Reihenfolge L->N->PE ergibt über den Farbzyklus schwarz->blau->grün,
  // genau wie am Schaltkasten.
  await pruefe('FI/RCD: testcase_03 - Messspitzen an der oberen linken (rotierten) Steckdose finden RCD1 und öffnen dessen Hebel', async () => {
    const page = await seiteMitTestcase('testcase_03');
    await klick(page, 'ON/OFF');
    for (let i = 0; i < 4; i++) await drehknopfKlick(page); // RLOW -> RISO -> ZI -> ZS -> FI/RCD

    const kreise = page.locator('#steckdosen circle[fill="#666666"]');
    await kreise.nth(0).click({ force: true }); // L (visuell rechts) -> schwarz
    await kreise.nth(1).click({ force: true }); // N (visuell links) -> blau
    await page.locator('#steckdosen rect[fill="#666666"]').first().click({ force: true }); // PE -> grün

    erwarte(await displayTexte(page), '230V', 'Stromkreis bereit -> 230V unter dem Kreis');
    if (await indikatorDurchgestrichen(page)) {
      throw new Error('Pfeil-Kasten sollte bei anliegender Spannung NICHT durchgestrichen sein');
    }

    await klick(page, 'TEST');
    erwarte(await displayTexte(page), '0V', 'RCD1 offen -> 0V unter dem Kreis');
    if (!(await indikatorDurchgestrichen(page))) {
      throw new Error('Pfeil-Kasten sollte nach dem Auslösen durchgestrichen sein');
    }

    const hebel = await page.evaluate(() => {
      const rect = document.querySelector('#schaltkasten svg rect[x="8"][y="322"]'); // RCD1s Schalter-Box
      const hebelG = rect?.parentElement?.querySelector('g');
      return hebelG?.getAttribute('transform') ?? null;
    });
    if (!hebel) throw new Error('Hebel von RCD1 sollte sich nach erfolgreichem TEST automatisch öffnen');
    await page.close();
  });

  // testcase_03: SK6 (untere rechte Anschlussdose) - Messspitzen jeweils auf
  // den Kontakt mit passender Kennzeichnungsfarbe (schwarz auf schwarz=L,
  // blau auf blau=N, grün auf grün=PE). Die drei grauen Kreise dieser
  // Anschlussdose sind die letzten drei im DOM (Raster wird zeilenweise
  // gezeichnet, SK6 ist die letzte Platzierung), in der Reihenfolge N/L/PE
  // (siehe KLEMMEN-Array in view/steckdosen.js).
  await pruefe('ZI: testcase_03 - Messspitzen an der unteren rechten Anschlussdose (SK6) liefern Z:0,14Ω und Isc:1478,6A', async () => {
    const page = await seiteMitTestcase('testcase_03');
    await klick(page, 'ON/OFF');
    for (let i = 0; i < 2; i++) await drehknopfKlick(page); // RLOW -> RISO -> ZI

    const kreise = page.locator('#steckdosen circle[fill="#666666"]');
    const anzahl = await kreise.count();
    const [nIdx, lIdx, peIdx] = [anzahl - 3, anzahl - 2, anzahl - 1];

    await kreise.nth(lIdx).click({ force: true }); // L -> schwarz
    await kreise.nth(nIdx).click({ force: true }); // N -> blau
    await kreise.nth(peIdx).click({ force: true }); // PE -> grün

    erwarte(await displayTexte(page), '230V', 'Stromkreis bereit -> 230V unter dem PE-Kreis');
    if (await indikatorDurchgestrichen(page)) {
      throw new Error('Pfeil-Kasten sollte bei anliegender Spannung NICHT durchgestrichen sein');
    }

    await klick(page, 'TEST');
    erwarte(await displayTexte(page), 'Z:0,14Ω', 'Vorimpedanz ohne zusätzliche Fehlertabellen-Einträge auf diesem Pfad');
    erwarte(await displayTexte(page), 'Isc:1478,6A', 'Isc aus Z berechnet');
    await page.close();
  });

  // WORKAROUND (siehe KONZEPT.md "Nächste Schritte" - PE-Teilgraph, und
  // controller/app.js berechneRlowMesswert()): PE ist noch kein eigener
  // Teilgraph, PE-zu-PE liefert deshalb pauschal 0Ω, unabhängig davon, ob
  // die Messspitzen am Schaltkasten oder an einer Steckdose sitzen - hier
  // kombiniert: PE-Kontakt der ersten Steckdose (rect) + die anlagenweite
  // PE-Klemme im Schaltkasten (zwei unterschiedliche Netze).
  await pruefe('RLOW: WORKAROUND - PE-Kontakt der Steckdose + PE-Klemme im Schaltkasten zeigt 0Ω', async () => {
    const page = await seiteMitTestcase('testcase_01');
    await klick(page, 'ON/OFF'); // RLOW ist Default-Funktion
    await page.locator('#steckdosen rect[fill="#666666"]').first().click({ force: true }); // schwarz, Steckdosen-PE
    await page.locator('#schaltkasten svg circle[data-netz="N3"]').first().click({ force: true }); // blau, PE-Klemme
    erwarte([await rlowHauptwert(page)], 'R:0,00Ω', 'PE-zu-PE über zwei Views liefert pauschal 0Ω');
    await page.close();
  });

  // WORKAROUND (siehe oben): PE-Kontakt der Anschlussdose (SK2, grauer
  // Kontakt neben dem grünen Kennzeichnungskreis im PE-Block) + die
  // anlagenweite PE-Klemme im Schaltkasten - noch eine PE-Bauteil-
  // Kombination, die den Workaround durchläuft (Anschlussdose statt
  // Steckdose diesmal).
  await pruefe('RLOW: WORKAROUND - PE-Kontakt der Anschlussdose (grün-Block) + PE-Klemme im Schaltkasten zeigt 0Ω', async () => {
    const page = await seiteMitTestcase('testcase_01');
    await klick(page, 'ON/OFF'); // RLOW ist Default-Funktion
    // testcase_01-Raster: SK1 (Steckdose) hat die ersten 2 grauen Kreise
    // (idx0/1), SK2 (Anschlussdose) folgt mit N/L/PE (idx2/3/4) - idx4 ist
    // der graue Kontakt im PE-Block (neben dem grünen Kennzeichnungskreis).
    await page.locator('#steckdosen circle[fill="#666666"]').nth(4).click({ force: true }); // schwarz, Anschlussdose-PE
    await page.locator('#schaltkasten svg circle[data-netz="N3"]').first().click({ force: true }); // blau, PE-Klemme
    erwarte([await rlowHauptwert(page)], 'R:0,00Ω', 'PE-zu-PE (Anschlussdose + PE-Klemme) liefert pauschal 0Ω');
    await page.close();
  });

  // WORKAROUND (siehe oben): PE-Kontakt der oberen Steckdose (SK1, rect) +
  // PE-Kontakt der danebenliegenden Anschlussdose (SK2, grauer Kontakt im
  // PE-Block) - diesmal beide Sonden innerhalb des Steckdosen-Views, kein
  // Schaltkasten-Kontakt beteiligt.
  await pruefe('RLOW: WORKAROUND - PE-Kontakt der oberen Steckdose + PE-Kontakt der Anschlussdose daneben zeigt 0Ω', async () => {
    const page = await seiteMitTestcase('testcase_01');
    await klick(page, 'ON/OFF'); // RLOW ist Default-Funktion
    await page.locator('#steckdosen rect[fill="#666666"]').first().click({ force: true }); // schwarz, Steckdosen-PE (SK1)
    await page.locator('#steckdosen circle[fill="#666666"]').nth(4).click({ force: true }); // blau, Anschlussdose-PE (SK2)
    erwarte([await rlowHauptwert(page)], 'R:0,00Ω', 'PE-zu-PE (Steckdose + Anschlussdose, beide im Steckdosen-View) liefert pauschal 0Ω');
    await page.close();
  });

  // testcase_03: obere Steckdose (SK1@180) + mittlere linke Steckdose (SK3,
  // unrotiert) - deckt in einem durchgängigen Testablauf drei Zustände ab.
  // Durch die Rotation von SK1 liegt dort links=N/rechts=L (wie in den
  // FI/RCD-Tests oben verifiziert), bei SK3 (unrotiert) ist es umgekehrt
  // links=L/rechts=N - RLOW braucht dieselbe Funktion auf beiden Sonden
  // (siehe berechneRlowMesswert()), das Ergebnis hängt hier also direkt
  // davon ab, welche Kontakte (links/rechts) angefasst werden. Farbe
  // "umsetzen" braucht zwei Klicks auf die alte Schraube (einmal weiter im
  // Zyklus, einmal zurück auf leer), bevor die neue Schraube die Farbe
  // bekommen kann - genau wie ein Nutzer das am echten Gerät machen würde.
  await pruefe('RLOW: testcase_03 - obere und mittlere linke Steckdose, drei Sonden-Zustände nacheinander', async () => {
    const page = await seiteMitTestcase('testcase_03');
    await klick(page, 'ON/OFF'); // RLOW ist Default-Funktion
    const kreise = page.locator('#steckdosen circle[fill="#666666"]');

    // 1) Schwarz auf SK1 links (N, wegen Rotation), Blau auf SK3 rechts (N)
    // -> gleiche Funktion (N), direkter Durchgang -> 0,00Ω.
    await kreise.nth(1).click({ force: true });
    await kreise.nth(6).click({ force: true });
    erwarte([await rlowHauptwert(page)], 'R:0,00Ω', 'SK1 links (N) + SK3 rechts (N) -> Durchgang');

    // 2) Blau von SK3 rechts auf SK3 links (L) umsetzen -> Schwarz (N) und
    // Blau (L) haben jetzt unterschiedliche Funktion -> kein Durchgang.
    await kreise.nth(6).click({ force: true }); // blau -> grün
    await kreise.nth(6).click({ force: true }); // grün -> leer
    await kreise.nth(5).click({ force: true }); // leer -> blau (frei)
    erwarte([await rlowHauptwert(page)], 'R:---Ω', 'SK1 links (N) + SK3 links (L) -> kein gemeinsamer Teilgraph');

    // 3) Schwarz von SK1 links auf SK1 rechts (L, wegen Rotation) umsetzen
    // -> Schwarz (L) und Blau (L) wieder gleiche Funktion, jetzt mit
    // Fehlertabellen-Eintrag auf dem Pfad -> 0,75Ω.
    await kreise.nth(1).click({ force: true }); // schwarz -> grün (blau ist belegt)
    await kreise.nth(1).click({ force: true }); // grün -> leer
    await kreise.nth(0).click({ force: true }); // leer -> schwarz (frei)
    erwarte([await rlowHauptwert(page)], 'R:0,75Ω', 'SK1 rechts (L) + SK3 links (L) -> Fehlertabellen-Summe');

    await page.close();
  });

  // testcase_01: PE-zu-N-WORKAROUND (siehe oben) über den Steckdosen-View -
  // Blau auf den blauen (N-)Kontakt der Anschlussdose (SK2), Schwarz auf den
  // PE-Kontakt der unteren Steckdose (zweite SK1-Platzierung, andere
  // physische Steckdose, aber dieselbe Ader/Netz wie die obere). Kein
  // Fehlertabellen-Eintrag auf dem N-Pfad in testcase_01 -> 0,00Ω, solange
  // alle Schalter Richtung Einspeisung geschlossen sind.
  await pruefe('RLOW: testcase_01 - Anschlussdose (blau=N) + untere Steckdose (PE) zeigt 0,00Ω bei geschlossenen Schaltern', async () => {
    const page = await seiteMitTestcase('testcase_01');
    await klick(page, 'ON/OFF');
    await page.locator('#steckdosen circle[fill="#666666"]').nth(2).click({ force: true }); // blau, SK2 N-Block
    await page.locator('#steckdosen rect[fill="#666666"]').nth(2).click({ force: true }); // schwarz, untere Steckdose PE
    erwarte([await rlowHauptwert(page)], 'R:0,00Ω', 'N-Pfad zur Einspeisung geschlossen, keine Fehlertabellen-Einträge in testcase_01');
    await page.close();
  });

  await pruefe('RLOW: testcase_01 - dieselben Sonden bleiben beim Platzhalter, sobald der Hauptschalter offen ist', async () => {
    const page = await seiteMitTestcase('testcase_01');
    await klick(page, 'ON/OFF');
    await page.locator('#steckdosen circle[fill="#666666"]').nth(2).click({ force: true }); // blau, SK2 N-Block
    await page.locator('#steckdosen rect[fill="#666666"]').nth(2).click({ force: true }); // schwarz, untere Steckdose PE
    await schalterKlick(page, '12', '572'); // Hauptschalter
    erwarte([await rlowHauptwert(page)], 'R:---Ω', 'Hauptschalter offen -> N-Pfad zur Einspeisung unterbrochen');
    await page.close();
  });

  await pruefe('RLOW: testcase_01 - dieselben Sonden bleiben beim Platzhalter, sobald RCD1 offen ist (Hauptschalter zu)', async () => {
    const page = await seiteMitTestcase('testcase_01');
    await klick(page, 'ON/OFF');
    await page.locator('#steckdosen circle[fill="#666666"]').nth(2).click({ force: true }); // blau, SK2 N-Block
    await page.locator('#steckdosen rect[fill="#666666"]').nth(2).click({ force: true }); // schwarz, untere Steckdose PE
    await schalterKlick(page, '8', '322'); // RCD1
    erwarte([await rlowHauptwert(page)], 'R:---Ω', 'RCD1 offen -> N-Pfad zur Einspeisung unterbrochen');
    await page.close();
  });

  // sim-mi0: Größere Klick-/Touch-Flächen per CSS am Originalelement und
  // Hover-Feedback, ohne Nachbarschrauben zu treffen.
  await pruefe('Klickflächen (sim-mi0): Klick neben Geräteschraube (8 SVG-px) trifft exakt diese Schraube, Mitte zum Nachbarn trifft nichts', async () => {
    const page = await seiteMitTestcase('testcase_01');
    const koords = await page.evaluate(() => {
      const rcdLEl = document.querySelector('#schaltkasten svg circle[data-bauteil="RCD1"][data-farbe="schwarz"]');
      rcdLEl.scrollIntoView({ block: 'center' });
      const svg = document.querySelector('#schaltkasten svg');
      const faktor = svg.getBoundingClientRect().width / svg.viewBox.baseVal.width;
      const pin = (sel) => {
        const b = document.querySelector(sel).getBoundingClientRect();
        return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
      };
      return {
        faktor,
        rcdL: pin('#schaltkasten svg circle[data-bauteil="RCD1"][data-farbe="schwarz"]'),
        rcdN: pin('#schaltkasten svg circle[data-bauteil="RCD1"][data-farbe="blau"]')
      };
    });

    // 8 SVG-px rechts neben RCD1-L (außerhalb r=4, innerhalb r=11): muss RCD1-L (schwarz) treffen.
    await page.mouse.click(koords.rcdL.x + 8 * koords.faktor, koords.rcdL.y);
    const popupL = await page.evaluate(() => {
      const p = document.querySelector('.popup');
      return { display: p ? getComputedStyle(p).display : 'missing', text: p?.textContent ?? '' };
    });
    if (popupL.display !== 'block' || !popupL.text.includes('schwarz')) {
      throw new Error(`erwarte Popup für RCD1-L (schwarz), gefunden: ${JSON.stringify(popupL)}`);
    }

    // Klick genau mittig zwischen RCD1-L und RCD1-N (18 SVG-px Abstand): darf keine Schraube treffen.
    await page.mouse.click((koords.rcdL.x + koords.rcdN.x) / 2, koords.rcdL.y);
    const popupMitte = await page.evaluate(() => {
      const p = document.querySelector('.popup');
      return p ? getComputedStyle(p).display : 'none';
    });
    if (popupMitte !== 'none') {
      throw new Error(`erwarte kein Popup mittig zwischen zwei Geräteschrauben, display: ${popupMitte}`);
    }
    await page.close();
  });

  await pruefe('Klickflächen (sim-mi0): enge 12-px-Reihenklemmen überlappen nicht und treffen keine Nachbarschraube', async () => {
    const page = await seiteMitTestcase('testcase_01');
    const koords = await page.evaluate(() => {
      const svg = document.querySelector('#schaltkasten svg');
      const faktor = svg.getBoundingClientRect().width / svg.viewBox.baseVal.width;
      const pin = (sel) => {
        const b = document.querySelector(sel).getBoundingClientRect();
        return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
      };
      return {
        faktor,
        rkL: pin('#schaltkasten svg circle[data-bauteil="Reihenklemme_L_SK1"]'),
        rkN: pin('#schaltkasten svg circle[data-bauteil="Reihenklemme_N_SK1"]')
      };
    });

    // 4.5 SVG-px rechts neben Reihenklemme_L_SK1 (außerhalb r=4, innerhalb r=5.5): trifft L (schwarz), nicht N (blau).
    await page.mouse.click(koords.rkL.x + 4.5 * koords.faktor, koords.rkL.y);
    const popupL = await page.evaluate(() => ({
      display: getComputedStyle(document.querySelector('.popup')).display,
      text: document.querySelector('.popup').textContent
    }));
    if (popupL.display !== 'block' || !popupL.text.includes('schwarz')) {
      throw new Error(`erwarte Popup für Reihenklemme_L_SK1 (schwarz), gefunden: ${JSON.stringify(popupL)}`);
    }

    // Exakt auf der Grenze zwischen L und N (+6 SVG-px): darf keine Schraube treffen (1 px Schutzabstand).
    await page.mouse.click((koords.rkL.x + koords.rkN.x) / 2, koords.rkL.y);
    const popupGrenze = await page.evaluate(() => getComputedStyle(document.querySelector('.popup')).display);
    if (popupGrenze !== 'none') {
      throw new Error(`erwarte kein Popup auf der Grenze zweier Reihenklemmen, display: ${popupGrenze}`);
    }
    await page.close();
  });

  await pruefe('Klickflächen (sim-mi0): Klick neben Schuko- und Wago-Kontakt (8 SVG-px) trifft Kontakt, Hover-Feedback aktiv', async () => {
    const page = await seiteMitTestcase('testcase_01');
    const koords = await page.evaluate(() => {
      const svg = document.querySelector('#steckdosen svg');
      const faktor = svg.getBoundingClientRect().width / svg.viewBox.baseVal.width;
      const kreise = [...svg.querySelectorAll('circle[fill="#666666"]')];
      const mitte = (el) => {
        const b = el.getBoundingClientRect();
        return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
      };
      return {
        faktor,
        schukoL: mitte(kreise[0]),
        wagoN: mitte(kreise[2])
      };
    });

    // 8 SVG-px links neben Schuko-L-Kontakt: muss L (schwarz) treffen.
    await page.mouse.click(koords.schukoL.x - 8 * koords.faktor, koords.schukoL.y);
    const popupSchuko = await page.evaluate(() => document.querySelector('.popup').textContent);
    if (!popupSchuko.includes('schwarz')) {
      throw new Error(`erwarte Schuko-L-Popup (schwarz) bei 8px Versatz, gefunden: "${popupSchuko}"`);
    }

    // 8 SVG-px links neben Wago-N-Kontakt: muss N (blau) treffen.
    await page.mouse.click(koords.wagoN.x - 8 * koords.faktor, koords.wagoN.y);
    const popupWago = await page.evaluate(() => document.querySelector('.popup').textContent);
    if (!popupWago.includes('blau')) {
      throw new Error(`erwarte Wago-N-Popup (blau) bei 8px Versatz, gefunden: "${popupWago}"`);
    }

    // Hover-Feedback: berechneter Stroke wechselt von transparent auf sichtbar.
    await page.mouse.move(koords.wagoN.x, koords.wagoN.y);
    const hoverStroke = await page.evaluate(() =>
      getComputedStyle(document.querySelectorAll('#steckdosen svg circle[fill="#666666"]')[2]).stroke
    );
    if (!hoverStroke || hoverStroke === 'none' || hoverStroke.endsWith(', 0)')) {
      throw new Error(`erwarte sichtbaren Hover-Stroke am Wago-Kontakt, gefunden: ${hoverStroke}`);
    }
    await page.close();
  });

  // sim-2p0: Auffällige Messspitzen mit doppeltem Kontrastring und kompakter
  // 12-px-tauglicher Reihenklemmen-Darstellung (inkl. vollständigem Entfernen).
  await pruefe('Messspitzen (sim-2p0): doppelter Kontrastring, 12-px-Reihenklemmen kompakt mit vertikalem Schaft, sauberes Entfernen', async () => {
    const page = await seiteMitTestcase('testcase_01');
    await klick(page, 'ON/OFF');

    // 1) Normale Schraube (RCD1): äußerer Kontrastring + weiß geränderter Kernkreis
    await page.locator('#schaltkasten svg circle[data-bauteil="RCD1"]').first().click({ force: true });
    // 2) Obere 12-px-Reihenklemme (L): kompakt <= 12 px + Schaft nach oben
    await page.locator('#schaltkasten svg circle[data-bauteil="Reihenklemme_L_SK1"]').first().click({ force: true });
    // 3) Untere 12-px-Reihenklemme (N): kompakt <= 12 px + Schaft nach unten
    await page.locator('#schaltkasten svg circle[data-bauteil="Reihenklemme_N_SK1"]').nth(1).click({ force: true });

    const info = await page.evaluate(() => {
      const svg = document.querySelector('#schaltkasten svg');
      const weissKreise = [...svg.querySelectorAll('circle[stroke="#ffffff"]')];
      const dunkelRinge = [...svg.querySelectorAll('circle[fill="none"][stroke="#111111"]')];
      const schaefte = [...svg.querySelectorAll('path[stroke="#ffffff"]')];
      const schaefteAussen = [...svg.querySelectorAll('path[fill="none"][stroke="#111111"]')];

      const pinKoord = (el) => ({ cx: parseFloat(el.getAttribute('cx')), cy: parseFloat(el.getAttribute('cy')) });
      const obenPin = pinKoord(document.querySelector('#schaltkasten svg circle[data-bauteil="Reihenklemme_L_SK1"]'));
      const untenPin = pinKoord(document.querySelectorAll('#schaltkasten svg circle[data-bauteil="Reihenklemme_N_SK1"]')[1]);
      const rkPins = [obenPin, untenPin];

      // Reihenklemmen-Außenringe über ihre Position an den angeklickten
      // Reihenklemmen identifizieren (nicht über einen Radius-Filter).
      const rkRinge = dunkelRinge.filter((c) => {
        const cx = parseFloat(c.getAttribute('cx'));
        const cy = parseFloat(c.getAttribute('cy'));
        return rkPins.some((p) => Math.abs(p.cx - cx) < 0.5 && Math.abs(p.cy - cy) < 0.5);
      });
      const ringBreiten = rkRinge.map((c) => 2 * (parseFloat(c.getAttribute('r')) + parseFloat(c.getAttribute('stroke-width')) / 2));
      const schaftBreiten = schaefteAussen.map((p) => p.getBBox().width + parseFloat(p.getAttribute('stroke-width')));

      const schaftBoxen = schaefte.map((p) => p.getBBox());
      const alleOverlays = [...weissKreise, ...dunkelRinge, ...schaefte, ...schaefteAussen];
      window.__sim2p0Overlays = alleOverlays;
      const allePointerNone = alleOverlays.every((el) => el.style.pointerEvents === 'none');
      return {
        weiss: weissKreise.length,
        dunkel: dunkelRinge.length,
        rkRinge: rkRinge.length,
        schaefte: schaefte.length,
        schaefteAussen: schaefteAussen.length,
        ringBreiten,
        schaftBreiten,
        obenNachOben: schaftBoxen[0] ? schaftBoxen[0].y + schaftBoxen[0].height <= obenPin.cy : false,
        untenNachUnten: schaftBoxen[1] ? schaftBoxen[1].y >= untenPin.cy : false,
        allePointerNone
      };
    });

    if (info.weiss !== 3 || info.dunkel !== 3 || info.rkRinge !== 2 || info.schaefte !== 2 || info.schaefteAussen !== 2) {
      throw new Error(`erwarte 3 Kernkreise, 3 Außenringe (davon 2 an Reihenklemmen) und 2x2 Schaft-Pfade, gefunden: ${JSON.stringify(info)}`);
    }
    for (const breite of [...info.ringBreiten, ...info.schaftBreiten]) {
      if (breite > 12) {
        throw new Error(`Reihenklemmen-Messspitze überschreitet 12 px Breite (${breite} px): ${JSON.stringify(info)}`);
      }
    }
    if (!info.obenNachOben || !info.untenNachUnten) {
      throw new Error(`Schäfte zeigen nicht in den freien Raum ober-/unterhalb: ${JSON.stringify(info)}`);
    }
    if (!info.allePointerNone) {
      throw new Error('alle Messspitzen-Overlays müssen pointer-events:none tragen');
    }

    // Ausschalten muss ALLE zuvor angelegten Overlay-Elemente restlos entfernen
    // (ohne andere/künftige Dekorations-Pfade im Schaltkasten mitzuzählen).
    await klick(page, 'ON/OFF');
    const reste = await page.evaluate(() => ({
      verbunden: (window.__sim2p0Overlays ?? []).filter((el) => el.isConnected).length,
      weiss: document.querySelectorAll('#schaltkasten svg circle[stroke="#ffffff"]').length
    }));
    if (reste.verbunden !== 0 || reste.weiss !== 0) {
      throw new Error(`erwarte 0 verbleibende Messspitzen-Overlays nach OFF, gefunden: ${JSON.stringify(reste)}`);
    }
    await page.close();
  });

  // sim-04u: Info-Popups mit Ader-Farbpunkten (inkl. grün-gelb), mehreren Adern
  // sauber untereinander und automatischer Rand-Korrektur im Viewport.
  await pruefe('Info-Popup (sim-04u): Ader-Farbpunkte, mehrere Adern untereinander, gn-ge-Streifen und Rand-Korrektur auf Handy', async () => {
    const page = await seiteMitTestcase('testcase_01');

    // 1) Mehrfachader am RCD1-Ausgang: zwei Zeilen untereinander mit Farbpunkten
    const rcdAusgang = page.locator('#schaltkasten svg circle[data-bauteil="RCD1"][data-netz-weitere]').first();
    await rcdAusgang.scrollIntoViewIfNeeded();
    await rcdAusgang.click();
    const mehrfach = await page.evaluate(() => {
      const zeilen = [...document.querySelectorAll('.popup .popup-zeile')];
      const punkte = [...document.querySelectorAll('.popup .popup-punkt')];
      return {
        zeilenAnzahl: zeilen.length,
        punkteAnzahl: punkte.length,
        untereinander: zeilen.length === 2 && zeilen[1].getBoundingClientRect().top > zeilen[0].getBoundingClientRect().top,
        text: document.querySelector('.popup').textContent
      };
    });
    if (mehrfach.zeilenAnzahl !== 2 || mehrfach.punkteAnzahl !== 2 || !mehrfach.untereinander) {
      throw new Error(`erwarte 2 Ader-Zeilen untereinander mit Farbpunkten, gefunden: ${JSON.stringify(mehrfach)}`);
    }
    if (!mehrfach.text.includes('2.5 mm²') || !mehrfach.text.includes('1.5 mm²')) {
      throw new Error(`erwarte beide Querschnitte im Mehrfach-Popup, gefunden: "${mehrfach.text}"`);
    }

    // 2) PE-Ader (gn-ge): gestreifter Farbpunkt
    const peKlemme = page.locator('#schaltkasten svg circle[data-bauteil="PE-Klemme"]').first();
    await peKlemme.scrollIntoViewIfNeeded();
    await peKlemme.click();
    const hatGngePunkt = await page.evaluate(() => !!document.querySelector('.popup .popup-punkt.popup-punkt-gnge'));
    if (!hatGngePunkt) {
      throw new Error('erwarte grün-gelben Farbpunkt (.popup-punkt-gnge) bei PE-Ader');
    }
    await page.close();

    // 3) Handy-Viewport 360px: Klick ganz links + Klick nahe oberem Rand bleiben voll im Viewport
    const mobile = await browser.newPage({ viewport: { width: 360, height: 640 } });
    await mobile.goto(`http://localhost:${port}/index.html?anlage=tests/visuell/testcase_01/anlage.json`);
    await mobile.waitForSelector('#schaltkasten svg');

    const rkLinks = mobile.locator('#schaltkasten svg circle[data-bauteil="Reihenklemme_L_SK1"]').first();
    await rkLinks.scrollIntoViewIfNeeded();
    await rkLinks.click();
    const randLinks = await mobile.evaluate(() => {
      const r = document.querySelector('.popup').getBoundingClientRect();
      return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, vw: window.innerWidth, vh: window.innerHeight };
    });
    if (randLinks.left < 8 || randLinks.right > randLinks.vw - 8 || randLinks.top < 8 || randLinks.bottom > randLinks.vh - 8) {
      throw new Error(`Popup auf 360px-Handy am linken Rand abgeschnitten: ${JSON.stringify(randLinks)}`);
    }

    // Ganz an den oberen Viewport-Rand scrollen, sodass oberhalb kein Platz ist -> Popup klappt nach unten
    await mobile.evaluate(() => {
      const el = document.querySelector('#schaltkasten svg circle[data-bauteil="Reihenklemme_L_SK1"]');
      const rect = el.getBoundingClientRect();
      window.scrollBy(0, rect.top - 10);
    });
    const obenKoord = await mobile.evaluate(() => {
      const b = document.querySelector('#schaltkasten svg circle[data-bauteil="Reihenklemme_L_SK1"]').getBoundingClientRect();
      return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
    });
    await mobile.mouse.click(obenKoord.x, obenKoord.y);
    const randOben = await mobile.evaluate(() => {
      const r = document.querySelector('.popup').getBoundingClientRect();
      return { top: r.top, bottom: r.bottom, vh: window.innerHeight };
    });
    if (randOben.top < obenKoord.y || randOben.bottom > randOben.vh - 8) {
      throw new Error(`Popup nahe oberem Rand hätte nach unten klappen müssen: ${JSON.stringify({ obenKoord, randOben })}`);
    }

    // 4) Handy-Pinch-Zoom: 2x (180x320) und 3x (120x213, schmaler als die
    // natürliche einzeilige Popup-Breite) bleiben voll innerhalb von
    // window.visualViewport (Reproduktion Codex-P3).
    const cdp = await mobile.context().newCDPSession(mobile);
    for (const faktor of [2, 3]) {
      await cdp.send('Emulation.setPageScaleFactor', { pageScaleFactor: faktor });
      const zoomPruefung = await mobile.evaluate(async () => {
        const { Popup } = await import('./view/popup.js');
        const vv = window.visualViewport;
        const klickX = vv.offsetLeft + vv.width - 10;
        const klickY = vv.offsetTop + 12;
        Popup.zeige({ querschnitt: '2.5 mm²', farbe: 'schwarz', kabeltyp: 'H07V-K' }, klickX, klickY);
        const r = document.querySelector('.popup').getBoundingClientRect();
        return {
          left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width,
          vvLeft: vv.offsetLeft, vvTop: vv.offsetTop, vvWidth: vv.width,
          vvRight: vv.offsetLeft + vv.width, vvBottom: vv.offsetTop + vv.height, scale: vv.scale
        };
      });
      if (zoomPruefung.scale < faktor - 0.1) {
        throw new Error(`erwarte ${faktor}x Zoom im Test, gefunden scale=${zoomPruefung.scale}`);
      }
      if (zoomPruefung.left < zoomPruefung.vvLeft || zoomPruefung.right > zoomPruefung.vvRight
        || zoomPruefung.top < zoomPruefung.vvTop || zoomPruefung.bottom > zoomPruefung.vvBottom) {
        throw new Error(`Popup ragt bei ${faktor}x Handy-Zoom aus visualViewport heraus: ${JSON.stringify(zoomPruefung)}`);
      }
    }
    await mobile.close();
  });

  // sim-3jr: Anlagenbezeichnung als Schild im Schaltkasten oben links, Raum
  // des Verteilers (Standort) oben links auf der Steckdosen-Fläche, über der
  // ersten Dosenreihe. testcase_05 hat keinen Standort: keine Beschriftung,
  // Steckdosen-Fläche ohne zusätzlichen Streifen.
  await pruefe('Schild mit Anlagenbezeichnung oben links, Standort über den Dosen (sim-3jr)', async () => {
    const lage = async (testcase) => {
      const page = await browser.newPage({ viewport: { width: 1400, height: 1400 } });
      await page.goto(`http://localhost:${port}/index.html?anlage=tests/visuell/${testcase}/anlage.json`);
      await page.waitForSelector('#steckdosen svg');
      const ergebnis = await page.evaluate(() => {
        const box = (el) => el?.getBoundingClientRect();
        const schild = document.querySelector('#schaltkasten [data-anlagen-schild]');
        const kasten = box(document.querySelector('#schaltkasten svg'));
        const reihenklemme = box(document.querySelector('#schaltkasten circle[data-bauteil^="Reihenklemme_"]'));
        const raum = document.querySelector('#steckdosen [data-standort]');
        const dosen = [...document.querySelectorAll('#steckdosen [data-endstelle]')].map(box);
        return {
          schild: schild?.getAttribute('data-anlagen-schild') ?? null,
          schildOk: !!schild && box(schild).left - kasten.left < 40 && box(schild).bottom < reihenklemme.top,
          raum: raum?.textContent ?? null,
          raumUeberDosen: !!raum && dosen.every((d) => box(raum).bottom <= d.top),
          hoehe: box(document.querySelector('#steckdosen svg')).height
        };
      });
      await page.close();
      return ergebnis;
    };
    const tc11 = await lage('testcase_11');
    const tc05 = await lage('testcase_05');
    if (tc11.schild !== 'UV T11' || !tc11.schildOk) throw new Error(`testcase_11 Schild: ${JSON.stringify(tc11)}`);
    if (tc11.raum !== 'Werkstatt' || !tc11.raumUeberDosen) throw new Error(`testcase_11 Standort: ${JSON.stringify(tc11)}`);
    if (tc05.schild !== 'UV T05' || !tc05.schildOk) throw new Error(`testcase_05 Schild: ${JSON.stringify(tc05)}`);
    if (tc05.raum !== null) throw new Error(`testcase_05 ohne Standort, gefunden "${tc05.raum}"`);
  });

  // sim-frs.3: Popup zeigt Kabelart je Ader (Hauptader + weitere) und lässt sie
  // sauber weg, wenn sie fehlt; Wago-Klemmen an Anschlussdosen zeigen die
  // tatsächliche Aderfarbe aus anlage.json (z.B. L2 = braun bei Lichtauslass).
  await pruefe('Popup zeigt Kabelart je Ader und Wago-Klemmen zeigen tatsächliche Aderfarbe (sim-frs.3)', async () => {
    const page = await seiteMitTestcase('testcase_08');

    // 1) Wago-Farbpunkte: SK2 (0-1) ist Lichtauslass auf L2=braun, SK1 (1-0) auf L1=schwarz.
    const wagoFarben = await page.evaluate(() => {
      const farbenVon = (pos) => {
        const g = document.querySelector(`#steckdosen g[data-endstelle="${pos}"]`);
        return [...g.querySelectorAll('circle')]
          .map((c) => c.getAttribute('fill'))
          .filter((f) => f && f !== '#666666' && f !== 'none' && f !== 'url(#dose-tiefe)');
      };
      return { sk2: farbenVon('0-1'), sk1: farbenVon('1-0') };
    });
    if (JSON.stringify(wagoFarben.sk2) !== JSON.stringify(['#2563eb', '#8b4513', 'url(#wago-gnge)'])) {
      throw new Error(`SK2 (L2=braun) Wago-Farben erwartet [#2563eb,#8b4513,url(#wago-gnge)], gefunden ${JSON.stringify(wagoFarben.sk2)}`);
    }
    if (JSON.stringify(wagoFarben.sk1) !== JSON.stringify(['#2563eb', '#111111', 'url(#wago-gnge)'])) {
      throw new Error(`SK1 (L1=schwarz) Wago-Farben erwartet [#2563eb,#111111,url(#wago-gnge)], gefunden ${JSON.stringify(wagoFarben.sk1)}`);
    }

    // 2) Einzelader im Schaltkasten (H07V-K)
    const schraubeH07 = page.locator('#schaltkasten circle[data-netz="N6"]').first();
    await schraubeH07.scrollIntoViewIfNeeded();
    await klickeMitte(page, schraubeH07);
    const textH07 = await page.evaluate(() => document.querySelector('.popup')?.textContent ?? '');
    if (textH07 !== '10 mm² · schwarz · H07V-K') {
      throw new Error(`erwarte "10 mm² · schwarz · H07V-K", gefunden "${textH07}"`);
    }

    // 3) Endstelle (NYM-J) an SK2 Lichtauslass L2
    const klemmeSk2 = page.locator('#steckdosen g[data-endstelle="0-1"] circle[data-netz="N30"]');
    await klemmeSk2.scrollIntoViewIfNeeded();
    await klickeMitte(page, klemmeSk2);
    const textNym = await page.evaluate(() => document.querySelector('.popup')?.textContent ?? '');
    if (textNym !== '1.5 mm² · braun · NYM-J') {
      throw new Error(`erwarte "1.5 mm² · braun · NYM-J", gefunden "${textNym}"`);
    }

    // 4) Geteilte Schraube mit `weitere` zeigt Kabelart in jeder Zeile
    const geteilte = page.locator('#schaltkasten circle[data-netz="N19"][data-netz-weitere="N20"]').first();
    await geteilte.scrollIntoViewIfNeeded();
    await klickeMitte(page, geteilte);
    const zeilen = await page.evaluate(() => [...document.querySelectorAll('.popup .popup-zeile')].map((z) => z.textContent));
    if (JSON.stringify(zeilen) !== JSON.stringify(['1.5 mm² · braun · H07V-K', '1.5 mm² · braun · H07V-K'])) {
      throw new Error(`erwarte zwei Zeilen mit H07V-K bei geteilter Schraube, gefunden ${JSON.stringify(zeilen)}`);
    }

    // 5) Ohne kabeltyp kein überflüssiger Trennpunkt
    const ohneTyp = await page.evaluate(async () => {
      const { Popup } = await import('./view/popup.js');
      Popup.zeige({ querschnitt: '2.5 mm²', farbe: 'schwarz' }, 100, 100);
      return document.querySelector('.popup')?.textContent ?? '';
    });
    if (ohneTyp !== '2.5 mm² · schwarz') {
      throw new Error(`erwarte "2.5 mm² · schwarz" ohne Kabeltyp, gefunden "${ohneTyp}"`);
    }

    await page.close();
  });

  // sim-2t2: Raum-Schild im Stil von UV Dxx, langes Kennzeichen auf 1 TE passt
  // ins Schild, Legende mit dynamischer Kennzeichen-Spalte und Zeilenumbruch.
  await pruefe('Raum-Schild, langes 1-TE-Kennzeichen und umbrochene Legende (sim-2t2)', async () => {
    const page = await seiteMitTestcase('testcase_12');

    // 1) Standort steckt in einem weißen Schild-Rechteck
    const schildOk = await page.evaluate(() => {
      const text = document.querySelector('#steckdosen [data-standort]');
      const rect = text?.parentElement?.querySelector('rect[fill="#ffffff"]');
      if (!text || !rect) return false;
      const tb = text.getBoundingClientRect();
      const rb = rect.getBoundingClientRect();
      return tb.left >= rb.left && tb.right <= rb.right && tb.top >= rb.top && tb.bottom <= rb.bottom;
    });
    if (!schildOk) throw new Error('erwarte weißes Schild um den Standort-Text in #steckdosen');

    // 2) Langes Kennzeichen auf 1 TE + langer Legendentext mit langem Kennzeichen
    const layout = await page.evaluate(async () => {
      const res = await fetch('tests/visuell/testcase_12/anlage.json');
      const anlage = await res.json();
      const zielSk = anlage.hutschienen.flatMap((h) => h.gruppen).flatMap((g) => g.stromkreise).find((s) => s.ls?.te === 1);
      zielSk.ls.kennzeichen = 'Q1-F101';
      anlage.kennzeichnung.legende = [
        {
          kennzeichen: 'Q1-F101',
          text: 'Sehr langer Stromkreistext für die Werkstatt-Beleuchtung und alle Außensteckdosen am Gebäude'
        },
        { kennzeichen: 'W'.repeat(30), text: 'W'.repeat(90) },
        { kennzeichen: 'F2-1', text: 'Kurztext' }
      ];
      const { SchaltkastenView } = await import('./view/schaltkasten.js');
      const { SteckdosenView } = await import('./view/steckdosen.js');
      const skCont = document.getElementById('schaltkasten');
      const sdCont = document.getElementById('steckdosen');
      const { svg: skSvg } = SchaltkastenView.render(anlage, skCont, () => {}, () => {}, () => {});
      SteckdosenView.render(sdCont, Number(skSvg.getAttribute('width')), anlage, () => {});

      const kzG = document.querySelector('#schaltkasten [data-kennzeichen="Q1-F101"]');
      const kzRect = kzG.querySelector('rect').getBoundingClientRect();
      const kzText = kzG.querySelector('text').getBoundingClientRect();

      const legG = document.querySelector('#steckdosen [data-legende]');
      const legRect = legG.querySelector('rect').getBoundingClientRect();
      const legKz = [...legG.querySelectorAll('[data-legende-kennzeichen]')].map((el) => el.getBoundingClientRect());
      const maxKzRight = Math.max(...legKz.map((b) => b.right));
      const legTexte = [...legG.querySelectorAll('text')]
        .filter((t) => !t.hasAttribute('data-legende-kennzeichen') && t.textContent !== 'Legende');
      return {
        kzPasst: kzText.left >= kzRect.left - 0.5 && kzText.right <= kzRect.right + 0.5,
        zeilenAnzahl: legTexte.length,
        keinUeberlauf: legTexte.every((t) => {
          const b = t.getBoundingClientRect();
          return b.left >= maxKzRight - 0.5 && b.right <= legRect.right + 0.5 && b.bottom <= legRect.bottom + 0.5;
        })
      };
    });
    if (!layout.kzPasst) throw new Error(`langes 1-TE-Kennzeichen ragt über das Schild: ${JSON.stringify(layout)}`);
    if (layout.zeilenAnzahl < 3 || !layout.keinUeberlauf) {
      throw new Error(`Legenden-Umbruch/Spaltenabstand fehlerhaft: ${JSON.stringify(layout)}`);
    }

    await page.close();
  });

  // sim-2ax: Schilder an den Dosen von testcase_12 (Reihe-Spalte -> Text);
  // SK2 Lichtauslass (Standard) und SK3 ("fehlt") ohne Schild. Der Text sitzt
  // im Schild, das Schild in der Zelle seiner Dose.
  await pruefe('Dosen-Schilder mit Stromkreis-Kennzeichen in testcase_12 (sim-2ax)', async () => {
    const page = await seiteMitTestcase('testcase_12');
    const info = await page.evaluate(() => [...document.querySelectorAll('#steckdosen [data-endstelle]')].map((dose) => {
      const schild = dose.querySelector('[data-dosen-schild]');
      if (!schild) return [dose.getAttribute('data-endstelle'), null];
      const r = schild.querySelector('rect').getBoundingClientRect();
      const t = schild.querySelector('text').getBoundingClientRect();
      const textImSchild = t.left >= r.left - 0.5 && t.right <= r.right + 0.5 && t.top >= r.top - 0.5 && t.bottom <= r.bottom + 0.5;
      return [dose.getAttribute('data-endstelle'), schild.getAttribute('data-dosen-schild'), textImSchild];
    }));
    const erwartet = [['0-0', 'F2-1', true], ['0-1', null], ['0-2', null], ['1-0', '-1F3', true], ['2-0', '-1F3', true], ['2-1', 'F2-3', true]];
    if (JSON.stringify(info) !== JSON.stringify(erwartet)) throw new Error(`Schilder: ${JSON.stringify(info)}`);

    // Review Gemini an sim-2ax: auch Drehstromsteckdose, 5-polige
    // Anschlussdose und eine um 90° gedrehte Steckdose halten mindestens 4 px
    // Abstand zum Schild, und das Schild fängt keine Klicks ab.
    const abstaende = await page.evaluate(async () => {
      const anlage = await (await fetch('tests/visuell/testcase_12/anlage.json')).json();
      const p = anlage.steckdosen_platzierung;
      Object.assign(p[0], { endstelle: 'Drehstromsteckdose' });
      Object.assign(p[1], { endstelle: '5-polige Anschlussdose', schild: 'F2-5' });
      Object.assign(p[2], { rotation: 90, schild: 'F2-2' });
      const { SchaltkastenView } = await import('./view/schaltkasten.js');
      const { SteckdosenView } = await import('./view/steckdosen.js');
      const { svg } = SchaltkastenView.render(anlage, document.getElementById('schaltkasten'), () => {}, () => {}, () => {});
      SteckdosenView.render(document.getElementById('steckdosen'), Number(svg.getAttribute('width')), anlage, () => {});
      return [...document.querySelectorAll('#steckdosen [data-endstelle]')].filter((d) => d.querySelector('[data-dosen-schild]')).map((d) => {
        const schild = d.querySelector('[data-dosen-schild]');
        const dose = [...d.children].find((c) => c !== schild).getBoundingClientRect();
        return { endstelle: d.getAttribute('data-endstelle'), abstand: dose.top - schild.querySelector('rect').getBoundingClientRect().bottom, klicks: getComputedStyle(schild).pointerEvents };
      });
    });
    const zuNah = abstaende.filter((a) => a.abstand < 4 || a.klicks !== 'none');
    if (abstaende.length !== 6 || zuNah.length > 0) throw new Error(`Schild zu nah an der Dose oder klickbar: ${JSON.stringify(abstaende)}`);
    await page.close();
  });

  // sim-7dx: Geräte-Kennzeichen auf mehrpoligen Geräten als schmaler Aufkleber
  // links, bei 'fehlt' kein Aufkleber, und Dosen-Schild links über dem Rahmen.
  await pruefe('Kennzeichen-Aufkleber links bündig, fehlendes Kennzeichen ohne Feld (sim-7dx)', async () => {
    const page = await seiteMitTestcase('testcase_12');
    const pruefung = await page.evaluate(async () => {
      const anlage = await (await fetch('tests/visuell/testcase_12/anlage.json')).json();
      anlage.hutschienen[0].gruppen[0].rcd.kennzeichen = 'fehlt';
      const { SchaltkastenView } = await import('./view/schaltkasten.js');
      const { SteckdosenView } = await import('./view/steckdosen.js');
      const { svg } = SchaltkastenView.render(anlage, document.getElementById('schaltkasten'), () => {}, () => {}, () => {});
      SteckdosenView.render(document.getElementById('steckdosen'), Number(svg.getAttribute('width')), anlage, () => {});

      const rcboG = document.querySelector('#schaltkasten [data-kennzeichen="-1F3"]');
      const rcboRectEl = rcboG.querySelector('rect');
      const rcboRect = rcboRectEl.getBoundingClientRect();
      let geraetRectEl = rcboG.previousElementSibling;
      while (geraetRectEl && !(geraetRectEl.tagName === 'rect' && geraetRectEl.getAttribute('height') === '180')) {
        geraetRectEl = geraetRectEl.previousElementSibling;
      }
      const rcboEinzug = Number(rcboRectEl.getAttribute('x')) - Number(geraetRectEl.getAttribute('x'));
      const fehltSchild = document.querySelector('#schaltkasten [data-kennzeichen="fehlt"]');
      const dose = document.querySelector('#steckdosen [data-endstelle="0-0"]');
      const doseSchildRect = dose.querySelector('[data-dosen-schild] rect').getBoundingClientRect();
      const doseBox = [...dose.children].find((c) => !c.hasAttribute('data-dosen-schild')).getBoundingClientRect();
      return {
        rcboBreite: rcboRect.width,
        rcboEinzug,
        fehltVorhanden: !!fehltSchild,
        dosenAbstand: doseBox.top - doseSchildRect.bottom,
        doseLinksBuendig: (doseSchildRect.left - doseBox.left) < (doseBox.right - doseSchildRect.right)
      };
    });
    if (pruefung.rcboBreite >= 50) throw new Error(`RCBO-Aufkleber zu breit: ${pruefung.rcboBreite}`);
    if (pruefung.rcboEinzug !== 5) throw new Error(`RCBO-Aufkleber Einzug erwartet 5, gefunden ${pruefung.rcboEinzug}`);
    if (pruefung.fehltVorhanden) throw new Error('fehlendes Kennzeichen ("fehlt") darf keinen Aufkleber zeichnen');
    if (pruefung.dosenAbstand < 4 || pruefung.dosenAbstand > 8) throw new Error(`Dosen-Abstand unerwartet: ${pruefung.dosenAbstand}`);
    if (!pruefung.doseLinksBuendig) throw new Error('Dosen-Schild nicht links ausgerichtet');
    await page.close();
  });

  await pruefe('IP44-Klappdeckel (Schuko & Drehstrom): zu verdeckt alle Kontakte, offen vollständig sichtbar und ohne Überdeckung (sim-k3j)', async () => {
    const page = await browser.newPage({ viewport: { width: 1200, height: 1000 } });
    await page.route('**/tests/visuell/testcase_12/anlage.json', async (route) => {
      const orig = JSON.parse(fs.readFileSync(path.join(PROJEKT_ROOT, 'tests/visuell/testcase_12/anlage.json'), 'utf8'));
      // Randfall ohne Standort und ohne Schilder, plus zwei direkt übereinanderliegende Dosen (0-0 Schuko, 1-0 CEE)
      delete orig.standort;
      const sk2 = orig.hutschienen.flatMap((h) => h.gruppen).flatMap((g) => g.stromkreise).find((s) => s.bezeichnung === 'SK2');
      if (sk2?.leitung?.adern && sk2.leitung.adern.length === 3) {
        sk2.leitung.adern.push(
          { funktion: 'L1', farbe: 'schwarz', netz: 'Test_L1_SK2' },
          { funktion: 'L3', farbe: 'grau', netz: 'Test_L3_SK2' }
        );
      }
      orig.steckdosen_platzierung = [
        { row: 0, col: 0, sk: 'SK1', rotation: 0, endstelle: 'Steckdose', klappdeckel: true },
        { row: 0, col: 1, sk: 'SK1', rotation: 0, endstelle: 'Steckdose' },
        { row: 0, col: 2, sk: 'SK2', rotation: 90, endstelle: 'Steckdose', klappdeckel: true },
        { row: 1, col: 0, sk: 'SK2', rotation: 0, endstelle: 'Drehstromsteckdose', klappdeckel: true }
      ];
      await route.fulfill({ contentType: 'application/json', body: JSON.stringify(orig) });
    });
    await page.goto(`http://localhost:${port}/index.html?anlage=tests/visuell/testcase_12/anlage.json`);
    await page.waitForSelector('#steckdosen svg [data-klappdeckel]');

    // Dose 0-1 (ohne klappdeckel) darf keinen Klappdeckel haben
    const ohneDeckel = await page.locator('#steckdosen [data-endstelle="0-1"] [data-klappdeckel]').count();
    if (ohneDeckel !== 0) throw new Error(`Dose ohne klappdeckel hat unerwartet ${ohneDeckel} Deckel`);

    const pruefeAlleKontakte = async (endstelle, erwartetTrefferInDeckel) => {
      const ergebnis = await page.evaluate(({ pos, inDeckelErwartet }) => {
        const dose = document.querySelector(`#steckdosen [data-endstelle="${pos}"]`);
        const kontakte = [...dose.querySelectorAll('circle[data-netz], rect[data-netz]')];
        return kontakte.map((k, idx) => {
          const r = k.getBoundingClientRect();
          const el = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
          const inDeckel = !!el?.closest('[data-klappdeckel]');
          const ok = inDeckelErwartet ? (inDeckel && el !== k) : (!inDeckel && el === k);
          return { idx, tag: k.tagName, inDeckel, selbst: el === k, ok };
        });
      }, { pos: endstelle, inDeckelErwartet: erwartetTrefferInDeckel });
      if (ergebnis.length === 0 || ergebnis.some((e) => !e.ok)) {
        throw new Error(`${endstelle}: Kontakt-Trefferprüfung (verdeckt=${erwartetTrefferInDeckel}) fehlgeschlagen: ${JSON.stringify(ergebnis)}`);
      }
    };

    const pruefeDose = async (endstelle, kontaktAnzahl, mitTastatur) => {
      const dose = page.locator(`#steckdosen [data-endstelle="${endstelle}"]`);
      const deckel = dose.locator('[data-klappdeckel]');
      const gefundeneKontakte = await dose.locator('circle[data-netz], rect[data-netz]').count();
      if (gefundeneKontakte !== kontaktAnzahl) {
        throw new Error(`${endstelle}: erwarte ${kontaktAnzahl} Kontakte, gefunden ${gefundeneKontakte}`);
      }

      const zustandInit = await deckel.getAttribute('data-klappdeckel');
      if (zustandInit !== 'zu') throw new Error(`${endstelle}: erwarte Initialzustand "zu", gefunden "${zustandInit}"`);

      // Geschlossen: alle Kontakte (inkl. PE-Rechtecke) vom Deckel verdeckt
      await pruefeAlleKontakte(endstelle, true);

      // Klick auf Deckel klappt auf
      await deckel.click();
      if ((await deckel.getAttribute('data-klappdeckel')) !== 'offen') {
        throw new Error(`${endstelle}: Deckel nach Klick nicht offen`);
      }

      // Geöffneter Deckel liegt vollständig innerhalb des SVG-Rahmens (nicht abgeschnitten)
      const imSvg = await page.evaluate((pos) => {
        const svg = document.querySelector('#steckdosen svg').getBoundingClientRect();
        const d = document.querySelector(`#steckdosen [data-endstelle="${pos}"] [data-klappdeckel]`).getBoundingClientRect();
        return {
          passt: d.left >= svg.left && d.top >= svg.top && d.right <= svg.right && d.bottom <= svg.bottom,
          d: { left: d.left, top: d.top, right: d.right, bottom: d.bottom },
          svg: { left: svg.left, top: svg.top, right: svg.right, bottom: svg.bottom }
        };
      }, endstelle);
      if (!imSvg.passt) {
        throw new Error(`${endstelle}: geöffneter Deckel ragt über SVG-Rand hinaus: ${JSON.stringify(imSvg)}`);
      }

      // Offen: alle Kontakte frei treffbar und Klick öffnet das Ader-Popup
      await pruefeAlleKontakte(endstelle, false);
      await dose.locator('circle[data-netz], rect[data-netz]').first().click();
      const popupSichtbar = await page.evaluate(() => getComputedStyle(document.querySelector('.popup')).display !== 'none');
      if (!popupSichtbar) throw new Error(`${endstelle}: Kontakt bei offenem Deckel nicht klickbar (Popup blieb zu)`);
      await page.mouse.click(5, 5);

      // Erneuter Klick klappt wieder zu
      await deckel.click();
      if ((await deckel.getAttribute('data-klappdeckel')) !== 'zu') {
        throw new Error(`${endstelle}: Deckel nach erneutem Klick nicht wieder zu`);
      }
      await pruefeAlleKontakte(endstelle, true);

      if (mitTastatur) {
        await deckel.focus();
        await page.keyboard.press('Enter');
        if ((await deckel.getAttribute('data-klappdeckel')) !== 'offen') {
          throw new Error(`${endstelle}: Deckel nach Enter nicht offen`);
        }
        await page.keyboard.press(' ');
        if ((await deckel.getAttribute('data-klappdeckel')) !== 'zu') {
          throw new Error(`${endstelle}: Deckel nach Space nicht wieder zu`);
        }
      }
    };

    await pruefeDose('0-0', 4, true);
    await pruefeDose('0-2', 4, false);
    await pruefeDose('1-0', 5, true);

    // Direkt übereinanderliegende Dosen (0-0 Schuko IP44 oben, 1-0 CEE IP44 unten):
    // beide geöffnet -> unterer CEE-Deckel darf keine Kontakte der oberen Schuko-Dose verdecken.
    await page.locator('#steckdosen [data-endstelle="0-0"] [data-klappdeckel]').click();
    await page.locator('#steckdosen [data-endstelle="1-0"] [data-klappdeckel]').click();
    await pruefeAlleKontakte('0-0', false);
    await pruefeAlleKontakte('1-0', false);

    // sim-oqs: Messspitzen setzen, ZI per TEST messen, dann Deckel zuklappen ->
    // alle Messspitzen und die alte Messwert-Anzeige müssen entfernt sein.
    await klick(page, 'ON/OFF');
    await drehknopfKlick(page); // RLOW -> RISO
    await drehknopfKlick(page); // RISO -> ZI
    const kontakte00 = page.locator('#steckdosen [data-endstelle="0-0"] circle[data-netz]');
    await kontakte00.nth(0).click({ force: true });
    await kontakte00.nth(1).click({ force: true });
    const overlaysVorher = await page.locator('#steckdosen circle[stroke="#ffffff"]').count();
    if (overlaysVorher !== 2) throw new Error(`erwarte 2 Messspitzen-Overlays vor Zuklappen, gefunden ${overlaysVorher}`);
    await klick(page, 'TEST');
    const texteVorher = await displayTexte(page);
    if (!texteVorher.some((t) => /^Z:\d+,\d+Ω$/.test(t))) {
      throw new Error(`erwarte gemessenen Z-Wert vor Zuklappen, gefunden: [${texteVorher.join(', ')}]`);
    }
    await page.locator('#steckdosen [data-endstelle="0-0"] [data-klappdeckel]').click();
    if ((await page.locator('#steckdosen [data-endstelle="0-0"] [data-klappdeckel]').getAttribute('data-klappdeckel')) !== 'zu') {
      throw new Error('Deckel 0-0 nach Klick nicht zu');
    }
    const overlaysNachher = await page.locator('#steckdosen circle[stroke="#ffffff"]').count();
    if (overlaysNachher !== 0) throw new Error(`erwarte 0 Messspitzen-Overlays nach Zuklappen, gefunden ${overlaysNachher}`);
    erwarte(await displayTexte(page), 'Z:---Ω', 'ZI-Messwert nach Zuklappen zurückgesetzt');

    await page.close();
  });

  // sim-dq0 / sim-h7p: 5-poliger Kabelabzweigkasten (Hensel-Stil) mit
  // waagerechter Klemmleiste (5 senkrechte Klemmen L1/L2/L3/N/PE nebeneinander),
  // ohne orangene WAGO-Hebel, 5 klickbare Kontakte.
  await pruefe('5-poliger Kabelabzweigkasten: 5 senkrechte Klemmen nebeneinander ohne Orange (sim-dq0, sim-h7p)', async () => {
    const page = await seiteMitTestcase('testcase_06');
    const info = await page.evaluate(async () => {
      const anlage = await (await fetch('tests/visuell/testcase_06/anlage.json')).json();
      anlage.steckdosen_platzierung[0].endstelle = '5-poliger Kabelabzweigkasten';
      const { SchaltkastenView } = await import('./view/schaltkasten.js');
      const { SteckdosenView } = await import('./view/steckdosen.js');
      const { svg } = SchaltkastenView.render(anlage, document.getElementById('schaltkasten'), () => {}, () => {}, () => {});
      SteckdosenView.render(document.getElementById('steckdosen'), Number(svg.getAttribute('width')), anlage, () => {});
      const kasten = document.querySelector('#steckdosen [data-endstelle="0-0"]');
      const kontakte = [...kasten.querySelectorAll('circle[data-netz]')].map((c) => {
        const r = c.getBoundingClientRect();
        return { netz: c.getAttribute('data-netz'), x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) };
      });
      const sk1 = anlage.hutschienen.flatMap((h) => h.gruppen).flatMap((g) => g.stromkreise).find((s) => s.bezeichnung === 'SK1');
      const sollNetze = ['L1', 'L2', 'L3', 'N', 'PE'].map((f) => sk1.leitung.adern.find((a) => a.funktion === f)?.netz);
      const orange = [...kasten.querySelectorAll('*')].filter((el) => {
        const fill = (el.getAttribute('fill') || '').toLowerCase();
        return fill === '#ff7f2a' || getComputedStyle(el).fill === 'rgb(255, 127, 42)';
      });
      return { kontakte, sollNetze, orangeAnzahl: orange.length };
    });
    if (info.orangeAnzahl !== 0) throw new Error(`Unerwartete orangene WAGO-Elemente: ${info.orangeAnzahl}`);
    if (info.kontakte.length !== 5) throw new Error(`Erwarte 5 Kontakte, gefunden ${info.kontakte.length}`);
    const istNetze = info.kontakte.map((k) => k.netz);
    if (JSON.stringify(istNetze) !== JSON.stringify(info.sollNetze)) {
      throw new Error(`Netz-IDs in falscher Reihenfolge: ${JSON.stringify(istNetze)} !== ${JSON.stringify(info.sollNetze)}`);
    }
    const gleicheZeile = info.kontakte.every((k) => Math.abs(k.y - info.kontakte[0].y) <= 1);
    const nebeneinander = info.kontakte.every((k, i) => i === 0 || k.x > info.kontakte[i - 1].x + 15);
    if (!gleicheZeile || !nebeneinander) throw new Error(`Kontakte nicht nebeneinander angeordnet: ${JSON.stringify(info.kontakte)}`);
    await page.close();
  });

  // Review Codex an sim-h7p: Treffbarkeit der 5 benachbarten Messpunkte am
  // Kabelabzweigkasten auch auf dem Handy-Viewport (390 px) in demo_24 und demo_14.
  await pruefe('5-poliger Kabelabzweigkasten: Handy-Touch-Probe in demo_24 und demo_14 (sim-h7p)', async () => {
    for (const [pfad, sk] of [['demos/demo_24/anlage.json', 'SK6'], ['demos/demo_14/anlage.json', 'SK2']]) {
      const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
      await page.goto(`http://localhost:${port}/index.html?anlage=${pfad}`);
      await page.waitForSelector('#steckdosen svg [data-endstelle]');
      const pos = await page.evaluate(async ({ anlagePfad, zielSk }) => {
        const anlage = await (await fetch(anlagePfad)).json();
        const platz = anlage.steckdosen_platzierung.find((p) => p.sk === zielSk);
        const kasten = document.querySelector(`#steckdosen [data-endstelle="${platz.row}-${platz.col}"]`);
        return [...kasten.querySelectorAll('circle[data-netz]')].map((c) => {
          const r = c.getBoundingClientRect();
          return { netz: c.getAttribute('data-netz'), x: r.left + r.width / 2, y: r.top + r.height / 2 };
        });
      }, { anlagePfad: pfad, zielSk: sk });
      if (pos.length !== 5) throw new Error(`${pfad} ${sk}: erwarte 5 Kontakte, gefunden ${pos.length}`);
      for (let i = 0; i < pos.length; i++) {
        await page.mouse.click(pos[i].x, pos[i].y);
        const sichtbar = await page.evaluate(() => getComputedStyle(document.querySelector('.popup')).display !== 'none');
        if (!sichtbar) throw new Error(`${pfad} ${sk}: Kontakt ${pos[i].netz} am Handy nicht klickbar`);
        await page.mouse.click(5, 5);
        if (i > 0) {
          const mitteTreffer = await page.evaluate(({ x, y }) => !!document.elementFromPoint(x, y)?.closest('circle[data-netz]'), {
            x: (pos[i - 1].x + pos[i].x) / 2, y: pos[i].y
          });
          if (mitteTreffer) throw new Error(`${pfad} ${sk}: Mitte zwischen Kontakt ${i - 1} und ${i} trifft einen Kontakt`);
        }
      }
      await page.close();
    }
  });

  await browser.close();
  server.close();
  process.exit(alleBestanden ? 0 : 1);
}

main();
