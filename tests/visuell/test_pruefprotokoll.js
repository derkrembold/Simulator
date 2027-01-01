// Regressionstest für tools/pruefprotokoll_erstellung.js: prüft die von
// berechneProtokoll() gelieferten Messwerte für ALLE Testcases gegen
// unabhängige Referenzwerte, statt nur "läuft ohne Exception durch" zu
// prüfen (das wäre zirkulär - die App würde nur gegen sich selbst
// verglichen). Zwei Referenzquellen:
//   1. bauteile.md (über generate_anlage.js parseBauteile()) - RCD-Werte
//      (iA/tA/uB) sind dort per Definition hinterlegt, nicht aus der
//      Verdrahtung ableitbar, also eine ECHTE unabhängige Erwartung.
//   2. Dokumentierte Zi-Werte je Außenleiter für testcase_05 SK1
//      (docs/KONZEPT.md, "3-poliger LS": dieselben Werte wie testcase_04s
//      drei einpolige Stromkreise) - sichert ab, dass wirklich jeder
//      Außenleiter gemessen wird und nicht dreimal L1.
//   3. Fachliche Grundregeln (Riso ohne Fehler -> immer >999MΩ; Zs/Zi/Ik
//      sind positive Zahlen) - kein Soll-Ist-Vergleich möglich, da diese
//      Werte aus der Widerstands-Netzwerk-Berechnung des Graphen kommen und
//      nirgends unabhängig vorgegeben sind (siehe ARCHITEKTUR.md) - hier nur
//      Plausibilitätsprüfung statt exaktem Wert.
//
// Aufruf: node tests/visuell/test_pruefprotokoll.js
const fs = require('fs');
const path = require('path');
const { berechneProtokoll, rcdNummern, leitungsBefundTexte, ungenannteDefektePruefTasten, kleinsterRiso, schlechtesteMessung, schlechtesterWert, messeSchlechtesteEndstelle, groessterRpe, naechsteTrennstelle, SPALTE } = require('../../tools/pruefprotokoll_erstellung.js');
const { parseBauteile, rcdGleichstromStandard, RCD_GLEICHSTROM_TYPEN: GLEICHSTROM_RCD } = require('./generate_anlage.js');

const PROJEKT_ROOT = path.resolve(__dirname, '..', '..');

// testcase_02 bleibt Fixture für billige Einzeltests und wird hier nicht
// vollständig gemessen (sim-unq); Sonderfälle stehen in testcase_10.
const TESTCASES = ['testcase_01', 'testcase_03', 'testcase_04', 'testcase_05', 'testcase_06', 'testcase_08', 'testcase_09', 'testcase_10', 'testcase_11', 'testcase_13'];

// Querschnitt der Zuleitung an der Einspeisung (sim-aon), unabhängig vom
// Code aus den Anlagen abgelesen: testcase_03 führt die Zuleitung direkt
// auf den Hauptschalter (10 mm²), die anderen über Einspeiseklemmen bzw.
// mit 16 mm² auf den Hauptschalter.
const HAUPTLEITUNG_QUERSCHNITT = {
  testcase_01: '16', testcase_03: '10', testcase_04: '16', testcase_05: '16', testcase_06: '16',
  testcase_08: '16', testcase_09: '16', testcase_10: '16', testcase_11: '16', testcase_13: '16'
};

// sim-vdo: Sollwerte für testcase_09, von Hand aus der Fehlertabelle in
// tests/visuell/testcase_09/netzplan.md gerechnet (Vorimpedanz 0,2 Ω).
// Zs = Vorimpedanz + Fehler auf dem L-Pfad, Zi = Zs + Fehler auf dem N-Pfad,
// Zref = Zi am Hauptschalter-Ausgang auf L1.
//   Einspeisung L2 0,1, Einspeisung N 0,05, RCD1 Ausgang N 0,1,
//   RCD2 Ausgang L1 0,15, SK1 N 0,3, SK3 L3 0,2, SK6 L3 0,25, SK6 N 0,3.
const SOLL_FEHLERORTE = {
  testcase_09: {
    // Zs mit PE-Weg (sim-24c): + 0,04 Fehler am PE-Kontakt der Einspeisung.
    hauptleitungZs: { L1: '0,24', L2: '0,34', L3: '0,24' },
    zref: '0,25',
    zi: {
      'SK1 L1': '0,65', 'SK2 L2': '0,45', 'SK3 L3': '0,55', 'SK4 L1': '0,40', 'SK5 L1': '0,40',
      'SK6 L1': '0,55', 'SK6 L2': '0,65', 'SK6 L3': '0,80'
    },
    // SK6 Zs an der Endstelle: + PE Einspeisung 0,04 + Zubringer 0,06 + SK6 PE 0,1.
    zs: { 'SK6 L1': '0,40', 'SK6 L2': '0,50', 'SK6 L3': '0,65' },
    // Rpe Endstelle gegen PE-Klemme: Zubringer 0,06 für alle (PE über die
    // Reihenklemmen-Hutschiene), dazu der eigene PE-Kontakt; der Fehler an
    // der Einspeisung liegt nicht dazwischen.
    rpe: { SK1: '0,26', SK2: '0,06', SK3: '0,06', SK4: '0,06', SK5: '0,06', SK6: '0,16' }
  },
  // sim-8zd: Fehler an einzelnen Dosen (Vorimpedanz 0,14 Ω, sonst keine
  // Fehler). SK1 (RCD): Dose 2 (1-0) N 0,3, Dose 3 (2-0) PE 0,4. SK2 (ohne
  // RCD): Dose 2 (1-1) L2 0,1 und PE 0,2. Schlechtester Wert je Stromkreis:
  // SK1 Zi 0,14 + 0,3 an 1-0, Rpe 0,4 an 2-0; SK2 Zi 0,14 + 0,1 und Zs
  // 0,14 + 0,1 + 0,2, beide an 1-1, Rpe 0,2.
  testcase_13: {
    zi: { 'SK1 L1': '0,44', 'SK2 L2': '0,24' },
    zs: { 'SK2 L2': '0,44' },
    rpe: { SK1: '0,40', SK2: '0,20' },
    orte: { 'SK1 L1 zi': '1-0', 'SK2 L2 zi': '1-1', 'SK2 L2 zs': '1-1' }
  }
};

// Rpe aller Stromkreise eines Testcases, wenn alle denselben Wert haben:
// testcase_10 hat 0,05 Ω am Kontakt des Zubringers, über den der PE aller
// Stromkreise läuft (Reihenklemmen-Hutschiene).
const RPE_ALLE = { testcase_10: '0,05' };

// Sollwerte Zi je Außenleiter, siehe Kopfkommentar Punkt 2.
const ZI_JE_AUSSENLEITER = {
  'testcase_05 SK1': { L1: '0,54', L2: '0,67', L3: '0,63' }
};

// Erwartete Protokollzeile bei Drehstrom: der schlechteste Außenleiter, hier
// L2 mit dem höchsten Zi aus ZI_JE_AUSSENLEITER, samt seinem Ik
// (docs/KONZEPT.md: Isc 309,0A).
const ZEILE_SCHLECHTESTER_WERT = {
  'testcase_05 SK1': { zi: '0,67', ikLn: '309,0' }
};

