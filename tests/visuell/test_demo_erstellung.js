// Tests für tools/demo_erstellung.js (Anforderung -> netzplan.md/bauteile.md -> anlage.json/graph.json).
// Läuft ohne Browser in Temp-Ordnern. Aufruf: node tests/visuell/test_demo_erstellung.js

const fs = require('fs');
const os = require('os');
const path = require('path');
const { parseAnforderung, pruefeAnforderung, erzeugeModell } = require('../../tools/demo_erstellung.js');
const { istSpannungFuehrend, findePfad, berechneWiderstand } = require('./generate_anlage.js');

const PROJEKT_ROOT = path.resolve(__dirname, '..', '..');
const VORLAGE = path.join(PROJEKT_ROOT, 'demos', 'anforderung_vorlage.md');
// Von Hand gebaute Anlage zur ausgefüllten Vorlage (früher demos/demo_01, sim-qlp).
const VORLAGE_ANLAGE = path.join(__dirname, 'referenz', 'vorlage_anlage.json');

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

function bedingung(wahr, meldung) {
  if (!wahr) throw new Error(meldung);
}

const ohneNetzIds = (obj) => JSON.stringify(obj, (k, v) => (k === 'netz' || k === 'pe_netz' ? undefined : v));

function tempOrdner() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'demo-erstellung-'));
}

// Baut einen Anforderungstext aus Daten, damit die Tests nicht von der Textform der Vorlage abhängen.
// `anlage` ergänzt Zeilen der Anlage-Tabelle (z.B. Vorimpedanz), `fehlerSpalte` ersetzt den
// Kopf der Stromkreis-Fehlerspalten (für die Meldung zur alten Spalte).
function baueAnforderung({ hsPole = 3, hsA = 35, gruppen, stromkreise, anlage = {}, fehlerSpalte = 'Fehler L (Ω) | Fehler N (Ω)' }) {
  // Spalte "PE-Klemme (ja/nein)" nur bei Bedarf (sim-kfb).
  const mitPeKlemme = gruppen.some((x) => 'peKlemme' in x);
  // Spalte "Hutschiene" ebenso nur bei Bedarf (sim-66k).
  const mitHutschiene = gruppen.some((x) => 'hutschiene' in x);
  const g = gruppen.map((x) => `| ${x.id} | ${x.rcdPole} | ${x.typ ?? 'A'} | ${x.fehlerstrom ?? 30} | ${x.nennstrom ?? 40} | ${x.selektiv ?? 'nein'} | ${x.abklemmen ?? 'nein'} | ${x.fehlerL ?? ''} | ${x.fehlerN ?? ''} |${mitPeKlemme ? ` ${x.peKlemme ?? ''} |` : ''}${mitHutschiene ? ` ${x.hutschiene ?? ''} |` : ''}`).join('\n');
  // Spalte "AFDD (ja/nein)" nur, wenn ein Stromkreis sie setzt (sie ist optional).
  const mitAfdd = stromkreise.some((x) => 'afdd' in x);
  // Spalte "Drehfeld (rechts/links)" ebenso nur bei Bedarf (sim-wme).
  const mitDrehfeld = stromkreise.some((x) => 'drehfeld' in x);
  // Spalte "Fehler PE (Ω)" ebenso nur bei Bedarf (sim-24c).
  const mitPe = stromkreise.some((x) => 'fehlerPE' in x);
  const s = stromkreise.map((x) => `| ${x.name} | ${x.gruppe} | Ziel ${x.name} | ${x.endstelle ?? 'Steckdose'} | ${x.dosen ?? 1} | ${x.lsPole ?? 1} | ${x.lsChar ?? 'B'} | ${x.lsA ?? 16} | ${x.phase ?? ''} | ${x.fehlerL ?? ''} | ${x.fehlerN ?? ''} |${mitAfdd ? ` ${x.afdd ?? ''} |` : ''}${mitDrehfeld ? ` ${x.drehfeld ?? ''} |` : ''}${mitPe ? ` ${x.fehlerPE ?? ''} |` : ''}`).join('\n');
  const zusatz = Object.entries(anlage).map(([feld, wert]) => `\n| ${feld} | ${wert} |`).join('');
  return `# Anforderung – test

## Anlage

| Feld | Wert |
| --- | --- |
| Name | Testanlage |
| Beschreibung | Test |
| Netzform | TN-S |
| Hauptschalter Pole | ${hsPole} |
| Hauptschalter (A) | ${hsA} |${zusatz}

## Gruppen

| Gruppe | RCD Pole | RCD Typ | Fehlerstrom (mA) | RCD Nennstrom (A) | Selektiv | Abklemmen | Fehler L (Ω) | Fehler N (Ω) |${mitPeKlemme ? ' PE-Klemme (ja/nein) |' : ''}${mitHutschiene ? ' Hutschiene |' : ''}
| --- | --- | --- | --- | --- | --- | --- | --- | --- |${mitPeKlemme ? ' --- |' : ''}${mitHutschiene ? ' --- |' : ''}
${g}

## Stromkreise

| Stromkreis | Gruppe | Ziel | Endstelle | Anzahl Dosen | LS Pole | LS Char. | LS (A) | Phase | ${fehlerSpalte} |${mitAfdd ? ' AFDD (ja/nein) |' : ''}${mitDrehfeld ? ' Drehfeld (rechts/links) |' : ''}${mitPe ? ' Fehler PE (Ω) |' : ''}
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |${mitAfdd ? ' --- |' : ''}${mitDrehfeld ? ' --- |' : ''}${mitPe ? ' --- |' : ''}
${s}
`;
}

function erzeuge(text) {
  const ergebnis = erzeugeModell(text, tempOrdner(), 'demo_test');
  bedingung(ergebnis.fehler.length === 0, `Anforderung abgelehnt: ${ergebnis.fehler.join('; ')}`);
  return ergebnis;
}

// Jede Ader L1/L2/L3/N jedes Stromkreises muss über geschlossene Schalter bis zur Einspeisung führen.
function pruefeErreichbarkeit({ anlage, graph }) {
  for (const gruppe of anlage.hutschienen.flatMap((h) => h.gruppen)) {
    for (const sk of gruppe.stromkreise) {
      for (const ader of sk.leitung.adern.filter((a) => a.funktion !== 'PE')) {
        bedingung(
          istSpannungFuehrend(graph, ader.funktion, ader.netz),
          `${sk.bezeichnung}: ${ader.funktion}-Ader (${ader.netz}) ist nicht mit der Einspeisung verbunden`
        );
      }
    }
  }
}

pruefe('Vorlage erzeugt dieselbe Anlage wie die von Hand gebaute Referenz (ohne Netz-IDs)', () => {
  const ergebnis = erzeuge(fs.readFileSync(VORLAGE, 'utf8'));
  const hand = JSON.parse(fs.readFileSync(VORLAGE_ANLAGE, 'utf8'));
  bedingung(ohneNetzIds(ergebnis.anlage) === ohneNetzIds(hand), 'anlage.json weicht von tests/visuell/referenz/vorlage_anlage.json ab');
  pruefeErreichbarkeit(ergebnis);
});

pruefe('Zweite Gruppe (4-poliger RCD Typ B, drei LS auf L1/L2/L3) neben der ersten: alle Adern erreichbar', () => {
  const ergebnis = erzeuge(baueAnforderung({
    gruppen: [
      { id: 'G1', rcdPole: 2 },
      { id: 'G2', rcdPole: 4, typ: 'B', nennstrom: 63, abklemmen: 'ja' }
    ],
    stromkreise: [
      { name: 'SK1', gruppe: 'G1', phase: 'L1' },
      { name: 'SK2', gruppe: 'G2', phase: 'L1' },
      { name: 'SK3', gruppe: 'G2', phase: 'L2' },
      { name: 'SK4', gruppe: 'G2', phase: 'L3' }
    ]
  }));
  const gruppen = ergebnis.anlage.hutschienen.flatMap((h) => h.gruppen);
  bedingung(gruppen.length === 2, `erwartet 2 Gruppen, ${gruppen.length} gefunden`);
  bedingung(ergebnis.anlage.hutschienen.length === 1, 'beide Gruppen (7 TE) sollen auf einer Hutschiene liegen');
  const rcd2 = gruppen.find((g) => g.id === 'G2').rcd;
  bedingung(rcd2.polig === 4 && rcd2.typ === 'B' && rcd2.abklemmen_bei_iso === true, 'RCD der zweiten Gruppe falsch übernommen');
  bedingung(rcd2.name === 'RCD2', `RCD der zweiten Gruppe heißt ${rcd2.name}, erwartet RCD2`);
  pruefeErreichbarkeit(ergebnis);
});

pruefe('Zu viele TE für eine Hutschiene: dritte Gruppe kommt auf eine neue Hutschiene', () => {
  const ergebnis = erzeuge(baueAnforderung({
    gruppen: [
      { id: 'G1', rcdPole: 2 },
      { id: 'G2', rcdPole: 4, nennstrom: 63 },
      { id: 'G3', rcdPole: 2 }
    ],
    stromkreise: [
      { name: 'SK1', gruppe: 'G1', phase: 'L1' }, { name: 'SK2', gruppe: 'G1', phase: 'L1' },
      { name: 'SK3', gruppe: 'G2', phase: 'L1' }, { name: 'SK4', gruppe: 'G2', phase: 'L2' }, { name: 'SK5', gruppe: 'G2', phase: 'L3' },
      { name: 'SK6', gruppe: 'G2', phase: 'L1' }, { name: 'SK7', gruppe: 'G2', phase: 'L2' }, { name: 'SK8', gruppe: 'G2', phase: 'L3' },
      { name: 'SK9', gruppe: 'G3', phase: 'L2' }, { name: 'SK10', gruppe: 'G3', phase: 'L2' }
    ]
  }));
  bedingung(ergebnis.anlage.hutschienen.length === 2, `erwartet 2 Hutschienen, ${ergebnis.anlage.hutschienen.length} gefunden`);
  pruefeErreichbarkeit(ergebnis);
});

// sim-66k: Hutschiene je Gruppe vorgegeben, wie auf einem Foto (wie demo_21:
// RCBO oben, RCD Typ B darunter). Alles passt auf eine Hutschiene, G3 kommt
// trotzdem allein auf H2 (unten), die RCBO auf H3. anlage.hutschienen beginnt
// oben, also mit H3.
pruefe('Hutschiene vorgegeben (sim-66k): RCBO auf H3, RCD-Gruppe auf H2, Reihenklemmen auf H4', () => {
  const ergebnis = erzeuge(baueAnforderung({
    gruppen: [
      { id: 'G1', rcdPole: 'RCBO', nennstrom: '', hutschiene: 'H3' },
      { id: 'G2', rcdPole: 'RCBO', nennstrom: '', hutschiene: 'H3' },
      { id: 'G3', rcdPole: 4, typ: 'B', nennstrom: 40, hutschiene: 'H2' }
    ],
    stromkreise: [
      { name: 'SK1', gruppe: 'G1', phase: 'L1' },
      { name: 'SK2', gruppe: 'G2', phase: 'L2' },
      { name: 'SK3', gruppe: 'G3', lsPole: 3, lsChar: 'C', endstelle: 'Drehstromsteckdose' }
    ]
  }));
  const schienen = ergebnis.anlage.hutschienen.map((h) => `${h.name}:${h.gruppen.map((x) => x.id).join('+')}`).join(' ');
  bedingung(schienen === 'H3:G1+G2 H2:G3', `Hutschienen: ${schienen}`);
  bedingung(ergebnis.anlage.hutschiene_reihenklemmen.name === 'H4', `Reihenklemmen auf ${ergebnis.anlage.hutschiene_reihenklemmen.name}`);
  pruefeErreichbarkeit(ergebnis);
});

pruefe('Hutschiene leer (sim-66k): ohne die Spalte bleibt die Verteilung wie bisher', () => {
  const gruppen = [{ id: 'G1', rcdPole: 2 }, { id: 'G2', rcdPole: 2 }];
  const stromkreise = [{ name: 'SK1', gruppe: 'G1', phase: 'L1' }, { name: 'SK2', gruppe: 'G2', phase: 'L2' }];
  const ohne = erzeuge(baueAnforderung({ gruppen, stromkreise }));
  const leer = erzeuge(baueAnforderung({ gruppen: gruppen.map((x) => ({ ...x, hutschiene: '' })), stromkreise }));
  bedingung(ohneNetzIds(ohne.anlage) === ohneNetzIds(leer.anlage), 'leere Spalte ändert die Anlage');
  bedingung(ohne.anlage.hutschienen.length === 1, `${ohne.anlage.hutschienen.length} Gruppen-Hutschienen statt 1`);
});

pruefe('Dosen-Raster hat höchstens 3 Spalten (Schaltkasten 640 px, Zelle 190 px), keine Dose geht verloren', () => {
  const ergebnis = erzeuge(baueAnforderung({
    gruppen: [{ id: 'G1', rcdPole: 4, nennstrom: 63 }],
    stromkreise: [
      { name: 'SK1', gruppe: 'G1', phase: 'L1', dosen: 2 }, { name: 'SK2', gruppe: 'G1', phase: 'L2' },
      { name: 'SK3', gruppe: 'G1', phase: 'L3' }, { name: 'SK4', gruppe: 'G1', phase: 'L1', dosen: 2 },
      { name: 'SK5', gruppe: 'G1', phase: 'L2' }
    ]
  }));
  const p = ergebnis.anlage.steckdosen_platzierung;
  bedingung(Math.max(...p.map((z) => z.col)) <= 2, 'mehr als 3 Spalten im Dosen-Raster');
  bedingung(p.length === 7, `erwartet 7 Dosen, ${p.length} gefunden`);
  bedingung(new Set(p.map((z) => `${z.row}/${z.col}`)).size === p.length, 'zwei Dosen auf demselben Rasterplatz');
  bedingung(p.filter((z) => z.sk === 'SK4').length === 2 && p.filter((z) => z.sk === 'SK5').length === 1, 'Dosenzahl je Stromkreis falsch');
});

pruefe('3-poliger LS ohne RCD plus Gruppe mit 2-poligem RCD (wie testcase_06)', () => {
  const ergebnis = erzeuge(baueAnforderung({
    gruppen: [{ id: 'G1', rcdPole: 'ohne' }, { id: 'G2', rcdPole: 2 }],
    stromkreise: [
      { name: 'SK1', gruppe: 'G1', lsPole: 3, lsA: 25, endstelle: '5-polige Anschlussdose' },
      { name: 'SK2', gruppe: 'G2', phase: 'L1' }
    ]
  }));
  const g1 = ergebnis.anlage.hutschienen.flatMap((h) => h.gruppen).find((g) => g.id === 'G1');
  bedingung(g1.rcd === null, 'Gruppe ohne RCD soll rcd: null haben');
  bedingung(g1.stromkreise[0].phasen.join() === 'L1,L2,L3', 'SK1 soll dreiphasig sein');
  pruefeErreichbarkeit(ergebnis);
});

