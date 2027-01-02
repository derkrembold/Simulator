// Unit-Tests für generate_anlage.js selbst (nicht für einen konkreten Testcase).
// Baut absichtlich kaputte netzplan.md/bauteile.md-Paare in einem Temp-Ordner und
// prüft, dass der Generator sie zurückweist statt sie stillschweigend falsch zu
// verarbeiten. Aufruf: node tests/visuell/test_generator.js

const fs = require('fs');
const os = require('os');
const path = require('path');
const { generiereAnlage, generiereGraph, findePfad, berechneWiderstand, istSpannungFuehrend, parseBauteile, parseNetzplan } = require('./generate_anlage.js');

let alleBestanden = true;

function pruefe(name, fn) {
  try {
    fn();
    console.log(`${name}: PASS`);
  } catch (err) {
    console.log(`${name}: FAIL – ${err.message}`);
    alleBestanden = false;
  }
}

function tempOrdner() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'netzplan-test-'));
}

// Eine Gruppe (RCD1 + LS1) über zwei Hutschienen verteilt: RCD1 sitzt in H1,
// LS1 in H2 - das darf der Generator nicht klaglos hinnehmen (siehe KONZEPT.md,
// "Mehrere RCDs (Gruppen) können auf einer Hutschiene sein").
pruefe('Gruppe über zwei Hutschienen verteilt -> muss Fehler werfen', () => {
  const ordner = tempOrdner();

  fs.writeFileSync(path.join(ordner, 'netzplan.md'), `# Netzplan – Testfixture

## Tabelle 1: H1

| Pin              | N1 | N2 | N3 | N4 |
| ---------------- | :---: | :---: | :---: | :---: |
| **Quelle**       | H1 | H1 | H1 | H1 |
| **Farbe**        | schwarz | blau | schwarz | blau |
| **Querschnitt (mm²)** | 2.5 | 2.5 | 2.5 | 2.5 |
| **Kabeltyp**     | NYM-J | NYM-J | NYM-J | NYM-J |
| Hauptschalter.i1 | L1 |    |    |    |
| Hauptschalter.i2 |    | N  |    |    |
| Hauptschalter.o1 |    |    | L1 |    |
| Hauptschalter.o2 |    |    |    | N  |
| RCD1.i1          |    |    | L1 |    |
| RCD1.i2          |    |    |    | N  |

## Tabelle 2: H2

| Pin      | N3 | N4 | N5 |
| -------- | :---: | :---: | :---: |
| **Quelle** | H1 | H1 | H2 |
| **Farbe**  | schwarz | blau | schwarz |
| **Querschnitt (mm²)** | 2.5 | 2.5 | 2.5 |
| **Kabeltyp** | NYM-J | NYM-J | NYM-J |
| LS1.i1   |    |    | L1 |
| LS1.o1   |    |    |    |
`);

  fs.writeFileSync(path.join(ordner, 'bauteile.md'), `# Bauteile – Testfixture

## Bauteile

| Bauteil | Gruppe | Typ/Charakteristik | Fehlerstrom | Nennstrom | Max. Querschnitt | Pole | Selektiv | Abklemmen | Anzahl LS | tA | IA | UB |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| **Einheit** |  |  | mA | A | mm² |  |  |  |  | ms | mA | V |
| Hauptschalter | – | – | – | 25 | 16 | 2 | – | – | – | – | – | – |
| RCD1 | G1 | A | 30 | 40 | 16 | 2 | nein | nein | 2 | 20 | 16 | 0.9 |
| LS1  | G1 | B | – | 16 | 16 | 1 | – | – | – | – | – | – |

## Stromkreise

| Stromkreis | Ziel | Endstelle |
|---|---|---|
| SK1 | Testkreis | Steckdose |

## Anlage (Kopfdaten)

| Feld | Wert | Einheit |
|---|---|---|
| Name | Testfixture | – |
| Beschreibung | – | – |
| Netzform | TN-S | – |
| Spannung Einspeisung | 400 | V |
| Spannung Stromkreise | 230 | V |
`);

  let geworfen = false;
  try {
    generiereAnlage(ordner);
  } catch (err) {
    geworfen = true;
    if (!err.message.includes('über mehrere Hutschienen verteilt')) {
      throw new Error(`Fehler geworfen, aber falsche Meldung: "${err.message}"`);
    }
  }
  if (!geworfen) throw new Error('Generator hat KEINEN Fehler geworfen, obwohl RCD1 (H1) und LS1 (H2) auf verschiedenen Hutschienen sitzen');

  fs.rmSync(ordner, { recursive: true });
});