// Mehrphasige Stromkreise erzeugter Testcases mit Fehlerwiderstand nur auf
// dem ersten Außenleiter (tools/demo_erstellung.js), abgelesen aus
// graph.json: testcase_08 SK4 hat 0,3 Ω auf L1 (N36), L2/L3 fehlerfrei.
const FEHLER_NUR_ERSTER_AUSSENLEITER = ['testcase_08 SK4'];

const anlagen = {};

function alleStromkreiseAus(anlage) {
  return (anlage.hutschienen ?? []).flatMap((h) => (h.gruppen ?? []).flatMap((g) => g.stromkreise));
}

function parseKomma(text) {
  return parseFloat(String(text).replace(',', '.'));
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

function erwarteGleich(tatsaechlich, erwartet, kontext) {
  if (tatsaechlich !== erwartet) {
    throw new Error(`${kontext}: erwarte "${erwartet}", gefunden "${tatsaechlich}"`);
  }
}

function erwarteNahe(tatsaechlich, erwartet, kontext, epsilon = 0.05) {
  if (Number.isNaN(tatsaechlich) || Math.abs(tatsaechlich - erwartet) > epsilon) {
    throw new Error(`${kontext}: erwarte ${erwartet}, gemessen ${tatsaechlich}`);
  }
}

function erwartePositiv(tatsaechlich, kontext) {
  if (Number.isNaN(tatsaechlich) || !(tatsaechlich > 0)) {
    throw new Error(`${kontext}: erwarte eine positive Zahl, gemessen "${tatsaechlich}"`);
  }
}

// berechneProtokoll() misst eine Anlage komplett im Browser und dauert je
// Anlage 10-60 s. Die Anlagen werden deshalb vorab parallel in eigenen
// Kindprozessen berechnet (sim-unq, Testlaufzeit); jeder Kindprozess hat
// eigenen Browser und eigenen Fahrplan-Rekorder. Die Prüfungen laufen danach
// wie bisher nacheinander auf den Ergebnissen.
// Anzahl paralleler Prozesse: aus den Kernen des Rechners (zwei bleiben frei,
// höchstens 4), von Hand überschreibbar mit TEST_PARALLEL=<n>.
const PARALLEL = Number(process.env.TEST_PARALLEL) > 0
  ? Number(process.env.TEST_PARALLEL)
  : Math.max(1, Math.min(4, require('os').cpus().length - 2));

function berechneImKindprozess(name) {
  const os = require('os');
  const { spawn } = require('child_process');
  const datei = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'protokoll-')), 'ergebnis.json');
  const code = `const p = require(${JSON.stringify(path.join(__dirname, '..', '..', 'tools', 'pruefprotokoll_erstellung.js'))});
const m = require(${JSON.stringify(path.join(__dirname, '..', '..', 'tools', 'messgeraet_steuerung.js'))});
p.berechneProtokoll(${JSON.stringify(name)}).then(async (e) => {
  require('fs').writeFileSync(${JSON.stringify(datei)}, JSON.stringify(e));
  await m.beendeTestUmgebungen(); process.exit(0);
}).catch((err) => { console.error(err); process.exit(1); });`;
  return new Promise((resolve, reject) => {
    const kind = spawn(process.execPath, ['-e', code], { stdio: ['ignore', 'ignore', 'pipe'] });
    let fehler = '';
    kind.stderr.on('data', (d) => { fehler += d; });
    kind.on('exit', (rc) => {
      if (rc !== 0) { reject(new Error(`${name}: berechneProtokoll fehlgeschlagen\n${fehler}`)); return; }
      resolve(JSON.parse(fs.readFileSync(datei, 'utf8')));
      fs.rmSync(path.dirname(datei), { recursive: true, force: true });
    });
  });
}

async function berechneAlle(namen) {
  const ergebnisse = {};
  const warteschlange = [...namen];
  await Promise.all(Array.from({ length: PARALLEL }, async () => {
    while (warteschlange.length > 0) {
      const name = warteschlange.shift();
      ergebnisse[name] = await berechneImKindprozess(name);
    }
  }));
  return ergebnisse;
}