pruefe('4-poliger RCD mit 3-poligem LS und Drehstromsteckdose (wie testcase_05)', () => {
  const ergebnis = erzeuge(baueAnforderung({
    gruppen: [{ id: 'G1', rcdPole: 4, nennstrom: 63 }],
    stromkreise: [
      { name: 'SK1', gruppe: 'G1', lsPole: 3, lsA: 16, endstelle: 'Drehstromsteckdose' }
    ]
  }));
  bedingung(ergebnis.anlage.spannung_stromkreise === 400, 'Spannung der Stromkreise soll 400 V sein');
  pruefeErreichbarkeit(ergebnis);
});

pruefe('2-poliger Hauptschalter (wie testcase_01): keine L-/N-Klemmen, alle Adern erreichbar', () => {
  const ergebnis = erzeuge(baueAnforderung({
    hsPole: 2, hsA: 25,
    gruppen: [{ id: 'G1', rcdPole: 2 }],
    stromkreise: [{ name: 'SK1', gruppe: 'G1', phase: 'L1' }, { name: 'SK2', gruppe: 'G1', phase: 'L1', endstelle: 'Lichtauslass', lsA: 10 }]
  }));
  bedingung(ergebnis.anlage.hauptsicherung.polig === 2, 'Hauptschalter soll 2-polig sein');
  bedingung(!ergebnis.anlage.l1_klemme && !ergebnis.anlage.n_klemme, 'bei 2-poligem Hauptschalter gibt es keine L-/N-Klemmen');
  pruefeErreichbarkeit(ergebnis);
});

pruefe('Fehlerwiderstand auf der Zuleitung landet in der Fehlertabelle von graph.json', () => {
  const ergebnis = erzeuge(baueAnforderung({
    gruppen: [{ id: 'G1', rcdPole: 2 }],
    stromkreise: [{ name: 'SK1', gruppe: 'G1', phase: 'L1', fehlerL: '0,45' }]
  }));
  const werte = Object.values(ergebnis.graph.fehlertabelle);
  bedingung(werte.length === 1 && werte[0] === 0.45, `Fehlertabelle: ${JSON.stringify(ergebnis.graph.fehlertabelle)}`);
});

// sim-vdo: Fehler an Stromkreis (L und N, je Außenleiter), Gruppe (RCD-Ausgang) und
// Einspeisung. Erwartet ist die Summe der Fehler auf dem Pfad von der Endstelle zur
// Einspeisung, so wie die App sie für Zi (L + N) und Zs (nur L) aufsummiert.
pruefe('Fehler an Stromkreis, Gruppe und Einspeisung summieren sich je Ader richtig', () => {
  const ergebnis = erzeuge(baueAnforderung({
    anlage: { 'Vorimpedanz (Ω)': '0,2', 'Fehler Einspeisung L (Ω)': '0 / 0,05 / 0', 'Fehler Einspeisung N (Ω)': '0,02' },
    gruppen: [{ id: 'G1', rcdPole: 4, fehlerL: '0,1', fehlerN: '0,03' }],
    stromkreise: [
      { name: 'SK1', gruppe: 'G1', phase: 'L1', fehlerL: '0,2', fehlerN: '0,15' },
      { name: 'SK2', gruppe: 'G1', phase: 'L2' },
      { name: 'SK3', gruppe: 'G1', lsPole: 3, endstelle: 'Drehstromsteckdose', fehlerL: '0,1 / 0,2 / 0,3' }
    ]
  }));
  const { graph, modell, anlage } = ergebnis;
  const summe = (sk, k, funktion) => {
    const netz = modell.netze.find((n) => n.pins.some((p) => p.pin === `Endstelle_${sk}.i${k}`)).id;
    return berechneWiderstand(graph, findePfad(graph, funktion, graph.einspeisung[funktion], netz));
  };
  const soll = [
    ['SK1', 1, 'L1', 0.3], ['SK1', 2, 'N', 0.2],
    ['SK2', 1, 'L2', 0.05], ['SK2', 2, 'N', 0.05],
    ['SK3', 1, 'L1', 0.2], ['SK3', 2, 'L2', 0.25], ['SK3', 3, 'L3', 0.3], ['SK3', 4, 'N', 0.05]
  ];
  for (const [sk, k, funktion, wert] of soll) {
    const ist = summe(sk, k, funktion);
    bedingung(Math.abs(ist - wert) < 1e-9, `${sk} ${funktion}: Fehlersumme ${ist}, erwartet ${wert}`);
  }
  bedingung(anlage.vorimpedanz_ohm === 0.2, `vorimpedanz_ohm: ${anlage.vorimpedanz_ohm}`);
  pruefeErreichbarkeit(ergebnis);
});

// sim-i4f: LS mit AFDD wie testcase_05 Gruppe G2: 2-poliges Kombigerät, eine
// L-Phase, eigene N-Ader vom RCD und geschaltetes N zur Reihenklemme. Der
// Gruppen-Fehler N wirkt auf jeden Stromkreis der Gruppe genau einmal, auch
// wenn ein normaler LS daneben sitzt.
pruefe('LS mit AFDD (sim-i4f): 2-poliges Kombigerät, eigene N-Ader, Gruppen-Fehler N je Stromkreis einmal', () => {
  const ergebnis = erzeuge(baueAnforderung({
    gruppen: [{ id: 'G1', rcdPole: 2, fehlerN: '0,03' }, { id: 'G2', rcdPole: 4, nennstrom: 63 }],
    stromkreise: [
      { name: 'SK1', gruppe: 'G1', phase: 'L2', afdd: 'ja', fehlerN: '0,1' },
      { name: 'SK2', gruppe: 'G1', phase: 'L2', afdd: 'nein' },
      { name: 'SK3', gruppe: 'G2', phase: 'L1', afdd: 'ja', endstelle: 'Lichtauslass', lsA: 10 },
      { name: 'SK4', gruppe: 'G2', phase: 'L2' },
      { name: 'SK5', gruppe: 'G2', phase: 'L3', afdd: '' }
    ]
  }));
  const { anlage, graph, modell } = ergebnis;
  const sks = anlage.hutschienen.flatMap((h) => h.gruppen).flatMap((g) => g.stromkreise);
  const ls = (name) => sks.find((s) => s.bezeichnung === name);
  for (const [name, afdd] of [['SK1', true], ['SK2', false], ['SK3', true], ['SK4', false], ['SK5', false]]) {
    const sk = ls(name);
    bedingung(sk.ls.afdd === afdd, `${name}: afdd ${sk.ls.afdd}, erwartet ${afdd}`);
    bedingung(sk.ls.polig === (afdd ? 2 : 1), `${name}: LS ${sk.ls.polig}-polig`);
    bedingung(sk.phasen.length === 1, `${name}: phasen ${sk.phasen.join()}`);
  }
  // Die N-Ader eines AFDD-Stromkreises läuft über den LS (LS.o2), nicht am LS vorbei.
  const nNetz = (sk) => modell.netze.find((n) => n.pins.some((p) => p.pin === `Reihenklemme_N_${sk}.i1`));
  bedingung(nNetz('SK1').pins.some((p) => p.pin === 'LS1.o2'), 'SK1: N-Reihenklemme soll vom AFDD-Ausgang LS1.o2 kommen');
  bedingung(nNetz('SK2').pins.some((p) => p.pin === 'RCD1.o2'), 'SK2: N-Reihenklemme soll am gemeinsamen RCD-N hängen');
  const nSumme = (sk) => {
    const netz = modell.netze.find((n) => n.pins.some((p) => p.pin === `Endstelle_${sk}.i2`)).id;
    return berechneWiderstand(graph, findePfad(graph, 'N', graph.einspeisung.N, netz));
  };
  bedingung(Math.abs(nSumme('SK1') - 0.13) < 1e-9, `SK1 N: Fehlersumme ${nSumme('SK1')}, erwartet 0.13`);
  bedingung(Math.abs(nSumme('SK2') - 0.03) < 1e-9, `SK2 N: Fehlersumme ${nSumme('SK2')}, erwartet 0.03`);
  pruefeErreichbarkeit(ergebnis);
});

// sim-wme: Drehfeld links vertauscht L2 und L3 an der Endstelle. Die Adern
// behalten ihre Funktion (Netz), `kontakt` nennt die Position an der Dose.
pruefe('Drehfeld links (sim-wme): L2/L3 an der Dose vertauscht, Adern mit kontakt, rechts ohne', () => {
  const ergebnis = erzeuge(baueAnforderung({
    gruppen: [{ id: 'G1', rcdPole: 4, nennstrom: 63 }],
    stromkreise: [
      { name: 'SK1', gruppe: 'G1', lsPole: 3, endstelle: 'Drehstromsteckdose', drehfeld: 'links' },
      { name: 'SK2', gruppe: 'G1', lsPole: 3, endstelle: '5-polige Anschlussdose', drehfeld: 'rechts' }
    ]
  }));
  const sks = ergebnis.anlage.hutschienen.flatMap((h) => h.gruppen).flatMap((g) => g.stromkreise);
  const adern = (name) => sks.find((s) => s.bezeichnung === name).leitung.adern.map((a) => `${a.funktion}${a.kontakt ? `@${a.kontakt}` : ''}`).join();
  bedingung(adern('SK1') === 'L1,L2@L3,L3@L2,N,PE', `SK1: ${adern('SK1')}`);
  bedingung(adern('SK2') === 'L1,L2,L3,N,PE', `SK2: ${adern('SK2')}`);
  pruefeErreichbarkeit(ergebnis);
});

// sim-24c: PE-Fehler sitzen an Kontakten der PE-Klemme bzw. PE-Reihenklemme.
pruefe('Fehler PE (sim-24c): Kontaktfehler an PE-Klemme (Einspeisung, Zubringer) und PE-Reihenklemme', () => {
  const ergebnis = erzeuge(baueAnforderung({
    anlage: { 'Fehler PE Einspeisung (Ω)': '0,04', 'Fehler PE-Klemme Zubringer (Ω)': '0,06' },
    gruppen: [{ id: 'G1', rcdPole: 2 }],
    stromkreise: [{ name: 'SK1', gruppe: 'G1', phase: 'L1', fehlerPE: '0,2' }, { name: 'SK2', gruppe: 'G1', phase: 'L1', fehlerPE: '' }]
  }));
  const kontakte = Object.fromEntries(ergebnis.graph.PE.kontakte.filter((k) => k.widerstand).map((k) => [k.pin, k.widerstand]));
  bedingung(JSON.stringify(kontakte) === JSON.stringify({ 'PE-Klemme.io1': 0.04, 'PE-Klemme.io2': 0.06, 'Reihenklemme_PE_SK1.io2': 0.2 }), JSON.stringify(kontakte));
  bedingung(Object.keys(ergebnis.graph.fehlertabelle).length === 0, 'PE-Fehler gehören nicht in die netzbezogene Fehlertabelle');
  pruefeErreichbarkeit(ergebnis);
});

// sim-kfb: PE-Klemme ohne Kontakt zu H1, eigene PE-Klemme auf einer Gruppen-Hutschiene.
pruefe('Hutschienen (sim-kfb): H1 ohne PE-Kontakt, Gruppen-Hutschiene mit eigener PE-Klemme, Namen und PE-Netze in anlage.json', () => {
  const ergebnis = erzeuge(baueAnforderung({
    anlage: { 'PE-Klemme mit Hutschiene verbunden (ja/nein)': 'nein' },
    gruppen: [{ id: 'G1', rcdPole: 2, peKlemme: 'ja' }],
    stromkreise: [{ name: 'SK1', gruppe: 'G1', phase: 'L1' }]
  }));
  const { anlage, graph } = ergebnis;
  bedingung(anlage.hutschiene_hauptschalter.name === 'H1', JSON.stringify(anlage.hutschiene_hauptschalter));
  const h2 = anlage.hutschienen[0];
  bedingung(h2.name === 'H2' && h2.pe_netz && h2.pe_klemme?.name === 'PE-Klemme_H2', JSON.stringify(h2));
  bedingung(anlage.hutschiene_reihenklemmen.name === 'H3' && anlage.hutschiene_reihenklemmen.pe_netz, JSON.stringify(anlage.hutschiene_reihenklemmen));
  const pinsAmNetz = (pin) => graph.PE.kontakte.filter((k) => k.netz === graph.PE.kontakte.find((x) => x.pin === pin).netz).map((k) => k.pin).sort().join();
  bedingung(pinsAmNetz('H1') === 'H1', `H1 ohne PE-Klemme: ${pinsAmNetz('H1')}`);
  bedingung(pinsAmNetz('H2') === 'H2,PE-Klemme_H2.io3', `H2: ${pinsAmNetz('H2')}`);
  bedingung(pinsAmNetz('PE-Klemme_H2.io1') === 'PE-Klemme.io2,PE-Klemme_H2.io1', `Zuleitung PE-Klemme_H2: ${pinsAmNetz('PE-Klemme_H2.io1')}`);
  pruefeErreichbarkeit(ergebnis);
});

// Review Codex zu sim-kfb: die gemeinsame PE-Klemme zählt je Hutschiene nur
// einmal. 11 TE + 4 TE + 1 TE PE-Klemme = 16 TE, passt auf eine Hutschiene.
pruefe('Hutschienen (sim-kfb): zwei Gruppen mit PE-Klemme teilen sich eine Hutschiene und eine PE-Klemme', () => {
  const ergebnis = erzeuge(baueAnforderung({
    gruppen: [{ id: 'G1', rcdPole: 4, nennstrom: 63, peKlemme: 'ja' }, { id: 'G2', rcdPole: 2, peKlemme: 'ja' }],
    stromkreise: [
      { name: 'SK1', gruppe: 'G1', lsPole: 3, endstelle: 'Drehstromsteckdose' },
      { name: 'SK2', gruppe: 'G1', lsPole: 3, endstelle: 'Drehstromsteckdose' },
      { name: 'SK3', gruppe: 'G1', phase: 'L1' },
      { name: 'SK4', gruppe: 'G2', phase: 'L2' },
      { name: 'SK5', gruppe: 'G2', phase: 'L2' }
    ]
  }));
  const schienen = ergebnis.anlage.hutschienen;
  bedingung(schienen.length === 1, `${schienen.length} Gruppen-Hutschienen statt 1`);
  bedingung(schienen[0].gruppen.length === 2 && schienen[0].pe_klemme?.name === 'PE-Klemme_H2', JSON.stringify(schienen.map((h) => [h.name, h.gruppen.length, h.pe_klemme?.name])));
  pruefeErreichbarkeit(ergebnis);
});

pruefe('Ohne Vorimpedanz in der Anforderung bleibt anlage.json ohne vorimpedanz_ohm', () => {
  const ergebnis = erzeuge(baueAnforderung({
    gruppen: [{ id: 'G1', rcdPole: 2 }],
    stromkreise: [{ name: 'SK1', gruppe: 'G1', phase: 'L1' }]
  }));
  bedingung(!('vorimpedanz_ohm' in ergebnis.anlage), 'vorimpedanz_ohm gesetzt');
});

