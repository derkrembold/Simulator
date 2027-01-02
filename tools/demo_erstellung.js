// Erzeugt eine Demo-Anlage aus einer einfachen Anforderung (demos/demo_NN/anforderung.md,
// Vorlage: demos/anforderung_vorlage.md).
//
// Aufruf:
//   node tools/demo_erstellung.js <demo> --neu     legt demos/<demo>/anforderung.md aus der Vorlage an
//   node tools/demo_erstellung.js <demo>           erzeugt alles aus demos/<demo>/anforderung.md
//   node tools/demo_erstellung.js <demo> --nur-modell
//                                                  nur netzplan.md, bauteile.md, anlage.json, graph.json
//   node tools/demo_erstellung.js testcase_NN      erzeugt einen Testcase neu, der aus einer Demo entstanden ist
//                                                  (tests/visuell/testcase_NN/anforderung.md)
//
// Schritte: Anforderung prüfen -> netzplan.md + bauteile.md schreiben -> generate_anlage.js
// (anlage.json, graph.json) -> Verdrahtungsprüfung gegen das gerenderte Bild -> fahrplan.json
// + pruefprotokoll.pdf -> fahrplan.pdf. Siehe docs/ARCHITEKTUR.md, Abschnitt Entwickler-Skills.

const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const generator = require('../tests/visuell/generate_anlage.js');
const { passtKennzeichen, dosenSchildMaengel, dosenMangelPunkt } = require('../model/kennzeichen.js');
const { DOSEN_MIT_KLAPPDECKEL, fehlendeKlappdeckel, schutzartMangelPunkt } = require('../model/besichtigungsregeln.js');

const PROJEKT_ROOT = path.resolve(__dirname, '..');
const DEMOS_ORDNER = path.join(PROJEKT_ROOT, 'demos');
const VORLAGE = path.join(DEMOS_ORDNER, 'anforderung_vorlage.md');
const VORLAGE_HV = path.join(DEMOS_ORDNER, 'anforderung_vorlage_hv.md');
const TESTCASES_ORDNER = path.join(PROJEKT_ROOT, 'tests', 'visuell');

const MAX_TE_PRO_HUTSCHIENE = 16;
const LINIEN_SEITE_2 = 11;
const FARBE = { L1: 'schwarz', L2: 'braun', L3: 'grau', N: 'blau', PE: 'gn-ge' };

const ERLAUBT = {
  netzform: ['TN-S', 'TN-C-S', 'TT'],
  hauptschalterPole: [2, 3],
  rcdPole: [2, 4],
  rcdTyp: ['AC', 'A', 'F', 'B', 'B+'],
  fehlerstrom: [10, 30, 100, 300, 500],
  rcdNennstrom: [16, 25, 40, 63, 80, 100, 125],
  lsPole: [1, 3],
  lsCharakteristik: ['B', 'C', 'D', 'K', 'Z'],
  lsNennstrom: [6, 10, 13, 16, 20, 25, 32, 35, 40, 50, 63],
  phase: ['L1', 'L2', 'L3'],
  endstelleEinphasig: ['Steckdose', 'Lichtauslass'],
  endstelleDreiphasig: ['Drehstromsteckdose', '5-polige Anschlussdose', '5-poliger Kabelabzweigkasten'],
  janein: ['ja', 'nein'],
  // Schaltvermögen in A, wie auf dem Gerät aufgedruckt (sim-xbq).
  schaltvermoegen: [6000, 10000, 25000],
  // Fehlverdrahtung (sim-frs)
  aderfarbe: ['schwarz', 'braun', 'grau', 'blau', 'gn-ge'],
  querschnitt: [1.5, 2.5, 4, 6, 10, 16, 25],
  kabeltyp: ['NYM-J', 'H07V-K', 'H07V-U']
};

// Kabelart (sim-frs): Einzeladern im Schaltkasten, Mantelleitung von der
// Einspeisung und ab der Reihenklemme zur Dose.
const KABEL_SCHALTKASTEN = 'H07V-K';
// Klemmbereich der Endstellen in mm² (Entscheidung des Menschen, sim-frs;
// Kabelabzweigkasten 6 mm² aus sim-asn): eine dickere Ader passt nicht in die Klemme.
const KLEMMBEREICH = { Steckdose: 2.5, Lichtauslass: 2.5, Drehstromsteckdose: 10, '5-polige Anschlussdose': 4, '5-poliger Kabelabzweigkasten': 6 };
// Anschlussdosen und Kabelabzweigkasten (fester Anschluss): jede Ader steckt
// in der Klemme ihrer Farbe.
const ANSCHLUSSDOSEN = ['Lichtauslass', '5-polige Anschlussdose', '5-poliger Kabelabzweigkasten'];
function klemmbereich(dosenTypen) {
  return Math.min(...dosenTypen.map((t) => KLEMMBEREICH[t] ?? Infinity));
}
const KABEL_LEITUNG = 'NYM-J';

// Endstellen eines Stromkreises (sim-lfi): "Endstelle" ist ein Typ oder eine
// Mischung "Steckdose + Lichtauslass", "Anzahl Dosen" entsprechend eine Zahl
// oder "2 + 1". Liefert die Typen je Dose in Reihenfolge, z.B.
// ['Steckdose', 'Steckdose', 'Lichtauslass'], oder einen Fehlertext.
function dosenTypen(endstelleRoh, dosenRoh) {
  const typen = String(endstelleRoh ?? '').split('+').map((t) => t.trim());
  const anzahlen = String(dosenRoh ?? '').split('+').map((a) => a.trim());
  if (typen.length !== anzahlen.length) {
    return { fehler: `Endstelle "${endstelleRoh}" und Anzahl Dosen "${dosenRoh}" haben unterschiedlich viele Teile` };
  }
  const liste = [];
  for (const [i, typ] of typen.entries()) {
    const anzahl = Number(anzahlen[i]);
    if (!Number.isInteger(anzahl) || anzahl < 1) return { fehler: `Anzahl Dosen "${dosenRoh}" ungültig (je Teil eine Zahl ab 1)` };
    for (let k = 0; k < anzahl; k++) liste.push(typ);
  }
  return { typen: liste };
}

// Leiterquerschnitt (mm²) nach Nennstrom - gilt für Hauptschalterseite und Stromkreise.
function querschnittFuerStrom(ampere) {
  const stufen = [[10, 1.5], [16, 2.5], [25, 4], [32, 6], [50, 10], [63, 16]];
  const treffer = stufen.find(([grenze]) => ampere <= grenze);
  return treffer ? treffer[1] : 25;
}

function naechsterKlemmenQuerschnitt(q) {
  return [4, 6, 10, 16, 25].find((s) => s >= q) ?? q;
}

// --- Anforderung lesen ---

function leseTabelle(abschnitt) {
  const zeilen = abschnitt.split('\n').map((z) => z.trim()).filter((z) => z.startsWith('|'));
  if (zeilen.length < 2) return [];
  const kopf = zeilen[0].split('|').slice(1, -1).map((z) => z.trim());
  return zeilen.slice(2).map((zeile) => {
    const werte = zeile.split('|').slice(1, -1).map((z) => z.trim());
    const obj = {};
    kopf.forEach((k, i) => { obj[k] = werte[i] ?? ''; });
    return obj;
  });
}

// Liest eine Zahl vollständig: "16abc" oder "1,2,3" ergeben null statt einer still abgeschnittenen Zahl.
function zahl(wert) {
  const text = String(wert ?? '').trim();
  if (!/^[+-]?\d+([.,]\d+)?$/.test(text)) return null;
  return parseFloat(text.replace(',', '.'));
}

// Fehlerwiderstände (sim-vdo): leer = kein Fehler, eine Zahl = erster
// Außenleiter, "a / b / c" = je Außenleiter L1 / L2 / L3. `werte` ist null,
// wenn ein Teil keine Zahl ist.
function leseFehler(roh) {
  const text = String(roh ?? '').trim();
  if (text === '') return { roh: text, werte: [] };
  const werte = text.split('/').map((t) => zahl(t));
  return { roh: text, werte: werte.includes(null) ? null : werte };
}

// Prüft einen Fehlerwert gegen die Anzahl der Außenleiter an dieser Stelle.
function pruefeFehler(fehler, aussenleiter, ort, muss) {
  muss(fehler.werte !== null && fehler.werte.every((w) => w >= 0),
    `${ort} "${fehler.roh}" ungültig (leer, eine Zahl ab 0 oder je Außenleiter "a / b / c")`);
  if (fehler.werte && fehler.werte.length > 1) {
    muss(fehler.werte.length === aussenleiter,
      `${ort} "${fehler.roh}": ${fehler.werte.length} Werte, an dieser Stelle gibt es ${aussenleiter} Außenleiter (eine Zahl oder ${aussenleiter} Werte)`);
  }
}

// Erwartete Punkte für "Folgende Mängel wurden festgestellt" bzw.
// "Beurteilung zu den gemessenen Stromkreisen" (sim-03t): Tabelle mit den
// Spalten Punkt, Schlüsselwörter (Alternativen mit ";" getrennt) und
// optional Vorschlag. Nur Zeilen mit Schlüsselwörtern gelten, die Spalte
// Vorschlag wird nie gelesen.
function lesePunkte(abschnitt) {
  return leseTabelle(abschnitt ?? '')
    .map((z) => ({
      punkt: (z.Punkt ?? '').trim(),
      schluesselwoerter: (z['Schlüsselwörter'] ?? '').split(';').map((w) => w.trim()).filter(Boolean)
    }))
    .filter((p) => p.schluesselwoerter.length > 0);
}

