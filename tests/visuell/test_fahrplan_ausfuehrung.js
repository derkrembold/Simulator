// Regressionstest für controller/fahrplan_ausfuehrung.js (Ein-Schritt-
// Ausführer) UND tools/pruefprotokoll_erstellung.js (Fahrplan-Generator)
// zusammen: klickt für ALLE SECHS Testcases den Handy-Schritt-Button so oft
// wie der jeweilige Fahrplan Schritte hat - ganz ohne jeden manuellen
// Eingriff, genau wie ein Nutzer es am Handy tun würde. Zwei Prüfungen pro
// Durchlauf:
//   1. Nach JEDEM `testDruecken`-Schritt: kein Platzhalter (`---`/`___`)
//      mehr im Display (2026-08-06, ursprüngliche Fassung dieses Tests).
//   2. Nach JEDEM `leseWert`- UND `stelleEin`-Schritt: der erwartete Wert
//      steht TATSÄCHLICH im Display (2026-08-07 ergänzt, siehe unten).
//
// Wertevergleich, Herkunft der Sollwerte (KEIN separater Soll-Ist-Datensatz
// nötig): `fahrplan.json`s `leseWert`-Schritte tragen bereits ein
// `ergebnis`-Feld - den beim AUFZEICHNEN (tools/pruefprotokoll_erstellung.js
// über tools/messgeraet_steuerung.js) tatsächlich abgelesenen Wert (z.B.
// `"Z:0,54Ω"`). Ein frischer Replay-Durchlauf MUSS beim selben Schritt
// exakt denselben String erneut anzeigen - andernfalls hat sich der
// Ausführer (oder die zugrundeliegende Berechnung) seit der Aufzeichnung
// unbemerkt geändert. `stelleEin`-Schritte tragen ihren Zielwert direkt in
// `argumente[1]` - nach der Ausführung muss dieser String im Display
// auftauchen (prüft die Zone-Navigation UND Werte-Auswahl selbst, siehe
// ARCHITEKTUR.md "stelleEin").
//
// Ursprünglich (2026-08-06) bewusst NUR "kein Platzhalter", kein
// Wertevergleich - Begründung damals: `fahrplan.json` nutzt dieselbe
// Berechnungslogik, die test_pruefprotokoll.js schon gegen bauteile.md
// verifiziert, ein zweiter Vergleich wäre redundant. Das stimmt für die
// eigentliche MESSUNG (hauptmesswert etc.), aber NICHT für Settable-Felder
// wie `stelleEin` (LS-Typ, Bemessungsstrom, RCD-Fehlerstrom/-Typ) - die
// beeinflussen nur den angezeigten Vergleichswert ("Lim" etc.), nicht die
// Messung selbst, UND werden nirgends offiziell im Prüfprotokoll erfasst.
// Der `stelleEin`-Bug vom 2026-08-07 (Zone falsch navigiert -> falscher
// Vergleichswert im Display, aber kein Platzhalter) hätte die ursprüngliche
// Fassung dieses Tests NICHT gefangen - deshalb jetzt ergänzt.
//
// Aufruf: node tests/visuell/test_fahrplan_ausfuehrung.js

const http = require('http');
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');

const PROJEKT_ROOT = path.resolve(__dirname, '..', '..');
const MIME_TYPEN = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.svg': 'image/svg+xml' };
// testcase_02 bleibt Fixture für billige Einzeltests und läuft hier nicht mit
// (sim-unq); Sonderfälle stehen in testcase_10.
const TESTCASES = ['testcase_01', 'testcase_03', 'testcase_04', 'testcase_05', 'testcase_06', 'testcase_08', 'testcase_09', 'testcase_10', 'testcase_11', 'testcase_12', 'testcase_13', 'testcase_15'];
// Abgespielte Anlagen, Pfad relativ zum Projektordner. demo_16 hat Dosen mit
// und ohne Klappdeckel (sim-brg).
const ANLAGEN = [...TESTCASES.map((t) => `tests/visuell/${t}`), 'demos/demo_16'];

