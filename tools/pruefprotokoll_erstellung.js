// Entwickler-Skill (User-Vorgabe, 2026-07-31): erster Baustein des
// automatisierten Prüfprozesses (siehe ARCHITEKTUR.md "Entwickler-Skills",
// docs/BEDIENERPROZESS.md). Geht für eine Anlage Stromkreis für Stromkreis
// durch, führt die nötigen Messungen über tools/messgeraet_steuerung.js
// (via tools/fahrplan_rekorder.js aufgezeichnet) durch und füllt damit die
// Stromkreisverteiler-Tabelle in view/protokoll.js, exportiert das
// Ergebnis als PDF.
//
// Aufruf:
//   node tools/pruefprotokoll_erstellung.js <testcase> [ausgabeordner]
//
// Alle Sonden werden über die NETZ-ID aus anlage.json platziert, nicht über
// geratene Bauteilnamen (z.B. "Reihenklemme_L_SK1") - deren
// Namenskonvention unterscheidet sich zwischen einphasigen ("..._L_SK2")
// und mehrphasigen Stromkreisen ("..._L1_SK1"/"_L2_SK1"/"_L3_SK1", siehe
// testcase_05 SK1) und ist daher nicht zuverlässig testcase-übergreifend
// vorhersagbar (siehe ARCHITEKTUR.md, Fund vom 2026-07-31 bei der
// testcase_05-Verallgemeinerung).
const fs = require('fs');
const path = require('path');
const { erstelleRekorder } = require('./fahrplan_rekorder.js');
const basis = require('./messgeraet_steuerung.js');
const { bewerteAbschaltung } = require('../model/abschaltbedingung.js');
const { leitungsBefunde } = require('../model/leitungsregeln.js');
const { betriebsmittelBefunde, schutzBefunde, fehlendeKlappdeckel, schutzartMangelPunkt } = require('../model/besichtigungsregeln.js');
const { PROTOKOLL_REGELN, TITEL_MAENGEL, TITEL_BEURTEILUNG, HEUTE, hatDrehstromEndstelle, DREHSTROM_ENDSTELLEN } = require('../model/protokoll_soll.js');
const { standardKennzeichen, kennzeichenDerAnlage, dosenSchildMaengel, dosenMangelPunkt } = require('../model/kennzeichen.js');
const messgeraet = erstelleRekorder(basis);
// Misst wie `messgeraet`, zeichnet aber nichts auf (sim-tie): für die
// Messungen an allen Endstellen eines Stromkreises, von denen nur die mit dem
// schlechtesten Wert in den Fahrplan kommt.
const stumm = { ...basis, abschnittBeginnen() {}, abschnittEnde() {} };

const PROJEKT_ROOT = path.resolve(__dirname, '..');

// Spaltenindex in der Stromkreisverteiler-Tabelle (siehe view/protokoll.js
// STROMKREIS_GRUPPEN) - hier hart hinterlegt statt importiert, da
// view/protokoll.js ein ES-Modul ist (kein require() in einem
// CommonJS-Tool ohne Bundler) und sich die Spaltenreihenfolge nur selten
// ändert. Bei einer Änderung an STROMKREIS_GRUPPEN muss diese Liste
// mitgepflegt werden.
const SPALTE = {
  nr: 0, ziel: 1, kabelTyp: 2, kabelAnzahl: 3, kabelQuerschnitt: 4,
  rpe: 5, risoOhne: 6, risoMit: 7,
  ueArt: 8, ueIn: 9, zs: 10, ik: 11, zi: 12, ikLn: 13,
  rcdInArt: 14, rcdIdn: 15, rcdImess: 16, rcdAuslZeit: 17, rcdUmess: 18
};

// Extrahiert den reinen Zahlenwert aus einer Messgerät-Anzeige wie
// "R:0,54Ω", "Isc:383,3A", ">999MΩ" oder "230V" - Label (falls vorhanden)
// und Einheit werden entfernt, das führende ">" bei ">999..." bleibt
// erhalten.
function nurZahl(text) {
  if (text == null) return '';
  const ohneLabel = text.replace(/^[^\d>]*:/, '');
  return ohneLabel.replace(/[a-zA-ZΩµ%]+$/, '').trim();
}

// Netz-IDs der Endstellen-Ader für eine bestimmte Funktion (z.B. 'N', 'PE',
// oder die erste Phase eines Stromkreises) - direkt aus anlage.json, siehe
// Kommentar oben zur Namenskonvention-Problematik.
function aderNetz(sk, funktion) {
  return sk.leitung.adern.find((a) => a.funktion === funktion).netz;
}

// Hauptverteilung (art 'hv', sim-q8h.15, docs/KONZEPT.md "Hauptverteilung"):
// Freigeschaltet wird mit den drei Polen des SLS, gemessen an den
// Messflächen der HLAK (Eingang vom Zähler, Abgang zur UV). PE-Bezugspunkt
// ist die HLAK für PE statt der PE-Klemme der UV.
const istHv = (anlage) => anlage.art === 'hv';
const SLS_POLE = ['L1', 'L2', 'L3'];

// Hebel, die die Anlage freischalten: der Hauptschalter der UV, in der HV
// jeder Pol des SLS (die Hebel heißen SLS_L1 bis SLS_L3).
function hauptschalterHebel(anlage) {
  return istHv(anlage) ? SLS_POLE.map((l) => `${anlage.sls.name}_${l}`) : [anlage.hauptsicherung.name];
}

const hlakZiel = (funktion, seite) => ({ bauteil: `HLAK_${funktion}`, hlakSeite: seite });

function peZiel(anlage) {
  return istHv(anlage) ? hlakZiel('PE', 'abgang') : { bauteil: 'PE-Klemme' };
}

// Außenleiter der Hauptleitung mit Messspitzen-Ziel (für Zs), dazu das
// Ziel für N: UV an der Einspeisung, HV am HLAK-Abgang zur UV.
function hauptleitungZiele(anlage) {
  if (istHv(anlage)) {
    const funktionen = anlage.hlak.klemmen.map((k) => k.funktion);
    return {
      aussenleiter: funktionen.filter((f) => f.startsWith('L')).map((f) => ({ funktion: f, ziel: hlakZiel(f, 'abgang') })),
      n: hlakZiel('N', 'abgang')
    };
  }
  const { aussenleiter, n } = einspeisungAdern(anlage);
  return { aussenleiter: aussenleiter.map((a) => ({ funktion: a.funktion, ziel: { netz: a.netz } })), n: { netz: n.netz } };
}

// Nächstgelegene Trennstelle zwischen Endstelle und Einspeisung (der LS
// selbst, falls AFDD-Kombigerät oder die Gruppe keinen RCD hat, sonst das
// Gruppen-RCD) - deren Schraube
// MUSS vor RISO geöffnet werden, UNABHÄNGIG davon, ob dieses konkrete
// Bauteil selbst Typ B/AFDD ist. Grund (Fund vom 2026-07-31, beim
// Verallgemeinern auf testcase_05): der Hauptschalter allein reicht NICHT
// als "spannungsfrei"-Maßnahme, wenn eine ANDERE RCD-Gruppe auf derselben
// Sammelschiene (gleiche Phase, gleicher Ausgang des Hauptschalters) ein
// Typ-B/AFDD-Gerät enthält - `findeBauteileAufPfad()` durchsucht die ganze
// Zusammenhangskomponente der Sonde, und der Hauptschalter trennt zwei
// GESCHWISTER-Gruppen nicht voneinander, nur von der Einspeisung. Die
// eigene Gruppen-Schraube (RCD oder LS) dagegen isoliert den Stromkreis
// zuverlässig von JEDER anderen Gruppe UND macht ihn nebenbei spannungsfrei
// - unabhängig vom eigenen Gerätetyp. Der LS hat Vorrang vor dem RCD, da er
// näher an der Endstelle sitzt (eine offene Schraube schneidet automatisch
// auch alles weiter stromaufwärts ab).
// `phasen` = die Außenleiter, an denen gemessen wird: deren Schrauben
// werden geöffnet (`netze`, eine pro Außenleiter). Nur diese, weil die App
// höchstens zwei gelöste Schrauben gleichzeitig erlaubt
// (SCHRAUBENDREHER_MAX_GELOEST in controller/app.js) - bei einem
// Riso-Messpaar sind es nie mehr als zwei.
function naechsteTrennstelle(sk, gruppe, phasen) {
  const netze = sk.ls.eingang.leitung.adern
    .filter((a) => sk.phasen.includes(a.funktion) && phasen.includes(a.funktion))
    .map((a) => a.netz);
  if (sk.ls.afdd) return { bauteil: sk.ls.name, netze, istLeckageQuelle: true };
  // Ein RCBO (sim-8as) ist selbst die Trennstelle; Leckagequelle nur bei Typ B/B+.
  if (sk.ls.rcbo) return { bauteil: sk.ls.name, netze, istLeckageQuelle: ['B', 'B+'].includes(sk.ls.rcbo.typ), geraet: `RCBO Typ ${sk.ls.rcbo.typ}` };
  if (gruppe.rcd) {
    const istTypBOderAfdd = gruppe.rcd.typ === 'B' || gruppe.rcd.typ === 'B+';
    return { bauteil: gruppe.rcd.name, netze, istLeckageQuelle: istTypBOderAfdd };
  }
  // Ohne RCD trennt nur der LS den Stromkreis von der Sammelschiene. Sonst
  // erreicht die Sonde über die Sammelschiene einen RCD Typ B/AFDD einer
  // anderen Gruppe und misst dessen Elektronik mit (sim-f7j).
  return { bauteil: sk.ls.name, netze, istLeckageQuelle: false };
}

// Riso-Messpaare (Schwarz/Blau): jeder Außenleiter gegen N und gegen PE,
// bei mehrphasigen Stromkreisen zusätzlich jedes Außenleiter-Paar
// gegeneinander, dazu N gegen PE (PE-Konzept, sim-0cf). Grün sitzt immer an
// PE, weil die App das verlangt; in den Messwert gehen nur Schwarz und Blau
// ein (siehe risoTestKlick() in controller/app.js). N-PE braucht vorher die
// N-Trennung (`nTrennung`), sonst misst das Gerät den Kurzschluss über den
// Sternpunkt.
function risoPaare(sk) {
  const paare = [
    ...sk.phasen.map((phase) => ({ name: `${phase}-N`, schwarz: phase, blau: 'N' })),
    ...sk.phasen.map((phase) => ({ name: `${phase}-PE`, schwarz: phase, blau: 'PE' })),
    { name: 'N-PE', schwarz: 'N', blau: 'PE', nTrennung: true }
  ];
  for (let i = 0; i < sk.phasen.length; i++) {
    for (let j = i + 1; j < sk.phasen.length; j++) {
      paare.push({ name: `${sk.phasen[i]}-${sk.phasen[j]}`, schwarz: sk.phasen[i], blau: sk.phasen[j] });
    }
  }
  return paare;
}

// Kleinster Riso-Wert als Anzeigetext (">999" zählt als unendlich). Ein
// Wert ohne Zahl (z.B. "---", Spannung lag an) wird unverändert
// zurückgegeben, damit er im Protokoll sichtbar bleibt.
function kleinsterRiso(werte) {
  const alsZahl = (w) => (w.startsWith('>') ? Infinity : parseFloat(w.replace(',', '.')));
  const ungueltig = werte.find((w) => Number.isNaN(alsZahl(w)));
  if (ungueltig !== undefined) return ungueltig;
  return werte.reduce((min, w) => (alsZahl(w) < alsZahl(min) ? w : min));
}

// Messung des Außenleiters mit der höchsten Schleifenimpedanz (`groesse` =
// 'zi' oder 'zs'). Ihr Ik gehört zum selben Außenleiter, weil Ik aus Z
// berechnet wird - deshalb wird die ganze Messung zurückgegeben, nicht nur
// der Z-Wert. Bei Gleichstand gewinnt der erste Außenleiter. Ist bei einem
// Außenleiter Z oder Ik keine Zahl (z.B. "---", Messung fehlgeschlagen),
// wird dessen Messung zurückgegeben, damit der Fehler im Protokoll
// sichtbar bleibt (wie bei kleinsterRiso()).
function schlechtesteMessung(messungen, groesse) {
  const ikFeld = groesse === 'zi' ? 'ikLn' : 'ik';
  const zahl = (w) => parseFloat(String(w).replace(',', '.'));
  const ungueltig = messungen.find((m) => Number.isNaN(zahl(m[groesse])) || Number.isNaN(zahl(m[ikFeld])));
  if (ungueltig) return ungueltig;
  return messungen.reduce((schlechteste, m) => (zahl(m[groesse]) > zahl(schlechteste[groesse]) ? m : schlechteste));
}

// Eintrag aus `eintraege`, dessen Wert in `werte` (gleiche Reihenfolge) am
// größten ist; bei Gleichstand der erste. Ist ein Wert keine Zahl (Messung
// fehlgeschlagen, "---"), gewinnt dieser, damit der Fehler sichtbar bleibt.
function schlechtesterWert(werte, eintraege = werte) {
  const zahl = (w) => parseFloat(String(w).replace(',', '.'));
  const ungueltig = werte.findIndex((w) => Number.isNaN(zahl(w)));
  if (ungueltig >= 0) return eintraege[ungueltig];
  let besterIndex = 0;
  werte.forEach((w, i) => { if (zahl(w) > zahl(werte[besterIndex])) besterIndex = i; });
  return eintraege[besterIndex];
}

async function trennstelleUmschalten(ctx, trennstelle) {
  for (const netz of trennstelle.netze) await messgeraet.schraubeSchalten(ctx, trennstelle.bauteil, netz);
}

// Startzustand eines Abschnitts. Das Werkzeug misst jeden Abschnitt in einer
// frischen Testumgebung (Grundzustand: Hauptschalter ein), beim Replay
// laufen dagegen alle Abschnitte nacheinander auf derselben Anlage. Liegt
// ein Abschnitt im freigeschalteten Block (Hauptschalter aus, siehe
// berechneProtokoll()), wird dieser Zustand hier direkt über `basis`
// hergestellt - nicht über den Rekorder, denn im Replay ist die Anlage an
// dieser Stelle schon freigeschaltet.
async function starteAbschnitt(testcase, anlage, { freigeschaltet = false } = {}) {
  const ctx = await basis.starteTestUmgebung(testcase);
  if (freigeschaltet) for (const hebel of hauptschalterHebel(anlage)) await basis.hebelSchalten(ctx, hebel);
  return ctx;
}

