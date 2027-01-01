// Sollwerte des Prüfprotokolls außerhalb der Messtabelle (sim-0bn), aus
// docs/referenz/Pflichtfelder.md übernommen. Die Messtabelle selbst prüft
// controller/protokoll_check.js gegen die protokollEintragen-Schritte des
// Fahrplans.
//
// `abschnitt` = Titel des Protokoll-Abschnitts (view/protokoll.js), `label`
// = Feld- bzw. Prüfpunkt-Label darin. Arten:
//   fest     - Text muss passen (Vergleich ohne Groß-/Kleinschreibung,
//              Leerzeichen, Satzzeichen; "Straße" = "Str."). `werte` bei
//              mehreren Eingabefeldern in einer Zeile.
//   datum    - aktuelles Datum (T.M.JJJJ, führende Nullen egal)
//   pflicht  - irgendetwas muss drinstehen, Inhalt egal
//   auswahl  - in einer Ankreuz-Gruppe genau diese Option angekreuzt
//   einsAus  - in einer Ankreuz-Gruppe genau eine Option angekreuzt
//   kreuz    - Prüfpunkt-Tabelle: genau eins von i.O./n.i.O. angekreuzt
//   nio      - Prüfpunkt-Tabelle: n.i.O. angekreuzt (und nicht i.O.)
//   angekreuzt - Prüfpunkt-Tabelle mit nur einer Spalte: angekreuzt
//   messgeraet - erste Zeile der Messgeräte-Tabelle, `werte` = [Fabrikat, Typ]
//   zahl     - irgendeine Zahl, Wert egal (Kunden-Nr., Auftrag-Nr.)
//   keinKreuz - Prüfpunkt-Tabelle: weder i.O. noch n.i.O. angekreuzt
//              (Gebäudesystemtechnik: keine eingebaut; Zusätzl. örtl.
//              Potentialausgleich: an der UV nicht vorhanden)
//   option   - eine einzelne Ankreuz-Option der Zeile ist angekreuzt
//   text     - Linien-Tabelle (Seite 2): mindestens eine Zeile ausgefüllt.
//              `punkte` = Schlüssel der erwarteten Punkte ('maengel' oder
//              'beurteilung', siehe erwartetePunkte()): jeder Punkt muss mit
//              mindestens einem seiner Schlüsselwörter im Text stehen.
//   ausAnlage - Text aus anlage.json (`feld`, z.B. bezeichnung = Anlagenbezeichnung,
//              standort = Raum des Verteilers, sim-3jr) muss im Feld stehen,
//              Zusatztext ist erlaubt (Vergleich wie bei fest). Ohne Wert in
//              der Anlage wie pflicht.
//   ortDatumUnterschrift - ein Feld mit Ort (`ort`), heutigem Datum und
//              weiterem Text als Unterschrift (Seite 2, Prüfer). Eine
//              Postleitzahl vor dem Ort ist erlaubt, aber nicht nötig.
// `alternativen` (bei fest): mehrere zulässige Schreibweisen.
// `beiMaengeln` (bei einsAus): Hat die Anlage einen Mangel, muss genau
//              diese Option angekreuzt sein, sonst genügt ein Kreuz. Mangel =
//              Mängel-Punkte in der Anlage (sim-03t), ein Stromkreis im
//              2/3-Band laut Fahrplan (zweiDrittelMangel(), sim-g0o) oder ein
//              n.i.O., das der Fahrplan ankreuzt (z.B. Prüftaste, sim-iw3;
//              Kabel und Leitungen, sim-frs.2) oder eine Regel der Art nio
//              (immer n.i.O., z.B. Dokumentation). Solange es nio-Regeln gibt,
//              hat damit jede Anlage einen Mangel (Entscheidung des Menschen).
// `nurMitDrehstrom`: Regel gilt nur, wenn die Anlage eine Drehstrom-
//              Endstelle hat (siehe hatDrehstromEndstelle()); sonst darf
//              das Feld leer bleiben.
//
// `quelle` = Bezeichnung in Pflichtfelder.md, falls sie vom Label im
// Formular abweicht (z.B. "Betreiber" -> "Netzbetreiber").

