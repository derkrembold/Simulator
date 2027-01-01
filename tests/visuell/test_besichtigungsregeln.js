// Tests für die Besichtigen-Punkte "Auswahl der Betriebsmittel" und "Schutz-
// und Überwachungseinrichtungen" (sim-18i): model/besichtigungsregeln.js und
// der Besichtigen-Schritt in den Fahrplänen. Ohne Browser. Aufruf:
// node tests/visuell/test_besichtigungsregeln.js

const fs = require('fs');
const path = require('path');
const { betriebsmittelBefunde, schutzBefunde, schutzartMangelPunkt } = require('../../model/besichtigungsregeln.js');
const { leitungsBefunde } = require('../../model/leitungsregeln.js');
const { erwarteteKreuze } = require('../../controller/protokoll_check.js');

const ROOT = path.resolve(__dirname, '..', '..');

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

const anlagen = ['tests/visuell', 'demos'].flatMap((ordner) => fs.readdirSync(path.join(ROOT, ordner))
  .map((name) => path.join(ROOT, ordner, name))
  .filter((pfad) => fs.existsSync(path.join(pfad, 'anlage.json'))));
const lies = (pfad) => JSON.parse(fs.readFileSync(pfad, 'utf8'));

// Minimale Anlage: Hauptschalter `hs` A, eine Gruppe mit optionalem RCD.
function anlage({ hs = 40, rcd = 40, stromkreise }) {
  return {
    hauptsicherung: { in: hs },
    hutschienen: [{ gruppen: [{ rcd: rcd ? { name: 'RCD1', nennstrom_a: rcd } : null, stromkreise }] }]
  };
}
const sk = (nr, nennstrom, endstelle = 'Steckdose', phasen = ['L1'], ls = {}) => ({ bezeichnung: `SK${nr}`, endstelle, phasen, ls: { name: `LS${nr}`, in: nennstrom, ...ls } });
const texte = (befunde) => befunde.map((b) => `${b.geraet} ${b.text}`).join(' / ');

pruefe('Auswahl: RCD und LS größer als der Hauptschalter n.i.O., gleich i.O.', () => {
  erwarteGleich(texte(betriebsmittelBefunde(anlage({ hs: 35, rcd: 40, stromkreise: [sk(1, 16)] }))), 'RCD1 40 A größer als der Hauptschalter (35 A)', 'RCD');
  erwarteGleich(texte(betriebsmittelBefunde(anlage({ hs: 40, rcd: 40, stromkreise: [sk(1, 16)] }))), '', 'gleich');
  erwarteGleich(texte(betriebsmittelBefunde(anlage({ hs: 25, rcd: null, stromkreise: [sk(1, 32, 'Lichtauslass')] }))), 'LS1 32 A größer als der Hauptschalter (25 A)', 'LS');
});

pruefe('Auswahl: Steckdose und Drehstromsteckdose ohne RCD n.i.O., mit RCBO oder Lichtauslass i.O.', () => {
  erwarteGleich(texte(betriebsmittelBefunde(anlage({ rcd: null, stromkreise: [sk(1, 16)] }))), 'LS1 SK1 versorgt eine Steckdose ohne RCD', 'Steckdose');
  erwarteGleich(texte(betriebsmittelBefunde(anlage({ rcd: null, stromkreise: [sk(1, 16, 'Drehstromsteckdose', ['L1', 'L2', 'L3'])] }))), 'LS1 SK1 versorgt eine Steckdose ohne RCD', 'CEE');
  erwarteGleich(texte(betriebsmittelBefunde(anlage({ rcd: null, stromkreise: [sk(1, 16, 'Steckdose', ['L1'], { rcbo: { typ: 'A' } })] }))), '', 'RCBO');
  erwarteGleich(texte(betriebsmittelBefunde(anlage({ rcd: null, stromkreise: [sk(1, 10, 'Lichtauslass')] }))), '', 'Licht');
});