// Adern an der Einspeisung: je Leiter des Hauptschalter-Eingangs die
// Einspeiseklemme (l1_klemme ... n_klemme), falls die Anlage für diesen
// Leiter eine hat, sonst der Eingang des Hauptschalters selbst (z.B.
// testcase_02: nur eine N-Klemme, L1 direkt auf den Hauptschalter). PE von
// der PE-Klemme.
function einspeisungAdern(anlage) {
  const adern = anlage.hauptsicherung.eingang.leitung.adern.map((ader) => {
    const klemme = anlage[`${ader.funktion.toLowerCase()}_klemme`];
    return klemme?.vorhanden ? klemme.eingang.leitung.adern[0] : ader;
  });
  // Ein 3-poliger Hauptschalter hat keinen N-Pol, N kommt dann nur über die
  // N-Klemme.
  if (!adern.some((a) => a.funktion === 'N') && anlage.n_klemme?.vorhanden) {
    adern.push(anlage.n_klemme.eingang.leitung.adern[0]);
  }
  return {
    aussenleiter: adern.filter((a) => a.funktion.startsWith('L')),
    n: adern.find((a) => a.funktion === 'N'),
    pe: anlage.pe_klemme.eingang.leitung.adern[0]
  };
}

// Sondensätze (Schwarz/Blau/Grün) für die Spannung an der Einspeisung: je
// Außenleiter L/N/PE (zeigt L-N, L-PE, N-PE), bei Drehstrom zusätzlich
// L1/L2/L3 (zeigt die drei Außenleiterspannungen). Ein Sondensatz je
// Abschnitt, weil die App die Sondenfarben in Klickreihenfolge vergibt.
// In der HV an den Messflächen der HLAK-Eingänge (die Sammelschienen vor dem
// SLS sind verplombt).
function einspeisungSondensaetze(anlage) {
  const { aussenleiter, n, pe } = istHv(anlage)
    ? {
      aussenleiter: anlage.hlak.klemmen.filter((k) => k.funktion.startsWith('L')).map((k) => ({ funktion: k.funktion, ziel: hlakZiel(k.funktion, 'eingang') })),
      n: { ziel: hlakZiel('N', 'eingang') },
      pe: { ziel: hlakZiel('PE', 'eingang') }
    }
    : (({ aussenleiter: l, n: nAder, pe: peAder }) => ({
      aussenleiter: l.map((a) => ({ funktion: a.funktion, ziel: { netz: a.netz } })),
      n: { ziel: { netz: nAder.netz } },
      pe: { ziel: { netz: peAder.netz } }
    }))(einspeisungAdern(anlage));
  const saetze = aussenleiter.map((l) => ({
    name: `${l.funktion}/N/PE`,
    ziele: [l.ziel, n.ziel, pe.ziel],
    paare: [`${l.funktion}-N`, `${l.funktion}-PE`, 'N-PE']
  }));
  if (aussenleiter.length === 3) {
    saetze.push({
      name: 'L1/L2/L3',
      ziele: aussenleiter.map((l) => l.ziel),
      paare: ['L1-L2', 'L1-L3', 'L2-L3']
    });
  }
  return saetze;
}

async function leseSpannungen(ctx, paare) {
  const werte = [];
  for (const feld of ['uln', 'ulpe', 'unpe']) werte.push(nurZahl(await messgeraet.leseWert(ctx, feld)));
  return paare.map((paar, i) => ({ paar, wert: werte[i] }));
}

// In der HV liegen die HLAK-Eingänge hinter dem SLS: gemessen wird dort mit
// eingeschaltetem SLS, ohne Schalten.
async function messeEinspeisung(testcase, anlage, satz, { erster }) {
  const hv = istHv(anlage);
  const ctx = await starteAbschnitt(testcase, anlage, { freigeschaltet: !hv && !erster });
  messgeraet.abschnittBeginnen(
    `Einspeisung ${satz.name}: Spannung prüfen`,
    hv
      ? (erster
        ? 'Orientierung vor der Prüfung: Der Zählerschrank ist verplombt, die Sammelschienen vor dem SLS sind nicht zugänglich. An den Eingängen der HLAK (vom Zähler) bei eingeschaltetem SLS messen, ob die Versorgung vorhanden und plausibel ist (230 V gegen N und PE, 400 V zwischen den Außenleitern, keine Spannung zwischen N und PE).'
        : 'Weiter an den Eingängen der HLAK, der SLS bleibt ein.')
      : (erster
        ? 'Orientierung vor der Prüfung: Hauptschalter aus, dann an den Einspeiseklemmen messen, ob die Versorgung vorhanden und plausibel ist (230 V gegen N und PE, 400 V zwischen den Außenleitern, keine Spannung zwischen N und PE). Die eigene Anlage bleibt dabei ausgeschaltet.'
        : 'Weiter an den Einspeiseklemmen, Hauptschalter bleibt aus.')
  );
  if (erster && !hv) await messgeraet.hebelSchalten(ctx, anlage.hauptsicherung.name);
  await messgeraet.drehknopfAufModus(ctx, 'V~');
  for (const ziel of satz.ziele) await messgeraet.messspitzeSetzen(ctx, ziel);
  const spannungen = await leseSpannungen(ctx, satz.paare);
  messgeraet.abschnittEnde();
  await ctx.schliessen();
  return spannungen;
}

// Referenzstelle für Zref: Ausgang des Hauptschalters (L1 bzw. erster
// Außenleiter, N). Ein 3-poliger Hauptschalter hat keinen N-Pol, N dann
// wie an der Einspeisung (N-Klemme).
// In der HV am HLAK-Abgang (L1, N).
function zrefZiele(anlage) {
  if (istHv(anlage)) return { l: hlakZiel('L1', 'abgang'), n: hlakZiel('N', 'abgang') };
  const ausgang = anlage.hauptsicherung.ausgang.leitung.adern;
  const n = ausgang.find((a) => a.funktion === 'N') ?? einspeisungAdern(anlage).n;
  return { l: { netz: ausgang.find((a) => a.funktion.startsWith('L')).netz }, n: { netz: n.netz } };
}

// Zref für die Spannungsfallmessung (sim-liq, Ablauf aus der Anleitung des
// Messgeräts): ZI, Unterfunktion ΔU, Messspitzen nach dem Hauptschalter auf
// L, N und PE, CAL. Danach zurück zur normalen ZI-Ansicht, damit die
// folgenden Zi-Abschnitte (auch im Replay) in derselben Ansicht beginnen.
async function messeZref(testcase, anlage) {
  const { l, n } = zrefZiele(anlage);
  const ctx = await starteAbschnitt(testcase, anlage);
  messgeraet.abschnittBeginnen(
    'Zref am Verteiler',
    `Für die Spannungsfallmessung die Referenzimpedanz Zref ${istHv(anlage) ? 'an den Abgängen der HLAK' : 'direkt nach dem Hauptschalter'} messen: Drehknopf auf ZI, Unterfunktion ΔU, Messspitzen auf L, N und PE, Taste CAL. Zref bleibt im Messgerät gespeichert. Danach zurück zur normalen ZI-Ansicht.`
  );
  await messgeraet.drehknopfAufModus(ctx, 'ZI');
  await messgeraet.wechsleAnsicht(ctx);
  await messgeraet.messspitzeSetzen(ctx, l); // schwarz
  await messgeraet.messspitzeSetzen(ctx, n); // blau
  await messgeraet.messspitzeSetzen(ctx, peZiel(anlage)); // grün
  await messgeraet.calDruecken(ctx);
  const zref = nurZahl(await messgeraet.leseWert(ctx, 'zref'));
  await messgeraet.wechsleAnsicht(ctx);
  messgeraet.abschnittEnde();
  await ctx.schliessen();
  return zref;
}

async function schalteHauptschalter(testcase, anlage, { titel, begruendung, freigeschaltet }) {
  const ctx = await starteAbschnitt(testcase, anlage, { freigeschaltet });
  messgeraet.abschnittBeginnen(titel, begruendung);
  for (const hebel of hauptschalterHebel(anlage)) await messgeraet.hebelSchalten(ctx, hebel);
  messgeraet.abschnittEnde();
  await ctx.schliessen();
}

// Endstellen (Dosen im Steckdosen-View) eines Stromkreises, als
// "Reihe-Spalte" wie `data-endstelle` in view/steckdosen.js.
function endstellenVon(anlage, sk) {
  return (anlage.steckdosen_platzierung ?? [])
    .filter((p) => p.sk === sk.bezeichnung)
    .map((p) => `${p.row}-${p.col}`);
}

// Zuordnung einer Endstelle: an der Endstelle Spannung messen, den LS des
// Stromkreises aus- und wieder einschalten. Fällt die Spannung dabei weg,
// gehört die Endstelle zu diesem LS.
async function messeZuordnung(testcase, anlage, sk, endstelle) {
  const ctx = await starteAbschnitt(testcase, anlage);
  const mitDeckel = (anlage.steckdosen_platzierung ?? []).some((p) => `${p.row}-${p.col}` === endstelle && p.klappdeckel === true);
  messgeraet.abschnittBeginnen(
    `Zuordnung Endstelle ${endstelle}: ${sk.ls.name}`,
    `Welcher Stromkreis versorgt diese Endstelle? Spannung an der Endstelle messen, dann ${sk.ls.name} aus- und wieder einschalten. Fällt die Spannung weg, gehört die Endstelle zu ${sk.ls.name} (${sk.bezeichnung}). Für die Zuordnung den LS schalten, nicht den RCD: der schaltet die ganze Gruppe.${mitDeckel ? ' Vor jeder Messung an dieser Dose den Klappdeckel aufklappen.' : ''}`
  );
  await messgeraet.drehknopfAufModus(ctx, 'V~');
  await messgeraet.messspitzeSetzen(ctx, { endstelle, netz: aderNetz(sk, sk.phasen[0]) }); // schwarz
  await messgeraet.messspitzeSetzen(ctx, { endstelle, netz: aderNetz(sk, 'N') }); // blau
  await messgeraet.messspitzeSetzen(ctx, { endstelle, netz: aderNetz(sk, 'PE') }); // grün
  const vorher = nurZahl(await messgeraet.leseWert(ctx, 'uln'));
  await messgeraet.hebelSchalten(ctx, sk.ls.name);
  const lsAus = nurZahl(await messgeraet.leseWert(ctx, 'uln'));
  await messgeraet.hebelSchalten(ctx, sk.ls.name);
  const lsWiederEin = nurZahl(await messgeraet.leseWert(ctx, 'uln'));
  messgeraet.abschnittEnde();
  await ctx.schliessen();
  return { endstelle, sk: sk.bezeichnung, vorher, lsAus, lsWiederEin };
}

// Spannungsfreiheit an den Abgangsklemmen eines Stromkreises, je
// Außenleiter L/N/PE, bei Drehstrom zusätzlich L1/L2/L3.
function spannungsfreiheitSondensaetze(sk) {
  const saetze = sk.phasen.map((phase) => ({
    name: `${phase}/N/PE`,
    netze: [aderNetz(sk, phase), aderNetz(sk, 'N'), aderNetz(sk, 'PE')],
    paare: [`${phase}-N`, `${phase}-PE`, 'N-PE']
  }));
  if (sk.phasen.length === 3) {
    saetze.push({ name: 'L1/L2/L3', netze: sk.phasen.map((p) => aderNetz(sk, p)), paare: ['L1-L2', 'L1-L3', 'L2-L3'] });
  }
  return saetze;
}

// Spannungsfreiheit an einer Messstelle: an den Abgangsklemmen (vor Riso,
// `endstelle` = null) oder an einer Endstelle (vor Rpe).
async function messeSpannungsfreiheit(testcase, anlage, sk, satz, endstelle = null) {
  const ctx = await starteAbschnitt(testcase, anlage, { freigeschaltet: true });
  messgeraet.abschnittBeginnen(
    endstelle
      ? `${sk.bezeichnung} Endstelle ${endstelle} ${satz.name}: Spannungsfreiheit feststellen`
      : `${sk.bezeichnung} Abgangsklemmen ${satz.name}: Spannungsfreiheit feststellen`,
    endstelle
      ? 'Vor Rpe an dieser Endstelle allpolig prüfen, dass keine Spannung anliegt.'
      : 'Vor Riso an den Abgangsklemmen allpolig prüfen, dass keine Spannung anliegt. Gegen Wiedereinschalten sichern.'
  );
  await messgeraet.drehknopfAufModus(ctx, 'V~');
  for (const netz of satz.netze) await messgeraet.messspitzeSetzen(ctx, endstelle ? { endstelle, netz } : { netz });
  const spannungen = await leseSpannungen(ctx, satz.paare);
  messgeraet.abschnittEnde();
  await ctx.schliessen();
  return spannungen.map((m) => ({ ...m, ort: endstelle ?? 'Abgangsklemmen' }));
}

// Rpe an einer Endstelle (PE-Kontakt der Dose gegen die PE-Klemme). Ohne
// Endstelle (Anlage ohne Steckdosen-Platzierung) an der Abgangsklemme.
async function messeRpe(testcase, anlage, sk, endstelle) {
  const ctx = await starteAbschnitt(testcase, anlage, { freigeschaltet: true });
  messgeraet.abschnittBeginnen(
    endstelle ? `${sk.bezeichnung} Endstelle ${endstelle}: Rpe (PE-Durchgang)` : `${sk.bezeichnung}: Rpe (PE-Durchgang)`,
    `Anlage ist freigeschaltet. Durchgang des Schutzleiters vom PE-Kontakt der Endstelle bis ${istHv(anlage) ? 'zur HLAK für PE im Zählerschrank' : 'zur PE-Klemme im Verteiler'} messen.`
  );
  await messgeraet.drehknopfAufModus(ctx, 'RLOW');
  await messgeraet.messspitzeSetzen(ctx, endstelle ? { endstelle, netz: aderNetz(sk, 'PE') } : { netz: aderNetz(sk, 'PE') });
  await messgeraet.messspitzeSetzen(ctx, peZiel(anlage));
  const wert = await messgeraet.leseWert(ctx, 'hauptmesswert');
  messgeraet.abschnittEnde();
  await ctx.schliessen();
  return { endstelle: endstelle ?? null, wert: nurZahl(wert) };
}

