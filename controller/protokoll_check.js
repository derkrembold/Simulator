// Prüfprotokoll-Check (sim-0bn): vergleicht die Eingaben des Benutzers im
// Prüfprotokoll (view/protokoll.js) mit den Sollwerten und markiert
// Abweichungen rot (Klasse `pf-fehler`). Zwei Quellen:
//   - Kopfdaten, Netz, Besichtigen, Erproben, Messgeräte, Prüfergebnis,
//     Abschluss: Regeln aus model/protokoll_soll.js
//     (docs/referenz/Pflichtfelder.md)
//   - Messtabelle: die protokollEintragen-Schritte des Fahrplans
//     (dieselben Werte, die das Replay einträgt).
// Ein leeres Feld ist falsch, wenn es einen Sollwert hat. Den richtigen
// Wert verrät der Check nicht (Entscheidung zu sim-0bn).

import { PROTOKOLL_REGELN } from '../model/protokoll_soll.js';
import { bewerteAbschaltung } from '../model/abschaltbedingung.js';
import { gleichesKennzeichen, passtKennzeichen, passtEigenesKennzeichen } from '../model/kennzeichen.js';

export { gleichesKennzeichen };

// --- Vergleich ---

// Text ohne Groß-/Kleinschreibung, Leerzeichen und Satzzeichen; "Straße"
// und "Str." gelten als gleich.
export function normalisiereText(text) {
  return String(text ?? '')
    .toLowerCase()
    .replace(/ß/g, 'ss')
    .replace(/strasse/g, 'str')
    .replace(/[^a-z0-9äöü]/g, '');
}

// Steht `soll` (z.B. "UV T05", "Werkstatt") als ganze Wörter in `ist`
// (sim-3jr)? Verglichen wird normalisiert; aufeinanderfolgende Wörter dürfen
// zusammen- oder getrennt geschrieben sein ("UVT05" = "UV T05"), Zusatztext
// davor oder danach ist erlaubt. "UV T050" passt nicht zu "UV T05".
export function enthaeltBezeichnung(ist, soll) {
  const woerter = String(ist ?? '').split(/[^A-Za-z0-9ÄÖÜäöüß]+/).map(normalisiereText).filter(Boolean);
  const ziel = normalisiereText(soll);
  if (!ziel) return false;
  for (let start = 0; start < woerter.length; start++) {
    let zusammen = '';
    for (let ende = start; ende < woerter.length && zusammen.length < ziel.length; ende++) {
      zusammen += woerter[ende];
      if (zusammen === ziel) return true;
    }
  }
  return false;
}

// Zahl aus einer Eingabe wie "0,54", "0.54", "16 A", ">999": Komma und
// Punkt sind gleichwertig, eine Einheit dahinter wird ignoriert. `null`,
// wenn die Eingabe keine Zahl ist.
export function zahlwert(text) {
  const kompakt = String(text ?? '').trim().replace(/\s+/g, '');
  const treffer = kompakt.match(/^(>?)(-?\d+(?:[.,]\d+)?)([a-zA-ZΩµ%]*)$/);
  if (!treffer) return null;
  return { groesser: treffer[1] === '>', zahl: parseFloat(treffer[2].replace(',', '.')) };
}

// Vergleich: Ist der Sollwert eine Zahl, zählt nur der Zahlenvergleich
// (gleicher Zahlenwert, gleiches ">") - eine Eingabe, die keine Zahl ist
// (z.B. "<999", "=999", "40,0,0"), ist dann falsch. Der Textvergleich
// würde Satz- und Vergleichszeichen entfernen ("<999" = ">999", "40,0" =
// "400"). Nur echte Textwerte (z.B. "40/A", "B", Adressen) werden wie
// normalisiereText() verglichen. Leer ist nie gleich.
export function gleicherWert(ist, soll) {
  if (String(ist ?? '').trim() === '') return false;
  const b = zahlwert(soll);
  if (b) {
    const a = zahlwert(ist);
    return a !== null && a.groesser === b.groesser && a.zahl === b.zahl;
  }
  return normalisiereText(ist) === normalisiereText(soll);
}