// Gegentest: dieselbe Fixture, aber RCD1 und LS1 beide in H2 - das ist gültig
// und darf NICHT als Fehler geworfen werden (sonst würde der obige Test nur
// zeigen, dass der Generator immer wirft, egal was drinsteht).
pruefe('Gruppe komplett auf einer Hutschiene -> darf NICHT werfen', () => {
  const ordner = tempOrdner();

  fs.writeFileSync(path.join(ordner, 'netzplan.md'), `# Netzplan – Testfixture

## Tabelle 1: H1

| Pin              | N1 | N2 | N3 | N4 |
| ---------------- | :---: | :---: | :---: | :---: |
| **Quelle**       | H1 | H1 | H1 | H1 |
| **Farbe**        | schwarz | blau | schwarz | blau |
| **Querschnitt (mm²)** | 2.5 | 2.5 | 2.5 | 2.5 |
| **Kabeltyp**     | NYM-J | NYM-J | NYM-J | NYM-J |
| Hauptschalter.i1 | L1 |    |    |    |
| Hauptschalter.i2 |    | N  |    |    |
| Hauptschalter.o1 |    |    | L1 |    |
| Hauptschalter.o2 |    |    |    | N  |

## Tabelle 2: H2

| Pin      | N3 | N4 | N5 |
| -------- | :---: | :---: | :---: |
| **Quelle** | H1 | H1 | H2 |
| **Farbe**  | schwarz | blau | schwarz |
| **Querschnitt (mm²)** | 2.5 | 2.5 | 2.5 |
| **Kabeltyp** | NYM-J | NYM-J | NYM-J |
| RCD1.i1  | L1 |    |    |
| RCD1.i2  |    | N  |    |
| LS1.i1   |    |    | L1 |
| LS1.o1   |    |    |    |
`);

  fs.writeFileSync(path.join(ordner, 'bauteile.md'), `# Bauteile – Testfixture

## Bauteile

| Bauteil | Gruppe | Typ/Charakteristik | Fehlerstrom | Nennstrom | Max. Querschnitt | Pole | Selektiv | Abklemmen | Anzahl LS | tA | IA | UB |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| **Einheit** |  |  | mA | A | mm² |  |  |  |  | ms | mA | V |
| Hauptschalter | – | – | – | 25 | 16 | 2 | – | – | – | – | – | – |
| RCD1 | G1 | A | 30 | 40 | 16 | 2 | nein | nein | 2 | 20 | 16 | 0.9 |
| LS1  | G1 | B | – | 16 | 16 | 1 | – | – | – | – | – | – |

## Stromkreise

| Stromkreis | Ziel | Endstelle |
|---|---|---|
| SK1 | Testkreis | Steckdose |

## Anlage (Kopfdaten)

| Feld | Wert | Einheit |
|---|---|---|
| Name | Testfixture | – |
| Beschreibung | – | – |
| Netzform | TN-S | – |
| Spannung Einspeisung | 400 | V |
| Spannung Stromkreise | 230 | V |
`);

  const anlage = generiereAnlage(ordner); // wirft, wenn was kaputt ist - Test faengt das via pruefe() ab
  // sim-ckl: LS1 sitzt hinter RCD1, der RCD-Test folgt daraus (messungen.rcd).
  const sk = anlage.hutschienen.flatMap((h) => h.gruppen).flatMap((g) => g.stromkreise)[0];
  if (sk.messungen.rcd !== true) throw new Error(`messungen.rcd: ${JSON.stringify(sk.messungen)}`);

  fs.rmSync(ordner, { recursive: true });
});

function gleich(tatsaechlich, erwartet, meldung) {
  const t = JSON.stringify(tatsaechlich);
  const e = JSON.stringify(erwartet);
  if (t !== e) throw new Error(`${meldung}: erwartet ${e}, bekommen ${t}`);
}

// --- Verbindungsgraph (generiereGraph/findePfad) gegen testcase_01 ---
// Nutzt den echten, eingecheckten Netzplan (nicht eine Temp-Fixture) - die
// erwarteten Netz-IDs unten sind direkt aus tests/visuell/testcase_01/netzplan.md
// abgelesen. Deckt L1 (Kette über Leistungsschalter -> RCD1 -> LS1/LS2 ->
// Reihenklemme -> Endstelle) und N ab; deckt außerdem den Verzweigungsfall ab
// (RCD1.o1 speist LS1 UND LS2 vom selben physischen Pin aus, siehe
// netzplan.md-Annahme 2).

const TESTCASE_01 = path.join(__dirname, 'testcase_01');
const TESTCASE_02 = path.join(__dirname, 'testcase_02');
const TESTCASE_03 = path.join(__dirname, 'testcase_03');
const TESTCASE_04 = path.join(__dirname, 'testcase_04');
const TESTCASE_05 = path.join(__dirname, 'testcase_05');
const TESTCASE_06 = path.join(__dirname, 'testcase_06');

pruefe('Graph: L1-Pfad Einspeisung -> Endstelle SK1 folgt der erwarteten Kette', () => {
  const graph = generiereGraph(TESTCASE_01);
  const pfad = findePfad(graph, 'L1', 'N1', 'N13');
  gleich(pfad, ['N1', 'N4', 'N6', 'N11', 'N13'], 'L1-Pfad SK1');
});

pruefe('Graph: L1-Pfad Einspeisung -> Endstelle SK2 nutzt die RCD1.o1-Verzweigung nach N7', () => {
  const graph = generiereGraph(TESTCASE_01);
  const pfad = findePfad(graph, 'L1', 'N1', 'N16');
  gleich(pfad, ['N1', 'N4', 'N7', 'N12', 'N16'], 'L1-Pfad SK2');
});

pruefe('Graph: N-Pfad Einspeisung -> Endstelle SK1 folgt der erwarteten Kette', () => {
  const graph = generiereGraph(TESTCASE_01);
  const pfad = findePfad(graph, 'N', 'N2', 'N14');
  gleich(pfad, ['N2', 'N5', 'N8', 'N14'], 'N-Pfad SK1');
});

pruefe('Graph: kein Pfad zwischen Netzen unterschiedlicher Funktion (L1 vs. N)', () => {
  const graph = generiereGraph(TESTCASE_01);
  const pfad = findePfad(graph, 'L1', 'N1', 'N2');
  if (pfad !== null) throw new Error(`erwarte keinen Pfad (N2 ist ein N-Netz, kein L1-Netz), bekommen: ${JSON.stringify(pfad)}`);
});

pruefe('Graph: L1-Knotenliste enthält alle L1-Netze von testcase_01', () => {
  const graph = generiereGraph(TESTCASE_01);
  const erwartet = ['N1', 'N4', 'N6', 'N7', 'N11', 'N12', 'N13', 'N16'];
  const tatsaechlich = [...graph.L1.knoten].sort();
  gleich(tatsaechlich, [...erwartet].sort(), 'L1-Knotenliste');
});

// Fehlertabelle (siehe KONZEPT.md "Pfadverfolgung und Fehlersimulation"): eine
// optionale ## Fehlertabelle-Sektion in netzplan.md weist einzelnen Netzen
// einen Fehler-Widerstand zu - testcase_01 trägt auf dem L1-Pfad zur SK1
// (N1->N4->N6->N11->N13) Beispielwerte auf N6/N11/N13 (0,1+0,2+0,3Ω).
pruefe('Graph: Fehlertabelle wird geparst und berechneWiderstand() summiert sie über den Pfad', () => {
  const graph = generiereGraph(TESTCASE_01);
  gleich(graph.fehlertabelle, { N6: 0.1, N11: 0.2, N13: 0.3 }, 'geparste Fehlertabelle');

  const pfad = findePfad(graph, 'L1', 'N1', 'N13');
  const widerstand = berechneWiderstand(graph, pfad);
  if (Math.abs(widerstand - 0.6) > 1e-9) {
    throw new Error(`erwarte 0.6Ω (0,1+0,2+0,3), bekommen: ${widerstand}`);
  }
});

