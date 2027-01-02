// Generiert eine anlage.json aus netzplan.md + bauteile.md eines Testcase-Ordners.
// Aufruf: node tests/visuell/generate_anlage.js testcase_01
//
// Schreibt NICHTS in anlage.json - Ausgabe geht nach anlage_generated.json im
// selben Ordner. Das ist ein erster, funktionierender Prototyp (kein vollständiger,
// für jede beliebige Anlage generischer Parser).

const fs = require('fs');
const path = require('path');
const { standardKennzeichen, kennzeichenDerAnlage, DOSEN_MIT_SCHILD } = require('../../model/kennzeichen.js');

const KABELFARBEN = { L1: 'schwarz', L2: 'braun', L3: 'grau', N: 'blau', PE: 'gn-ge' };
// Nur ein RCD Typ B/B+ wird mit glattem Gleichstrom geprüft und hat deshalb
// eigene Auslösewerte (sim-24l). Standard bei 30 mA: 25 ms und 58 mA, bei
// anderem Fehlerstrom der Strom im selben Verhältnis zu IΔN.
const RCD_GLEICHSTROM_TYPEN = ['B', 'B+'];
function rcdGleichstromStandard(fehlerstromMa) {
  return { tA: 25, iA: Math.round(fehlerstromMa * 58 / 30) };
}

const TE_TABELLE = {
  'LS-1': 1, 'LS-2': 2, 'LS-3': 3, 'LS-4': 4,
  'RCD-2': 2, 'RCD-4': 4,
  'Hauptschalter-2': 2, 'Hauptschalter-3': 3
};

function leseMarkdownTabelle(text) {
  const zeilen = text.split('\n').map((z) => z.trim()).filter((z) => z.startsWith('|'));
  if (zeilen.length < 2) return [];
  const header = zeilen[0].split('|').map((z) => z.trim()).filter((z) => z !== '');
  const datenZeilen = zeilen.slice(2); // Zeile 1 = Header, Zeile 2 = Trennstriche
  return datenZeilen.map((zeile) => {
    const zellen = zeile.split('|').map((z) => z.trim()).filter((_, i, arr) => i > 0 && i < arr.length - 1 || (arr[0] !== '' ));
    const roheZellen = zeile.split('|');
    // erstes und letztes Element sind leer (Zeile beginnt/endet mit |)
    const werte = roheZellen.slice(1, -1).map((z) => z.trim());
    const obj = {};
    header.forEach((h, i) => { obj[h] = werte[i] ?? ''; });
    return obj;
  });
}

function bereinige(wert) {
  const w = (wert || '').replace(/\*\*/g, '').trim();
  return w === '–' || w === '-' || w === '' ? null : w;
}

// --- Netzplan parsen ---