// Rpe einer Hutschiene (sim-kfb): Messspitze auf den Messpunkt der
// Hutschiene, Gegenspitze auf die PE-Klemme. Ohne PE-Anschluss bleibt der
// Platzhalter ("---"), das ist dann ein Mangel.
async function messeRpeHutschiene(testcase, anlage, name) {
  const ctx = await starteAbschnitt(testcase, anlage, { freigeschaltet: true });
  messgeraet.abschnittBeginnen(
    `Hutschiene ${name}: Rpe (PE-Anschluss)`,
    `Anlage ist freigeschaltet. Hat die Hutschiene ${name} PE-Potential? Messspitze auf die Hutschiene, Gegenspitze auf die PE-Klemme. Kein Durchgang heißt: die Hutschiene ist nicht mit dem Schutzleiter verbunden (Mangel).`
  );
  await messgeraet.drehknopfAufModus(ctx, 'RLOW');
  await messgeraet.messspitzeSetzen(ctx, { bauteil: name });
  await messgeraet.messspitzeSetzen(ctx, { bauteil: 'PE-Klemme' });
  const wert = await messgeraet.leseWert(ctx, 'hauptmesswert');
  messgeraet.abschnittEnde();
  await ctx.schliessen();
  return { hutschiene: name, wert: nurZahl(wert) };
}

// Hutschienen, die PE-Potential haben sollen (sim-kfb): die mit der
// Haupt-PE-Klemme (H1), die Reihenklemmen-Hutschiene (PE-Reihenklemmen) und
// Gruppen-Hutschienen mit eigener PE-Klemme. Hutschienen nur mit RCD/LS haben
// keinen PE und werden nicht gemessen.
// Die Hutschienen im AAR der Hauptverteilung werden nicht auf PE geprüft
// (Entscheidung Mensch an sim-q8h.15).
function hutschienenMitPe(anlage) {
  if (istHv(anlage)) return [];
  return [
    anlage.hutschiene_hauptschalter?.name,
    ...(anlage.hutschienen ?? []).filter((h) => h.pe_klemme).map((h) => h.name),
    anlage.hutschiene_reihenklemmen?.name
  ].filter(Boolean);
}

// Größter Rpe-Wert als Anzeigetext. Ein Wert ohne Zahl bleibt sichtbar (wie
// bei kleinsterRiso()).
function groessterRpe(werte) {
  const zahl = (w) => parseFloat(String(w).replace(',', '.'));
  const ungueltig = werte.find((w) => Number.isNaN(zahl(w)));
  if (ungueltig !== undefined) return ungueltig;
  return werte.reduce((max, w) => (zahl(w) > zahl(max) ? w : max));
}

// N-Trennung für Riso N-PE: Schraube am Eingang der N-Reihenklemme lösen,
// damit der N des Stromkreises nicht mehr mit dem Sternpunkt verbunden ist.
function nTrennstelle(sk) {
  const netz = sk.reihenklemmen_eingang?.n?.netz;
  if (!netz) throw new Error(`${sk.bezeichnung}: keine N-Reihenklemme mit Eingangsader für die N-Trennung`);
  return { bauteil: `Reihenklemme_N_${sk.bezeichnung}`, netze: [netz], istLeckageQuelle: false, nTrennung: true };
}

async function messeRisoOhne(testcase, anlage, sk, gruppe, paar) {
  const trennstelle = paar.nTrennung ? nTrennstelle(sk) : naechsteTrennstelle(sk, gruppe, [paar.schwarz, paar.blau]);

  const ctx = await starteAbschnitt(testcase, anlage, { freigeschaltet: true });
  messgeraet.abschnittBeginnen(
    `${sk.bezeichnung} ${paar.name}: Riso Verbraucher ohne`,
    trennstelle?.nTrennung
      ? `Anlage ist freigeschaltet. Für N-PE den Neutralleiter trennen: Schraube am Eingang von ${trennstelle.bauteil} lösen, sonst misst das Gerät den Kurzschluss über die N-PE-Verbindung an der Einspeisung. Nach der Messung wieder eindrehen.`
      : trennstelle
      ? (trennstelle.istLeckageQuelle
        ? `Anlage ist freigeschaltet. Da ${trennstelle.bauteil} ein ${trennstelle.geraet ?? 'RCD Typ B/AFDD'} ist, dessen Schraube auf dieser Phase öffnen, um den inneren (elektronischen) Widerstand zu umgehen (siehe BEDIENERPROZESS.md "Riso Verbraucher ohne"), nach der Messung wieder eindrehen.`
        : `Anlage ist freigeschaltet. Schraube von ${trennstelle.bauteil} öffnen, damit Geschwister-Stromkreise auf derselben Sammelschiene die Messung nicht verfälschen, nach der Messung wieder eindrehen.`)
      : 'Anlage ist freigeschaltet, kein RCD auf diesem Stromkreis - an den Abgangsklemmen messen.'
  );
  // Die Schraube wird nur bei freigeschalteter Anlage gelöst und eingedreht
  // (User-Vorgabe 2026-08-06, "Freischalten zuerst").
  if (trennstelle) await trennstelleUmschalten(ctx, trennstelle);
  await messgeraet.drehknopfAufModus(ctx, 'RISO');
  await messgeraet.messspitzeSetzen(ctx, { netz: aderNetz(sk, paar.schwarz) }); // schwarz
  await messgeraet.messspitzeSetzen(ctx, { netz: aderNetz(sk, paar.blau) }); // blau
  await messgeraet.messspitzeSetzen(ctx, peZiel(anlage)); // grün
  // Direkt über `basis`, nicht über den Rekorder: das Auslesen ist kein
  // Bedienschritt und gehört nicht in den Fahrplan.
  const { schwarz: schwarzNetz, blau: blauNetz } = await basis.platzierteMessspitzen(ctx);
  await messgeraet.testDruecken(ctx);
  const wert = await messgeraet.leseWert(ctx, 'hauptmesswert');
  // Trennstelle wieder schließen. `schraubeSchalten()` schaltet wie am
  // echten Gerät nur um, deshalb derselbe Aufruf wie beim Öffnen.
  if (trennstelle) await trennstelleUmschalten(ctx, trennstelle);
  messgeraet.abschnittEnde();
  await ctx.schliessen();
  return { paar: paar.name, wert: nurZahl(wert), schwarzNetz, blauNetz };
}

// Abschnittstitel-Präfix: bei mehrphasigen Stromkreisen mit Außenleiter
// ("SK1 L2"), damit die drei Messungen im Fahrplan unterscheidbar sind.
function messstelle(sk, phase) {
  return sk.phasen.length > 1 ? `${sk.bezeichnung} ${phase}` : sk.bezeichnung;
}

// Messort einer Messung unter Spannung (sim-tie): an einer Endstelle alle
// Messspitzen an die Kontakte der Dose, ohne Endstelle (Anlage ohne
// Steckdosen-Platzierung) an die Abgangsklemmen, Grün dann an die PE-Klemme.
function sonde(anlage, sk, funktion, endstelle) {
  if (endstelle) return { endstelle, netz: aderNetz(sk, funktion) };
  return funktion === 'PE' ? peZiel(anlage) : { netz: aderNetz(sk, funktion) };
}

// Hinweis zum Messort von Zi/ΔU und Zs (sim-tie): gemessen wird an allen
// Endstellen des Stromkreises, der Fahrplan zeigt nur die mit dem
// schlechtesten Wert (`endstelle`).
function ortHinweis(endstellen, endstelle, groesse) {
  if (!endstelle) return 'an den Abgangsklemmen';
  if (endstellen.length <= 1) return `an der Endstelle ${endstelle} (Kontakte der Dose)`;
  return `an allen Endstellen des Stromkreises (${endstellen.join(', ')}); eingetragen wird der schlechteste Wert. Gezeigt ist die Endstelle mit dem schlechtesten ${groesse}: ${endstelle}`;
}

// Misst `messe(ort, geraet)` an allen Endstellen des Stromkreises ohne
// Aufzeichnung und zeichnet danach nur die Messung an der Endstelle mit dem
// schlechtesten Wert (`groesse`, siehe schlechtesteMessung()) auf, bei
// Gleichstand die erste (sim-tie). Mit nur einer Endstelle (oder keiner:
// Abgangsklemmen) wird gleich aufgezeichnet.
async function messeSchlechtesteEndstelle(anlage, sk, groesse, messe) {
  const endstellen = endstellenVon(anlage, sk);
  let ort = endstellen[0] ?? null;
  if (endstellen.length > 1) {
    const messungen = [];
    for (const endstelle of endstellen) messungen.push({ ...await messe(endstelle, stumm, endstellen), endstelle });
    ort = schlechtesterWert(messungen.map((m) => m[groesse]), messungen).endstelle;
  }
  return { ...await messe(ort, messgeraet, endstellen), endstelle: ort };
}

// Zs (sim-24c, sim-tie): alle drei Messspitzen an der Endstelle `endstelle`,
// damit PE-Fehler am Stromkreis in der Schleife L-PE liegen. `geraet` =
// messgeraet (aufgezeichnet) oder stumm.
async function messeUeberstromschutz(testcase, anlage, sk, phase, endstelle, geraet = messgeraet, endstellen = []) {
  const ctx = await basis.starteTestUmgebung(testcase);
  geraet.abschnittBeginnen(
    `${messstelle(sk, phase)}: Überstromschutz (Zs)${endstelle ? ` an Endstelle ${endstelle}` : ''}`,
    `Anlage normal energisiert (kein Abklemmen nötig) - LS-Typenschild (${sk.ls.char}/${sk.ls.in}A) am Messgerät einstellen, dann Schleifenimpedanz ${ortHinweis(endstellen, endstelle, 'Zs')} messen.`
  );
  await geraet.drehknopfAufModus(ctx, 'ZS');
  await geraet.stelleEin(ctx, 'lsTyp', sk.ls.char);
  await geraet.stelleEin(ctx, 'bemessungsstrom', `${sk.ls.in}A`);
  await geraet.messspitzeSetzen(ctx, sonde(anlage, sk, phase, endstelle)); // schwarz
  await geraet.messspitzeSetzen(ctx, sonde(anlage, sk, 'N', endstelle)); // blau
  await geraet.messspitzeSetzen(ctx, sonde(anlage, sk, 'PE', endstelle)); // grün
  await geraet.testDruecken(ctx);
  const zs = await geraet.leseWert(ctx, 'hauptmesswert');
  const ik = await geraet.leseWert(ctx, 'isc');
  geraet.abschnittEnde();
  await ctx.schliessen();
  return { zs: nurZahl(zs), ik: nurZahl(ik) };
}

// Zs der Hauptleitung (sim-aon): dort messen, wo die Stromzufuhr von außen
// kommt (Einspeiseklemme bzw. Eingang des Hauptschalters, siehe
// einspeisungAdern()), L-PE je Außenleiter. Die Einspeisung führt immer
// Spannung, der Zustand des Hauptschalters spielt keine Rolle. In der HV am
// HLAK-Abgang, wo die Hauptleitung zur UV beginnt (hauptleitungZiele()).
// `leiter` = { funktion, ziel }.
async function messeHauptleitungZs(testcase, anlage, leiter) {
  const { n } = hauptleitungZiele(anlage);
  const ctx = await starteAbschnitt(testcase, anlage);
  messgeraet.abschnittBeginnen(
    `Hauptleitung ${leiter.funktion}: Schleifenimpedanz (Zs)`,
    istHv(anlage)
      ? 'An den Abgängen der HLAK, wo die Hauptleitung zur UV beginnt, die Schleifenimpedanz L-PE messen: Drehknopf auf ZS, Messspitzen auf den Außenleiter, N und PE, TEST.'
      : 'An der Einspeisung, wo die Zuleitung von außen ankommt, die Schleifenimpedanz L-PE messen: Drehknopf auf ZS, Messspitzen auf den Außenleiter, N und PE, TEST.'
  );
  await messgeraet.drehknopfAufModus(ctx, 'ZS');
  await messgeraet.messspitzeSetzen(ctx, leiter.ziel); // schwarz
  await messgeraet.messspitzeSetzen(ctx, n); // blau
  await messgeraet.messspitzeSetzen(ctx, peZiel(anlage)); // grün
  await messgeraet.testDruecken(ctx);
  const zs = await messgeraet.leseWert(ctx, 'hauptmesswert');
  const ik = await messgeraet.leseWert(ctx, 'isc');
  messgeraet.abschnittEnde();
  await ctx.schliessen();
  return { phase: leiter.funktion, zs: nurZahl(zs), ik: nurZahl(ik) };
}

// Kabelangaben der Hauptleitung (Zuleitung von außen): Aderanzahl aus
// Außenleitern, N und PE an der Einspeisung, Querschnitt des kleinsten
// Außenleiters. In der HV die Hauptleitung zur UV an den HLAK-Abgängen (je
// Klemme die erste Ader, Schraube a3).
function hauptleitungKabel(anlage) {
  if (istHv(anlage)) {
    const adern = anlage.hlak.klemmen.map((k) => k.abgang.leitung.adern[0]).filter(Boolean);
    const querschnitt = Math.min(...adern.filter((a) => a.funktion.startsWith('L')).map((a) => a.querschnitt_mm2));
    return {
      kabelTyp: adern[0]?.kabeltyp ?? 'NYM-J',
      kabelAnzahl: String(adern.length),
      kabelQuerschnitt: String(querschnitt).replace('.', ',')
    };
  }
  const { aussenleiter, n, pe } = einspeisungAdern(anlage);
  const adern = [...aussenleiter, n, pe].filter(Boolean);
  const querschnitt = Math.min(...aussenleiter.map((a) => a.querschnitt_mm2));
  return {
    kabelTyp: anlage.hauptsicherung.eingang.leitung.typ,
    kabelAnzahl: String(adern.length),
    kabelQuerschnitt: String(querschnitt).replace('.', ',')
  };
}