function starteServer() {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const urlPfad = decodeURIComponent(req.url.split('?')[0]);
      const dateiPfad = path.join(PROJEKT_ROOT, urlPfad === '/' ? '/index.html' : urlPfad);
      fs.readFile(dateiPfad, (err, data) => {
        if (err) { res.writeHead(404); res.end('not found'); return; }
        res.writeHead(200, { 'Content-Type': MIME_TYPEN[path.extname(dateiPfad)] || 'application/octet-stream' });
        res.end(data);
      });
    });
    server.listen(0, () => resolve(server));
  });
}

let alleBestanden = true;

function erwarteGleich(ist, soll, kontext) {
  if (ist !== soll) throw new Error(`${kontext}: erwarte "${soll}", gefunden "${ist}"`);
}

async function pruefe(name, fn) {
  try {
    await fn();
    console.log(`${name}: PASS`);
  } catch (err) {
    console.log(`${name}: FAIL – ${err.message}`);
    alleBestanden = false;
  }
}

async function displayTexte(page) {
  return page.evaluate(() => [...document.querySelectorAll('#messgeraet svg text')].map((t) => t.textContent));
}

async function main() {
  const server = await starteServer();
  const port = server.address().port;
  const browser = await chromium.launch();

  for (const anlagePfad of ANLAGEN) {
    const testcase = path.basename(anlagePfad);
    const fahrplan = require(path.join(PROJEKT_ROOT, anlagePfad, 'fahrplan.json'));
    const flach = [];
    fahrplan.abschnitte.forEach((abschnitt) => abschnitt.schritte.forEach((schritt) => flach.push({ ...schritt, abschnittTitel: abschnitt.titel })));

    await pruefe(`${testcase}: kompletter Fahrplan (${flach.length} Schritte) läuft über den Handy-Schritt-Button korrekt durch`, async () => {
      const page = await browser.newPage({ viewport: { width: 1200, height: 900 } });
      const fehler = [];
      page.on('pageerror', (e) => fehler.push(String(e)));

      await page.goto(`http://localhost:${port}/index.html?anlage=${anlagePfad}/anlage.json`);
      await page.waitForSelector('#schraubendreher svg');
      await page.getByText('ON/OFF', { exact: true }).click();
      await page.waitForTimeout(100);

      await page.locator('#handy svg g[data-handy-icon="replay"]').click(); // Replay-Icon
      await page.waitForTimeout(100);
      // Alle Schritte laufen in einem einzigen page.evaluate() durch (sim-unq,
      // Testlaufzeit): je Schritt ein Klick auf den Handy-Schritt-Button, die
      // Schritte der App sind synchron, danach dieselben Prüfungen wie vorher.
      // Liefert die erste Abweichung als Text oder null.
      const abweichung = await page.evaluate((schritte) => {
        const displayTexte = () => [...document.querySelectorAll('#messgeraet svg text')].map((t) => t.textContent);
        const ZAHL_EINHEITEN = { spannungsfall: '%' };
        for (const schritt of schritte) {
          const knopf = document.querySelectorAll('#handy svg g[style*="cursor"]')[1];
          if (!knopf) return `${schritt.abschnittTitel}: Handy-Schritt-Button nicht gefunden`;
          knopf.dispatchEvent(new MouseEvent('click', { bubbles: true }));

          if (schritt.funktion === 'testDruecken') {
            const platzhalter = displayTexte().filter((t) => t?.includes('---') || t?.includes('___'));
            if (platzhalter.length > 0) return `${schritt.abschnittTitel}: Platzhalter nach testDruecken noch vorhanden (${JSON.stringify(platzhalter)})`;
          }
          if (schritt.funktion === 'leseWert' && schritt.ergebnis !== null) {
            const texte = displayTexte();
            if (!texte.includes(schritt.ergebnis)) return `${schritt.abschnittTitel}: leseWert("${schritt.argumente[0]}") erwartet "${schritt.ergebnis}", nicht im Display gefunden (${JSON.stringify(texte)})`;
          }
          if (schritt.funktion === 'protokollEintragen') {
            const [{ zeile, spalte }, wert] = schritt.argumente;
            const ist = document.querySelector('#protokoll .pf-scroll table').rows[zeile].cells[spalte].querySelector('input')?.value;
            if (ist !== wert) return `${schritt.abschnittTitel}: Protokollzelle Zeile ${zeile}/Spalte ${spalte} erwartet "${wert}", gefunden "${ist}"`;
          }
          if (schritt.funktion === 'protokollAnkreuzen') {
            const [punkt, ergebnis] = schritt.argumente;
            const zeile = [...document.querySelectorAll('#protokoll .pf-tabelle tr')].find((z) => z.cells[0]?.textContent === punkt);
            const angekreuzt = zeile?.querySelectorAll('.pf-cb-zelle .pf-cb')[ergebnis === 'n.i.O.' ? 1 : 0]?.textContent;
            if (angekreuzt !== '☒') return `${schritt.abschnittTitel}: "${punkt}" nicht angekreuzt (gefunden "${angekreuzt}")`;
          }
          if (schritt.funktion === 'stelleEin') {
            // Freie Zahlenwerte (z.B. Spannungsfall 3.5) erscheinen im Display
            // mit Dezimalkomma und Einheit ("3,5%").
            const zielWert = typeof schritt.argumente[1] === 'number'
              ? `${schritt.argumente[1].toFixed(1).replace('.', ',')}${ZAHL_EINHEITEN[schritt.argumente[0]] ?? ''}`
              : schritt.argumente[1];
            const texte = displayTexte();
            if (!texte.includes(zielWert)) return `${schritt.abschnittTitel}: stelleEin("${schritt.argumente[0]}", "${zielWert}") - Zielwert nicht im Display gefunden (${JSON.stringify(texte)})`;
          }
        }
        return null;
      }, flach);
      if (abweichung) throw new Error(abweichung);

      // sim-ovt, sim-s4j: Nach dem ganzen Fahrplan ist das Protokoll
      // vollständig und richtig ausgefüllt, der Check (wie in der App,
      // controller/app.js) findet kein rotes Feld.
      const rot = await page.evaluate(async (pfad) => {
        const { pruefeProtokoll } = await import('/controller/protokoll_check.js');
        const { hatDrehstromEndstelle, erwartetePunkte, anlageWerte } = await import('/model/protokoll_soll.js');
        const { besichtigungSoll } = await import('/model/besichtigungsregeln.js');
        const anlage = await (await fetch(`/${pfad}/anlage.json`)).json();
        const plan = await (await fetch(`/${pfad}/fahrplan.json`)).json();
        const wurzel = document.getElementById('protokoll');
        pruefeProtokoll(wurzel, { fahrplan: plan, drehstrom: hatDrehstromEndstelle(anlage), punkte: erwartetePunkte(anlage), anlage: anlageWerte(anlage), besichtigung: besichtigungSoll(anlage) });
        return [...wurzel.querySelectorAll('.pf-fehler')].map((el) => `${el.closest('.pf-abschnitt')?.querySelector('.pf-abschnitt-titel')?.textContent}: ${(el.closest('.pf-zeile, tr') ?? el).textContent.trim().slice(0, 50)}`);
      }, anlagePfad);
      if (rot.length > 0) throw new Error(`Check nach dem Replay: ${rot.length} rote Felder: ${rot.join(' | ')}`);

      if (fehler.length > 0) throw new Error(`Browser-Fehler: ${fehler.join('; ')}`);
      await page.close();
    });
  }

  // protokollAnkreuzen setzt das Kreuz, entfernt es aber nie: zweimal
  // ausgeführt (zweiter Replay-Durchlauf) und bei einem schon vom Benutzer
  // gesetzten Kreuz bleibt es angekreuzt (Codex-Review zu sim-nt2).
  await pruefe('protokollAnkreuzen: Kreuz bleibt bei Wiederholung und bei schon gesetztem Kreuz', async () => {
    const page = await browser.newPage({ viewport: { width: 1200, height: 900 } });
    await page.goto(`http://localhost:${port}/index.html?anlage=tests/visuell/testcase_05/anlage.json`);
    await page.waitForSelector('#protokoll .pf-tabelle');
    const punkt = 'Rechtsdrehfeld (Drehstromsteckdosen)';
    const zustandNach = (schritte) => page.evaluate(async ({ punkt, schritte }) => {
      const { fuehreSchrittAus } = await import('/controller/fahrplan_ausfuehrung.js');
      const kaestchen = () => [...document.querySelectorAll('#protokoll .pf-tabelle tr')]
        .find((z) => z.cells[0]?.textContent === punkt).querySelector('.pf-cb-zelle .pf-cb');
      const zustaende = [];
      for (const schritt of schritte) {
        if (schritt === 'klick') kaestchen().click();
        else fuehreSchrittAus({ funktion: 'protokollAnkreuzen', argumente: [punkt] });
        zustaende.push(kaestchen().textContent);
      }
      return zustaende.join(' ');
    }, { punkt, schritte });
    erwarteGleich(await zustandNach(['ankreuzen', 'ankreuzen']), '☒ ☒', 'zweimal ankreuzen');
    erwarteGleich(await zustandNach(['klick', 'klick', 'ankreuzen']), '☐ ☒ ☒', 'erst von Hand angekreuzt, dann ankreuzen');
    await page.close();
  });

  // sim-brg: Der Replay klappt den Deckel vor der Messspitze auf und lässt ihn
  // bei weiteren Messspitzen offen. SK2 in demo_21 liegt an Endstelle 0-1.
  await pruefe('messspitzeSetzen: geschlossener Klappdeckel wird aufgeklappt und bleibt offen', async () => {
    const page = await browser.newPage({ viewport: { width: 1200, height: 900 } });
    await page.goto(`http://localhost:${port}/index.html?anlage=demos/demo_21/anlage.json`);
    await page.waitForSelector('#steckdosen [data-endstelle="0-1"] [data-klappdeckel="zu"]');
    const zustand = await page.evaluate(async () => {
      const { fuehreSchrittAus } = await import('/controller/fahrplan_ausfuehrung.js');
      const dose = document.querySelector('#steckdosen [data-endstelle="0-1"]');
      const netze = [...new Set([...dose.querySelectorAll('[data-netz]')].map((el) => el.dataset.netz))];
      return netze.slice(0, 2).map((netz) => {
        fuehreSchrittAus({ funktion: 'messspitzeSetzen', argumente: [{ endstelle: '0-1', netz }] });
        return dose.querySelector('[data-klappdeckel]').dataset.klappdeckel;
      }).join();
    });
    erwarteGleich(zustand, 'offen,offen', 'Deckel nach zwei Messspitzen');
    await page.close();
  });

  // Codex-Review zu sim-lgf: Ergebniswechsel ist eindeutig (Gegenkreuz wird
  // entfernt), Wiederholung bleibt stabil. Zustand als "i.O. n.i.O.".
  await pruefe('protokollAnkreuzen: i.O. -> n.i.O. und zurück entfernt das Gegenkreuz', async () => {
    const page = await browser.newPage({ viewport: { width: 1200, height: 900 } });
    await page.goto(`http://localhost:${port}/index.html?anlage=tests/visuell/testcase_05/anlage.json`);
    await page.waitForSelector('#protokoll .pf-tabelle');
    const zustaende = await page.evaluate(async () => {
      const { fuehreSchrittAus } = await import('/controller/fahrplan_ausfuehrung.js');
      const punkt = 'Überprüfung Spannungsfall';
      const zeile = () => [...document.querySelectorAll('#protokoll .pf-tabelle tr')].find((z) => z.cells[0]?.textContent === punkt);
      const zustand = () => [...zeile().querySelectorAll('.pf-cb-zelle .pf-cb')].map((k) => k.textContent).join('');
      const ergebnisse = [];
      for (const ergebnis of ['i.O.', 'n.i.O.', 'n.i.O.', 'i.O.']) {
        fuehreSchrittAus({ funktion: 'protokollAnkreuzen', argumente: [punkt, ergebnis] });
        ergebnisse.push(zustand());
      }
      return ergebnisse.join(' ');
    });
    erwarteGleich(zustaende, '☒☐ ☐☒ ☐☒ ☒☐', 'Kreuze nach i.O., n.i.O., n.i.O., i.O.');
    await page.close();
  });

  // sim-ovt: protokollFeld füllt Text (mit Datum), Ankreuz-Optionen,
  // Prüfpunkte und die Linien auf Seite 2; Wiederholung ändert nichts.
  await pruefe('protokollFeld: Text mit Datum, Option, Prüfpunkt, Linien auf Seite 2, Wiederholung stabil', async () => {
    const page = await browser.newPage({ viewport: { width: 1200, height: 900 } });
    await page.goto(`http://localhost:${port}/index.html?anlage=tests/visuell/testcase_05/anlage.json`);
    await page.waitForSelector('#protokoll .pf-tabelle');
    const ergebnis = await page.evaluate(async () => {
      const { fuehreSchrittAus } = await import('/controller/fahrplan_ausfuehrung.js');
      const feld = (ziel, wert) => fuehreSchrittAus({ funktion: 'protokollFeld', argumente: [ziel, wert] });
      const abschnitt = (titel) => [...document.querySelectorAll('#protokoll .pf-abschnitt')].find((a) => a.querySelector('.pf-abschnitt-titel')?.textContent === titel);
      const zeile = (titel, label) => [...abschnitt(titel).querySelectorAll('.pf-zeile')].find((z) => z.querySelector('.pf-label')?.textContent === label);
      const optionen = (z) => [...z.querySelectorAll('.pf-cboption')].filter((o) => o.querySelector('.pf-cb')).map((o) => o.querySelector('.pf-cb').textContent).join('');
      const kreuze = (titel, punkt) => [...abschnitt(titel).querySelectorAll('tr')].find((z) => z.cells[0]?.textContent === punkt).querySelectorAll('.pf-cb-zelle .pf-cb');
      const aus = [];
      for (let i = 0; i < 2; i++) {
        feld({ abschnitt: 'Kopfdaten', label: 'Beginn Prüfung' }, '{heute}');
        feld({ abschnitt: 'Netz', label: 'Netz' }, ['400', '230']);
        feld({ abschnitt: 'Netz', label: 'Netzform' }, { option: 'TN-S' });
        feld({ abschnitt: 'Netz', label: 'Netzform' }, { option: 'TN-C-S' });
        feld({ abschnitt: 'Besichtigen', label: 'Dokumentation / siehe Ergänzungsblätter' }, 'i.O.');
        feld({ abschnitt: 'Besichtigen', label: 'Dokumentation / siehe Ergänzungsblätter' }, 'n.i.O.');
        feld({ abschnitt: 'Folgende Mängel wurden festgestellt' }, ['Linksdrehfeld', 'Ik']);
        aus.push([
          zeile('Kopfdaten', 'Beginn Prüfung').querySelector('input').value === new Date().toLocaleDateString('de-DE'),
          [...zeile('Netz', 'Netz').querySelectorAll('input')].map((f) => f.value).join('/'),
          optionen(zeile('Netz', 'Netzform')),
          [...kreuze('Besichtigen', 'Dokumentation / siehe Ergänzungsblätter')].map((k) => k.textContent).join(''),
          [...abschnitt('Folgende Mängel wurden festgestellt').querySelectorAll('input.pf-feld')].slice(0, 3).map((f) => f.value).join(',')
        ].join(' '));
      }
      return aus.join(' | ');
    });
    const einmal = 'true 400/230 ☐☐☒☐☐ ☐☒ Linksdrehfeld,Ik,';
    erwarteGleich(ergebnis, `${einmal} | ${einmal}`, 'Felder nach protokollFeld');
    await page.close();
  });

  await browser.close();
  server.close();
  process.exit(alleBestanden ? 0 : 1);
}

main().catch((e) => { console.error(e); process.exit(1); });