// Betriebsmittelkennzeichen (sim-0ns, sim-mb5): Regeln in model/kennzeichen.js.

// Schlüsselwörter für Mängel und Beurteilung (sim-03t). Verglichen werden
// Wörter: Kleinschreibung, ß = ss, ä und ae = a (ebenso ö, ü), damit
// "Maengel" = "Mängel" und "Kurzschlussströme" mit "Kurzschlussstrom"
// beginnt. Alles außer Buchstaben und Ziffern trennt Wörter. Ein
// Schlüsselwort muss an einem Wortanfang stehen und darf über mehrere Wörter
// gehen ("IP44" passt zu "IP 44", "2/3" zu "2 / 3").
// Bei reinen Buchstabenwörtern ab 4 Zeichen genügt der Anfang
// ("Kurzschlussstrom" passt zu "Kurzschlussströme"). Kürzere wie "Ik" oder
// "PE" müssen ganz passen, damit "PE" nicht in "Personal" gefunden wird,
// ebenso alles mit Ziffern, damit "IP44" nicht zu "IP 440" passt.
const MIN_LAENGE_ANFANG = 4;

function woerter(text) {
  return String(text ?? '').toLowerCase()
    .replace(/ß/g, 'ss').replace(/ä|ae/g, 'a').replace(/ö|oe/g, 'o').replace(/ü|ue/g, 'u')
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
}

export function enthaeltSchluesselwort(text, schluesselwort) {
  const ziel = woerter(schluesselwort).join('');
  if (ziel === '') return false;
  const anfangGenuegt = ziel.length >= MIN_LAENGE_ANFANG && /^[a-z]+$/.test(ziel);
  const t = woerter(text);
  for (let i = 0; i < t.length; i++) {
    let kette = '';
    for (let j = i; j < t.length && kette.length < ziel.length; j++) {
      kette += t[j];
      if (kette === ziel) return true;
      if (anfangGenuegt && kette.length >= ziel.length && kette.startsWith(ziel)) return true;
      if (!ziel.startsWith(kette)) break;
    }
  }
  return false;
}

// Ein Schlüsselwort aus mehreren Teilen, getrennt durch " + " mit
// Leerzeichen (sim-2ax), passt nur, wenn alle Teile in derselben Zeile des
// Texts stehen (sim-6bp), z.B. "Dose + Beschriftung". So erfüllen
// "Leitungsschutzschalter" in einer Zeile und "Schild" in einer anderen
// nicht "Leitungsschutzschalter + Schild". Ein Schlüsselwort ohne Teile
// sucht im ganzen Text. "B+" ohne Leerzeichen bleibt ein Wort.
export function passtSchluesselwort(text, schluesselwort) {
  const teile = String(schluesselwort ?? '').split(/\s+\+\s+/);
  if (teile.length === 1) return enthaeltSchluesselwort(text, teile[0]);
  return String(text ?? '').split(/\r?\n/)
    .some((zeile) => teile.every((teil) => enthaeltSchluesselwort(zeile, teil)));
}

// Jeder Punkt muss mit mindestens einem seiner Schlüsselwörter im Text stehen.
export function allePunkteGenannt(text, punkte) {
  return (punkte ?? []).every((p) => p.schluesselwoerter.some((w) => passtSchluesselwort(text, w)));
}

// Datum T.M.JJJJ (führende Nullen egal, auch JJ) gleich `heute`.
export function istHeute(text, heute) {
  const treffer = String(text ?? '').trim().match(/^(\d{1,2})\.(\d{1,2})\.(\d{2}|\d{4})$/);
  if (!treffer) return false;
  const jahr = treffer[3].length === 2 ? 2000 + Number(treffer[3]) : Number(treffer[3]);
  return Number(treffer[1]) === heute.getDate() && Number(treffer[2]) === heute.getMonth() + 1 && jahr === heute.getFullYear();
}