// Zi (L-N-Schleifenimpedanz statt L-PE wie bei Zs) - Modus ZI, nur Schwarz
// (L)/Blau (N) nötig, PE spielt hier keine Rolle (siehe ziTestKlick() in
// controller/app.js).
// Grenzwert für den Spannungsfall (docs/BEDIENERPROZESS.md "Überprüfung
// Spannungsfall": unter 3,5 %), wird am Messgerät in der ΔU-Ansicht
// eingestellt (Ampel) und entscheidet i.O./n.i.O. im Protokoll.
const SPANNUNGSFALL_GRENZWERT_PROZENT = 3.5;

// Zi und, mit denselben Messspitzen, der Spannungsfall ΔU (sim-lgf): nach
// der Zi-Messung in die ΔU-Ansicht wechseln, Grenzwert einstellen, TEST.
// ΔU braucht das vorher per CAL gemessene Zref (Abschnitt "Zref am
// Verteiler"). Danach zurück zur Zl-Ansicht.
// Stellt in einer frischen Testumgebung den Zustand her, den das Replay
// nach dem Abschnitt "Zref am Verteiler" hat: Zref im Messgerät
// gespeichert. Direkt über `basis` (nicht aufgezeichnet). Danach Messgerät
// aus und wieder ein - das entfernt die Hilfs-Messspitzen und setzt die
// Einstellungen zurück, Zref bleibt gespeichert (controller/app.js
// setzeBearbeitungenZurueck()). `ctx` wird auf diesen Stand nachgeführt.
async function bereiteZrefVor(ctx, anlage) {
  const grundwerte = { ...ctx.werte };
  const { l, n } = zrefZiele(anlage);
  await basis.drehknopfAufModus(ctx, 'ZI');
  await basis.wechsleAnsicht(ctx);
  await basis.messspitzeSetzen(ctx, l);
  await basis.messspitzeSetzen(ctx, n);
  await basis.messspitzeSetzen(ctx, peZiel(anlage));
  await basis.calDruecken(ctx);
  await ctx.page.getByText('ON/OFF', { exact: true }).click();
  await ctx.page.getByText('ON/OFF', { exact: true }).click();
  Object.assign(ctx, { modus: 'ZI', ansicht: 'standard', zone: 0, werte: grundwerte });
}

async function messeZi(testcase, anlage, sk, phase, endstelle, geraet = messgeraet, endstellen = []) {
  const ctx = await basis.starteTestUmgebung(testcase);
  await bereiteZrefVor(ctx, anlage);
  geraet.abschnittBeginnen(
    `${messstelle(sk, phase)}: Zi (L-N) und Spannungsfall${endstelle ? ` an Endstelle ${endstelle}` : ''}`,
    `Anlage normal energisiert - LS-Typenschild (${sk.ls.char}/${sk.ls.in}A) am Messgerät einstellen, dann L-N-Schleifenimpedanz ${ortHinweis(endstellen, endstelle, 'Zi')} messen. Mit denselben Messspitzen in die ΔU-Ansicht wechseln, Grenzwert ${String(SPANNUNGSFALL_GRENZWERT_PROZENT).replace('.', ',')} % einstellen und mit TEST den Spannungsfall gegenüber Zref messen.`
  );
  await geraet.drehknopfAufModus(ctx, 'ZI');
  await geraet.stelleEin(ctx, 'lsTyp', sk.ls.char);
  await geraet.stelleEin(ctx, 'bemessungsstrom', `${sk.ls.in}A`);
  await geraet.messspitzeSetzen(ctx, sonde(anlage, sk, phase, endstelle)); // schwarz
  await geraet.messspitzeSetzen(ctx, sonde(anlage, sk, 'N', endstelle)); // blau
  await geraet.testDruecken(ctx);
  const zi = await geraet.leseWert(ctx, 'hauptmesswert');
  const ik = await geraet.leseWert(ctx, 'isc');
  await geraet.wechsleAnsicht(ctx);
  await geraet.stelleEin(ctx, 'spannungsfall', SPANNUNGSFALL_GRENZWERT_PROZENT);
  await geraet.testDruecken(ctx);
  const deltaU = await geraet.leseWert(ctx, 'deltaU');
  await geraet.wechsleAnsicht(ctx);
  geraet.abschnittEnde();
  await ctx.schliessen();
  return { zi: nurZahl(zi), ik: nurZahl(ik), deltaU: nurZahl(deltaU) };
}

// Ein RCD Typ B/B+ wird zweimal geprüft (sim-24l): mit Wechselstrom (Einstellung
// AC) und mit glattem Gleichstrom (Einstellung B bzw. B+). `art` = 'AC' oder
// 'DC'; ohne `art` stellt der Fahrplan den Typ vom Typenschild ein.
// `rcd` ist der RCD des Stromkreises: der Gruppen-RCD oder der RCD-Teil
// eines RCBO (siehe alleStromkreise()). Gemessen wird an der ersten Endstelle
// des Stromkreises (sim-tie), ohne Endstelle an den Abgangsklemmen.
async function messeRcd(testcase, anlage, sk, rcd, art = null) {
  const [endstelle] = endstellenVon(anlage, sk);
  const ctx = await basis.starteTestUmgebung(testcase);
  const geraet = rcd.rcbo ? 'RCBO' : 'RCD';
  const typEinstellung = art === 'AC' ? 'AC' : rcd.typ;
  const stromart = art === 'AC' ? ' mit Wechselstrom (Einstellung AC)' : art === 'DC' ? ` mit glattem Gleichstrom (Einstellung ${rcd.typ})` : '';
  messgeraet.abschnittBeginnen(
    `${sk.bezeichnung}: RCD-Auslösung${stromart} (FI/RCD)${endstelle ? ` an Endstelle ${endstelle}` : ''}`,
    `${rcd.name}-Typenschild (${rcd.in_ma}mA, Typ ${rcd.typ}) am Messgerät einstellen, ${art ? `Typ auf ${typEinstellung} stellen, ` : ''}dann Fehlerstrom-Auslösung ${endstelle ? `an der Endstelle ${endstelle} (erste Endstelle des Stromkreises)` : 'an den Abgangsklemmen'} testen - löst den ${geraet} danach automatisch aus, danach wieder einschalten.${art ? ` Ein ${geraet} Typ ${rcd.typ} wird mit Wechselstrom und mit glattem Gleichstrom geprüft, hinter jedem seiner LS an dessen erster Endstelle; je Prüfart eine eigene Zeile im Protokoll mit dem schlechtesten Wert.` : ''}`
  );
  await messgeraet.drehknopfAufModus(ctx, 'FI/RCD');
  await messgeraet.stelleEin(ctx, 'fehlerstrom', `${rcd.in_ma}mA`);
  await messgeraet.stelleEin(ctx, 'typ', typEinstellung);
  await messgeraet.messspitzeSetzen(ctx, sonde(anlage, sk, sk.phasen[0], endstelle)); // schwarz
  await messgeraet.messspitzeSetzen(ctx, sonde(anlage, sk, 'N', endstelle)); // blau
  await messgeraet.messspitzeSetzen(ctx, sonde(anlage, sk, 'PE', endstelle)); // grün
  await messgeraet.testDruecken(ctx);
  const imess = await messgeraet.leseWert(ctx, 'hauptmesswert');
  const auslZeit = await messgeraet.leseWert(ctx, 't');
  // "Umess (V)" im Prüfprotokoll ist die gemessene Berührungsspannung
  // (gegen die der UL-Grenzwert in der Spaltenüberschrift geprüft wird),
  // NICHT die Netzspannung vor dem Test - das liefert "Uci" im FI/RCD-Modus.
  const umess = await messgeraet.leseWert(ctx, 'uci');
  // RCD wieder einschalten (User-Fund 2026-08-06, dieselbe Ursache wie die
  // Trennstelle bei Riso, siehe ARCHITEKTUR.md "Trennstelle nach Riso
  // wieder schließen"): der TEST-Klick löst den Hebel automatisch aus
  // (siehe fircdTestKlick() in controller/app.js), bleibt aber offen -
  // versorgt das RCD wie hier MEHRERE Stromkreise gemeinsam (eine ganze
  // `gruppe`, nicht nur `sk`), wären ALLE nachfolgenden Zi/Zs/RCD-Tests
  // dieser Gruppe ohne Spannung und lieferten keinen Wert.
  await messgeraet.hebelSchalten(ctx, rcd.name);
  messgeraet.abschnittEnde();
  await ctx.schliessen();
  return { imess: nurZahl(imess), auslZeit: nurZahl(auslZeit), umess: nurZahl(umess), endstelle: endstelle ?? null };
}

// Rechtsdrehfeld (Erproben-Prüfpunkt "Rechtsdrehfeld (Drehstromsteckdosen)") -
// nur relevant für dreiphasige Stromkreise. Sonden in Reihenfolge L1
// (schwarz)/L2 (blau)/L3 (grün) an der Endstelle, Anlage normal
// energisiert (kein Abklemmen nötig, anders als bei RISO). Liefert
// "1.2.3." (Rechtsdrehfeld, korrekt) oder "3.2.1." (Linksdrehfeld,
// vertauschte Phasen), siehe controller/app.js berechnePhasenfolge().
//
// Gemessen wird an den Kontakten L1/L2/L3 der Dose (sim-wme): Sind dort zwei
// Außenleiter vertauscht angeklemmt, sitzt am Kontakt eine andere Ader
// (`ader.kontakt`), und das Messgerät zeigt "3.2.1.". Ohne Endstelle (Anlage
// ohne Steckdosen-Platzierung) an den Adern des Stromkreises.
async function messeRechtsdrehfeld(testcase, sk, endstelle) {
  const ctx = await basis.starteTestUmgebung(testcase);
  messgeraet.abschnittBeginnen(
    endstelle ? `Rechtsdrehfeld an ${sk.bezeichnung} Endstelle ${endstelle}` : `Rechtsdrehfeld an ${sk.bezeichnung} (Drehstromsteckdose)`,
    'Anlage normal energisiert - Phasenfolge über V~ an den Kontakten L1/L2/L3 der Dose prüfen (Schwarz/Blau/Grün).'
  );
  await messgeraet.drehknopfAufModus(ctx, 'V~');
  const amKontakt = (kontakt) => sk.leitung.adern.find((a) => (a.kontakt ?? a.funktion) === kontakt).netz;
  for (const kontakt of ['L1', 'L2', 'L3']) { // schwarz, blau, grün
    await messgeraet.messspitzeSetzen(ctx, endstelle ? { endstelle, netz: amKontakt(kontakt) } : { netz: amKontakt(kontakt) });
  }
  const phasenfolge = await messgeraet.leseWert(ctx, 'phasenfolge');
  messgeraet.abschnittEnde();
  await ctx.schliessen();
  return phasenfolge;
}

// RCD Typ B und B+ werden mit Wechsel- und mit Gleichstrom geprüft (sim-24l),
// ebenso ein RCBO Typ B/B+ (sim-8as). `rcd` aus alleStromkreise().
function istGleichstromRcd(rcd) {
  return ['B', 'B+'].includes(rcd?.typ);
}

// Nummer n des Kennzeichens F3-n je RCD (sim-24l): alle RCD der Anlage von
// links oben nach rechts unten gezählt, in derselben Reihenfolge wie
// alleStromkreise(). Liefert Map Bauteilname -> n.
function rcdNummern(anlage) {
  const nummern = new Map();
  for (const { gruppe } of alleStromkreise(anlage)) {
    if (gruppe.rcd && !nummern.has(gruppe.rcd.name)) nummern.set(gruppe.rcd.name, nummern.size + 1);
  }
  return nummern;
}

// Betriebsmittelkennzeichen je Schutzorgan nach unserer Zählung, siehe
// standardKennzeichen() in model/kennzeichen.js. Ein RCBO steht nur einmal
// drin (er ist LS und RCD zugleich).
function kennzeichen(anlage) {
  return standardKennzeichen(anlage);
}

// Soll für Nr. je Schutzorgan (sim-mb5): Map Bauteilname -> { kz, frei }.
// Regeln in kennzeichenDerAnlage() (model/kennzeichen.js), gemeinsam mit den
// Dosen-Schildern (sim-2ax).
function nrSoll(anlage) {
  return kennzeichenDerAnlage(anlage);
}

// Kabel-Befunde aus leitungsBefunde() als Text für den Fahrplan (sim-14b):
// vorn das Kennzeichen des LS (Stromkreis) oder des RCD (Zuleitung zum RCD),
// sonst der Name aus dem Befund (Hauptleitung).
function leitungsBefundTexte(anlage, befunde) {
  const nummern = nrSoll(anlage);
  const lsVon = new Map(alleStromkreise(anlage).map(({ sk }) => [sk.bezeichnung, nummern.get(sk.ls.name).kz]));
  return befunde.map((b) => `${lsVon.get(b.sk) ?? nummern.get(b.sk)?.kz ?? b.sk} ${b.ort}: ${b.text}`);
}

// RCD mit defekter Prüftaste (sim-iw3), die kein erwarteter Mängel-Punkt
// nennt. Genannt heißt: ein Schlüsselwort enthält "Prüftaste" oder
// "Testtaste" oder das Kennzeichen F3-n dieses RCD. Liefert die Bauteilnamen.
function ungenannteDefektePruefTasten(anlage) {
  const norm = (text) => String(text).toLowerCase().replace(/ä|ae/g, 'a').replace(/ü|ue/g, 'u').replace(/[^a-z0-9]/g, '');
  const woerter = (anlage.erwartete_maengel ?? []).flatMap((p) => p.schluesselwoerter.map(norm));
  const nummern = new Map([...nrSoll(anlage)].map(([name, { kz }]) => [name, kz]));
  const rcds = [...new Map(alleStromkreise(anlage).filter(({ rcd }) => rcd).map(({ rcd }) => [rcd.name, rcd])).values()];
  return rcds.filter((rcd) => {
    if (!rcd.prueftaste_defekt) return false;
    const kz = norm(nummern.get(rcd.name));
    return !woerter.some((w) => w.includes('pruftaste') || w.includes('testtaste') || w === kz || w.startsWith(`${kz}defekt`));
  }).map((rcd) => rcd.name);
}

