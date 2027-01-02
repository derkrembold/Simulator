import { Anlage } from '../model/anlage.js';
import { SchaltkastenView } from '../view/schaltkasten.js';
import { ZaehlerschrankView } from '../view/zaehlerschrank.js';
import { MessgeraetView } from '../view/messgeraet.js';
import { ProtokollView } from '../view/protokoll.js';
import { SteckdosenView } from '../view/steckdosen.js';
import { SchraubendreherView } from '../view/schraubendreher.js';
import { HandyView } from '../view/handy.js';
import { fuehreSchrittAus } from './fahrplan_ausfuehrung.js';
import { pruefeProtokoll } from './protokoll_check.js';
import { hatDrehstromEndstelle, erwartetePunkte, anlageWerte } from '../model/protokoll_soll.js';
import { besichtigungSoll } from '../model/besichtigungsregeln.js';
import { berechneSpannungsfall } from '../model/spannungsfall.js';
import { Popup } from '../view/popup.js';
import { EinstiegView } from '../view/einstieg.js';
import { findePfad, findeErreichbareKanten, berechneWiderstand, istSpannungFuehrend, berechneErsatzwiderstand, peKnoten } from '../model/pfad.js';

// Messspitzen (Messmodus, siehe unten): pro Schrauben-Kreis genau eine Farbe,
// jede Farbe insgesamt nur an einer Schraube gleichzeitig (3 Messspitzen wie
// beim echten Gerät: L/N/PE). Kreis-Element als Map-Key, da jede Schraube im
// Schaltkasten-SVG genau ein solches Element ist und sich nie ändert.
const MESSSPITZEN_FARBEN = ['schwarz', 'blau', 'grün'];
const MESSSPITZEN_FARBWERTE = { schwarz: '#111111', blau: '#2255cc', 'grün': '#22aa44' };

function svgEl(tag, attrs) {
  const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  return el;
}

function svgKreis(attrs) {
  return svgEl('circle', attrs);
}

// Messspitzen-Markierung (sim-2p0): doppelter Kontrastring (dunkel außen, weiß
// innen) auf normalen Schrauben/Kontakten für hohe Sichtbarkeit auf jedem
// Untergrund. An engen 12-px-Reihenklemmen bleibt der Ring <= 12 px breit, und
// ein schlanker vertikaler Prüfspitzen-Schaft weicht nach oben bzw. unten in
// den freien Raum aus, sodass Nachbarschrauben immer sichtbar bleiben. Der
// innere Kreis mit `stroke="#ffffff"` und MESSSPITZEN_FARBWERTE bleibt direktes
// Kind von `kreis.parentNode` (Tests und tools/messgeraet_steuerung.js).
function erstelleMessspitzenOverlay(kreis, farbeWert) {
  const { cx, cy } = schraubenMitte(kreis);
  const x = parseFloat(cx), y = parseFloat(cy);
  const bauteil = kreis.getAttribute('data-bauteil') ?? '';
  const istReihenklemme = bauteil.startsWith('Reihenklemme_');
  const elemente = [];

  if (istReihenklemme) {
    const schrauben = [...kreis.parentNode.querySelectorAll(`circle[data-bauteil="${CSS.escape(bauteil)}"]`)];
    const andere = schrauben.find((el) => el !== kreis);
    const dir = andere && y < parseFloat(andere.getAttribute('cy')) ? -1 : 1;

    const y0 = y + dir * 5;
    const y1 = y + dir * 9;
    const y2 = y + dir * 21;
    const schaftD = `M ${x - 2} ${y0} L ${x - 4} ${y1} L ${x - 4} ${y2} A 4 4 0 0 ${dir > 0 ? 0 : 1} ${x + 4} ${y2} L ${x + 4} ${y1} L ${x + 2} ${y0} Z`;
    elemente.push(
      svgEl('path', { d: schaftD, fill: 'none', stroke: '#111111', 'stroke-width': 3.2, 'stroke-linejoin': 'round' }),
      svgEl('path', { d: schaftD, fill: farbeWert, stroke: '#ffffff', 'stroke-width': 1.4, 'stroke-linejoin': 'round' }),
      svgKreis({ cx: x, cy: y, r: 5.1, fill: 'none', stroke: '#111111', 'stroke-width': 1.2 }),
      svgKreis({ cx: x, cy: y, r: 4.0, fill: farbeWert, stroke: '#ffffff', 'stroke-width': 1.4 })
    );
  } else {
    elemente.push(
      svgKreis({ cx: x, cy: y, r: 9.4, fill: 'none', stroke: '#111111', 'stroke-width': 1.8 }),
      svgKreis({ cx: x, cy: y, r: 7.5, fill: farbeWert, stroke: '#ffffff', 'stroke-width': 2.2 })
    );
  }

  for (const el of elemente) {
    el.style.pointerEvents = 'none'; // Klicks sollen weiter beim Schrauben-Kreis ankommen (Zyklus geht weiter)
    kreis.parentNode.appendChild(el);
  }
  return {
    remove() {
      for (const el of elemente) el.remove();
    }
  };
}

// Mittelpunkt eines Schrauben-Elements - meist ein <circle> (hat schon
// cx/cy), aber die PE-Kontakte an der Steckdose sind <rect>s (siehe
// view/steckdosen.js zeichneSteckdose()), die kein cx/cy haben und deren
// Mitte deshalb aus x/y/width/height berechnet werden muss.
function schraubenMitte(el) {
  if (el.tagName === 'rect') {
    return {
      cx: parseFloat(el.getAttribute('x')) + parseFloat(el.getAttribute('width')) / 2,
      cy: parseFloat(el.getAttribute('y')) + parseFloat(el.getAttribute('height')) / 2
    };
  }
  return { cx: el.getAttribute('cx'), cy: el.getAttribute('cy') };
}

// Nächster Zustand im Zyklus leer -> schwarz -> blau -> grün -> leer -> ...,
// wobei eine Farbe übersprungen wird, wenn sie gerade an einer ANDEREN
// Schraube hängt (max. 3 Messspitzen gleichzeitig, da nur 3 Farben).
function naechsteMessspitzenFarbe(aktuelleFarbe, belegteFarben) {
  const sequenz = [null, ...MESSSPITZEN_FARBEN];
  let index = sequenz.indexOf(aktuelleFarbe);
  for (let i = 0; i < sequenz.length; i++) {
    index = (index + 1) % sequenz.length;
    const kandidat = sequenz[index];
    if (kandidat === null || !belegteFarben.has(kandidat)) return kandidat;
  }
  return aktuelleFarbe;
}

// Weiche: ohne ?anlage= zeigt index.html die Einstiegsseite mit dem
// Anlagen-Katalog, mit ?anlage=<pfad> startet direkt die Simulation.
// Schlägt das Laden fehl (Netz, 404, ungültiges JSON), zeigt die
// Einstiegsseite eine Meldung mit Knopf zum erneuten Laden statt leer zu bleiben.
async function zeigeEinstieg() {
  document.getElementById('spalte').hidden = true;
  const einstieg = document.getElementById('einstieg');
  einstieg.hidden = false;
  let katalog;
  try {
    const antwort = await fetch('anlagen/katalog.json');
    if (!antwort.ok) throw new Error(`HTTP ${antwort.status}`);
    katalog = await antwort.json();
  } catch {
    EinstiegView.renderFehler(einstieg, () => zeigeEinstieg());
    return;
  }
  EinstiegView.render(katalog, einstieg);
}

