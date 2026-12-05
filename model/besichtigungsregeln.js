// Regeln für die Besichtigen-Punkte "Auswahl der Betriebsmittel" und "Schutz-
// und Überwachungseinrichtungen" (sim-18i). Wie model/leitungsregeln.js nur
// eine Rechnung auf anlage.json; der Fahrplan kreuzt das Ergebnis an, der
// Check vergleicht damit.
//
// Regeln (Entscheidungen des Menschen an sim-18i):
//   Auswahl der Betriebsmittel n.i.O.:
//     - Steckdose oder Drehstromsteckdose ohne RCD (weder Gruppen-RCD noch RCBO),
//     - ein LS oder RCD mit größerem Bemessungsstrom als der Hauptschalter
//       (Gleichheit i.O.).
//   Schutz- und Überwachungseinrichtungen n.i.O.:
//     - Summe der LS-Bemessungsströme hinter einem RCD je Außenleiter größer
//       als dessen Bemessungsstrom (ein 3-poliger LS zählt auf jedem seiner
//       Außenleiter, Gleichheit i.O.),
//     - 3-poliger LS an einer Herdanschlussdose (5-polige Anschlussdose) unter
//       20 A, LS an einer Drehstromsteckdose unter 16 A.

import { leitungsBefunde } from './leitungsregeln.js';

export const HERD_MINDEST_LS = 20;
export const DREHSTROMSTECKDOSE_MINDEST_LS = 16;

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
export function betriebsmittelBefunde(anlage) {
  const befunde = [];
  const hs = anlage.hauptsicherung;
  for (const g of gruppen(anlage)) {
    if (g.rcd && g.rcd.nennstrom_a > hs.in) {
      befunde.push({ geraet: g.rcd.name, text: `${g.rcd.nennstrom_a} A größer als der Hauptschalter (${hs.in} A)` });
    }
    for (const sk of g.stromkreise) {
      if (sk.ls.in > hs.in) befunde.push({ geraet: sk.ls.name, text: `${sk.ls.in} A größer als der Hauptschalter (${hs.in} A)` });
      const typen = endstellenTypen(anlage, sk);
      if (!g.rcd && !sk.ls.rcbo && (typen.has('Steckdose') || typen.has('Drehstromsteckdose'))) {
        befunde.push({ geraet: sk.ls.name, text: `${sk.bezeichnung} versorgt eine Steckdose ohne RCD` });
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