// Nennt ein erwarteter Mängel-Punkt Kabel und Leitungen (sim-frs.2)? Genannt
// heißt: ein Schlüsselwort beginnt mit Kabel, Leitung, Ader, Querschnitt oder
// Verdrahtung.
function leitungsMangelGenannt(anlage) {
  const woerter = (anlage.erwartete_maengel ?? []).flatMap((p) => p.schluesselwoerter.map((w) => String(w).toLowerCase()));
  return woerter.some((w) => ['kabel', 'leitung', 'ader', 'querschnitt', 'verdrahtung'].some((s) => w.startsWith(s)));
}

// Alle Stromkreise mit ihrer Gruppe und ihrem RCD (`rcd`): dem Gruppen-RCD
// oder dem RCD-Teil eines RCBO (sim-8as) unter dem Namen des LS, mit dem
// Nennstrom des LS und `rcbo: true`; null ohne RCD.
function alleStromkreise(anlage) {
  const liste = [];
  for (const hutschiene of anlage.hutschienen ?? []) {
    for (const gruppe of hutschiene.gruppen ?? []) {
      for (const sk of gruppe.stromkreise) {
        const rcd = gruppe.rcd ?? (sk.ls.rcbo ? { ...sk.ls.rcbo, name: sk.ls.name, nennstrom_a: sk.ls.in, rcbo: true } : null);
        liste.push({ sk, gruppe, rcd });
      }
    }
  }
  return liste;
}

// --- Felder außerhalb der Messtabelle (sim-ovt, sim-s4j) ---
//
// Der Fahrplan füllt das ganze Prüfprotokoll so aus, wie der Check es
// verlangt (PROTOKOLL_REGELN in model/protokoll_soll.js, Schritt
// protokollFeld). Replay und PDF nutzen dieselben Schritte.

// Beispielwerte für Felder, deren Inhalt der Check nicht vorgibt (Art
// pflicht), aus docs/BEDIENERPROZESS.md. Nächster Prüftermin: mit Mängeln in
// drei Monaten, sonst in vier Jahren.
const PRUEFER = 'Max Mustermann';
const BEISPIEL_TEXTE = {
  Auftragnehmer: `${PRUEFER}, An der Felden 2, 71468 Tailfingen`,
  'Beauftragter des Auftraggebers': 'Kathi Katz',
  Prüfer: PRUEFER,
  Unterschrift: PRUEFER
};
const PRUEFTERMIN = { mitMaengeln: 'in 3 Monaten', ohneMaengel: 'in 4 Jahren' };

// Seite 2 (sim-s4j): je Punkt der Anlage eine Linie mit seinem ersten
// Schlüsselwort, in der Reihenfolge der Tabelle (Entscheidung des Menschen,
// 2026-11-22). Ohne Punkte bleibt die Tabelle leer (Entscheidung des
// Menschen, 2026-12-08).
const LINIEN_SEITE_2 = 11;

// Gegenteil der Option bei Mängeln (einsAus mit beiMaengeln).
const OHNE_MANGEL_OPTION = { 'Mängel festgestellt': 'Keine Mängel festgestellt', Nein: 'Ja' };

function seite2Linien(anlage, schluessel) {
  const punkte = (schluessel === 'maengel' ? anlage.erwartete_maengel : anlage.erwartete_beurteilung) ?? [];
  if (punkte.length > LINIEN_SEITE_2) {
    throw new Error(`${punkte.length} Punkte unter ${schluessel === 'maengel' ? 'Mängel' : 'Beurteilung'}, auf Seite 2 sind nur ${LINIEN_SEITE_2} Linien`);
  }
  // Ein Schlüsselwort aus Teilen ("Dose + Beschriftung", sim-2ax) als Text
  // mit allen Teilen.
  return punkte.map((p) => p.schluesselwoerter[0].replace(/\s+\+\s+/g, ' '));
}

// Schritt-Argumente [ziel, wert] für eine Regel, null = nichts eintragen
// (keinKreuz, Rechtsdrehfeld ohne Drehstrom). `mangel` wie im Check
// (pruefeProtokoll() in controller/protokoll_check.js).
function feldFuerRegel(regel, anlage, mangel) {
  if (regel.nurMitDrehstrom && !hatDrehstromEndstelle(anlage)) return null;
  const ziel = { abschnitt: regel.abschnitt, label: regel.label };
  switch (regel.art) {
    case 'fest': return [ziel, regel.alternativen?.[0] ?? regel.werte ?? regel.wert];
    case 'zahl': return [ziel, '1234'];
    case 'datum': return [ziel, HEUTE];
    case 'pflicht': {
      const wert = regel.label === 'Nächster Prüftermin'
        ? PRUEFTERMIN[mangel ? 'mitMaengeln' : 'ohneMaengel'] : BEISPIEL_TEXTE[regel.label];
      if (!wert) throw new Error(`Kein Beispielwert für Pflichtfeld "${regel.label}" (BEISPIEL_TEXTE)`);
      return [ziel, wert];
    }
    case 'ausAnlage': return [ziel, anlage[regel.feld] ?? (regel.feld === 'bezeichnung' ? anlage.name : null) ?? 'Raum XYZ'];
    case 'ortDatumUnterschrift': return [ziel, `${regel.ort}, ${HEUTE}, ${PRUEFER}`];
    case 'auswahl': return [ziel, { option: regel.wert }];
    case 'einsAus': return [ziel, { option: mangel ? regel.beiMaengeln : OHNE_MANGEL_OPTION[regel.beiMaengeln] }];
    case 'option': return [ziel, { option: regel.label }];
    case 'kreuz': case 'angekreuzt': return [ziel, 'i.O.'];
    case 'nio': return [ziel, 'n.i.O.'];
    case 'messgeraet': return [{ abschnitt: regel.abschnitt, label: '1' }, regel.werte];
    case 'text': {
      const linien = seite2Linien(anlage, regel.punkte);
      return linien.length > 0 ? [{ abschnitt: regel.abschnitt }, linien] : null;
    }
    case 'keinKreuz': return null;
    default: throw new Error(`Unbekannte Regel-Art "${regel.art}" (${regel.abschnitt}: ${regel.label})`);
  }
}

// Felder der Regeln aus den genannten Abschnitten, ohne die Prüfpunkte in
// `ohne` (schon als protokollAnkreuzen im Fahrplan).
function felderFuer(abschnitte, anlage, mangel, ohne = []) {
  return PROTOKOLL_REGELN
    .filter((r) => abschnitte.includes(r.abschnitt) && !ohne.includes(r.label))
    .map((r) => feldFuerRegel(r, anlage, mangel))
    .filter(Boolean);
}

// Abschnitte des Protokolls in der Reihenfolge, in der der Fahrplan sie
// ausfüllt. Jede Regel gehört zu genau einer Gruppe.
const ABSCHNITTE_KOPF = ['Kopfdaten', 'Netz', 'Verwendete Messgeräte (nach VDE 0413)'];
const ABSCHNITTE_BESICHTIGEN = ['Besichtigen'];
const ABSCHNITTE_ERPROBEN = ['Erproben'];
const ABSCHNITTE_ABSCHLUSS = ['Durchgängigkeit Potentialausgleich nachgewiesen', 'Prüfergebnis', 'Abschluss – Auftraggeber', 'Abschluss – Prüfer'];
const ABSCHNITTE_SEITE_2 = [TITEL_MAENGEL, TITEL_BEURTEILUNG, 'Abschluss'];
{
  const bekannt = [ABSCHNITTE_KOPF, ABSCHNITTE_BESICHTIGEN, ABSCHNITTE_ERPROBEN, ABSCHNITTE_ABSCHLUSS, ABSCHNITTE_SEITE_2].flat();
  const fehlt = [...new Set(PROTOKOLL_REGELN.map((r) => r.abschnitt))].filter((a) => !bekannt.includes(a));
  if (fehlt.length > 0) throw new Error(`Abschnitt ohne Platz im Fahrplan: ${fehlt.join(', ')}`);
}

// Eigener Abschnitt, der Felder außerhalb der Messtabelle ausfüllt.
// `felder` = [[ziel, wert]] aus feldFuerRegel().
async function fuelleFelder(testcase, titel, begruendung, felder) {
  const ctx = await basis.starteTestUmgebung(testcase);
  messgeraet.abschnittBeginnen(titel, begruendung);
  for (const [ziel, wert] of felder) await messgeraet.protokollFeld(ctx, ziel, wert);
  messgeraet.abschnittEnde();
  await ctx.schliessen();
}

// Standard-Berührungsspannungsgrenze UL - siehe BEDIENERPROZESS.md
// "Bekannte Fehler" #4: das Eingabefeld in der "Umess (V)"-Spaltenüberschrift
// ist bewusst standardmäßig leer (der Prüfling muss den für die jeweilige
// Anlage/Umgebung geltenden Wert selbst kennen), 50V ist aber die in den
// allermeisten Umgebungen (trockene Räume) geltende Regel - die
// automatisierte Prüfprotokoll-Erstellung trägt sie deshalb ein.
const UL_GRENZWERT_STANDARD = '50';

// Füllt das Protokoll für die PDF mit den Protokoll-Schritten des Fahrplans,
// so wie das Replay (controller/fahrplan_ausfuehrung.js), dazu UL.
async function fuelleProtokoll(testcase, fahrplan) {
  const ctx = await basis.starteTestUmgebung(testcase);
  const schritte = fahrplan.abschnitte.flatMap((a) => a.schritte)
    .filter((s) => ['protokollEintragen', 'protokollAnkreuzen', 'protokollFeld'].includes(s.funktion));
  await ctx.page.evaluate(async ({ schritte, ulGrenzwert }) => {
    const { fuehreSchrittAus } = await import('/controller/fahrplan_ausfuehrung.js');
    for (const schritt of schritte) fuehreSchrittAus(schritt);
    const ulEingabe = document.querySelector('#protokoll .pf-scroll table th input.pf-feld');
    if (ulEingabe) ulEingabe.value = ulGrenzwert;
  }, { schritte, ulGrenzwert: UL_GRENZWERT_STANDARD });
  return ctx;
}

// Lesbare Spaltennamen für die Fahrplan-Beschreibung (protokollEintragen).
const SPALTEN_NAMEN = {
  nr: 'Nr.', ziel: 'Stromkreis / Zielbezeichnung', kabelTyp: 'Leitung Typ', kabelAnzahl: 'Leitung Anzahl Adern',
  kabelQuerschnitt: 'Leitung Querschnitt (mm²)', rpe: 'Rpe (Ω)', risoOhne: 'Riso ohne Verbraucher (MΩ)', risoMit: 'Riso mit Verbraucher (MΩ)',
  ueArt: 'Überstromschutz Art', ueIn: 'Überstromschutz In (A)', zs: 'Zs (Ω)', ik: 'Ik L-PE (A)', zi: 'Zi (Ω)', ikLn: 'Ik L-N (A)',
  rcdInArt: 'RCD In/Art', rcdIdn: 'RCD IΔn (mA)', rcdImess: 'RCD Imess (mA)', rcdAuslZeit: 'RCD Auslösezeit (ms)', rcdUmess: 'RCD Umess (V)'
};

const ENDSTELLEN_MEHRZAHL = {
  Steckdose: 'Steckdosen', Lichtauslass: 'Lichtauslässe', Drehstromsteckdose: 'Drehstromsteckdosen',
  '5-polige Anschlussdose': '5-polige Anschlussdosen', '5-poliger Kabelabzweigkasten': '5-polige Kabelabzweigkästen'
};

// Stromkreis-Bezeichnung, wie der Benutzer sie selbst ermitteln kann
// (Entscheidung zu sim-nt2): Position des LS im Verteiler von links und
// Art/Anzahl der zugeordneten Endstellen, z.B. "LS1: 2 Steckdosen". Auf den
// Geräten steht nur das Typenschild, SK-Namen sieht der Benutzer nicht.
// Bei gemischten Endstellen (sim-lfi) je Typ in Reihenfolge des ersten
// Auftretens, z.B. "LS1: 2 Steckdosen, 1 Lichtauslass".
function stromkreisBezeichnung(anlage, sk, position) {
  const typen = (anlage.steckdosen_platzierung ?? [])
    .filter((p) => p.sk === sk.bezeichnung)
    .map((p) => p.endstelle ?? sk.endstelle);
  if (typen.length === 0) return `LS${position}`;
  const anzahlJeTyp = new Map();
  for (const typ of typen) anzahlJeTyp.set(typ, (anzahlJeTyp.get(typ) ?? 0) + 1);
  const teile = [...anzahlJeTyp].map(([typ, anzahl]) => `${anzahl} ${anzahl === 1 ? typ : (ENDSTELLEN_MEHRZAHL[typ] ?? typ)}`);
  return `LS${position}: ${teile.join(', ')}`;
}

// Eigener Abschnitt, der die gerade gemessenen Werte ins Prüfprotokoll
// einträgt (sim-nt2) - nach jeder Messart, damit das Replay das Protokoll
// so ausfüllt wie ein Prüfer: erst alle Rpe, dann alle Riso usw.
// `eintraege` = [{ zeile, spalte (Schlüssel aus SPALTE), wert }].
// Schaltet nichts, deshalb ohne Startzustand.
// Liefert die tatsächlich eingetragenen Einträge (Spalte als Index) zurück.
async function trageEin(testcase, titel, begruendung, eintraege) {
  const ctx = await basis.starteTestUmgebung(testcase);
  messgeraet.abschnittBeginnen(titel, begruendung);
  const eingetragen = [];
  for (const { zeile, spalte, wert, frei } of eintraege) {
    if (wert === undefined || wert === null || wert === '') continue;
    // Eigenes Kennzeichen in Nr. (sim-mb5): der Check liest `frei` aus dem Ziel.
    const mitFrei = spalte === 'nr' && frei ? { frei } : {};
    await messgeraet.protokollEintragen(ctx, { zeile, spalte: SPALTE[spalte], spaltenName: SPALTEN_NAMEN[spalte], ...mitFrei }, wert);
    eingetragen.push({ zeile, spalte: SPALTE[spalte], wert });
  }
  messgeraet.abschnittEnde();
  await ctx.schliessen();
  return eingetragen;
}