// Ein Feld "Ort / Datum / Unterschrift": enthält den Ort (normalisiert, z.B.
// "70376 Stuttgart"), das heutige Datum (T.M.JJJJ oder TT.MM.JJ) und
// darüber hinaus eine Unterschrift. Das Datum darf nicht von weiteren
// Ziffern umgeben sein ("08.11.20260" ist kein Datum), und als Unterschrift
// zählt nur ein Rest mit Buchstaben - übrig gebliebene Ziffern eines
// falschen Datums sind keine Unterschrift (Codex-Review zu sim-5tx).
export function enthaeltOrtDatumUnterschrift(text, ort, heute) {
  const roh = String(text ?? '');
  const datum = roh.match(/(?<!\d)\d{1,2}\.\d{1,2}\.(\d{4}|\d{2})(?!\d)/);
  if (!datum || !istHeute(datum[0], heute)) return false;
  const ohneDatum = normalisiereText(roh.replace(datum[0], ' '));
  const ortNorm = normalisiereText(ort);
  if (!ohneDatum.includes(ortNorm)) return false;
  return /[a-zäöü]/.test(ohneDatum.replace(ortNorm, ''));
}

// Beste Gesamtzuordnung Sollzeile -> Benutzerzeile: `bewertung[i][j]` =
// Punkte, wenn Sollzeile i der Benutzerzeile j zugeordnet wird. Jede
// Benutzerzeile höchstens einmal. Liefert je Sollzeile den Index der
// Benutzerzeile. Nicht Zeile für Zeile die erste passende, sonst kann eine
// frühe Zeile einer späteren die richtige Partnerzeile wegnehmen.
export function ordneZu(bewertung) {
  const n = bewertung.length;
  const m = bewertung[0]?.length ?? 0;
  const memo = new Map();
  function beste(i, belegt) {
    if (i === n) return { summe: 0, wahl: [] };
    const schluessel = `${i}:${belegt}`;
    if (memo.has(schluessel)) return memo.get(schluessel);
    let ergebnis = null;
    for (let j = 0; j < m; j++) {
      if (belegt & (1 << j)) continue;
      const rest = beste(i + 1, belegt | (1 << j));
      const summe = bewertung[i][j] + rest.summe;
      if (!ergebnis || summe > ergebnis.summe) ergebnis = { summe, wahl: [j, ...rest.wahl] };
    }
    memo.set(schluessel, ergebnis);
    return ergebnis;
  }
  return beste(0, 0)?.wahl ?? [];
}

// --- Protokoll lesen ---

// Auch das Replay sucht die Felder so (protokollFeld() in
// controller/fahrplan_ausfuehrung.js, sim-ovt), damit Fahrplan und Check
// dieselben Felder meinen.
export function findeAbschnitt(wurzel, titel) {
  return [...wurzel.querySelectorAll('.pf-abschnitt')]
    .find((a) => a.querySelector('.pf-abschnitt-titel')?.textContent === titel);
}

export function findeZeile(abschnitt, label) {
  const zeilen = [...abschnitt.querySelectorAll('.pf-zeile')];
  return zeilen.find((z) => z.querySelector('.pf-label')?.textContent === label)
    ?? zeilen.find((z) => z.textContent.includes(label));
}

export function findeTabellenzeile(abschnitt, label) {
  return [...abschnitt.querySelectorAll('table.pf-tabelle tr')].find((z) => z.cells[0]?.textContent === label);
}

// Ankreuz-Optionen einer Zeile (nur solche mit Kästchen).
function optionen(zeile) {
  return [...zeile.querySelectorAll('.pf-cboption')]
    .filter((o) => o.querySelector('.pf-cb'))
    .map((o) => ({ text: o.textContent.replace(/[☐☒]/g, '').trim(), an: o.querySelector('.pf-cb').textContent === '☒' }));
}

const angekreuzt = (zelle) => zelle?.querySelector('.pf-cb')?.textContent === '☒';

// --- Regeln prüfen ---

