// Tests für die Regeln zu Kabel und Leitungen (sim-frs.2):
// model/leitungsregeln.js und der Besichtigen-Schritt in den Fahrplänen.
// Reine Rechnung auf anlage.json/fahrplan.json, ohne Browser. Aufruf:
// node tests/visuell/test_leitungsregeln.js

const fs = require('fs');
const path = require('path');
const { leitungsBefunde, mindestquerschnitt } = require('../../model/leitungsregeln.js');
const { erwarteteKreuze } = require('../../controller/protokoll_check.js');

const ROOT = path.resolve(__dirname, '..', '..');
const PUNKT = 'Kabel, Leitungen, Stromschienen';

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

function erwarteGleich(ist, soll, kontext) {
  if (ist !== soll) throw new Error(`${kontext}: erwarte ${JSON.stringify(soll)}, gefunden ${JSON.stringify(ist)}`);
}

// Alle Anlagen mit Fahrplan: tests/visuell/testcase_NN und demos/demo_NN.
const anlagen = ['tests/visuell', 'demos'].flatMap((ordner) => fs.readdirSync(path.join(ROOT, ordner))
  .map((name) => path.join(ROOT, ordner, name))
  .filter((pfad) => fs.existsSync(path.join(pfad, 'anlage.json'))));
const lies = (pfad) => JSON.parse(fs.readFileSync(pfad, 'utf8'));

const ader = (funktion, farbe, querschnitt_mm2, netz) => ({ funktion, farbe, querschnitt_mm2, kabeltyp: 'H07V-K', netz });
const leitung = (...adern) => ({ leitung: { typ: 'H07V-K', adern } });

// Ein 1-poliger Stromkreis mit LS `nennstrom`, alles 2,5 mm² und richtig farbig.
function stromkreis(nr, nennstrom, aendern = () => {}) {
  const sk = {
    bezeichnung: `SK${nr}`,
    ls: { name: `LS${nr}`, in: nennstrom, eingang: leitung(ader('L1', 'schwarz', 2.5, `E${nr}`)), ausgang: leitung(ader('L1', 'schwarz', 2.5, `A${nr}`)) },
    reihenklemmen_eingang: { l: [ader('L1', 'schwarz', 2.5, `A${nr}`)], n: ader('N', 'blau', 2.5, `N${nr}`), pe: null },
    leitung: { typ: 'NYM-J', adern: [ader('L1', 'schwarz', 2.5, `X${nr}`), ader('N', 'blau', 2.5, `Y${nr}`), ader('PE', 'gn-ge', 2.5, `Z${nr}`)] }
  };
  aendern(sk);
  return sk;
}
const anlageMit = (...stromkreise) => ({ hutschienen: [{ gruppen: [{ stromkreise }] }] });
const arten = (befunde) => befunde.map((b) => `${b.sk}:${b.art}`).join(',');

pruefe('Mindestquerschnitt je LS-Nennstrom (Praxistabelle)', () => {
  erwarteGleich([6, 16, 20, 25, 32, 35, 40, 50, 63, 80, 100, 125].map(mindestquerschnitt).join(), '1.5,1.5,2.5,4,6,6,6,10,16,25,35,50', 'mm²');
});

pruefe('Richtig verdrahteter Stromkreis B16 mit 2,5 mm²: keine Befunde', () => {
  erwarteGleich(leitungsBefunde(anlageMit(stromkreis(1, 16))).length, 0, 'Befunde');
});

pruefe('B25 an 2,5 mm²: Querschnitt in allen drei Abschnitten, L und N zusammengefasst', () => {
  const befunde = leitungsBefunde(anlageMit(stromkreis(1, 25)));
  erwarteGleich(befunde.map((b) => `${b.ort}: ${b.text}`).join(' / '),
    'Zuleitung zum LS: L1 2,5 mm², bei 25 A mindestens 4 mm² / Schaltkasten LS bis Reihenklemme: L1, N 2,5 mm², bei 25 A mindestens 4 mm² / Leitung zur Endstelle: L1, N 2,5 mm², bei 25 A mindestens 4 mm²', 'Befunde');
});

pruefe('N und PE dünner als L in der Leitung zur Endstelle, N im Schaltkasten', () => {
  const befunde = leitungsBefunde(anlageMit(stromkreis(1, 16, (sk) => {
    sk.leitung.adern[1].querschnitt_mm2 = 1.5;
    sk.leitung.adern[2].querschnitt_mm2 = 1.5;
    sk.reihenklemmen_eingang.n.querschnitt_mm2 = 1.5;
  })));
  erwarteGleich(befunde.map((b) => `${b.ort}: ${b.text}`).join(' / '),
    'Schaltkasten LS bis Reihenklemme: N 1,5 mm² dünner als Außenleiter 2,5 mm² / Leitung zur Endstelle: N, PE 1,5 mm² dünner als Außenleiter 2,5 mm²', 'Befunde');
});

