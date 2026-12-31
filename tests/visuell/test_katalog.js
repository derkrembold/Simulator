// Tests für den Anlagen-Katalog (anlagen/katalog.json) und die Einstiegsseite
// (index.html ohne ?anlage=, siehe controller/app.js zeigeEinstieg()).
// Aufruf: node tests/visuell/test_katalog.js

const http = require('http');
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');

const PROJEKT_ROOT = path.resolve(__dirname, '..', '..');
const KATALOG_PFAD = path.join(PROJEKT_ROOT, 'anlagen', 'katalog.json');
const MIME_TYPEN = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.json': 'application/json',
  '.svg': 'image/svg+xml'
};

const GEBAEUDE_TYPEN = ['efh', 'zfh', 'gewerbe'];
const VERTEILER_ARTEN = ['uv', 'hv'];
const ANLAGEN_ARTEN = ['testcase', 'demo'];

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

function erwarte(bedingung, meldung) {
  if (!bedingung) throw new Error(meldung);
}

// Alle Anlagen-Dateien im Projekt, relativ zum Projektordner: Demos,
// Testcases und die handgepflegten Dateien unter anlagen/ (ohne den Katalog).
function alleAnlagenDateien() {
  const dateien = [];
  for (const [ordner, praefix] of [['demos', 'demo_'], [path.join('tests', 'visuell'), 'testcase_']]) {
    for (const name of fs.readdirSync(path.join(PROJEKT_ROOT, ordner))) {
      const datei = path.join(ordner, name, 'anlage.json');
      if (name.startsWith(praefix) && fs.existsSync(path.join(PROJEKT_ROOT, datei))) {
        dateien.push(datei.split(path.sep).join('/'));
      }
    }
  }
  for (const name of fs.readdirSync(path.join(PROJEKT_ROOT, 'anlagen'))) {
    if (name.endsWith('.json') && name !== 'katalog.json') dateien.push(`anlagen/${name}`);
  }
  return dateien;
}

function katalogAnlagen(katalog) {
  return katalog.gebaeude.flatMap((g) => g.verteiler.flatMap((v) => v.anlagen));
}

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

// Scrollt das Element ins Bild und wartet, bis das scroll-Ereignis zugestellt
// ist. Scrollt erst click() selbst, kommt das Ereignis nach dem Klick an und
// schließt das gerade geöffnete Popover wieder (view/einstieg.js).
async function scrolleInsBild(locator) {
  await locator.evaluate(async (el) => {
    el.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' });
    await new Promise((fertig) => requestAnimationFrame(() => requestAnimationFrame(fertig)));
  });
}

