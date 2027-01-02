// Führt EINEN Fahrplan-Schritt (aus `fahrplan.json`, siehe ARCHITEKTUR.md
// "Fahrplan-Erstellung") gegen die bereits im Browser laufende App aus -
// Geschwister-Modul zu `tools/messgeraet_steuerung.js`, das dieselben
// Aktionen für Playwright (externe Automatisierung, eigener Browser-
// Kontext) bereitstellt. Hier dagegen: echte DOM-Klick-EVENTS auf dieselben
// SVG-Elemente, die auch ein Mensch anklicken würde - kein separater
// Ausführungspfad, dieselben (bereits bestehenden) Click-Handler reagieren.
//
// WICHTIG: `element.click()` funktioniert hier NICHT - `SVGCircleElement`
// (anders als `HTMLElement`) hat in diesem Browser keine `.click()`-Methode
// (`typeof element.click === 'undefined'`, selbst beim Testen dieses
// Schritts gefunden). Stattdessen wird ein echtes `MouseEvent('click', {
// bubbles: true })` dispatcht - funktioniert für JEDES Element (HTML/SVG
// gleichermaßen), da `addEventListener('click', ...)` (siehe
// view/schaltkasten.js) auf Events reagiert, unabhängig davon, ob sie vom
// Nutzer oder programmatisch ausgelöst wurden.
//
// Kleine Schritte (User-Vorgabe 2026-08-05, "erst gucken ob es prinzipiell
// funktioniert. z.B. replay nur mit messspitzen. dann replay mit
// messspitzen und schraubenzieher."): `messspitzeSetzen`, `schraubeSchalten`,
// `testDruecken`, `drehknopfAufModus`, `hebelSchalten` und jetzt auch
// `stelleEin` implementiert - nur noch `leseWert` wird kommentarlos
// übersprungen (reines Ablesen, kein DOM-Klick nötig - alle Werte stehen
// bereits gleichzeitig im Display, siehe ARCHITEKTUR.md
// "test_fahrplan_ausfuehrung.js").

import { findeAbschnitt, findeZeile, findeTabellenzeile } from './protokoll_check.js';
import { HEUTE } from '../model/protokoll_soll.js';

function klicke(element) {
  element?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
}

// `endstelle` ("Reihe-Spalte", siehe view/steckdosen.js) setzt die Spitze an
// einen Kontakt dieser Endstelle statt im Schaltkasten, `hlakSeite`
// ('eingang'/'abgang', sim-q8h.15) mit `hlakSpalte` ('links' = e1/a3,
// 'rechts' = e2/a4, sim-q8h.20) an die Messfläche dieser Schraube der HLAK.
function messspitzeSetzen({ bauteil, netz, endstelle, hlakSeite, hlakSpalte = 'links' }) {
  if (hlakSeite) {
    klicke(document.querySelector(`#schaltkasten [data-hlak-seite="${hlakSeite}"][data-hlak-spalte="${hlakSpalte}"][data-bauteil="${bauteil}"]`));
    return;
  }
  if (endstelle) {
    const dose = document.querySelector(`#steckdosen [data-endstelle="${endstelle}"]`);
    // Wie ein Mensch: einen geschlossenen Klappdeckel (sim-brg) erst aufklappen.
    klicke(dose?.querySelector('[data-klappdeckel="zu"]'));
    klicke(dose?.querySelector(`[data-netz="${netz}"]`));
    return;
  }
  const teile = ['#schaltkasten svg circle'];
  if (bauteil) teile.push(`[data-bauteil="${bauteil}"]`);
  if (netz) teile.push(`[data-netz="${netz}"]`);
  klicke(document.querySelector(teile.join('')));
}

