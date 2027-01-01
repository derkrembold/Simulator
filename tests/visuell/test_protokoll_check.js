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

// Füllt das Protokoll vollständig richtig aus (im Browser): alle
// Protokoll-Schritte des Fahrplans, wie das Replay (sim-ovt).
async function fuelleRichtig(page) {
  await page.evaluate(async () => {
    const { fuehreSchrittAus } = await import('/controller/fahrplan_ausfuehrung.js');
    const fahrplan = await (await fetch(new URLSearchParams(location.search).get('anlage').replace('anlage.json', 'fahrplan.json'))).json();
    for (const a of fahrplan.abschnitte) for (const s of a.schritte) {
      if (['protokollEintragen', 'protokollAnkreuzen', 'protokollFeld'].includes(s.funktion)) fuehreSchrittAus(s);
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
        // sim-h3z: Stromart in der Zielbezeichnung.
        stromart: ['RCD1 Typ B: Wechselstrom', 'RCD1 Typ B: Prüfung Wechselstrom', 'rcd1 ac', 'F3-1 ~', 'Wechselstromprüfung',
          'RCD1 Typ B: Gleichstrom', 'RCD1 DC', 'glatter GLEICHSTROM', 'RCD1 =',
          'RCD1 Typ B', '', 'AC/DC', 'Wechselstrom und Gleichstrom', 'Dach, LS1: 2 Steckdosen'].map((t) => String(m.stromart(t))),
        // ~ und = in einer Angabe sind keine Stromart (Review Codex).
        stromartAngabe: ['RCD1 Typ B: Wechselstrom, In=40A', 'AC, In = 40 A', 'Gleichstrom, Imess ~18 mA', 'RCD1 (=)', 'RCD1 ~, In=40A',
          'PV=30 kW', 'In = 40 A', 'Imess ~ 18 mA', 'RCD1 ~ ='].map((t) => String(m.stromart(t))),
        // Zweites Review Codex: Ziffern gehören zum Wort, "Typ = B" ist eine Angabe.
        stromartWort: ['AC1', '1AC', 'RCD1 DC1', '1DC', 'RCD1 Typ = B',
          'Wechselstrom, Typ = B', 'RCD1 ~ Typ B', '= RCD1', 'RCD1: = Typ B', 'Wechselstrom ='].map((t) => String(m.stromart(t))),
        // Entscheidung Mensch: = zwischen zwei Wörtern heißt "ist".
        stromartIst: ['RCD1 = AC', 'RCD1 = Wechselstrom', 'RCD1 = DC', 'RCD1 = Gleichstrom', 'RCD1=AC'].map((t) => String(m.stromart(t))),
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
    await pruefe('stromart: Wechselstrom/AC/~, Gleichstrom/DC/=, übriger Text egal, keine oder beide: null (sim-h3z)', async () => {
      erwarteGleich(ergebnis.stromart.join(), 'AC,AC,AC,AC,AC,DC,DC,DC,DC,null,null,null,null,null', 'Stromart');
      erwarteGleich(ergebnis.stromartAngabe.join(), 'AC,AC,DC,DC,AC,null,null,null,null', 'Angaben mit = oder ~');
      erwarteGleich(ergebnis.stromartWort.join(), 'null,null,null,null,null,AC,AC,DC,DC,null', 'AC1/1DC und Typ = B');
      erwarteGleich(ergebnis.stromartIst.join(), 'AC,AC,DC,DC,AC', 'RCD1 = AC');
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
    if (!e.texte.includes('1 Fehler')) throw new Error(`Handy-Text: ${JSON.stringify(e.texte)}`);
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

  for (const wert of ['', '1', 'Q', 'Q1']) {
    await fall(`Hauptleitung Nr. "${wert}": nicht rot (sim-8ol)`, new Function(`${zelle(2, 0)}.value = ${JSON.stringify(wert)};`), async (e, page) => {
      erwarteGleich(e.rot, 0, 'rote Felder');
      erwarteGleich(await page.evaluate(new Function(`return ${zelle(2, 0)}.classList.contains('pf-fehler');`)), false, 'Nr.-Zelle Hauptleitung nicht rot');
    });
  }

  // sim-q8h.15: Hauptverteilung testcase_15 (SLS, HLAK, RCD und LS im AAR).
  await fall('HV (testcase_15) richtig ausgefüllt: nichts rot', null, async (e) => {
    erwarteGleich(e.rot, 0, 'rote Felder');
    if (!e.texte.includes('Alles richtig')) throw new Error(`Handy-Text: ${JSON.stringify(e.texte)}`);
  }, 'testcase_15');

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

  // sim-mb5: testcase_12 mit Kennzeichen am Gerät und Legende. Zeile 3 F2-1
  // (am Gerät), 4 F2-5 (nur Legende), 5 LS3 und 6 LS5 ohne Kennzeichen (eigenes
  // F2-n), 7 RCBO "-1F3" (freier Text), 8 und 9 RCD Typ B ohne Kennzeichen
  // (eigenes F3-n, in beiden Zeilen dasselbe).
  const nr = (werte) => new Function(Object.entries(werte).map(([z, w]) => `${zelle(Number(z), 0)}.value = '${w}';`).join('\n'));
  const kennzeichenFall = (name, werte, rot) => fall(`Kennzeichen (testcase_12): ${name} (sim-mb5)`, werte ? nr(werte) : null, async (e) => {
    erwarteGleich(e.rot, rot, 'rote Felder');
  }, 'testcase_12');
  await kennzeichenFall('wie im Fahrplan: nichts rot', null, 0);
  await kennzeichenFall('eigene Nummern F2-7 und F2-02 und F3-4 in beiden RCD-Zeilen: nicht rot', { 5: 'F2-7', 6: 'f2.02', 8: 'F3-4', 9: '-F3-04' }, 0);
  await kennzeichenFall('eigenes Kennzeichen gleich einem am Gerät (F2-1): rot', { 5: 'F2-1' }, 1);
  await kennzeichenFall('eigenes Kennzeichen gleich einem der Legende (F2-5): rot', { 5: 'F2-5' }, 1);
  await kennzeichenFall('eigenes Kennzeichen mit falscher Art (F3-9 für einen LS): rot', { 5: 'F3-9' }, 1);
  await kennzeichenFall('eigenes Kennzeichen ohne Form (Küche): rot', { 5: 'Küche' }, 1);
  await kennzeichenFall('zwei LS mit demselben eigenen Kennzeichen: zweiter rot', { 5: 'F2-7', 6: 'F2-7' }, 1);
  await kennzeichenFall('RCD Typ B mit verschiedenen eigenen Kennzeichen in seinen Zeilen: rot', { 8: 'F3-1', 9: 'F3-2' }, 1);
  await kennzeichenFall('Legende nicht übernommen (F2-2 statt F2-5): rot', { 4: 'F2-2', 5: 'F2-7' }, 1);
  await kennzeichenFall('freier Text am Gerät in anderer Schreibweise (1 f3): nicht rot', { 7: '1 f3' }, 0);
  await kennzeichenFall('freier Text am Gerät nicht übernommen (F4-1): rot', { 7: 'F4-1' }, 1);

  // sim-wme: Gibt der Fahrplan ein Ergebnis vor, muss genau dieses angekreuzt
  // sein (testcase_05: Rechtsdrehfeld i.O.).
  await fall('Rechtsdrehfeld n.i.O. statt i.O. (Fahrplan sagt i.O.): beide Kästchen rot (sim-wme)', () => {
    const z = [...document.querySelectorAll('#protokoll .pf-tabelle tr')].find((x) => x.cells[0]?.textContent === 'Rechtsdrehfeld (Drehstromsteckdosen)');
    z.querySelectorAll('.pf-cb').forEach((cb) => cb.click());
  }, async (e) => {
    erwarteGleich(e.rot, 2, 'rote Felder');
    // sim-1k4: beide Kästchen rot, aber ein Fehler.
    if (!e.texte.includes('1 Fehler')) throw new Error(`Handy-Text: ${JSON.stringify(e.texte)}`);
  });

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
    erwarteGleich(rot, '1,0', 'Fehler mit i.O. bzw. n.i.O.');
    await page.close();
  });

  // sim-18i (Review Codex): Ohne Fahrplan-Vorgabe kommt das Soll für die drei
  // berechneten Besichtigen-Punkte aus der Anlage (besichtigungSoll()). Ein
  // n.i.O. aus der Anlage macht ein i.O.-Kreuz rot.
  await pruefe('Check ohne Fahrplan-Vorgabe: Soll für Auswahl der Betriebsmittel aus der Anlage, i.O. statt n.i.O. rot (sim-18i)', async () => {
    const page = await neueSeite();
    await fuelleRichtig(page);
    const rot = await page.evaluate(async () => {
      const { pruefeProtokoll } = await import('/controller/protokoll_check.js');
      const fahrplan = await (await fetch('/tests/visuell/testcase_05/fahrplan.json')).json();
      for (const a of fahrplan.abschnitte) a.schritte = a.schritte.filter((s) => !(s.funktion === 'protokollAnkreuzen' && s.argumente[0] === 'Auswahl der Betriebsmittel'));
      const zeile = [...document.querySelectorAll('#protokoll .pf-tabelle tr')].find((x) => x.cells[0]?.textContent === 'Auswahl der Betriebsmittel');
      const ergebnis = [];
      ergebnis.push(pruefeProtokoll(document.getElementById('protokoll'), { fahrplan }).anzahl);
      ergebnis.push(pruefeProtokoll(document.getElementById('protokoll'), { fahrplan, besichtigung: { 'Auswahl der Betriebsmittel': 'n.i.O.' } }).anzahl);
      zeile.querySelectorAll('.pf-cb').forEach((cb) => cb.click());
      ergebnis.push(pruefeProtokoll(document.getElementById('protokoll'), { fahrplan, besichtigung: { 'Auswahl der Betriebsmittel': 'n.i.O.' } }).anzahl);
      return ergebnis.join();
    });
    erwarteGleich(rot, '0,1,0', 'Fehler ohne Soll, Soll n.i.O. mit i.O.-Kreuz, Soll n.i.O. mit n.i.O.-Kreuz');
    await page.close();
  });

  // sim-iw3: Sagt der Fahrplan FI-Schutzschalter (RCD) n.i.O. (defekte
  // Prüftaste), ist n.i.O. mit "Mängel festgestellt" und Plakette "Nein"
  // richtig.
  await pruefe('Fahrplan sagt FI-Schutzschalter (RCD) n.i.O.: n.i.O. angekreuzt, Mängel festgestellt, Plakette Nein: nicht rot (sim-iw3)', async () => {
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
      const mitIo = pruefeProtokoll(wurzel, { fahrplan }).anzahl;
      z.querySelectorAll('.pf-cb').forEach((cb) => cb.click());
      return [vorher, mitIo, pruefeProtokoll(wurzel, { fahrplan }).anzahl].join();
    });
    erwarteGleich(rot, '0,1,0', 'Fehler: Fahrplan i.O., Fahrplan n.i.O. mit i.O., mit n.i.O.');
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

  // sim-h3z: Stromart in der Zielbezeichnung der beiden Zeilen, für RCD
  // (testcase_04, F3-1) und RCBO Typ B (testcase_11, F4-2).
  const typB = (kz, code) => new Function(`
    const zeilen = [...document.querySelector('#protokoll .pf-scroll table').rows]
      .filter((z) => z.cells[0]?.querySelector('input')?.value === '${kz}' && /Wechselstrom|Gleichstrom/.test(z.cells[1].querySelector('input').value))
      .map((z) => [...z.cells].map((c) => c.querySelector('input')));
    if (zeilen.length !== 2) throw new Error('Typ-B-Zeilen: ' + zeilen.length);
    const [ac, dc] = zeilen;
    const tausche = (x, y) => { const t = x.value; x.value = y.value; y.value = t; };
    ${code}`);
  for (const [anlage, kz] of [['testcase_04', 'F3-1'], ['testcase_11', 'F4-2']]) {
    const stromartFall = (name, code, rot) => fall(`Typ B ${kz}: ${name} (sim-h3z)`, typB(kz, code), async (e, page) => {
      erwarteGleich(e.rot, rot, 'rote Felder');
      const zielRot = await page.evaluate(() => [...document.querySelectorAll('#protokoll .pf-scroll table tr')]
        .filter((z) => z.cells[1]?.querySelector('input')?.classList.contains('pf-fehler')).length);
      erwarteGleich(zielRot, rot, 'rote Zielbezeichnungen');
    }, anlage);
    await stromartFall('Stromart vertauscht, beide Zielbezeichnungen rot', 'tausche(ac[1], dc[1]);', 2);
    await stromartFall('AC und DC statt der Wörter, mit "Prüfung": nicht rot', "ac[1].value = 'Prüfung AC'; dc[1].value = 'prüfung dc';", 0);
    await stromartFall('Zeilen in anderer Reihenfolge: nicht rot', 'ac.forEach((x, i) => { if (x) tausche(x, dc[i]); });', 0);
    await stromartFall('Zusatzangabe mit "=": nicht rot', "ac[1].value = 'Wechselstrom, In=40A'; dc[1].value = 'DC, In = 40 A';", 0);
    await stromartFall('Stromart fehlt in einer Zeile: rot', "dc[1].value = 'RCD1 Typ B';", 1);
    await stromartFall('beide Stromarten in einer Zeile: rot', "ac[1].value = 'Wechselstrom/Gleichstrom';", 1);
  }

  // Protokoll richtig ausfüllen, dann gegen einen geänderten Fahrplan prüfen:
  // `aendern(zeilen, feld)` im Browser, zeilen = Sollwerte { zeile: { spalte: Schritt } },
  // feld(zeile, spalte) = Eingabefeld. Liefert die Anzahl roter Felder.
  const mitGeaendertemFahrplan = async (testcase, aendern) => {
    const page = await neueSeite(testcase);
    await fuelleRichtig(page);
    const rot = await page.evaluate(new Function('pfad', `return (async () => {
      const { pruefeProtokoll } = await import('/controller/protokoll_check.js');
      const anlage = await (await fetch(pfad + '/anlage.json')).json();
      const { anlageWerte } = await import('/model/protokoll_soll.js');
      const fahrplan = await (await fetch(pfad + '/fahrplan.json')).json();
      const zeilen = {};
      for (const a of fahrplan.abschnitte) for (const s of a.schritte) {
        if (s.funktion !== 'protokollEintragen') continue;
        const { zeile, spalte } = s.argumente[0];
        (zeilen[zeile] ??= {})[spalte] = s;
      }
      const feld = (zeile, spalte) => document.querySelector('#protokoll .pf-scroll table').rows[zeile].cells[spalte].querySelector('input');
      const wurzel = document.getElementById('protokoll');
      const zaehle = () => { pruefeProtokoll(wurzel, { fahrplan, anlage: anlageWerte(anlage) }); return wurzel.querySelectorAll('.pf-scroll table .pf-fehler').length; };
      return (${aendern.toString()})(zeilen, feld, zaehle);
    })();`), `/tests/visuell/${testcase}`);
    await page.close();
    return rot;
  };

  // Review Codex an sim-mb5: Ein festes Kennzeichen aus bloßen Ziffern ("42")
  // muss genau so dastehen; nur die Zeile Hauptleitung verlangt bloß einen Eintrag.
  await pruefe('Festes Kennzeichen 42 am Gerät: falsch rot, 42 und " 42 " nicht rot (sim-mb5, Review Codex)', async () => {
    const rot = (eintrag) => mitGeaendertemFahrplan('testcase_12', new Function('zeilen', 'feld', 'zaehle', `
      zeilen[3][0].argumente[1] = '42';
      feld(3, 0).value = ${JSON.stringify(eintrag)};
      return zaehle();`));
    erwarteGleich(await rot('falsch'), 1, 'rote Felder bei "falsch"');
    erwarteGleich(await rot('F2-1'), 1, 'rote Felder bei "F2-1"');
    erwarteGleich(await rot('42'), 0, 'rote Felder bei "42"');
    erwarteGleich(await rot(' 42 '), 0, 'rote Felder bei " 42 "');
  });

  await pruefe('Stromart nur bei Typ B: Zielbezeichnung mit "AC" oder "=" in anderen Zeilen bleibt frei (sim-h3z, Review Codex)', async () => {
    const rot = await mitGeaendertemFahrplan('testcase_11', (zeilen, feld, zaehle) => {
      // Zeile 3: RCBO Typ A, Zeile 5: LS hinter RCD.
      zeilen[3][1].argumente[1] = 'AC-Ladepunkt';
      zeilen[5][1].argumente[1] = 'LS3 =';
      feld(3, 1).value = 'Garage';
      feld(5, 1).value = 'Küche, Wechselstrom';
      return zaehle();
    });
    erwarteGleich(rot, 0, 'rote Felder in der Messtabelle');
  });

  await pruefe('Typ B mit gleichen AC- und DC-Werten: Zeilen in anderer Reihenfolge nicht rot, doppelte Stromart rot (sim-h3z)', async () => {
    const rot = await mitGeaendertemFahrplan('testcase_04', (zeilen, feld, zaehle) => {
      const [ac, dc] = Object.keys(zeilen).filter((z) => /^RCD1 Typ B/.test(zeilen[z][1]?.argumente[1] ?? ''));
      for (const spalte of [14, 15, 16, 17, 18]) {
        zeilen[dc][spalte].argumente[1] = zeilen[ac][spalte].argumente[1];
        feld(dc, spalte).value = feld(ac, spalte).value;
      }
      const ergebnis = [zaehle()];
      const t = feld(ac, 1).value;
      feld(ac, 1).value = feld(dc, 1).value;
      feld(dc, 1).value = t;
      ergebnis.push(zaehle());
      feld(ac, 1).value = feld(dc, 1).value;
      ergebnis.push(zaehle());
      return ergebnis.join();
    });
    erwarteGleich(rot, '0,0,1', 'rote Felder: wie Fahrplan, Reihenfolge getauscht, beide Wechselstrom');
  });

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

  // sim-dor: An der UV gibt es keinen zusätzlichen örtlichen Potentialausgleich.
  // Leer ist richtig (siehe 'Richtig ausgefüllt'), jedes Kreuz ein Fehler.
  for (const [name, spalte] of [['i.O.', 0], ['n.i.O.', 1]]) {
    await fall(`Zusätzl. örtl. Potentialausgleich ${name} angekreuzt: rot, ein Fehler (sim-dor)`, new Function(`
      const z = [...document.querySelectorAll('#protokoll .pf-tabelle tr')].find((x) => x.cells[0]?.textContent === 'Zusätzl. örtl. Potentialausgleich');
      z.querySelectorAll('.pf-cb')[${spalte}].click();`), async (e) => {
      erwarteGleich(e.rot, 2, 'rote Kästchen (beide der Zeile)');
      if (!e.texte.includes('1 Fehler')) throw new Error(`Handy-Text: ${JSON.stringify(e.texte)}`);
    });
  }

  // Seite 2 (sim-s4j): ohne Punkte darf die Tabelle leer bleiben oder Text
  // haben; mit Punkten (testcase_10) ist sie leer rot.
  const seite2 = (titel, text) => new Function(`
    for (const t of [].concat(${JSON.stringify(titel)})) {
      const ab = [...document.querySelectorAll('#protokoll .pf-abschnitt')].find((x) => x.querySelector('.pf-abschnitt-titel')?.textContent === t);
      ab.querySelectorAll('input').forEach((i, n) => { i.value = n === 0 ? ${JSON.stringify(text)} : ''; });
    }`);
  await fall('Seite 2 ohne Punkte: Mängel und Beurteilung leer nicht rot (sim-s4j)',
    seite2(['Folgende Mängel wurden festgestellt', 'Beurteilung zu den gemessenen Stromkreisen'], ''),
    async (e) => erwarteGleich(e.rot, 0, 'rote Felder'));
  await fall('Seite 2 ohne Punkte: beliebiger Text nicht rot (sim-s4j)', seite2('Folgende Mängel wurden festgestellt', 'Kennzeichnung fehlt'),
    async (e) => erwarteGleich(e.rot, 0, 'rote Felder'));
  await fall('Seite 2 mit Punkten (testcase_10): Mängel leer rot', seite2('Folgende Mängel wurden festgestellt', ''),
    async (e) => {
      erwarteGleich(e.rot, 11, 'rote Linien (alle 11 der leeren Mängel-Tabelle)');
      // sim-1k4: je fehlender Punkt ein Fehler, testcase_10 erwartet vier Mängel.
      if (!e.texte.includes('4 Fehler')) throw new Error(`Handy-Text: ${JSON.stringify(e.texte)}`);
    }, 'testcase_10');
  await fall('Seite 2 mit Punkten (testcase_10): Mängel und Beurteilung leer: 4 + 2 Fehler (sim-1k4)',
    seite2(['Folgende Mängel wurden festgestellt', 'Beurteilung zu den gemessenen Stromkreisen'], ''),
    async (e) => {
      erwarteGleich(e.rot, 22, 'rote Linien (beide Tabellen)');
      if (!e.texte.includes('6 Fehler')) throw new Error(`Handy-Text: ${JSON.stringify(e.texte)}`);
    }, 'testcase_10');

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
  await fall('Mängel (sim-1k4): zwei von vier Punkten genannt: ganze Tabelle rot, zwei Fehler',
    schreibeSeite2(['SK2: Linksdrehfeld an der CEE-Dose', 'Hutschiene H1 ohne Verbindung zum PE'], ['Phasenfolge SK2 falsch', 'Kurzschlussstrom SK1/SK2 zu knapp']),
    async (e, page) => {
      erwarteGleich(JSON.stringify(await rotInSeite2(page)), JSON.stringify({ 'Folgende Mängel wurden festgestellt': 11, 'Beurteilung zu den gemessenen Stromkreisen': 0 }), 'rote Linien');
      if (!e.texte.includes('2 Fehler')) throw new Error(`Handy-Text: ${JSON.stringify(e.texte)}`);
    },
    'testcase_10');

  // sim-2ax (Review Codex): Schlüsselwort aus Teilen mit " + ", alle Teile
  // müssen im Text stehen; "B+" ohne Leerzeichen bleibt ein Wort.
  await pruefe('Schlüsselwörter aus Teilen (sim-2ax): Dose + Beschriftung verlangt beides', async () => {
    const page = await neueSeite();
    const ergebnis = await page.evaluate(async () => {
      const { passtSchluesselwort: p } = await import('/controller/protokoll_check.js');
      return [
        p('Steckdosen ohne Beschriftung', 'Steckdose + Beschriftung'), p('Beschriftung an der Dose fehlt', 'Dose + Beschriftung'),
        p('RCD Typ B+ fehlt', 'B+'), p('Drehfeld links', 'Drehfeld'),
        // falsch:
        p('Beschriftung Schaltkasten fehlt', 'Dose + Beschriftung'), p('Steckdose defekt', 'Dose + Beschriftung'),
        // sim-6bp: alle Teile in derselben Zeile; ohne Teile über Zeilen hinweg wie bisher
        p('Drehfeld links\nLS ohne Schild, Dose i.O.', 'LS + Schild'),
        p('Leitungsschutzschalter F1 defekt\nDose ohne Schild', 'Leitungsschutzschalter + Schild'),
        p('Dose defekt\r\nBeschriftung fehlt', 'Dose + Beschriftung'),
        p('Phasenfolge falsch\nDrehfeld links', 'Drehfeld')
      ].join();
    });
    erwarteGleich(ergebnis, 'true,true,true,true,false,false,true,false,false,true', 'Ergebnisse');
    await page.close();
  });

  // testcase_12 erwartet unter Mängel "Kennzeichnung Dosen" (Dose bzw.
  // Steckdose zusammen mit Kennzeichnung, Beschriftung oder Schild).
  await fall('Dosen-Punkt (sim-2ax): "Steckdosen ohne Kennzeichnung" nicht rot',
    schreibeSeite2(['Steckdosen ohne Kennzeichnung, eine falsch beschriftet'], []),
    async (e, page) => erwarteGleich((await rotInSeite2(page))['Folgende Mängel wurden festgestellt'], 0, 'rote Linien Mängel'),
    'testcase_12');
  await fall('Dosen-Punkt (sim-2ax, Review Codex): "Beschriftung Schaltkasten fehlt" rot',
    schreibeSeite2(['Beschriftung Schaltkasten fehlt'], []),
    async (e, page) => erwarteGleich((await rotInSeite2(page))['Folgende Mängel wurden festgestellt'] > 0, true, 'Mängel rot'),
    'testcase_12');
  await fall('Dosen-Punkt (sim-6bp): Dose und Beschriftung auf zwei Linien verteilt rot',
    schreibeSeite2(['Steckdose SK2 defekt', 'Beschriftung Schaltkasten fehlt'], []),
    async (e, page) => erwarteGleich((await rotInSeite2(page))['Folgende Mängel wurden festgestellt'] > 0, true, 'Mängel rot'),
    'testcase_12');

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

  // Die Ergebnis-Kreuze sind auch ohne Mängel-Punkte vorgegeben: bei einem
  // Stromkreis im 2/3-Band (sim-g0o) und, weil die Punkte der Art nio
  // (Dokumentation u.a.) immer n.i.O. sind, bei jeder Anlage (sim-frs.2).
  // Check direkt mit punkte = {} aufgerufen.
  await pruefe('Ohne Mängel-Punkte, "Keine Mängel" und Plakette Ja: 4 Gruppen rot, mit 2/3-Fall (testcase_10) und ohne (testcase_05)', async () => {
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
    erwarteGleich(ergebnis.join(' '), 'testcase_10:true:4 testcase_05:false:4', 'Mangel/rote Felder');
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