pruefe('Schutz: Summe der LS je Außenleiter größer als der RCD n.i.O., gleich i.O., 3-poliger LS zählt auf jedem Außenleiter', () => {
  erwarteGleich(texte(schutzBefunde(anlage({ rcd: 40, stromkreise: [sk(1, 20), sk(2, 20)] }))), '', '40 = 40');
  erwarteGleich(texte(schutzBefunde(anlage({ rcd: 40, stromkreise: [sk(1, 20), sk(2, 25)] }))), 'RCD1 Summe der LS L1 45 A größer als 40 A', '45 > 40');
  erwarteGleich(texte(schutzBefunde(anlage({ rcd: 40, stromkreise: [sk(1, 20, 'Drehstromsteckdose', ['L1', 'L2', 'L3']), sk(2, 16, 'Steckdose', ['L2']), sk(3, 25, 'Steckdose', ['L3'])] }))),
    'RCD1 Summe der LS L3 45 A größer als 40 A', '3-polig');
});

pruefe('Schutz: 3-poliger LS an Herdanschlussdose unter 20 A, LS an Drehstromsteckdose unter 16 A', () => {
  const drei = ['L1', 'L2', 'L3'];
  erwarteGleich(texte(schutzBefunde(anlage({ rcd: 63, stromkreise: [sk(1, 16, '5-polige Anschlussdose', drei), sk(2, 13, 'Drehstromsteckdose', drei)] }))),
    'LS1 16 A an der Herdanschlussdose, mindestens 20 A / LS2 13 A an der Drehstromsteckdose, mindestens 16 A', 'zu klein');
  erwarteGleich(texte(schutzBefunde(anlage({ rcd: 63, stromkreise: [sk(1, 20, '5-polige Anschlussdose', drei), sk(2, 16, 'Drehstromsteckdose', drei)] }))), '', 'genau');
});

pruefe('Auswahl: nötiger Klappdeckel fehlt n.i.O., mit Deckel oder ohne Bedarf i.O. (sim-brg)', () => {
  const mit = (klappdeckel) => ({ ...anlage({ stromkreise: [sk(1, 16)] }), steckdosen_platzierung: [{ row: 1, col: 2, sk: 'SK1', klappdeckel }] });
  erwarteGleich(texte(betriebsmittelBefunde(mit('fehlt'))), 'LS1 SK1 Steckdose Reihe 2 Spalte 3 ohne Klappdeckel (Schutzart)', 'fehlt');
  erwarteGleich(texte(betriebsmittelBefunde(mit(true))), '', 'Deckel da');
  erwarteGleich(texte(betriebsmittelBefunde(mit(undefined))), '', 'nicht nötig');
});

pruefe('Mängel-Punkt Schutzart: jedes Schlüsselwort nennt Schutzart oder Deckel der Dose (sim-brg)', () => {
  const gilt = (...schluesselwoerter) => schutzartMangelPunkt([{ punkt: 'x', schluesselwoerter }]) !== null;
  erwarteGleich(gilt('Schutzart', 'IP44', 'IPX4', 'IP 54', 'spritzwassergeschützt', 'Klappdeckel', 'Dose + Deckel', 'Steckdosen + Deckel', 'Drehstromsteckdose + Deckel'), true, 'passend');
  erwarteGleich([gilt('Abzweigdose + Deckel'), gilt('Schutzart', 'Verteilerdose + Deckel'), gilt('Dose + Deckel Schaltkasten')].join(), 'false,false,false', 'andere Dosen und Deckel (Review Codex)');
  erwarteGleich([gilt('Schutzart', 'Kabel'), gilt('Deckel'), gilt('Steckdose'), gilt(), schutzartMangelPunkt(undefined) !== null].join(), 'false,false,false,false,false', 'unpassend');
});

pruefe('Bestehende Anlagen: keine Befunde zu Auswahl und Schutz (Bestand korrigiert, sim-18i), nur demo_16 ohne Klappdeckel (sim-brg)', () => {
  const mit = anlagen.filter((p) => betriebsmittelBefunde(lies(path.join(p, 'anlage.json'))).length + schutzBefunde(lies(path.join(p, 'anlage.json'))).length > 0);
  erwarteGleich(mit.map((p) => path.basename(p)).join(), 'demo_16', 'Anlagen');
  const demo16 = lies(path.join(ROOT, 'demos/demo_16/anlage.json'));
  erwarteGleich(texte(schutzBefunde(demo16)), '', 'demo_16 Schutz');
  erwarteGleich(betriebsmittelBefunde(demo16).map((b) => b.text).join(' / '),
    'SK2 Steckdose Reihe 2 Spalte 2 ohne Klappdeckel (Schutzart) / SK4 Steckdose Reihe 6 Spalte 1 ohne Klappdeckel (Schutzart)', 'demo_16 Auswahl');
});