// Erwartete Ergebnisse der Ankreuz-Punkte aus dem Fahrplan
// (protokollAnkreuzen-Schritte): { punkt: 'i.O.' | 'n.i.O.' }.
export function erwarteteKreuze(fahrplan) {
  const erwartet = {};
  for (const abschnitt of fahrplan?.abschnitte ?? []) {
    for (const schritt of abschnitt.schritte) {
      if (schritt.funktion === 'protokollAnkreuzen') erwartet[schritt.argumente[0]] = schritt.argumente[1] ?? 'i.O.';
    }
  }
  return erwartet;
}

function pruefeRegel(wurzel, regel, heute, drehstrom, markiere, kreuzSoll = {}, punkte = {}, mangel = false, anlage = {}) {
  if (regel.nurMitDrehstrom && !drehstrom) return;
  const abschnitt = findeAbschnitt(wurzel, regel.abschnitt);
  if (!abschnitt) return;

  if (['kreuz', 'nio', 'angekreuzt', 'keinKreuz'].includes(regel.art)) {
    const zeile = findeTabellenzeile(abschnitt, regel.label);
    if (!zeile) return;
    const zellen = [...zeile.querySelectorAll('.pf-cb-zelle')];
    const [io, nio] = zellen.map(angekreuzt);
    // Gibt der Fahrplan ein Ergebnis vor (z.B. Rechtsdrehfeld n.i.O. bei
    // vertauschten Außenleitern, sim-wme), muss genau dieses angekreuzt sein,
    // sonst genügt ein Kreuz.
    const soll = regel.art === 'kreuz' ? kreuzSoll[regel.label] : undefined;
    const richtig = soll ? (soll === 'n.i.O.' ? nio && !io : io && !nio)
      : regel.art === 'kreuz' ? io !== nio
      : regel.art === 'nio' ? nio && !io
        : regel.art === 'keinKreuz' ? !io && !nio
          : io;
    if (!richtig) markiere(zellen);
    return;
  }

  // Seite 2: Linien-Tabelle. Hat die Anlage erwartete Punkte (sim-03t), muss
  // jeder davon im Text stehen; fehlt einer, wird die ganze Tabelle rot, ohne
  // zu verraten, welcher. Jeder fehlende Punkt zählt als ein Fehler
  // (sim-1k4). Ohne Punkte darf die Tabelle leer bleiben (Entscheidung
  // Mensch an sim-s4j), Text ist dann auch richtig.
  if (regel.art === 'text') {
    const felder = [...abschnitt.querySelectorAll('input.pf-feld')];
    const text = felder.map((f) => f.value).join('\n');
    const erwartet = punkte[regel.punkte] ?? [];
    const fehlend = erwartet.filter((p) => !allePunkteGenannt(text, [p])).length;
    if (fehlend > 0) markiere(felder, fehlend);
    return;
  }

  if (regel.art === 'messgeraet') {
    const zeile = abschnitt.querySelectorAll('table.pf-tabelle tr')[1];
    regel.werte.forEach((soll, i) => {
      const input = zeile?.cells[i + 1]?.querySelector('input');
      if (input && normalisiereText(input.value) !== normalisiereText(soll)) markiere(input);
    });
    return;
  }

  const zeile = findeZeile(abschnitt, regel.label);
  if (!zeile) return;

  // Einzelne Ankreuz-Option (z.B. "Zustandsbericht erhalten").
  if (regel.art === 'option') {
    const kaestchen = zeile.querySelector('.pf-cboption .pf-cb');
    if (kaestchen?.textContent !== '☒') markiere(zeile.querySelector('.pf-cboption') ?? zeile);
    return;
  }

  if (regel.art === 'auswahl' || regel.art === 'einsAus') {
    const an = optionen(zeile).filter((o) => o.an);
    // Hat die Anlage einen Mangel (Mängel-Punkte, sim-03t, oder 2/3-Regel,
    // sim-g0o), ist das Ergebnis vorgegeben, z.B. "Mängel festgestellt" und
    // Plakette "Nein".
    const soll = regel.art === 'auswahl' ? regel.wert
      : (regel.beiMaengeln && mangel ? regel.beiMaengeln : null);
    const richtig = an.length === 1 && (soll === null || an[0].text === soll);
    if (!richtig) markiere(zeile.querySelector('.pf-cbgroup') ?? zeile);
    return;
  }

  const felder = [...zeile.querySelectorAll('input.pf-feld, textarea')];
  const ausAnlage = regel.art === 'ausAnlage' ? anlage[regel.feld] : null;
  if (regel.art === 'pflicht' || (regel.art === 'ausAnlage' && !ausAnlage)) {
    felder.filter((f) => f.value.trim() === '').forEach((f) => markiere(f));
  } else if (regel.art === 'ausAnlage') {
    // Anlagenbezeichnung bzw. Raum vom Schild (sim-3jr), Zusatztext erlaubt.
    felder.filter((f) => !enthaeltBezeichnung(f.value, ausAnlage)).forEach((f) => markiere(f));
  } else if (regel.art === 'datum') {
    felder.filter((f) => !istHeute(f.value, heute)).forEach((f) => markiere(f));
  } else if (regel.art === 'zahl') {
    felder.filter((f) => zahlwert(f.value) === null).forEach((f) => markiere(f));
  } else if (regel.art === 'ortDatumUnterschrift') {
    felder.filter((f) => !enthaeltOrtDatumUnterschrift(f.value, regel.ort, heute)).forEach((f) => markiere(f));
  } else if (regel.art === 'fest' && regel.alternativen) {
    felder.filter((f) => !regel.alternativen.some((a) => gleicherWert(f.value, a))).forEach((f) => markiere(f));
  } else if (regel.art === 'fest') {
    const sollWerte = regel.werte ?? [regel.wert];
    // gleicherWert(): Zahlen (z.B. Netz 400/230, Kunden-Nr.) numerisch,
    // Text (Adressen) normalisiert.
    felder.forEach((f, i) => {
      if (sollWerte[i] !== undefined && !gleicherWert(f.value, sollWerte[i])) markiere(f);
    });
  }
}