// sim-lfi: gemischte Endstellen in einem Stromkreis.
pruefe('Gemischte Endstellen: Steckdose + Lichtauslass (2 + 1) ergibt drei Dosen mit eigenem Typ', () => {
  const ergebnis = erzeuge(baueAnforderung({
    gruppen: [{ id: 'G1', rcdPole: 2 }],
    stromkreise: [{ name: 'SK1', gruppe: 'G1', phase: 'L1', endstelle: 'Steckdose + Lichtauslass', dosen: '2 + 1' }]
  }));
  const sk = ergebnis.anlage.hutschienen.flatMap((h) => h.gruppen).flatMap((g) => g.stromkreise)[0];
  const typen = ergebnis.anlage.steckdosen_platzierung.filter((p) => p.sk === 'SK1').map((p) => p.endstelle ?? sk.endstelle);
  bedingung(sk.endstelle === 'Steckdose', `Haupttyp: ${sk.endstelle}`);
  bedingung(typen.join() === 'Steckdose,Steckdose,Lichtauslass', `Typen je Dose: ${typen.join()}`);
  pruefeErreichbarkeit(ergebnis);
});

// Codex-Review zu sim-lfi: eine erzeugte Anlage mit gemischten Endstellen
// (früher testcase_07, seit sim-unq testcase_10 SK3 an LS5) trägt im Fahrplan
// die gemischte Bezeichnung ins Protokoll ein.
pruefe('testcase_10: Protokoll-Bezeichnung "LS5: 2 Steckdosen, 1 Lichtauslass"', () => {
  const fahrplan = require(path.join(__dirname, 'testcase_10', 'fahrplan.json'));
  const bezeichnungen = fahrplan.abschnitte.flatMap((a) => a.schritte)
    .filter((s) => s.funktion === 'protokollEintragen' && s.argumente[0].spalte === 1)
    .map((s) => s.argumente[1]);
  bedingung(bezeichnungen.includes('LS5: 2 Steckdosen, 1 Lichtauslass'), `Bezeichnungen: ${bezeichnungen.join(' | ')}`);
});

// --- Prüfregeln: die Anforderung muss mit einer klaren Meldung abgelehnt werden ---

function lehntAb(name, text, erwartet) {
  pruefe(`Prüfregel: ${name}`, () => {
    const fehler = pruefeAnforderung(parseAnforderung(text));
    bedingung(fehler.some((f) => f.includes(erwartet)), `erwartet Meldung mit "${erwartet}", bekommen: ${JSON.stringify(fehler)}`);
  });
}

const basis = {
  gruppen: [{ id: 'G1', rcdPole: 2 }],
  stromkreise: [{ name: 'SK1', gruppe: 'G1', phase: 'L1' }]
};

lehntAb('Gemischte Endstellen: Anzahl passt nicht zu den Typen', baueAnforderung({
  gruppen: [{ id: 'G1', rcdPole: 2 }],
  stromkreise: [{ name: 'SK1', gruppe: 'G1', phase: 'L1', endstelle: 'Steckdose + Lichtauslass', dosen: '2' }]
}), 'unterschiedlich viele Teile');

lehntAb('Gemischte Endstellen: Drehstromsteckdose an einem 1-poligen LS', baueAnforderung({
  gruppen: [{ id: 'G1', rcdPole: 2 }],
  stromkreise: [{ name: 'SK1', gruppe: 'G1', phase: 'L1', endstelle: 'Steckdose + Drehstromsteckdose', dosen: '1 + 1' }]
}), 'Endstelle "Drehstromsteckdose" passt nicht zu einem 1-poligen LS');

pruefe('Prüfregel: gültige Anforderung ohne Meldungen', () => {
  const fehler = pruefeAnforderung(parseAnforderung(baueAnforderung(basis)));
  bedingung(fehler.length === 0, JSON.stringify(fehler));
});

lehntAb('Drehfeld links an einem 1-poligen LS (sim-wme)', baueAnforderung({
  gruppen: [{ id: 'G1', rcdPole: 2 }],
  stromkreise: [{ name: 'SK1', gruppe: 'G1', phase: 'L1', drehfeld: 'links' }]
}), 'Drehfeld links gibt es nur bei einem 3-poligen LS');

lehntAb('Drehfeld mit ungültigem Wert (sim-wme)', baueAnforderung({
  gruppen: [{ id: 'G1', rcdPole: 4, nennstrom: 63 }],
  stromkreise: [{ name: 'SK1', gruppe: 'G1', lsPole: 3, endstelle: 'Drehstromsteckdose', drehfeld: 'falsch' }]
}), 'Drehfeld "falsch" ungültig');

lehntAb('Fehler PE mit mehreren Werten (sim-24c)', baueAnforderung({
  gruppen: [{ id: 'G1', rcdPole: 4, nennstrom: 63 }],
  stromkreise: [{ name: 'SK1', gruppe: 'G1', lsPole: 3, endstelle: 'Drehstromsteckdose', fehlerPE: '0,1 / 0,2 / 0,3' }]
}), 'Fehler PE (Ω) "0,1 / 0,2 / 0,3": 3 Werte');

lehntAb('PE-Klemme mit ungültigem Wert (sim-kfb)', baueAnforderung({
  gruppen: [{ id: 'G1', rcdPole: 2, peKlemme: 'vielleicht' }],
  stromkreise: [{ name: 'SK1', gruppe: 'G1', phase: 'L1' }]
}), 'PE-Klemme "vielleicht" ungültig');

// sim-66k: vorgegebene Hutschienen.
const zweiGruppen = (h1, h2, extra = {}) => baueAnforderung({
  gruppen: [{ id: 'G1', rcdPole: 2, hutschiene: h1 }, { id: 'G2', rcdPole: 2, hutschiene: h2, ...extra }],
  stromkreise: [{ name: 'SK1', gruppe: 'G1', phase: 'L1' }, { name: 'SK2', gruppe: 'G2', phase: 'L2' }]
});
lehntAb('Hutschiene nur bei einem Teil der Gruppen (sim-66k)', zweiGruppen('H2', ''), 'Hutschiene bei allen Gruppen angeben oder bei keiner (fehlt bei G2)');
lehntAb('Hutschiene H1 (sim-66k)', zweiGruppen('H1', 'H2'), 'Gruppe G1: Hutschiene "H1" ungültig');
lehntAb('Hutschiene ohne H (sim-66k)', zweiGruppen('2', '2'), 'Gruppe G1: Hutschiene "2" ungültig');
lehntAb('Hutschiene beginnt nicht auf H2 (sim-66k)', zweiGruppen('H3', 'H3'), 'Hutschiene H2 ohne Gruppe');
lehntAb('Hutschiene mit Lücke (sim-66k)', zweiGruppen('H2', 'H4'), 'Hutschiene H3 ohne Gruppe');
// Review Codex: eine sehr hohe Nummer wird sofort abgelehnt, ohne Schleife bis dorthin.
lehntAb('Hutschiene mit sehr hoher Nummer (sim-66k)', zweiGruppen('H2', 'H1000000000'), 'Hutschiene H3 ohne Gruppe');
lehntAb('Hutschiene mit 310 Ziffern (sim-66k)', zweiGruppen('H2', `H${'9'.repeat(310)}`), 'Hutschiene H3 ohne Gruppe');
// RCD zählen nach Hutschiene von unten, auf einer Hutschiene nach der Tabelle.
pruefe('Hutschiene vorgegeben (sim-66k): RCD1 liegt auf H2, auch wenn seine Gruppe weiter unten in der Tabelle steht', () => {
  const ergebnis = erzeuge(baueAnforderung({
    gruppen: [{ id: 'G1', rcdPole: 2, hutschiene: 'H3' }, { id: 'G2', rcdPole: 2, hutschiene: 'H2' }, { id: 'G3', rcdPole: 2, hutschiene: 'H2' }],
    stromkreise: [{ name: 'SK1', gruppe: 'G1', phase: 'L1' }, { name: 'SK2', gruppe: 'G2', phase: 'L2' }, { name: 'SK3', gruppe: 'G3', phase: 'L3' }]
  }));
  const rcds = ergebnis.anlage.hutschienen.map((h) => `${h.name}:${h.gruppen.map((x) => `${x.id}=${x.rcd.name}`).join('+')}`).join(' ');
  bedingung(rcds === 'H3:G1=RCD3 H2:G2=RCD1+G3=RCD2', rcds);
  pruefeErreichbarkeit(ergebnis);
});
// 4-poliger RCD mit zwei 3-poligen LS (10 TE) und 2-poliger RCD mit zwei LS
// (4 TE) = 14 TE, mit PE-Klemme 15 TE: passt. Zwei weitere LS machen 17 TE.
pruefe('Prüfregel: Hutschiene vorgegeben mit 15 TE inklusive PE-Klemme ist gültig (sim-66k)', () => {
  const fehler = pruefeAnforderung(parseAnforderung(baueAnforderung({
    gruppen: [{ id: 'G1', rcdPole: 4, nennstrom: 63, hutschiene: 'H2', peKlemme: 'ja' }, { id: 'G2', rcdPole: 2, hutschiene: 'H2', peKlemme: 'ja' }],
    stromkreise: [
      { name: 'SK1', gruppe: 'G1', lsPole: 3, endstelle: 'Drehstromsteckdose' },
      { name: 'SK2', gruppe: 'G1', lsPole: 3, endstelle: 'Drehstromsteckdose' },
      { name: 'SK3', gruppe: 'G2', phase: 'L2' }, { name: 'SK4', gruppe: 'G2', phase: 'L2' }
    ]
  })));
  bedingung(fehler.length === 0, JSON.stringify(fehler));
});
lehntAb('Hutschiene vorgegeben mit mehr als 16 TE (sim-66k)', baueAnforderung({
  gruppen: [{ id: 'G1', rcdPole: 4, nennstrom: 63, hutschiene: 'H2', peKlemme: 'ja' }, { id: 'G2', rcdPole: 2, hutschiene: 'H2', peKlemme: 'ja' }],
  stromkreise: [
    { name: 'SK1', gruppe: 'G1', lsPole: 3, endstelle: 'Drehstromsteckdose' },
    { name: 'SK2', gruppe: 'G1', lsPole: 3, endstelle: 'Drehstromsteckdose' },
    { name: 'SK3', gruppe: 'G1', phase: 'L1' }, { name: 'SK4', gruppe: 'G1', phase: 'L2' },
    { name: 'SK5', gruppe: 'G2', phase: 'L2' }, { name: 'SK6', gruppe: 'G2', phase: 'L2' }
  ]
}), 'Hutschiene H2: 17 TE passen nicht');

// sim-mb5: Kennzeichen am Gerät und Legende, Grundlage testcase_12.
const KENNZEICHEN_TEXT = fs.readFileSync(path.join(__dirname, 'testcase_12', 'anforderung.md'), 'utf8').replace(/\r\n/g, '\n');
const kennzeichenText = (ersetzen) => ersetzen.reduce((t, [alt, neu]) => {
  if (!t.includes(alt)) throw new Error(`nicht gefunden: ${alt}`);
  return t.replace(alt, neu);
}, KENNZEICHEN_TEXT);
const geraetMit = (anlage, name) => anlage.hutschienen.flatMap((h) => h.gruppen ?? [])
  .flatMap((g) => [g.rcd, ...g.stromkreise.map((s) => s.ls)]).find((x) => x?.name === name);

pruefe('Kennzeichen (sim-mb5): am Gerät Standard, fehlt oder freier Text, Legende mit Text aus dem Ziel', () => {
  const { anlage } = erzeuge(KENNZEICHEN_TEXT);
  const kz = Object.fromEntries(['RCD1', 'LS1', 'LS2', 'LS3', 'LS4', 'LS5'].map((n) => [n, geraetMit(anlage, n).kennzeichen]));
  bedingung(JSON.stringify(kz) === JSON.stringify({ RCD1: null, LS1: 'F2-1', LS2: null, LS3: null, LS4: '-1F3', LS5: null }), JSON.stringify(kz));
  const legende = anlage.kennzeichnung.legende;
  bedingung(JSON.stringify(legende.map((e) => [e.bauteil, e.kennzeichen, e.text])) === JSON.stringify([
    ['LS1', 'F2-1', 'Steckdosen Küche'], ['LS2', 'F2-5', 'Licht Flur'], ['LS4', '-1F3', 'Steckdose Garage']
  ]), JSON.stringify(legende));
});

pruefe('Kennzeichen (sim-mb5): ohne Kennzeichen-Spalten und Legende bleibt die Anlage wie bisher', () => {
  const { anlage } = erzeuge(baueAnforderung(basis));
  bedingung(anlage.kennzeichnung === undefined, 'kennzeichnung gesetzt');
  bedingung(!JSON.stringify(anlage).includes('"kennzeichen"'), 'kennzeichen an einem Gerät gesetzt');
});

pruefe('Kennzeichen (sim-mb5): nur Legende ohne Spalten beschriftet alle Geräte mit dem Standard', () => {
  const ohneSpalten = baueAnforderung(basis) + '\n## Legende\n\n| Gerät | Kennzeichen | Text |\n| --- | --- | --- |\n| SK1 | F2-1 | |\n';
  const { anlage } = erzeuge(ohneSpalten);
  bedingung(geraetMit(anlage, 'LS1').kennzeichen === 'F2-1', JSON.stringify(geraetMit(anlage, 'LS1')));
  bedingung(anlage.kennzeichnung.legende.length === 1, JSON.stringify(anlage.kennzeichnung));
});

lehntAb('RCD Kennzeichen bei einer RCBO-Gruppe (sim-mb5)',
  kennzeichenText([['| G2     | RCBO     | A       | 30               |                   |          |           |              |              |                 |', '| G2     | RCBO     | A       | 30               |                   |          |           |              |              | F3-2            |']]),
  'RCD Kennzeichen gibt es nur bei einem RCD');
lehntAb('Legende mit unbekanntem Gerät (sim-mb5)',
  kennzeichenText([['| SK2   | F2-5        | Licht Flur       |', '| SK9   | F2-5        | Licht Flur       |']]),
  'Legende: Gerät "SK9" unbekannt');
pruefe('Kennzeichen (sim-mb5): Legende passt nicht zur Beschriftung am Gerät (Standard oder vorgegeben)', () => {
    for (const ersetzen of [
      [['| SK1   | F2-1        | Steckdosen Küche |', '| SK1   | F2-7        | Steckdosen Küche |']],
      [['| SK4   | -1F3        |                  |', '| SK4   | F4-1        |                  |']]
    ]) {
      const ergebnis = erzeugeModell(kennzeichenText(ersetzen), tempOrdner(), 'demo_test');
      bedingung(ergebnis.fehler.some((f) => f.includes('passt nicht zur Beschriftung am Gerät')), JSON.stringify(ergebnis.fehler));
    }
  });