async function start() {
  const pfad = new URLSearchParams(window.location.search).get('anlage');
  if (!pfad) {
    await zeigeEinstieg();
    return;
  }
  const container = document.getElementById('schaltkasten');
  const anlage = await Anlage.laden(pfad);

  // Verbindungsgraph für die Pfadverfolgung (RLOW, siehe KONZEPT.md
  // "Pfadverfolgung und Fehlersimulation") - null, wenn der Testcase keinen
  // Netzplan hat (z.B. die handgepflegte beispiel_eg.json). Ohne Graph bleibt
  // RLOW einfach beim Platzhalter, kein Fehlerfall.
  const graph = await Anlage.ladeGraph(pfad);

  // Fahrplan für die Replay-App im Handy (siehe view/handy.js, Projekt-
  // Memory "Handy-Widget Vision") - null, wenn für diese Anlage keiner
  // erzeugt wurde (Replay-Icon wird dann unten gar nicht erst gezeichnet).
  // Die eigentliche Abspiel-Logik (Schritte gegen den Schaltkasten/das
  // Messgerät ausführen) ist noch NICHT umgesetzt - dieser Schritt lädt
  // bewusst nur die Daten, um das zu einem kleinen, isoliert testbaren
  // Schritt zu machen (User-Vorgabe: "kleine Schritte").
  const fahrplan = await Anlage.ladeFahrplan(pfad);

  // kreis-Element -> Farbe bzw. -> zugehörige Ader (für die Pfadsuche: welche
  // Funktion/welches Netz hängt an dieser Schraube) bzw. -> Overlay-Kreis-Element.
  const messspitzenFarbe = new Map();
  const messspitzenAder = new Map();
  const messspitzenOverlay = new Map();

  // Schraubendreher-Werkzeug (siehe KONZEPT.md "Schrauben lösen" / Projekt-
  // Memory "Schrauben lösen Idee"): `schraubendreherAufgenommen` ist true,
  // solange das Werkzeug "in der Hand" ist (Icon verschwindet aus der
  // Ruheposition in der Werkzeugzeile). `geloesteSchrauben` merkt sich pro
  // Schrauben-Element das weiße Overlay - verhindert doppeltes Lösen
  // derselben Schraube und wird zum Wiedereindrehen (Umschalten) gebraucht.
  // Maximal SCHRAUBENDREHER_MAX_GELOEST gleichzeitig gelöste Schrauben
  // (User-Vorgabe, Zwischenschritt vor der Kanten-Kappung: "ich will nicht,
  // dass der User alle Schrauben erst mal aufdreht") - Wiedereindrehen ist
  // davon nicht betroffen (reduziert `geloesteSchrauben.size` ja gerade).
  let schraubendreherAufgenommen = false;
  const geloesteSchrauben = new Map();
  const SCHRAUBENDREHER_MAX_GELOEST = 2;

  // Kanten, die aktuell durch den Schraubendreher gekappt sind (Set von
  // Kanten-Objekten aus `graph`, nicht Schrauben-Elementen - eine Kante kann
  // über mehrere Schrauben-Klicks hinweg eindeutig identifiziert werden,
  // siehe findeSchraubenKanten()). Nötig, damit schalterUmschalten() unten
  // eine per Schraubendreher gekappte Kante NICHT wieder schließt, nur weil
  // derselbe Schalter (z.B. das RCD) auf/zu geklickt wird - Bug-Report
  // testcase_06: Schraube am RCD-Eingang gelöst (0V, korrekt), RCD-Schalter
  // auf/zu geklickt → Kante wurde von schalterUmschalten() fälschlich wieder
  // geschlossen, obwohl die Schraube weiterhin sichtbar gelöst war.
  const geloesteKanten = new Set();

  // Schalter (LS/RCD/Hauptschalter, siehe KONZEPT.md "Schalter"): ein Klick
  // auf den Hebel im Schaltkasten schaltet ALLE Kanten im Verbindungsgraphen
  // um, die zu diesem Bauteil gehören (bei mehrpoligen Bauteilen mehrere
  // Kanten gleichzeitig, eine je Pol/Funktion - z.B. ein 4-poliges RCD
  // betrifft Kanten in L1/L2/L3/N zugleich). Zustand lebt direkt im
  // `graph`-Objekt (`kante.geschlossen`), nicht in einer eigenen Map -
  // bewusst NICHT beim Ausschalten des Messgeräts zurückgesetzt (anders als
  // Messspitzen): ein Schalter bildet den echten Zustand der Anlage ab, der
  // bleibt bestehen, auch wenn man gerade nicht misst.
  function schalterUmschalten(bauteilName, geschlossen) {
    if (!graph) return;
    // Nur die Funktions-Teilgraphen (L1/L2/L3/N), nicht `graph.fehlertabelle`
    // (kein Teilgraph, siehe Anbindung der Fehlertabelle unten).
    for (const funktion of Object.keys(graph).filter((k) => graph[k]?.kanten)) {
      for (const kante of graph[funktion].kanten) {
        if (kante.bauteil !== bauteilName) continue;
        // Der gewünschte Schalter-Zustand wird immer gemerkt (fürs spätere
        // Wiedereindrehen, siehe unten), aber eine per Schraubendreher
        // gekappte Kante bleibt offen, bis sie explizit wiedereingedreht
        // wird - der Schalter allein darf sie nicht wieder schließen.
        kante._schalterSoll = geschlossen;
        if (!geloesteKanten.has(kante)) kante.geschlossen = geschlossen;
      }
    }
    renderMessgeraet(); // RLOW misst kontinuierlich, siehe unten
  }

  // Findet ALLE Kanten im Verbindungsgraphen, die zu einer bestimmten
  // Schraube gehören (Schraubendreher-Werkzeug, siehe KONZEPT.md "Schrauben
  // lösen") - anders als schalterUmschalten() oben (kappt ALLE Pole eines
  // Bauteils gleichzeitig) betrifft eine einzelne Schraube immer nur EINEN
  // Pol/eine Funktion, aber ggf. MEHRERE Kanten: eine physische Schraube
  // kann mehrere Adern gleichzeitig tragen (siehe schaltkasten.js
  // schraube() `data-netz-weitere` - z.B. RCD2.o1, das gleichzeitig LS2 UND
  // LS3 speist, siehe testcase_01 Annahme 2/testcase_05 AFDD). Alle
  // Netz-IDs dieser einen Schraube (Haupt-Ader `ader.netz` + `ader.weitere`)
  // werden gegen `von`/`nach` aller Kanten dieses Bauteils geprüft - beim
  // echten Aufdrehen einer Klemme lösen sich schließlich auch ALLE
  // darunterliegenden Adern gleichzeitig, nicht nur eine (**behobener Bug,
  // User-gemeldet, testcase_05**: eine geteilte RCD-Ausgangsschraube löste
  // bisher nur die ERSTE der beiden Adern, `.find()` statt `.filter()` -
  // die andere blieb elektrisch verbunden, obwohl die Schraube optisch
  // komplett gelöst aussah). `kreis.dataset.bauteil` (siehe schaltkasten.js
  // schraube()) plus `ader.funktion` identifizieren das Bauteil/den Pol -
  // eine Ader/Netz-ID allein würde nicht reichen, da mehrere Bauteile
  // denselben Ausgangspin/dieselbe Ader teilen können. Liefert ein leeres
  // Array, wenn kein Graph existiert, die Schraube keinen Bauteilnamen
  // trägt (aktuell nur Steckdosen-Kontakte, die das Werkzeug ohnehin nicht
  // unterstützen), oder die Funktion PE ist (PE ist noch nicht Teil des
  // Verbindungsgraphen, siehe KONZEPT.md "Nächste Schritte" -
  // PE-Teilgraph) - der Lösen-/Wiedereindrehen-Kreis bleibt in diesen
  // Fällen weiterhin rein visuell, ohne Absturz.
  function findeSchraubenKanten(ader, kreis) {
    const bauteilName = kreis.dataset.bauteil;
    if (!graph || !bauteilName) return [];
    // PE wird nie aufgetrennt (PE-Konzept in KONZEPT.md, sim-gn9): der
    // Schraubendreher löst PE-Schrauben nur optisch.
    if (ader.funktion === 'PE') return [];
    const netzeDieserSchraube = [ader.netz, ...(ader.weitere ?? []).map((w) => w.netz)];
    const kanten = graph[ader.funktion]?.kanten ?? [];
    return kanten.filter((k) =>
      k.bauteil === bauteilName && (netzeDieserSchraube.includes(k.von) || netzeDieserSchraube.includes(k.nach))
    );
  }

  // Klick auf eine Schraube/einen Kontaktpunkt - identisch für Schaltkasten-
  // UND Steckdosen-Kontakte (siehe view/steckdosen.js), da diese Funktion
  // nichts Schaltkasten-Spezifisches referenziert, nur `kreis`/`ader` aus dem
  // jeweiligen Aufruf.
  function onSchraubeKlick(ader, x, y, kreis) {
    // Messpunkt einer Hutschiene (sim-kfb): nur für Messspitzen, kein
    // Schraubendreher und kein Popup (keine Ader mit Querschnitt/Farbe).
    if (ader.hutschiene && (schraubendreherAufgenommen || !messgeraetZustand.an)) return;
    // Schraubendreher-Werkzeug hat Vorrang vor Messspitzen UND Popup - hat
    // nichts mit dem An/Aus-Zustand des Messgeräts zu tun (bleibt davon
    // unberührt, siehe Projekt-Memory "Schrauben lösen Idee"). Bei einer
    // Schraube mit Messspitze ODER einem Steckdosen-Kontakt bleibt das
    // Werkzeug aufgenommen (User kann direkt eine andere Schraube probieren,
    // ohne erneut aufzunehmen) - ist das Maximum gelöster Schrauben bereits
    // erreicht, wird das Werkzeug dagegen zurückgelegt (User-Feedback,
    // Handling-Problem 2026-07-23: "besser, wenn der Schraubenzieher wieder
    // hingelegt wird, wenn bereits zwei Punkte gesetzt sind" - der Grund
    // ("keine weitere Schraube geht mehr") ist ein anderer als bei den
    // beiden erstgenannten Fällen und soll sich deshalb auch anders anfühlen).
    if (schraubendreherAufgenommen) {
      // Steckdosen-Kontakte (Steckdose/Anschlussdose/Drehstromsteckdose/
      // 5-polige Anschlussdose/Kabelabzweigkasten, siehe view/steckdosen.js) unterstützen das
      // Werkzeug (noch) nicht - nur Schaltkasten-Schrauben (User-Vorgabe,
      // Zwischenschritt vor der Kanten-Kappung).
      if (kreis.closest('#steckdosen')) return;

      if (messspitzenFarbe.has(kreis)) return;

      // Wiedereindrehen: Klick auf eine bereits gelöste Schraube (weißer
      // Kreis vorhanden) entfernt das Overlay wieder - Umkehrung von Lösen,
      // Werkzeug kehrt genauso automatisch zurück. Immer erlaubt (reduziert
      // `geloesteSchrauben.size`, kann das Maximum unten also nie verletzen).
      // Schließt außerdem ALLE zugehörigen Kanten wieder (siehe
      // findeSchraubenKanten() oben) - Verbindung ist danach wiederhergestellt.
      const bestehendesOverlay = geloesteSchrauben.get(kreis);
      if (bestehendesOverlay) {
        bestehendesOverlay.remove();
        geloesteSchrauben.delete(kreis);
        for (const kante of findeSchraubenKanten(ader, kreis)) {
          geloesteKanten.delete(kante);
          // Nicht blind auf true setzen - falls der zugehörige Schalter in
          // der Zwischenzeit geöffnet wurde (siehe schalterUmschalten()
          // oben), muss die Kante danach offen bleiben, nicht schließen.
          kante.geschlossen = kante._schalterSoll ?? true;
        }
        schraubendreherAufgenommen = false;
        renderSchraubendreher();
        renderMessgeraet(); // RLOW misst kontinuierlich, siehe schalterUmschalten()
        return;
      }

      // Maximum gleichzeitig gelöster Schrauben erreicht: Werkzeug wird
      // zurückgelegt statt aufgenommen zu bleiben (anders als bei den beiden
      // Fällen oben - siehe Kommentar am Anfang der Funktion).
      if (geloesteSchrauben.size >= SCHRAUBENDREHER_MAX_GELOEST) {
        schraubendreherAufgenommen = false;
        renderSchraubendreher();
        return;
      }

      // Weißer Kreis mit schwarzem Rand, dieselbe Größe wie eine
      // Messspitzen-Markierung. Öffnet außerdem ALLE zugehörigen Kanten
      // (siehe findeSchraubenKanten() oben) - genau wie ein offener
      // Schalter, nur auf Ader- statt Bauteil-Ebene (siehe KONZEPT.md
      // "Schrauben lösen").
      const { cx, cy } = schraubenMitte(kreis);
      const overlay = svgKreis({
        cx, cy, r: 7, fill: '#ffffff', stroke: '#000000', 'stroke-width': 2.5
      });
      overlay.style.pointerEvents = 'none'; // Schraube bleibt selbst klickbar (fürs Wiedereindrehen)
      kreis.parentNode.appendChild(overlay);
      geloesteSchrauben.set(kreis, overlay);
      for (const kante of findeSchraubenKanten(ader, kreis)) {
        geloesteKanten.add(kante);
        kante.geschlossen = false;
      }

      schraubendreherAufgenommen = false;
      renderSchraubendreher();
      renderMessgeraet(); // RLOW misst kontinuierlich, siehe schalterUmschalten()
      return;
    }

    // Solange das Messgerät an ist (Messmodus), ersetzen Messspitzen die
    // Popups: kein Querschnitt/Farbe-Tooltip mehr, stattdessen legt jeder
    // Klick auf eine Schraube eine farbige Messspitze an (oder nimmt sie
    // wieder ab) - genau wie beim echten Gerät blendet man Popups aus,
    // sobald man tatsächlich misst.
    if (messgeraetZustand.an) {
      // Eine gelöste Schraube (weißer Kreis, siehe Schraubendreher-Zweig
      // oben) hat keinen elektrischen Kontakt mehr - eine Messspitze dort
      // wäre elektrotechnisch unsinnig, Klick bleibt wirkungslos (User-
      // gemeldeter Bug, 2026-07-23: die ursprünglich spezifizierte Sperre
      // "gelöste Schraube kann keine Messspitze bekommen" war nie
      // umgesetzt worden).
      if (geloesteSchrauben.has(kreis)) return;

      const belegteFarben = new Set(messspitzenFarbe.values());
      belegteFarben.delete(messspitzenFarbe.get(kreis)); // eigene aktuelle Farbe zählt nicht als "belegt"
      const naechsteFarbe = naechsteMessspitzenFarbe(messspitzenFarbe.get(kreis) ?? null, belegteFarben);

      const altesOverlay = messspitzenOverlay.get(kreis);
      if (altesOverlay) altesOverlay.remove();
      messspitzenOverlay.delete(kreis);
      messspitzenFarbe.delete(kreis);
      messspitzenAder.delete(kreis);

      if (naechsteFarbe !== null) {
        messspitzenFarbe.set(kreis, naechsteFarbe);
        messspitzenAder.set(kreis, ader);
        const overlay = erstelleMessspitzenOverlay(kreis, MESSSPITZEN_FARBWERTE[naechsteFarbe]);
        messspitzenOverlay.set(kreis, overlay);
      }

      // RLOW misst kontinuierlich (der Sanduhr/Pfeil-Kasten im Display ist
      // dort NICHT durchgestrichen, siehe messgeraet.js) - jede Änderung an
      // den Messspitzen soll sich also sofort im Messwert niederschlagen,
      // ohne TEST-Taste. Für andere Funktionen bleibt das Neu-Rendern hier
      // wirkungslos (baueAnzeigeZustand() überschreibt dort nichts).
      // RISOs R-Wert braucht dagegen einen TEST-Klick (siehe unten) - eine
      // Änderung an den Messspitzen macht einen alten Messwert aber ungültig,
      // darum hier zurücksetzen (die Spannungsanzeige selbst ist live, kein
      // Reset nötig). Die Ampel gehört zum selben Messvorgang wie der
      // Messwert, geht also mit zurück auf aus/grau. ZIs/ZSs Z-Wert ist
      // ebenso TEST-gebunden, derselbe Reset-Grund gilt dort analog.
      setzeTestMesswerteZurueck();
      renderMessgeraet();
    } else if (ader.frei) {
      Popup.verstecke();
    } else {
      Popup.zeige({
        querschnitt: `${ader.querschnitt_mm2} mm²`,
        farbe: ader.farbe,
        kabeltyp: ader.kabeltyp,
        weitere: ader.weitere?.map((w) => ({
          querschnitt: `${w.querschnitt_mm2} mm²`,
          farbe: w.farbe,
          kabeltyp: w.kabeltyp
        }))
      }, x, y);
    }
  }

  function onKlappdeckelZu() {
    entferneAlleMessspitzen();
    setzeTestMesswerteZurueck();
    renderMessgeraet();
  }

  const spalte = document.getElementById('spalte');
  spalte?.classList.toggle('hv-ansicht', anlage.art === 'hv');
  const schrankView = anlage.art === 'hv' ? ZaehlerschrankView : SchaltkastenView;
  const { svg: schaltkastenSvg, schalterHandles } = schrankView.render(anlage, container, onSchraubeKlick, schalterUmschalten, pruefTasteDruecken);

  // Platz für die Haupterdungsschiene (HES) unter dem Zählerschrank reservieren
  // (nur HV, sim-q8h.2); bei UV bleibt der Container ausgeblendet.
  const hesContainer = document.getElementById('hes');
  if (hesContainer) {
    if (anlage.art === 'hv') {
      ZaehlerschrankView.renderHesPlatzhalter(hesContainer, schaltkastenSvg.getAttribute('width'));
    } else {
      hesContainer.hidden = true;
      hesContainer.innerHTML = '';
    }
  }

  // Prüftaste T eines RCD (sim-q3h): Der RCD löst nur aus, wenn an seinem
  // Eingang Spannung anliegt (ein Außenleiter und N mit der Einspeisung
  // verbunden), wie die Prüfschaltung eines echten Geräts. Ohne Spannung oder
  // mit schon offenem Hebel passiert nichts. Auslösen läuft über denselben
  // Weg wie ein Klick auf den Hebel. Ein RCD mit `prueftaste_defekt` löst
  // über die Taste nie aus (sim-iw3); die Messung mit dem Messgerät ist davon
  // nicht betroffen.
  function pruefTasteDruecken(rcdName) {
    const rcd = alleRcds().find((r) => r.name === rcdName);
    if (!rcd || !graph || rcd.prueftaste_defekt) return;
    const adern = rcd.eingang.leitung.adern;
    const lebt = (ader) => istSpannungFuehrend(graph, ader.funktion, ader.netz);
    const n = adern.find((a) => a.funktion === 'N');
    if (!n || !lebt(n) || !adern.some((a) => a.funktion !== 'N' && lebt(a))) return;
    schalterHandles.get(rcdName)?.setGeschlossen(false);
  }

  // Viertes View-Objekt, oberhalb des Schaltkastens (siehe view/steckdosen.js).
  // Breite exakt wie der Schaltkasten (derselbe Rahmen-Look). Kontaktpunkte
  // teilen sich denselben Klick-Callback wie der Schaltkasten - Messspitzen
  // lassen sich also genauso anlegen wie an den Reihenklemmen-Schrauben.
  SteckdosenView.render(document.getElementById('steckdosen'), schaltkastenSvg.getAttribute('width'), anlage, onSchraubeKlick, onKlappdeckelZu);

  // Alle Netz-IDs, die an einer Ader hängen - normalerweise nur ihre eigene,
  // bei einer physisch geteilten Schraube (siehe generate_anlage.js
  // baueLeitung()) zusätzlich die aus `ader.weitere` (z.B. RCD1.o1, das
  // gleichzeitig LS1 und LS2 speist).
  function alleNetzeVonAder(ader) {
    return [ader?.netz, ...(ader?.weitere ?? []).map((w) => w.netz)].filter(Boolean);
  }

  // Ader der aktuell angelegten Messspitze einer bestimmten Farbe (oder
  // null, wenn diese Farbe gerade an keiner Schraube hängt).
  function messspitzenAderNachFarbe(farbe) {
    for (const [kreis, f] of messspitzenFarbe) {
      if (f === farbe) return messspitzenAder.get(kreis);
    }
    return null;
  }

  // Knoten der Messspitze einer Farbe im PE-Graphen (PE-Konzept in
  // KONZEPT.md, sim-0cf): auf einer Schraube die Klemme des Bauteils
  // (`data-bauteil`), auf dem Kontakt einer Dose die Endstelle ihres
  // Stromkreises, sonst das Netz der Ader. null ohne Messspitze.
  function peMesspunktNachFarbe(farbe) {
    for (const [kreis, f] of messspitzenFarbe) {
      if (f !== farbe) continue;
      if (kreis.dataset.bauteil) return peKnoten('bauteil', kreis.dataset.bauteil);
      const endstelle = kreis.closest('[data-endstelle]')?.dataset.endstelle;
      const platz = endstelle && (anlage.steckdosen_platzierung ?? []).find((p) => `${p.row}-${p.col}` === endstelle);
      if (platz) return peKnoten('bauteil', `Endstelle_${platz.sk}`);
      return peKnoten('netz', messspitzenAder.get(kreis).netz);
    }
    return null;
  }

  // Kontaktwiderstand an der Dose, auf deren Kontakt die Messspitze dieser
  // Farbe sitzt (sim-8zd): `fehler_ohm` der Platzierung für die Funktion der
  // Ader (L1/L2/L3, N, PE). 0 auf Schrauben im Schaltkasten, ohne Fehler oder
  // ohne Messspitze. Die Netze der Dosen eines Stromkreises sind dieselben,
  // der Unterschied je Dose entsteht nur hier.
  function doseFehlerNachFarbe(farbe) {
    for (const [kreis, f] of messspitzenFarbe) {
      if (f !== farbe) continue;
      const endstelle = kreis.closest('[data-endstelle]')?.dataset.endstelle;
      const platz = endstelle && (anlage.steckdosen_platzierung ?? []).find((p) => `${p.row}-${p.col}` === endstelle);
      return platz?.fehler_ohm?.[messspitzenAder.get(kreis)?.funktion] ?? 0;
    }
    return 0;
  }

  // Widerstand des PE von einem Messpunkt bis zur Einspeisung (Sternpunkt),
  // null ohne Verbindung.
  function peWiderstandZurEinspeisung(knoten) {
    if (!graph?.PE?.einspeisung || !knoten) return null;
    return berechneErsatzwiderstand(graph.PE, knoten, peKnoten('netz', graph.PE.einspeisung));
  }

  // Sucht einen Pfad zwischen zwei Adern - probiert alle Kombinationen ihrer
  // Netz-IDs (inkl. `ader.weitere` bei geteilten Schrauben, siehe oben), da
  // an einer solchen Klemme irgendeine der dort hängenden Adern eine
  // Verbindung herstellen kann. Gibt den ersten gefundenen Pfad zurück, oder
  // null.
  function findePfadZwischenAdern(funktion, aderA, aderB) {
    for (const netzA of alleNetzeVonAder(aderA)) {
      for (const netzB of alleNetzeVonAder(aderB)) {
        const pfad = findePfad(graph, funktion, netzA, netzB);
        if (pfad) return pfad;
      }
    }
    return null;
  }

  // Wie findePfadZwischenAdern(), aber von der Einspeisung (graph.einspeisung)
  // zu einer Ader - für ZI/ZS gebraucht, wo Schwarz und Blau auf
  // UNTERSCHIEDLICHEN Funktionen sitzen (L vs. N) und deshalb kein
  // gemeinsamer Teilgraph existiert, in dem man direkt zwischen ihnen suchen
  // könnte (siehe berechneZiMesswert() unten). null, wenn kein
  // Einspeisungs-Netz für die Funktion bekannt ist oder kein Pfad existiert.
  function findePfadZurEinspeisung(funktion, ader) {
    const einspeisungsNetz = graph?.einspeisung?.[funktion];
    if (!einspeisungsNetz) return null;
    for (const netz of alleNetzeVonAder(ader)) {
      const pfad = findePfad(graph, funktion, einspeisungsNetz, netz);
      if (pfad) return pfad;
    }
    return null;
  }

  // RLOW-Messwert aus den aktuell angelegten Messspitzen: "schwarz" und
  // "blau" müssen beide gesetzt sein (siehe KONZEPT.md "Messmodus"), auf
  // Schrauben mit dem gleichen Netz-`funktion` (z.B. beide "L1") - nur dann
  // existiert überhaupt ein Teilgraph, der beide verbindet (siehe
  // "Pfadverfolgung und Fehlersimulation": L1/L2/L3/N sind je ein eigener
  // Baum, PE noch nicht angebunden). Gibt den Widerstand in Ω zurück (Summe
  // der Fehlertabellen-Einträge entlang des gefundenen Pfads, 0Ω wenn keine
  // Netze im Pfad einen Eintrag haben) oder null, wenn keine Messung möglich
  // ist (Platzhalter bleibt dann stehen).
  function berechneRlowMesswert() {
    if (!graph) return null;
    const schwarzAder = messspitzenAderNachFarbe('schwarz');
    const blauAder = messspitzenAderNachFarbe('blau');
    if (!schwarzAder || !blauAder) return null;

    // PE-N (PE-Konzept, sim-0cf): PE und N sind am Sternpunkt verbunden. Der
    // Wert ist der PE-Weg vom Messpunkt zur Einspeisung plus die Fehler des
    // N-Wegs zur Einspeisung, ohne Vorimpedanz (RLOW misst nicht durch das
    // Netz). Ist der N-Weg durch einen Schalter getrennt oder hat der PE
    // keine Verbindung, bleibt der Platzhalter stehen.
    const peFarbe = schwarzAder.funktion === 'PE' ? 'schwarz' : (blauAder.funktion === 'PE' ? 'blau' : null);
    const nAder = schwarzAder.funktion === 'N' ? schwarzAder : (blauAder.funktion === 'N' ? blauAder : null);
    if (peFarbe && nAder) {
      const pfadN = findePfadZurEinspeisung('N', nAder);
      const rPe = peWiderstandZurEinspeisung(peMesspunktNachFarbe(peFarbe));
      return pfadN && rPe !== null ? berechneWiderstand(graph, pfadN) + rPe + doseFehlerNachFarbe('schwarz') + doseFehlerNachFarbe('blau') : null;
    }

    if (schwarzAder.funktion !== blauAder.funktion) return null;

    // PE-PE: Ersatzwiderstand zwischen den beiden Messpunkten im PE-Graphen
    // (Kontaktfehler, Parallelwege über Hutschienen). null ohne Verbindung.
    if (schwarzAder.funktion === 'PE') {
      const r = berechneErsatzwiderstand(graph.PE, peMesspunktNachFarbe('schwarz'), peMesspunktNachFarbe('blau'));
      return r === null ? null : r + doseFehlerNachFarbe('schwarz') + doseFehlerNachFarbe('blau');
    }

    const pfad = findePfadZwischenAdern(schwarzAder.funktion, schwarzAder, blauAder);
    return pfad ? berechneWiderstand(graph, pfad) + doseFehlerNachFarbe('schwarz') + doseFehlerNachFarbe('blau') : null;
  }

  // RISO misst zwischen L (L1/L2/L3) und N/L (N oder eine ANDERE Phase) -
  // anders als RLOW dürfen die Funktionen hier unterschiedlich sein, das ist
  // ja gerade der Zweck der Isolationsmessung. Welche der beiden Messspitzen
  // (Schwarz/Blau) auf L bzw. N/L sitzt, ist elektrisch egal - wie am echten
  // Gerät ist eine Widerstandsmessung symmetrisch, die Rollen dürfen also
  // vertauscht sein. RISO_L_FUNKTIONEN wird auch vom Test-Klick unten
  // gebraucht.
  const RISO_L_FUNKTIONEN = ['L1', 'L2', 'L3'];

  // Bestimmt den Messtyp für ein beliebiges Adernpaar, unabhängig davon,
  // welche Farbe welche Rolle hat: 'LN' (eine Ader auf L1/L2/L3, die andere
  // auf N ODER PE - siehe risoEffektiveAder() unten), 'LL' (beide auf
  // L1/L2/L3, aber unterschiedliche Phasen), sonst `null` (z.B. beide auf
  // derselben Phase, oder keine der beiden auf L).
  function risoPaarTyp(aderA, aderB) {
    const istL = (ader) => RISO_L_FUNKTIONEN.includes(ader.funktion);
    const istNOderPe = (ader) => ader.funktion === 'N' || ader.funktion === 'PE';
    if (istL(aderA) && istNOderPe(aderB)) return 'LN';
    if (istL(aderB) && istNOderPe(aderA)) return 'LN';
    if (istL(aderA) && istL(aderB) && aderA.funktion !== aderB.funktion) return 'LL';
    return null;
  }

  // Verwechslung N/PE ist im Prüfungsalltag realistisch (anders als ein
  // aufgetrennter PE-Leiter, der praktisch nie vorkommt) - eine an PE
  // angelegte Messspitze wird deshalb bewusst vereinfacht wie N am
  // Einspeisungspunkt behandelt: PE und N sind im TN-S/TN-C-S-Netz ohnehin
  // am Sternpunkt miteinander verbunden, und da PE hier nie aufgetrennt
  // wird, ist "irgendwo auf PE" elektrisch gleichbedeutend mit "direkt am
  // N-Einspeisungspunkt". Kein vollständiger PE-Graph nötig (der wäre wegen
  // der Hutschienen-Bond-Zyklen ein größeres eigenes Vorhaben, siehe
  // KONZEPT.md) - nur für RISO relevant, da nur dort PE überhaupt als
  // Messpunkt vorkommt.
  function risoEffektiveAder(ader) {
    if (ader.funktion !== 'PE' || !graph?.einspeisung?.N) return ader;
    return { funktion: 'N', netz: graph.einspeisung.N };
  }

  // Live-Spannungsprüfung zwischen den beiden RISO-Messpunkten (schwarz/blau)
  // - läuft bei JEDER Messspitzen-Änderung, nicht erst nach TEST (echtes
  // Gerät zeigt anliegende Spannung als Sicherheitsfunktion sofort an). Prüft
  // über istSpannungFuehrend(), ob beide Punkte noch mit der Einspeisung
  // verbunden sind (nicht nur der Hauptschalter - JEDER offene Schalter im
  // jeweiligen Pfad macht den Punkt "tot", z.B. ein offenes RCD auch bei
  // geschlossenem Hauptschalter). 230V bei L-N, 400V bei zwei verschiedenen
  // Phasen, sonst 0V (auch wenn die Messspitzen fehlen oder nicht zueinander
  // passen - RISO zeigt hier IMMER einen Wert, nie einen Platzhalter).
  // Spannung zwischen zwei beliebigen Adern, unabhängig von Farbe/Rolle -
  // 230V bei L-N(-oder-PE, siehe risoEffektiveAder()), 400V bei zwei
  // verschiedenen L-Phasen, sonst 0V (ungültige Kombination, fehlende Ader,
  // oder nicht mehr mit der Einspeisung verbunden). Gemeinsam genutzt von
  // RISO (immer Schwarz/Blau) und V~ (alle drei Sondenpaare, siehe unten).
  function berechneSpannungZwischenAdern(aderARoh, aderBRoh) {
    if (!graph || !aderARoh || !aderBRoh) return 0;
    const typ = risoPaarTyp(aderARoh, aderBRoh);
    if (!typ) return 0;
    // Hutschiene ohne PE-Anschluss (sim-kfb): kein Rückweg, also 0 V.
    const ohnePe = (ader) => ader.hutschiene && peWiderstandZurEinspeisung(peKnoten('bauteil', ader.hutschiene)) === null;
    if (ohnePe(aderARoh) || ohnePe(aderBRoh)) return 0;

    const aderA = risoEffektiveAder(aderARoh);
    const aderB = risoEffektiveAder(aderBRoh);
    const aLebt = istSpannungFuehrend(graph, aderA.funktion, aderA.netz);
    const bLebt = istSpannungFuehrend(graph, aderB.funktion, aderB.netz);
    return aLebt && bLebt ? (typ === 'LN' ? 230 : 400) : 0;
  }

  // Phasenfolge-Anzeige, Teil von V~ (siehe KONZEPT.md "V~" - kein eigener
  // Drehknopf-Punkt, reine Erweiterung des bestehenden V~-Displays, User-
  // Vorgabe). Nur sichtbar, wenn Schwarz/Blau/Grün auf DREI VERSCHIEDENEN
  // Phasen (L1/L2/L3) liegen UND alle drei noch mit der Einspeisung
  // verbunden sind (Spannung liegt an) - liegen zwei Sonden auf derselben
  // Phase, gibt es keine sinnvolle Drehfeldrichtung, daher `null` (keine
  // Anzeige). "1.2.3." bei den drei zyklischen Rotationen von L1->L2->L3
  // (Schwarz->Blau->Grün folgt der "aufsteigenden" Reihenfolge), "3.2.1."
  // bei den restlichen drei (umgekehrten) Zuordnungen - algorithmisch reicht
  // der Abstand von Schwarz zu Blau (mod 3): +1 = vorwärts, +2 = rückwärts.
  const PHASENFOLGE_PHASEN = ['L1', 'L2', 'L3'];

  function berechnePhasenfolge() {
    const schwarzAder = messspitzenAderNachFarbe('schwarz');
    const blauAder = messspitzenAderNachFarbe('blau');
    const gruenAder = messspitzenAderNachFarbe('grün');
    if (!graph || !schwarzAder || !blauAder || !gruenAder) return null;

    const adern = [schwarzAder, blauAder, gruenAder];
    if (!adern.every((ader) => PHASENFOLGE_PHASEN.includes(ader.funktion))) return null;
    if (new Set(adern.map((ader) => ader.funktion)).size !== 3) return null;
    if (!adern.every((ader) => istSpannungFuehrend(graph, ader.funktion, ader.netz))) return null;

    const index = (ader) => PHASENFOLGE_PHASEN.indexOf(ader.funktion);
    const vorwaerts = (index(blauAder) - index(schwarzAder) + 3) % 3 === 1;
    return vorwaerts ? '1.2.3.' : '3.2.1.';
  }

  function berechneRisoSpannung() {
    return berechneSpannungZwischenAdern(messspitzenAderNachFarbe('schwarz'), messspitzenAderNachFarbe('blau'));
  }

  // RISO-Messwert, ausgelöst über die TEST-Taste (siehe renderMessgeraet()
  // unten) - anders als RLOW nicht kontinuierlich. `null` = noch kein
  // gültiger TEST-Klick (Platzhalter bleibt stehen), `Infinity` = kein Pfad
  // gefunden ("gesund", zeigt `>999MΩ`), sonst der über die Fehlertabelle
  // summierte Widerstand wie bei RLOW.
  let risoMesswert = null;
  // Ampel (Leuchtstreifen links/rechts im Display, siehe messgeraet.js) -
  // zeigt das Ergebnis des letzten TEST-Klicks: `null` = aus/grau (noch kein
  // TEST-Klick seit dem letzten Reset), `'rot'` = Spannung lag an ODER
  // Messwert unter dem Grenzwert, `'gruen'` = Messwert über dem Grenzwert
  // (inkl. Gleichstand) oder `>999MΩ`. Lebt wie risoMesswert nur für den
  // aktuellen Messvorgang - siehe die risoAmpel-Resets unten.
  let risoAmpel = null;

  function risoTestKlick() {
    if (messgeraetZustand.funktion !== 'RISO' || !graph) return;
    const schwarzAder = messspitzenAderNachFarbe('schwarz');
    const blauAder = messspitzenAderNachFarbe('blau');
    const gruenAder = messspitzenAderNachFarbe('grün');
    // Alle drei Messspitzen müssen an der richtigen Funktion sitzen (siehe
    // KONZEPT.md "Messmodus") - PE fließt zwar (noch) nicht in die
    // Berechnung ein, muss aber trotzdem angelegt sein. Schwarz/Blau dürfen
    // vertauscht sein (risoPaarTyp() prüft symmetrisch), Grün muss immer PE
    // sein.
    if (!schwarzAder || !blauAder || !gruenAder) return;
    // Schwarz/Blau auf derselben Funktion (z.B. beide L1) ist keine
    // Isolationsmessung, sondern schlicht eine Durchgangsprüfung auf einer
    // Phase - dieselbe Pfadsuche wie bei RLOW (Fehlertabelle-Summe, oder
    // `Infinity`/`>999MΩ` bei offenem Schalter dazwischen), unabhängig von
    // risoPaarTyp()/der L-N/L-L-Spannungslogik. PE-PE bewusst ausgenommen
    // (Grün deckt PE schon separat ab, PE selbst ist nicht im Graphen).
    const gleicheFunktion = schwarzAder.funktion === blauAder.funktion && schwarzAder.funktion !== 'PE';
    // N-PE (PE-Konzept, sim-0cf): eigenes Messpaar, nicht in risoPaarTyp(),
    // weil das auch V~ steuert und V~ unverändert bleibt.
    const nPe = [schwarzAder.funktion, blauAder.funktion].sort().join() === 'N,PE';
    if (!gleicheFunktion && !nPe && !risoPaarTyp(schwarzAder, blauAder)) return;
    if (gruenAder.funktion !== 'PE') return;
    // Sicherheits-Verhalten wie beim echten Gerät: solange Spannung anliegt,
    // springt R auf den Platzhalter zurück, statt einen alten Messwert stehen
    // zu lassen. Bei gleicher Funktion liegt zwischen Schwarz/Blau ohnehin
    // nie eine Spannung an (0V, siehe risoPaarTyp()), dieser Zweig greift
    // dort also nie. Ampel: Spannung anliegend = "durchgefallen" (rot).
    if (berechneRisoSpannung() > 0) {
      risoMesswert = null;
      risoAmpel = 'rot';
      renderMessgeraet();
      return;
    }

    // N-PE: Solange der gemessene N leitend mit dem Sternpunkt verbunden ist,
    // misst das Gerät den Kurzschluss über die N-PE-Verbindung an der
    // Einspeisung (N-Weg + PE-Weg). Ist der N getrennt (gelöste N-Klemme,
    // geöffneter N-Pol), ist der Messkreis isoliert: >999 MΩ.
    if (nPe) {
      const nAder = schwarzAder.funktion === 'N' ? schwarzAder : blauAder;
      const pfadN = findePfadZurEinspeisung('N', nAder);
      const rPe = peWiderstandZurEinspeisung(peMesspunktNachFarbe(nAder === schwarzAder ? 'blau' : 'schwarz'));
      risoMesswert = pfadN && rPe !== null ? berechneWiderstand(graph, pfadN) + rPe : Infinity;
      risoAmpel = risoMesswert === Infinity || risoMesswert >= risoGrenzwertMOhm * 1_000_000 ? 'gruen' : 'rot';
      renderMessgeraet();
      return;
    }

    // L-PE: der PE-Messpunkt wirkt wie N am Sternpunkt, aber nur, wenn er
    // laut PE-Graph mit der Einspeisung verbunden ist (sonst isoliert).
    const peOhneVerbindung = (ader, farbe) => ader.funktion === 'PE' && peWiderstandZurEinspeisung(peMesspunktNachFarbe(farbe)) === null;
    if (peOhneVerbindung(schwarzAder, 'schwarz') || peOhneVerbindung(blauAder, 'blau')) {
      risoMesswert = Infinity;
      risoAmpel = 'gruen';
      renderMessgeraet();
      return;
    }
    const schwarzEffektiv = risoEffektiveAder(schwarzAder);
    const blauEffektiv = risoEffektiveAder(blauAder);
    const pfad = findePfadZwischenAdern(schwarzEffektiv.funktion, schwarzEffektiv, blauEffektiv);
    // berechneWiderstand() summiert die Fehlertabelle - die ist immer in Ω
    // angegeben (wie bei RLOW), nie in MΩ. `risoMesswert` ist deshalb IMMER
    // ein Ω-Wert, wenn endlich; nur der Infinity-Sentinel wird als „>999MΩ"
    // dargestellt (siehe baueAnzeigeZustand() unten). Bei einer ECHTEN
    // Isolationsmessung (unterschiedliche Funktionen) gibt es nie einen
    // Pfad zwischen Schwarz und Blau (kein Kanten zwischen L- und
    // N-Teilgraph, siehe berechneRisoElektronikWiderstand() oben) - statt
    // blind auf Infinity zu gehen, wird dort zuerst geprüft, ob ein AFDD/RCD
    // Typ B einen künstlich schlechten Wert liefert.
    if (pfad) {
      risoMesswert = berechneWiderstand(graph, pfad);
    } else if (!gleicheFunktion) {
      risoMesswert = berechneRisoElektronikWiderstand(schwarzEffektiv, blauEffektiv) ?? Infinity;
    } else {
      risoMesswert = Infinity;
    }
    // Ampel: Grenzwert ist in MΩ eingestellt, risoMesswert aber in Ω - für
    // den Vergleich deshalb den Grenzwert in Ω umrechnen (*1_000_000), statt
    // den Messwert zu dividieren (Rundungsfehler bei sehr kleinen Werten).
    // >999MΩ (kein Pfad) liegt immer über jedem endlichen Grenzwert -> grün.
    // Sonst grün ab (einschließlich) Grenzwert, sonst rot. Das gilt bewusst
    // einheitlich für jeden Pfad-Fund (auch den "gleiche Funktion"-Fall) -
    // ein niedriger Ω-Wert liegt bei jedem realistischen Grenzwert (MΩ-
    // Bereich) praktisch immer darunter und zeigt deshalb Rot.
    risoAmpel = risoMesswert === Infinity || risoMesswert >= risoGrenzwertMOhm * 1_000_000 ? 'gruen' : 'rot';
    renderMessgeraet();
  }

  // Live-Spannungsanzeige für ZI (wie berechneRisoSpannung(), aber
  // umgekehrter Zweck: bei RISO warnt sie "hier liegt noch Spannung an, TEST
  // wirkt nicht" - bei ZI zeigt sie "der Stromkreis ist bereit, TEST wird
  // einen Messwert liefern", da ZI ja gerade ein spannungsführendes Netz
  // voraussetzt. Immer 230V oder 0V (nie eine der RISO-typischen 400V, ZI
  // misst immer L gegen N), unabhängig von TEST.
  function berechneZiSpannung() {
    const schwarzAder = messspitzenAderNachFarbe('schwarz');
    const blauAder = messspitzenAderNachFarbe('blau');
    if (!graph || !schwarzAder || !blauAder) return 0;
    if (!RISO_L_FUNKTIONEN.includes(schwarzAder.funktion) || blauAder.funktion !== 'N') return 0;
    const schwarzLebt = istSpannungFuehrend(graph, schwarzAder.funktion, schwarzAder.netz);
    const blauLebt = istSpannungFuehrend(graph, blauAder.funktion, blauAder.netz);
    return schwarzLebt && blauLebt ? 230 : 0;
  }

  // Basisimpedanz der Trafostation/Einspeisung (Vorimpedanz Zv, siehe
  // KONZEPT.md "Konfigurierbare Parameter" - `vorimpedanz`), die bei jeder
  // ZI/ZS-Berechnung und bei der Zref-Messung (CAL) automatisch mit
  // einfließt (reale Schleifenimpedanz ist nie 0, auch ohne jeden
  // Fehler-Widerstand auf dem Pfad). Aus `anlage.json` (`vorimpedanz_ohm`),
  // ohne Eintrag 0,14 Ω (sim-liq).
  const ZI_VORIMPEDANZ = anlage.vorimpedanz_ohm ?? 0.14;

  // ZI-Messwert, ausgelöst über die TEST-Taste - wie bei RISO nicht
  // kontinuierlich. `null` = noch kein gültiger TEST-Klick (Platzhalter
  // bleibt stehen), sonst der berechnete Z-Wert in Ω.
  let ziMesswert = null;
  // Z-Wert der ΔU-Ansicht (sim-lgf): eigener TEST-gebundener Messwert, damit
  // ein in der Zl-Ansicht gemessenes Z nicht ohne eigenes TEST als
  // Spannungsfall erscheint. Reset an denselben Stellen wie ziMesswert.
  let ziDeltaUZ = null;

  function ziTestKlick() {
    if (messgeraetZustand.funktion !== 'ZI' || !graph) return;
    const schwarzAder = messspitzenAderNachFarbe('schwarz');
    const blauAder = messspitzenAderNachFarbe('blau');
    // Schwarz muss auf L1/L2/L3 sitzen, Blau auf N - anders als bei RISO
    // keine vertauschbaren Rollen (Grün/PE spielt bei ZI keine Rolle, siehe
    // messpunkte in messgeraet.js: pe:'leer').
    if (!schwarzAder || !blauAder) return;
    if (!RISO_L_FUNKTIONEN.includes(schwarzAder.funktion)) return;
    if (blauAder.funktion !== 'N') return;

    // Beide Teilpfade (L-Sonde -> L-Einspeisung, N-Sonde -> N-Einspeisung)
    // müssen geschlossen sein, BEVOR die TEST-Taste überhaupt einen Effekt
    // hat - fehlt einer, bleibt der Platzhalter stehen (explizite
    // User-Vorgabe, kein "kein Pfad"-Sentinel wie >999MΩ bei RISO, da ZI ein
    // stromdurchflossenes Netz voraussetzt statt ein spannungsfreies).
    const pfadL = findePfadZurEinspeisung(schwarzAder.funktion, schwarzAder);
    const pfadN = findePfadZurEinspeisung('N', blauAder);
    if (!pfadL || !pfadN) return;

    const z = berechneWiderstand(graph, pfadL) + berechneWiderstand(graph, pfadN) + ZI_VORIMPEDANZ
      + doseFehlerNachFarbe('schwarz') + doseFehlerNachFarbe('blau');
    // In der ΔU-Ansicht misst TEST den Spannungsfall an der Messstelle
    // (sim-lgf), sonst die Schleifenimpedanz Zl.
    if (titelZeigtLabel) ziDeltaUZ = z;
    else ziMesswert = z;
    renderMessgeraet();
  }

  // CAL-Taste in der ΔU-Ansicht von ZI (sim-liq): misst die
  // Referenzimpedanz Zref an den Messspitzen (Referenzstelle nach dem
  // Hauptschalter, Schwarz L, Blau N) genauso wie ziTestKlick() und
  // speichert sie für die Spannungsfall-Messung. In anderen Modi/Ansichten
  // ohne Wirkung.
  function calKlick() {
    if (messgeraetZustand.funktion !== 'ZI' || !titelZeigtLabel || !graph) return;
    const schwarzAder = messspitzenAderNachFarbe('schwarz');
    const blauAder = messspitzenAderNachFarbe('blau');
    if (!schwarzAder || !blauAder) return;
    if (!RISO_L_FUNKTIONEN.includes(schwarzAder.funktion)) return;
    if (blauAder.funktion !== 'N') return;
    const pfadL = findePfadZurEinspeisung(schwarzAder.funktion, schwarzAder);
    const pfadN = findePfadZurEinspeisung('N', blauAder);
    if (!pfadL || !pfadN) return;
    ziZref = berechneWiderstand(graph, pfadL) + berechneWiderstand(graph, pfadN) + ZI_VORIMPEDANZ
      + doseFehlerNachFarbe('schwarz') + doseFehlerNachFarbe('blau');
    renderMessgeraet();
  }

  // Live-Spannungsanzeige für ZS - wie berechneZiSpannung(), aber prüft nur
  // den EINEN Teilpfad, den auch zsTestKlick() unten prüft (L-Sonde ->
  // L-Einspeisung, PE bewusst ignoriert) - zeigt also exakt an, ob ein
  // TEST-Klick gerade einen Messwert liefern würde. Alle drei Sonden müssen
  // trotzdem korrekt platziert sein (wie bei zsTestKlick()), auch wenn nur
  // Schwarz tatsächlich geprüft wird.
  function berechneZsSpannung() {
    const schwarzAder = messspitzenAderNachFarbe('schwarz');
    const gruenAder = messspitzenAderNachFarbe('grün');
    const blauAder = messspitzenAderNachFarbe('blau');
    if (!graph || !schwarzAder || !gruenAder || !blauAder) return 0;
    if (!RISO_L_FUNKTIONEN.includes(schwarzAder.funktion)) return 0;
    if (gruenAder.funktion !== 'PE' || blauAder.funktion !== 'N') return 0;
    return istSpannungFuehrend(graph, schwarzAder.funktion, schwarzAder.netz) ? 230 : 0;
  }

  // Live-Spannungsanzeige für FI/RCD - dieselbe Platzierungsvorgabe wie bei
  // ZS (Schwarz auf L1/L2/L3, Grün auf PE, Blau auf N), aber ANDERS als
  // berechneZsSpannung() (die bewusst nur den L-Pfad prüft, siehe dort) an
  // berechneZiSpannung() angelehnt: ein FI/RCD-Prüfgerät speist sich selbst
  // aus L UND N und injiziert darüber den Fehlerstrom - beide Pfade zur
  // Einspeisung müssen also stehen, bevor überhaupt ein Test möglich ist.
  // ZS dagegen misst die L-PE-Schleife SELBST, die darf als Vorbedingung
  // nicht schon intakt sein müssen - dieser Unterschied gilt für FI/RCD
  // nicht (User-gemeldeter Bug, testcase_06: N-Eingangsschraube eines RCD
  // gelöst, Anzeige blieb trotzdem bei 230V stehen, weil nur Schwarz
  // geprüft wurde). Eigene Funktion statt Wiederverwendung, da sie
  // konzeptionell zu FI/RCD gehört und dort eigenständig weiterentwickelt
  // werden dürfte (z.B. sobald die eigentliche Auslösewert-Berechnung
  // dazukommt).
  function berechneFircdSpannung() {
    const schwarzAder = messspitzenAderNachFarbe('schwarz');
    const gruenAder = messspitzenAderNachFarbe('grün');
    const blauAder = messspitzenAderNachFarbe('blau');
    if (!graph || !schwarzAder || !gruenAder || !blauAder) return 0;
    if (!RISO_L_FUNKTIONEN.includes(schwarzAder.funktion)) return 0;
    if (gruenAder.funktion !== 'PE' || blauAder.funktion !== 'N') return 0;
    const schwarzLebt = istSpannungFuehrend(graph, schwarzAder.funktion, schwarzAder.netz);
    const blauLebt = istSpannungFuehrend(graph, blauAder.funktion, blauAder.netz);
    return schwarzLebt && blauLebt ? 230 : 0;
  }

  // Alle RCD-Bauteile der Anlage (über alle Hutschienen/Gruppen hinweg) -
  // gebraucht, um einen `kante.bauteil`-Namen aus dem Graphen einem echten
  // RCD-Objekt (mit tA/iA/uB) zuzuordnen. Wird bei jedem TEST-Klick frisch
  // eingesammelt statt gecacht - die Anlage ist klein, kein Performance-Thema.
  // Ein RCBO (sim-8as) zählt mit: sein RCD-Teil (`ls.rcbo`) unter dem Namen
  // des LS, mit dessen Nennstrom und Leitungen. RCD-Test, Prüftaste und
  // Riso-Elektronik behandeln ihn damit wie einen RCD.
  function alleRcds() {
    const ergebnis = [];
    for (const hutschiene of anlage.hutschienen ?? []) {
      for (const gruppe of hutschiene.gruppen ?? []) {
        if (gruppe.rcd) ergebnis.push(gruppe.rcd);
        for (const { ls } of gruppe.stromkreise ?? []) {
          if (ls.rcbo) {
            ergebnis.push({ ...ls.rcbo, name: ls.name, polig: ls.polig, nennstrom_a: ls.in, eingang: ls.eingang, ausgang: ls.ausgang });
          }
        }
      }
    }
    return ergebnis;
  }

  // Alle "LS mit AFDD"-Kombigeräte der Anlage (siehe KONZEPT.md "AFDD"),
  // analog zu alleRcds() - gebraucht für die RISO-Elektronik-Erkennung
  // unten (ein AFDD/RCD Typ B liefert bei einer echten Isolationsmessung
  // einen künstlich schlechten statt einen unendlichen Wert, siehe
  // berechneRisoElektronikWiderstand()).
  function alleAfddLs() {
    const ergebnis = [];
    for (const hutschiene of anlage.hutschienen ?? []) {
      for (const gruppe of hutschiene.gruppen ?? []) {
        for (const sk of gruppe.stromkreise ?? []) {
          if (sk.ls.afdd) ergebnis.push(sk.ls);
        }
      }
    }
    return ergebnis;
  }

  // Kante zwischen zwei (im Pfad benachbarten) Netz-IDs - findePfad() liefert
  // nur die Knotenfolge, nicht die dazwischenliegenden Kanten, die brauchen
  // wir hier aber, um pro Kantenschritt das jeweilige Bauteil zu kennen.
  function kanteZwischenNetzen(funktion, netzA, netzB) {
    return graph[funktion]?.kanten.find((k) =>
      (k.von === netzA && k.nach === netzB) || (k.von === netzB && k.nach === netzA)
    );
  }

  // Sucht das ERSTE RCD auf dem Weg von einer Ader zur Einspeisung - "erste"
  // aus Sicht der Messspitze, also das nächstgelegene (User-Vorgabe). Der
  // Pfad von findePfadZurEinspeisung() ist [Einspeisungsnetz, ...,
  // Adernnetz] - für "von der Sonde aus gesehen" wird er deshalb umgedreht,
  // bevor die Kanten Schritt für Schritt auf ein RCD-Bauteil geprüft werden.
  function findeErstesRcdAufPfad(funktion, ader) {
    const pfad = findePfadZurEinspeisung(funktion, ader);
    if (!pfad) return null;
    const vonDerSondeAus = [...pfad].reverse();
    const rcds = alleRcds();
    for (let i = 0; i < vonDerSondeAus.length - 1; i++) {
      const kante = kanteZwischenNetzen(funktion, vonDerSondeAus[i], vonDerSondeAus[i + 1]);
      const rcd = kante && rcds.find((r) => r.name === kante.bauteil);
      if (rcd) return rcd;
    }
    return null;
  }

  // Sucht ALLE Bauteile, deren Name in `bauteilNamen` enthalten ist, die
  // strukturell mit einer Ader verbunden sind - gebraucht von
  // berechneRisoElektronikWiderstand() unten, da ein AFDD/RCD Typ B
  // irgendwo in der Verkabelung der Sonde hängen darf, nicht nur direkt an
  // der Messspitze (User-Vorgabe). Bewusst KEINE Suche "bis zur
  // Einspeisung" (anders als findeErstesRcdAufPfad() oben, das für FI/RCD
  // gebraucht wird) - ob ein Gerät mit der Sonde verbunden ist, hängt NICHT
  // davon ab, ob die Sonde noch bis zur Einspeisung durchgängig ist
  // (**behobener Bug, User-Repro**: Hauptschalter-Schrauben L1+L2 gelöst,
  // Sonden an RCD2s eigenem Ausgang - RCD2 blieb elektrisch trotzdem mit
  // den Sonden verbunden, eine frühere Version fand es aber nicht mehr,
  // weil sie fälschlich einen Pfad BIS ZUR EINSPEISUNG verlangte). Nutzt
  // deshalb `findeErreichbareKanten()` (`model/pfad.js`) - sammelt die
  // GESAMTE von der Sonde aus erreichbare Zusammenhangskomponente,
  // ignoriert Schalterzustände, respektiert aber `geloesteKanten` (eine
  // per Schraubendreher gelöste Schraube ist kein Schalter, sondern eine
  // echte physische Trennung - User-Frage: "ist eine gelöste Schraube wie
  // ein umgelegter Schalter?" - nein, siehe findeErreichbareKanten()).
  function findeBauteileAufPfad(funktion, ader, bauteilNamen) {
    const gefunden = new Set();
    for (const netz of alleNetzeVonAder(ader)) {
      for (const kante of findeErreichbareKanten(graph, funktion, netz, geloesteKanten)) {
        if (bauteilNamen.has(kante.bauteil)) gefunden.add(kante.bauteil);
      }
    }
    return gefunden;
  }

  // Feste Werte für die Elektronik-Leckage von AFDD/RCD-Typ-B-Geräten bei
  // RISO (siehe KONZEPT.md "Konfigurierbare Parameter") - analog zu
  // ZI_VORIMPEDANZ ein fester Konstantenwert, kein Netzplan-/bauteile.md-
  // Feld, da es sich um eine generelle physikalische Eigenschaft des
  // Gerätetyps handelt, nicht um eine pro-Bauteil einstellbare Größe.
  const RISO_AFDD_WIDERSTAND_MOHM = 101;
  const RISO_RCD_TYP_B_WIDERSTAND_MOHM = 13;

  // User-Vorgabe: ein AFDD oder ein RCD Typ B, das TATSÄCHLICH zwischen den
  // beiden gemessenen Adern hängt (ein Pol am Schwarz-Bein, der andere Pol
  // am Blau-Bein - irgendwo auf dem jeweiligen Pfad zur Einspeisung, nicht
  // zwingend direkt an der Messspitze), liefert bei RISO einen künstlich
  // schlechten Widerstand statt `>999MΩ` - reale Elektronik dieser Geräte
  // "leckt" zwischen L und N, auch ohne echten Isolationsfehler. Da es im
  // Verbindungsgraphen KEINE Kante zwischen L- und N-Teilgraph gibt (siehe
  // KONZEPT.md "Pfadverfolgung"), wird nicht nach einem Pfad ZWISCHEN den
  // Adern gesucht (den gibt es nicht), sondern unabhängig auf jedem Bein
  // (Schwarz→Einspeisung, Blau→Einspeisung) nach passenden Bauteilen
  // gesucht - nur Bauteile, die auf BEIDEN Beinen auftauchen (Schnittmenge
  // über den Bauteilnamen, nicht nur den Typ - zwei getrennte AFDD-Geräte,
  // je eines pro Bein, zählen NICHT, siehe KONZEPT.md), sitzen tatsächlich
  // mit je einem Pol auf jedem Bein. Liefert `null`, wenn kein passendes
  // Bauteil gefunden wurde (normales `>999MΩ` bleibt dann bestehen).
  //
  // Kombinationsregel (User-Vorgabe, 2026-07-27): hängen MEHRERE Geräte
  // gleichzeitig in der Schnittmenge, liegen ihre Leckage-Widerstände
  // elektrisch PARALLEL zwischen L und N - Parallelwiderstands-Formel
  // (Leitwerte addieren): R = 1 / (1/R₁ + 1/R₂ + ... + 1/Rₙ), gerundet auf
  // ganze MΩ. Bei genau einem Gerät entspricht das exakt dessen eigenem
  // Wert.
  function berechneRisoElektronikWiderstand(schwarzEffektiv, blauEffektiv) {
    const rcdTypBNamen = new Set(alleRcds().filter((r) => r.typ === 'B' || r.typ === 'B+').map((r) => r.name));
    const afddNamen = new Set(alleAfddLs().map((ls) => ls.name));
    const kandidaten = new Set([...rcdTypBNamen, ...afddNamen]);
    if (kandidaten.size === 0) return null;

    const schwarzBauteile = findeBauteileAufPfad(schwarzEffektiv.funktion, schwarzEffektiv, kandidaten);
    const blauBauteile = findeBauteileAufPfad(blauEffektiv.funktion, blauEffektiv, kandidaten);
    const schnittmenge = [...schwarzBauteile].filter((name) => blauBauteile.has(name));
    if (schnittmenge.length === 0) return null;

    // Wert je Gerät aus anlage.json (riso_elektronik_mohm, sim-qha), sonst
    // der Standard für RCD Typ B bzw. AFDD.
    const geraet = (name) => alleRcds().find((r) => r.name === name) ?? alleAfddLs().find((ls) => ls.name === name);
    const eigenerWertMOhm = (name) => geraet(name)?.riso_elektronik_mohm
      ?? (rcdTypBNamen.has(name) ? RISO_RCD_TYP_B_WIDERSTAND_MOHM : RISO_AFDD_WIDERSTAND_MOHM);
    const leitwertSummeProMOhm = schnittmenge.reduce((summe, name) => summe + 1 / eigenerWertMOhm(name), 0);
    // Ungerundet in Ω: die Ampel vergleicht den genauen Wert mit dem
    // Grenzwert, gerundet wird erst in der Anzeige (Review Codex zu sim-qha).
    return 1_000_000 / leitwertSummeProMOhm;
  }

  // FI/RCD-Messwert, ausgelöst über die TEST-Taste - wie ZS nicht
  // kontinuierlich. `null` = noch kein gültiger TEST-Klick ODER kein RCD
  // gefunden (Platzhalter bleiben stehen), sonst `{iA, tA, uB}` des
  // gefundenen RCD-Bauteils, bei Einstellung B/B+ an einem RCD Typ B/B+ mit
  // den Gleichstromwerten.
  let fircdMesswert = null;
  // Ampel: `null` = noch kein TEST-Klick seit dem letzten Reset, `'gruen'` =
  // RCD gefunden, `'rot'` = kein RCD auf dem Pfad zur Einspeisung gefunden
  // (User-Vorgabe: das ist ein eigener Fehlerfall, anders als "keine
  // Spannung" unten, der die Ampel unangetastet lässt).
  let fircdAmpel = null;

  function fircdTestKlick() {
    if (messgeraetZustand.funktion !== 'FI/RCD' || !graph) return;
    const schwarzAder = messspitzenAderNachFarbe('schwarz');
    const gruenAder = messspitzenAderNachFarbe('grün');
    const blauAder = messspitzenAderNachFarbe('blau');
    // Dieselbe Platzierungsvorgabe wie bei ZS: Schwarz auf L1/L2/L3, Grün
    // auf PE, Blau auf N.
    if (!schwarzAder || !gruenAder || !blauAder) return;
    if (!RISO_L_FUNKTIONEN.includes(schwarzAder.funktion)) return;
    if (gruenAder.funktion !== 'PE' || blauAder.funktion !== 'N') return;
    // Pfeil-Kasten durchgestrichen (keine Spannung/kein Pfad zur
    // Einspeisung) -> TEST bleibt komplett wirkungslos, keine Ampel-Änderung
    // (explizite User-Vorgabe, anders als der "kein RCD gefunden"-Fall unten).
    if (berechneFircdSpannung() === 0) return;

    const rcd = findeErstesRcdAufPfad(schwarzAder.funktion, schwarzAder);
    if (rcd) {
      // Die Einstellung am Messgerät bestimmt die Prüfstromform (sim-24l): B und
      // B+ prüfen mit glattem Gleichstrom, AC, A und F mit Wechsel- bzw.
      // pulsierendem Strom. Nur ein RCD Typ B/B+ hat eigene Gleichstromwerte;
      // jeder andere RCD zeigt in beiden Fällen dieselben Werte.
      const gleichstrom = ['B', 'B+'].includes(FIRCD_TYPEN[fircdTypIndex]) && rcd.iA_dc !== undefined;
      fircdMesswert = gleichstrom
        ? { iA: rcd.iA_dc, tA: rcd.tA_dc, uB: rcd.uB }
        : { iA: rcd.iA, tA: rcd.tA, uB: rcd.uB };
      fircdAmpel = 'gruen';
      // Erfolgreicher RCD-Test -> der gefundene RCD löst aus, sein Hebel
      // öffnet sich automatisch (Hebel UND Verbindungsgraph, über denselben
      // Callback-Pfad wie ein echter Mausklick, siehe zeichneSchalter() in
      // schaltkasten.js). Explizite User-Vorgabe.
      schalterHandles.get(rcd.name)?.setGeschlossen(false);
    } else {
      // Kein RCD gefunden - alle Felder bleiben/werden leer (Platzhalter),
      // aber die Ampel geht explizit auf Rot (User-Vorgabe).
      fircdMesswert = null;
      fircdAmpel = 'rot';
    }
    renderMessgeraet();
  }

  // ZS-Messwert, ausgelöst über die TEST-Taste - wie ZI nicht kontinuierlich.
  // `null` = noch kein gültiger TEST-Klick (Platzhalter bleibt stehen), sonst
  // der berechnete Z-Wert in Ω.
  let zsMesswert = null;

  function zsTestKlick() {
    if (messgeraetZustand.funktion !== 'ZS' || !graph) return;
    const schwarzAder = messspitzenAderNachFarbe('schwarz');
    const gruenAder = messspitzenAderNachFarbe('grün');
    const blauAder = messspitzenAderNachFarbe('blau');
    // Schwarz auf L1/L2/L3, Grün auf PE, Blau auf N - alle drei müssen
    // korrekt platziert sein, damit TEST überhaupt reagiert (explizite
    // User-Vorgabe), auch wenn N unten NICHT in die Berechnung einfließt.
    if (!schwarzAder || !gruenAder || !blauAder) return;
    if (!RISO_L_FUNKTIONEN.includes(schwarzAder.funktion)) return;
    if (gruenAder.funktion !== 'PE') return;
    if (blauAder.funktion !== 'N') return;

    // Schleife L-PE (PE-Konzept, sim-24c): Fehler auf dem L-Pfad von der
    // schwarzen Sonde zur Einspeisung, plus PE-Weg von der grünen Sonde bis
    // Einspeisung.PE (Ersatzwiderstand im PE-Graphen, Kontaktfehler), plus
    // einmal die Vorimpedanz. Ohne L-Pfad oder ohne PE-Verbindung kein Wert.
    const pfadL = findePfadZurEinspeisung(schwarzAder.funktion, schwarzAder);
    if (!pfadL) return;
    const rPe = peWiderstandZurEinspeisung(peMesspunktNachFarbe('grün'));
    if (rPe === null) return;

    zsMesswert = berechneWiderstand(graph, pfadL) + rPe + ZI_VORIMPEDANZ
      + doseFehlerNachFarbe('schwarz') + doseFehlerNachFarbe('grün');
    renderMessgeraet();
  }

  // Die endgültige horizontale Position/Breite von #messgeraet wird erst
  // weiter unten gesetzt (siehe "Layout: Handy/Messgerät/Schraubendreher"),
  // NICHT hier - sie hängt von der Breite des Handys ab, das erst nach dem
  // Messgerät gerendert wird (Messgerät steht nicht mehr zentriert unter dem
  // Schaltkasten, sondern rechts neben dem Handy, User-Vorgabe 2026-08-04).
  const messgeraetContainer = document.getElementById('messgeraet');

  // Drittes View-Objekt unter dem Messgerät, gleiche Breite wie der
  // Schaltkasten (siehe view/protokoll.js).
  const protokollContainer = document.getElementById('protokoll');
  ProtokollView.render(protokollContainer);

  // Gerät startet aus. TEST-Taste/Messpunkte-Anlegen folgen noch.
  let messgeraetZustand = MessgeraetView.zustandFuerFunktion('RLOW', false);
  // Menü-Navigation über die ◄►-Taste: wandert durch Zone 1 (Titel + die
  // Werte aus titelWerte), das ausgewählte Feld wird invers dargestellt.
  // Index 0 = Titel (Default), Index i+1 = titelWerte[i]. Lebt getrennt von
  // messgeraetZustand, da zustandFuerFunktion() bei jedem Drehknopf-/ON-OFF-
  // Klick einen frischen Zustand baut - die Auswahl soll dabei auf den
  // Default (Titel) zurückgesetzt werden.
  let zone1Auswahl = 0;
  // ▲/▼ bearbeiten das per ◄► ausgewählte Feld. Aktuell vier konkrete Fälle:
  // - Titel ausgewählt (zone1Auswahl 0), togglet je nach Funktion (titelZeigtLabel):
  //   - RLOW: zwischen Titel ("Durchgang") und Drehknopf-Label ("R LOW") -
  //     beide Zustände bleiben invers markiert.
  //   - ZI: zu einer eigenen "ΔU"-Ansicht (Spannungsfall) mit vorangestelltem
  //     Platzhalterwert, siehe baueAnzeigeZustand().
  // - Bei RLOW der kalibrierte Widerstand (zone1Auswahl 1): ±0,1Ω pro Klick,
  //   nach unten geklemmt bei 0 (zeigt dann "___Ω" statt "0,0Ω", weitere
  //   Klicks nach unten bleiben wirkungslos).
  // - Bei RISO die Prüfspannung (zone1Auswahl 1): wandert durch eine feste
  //   Werteliste (Normreihe nach VDE 0100-600/IEC 61557-2), an beiden Enden
  //   geklemmt (kein Wrap-around). Weitere Felder (z.B. bei ZI der LS-Typ)
  //   sind noch nicht angeschlossen.
  let titelZeigtLabel = false;
  let rlowKalibrierterWiderstand = 0.4;
  const RISO_MESSSPANNUNGEN = ['50V', '100V', '250V', '500V', '1000V'];
  let risoMessspannungIndex = RISO_MESSSPANNUNGEN.indexOf('500V');
  // Grenzwert (Mindest-Isolationswiderstand), rechtsbündig im Display (siehe
  // titelWertRechts) - per ▲/▼ in 10MΩ-Schritten einstellbar, siehe
  // aendereAusgewaehltesFeld().
  let risoGrenzwertMOhm = 50;
  // ZI: LS-Typ/Bemessungsstrom/Abschaltzeit einzeln per ◄► auswählbar, dann
  // per ▲/▼ durch die jeweilige Werteliste wandern (Bemessungsstrom siehe
  // docs/referenz/bauteilwerte.md). An beiden Enden geklemmt, wie bei RISO.
  // Gemeinsame Liste für ZI und ZS (siehe unten). L/U/NV/gG sind
  // Sicherungs- bzw. ältere DIN-Charakteristiken statt aktueller
  // LS-Charakteristiken (daher nicht in bauteilwerte.md, das nur echte
  // LS-Bauteilfelder listet) - als Referenzgerät für Zi/Zs-Messungen aber
  // ebenso zulässig, siehe auch LIM_FAKTOR_NACH_LS_TYP in view/messgeraet.js,
  // die alle vier bereits unterstützt.
  const ZI_LS_TYPEN = ['B', 'C', 'D', 'K', 'Z', 'L', 'U', 'NV', 'gG'];
  const ZI_BEMESSUNGSSTROEME = ['6A', '10A', '13A', '16A', '20A', '25A', '32A', '35A', '40A', '50A', '63A', '80A', '100A', '125A'];
  const ZI_ABSCHALTZEITEN = ['35ms', '70ms', '0,1s', '0,2s', '0,4s', '1s', '5s'];
  let ziLsTypIndex = ZI_LS_TYPEN.indexOf('B');
  let ziBemessungsstromIndex = ZI_BEMESSUNGSSTROEME.indexOf('16A');
  let ziAbschaltzeitIndex = ZI_ABSCHALTZEITEN.indexOf('0,4s');
  // ZI, ΔU-Ansicht: Spannungsfall in %, ±0,5 pro Klick, nach unten geklemmt
  // bei 0. LS-Typ/Bemessungsstrom/Abschaltzeit sind in der ΔU-Ansicht
  // dieselben Variablen wie in der normalen Zl-Ansicht (siehe oben) - eine
  // Änderung in der einen Ansicht gilt auch in der anderen.
  let ziSpannungsfallProzent = 4.0;
  // ZI, ΔU-Ansicht, Zone 2 (zwischen den Strichen): Referenzimpedanz Zref
  // in Ω, gemessen mit der CAL-Taste (calKlick()), `null` = noch nicht
  // gemessen (Anzeige "___"). Bleibt wie am echten Gerät gespeichert, bis
  // erneut CAL gedrückt wird - wird deshalb NICHT in
  // setzeBearbeitungenZurueck() zurückgesetzt.
  let ziZref = null;
  // ZS: gleicher Mechanismus wie bei ZI (Zl ↔ ΔU), aber eigene Variablen -
  // LS-Typ/Bemessungsstrom/Abschaltzeit von ZS und ZI sind unabhängig
  // voneinander (unterschiedliche Messungen, kein gemeinsamer LS
  // vorausgesetzt). "ZSrcd" ist die alternative Ansicht (statt "ΔU" bei ZI).
  let zsLsTypIndex = ZI_LS_TYPEN.indexOf('B');
  let zsBemessungsstromIndex = ZI_BEMESSUNGSSTROEME.indexOf('16A');
  let zsAbschaltzeitIndex = ZI_ABSCHALTZEITEN.indexOf('0,4s');
  // ZS, ZSrcd-Ansicht: "Std" togglet nur zwischen Std/Low, sonst nichts.
  const ZS_STD_LOW = ['Std', 'Low'];
  let zsStdLowIndex = ZS_STD_LOW.indexOf('Std');
  // FI/RCD: Fehlerstrom und Typ einzeln per ◄► auswählbar, dann per ▲/▼
  // durch die jeweilige Werteliste wandern (siehe docs/referenz/bauteilwerte.md
  // "RCD"). An beiden Enden geklemmt, wie bei RISO/ZI.
  const FIRCD_FEHLERSTROEME = ['10mA', '30mA', '100mA', '300mA', '500mA'];
  const FIRCD_TYPEN = ['AC', 'A', 'F', 'B', 'B+'];
  let fircdFehlerstromIndex = FIRCD_FEHLERSTROEME.indexOf('30mA');
  let fircdTypIndex = FIRCD_TYPEN.indexOf('AC');

  function klemmeIndex(index, richtung, maxIndex) {
    return Math.min(maxIndex, Math.max(0, index + richtung));
  }

  function baueAnzeigeZustand() {
    const zustand = { ...messgeraetZustand, zone1Auswahl };
    const funktion = messgeraetZustand.funktion;

    if (funktion === 'RLOW') {
      const wertText = rlowKalibrierterWiderstand === 0
        ? '___Ω'
        : `${rlowKalibrierterWiderstand.toFixed(1).replace('.', ',')}Ω`;
      zustand.titelWerte = [wertText, ...messgeraetZustand.titelWerte.slice(1)];
      // Nur im "R LOW"-Ansicht (Titel togglet, siehe titelZeigtLabel) zeigt
      // RLOW zusätzlich R+/R- (Vorwärts-/Rückwärts-Widerstand bei der
      // Durchgangsprüfung) über dem unteren Strich - bei "Durchgang" nicht.
      if (titelZeigtLabel) {
        zustand.titel = messgeraetZustand.label;
        zustand.nebenwertLinks = 'R+:___';
        zustand.nebenwertRechts = 'R-:___';
      }
      // Hauptmesswert (großer zentraler Wert): aus den angelegten
      // Messspitzen berechnet, siehe berechneRlowMesswert(). Kontinuierliche
      // Messung (kein TEST nötig) - bleibt beim Platzhalter aus
      // zustandFuerFunktion(), solange kein Pfad gefunden wird.
      const rlowMesswert = berechneRlowMesswert();
      if (rlowMesswert !== null) {
        // Zwei Nachkommastellen statt einer - die Fehlertabelle erlaubt
        // Werte wie 0,15Ω, eine Summe (z.B. 0,45Ω) würde mit nur einer
        // Nachkommastelle sichtbar Information verlieren (auf 0,5Ω gerundet).
        zustand.hauptwert = `R:${rlowMesswert.toFixed(2).replace('.', ',')}Ω`;
      }
    } else if (funktion === 'RISO') {
      zustand.titelWerte = [RISO_MESSSPANNUNGEN[risoMessspannungIndex]];
      // Grenzwert (Mindest-Isolationswiderstand nach Norm) rechtsbündig am
      // Display-Rand, analog zur ZI-ΔU-Ansicht (siehe titelWertRechts unten) -
      // per ▲/▼ einstellbar (aendereAusgewaehltesFeld()), Default 50MΩ.
      zustand.titelWertRechts = `${risoGrenzwertMOhm}MΩ`;
      // Live, unabhängig von TEST - siehe berechneRisoSpannung(). Immer ein
      // Wert (Default 0V), nie ein Platzhalter.
      zustand.spannungUnterPe = `${berechneRisoSpannung()}V`;
      // R-Wert nur nach TEST-Klick (siehe risoTestKlick()) - Platzhalter aus
      // zustandFuerFunktion() bleibt stehen, solange risoMesswert null ist.
      // Einheit: risoMesswert ist (wenn endlich) immer ein Ω-Wert - entweder
      // eine winzige Fehlertabelle-Summe (Bruchteile bis wenige Ω, wie bei
      // RLOW) ODER die neue AFDD-/RCD-Typ-B-Elektronik-Leckage (siehe
      // berechneRisoElektronikWiderstand() - immer im MΩ-Bereich, real
      // niemals ein Fehlertabelle-Wert in dieser Größenordnung). Ab 1MΩ wird
      // deshalb als MΩ dargestellt statt als sehr große Ω-Zahl - OHNE
      // Nachkommastellen (User-gemeldet: `R:13,00MΩ` sprengt die
      // Display-Breite, die Elektronik-Werte sind ohnehin immer ganze
      // MΩ-Zahlen, keine Präzision geht verloren). Der Infinity-Sentinel
      // bleibt weiterhin der feste „>999MΩ"-Text.
      if (risoMesswert !== null) {
        zustand.hauptwert = risoMesswert === Infinity
          ? 'R:>999MΩ'
          : risoMesswert >= 1_000_000
            ? `R:${Math.round(risoMesswert / 1_000_000)}MΩ`
            // Unter 1 MΩ, aber kein Kurzschluss (z.B. Elektronik 0,15 MΩ,
            // sim-qha): in MΩ mit zwei Nachkommastellen wie am echten Gerät.
            : risoMesswert >= 10_000
              ? `R:${(risoMesswert / 1_000_000).toFixed(2).replace('.', ',')}MΩ`
              : `R:${risoMesswert.toFixed(2).replace('.', ',')}Ω`;
      }
      // Ampel (siehe risoTestKlick()) - links rot bei "durchgefallen", rechts
      // grün bei "bestanden", sonst beide aus/grau (kein TEST-Klick seit dem
      // letzten Reset).
      zustand.leuchteLinksAn = risoAmpel === 'rot';
      zustand.leuchteRechtsAn = risoAmpel === 'gruen';
    } else if (funktion === 'ZI') {
      const ziTitelWerte = [
        ZI_LS_TYPEN[ziLsTypIndex],
        ZI_BEMESSUNGSSTROEME[ziBemessungsstromIndex],
        ZI_ABSCHALTZEITEN[ziAbschaltzeitIndex]
      ];
      // Live, unabhängig von TEST - siehe berechneZiSpannung(). Gilt für
      // beide Ansichten (normale Zl-Ansicht UND ΔU-Ansicht), da die
      // Messpunkte-Kreise (und damit die Anzeige-Position darunter) in
      // beiden gleich bleiben.
      const ziSpannung = berechneZiSpannung();
      zustand.spannungUnterPe = `${ziSpannung}V`;
      // Pfeil/Sanduhr-Indikator unten links (siehe messgeraet.js) ist bei ZI
      // standardmäßig durchgestrichen (TEST-gebunden, siehe
      // DREHKNOPF_POSITIONEN). Liegt Spannung an, ist der Stromkreis bereit
      // für eine Messung - dann bewusst undurchgestrichen, als visueller
      // Bezug zur Live-Spannungsanzeige (explizite User-Vorgabe, nur für ZI,
      // nicht für RISO - dort bedeutet anliegende Spannung ja gerade "TEST
      // wirkt nicht", der durchgestrichene Zustand bleibt dort korrekt).
      zustand.indikatorDurchgestrichen = ziSpannung === 0;
      // Fällt die Spannung weg (Pfeil-Kasten wird wieder durchgestrichen),
      // ist ein zuvor gemessener Wert nicht mehr gültig - Platzhalter
      // `Z:---Ω` erzwingen, statt einen veralteten Messwert stehen zu
      // lassen. Wird die Spannung später wieder hergestellt, bleibt der
      // Platzhalter bestehen, bis erneut TEST gedrückt wird (explizite
      // User-Vorgabe).
      if (ziSpannung === 0) { ziMesswert = null; ziDeltaUZ = null; }
      if (titelZeigtLabel) {
        // ΔU-Ansicht (Spannungsfall): eigenständiger Titel statt Zl. LS-Typ
        // und Bemessungsstrom bleiben in der mittleren Reihe, die
        // Abschaltzeit rutscht ganz nach rechts (titelWertRechts) - sonst
        // wären es 4 mittige Werte, was nicht mehr ins Display passt.
        zustand.titel = 'ΔU';
        const spannungsfallText = `${ziSpannungsfallProzent.toFixed(1).replace('.', ',')}%`;
        zustand.titelWerte = [spannungsfallText, ziTitelWerte[0], ziTitelWerte[1]];
        zustand.titelWertRechts = ziTitelWerte[2];
        // Zone 2 (zwischen den Strichen): vier links ausgerichtete Zeilen
        // statt des sonst üblichen zentralen Hauptmesswerts. Z und Isc nach
        // TEST in dieser Ansicht, Zref nach CAL (calKlick()). ΔU braucht
        // beide (sim-lgf), berechnet und bewertet in
        // model/spannungsfall.js (In = eingestellter Bemessungsstrom). Ampel:
        // angezeigter Wert bis einschließlich zum eingestellten Grenzwert
        // grün, darüber rot.
        const komma = (wert, stellen) => wert.toFixed(stellen).replace('.', ',');
        const spannungsfall = ziDeltaUZ !== null && ziZref !== null
          ? berechneSpannungsfall(ziDeltaUZ, ziZref, parseFloat(ziTitelWerte[1]), ziSpannungsfallProzent)
          : null;
        zustand.hauptwertZeilen = [
          `ΔU: ${spannungsfall === null ? '___' : komma(spannungsfall.prozent, 2)}%`,
          `Isc:${ziDeltaUZ === null ? '___' : komma((0.9 * 230) / ziDeltaUZ, 1)}A`,
          `Z:${ziDeltaUZ === null ? '___' : komma(ziDeltaUZ, 2)}Ω`,
          `Zref: ${ziZref === null ? '___' : komma(ziZref, 2)}Ω`
        ];
        if (spannungsfall !== null) {
          zustand.leuchteLinksAn = !spannungsfall.io;
          zustand.leuchteRechtsAn = spannungsfall.io;
        }
        // Isc/Lim (siehe normale Zl-Ansicht) gehören hier nicht mehr hin -
        // ΔU hat eigene Zeilen zwischen den Strichen stattdessen.
        zustand.nebenwertLinks = null;
        zustand.nebenwertRechts = null;
      } else {
        zustand.titelWerte = ziTitelWerte;
        // Lim hängt von LS-Typ UND Bemessungsstrom ab - live neu berechnet,
        // damit es mit den ▲/▼-Änderungen oben mitzieht (nicht mehr nur aus
        // den statischen Defaults in zustandFuerFunktion()).
        zustand.nebenwertRechts = MessgeraetView.berechneLimText(ziTitelWerte[0], ziTitelWerte[1]);
        // Z-Wert nur nach TEST-Klick (siehe ziTestKlick()) - Platzhalter aus
        // zustandFuerFunktion() ("Z:---Ω") bleibt stehen, solange ziMesswert
        // null ist (kein "kein Pfad"-Sentinel wie bei RISO, siehe dort).
        // Isc (Kurzschlussstrom, unten links über dem Strich) hängt an
        // derselben Bedingung wie Z - beide zeigen den `---`-Platzhalter
        // (`zustandFuerFunktion()`s Default `nebenwertLinks = 'Isc:---A'`),
        // solange kein gültiger Messwert vorliegt.
        if (ziMesswert !== null) {
          zustand.hauptwert = `Z:${ziMesswert.toFixed(2).replace('.', ',')}Ω`;
          const isc = (0.9 * 230) / ziMesswert;
          zustand.nebenwertLinks = `Isc:${isc.toFixed(1).replace('.', ',')}A`;
          // Ampel: reicht der Kurzschlussstrom aus, um den LS in der
          // geforderten Zeit auszulösen? Isc > Lim -> grün (bestanden), sonst
          // rot. Bewusst live aus dem AKTUELLEN LS-Typ/Bemessungsstrom
          // berechnet (wie Lim selbst, siehe oben) statt als eigener
          // TEST-Snapshot - ändert man LS-Typ/Bemessungsstrom per ▲/▼, ohne
          // erneut TEST zu drücken, zieht die Ampel sofort mit.
          const lim = MessgeraetView.berechneLim(ziTitelWerte[0], ziTitelWerte[1]);
          zustand.leuchteLinksAn = isc < lim;
          zustand.leuchteRechtsAn = isc >= lim;
        }
      }
    } else if (funktion === 'ZS') {
      const zsTitelWerte = [
        ZI_LS_TYPEN[zsLsTypIndex],
        ZI_BEMESSUNGSSTROEME[zsBemessungsstromIndex],
        ZI_ABSCHALTZEITEN[zsAbschaltzeitIndex]
      ];
      // Lim wie bei ZI live berechnet - gilt für "Zs" UND "ZSrcd" gleichermaßen
      // (siehe Kommentar unten: Isc/Lim bleiben in ZSrcd unverändert).
      zustand.nebenwertRechts = MessgeraetView.berechneLimText(zsTitelWerte[0], zsTitelWerte[1]);
      // Live, unabhängig von TEST - siehe berechneZsSpannung(). Gilt wie der
      // Z-Wert unten für beide Ansichten (normale Zs- UND ZSrcd-Ansicht).
      const zsSpannung = berechneZsSpannung();
      zustand.spannungUnterPe = `${zsSpannung}V`;
      // Pfeil/Sanduhr-Indikator unten links wie bei ZI: liegt Spannung an
      // (L-Pfad bereit), bewusst undurchgestrichen, sonst durchgestrichen.
      zustand.indikatorDurchgestrichen = zsSpannung === 0;
      if (titelZeigtLabel) {
        // ZSrcd-Ansicht (Zs-Messung durch einen RCD hindurch, ohne ihn
        // auszulösen): eigenständiger Titel statt Zs. "Std"/"Low" togglet
        // per ▲/▼ (siehe unten), LS-Typ/Bemessungsstrom bleiben mittig, die
        // Abschaltzeit rutscht wie bei ZI-ΔU nach rechts (titelWertRechts).
        // Zone 2/3 (Hauptmesswert, Messpunkte, Isc/Lim) bleiben unverändert
        // wie in der normalen Zs-Ansicht - kein Override nötig.
        zustand.titel = 'ZSrcd';
        zustand.titelWerte = [ZS_STD_LOW[zsStdLowIndex], zsTitelWerte[0], zsTitelWerte[1]];
        zustand.titelWertRechts = zsTitelWerte[2];
      } else {
        zustand.titelWerte = zsTitelWerte;
      }
      // Z-Wert nur nach TEST-Klick (siehe zsTestKlick()) - Platzhalter
      // "Z:---Ω" bleibt stehen, solange zsMesswert null ist. Gilt für BEIDE
      // Ansichten (normale Zs- UND ZSrcd-Ansicht) - anders als bei ZIs
      // ΔU-Ansicht (siehe oben) bleibt der Hauptmesswert-Bereich bei ZSrcd
      // unverändert live, siehe Kommentar oben ("kein Override nötig").
      if (zsMesswert !== null) {
        zustand.hauptwert = `Z:${zsMesswert.toFixed(2).replace('.', ',')}Ω`;
        // Isc/Lim-Ampel wie bei ZI: Isc > Lim -> grün (bestanden), sonst rot.
        // Live aus dem AKTUELLEN LS-Typ/Bemessungsstrom berechnet, nicht als
        // TEST-Snapshot eingefroren - siehe ZI-Kommentar für Details.
        const isc = (0.9 * 230) / zsMesswert;
        zustand.nebenwertLinks = `Isc:${isc.toFixed(1).replace('.', ',')}A`;
        const lim = MessgeraetView.berechneLim(zsTitelWerte[0], zsTitelWerte[1]);
        zustand.leuchteLinksAn = isc < lim;
        zustand.leuchteRechtsAn = isc >= lim;
      }
    } else if (funktion === 'FI/RCD') {
      zustand.titelWerte = [FIRCD_FEHLERSTROEME[fircdFehlerstromIndex], FIRCD_TYPEN[fircdTypIndex]];
      // Live, unabhängig von TEST - siehe berechneFircdSpannung(). Wie bei
      // ZS/ZI: Pfeil-Kasten unten links undurchgestrichen, solange der
      // L-Pfad bereit ist, sonst durchgestrichen.
      const fircdSpannung = berechneFircdSpannung();
      zustand.spannungUnterPe = `${fircdSpannung}V`;
      zustand.indikatorDurchgestrichen = fircdSpannung === 0;
      // Ampel (siehe fircdTestKlick()) - grün bei gefundenem RCD, rot bei
      // "kein RCD auf dem Pfad", sonst (noch kein TEST-Klick) beide aus/grau.
      zustand.leuchteLinksAn = fircdAmpel === 'rot';
      zustand.leuchteRechtsAn = fircdAmpel === 'gruen';
      // I/Uci/t nur nach TEST-Klick MIT gefundenem RCD (siehe
      // fircdTestKlick()) - Platzhalter aus zustandFuerFunktion() bleiben
      // stehen, solange fircdMesswert null ist (kein TEST, ODER TEST ohne
      // gefundenes RCD - in beiden Fällen sollen die Felder leer bleiben).
      if (fircdMesswert !== null) {
        zustand.hauptwert = `I:${fircdMesswert.iA.toFixed(1).replace('.', ',')}mA`;
        zustand.nebenwertLinks = `Uci:${fircdMesswert.uB.toFixed(1).replace('.', ',')}V`;
        zustand.nebenwertRechts = `t:${fircdMesswert.tA.toFixed(1).replace('.', ',')}ms`;
      }
    } else if (funktion === 'V~') {
      // Live, keine TEST-Taste nötig, keine Platzierungsvorgabe - Messspitzen
      // dürfen auf beliebige Funktionen gesetzt werden (explizite
      // User-Vorgabe), berechneSpannungZwischenAdern() liefert dann einfach
      // 0V für jede nicht sinnvolle/nicht verbundene Kombination.
      const schwarzAder = messspitzenAderNachFarbe('schwarz');
      const blauAder = messspitzenAderNachFarbe('blau');
      const gruenAder = messspitzenAderNachFarbe('grün');
      zustand.hauptwertZeilen = [
        { label: 'Uln', wert: `${berechneSpannungZwischenAdern(schwarzAder, blauAder)}V` },
        { label: 'Ulpe', wert: `${berechneSpannungZwischenAdern(schwarzAder, gruenAder)}V` },
        { label: 'Unpe', wert: `${berechneSpannungZwischenAdern(blauAder, gruenAder)}V` }
      ];
      // Phasenfolge (siehe berechnePhasenfolge() oben) - oben rechts im
      // Display, unterhalb des oberen grauen Strichs (siehe
      // view/messgeraet.js zeichneDisplay()). null = keine Anzeige.
      zustand.phasenfolge = berechnePhasenfolge();
    }

    return zustand;
  }

  // Setzt alle per ▲/▼ bearbeitbaren Felder auf ihren Default zurück - beim
  // Wechsel der Funktion oder beim Ein-/Ausschalten soll die Bearbeitung nicht
  // erhalten bleiben (zustandFuerFunktion() baut ohnehin einen frischen
  // Basis-Zustand, die Overrides in baueAnzeigeZustand() sollen dazu passen).
  function setzeBearbeitungenZurueck() {
    zone1Auswahl = 0;
    titelZeigtLabel = false;
    rlowKalibrierterWiderstand = 0.4;
    risoMessspannungIndex = RISO_MESSSPANNUNGEN.indexOf('500V');
    risoGrenzwertMOhm = 50;
    risoMesswert = null;
    risoAmpel = null;
    ziMesswert = null;
    ziDeltaUZ = null;
    ziLsTypIndex = ZI_LS_TYPEN.indexOf('B');
    ziBemessungsstromIndex = ZI_BEMESSUNGSSTROEME.indexOf('16A');
    ziAbschaltzeitIndex = ZI_ABSCHALTZEITEN.indexOf('0,4s');
    ziSpannungsfallProzent = 4.0;
    zsLsTypIndex = ZI_LS_TYPEN.indexOf('B');
    zsBemessungsstromIndex = ZI_BEMESSUNGSSTROEME.indexOf('16A');
    zsAbschaltzeitIndex = ZI_ABSCHALTZEITEN.indexOf('0,4s');
    zsStdLowIndex = ZS_STD_LOW.indexOf('Std');
    zsMesswert = null;
    fircdFehlerstromIndex = FIRCD_FEHLERSTROEME.indexOf('30mA');
    fircdTypIndex = FIRCD_TYPEN.indexOf('AC');
    fircdMesswert = null;
    fircdAmpel = null;
  }

  // Setzt die per TEST-Taste erzeugten Messwerte samt Ampeln zurück (z.B. beim
  // Umstecken von Messspitzen oder beim Zuklappen eines IP44-Klappdeckels).
  function setzeTestMesswerteZurueck() {
    risoMesswert = null;
    risoAmpel = null;
    ziMesswert = null;
    ziDeltaUZ = null;
    zsMesswert = null;
    fircdMesswert = null;
    fircdAmpel = null;
  }

  // Entfernt alle angelegten Messspitzen (Overlay-Kreise + Zustand) - beim
  // Ausschalten des Messgeräts, da der Messmodus dann endet und man beim
  // nächsten Einschalten wieder frisch anlegen soll.
  function entferneAlleMessspitzen() {
    for (const overlay of messspitzenOverlay.values()) overlay.remove();
    messspitzenOverlay.clear();
    messspitzenFarbe.clear();
    messspitzenAder.clear();
  }

  // Setzt den kompletten Schaltkasten auf den Ausgangszustand zurück -
  // Messspitzen entfernt, alle gelösten Schrauben wieder eingedreht, alle
  // Schalter/Hebel geschlossen, Schraubendreher zugriffsbereit (nicht
  // aufgenommen). Aufgerufen beim Öffnen der Replay-App (siehe
  // onReplayIconKlick unten) - User-Idee 2026-08-05, direkt ausgelöst durch
  // die testDruecken-Verifikation: dort hatten Messspitzen aus einem
  // vorherigen (manuellen) Abschnitt Farben blockiert, weil `fahrplan.json`
  // ein Umstecken nicht als eigenen Schritt modelliert - ein Replay-Start
  // sollte immer auf einer "frischen" Anlage aufsetzen, wie ein Prüfer, der
  // den Schaltkasten vor einem neuen Durchlauf wieder in Grundzustand bringt.
  function setzeSchaltkastenZurueck() {
    entferneAlleMessspitzen();

    // Gelöste Schrauben wieder eindrehen: die betroffenen Kanten direkt aus
    // `geloesteKanten` zurücksetzen (dieselbe Menge, die der Schraubendreher
    // beim Lösen befüllt hat) - einfacher als der Umweg über
    // findeSchraubenKanten()/ader, der pro Schraube den ursprünglichen
    // Klick-Kontext bräuchte, den wir hier nicht mehr haben.
    for (const kante of geloesteKanten) {
      kante.geschlossen = kante._schalterSoll ?? true;
    }
    geloesteKanten.clear();
    for (const overlay of geloesteSchrauben.values()) overlay.remove();
    geloesteSchrauben.clear();

    // ERST die Schrauben (oben) zurücksetzen, DANN die Schalter - sonst
    // würde schalterUmschalten() (aufgerufen über setGeschlossen() unten)
    // an der `!geloesteKanten.has(kante)`-Sperre in schalterUmschalten()
    // oben abprallen und den Schalter fälschlich offen lassen.
    for (const handle of schalterHandles.values()) handle.setGeschlossen(true);

    schraubendreherAufgenommen = false;
    renderSchraubendreher();
    renderMessgeraet();
  }

  function renderMessgeraet() {
    MessgeraetView.render(messgeraetContainer, baueAnzeigeZustand(), {
      onOff: () => {
        const eingeschaltet = !messgeraetZustand.an;
        messgeraetZustand = MessgeraetView.zustandFuerFunktion(messgeraetZustand.funktion, eingeschaltet);
        setzeBearbeitungenZurueck();
        if (!eingeschaltet) entferneAlleMessspitzen();
        renderMessgeraet();
      },
      drehknopf: () => {
        const naechste = MessgeraetView.naechsteFunktion(messgeraetZustand.funktion);
        messgeraetZustand = MessgeraetView.zustandFuerFunktion(naechste, messgeraetZustand.an);
        setzeBearbeitungenZurueck();
        renderMessgeraet();
      },
      seite: () => {
        // Live-Zustand (nicht messgeraetZustand) verwenden, da titelWerte je
        // nach Ansicht überschrieben wird (z.B. ZI-ΔU-Ansicht hat andere
        // Werte/Länge als die normale Zl-Ansicht) und ein optionales
        // titelWertRechts (rechtsbündiger Extra-Wert) dazukommen kann.
        const aktuellerZustand = baueAnzeigeZustand();
        const anzahlFelder = 1 + aktuellerZustand.titelWerte.length + (aktuellerZustand.titelWertRechts ? 1 : 0);
        zone1Auswahl = (zone1Auswahl + 1) % anzahlFelder;
        renderMessgeraet();
      },
      auf: () => { aendereAusgewaehltesFeld(1); },
      ab: () => { aendereAusgewaehltesFeld(-1); },
      test: testKlick,
      cal: calKlick
    });
  }

  // TEST-Taste - dispatcht je nach aktueller Messfunktion (jede der beiden
  // Handler-Funktionen prüft ihrerseits messgeraetZustand.funktion und bricht
  // sonst ab, siehe risoTestKlick()/ziTestKlick() - der Dispatch hier dient
  // nur der Übersicht beim Lesen, nicht der eigentlichen Absicherung).
  function testKlick() {
    if (messgeraetZustand.funktion === 'RISO') risoTestKlick();
    else if (messgeraetZustand.funktion === 'ZI') ziTestKlick();
    else if (messgeraetZustand.funktion === 'ZS') zsTestKlick();
    else if (messgeraetZustand.funktion === 'FI/RCD') fircdTestKlick();
  }

  function aendereAusgewaehltesFeld(richtung) {
    const funktion = messgeraetZustand.funktion;
    if (zone1Auswahl === 0) {
      titelZeigtLabel = !titelZeigtLabel;
    } else if (funktion === 'RLOW' && zone1Auswahl === 1) {
      rlowKalibrierterWiderstand = Math.max(0, Math.round((rlowKalibrierterWiderstand + richtung * 0.1) * 10) / 10);
    } else if (funktion === 'RISO' && zone1Auswahl === 1) {
      risoMessspannungIndex = klemmeIndex(risoMessspannungIndex, richtung, RISO_MESSSPANNUNGEN.length - 1);
    } else if (funktion === 'RISO' && zone1Auswahl === 2) {
      // Grenzwert (titelWertRechts) - 10MΩ-Schritte, nicht negativ.
      risoGrenzwertMOhm = Math.max(0, risoGrenzwertMOhm + richtung * 10);
    } else if (funktion === 'ZI' && titelZeigtLabel) {
      // ΔU-Ansicht: 1=Spannungsfall%, 2=LS-Typ, 3=Bemessungsstrom,
      // 4=Abschaltzeit (rechtsbündig, titelWertRechts) - andere Reihenfolge
      // als in der normalen Zl-Ansicht, siehe baueAnzeigeZustand().
      if (zone1Auswahl === 1) {
        ziSpannungsfallProzent = Math.max(0, Math.round((ziSpannungsfallProzent + richtung * 0.5) * 10) / 10);
      } else if (zone1Auswahl === 2) {
        ziLsTypIndex = klemmeIndex(ziLsTypIndex, richtung, ZI_LS_TYPEN.length - 1);
      } else if (zone1Auswahl === 3) {
        ziBemessungsstromIndex = klemmeIndex(ziBemessungsstromIndex, richtung, ZI_BEMESSUNGSSTROEME.length - 1);
      } else if (zone1Auswahl === 4) {
        ziAbschaltzeitIndex = klemmeIndex(ziAbschaltzeitIndex, richtung, ZI_ABSCHALTZEITEN.length - 1);
      }
    } else if (funktion === 'ZI') {
      // Normale Zl-Ansicht: 1=LS-Typ, 2=Bemessungsstrom, 3=Abschaltzeit.
      if (zone1Auswahl === 1) {
        ziLsTypIndex = klemmeIndex(ziLsTypIndex, richtung, ZI_LS_TYPEN.length - 1);
      } else if (zone1Auswahl === 2) {
        ziBemessungsstromIndex = klemmeIndex(ziBemessungsstromIndex, richtung, ZI_BEMESSUNGSSTROEME.length - 1);
      } else if (zone1Auswahl === 3) {
        ziAbschaltzeitIndex = klemmeIndex(ziAbschaltzeitIndex, richtung, ZI_ABSCHALTZEITEN.length - 1);
      }
    } else if (funktion === 'ZS' && titelZeigtLabel) {
      // ZSrcd-Ansicht: 1="Std"/"Low", 2=LS-Typ, 3=Bemessungsstrom,
      // 4=Abschaltzeit (rechtsbündig, titelWertRechts).
      if (zone1Auswahl === 1) {
        // Reines Toggle (wie beim Titel), nicht geklemmt - ▲ und ▼ machen
        // beide dasselbe, da es nur zwei Werte gibt.
        zsStdLowIndex = 1 - zsStdLowIndex;
      } else if (zone1Auswahl === 2) {
        zsLsTypIndex = klemmeIndex(zsLsTypIndex, richtung, ZI_LS_TYPEN.length - 1);
      } else if (zone1Auswahl === 3) {
        zsBemessungsstromIndex = klemmeIndex(zsBemessungsstromIndex, richtung, ZI_BEMESSUNGSSTROEME.length - 1);
      } else if (zone1Auswahl === 4) {
        zsAbschaltzeitIndex = klemmeIndex(zsAbschaltzeitIndex, richtung, ZI_ABSCHALTZEITEN.length - 1);
      }
    } else if (funktion === 'ZS') {
      // Normale Zs-Ansicht: 1=LS-Typ, 2=Bemessungsstrom, 3=Abschaltzeit.
      if (zone1Auswahl === 1) {
        zsLsTypIndex = klemmeIndex(zsLsTypIndex, richtung, ZI_LS_TYPEN.length - 1);
      } else if (zone1Auswahl === 2) {
        zsBemessungsstromIndex = klemmeIndex(zsBemessungsstromIndex, richtung, ZI_BEMESSUNGSSTROEME.length - 1);
      } else if (zone1Auswahl === 3) {
        zsAbschaltzeitIndex = klemmeIndex(zsAbschaltzeitIndex, richtung, ZI_ABSCHALTZEITEN.length - 1);
      }
    } else if (funktion === 'FI/RCD') {
      // 1=Fehlerstrom, 2=Typ.
      if (zone1Auswahl === 1) {
        fircdFehlerstromIndex = klemmeIndex(fircdFehlerstromIndex, richtung, FIRCD_FEHLERSTROEME.length - 1);
      } else if (zone1Auswahl === 2) {
        fircdTypIndex = klemmeIndex(fircdTypIndex, richtung, FIRCD_TYPEN.length - 1);
      }
    }
    renderMessgeraet();
  }

  renderMessgeraet();

  // --- Layout: Werkzeugzeile (sim-rng) ---
  //
  // Messgerät, Handy und Schraubendreher stehen im normalen Layout-Fluss
  // (siehe index.html): das Messgerät in einer eigenen Zeile, darunter die
  // Werkzeugzeile mit Handy und Schraubendreher. Beide werden auf dieselbe
  // feste Höhe gerendert.
  const schraubendreherContainer = document.getElementById('schraubendreher');
  const handyContainer = document.getElementById('handy');
  const WERKZEUG_HOEHE = 200;
  const handyHoehe = WERKZEUG_HOEHE;

  function aufSchraubendreherKlick() {
    schraubendreherAufgenommen = !schraubendreherAufgenommen;
    if (schraubendreherAufgenommen) Popup.verstecke();
    renderSchraubendreher();
  }
  document.addEventListener('keydown', (ev) => {
    if (ev.key === 'Escape' && schraubendreherAufgenommen) {
      schraubendreherAufgenommen = false;
      renderSchraubendreher();
    }
  });
  renderSchraubendreher();
  // Der Platz bleibt reserviert, solange der Schraubendreher aufgenommen ist,
  // sonst rutscht das Handy in der zentrierten Werkzeugzeile zur Seite.
  const schraubendreherSvg = schraubendreherContainer.querySelector('svg');
  schraubendreherContainer.style.minWidth = `${schraubendreherSvg.getAttribute('width')}px`;
  schraubendreherContainer.style.minHeight = `${schraubendreherSvg.getAttribute('height')}px`;

  // Handy-Navigation (User-Vorgabe 2026-08-04, kleine Schritte): beide
  // Homescreen-Icons sind klickbar, zeigen ihre jeweilige "bereit"-Ansicht
  // (Sanduhr bzw. Ring+45:00, Play-Button, X zum Schließen).
  //
  // `handyLaeuft` (User-Vorgabe 2026-08-05: "man braucht keine neue
  // Ansicht! da sich nur der startknopf zum pauseknopf ändert" - gilt für
  // Replay UND Timer gleichermaßen): Play-Klick schaltet NUR dieses Flag um
  // (bleibt im selben `handyZustand`), Pause-Klick schaltet zurück - noch
  // OHNE echte Funktion dahinter (kein Countdown, kein Fahrplan-Abspielen,
  // siehe view/handy.js), das folgt als eigener, späterer Schritt. Beim
  // Verlassen der Ansicht (Icon-Klick auf ein ANDERES Icon oder X) wird
  // `handyLaeuft` zurückgesetzt, damit eine App beim erneuten Öffnen immer
  // wieder im "bereit"-Zustand startet.
  let handyZustand = 'homescreen';
  // Ergebnis des letzten Prüfprotokoll-Checks ({ anzahl } Fehler) oder
  // null, solange in der geöffneten Check-App nicht geprüft
  // wurde.
  let checkErgebnis = null;
  let handyLaeuft = false;
  // Fester Takt für den automatischen Fahrplan-Durchlauf (User-Vorgabe
  // 2026-08-04: feste Pause, Pause-Button falls zu schnell; seit
  // 2026-11-07 0,5 Sekunden statt 2, weil die Fahrpläne nach sim-7c6
  // doppelt so lang sind) - `replayIntervalId` ist `null`, solange kein
  // Durchlauf läuft.
  const REPLAY_TAKT_MS = 500;
  let replayIntervalId = null;
  // Timer/Self-Test-App (2026-08-10): fester Start bei 45:00 (User-Vorgabe
  // 2026-08-03, "die 45:00 ist anfangs ein fester wert"), zählt sekündlich
  // runter. `timerIntervalId` ist `null`, solange kein Countdown läuft -
  // analog zu `replayIntervalId` oben.
  const TIMER_GESAMT_SEKUNDEN = 45 * 60;
  const TIMER_TAKT_MS = 1000;
  let timerSekundenVerbleibend = TIMER_GESAMT_SEKUNDEN;
  let timerIntervalId = null;
  // Flache Liste aller Fahrplan-Schritte (für die Ausführung, siehe
  // onSchrittKlick unten) + eine parallele Liste mit Anzeige-Infos pro
  // Schritt (siehe view/handy.js) - ZWEI Ebenen, User-Vorgabe 2026-08-05:
  // "Ich würde aber gerne den Aktuellen Titel und die Anzahl der Titel
  // sehen" ZUSÄTZLICH zum bisherigen Schritt-im-Abschnitt-Zähler. Pro
  // Schritt: Position/Funktion INNERHALB des Abschnitts (`indexInAbschnitt`/
  // `abschnittGroesse`/`funktion`) UND Position des Abschnitts selbst im
  // GESAMTEN Fahrplan (`abschnittIndex`/`abschnittAnzahl`/`titel`). Laufender
  // Index, welcher Schritt als nächstes drankommt, wird beim Öffnen der
  // Replay-App (siehe onReplayIconKlick unten) auf 0 zurückgesetzt, damit
  // jeder Durchlauf wieder von vorn beginnt.
  const replaySchritte = [];
  const replaySchrittInfo = [];
  if (fahrplan) {
    fahrplan.abschnitte.forEach((abschnitt, abschnittPos) => {
      abschnitt.schritte.forEach((schritt, i) => {
        replaySchritte.push(schritt);
        replaySchrittInfo.push({
          titel: abschnitt.titel,
          indexInAbschnitt: i + 1,
          abschnittGroesse: abschnitt.schritte.length,
          abschnittIndex: abschnittPos + 1,
          abschnittAnzahl: fahrplan.abschnitte.length,
          funktion: schritt.funktion
        });
      });
    });
  }
  let replayIndex = 0;

  // Stoppt einen laufenden automatischen Durchlauf (Intervall löschen +
  // `handyLaeuft` zurück auf false) - EINE Stelle für alle Wege, wie ein
  // Durchlauf enden kann: Pause-Klick, Fahrplan-Ende erreicht, oder die
  // Ansicht wird verlassen (X/anderes Icon). Ohne diese zentrale Stelle an
  // JEDEM Ausstiegspunkt würde ein `setInterval` im Hintergrund
  // weiterlaufen, obwohl die Replay-Ansicht gar nicht mehr sichtbar ist
  // (Timer-Leak, schon beim Design am 2026-08-04 als Risiko notiert). No-op,
  // wenn ohnehin kein Durchlauf läuft.
  function stoppeReplayAutomatik() {
    if (replayIntervalId !== null) {
      clearInterval(replayIntervalId);
      replayIntervalId = null;
    }
    handyLaeuft = false;
  }

  // Dasselbe Prinzip wie stoppeReplayAutomatik() oben, für den
  // Timer-Countdown: EINE zentrale Stelle für alle Wege, wie ein
  // laufender Countdown enden kann (Pause-Klick, 00:00 erreicht, Ansicht
  // verlassen) - verhindert einen `setInterval`-Leak im Hintergrund.
  function stoppeTimerAutomatik() {
    if (timerIntervalId !== null) {
      clearInterval(timerIntervalId);
      timerIntervalId = null;
    }
    handyLaeuft = false;
  }

  // Führt GENAU einen Fahrplan-Schritt aus (siehe
  // controller/fahrplan_ausfuehrung.js - bisher `messspitzeSetzen`/
  // `schraubeSchalten`/`testDruecken`/`drehknopfAufModus`/`hebelSchalten`/
  // `stelleEin` implementiert, `leseWert` übersprungen, siehe dort) und
  // rückt den Index weiter - gemeinsam genutzt vom manuellen Schritt-Button
  // UND vom automatischen Durchlauf (Play-Taste, siehe unten), damit beide
  // Wege exakt dasselbe tun (keine zwei unabhängige Ausführungspfade, die
  // auseinanderlaufen könnten). Ist der Fahrplan nach diesem Schritt zu
  // Ende, wird ein laufender automatischer Durchlauf gleich mitbeendet
  // (zurück zum Play-Button) statt sinnlos weiterzuticken.
  //
  // Messspitzen automatisch entfernen, sobald ein neuer Abschnitt beginnt
  // (User-Fund 2026-08-06: "die Werte werden nicht angezeigt", beim
  // Durchklicken mehrerer Abschnitte hintereinander) - `fahrplan.json`
  // modelliert ein Umstecken der Sonden zwischen zwei Abschnitten NICHT als
  // eigenen Schritt (wie ein Prüfer es real täte), alte Sonden blockieren
  // sonst Messspitzen-Farben für den neuen Abschnitt (siehe ARCHITEKTUR.md
  // "testDruecken" für die identische Ursache). Bewusst NUR Messspitzen,
  // NICHT Schrauben/Schalter - manche Trennstellen bleiben über mehrere
  // Abschnitte hinweg absichtlich offen.
  function fuehreNaechstenReplaySchrittAus() {
    if (replayIndex >= replaySchritte.length) return;
    // Ein Durchlauf ab Schritt 1 beginnt mit leerem Protokoll (sim-ibp).
    // Steht schon etwas drin (eigene Eingaben oder ein früherer Durchlauf),
    // wird vorher nachgefragt; bei Abbrechen startet das Replay nicht.
    if (replayIndex === 0) {
      if (ProtokollView.hatEintraege(protokollContainer)
        && !window.confirm('Das Replay beginnt mit einem leeren Prüfprotokoll. Alle Einträge im Protokoll löschen?')) {
        stoppeReplayAutomatik();
        renderHandy(handyHoehe);
        return;
      }
      ProtokollView.leeren(protokollContainer);
      checkErgebnis = null;
    }
    const vorherigerAbschnitt = replaySchrittInfo[replayIndex - 1]?.abschnittIndex;
    const aktuellerAbschnitt = replaySchrittInfo[replayIndex].abschnittIndex;
    if (replayIndex > 0 && aktuellerAbschnitt !== vorherigerAbschnitt) entferneAlleMessspitzen();
    // Manuell aufgenommener Schraubendreher (z.B. während einer Replay-Pause)
    // darf keinen nachfolgenden Replay-Schritt verfälschen (sim-as0).
    if (schraubendreherAufgenommen) {
      schraubendreherAufgenommen = false;
      renderSchraubendreher();
    }
    fuehreSchrittAus(replaySchritte[replayIndex]);
    replayIndex += 1;
    if (replayIndex >= replaySchritte.length) stoppeReplayAutomatik();
    renderHandy(handyHoehe);
  }

  // Ein Takt beim automatischen Durchlauf: ein Schritt, danach die direkt
  // folgenden Ableseschritte (`leseWert`) desselben Abschnitts ohne eigenen
  // Takt - sie tun beim Replay nichts (der Wert steht schon im Display) und
  // würden sonst ein Drittel der Laufzeit als Leerlauf kosten. Der
  // Einzelschritt-Button bleibt bei genau einem Schritt pro Klick.
  function fuehreNaechstenReplayTaktAus() {
    fuehreNaechstenReplaySchrittAus();
    while (
      replayIndex < replaySchritte.length
      && replaySchritte[replayIndex].funktion === 'leseWert'
      && replaySchrittInfo[replayIndex].abschnittIndex === replaySchrittInfo[replayIndex - 1]?.abschnittIndex
    ) {
      fuehreNaechstenReplaySchrittAus();
    }
  }

  function renderHandy(hoehe) {
    HandyView.render(handyContainer, hoehe, handyZustand, {
      laeuft: handyLaeuft,
      // Kein Replay-Icon auf dem Homescreen, wenn für diese Anlage kein
      // Fahrplan existiert (siehe Anlage.ladeFahrplan() oben) - User: "dann
      // gibt es auch keinen replay app icon auf dem Handy und nichts kann
      // gestartet werden."
      replayVerfuegbar: fahrplan !== null,
      // Check-App (sim-0bn): immer verfügbar - ohne Fahrplan prüft sie nur
      // die Felder außerhalb der Messtabelle.
      checkVerfuegbar: true,
      checkErgebnis,
      // Jeder Navigations-Punkt stoppt BEIDE Automatiken (nicht nur die zur
      // Zielansicht passende) - Sicherheitsnetz, falls z.B. der Timer lief
      // und man währenddessen zu Replay wechselt (oder umgekehrt), statt
      // sich auf "kann eh nicht laufen" zu verlassen.
      onCheckIconKlick: () => {
        handyZustand = 'check-bereit';
        stoppeReplayAutomatik();
        stoppeTimerAutomatik();
        checkErgebnis = null;
        renderHandy(handyHoehe);
      },
      onCheckPruefenKlick: () => {
        checkErgebnis = pruefeProtokoll(protokollContainer, { fahrplan, drehstrom: hatDrehstromEndstelle(anlage), punkte: erwartetePunkte(anlage), anlage: anlageWerte(anlage), besichtigung: besichtigungSoll(anlage) });
        renderHandy(handyHoehe);
      },
      onTimerIconKlick: () => {
        handyZustand = 'timer-bereit';
        stoppeReplayAutomatik();
        stoppeTimerAutomatik();
        timerSekundenVerbleibend = TIMER_GESAMT_SEKUNDEN;
        renderHandy(handyHoehe);
      },
      onReplayIconKlick: () => {
        handyZustand = 'replay-bereit';
        stoppeReplayAutomatik();
        stoppeTimerAutomatik();
        replayIndex = 0;
        setzeSchaltkastenZurueck();
        renderHandy(handyHoehe);
      },
      onSchliessenKlick: () => {
        handyZustand = 'homescreen';
        stoppeReplayAutomatik();
        stoppeTimerAutomatik();
        renderHandy(handyHoehe);
      },
      // Play: sofort den ersten Schritt ausführen (nicht erst nach den
      // vollen 2 Sekunden warten - fühlt sich sonst an, als würde nichts
      // passieren), danach im festen Takt weiter. Guard oben: bereits am
      // Ende des Fahrplans -> gar nicht erst auf Pause umschalten, es gäbe
      // nichts zum Abspielen. `fuehreNaechstenReplaySchrittAus()` selbst
      // beendet den Durchlauf automatisch, falls der erste Schritt schon
      // der letzte war - das Intervall wird dann folgerichtig NICHT
      // gestartet (`handyLaeuft` ist zu dem Zeitpunkt schon wieder false).
      //
      // App-spezifischer Name `onReplayPlayKlick`/`onReplayPauseKlick`
      // (NICHT `onPlayKlick`/`onPauseKlick`) - Bug 2026-08-10: `renderHandy()`
      // reicht DASSELBE `callbacks`-Objekt an `zeichneReplayBereit()` UND
      // `zeichneTimerBereit()` weiter (siehe view/handy.js
      // `HandyView.render()`), ein gemeinsamer Name hätte einen Play-Klick
      // im TIMER unsichtbar diesen Replay-Handler auslösen lassen
      // (gefunden beim Vorbereiten des echten Timer-Countdowns, per
      // Playwright bestätigt: Timer-Play führte nach einem Taktzyklus
      // tatsächlich einen Fahrplan-Schritt im Schaltkasten aus).
      onReplayPlayKlick: () => {
        if (replayIndex >= replaySchritte.length) return;
        handyLaeuft = true;
        fuehreNaechstenReplayTaktAus();
        if (handyLaeuft) replayIntervalId = setInterval(fuehreNaechstenReplayTaktAus, REPLAY_TAKT_MS);
      },
      onReplayPauseKlick: () => { stoppeReplayAutomatik(); renderHandy(handyHoehe); },
      // Timer-Countdown (2026-08-10): anders als beim Replay-Auto-Loop wird
      // NICHT sofort dekrementiert - die Anzeige soll die volle Restzeit
      // zeigen, bis tatsächlich eine reale Sekunde vergangen ist (ein
      // Countdown ist eine Uhrzeit-Anzeige, kein diskreter Aktions-Schritt
      // wie beim Fahrplan - "sofort einen runterzählen" würde die Anzeige
      // ab der ersten Millisekunde verfälschen). Guard oben: bei 0
      // verbleibenden Sekunden tut Play nichts.
      onTimerPlayKlick: () => {
        if (timerSekundenVerbleibend <= 0) return;
        handyLaeuft = true;
        timerIntervalId = setInterval(() => {
          timerSekundenVerbleibend -= 1;
          if (timerSekundenVerbleibend <= 0) {
            timerSekundenVerbleibend = 0;
            stoppeTimerAutomatik();
          }
          renderHandy(handyHoehe);
        }, TIMER_TAKT_MS);
        renderHandy(handyHoehe);
      },
      onTimerPauseKlick: () => { stoppeTimerAutomatik(); renderHandy(handyHoehe); },
      timerSekundenVerbleibend,
      timerSekundenGesamt: TIMER_GESAMT_SEKUNDEN,
      // Schritt-Anzeige (siehe view/handy.js: "N/M: Abschnittstitel", User-
      // Vorgabe 2026-08-05) - zeigt immer den NÄCHSTEN auszuführenden
      // Schritt (auch schon VOR dem ersten Klick, daher `Math.min(...)`
      // gegen das Ende der Liste geklemmt, statt bei erreichtem Ende leer
      // zu bleiben).
      schrittInfo: replaySchrittInfo[Math.min(replayIndex, replaySchrittInfo.length - 1)],
      // Schritt-Button (siehe view/handy.js) - nur im "bereit"-Zustand
      // überhaupt sichtbar (siehe zeichneReplayBereit() in view/handy.js,
      // `laeuft`-Weiche), kann also nie parallel zu einem laufenden
      // automatischen Durchlauf geklickt werden.
      onSchrittKlick: fuehreNaechstenReplaySchrittAus
    });
  }
  renderHandy(handyHoehe);

  // Solange aufgenommen, zeigt die Ruheposition eine gestrichelte
  // Ablage-Silhouette (Klick oder Esc legt das Werkzeug ab), und der
  // Schaltkasten erhält die Modus-Klasse für Rahmen und Cursor (sim-as0).
  function renderSchraubendreher() {
    container.classList.toggle('schraubendreher-aktiv', schraubendreherAufgenommen);
    SchraubendreherView.render(schraubendreherContainer, WERKZEUG_HOEHE, {
      onKlick: aufSchraubendreherKlick,
      aufgenommen: schraubendreherAufgenommen
    });
  }
}

start();