// --- Messtabelle prüfen ---

const SPALTE_NR = 0;
const SPALTE_ZIEL = 1;
const HAUPTLEITUNG_ZEILE = 2;
const ERSTE_RCD_SPALTE = 14;
const LETZTE_RCD_SPALTE = 18;
const SPALTE_RCD_IN_ART = 14;

// Sollzeilen aus den protokollEintragen-Schritten: [{ zeile, werte: { spalte: wert } }],
// inklusive der Hauptleitung (Zeile HAUPTLEITUNG_ZEILE).
export function sollZeilenAusFahrplan(fahrplan) {
  const zeilen = new Map();
  for (const abschnitt of fahrplan?.abschnitte ?? []) {
    for (const schritt of abschnitt.schritte) {
      if (schritt.funktion !== 'protokollEintragen') continue;
      const [{ zeile, spalte, frei }, wert] = schritt.argumente;
      if (!zeilen.has(zeile)) zeilen.set(zeile, { werte: {}, frei: null });
      zeilen.get(zeile).werte[spalte] = wert;
      if (frei) zeilen.get(zeile).frei = frei;
    }
  }
  // `frei` (sim-mb5): Nr. ist ein eigenes Kennzeichen des Prüflings, { art,
  // geraet, belegt } aus nrSoll() in tools/pruefprotokoll_erstellung.js.
  return [...zeilen.entries()].sort(([a], [b]) => a - b).map(([zeile, { werte, frei }]) => ({ zeile, werte, frei }));
}

