// Regeln für die Besichtigen-Punkte "Auswahl der Betriebsmittel" und "Schutz-
// und Überwachungseinrichtungen" (sim-18i). Wie model/leitungsregeln.js nur
// eine Rechnung auf anlage.json; der Fahrplan kreuzt das Ergebnis an, der
// Check vergleicht damit.
//
// Regeln (Entscheidungen des Menschen an sim-18i):
//   Auswahl der Betriebsmittel n.i.O.:
//     - Steckdose oder Drehstromsteckdose ohne RCD (weder Gruppen-RCD noch RCBO),
//     - ein LS oder RCD mit größerem Bemessungsstrom als der Hauptschalter
//       (Gleichheit i.O.),
//     - Steckdose oder Drehstromsteckdose ohne den nötigen Klappdeckel
//       (Schutzart, sim-brg),
//     - Hauptverteilung (art 'hv', sim-q8h.13): SLS mit einer anderen
//       Charakteristik als E oder Cs. An die Stelle des Hauptschalters tritt
//       dort der SLS, verglichen wird nur der LS: Ein RCD mit größerem
//       Bemessungsstrom als der SLS ist kein Mangel, weil der SLS selbst gegen
//       Überstrom schützt (Entscheidung Mensch an sim-q8h.14). Ein RCD unter
//       dem Bemessungsstrom seiner LS fällt unter die Summenregel bei den
//       Schutzeinrichtungen.
//   Schutz- und Überwachungseinrichtungen n.i.O.:
//     - Summe der LS-Bemessungsströme hinter einem RCD je Außenleiter größer
//       als dessen Bemessungsstrom (ein 3-poliger LS zählt auf jedem seiner
//       Außenleiter, Gleichheit i.O.),
//     - 3-poliger LS an einer Herdanschlussdose (5-polige Anschlussdose) unter
//       20 A, LS an einer Drehstromsteckdose unter 16 A.

import { leitungsBefunde } from './leitungsregeln.js';

export const HERD_MINDEST_LS = 20;
export const DREHSTROMSTECKDOSE_MINDEST_LS = 16;

// Zulässige Charakteristiken des SLS in der Hauptverteilung.
export const SLS_CHARAKTERISTIKEN = ['E', 'Cs'];

// Endstellen, die es mit Klappdeckel (IP44) gibt.
export const DOSEN_MIT_KLAPPDECKEL = ['Steckdose', 'Drehstromsteckdose'];

// Dosen ohne den nötigen Klappdeckel (sim-brg): `platz.klappdeckel` in
// anlage.steckdosen_platzierung ist true (Deckel da), 'fehlt' (nötig, aber
// nicht da: Mangel Schutzart) oder nicht gesetzt (kein Deckel nötig).
export function fehlendeKlappdeckel(anlage) {
  return (anlage.steckdosen_platzierung ?? []).filter((p) => p.klappdeckel === 'fehlt');
}

// Erwarteter Mängel-Punkt zur Schutzart: jedes seiner Schlüsselwörter nennt
// die Schutzart, den Klappdeckel oder Dose und Deckel zusammen ("Dose +
// Deckel", nur Dose, Steckdose oder Drehstromsteckdose), damit kein anderer
// Mangel ("Deckel Schaltkasten", "Abzweigdose") den Punkt erfüllt.
export function schutzartMangelPunkt(punkte) {
  const passt = (wort) => {
    const teile = String(wort).trim().split(/\s+\+\s+/);
    return teile.some((t) => /^(schutzart|ip\s?x?\d|spritzwasser|klappdeckel)/i.test(t))
      || (teile.some((t) => /^((drehstrom)?steck)?dosen?$/i.test(t)) && teile.some((t) => /^deckel$/i.test(t)));
  };
  return (punkte ?? []).find((p) => p.schluesselwoerter.length > 0 && p.schluesselwoerter.every(passt)) ?? null;
}

// Endstellen-Typen eines Stromkreises: sein Haupttyp und die Typen einzelner
// Dosen aus der Platzierung (gemischte Endstellen).
export function endstellenTypen(anlage, sk) {
  return new Set([sk.endstelle, ...(anlage.steckdosen_platzierung ?? [])
    .filter((p) => p.sk === sk.bezeichnung && p.endstelle).map((p) => p.endstelle)]);
}

function gruppen(anlage) {
  return (anlage.hutschienen ?? []).flatMap((h) => h.gruppen ?? []);
}

