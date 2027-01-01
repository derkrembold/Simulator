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
//   endstelle   - Leitung zu Herdanschlussdose, Kabelabzweigkasten oder Drehstromsteckdose unter
//                 2,5 mm² (sim-18i).
//   zuleitung   - Zuleitung von der Einspeisung unter 16 mm², Ader von der
//                 Einspeiseklemme zum Hauptschalter unter 10 mm² (sim-18i);
//                 Befunde mit sk 'Hauptleitung'. Gilt nicht für die
//                 Hauptverteilung (art 'hv'): Die Hauptleitung vom HAK ist
//                 plombiert und wird nicht bewertet (sim-q8h.13).
//   hlak        - Hauptverteilung: Eingangs- oder Abgangsader einer HLAK
//                 dünner als der Mindestquerschnitt für den SLS-Nennstrom
//                 (sim-q8h.13); Befunde mit sk 'Hauptleitung'. Wie bei
//                 `zuleitung` zählt PE mit, außer der PE-Ader zur
//                 Reihenklemme eines Stromkreises im AAR: Die PE-Verdrahtung
//                 zu den Reihenklemmen wird wie in der UV nicht bewertet
//                 (sim-q8h.14).
//   rcd         - Zuleitung zum RCD dünner als der Mindestquerschnitt für den
//                 RCD-Bemessungsstrom (sim-18i); Befund mit sk = RCD-Name. Die
//                 Adern vom RCD zu den LS messen sich am größten LS (sim-frs.2).
//
// Zum Stromkreis gehören die Adern zum LS-Eingang, die Adern vom LS-Ausgang
// und der N-Zweig zur Reihenklemme sowie die Leitung zur Endstelle. Eine Ader,
// die mehrere LS versorgt (gemeinsames Netz, z.B. Gruppen-N), misst sich am
// größten dieser LS. Die PE-Verdrahtung im Schaltkasten (PE-Klemme,
// Zubringer zur Reihenklemmen-Hutschiene) ist allen Stromkreisen gemeinsam
// und wird nicht bewertet, PE nur in der Leitung zur Endstelle.

// [bis Nennstrom (A), Mindestquerschnitt (mm²)]
// 80 A und 100 A aus sim-18i; über 100 A (RCD bis 125 A) 50 mm²
// (Entscheidung des Menschen, sim-18i). 35 A und 40 A mit 6 mm² (sim-asn,
// z.B. Durchlauferhitzer an B35).
export const MINDESTQUERSCHNITT = [[16, 1.5], [20, 2.5], [25, 4], [32, 6], [40, 6], [50, 10], [63, 16], [80, 25], [100, 35], [125, 50]];

// Bis zu diesem Außenleiter-Querschnitt müssen N und PE gleich groß sein.
export const N_GLEICH_L_BIS_MM2 = 16;