function parseAnforderung(text) {
  const abschnitte = text.split(/^## /m).slice(1);
  const finde = (name) => abschnitte.find((a) => a.startsWith(name));

  const kopfdaten = {};
  for (const z of leseTabelle(finde('Anlage') ?? '')) kopfdaten[z.Feld] = z.Wert;

  const gruppen = leseTabelle(finde('Gruppen') ?? '').filter((z) => z.Gruppe).map((z) => ({
    id: z.Gruppe,
    ohneRcd: /^ohne$/i.test(z['RCD Pole']),
    // RCD Pole = RCBO (sim-8as): kein Gruppen-RCD, der eine Stromkreis der
    // Gruppe bekommt einen RCBO mit RCD Typ, Fehlerstrom und RCD-Testwerten
    // dieser Zeile.
    rcbo: /^rcbo$/i.test(z['RCD Pole']),
    rcdPole: /^(ohne|rcbo)$/i.test(z['RCD Pole']) ? null : zahl(z['RCD Pole']),
    rcdPoleRoh: z['RCD Pole'],
    typ: z['RCD Typ'],
    fehlerstrom: zahl(z['Fehlerstrom (mA)']),
    nennstrom: zahl(z['RCD Nennstrom (A)']),
    nennstromRoh: (z['RCD Nennstrom (A)'] ?? '').trim(),
    selektiv: z.Selektiv,
    abklemmen: z.Abklemmen,
    // Optionale Spalte (sim-kfb): eigene PE-Klemme auf der Hutschiene dieser
    // Gruppe, per Ader von der unteren PE-Klemme versorgt. Leer = nein.
    peKlemmeRoh: (z['PE-Klemme (ja/nein)'] ?? '').trim(),
    // Optionale Spalte (sim-66k): Hutschiene der Gruppe (H2, H3, ...), z.B. für
    // eine Anlage nach einem Foto. Leer = automatisch verteilen.
    hutschieneRoh: (z.Hutschiene ?? '').trim(),
    // Optionale Spalte (sim-qha): Riso-Widerstand der Elektronik eines RCD Typ
    // B/B+ in MΩ, leer = Standard der App.
    risoElektronikRoh: (z['Riso Elektronik (MΩ)'] ?? '').trim(),
    // Optionale Spalten (sim-24l): Messwerte des RCD-Tests je Prüfstromform. AC
    // gilt für jeden RCD, DC nur für Typ B/B+. Leer = Standardwert (siehe
    // RCD_STANDARD).
    imessAcRoh: (z['Imess AC (mA)'] ?? '').trim(),
    tAcRoh: (z['tA AC (ms)'] ?? '').trim(),
    imessDcRoh: (z['Imess DC (mA)'] ?? '').trim(),
    tDcRoh: (z['tA DC (ms)'] ?? '').trim(),
    // Optionale Spalte (sim-iw3): Der RCD löst über die Prüftaste nicht aus.
    // Leer = nein.
    pruefTasteDefektRoh: (z['Prüftaste defekt (ja/nein)'] ?? '').trim(),
    // Optionale Spalte (sim-mb5): Kennzeichen am RCD, leer = Standard F3-n,
    // "fehlt" = unbeschriftet, sonst dieser Text.
    rcdKennzeichenRoh: (z['RCD Kennzeichen'] ?? '').trim(),
    mitKennzeichenSpalte: 'RCD Kennzeichen' in z,
    // Optionale Spalte (sim-xbq): Schaltvermögen des RCD in A, leer = Standard
    // (UV 6000, HV 10000).
    rcdSchaltvermoegenRoh: (z['RCD Schaltvermögen (A)'] ?? '').trim(),
    fehlerL: leseFehler(z['Fehler L (Ω)']),
    fehlerN: leseFehler(z['Fehler N (Ω)'])
  }));

  const stromkreise = leseTabelle(finde('Stromkreise') ?? '').filter((z) => z.Stromkreis).map((z) => {
    const { typen, fehler } = dosenTypen(z.Endstelle, z['Anzahl Dosen']);
    return {
      name: z.Stromkreis,
      gruppe: z.Gruppe,
      ziel: z.Ziel,
      // Haupttyp (erster Typ) für die Stromkreis-Tabelle in bauteile.md, die
      // einzelnen Dosen in `dosenTypen`.
      endstelle: typen?.[0] ?? z.Endstelle,
      dosenTypen: typen ?? [],
      dosenFehler: fehler ?? null,
      dosen: typen?.length ?? null,
      lsPole: zahl(z['LS Pole']),
      lsChar: z['LS Char.'],
      lsA: zahl(z['LS (A)']),
      phase: z.Phase || null,
      // Optionale Spalte (sim-i4f): leer oder fehlend = kein AFDD.
      afddRoh: (z['AFDD (ja/nein)'] ?? '').trim(),
      afdd: (z['AFDD (ja/nein)'] ?? '').trim() === 'ja',
      // Optionale Spalte (sim-wme): leer = rechts.
      drehfeldRoh: (z['Drehfeld (rechts/links)'] ?? '').trim(),
      linksdrehfeld: (z['Drehfeld (rechts/links)'] ?? '').trim() === 'links',
      alteMessSpalten: 'Zi' in z || 'Zs' in z,
      altesFehlerFeld: 'Fehler Zuleitung (Ω)' in z,
      fehlerL: leseFehler(z['Fehler L (Ω)']),
      fehlerN: leseFehler(z['Fehler N (Ω)']),
      // Optionale Spalte (PE-Konzept, sim-24c): Kontakt der PE-Reihenklemme
      // zur Leitung zur Endstelle.
      fehlerPE: leseFehler(z['Fehler PE (Ω)']),
      // Optionale Spalte (sim-qha): Riso der AFDD-Elektronik in MΩ.
      risoElektronikRoh: (z['Riso Elektronik (MΩ)'] ?? '').trim(),
      // Optionale Spalte (sim-mb5): Kennzeichen am LS oder RCBO, leer =
      // Standard F2-n bzw. F4-n, "fehlt" = unbeschriftet, sonst dieser Text.
      lsKennzeichenRoh: (z['LS Kennzeichen'] ?? '').trim(),
      // Optionale Spalte (sim-xbq): Schaltvermögen des LS, RCBO oder LS mit
      // AFDD in A, leer = Standard (UV 6000, HV 10000).
      lsSchaltvermoegenRoh: (z['LS Schaltvermögen (A)'] ?? '').trim(),
      // Optionale Spalte (sim-2ax): Schild je Dose, mit ";" getrennt oder ein
      // Wert für alle Dosen. Leer = Standard (Steckdose, Drehstromsteckdose
      // mit Schild, sonst ohne), "ja", "fehlt" oder "SKn" (falsch: Kennzeichen
      // eines anderen Stromkreises).
      dosenKennzeichenRoh: (z['Dosen Kennzeichen'] ?? '').trim(),
      // Optionale Spalte (sim-brg): Klappdeckel (IP44) je Dose, mit ";"
      // getrennt oder ein Wert für alle Steckdosen des Stromkreises. Leer oder
      // "nein" = keiner nötig, "ja", "fehlt" = nötig, aber nicht da (Mangel).
      klappdeckelRoh: (z.Klappdeckel ?? '').trim(),
      mitKennzeichenSpalte: 'LS Kennzeichen' in z || 'Dosen Kennzeichen' in z
    };
  });

  // Ein Stromkreis in einer RCBO-Gruppe hat einen RCBO statt eines LS.
  for (const s of stromkreise) s.rcbo = Boolean(gruppen.find((g) => g.id === s.gruppe)?.rcbo);

  return {
    name: kopfdaten.Name,
    beschreibung: kopfdaten.Beschreibung,
    // Optionales Feld (sim-3jr): Raum des Verteilers, Kopfdaten "Standort".
    standort: (kopfdaten['Standort (Raum)'] ?? '').trim(),
    netzform: kopfdaten.Netzform,
    // Hauptverteilung (sim-q8h.16): Art hv, Zählerbefestigung und SLS. Leer = uv.
    art: (kopfdaten.Art ?? '').trim() || 'uv',
    zaehlerbefestigung: (kopfdaten['Zählerbefestigung'] ?? '').trim(),
    slsCharakteristik: (kopfdaten['SLS Charakteristik'] ?? '').trim(),
    slsA: zahl(kopfdaten['SLS (A)']),
    // Optionales Feld (sim-xbq): Schaltvermögen des SLS in A, leer = 25000.
    slsSchaltvermoegenRoh: (kopfdaten['SLS Schaltvermögen (A)'] ?? '').trim(),
    hsPoleRoh: (kopfdaten['Hauptschalter Pole'] ?? '').trim(),
    hsPole: zahl(kopfdaten['Hauptschalter Pole']),
    hsARoh: (kopfdaten['Hauptschalter (A)'] ?? '').trim(),
    hsA: zahl(kopfdaten['Hauptschalter (A)']),
    vorimpedanzRoh: (kopfdaten['Vorimpedanz (Ω)'] ?? '').trim(),
    vorimpedanz: zahl(kopfdaten['Vorimpedanz (Ω)']),
    einspeisungFehlerL: leseFehler(kopfdaten['Fehler Einspeisung L (Ω)']),
    einspeisungFehlerN: leseFehler(kopfdaten['Fehler Einspeisung N (Ω)']),
    // PE-Kontaktfehler an der PE-Klemme (sim-24c): Zuleitung (io1) und Zubringer
    // zur ersten Reihenklemme (io2).
    peEinspeisungFehler: leseFehler(kopfdaten['Fehler PE Einspeisung (Ω)']),
    peZubringerFehler: leseFehler(kopfdaten['Fehler PE-Klemme Zubringer (Ω)']),
    // sim-kfb: kontaktiert die PE-Klemme ihre Hutschiene (H1)? Leer = ja.
    peKlemmeHutschieneRoh: (kopfdaten['PE-Klemme mit Hutschiene verbunden (ja/nein)'] ?? '').trim(),
    // Optionale Tabelle (sim-frs): einzelne Adern mit falscher Farbe,
    // falschem Querschnitt oder anderer Kabelart, je Zeile Von/Nach.
    fehlverdrahtung: leseTabelle(finde('Fehlverdrahtung') ?? '').filter((z) => (z.Von ?? '').trim()).map((z) => ({
      von: z.Von.trim(),
      nach: (z.Nach ?? '').trim(),
      farbe: (z.Farbe ?? '').trim(),
      querschnittRoh: (z['Querschnitt (mm²)'] ?? '').trim(),
      querschnitt: zahl(z['Querschnitt (mm²)']),
      kabeltyp: (z.Kabeltyp ?? '').trim()
    })),
    // Optionaler Abschnitt (sim-mb5): Legende im Schaltkasten, je Zeile Gerät
    // (SKn = LS/RCBO des Stromkreises, Gn = RCD der Gruppe), Kennzeichen und
    // Text (leer = Ziel des Stromkreises). null = keine Legende.
    legende: finde('Legende') === undefined ? null : leseTabelle(finde('Legende')).filter((z) => (z['Gerät'] ?? '').trim()).map((z) => ({
      geraet: z['Gerät'].trim(),
      kennzeichen: (z.Kennzeichen ?? '').trim(),
      text: (z.Text ?? '').trim()
    })),
    // Optionale Tabelle (sim-8zd): Kontaktwiderstand an einer einzelnen Dose,
    // je Zeile Stromkreis, Nummer der Dose (1 = erste) und Fehler L/N/PE.
    // Nur ganz leere Zeilen werden übersprungen, eine Zeile ohne Stromkreis
    // lehnt die Prüfung ab.
    endstellenFehler: leseTabelle(finde('Fehler an Endstellen') ?? '').filter((z) => Object.values(z).some((w) => String(w).trim())).map((z) => ({
      stromkreis: (z.Stromkreis ?? '').trim(),
      doseRoh: (z.Dose ?? '').trim(),
      dose: zahl(z.Dose),
      fehlerL: leseFehler(z['Fehler L (Ω)']),
      fehlerN: leseFehler(z['Fehler N (Ω)']),
      fehlerPE: leseFehler(z['Fehler PE (Ω)'])
    })),
    maengel: lesePunkte(finde('Mängel')),
    beurteilung: lesePunkte(finde('Beurteilung')),
    gruppen,
    stromkreise
  };
}

// --- Prüfen ---

// Schaltvermögen (sim-xbq): leer = Standard, sonst einer der erlaubten Werte.
// Am RCBO gilt die Spalte des LS, den SLS gibt es nur in der HV.
function pruefeSchaltvermoegen(anf, muss) {
  const gueltig = (roh, was) => muss(roh === '' || ERLAUBT.schaltvermoegen.includes(zahl(roh)),
    `${was}: Schaltvermögen (A) "${roh}" ungültig (erlaubt: ${ERLAUBT.schaltvermoegen.join(', ')}, leer = Standard)`);
  for (const g of anf.gruppen) {
    gueltig(g.rcdSchaltvermoegenRoh, `Gruppe ${g.id}`);
    muss(g.rcdSchaltvermoegenRoh === '' || !(g.ohneRcd || g.rcbo), `Gruppe ${g.id}: RCD Schaltvermögen gibt es nur bei einem RCD (beim RCBO in der Spalte LS Schaltvermögen des Stromkreises)`);
  }
  for (const s of anf.stromkreise) gueltig(s.lsSchaltvermoegenRoh, `Stromkreis ${s.name}`);
  if (anf.art === 'hv') gueltig(anf.slsSchaltvermoegenRoh, 'Anlage, SLS');
  else muss(anf.slsSchaltvermoegenRoh === '', 'Anlage: SLS Schaltvermögen gibt es nur in der Hauptverteilung');
}

// Spalte Schaltvermögen in bauteile.md nur, wenn ein Wert angegeben ist.
function mitSchaltvermoegen(anf) {
  return anf.slsSchaltvermoegenRoh !== '' || anf.gruppen.some((g) => g.rcdSchaltvermoegenRoh !== '') || anf.stromkreise.some((s) => s.lsSchaltvermoegenRoh !== '');
}

function pruefeAnforderung(anf) {
  const fehler = [];
  const muss = (bedingung, meldung) => { if (!bedingung) fehler.push(meldung); };
  const aus = (wert, liste) => liste.includes(wert);
  const liste = (l) => l.join(', ');

  muss(anf.name, 'Anlage: Name fehlt');
  muss(aus(anf.netzform, ERLAUBT.netzform), `Anlage: Netzform "${anf.netzform}" ungültig (erlaubt: ${liste(ERLAUBT.netzform)})`);
  muss(aus(anf.hsPole, ERLAUBT.hauptschalterPole), `Anlage: Hauptschalter Pole "${anf.hsPole}" ungültig (erlaubt: ${liste(ERLAUBT.hauptschalterPole)})`);
  muss(anf.hsA > 0, 'Anlage: Hauptschalter (A) fehlt oder ist keine Zahl');
  pruefeSchaltvermoegen(anf, muss);
  muss(anf.vorimpedanzRoh === '' || anf.vorimpedanz > 0, `Anlage: Vorimpedanz (Ω) "${anf.vorimpedanzRoh}" ungültig (leer = 0,14 oder eine Zahl größer 0)`);
  const aussenleiterHS = anf.hsPole === 3 ? 3 : 1;
  pruefeFehler(anf.einspeisungFehlerL, aussenleiterHS, 'Anlage: Fehler Einspeisung L (Ω)', muss);
  pruefeFehler(anf.einspeisungFehlerN, 1, 'Anlage: Fehler Einspeisung N (Ω)', muss);
  pruefeFehler(anf.peEinspeisungFehler, 1, 'Anlage: Fehler PE Einspeisung (Ω)', muss);
  pruefeFehler(anf.peZubringerFehler, 1, 'Anlage: Fehler PE-Klemme Zubringer (Ω)', muss);
  muss(['', 'ja', 'nein'].includes(anf.peKlemmeHutschieneRoh), `Anlage: PE-Klemme mit Hutschiene verbunden "${anf.peKlemmeHutschieneRoh}" ungültig (ja/nein, leer = ja)`);
  muss(anf.gruppen.length > 0, 'Gruppen: mindestens eine Gruppe nötig');
  muss(anf.stromkreise.length > 0, 'Stromkreise: mindestens ein Stromkreis nötig');

  const gruppenIds = new Set();
  for (const g of anf.gruppen) {
    muss(!gruppenIds.has(g.id), `Gruppe ${g.id}: doppelt vergeben`);
    muss(['', 'ja', 'nein'].includes(g.peKlemmeRoh), `Gruppe ${g.id}: PE-Klemme "${g.peKlemmeRoh}" ungültig (ja/nein, leer = nein)`);
    if (g.risoElektronikRoh !== '') {
      muss(zahl(g.risoElektronikRoh) > 0, `Gruppe ${g.id}: Riso Elektronik (MΩ) "${g.risoElektronikRoh}" ungültig (eine Zahl größer 0, leer = Standard)`);
      muss(['B', 'B+'].includes(g.typ), `Gruppe ${g.id}: Riso Elektronik gibt es nur bei einem RCD oder RCBO Typ B oder B+`);
    }
    for (const [roh, name] of [[g.imessAcRoh, 'Imess AC (mA)'], [g.tAcRoh, 'tA AC (ms)'], [g.imessDcRoh, 'Imess DC (mA)'], [g.tDcRoh, 'tA DC (ms)']]) {
      if (roh === '') continue;
      muss(zahl(roh) > 0, `Gruppe ${g.id}: ${name} "${roh}" ungültig (eine Zahl größer 0, leer = Standard)`);
      muss(!g.ohneRcd, `Gruppe ${g.id}: ${name} gibt es nur bei einem RCD`);
      muss(!name.includes('DC') || ['B', 'B+'].includes(g.typ), `Gruppe ${g.id}: ${name} gibt es nur bei einem RCD Typ B oder B+`);
    }
    muss(['', 'ja', 'nein'].includes(g.pruefTasteDefektRoh), `Gruppe ${g.id}: Prüftaste defekt "${g.pruefTasteDefektRoh}" ungültig (ja/nein, leer = nein)`);
    muss(!(g.ohneRcd && g.pruefTasteDefektRoh === 'ja'), `Gruppe ${g.id}: Prüftaste defekt gibt es nur bei einem RCD`);
    gruppenIds.add(g.id);
    if (g.ohneRcd || g.rcbo) {
      muss(g.fehlerL.roh === '' && g.fehlerN.roh === '', `Gruppe ${g.id}: ${g.rcbo ? 'mit RCBO' : 'ohne RCD'} gibt es keinen Gruppen-Fehler, den Fehler am Stromkreis angeben`);
    }
    if (g.rcbo) {
      // Der RCBO bringt Typ und Fehlerstrom mit, der Nennstrom ist der des LS.
      muss(aus(g.typ, ERLAUBT.rcdTyp), `Gruppe ${g.id}: RCD Typ "${g.typ}" des RCBO ungültig (erlaubt: ${liste(ERLAUBT.rcdTyp)})`);
      muss(aus(g.fehlerstrom, ERLAUBT.fehlerstrom), `Gruppe ${g.id}: Fehlerstrom "${g.fehlerstrom}" des RCBO ungültig (erlaubt: ${liste(ERLAUBT.fehlerstrom)})`);
      muss(g.nennstromRoh === '', `Gruppe ${g.id}: beim RCBO bleibt RCD Nennstrom (A) leer, es gilt der Nennstrom des LS`);
      continue;
    }
    if (g.ohneRcd) continue;
    pruefeFehler(g.fehlerL, g.rcdPole === 4 ? 3 : 1, `Gruppe ${g.id}: Fehler L (Ω)`, muss);
    pruefeFehler(g.fehlerN, 1, `Gruppe ${g.id}: Fehler N (Ω)`, muss);
    muss(aus(g.rcdPole, ERLAUBT.rcdPole), `Gruppe ${g.id}: RCD Pole "${g.rcdPoleRoh}" ungültig (erlaubt: ${liste(ERLAUBT.rcdPole)}, ohne oder RCBO)`);
    muss(aus(g.typ, ERLAUBT.rcdTyp), `Gruppe ${g.id}: RCD Typ "${g.typ}" ungültig (erlaubt: ${liste(ERLAUBT.rcdTyp)})`);
    muss(aus(g.fehlerstrom, ERLAUBT.fehlerstrom), `Gruppe ${g.id}: Fehlerstrom "${g.fehlerstrom}" ungültig (erlaubt: ${liste(ERLAUBT.fehlerstrom)})`);
    muss(aus(g.nennstrom, ERLAUBT.rcdNennstrom), `Gruppe ${g.id}: RCD Nennstrom "${g.nennstrom}" ungültig (erlaubt: ${liste(ERLAUBT.rcdNennstrom)})`);
    muss(aus(g.selektiv, ERLAUBT.janein), `Gruppe ${g.id}: Selektiv "${g.selektiv}" ungültig (ja/nein)`);
    muss(aus(g.abklemmen, ERLAUBT.janein), `Gruppe ${g.id}: Abklemmen "${g.abklemmen}" ungültig (ja/nein)`);
  }

  const skNamen = new Set();
  for (const s of anf.stromkreise) {
    const n = s.name;
    muss(/^SK[1-9]\d*$/.test(n), `Stromkreis "${n}": Name muss SK<Nummer> ohne führende Null lauten (z.B. SK1)`);
    muss(!skNamen.has(n), `Stromkreis ${n}: doppelt vergeben`);
    skNamen.add(n);
    muss(gruppenIds.has(s.gruppe), `Stromkreis ${n}: Gruppe "${s.gruppe}" existiert nicht`);
    muss(aus(s.lsPole, ERLAUBT.lsPole), `Stromkreis ${n}: LS Pole "${s.lsPole}" ungültig (erlaubt: ${liste(ERLAUBT.lsPole)})`);
    muss(aus(s.lsChar, ERLAUBT.lsCharakteristik), `Stromkreis ${n}: LS Charakteristik "${s.lsChar}" ungültig (erlaubt: ${liste(ERLAUBT.lsCharakteristik)})`);
    muss(aus(s.lsA, ERLAUBT.lsNennstrom), `Stromkreis ${n}: LS (A) "${s.lsA}" ungültig (erlaubt: ${liste(ERLAUBT.lsNennstrom)})`);
    muss(!s.dosenFehler, `Stromkreis ${n}: ${s.dosenFehler}`);
    muss(Number.isInteger(s.dosen) && s.dosen >= 1, `Stromkreis ${n}: Anzahl Dosen muss eine Zahl ab 1 sein`);
    muss(['', 'rechts', 'links'].includes(s.drehfeldRoh), `Stromkreis ${n}: Drehfeld "${s.drehfeldRoh}" ungültig (rechts, links, leer = rechts)`);
    muss(!s.linksdrehfeld || s.lsPole === 3, `Stromkreis ${n}: Drehfeld links gibt es nur bei einem 3-poligen LS (Drehstrom-Endstelle)`);
    // An Anschlussdosen steckt jede Ader in der Klemme ihrer Farbe (Entscheidung
    // des Menschen, sim-frs); vertauscht werden kann nur an Steckdosen.
    muss(!s.linksdrehfeld || !s.dosenTypen.some((t) => ANSCHLUSSDOSEN.includes(t)), `Stromkreis ${n}: Drehfeld links gibt es nur an einer Drehstromsteckdose, an einer Anschlussdose oder einem Kabelabzweigkasten sind die Adern immer richtig angeklemmt`);
    if (s.risoElektronikRoh !== '') {
      muss(zahl(s.risoElektronikRoh) > 0, `Stromkreis ${n}: Riso Elektronik (MΩ) "${s.risoElektronikRoh}" ungültig (eine Zahl größer 0, leer = Standard)`);
      muss(s.afdd, `Stromkreis ${n}: Riso Elektronik gibt es nur bei einem LS mit AFDD`);
    }
    muss(s.afddRoh === '' || aus(s.afddRoh, ERLAUBT.janein), `Stromkreis ${n}: AFDD "${s.afddRoh}" ungültig (ja/nein, leer = nein)`);
    if (s.afdd) {
      // LS mit AFDD ist ein Kombigerät, das L und N schaltet (docs/KONZEPT.md "AFDD").
      muss(s.lsPole === 1, `Stromkreis ${n}: AFDD gibt es nur bei einem 1-poligen LS (LS mit AFDD schaltet L und N)`);
      const gruppe = anf.gruppen.find((g) => g.id === s.gruppe);
      muss(!gruppe?.ohneRcd && !gruppe?.rcbo, `Stromkreis ${n}: AFDD nur in einer Gruppe mit RCD`);
    }
    muss(!s.alteMessSpalten, `Stromkreis ${n}: die Spalten "Zi" und "Zs" entfallen, Zi/Zs folgen aus der Anlage (mit RCD Zi, ohne RCD Zi und Zs; siehe demos/anforderung_vorlage.md)`);
    muss(!s.altesFehlerFeld, `Stromkreis ${n}: die Spalte "Fehler Zuleitung (Ω)" heißt jetzt "Fehler L (Ω)", dazu gibt es "Fehler N (Ω)" (siehe demos/anforderung_vorlage.md)`);
    pruefeFehler(s.fehlerL, s.lsPole === 3 ? 3 : 1, `Stromkreis ${n}: Fehler L (Ω)`, muss);
    pruefeFehler(s.fehlerN, 1, `Stromkreis ${n}: Fehler N (Ω)`, muss);
    pruefeFehler(s.fehlerPE, 1, `Stromkreis ${n}: Fehler PE (Ω)`, muss);
    if (s.lsPole === 3) {
      for (const typ of new Set(s.dosenTypen)) {
        muss(aus(typ, ERLAUBT.endstelleDreiphasig), `Stromkreis ${n}: Endstelle "${typ}" passt nicht zu einem 3-poligen LS (erlaubt: ${liste(ERLAUBT.endstelleDreiphasig)})`);
      }
      muss(!s.phase, `Stromkreis ${n}: bei 3-poligem LS muss Phase leer bleiben`);
      muss(anf.hsPole === 3, `Stromkreis ${n}: 3-poliger LS braucht einen 3-poligen Hauptschalter`);
    } else if (s.lsPole === 1) {
      for (const typ of new Set(s.dosenTypen)) {
        muss(aus(typ, ERLAUBT.endstelleEinphasig), `Stromkreis ${n}: Endstelle "${typ}" passt nicht zu einem 1-poligen LS (erlaubt: ${liste(ERLAUBT.endstelleEinphasig)})`);
      }
      muss(aus(s.phase, ERLAUBT.phase), `Stromkreis ${n}: Phase "${s.phase}" ungültig (erlaubt: ${liste(ERLAUBT.phase)})`);
      muss(anf.hsPole === 3 || s.phase === 'L1', `Stromkreis ${n}: bei 2-poligem Hauptschalter ist nur Phase L1 möglich`);
    }
  }

  for (const g of anf.gruppen) {
    const sks = anf.stromkreise.filter((s) => s.gruppe === g.id);
    muss(sks.length > 0, `Gruppe ${g.id}: kein Stromkreis zugeordnet`);
    if (g.ohneRcd || g.rcbo) {
      muss(sks.length === 1, `Gruppe ${g.id}: eine Gruppe ${g.rcbo ? 'mit RCBO' : 'ohne RCD'} darf genau einen Stromkreis haben (hat ${sks.length})`);
      continue;
    }
    if (g.rcdPole === 2) {
      muss(sks.length <= 2, `Gruppe ${g.id}: ein 2-poliger RCD darf höchstens 2 LS haben (hat ${sks.length})`);
      muss(sks.every((s) => s.lsPole === 1), `Gruppe ${g.id}: hinter einem 2-poligen RCD sind nur 1-polige LS möglich`);
      muss(new Set(sks.map((s) => s.phase)).size <= 1, `Gruppe ${g.id}: hinter einem 2-poligen RCD müssen alle LS auf derselben Phase liegen`);
    }
    if (g.rcdPole === 4) {
      muss(sks.length <= 6, `Gruppe ${g.id}: ein 4-poliger RCD darf höchstens 6 LS haben (hat ${sks.length})`);
      muss(anf.hsPole === 3, `Gruppe ${g.id}: ein 4-poliger RCD braucht einen 3-poligen Hauptschalter`);
      const phasen = new Set(sks.flatMap((s) => (s.lsPole === 3 ? ['L1', 'L2', 'L3'] : [s.phase])));
      muss(['L1', 'L2', 'L3'].every((p) => phasen.has(p)), `Gruppe ${g.id}: ein 4-poliger RCD braucht Stromkreise auf L1, L2 und L3`);
    }
    muss(sks.every((s) => g.nennstrom > s.lsA), `Gruppe ${g.id}: RCD-Nennstrom (${g.nennstrom} A) muss größer sein als jeder LS`);
  }

  for (const g of anf.gruppen) {
    const te = teDerGruppe(g, anf.stromkreise) + (g.peKlemmeRoh === 'ja' ? 1 : 0);
    muss(te <= MAX_TE_PRO_HUTSCHIENE, `Gruppe ${g.id}: ${te} TE passen nicht auf eine Hutschiene (max. ${MAX_TE_PRO_HUTSCHIENE} TE)`);
  }
  pruefeHutschienen(anf, muss);

  for (const [i, f] of anf.fehlverdrahtung.entries()) {
    const ort = `Fehlverdrahtung Zeile ${i + 1} (${f.von} -> ${f.nach || '?'})`;
    muss(f.nach, `${ort}: Nach fehlt`);
    muss(f.farbe || f.querschnittRoh || f.kabeltyp, `${ort}: mindestens Farbe, Querschnitt oder Kabeltyp angeben`);
    muss(!f.farbe || aus(f.farbe, ERLAUBT.aderfarbe), `${ort}: Farbe "${f.farbe}" ungültig (erlaubt: ${liste(ERLAUBT.aderfarbe)})`);
    muss(!f.querschnittRoh || aus(f.querschnitt, ERLAUBT.querschnitt), `${ort}: Querschnitt "${f.querschnittRoh}" ungültig (erlaubt: ${liste(ERLAUBT.querschnitt.map((q) => String(q).replace('.', ',')))})`);
    muss(!f.kabeltyp || aus(f.kabeltyp, ERLAUBT.kabeltyp), `${ort}: Kabeltyp "${f.kabeltyp}" ungültig (erlaubt: ${liste(ERLAUBT.kabeltyp)})`);
  }

  pruefeKennzeichnung(anf, muss);
  pruefeKlappdeckel(anf, muss);
  pruefeEndstellenFehler(anf, muss);
  pruefePunkte(anf, muss);

  return fehler;
}

// Mängel und Beurteilung (sim-03t): jeder Punkt hat einen Namen, jedes
// Schlüsselwort Buchstaben oder Ziffern, höchstens LINIEN_SEITE_2 Punkte.
function pruefePunkte(anf, muss) {
  for (const [tabelle, punkte] of [['Mängel', anf.maengel], ['Beurteilung', anf.beurteilung]]) {
    for (const p of punkte) {
      muss(p.punkt, `${tabelle}: Zeile mit Schlüsselwörtern "${p.schluesselwoerter.join('; ')}" hat keinen Punkt`);
      // Der Check vergleicht nur Buchstaben und Ziffern (enthaeltSchluesselwort()
      // in controller/protokoll_check.js); ein Wort ohne beides passt nie.
      for (const w of p.schluesselwoerter) {
        // Jeder Teil eines Schlüsselworts mit " + " (sim-2ax) ebenso.
        muss(w.split(/\s+\+\s+/).every((teil) => /[a-z0-9äöüß]/i.test(teil)), `${tabelle}, ${p.punkt}: Schlüsselwort "${w}" enthält keinen Buchstaben und keine Ziffer`);
      }
    }
    const namen = punkte.map((p) => p.punkt).filter(Boolean);
    muss(new Set(namen).size === namen.length, `${tabelle}: ein Punkt steht doppelt in der Tabelle`);
    // Der Fahrplan schreibt je Punkt eine Linie auf Seite 2 (sim-s4j), dort
    // sind 11 Linien (view/protokoll.js).
    muss(punkte.length <= LINIEN_SEITE_2, `${tabelle}: ${punkte.length} Punkte mit Schlüsselwörtern, auf Seite 2 sind nur ${LINIEN_SEITE_2} Linien`);
  }
}

// Kennzeichnung (sim-mb5) an, wenn eine Kennzeichen-Spalte oder der Abschnitt
// Legende da ist. Sonst bleibt die Anlage wie bisher (keine Beschriftung, der
// Check verlangt F2-n).
function mitKennzeichnung(anf) {
  return anf.legende !== null || anf.gruppen.some((g) => g.mitKennzeichenSpalte) || anf.stromkreise.some((s) => s.mitKennzeichenSpalte);
}

// Prüfregeln, die ohne die fertige Anlage gehen. Legende gegen die
// Beschriftung und Eindeutigkeit (beides mit Standard-Kennzeichen) prüft
// setzeKennzeichnung().
function pruefeKennzeichnung(anf, muss) {
  for (const g of anf.gruppen) {
    muss(g.rcdKennzeichenRoh === '' || !(g.ohneRcd || g.rcbo), `Gruppe ${g.id}: RCD Kennzeichen gibt es nur bei einem RCD (beim RCBO in der Spalte LS Kennzeichen des Stromkreises)`);
  }
  const gesehen = new Set();
  for (const e of anf.legende ?? []) {
    const sk = anf.stromkreise.find((s) => s.name === e.geraet);
    const g = anf.gruppen.find((x) => x.id === e.geraet);
    muss(sk || (g && !g.ohneRcd && !g.rcbo), `Legende: Gerät "${e.geraet}" unbekannt (SKn für LS oder RCBO eines Stromkreises, Gn für den RCD einer Gruppe)`);
    muss(e.kennzeichen !== '', `Legende, ${e.geraet}: Kennzeichen fehlt`);
    muss(!gesehen.has(e.geraet), `Legende: ${e.geraet} steht doppelt`);
    gesehen.add(e.geraet);
  }
  for (const s of anf.stromkreise) {
    const werte = dosenSchilder(s);
    if (werte === null) {
      muss(false, `Stromkreis ${s.name}: Dosen Kennzeichen "${s.dosenKennzeichenRoh}" hat ${s.dosenKennzeichenRoh.split(';').length} Werte, der Stromkreis ${s.dosen} Dosen (ein Wert für alle oder je Dose einer, mit ";" getrennt)`);
      continue;
    }
    for (const w of werte) {
      const anderer = /^SK[1-9]\d*$/.test(w);
      muss(['', 'ja', 'fehlt'].includes(w) || anderer, `Stromkreis ${s.name}: Dosen Kennzeichen "${w}" ungültig (leer, ja, fehlt oder SKn für das Kennzeichen eines anderen Stromkreises)`);
      muss(!anderer || (w !== s.name && anf.stromkreise.some((x) => x.name === w)), `Stromkreis ${s.name}: Dosen Kennzeichen "${w}" muss ein anderer Stromkreis der Anlage sein`);
    }
  }
}

// Schild je Dose (sim-2ax) aus der Spalte Dosen Kennzeichen: Liste mit einem
// Eintrag je Dose ('' = Standard), null bei falscher Anzahl.
function dosenSchilder(s) {
  const werte = s.dosenKennzeichenRoh === '' ? [''] : s.dosenKennzeichenRoh.split(';').map((w) => w.trim());
  if (werte.length === 1) return Array.from({ length: s.dosen ?? 0 }, () => werte[0]);
  return werte.length === s.dosen ? werte : null;
}

// Klappdeckel je Dose (sim-brg) aus der Spalte Klappdeckel: Liste mit einem
// Eintrag je Dose ('' = keiner nötig), null bei falscher Anzahl. Ein einzelner
// Wert gilt für alle Steckdosen und Drehstromsteckdosen, nicht für
// Anschlussdosen desselben Stromkreises.
function klappdeckel(s) {
  const werte = s.klappdeckelRoh.split(';').map((w) => w.trim()).map((w) => (w === 'nein' ? '' : w));
  if (werte.length === 1 && s.dosenTypen.some((t) => DOSEN_MIT_KLAPPDECKEL.includes(t))) {
    return s.dosenTypen.map((t) => (DOSEN_MIT_KLAPPDECKEL.includes(t) ? werte[0] : ''));
  }
  if (werte.length === 1) return s.dosenTypen.map(() => werte[0]);
  return werte.length === s.dosen ? werte : null;
}

// Fehler an Endstellen (sim-8zd): Stromkreis und Dose müssen es geben, je
// Dose höchstens eine Zeile, mindestens ein Fehlerwert; L wie beim Stromkreis
// (eine Zahl oder je Außenleiter), N und PE eine Zahl.
function pruefeEndstellenFehler(anf, muss) {
  const gesehen = new Set();
  for (const f of anf.endstellenFehler) {
    const ort = `Fehler an Endstellen ${f.stromkreis} Dose ${f.doseRoh}`;
    const s = anf.stromkreise.find((x) => x.name === f.stromkreis);
    muss(s, f.stromkreis ? `${ort}: Stromkreis "${f.stromkreis}" gibt es nicht` : `${ort}: Stromkreis fehlt`);
    if (!s) continue;
    muss(Number.isInteger(f.dose) && f.dose >= 1 && f.dose <= s.dosen, `${ort}: Dose "${f.doseRoh}" ungültig (1 bis ${s.dosen}, gezählt wie die Dosen des Stromkreises)`);
    muss(!gesehen.has(`${f.stromkreis} ${f.dose}`), `${ort}: steht doppelt`);
    gesehen.add(`${f.stromkreis} ${f.dose}`);
    pruefeFehler(f.fehlerL, s.lsPole === 3 ? 3 : 1, `${ort}: Fehler L (Ω)`, muss);
    pruefeFehler(f.fehlerN, 1, `${ort}: Fehler N (Ω)`, muss);
    pruefeFehler(f.fehlerPE, 1, `${ort}: Fehler PE (Ω)`, muss);
    muss([f.fehlerL, f.fehlerN, f.fehlerPE].some((x) => x.werte?.some((w) => w > 0)), `${ort}: kein Fehlerwert angegeben`);
  }
}

// Fehler an einer Dose als Zusatz der Platzierungs-Zelle in bauteile.md
// (sim-8zd): " [Fehler L1=0,3 N=0,1 PE=0,5]", L je Außenleiter des
// Stromkreises (1-polig: seine Phase). Leer ohne Fehler.
function doseFehlerZelle(anf, s, dose) {
  const f = anf.endstellenFehler.find((x) => x.stromkreis === s.name && x.dose === dose);
  if (!f) return '';
  const phasen = s.lsPole === 3 ? ['L1', 'L2', 'L3'] : [s.phase];
  const teile = [
    ...(f.fehlerL.werte ?? []).map((w, i) => [phasen[i], w]),
    ['N', f.fehlerN.werte?.[0]], ['PE', f.fehlerPE.werte?.[0]]
  ].filter(([, w]) => w > 0).map(([k, w]) => `${k}=${String(w).replace('.', ',')}`);
  return ` [Fehler ${teile.join(' ')}]`;
}

function pruefeKlappdeckel(anf, muss) {
  for (const s of anf.stromkreise) {
    const werte = klappdeckel(s);
    if (werte === null) {
      muss(false, `Stromkreis ${s.name}: Klappdeckel "${s.klappdeckelRoh}" hat ${s.klappdeckelRoh.split(';').length} Werte, der Stromkreis ${s.dosen} Dosen (ein Wert für alle oder je Dose einer, mit ";" getrennt)`);
      continue;
    }
    werte.forEach((w, i) => {
      muss(['', 'ja', 'fehlt'].includes(w), `Stromkreis ${s.name}: Klappdeckel "${w}" ungültig (leer, nein, ja oder fehlt)`);
      muss(w === '' || DOSEN_MIT_KLAPPDECKEL.includes(s.dosenTypen[i]), `Stromkreis ${s.name}: Klappdeckel gibt es nur an Steckdose und Drehstromsteckdose, nicht an ${s.dosenTypen[i]}`);
    });
  }
}

// Kennzeichen-Zelle in bauteile.md (sim-mb5): leer = "Standard" (die
// Zählung macht der Generator), "fehlt" = unbeschriftet, sonst der Text.
function kennzeichenZelle(roh) {
  return roh === '' ? 'Standard' : roh;
}

// Prüft die Kennzeichnung der erzeugten Anlage (sim-mb5): Die Legende muss zur
// Beschriftung am Gerät passen (auch zum Standard), und zwei Geräte dürfen
// nicht dasselbe Kennzeichen tragen (am Gerät oder in der Legende).
function pruefeKennzeichnungDerAnlage(anlage) {
  if (!anlage.kennzeichnung) return [];
  const geraete = anlage.hutschienen.flatMap((h) => h.gruppen ?? [])
    .flatMap((g) => [g.rcd, ...g.stromkreise.map((sk) => sk.ls)]).filter(Boolean);
  const legende = anlage.kennzeichnung.legende ?? [];
  const fehler = [];
  for (const e of legende) {
    const amGeraet = geraete.find((g) => g.name === e.bauteil)?.kennzeichen;
    if (amGeraet && !passtKennzeichen(e.kennzeichen, amGeraet)) {
      fehler.push(`Legende, ${e.bauteil}: Kennzeichen "${e.kennzeichen}" passt nicht zur Beschriftung am Gerät "${amGeraet}"`);
    }
  }
  const vergeben = [];
  for (const geraet of geraete) {
    const kz = geraet.kennzeichen ?? legende.find((e) => e.bauteil === geraet.name)?.kennzeichen;
    if (!kz) continue;
    const doppelt = vergeben.find((v) => passtKennzeichen(kz, v.kz) || passtKennzeichen(v.kz, kz));
    if (doppelt) fehler.push(`Kennzeichen "${kz}" von ${geraet.name} ist schon bei ${doppelt.name} vergeben`);
    vergeben.push({ name: geraet.name, kz });
  }
  return fehler;
}

// Vorgegebene Hutschienen (sim-66k): entweder bei allen Gruppen oder bei
// keiner. Gezählt wird von unten: H1 (Hauptschalter und Klemmen) unten, H2
// direkt darüber, die Reihenklemmen ganz oben. Die Gruppen belegen H2 bis Hn
// ohne Lücke, jede Hutschiene höchstens 16 TE.
function pruefeHutschienen(anf, muss) {
  const angegeben = anf.gruppen.filter((g) => g.hutschieneRoh !== '');
  if (angegeben.length === 0) return;
  if (angegeben.length < anf.gruppen.length) {
    const ohne = anf.gruppen.filter((g) => g.hutschieneRoh === '').map((g) => g.id);
    muss(false, `Gruppen: Hutschiene bei allen Gruppen angeben oder bei keiner (fehlt bei ${ohne.join(', ')})`);
    return;
  }
  const nummern = new Set();
  for (const g of anf.gruppen) {
    const n = Number(/^H([1-9]\d*)$/.exec(g.hutschieneRoh)?.[1] ?? 0);
    if (n < 2) {
      muss(false, `Gruppe ${g.id}: Hutschiene "${g.hutschieneRoh}" ungültig (H2, H3, ...; H1 trägt Hauptschalter und Klemmen)`);
      return;
    }
    nummern.add(n);
  }
  // Lückenlos ab H2 heißt: die k belegten Hutschienen sind genau H2 bis
  // H(k+1). Fehlende Nummern nur in diesem Bereich suchen, so bleibt auch ein
  // Tippfehler wie H1000000000 eine kurze Prüfung (Review Codex).
  const fehlend = [];
  for (let n = 2; n <= nummern.size + 1; n++) if (!nummern.has(n)) fehlend.push(`H${n}`);
  if (fehlend.length > 0) {
    muss(false, `Gruppen: Hutschiene ${fehlend.join(', ')} ohne Gruppe (die Gruppen belegen H2, H3, ... ohne Lücke)`);
    return;
  }
  for (const schiene of hutschienenNachVorgabe(anf)) {
    muss(schiene.te <= MAX_TE_PRO_HUTSCHIENE, `Hutschiene ${schiene.id}: ${schiene.te} TE passen nicht (max. ${MAX_TE_PRO_HUTSCHIENE} TE)`);
  }
}

// Gruppen auf ihren Hutschienen, [{ id, gruppen, te, klemme }]. Die eigene
// PE-Klemme (sim-kfb, 1 TE) gibt es je Hutschiene nur einmal, auch wenn mehrere
// Gruppen darauf sie verlangen (Review Codex). Ohne Vorgabe: der Reihe nach,
// eine neue Hutschiene erst, wenn die nächste Gruppe nicht mehr passt.
function verteileAufHutschienen(anf) {
  const schienen = anf.gruppen.some((g) => g.hutschieneRoh !== '') ? hutschienenNachVorgabe(anf) : [];
  if (schienen.length === 0) {
    for (const g of anf.gruppen) {
      const te = teDerGruppe(g, anf.stromkreise);
      const klemme = g.peKlemmeRoh === 'ja';
      const letzte = schienen[schienen.length - 1];
      const zusatz = klemme && !letzte?.klemme ? 1 : 0;
      if (letzte && letzte.te + te + zusatz <= MAX_TE_PRO_HUTSCHIENE) {
        letzte.gruppen.push(g);
        letzte.te += te + zusatz;
        letzte.klemme = letzte.klemme || klemme;
      } else {
        schienen.push({ gruppen: [g], te: te + (klemme ? 1 : 0), klemme });
      }
    }
    schienen.forEach((s, i) => { s.id = `H${i + 2}`; });
  }
  return schienen;
}

// Hutschienen in der Reihenfolge ihrer Nummer (H2 zuerst, wie ohne Vorgabe),
// die Gruppen darauf in der Reihenfolge der Tabelle. In dieser Reihenfolge
// werden die RCD gezählt.
function hutschienenNachVorgabe(anf) {
  const schienen = new Map();
  for (const g of anf.gruppen) {
    const s = schienen.get(g.hutschieneRoh) ?? { id: g.hutschieneRoh, gruppen: [], te: 0, klemme: false };
    s.gruppen.push(g);
    s.te += teDerGruppe(g, anf.stromkreise);
    s.klemme = s.klemme || g.peKlemmeRoh === 'ja';
    schienen.set(g.hutschieneRoh, s);
  }
  for (const s of schienen.values()) s.te += s.klemme ? 1 : 0;
  const nummer = (s) => Number(s.id.slice(1));
  return [...schienen.values()].sort((a, b) => nummer(a) - nummer(b));
}

function teDerGruppe(gruppe, stromkreise) {
  const sks = stromkreise.filter((s) => s.gruppe === gruppe.id);
  // Eine eigene PE-Klemme auf der Hutschiene (sim-kfb) zählt als 1 TE, damit
  // rechts blanke Schiene für den Messpunkt bleibt - aber nur einmal je
  // Hutschiene (siehe baueModell()), hier also nur die Geräte der Gruppe.
  return (gruppe.rcdPole ?? 0) + sks.reduce((summe, s) => summe + lsGeraetePole(s), 0);
}

// Pole des LS-Geräts: ein LS mit AFDD ist ein 2-poliges Kombigerät (L + N),
// ein RCBO schaltet N ebenfalls mit (2-polig oder 4-polig, sim-8as).
function lsGeraetePole(s) {
  return s.afdd || s.rcbo ? s.lsPole + 1 : s.lsPole;
}

// --- Modell aufbauen (Netze, Pins, Bauteile) ---

// Netze, Pins je Tabelle und Fehlerwiderstände beim Aufbau eines Modells.
// `kabelSchaltkasten` ist die Kabelart der Adern im Verteiler, `farben` die
// Aderfarbe je Leiter.
function netzBaukasten({ farben = FARBE, kabelSchaltkasten = KABEL_SCHALTKASTEN } = {}) {
  const netze = [];
  const tabellePins = {};
  const bauteilTabelle = {};

  function neuesNetz(quelle, funktion, querschnitt, optionen = {}) {
    const netz = {
      id: `N${netze.length + 1}`,
      quelle,
      funktion,
      farbe: optionen.farbe ?? farben[funktion],
      querschnitt,
      kabeltyp: optionen.kabeltyp === undefined ? kabelSchaltkasten : optionen.kabeltyp,
      pins: []
    };
    netze.push(netz);
    return netz;
  }

  function anPin(netz, tabelle, pinName, funktion = netz.funktion) {
    netz.pins.push({ pin: pinName, funktion });
    if (!tabellePins[tabelle]) tabellePins[tabelle] = [];
    if (!tabellePins[tabelle].includes(pinName)) tabellePins[tabelle].push(pinName);
    bauteilTabelle[pinName.split('.')[0]] = tabelle;
  }

  const bond = (tabelle) => neuesNetz(tabelle, 'PE', 16, { farbe: 'blank', kabeltyp: null });

  // Fehlerwiderstände (sim-vdo) für die Fehlertabelle in netzplan.md. Ein
  // Wert 0 oder ein fehlender Wert ist kein Fehler.
  const fehlerNetze = [];
  const fehlerAuf = (netz, widerstand, ort) => {
    if (widerstand > 0) fehlerNetze.push({ netz: netz.id, widerstand, ort });
  };
  // PE-Fehler sitzen an Kontakten (PE-Konzept in docs/KONZEPT.md): Netz und
  // Pin des Bauteils, an dem die Ader klemmt.
  const fehlerAmKontakt = (netz, pin, widerstand, ort) => {
    if (widerstand > 0) fehlerNetze.push({ netz: netz.id, widerstand, ort, pin });
  };
  return { netze, tabellePins, bauteilTabelle, neuesNetz, anPin, bond, fehlerNetze, fehlerAuf, fehlerAmKontakt };
}

// Reihenklemmen und Endstellen der Stromkreise in Tabelle `tab` (UV und HV
// gleich): Ader vom LS-Ausgang bzw. vom N der Gruppe auf die Reihenklemme,
// Leitung weiter zur Endstelle. `zubringer` (PE) klemmt an der ersten
// PE-Reihenklemme, alle PE-Reihenklemmen kontaktieren ihre Hutschiene.
function verdrahteReihenklemmen(bk, sks, tab, zubringer) {
  const { neuesNetz, anPin, bond, fehlerAuf, fehlerAmKontakt } = bk;
  const bondR = bond(tab);
  sks.forEach((s, index) => {
    const mehrphasig = s.phasen.length > 1;
    s.reihenklemmen = [];
    // Linksdrehfeld (sim-wme): L2 und L3 an der Endstelle vertauscht angeklemmt.
    const kontaktNr = (p, j) => (s.linksdrehfeld && p === 'L2' ? 3 : s.linksdrehfeld && p === 'L3' ? 2 : j + 1);
    s.phasen.forEach((p, j) => {
      const rk = mehrphasig ? `Reihenklemme_L${p.replace('L', '')}_SK${s.nr}` : `Reihenklemme_L_SK${s.nr}`;
      s.reihenklemmen.push(rk);
      anPin(s.lsAus[j], tab, `${rk}.i1`);
      const ende = neuesNetz(tab, p, s.q, { kabeltyp: KABEL_LEITUNG });
      anPin(ende, tab, `${rk}.o1`);
      anPin(ende, tab, `Endstelle_SK${s.nr}.i${kontaktNr(p, j)}`);
      fehlerAuf(ende, s.fehlerL.werte[j], `SK${s.nr} Zuleitung ${p}`);
    });
    s.reihenklemmen.push(`Reihenklemme_N_SK${s.nr}`, `Reihenklemme_PE_SK${s.nr}`);

    anPin(s.gruppeN, tab, `Reihenklemme_N_SK${s.nr}.i1`);
    const nEnde = neuesNetz(tab, 'N', s.q, { kabeltyp: KABEL_LEITUNG });
    anPin(nEnde, tab, `Reihenklemme_N_SK${s.nr}.o1`);
    anPin(nEnde, tab, `Endstelle_SK${s.nr}.i${s.phasen.length + 1}`);
    fehlerAuf(nEnde, s.fehlerN.werte[0], `SK${s.nr} Zuleitung N`);

    if (index === 0) anPin(zubringer, tab, `Reihenklemme_PE_SK${s.nr}.io1`);
    const peEnde = neuesNetz(tab, 'PE', s.q, { kabeltyp: KABEL_LEITUNG });
    anPin(peEnde, tab, `Reihenklemme_PE_SK${s.nr}.io2`);
    fehlerAmKontakt(peEnde, `Reihenklemme_PE_SK${s.nr}.io2`, s.fehlerPE.werte[0], `SK${s.nr} Zuleitung PE`);
    anPin(peEnde, tab, `Endstelle_SK${s.nr}.i${s.phasen.length + 2}`);
    anPin(bondR, tab, `Reihenklemme_PE_SK${s.nr}.io3`);
  });
  anPin(bondR, tab, tab);
}

function baueModell(anf) {
  const bk = netzBaukasten();
  const { netze, tabellePins, neuesNetz, anPin, bond, fehlerNetze, fehlerAuf, fehlerAmKontakt } = bk;

  // Hutschienen: H1 = Hauptschalter + Klemmen, dann Gruppen (je bis 16 TE), zuletzt Reihenklemmen.
  const schienen = verteileAufHutschienen(anf);
  const tabelleReihenklemmen = `H${schienen.length + 2}`;
  const tabellenIds = ['H1', ...schienen.map((s) => s.id), tabelleReihenklemmen];

  const hs3 = anf.hsPole === 3;
  const phasenHS = hs3 ? ['L1', 'L2', 'L3'] : ['L1'];
  const qHS = querschnittFuerStrom(anf.hsA);
  const qEin = Math.max(16, qHS);

  // H1: Einspeisung, Hauptschalter, Klemmen
  const einspeisung = {};
  for (const p of phasenHS) {
    einspeisung[p] = neuesNetz('H1', p, qEin, { kabeltyp: KABEL_LEITUNG });
    anPin(einspeisung[p], 'H1', `Einspeisung.${p}`);
    if (hs3) anPin(einspeisung[p], 'H1', `${p}-Klemme.i1`);
  }
  const nEin = neuesNetz('H1', 'N', qEin, { kabeltyp: KABEL_LEITUNG });
  anPin(nEin, 'H1', 'Einspeisung.N');
  if (hs3) anPin(nEin, 'H1', 'N-Klemme.i1');
  const peEin = neuesNetz('H1', 'PE', qEin, { kabeltyp: KABEL_LEITUNG });
  anPin(peEin, 'H1', 'Einspeisung.PE');
  anPin(peEin, 'H1', 'PE-Klemme.io1');
  fehlerAmKontakt(peEin, 'PE-Klemme.io1', anf.peEinspeisungFehler.werte[0], 'Einspeisung PE');
  // Fehler an der Einspeisung liegen vor der Zref-Messstelle (Hauptschalter-
  // Ausgang): Zs der Hauptleitung und alle Zi/Zs auf diesem Leiter steigen.
  // Zref wird auf L1 und N gemessen, ein Fehler auf L1 oder N steckt also auch
  // in Zref und hebt sich im ΔU auf, ein Fehler auf L2/L3 erhöht ΔU.
  phasenHS.forEach((p, k) => fehlerAuf(einspeisung[p], anf.einspeisungFehlerL.werte[k], `Einspeisung ${p}`));
  fehlerAuf(nEin, anf.einspeisungFehlerN.werte[0], 'Einspeisung N');

  const hsAus = {};
  let nUngeschaltet;
  if (hs3) {
    phasenHS.forEach((p, k) => {
      const ein = neuesNetz('H1', p, qHS);
      anPin(ein, 'H1', `${p}-Klemme.o1`);
      anPin(ein, 'H1', `Hauptschalter.i${k + 1}`);
    });
    phasenHS.forEach((p, k) => {
      hsAus[p] = neuesNetz('H1', p, qHS);
      anPin(hsAus[p], 'H1', `Hauptschalter.o${k + 1}`);
    });
    nUngeschaltet = neuesNetz('H1', 'N', qHS);
    anPin(nUngeschaltet, 'H1', 'N-Klemme.o1');
  } else {
    anPin(einspeisung.L1, 'H1', 'Hauptschalter.i1');
    anPin(nEin, 'H1', 'Hauptschalter.i2');
    hsAus.L1 = neuesNetz('H1', 'L1', qHS);
    anPin(hsAus.L1, 'H1', 'Hauptschalter.o1');
    nUngeschaltet = neuesNetz('H1', 'N', qHS);
    anPin(nUngeschaltet, 'H1', 'Hauptschalter.o2');
  }
  const zubringer = neuesNetz('H1', 'PE', 2.5);
  anPin(zubringer, 'H1', 'PE-Klemme.io2');
  fehlerAmKontakt(zubringer, 'PE-Klemme.io2', anf.peZubringerFehler.werte[0], 'PE-Klemme Zubringer');
  // Die PE-Klemme kontaktiert ihre Hutschiene H1 (Standard). Ohne Kontakt hat
  // H1 keinen PE-Anschluss (sim-kfb); der Bond bleibt mit der Hutschiene allein.
  const bondH1 = bond('H1');
  if (anf.peKlemmeHutschieneRoh !== 'nein') anPin(bondH1, 'H1', 'PE-Klemme.io3');
  anPin(bondH1, 'H1', 'H1');

  // Stromkreise vorbereiten
  const sks = anf.stromkreise.map((s) => ({
    ...s,
    nr: parseInt(s.name.replace('SK', ''), 10),
    phasen: s.lsPole === 3 ? ['L1', 'L2', 'L3'] : [s.phase],
    // Höchstens bis zum Klemmbereich der Dosen; reicht das für den LS nicht,
    // ist es ein Mangel (Mindestquerschnitt, sim-frs).
    q: Math.min(querschnittFuerStrom(s.lsA), klemmbereich(s.dosenTypen))
  }));

  // Gruppen auf ihren Hutschienen
  const gruppenInfo = [];
  let rcdZaehler = 0;
  for (const schiene of schienen) {
    for (const g of schiene.gruppen) {
      const tab = schiene.id;
      const gruppenSks = sks.filter((s) => s.gruppe === g.id);
      const rcdName = g.rcdPole ? `RCD${++rcdZaehler}` : null;
      let gruppeN;

      if (rcdName) {
        const rcdPhasen = g.rcdPole === 4 ? ['L1', 'L2', 'L3'] : [gruppenSks[0].phasen[0]];
        rcdPhasen.forEach((p, k) => anPin(hsAus[p], tab, `${rcdName}.i${k + 1}`));
        anPin(nUngeschaltet, tab, `${rcdName}.i${rcdPhasen.length + 1}`);
        const rcdNAusgang = `${rcdName}.o${rcdPhasen.length + 1}`;
        // Gemeinsames N der Gruppe für LS ohne AFDD. Ein LS mit AFDD schaltet
        // N selbst und bekommt eine eigene N-Ader vom RCD (wie testcase_05).
        const normaleSks = gruppenSks.filter((s) => !s.afdd);
        if (normaleSks.length > 0) {
          gruppeN = neuesNetz(tab, 'N', Math.max(...normaleSks.map((s) => s.q)));
          anPin(gruppeN, tab, rcdNAusgang);
          fehlerAuf(gruppeN, g.fehlerN.werte[0], `${rcdName} Ausgang N`);
        }
        for (const s of gruppenSks.filter((k) => k.afdd)) {
          const nZweig = neuesNetz(tab, 'N', s.q);
          anPin(nZweig, tab, rcdNAusgang);
          anPin(nZweig, tab, `LS${s.nr}.i2`);
          fehlerAuf(nZweig, g.fehlerN.werte[0], `${rcdName} Ausgang N (zu LS${s.nr})`);
        }
        for (const s of gruppenSks) {
          s.phasen.forEach((p, j) => {
            const zweig = neuesNetz(tab, p, s.q);
            anPin(zweig, tab, `${rcdName}.o${rcdPhasen.indexOf(p) + 1}`);
            anPin(zweig, tab, `LS${s.nr}.i${j + 1}`);
            // Gruppen-Fehler am RCD-Ausgang: jeder LS hat eine eigene Ader
            // vom RCD, jede bekommt den Wert, damit jeder Stromkreis ihn
            // genau einmal sieht.
            fehlerAuf(zweig, g.fehlerL.werte[rcdPhasen.indexOf(p)], `${rcdName} Ausgang ${p} (zu LS${s.nr})`);
          });
        }
      } else {
        const s = gruppenSks[0];
        s.phasen.forEach((p, j) => anPin(hsAus[p], tab, `LS${s.nr}.i${j + 1}`));
        // Ein RCBO schaltet N mit: ungeschaltetes N an seinen letzten Pol.
        if (s.rcbo) anPin(nUngeschaltet, tab, `LS${s.nr}.i${s.phasen.length + 1}`);
        gruppeN = nUngeschaltet;
      }

      for (const s of gruppenSks) {
        s.lsAus = s.phasen.map((p, j) => {
          const aus = neuesNetz(tab, p, s.q);
          anPin(aus, tab, `LS${s.nr}.o${j + 1}`);
          return aus;
        });
        if (s.afdd || s.rcbo) {
          // Geschaltetes N vom Ausgang des AFDD bzw. RCBO zur N-Reihenklemme.
          s.gruppeN = neuesNetz(tab, 'N', s.q);
          anPin(s.gruppeN, tab, `LS${s.nr}.o${s.phasen.length + 1}`);
        } else {
          s.gruppeN = gruppeN;
        }
      }
      gruppenInfo.push({ gruppe: g, rcdName, sks: gruppenSks, tabelle: tab });
    }
    // Eigene PE-Klemme der Hutschiene (sim-kfb), wenn eine Gruppe darauf sie
    // verlangt: Ader von der unteren PE-Klemme (io2), Kontakt zur Hutschiene.
    if (schiene.gruppen.some((g) => g.peKlemmeRoh === 'ja')) {
      const tab = schiene.id;
      const zuleitung = neuesNetz(tab, 'PE', 2.5);
      anPin(zuleitung, 'H1', 'PE-Klemme.io2');
      anPin(zuleitung, tab, `PE-Klemme_${tab}.io1`);
      const bondGruppe = bond(tab);
      anPin(bondGruppe, tab, `PE-Klemme_${tab}.io3`);
      anPin(bondGruppe, tab, tab);
      schiene.peKlemme = `PE-Klemme_${tab}`;
    }
  }

  // Reihenklemmen und Endstellen
  verdrahteReihenklemmen(bk, sks, tabelleReihenklemmen, zubringer);
  for (const t of tabellenIds) {
    if (!tabellePins[t]) tabellePins[t] = [];
    if (!tabellePins[t].includes(t)) tabellePins[t].push(t);
  }

  const endstellen = Object.fromEntries(sks.map((s) => [`Endstelle_SK${s.nr}`, {
    klemmbereich: klemmbereich(s.dosenTypen), anschlussdose: s.dosenTypen.some((t) => ANSCHLUSSDOSEN.includes(t))
  }]));
  const fehlverdrahtungFehler = wendeFehlverdrahtungAn(anf.fehlverdrahtung, netze, fehlerNetze, (quelle, funktion, querschnitt, optionen) => neuesNetz(quelle, funktion, querschnitt, optionen), endstellen);

  return { netze, tabellePins, tabellenIds, schienen, gruppenInfo, sks, hs3, qHS, fehlerNetze, fehlverdrahtungFehler };
}

// --- Fehlverdrahtung (sim-frs) ---

const LEITER = /^(L[123]?|N|PE)$/i;

// Ein Ende einer Ader, z.B. "RCD1 N", "LS3 L1", "Reihenklemme SK2 N",
// "Endstelle SK3 L1". `seite` 'von' sucht Ausgänge (oN, PE io2), 'nach'
// Eingänge (iN, PE io1). Liefert die passenden Pins [{ pin, funktion }].
function findeEnde(text, seite, netze) {
  const woerter = text.split(/[\s_]+/).filter(Boolean);
  const leiter = woerter.find((w) => LEITER.test(w))?.toUpperCase();
  const sk = woerter.find((w) => /^SK\d+$/i.test(w))?.toUpperCase();
  const typ = woerter.find((w) => !LEITER.test(w) && !/^SK\d+$/i.test(w));
  if (!leiter || !typ) return [];
  const passtBauteil = (bauteil) => {
    if (/^reihenklemme$/i.test(typ)) {
      const m = bauteil.match(/^Reihenklemme_(L\d?|N|PE)_(SK\d+)$/);
      return !!m && m[2] === sk;
    }
    if (/^endstelle$/i.test(typ)) return bauteil === `Endstelle_${sk}`;
    return bauteil.toLowerCase() === typ.toLowerCase();
  };
  const passtSeite = (anschluss) => (seite === 'von' ? /^(o\d+|io2)$/ : /^(i\d+|io1)$/).test(anschluss)
    || (seite === 'nach' && /^Endstelle_/.test(anschluss));
  const passtLeiter = (funktion) => (leiter === 'L' ? /^L[123]$/.test(funktion) : funktion === leiter);
  const treffer = new Map();
  for (const netz of netze) {
    for (const p of netz.pins) {
      const [bauteil, anschluss] = p.pin.split('.');
      if (!anschluss || !passtBauteil(bauteil) || !passtLeiter(p.funktion)) continue;
      if (!(seite === 'nach' && bauteil.startsWith('Endstelle_') ? /^i\d+$/.test(anschluss) : passtSeite(anschluss))) continue;
      treffer.set(p.pin, p);
    }
  }
  return [...treffer.values()];
}

// Setzt Farbe, Querschnitt und Kabeltyp einzelner Adern. Hängen an dem Netz
// zwischen Von und Nach noch weitere Anschlüsse (z.B. Gruppen-N zu mehreren
// Reihenklemmen), wird genau dieser Zweig als eigenes Netz abgetrennt; der
// Von-Anschluss hängt dann an beiden Netzen (eine Schraube, zwei Adern).
// Ein geänderter Querschnitt an der Leitung zur Dose macht alle Adern dieses
// Stromkreises zur Dose zu Einzeladern H07V-K (eine NYM hat für alle Adern
// denselben Querschnitt); die Zeile selbst darf H07V-U vorgeben, NYM-J ist
// dann ein Widerspruch. Haben danach alle Adern zur Dose denselben
// Querschnitt, ist es eine durchgehend andere NYM (z.B. NYM-J 5x4 statt 5x6,
// sim-asn): die Leitung bleibt NYM-J. Ein Querschnitt über dem Klemmbereich der Dose passt
// nicht in die Klemme und wird abgelehnt, ebenso eine andere Farbe an einer
// Anschlussdose (dort steckt jede Ader in der Klemme ihrer Farbe).
// Liefert Fehlermeldungen.
function wendeFehlverdrahtungAn(zeilen, netze, fehlerNetze, neuesNetz, endstellen = {}) {
  const fehler = [];
  // Erst alle Zeilen einlesen, dann die Kabelart je Leitung zur Dose
  // festlegen, damit die Reihenfolge der Zeilen keine Rolle spielt.
  const geaenderteEndstellen = new Set();
  const kabeltypen = [];
  zeilen.forEach((f, i) => {
    const ort = `Fehlverdrahtung Zeile ${i + 1} (${f.von} -> ${f.nach})`;
    const von = findeEnde(f.von, 'von', netze);
    const nach = findeEnde(f.nach, 'nach', netze);
    if (von.length !== 1) { fehler.push(`${ort}: Von "${f.von}" ${von.length === 0 ? 'nicht gefunden' : `nicht eindeutig (${von.map((p) => p.pin).join(', ')})`}`); return; }
    if (nach.length !== 1) { fehler.push(`${ort}: Nach "${f.nach}" ${nach.length === 0 ? 'nicht gefunden' : `nicht eindeutig (${nach.map((p) => p.pin).join(', ')})`}`); return; }
    const [vonPin, nachPin] = [von[0].pin, nach[0].pin];
    const endstelle = nachPin.match(/^(Endstelle_SK\d+)\./)?.[1];
    if (endstelle && f.querschnittRoh && f.querschnitt > (endstellen[endstelle]?.klemmbereich ?? Infinity)) {
      fehler.push(`${ort}: ${f.querschnittRoh} mm² passt nicht in die Klemme der Dose (Klemmbereich ${String(endstellen[endstelle].klemmbereich).replace('.', ',')} mm²)`);
      return;
    }
    if (endstelle && f.farbe && endstellen[endstelle]?.anschlussdose) {
      fehler.push(`${ort}: an einer Anschlussdose steckt jede Ader in der Klemme ihrer Farbe, eine andere Farbe gibt es nur an Steckdosen oder im Schaltkasten`);
      return;
    }
    let netz = netze.find((n) => n.pins.some((p) => p.pin === vonPin) && n.pins.some((p) => p.pin === nachPin));
    if (!netz) {
      const partner = netze.filter((n) => n.pins.some((p) => p.pin === vonPin)).flatMap((n) => n.pins.map((p) => p.pin)).filter((p) => p !== vonPin);
      fehler.push(`${ort}: nicht direkt verbunden, ${vonPin} führt zu ${partner.join(', ') || 'nichts'}`);
      return;
    }
    if (netz.pins.length > 2) {
      const zweig = neuesNetz(netz.quelle, netz.funktion, netz.querschnitt, { farbe: netz.farbe, kabeltyp: netz.kabeltyp });
      zweig.pins.push(netz.pins.find((p) => p.pin === vonPin), netz.pins.find((p) => p.pin === nachPin));
      netz.pins = netz.pins.filter((p) => p.pin !== nachPin);
      for (const e of fehlerNetze.filter((x) => x.netz === netz.id)) {
        if (e.pin === nachPin) e.netz = zweig.id;
        else if (!e.pin || e.pin === vonPin) fehlerNetze.push({ ...e, netz: zweig.id });
      }
      netz = zweig;
    }
    if (f.farbe) netz.farbe = f.farbe;
    // Nur ein tatsächlich anderer Querschnitt macht aus der NYM Einzeladern.
    if (endstelle && f.querschnittRoh && f.querschnitt !== netz.querschnitt) geaenderteEndstellen.add(endstelle);
    if (f.querschnittRoh) netz.querschnitt = f.querschnitt;
    if (f.kabeltyp) kabeltypen.push({ netz, kabeltyp: f.kabeltyp, endstelle, ort });
  });
  for (const endstelle of geaenderteEndstellen) {
    const leitung = netze.filter((x) => x.pins.some((p) => p.pin.startsWith(`${endstelle}.`)));
    if (new Set(leitung.map((n) => n.querschnitt)).size === 1) continue;
    for (const k of kabeltypen.filter((x) => x.endstelle === endstelle && x.kabeltyp === 'NYM-J')) {
      fehler.push(`${k.ort}: an dieser Leitung zur Dose hat eine Ader einen anderen Querschnitt, eine NYM-J hat aber für alle Adern denselben; es sind Einzeladern (Kabeltyp leer, H07V-K oder H07V-U)`);
    }
    for (const n of leitung) n.kabeltyp = 'H07V-K';
  }
  for (const k of kabeltypen) k.netz.kabeltyp = k.kabeltyp;
  return fehler;
}

// --- netzplan.md schreiben ---

function schreibeNetzplan(anf, modell, demoName) {
  const { netze, tabellePins, tabellenIds, fehlerNetze } = modell;

  const zeilen = [];
  zeilen.push(`# Netzplan – ${demoName}`, '');
  zeilen.push('Aus `anforderung.md` erzeugt (`tools/demo_erstellung.js`), nicht von Hand ändern.', '');
  zeilen.push(...(modell.hv ? hvTabellenBeschreibung(modell) : uvTabellenBeschreibung(anf, modell)));
  zeilen.push('Jede Tabelle zeigt nur ihre eigenen (Home-)Pins. Ein Netz, das über eine Tabellengrenze hinweg');
  zeilen.push('weiterläuft, taucht als Spalte in beiden Tabellen auf; die Zeile **Quelle** zeigt, aus welcher');
  zeilen.push('Hutschiene dieses Netz stammt.', '');
  zeilen.push('**Pin-Konvention:** `<Bauteil>.<i|o><Nr>` (`i` = Eingang, `o` = Ausgang). Bei PE-Bauteilen');
  zeilen.push('`io1`/`io2`/`io3`: `io3` ist immer die Hutschiene, `io1`/`io2` tragen je genau eine Ader.', '', '---', '');

  tabellenIds.forEach((tab, index) => {
    const pins = tabellePins[tab];
    const spalten = netze.filter((n) => n.pins.some((p) => pins.includes(p.pin)));
    zeilen.push(`## Tabelle ${index + 1}: ${tab}`, '');
    const kopf = ['Pin', ...spalten.map((n) => n.id)];
    zeilen.push(`| ${kopf.join(' | ')} |`);
    zeilen.push(`|${kopf.map(() => ':---:').join('|')}|`);
    zeilen.push(`| **Quelle** | ${spalten.map((n) => n.quelle).join(' | ')} |`);
    zeilen.push(`| **Farbe** | ${spalten.map((n) => n.farbe).join(' | ')} |`);
    zeilen.push(`| **Querschnitt (mm²)** | ${spalten.map((n) => n.querschnitt).join(' | ')} |`);
    zeilen.push(`| **Kabeltyp** | ${spalten.map((n) => n.kabeltyp ?? '–').join(' | ')} |`);
    for (const pin of pins) {
      const zellen = spalten.map((n) => n.pins.find((p) => p.pin === pin)?.funktion ?? '');
      zeilen.push(`| ${pin} | ${zellen.join(' | ')} |`);
    }
    zeilen.push('', '---', '');
  });

  if (fehlerNetze.length > 0) {
    zeilen.push('## Fehlertabelle', '');
    zeilen.push('Fehler-Widerstände aus der Anforderung - Netze ohne Eintrag gelten als 0Ω.', '');
    // Spalte Pin nur, wenn es Kontaktfehler (PE) gibt - bestehende Netzpläne
    // bleiben unverändert.
    const mitPin = fehlerNetze.some((f) => f.pin);
    zeilen.push(mitPin ? '| Netz | Widerstand (Ω) | Ort | Pin |' : '| Netz | Widerstand (Ω) | Ort |',
      mitPin ? '| ---- | --------------- | --- | --- |' : '| ---- | --------------- | --- |');
    for (const f of fehlerNetze) {
      zeilen.push(`| ${f.netz} | ${String(f.widerstand).replace('.', ',')} | ${f.ort} |${mitPin ? ` ${f.pin ?? ''} |` : ''}`);
    }
    zeilen.push('');
  }
  return zeilen.join('\n') + '\n';
}

// Einleitung des Netzplans einer UV: was auf welcher Hutschiene sitzt.
function uvTabellenBeschreibung(anf, modell) {
  const { tabellenIds, schienen, gruppenInfo, hs3 } = modell;
  const letzte = tabellenIds[tabellenIds.length - 1];
  const zeilen = [];
  zeilen.push(`Physische Zeilen (Hutschienen), je eine eigene Tabelle:`);
  zeilen.push(`- **H1** = Hauptschalter (${anf.hsPole}-polig) + ${hs3 ? 'L1-/L2-/L3-/N-/PE-Klemme' : 'PE-Klemme'} (unterste Zeile)`);
  for (const s of schienen) {
    const beschr = s.gruppen.map((g) => {
      const info = gruppenInfo.find((i) => i.gruppe === g);
      if (g.rcbo) return `Gruppe ${g.id} (RCBO LS${info.sks[0].nr}, ${lsGeraetePole(info.sks[0])}-polig)`;
      return `Gruppe ${g.id} (${info.rcdName ? `${info.rcdName}, ${g.rcdPole}-polig, + ` : 'ohne RCD, '}${info.sks.map((k) => `LS${k.nr}${k.afdd ? ' mit AFDD' : ''}`).join('/')})`;
    }).join(' und ');
    zeilen.push(`- **${s.id}** = ${beschr}`);
  }
  zeilen.push(`- **${letzte}** = Reihenklemmen (oberste Zeile)`, '');
  return zeilen;
}

// --- bauteile.md schreiben ---

// Der Schaltkasten ist 640 px breit, eine Dosen-Zelle 190 px: mehr als 3 Spalten ragen über den Rand.
const MAX_DOSEN_SPALTEN = 3;

// Angegebener Zahlenwert (Komma oder Punkt), sonst der Standard.
function wertOderStandard(roh, standard) {
  return roh === '' ? standard : zahl(roh);
}

// Fehlerstrom, RCD-Testwerte, Riso Elektronik und Prüftaste einer Gruppe:
// beim RCD in seiner Zeile, beim RCBO in der Zeile des LS (sim-8as).
function rcdSpaltenWerte(g, mitPruefTasteDefekt) {
  return {
    Fehlerstrom: g.fehlerstrom, UB: 1,
    tA: wertOderStandard(g.tAcRoh, 22), IA: wertOderStandard(g.imessAcRoh, Math.round(g.fehlerstrom * 0.6)),
    ...(generator.RCD_GLEICHSTROM_TYPEN.includes(g.typ) ? {
      'tA DC': wertOderStandard(g.tDcRoh, generator.rcdGleichstromStandard(g.fehlerstrom).tA),
      'IA DC': wertOderStandard(g.imessDcRoh, generator.rcdGleichstromStandard(g.fehlerstrom).iA)
    } : {}),
    ...(g.risoElektronikRoh ? { 'Riso Elektronik (MΩ)': g.risoElektronikRoh } : {}),
    ...(mitPruefTasteDefekt ? { 'Prüftaste defekt': g.pruefTasteDefektRoh === 'ja' ? 'ja' : 'nein' } : {})
  };
}

// Zelle Schaltvermögen in bauteile.md (sim-xbq): nur mit Wert, sonst "–" =
// Standard des Generators.
const schaltvermoegenSpalte = (roh) => (roh !== '' ? { 'Schaltvermögen': zahl(roh) } : {});

function schreibeBauteile(anf, modell, demoName) {
  const { gruppenInfo, sks, hs3, qHS } = modell;
  // Spalte AFDD nur, wenn es einen LS mit AFDD gibt (generate_anlage.js liest
  // sie optional).
  // Ebenso die Spalte Riso Elektronik nur, wenn ein Wert gesetzt ist (sim-qha).
  const mitRisoElektronik = anf.gruppen.some((g) => g.risoElektronikRoh) || sks.some((s) => s.risoElektronikRoh);
  const mitPruefTasteDefekt = anf.gruppen.some((g) => g.pruefTasteDefektRoh === 'ja');
  const mitGleichstrom = gruppenInfo.some((i) => (i.rcdName || i.gruppe.rcbo) && generator.RCD_GLEICHSTROM_TYPEN.includes(i.gruppe.typ));
  const SPALTEN = ['Bauteil', 'Gruppe', 'Typ/Charakteristik', 'Fehlerstrom', 'Nennstrom', 'Max. Querschnitt', 'Pole', 'Selektiv', 'Abklemmen', 'Anzahl LS', 'tA', 'IA', 'UB',
    ...(mitGleichstrom ? ['tA DC', 'IA DC'] : []), ...(mitPruefTasteDefekt ? ['Prüftaste defekt'] : []),
    ...(sks.some((s) => s.afdd) ? ['AFDD'] : []), ...(sks.some((s) => s.rcbo) ? ['RCBO'] : []), ...(mitRisoElektronik ? ['Riso Elektronik (MΩ)'] : []),
    ...(mitKennzeichnung(anf) ? ['Kennzeichen'] : []), ...(mitSchaltvermoegen(anf) ? ['Schaltvermögen'] : [])];
  const kennzeichenSpalte = (roh) => (mitKennzeichnung(anf) ? { Kennzeichen: kennzeichenZelle(roh) } : {});
  const zeile = (werte) => `| ${SPALTEN.map((s) => werte[s] ?? '–').join(' | ')} |`;

  const zeilen = [];
  zeilen.push(`# Bauteile – ${anf.name}`, '');
  zeilen.push('Aus `anforderung.md` erzeugt (`tools/demo_erstellung.js`), nicht von Hand ändern.', '');
  zeilen.push('## Bauteile', '');
  zeilen.push(`| ${SPALTEN.join(' | ')} |`);
  zeilen.push(`|${SPALTEN.map(() => '---').join('|')}|`);
  zeilen.push(zeile({ Bauteil: '**Einheit**', Gruppe: '', 'Typ/Charakteristik': '', Fehlerstrom: 'mA', Nennstrom: 'A', 'Max. Querschnitt': 'mm²', Pole: '', Selektiv: '', Abklemmen: '', 'Anzahl LS': '', tA: 'ms', IA: 'mA', UB: 'V', 'tA DC': 'ms', 'IA DC': 'mA', 'Schaltvermögen': 'A' }));
  zeilen.push(zeile({ Bauteil: 'Hauptschalter', Nennstrom: anf.hsA, 'Max. Querschnitt': Math.max(16, qHS), Pole: anf.hsPole }));
  const klemmen = hs3 ? ['L1-Klemme', 'L2-Klemme', 'L3-Klemme', 'N-Klemme', 'PE-Klemme'] : ['PE-Klemme'];
  for (const k of klemmen) zeilen.push(zeile({ Bauteil: k, Nennstrom: 63, 'Max. Querschnitt': 16 }));
  for (const schiene of modell.schienen.filter((sch) => sch.peKlemme)) {
    zeilen.push(zeile({ Bauteil: schiene.peKlemme, Nennstrom: 63, 'Max. Querschnitt': 16 }));
  }

  const rcdSpalten = (g) => rcdSpaltenWerte(g, mitPruefTasteDefekt);
  for (const info of gruppenInfo) {
    const g = info.gruppe;
    if (info.rcdName) {
      zeilen.push(zeile({
        Bauteil: info.rcdName, Gruppe: g.id, 'Typ/Charakteristik': g.typ,
        Nennstrom: g.nennstrom, 'Max. Querschnitt': 16, Pole: g.rcdPole, Selektiv: g.selektiv, Abklemmen: g.abklemmen,
        'Anzahl LS': info.sks.length, ...rcdSpalten(g), ...kennzeichenSpalte(g.rcdKennzeichenRoh),
        ...schaltvermoegenSpalte(g.rcdSchaltvermoegenRoh)
      }));
    }
    for (const s of info.sks) {
      zeilen.push(zeile({
        Bauteil: `LS${s.nr}`, Gruppe: g.id, 'Typ/Charakteristik': s.lsChar, Nennstrom: s.lsA, 'Max. Querschnitt': 16, Pole: lsGeraetePole(s),
        ...(s.afdd ? { AFDD: 'ja' } : {}), ...(s.risoElektronikRoh ? { 'Riso Elektronik (MΩ)': s.risoElektronikRoh } : {}),
        ...(s.rcbo ? { RCBO: g.typ, ...rcdSpalten(g) } : {}), ...kennzeichenSpalte(s.lsKennzeichenRoh),
        ...schaltvermoegenSpalte(s.lsSchaltvermoegenRoh)
      }));
    }
  }
  for (const s of sks) {
    for (const rk of s.reihenklemmen) {
      zeilen.push(zeile({ Bauteil: rk, Nennstrom: 16, 'Max. Querschnitt': naechsterKlemmenQuerschnitt(s.q), Pole: 1 }));
    }
  }

  zeilen.push('', '## Stromkreise', '');
  zeilen.push('| Stromkreis | Ziel | Endstelle |', '|---|---|---|');
  for (const s of sks) zeilen.push(`| ${s.name} | ${s.ziel} | ${s.endstelle} |`);

  schreibePlatzierung(zeilen, anf, sks);

  // Legende (sim-mb5): Gerät als Bauteilname, Text leer = Ziel des
  // Stromkreises bzw. "RCD" und die Ziele der Gruppe.
  if (anf.legende !== null) {
    zeilen.push('', '## Legende', '');
    zeilen.push('| Bauteil | Kennzeichen | Text |', '|---|---|---|');
    for (const e of anf.legende) {
      const s = sks.find((x) => x.name === e.geraet);
      const info = gruppenInfo.find((i) => i.gruppe.id === e.geraet);
      const bauteil = s ? `LS${s.nr}` : info.rcdName;
      const text = e.text || (s ? s.ziel : `RCD ${info.sks.map((x) => x.ziel).join(', ')}`);
      zeilen.push(`| ${bauteil} | ${e.kennzeichen} | ${text} |`);
    }
  }

  zeilen.push('', '## Anlage (Kopfdaten)', '');
  zeilen.push('| Feld | Wert | Einheit |', '|---|---|---|');
  zeilen.push(`| Name | ${anf.name} | – |`);
  zeilen.push(`| Beschreibung | ${anf.beschreibung} | – |`);
  // Anlagenbezeichnung für das Schild im Schaltkasten (sim-3jr), aus dem Namen
  // der Demo bzw. des Testcases, unabhängig vom Ordner, in dem erzeugt wird.
  if (generator.anlagenBezeichnung(demoName)) zeilen.push(`| Anlagenbezeichnung | ${generator.anlagenBezeichnung(demoName)} | – |`);
  if (anf.standort) zeilen.push(`| Standort | ${anf.standort} | – |`);
  zeilen.push(`| Netzform | ${anf.netzform} | – |`);
  zeilen.push('| Spannung Einspeisung | 400 | V |');
  zeilen.push(`| Spannung Stromkreise | ${sks.some((s) => s.lsPole === 3) ? 400 : 230} | V |`);
  if (anf.vorimpedanz !== null) zeilen.push(`| Vorimpedanz | ${String(anf.vorimpedanz).replace('.', ',')} | Ω |`);

  schreibePunkte(zeilen, anf);
  return zeilen.join('\n') + '\n';
}

// Raster der Steckdosen in bauteile.md (höchstens MAX_DOSEN_SPALTEN Spalten).
function schreibePlatzierung(zeilen, anf, sks) {
  zeilen.push('', '## Steckdosen (Platzierung)', '');
  zeilen.push('Raster für die Anordnung der Steckdosen/Anschlussdosen oberhalb des Schaltkastens.', '');
  const spalten = Math.min(sks.length, MAX_DOSEN_SPALTEN);
  zeilen.push(`|         | ${Array.from({ length: spalten }, (_, i) => `Spalte ${i + 1}`).join(' | ')} |`);
  zeilen.push(`|---------|${Array.from({ length: spalten }, () => '----------').join('|')}|`);
  let reihenNr = 0;
  for (let b = 0; b < sks.length; b += MAX_DOSEN_SPALTEN) {
    const block = sks.slice(b, b + MAX_DOSEN_SPALTEN);
    const reihen = Math.max(...block.map((s) => s.dosen));
    for (let r = 0; r < reihen; r++) {
      // Weicht der Typ der Dose vom Haupttyp des Stromkreises ab, steht er
      // in der Zelle ("SK1:Lichtauslass", sim-lfi).
      // Ein Schild abweichend vom Standard steht dahinter ("SK1#SK3", sim-2ax),
      // zuletzt der Klappdeckel ("SK1+Deckel", "SK1+Deckel fehlt", sim-brg).
      const zelle = (s) => {
        const schild = mitKennzeichnung(anf) ? dosenSchilder(s)[r] : '';
        return (s.dosenTypen[r] === s.endstelle ? s.name : `${s.name}:${s.dosenTypen[r]}`) + (schild ? `#${schild}` : '')
          + ({ ja: '+Deckel', fehlt: '+Deckel fehlt' }[klappdeckel(s)[r]] ?? '')
          + doseFehlerZelle(anf, s, r + 1);
      };
      const zellen = Array.from({ length: spalten }, (_, i) => (block[i] && r < block[i].dosen ? zelle(block[i]) : '–'));
      zeilen.push(`| Reihe ${++reihenNr} | ${zellen.join(' | ')} |`);
    }
  }
}

// Erwartete Punkte für Mängel und Beurteilung (sim-03t), nur die aktiven.
function schreibePunkte(zeilen, anf) {
  for (const [titel, punkte] of [['Mängel', anf.maengel], ['Beurteilung', anf.beurteilung]]) {
    if (punkte.length === 0) continue;
    zeilen.push('', `## ${titel}`, '');
    zeilen.push('| Punkt | Schlüsselwörter |', '|---|---|');
    for (const p of punkte) zeilen.push(`| ${p.punkt} | ${p.schluesselwoerter.join('; ')} |`);
  }
}

// --- Hauptverteilung (sim-q8h.16) ---
//
// Zählerschrank nach docs/KONZEPT.md, Abschnitt "Hauptverteilung": SLS im NAR
// (drei Pole) an den Sammelschienen, Zählerleitungen zu den Eingängen der
// fünf HLAK, an den Abgängen die Hauptleitung zur UV (Schraube a3) und der
// Abgang im AAR (a4) zu einem RCD mit bis zu drei LS. Reihenklemmen unten
// neben der HLAK (H1), RCD und LS oben (H2).

const HV_FARBE = { L1: 'braun', L2: 'schwarz', L3: 'grau', N: 'blau', PE: 'gn-ge' };
const HV_KABEL_SCHALTKASTEN = 'H07V-U';
const HV_ERLAUBT = {
  zaehlerbefestigung: ['BKE', 'Dreipunkt'],
  slsCharakteristik: ['E', 'Cs'],
  slsNennstrom: [35, 40, 50, 63],
  netzform: ['TN-S'],
  rcdPole: [2, 4],
  endstelle: ['Steckdose'],
  // Norm (Angabe des Menschen): höchstens drei Stromkreise im AAR.
  maxStromkreise: 3
};
// Querschnitt der Zählerleitung und der Hauptleitung zur UV (HLAK 16 mm²).
const HV_QUERSCHNITT_HAUPTLEITUNG = 16;

function pruefeHvAnforderung(anf) {
  const fehler = [];
  const muss = (bedingung, meldung) => { if (!bedingung) fehler.push(meldung); };
  const aus = (wert, liste) => liste.includes(wert);
  const liste = (l) => l.join(', ');
  const nochNicht = (bedingung, was) => muss(!bedingung, `${was} gibt es in der Hauptverteilung noch nicht`);

  muss(anf.name, 'Anlage: Name fehlt');
  muss(aus(anf.netzform, HV_ERLAUBT.netzform), `Anlage: Netzform "${anf.netzform}" ungültig (erlaubt: ${liste(HV_ERLAUBT.netzform)})`);
  muss(aus(anf.zaehlerbefestigung, HV_ERLAUBT.zaehlerbefestigung), `Anlage: Zählerbefestigung "${anf.zaehlerbefestigung}" ungültig (erlaubt: ${liste(HV_ERLAUBT.zaehlerbefestigung)})`);
  muss(aus(anf.slsCharakteristik, HV_ERLAUBT.slsCharakteristik), `Anlage: SLS Charakteristik "${anf.slsCharakteristik}" ungültig (erlaubt: ${liste(HV_ERLAUBT.slsCharakteristik)})`);
  muss(aus(anf.slsA, HV_ERLAUBT.slsNennstrom), `Anlage: SLS (A) "${anf.slsA}" ungültig (erlaubt: ${liste(HV_ERLAUBT.slsNennstrom)})`);
  pruefeSchaltvermoegen(anf, muss);
  muss(anf.vorimpedanzRoh === '' || anf.vorimpedanz > 0, `Anlage: Vorimpedanz (Ω) "${anf.vorimpedanzRoh}" ungültig (leer = 0,14 oder eine Zahl größer 0)`);
  muss(anf.hsPoleRoh === '' && anf.hsARoh === '', 'Anlage: eine Hauptverteilung hat keinen Hauptschalter, "Hauptschalter Pole" und "Hauptschalter (A)" leer lassen (es gilt der SLS)');
  nochNicht([anf.einspeisungFehlerL, anf.einspeisungFehlerN, anf.peEinspeisungFehler, anf.peZubringerFehler].some((f) => f.roh !== '') || anf.peKlemmeHutschieneRoh !== '', 'Anlage: Fehler an der Einspeisung und PE-Klemme');
  nochNicht(anf.fehlverdrahtung.length > 0, 'Fehlverdrahtung');
  nochNicht(anf.legende !== null || mitKennzeichnung(anf), 'Kennzeichnung und Legende');
  nochNicht(anf.endstellenFehler.length > 0, 'Fehler an Endstellen');

  muss(anf.gruppen.length === 1, `Gruppen: die Hauptverteilung hat genau eine Gruppe (ein RCD im AAR), angegeben sind ${anf.gruppen.length}`);
  const g = anf.gruppen[0];
  if (g) {
    muss(aus(g.rcdPole, HV_ERLAUBT.rcdPole), `Gruppe ${g.id}: RCD Pole "${g.rcdPoleRoh}" ungültig (erlaubt: ${liste(HV_ERLAUBT.rcdPole)}, in der Hauptverteilung kein "ohne" und kein RCBO)`);
    muss(aus(g.typ, ERLAUBT.rcdTyp), `Gruppe ${g.id}: RCD Typ "${g.typ}" ungültig (erlaubt: ${liste(ERLAUBT.rcdTyp)})`);
    muss(aus(g.fehlerstrom, ERLAUBT.fehlerstrom), `Gruppe ${g.id}: Fehlerstrom "${g.fehlerstrom}" ungültig (erlaubt: ${liste(ERLAUBT.fehlerstrom)})`);
    muss(aus(g.nennstrom, ERLAUBT.rcdNennstrom), `Gruppe ${g.id}: RCD Nennstrom "${g.nennstrom}" ungültig (erlaubt: ${liste(ERLAUBT.rcdNennstrom)})`);
    muss(aus(g.selektiv, ERLAUBT.janein), `Gruppe ${g.id}: Selektiv "${g.selektiv}" ungültig (ja/nein)`);
    muss(aus(g.abklemmen, ERLAUBT.janein), `Gruppe ${g.id}: Abklemmen "${g.abklemmen}" ungültig (ja/nein)`);
    pruefeFehler(g.fehlerL, g.rcdPole === 4 ? 3 : 1, `Gruppe ${g.id}: Fehler L (Ω)`, muss);
    pruefeFehler(g.fehlerN, 1, `Gruppe ${g.id}: Fehler N (Ω)`, muss);
    for (const [roh, name] of [[g.imessAcRoh, 'Imess AC (mA)'], [g.tAcRoh, 'tA AC (ms)'], [g.imessDcRoh, 'Imess DC (mA)'], [g.tDcRoh, 'tA DC (ms)']]) {
      if (roh === '') continue;
      muss(zahl(roh) > 0, `Gruppe ${g.id}: ${name} "${roh}" ungültig (eine Zahl größer 0, leer = Standard)`);
      muss(!name.includes('DC') || ['B', 'B+'].includes(g.typ), `Gruppe ${g.id}: ${name} gibt es nur bei einem RCD Typ B oder B+`);
    }
    if (g.risoElektronikRoh !== '') {
      muss(zahl(g.risoElektronikRoh) > 0, `Gruppe ${g.id}: Riso Elektronik (MΩ) "${g.risoElektronikRoh}" ungültig (eine Zahl größer 0, leer = Standard)`);
      muss(['B', 'B+'].includes(g.typ), `Gruppe ${g.id}: Riso Elektronik gibt es nur bei einem RCD Typ B oder B+`);
    }
    muss(['', 'ja', 'nein'].includes(g.pruefTasteDefektRoh), `Gruppe ${g.id}: Prüftaste defekt "${g.pruefTasteDefektRoh}" ungültig (ja/nein, leer = nein)`);
    nochNicht(g.peKlemmeRoh !== '' || g.hutschieneRoh !== '', `Gruppe ${g.id}: PE-Klemme und Hutschiene`);
  }

  const anzahl = anf.stromkreise.length;
  muss(anzahl >= 1 && anzahl <= HV_ERLAUBT.maxStromkreise, `Stromkreise: die Hauptverteilung hat 1 bis ${HV_ERLAUBT.maxStromkreise} Stromkreise im AAR, angegeben sind ${anzahl}`);
  const skNamen = new Set();
  for (const s of anf.stromkreise) {
    const n = s.name;
    muss(/^SK[1-9]\d*$/.test(n), `Stromkreis "${n}": Name muss SK<Nummer> ohne führende Null lauten (z.B. SK1)`);
    muss(!skNamen.has(n), `Stromkreis ${n}: doppelt vergeben`);
    skNamen.add(n);
    muss(g && s.gruppe === g.id, `Stromkreis ${n}: Gruppe "${s.gruppe}" existiert nicht`);
    muss(s.lsPole === 1, `Stromkreis ${n}: LS Pole "${s.lsPole}" ungültig (in der Hauptverteilung nur 1-polig)`);
    muss(aus(s.lsChar, ERLAUBT.lsCharakteristik), `Stromkreis ${n}: LS Charakteristik "${s.lsChar}" ungültig (erlaubt: ${liste(ERLAUBT.lsCharakteristik)})`);
    muss(aus(s.lsA, ERLAUBT.lsNennstrom), `Stromkreis ${n}: LS (A) "${s.lsA}" ungültig (erlaubt: ${liste(ERLAUBT.lsNennstrom)})`);
    muss(!(s.lsA > anf.slsA), `Stromkreis ${n}: LS (${s.lsA} A) darf nicht größer sein als der SLS (${anf.slsA} A)`);
    muss(aus(s.phase, ERLAUBT.phase), `Stromkreis ${n}: Phase "${s.phase}" ungültig (erlaubt: ${liste(ERLAUBT.phase)})`);
    muss(!s.dosenFehler, `Stromkreis ${n}: ${s.dosenFehler}`);
    muss(Number.isInteger(s.dosen) && s.dosen >= 1, `Stromkreis ${n}: Anzahl Dosen muss eine Zahl ab 1 sein`);
    for (const typ of new Set(s.dosenTypen)) {
      muss(aus(typ, HV_ERLAUBT.endstelle), `Stromkreis ${n}: Endstelle "${typ}" ungültig (erlaubt: ${liste(HV_ERLAUBT.endstelle)})`);
    }
    pruefeFehler(s.fehlerL, 1, `Stromkreis ${n}: Fehler L (Ω)`, muss);
    pruefeFehler(s.fehlerN, 1, `Stromkreis ${n}: Fehler N (Ω)`, muss);
    pruefeFehler(s.fehlerPE, 1, `Stromkreis ${n}: Fehler PE (Ω)`, muss);
    nochNicht(s.afddRoh !== '' || s.drehfeldRoh !== '' || s.risoElektronikRoh !== '' || s.klappdeckelRoh !== '', `Stromkreis ${n}: AFDD, Drehfeld, Riso Elektronik und Klappdeckel`);
    muss(!s.alteMessSpalten && !s.altesFehlerFeld, `Stromkreis ${n}: die Spalten "Zi", "Zs" und "Fehler Zuleitung (Ω)" entfallen (siehe demos/anforderung_vorlage_hv.md)`);
  }
  if (g) {
    muss(anf.stromkreise.every((s) => g.nennstrom > s.lsA), `Gruppe ${g.id}: RCD-Nennstrom (${g.nennstrom} A) muss größer sein als jeder LS`);
    if (g.rcdPole === 2) {
      muss(anzahl <= 2, `Gruppe ${g.id}: ein 2-poliger RCD darf höchstens 2 LS haben (hat ${anzahl})`);
      muss(new Set(anf.stromkreise.map((s) => s.phase)).size <= 1, `Gruppe ${g.id}: hinter einem 2-poligen RCD müssen alle LS auf derselben Phase liegen`);
    }
    if (g.rcdPole === 4) {
      const phasen = new Set(anf.stromkreise.map((s) => s.phase));
      muss(['L1', 'L2', 'L3'].every((p) => phasen.has(p)), `Gruppe ${g.id}: ein 4-poliger RCD braucht Stromkreise auf L1, L2 und L3`);
    }
  }
  pruefePunkte(anf, muss);
  return fehler;
}

function baueHvModell(anf) {
  const bk = netzBaukasten({ farben: HV_FARBE, kabelSchaltkasten: HV_KABEL_SCHALTKASTEN });
  const { netze, tabellePins, neuesNetz, anPin, fehlerNetze, fehlerAuf } = bk;
  const q = HV_QUERSCHNITT_HAUPTLEITUNG;
  const phasen = ['L1', 'L2', 'L3'];

  // NAR und HLAK (H1): je Außenleiter Sammelschiene -> SLS-Pol ->
  // Zählerleitung -> HLAK-Eingang, N und PE direkt auf den HLAK-Eingang. Am
  // Abgang zuerst die Hauptleitung zur UV (Schraube a3), dann der Abgang im
  // AAR (a4, weiter unten).
  const hauptleitung = {};
  for (const p of phasen) {
    const zaehlerleitung = neuesNetz('H1', p, q);
    anPin(zaehlerleitung, 'H1', `SLS_${p}.o1`);
    anPin(zaehlerleitung, 'H1', `HLAK_${p}.i1`);
    hauptleitung[p] = neuesNetz('H1', p, q, { kabeltyp: KABEL_LEITUNG });
    anPin(hauptleitung[p], 'H1', `HLAK_${p}.o1`);
  }
  const nEin = neuesNetz('H1', 'N', q);
  anPin(nEin, 'H1', 'Einspeisung.N');
  anPin(nEin, 'H1', 'HLAK_N.i1');
  anPin(neuesNetz('H1', 'N', q, { kabeltyp: KABEL_LEITUNG }), 'H1', 'HLAK_N.o1');
  const peEin = neuesNetz('H1', 'PE', q);
  anPin(peEin, 'H1', 'Einspeisung.PE');
  anPin(peEin, 'H1', 'HLAK_PE.io1');
  anPin(neuesNetz('H1', 'PE', q, { kabeltyp: KABEL_LEITUNG }), 'H1', 'HLAK_PE.io2');
  for (const p of phasen) {
    const schiene = neuesNetz('H1', p, '–', { farbe: 'blank', kabeltyp: null });
    anPin(schiene, 'H1', `Einspeisung.${p}`);
    anPin(schiene, 'H1', `SLS_${p}.i1`);
  }

  const sks = anf.stromkreise.map((s) => ({
    ...s,
    nr: parseInt(s.name.replace('SK', ''), 10),
    phasen: [s.phase],
    q: Math.min(querschnittFuerStrom(s.lsA), klemmbereich(s.dosenTypen))
  }));

  // Abgang im AAR (a4): die Adern von der HLAK zum RCD sind nur durch den SLS
  // geschützt und darum für dessen Nennstrom bemessen (Querschnitt nach
  // querschnittFuerStrom()). RCD und LS auf H2.
  const g = anf.gruppen[0];
  const rcdName = 'RCD1';
  const qSls = querschnittFuerStrom(anf.slsA);
  const rcdPhasen = g.rcdPole === 4 ? phasen : [sks[0].phase];
  rcdPhasen.forEach((p, k) => {
    const abgang = neuesNetz('H1', p, qSls);
    anPin(abgang, 'H1', `HLAK_${p}.o1`);
    anPin(abgang, 'H2', `${rcdName}.i${k + 1}`);
  });
  const nAbgang = neuesNetz('H1', 'N', qSls);
  anPin(nAbgang, 'H1', 'HLAK_N.o1');
  anPin(nAbgang, 'H2', `${rcdName}.i${rcdPhasen.length + 1}`);
  const zubringer = neuesNetz('H1', 'PE', Math.max(...sks.map((s) => s.q)));
  anPin(zubringer, 'H1', 'HLAK_PE.io2');

  const gruppeN = neuesNetz('H2', 'N', Math.max(...sks.map((s) => s.q)));
  anPin(gruppeN, 'H2', `${rcdName}.o${rcdPhasen.length + 1}`);
  fehlerAuf(gruppeN, g.fehlerN.werte[0], `${rcdName} Ausgang N`);
  for (const s of sks) {
    const k = rcdPhasen.indexOf(s.phase);
    const zweig = neuesNetz('H2', s.phase, s.q);
    anPin(zweig, 'H2', `${rcdName}.o${k + 1}`);
    anPin(zweig, 'H2', `LS${s.nr}.i1`);
    fehlerAuf(zweig, g.fehlerL.werte[k], `${rcdName} Ausgang ${s.phase} (zu LS${s.nr})`);
  }
  for (const s of sks) {
    const aus = neuesNetz('H2', s.phase, s.q);
    anPin(aus, 'H2', `LS${s.nr}.o1`);
    s.lsAus = [aus];
    s.gruppeN = gruppeN;
  }

  verdrahteReihenklemmen(bk, sks, 'H1', zubringer);
  const gruppenInfo = [{ gruppe: g, rcdName, sks, tabelle: 'H2' }];
  return { hv: true, netze, tabellePins, tabellenIds: ['H1', 'H2'], gruppenInfo, sks, fehlerNetze, fehlverdrahtungFehler: [] };
}

// Einleitung des Netzplans einer Hauptverteilung.
function hvTabellenBeschreibung(modell) {
  const { gruppenInfo } = modell;
  const info = gruppenInfo[0];
  return [
    'Hauptverteilung (Zählerschrank, docs/KONZEPT.md Abschnitt "Hauptverteilung"), je Hutschiene des AAR eine Tabelle:',
    '- **H1** = SLS im NAR, die fünf HLAK und die Reihenklemmen der Stromkreise (untere Hutschiene des AAR)',
    `- **H2** = ${info.rcdName} (${info.gruppe.rcdPole}-polig) + ${info.sks.map((k) => `LS${k.nr}`).join('/')} (obere Hutschiene des AAR)`,
    '',
    'An jeder HLAK-Seite hat jede Leitung ein eigenes Netz, in der Reihenfolge der Schrauben: oben e1 die',
    'Zählerleitung, unten a3 die Hauptleitung zur UV, a4 der Abgang im AAR (L und N zum RCD, PE zur',
    'ersten PE-Reihenklemme).',
    ''
  ];
}

function schreibeHvBauteile(anf, modell, demoName) {
  const { gruppenInfo, sks } = modell;
  const g = gruppenInfo[0].gruppe;
  const mitPruefTasteDefekt = g.pruefTasteDefektRoh === 'ja';
  const SPALTEN = ['Bauteil', 'Gruppe', 'Typ/Charakteristik', 'Fehlerstrom', 'Nennstrom', 'Max. Querschnitt', 'Pole', 'Selektiv', 'Abklemmen', 'Anzahl LS', 'tA', 'IA', 'UB',
    ...(generator.RCD_GLEICHSTROM_TYPEN.includes(g.typ) ? ['tA DC', 'IA DC'] : []), ...(mitPruefTasteDefekt ? ['Prüftaste defekt'] : []),
    ...(g.risoElektronikRoh ? ['Riso Elektronik (MΩ)'] : []), ...(mitSchaltvermoegen(anf) ? ['Schaltvermögen'] : [])];
  const zeile = (werte) => `| ${SPALTEN.map((s) => werte[s] ?? '–').join(' | ')} |`;

  const zeilen = [];
  zeilen.push(`# Bauteile – ${anf.name}`, '');
  zeilen.push('Aus `anforderung.md` erzeugt (`tools/demo_erstellung.js`), nicht von Hand ändern.', '');
  zeilen.push('## Bauteile', '');
  zeilen.push(`| ${SPALTEN.join(' | ')} |`);
  zeilen.push(`|${SPALTEN.map(() => '---').join('|')}|`);
  zeilen.push(zeile({ Bauteil: '**Einheit**', Gruppe: '', 'Typ/Charakteristik': '', Fehlerstrom: 'mA', Nennstrom: 'A', 'Max. Querschnitt': 'mm²', Pole: '', Selektiv: '', Abklemmen: '', 'Anzahl LS': '', tA: 'ms', IA: 'mA', UB: 'V', 'tA DC': 'ms', 'IA DC': 'mA', 'Schaltvermögen': 'A' }));
  for (const p of ['L1', 'L2', 'L3']) zeilen.push(zeile({ Bauteil: `SLS_${p}`, 'Typ/Charakteristik': anf.slsCharakteristik, Nennstrom: anf.slsA, Pole: 1, ...schaltvermoegenSpalte(anf.slsSchaltvermoegenRoh) }));
  for (const f of ['L1', 'L2', 'L3', 'N', 'PE']) {
    zeilen.push(zeile({ Bauteil: `HLAK_${f}`, Nennstrom: 63, 'Max. Querschnitt': HV_QUERSCHNITT_HAUPTLEITUNG, ...(f === 'PE' ? {} : { Pole: 1 }) }));
  }
  const info = gruppenInfo[0];
  zeilen.push(zeile({
    Bauteil: info.rcdName, Gruppe: g.id, 'Typ/Charakteristik': g.typ,
    Nennstrom: g.nennstrom, 'Max. Querschnitt': 16, Pole: g.rcdPole, Selektiv: g.selektiv, Abklemmen: g.abklemmen,
    'Anzahl LS': sks.length, ...rcdSpaltenWerte(g, mitPruefTasteDefekt), ...schaltvermoegenSpalte(g.rcdSchaltvermoegenRoh)
  }));
  for (const s of sks) {
    zeilen.push(zeile({ Bauteil: `LS${s.nr}`, Gruppe: g.id, 'Typ/Charakteristik': s.lsChar, Nennstrom: s.lsA, 'Max. Querschnitt': 16, Pole: 1, ...schaltvermoegenSpalte(s.lsSchaltvermoegenRoh) }));
  }
  for (const s of sks) {
    for (const rk of s.reihenklemmen) {
      zeilen.push(zeile({ Bauteil: rk, Nennstrom: 16, 'Max. Querschnitt': naechsterKlemmenQuerschnitt(s.q), Pole: 1 }));
    }
  }

  zeilen.push('', '## Stromkreise', '');
  zeilen.push('| Stromkreis | Ziel | Endstelle |', '|---|---|---|');
  for (const s of sks) zeilen.push(`| ${s.name} | ${s.ziel} | ${s.endstelle} |`);
  schreibePlatzierung(zeilen, anf, sks);

  zeilen.push('', '## Anlage (Kopfdaten)', '');
  zeilen.push('| Feld | Wert | Einheit |', '|---|---|---|');
  zeilen.push(`| Name | ${anf.name} | – |`);
  zeilen.push(`| Beschreibung | ${anf.beschreibung} | – |`);
  if (generator.anlagenBezeichnung(demoName)) zeilen.push(`| Anlagenbezeichnung | ${generator.anlagenBezeichnung(demoName).replace(/^UV /, 'HV ')} | – |`);
  if (anf.standort) zeilen.push(`| Standort | ${anf.standort} | – |`);
  zeilen.push('| Art | hv | – |');
  zeilen.push(`| Zählerbefestigung | ${anf.zaehlerbefestigung} | – |`);
  zeilen.push(`| Netzform | ${anf.netzform} | – |`);
  zeilen.push('| Spannung Einspeisung | 400 | V |');
  zeilen.push('| Spannung Stromkreise | 230 | V |');
  if (anf.vorimpedanz !== null) zeilen.push(`| Vorimpedanz | ${String(anf.vorimpedanz).replace('.', ',')} | Ω |`);
  schreibePunkte(zeilen, anf);
  return zeilen.join('\n') + '\n';
}

// --- Gesamtablauf ---

// Erzeugt netzplan.md, bauteile.md, anlage.json und graph.json in `ordner` (ohne Browser).
function erzeugeModell(anforderungText, ordner, demoName) {
  const anf = parseAnforderung(anforderungText);
  if (!['uv', 'hv'].includes(anf.art)) return { fehler: [`Anlage: Art "${anf.art}" ungültig (erlaubt: uv, hv, leer = uv)`] };
  const hv = anf.art === 'hv';
  const fehler = hv ? pruefeHvAnforderung(anf) : pruefeAnforderung(anf);
  if (fehler.length > 0) return { fehler };

  const modell = hv ? baueHvModell(anf) : baueModell(anf);
  if (modell.fehlverdrahtungFehler.length > 0) return { fehler: modell.fehlverdrahtungFehler };
  fs.mkdirSync(ordner, { recursive: true });
  fs.writeFileSync(path.join(ordner, 'netzplan.md'), schreibeNetzplan(anf, modell, demoName));
  fs.writeFileSync(path.join(ordner, 'bauteile.md'), (hv ? schreibeHvBauteile : schreibeBauteile)(anf, modell, demoName));

  const anlage = generator.generiereAnlage(ordner);
  const kennzeichenFehler = pruefeKennzeichnungDerAnlage(anlage);
  if (kennzeichenFehler.length > 0) return { fehler: kennzeichenFehler };
  // Fehlt ein Dosen-Schild oder ist es falsch, verlangt der Check einen
  // eigenen Mängel-Punkt dazu (sim-2ax, Entscheidung des Menschen).
  const dosenMaengel = dosenSchildMaengel(anlage);
  if (dosenMaengel.length > 0 && !dosenMangelPunkt(anf.maengel)) {
    return { fehler: [`Dosen-Schild fehlt oder ist falsch (${dosenMaengel.map((m) => `${m.sk} ${m.art}`).join(', ')}): unter Mängel fehlt ein Punkt zu den Dosen (Name mit "Dose", jedes Schlüsselwort verlangt Dose und Beschriftung zusammen), z.B. Kennzeichnung Dosen mit "Dose + Kennzeichnung; Dose + Beschriftung; Dose + Schild"`] };
  }
  // Fehlt ein nötiger Klappdeckel, verlangt der Check einen Mängel-Punkt zur
  // Schutzart (sim-brg, Entscheidung des Menschen).
  const ohneDeckel = fehlendeKlappdeckel(anlage);
  if (ohneDeckel.length > 0 && !schutzartMangelPunkt(anf.maengel)) {
    return { fehler: [`Klappdeckel fehlt (${ohneDeckel.map((p) => p.sk).join(', ')}): unter Mängel fehlt ein Punkt zur Schutzart (jedes Schlüsselwort nennt Schutzart, IP-Code, Spritzwasser, Klappdeckel oder Dose + Deckel), z.B. Schutzart mit "Schutzart; IP44; Klappdeckel"`] };
  }
  const graph = generator.generiereGraph(ordner);
  fs.writeFileSync(path.join(ordner, 'anlage.json'), JSON.stringify(anlage, null, 2));
  fs.writeFileSync(path.join(ordner, 'graph.json'), JSON.stringify(graph, null, 2));
  return { fehler: [], anf, modell, anlage, graph };
}

function fuehreNode(argumente) {
  const ergebnis = spawnSync(process.execPath, argumente, { cwd: PROJEKT_ROOT, stdio: 'inherit' });
  return ergebnis.status === 0;
}

function main() {
  const demo = process.argv[2];
  const flags = process.argv.slice(3);
  if (!demo) {
    console.error('Aufruf: node tools/demo_erstellung.js <demo> [--neu | --neu-hv | --nur-modell]');
    console.error('Beispiel: node tools/demo_erstellung.js demo_02 --neu');
    process.exit(1);
  }
  // Testcases, die aus einer Demo entstanden sind (sim-qlp), liegen unter tests/visuell/.
  const ordner = /^testcase_\d+$/.test(demo) ? path.join(TESTCASES_ORDNER, demo) : path.join(DEMOS_ORDNER, demo);
  const anforderungPfad = path.join(ordner, 'anforderung.md');

  if (flags.includes('--neu') || flags.includes('--neu-hv')) {
    if (fs.existsSync(anforderungPfad)) {
      console.error(`${anforderungPfad} existiert schon, nichts überschrieben.`);
      process.exit(1);
    }
    fs.mkdirSync(ordner, { recursive: true });
    const vorlage = fs.readFileSync(flags.includes('--neu-hv') ? VORLAGE_HV : VORLAGE, 'utf8').replace('demo_NN', demo);
    fs.writeFileSync(anforderungPfad, vorlage);
    console.log(`Angelegt: ${anforderungPfad}\nWerte anpassen, dann: node tools/demo_erstellung.js ${demo}`);
    return;
  }

  if (!fs.existsSync(anforderungPfad)) {
    console.error(`Keine Anforderung gefunden: ${anforderungPfad} (anlegen mit --neu)`);
    process.exit(1);
  }

  const ergebnis = erzeugeModell(fs.readFileSync(anforderungPfad, 'utf8'), ordner, demo);
  if (ergebnis.fehler.length > 0) {
    console.error(`Anforderung ${demo} ist nicht in Ordnung:`);
    ergebnis.fehler.forEach((f) => console.error(`  - ${f}`));
    process.exit(1);
  }
  console.log(`Geschrieben: netzplan.md, bauteile.md, anlage.json, graph.json in ${ordner}`);
  if (flags.includes('--nur-modell')) return;

  // Die Werkzeuge in tools/ erwarten den Pfad relativ zu tests/visuell/.
  const werkzeugName = path.relative(TESTCASES_ORDNER, ordner).replace(/\\/g, '/');
  const schritte = [
    ['Verdrahtungsprüfung (alle Stromkreise und Phasen)', ['tools/pfad_zur_einspeisung.js', werkzeugName, '--alle']],
    ['Fahrplan und Prüfprotokoll', ['tools/pruefprotokoll_erstellung.js', werkzeugName]],
    ['Fahrplan-Beschreibung', ['tools/fahrplan_beschreibung.js', werkzeugName]]
  ];
  for (const [titel, argumente] of schritte) {
    console.log(`\n== ${titel} ==`);
    if (!fuehreNode(argumente)) {
      console.error(`Schritt "${titel}" ist fehlgeschlagen.`);
      process.exit(1);
    }
  }
  const anlageUrl = path.relative(PROJEKT_ROOT, path.join(ordner, 'anlage.json')).replace(/\\/g, '/');
  console.log(`\nFertig. Ansehen: http://localhost:3000/?anlage=${anlageUrl} (npx serve)`);
}

module.exports = { parseAnforderung, pruefeAnforderung, pruefeHvAnforderung, erzeugeModell, ERLAUBT, HV_ERLAUBT };

if (require.main === module) main();