// Zwei Klicks, genau wie ein Mensch (und wie `tools/messgeraet_steuerung.js`s
// gleichnamige Playwright-Funktion): erst das Schraubendreher-Werkzeug
// "aufnehmen", dann die Ziel-Schraube treffen. WICHTIG: der Klick-Listener
// des Werkzeugs sitzt auf der inneren `<g>` (siehe view/schraubendreher.js),
// NICHT auf dem äußeren `<svg>` - ein Klick-Event auf das `<svg>` selbst
// würde NICHT zur `<g>` "runterbubbeln" (Events bubbeln nur zu Vorfahren des
// tatsächlichen Ziels, nie zu Nachfahren) und den Listener deshalb nicht
// auslösen (selbst beim Umsetzen dieses Schritts gefunden).
//
// Die Ziel-Schraube wird wie in `messgeraet_steuerung.js` per exaktem
// Abgleich gegen `data-netz` ODER (gesplittet) `data-netz-weitere` gesucht,
// nicht per CSS-Teilstring-Selektor (`*=`) - sonst würden geteilte
// Schrauben (z.B. ein RCD-Ausgang, der zwei LS versorgt, siehe
// ARCHITEKTUR.md "schraubeSchalten()") falsch oder gar nicht gefunden, bzw.
// ein Netz wie "N41" fälschlich auch "N410" treffen.
function schraubeSchalten(bauteil, netz) {
  klicke(document.querySelector('#schraubendreher svg g'));

  const kandidaten = document.querySelectorAll(`#schaltkasten svg circle[data-bauteil="${bauteil}"]`);
  const ziel = [...kandidaten].find((kreis) => {
    const weitere = kreis.getAttribute('data-netz-weitere')?.split(',') ?? [];
    return kreis.getAttribute('data-netz') === netz || weitere.includes(netz);
  });
  klicke(ziel);
}

// Wie `tools/messgeraet_steuerung.js`s gleichnamige Playwright-Funktion
// (`page.getByText('TEST', {exact:true}).click()`): der Klick-Listener
// sitzt in `view/messgeraet.js` auf der `<g>`, die u.a. den TEST-Text
// enthält (`testGruppe`, kein eigenes ID/Data-Attribut) - hier deshalb über
// den exakten Textinhalt gesucht (analog zu Playwright `getByText`), ein
// Klick auf das gefundene `<text>` bubbelt zur `<g>` hoch (siehe
// `schraubeSchalten()` oben zum selben Bubbling-Prinzip).
function testDruecken() {
  const text = [...document.querySelectorAll('#messgeraet svg text')].find((t) => t.textContent === 'TEST');
  klicke(text);
}

// Reihenfolge wie am echten Gerät (kein Zurückdrehen), 1:1 aus
// `tools/messgeraet_steuerung.js`s gleichnamiger Konstante übernommen.
const MODUS_REIHENFOLGE = ['RLOW', 'RISO', 'ZI', 'ZS', 'FI/RCD', 'V~'];

// Rückwärts-Tabelle Rotationswinkel -> Modus, 1:1 aus `view/messgeraet.js`s
// `DREHKNOPF_POSITIONEN`-Winkeln übernommen (dort nicht exportiert, deshalb
// hier als eigene, kleine Kopie gepflegt).
const WINKEL_ZU_MODUS = { '-160': 'RLOW', '-110': 'RISO', '-70': 'ZI', '-30': 'ZS', '5': 'FI/RCD', '65': 'V~' };