pruefe('Falsche Farbe: L blau, N schwarz, PE blau', () => {
  const befunde = leitungsBefunde(anlageMit(stromkreis(1, 16, (sk) => {
    sk.leitung.adern[0].farbe = 'blau';
    sk.leitung.adern[1].farbe = 'schwarz';
    sk.leitung.adern[2].farbe = 'blau';
  })));
  erwarteGleich(befunde.map((b) => b.text).join(' / '), 'L1, PE hat die Farbe blau / N hat die Farbe schwarz', 'Befunde');
});

pruefe('N am LS-Eingang (AFDD/RCBO): zu dünn, dünner als L und falsche Farbe (Codex-Review)', () => {
  const befunde = leitungsBefunde(anlageMit(stromkreis(1, 20, (sk) => {
    sk.ls.eingang.leitung.adern.push(ader('N', 'schwarz', 1.5, 'EN1'));
  })));
  erwarteGleich(befunde.filter((b) => b.ort === 'Zuleitung zum LS').map((b) => `${b.art}: ${b.text}`).join(' / '),
    'querschnitt: N 1,5 mm², bei 20 A mindestens 2,5 mm² / farbe: N hat die Farbe schwarz / nDuenner: N 1,5 mm² dünner als Außenleiter 2,5 mm²', 'Befunde');
});

pruefe('Gemeinsames Netz (Gruppen-N, 2,5 mm²) misst sich am größten LS: B16 + B20 i.O., B16 + B25 Mangel bei beiden', () => {
  const mitGruppenN = (sk) => { sk.reihenklemmen_eingang.n.netz = 'NG'; };
  erwarteGleich(leitungsBefunde(anlageMit(stromkreis(1, 16, mitGruppenN), stromkreis(2, 20, mitGruppenN))).length, 0, 'B16+B20');
  const befunde = leitungsBefunde(anlageMit(stromkreis(1, 16, mitGruppenN), stromkreis(2, 25, mitGruppenN)));
  erwarteGleich(befunde.filter((b) => b.sk === 'SK1').map((b) => b.text).join(), 'N 2,5 mm², bei 25 A mindestens 4 mm²', 'SK1');
});

// sim-18i: Mindestquerschnitt je Endstelle und Zuleitung.
pruefe('Leitung zur Herdanschlussdose oder Drehstromsteckdose unter 2,5 mm² (sim-18i)', () => {
  const sk = stromkreis(1, 16, (k) => { k.endstelle = '5-polige Anschlussdose'; k.leitung.adern.forEach((a) => { a.querschnitt_mm2 = 1.5; }); k.ls.eingang.leitung.adern[0].querschnitt_mm2 = 1.5; k.ls.ausgang.leitung.adern[0].querschnitt_mm2 = 1.5; k.reihenklemmen_eingang.l[0].querschnitt_mm2 = 1.5; k.reihenklemmen_eingang.n.querschnitt_mm2 = 1.5; });
  erwarteGleich(leitungsBefunde(anlageMit(sk)).map((b) => `${b.ort}: ${b.text}`).join(' / '), 'Leitung zur Endstelle: L1, N, PE 1,5 mm², an dieser Endstelle mindestens 2,5 mm²', 'Befunde');
  erwarteGleich(leitungsBefunde(anlageMit(stromkreis(1, 16, (k) => { k.endstelle = 'Steckdose'; k.leitung.adern.forEach((a) => { a.querschnitt_mm2 = 1.5; }); }))).length, 0, 'Steckdose 1,5 mm² an B16');
});

// sim-asn: Durchlauferhitzer am Kabelabzweigkasten, B35 braucht 6 mm².
pruefe('Kabelabzweigkasten an B35: 6 mm² i.O., 4 mm² Mangel, unter 2,5 mm² auch Endstellen-Minimum (sim-asn)', () => {
  const mit = (q) => stromkreis(1, 35, (k) => {
    k.endstelle = '5-poliger Kabelabzweigkasten';
    k.leitung.adern.forEach((a) => { a.querschnitt_mm2 = q; });
    k.ls.eingang.leitung.adern[0].querschnitt_mm2 = 6;
    k.ls.ausgang.leitung.adern[0].querschnitt_mm2 = 6;
    k.reihenklemmen_eingang.l[0].querschnitt_mm2 = 6;
    k.reihenklemmen_eingang.n.querschnitt_mm2 = 6;
  });
  erwarteGleich(leitungsBefunde(anlageMit(mit(6))).length, 0, '6 mm² an B35');
  erwarteGleich(leitungsBefunde(anlageMit(mit(4))).map((b) => b.ort).join(), 'Leitung zur Endstelle', '4 mm² an B35');
  erwarteGleich(leitungsBefunde(anlageMit(mit(1.5))).some((b) => b.text.includes('an dieser Endstelle mindestens 2,5 mm²')), true, '1,5 mm² am Kasten');
});