// Mindestquerschnitte unabhängig vom LS (sim-18i).
export const ENDSTELLE_MINDEST_MM2 = { '5-polige Anschlussdose': 2.5, Drehstromsteckdose: 2.5, '5-poliger Kabelabzweigkasten': 2.5 };
export const ZULEITUNG_MINDEST_MM2 = 16;
export const ZUM_HAUPTSCHALTER_MINDEST_MM2 = 10;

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
    const typen = new Set([sk.endstelle, ...(anlage.steckdosen_platzierung ?? [])
      .filter((p) => p.sk === sk.bezeichnung && p.endstelle).map((p) => p.endstelle)]);
    const endstelleMindest = Math.max(0, ...[...typen].map((t) => ENDSTELLE_MINDEST_MM2[t] ?? 0));
    for (const { ort, adern } of abschnitte(sk)) {
      for (const ader of adern) {
        if (ort === 'Leitung zur Endstelle' && ader.querschnitt_mm2 < endstelleMindest) {
          melde(ort, 'endstelle', ader, `${mm2(ader.querschnitt_mm2)}, an dieser Endstelle mindestens ${mm2(endstelleMindest)}`);
        }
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
  const melde = (ort, art, ader, beschreibung) => {
    const schluessel = ['Hauptleitung', ort, art, beschreibung].join('|');
    if (!befunde.has(schluessel)) befunde.set(schluessel, { sk: 'Hauptleitung', ort, art, adern: [], beschreibung });
    befunde.get(schluessel).adern.push(ader.funktion);
  };
  for (const g of (anlage.hutschienen ?? []).flatMap((h) => h.gruppen ?? []).filter((x) => x.rcd)) {
    const mindest = mindestquerschnitt(g.rcd.nennstrom_a);
    for (const ader of einmalJeNetz(mitZweigen(g.rcd.eingang?.leitung?.adern))) {
      if (ader.querschnitt_mm2 >= mindest) continue;
      const schluessel = [g.rcd.name, 'Zuleitung zum RCD', 'rcd', ader.querschnitt_mm2].join('|');
      if (!befunde.has(schluessel)) befunde.set(schluessel, { sk: g.rcd.name, ort: 'Zuleitung zum RCD', art: 'rcd', adern: [], beschreibung: `${mm2(ader.querschnitt_mm2)}, bei ${g.rcd.nennstrom_a} A mindestens ${mm2(mindest)}` });
      befunde.get(schluessel).adern.push(ader.funktion);
    }
  }
  for (const { ort, adern, mindest, art = 'zuleitung', bei = '' } of [...hauptleitungsAbschnitte(anlage), ...hlakAbschnitte(anlage)]) {
    for (const ader of adern) {
      if (ader.querschnitt_mm2 < mindest) melde(ort, art, ader, `${mm2(ader.querschnitt_mm2)}, ${bei}mindestens ${mm2(mindest)}`);
    }
  }
  return [...befunde.values()].map(({ adern, beschreibung, ...rest }) => ({ ...rest, text: `${adern.join(', ')} ${beschreibung}` }));
}

// Zuleitung von der Einspeisung (an den Einspeiseklemmen, sonst direkt am
// Hauptschalter) und die Adern von den Einspeiseklemmen zum Hauptschalter.
function hauptleitungsAbschnitte(anlage) {
  if (anlage.art === 'hv') return [];
  const klemmen = ['l_klemme', 'l1_klemme', 'l2_klemme', 'l3_klemme', 'n_klemme', 'pe_klemme'].map((k) => anlage[k]).filter(Boolean);
  const anKlemmen = klemmen.flatMap((k) => k.eingang?.leitung?.adern ?? []);
  const hauptschalter = anlage.hauptsicherung?.eingang?.leitung?.adern ?? [];
  const klemmenNetze = new Set(klemmen.flatMap((k) => (k.ausgang?.leitung?.adern ?? []).map((a) => a.netz)));
  const vonKlemme = hauptschalter.filter((a) => klemmenNetze.has(a.netz));
  const direkt = hauptschalter.filter((a) => !klemmenNetze.has(a.netz));
  return [
    { ort: 'Zuleitung von der Einspeisung', adern: einmalJeNetz([...anKlemmen, ...direkt]), mindest: ZULEITUNG_MINDEST_MM2 },
    { ort: 'Einspeiseklemme zum Hauptschalter', adern: einmalJeNetz(vonKlemme), mindest: ZUM_HAUPTSCHALTER_MINDEST_MM2 }
  ];
}

// Hauptverteilung: Eingangsadern (vom Zähler) und Abgangsadern (Hauptleitung
// zur UV) der HLAK, jeweils mit dem Mindestquerschnitt für den SLS-Nennstrom.
// Ohne SLS gibt es keinen Maßstab und damit keinen Befund.
function hlakAbschnitte(anlage) {
  const nennstrom = anlage.art === 'hv' ? anlage.sls?.nennstrom_a : null;
  if (!nennstrom) return [];
  const klemmen = anlage.hlak?.klemmen ?? [];
  const mindest = mindestquerschnitt(nennstrom);
  const peZurReihenklemme = new Set(alleStromkreise(anlage).map((sk) => sk.reihenklemmen_eingang?.pe?.netz).filter(Boolean));
  const bewertet = (ader) => !(ader.funktion === 'PE' && peZurReihenklemme.has(ader.netz));
  return [['eingang', 'HLAK-Eingang'], ['abgang', 'HLAK-Abgang']].map(([seite, ort]) => ({
    ort, mindest, art: 'hlak', bei: `beim SLS mit ${nennstrom} A `,
    adern: einmalJeNetz(klemmen.flatMap((k) => k[seite]?.leitung?.adern ?? [])).filter(bewertet)
  }));
}
