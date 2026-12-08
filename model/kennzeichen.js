// Betriebsmittelkennzeichen in der Spalte Nr. der Messtabelle: gemeinsame
// Regeln für den Check (controller/protokoll_check.js), den Fahrplan-Generator
// (tools/pruefprotokoll_erstellung.js) und das Demo-Werkzeug
// (tools/demo_erstellung.js).

// Kennzeichen wie "F2-1" (sim-0ns): Kennbuchstabe, Kennziffer und laufende
// Nummer. Groß-/Kleinschreibung, ein vorangestelltes "-", führende Nullen und
// "." oder Leerzeichen statt "-" sind egal ("-F2-01", "f2.1", "F2 - 1").
export const KENNZEICHEN = /^-?\s*([a-z])\s*(\d+)\s*[-.\s]\s*0*(\d+)$/i;

function zerlege(text) {
  const m = String(text ?? '').trim().match(KENNZEICHEN);
  return m ? { art: `${m[1].toUpperCase()}${Number(m[2])}`, nummer: Number(m[3]) } : null;
}

export function gleichesKennzeichen(ist, soll) {
  const a = zerlege(ist);
  const b = zerlege(soll);
  return Boolean(a && b) && a.art === b.art && a.nummer === b.nummer;
}

// Kennzeichen am Gerät oder in der Legende (sim-mb5). Hat es die Form F2-1,
// gilt gleichesKennzeichen(); ein freier Text wie "-1F3" muss gleich sein,
// nur Groß-/Kleinschreibung, Leerzeichen und ein vorangestelltes "-" sind egal.
export function passtKennzeichen(ist, soll) {
  if (zerlege(soll)) return gleichesKennzeichen(ist, soll);
  const norm = (t) => String(t ?? '').toUpperCase().replace(/\s+/g, '').replace(/^-/, '');
  return norm(ist) !== '' && norm(ist) === norm(soll);
}

// Eigenes Kennzeichen des Prüflings für ein Gerät ohne Kennzeichen (sim-mb5):
// `frei` = { art: 'F2' | 'F3' | 'F4', belegt: [Kennzeichen der Anlage] }. Es
// braucht die Form F2-1 mit der Art des Geräts und darf keinem vorhandenen
// Kennzeichen gleichen. Ob es je Gerät eindeutig ist, prüft der Check über
// alle Zeilen (pruefeEigeneKennzeichen() in controller/protokoll_check.js).
export function passtEigenesKennzeichen(ist, frei) {
  const a = zerlege(ist);
  return Boolean(a) && a.art === frei.art && !frei.belegt.some((b) => passtKennzeichen(ist, b));
}

// Standard-Kennzeichen je Schutzorgan (sim-0ns, sim-24l, sim-8as), alle von
// links oben nach rechts unten gezählt (Hutschienen in der Reihenfolge von
// anlage.hutschienen, darin Gruppen und Stromkreise), je Art getrennt: F2-n LS
// (auch LS mit AFDD), F4-n RCBO, F3-n RCD. Liefert Map Bauteilname ->
// Kennzeichen, erst alle LS und RCBO, dann die RCD.
export function standardKennzeichen(anlage) {
  const ergebnis = new Map();
  const zaehler = { F2: 0, F4: 0 };
  const rcds = [];
  for (const hutschiene of anlage.hutschienen ?? []) {
    for (const gruppe of hutschiene.gruppen ?? []) {
      for (const sk of gruppe.stromkreise) {
        const art = sk.ls.rcbo ? 'F4' : 'F2';
        ergebnis.set(sk.ls.name, `${art}-${++zaehler[art]}`);
        if (gruppe.rcd && !rcds.includes(gruppe.rcd.name)) rcds.push(gruppe.rcd.name);
      }
    }
  }
  rcds.forEach((name, i) => ergebnis.set(name, `F3-${i + 1}`));
  return ergebnis;
}

// Kleinste freie Nummer für ein Gerät der Art `art`, die keinem Kennzeichen
// in `belegt` gleicht. So schreibt der Fahrplan das eigene Kennzeichen.
export function naechstesFreiesKennzeichen(art, belegt) {
  for (let n = 1; ; n++) {
    const kz = `${art}-${n}`;
    if (!belegt.some((b) => passtKennzeichen(kz, b))) return kz;
  }
}