pruefe('Zuleitung unter 16 mm², Ader Einspeiseklemme -> Hauptschalter unter 10 mm² (sim-18i)', () => {
  const anlage = anlageMit(stromkreis(1, 16));
  anlage.l_klemme = { eingang: leitung(ader('L1', 'schwarz', 10, 'Z1')), ausgang: leitung(ader('L1', 'schwarz', 6, 'H1')) };
  anlage.hauptsicherung = { eingang: leitung(ader('L1', 'schwarz', 6, 'H1'), ader('N', 'blau', 10, 'Z2')) };
  erwarteGleich(leitungsBefunde(anlage).map((b) => `${b.sk} ${b.ort}: ${b.text}`).join(' / '),
    'Hauptleitung Zuleitung von der Einspeisung: L1, N 10 mm², mindestens 16 mm² / Hauptleitung Einspeiseklemme zum Hauptschalter: L1 6 mm², mindestens 10 mm²', 'Befunde');
});

pruefe('Zuleitung zum RCD dünner als der Mindestquerschnitt für den RCD-Bemessungsstrom (sim-18i, Review Codex)', () => {
  const anlage = anlageMit(stromkreis(1, 16));
  anlage.hutschienen[0].gruppen[0].rcd = { name: 'RCD1', nennstrom_a: 40, eingang: leitung(ader('L1', 'schwarz', 4, 'R1'), ader('N', 'blau', 10, 'R2')) };
  erwarteGleich(leitungsBefunde(anlage).map((b) => `${b.sk} ${b.ort}: ${b.text}`).join(' / '), 'RCD1 Zuleitung zum RCD: L1 4 mm², bei 40 A mindestens 6 mm²', 'Befunde');
  anlage.hutschienen[0].gruppen[0].rcd.eingang.leitung.adern[0].querschnitt_mm2 = 10;
  erwarteGleich(leitungsBefunde(anlage).length, 0, '10 mm² an 40 A');
  // Zweitreview Codex: verschiedene Querschnitte getrennt gemeldet, 80/100 A aus der Tabelle des Tickets.
  anlage.hutschienen[0].gruppen[0].rcd.eingang = leitung(ader('L1', 'schwarz', 4, 'R1'), ader('N', 'blau', 2.5, 'R2'));
  erwarteGleich(leitungsBefunde(anlage).map((b) => b.text).join(' / '), 'L1 4 mm², bei 40 A mindestens 6 mm² / N 2,5 mm², bei 40 A mindestens 6 mm²', 'getrennt');
  for (const [nennstrom, soll] of [[80, '25'], [100, '35']]) {
    anlage.hutschienen[0].gruppen[0].rcd = { name: 'RCD1', nennstrom_a: nennstrom, eingang: leitung(ader('L1', 'schwarz', 16, 'R1')) };
    erwarteGleich(leitungsBefunde(anlage).map((b) => b.text).join(), `L1 16 mm², bei ${nennstrom} A mindestens ${soll} mm²`, `${nennstrom} A`);
  }
});

pruefe('Bestehende Anlagen außer demo_22 und demo_24 haben keine Befunde', () => {
  const mitBefund = anlagen.filter((p) => !['demo_22', 'demo_24'].includes(path.basename(p)) && leitungsBefunde(lies(path.join(p, 'anlage.json'))).length > 0);
  erwarteGleich(mitBefund.map((p) => path.basename(p)).join(), '', 'Anlagen');
});

pruefe('demo_22: SK1 Querschnitt und N dünner, SK2 Farbe, SK3 Querschnitt', () => {
  const befunde = leitungsBefunde(lies(path.join(ROOT, 'demos', 'demo_22', 'anlage.json')));
  erwarteGleich([...new Set(befunde.map((b) => `${b.sk}:${b.art}`))].join(), 'SK1:querschnitt,SK1:nDuenner,SK2:farbe,SK3:querschnitt,SK3:endstelle', 'Arten');
  erwarteGleich(arten(befunde.filter((b) => b.text.startsWith('L1 1,5'))), 'SK3:endstelle,SK3:querschnitt', 'SK3 L1 1,5 mm²');
});