// Liest den AKTUELL eingestellten Modus direkt aus dem Rotations-Winkel des
// Drehknopf-Griffs, NICHT aus dem angezeigten Zone-1-Titel/Label - der
// wechselt per ▲/▼ zwischen `titel` ("Durchgang") und `label` ("R LOW") und
// ist bei RISO zudem wortgleich mit dem festen Ring-Label "R ISO"
// (`zeichneDrehknopf()` zeichnet das für JEDEN Modus, nicht nur den aktuell
// gewählten) - über zwei mögliche Textquellen mit potentieller Dopplung
// zuverlässig auf den aktuellen Modus zu schließen wäre unnötig fragil. Der
// Rotationswinkel des Griffs ist dagegen immer eindeutig ein einziger Wert.
// `null`, wenn der Drehknopf (noch) nicht im DOM gefunden wird.
function aktuellerModus() {
  const kreis = document.querySelector('#messgeraet svg circle[fill="#1a1a1a"]');
  const griff = [...(kreis?.parentElement?.children ?? [])].find(
    (el) => el.tagName === 'g' && el.getAttribute('transform')?.startsWith('rotate(')
  );
  const winkel = griff?.getAttribute('transform').match(/rotate\(([-\d.]+)/)?.[1];
  return WINKEL_ZU_MODUS[winkel] ?? null;
}

// Dreht (wie am echten Gerät, kein Zurückdrehen) bis zum Zielmodus - anders
// als `tools/messgeraet_steuerung.js`s gleichnamige Playwright-Funktion OHNE
// eigenen mitgeführten Modus-Zustand: nach jedem Klick wird der tatsächliche
// Modus live aus dem DOM neu gelesen (siehe `aktuellerModus()` oben), statt
// (wie im externen Skript nötig, das die App nicht synchron introspizieren
// kann) blind eine erwartete Zyklus-Position mitzuzählen - hier robuster,
// weil kein zweiter, potentiell abweichender Zustand entstehen kann.
function drehknopfAufModus(zielModus) {
  if (!MODUS_REIHENFOLGE.includes(zielModus)) return;
  const kreis = document.querySelector('#messgeraet svg circle[fill="#1a1a1a"]');
  // Sicherheitsgrenze gegen Endlosschleife, falls `aktuellerModus()` aus
  // irgendeinem Grund dauerhaft `null` liefert (z.B. DOM-Struktur geändert) -
  // ein voller Zyklus braucht höchstens `MODUS_REIHENFOLGE.length` Klicks.
  for (let i = 0; i < MODUS_REIHENFOLGE.length && aktuellerModus() !== zielModus; i++) {
    klicke(kreis);
  }
}

// Findet den Hebel eines Bauteils über die Nähe (2D-Distanz) zu dessen
// eigener Schraube - 1:1 dieselbe Idee wie `tools/messgeraet_steuerung.js`s
// gleichnamige Funktion (dort per `boundingBox()`, hier per
// `getBoundingClientRect()`, da wir direkt im selben DOM stehen statt über
// Playwright-Locators zu gehen). Der Hebel selbst trägt kein
// `data-bauteil`-Attribut (siehe `zeichneSchalter()` in
// `view/schaltkasten.js`), deshalb die Umwegsuche über die räumlich
// nächstgelegene klickbare `<g>` (`style.cursor === 'pointer'`).
function findeHebel(bauteilName) {
  // Eindeutig über data-schalter (sim-024); die Nähe-Suche unten bleibt nur
  // als Rückfall.
  const eindeutig = document.querySelector(`#schaltkasten svg g[data-schalter="${bauteilName}"]`);
  if (eindeutig) return eindeutig;
  const kreis = document.querySelector(`#schaltkasten svg circle[data-bauteil="${bauteilName}"]`);
  if (!kreis) return null;
  const kreisBox = kreis.getBoundingClientRect();
  const kreisCx = kreisBox.x + kreisBox.width / 2;
  const kreisCy = kreisBox.y + kreisBox.height / 2;
  const handles = [...document.querySelectorAll('#schaltkasten svg g')].filter((g) => g.style.cursor === 'pointer');

  let bester = null;
  let besteDistanz = Infinity;
  for (const handle of handles) {
    const box = handle.getBoundingClientRect();
    if (!box.width && !box.height) continue;
    const distanz = Math.hypot((box.x + box.width / 2) - kreisCx, (box.y + box.height / 2) - kreisCy);
    if (distanz < besteDistanz) { besteDistanz = distanz; bester = handle; }
  }
  return bester;
}

function hebelSchalten(bauteilName) {
  klicke(findeHebel(bauteilName));
}

// Prüftaste T eines RCD (sim-q3h), gefunden über ihr data-prueftaste-Attribut.
function pruefTasteDruecken(rcdName) {
  klicke(document.querySelector(`#schaltkasten svg g[data-prueftaste="${rcdName}"] rect`));
}

// Wertelisten je Settable-Feld, 1:1 aus `tools/messgeraet_steuerung.js`
// übernommen (dort wiederum identisch zu den entsprechenden `const`-Arrays
// in `controller/app.js`, siehe ARCHITEKTUR.md "Messgerät: Settable/
// Readable-Referenz"). Nur LISTEN-basierte Felder - freie Zahlenwerte
// (`kalibrierterWiderstand`/`grenzwiderstand`/`spannungsfall`) kommen in
// KEINEM der sechs echten Fahrpläne vor (nachgeprüft 2026-08-06) und sind
// deshalb vorerst nicht implementiert (kleine Schritte).
const FELD_WERTELISTEN = {
  pruefspannung: ['50V', '100V', '250V', '500V', '1000V'],
  lsTyp: ['B', 'C', 'D', 'K', 'Z', 'L', 'U', 'NV', 'gG'],
  bemessungsstrom: ['6A', '10A', '13A', '16A', '20A', '25A', '32A', '35A', '40A', '50A', '63A', '80A', '100A', '125A'],
  abschaltzeit: ['35ms', '70ms', '0,1s', '0,2s', '0,4s', '1s', '5s'],
  stdLow: ['Std', 'Low'],
  fehlerstrom: ['10mA', '30mA', '100mA', '300mA', '500mA'],
  typ: ['AC', 'A', 'F', 'B', 'B+']
};

// Alle aktuell sichtbaren Zone-1-Felder (Titel + titelWerte + ggf.
// titelWertRechts, siehe zeichneDisplay() in view/messgeraet.js) in
// DOM-Reihenfolge = Zonen-Reihenfolge (Index 0 = Titel, Index i = i-tes
// per ◄►-Taste erreichbares Feld) - erkennbar an ihrer eigenen Schriftart
// ('Courier New'), die NUR diese Felder verwenden (Tasten wie TEST/◄►/▲/▼
// nutzen die Standard-Schrift des restlichen SVG).
function zoneFelder() {
  return [...document.querySelectorAll('#messgeraet svg text')].filter((t) => t.getAttribute('font-family')?.includes('Courier'));
}

// Aktuell AUSGEWÄHLTE Zone (weißer Text auf schwarzem Kästchen, siehe
// zeichneTitelFeld()s `invers`-Parameter) - `-1`, falls aus irgendeinem
// Grund keine gefunden wird.
function aktuelleZone(felder) {
  return felder.findIndex((t) => t.getAttribute('fill') === '#ffffff');
}

// Ansicht umschalten (z.B. ZI <-> ΔU): Titel (Zone 0) auswählen, dann ▲ -
// wie `wechsleAnsicht()` in tools/messgeraet_steuerung.js.
function wechsleAnsicht() {
  let felder = zoneFelder();
  for (let i = 0; i < felder.length && aktuelleZone(felder) !== 0; i++) {
    klicke([...document.querySelectorAll('#messgeraet svg text')].find((t) => t.textContent === '◄►'));
    felder = zoneFelder();
  }
  klicke([...document.querySelectorAll('#messgeraet svg text')].find((t) => t.textContent === '▲'));
}

function calDruecken() {
  klicke([...document.querySelectorAll('#messgeraet svg text')].find((t) => t.textContent === 'CAL'));
}

// `feld` = Schlüssel aus FELD_WERTELISTEN (bei fester Werteliste ist `wert`
// einer der Listeneinträge, exakter String, z.B. "C" oder "20A"). Anders
// als `tools/messgeraet_steuerung.js`s gleichnamige Playwright-Funktion
// (dort Zone-Nummern hart pro Modus/Ansicht in MESSGERAET_MODI hinterlegt,
// weil ein externes Skript den Zustand nicht synchron introspizieren kann)
// wird die ZIEL-ZONE hier live gesucht: die Zone, deren AKTUELLER Text zur
// Werteliste dieses Felds gehört - robuster, weil unabhängig von der
// gerade aktiven Ansicht (z.B. ZI "standard" vs. "ΔU") und ohne eigene
// Zone-Tabelle. Kein Fund (Feld in dieser Ansicht nicht sichtbar/settable,
// oder freier Zahlenwert - siehe FELD_WERTELISTEN oben) -> No-op.
// Freie Zahlenwerte (wie MESSGERAET_MODI `schritt` in
// tools/messgeraet_steuerung.js): Zone über die Einheit im Text finden,
// dann ▲/▼ in festen Schritten.
const ZAHL_FELDER = {
  spannungsfall: { einheit: '%', schritt: 0.5 }
};

function stelleZahlEin(feld, wert) {
  const { einheit, schritt } = ZAHL_FELDER[feld];
  const istZahlFeld = (t) => t.textContent.endsWith(einheit) && !Number.isNaN(parseFloat(t.textContent.replace(',', '.')));
  let felder = zoneFelder();
  const zielZoneIndex = felder.findIndex(istZahlFeld);
  if (zielZoneIndex === -1) return;
  for (let i = 0; i < felder.length && aktuelleZone(felder) !== zielZoneIndex; i++) {
    klicke([...document.querySelectorAll('#messgeraet svg text')].find((t) => t.textContent === '◄►'));
    felder = zoneFelder();
  }
  const aktuell = parseFloat(felder[zielZoneIndex].textContent.replace(',', '.'));
  const klicks = Math.round((Number(wert) - aktuell) / schritt);
  const pfeil = klicks > 0 ? '▲' : '▼';
  for (let i = 0; i < Math.abs(klicks); i++) {
    klicke([...document.querySelectorAll('#messgeraet svg text')].find((t) => t.textContent === pfeil));
  }
}

function stelleEin(feld, wert) {
  if (ZAHL_FELDER[feld]) {
    stelleZahlEin(feld, wert);
    return;
  }
  const werteliste = FELD_WERTELISTEN[feld];
  if (!werteliste) return;

  let felder = zoneFelder();
  const zielZoneIndex = felder.findIndex((t) => werteliste.includes(t.textContent));
  if (zielZoneIndex === -1) return;

  // ◄►-Navigation: IMMER vorwärts, zyklisch (wie am echten Gerät, siehe
  // aendereZone() in controller/app.js) - Sicherheitsgrenze wie bei
  // drehknopfAufModus() oben. Nach JEDEM Klick frisch neu aus dem DOM
  // gelesen (nicht die alten `felder`-Referenzen weiterverwendet) - jede
  // Zustandsänderung baut das komplette Messgerät-SVG neu auf
  // (`MessgeraetView.render()`), alte Element-Referenzen sind danach vom
  // DOM losgelöst.
  for (let i = 0; i < felder.length && aktuelleZone(felder) !== zielZoneIndex; i++) {
    klicke([...document.querySelectorAll('#messgeraet svg text')].find((t) => t.textContent === '◄►'));
    felder = zoneFelder();
  }

  // ▲/▼-Navigation: Werteliste ist NICHT zyklisch (`klemmeIndex()` in
  // controller/app.js klemmt am Anfang/Ende) - Richtung muss deshalb
  // stimmen, kein blindes Vorwärtsklicken wie beim Drehknopf.
  const aktuellerIndex = werteliste.indexOf(felder[zielZoneIndex]?.textContent);
  const zielIndex = werteliste.indexOf(wert);
  if (aktuellerIndex === -1 || zielIndex === -1) return;

  const pfeilSymbol = zielIndex > aktuellerIndex ? '▲' : '▼';
  for (let i = 0; i < Math.abs(zielIndex - aktuellerIndex); i++) {
    klicke([...document.querySelectorAll('#messgeraet svg text')].find((t) => t.textContent === pfeilSymbol));
  }
}

// Prüfprotokoll ausfüllen (sim-nt2), wie die gleichnamigen Funktionen in
// tools/messgeraet_steuerung.js.
function protokollEintragen({ zeile, spalte }, wert) {
  const input = document.querySelector('#protokoll .pf-scroll table')?.rows[zeile]?.cells[spalte]?.querySelector('input');
  if (!input) return;
  input.value = wert;
  input.dispatchEvent(new Event('input', { bubbles: true }));
}

// Setzt das Kreuz nur, wenn es noch fehlt: ein Klick schaltet zwischen leer
// und angekreuzt um (view/protokoll.js), ein schon gesetztes Kreuz (zweiter
// Replay-Durchlauf, vom Benutzer gesetzt) würde sonst wieder entfernt.
function protokollAnkreuzen(punkt, ergebnis = 'i.O.') {
  const zeile = [...document.querySelectorAll('#protokoll .pf-tabelle tr')].find((z) => z.cells[0]?.textContent === punkt);
  const kaestchen = [...(zeile?.querySelectorAll('.pf-cb-zelle .pf-cb') ?? [])];
  const index = ergebnis === 'n.i.O.' ? 1 : 0;
  // Gegenkreuz (z.B. i.O. bei Ergebnis n.i.O.) entfernen, damit das
  // Ergebnis eindeutig ist; das gewünschte Kreuz nur setzen, wenn es fehlt.
  kaestchen.forEach((k, i) => {
    if ((i === index) !== (k.textContent === '☒')) klicke(k);
  });
}

// Ein Feld außerhalb der Messtabelle (sim-ovt, sim-s4j): Kopfdaten, Netz,
// Messgeräte, Prüfpunkte, Prüfergebnis, Abschluss und Seite 2. `ziel` =
// { abschnitt, label }, gesucht wie im Check (Abschnitt über seinen Titel,
// darin die Tabellen- oder Formularzeile über ihr Label; ohne `label` der
// ganze Abschnitt, z.B. die Linien auf Seite 2). `wert`:
//   'i.O.' / 'n.i.O.'  Prüfpunkt-Tabelle: diese Spalte ankreuzen
//   { option }         genau diese Ankreuz-Option der Zeile, die übrigen leer
//   Text oder [Texte]  die Eingabefelder der Reihe nach, HEUTE wird zum Datum
function protokollFeld({ abschnitt: titel, label = null }, wert) {
  const abschnitt = findeAbschnitt(document.getElementById('protokoll'), titel);
  if (!abschnitt) return;
  const tabellenzeile = label === null ? null : findeTabellenzeile(abschnitt, label);
  if (tabellenzeile && (wert === 'i.O.' || wert === 'n.i.O.')) {
    const index = wert === 'n.i.O.' ? 1 : 0;
    [...tabellenzeile.querySelectorAll('.pf-cb-zelle .pf-cb')].forEach((k, i) => {
      if ((i === index) !== (k.textContent === '☒')) klicke(k);
    });
    return;
  }
  const zeile = label === null ? abschnitt : tabellenzeile ?? findeZeile(abschnitt, label);
  if (!zeile) return;
  if (wert?.option !== undefined) {
    for (const option of zeile.querySelectorAll('.pf-cboption')) {
      const kaestchen = option.querySelector('.pf-cb');
      if (!kaestchen) continue;
      const soll = option.textContent.replace(/[☐☒]/g, '').trim() === wert.option;
      if (soll !== (kaestchen.textContent === '☒')) klicke(kaestchen);
    }
    return;
  }
  const heute = new Date().toLocaleDateString('de-DE');
  const felder = [...zeile.querySelectorAll('input.pf-feld, textarea')];
  [wert].flat().forEach((text, i) => {
    if (!felder[i]) return;
    felder[i].value = String(text).replaceAll(HEUTE, heute);
    felder[i].dispatchEvent(new Event('input', { bubbles: true }));
  });
}

export function fuehreSchrittAus(schritt) {
  if (schritt.funktion === 'messspitzeSetzen') {
    messspitzeSetzen(schritt.argumente[0]);
  } else if (schritt.funktion === 'schraubeSchalten') {
    schraubeSchalten(schritt.argumente[0], schritt.argumente[1]);
  } else if (schritt.funktion === 'testDruecken') {
    testDruecken();
  } else if (schritt.funktion === 'drehknopfAufModus') {
    drehknopfAufModus(schritt.argumente[0]);
  } else if (schritt.funktion === 'hebelSchalten') {
    hebelSchalten(schritt.argumente[0]);
  } else if (schritt.funktion === 'pruefTasteDruecken') {
    pruefTasteDruecken(schritt.argumente[0]);
  } else if (schritt.funktion === 'stelleEin') {
    stelleEin(schritt.argumente[0], schritt.argumente[1]);
  } else if (schritt.funktion === 'wechsleAnsicht') {
    wechsleAnsicht();
  } else if (schritt.funktion === 'calDruecken') {
    calDruecken();
  } else if (schritt.funktion === 'protokollEintragen') {
    protokollEintragen(schritt.argumente[0], schritt.argumente[1]);
  } else if (schritt.funktion === 'protokollAnkreuzen') {
    protokollAnkreuzen(schritt.argumente[0], schritt.argumente[1]);
  } else if (schritt.funktion === 'protokollFeld') {
    protokollFeld(schritt.argumente[0], schritt.argumente[1]);
  }
}
