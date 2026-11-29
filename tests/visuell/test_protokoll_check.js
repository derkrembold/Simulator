// Tests für den Prüfprotokoll-Check (sim-0bn): controller/protokoll_check.js,
// model/protokoll_soll.js, Check-App im Handy. Aufruf: node
// tests/visuell/test_protokoll_check.js
//
// Vorgehen: Das Protokoll von testcase_05 wird vollständig richtig
// ausgefüllt (Messtabelle über die protokollEintragen-Schritte des
// Fahrplans, Rest nach den Regeln), dann gezielt verfälscht. Erwartet wird,
// dass genau die verfälschten Felder rot werden.

const http = require('http');
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');

const PROJEKT_ROOT = path.resolve(__dirname, '..', '..');
const MIME_TYPEN = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.svg': 'image/svg+xml' };
const TESTCASE = 'testcase_05';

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

async function pruefe(name, fn) {
  try {
    await fn();
    console.log(`${name}: PASS`);
  } catch (err) {
    console.log(`${name}: FAIL – ${err.message}`);
    alleBestanden = false;
  }
}

function erwarteGleich(ist, soll, kontext) {
  if (ist !== soll) throw new Error(`${kontext}: erwarte ${JSON.stringify(soll)}, gefunden ${JSON.stringify(ist)}`);
}