pruefe('demo_24: Durchlauferhitzer am Kabelabzweigkasten, NYM-J 5x4 an B35 zu dünn (sim-asn)', () => {
  const befunde = leitungsBefunde(lies(path.join(ROOT, 'demos', 'demo_24', 'anlage.json')));
  erwarteGleich(befunde.map((b) => `${b.sk}:${b.art}:${b.text}`).join(' / '), 'SK6:querschnitt:L1, L2, L3, N 4 mm², bei 35 A mindestens 6 mm²', 'Befunde');
});

// Hauptverteilung (sim-q8h.13): testcase_14 hat SLS E 35 A und HLAK-Adern mit 16 mm².
const hv = () => lies(path.join(ROOT, 'tests', 'visuell', 'testcase_14', 'anlage.json'));
const hlakAder = (anlage, funktion, seite) => anlage.hlak.klemmen.find((k) => k.funktion === funktion)[seite].leitung.adern[0];

pruefe('HV: HLAK-Adern 16 mm² beim SLS mit 35 A und 63 A i.O.', () => {
  erwarteGleich(leitungsBefunde(hv()).length, 0, '35 A');
  const anlage = hv();
  anlage.sls.nennstrom_a = 63;
  erwarteGleich(leitungsBefunde(anlage).length, 0, '63 A');
});

pruefe('HV: HLAK-Eingang oder -Abgang dünner als der Mindestquerschnitt für den SLS n.i.O., auch PE', () => {
  const anlage = hv();
  anlage.sls.nennstrom_a = 63;
  hlakAder(anlage, 'L2', 'abgang').querschnitt_mm2 = 10;
  hlakAder(anlage, 'PE', 'abgang').querschnitt_mm2 = 10;
  hlakAder(anlage, 'L1', 'eingang').querschnitt_mm2 = 10;
  erwarteGleich(leitungsBefunde(anlage).map((b) => `${b.sk}:${b.ort}:${b.art}:${b.text}`).join(' / '),
    'Hauptleitung:HLAK-Eingang:hlak:L1 10 mm², beim SLS mit 63 A mindestens 16 mm² / Hauptleitung:HLAK-Abgang:hlak:L2, PE 10 mm², beim SLS mit 63 A mindestens 16 mm²', 'Befunde');
  const klein = hv();
  hlakAder(klein, 'N', 'eingang').querschnitt_mm2 = 4;
  erwarteGleich(leitungsBefunde(klein).map((b) => b.text).join(), 'N 4 mm², beim SLS mit 35 A mindestens 6 mm²', '35 A');
});

pruefe('HV testcase_15: Abgang im AAR (10 mm² zum RCD) i.O., PE zur Reihenklemme (2,5 mm²) wird wie in der UV nicht bewertet', () => {
  const anlage = lies(path.join(ROOT, 'tests', 'visuell', 'testcase_15', 'anlage.json'));
  erwarteGleich(leitungsBefunde(anlage).length, 0, 'testcase_15');
  anlage.hlak.klemmen.find((k) => k.funktion === 'L1').abgang.leitung.adern[1].querschnitt_mm2 = 6;
  erwarteGleich(leitungsBefunde(anlage).map((b) => `${b.ort}:${b.text}`).join(), 'HLAK-Abgang:L1 6 mm², beim SLS mit 50 A mindestens 10 mm²', 'L1 zum RCD 6 mm²');
});

pruefe('HV: ohne SLS keine HLAK-Regel, Regel zuleitung gilt nicht', () => {
  const ohneSls = hv();
  delete ohneSls.sls;
  hlakAder(ohneSls, 'L1', 'abgang').querschnitt_mm2 = 1.5;
  erwarteGleich(leitungsBefunde(ohneSls).length, 0, 'ohne SLS');
  const mitKlemme = hv();
  mitKlemme.l_klemme = { eingang: leitung(ader('L1', 'braun', 4, 'X1')), ausgang: leitung() };
  erwarteGleich(leitungsBefunde(mitKlemme).length, 0, 'HV');
  delete mitKlemme.art;
  erwarteGleich(leitungsBefunde(mitKlemme).map((b) => b.art).join(), 'zuleitung', 'UV');
});

pruefe('Fahrpläne kreuzen Kabel, Leitungen an: n.i.O. genau bei Befunden, sonst i.O.', () => {
  for (const pfad of anlagen.filter((p) => fs.existsSync(path.join(p, 'fahrplan.json')))) {
    const soll = leitungsBefunde(lies(path.join(pfad, 'anlage.json'))).length > 0 ? 'n.i.O.' : 'i.O.';
    erwarteGleich(erwarteteKreuze(lies(path.join(pfad, 'fahrplan.json')))[PUNKT], soll, path.basename(pfad));
  }
});

process.exit(alleBestanden ? 0 : 1);
