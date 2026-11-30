// Regeln für Kabel und Leitungen eines Stromkreises (sim-frs.2), Grundlage
// für den Besichtigen-Punkt "Kabel, Leitungen, Stromschienen" im Fahrplan
// (tools/pruefprotokoll_erstellung.js). Geprüft wird nur anlage.json, nichts
// wird gemessen.
//
// Regeln (Entscheidungen des Menschen an sim-frs/sim-frs.2):
//   querschnitt - Ader dünner als der Mindestquerschnitt für den LS-Nennstrom
//                 (Praxistabelle MINDESTQUERSCHNITT, Kupfer).
//   nDuenner    - N oder PE dünner als der Außenleiter desselben Abschnitts
//                 (gilt bis 16 mm² Außenleiter).
//   farbe       - Außenleiter blau oder grün-gelb, N nicht blau, PE nicht
//                 grün-gelb.
//
// Zum Stromkreis gehören die Adern zum LS-Eingang, die Adern vom LS-Ausgang
// und der N-Zweig zur Reihenklemme sowie die Leitung zur Endstelle. Eine Ader,
// die mehrere LS versorgt (gemeinsames Netz, z.B. Gruppen-N), misst sich am
// größten dieser LS. Die PE-Verdrahtung im Schaltkasten (PE-Klemme,
// Zubringer zur Reihenklemmen-Hutschiene) ist allen Stromkreisen gemeinsam
// und wird nicht bewertet, PE nur in der Leitung zur Endstelle.

// [bis Nennstrom (A), Mindestquerschnitt (mm²)]
export const MINDESTQUERSCHNITT = [[16, 1.5], [20, 2.5], [25, 4], [32, 6], [50, 10], [63, 16]];

// Bis zu diesem Außenleiter-Querschnitt müssen N und PE gleich groß sein.
export const N_GLEICH_L_BIS_MM2 = 16;

const AUSSENLEITER_FARBEN = ['schwarz', 'braun', 'grau'];
const SOLL_FARBE = { N: 'blau', PE: 'gn-ge' };

export function mindestquerschnitt(nennstrom) {
  const treffer = MINDESTQUERSCHNITT.find(([grenze]) => Number(nennstrom) <= grenze);
  return treffer ? treffer[1] : MINDESTQUERSCHNITT[MINDESTQUERSCHNITT.length - 1][1];
}

const istAussenleiter = (ader) => /^L[123]$/.test(ader.funktion);

// Adern einer Liste mit ihren Zweigen (`weitere`, gemeinsames Netz).
function mitZweigen(adern) {
  return (adern ?? []).filter(Boolean).flatMap((a) => [a, ...mitZweigen(a.weitere)]);
}

// Eine Ader steht an beiden Enden in anlage.json (z.B. LS-Ausgang und
// Reihenklemme), erkennbar am gemeinsamen Netz: nur einmal zählen.
function einmalJeNetz(adern) {
  const gesehen = new Set();
  return adern.filter((a) => !a.netz || (!gesehen.has(a.netz) && gesehen.add(a.netz)));
}

// Abschnitte eines Stromkreises: je Abschnitt die Adern, die gemeinsam
// bewertet werden (N/PE gegen den Außenleiter desselben Abschnitts).
function abschnitte(sk) {
  const rk = sk.reihenklemmen_eingang ?? {};
  return [
    // Bei AFDD und RCBO führt der LS-Eingang auch N.
    { ort: 'Zuleitung zum LS', adern: mitZweigen(sk.ls.eingang?.leitung?.adern) },
    { ort: 'Schaltkasten LS bis Reihenklemme', adern: [...mitZweigen(sk.ls.ausgang?.leitung?.adern), ...(rk.l ?? []), rk.n].filter(Boolean) },
    { ort: 'Leitung zur Endstelle', adern: mitZweigen(sk.leitung?.adern) }
  ].map(({ ort, adern }) => ({ ort, adern: einmalJeNetz(adern) }));
}

function alleStromkreise(anlage) {
  return (anlage.hutschienen ?? []).flatMap((h) => (h.gruppen ?? []).flatMap((g) => g.stromkreise));
}

const mm2 = (q) => `${String(q).replace('.', ',')} mm²`;

// Befunde der Anlage: [{ sk, ort, art, text }], `sk` = Bezeichnung (SK1).
// Gleiche Befunde an mehreren Adern eines Orts stehen in einem Eintrag
// ("L1, L2, L3 4 mm², ..."). Leer = Kabel und Leitungen i.O.
export function leitungsBefunde(anlage) {
  const stromkreise = alleStromkreise(anlage);
  // Größter LS-Nennstrom je Netz über alle Stromkreise, deren Adern es berühren.
  const nennstromJeNetz = new Map();
  for (const sk of stromkreise) {
    for (const { adern } of abschnitte(sk)) {
      for (const ader of adern) {
        if (!ader.netz || ader.funktion === 'PE') continue;
        nennstromJeNetz.set(ader.netz, Math.max(nennstromJeNetz.get(ader.netz) ?? 0, sk.ls.in));
      }
    }
  }

  // Schlüssel sk|ort|art|Beschreibung -> Befund mit allen betroffenen Adern.
  const befunde = new Map();
  for (const sk of stromkreise) {
    const melde = (ort, art, ader, beschreibung) => {
      const schluessel = [sk.bezeichnung, ort, art, beschreibung].join('|');
      if (!befunde.has(schluessel)) befunde.set(schluessel, { sk: sk.bezeichnung, ort, art, adern: [], beschreibung });
      befunde.get(schluessel).adern.push(ader.funktion);
    };
    for (const { ort, adern } of abschnitte(sk)) {
      for (const ader of adern) {
        if (ader.funktion !== 'PE') {
          const nennstrom = nennstromJeNetz.get(ader.netz) ?? sk.ls.in;
          const mindest = mindestquerschnitt(nennstrom);
          if (ader.querschnitt_mm2 < mindest) {
            melde(ort, 'querschnitt', ader, `${mm2(ader.querschnitt_mm2)}, bei ${nennstrom} A mindestens ${mm2(mindest)}`);
          }
        }
        const farbeFalsch = istAussenleiter(ader) ? !AUSSENLEITER_FARBEN.includes(ader.farbe)
          : SOLL_FARBE[ader.funktion] && ader.farbe !== SOLL_FARBE[ader.funktion];
        if (farbeFalsch) melde(ort, 'farbe', ader, `hat die Farbe ${ader.farbe}`);
      }
      const aussen = adern.filter(istAussenleiter).map((a) => a.querschnitt_mm2);
      if (aussen.length === 0) continue;
      const l = Math.max(...aussen);
      if (l > N_GLEICH_L_BIS_MM2) continue;
      for (const ader of adern.filter((a) => !istAussenleiter(a) && a.querschnitt_mm2 < l)) {
        melde(ort, 'nDuenner', ader, `${mm2(ader.querschnitt_mm2)} dünner als Außenleiter ${mm2(l)}`);
      }
    }
  }
  return [...befunde.values()].map(({ adern, beschreibung, ...rest }) => ({ ...rest, text: `${adern.join(', ')} ${beschreibung}` }));
}
