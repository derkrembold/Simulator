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

// Kennzeichen je Schutzorgan, wie es in Nr. gehört (sim-mb5). Ohne
// anlage.kennzeichnung gilt standardKennzeichen(). Mit anlage.kennzeichnung:
// das Kennzeichen am Gerät (`kennzeichen` an LS, RCBO oder RCD, null =
// unbeschriftet), sonst das der Legende (anlage.kennzeichnung.legende, je
// Eintrag `bauteil`), sonst ein eigenes Kennzeichen des Prüflings. Dafür steht
// hier die nächste freie Nummer der Art (F2, F3, F4) und `frei` = { art,
// geraet, belegt }, damit der Check jedes passende eigene Kennzeichen gelten
// lässt. Liefert Map Bauteilname -> { kz, frei }.
export function kennzeichenDerAnlage(anlage) {
  const standard = standardKennzeichen(anlage);
  const ergebnis = new Map();
  if (!anlage.kennzeichnung) {
    for (const [name, kz] of standard) ergebnis.set(name, { kz, frei: null });
    return ergebnis;
  }
  const geraete = new Map();
  for (const hutschiene of anlage.hutschienen ?? []) {
    for (const gruppe of hutschiene.gruppen ?? []) {
      if (gruppe.rcd) geraete.set(gruppe.rcd.name, gruppe.rcd);
      for (const sk of gruppe.stromkreise) geraete.set(sk.ls.name, sk.ls);
    }
  }
  const legende = anlage.kennzeichnung.legende ?? [];
  const fest = new Map();
  for (const name of standard.keys()) {
    const kz = geraete.get(name)?.kennzeichen ?? legende.find((e) => e.bauteil === name)?.kennzeichen ?? null;
    if (kz) fest.set(name, kz);
  }
  const belegt = [...fest.values()];
  const vergeben = [...belegt];
  for (const [name, std] of standard) {
    if (fest.has(name)) {
      ergebnis.set(name, { kz: fest.get(name), frei: null });
      continue;
    }
    const art = std.split('-')[0];
    const kz = naechstesFreiesKennzeichen(art, vergeben);
    vergeben.push(kz);
    ergebnis.set(name, { kz, frei: { art, geraet: name, belegt } });
  }
  return ergebnis;
}

// Dosen-Schilder (sim-2ax): Steckdose und Drehstromsteckdose tragen
// standardmäßig ein Schild mit dem Kennzeichen ihres Stromkreises,
// Lichtauslass und 5-polige Anschlussdose keins.
export const DOSEN_MIT_SCHILD = ['Steckdose', 'Drehstromsteckdose'];

// Erwarteter Mängel-Punkt für die Dosen-Schilder (sim-2ax, Reviews Codex):
// sein Name nennt Dosen ("Kennzeichnung Dosen", "Steckdosen beschriftet"),
// und jedes seiner Schlüsselwörter verlangt Dose und Beschriftung zusammen,
// also aus Teilen mit " + " (passtSchluesselwort() in
// controller/protokoll_check.js), ein Teil mit "dose" und ein anderer Teil
// beginnend mit Kennzeichn, Beschrift oder Schild, z.B. "Steckdose +
// Beschriftung". Ein einzelner Teil wie "Schilddose" genügt nicht. So erfüllt
// eine andere Beschriftung ("Beschriftung Schaltkasten fehlt") den Punkt auf
// Seite 2 nicht. `punkte` = anlage.erwartete_maengel bzw. die Mängel der
// Anforderung.
export function istDosenSchluesselwort(wort) {
  const teile = String(wort ?? '').toLowerCase().split(/\s+\+\s+/);
  const istDose = (t) => /dose/.test(t);
  const istBeschriftung = (t) => ['kennzeichn', 'beschrift', 'schild'].some((s) => t.trim().startsWith(s));
  return teile.some((d, i) => istDose(d) && teile.some((b, j) => j !== i && istBeschriftung(b)));
}
export function dosenMangelPunkt(punkte) {
  return (punkte ?? []).find((p) => /dose/i.test(p.punkt) && p.schluesselwoerter.length > 0
    && p.schluesselwoerter.every(istDosenSchluesselwort)) ?? null;
}

// Dosen mit fehlendem oder falschem Schild (sim-2ax) in einer Anlage mit
// Kennzeichnung. `platz.schild` (anlage.steckdosen_platzierung) ist der Text
// auf dem Schild, fehlt das Feld, hat die Dose keins. Fehlend zählt nur bei
// Steckdose und Drehstromsteckdose, falsch bei jeder Dose, deren Schild nicht
// das Kennzeichen ihres Stromkreises (kennzeichenDerAnlage()) zeigt. Liefert
// [{ platz, sk, art: 'fehlt' | 'falsch' }].
export function dosenSchildMaengel(anlage) {
  if (!anlage.kennzeichnung) return [];
  const kz = kennzeichenDerAnlage(anlage);
  const stromkreise = new Map();
  for (const hutschiene of anlage.hutschienen ?? []) {
    for (const gruppe of hutschiene.gruppen ?? []) {
      for (const sk of gruppe.stromkreise) stromkreise.set(sk.bezeichnung, sk);
    }
  }
  const maengel = [];
  for (const platz of anlage.steckdosen_platzierung ?? []) {
    const sk = stromkreise.get(platz.sk);
    if (!sk) continue;
    const typ = platz.endstelle ?? sk.endstelle;
    if (platz.schild === undefined) {
      if (DOSEN_MIT_SCHILD.includes(typ)) maengel.push({ platz, sk: platz.sk, art: 'fehlt' });
    } else if (platz.schild !== kz.get(sk.ls.name)?.kz) {
      maengel.push({ platz, sk: platz.sk, art: 'falsch' });
    }
  }
  return maengel;
}