// Stromart in einer Zielbezeichnung (sim-h3z): 'AC' bei Wechselstrom, AC oder
// ~, 'DC' bei Gleichstrom, DC oder =. AC und DC zählen nur als ganzes Wort,
// ~ und = nur als eigenes Zeichen, nicht in einer Angabe wie "In=40A",
// "In = 40 A", "Typ = B" oder "~18 mA". Groß-/Kleinschreibung und der übrige
// Text sind egal. Fehlt die Stromart oder stehen beide da: null.
// Zwischen zwei Wörtern heißt = "ist": "RCD1 = AC" ist Wechselstrom
// (Entscheidung des Menschen an sim-h3z). Die zweite =-Variante steht hinter
// einem Wort ("RCD1 ="), dann darf keines mehr folgen.
const STROMARTEN = {
  AC: /wechselstrom|(?<![\p{L}\p{N}])ac(?![\p{L}\p{N}])|(?<![\p{L}\p{N}])~(?!\p{L}|\s*\p{N})/iu,
  DC: /gleichstrom|(?<![\p{L}\p{N}])dc(?![\p{L}\p{N}])|(?<![\p{L}\p{N}]\s*|[<>=])=(?!\p{L}|=|\s*\p{N})|(?<=[\p{L}\p{N}]\s+)=(?!=|\s*[\p{L}\p{N}])/iu
};
export function stromart(text) {
  const gefunden = Object.keys(STROMARTEN).filter((art) => STROMARTEN[art].test(String(text ?? '')));
  return gefunden.length === 1 ? gefunden[0] : null;
}

// Stromart einer Sollzeile, nur für die eigenen Zeilen eines RCD/RCBO Typ B/B+
// (In/Art "40/B"), sonst null: dort ist die Zielbezeichnung frei.
function sollStromart(werte) {
  return /\/\s*B\+?$/.test(String(werte[SPALTE_RCD_IN_ART] ?? '').trim()) ? stromart(werte[SPALTE_ZIEL]) : null;
}

// Eine Zelle der Messtabelle gegen ihre Sollzeile `werte`: Zielbezeichnung muss
// nur ausgefüllt sein, außer die Sollzeile nennt eine Stromart (sollStromart()),
// dann muss es dieselbe sein. Nr.: in der Zeile Hauptleitung
// (`hauptleitung`) nicht bewertet (leer oder beliebig, sim-8ol), mit `frei` ein passendes eigenes
// Kennzeichen (sim-mb5), sonst dasselbe Kennzeichen wie am Gerät, auch eine
// bloße Zahl (passtKennzeichen()). Alle anderen Spalten wie gleicherWert().
function richtigeZelle(spalte, ist, werte, { frei = null, hauptleitung = false } = {}) {
  const soll = werte[spalte];
  if (Number(spalte) === SPALTE_ZIEL) {
    const sollArt = sollStromart(werte);
    return sollArt ? stromart(ist) === sollArt : String(ist ?? '').trim() !== '';
  }
  if (Number(spalte) === SPALTE_NR) {
    if (hauptleitung) return true;
    if (frei) return passtEigenesKennzeichen(ist, frei);
    return passtKennzeichen(ist, soll);
  }
  return gleicherWert(ist, soll);
}

// Eigene Kennzeichen (sim-mb5) über alle Zeilen: dasselbe Gerät trägt in
// jeder Zeile dasselbe Kennzeichen, verschiedene Geräte verschiedene. Rot wird
// die Zeile, die vom ersten Eintrag des Geräts abweicht bzw. ein schon
// vergebenes Kennzeichen wiederholt. `eigene` = [{ geraet, input, ist }], nur
// Einträge, die für sich schon passen (passtEigenesKennzeichen()).
function pruefeEigeneKennzeichen(eigene, markiere) {
  const erstes = new Map();
  for (const e of eigene) {
    const vorher = erstes.get(e.geraet);
    if (vorher !== undefined) {
      if (!gleichesKennzeichen(e.ist, vorher)) markiere(e.input);
      continue;
    }
    if ([...erstes.values()].some((kz) => gleichesKennzeichen(e.ist, kz))) {
      markiere(e.input);
      continue;
    }
    erstes.set(e.geraet, e.ist);
  }
}