function parseNetzplan(ordner) {
  const text = fs.readFileSync(path.join(ordner, 'netzplan.md'), 'utf8');
  // Jeder Abschnitt endet an der nächsten Überschrift: die Fehlertabelle hinter
  // der letzten Tabelle gehört nicht zu deren Pins.
  const tabellenBloecke = text.split(/^## /m).filter((a) => a.startsWith('Tabelle'));

  // netId -> { farbe, querschnitt, kabeltyp, pins: [{pin, funktion}] }
  const netze = {};
  // bauteilName -> Hutschiene (z.B. "RCD1" -> "H3"), aus der Tabellen-Überschrift.
  // Funktioniert nur, weil jedes Bauteil (seit Wegfall der Gastzeilen) in genau
  // einer Tabelle auftaucht - das ist seine physische Heimat-Hutschiene.
  const bauteilTabelle = {};

  for (const block of tabellenBloecke) {
    const tabellenMatch = block.match(/^Tabelle\s*\d+:\s*(H\d+)/);
    const tableId = tabellenMatch ? tabellenMatch[1] : null;

    const zeilen = leseMarkdownTabelle(block);
    if (zeilen.length === 0) continue;
    const netIds = Object.keys(zeilen[0]).filter((k) => /^N\d+$/.test(k));

    const farbeZeile = zeilen.find((z) => bereinige(z.Pin) === 'Farbe');
    const querschnittZeile = zeilen.find((z) => bereinige(z.Pin)?.startsWith('Querschnitt'));
    const kabeltypZeile = zeilen.find((z) => bereinige(z.Pin) === 'Kabeltyp');

    for (const netId of netIds) {
      if (!netze[netId]) {
        netze[netId] = {
          farbe: bereinige(farbeZeile?.[netId]),
          querschnitt: querschnittZeile ? parseFloat(bereinige(querschnittZeile[netId])) : null,
          kabeltyp: bereinige(kabeltypZeile?.[netId]),
          pins: []
        };
      }
    }

    for (const zeile of zeilen) {
      const pinName = bereinige(zeile.Pin);
      if (!pinName || ['Quelle', 'Farbe', 'Querschnitt (mm²)', 'Kabeltyp'].includes(pinName)) continue;
      if (tableId) {
        const bauteilName = pinName.split('.')[0];
        if (!bauteilTabelle[bauteilName]) bauteilTabelle[bauteilName] = tableId;
      }
      for (const netId of netIds) {
        const funktion = bereinige(zeile[netId]);
        if (funktion) {
          const schonDrin = netze[netId].pins.some((p) => p.pin === pinName && p.funktion === funktion);
          if (!schonDrin) netze[netId].pins.push({ pin: pinName, funktion });
        }
      }
    }
  }

  return { netze, bauteilTabelle };
}

// Findet das Netz, an dem `pin` mit optionaler `funktion` hängt.
function findeNetz(netze, pin, funktion) {
  for (const [netId, netz] of Object.entries(netze)) {
    const treffer = netz.pins.find((p) => p.pin === pin && (!funktion || p.funktion === funktion));
    if (treffer) return { netId, ...netz };
  }
  return null;
}

// Wie findeNetz, aber liefert ALLE Treffer statt nur den ersten - nötig, weil
// ein einzelner Ausgangspin auf mehrere Netze gleichzeitig verzweigen kann
// (z.B. RCD1.o1 speist sowohl LS1 als auch LS2 über zwei separate Adern am
// selben physischen Pin, siehe netzplan.md-Annahme 2 in testcase_01).
function findeAlleNetze(netze, pin, funktion) {
  return Object.entries(netze)
    .filter(([, netz]) => netz.pins.some((p) => p.pin === pin && p.funktion === funktion))
    .map(([netId]) => netId);
}

// Fehlertabelle (siehe KONZEPT.md "Pfadverfolgung und Fehlersimulation"): eine
// optionale `## Fehlertabelle`-Sektion in netzplan.md, die einzelnen
// (bestehenden) Netzen einen Fehler-Widerstand zuweist - Netze ohne Eintrag
// gelten als 0Ω. Format: `| Netz | Widerstand (Ω) |`, Widerstand mit Komma
// als Dezimaltrennzeichen (deutsche Schreibweise, wie sonst im Projekt).
function parseFehlertabelle(ordner) {
  const text = fs.readFileSync(path.join(ordner, 'netzplan.md'), 'utf8');
  const abschnitt = text.split(/^## /m).find((a) => a.startsWith('Fehlertabelle'));
  if (!abschnitt) return { tabelle: {}, kontakte: [] };

  const tabelle = {};
  const kontakte = [];
  for (const zeile of leseMarkdownTabelle(abschnitt)) {
    const netId = bereinige(zeile.Netz);
    const widerstandRoh = bereinige(zeile['Widerstand (Ω)']);
    // Optionale Spalte `Pin` (PE-Konzept, sim-gn9): Fehler an einem Kontakt
    // (Bauteil-Anschluss + Ader) statt am ganzen Netz. Für PE Pflicht.
    const pin = bereinige(zeile.Pin);
    if (!netId || !widerstandRoh) continue;
    const widerstand = parseFloat(widerstandRoh.replace(',', '.'));
    if (pin) {
      // Ein unlesbarer oder negativer Kontaktfehler darf nicht still als
      // gesunder Kontakt gelten (Review Codex zu sim-gn9): nur eine
      // vollständige Zahl ab 0 ist gültig.
      if (!/^\d+([.,]\d+)?$/.test(widerstandRoh)) {
        throw new Error(`Fehlertabelle: Kontakt ${pin} an ${netId}: Widerstand "${widerstandRoh}" ungültig (eine Zahl ab 0)`);
      }
      kontakte.push({ netz: netId, pin, widerstand });
    } else {
      tabelle[netId] = widerstand;
    }
  }
  return { tabelle, kontakte };
}

// Summiert die Fehler-Widerstände entlang eines gefundenen Pfads (Array von
// Netz-IDs, siehe findePfad()) - Netze ohne Fehlertabellen-Eintrag zählen 0Ω.
function berechneWiderstand(graph, pfad) {
  return pfad.reduce((summe, netzId) => summe + (graph.fehlertabelle?.[netzId] ?? 0), 0);
}

// --- Verbindungsgraph (Pfadverfolgung, siehe KONZEPT.md "Pfadverfolgung und
// Fehlersimulation") ---
//
// Knoten = Netze, Kanten = Bauteile, die zwei Netze über ein i<n>/o<n>-Pinpaar
// derselben Funktion verbinden (z.B. LS1.i1 -> LS1.o1, beide "L1"). Bewusst
// GENERISCH über alle Bauteile aus bauteile.md (nicht pro Bauteiltyp
// hartkodiert) - jedes Bauteil mit `pole` passenden i/o-Paaren liefert
// automatisch seine Kanten, ohne Sonderfälle pro Bauteilart.
//
// Nur L1/L2/L3/N (keine PE) - PE kann über den Hutschienen-Bond mehrere Pfade
// zwischen zwei Punkten haben (echter Graph mit Zyklen, ggf. Parallel-
// widerstand nötig), L1/L2/L3/N sind dagegen reine Baumstrukturen (radiale
// Verteilung, keine Schleifen) und brauchen daher noch keine Zyklen-Behandlung.
const GRAPH_FUNKTIONEN = ['L1', 'L2', 'L3', 'N'];

// Knoten des Klemmenkörpers einer HLAK (sim-q8h.20). Die HLAK verbindet ihre
// Leitungen nicht paarweise, sondern über einen gemeinsamen Körper: jede
// Leitung hängt mit einer eigenen Kante am Körper. Eine gelöste Schraube
// trennt so nur ihre Leitung vom Körper, und eine freie Schraube (z.B. e2)
// misst das Potential des Körpers, das bei gelöstem e1 wegfällt.
const hlakKoerper = (bauteilName) => `${bauteilName}.K`;
const istHlak = (bauteilName) => /^HLAK_(L[123]|N)$/.test(bauteilName);

function knotenFuerFunktion(netze, funktion, bauteile = []) {
  const knoten = Object.entries(netze)
    .filter(([, netz]) => netz.pins.some((p) => p.funktion === funktion))
    .map(([netId]) => netId);
  const hlak = `HLAK_${funktion}`;
  return istHlak(hlak) && bauteile.some((b) => b.name === hlak) ? [...knoten, hlakKoerper(hlak)] : knoten;
}

function kantenFuerFunktion(netze, bauteile, funktion) {
  const kanten = [];
  for (const bauteil of bauteile) {
    if (istHlak(bauteil.name)) {
      const koerper = hlakKoerper(bauteil.name);
      for (const von of findeAlleNetze(netze, `${bauteil.name}.i1`, funktion)) kanten.push({ von, nach: koerper, bauteil: bauteil.name, geschlossen: true });
      for (const nach of findeAlleNetze(netze, `${bauteil.name}.o1`, funktion)) kanten.push({ von: koerper, nach, bauteil: bauteil.name, geschlossen: true });
      continue;
    }
    const polzahl = bauteil.pole ?? 1;
    for (let i = 1; i <= polzahl; i++) {
      const vonNetze = findeAlleNetze(netze, `${bauteil.name}.i${i}`, funktion);
      const nachNetze = findeAlleNetze(netze, `${bauteil.name}.o${i}`, funktion);
      for (const von of vonNetze) {
        for (const nach of nachNetze) {
          kanten.push({ von, nach, bauteil: bauteil.name, geschlossen: true });
        }
      }
    }
  }
  return kanten;
}

// Netz-ID der Einspeisung für eine Funktion (Pin "Einspeisung.<funktion>",
// z.B. "Einspeisung.L1") - Ausgangspunkt für istSpannungFuehrend() weiter
// unten (RISO-Spannungsprüfung, siehe KONZEPT.md "Berechnung der Messwerte").
function findeEinspeisungsNetz(netze, funktion) {
  for (const [netId, netz] of Object.entries(netze)) {
    if (netz.pins.some((p) => p.pin === `Einspeisung.${funktion}` && p.funktion === funktion)) return netId;
  }
  return null;
}

// Schutzleiter-Teilgraph (PE-Konzept in KONZEPT.md, sim-gn9). Anders als
// L1/L2/L3/N keine Kanten mit Schaltern, sondern Kontakte: jeder PE-Pin eines
// Bauteils (PE-Klemme, PE-Reihenklemme, Endstelle, Einspeisung, Hutschiene)
// verbindet die Klemme des Bauteils mit seinem Netz, mit `widerstand`, wenn
// die Fehlertabelle dort einen Kontaktfehler nennt. Die Pins eines Bauteils
// sind untereinander ideal verbunden. Kein `kanten`-Feld: Schalter und
// Schraubendreher wirken nicht auf PE (PE wird nie aufgetrennt). Die
// Einspeisung steht bewusst in `PE.einspeisung`, nicht in
// `graph.einspeisung`, damit die bisherigen Pfadsuchen PE weiter nicht sehen.
function baueSchutzleiterGraph(netze, kontaktFehler) {
  const knoten = knotenFuerFunktion(netze, 'PE');
  const kontakte = [];
  for (const netId of knoten) {
    for (const { pin, funktion } of netze[netId].pins) {
      if (funktion !== 'PE') continue;
      kontakte.push({ bauteil: pin.split('.')[0], pin, netz: netId });
    }
  }
  for (const fehler of kontaktFehler) {
    const kontakt = kontakte.find((k) => k.netz === fehler.netz && k.pin === fehler.pin);
    if (!kontakt) {
      throw new Error(`Fehlertabelle: Kontakt ${fehler.pin} an ${fehler.netz} gibt es im PE-Netz nicht (Pin-Spalte nur für PE-Kontakte)`);
    }
    kontakt.widerstand = (kontakt.widerstand ?? 0) + fehler.widerstand;
  }
  return { knoten, kontakte, einspeisung: findeEinspeisungsNetz(netze, 'PE') };
}

// Baut für jede Funktion (L1/L2/L3/N) einen eigenen Teilgraphen mit Kanten
// und für PE einen Kontakt-Graphen (siehe baueSchutzleiterGraph()).
function generiereGraph(ordner) {
  const { netze } = parseNetzplan(ordner);
  const { bauteile } = parseBauteile(ordner);
  const { tabelle: fehlertabelle, kontakte: kontaktFehler } = parseFehlertabelle(ordner);
  const peNetze = new Set(knotenFuerFunktion(netze, 'PE'));
  for (const netId of Object.keys(fehlertabelle)) {
    if (peNetze.has(netId)) {
      throw new Error(`Fehlertabelle: PE-Netz ${netId} braucht einen Kontakt in der Spalte Pin (Fehler am PE sitzen an Kontakten)`);
    }
  }

  const graph = { fehlertabelle, einspeisung: {} };
  for (const funktion of GRAPH_FUNKTIONEN) {
    graph[funktion] = {
      knoten: knotenFuerFunktion(netze, funktion, bauteile),
      kanten: kantenFuerFunktion(netze, bauteile, funktion)
    };
    graph.einspeisung[funktion] = findeEinspeisungsNetz(netze, funktion);
  }
  graph.PE = baueSchutzleiterGraph(netze, kontaktFehler);
  return graph;
}

// Breitensuche zwischen zwei Netzen innerhalb eines Funktions-Teilgraphen.
// Kanten sind ungerichtet durchquerbar (ein geschlossener Schalter leitet in
// beide Richtungen) und werden übersprungen, wenn `geschlossen: false` ist.
// Gibt den Pfad als Array von Netz-IDs zurück, oder null, wenn keiner existiert.
function findePfad(graph, funktion, startNetz, zielNetz) {
  const teilgraph = graph[funktion];
  if (!teilgraph) return null;
  if (startNetz === zielNetz) return [startNetz];

  const besucht = new Set([startNetz]);
  const warteschlange = [[startNetz]];
  while (warteschlange.length > 0) {
    const pfad = warteschlange.shift();
    const aktuell = pfad[pfad.length - 1];
    for (const kante of teilgraph.kanten) {
      if (!kante.geschlossen) continue;
      let naechster = null;
      if (kante.von === aktuell) naechster = kante.nach;
      else if (kante.nach === aktuell) naechster = kante.von;
      if (!naechster || besucht.has(naechster)) continue;
      const neuerPfad = [...pfad, naechster];
      if (naechster === zielNetz) return neuerPfad;
      besucht.add(naechster);
      warteschlange.push(neuerPfad);
    }
  }
  return null;
}

// Für die RISO-Spannungsprüfung (siehe KONZEPT.md "Berechnung der
// Messwerte"): ist `netz` bei den aktuellen Schalterstellungen überhaupt noch
// mit der Einspeisung verbunden? Prüft bewusst NICHT nur den Hauptschalter,
// sondern den kompletten Pfad (jeder offene Schalter dazwischen - RCD, LS,
// Hauptschalter - macht das Netz "tot", auch wenn die Anlage davor noch unter
// Spannung steht).
function istSpannungFuehrend(graph, funktion, netz) {
  const einspeisungsNetz = graph.einspeisung?.[funktion];
  if (!einspeisungsNetz || !netz) return false;
  return findePfad(graph, funktion, einspeisungsNetz, netz) !== null;
}

function baueAder(netz, funktion) {
  return {
    funktion,
    farbe: netz.farbe ?? KABELFARBEN[funktion],
    querschnitt_mm2: netz.querschnitt,
    // Kabelart je Ader (sim-frs): z.B. NYM-J, H07V-K, H07V-U.
    ...(netz.kabeltyp ? { kabeltyp: netz.kabeltyp } : {}),
    // Netz-ID (z.B. "N4") aus dem Netzplan - nötig, um eine angeklickte
    // Schraube im Verbindungsgraphen wiederzufinden (siehe KONZEPT.md
    // "Pfadverfolgung und Fehlersimulation"). War beim Generieren schon
    // bekannt (findeNetz() liefert sie mit), wurde bisher nur nicht mit in
    // die Ader übernommen.
    netz: netz.netId
  };
}

// Baut { leitung: { typ, adern } } für ein Bauteil mit i1..iN / o1..oN Pins.
// Ein Pin kann auf mehrere Netze gleichzeitig verzweigen (z.B. RCD1.o1 speist
// LS1 UND LS2 über zwei Adern an derselben physischen Klemme, siehe
// netzplan.md-Annahme 2 in testcase_01) - das ist keine zweite Schraube,
// sondern dieselbe Schraube mit mehr als einer Ader. Die erste (per
// findeAlleNetze()-Reihenfolge) bleibt die "Haupt"-Ader dieser Position,
// weitere Treffer hängen als `ader.weitere` dran (siehe view/schaltkasten.js).
function baueLeitung(netze, bauteilName, prefix, funktionen) {
  const adern = [];
  let kabeltyp = null;
  funktionen.forEach((funktion, i) => {
    const pin = `${bauteilName}.${prefix}${i + 1}`;
    const [ersteId, ...weitereIds] = findeAlleNetze(netze, pin, funktion);
    if (!ersteId) return;
    const ader = baueAder({ netId: ersteId, ...netze[ersteId] }, funktion);
    if (weitereIds.length > 0) {
      ader.weitere = weitereIds.map((netId) => baueAder({ netId, ...netze[netId] }, funktion));
    }
    adern.push(ader);
    kabeltyp = kabeltyp ?? netze[ersteId].kabeltyp;
  });
  return { leitung: { typ: kabeltyp ?? 'NYM-J', adern } };
}

// Baut { leitung: { typ, adern: [eineAder] } } für einen einzelnen Pin (z.B. L-Klemme.i1).
function baueEinzelAder(netze, pin, funktion) {
  const treffer = findeNetz(netze, pin);
  if (!treffer) return { leitung: { typ: 'NYM-J', adern: [] } };
  return { leitung: { typ: treffer.kabeltyp ?? 'NYM-J', adern: [baueAder(treffer, funktion)] } };
}

// Baut eine Klemme (L-Klemme/N-Klemme/PE-Klemme) mit getrennter Eingangs-/Ausgangsader,
// da beide Seiten unterschiedliche Querschnitte haben können.
function baueKlemme(netze, pinPrefix, eingangPin, ausgangPin, funktion) {
  return {
    vorhanden: true, breite_mm: 12, hoehe_mm: 49,
    eingang: baueEinzelAder(netze, `${pinPrefix}.${eingangPin}`, funktion),
    ausgang: baueEinzelAder(netze, `${pinPrefix}.${ausgangPin}`, funktion)
  };
}

// --- bauteile.md parsen ---

// Parst die "Steckdosen (Platzierung)"-Tabelle in bauteile.md: ein Raster mit
// Zeilen-/Spaltenbeschriftung ("Reihe n"/"Spalte n" - ohne Bedeutung fürs
// Parsing, nur damit die Kopfzeile nicht versehentlich fett über den echten
// SK-Werten steht). Zellinhalt ist `SKn`, `SKn@<Winkel>` (90/180/270 im
// Uhrzeigersinn) oder `–` (leer, wird übersprungen).
function parseSteckdosenPlatzierung(abschnitt) {
  const zeilen = abschnitt.split('\n').map((z) => z.trim()).filter((z) => z.startsWith('|'));
  if (zeilen.length < 3) return [];
  const datenZeilen = zeilen.slice(2); // Zeile 1 = Kopf, Zeile 2 = Trennstriche

  const platzierungen = [];
  datenZeilen.forEach((zeile, row) => {
    const zellen = zeile.split('|').slice(1, -1).map((z) => z.trim());
    zellen.slice(1).forEach((zelle, col) => { // erste Zelle = Zeilen-Label ("Reihe n")
      const wert = bereinige(zelle);
      if (!wert) return;
      // "SK1", "SK1@90" oder mit eigenem Typ der Dose "SK1:Lichtauslass@90"
      // (sim-lfi: gemischte Endstellen in einem Stromkreis). Ohne Typ gilt
      // der Typ des Stromkreises.
      // Dahinter optional das Schild der Dose (sim-2ax): "#ja" = Kennzeichen
      // des eigenen Stromkreises, "#fehlt" = kein Schild, "#SK3" = Kennzeichen
      // des Stromkreises SK3 (falsch beschriftet). Ohne "#" gilt der Standard
      // (DOSEN_MIT_SCHILD in model/kennzeichen.js).
      // Dann optional der Klappdeckel (sim-brg): "+Deckel" = vorhanden,
      // "+Deckel fehlt" = nötig, aber nicht da (Mangel Schutzart).
      // Zuletzt optional Kontaktwiderstände an der Dose (sim-8zd):
      // " [Fehler L1=0,3 N=0,1 PE=0,5]" -> `fehler_ohm` je Ader-Funktion.
      const treffer = wert.match(/^(SK\d+)(?::([^@#+[]+?))?(?:@(\d+))?(?:#(SK\d+|ja|fehlt))?(\+Deckel( fehlt)?)?(?:\s*\[Fehler ([^\]]*)\])?$/);
      if (!treffer) return;
      const platz = { row, col, sk: treffer[1], rotation: treffer[3] ? parseInt(treffer[3], 10) : 0 };
      if (treffer[2]) platz.endstelle = treffer[2].trim();
      if (treffer[4]) platz.schildRoh = treffer[4];
      if (treffer[5]) platz.klappdeckel = treffer[6] ? 'fehlt' : true;
      if (treffer[7]) {
        platz.fehler_ohm = Object.fromEntries(treffer[7].trim().split(/\s+/).map((teil) => {
          const [funktion, w] = teil.split('=');
          return [funktion, parseFloat(String(w).replace(',', '.'))];
        }));
      }
      platzierungen.push(platz);
    });
  });
  return platzierungen;
}

function parseBauteile(ordner) {
  const text = fs.readFileSync(path.join(ordner, 'bauteile.md'), 'utf8');
  const abschnitte = text.split(/^## /m).slice(1);

  const ergebnis = { bauteile: [], stromkreise: [], kopfdaten: {}, steckdosenPlatzierung: [], maengel: [], beurteilung: [], mitKennzeichnung: false, legende: null };
  // Erwartete Punkte für Mängel und Beurteilung (sim-03t).
  const lesePunkte = (abschnitt) => leseMarkdownTabelle(abschnitt).map((z) => ({
    punkt: z.Punkt.trim(),
    schluesselwoerter: z['Schlüsselwörter'].split(';').map((w) => w.trim()).filter(Boolean)
  }));

  for (const abschnitt of abschnitte) {
    if (abschnitt.startsWith('Bauteile')) {
      const alleZeilen = leseMarkdownTabelle(abschnitt);
      const einheiten = alleZeilen.find((z) => bereinige(z.Bauteil) === 'Einheit') || {};
      // Kennzeichnung (sim-mb5): mit der Spalte Kennzeichen trägt jedes Schutzorgan
      // seine Beschriftung ("Standard", "fehlt" oder ein Text).
      ergebnis.mitKennzeichnung = alleZeilen.some((z) => 'Kennzeichen' in z);
      ergebnis.bauteile = alleZeilen
        .filter((z) => bereinige(z.Bauteil) && bereinige(z.Bauteil) !== 'Einheit')
        .map((z) => ({
          name: z.Bauteil.trim(),
          gruppe: bereinige(z.Gruppe),
          typ: bereinige(z['Typ/Charakteristik']),
          fehlerstrom: bereinige(z.Fehlerstrom) ? parseFloat(z.Fehlerstrom) : null,
          nennstrom: bereinige(z.Nennstrom) ? parseFloat(z.Nennstrom) : null,
          maxQuerschnitt: bereinige(z['Max. Querschnitt']) ? parseFloat(z['Max. Querschnitt']) : null,
          pole: bereinige(z.Pole) ? parseInt(z.Pole, 10) : null,
          selektiv: bereinige(z.Selektiv) === 'ja',
          abklemmen: bereinige(z.Abklemmen) === 'ja',
          anzahlLs: bereinige(z['Anzahl LS']) ? parseInt(z['Anzahl LS'], 10) : null,
          tA: bereinige(z.tA) ? parseFloat(z.tA) : null,
          iA: bereinige(z.IA) ? parseFloat(z.IA) : null,
          uB: bereinige(z.UB) ? parseFloat(z.UB) : null,
          // Auslösewerte bei Prüfung mit glattem Gleichstrom (Einstellung B/B+ am
          // Messgerät), nur bei einem RCD Typ B/B+ (sim-24l). Fehlt die Spalte,
          // gilt der Standard (rcdGleichstromStandard()).
          tADc: bereinige(z['tA DC']) ? parseFloat(z['tA DC']) : null,
          iADc: bereinige(z['IA DC']) ? parseFloat(z['IA DC']) : null,
          // RCD löst über die Prüftaste nicht aus (sim-iw3). Optionale Spalte.
          pruefTasteDefekt: bereinige(z['Prüftaste defekt']) === 'ja',
          // "LS mit AFDD"-Kombigerät (siehe KONZEPT.md "AFDD"): baulich wie
          // ein 2-poliger RCD (L+N in einem Gehäuse), nur die Aufschrift
          // unterscheidet sich. Optionale Spalte - fehlt sie in einer
          // bauteile.md-Datei (ältere Testcases), ist `z.AFDD` einfach
          // undefined und `bereinige()` liefert null, also `false`.
          afdd: bereinige(z.AFDD) === 'ja',
          // RCBO (LS mit eingebautem RCD, sim-8as): die Spalte trägt den
          // RCD-Typ (AC, A, F, B, B+), Fehlerstrom und Auslösewerte stehen in
          // denselben Spalten wie beim RCD. Optionale Spalte, leer = kein RCBO.
          rcbo: bereinige(z.RCBO),
          // Riso-Widerstand der Elektronik eines RCD Typ B/B+ oder AFDD in MΩ
          // (sim-qha). Optionale Spalte; ohne Wert gilt der Standard der App.
          risoElektronik: bereinige(z['Riso Elektronik (MΩ)']) ? parseFloat(String(z['Riso Elektronik (MΩ)']).replace(',', '.')) : null,
          kennzeichen: bereinige(z.Kennzeichen),
          // Schaltvermögen in A, wie auf dem Gerät aufgedruckt (sim-xbq).
          // Optionale Spalte; ohne Wert gilt der Standard (SCHALTVERMOEGEN_STANDARD_KA).
          schaltvermoegen: bereinige(z['Schaltvermögen']) ? parseInt(z['Schaltvermögen'], 10) : null
        }));
    } else if (abschnitt.startsWith('Stromkreise')) {
      // Welche Messungen ein Stromkreis bekommt, folgt aus der Anlage (Zi/Zs
      // sim-r65, RCD-Test sim-ckl), nicht aus dieser Tabelle.
      ergebnis.stromkreise = leseMarkdownTabelle(abschnitt).map((z) => (
        { nr: z.Stromkreis.trim(), ziel: z.Ziel.trim(), endstelle: z.Endstelle.trim() }));
    } else if (abschnitt.startsWith('Anlage')) {
      for (const zeile of leseMarkdownTabelle(abschnitt)) {
        ergebnis.kopfdaten[zeile.Feld.trim()] = zeile.Wert.trim();
      }
    } else if (abschnitt.startsWith('Steckdosen')) {
      ergebnis.steckdosenPlatzierung = parseSteckdosenPlatzierung(abschnitt);
    } else if (abschnitt.startsWith('Legende')) {
      // Legende im Schaltkasten (sim-mb5): je Zeile Bauteil, Kennzeichen, Text.
      ergebnis.legende = leseMarkdownTabelle(abschnitt).map((z) => ({
        bauteil: z.Bauteil.trim(), kennzeichen: z.Kennzeichen.trim(), text: z.Text.trim()
      }));
    } else if (abschnitt.startsWith('Mängel')) {
      ergebnis.maengel = lesePunkte(abschnitt);
    } else if (abschnitt.startsWith('Beurteilung')) {
      ergebnis.beurteilung = lesePunkte(abschnitt);
    }
  }

  return ergebnis;
}

// --- Generator ---

// Riso-Elektronik und Auslösewerte eines RCD-Geräts (siehe KONZEPT.md
// "Berechnung der Messwerte" - FI/RCD): Abschaltzeit, Auslösestrom,
// Berührungsspannung. Werden von TEST übernommen, sobald ein RCD auf dem
// Pfad zur Einspeisung gefunden wird - reine Bauteil-Eigenschaft, kein
// Pfad-Widerstand wie bei RLOW/ZI/ZS. `typ` ist der RCD-Typ (beim RCBO aus
// der Spalte RCBO, sonst aus Typ/Charakteristik).
function rcdMesswerte(bauteil, typ = bauteil.typ) {
  return {
    ...(bauteil.risoElektronik !== null ? { riso_elektronik_mohm: bauteil.risoElektronik } : {}),
    tA: bauteil.tA,
    iA: bauteil.iA,
    uB: bauteil.uB,
    ...(bauteil.pruefTasteDefekt ? { prueftaste_defekt: true } : {}),
    ...(RCD_GLEICHSTROM_TYPEN.includes(typ) ? {
      tA_dc: bauteil.tADc ?? rcdGleichstromStandard(bauteil.fehlerstrom).tA,
      iA_dc: bauteil.iADc ?? rcdGleichstromStandard(bauteil.fehlerstrom).iA
    } : {})
  };
}

// Ein RCBO hat LS und RCD schon eingebaut, vor und hinter ihm sitzt kein
// weiteres Schutzorgan (Entscheidung Mensch, sim-8as): seine Gruppe enthält
// nur ihn, jeder Eingang hängt direkt am Ausgang des Hauptschalters bzw.
// beim N an der N-Klemme, und hinter keinem Ausgang folgt - auch über
// Klemmen hinweg - der Eingang eines weiteren LS oder RCD.
function pruefeRcboEinbau(netze, ls, lsListe, hauptschalterName) {
  if (lsListe.length > 1) {
    throw new Error(`${ls.name}: ein RCBO steht allein in seiner Gruppe (${ls.gruppe} hat ${lsListe.map((b) => b.name).join(', ')})`);
  }
  const direkt = (pin) => pin.startsWith(`${hauptschalterName}.o`) || pin === 'N-Klemme.o1';
  for (let i = 1; i <= ls.pole; i++) {
    const pin = `${ls.name}.i${i}`;
    const netzeAmPin = Object.entries(netze).filter(([, netz]) => netz.pins.some((p) => p.pin === pin));
    if (netzeAmPin.length === 0 || !netzeAmPin.every(([, netz]) => netz.pins.some((p) => direkt(p.pin)))) {
      throw new Error(`${ls.name}: Eingang ${pin} hängt nicht direkt am Hauptschalter bzw. an der N-Klemme (${netzeAmPin.map(([id]) => id).join(', ') || 'unverbunden'})`);
    }
    const schutzorgan = schutzorganHinter(netze, `${ls.name}.o${i}`);
    if (schutzorgan) {
      throw new Error(`${ls.name}: hinter dem Ausgang ${ls.name}.o${i} folgt ${schutzorgan}, hinter einem RCBO sitzt kein weiterer LS oder RCD`);
    }
  }
}

// Verfolgt die Netze ab einem Ausgangspin stromabwärts: durch jedes Bauteil,
// das kein LS/RCD ist (Reihenklemmen, Dosen), vom Eingang `X.iN` zum Ausgang
// `X.oN`. Liefert den ersten gefundenen Eingang eines LS oder RCD, sonst null.
function schutzorganHinter(netze, startPin) {
  const istSchutzorganEingang = (pin) => /^(LS|RCD)\d+\.i\d+$/.test(pin);
  const netzeAm = (pin) => Object.values(netze).filter((n) => n.pins.some((p) => p.pin === pin));
  const besucht = new Set();
  const offen = netzeAm(startPin);
  while (offen.length > 0) {
    const netz = offen.pop();
    if (besucht.has(netz)) continue;
    besucht.add(netz);
    for (const { pin } of netz.pins) {
      if (istSchutzorganEingang(pin)) return pin;
      const weiter = pin.match(/^(.+)\.i(\d+)$/);
      if (weiter && !/^(LS|RCD)\d+$/.test(weiter[1])) offen.push(...netzeAm(`${weiter[1]}.o${weiter[2]}`));
    }
  }
  return null;
}

// Anlagenbezeichnung aus dem Namen einer Anlage (sim-3jr): testcase_NN ->
// "UV TNN", demo_NN -> "UV DNN"; andere Namen -> null.
function anlagenBezeichnung(name) {
  const treffer = String(name).match(/^(testcase|demo)_(\d+)$/);
  return treffer ? `UV ${treffer[1] === 'testcase' ? 'T' : 'D'}${treffer[2]}` : null;
}

// Schaltvermögen der Schutzgeräte in kA (sim-xbq, Angabe Mensch 2027-01-02):
// Standard 6 kA in der UV; in der HV 10 kA im AAR und 25 kA beim SLS, damit
// eine Anlage ohne Angabe mangelfrei ist. Der Hauptschalter (Lasttrennschalter)
// hat keines.
const SCHALTVERMOEGEN_STANDARD_KA = { uv: 6, aar: 10, sls: 25 };
const schaltvermoegenKa = (bauteil, standardKa) =>
  (bauteil?.schaltvermoegen != null ? bauteil.schaltvermoegen / 1000 : standardKa);

// RCD-Teil eines RCBO (sim-8as) in anlage.json: `ls.rcbo`.
function rcdTeil(ls, typ) {
  return { typ, in_ma: ls.fehlerstrom, ...rcdMesswerte(ls, typ) };
}

// Hauptverteilung (Kopfdaten "Art" = hv, docs/KONZEPT.md "Hauptverteilung",
// sim-q8h.3): Zählerschrank statt Schaltkasten. Vorerst nur die fünf HLAK
// (HLAK_L1 .. HLAK_PE) mit je einem Netz für Eingang (i1, bei PE io1) und
// Abgang (o1, bei PE io2). Der Verbindungsgraph entsteht unverändert über
// generiereGraph(), weil die HLAK normale Bauteile mit i/o-Pins sind.
const HLAK_FUNKTIONEN = ['L1', 'L2', 'L3', 'N', 'PE'];

// Eine Seite der HLAK: je Netz am Pin eine Ader, in der Reihenfolge des
// Netzplans. Die erste Ader sitzt unter der ersten wirksamen Schraube der
// Seite, die zweite unter der zweiten (e1/e2 oben, a3/a4 unten: e1
// Zählerleitung, a3 Hauptleitung zur UV, a4 Abgang im AAR, Entscheidung Mensch
// an sim-q8h.14).
function baueHlakSeite(netze, pin, funktion) {
  const netzIds = findeAlleNetze(netze, pin, funktion);
  const adern = netzIds.map((netId) => baueAder({ netId, ...netze[netId] }, funktion));
  return { netz: netzIds[0] ?? null, leitung: { typ: netze[netzIds[0]]?.kabeltyp ?? 'NYM-J', adern } };
}

function generiereHvAnlage(ordner, { netze, bauteilTabelle }, { bauteile, stromkreise, kopfdaten, steckdosenPlatzierung, maengel, beurteilung, mitKennzeichnung, legende }) {
  const hlakBauteile = HLAK_FUNKTIONEN.map((funktion) => bauteile.find((b) => b.name === `HLAK_${funktion}`));
  const klemmen = HLAK_FUNKTIONEN.flatMap((funktion, i) => {
    if (!hlakBauteile[i]) return [];
    const [eingangPin, abgangPin] = funktion === 'PE' ? ['io1', 'io2'] : ['i1', 'o1'];
    const eingang = findeNetz(netze, `HLAK_${funktion}.${eingangPin}`, funktion);
    return [{
      funktion,
      ...(istHlak(`HLAK_${funktion}`) ? { netz: hlakKoerper(`HLAK_${funktion}`) } : {}),
      farbe: eingang?.farbe ?? KABELFARBEN[funktion],
      eingang: baueHlakSeite(netze, `HLAK_${funktion}.${eingangPin}`, funktion),
      abgang: baueHlakSeite(netze, `HLAK_${funktion}.${abgangPin}`, funktion)
    }];
  });
  // SLS im NAR (sim-q8h.7): je Pol ein Bauteil SLS_L1 .. SLS_L3, weil jeder
  // Hebel einzeln schaltet (die Hebel tragen dieselben Namen). Charakteristik
  // und Nennstrom vom ersten Pol, ohne Einschränkung der Werte (eine falsche
  // Charakteristik ist ein Mangel der Besichtigung).
  const slsPol = bauteile.find((b) => /^SLS_L[123]$/.test(b.name));
  const sls = slsPol ? { name: 'SLS', charakteristik: slsPol.typ, nennstrom_a: slsPol.nennstrom, schaltvermoegen_ka: schaltvermoegenKa(slsPol, SCHALTVERMOEGEN_STANDARD_KA.sls) } : null;
  const bezeichnung = kopfdaten['Anlagenbezeichnung'] ?? anlagenBezeichnung(path.basename(ordner));
  // RCD, LS und Reihenklemmen im AAR wie in der UV (sim-q8h.14). Ein RCBO
  // müsste direkt an der HLAK hängen, das prüft pruefeRcboEinbau() noch nicht.
  const { hutschienen, peNetzDerHutschiene } = baueGeraeteHutschienen(netze, bauteile, bauteilTabelle, stromkreise, null, SCHALTVERMOEGEN_STANDARD_KA.aar);
  const reihenklemmenTabelle = Object.entries(bauteilTabelle).find(([name]) => name.startsWith('Reihenklemme_'))?.[1] ?? null;
  const anlage = {
    name: kopfdaten['Name'],
    beschreibung: kopfdaten['Beschreibung'],
    ...(bezeichnung ? { bezeichnung } : {}),
    art: 'hv',
    zaehlerschrank: { befestigung: kopfdaten['Zählerbefestigung'] ?? 'BKE' },
    netzform: kopfdaten['Netzform'],
    spannung_einspeisung: parseInt(kopfdaten['Spannung Einspeisung'], 10),
    spannung_stromkreise: parseInt(kopfdaten['Spannung Stromkreise'], 10),
    ...(kopfdaten['Vorimpedanz'] ? { vorimpedanz_ohm: parseFloat(kopfdaten['Vorimpedanz'].replace(',', '.')) } : {}),
    ...(maengel.length > 0 ? { erwartete_maengel: maengel } : {}),
    ...(beurteilung.length > 0 ? { erwartete_beurteilung: beurteilung } : {}),
    ...(sls ? { sls } : {}),
    hlak: {
      name: 'HLAK',
      querschnitt_mm2: hlakBauteile.find(Boolean)?.maxQuerschnitt ?? 16,
      klemmen
    },
    steckdosen_platzierung: steckdosenPlatzierung,
    reihenklemmen: { vorhanden: true, breite_mm: 6, hoehe_mm: 49 },
    hutschienen,
    ...(reihenklemmenTabelle ? { hutschiene_reihenklemmen: { name: reihenklemmenTabelle, pe_netz: peNetzDerHutschiene(reihenklemmenTabelle) } } : {})
  };
  setzeKennzeichnung(anlage, bauteile, mitKennzeichnung, legende);
  return anlage;
}

// Geräte-Hutschienen (sim-q8h.14, aus generiereAnlage() herausgelöst, damit
// UV und Hauptverteilung sie gleich bauen): Gruppen aus der Spalte "Gruppe"
// (RCD und ihre LS mit Stromkreis, Leitung und Reihenklemmen), je Tabelle im
// Netzplan eine Hutschiene. `hauptschalterName` ist das Gerät, an dem ein RCBO
// direkt hängen muss (pruefeRcboEinbau()).
function baueGeraeteHutschienen(netze, bauteile, bauteilTabelle, stromkreise, hauptschalterName, schaltvermoegenStandardKa) {
  const hutschienen = [];
  // Gruppen anhand der "Gruppe"-Spalte bündeln
  const gruppenIds = [...new Set(bauteile.map((b) => b.gruppe).filter(Boolean))];
  const gruppen = gruppenIds.map((gruppeId) => {
    const mitglieder = bauteile.filter((b) => b.gruppe === gruppeId);
    const rcd = mitglieder.find((b) => b.name.startsWith('RCD'));
    const lsListe = mitglieder.filter((b) => b.name.startsWith('LS'));

    // Eine Gruppe (RCD + ihre LS) muss komplett auf einer physischen Hutschiene
    // sitzen - sie darf nicht über zwei Tabellen verteilt sein (siehe KONZEPT.md,
    // "Mehrere RCDs (Gruppen) können auf einer Hutschiene sein"). Sonst würde die
    // Gruppe stillschweigend nur der Hutschiene des RCD zugeordnet, ohne dass die
    // abweichenden LS-Positionen auffallen.
    const tabellenDerGruppe = new Set(mitglieder.map((b) => bauteilTabelle[b.name]).filter(Boolean));
    if (tabellenDerGruppe.size > 1) {
      throw new Error(
        `Gruppe ${gruppeId} ist über mehrere Hutschienen verteilt (${[...tabellenDerGruppe].join(', ')}): ` +
        `${mitglieder.map((b) => `${b.name}=${bauteilTabelle[b.name] ?? '?'}`).join(', ')}`
      );
    }

    const stromkreiseDerGruppe = lsListe.map((ls) => {
      const skNr = ls.name.replace('LS', 'SK'); // Konvention: LS1 <-> SK1

      // Mehrpolige LS (z.B. 3-polig hinter einem 4-poligen RCD, ein
      // dreiphasiger Stromkreis statt mehrerer einphasiger - siehe
      // testcase_05) haben eine Phase pro Pol, an ${ls.name}.i1/.i2/.i3/...
      // Bei einem normalen 1-poligen LS ist das schlicht ein Array mit
      // einem Eintrag - unverändertes Verhalten gegenüber vorher.
      const sk = stromkreise.find((s) => s.nr === skNr);
      // Bei einem normalen LS ist jeder Pol eine eigene L-Phase (siehe oben,
      // testcase_05s 3-poliger LS1). Ein "LS mit AFDD"-Kombigerät ist zwar
      // ebenfalls mehrpolig, aber baulich wie ein 2-poliger RCD (L+N in
      // einem Gehäuse, siehe KONZEPT.md "AFDD") - hier zählt für den
      // Stromkreis nur die EINE L-Phase, der zweite Pol ist der N-Durchgang
      // (analog zum eigenen N-Pol eines RCD, der auch nicht in `phasen`
      // auftaucht, siehe `rcdFunktionen` unten).
      // Ein RCBO (sim-8as) schaltet wie das AFDD-Kombigerät N mit: 2-polig
      // (L + N) oder 4-polig (L1/L2/L3 + N), der letzte Pol ist N.
      if (ls.afdd && ls.rcbo) throw new Error(`${ls.name}: LS mit AFDD und RCBO zugleich gibt es nicht`);
      if (ls.rcbo && rcd) throw new Error(`${ls.name}: ein RCBO sitzt nur in einer Gruppe ohne RCD (Gruppe ${gruppeId} hat ${rcd.name})`);
      if (ls.rcbo && ![2, 4].includes(ls.pole)) throw new Error(`${ls.name}: ein RCBO ist 2- oder 4-polig, nicht ${ls.pole}-polig`);
      if (ls.rcbo) pruefeRcboEinbau(netze, ls, lsListe, hauptschalterName);
      const schaltetN = ls.afdd || Boolean(ls.rcbo);
      const phasen = [];
      const phasenPole = schaltetN ? (ls.pole ?? 2) - 1 : (ls.pole ?? 1);
      for (let i = 1; i <= phasenPole; i++) {
        const pin = `${ls.name}.i${i}`;
        const funktion = findeNetz(netze, pin)?.pins.find((p) => p.pin === pin)?.funktion;
        phasen.push(funktion ?? 'L1');
      }
      // Adern-Funktionen für die LS-eigene Leitung (eingang/ausgang) - beim
      // AFDD-Kombigerät und beim RCBO zusätzlich der N-Pol, der bei `phasen`
      // (s.o.) bewusst NICHT mitgezählt wird.
      const lsFunktionen = schaltetN ? [...phasen, 'N'] : phasen;

      // Über die Endstelle-Pins gesucht (nicht über die Reihenklemme selbst) - robust
      // gegenüber PE-Klemmen, die eingehende+weiterführende Ader auf demselben `io1`
      // Pin tragen (mehrere Netze an einem Pin, siehe Annahme 7). Bei mehreren
      // Phasen wächst die Pin-Liste entsprechend (i1..i3 = L1/L2/L3, i4 = N, i5 = PE).
      //
      // Die Pin-Position an der Endstelle ist der Kontakt der Dose (i1 = Kontakt
      // L1 usw.), die Funktion kommt aus dem Netz. Normalerweise sind beide
      // gleich. Sind zwei Außenleiter an der Dose vertauscht angeklemmt
      // (Linksdrehfeld, sim-wme), trägt die Ader zusätzlich `kontakt` - die
      // Position an der Dose, an der sie sitzt. Die Adern bleiben nach Funktion
      // sortiert (Reihenklemmen im Schaltkasten in der Reihenfolge L1/L2/L3).
      let leitungKabeltyp = null;
      const alleFunktionen = [...phasen, 'N', 'PE'];
      const leitungAdern = alleFunktionen.map((position, i) => {
        const pin = `Endstelle_${skNr}.i${i + 1}`;
        const treffer = findeNetz(netze, pin);
        if (!treffer) return null;
        leitungKabeltyp = leitungKabeltyp ?? treffer.kabeltyp;
        const funktion = treffer.pins.find((p) => p.pin === pin)?.funktion ?? position;
        const ader = baueAder(treffer, funktion);
        if (funktion !== position) ader.kontakt = position;
        return ader;
      }).filter(Boolean).sort((a, b) => alleFunktionen.indexOf(a.funktion) - alleFunktionen.indexOf(b.funktion));

      // Eingangsseite der Reihenklemmen - kann von der Ausgangsseite (leitung,
      // oben) abweichen, z.B. wenn `io1` der PE-Reihenklemme unverbunden ist
      // (PE kommt dann nur über den Hutschienen-Bond, siehe Annahmen in
      // netzplan.md). null, wenn nichts angeschlossen ist. `l` ist ein Array,
      // eine Reihenklemme pro Phase (bei mehreren Phasen bewusst DREI separate,
      // normale Reihenklemmen `Reihenklemme_L1/L2/L3_SKx` statt eines neuen
      // Mehrphasen-Bauteils - stehen einfach nebeneinander, weil sie zur
      // selben Gruppe gehören, analog zu mehreren einpoligen Stromkreisen).
      const reihenklemmenEingang = {
        l: phasen.map((phase) => {
          const suffix = phasen.length > 1 ? phase.replace('L', '') : '';
          const t = findeNetz(netze, `Reihenklemme_L${suffix}_${skNr}.i1`);
          return t ? baueAder(t, phase) : null;
        }),
        n: (() => {
          const t = findeNetz(netze, `Reihenklemme_N_${skNr}.i1`);
          return t ? baueAder(t, 'N') : null;
        })(),
        pe: (() => {
          const t = findeNetz(netze, `Reihenklemme_PE_${skNr}.io1`);
          return t ? baueAder(t, 'PE') : null;
        })()
      };

      return {
        nr: parseInt(skNr.replace('SK', ''), 10),
        bezeichnung: skNr,
        ziel: sk.ziel,
        phasen,
        ls: {
          // Bauteilname aus bauteile.md (z.B. "LS1") - verbindende ID zum
          // Verbindungsgraphen (siehe KONZEPT.md "Schalter").
          name: ls.name,
          char: ls.typ,
          in: ls.nennstrom,
          polig: ls.pole,
          te: TE_TABELLE[`LS-${ls.pole}`],
          // "LS mit AFDD"-Kombigerät (siehe KONZEPT.md "AFDD"): reine
          // Render-Eigenschaft (view/schaltkasten.js zeichnet dann die
          // RCD-Bauform mit zweizeiliger Aufschrift) - elektrisch verhält
          // sich das Gerät wie ein normaler 2-poliger LS (L+N geschaltet).
          afdd: ls.afdd,
          schaltvermoegen_ka: schaltvermoegenKa(ls, schaltvermoegenStandardKa),
          ...(ls.risoElektronik !== null && !ls.rcbo ? { riso_elektronik_mohm: ls.risoElektronik } : {}),
          // RCBO (sim-8as): RCD-Teil mit denselben Feldern wie ein Gruppen-RCD,
          // der Nennstrom ist der des LS. Nur vorhanden, wenn der LS ein RCBO ist.
          ...(ls.rcbo ? { rcbo: rcdTeil(ls, ls.rcbo) } : {}),
          eingang: baueLeitung(netze, ls.name, 'i', lsFunktionen),
          ausgang: baueLeitung(netze, ls.name, 'o', lsFunktionen)
        },
        endstelle: sk.endstelle,
        leitung: { typ: leitungKabeltyp ?? 'NYM-J', adern: leitungAdern },
        reihenklemmen_eingang: reihenklemmenEingang,
        // Jeder Fehlerstromschutz wird gemessen: RCD der Gruppe oder RCBO (sim-ckl).
        messungen: { rcd: Boolean(rcd || ls.rcbo) }
      };
    });

    const gruppenPhase = stromkreiseDerGruppe[0]?.phasen[0] ?? 'L1';

    // Ein RCD kann mehrere Stromkreise auf unterschiedlichen Phasen versorgen
    // (z.B. 4-poliger RCD mit L1/L2/L3+N, siehe testcase_04) - alle tatsächlich
    // vorkommenden Phasen einsammeln statt nur die der ersten Gruppe. Muss
    // ALLE Einträge in `sk.phasen` prüfen, nicht nur `sk.phasen[0]` - sonst
    // fehlen bei einem einzelnen mehrpoligen Stromkreis (z.B. testcase_05s
    // 3-poliger LS1 mit `phasen: ['L1','L2','L3']`) die Phasen L2/L3, das
    // vorgeschaltete RCD bekäme dann nur eine Ader (L1) statt vier -
    // User-gemeldeter Bug: die rechten Schrauben (L2/L3/N) des RCD ließen
    // sich nicht anklicken, da `geraet()` sie ohne zugehörige Ader zeichnet
    // (`schraube()` hängt ohne `ader` keinen Klick-Handler an).
    const PHASEN_REIHENFOLGE = ['L1', 'L2', 'L3'];
    const vorkommendePhasen = PHASEN_REIHENFOLGE.filter((p) =>
      stromkreiseDerGruppe.some((sk) => sk.phasen.includes(p))
    );
    const rcdFunktionen = [...(vorkommendePhasen.length ? vorkommendePhasen : [gruppenPhase]), 'N'];

    return {
      // Tabellen-Zugehörigkeit über alle Mitglieder ermittelt (nicht nur
      // über das RCD) - eine Gruppe kann auch ganz ohne RCD sein (siehe
      // unten), `tabellenDerGruppe` wurde oben bereits auf genau einen
      // Eintrag geprüft.
      _tabelle: [...tabellenDerGruppe][0] ?? null,
      id: gruppeId,
      bezeichnung: `Gruppe ${gruppeId.replace('G', '')}`,
      phase: vorkommendePhasen.length > 1 ? vorkommendePhasen.join('/') : gruppenPhase,
      // Eine Gruppe kann auch ganz ohne RCD sein (z.B. ein 3-poliger LS
      // direkt hinter der Hauptsicherung, ohne vorgeschalteten FI/RCD - siehe
      // testcase_06). `view/schaltkasten.js` überspringt die RCD-Box dann
      // bereits (`if (gruppe.rcd) {...}`), hier wird entsprechend `null`
      // statt eines Objekts gesetzt.
      rcd: rcd ? {
        // Bauteilname aus bauteile.md (z.B. "RCD1") - verbindende ID zum
        // Verbindungsgraphen (siehe KONZEPT.md "Schalter").
        name: rcd.name,
        typ: rcd.typ,
        polig: rcd.pole,
        te: TE_TABELLE[`RCD-${rcd.pole}`],
        in_ma: rcd.fehlerstrom,
        nennstrom_a: rcd.nennstrom,
        selektiv: rcd.selektiv,
        abklemmen_bei_iso: rcd.abklemmen,
        max_ls_anzahl: rcd.anzahlLs,
        schaltvermoegen_ka: schaltvermoegenKa(rcd, schaltvermoegenStandardKa),
        ...rcdMesswerte(rcd),
        eingang: baueLeitung(netze, rcd.name, 'i', rcdFunktionen),
        ausgang: baueLeitung(netze, rcd.name, 'o', rcdFunktionen)
      } : null,
      stromkreise: stromkreiseDerGruppe
    };
  });

  // Gruppen nach ihrer physischen Hutschiene bündeln (mehrere Gruppen-Hutschienen
  // möglich, siehe testcase_03: G1 allein, G2+G3 zusammen). Reihenfolge im Array
  // muss der Anordnung im Schaltkasten entsprechen: hutschienen[0] liegt am
  // nächsten an den Reihenklemmen (oberste Gruppen-Zeile), das letzte Element am
  // nächsten am Hauptschalter (unterste Gruppen-Zeile) - das entspricht
  // absteigender Hutschienen-Nummer (Hx mit höchstem x zuerst), da H1 immer der
  // Hauptschalter ist und die Nummerierung von unten nach oben zählt.
  const tabellenNummer = (t) => (t ? parseInt(t.replace('H', ''), 10) : -1);
  const tabellen = [...new Set(gruppen.map((g) => g._tabelle))].sort((a, b) => tabellenNummer(b) - tabellenNummer(a));

  // Hutschienen als Messpunkt (sim-kfb): Name der Hutschiene (= Tabelle im
  // Netzplan, z.B. "H2") und ihr PE-Netz (Bond, Pin = Hutschienenname), null
  // ohne PE-Anschluss. Eine Gruppen-Hutschiene kann eine eigene PE-Klemme
  // (`PE-Klemme_<Hx>`) haben, per Ader von der unteren PE-Klemme versorgt.
  const peNetzDerHutschiene = (name) => (name ? findeNetz(netze, name, 'PE')?.netId ?? null : null);
  for (const tabelle of tabellen) {
    const gruppenAufDieserHutschiene = gruppen
      .filter((g) => g._tabelle === tabelle)
      .map(({ _tabelle, ...rest }) => rest);
    const peKlemmeName = `PE-Klemme_${tabelle}`;
    const peKlemme = findeNetz(netze, `${peKlemmeName}.io1`, 'PE')
      ? { name: peKlemmeName, ...baueKlemme(netze, peKlemmeName, 'io1', 'io2', 'PE') }
      : null;
    hutschienen.push({
      name: tabelle,
      pe_netz: peNetzDerHutschiene(tabelle),
      ...(peKlemme ? { pe_klemme: peKlemme } : {}),
      gruppen: gruppenAufDieserHutschiene
    });
  }
  return { hutschienen, peNetzDerHutschiene };
}

// Kennzeichnung der Schutzorgane und Schilder der Dosen (sim-mb5, sim-2ax),
// aus generiereAnlage() herausgelöst (sim-q8h.14).
function setzeKennzeichnung(anlage, bauteile, mitKennzeichnung, legende) {
  const findeBauteil = (name) => bauteile.find((b) => b.name === name);
  // Kennzeichnung (sim-mb5): `kennzeichen` an LS, RCBO und RCD ("Standard" =
  // unsere Zählung, "fehlt" = null, sonst der Text) und die Legende. Ohne die
  // Spalte bleibt die Anlage ohne Kennzeichnung.
  if (mitKennzeichnung) {
    const standard = standardKennzeichen(anlage);
    for (const hutschiene of anlage.hutschienen) {
      for (const gruppe of hutschiene.gruppen) {
        for (const geraet of [gruppe.rcd, ...gruppe.stromkreise.map((sk) => sk.ls)].filter(Boolean)) {
          const wert = findeBauteil(geraet.name)?.kennzeichen ?? 'fehlt';
          geraet.kennzeichen = wert === 'fehlt' ? null : wert === 'Standard' ? standard.get(geraet.name) : wert;
        }
      }
    }
    anlage.kennzeichnung = { legende };

    // Dosen-Schilder (sim-2ax): `schild` = Text auf dem Schild der Dose, das
    // Kennzeichen ihres Stromkreises (bzw. bei "#SKn" das von SKn) so, wie es
    // in Nr. gehört (kennzeichenDerAnlage()). Ohne Schild fehlt das Feld.
    const nr = kennzeichenDerAnlage(anlage);
    const stromkreise = anlage.hutschienen.flatMap((h) => h.gruppen).flatMap((g) => g.stromkreise);
    const kennzeichenVon = (bezeichnung) => nr.get(stromkreise.find((sk) => sk.bezeichnung === bezeichnung)?.ls.name)?.kz;
    for (const platz of anlage.steckdosen_platzierung) {
      const typ = platz.endstelle ?? stromkreise.find((sk) => sk.bezeichnung === platz.sk)?.endstelle;
      const roh = platz.schildRoh ?? (DOSEN_MIT_SCHILD.includes(typ) ? 'ja' : 'fehlt');
      if (roh !== 'fehlt') {
        const kz = kennzeichenVon(roh === 'ja' ? platz.sk : roh);
        if (!kz) throw new Error(`Steckdosen (Platzierung): Schild "${roh}" an ${platz.sk}, Stromkreis unbekannt`);
        platz.schild = kz;
      }
    }
  }
  for (const platz of anlage.steckdosen_platzierung) delete platz.schildRoh;
}

function generiereAnlage(ordner) {
  const netzplan = parseNetzplan(ordner);
  const { netze, bauteilTabelle } = netzplan;
  const bauteilDaten = parseBauteile(ordner);
  const { bauteile, stromkreise, kopfdaten, steckdosenPlatzierung, maengel, beurteilung, mitKennzeichnung, legende } = bauteilDaten;
  if (kopfdaten['Art'] === 'hv') return generiereHvAnlage(ordner, netzplan, bauteilDaten);

  const findeBauteil = (name) => bauteile.find((b) => b.name === name);
  const hauptschalter = findeBauteil('Leistungsschalter') || findeBauteil('Hauptschalter');
  const lKlemme = findeBauteil('L-Klemme');
  const nKlemme = findeBauteil('N-Klemme');
  const l1Klemme = findeBauteil('L1-Klemme');
  const l2Klemme = findeBauteil('L2-Klemme');
  const l3Klemme = findeBauteil('L3-Klemme');

  // Bei einem 3-poligen Hauptschalter (L1+L2+L3, kein N-Pol) müssen alle drei
  // Phasen geschaltet werden statt nur L1+N - siehe testcase_04.
  const hauptschalterFunktionen = hauptschalter.pole === 3 ? ['L1', 'L2', 'L3'] : ['L1', 'N'];

  const anlage = {
    name: kopfdaten['Name'],
    beschreibung: kopfdaten['Beschreibung'],
    // Anlagenbezeichnung auf dem Schild im Schaltkasten (sim-3jr): aus den
    // Kopfdaten (Demo-Werkzeug), sonst aus dem Ordnernamen. Der Prüfling soll
    // nicht sehen, dass es ein Testcase ist.
    ...((kopfdaten['Anlagenbezeichnung'] ?? anlagenBezeichnung(path.basename(ordner)))
      ? { bezeichnung: kopfdaten['Anlagenbezeichnung'] ?? anlagenBezeichnung(path.basename(ordner)) } : {}),
    // Raum des Verteilers (sim-3jr): Kopfdaten "Standort" im Prüfprotokoll,
    // angezeigt auf der Steckdosen-Fläche. Optional.
    ...(kopfdaten['Standort'] ? { standort: kopfdaten['Standort'] } : {}),
    netzform: kopfdaten['Netzform'],
    spannung_einspeisung: parseInt(kopfdaten['Spannung Einspeisung'], 10),
    spannung_stromkreise: parseInt(kopfdaten['Spannung Stromkreise'], 10),
    // Vorimpedanz der Einspeisung (sim-vdo); ohne Eintrag rechnet die App mit 0,14 Ω.
    ...(kopfdaten['Vorimpedanz'] ? { vorimpedanz_ohm: parseFloat(kopfdaten['Vorimpedanz'].replace(',', '.')) } : {}),
    // Punkte, die der Prüfling unter Mängel bzw. Beurteilung nennen muss
    // (sim-03t, controller/protokoll_check.js); fehlen sie, darf das Feld
    // leer bleiben.
    ...(maengel.length > 0 ? { erwartete_maengel: maengel } : {}),
    ...(beurteilung.length > 0 ? { erwartete_beurteilung: beurteilung } : {}),

    // Raster für das Steckdosen-View-Objekt oberhalb des Schaltkastens (siehe
    // view/steckdosen.js und die "## Steckdosen (Platzierung)"-Tabelle in
    // bauteile.md) - der Endstellen-Typ (Steckdose/Anschlussdose) steht NICHT
    // hier, sondern wird über `bezeichnung` in stromkreise[].endstelle
    // nachgeschlagen (keine Redundanz).
    steckdosen_platzierung: steckdosenPlatzierung,

    reihenklemmen: { vorhanden: true, breite_mm: 6, hoehe_mm: 49 },

    pe_klemme: baueKlemme(netze, 'PE-Klemme', 'io1', 'io2', 'PE'),

    hauptsicherung: {
      typ: hauptschalter.name,
      // Bauteilname aus bauteile.md (z.B. "Leistungsschalter") - verbindende ID
      // zum Verbindungsgraphen (siehe KONZEPT.md "Schalter"), getrennt vom
      // (unbenutzten, aber aus Kompatibilität belassenen) `typ`-Feld oben.
      name: hauptschalter.name,
      polig: hauptschalter.pole,
      te: TE_TABELLE[`Hauptschalter-${hauptschalter.pole}`],
      in: hauptschalter.nennstrom,
      eingang: baueLeitung(netze, hauptschalter.name, 'i', hauptschalterFunktionen),
      ausgang: baueLeitung(netze, hauptschalter.name, 'o', hauptschalterFunktionen)
    },

    hutschienen: []
  };

  if (lKlemme) {
    anlage.l_klemme = baueKlemme(netze, 'L-Klemme', 'i1', 'o1', 'L1');
  }
  if (nKlemme) {
    anlage.n_klemme = baueKlemme(netze, 'N-Klemme', 'i1', 'o1', 'N');
  }
  if (l1Klemme) {
    anlage.l1_klemme = baueKlemme(netze, 'L1-Klemme', 'i1', 'o1', 'L1');
  }
  if (l2Klemme) {
    anlage.l2_klemme = baueKlemme(netze, 'L2-Klemme', 'i1', 'o1', 'L2');
  }
  if (l3Klemme) {
    anlage.l3_klemme = baueKlemme(netze, 'L3-Klemme', 'i1', 'o1', 'L3');
  }

  const { hutschienen, peNetzDerHutschiene } = baueGeraeteHutschienen(netze, bauteile, bauteilTabelle, stromkreise, hauptschalter.name, SCHALTVERMOEGEN_STANDARD_KA.uv);
  anlage.hutschienen = hutschienen;
  const tabelleVon = (praefix) => Object.entries(bauteilTabelle).find(([name]) => name.startsWith(praefix))?.[1] ?? null;
  const hauptschalterTabelle = bauteilTabelle[hauptschalter.name] ?? null;
  const reihenklemmenTabelle = tabelleVon('Reihenklemme_');
  anlage.hutschiene_hauptschalter = { name: hauptschalterTabelle, pe_netz: peNetzDerHutschiene(hauptschalterTabelle) };
  anlage.hutschiene_reihenklemmen = { name: reihenklemmenTabelle, pe_netz: peNetzDerHutschiene(reihenklemmenTabelle) };

  setzeKennzeichnung(anlage, bauteile, mitKennzeichnung, legende);

  return anlage;
}

module.exports = { anlagenBezeichnung, RCD_GLEICHSTROM_TYPEN, rcdGleichstromStandard, generiereAnlage, generiereGraph, findePfad, berechneWiderstand, istSpannungFuehrend, parseBauteile, parseNetzplan };

// --- Main (nur bei direktem Aufruf, nicht beim require() aus anderen Skripten) ---

if (require.main === module) {
  const testcaseName = process.argv[2];
  if (!testcaseName) {
    console.error('Aufruf: node generate_anlage.js <testcase_ordner>');
    process.exit(1);
  }

  const ordner = path.join(__dirname, testcaseName);
  const anlage = generiereAnlage(ordner);

  const zielPfad = path.join(ordner, 'anlage_generated.json');
  fs.writeFileSync(zielPfad, JSON.stringify(anlage, null, 2));
  console.log(`Geschrieben: ${zielPfad}`);

  // Verbindungsgraph nur, wenn netzplan.md existiert (setzt parseNetzplan()
  // voraus, das generiereGraph() intern aufruft) - übersprungen bei
  // handgepflegten Anlagen ohne Netzplan.
  if (fs.existsSync(path.join(ordner, 'netzplan.md'))) {
    const graph = generiereGraph(ordner);
    const graphZielPfad = path.join(ordner, 'graph_generated.json');
    fs.writeFileSync(graphZielPfad, JSON.stringify(graph, null, 2));
    console.log(`Geschrieben: ${graphZielPfad}`);
  }
}