// Eigener Abschnitt, der Prüfpunkte ankreuzt (Besichtigen, Erproben).
// `punkte` = [{ punkt, ergebnis: 'i.O.' | 'n.i.O.' }].
// `felder` = weitere Prüfpunkte des Abschnitts ohne Vorgabe aus der Anlage
// (protokollFeld, sim-ovt), der Check verlangt dort nur ein Kreuz.
async function kreuzeAn(testcase, titel, begruendung, punkte, felder = []) {
  const ctx = await basis.starteTestUmgebung(testcase);
  messgeraet.abschnittBeginnen(titel, begruendung);
  for (const { punkt, ergebnis } of punkte) await messgeraet.protokollAnkreuzen(ctx, punkt, ergebnis);
  for (const [ziel, wert] of felder) await messgeraet.protokollFeld(ctx, ziel, wert);
  messgeraet.abschnittEnde();
  await ctx.schliessen();
}

// Führt alle Messungen für eine Anlage durch und liefert sowohl die
// PDF-Tabellenzeilen (`zeilen`, `erprobenPunkte` - für `fuelleProtokoll()`)
// als auch eine kompakte, benannte Zusammenfassung (`ergebnisse` - für
// automatisierte Tests, siehe test_pruefprotokoll.js). Bewusst OHNE
// Datei-/PDF-Nebenwirkungen (kein `fs.writeFileSync`, kein `page.pdf()`) -
// das macht die Funktion sowohl vom CLI-Teil unten als auch von einem Test
// aufrufbar, ohne dass der Test versehentlich echte Ausgabedateien erzeugt.
async function berechneProtokoll(testcase) {
  const anlage = require(path.join(PROJEKT_ROOT, 'tests', 'visuell', testcase, 'anlage.json'));

  // Hauptleitung (kein eigener Stromkreis in anlage.json): Kabel und Zs an der
  // Einspeisung (sim-aon). Nr. bleibt leer wie in der Praxis (sim-8ol).
  const HAUPTLEITUNG_ZEILE = 2;
  const hauptleitung = { zeile: HAUPTLEITUNG_ZEILE, werte: { ...hauptleitungKabel(anlage) } };
  const stromkreise = alleStromkreise(anlage);
  // Protokollwerte je Stromkreis (Schlüssel aus SPALTE), werden nach jeder
  // Messart ergänzt und eingetragen. Zeile rows[3] ff.
  const protokoll = stromkreise.map((_, i) => ({ zeile: i + 3, werte: {} }));
  const protokollEintraege = [];
  // `frei` (sim-mb5): Nr. dieser Zeile ist ein eigenes Kennzeichen, siehe nrSoll().
  const eintraegeFuer = (spalten) => stromkreise.flatMap((_, i) =>
    spalten.map((spalte) => ({ zeile: protokoll[i].zeile, spalte, wert: protokoll[i].werte[spalte], frei: protokoll[i].frei })));

  // Ablauf nach Messart (Entscheidung zu sim-7c6, Wiederholungsprüfung):
  // 1. Spannung an der Einspeisung, 2. Zuordnung der Endstellen,
  // 3. Freischalten und Spannungsfreiheit, 4. Rpe, 5. Riso, 6. Wieder-
  // einschalten, 7. Zref, Zs der Hauptleitung, Zi/Zs, 8. RCD-Test,
  // 9. Drehfeld. Jede Messart läuft über
  // alle Stromkreise, bevor die nächste beginnt.
  const nummern = nrSoll(anlage);
  const mitKennzeichnung = Boolean(anlage.kennzeichnung);
  const mitRcbo = stromkreise.some(({ sk }) => sk.ls.rcbo);
  const ergebnisse = stromkreise.map(({ sk, rcd }, i) => ({
    sk: sk.bezeichnung, phasen: sk.phasen, messungen: sk.messungen, rcdName: rcd?.name ?? null, rcdTyp: rcd?.typ ?? null,
    zeilenIndex: protokoll[i].zeile
  }));
  const ergebnisVon = (sk) => ergebnisse.find((e) => e.sk === sk.bezeichnung);

  // Kopfdaten zuerst, wie ein Prüfer sie vor der Messung einträgt (sim-ovt).
  await fuelleFelder(testcase, 'Protokoll: Kopfdaten eintragen',
    'Kopfdaten, Netz und Messgerät eintragen: Auftraggeber, Anlage und Standort vom Schild am Verteiler, Prüfung nach DIN VDE 0105-100 als Wiederholungsprüfung, Beginn und Ende Prüfung heute, Netz 400/230 V TN-C-S, Netzbetreiber Stuttgart Netze, Messgerät Benning IT 130.',
    felderFuer(ABSCHNITTE_KOPF, anlage, false));

  console.log('--- Einspeisung ---');
  const einspeisung = [];
  const saetze = einspeisungSondensaetze(anlage);
  for (const [i, satz] of saetze.entries()) {
    const spannungen = await messeEinspeisung(testcase, anlage, satz, { erster: i === 0 });
    console.log(`Einspeisung ${satz.name}:`, spannungen.map((m) => `${m.paar} ${m.wert}V`).join(', '));
    einspeisung.push(...spannungen);
  }
  // In der HV bleibt der SLS bei der Einspeisung ein (messeEinspeisung()).
  const hv = istHv(anlage);
  if (!hv) {
    await schalteHauptschalter(testcase, anlage, {
      titel: 'Einspeisung: Hauptschalter wieder ein',
      begruendung: 'Versorgung geprüft, Anlage für die Zuordnung der Endstellen wieder einschalten.',
      freigeschaltet: true
    });
  }

  console.log('--- Zuordnung ---');
  const zuordnung = [];
  for (const { sk } of stromkreise) {
    for (const endstelle of endstellenVon(anlage, sk)) {
      const z = await messeZuordnung(testcase, anlage, sk, endstelle);
      console.log(`Zuordnung ${endstelle} -> ${sk.ls.name}: ${z.vorher}V, LS aus ${z.lsAus}V, LS wieder ein ${z.lsWiederEin}V`);
      zuordnung.push(z);
    }
  }
  stromkreise.forEach(({ sk }, i) => {
    protokoll[i].frei = nummern.get(sk.ls.name).frei;
    Object.assign(protokoll[i].werte, {
      // Nr. = Betriebsmittelkennzeichen des LS (sim-0ns): F2-1, F2-2, ... in
      // der Reihenfolge im Schaltkasten, von links oben nach rechts unten
      // (Hutschienen von oben nach unten, je Hutschiene von links). Ein LS mit
      // AFDD zählt mit, ein RCBO hat sein eigenes F4-n (sim-8as).
      nr: nummern.get(sk.ls.name).kz,
      ziel: stromkreisBezeichnung(anlage, sk, i + 1),
      kabelTyp: sk.leitung.typ,
      kabelAnzahl: String(sk.leitung.adern.length),
      // Kleinster Querschnitt der Adern (bei Einzeladern mit verschiedenem
      // Querschnitt, sim-frs.2), Dezimalkomma wie bei allen anderen
      // Protokollwerten ("2,5" statt "2.5").
      kabelQuerschnitt: String(Math.min(...sk.leitung.adern.map((a) => a.querschnitt_mm2))).replace('.', ',')
    });
  });
  // Kabeltyp (NYM) wird nicht eingetragen: in der Anlage nicht ablesbar
  // (Entscheidung zu sim-0bn/sim-nt2), steht aber in der PDF.
  protokollEintraege.push(...await trageEin(testcase, 'Protokoll: Stromkreise eintragen',
    `Nach der Zuordnung je Stromkreis eine Zeile anlegen: in Nr. das Kennzeichen des ${mitKennzeichnung && mitRcbo ? 'LS oder RCBO' : 'LS'} (${mitKennzeichnung ? 'wie am Gerät oder in der Legende; fehlt es dort, ein eigenes Kennzeichen, das noch nicht vergeben ist: F2-n für einen LS' + (mitRcbo ? ', F4-n für einen RCBO' : '') : 'F2-1, F2-2, … von links oben nach rechts unten gezählt' + (mitRcbo ? '; ein RCBO hat ein eigenes Kennzeichen F4-1, F4-2, …, ebenso gezählt' : '')}), Bezeichnung (Position des LS und zugeordnete Endstellen), Aderanzahl und Querschnitt der abgehenden Leitung. In der Zeile Hauptleitung Aderanzahl und Querschnitt ${hv ? 'der Hauptleitung zur UV an den Abgängen der HLAK' : 'der Zuleitung an der Einspeisung'}.`,
    [...['kabelAnzahl', 'kabelQuerschnitt'].map((spalte) => ({ zeile: HAUPTLEITUNG_ZEILE, spalte, wert: hauptleitung.werte[spalte] })),
      ...eintraegeFuer(['nr', 'ziel', 'kabelAnzahl', 'kabelQuerschnitt'])]));

  console.log('--- Freischalten ---');
  await schalteHauptschalter(testcase, anlage, hv ? {
    titel: 'Freischalten: SLS aus (alle drei Pole)',
    begruendung: 'Für Rpe und Riso die Anlage freischalten: alle drei Pole des SLS ausschalten. Der SLS bleibt bis nach den Riso-Messungen aus.',
    freigeschaltet: false
  } : {
    titel: 'Freischalten: Hauptschalter aus',
    begruendung: 'Für Rpe und Riso die Anlage freischalten. Der Hauptschalter bleibt bis nach den Riso-Messungen aus.',
    freigeschaltet: false
  });
  for (const { sk } of stromkreise) {
    const e = ergebnisVon(sk);
    e.spannungsfreiheit = [];
    // An allen Messstellen: Abgangsklemmen (Riso) und jede Endstelle (Rpe).
    for (const endstelle of [null, ...endstellenVon(anlage, sk)]) {
      for (const satz of spannungsfreiheitSondensaetze(sk)) {
        e.spannungsfreiheit.push(...await messeSpannungsfreiheit(testcase, anlage, sk, satz, endstelle));
      }
    }
    console.log(`${sk.bezeichnung} Spannungsfreiheit:`, e.spannungsfreiheit.map((m) => `${m.ort} ${m.paar} ${m.wert}V`).join(', '));
  }

  console.log('--- Rpe ---');
  for (const { sk } of stromkreise) {
    const e = ergebnisVon(sk);
    const endstellen = endstellenVon(anlage, sk);
    e.rpeMessungen = [];
    for (const endstelle of (endstellen.length > 0 ? endstellen : [null])) {
      e.rpeMessungen.push(await messeRpe(testcase, anlage, sk, endstelle));
    }
    e.rpe = groessterRpe(e.rpeMessungen.map((m) => m.wert));
    console.log(`${sk.bezeichnung} Rpe:`, e.rpe);
  }
  const hutschienenRpe = [];
  for (const name of hutschienenMitPe(anlage)) {
    const m = await messeRpeHutschiene(testcase, anlage, name);
    console.log(`Hutschiene ${name} Rpe:`, m.wert);
    hutschienenRpe.push(m);
  }
  stromkreise.forEach(({ sk }, i) => { protokoll[i].werte.rpe = ergebnisVon(sk).rpe; });
  protokollEintraege.push(...await trageEin(testcase, 'Protokoll: Rpe eintragen',
    'Je Stromkreis den größten Rpe-Wert seiner Endstellen eintragen.', eintraegeFuer(['rpe'])));

  console.log('--- Riso ---');
  for (const { sk, gruppe } of stromkreise) {
    const e = ergebnisVon(sk);
    e.risoMessungen = [];
    for (const paar of risoPaare(sk)) {
      const messung = await messeRisoOhne(testcase, anlage, sk, gruppe, paar);
      console.log(`${sk.bezeichnung} Riso ${paar.name}:`, messung.wert);
      e.risoMessungen.push(messung);
    }
    e.riso = kleinsterRiso(e.risoMessungen.map((m) => m.wert));
  }
  stromkreise.forEach(({ sk }, i) => { protokoll[i].werte.risoOhne = ergebnisVon(sk).riso; });
  protokollEintraege.push(...await trageEin(testcase, 'Protokoll: Riso eintragen',
    'Je Stromkreis den kleinsten Riso-Wert aller Leiterpaare eintragen.', eintraegeFuer(['risoOhne'])));

  await schalteHauptschalter(testcase, anlage, {
    titel: hv ? 'Wiedereinschalten: SLS ein (alle drei Pole)' : 'Wiedereinschalten: Hauptschalter ein',
    begruendung: 'Rpe und Riso sind abgeschlossen, alle Trennstellen sind geschlossen. Anlage für die Messungen unter Spannung wieder einschalten.',
    freigeschaltet: true
  });

  console.log('--- Zref ---');
  const zref = await messeZref(testcase, anlage);
  console.log('Zref:', zref);

  // Allgemeine Regel (User, 2026-07-31, in BEDIENERPROZESS.md dokumentiert):
  // sitzt ein RCD im Stromkreis, ergibt Zs/Ik L-PE keinen Sinn (der
  // Fehlerstrom liefe über PE, würde also den RCD auslösen) - dann wird
  // NUR Zi/Ik L-N gemessen. OHNE RCD gibt es diese Einschränkung nicht -
  // dort werden BEIDE Messungen gemacht (Zs/Ik L-PE UND Zi/Ik L-N).
  // Jeder Außenleiter wird einzeln gemessen - ein Fehler auf L2 oder L3
  // eines mehrphasigen Stromkreises fiele sonst nicht auf. Die Werte pro
  // Außenleiter stehen in `ergebnis.aussenleiter`. In die Protokollzeile
  // kommt der schlechteste Wert (siehe schlechtesteMessung()).
  console.log('--- Zs Hauptleitung ---');
  const hauptleitungZs = [];
  for (const leiter of hauptleitungZiele(anlage).aussenleiter) {
    const messung = await messeHauptleitungZs(testcase, anlage, leiter);
    console.log(`Hauptleitung Zs ${messung.phase}:`, messung.zs, 'Ik:', messung.ik);
    hauptleitungZs.push(messung);
  }
  const schlechtesterHauptleitungZs = schlechtesteMessung(hauptleitungZs, 'zs');
  Object.assign(hauptleitung.werte, { zs: schlechtesterHauptleitungZs.zs, ik: schlechtesterHauptleitungZs.ik });
  protokollEintraege.push(...await trageEin(testcase, 'Protokoll: Hauptleitung Zs eintragen',
    'In der Zeile Hauptleitung Zs und Ik L-PE eintragen, bei Drehstrom der schlechteste Außenleiter.',
    ['zs', 'ik'].map((spalte) => ({ zeile: HAUPTLEITUNG_ZEILE, spalte, wert: hauptleitung.werte[spalte] }))));

  console.log('--- Zi/Zs ---');
  // Jeder Stromkreis: Zi (für ΔU), ohne RCD zusätzlich Zs (sim-r65).
  for (const { sk, rcd } of stromkreise) {
    const e = ergebnisVon(sk);
    e.aussenleiter = [];
    for (const phase of sk.phasen) {
      // An allen Endstellen gemessen, im Fahrplan nur die schlechteste
      // (sim-tie); Zi und Zs können an verschiedenen Endstellen am
      // schlechtesten sein.
      const { zi, ik: ikLn, deltaU, endstelle: ziOrt } = await messeSchlechtesteEndstelle(anlage, sk, 'zi',
        (ort, geraet, endstellen) => messeZi(testcase, anlage, sk, phase, ort, geraet, endstellen));
      console.log(`${sk.bezeichnung} Zi ${phase}${ziOrt ? ` (${ziOrt})` : ''}:`, zi, 'Ik (L-N):', ikLn, 'ΔU:', deltaU);
      const messung = { phase, zi, ikLn, deltaU, ziOrt };
      if (!rcd) {
        const { zs, ik, endstelle: zsOrt } = await messeSchlechtesteEndstelle(anlage, sk, 'zs',
          (ort, geraet, endstellen) => messeUeberstromschutz(testcase, anlage, sk, phase, ort, geraet, endstellen));
        console.log(`${sk.bezeichnung} Zs ${phase}${zsOrt ? ` (${zsOrt})` : ''}:`, zs, 'Ik:', ik);
        messung.zs = zs;
        messung.ik = ik;
        messung.zsOrt = zsOrt;
      }
      e.aussenleiter.push(messung);
    }
    const schlechtesterZi = schlechtesteMessung(e.aussenleiter, 'zi');
    e.zi = schlechtesterZi.zi;
    e.ikLn = schlechtesterZi.ikLn;
    if (!rcd) {
      const schlechtesterZs = schlechtesteMessung(e.aussenleiter, 'zs');
      e.zs = schlechtesterZs.zs;
      e.ik = schlechtesterZs.ik;
    }
  }
  // Mit RCD kommt Zi/Ik L-N ins Protokoll, ohne RCD Zs/Ik L-PE (sim-1jl).
  // Zi wird ohne RCD trotzdem gemessen, weil der Spannungsfall es braucht.
  stromkreise.forEach(({ sk, rcd }, i) => {
    const e = ergebnisVon(sk);
    Object.assign(protokoll[i].werte, { ueArt: sk.ls.char, ueIn: String(sk.ls.in) },
      rcd ? { zi: e.zi, ikLn: e.ikLn } : { zs: e.zs, ik: e.ik });
  });
  // 2/3-Regel (sim-g0o, model/abschaltbedingung.js): bewertet wird der Wert,
  // der ins Protokoll kommt (mit RCD Zi, ohne RCD Zs). Ein Mangel steht nicht
  // im Fahrplan; wer ihn erwartet, trägt einen Mängel-Punkt in die
  // anforderung.md ein (sim-03t). Hier nur der Hinweis dazu.
  const zweiDrittel = [];
  for (const { sk, rcd } of stromkreise) {
    const e = ergebnisVon(sk);
    const groesse = rcd ? 'Zi' : 'Zs';
    const wert = rcd ? e.zi : e.zs;
    const z = parseFloat(String(wert).replace(',', '.'));
    if (Number.isNaN(z)) continue;
    const b = bewerteAbschaltung(z, sk.ls.char, sk.ls.in);
    const grenze = b.grenzeZ.toFixed(2).replace('.', ',');
    zweiDrittel.push({ stromkreis: sk.bezeichnung, groesse, wert, grenze, mangel: b.mangel });
    if (b.mangel) {
      console.log(`Hinweis 2/3-Regel: ${sk.bezeichnung} ${groesse} ${wert} Ω > ${grenze} Ω (${sk.ls.char}${sk.ls.in}), Mangel, Ampel ${b.ampelGruen ? 'grün' : 'rot'}`);
    }
  }
  if (zweiDrittel.some((m) => m.mangel) && (anlage.erwartete_maengel ?? []).length === 0) {
    console.log('Hinweis 2/3-Regel: die Anlage erwartet keine Mängel. Mängel-Punkt (z.B. Kurzschlussstrom) in anforderung.md eintragen?');
  }

  protokollEintraege.push(...await trageEin(testcase, 'Protokoll: Überstromschutz eintragen',
    'Je Stromkreis LS-Charakteristik und Nennstrom vom Typenschild eintragen, dazu mit RCD Zi/Ik L-N, ohne RCD Zs/Ik L-PE: der schlechteste Wert aller Endstellen, bei Drehstrom auch aller Außenleiter.',
    eintraegeFuer(['ueArt', 'ueIn', 'zs', 'ik', 'zi', 'ikLn'])));

  console.log('--- RCD ---');
  // RCD Typ AC, A, F: eine Messung, die RCD-Werte stehen in der Zeile des
  // Stromkreises. RCD Typ B, B+ (sim-24l): zwei Messungen (Wechselstrom und
  // glatter Gleichstrom), jede in einer eigenen Zeile mit dem Kennzeichen
  // F3-n des RCD; die Zeile des Stromkreises lässt den RCD-Teil leer.
  // Ein RCBO (sim-8as) wird genauso behandelt, mit seinem Kennzeichen F4-n.
  // Typ B/B+ (sim-tie): hinter jedem LS des RCD an dessen erster Endstelle
  // messen, je Prüfart; das Ziel der Zeile nennt die LS, je Messwert kommt
  // der schlechteste (größte) Wert in die Zeile.
  const rcdZeilen = [];
  for (const { sk, rcd } of stromkreise) {
    if (!rcd || !sk.messungen.rcd) continue;
    const { kz, frei } = nummern.get(rcd.name);
    const e = ergebnisVon(sk);
    if (istGleichstromRcd(rcd)) {
      if (rcdZeilen.some((z) => z.rcdName === rcd.name)) continue;
      const dahinter = stromkreise.filter(({ sk: s, rcd: r }) => r?.name === rcd.name && s.messungen.rcd).map(({ sk: s }) => s);
      const lsListe = rcd.rcbo ? '' : ` für ${dahinter.map((s) => nummern.get(s.ls.name).kz).join(', ')}`;
      for (const art of ['AC', 'DC']) {
        const messungen = [];
        for (const s of dahinter) {
          const m = await messeRcd(testcase, anlage, s, rcd, art);
          (ergebnisVon(s).rcdOrte ??= []).push(`${art} ${m.endstelle}`);
          console.log(`${s.bezeichnung} RCD ${art} Imess:`, m.imess, 'Auslösezeit:', m.auslZeit, 'Umess:', m.umess);
          messungen.push(m);
        }
        const [imess, auslZeit, umess] = ['imess', 'auslZeit', 'umess'].map((k) => schlechtesterWert(messungen.map((m) => m[k])));
        rcdZeilen.push({
          rcdName: rcd.name, art, zeile: stromkreise.length + 3 + rcdZeilen.length, frei, werte: {
            nr: kz,
            ziel: `${rcd.rcbo ? 'RCBO' : 'RCD'}${mitKennzeichnung ? ` ${kz}` : kz.split('-')[1]} Typ ${rcd.typ}${lsListe}: ${art === 'AC' ? 'Wechselstrom' : 'Gleichstrom'}`,
            rcdInArt: `${rcd.nennstrom_a}/${rcd.typ}`, rcdIdn: String(rcd.in_ma),
            rcdImess: imess, rcdAuslZeit: auslZeit, rcdUmess: umess
          }
        });
      }
      continue;
    }
    const { imess, auslZeit, umess, endstelle: rcdOrt } = await messeRcd(testcase, anlage, sk, rcd);
    console.log(`${sk.bezeichnung} RCD${rcdOrt ? ` (${rcdOrt})` : ''} Imess:`, imess, 'Auslösezeit:', auslZeit, 'Umess:', umess);
    e.rcdOrt = rcdOrt;
    e.rcdImess = imess;
    e.rcdAuslZeit = auslZeit;
    e.rcdUmess = umess;
  }
  stromkreise.forEach(({ sk, rcd }, i) => {
    if (!(sk.messungen.rcd && rcd) || istGleichstromRcd(rcd)) return;
    const e = ergebnisVon(sk);
    Object.assign(protokoll[i].werte, {
      rcdInArt: `${rcd.nennstrom_a}/${rcd.typ}`, rcdIdn: String(rcd.in_ma),
      rcdImess: e.rcdImess, rcdAuslZeit: e.rcdAuslZeit, rcdUmess: e.rcdUmess
    });
  });
  const rcdSpalten = ['rcdInArt', 'rcdIdn', 'rcdImess', 'rcdAuslZeit', 'rcdUmess'];
  protokollEintraege.push(...await trageEin(testcase, 'Protokoll: RCD eintragen',
    `Je Stromkreis die RCD-Daten vom Typenschild und die Messwerte des RCD-Tests eintragen. Ein RCD Typ B oder B+ bekommt zwei eigene Zeilen ohne Stromkreis, eine für die Prüfung mit Wechselstrom und eine für glatten Gleichstrom: in Nr. das Kennzeichen des RCD (${mitKennzeichnung ? 'wie am Gerät oder in der Legende, sonst ein eigenes F3-n, das noch nicht vergeben ist' : 'F3-1, F3-2, … von links oben nach rechts unten gezählt'}), in der Zielbezeichnung RCD, die LS dahinter und Prüfart; je Prüfart der schlechteste Wert der Messungen hinter den LS. Die Zeile des Stromkreises bleibt in den RCD-Spalten leer.${mitRcbo ? ' Bei einem RCBO stehen die RCD-Daten in der Zeile seines Stromkreises (F4-n); ein RCBO Typ B oder B+ bekommt ebenso zwei eigene Zeilen mit seinem Kennzeichen F4-n.' : ''}`,
    [...eintraegeFuer(rcdSpalten),
      ...rcdZeilen.flatMap(({ zeile, werte, frei }) => ['nr', 'ziel', ...rcdSpalten].map((spalte) => ({ zeile, spalte, wert: werte[spalte], frei })))]));

  // Prüftaste T (sim-q3h, Erproben "FI-Schutzschalter (RCD)"): je RCD unter
  // Spannung drücken, der RCD löst aus, danach wieder einschalten. i.O. nur,
  // wenn jeder RCD ausgelöst hat.
  console.log('--- Prüftaste RCD ---');
  const pruefTasten = [];
  for (const rcd of [...new Map(stromkreise.filter(({ rcd: r }) => r).map(({ rcd: r }) => [r.name, r])).values()]) {
    const ctx = await basis.starteTestUmgebung(testcase);
    const geraet = rcd.rcbo ? 'RCBO' : 'RCD';
    messgeraet.abschnittBeginnen(`Erproben: Prüftaste von ${rcd.name}`,
      `Anlage normal energisiert - die Prüftaste T am ${rcd.name} drücken. Der ${geraet} muss auslösen (Hebel geht auf). Danach den ${geraet} wieder einschalten.`);
    const ausgeloest = await messgeraet.pruefTasteDruecken(ctx, rcd.name);
    if (ausgeloest) await messgeraet.hebelSchalten(ctx, rcd.name);
    messgeraet.abschnittEnde();
    await ctx.schliessen();
    console.log(`Prüftaste ${rcd.name}:`, ausgeloest ? 'löst aus' : 'löst nicht aus');
    pruefTasten.push({ rcd: rcd.name, ausgeloest });
  }
  const ungenannt = ungenannteDefektePruefTasten(anlage);
  if (ungenannt.length > 0) {
    console.log(`Hinweis Prüftaste: ${ungenannt.map((name) => `${name} (${nummern.get(name).kz})`).join(', ')} löst nicht aus, kein Mängel-Punkt nennt das. Mängel-Punkt (z.B. RCD Prüftaste: ${nummern.get(ungenannt[0]).kz} defekt; Prüftaste) in anforderung.md eintragen?`);
  }

  // Rechtsdrehfeld (Erproben-Prüfpunkt, gilt EINMAL pro Anlage, nicht pro
  // Stromkreis) - nur relevant, wenn irgendein Stromkreis dreiphasig ist
  // (Drehstromsteckdose).
  // Erproben-Punkte: [{ punkt, ergebnis: 'i.O.' | 'n.i.O.' }].
  const erprobenPunkte = [];
  if (pruefTasten.length > 0) {
    erprobenPunkte.push({ punkt: 'FI-Schutzschalter (RCD)', ergebnis: pruefTasten.every((p) => p.ausgeloest) ? 'i.O.' : 'n.i.O.' });
  }
  // Spannungsfall (sim-lgf): i.O., wenn an keinem Stromkreis/Außenleiter
  // der Grenzwert überschritten ist. Ein ungültiger Wert ("___") zählt als
  // nicht i.O.
  const alleDeltaU = ergebnisse.flatMap((e) => (e.aussenleiter ?? []).map((m) => m.deltaU));
  if (alleDeltaU.length > 0) {
    const zahl = (w) => parseFloat(String(w).replace(',', '.'));
    const io = alleDeltaU.every((w) => !Number.isNaN(zahl(w)) && zahl(w) <= SPANNUNGSFALL_GRENZWERT_PROZENT);
    console.log('Spannungsfall:', alleDeltaU.join(' / '), io ? 'i.O.' : 'n.i.O.');
    erprobenPunkte.push({ punkt: 'Überprüfung Spannungsfall', ergebnis: io ? 'i.O.' : 'n.i.O.' });
  }
  // Rechtsdrehfeld an jeder Drehstrom-Endstelle (sim-wme): i.O. nur, wenn
  // überall "1.2.3." angezeigt wird. Endstellen-Typen wie
  // DREHSTROM_ENDSTELLEN in model/protokoll_soll.js.
  const DREHSTROM_TYPEN = DREHSTROM_ENDSTELLEN;
  const phasenfolgen = [];
  for (const { sk } of stromkreise.filter(({ sk }) => sk.phasen.length === 3)) {
    const endstellen = (anlage.steckdosen_platzierung ?? [])
      .filter((p) => p.sk === sk.bezeichnung && DREHSTROM_TYPEN.includes(p.endstelle ?? sk.endstelle))
      .map((p) => `${p.row}-${p.col}`);
    for (const endstelle of endstellen.length > 0 ? endstellen : [null]) {
      const phasenfolge = await messeRechtsdrehfeld(testcase, sk, endstelle);
      console.log(`Rechtsdrehfeld ${sk.bezeichnung}${endstelle ? ` ${endstelle}` : ''}:`, phasenfolge);
      phasenfolgen.push(phasenfolge);
    }
  }
  if (phasenfolgen.length > 0) {
    erprobenPunkte.push({ punkt: 'Rechtsdrehfeld (Drehstromsteckdosen)', ergebnis: phasenfolgen.every((f) => f === '1.2.3.') ? 'i.O.' : 'n.i.O.' });
  }
  // Besichtigen "Kabel, Leitungen, Stromschienen" (sim-frs.2, sim-18i),
  // "Auswahl der Betriebsmittel" und "Schutz- und Überwachungseinrichtungen"
  // (sim-18i): n.i.O., wenn eine Regel aus model/leitungsregeln.js bzw.
  // model/besichtigungsregeln.js verletzt ist, sonst i.O.
  const befunde = leitungsBefunde(anlage);
  const auswahl = betriebsmittelBefunde(anlage);
  const schutz = schutzBefunde(anlage);
  const besichtigt = (liste) => (liste.length > 0 ? 'n.i.O.' : 'i.O.');
  const besichtigenPunkte = [
    { punkt: 'Auswahl der Betriebsmittel', ergebnis: besichtigt(auswahl) },
    { punkt: 'Kabel, Leitungen, Stromschienen', ergebnis: besichtigt(befunde) },
    { punkt: 'Schutz- und Überwachungseinrichtungen', ergebnis: besichtigt(schutz) }
  ];
  const befundTexte = leitungsBefundTexte(anlage, befunde);
  const geraetTexte = (liste) => liste.map((b) => `${nummern.get(b.geraet)?.kz ?? b.geraet} ${b.text}`);
  for (const text of geraetTexte(auswahl)) console.log('Auswahl der Betriebsmittel:', text);
  for (const text of geraetTexte(schutz)) console.log('Schutz- und Überwachungseinrichtungen:', text);
  for (const text of befundTexte) console.log('Kabel und Leitungen:', text);
  if (befunde.length > 0 && !leitungsMangelGenannt(anlage)) {
    console.log('Hinweis Kabel und Leitungen: n.i.O., aber kein Mängel-Punkt nennt Kabel, Leitung, Ader, Querschnitt oder Verdrahtung. Mängel-Punkt (z.B. Kabel und Leitungen) in anforderung.md eintragen?');
  }
  // Dosen ohne oder mit falschem Schild (sim-2ax): Mangel bei "Kennzeichnung
  // Stromkreis / Betriebsmittel" (ohnehin immer n.i.O.) und ein eigener
  // Mängel-Punkt auf Seite 2, den die anforderung.md vorgibt.
  const dosenMaengel = dosenSchildMaengel(anlage);
  for (const m of dosenMaengel) console.log(`Dosen-Schild: ${m.sk} Reihe ${m.platz.row + 1} Spalte ${m.platz.col + 1} ${m.art === 'fehlt' ? 'ohne Schild' : `falsch beschriftet (${m.platz.schild})`}`);
  if (dosenMaengel.length > 0 && !dosenMangelPunkt(anlage.erwartete_maengel)) {
    console.log('Hinweis Dosen-Schild: Schild fehlt oder ist falsch, aber kein Mängel-Punkt zu den Dosen (Name mit Dose, jedes Schlüsselwort wie Dose + Beschriftung). Mängel-Punkt Kennzeichnung Dosen in anforderung.md eintragen?');
  }
  if (fehlendeKlappdeckel(anlage).length > 0 && !schutzartMangelPunkt(anlage.erwartete_maengel)) {
    console.log('Hinweis Klappdeckel: fehlt an einer Dose, aber kein Mängel-Punkt nennt nur die Schutzart. Mängel-Punkt Schutzart in anforderung.md eintragen?');
  }
  // Die Regel zum Klappdeckel nur nennen, wenn die Anlage Klappdeckel hat.
  const deckelRegel = (anlage.steckdosen_platzierung ?? []).some((p) => p.klappdeckel)
    ? ', jede Steckdose und Drehstromsteckdose in Werkstatt- und Maschinenräumen einen Klappdeckel (Schutzart IP44) hat' : '';
  const hier = (texte) => (texte.length > 0 ? ` Hier n.i.O.: ${texte.join('; ')}.` : '');
  // Mangel wie im Check (pruefeProtokoll()): Mängel-Punkte der Anlage, ein
  // Stromkreis im 2/3-Band, ein n.i.O. aus dem Fahrplan oder ein Punkt, der
  // immer n.i.O. ist.
  const mangel = (anlage.erwartete_maengel ?? []).length > 0 || zweiDrittel.some((m) => m.mangel)
    || [...besichtigenPunkte, ...erprobenPunkte].some((p) => p.ergebnis === 'n.i.O.')
    || PROTOKOLL_REGELN.some((r) => r.art === 'nio');
  const ohnePunkte = (punkte) => punkte.map((p) => p.punkt);
  await kreuzeAn(testcase, 'Protokoll: Besichtigen ankreuzen',
    `Unter Besichtigen ankreuzen. Auswahl der Betriebsmittel: i.O., wenn jede Steckdose hinter einem RCD liegt${deckelRegel}${hv
      ? ', der SLS die Charakteristik E oder Cs hat und kein LS einen größeren Bemessungsstrom als der SLS hat'
      : ' und kein LS oder RCD einen größeren Bemessungsstrom als der Hauptschalter hat'}, sonst n.i.O.${hier(geraetTexte(auswahl))} `
    + `Kabel, Leitungen, Stromschienen: i.O., wenn jede Ader den Mindestquerschnitt für den Nennstrom des LS hat (bis 16 A 1,5 mm², 20 A 2,5, 25 A 4, bis 40 A 6, bis 50 A 10, 63 A 16), N und PE so dick sind wie der Außenleiter (bis 16 mm²), jede Ader die Farbe ihres Leiters hat (Außenleiter schwarz, braun oder grau, N blau, PE grün-gelb), die Leitung zu Herdanschlussdose, Kabelabzweigkasten und Drehstromsteckdose mindestens 2,5 mm² hat, ${hv
      ? 'die Leitungen an Eingang und Abgang der HLAK mindestens den Querschnitt für den Nennstrom des SLS haben (die PE-Ader zur Reihenklemme eines Stromkreises ausgenommen)'
      : 'die Zuleitung mindestens 16 mm² und die Ader zum Hauptschalter mindestens 10 mm²'}; sonst n.i.O.${hier(befundTexte)} `
    + `Schutz- und Überwachungseinrichtungen: i.O., wenn die Summe der LS hinter einem RCD je Außenleiter nicht größer ist als der RCD, der LS an einer Herdanschlussdose mindestens 20 A und an einer Drehstromsteckdose mindestens 16 A hat, sonst n.i.O.${hier(geraetTexte(schutz))} `
    + `Zusätzl. örtl. Potentialausgleich bleibt leer (${hv ? 'am Zählerschrank' : 'an der Unterverteilung'} nicht vorhanden), ebenso Gebäudesystemtechnik (keine eingebaut).`,
    besichtigenPunkte, felderFuer(ABSCHNITTE_BESICHTIGEN, anlage, mangel, ohnePunkte(besichtigenPunkte)));

  await kreuzeAn(testcase, 'Protokoll: Erproben ankreuzen',
    `Unter Erproben ankreuzen: FI-Schutzschalter (RCD) i.O., wenn jeder RCD über die Prüftaste ausgelöst hat, sonst n.i.O.; Spannungsfall i.O., wenn kein Stromkreis über ${String(SPANNUNGSFALL_GRENZWERT_PROZENT).replace('.', ',')} % liegt, sonst n.i.O.; Rechtsdrehfeld i.O., wenn jede Drehstrom-Endstelle 1.2.3. zeigt, sonst n.i.O. Die übrigen Punkte i.O., Gebäudesystemtechnik bleibt leer (keine eingebaut).`,
    erprobenPunkte, felderFuer(ABSCHNITTE_ERPROBEN, anlage, mangel, ohnePunkte(erprobenPunkte)));

  await fuelleFelder(testcase, 'Protokoll: Prüfergebnis und Abschluss',
    `Hauptschutzleiter unter Durchgängigkeit Potentialausgleich ankreuzen. ${mangel
      ? 'Die Anlage hat Mängel: Ergebnis "Mängel festgestellt", Prüf-Plakette "Nein", nächster Prüftermin in 3 Monaten, Anlage entspricht den anerkannten Regeln "Nein".'
      : 'Die Anlage hat keine Mängel: Ergebnis "Keine Mängel festgestellt", Prüf-Plakette "Ja", nächster Prüftermin in 4 Jahren, Anlage entspricht den anerkannten Regeln "Ja".'} Übergabe- und Zustandsbericht ankreuzen, als Prüfer mit Ort Stuttgart, heutigem Datum und Unterschrift abschließen.`,
    felderFuer(ABSCHNITTE_ABSCHLUSS, anlage, mangel));

  await fuelleFelder(testcase, 'Protokoll: Seite 2, Mängel und Beurteilung',
    'Auf Seite 2 je festgestellten Mangel und je Punkt der Beurteilung eine Linie schreiben, dann wie auf Seite 1 abschließen: Übergabe- und Zustandsbericht ankreuzen, Anlage entspricht anerkannten Regeln, Ort, Datum und Unterschrift des Prüfers.',
    felderFuer(ABSCHNITTE_SEITE_2, anlage, mangel));

  // Zeilen für die PDF (fuelleProtokoll()) aus denselben Werten wie die
  // Protokoll-Einträge im Fahrplan, inklusive Kabeltyp.
  const zeilen = [
    ...[hauptleitung, ...protokoll, ...rcdZeilen].map(({ zeile, werte }) => ({
      zeilenIndex: zeile,
      werte: Object.fromEntries(Object.entries(werte).filter(([, w]) => w !== undefined).map(([k, w]) => [SPALTE[k], w]))
    }))
  ];

  return { anlage, zeilen, besichtigenPunkte, befunde, auswahl, schutz, erprobenPunkte, ergebnisse, einspeisung, zuordnung, protokollEintraege, zref, hauptleitungZs, hutschienenRpe, zweiDrittel, rcdZeilen, pruefTasten };
}