async function main() {
  const katalog = JSON.parse(fs.readFileSync(KATALOG_PFAD, 'utf8'));

  await pruefe('Katalog: Gebäude mit eindeutiger id, bekanntem typ und etagen', () => {
    erwarte(Array.isArray(katalog.gebaeude) && katalog.gebaeude.length > 0, 'keine Gebäude');
    const ids = new Set();
    for (const g of katalog.gebaeude) {
      erwarte(g.id && !ids.has(g.id), `Gebäude-id fehlt oder doppelt: ${g.id}`);
      ids.add(g.id);
      erwarte(typeof g.name === 'string' && g.name, `${g.id}: name fehlt`);
      erwarte(GEBAEUDE_TYPEN.includes(g.typ), `${g.id}: unbekannter typ ${g.typ}`);
      erwarte(Array.isArray(g.etagen) && g.etagen.length > 0, `${g.id}: etagen fehlen`);
      erwarte(g.etagen.every((e) => Number.isInteger(e) && e >= -1 && e <= 2), `${g.id}: etagen nur von -1 (Keller) bis 2`);
    }
  });

  await pruefe('Katalog: Verteiler mit eindeutiger id, art uv/hv, etage des Gebäudes und label', () => {
    const ids = new Set();
    for (const g of katalog.gebaeude) {
      erwarte(Array.isArray(g.verteiler) && g.verteiler.length > 0, `${g.id}: keine Verteiler`);
      for (const v of g.verteiler) {
        erwarte(v.id && !ids.has(v.id), `Verteiler-id fehlt oder doppelt: ${v.id}`);
        ids.add(v.id);
        erwarte(VERTEILER_ARTEN.includes(v.art), `${v.id}: unbekannte art ${v.art}`);
        erwarte(g.etagen.includes(v.etage), `${v.id}: etage ${v.etage} gibt es in ${g.id} nicht`);
        erwarte(typeof v.label === 'string' && v.label, `${v.id}: label fehlt`);
        erwarte(v.label.length <= 12, `${v.id}: label zu lang (${v.label})`);
        erwarte(Array.isArray(v.anlagen) && v.anlagen.length === 1, `${v.id}: genau eine Anlage erwartet`);
      }
    }
  });

  await pruefe('Katalog: jede Anlage hat titel, passende art und eine ladbare anlage.json', () => {
    for (const a of katalogAnlagen(katalog)) {
      erwarte(typeof a.titel === 'string' && a.titel, `${a.pfad}: titel fehlt`);
      erwarte(ANLAGEN_ARTEN.includes(a.art), `${a.pfad}: unbekannte art ${a.art}`);
      const erwarteteArt = a.pfad.startsWith('demos/') ? 'demo' : 'testcase';
      erwarte(a.art === erwarteteArt, `${a.pfad}: art ${a.art}, erwartet ${erwarteteArt}`);
      const datei = path.join(PROJEKT_ROOT, a.pfad);
      erwarte(fs.existsSync(datei), `${a.pfad} existiert nicht`);
      const anlage = JSON.parse(fs.readFileSync(datei, 'utf8'));
      erwarte(Array.isArray(anlage.hutschienen), `${a.pfad}: keine hutschienen, keine Anlage`);
    }
  });

  await pruefe('Katalog: jede Anlage im Projekt ist genau einmal einsortiert oder ausgenommen', () => {
    const einsortiert = katalogAnlagen(katalog).map((a) => a.pfad);
    const ausgenommen = katalog.ausgenommen ?? [];
    const alle = [...einsortiert, ...ausgenommen];
    const doppelt = alle.filter((p, i) => alle.indexOf(p) !== i);
    erwarte(doppelt.length === 0, `mehrfach eingetragen: ${doppelt.join(', ')}`);
    const vorhanden = alleAnlagenDateien();
    const fehlend = vorhanden.filter((p) => !alle.includes(p));
    erwarte(fehlend.length === 0, `weder einsortiert noch ausgenommen: ${fehlend.join(', ')}`);
    const unbekannt = ausgenommen.filter((p) => !vorhanden.includes(p));
    erwarte(unbekannt.length === 0, `ausgenommen, aber nicht vorhanden: ${unbekannt.join(', ')}`);
  });

  await pruefe('Katalog: anlagen/beispiel_eg.json ist ausgenommen', () => {
    erwarte(katalog.ausgenommen.includes('anlagen/beispiel_eg.json'), 'beispiel_eg.json fehlt in ausgenommen');
  });

  const server = await starteServer();
  const port = server.address().port;
  const browser = await chromium.launch();

  await pruefe('Einstieg: index.html ohne ?anlage= zeigt die Einstiegsseite statt der Simulation', async () => {
    const page = await browser.newPage();
    const fehler = [];
    page.on('pageerror', (err) => fehler.push(err.message));
    await page.goto(`http://localhost:${port}/index.html`);
    await page.waitForSelector('#einstieg .haus-svg');
    erwarte(await page.locator('#spalte').isHidden(), '#spalte ist sichtbar');
    erwarte(await page.locator('#schaltkasten svg').count() === 0, 'Schaltkasten wurde gerendert');
    erwarte(await page.locator('#einstieg .haus-anlagen').count() === 0, 'alte Haus-Anlagenliste noch vorhanden');
    const optionen = await page.locator('#einstieg [data-schnellzugriff] option[data-anlage]').count();
    erwarte(optionen === katalogAnlagen(katalog).length, `${optionen} Schnellzugriff-Einträge, erwartet ${katalogAnlagen(katalog).length}`);
    erwarte(fehler.length === 0, `Fehler auf der Seite: ${fehler.join('; ')}`);
    await page.close();
  });

  for (const [fall, antwort] of [
    ['HTTP 404', { status: 404, contentType: 'text/html', body: '<html>nicht gefunden</html>' }],
    ['ungültiges JSON', { status: 200, contentType: 'application/json', body: '{ kaputt' }]
  ]) {
    await pruefe(`Einstieg: Katalog nicht ladbar (${fall}) zeigt Meldung, Erneut versuchen lädt nach`, async () => {
      const page = await browser.newPage();
      const fehler = [];
      page.on('pageerror', (err) => fehler.push(err.message));
      await page.route('**/anlagen/katalog.json', (route) => route.fulfill(antwort));
      await page.goto(`http://localhost:${port}/index.html`);
      await page.waitForSelector('#einstieg [data-einstieg-fehler]');
      erwarte(await page.locator('#spalte').isHidden(), '#spalte ist sichtbar');
      erwarte(fehler.length === 0, `unbehandelter Fehler: ${fehler.join('; ')}`);
      await page.unroute('**/anlagen/katalog.json');
      await page.locator('#einstieg [data-einstieg-nochmal]').click();
      await page.waitForSelector('#einstieg .haus-karte');
      erwarte(await page.locator('#einstieg [data-einstieg-fehler]').count() === 0, 'Meldung bleibt stehen');
      await page.close();
    });
  }

  await pruefe('Einstieg: Direkter Klick auf Verteiler startet die Simulation per ?anlage=', async () => {
    const page = await browser.newPage();
    await page.goto(`http://localhost:${port}/index.html`);
    const pfad = 'demos/demo_17/anlage.json';
    await page.locator('#einstieg [data-verteiler="fachwerk-zwerchhaus-eg"]').click();
    await page.waitForSelector('#schaltkasten svg');
    erwarte(new URL(page.url()).searchParams.get('anlage') === pfad, `URL ${page.url()}`);
    erwarte(await page.locator('#einstieg').isHidden(), '#einstieg ist sichtbar');
    await page.close();
  });

  await pruefe('Einstieg: ?anlage=anlagen/beispiel_eg.json lädt weiter die Beispiel-Anlage', async () => {
    const page = await browser.newPage();
    await page.goto(`http://localhost:${port}/index.html?anlage=anlagen/beispiel_eg.json`);
    await page.waitForSelector('#schaltkasten svg');
    erwarte(await page.locator('#einstieg').isHidden(), '#einstieg ist sichtbar');
    erwarte(await page.locator('#zurueck-link').isVisible(), '#zurueck-link fehlt');
    await page.locator('#zurueck-link').click();
    await page.waitForSelector('#einstieg .haus-karte');
    erwarte(await page.locator('#spalte').isHidden(), '#spalte nach Zurück-Klick sichtbar');
    await page.close();
  });

  await pruefe('Einstieg: Straßenansicht, kompakter Hover-Tooltip und Tastatur-Start', async () => {
    const page = await browser.newPage();
    await page.goto(`http://localhost:${port}/index.html`);
    await page.waitForSelector('#einstieg .haus-svg');
    const haeuser = await page.locator('#einstieg .haus-karte').count();
    erwarte(haeuser === katalog.gebaeude.length, `${haeuser} Häuser, erwartet ${katalog.gebaeude.length}`);
    const erwarteteVerteiler = katalog.gebaeude.reduce((n, g) => n + g.verteiler.length, 0);
    const verteiler = await page.locator('#einstieg [data-verteiler]').count();
    erwarte(verteiler === erwarteteVerteiler, `${verteiler} Verteiler, erwartet ${erwarteteVerteiler}`);
    erwarte(await page.locator('#einstieg [data-filter]').count() === 0, 'Filter-Buttons noch vorhanden');

    // Hover-Tooltip zeigt nur Gebäude · Verteilerlabel + Hinweis, ohne Anlagentitel/Beschreibung/Art
    await page.locator('#einstieg [data-verteiler="altbau-fachwerk-keller"]').hover();
    const tooltip = page.locator('#einstieg .verteiler-tooltip');
    erwarte(await tooltip.isVisible(), 'Hover-Tooltip fehlt');
    const tooltipText = await tooltip.textContent();
    erwarte(tooltipText && tooltipText.includes('Fachwerkhaus · UV KG'), `Tooltip ohne Gebäude/Verteiler: ${tooltipText}`);
    erwarte(tooltipText && tooltipText.includes('Klicken zum Starten'), `Tooltip ohne Start-Hinweis: ${tooltipText}`);
    erwarte(!tooltipText.includes('Fehlverdrahtung'), `Tooltip enthält noch Anlagentitel: ${tooltipText}`);
    erwarte(await tooltip.locator('.tooltip-info, .tooltip-beschreibung').count() === 0, 'Tooltip enthält noch Detail-Elemente');

    // Tastatur-Start mit Enter auf fokussiertem Verteiler
    await page.locator('#einstieg [data-verteiler="altbau-fachwerk-eg"]').focus();
    await page.keyboard.press('Enter');
    await page.waitForSelector('#schaltkasten svg');
    const egPfad = katalog.gebaeude.flatMap((g) => g.verteiler).find((v) => v.id === 'altbau-fachwerk-eg').anlagen[0].pfad;
    erwarte(new URL(page.url()).searchParams.get('anlage') === egPfad, `URL ${page.url()}, erwartet ${egPfad}`);
    await page.close();
  });

  await pruefe('Einstieg: Touch-Gerät ohne Hover öffnet kompaktes dunkles Popover und schließt bei Resize', async () => {
    const context = await browser.newContext({ hasTouch: true, viewport: { width: 390, height: 844 } });
    const page = await context.newPage();
    await page.goto(`http://localhost:${port}/index.html`);
    const verteiler = page.locator('#einstieg [data-verteiler="fachwerk-zwerchhaus-keller"]');
    await verteiler.waitFor();
    await scrolleInsBild(verteiler);
    await verteiler.click();
    const pop = page.locator('#einstieg [data-verteiler-popover="fachwerk-zwerchhaus-keller"]');
    erwarte(await pop.isVisible(), 'Touch-Popover bei 1 Anlage fehlt');
    const popText = await pop.textContent();
    erwarte(popText && popText.includes('Altbau mit Zwerchhaus · UV KG'), `Popover ohne Gebäude/Verteiler: ${popText}`);
    erwarte(await pop.locator('.anlage-art, .anlage-beschreibung, .anlage-titel').count() === 0, 'Popover enthält noch Detail-Elemente');
    const popBg = await pop.evaluate((el) => getComputedStyle(el).backgroundColor);
    erwarte(popBg === 'rgb(15, 23, 42)', `Popover-Hintergrund nicht dunkel: ${popBg}`);
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.locator('#einstieg [data-verteiler-popover]').waitFor({ state: 'detached' });
    erwarte(await page.locator('#einstieg .verteiler-popover-backdrop').isHidden(), 'Backdrop nach Resize noch sichtbar');
    await scrolleInsBild(verteiler);
    await verteiler.click();
    await page.locator('#einstieg [data-verteiler-popover="fachwerk-zwerchhaus-keller"] a[data-anlage="demos/demo_10/anlage.json"]').click();
    await page.waitForSelector('#schaltkasten svg');
    await context.close();
  });

  await pruefe('Einstieg: UV/HV-Labels über den Kästen und zwei Verteiler nebeneinander auf einer Etage (sim-78p.8)', async () => {
    const page = await browser.newPage();
    await page.goto(`http://localhost:${port}/index.html`);
    await page.waitForSelector('#einstieg .haus-karte');
    const geprueft = await page.evaluate(async () => {
      const { EinstiegView } = await import('./view/einstieg.js');
      const host = document.getElementById('einstieg');
      const miniKatalog = {
        gebaeude: [
          {
            id: 'test-haus',
            name: 'Test-Wohnhaus',
            typ: 'efh',
            stil: 'fachwerk-giebel',
            etagen: [-1, 0, 1],
            verteiler: [
              { id: 'test-hv-kg', art: 'hv', etage: -1, label: 'HV KG', anlagen: [{ pfad: 'demos/demo_10/anlage.json', titel: 'HV', art: 'demo' }] },
              { id: 'test-uv-kg', art: 'uv', etage: -1, label: 'UV KG', anlagen: [{ pfad: 'demos/demo_11/anlage.json', titel: 'UV', art: 'demo' }] }
            ]
          },
          {
            id: 'test-halle',
            name: 'Test-Halle',
            typ: 'gewerbe',
            stil: 'gewerbe-halle',
            etagen: [0],
            verteiler: [
              { id: 'test-hv-eg', art: 'hv', etage: 0, label: 'HV EG', anlagen: [{ pfad: 'demos/demo_16/anlage.json', titel: 'HV', art: 'demo' }] },
              { id: 'test-uv-eg', art: 'uv', etage: 0, label: 'UV EG', anlagen: [{ pfad: 'demos/demo_18/anlage.json', titel: 'UV', art: 'demo' }] }
            ]
          }
        ]
      };
      EinstiegView.render(miniKatalog, host);
      const pruefePaar = (hvId, uvId) => {
        const hv = host.querySelector(`[data-verteiler="${hvId}"]`);
        const uv = host.querySelector(`[data-verteiler="${uvId}"]`);
        const rHv = hv.querySelector('.verteiler-rahmen').getBoundingClientRect();
        const rUv = uv.querySelector('.verteiler-rahmen').getBoundingClientRect();
        const tHv = hv.querySelector('text').getBoundingClientRect();
        const tUv = uv.querySelector('text').getBoundingClientRect();
        const gHv = hv.getBoundingClientRect();
        const gUv = uv.getBoundingClientRect();
        return {
          nebeneinander: rHv.right + 4 < rUv.left,
          labelUeberHv: tHv.bottom <= rHv.top + 1 && Math.abs((tHv.left + tHv.right) / 2 - (rHv.left + rHv.right) / 2) < 2,
          labelUeberUv: tUv.bottom <= rUv.top + 1 && Math.abs((tUv.left + tUv.right) / 2 - (rUv.left + rUv.right) / 2) < 2,
          klickflaechenGetrennt: gHv.right <= gUv.left + 1,
          tHv, rHv
        };
      };
      const kg = pruefePaar('test-hv-kg', 'test-uv-kg');
      const halle = pruefePaar('test-hv-eg', 'test-uv-eg');
      // In der Gewerbehalle darf HV EG (Kasten + Label) kein Fassaden-Element
      // (Tor, Tür, Oberlicht) berühren.
      const halleSvg = host.querySelector('[data-gebaeude="test-halle"] svg');
      const fassadenRechtecke = [...halleSvg.children]
        .filter((el) => el.tagName === 'rect' && Number(el.getAttribute('width')) < 200 && Number(el.getAttribute('width')) > 10)
        .map((el) => el.getBoundingClientRect());
      const hvLinks = Math.min(halle.rHv.left, halle.tHv.left);
      const halleFrei = fassadenRechtecke.every((f) => f.right <= hvLinks - 2 || f.bottom <= halle.tHv.top - 2);
      return { kg, halle, halleFrei };
    });
    erwarte(geprueft.kg.nebeneinander && geprueft.halle.nebeneinander, `HV und UV nicht nebeneinander: ${JSON.stringify(geprueft)}`);
    erwarte(geprueft.kg.labelUeberHv && geprueft.kg.labelUeberUv && geprueft.halle.labelUeberHv && geprueft.halle.labelUeberUv, `Labels nicht zentriert über Kasten: ${JSON.stringify(geprueft)}`);
    erwarte(geprueft.kg.klickflaechenGetrennt && geprueft.halle.klickflaechenGetrennt, `Klickflächen überlappen: ${JSON.stringify(geprueft)}`);
    erwarte(geprueft.halleFrei, `HV EG überlappt Fassadenelement in Gewerbehalle: ${JSON.stringify(geprueft)}`);
    await page.close();
  });

  await pruefe('Einstieg: durchgehende Straße und vorbeifahrendes Auto blockieren keine Klicks (sim-78p.6)', async () => {
    const page = await browser.newPage();
    await page.goto(`http://localhost:${port}/index.html`);
    await page.waitForSelector('#einstieg .strasse-auto');
    const info = await page.evaluate(() => {
      const buehne = document.querySelector('#einstieg .strasse-buehne');
      const band = document.querySelector('#einstieg .strasse-band');
      const auto = document.querySelector('#einstieg .strasse-auto');
      return {
        buehneBreite: buehne.getBoundingClientRect().width,
        bandPe: getComputedStyle(band).pointerEvents,
        autoPe: getComputedStyle(auto).pointerEvents,
        bandVorhanden: band.getBoundingClientRect().height > 50
      };
    });
    erwarte(info.buehneBreite > 2000, `Durchgehende Straße zu schmal: ${info.buehneBreite}`);
    erwarte(info.bandPe === 'none' && info.autoPe === 'none', `Straße/Auto fängt Klicks ab: ${JSON.stringify(info)}`);
    erwarte(info.bandVorhanden, 'Straßenband hat keine Höhe');

    // Review Codex: auch bei schmalem 320-px-Handy bleibt das Auto auf der Straße.
    await page.setViewportSize({ width: 320, height: 640 });
    await page.waitForTimeout(50);
    const handy = await page.evaluate(() => {
      const band = document.querySelector('#einstieg .strasse-band').getBoundingClientRect();
      const auto = document.querySelector('#einstieg .strasse-auto').getBoundingClientRect();
      return { bandH: band.height, autoH: auto.height, passtInStrasse: auto.height <= band.height };
    });
    erwarte(handy.passtInStrasse, `Auto auf 320-px-Handy höher als Straße: ${JSON.stringify(handy)}`);
    await page.close();
  });

  await browser.close();
  server.close();
  if (!alleBestanden) process.exit(1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