lehntAb('Legende ohne Kennzeichen (sim-mb5)',
  kennzeichenText([['| SK2   | F2-5        | Licht Flur       |', '| SK2   |             | Licht Flur       |']]),
  'Legende, SK2: Kennzeichen fehlt');

pruefe('Kennzeichen (sim-mb5): zwei Geräte mit demselben Kennzeichen werden abgelehnt', () => {
  const text = kennzeichenText([['| SK1        | G1     | Steckdosen Küche  | Steckdose    | 2            | 1       | B        | 16     | L1    |              |              |                |',
    '| SK1        | G1     | Steckdosen Küche  | Steckdose    | 2            | 1       | B        | 16     | L1    |              |              | f2.5           |'],
  ['| SK1   | F2-1        | Steckdosen Küche |\n', '']]);
  const ergebnis = erzeugeModell(text, tempOrdner(), 'demo_test');
  bedingung(ergebnis.fehler.some((f) => f.includes('schon bei')), JSON.stringify(ergebnis.fehler));
});

// sim-2ax: Schilder an den Dosen, Grundlage testcase_12 (SK1 "ja; SK4", SK3
// "fehlt", SK5 Lichtauslass "ja", SK2 Lichtauslass und SK4 Standard).
const { dosenSchildMaengel } = require('../../model/kennzeichen.js');
const schilder = (anlage) => anlage.steckdosen_platzierung.map((p) => `${p.sk}@${p.row}-${p.col}:${p.schild ?? '–'}`);
pruefe('Dosen-Schilder (sim-2ax): Standard, ja, fehlt und falsch je Dose, Text = Kennzeichen wie in Nr.', () => {
  const { anlage } = erzeuge(KENNZEICHEN_TEXT);
  // LS5 hat kein Kennzeichen am Gerät und in der Legende: das eigene, das der
  // Fahrplan nimmt (F2-1 und F2-5 vergeben, F2-2 an LS3, also F2-3).
  bedingung(JSON.stringify(schilder(anlage)) === JSON.stringify(['SK1@0-0:F2-1', 'SK2@0-1:–', 'SK3@0-2:–', 'SK1@1-0:-1F3', 'SK4@2-0:-1F3', 'SK5@2-1:F2-3']), JSON.stringify(schilder(anlage)));
  const maengel = dosenSchildMaengel(anlage).map((m) => `${m.sk}@${m.platz.row}-${m.platz.col}:${m.art}`);
  bedingung(JSON.stringify(maengel) === JSON.stringify(['SK3@0-2:fehlt', 'SK1@1-0:falsch']), JSON.stringify(maengel));
});