const K = 'Kopfdaten';
const N = 'Netz';
const B = 'Besichtigen';
const E = 'Erproben';
const D = 'Durchgängigkeit Potentialausgleich nachgewiesen';
const M = 'Verwendete Messgeräte (nach VDE 0413)';
const P = 'Prüfergebnis';
const A = 'Abschluss – Prüfer';
const AG = 'Abschluss – Auftraggeber';
const S2 = 'Abschluss';
export const TITEL_MAENGEL = 'Folgende Mängel wurden festgestellt';
// Platzhalter im Fahrplan (Schritt protokollFeld, sim-ovt) für das Datum des
// Tages, an dem er ausgeführt wird: Beginn/Ende Prüfung, Datum, Unterschrift.
export const HEUTE = '{heute}';
export const TITEL_BEURTEILUNG = 'Beurteilung zu den gemessenen Stromkreisen';

export const PROTOKOLL_REGELN = [
  { abschnitt: K, label: 'Nr.', art: 'fest', wert: '1' },
  { abschnitt: K, label: 'Blatt', art: 'fest', werte: ['1', '1'], quelle: 'Blatt' },
  { abschnitt: K, label: 'Auftraggeber', art: 'fest', wert: 'ETZ Krefelderstr. 12 70376 Stuttgart' },
  { abschnitt: K, label: 'Kunden-Nr.', art: 'zahl' },
  { abschnitt: K, label: 'Auftrag-Nr.', art: 'zahl' },
  { abschnitt: K, label: 'Auftragnehmer', art: 'pflicht' },
  { abschnitt: K, label: 'Anlage', art: 'ausAnlage', feld: 'bezeichnung' },
  { abschnitt: K, label: 'Standort', art: 'ausAnlage', feld: 'standort' },
  { abschnitt: K, label: 'Prüfung nach', art: 'auswahl', wert: 'DIN VDE 0105-100' },
  { abschnitt: K, label: 'Art der Prüfung', art: 'auswahl', wert: 'Wiederholungsprüfung' },
  { abschnitt: K, label: 'Beginn Prüfung', art: 'datum' },
  { abschnitt: K, label: 'Ende Prüfung', art: 'datum' },
  { abschnitt: K, label: 'Beauftragter des Auftraggebers', art: 'pflicht' },
  { abschnitt: K, label: 'Prüfer', art: 'pflicht' },

  { abschnitt: N, label: 'Netz', art: 'fest', werte: ['400', '230'] },
  { abschnitt: N, label: 'Netzform', art: 'auswahl', wert: 'TN-C-S' },
  { abschnitt: N, label: 'Netzbetreiber', art: 'fest', alternativen: ['Stuttgart Netze GmbH', 'Stuttgart Netze', 'Stadtwerke Stuttgart', 'Stadtwerke Stuttgart GmbH'], quelle: 'Betreiber' },

  { abschnitt: B, label: 'Auswahl der Betriebsmittel', art: 'kreuz' },
  { abschnitt: B, label: 'Trenn- und Schaltgeräte', art: 'kreuz' },
  { abschnitt: B, label: 'Kabel, Leitungen, Stromschienen', art: 'kreuz' },
  { abschnitt: B, label: 'Kennzeichnung Stromkreis / Betriebsmittel', art: 'nio' },
  { abschnitt: B, label: 'Kennzeichnung N- und PE-Leiter', art: 'nio' },
  { abschnitt: B, label: 'Leiterverbindungen', art: 'kreuz' },
  { abschnitt: B, label: 'Schutz- und Überwachungseinrichtungen', art: 'kreuz' },
  { abschnitt: B, label: 'Basisschutz (Schutz gegen direktes Berühren)', art: 'kreuz' },
  { abschnitt: B, label: 'Zugänglichkeit', art: 'kreuz' },
  { abschnitt: B, label: 'Schutzpotentialausgleich', art: 'kreuz' },
  // An der UV gibt es keinen zusätzlichen örtlichen Potentialausgleich
  // (Entscheidung Mensch, sim-dor): leer lassen.
  { abschnitt: B, label: 'Zusätzl. örtl. Potentialausgleich', art: 'keinKreuz' },
  { abschnitt: B, label: 'Dokumentation / siehe Ergänzungsblätter', art: 'nio', quelle: 'Dokumentation' },
  { abschnitt: B, label: 'Gebäudesystemtechnik', art: 'keinKreuz' },

  { abschnitt: E, label: 'Funktionsprüfung der Anlage', art: 'kreuz' },
  { abschnitt: E, label: 'FI-Schutzschalter (RCD)', art: 'kreuz' },
  { abschnitt: E, label: 'Funktion der Schutz-, Sicherheits- und Überwachungseinrichtungen', art: 'kreuz' },
  { abschnitt: E, label: 'Rechtsdrehfeld (Drehstromsteckdosen)', art: 'kreuz', nurMitDrehstrom: true },
  { abschnitt: E, label: 'Überprüfung Spannungsfall', art: 'kreuz' },
  { abschnitt: E, label: 'Gebäudesystemtechnik', art: 'keinKreuz' },

  { abschnitt: D, label: 'Hauptschutzleiter', art: 'angekreuzt' },

  { abschnitt: M, label: 'Messgerät', art: 'messgeraet', werte: ['Benning', 'IT 130'], quelle: ['Fabrikat', 'Typ'] },

  { abschnitt: P, label: 'Ergebnis', art: 'einsAus', beiMaengeln: 'Mängel festgestellt' },
  { abschnitt: P, label: 'Prüf-Plakette angebracht', art: 'einsAus', beiMaengeln: 'Nein' },
  { abschnitt: P, label: 'Nächster Prüftermin', art: 'pflicht' },

  { abschnitt: AG, label: 'Übergabebericht: Anlage vollständig übernommen', art: 'option', quelle: 'Anlage vollständig übernommen' },
  { abschnitt: AG, label: 'Zustandsbericht erhalten', art: 'option' },

  { abschnitt: A, label: 'Anlage entspricht den anerkannten Regeln der Elektrotechnik', art: 'einsAus', beiMaengeln: 'Nein' },
  { abschnitt: A, label: 'Ort', art: 'fest', alternativen: ['Stuttgart', '70376 Stuttgart'] },
  { abschnitt: A, label: 'Datum', art: 'datum' },
  { abschnitt: A, label: 'Unterschrift', art: 'pflicht' },

  // Seite 2 (Übergabe-/Zustandsbericht). Der Prüfer unterschreibt immer,
  // der Auftraggeber nicht.
  { abschnitt: TITEL_MAENGEL, label: 'Mängel', art: 'text', punkte: 'maengel' },
  { abschnitt: TITEL_BEURTEILUNG, label: 'Beurteilung', art: 'text', punkte: 'beurteilung' },
  { abschnitt: S2, label: 'Auftraggeber: Anlage vollständig übernommen', art: 'option', quelle: 'Anlage vollständig übernommen' },
  { abschnitt: S2, label: 'Zustandsbericht erhalten', art: 'option' },
  { abschnitt: S2, label: 'Prüfer: Anlage entspricht anerkannten Regeln', art: 'einsAus', quelle: 'Anlage entspricht anerkannten Regeln', beiMaengeln: 'Nein' },
  { abschnitt: S2, label: 'Ort / Datum / Unterschrift (Prüfer)', art: 'ortDatumUnterschrift', ort: 'Stuttgart' }
];