// Die Fehlertabelle steht hinter der letzten Tabelle (sim-3p2): ihre Zeilen
// (Kopf "Netz", Trennstriche, Netz-IDs) dürfen dort keine Pins werden.
pruefe('Netzplan: Fehlertabelle liefert keine Pins, in allen Testcases und Demos', () => {
  const demos = path.resolve(__dirname, '..', '..', 'demos');
  const ordner = [__dirname, demos].flatMap((basis) => fs.readdirSync(basis).map((name) => path.join(basis, name)))
    .filter((o) => fs.existsSync(path.join(o, 'netzplan.md')));
  const mitFehlertabelle = ordner.filter((o) => /^## Fehlertabelle/m.test(fs.readFileSync(path.join(o, 'netzplan.md'), 'utf8')));
  if (mitFehlertabelle.length === 0) throw new Error('keine Anlage mit Fehlertabelle gefunden');
  const istPseudo = (name) => name === 'Netz' || /^[-:]+$/.test(name) || /^N\d+$/.test(name);
  for (const o of ordner) {
    const { netze, bauteilTabelle } = parseNetzplan(o);
    const namen = [...Object.values(netze).flatMap((n) => n.pins.map((p) => p.pin)), ...Object.keys(bauteilTabelle)];
    gleich(namen.filter(istPseudo), [], path.basename(o));
  }
});

pruefe('Graph: berechneWiderstand() zählt Netze ohne Fehlertabellen-Eintrag als 0Ω', () => {
  const graph = generiereGraph(TESTCASE_01);
  // N1/N4 haben keinen Fehlertabellen-Eintrag - ein Pfad nur über diese beiden
  // muss exakt 0Ω ergeben.
  const widerstand = berechneWiderstand(graph, ['N1', 'N4']);
  gleich(widerstand, 0, 'Widerstand ohne Fehlertabellen-Einträge');
});

// testcase_03: RCD1 (Hutschiene H3) und RCD2 (H2) teilen sich dasselbe
// Einspeise-Netz N6 (siehe netzplan.md-Annahme 1) - ein Pfad zwischen einer
// Reihenklemme auf der RCD1-Seite und einer auf der RCD2-Seite muss
// Fehler-Widerstände aus BEIDEN Zweigen aufsummieren, über die
// Hutschienengrenze hinweg.
pruefe('Graph: testcase_03 summiert Fehlerwiderstände über die Hutschienengrenze (RCD1+RCD2)', () => {
  const graph = generiereGraph(TESTCASE_03);
  const pfad = findePfad(graph, 'L1', 'N25', 'N33');
  gleich(pfad, ['N25', 'N23', 'N20', 'N6', 'N10', 'N16', 'N33'], 'Pfad über N6 (gemeinsames Einspeise-Netz)');

  const widerstand = berechneWiderstand(graph, pfad);
  if (Math.abs(widerstand - 0.75) > 1e-9) {
    throw new Error(`erwarte 0.75Ω (0,15+0,1 [RCD1] + 0,5 [RCD2]), bekommen: ${widerstand}`);
  }
});

// testcase_02: erster Fehlertabellen-Eintrag auf einem N- statt L1-Netz
// (N10 = RCD1.o2) - Pfad Hauptschalter.i2 (N2) bis Reihenklemme_N_SK1 (N19)
// muss dessen Fehlerwiderstand im N-Teilgraphen aufsummieren.
pruefe('Graph: testcase_02 summiert einen Fehlerwiderstand auf dem N-Pfad', () => {
  const graph = generiereGraph(TESTCASE_02);
  const pfad = findePfad(graph, 'N', 'N2', 'N19');
  gleich(pfad, ['N2', 'N5', 'N7', 'N10', 'N19'], 'N-Pfad Hauptschalter.i2 -> Reihenklemme_N_SK1');

  const widerstand = berechneWiderstand(graph, pfad);
  if (Math.abs(widerstand - 0.3) > 1e-9) {
    throw new Error(`erwarte 0.3Ω (N10), bekommen: ${widerstand}`);
  }
});

// testcase_04: Fehlertabelle auf allen drei Phasen (L1/L2/L3) der
// RCD1-Gruppe, mit durchgängig unterschiedlicher zweiter Nachkommastelle
// (siehe netzplan.md) - deckt ab, dass berechneWiderstand() nicht nur auf L1
// funktioniert, sondern gleichermaßen auf L2/L3.
pruefe('Graph: testcase_04 summiert die Fehlertabelle auf L1/L2/L3', () => {
  const graph = generiereGraph(TESTCASE_04);
  const faelle = [
    ['L1', 'N9', 'N24', 0.40],
    ['L2', 'N10', 'N25', 0.53],
    ['L3', 'N11', 'N26', 0.49]
  ];
  for (const [funktion, von, nach, erwartet] of faelle) {
    const pfad = findePfad(graph, funktion, von, nach);
    const widerstand = berechneWiderstand(graph, pfad);
    if (Math.abs(widerstand - erwartet) > 1e-9) {
      throw new Error(`${funktion} ${von}->${nach}: erwarte ${erwartet}Ω, bekommen: ${widerstand}`);
    }
  }
});

// anlage.json (Anzeigeseite) muss dieselbe Verzweigung wie der Graph
// abbilden: RCD1.o1 speist LS1 (N6) UND LS2 (N7) vom selben physischen Pin -
// baueLeitung() nutzte dafür ursprünglich findeNetz() (nur erster Treffer),
// wodurch N7 in anlage.json komplett verschwand (LS2 wirkte im Schaltkasten
// unverbunden, siehe ARCHITEKTUR.md "Verzweigende Adern in anlage.json").
pruefe('anlage.json: RCD1-Ausgang trägt die zweite L1-Ader (N7) als ader.weitere', () => {
  const anlage = generiereAnlage(TESTCASE_01);
  const rcdAusgang = anlage.hutschienen[0].gruppen[0].rcd.ausgang.leitung.adern;
  const l1Ader = rcdAusgang.find((a) => a.funktion === 'L1');
  if (!l1Ader) throw new Error('keine L1-Ader am RCD-Ausgang gefunden');
  gleich(l1Ader.netz, 'N6', 'RCD-Ausgang L1 Haupt-Ader');
  if (!l1Ader.weitere || l1Ader.weitere.length !== 1) {
    throw new Error(`erwarte genau eine weitere Ader (N7), bekommen: ${JSON.stringify(l1Ader.weitere)}`);
  }
  gleich(l1Ader.weitere[0].netz, 'N7', 'RCD-Ausgang L1 weitere Ader');
});

// istSpannungFuehrend() (RISO-Spannungsprüfung, siehe KONZEPT.md "Berechnung
// der Messwerte"): prüft nicht nur den Hauptschalter, sondern JEDEN Schalter
// im Pfad zur Einspeisung - ein offenes RCD macht seine eigenen Ausgänge
// "tot", auch wenn der Leistungsschalter davor noch geschlossen ist.
pruefe('Graph: istSpannungFuehrend() prüft den kompletten Pfad zur Einspeisung, nicht nur den Hauptschalter', () => {
  const graph = generiereGraph(TESTCASE_01);
  gleich(graph.einspeisung, { L1: 'N1', L2: null, L3: null, N: 'N2' }, 'Einspeisungs-Netze');

  if (!istSpannungFuehrend(graph, 'L1', 'N6')) {
    throw new Error('N6 (RCD1.o1) sollte bei geschlossenen Schaltern spannungsführend sein');
  }
  // Nur RCD1 öffnen, Leistungsschalter bleibt zu.
  for (const kante of graph.L1.kanten) if (kante.bauteil === 'RCD1') kante.geschlossen = false;
  if (istSpannungFuehrend(graph, 'L1', 'N6')) {
    throw new Error('N6 sollte "tot" sein, sobald RCD1 offen ist - unabhängig vom Leistungsschalter');
  }
  if (!istSpannungFuehrend(graph, 'L1', 'N4')) {
    throw new Error('N4 (vor RCD1, hinter dem Leistungsschalter) sollte weiterhin spannungsführend sein');
  }
});

// --- 3-poliger LS (testcase_05, siehe KONZEPT.md "3-poliger LS") - EINE
// Komponente (LS1, Pole=3) statt drei einpoliger LS, für einen einzigen
// dreiphasigen Stromkreis. Verdrahtung/Fehlertabelle bewusst identisch zu
// testcase_04 gehalten (dieselben Netz-IDs), damit sich die Messwerte pro
// Phase 1:1 vergleichen lassen. ---

pruefe('Graph: testcase_05 - der 3-polige LS1 hat drei separate Kanten (L1/L2/L3), keine in N', () => {
  const graph = generiereGraph(TESTCASE_05);
  const kanteL1 = graph.L1.kanten.find((k) => k.bauteil === 'LS1');
  const kanteL2 = graph.L2.kanten.find((k) => k.bauteil === 'LS1');
  const kanteL3 = graph.L3.kanten.find((k) => k.bauteil === 'LS1');
  const kanteN = graph.N.kanten.find((k) => k.bauteil === 'LS1');
  gleich(kanteL1, { von: 'N20', nach: 'N24', bauteil: 'LS1', geschlossen: true }, 'LS1 L1-Kante');
  gleich(kanteL2, { von: 'N21', nach: 'N25', bauteil: 'LS1', geschlossen: true }, 'LS1 L2-Kante');
  gleich(kanteL3, { von: 'N22', nach: 'N26', bauteil: 'LS1', geschlossen: true }, 'LS1 L3-Kante');
  if (kanteN) throw new Error(`LS1 sollte keine Kante im N-Teilgraphen haben, gefunden: ${JSON.stringify(kanteN)}`);
});

pruefe('Graph: testcase_05 - Fehlertabellen-Summe pro Phase über den 3-poligen LS1 stimmt mit testcase_04s drei einpoligen LS überein', () => {
  const graph = generiereGraph(TESTCASE_05);
  // Dieselben Netz-IDs/Fehlertabellen-Werte wie testcase_04 (dort auf
  // LS1/LS2/LS3 verteilt, hier alle auf demselben, 3-poligen LS1).
  const faelle = [
    ['L1', 'N9', 'N24', 0.40],
    ['L2', 'N10', 'N25', 0.53],
    ['L3', 'N11', 'N26', 0.49]
  ];
  for (const [funktion, von, nach, erwartet] of faelle) {
    const pfad = findePfad(graph, funktion, von, nach);
    const widerstand = berechneWiderstand(graph, pfad);
    if (Math.abs(widerstand - erwartet) > 1e-9) {
      throw new Error(`${funktion} ${von}->${nach}: erwarte ${erwartet}Ω, bekommen: ${widerstand}`);
    }
  }
});

pruefe('anlage.json: testcase_05 - EIN Stromkreis mit drei Phasen, ls.polig=3, drei Reihenklemmen-Eingangs-Adern', () => {
  const anlage = generiereAnlage(TESTCASE_05);
  const stromkreise = anlage.hutschienen[0].gruppen[0].stromkreise;
  if (stromkreise.length !== 1) throw new Error(`erwarte genau einen Stromkreis, gefunden ${stromkreise.length}`);
  const sk = stromkreise[0];
  gleich(sk.phasen, ['L1', 'L2', 'L3'], 'SK1 phasen');
  gleich(sk.ls.polig, 3, 'LS1 polig');
  gleich(sk.ls.te, 3, 'LS1 TE-Breite');
  if (!Array.isArray(sk.reihenklemmen_eingang.l) || sk.reihenklemmen_eingang.l.length !== 3) {
    throw new Error(`erwarte reihenklemmen_eingang.l als 3-elementiges Array, gefunden: ${JSON.stringify(sk.reihenklemmen_eingang.l)}`);
  }
  gleich(sk.reihenklemmen_eingang.l.map((a) => a.funktion), ['L1', 'L2', 'L3'], 'Reihenklemmen-Eingang Funktionen');
  // Endstelle trägt fünf Adern (L1/L2/L3/N/PE) statt der sonst üblichen drei.
  gleich(sk.leitung.adern.map((a) => a.funktion), ['L1', 'L2', 'L3', 'N', 'PE'], 'Endstelle-Adern');
});

// --- "LS mit AFDD"-Kombigerät (testcase_05 Gruppe G2, siehe KONZEPT.md
// "AFDD") - baulich wie ein 2-poliger RCD (eigene TE-Breite/Schalter-Bauform
// in view/schaltkasten.js), elektrisch aber ein normaler 2-poliger LS (L+N
// geschaltet). Anders als ein normaler mehrpoliger LS (testcase_05s LS1: 3
// Pole = 3 L-Phasen) zählt hier nur EIN Pol als L-Phase, der zweite ist der
// N-Durchgang - `sk.phasen` muss also weiterhin ein 1-elementiges Array
// bleiben (Annahme 14 in netzplan.md). ---

pruefe('anlage.json: testcase_05 - LS2/LS3 (Gruppe G2) sind 2-polige AFDD-Kombigeräte, sk.phasen bleibt 1-elementig', () => {
  const anlage = generiereAnlage(TESTCASE_05);
  const gruppe2 = anlage.hutschienen[0].gruppen[1];
  gleich(gruppe2.id, 'G2', 'zweite Gruppe ist G2');
  gleich(gruppe2.rcd.polig, 2, 'RCD2 ist 2-polig');
  gleich(gruppe2.stromkreise.length, 2, 'Gruppe G2 hat zwei Stromkreise (SK2/SK3)');

  const [sk2, sk3] = gruppe2.stromkreise;
  gleich(sk2.phasen, ['L1'], 'SK2 phasen bleibt 1-elementig trotz 2-poligem LS');
  gleich(sk2.ls.polig, 2, 'LS2 polig');
  gleich(sk2.ls.te, 2, 'LS2 TE-Breite');
  if (sk2.ls.afdd !== true) throw new Error(`erwarte sk2.ls.afdd === true, gefunden: ${sk2.ls.afdd}`);
  gleich(sk2.ls.eingang.leitung.adern.map((a) => a.funktion), ['L1', 'N'], 'LS2 Eingangsadern (L+N)');
  gleich(sk2.ls.ausgang.leitung.adern.map((a) => a.funktion), ['L1', 'N'], 'LS2 Ausgangsadern (L+N)');
  gleich(sk2.leitung.adern.map((a) => a.funktion), ['L1', 'N', 'PE'], 'SK2 Endstelle-Adern (normal einphasig)');

  if (sk3.ls.afdd !== true) throw new Error(`erwarte sk3.ls.afdd === true, gefunden: ${sk3.ls.afdd}`);
  gleich(sk3.phasen, ['L1'], 'SK3 phasen bleibt 1-elementig');
});

pruefe('anlage.json: testcase_05 - LS1 (Gruppe G1, normaler 3-poliger LS) hat afdd === false', () => {
  const anlage = generiereAnlage(TESTCASE_05);
  const sk1 = anlage.hutschienen[0].gruppen[0].stromkreise[0];
  if (sk1.ls.afdd !== false) throw new Error(`erwarte sk1.ls.afdd === false, gefunden: ${sk1.ls.afdd}`);
});

// Regressionstest für einen User-gemeldeten Bug (2026-07-24): RCD1 (4-polig,
// Gruppe G1) bekam nur EINE Eingangs-/Ausgangsader (L1) statt vier
// (L1/L2/L3/N) - `vorkommendePhasen` prüfte nur `sk.phasen[0]`, verpasste
// dadurch L2/L3 bei Gruppe G1s einzigem Stromkreis (3-poliger LS1 mit
// `phasen: ['L1','L2','L3']`, alle drei stecken in EINEM `sk.phasen`-Array,
// nicht in drei separaten Stromkreisen wie bei testcase_04). Sichtbare
// Auswirkung: `geraet()` in schaltkasten.js zeichnete RCD1s rechte drei
// Schrauben-Spalten (L2/L3/N) ohne zugehörige Ader - `schraube()` hängt ohne
// `ader` keinen Klick-Handler an, die Schrauben waren also nicht anklickbar
// (keine Messspitze setzbar). Fix: `vorkommendePhasen` prüft jetzt
// `sk.phasen.includes(p)` statt `sk.phasen[0] === p`.
pruefe('anlage.json: testcase_05 - RCD1 (Gruppe G1, 4-polig) bekommt alle vier Eingangs-/Ausgangsadern (L1/L2/L3/N), nicht nur L1', () => {
  const anlage = generiereAnlage(TESTCASE_05);
  const rcd1 = anlage.hutschienen[0].gruppen[0].rcd;
  gleich(rcd1.name, 'RCD1', 'erste Gruppe hat RCD1');
  gleich(rcd1.polig, 4, 'RCD1 ist 4-polig');
  gleich(rcd1.eingang.leitung.adern.map((a) => a.funktion), ['L1', 'L2', 'L3', 'N'], 'RCD1 Eingangsadern');
  gleich(rcd1.ausgang.leitung.adern.map((a) => a.funktion), ['L1', 'L2', 'L3', 'N'], 'RCD1 Ausgangsadern');
});

pruefe('Graph: testcase_05 - RCD2 speist LS2 UND LS3 über je zwei separate Ausgangskanten, sowohl auf L1 als auch auf N', () => {
  const graph = generiereGraph(TESTCASE_05);
  gleich(graph.L1.kanten.filter((k) => k.bauteil === 'RCD2').length, 2, 'RCD2 hat zwei L1-Ausgangskanten (zu LS2 und LS3)');
  gleich(graph.N.kanten.filter((k) => k.bauteil === 'RCD2').length, 2, 'RCD2 hat zwei N-Ausgangskanten (zu LS2 und LS3) - anders als ein normaler LS, der N nicht schaltet (siehe testcase_06)');
  const kanteLs2L = graph.L1.kanten.find((k) => k.bauteil === 'LS2');
  const kanteLs2N = graph.N.kanten.find((k) => k.bauteil === 'LS2');
  if (!kanteLs2L || !kanteLs2N) throw new Error('erwarte je eine L1- und eine N-Kante für LS2 (AFDD-Kombigerät schaltet beide Pole)');
});

pruefe('Graph: testcase_05 - Fehlertabellen-Summe über RCD2->LS2/LS3 (Gruppe G2)', () => {
  const graph = generiereGraph(TESTCASE_05);
  const faelle = [
    ['L1', 'N9', 'N64', 0.53], // N60 (0,22) + N64 (0,31)
    ['L1', 'N9', 'N66', 0.43]  // N61 (0,18) + N66 (0,25)
  ];
  for (const [funktion, von, nach, erwartet] of faelle) {
    const pfad = findePfad(graph, funktion, von, nach);
    const widerstand = berechneWiderstand(graph, pfad);
    if (Math.abs(widerstand - erwartet) > 1e-9) {
      throw new Error(`${funktion} ${von}->${nach}: erwarte ${erwartet}Ω, bekommen: ${widerstand}`);
    }
  }
});

pruefe('anlage.json: testcase_01/02/03/04 - reihenklemmen_eingang.l ist weiterhin ein 1-elementiges Array (Rückwärtskompatibilität)', () => {
  for (const testcase of [TESTCASE_01, TESTCASE_02, TESTCASE_03, TESTCASE_04]) {
    const anlage = generiereAnlage(testcase);
    for (const hutschiene of anlage.hutschienen) {
      for (const gruppe of hutschiene.gruppen) {
        for (const sk of gruppe.stromkreise) {
          if (!Array.isArray(sk.reihenklemmen_eingang.l) || sk.reihenklemmen_eingang.l.length !== 1) {
            throw new Error(`${testcase} ${sk.bezeichnung}: erwarte reihenklemmen_eingang.l als 1-elementiges Array, gefunden: ${JSON.stringify(sk.reihenklemmen_eingang.l)}`);
          }
        }
      }
    }
  }
});

// --- 3-poliger LS OHNE RCD (testcase_06) - eine Gruppe kann komplett ohne
// RCD-Mitglied sein (z.B. LS direkt hinter der Hauptsicherung). Regressionstest
// für einen Bug, bei dem `generate_anlage.js` ungeprüft auf `rcd.name` (etc.)
// zugriff, obwohl `rcd` bei einer Gruppe ohne RCD-Bauteil `undefined` ist -
// warf vorher einen TypeError. ---

pruefe('anlage.json: testcase_06 - Gruppe ohne RCD-Mitglied wird als gruppe.rcd = null generiert (kein Absturz)', () => {
  const anlage = generiereAnlage(TESTCASE_06);
  const gruppe = anlage.hutschienen[0].gruppen[0];
  if (gruppe.rcd !== null) throw new Error(`erwarte gruppe.rcd === null, gefunden: ${JSON.stringify(gruppe.rcd)}`);
  const sk = gruppe.stromkreise[0];
  gleich(sk.phasen, ['L1', 'L2', 'L3'], 'SK1 phasen');
  gleich(sk.ls.polig, 3, 'LS1 polig');
});

pruefe('Graph: testcase_06 - LS1 hängt direkt am Hauptschalter, keine RCD-Kante dazwischen (Gruppe G1)', () => {
  const graph = generiereGraph(TESTCASE_06);
  const kanteHauptschalter = graph.L1.kanten.find((k) => k.bauteil === 'Hauptschalter');
  const kanteLs1 = graph.L1.kanten.find((k) => k.bauteil === 'LS1');
  gleich(kanteHauptschalter.nach, kanteLs1.von, 'Hauptschalter-Ausgang == LS1-Eingang (direkt verbunden, keine Zwischenstufe)');
});

// Gruppe G2 (RCD2 2-polig + LS2/LS3) sitzt auf derselben Hutschiene wie G1,
// zapft aber denselben Hauptschalter-Ausgang (N9) an wie LS1 - RCD2 muss
// trotzdem als eigene, korrekte Kante existieren.
pruefe('Graph: testcase_06 - Gruppe G2 (RCD2 2-polig + LS2/LS3) verzweigt korrekt vom selben Hauptschalter-Ausgang wie LS1', () => {
  const graph = generiereGraph(TESTCASE_06);
  const kanteHauptschalter = graph.L1.kanten.find((k) => k.bauteil === 'Hauptschalter');
  const kanteRcd2Ls2 = graph.L1.kanten.find((k) => k.bauteil === 'RCD2' && k.von === kanteHauptschalter.nach);
  const kanteLs2 = graph.L1.kanten.find((k) => k.bauteil === 'LS2');
  const kanteLs3 = graph.L1.kanten.find((k) => k.bauteil === 'LS3');
  if (!kanteRcd2Ls2) throw new Error('erwarte eine RCD2-Kante ab demselben Netz wie der Hauptschalter-Ausgang');
  gleich(graph.L1.kanten.filter((k) => k.bauteil === 'RCD2').length, 2, 'RCD2 hat zwei Ausgangskanten (zu LS2 und LS3)');
  if (!kanteLs2 || !kanteLs3) throw new Error('erwarte je eine Kante für LS2 und LS3');
});

pruefe('Graph: testcase_06 - Fehlertabellen-Summe pro Phase über LS1 (ohne RCD-Anteil)', () => {
  const graph = generiereGraph(TESTCASE_06);
  const faelle = [
    ['L1', 'N9', 'N23', 0.20],
    ['L2', 'N10', 'N24', 0.28],
    ['L3', 'N11', 'N25', 0.15]
  ];
  for (const [funktion, von, nach, erwartet] of faelle) {
    const pfad = findePfad(graph, funktion, von, nach);
    const widerstand = berechneWiderstand(graph, pfad);
    if (Math.abs(widerstand - erwartet) > 1e-9) {
      throw new Error(`${funktion} ${von}->${nach}: erwarte ${erwartet}Ω, bekommen: ${widerstand}`);
    }
  }
});

// --- parseSteckdosenPlatzierung (über parseBauteile) gegen die "Steckdosen
// (Platzierung)"-Tabelle in bauteile.md aller vier Testcases - View-Objekt
// selbst noch nicht umgesetzt, siehe KONZEPT.md "Nächste Schritte". ---

pruefe('Steckdosen-Platzierung: testcase_01 (2x2, eine Lücke)', () => {
  const { steckdosenPlatzierung } = parseBauteile(TESTCASE_01);
  gleich(steckdosenPlatzierung, [
    { row: 0, col: 0, sk: 'SK1', rotation: 0 },
    { row: 0, col: 1, sk: 'SK2', rotation: 0 },
    { row: 1, col: 0, sk: 'SK1', rotation: 0 }
  ], 'testcase_01 Steckdosen-Platzierung');
});

pruefe('Steckdosen-Platzierung: testcase_02 (2x2, SK4 um 90° gedreht)', () => {
  const { steckdosenPlatzierung } = parseBauteile(TESTCASE_02);
  gleich(steckdosenPlatzierung, [
    { row: 0, col: 0, sk: 'SK1', rotation: 0 },
    { row: 0, col: 1, sk: 'SK2', rotation: 0 },
    { row: 1, col: 0, sk: 'SK3', rotation: 0 },
    { row: 1, col: 1, sk: 'SK4', rotation: 90 }
  ], 'testcase_02 Steckdosen-Platzierung');
});

pruefe('Steckdosen-Platzierung: testcase_03 (2x3, SK1/SK5 um 180° gedreht)', () => {
  const { steckdosenPlatzierung } = parseBauteile(TESTCASE_03);
  gleich(steckdosenPlatzierung, [
    { row: 0, col: 0, sk: 'SK1', rotation: 180 },
    { row: 0, col: 1, sk: 'SK2', rotation: 0 },
    { row: 1, col: 0, sk: 'SK3', rotation: 0 },
    { row: 1, col: 1, sk: 'SK4', rotation: 0 },
    { row: 2, col: 0, sk: 'SK5', rotation: 180 },
    { row: 2, col: 1, sk: 'SK6', rotation: 0 }
  ], 'testcase_03 Steckdosen-Platzierung');
});

pruefe('Steckdosen-Platzierung: testcase_04 (2x2, SK1 zweimal - einmal um 180° gedreht)', () => {
  const { steckdosenPlatzierung } = parseBauteile(TESTCASE_04);
  gleich(steckdosenPlatzierung, [
    { row: 0, col: 0, sk: 'SK1', rotation: 0 },
    { row: 0, col: 1, sk: 'SK1', rotation: 180 },
    { row: 1, col: 0, sk: 'SK2', rotation: 0 },
    { row: 1, col: 1, sk: 'SK3', rotation: 0 }
  ], 'testcase_04 Steckdosen-Platzierung');
});

// sim-8as (Review Codex): Vor und hinter einem RCBO sitzt kein weiteres
// Schutzorgan. Der Generator prüft das auch ohne das Demo-Werkzeug, an Kopien
// von testcase_11 (LS2 = 4-poliger RCBO, RCD1 + LS3 auf L2).
function testcase11Kopie(aendern) {
  const ordner = tempOrdner();
  for (const datei of ['netzplan.md', 'bauteile.md']) {
    const text = fs.readFileSync(path.join(__dirname, 'testcase_11', datei), 'utf8');
    fs.writeFileSync(path.join(ordner, datei), aendern[datei] ? aendern[datei](text) : text);
  }
  return ordner;
}

function erwarteFehler(ordner, teil) {
  let meldung = null;
  try { generiereAnlage(ordner); } catch (err) { meldung = err.message; }
  if (!meldung || !meldung.includes(teil)) throw new Error(`erwarte Fehler mit "${teil}", bekommen: ${meldung}`);
}

pruefe('RCBO-Eingang hinter einem RCD einer anderen Gruppe (LS2.i2 am Ausgang von RCD1) -> muss Fehler werfen', () => {
  // LS2.i2 und LS3.i1 tauschen ihre Netze: LS2.i2 hängt dann am L2-Ausgang von RCD1.
  const ordner = testcase11Kopie({
    'netzplan.md': (t) => t.replace('| LS2.i2 |', '| PLATZHALTER |').replace('| LS3.i1 |', '| LS2.i2 |').replace('| PLATZHALTER |', '| LS3.i1 |')
  });
  erwarteFehler(ordner, 'LS2: Eingang LS2.i2 hängt nicht direkt am Hauptschalter');
});

pruefe('Zwei RCBO in einer Gruppe (LS2 nach G1 verschoben) -> muss Fehler werfen', () => {
  const ordner = testcase11Kopie({ 'bauteile.md': (t) => t.replace('| LS2 | G2 |', '| LS2 | G1 |') });
  erwarteFehler(ordner, 'ein RCBO steht allein in seiner Gruppe');
});

pruefe('RCBO in einer Gruppe mit RCD (LS2 nach G3 verschoben) -> muss Fehler werfen', () => {
  const ordner = testcase11Kopie({ 'bauteile.md': (t) => t.replace('| LS2 | G2 |', '| LS2 | G3 |') });
  erwarteFehler(ordner, 'ein RCBO sitzt nur in einer Gruppe ohne RCD');
});

pruefe('LS hinter einem RCBO (LS3.i1 am Ausgang LS2.o2, Review Codex) -> muss Fehler werfen', () => {
  const ordner = testcase11Kopie({
    // LS3.i1 bekommt dieselbe Zeile wie LS2.o2 (dasselbe Netz N18, beide in Tabelle H2).
    'netzplan.md': (t) => t.replace(/^\| LS3\.i1 \|.*$/m, () => t.match(/^\| LS2\.o2 \|.*$/m)[0].replace('| LS2.o2 |', '| LS3.i1 |'))
  });
  erwarteFehler(ordner, 'LS2: hinter dem Ausgang LS2.o2 folgt LS3.i1, hinter einem RCBO sitzt kein weiterer LS oder RCD');
});

pruefe('LS hinter RCBO und Reihenklemme (LS3.i1 am Ausgang Reihenklemme_L2_SK2.o1, Drittreview Codex) -> muss Fehler werfen', () => {
  // LS3.i1 aus Tabelle H2 entfernen und in Tabelle H3 auf das Netz von Reihenklemme_L2_SK2.o1 legen.
  const ordner = testcase11Kopie({
    'netzplan.md': (t) => {
      const ohne = t.replace(/^\| LS3\.i1 \|.*\n/m, '');
      const rk = ohne.match(/^\| Reihenklemme_L2_SK2\.o1 \|.*$/m)[0];
      return ohne.replace(rk, `${rk}\n${rk.replace('| Reihenklemme_L2_SK2.o1 |', '| LS3.i1 |')}`);
    }
  });
  erwarteFehler(ordner, 'LS2: hinter dem Ausgang LS2.o2 folgt LS3.i1');
});

pruefe('testcase_11 unverändert wird ohne Fehler erzeugt', () => {
  generiereAnlage(testcase11Kopie({}));
});

// Hauptverteilung (sim-q8h.3, sim-q8h.7): testcase_14 mit SLS und den fünf
// HLAK. Die Anlage bekommt art hv, sls und je Klemme ein Netz für Eingang und
// Abgang. Der Graph hat die Einspeisung an den Sammelschienen vor den drei
// SLS-Polen (N und PE ungeschaltet) und verbindet über SLS und HLAK.
pruefe('HV testcase_14: HLAK mit Eingangs- und Abgangsnetz, Graph über die Klemme', () => {
  const ordner = path.join(__dirname, 'testcase_14');
  const anlage = generiereAnlage(ordner);
  if (anlage.art !== 'hv' || anlage.zaehlerschrank?.befestigung !== 'BKE') {
    throw new Error(`art/zaehlerschrank falsch: ${anlage.art}, ${JSON.stringify(anlage.zaehlerschrank)}`);
  }
  if (anlage.hauptsicherung) throw new Error('HV darf keine Hauptsicherung der UV haben');
  const netze = anlage.hlak.klemmen.map((k) => `${k.funktion}:${k.eingang.netz}>${k.abgang.netz}`).join(' ');
  if (netze !== 'L1:N1>N2 L2:N3>N4 L3:N5>N6 N:N7>N8 PE:N9>N10') throw new Error(`HLAK-Netze: ${netze}`);
  const adern = anlage.hlak.klemmen.flatMap((k) => [k.eingang, k.abgang].map((s) => s.leitung.adern.map((a) => `${a.netz}:${a.querschnitt_mm2}:${a.kabeltyp}`).join())).join(' ');
  if (adern !== 'N1:16:H07V-U N2:16:NYM-J N3:16:H07V-U N4:16:NYM-J N5:16:H07V-U N6:16:NYM-J N7:16:H07V-U N8:16:NYM-J N9:16:H07V-U N10:16:NYM-J') throw new Error(`HLAK-Adern: ${adern}`);
  const graph = generiereGraph(ordner);
  const einspeisung = JSON.stringify(graph.einspeisung);
  if (einspeisung !== '{"L1":"N11","L2":"N12","L3":"N13","N":"N7"}') throw new Error(`Einspeisung: ${einspeisung}`);
  if (JSON.stringify(anlage.sls) !== '{"name":"SLS","charakteristik":"E","nennstrom_a":35,"schaltvermoegen_ka":25}') throw new Error(`sls: ${JSON.stringify(anlage.sls)}`);
  const slsKanten = ['L1', 'L2', 'L3'].map((f) => graph[f].kanten.filter((k) => k.bauteil === `SLS_${f}`).length).join();
  if (slsKanten !== '1,1,1') throw new Error(`SLS-Kanten je Pol: ${slsKanten}`);
  if (graph.PE.einspeisung !== 'N9') throw new Error(`PE-Einspeisung: ${graph.PE.einspeisung}`);
  for (const [funktion, abgang] of [['L1', 'N2'], ['L2', 'N4'], ['L3', 'N6'], ['N', 'N8']]) {
    if (!istSpannungFuehrend(graph, funktion, abgang)) throw new Error(`${funktion}: Abgang ${abgang} ohne Verbindung zur Einspeisung`);
  }
});

// Hauptverteilung mit Stromkreis im AAR (sim-q8h.14): testcase_15. RCD, LS und
// Reihenklemmen entstehen wie in der UV (baueGeraeteHutschienen()), je
// HLAK-Seite eine Ader je Leitung in Schraubenreihenfolge (a3 zur UV, a4 im AAR).
pruefe('HV testcase_15: Hutschienen wie in der UV, HLAK-Abgang mit einer Ader je Leitung', () => {
  const ordner = path.join(__dirname, 'testcase_15');
  const anlage = generiereAnlage(ordner);
  const abgaenge = anlage.hlak.klemmen.map((k) => `${k.funktion}:${k.abgang.leitung.adern.map((a) => a.netz).join('+')}`).join(' ');
  if (abgaenge !== 'L1:N2+N14 L2:N4 L3:N6 N:N8+N15 PE:N10+N16') throw new Error(`HLAK-Abgänge: ${abgaenge}`);
  const schiene = anlage.hutschienen.map((h) => `${h.name}:${h.gruppen.map((g) => [g.rcd?.name, ...g.stromkreise.map((sk) => sk.ls.name)].join('+')).join()}`).join(' ');
  if (schiene !== 'H2:RCD1+LS1') throw new Error(`Hutschienen: ${schiene}`);
  const rcdEingang = anlage.hutschienen[0].gruppen[0].rcd.eingang.leitung.adern.map((a) => `${a.funktion}:${a.netz}:${a.querschnitt_mm2}`).join();
  if (rcdEingang !== 'L1:N14:10,N:N15:10') throw new Error(`RCD-Eingang: ${rcdEingang}`);
  if (anlage.hutschiene_reihenklemmen?.name !== 'H1') throw new Error(`Reihenklemmen-Hutschiene: ${JSON.stringify(anlage.hutschiene_reihenklemmen)}`);
  if (anlage.steckdosen_platzierung.length !== 1) throw new Error('eine Steckdose erwartet');
  const graph = generiereGraph(ordner);
  const dose = anlage.hutschienen[0].gruppen[0].stromkreise[0].leitung.adern;
  for (const f of ['L1', 'N']) {
    if (!istSpannungFuehrend(graph, f, dose.find((a) => a.funktion === f).netz)) throw new Error(`Steckdose ${f} ohne Verbindung zur Einspeisung`);
  }
});

process.exit(alleBestanden ? 0 : 1);