async function main() {
  const vorab = await berechneAlle(TESTCASES);

  await pruefe('kleinsterRiso: kleinster endlicher Wert gewinnt, >999 zählt als unendlich', async () => {
    erwarteGleich(kleinsterRiso(['>999', '12,5', '3', '450']), '3', 'gemischte Werte');
    erwarteGleich(kleinsterRiso(['>999', '0,8']), '0,8', 'Komma-Wert');
    erwarteGleich(kleinsterRiso(['>999', '>999']), '>999', 'nur >999');
  });
  await pruefe('schlechtesteMessung: höchstes Z gewinnt, Ik kommt vom selben Außenleiter', async () => {
    const messungen = [
      { phase: 'L1', zi: '0,54', ikLn: '383,3' },
      { phase: 'L2', zi: '0,67', ikLn: '309,0' },
      { phase: 'L3', zi: '0,63', ikLn: '328,6' }
    ];
    const m = schlechtesteMessung(messungen, 'zi');
    erwarteGleich(`${m.phase} ${m.zi} ${m.ikLn}`, 'L2 0,67 309,0', 'schlechtester Außenleiter');
    erwarteGleich(schlechtesteMessung([{ phase: 'L1', zs: '0,5', ik: '460,0' }, { phase: 'L2', zs: '0,5', ik: '460,0' }], 'zs').phase, 'L1', 'Gleichstand');
  });
  await pruefe('schlechtesteMessung: ungültige Messung auf L2/L3 bleibt sichtbar', async () => {
    const zMitStrich = schlechtesteMessung([
      { phase: 'L1', zi: '0,54', ikLn: '383,3' },
      { phase: 'L2', zi: '---', ikLn: '---' },
      { phase: 'L3', zi: '0,63', ikLn: '328,6' }
    ], 'zi');
    erwarteGleich(`${zMitStrich.phase} ${zMitStrich.zi}`, 'L2 ---', 'ungültiges Zi');
    const ikMitStrich = schlechtesteMessung([
      { phase: 'L1', zs: '0,90', ik: '255,6' },
      { phase: 'L2', zs: '0,40', ik: '' },
      { phase: 'L3', zs: '0,60', ik: '383,3' }
    ], 'zs');
    erwarteGleich(`${ikMitStrich.phase} ${ikMitStrich.ik}`, 'L2 ', 'ungültiges Ik');
  });
  await pruefe('schlechtesterWert: größter Wert gewinnt, bei Gleichstand der erste, ungültiger Wert bleibt sichtbar (sim-tie)', async () => {
    erwarteGleich(schlechtesterWert(['16,0', '18,5', '17']), '18,5', 'größter');
    erwarteGleich(schlechtesterWert(['0,9', '0,9'], ['a', 'b']), 'a', 'Gleichstand');
    erwarteGleich(schlechtesterWert(['20,0', '---', '25,0']), '---', 'ungültig');
  });
  await pruefe('messeSchlechtesteEndstelle: alle Endstellen ohne Aufzeichnung, aufgezeichnet nur die schlechteste (sim-tie)', async () => {
    const anlage = { steckdosen_platzierung: [{ row: 0, col: 0, sk: 'SK1' }, { row: 1, col: 0, sk: 'SK1' }, { row: 2, col: 0, sk: 'SK1' }, { row: 0, col: 1, sk: 'SK2' }] };
    const werte = { '0-0': '0,54', '1-0': '0,71', '2-0': '0,60', '0-1': '0,50' };
    const aufrufe = [];
    const messe = async (ort, geraet, endstellen) => {
      aufrufe.push(`${ort} ${typeof geraet.alsJson === 'function' ? 'aufgezeichnet' : 'stumm'} ${endstellen.length}`);
      return { zi: werte[ort], ikLn: '1,0' };
    };
    const m = await messeSchlechtesteEndstelle(anlage, { bezeichnung: 'SK1' }, 'zi', messe);
    erwarteGleich(`${m.endstelle} ${m.zi}`, '1-0 0,71', 'schlechteste Endstelle');
    erwarteGleich(aufrufe.join(' | '), '0-0 stumm 3 | 1-0 stumm 3 | 2-0 stumm 3 | 1-0 aufgezeichnet 3', 'Messungen');
    aufrufe.length = 0;
    const einzeln = await messeSchlechtesteEndstelle(anlage, { bezeichnung: 'SK2' }, 'zi', messe);
    erwarteGleich(`${einzeln.endstelle} ${aufrufe.join(' | ')}`, '0-1 0-1 aufgezeichnet 1', 'eine Endstelle: gleich aufgezeichnet');
    const ohne = await messeSchlechtesteEndstelle({}, { bezeichnung: 'SK1' }, 'zi', messe);
    erwarteGleich(ohne.endstelle, null, 'ohne Platzierung: Abgangsklemmen');
    // Zi und Zs getrennt: an derselben Anlage ist eine andere Endstelle die
    // schlechteste, Ik und ΔU gehören zur gewählten Messung.
    const zi = { '0-0': '0,54', '1-0': '0,71', '2-0': '0,60' };
    const zs = { '0-0': '0,90', '1-0': '0,80', '2-0': '1,10' };
    const voll = async (ort) => ({ zi: zi[ort], ikLn: `Ik-${ort}`, deltaU: `dU-${ort}`, zs: zs[ort], ik: `Ik-${ort}` });
    const mZi = await messeSchlechtesteEndstelle(anlage, { bezeichnung: 'SK1' }, 'zi', voll);
    const mZs = await messeSchlechtesteEndstelle(anlage, { bezeichnung: 'SK1' }, 'zs', voll);
    erwarteGleich(`${mZi.endstelle} ${mZi.zi} ${mZi.ikLn} ${mZi.deltaU}`, '1-0 0,71 Ik-1-0 dU-1-0', 'Zi mit Ik und ΔU derselben Endstelle');
    erwarteGleich(`${mZs.endstelle} ${mZs.zs} ${mZs.ik}`, '2-0 1,10 Ik-2-0', 'Zs mit Ik derselben Endstelle');
  });
  await pruefe('groessterRpe: größter Wert gewinnt, ungültiger Wert bleibt sichtbar', async () => {
    erwarteGleich(groessterRpe(['0,12', '0,40', '0,25']), '0,40', 'größter Wert');
    erwarteGleich(groessterRpe(['0,12', '---']), '---', 'mit ---');
  });
  await pruefe('kleinsterRiso: ungültiger Wert (---) bleibt sichtbar', async () => {
    erwarteGleich(kleinsterRiso(['>999', '---', '2']), '---', 'mit ---');
  });

  // sim-f7j: Ohne RCD ist der LS selbst die Trennstelle. Sonst misst Riso
  // über die Sammelschiene die Elektronik eines RCD Typ B einer anderen
  // Gruppe mit (testcase_08 SK4: 13 MΩ statt >999).
  await pruefe('naechsteTrennstelle: AFDD-LS, Gruppen-RCD, ohne RCD der LS', async () => {
    const ls = (afdd) => ({
      name: 'LS4', afdd,
      eingang: { leitung: { adern: [{ funktion: 'L1', netz: 'N1' }, { funktion: 'L2', netz: 'N2' }, { funktion: 'N', netz: 'N9' }] } }
    });
    const sk = (afdd) => ({ phasen: ['L1', 'L2'], ls: ls(afdd) });
    const text = (t) => `${t.bauteil} ${t.netze.join('/')} ${t.istLeckageQuelle}`;
    erwarteGleich(text(naechsteTrennstelle(sk(false), {}, ['L1', 'N'])), 'LS4 N1 false', 'ohne RCD');
    erwarteGleich(text(naechsteTrennstelle(sk(true), { rcd: { name: 'RCD1', typ: 'A' } }, ['L1', 'L2'])), 'LS4 N1/N2 true', 'AFDD');
    erwarteGleich(text(naechsteTrennstelle(sk(false), { rcd: { name: 'RCD1', typ: 'B' } }, ['L2', 'PE'])), 'RCD1 N2 true', 'RCD Typ B');
  });

  for (const testcase of TESTCASES) {
    const ordner = path.join(__dirname, testcase);
    const { bauteile } = parseBauteile(ordner);
    const { ergebnisse, anlage, zeilen, einspeisung, zuordnung, protokollEintraege, zref, erprobenPunkte, hauptleitungZs, rcdZeilen } = vorab[testcase];
    anlagen[testcase] = anlage;

    // sim-f7j, integriert: testcase_08 (früher demo_08) hat einen Stromkreis
    // ohne RCD (SK4, L1-L3) und auf L1 einen RCD Typ B einer anderen Gruppe
    // (G1). Ohne geöffneten LS ergab Riso auf L1 die 13 MΩ der Typ-B-Elektronik.
    if (testcase === 'testcase_08') {
      await pruefe('testcase_08 SK4 (ohne RCD, RCD Typ B auf derselben Phase): Riso überall >999MΩ', async () => {
        const sk4 = ergebnisse.find((e) => e.sk === 'SK4');
        const nichtUnendlich = sk4.risoMessungen.filter((m) => m.wert !== '>999');
        if (nichtUnendlich.length > 0) throw new Error(`Riso: ${JSON.stringify(nichtUnendlich)}`);
        erwarteGleich(sk4.riso, '>999', 'Riso im Protokoll');
      });
    }

    // sim-0ns: Nr. = F2-n, gezählt wie im Schaltkasten von links oben nach
    // rechts unten (testcase_03 hat zwei Hutschienen, testcase_05 einen LS
    // mit AFDD, der mitzählt). Ein RCBO hat F4-n mit eigener Zählung
    // (sim-8as, testcase_11). Die Nr. der Hauptleitung bleibt leer (sim-8ol).
    await pruefe(`${testcase}: Nr. ist das Kennzeichen F2-n (LS) bzw. F4-n (RCBO) in Schaltkasten-Reihenfolge (sim-0ns, sim-8as)`, async () => {
      const sks = anlage.hutschienen.flatMap((h) => h.gruppen.flatMap((g) => g.stromkreise));
      const art = (sk) => (sk.ls.rcbo ? 'F4' : 'F2');
      erwarteGleich(zeilen.find((z) => z.zeilenIndex === 2).werte[SPALTE.nr], undefined, 'Hauptleitung Nr. leer');
      for (const erg of ergebnisse) {
        const sk = sks.find((s) => s.bezeichnung === erg.sk);
        const n = sks.slice(0, sks.indexOf(sk) + 1).filter((s) => art(s) === art(sk)).length;
        const zeile = zeilen.find((z) => z.zeilenIndex === erg.zeilenIndex);
        erwarteGleich(zeile.werte[SPALTE.nr], `${art(sk)}-${n}`, `${erg.sk} Nr.`);
      }
    });

    // sim-liq: Zref nach dem Hauptschalter = Vorimpedanz (keine Fehler-
    // widerstände vor dem Hauptschalter in den Testcases).
    // sim-lgf: ΔU je Außenleiter = (Zi - Zref) * In / 230 V * 100 und das
    // Erproben-Kreuz "Überprüfung Spannungsfall" passend zum Grenzwert 3,5 %.
    await pruefe(`${testcase}: Spannungsfall je Außenleiter nach Formel, Erproben-Kreuz passend`, async () => {
      const zahl = (w) => parseFloat(String(w).replace(',', '.'));
      const sks = alleStromkreiseAus(anlage);
      const alle = [];
      for (const erg of ergebnisse) {
        const sk = sks.find((s) => s.bezeichnung === erg.sk);
        for (const m of erg.aussenleiter ?? []) {
          const soll = ((zahl(m.zi) - zahl(zref)) * sk.ls.in / 230) * 100;
          if (Math.abs(zahl(m.deltaU) - soll) > 0.011) throw new Error(`${erg.sk} ${m.phase}: ΔU ${m.deltaU}, nach Formel ${soll.toFixed(2)}`);
          alle.push(zahl(m.deltaU));
        }
      }
      const punkt = erprobenPunkte.find((p) => p.punkt === 'Überprüfung Spannungsfall');
      erwarteGleich(punkt?.ergebnis, alle.every((w) => w <= 3.5) ? 'i.O.' : 'n.i.O.', 'Erproben Spannungsfall');
    });

    // sim-aon: Hauptleitung mit Kabel der Einspeisung und Zs je Außenleiter
    // = Vorimpedanz (keine Fehlerwiderstände vor der Einspeisung).
    await pruefe(`${testcase}: Hauptleitung mit Aderanzahl, Querschnitt und Zs = Vorimpedanz plus Fehler Einspeisung`, async () => {
      const soll = (anlage.vorimpedanz_ohm ?? 0.14).toFixed(2).replace('.', ',');
      erwarteGleich(hauptleitungZs.length, anlage.hauptsicherung.polig === 3 ? 3 : 1, 'Anzahl Zs-Messungen');
      const sollJePhase = SOLL_FEHLERORTE[testcase]?.hauptleitungZs;
      for (const m of hauptleitungZs) erwarteGleich(m.zs, sollJePhase?.[m.phase] ?? soll, `Zs ${m.phase}`);
      const zeile = zeilen.find((z) => z.zeilenIndex === 2).werte;
      const dreiphasig = anlage.hauptsicherung.polig === 3;
      erwarteGleich(zeile[SPALTE.kabelAnzahl], dreiphasig ? '5' : '3', 'Aderanzahl');
      erwarteGleich(zeile[SPALTE.kabelQuerschnitt], HAUPTLEITUNG_QUERSCHNITT[testcase], 'Querschnitt');
      const schlechtester = sollJePhase ? Object.values(sollJePhase).sort().pop() : soll;
      erwarteGleich(zeile[SPALTE.zs], schlechtester, 'Zs im Protokoll');
      if (!zeile[SPALTE.ik]) throw new Error('Ik fehlt');
    });

    await pruefe(`${testcase}: Zref am Verteiler = Vorimpedanz plus Fehler Einspeisung`, async () => {
      const soll = (anlage.vorimpedanz_ohm ?? 0.14).toFixed(2).replace('.', ',');
      erwarteGleich(zref, SOLL_FEHLERORTE[testcase]?.zref ?? soll, 'Zref');
    });

    const fehlerorte = SOLL_FEHLERORTE[testcase];
    if (fehlerorte) {
      await pruefe(`${testcase}: Zi und Zs je Außenleiter passen zu den Fehlerorten (sim-vdo)`, async () => {
        for (const erg of ergebnisse) {
          for (const m of erg.aussenleiter ?? []) {
            const schluessel = `${erg.sk} ${m.phase}`;
            if (fehlerorte.zi[schluessel]) erwarteGleich(m.zi, fehlerorte.zi[schluessel], `${schluessel} Zi`);
            if (fehlerorte.zs[schluessel]) erwarteGleich(m.zs, fehlerorte.zs[schluessel], `${schluessel} Zs`);
          }
        }
        for (const erg of ergebnisse) erwarteGleich(erg.rpe, fehlerorte.rpe[erg.sk], `${erg.sk} Rpe`);
        for (const erg of ergebnisse) {
          for (const m of erg.aussenleiter ?? []) {
            for (const groesse of ['zi', 'zs']) {
              const ort = fehlerorte.orte?.[`${erg.sk} ${m.phase} ${groesse}`];
              if (ort) erwarteGleich(m[`${groesse}Ort`], ort, `${erg.sk} ${m.phase} ${groesse} an der Dose mit dem Fehler (sim-8zd)`);
            }
          }
        }
        erwarteGleich(Object.keys(fehlerorte.zi).length + Object.keys(fehlerorte.zs).length,
          ergebnisse.flatMap((e) => (e.aussenleiter ?? []).flatMap((m) => [m.zi, m.zs].filter(Boolean))).length, 'Anzahl geprüfter Werte');
      });
    }

    // RCD Typ B/B+ (sim-24l): je RCD zwei eigene Zeilen F3-n, Wechselstrom mit
    // tA/IA, Gleichstrom mit tA DC/IA DC aus bauteile.md (ohne Spalte der
    // Standard aus generate_anlage.js).
    const gleichstromRcds = [...new Set(ergebnisse.filter((e) => GLEICHSTROM_RCD.includes(e.rcdTyp) && e.messungen.rcd).map((e) => e.rcdName))];
    for (const name of gleichstromRcds) {
      await pruefe(`${testcase}: ${name} hat zwei eigene Zeilen F3-n (RCD) bzw. F4-n (RCBO) mit Wechsel- und Gleichstromwerten (sim-24l, sim-8as)`, async () => {
        const rcd = bauteile.find((b) => b.name === name);
        const typ = rcd.rcbo ?? rcd.typ;
        const kennbuchstabe = rcd.rcbo ? 'F4' : 'F3';
        const eigene = rcdZeilen.filter((z) => z.rcdName === name);
        erwarteGleich(eigene.map((z) => z.art).join('/'), 'AC/DC', `${name} Prüfarten`);
        const dc = rcdGleichstromStandard(rcd.fehlerstrom);
        const soll = { AC: [rcd.iA, rcd.tA], DC: [rcd.iADc ?? dc.iA, rcd.tADc ?? dc.tA] };
        for (const z of eigene) {
          if (!new RegExp(`^${kennbuchstabe}-\\d+$`).test(z.werte.nr)) throw new Error(`${name} ${z.art}: Nr. "${z.werte.nr}" ist kein ${kennbuchstabe}-Kennzeichen`);
          erwarteNahe(parseKomma(z.werte.rcdImess), soll[z.art][0], `${name} ${z.art} Imess`);
          erwarteNahe(parseKomma(z.werte.rcdAuslZeit), soll[z.art][1], `${name} ${z.art} tA`);
          erwarteGleich(z.werte.rcdInArt, `${rcd.nennstrom}/${typ}`, `${name} ${z.art} In/Art`);
        }
        erwarteGleich(eigene[0].werte.nr, eigene[1].werte.nr, `${name} beide Zeilen gleiches Kennzeichen`);
        // sim-tie: hinter jedem LS des RCD je Prüfart gemessen, das Ziel nennt die LS.
        const dahinter = ergebnisse.filter((e) => e.rcdName === name && e.messungen.rcd);
        for (const e of dahinter) erwarteGleich((e.rcdOrte ?? []).map((o) => o.split(' ')[0]).join('/'), 'AC/DC', `${name} hinter ${e.sk} gemessen`);
        if (!rcd.rcbo) {
          const lsKz = dahinter.map((e) => zeilen.find((z) => z.zeilenIndex === e.zeilenIndex).werte[SPALTE.nr]);
          for (const z of eigene) erwarteGleich(z.werte.ziel.includes(`für ${lsKz.join(', ')}:`), true, `${name} ${z.art} Ziel "${z.werte.ziel}" nennt ${lsKz.join(', ')}`);
        }
      });
    }

    // sim-q3h: Prüftaste je RCD und RCBO (sim-8as) gedrückt; jeder löst aus,
    // außer bei prueftaste_defekt (sim-iw3). Erproben "FI-Schutzschalter (RCD)"
    // i.O. nur, wenn alle auslösen; ohne RCD kein Kreuz aus dem Fahrplan.
    await pruefe(`${testcase}: Prüftaste je RCD/RCBO, FI-Schutzschalter (RCD) passend angekreuzt (sim-q3h, sim-iw3, sim-8as)`, async () => {
      const gruppen = anlage.hutschienen.flatMap((h) => h.gruppen);
      const rcds = [...gruppen.filter((g) => g.rcd).map((g) => g.rcd),
        ...gruppen.flatMap((g) => g.stromkreise).filter((sk) => sk.ls.rcbo).map((sk) => ({ name: sk.ls.name, ...sk.ls.rcbo }))];
      const soll = rcds.map((rcd) => `${rcd.name}:${rcd.prueftaste_defekt ? 'nein' : 'ja'}`).sort().join(',');
      erwarteGleich(vorab[testcase].pruefTasten.map((p) => `${p.rcd}:${p.ausgeloest ? 'ja' : 'nein'}`).sort().join(','), soll, 'Prüftasten ausgelöst');
      const punkt = erprobenPunkte.find((p) => p.punkt === 'FI-Schutzschalter (RCD)');
      const erwartet = rcds.length === 0 ? null : rcds.some((rcd) => rcd.prueftaste_defekt) ? 'n.i.O.' : 'i.O.';
      erwarteGleich(punkt?.ergebnis ?? null, erwartet, 'Erproben FI-Schutzschalter (RCD)');
    });

    // sim-nt2: Das Replay trägt genau die Werte ein, die auch in der PDF
    // stehen - außer dem Kabeltyp, der in der Anlage nicht ablesbar ist.
    await pruefe(`${testcase}: Protokoll-Einträge im Fahrplan stimmen mit den PDF-Zeilen überein`, async () => {
      const soll = zeilen.flatMap((z) => Object.entries(z.werte)
        .filter(([spalte]) => Number(spalte) !== SPALTE.kabelTyp)
        .map(([spalte, wert]) => `${z.zeilenIndex}/${spalte}=${wert}`)).sort();
      const ist = protokollEintraege.map((e) => `${e.zeile}/${e.spalte}=${e.wert}`).sort();
      erwarteGleich(ist.join('; '), soll.join('; '), 'Einträge');
    });

    await pruefe(`${testcase}: Stromkreis-Bezeichnung aus LS-Position und Endstellen`, async () => {
      ergebnisse.forEach((erg, i) => {
        const zeile = zeilen.find((z) => z.zeilenIndex === erg.zeilenIndex);
        const ziel = zeile.werte[SPALTE.ziel];
        if (!ziel.startsWith(`LS${i + 1}`)) throw new Error(`${erg.sk}: Bezeichnung "${ziel}" beginnt nicht mit LS${i + 1}`);
        const anzahl = (anlage.steckdosen_platzierung ?? []).filter((p) => p.sk === erg.sk).length;
        // Gemischte Endstellen nennen je Typ eine Anzahl ("2 Steckdosen, 1 Lichtauslass").
        const genannt = (ziel.split(': ')[1] ?? '').split(', ').reduce((summe, teil) => summe + (parseInt(teil, 10) || 0), 0);
        if (anzahl > 0 && genannt !== anzahl) throw new Error(`${erg.sk}: Bezeichnung "${ziel}" nennt nicht ${anzahl} Endstellen`);
      });
    });

    // Erwartete Spannungen im gesunden Netz: 230 V gegen N/PE, 400 V zwischen
    // Außenleitern, 0 V zwischen N und PE.
    const sollSpannung = (paar) => (paar === 'N-PE' ? '0' : /^L\d-L\d$/.test(paar) ? '400' : '230');
    await pruefe(`${testcase}: Spannung an der Einspeisung plausibel`, async () => {
      if (einspeisung.length === 0) throw new Error('keine Messung an der Einspeisung');
      for (const m of einspeisung) erwarteGleich(m.wert, sollSpannung(m.paar), `Einspeisung ${m.paar}`);
    });

    await pruefe(`${testcase}: Zuordnung erkennt jede Endstelle an ihrem LS`, async () => {
      const endstellen = (anlage.steckdosen_platzierung ?? []).length;
      erwarteGleich(zuordnung.length, endstellen, 'Anzahl zugeordneter Endstellen');
      for (const z of zuordnung) {
        erwarteGleich(`${z.vorher}/${z.lsAus}/${z.lsWiederEin}`, '230/0/230', `Endstelle ${z.endstelle} (${z.sk}) vorher/LS aus/LS wieder ein`);
      }
    });

    for (const erg of ergebnisse) {
      await pruefe(`${testcase} ${erg.sk}: Spannungsfreiheit an allen Messstellen nach dem Freischalten`, async () => {
        // Messstellen: Abgangsklemmen (Riso) und jede Endstelle (Rpe).
        const endstellen = (anlage.steckdosen_platzierung ?? []).filter((p) => p.sk === erg.sk).map((p) => `${p.row}-${p.col}`);
        const orte = new Set(erg.spannungsfreiheit.map((m) => m.ort));
        for (const ort of ['Abgangsklemmen', ...endstellen]) {
          if (!orte.has(ort)) throw new Error(`${erg.sk}: keine Prüfung der Spannungsfreiheit an ${ort}`);
        }
        for (const m of erg.spannungsfreiheit) erwarteGleich(m.wert, '0', `${erg.sk} ${m.ort} ${m.paar}`);
      });

      // Rpe über den PE-Graphen (sim-0cf): ohne PE-Kontaktfehler 0,00Ω, mit
      // Kontaktfehlern die Sollwerte aus SOLL_FEHLERORTE (testcase_09).
      await pruefe(`${testcase} ${erg.sk}: Rpe an jeder Endstelle gemessen`, async () => {
        const endstellen = (anlage.steckdosen_platzierung ?? []).filter((p) => p.sk === erg.sk).length;
        erwarteGleich(erg.rpeMessungen.length, Math.max(endstellen, 1), `${erg.sk} Anzahl Rpe-Messungen`);
        erwarteGleich(erg.rpe, SOLL_FEHLERORTE[testcase]?.rpe?.[erg.sk] ?? RPE_ALLE[testcase] ?? '0,00', `${erg.sk} Rpe`);
      });

      await pruefe(`${testcase} ${erg.sk}: Riso Verbraucher ohne ist >999MΩ (kein Isolationsfehler in diesem Testcase)`, async () => {
        erwarteGleich(erg.riso, '>999', `${erg.sk} Riso`);
      });

      await pruefe(`${testcase} ${erg.sk}: Riso je Leiterpaar mit den im Browser gesetzten Sonden gemessen`, async () => {
        const sk = alleStromkreiseAus(anlagen[testcase]).find((s) => s.bezeichnung === erg.sk);
        const netz = (funktion) => sk.leitung.adern.find((a) => a.funktion === funktion).netz;
        // N-PE nach N-Trennung (sim-0cf) zwischen L-PE und L-L.
        const erwartet = [...sk.phasen.map((p) => [p, 'N']), ...sk.phasen.map((p) => [p, 'PE']), ['N', 'PE']];
        for (let i = 0; i < sk.phasen.length; i++) {
          for (let j = i + 1; j < sk.phasen.length; j++) erwartet.push([sk.phasen[i], sk.phasen[j]]);
        }
        // schwarzNetz/blauNetz liest berechneProtokoll() im Browser an den
        // tatsächlich gesetzten Messspitzen ab (platzierteMessspitzen()).
        erwarteGleich(erg.risoMessungen.length, erwartet.length, `${erg.sk} Anzahl Riso-Messungen`);
        erwartet.forEach(([a, b], i) => {
          const m = erg.risoMessungen[i];
          erwarteGleich(`${m.schwarzNetz}/${m.blauNetz}`, `${netz(a)}/${netz(b)}`, `${erg.sk} Riso ${a}-${b} Sonden`);
          erwarteGleich(m.wert, '>999', `${erg.sk} Riso ${a}-${b}`);
        });
      });

      if (erg.rcdName && !GLEICHSTROM_RCD.includes(erg.rcdTyp)) {
        const rcd = bauteile.find((b) => b.name === erg.rcdName);
        await pruefe(`${testcase} ${erg.sk}: RCD-Werte (${erg.rcdName}) stimmen mit bauteile.md überein`, async () => {
          if (!rcd) throw new Error(`${erg.rcdName} nicht in bauteile.md gefunden`);
          erwarteNahe(parseKomma(erg.rcdImess), rcd.iA, `${erg.rcdName} Imess (iA)`);
          erwarteNahe(parseKomma(erg.rcdAuslZeit), rcd.tA, `${erg.rcdName} Auslösezeit (tA)`);
          erwarteNahe(parseKomma(erg.rcdUmess), rcd.uB, `${erg.rcdName} Umess (uB)`);
        });
      }

      // sim-tie: Zi/ΔU und Zs an einer Endstelle des Stromkreises (der mit dem
      // schlechtesten Wert), der RCD-Test an der ersten Endstelle; ohne
      // Endstellen an den Abgangsklemmen.
      await pruefe(`${testcase} ${erg.sk}: Zi/Zs an einer Endstelle, RCD-Test an der ersten Endstelle gemessen (sim-tie)`, async () => {
        const endstellen = (anlage.steckdosen_platzierung ?? []).filter((p) => p.sk === erg.sk).map((p) => `${p.row}-${p.col}`);
        const erwartet = (ort, was) => {
          if (endstellen.length === 0) erwarteGleich(ort, null, `${erg.sk} ${was} an den Abgangsklemmen`);
          else if (!endstellen.includes(ort)) throw new Error(`${erg.sk} ${was}: Messort "${ort}" ist keine Endstelle des Stromkreises (${endstellen.join(', ')})`);
        };
        for (const m of erg.aussenleiter ?? []) {
          erwartet(m.ziOrt, `Zi ${m.phase}`);
          if (!erg.rcdName) erwartet(m.zsOrt, `Zs ${m.phase}`);
        }
        if (erg.rcdOrt !== undefined) erwarteGleich(erg.rcdOrt, endstellen[0] ?? null, `${erg.sk} RCD-Test`);
        for (const o of erg.rcdOrte ?? []) erwarteGleich(o.split(' ')[1], String(endstellen[0] ?? null), `${erg.sk} RCD-Test ${o.split(' ')[0]}`);
      });

      if (erg.zi !== undefined) {
        await pruefe(`${testcase} ${erg.sk}: Zi/Ik(L-N) sind plausible positive Zahlen`, async () => {
          erwartePositiv(parseKomma(erg.zi), `${erg.sk} Zi`);
          erwartePositiv(parseKomma(erg.ikLn), `${erg.sk} Ik(L-N)`);
        });
      }

      {
        await pruefe(`${testcase} ${erg.sk}: Zi/Zs für jeden Außenleiter (${erg.phasen.join('/')}) gemessen`, async () => {
          if (!erg.aussenleiter) throw new Error(`${erg.sk}: keine Messwerte pro Außenleiter geliefert`);
          const gemessen = erg.aussenleiter.map((m) => m.phase).join('/');
          erwarteGleich(gemessen, erg.phasen.join('/'), `${erg.sk} gemessene Außenleiter`);
          for (const m of erg.aussenleiter) {
            erwartePositiv(parseKomma(m.zi), `${erg.sk} ${m.phase} Zi`);
            erwartePositiv(parseKomma(m.ikLn), `${erg.sk} ${m.phase} Ik(L-N)`);
            if (!erg.rcdName) {
              erwartePositiv(parseKomma(m.zs), `${erg.sk} ${m.phase} Zs`);
              erwartePositiv(parseKomma(m.ik), `${erg.sk} ${m.phase} Ik(L-PE)`);
            }
          }
        });
      }

      // Die Protokollzeile (nicht nur `ergebnis`) muss bei mehrphasigen
      // Stromkreisen den schlechtesten Außenleiter zeigen.
      if (erg.aussenleiter?.length > 1) {
        await pruefe(`${testcase} ${erg.sk}: Protokollzeile zeigt den schlechtesten Außenleiter`, async () => {
          const zeile = zeilen.find((z) => z.zeilenIndex === erg.zeilenIndex);
          if (!zeile) throw new Error(`${erg.sk}: keine Protokollzeile gefunden`);
          if (erg.rcdName) {
            const zi = schlechtesteMessung(erg.aussenleiter, 'zi');
            erwarteGleich(`${zeile.werte[SPALTE.zi]} / ${zeile.werte[SPALTE.ikLn]}`, `${zi.zi} / ${zi.ikLn}`, `${erg.sk} Zi/Ik in der Zeile`);
          } else {
            const zs = schlechtesteMessung(erg.aussenleiter, 'zs');
            erwarteGleich(`${zeile.werte[SPALTE.zs]} / ${zeile.werte[SPALTE.ik]}`, `${zs.zs} / ${zs.ik}`, `${erg.sk} Zs/Ik in der Zeile`);
          }
          const fest = ZEILE_SCHLECHTESTER_WERT[`${testcase} ${erg.sk}`];
          if (fest) {
            erwarteGleich(`${zeile.werte[SPALTE.zi]} / ${zeile.werte[SPALTE.ikLn]}`, `${fest.zi} / ${fest.ikLn}`, `${erg.sk} Zi/Ik laut docs/KONZEPT.md`);
          }
        });
      }

      const soll = ZI_JE_AUSSENLEITER[`${testcase} ${erg.sk}`];
      if (soll) {
        await pruefe(`${testcase} ${erg.sk}: Zi je Außenleiter stimmt mit docs/KONZEPT.md überein`, async () => {
          for (const m of erg.aussenleiter) erwarteGleich(m.zi, soll[m.phase], `${erg.sk} ${m.phase} Zi`);
        });
      }

      // Die Fehlertabellen der von Hand gebauten Testcases geben jedem
      // Außenleiter eigene Widerstände. Gleiche Werte auf allen Außenleitern
      // hießen, dass dreimal derselbe Leiter gemessen wurde. Aus einer
      // Anforderung erzeugte Testcases haben den Fehler nur auf dem ersten
      // Außenleiter; welche Stromkreise das betrifft, steht in
      // FEHLER_NUR_ERSTER_AUSSENLEITER.
      const nurErster = FEHLER_NUR_ERSTER_AUSSENLEITER.includes(`${testcase} ${erg.sk}`);
      const erzeugt = fs.existsSync(path.join(ordner, 'anforderung.md'));
      if (erg.aussenleiter?.length > 1 && (nurErster || !erzeugt)) {
        await pruefe(`${testcase} ${erg.sk}: Zi/Zs unterscheiden sich je Außenleiter`, async () => {
          for (const groesse of erg.rcdName ? ['zi'] : ['zi', 'zs']) {
            const werte = erg.aussenleiter.map((m) => m[groesse]);
            if (nurErster) {
              const [erster, ...rest] = werte.map(parseKomma);
              if (!rest.every((w) => erster > w)) throw new Error(`${erg.sk} ${groesse}: erster Außenleiter nicht am höchsten (${werte.join(' / ')})`);
            } else if (new Set(werte).size !== werte.length) {
              throw new Error(`${erg.sk} ${groesse}: gleiche Werte auf mehreren Außenleitern (${werte.join(' / ')})`);
            }
          }
        });
      }

      if (erg.zs !== undefined) {
        await pruefe(`${testcase} ${erg.sk}: Zs/Ik(L-PE) sind plausible positive Zahlen`, async () => {
          erwartePositiv(parseKomma(erg.zs), `${erg.sk} Zs`);
          erwartePositiv(parseKomma(erg.ik), `${erg.sk} Ik(L-PE)`);
        });
      }

      if (GLEICHSTROM_RCD.includes(erg.rcdTyp)) {
        await pruefe(`${testcase} ${erg.sk}: Zeile des Stromkreises ohne RCD-Werte, ${erg.rcdName} ist Typ ${erg.rcdTyp} (sim-24l)`, async () => {
          const zeile = zeilen.find((z) => z.zeilenIndex === erg.zeilenIndex);
          for (const spalte of ['rcdInArt', 'rcdIdn', 'rcdImess', 'rcdAuslZeit', 'rcdUmess']) {
            erwarteGleich(zeile.werte[SPALTE[spalte]] ?? '', '', `${erg.sk} ${spalte} in der Zeile`);
          }
        });
      }

      {
        await pruefe(`${testcase} ${erg.sk}: Protokollzeile enthält ${erg.rcdName ? 'nur Zi/Ik L-N' : 'nur Zs/Ik L-PE'} (sim-1jl)`, async () => {
          const zeile = zeilen.find((z) => z.zeilenIndex === erg.zeilenIndex);
          if (!zeile) throw new Error(`${erg.sk}: keine Protokollzeile gefunden`);
          const [soll, leer] = erg.rcdName ? [['zi', 'ikLn'], ['zs', 'ik']] : [['zs', 'ik'], ['zi', 'ikLn']];
          for (const spalte of soll) erwartePositiv(parseKomma(zeile.werte[SPALTE[spalte]]), `${erg.sk} ${spalte} in der Zeile`);
          for (const spalte of leer) erwarteGleich(zeile.werte[SPALTE[spalte]] ?? '', '', `${erg.sk} ${spalte} in der Zeile`);
        });
      }
    }
  }

  // sim-iw3: testcase_10 RCD2 (F3-1) hat eine defekte Prüftaste, ein
  // Mängel-Punkt nennt sie. Ohne diesen Punkt meldet das Werkzeug den RCD,
  // auch wenn andere Mängel-Punkte da sind (Review Codex).
  await pruefe('Defekte Prüftaste (sim-iw3): Mängel-Punkt nennt RCD2/F3-1, ohne ihn wird RCD2 gemeldet', async () => {
    const anlage = anlagen.testcase_10;
    erwarteGleich(rcdNummern(anlage).get('RCD2'), 1, 'Nummer von RCD2');
    erwarteGleich(ungenannteDefektePruefTasten(anlage).join(','), '', 'mit Mängel-Punkt');
    const ohne = { ...anlage, erwartete_maengel: anlage.erwartete_maengel.filter((p) => p.punkt !== 'RCD Prüftaste') };
    if (ohne.erwartete_maengel.length === 0) throw new Error('testcase_10 soll weitere Mängel-Punkte haben');
    erwarteGleich(ungenannteDefektePruefTasten(ohne).join(','), 'RCD2', 'ohne Mängel-Punkt');
    const nurNummer = { ...ohne, erwartete_maengel: [...ohne.erwartete_maengel, { punkt: 'RCD', schluesselwoerter: ['F3 1'] }] };
    erwarteGleich(ungenannteDefektePruefTasten(nurNummer).join(','), '', 'Kennzeichen F3 1 genügt');
  });

  // sim-14b: Kabel-Befunde stehen mit dem Kennzeichen des LS bzw. RCD im
  // Fahrplan; demo_22 hat Befunde an allen drei Stromkreisen.
  await pruefe('Kabel-Befunde (sim-14b): Kennzeichen von LS und RCD im Text, Hauptleitung mit Namen', async () => {
    const anlage = JSON.parse(fs.readFileSync(path.join(PROJEKT_ROOT, 'demos', 'demo_22', 'anlage.json'), 'utf8'));
    const texte = leitungsBefundTexte(anlage, ['SK1', 'SK2', 'SK3', 'RCD1', 'RCD2', 'Hauptleitung'].map((sk) => ({ sk, ort: 'Ort', text: 'Text' })));
    erwarteGleich(texte.join('; '), 'F2-1 Ort: Text; F2-2 Ort: Text; F2-3 Ort: Text; F3-1 Ort: Text; F3-2 Ort: Text; Hauptleitung Ort: Text', 'Befundtexte');
  });
  await pruefe('Kein eingecheckter Fahrplan enthält [object Object] (sim-14b)', async () => {
    const fahrplaene = ['demos', path.join('tests', 'visuell')].flatMap((ordner) => fs.readdirSync(path.join(PROJEKT_ROOT, ordner))
      .map((name) => path.join(ordner, name, 'fahrplan.json')))
      .filter((datei) => fs.existsSync(path.join(PROJEKT_ROOT, datei)));
    if (!fahrplaene.some((d) => d.includes('demo_22')) || !fahrplaene.some((d) => d.includes('testcase_10'))) throw new Error('Fahrpläne nicht gefunden');
    const kaputt = fahrplaene.filter((datei) => fs.readFileSync(path.join(PROJEKT_ROOT, datei), 'utf8').includes('[object Object]'));
    erwarteGleich(kaputt.join(', '), '', 'Fahrpläne mit [object Object]');
  });

  // testcase_10 'Sonderfälle' (sim-unq, früher demo_18/19/20 einzeln):
  // RCD Typ B 0,15 MΩ und AFDD 0,3 MΩ, Fahrplan klemmt ab (sim-qha); Rpe der
  // Hutschienen: H1 ohne Kontakt, H2 mit eigener PE-Klemme, Reihenklemmen-
  // Hutschiene H4 über den Zubringerfehler 0,05 (sim-kfb); eine Drehstromdose
  // mit vertauschten Außenleitern (sim-wme); Vorimpedanz 1 Ω, damit die
  // C16-Kreise im 2/3-Band liegen (sim-g0o).
  {
    const { ergebnisse, hutschienenRpe, erprobenPunkte, zweiDrittel } = vorab.testcase_10;
    await pruefe('testcase_10: Riso mit Abklemmen überall >999 trotz Elektronik 0,15/0,3 MΩ (sim-qha)', async () => {
      for (const e of ergebnisse) for (const m of e.risoMessungen) erwarteGleich(m.wert, '>999', `${e.sk} ${m.paar}`);
    });
    await pruefe('testcase_10: Rpe der Hutschienen H1 ---, H2 0,00, H4 0,05 (sim-kfb)', async () => {
      erwarteGleich(hutschienenRpe.map((m) => `${m.hutschiene}:${m.wert}`).join(), 'H1:---,H2:0,00,H4:0,05', 'Hutschienen-Rpe');
    });
    await pruefe('testcase_10: Rechtsdrehfeld n.i.O., weil eine Drehstromsteckdose Linksdrehfeld hat (sim-wme)', async () => {
      const punkt = erprobenPunkte.find((p) => p.punkt === 'Rechtsdrehfeld (Drehstromsteckdosen)');
      erwarteGleich(punkt?.ergebnis, 'n.i.O.', 'Erproben Rechtsdrehfeld');
    });
    await pruefe('testcase_10: 2/3-Regel bei Zi 1,00 Ω: Mangel nur an den C16-Kreisen SK1/SK2 (Grenze 0,96 Ω), B-Kreise i.O. (sim-g0o)', async () => {
      erwarteGleich(zweiDrittel.map((m) => `${m.stromkreis}:${m.groesse}:${m.wert}:${m.grenze}:${m.mangel}`).sort().join(' '),
        'SK1:Zi:1,00:0,96:true SK2:Zi:1,00:0,96:true SK3:Zi:1,00:1,92:false SK4:Zi:1,00:1,92:false SK5:Zi:1,00:3,07:false', '2/3-Regel');
    });
  }

  // Hauptverteilung (sim-q8h.15): eingecheckter Fahrplan von testcase_15.
  // Freischalten über alle drei SLS-Pole, Einspeisung an den HLAK-Eingängen
  // ohne Schalten, PE-Bezug an der HLAK für PE, Hauptleitung zur UV 5 x 16.
  await pruefe('testcase_15 (HV): Fahrplan schaltet über den SLS, misst an den HLAK und trägt die Hauptleitung zur UV ein', async () => {
    const fahrplan = JSON.parse(fs.readFileSync(path.join(PROJEKT_ROOT, 'tests', 'visuell', 'testcase_15', 'fahrplan.json'), 'utf8'));
    const abschnitt = (titel) => fahrplan.abschnitte.find((a) => a.titel === titel);
    const hebel = (a) => a.schritte.filter((x) => x.funktion === 'hebelSchalten').map((x) => x.argumente[0]);
    erwarteGleich(JSON.stringify(hebel(abschnitt('Freischalten: SLS aus (alle drei Pole)'))), JSON.stringify(['SLS_L1', 'SLS_L2', 'SLS_L3']), 'Freischalten');
    erwarteGleich(JSON.stringify(hebel(abschnitt('Wiedereinschalten: SLS ein (alle drei Pole)'))), JSON.stringify(['SLS_L1', 'SLS_L2', 'SLS_L3']), 'Wiedereinschalten');
    const einspeisung = abschnitt('Einspeisung L1/N/PE: Spannung prüfen');
    erwarteGleich(hebel(einspeisung).length, 0, 'Einspeisung ohne Schalten');
    erwarteGleich(JSON.stringify(einspeisung.schritte.filter((x) => x.funktion === 'messspitzeSetzen').map((x) => x.argumente[0])),
      JSON.stringify([{ bauteil: 'HLAK_L1', hlakSeite: 'eingang' }, { bauteil: 'HLAK_N', hlakSeite: 'eingang' }, { bauteil: 'HLAK_PE', hlakSeite: 'eingang' }]), 'Messspitzen Einspeisung');
    const ziele = (titel) => abschnitt(titel).schritte.filter((x) => x.funktion === 'messspitzeSetzen').map((x) => x.argumente[0]);
    const abgang = (f) => ({ bauteil: `HLAK_${f}`, hlakSeite: 'abgang' });
    for (const l of ['L1', 'L2', 'L3']) {
      erwarteGleich(JSON.stringify(ziele(`Hauptleitung ${l}: Schleifenimpedanz (Zs)`)), JSON.stringify([abgang(l), abgang('N'), abgang('PE')]), `Messspitzen Zs Hauptleitung ${l}`);
    }
    erwarteGleich(JSON.stringify(ziele('Zref am Verteiler')), JSON.stringify([abgang('L1'), abgang('N'), abgang('PE')]), 'Messspitzen Zref');
    const alle = fahrplan.abschnitte.flatMap((a) => a.schritte);
    if (JSON.stringify(fahrplan).includes('Unterverteilung')) throw new Error('Fahrplan nennt die Unterverteilung');
    if (alle.some((x) => JSON.stringify(x.argumente).includes('PE-Klemme'))) throw new Error('Fahrplan nennt die PE-Klemme der UV');
    if (fahrplan.abschnitte.some((a) => a.titel.includes('Hauptschalter'))) throw new Error('Fahrplan nennt den Hauptschalter');
    const hauptleitung = alle.filter((x) => x.funktion === 'protokollEintragen' && x.argumente[0].zeile === 2).map((x) => `${x.argumente[0].spaltenName}=${x.argumente[1]}`);
    erwarteGleich(hauptleitung.join(', '), 'Leitung Anzahl Adern=5, Leitung Querschnitt (mm²)=16, Zs (Ω)=0,25, Ik L-PE (A)=828,0', 'Zeile Hauptleitung');
  });

  process.exit(alleBestanden ? 0 : 1);
}

main().catch((e) => { console.error(e); process.exit(1); });