pruefe('Dosen-Schilder (sim-2ax): ohne Kennzeichnung kein Schild, mit nur der Spalte Dosen Kennzeichen Standard an Steckdosen', () => {
  const ohne = erzeuge(baueAnforderung(basis)).anlage;
  bedingung(!JSON.stringify(ohne).includes('"schild"'), 'schild ohne Kennzeichnung gesetzt');
  bedingung(dosenSchildMaengel(ohne).length === 0, 'Mängel ohne Kennzeichnung');
  // Andere Kennzeichen-Spalten umbenannt (werden nicht gelesen), Legende weg:
  // nur Dosen Kennzeichen schaltet die Kennzeichnung ein, alle Geräte tragen
  // den Standard, die Steckdose von SK4 (RCBO) also F4-1.
  const nurSpalte = KENNZEICHEN_TEXT
    .replace('| LS Kennzeichen |', '| LS Kennz. alt  |')
    .replace('| RCD Kennzeichen |', '| RCD Kennz. alt  |')
    .replace(/## Legende[\s\S]*?(?=## Mängel)/, '');
  const { anlage } = erzeuge(nurSpalte);
  bedingung(anlage.kennzeichnung?.legende === null, JSON.stringify(anlage.kennzeichnung));
  bedingung(schilder(anlage).includes('SK4@2-0:F4-1'), JSON.stringify(schilder(anlage)));
});

// Reviews Codex an sim-2ax: Der Mängel-Punkt muss die Dosen betreffen, und
// jedes Schlüsselwort muss Dose und Beschriftung zusammen verlangen ("Dose +
// Beschriftung"), sonst erfüllt eine andere Beschriftung den Punkt.
const { dosenMangelPunkt } = require('../../model/kennzeichen.js');
const DOSEN_PUNKT = '| Kennzeichnung Dosen | Dose + Kennzeichnung; Dose + Beschriftung; Dose + Schild; Steckdose + Kennzeichnung; Steckdose + Beschriftung; Steckdose + Schild |';
pruefe('Dosen-Schilder (sim-2ax, Reviews Codex): ohne passenden Dosen-Punkt abgelehnt', () => {
  for (const ersatz of ['', '| Beschriftung Schaltkasten | Dose + Beschriftung |', '| Kennzeichnung Dosen | Steckdose |',
    '| Kennzeichnung Dosen | Kennzeichnung; Beschriftung |', '| Kennzeichnung Dosen | Dose + Beschriftung; Kennzeichnung |',
    // Review 3 Codex: Dose und Beschriftung in einem einzigen Teil.
    '| Kennzeichnung Dosen | Schilddose |']) {
    const ergebnis = erzeugeModell(kennzeichenText([[DOSEN_PUNKT, ersatz]]), tempOrdner(), 'demo_test');
    bedingung(ergebnis.fehler.some((f) => f.includes('unter Mängel fehlt ein Punkt zu den Dosen')), `${ersatz}: ${JSON.stringify(ergebnis.fehler)}`);
  }
  bedingung(dosenMangelPunkt([{ punkt: 'Steckdosen beschriftet', schluesselwoerter: ['Steckdose + Schild', 'Dose + kennzeichnung'] }]) !== null, 'Steckdosen-Punkt zählt nicht');
  const ok = erzeugeModell(kennzeichenText([[DOSEN_PUNKT, '| Steckdosen beschriftet | Steckdose + Beschriftung |']]), tempOrdner(), 'demo_test');
  bedingung(ok.fehler.length === 0, JSON.stringify(ok.fehler));
});
lehntAb('Schlüsselwort mit leerem Teil (sim-2ax)',
  kennzeichenText([[DOSEN_PUNKT, '| Kennzeichnung Dosen | Dose + - |']]),
  'Schlüsselwort "Dose + -" enthält keinen Buchstaben und keine Ziffer');
pruefe('Dosen-Schilder (sim-2ax): alle Schilder richtig, dann ist kein Dosen-Punkt nötig', () => {
  const ergebnis = erzeugeModell(kennzeichenText([['| ja; SK4           |', '| ja                |'], ['| fehlt             |', '|                   |'], [DOSEN_PUNKT, '']]), tempOrdner(), 'demo_test');
  bedingung(ergebnis.fehler.length === 0, JSON.stringify(ergebnis.fehler));
});

// sim-8zd: Fehler an Endstellen, Grundlage testcase_13 (SK1 Dose 2 N 0,3,
// Dose 3 PE 0,4; SK2 auf L2, Dose 2 L 0,1 und PE 0,2).
const ENDSTELLEN_TEXT = fs.readFileSync(path.join(__dirname, 'testcase_13', 'anforderung.md'), 'utf8');
const endstellenText = (zeilen) => ENDSTELLEN_TEXT.replace(/(\| ---------- \| ---- \|[^\n]*\n)(?:\| SK[^\n]*\n)+/, `$1${zeilen.map((z) => `| ${z} |`).join('\n')}\n`);
pruefe('Fehler an Endstellen (sim-8zd): fehler_ohm nur an den genannten Dosen, L mit der Phase des Stromkreises', () => {
  const { anlage } = erzeuge(ENDSTELLEN_TEXT);
  const fehler = anlage.steckdosen_platzierung.map((p) => `${p.sk}@${p.row}-${p.col}:${JSON.stringify(p.fehler_ohm ?? null)}`).join(' ');
  bedingung(fehler === 'SK1@0-0:null SK2@0-1:null SK1@1-0:{"N":0.3} SK2@1-1:{"L2":0.1,"PE":0.2} SK1@2-0:{"PE":0.4}', fehler);
});
pruefe('Fehler an Endstellen (sim-8zd): ohne Tabelle kein fehler_ohm (bestehende Anlagen unverändert)', () => {
  const { anlage } = erzeuge(fs.readFileSync(path.join(PROJEKT_ROOT, 'demos', 'demo_16', 'anforderung.md'), 'utf8'));
  bedingung(anlage.steckdosen_platzierung.every((p) => !('fehler_ohm' in p)), 'fehler_ohm ohne Tabelle');
});
lehntAb('Fehler an Endstellen: Stromkreis unbekannt (sim-8zd)', endstellenText(['SK9 | 1 | | 0,3 |']), 'Fehler an Endstellen SK9 Dose 1: Stromkreis "SK9" gibt es nicht');
lehntAb('Fehler an Endstellen: Stromkreis leer, Werte angegeben (sim-8zd)', endstellenText([' | 2 | | 0,3 |']), 'Fehler an Endstellen  Dose 2: Stromkreis fehlt');
lehntAb('Fehler an Endstellen: Dose außerhalb (sim-8zd)', endstellenText(['SK2 | 3 | | 0,3 |']), 'Fehler an Endstellen SK2 Dose 3: Dose "3" ungültig (1 bis 2');
lehntAb('Fehler an Endstellen: doppelt (sim-8zd)', endstellenText(['SK1 | 2 | | 0,3 |', 'SK1 | 2 | | | 0,1']), 'Fehler an Endstellen SK1 Dose 2: steht doppelt');
lehntAb('Fehler an Endstellen: ohne Wert (sim-8zd)', endstellenText(['SK1 | 2 | | |']), 'Fehler an Endstellen SK1 Dose 2: kein Fehlerwert angegeben');
lehntAb('Fehler an Endstellen: drei L-Werte am 1-poligen LS (sim-8zd)', endstellenText(['SK1 | 2 | 0,1 / 0 / 0 | |']), 'Fehler an Endstellen SK1 Dose 2: Fehler L (Ω) "0,1 / 0 / 0": 3 Werte');

// sim-brg: Spalte Klappdeckel, Grundlage demos/demo_16 (SK1 "ja", SK2 "ja;
// fehlt; ja", SK4 Lichtauslass + 2 Steckdosen "nein; ja; fehlt", SK6 leer).
const DECKEL_TEXT = fs.readFileSync(path.join(PROJEKT_ROOT, 'demos', 'demo_16', 'anforderung.md'), 'utf8');
const deckelText = (alt, neu) => {
  bedingung(DECKEL_TEXT.includes(alt), `"${alt}" nicht in demo_16`);
  return DECKEL_TEXT.replace(alt, neu);
};
const deckelVon = (anlage, sk) => anlage.steckdosen_platzierung.filter((p) => p.sk === sk).map((p) => String(p.klappdeckel)).join();
pruefe('Klappdeckel (sim-brg): ja, fehlt und nein je Dose, leer ohne Feld', () => {
  const { anlage } = erzeuge(DECKEL_TEXT);
  bedingung(deckelVon(anlage, 'SK1') === 'true', deckelVon(anlage, 'SK1'));
  bedingung(deckelVon(anlage, 'SK2') === 'true,fehlt,true', deckelVon(anlage, 'SK2'));
  bedingung(deckelVon(anlage, 'SK4') === 'undefined,true,fehlt', deckelVon(anlage, 'SK4'));
  bedingung(deckelVon(anlage, 'SK6') === 'undefined,undefined', deckelVon(anlage, 'SK6'));
});
pruefe('Klappdeckel (sim-brg): ein Wert gilt für alle Steckdosen, nicht für den Lichtauslass; Kennzeichnung bleibt aus', () => {
  const { anlage } = erzeuge(deckelText('| nein; ja; fehlt |', '| ja |'));
  bedingung(deckelVon(anlage, 'SK4') === 'undefined,true,true', deckelVon(anlage, 'SK4'));
  const demo21 = erzeuge(fs.readFileSync(path.join(PROJEKT_ROOT, 'demos', 'demo_21', 'anforderung.md'), 'utf8')).anlage;
  bedingung(!('kennzeichnung' in demo21) && deckelVon(demo21, 'SK5') === 'true', 'demo_21');
});
pruefe('Klappdeckel (sim-brg): ohne Mängel-Punkt Schutzart abgelehnt', () => {
  const ergebnis = erzeugeModell(DECKEL_TEXT.replace(/\| Schutzart  .*\n/, ''), tempOrdner(), 'demo_test');
  bedingung(ergebnis.fehler.some((f) => f.includes('unter Mängel fehlt ein Punkt zur Schutzart')), JSON.stringify(ergebnis.fehler));
});
lehntAb('Klappdeckel mit falscher Anzahl (sim-brg)', deckelText('| ja; fehlt; ja   |', '| ja; fehlt |'),
  'Stromkreis SK2: Klappdeckel "ja; fehlt" hat 2 Werte, der Stromkreis 3 Dosen');
lehntAb('Klappdeckel mit ungültigem Wert (sim-brg)', deckelText('| ja; fehlt; ja   |', '| ja; offen; ja |'),
  'Stromkreis SK2: Klappdeckel "offen" ungültig');
lehntAb('Klappdeckel am Lichtauslass (sim-brg)', deckelText('| nein; ja; fehlt |', '| ja; ja; fehlt |'),
  'Stromkreis SK4: Klappdeckel gibt es nur an Steckdose und Drehstromsteckdose, nicht an Lichtauslass');

lehntAb('Dosen Kennzeichen mit falscher Anzahl (sim-2ax)',
  kennzeichenText([['| ja; SK4           |', '| ja; fehlt; SK4    |']]),
  'Stromkreis SK1: Dosen Kennzeichen "ja; fehlt; SK4" hat 3 Werte, der Stromkreis 2 Dosen');
lehntAb('Dosen Kennzeichen mit ungültigem Wert (sim-2ax)',
  kennzeichenText([['| ja; SK4           |', '| ja; F2-9          |']]),
  'Stromkreis SK1: Dosen Kennzeichen "F2-9" ungültig');
lehntAb('Dosen Kennzeichen mit eigenem Stromkreis als falschem (sim-2ax)',
  kennzeichenText([['| ja; SK4           |', '| ja; SK1           |']]),
  'Stromkreis SK1: Dosen Kennzeichen "SK1" muss ein anderer Stromkreis der Anlage sein');
lehntAb('Dosen Kennzeichen mit unbekanntem Stromkreis (sim-2ax)',
  kennzeichenText([['| ja; SK4           |', '| ja; SK9           |']]),
  'Stromkreis SK1: Dosen Kennzeichen "SK9" muss ein anderer Stromkreis der Anlage sein');

// sim-s4j: je Punkt eine Linie auf Seite 2, dort sind 11.
pruefe('Prüfregel: mehr als 11 Mängel-Punkte werden abgelehnt (sim-s4j)', () => {
  const zeilen = (n) => Array.from({ length: n }, (_, i) => `| Punkt ${i + 1} | Wort${i + 1} | |`).join('\n');
  const text = (n) => `${baueAnforderung(basis)}\n## Mängel\n\n| Punkt | Schlüsselwörter | Vorschlag |\n| --- | --- | --- |\n${zeilen(n)}\n`;
  const meldungen = (n) => pruefeAnforderung(parseAnforderung(text(n))).filter((f) => f.includes('Linien'));
  bedingung(meldungen(11).length === 0, JSON.stringify(meldungen(11)));
  bedingung(meldungen(12).some((f) => f.includes('Mängel: 12 Punkte')), JSON.stringify(meldungen(12)));
});

// sim-03t: erwartete Punkte für Mängel und Beurteilung. Nur Zeilen mit
// Schlüsselwörtern gelten, die Spalte Vorschlag wird nicht gelesen.
const PUNKTE_TABELLEN = `

## Mängel

| Punkt | Schlüsselwörter | Vorschlag |
| --- | --- | --- |
| Phasenfolge | Linksdrehfeld; Drehfeld | Phasenfolge |
| Schutzart |  | IP44; Schutzart |

## Beurteilung

| Punkt | Schlüsselwörter | Vorschlag |
| --- | --- | --- |
| Kurzschlussstrom | Ik ; Kurzschlussstrom | |
`;

pruefe('Mängel und Beurteilung (sim-03t): nur aktive Punkte landen in bauteile.md und anlage.json', () => {
  const ergebnis = erzeuge(baueAnforderung(basis) + PUNKTE_TABELLEN);
  bedingung(JSON.stringify(ergebnis.anlage.erwartete_maengel) === JSON.stringify([{ punkt: 'Phasenfolge', schluesselwoerter: ['Linksdrehfeld', 'Drehfeld'] }]),
    `erwartete_maengel: ${JSON.stringify(ergebnis.anlage.erwartete_maengel)}`);
  bedingung(JSON.stringify(ergebnis.anlage.erwartete_beurteilung) === JSON.stringify([{ punkt: 'Kurzschlussstrom', schluesselwoerter: ['Ik', 'Kurzschlussstrom'] }]),
    `erwartete_beurteilung: ${JSON.stringify(ergebnis.anlage.erwartete_beurteilung)}`);
});

pruefe('Mängel und Beurteilung (sim-03t): ohne aktive Punkte keine Felder in anlage.json', () => {
  const ergebnis = erzeuge(baueAnforderung(basis) + PUNKTE_TABELLEN.replace('Linksdrehfeld; Drehfeld', '').replace('Ik ; Kurzschlussstrom', ''));
  bedingung(!('erwartete_maengel' in ergebnis.anlage) && !('erwartete_beurteilung' in ergebnis.anlage), Object.keys(ergebnis.anlage).join(', '));
});

lehntAb('Mängel: Schlüsselwörter ohne Punkt (sim-03t)', baueAnforderung(basis) + PUNKTE_TABELLEN.replace('| Phasenfolge |', '|  |'),
  'Mängel: Zeile mit Schlüsselwörtern "Linksdrehfeld; Drehfeld" hat keinen Punkt');

lehntAb('Beurteilung: Schlüsselwort ohne Buchstaben und Ziffern (sim-03t)', baueAnforderung(basis) + PUNKTE_TABELLEN.replace('Ik ;', 'Δ ;'),
  'Beurteilung, Kurzschlussstrom: Schlüsselwort "Δ" enthält keinen Buchstaben und keine Ziffer');

lehntAb('Mängel: Punkt doppelt (sim-03t)', baueAnforderung(basis) + PUNKTE_TABELLEN.replace('| Schutzart |  |', '| Phasenfolge | Drehrichtung |'),
  'Mängel: ein Punkt steht doppelt');

// sim-qha: Riso Elektronik nur bei RCD Typ B/B+ bzw. LS mit AFDD, als Zahl > 0.
pruefe('Riso Elektronik (sim-qha): Wert landet in bauteile.md und anlage.json', () => {
  const text = baueAnforderung({ gruppen: [{ id: 'G1', rcdPole: 2, typ: 'B' }], stromkreise: [{ name: 'SK1', gruppe: 'G1', phase: 'L1', afdd: 'ja' }] })
    .replace('| Fehler L (Ω) | Fehler N (Ω) |\n| --- | --- | --- | --- | --- | --- | --- | --- | --- |', '| Fehler L (Ω) | Fehler N (Ω) | Riso Elektronik (MΩ) |\n| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |')
    .replace(/(\| G1 \|[^\n]*\|)$/m, '$1 0,15 |');
  const ergebnis = erzeuge(text);
  const gruppe = ergebnis.anlage.hutschienen[0].gruppen[0];
  bedingung(gruppe.rcd.riso_elektronik_mohm === 0.15, `RCD: ${gruppe.rcd.riso_elektronik_mohm}`);
  bedingung(!('riso_elektronik_mohm' in gruppe.stromkreise[0].ls), 'LS ohne eigenen Wert');
});

lehntAb('Riso Elektronik an einem RCD Typ A (sim-qha)', baueAnforderung({ gruppen: [{ id: 'G1', rcdPole: 2 }], stromkreise: [{ name: 'SK1', gruppe: 'G1', phase: 'L1' }] })
  .replace('| Fehler L (Ω) | Fehler N (Ω) |\n| --- | --- | --- | --- | --- | --- | --- | --- | --- |', '| Fehler L (Ω) | Fehler N (Ω) | Riso Elektronik (MΩ) |\n| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |')
  .replace(/(\| G1 \|[^\n]*\|)$/m, '$1 0,15 |'), 'Riso Elektronik gibt es nur bei einem RCD oder RCBO Typ B oder B+');

// sim-24l: Messwerte des RCD-Tests je Prüfstromform. Ohne Angabe gelten die
// Standardwerte (AC 60 % IΔN und 22 ms, DC bei Typ B/B+ 58 mA und 25 ms).
const RCD_MESS_SPALTEN = '| Fehler L (Ω) | Fehler N (Ω) | Imess AC (mA) | tA AC (ms) | Imess DC (mA) | tA DC (ms) |\n| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |';
const mitRcdMesswerten = (text, werte) => text
  .replace('| Fehler L (Ω) | Fehler N (Ω) |\n| --- | --- | --- | --- | --- | --- | --- | --- | --- |', RCD_MESS_SPALTEN)
  .replace(/(\| G1 \|[^\n]*\|)$/m, `$1 ${werte.join(' | ')} |`);

pruefe('RCD-Messwerte (sim-24l): Standard bei Typ B, AC und DC in bauteile.md und anlage.json', () => {
  const ergebnis = erzeuge(baueAnforderung({ gruppen: [{ id: 'G1', rcdPole: 2, typ: 'B' }], stromkreise: [{ name: 'SK1', gruppe: 'G1', phase: 'L1' }] }));
  const rcd = ergebnis.anlage.hutschienen[0].gruppen[0].rcd;
  bedingung(`${rcd.iA}/${rcd.tA}/${rcd.iA_dc}/${rcd.tA_dc}` === '18/22/58/25', `RCD: ${rcd.iA}/${rcd.tA}/${rcd.iA_dc}/${rcd.tA_dc}`);
});

pruefe('RCD-Messwerte (sim-24l): angegebene Werte mit Komma, Typ A ohne Gleichstromwerte', () => {
  const b = erzeuge(mitRcdMesswerten(baueAnforderung({ gruppen: [{ id: 'G1', rcdPole: 2, typ: 'B+' }], stromkreise: [{ name: 'SK1', gruppe: 'G1', phase: 'L1' }] }), ['20', '24,5', '45', '30'])).anlage.hutschienen[0].gruppen[0].rcd;
  bedingung(`${b.iA}/${b.tA}/${b.iA_dc}/${b.tA_dc}` === '20/24.5/45/30', `Typ B+: ${b.iA}/${b.tA}/${b.iA_dc}/${b.tA_dc}`);
  const a = erzeuge(mitRcdMesswerten(baueAnforderung({ gruppen: [{ id: 'G1', rcdPole: 2 }], stromkreise: [{ name: 'SK1', gruppe: 'G1', phase: 'L1' }] }), ['21', '', '', ''])).anlage.hutschienen[0].gruppen[0].rcd;
  bedingung(a.iA === 21 && a.tA === 22 && !('iA_dc' in a), `Typ A: ${JSON.stringify({ iA: a.iA, tA: a.tA, iA_dc: a.iA_dc })}`);
});

lehntAb('Imess DC an einem RCD Typ A (sim-24l)', mitRcdMesswerten(baueAnforderung({ gruppen: [{ id: 'G1', rcdPole: 2 }], stromkreise: [{ name: 'SK1', gruppe: 'G1', phase: 'L1' }] }), ['', '', '58', '']),
  'Imess DC (mA) gibt es nur bei einem RCD Typ B oder B+');
lehntAb('tA AC keine Zahl (sim-24l)', mitRcdMesswerten(baueAnforderung({ gruppen: [{ id: 'G1', rcdPole: 2, typ: 'B' }], stromkreise: [{ name: 'SK1', gruppe: 'G1', phase: 'L1' }] }), ['', 'schnell', '', '']),
  'tA AC (ms) "schnell" ungültig');

// sim-iw3: Prüftaste defekt je Gruppe, nur mit RCD.
const mitPruefTasteDefekt = (text, wert) => text
  .replace('| Fehler L (Ω) | Fehler N (Ω) |\n| --- | --- | --- | --- | --- | --- | --- | --- | --- |', '| Fehler L (Ω) | Fehler N (Ω) | Prüftaste defekt (ja/nein) |\n| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |')
  .replace(/(\| G1 \|[^\n]*\|)$/m, `$1 ${wert} |`);

pruefe('Prüftaste defekt (sim-iw3): ja landet als prueftaste_defekt in anlage.json, leer nicht', () => {
  const text = baueAnforderung({ gruppen: [{ id: 'G1', rcdPole: 2 }], stromkreise: [{ name: 'SK1', gruppe: 'G1', phase: 'L1' }] });
  bedingung(erzeuge(mitPruefTasteDefekt(text, 'ja')).anlage.hutschienen[0].gruppen[0].rcd.prueftaste_defekt === true, 'ja');
  bedingung(!('prueftaste_defekt' in erzeuge(mitPruefTasteDefekt(text, '')).anlage.hutschienen[0].gruppen[0].rcd), 'leer');
});

lehntAb('Prüftaste defekt ungültig (sim-iw3)', mitPruefTasteDefekt(baueAnforderung({ gruppen: [{ id: 'G1', rcdPole: 2 }], stromkreise: [{ name: 'SK1', gruppe: 'G1', phase: 'L1' }] }), 'vielleicht'),
  'Prüftaste defekt "vielleicht" ungültig');
lehntAb('Prüftaste defekt ohne RCD (sim-iw3)', mitPruefTasteDefekt(baueAnforderung({ gruppen: [{ id: 'G1', rcdPole: 'ohne' }], stromkreise: [{ name: 'SK1', gruppe: 'G1', phase: 'L1' }] }), 'ja'),
  'Prüftaste defekt gibt es nur bei einem RCD');

lehntAb('AFDD an einem 3-poligen LS (sim-i4f)', baueAnforderung({
  gruppen: [{ id: 'G1', rcdPole: 4, nennstrom: 63 }],
  stromkreise: [{ name: 'SK1', gruppe: 'G1', lsPole: 3, endstelle: 'Drehstromsteckdose', afdd: 'ja' }]
}), 'AFDD gibt es nur bei einem 1-poligen LS');

lehntAb('AFDD in einer Gruppe ohne RCD (sim-i4f)', baueAnforderung({
  gruppen: [{ id: 'G1', rcdPole: 'ohne' }],
  stromkreise: [{ name: 'SK1', gruppe: 'G1', phase: 'L1', afdd: 'ja' }]
}), 'AFDD nur in einer Gruppe mit RCD');

lehntAb('AFDD mit ungültigem Wert (sim-i4f)', baueAnforderung({
  gruppen: [{ id: 'G1', rcdPole: 2 }],
  stromkreise: [{ name: 'SK1', gruppe: 'G1', phase: 'L1', afdd: 'vielleicht' }]
}), 'AFDD "vielleicht" ungültig');

lehntAb('2-poliger RCD mit drei LS', baueAnforderung({
  gruppen: [{ id: 'G1', rcdPole: 2 }],
  stromkreise: ['SK1', 'SK2', 'SK3'].map((name) => ({ name, gruppe: 'G1', phase: 'L1', lsA: 10 }))
}), 'höchstens 2 LS');

lehntAb('RCD-Nennstrom nicht größer als der LS', baueAnforderung({
  gruppen: [{ id: 'G1', rcdPole: 2, nennstrom: 16 }],
  stromkreise: [{ name: 'SK1', gruppe: 'G1', phase: 'L1', lsA: 16 }]
}), 'RCD-Nennstrom');

lehntAb('unbekannte Gruppe', baueAnforderung({
  gruppen: [{ id: 'G1', rcdPole: 2 }],
  stromkreise: [{ name: 'SK1', gruppe: 'G9', phase: 'L1' }]
}), 'Gruppe "G9" existiert nicht');

lehntAb('ungültiger RCD-Typ', baueAnforderung({
  gruppen: [{ id: 'G1', rcdPole: 2, typ: 'X' }],
  stromkreise: [{ name: 'SK1', gruppe: 'G1', phase: 'L1' }]
}), 'RCD Typ "X" ungültig');

lehntAb('4-poliger RCD ohne Stromkreise auf allen Phasen', baueAnforderung({
  gruppen: [{ id: 'G1', rcdPole: 4, nennstrom: 63 }],
  stromkreise: [{ name: 'SK1', gruppe: 'G1', phase: 'L1' }]
}), 'L1, L2 und L3');

lehntAb('Steckdose an dreiphasigem LS', baueAnforderung({
  gruppen: [{ id: 'G1', rcdPole: 4, nennstrom: 63 }],
  stromkreise: [{ name: 'SK1', gruppe: 'G1', lsPole: 3, endstelle: 'Steckdose' }]
}), 'passt nicht zu einem 3-poligen LS');

lehntAb('Phase L2 bei 2-poligem Hauptschalter', baueAnforderung({
  hsPole: 2,
  gruppen: [{ id: 'G1', rcdPole: 2 }],
  stromkreise: [{ name: 'SK1', gruppe: 'G1', phase: 'L2' }]
}), 'nur Phase L1');

lehntAb('Gruppe ohne RCD mit zwei Stromkreisen', baueAnforderung({
  gruppen: [{ id: 'G1', rcdPole: 'ohne' }],
  stromkreise: [{ name: 'SK1', gruppe: 'G1', phase: 'L1' }, { name: 'SK2', gruppe: 'G1', phase: 'L1' }]
}), 'genau einen Stromkreis');

lehntAb('4-poliger RCD mit sieben LS', baueAnforderung({
  gruppen: [{ id: 'G1', rcdPole: 4, nennstrom: 63 }],
  stromkreise: Array.from({ length: 6 }, (_, i) => ({ name: `SK${i + 1}`, gruppe: 'G1', phase: ['L1', 'L2', 'L3'][i % 3], lsPole: 1 }))
    .concat([{ name: 'SK7', gruppe: 'G1', phase: 'L1' }])
}), 'höchstens 6 LS');

lehntAb('Stromkreisname mit führender Null (SK01)', baueAnforderung({
  gruppen: [{ id: 'G1', rcdPole: 2 }],
  stromkreise: [{ name: 'SK01', gruppe: 'G1', phase: 'L1' }]
}), 'ohne führende Null');

lehntAb('LS-Ampere mit angehängtem Text (16abc)', baueAnforderung({
  gruppen: [{ id: 'G1', rcdPole: 2 }],
  stromkreise: [{ name: 'SK1', gruppe: 'G1', phase: 'L1', lsA: '16abc' }]
}), 'LS (A) "null" ungültig');

lehntAb('negativer Fehlerwiderstand', baueAnforderung({
  gruppen: [{ id: 'G1', rcdPole: 2 }],
  stromkreise: [{ name: 'SK1', gruppe: 'G1', phase: 'L1', fehlerL: '-5' }]
}), 'Fehler L (Ω) "-5" ungültig');

lehntAb('Fehlerwiderstand mit Text', baueAnforderung({
  gruppen: [{ id: 'G1', rcdPole: 2 }],
  stromkreise: [{ name: 'SK1', gruppe: 'G1', phase: 'L1', fehlerN: '0,3x' }]
}), 'Fehler N (Ω) "0,3x" ungültig');

lehntAb('zwei Fehlerwerte an einem 3-poligen LS', baueAnforderung({
  gruppen: [{ id: 'G1', rcdPole: 'ohne' }],
  stromkreise: [{ name: 'SK1', gruppe: 'G1', lsPole: 3, endstelle: 'Drehstromsteckdose', fehlerL: '0,1 / 0,2' }]
}), '2 Werte, an dieser Stelle gibt es 3 Außenleiter');

lehntAb('drei Fehlerwerte an einem 1-poligen LS', baueAnforderung({
  gruppen: [{ id: 'G1', rcdPole: 2 }],
  stromkreise: [{ name: 'SK1', gruppe: 'G1', phase: 'L1', fehlerL: '0,1 / 0,2 / 0,3' }]
}), '3 Werte, an dieser Stelle gibt es 1 Außenleiter');

lehntAb('Gruppen-Fehler bei einer Gruppe ohne RCD', baueAnforderung({
  gruppen: [{ id: 'G1', rcdPole: 'ohne', fehlerN: '0,1' }],
  stromkreise: [{ name: 'SK1', gruppe: 'G1', phase: 'L1' }]
}), 'ohne RCD gibt es keinen Gruppen-Fehler');

lehntAb('Fehler Einspeisung je Außenleiter bei 2-poligem Hauptschalter', baueAnforderung({
  hsPole: 2,
  anlage: { 'Fehler Einspeisung L (Ω)': '0,1 / 0 / 0' },
  gruppen: [{ id: 'G1', rcdPole: 2 }],
  stromkreise: [{ name: 'SK1', gruppe: 'G1', phase: 'L1' }]
}), 'Fehler Einspeisung L (Ω) "0,1 / 0 / 0": 3 Werte');

lehntAb('Vorimpedanz 0', baueAnforderung({
  anlage: { 'Vorimpedanz (Ω)': '0' },
  gruppen: [{ id: 'G1', rcdPole: 2 }],
  stromkreise: [{ name: 'SK1', gruppe: 'G1', phase: 'L1' }]
}), 'Vorimpedanz (Ω) "0" ungültig');

// sim-r65: Zi/Zs folgen aus der Anlage, alte Spalten werden nicht still ignoriert.
lehntAb('alte Spalte Zs', baueAnforderung({
  fehlerSpalte: 'Fehler L (Ω) | Fehler N (Ω) | Zs',
  gruppen: [{ id: 'G1', rcdPole: 2 }],
  stromkreise: [{ name: 'SK1', gruppe: 'G1', phase: 'L1' }]
}), 'die Spalten "Zi" und "Zs" entfallen');

lehntAb('alte Spalte Fehler Zuleitung', baueAnforderung({
  fehlerSpalte: 'Fehler Zuleitung (Ω) | Fehler N (Ω)',
  gruppen: [{ id: 'G1', rcdPole: 2 }],
  stromkreise: [{ name: 'SK1', gruppe: 'G1', phase: 'L1' }]
}), 'heißt jetzt "Fehler L (Ω)"');

// Ein unlesbarer RCD-Wert darf nicht still als "ohne RCD" gelten.
lehntAb('unlesbare RCD-Polzahl (abc) wird nicht als "ohne" gelesen', baueAnforderung({
  gruppen: [{ id: 'G1', rcdPole: 'abc' }],
  stromkreise: [{ name: 'SK1', gruppe: 'G1', phase: 'L1' }]
}), 'RCD Pole "abc" ungültig');

// Die Pfadtabelle darf nicht von der Reihenfolge der Kanten abhängen (Graph und Browser liefern sie
// verschieden): weder bei den Abzweigen noch bei der Nummerierung mehrerer Kanten desselben Bauteils.
pruefe('Pfadtabelle ist unabhängig von der Reihenfolge der Kanten', () => {
  const { berechneTabelle } = require('../../tools/pfad_zur_einspeisung.js');
  const kanten = [
    { von: 'N1', nach: 'N2', bauteil: 'RCD1' },
    { von: 'N1', nach: 'N3', bauteil: 'RCD1' },
    { von: 'N1', nach: 'N5', bauteil: 'RCD2' },
    { von: 'N1', nach: 'N6', bauteil: 'RCD3' },
    { von: 'N2', nach: 'N4', bauteil: 'LS1' }
  ];
  const vorwaerts = JSON.stringify(berechneTabelle(kanten, 'N1', 'N4'));
  const rueckwaerts = JSON.stringify(berechneTabelle([...kanten].reverse(), 'N1', 'N4'));
  bedingung(vorwaerts === rueckwaerts, `Tabelle hängt von der Kantenreihenfolge ab:\n${vorwaerts}\n${rueckwaerts}`);
});

// Verdrahtung der eingecheckten, aus Anforderungen erzeugten Anlagen: jeder Pfad Endstelle -> Einspeisung (alle Stromkreise und
// Phasen) muss im Graphen und im gerenderten Schaltkasten gleich sein (headless Browser).
// sim-8as: RCBO (LS mit eingebautem RCD) über RCD Pole = RCBO. Die Gruppe hat
// keinen RCD, der LS schaltet N mit (2-polig bzw. 4-polig) und trägt den
// RCD-Teil mit Typ, Fehlerstrom und Testwerten der Gruppenzeile.
const rcboGruppen = [{ id: 'G1', rcdPole: 'RCBO', nennstrom: '', selektiv: '', abklemmen: '' }, { id: 'G2', rcdPole: 'RCBO', typ: 'B', nennstrom: '', selektiv: '', abklemmen: '' }];
const rcboStromkreise = [
  { name: 'SK1', gruppe: 'G1', phase: 'L2' },
  { name: 'SK2', gruppe: 'G2', lsPole: 3, lsChar: 'C', endstelle: 'Drehstromsteckdose' }
];

pruefe('RCBO (sim-8as): 2- und 4-polig, kein Gruppen-RCD, N über den RCBO, RCD-Teil mit Testwerten, alle Adern erreichbar', () => {
  const ergebnis = erzeuge(baueAnforderung({ gruppen: rcboGruppen, stromkreise: rcboStromkreise }));
  const { anlage, modell } = ergebnis;
  const gruppen = anlage.hutschienen.flatMap((h) => h.gruppen);
  bedingung(gruppen.every((g) => g.rcd === null), 'RCBO-Gruppen haben keinen RCD');
  const [sk1, sk2] = gruppen.flatMap((g) => g.stromkreise);
  bedingung(sk1.ls.polig === 2 && sk1.ls.te === 2 && sk1.phasen.join() === 'L2', `SK1: ${sk1.ls.polig}-polig, ${sk1.ls.te} TE, ${sk1.phasen}`);
  bedingung(sk2.ls.polig === 4 && sk2.ls.te === 4 && sk2.phasen.join() === 'L1,L2,L3', `SK2: ${sk2.ls.polig}-polig, ${sk2.ls.te} TE, ${sk2.phasen}`);
  bedingung(JSON.stringify(sk1.ls.rcbo) === JSON.stringify({ typ: 'A', in_ma: 30, tA: 22, iA: 18, uB: 1 }), `SK1 rcbo ${JSON.stringify(sk1.ls.rcbo)}`);
  bedingung(sk2.ls.rcbo.typ === 'B' && sk2.ls.rcbo.iA_dc === 58 && sk2.ls.rcbo.tA_dc === 25, `SK2 rcbo ${JSON.stringify(sk2.ls.rcbo)}`);
  const nNetz = (sk) => modell.netze.find((n) => n.pins.some((p) => p.pin === `Reihenklemme_N_${sk}.i1`));
  bedingung(nNetz('SK1').pins.some((p) => p.pin === 'LS1.o2'), 'SK1: N-Reihenklemme soll vom RCBO-Ausgang LS1.o2 kommen');
  bedingung(nNetz('SK2').pins.some((p) => p.pin === 'LS2.o4'), 'SK2: N-Reihenklemme soll vom RCBO-Ausgang LS2.o4 kommen');
  pruefeErreichbarkeit(ergebnis);
});

// sim-ckl: Ob der RCD-Test gemacht wird, steht nicht in der Anforderung, es
// folgt aus der Gruppe. Mit RCD oder RCBO ja, ohne RCD nein.
pruefe('RCD-Test aus der Anlage (sim-ckl): mit RCD und mit RCBO ja, ohne RCD nein', () => {
  const ergebnis = erzeuge(baueAnforderung({
    gruppen: [{ id: 'G1', rcdPole: 2 }, { ...rcboGruppen[0], id: 'G2' }, { id: 'G3', rcdPole: 'ohne' }],
    stromkreise: [{ name: 'SK1', gruppe: 'G1', phase: 'L1' }, { name: 'SK2', gruppe: 'G2', phase: 'L2' }, { name: 'SK3', gruppe: 'G3', phase: 'L3' }]
  }));
  const messung = ergebnis.anlage.hutschienen.flatMap((h) => h.gruppen).flatMap((g) => g.stromkreise)
    .map((sk) => `${sk.bezeichnung}:${sk.messungen.rcd}`).sort().join();
  bedingung(messung === 'SK1:true,SK2:true,SK3:false', `messungen.rcd: ${messung}`);
});

lehntAb('RCBO mit RCD-Nennstrom (sim-8as)', baueAnforderung({
  gruppen: [{ ...rcboGruppen[0], nennstrom: 40 }], stromkreise: [rcboStromkreise[0]]
}), 'beim RCBO bleibt RCD Nennstrom (A) leer');

lehntAb('RCBO-Gruppe mit zwei Stromkreisen (sim-8as)', baueAnforderung({
  gruppen: [rcboGruppen[0]], stromkreise: [rcboStromkreise[0], { name: 'SK2', gruppe: 'G1', phase: 'L2' }]
}), 'eine Gruppe mit RCBO darf genau einen Stromkreis haben');

lehntAb('RCBO mit ungültigem RCD-Typ (sim-8as)', baueAnforderung({
  gruppen: [{ ...rcboGruppen[0], typ: 'G' }], stromkreise: [rcboStromkreise[0]]
}), 'RCD Typ "G" des RCBO ungültig');

lehntAb('RCBO mit AFDD (sim-8as)', baueAnforderung({
  gruppen: [rcboGruppen[0]], stromkreise: [{ ...rcboStromkreise[0], afdd: 'ja' }]
}), 'AFDD nur in einer Gruppe mit RCD');

lehntAb('RCBO mit Gruppen-Fehler (sim-8as)', baueAnforderung({
  gruppen: [{ ...rcboGruppen[0], fehlerL: '0,1' }], stromkreise: [rcboStromkreise[0]]
}), 'mit RCBO gibt es keinen Gruppen-Fehler');

// sim-frs: Fehlverdrahtung über Von/Nach. Zwei LS hinter RCD1 teilen sich
// den N-Ausgang (ein Netz); eine Zeile für SK2 trennt genau diesen Zweig ab.
const mitFehlverdrahtung = (text, zeilen) => `${text}
## Fehlverdrahtung

| Von | Nach | Farbe | Querschnitt (mm²) | Kabeltyp |
| --- | --- | --- | --- | --- |
${zeilen.join('\n')}
`;
const zweiLsGleicheGruppe = () => baueAnforderung({
  gruppen: [{ id: 'G1', rcdPole: 2, fehlerN: '0,1' }],
  stromkreise: [{ name: 'SK1', gruppe: 'G1', phase: 'L1' }, { name: 'SK2', gruppe: 'G1', phase: 'L1' }]
});

pruefe('Fehlverdrahtung (sim-frs): Standard-Kabelart H07V-K im Schaltkasten, NYM-J zur Dose und an der Einspeisung', () => {
  const { anlage } = erzeuge(zweiLsGleicheGruppe());
  const sk = anlage.hutschienen[0].gruppen[0].stromkreise[0];
  bedingung(sk.ls.ausgang.leitung.adern.every((a) => a.kabeltyp === 'H07V-K'), `LS-Ausgang ${JSON.stringify(sk.ls.ausgang.leitung.adern)}`);
  bedingung(sk.leitung.typ === 'NYM-J' && sk.leitung.adern.every((a) => a.kabeltyp === 'NYM-J'), `Dose ${JSON.stringify(sk.leitung)}`);
  // Zuleitung an den Einspeiseklemmen NYM-J, von dort zum Hauptschalter Einzeladern.
  bedingung(anlage.l1_klemme.eingang.leitung.adern.every((a) => a.kabeltyp === 'NYM-J'), 'Einspeisung');
  bedingung(anlage.hauptsicherung.eingang.leitung.adern.every((a) => a.kabeltyp === 'H07V-K'), 'Klemme -> Hauptschalter');
});

pruefe('Fehlverdrahtung (sim-frs): gemeinsamer Gruppen-N, nur der Zweig zu SK2 wird 1,5 mm² H07V-U, Gruppen-Fehler N bleibt je Stromkreis einmal', () => {
  const ergebnis = erzeuge(mitFehlverdrahtung(zweiLsGleicheGruppe(), ['| RCD1 N | Reihenklemme SK2 N | | 1,5 | H07V-U |']));
  const { modell, graph } = ergebnis;
  const nNetz = (sk) => modell.netze.find((n) => n.pins.some((p) => p.pin === `Reihenklemme_N_${sk}.i1`));
  bedingung(nNetz('SK2') !== nNetz('SK1'), 'SK2 hat ein eigenes N-Netz');
  bedingung(nNetz('SK2').querschnitt === 1.5 && nNetz('SK2').kabeltyp === 'H07V-U', `SK2 N ${JSON.stringify(nNetz('SK2'))}`);
  bedingung(nNetz('SK1').querschnitt === 2.5 && nNetz('SK1').kabeltyp === 'H07V-K', `SK1 N ${JSON.stringify(nNetz('SK1'))}`);
  bedingung(nNetz('SK2').pins.some((p) => p.pin === 'RCD1.o2') && nNetz('SK1').pins.some((p) => p.pin === 'RCD1.o2'), 'RCD1.o2 an beiden Netzen');
  const nSumme = (sk) => {
    const netz = modell.netze.find((n) => n.pins.some((p) => p.pin === `Endstelle_${sk}.i2`)).id;
    return berechneWiderstand(graph, findePfad(graph, 'N', graph.einspeisung.N, netz));
  };
  for (const sk of ['SK1', 'SK2']) bedingung(Math.abs(nSumme(sk) - 0.1) < 1e-9, `${sk} N: Fehlersumme ${nSumme(sk)}, erwartet 0.1`);
  pruefeErreichbarkeit(ergebnis);
});

pruefe('Fehlverdrahtung (sim-frs): anderer Querschnitt zur Dose macht alle Adern dieses Stromkreises H07V-K, andere Farbe allein lässt NYM', () => {
  const { anlage } = erzeuge(mitFehlverdrahtung(zweiLsGleicheGruppe(), [
    '| Reihenklemme SK1 L | Endstelle SK1 L | | 1,5 | |',
    '| Reihenklemme SK2 L | Endstelle SK2 L | blau | | |'
  ]));
  const [sk1, sk2] = anlage.hutschienen[0].gruppen[0].stromkreise;
  bedingung(sk1.leitung.typ === 'H07V-K' && sk1.leitung.adern.every((a) => a.kabeltyp === 'H07V-K'), `SK1 ${JSON.stringify(sk1.leitung)}`);
  bedingung(sk1.leitung.adern.find((a) => a.funktion === 'L1').querschnitt_mm2 === 1.5, 'SK1 L1 1,5');
  bedingung(sk2.leitung.typ === 'NYM-J' && sk2.leitung.adern.find((a) => a.funktion === 'L1').farbe === 'blau', `SK2 ${JSON.stringify(sk2.leitung)}`);
});

pruefe('Fehlverdrahtung: unbekanntes Ende wird gemeldet (sim-frs)', () => {
  const ergebnis = erzeugeModell(mitFehlverdrahtung(zweiLsGleicheGruppe(), ['| LS9 L | Reihenklemme SK1 L | blau | | |']), tempOrdner(), 'demo_test');
  bedingung(ergebnis.fehler.some((f) => f.includes('Von "LS9 L" nicht gefunden')), JSON.stringify(ergebnis.fehler));
});
lehntAb('Fehlverdrahtung: ungültige Farbe (sim-frs)', mitFehlverdrahtung(zweiLsGleicheGruppe(), ['| LS1 L | Reihenklemme SK1 L | rosa | | |']), 'Farbe "rosa" ungültig');
lehntAb('Fehlverdrahtung: nichts geändert (sim-frs)', mitFehlverdrahtung(zweiLsGleicheGruppe(), ['| LS1 L | Reihenklemme SK1 L | | | |']), 'mindestens Farbe, Querschnitt oder Kabeltyp');

pruefe('Klemmbereich (sim-frs): B20 an Steckdose bekommt 2,5 statt 4 mm², C32 an Herdanschlussdose 4 statt 6 mm²', () => {
  const { anlage } = erzeuge(baueAnforderung({
    gruppen: [{ id: 'G1', rcdPole: 4, nennstrom: 63 }],
    stromkreise: [
      { name: 'SK1', gruppe: 'G1', phase: 'L1', lsA: 20 },
      { name: 'SK2', gruppe: 'G1', lsPole: 3, lsChar: 'C', lsA: 32, endstelle: '5-polige Anschlussdose' },
      { name: 'SK3', gruppe: 'G1', lsPole: 3, lsChar: 'C', lsA: 32, endstelle: 'Drehstromsteckdose' }
    ]
  }));
  const q = (n) => anlage.hutschienen.flatMap((h) => h.gruppen).flatMap((g) => g.stromkreise).find((s) => s.bezeichnung === n).leitung.adern[0].querschnitt_mm2;
  bedingung(q('SK1') === 2.5 && q('SK2') === 4 && q('SK3') === 6, `Querschnitte ${q('SK1')}/${q('SK2')}/${q('SK3')}`);
});

pruefe('Fehlverdrahtung (sim-frs): Querschnitt über dem Klemmbereich der Dose wird abgelehnt', () => {
  const ergebnis = erzeugeModell(mitFehlverdrahtung(zweiLsGleicheGruppe(), ['| Reihenklemme SK1 L | Endstelle SK1 L | | 4 | |']), tempOrdner(), 'demo_test');
  bedingung(ergebnis.fehler.some((f) => f.includes('passt nicht in die Klemme der Dose (Klemmbereich 2,5 mm²)')), JSON.stringify(ergebnis.fehler));
});

pruefe('Fehlverdrahtung (sim-frs, Review Codex): anderer Querschnitt mit Kabeltyp NYM-J abgelehnt, mit H07V-U werden die übrigen Adern H07V-K', () => {
  const nym = erzeugeModell(mitFehlverdrahtung(zweiLsGleicheGruppe(), ['| Reihenklemme SK1 L | Endstelle SK1 L | | 1,5 | NYM-J |']), tempOrdner(), 'demo_test');
  bedingung(nym.fehler.some((f) => f.includes('eine NYM-J hat aber für alle Adern denselben')), JSON.stringify(nym.fehler));
  // Zweitreview Codex: auch über zwei Zeilen, in beiden Reihenfolgen.
  const zeilenNym = ['| Reihenklemme SK1 L | Endstelle SK1 L | | 1,5 | |', '| Reihenklemme SK1 N | Endstelle SK1 N | | | NYM-J |'];
  for (const zeilen of [zeilenNym, [...zeilenNym].reverse()]) {
    const r = erzeugeModell(mitFehlverdrahtung(zweiLsGleicheGruppe(), zeilen), tempOrdner(), 'demo_test');
    bedingung(r.fehler.some((f) => f.includes('Endstelle SK1 N') && f.includes('eine NYM-J hat aber für alle Adern denselben')), `Reihenfolge ${zeilen[0].slice(2, 20)}: ${JSON.stringify(r.fehler)}`);
  }
  const zeilenU = ['| Reihenklemme SK1 N | Endstelle SK1 N | | | H07V-U |', '| Reihenklemme SK1 L | Endstelle SK1 L | | 1,5 | |'];
  const umgekehrt = erzeuge(mitFehlverdrahtung(zweiLsGleicheGruppe(), zeilenU)).anlage.hutschienen[0].gruppen[0].stromkreise[0].leitung.adern;
  bedingung(umgekehrt.map((a) => `${a.funktion}:${a.kabeltyp}`).join(',') === 'L1:H07V-K,N:H07V-U,PE:H07V-K', `H07V-U vor der Querschnittszeile: ${JSON.stringify(umgekehrt)}`);
  const { anlage } = erzeuge(mitFehlverdrahtung(zweiLsGleicheGruppe(), ['| Reihenklemme SK1 L | Endstelle SK1 L | | 1,5 | H07V-U |']));
  const adern = anlage.hutschienen[0].gruppen[0].stromkreise[0].leitung.adern;
  const text = adern.map((a) => `${a.funktion}:${a.kabeltyp}`).join(',');
  bedingung(text === 'L1:H07V-U,N:H07V-K,PE:H07V-K', text);
});

pruefe('Fehlverdrahtung (sim-frs, Drittreview Codex): gleicher Querschnitt wie vorher lässt die NYM-J', () => {
  const { anlage } = erzeuge(mitFehlverdrahtung(zweiLsGleicheGruppe(), ['| Reihenklemme SK1 L | Endstelle SK1 L | | 2,5 | |']));
  const leitung = anlage.hutschienen[0].gruppen[0].stromkreise[0].leitung;
  bedingung(leitung.typ === 'NYM-J' && leitung.adern.every((a) => a.kabeltyp === 'NYM-J'), JSON.stringify(leitung));
});

pruefe('Fehlverdrahtung (sim-asn): alle Adern zur Dose gleich dünner bleibt NYM-J, auch mit Kabeltyp NYM-J', () => {
  const zeilen = ['| Reihenklemme SK1 L | Endstelle SK1 L | | 1,5 | |', '| Reihenklemme SK1 N | Endstelle SK1 N | | 1,5 | |', '| Reihenklemme SK1 PE | Endstelle SK1 PE | | 1,5 | NYM-J |'];
  const ergebnis = erzeugeModell(mitFehlverdrahtung(zweiLsGleicheGruppe(), zeilen), tempOrdner(), 'demo_test');
  bedingung(ergebnis.fehler.length === 0, JSON.stringify(ergebnis.fehler));
  const leitung = erzeuge(mitFehlverdrahtung(zweiLsGleicheGruppe(), zeilen)).anlage.hutschienen[0].gruppen[0].stromkreise[0].leitung;
  bedingung(leitung.typ === 'NYM-J' && leitung.adern.every((a) => a.kabeltyp === 'NYM-J' && a.querschnitt_mm2 === 1.5), JSON.stringify(leitung));
  // Zwei von drei Adern geändert: weiter Einzeladern.
  const teil = erzeuge(mitFehlverdrahtung(zweiLsGleicheGruppe(), zeilen.slice(0, 2))).anlage.hutschienen[0].gruppen[0].stromkreise[0].leitung;
  bedingung(teil.adern.every((a) => a.kabeltyp === 'H07V-K'), JSON.stringify(teil));
});

pruefe('Kabelabzweigkasten (sim-asn): C32 und B35 bekommen 6 mm² NYM-J, 10 mm² passt nicht in die Klemme', () => {
  const text = baueAnforderung({
    gruppen: [{ id: 'G1', rcdPole: 4, nennstrom: 63 }],
    stromkreise: [
      { name: 'SK1', gruppe: 'G1', lsPole: 3, lsChar: 'C', lsA: 32, endstelle: '5-poliger Kabelabzweigkasten' },
      { name: 'SK2', gruppe: 'G1', lsPole: 3, lsChar: 'B', lsA: 35, endstelle: '5-poliger Kabelabzweigkasten' }
    ]
  });
  const { anlage } = erzeuge(text);
  const sks = anlage.hutschienen.flatMap((h) => h.gruppen).flatMap((g) => g.stromkreise);
  bedingung(sks.every((s) => s.endstelle === '5-poliger Kabelabzweigkasten' && s.leitung.typ === 'NYM-J' && s.leitung.adern.every((a) => a.querschnitt_mm2 === 6)), JSON.stringify(sks.map((s) => s.leitung)));
  const zuDick = erzeugeModell(text + '\n## Fehlverdrahtung\n\n| Von | Nach | Farbe | Querschnitt (mm²) | Kabeltyp |\n| --- | --- | --- | --- | --- |\n| Reihenklemme SK1 L1 | Endstelle SK1 L1 | | 10 | |\n', tempOrdner(), 'demo_test');
  bedingung(zuDick.fehler.some((f) => f.includes('Klemmbereich 6 mm²')), JSON.stringify(zuDick.fehler));
});

pruefe('Anschlussdosen immer richtig (sim-frs): andere Farbe zur Anschlussdose abgelehnt, zur Steckdose erlaubt', () => {
  const text = baueAnforderung({
    gruppen: [{ id: 'G1', rcdPole: 2 }],
    stromkreise: [{ name: 'SK1', gruppe: 'G1', phase: 'L1', endstelle: 'Lichtauslass', lsA: 10 }, { name: 'SK2', gruppe: 'G1', phase: 'L1' }]
  });
  const licht = erzeugeModell(mitFehlverdrahtung(text, ['| Reihenklemme SK1 L | Endstelle SK1 L | blau | | |']), tempOrdner(), 'demo_test');
  bedingung(licht.fehler.some((f) => f.includes('an einer Anschlussdose steckt jede Ader in der Klemme ihrer Farbe')), JSON.stringify(licht.fehler));
  erzeuge(mitFehlverdrahtung(text, ['| Reihenklemme SK2 L | Endstelle SK2 L | blau | | |', '| Reihenklemme SK1 L | Endstelle SK1 L | | 1,5 | |']));
});

lehntAb('Drehfeld links an einer 5-poligen Anschlussdose (sim-frs)', baueAnforderung({
  gruppen: [{ id: 'G1', rcdPole: 4, nennstrom: 63 }],
  stromkreise: [{ name: 'SK1', gruppe: 'G1', lsPole: 3, endstelle: '5-polige Anschlussdose', drehfeld: 'links' }]
}), 'Drehfeld links gibt es nur an einer Drehstromsteckdose');

pruefe('Fehlverdrahtung: nicht direkt verbunden, Meldung nennt den Partner (sim-frs)', () => {
  const ergebnis = erzeugeModell(mitFehlverdrahtung(zweiLsGleicheGruppe(), ['| LS1 L | Endstelle SK1 L | blau | | |']), tempOrdner(), 'demo_test');
  bedingung(ergebnis.fehler.some((f) => f.includes('nicht direkt verbunden, LS1.o1 führt zu Reihenklemme_L_SK1.i1')), JSON.stringify(ergebnis.fehler));
});

// --- Hauptverteilung (sim-q8h.16) ---

const VORLAGE_HV = path.join(PROJEKT_ROOT, 'demos', 'anforderung_vorlage_hv.md');
const vorlageHv = () => fs.readFileSync(VORLAGE_HV, 'utf8');
// Ersetzt die Zeile eines Felds der Anlage-Tabelle (nicht die gleichnamige
// Zeile unter "Erlaubte Werte").
const hvFeld = (text, feld, wert) => {
  const ab = text.indexOf('## Anlage');
  const zeile = new RegExp(`^\\| ${feld.replace(/[()]/g, '\\$&')}\\s*\\|[^|\\n]*\\|`, 'm');
  return text.slice(0, ab) + text.slice(ab).replace(zeile, `| ${feld} | ${wert} |`);
};
const HV_GRUPPE = '| G1     | 2        | A       | 30               | 40                | nein     | nein      |              |              |';
const HV_SK1 = '| SK1        | G1     | Steckdose Zählerraum | Steckdose | 1            | 1       | B        | 16     | L1    |              |              |';

pruefe('HV-Vorlage erzeugt dieselbe Anlage wie testcase_15 (ohne Netz-IDs, Name und Bezeichnung)', () => {
  let text = hvFeld(vorlageHv(), 'Vorimpedanz (Ω)', '0,25');
  text = text.replace('| Fehler L (Ω) | Fehler N (Ω) |\n| ------ |', '| Fehler L (Ω) | Fehler N (Ω) | Imess AC (mA) | tA AC (ms) |\n| ------ |')
    .replace('| ------------ | ------------ |\n| G1', '| ------------ | ------------ | --- | --- |\n| G1')
    .replace(HV_GRUPPE, `${HV_GRUPPE} 19 | 24 |`);
  const ergebnis = erzeuge(text);
  const tc15 = JSON.parse(fs.readFileSync(path.join(__dirname, 'testcase_15', 'anlage.json'), 'utf8'));
  const ohneKopf = (a) => ohneNetzIds({ ...a, name: undefined, beschreibung: undefined, bezeichnung: undefined })
    .replace(/,"weitere":\[[^\]]*\]/g, '');
  bedingung(ergebnis.anlage.art === 'hv', 'art ist nicht hv');
  bedingung(ohneKopf(ergebnis.anlage) === ohneKopf(tc15), 'anlage.json weicht von tests/visuell/testcase_15/anlage.json ab');
  pruefeErreichbarkeit(ergebnis);
});