function pruefeMesstabelle(wurzel, fahrplan, markiere) {
  const tabelle = wurzel.querySelector('.pf-scroll table');
  const alleSoll = sollZeilenAusFahrplan(fahrplan);
  if (!tabelle || alleSoll.length === 0) return;

  // Hauptleitung (sim-aon): feste Zeile, keine Zuordnung. Nr. wird nicht
  // bewertet (sim-8ol), Kabel und Zs/Ik müssen passen; fehlt Zs, wird es rot.
  const hauptleitung = alleSoll.find((s) => s.zeile === HAUPTLEITUNG_ZEILE);
  if (hauptleitung) {
    const zellen = [...tabelle.rows[HAUPTLEITUNG_ZEILE].cells].map((c) => c.querySelector('input'));
    for (const spalte of Object.keys(hauptleitung.werte)) {
      const input = zellen[Number(spalte)];
      if (!input) continue;
      if (!richtigeZelle(spalte, input.value, hauptleitung.werte, { hauptleitung: true })) markiere(input);
    }
  }
  const soll = alleSoll.filter((s) => s.zeile !== HAUPTLEITUNG_ZEILE);
  if (soll.length === 0) return;

  // Benutzerzeilen: alle Datenzeilen nach der Hauptleitung.
  const benutzer = [...tabelle.rows].slice(HAUPTLEITUNG_ZEILE + 1).map((zeile) => ({
    zeile,
    inputs: [...zeile.cells].map((c) => c.querySelector('input'))
  }));
  const wert = (b, spalte) => b.inputs[Number(spalte)]?.value ?? '';
  // Verglichen werden die Messwerte und ein Kennzeichen in Nr.; die
  // Zielbezeichnung zählt für die Zuordnung nur bei Gleichstand.
  const vergleichsSpalten = (s) => Object.keys(s.werte).filter((sp) => Number(sp) !== SPALTE_ZIEL);

  // Punkte = Anzahl gleicher Messwerte; kleiner Bonus für dieselbe Stromart
  // (gleiche AC- und DC-Werte) und ein noch kleinerer für dieselbe Zeile,
  // damit bei Gleichstand (z.B. leere Zeilen) die naheliegende Zuordnung
  // gewinnt.
  const gleicheStromart = (s, b) => sollStromart(s.werte) !== null
    && richtigeZelle(SPALTE_ZIEL, wert(b, SPALTE_ZIEL), s.werte);
  const bewertung = soll.map((s) => benutzer.map((b) =>
    vergleichsSpalten(s).filter((sp) => richtigeZelle(sp, wert(b, sp), s.werte, { frei: s.frei })).length
    + (gleicheStromart(s, b) ? 0.01 : 0)
    + (b.zeile.rowIndex === s.zeile ? 0.001 : 0)));
  const zuordnung = ordneZu(bewertung);

  const zugeordnet = new Set();
  const eigene = [];
  soll.forEach((s, i) => {
    const b = benutzer[zuordnung[i]];
    if (!b) return;
    zugeordnet.add(b);
    for (const spalte of Object.keys(s.werte)) {
      const input = b.inputs[Number(spalte)];
      if (!richtigeZelle(spalte, wert(b, spalte), s.werte, { frei: s.frei })) markiere(input);
    }
    if (s.frei && passtEigenesKennzeichen(wert(b, SPALTE_NR), s.frei)) eigene.push({ geraet: s.frei.geraet, input: b.inputs[SPALTE_NR], ist: wert(b, SPALTE_NR) });
    // Bei einem RCD Typ B/B+ stehen die RCD-Werte in eigenen Zeilen (sim-24l):
    // die Zeile des Stromkreises hat dann keinen Sollwert in den RCD-Spalten
    // und muss dort leer bleiben.
    for (let spalte = ERSTE_RCD_SPALTE; spalte <= LETZTE_RCD_SPALTE; spalte++) {
      if (s.werte[spalte] === undefined && wert(b, spalte).trim() !== '') markiere(b.inputs[spalte]);
    }
  });

  pruefeEigeneKennzeichen(eigene, markiere);

  // Ausgefüllte Zeilen ohne passenden Stromkreis: alle Einträge rot.
  for (const b of benutzer) {
    if (zugeordnet.has(b)) continue;
    b.inputs.filter((i) => i && i.value.trim() !== '').forEach((f) => markiere(f));
  }
}

