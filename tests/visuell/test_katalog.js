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
        erwarte(Array.isArray(v.anlagen) && v.anlagen.length > 0, `${v.id}: keine Anlagen`);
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

  await pruefe('Einstieg: Popover-Link einer Anlage startet die Simulation per ?anlage=', async () => {
    const page = await browser.newPage();
    await page.goto(`http://localhost:${port}/index.html`);
    await page.locator('#einstieg [data-verteiler="efh-eg"]').click();
    await page.waitForSelector('#einstieg [data-verteiler-popover="efh-eg"]');
    const pfad = 'demos/demo_17/anlage.json';
    await page.locator(`#einstieg [data-verteiler-popover="efh-eg"] a[data-anlage="${pfad}"]`).click();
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

  await pruefe('Einstieg: Straßenansicht, Popover-Wechsel, Hover-Info, Filter und 1-Klick-Start', async () => {
    const page = await browser.newPage();
    await page.goto(`http://localhost:${port}/index.html`);
    await page.waitForSelector('#einstieg .haus-svg');
    const haeuser = await page.locator('#einstieg .haus-karte').count();
    erwarte(haeuser === katalog.gebaeude.length, `${haeuser} Häuser, erwartet ${katalog.gebaeude.length}`);
    const erwarteteVerteiler = katalog.gebaeude.reduce((n, g) => n + g.verteiler.length, 0);
    const verteiler = await page.locator('#einstieg [data-verteiler]').count();
    erwarte(verteiler === erwarteteVerteiler, `${verteiler} Verteiler, erwartet ${erwarteteVerteiler}`);

    // Filter testen
    await page.locator('#einstieg [data-filter="gewerbe"]').click();
    erwarte(await page.locator('#einstieg .haus-karte:not([hidden])').count() === 2, 'Gewerbe-Filter erwartet 2 Häuser');
    await page.locator('#einstieg [data-filter="wohnen"]').click();
    erwarte(await page.locator('#einstieg .haus-karte:not([hidden])').count() === 2, 'Wohnen-Filter erwartet 2 Häuser');
    await page.locator('#einstieg [data-filter="alle"]').click();
    erwarte(await page.locator('#einstieg .haus-karte:not([hidden])').count() === katalog.gebaeude.length, 'Alle-Filter falsch');

    // Popover über Hausgrenzen wechseln und Tastatur-Fokus (Enter -> Escape) prüfen
    await page.locator('#einstieg [data-verteiler="efh-eg"]').click();
    erwarte(await page.locator('#einstieg [data-verteiler-popover="efh-eg"]').isVisible(), 'efh-eg Popover fehlt');
    await page.locator('#einstieg [data-verteiler="zfh-keller"]').click();
    erwarte(await page.locator('#einstieg [data-verteiler-popover="efh-eg"]').count() === 0, 'efh-eg Popover bleibt offen');
    erwarte(await page.locator('#einstieg [data-verteiler-popover="zfh-keller"]').isVisible(), 'zfh-keller Popover fehlt');
    await page.keyboard.press('Escape');
    erwarte(await page.locator('#einstieg [data-verteiler-popover]').count() === 0, 'Popover schließt mit Escape nicht');
    const fokusNachEscape = await page.evaluate(() => document.activeElement?.getAttribute('data-verteiler'));
    erwarte(fokusNachEscape === 'zfh-keller', `Fokus nach Escape auf ${fokusNachEscape}, erwartet zfh-keller`);

    await page.locator('#einstieg [data-verteiler="efh-eg"]').focus();
    await page.keyboard.press('Enter');
    erwarte(await page.locator('#einstieg [data-verteiler-popover="efh-eg"]').isVisible(), 'Enter öffnet Popover nicht');
    const fokusImPopover = await page.evaluate(() => Boolean(document.activeElement?.closest('[data-verteiler-popover="efh-eg"]')));
    erwarte(fokusImPopover, 'Fokus nach Enter nicht im Popover');
    await page.keyboard.press('Escape');

    // Hover-Tooltip + 1-Klick-Start bei Einzelanlage
    await page.locator('#einstieg [data-verteiler="efh-keller"]').hover();
    erwarte(await page.locator('#einstieg .verteiler-tooltip').isVisible(), 'Hover-Tooltip fehlt');
    await page.locator('#einstieg [data-verteiler="efh-keller"]').click();
    await page.waitForSelector('#schaltkasten svg');
    erwarte(new URL(page.url()).searchParams.get('anlage') === 'demos/demo_10/anlage.json', `URL ${page.url()}`);
    await page.close();
  });

  await pruefe('Einstieg: Touch-Gerät ohne Hover öffnet auch bei 1 Anlage das Info-Popover und schließt bei Resize', async () => {
    const context = await browser.newContext({ hasTouch: true, viewport: { width: 390, height: 844 } });
    const page = await context.newPage();
    await page.goto(`http://localhost:${port}/index.html`);
    await page.waitForSelector('#einstieg [data-verteiler="efh-keller"]');
    await page.locator('#einstieg [data-verteiler="efh-keller"]').click();
    erwarte(await page.locator('#einstieg [data-verteiler-popover="efh-keller"]').isVisible(), 'Touch-Popover bei 1 Anlage fehlt');
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.locator('#einstieg [data-verteiler-popover]').waitFor({ state: 'detached' });
    erwarte(await page.locator('#einstieg .verteiler-popover-backdrop').isHidden(), 'Backdrop nach Resize noch sichtbar');
    await page.locator('#einstieg [data-verteiler="efh-keller"]').click();
    await page.locator('#einstieg [data-verteiler-popover="efh-keller"] a[data-anlage="demos/demo_10/anlage.json"]').click();
    await page.waitForSelector('#schaltkasten svg');
    await context.close();
  });

  await browser.close();
  server.close();
  if (!alleBestanden) process.exit(1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