pruefe('HV: Bezeichnung HV Dnn, Adern von der HLAK zum RCD für den SLS bemessen (63 A -> 16 mm²)', () => {
  const ergebnis = erzeugeModell(hvFeld(vorlageHv(), 'SLS (A)', '63'), tempOrdner(), 'demo_77');
  bedingung(ergebnis.fehler.length === 0, ergebnis.fehler.join('; '));
  bedingung(ergebnis.anlage.bezeichnung === 'HV D77', `Bezeichnung ${ergebnis.anlage.bezeichnung}`);
  bedingung(ergebnis.anlage.sls.nennstrom_a === 63, 'SLS-Nennstrom');
  const l1 = ergebnis.anlage.hlak.klemmen.find((k) => k.funktion === 'L1');
  const querschnitte = l1.abgang.leitung.adern.map((a) => `${a.querschnitt_mm2}/${a.kabeltyp}`);
  bedingung(JSON.stringify(querschnitte) === JSON.stringify(['16/NYM-J', '16/H07V-U']), `Abgang L1: ${querschnitte.join(', ')}`);
});

pruefe('HV: 4-poliger RCD mit drei Stromkreisen auf L1/L2/L3, alle Adern erreichbar, drei Steckdosen', () => {
  const text = vorlageHv().replace(HV_GRUPPE, HV_GRUPPE.replace('| 2        |', '| 4        |'))
    .replace(HV_SK1, [HV_SK1, HV_SK1.replace('SK1 ', 'SK2 ').replace('| 16     | L1 ', '| 10     | L2 '), HV_SK1.replace('SK1 ', 'SK3 ').replace('| L1 ', '| L3 ')].join('\n'));
  const ergebnis = erzeuge(text);
  pruefeErreichbarkeit(ergebnis);
  const gruppe = ergebnis.anlage.hutschienen[0].gruppen[0];
  bedingung(gruppe.rcd.polig === 4 && gruppe.stromkreise.length === 3, 'RCD 4-polig mit drei LS');
  bedingung(JSON.stringify(ergebnis.anlage.steckdosen_platzierung.flat().map((d) => d.sk)) === JSON.stringify(['SK1', 'SK2', 'SK3']), 'drei Steckdosen platziert');
});