// Endstellen, an denen das Rechtsdrehfeld geprüft wird: Drehstromsteckdose,
// Herdanschlussdose (5-polige Anschlussdose) und Kabelabzweigkasten (sim-asn).
export const DREHSTROM_ENDSTELLEN = ['Drehstromsteckdose', '5-polige Anschlussdose', '5-poliger Kabelabzweigkasten'];

// Hat die Anlage (anlage.json) mindestens eine Drehstrom-Endstelle? Typ je
// Stromkreis (`endstelle`) oder je Dose (`steckdosen_platzierung[].endstelle`).
export function hatDrehstromEndstelle(anlage) {
  const typen = [
    ...(anlage?.hutschienen ?? []).flatMap((h) => h.gruppen.flatMap((g) => g.stromkreise.map((sk) => sk.endstelle))),
    ...(anlage?.steckdosen_platzierung ?? []).map((p) => p.endstelle)
  ];
  return typen.some((t) => DREHSTROM_ENDSTELLEN.includes(t));
}

// Erwartete Punkte für Mängel und Beurteilung (sim-03t) aus anlage.json:
// je Feld [{ punkt, schluesselwoerter: [...] }]. Ohne Eintrag in der Anlage
// ist die Liste leer, dann darf das Feld leer bleiben.
// Texte aus anlage.json für die Regeln der Art ausAnlage (sim-3jr). Der
// Standort steht auf der Steckdosen-Fläche; ohne Steckdosen-Raster wird sie
// nicht angezeigt, dann verlangt der Check den Raum auch nicht.
export function anlageWerte(anlage) {
  const mitSteckdosen = (anlage?.steckdosen_platzierung ?? []).length > 0;
  return { bezeichnung: anlage?.bezeichnung ?? null, standort: mitSteckdosen ? anlage?.standort ?? null : null };
}

export function erwartetePunkte(anlage) {
  return {
    maengel: anlage?.erwartete_maengel ?? [],
    beurteilung: anlage?.erwartete_beurteilung ?? []
  };
}