pruefe('Fahrpläne kreuzen Auswahl, Kabel und Schutz an: n.i.O. genau bei Befunden, sonst i.O.', () => {
  for (const pfad of anlagen.filter((p) => fs.existsSync(path.join(p, 'fahrplan.json')))) {
    const a = lies(path.join(pfad, 'anlage.json'));
    const kreuze = erwarteteKreuze(lies(path.join(pfad, 'fahrplan.json')));
    const soll = (liste) => (liste.length > 0 ? 'n.i.O.' : 'i.O.');
    erwarteGleich(kreuze['Auswahl der Betriebsmittel'], soll(betriebsmittelBefunde(a)), `${path.basename(pfad)} Auswahl`);
    erwarteGleich(kreuze['Kabel, Leitungen, Stromschienen'], soll(leitungsBefunde(a)), `${path.basename(pfad)} Kabel`);
    erwarteGleich(kreuze['Schutz- und Überwachungseinrichtungen'], soll(schutzBefunde(a)), `${path.basename(pfad)} Schutz`);
  }
});

// Hauptverteilung (sim-q8h.13): SLS statt Hauptschalter.
function hvAnlage({ charakteristik = 'E', nennstrom = 35, stromkreise = [] } = {}) {
  return { art: 'hv', sls: { name: 'SLS', charakteristik, nennstrom_a: nennstrom }, hutschienen: [{ gruppen: [{ rcd: { name: 'RCD1', nennstrom_a: 40 }, stromkreise }] }] };
}

pruefe('HV: SLS-Charakteristik E und Cs i.O., andere n.i.O.', () => {
  erwarteGleich(texte(betriebsmittelBefunde(hvAnlage({ charakteristik: 'E', nennstrom: 40 }))), '', 'E');
  erwarteGleich(texte(betriebsmittelBefunde(hvAnlage({ charakteristik: 'Cs', nennstrom: 40 }))), '', 'Cs');
  erwarteGleich(texte(betriebsmittelBefunde(hvAnlage({ charakteristik: 'B', nennstrom: 40 }))), 'SLS Charakteristik B, zulässig sind E und Cs', 'B');
  erwarteGleich(texte(betriebsmittelBefunde(lies(path.join(ROOT, 'tests', 'visuell', 'testcase_14', 'anlage.json')))), '', 'testcase_14');
});

pruefe('HV: LS größer als der SLS n.i.O., RCD größer als der SLS i.O., ohne SLS kein Vergleich', () => {
  erwarteGleich(texte(betriebsmittelBefunde(hvAnlage({ nennstrom: 35, stromkreise: [sk(1, 16)] }))), '', 'RCD 40 A hinter SLS 35 A');
  erwarteGleich(texte(betriebsmittelBefunde(hvAnlage({ nennstrom: 63, stromkreise: [sk(1, 16)] }))), '', '63 A');
  erwarteGleich(texte(betriebsmittelBefunde(hvAnlage({ nennstrom: 40, stromkreise: [sk(1, 50, 'Lichtauslass')] }))), 'LS1 50 A größer als der SLS (40 A)', 'LS');
  const ohne = hvAnlage({ stromkreise: [sk(1, 50, 'Lichtauslass')] });
  delete ohne.sls;
  erwarteGleich(texte(betriebsmittelBefunde(ohne)), '', 'ohne SLS');
});

pruefe('HV: RCD kleiner als der Bemessungsstrom seines LS n.i.O. (Summenregel)', () => {
  const anlage = hvAnlage({ nennstrom: 63, stromkreise: [sk(1, 50, 'Lichtauslass')] });
  erwarteGleich(texte(schutzBefunde(anlage)), 'RCD1 Summe der LS L1 50 A größer als 40 A', 'LS 50 A hinter RCD 40 A');
  erwarteGleich(texte(schutzBefunde(hvAnlage({ nennstrom: 63, stromkreise: [sk(1, 40, 'Lichtauslass')] }))), '', 'gleich');
});

process.exit(alleBestanden ? 0 : 1);