pruefe('HV: Anforderung mit UV-Angaben oder zu vielen Stromkreisen wird abgelehnt', () => {
  const faelle = [
    [hvFeld(vorlageHv(), 'SLS Charakteristik', 'B'), 'SLS Charakteristik'],
    [hvFeld(vorlageHv(), 'Zählerbefestigung', 'Stecker'), 'Zählerbefestigung'],
    [hvFeld(vorlageHv(), 'Netzform', 'TT'), 'Netzform'],
    [vorlageHv().replace('| Vorimpedanz (Ω)', '| Hauptschalter Pole | 3 |\n| Vorimpedanz (Ω)'), 'Hauptschalter'],
    [vorlageHv().replace('| Vorimpedanz (Ω)', '| Hauptschalter (A) | 63 |\n| Vorimpedanz (Ω)'), 'Hauptschalter (A)'],
    [vorlageHv().replace(HV_SK1, HV_SK1.replace('| 16     |', '| 63     |')), 'größer sein als der SLS'],
    [vorlageHv().replace(HV_SK1, HV_SK1.replace('| 1       | B ', '| 3       | B ')), 'LS Pole'],
    [vorlageHv().replace(HV_SK1, HV_SK1.replace('| Steckdose |', '| Lichtauslass |')), 'Endstelle'],
    [vorlageHv().replace(HV_GRUPPE, `${HV_GRUPPE}\n${HV_GRUPPE.replace('G1 ', 'G2 ')}`), 'genau eine Gruppe'],
    [vorlageHv().replace(HV_GRUPPE, HV_GRUPPE.replace('| 2        |', '| RCBO     |')), 'RCD Pole'],
    [vorlageHv().replace(HV_SK1, [1, 2, 3, 4].map((n) => HV_SK1.replace('SK1 ', `SK${n} `)).join('\n')), '1 bis 3 Stromkreise'],
    [hvFeld(vorlageHv(), 'Art', 'xv'), 'Art "xv"']
  ];
  for (const [text, erwartet] of faelle) {
    const ergebnis = erzeugeModell(text, tempOrdner(), 'demo_test');
    bedingung(ergebnis.fehler.some((f) => f.includes(erwartet)), `"${erwartet}" nicht gemeldet: ${ergebnis.fehler.join('; ') || 'kein Fehler'}`);
  }
});