// Befunde zu "Auswahl der Betriebsmittel": [{ geraet, text }], leer = i.O.
// Vorgeschaltetes Gerät, über dessen Bemessungsstrom kein RCD oder LS liegen
// darf: der Hauptschalter der UV, in der Hauptverteilung der SLS.
function vorschaltung(anlage) {
  if (anlage.art === 'hv') return anlage.sls ? { bezeichnung: 'der SLS', in: anlage.sls.nennstrom_a } : null;
  return anlage.hauptsicherung ? { bezeichnung: 'der Hauptschalter', in: anlage.hauptsicherung.in } : null;
}

export function betriebsmittelBefunde(anlage) {
  const befunde = [];
  const sls = anlage.art === 'hv' ? anlage.sls : null;
  if (sls && !SLS_CHARAKTERISTIKEN.includes(sls.charakteristik)) {
    befunde.push({ geraet: sls.name, text: `Charakteristik ${sls.charakteristik}, zulässig sind ${SLS_CHARAKTERISTIKEN.join(' und ')}` });
  }
  const vor = vorschaltung(anlage);
  const zuGross = (a) => vor && a > vor.in;
  for (const g of gruppen(anlage)) {
    if (g.rcd && anlage.art !== 'hv' && zuGross(g.rcd.nennstrom_a)) {
      befunde.push({ geraet: g.rcd.name, text: `${g.rcd.nennstrom_a} A größer als ${vor.bezeichnung} (${vor.in} A)` });
    }
    for (const sk of g.stromkreise) {
      if (zuGross(sk.ls.in)) befunde.push({ geraet: sk.ls.name, text: `${sk.ls.in} A größer als ${vor.bezeichnung} (${vor.in} A)` });
      const typen = endstellenTypen(anlage, sk);
      if (!g.rcd && !sk.ls.rcbo && (typen.has('Steckdose') || typen.has('Drehstromsteckdose'))) {
        befunde.push({ geraet: sk.ls.name, text: `${sk.bezeichnung} versorgt eine Steckdose ohne RCD` });
      }
      for (const p of fehlendeKlappdeckel(anlage).filter((d) => d.sk === sk.bezeichnung)) {
        befunde.push({ geraet: sk.ls.name, text: `${sk.bezeichnung} ${p.endstelle ?? sk.endstelle} Reihe ${p.row + 1} Spalte ${p.col + 1} ohne Klappdeckel (Schutzart)` });
      }
    }
  }
  return befunde;
}

// Soll-Kreuze der aus der Anlage berechneten Besichtigen-Punkte, für den
// Fahrplan und für den Check ohne passenden Fahrplan (gemeinsame Bewertung).
export function besichtigungSoll(anlage) {
  const ergebnis = (liste) => (liste.length > 0 ? 'n.i.O.' : 'i.O.');
  return {
    'Auswahl der Betriebsmittel': ergebnis(betriebsmittelBefunde(anlage)),
    'Kabel, Leitungen, Stromschienen': ergebnis(leitungsBefunde(anlage)),
    'Schutz- und Überwachungseinrichtungen': ergebnis(schutzBefunde(anlage))
  };
}

// Befunde zu "Schutz- und Überwachungseinrichtungen": [{ geraet, text }].
export function schutzBefunde(anlage) {
  const befunde = [];
  for (const g of gruppen(anlage)) {
    if (g.rcd) {
      const summe = { L1: 0, L2: 0, L3: 0 };
      for (const sk of g.stromkreise) for (const p of sk.phasen) summe[p] += sk.ls.in;
      const zuViel = Object.entries(summe).filter(([, a]) => a > g.rcd.nennstrom_a);
      if (zuViel.length > 0) {
        befunde.push({ geraet: g.rcd.name, text: `Summe der LS ${zuViel.map(([p, a]) => `${p} ${a} A`).join(', ')} größer als ${g.rcd.nennstrom_a} A` });
      }
    }
    for (const sk of g.stromkreise) {
      const typen = endstellenTypen(anlage, sk);
      if (typen.has('5-polige Anschlussdose') && sk.ls.in < HERD_MINDEST_LS) {
        befunde.push({ geraet: sk.ls.name, text: `${sk.ls.in} A an der Herdanschlussdose, mindestens ${HERD_MINDEST_LS} A` });
      }
      if (typen.has('Drehstromsteckdose') && sk.ls.in < DREHSTROMSTECKDOSE_MINDEST_LS) {
        befunde.push({ geraet: sk.ls.name, text: `${sk.ls.in} A an der Drehstromsteckdose, mindestens ${DREHSTROMSTECKDOSE_MINDEST_LS} A` });
      }
    }
  }
  return befunde;
}