// Einträge aus docs/referenz/Pflichtfelder.md: [{ abschnitt, name }].
function pflichtfelderAusMarkdown() {
  const text = fs.readFileSync(path.join(PROJEKT_ROOT, 'docs', 'referenz', 'Pflichtfelder.md'), 'utf8');
  const eintraege = [];
  let abschnitt = null;
  for (const zeile of text.split('\n')) {
    const titel = zeile.match(/^##\s+(.*)$/);
    if (titel) { abschnitt = titel[1].trim(); continue; }
    const punkt = zeile.match(/^[*+]\s+(.*?)(?:\s+-\s*.*)?$/);
    if (punkt && abschnitt) eintraege.push({ abschnitt, name: punkt[1].trim() });
  }
  return eintraege;
}

// Füllt das Protokoll vollständig richtig aus (im Browser).
async function fuelleRichtig(page) {
  await page.evaluate(async () => {
    const { PROTOKOLL_REGELN } = await import('/model/protokoll_soll.js');
    const { fuehreSchrittAus } = await import('/controller/fahrplan_ausfuehrung.js');
    const fahrplan = await (await fetch(new URLSearchParams(location.search).get('anlage').replace('anlage.json', 'fahrplan.json'))).json();
    const anlagePfad = new URLSearchParams(location.search).get('anlage');
    const anlageDaten = await (await fetch(anlagePfad)).json();
    const mitMaengeln = (anlageDaten.erwartete_maengel ?? []).length > 0;
    const kreuzSoll = {};
    for (const a of fahrplan.abschnitte) for (const s of a.schritte) {
      if (s.funktion === 'protokollEintragen') fuehreSchrittAus(s);
      if (s.funktion === 'protokollAnkreuzen') kreuzSoll[s.argumente[0]] = s.argumente[1] ?? 'i.O.';
    }

    const heute = new Date().toLocaleDateString('de-DE');
    const abschnitt = (titel) => [...document.querySelectorAll('#protokoll .pf-abschnitt')]
      .find((x) => x.querySelector('.pf-abschnitt-titel')?.textContent === titel);
    const zeile = (ab, label) => [...ab.querySelectorAll('.pf-zeile')].find((z) => z.querySelector('.pf-label')?.textContent === label)
      ?? [...ab.querySelectorAll('.pf-zeile')].find((z) => z.textContent.includes(label));
    const tzeile = (ab, label) => [...ab.querySelectorAll('table.pf-tabelle tr')].find((z) => z.cells[0]?.textContent === label);
    const setze = (f, w) => { f.value = w; };
    for (const r of PROTOKOLL_REGELN) {
      const ab = abschnitt(r.abschnitt);
      if (r.art === 'kreuz' || r.art === 'angekreuzt') { tzeile(ab, r.label).querySelectorAll('.pf-cb')[kreuzSoll[r.label] === 'n.i.O.' ? 1 : 0].click(); continue; }
      if (r.art === 'nio') { tzeile(ab, r.label).querySelectorAll('.pf-cb')[1].click(); continue; }
      if (r.art === 'keinKreuz') continue;
      if (r.art === 'text') { setze(ab.querySelector('input.pf-feld'), 'Keine'); continue; }
      if (r.art === 'messgeraet') {
        const z = ab.querySelectorAll('table.pf-tabelle tr')[1];
        r.werte.forEach((w, i) => setze(z.cells[i + 1].querySelector('input'), w));
        continue;
      }
      const z = zeile(ab, r.label);
      const felder = [...z.querySelectorAll('input.pf-feld, textarea')];
      if (r.art === 'auswahl') {
        [...z.querySelectorAll('.pf-cboption')].find((o) => o.textContent.replace(/[☐☒]/g, '').trim() === r.wert).querySelector('.pf-cb').click();
      } else if (r.art === 'einsAus') {
        const opts = [...z.querySelectorAll('.pf-cboption')].filter((o) => o.querySelector('.pf-cb'));
        const wahl = mitMaengeln && r.beiMaengeln ? opts.find((o) => o.textContent.replace(/[☐☒]/g, '').trim() === r.beiMaengeln) : opts[0];
        wahl.querySelector('.pf-cb').click();
      } else if (r.art === 'option') {
        z.querySelector('.pf-cboption .pf-cb').click();
      } else if (r.art === 'fest' && r.alternativen) {
        setze(felder[0], r.alternativen[0]);
      } else if (r.art === 'fest') {
        (r.werte ?? [r.wert]).forEach((w, i) => setze(felder[i], w));
      } else if (r.art === 'zahl') {
        felder.forEach((f) => setze(f, '1234'));
      } else if (r.art === 'ortDatumUnterschrift') {
        felder.forEach((f) => setze(f, `${r.ort}, ${heute}, Max Mustermann`));
      } else if (r.art === 'datum') {
        felder.forEach((f) => setze(f, heute));
      } else if (r.art === 'ausAnlage') {
        felder.forEach((f) => setze(f, anlageDaten[r.feld] ?? 'Max Mustermann'));
      } else if (r.art === 'pflicht') {
        felder.forEach((f) => setze(f, 'Max Mustermann'));
      }
    }
  });
}

// Check über die Handy-App auslösen: Icon -> Prüfen. Liefert Anzahl roter
// Felder (DOM) und den Ergebnistext im Handy.
async function pruefeUeberHandy(page) {
  await page.evaluate(() => {
    const gruen = [...document.querySelectorAll('#handy svg g[style*="cursor"]')]
      .find((g) => g.querySelector('rect[fill="#1e9e3e"]'));
    gruen.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  });
  await page.waitForTimeout(50);
  await page.evaluate(() => {
    const knopf = [...document.querySelectorAll('#handy svg g[style*="cursor"]')]
      .find((g) => g.querySelector('rect[fill="#1e9e3e"]'));
    knopf.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  });
  await page.waitForTimeout(50);
  return page.evaluate(() => ({
    rot: document.querySelectorAll('#protokoll .pf-fehler').length,
    texte: [...document.querySelectorAll('#handy svg text')].map((t) => t.textContent)
  }));
}

// Zellen-Input der Messtabelle (Zeile/Spalte wie in protokollEintragen).
const zelle = (zeile, spalte) => `document.querySelector('#protokoll .pf-scroll table').rows[${zeile}].cells[${spalte}].querySelector('input')`;

async function main() {
  const server = await starteServer();
  const port = server.address().port;
  const browser = await chromium.launch();

  async function neueSeite(testcase = TESTCASE) {
    const page = await browser.newPage({ viewport: { width: 1200, height: 900 } });
    await page.goto(`http://localhost:${port}/index.html?anlage=tests/visuell/${testcase}/anlage.json`);
    await page.waitForSelector('#protokoll .pf-tabelle');
    await page.waitForSelector('#handy svg');
    return page;
  }

  // --- Regeln decken Pflichtfelder.md ab ---
  // Regeln im Browser laden (ES-Modul), nicht in Node.
  const regelNamen = await (async () => {
    const page = await neueSeite();
    const namen = await page.evaluate(async () => {
      const { PROTOKOLL_REGELN } = await import('/model/protokoll_soll.js');
      return PROTOKOLL_REGELN.flatMap((r) => [r.label, ...[].concat(r.quelle ?? [])]);
    });
    await page.close();
    return namen;
  })();
  await pruefe('Jeder Eintrag aus Pflichtfelder.md hat eine Regel', async () => {
    const namen = new Set(regelNamen);
    // "Messen: für jeden Stromkreis" prüft die Messtabelle (Fahrplan),
    // "Blatt" heißt in der Datei "Blatt - 1 - von - 1".
    const fehlend = pflichtfelderAusMarkdown()
      .filter((e) => e.abschnitt !== 'Messen')
      .filter((e) => !namen.has(e.name));
    if (fehlend.length > 0) throw new Error(`ohne Regel: ${fehlend.map((e) => `${e.abschnitt}/${e.name}`).join(', ')}`);
  });

  // --- Hilfsfunktionen ---
  {
    const page = await neueSeite();
    const ergebnis = await page.evaluate(async () => {
      const m = await import('/controller/protokoll_check.js');
      const heute = new Date(2026, 10, 7);
      return {
        komma: m.gleicherWert('0.67', '0,67'),
        einheit: m.gleicherWert('16 A', '16'),
        anders: m.gleicherWert('0,68', '0,67'),
        groesser: m.gleicherWert('>999', '>999'),
        ohneGroesser: m.gleicherWert('999', '>999'),
        leer: m.gleicherWert('', '0,00'),
        text: m.gleicherWert('40 / a', '40/A'),
        // Codex-Review zu sim-0bn: Zahl-Soll nur numerisch vergleichen.
        ungueltigeZahl: ['<999', '=999', '999,0,0', 'abc', '40,0'].map((ist) => m.gleicherWert(ist, ist === '40,0' ? '400' : '>999')),
        gleicheZahl: [m.gleicherWert('400,0', '400'), m.gleicherWert('400.0', '400'), m.gleicherWert('400 V', '400')],
        strasse: m.normalisiereText('ETZ Krefelder Straße 12, 70376 Stuttgart') === m.normalisiereText('ETZ Krefelderstr. 12 70376 Stuttgart'),
        datum: [m.istHeute('7.11.2026', heute), m.istHeute('07.11.26', heute), m.istHeute('8.11.2026', heute)],
        zuordnung: m.ordneZu([[1, 3, 0], [3, 0, 0]]),
        // sim-0ns: Varianten desselben Kennzeichens, dann falsche.
        kennzeichenGleich: ['F2-1', 'F2-01', '-F2-1', 'f2.1', 'F2 - 1', ' F2 1 '].map((ist) => m.gleichesKennzeichen(ist, 'F2-1')),
        kennzeichenAnders: ['F2-2', 'F3-1', 'F1-1', 'F21', '1', '', 'F2-1a'].map((ist) => m.gleichesKennzeichen(ist, 'F2-1')),
        // sim-3jr (Review Codex): ganze Wörter, zusammen- oder getrennt geschrieben.
        bezeichnungGleich: ['UV T05', 'UVT05', 'uv-t05 Werkstatt', 'UV: UV T05, EG'].map((ist) => m.enthaeltBezeichnung(ist, 'UV T05')),
        bezeichnungAnders: ['UV T050', 'UV T5', 'XUV T05', 'UV', ''].map((ist) => m.enthaeltBezeichnung(ist, 'UV T05')),
        raum: ['Raum Werkstatt, EG', 'Werkstätten', 'Büro'].map((ist) => m.enthaeltBezeichnung(ist, 'Werkstatt')),
        // Ohne Steckdosen-Raster ist der Raum nicht zu sehen, also nicht verlangt.
        standort: await (async () => {
          const { anlageWerte } = await import('/model/protokoll_soll.js');
          return [anlageWerte({ standort: 'Werkstatt', steckdosen_platzierung: [{ row: 0, col: 0, sk: 'SK1' }] }).standort,
            anlageWerte({ standort: 'Werkstatt' }).standort];
        })(),
        // Codex-Review zu sim-5tx: Datum mit zu langem Jahr, Ziffernrest als
        // "Unterschrift", gültige Formate mit echter Unterschrift.
        ortDatumUnterschrift: [
          '70376 Stuttgart, 07.11.20260',
          '70376 Stuttgart, 07.11.2026',
          '70376 Stuttgart, 07.11.2026 0',
          '70376 Stuttgart, 7.11.2026, Max Mustermann',
          'Max Mustermann 07.11.26 70376 Stuttgart',
          '70376 Stuttgart, 17.11.2026 Max'
        ].map((t) => m.enthaeltOrtDatumUnterschrift(t, '70376 Stuttgart', heute))
      };
    });
    await pruefe('gleicherWert: Komma/Punkt gleich, Einheit ignoriert, Zahlen streng', async () => {
      erwarteGleich([ergebnis.komma, ergebnis.einheit, ergebnis.anders].join(), 'true,true,false', 'Zahlen');
      erwarteGleich([ergebnis.groesser, ergebnis.ohneGroesser, ergebnis.leer, ergebnis.text].join(), 'true,false,false,true', '>999, leer, Text');
    });
    await pruefe('gleicherWert: bei Zahl-Soll keine Textrettung (<999, =999, 40,0 statt 400)', async () => {
      erwarteGleich(ergebnis.ungueltigeZahl.join(), 'false,false,false,false,false', 'ungültige Zahlen');
      erwarteGleich(ergebnis.gleicheZahl.join(), 'true,true,true', '400,0 / 400.0 / 400 V');
    });
    await pruefe('normalisiereText: Straße = Str., Satzzeichen egal', async () => erwarteGleich(ergebnis.strasse, true, 'Adresse'));
    await pruefe('istHeute: T.M.JJJJ und TT.MM.JJ', async () => erwarteGleich(ergebnis.datum.join(), 'true,true,false', 'Datum'));
    await pruefe('enthaeltOrtDatumUnterschrift: zu langes Jahr und Ziffernrest sind keine Unterschrift', async () => {
      erwarteGleich(ergebnis.ortDatumUnterschrift.join(), 'false,false,false,true,true,false', 'Fälle');
    });
    await pruefe('gleichesKennzeichen: F2-01, -F2-1, f2.1 wie F2-1; F2-2, F3-1, F21 nicht (sim-0ns)', async () => {
      erwarteGleich(ergebnis.kennzeichenGleich.join(), 'true,true,true,true,true,true', 'Varianten');
      erwarteGleich(ergebnis.kennzeichenAnders.join(), 'false,false,false,false,false,false,false', 'falsche');
    });
    await pruefe('enthaeltBezeichnung: UV T05 auch zusammengeschrieben und mit Zusatztext; UV T050, UV T5 nicht (sim-3jr)', async () => {
      erwarteGleich(ergebnis.bezeichnungGleich.join(), 'true,true,true,true', 'Varianten');
      erwarteGleich(ergebnis.bezeichnungAnders.join(), 'false,false,false,false,false', 'falsche');
      erwarteGleich(ergebnis.raum.join(), 'true,false,false', 'Raum');
    });
    await pruefe('anlageWerte: Standort nur verlangt, wenn die Steckdosen-Fläche ihn zeigt (sim-3jr)', async () => {
      erwarteGleich(JSON.stringify(ergebnis.standort), '["Werkstatt",null]', 'mit/ohne Raster');
    });
    await pruefe('ordneZu: beste Gesamtzuordnung statt erste passende Zeile', async () => erwarteGleich(ergebnis.zuordnung.join(), '1,0', 'Zuordnung'));
    await page.close();
  }

  // --- Check im Protokoll ---
  async function fall(name, verfaelschen, pruefen, testcase = TESTCASE) {
    await pruefe(name, async () => {
      const page = await neueSeite(testcase);
      await fuelleRichtig(page);
      if (verfaelschen) await page.evaluate(verfaelschen);
      const ergebnis = await pruefeUeberHandy(page);
      await pruefen(ergebnis, page);
      await page.close();
    });
  }

  await fall('Richtig ausgefüllt: nichts rot, Handy zeigt "Alles richtig"', null, async (e) => {
    erwarteGleich(e.rot, 0, 'rote Felder');
    if (!e.texte.includes('Alles richtig')) throw new Error(`Handy-Text: ${JSON.stringify(e.texte)}`);
  });

  await fall('Falscher Messwert: genau diese Zelle rot', new Function(`${zelle(3, 12)}.value = '0,99';`), async (e, page) => {
    erwarteGleich(e.rot, 1, 'rote Felder');
    erwarteGleich(await page.evaluate(new Function(`return ${zelle(3, 12)}.classList.contains('pf-fehler');`)), true, 'Zi-Zelle rot');
    if (!e.texte.includes('1 Feld rot')) throw new Error(`Handy-Text: ${JSON.stringify(e.texte)}`);
  });

  await fall('Punkt statt Komma: nicht rot', new Function(`${zelle(3, 12)}.value = ${zelle(3, 12)}.value.replace(',', '.');`), async (e) => {
    erwarteGleich(e.rot, 0, 'rote Felder');
  });

  await fall('Zeilen vertauscht: nichts rot (Zuordnung über die Werte)', () => {
    const tabelle = document.querySelector('#protokoll .pf-scroll table');
    const a = [...tabelle.rows[3].cells].map((c) => c.querySelector('input'));
    const b = [...tabelle.rows[5].cells].map((c) => c.querySelector('input'));
    a.forEach((x, i) => { const t = x.value; x.value = b[i].value; b[i].value = t; });
  }, async (e) => erwarteGleich(e.rot, 0, 'rote Felder'));

  await fall('Nr. -F2-01 statt F2-1: nicht rot (sim-0ns)', new Function(`${zelle(3, 0)}.value = '-F2-01';`), async (e) => {
    erwarteGleich(e.rot, 0, 'rote Felder');
  });

  await fall('Nr. F2-2 in der Zeile von F2-1: genau diese Zelle rot (sim-0ns)', new Function(`${zelle(3, 0)}.value = 'F2-2';`), async (e, page) => {
    erwarteGleich(e.rot, 1, 'rote Felder');
    erwarteGleich(await page.evaluate(new Function(`return ${zelle(3, 0)}.classList.contains('pf-fehler');`)), true, 'Nr.-Zelle rot');
  });

  await fall('Nr. fortlaufend 2 statt F2-1: rot (sim-0ns)', new Function(`${zelle(3, 0)}.value = '2';`), async (e) => {
    erwarteGleich(e.rot, 1, 'rote Felder');
  });

  await fall('Hauptleitung Nr. beliebig ausgefüllt: nicht rot', new Function(`${zelle(2, 0)}.value = 'HL';`), async (e) => {
    erwarteGleich(e.rot, 0, 'rote Felder');
  });

  // sim-8as: testcase_11 mit RCBO. Zeile 3 = F4-1 (RCBO Typ A, RCD-Teil in
  // der Zeile), Zeile 4 = F4-2 (RCBO Typ B, RCD-Teil leer, dazu zwei eigene
  // Zeilen F4-2), Zeile 5 = F2-1 (LS hinter RCD1).
  await fall('RCBO (testcase_11) richtig ausgefüllt: nichts rot (sim-8as)', null, async (e) => {
    erwarteGleich(e.rot, 0, 'rote Felder');
  }, 'testcase_11');

  await fall('RCBO: F2-1 statt F4-1 in der RCBO-Zeile ist rot (sim-8as)', new Function(`${zelle(3, 0)}.value = 'F2-1';`), async (e, page) => {
    erwarteGleich(e.rot, 1, 'rote Felder');
    erwarteGleich(await page.evaluate(new Function(`return ${zelle(3, 0)}.classList.contains('pf-fehler');`)), true, 'Nr.-Zelle rot');
  }, 'testcase_11');

  await fall('RCBO Typ B: RCD-Teil in der Zeile des Stromkreises ist rot (sim-8as)', new Function(`${zelle(4, 14)}.value = '16/B';`), async (e, page) => {
    erwarteGleich(e.rot, 1, 'rote Felder');
    erwarteGleich(await page.evaluate(new Function(`return ${zelle(4, 14)}.classList.contains('pf-fehler');`)), true, 'In/Art-Zelle rot');
  }, 'testcase_11');

  // sim-wme: Gibt der Fahrplan ein Ergebnis vor, muss genau dieses angekreuzt
  // sein (testcase_05: Rechtsdrehfeld i.O.).
  await fall('Rechtsdrehfeld n.i.O. statt i.O. (Fahrplan sagt i.O.): beide Kästchen rot (sim-wme)', () => {
    const z = [...document.querySelectorAll('#protokoll .pf-tabelle tr')].find((x) => x.cells[0]?.textContent === 'Rechtsdrehfeld (Drehstromsteckdosen)');
    z.querySelectorAll('.pf-cb').forEach((cb) => cb.click());
  }, async (e) => erwarteGleich(e.rot, 2, 'rote Felder'));

  await pruefe('Fahrplan sagt Rechtsdrehfeld n.i.O.: i.O. angekreuzt ist rot, n.i.O. nicht (sim-wme)', async () => {
    const page = await neueSeite();
    await fuelleRichtig(page);
    const rot = await page.evaluate(async () => {
      const { pruefeProtokoll } = await import('/controller/protokoll_check.js');
      const fahrplan = await (await fetch('/tests/visuell/testcase_05/fahrplan.json')).json();
      for (const a of fahrplan.abschnitte) for (const s of a.schritte) {
        if (s.funktion === 'protokollAnkreuzen' && s.argumente[0] === 'Rechtsdrehfeld (Drehstromsteckdosen)') s.argumente[1] = 'n.i.O.';
      }
      const z = [...document.querySelectorAll('#protokoll .pf-tabelle tr')].find((x) => x.cells[0]?.textContent === 'Rechtsdrehfeld (Drehstromsteckdosen)');
      const ergebnis = [];
      ergebnis.push(pruefeProtokoll(document.getElementById('protokoll'), { fahrplan }).anzahl);
      z.querySelectorAll('.pf-cb').forEach((cb) => cb.click());
      ergebnis.push(pruefeProtokoll(document.getElementById('protokoll'), { fahrplan }).anzahl);
      return ergebnis.join();
    });
    erwarteGleich(rot, '2,0', 'rote Felder mit i.O. bzw. n.i.O.');
    await page.close();
  });

  // sim-iw3: Sagt der Fahrplan FI-Schutzschalter (RCD) n.i.O. (defekte
  // Prüftaste), hat die Anlage einen Mangel: "Keine Mängel festgestellt" und
  // Plakette "Ja" sind dann rot.
  await pruefe('Fahrplan sagt FI-Schutzschalter (RCD) n.i.O.: Mangel, "Keine Mängel" und Plakette Ja rot (sim-iw3)', async () => {
    const page = await neueSeite();
    await fuelleRichtig(page);
    const rot = await page.evaluate(async () => {
      const { pruefeProtokoll } = await import('/controller/protokoll_check.js');
      const fahrplan = await (await fetch('/tests/visuell/testcase_05/fahrplan.json')).json();
      const wurzel = document.getElementById('protokoll');
      const vorher = pruefeProtokoll(wurzel, { fahrplan }).anzahl;
      for (const a of fahrplan.abschnitte) for (const s of a.schritte) {
        if (s.funktion === 'protokollAnkreuzen' && s.argumente[0] === 'FI-Schutzschalter (RCD)') s.argumente[1] = 'n.i.O.';
      }
      const z = [...document.querySelectorAll('#protokoll .pf-tabelle tr')].find((x) => x.cells[0]?.textContent === 'FI-Schutzschalter (RCD)');
      z.querySelectorAll('.pf-cb').forEach((cb) => cb.click());
      pruefeProtokoll(wurzel, { fahrplan });
      const zeile = (label) => [...wurzel.querySelectorAll('.pf-zeile')].find((x) => x.querySelector('.pf-label')?.textContent === label);
      return [vorher, zeile('Ergebnis').querySelector('.pf-cbgroup').classList.contains('pf-fehler'),
        zeile('Prüf-Plakette angebracht').querySelector('.pf-cbgroup').classList.contains('pf-fehler')].join();
    });
    erwarteGleich(rot, '0,true,true', 'vorher rote Felder, Ergebnis rot, Plakette rot');
    await page.close();
  });

  await fall('Riso <999 statt >999: rot', new Function(`${zelle(3, 6)}.value = '<999';`), async (e, page) => {
    erwarteGleich(e.rot, 1, 'rote Felder');
    erwarteGleich(await page.evaluate(new Function(`return ${zelle(3, 6)}.classList.contains('pf-fehler');`)), true, 'Riso-Zelle rot');
  });

  await fall('Netz 40,0 statt 400: rot, 400,0 nicht', () => {
    const z = [...document.querySelectorAll('#protokoll .pf-zeile')].find((x) => x.querySelector('.pf-label')?.textContent === 'Netz');
    const [u1, u2] = z.querySelectorAll('input');
    u1.value = '40,0';
    u2.value = '230,0';
  }, async (e, page) => {
    erwarteGleich(e.rot, 1, 'rote Felder');
    const markiert = await page.evaluate(() => {
      const z = [...document.querySelectorAll('#protokoll .pf-zeile')].find((x) => x.querySelector('.pf-label')?.textContent === 'Netz');
      return [...z.querySelectorAll('input')].map((i) => i.classList.contains('pf-fehler')).join();
    });
    erwarteGleich(markiert, 'true,false', '40,0 rot, 230,0 nicht');
  });

  await fall('Leeres Messfeld mit Sollwert: rot', new Function(`${zelle(4, 6)}.value = '';`), async (e) => {
    erwarteGleich(e.rot, 1, 'rote Felder');
  });

  await fall('Ausgefüllte Zeile ohne Stromkreis: rot', new Function(`${zelle(9, 5)}.value = '0,10';`), async (e) => {
    erwarteGleich(e.rot, 1, 'rote Felder');
  });

  // sim-24l: RCD Typ B/B+ (testcase_04, RCD1) hat zwei eigene Zeilen F3-n,
  // die Zeile des Stromkreises bleibt in den RCD-Spalten leer.
  const SPALTE_IMESS = 16;
  const rcdZeilen = () => [...document.querySelector('#protokoll .pf-scroll table').rows]
    .filter((z) => /^F3-/.test(z.cells[0]?.querySelector('input')?.value ?? ''));
  await fall('RCD Typ B: richtig ausgefüllt mit zwei F3-Zeilen, nichts rot (sim-24l)', null, async (e, page) => {
    erwarteGleich(e.rot, 0, 'rote Felder');
    erwarteGleich(await page.evaluate(new Function(`return (${rcdZeilen.toString()})().length;`)), 2, 'F3-Zeilen');
  }, 'testcase_04');

  await fall('RCD Typ B: Imess der Wechsel- und Gleichstromzeile vertauscht, beide rot (sim-24l)', new Function(`
    const [ac, dc] = (${rcdZeilen.toString()})().map((z) => z.cells[${SPALTE_IMESS}].querySelector('input'));
    const t = ac.value; ac.value = dc.value; dc.value = t;`), async (e) => erwarteGleich(e.rot, 2, 'rote Felder'), 'testcase_04');

  await fall('RCD Typ B: RCD-Wert in der Zeile des Stromkreises ist rot (sim-24l)', () => {
    const tabelle = document.querySelector('#protokoll .pf-scroll table');
    const lsZeile = [...tabelle.rows].find((z) => /^F2-/.test(z.cells[0]?.querySelector('input')?.value ?? '') && z.cells[16].querySelector('input').value === '');
    lsZeile.cells[16].querySelector('input').value = '18,0';
  }, async (e) => erwarteGleich(e.rot, 1, 'rote Felder'), 'testcase_04');

  await fall('Prüfer leer: rot', () => {
    const z = [...document.querySelectorAll('#protokoll .pf-zeile')].find((x) => x.querySelector('.pf-label')?.textContent === 'Prüfer');
    z.querySelector('input').value = '';
  }, async (e) => erwarteGleich(e.rot, 1, 'rote Felder'));

  await fall('Kennzeichnung i.O. statt n.i.O.: beide Kästchen rot', () => {
    const z = [...document.querySelectorAll('#protokoll .pf-tabelle tr')].find((x) => x.cells[0]?.textContent === 'Kennzeichnung N- und PE-Leiter');
    z.querySelectorAll('.pf-cb').forEach((cb) => cb.click());
  }, async (e) => erwarteGleich(e.rot, 2, 'rote Felder'));

  await fall('Plakette Ja und Nein angekreuzt: rot', () => {
    const z = [...document.querySelectorAll('#protokoll .pf-zeile')].find((x) => x.querySelector('.pf-label')?.textContent === 'Prüf-Plakette angebracht');
    z.querySelectorAll('.pf-cb')[1].click();
  }, async (e) => erwarteGleich(e.rot, 1, 'rote Felder'));

  await fall('Falsche Netzform (TN-S): rot', () => {
    const z = [...document.querySelectorAll('#protokoll .pf-zeile')].find((x) => x.querySelector('.pf-label')?.textContent === 'Netzform');
    [...z.querySelectorAll('.pf-cboption')].forEach((o) => {
      const text = o.textContent.replace(/[☐☒]/g, '').trim();
      if (text === 'TN-C-S' || text === 'TN-S') o.querySelector('.pf-cb').click();
    });
  }, async (e) => erwarteGleich(e.rot, 1, 'rote Felder'));

  // --- sim-5tx: Findings aus dem Test mit der Check-App ---
  // Die Anlage gehört seit sim-3jr nicht mehr dazu, sie muss zum Schild passen.
  await fall('Kunden-Nr., Auftrag-Nr.: beliebige Zahl ist richtig', () => {
    const feld = (label) => [...document.querySelectorAll('#protokoll .pf-zeile')].find((x) => x.querySelector('.pf-label')?.textContent === label);
    feld('Kunden-Nr.').querySelector('input').value = '987';
    feld('Auftrag-Nr.').querySelector('input').value = '42';
  }, async (e) => erwarteGleich(e.rot, 0, 'rote Felder'));

  await fall('Kunden-Nr. ohne Zahl: rot', () => {
    [...document.querySelectorAll('#protokoll .pf-zeile')].find((x) => x.querySelector('.pf-label')?.textContent === 'Kunden-Nr.').querySelector('input').value = 'abc';
  }, async (e) => erwarteGleich(e.rot, 1, 'rote Felder'));

  await fall('Adresse mit Zeilenumbruch und anderer Schreibweise: nicht rot', () => {
    [...document.querySelectorAll('#protokoll .pf-zeile')].find((x) => x.querySelector('.pf-label')?.textContent === 'Auftraggeber')
      .querySelector('textarea').value = 'etz\nKrefelder Straße 12\n70376  stuttgart';
  }, async (e) => erwarteGleich(e.rot, 0, 'rote Felder'));

  // sim-ha0: Stadtwerke Stuttgart ist ebenfalls richtig.
  await fall('Netzbetreiber "Stadtwerke Stuttgart" und "stuttgart netze" richtig, anderer Betreiber rot', () => {
    [...document.querySelectorAll('#protokoll .pf-zeile')].find((x) => x.querySelector('.pf-label')?.textContent === 'Netzbetreiber')
      .querySelector('input').value = 'Stadtwerke Stuttgart';
  }, async (e, page) => {
    erwarteGleich(e.rot, 0, 'rote Felder bei Stadtwerke Stuttgart');
    const setze = (wert) => page.evaluate((w) => {
      [...document.querySelectorAll('#protokoll .pf-zeile')].find((x) => x.querySelector('.pf-label')?.textContent === 'Netzbetreiber')
        .querySelector('input').value = w;
    }, wert);
    await setze('stuttgart netze');
    erwarteGleich((await pruefeUeberHandy(page)).rot, 0, 'rote Felder bei stuttgart netze');
    await setze('Netze BW');
    erwarteGleich((await pruefeUeberHandy(page)).rot, 1, 'rote Felder bei Netze BW');
  });

  await fall('Gebäudesystemtechnik angekreuzt: rot (keine eingebaut)', () => {
    const z = [...document.querySelectorAll('#protokoll .pf-tabelle tr')].filter((x) => x.cells[0]?.textContent === 'Gebäudesystemtechnik');
    z[0].querySelectorAll('.pf-cb')[0].click(); // Besichtigen i.O.
    z[1].querySelectorAll('.pf-cb')[1].click(); // Erproben n.i.O.
  }, async (e) => erwarteGleich(e.rot, 4, 'rote Kästchen (je Zeile beide)'));

  await fall('Seite 2 Mängel leer: rot', () => {
    const ab = [...document.querySelectorAll('#protokoll .pf-abschnitt')].find((x) => x.querySelector('.pf-abschnitt-titel')?.textContent === 'Folgende Mängel wurden festgestellt');
    ab.querySelectorAll('input').forEach((i) => { i.value = ''; });
  }, async (e) => erwarteGleich(e.rot, 11, 'rote Linien (alle 11 der leeren Mängel-Tabelle)'));

  // sim-03t: Schlüsselwörter. Vergleich als Einheit.
  await pruefe('Schlüsselwörter (sim-03t): Wortanfang, mehrere Wörter, Umlaute, kurze Wörter nur ganz', async () => {
    const page = await neueSeite();
    const ergebnis = await page.evaluate(async () => {
      const { enthaeltSchluesselwort: e, allePunkteGenannt } = await import('/controller/protokoll_check.js');
      return [
        e('Steckdose nicht IP 44', 'IP44'), e('Schutzart ip44', 'IP 44'), e('Ik liegt im 2 / 3 Bereich', '2/3'),
        e('Kurzschlussströme zu klein', 'Kurzschlussstrom'), e('LINKSDREHFELD an SK2', 'Linksdrehfeld'),
        e('Maengel am Schutzleiter', 'Mängel'), e('Ik-Wert zu klein', 'Ik'), e('Strasse', 'Straße'),
        // falsch:
        e('Elektrik geprüft', 'Ik'), e('Personal informiert', 'PE'), e('Steckdosenschutzart', 'Schutzart'),
        e('IP4 4', 'IP445'), e('', 'Ik'), e('irgendwas', ''),
        e('IP 440', 'IP44'), e('Schutzart IP44X', 'IP44'), e('2/30', '2/3'),
        allePunkteGenannt('Drehfeld links', [{ punkt: 'A', schluesselwoerter: ['Phasenfolge', 'Drehfeld'] }]),
        allePunkteGenannt('Drehfeld links', [{ punkt: 'A', schluesselwoerter: ['Drehfeld'] }, { punkt: 'B', schluesselwoerter: ['PE'] }]),
        allePunkteGenannt('nichts auffällig', [])
      ].join();
    });
    erwarteGleich(ergebnis, 'true,true,true,true,true,true,true,true,false,false,false,false,false,false,false,false,false,true,false,true', 'Ergebnisse');
    await page.close();
  });

  // testcase_10 erwartet unter Mängel "Phasenfolge", "Schutzleiter",
  // "Kurzschlussstrom" und "RCD Prüftaste" (F3-1 defekt, sim-iw3), unter
  // Beurteilung "Phasenfolge". Gezählt wird nur in den beiden Feldern.
  const schreibeSeite2 = (maengel, beurteilung) => new Function(`
    const ab = (t) => [...document.querySelectorAll('#protokoll .pf-abschnitt')].find((x) => x.querySelector('.pf-abschnitt-titel')?.textContent === t);
    const setze = (t, zeilen) => { const f = ab(t).querySelectorAll('input.pf-feld'); f.forEach((i) => { i.value = ''; }); zeilen.forEach((z, k) => { f[k].value = z; }); };
    setze('Folgende Mängel wurden festgestellt', ${JSON.stringify(maengel)});
    setze('Beurteilung zu den gemessenen Stromkreisen', ${JSON.stringify(beurteilung)});`);
  const rotInSeite2 = (page) => page.evaluate(() => Object.fromEntries(
    ['Folgende Mängel wurden festgestellt', 'Beurteilung zu den gemessenen Stromkreisen'].map((t) => [t,
      [...document.querySelectorAll('#protokoll .pf-abschnitt')].find((x) => x.querySelector('.pf-abschnitt-titel')?.textContent === t)
        .querySelectorAll('.pf-fehler').length])));

  await fall('Mängel und Beurteilung (sim-03t): alle Punkte genannt, auf mehrere Zeilen verteilt: nicht rot',
    schreibeSeite2(['SK2: Linksdrehfeld an der CEE-Dose', 'Hutschiene H1 ohne Verbindung zum PE', 'SK1, SK2: Ik unter 1,5 x Ia (2/3-Regel)', 'F3-1 defekt, löst über die Prüftaste nicht aus'], ['Phasenfolge SK2 falsch', 'Kurzschlussstrom SK1/SK2 zu knapp', 'sonst i.O.']),
    async (e, page) => {
      erwarteGleich(JSON.stringify(await rotInSeite2(page)), JSON.stringify({ 'Folgende Mängel wurden festgestellt': 0, 'Beurteilung zu den gemessenen Stromkreisen': 0 }), 'rote Linien');
      erwarteGleich(e.rot, 0, 'rote Felder im ganzen Protokoll');
    },
    'testcase_10');

  // Mit Mängel-Punkten sind die Ergebnis-Kreuze vorgegeben: jeweils die
  // andere Option angekreuzt -> diese vier Gruppen rot.
  await fall('Mängel-Punkte (sim-03t): "Keine Mängel", Plakette Ja, entspricht Regeln Ja: 4 Gruppen rot',
    () => {
      const ab = (t) => [...document.querySelectorAll('#protokoll .pf-abschnitt')].find((x) => x.querySelector('.pf-abschnitt-titel')?.textContent === t);
      ab('Folgende Mängel wurden festgestellt').querySelector('input.pf-feld').value = 'Linksdrehfeld, Hutschiene ohne PE, Ik zu klein, Prüftaste F3-1 defekt';
      ab('Beurteilung zu den gemessenen Stromkreisen').querySelector('input.pf-feld').value = 'Drehfeld SK2 falsch, Ik SK1/SK2 zu knapp';
      for (const g of document.querySelectorAll('#protokoll .pf-cbgroup')) {
        const opts = [...g.querySelectorAll('.pf-cboption')];
        const an = opts.find((o) => o.querySelector('.pf-cb').textContent === '☒');
        if (!an || !['Mängel festgestellt', 'Nein'].includes(an.textContent.replace(/[☐☒]/g, '').trim())) continue;
        opts.forEach((o) => o.querySelector('.pf-cb').click());
      }
    },
    async (e) => erwarteGleich(e.rot, 4, 'rote Gruppen'),
    'testcase_10');

  await fall('Mängel und Beurteilung (sim-03t): ein Punkt fehlt bzw. nur "keine": ganzes Feld rot',
    schreibeSeite2(['SK2: Linksdrehfeld'], ['Keine']),
    async (e, page) => erwarteGleich(JSON.stringify(await rotInSeite2(page)), JSON.stringify({ 'Folgende Mängel wurden festgestellt': 11, 'Beurteilung zu den gemessenen Stromkreisen': 11 }), 'rote Linien'),
    'testcase_10');

  // sim-g0o: Liegt ein Stromkreis im 2/3-Band, sind die Ergebnis-Kreuze auch
  // ohne Mängel-Punkte vorgegeben. Check direkt mit punkte = {} aufgerufen.
  await pruefe('2/3-Regel (sim-g0o): testcase_10 ohne Mängel-Punkte, "Keine Mängel" und Plakette Ja: 4 Gruppen rot; testcase_05 ohne 2/3-Fall: 0', async () => {
    const ergebnis = [];
    for (const testcase of ['testcase_10', 'testcase_05']) {
      const page = await neueSeite(testcase);
      await fuelleRichtig(page);
      ergebnis.push(await page.evaluate(async (tc) => {
        const { pruefeProtokoll, zweiDrittelMangel } = await import('/controller/protokoll_check.js');
        const fahrplan = await (await fetch(`/tests/visuell/${tc}/fahrplan.json`)).json();
        for (const g of document.querySelectorAll('#protokoll .pf-cbgroup')) {
          const opts = [...g.querySelectorAll('.pf-cboption')].filter((o) => o.querySelector('.pf-cb'));
          const text = (o) => o.textContent.replace(/[☐☒]/g, '').trim();
          const ziel = opts.find((o) => ['Keine Mängel festgestellt', 'Ja'].includes(text(o)));
          if (!ziel) continue;
          opts.forEach((o) => { o.querySelector('.pf-cb').textContent = o === ziel ? '☒' : '☐'; });
        }
        return `${tc}:${zweiDrittelMangel(fahrplan)}:${pruefeProtokoll(document.getElementById('protokoll'), { fahrplan, drehstrom: true, punkte: {} }).anzahl}`;
      }, testcase));
      await page.close();
    }
    erwarteGleich(ergebnis.join(' '), 'testcase_10:true:4 testcase_05:false:0', 'Mangel/rote Felder');
  });

  await fall('Zustandsbericht auf Seite 1 nicht angekreuzt: rot', () => {
    const ab = [...document.querySelectorAll('#protokoll .pf-abschnitt')].find((x) => x.querySelector('.pf-abschnitt-titel')?.textContent === 'Abschluss – Auftraggeber');
    [...ab.querySelectorAll('.pf-zeile')].find((z) => z.textContent.includes('Zustandsbericht erhalten')).querySelector('.pf-cb').click();
  }, async (e) => erwarteGleich(e.rot, 1, 'rote Felder'));

  await fall('Seite 2 Prüfer ohne Stuttgart: rot; Auftraggeber-Unterschrift wird nicht geprüft', () => {
    const ab = [...document.querySelectorAll('#protokoll .pf-abschnitt')].find((x) => x.querySelector('.pf-abschnitt-titel')?.textContent === 'Abschluss');
    const z = [...ab.querySelectorAll('.pf-zeile')].find((x) => x.querySelector('.pf-label')?.textContent === 'Ort / Datum / Unterschrift (Prüfer)');
    z.querySelector('input').value = `${new Date().toLocaleDateString('de-DE')} Max Mustermann`;
  }, async (e) => erwarteGleich(e.rot, 1, 'rote Felder'));

  // --- sim-ha0: Findings aus demo_06; seit sim-3jr muss die Anlagenbezeichnung
  // vom Schild im Schaltkasten im Feld stehen (testcase_05: "UV T05"),
  // Zusatztext ist erlaubt, Leerzeichen sind egal.
  const kopffeld = (label) => `[...document.querySelectorAll('#protokoll .pf-zeile')].find((x) => x.querySelector('.pf-label')?.textContent === '${label}').querySelector('input.pf-feld, textarea')`;
  await fall('Anlage: Bezeichnung vom Schild mit Zusatztext richtig, andere Bezeichnung und leer rot (sim-3jr)',
    new Function(`${kopffeld('Anlage')}.value = 'UVT05 Werkstatt';`), async (e, page) => {
      erwarteGleich(e.rot, 0, 'rote Felder mit Zusatztext');
      await page.evaluate(new Function(`${kopffeld('Anlage')}.value = 'A1';`));
      erwarteGleich((await pruefeUeberHandy(page)).rot, 1, 'rote Felder bei A1');
      await page.evaluate(new Function(`${kopffeld('Anlage')}.value = '';`));
      erwarteGleich((await pruefeUeberHandy(page)).rot, 1, 'rote Felder bei leerer Anlage');
    });

  // sim-3jr: testcase_11 hat den Standort Werkstatt (Raum des Verteilers).
  await fall('Standort: Raum aus der Anlage mit Zusatztext richtig, anderer Raum rot (sim-3jr)',
    new Function(`${kopffeld('Standort')}.value = 'Raum Werkstatt, EG';`), async (e, page) => {
      erwarteGleich(e.rot, 0, 'rote Felder bei Raum Werkstatt, EG');
      await page.evaluate(new Function(`${kopffeld('Standort')}.value = 'Büro';`));
      erwarteGleich((await pruefeUeberHandy(page)).rot, 1, 'rote Felder bei Büro');
    }, 'testcase_11');

  // sim-mml: Standort darf beliebigen Text enthalten, muss aber ausgefüllt sein.
  await fall('Standort mit beliebigem Text richtig, leer rot', () => {
    const z = [...document.querySelectorAll('#protokoll .pf-zeile')].find((x) => x.querySelector('.pf-label')?.textContent === 'Standort');
    z.querySelector('input.pf-feld, textarea').value = 'Raum 7, 2. OG';
  }, async (e, page) => {
    erwarteGleich(e.rot, 0, 'rote Felder bei Raum 7, 2. OG');
    await page.evaluate(() => {
      const z = [...document.querySelectorAll('#protokoll .pf-zeile')].find((x) => x.querySelector('.pf-label')?.textContent === 'Standort');
      z.querySelector('input.pf-feld, textarea').value = '';
    });
    erwarteGleich((await pruefeUeberHandy(page)).rot, 1, 'rote Felder bei leerem Standort');
  });

  await fall('Ort ohne Postleitzahl: Seite 1 und Seite 2 richtig, Trennzeichen egal', () => {
    const heute = new Date().toLocaleDateString('de-DE');
    const prueferAb = [...document.querySelectorAll('#protokoll .pf-abschnitt')].find((x) => x.querySelector('.pf-abschnitt-titel')?.textContent === 'Abschluss – Prüfer');
    [...prueferAb.querySelectorAll('.pf-zeile')].find((x) => x.querySelector('.pf-label')?.textContent === 'Ort').querySelector('input').value = 'Stuttgart';
    const ab = [...document.querySelectorAll('#protokoll .pf-abschnitt')].find((x) => x.querySelector('.pf-abschnitt-titel')?.textContent === 'Abschluss');
    [...ab.querySelectorAll('.pf-zeile')].find((x) => x.querySelector('.pf-label')?.textContent === 'Ort / Datum / Unterschrift (Prüfer)')
      .querySelector('input').value = `Stuttgart ${heute} rambo`;
  }, async (e, page) => {
    erwarteGleich(e.rot, 0, 'rote Felder ohne PLZ');
    // Weitere Schreibweisen im kombinierten Feld; ohne Unterschrift rot.
    for (const [vorlage, soll] of [['Stuttgart; {d}; rambo', 0], ['Stuttgart / {d} / rambo', 0], ['70376 Stuttgart, {d}, rambo', 0], ['70376 Stuttgart {d}', 1]]) {
      await page.evaluate((v) => {
        const ab = [...document.querySelectorAll('#protokoll .pf-abschnitt')].find((x) => x.querySelector('.pf-abschnitt-titel')?.textContent === 'Abschluss');
        [...ab.querySelectorAll('.pf-zeile')].find((x) => x.querySelector('.pf-label')?.textContent === 'Ort / Datum / Unterschrift (Prüfer)')
          .querySelector('input').value = v.replace('{d}', new Date().toLocaleDateString('de-DE'));
      }, vorlage);
      erwarteGleich((await pruefeUeberHandy(page)).rot, soll, `rote Felder bei "${vorlage}"`);
    }
  });

  await fall('Rechtsdrehfeld leer bei Anlage mit Drehstromsteckdose: rot', () => {
    const z = [...document.querySelectorAll('#protokoll .pf-tabelle tr')].find((x) => x.cells[0]?.textContent === 'Rechtsdrehfeld (Drehstromsteckdosen)');
    z.querySelectorAll('.pf-cb')[0].click();
  }, async (e) => erwarteGleich(e.rot, 2, 'rote Kästchen'));

  await fall('Rechtsdrehfeld leer bei Anlage ohne Drehstrom-Endstelle (testcase_01): nicht rot', () => {
    const z = [...document.querySelectorAll('#protokoll .pf-tabelle tr')].find((x) => x.cells[0]?.textContent === 'Rechtsdrehfeld (Drehstromsteckdosen)');
    z.querySelectorAll('.pf-cb')[0].click();
  }, async (e) => erwarteGleich(e.rot, 0, 'rote Felder'), 'testcase_01');

  await pruefe('hatDrehstromEndstelle: testcase_05 und _06 ja, testcase_01 nein', async () => {
    const page = await neueSeite();
    const ergebnis = await page.evaluate(async () => {
      const { hatDrehstromEndstelle } = await import('/model/protokoll_soll.js');
      const lade = async (tc) => (await fetch(`/tests/visuell/${tc}/anlage.json`)).json();
      return [hatDrehstromEndstelle(await lade('testcase_05')), hatDrehstromEndstelle(await lade('testcase_06')), hatDrehstromEndstelle(await lade('testcase_01')),
        hatDrehstromEndstelle({ hutschienen: [], steckdosen_platzierung: [{ endstelle: '5-polige Anschlussdose' }] })].join();
    });
    erwarteGleich(ergebnis, 'true,true,false,true', 'Drehstrom-Endstelle');
    await page.close();
  });

  // sim-aon: Zeile Hauptleitung (Zeile 2) wird geprüft.
  await fall('Hauptleitung ohne Zs: rot', new Function(`${zelle(2, 10)}.value = '';`), async (e, page) => {
    erwarteGleich(e.rot, 1, 'rote Felder');
    erwarteGleich(await page.evaluate(new Function(`return ${zelle(2, 10)}.classList.contains('pf-fehler');`)), true, 'Zs-Zelle rot');
  });

  await fall('Hauptleitung mit falschem Querschnitt: rot', new Function(`${zelle(2, 4)}.value = '10';`), async (e) => {
    erwarteGleich(e.rot, 1, 'rote Felder');
  });

  await fall('Erneutes Prüfen nach Korrektur: Markierung verschwindet', new Function(`${zelle(3, 12)}.value = '0,99';`), async (e, page) => {
    erwarteGleich(e.rot, 1, 'rote Felder vor Korrektur');
    await page.evaluate(new Function(`${zelle(3, 12)}.value = '0,67';`));
    const nachher = await pruefeUeberHandy(page);
    erwarteGleich(nachher.rot, 0, 'rote Felder nach Korrektur');
  });

  await browser.close();
  server.close();
  process.exit(alleBestanden ? 0 : 1);
}

main().catch((e) => { console.error(e); process.exit(1); });