// sim-xbq: Schaltvermögen. Hängt an die Tabelle, deren Kopf mit `kopf`
// beginnt, eine Spalte an; `werte` je Datenzeile in Reihenfolge (fehlend = leer).
function mitSpalte(text, kopf, spalte, werte) {
  const zeilen = text.split('\n');
  const start = zeilen.findIndex((z) => z.startsWith(kopf));
  if (start < 0) throw new Error(`Tabelle ${kopf} nicht gefunden`);
  zeilen[start] += ` ${spalte} |`;
  zeilen[start + 1] += ' --- |';
  for (let i = start + 2, n = 0; zeilen[i]?.startsWith('|'); i++, n++) zeilen[i] += ` ${werte[n] ?? ''} |`;
  return zeilen.join('\n');
}
const schaltvermoegenModell = (text) => {
  const ordner = tempOrdner();
  const ergebnis = erzeugeModell(text, ordner, 'demo_test');
  bedingung(ergebnis.fehler.length === 0, `Anforderung abgelehnt: ${ergebnis.fehler.join('; ')}`);
  const gruppe = ergebnis.anlage.hutschienen.flatMap((h) => h.gruppen ?? [])[0];
  return {
    anlage: ergebnis.anlage,
    rcd: gruppe.rcd?.schaltvermoegen_ka,
    ls: gruppe.stromkreise.map((sk) => sk.ls.schaltvermoegen_ka),
    bauteile: fs.readFileSync(path.join(ordner, 'bauteile.md'), 'utf8')
  };
};

pruefe('Schaltvermögen (sim-xbq): UV ohne Angabe 6 kA an RCD und LS, keine Spalte in bauteile.md, nicht am Hauptschalter', () => {
  const { anlage, rcd, ls, bauteile } = schaltvermoegenModell(baueAnforderung(basis));
  bedingung(rcd === 6 && JSON.stringify(ls) === '[6]', `RCD ${rcd}, LS ${JSON.stringify(ls)}`);
  bedingung(!bauteile.includes('Schaltvermögen'), 'Spalte Schaltvermögen in bauteile.md');
  bedingung(!('schaltvermoegen_ka' in anlage.hauptsicherung), 'Hauptschalter hat ein Schaltvermögen');
});

pruefe('Schaltvermögen (sim-xbq): UV mit Angabe an RCD und LS, auch am RCBO und am LS mit AFDD', () => {
  let text = baueAnforderung({ gruppen: [{ id: 'G1', rcdPole: 2 }, { id: 'G2', rcdPole: 'RCBO', nennstrom: '' }],
    stromkreise: [{ name: 'SK1', gruppe: 'G1', phase: 'L1', afdd: 'ja' }, { name: 'SK2', gruppe: 'G1', phase: 'L1' }, { name: 'SK3', gruppe: 'G2', phase: 'L1' }] });
  text = mitSpalte(text, '| Gruppe |', 'RCD Schaltvermögen (A)', ['10000']);
  text = mitSpalte(text, '| Stromkreis |', 'LS Schaltvermögen (A)', ['25000', '', '10000']);
  const { anlage, bauteile } = schaltvermoegenModell(text);
  const geraete = anlage.hutschienen.flatMap((h) => h.gruppen ?? []).flatMap((g) => [g.rcd, ...g.stromkreise.map((sk) => sk.ls)]).filter(Boolean)
    .map((x) => `${x.name}:${x.schaltvermoegen_ka}`).sort();
  bedingung(JSON.stringify(geraete) === JSON.stringify(['LS1:25', 'LS2:6', 'LS3:10', 'RCD1:10']), JSON.stringify(geraete));
  bedingung(bauteile.includes('| Schaltvermögen |'), 'Spalte Schaltvermögen fehlt in bauteile.md');
});

lehntAb('Schaltvermögen mit ungültigem Wert (sim-xbq)',
  mitSpalte(baueAnforderung(basis), '| Stromkreis |', 'LS Schaltvermögen (A)', ['8000']), 'Schaltvermögen (A) "8000" ungültig');
lehntAb('RCD Schaltvermögen bei einer RCBO-Gruppe (sim-xbq)',
  mitSpalte(baueAnforderung({ gruppen: [{ id: 'G1', rcdPole: 'RCBO', nennstrom: '' }], stromkreise: [{ name: 'SK1', gruppe: 'G1', phase: 'L1' }] }),
    '| Gruppe |', 'RCD Schaltvermögen (A)', ['10000']), 'RCD Schaltvermögen gibt es nur bei einem RCD');
lehntAb('SLS Schaltvermögen in der UV (sim-xbq)',
  baueAnforderung({ ...basis, anlage: { 'SLS Schaltvermögen (A)': '25000' } }), 'SLS Schaltvermögen gibt es nur in der Hauptverteilung');

// Feld SLS Schaltvermögen in der Anlage-Tabelle der HV-Vorlage, direkt nach SLS (A).
const slsSchaltvermoegen = (wert) => hvFeld(vorlageHv(), 'SLS (A)', `50 |\n| SLS Schaltvermögen (A) | ${wert}`);

pruefe('Schaltvermögen (sim-xbq): HV ohne Angabe 10 kA im AAR und 25 kA am SLS, mit Angabe wie angegeben', () => {
  const ohne = schaltvermoegenModell(vorlageHv());
  bedingung(ohne.rcd === 10 && JSON.stringify(ohne.ls) === '[10]' && ohne.anlage.sls.schaltvermoegen_ka === 25,
    `RCD ${ohne.rcd}, LS ${JSON.stringify(ohne.ls)}, SLS ${ohne.anlage.sls.schaltvermoegen_ka}`);
  let text = slsSchaltvermoegen('10000');
  text = mitSpalte(text, '| Stromkreis |', 'LS Schaltvermögen (A)', ['6000']);
  const mit = schaltvermoegenModell(text);
  bedingung(mit.rcd === 10 && JSON.stringify(mit.ls) === '[6]' && mit.anlage.sls.schaltvermoegen_ka === 10,
    `RCD ${mit.rcd}, LS ${JSON.stringify(mit.ls)}, SLS ${mit.anlage.sls.schaltvermoegen_ka}`);
  bedingung(/\| SLS_L1 \|.*\| 10000 \|$/m.test(mit.bauteile), 'SLS_L1 ohne 10000 in bauteile.md');
  const falsch = erzeugeModell(slsSchaltvermoegen('16000'), tempOrdner(), 'demo_test');
  bedingung(falsch.fehler.some((f) => f.includes('Anlage, SLS: Schaltvermögen (A) "16000" ungültig')), falsch.fehler.join('; '));
});

pruefe('HV: demos/demo_25 ist die ausgefüllte HV-Vorlage', () => {
  const demo = fs.readFileSync(path.join(PROJEKT_ROOT, 'demos', 'demo_25', 'anforderung.md'), 'utf8');
  bedingung(demo === vorlageHv().replace('demo_NN', 'demo_25'), 'demo_25/anforderung.md weicht von der Vorlage ab');
});

(async () => {
  const { pruefeVerdrahtung, ermittleDomKanten } = require('../../tools/pfad_zur_einspeisung.js');

  // sim-frs: Ein- und Ausgang eines Pols werden über die Spalte gepaart, nicht
  // über die Farbe; eine absichtlich blaue Außenleiter-Ader bleibt auf L1.
  {
    const name = 'Verdrahtungsprüfung paart Schrauben über die Spalte, Leiter aus dem Netz (blaue Ader als L1, sim-frs)';
    const { chromium } = require('playwright');
    const browser = await chromium.launch();
    try {
      const page = await browser.newPage();
      await page.setContent(`<div id="schaltkasten"><svg>
        <circle data-bauteil="RK" data-farbe="schwarz" data-netz="N1" cx="10" cy="5"></circle>
        <circle data-bauteil="RK" data-farbe="blau" data-netz="N2" cx="10" cy="50"></circle>
        <circle data-bauteil="RK" data-farbe="blau" data-netz="N3" cx="20" cy="5"></circle>
        <circle data-bauteil="RK" data-farbe="blau" data-netz="N4" cx="20" cy="50"></circle>
      </svg></div>`);
      const kanten = await ermittleDomKanten(page, { L1: { knoten: ['N1', 'N2'] }, N: { knoten: ['N3', 'N4'] } });
      const text = kanten.map((k) => `${k.von}-${k.nach}:${k.funktion}`).sort().join(',');
      bedingung(text === 'N1-N2:L1,N3-N4:N', `Kanten ${text}`);
      console.log(`${name}: PASS`);
    } catch (err) {
      console.log(`${name}: FAIL – ${err.message}`);
      alleBestanden = false;
    } finally {
      await browser.close();
    }
  }
  for (const demo of ['testcase_08', 'testcase_10', 'testcase_11', '../../demos/demo_22', 'testcase_15', '../../demos/demo_25']) {
    const name = `Verdrahtung ${path.basename(demo)}: Graph und gerenderter Schaltkasten stimmen für alle Stromkreise überein`;
    try {
      const { abweichungen, geprueft } = await pruefeVerdrahtung(demo);
      bedingung(geprueft > 0, 'keine Pfade geprüft');
      bedingung(abweichungen.length === 0, abweichungen.join('; '));
      console.log(`${name}: PASS (${geprueft} Pfade)`);
    } catch (err) {
      console.log(`${name}: FAIL – ${err.message}`);
      alleBestanden = false;
    }
  }
  process.exit(alleBestanden ? 0 : 1);
})();