// 2/3-Regel (sim-g0o): Liegt ein Stromkreis laut Fahrplan über
// Z = 2/3 · U0 / Ia (Ampel grün oder rot), hat die Anlage einen Mangel, auch
// ohne Mängel-Punkte in der Anforderung. Bewertet wird der Wert, der ins
// Protokoll kommt (Zs ohne RCD, Zi mit RCD), mit LS-Art und In derselben Zeile.
const SPALTE_UE_ART = 8;
const SPALTE_UE_IN = 9;
const SPALTE_ZS = 10;
const SPALTE_ZI = 12;
export function zweiDrittelMangel(fahrplan) {
  return sollZeilenAusFahrplan(fahrplan).some(({ werte }) => {
    const art = werte[SPALTE_UE_ART];
    const z = parseFloat(String(werte[SPALTE_ZS] ?? werte[SPALTE_ZI] ?? '').replace(',', '.'));
    if (!art || !werte[SPALTE_UE_IN] || Number.isNaN(z)) return false;
    return bewerteAbschaltung(z, art, werte[SPALTE_UE_IN]).mangel;
  });
}

// --- Einstieg ---

// Entfernt alte Markierungen, prüft neu und liefert die Anzahl der Fehler
// (eine falsche Kreuz-Zeile zählt als ein Fehler, eine Linien-Tabelle als
// ein Fehler je fehlendem Punkt, auch wenn mehr Felder rot sind).
// `drehstrom` = Anlage hat eine Drehstrom-Endstelle (hatDrehstromEndstelle());
// ohne gilt das Rechtsdrehfeld als nicht nötig.
// `punkte` = erwartete Punkte für Mängel und Beurteilung (erwartetePunkte()).
// `anlage` = Texte für Anlage und Standort (anlageWerte(), sim-3jr).
// `besichtigung` = aus der Anlage berechnete Soll-Kreuze für Besichtigen
// (besichtigungSoll(), sim-18i); ein Fahrplan, der den Punkt vorgibt, hat Vorrang.
export function pruefeProtokoll(wurzel, { fahrplan = null, heute = new Date(), drehstrom = true, punkte = {}, anlage = {}, besichtigung = {} } = {}) {
  wurzel.querySelectorAll('.pf-fehler').forEach((el) => el.classList.remove('pf-fehler'));
  let anzahl = 0;
  // Ein Fehler kann mehrere Felder rot machen (Kreuz-Zeile mit i.O. und
  // n.i.O., Linien-Tabelle von Seite 2): `ziel` ist dann eine Liste, und
  // sie zählt als `fehler` Fehler, sonst als einer (sim-1k4).
  const markiere = (ziel, fehler = 1) => {
    const neu = [ziel].flat().filter((el) => el && !el.classList.contains('pf-fehler'));
    if (neu.length === 0) return;
    neu.forEach((el) => el.classList.add('pf-fehler'));
    anzahl += fehler;
  };
  const kreuzSoll = { ...besichtigung, ...erwarteteKreuze(fahrplan) };
  // Jedes vorgegebene n.i.O. ist ein Mangel (Regel des Menschen): aus dem
  // Fahrplan (z.B. Prüftaste, sim-iw3; Kabel und Leitungen, sim-frs.2) und
  // die Punkte, die immer n.i.O. sind (Art nio, z.B. Dokumentation).
  const mangel = (punkte.maengel ?? []).length > 0 || zweiDrittelMangel(fahrplan)
    || Object.values(kreuzSoll).includes('n.i.O.')
    || PROTOKOLL_REGELN.some((regel) => regel.art === 'nio');
  for (const regel of PROTOKOLL_REGELN) pruefeRegel(wurzel, regel, heute, drehstrom, markiere, kreuzSoll, punkte, mangel, anlage);
  if (fahrplan) pruefeMesstabelle(wurzel, fahrplan, markiere);
  return { anzahl };
}