async function main() {
  const testcase = process.argv[2];
  const ausgabeordner = process.argv[3] ?? path.join(PROJEKT_ROOT, 'tests', 'visuell', testcase);
  if (!testcase) {
    console.error('Aufruf: node tools/pruefprotokoll_erstellung.js <testcase> [ausgabeordner]');
    process.exit(1);
  }

  await berechneProtokoll(testcase);

  fs.mkdirSync(ausgabeordner, { recursive: true });
  const fahrplanPfad = path.join(ausgabeordner, 'fahrplan.json');
  const fahrplan = messgeraet.alsJson(`tests/visuell/${testcase}/anlage.json`);
  fs.writeFileSync(fahrplanPfad, JSON.stringify(fahrplan, null, 2));
  console.log('Fahrplan gespeichert:', fahrplanPfad);

  const ctx = await fuelleProtokoll(testcase, fahrplan);
  if (process.env.PROTOKOLL_SCREENSHOT) {
    await ctx.page.locator('#protokoll .pf-blatt').first().screenshot({
      path: process.env.PROTOKOLL_SCREENSHOT.replace('.png', '_kopfdaten.png')
    });
    const scrollBox = ctx.page.locator('#protokoll .pf-scroll').first();
    await scrollBox.evaluate((el) => { el.scrollLeft = 0; });
    await scrollBox.screenshot({ path: process.env.PROTOKOLL_SCREENSHOT.replace('.png', '_links.png') });
    await scrollBox.evaluate((el) => { el.scrollLeft = el.scrollWidth / 2; });
    await scrollBox.screenshot({ path: process.env.PROTOKOLL_SCREENSHOT.replace('.png', '_mitte.png') });
    await scrollBox.evaluate((el) => { el.scrollLeft = el.scrollWidth; });
    await scrollBox.screenshot({ path: process.env.PROTOKOLL_SCREENSHOT.replace('.png', '_rechts.png') });
  }
  const pdfPfad = path.join(ausgabeordner, 'pruefprotokoll.pdf');
  await ctx.page.pdf({ path: pdfPfad, printBackground: true, format: 'A4', landscape: true });
  console.log('Prüfprotokoll gespeichert:', pdfPfad);
  await ctx.schliessen();
  await basis.beendeTestUmgebungen();
}

module.exports = { berechneProtokoll, rcdNummern, kennzeichen, nrSoll, leitungsBefundTexte, ungenannteDefektePruefTasten, kleinsterRiso, schlechtesteMessung, schlechtesterWert, messeSchlechtesteEndstelle, groessterRpe, naechsteTrennstelle, SPALTE };

// Nur bei direktem Aufruf ausführen, nicht beim require() aus
// test_pruefprotokoll.js (analog zum Muster in generate_anlage.js).
if (require.main === module) {
  main().catch((e) => { console.error(e); process.exit(1); });
}
