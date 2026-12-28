# TREI Prüfungs-Simulator – Architektur

## Überblick

Die App folgt dem **MVC-Pattern** (Model / View / Controller).
Jede Schicht hat eine klar definierte Aufgabe und ist unabhängig von den anderen.

```
+------------------------------------------+
|                   VIEW                   |
|  Schaltkasten-SVG, Checklisten,          |
|  Protokoll-Formular, Timer               |
+------------------+-----------------------+
                   | Events (Klick, Eingabe)
                   v
+------------------------------------------+
|               CONTROLLER                |
|  Ablaufsteuerung, Validierung,           |
|  Fehler erkennen, Stufen-Logik           |
+------------------+-----------------------+
                   | Lesen / Schreiben
                   v
+------------------------------------------+
|                  MODEL                   |
|  Anlagenkonfiguration (JSON),            |
|  Prüfungszustand, Grenzwerte, Normen     |
+------------------------------------------+
```

---

## Verzeichnisstruktur

```
Simulator/
|-- index.html               <- Einstiegspunkt der PWA
|-- manifest.json            <- PWA Manifest (Name, Icon, Farben)
|-- service-worker.js        <- Offline-Faehigkeit
|
|-- model/
|   |-- anlage.js            <- JSON laden, parsen, validieren
|   |-- pruefung.js          <- Pruefungszustand (was abgehakt, welche Stufe)
|   |-- protokoll.js         <- Messwerte, Bewertungen
|   +-- regeln.js            <- Grenzwerte, Normvorgaben, Fehlerquellen
|
|-- view/
|   |-- einstieg.js          <- Einstiegsseite (index.html ohne ?anlage=)
|   |-- schaltkasten.js      <- SVG Visualisierung aus JSON rendern
|   |-- checkliste.js        <- Pruefschritte anzeigen
|   |-- protokoll.js         <- Protokoll-Formular anzeigen
|   +-- timer.js             <- Timer und Sprachansagen (Stufe 3)
|
|-- controller/
|   |-- ablauf.js            <- Phasenreihenfolge, naechster Schritt
|   |-- validator.js         <- Fehler erkennen, Meldungen ausgeben
|   +-- stufen.js            <- Stufen 0-3, Hilfestellung steuern
|
|-- anlagen/                 <- JSON Anlagenkonfigurationen
|   |-- beispiel_eg.json
|   |-- katalog.json         <- Anlagen-Katalog fuer die Einstiegsseite
|   +-- ...
|
|-- demos/                   <- Demo-Anlagen, getrennt von den Testcases (tools/demo_erstellung.js)
|   |-- anforderung_vorlage.md
|   +-- demo_NN/
|
|-- docs/                    <- Konzept, Architektur, Referenz
|   |-- KONZEPT.md
|   |-- ARCHITEKTUR.md
|   +-- referenz/
|
+-- tests/
    +-- visuell/
        |-- run_tests.js         <- Testskript: alle Testcases ausfuehren
        |-- test_generator.js    <- Unit-Tests fuer den Generator selbst
        |-- test_messgeraet.js   <- Interaktionstests fuer das Messgeraet
        |-- testcase_01/
        |   |-- anlage.json
        |   +-- anlage.svg
        +-- ...
```

---

## Schritt 1 – Minimale funktionierende App

Dies ist der erste Meilenstein. Alles danach wird schrittweise ergänzt.

```
1. index.html laden
2. Model: anlage.json einlesen
3. View: Schaltkasten als SVG rendern
4. Controller: Klick auf Schraube → Popup (Querschnitt + Kabelfarbe)
```

Das ist ein vollständiger MVC-Zyklus – klein, testbar, funktioniert.

`controller/app.js` ist der Einstiegspunkt. Mit dem URL-Parameter `?anlage=<pfad>` startet
direkt die Simulation der angegebenen Anlagen-JSON, z.B. zum Ansehen eines Testcases:

```
http://localhost:3000/?anlage=tests/visuell/testcase_02/anlage.json
```

Ohne Parameter zeigt `index.html` die Einstiegsseite (`view/einstieg.js`): Sie lädt
`anlagen/katalog.json` und verlinkt jede dort einsortierte Anlage per `?anlage=<pfad>`. Die
handgepflegte Beispiel-Anlage ist nur noch über `?anlage=anlagen/beispiel_eg.json` erreichbar.

#### Anlagen-Katalog (`anlagen/katalog.json`)

Der Katalog enthält nur fachliche Angaben, keine Zeichen-Positionen (die gehören in die View):

- `gebaeude[]`: `id`, `name`, `typ` (`efh`, `zfh` oder `gewerbe`), `etagen` (Liste von -1 für den
  Keller bis 2), `verteiler[]`.
- `verteiler[]`: `id` (eindeutig über alle Gebäude), `art` (`uv` oder `hv`), `etage` (eine der
  `etagen` des Gebäudes), `label`, `anlagen[]`.
- `anlagen[]`: `pfad` (zur `anlage.json`), `titel`, `art` (`demo` oder `testcase`, passend zum
  Ordner), optional `beschreibung`. Ein Verteiler kann mehrere Anlagen anbieten.
- `ausgenommen[]`: Pfade der Anlagen, die bewusst nicht in den Häusern erscheinen.

`tests/visuell/test_katalog.js` prüft das Format und dass jede `anlage.json` unter `demos/`,
`tests/visuell/` und `anlagen/` genau einmal einsortiert oder ausgenommen ist. Eine neue Demo
muss also in den Katalog oder in `ausgenommen` eingetragen werden.

### Testcase Schritt 1

Der Testcase 01 prüft ob Schritt 1 korrekt funktioniert:

```
Input:    tests/visuell/testcase_01/anlage.json
Erwartet: tests/visuell/testcase_01/anlage.svg
Actual:   SVG die die App aus der JSON rendert
Resultat: Vergleich → Pass / Fail
```

**Wichtig:** View und Testcase benutzen denselben Render-Code.
So testet man die echte App – nicht eine separate Implementierung.

### run_tests.js

```javascript
// Fuer jeden Testcase:
// 1. anlage.json laden
// 2. SVG rendern (gleicher Code wie App)
// 3. Mit anlage.svg vergleichen
// 4. Pass / Fail ausgeben

const testcases = ['testcase_01', 'testcase_02', ...];

for (const tc of testcases) {
  const anlage = await Anlage.laden(`tests/visuell/${tc}/anlage.json`);
  const gerendert = SchaltkastenView.renderSVG(anlage);
  const referenz = await lade(`tests/visuell/${tc}/anlage.svg`);
  const ok = vergleiche(gerendert, referenz);
  console.log(`${tc}: ${ok ? 'PASS' : 'FAIL'}`);
}
```

Bei jeder Code-Änderung: `run_tests.js` ausführen → sofortiges Feedback.

**Verdrahtungsprüfung über Attribute:** Jede Schraube trägt im SVG zusätzlich
`data-querschnitt` und `data-farbe` (siehe `schraube()` in `schaltkasten.js`). Da der
Vergleich das komplette SVG-Markup als String prüft, deckt er dadurch auch ab, ob die
richtige Ader (Eingang/Ausgang) an der richtigen Schraube hängt – nicht nur, ob das Bild
optisch gleich aussieht. Ein separates Testscript dafür ist nicht nötig.

**Netzplan-Konsistenzprüfung:** Für Testcases mit `netzplan.md`+`bauteile.md` (siehe
KONZEPT.md, Abschnitt "Netzliste") prüft `run_tests.js` zusätzlich, *bevor* es den
SVG-Vergleich macht, ob die eingecheckte `anlage.json` noch exakt dem entspricht, was
`generate_anlage.js` aktuell aus dem Netzplan erzeugen würde (`generiereAnlage()` wird
dafür als Modul importiert, nicht nur per CLI aufgerufen). Damit kann `anlage.json`
nicht mehr unbemerkt vom Netzplan wegdriften – z.B. nach einer Netzplan-Änderung, die
vergessen wurde zu promoten. Bei Abweichung: `FAIL (Netzplan)` statt eines stillen
Weitertestens mit veralteten Daten. Testcases ohne Netzplan (z.B. `beispiel_eg.json`)
werden dabei übersprungen, da keine Quelle zum Abgleichen existiert.

**Generator-Unit-Tests:** `tests/visuell/test_generator.js` prüft Regeln, die sich
nicht an einem einzelnen Testcase zeigen lassen, sondern absichtlich kaputte
netzplan.md/bauteile.md-Fixtures in einem Temp-Ordner erzeugen (z.B. eine Gruppe,
deren RCD und LS auf unterschiedlichen Hutschienen stehen – siehe KONZEPT.md,
"Mehrere RCDs (Gruppen) können auf einer Hutschiene sein"). `npm test` führt dieses
Skript vor `run_tests.js` aus.

**Verbindungsgraph (`generiereGraph()`/`findePfad()`):** neue Exporte in
`tests/visuell/generate_anlage.js`, siehe KONZEPT.md "Pfadverfolgung und
Fehlersimulation" für die Motivation. Implementierung:
- `findeAlleNetze(netze, pin, funktion)` - wie das bestehende `findeNetz()`,
  liefert aber ALLE Treffer statt nur den ersten (per `Array.filter` statt
  `Array.find`). Nötig, weil ein einzelner Ausgangspin auf mehrere Netze
  verzweigen kann (z.B. `RCD1.o1`, das über zwei separate Adern gleichzeitig
  `LS1.i1` und `LS2.i1` versorgt - beide Netze teilen sich denselben
  physischen Pin, siehe testcase_01/netzplan.md Annahme 2). Mit dem
  ursprünglichen `findeNetz()` (nur erster Treffer) wäre eine der beiden
  Verzweigungen beim Kanten-Aufbau stillschweigend verloren gegangen.
- `knotenFuerFunktion(netze, funktion)` - alle Netz-IDs, die mindestens einen
  Pin mit der gegebenen Funktion (`L1`/`L2`/`L3`/`N`) tragen.
- `kantenFuerFunktion(netze, bauteile, funktion)` - iteriert **generisch**
  über alle Bauteile aus `bauteile.md` (nicht pro Bauteiltyp hartkodiert):
  für jeden Pol `i` (1..`bauteil.pole`, Default 1) wird versucht, `i<i>` und
  `o<i>` für die gegebene Funktion aufzulösen; jeder gefundene
  Von-Netz×Nach-Netz-Kombination wird eine Kante `{von, nach, bauteil,
  geschlossen: true}` hinzugefügt. Funktioniert für LS/RCD/Hauptschalter/
  Klemmen/Reihenklemmen gleichermaßen, weil sie alle derselben
  `i<n>`/`o<n>`-Pinkonvention folgen - kein Sonderfall pro Bauteilart nötig.
  `geschlossen` ist beim Generieren immer `true` (Ausgangs-/Normalzustand
  einer Anlage unter Spannung) - zur Laufzeit im Browser wird das Feld beim
  Schalter-Klick umgeschaltet, siehe "Schalter" unter `app.js` weiter unten
  und KONZEPT.md "Schalter". `graph.json` selbst beschreibt also nur die
  Ausgangs-Topologie, nicht den aktuellen Schaltzustand.
- `generiereGraph(ordner)` - baut für `GRAPH_FUNKTIONEN = ['L1','L2','L3','N']`
  (bewusst ohne `PE`, siehe KONZEPT.md) je einen Teilgraphen
  `{ knoten: string[], kanten: Kante[] }`, Rückgabeform
  `{ L1: {...}, L2: {...}, L3: {...}, N: {...} }`.
- `findePfad(graph, funktion, startNetz, zielNetz)` - Breitensuche (BFS) im
  Teilgraphen der gegebenen Funktion; Kanten werden **ungerichtet**
  durchquert (`kante.von === aktuell` oder `kante.nach === aktuell`, da ein
  geschlossener Schalter in beide Richtungen leitet) und bei
  `geschlossen: false` übersprungen. Rückgabe: Array der durchlaufenen
  Netz-IDs (inkl. Start/Ziel), oder `null`, wenn kein Pfad existiert.

**Verzweigende Adern in `anlage.json` (`ader.weitere`):** `findeAlleNetze()`
wird nicht nur beim Graph-Aufbau genutzt, sondern seit einem Fix auch von
`baueLeitung()` selbst - vorher nutzte `baueLeitung()` (baut
`eingang`/`ausgang.leitung.adern` für RCD/LS/Hauptsicherung) noch `findeNetz()`
(nur erster Treffer), wodurch eine Verzweigung wie `RCD1.o1` → `N6`+`N7` in
`anlage.json` stillschweigend auf nur `N6` reduziert wurde: die zweite
physische Ader (zu `LS2`) hatte dadurch **keine** Schraube irgendwo am RCD, nur
noch `LS2`s eigene Eingangsschraube kannte `N7` - im Schaltkasten-SVG sah es
so aus, als wäre `LS2` gar nicht am RCD angeschlossen (der Graph selbst war
davon nicht betroffen, siehe oben - nur die Anzeige/`anlage.json`-Seite). Fix:
`baueLeitung()` baut jetzt pro Schrauben-Position eine **Haupt-Ader** (erster
Treffer von `findeAlleNetze()`) plus optional `ader.weitere` (Array
zusätzlicher Adern für dieselbe physische Klemme, z.B. `RCD1.o1`s zweite Ader
zu `N7`) - eine Schraube kann eben mehr als ein Kabel tragen ("wie bei einer
Astgabelung"), es entsteht keine zusätzliche Schraube. Auswirkungen:
- `schraube()` in `schaltkasten.js` setzt zusätzlich `data-netz-weitere`
  (kommagetrennte Netz-IDs) neben dem unveränderten `data-netz` (Haupt-Ader,
  rückwärtskompatibel zu allen bestehenden `data-netz="..."`-Selektoren in
  Tests).
- `Popup.zeige()` (`view/popup.js`) akzeptiert jetzt ein optionales `weitere`-
  Array (`{querschnitt, farbe}`-Paare) und zeigt mehrere Zeilen mit ` | `
  getrennt (z.B. `2.5 mm² · schwarz | 1.5 mm² · schwarz`), statt nur die
  Haupt-Ader zu zeigen und die zweite stillschweigend zu verschlucken.
- `controller/app.js`s `berechneRlowMesswert()` sammelt für jede Messspitze
  über `alleNetzeVonAder(ader)` alle Netz-IDs (Haupt-Ader + `weitere`) und
  probiert `findePfad()` für jede Kombination aus Schwarz-Netz × Blau-Netz -
  eine Messspitze an einer geteilten Schraube "sieht" damit alle dort
  geklemmten Adern gleichzeitig, genau wie ein echtes Messgerät.

Getestet in `test_generator.js` gegen den echten, eingecheckten Netzplan von
`testcase_01` (nicht gegen eine Temp-Fixture wie die übrigen Generator-Tests) -
die erwarteten Netz-IDs in den Assertions sind direkt aus
`testcase_01/netzplan.md` abgelesen. Deckt ab: einfache Kette (Einspeisung →
Endstelle SK1), die RCD1.o1-Verzweigung (Einspeisung → Endstelle SK2, anderer
Zweig als SK1), dass zwischen Netzen unterschiedlicher Funktion kein Pfad
gefunden wird, und die vollständige Knotenliste für `L1`.

**Pfad über eine Hutschienengrenze hinweg (testcase_03):** RCD1 (Hutschiene
H3) und RCD2 (Hutschiene H2) teilen sich laut `netzplan.md`-Annahme dasselbe
Einspeise-Netz N6 (analog zu testcase_02s "beide RCDs am selben Netz", siehe
oben) - ein Pfad zwischen einer Reihenklemme auf der RCD1-Seite und einer auf
der RCD2-Seite läuft folglich über diesen gemeinsamen Knoten und über die
physische Hutschienengrenze hinweg (`N25→N23→N20→N6→N10→N16→N33`). Getestet
in `test_generator.js` (`findePfad()` liefert exakt diese Kette) und in
`test_messgeraet.js` über die echte App (Messspitzen auf beiden
Reihenklemmen) - zusammen mit einem zusätzlichen Fehlertabellen-Eintrag auf
der RCD2-Seite (`N16 = 0,5Ω`, bewusst rund gewählt fürs manuelle Nachrechnen)
belegt das, dass `berechneWiderstand()` Fehler-Widerstände aus **beiden**
Zweigen korrekt aufsummiert (`R:0,75Ω`), nicht nur aus dem zuerst gefundenen.

**Ausgabedatei und Anbindung an RLOW: umgesetzt.** `generiereGraph(ordner)`
wird auch über die CLI von `generate_anlage.js` aufgerufen und schreibt
`graph_generated.json` (promotet zu `graph.json`, ein File pro Testcase,
analog zu `anlage.json`) - aber nur, wenn ein `netzplan.md` im Testcase-Ordner
existiert. `model/anlage.js` (`Anlage.ladeGraph(anlagePfad)`) lädt diese Datei
zur Laufzeit per `fetch` (Pfad wird aus dem `anlage.json`-Pfad abgeleitet,
`anlage.json` → `graph.json`; liefert `null`, wenn keine Datei existiert -
kein Fehler, da noch nicht jeder Testcase einen Netzplan hat). `model/pfad.js`
ist ein bewusst dupliziertes Browser-ES-Module-Gegenstück zu `findePfad()` aus
`generate_anlage.js` (Node/CommonJS) - keine gemeinsame Quelle, da das Projekt
keinen Build-Schritt hat (`index.html` lädt ES-Module direkt, `generate_
anlage.js` läuft unter Node/CommonJS); die Funktion ist klein genug (~20
Zeilen BFS), dass die Duplizierung einfacher ist als ein Bundler-Umweg.
`controller/app.js` nutzt beide zusammen für die RLOW-Live-Messung, siehe
"Messspitzen" unter `app.js` weiter unten. Schalterzustand und Fehlertabelle
sind inzwischen ebenfalls angebunden (siehe "Schalter" und "Fehlertabelle"
weiter unten). **Noch nicht umgesetzt:** PE-Teilgraph - siehe KONZEPT.md für
den geplanten Ablauf.

**Messgerät-Interaktionstests:** `tests/visuell/test_messgeraet.js` prüft die
▲/▼/◄►/Drehknopf-Logik aus `controller/app.js` - bewusst **kein** Pixel-Snapshot
wie bei `run_tests.js` (die Messgerät-Optik ändert sich noch zu oft dafür), sondern
gezielte Assertions auf den tatsächlich gerenderten Display-Text (`document.
querySelectorAll('#messgeraet svg text')`), während eine echte Playwright-Seite die
App per Klick auf die realen Buttons steuert (`getByText('▲')` usw. - dieselben
Selektoren, die während der Entwicklung schon für die Screenshot-Verifikation in
`docs/referenz/` verwendet wurden, jetzt als dauerhafte Regressionsprüfung statt
Wegwerf-Skripte). Deckt ab: Drehknopf-Zyklus, ◄►-Wrap-around, RLOW (Titel-Toggle
inkl. R+/R-, Widerstand-Floor bei `___Ω`), RISO (Spannungsliste geklemmt), ZI (LS-Typ/
Bemessungsstrom/Abschaltzeit geklemmt, Lim live neu berechnet, ΔU-Ansicht inkl.
geteilter Variablen), ZS (unabhängig von ZI, ZSrcd-Ansicht mit Std/Low-Toggle),
FI/RCD (Fehlerstrom/Typ geklemmt), sowie dass `setzeBearbeitungenZurueck()` bei
jedem Drehknopf-/ON-OFF-Klick wirklich alle bearbeiteten Werte zurücksetzt - auch
nach einem "Ausflug" zu einer anderen Funktion und zurück. Zusätzlich diverse
Tests für die RLOW-Graph-Messung (eigene Helfer
`neueSeiteMitTestcase(testcaseName)`, das direkt einschaltet, und
`rlowHauptwert(page)`, das den `R:`-Text ausliest) gegen `testcase_01`
(Messspitzen auf zusammenhängenden L1-Netzen, unterschiedliche Funktion,
nur eine Messspitze, Aus-/Wiedereinschalten setzt zurück, `ader.weitere`-
Verzweigung, Schalter-Unterbrechung, Fehlertabellen-Summe) und `testcase_04`
(mehrpolige Schalter über mehrere Funktionen hinweg) - siehe die
"Fehlertabelle"- und "Schalter"-Abschnitte weiter unten für die Details.
`npm test` führt dieses Skript zwischen `test_generator.js` und
`run_tests.js` aus.

---

## Model

### anlage.js
- Lädt die JSON-Konfigurationsdatei der Anlage
- Validiert die Struktur (Pflichtfelder, TE-Summe **pro Hutschiene**, RCD-Bemessung)
- Stellt die Anlage als Objekt bereit
- Berechnet TE-Breiten automatisch aus Typ und Poligkeit

```javascript
// Beispiel
const anlage = await Anlage.laden('anlagen/beispiel_eg.json');
const gruppe = anlage.hutschienen[0].gruppen[0];
const rcd = gruppe.rcd; // { typ: 'A', polig: 2, te: 2, ... }
```

### pruefung.js
- Hält den aktuellen Zustand der Prüfung
- Welche Phase ist aktiv (Vorbereitung / Besichtigen / Messen / ...)
- Welche Schritte sind abgehakt
- Welche Stufe ist aktiv (0-3)
- Wird lokal gespeichert (localStorage)

### protokoll.js
- Speichert alle Messwerte pro Stromkreis
- Zi / Zs, RPE, RISO, UB, tA, IA
- Bewertung (i.O. / n.i.O.)
- Wird lokal gespeichert

### regeln.js
- Grenzwerte nach VDE 0100-600
- Abschaltbedingungen (2/3-Methode)
- RCD-Auslösezeiten nach Typ
- Fehlerquellen #1-#14 als auslösbare Regeln

```javascript
// Beispiel
Regeln.prufeZs(zs, ls.char, ls.in); // → { ok: true/false, grenzwert: 1.92 }
Regeln.prufeRcd(ta, rcd.typ);        // → { ok: true/false, max_ms: 300 }
```

---

## View

### schaltkasten.js
- Rendert den Unterverteiler als SVG aus der Anlage-JSON
- Massstab: 1mm = 2px, 1TE = 36px, Geraet H = 180px
- Hutschiene mittig durch Geräte
- Reihenfolge: Reihenklemmen → RCD+LS Reihen → Hauptschalter+Klemmen

#### Schraube-Klick Event
Jede Schraube ist klickbar. Das Verhalten hängt vom **Messmodus** ab (siehe
"Messmodus" unter `controller/app.js` weiter unten) - `schraube()` selbst kennt
diesen Unterschied nicht, sie ruft bei jedem Klick immer denselben, von
`controller/app.js` übergebenen `onKlick(ader, ev.clientX, ev.clientY, kreis)`
auf (das vierte Argument `kreis` ist das DOM-Element des Schrauben-Kreises
selbst - siehe unten, wofür das gebraucht wird). Der Aufrufer entscheidet dann:

- **Messgerät aus (Normalmodus):** kleines Info-Popup erscheint mit
  Querschnitt (z.B. 2.5 mm²) und Kabelfarbe (z.B. schwarz). Der Bediener muss
  selbst herausfinden wohin das Kabel geht – das ist der Lerneffekt.
- **Messgerät an (Messmodus):** kein Popup, stattdessen wird eine
  **Messspitze** angelegt/entfernt (siehe "Messmodus" weiter unten).

```javascript
// Beispiel (vereinfacht, siehe controller/app.js für den echten Code)
SchaltkastenView.render(anlage, container, (ader, x, y, kreis) => {
  if (messgeraetZustand.an) {
    // Messspitze an "kreis" anlegen/entfernen, siehe unten
  } else {
    Popup.zeige({ querschnitt: ader.querschnitt_mm2 + ' mm²', farbe: ader.farbe }, x, y);
  }
});
```

#### Label-Position im Bauteil
`geraet()`s Typenschild-Text (z.B. "A 30mA", "B16", "25A") sitzt direkt unter
dem Header-Balken (`y: y + HEADER_H + 12`), nicht mehr vertikal mittig in der
ganzen Box wie ursprünglich - näher an der Typenschild-Position auf echten
Geräten, und macht in der Boxmitte Platz für das Schalter-Symbol (siehe
unten). Der Header-Balken selbst (`farben.header`, oben in der Box) bleibt
davon unberührt - bewusst getrennt vom Schalter-Symbol, keine Wiederverwendung.

#### Schalter-Symbol (`zeichneSchalter()`)
Zwei Teile: eine feste weiße Box (unverändert wie zuvor) und ein darin
klickbar rotierender **Hebel**.

**Box:** heller Kasten (`#f5f5f5`), Rand in `#555555` (dieselbe Grau-Farbe wie
der äußere Bauteil-Rand, `stroke: '#555555'` am Gehäuse-Rect in `geraet()`).

**Wichtige Design-Vorgabe (mehrfach im Verlauf bestätigt):** Die Box-Position
(`x`/`y`/`width`/`height`) ist **fix und bewegt sich nie**. Zwei frühere
Entwürfe wurden deshalb verworfen, bevor der jetzige Ansatz stand:
1. Die ganze Box wanderte beim Öffnen 40px nach unten
   (`SCHALTER_OFFEN_VERSATZ`) - falsch, weil die Box selbst wandern durfte.
2. Die Box blieb fest, aber ein Balken + drei Riffel-Striche innerhalb
   tauschten beim Klick die Seite durch direktes Verschieben der einzelnen
   `rect`/`line`-Elemente (kein Neu-Rendern des Schaltkastens nötig, da das
   die separat hinzugefügten Messspitzen-Overlays zerstört hätte) - technisch
   funktionierend, aber der User wollte stattdessen einen kompletten Neustart
   mit einer anderen Innen-Mechanik (Rotation statt Neupositionierung).

**Hebel (aktueller, bestätigter Stand):** orientiert an einer vom User
bereitgestellten Vorlage (`C:\Users\rembo\Documents\Classes\Pics\
hebelgeschlossen.svg`, Kopie/Ableitung als
`docs/referenz/hebel_beispiel_geschlossen.svg`/`hebel_beispiel_offen.svg`).
Eigener Rahmen (`stroke: '#222222'`) um Balken + drei Riffel-Linien, Innenfläche
`#dddddd`. Größe wird aus der Box-Größe abgeleitet, nicht fest verdrahtet:
- `hebelBreite = breite - 2 * SCHALTER_HEBEL_RAND` (`SCHALTER_HEBEL_RAND = 4`,
  Abstand zur Box-Kante links/rechts/oben)
- `hebelHoehe = SCHALTER_HOEHE / 2 - SCHALTER_HEBEL_RAND` - **maximal die
  halbe Boxhöhe**, das ist zwingend: der Hebel darf beim Umschalten (siehe
  unten) nie über die Box-Kante hinausragen.
- `hebelX = mitteX - hebelBreite / 2`, `hebelY = mitteY - hebelHoehe` - der
  Hebel füllt im geschlossenen Zustand (Default) exakt die **obere
  Boxhälfte**, seine untere Rahmenkante liegt exakt auf dem Box-Mittelpunkt
  (`mitteX`, `mitteY`).

**Klick-Rotation:** ein Klick auf die Box (`cursor: pointer` auf der äußeren
`<g>`) togglet eine lokale `geschlossen`-Variable und setzt/entfernt
`transform="rotate(180, mitteX, mitteY)"` auf die Hebel-`<g>`-Gruppe - eine
reine SVG-Rotation um den **Box-Mittelpunkt als Drehpunkt** (nicht um die
Hebel-eigene Mitte). Das ist der Grund, warum der Hebel selbst im
geschlossenen Zustand mit seiner unteren Kante exakt auf dem Box-Mittelpunkt
sitzt: nach der 180°-Drehung um genau diesen Punkt liegt seine (jetzt) obere
Kante wieder exakt dort, und der komplette Hebel liegt spiegelbildlich in der
unteren Boxhälfte - Größe/Form bleiben dabei exakt erhalten (reine Rotation,
keine Neupositionierung einzelner Elemente, kein Neu-Rendern des
Schaltkastens, Messspitzen-Overlays bleiben unberührt).

**Anbindung an den Verbindungsgraphen: umgesetzt** (für RLOW). `zeichneSchalter()`
bekommt jetzt einen `onKlick(geschlossen)`-Callback; `geraet()` reicht ihn
zusammen mit dem neuen `bauteilName`-Parameter durch
(`onKlick?.(geschlossen)` wird zu `(geschlossen) => onSchalterKlick?.
(bauteilName, geschlossen)`). `SchaltkastenView.render(anlage, container,
onSchraubeKlick, onSchalterKlick)` hat dafür ein viertes Argument bekommen;
die 3 `geraet()`-Aufrufstellen (RCD/LS/Hauptschalter) übergeben jeweils
`bauteilName: gruppe.rcd.name`/`ls.name`/`hs.name`.

Voraussetzung war ein neues `name`-Feld in `anlage.json`: `rcd`/`ls`/
`hauptsicherung` trugen bisher keinen Bauteilnamen (nur `hauptsicherung.typ`
enthielt ihn zufällig/ungenutzt) - `generate_anlage.js` schreibt ihn jetzt
explizit (`name: rcd.name`/`ls.name`/`hauptschalter.name`), analog zur
früheren `netz`-Feld-Ergänzung bei den Adern.

`controller/app.js`s `schalterUmschalten(bauteilName, geschlossen)`: iteriert
beim Klick über alle Funktions-Teilgraphen (`Object.keys(graph)`, also
`L1`/`L2`/`L3`/`N`) und setzt `kante.geschlossen = geschlossen` für jede Kante
mit `kante.bauteil === bauteilName` - bei einem mehrpoligen Bauteil (z.B.
4-poliges RCD) betrifft das mehrere Kanten in verschiedenen Teilgraphen
gleichzeitig, da alle denselben Bauteilnamen tragen. Mutiert das geladene
`graph`-Objekt direkt (keine separate Zustands-Map wie bei den Messspitzen -
`kante.geschlossen` genügt, `findePfad()` prüft es ohnehin schon). Ruft danach
`renderMessgeraet()` auf (RLOW ist kontinuierlich, zieht sofort nach).
**Bewusst nicht** in `setzeBearbeitungenZurueck()`/`entferneAlleMessspitzen()`
eingebunden - der Schalterzustand bleibt beim Aus-/Einschalten des Messgeräts
erhalten, anders als Messspitzen (explizite User-Vorgabe, verifiziert per
Test: LS1 öffnen → Messgerät aus/an → Messspitzen neu setzen → RLOW zeigt
weiterhin `___Ω`).

Tests in `test_messgeraet.js`: "Schalter: Öffnen von LS1 unterbricht eine
laufende RLOW-Messung" (öffnen → Platzhalter, wieder schließen → `0,60Ω`),
"Schalter: Zustand bleibt beim Aus-/Einschalten des Messgeräts erhalten", und
gegen testcase_04 (einziger Testcase mit mehrpoligen Bauteilen über mehrere
Funktionen hinweg - 3-poliger Hauptschalter, 4-poliges RCD): "Schalter:
4-poliges RCD1 unterbricht L1 UND L2 gleichzeitig" sowie "Schalter: 3-poliger
Hauptschalter unterbricht L1 und L3 gleichzeitig" - belegen, dass ein Klick
wirklich mehrere Kanten in verschiedenen Funktions-Teilgraphen (`L1`/`L2`/
`L3`) gleichzeitig umschaltet, nicht nur eine.

#### Programmatisches Umschalten (`schalterHandles`, Status: umgesetzt)

Bis hierhin konnte ein Hebel nur über den echten Mausklick auf die `<g>`
umschalten - `geschlossen` und der Rotations-`transform` lebten rein in der
Closure von `zeichneSchalter()`, ohne dass `controller/app.js` von außen
darauf zugreifen konnte. Grund für den Umbau: FI/RCD sollte nach einem
erfolgreichen TEST den gefundenen RCD automatisch auslösen (siehe
`fircdTestKlick()` unten) - das braucht einen Weg, denselben Zustandswechsel
programmatisch statt per Klick auszulösen.

- `zeichneSchalter(svg, mitteX, mitteY, breite, onKlick, initialGeschlossen = true)`:
  neuer fünfter Parameter, Default `true` (unverändertes Verhalten). Die
  Rotations-Logik (`if (geschlossen) hebel.removeAttribute('transform') else
  hebel.setAttribute('transform', ...)`) wurde in eine kleine interne
  `hebelAnwenden()`-Funktion extrahiert, einmal beim Zeichnen aufgerufen
  (damit `initialGeschlossen: false` sofort korrekt gezeichnet würde - aktuell
  nirgends genutzt, aber die zuvor stillschweigend immer-geschlossen
  gezeichnete Startposition war streng genommen falsch, sobald ein Testcase
  mal mit offenem Schalter starten sollte) und erneut im Klick-Handler.
  Rückgabewert ist jetzt ein Handle `{ setGeschlossen(neu) }`: no-op, wenn
  `neu === geschlossen` (kein Redraw/Callback ohne echte Zustandsänderung),
  sonst exakt derselbe Ablauf wie beim Klick-Handler (`geschlossen = neu`,
  `hebelAnwenden()`, `onKlick?.(geschlossen)`) - **ein Mausklick und ein
  programmatischer Aufruf laufen dadurch über denselben Callback-Pfad**, kein
  zweiter, paralleler Zustand.
- `geraet()`: neuer `schalterHandles`-Parameter (eine `Map`, optional) -
  wird nach dem `zeichneSchalter()`-Aufruf mit `schalterHandles?.set(bauteilName,
  handle)` befüllt, falls `schalterTyp` gesetzt ist. Die `breite`-Rückgabe von
  `geraet()` selbst blieb unverändert (die Aufrufer akkumulieren `gx +=
  geraet(...)` bzw. `hx = geraet(...)` für die Positionierung - eine
  Rückgabetyp-Änderung hier hätte das gebrochen, darum läuft das Handle über
  einen separaten, von außen hereingereichten Sammel-Parameter statt über den
  Rückgabewert).
- `SchaltkastenView.render(...)`: legt `const schalterHandles = new Map()`
  zu Beginn an, reicht sie an alle 3 `geraet()`-Aufrufstellen (RCD/LS/
  Hauptschalter) durch, und gibt am Ende statt nur `svg` jetzt
  `{ svg, schalterHandles }` zurück. Beide bisherigen Aufrufer angepasst:
  `controller/app.js` destrukturiert `const { svg: schaltkastenSvg,
  schalterHandles } = SchaltkastenView.render(...)`; `tests/visuell/
  run_tests.js` ignoriert den Rückgabewert ohnehin (`SchaltkastenView.render(
  anlage, container, () => {})` ohne Zuweisung), unverändert lauffähig.
- `fircdTestKlick()`: wird ein RCD gefunden (Ampel grün), zusätzlich
  `schalterHandles.get(rcd.name)?.setGeschlossen(false)` - öffnet dessen Hebel
  visuell UND (über den `onKlick`-Callback → `onSchalterKlick` →
  `schalterUmschalten(rcd.name, false)`) im Verbindungsgraphen, exakt wie ein
  echter Klick auf diesen Hebel. `schalterUmschalten()` rendert das Messgerät
  dabei bereits selbst einmal neu (Spannungsanzeige fällt sofort auf 0V, da
  der Pfad jetzt unterbrochen ist); der bestehende `renderMessgeraet()`-Aufruf
  am Ende von `fircdTestKlick()` rendert danach nochmal - redundant, aber
  harmlos, kein zusätzlicher Zustand involviert.

Test in `test_messgeraet.js`: "FI/RCD: erfolgreicher TEST öffnet automatisch
den Hebel des gefundenen RCD" (testcase_01) - Hebel-Transform vor TEST `null`
(geschlossen), nach TEST `rotate(180, 20, 340)` (RCD1s Box-Mittelpunkt,
offen); Spannungsanzeige fällt dabei auf `0V`, die übernommenen Messwerte
(`I:18,0mA` etc.) und die grüne Ampel bleiben trotzdem im Display stehen.

Größenformel (`schalterBreite(schalterTyp, teAnzahl)`), ausgehend von
`SCHALTER_BASISBREITE = 24` (Breite `W` beim 1-poligen LS, `SCHALTER_HOEHE =
36`):
- `schalterTyp: 'einfach'` (LS, Hauptschalter/Leistungsschalter) - Breite =
  `teAnzahl × W`, plus ab 3 Polen ein fester Zusatz pro Pol
  (`SCHALTER_ZUSATZ_PRO_POL_AB_3 = 6`, rein optisch nach User-Feedback -
  "3-poliger Leistungsschalter könnte ein Tick breiter sein"). 1- und
  2-polig bleiben dadurch exakt bei reiner linearer Skalierung (24px/48px),
  3-polig wird 72px + 6px = 78px statt reiner `3×W`. Horizontal **und**
  vertikal mittig im Bauteil (`GERAET_H / 2`). Beim 1-poligen LS (36px
  TE-Breite) bleibt dadurch beidseitig 6px Rand - kein Überlappen mit dem
  Bauteilrand, wie vom User gefordert.
- `schalterTyp: 'rcd'` - Breite = `teAnzahl × TE_PX - SCHALTER_RCD_RAND_LINKS
  (8px) - SCHALTER_RCD_RAND_RECHTS (40px)` - fester linker UND rechter Rand
  statt einer reinen `(teAnzahl - 1) × W`-Formel, damit der 2-polige Fall
  exakt bei `W` (24px) bleibt (User-Feedback: "perfekt, so lassen"), während
  der 4-polige Fall breiter wird als die ursprüngliche Formel (96px statt
  72px, User-Feedback: "kann breiter sein", linker Rand-Abstand aber
  unverändert gut). Vertikal mittig, horizontal nicht zentriert (links
  versetzt).

Alle 4 Testcase-`anlage.svg` wurden nach der Änderung neu generiert und
promotet (nur Label-`y` und die neuen Schalter-Symbol-Elemente als Diff), dann
nach User-Feedback zur Breite ein zweites Mal (nur die Breiten-Formel für 3+
Pole).

#### 3-poliger LS (`testcase_05`, Status: umgesetzt)

Verhält sich grafisch wie ein 4-poliges RCD: eine Schalter-Box, ein Hebel,
aber drei Ein- und drei Ausgangsschrauben statt einer. Da `geraet()` die
Schrauben bereits generisch über `teAnzahl` zeichnet und `schalterBreite()`
die Breite bereits generisch berechnet (siehe oben, beides schon für den
3-poligen Hauptschalter aus testcase_04 gebaut), sowie die Graph-Kantenbildung
(`kantenFuerFunktion()`) bereits generisch über `bauteil.pole` läuft, brauchte
`view/schaltkasten.js` **keine** Änderung. `TE_TABELLE['LS-3']`
(`generate_anlage.js`) war bereits vorhanden, nur ungenutzt.

Die eigentliche Lücke war der Gruppe→Stromkreis→LS-Baustein in
`generate_anlage.js` (Zeilen ~459-530 vor der Änderung): er ging von genau
einer Phase pro Stromkreis aus (`phase` als einzelner String, verwendet für
`ls.eingang/ausgang`, Endstelle-Pin-Adern und `reihenklemmen_eingang`). Wurde
auf ein `phasen`-Array verallgemeinert (`for (let i = 1; i <= (ls.pole ?? 1);
i++) { ... funktion aus Netz von ls.name.i${i} ... }`, ein Eintrag je Pol des
LS, gelesen aus dem tatsächlich verdrahteten Netz statt angenommen). Daraus
folgen drei Konventionen:

- **Reihenklemmen:** bewusst **keine** neue, verbreiterte
  "3-Phasen-Reihenklemme" als eigener Bauteil-Typ (explizite User-Entscheidung:
  "tendenziell zusammenpacken, als wie bei testcase_04"), sondern drei
  separate, normale einphasige Reihenklemmen, benannt `Reihenklemme_L1_<SK>`/
  `_L2_<SK>`/`_L3_<SK>` (Suffix nur bei `phasen.length > 1` - ein normaler
  einphasiger Stromkreis bleibt bei `Reihenklemme_L_<SK>`, unverändert).
  Dadurch wird `reihenklemmen_eingang.l` in `anlage.json` **immer** ein Array
  (vorher ein einzelnes Objekt) - ein 1-elementiges Array beim einphasigen
  Regelfall, ein Eintrag pro Phase beim mehrpoligen LS. `view/schaltkasten.js`s
  Reihe-1-Rendering (Reihenklemmen) wurde entsprechend von "immer genau eine
  L-Klemme zeichnen" auf eine Schleife über `adern.filter(a =>
  a.funktion.startsWith('L'))` umgebaut - für alle bestehenden 1-phasigen
  Testcases verhaltensgleich (Schleife mit genau einem Element), da
  `lEingangListe[i]` bei fehlendem `reihenklemmen_eingang.l[i]` auf
  `lAusgang` zurückfällt.
- **Endstelle-Pins:** von der festen `i1`=Phase/`i2`=N/`i3`=PE-Konvention auf
  eine dynamische `[...phasen, 'N', 'PE']`-Indizierung verallgemeinert (`i1`
  bis `iN` je Phase, danach N, danach PE) - bei drei Phasen `i1`=L1, `i2`=L2,
  `i3`=L3, `i4`=N, `i5`=PE.
- **`ls.polig`/`ls.te`** aus `ls.pole` bzw. `TE_TABELLE['LS-'+ls.pole]`,
  analog zum Hauptschalter.

`testcase_05` (Hauptschalter Pole=3, RCD1 Pole=4, LS1 Pole=3, Endstelle
`Drehstromsteckdose`) verwendet bewusst dieselbe Netz-Nummerierung und
dieselben Fehlertabellen-Werte wie testcase_04s drei einpolige LS (N20-N22
RCD1-Ausgang, N24-N26 LS1-Ausgang, N27/N31/N34 Endstelle L1/L2/L3, N28
Endstelle N, N29 Endstelle PE) - dadurch liefert ZS für L1/L2/L3 exakt
dieselben Werte wie testcase_04s SK1/SK2/SK3 (Z:0,54Ω/Isc:383,3A,
Z:0,67Ω/Isc:309,0A, Z:0,63Ω/Isc:328,6A), was als Korrektheits-Beleg diente
statt neue, unabhängig zu verifizierende Werte zu erfinden. Ursprünglich
war hier `Festanschluss` (ohne Platzierungstabelle) gewählt worden, um die
damals noch nicht gebaute Drehstromsteckdosen-Vorlage nicht
vorauszusetzen - nach deren Fertigstellung (siehe "steckdosen.js" unten)
wurde auf `Drehstromsteckdose` mit eigener `## Steckdosen (Platzierung)`-
Sektion umgestellt.

**Rückwärtskompatibilität:** die vier bestehenden Testcases (01-04) wurden mit
`generate_anlage.js` neu generiert und `anlage.json`/`graph.json` ersetzt -
einziger Diff war die neue Array-Form von `reihenklemmen_eingang.l`, keine
Verhaltensänderung (per Diff und vollem `npm test`-Lauf bestätigt).

**Behobener Bug (User-gemeldet, 2026-07-24): RCD1s rechte Schrauben (L2/L3/N)
in `testcase_05` nicht anklickbar.** Ein vorgeschaltetes RCD bekommt seine
Eingangs-/Ausgangsadern über `rcdFunktionen` in der Gruppen-Konstruktion
(`baueLeitung(netze, rcd.name, 'i'/'o', rcdFunktionen)`), zusammengesetzt aus
`vorkommendePhasen`:
```js
const vorkommendePhasen = PHASEN_REIHENFOLGE.filter((p) =>
  stromkreiseDerGruppe.some((sk) => sk.phasen[0] === p)  // Bug: nur Index 0
);
```
Korrekt für testcase_04 (drei SEPARATE einphasige Stromkreise auf einem
4-poligen RCD, jeder `sk.phasen` ein 1-elementiges Array), falsch für
testcase_05s Gruppe G1 (EIN dreiphasiger 3-poliger LS1, `sk.phasen = ['L1',
'L2', 'L3']` als ganzes Array in einem einzigen Stromkreis - `sk.phasen[0]`
liefert immer nur `'L1'`, egal wie viele Phasen der Stromkreis tatsächlich
hat). `rcdFunktionen` wurde dadurch nur `['L1', 'N']` statt `['L1', 'L2',
'L3', 'N']`, RCD1 bekam entsprechend nur eine Eingangs-/Ausgangsader.
Sichtbare Folge: `geraet()` zeichnet pro `teAnzahl`-Spalte eine Schraube mit
`adernEingang?.[i]`/`adernAusgang?.[i]` (siehe oben) - bei RCD1 (4 TE) und
nur einem Ader-Array-Element blieben Spalte 2-4 (L2/L3/N) mit `ader ===
undefined`. `schraube()` (`view/schaltkasten.js`) hängt ohne `ader` KEINEN
Klick-Handler an (`if (ader) { kreis.style.cursor = 'pointer'; ... }`) - die
Kreise wurden weiterhin gezeichnet (grau, `fill:#888888`), waren aber tot.
Der Verbindungsgraph selbst (`kantenFuerFunktion()`, unabhängig von
`rcdFunktionen`, läuft direkt über `GRAPH_FUNKTIONEN`/`bauteil.pole`) war
nicht betroffen - reiner Rendering-/Bedienbarkeits-Bug, RLOW/RISO/ZI/ZS über
diese Adern hätten schon vorher korrekt funktioniert, wenn man sie
programmatisch angesprochen hätte, nur der Mausklick fehlte. Fix:
`sk.phasen.includes(p)` statt `sk.phasen[0] === p`. `testcase_05` und
`testcase_06` neu generiert und promotet (`testcase_06`s einziger Diff: das
im Code ungenutzte `gruppe.phase`-Feld, dort hat G1 kein RCD, keine
sichtbare Auswirkung); `testcase_05`s `anlage.svg` neu gerendert (6 neue
klickbare Schrauben-Kreise, `data-netz`/`cursor:pointer` +6 je Snapshot). 2
neue Regressionstests: `test_generator.js` prüft
`rcd.eingang.leitung.adern.map(a => a.funktion)` direkt auf `['L1', 'L2',
'L3', 'N']`; `test_messgeraet.js` platziert Messspitzen live auf RCD1s
L3-Spalte (vorher unklickbar) und bestätigt `R:0,41Ω` (Fehlertabelle-Eintrag
N22).

**Ausführlicher End-zu-End-Test für den kompletten L2-Pfad (User-Vorgabe,
direkt im Anschluss):** ein weiterer Test in `test_messgeraet.js` deckt
denselben Pfad ab, den der Bugfix betraf, diesmal über den GESAMTEN Weg
statt nur eine Ader-Spalte - Schwarz auf der Drehstromsteckdose (L2), Blau
auf Hauptschalter-Eingang L2 (`N7`, direkt hinter der Einspeisung).
Fehlertabelle-Summe über RCD1-Ausgang L2 (`N21`, 0,19Ω) + LS1-Ausgang L2
(`N25`, 0,34Ω) = `0,53Ω`. Danach wird JEDER Schalter auf diesem Pfad einzeln
geöffnet und wieder geschlossen (Hauptschalter → RCD1 → LS1/B16) - Messwert
muss dabei jedes Mal exakt auf `R:---Ω` fallen und wieder auf `R:0,53Ω`
zurückkehren. Zuletzt dieselbe Probe mit dem Schraubendreher an RCD1s
L2-Eingangsschraube (`N10`) statt einem Schalter-Klick - lösen/
wiedereindrehen verhält sich identisch (kappt/schließt dieselbe Kante, siehe
"Schrauben lösen" oben). Neuer Test-Helper `findeSchalterHandleNaheBauteil()`
in `test_messgeraet.js` (identisch zum gleichnamigen Helfer in
`test_schraubendreher.js` - findet einen Schalter-Hebel über die Nähe zu
einer `data-bauteil`-Schraube desselben Geräts, da der Hebel selbst kein
solches Attribut trägt). Direkt im Anschluss derselbe Test nochmal mit L3
statt L2 (User-Vorgabe) - andere Fehlertabellen-Werte (RCD1-Ausgang L3
`N22`=0,41Ω + LS1-Ausgang L3 `N26`=0,08Ω = `0,49Ω`, statt `0,53Ω` bei L2),
sonst identischer Ablauf (Hauptschalter → RCD1 → LS1 → Schraubendreher an
RCD1s L3-Eingang `N11`).

**Noch ein Test, diesmal mit N statt L2/L3 (User-Vorgabe, direkt im
Anschluss):** Schwarz auf der Drehstromsteckdose (N), Blau auf N-Klemme
unten (Ausgang, `N12`) - `R:0,00Ω` (KEINE Fehlertabellen-Einträge auf dem
N-Pfad von SK1, anders als bei L2/L3). Diesmal AUSDRÜCKLICH NUR RCD1
getestet, kein Hauptschalter/LS1 - beide schalten die N-Ader gar nicht
(Hauptschalter ist 3-polig ohne eigenen N-Pol, LS1 ist ein normaler LS ohne
N-Schaltung, nur ein AFDD-Kombigerät würde N selbst schalten) - RCD1 ist
also der EINZIGE Schalter auf diesem Pfad. Zusätzlich wird diesmal RCD1s
AUSGANGS- statt Eingangsschraube gelöst (`N23` statt `N12`) - Eingang und
Ausgang kappen dieselbe Kante, Ergebnis identisch.

**BUGFIX im Test-Helper selbst (User-gemeldet über einen scheinbar
funktionierenden, aber tatsächlich falsch testenden Fall, 2026-07-24):**
`findeSchalterHandleNaheBauteil()` verglich ursprünglich nur die
HORIZONTALE Distanz (`Math.abs(cx1 - cx2)`), nicht die volle 2D-Position.
In testcase_05 hat das für `bauteilName: 'RCD1'` fälschlich den
Hauptschalter-Hebel (letzte Reihe) gefunden statt RCD1s eigenem (erste
Hutschienen-Reihe) - beide Geräte stehen jeweils als erstes in ihrer Reihe
und haben deshalb einen ähnlichen X-Mittelpunkt, die Y-Koordinate (andere
Reihe) wurde komplett ignoriert. Besonders tückisch: die bereits
bestehenden L2/L3-Pfad-Tests UND der ältere Schraubendreher/Schalter-
Konflikt-Test in `test_schraubendreher.js` (testcase_01) waren davon
EBENFALLS betroffen, liefen aber trotzdem grün durch, weil der
fälschlicherweise angeklickte Hauptschalter/Leistungsschalter in beiden
Fällen ZUFÄLLIG auch auf dem gemessenen Pfad liegt (weiter stromaufwärts als
das eigentlich gemeinte Bauteil) - das Öffnen des falschen Schalters
unterbricht die Messung also ebenso, ohne dass der Test das eigentlich
adressierte Bauteil (RCD1) je berührt hätte. Erst der neue N-Pfad-Test
unten (bewusst OHNE Hauptschalter auf dem Pfad, siehe dort) deckte die
Verwechslung auf, weil dort kein "zufällig auch richtiger" Ersatz-Schalter
mehr vorhanden war. Fix: volle Euklidische Distanz (`Math.hypot(dx, dy)`)
statt nur `Math.abs(dx)` - der Zeilenabstand im Schaltkasten ist immer
deutlich größer als jede zufällige X-Koinzidenz zwischen Geräten
verschiedener Reihen, macht die Zuordnung damit robust. In BEIDEN
Testdateien (`test_messgeraet.js` und `test_schraubendreher.js`) behoben;
alle vorher betroffenen Tests liefen mit dem korrigierten Helfer erneut
durch (jetzt tatsächlich gegen das richtige Bauteil, nicht nur zufällig
richtig). **Lektion:** ein Testhelfer, der ein UI-Element über räumliche
Nähe statt über ein robustes Attribut identifiziert, kann in einer
komplexeren Anlage (mehr Zeilen, mehr Geräte) das falsche Element treffen,
OHNE dass ein Test das bemerkt, solange das falsch getroffene Element
zufällig einen ähnlich beobachtbaren Effekt hat - eine grüne Testsuite
beweist hier nicht automatisch, dass der Test das Richtige geprüft hat.

**Noch ein Test, diesmal Gruppe G2 statt G1 (User-Vorgabe, direkt im
Anschluss, mit dem korrigierten Helper):** Schwarz auf der MITTLEREN
Steckdose (SK2, hinter RCD2 + LS2/AFDD statt RCD1 + LS1), Blau auf
L1-Klemme unten (Ausgang, `N6` - dieselbe Netz-ID wie Hauptschalter-Eingang
L1, siehe "3-poliger LS" oben). Pfad: `N6` → `N9` (Hauptschalter) → `N60`
(RCD2-Ausgang L1, LS2-Zweig) → `N64` (LS2-Ausgang L1) → `N68`
(SK2-Endstelle) = `0,53Ω` (zufällig derselbe Zahlenwert wie beim L2-Test
oben, andere Fehlertabellen-Kombination, kein Zusammenhang). Diesmal
AUSDRÜCKLICH NUR RCD2 und LS2 (AFDD) getestet, kein Hauptschalter (User-
Vorgabe "alle Hebel müssen geschlossen sein"). Technische Besonderheit:
RCD2 hat wegen der geteilten Ausgangsschraube (RCD2.o1 speist LS2 UND LS3
gemeinsam, siehe KONZEPT.md "AFDD") ZWEI L1-Kanten im Graphen - zum
Zeitpunkt dieses Tests matchte `findeSchraubenKante()` (Singular, noch VOR
dem weiter unten dokumentierten Bugfix) rein über `data-bauteil`+Funktion
und fand für JEDE der beiden RCD2-L1-Schrauben (Eingang UND Ausgang)
dieselbe ERSTE Kante im Array - verifiziert, dass das zufällig genau die
LS2-relevante ist (passend zur gemessenen Steckdose). Genau dieses
`.find()`-Verhalten stellte sich beim direkt anschließenden SK3-Test als
Bug heraus (siehe "Behobener Bug ... geteilte Schraube" weiter unten) - die
hier beschriebenen Schraubentests für SK2 blieben nach dem Fix unverändert
korrekt, da eine `.filter()`-Antwort mit nur einem zufällig richtigen
Treffer sich nach außen identisch verhält wie die alte `.find()`-Antwort.
Schraubendreher-Teil deckt beide RCD2-Schrauben ab: erst unten (Ausgang,
`N60`) lösen, nach Wiedereindrehen dann oben (Eingang, `N9`) lösen - beide
kappen dieselbe Kante, Ergebnis identisch.

**3-poliger LS ohne RCD (`testcase_06`, Status: umgesetzt) - Bugfix in
`generate_anlage.js`:** eine Gruppe kann komplett ohne RCD-Mitglied sein
(z.B. ein LS direkt hinter der Hauptsicherung). Die Gruppen-Konstruktion
(`const rcd = mitglieder.find(b => b.name.startsWith('RCD'))`) lieferte in
diesem Fall `undefined`, und der anschließende ungeprüfte Zugriff
(`rcd.name`, `rcd.typ`, ... im zurückgegebenen Gruppen-Objekt) warf einen
TypeError - `view/schaltkasten.js` (`if (gruppe.rcd) {...}`, siehe
"Schalter (LS, RCD, Hauptschalter)" oben) hatte diesen Fall bereits
vorgesehen, nur der Generator-Pfad fehlte und wurde nie durchlaufen (alle
bisherigen Testcases hatten in jeder Gruppe ein RCD). Fix: `rcd: rcd ? {
...} : null` - der komplette `rcd`-Objektaufbau wird nur noch ausgeführt,
wenn ein RCD-Mitglied existiert. Zusätzlich wurde `_tabelle` (bestimmt, auf
welcher Hutschiene die Gruppe landet) von `bauteilTabelle[rcd.name]` auf
`[...tabellenDerGruppe][0]` umgestellt - `tabellenDerGruppe` wird ohnehin
schon über ALLE Gruppen-Mitglieder gebildet (für die
Mehrere-Hutschienen-Validierung, siehe oben), funktioniert also unabhängig
davon, ob ein RCD existiert. `testcase_06` ist strukturell identisch zu
`testcase_05`, nur hängt LS1 direkt an den Hauptschalter-Ausgängen statt an
einem RCD-Ausgang - die Fehlertabelle sitzt dadurch nur noch auf einer
Stufe (LS1-Ausgang) statt zwei.

**Zweite Gruppe G2 (RCD2, 2-polig, + LS2/LS3, je 1-polig) auf derselben
Hutschiene wie G1:** ein normaler einphasiger Fall (analog `testcase_01`,
1 RCD + 2 LS), zusätzlich in `testcase_06` ergänzt, um zu belegen, dass
eine RCD-lose Gruppe (G1) und eine Gruppe mit RCD (G2) problemlos
nebeneinander auf derselben Hutschiene existieren können - **keine
Code-Änderung nötig**, `generate_anlage.js`s `gruppen`-Konstruktion ist
bereits generisch über `mitglieder.filter(b => b.name.startsWith('LS'))`
pro Gruppen-ID, unabhängig davon, wie viele andere Gruppen auf derselben
Hutschiene existieren. RCD2 ist 2-polig (L1+N) - kein neuer Bauteil-Fall,
`TE_TABELLE['RCD-2']` wird bereits in `testcase_01` verwendet. RCD2 zapft
denselben Hauptschalter-Ausgang (N9, L1) und dieselbe ungeschaltete N-Ader
(N12) an wie LS1 - zwei Bauteile am selben Ausgangspin, analog testcase_01
Annahme 2 (RCD1.o1 speist dort ebenfalls zwei LS über getrennte
Ausgangsadern). RCD2.o1 verzweigt zu LS2 UND LS3 (16A/10A), RCD2.o2 (N)
versorgt beide Stromkreise gemeinsam über dieselbe Ader (analog testcase_01
Annahme 3). LS2/LS3 speisen SK2 (Steckdose) bzw. SK3 (Lichtauslass) mit je
einer eigenen L-/N-/PE-Reihenklemme auf derselben obersten Hutschiene wie
SK1s Reihenklemmen - PE über den lokalen Hutschienen-Bond statt einer
eigenen Zubringerader (analog testcase_01 Annahme 4).

**Nachträglich ergänzt:** zwei weitere Fehlertabellen-Einträge (N46=0,13Ω
auf dem N-Leiter zur Steckdose SK2, N48=0,19Ω auf dem L-Leiter zur
3-poligen Anschlussdose SK3 - reiner `graph.json`-Diff, `anlage.json`
unverändert) sowie eine Änderung von RCD2s Auslösewerten in `bauteile.md`
(`tA` 22→21ms, `iA` 18→24mA, `uB` 1→0,9V - reiner Datenwert, kein
Code-Fix, `anlage.json`-Diff betrifft nur diese drei Felder im
`rcd`-Objekt).

Getestet in `test_generator.js` (8 Tests: Graph-Kanten des 3-poligen LS1
- drei separate Kanten L1/L2/L3, keine in N; Fehlertabellen-Summe pro Phase
gegen testcase_04 verglichen; `anlage.json`-Form von testcase_05 - ein
Stromkreis, `ls.polig=3`, drei Reihenklemmen-Eingangs-Adern;
Rückwärtskompatibilität - testcase_01-04s `reihenklemmen_eingang.l` bleibt ein
1-elementiges Array; testcase_06s `gruppe.rcd === null` ohne Absturz; LS1
direkt am Hauptschalter ohne RCD-Kante; Fehlertabellen-Summe ohne RCD-Anteil;
Gruppe G2s RCD2 verzweigt korrekt vom selben Hauptschalter-Ausgang wie LS1,
mit zwei Ausgangskanten zu LS2/LS3) und `test_messgeraet.js` (16 Tests:
ZS-Messwerte für L1/L2/L3 gegen testcase_04 verglichen; der 3-polige LS1
wird als **eine** 78px breite Schalter-Box gerendert, nicht drei einzelne;
testcase_06s ZS-Werte L1/L2/L3 ohne RCD-Anteil; FI/RCD findet auf Gruppe G1
keinen RCD - TEST bleibt wirkungslos, Ampel rot; Gruppe G1 hat keine eigene
RCD-Box, während Gruppe G2 daneben genau 5 Schalter-Boxen zeigt: LS1 (78px)
+ RCD2/LS2/LS3 (je 24px) in Reihe 2, plus der unveränderte Hauptschalter in
der letzten Reihe; FI/RCD über die Steckdose SK2 selbst gemessen (Schwarz
auf L links, Blau auf N rechts, Grün auf PE, siehe `zeichneSteckdose()`)
findet RCD2 und übernimmt dessen aktuelle Auslösewerte `I:24,0mA`/
`Uci:0,9V`/`t:21,0ms`; ZI über dieselben Steckdose-Kontakte summiert L- UND
N-Fehlertabelle korrekt zu `Z:0,27Ω`/`Isc:766,7A`, obwohl nur der N-Pfad
einen Eintrag trägt - belegt, dass der leere L-Pfad-Beitrag als 0 statt als
Fehler behandelt wird; ZS über dieselben Kontakte ignoriert bewusst den
N-Pfad und zeigt nur die reine Vorimpedanz - `Z:0,14Ω`/`Isc:1478,6A`,
Ampel grün; V~ über dieselben Kontakte mit ECHTEN Rollen (anders als der
400V-Test mit drei verschiedenen Außenleitern weiter unten) zeigt
`Uln:230V`/`Ulpe:230V`/`Unpe:0V` - N und PE liegen im gesunden Stromkreis
auf demselben Potential -, und fällt nach Öffnen von LS2 (dem ersten LS
nach RCD2, versorgt SK2 selbst) komplett auf `0V`/`0V`/`0V` zurück; V~
GERÄTEÜBERGREIFEND - Schwarz auf dem schwarzen (L-)Kontakt der 3-poligen
Anschlussdose SK3 (siehe `KLEMMEN`-Array in `view/steckdosen.js`:
N/blau bei -90°, L/schwarz bei 30°, PE/grün bei 150°), Blau/Grün bleiben
auf der Steckdose SK2 - liefert dieselben Werte (beide Stromkreise teilen
sich denselben N-Pfad über `RCD2.o2`), fällt nach Öffnen von LS3 - dem
zweiten LS nach RCD2, versorgt SK3 - ebenfalls komplett auf 0V; dieselbe
geräteübergreifende Sondenplatzierung auf FI/RCD findet ebenfalls RCD2,
übernimmt `I:24,0mA`/`Uci:0,9V`/`t:21,0ms` und öffnet nach erfolgreichem
TEST automatisch dessen Hebel - die Spannung fällt dadurch auf 0V, Werte
und grüne Ampel bleiben stehen, analog dem bereits bestehenden
testcase_01-Test; und FI/RCD mit DREI verschiedenen Geräten gleichzeitig
(Schwarz auf SK3, Blau auf SK1s N-Kontakt, Grün auf SK2s PE) findet
ebenfalls RCD2 - belegt, dass die RCD-Suche ausschließlich über den Pfad
der schwarzen L-Sonde läuft, Blau/Grün nur auf korrekt platziert geprüft
werden - und öffnet den RCD2-Hebel sichtbar, `transform`-Attribut vorher
`null` (geschlossen), danach `rotate(180, ...)` (offen)).

**AFDD ("LS mit AFDD"-Kombigerät, `testcase_05` Gruppe G2, Status:
umgesetzt):** kein eigenes Bauteil, sondern ein Flag `ls.afdd` auf einem
normalen 2-poligen LS (`bauteile.md`-Spalte `AFDD` = `ja`, geparst in
`parseBauteile()`). Baulich wie ein 2-poliger RCD - `view/schaltkasten.js`
zeichnet dieselbe Schalter-Bauform (`schalterTyp: ls.afdd ? 'rcd' :
'einfach'`, kein neuer Formel-Zweig) mit zweizeiliger Aufschrift (`geraet()`s
`label`-Parameter akzeptiert jetzt String ODER Array, ein `<tspan dy="10">`
pro Zeile). Elektrisch ein normaler 2-poliger LS (L+N geschaltet, generische
Graph-Kantenbildung über `bauteil.pole` unverändert). Einzige Code-Änderung
in `generate_anlage.js`: die `phasen`-Herleitung pro Stromkreis zählt bei
`ls.afdd` nur `i1` als L-Phase (nicht jeden Pol wie bei einem normalen
mehrpoligen LS, siehe "3-poliger LS" oben) - der N-Pol wird wie beim RCD
separat behandelt (`lsFunktionen = [...phasen, 'N']` für `ls.eingang`/
`ausgang`), sonst hätte `[...phasen, 'N', 'PE']` (Endstelle-Pins) ein
doppeltes N erzeugt. Verdrahtungsunterschied zu `testcase_06`s normalem
1-poligen LS: RCD2.o1 (L) UND RCD2.o2 (N) verzweigen hier je auf zwei
separate Ausgangsadern (eine pro AFDD-LS), weil der AFDD-LS N selbst
schaltet statt ihn durchzureichen.

Rückwärtskompatibilität: alle sechs Testcases neu generiert - einziger Diff
war `ls.afdd: false` (neues Feld) und die `<tspan>`-Hülle um bestehende
einzeilige Labels (identischer `textContent`, per SVG-Diff gegen die
`anlage.svg`-Referenzbilder bestätigt).

**Nachträglich ergänzt (direkt im Anschluss, alles User-Vorgaben, reine
Daten-/Darstellungsänderungen ohne neuen Code-Pfad):**
1. `testcase_05`s RCD2 von Typ A auf Typ B umgestellt (`bauteile.md`, Spalte
   `Typ/Charakteristik`) - Fehlerstrom blieb bei 30mA. Reiner
   `anlage.json`-Diff (`rcd.typ`), `graph.json` unverändert.
2. RCD-Beschriftung auf allen Testcases zweizeilig gemacht: Typ+Fehlerstrom
   (z.B. "A 30mA"), darunter der Nennstrom (`nennstrom_a`, z.B. "40A") -
   reale RCDs sind immer mit beiden Werten beschriftet. Nutzt denselben
   Array-Label-Mechanismus wie oben beim AFDD-LS beschrieben (`label:
   [${rcd.typ} ${rcd.in_ma}mA, ${rcd.nennstrom_a}A]` statt eines einzelnen
   Strings) - `nennstrom_a` stand schon vorher in jeder `anlage.json`, keine
   Datenmodell-Änderung nötig. Alle sechs `anlage.svg`-Snapshots neu
   gerendert (reine Optik, `anlage.json`/`graph.json` unverändert, kein
   Test hardcodete den alten einzeiligen RCD-Labeltext).
3. Ein weiterer Fehlertabellen-Eintrag auf `N67` (LS3.o2 →
   Reihenklemme_N_SK3.i1, `0,07Ω`) - anders als bei der L-Ader (je ein Wert
   vor UND nach dem Bauteil) bewusst nur auf EINER der beiden N-Adern
   (`N63`, LS3s N-Eingang, bleibt ohne Eintrag). Reiner `graph.json`-Diff.
4. Fünf neue Messungs-Testcases für Gruppe G2 (alle User-vorgegeben, per
   throwaway-Playwright-Skript verifiziert): V~ geräteübergreifend (Grün auf
   PE der Drehstromsteckdose, Schwarz auf SK2s L1, Blau auf SK3s N ->
   `Uln:230V`/`Ulpe:230V`/`Unpe:0V`); FI/RCD geräteübergreifend (Blau auf der
   Drehstromsteckdose-N, Schwarz auf SK2, Grün auf SK3s PE -> findet RCD2,
   übernimmt dessen Auslösewerte, öffnet den Hebel, Pfeil-Kasten wird
   durchgestrichen); RLOW direkt über LS3s L-Ader (Eingang oben links,
   Ausgang unten links -> `0,43Ω` aus LS3s eigener Fehlertabelle,
   Platzhalter sobald der Hebel offen ist); RLOW über LS3s N-Ader (`0,07Ω`,
   nur ein Fehlertabellen-Eintrag auf der Ausgangsseite) sowie dieselbe
   Messung mit vertauschter Sondenfarbreihenfolge (RLOW ist symmetrisch,
   liefert denselben Wert).

Getestet in `test_generator.js` (4 Tests: LS2/LS3 als 2-polige AFDD-Kombigeräte mit
weiterhin 1-elementigem `sk.phasen`, `ls.afdd` korrekt gesetzt, L+N auf den
LS-Ein-/Ausgangsadern, RCD2 mit je zwei Ausgangskanten auf L1 UND N,
Fehlertabellen-Summe über RCD2→LS2/LS3) und `test_messgeraet.js` (6 Tests: 6 statt 3
Schalter-Boxen in testcase_05, RCD2/LS2/LS3 mit identischer 24px-Bauform,
zweizeiliges Label "B20"/"AFDD" bzw. "B16"/"AFDD"; RLOW direkt über LS3 auf
der L-Ader mit Hebel-Platzhalter-Probe, RLOW über LS3s N-Ader inkl.
vertauschter Sondenreihenfolge; FI/RCD und V~ jeweils geräteübergreifend über
Drehstromsteckdose + beide neuen Steckdosen SK2/SK3).

### messgeraet.js
- Rendert das Messgerät (beschriftet als "INSTALLATIONSTESTER", Vorbild BENNING IT 130) als eigene SVG-Komponente, genau wie
  `schaltkasten.js` per `document.createElementNS` aus einzelnen DOM-Elementen
  aufgebaut (kein eingebettetes Bild) – Vorlage ist `docs/referenz/messgeraet_mockup.svg`.
- **Skalierung:** internes Koordinatensystem bleibt `viewBox="0 0 640 280"` (vom
  Mockup übernommen, alle Elementpositionen beziehen sich darauf); die *angezeigte*
  Größe wird separat über `width`/`height` auf die reale Gerätebreite (230mm) im
  selben Maßstab wie der Schaltkasten (1mm = 2px → 460px) herunterskaliert.
- **Datengetrieben pro Drehknopf-Stellung:** `DREHKNOPF_POSITIONEN` trägt zu jeder
  Messfunktion (RLOW/RISO/ZI/ZS/FI-RCD/V~) Label, Winkel am Drehknopf, sowie
  zusätzliche Anzeigefelder (Titel, Aufbau des Hauptmesswerts, Messpunkte-Muster,
  `titelWerte` für ein oder mehrere Werte rechts neben dem Titel, optional
  `nebenwertLinks`/`nebenwertRechts` über dem unteren Strich, ggf. Referenz-LS-Werte
  für ZI/ZS, ggf. Fehlerstrom/Typ für FI/RCD) – nur eingetragen, sobald gegen die
  KONZEPT.md-Tabelle ("Display" → "Anzeige") geprüft (Stand: RLOW, RISO, ZI, ZS,
  FI/RCD). `zustandFuerFunktion(funktion, an)` baut daraus einen fertigen
  Anzeigezustand. Der große zentrale Hauptmesswert zeigt vor einem TEST-Klick
  `---` (bei FI/RCD `___`, da dort mehrere Platzhalter gleichzeitig sichtbar
  sind: Hauptwert `I:___mA` plus `Uci:___V`/`t:___ms` unten – `___` hebt sich
  klarer vom umgebenden Strich-Layout ab); kleinere Werte neben dem Titel (z.B.
  RLOW: kalibrierter Widerstand; RISO: Messspannung; ZI/ZS: LS-Typ/
  Bemessungsstrom/Abschaltzeit; FI/RCD: Fehlerstrom/Typ) können dagegen schon
  vorher als Platzhalter erscheinen. Bei ZI/ZS wird zusätzlich `Lim`
  (Mindestauslösestrom) automatisch aus LS-Typ **und** Bemessungsstrom berechnet:
  `Lim = Faktor(lsTyp) × Bemessungsstrom` (`LIM_FAKTOR_NACH_LS_TYP` und
  `berechneLim()` in `model/abschaltbedingung.js`, seit sim-g0o gemeinsam mit
  dem Fahrplan-Generator, der dort auch die 2/3-Regel `bewerteAbschaltung()`
  nutzt). `view/messgeraet.js` exportiert zwei Varianten:
  `berechneLimText()` (formatierter Text `Lim: X,XA`, für die Anzeige) und
  `berechneLim()` (roher Zahlenwert, seit der Isc/Lim-Ampel bei ZI gebraucht -
  siehe `controller/app.js` unten). Beide von `controller/app.js` für die
  Live-Neuberechnung genutzt – kein fest gespeicherter Wert, bleibt also
  automatisch konsistent, falls sich einer der beiden Eingabewerte später
  ändert. Der Hauptmesswert ist normalerweise mittig
  ausgerichtet, bei FI/RCD über `hauptwertLinksAligniert: true` links (Platz für
  `Uci`/`t` darunter). Noch keins davon an eine echte Netzplan-Berechnung
  angebunden.
- **Zustand lebt im Controller** (`controller/app.js`), nicht in der View: die
  View ist zustandslos und bekommt bei jedem Render einen kompletten Zustand
  übergeben, ähnlich wie `SchaltkastenView.render(anlage, ...)`.
- **Kasten-Indikator im Display:** `zeichneKastenIndikator()` zeichnet unten
  links im Display (auf Höhe der L/PE/N-Messpunkt-Kreise) ein Icon in einem
  umrandeten Kasten – zeigt an, dass über die ◄►-Taste weitere Werte abrufbar
  sind. Normalerweise ein rechtszeigender Pfeil (wie auf der ◄►-Taste,
  `icon: 'pfeil'`, Default); bei V~ stattdessen eine Sanduhr (Bowtie-Form aus
  zwei Dreiecken plus Rahmenstrich oben/unten, `indikatorIcon: 'sanduhr'` in
  `DREHKNOPF_POSITIONEN`) – ausdrücklich nur bei V~, nicht bei den anderen
  Funktionen. Kasten und Icon sind als eine `<g>`-Gruppe gebaut (feste Einheit),
  der Kasten bewusst deutlich größer als das Icon selbst, damit nichts
  überlappt. Für Funktionen ohne weitere Werte über die Pfeiltasten (aktuell ZI,
  ZS und FI/RCD, `indikatorDurchgestrichen: true`) wird der Kasten stattdessen
  mit einem X durchgestrichen. Noch rein statisch (immer sichtbar/durchgestrichen
  je nach Funktion) – unabhängig von der ◄►-Menü-Navigation (siehe nächster
  Punkt), keine inhaltliche Verbindung zwischen beiden.
- **◄►-Taste als Menü-Navigation:** die Taste wandert durch Zone 1 (Titel +
  die Werte aus `titelWerte`, z.B. bei ZI: Titel → LS-Typ → Bemessungsstrom →
  Abschaltzeit → zurück zu Titel) und markiert das jeweils ausgewählte Feld
  invers (weißer Text auf schwarzem Kästchen statt schwarzem Text ohne
  Hintergrund). Index 0 = Titel, Index i+1 = `titelWerte[i]`; die Gesamtzahl
  der Felder (`1 + titelWerte.length`) variiert je Funktion (RLOW/RISO: 2,
  ZI/ZS: 4, FI/RCD: 3, V~: 1 - da V~ keine `titelWerte` hat, bleibt dort immer
  der Titel ausgewählt). `zeichneTitelFeld()` rendert ein einzelnes Feld
  (normal oder invers) und wird sowohl für den Titel als auch für jeden
  `titelWerte`-Eintrag verwendet. Die Kästchengröße wird **nicht** aus der
  Zeichenanzahl geschätzt, sondern per `getBBox()` am tatsächlich gerenderten
  Text gemessen (plus 4px Polsterung) - eine Schätzung passte nicht
  zuverlässig zur tatsächlichen Breite, insbesondere bei Unterstrichen (`___`,
  siehe RLOW-Platzhalter unten): deren Breite/Position variiert stark je nach
  Font-Fallback des Browsers, wodurch sie bei einer festen Schätzung teils
  außerhalb des Kastens und damit unsichtbar landeten. Der Auswahl-Index lebt
  in `controller/app.js` (eigene Variable `zone1Auswahl`, getrennt von
  `messgeraetZustand`, da `zustandFuerFunktion()` bei jedem Drehknopf-/ON-OFF-
  Klick einen komplett neuen Zustand baut) und wird beim Wechsel der Funktion
  oder beim Ein-/Ausschalten auf 0 (Titel) zurückgesetzt.
- **▲/▼-Tasten bearbeiten das per ◄► ausgewählte Feld**, alle Fälle in
  `controller/app.js` (`baueAnzeigeZustand()` wendet die Overrides auf den
  Basis-Zustand aus `zustandFuerFunktion()` an, `aendereAusgewaehltesFeld()`
  reagiert auf ▲/▼, `klemmeIndex(index, richtung, maxIndex)` ist der
  gemeinsame Helfer fürs Klemmen an beiden Enden einer Werteliste):
  - **Titel ausgewählt** (`zone1Auswahl === 0`): togglet die gemeinsame
    Variable `titelZeigtLabel`; was dabei angezeigt wird, ist pro Funktion
    unterschiedlich (in `baueAnzeigeZustand()` je Funktion verzweigt, kein
    generischer Mechanismus):
    - **RLOW:** Titel wechselt zu `messgeraetZustand.label` ("R LOW"), beide
      Varianten bleiben invers markiert. Zusätzlich erscheinen `R+:___`/
      `R-:___` (Vorwärts-/Rückwärts-Widerstand bei der Durchgangsprüfung)
      über dem unteren Strich (links/rechts, wie `nebenwertLinks`/
      `nebenwertRechts` bei ZI/ZS oder FI/RCD) - bei "Durchgang" nicht
      sichtbar. Noch reine Platzhalter.
    - **ZI:** Titel wechselt zu einem festen String `'ΔU'` (nicht zum
      Drehknopf-Label "ZI"). `titelWerte` wird auf `[Spannungsfall%, LS-Typ,
      Bemessungsstrom]` gesetzt (der Spannungsfall-Wert kommt neu dazu), die
      Abschaltzeit wandert stattdessen in ein neues, separates Feld
      `titelWertRechts` (siehe unten). `nebenwertLinks`/`nebenwertRechts`
      (`Isc`/`Lim` aus der normalen Zl-Ansicht) werden auf `null` gesetzt -
      die ΔU-Ansicht nutzt diesen Platz nicht. `hauptwertZeilen` bekommt
      stattdessen vier Einträge: `'ΔU: ___%'`, `'Isc:___A'`, `'Z:___Ω'`,
      `` `Zref: ${ziZref}Ω` `` (eigene Variable, Default `0.1`) - alles
      **einfache Strings**, nicht `{label, wert}`-Objekte wie bei V~ (siehe
      Layout-Hinweis unten).
  - **RLOW, kalibrierter Widerstand ausgewählt** (`zone1Auswahl === 1`):
    ±0,1Ω pro Klick (eigene Variable `rlowKalibrierterWiderstand`), nach
    unten geklemmt bei 0 (zeigt dann `___Ω` statt `0,0Ω`, weitere Klicks nach
    unten bleiben wirkungslos; von dort nach oben normal weiter ab 0,1Ω).
  - **RISO, Prüfspannung ausgewählt** (`zone1Auswahl === 1`): wandert durch
    `RISO_MESSSPANNUNGEN = ['50V','100V','250V','500V','1000V']` (Index
    `risoMessspannungIndex`, Default `'500V'`), an beiden Enden geklemmt
    (kein Wrap-around wie bei ◄►).
  - **ZI, LS-Typ/Bemessungsstrom/Abschaltzeit** - je eine eigene Werteliste
    und ein eigener Index (`ziLsTypIndex`/`ziBemessungsstromIndex`/
    `ziAbschaltzeitIndex` über `ZI_LS_TYPEN`/`ZI_BEMESSUNGSSTROEME`/
    `ZI_ABSCHALTZEITEN`), an beiden Enden geklemmt wie bei RISO.
    `ZI_LS_TYPEN = ['B','C','D','K','Z','L','U','NV','gG']` - L/U/NV/gG sind
    ältere DIN- bzw. Sicherungs- statt aktuelle LS-Charakteristiken (daher
    nicht in `docs/referenz/bauteilwerte.md`, das nur echte LS-Bauteilfelder
    listet), als Referenzgerät für die Zi/Zs-Messung aber ebenso zulässig;
    passend dazu unterstützt `LIM_FAKTOR_NACH_LS_TYP` (`model/abschaltbedingung.js`)
    alle vier bereits seit dessen erster Version. **Dieselben
    drei Variablen** werden in beiden Ansichten (normal "Zl" und "ΔU")
    gelesen und geschrieben - eine Änderung in der einen Ansicht ist sofort
    in der anderen sichtbar. Die zugehörige `zone1Auswahl` ist aber
    **ansichtsabhängig**, da die ΔU-Ansicht ein zusätzliches Feld
    (Spannungsfall) davor einschiebt:
    - Normale "Zl"-Ansicht (`titelZeigtLabel === false`): 1=LS-Typ,
      2=Bemessungsstrom, 3=Abschaltzeit (alle in `titelWerte`, normale
      Mitte-Spacing-Logik).
    - "ΔU"-Ansicht (`titelZeigtLabel === true`): 1=Spannungsfall%
      (`ziSpannungsfallProzent`, eigene Variable, ±0,5 pro Klick, nach unten
      geklemmt bei 0), 2=LS-Typ, 3=Bemessungsstrom (alle drei in
      `titelWerte`), 4=Abschaltzeit (in `titelWertRechts`, siehe
      Layout-Hinweis unten).
    `aendereAusgewaehltesFeld()` prüft deshalb `titelZeigtLabel` **vor**
    `zone1Auswahl`, um die richtige Zuordnung zu treffen.
  - **ZS, LS-Typ/Bemessungsstrom/Abschaltzeit** - strukturell identisch zu
    ZI (gleiche Wertelisten `ZI_LS_TYPEN`/`ZI_BEMESSUNGSSTROEME`/
    `ZI_ABSCHALTZEITEN` wiederverwendet), aber **eigene Indexvariablen**
    (`zsLsTypIndex`/`zsBemessungsstromIndex`/`zsAbschaltzeitIndex`) - ZS und
    ZI messen unterschiedliche Dinge, es wird kein gemeinsamer LS
    vorausgesetzt. Alternative Ansicht heißt `'ZSrcd'` statt `'ΔU'`, mit
    einem neuen Feld `'Std'`/`'Low'` an Stelle des Spannungsfalls
    (`zone1Auswahl 1`, `ZS_STD_LOW`, Index `zsStdLowIndex`). Anders als die
    übrigen Wertelisten (klemmen an den Enden) ist das hier ein reines
    Toggle (`zsStdLowIndex = 1 - zsStdLowIndex`) - ▲ und ▼ machen beide
    dasselbe, da es nur zwei Werte gibt, ähnlich wie beim Titel
    (`titelZeigtLabel`). Anders als bei ZI/ΔU bleibt Zone 2 (Hauptmesswert)
    unverändert - `baueAnzeigeZustand()` überschreibt bei ZS `titel`,
    `titelWerte`, `titelWertRechts` und (wie bei ZI) `nebenwertRechts`
    (`Lim`, siehe nächster Punkt), sonst nichts.
  - **`Lim` live neu berechnet:** anders als ursprünglich (Lücke ist
    behoben) berechnet `baueAnzeigeZustand()` `nebenwertRechts` bei ZI
    (normale "Zl"-Ansicht) und bei ZS (beide Ansichten, "Zs" und "ZSrcd")
    bei jedem Render über `MessgeraetView.berechneLimText(lsTyp,
    lsBemessungsstrom)` neu - mit den jeweils aktuellen, live editierten
    Werten statt den statischen Defaults aus `zustandFuerFunktion()`. Bei ZI
    passiert das nur im `else`-Zweig (normale Ansicht), da die ΔU-Ansicht
    `nebenwertRechts` ohnehin auf `null` setzt; bei ZS gilt es unbedingt
    (vor der `titelZeigtLabel`-Verzweigung), da `Isc`/`Lim` in beiden
    ZS-Ansichten sichtbar bleiben sollen.
  - **FI/RCD, Fehlerstrom/Typ** - je eine eigene Werteliste und ein eigener
    Index (`fircdFehlerstromIndex`/`fircdTypIndex` über
    `FIRCD_FEHLERSTROEME = ['10mA','30mA','100mA','300mA','500mA']`/
    `FIRCD_TYPEN = ['AC','A','F','B','B+']`), an beiden Enden geklemmt wie
    bei RISO/ZI/ZS. `zone1Auswahl 1`=Fehlerstrom, `2`=Typ (FI/RCD hat keine
    alternative Titel-Ansicht wie ZI/ZS, `titelZeigtLabel` bleibt hier ohne
    Wirkung).
  Zone 3 (Messpunkte) ist noch nicht an ▲/▼ angeschlossen. Alle bearbeitbaren Werte werden beim
  Wechsel der Funktion oder beim Ein-/Ausschalten über die gemeinsame
  Hilfsfunktion `setzeBearbeitungenZurueck()` auf ihren Default
  zurückgesetzt.
  - **`titelWertRechts` (optionales zusätzliches Feld ganz rechts):** ein
    einzelner Wert, rechtsbündig am Display-Rand (`text-anchor="end"`,
    analog zu `nebenwertRechts`, aber in Zone 1 statt über dem unteren
    Strich) - genutzt von der ZI-ΔU- und der ZS-ZSrcd-Ansicht für die
    Abschaltzeit, damit die mittlere Reihe nicht auf 4 Werte anwächst.
    Eigener Auswahl-Index direkt
    nach den `titelWerte`-Einträgen (`titelWerte.length + 1`); die
    ◄►-Feldanzahl in `controller/app.js` (`seite`-Handler) zählt ihn
    entsprechend mit. **Layout-Hinweis:** ist `titelWertRechts` gesetzt, wird
    der Abstand zwischen den `titelWerte`-Einträgen in `zeichneDisplay()`
    (`view/messgeraet.js`) von 55px auf 32px reduziert, damit der letzte
    mittige Wert nicht mit dem rechtsbündigen Wert überlappt.
  - **`hauptwertZeilen` mit einfachen Strings statt `{label, wert}`:** war
    bisher nur für V~ gedacht (Label links, Wert mittig in eigener Spalte).
    Die ZI-ΔU-Ansicht braucht stattdessen komplett links ausgerichtete
    Zeilen (z.B. `'Isc:___A'` als ein zusammenhängender String) - `zeichneDisplay()`
    prüft deshalb `typeof zeile === 'string'` und rendert dann nur einen
    einzelnen linksbündigen Text statt der zwei Spalten. Bei reinen
    String-Zeilen wird außerdem automatisch kleinere Schrift (18px statt
    24px) und engerer Zeilenabstand (24px statt 32px) verwendet, damit vier
    Zeilen (ZI-ΔU: ΔU/Isc/Z/Zref) statt drei (V~) in die Zone passen, ohne
    über den unteren Strich hinauszuragen.
- **Aktueller Stand:** ON/OFF-Taste (an/aus, Gerät startet aus), Drehknopf
  (`naechsteFunktion(funktion)` schaltet zyklisch RLOW→RISO→ZI→ZS→FI/RCD→V~→RLOW
  weiter, Zustand wird dabei über `zustandFuerFunktion()` neu aufgebaut - alte
  Messwerte verschwinden automatisch), ◄► (Zone-1-Feld-Auswahl) und ▲/▼
  (Bearbeiten des ausgewählten Feldes, siehe oben) sind interaktiv. Alle
  sechs Messfunktionen sind vollständig gegen die
  KONZEPT.md-Tabelle geprüft: RLOW/RISO/ZI/ZS zeigen einen zentralen Hauptwert
  (ZS praktisch identisch zu ZI, einziger Unterschied ist das Messpunkte-Muster),
  FI/RCD zeigt drei Werte gleichzeitig (Hauptwert `I` links ausgerichtet,
  `Uci`/`t` unten links/rechts über dem Strich), V~ zeigt stattdessen drei Werte
  gestapelt zwischen den beiden Strichen (`hauptwertZeilen` statt `hauptwert` –
  Label links, Wert mittig in einer Spalte; kein `---`, da hier von Anfang an
  ein fester Wert `0V` gezeigt wird statt eines TEST-Platzhalters). Schrauben-
  Klicks zum Anlegen von Messpunkten sind seit dem Messmodus verdrahtet
  (siehe `app.js` unten), die TEST-Taste über den `testKlick()`-Dispatcher
  seit RISO und ZI (ruft je nach `messgeraetZustand.funktion` `risoTestKlick()`
  bzw. `ziTestKlick()` auf, siehe dort) - für ZS/FI/RCD/V~ ist sie weiterhin
  ohne Effekt, da `testKlick()` für diese Funktionen keinen Handler aufruft
  (siehe `schraube()`/`taste()`-Muster in `schaltkasten.js`).
- **Display-Rahmen + Ampel-Leuchtstreifen (sim-opm):** `zeichneDisplay()`
  zeichnet vor dem eigentlichen Display-Rechteck einen Rahmen in derselben
  Farbe wie das ausgeschaltete Display (`DISPLAY_AUS_FARBE = '#333333'`) -
  wirkt dadurch wie ein durchgehender Bezel, egal ob das Gerät an oder aus
  ist. Oben/unten ist er 6 Einheiten breit (`DISPLAY_RAHMEN_BREITE`, Abstand
  zu „INSTALLATIONSTESTER“), links/rechts 13 (`DISPLAY_RAHMEN_SEITE` =
  10 Leuchte `DISPLAY_LEUCHTE_BREITE` + 3 dunkler Steg `DISPLAY_STEG_BREITE`,
  damit sich das rote Leuchten vom roten Gehäuse abhebt). Die beiden
  Leuchtstreifen liegen direkt am Display, exakt auf Display-Höhe (die runden
  Rahmen-Ecken bleiben dunkel), und tragen `data-ampel="links"`/`"rechts"`,
  über das Tests und `tools/messgeraet_steuerung.js` (`ampelFarben()`) sie
  finden: links `zustand.leuchteLinksAn` → `DISPLAY_LEUCHTE_LINKS_AN_FARBE`
  (`#ff3b30`, Signalrot), rechts `zustand.leuchteRechtsAn` →
  `DISPLAY_LEUCHTE_RECHTS_AN_FARBE` (`#18c936`, Signalgrün), sonst
  `DISPLAY_LEUCHTE_AUS_FARBE` (`#4a4a4a`, dunkel). Belegt werden die Felder
  von RISO (`risoAmpel`), ZI/ZS (Isc gegen Lim), dem Spannungsfall ΔU und
  FI/RCD (`fircdAmpel`), siehe `app.js` unten; bei allen anderen Zuständen
  bleiben beide Streifen aus. Vergleichsbilder:
  `docs/referenz/messgeraet_ampel_vorher_v1.png`, `…_nachher_v1.png`.

```javascript
// Beispiel (siehe controller/app.js)
let zustand = MessgeraetView.zustandFuerFunktion('RLOW', false); // Start: aus

function rendern() {
  MessgeraetView.render(container, zustand, {
    onOff: () => {
      zustand = MessgeraetView.zustandFuerFunktion(zustand.funktion, !zustand.an);
      rendern();
    },
    drehknopf: () => {
      const naechste = MessgeraetView.naechsteFunktion(zustand.funktion);
      zustand = MessgeraetView.zustandFuerFunktion(naechste, zustand.an);
      rendern();
    }
  });
}
```

### checkliste.js
- Zeigt Prüfschritte der aktuellen Phase
- In Stufe 0: alle Hinweise sichtbar
- In Stufe 3: nur Timer sichtbar
- Abhaken aktiviert nächsten Schritt

### protokoll.js

**Status: erste Ausbaustufe umgesetzt** (rein ein-/ankreuzbar, siehe
KONZEPT.md "Prüfprotokoll (View-Objekt)"). Drittes View-Objekt neben
Schaltkasten und Messgerät, gerendert in `#protokoll` unterhalb von
`#messgeraet`. Anders als `schaltkasten.js`/`messgeraet.js` (reines SVG, per
`svgEl()`/`document.createElementNS`) baut dieses Modul mit normalen
HTML-Elementen - Tabellen, `<input type="text">`, klickbare ☐/☒-`<span>`s -
über einen großen Template-String (`container.innerHTML = ...`), da hier
echte Texteingabe gebraucht wird (native Eingabefelder statt SVG-Text).
Zweites HTML-basiertes View im Projekt neben `view/popup.js`.

- `sorgeFuerCss()`: injiziert einmalig ein `<style>`-Element mit allen
  `.pf-*`-Klassen in `document.head` (Guard über `cssEingefuegt`, damit
  mehrfaches `render()` - z.B. Testcase-Wechsel - das `<style>` nicht
  dupliziert). Bewusst modul-eigenes CSS statt Ergänzung in `index.html`s
  `<style>`-Block (anders als `.popup`), da hier deutlich mehr
  Formular-spezifische Klassen anfallen als bei einem einzelnen Tooltip.
- Inhalt/Struktur folgt `docs/BEDIENERPROZESS.md` (nicht mehr wortgleich
  `docs/referenz/Prüfprotokoll.md` - BEDIENERPROZESS.md ist die bewusst
  weiterentwickelte, an die Simulation angepasste Spezifikation, siehe dort
  "Nomenklatur"/Pflicht-Spalten). Konstanten-Arrays: `BESICHTIGEN_PUNKTE`
  (14), `ERPROBEN_PUNKTE` (7), `DURCHGAENGIGKEIT_PUNKTE` (14, für den
  Abschnitt "Durchgängigkeit Potentialausgleich nachgewiesen" -
  "Erdungswiderstand Re" ist NICHT mehr Teil dieser Liste, siehe unten),
  `STROMKREIS_GRUPPEN` (7 Gruppen, flach 19 Spalten über
  `STROMKREIS_SPALTEN = STROMKREIS_GRUPPEN.flatMap(...)`) als
  Konstanten-Arrays, daraus generieren `pruefpunktTabelle()`/
  `baueStromkreisverteiler()`/`baueMessgeraeteTabelle()` die jeweiligen
  `<table>`s. Optik an `docs/referenz/Prüfprotokoll.pdf` angelehnt (schwarz
  umrandetes Blatt `.pf-blatt`, kompakte Tabellenzellen, ☐-Kästchen) - kein
  Pixel-Nachbau, sondern derselbe amtliche Formular-Charakter.
- **Erdungswiderstand** eigener Abschnitt (`baueErdungswiderstand()`), VOR
  "Durchgängigkeit Potentialausgleich nachgewiesen": nur ein Feld
  ("Erdungswiderstand Re"), freier Zahlenwert in Ω statt einer
  i.O./n.i.O.-Ankreuzzelle wie die anderen Prüfpunkt-Tabellen - dafür ein
  schmales `feld('', true)` (fixe Breite, kein `flex: 1 1 auto`) direkt
  gefolgt von "Ω" als Text, damit die Einheit nah am Eingabefeld steht statt
  an den rechten Rand der Zeile gedrückt zu werden (das normale, breite
  `feld()` hätte den gesamten verfügbaren Platz eingenommen).
- `ProtokollView.render(container, breitePx)`: setzt `container.style.width`
  auf `breitePx` (von `controller/app.js` als `schaltkastenSvg.
  getAttribute('width')` durchgereicht - identisches Prinzip wie beim
  Messgerät, siehe unten), baut das komplette Formular (Seite 1 + Seite 2
  als zweites `.pf-blatt` darunter) und hängt EINEN Klick-Listener auf den
  Wurzel-Container (Event-Delegation über `ev.target.closest('.pf-cb')`)
  statt eines Listeners pro Kästchen - togglet `textContent` zwischen `☐`
  und `☒`, unabhängig von jedem anderen Kästchen (bewusst kein
  Radio-Verhalten, auch nicht innerhalb einer Options-Gruppe wie
  "Netzform").
- **Messen – Stromkreisverteiler** (19 Spalten) ist breiter als die
  Schaltkasten-Breite - eigener `overflow-x: auto`-Wrapper (`.pf-scroll`),
  unabhängig vom Rest des Blatts, der selbst nicht seitlich scrollt. Erste
  Datenzeile hat "Hauptleitung" als vorausgefüllten `value` im
  Zielbezeichnung-Feld (wie in der BEDIENERPROZESS.md-Vorlage), die
  restlichen 10 Zeilen sind komplett leer.
- **Zweizeiliger, gruppierter Tabellenkopf** (`baueStromkreisverteilerKopf()`):
  eigenständige Spalten (Nr., Stromkreis/Zielbezeichnung, Rpe (Ω)) bekommen
  `rowspan="2"` und stehen über beide Kopfzeilen hinweg, die vier Gruppen
  (Leitung/Kabel, Riso (MΩ), Überstromschutz, RCD) bekommen ein gemeinsames
  Gruppen-Label per `colspan` in Zeile 1 und ihre Unterspalten in Zeile 2 -
  `STROMKREIS_GRUPPEN` (`{ label, spalten }`-Objekte, `label: null` =
  eigenständige Spalte) treibt beides. Lange Unterspalten-Labels wie "Zs
  (Ω)<br>L-PE" enthalten bewusst ein `<br>` an der Stelle, an der umgebrochen
  werden soll (nicht dem Browser über `white-space: normal` überlassen, da
  z.B. "Zs (Ω)" und "L-PE" sonst irgendwo mitten im Ω-Zeichen umbrechen
  könnten). "Umess (V)" (in der RCD-Gruppe) ist ein Sonderfall: die
  Unterspalte enthält zusätzlich ein eigenes `<input>` für den
  UL-Grenzwert (Berührungsspannungsgrenze, z.B. 50V, je nach Anlage/Umgebung
  unterschiedlich, deshalb standardmäßig LEER) - der Prüfling trägt diesen
  Grenzwert direkt in der Spaltenüberschrift ein, bevor er die Umess-Werte
  je Stromkreis darunter einträgt (`U_L ≤ [Eingabefeld]<br>Umess (V)`).
- **Bewusst NICHT Teil dieser Ausbaustufe** (verschoben nach KONZEPT.md
  "Nächste Schritte"): Verknüpfung mit echten Messwerten aus dem Messgerät,
  automatische Übernahme ins Protokoll, Bewertung/Validierung (grün/rot),
  Warnung bei falscher Spalte (Fehlerquelle #14) - das hier beschriebene
  Modul ist reine Ein-/Ankreuz-Funktion.

`controller/app.js`: `ProtokollView.render(protokollContainer,
schaltkastenSvg.getAttribute('width'))` direkt nach dem bestehenden
`messgeraetContainer.style.width`-Aufruf, `index.html` bekam dafür ein neues
`<div id="protokoll">` unterhalb von `#messgeraet` plus eine minimale
`#protokoll { margin-top: 20px; }`-Regel.

**Linksbündig, nicht zentriert:** die erste Fassung nutzte `margin: 20px
auto 0` - der `auto`-Wert links/rechts zentriert den `#protokoll`-Container
innerhalb der `body`-Breite, nicht innerhalb der (schmaleren)
Schaltkasten-Breite. Bei einem Viewport, der breiter als der Schaltkasten
ist, rutschte das Blatt dadurch sichtbar nach rechts, statt direkt unter dem
Schaltkasten zu stehen (anders als `#messgeraet`, dessen `justify-content:
center` nur den *Inhalt innerhalb* des ohnehin schon auf Schaltkasten-Breite
gesetzten Containers zentriert, nicht den Container selbst). Fix: `auto`
entfernt, nur noch `margin-top` - `#protokoll` bleibt dadurch wie
`#schaltkasten` im normalen Fluss linksbündig, beide Container haben
dieselbe linke Kante (verifiziert per `getBoundingClientRect().left` bei
einem absichtlich breiteren Viewport als die Schaltkasten-Breite, um den
alten Bug überhaupt sichtbar zu machen).

Getestet in `tests/visuell/test_protokoll.js` (eigene Testdatei, gleiches
Server/`pruefe()`-Muster wie `test_messgeraet.js`, in `package.json`s
`test`-Skript ergänzt, 6 Tests): Breite entspricht exakt der gerenderten
Schaltkasten-Breite; linke Kante steht (bei absichtlich breiterem Viewport
als die Schaltkasten-Breite) bündig unter der Schaltkasten-Kante statt
zentriert zu sein; ein Kästchen togglet zwischen ☐/☒ und lässt andere
Kästchen unberührt; Texteingabe in ein Feld wird übernommen (`inputValue()`);
die Stromkreisverteiler-Tabelle hat 20 Spalten/12 Zeilen (1 Kopf + 11 Daten)
und braucht tatsächlich horizontalen Scroll (`scrollWidth > clientWidth`);
die Besichtigen-Tabelle enthält alle 14 Prüfpunkte aus der .md-Vorlage.

### steckdosen.js

**Status: Zeichnung, Popup UND Messspitzen umgesetzt** (siehe KONZEPT.md
"Steckdosen (View-Objekt)"). Jedes Gerät liegt in einer eigenen Gruppe mit
`data-endstelle="Reihe-Spalte"` (Rasterposition), jeder Kontakt trägt
`data-netz` seiner Ader - so können Werkzeug und Replay eine Messspitze an
eine bestimmte Dose setzen, auch wenn mehrere Dosen desselben Stromkreises
dieselben Netz-IDs haben. Der Typ je Dose ist `platz.endstelle`, sonst
`stromkreis.endstelle` (gemischte Endstellen, sim-lfi; Beispiel testcase_10 SK3, früher testcase_07). Viertes View-Objekt, gerendert in `#steckdosen`,
**oberhalb** von `#schaltkasten` (`index.html`: neues `<div id="steckdosen">`
vor `<div id="schaltkasten">`, plus `#steckdosen { margin-bottom: 20px; }`
- bewusst KEIN `display: flex; justify-content: center` wie bei Messgerät,
siehe "Linksbündig, direkt über dem Schaltkasten" unten). Reines SVG (wie
`schaltkasten.js`/`messgeraet.js`, per `svgEl()`).

- `findeStromkreis(anlage, sk)`: läuft `anlage.hutschienen[].gruppen[].
  stromkreise[]` durch und liefert das komplette Stromkreis-Objekt für die
  gegebene `bezeichnung` (z.B. `"SK1"`) - kein eigener Lookup-Aufbau, direkt
  auf der schon geladenen `anlage.json` gesucht. Liefert sowohl `.endstelle`
  (Steckdose/Lichtauslass) als auch `.leitung.adern` (L/N/PE-Ader-Objekte mit
  Netz-ID, siehe unten).
- `findeAder(adern, funktion)`: sucht in `sk.leitung.adern` die Ader mit
  passender Funktion (`'L'` matcht `L1`/`L2`/`L3` per `startsWith`, `'N'`/
  `'PE'` exakt).
- `klickbar(el, ader, onKlick)`: macht ein beliebiges SVG-Element (Kreis oder
  Rechteck) klickbar wie eine Reihenklemmen-Schraube (`schraube()` in
  `schaltkasten.js`) - setzt `cursor: pointer` und ruft bei Klick
  `onKlick(ader, ev.clientX, ev.clientY, el)` auf. Ohne `ader` bleibt das
  Element unklickbar (No-op, `el` wird trotzdem zurückgegeben).
- `zeichneSteckdose(svg, cx, cy, rotationGrad, adern, onSchraubeKlick)` /
  `zeichneAnschlussdose(svg, cx, cy, rotationGrad, adern, onSchraubeKlick)`:
  bauen die jeweilige Zeichnung aus Grundformen
  (`rect`/`circle`/`path`) mit Konstanten, die 1:1 aus den finalisierten
  Vorlagen `docs/referenz/steckdose_vorlage.svg`/`anschlussdose_vorlage.svg`
  übernommen sind (dort mit Playwright `getCTM()`/`getBBox()` exakt
  vermessen, da die Vorlagen selbst mehrfach verschachtelte
  Skalierungs-Transforms haben). Alle Maße in mm, multipliziert mit der
  Modul-Konstante `MM = 2` (1mm = 2px, wie überall sonst im Schaltkasten-
  Maßstab). Rotation wird als `<g transform="rotate(rotationGrad, cx, cy)">`
  um das jeweilige Gerätezentrum gelegt - bei einer Steckdose (die selbst
  180°-punktsymmetrisch ist) macht das bei `@180` optisch keinen sichtbaren
  Unterschied, ist aber korrekt umgesetzt (per Playwright am `transform`-
  Attribut verifiziert, nicht am Pixel-Bild).
  - Steckdose: äußerer/innerer abgerundeter Rahmen, Außenkreis, vier
    Kontakt-Kerben (eine Geometrie + Vorzeichen-Spiegelung für die anderen
    drei Ecken, analog zum `<use>`-Mirroring in der Vorlage, hier aber direkt
    über `mx`/`my` ∈ `{1,-1}` in der Pfad-Berechnung statt eines echten
    `<use>`-Elements), zwei L/N-Kontaktkreise (r=2mm, klickbar über
    `findeAder(adern, 'L'/'N')`), zwei PE-Kontakte (Rechtecke oben/unten,
    beide mit derselben PE-Ader klickbar - physisch derselbe Punkt).
  - Anschlussdose: zwei konzentrische Ringe, drei Steckklemmen
    (`zeichneWagoKlemme()`) exakt symmetrisch im 120°-Abstand auf einem
    gemeinsamen Radius (`BLOCK_RADIUS_MM`) platziert - Winkel/Farbe/Funktion
    fest zugeordnet (`KLEMMEN`-Array: N/blau bei -90°, L/schwarz bei 30°,
    PE/grün bei 150°, identisch zur Vorlage). Nur der graue
    Messspitzen-Kontaktkreis jeder Steckklemme ist klickbar (über
    `findeAder(adern, funktion)`), der farbige Kennzeichnungskreis daneben
    nicht (reine Funktions-Anzeige, kein eigener Anschlusspunkt). Darstellung
    seit sim-s30 (gilt auch für die Klemmen der 5-poligen Anschlussdose):
    Klemmengehäuse grau mit Rand (`WAGO_GEHAEUSE`), Messkontakt weiter mit
    Füllung `#666666` (Tests/Werkzeuge suchen Kontakte darüber) plus dunklem
    Rand (`MESSKONTAKT_RAND`), Aderfarbpunkt gleich groß (`ADERPUNKT_R_MM` = 2 mm)
    mit dünnem dunklem Rand, damit auch das hellgraue L3 sichtbar bleibt. Dezenter
    Tiefeneffekt: radialer Verlauf `dose-tiefe` (einmal je SVG in `<defs>`,
    `legeTiefenVerlaufAn()`) in der Lichtanschlussdose, schmaler Schattenring
    am Innenrand von Licht- und Herdanschlussdose (`TIEFE_SCHATTEN`).
    Vergleichsbilder: `docs/referenz/dosen_wago_vorher_v1.png`,
    `dosen_wago_nachher_v2.png`, `dosen_wago_nachher_zoom_v2.png`. Die
    grauen/farbigen Kontaktkreise (`BLOCK_GREY_DX/DY`, `BLOCK_COLOR_DX/DY`)
    mussten nachträglich korrigiert werden - die erste Vermessung der Vorlage
    nutzte versehentlich den Startpunkt des Bogenpfads (ein Punkt auf dem
    Kreisrand) statt des echten Kreismittelpunkts, wodurch die orangenen
    Klemmdeckel sichtbar neben statt über ihren Kreisen lagen. Fix:
    Mittelpunkt über `getBBox()`-Zentrum (korrekt für Rechteck UND
    Bogenpfad) statt eines geratenen Referenzpunkts neu vermessen.
- `SteckdosenView.render(container, breitePx, anlage, onSchraubeKlick)`:
  liest `anlage.steckdosen_platzierung` (siehe unten), berechnet
  Raster-Inhaltsbreite/-höhe aus `max(row)`/`max(col)` und der Zellgröße
  `ZELLE_MM = 95` (deckt die größere Vorlage, Steckdose ca. 79x76mm, plus
  Abstand), zeichnet pro Platzierung das per `findeStromkreis()` bestimmte
  Gerät (`.endstelle`) mit seinen Adern (`.leitung.adern`) an die Zellmitte.
  Fehlt das Feld oder ist leer (z.B. die handgepflegte
  `anlagen/beispiel_eg.json` ohne `bauteile.md`), bleibt der Container leer
  und `display: none` - kein Fehlerfall.
- **Rahmen:** doppelte Umrandung um eine weiße Gerätefläche (zwei
  ineinander liegende `rect`s mit `rx`/`stroke-width` wie `kasten`/
  `innenRand` in `SchaltkastenView.render()`). Anders als beim
  Schaltkasten-Kasten (zwei unterschiedlich dunkle Grautöne
  `#cccccc`/`#e5e5e5` für Außen-/Innenfläche) füllt hier nur das äußere
  `rect` mit leichtem Grau (`#eeeeee`); das innere `rect` ist bereits
  `#ffffff` und bildet damit gleichzeitig die innere Rahmenlinie UND die
  Gerätefläche - der Rahmen liegt dadurch **direkt** an der weißen Fläche
  an, kein grauer Rand mehr dazwischen (nur noch der schmale
  `RAHMEN_INSET = 8px` breite Abstand zwischen äußerer und innerer
  Rahmenlinie ist grau; ursprünglich `RAHMEN_PADDING = 20px` mit separatem
  weißen Innen-`rect`, auf zwei aufeinanderfolgende User-Vorgaben hin zu
  dieser schlankeren Fassung vereinfacht). Die SVG-Breite ist exakt
  `breitePx` (von `controller/app.js` durchgereicht, s.u.), nicht die
  Rasterbreite - das Raster selbst wird per `<g transform="translate(...)">`
  horizontal in der weißen Fläche zentriert. Die Höhe ergibt sich aus der
  Rasterhöhe plus `2 * RAHMEN_INSET`.

**Datenherkunft (`generate_anlage.js`):** neue Sektion `## Steckdosen
(Platzierung)` in `bauteile.md` (Raster-Tabelle, Zelle = SK-Nummer oder
`SK-Nummer@Winkel` oder `–`) wird von `parseSteckdosenPlatzierung()` geparst
(eigene Funktion statt der generischen `leseMarkdownTabelle()`, da die
Kopf-/erste Spalte hier nur Lese-Labels ohne Bedeutung sind, keine
Objekt-Keys) und in `parseBauteile()`s Rückgabewert als `steckdosenPlatzierung`
(flaches Array `{row, col, sk, rotation}`) abgelegt. `generiereAnlage()`
übernimmt das unverändert als `anlage.steckdosen_platzierung` - rein additiv,
kein bestehendes Feld verändert. Alle vier `anlage.json` wurden dafür
regeneriert und promotet (`node generate_anlage.js <testcase> ` +
`anlage_generated.json` → `anlage.json`), der Diff ist entsprechend rein
additiv (nur das neue Feld, siehe `git diff`).

**Ader-Daten für die Kontaktpunkte:** brauchten KEINE neue Datenquelle -
`sk.leitung.adern` (schon in `anlage.json` vorhanden, von `generiereAnlage()`
aus dem LS-Ausgang gebaut) trägt bereits dieselben Netz-IDs wie die
`Endstelle_SKx.i1/i2/i3`-Knoten im Netzplan (z.B. testcase_01 SK1: N13/N14/
N15). `findeAder()` in `steckdosen.js` greift direkt darauf zu.

**Klick-Callback wird mit dem Schaltkasten geteilt:** `controller/app.js`
extrahierte den bisher inline in `SchaltkastenView.render()` definierten
Klick-Handler in eine eigene, benannte Funktion `onSchraubeKlick(ader, x, y,
kreis)` (Farbzyklus/Messspitzen-Overlay bei eingeschaltetem, `Popup.zeige()`
bei ausgeschaltetem Messgerät - unverändert in der Logik, siehe "Messspitzen
(Messmodus)" oben) und reicht **dieselbe Funktion** an beide Views durch:
`SchaltkastenView.render(anlage, container, onSchraubeKlick,
schalterUmschalten)` und `SteckdosenView.render(document.getElementById(
'steckdosen'), schaltkastenSvg.getAttribute('width'), anlage,
onSchraubeKlick)` (Aufruf muss NACH `SchaltkastenView.render()` stehen, da
`schaltkastenSvg` erst dort entsteht). Möglich, weil `onSchraubeKlick`
nichts Schaltkasten-Spezifisches referenziert, nur den übergebenen
`kreis`/`ader` - die Messspitzen-Maps (`messspitzenFarbe`/`messspitzenAder`/
`messspitzenOverlay`) sind ohnehin generisch über das DOM-Element als Key
indiziert, nicht über eine Bauteil-ID. Echte Messwerte (z.B. V~ Uln zwischen
den L/N-Kontakten einer Steckdose) funktionieren dadurch **ohne
Zusatzarbeit**, da `findePfad()`/`berechneWiderstand()` nur über die Netz-ID
der Ader gehen (`ader.netz`, aus `sk.leitung.adern`) - völlig unabhängig
davon, ob die Messspitze am Schaltkasten oder an einer Steckdose sitzt.

**Bug: Messspitze auf `<rect>`-Kontakten landete bei (0,0).** Der
Overlay-Kreis in `onSchraubeKlick()` wurde bisher direkt mit `cx:
kreis.getAttribute('cx'), cy: kreis.getAttribute('cy')` positioniert - für
Reihenklemmen-Schrauben und die meisten Steckdosen-Kontakte (`<circle>`)
korrekt, aber die beiden PE-Kontakte an der Steckdose sind `<rect>`s (siehe
`zeichneSteckdose()` oben) und haben kein `cx`/`cy`-Attribut, `getAttribute`
liefert dafür `null`. Ohne gültige Koordinaten landete die Messspitze am
SVG-Ursprung (0,0), also sichtbar oben links im Bild statt auf dem
Rechteck. Fix: neue Helper-Funktion `schraubenMitte(el)` in
`controller/app.js` prüft `el.tagName` - bei `'rect'` wird die Mitte aus
`x + width/2`/`y + height/2` berechnet, sonst (also bei `<circle>`)
weiterhin `cx`/`cy` gelesen.

**Linksbündig, direkt über dem Schaltkasten:** dieselbe Falle wie bei
`protokoll.js` (siehe dort "Linksbündig, nicht zentriert") - `display: flex;
justify-content: center` hätte den Inhalt innerhalb der vollen Body-Breite
zentriert statt innerhalb der (schmaleren) Schaltkasten-Breite, da
`#steckdosen` (anders als `#messgeraet`/`#protokoll`) nicht auf die
Schaltkasten-Breite gesetzt wird. Bewusst weggelassen, `#steckdosen` bleibt
im normalen Fluss linksbündig wie `#schaltkasten` selbst (verifiziert per
`getBoundingClientRect().left` bei absichtlich breiterem Viewport).

**Drehstromsteckdose (`zeichneDrehstromsteckdose()`, Status: umgesetzt,
siehe `testcase_05`):** 5-poliger CEE-Kontakt, geometrisch 1:1 aus
`docs/referenz/drehstromsteckdose_vorlage.svg` übernommen (diese Vorlage
selbst wurde iterativ mit dem User per Playwright-Renderings abgestimmt,
nicht aus einem gescannten Referenzbild vermessen wie Steckdose/
Anschlussdose). Drei konzentrische Kreise (rot außen `r=49.5`, schwarz
`r=42`, hellrot innen `r=34.5`), ein schwarzer Halbkreis als
Führungsnase unten (rein optisch, `<path>` mit Kreisbogen), ein
dekorativer Mittelpunkt (`r=3.5`, dunkelrot, kein `onKlick`), und 5
funktionale Kontakte (`DREHSTROM_KONTAKTE`-Array: dunkelroter Ring
`r=5.8` + grauer Klickpunkt `r=2`, exakt zentriert) im 72°-Abstand -
PE unten (`dx=0, dy=21`), im Uhrzeigersinn L1/L2/L3/N. Alle Maße bis auf
den Klickradius werden mit `DREHSTROM_SKALIERUNG = 0.85` multipliziert:
die Vorlage ist mit 99mm Außendurchmesser zeichnet, was die bestehende
`ZELLE_MM = 95` Raster-Zelle knapp überschritten hätte - auf
Nutzer-Entscheidung hin wurde die Vorlage selbst verkleinert (84,15mm
Außendurchmesser) statt das Raster für alle Testcases zu vergrößern, damit
testcase_01-04 unverändert bleiben. Der klickbare Kontaktradius bleibt
bewusst bei den realen 2mm (nicht mitskaliert), wie überall sonst im
Schaltkasten. Auswahl über `stromkreis.endstelle === 'Drehstromsteckdose'`
in `SteckdosenView.render()` (dritter Zweig neben `'Steckdose'` und dem
Anschlussdose-Fallback für alles andere).

`testcase_05` (3-poliger LS, siehe "3-poliger LS" oben) nutzt diese
Vorlage: `bauteile.md` wurde von `Endstelle: Festanschluss` (ohne
Platzierungstabelle) auf `Endstelle: Drehstromsteckdose` mit einer neuen
`## Steckdosen (Platzierung)`-Sektion umgestellt. `generate_anlage.js`
neu generiert und promotet - der Diff war rein additiv/metadaten-artig
(`steckdosen_platzierung` neu befüllt, `ziel`/`endstelle`-Strings
geändert), `graph.json` **unverändert** (der Endstellen-Typ beeinflusst
nur die Zeichnung, nicht die Verdrahtung/den Verbindungsgraphen).

**5-polige Anschlussdose (`zeichneFuenfpoligeAnschlussdose()`, Status:
umgesetzt, siehe `testcase_06`):** feste Verdrahtung statt Stecker (z.B.
Herdanschluss), geometrisch 1:1 aus `docs/referenz/herdanschlussdose_vorlage.svg`
übernommen - diese Vorlage wurde direkt vom User bereitgestellt
(`herdanschlussdose.svg`, ein reales Referenzbild, anders als bei der
Drehstromsteckdose, die iterativ ohne Referenzbild entwickelt wurde) und
dann gemeinsam bereinigt. Quadratisches Gehäuse (`HERD_GEHAEUSE_MM = 89`,
`rx=2` leicht abgerundete Ecken) mit 5 Wago-Klemmen
(`HERD_KLEMMEN`-Array) in zwei Reihen wie in der Vorlage - oben N/PE/L1,
unten L3/L2 (keine kreisförmige Anordnung wie bei der Drehstromsteckdose,
da hier keine Steckverbindung mit Führungsnase nötig ist). Jede Klemme
(`zeichneHerdKlemme()`) besteht aus hellgrauem Block-Rechteck
(`HERD_BOX_W/H`), zwei orangenen Klemmdeckeln (`HERD_CAP_W/H`,
`HERD_CAP1_DX`/`HERD_CAP2_DX` symmetrisch um den Block-Mittelpunkt) und
zwei Kontaktkreisen: grauer Klickpunkt (`HERD_GREY_DX/DY`, r=2mm, wie
überall sonst im Schaltkasten - die Vorlage selbst zeichnet ihn größer,
hier auf den realen Schraubenradius vereinheitlicht) und farbiger
Kennzeichnungskreis (`HERD_COLOR_DX/DY`, nicht klickbar). Die
Kennzeichnungsfarben (`HERD_KLEMMEN[].farbe`) sind 1:1 aus der Vorlage
übernommen und weichen bewusst von der sonst projektweiten Aderfarben-
Konvention ab (L1=`#806600` braun statt der üblichen schwarz, L2=`#000000`
schwarz statt braun, L3=`#b3b3b3` hellgrau, N=`#0000ff` blau, PE=`#44aa00`
grün) - reine, unabhängige Bauteil-Kennzeichnung laut User-Vorgabe.

**Vermessung/Bereinigung der Vorlage:** in der Referenzzeichnung waren alle
5 Klemmen-Blöcke bereits mit identischer Innen-Geometrie kopiert
(Kappen-/Kreis-Offsets relativ zum jeweiligen Block-Mittelpunkt exakt
gleich in allen 5 Blöcken, verifiziert per Koordinatenvergleich), aber die
5 Block-Mittelpunkte selbst waren nicht sauber pro Reihe ausgerichtet
(leicht unterschiedliche Y-Werte/Abstände). Auf zwei User-Rückfragen hin
("orangenen Boxen nicht ganz aligned" / "aligne die hellgrauen Boxen")
wurden die Block-Mittelpunkte auf exakt gleiche Y pro Reihe und gleichmäßige
X-Abstände vereinheitlicht (`HERD_KLEMMEN[].dx/dy`), sowie die beiden
Klemmdeckel jedes Blocks auf identische Y-Höhe gebracht (`HERD_CAP_DY`
gemeinsam statt zwei leicht unterschiedlicher Werte) - jeweils per
`getBoundingClientRect()` an den tatsächlich gerenderten Pixel-Koordinaten
verifiziert, nicht nur an den SVG-Quell-Attributen.

Größencheck: das 89mm-Gehäuse passt ohne Skalierung in die `ZELLE_MM = 95`
Raster-Zelle - anders als die Drehstromsteckdose (99mm Kreis-Durchmesser)
war hier kein Skalierungsfaktor nötig. Einzige Einschränkung: bei einer
45°-Drehung würde die Diagonale eines 89mm-Quadrats (≈126mm) die Zelle
überschreiten - betrifft aber keinen unterstützten Anwendungsfall, da
`@<Winkel>` laut Konvention nur 0/90/180/270 zulässt, und bei diesen vier
Werten bleibt die quadratische Grundfläche unverändert (verifiziert per
Playwright-Rendering bei 90°). Auswahl über `stromkreis.endstelle ===
'5-polige Anschlussdose'` in `SteckdosenView.render()` (vierter, letzter
spezifischer Zweig, alle anderen Werte fallen weiterhin auf die
3-Klemmen-Anschlussdose zurück).

`testcase_06` (3-poliger LS ohne RCD, siehe "3-poliger LS ohne RCD" oben)
nutzt diese Vorlage: `bauteile.md` wurde von `Endstelle: Festanschluss`
(ohne Platzierungstabelle) auf `Endstelle: 5-polige Anschlussdose` mit
einer neuen `## Steckdosen (Platzierung)`-Sektion umgestellt - der Diff war
wieder rein additiv/metadaten-artig, `graph.json` unverändert. Messwerte
über die neuen Kontakte gemessen (ZS über L1) liefern exakt denselben Wert
wie direkt am Schaltkasten-Netz gemessen (`Z:0,34Ω`/`Isc:608,8A`).

**Sechs vom User Schritt für Schritt vorgegebene Testcases** (alle über die
Kontakte der 5-poligen Anschlussdose statt direkt am Schaltkasten gemessen -
verifiziert nebenbei, dass die Anschlussdose exakt an dieselben Netz-IDs
angeschlossen ist wie die entsprechenden Reihenklemmen/Hauptschalter-
Schrauben) in `test_messgeraet.js`: RLOW N-Kontakt↔N-Klemme unten
(`R:0,17Ω`, trifft den Fehlertabellen-Eintrag N26 auf der Reihenklemme);
RLOW L1-Kontakt↔Hauptschalter-Eingang (`R:0,20Ω`, Platzhalter sobald
Hauptschalter ODER LS1 einzeln geöffnet wird - drei Zustände in einem
Testablauf); RISO bei offenem Hauptschalter (`R:>999MΩ`, Ampel grün); ZI
über L3 (`Z:0,46Ω` - summiert L3s Fehlertabelle UND den N-Reihenklemmen-
Fehlerwiderstand, da ZI anders als ZS beide Teilpfade zählt); ZS über L2
(`Z:0,42Ω`, identisch zum Schaltkasten-Wert); V~ mit drei Sonden auf drei
verschiedenen Außenleitern (überall 400V). Bei allen sechs war die
Farbzuordnung der Kontakte zu beachten - die Kennzeichnungsfarben der
Anschlussdose weichen bewusst von den Aderfarben ab (siehe oben:
braun=L1, schwarz=L2, grau=L3), und welche Messspitzenfarbe (schwarz/blau/
grün) ein Kontakt bekommt, hängt von der KLICKREIHENFOLGE ab (1./2./3.
Klick auf eine neue Schraube), nicht von der Position - beim Verifizieren
mit Playwright wurde deshalb zunächst versehentlich in falscher Reihenfolge
geklickt (Kontakt-Position statt gewünschter Farbrolle), was RISO korrekt
mit Platzhalter statt Messwert quittierte, bis die Klickreihenfolge
korrigiert wurde.

**Nachträglicher Testfix wegen Gruppe G2 (siehe "3-poliger LS ohne RCD"
oben):** `testcase_06` hat seit der zweiten Gruppe drei Geräte im
Steckdosen-View (5-polige Anschlussdose SK1, Steckdose SK2, Anschlussdose
SK3 für Lichtauslass) statt nur eines - ein Test, der bisher pauschal
`svg.querySelectorAll('circle[fill="#666666"]')` über die GESAMTE
Steckdosen-SVG zählte, fand plötzlich 10 statt 5 graue Kontakte. Fix: auf
das Gehäuse-Rechteck der 5-poligen Anschlussdose scopen
(`rect[rx="4"][fill="none"]` - `rx="4"` matcht auch das äußere
Rahmen-Rechteck der Steckdosen-SVG selbst, `fill="none"` grenzt gezielt auf
das Geräte-Gehäuse ein), dann nur innerhalb von dessen `<g>`-Elternelement
zählen. Der zweite, bereits bestehende Test (Popup-Reihenfolge, arbeitet
mit `.nth(i)` statt einem Gesamt-Count) brauchte keine Änderung, da SK1 als
erstes Gerät im Raster (Reihe 1, Spalte 1) auch als erstes im DOM gerendert
wird - die ersten 5 grauen Kreise gehören dadurch weiterhin zuverlässig zu
SK1.

Getestet in `tests/visuell/test_steckdosen.js` (26 Tests): ohne
Platzierungstabelle bleibt der Container leer/unsichtbar; linke Kante steht
(bei absichtlich breiterem Viewport als die Schaltkasten-Breite) bündig
unter der Schaltkasten-Kante statt zentriert zu sein; Breite entspricht
exakt der gerenderten Schaltkasten-Breite; die orangenen Klemmdeckel jeder
Wago-Klemme sitzen nah über ihrem eigenen Kontaktkreis (Regressionstest für
den oben beschriebenen Vermessungsfehler); testcase_01
zeichnet die richtige Geräte-Mischung (2 Steckdosen + 1 Anschlussdose,
gezählt über `rect[rx]`/ungefüllte `circle`-Elemente) und die Anschlussdose
trägt alle drei erwarteten Kontaktfarben; testcase_02 dreht nur SK4 um 90°
(`transform`-Attribut geprüft), die anderen drei Geräte bleiben bei 0°;
testcase_03 zeichnet alle 6 Geräte im korrekten 2x3-Raster (SVG-Breite/-Höhe
stimmen exakt mit `ZELLE_MM` überein); ein Klick auf einen grauen Kontakt
zeigt bei ausgeschaltetem Messgerät das Popup mit Querschnitt/Farbe; an der
Anschlussdose ist nur der graue Kontaktkreis klickbar (`cursor: pointer`),
der farbige Kennzeichnungskreis nicht; bei eingeschaltetem Messgerät legt
ein Klick eine Messspitze an (Overlay statt Popup); V~ über die L/N-Kontakte
derselben Steckdose zeigt echte 230V; eine Messspitze auf einem PE-Kontakt
(`<rect>`) erscheint exakt auf dessen Mitte statt bei (0,0) - Regressionstest
für den oben beschriebenen `schraubenMitte()`-Bugfix; testcase_03 - Messspitzen
an der oberen linken, um 180° rotierten Steckdose (SK1@180, blau links=N,
schwarz rechts=L, grün auf PE) finden RCD1 korrekt und öffnen dessen Hebel
(230V vor TEST/Pfeil-Kasten nicht durchgestrichen, nach TEST 0V/durchgestrichen)
- deckt zusätzlich ab, dass die Ader-Zuordnung auch bei rotierten Geräten
stimmt (der rotationsbedingte Farbtausch links/rechts wurde vorab per
Playwright an den tatsächlichen Bildschirmkoordinaten verifiziert); ZI:
testcase_03 - Messspitzen an der unteren rechten Anschlussdose (SK6, die
letzten drei grauen Kreise im DOM in der Reihenfolge N/L/PE aus dem
`KLEMMEN`-Array) liefern nach TEST Z:0,14Ω und Isc:1478,6A (230V/nicht
durchgestrichen davor) - Klick jeweils auf den Kontakt mit passender
Kennzeichnungsfarbe (schwarz auf schwarz=L usw.); RLOW: PE-Kontakt der
Steckdose (`rect`) + die anlagenweite PE-Klemme im Schaltkasten (zwei
unterschiedliche Netze) zeigt pauschal 0Ω - Regressionstest für den
`berechneRlowMesswert()`-PE-Workaround, siehe "Berechnung der Messwerte" -
"RLOW-Berechnung"; RLOW: PE-Kontakt der Anschlussdose (SK2, grauer Kontakt im
PE-Block) + PE-Klemme im Schaltkasten zeigt ebenfalls pauschal 0Ω; RLOW:
PE-Kontakt der oberen Steckdose + PE-Kontakt der danebenliegenden
Anschlussdose (beide Sonden innerhalb des Steckdosen-Views) zeigt ebenfalls
pauschal 0Ω; RLOW: obere Steckdose (SK1@180) + mittlere linke
Steckdose (SK3, unrotiert) durchlaufen in einem Testablauf drei
Sonden-Zustände nacheinander (0,00Ω / `---` / 0,75Ω je nachdem, ob Schwarz
und Blau auf demselben Netz-`funktion` liegen) - Farbe "umsetzen" erfordert
zwei Klicks auf die alte Schraube (einmal weiter im Zyklus, einmal zurück
auf leer), bevor die neue Schraube die Farbe annehmen kann, genau wie am
echten Gerät; RLOW: PE-zu-N-Workaround über den Steckdosen-View
(Anschlussdose blau=N-Kontakt der SK2 + untere Steckdose PE-Kontakt, zweite
SK1-Platzierung) - 0,00Ω bei geschlossenen Schaltern (keine
Fehlertabellen-Einträge auf dem N-Pfad in testcase_01), Platzhalter sobald
der Hauptschalter (`rect[x="12"][y="572"]`) ODER RCD1
(`rect[x="8"][y="322"]`) einzeln geöffnet wird - jeweils eigener Test mit
denselben Sonden, nur die Schalterstellung ändert sich; testcase_05 - die
Drehstromsteckdose zeichnet genau 5 graue Kontakte (`circle[fill=
"#666666"]`) und 6 dunkelrote Kreise (`circle[fill="#800000"]`, 5
Kontaktringe + 1 dekorativer Mittelpunkt); ein Klick auf jeden der 5
Kontakte in DOM-Reihenfolge zeigt im Popup die erwartete Aderfarbe
(PE=gn-ge, L1=schwarz, L2=braun, L3=grau, N=blau) - deckt sowohl die
Zeichenreihenfolge (PE zuerst, dann im Uhrzeigersinn L1/L2/L3/N) als auch
die korrekte Ader-Zuordnung ab; testcase_06 - die 5-polige Anschlussdose
zeichnet genau 5 graue Kontakte und 5 farbige Kennzeichnungskreise in der
erwarteten Reihenfolge/Farbe (`#0000ff`/`#44aa00`/`#806600`/`#b3b3b3`/
`#000000` = N/PE/L1/L3/L2); ein Klick auf jeden der 5 Kontakte in
DOM-Reihenfolge zeigt im Popup die erwartete Aderfarbe (N=blau, PE=gn-ge,
L1=schwarz, L3=grau, L2=braun) - deckt die Zeichenreihenfolge (zwei Reihen
wie in der Vorlage) und die korrekte Ader-Zuordnung ab; zusätzlich in
`test_messgeraet.js`: ZS über die Kontakte der 5-poligen Anschlussdose
gemessen liefert `Z:0,34Ω`/`Isc:608,8A`, identisch zum direkt am
Schaltkasten-Netz N23 gemessenen Wert.

### schraubendreher.js

**Status: vollständig umgesetzt** (siehe KONZEPT.md "Schrauben lösen",
User-Vorgabe 2026-07-23, iterativer Einstieg: Darstellung, dann
Aufnehmen/Lösen/Wiedereindrehen, dann Einschränkungen, zuletzt die
tatsächliche Kanten-Kappung im Verbindungsgraphen).

Fünftes View-Objekt, `SchraubendreherView.render(container, anzeigeHoehe, {
onKlick })` - `onKlick` (optional) macht die komplette Zeichnung klickbar
(eine `<g>` mit `cursor:pointer` + Click-Listener um alle Pfad-/Rechteck-
Elemente, analog zur TEST-Taste in `messgeraet.js`) - ohne wird nur
gezeichnet (z.B. für reine Darstellungs-Tests). Die Zeichnung selbst nutzt
dieselbe Geometrie wie die Steckdosen-Vorlagen (ein `<path>` +
sechs `<rect>`, per `svgEl()`), 1:1 aus einer User-Vorlage übernommen
(`C:\Users\rembo\Documents\Classes\Pics\schraubendreher-1.svg`, Inkscape-
Export). Statt jede Pfad-/Rechteck-Koordinate einzeln in ein neues
Koordinatensystem umzurechnen, wird die komplette Gruppe mit derselben
`transform="translate(-93.890768,-37.049365)"` wie in der Vorlage
übernommen - die viewBox bleibt `0 0 19.380453 143.24223` (Original-
Einheiten der Vorlage), nur `width`/`height` des äußeren `<svg>` skalieren
auf die Zielgröße herunter (dieselbe Technik wie beim Messgerät selbst,
siehe `ANZEIGE_BREITE`/`ANZEIGE_HOEHE` oben).

**Platzierung (`index.html`), RECHTS neben dem Messgerät (für Rechtshänder,
User-Vorgabe - ursprünglich links platziert, auf User-Wunsch korrigiert):**
neuer Wrapper `#messgeraet-zeile` (`position: relative`) enthält zwei
Geschwister-Divs `#messgeraet` und `#schraubendreher`. `#messgeraet` behält
seine ursprüngliche eigene Zentrierung (`display: flex; justify-content:
center`, Breite = Schaltkasten-Breite, unverändert gegenüber vor der
Schraubendreher-Einführung) - der Wrapper selbst beeinflusst diese
Zentrierung nicht, liefert nur den Positionierungs-Anker für den
Schraubendreher. **Stand 2026-07-23 - diese Zentrierung wurde am 2026-08-04
mit der Handy-Einführung auf User-Vorgabe aufgegeben, siehe "handy.js" ->
"Layout-Umbau" (Messgerät sitzt seitdem nicht mehr mittig unter dem
Schaltkasten, sondern direkt rechts vom Handy).** **Wichtige
Design-Entscheidung (weiterhin gültig):** ein erster Versuch
positionierte beide Elemente gemeinsam über Flexbox (`display: flex;
justify-content: center` auf dem Wrapper) - das zentrierte zwar die
KOMBINATION aus Schraubendreher+Messgerät, verschob aber das Messgerät
selbst aus seiner ursprünglichen Position (User-Feedback: "versuche das
Messgerät in der Mitte des Schaltschrankes zu lassen, wie es vorher war").
Lösung: `#schraubendreher` wird stattdessen per JS ABSOLUT positioniert,
direkt an der rechten Kante der TATSÄCHLICH gerenderten Messgerät-SVG
(`messgeraetSvgRect.right - zeileRect.left + 16px` als `left`, `top`
analog) - das Messgerät bleibt dadurch exakt an derselben Stelle wie vorher,
der Schraubendreher hängt sich unabhängig davon rechts daran.

**Höhen-Angleichung ohne Duplikation:** die Zielhöhe wird nicht als eigene
Konstante geführt, sondern nach dem ersten `renderMessgeraet()`-Aufruf aus
der TATSÄCHLICH gerenderten Messgerät-SVG gelesen
(`messgeraetSvg.getAttribute('height')`) und an `SchraubendreherView.render()`
durchgereicht - bleibt dadurch automatisch korrekt, falls sich die
Messgerät-Größe künftig ändert (dieselbe "nicht duplizieren"-Konvention wie
bei der Schaltkasten-Breite, siehe Kommentar in `app.js`).

**Aufnehmen + Lösen + Wiedereindrehen (Status: umgesetzt,
`controller/app.js`):** neuer Zustand `schraubendreherAufgenommen`
(boolean) + `geloesteSchrauben` (Map kreis-Element -> weißes
Overlay-Kreis-Element). `onSchraubeKlick()` prüft `schraubendreherAufgenommen`
VOR der bestehenden Messspitzen-/Popup-Logik (höchste Priorität, unabhängig
vom An/Aus-Zustand des Messgeräts):
- Schraube mit bereits gesetzter Messspitze → `return` ohne Wirkung,
  Werkzeug bleibt aufgenommen (User kann direkt eine andere Schraube
  probieren - explizite User-Entscheidung gegen ein automatisches
  Zurückspringen bei einem blockierten Klick).
- Schraube bereits gelöst (`geloesteSchrauben.get(kreis)` liefert ein
  Overlay-Element) → **Wiedereindrehen**: `overlay.remove()` +
  `geloesteSchrauben.delete(kreis)`, dann wie unten automatisch zurück.
- sonst → **Lösen**: `svgKreis({cx, cy, r:7, fill:'#ffffff',
  stroke:'#000000', 'stroke-width':2.5})` (dieselbe Größe wie eine
  Messspitzen-Markierung, siehe `MESSSPITZEN_FARBWERTE`-Overlay oben) wird
  an derselben Position wie der Schrauben-Kreis eingefügt
  (`schraubenMitte(kreis)`, bereits bestehende Hilfsfunktion),
  `pointer-events: none` (damit die Schraube selbst weiter klickbar bleibt -
  sowohl fürs Wiedereindrehen als auch für normale Klicks danach),
  `geloesteSchrauben.set(kreis, overlay)`.

Beide Zweige (Lösen/Wiedereindrehen) enden gleich: `schraubendreherAufgenommen
= false`, `renderSchraubendreher()` (Werkzeug erscheint wieder in der
Ruheposition) - ein einziger Klick-Mechanismus, der je nach Zustand der
angeklickten Schraube umschaltet (kein separater Wiedereindrehen-Codepfad
nötig).

`renderSchraubendreher()` (`controller/app.js`, ersetzt den früheren
einmaligen `SchraubendreherView.render()`-Aufruf): rendert das Werkzeug nur,
wenn NICHT aufgenommen (`container.innerHTML = ''` sonst) - reicht
`onKlick: () => { schraubendreherAufgenommen = true; renderSchraubendreher();
}` durch. Positionierung (`positioniereSchraubendreher()`) bleibt logisch
dieselbe wie beim ersten Rendern, da sie nur von der - unveränderlichen -
Position der Messgerät-SVG abhängt.

**Einschränkungen (Status: umgesetzt, Zwischenschritt vor der Kanten-Kappung,
explizite User-Vorgabe):** vor dem Messspitzen-Check am Anfang von
`onSchraubeKlick()`s Schraubendreher-Zweig steht jetzt
`if (kreis.closest('#steckdosen')) return;` - Steckdosen-View-Kontakte
(Steckdose/Anschlussdose/Drehstromsteckdose/5-polige Anschlussdose)
unterstützen das Werkzeug damit generell nicht, unabhängig vom konkreten
Endstellen-Typ (eine einzige DOM-Ancestor-Prüfung deckt alle vier ab, keine
Fallunterscheidung pro Typ nötig). Zusätzlich eine neue Konstante
`SCHRAUBENDREHER_MAX_GELOEST = 2` - der Lösen-Zweig prüft
`geloesteSchrauben.size >= SCHRAUBENDREHER_MAX_GELOEST` und legt bei
erreichtem Maximum das Werkzeug zurück (`schraubendreherAufgenommen = false;
renderSchraubendreher();`), statt es (wie bei Messspitze/Steckdosen-Sperre)
aufgenommen zu belassen - Folgekorrektur nach User-Feedback: das
"geht-gerade-nicht"-Gefühl bei erreichtem Maximum soll sich anders anfühlen
als eine einzelne blockierte Schraube. Der Wiedereindrehen-Zweig bleibt von
der Obergrenze unberührt (reduziert `geloesteSchrauben.size` ja gerade) und
schafft dadurch wieder Platz.

**Behobener Bug (User-gemeldet, testcase_06, siehe Projekt-Memory "Schrauben
lösen Idee"):** `positioniereSchraubendreher()` griff ursprünglich auf eine
beim Start EINMALIG gecachte `const messgeraetSvg`-Referenz zu. Problem:
`MessgeraetView.render()` leert `#messgeraet` bei JEDEM Re-Render (ON/OFF,
Drehknopf, jede Messspitzen-Änderung über `onSchraubeKlick()`, ...) komplett
und hängt ein BRANDNEUES `<svg>`-Element ein - die gecachte Referenz zeigte
danach auf ein aus dem DOM entferntes Element. `getBoundingClientRect()`
liefert auf einem losgelösten Element nur Nullen, wodurch die berechnete
Position (`rect.right - zeileRect.left + 16`) auf einen kleinen/negativen
Wert kollabierte - der Schraubendreher erschien irgendwo links im
Schaltschrank statt rechts vom Messgerät, sobald zwischen zwei
Lösen-Vorgängen eine Messgerät-Interaktion lag. Fix: `positioniereSchraubendreher()`
liest `messgeraetContainer.querySelector('svg')` jetzt bei JEDEM Aufruf
frisch aus dem DOM - nur `messgeraetSvgHoehe` (ein reiner Zahlenwert, ändert
sich nie) bleibt weiter als Konstante gecacht. **Allgemeine Lektion für
dieses Projekt:** jeder View hier arbeitet mit `container.innerHTML = ''` +
komplett neu aufgebautem SVG statt In-Place-Updates (siehe `schaltkasten.js`,
`messgeraet.js`, `steckdosen.js`) - ein Element-Verweis auf ein solches SVG
darf deshalb NIE über einen Re-Render hinweg gecacht werden, nur Zahlenwerte
(Breite/Höhe/Attribute) sind unproblematisch.

**Behobener Bug (User-gemeldet, 2026-07-23):** die ursprünglich
spezifizierte Sperre "eine gelöste Schraube kann keine Messspitze mehr
bekommen" war nie im Code angekommen - der Messspitzen-Zweig in
`onSchraubeKlick()` (der `if (messgeraetZustand.an) {...}`-Block) prüfte
`geloesteSchrauben` gar nicht. Fix: neue Prüfung `if
(geloesteSchrauben.has(kreis)) return;` ganz am Anfang dieses Zweigs, vor
dem Farbzyklus-Handling (`naechsteMessspitzenFarbe()`).

**Kanten-Kappung im Verbindungsgraphen (Status: umgesetzt, letzter
iterativer Schritt):** neue Hilfsfunktion `findeSchraubenKanten(ader, kreis)`
(`controller/app.js`, direkt nach `schalterUmschalten()`, ursprünglich
Singular `findeSchraubenKante()` - siehe Bugfix unten für die Umbenennung)
liest `kreis.dataset.bauteil` und sucht die passenden Kanten über
`graph[ader.funktion]?.kanten.filter(...)` - liefert ein leeres Array für PE
(kein PE-Teilgraph, `GRAPH_FUNKTIONEN` deckt nur `L1/L2/L3/N` ab) oder falls
die Schraube keinen Bauteilnamen trägt. Beide Zweige in `onSchraubeKlick()`
iterieren über das Array und toggeln jeweils `kante.geschlossen` (`false`
beim Lösen, `true` beim Wiedereindrehen), rufen danach `renderMessgeraet()`
auf, damit eine laufende Messung (z.B. RLOW) sofort den neuen Zustand
widerspiegelt - exakt derselbe Mechanismus wie bei `schalterUmschalten()`,
nur auf Ebene einzelner Kanten statt aller Kanten eines Bauteils.

Design-Entscheidung (mit dem User geklärt, bevor umgesetzt wurde, siehe
KONZEPT.md "Schrauben lösen"): Eingang und Ausgang eines Bauteils sind zwei
verschiedene Graph-Knoten, verbunden durch genau EINE Kante
(`kantenFuerFunktion()`, `generate_anlage.js` - es gibt keine separate Kante
für den Draht ZWISCHEN zwei benachbarten Bauteilen, diese Konnektivität
ergibt sich implizit daraus, dass beide Pins denselben Netz-Knoten teilen).
Deshalb genügt eine einzige Kante pro Bauteil+Pol: das Kappen liefert schon
von selbst das elektrisch korrekte asymmetrische Verhalten (Eingangsknoten
bleibt über die Kante des vorgeschalteten Bauteils erreichbar, Ausgangsknoten
wird unerreichbar) - keine gesonderte Modellierung für Eingangs- vs.
Ausgangs-Schraube nötig.

**Behobener Bug (User-gemeldet, testcase_06):** `schalterUmschalten()`
(Schalter-Hebel-Klick) und das Schraubendreher-Werkzeug schrieben beide
ungeprüft in dieselbe `kante.geschlossen`-Eigenschaft - ein Schalter-Klick
auf RCD1 nach dem Lösen von dessen Eingangsschraube schloss die gekappte
Kante wieder, obwohl der weiße Kreis sichtbar stehen blieb. Fix: neues
`const geloesteKanten = new Set()` (Kanten-Objekte, nicht Schrauben-
Elemente). `schalterUmschalten()` merkt sich den gewünschten Zustand
zusätzlich in `kante._schalterSoll` und schreibt `kante.geschlossen` nur,
wenn die Kante NICHT in `geloesteKanten` steht:
```js
kante._schalterSoll = geschlossen;
if (!geloesteKanten.has(kante)) kante.geschlossen = geschlossen;
```
Lösen fügt die Kante zu `geloesteKanten` hinzu; Wiedereindrehen entfernt sie
wieder und stellt NICHT blind `geschlossen: true` her, sondern
`kante.geschlossen = kante._schalterSoll ?? true` - damit ein
zwischenzeitlich geöffneter Schalter beim Wiedereindrehen korrekt
berücksichtigt wird. 1 neuer Regressionstest in `test_schraubendreher.js`
(löst RCD1-Eingangsschraube, klickt danach dessen Schalter-Hebel auf/zu,
prüft dass die Messung weiterhin unterbrochen bleibt; dreht danach wieder
ein und prüft die korrekte Wiederherstellung). Neuer Test-Helper
`findeSchalterHandleNaheBauteil()` (identifiziert den Schalter-Hebel eines
Bauteils über die Nähe zu dessen `data-bauteil`-Schraube, da der Hebel
selbst kein solches Attribut trägt - siehe eigener Bugfix weiter unten:
diese Nähe-Suche musste später von horizontaler auf volle 2D-Distanz
umgestellt werden).

**Behobener Bug (User-gemeldet, testcase_05): eine geteilte Schraube kappte
nur EINE der darunterliegenden Adern.** Manche Bauteile speisen ZWEI
nachgeschaltete Geräte über eine gemeinsame physische Ausgangsschraube
(`ader.weitere`, z.B. RCD2s N-Ausgang in testcase_05, der gleichzeitig
zwei AFDD-LS speist - siehe "AFDD" oben). `findeSchraubenKante()` (Singular,
`.find()`) matchte ursprünglich rein über `k.bauteil === bauteilName`, ohne
`von`/`nach` zu prüfen - bei mehreren Kanten desselben Bauteils+Pols traf
das IMMER nur die erste gefundene, unabhängig davon, welche Ader tatsächlich
unter der geklickten Schraube liegt. Ein Test, der zufällig den ERSTEN
Zweig maß (SK2), zeigte deshalb scheinbar korrektes Verhalten; ein Test mit
dem ZWEITEN Zweig (SK3, `ader.weitere`) deckte den Bug auf - Schraube löste
sich sichtbar, der SK3-Zweig blieb aber elektrisch verbunden. User-Frage,
die den Kern traf: *"wenn ich eine Schraube aufmache, wird nur ein Kabel
gelöst, und nicht beide?"* - elektrisch unsinnig, eine echte geteilte
Klemme lässt beim Aufdrehen beide Adern gleichzeitig los. Fix: umbenannt zu
`findeSchraubenKanten()` (Plural), sammelt zuerst alle Netz-IDs der
geklickten Schraube (`[ader.netz, ...(ader.weitere ?? []).map(w => w.netz)]`)
und liefert per `.filter()` ALLE Kanten des Bauteils, deren `von` ODER
`nach` in dieser Menge liegt:
```js
function findeSchraubenKanten(ader, kreis) {
  const bauteilName = kreis.dataset.bauteil;
  if (!graph || !bauteilName) return [];
  const netzeDieserSchraube = [ader.netz, ...(ader.weitere ?? []).map((w) => w.netz)];
  const kanten = graph[ader.funktion]?.kanten ?? [];
  return kanten.filter((k) =>
    k.bauteil === bauteilName && (netzeDieserSchraube.includes(k.von) || netzeDieserSchraube.includes(k.nach))
  );
}
```
Beide Zweige in `onSchraubeKlick()` iterieren jetzt über das Array statt
eine einzelne Kante zu behandeln (`geloesteKanten.add/delete` und
`kante.geschlossen` je Kante). Bei einer normalen, ungeteilten Schraube
liefert das Array weiterhin genau ein Element - keine Verhaltensänderung
für den Regelfall. 2 neue Tests in `test_messgeraet.js`: der eigentliche
SK3-Testfall (analog zum bestehenden SK2-Test, aber mit dem N-Pol statt
L1, deckt den Bug auf und bestätigt den Fix), plus ein dedizierter
Beleg-Test, der dieselbe eine Schraube EINMAL löst und danach nacheinander
SK2 UND SK3 auf getrennten Seiten misst - beide müssen unterbrochen sein.

**Voraussetzung dafür - `data-bauteil`-Attribut (`view/schaltkasten.js`):**
`schraube()` bekam einen neuen optionalen 6. Parameter `bauteilName`, setzt
bei vorhandenem `ader` + `bauteilName` das Attribut `data-bauteil`. `geraet()`
reicht ihren bereits im Scope vorhandenen `bauteilName` an ihre zwei
`schraube()`-Aufrufe durch. `klemme()` hatte bislang GAR keinen
Bauteilnamen im Scope - bekam einen neuen `bauteilName`-Parameter, alle 7
Aufrufstellen in `SchaltkastenView.render()` rekonstruieren den korrekten
Namen nach den `bauteile.md`-Konventionen: `Reihenklemme_L${suffix}_${sk.bezeichnung}`
(Suffix nur bei mehr als einer L-Ader), `Reihenklemme_N_${sk.bezeichnung}`,
`Reihenklemme_PE_${sk.bezeichnung}`, `L1-Klemme`/`L2-Klemme`/`L3-Klemme`,
`L-Klemme`, `N-Klemme`, `PE-Klemme`. Alle 6 `anlage.svg`-Referenz-Snapshots
in `tests/visuell/testcase_0N/` mussten wegen des neuen Attributs neu
generiert werden (reine Rendering-Ebene, keine `anlage.json`/`graph.json`-
Änderung nötig).

Getestet in `test_schraubendreher.js` (21 Tests, neue eigene Testdatei, ins
`npm test`-Skript aufgenommen). Vier Darstellungs-Tests (Default-Anlage):
genau ein Schraubendreher-SVG wird gerendert; seine Höhe stimmt exakt mit
der Messgerät-Höhe überein; er sitzt rechts neben dem Messgerät ohne
Überlappung; das Messgerät bleibt trotz Schraubendreher exakt mittig unter
dem Schaltkasten zentriert (**Stand 2026-07-23 - diese vierte Prüfung wurde
am 2026-08-04 durch eine andere ersetzt, siehe "handy.js" ->
"Layout-Umbau": die Zentrierung selbst wurde auf User-Vorgabe aufgegeben**).
Elf Interaktions-Tests (testcase_01, da die
Default-Anlage `beispiel_eg.json` handgepflegt ohne Netzplan-Ursprung ist
und deshalb nirgends ein `data-netz`-Attribut trägt): Klick nimmt das
Werkzeug auf (verschwindet); Klick auf eine Schraube löst sie (weißer
Kreis erscheint, Werkzeug kehrt zurück); auf einer gelösten Schraube kann
keine Messspitze gesetzt werden, eine ANDERE Schraube bleibt normal
nutzbar; Klick auf eine Schraube MIT Messspitze bleibt wirkungslos,
Werkzeug bleibt aufgenommen; Klick auf eine bereits gelöste Schraube dreht
sie wieder ein (weißer Kreis verschwindet, Werkzeug kehrt zurück); eine
wiedereingedrehte Schraube ist wieder ganz normal nutzbar (Popup); bereits
gesetzte Messspitzen bleiben unberührt, wenn das Werkzeug eine ANDERE
Schraube löst; an Steckdosen-Kontakten kann kein weißer Punkt gesetzt
werden; maximal zwei Schrauben gleichzeitig gelöst, ein dritter Versuch
bleibt ohne weiteren weißen Kreis UND legt das Werkzeug zurück; normale
Klicks (Popup) funktionieren danach wieder wie gewohnt; Wiedereindrehen
schafft bei erreichtem Maximum wieder Platz für eine neue Schraube. Ein
Regressionstest für den oben beschriebenen
Positionierungs-Bug: löst eine Schraube, macht danach eine
Messgerät-Interaktion (ON/OFF + Messspitze setzen), löst eine
weitere Schraube - die Position muss beide Male exakt gleich bleiben. Vier
weitere Tests für die Kanten-Kappung (testcase_01, Messspitzen auf
`N1`/`N13` liefern `R:0,60Ω`, siehe bestehender RLOW-Test "Messspitzen auf
demselben L1-Pfad"): Lösen der `RCD1`-Schraube auf diesem Pfad bricht die
Messung tatsächlich auf den Platzhalter `R:---Ω` herunter; Wiedereindrehen
stellt `R:0,60Ω` wieder her; Lösen einer PE-Klemme-Schraube stürzt nicht ab
(kein PE-Teilgraph); Lösen einer UNBETEILIGTEN Schraube (`LS2`, anderer
Stromkreis) lässt eine laufende Messung unverändert (Isolation).

### protokoll_check.js (sim-0bn)

Prüfprotokoll-Check, ausgelöst über die Check-App im Handy (grünes Icon in
der zweiten Reihe des Homescreens, Bildschirm `check-bereit` mit
Prüfen-Button, Entwurf ohne Vorlage: `docs/referenz/check_icon_v1.png`,
`check_app_v1.png`). `pruefeProtokoll(wurzel, { fahrplan, heute })`
entfernt alte Markierungen, prüft und markiert Abweichungen mit der Klasse
`pf-fehler` (CSS in view/protokoll.js), Rückgabe `{ anzahl }`.

- **Regeln** für alles außerhalb der Messtabelle: `model/protokoll_soll.js`,
  übernommen aus `docs/referenz/Pflichtfelder.md` (Arten fest, datum,
  pflicht, auswahl, einsAus, kreuz, nio, angekreuzt, messgeraet, sowie seit
  sim-5tx zahl, keinKreuz, option, text, ortDatumUnterschrift). Geprüft
  werden auch Seite 2 (Mängel, Beurteilung, Abschluss) und die Kreuze im
  Abschluss des Auftraggebers; Unterschrift und Ort/Datum nur beim Prüfer.
  Seit sim-ha0: Anlage nur Pflicht (seit sim-mml auch Standort), Ort ohne Postleitzahl, Stadtwerke
  Stuttgart als Netzbetreiber zulässig. Das Rechtsdrehfeld (Regel mit
  `nurMitDrehstrom`) wird nur geprüft, wenn die Anlage eine
  Drehstromsteckdose oder 5-polige Anschlussdose hat
  (`hatDrehstromEndstelle()`, app.js übergibt `drehstrom`). Bei Ankreuz-
  Punkten (`kreuz`) genügt ein Kreuz, außer der Fahrplan gibt per
  `protokollAnkreuzen` ein Ergebnis vor (`erwarteteKreuze()`): dann muss genau
  dieses angekreuzt sein, z.B. Rechtsdrehfeld n.i.O. bei vertauschten
  Außenleitern oder Spannungsfall n.i.O. (sim-wme).
  `test_protokoll_check.js` prüft, dass jeder Eintrag der Markdown-Datei
  eine Regel hat.
- **Mängel und Beurteilung** (sim-03t, Art `text` mit `punkte`): Die Anlage
  kann in `erwartete_maengel` und `erwartete_beurteilung` Punkte vorgeben
  (`[{ punkt, schluesselwoerter }]`, aus den Tabellen `## Mängel` und
  `## Beurteilung` der `anforderung.md` über `bauteile.md`, nur Zeilen mit
  Schlüsselwörtern). `erwartetePunkte(anlage)` in `model/protokoll_soll.js`
  liefert sie, app.js übergibt sie als `punkte`. Jeder Punkt braucht eines
  seiner Schlüsselwörter im Feld (`enthaeltSchluesselwort()`: Wortanfang,
  über mehrere Wörter, ä/ae = a; nur reine Buchstabenwörter ab 4 Zeichen
  dürfen ein Wortanfang sein, kürzere und solche mit Ziffern wie IP44 müssen
  ganz passen). Fehlt einer, werden alle 11 Linien rot. Mit Mängel-Punkten oder einem Stromkreis im 2/3-Band
  (`zweiDrittelMangel(fahrplan)`, sim-g0o: LS-Art, In und Zs bzw. Zi aus den
  `protokollEintragen`-Schritten, bewertet mit `bewerteAbschaltung()` aus
  `model/abschaltbedingung.js`) verlangen die
  `einsAus`-Regeln mit `beiMaengeln` genau diese Option („Mängel
  festgestellt“, Plakette und „entspricht Regeln“ jeweils „Nein“). Die Abschnittstitel stehen
  als `TITEL_MAENGEL`/`TITEL_BEURTEILUNG` im Modell und werden von
  view/protokoll.js verwendet.
- **Messtabelle**: Sollwerte aus den `protokollEintragen`-Schritten des
  Fahrplans (dieselben Werte wie beim Replay). Die Benutzerzeilen werden
  den Stromkreisen über die beste Gesamtzuordnung zugeordnet (`ordneZu()`,
  Punkte = gleiche Messwerte), die Reihenfolge der Zeilen ist also egal.
  Nr. und Bezeichnung müssen nur ausgefüllt sein. Ausgefüllte Zeilen ohne
  passenden Stromkreis werden rot.
- **Vergleich**: Zahlen streng, Komma/Punkt gleich, Einheit hinter der Zahl
  egal (`gleicherWert()`); Text ohne Groß-/Kleinschreibung, Leerzeichen,
  Satzzeichen, "Straße" = "Str." (`normalisiereText()`); Datum T.M.JJJJ.
  Leer ist falsch, wenn es einen Sollwert gibt. Den richtigen Wert verrät
  der Check nicht.
- Ohne Fahrplan prüft der Check nur die Regeln.
- **Replay füllt alle geprüften Felder aus** (sim-ovt, sim-s4j): Der Fahrplan
  trägt auch die Felder außerhalb der Messtabelle ein, die der Check prüft
  (nicht Ort, Datum und Unterschrift des Auftraggebers), Schritt `protokollFeld({ abschnitt,
  label }, wert)` (`controller/fahrplan_ausfuehrung.js`). Gesucht wird wie im
  Check (`findeAbschnitt()`, `findeZeile()`, `findeTabellenzeile()`, ohne
  `label` der ganze Abschnitt). `wert`: `'i.O.'`/`'n.i.O.'` in einer
  Prüfpunkt-Tabelle, `{ option }` für genau eine Ankreuz-Option, sonst Text
  oder Liste von Texten für die Eingabefelder der Reihe nach; `{heute}`
  (`HEUTE` in `model/protokoll_soll.js`) wird beim Ausführen zum Datum.
  `tools/pruefprotokoll_erstellung.js` erzeugt die Werte aus
  `PROTOKOLL_REGELN` (`feldFuerRegel()`): Kopfdaten, Netz und Messgerät
  zuerst, die übrigen Prüfpunkte in den Abschnitten Besichtigen und Erproben
  (als `protokollFeld`, damit `erwarteteKreuze()` sie nicht als Vorgabe
  liest), am Ende Prüfergebnis und Abschluss sowie Seite 2. Seite 2: je Punkt
  der Anlage eine Linie mit seinem ersten Schlüsselwort (höchstens 11, das
  Demo-Werkzeug lehnt mehr ab), ohne Punkte bleibt sie leer, und der Check
  verlangt dort nichts.
  Ergebnis-Kreuze und nächster Prüftermin folgen dem Mangel wie im Check.
  Die PDF entsteht aus denselben Schritten (`fuelleProtokoll()`), dazu UL.
  `test_fahrplan_ausfuehrung.js` prüft je Testcase, dass der Check nach dem
  Replay kein rotes Feld findet; `test_protokoll_check.js` füllt das
  Protokoll ebenso über den Fahrplan.

### handy.js (2026-08-03)

**Status: erster Schritt umgesetzt** (User-Vorgabe: "wenn du anfängst, bitte
kleine schritte. Fange einfach mit dem Handy und die zwei apps an. erst ohne
funktion.") - siehe Projekt-Memory "Handy-Widget Vision" für die komplette,
mit dem User durchgesprochene Spec (Replay-App, Timer-App).

Sechstes View-Objekt, `HandyView.render(container, anzeigeHoehe)` - aktuell
NUR der Homescreen (Umrandung, Notch, zwei App-Icons), keine Interaktivität
(analog zum ersten Schritt von `schraubendreher.js`: "nur Darstellung").
Geometrie 1:1 aus `C:\Users\rembo\Documents\Classes\Pics\handy.svg`
übernommen (Inkscape-Export, dieselbe Übernahme-Technik wie bei
`schraubendreher.js`/`steckdosen.js` - eine Gruppe mit
`transform="translate(-112.85606,-4.8840661)"`, unverändert kopierte
Original-Koordinaten). Eine Detailfarbe wurde vor dem Übernehmen per
`getComputedStyle()` verifiziert statt nur visuell geschätzt (der Ring im
Timer-Icon sah in einem kleinen Screenshot wie weiß aus, ist aber laut
berechnetem Stil tatsächlich schwarz `rgb(0,0,0)` - Fehleinschätzung beim
ersten Hinsehen korrigiert, bevor sie sich in den Code eingeschlichen hätte).
Die vier optisch identischen Pfeil-Marker der Vorlage (Inkscape dupliziert
pro Linie einen eigenen) wurden zu einem einzigen wiederverwendeten Marker
zusammengefasst.

**Platzierung: RECHTS vom Schraubendreher, nicht links vom Messgerät wie
ursprünglich geplant.** Grund (per `getBoundingClientRect()`-Debugging
gefunden): `#messgeraet` sitzt mit seiner vollen Breite (= Schaltkasten-
Breite) flush am linken Seitenrand der Seite - der sichtbare Abstand
zwischen Div-Rand und der tatsächlichen Messgerät-SVG (~90px bei
`testcase_04`) ist reine `flex; justify-content:center`-Zentrierung
INNERHALB dieser Div, kein freier Platz außerhalb. Links vom Messgerät ist
für ein ~114px breites Handy (skaliert auf Messgerät-Höhe) schlicht kein
Raum vorhanden. Rechts von `#schraubendreher` (in derselben, deutlich
breiteren `#messgeraet-zeile`) ist dagegen reichlich Platz - dieselbe
JS-ABSOLUT-Technik wie bei `positioniereSchraubendreher()`, aber verankert
an `schraubendreherContainer.getBoundingClientRect()` statt am Messgerät.

**Bug beim ersten Versuch gefunden und gefixt:** `handyContainer.style.
position = 'absolute'` wurde ERST NACH `HandyView.render()` gesetzt - in der
kurzen Zeitspanne dazwischen war `#handy` (das im DOM VOR `#messgeraet`
steht) noch ein normales Block-Element mit realer Höhe und schob dadurch
`#messgeraet` im Layout kurzzeitig nach unten. `getBoundingClientRect()`
erzwingt einen synchronen Reflow - die Positionierungsfunktion maß dadurch
eine kurzzeitig verschobene (zu tiefe) Messgerät-Position und übernahm diesen
falschen Wert dauerhaft in `top`, obwohl `#handy` unmittelbar danach wieder
`position:absolute` bekam und das Layout sich sichtbar "korrigierte" - der
bereits berechnete `top`-Wert blieb aber falsch (eine Handy-Höhe zu tief).
**Fix:** `position:absolute` wird jetzt VOR `HandyView.render()` gesetzt,
`#handy` beeinflusst den Layout-Fluss dadurch nie. Per
`getBoundingClientRect()`-Debug-Skript verifiziert (Handy-Top jetzt exakt
gleich Messgerät-Top).

Verifiziert per Screenshot (`#messgeraet-zeile`, `testcase_04`) - Handy
sitzt vertikal bündig mit Messgerät/Schraubendreher, rechts daneben.
`npm test` unverändert (322 Tests) - reines neues View-Modul + additive
Controller-/HTML-Änderung, keine bestehende Logik verändert.

**Fund beim Dokumentieren: es gibt bereits einen alten Roadmap-Stub
`### timer.js`** (siehe unten, unverändert erhalten) mit denselben Eckdaten
wie die neu geplante Timer-App - "Sichtbarer 45-Minuten Timer" plus
Sprachansagen bei 10/35/45 min. Das ist offensichtlich dieselbe
ursprüngliche Idee, jetzt über das Handy konkretisiert (siehe Projekt-Memory
"Handy-Widget Vision") - die drei Sprachansage-Zeitpunkte sind eine
sinnvolle Erweiterung für die künftige Timer-App-Umsetzung, noch nicht
umgesetzt.

**Nachbesserung (2026-08-04), User: "Kannst du bitte das Handy links vom
messgerät hintun. Dann soll Handy, Messgerät und Schraubenzieher nicht
breiter sein als der schaltkasten. Dann bitte die zwei Apps im Handy
alignen."** Drei Änderungen:

1. **Handy jetzt links vom Messgerät** (statt rechts vom Schraubendreher wie
   im ersten Versuch). Um trotzdem innerhalb der Schaltkasten-Breite zu
   bleiben, wird die verfügbare Breite auf JEDER Seite explizit berechnet -
   `messgeraetSvgRect.left - schaltkastenRect.left - LUECKE` (links) bzw.
   `schaltkastenRect.right - messgeraetSvgRect.right - LUECKE` (rechts) -
   beide Werte sind über alle sechs Testcases identisch 90px (Schaltkasten
   ist konstant 640px breit, Messgerät konstant 460px real-skaliert, unab-
   hängig von der Anzahl Stromkreise/Hutschienen - per Debug-Skript über
   alle sechs Testcases verifiziert).
2. **Neue Hilfsfunktion `passendRendern(container, anzeigeHoeheIdeal,
   verfuegbareBreite, renderFn)`** in `controller/app.js`: rendert zunächst
   in der "idealen" Höhe (= Messgerät-Höhe, wie zuvor), misst die
   tatsächlich resultierende Breite, und rendert bei Bedarf ein zweites Mal
   mit einer kleineren Höhe (Seitenverhältnis bleibt erhalten), die exakt in
   die verfügbare Breite passt. Sowohl Handy als auch Schraubendreher laufen
   jetzt durch diese Funktion - Handy schrumpft dadurch spürbar (von
   ~114px auf ~74px Breite bei `LUECKE=16`, Höhe entsprechend von 201px auf
   ~135px), Schraubendreher bleibt bei voller Messgerät-Höhe (sein
   natürlicher Bedarf von ~27px passt ohnehin locker in die 74px Budget).
3. **Icon-Reihe im Handy jetzt horizontal zentriert** (`view/handy.js`) -
   vorher klebten beide Icons oben-links wie in der Vorlage, jetzt mit
   festem `ICON_ABSTAND` (6 Einheiten) zwischen ihnen und die gesamte Reihe
   im Bildschirm zentriert. Umgesetzt über je eine wrappende `<g
   transform="translate(dx,dy)">` pro Icon (Delta zwischen alter und neuer
   Position) - die eigentlichen Rect-/Pfad-Koordinaten bleiben unverändert
   1:1 aus der Vorlage, nur ihre Position verschiebt sich als Ganzes.

**Kleiner Regressions-Stolperstein:** ein bestehender Schraubendreher-Test
(`test_schraubendreher.js`, "BUGFIX - Position bleibt korrekt") hatte den
bisherigen festen Abstand (`+16`) hart einprogrammiert - beim ersten Versuch
mit einem testweise kleineren Abstand (`LUECKE=8`, um dem Handy mehr Budget
zu geben) schlug er fehl. Da 16 für BEIDE Seiten weiterhin komfortabel
ausreicht (Schraubendreher-Bedarf ~27px << 74px Budget), wurde `LUECKE`
wieder auf 16 gesetzt statt den Test anzupassen - kleinster Eingriff, kein
Verhaltensunterschied, der eine Testkorrektur gerechtfertigt hätte.

Verifiziert per Screenshot (`#messgeraet-zeile`, `testcase_04`) und
`getBoundingClientRect()`-Debug (Handy linksbündig an der Schaltkasten-Kante,
Gesamtbreite bleibt unter 640px). `npm test` weiterhin grün (322 Tests).

**Layout-Umbau (2026-08-04), User: "du darfst jetzt mit dem Messgerät und
Schraubenzieher etwas nach rechts. Dafür sollte das Handy grösser. Eine
Einschränkung! Handy, Messgerät und Schraubenzieher dürfen nicht breiter
sein als der Schaltkasten."** Die bisherige Zentrierung des Messgeräts unter
dem Schaltkasten (eine ursprünglich bewusste Design-Entscheidung, siehe
`schraubendreher.js` oben) wurde durch diese neue Vorgabe explizit
aufgehoben - Handy/Messgerät/Schraubendreher werden jetzt als EINE von links
nach rechts gepackte Reihe behandelt, bündig an der linken Schaltkasten-
Kante beginnend, statt das Messgerät mittig zu halten:

1. Schraubendreher wird zuerst in natürlicher (Messgerät-Höhe entsprechender)
   Größe gerendert, NUR um seine tatsächliche Breite zu kennen (Positionierung
   folgt erst ganz am Ende).
2. Das Handy bekommt den REST der Schaltkasten-Breite (`schaltkastenBreite -
   LUECKE - messgeraetBreite - LUECKE - schraubendreherBreite`) - über alle
   sechs Testcases geprüft reicht das für die VOLLE, an der Messgerät-Höhe
   ausgerichtete Größe (640 - 16 - 460 - 16 - ~27 ≈ 121px verfügbar, Handys
   natürlicher Bedarf bei voller Höhe liegt bei ~114px) - `passendRendern()`
   (aus dem ersten Handy-Schritt) bleibt als Sicherheitsnetz bestehen, falls
   eine künftige Variante (breiterer Schraubendreher, schmalerer
   Schaltkasten) das doch nicht hergibt.
3. Das Messgerät wird NICHT mehr über `display:flex;justify-content:center`
   in einer künstlich auf Schaltkasten-Breite aufgeblasenen Box zentriert,
   sondern bekommt seine tatsächliche SVG-Breite als Container-Breite plus
   ein berechnetes `margin-left` (`handyBreite + LUECKE`) - bleibt dabei in
   normalem Layout-Fluss (kein `position:absolute`), damit
   `#messgeraet-zeile` weiterhin automatisch die richtige Höhe aus dem
   Messgerät-Inhalt bezieht.
4. Handy und Schraubendreher werden ERST NACH diesem Margin-Setzen
   positioniert (`positioniereHandy()`/`positioniereSchraubendreher()` lesen
   beide die dann schon finale Messgerät-Position frisch aus dem DOM) - die
   Reihenfolge ist wichtig: Größen (Schritt 1-2) sind unabhängig von
   Positionen, aber jede Position hängt von der vorherigen ab (Handy vom
   Schaltkasten, Messgerät vom Handy, Schraubendreher vom Messgerät).

`index.html`s CSS-Kommentar zu `#messgeraet-zeile`/`#messgeraet` entsprechend
aktualisiert (die alte "bleibt exakt mittig zentriert"-Beschreibung war nach
diesem Umbau falsch geworden) - `justify-content:center` selbst kann bleiben
(harmlos, da die Container-Breite jetzt exakt der SVG-Breite entspricht,
also kein Zentrierungs-Spielraum mehr existiert).

**Abgelöst durch sim-rng (2026-11-26), Layout für Handy und Desktop:** Die
gepackte Reihe oben (`passendRendern()`, `positioniereHandy()`,
`positioniereSchraubendreher()`, absolute Positionierung) gibt es nicht mehr.
`index.html` setzt eine Spalte (`#spalte`, höchstens 780 px, zentriert) mit
fünf Blöcken untereinander: Steckdosen, Schaltkasten, Messgerät,
Werkzeugzeile (`#werkzeugzeile`, Flexbox: Handy, Schraubendreher, später
die Legende aus sim-4su) und Prüfprotokoll. Alles steht im normalen
Layout-Fluss. Die SVGs skalieren per CSS über ihre viewBox
(`width: 100%; height: auto`), die gerenderten SVGs und damit die
Referenzbilder `anlage.svg` bleiben unverändert. Das Messgerät hat
`max-width: 460px`: auf dem Desktop genau seine gerenderte Breite, auf dem
Handy die volle Spaltenbreite. Handy und Schraubendreher werden auf eine
feste Höhe von 200 px gerendert (`WERKZEUG_HOEHE` in `controller/app.js`);
der Schraubendreher-Container behält seine Mindestgröße, solange das
Werkzeug aufgenommen ist, damit das Handy nicht verrutscht. Das Protokoll
bekommt keine Pixelbreite mehr, sondern füllt die Spalte; Eingabefelder in
Tabellenzellen füllen ihre Zelle (`view/protokoll.js`), sonst würde die
Tabelle auf 360 px über den Rand ragen. `<meta name="viewport">` ist gesetzt
(ohne `user-scalable=no`, Pinch-Zoom bleibt möglich).

Die beiden folgenden Absätze beschreiben den Stand vor sim-rng (historisch):

**Regressionstest angepasst statt gelöscht:** `test_schraubendreher.js`
hatte einen Test "Messgerät bleibt trotz Schraubendreher exakt mittig unter
dem Schaltkasten zentriert" - dessen Prämisse durch die neue User-Vorgabe
bewusst hinfällig wurde. Ersetzt durch einen Test derselben Kategorie, der
die NEUE Invariante prüft: Handy linksbündig an der Schaltkasten-Kante,
Messgerät überlappt das Handy nicht, Schraubendreher-rechte-Kante bleibt
innerhalb der Schaltkasten-rechten-Kante.

Verifiziert per Screenshot + `getBoundingClientRect()`-Debug (Handy jetzt
114px statt vorher 74px breit, Schraubendreher endet bei 653px, Schaltkasten
bei 660px - acht Testcase_04-Werte, gilt aber generisch über alle sechs
Testcases, da Schaltkasten/Messgerät-Breiten testcase-übergreifend konstant
sind). `npm test` weiterhin grün (322 Tests, ein Test inhaltlich ersetzt).

**Icon-Größe/Abstand nachgezogen (2026-08-04), User hatte die exportierte
`view/handy.js`-Zeichnung selbst in Inkscape nachbearbeitet ("die icons sind
kleiner geworden, ich habe sie auch mehr in die Mitte versetzt") und danach
gebeten, diese Änderung zu übernehmen.** Werte aus dem bearbeiteten Export
abgemessen (Icon-Rechtecke tragen dort einen `matrix(...)`-Transform -
zurückgerechnet auf Vorlage-Koordinaten ergab: Icons um Faktor ~0,887
verkleinert, `ICON_ABSTAND` von 6 auf ~2,16 geschrumpft, `ICON_Y` praktisch
unverändert ~17). Umgesetzt als neue Konstante `ICON_SKALIERUNG = 0.887`
(`ICON_BREITE`/`ICON_HOEHE` daraus abgeleitet, Seitenverhältnis bleibt
erhalten). **Wichtig, sonst optischer Fehler:** die vorherige Version
(Runde davor, `ICON_ABSTAND` horizontal zentriert) setzte `ICON_BREITE`/
`ICON_HOEHE` direkt als Rect-`width`/`height` - das genügte, weil sie exakt
der Original-Vorlagengröße entsprachen (kein Skalierungsbedarf). Jetzt, wo
die Icons kleiner sein sollen, würde dasselbe Vorgehen NUR das Rechteck
schrumpfen, nicht das Glyph darin (Ring-Pfeil bzw. Punkte-Pfad), das
weiterhin die absoluten Vorlage-Pfadkoordinaten nutzt - das Glyph würde über
den Rand hinausragen. Fix: `icon1Gruppe`/`icon2Gruppe` bekommen jetzt einen
kombinierten `translate(zielX,zielY) scale(ICON_SKALIERUNG)
translate(-originalX,-originalY)`-Transform (Pivot = Rect-Ecke in
Original-Vorlage-Koordinaten) - Rect UND Glyph bleiben unverändert in
Original-Größe im Code, werden aber als Ganzes gemeinsam skaliert und an die
neue, zentrierte Zielposition verschoben (dieselbe Technik, die Inkscape
selbst beim Skalieren in der Vorlage verwendet hat).

Verifiziert per Screenshot (`view/handy.js` isoliert gerendert, mit dem vom
User bearbeiteten Export visuell verglichen) - Icons erkennbar kleiner,
Glyphen korrekt mitskaliert (kein Überstand), Reihe weiterhin zentriert.
`npm test` weiterhin grün (322 Tests, reine `view/handy.js`-Änderung).

**Mikrofon-Schlitz ergänzt (2026-08-04), User-Klarstellung zum vermeintlichen
"Home-Indikator-Balken" aus derselben bearbeiteten Vorlage: "das ist kein
Home-Indikator-Balken, dieser weiße Streifen soll das Mikro darstellen -
bitte so übernehmen, auch diese schwarz drum herum".** Neues `<rect>`
(grau `#999999`, schwarze Umrandung `stroke:#000000`) unten mittig, Position
aus demselben bearbeiteten Export abgemessen (Umrechnung von dessen
flachem/finalem Koordinatensystem zurück auf die in `view/handy.js` sonst
durchgängig verwendeten Vorlage-Koordinaten, siehe die feste Verschiebung
`translate(-112.85606,-4.8840661)` der äußeren Gruppe `g`).

**Regression beim ersten Versuch, selbst gefunden:** der Mikrofon-Schlitz
landete zunächst komplett auf weißem statt dunklem Grund - der
Bildschirm-Rect deckte in `view/handy.js` noch seine ursprüngliche VOLLE
Höhe ab (`89.329048`), während er im User-Export sichtbar VERKÜRZT war
(`85.007149`), wodurch dort der dunkle Gehäuserand unten sichtbar bleibt
und der Mikrofon-Schlitz auf DIESEM dunklen Rand liegt, nicht auf dem
Bildschirm selbst. Fix: neue Konstante `SCREEN_HOEHE = 85.007149`
(`SCREEN_X`/-`Y`/-`BREITE` bleiben unverändert - nur die Höhe wurde in der
Vorlage gekürzt). Per Screenshot verifiziert, direkter Vergleich mit dem
bearbeiteten Export bestätigt jetzt denselben dunklen Rand um den
Mikrofon-Schlitz. `npm test` weiterhin grün (322 Tests).

**Erste Navigation umgesetzt (2026-08-04): Replay-Icon → "Replay bereit" →
X → zurück zum Homescreen.** User-Vorgabe, ganz bewusst klein geschnitten
("Bitte immer kleine Schritte"): NUR das weiße Replay-Icon ist klickbar, das
blaue Timer-Icon bleibt vorerst inaktiv (eigener, späterer Schritt). Play-/
Schritt-Button in der neuen Ansicht sind ebenfalls noch ohne Funktion (reine
Darstellung) - nur die Navigation selbst (hin und zurück) wurde umgesetzt.

**Vorlage hat FÜNF Handy-Zustände, nicht nur den Homescreen** - User hatte
`handy.svg` um vier weitere, fertig gezeichnete App-Zustände erweitert (je
ein "läuft"/"bereit"-Paar für Replay und Timer, siehe Projekt-Memory
"Handy-Widget Vision"). Jeder Zustand ist in der Vorlage eine komplett
EIGENE, separat positionierte Bauteilgruppe mit eigenen absoluten
Koordinaten (kein gemeinsames, wiederverwendbares Koordinatensystem über
alle Zustände hinweg). Um trotzdem jede Pfad-/Rect-Koordinate 1:1
unverändert aus der Vorlage übernehmen zu können (wie bei allen anderen
View-Objekten dieses Projekts), wird der feste Koordinaten-Versatz zwischen
der Ziel-Bauteilgruppe und der Homescreen-Gruppe EINMALIG berechnet
(`REPLAY_BEREIT_DX/DY = homescreenOrigin - zielGruppenOrigin`, aus den
jeweiligen äußeren Umrandungs-Rects) und per `replayBereitX(x)`/
`replayBereitY(y)`-Hilfsfunktionen auf jede aus der Vorlage kopierte
Koordinate angewendet - Herleitung/Verifikation der Umrechnung (Rundprobe:
umgerechnete Umrandungs-Koordinaten der Zielgruppe ergeben exakt die
Homescreen-Koordinaten) erfolgte über ein Node-Skript, das die Matrix-Werte
aus der Vorlage direkt nachrechnete.

**Gehäuse (Umrandung/Notch/Mikrofon) in eine eigene Funktion
`zeichneGehaeuse()` ausgelagert**, unconditional vor dem eigentlichen
Screen-Inhalt gezeichnet - diese drei Elemente sind physisch am Gerät und
unabhängig vom angezeigten Screen (Homescreen oder eine App) immer gleich.
`zeichneHomescreen()`/`zeichneReplayBereit()` zeichnen nur noch den
eigentlichen Bildschirminhalt (Hintergrundfarbe + Icons/Buttons).

**Bug 1, selbst beim Testen gefunden: Klick auf das Replay-Icon registrierte
zunächst NICHT.** Das Icon-Rect hat `fill: none` (nur die Umrandung ist
sichtbar, der Rest ist transparent) - ein SVG-Element mit `fill:none`
reagiert standardmäßig NICHT auf Klicks in seiner transparenten Mitte, der
Klick "fällt durch" zum darunterliegenden (weißen) Bildschirm-Hintergrund.
Fix: `'pointer-events': 'all'` auf dieses Rect - macht es unabhängig von
seiner sichtbaren Füllung über seine GESAMTE Fläche klickbar. Gefunden über
einen Playwright-Regressionstest, der exakt diesen Klick-Callback prüft
(nicht nur die Darstellung).

**Bug 2, selbst beim Testen gefunden: die Sanduhr sah wie ein simples
Dreieck aus, nicht wie eine Sanduhr.** Das gemeinsame `STERN_PFAD`-Motiv
(ein 3-seitiger "Stern" mit alternierendem Innen-/Außenradius, siehe
`ICON_SKALIERUNG`-Kommentar oben zur Wiederverwendung desselben Pfads für
mehrere Icons) ergibt ALLEIN unter der für die Sanduhr vorgesehenen
Transform-Matrix nur ein simples, gefülltes Dreieck - verifiziert durch
Isolieren des Pfads in einer eigenen Testdatei (nur dieses eine `<path>`,
nichts sonst) und Rendern. Die Vorlage überlagert dafür tatsächlich ZWEI
Instanzen des Pfads: eine normal gefüllte (untere Dreieckshälfte) UND eine
ZWEITE, schwarz gefüllte mit einer sehr dicken weißen Umrandung
(`stroke-width: 8.0867`) - die dicke Umrandung selbst bildet die sichtbare
"hohle" obere Dreieckshälfte (die schwarze Füllung dahinter ist auf
schwarzem Hintergrund unsichtbar). Gefunden durch systematisches Abtasten
der Vorlage per `document.elementFromPoint()` an mehreren Pixeln der
sichtbaren "hohlen" Kontur, bis das zweite, bis dahin übersehene Element
(`path4-9-4-5-7-0`) identifiziert war - ein reines "Text lesen"-Vorgehen
hatte das zweite Element nicht zuverlässig zugeordnet, da mehrere
optisch identische Duplikate dieses Pfads in der Vorlage existieren (je
einer pro Handy-Zustand) und ihre `transform`-Werte sich nur in den
Ziffern unterscheiden.

**Ergebnis:** `view/handy.js` exportiert jetzt `HandyView.render(container,
anzeigeHoehe, zustand = 'homescreen', callbacks = {})` -
`zustand`/`callbacks` sind neue, rückwärtskompatible Parameter (ohne sie
verhält sich `render()` exakt wie vorher: Homescreen, nicht interaktiv).
`controller/app.js` hält den Handy-Zustand in einer lokalen Variable
(`handyZustand`) und ruft bei Klick auf das jeweilige Icon/den X-Button
`renderHandy(handyHoehe)` mit dem neuen Zustand erneut auf - `handyHoehe`
bleibt dabei über Zustandswechsel hinweg konstant (aus dem initialen
`passendRendern()`-Aufruf), da sich die äußere Handy-Größe nicht ändert,
nur der Bildschirminhalt.

Verifiziert per Screenshot-Sequenz in der ECHTEN App (`testcase_04`):
Homescreen → Klick auf Replay-Icon → "Replay bereit"-Ansicht → Klick auf X
→ zurück zum Homescreen, alle drei Zustände korrekt dargestellt. `npm test`
weiterhin grün (322 Tests, keine neuen Testfälle - reine `view/handy.js`/
`controller/app.js`-Änderung, kein bestehendes Verhalten geändert).

**Zweite Navigation umgesetzt (2026-08-04): Timer-Icon → "Timer bereit" → X
→ zurück zum Homescreen** (User: "mache den Timer. Wenn du den timer icon
drückst, dann soll das untere rechte bild erscheinen."). Analog zu
"Replay bereit" - Play-Button bewusst noch ohne Funktion (User: "lass den
erst ohne funktion. es kommt aber noch eine!" - eine künftige, noch nicht
spezifizierte Funktion ist also ausdrücklich angekündigt).

**Diesmal ein ANDERES Umsetzungsmuster gewählt als bei "Replay bereit":**
statt jede Koordinate einzeln per Hilfsfunktion (`replayBereitX/Y()`) zu
verschieben, wird die komplette "Timer bereit"-Zeichnung in EINE äußere `<g
transform="translate(TIMER_BEREIT_DX,TIMER_BEREIT_DY)">` gepackt - alle
Koordinaten/Pfade darin bleiben dadurch UNVERÄNDERT (buchstäblich aus der
Vorlage kopiert), die Gruppe selbst übernimmt die komplette Positionierung
auf einmal. Robuster als das Pro-Koordinate-Verschieben, sobald ein Element
bereits einen EIGENEN Transform trägt (hier: der Ring-Pfad `path1-8-7` sowie
der Play-Button, beide mit eigener Matrix/Skalierung) - dort hätte der
Versatz erst korrekt mit dem bestehenden Transform verrechnet werden müssen,
statt ihn einfach am Ende zu addieren. `zeichneReplayBereit()` bewusst NICHT
rückwirkend auf dieses Muster umgestellt (funktionierender Code, keine
Notwendigkeit für eine Umstellung ohne konkreten Anlass).

**User-Vorgabe zur Ring-Geometrie explizit bestätigt:** der blaue Ring
(`path1-8-7`) deckt tatsächlich ~306° von 360° ab (kleine Lücke von ca. 54°)
- passend zu "Achte darauf, dass der blaue Kreis fast geschlossen ist".
`d`-Pfad 1:1 unverändert aus der Vorlage übernommen (nur der allererste,
ABSOLUTE Punkt der `d`-Zeichenkette braucht überhaupt einen Koordinaten-
bezug zur Homescreen-Gruppe - der Rest sind relative Bogensegmente, die von
der äußeren `<g>`-Verschiebung automatisch mitgenommen werden).

**"45:00"-Text-Stil aus der Vorlage übernommen mit einer Cleanup-Entscheidung:**
der äußere `<text>`-Stil der Vorlage sagt `fill:#0000ff` (blau), wird aber
vom inneren `<tspan>` mit `fill:#ffffff;stroke-opacity:0` überschrieben - die
TATSÄCHLICH sichtbare Farbe ist also weiß, nicht blau. Hier vereinfacht
direkt als `fill:#ffffff` auf einem einzelnen `<text>`-Element (ohne
verschachteltes `<tspan>`) umgesetzt - dieselbe Vereinfachung wie schon beim
X-Button-Text zuvor.

**Ein kleines, kaum sichtbares Element bewusst NICHT übernommen:** an dieser
Stelle liegt in der Vorlage noch ein winziges graues Punkt-Icon (grauer Ring
+ schwarzer Punkt, `path7-2-4-6-2`/`path7-3-5-3-8-2`) ohne erkennbare
Funktion - wirkt wie ein Kopier-Artefakt aus dem iterativen Bearbeiten der
Vorlage, nicht wie ein bewusst platziertes Element. User-Entscheidung: "Wenn
der Punkt kaum sichtbar ist, bitte ignorieren." Bewusst ausgelassen.

Verifiziert per Screenshot-Sequenz in der ECHTEN App (`testcase_04`):
Homescreen → Timer-Icon → "Timer bereit" (Ring ~306° geschlossen, "45:00",
blauer Play-Button, X) → zurück zum Homescreen; Replay-Navigation im selben
Testlauf als Regressionscheck erneut bestätigt. `npm test` weiterhin grün
(322 Tests, keine neuen Testfälle).

**Regression, vom User gemeldet ("du hast die kamera irgendwie verloren"):
der Notch (Kamera-Kreis oben mittig) war in ALLEN drei Zuständen
verschwunden.** Ursache: beim Auslagern der ursprünglichen
`render()`-Funktion in `zeichneGehaeuse()` (siehe "Erste Navigation
umgesetzt" oben) wurde Notch+Mikrofon versehentlich VOR den Screen-Inhalt
gezeichnet. Geometrisch liegt der Notch aber INNERHALB des Screen-Bereichs
(Screen beginnt knapp oberhalb des Notchs) - das undurchsichtige
Screen-Rechteck, jetzt NACH dem Notch gezeichnet, deckte ihn komplett zu.
Im ursprünglichen (noch nicht in Funktionen aufgeteilten) Code war die
Reihenfolge zufällig korrekt (Screen vor Notch) - beim Aufteilen in
`zeichneGehaeuse()` (Körper+Notch+Mikrofon in einer Funktion, komplett vor
dem Screen-Inhalt aufgerufen) ging diese Reihenfolge verloren, ohne dass es
beim Testen auffiel (der Notch wurde in den bisherigen Screenshot-
Vergleichen nicht gezielt geprüft).

**Fix:** `zeichneGehaeuse()` in zwei Funktionen aufgeteilt -
`zeichneGehaeuseKoerper()` (nur die äußere Umrandung, weiterhin VOR dem
Screen-Inhalt) und `zeichneNotchUndMikrofon()` (Notch + Mikrofon-Schlitz,
jetzt NACH dem Screen-Inhalt, siehe `render()`). Mikrofon-Schlitz war von
diesem Bug nicht betroffen (liegt unterhalb des Screen-Bereichs, siehe
"Mikrofon-Schlitz ergänzt" oben), wird der Einfachheit halber aber am
selben Ort gezeichnet, da beide Elemente physisch/zustandsunabhängig
zusammengehören.

Verifiziert per Screenshot aller drei Zustände (Homescreen, Replay bereit,
Timer bereit) nebeneinander - Notch in allen dreien wieder sichtbar. `npm
test` weiterhin grün (322 Tests, keine neuen Testfälle - reiner
Zeichenreihenfolge-Fix).

**Ring-Lücke korrigiert (2026-08-04), User: "vorhin habe ich gesagt, wenn du
auf den timer icon drückst, dann kommt der timer screen. der blaue kreis
sollte aber fast geschlossen sein. Hier ist er ab leicht offen."** Ursache:
NICHT ein eigener Umsetzungsfehler, sondern eine STALE Kopie - der `d`-Pfad
von `path1-8-7` (Ring der "Timer bereit"-Ansicht), den ich beim ersten
Umsetzen aus der Vorlage übernommen hatte, war zu diesem Zeitpunkt korrekt,
der User hat `handy.svg` aber ZWISCHENZEITLICH weiter bearbeitet (Ring-Lücke
deutlich verkleinert) - meine Kopie im Code blieb auf dem alten Stand.

**Diagnose-Weg, der zur Wurzel führte:** ein Vergleich zweier Screenshots
(mein Render vs. ein Crop der Vorlage) zeigte einen sichtbar größeren
Lücken-Winkel bei mir. Erst eine Nachrechnung der tatsächlichen
Bogen-Endpunkte aus dem `d`-Pfad (Start-/Endwinkel relativ zum Kreismittel-
punkt, nicht die `sodipodi:start`/`sodipodi:end`-Werte, die nur
Inkscape-interne Bearbeitungs-Metadaten sind und vom eigentlichen
`d`-Attribut abweichen können) bestätigte: meine gespeicherte Kopie ergab
geometrisch tatsächlich eine ~54°-Lücke - stimmte also intern konsistent,
war nur nicht mehr aktuell. **Den entscheidenden Unterschied lieferte erst
ein Direktvergleich des LIVE aus dem DOM ausgelesenen `d`-Attributs
(`element.getAttribute('d')`, in der aktuell auf der Platte liegenden
`handy.svg` frisch geladen) gegen meine im Code hinterlegte Kopie** - beide
unterschieden sich in den Bogen-Radien-Zahlen, obwohl Startpunkt und
Kreismittelpunkt identisch geblieben waren. Lehre für künftige Male: bei
Verdacht auf eine veraltete Kopie aus einer vom User weiterbearbeiteten
Vorlage-Datei immer die Datei FRISCH neu einlesen, nicht auf eine frühere
Lektüre im Gesprächsverlauf verlassen.

**Fix:** `d`-Pfad des Rings in `zeichneTimerBereit()` durch den aktuellen
Wert aus `handy.svg` ersetzt (`m 140.49241,229.65801 a 12.852182,12.85218 0
0 1 12.75815,12.84823 ...`) - deckt jetzt denselben, fast vollständigen
Kreis mit nur einer winzigen Lücke oben ab wie in der Vorlage. Play-Button/
Text/X-Button unverändert (beim erneuten Volllesen der Datei bestätigt,
dass sich sonst nichts an der "Timer bereit"-Ansicht geändert hatte).

Verifiziert per Screenshot, direkt mit dem Vorlage-Crop verglichen - Lücke
jetzt sichtbar minimal, wie gefordert. `npm test` weiterhin grün (322 Tests,
keine neuen Testfälle - reine Pfad-Daten-Korrektur).

### Play/Pause-Umschaltung (2026-08-05) - KEINE eigene "läuft"-Ansicht

**Design-Diskussion vor der Umsetzung, User: "Bei Punkt 1. Brauchen wie
überhaupt diese ansicht? Wir druecken auf play, dann laeuft es durch.
Beziehungsweise, die Pfeil icon kann einfach auf Pause wechseln."** Der für
morgen (2026-08-05) angekündigte nächste Schritt war ursprünglich, eine
komplett separate "Replay läuft"-Zeichnung zu bauen (mit eigener
Koordinaten-Umrechnung, analog zu "Timer bereit"). Der User hat das
verworfen: **kein neuer Zustand nötig** - dieselbe "bereit"-Zeichnung bleibt
bestehen, nur der Button-Inhalt wechselt (Play+Schritt ↔ nur Pause).
Gilt identisch für Replay UND Timer (per Rückfrage bestätigt, User: "ich
meinte man braucht keine neue Ansicht! da sich nur der startknopf zum
pauseknopf ändert").

**Umfang dieses Schritts bewusst eng gehalten (User: "bitte kleine schritte
machen. also erst den button tausch... Countdown und Fahrplan abspielen
bitte separat"):** NUR der visuelle Button-Tausch + Zustands-Flag, OHNE
echte Funktion dahinter - keine Sanduhr-Rotation, kein Countdown-Herunter-
zählen, kein Fahrplan-Abspielen. Diese drei folgen als eigene, spätere
Schritte.

**API-Erweiterung `view/handy.js`:** `HandyView.render()`s `callbacks`-
Objekt bekommt zwei neue Einträge - `laeuft` (boolean, KEIN neuer
`zustand`-String) und `onPlayKlick`/`onPauseKlick`. `zeichneReplayBereit()`
und `zeichneTimerBereit()` verzweigen jetzt intern auf `laeuft`, statt dass
`render()` einen weiteren `zustand`-Fall braucht.

**Zwei Ausrichtungs-Korrekturen, vom User explizit verlangt ("guck dass bei
dem replay die button gleich gross sind, und aligend" / "guck bitte dass
die Pfeil und Pause buttons aufeinander liegen, und nicht verschoben"):**
1. **Replay Play-/Schritt-Button vereinheitlicht:** hatten in der Vorlage
   leicht unterschiedliche Maße (Play: 19.850899×15.778917, Schritt:
   19.596401×15.269919, unterschiedliches Y) - Handzeichnungs-Ungenauigkeit,
   nicht beabsichtigt. Neue Konstanten `REPLAY_BUTTON_X/Y/BREITE/HOEHE/RX/RY`
   (Play-Button-Maße als Kanon), beide Buttons nutzen sie jetzt identisch.
   Das Schritt-Button-GLYPH (Punkte+Pfeil, eigene absolute Vorlage-
   Koordinaten) wird dafür um einen kleinen, aus der Mittelpunkt-Differenz
   alt/neu berechneten Versatz (`STEP_GLYPH_VERSATZ_X/Y`, ≈0,13/-0,21
   Einheiten) verschoben, damit es im (jetzt geringfügig größeren) Rahmen
   weiterhin zentriert sitzt.
2. **Play- und Pause-Button liegen für BEIDE Apps exakt aufeinander:** bei
   Replay teilen sich Play- und Pause-Button dieselben
   `REPLAY_BUTTON_*`-Konstanten; bei Timer nutzen beide dieselbe
   `playPauseGruppe` (identische `matrix(...)`-Transform-Zeichenkette) -
   nur das Kind-Element (Dreieck-Pfad vs. zwei Balken-Rects) wird je nach
   `laeuft` ausgetauscht, nie die Position/Größe der Gruppe selbst.

**Pause-Glyphen (zwei Balken) 1:1 aus der Vorlage übernommen, nicht neu
gezeichnet** (User: "Der Pause Icon existiert bereits in handy.svg. Da wird
der pfeil einfach nur die zwei vertikale balken ersetzt."):
- **Replay-Pause:** Balken-Koordinaten relativ zur EIGENEN Button-Ecke der
  Vorlage (deren "Replay läuft"-Zustand, mittig links: `rect3-0-3` als
  Button-Rahmen, `rect7-4`+`rect7-4-0` als Balken) ausgemessen und auf
  `REPLAY_BUTTON_X/Y` übertragen (relativer Versatz + Zielecke, wie bei den
  anderen Koordinaten-Umrechnungen in dieser Datei). `rect3-0-3` hat
  zufällig exakt dieselbe Breite/Höhe wie der vereinheitlichte
  `REPLAY_BUTTON_*`-Kanon - keine Skalierung nötig, nur Addition.
- **Timer-Pause:** analog, Balken-Koordinaten relativ zur Button-Ecke der
  Vorlage-eigenen "Timer läuft"-Gruppe (`rect3-1` als Rahmen, `rect7`+
  `rect7-0` als Balken) ausgemessen und auf die Play-Button-Ecke (116.81491/
  263.40616, dieselbe `matrix(...)`-Gruppe) übertragen. Auch hier: beide
  Vorlage-Rahmen (`rect3`/`rect3-1`) haben zufällig identische Breite/Höhe.

**Controller-Wiring:** neue Variable `handyLaeuft` (zusätzlich zu
`handyZustand`) in `controller/app.js` - Play-Klick setzt sie auf `true`,
Pause-Klick auf `false`, beide lösen nur `renderHandy(handyHoehe)` erneut
aus (kein `handyZustand`-Wechsel). Icon-Klicks UND der X-Button setzen
`handyLaeuft` zusätzlich zurück auf `false`, damit eine App beim erneuten
Öffnen immer im "bereit"-Zustand mit Play-Button startet, nicht versehentlich
im zuletzt verlassenen "läuft"-Zustand.

Verifiziert per Screenshot-Sequenz in der ECHTEN App (`testcase_04`): Replay
bereit → Play → läuft (Sanduhr-Screen zeigt nur noch Pause) → Pause →
wieder bereit → X → Homescreen; separat Timer bereit → Play → läuft (Ring-
Screen zeigt nur noch Pause) → Pause → wieder bereit. Beide Buttons
(Play/Pause) liegen jeweils pixelgenau übereinander (kein sichtbarer
Sprung beim Umschalten). `npm test` weiterhin grün (322 Tests, keine neuen
Testfälle - reine `view/handy.js`/`controller/app.js`-Änderung).

**Bewusst NICHT Teil dieses Schritts** (User: "Countdown und Fahrplan
abspielen bitte separat"): Sanduhr-Rotation (45°/Sekunde, rein kosmetisch,
startet bei Play/stoppt bei Pause, siehe Projekt-Memory "Handy-Widget
Vision" für die volle Design-Diskussion dazu); Timer-Countdown (Ring
schrumpft/Zahl zählt runter); tatsächliches Fahrplan-Abspielen. Alle drei
folgen als eigene, spätere Schritte.

### Fahrplan laden (2026-08-05) - erster Schritt zur echten Replay-Funktion

**Design-Diskussion vor der Umsetzung:** User schlug vor, `fahrplan.json`
nicht als JSON per `fetch()` zu laden, sondern in eine JS-Datei zu
konvertieren, die dann als Code importiert wird ("macht es sinn, den
fahrplan nicht in ein einfache js file zu konvertieren"). Dagegen
entschieden: welche Anlage geladen ist, steht erst zur Laufzeit fest (über
den `?anlage=...`-URL-Parameter) - ob dafür `fetch()` auf JSON oder
`import()` auf eine JS-Datei läuft, ist in beiden Fällen ein asynchroner
Ladevorgang, keine echte Vereinfachung. `anlage.json` wird schon exakt so
(fetch, gleicher Ordner) geladen - denselben, bereits bewährten Mechanismus
für `fahrplan.json` zu nutzen vermeidet einen zusätzlichen Konvertierungs-
schritt in der Offline-Erzeugung (`tools/pruefprotokoll_erstellung.js`).

**Zweiter Teil der User-Vorgabe, umgesetzt:** "Wenn fahrplan nicht
existiert, dann gibt es auch keinen replay app icon auf dem Handy und
nichts kann gestartet werden." - kein ausgegrautes Icon, keine
Fehlermeldung, das Icon fehlt einfach komplett.

**`model/anlage.js`:** neue Funktion `Anlage.ladeFahrplan(anlagePfad)`,
1:1 nach dem Vorbild von `Anlage.ladeGraph()` (Pfad-Ableitung per
`.replace(/anlage\.json$/, 'fahrplan.json')`, liefert `null` statt zu
werfen bei 404). `controller/app.js`s `start()` lädt den Fahrplan direkt
nach dem Graph (`const fahrplan = await Anlage.ladeFahrplan(pfad);`) - noch
OHNE jede Ausführungslogik, bewusst nur das Laden, um diesen Schritt klein
zu halten (User: "kleine Schritte").

**`view/handy.js`s `zeichneHomescreen()`** bekommt einen neuen Parameter
`replayVerfuegbar` - fehlt er (bzw. ist `false`), wird der komplette
"Icon 2"-Block (Replay) übersprungen, und das Timer-Icon rückt ALLEIN in
die Bildschirmmitte (`iconReiheBreite` wird bei fehlendem Replay-Icon auf
die Breite eines einzelnen Icons reduziert, statt mit einer Lücke rechts
stehen zu bleiben). `controller/app.js` reicht `replayVerfuegbar: fahrplan
!== null` durch.

**Regressions-Stolperstein beim Testen selbst gefunden:** der erste
Testversuch nutzte `anlagen/beispiel_eg.json` (die Default-Anlage ohne
Testcase-Ordner) als "Anlage ohne Fahrplan"-Fall - zeigte aber
fälschlicherweise weiterhin BEIDE Icons. Ursache: `Anlage.ladeGraph()`s
(und jetzt auch `ladeFahrplan()`s) Pfad-Ableitung per
`.replace(/anlage\.json$/, ...)` funktioniert nur, wenn die Datei WÖRTLICH
`anlage.json` heißt - bei `beispiel_eg.json` (anderer Dateiname) matcht die
Regex nicht, `.replace()` bleibt wirkungslos, und der Pfad bleibt
unverändert `anlagen/beispiel_eg.json` - `ladeFahrplan()` fetcht dadurch
versehentlich die ANLAGE-Datei selbst nochmal, bekommt eine gültige Antwort
(`.ok === true`) und hält das fälschlich für einen vorhandenen Fahrplan.
**Das ist keine neue Einschränkung, sondern eine bereits bestehende
Eigenschaft von `ladeGraph()`**, hier nur zum ersten Mal sichtbar geworden,
weil `beispiel_eg.json` als einzige Anlage im Projekt nicht `anlage.json`
heißt (alle Testcase-Ordner heißen exakt so). Kein Fix nötig für den
aktuellen Scope (betrifft nur die Sonderdatei `beispiel_eg.json`, nicht die
sechs echten Testcases) - für den echten Test wurde stattdessen
`testcase_04`s `fahrplan.json` temporär beiseitegelegt (korrekt benannter
Pfad, aber Datei fehlt) - dort funktionierte die Erkennung sofort korrekt.

Verifiziert: `testcase_04` (hat `fahrplan.json`) zeigt beide Icons;
`testcase_04` mit temporär entfernter `fahrplan.json` zeigt NUR das
Timer-Icon, zentriert. `npm test` weiterhin grün (322 Tests, keine neuen
Testfälle - alle sechs Testcases haben eine `fahrplan.json`, bestehendes
Verhalten dadurch unverändert).

**Nächste Schritte (noch nicht umgesetzt, siehe Diskussion mit dem User):**
ein Ein-Schritt-Ausführer (neues Modul, Geschwister zu
`tools/messgeraet_steuerung.js`, aber mit echten DOM-Klicks statt
Playwright-Locators) - inkrementell nach Funktionstyp aufgebaut (zuerst nur
`messspitzeSetzen`, dann `schraubeSchalten`, usw.), verdrahtet an den
Schritt-Button; danach Play = derselbe Ein-Schritt-Aufruf im
2-Sekunden-Takt.

### Ein-Schritt-Ausführer, erste Funktion (2026-08-05) - `messspitzeSetzen`

**Neues Modul `controller/fahrplan_ausfuehrung.js`** - Geschwister zu
`tools/messgeraet_steuerung.js` (das dieselben Aktionen für Playwright,
externe Automatisierung, bereitstellt), aber für die ECHTE, bereits im
Browser laufende App gebaut. Exportiert `fuehreSchrittAus(schritt)` -
nimmt genau EIN Objekt aus `fahrplan.json`s `schritte[]` (`{funktion,
argumente}`) entgegen. User-Vorgabe befolgt ("erst gucken ob es prinzipiell
funktioniert. z.B. replay nur mit messspitzen."): nur `funktion ===
'messspitzeSetzen'` löst tatsächlich einen Klick aus, jeder andere
`funktion`-Name wird kommentarlos übersprungen (kein Fehler).

**Bug beim ersten Versuch selbst gefunden: `element.click()` funktioniert
NICHT auf SVG-Elementen** in diesem Browser - `typeof
svgCircleElement.click` ist `'undefined'` (anders als bei `HTMLElement`,
wo `.click()` eine Standardmethode ist). Verifiziert über ein isoliertes
Playwright-Skript (`document.querySelector('circle').click` direkt
geprüft). **Fix:** statt `.click()` wird ein echtes `MouseEvent('click', {
bubbles: true, cancelable: true })` per `element.dispatchEvent(...)`
ausgelöst - funktioniert für JEDES Element (HTML/SVG gleichermaßen), da
`addEventListener('click', ...)` (siehe `view/schaltkasten.js`) auf das
Event-Objekt reagiert, unabhängig davon, ob es vom Nutzer oder
programmatisch ausgelöst wurde.

**`messspitzeSetzen({bauteil, netz})`** baut denselben CSS-Selektor wie
`tools/messgeraet_steuerung.js`s gleichnamige Funktion (`#schaltkasten svg
circle[data-bauteil="..."][data-netz="..."]`, beide Teile optional) und
klickt (per `dispatchEvent`) das erste Treffer-Element - dieselben
`data-bauteil`/`data-netz`-Attribute, die `view/schaltkasten.js` beim
Rendern schon setzt, keine neue Selektor-Logik nötig.

**Verdrahtung:** `controller/app.js`s `start()` flacht den geladenen
Fahrplan einmalig zu einer flachen Liste ab (`fahrplan.abschnitte.flatMap(a
=> a.schritte)`, Abschnitte spielen für die Ausführung selbst keine Rolle)
und hält einen laufenden Index (`replayIndex`), der beim Öffnen der
Replay-App (Icon-Klick) auf 0 zurückgesetzt wird. `view/handy.js`s bisher
wirkungsloser Schritt-Button bekommt jetzt `onSchrittKlick` (neuer
Callback-Parameter in `zeichneReplayBereit()`) - bei Klick wird der
aktuelle Schritt ausgeführt und der Index weitergezählt. Kein erneutes
`HandyView.render()` nötig nach einem Schritt-Klick - der Klick verändert
nicht das Handy selbst, nur den Schaltkasten (dessen eigene, bereits
bestehende Click-Handler reagieren auf den simulierten Klick normal,
inklusive eigenem Re-Render/Overlay).

**Zweiter, wichtigerer Bug beim eigenen Testen gefunden (kein
Implementierungsfehler in diesem Schritt selbst, sondern ein bereits
vorher bestehender, jetzt erstmals zum Absturz führender Bug):**
`Anlage.ladeGraph()`/`ladeFahrplan()`s Pfad-Ableitung
(`anlagePfad.replace(/anlage\.json$/, ...)`) ließ einen nicht passenden
Pfad (z.B. `anlagen/beispiel_eg.json`, die einzige Anlage im Projekt mit
abweichendem Dateinamen) unverändert stehen - dadurch fetchte
`ladeFahrplan()` versehentlich die ANLAGE-Datei selbst nochmal und hielt
die gültige Antwort (`antwort.ok === true`) fälschlich für einen
vorhandenen Fahrplan (bereits in der vorherigen Runde gefunden, siehe
"Fahrplan laden" oben, aber dort als harmlos eingestuft, weil noch nichts
`fahrplan.abschnitte` gelesen hatte). **Jetzt, wo `start()` tatsächlich
`fahrplan.abschnitte.flatMap(...)` aufruft, führte das zum Absturz**
(Anlage-Daten haben kein `abschnitte`-Feld) - `start()` bricht komplett ab,
sobald eine `TypeError` unbehandelt in der `async function` auftritt, was
ALLES nachfolgende Rendering (inklusive Handy/Schraubendreher) verhinderte
- sichtbar geworden über zwei fehlschlagende Schraubendreher-Layout-Tests
(`test_schraubendreher.js`, nutzen die Default-Anlage ohne `?anlage=`-Param).

**Fix:** neue private Hilfsfunktion `Anlage._abgeleiteterPfad(anlagePfad,
zielDatei)` - liefert `null`, wenn `anlagePfad` gar nicht auf
`"anlage.json"` endet (kein sinnvoll ableitbarer Pfad), statt einen
unveränderten Pfad zurückzugeben. `ladeGraph()`/`ladeFahrplan()` nutzen
diese Hilfsfunktion jetzt beide und geben `null` zurück, wenn sie `null`
liefert (vor dem eigentlichen Fetch, kein unnötiger Netzwerk-Request mehr
für `beispiel_eg.json`).

Verifiziert: Schritt-Button-Klicks auf `testcase_04`s Fahrplan (Schritt 1
`drehknopfAufModus` übersprungen, Schritt 2+3 `messspitzeSetzen`) setzen
tatsächlich sichtbare Messspitzen-Overlays im Schaltkasten (per Screenshot
bestätigt) - kompletter Pfad Schritt-Button → Fahrplan-Schritt →
DOM-Click-Event → bestehender Click-Handler → sichtbare Änderung
funktioniert Ende-zu-Ende. `beispiel_eg.json` lädt wieder sauber (nur noch
EIN Netzwerk-Request, kein fälschliches Graph-/Fahrplan-Nachladen mehr).
`npm test` weiterhin grün (322 Tests, keine neuen Testfälle - die beiden
durch den Pfad-Ableitungs-Bug zwischenzeitlich fehlschlagenden
Schraubendreher-Tests laufen nach dem Fix wieder durch).

**Nutzungshinweis, vom User selbst gefunden (nicht mein Fehler):** das
Messgerät muss über den ON/OFF-Knopf eingeschaltet sein, damit
Messspitzen-Klicks überhaupt etwas bewirken - beim ersten eigenen Test
ohne das dachte der User, der Schritt-Button funktioniere nicht
("ich muss das messgerät erst anmachen! Jetzt tut was."). Kein Code-Fund,
nur zur Erinnerung für künftige Sessions/Doku.

### Ein-Schritt-Ausführer, zweite Funktion (2026-08-05) - `schraubeSchalten`

**User: "machte bitte jetzt mit den schrauben weiter."** Analog zu
`messspitzeSetzen` - `schraubeSchalten(bauteil, netz)` in
`controller/fahrplan_ausfuehrung.js` führt ZWEI Klicks aus, genau wie ein
Mensch (und wie `tools/messgeraet_steuerung.js`s gleichnamige Playwright-
Funktion): erst das Schraubendreher-Werkzeug "aufnehmen", dann die
Ziel-Schraube treffen.

**Bug beim ersten Versuch selbst gefunden:** ein Klick-Event auf
`#schraubendreher svg` (das ÄUSSERE `<svg>`-Element) hatte keine Wirkung.
Grund: der Klick-Listener sitzt in `view/schraubendreher.js` auf der
INNEREN `<g>` (`g.addEventListener('click', onKlick)`), nicht auf dem
`<svg>` selbst - Events bubbeln beim Auslösen nur zu VORFAHREN des
tatsächlichen Ziels nach oben, nie zu NACHFAHREN. Ein Klick auf das `<svg>`
(Vorfahre der `<g>`) erreicht die `<g>` (Nachfahre) deshalb nie. **Fix:**
Selektor auf `#schraubendreher svg g` geändert - trifft das Element, auf
dem der Listener tatsächlich sitzt.

**Ziel-Schraube-Suche 1:1 aus `tools/messgeraet_steuerung.js`s
`schraubeSchalten()` übernommen** (dieselbe, dort bereits gefundene und
dokumentierte Logik, siehe "`tools/messgeraet_steuerung.js`" weiter oben):
exakter Abgleich gegen `data-netz` ODER (gesplittet) `data-netz-weitere`,
NICHT per CSS-Teilstring-Selektor (`*=`) - sonst würden geteilte Schrauben
(ein RCD-Ausgang, der zwei nachgeschaltete LS versorgt) falsch gefunden
oder ein Netz wie "N41" fälschlich auch "N410" treffen.

Verifiziert: Schritt-Button-Sequenz auf `testcase_04`s Fahrplan (Drehknopf
übersprungen → 2× Messspitze sichtbar → Anzeige-Lesen übersprungen →
`schraubeSchalten` auf RCD1/N20 → Drehknopf übersprungen → 2× weitere
Messspitze sichtbar) - die RCD1-Schraube zeigt nach dem `schraubeSchalten`-
Schritt korrekt den weißen "gelöst"-Kreis-Overlay (per Screenshot
bestätigt), dieselbe Darstellung wie bei einem echten manuellen Klick.
`npm test` weiterhin grün (322 Tests, keine neuen Testfälle).

**Nächster kleiner Schritt (noch offen):** `drehknopfAufModus` als dritte
Funktion - im Unterschied zu den ersten beiden EIN Klick genügt nicht,
sondern der Knopf muss so oft geklickt werden, bis der Zielmodus erreicht
ist (siehe `tools/messgeraet_steuerung.js`s `drehknopfAufModus()`, das
dafür intern den aktuellen Modus mitführt) - der DOM-Ausführer bräuchte
dafür ebenfalls einen mitgeführten "aktueller Modus"-Zustand, nicht nur
einen zustandslosen Einzelklick wie bei den bisherigen zwei Funktionen.

### Schritt-Anzeige im Handy (2026-08-05)

**User-Vorschlag, direkt umgesetzt:** "Macht es Sinn, auf dem Handy immer
den Titel über der Sanduhr zu zeigen, in weißer Schrift, mit aktuellem
Schritt und Anzahl der Schritte/Schritte insgesamt vorne dran. Z.B. 1/11
SK1: Rpe (PE-Durchgang)". Zähler bezieht sich auf den AKTUELLEN Abschnitt
(nicht auf den gesamten Fahrplan) - bestätigt: "Zähler bezieht sich auf den
aktuellen Abschnitt." Zur Kontrolle nachgeschaut: `testcase_04`s Fahrplan
hat 12 Abschnitte mit unterschiedlich vielen Schritten (4 bis 10, je nach
Messart) - die Zähler-Obergrenze ist also PRO ABSCHNITT verschieden, nicht
fest, was für die Implementierung kein Problem ist (wird dynamisch aus den
echten Daten berechnet).

**Format:** `{Schritt im Abschnitt}/{Schritte im Abschnitt gesamt}:
{Titel}`, z.B. `2/8: SK1: RCD-Auslösung...`. **Harte Zeichen-Obergrenze
statt weichem Umbruch** (User: "Bitte auf jeden Fall abschneiden, falls
der String zu lang ist... Wichtig ist: kein Überlauf beim Screen, sondern
Anzahl der Charakter auf jedenfall beschränken") - `SCHRITT_TEXT_MAX_ZEICHEN
= 20` in `view/handy.js`, überschüssiger Text wird durch `...` ersetzt.
Der Wert wurde NICHT rein rechnerisch hergeleitet (bei der winzigen
Handy-Bildschirmbreite und den vorhandenen Schriftgrößen im restlichen UI
kaum präzise vorhersagbar), sondern per Screenshot-Test direkt gegen zwei
Extremfälle (kurzer und sehr langer Titel) geprüft - passte auf Anhieb
(kein Überlauf, noch sichtbarer Rand rechts).

**Positionierung, User-Vorgabe:** "unter dem X, aber mit Abstand. Auch
Abstand zur Sanduhr... Den Text machst du links aligned zum display. Aber
auch hier: Abstand zu Rand link[s]." Umgesetzt: `x: SCREEN_X + 2` (kleiner
Innenabstand zum linken Bildschirmrand), `y: 33` (fester Wert, ebenfalls
per Screenshot statt Berechnung ermittelt - liegt sichtbar unterhalb des
X-Buttons, dessen berechnete untere Kante bei y≈27.17 liegt, und deutlich
oberhalb der Sanduhr).

**In BEIDEN Zuständen sichtbar** (User: "Ich würde sagen, in beiden
Zuständen.") - im gemeinsamen Zeichnungsteil VOR der `if (laeuft)`-Weiche
in `zeichneReplayBereit()` platziert, nicht dupliziert.

**Datenherkunft, `controller/app.js`:** die bisher flache Fahrplan-
Schrittliste (`replaySchritte`, nur für die Ausführung gedacht) bekommt
eine PARALLELE Liste `replaySchrittInfo` (`{titel, indexInAbschnitt,
abschnittGroesse}` pro Schritt, beim Aufbau aus den Abschnitten berechnet,
Abschnitts-Grenzen gehen dabei NICHT verloren wie zuvor beim reinen
`flatMap()`). `renderHandy()` reicht `replaySchrittInfo[replayIndex]`
(auf das Listenende geklemmt, damit auch nach dem letzten Schritt noch
etwas Sinnvolles angezeigt wird) als neue `schrittInfo`-Option durch.
**Wichtige Verhaltensänderung gegenüber der vorherigen Runde:**
`onSchrittKlick` ruft jetzt `renderHandy()` erneut auf (vorher bewusst
NICHT nötig, da der Klick nur den Schaltkasten veränderte) - die
Schritt-Anzeige selbst muss sich ja mit jedem Klick aktualisieren.

Verifiziert per Screenshot-Sequenz in der ECHTEN App (`testcase_04`):
Anzeige zeigt vor dem ersten Klick "1/4: SK1: Rpe (PE..." (erster Schritt
des ersten Abschnitts), nach vier Klicks (kompletter erster Abschnitt
durchlaufen) korrekt "1/7: SK1: Riso Ve..." (erster Schritt des ZWEITEN
Abschnitts, Zähler auf 1 zurückgesetzt, neue Abschnittsgröße 7). `npm test`
weiterhin grün (322 Tests, keine neuen Testfälle).

### Zweite Schritt-Anzeige-Zeile (2026-08-05) - Abschnitts-Ebene

**User, direkt nach der ersten Runde: "Bei SK1: Rpe (PE-Durchgang) hast du
vier schritte. Das zeigst du alles richtig... Ich würde aber gerne den
Aktuellen Titel und die Anzahl der Titel sehen. Vielleicht gehört da ein
neuer Text zwischen Sanduhr und Pfeiltaste: Counter Titel/Anzahl Title:
Titel. Über der Sanduhr N/M: Funktion."** Die bisherige EINE Zeile wird zu
ZWEI Zeilen mit unterschiedlicher Granularität:
1. **Über der Sanduhr (bestehende Position), Inhalt geändert:** `N/M:
   Funktion` - N/M bleibt Position/Gesamtzahl INNERHALB des aktuellen
   Abschnitts (unverändert), aber statt des Abschnittstitels steht jetzt
   der Funktionsname des EINZELNEN Schritts dahinter (`schritt.funktion`,
   z.B. "messspitzeSetzen", "schraubeSchalten") - feingranulare
   Schritt-Ebene.
2. **NEU, zwischen Sanduhr und Play-/Pause-Button:** `N/M: Titel` - N/M
   sind hier Position/Gesamtzahl des AKTUELLEN ABSCHNITTS selbst im
   GESAMTEN Fahrplan (nicht mehr innerhalb des Abschnitts), gefolgt vom
   vollen Abschnittstitel - grobgranulare Abschnitts-Ebene, zeigt welche
   Messaufgabe insgesamt läuft und wie weit man im kompletten Fahrplan ist.

**`controller/app.js`s `replaySchrittInfo` um drei neue Felder erweitert:**
`abschnittIndex` (1-basierte Position des Abschnitts im Fahrplan),
`abschnittAnzahl` (Gesamtzahl der Abschnitte) und `funktion`
(`schritt.funktion`, direkt durchgereicht) - beim Aufbau der Liste jetzt
`fahrplan.abschnitte.forEach((abschnitt, abschnittPos) => ...)` statt
einer einfachen `for...of`-Schleife, um den Abschnitts-Index mitzuführen.

**`view/handy.js`:** `formatiereSchrittInfo()` in ZWEI Funktionen
aufgeteilt - `formatiereSchrittZeile()` (Schritt-Ebene, wie oben) und
`formatiereAbschnittZeile()` (Abschnitt-Ebene, neu) -, beide nutzen
dieselbe `kuerzeAufMaxZeichen()`-Hilfsfunktion (dieselbe
`SCHRITT_TEXT_MAX_ZEICHEN = 20`-Grenze wie zuvor, für beide Zeilen
identisch). Neue Textzeile bei `y: 65` (zwischen Sanduhr und
`REPLAY_BUTTON_Y`-Bereich, der bei `y≈70.6` beginnt) - Wert wieder per
Screenshot statt Berechnung ermittelt.

**Zufällig entdeckt beim Verifizieren, kein Bug:** der zweite
Fahrplan-Abschnitt in `testcase_04` ("SK1: Riso Verbraucher ohne") beginnt
mit `schraubeSchalten` (RCD1-Schraube öffnen), NICHT mit
`drehknopfAufModus` wie die meisten anderen Abschnitte - passend zur schon
dokumentierten Trennstellen-Regel (RISO-Messung öffnet zuerst die
Trennstelle, bevor der Messmodus gewechselt wird, siehe
`tools/pruefprotokoll_erstellung.js`s `naechsteTrennstelle()`). Direkt in
der echten `fahrplan.json` nachgeprüft, bestätigt kein Anzeige-Fehler.

Verifiziert per Screenshot (isolierte Testdaten UND echte App,
`testcase_04`): beide Zeilen erscheinen korrekt getrennt, mit klarem
Abstand zu X-Button, Sanduhr und Play-/Pause-Button, Kürzung funktioniert
auf beiden Zeilen unabhängig. `npm test` weiterhin grün (322 Tests, keine
neuen Testfälle).

### Ein-Schritt-Ausführer, dritte Funktion (2026-08-05) - `testDruecken`

**User: "ok. wir machen testDruecken jetzt."** (nach kurzer
Diskussion - `testDruecken` gewählt statt `drehknopfAufModus`, weil
zustandslos wie die ersten beiden Funktionen, `drehknopfAufModus` braucht
dagegen einen mitgeführten "aktueller Modus"-Zustand und bleibt der
nächste größere Schritt). `testDruecken()` in
`controller/fahrplan_ausfuehrung.js` sucht das `<text>`-Element mit
`textContent === 'TEST'` (analog zu `tools/messgeraet_steuerung.js`s
`page.getByText('TEST', {exact:true}).click()`) und klickt es - der
Klick-Listener sitzt in `view/messgeraet.js` auf der umschließenden `<g>`
(`testGruppe`, kein eigenes ID/Data-Attribut), ein Klick auf das
gefundene `<text>` bubbelt dorthin hoch (dasselbe Bubbling-Prinzip wie
schon bei `schraubeSchalten()` dokumentiert).

**Verifikation lief in mehreren Anläufen, weil zwei GETRENNTE, für sich
harmlose Effekte das Ergebnis anfangs verschleiert haben** (kein Bug im
neuen Code selbst - beide unten):

1. **Fehlklick-Zählung im eigenen Testskript:** `drehknopfAufModus`-Schritte
   werden vom Ausführer zwar übersprungen (kein DOM-Klick), zählen aber
   trotzdem als EIN Schritt-Button-Klick (der Index rückt trotzdem weiter,
   siehe `onSchrittKlick` in `controller/app.js`). Ein Test, der die
   Klick-Anzahl bis `testDruecken` von Hand durchzählt, muss diese
   übersprungenen Schritte MITZÄHLEN - beim ersten Diagnose-Durchlauf
   wurde das vergessen, wodurch der Klick auf den Schritt-Button
   tatsächlich einen ANDEREN Schritt ausführte (`messspitzeSetzen` statt
   `testDruecken`), was fälschlich wie ein wirkungsloser `testDruecken`-
   Klick aussah (per `console.log`-Instrumentierung in `fuehreSchrittAus()`
   aufgedeckt und wieder entfernt).
2. **Messspitzen aus dem vorherigen Abschnitt bleiben stehen:** die
   `fahrplan.json`-Schritte modellieren keine explizite
   "Messspitze-entfernen"-Aktion zwischen zwei Abschnitten - genau wie am
   echten Gerät müsste ein Prüfer die physischen Probes selbst umstecken.
   Bleiben alte Messspitzen (z.B. aus dem Rpe-Test des vorigen Abschnitts)
   auf ihren alten Kontakten stehen, sind schon 2 der 3 Farben (schwarz/
   blau/grün) belegt, bevor der RISO-Test überhaupt seine eigenen 3 Proben
   setzt - `naechsteMessspitzenFarbe()` (`controller/app.js`) vergibt dann
   Farben in unerwarteter Reihenfolge bzw. gar keine mehr, wodurch
   `risoTestKlick()` an der `!schwarzAder || !blauAder || !gruenAder`-Prüfung
   scheitert und der Platzhalter (`R:---MΩ`) stehen bleibt. Kein Fehler im
   Ausführer - dieselbe Verwechslung passiert identisch bei einem
   NATIVEN Klick auf TEST, wenn alte Probes nicht vorher entfernt wurden.

**Sauber verifiziert** (`testcase_04`, Abschnitt "SK1: Riso Verbraucher
ohne"): Schritt-Button-Sequenz - `schraubeSchalten` (RCD1/N20, Trennstelle
öffnen) → `drehknopfAufModus` (übersprungen, Modus manuell nachgestellt,
wie bei `drehknopfAufModus` grundsätzlich noch offen) → 3×
`messspitzeSetzen` (N27/N28/PE-Klemme, alte Probes aus dem vorigen
Abschnitt vorher entfernt) → `testDruecken` über den Schritt-Button. Die
Anzeige wechselt direkt bei DIESEM Klick von `R:---MΩ` auf `R:>999MΩ`
(korrekter Isolationswert für einen fehlerfreien Pfad) - per
`console.log`-Instrumentierung bestätigt, dass genau dieser Klick
`testKlick()` → `risoTestKlick()` erreicht (danach wieder entfernt, siehe
oben). `npm test` weiterhin grün (322 Tests, keine neuen Testfälle).

Stale-Kommentar in `controller/app.js`s `onSchrittKlick`-Dokumentation
("bisher nur `messspitzeSetzen`/`schraubeSchalten` implementiert")
korrigiert, jetzt inklusive `testDruecken`.

**Nächster kleiner Schritt (noch offen):** `drehknopfAufModus` als vierte
Funktion - im Unterschied zu den ersten drei genügt ein Klick nicht,
sondern der Knopf muss so oft geklickt werden, bis der Zielmodus erreicht
ist (siehe `tools/messgeraet_steuerung.js`s `drehknopfAufModus()`, das
dafür intern den aktuellen Modus mitführt) - der DOM-Ausführer bräuchte
dafür ebenfalls einen mitgeführten "aktueller Modus"-Zustand.

### Schaltkasten-Reset beim Öffnen der Replay-App (2026-08-05)

**User, direkt im Anschluss an die `testDruecken`-Verifikation: "wenn auf
den Replay App gedrückt wird, dann sind messpitzen, schalter, Schrauben
noch auf der alten Position. Macht es hier nicht Sinn, ein Reset zu
machen?"** Genau der Bug, der die Verifikation oben verkompliziert hatte
(alte Messspitzen aus einem vorherigen Abschnitt blockierten Farben),
generalisiert zu einer echten Produkt-Anforderung: ein neuer Replay-Start
soll immer auf einer frischen Anlage aufsetzen, wie ein Prüfer, der den
Schaltkasten vor einem neuen Durchlauf wieder in Grundzustand bringt.
**User-Bestätigung zum Umfang: "Eigentlich alles reseten: Messpitzen,
Schalter auf geschlossen, Schraube alle drin, Schraubenzieher
zugriffsbereit."**

**Neue Funktion `setzeSchaltkastenZurueck()` in `controller/app.js`**
(direkt neben `entferneAlleMessspitzen()`, das sie auch aufruft), in
dieser Reihenfolge:
1. **Messspitzen:** `entferneAlleMessspitzen()` (bereits vorhandene
   Funktion, bisher nur beim Ausschalten des Messgeräts aufgerufen).
2. **Gelöste Schrauben wieder eindrehen:** iteriert direkt über
   `geloesteKanten` (dieselbe Menge, die der Schraubendreher beim Lösen
   befüllt) und setzt `kante.geschlossen = kante._schalterSoll ?? true` -
   einfacher als der Umweg über `findeSchraubenKanten(ader, kreis)`, der
   den ursprünglichen Klick-Kontext (welche `ader` gehört zu diesem
   `kreis`) bräuchte, den es beim Reset nicht mehr gibt. Anschließend alle
   weißen "gelöst"-Overlays entfernen, `geloesteSchrauben`/`geloesteKanten`
   leeren.
3. **Schalter/Hebel schließen:** `schalterHandles.values()` (Map aller
   Schalter-Handles, siehe `view/schaltkasten.js` `zeichneSchalter()`
   Rückgabewert) - `handle.setGeschlossen(true)` für jeden, was denselben
   `onKlick`-Pfad wie ein echter Klick auslöst (`schalterUmschalten()`).
   **Reihenfolge wichtig:** MUSS nach Schritt 2 laufen - `
   schalterUmschalten()` respektiert `geloesteKanten` (öffnet eine per
   Schraubendreher gekappte Kante nicht einfach wieder), ist `
   geloesteKanten` an dieser Stelle noch nicht geleert, bliebe der Schalter
   fälschlich offen.
4. **Schraubendreher:** `schraubendreherAufgenommen = false` +
   `renderSchraubendreher()` (zugriffsbereit, nicht in der Hand).

Verdrahtet in `onReplayIconKlick` (`view/handy.js`-Callback), direkt neben
dem bereits bestehenden `replayIndex = 0`-Reset - beide Resets gehören
konzeptionell zusammen (neuer Durchlauf = neuer Fahrplan-Index UND neue
Anlage). **Bewusst NICHT bei der Timer-App** (rührt den Schaltkasten gar
nicht an, kein Reset-Grund).

**Prüfprotokoll beim Replay-Start (sim-ibp, 2026-11-21):** Der Schaltkasten wird beim Öffnen
der Replay-App zurückgesetzt, das Protokoll erst, wenn der Durchlauf bei Schritt 1 beginnt
(Play oder Schritt-Button bei `replayIndex === 0`, `fuehreNaechstenReplaySchrittAus()`). Nur
Öffnen und Schließen der App verändert das Protokoll nicht. Geleert wird das ganze Protokoll
(`ProtokollView.leeren()` in `view/protokoll.js`: Felder auf ihren Ausgangswert, z.B.
"Hauptleitung", alle Kreuze weg, rote Check-Markierungen weg, ohne neu zu rendern, damit der
Klick-Listener nicht doppelt angehängt wird). Steht schon etwas drin
(`ProtokollView.hatEintraege()`), fragt ein `window.confirm()` nach; bei Abbrechen bleibt das
Protokoll unverändert und das Replay startet nicht. Entscheidungen des Menschen: Leeren beim
Start ab Schritt 1, ganzes Protokoll, mit Rückfrage. Test: `tests/visuell/test_handy_timer.js`.

Verifiziert per Playwright-Skript: Messspitze gesetzt, eine Schraube
gelöst, ein RCD-Hebel geöffnet - vor dem Reset 2 sichtbare r=7-Overlays (1
Messspitze + 1 gelöste Schraube) und ein offener Hebel (per Screenshot
bestätigt), nach Öffnen der Replay-App 0 Overlays und der Hebel wieder
geschlossen (ebenfalls per Screenshot bestätigt, RCD-Symbol zeigt wieder
die durchgezogenen Balken statt des offenen Kreis-Symbols). `npm test`
weiterhin grün (322 Tests, keine neuen Testfälle).

### Ein-Schritt-Ausführer, vierte Funktion (2026-08-06) - `drehknopfAufModus`

**User: "Kannst du jetzt bitte den Drehknopf angehen?"** Im Unterschied zu
den ersten drei Funktionen (je ein einzelner, zustandsloser Klick) muss
der Drehknopf ggf. MEHRFACH geklickt werden, bis der Zielmodus erreicht
ist - `tools/messgeraet_steuerung.js`s gleichnamige Playwright-Funktion
löst das, indem sie den aktuellen Modus in einer eigenen Variable
(`ctx.modus`) mitführt, weil ein externes Skript die laufende App nicht
synchron "befragen" kann.

**Bewusst ANDERER Ansatz für den DOM-Ausführer, ohne mitgeführten
Zustand:** `fahrplan_ausfuehrung.js` läuft im SELBEN Browser-Kontext wie
die App selbst - der aktuelle Modus kann deshalb nach jedem Klick direkt
aus dem laufenden DOM neu gelesen werden, statt eine zweite, potenziell
abweichende Kopie des Zustands mitzuzählen. Zwei nahliegende Quellen dafür
wurden verworfen:
- **Der angezeigte Zone-1-Titel** (z.B. "Durchgang" bei RLOW) - wechselt
  per ▲/▼-Taste zwischen `titel` und `label` (siehe `view/messgeraet.js`
  `DREHKNOPF_POSITIONEN`), UND ist bei RISO wortgleich mit dem festen
  Ring-Label "R ISO", das `zeichneDrehknopf()` ohnehin für JEDEN Modus
  zeichnet (nicht nur den aktuell gewählten) - über zwei mögliche
  Textquellen mit potentieller Wort-Dopplung zuverlässig auf den Modus zu
  schließen wäre fragil.
- Stattdessen: **der Rotationswinkel des Drehknopf-Griffs**
  (`transform="rotate(winkel, cx, cy)"` auf der inneren `<g>`, siehe
  `zeichneDrehknopf()`) - für jeden Modus ein fester, eindeutiger Wert
  (-160/-110/-70/-30/5/65°), unabhängig von jeder Anzeige-Einstellung.
  `aktuellerModus()` in `fahrplan_ausfuehrung.js` liest genau dieses
  Attribut, parst den Winkel per Regex und schlägt ihn in einer kleinen,
  1:1 aus `DREHKNOPF_POSITIONEN` übernommenen Rückwärts-Tabelle
  (`WINKEL_ZU_MODUS`) nach.

**`drehknopfAufModus(zielModus)`:** klickt den Drehknopf (dieselbe
`circle[fill="#1a1a1a"]` wie beim manuellen Klick) wiederholt, bis
`aktuellerModus() === zielModus` - mit einer Sicherheitsgrenze von
`MODUS_REIHENFOLGE.length` Iterationen gegen eine Endlosschleife, falls
`aktuellerModus()` aus irgendeinem Grund dauerhaft `null` liefert (z.B.
DOM-Struktur künftig geändert). Bereits am Zielmodus → 0 Klicks (No-op),
wie am echten Gerät.

Verifiziert: kompletter Zyklus RLOW→RISO→ZI→ZS→FI/RCD→V~→RLOW über sechs
aufeinanderfolgende `fuehreSchrittAus()`-Aufrufe, jeder wechselt den
angezeigten Titel korrekt (Screenshots/Text-Vergleich); erneuter Aufruf
mit dem bereits aktiven Modus ändert nichts. **End-to-End auf
`testcase_04`s echtem Fahrplan über den Handy-Schritt-Button:** die
komplette Sequenz `schraubeSchalten` → `drehknopfAufModus (RISO)` → 3×
`messspitzeSetzen` → `testDruecken` läuft jetzt OHNE jeden manuellen
Eingriff durch und liefert das korrekte `R:>999MΩ` - bisher musste der
Modus-Wechsel in jedem Test von Hand nachgeholt werden (siehe
`testDruecken`-Abschnitt oben), das entfällt jetzt. `npm test` weiterhin
grün (322 Tests, keine neuen Testfälle). Stale-Kommentar in
`controller/app.js`s `onSchrittKlick`-Dokumentation korrigiert (jetzt
inklusive `drehknopfAufModus`).

**Damit sind jetzt alle VIER geplanten Ein-Schritt-Ausführer-Funktionen
umgesetzt** (`messspitzeSetzen`, `schraubeSchalten`, `testDruecken`,
`drehknopfAufModus`) - offen bleiben nur noch `leseWert` (reine
Anzeige-Ablesung, vermutlich ohne echten DOM-Klick nötig), `stelleEin`
und `hebelSchalten` (in `testcase_04`s Fahrplan bisher nicht vorkommend,
noch nicht mit dem User besprochen, ob/wann nötig).

### Messspitzen-Reset pro Abschnitt (2026-08-06)

**User, direkt nach der `drehknopfAufModus`-Verifikation: "die Werte
werden nicht angezeigt"** - beim Durchklicken MEHRERER Abschnitte
hintereinander (nicht schon beim allerersten Test). Ursache identisch zur
bereits dokumentierten `testDruecken`-Eigenheit, nur diesmal bei JEDEM
Abschnittübergang statt nur einmal: `fahrplan.json` modelliert das
Umstecken der Messspitzen zwischen zwei Abschnitten nicht als eigenen
Schritt - alte Sonden aus dem vorherigen Abschnitt blockieren Farben für
den neuen, `risoTestKlick()`/`ziTestKlick()`/etc. brechen an der
`!schwarzAder`-Prüfung ab, der Platzhalter bleibt stehen.

**Fix, bewusst NUR Messspitzen (User-Entscheidung, Alternative "alles pro
Abschnitt zurücksetzen" abgelehnt):** `onSchrittKlick` in
`controller/app.js` vergleicht vor jeder Ausführung
`replaySchrittInfo[replayIndex].abschnittIndex` mit dem des VORHERIGEN
Schritts - unterscheiden sie sich, wird `entferneAlleMessspitzen()`
aufgerufen, bevor der eigentliche Schritt läuft. Schrauben/Schalter bleiben
dabei bewusst unangetastet, da manche Trennstellen absichtlich über
mehrere Abschnitte offen bleiben sollen (siehe nächster Abschnitt unten -
tatsächlich stellte sich das als eigenes, größeres Thema heraus).

Verifiziert: kompletter Klick-Durchlauf durch `testcase_04`s Abschnitte 0+1
(19 Klicks, KEIN manueller Eingriff) - Riso-Test in Abschnitt 1 zeigt jetzt
automatisch `R:>999MΩ` (vorher blieb der Platzhalter stehen, siehe
`testDruecken`-Abschnitt oben, wo das Wegräumen noch von Hand nötig war).
`npm test` weiterhin grün (322 Tests, keine neuen Testfälle).

**Zweiter, tieferer Fund beim selben Verifikationslauf, DAMALS noch nicht
behoben:** der Zi-Test in Abschnitt 2 zeigte weiterhin den Platzhalter
(`Z:---Ω`), auch nach dem Messspitzen-Fix. Ursache lag NICHT im
Ein-Schritt-Ausführer, sondern im Fahrplan selbst: `schraubeSchalten`
öffnet für den Riso-Test die Trennstelle (`RCD1`/`N20`/`N21`/`N22`, je
SK), aber KEIN späterer Schritt drehte sie wieder ein -
`ziTestKlick()`/`zsTestKlick()`/`fircdTestKlick()` brauchen aber ein
spannungsführendes Netz (`findePfadZurEinspeisung()` findet sonst keinen
Pfad, Platzhalter bleibt bewusst stehen, siehe Kommentar dort - kein Bug
in der Anzeige-Logik selbst). Per manuellem Wiedereindrehen der Schraube
bestätigt: Zi liefert danach sofort den korrekten Wert (`Z:0,54Ω`).
**Behoben, siehe nächster Abschnitt** - der User erkannte dieselbe Lücke
unabhängig wenig später bei `testcase_05` und fragte direkt nach der
richtigen Ursache/dem richtigen Fix-Ort.

### Trennstelle nach Riso wieder schließen (2026-08-06)

**User, bei `testcase_05`: "RISO hat funktioniert. Aber Zi glaube nicht.
Ist der Grund, dass die Schraube draußen war? Sollten die nicht entfernt
werden nach einem Durchgang?"** - bestätigt exakt den oben offen
gelassenen Fund, diesmal mit der richtigen Fix-Idee direkt vom User
selbst genannt.

**Fix in `tools/pruefprotokoll_erstellung.js`s `messeRisoOhne()`:** nach
`testDruecken`/`leseWert` wird die Trennstelle jetzt mit demselben Aufruf
wie beim Öffnen wieder geschlossen (`schraubeSchalten(ctx, trennstelle.bauteil,
trennstelle.netz)` bzw. `hebelSchalten(ctx, 'Hauptschalter')` ohne
RCD-Trennstelle) - beide Funktionen SCHALTEN UM, unabhängig vom
Zielzustand (die App entscheidet anhand des tatsächlichen DOM-Zustands,
ob das ein Öffnen oder Schließen ist, siehe `onSchraubeKlick()` in
`controller/app.js`), derselbe Aufruf wie beim Öffnen dreht die Schraube
deshalb korrekt wieder ein. Neuer `schraubeSchalten`-Schritt landet als
LETZTER Schritt der "Riso Verbraucher ohne"-Abschnitte in `fahrplan.json`
(vor `abschnittEnde()`) - kein neuer Abschnitt, keine neue Begründungszeile
nötig, da es sich um dieselbe Handlung (Trennstelle bedienen) nur in
umgekehrter Richtung handelt.

Für alle sechs Testcases neu generiert (`fahrplan.json`/`pruefprotokoll.pdf`)
- alle Prüfwerte selbst UNVERÄNDERT (dieselben Sonden/Messungen, nur ein
zusätzlicher Schritt am Ende jedes Riso-Abschnitts). **Wichtig, seit der
`fahrplan.json`-Commit-Entscheidung vom Vortag:** diese Dateien sind jetzt
mitversioniert, ein `git add`/Commit der neu generierten Dateien ist nach
diesem Fix nötig (nicht automatisch geschehen).

Verifiziert: kompletter 20-Klick-Durchlauf durch `testcase_04`s Abschnitte
0-2 OHNE jeden manuellen Eingriff - Spannungsanzeige wechselt nach dem
Wiedereindrehen korrekt von `0V` auf `230V`, Zi-Test liefert automatisch
den korrekten Wert `Z:0,54Ω` (vorher `Z:---Ω`). `npm test` weiterhin grün
(322 Tests, keine neuen Testfälle - die PDF-Erzeugung selbst nutzt bereits
denselben `messeRisoOhne()`, die bestehenden Werte-Vergleichstests decken
den Fix also automatisch mit ab).

### RCD-Hebel nach Auslösung wieder einschalten + `hebelSchalten` im Ausführer (2026-08-06)

**User, direkt im Anschluss bei `testcase_05`: "Der FI/RCD-Test löst den
RCD-Hebel aus. Allerdings bleibt er bei den folgenden Tests noch offen.
Gehört das so?"** Exakt dieselbe Fehlerklasse wie die Trennstelle oben,
diesmal beim RCD-Hebel: `fircdTestKlick()` (`controller/app.js`) öffnet
automatisch den Hebel des ausgelösten RCD (`schalterHandles.get(rcd.name)
?.setGeschlossen(false)`, explizite, korrekte User-Vorgabe von früher - DAS
Verhalten selbst ist beabsichtigt), aber kein späterer Schritt schaltet ihn
zurück ein. Kritischer als bei der Trennstelle: EIN RCD versorgt oft eine
GANZE Gruppe (mehrere Stromkreise, siehe `anlage.json`
`hutschienen[].gruppen[].rcd` vs. `.stromkreise[]`) - bleibt der Hebel
offen, sind ALLE nachfolgenden Zi/Zs/RCD-Tests JEDES weiteren Stromkreises
derselben Gruppe ohne Spannung. Bestätigt an `testcase_04`: SK1s
RCD-Auslösung liefert korrekt `I:16,0mA`, SK2s direkt anschließender
Zi-Test danach `Z:---Ω`/`0V` (RCD1 versorgt SK1+SK2+SK3 gemeinsam).

**Fix Teil 1, Generator:** `tools/pruefprotokoll_erstellung.js`s
`messeRcd()` schaltet den Hebel nach `leseWert('uci')` mit
`messgeraet.hebelSchalten(ctx, gruppe.rcd.name)` wieder ein - selber
Aufruf-Mechanismus wie bei der Trennstelle (reiner Umschalt-Klick,
unabhängig vom Zielzustand). Neuer `hebelSchalten`-Schritt landet als
letzter Schritt jedes "RCD-Auslösung (FI/RCD)"-Abschnitts.

**Fix Teil 2, Ausführer - eigener, notwendiger Fund beim Verifizieren:**
der neue `hebelSchalten`-Schritt wurde beim ersten Testlauf trotzdem
übersprungen, weil `controller/fahrplan_ausfuehrung.js` diese `funktion`
bisher gar nicht implementierte (stand noch auf der "wird übersprungen"-
Liste). Neue Funktion `findeHebel(bauteilName)` - 1:1 dieselbe Idee wie
`tools/messgeraet_steuerung.js`s gleichnamige Playwright-Funktion (der
Hebel selbst trägt kein `data-bauteil`-Attribut, deshalb Suche über die
räumlich NÄCHSTGELEGENE klickbare `<g>` zur eigenen Schraube des
Bauteils, per euklidischer 2D-Distanz zwischen `getBoundingClientRect()`-
Mittelpunkten) - hier per `getBoundingClientRect()` statt Playwrights
`boundingBox()`, da direkt im selben DOM gearbeitet wird. `hebelSchalten()`
klickt den gefundenen Hebel.

Verifiziert: kompletter 90-Schritt-Durchlauf durch `testcase_04`s ALLE
drei Stromkreise (SK1+SK2+SK3, je Rpe/Riso/Zi/RCD-Auslösung) OHNE jeden
manuellen Eingriff - alle NEUN `testDruecken`-Aufrufe liefern einen
echten Wert, kein einziger Platzhalter (`---`/`___`) bleibt irgendwo
stehen. Für alle sechs Testcases neu generiert (`fahrplan.json`/
`pruefprotokoll.pdf`), Prüfwerte selbst unverändert. `npm test` weiterhin
grün (322 Tests, keine neuen Testfälle).

**Damit läuft jetzt JEDER Fahrplan von Anfang bis Ende komplett
automatisch über den Handy-Schritt-Button durch** - alle bekannten
"Wert fehlt"-Lücken (Messspitzen pro Abschnitt, Trennstelle nach Riso,
RCD-Hebel nach Auslösung) sind geschlossen.

### Hauptschalter vor jeder Schrauben-Handlung (2026-08-06)

**User, "nur diskutieren": "Wenn man Schrauben auf und zu dreht, sollte
man normalerweise den Hauptschalter aufmachen, wegen der Sicherheit. Was
meinst du dazu?"** Realer Unterschied zum bisherigen Modell: nach den 5
Sicherheitsregeln (Freischalten zuerst) wird ein vorgeschaltetes
Schaltgerät BETÄTIGT, um spannungsfrei zu machen, bevor man mit dem
Schraubendreher an Klemmen arbeitet - im Simulator machte bisher das
Öffnen der Schraube SELBST erst spannungsfrei (Reihenfolge real gesehen
rückwärts). Die bereits bestehende Regel in BEDIENERPROZESS.md ("immer
Schraubendreher+Schraube statt RCD/AFDD-Hebel verwenden") ist eine
MESSTECHNISCHE Vorgabe (zuverlässige Isolierung von Geschwister-Gruppen),
keine Sicherheits-Vorgabe für die Person - beide Anliegen sind
unabhängig voneinander gültig. **User-Entscheidung nach der Diskussion:
"Immer wenn Schraube raus oder rein geht, vorher Hauptschalter auf, danach
wieder zu."** Bewusst NUR das (kein voller 5-Sicherheitsregeln-Ablauf mit
Spannungsprüfung/Erden/Abdecken - das wäre für einen "Prüfer macht
Messungen"-Simulator zu viel Scope).

**Fix in `tools/pruefprotokoll_erstellung.js`s `messeRisoOhne()`:** beide
`schraubeSchalten()`-Aufrufe (Öffnen UND Wiedereindrehen) jetzt von einem
`hebelSchalten(ctx, hauptschalterName)`-Paar umklammert - Hauptschalter
aus, Schraube betätigen, Hauptschalter wieder ein. Der `else`-Zweig (kein
RCD auf diesem Stromkreis vorhanden, Hauptschalter selbst IST die
Trennstelle) bleibt unverändert - eine Umklammerung des Hauptschalters um
sich selbst wäre sinnlos.

**Echter Bug beim ersten Testlauf gefunden, unabhängig vom eigentlichen
Feature:** `testcase_01` schlug mit einem Playwright-Timeout fehl
(`locator [data-bauteil="Hauptschalter"]` nicht gefunden). Ursache: der
Bauteilname des Haupt-Trenngeräts ist NICHT bei allen Testcases wörtlich
"Hauptschalter" - `testcase_01`s Gerät heißt "Leistungsschalter"
(`anlage.hauptsicherung.typ`/`.name`, siehe `generate_anlage.js` - nur
`testcase_04`s Gerät heißt zufällig genauso wie der generische Begriff).
Der vorher schon bestehende `else`-Zweig hatte denselben hartkodierten
String, war aber bislang nie mit `testcase_01` in dieser Fallkonstellation
gelaufen (dort existiert immer eine Trennstelle), weshalb der Bug latent
blieb. **Fix:** `messeRisoOhne()` bekommt einen neuen Parameter
`hauptschalterName`, `berechneProtokoll()` übergibt jetzt
`anlage.hauptsicherung.name` statt eines hartkodierten Strings - trifft
für jeden Testcase automatisch den korrekten Bauteilnamen.

Für alle sechs Testcases neu generiert - Prüfwerte selbst unverändert
(nur zwei zusätzliche `hebelSchalten`-Schritte je Riso-Abschnitt).
Verifiziert: kompletter 101-Schritt-Durchlauf durch `testcase_04`s alle
drei Stromkreise weiterhin OHNE Platzhalter an jedem der neun
`testDruecken`-Punkte; `testcase_01`s Fahrplan zeigt jetzt korrekt
`hebelSchalten(["Leistungsschalter"])` statt des harten
`"Hauptschalter"`-Strings. `npm test` weiterhin grün (322 Tests, keine
neuen Testfälle).

### `tests/visuell/test_fahrplan_ausfuehrung.js` (2026-08-06)

**User: "Ich finde das schreit ein bisschen nach: mach aus den ganzen
Sequenzen Testcase. Was meinst du dazu?"** - zurecht: die vorherigen vier
Bugs (Messspitzen-Reste, offene Trennstelle, offener RCD-Hebel,
hartkodierter Hauptschalter-Name) wurden alle nur durch AD-HOC-
Playwright-Skripte im Scratchpad gefunden, die nach der Session wieder
verschwinden - keiner davon war durch `npm test` selbst abgesichert.

**Diskussion vor der Umsetzung: Umfang "nur kein Platzhalter" (Option 1)
vs. "Werte gegen bauteile.md vergleichen" (Option 2, wie
`test_pruefprotokoll.js`).** Empfehlung für Option 1, vom User bestätigt
("ok. machen wir 1."): `fahrplan.json` wird von derselben Aufzeichnungs-
Logik erzeugt, die `test_pruefprotokoll.js` bereits gegen `bauteile.md`
verifiziert (identische Berechnungsfunktion in `controller/app.js`, nur
per externem Playwright-Klick statt internem `dispatchEvent` ausgelöst) -
ein zweiter Wertevergleich hier wäre größtenteils redundant. Wichtiger:
ALLE bisher gefundenen Bugs in dieser Kette zeigten sich als FEHLENDER
Wert, nie als plausibler-aber-falscher - genau das deckt Option 1 ab. Der
umgekehrte Fall (richtiger Codepfad, falscher Wert, z.B. ein
Indexfehler bei der Messspitzen-Zuordnung) wäre ein anderes Fehlerbild,
eher durch gezielte Einzeltests (wie die bestehenden Netzplan-/Pfad-Tests)
zu fangen als durch einen End-to-End-Smoketest - bewusst nicht
vorweggenommen.

**Umsetzung:** klickt für ALLE SECHS Testcases den Handy-Schritt-Button
über den KOMPLETTEN Fahrplan hinweg (739 Schritte insgesamt, 70-210 je
Testcase) - Replay-App öffnen, dann `fahrplan.abschnitte.flatMap(a =>
a.schritte).length`-mal auf den Schritt-Button klicken, exakt wie ein
Nutzer es täte. Nach JEDEM `testDruecken`-Schritt: Display-Texte auf
`---`/`___`-Substrings prüfen, bei Fund `FAIL` mit Abschnittstitel.

**Regressions-Probe vor dem Einbau (nicht dauerhaft im Code):** den
Messspitzen-Reset-Aufruf in `controller/app.js`s `onSchrittKlick()`
testweise mit `if (false && ...)` deaktiviert - der neue Test schlägt
daraufhin für ALLE sechs Testcases korrekt fehl (`R:---MΩ` bei "SK1: Riso
Verbraucher ohne"), bestätigt die Fehlerklasse wird zuverlässig gefangen.
Fix danach sofort wieder rückgängig gemacht.

In `package.json`s `test`-Skript zwischen `test_pruefprotokoll.js` und
`run_tests.js` eingehängt. Laufzeit ca. 40 Sekunden (739 echte
Browser-Klicks über sechs frische Seiten) - akzeptabel im Vergleich zur
bereits bestehenden, umfangreichen Playwright-Testsuite. `npm test`
insgesamt jetzt 328 Tests (322 bisherige + 6 neue, je einer pro
Testcase), alle grün.

### Ein-Schritt-Ausführer, fünfte Funktion (2026-08-07) - `stelleEin`

**User: "Ich denke wir können stelleEin machen."** Letzte der ursprünglich
geplanten Funktionen (siehe "fehlt noch was bei den Replay-Steps?"-
Diskussion vom Vortag) - betrifft die einstellbaren Referenzwerte
(LS-Typ, Bemessungsstrom, RCD-Fehlerstrom/-Typ), die vor Zi/Zs/RCD-
Auslösung eingestellt werden. Konkret bestätigt VOR der Umsetzung: fast
alle sechs Testcases nutzen Werte, die vom Geräte-Default abweichen
(`bemessungsstrom: 10A`/`20A` statt `16A`, `typ: A` statt `AC`) - ohne
diese Funktion zeigt das Replay einen FALSCHEN Vergleichswert (z.B. "Lim"
bei Zi), obwohl die eigentliche Messung selbst korrekt bleibt (die hängt
nicht von den Settable-Feldern ab, sondern direkt vom Netzplan).

**Bewusst ANDERER Ansatz als `tools/messgeraet_steuerung.js`s
gleichnamige Funktion, analog zur `drehknopfAufModus()`-Entscheidung:**
das externe Playwright-Skript hinterlegt Zone-Nummern hart pro
Modus/Ansicht (`MESSGERAET_MODI`-Tabelle, ~70 Zeilen), weil es den
laufenden Zustand nicht synchron introspizieren kann. Der DOM-Ausführer
braucht das nicht - er sucht die ZIEL-ZONE live: alle aktuell sichtbaren
Zone-1-Felder (Titel + titelWerte, siehe `zeichneDisplay()` in
`view/messgeraet.js`) sind an ihrer eigenen Schriftart (`'Courier New'`)
erkennbar (Tasten wie TEST/◄►/▲/▼ nutzen die SVG-Standardschrift), die
aktuell AUSGEWÄHLTE Zone am invertierten Fill (`fill="#ffffff"`, siehe
`zeichneTitelFeld()`s `invers`-Parameter - weißer Text auf schwarzem
Kästchen). Die Ziel-Zone für ein Feld wie `bemessungsstrom` ist einfach
die Zone, deren AKTUELLER Text zu dessen Werteliste passt (`['6A','10A',
...]`) - unabhängig davon, welche Ansicht (z.B. ZI "standard" vs. "ΔU")
gerade aktiv ist, ganz ohne eigene Zone-Tabelle.

**Zwei Navigationsschritte, unterschiedliche Klemm-Logik:**
1. **◄► (Zone wählen):** zyklisch, IMMER vorwärts (wie `drehknopfAufModus`)
   - nach jedem Klick wird `zoneFelder()` frisch aus dem DOM neu gelesen
   (jede Zustandsänderung baut das komplette Messgerät-SVG neu auf,
   `MessgeraetView.render()` - alte Element-Referenzen sind danach
   losgelöst vom DOM, dürfen nicht wiederverwendet werden).
2. **▲/▼ (Wert wählen):** NICHT zyklisch (`klemmeIndex()` in
   `controller/app.js` klemmt am Anfang/Ende der Werteliste) - Richtung
   muss deshalb stimmen (Ziel-Index vs. aktueller Index in
   `FELD_WERTELISTEN`), kein blindes Vorwärtsklicken wie beim Drehknopf.

**Wertelisten** (`FELD_WERTELISTEN` in `controller/fahrplan_ausfuehrung.js`)
1:1 aus `tools/messgeraet_steuerung.js` übernommen. Nur LISTEN-basierte
Felder implementiert - freie Zahlenwerte (`kalibrierterWiderstand`,
`grenzwiderstand`, `spannungsfall`) kommen in KEINEM der sechs echten
Fahrpläne vor (nachgeprüft), deshalb vorerst übersprungen (kleine
Schritte).

Verifiziert: `stelleEin('bemessungsstrom', '10A')` (Ziel VOR dem Default
in der Liste, braucht ▼) UND `stelleEin('lsTyp', 'D')` (Ziel NACH dem
Default, braucht ▲) liefern beide das korrekte Ergebnis inklusive live
aktualisiertem "Lim"-Wert; FI/RCD-Felder (`fehlerstrom`/`typ`) ebenfalls
geprüft. **End-to-End auf `testcase_01`s echtem Fahrplan** (SK2: Zi,
`bemessungsstrom: 10A`): 59-Klick-Durchlauf über den Handy-Schritt-Button
zeigt nach `testDruecken` korrekt `10A`/`Lim: 50,0A` statt der vorher
fälschlich stehengebliebenen Default-Werte `16A`/`Lim: 80,0A`. `npm test`
weiterhin grün (328 Tests, keine neuen Testfälle - `stelleEin`s vorherige
No-op-Lücke erzeugte keinen Platzhalter, wurde also von
`test_fahrplan_ausfuehrung.js` nicht gefangen, siehe dortige
Scope-Diskussion).

**Damit sind jetzt SECHS der SIEBEN im Fahrplan tatsächlich vorkommenden
Funktionen implementiert** (`messspitzeSetzen`, `schraubeSchalten`,
`testDruecken`, `drehknopfAufModus`, `hebelSchalten`, `stelleEin`) - nur
`leseWert` bleibt bewusst ein No-op (reines Ablesen, alle Werte stehen
bereits gleichzeitig im Display, keine Navigation nötig).

### Play-Button: automatischer Fahrplan-Durchlauf (2026-08-07)

**User: "Heute möchte ich 1. und 2. machen [...] Kannst du bitte mit 1.
loslegen?"** - bezieht sich auf die eigene "Was fehlt?"-Einschätzung von
eben: der Play-Button tauschte bisher nur sein Icon (Play↔Pause), führte
aber keinen einzigen Schritt aus - "Replay" war bis hierhin nur ein
manuelles Schritt-für-Schritt-Tool.

**Refactoring zuerst:** die bisher inline in `onSchrittKlick` stehende
Ausführungslogik (Abschnitts-Grenze erkennen -> `entferneAlleMessspitzen()`
-> `fuehreSchrittAus()` -> Index erhöhen -> `renderHandy()`) in eine
eigene Funktion `fuehreNaechstenReplaySchrittAus()` ausgelagert - jetzt
von ZWEI Aufrufern genutzt (manueller Schritt-Button UND automatischer
Durchlauf), damit beide Wege garantiert exakt dasselbe tun, statt zwei
Ausführungspfade zu pflegen, die auseinanderlaufen könnten.

**`REPLAY_TAKT_MS = 2000`** (fester Takt, bereits am 2026-08-04
festgelegt: "ja. feste pause. 2 sekunden. Gibt ja den Pause button, falls
zu schnell."). `onPlayKlick`: setzt `handyLaeuft = true`, führt SOFORT
den ersten Schritt aus (nicht erst nach den vollen 2 Sekunden warten -
fühlt sich sonst an, als würde nichts passieren, eigene Design-
Entscheidung, dem User zur Kontrolle mitgeteilt), startet danach ein
`setInterval(fuehreNaechstenReplaySchrittAus, REPLAY_TAKT_MS)`. Guard am
Anfang: bereits am Fahrplan-Ende -> Play tut gar nichts (kein sinnloses
Umschalten auf Pause ohne dass etwas passiert).

**Zentrale Stopp-Funktion `stoppeReplayAutomatik()`** (`clearInterval` +
`handyLaeuft = false`) - an JEDER Stelle aufgerufen, an der ein
Durchlauf enden kann:
1. Pause-Klick (offensichtlich).
2. Fahrplan-Ende erreicht (`fuehreNaechstenReplaySchrittAus()` selbst
   ruft es auf, sobald `replayIndex` das Ende erreicht) - kein sinnloses
   Weiterticken, Anzeige springt zurück auf den Play-Button.
3. Die Replay-Ansicht wird verlassen (X-Klick, ODER Wechsel zum
   Timer-Icon, ODER erneutes Öffnen von Replay selbst) - schon beim
   ursprünglichen Play/Pause-Design 2026-08-04 als Risiko notiert ("das X
   muss den setInterval GENAUSO stoppen wie Pause - sonst würde die
   Rotation im Hintergrund weiterlaufen, obwohl die Ansicht gar nicht
   mehr sichtbar ist") - jetzt mit echter Funktion dahinter erstmals
   TATSÄCHLICH relevant (vorher gab es ja noch gar kein Intervall).

Verifiziert per drei separaten Playwright-Skripten: (1) Play führt
sofort einen Schritt aus, nach 2,2s automatisch einen weiteren, Pause
stoppt zuverlässig (kein Fortschritt mehr auch nach weiteren 2,5s
Wartezeit); (2) Fahrplan bis kurz vorm letzten Schritt manuell
durchgeklickt, Play für den letzten Schritt gedrückt - springt sofort
zurück in den "bereit"-Zustand (Play/Schritt/X sichtbar), bleibt auch
nach weiteren 2,2s dort (kein hängengebliebener Pause-Zustand); (3)
Play gedrückt, sofort per X zur Homescreen navigiert, 4,5s gewartet
(mehr als zwei Taktzyklen) - keine weiteren Messspitzen-Änderungen,
Intervall lief nicht im Hintergrund weiter. `npm test` weiterhin grün
(328 Tests, keine neuen Testfälle - reines Verhalten, kein neuer
Platzhalter-relevanter Zustand).

### `test_fahrplan_ausfuehrung.js`: Wertevergleich ergänzt (2026-08-07)

**User: "Heute möchte ich 1. und 2. machen [...]"** - Punkt 2 aus der
"Was fehlt?"-Einschätzung vom selben Tag: die bisherige Fassung des Tests
(2026-08-06) prüfte nur "kein Platzhalter", explizit NICHT "ist der Wert
korrekt" - der `stelleEin`-Bug vom selben Tag (Zone falsch navigiert,
falscher Vergleichswert im Display, aber KEIN Platzhalter) wäre von der
ursprünglichen Fassung NICHT gefangen worden. Genau diese Lücke wird jetzt
geschlossen.

**Sollwert-Herkunft, ohne neuen Referenzdatensatz:** `fahrplan.json`s
`leseWert`-Schritte tragen bereits ein `ergebnis`-Feld - den beim
AUFZEICHNEN tatsächlich abgelesenen Wert (z.B. `"Z:0,54Ω"`). Ein frischer
Replay MUSS beim selben Schritt exakt denselben String zeigen. Zusätzlich:
`stelleEin`-Schritte tragen ihren Zielwert direkt in `argumente[1]` - nach
Ausführung muss dieser String im Display stehen (prüft Zone-Navigation
UND Werte-Auswahl direkt, statt indirekt über die davon unabhängige
eigentliche Messung).

**Warum der reine `leseWert`-Vergleich den `stelleEin`-Bug NICHT gefangen
hätte, extra geprüft:** die Settable-Felder (LS-Typ, Bemessungsstrom,
RCD-Fehlerstrom/-Typ) beeinflussen nur den angezeigten Vergleichswert
("Lim" bei Zi), NICHT die eigentliche Messung selbst (kommt direkt aus
dem Netzplan) - UND "Lim" wird nirgends per `leseWert` erfasst, landet
also auch nicht im offiziellen Prüfprotokoll. Ein reiner
Soll-Ist-Vergleich der `leseWert`-Ergebnisse hätte den Bug deshalb
übersehen - erst die zusätzliche `stelleEin`-Prüfung (Zielwert muss im
Display stehen) deckt genau diese Fehlerklasse ab.

**Kollisionsrisiko bei einbuchstabigen Werten (z.B. `lsTyp: "B"`)
geprüft und für unkritisch befunden:** alle sonst permanent sichtbaren
Display-Texte (Ring-Labels, Tasten-Beschriftungen) sind mehrzeichige,
exakt andere Strings - kein exakter Treffer möglich außer am tatsächlich
gesetzten Feld.

**Regressions-Probe:** `stelleEin()` testweise komplett deaktiviert
(`if (true) return;`) - der Test schlägt daraufhin für alle sechs
Testcases präzise mit dem betroffenen Schritt/Zielwert fehl (z.B.
`stelleEin("typ", "A") - Zielwert nicht im Display gefunden`). Fix danach
sofort wieder rückgängig gemacht.

Laufzeit unverändert (~40s, keine zusätzlichen Klicks, nur zusätzliche
Lese-Assertions). `npm test` weiterhin grün (328 Tests, keine neuen
Testfälle - dieselben sechs Testcase-Tests prüfen jetzt mehr).

### Bugfix: Play/Pause zwischen Timer und Replay kollidierten (2026-08-10)

**User: "Können wir heute den Timer noch machen?"** Beim Vorbereiten des
echten Timer-Countdowns Code gelesen und einen Bug gefunden, BEVOR
überhaupt neue Timer-Logik geschrieben wurde: `HandyView.render()`
(`view/handy.js`) reicht DASSELBE `callbacks`-Objekt sowohl an
`zeichneReplayBereit()` als auch an `zeichneTimerBereit()` weiter - beide
Zeichenfunktionen destrukturierten bisher `onPlayKlick`/`onPauseKlick` aus
diesem EINEN gemeinsamen Objekt. `controller/app.js` lieferte für diese
Namen nur EINEN Handler (den Replay-Auto-Loop, siehe "Play-Button:
automatischer Fahrplan-Durchlauf") - ein Play-Klick auf dem TIMER-Screen
löste dadurch unsichtbar denselben Handler aus und führte im Hintergrund
echte Fahrplan-Schritte am Schaltkasten aus, obwohl der sichtbare Screen
der Timer war. Der Bug existierte latent seit der Play-Auto-Loop-Runde,
fiel aber nie auf, weil bis dahin niemand Play auf dem Timer-Screen
gedrückt hatte (dessen Play-Button war ja noch wirkungslos).

**Fix:** App-spezifische Callback-Namen statt eines gemeinsamen Paars -
`onReplayPlayKlick`/`onReplayPauseKlick` (nur `zeichneReplayBereit()`)
und `onTimerPlayKlick`/`onTimerPauseKlick` (nur `zeichneTimerBereit()`,
in `controller/app.js` noch nicht belegt - Timer-Play bleibt bewusst ein
No-op, bis der echte Countdown gebaut wird). Keine Kollision mehr
möglich, selbst wenn beide Zeichenfunktionen weiterhin dasselbe
`callbacks`-Objekt bekommen.

**Neuer Test `tests/visuell/test_handy_timer.js`** (künftig auch Ort für
die Timer-Countdown-Tests): zwei Fälle - (1) Play im Timer-Screen darf
KEINEN Fahrplan-Schritt auslösen (länger als einen 2-Sekunden-Taktzyklus
warten, Messspitzen-Anzahl muss unverändert bleiben), (2) Play im
Replay-Screen muss weiterhin normal funktionieren (Regressionscheck
gegen die Umbenennung selbst). Regressions-Probe bestätigt: Bug testweise
wiederhergestellt (Timer-Play testweise auf denselben Replay-Handler
verdrahtet) - Test (1) schlägt daraufhin korrekt fehl, Fix danach sofort
rückgängig gemacht. In `package.json` eingehängt.

`npm test` insgesamt jetzt 330 Tests (328 bisherige + 2 neue), alle grün.

### Timer-Countdown: Ring schrumpft, Zahl zählt runter (2026-08-10)

**User: "ja bitte"** (nach dem Play/Pause-Bugfix) - der erste echte
Funktionsschritt der Timer/Self-Test-App: aus dem bisher statischen
"bereit"-Screen (45:00, Ring immer gleich, Play ohne Wirkung, siehe
Umsetzungsstand vom 2026-08-04) wird ein tatsächlich laufender Countdown.

**Ring-Geometrie empirisch vermessen statt neu konstruiert:** die Vorlage
zeichnet den Ring als EINEN zusammengesetzten Pfad aus vier
Ellipsen-Bogen-Segmenten (`a 12.852182,12.85218 ...` viermal
hintereinander) - unhandlich, um daraus direkt einen SCHRUMPFENDEN Bogen
für beliebige Zwischenwerte abzuleiten. Stattdessen: den statischen Ring
im Browser gerendert, `getBBox()` (liefert eine exakt QUADRATISCHE Box ->
bestätigt Kreisform, Mittelpunkt/Radius direkt daraus ablesbar) und
`getPointAtLength()` an elf gleichmäßig verteilten Stellen entlang des
Pfads abgetastet, deren Winkel relativ zum Mittelpunkt berechnet (`atan2`)
- ergibt Mittelpunkt (140.398, 242.510), Radius 12.852, Start-/Endwinkel
des Bogens (-89.581°/-91.322°, Gesamt-Sweep 358.259° - der fehlende
Rest, ~1,74°, ist genau die von der Vorlage gewollte "fast
geschlossen"-Lücke).

**`beschreibeCountdownRing(sekundenVerbleibend, sekundenGesamt)`**
(`view/handy.js`): der ENDE-Winkel bleibt beim Runterzählen IMMER fest
(genau die Vorlagen-Lücke) - der START-Winkel wandert mit sinkender
Restzeit auf den Ende-Winkel zu (voller 358,26°-Bogen bei voller
Restzeit, ein Punkt/kein Bogen bei 00:00). Visuell wie eine klassische
Kuchendiagramm-/Stoppuhr-Anzeige, die sich im Uhrzeigersinn leert - der
volle Bogen "wandert" quasi rückwärts auf seinen eigenen Anfang zu.
`null` zurückgegeben (kein `<path>` gezeichnet), sobald der Sweep unter
0,5° fällt, statt einen entarteten Nulllängen-Pfad zu erzeugen.

**Zustand in `controller/app.js`, analog zum Replay-Auto-Loop, aber mit
einem bewussten Unterschied:** `TIMER_GESAMT_SEKUNDEN = 45*60`,
`timerSekundenVerbleibend`, `timerIntervalId`, `TIMER_TAKT_MS = 1000`,
zentrale `stoppeTimerAutomatik()` (dasselbe Muster wie
`stoppeReplayAutomatik()` - Pause, 00:00 erreicht, Ansicht verlassen).
**Unterschied zu `onReplayPlayKlick`:** dort wird der ERSTE Schritt SOFORT
ausgeführt (Reaktionsschnelligkeit bei diskreten Aktions-Schritten), beim
Timer dagegen NICHT sofort dekrementiert - ein Countdown ist eine
Uhrzeit-Anzeige, kein Aktions-Schritt; die Anzeige muss die volle
Restzeit zeigen, bis wirklich eine reale Sekunde vergangen ist, sonst
wäre sie ab der ersten Millisekunde ungenau.

**Jeder Navigations-Callback (`onTimerIconKlick`/`onReplayIconKlick`/
`onSchliessenKlick`) stoppt jetzt BEIDE Automatiken**, nicht nur die zur
Zielansicht passende - Sicherheitsnetz, falls z.B. der Timer lief und man
währenddessen zu Replay wechselt. `onTimerIconKlick` setzt zusätzlich
`timerSekundenVerbleibend` auf `TIMER_GESAMT_SEKUNDEN` zurück (frischer
Start bei jedem Öffnen, analog zu `replayIndex = 0` beim Replay).

**Verifiziert per Playwrights virtueller Uhr (`page.clock`)** statt
echter 45 Minuten Wartezeit: `clock.runFor(ms)` simuliert vergangene Zeit
inklusive korrektem `setInterval`-Feuern (im Unterschied zu
`fastForward()`, das Zwischen-Ticks überspringt). Bestätigt: Play
dekrementiert NICHT sofort; nach 3 simulierten Sekunden zeigt die Anzeige
korrekt `44:57`, der Ring-Pfad hat sich sichtbar verändert; Pause friert
den Stand ein (5 weitere simulierte Sekunden ändern nichts); der
komplette Ablauf (`clock.runFor(45*60*1000)`) endet bei `00:00`, der Ring
verschwindet, der Play-Button erscheint automatisch wieder; erneutes
Öffnen der Timer-App setzt zuverlässig auf `45:00` zurück, auch wenn der
Countdown beim Verlassen (X-Klick) noch lief.

**Regressions-Probe:** Auto-Stop bei 00:00 testweise entfernt - der Test
"Kompletter Ablauf..." schlägt daraufhin korrekt fehl ("Play-Button
erscheint nach Ablauf nicht wieder"). Fix danach sofort rückgängig
gemacht.

**Vier neue permanente Tests in `tests/visuell/test_handy_timer.js`**
(derselben Datei, die schon den Play/Pause-Kollisionsbug testet - wie
angekündigt jetzt auch Heimat der Countdown-Tests): kein
Sofort-Dekrement + korrekter Wert nach 3s, Pause stoppt zuverlässig,
kompletter Ablauf stoppt automatisch bei 00:00, Reset bei erneutem
Öffnen. `npm test` insgesamt jetzt 334 Tests (330 bisherige + 4 neue),
alle grün.

**Bewusst noch NICHT Teil dieses Schritts** (User-Vorgabe vom
Sitzungsbeginn: "Grading heute NICHT"): die automatische Auswertung im
Prüfprotokoll nach Ablauf - bleibt eigener, separater, noch nicht
spezifizierter nächster Schritt.

### timer.js (alter Roadmap-Stub, noch nicht umgesetzt)
- Sichtbarer 45-Minuten Timer
- Stufe 3: Sprachansagen zu definierten Zeitpunkten
  - 10 min: "Jetzt solltest du bei den Messungen sein"
  - 35 min: "Protokoll abschließen"
  - 45 min: "Zeit ist um"

---

## Controller

### app.js
Der tatsächliche, aktuell implementierte Einstiegspunkt (`start()`) - lädt die
Anlage, rendert Schaltkasten und Messgerät und verdrahtet beide miteinander.
Die Messgerät-Zustandslogik (▲/▼/◄►/Drehknopf, `titelZeigtLabel`,
`zone1Auswahl`, alle Wertelisten wie `ZI_LS_TYPEN`) ist bereits ausführlich
unter `messgeraet.js` (View-Abschnitt oben) dokumentiert, da sie eng mit dem
dortigen Datenmodell verzahnt ist. Die `ablauf.js`/`validator.js`/`stufen.js`-
Module weiter unten sind **geplant, noch nicht implementiert** - aktuell steckt
alles in `app.js`.

**Messmodus (Schaltkasten-Popups vs. Messspitzen):** Ob ein Klick auf eine
Schraube ein Info-Popup zeigt oder eine Messspitze anlegt, hängt einzig von
`messgeraetZustand.an` ab (kein eigener Moduswechsel-Zustand nötig - die
Messgerät-ON/OFF-Taste ist gleichzeitig der Modusschalter). Die Callback-
Funktion, die `SchaltkastenView.render()` übergeben wird, prüft das bei jedem
Klick neu (kein erneutes Rendern des Schaltkastens beim Umschalten nötig, da
`messgeraetZustand` als Closure-Variable immer den aktuellen Stand liefert):
- **Aus:** `Popup.zeige(...)` wie bisher.
- **An:** Messspitze anlegen/entfernen, siehe unten. `Popup` wird nicht mehr
  aufgerufen; ein evtl. noch offenes Popup verschwindet automatisch über
  dessen eigenen "Klick außerhalb schließt"-Mechanismus (`popup.js`), sobald
  der Bediener die ON/OFF-Taste anklickt (das zählt als Klick außerhalb).

**Messspitzen:** repräsentiert durch einen farbigen Kreis (`schwarz`/`blau`/
`grün` - mit Umlaut, passend zur Schreibweise in KONZEPT.md/Doku-Prosa, siehe
`MESSSPITZEN_FARBWERTE`), der als zusätzliches `<circle>`-Overlay direkt neben
den bestehenden Schrauben-Kreis gesetzt wird (`svgKreis()`, lokaler Helfer in
`app.js` - `schaltkasten.js` selbst weiß nichts von Messspitzen). Dafür gibt
`schraube()` in `schaltkasten.js` seit dieser Funktion das eigene
Kreis-DOM-Element als viertes Argument an `onKlick` mit (`ev.clientX`/`Y`
allein reichen nicht - das sind Bildschirmkoordinaten fürs Popup, keine
SVG-Koordinaten für die Overlay-Positionierung). Das Overlay bekommt
`pointer-events: none`, damit weitere Klicks auf derselben Stelle weiter beim
Schrauben-Kreis ankommen (sonst würde der Overlay-Kreis alle Folgeklicks
abfangen und der Zyklus bliebe hängen). Der weiße Rand (`stroke-width: 2.5`,
bewusst dicker als ein normaler dünner Rand) sorgt für Kontrast, auch wenn
eine dunkle Messspitze (schwarz) auf einem dunklen Bauteil-Gehäuse
(z.B. Hauptschalter) landet – sonst wäre nur eine kaum sichtbare Fläche zu
sehen.

Klick-Zyklus pro Schraube: `leer → schwarz → blau → grün → leer → ...`
(`naechsteMessspitzenFarbe()`), wobei eine Farbe übersprungen wird, wenn sie
gerade an einer ANDEREN Schraube hängt - jede Farbe ist maximal einmal
gleichzeitig vergeben (3 Messspitzen wie beim echten Gerät: L/N/PE). Zustand
lebt in drei `Map`s mit dem Kreis-Element als Key (`messspitzenFarbe`:
Element → Farbe; `messspitzenOverlay`: Element → Overlay-Circle, zum späteren
Entfernen; `messspitzenAder`: Element → `ader`-Objekt aus der Anlage, für die
Graph-Suche unten) - alle drei leben in `start()`s Closure. Ein Wechsel der
Messfunktion (Drehknopf) lässt sie unangetastet, aber `onOff` ruft beim
**Ausschalten** (nicht beim Einschalten) `entferneAlleMessspitzen()` auf, die
alle Overlay-Kreise aus dem DOM entfernt und alle drei Maps leert - der
Messmodus endet mit dem Gerät, beim nächsten Einschalten ist der Schaltkasten
wieder leer. Noch nicht angebunden: TEST-Taste liest die angelegten
Messspitzen bisher nicht aus (kommt in einem späteren Schritt, siehe
KONZEPT.md "Messgerät") - RLOW ist davon nicht betroffen, siehe unten.

**RLOW-Live-Messung über den Verbindungsgraph:** `start()` lädt zusätzlich
`const graph = await Anlage.ladeGraph(pfad)` neben der Anlage selbst. Jeder
Messspitzen-Klick ruft am Ende `renderMessgeraet()` erneut auf (RLOW misst
laut KONZEPT.md **kontinuierlich**, ohne TEST-Taste - siehe der
nicht-durchgestrichene Pfeil-Kasten im RLOW-Display), was
`baueAnzeigeZustand()` und darin `berechneRlowMesswert()` auslöst:
- Sucht in `messspitzenFarbe` die Kreise mit Farbe `schwarz` bzw. `blau` und
  liest über `messspitzenAder` deren `ader`-Objekt.
- **WORKAROUND für PE-zu-N** (Prüfung läuft VOR der `funktion`-Gleichheits-
  prüfung unten, sonst würde PE≠N sofort mit `null` abbrechen): trägt eine
  der beiden Adern `funktion === 'PE'` und die andere `funktion === 'N'`,
  wird NICHT `findePfadZwischenAdern()` verwendet, sondern
  `findePfadZurEinspeisung('N', nAder)` - dieselbe Hilfsfunktion, die
  ZI/ZS schon für ihren Pfad zur Einspeisung nutzen (siehe dort). PE gilt
  wie beim PE-zu-PE-Workaround unten als immer durchgängig, nur der
  N-Pfad wird tatsächlich verfolgt. Existiert kein Pfad (offener Schalter
  Richtung Einspeisung), bleibt der Platzhalter stehen; sonst wird -
  anders als bei ZS - NUR `berechneWiderstand(graph, pfadN)`
  zurückgegeben, OHNE `ZI_VORIMPEDANZ` zu addieren (bleibt ein RLOW-, kein
  ZS/ZI-Wert). User-gemeldeter Bug/Feature-Wunsch, **entfällt ersatzlos**
  sobald der PE-Teilgraph existiert.
- Bricht mit `null` ab, wenn eine der beiden Messspitzen fehlt, keine `netz`-
  ID trägt, oder beide Adern eine unterschiedliche `funktion` haben (z.B.
  schwarz auf L1, blau auf N - kein gemeinsamer Teilgraph, siehe
  `GRAPH_FUNKTIONEN` oben).
- **WORKAROUND für PE-zu-PE:** haben beide Adern `funktion === 'PE'`, wird
  sofort `0` zurückgegeben, OHNE `findePfad()` aufzurufen - `graph.PE`
  existiert nicht (`GRAPH_FUNKTIONEN` in `generate_anlage.js` hat nur
  L1/L2/L3/N), `findePfad()` würde also immer `null` liefern und der
  Platzhalter bliebe stehen, obwohl PE in diesem Modell nie geschaltet wird
  (kein PE-Schalter, siehe netzplan.md Annahme 1) und deshalb elektrisch
  immer durchgängig ist. Deckt jede Kombination aus PE-Bauteilen ab
  (Reihenklemme, PE-Klemme, Steckdose, Anschlussdose), unabhängig von deren
  Netz-ID - user-gemeldeter Bug, als bewusster, klar dokumentierter
  Sonderfall gefixt, **entfällt ersatzlos** sobald der PE-Teilgraph existiert
  (siehe KONZEPT.md "Nächste Schritte" - PE-Teilgraph).
- Sonst `findePfad(graph, funktion, schwarzAder.netz, blauAder.netz)`
  (`model/pfad.js`); existiert ein Pfad, wird `berechneWiderstand(graph,
  pfad)` zurückgegeben, sonst `null`.
- `null` lässt den Platzhalter (`R:___Ω` bzw. `Durchgang`-Ansicht) unverändert;
  ein Zahlenwert überschreibt `zustand.hauptwert` mit `` `R:${wert.toFixed(2)
  .replace('.', ',')}Ω` `` (z.B. `R:0,60Ω`, zwei Nachkommastellen für
  eindeutiges manuelles Nachrechnen).

Die PE-zu-N- und PE-zu-PE-Workarounds sind in `test_messgeraet.js` getestet:
PE-zu-N summiert die Fehlertabelle auf dem N-Pfad zur Einspeisung (testcase_02,
N10 = 0,30Ω, ohne Vorimpedanz) und bleibt beim Platzhalter, sobald RCD1
(Richtung Einspeisung) öffnet; PE-zu-PE (Reihenklemme + PE-Klemme,
unterschiedliche Netze) liefert pauschal 0Ω.

**Fehlertabelle - Anbindung an RLOW: umgesetzt.** `berechneWiderstand(graph,
pfad)` (in `model/pfad.js` und gespiegelt in `generate_anlage.js`) summiert
`graph.fehlertabelle[netzId]` für jede Netz-ID im von `findePfad()`
zurückgegebenen Pfad-Array - Netze ohne Eintrag zählen 0Ω
(`graph.fehlertabelle?.[netzId] ?? 0`). `graph.fehlertabelle` wird von
`parseFehlertabelle(ordner)` in `generate_anlage.js` aus einer optionalen
`## Fehlertabelle`-Sektion in `netzplan.md` geparst (Format `| Netz |
Widerstand (Ω) |`, Komma als Dezimaltrennzeichen) und von `generiereGraph()`
in `graph.json` mit abgelegt (`{ L1: {...}, L2: {...}, L3: {...}, N: {...},
fehlertabelle: { N6: 0.1, ... } }`). Da `fehlertabelle` kein Funktions-
Teilgraph ist (kein `{knoten, kanten}`-Objekt), filtert
`schalterUmschalten()` in `app.js` explizit danach (`Object.keys(graph)
.filter((k) => graph[k]?.kanten)`), um es beim Schalter-Kanten-Update nicht
fälschlich als Teilgraph zu behandeln.

Alle Testcases tragen Beispiel-Netze mit Widerstand - bewusst nicht
flächendeckend, der User befüllt die Tabelle nach Bedarf selbst weiter.
`graph.json` wurde bei jeder Ergänzung neu generiert und promotet (isolierter
Diff: nur das `fehlertabelle`-Feld, `anlage.json`/`anlage.svg` unverändert).
Neben dem ursprünglichen L1-Pfad pro Testcase decken die Werte inzwischen auch
ab: einen N-Pfad (testcase_02, `N10`), einen Pfad über eine Hutschienengrenze
mit zwei unabhängigen RCD-Zweigen (testcase_03, siehe unten), und alle drei
Phasen L1/L2/L3 gleichzeitig (testcase_04, je zwei Netze pro Phase, mit
durchgängig unterschiedlicher zweiter Nachkommastelle für eindeutiges
manuelles Nachrechnen - `test_generator.js`/`test_messgeraet.js` prüfen alle
drei Phasen einzeln).

Voraussetzung dafür ist die `netz`-ID pro Ader: `baueAder()` in
`generate_anlage.js` schreibt sie als neues Feld (`netz: netz.netId`) in jede
Ader von `anlage.json` (nur eine Lookup-ID, nicht der Graph selbst - der bleibt
bewusst in der separaten `graph.json`). `schraube()` in `schaltkasten.js`
spiegelt sie zusätzlich als `data-netz`-Attribut auf dem Schrauben-Kreis
(genutzt u.a. von den RLOW-Tests in `test_messgeraet.js`, um gezielt einzelne
Schrauben per Netz-ID anzuklicken statt über Pixel-Koordinaten).

**Bugfix - Textauswahl bei schnellem Mehrfachklicken:** mehrere schnelle
Klicks auf dieselbe Schraube (z.B. beim Messspitzen-Zyklus) lösten die native
Doppelklick-Textauswahl des Browsers aus, die dann zufällig SVG-Text an
anderer Stelle markierte (z.B. "INSTALLATIONSTESTER" blau hervorgehoben - wirkte
wie ein Farb-Bug im Messgerät, war aber Text-Selektion). Behoben in
`index.html`: `#schaltkasten`/`#messgeraet` bekommen `user-select: none`
(inkl. `-webkit-`/`-moz-`-Präfix).

**Bugfix - obere PE-Reihenklemmen-Schraube ohne Messpunkt (User-Report):**
`schraube()` hängt den Klick-Handler nur an, wenn eine Ader übergeben wird
(`if (ader) { ... }`) - eine Schraube ohne Ader ist bewusst komplett
unklickbar (kein Draht, kein Messpunkt). Für die PE-Reihenklemme kann
`reihenklemmen_eingang.pe` `null` sein, wenn kein eigenes Zubringerkabel
modelliert ist (PE kommt dann nur über den Hutschienen-Bond, siehe
`generate_anlage.js`) - elektrisch ist die Schraube trotzdem vorhanden und
erreichbar, nur eben ohne separates Kabel. Der Fallback in
`SchaltkastenView.render()` (`const lEingang = eingang ? eingang.l :
lAusgang` usw.) griff aber nur, wenn das ganze `reihenklemmen_eingang`-Objekt
fehlte (alte, handgeschriebene `anlage.json` ohne Netzplan-Ursprung) - nicht,
wenn nur ein einzelnes Feld darin `null` war. Die obere PE-Reihenklemmen-
Schraube bekam dadurch gar kein `data-netz`/keinen Klick-Handler, sobald ein
Stromkreis kein PE-Zubringerkabel hatte (z.B. testcase_01/SK2) - für den User
sichtbar als "PE-Messpunkt an der oberen Reihenklemme lässt sich nicht
setzen", während die untere (Ausgangs-)Schraube und die separate PE-Klemme
am Kastenende normal funktionierten. Fix: Fallback jetzt pro Feld
(`eingang?.l ?? lAusgang` usw.), fällt also auch dann auf die Ausgangs-Ader
zurück, wenn nur das PE-Feld fehlt. Die exakte Netz-ID der Ausgangsseite
weicht dabei elektrisch leicht vom echten Bond-Punkt ab (zwei verschiedene
Netz-IDs, die über den PE-Bond kurzgeschlossen sind) - unkritisch, da PE
ohnehin nicht im Verbindungsgraphen verfolgt wird (siehe "Pfadverfolgung und
Fehlersimulation") und für RISO nur die `funktion === 'PE'`-Kennzeichnung
zählt, nicht die konkrete Netz-ID (siehe `risoEffektiveAder()` unten).
`anlage.svg` aller 4 Testcases neu promotet (isolierter Diff: nur die
zuvor toten oberen PE-Reihenklemmen-Schrauben bekommen `data-netz`/
`cursor:pointer`, sonst nichts geändert). Test in `test_messgeraet.js`.

**Schalter (LS/RCD/Hauptschalter) - Anbindung an den Verbindungsgraphen:**
`SchaltkastenView.render(anlage, container, onSchraubeKlick, onSchalterKlick)`
bekommt als viertes Argument `schalterUmschalten(bauteilName, geschlossen)`
(definiert in `start()`, vor dem `render()`-Aufruf). Beim Klick auf einen
Hebel im Schaltkasten (siehe `zeichneSchalter()` in `schaltkasten.js`):
- Iteriert über alle Funktions-Teilgraphen (`Object.keys(graph).filter((k) =>
  graph[k]?.kanten)`, also `L1`/`L2`/`L3`/`N` - der Filter schließt die
  Nicht-Teilgraph-Felder `fehlertabelle` und `einspeisung` aus) und setzt
  `kante.geschlossen = geschlossen` für jede
  Kante mit `kante.bauteil === bauteilName` - mutiert das geladene
  `graph`-Objekt direkt, keine separate Zustands-Map wie bei den Messspitzen.
  Bei einem mehrpoligen Bauteil (z.B. 4-poliges RCD) betrifft das mehrere
  Kanten in verschiedenen Teilgraphen gleichzeitig, da alle denselben
  Bauteilnamen tragen.
- Ruft danach `renderMessgeraet()` auf - RLOW ist kontinuierlich, `findePfad()`
  findet ab sofort keinen Pfad mehr über die geöffnete Kante, der Platzhalter
  erscheint wieder.
- **Bewusst nicht** in `setzeBearbeitungenZurueck()`/`entferneAlleMessspitzen()`
  eingebunden - der Schalterzustand bleibt beim Aus-/Einschalten des
  Messgeräts erhalten (anders als Messspitzen), da er den echten Zustand der
  Anlage abbildet, nicht den Mess-Vorgang selbst (explizite User-Vorgabe).

Voraussetzung war ein neues `name`-Feld in `anlage.json` bei `rcd`/`ls`/
`hauptsicherung` (vorher fehlte der Bauteilname dort komplett, nur
`hauptsicherung.typ` enthielt ihn zufällig/ungenutzt) - `generate_anlage.js`
schreibt ihn jetzt explizit, analog zur früheren `netz`-Feld-Ergänzung bei den
Adern. `geraet()` in `schaltkasten.js` reicht `bauteilName` an
`zeichneSchalter()` durch, dessen `onKlick(geschlossen)`-Callback dann zu
`onSchalterKlick(bauteilName, geschlossen)` wird.

Getestet in `test_messgeraet.js`: "Schalter: Öffnen von LS1 unterbricht eine
laufende RLOW-Messung", "Schalter: Zustand bleibt beim Aus-/Einschalten des
Messgeräts erhalten", und die beiden testcase_04-Mehrpol-Tests (siehe
`schaltkasten.js`-Abschnitt oben) - decken zusammen ab, dass ein einzelner
Klick auf ein mehrpoliges Bauteil (RCD 4-polig, Hauptschalter 3-polig)
wirklich alle zugehörigen Kanten über mehrere Funktions-Teilgraphen hinweg
gleichzeitig umschaltet.

**RISO (Isolationswiderstand) - prototypisch umgesetzt.** Erste echte Nutzung
der bis dahin komplett unverdrahteten TEST-Taste (`messgeraet.js` unterstützte
`onKlick.test` schon vorher optisch/als Klick-Handler, `app.js` reichte aber
nie einen `test:`-Callback durch).

Vorbereitend wurde `berechneRlowMesswert()` in zwei Hilfsfunktionen zerlegt,
die RLOW und RISO jetzt gemeinsam nutzen (kein dritter Kopie-Block):
- `messspitzenAderNachFarbe(farbe)` - kapselt die Suche in `messspitzenFarbe`
  → `messspitzenAder` nach Kreis-Farbe.
- `findePfadZwischenAdern(funktion, aderA, aderB)` - probiert `findePfad()`
  für jede Kombination aus `alleNetzeVonAder(aderA)` × `alleNetzeVonAder(aderB)`
  (berücksichtigt also auch `ader.weitere`-Verzweigungen).

Neu in `generate_anlage.js`/`model/pfad.js` (Node- und Browser-Version
identisch, wie bei `findePfad()`/`berechneWiderstand()` bewusst dupliziert):
- `graph.einspeisung` - neues Top-Level-Feld (kein Funktions-Teilgraph, wird
  von `schalterUmschalten()`s Filter mit ausgeschlossen, siehe oben), pro
  `GRAPH_FUNKTIONEN`-Eintrag die Netz-ID der Einspeisung
  (`findeEinspeisungsNetz()` sucht den Pin `Einspeisung.<funktion>`). Für die
  bisherigen Testcases: `{L1: 'N1', L2: null, L3: null, N: 'N2'}`
  (testcase_01/02/03, einphasig) bzw. `{L1: 'N1', L2: 'N2', L3: 'N3', N: 'N4'}`
  (testcase_04, dreiphasig).
- `istSpannungFuehrend(graph, funktion, netz)` - `findePfad(graph, funktion,
  graph.einspeisung[funktion], netz) !== null`. Prüft damit den **kompletten
  Pfad** zur Einspeisung inklusive jedes Schalters darin, nicht pauschal nur
  den Hauptschalter - ein offenes RCD macht seine eigenen Ausgänge "tot",
  auch wenn der Hauptschalter noch geschlossen ist (explizite User-Vorgabe,
  mit einem eigenen Test in `test_generator.js` abgesichert).

Neu in `app.js`:
- `RISO_L_FUNKTIONEN = ['L1', 'L2', 'L3']`.
- `risoPaarTyp(aderA, aderB)` - bestimmt den Messtyp für ein beliebiges
  Adernpaar **symmetrisch**, unabhängig davon, welche Farbe (Schwarz/Blau)
  welche Rolle hat: `'LN'` (eine Ader auf L1/L2/L3, die andere auf `N` ODER
  `PE` - siehe `risoEffektiveAder()` unten), `'LL'` (beide auf L1/L2/L3, aber
  unterschiedliche Phasen), sonst `null` (z.B. beide auf derselben Phase,
  oder keine der beiden auf L). Wie am echten Gerät ist eine
  Widerstandsmessung richtungsunabhängig - Schwarz auf N und Blau auf L1
  misst dasselbe wie umgekehrt (User-Vorgabe, mit einem eigenen Test in
  `test_messgeraet.js` abgesichert).
- `risoEffektiveAder(ader)` - bewusste Vereinfachung für die Verwechslung
  N/PE (realistischer Fall im Prüfungsalltag, anders als ein tatsächlich
  aufgetrennter PE-Leiter, der praktisch nie vorkommt): eine Ader mit
  `funktion === 'PE'` wird durch eine synthetische `{funktion: 'N', netz:
  graph.einspeisung.N}` ersetzt, alle anderen Adern unverändert
  durchgereicht. Kein eigenständiger PE-Graph nötig (der wäre wegen
  möglicher Zyklen über den Hutschienen-Bond ein größeres eigenes Vorhaben,
  siehe "Pfadverfolgung und Fehlersimulation" oben) - die Begründung ist rein
  elektrisch: PE und N sind am Sternpunkt ohnehin verbunden, und da PE hier
  nie aufgetrennt wird, ist "irgendwo auf PE" gleichbedeutend mit "direkt am
  N-Einspeisungspunkt". Wird sowohl von `berechneRisoSpannung()` als auch von
  `risoTestKlick()` vor der eigentlichen Pfadsuche angewendet.
- `berechneRisoSpannung()` - **live**, ruft bei jedem Render neu auf (nicht
  TEST-gebunden). Liest Schwarz-/Blau-Ader, ruft `risoPaarTyp()` auf den
  **rohen** Adern auf (Klassifizierung berücksichtigt PE-als-N) - `null` →
  `0`. Liefert den Spannungswert (230V bei `'LN'`, 400V bei `'LL'`) nur, wenn
  `istSpannungFuehrend()` für die **effektiven** Adern (nach
  `risoEffektiveAder()`) true ist, sonst `0`.
- `risoTestKlick()` - an die TEST-Taste gebunden (über den `testKlick()`-
  Dispatcher, siehe ZI-Abschnitt unten). Bricht ab, wenn Funktion nicht
  RISO ist, eine der drei Messspitzen (Schwarz/Blau/Grün) fehlt, oder Grün
  nicht auf PE sitzt. Für die Zulässigkeit des Schwarz/Blau-Paars gibt es
  zwei Fälle: **gleiche Funktion** (`schwarzAder.funktion ===
  blauAder.funktion`, außer PE) ist keine Isolationsmessung, sondern eine
  reine Durchgangsprüfung auf einer Phase - hier greift `risoPaarTyp()`
  bewusst NICHT (`gleicheFunktion`-Flag umgeht die Prüfung), stattdessen
  direkt dieselbe Pfadsuche wie bei RLOW (User-Vorgabe: "das ging früher mal
  so", ursprünglich als "ungültiges Paar" abgelehnt, dann bewusst revidiert -
  siehe Test in `test_messgeraet.js`). **Unterschiedliche Funktion** braucht
  weiterhin ein gültiges `risoPaarTyp(schwarzAder, blauAder)` (LN/LL), sonst
  bricht der Klick ab. Ist `berechneRisoSpannung() > 0` (Sicherheits-
  Verhalten: solange noch Spannung anliegt, gibt es keinen Messwert - bei
  gleicher Funktion liegt ohnehin nie eine Spannung an, siehe
  `risoPaarTyp()`, dieser Zweig greift dort also nie), setzt
  `risoTestKlick()` `risoMesswert` explizit auf `null` zurück - ein
  TEST-Klick bei anliegender Spannung springt also aktiv auf den Platzhalter
  `R:---MΩ`, statt einen älteren Messwert stehen zu lassen (z.B. wenn
  zwischen zwei TEST-Klicks ein Schalter wieder geschlossen wurde). Sonst wie
  RLOW, aber mit den **effektiven** Adern (PE-als-N-Substitution greift nur
  bei tatsächlicher PE-Beteiligung): `findePfadZwischenAdern()` +
  `berechneWiderstand()`; kein Pfad → `risoMesswert = Infinity` (Sentinel,
  Anzeige `R:>999MΩ`). **Einheit:** `berechneWiderstand()` summiert die
  Fehlertabelle, die durchgehend in **Ω** angegeben ist (wie bei RLOW) - ein
  endliches `risoMesswert` ist deshalb immer ein Ω-Wert, nie MΩ (frühere
  Version hängte pauschal `MΩ` an, unabhängig von der tatsächlichen Quelle -
  das war eine falsche Beschriftung, siehe `baueAnzeigeZustand()` unten für
  die korrigierte Anzeige). Setzt am Ende außerdem `risoAmpel` (siehe unten):
  im Spannungs-Abbruchzweig immer `'rot'`; sonst `'gruen'`, wenn
  `risoMesswert === Infinity` oder `risoMesswert >= risoGrenzwertMOhm *
  1_000_000` ist (Gleichstand zählt als bestanden), andernfalls `'rot'` - der
  Grenzwert wird für den Vergleich extra mit `1_000_000` multipliziert (MΩ →
  Ω), da `risoGrenzwertMOhm` in MΩ eingestellt ist, `risoMesswert` aber immer
  in Ω vorliegt. Bewusste Konsequenz (User-Vorgabe, nicht versehentlich):
  jeder reale Fehlertabellen-Wert liegt weit unter jedem sinnvollen
  MΩ-Grenzwert, der "gleiche Funktion"-Fall zeigt also praktisch immer Rot,
  sobald überhaupt ein Pfad existiert - nur `>999MΩ` (kein Pfad) ist Grün. Die
  Ampel bewertet damit einheitlich nach der RISO-Logik (hoher Widerstand =
  bestanden) für JEDEN Pfad-Fund, unabhängig von der Quelle, statt für den
  "gleiche Funktion"-Fall eine umgekehrte (RLOW-typische) Schwelle zu
  verwenden.
- `risoMesswert` - neue State-Variable, startet `null` (Platzhalter). Wird bei
  **jeder** Messspitzen-Änderung und in `setzeBearbeitungenZurueck()`
  (Drehknopf-Wechsel, ON/OFF) auf `null` zurückgesetzt - anders als der
  Schalterzustand oben lebt dieser Messwert nur für den aktuellen
  Messvorgang, nicht persistent über Ein-/Ausschalten hinweg.
- `risoGrenzwertMOhm` - Mindest-Isolationswiderstand, Default `50`, rechts
  oben im Display angezeigt (`zustand.titelWertRechts`, ausgewählt über
  `zone1Auswahl === 2`, da `titelWerte` für RISO nur einen Eintrag hat - die
  Prüfspannung - und `titelWertRechts` deshalb Index `titelWerte.length + 1
  = 2` bekommt). Per ▲/▼ in `aendereAusgewaehltesFeld()` in 10MΩ-Schritten
  verstellbar (`Math.max(0, risoGrenzwertMOhm + richtung * 10)`, nach unten
  bei 0 geklemmt, keine Obergrenze), Reset auf `50` in
  `setzeBearbeitungenZurueck()`.
- `risoAmpel` - neue State-Variable (`null | 'rot' | 'gruen'`), gesetzt in
  `risoTestKlick()` (siehe oben). In `baueAnzeigeZustand()`s RISO-Zweig auf
  `zustand.leuchteLinksAn`/`zustand.leuchteRechtsAn` (siehe messgeraet.js
  oben) abgebildet - `'rot'` → nur links an, `'gruen'` → nur rechts an,
  `null` → beide aus/grau. Reset auf `null` bei **jeder**
  Messspitzen-Änderung (derselbe Codepfad wie der `risoMesswert`-Reset - ein
  altes Ampel-Ergebnis gehört zur alten Messspitzen-Konfiguration) und in
  `setzeBearbeitungenZurueck()` (Drehknopf-Wechsel, ON/OFF) - explizite
  User-Vorgabe ("wenn wir den Drehschalter drehen, gehen die Leuchten aus").
- `baueAnzeigeZustand()`s RISO-Zweig setzt zusätzlich
  `zustand.spannungUnterPe = \`${berechneRisoSpannung()}V\`` (immer ein Wert,
  nie ein Platzhalter, Default `0V`) und überschreibt `zustand.hauptwert` nur,
  wenn `risoMesswert !== null` - mit korrigierter Einheit: `Infinity` →
  `'R:>999MΩ'` (fester Text, kein echter MΩ-Wert), sonst
  `` `R:${risoMesswert.toFixed(2).replace('.', ',')}Ω` `` (Ω, nicht MΩ, siehe
  oben).

Neu in `messgeraet.js`: `zeichneDisplay()` rendert `zustand.spannungUnterPe`
unter dem halb gefüllten PE-Kreis (`x+177, kreisY+23`, Schriftgröße 14
`SPANNUNG_UNTER_PE_SCHRIFT`, zentriert) - mittig zwischen PE-Kreis und
unterer Display-Kante, je etwa 5 Einheiten Luft (sim-3kr, vorher 9 bei
`kreisY+19`). Die Nebenwerte unter dem Hauptwert (Isc/Lim, Uci/t, R+/R-)
haben seit sim-3kr Schriftgröße 16 (`NEBENWERT_SCHRIFT`, vorher 12).

Grenzen des Prototyps (teilweise durch die AFDD-/RCD-Typ-B-Elektronik-
Leckage unten aufgelöst): mit dem heutigen Graph-Modell sind L1/L2/L3/N
vollständig getrennte Teilgraphen ohne Querverbindung - der "Pfad
gefunden"-Zweig in `risoTestKlick()` ist für Schwarz/Blau auf
UNTERSCHIEDLICHEN Funktionen deshalb strukturell nie erreichbar (es gibt
und soll auch keine Kante zwischen L und N geben, das wäre ein echter
Kurzschluss). Für "gibt es hier eine Elektronik-Leckage statt eines echten
Kurzschlusses" wurde deshalb bewusst KEIN Pfad-zwischen-den-Adern-
Mechanismus gebaut, sondern die unabhängige Bauteil-Suche auf beiden Beinen
(siehe unten) - ein generischer "künstlicher Isolationsfehler ZWISCHEN zwei
beliebigen Funktionen"-Mechanismus (z.B. für einen echten Kabelschaden
L-N) existiert weiterhin nicht. Für Schwarz/Blau auf DERSELBEN Funktion
(Durchgangsprüfung, siehe `gleicheFunktion` oben) ist der "Pfad
gefunden"-Zweig dagegen weiterhin der Normalfall, genau wie bei RLOW.

**AFDD-/RCD-Typ-B-Elektronik-Leckage (Schritt 1, User-Vorgabe, 2026-07-27,
über drei Iterationen inkl. zwei Bugfixes zur finalen Form gebracht):**
finale Funktion in `model/pfad.js`, `findeErreichbareKanten(graph,
funktion, startNetz, ausgeschlosseneKanten = new Set())` - BFS, die die
GESAMTE von `startNetz` aus über bestehende Verkabelung erreichbare
Zusammenhangskomponente sammelt (alle berührten Kanten, keine Zielsuche zu
einem bestimmten Knoten). Ignoriert `geschlossen` (Schalterzustand)
komplett, respektiert aber `ausgeschlosseneKanten` (typischerweise
`geloesteKanten` aus `app.js`). Kein Node-seitiges Gegenstück in
`generate_anlage.js` nötig (anders als bei `findePfad()`), da nur die
Browser-Laufzeit das braucht.

**Iteration 1 (ursprüngliche, fehlerhafte Version):** hieß zunächst
`findeStrukturPfad(graph, funktion, startNetz, zielNetz)` - eine Ziel-Suche
ANALOG zu `findePfadZurEinspeisung()`, mit `zielNetz = graph.einspeisung[funktion]`.
**Behobener Bug (User-Repro):** "ich setze zwei Schrauben am Hauptschalter
raus, L1 und L2 - am RCD geht die Spannung auf 0V (funktioniert), aber die
RISO-Messung geht nicht auf 13MΩ, sondern auf `>999MΩ`." Ursache: eine
Zielsuche BIS ZUR EINSPEISUNG schlägt fehl, sobald IRGENDEINE Kante VOR dem
gesuchten Gerät unterbrochen ist - selbst wenn das Gerät selbst mit der
Sonde noch verbunden bleibt (RCD2 an seinem eigenen Ausgang gemessen, der
Hauptschalter aber davor per Schraube physisch getrennt). Elektrotechnisch
falsch: ob ein Gerät mit der Sonde verbunden ist, hängt NICHT davon ab, ob
die Sonde noch bis zur Einspeisung durchgängig ist. Fix: Umbenennung zu
`findeErreichbareKanten()`, keine Zielsuche mehr, sondern die volle
erreichbare Komponente (siehe oben).

**Iteration 2 (Konsequenz aus Fix 1, kein weiterer Bug, aber ein bestätigtes
Verhalten):** da die Suche nicht mehr auf "Weg zur Einspeisung" begrenzt
ist, "sieht" eine Messung auf Gruppe G1 (RCD1, Typ A, selbst keine Leckage)
jetzt auch RCD2 (Typ B, Gruppe G2), solange der Hauptschalter nur per Hebel
aus ist - beide RCDs teilen sich denselben Hauptschalter-Ausgangsknoten
(`N9` für L1). Rückfrage an den User ergab Bestätigung: "auch wenn ich Typ
A bin, aber es gibt Verbindung bei der Versorgung zu Typ B, dann soll RISO
auch Typ B sehen" - elektrotechnisch korrekt (Leckage-Elektronik wirkt auf
jeden noch leitend verbundenen Leiter, unabhängig von Stromkreis-Grenzen -
genau der reale Grund für "Typ-B-RCDs/AFDDs für JEDE Isolationsmessung in
der GESAMTEN Anlage abklemmen"). Kein Codefix nötig, nur Testanpassung
(ein ursprünglicher "Negativ-Test" beruhte auf der falschen Annahme, dass
Stromkreis-Zugehörigkeit isoliert - durch zwei neue Tests ersetzt, siehe
unten).

**Iteration 3 (unabhängiger zweiter Bug, User-Frage brachte es auf den
Punkt): eine per Schraubendreher gelöste Schraube ist KEIN Schalter.**
"wenn jemand eine Schraube rausgedreht hat, ist das wie wenn ein Schalter
umgedreht wurde?" - Antwort: nein, ein offener Schalter lässt den Draht
bestehen (leitet nur gerade nicht), eine gelöste Schraube trennt ihn
wirklich. Da `findeErreichbareKanten()` `geschlossen` bewusst ignoriert
(nötig für Iteration 1s Fix), hätte sie ohne Gegenmaßnahme auch eine ECHT
physisch getrennte Ader ignoriert und ein RCD Typ B/AFDD dahinter weiterhin
fälschlich "gefunden". Fix: `ausgeschlosseneKanten`-Parameter (siehe
Funktionssignatur oben) - `findeBauteileAufPfad()` reicht dafür
`geloesteKanten` durch (dasselbe Set, das schon die Kanten-Kappung selbst
nutzt, siehe "Schrauben lösen" oben, keine zweite Zustandsquelle nötig).

**Iteration 4 (User-Frage, 2026-07-27): der eigene Hebel eines gefundenen
Geräts blieb wirkungslos.** "wenn ich das RCD Typ B Schalter umlege, dann
ist doch die Leitung zu beiden AFDD gekappt - ich hätte 13MΩ erwartet" -
`geschlossen` war bis dahin überall komplett ignoriert (auch für den
Hebel des GEFUNDENEN Geräts selbst), Test bestätigte: RCD2s eigenen Hebel
öffnen änderte am `10MΩ`-Ergebnis nichts. User-Präzisierung: "Das
Verhalten sollte so sein wie bei den Schrauben." Ein naiver Versuch
(`geschlossen` genau wie `ausgeschlosseneKanten` behandeln) ging zu weit -
lieferte an RCD2s eigenem Eingang fälschlich `>999MΩ` statt `13MΩ`, da
RCD2s EIGENE Kante dann selbst nicht mehr erkannt wurde, obwohl die Sonde
sie direkt berührt. **Fix, verfeinert:** `findeErreichbareKanten()`
unterscheidet jetzt `aktuell === startNetz` (Sonde sitzt DIREKT an einer
der beiden Kanten-Endpunkte - immer erkannt, unabhängig von `geschlossen`)
von jeder WEITER ENTFERNTEN Kante (nur erkannt/durchquerbar, wenn
`geschlossen === true` - verhält sich sonst exakt wie eine gelöste
Schraube). Verifiziert: Sonden an RCD2s eigenem Eingang, RCD2s eigener
Hebel offen -> `13MΩ` (RCD2 bleibt sichtbar); dieselbe Messung von der
LS2-Steckdose aus -> `101MΩ` (RCD2 jetzt auch von der Ausgangsseite weg).

**Bekannte, bewusst zurückgestellte Vereinfachung (User-Entscheidung,
2026-07-27):** dass eine geöffnete Kante für alles DAHINTER genauso
komplett verschwindet wie eine physisch gelöste Schraube, ist eine
Vereinfachung - real bleibt die interne Leckage-Elektronik eines RCD Typ
B/AFDD immer im Gerät verdrahtet, unabhängig vom Schaltzustand des eigenen
Hebels (User: "im RCD ist die Elektronik ja noch dran"). Eine genauere
Modellierung müsste zwischen der leitungsseitigen und der lastseitigen
Anbindung der Elektronik im Gerät unterscheiden, statt den Hebelzustand
pauschal wie eine physische Trennung zu behandeln - aktuell so gelassen,
hier als Ansatzpunkt vermerkt, falls das später genauer werden soll.

Neu in `app.js`:
- `alleAfddLs()` - sammelt alle "LS mit AFDD"-Kombigeräte der Anlage
  (`sk.ls.afdd === true`) über alle Hutschienen/Gruppen/Stromkreise hinweg,
  analog zu `alleRcds()`.
- `findeBauteileAufPfad(funktion, ader, bauteilNamen)` - sammelt für jede
  Netz-ID einer Ader (`alleNetzeVonAder()`) alle `findeErreichbareKanten()`
  und filtert deren Bauteilnamen gegen `bauteilNamen`. Deutlich einfacher
  als die ursprüngliche Version (keine Pfad-Umkehrung, kein
  `kanteZwischenNetzen()` nötig, da `findeErreichbareKanten()` direkt die
  Kanten liefert, nicht nur eine Knotenfolge).
- `RISO_AFDD_WIDERSTAND_MOHM = 101`, `RISO_RCD_TYP_B_WIDERSTAND_MOHM = 13` -
  feste Konstanten (siehe KONZEPT.md "Konfigurierbare Parameter"), keine
  Netzplan-/`bauteile.md`-Felder, da generelle physikalische Eigenschaften
  der Gerätetypen, nicht pro-Bauteil einstellbar.
- `berechneRisoElektronikWiderstand(schwarzEffektiv, blauEffektiv)` - Kern
  der neuen Logik. Sammelt zuerst alle RCD-Typ-B/B+-Namen (`alleRcds()`
  gefiltert auf `r.typ === 'B' || r.typ === 'B+'`) und alle AFDD-LS-Namen
  (`alleAfddLs()`) als Kandidatenmenge. Ruft `findeBauteileAufPfad()` für
  Schwarz UND Blau getrennt auf (je in der eigenen Funktion), bildet die
  Schnittmenge der gefundenen Bauteilnamen (`Array.filter` gegen ein Set) -
  nur ein Bauteil, das auf BEIDEN Beinen auftaucht, sitzt tatsächlich mit
  einem Pol auf jedem Bein (die Schnittmenge läuft bewusst über den
  Bauteil**namen**, nicht nur den Typ: zwei getrennte AFDD-Geräte auf zwei
  verschiedenen Beinen zählen NICHT, ein einzelnes mehrpoliges RCD Typ B
  mit Kanten in mehreren Funktionen dagegen automatisch schon). Liegt die
  Schnittmenge leer, liefert die Funktion `null` (normales `>999MΩ` bleibt
  bestehen). **Schritt 2 (Kombination, 2026-07-27, Parallelwiderstand):**
  für jedes Bauteil in der Schnittmenge wird sein eigener Wert bestimmt
  (`RISO_RCD_TYP_B_WIDERSTAND_MOHM` oder `RISO_AFDD_WIDERSTAND_MOHM`, je
  nach Set-Zugehörigkeit), dann gilt `Math.round(1 / Σ(1/Rᵢ)) * 1_000_000` -
  die Leckage-Widerstände mehrerer Geräte liegen elektrisch PARALLEL
  zwischen L und N, ihre Leitwerte addieren sich (Parallelwiderstands-Formel,
  User-Vorgabe als elektrotechnisch realistischer als die zunächst
  umgesetzte Abschlags-Heuristik). Bei genau einem Gerät entspricht das
  exakt dem bisherigen Einzelfall (`1/(1/R) = R`). Bei zwei Geräten:
  1/(1/13 + 1/101) ≈ 11,52MΩ, gerundet **12MΩ**. In testcase_05s Gruppe G2
  liegen bei JEDER unveränderten Messung sogar DREI Geräte gleichzeitig in
  der Schnittmenge (RCD2 + LS2 + LS3, da RCD2s eigener Ausgang (`N60`/`N61`)
  und LS2/LS3s eigene Eingänge strukturell denselben Netz-Knoten teilen):
  1/(1/13 + 1/101 + 1/101) ≈ 10,34MΩ, gerundet **10MΩ**. Die isolierten
  Einzelfälle mussten deshalb künstlich hergestellt werden (siehe Tests
  unten).
- `risoTestKlick()` erweitert: der bisherige `pfad ? berechneWiderstand(...)
  : Infinity`-Einzeiler wurde zu einer dreiteiligen Fallunterscheidung -
  `pfad` gefunden (unverändert, Fehlertabelle-Summe), sonst bei
  UNTERSCHIEDLICHER Funktion (`!gleicheFunktion`, echte Isolationsmessung)
  wird zuerst `berechneRisoElektronikWiderstand()` versucht, erst wenn das
  `null` liefert bleibt es beim `Infinity`-Sentinel; bei GLEICHER Funktion
  (Durchgangsprüfung) bleibt es unverändert direkt bei `Infinity` ohne die
  Elektronik-Prüfung, da eine Leckage zwischen L und N für eine
  Ein-Leiter-Durchgangsprüfung konzeptionell nicht zutrifft.
- `baueAnzeigeZustand()`s RISO-Zweig: die Ω/MΩ-Anzeigeschwelle wurde
  ergänzt - `risoMesswert >= 1_000_000` wird jetzt als
  `` `R:${Math.round(risoMesswert / 1_000_000)}MΩ` `` dargestellt statt als
  sehr große Ω-Zahl (`R:13000000,00Ω` wäre technisch korrekt, aber am
  echten Gerät unrealistisch - reale Fehlertabellen-Werte liegen immer im
  Ω-Bruchteile-Bereich, die neuen Elektronik-Werte immer im MΩ-Bereich, die
  beiden Darstellungen überschneiden sich also nie in der Praxis). OHNE
  Nachkommastellen (**behobener Bug, User-gemeldet**: `R:13,00MΩ` sprengte
  die Display-Breite - die Elektronik-Werte sind ohnehin immer ganze
  MΩ-Zahlen, `Math.round()` statt `toFixed(2)` verliert deshalb keine
  Präzision). Der `Infinity`-Sentinel (`R:>999MΩ`) bleibt unverändert.

Getestet in `test_messgeraet.js` (12 Tests insgesamt zu diesem Feature,
testcase_05, Schritt 1+2 zusammen): RCD2 (Typ B) ALLEIN liefert `R:13MΩ`
(LS2 UND LS3 zuvor per Schraubendreher an ihren eigenen Eingängen
abgeklemmt, sonst wären sie über den geteilten Netz-Knoten immer mit in
der Schnittmenge), Ampel rot (13MΩ liegt unter dem Default-Grenzwert
50MΩ); LS2 (AFDD) ALLEIN liefert `R:101MΩ` (RCD2 zuvor an seiner eigenen,
geteilten Ausgangsschraube abgeklemmt - kappt automatisch sowohl den
LS2- als auch den LS3-Zweig gleichzeitig, siehe "Schrauben lösen" - deckt
den in Schritt 1 noch offen gebliebenen isolierten AFDD-Einzelfall ab);
Kombinationsfall bei unveränderter Verdrahtung (Sonden auf SK2, drei
Geräte RCD2+LS2+LS3) liefert `R:10MΩ`; Gruppe G1 (RCD1 Typ A) sieht
RCD2+LS2+LS3 trotzdem über die geteilte Hauptschalter-Sammelschiene
(`R:10MΩ`, Kombinationswert - ersetzt den ursprünglich falschen
"Negativ-Test" aus Schritt 1); dieselbe Sammelschienen-Messung nach RCD1s
eigener (physisch gelöster) Eingangsschraube fällt korrekt auf `R:>999MΩ`
zurück (echte Isolation); Regressionstest für den Schraubendreher-Bugfix
(Sonden auf SK2, erst `R:10MΩ`, dann LS2s eigene L1-Ausgangsschraube gelöst
- Ergebnis fällt korrekt zurück auf `R:>999MΩ`); Regressionstest für den
ursprünglichen Hauptschalter-Schrauben-Bug (L1+L2-Eingangsschrauben gelöst
statt Hebel, Sonden direkt an RCD2s Ausgang - `R:10MΩ`, Kombinationswert,
bleibt korrekt erhalten, obwohl der Weg zur Einspeisung unterbrochen ist);
zwei Regressionstests für den RCD2-eigener-Hebel-Bugfix (siehe "Iteration
4" unten) - Sonden an RCD2s eigenem Eingang, RCD2s eigener Hebel offen ->
`R:13MΩ` (RCD2 selbst bleibt sichtbar, LS2/LS3 nicht mehr); dieselbe
Messung von der LS2-Steckdose (SK2) aus, RCD2s Hebel offen -> `R:101MΩ`
(RCD2 verschwindet jetzt auch von der Ausgangsseite, nur noch LS2 allein);
ein ausführlicher End-zu-End-Test über RCD1 (Typ A, Gruppe G1) - Sonden an
RCD1s eigenem AUSGANG (wichtig: nicht am Eingang, sonst würde das spätere
Lösen von RCD1s eigener Schraube die Sicht auf RCD2 nicht blockieren, da
dessen Kante unabhängig vom selben Sammelschienen-Knoten ausgeht) zeigen
zunächst `R:10MΩ` (RCD1 selbst leckt nicht, aber seine geschlossene Kante
gibt Sicht auf RCD2+LS2+LS3), Ampel rot; RCD1s eigene Schraube gelöst ->
`R:>999MΩ` (Sammelschiene nicht mehr erreichbar), Ampel grün; Schraube
wieder rein, LS2s eigene Schraube gelöst -> `R:12MΩ` (nur noch RCD2+LS3);
zusätzlich LS3s eigene Schraube gelöst -> `R:13MΩ` (nur noch RCD2 allein);
Grenzwert per ▼ von 50MΩ auf 10MΩ gesenkt, Messwert bleibt `R:13MΩ`, aber
die Ampel kippt von rot auf grün (13MΩ liegt jetzt über dem gesenkten
Grenzwert); testcase_04s RCD1 (4-polig, auf User-Wunsch 2026-07-28 von Typ
A auf Typ B umgestellt, siehe KONZEPT.md "Konfigurierbare Parameter") an
seinem eigenen Eingang zwischen L2 und L3 gemessen -> `R:13MΩ` (isolierter
Einzelfall ohne Kombination, da testcase_04 keine AFDD-Geräte enthält),
Ampel rot - erster Test dieses Features an einem 4-poligen statt nur
2-poligen RCD; ein zweiter, ausführlicherer End-zu-End-Test an demselben
RCD1, diesmal mit Sonden an den Ausgängen von LS1 (L1) und LS3 (L3) - RCD1
wird nur TRANSITIV über zwei unabhängige LS-Zweige gefunden (anders als
testcase_05s RCD2 mit geteilter Ausgangsschraube): Hauptschalter aus ->
`13MΩ`; LS1s EIGENER Hebel offen blockiert den Zweig -> `>999MΩ`
(bestätigt, dass der eigener-Hebel-Fix generisch für JEDES Bauteil mit
Hebel gilt); Hebel wieder zu -> `13MΩ`, Ampel rot; LS3s EIGENE
Eingangsschraube gelöst (nicht die Ausgangsschraube - dort sitzt schon die
Messspitze, ein Schraubendreher-Klick auf eine belegte Schraube ist
wirkungslos) -> `>999MΩ`; Schraube rein, Hauptschalter wieder zu -> 400V;
Hauptschalters EIGENE Ausgangsschraube für L3 gelöst (stromaufwärts von
RCD1, nicht RCD1 selbst) -> 0V, aber RCD1 bleibt trotzdem gefunden
(`13MΩ`), da keine Pfadsuche bis zur Einspeisung nötig ist.

Getestet in `test_messgeraet.js` (17 Tests): Spannung liegt an → 230V
angezeigt, TEST wirkungslos; Schwarz/Blau vertauscht (Rollen-Symmetrie, siehe
`risoPaarTyp()` oben) → dasselbe Ergebnis; Hauptschalter öffnen → 0V, TEST
zeigt `R:>999MΩ`; RCD öffnen bei weiterhin geschlossenem Hauptschalter →
hinter dem RCD trotzdem 0V/messbar (der eingangs erwähnte
Einspeisungs-Pfad-Test); TEST bei erneut anliegender Spannung setzt einen
alten Messwert zurück auf den Platzhalter; 400V zwischen zwei verschiedenen
Phasen (nur mit testcase_04 testbar, da dort L1/L2/L3 getrennt eingespeist
werden); Schwarz/Blau auf derselben Phase verhält sich wie RLOW, aber in Ω
statt MΩ angezeigt (Fehlertabellen-Wert bei geschlossenem Pfad, `>999MΩ` bei
offenem Schalter dazwischen); Grün nicht auf PE und fehlende dritte
Messspitze → TEST bleibt jeweils wirkungslos; eine Messspitzen-Änderung nach
einem TEST-Klick macht den alten Messwert ungültig; N-Sonde auf PE statt N
(siehe `risoEffektiveAder()` oben) → 230V werden trotzdem angezeigt, und die
Erkennung eines offenen Hauptschalters funktioniert genauso wie bei korrekt
platzierter N-Sonde. Dazu vier Ampel-Tests: Rot bei anliegender Spannung,
Grün bei `>999MΩ` unabhängig vom Grenzwert, ein endlicher Messwert kippt von
Rot auf Grün, sobald der Grenzwert unter den (in Ω umgerechneten) Messwert
gesenkt wird, und Reset auf Grau nach einem vollen Drehknopf-Zyklus. Dazu ein
Node-Test in `test_generator.js` für `istSpannungFuehrend()` direkt gegen den
Graphen.

**ZI (Schleifenimpedanz) - prototypisch umgesetzt.** Anders als RLOW/RISO
sitzen die beiden Messspitzen bei ZI auf UNTERSCHIEDLICHEN Funktionen (Schwarz
auf L1/L2/L3, Blau auf N) OHNE vertauschbare Rollen (kein `risoPaarTyp()`-
Äquivalent - Schwarz muss L sein, Blau muss N sein) und ohne gemeinsamen
Teilgraphen - `findePfadZwischenAdern()` greift hier also nicht.

Neu in `app.js`:
- `findePfadZurEinspeisung(funktion, ader)` - wie `findePfadZwischenAdern()`,
  aber von `graph.einspeisung[funktion]` zu einer einzelnen Ader (probiert
  wie üblich alle Netz-IDs inkl. `ader.weitere`). `null`, wenn kein
  Einspeisungs-Netz für die Funktion bekannt ist oder kein Pfad existiert.
  Wird von RISO nicht gebraucht (das nutzt `istSpannungFuehrend()`, das nur
  einen Boolean statt des Pfad-Arrays braucht), aber von ZI, wo aus dem Pfad
  ja noch die Fehlertabelle summiert werden muss.
- `ZI_VORIMPEDANZ` - Basisimpedanz (siehe KONZEPT.md "Konfigurierbare
  Parameter") aus `anlage.vorimpedanz_ohm`, Default 0,14 Ω (sim-liq). Fließt
  auch in Zref ein: `calKlick()` misst in der ΔU-Ansicht an den
  Messspitzen wie `ziTestKlick()` und speichert `ziZref` (nicht in
  `setzeBearbeitungenZurueck()` zurückgesetzt). Werkzeug/Replay:
  `calDruecken()`, `wechsleAnsicht()`; im Fahrplan der Abschnitt "Zref am
  Verteiler" direkt nach dem Wiedereinschalten (`messeZref()` in
  `tools/pruefprotokoll_erstellung.js`).
- Spannungsfall (sim-lgf): `ziTestKlick()` schreibt in der ΔU-Ansicht nach
  `ziDeltaUZ` statt `ziMesswert`; die Anzeige rechnet daraus mit `ziZref`
  und dem Bemessungsstrom ΔU % (`berechneSpannungsfall()` in
  `model/spannungsfall.js`, auf zwei Stellen gerundet), Ampel gegen
  `ziSpannungsfallProzent`. Bewertet wird der angezeigte, gerundete Wert -
  dasselbe liest das Werkzeug ab, Ampel und Protokoll stimmen deshalb auch
  am Grenzwert überein. Im
  Fahrplan misst `messeZi()` mit denselben Messspitzen nach Zi auch ΔU
  (Grenzwert `SPANNUNGSFALL_GRENZWERT_PROZENT` = 3,5 %, eingestellt per
  `stelleEin('spannungsfall', 3.5)`, im Replay über `ZAHL_FELDER`).
  Das Werkzeug stellt Zref in jeder frischen Testumgebung vorab
  unaufgezeichnet her (`bereiteZrefVor()`: CAL, dann Messgerät aus/ein).
  Ergebnis: Erproben "Überprüfung Spannungsfall" i.O., wenn kein
  Außenleiter über dem Grenzwert liegt, sonst n.i.O.
  (`protokollAnkreuzen(punkt, ergebnis)`, entfernt ein Gegenkreuz).
- `ziMesswert` - State-Variable wie `risoMesswert`, startet `null`
  (Platzhalter `Z:---Ω` aus `zustandFuerFunktion()`). Reset an denselben
  beiden Stellen wie `risoMesswert`/`risoAmpel` (Messspitzen-Änderung im
  Schraube-Klick-Handler, `setzeBearbeitungenZurueck()` bei Drehknopf-Wechsel
  und ON/OFF).
- `ziTestKlick()` - an die TEST-Taste gebunden (siehe `testKlick()`-Dispatcher
  unten). Bricht ab, wenn Funktion nicht ZI ist, eine der beiden Messspitzen
  fehlt, Schwarz nicht auf L1/L2/L3 sitzt, oder Blau nicht auf N sitzt (PE
  spielt bei ZI keine Rolle, siehe `messpunkte: {pe: 'leer'}` in
  `messgeraet.js`). Sucht dann **zwei getrennte Pfade** über
  `findePfadZurEinspeisung()` (L-Sonde → L-Einspeisung, N-Sonde →
  N-Einspeisung) - **beide** müssen existieren, bevor TEST überhaupt einen
  Effekt hat (explizite User-Vorgabe: die Verbindung zur Einspeisung wird
  VOR der eigentlichen Messung geprüft, kein `>999Ω`-Sentinel wie bei RISO,
  da ZI ohnehin ein spannungsführendes Netz voraussetzt statt ein
  spannungsfreies - fehlt einer der beiden Pfade, bleibt der Platzhalter
  einfach stehen). Sind beide Pfade da:
  `ziMesswert = berechneWiderstand(graph, pfadL) + berechneWiderstand(graph,
  pfadN) + ZI_VORIMPEDANZ`.
- `testKlick()` - neuer Dispatcher, an `MessgeraetView.render()`s
  Options-Objekt gebunden (ersetzt das bisherige direkte `test:
  risoTestKlick`). Ruft je nach `messgeraetZustand.funktion` `risoTestKlick()`
  oder `ziTestKlick()` - beide Handler prüfen ihre Funktion ohnehin selbst
  noch einmal, der Dispatcher dient nur der Übersicht, nicht der Absicherung.
- `berechneZiSpannung()` - **live**, strukturell identisch zu
  `berechneRisoSpannung()`, aber mit umgekehrtem Zweck: RISO warnt "hier
  liegt noch Spannung an, TEST wirkt nicht", ZI zeigt "der Stromkreis ist
  bereit, TEST wird einen Messwert liefern". Verlangt Schwarz auf L1/L2/L3
  und Blau auf N (kein LN/LL-Unterschied wie bei RISO, ZI misst immer nur
  L-N); liefert `230` nur, wenn `istSpannungFuehrend()` für **beide** Adern
  true ist, sonst `0` (nie `400`, anders als bei RISO).
- `baueAnzeigeZustand()`s ZI-Zweig setzt `zustand.spannungUnterPe =
  \`${berechneZiSpannung()}V\`` (immer ein Wert, nie ein Platzhalter, wie bei
  RISO) - **vor** der `titelZeigtLabel`-Verzweigung, gilt also für beide
  Ansichten (normale Zl-Ansicht UND ΔU-Ansicht) gleichermaßen, da die
  Messpunkte-Kreise darunter in beiden Ansichten identisch bleiben. Nur die
  normale Zl-Ansicht (nicht die ΔU-Ansicht - deren `Z:___Ω`-Zeile bleibt
  vorerst ein reiner Platzhalter) überschreibt zusätzlich `zustand.hauptwert`
  mit `` `Z:${ziMesswert.toFixed(2).replace('.', ',')}Ω` ``, wenn
  `ziMesswert !== null` - und im selben `if`-Block `zustand.nebenwertLinks`
  (unten links über dem Strich, siehe `messgeraet.js`) mit `` `Isc:${((0.9 *
  230) / ziMesswert).toFixed(1).replace('.', ',')}A` ``: $I_{sc} = 0{,}9
  \times 230V / Z$ (Sicherheitsfaktor, siehe KONZEPT.md "Berechnung der
  Messwerte"). Beide hängen an derselben Bedingung, überschreibt also den
  Default-Platzhalter `nebenwertLinks: 'Isc:---A'` aus
  `zustandFuerFunktion()` nur gemeinsam mit `hauptwert`. Im selben `if`-Block
  außerdem die Isc/Lim-Ampel: `const lim = MessgeraetView.berechneLim(
  ziTitelWerte[0], ziTitelWerte[1])` (neu exportierte Funktion, roher
  Zahlenwert statt des formatierten `Lim: X,XA`-Texts aus
  `berechneLimText()` - beide teilen sich jetzt dieselbe Formel, siehe
  `messgeraet.js`), dann `zustand.leuchteLinksAn = isc < lim` /
  `zustand.leuchteRechtsAn = isc >= lim`. Bewusst **live** aus dem
  aktuellen `ziLsTypIndex`/`ziBemessungsstromIndex` berechnet statt als
  eigener TEST-Snapshot (anders als `risoAmpel`, das eine echte
  State-Variable ist) - Isc selbst ändert sich nur durch einen neuen
  TEST-Klick, Lim kann sich aber per ▲/▼ jederzeit live ändern (siehe
  `nebenwertRechts` oben), die Ampel zieht also sofort mit, ohne dass es
  einer eigenen Reset-Logik bedarf. An derselben Stelle
  wird außerdem
  `zustand.indikatorDurchgestrichen = ziSpannung === 0` gesetzt (überschreibt
  den statischen `indikatorDurchgestrichen: true` aus
  `DREHKNOPF_POSITIONEN`): liegt Spannung an, zeigt der Pfeil-Kasten unten
  links (siehe `zeichneKastenIndikator()` in `messgeraet.js`) bewusst KEINEN
  Diagonal-Strich mehr - explizite User-Vorgabe, nur für ZI, RISO bleibt
  unverändert immer durchgestrichen (dort bedeutet anliegende Spannung ja
  gerade "TEST wirkt nicht", nicht "bereit"). **Direkt danach:** `if
  (ziSpannung === 0) ziMesswert = null;` - fällt die Spannung weg (Pfeil-
  Kasten wird wieder durchgestrichen), wird ein zuvor per TEST ermittelter
  Wert sofort ungültig, auch OHNE dass sich die Messspitzen ändern (z.B. weil
  währenddessen ein Schalter geöffnet wurde) - der Platzhalter erscheint
  sofort beim nächsten Render, nicht erst nach der nächsten
  Messspitzen-Änderung. Kommt die Spannung später zurück, bleibt
  `ziMesswert` trotzdem `null`, bis `ziTestKlick()` erneut aufgerufen wird -
  ein alter Messwert taucht nicht automatisch wieder auf. Bewusst als
  Seiteneffekt in `baueAnzeigeZustand()` (nicht in einer eigenen
  Reset-Funktion), da hier bei jedem Render ohnehin schon `ziSpannung` frisch
  berechnet wird.

Getestet in `test_messgeraet.js` (11 Tests, meist mit testcase_01, da
`neueSeite()`s Default-Anlage `beispiel_eg.json` keinen Netzplan/Graph hat):
TEST summiert Vorimpedanz + Fehlertabelle beider Teilpfade und berechnet Isc
daraus (`Z:0,24Ω` = 0,14Ω Vorimpedanz + 0,1Ω Fehlertabelle N6 + 0Ω N-Seite,
`Isc:862,5A` = 0,9×230V/0,24Ω, Isc/Lim-Ampel grün, da 862,5A > 80,0A);
Isc/Lim-Ampel kippt live auf rot, wenn LS-Typ/Bemessungsstrom per ▲/▼ so
verändert werden, dass Lim über den unverändert gebliebenen Isc-Wert steigt
(D-Charakteristik, 125A → Lim 2500,0A); testcase_01 SK1 (Ausgangsschrauben
N13/N14) mit realistischerem Bemessungsstrom (B, 125A statt künstlich hoher
D-Charakteristik) - Messung läuft normal durch (`Z:0,74Ω`, `Isc:279,7A`),
Lim (625,0A) liegt aber darüber → Ampel zeigt trotzdem "durchgefallen";
testcase_02 (SK1,
Ausgangsschrauben N18/N19) summiert MEHRERE Fehlertabellen-Einträge entlang
eines einzigen Teilpfads (`Z:0,94Ω` = 0,5Ω L-Pfad aus drei Einträgen N8/N14/N18
+ 0,3Ω N-Pfad aus N10 + 0,14Ω Vorimpedanz), dasselbe nochmal mit C/63A statt
B/16A (`Isc:220,2A` < `Lim: 630,0A` → wieder "durchgefallen", zeigt dass die
Ampel testcase-unabhängig korrekt gegen die jeweils eingestellte
LS-Charakteristik vergleicht), und mit offenem RCD1 davor →
0V, Pfeil-Kasten durchgestrichen, TEST bleibt wirkungslos; offenes RCD
(testcase_01) unterbricht beide Teilpfade zur Einspeisung → TEST bleibt wirkungslos;
Messspitzen-Änderung setzt den Messwert zurück; Drehknopf-Wechsel setzt den
Messwert zurück; Live-Spannungsanzeige zeigt 230V bei geschlossenen
Teilpfaden (Pfeil-Kasten dabei undurchgestrichen), 0V sobald RCD1 öffnet
(Pfeil-Kasten wieder durchgestrichen); Wegfall der Spannung setzt sowohl Z
als auch Isc zurück auf den Platzhalter, auch ohne Messspitzen-Änderung, und
beide bleiben stehen, bis nach Rückkehr der Spannung erneut TEST gedrückt
wird.

**ZS - prototypisch umgesetzt, iterativ aufgebaut (User-Vorgabe).** Kam in
mehreren Schritten: zuerst nur die Kern-Messung, dann Live-Spannungsanzeige,
Pfeil-Kasten-Umschaltung und zuletzt die Isc/Lim-Ampel - alle vier RISO/ZI-
typischen Bausteine sind inzwischen vollständig nachgezogen (siehe unten).

Anders als ZI (Schwarz+Blau) nutzt ZS **Schwarz+Grün** als aktive Sonden -
Blau muss trotzdem korrekt auf N sitzen, damit TEST reagiert, fließt aber
(wie bei ZI) nicht in die Berechnung ein. Der eigentliche Unterschied: nur
EIN Teilpfad wird verfolgt (L-Sonde → L-Einspeisung), der zweite (PE) wird
komplett übersprungen - eine bewusste, in `zsTestKlick()` explizit
kommentierte Vereinfachung (PE hat "immer Durchgang", 0Ω), analog zur
PE-als-N-Vereinfachung bei RISO (`risoEffektiveAder()`).

Neu in `app.js`:
- `berechneZsSpannung()` - **live**, strukturell wie `berechneZiSpannung()`,
  prüft aber bewusst nur den EINEN Teilpfad, den auch `zsTestKlick()` prüft
  (L-Sonde → L-Einspeisung, PE bewusst ignoriert) - zeigt also exakt an, ob
  ein TEST-Klick gerade einen Messwert liefern würde. Verlangt trotzdem alle
  drei Sonden korrekt platziert (Schwarz auf L1/L2/L3, Grün auf PE, Blau auf
  N), auch wenn nur `istSpannungFuehrend()` für Schwarz ausgewertet wird.
- `zsMesswert` - State-Variable wie `ziMesswert`, startet `null`. Reset an
  denselben Stellen (Messspitzen-Änderung im Schraube-Klick-Handler,
  `setzeBearbeitungenZurueck()`).
- `zsTestKlick()` - an die TEST-Taste gebunden (`testKlick()`-Dispatcher,
  jetzt um den ZS-Zweig erweitert). Bricht ab, wenn Funktion nicht ZS ist,
  eine der drei Messspitzen fehlt, Schwarz nicht auf L1/L2/L3, Grün nicht
  auf PE, oder Blau nicht auf N sitzt. Sucht dann NUR
  `findePfadZurEinspeisung(schwarzAder.funktion, schwarzAder)` (kein
  zweiter Aufruf für Grün/PE, im Gegensatz zu ZIs zwei Aufrufen) - kein Pfad
  → TEST bleibt wirkungslos, Platzhalter bleibt stehen (kein
  `>999Ω`-Sentinel, wie bei ZI). Sonst: `zsMesswert =
  berechneWiderstand(graph, pfadL) + ZI_VORIMPEDANZ` (derselbe
  Konstantenwert wie bei ZI, per expliziter User-Vorgabe wiederverwendet,
  kein eigener `ZS_VORIMPEDANZ`).
- `baueAnzeigeZustand()`s ZS-Zweig berechnet `const zsSpannung =
  berechneZsSpannung()` einmal und setzt daraus `zustand.spannungUnterPe =
  \`${zsSpannung}V\`` (immer ein Wert, nie ein Platzhalter, wie bei ZI/RISO)
  sowie `zustand.indikatorDurchgestrichen = zsSpannung === 0` (Pfeil-Kasten
  unten links, wie bei ZI: undurchgestrichen, solange der L-Pfad bereit
  ist). Beide **außerhalb** der `titelZeigtLabel`-Verzweigung platziert,
  gelten also für Zs UND ZSrcd gleichermaßen. Ebenfalls außerhalb dieser
  Verzweigung: überschreibt `zustand.hauptwert` mit
  `` `Z:${zsMesswert.toFixed(2).replace('.', ',')}Ω` ``, wenn `zsMesswert
  !== null` - anders als ZIs Isc/Ampel-Override, der nur im `else`-Zweig der
  normalen Zl-Ansicht sitzt. Das ist kein Sonderfall, sondern folgt einem
  bereits bestehenden Kommentar an der ZSrcd-Verzweigung ("Zone 2/3 bleiben
  unverändert wie in der normalen Zs-Ansicht - kein Override nötig") -
  anders als ZIs ΔU-Ansicht (die den Hauptmesswert-Bereich komplett durch
  statische Platzhalter-Zeilen ersetzt) lässt ZSrcd den Hauptmesswert-Bereich
  unangetastet. Im selben `if (zsMesswert !== null)`-Block außerdem die
  Isc/Lim-Ampel: `const isc = (0.9 * 230) / zsMesswert`,
  `zustand.nebenwertLinks = \`Isc:${isc...}A\``, `const lim =
  MessgeraetView.berechneLim(zsTitelWerte[0], zsTitelWerte[1])`,
  `zustand.leuchteLinksAn = isc < lim`, `zustand.leuchteRechtsAn = isc >=
  lim` - strukturell identisch zu ZIs Isc/Ampel-Berechnung, nur eben
  außerhalb der `titelZeigtLabel`-Verzweigung (gilt für Zs UND ZSrcd) statt
  nur im `else`-Zweig.
- `testKlick()`-Dispatcher um `else if (funktion === 'ZS') zsTestKlick();`
  ergänzt.

Damit sind ZI und ZS jetzt bis auf einen bewussten Unterschied funktional
deckungsgleich: ZS prüft/berechnet keinen PE-Pfad (siehe "Grenzen" oben in
`zsTestKlick()`s Kommentar) - alle anderen Features (Live-Spannungsanzeige,
Pfeil-Kasten, Isc/Lim-Ampel) sind 1:1 identisch übertragen.

Getestet in `test_messgeraet.js` (14 Tests, meist mit testcase_01): TEST
berechnet nur den L-Pfad + Vorimpedanz und die Isc/Lim-Ampel daraus
(`Z:0,24Ω` = 0,1Ω Fehlertabelle N6 + 0,14Ω Vorimpedanz, `Isc:862,5A` >
`Lim: 80,0A` → grün), PE/N bleiben unberücksichtigt; Isc/Lim-Ampel kippt
live auf rot, wenn LS-Typ/Bemessungsstrom per ▲/▼ so verändert werden, dass
Lim über den unveränderten Isc-Wert steigt (D-Charakteristik, 125A → Lim
2500,0A); testcase_04s drei Stromkreise (SK1/SK2/SK3, je eine eigene Phase
mit eigener Einspeisung) liefern je einen eigenständigen Zahlen-Regressionstest
- SK1/L1: `Z:0,54Ω` (N20+N24), `Isc:383,3A`; SK2/L2: `Z:0,67Ω` (N21+N25),
`Isc:309,0A`; SK3/L3: `Z:0,63Ω` (N22+N26), `Isc:328,6A` - alle drei grün bei
B/16A, plus ein vierter Test auf demselben SK3-Pfad, der nur den
Bemessungsstrom auf 80A stellt (`Lim: 400,0A` > `Isc:328,6A`, Messwert
selbst unverändert) und damit gezielt den Rot-Fall mit einem realistischen
Nachrechnen-Beispiel abdeckt (statt wie beim ersten ZI/ZS-Ampel-Test nur
künstlich per D-Charakteristik). Die PE-Ausgangsschraube von SK2/SK3
(N33/N36) kommt im SVG jeweils zweimal vor (Fallback-Wert der oberen
PE-Reihenklemmen-Eingangsschraube ohne eigenes Zubringerkabel, siehe
"PE-Reihenklemmen-Bugfix" oben) - die Tests schränken deshalb per
`cy="131"` gezielt auf die untere (Ausgangs-)Schraube ein.
Live-Spannungsanzeige zeigt 230V, solange der L-Pfad geschlossen ist,
und fällt auf 0V, sobald das zugehörige RCD öffnet (Pfeil-Kasten dabei
jeweils undurchgestrichen bzw. wieder durchgestrichen); Schwarz nicht auf L,
Grün nicht auf PE, und Blau nicht auf N → TEST jeweils wirkungslos; offenes
RCD unterbricht den L-Pfad → TEST wirkungslos; Messspitzen-Änderung und
Drehknopf-Wechsel setzen den Messwert zurück; die ZSrcd-Ansicht zeigt
denselben Messwert wie die normale Zs-Ansicht.

**FI/RCD - prototypisch umgesetzt, iterativ aufgebaut analog zu ZS.**
Startete mit denselben beiden Bausteinen wie ZS (Live-Spannungsanzeige +
Pfeil-Kasten-Umschaltung, identische Platzierungsvorgabe: Schwarz auf
L1/L2/L3, Grün auf PE, Blau auf N, identischer Ein-Pfad-Check nur für
Schwarz), dann kam die eigentliche Auslösewert-Übernahme dazu - **anders als
ZI/ZS aber keine Widerstandssumme**, sondern eine Bauteil-Zuordnung: das
erste RCD auf dem Pfad zur Einspeisung wird gesucht, dessen `tA`/`iA`/`uB`
werden direkt übernommen.

Voraussetzung dafür: `tA`/`iA`/`uB` mussten zuerst ins `rcd`-Objekt in
`anlage.json` nachgezogen werden (waren vorher nur in `bauteile.md`
vorhanden, `parseBauteile()` parste sie zwar schon in die
Zwischenrepräsentation, aber `generiereAnlage()`s `rcd`-Objekt-Literal ließ
sie beim finalen Zusammenbau weg) - risikoarme, isolierte Ergänzung
(`generate_anlage.js`, drei zusätzliche Felder), alle 4 Testcases neu
generiert/promotet, Diff bestätigt isoliert auf genau diese drei neuen
Felder pro RCD (`anlage.svg` unverändert, da nirgends gerendert).

Neu in `app.js`:
- `berechneFircdSpannung()` - ursprünglich Code-identisch zu
  `berechneZsSpannung()` kopiert (bewusst als eigene Funktion dupliziert
  statt wiederverwendet, da FI/RCD konzeptionell eigenständig
  weiterentwickelt werden dürfte). **Behobener Bug (User-gemeldet,
  testcase_06):** dieser Ein-Pfad-Check (nur Schwarz/L) war für FI/RCD
  falsch übernommen - eine Schraube am N-Eingang eines RCD zu lösen ließ die
  Anzeige fälschlich bei 230V stehen. Fix: an `berechneZiSpannung()`
  angelehnt statt an `berechneZsSpannung()` - prüft jetzt `schwarzLebt &&
  blauLebt` (beide Pfade zur Einspeisung), da ein FI/RCD-Prüfgerät sich
  selbst aus L UND N speist und den Fehlerstrom darüber injiziert (ZS
  dagegen misst die L-PE-Schleife SELBST, die als Vorbedingung nicht schon
  intakt sein darf - dieser Unterschied gilt für FI/RCD nicht).
- `alleRcds()` - sammelt alle `rcd`-Objekte der Anlage über alle
  Hutschienen/Gruppen hinweg ein (frisch bei jedem Aufruf, keine
  Zwischenspeicherung nötig bei dieser Anlagengröße) - für die Zuordnung
  `kante.bauteil` (Name-String im Graphen) → echtes RCD-Objekt (mit
  `tA`/`iA`/`uB`) gebraucht.
- `kanteZwischenNetzen(funktion, netzA, netzB)` - `findePfad()`/
  `findePfadZurEinspeisung()` liefern nur die Knotenfolge (Netz-IDs), nicht
  die dazwischenliegenden Kanten - dieser Helfer sucht die Kante zwischen
  zwei im Pfad benachbarten Netzen (`von`/`nach` in beide Richtungen
  geprüft, da `findePfad()`s BFS die Kantenrichtung ignoriert).
- `findeErstesRcdAufPfad(funktion, ader)` - ruft
  `findePfadZurEinspeisung()` auf (liefert `[Einspeisungsnetz, ...,
  Adernnetz]`), dreht das Ergebnis um (`[Adernnetz, ..., Einspeisungsnetz]`
  - "von der Sonde aus gesehen", User-Vorgabe: das nächstgelegene RCD zur
  Sonde zählt, nicht das erste ab der Einspeisung), geht dann Kante für
  Kante durch `kanteZwischenNetzen()` und gibt beim ersten Treffer in
  `alleRcds()` (Abgleich über `kante.bauteil === rcd.name`) dieses RCD
  zurück, sonst `null`.
- `fircdMesswert` - State-Variable (`null | {iA, tA, uB}`), startet `null`.
  Reset an denselben Stellen wie `zsMesswert` (Messspitzen-Änderung im
  Schraube-Klick-Handler, `setzeBearbeitungenZurueck()`).
- `fircdAmpel` - State-Variable (`null | 'rot' | 'gruen'`), analog zu
  `risoAmpel` (eine echte State-Variable, nicht live wie ZIs/ZSs Isc/Lim-
  Ampel, da das Suchergebnis selbst ein TEST-Snapshot ist). Reset an
  denselben Stellen wie `fircdMesswert`.
- `fircdTestKlick()` - an die TEST-Taste gebunden
  (`testKlick()`-Dispatcher um `else if (funktion === 'FI/RCD')` erweitert).
  Bricht ab, wenn Funktion nicht FI/RCD ist, eine der drei Messspitzen
  fehlt/falsch platziert ist (dieselbe Prüfung wie `zsTestKlick()`), oder
  `berechneFircdSpannung() === 0` ist (Pfeil-Kasten durchgestrichen - TEST
  bleibt dann **komplett wirkungslos**, keine Ampel-Änderung, explizite
  User-Vorgabe, um diesen Fall vom "kein RCD gefunden"-Fall unten zu
  unterscheiden). Sonst: `findeErstesRcdAufPfad()` - RCD gefunden →
  `fircdMesswert = {iA, tA, uB}`, `fircdAmpel = 'gruen'`; kein RCD gefunden
  → `fircdMesswert = null` (alle Felder bleiben/werden Platzhalter),
  `fircdAmpel = 'rot'` (eigener Fehlerfall: "keine RCD-Absicherung auf
  diesem Pfad gefunden"). Im gefunden-Fall zusätzlich `schalterHandles.get(
  rcd.name)?.setGeschlossen(false)` - öffnet den Hebel des gefundenen RCD
  automatisch, siehe "Programmatisches Umschalten" oben.
- `baueAnzeigeZustand()`s FI/RCD-Zweig setzt `zustand.spannungUnterPe`/
  `zustand.indikatorDurchgestrichen` wie bei ZS, dazu
  `zustand.leuchteLinksAn = fircdAmpel === 'rot'` /
  `zustand.leuchteRechtsAn = fircdAmpel === 'gruen'`, und überschreibt bei
  `fircdMesswert !== null` `zustand.hauptwert` (`` `I:${iA}mA` ``, Mitte),
  `zustand.nebenwertLinks` (`` `Uci:${uB}V` ``, unten links) und
  `zustand.nebenwertRechts` (`` `t:${tA}ms` ``, unten rechts) - je eine
  Nachkommastelle, Komma-Format wie überall sonst.

Getestet in `test_messgeraet.js` (8 Tests, testcase_01 sofern nicht anders
genannt): Live-Spannungsanzeige zeigt 230V bei geschlossenem L-Pfad
(Pfeil-Kasten undurchgestrichen), 0V sobald das zugehörige RCD öffnet
(Pfeil-Kasten wieder durchgestrichen); TEST direkt hinter RCD1 (N6/N8)
übernimmt dessen `iA`/`uB`/`tA` (`I:18,0mA`, `Uci:1,0V`, `t:22,0ms`), Ampel
grün; derselbe erfolgreiche TEST öffnet zusätzlich automatisch den Hebel von
RCD1 (Transform vor TEST `null`, danach `rotate(180, 20, 340)`) - die
Spannung fällt dadurch live auf 0V, Messwerte und grüne Ampel bleiben aber
stehen; **testcase_03** (RCD1 speist SK1+SK2 gemeinsam): Schwarz auf
Reihenklemme_L_SK1, Blau auf Reihenklemme_N_SK2 (bewusst ein ANDERER
Stromkreis als Schwarz, aber weiterhin hinter RCD1), Grün auf
Reihenklemme_PE_SK1 - Pfeil-Kasten undurchgestrichen, TEST liefert
`I:16,0mA`/`t:20,0ms` (RCD1s Werte) und öffnet dessen Hebel; belegt, dass die
Rollenprüfung (Blau auf N, Grün auf PE) nur die Ader-FUNKTION prüft, nicht
Zugehörigkeit zum selben Stromkreis wie Schwarz - die RCD-Suche selbst folgt
ohnehin nur dem Schwarz-Pfad zur Einspeisung; **testcase_03, RCD3** (zweite
Gruppe der zweiten Hutschiene, rechts von RCD2 gezeichnet, speist SK5+SK6):
Schwarz auf der letzten grauen Reihenklemme (Reihenklemme_L_SK6, N44), Blau
auf der letzten blauen Reihenklemme (Reihenklemme_N_SK6, N45), Grün auf der
anlagenweiten PE-Klemme (N3, nicht einer Reihenklemme_PE_SKx - ein anderer
Bauteiltyp mit derselben Funktion) - Pfeil-Kasten wechselt von
durchgestrichen zu undurchgestrichen, sobald alle drei Sonden sitzen; TEST
liefert `I:20,0mA`/`Uci:0,8V` (RCD3s Werte statt RCD1s), Ampel grün, Hebel
von RCD3 öffnet sich (`rotate(180, 164, 590)` - andere Box-Koordinaten als
RCD1, da weiter rechts im Schaltkasten gezeichnet), Spannung fällt auf 0V,
Pfeil-Kasten dadurch wieder durchgestrichen; **testcase_04** (einziges RCD,
4-polig, speist L1/L2/L3 gemeinsam): Schwarz auf der zweiten grauen
Reihenklemme (Reihenklemme_L_SK2, hier also L2 statt L1 - testcase_04s drei
Stromkreise hängen je an einer eigenen Phase), Blau auf der zweiten blauen
Reihenklemme (Reihenklemme_N_SK2), Grün wieder auf der anlagenweiten
PE-Klemme - 230V erscheint sofort, Pfeil-Kasten undurchgestrichen, TEST
liefert `I:16,0mA`/`Uci:0,9V`/`t:20,0ms` (RCD1s Werte), Ampel grün, Hebel von
RCD1 öffnet sich, Spannung fällt auf 0V, Pfeil-Kasten wieder durchgestrichen;
TEST vor RCD1 (N4/N5, nur noch der Leistungsschalter auf dem Pfad) lässt
alle drei Felder auf dem Platzhalter, Ampel rot, und eine anschließende
Messspitzen-Änderung setzt die Ampel zurück auf grau; bei durchgestrichenem
Pfeil-Kasten (RCD1 offen) bleibt TEST komplett wirkungslos, Ampel bleibt
grau statt auf Rot zu springen.

**Regressionstest für den `berechneFircdSpannung()`-Bugfix oben (User-
Vorgabe, testcase_06):** ein neuer Test in `test_messgeraet.js` ("FI/RCD:
testcase_06 - Steckdose SK2, alle vier RCD2-Schrauben unterbrechen/stellen
die Live-Spannungsanzeige über den Schraubendreher wieder her") sitzt direkt
hinter dem bereits bestehenden testcase_06/SK2-Test (Sonden Schwarz/Blau auf
der Steckdose SK2, Grün auf der PE-Klemme) und geht über ALLE VIER Schrauben
von RCD2 (Eingang L, Eingang N, Ausgang L, Ausgang N, gefunden über
`circle[data-bauteil="RCD2"]`) nacheinander: Schraubendreher aufnehmen,
Schraube lösen (`0V`, Pfeil-Kasten durchgestrichen), Schraubendreher erneut
aufnehmen, wiedereindrehen (`230V`, Pfeil-Kasten wieder undurchgestrichen) -
bevor die nächste Schraube drankommt. Bewusst NICHT mit Sonden auf RCD2s
EIGENEM Eingang getestet (das ursprünglich vom User geschilderte Szenario) -
dort hat keine der vier RCD2-Schrauben einen Effekt, da der Eingangsknoten
immer über die Kante des VORGESCHALTETEN Bauteils erreichbar bleibt (siehe
"Schrauben lösen"), bestätigt per throwaway-Playwright-Skript, aber nicht
als permanenter Test übernommen, da es keinen Bug zeigt, nur das erwartete
Design. Die Sonden sitzen hier stattdessen STROMABWÄRTS an der Steckdose
SK2 - dort unterbricht jede der vier Schrauben den Pfad tatsächlich, da
Eingang und Ausgang je Pol dieselbe Kante kappen (zusammen decken die vier
Schrauben also RCD2s beide Kanten ab, L1 UND N).

**V~ - umgesetzt, reine Spannungsmessung ohne TEST-Taste und ohne
Platzierungsvorgabe.**

- `berechneRisoSpannung()` wurde zur generischen Hilfsfunktion
  `berechneSpannungZwischenAdern(aderARoh, aderBRoh)` erweitert (nimmt jetzt
  zwei beliebige Adern statt fest Schwarz/Blau zu lesen). Interne Logik
  unverändert: `risoPaarTyp(aderA, aderB)` klassifiziert das Paar (`'LN'`,
  `'LL'` oder `null`, wenn keine der beiden Adern auf L1/L2/L3 liegt),
  `risoEffektiveAder()` ersetzt eine PE-Ader durch N (siehe RISO oben), dann
  `istSpannungFuehrend()` für beide Adern - nur wenn beide `true` sind, ist
  das Ergebnis `230` (LN) bzw. `400` (LL), sonst `0`. `berechneRisoSpannung()`
  ist jetzt ein Einzeiler: `return
  berechneSpannungZwischenAdern(messspitzenAderNachFarbe('schwarz'),
  messspitzenAderNachFarbe('blau'));` - RISOs Verhalten bleibt dadurch
  unverändert (bestehende RISO-Tests laufen unverändert weiter).
- `baueAnzeigeZustand()`s V~-Zweig liest alle drei Sondenfarben und ruft
  `berechneSpannungZwischenAdern()` dreimal auf, ohne jede Rollenprüfung
  (anders als RISO/ZI/ZS/FI-RCD wird nicht verlangt, dass eine bestimmte
  Farbe auf einer bestimmten Funktion sitzt):
  `zustand.hauptwertZeilen = [{label:'Uln', wert:...}, {label:'Ulpe',
  wert:...}, {label:'Unpe', wert:...}]` - dieselbe `{label, wert}`-Form, die
  `view/messgeraet.js` bereits für den Drei-Zeilen-Hauptwertbereich
  unterstützt (siehe oben, "bisher nur für V~ gedacht"). Es gibt **keinen
  V~-Zweig im `testKlick()`-Dispatcher** - ein TEST-Klick bei V~ läuft
  dadurch komplett ins Leere, exakte User-Vorgabe ("Die TEST Taste wird
  nicht gebraucht!").
- Kein Reset-Zustand nötig (anders als bei RISO/ZI/ZS/FI-RCD): V~ hat keine
  eigene Messwert-Variable, `hauptwertZeilen` wird bei jedem Render frisch
  aus den aktuellen Messspitzen berechnet.

Getestet in `test_messgeraet.js` (10 Tests): alle drei Werte 0V ohne
Messspitzen (testcase_01); Schwarz auf L1, Blau auf N, Grün auf PE liefert
Uln=230V, Ulpe=230V, Unpe=0V - Unpe bleibt 0V, weil `risoPaarTyp()` für ein
reines N/PE-Paar `null` liefert (siehe KONZEPT.md, Abschnitt "V~"); zwei
verschiedene Außenleiter (testcase_04, L1/L2) liefern 400V; ein TEST-Klick
nach dem Platzieren der Sonden verändert das Display nicht. Zusätzlich drei
Tests auf testcase_04s drei grau eingefärbten Reihenklemme_L_SK1/SK2/SK3
(`FARBEN.reihenklemme_l` in `schaltkasten.js` ist unabhängig von der Phase
immer grau, N24/N25/N26 sind die Schrauben): nur eine Sonde gesetzt → alle
drei Paare 0V; zwei Sonden auf SK1/SK2 (L1/L2) → Uln=400V, Ulpe/Unpe bleiben
0V; alle drei Sonden auf SK1/SK2/SK3 (L1/L2/L3) → alle drei Paare zwischen
unterschiedlichen Außenleitern, also überall 400V.

Drei weitere Tests kombinieren dieselbe graue SK1-Klemme (N24, L1) mit den
blauen Reihenklemme_N_SK1/SK3 (N28/N35, `FARBEN.reihenklemme_n`) zu
L-N-Paaren und zeigen, dass Uln/Ulpe/Unpe rein von der PLATZIERTEN FARBE
abhängen, nicht vom "eigentlichen" Netz dahinter: Schwarz auf N24, Blau auf
N28 → Uln=230V (sonst 0V); Grün auf N24, Schwarz auf N28 → Ulpe=230V (sonst
0V); Blau auf N24, Grün auf N35 → Unpe=230V (sonst 0V). Die beiden letzten
Fälle brauchen mehrfaches Klicken derselben Schraube, um eine Farbe zu
erreichen, die nicht die Standard-Klickreihenfolge (1./2./3. Klick = Schwarz/
Blau/Grün) ergibt - `naechsteMessspitzenFarbe()` zyklisiert dabei die Farbe
der geklickten Schraube weiter und überspringt bereits anderswo belegte
Farben (z.B. 2 Klicks auf einer Schraube mit bereits vergebenem Blau
anderswo: Schwarz → Grün, Blau wird übersprungen).

**Phasenfolge-Anzeige (Status: umgesetzt, 2026-07-22, User-Vorgabe) - Teil
von V~, kein eigener Drehknopf-Punkt/Menüpunkt (explizit vom User verneint:
"Nein, es wird in das bestehende V~ hineinintegriert").**

- Neue Funktion `berechnePhasenfolge()` in `controller/app.js`, direkt neben
  `berechneSpannungZwischenAdern()`. Liest Schwarz/Blau/Grün über
  `messspitzenAderNachFarbe()` (bereits vorhanden), prüft: alle drei auf
  `PHASENFOLGE_PHASEN = ['L1','L2','L3']`, alle drei Funktionen paarweise
  verschieden (`new Set(...).size !== 3`), und alle drei `istSpannungFuehrend()`
  - sonst `null` (keine Anzeige). Sonst: `(index(blau) - index(schwarz) + 3)
  % 3 === 1` (0-indexiert L1=0/L2=1/L3=2) → `'1.2.3.'`, sonst `'3.2.1.'`.
  Grün wird nicht explizit im Ergebnis gebraucht (durch die beiden anderen
  bei drei verschiedenen Phasen bereits eindeutig bestimmt), fließt aber in
  die Sichtbarkeits-/Spannungsprüfung mit ein.
- `baueAnzeigeZustand()`s V~-Zweig setzt zusätzlich `zustand.phasenfolge =
  berechnePhasenfolge()` - kein eigener State/Reset nötig (wie bei
  `hauptwertZeilen` live bei jedem Render neu berechnet).
- `view/messgeraet.js` `zeichneDisplay()`: neuer `if (zustand.phasenfolge)`-
  Block direkt nach der `hauptwertZeilen.forEach()`-Schleife (innerhalb
  desselben `if (zustand.hauptwertZeilen)`-Zweigs) - zeichnet den Text
  rechtsbündig (`x + breite - 8`, `text-anchor: end`) bei `y: linieObenY +
  16`, direkt unter dem oberen grauen Trennstrich (`linieObenY`), unabhängig
  von der Uln/Ulpe/Unpe-Zeilenposition (kein Platzkonflikt, da die
  Zeilenwerte mittig statt rechtsbündig stehen).
- Keine Änderung an `generate_anlage.js`/`anlage.json`/`graph.json`/
  Schaltkasten nötig - reine Messgerät-Logik über bereits vorhandene
  Bausteine. `run_tests.js`s SVG-Snapshot-Vergleich (rendert nur den
  Schaltkasten, nicht das Messgerät) blieb deshalb unverändert.

Getestet in `test_messgeraet.js` (10 Tests). Sechs generische Tests (mit
testcase_04, direkt am Schaltkasten): zwei zyklische Rotationen liefern
"1.2.3." (Schwarz=L1/Blau=L2/Grün=L3 UND Schwarz=L2/Blau=L3/Grün=L1); die
umgekehrte Zuordnung (Schwarz=L1/Blau=L3/Grün=L2) liefert "3.2.1."; zwei
Sonden auf derselben Phase (L1) zeigen keine Anzeige; Grün auf N statt einer
Phase zeigt keine Anzeige; und die Anzeige verschwindet, sobald der
Hauptschalter geöffnet wird (keine Spannung mehr). Zusätzlich vier
`testcase_05`-Tests (User-Vorgabe, direkt im Anschluss an die
Grundimplementierung), alle über die Kontakte der Drehstromsteckdose selbst
gemessen (Kontakt-Reihenfolge 0=PE/1=L1/2=L2/3=L3/4=N, siehe
`zeichneDrehstromsteckdose()` in `view/steckdosen.js`): die restlichen
zwei der drei zyklischen Rotationen (Grün=L1/Schwarz=L2/Blau=L3 und
Blau=L1/Grün=L2/Schwarz=L3, beide "1.2.3." mit 400V auf allen drei Paaren);
eine der drei umgekehrten Zuordnungen (Grün=L1/Blau=L2/Schwarz=L3 →
"3.2.1.", ebenfalls 400V überall); und Hauptschalter offen an der
Drehstromsteckdose (alle drei Paare fallen auf 0V, keine Phasenfolge-Anzeige
mehr - `istSpannungFuehrend()` liefert für alle drei Phasen `false`).

### ablauf.js
- Steuert die Reihenfolge der Phasen
- Phase 1 → 2 → 3 → 4 → 5
- Innerhalb Phase 4: Normreihenfolge RPE → RISO → Zi/Zs → RCD
- Generiert automatisch Vor-ISO-Checkliste aus JSON
  (N abklemmen, RCD Typ B abklemmen, AFDD abklemmen)

### validator.js
- Prüft Eingaben gegen Grenzwerte und Normen
- Erkennt bekannte Fehlerquellen #1-#14
- Gibt gezielte Fehlermeldungen aus (nicht warnen, sondern meckern wenn falsch)

```javascript
// Beispiel Fehlerquellen
validator.prufeIsoVorbereitung(anlage, abgehakt);
// → Fehler: "N an HES nicht abgeklemmt!" (Fehlerquelle #9)

validator.prufeZiZsSpalte(stromkreis, eingetrageneMessung);
// → Fehler: "Hinter RCD → Zi messen, nicht Zs!" (Fehlerquelle #14)
```

### stufen.js
- Steuert welche Hilfestellung angezeigt wird
- Stufe 0: alle Hinweise, simulierte Messwerte
- Stufe 1: alle Hinweise, echte Messwerte
- Stufe 2: alle Hinweise, Protokoll auf Papier
- Stufe 3: nur Timer + Sprachansagen

---

## PWA

### manifest.json
```json
{
  "name": "TREI Prüfungs-Simulator",
  "short_name": "Prüfsim",
  "start_url": "/index.html",
  "display": "standalone",
  "background_color": "#ffffff",
  "theme_color": "#333333",
  "icons": [
    { "src": "icon-192.png", "sizes": "192x192", "type": "image/png" },
    { "src": "icon-512.png", "sizes": "512x512", "type": "image/png" }
  ]
}
```

### service-worker.js
- Cacht alle App-Dateien beim ersten Laden
- Funktioniert danach vollständig offline
- Wichtig: kein WLAN im Keller

---

## Entwicklungsreihenfolge (iterativ)

1. **Schritt 1** – Model + View + Controller minimal (Schaltkasten rendern, Schraube klicken)
2. **Testcase 01** – run_tests.js prüft ob SVG korrekt gerendert wird
3. **Checklisten** – Prüfphasen durchklicken
4. **Validator** – Fehlerquellen #1-#14 einbauen
5. **Protokoll** – Formular mit Bewertung
6. **Stufen** – Hilfestellung reduzieren
7. **PWA** – Offline, installierbar
8. **Timer + Sprache** – Stufe 3

---

## Technologie

- **Vanilla JavaScript** – kein Framework, keine Build-Tools
- **SVG** – Schaltkasten-Visualisierung
- **HTML/CSS** – UI
- **localStorage** – Fortschritt und Protokoll speichern
- **Web Speech API** – Sprachansagen in Stufe 3
- **Service Worker** – Offline-Fähigkeit

---

## Entwickler-Skills

Wiederverwendbare Node-Skripte unter `tools/`, die das throwaway-
Playwright-Verifikationsmuster (Sonden setzen, Drehknopf drehen, TEST
drücken, Wert auslesen - vor jedem permanenten Test manuell gebaut, siehe
`tests/visuell/test_messgeraet.js`s Kopfkommentar) für wiederkehrende
Entwickler-Fragen formalisieren, statt sie jedes Mal neu zu schreiben
(siehe project_skills_pruefprozess-Memory für den ursprünglichen Plan:
Entwickler-Skills hier in ARCHITEKTUR.md, Bediener-Skills in einem
separaten Prozess-Dokument, danach ein automatisierter Prüfprozess -
Reihenfolge nach RISO/RCD-Typ-B abgestimmt).

**Wichtige Klarstellung (User-Rückfrage, 2026-07-28): "Entwickler-Skill" in
diesem Sinne ist NICHT automatisch ein echter Claude Code Skill.** Das
Wort wurde in der ursprünglichen Planung als Projekt-eigener Begriff für
"wiederverwendbares Node-Skript unter `tools/`, hier dokumentiert"
geprägt - ein tatsächlicher Claude-Code-Skill (`.claude/skills/<name>/
SKILL.md`, gibt der KI Anweisungen, wann/wie etwas zu tun ist) ist ein
separates, zusätzliches Konstrukt. Es gibt jetzt EINEN echten Skill dafür:
`.claude/skills/entwickler-werkzeuge/SKILL.md` - ein dünner Index/Verweis
auf diesen Abschnitt hier (keine Doku-Kopie, um Auseinanderdriften zu
vermeiden), damit die KI in einer neuen Session automatisch erinnert wird,
dass diese Werkzeuge existieren, statt sich zufällig an dieses Dokument
erinnern zu müssen. Bei jedem neuen Werkzeug unter `tools/`: ausführliche
Doku HIER ergänzen, den Index-Skill nur um einen kurzen Verweis erweitern.

### `tools/pfad_zur_einspeisung.js` (2026-07-28)

**Ergänzung (2026-10-26): `--alle`.** `node tools/pfad_zur_einspeisung.js <testcase> --alle` prüft mit
einem Browserstart die Pfade Endstelle -> Einspeisung aller Stromkreise und Phasen (L1/L2/L3 je nach
Stromkreis, plus N) gegen den gerenderten Schaltkasten und gibt jede Abweichung einzeln aus
(Exit-Code 1). Als Funktion `pruefeVerdrahtung(testcase)` auch `require()`-bar (Hauptprogramm läuft
nur bei direktem Aufruf), genutzt von `tools/demo_erstellung.js` und `test_demo_erstellung.js`.

**Zweck:** gibt für eine beliebige Schraube im Schaltkasten den
Verdrahtungspfad zurück zur Einspeisung aus - ersetzt das manuelle
Nachschlagen von Netz-IDs in `anlage.json`/`graph.json`, das diese ganze
Session über nötig war, bevor ein throwaway-Skript für einen neuen
Testcase gebaut werden konnte.

**Aufruf:** `node tools/pfad_zur_einspeisung.js <testcase> <bauteil> <netz>`
(z.B. `node tools/pfad_zur_einspeisung.js testcase_04 LS3 N26`). `bauteil`
dient nur der Validierung/DOM-Suche, die Pfadberechnung selbst braucht nur
`netz` (die Funktion wird automatisch ermittelt, indem alle vier
Funktions-Teilgraphen nach dem Netz durchsucht werden - Netz-IDs sind
projektweit eindeutig, nie pro Funktion wiederverwendet).

**Ausgabe:** eine Tabelle mit vier Spalten - Eingang, Ausgang, Bauteil,
Verzweigung (User-Vorgabe, 2026-07-28, ersetzt eine frühere Version mit
einer einzelnen "Verdrahtung/Verbindung"-Spalte mit Pfeil). Eingang/Ausgang
sind IMMER die tatsächlichen i-/o-Pin-Netze der jeweiligen Kante selbst
(`kante.von` = Eingang, `kante.nach` = Ausgang, siehe `kantenFuerFunktion()`
in `generate_anlage.js`) - NICHT die Gehrichtung des Pfads (der zwar immer
vom Ausgang zum Eingang jedes Bauteils läuft, Richtung Einspeisung, aber
die Spaltenbedeutung bleibt dieselbe wie überall sonst im Projekt, z.B.
"RCD2 Eingang"/"RCD2 Ausgang"). Daraus ergibt sich eine Kettenstruktur: der
Eingang einer Zeile ist immer derselbe Wert wie der Ausgang der Zeile
darunter (beide teilen sich denselben Netz-Knoten). Verzweigung zeigt Namen
anderer Bauteile, die an demselben Knoten hängen, aber nicht Teil des
Pfads sind - z.B. `RCD2` an `N9`, wenn testcase_05s Gruppe G1 über die
geteilte Hauptschalter-Sammelschiene läuft. Ein Bauteil mit MEHR ALS EINER
Kante im selben Funktions-Teilgraphen (geteilte Schraube, z.B. RCD2 mit
`weitere` zu LS2 UND LS3) wird durchnummeriert (`RCD2 (1)`, `RCD2 (2)`) -
sonst wäre bei gleichzeitigem Auftreten als Bauteil UND als Verzweigung
nicht klar, ob dieselbe oder eine andere Kante gemeint ist
(User-Beobachtung). Für die Browser-Seite (`ermittleDomKanten()`)
entscheidet die y-Position der beiden Schrauben-Kreise, welcher Eingang
bzw. Ausgang ist (Eingang wird immer OBEN gezeichnet, Ausgang unten, siehe
`view/schaltkasten.js` `geraet()`) - nicht die zufällige DOM-Abfrage-
Reihenfolge, damit beide Seiten exakt dieselbe Spaltenbedeutung tragen.

**Kern-Idee (User-Vorschlag): der Aufruf ist gleichzeitig ein
Konsistenz-Test.** Die Tabelle wird ZWEIMAL unabhängig berechnet - einmal
direkt aus dem eingecheckten `graph.json` (reine Verdrahtungsdaten, kein
Browser nötig), einmal aus den tatsächlich gerenderten Schrauben-Kreisen
im Schaltkasten (`chromium.launch()` headless, siehe
project_skills_pruefprozess-Memory: "erst headless, headful später als
Option") - dort werden die Kanten UNABHÄNGIG aus
`data-bauteil`/`data-farbe`/`data-netz`/`data-netz-weitere`-Attributen
rekonstruiert (siehe `view/schaltkasten.js` `schraube()`), NICHT aus
`graph.json` gelesen. Zwei Kreise mit demselben Bauteilnamen UND derselben
x-Position (= derselbe Pol, Eingang oben, Ausgang unten) bilden ein
Eingangs-/Ausgangspaar; bis sim-frs wurde über die Farbe gepaart, das
scheitert an absichtlich falsch farbigen Adern (Fehlverdrahtung). Der Leiter
der Kante kommt aus dem Netz des Eingangs (Teilgraph in `graph.json`, nur zur
Einordnung), sonst aus der Farbe. Das Kreuzprodukt
ihrer Netz-Mengen (inkl. `weitere`) ergibt die Kante(n), analog zu
`kantenFuerFunktion()` in `generate_anlage.js`, nur datenquellen-
unabhängig nachgebaut. Stimmen beide Tabellen überein, wird nur EINE
ausgegeben (Exit-Code 0); weichen sie ab, werden BEIDE mit klar markierter
Abweichung ausgegeben und das Skript bricht mit Exit-Code 1 ab (User:
"Skill soll sofort das Problem hervorheben, wo die Unterschiede sind. Und
dann abbrechen.").

**Bugfix beim Bauen selbst gefunden (bevor der Skill als fertig galt):**
die erste Version von `ermittleDomKanten()` gruppierte Kreise zwar korrekt
nach `(bauteil, farbe)` für die Kanten-Rekonstruktion selbst, aber
`nummeriereKanten()` bekam anschließend ALLE vier Funktions-Teilgraphen
gemischt übergeben statt nur die gerade abgefragte - ein 4-poliges Bauteil
wie RCD1 (eigene Kante pro Pol) wurde dadurch fälschlich als "Bauteil mit
mehreren Kanten" gezählt (`RCD1 (3)` statt `RCD1`), was eine falsche
ABWEICHUNG-Meldung auslöste, obwohl Graph und Browser inhaltlich
übereinstimmten. Fix: jede DOM-Kante trägt jetzt zusätzlich ihre Funktion
(aus der Farbe abgeleitet, `FARBE_ZU_FUNKTION`, invertiertes
`KABELFARBEN` aus `generate_anlage.js`) und wird vor dem Vergleich auf die
angefragte Funktion gefiltert - **Lektion:** der Skill fing genau die Art
Bug ab, die er verhindern soll, nur eine Ebene höher (im Skill selbst,
nicht in der App) - ein guter Beleg für den Wert der Gegenprobe.

Verifiziert an drei Fällen: testcase_04 LS3 (lineare Kette, keine
Verzweigung), testcase_05 LS1 (Verzweigung an der geteilten
Hauptschalter-Sammelschiene N9, `RCD2 (1), RCD2 (2)`), testcase_05 LS3
(Pfad über RCD2s `weitere`-Zweig selbst, `RCD1, RCD2 (1)` als
Verzweigung an N9).

**Zweite Aufrufform für Endstellen (User-Vorgabe, direkt im Anschluss,
2026-07-28): `node tools/pfad_zur_einspeisung.js <testcase> --endstelle <SK> <funktion>`**
(z.B. `node tools/pfad_zur_einspeisung.js testcase_05 --endstelle SK1 L1`
für die Drehstromsteckdose an SK1). Eine Endstelle (Drehstromsteckdose,
Anschlussdose/Lichtauslass, Schuko-Steckdose, 5-polige Anschlussdose - alle
in `view/steckdosen.js`) hat KEINE eigene Schraube im Schaltkasten und
trägt im DOM auch keine `data-bauteil`/`data-netz`-Attribute (siehe
`view/steckdosen.js` `klickbar()` - nur ein Klick-Handler, keine
Kennzeichnungs-Attribute wie bei einer Schaltkasten-Schraube) - eine Sonde
dort lässt sich also nicht wie im Normalfall identifizieren. Die Netz-ID
wird stattdessen direkt aus `anlage.json`s `stromkreis.leitung.adern`
aufgelöst (`ermittleEndstelleNetz()`, spiegelt `findeStromkreis()`/
`findeAder()` aus `view/steckdosen.js` 1:1 - derselbe Weg, den
`SteckdosenView.render()` selbst nutzt, keine zweite Datenquelle). Die
Tabelle bekommt eine zusätzliche erste Zeile (Eingang = die aufgelöste
Netz-ID, Ausgang = `(Kontakt)` - nichts liegt weiter stromabwärts als die
Endstelle selbst, passt zur Ketten-Eigenschaft der übrigen Zeilen -,
Bauteil = `<endstelle> <SK-Bezeichnung>`, z.B. `Drehstromsteckdose SK1`),
die für BEIDE Tabellen (Graph und Browser) identisch angehängt wird, bevor
verglichen wird - beeinflusst die Abweichungserkennung deshalb nicht.
Verifiziert an allen drei Endstellen-Typen: Drehstromsteckdose (testcase_05
SK1 L1, zeigt korrekt die RCD2-Verzweigung bei N9), Schuko-Steckdose
(testcase_05 SK2 L1), Anschlussdose/Lichtauslass (testcase_01 SK2 L1).

### Messgerät: Settable/Readable-Referenz (Vorarbeit, 2026-07-29)

Grundlage für das nächste geplante Entwickler-Skill: das etablierte
throwaway-Playwright-Muster dieses Projekts (Drehknopf drehen, Parameter
per ◄►/▲/▼ einstellen, TEST drücken, Display auslesen - vor jedem
permanenten Test in `test_messgeraet.js` manuell gebaut) formalisieren.
Bevor der Code entsteht, erst diese Referenz erarbeitet (User, iterativ
über mehrere Rückfragen): welche Werte sind pro Drehknopf-Modus
**Settable** (über ◄►/▲/▼ einstellbar) und welche **Readable** (vom
Display ablesbar)? Bewusst PRO MODUS aufgeschlüsselt statt generischer
Cross-Mode-Bausteine (User: "ich denke die Aufdröselung muss
drehknopfabhängig passieren") - jeder Modus hat eine unterschiedliche
Anzahl/Art von Feldern (V~ hat z.B. gar kein Settable, FI/RCD einen
Hebel-Zustand, den sonst niemand hat), das bildet sich in einem
verschachtelten Objekt (Modus -> `{settable, readable}`) sauberer ab als
in einer gleichförmigen Tabelle - siehe Diskussion dazu unten.

**Zwei Modi (RLOW, ZI, ZS) haben einen Titel-Toggle zu einer eigenen
Unter-Ansicht mit teilweise anderen Feldern** - deshalb hier als eigene
Einträge geführt (RLOW: Durchgang/R LOW; ZI: normal/ΔU; ZS: normal/ZSRCD),
nicht als Sonderfall-Anhängsel. Der Toggle selbst ist konzeptionell etwas
anderes als die übrigen Settable-Felder (er wechselt die GESAMTE
Ansicht/welche Felder überhaupt gelten, statt nur einen Wert innerhalb
einer Ansicht) - deshalb unten separat als "Ansicht wechseln" geführt,
nicht vermischt mit den Werte-Feldern.

**Settable-Felder gibt es in zwei grundsätzlich verschiedenen Arten**
(wichtig für die spätere `stelleEin()`-Implementierung): eine FESTE
WERTELISTE (durchklicken durch ein Array, an beiden Enden geklemmt) oder
ein FREIER ZAHLENWERT MIT SCHRITTWEITE (nur eine untere Klemmgrenze, keine
Werteliste). Alle konkreten Werte/Defaults stammen direkt aus den
`const`-Arrays und Startwerten in `controller/app.js`.

**Bewusst NICHT aufgenommen:** die Messpunkt-Kreise (voll/halb/leer unter
L/PE/N) sind laut `DREHKNOPF_POSITIONEN` (`view/messgeraet.js`) feste
Vorgaben pro Drehknopf-Position, keine von einer Interaktion abhängige
Anzeige - für ein Verifikations-Skill ohne Nutzen, deshalb weggelassen
(User-Zustimmung nach meinem Einwand).

#### RLOW (Durchgang)

- Settable:
  - Werte: Kalibrierter Widerstand (0,1Ω-Schritte, ab 0Ω geklemmt) - Default: 0,4Ω
  - Ansicht wechseln: zu R LOW
- Readable:
  - Hauptmesswert (R:)

#### RLOW (R LOW)

- Settable:
  - Werte: Kalibrierter Widerstand (0,1Ω-Schritte, ab 0Ω geklemmt) - Default: 0,4Ω
  - Ansicht wechseln: zurück zu Durchgang
- Readable:
  - Hauptmesswert (R:)
  - R+
  - R−

#### RISO

- Settable:
  - Werte: Prüfspannung (50/100/250/500/1000V - Default: 500V), Grenzwiderstand (10MΩ-Schritte, ab 0MΩ geklemmt - Default: 50MΩ)
- Readable:
  - Hauptmesswert (R:)
  - Spannung unter PE-Kreis
  - Ampel

#### ZI

- Settable:
  - Werte: LS-Typ (B/C/D/K/Z/L/U/NV/gG - Default: B), Bemessungsstrom (6/10/13/16/20/25/32/35/40/50/63/80/100/125A - Default: 16A), Abschaltzeit (35ms/70ms/0,1s/0,2s/0,4s/1s/5s - Default: 0,4s)
  - Ansicht wechseln: zu ΔU
- Readable:
  - Hauptmesswert (Z:)
  - Isc
  - Lim
  - Spannung unter PE-Kreis
  - Ampel (Isc vs. Lim)

#### ZI (ΔU)

- Settable:
  - Werte: Spannungsfall % (0,5%-Schritte, ab 0% geklemmt - Default: 4,0%), LS-Typ, Bemessungsstrom, Abschaltzeit (wie bei ZI)
  - Ansicht wechseln: zurück zu ZI
- Readable:
  - ΔU (Platzhalter, noch nicht berechnet)
  - Isc
  - Z
  - Zref (Referenzimpedanz, fester Startwert 0,1Ω, NICHT einstellbar - reiner Anzeigewert)
  - Spannung unter PE-Kreis

#### ZS

- Settable:
  - Werte: LS-Typ, Bemessungsstrom, Abschaltzeit (wie bei ZI)
  - Ansicht wechseln: zu ZSRCD
- Readable:
  - Hauptmesswert (Z:)
  - Isc
  - Lim
  - Spannung unter PE-Kreis
  - Ampel (Isc vs. Lim)

#### ZS (ZSRCD)

- Settable:
  - Werte: Std/Low (Std/Low - Default: Std), LS-Typ, Bemessungsstrom, Abschaltzeit
  - Ansicht wechseln: zurück zu ZS
- Readable:
  - Hauptmesswert (Z:) - identisch zur normalen ZS-Ansicht
  - Isc
  - Lim
  - Spannung unter PE-Kreis
  - Ampel (Isc vs. Lim)

#### FI/RCD

- Settable:
  - Werte: Fehlerstrom (10/30/100/300/500mA - Default: 30mA), Typ (AC/A/F/B/B+ - Default: AC)
- Readable:
  - I:
  - Uci:
  - t:
  - Spannung unter PE-Kreis
  - Ampel
  - Hebel-Zustand (öffnet automatisch nach TEST)

#### V~

- Readable:
  - Uln
  - Ulpe
  - Unpe
  - Phasenfolge ("1.2.3."/"3.2.1.")

**Modusübergreifend:** Kasten-Indikator (Pfeil/Sanduhr, durchgestrichen
ja/nein) - dynamisch, abhängig von anliegender Spannung, in jedem Modus
gleich abfragbar.

### `tools/messgeraet_steuerung.js` (2026-07-29)

**Zweck:** die eigentliche Umsetzung der Referenz oben - ein Node-Modul
(keine CLI wie `pfad_zur_einspeisung.js`, sondern `require()`-bar von
künftigen throwaway-Skripten UND permanenten Tests), das das komplette
throwaway-Playwright-Interaktionsmuster dieser Session in wiederverwendbare
Funktionen fasst: Server/Browser starten, Drehknopf auf einen Modus drehen,
Werte einstellen/lesen, Messspitzen setzen, Bauteil-Hebel/Schrauben
bedienen, TEST drücken.

**Exportierte Funktionen:**
- `starteTestUmgebung(testcase)` - Server+Browser starten, App laden,
  einschalten. Liefert einen Kontext (`ctx`), der Zustand mitführt
  (aktueller Modus/Ansicht/◄►-Position/Settable-Werte) - siehe unten, warum
  das nötig ist.
- `drehknopfAufModus(ctx, modus)` - dreht vorwärts (wie am echten Gerät)
  bis zum Zielmodus.
- `wechsleAnsicht(ctx)` - Titel-Toggle (RLOW↔R LOW, ZI↔ΔU, ZS↔ZSRCD).
- `stelleEin(ctx, feld, wert)` / `leseWert(ctx, feld)` - Feldnamen exakt
  wie in der Referenz oben (`lsTyp`, `grenzwiderstand`, `hauptmesswert`,
  `isc`, `ampel`, ...).
- `messspitzeSetzen(ctx, ziel)` - `{bauteil, netz}` für eine
  Schaltkasten-Schraube (BEIDES optional, solange das jeweils andere
  angegeben ist - `netz` allein z.B., wenn der Bauteilname einer
  testcase-abhängigen Namenskonvention folgt, siehe
  "Fahrplan-Erstellung"/`tools/pruefprotokoll_erstellung.js` unten für den
  konkreten Anlass, 2026-07-31 ergänzt), oder ein fertiger
  Playwright-Locator für Steckdosen-/Endstellenkontakte (die kein
  `data-bauteil`/`data-netz` tragen, siehe `view/steckdosen.js`).
- `hebelSchalten(ctx, bauteil)` / `schraubeSchalten(ctx, bauteil, netz)` -
  `netz` darf seit 2026-07-31 auch eine `data-netz-weitere`-ID sein (siehe
  "Fahrplan-Erstellung"/`pruefprotokoll_erstellung.js` unten für den
  konkreten Anlass, testcase_06s geteilte RCD2-Ausgangsschraube).
- `testDruecken(ctx)`.

**Warum der Kontext (`ctx`) eigenen Zustand mitführen muss:** `zone1Auswahl`
(die per ◄► gewählte Position) ist eine reine Closure-Variable in
`controller/app.js`, von außen nicht auslesbar - `stelleEin()` muss also
selbst mitzählen, wie oft ◄► seit dem letzten Drehknopf-Wechsel geklickt
wurde, um gezielt zu einem Feld zu navigieren. Das funktioniert zuverlässig,
weil **jeder Drehknopf-Klick in `controller/app.js` (`setzeBearbeitungenZurueck()`)
ALLE Settable-Werte auf ihre Defaults zurücksetzt und `zone1Auswahl` auf 0**
- `drehknopfKlickRoh()` (intern) spiegelt das exakt, sodass `ctx.werte` nach
jedem Drehknopf-Klick garantiert wieder den echten Defaults entspricht,
unabhängig vom vorherigen Zustand. Ein Titel-Toggle (ΔU/ZSRCD/R LOW)
dagegen setzt NICHTS zurück (geteilte Felder wie LS-Typ bleiben über den
Toggle hinweg erhalten) - `wechsleAnsicht()` lässt `ctx.werte` deshalb
bewusst unverändert.

**`MESSGERAET_MODI`** (Settable) und **`READABLE`** (Readable) sind die
Datenstrukturen, auf die die ganze Zeit hingearbeitet wurde - direkte
Übersetzung der Tabellen oben in Code, mit `zone`-Angaben (Position in der
◄►-Reihenfolge) und entweder einer festen Werteliste oder Schrittweite pro
Settable-Feld.

**Zwei echte Bugs beim Verifizieren gefunden (bevor der Skill als fertig
galt):**
1. **V~ liefert leeren Wert.** Anders als überall sonst (`hauptwert` ist
   dort immer EIN kombinierter String wie `R:13MΩ`) zeichnet V~ Label
   (`Uln:`) und Wert (`230V`) als ZWEI getrennte `<text>`-Elemente (siehe
   `view/messgeraet.js` `zeichneDisplay()`, `{label, wert}`-Objekte in
   `hauptwertZeilen`). Ein Präfix-Suche nach `Uln:` trifft deshalb nur das
   Label selbst. Fix: `nachLabel()` sucht das exakte Label im
   `displayTexte()`-Array und liefert das NÄCHSTE Element (Label und Wert
   werden in dieser Reihenfolge direkt hintereinander gezeichnet).
2. **`schraubeSchalten()` hängt sich beim zweiten Aufruf auf.** Selbst
   verursacht, aber lehrreich: ein Klick mit dem Werkzeug auf eine Schraube
   mit bereits gesetzter Messspitze ist in `controller/app.js` bewusst
   wirkungslos - UND lässt das Werkzeug "aufgenommen" zurück (siehe
   `test_schraubendreher.js`s Test "Klick auf eine Schraube mit bereits
   gesetzter Messspitze bleibt wirkungslos, Werkzeug bleibt aufgenommen" -
   bereits bekanntes, getestetes Verhalten der App, kein neuer Fund). Ein
   zweiter `schraubeSchalten()`-Aufruf direkt danach findet das Werkzeug an
   der erwarteten Stelle nicht mehr und hängt sich auf. Kein Code-Fix
   (korrektes App-Verhalten) - stattdessen ein deutlicher Warnkommentar in
   der Funktion selbst: immer eine Schraube OHNE eigene Messspitze wählen.

**Verifiziert an fünf Szenarien** (alle mit bereits aus früheren Sessions
bekannten, manuell geprüften Werten): RISO an testcase_04s RCD1 (Typ B,
L2/L3) - Spannung 400V→0V nach Hauptschalter-Hebel, `R:13MΩ`/Ampel rot,
nach Grenzwiderstand-Senkung auf 10MΩ Ampel grün; ZI mit LS-Typ C/20A ->
`Lim: 200,0A`, ΔU-Ansicht zeigt `Zref: 0,1Ω`, nach Rückwechsel bleibt
Lim unverändert (bestätigt geteilten Zustand über den Toggle); ZSRCD mit
Std/Low=Low; RLOW Kalibrierter Widerstand setzen + R LOW-Ansicht mit
R+/R−-Platzhaltern; FI/RCD an testcase_06s Steckdose (SK2) ->
`I:24,0mA`/`Uci:0,9V`/`t:21,0ms` (RCD2s bekannte Auslösewerte). Dazu V~
(`230V`/`0V`/`0V`) und ein Schraube-lösen/wiedereindrehen-Zyklus.
`npm test` bleibt unberührt (238 Tests) - das Modul ändert nichts an
controller/model/view.

Dokumentiert im Index-Skill `.claude/skills/entwickler-werkzeuge/SKILL.md`.

### Fahrplan-Erstellung (Konzept, 2026-07-31 - noch nicht implementiert)

**Zweck:** zweiter geplanter PDF-Output des künftigen automatisierten
Prüfprozesses (siehe KONZEPT.md "Nächste Schritte" bzw. die ursprüngliche
3-Punkte-Planung: Entwickler-Skills → Bediener-Skills/BEDIENERPROZESS.md →
automatisierter Prüfprozess). Anders als das eigentliche Prüfprotokoll (das
Ergebnis, das ein echter Prüfer abgeben würde) ist der Fahrplan ein
menschenlesbarer Bericht, der den Ablauf/die Begründung dahinter zeigt (z.B.
"Stromkreis SK2, Modus ZS, LS-Typ B/16A eingestellt, Messspitzen an X/Y,
Ergebnis 0,54Ω, bestanden") - pädagogischer Wert, passend zum Trainingszweck
des Simulators. **Zusätzliche Idee (User, 2026-07-31): der Fahrplan soll
NICHT nur menschenlesbar sein, sondern auch maschinenlesbar** - aus
demselben Datensatz soll sich ein Replay-Skript ableiten lassen, das die
aufgezeichneten Aktionen gegen die echte, grafische Oberfläche abspielt
(headful), sodass ein Zuschauer live sehen kann, wie die Messungen für
GENAU DIESE Anlage durchgeführt würden. Bewusst KEINE Verallgemeinerung auf
andere Anlagen/Instanzen - reine 1:1-Reproduktion des aufgezeichneten Laufs
(einfacher, ausreichend für den "live zuschauen"-Zweck; siehe auch die
frühere "headless zuerst, headful als spätere Option"-Entscheidung oben bei
`messgeraet_steuerung.js` - der Fahrplan-Replay ist genau der Fall, für den
headful vorgesehen war).

**Ein einziges JSON-Aktionsprotokoll als Quelle, aus dem beide Outputs
(PDF + Replay) abgeleitet werden** - kein separates, unabhängig gepflegtes
Format für jeden der beiden Outputs, um Drift zu vermeiden:

```json
{
  "anlage": "tests/visuell/testcase_04/anlage.json",
  "abschnitte": [
    {
      "titel": "RCD1: Fehlerstrom-Auslösung prüfen",
      "begruendung": "RCD1 ist ein 30mA-FI (Typ B) am Stromkreis SK1 - Auslösezeit muss < 300ms sein.",
      "schritte": [
        { "funktion": "drehknopfAufModus", "argumente": ["FI/RCD"], "ergebnis": {...} },
        { "funktion": "messspitzeSetzen", "argumente": ["N12", "schwarz"], "ergebnis": null },
        { "funktion": "testDruecken", "argumente": [], "ergebnis": { "ausgeloest": true, "auslZeit_ms": 25 } }
      ]
    }
  ]
}
```

- **`schritte[]` sind generisch** `{funktion, argumente, ergebnis}` -
  entsprechen 1:1 den Exporten aus `tools/messgeraet_steuerung.js`. Der
  Replay wird dadurch trivial: jeder Schritt wird einfach erneut gegen
  `messgeraet_steuerung.js` abgespielt (`modul[schritt.funktion](ctx,
  ...schritt.argumente)`), mit kleinen Pausen dazwischen fürs Zuschauen.
- **`titel`/`begruendung` pro Abschnitt kommen NICHT automatisch aus dem
  Recorder**, sondern werden von der aufrufenden Logik mitgegeben (später
  die Prüfprotokoll-Erstellung, vorerst ein handgeschriebenes
  Beispielskript) - das ist der pädagogische Teil, der sich nicht aus
  reinen Funktionsaufrufen ableiten lässt.
- **Aufzeichnung:** ein dünner Recorder-Wrapper um `messgeraet_steuerung.js`,
  der jeden Aufruf inkl. Rückgabewert automatisch mitschreibt, plus
  `abschnittBeginnen(titel, begruendung)`/`abschnittEnde()` zum Gruppieren.
- **Zwei Renderer aus demselben JSON:** PDF (pro Schritt-Typ wird ein
  deutscher Satz generiert, z.B. "Messspitze an N12 (schwarz) setzen") und
  Replay-Skript (headful, feste Anlage, siehe oben).

**Recorder-Wrapper umgesetzt: `tools/fahrplan_rekorder.js` (2026-07-31).**
Exportiert `erstelleRekorder(basisModul)` - nimmt `tools/messgeraet_steuerung.js`
entgegen und liefert ein Objekt mit denselben Funktionsnamen, das jeden
Aufruf (außer `starteTestUmgebung`, dessen Rückgabewert ein
Playwright-`page`-Handle enthält) transparent in `{funktion, argumente,
ergebnis}` protokolliert, gruppiert über `abschnittBeginnen(titel,
begruendung)`/`abschnittEnde()`. `alsJson(anlage)` liefert das komplette
JSON-Aktionsprotokoll wie oben beschrieben. Generisch über
`Object.entries(basisModul)` implementiert - deckt automatisch jede
zukünftig neu hinzukommende Funktion in `messgeraet_steuerung.js` mit ab,
ohne den Recorder anpassen zu müssen.

**Erste Nutzung: `tools/pruefprotokoll_erstellung.js` (2026-07-31) - der
eigentliche Prüfprotokoll-Erstellung-Skill, siehe unten.** Schreibt
`fahrplan.json` als Nebenprodukt neben dem Prüfprotokoll-PDF.

**Erster Renderer umgesetzt: `tools/fahrplan_beschreibung.js` (2026-08-03,
siehe eigener Abschnitt unten).** Der zweite Renderer (Replay-Skript,
headful) ist weiterhin offen.

### `tools/pruefprotokoll_erstellung.js` (2026-07-31)

**Zweck:** erster Baustein des automatisierten Prüfprozesses (siehe
BEDIENERPROZESS.md) - geht für eine Anlage Stromkreis für Stromkreis durch,
führt die nötigen Messungen über `tools/messgeraet_steuerung.js` (via
`tools/fahrplan_rekorder.js` aufgezeichnet) durch, füllt damit die
Stromkreisverteiler-Tabelle in `view/protokoll.js` und exportiert das
Ergebnis als PDF (`page.pdf()`).

**Aufruf:**
```
node tools/pruefprotokoll_erstellung.js <testcase> [ausgabeordner]
node tools/pruefprotokoll_erstellung.js testcase_04
```
Schreibt `pruefprotokoll.pdf` und `fahrplan.json` in den Ausgabeordner
(Default: `tests/visuell/<testcase>/`). Mit `PROTOKOLL_SCREENSHOT=<pfad>.png`
zusätzlich drei gescrollte PNG-Screenshots der Stromkreisverteiler-Tabelle
(links/mitte/rechts) - Debug-Hilfe, da die Tabelle breiter ist als der
sichtbare Ausschnitt.

**Ablage-Entscheidung (2026-08-03, mit User abgestimmt):** der Default-
Ausgabeordner bleibt `tests/visuell/<testcase>/` - derselbe Ordner, in dem
`anlage.json`/`bauteile.md`/`netzplan.md`/`graph.json` (Quelldaten, in Git
getrackt) bereits liegen. `pruefprotokoll.pdf`, `fahrplan.json` und (siehe
`tools/fahrplan_beschreibung.js` unten) `fahrplan.pdf` sind aus
`anlage.json` REGENERIERBARE Artefakte, kein Quellmaterial - `.gitignore`
schließt deshalb `tests/visuell/*/pruefprotokoll.pdf` und
`tests/visuell/*/fahrplan.pdf` explizit aus, damit sie nach einem lokalen
Tool-Lauf nicht als "untracked" in `git status` auftauchen. Verworfene
Alternativen: eigener `.../ausgabe/`-Unterordner (unnötige zusätzliche
Ordnerebene) und aktives Committen ALLER generierten Dateien (kein Bedarf
für versionierte Beispiel-PDFs erkennbar).

**Korrektur (2026-08-06): `fahrplan.json` ist NICHT mehr in `.gitignore`,
im Unterschied zu den beiden PDFs.** Grund: anders als `pruefprotokoll.pdf`/
`fahrplan.pdf` (reine Menschen-lesbare Exportformate) wird `fahrplan.json`
zur LAUFZEIT von der App selbst per `fetch()` nachgeladen
(`Anlage.ladeFahrplan()`, siehe "Fahrplan laden" bei `handy.js` weiter
oben) - sie ist damit funktional eine Laufzeit-Abhängigkeit, kein reines
Debug-/Doku-Artefakt. **User-gemeldeter Bug:** auf GitHub Pages fehlte die
Replay-App komplett, weil `fahrplan.json` dort (mangels Commit) ein 404
lieferte und `ladeFahrplan()` `null` zurückgab (`replayVerfuegbar: fahrplan
!== null` blendet das Icon dann bewusst aus - kein Fehler in der
Icon-Logik selbst, sondern in der fehlenden Datei). **Fix:** `fahrplan.json`
aus `.gitignore` entfernt, für alle sechs Testcases frisch regeneriert und
eingecheckt - muss ab jetzt bei jeder `anlage.json`-Änderung manuell
neu erzeugt UND committet werden (kein automatischer CI-Schritt).

**Datenquelle: `anlage.json` direkt, nicht `bauteile.md`** - liefert pro
Stromkreis (`hutschienen[].gruppen[].stromkreise[]`) bereits alles
Nötige strukturiert: `ziel` (Zielbezeichnung), `leitung.adern` (Kabeltyp/
Querschnitt/Anzahl an der Endstelle), `ls` (LS-Charakteristik/In,
Ein-/Ausgangsnetz je Phase), `messungen: {rcd}` (ob der RCD-Test nötig ist; Zi/Zs
folgen aus der Anlage, sim-r65). Die RCD-Gruppendaten (`gruppen[].rcd`: Name/Typ/IΔN/Nennstrom)
gelten für alle Stromkreise der Gruppe gemeinsam.

**Scope (Stand 2026-07-31, verifiziert an ALLEN SECHS Testcases
`testcase_01`-`testcase_06`):** mehrphasige Stromkreise (Drehstromsteckdose/
5-polige Anschlussdose), AFDD-Kombigeräte, Stromkreise ganz ohne RCD,
mehrere RCD-Gruppen auf einer Sammelschiene und geteilte Schrauben werden
alle unterstützt, siehe Trennstellen-Logik unten. Riso wird bei
mehrphasigen Stromkreisen pro Leiterpaar gemessen (siehe Punkt 2 unten);
das Prüfprotokoll hat nur eine Riso-Spalte und bekommt den kleinsten Wert.

**Sondenplatzierung über NETZ-ID, nicht über geratene Bauteilnamen** -
`aderNetz(sk, funktion)` liest die Netz-ID direkt aus `sk.leitung.adern`
(Endstelle). Grund: die Reihenklemmen-Namenskonvention ist NICHT
einheitlich - einphasige Stromkreise heißen `Reihenklemme_L_SK<n>`,
mehrphasige (z.B. `testcase_05`s Drehstromsteckdose SK1) dagegen
`Reihenklemme_L1_SK1`/`_L2_SK1`/`_L3_SK1`. Der erste Versuch, das über den
Bauteilnamen zu raten, brach an SK1 in `testcase_05`. Fix: `netz` allein
(ohne `bauteil`) an `messspitzeSetzen()` übergeben - dafür wurde die
Funktion in `messgeraet_steuerung.js` erweitert (siehe dort).

**Ablauf nach Messart (sim-7c6, nur Wiederholungsprüfung):** Jede Messart
läuft über alle Stromkreise, bevor die nächste beginnt: Spannung an der
Einspeisung (Hauptschalter aus, je ein Abschnitt pro Sondensatz L/N/PE und
L1/L2/L3), Hauptschalter wieder ein, Zuordnung jeder Endstelle (V~ an der
Dose, LS aus und wieder ein), Freischalten (Hauptschalter aus) und
Spannungsfreiheit an allen Messstellen (Abgangsklemmen für Riso und jede
Endstelle für Rpe), Rpe an jeder Endstelle, Riso an den
Abgangsklemmen, Wiedereinschalten, Zi/Zs, RCD-Test, Drehfeld. Die
Protokollzeilen entstehen erst am Ende aus den gesammelten Ergebnissen.

**Startzustand je Abschnitt:** Das Werkzeug misst jeden Abschnitt in einem
frischen `starteTestUmgebung()`-Kontext (Grundzustand: Hauptschalter ein),
das Replay spielt dagegen alle Abschnitte nacheinander auf derselben Anlage
ab. Abschnitte im freigeschalteten Block (Spannungsfreiheit, Rpe, Riso und
die Folge-Abschnitte der Einspeisung) schaltet `starteAbschnitt()` deshalb
vorab direkt über `basis` aus - ohne Rekorder, weil die Anlage im Replay an
dieser Stelle schon freigeschaltet ist. Der Hauptschalter selbst wird nur in
den eigenen Abschnitten "Freischalten"/"Wiedereinschalten" (und im ersten
Einspeisungs-Abschnitt) aufgezeichnet. Ob das stimmt, prüft
`test_fahrplan_ausfuehrung.js`, das den ganzen Fahrplan abspielt.

**Protokoll beim Replay ausfüllen (sim-nt2):** Nach jeder Messart folgt
ein Abschnitt "Protokoll: ... eintragen" mit Schritten
`protokollEintragen({ zeile, spalte, spaltenName }, wert)` bzw.
`protokollAnkreuzen(punkt)` (Rechtsdrehfeld unter Erproben) - so füllt das
Replay das Protokoll wie ein Prüfer: nach der Zuordnung Nr., Bezeichnung,
Aderanzahl, Querschnitt, dann Rpe, Riso, Überstromschutz (LS-Daten, Zi/Ik,
Zs/Ik), RCD. Die Bezeichnung ist "LS<Position von links>: <Anzahl>
<Endstellen>" (`stromkreisBezeichnung()`), weil der Benutzer in der App
nur Typenschilder sieht. Der Kabeltyp wird nicht eingetragen (nicht
ablesbar), steht aber weiter in der PDF. Die PDF-Zeilen (`zeilen`) werden
aus denselben Werten gebaut; `test_pruefprotokoll.js` prüft, dass Einträge
und PDF übereinstimmen, `test_fahrplan_ausfuehrung.js` prüft beim Abspielen
jede eingetragene Zelle.

**Messspitzen an Endstellen:** `messspitzeSetzen(ctx, { endstelle, netz })`
setzt eine Spitze an einen Kontakt im Steckdosen-View
(`#steckdosen [data-endstelle="Reihe-Spalte"] [data-netz=...]`, siehe
"steckdosen.js"), gleich im Replay (`controller/fahrplan_ausfuehrung.js`).

**Je Stromkreis, je Abschnitt in einem frischen Kontext** (wichtiger
Design-Fund, siehe unten) gemessen:
1. **Rpe** (RLOW, Sonden am PE-Kontakt jeder Endstelle des Stromkreises +
   `PE-Klemme`, ins Protokoll kommt der größte Wert, `groessterRpe()`) -
   liefert in diesem Simulator immer `0,00Ω` (PE-PE-Workaround, siehe
   `berechneRlowMesswert()` in `controller/app.js` - PE ist noch nicht Teil
   des Verbindungsgraphen). Ohne Steckdosen-Platzierung an der
   Abgangsklemme.
2. **Riso Verbraucher ohne** (RISO, Grün immer an PE). Messpaare aus
   `risoPaare()`: jeder Außenleiter gegen N und gegen PE, bei mehrphasigen
   Stromkreisen zusätzlich jedes Außenleiter-Paar gegeneinander (L1-L2,
   L1-L3, L2-L3), je in einem eigenen Abschnitt (Titel z.B. `SK1 L2-L3: Riso
   Verbraucher ohne`). Grün geht nicht in den Messwert ein. Da PE nicht im
   Verbindungsgraphen ist und wie N an der Einspeisung behandelt wird
   (`risoEffektiveAder()`), liefert L-PE heute denselben Wert wie L-N; N-PE
   lässt `risoPaarTyp()` nicht zu. Geöffnet werden nur die Schrauben der gemessenen Außenleiter,
   weil die App höchstens zwei gelöste Schrauben gleichzeitig erlaubt
   (`SCHRAUBENDREHER_MAX_GELOEST` in `controller/app.js`) - beim Öffnen
   aller drei Schrauben eines 3-poligen LS blieb L3 spannungsführend und
   Riso L3-N zeigte `---`. Ins Protokoll kommt der kleinste Wert
   (`kleinsterRiso()`); ein ungültiger Wert wie `---` bleibt dabei
   sichtbar. **Wichtiger Fund zur Trennstelle, zweistufig:**
   - Erster Fund (an `testcase_04`): wenn die RCD-Gruppe Typ B/B+ ist (oder
     der LS ein AFDD ist), MUSS vorher dessen Schraube auf der Ausgangsseite
     dieser Phase geöffnet werden - sonst liefert die Messung eine künstlich
     schlechte Elektronik-Leckage (`berechneRisoElektronikWiderstand()`)
     statt des korrekten `>999MΩ`.
   - **Zweiter, wichtigerer Fund (an `testcase_05`): die Schraube muss IMMER
     geöffnet werden, auch wenn das eigene RCD/LS gar kein Typ-B/AFDD ist.**
     Grund: `testcase_05` hat ZWEI RCD-Gruppen (G1/RCD1 Typ A, G2/RCD2 Typ
     B) auf DERSELBEN Sammelschiene (gleiche Phase L1, gleicher
     Hauptschalter-Ausgang). Nur den Hauptschalter zu öffnen trennt zwar von
     der Einspeisung, aber NICHT die beiden Gruppen VONEINANDER -
     `findeBauteileAufPfad()` durchsucht die ganze Zusammenhangskomponente
     der Sonde und fand dadurch RCD2/LS2/LS3 weiterhin erreichbar, obwohl
     die gemessene Sonde an SK1 (Gruppe G1) hing - Ergebnis `10MΩ`
     (Parallel-Widerstand aus RCD2+LS2+LS3) statt der erwarteten `>999MΩ`.
     Fix: **immer** die Schraube der nächstgelegenen Trennstelle öffnen (LS,
     falls AFDD, sonst das Gruppen-RCD, unabhängig von dessen Typ) -
     `naechsteTrennstelle()` in `pruefprotokoll_erstellung.js`. Diese eine
     Schraube isoliert den Stromkreis zuverlässig von JEDER anderen Gruppe
     UND macht ihn spannungsfrei, unabhängig vom eigenen Gerätetyp. Nur wenn
     ein Stromkreis GAR KEIN RCD hat, wird ersatzweise der Hauptschalter
     geöffnet (reiner Spannungsfrei-Zweck, kein Trennungs-Bedarf).
3. **Überstromschutz** (ZS, LS-Typ/Bemessungsstrom vorher per `stelleEin()`
   gesetzt) - Anlage normal energisiert, kein Abklemmen nötig. Für jeden
   Stromkreis (seit sim-r65 ohne Flag). Zi (L-N) und, ohne RCD, Zs (L-PE) werden für **jeden
   Außenleiter** in `sk.phasen` einzeln gemessen, je in einem eigenen
   Abschnitt (Titel z.B. `SK1 L2: Zi (L-N)`). Die Werte pro Außenleiter
   liefert `berechneProtokoll()` in `ergebnis.aussenleiter`. In die
   Protokollzeile kommt der schlechteste Außenleiter
   (`schlechtesteMessung()`): höchstes Zi bzw. Zs samt dem Ik desselben
   Außenleiters, für Zi und Zs getrennt bestimmt.
4. **RCD** (FI/RCD, Fehlerstrom/Typ vorher gesetzt) - nur wenn
   `sk.messungen.rcd`. **Wichtig:** `Umess` (Live-Spannungsanzeige) wird VOR
   `testDruecken()` gelesen, nicht danach - ein erfolgreicher RCD-Test löst
   das RCD automatisch aus (siehe `fircdTestKlick()`), danach zeigt die
   Spannungsanzeige 0V.

**Wichtigster Design-Fund: jede Messung bekommt ihren EIGENEN, frischen
`starteTestUmgebung()`-Kontext**, statt eine Anlage über mehrere Messungen
hinweg wiederzuverwenden. Grund: Messspitzen werden von der App NIE
automatisch entfernt (nur beim Ausschalten des Messgeräts,
`entferneAlleMessspitzen()`) - beim ersten Versuch, mehrere Messungen in
EINEM Kontext nacheinander durchzuführen, blieben die Sonden der vorherigen
Messung stehen und verschoben die Schwarz/Blau/Grün-Zuordnung der nächsten
Messung (Farbe wird rollierend nach Klick-REIHENFOLGE über alle jemals
gesetzten Sonden hinweg vergeben, nicht pro Messmodus zurückgesetzt) - die
Messung lieferte dadurch reproduzierbar falsche/leere Werte. Ein frischer
Kontext pro Messung umgeht das komplett (und nebenbei auch das Problem,
dass ein erfolgreicher RCD-Test dessen Hebel automatisch öffnet und damit
nachfolgende Messungen an GESCHWISTER-Stromkreisen derselben RCD-Gruppe
beeinflussen würde). Kostet mehr Browser-Starts (langsamer), ist aber für
ein Korrektheits-Werkzeug wie dieses die robustere Wahl. Für die spätere
Fahrplan-Replay-Funktion (die einen durchgehenden, für einen Zuschauer
nachvollziehbaren Ablauf zeigen soll) ist das kein Vorbild - dort bleibt
ein einziger durchgehender Kontext das richtige Modell.

**Tabellenzellen-Zuordnung:** `view/protokoll.js`s `STROMKREIS_GRUPPEN`
wird hier als `SPALTE`-Objekt (Name -> Index) hart hinterlegt, da
`protokoll.js` ein ES-Modul ist und sich nicht ohne Bundler in ein
CommonJS-Tool importieren lässt - bei Änderungen an `STROMKREIS_GRUPPEN`
muss `SPALTE` mitgepflegt werden. Werte werden per `page.evaluate()` direkt
in `input.value` der jeweiligen Tabellenzelle geschrieben (Zeilenindex =
`1 + Nr.`, da `rows[0]`/`rows[1]` die beiden Kopfzeilen sind und `rows[2]`
die Hauptleitung).

**Verifiziert an `testcase_04` (3 einphasige Stromkreise an einer
RCD-Typ-B-Gruppe) UND `testcase_05` (3-phasige Drehstromsteckdose an
RCD-Typ-A, zwei AFDD-Kombigeräte an RCD-Typ-B, zwei RCD-Gruppen auf
derselben Sammelschiene) - Werte stimmen jeweils mit den Typenschild-Daten
aus `bauteile.md` überein:**
- `testcase_04`: Rpe 0,00Ω; Riso >999MΩ (alle 3 SK); Zs/Ik je Stromkreis
  unterschiedlich (0,54Ω/383,3A, 0,67Ω/309,0A, 0,63Ω/328,6A); RCD
  durchgehend IΔN 30mA/Imess 16,0mA/Auslösezeit 20,0ms/Umess 230V.
- `testcase_05`: Rpe 0,00Ω; Riso >999MΩ (alle 3 SK, auch SK1 unter dem
  Typ-A-RCD); Zs/Ik unterschiedlich (0,54Ω/383,3A, 0,67Ω/309,0A,
  0,57Ω/363,2A); RCD-Werte gruppen-abhängig unterschiedlich (SK1 an RCD1:
  Imess 16,0mA/Auslösezeit 20,0ms; SK2+SK3 an RCD2: Imess 24,0mA/
  Auslösezeit 21,0ms) - deckt sich mit `bauteile.md`s `iA`/`tA` je RCD.
- SK1s 5-adriges Kabel (Drehstromsteckdose) korrekt als "Anzahl 5" erkannt
  (`sk.leitung.adern.length`), gegenüber 3 bei den einphasigen Steckdosen.

Per Screenshot der gefüllten Tabelle bestätigt, PDF-Export funktioniert.
`npm test` unverändert (238 Tests grün) - die einzige Code-Änderung
außerhalb von `tools/` ist die Erweiterung von `messspitzeSetzen()` um den
netz-only-Modus (rein additiv, alle bestehenden Aufrufe mit `bauteil`
bleiben unverändert).

**Bewusst noch nicht umgesetzt (Stand nach Verifikation an allen sechs
Testcases):** "Riso Verbraucher mit" (laut BEDIENERPROZESS.md "Nicht
besonders relevant in Simulation", bleibt leer); Zi/Ik L-N bei
`sk.messungen.zi === true` (kommt in keinem der sechs Testcases vor, daher
nie durchprobiert - aktuell würde dafür ein eigener `messeZiLn()`-artiger
Pfad fehlen, falls das je gebraucht wird, ist aber vom bestehenden
`messeZi()` nur eine kleine Erweiterung); Befüllung der Hauptleitungs-Zeile
selbst (Rpe/Riso für die Hauptleitung; seit sim-aon werden Nr., Aderanzahl,
Querschnitt und Zs/Ik eingetragen, siehe unten); die
beiden Fahrplan-Renderer (PDF/Replay aus `fahrplan.json`).

**Drei PDF-Feinschliffe direkt im Anschluss (2026-07-31), User hatte sich
den PDF-Output selbst angeschaut:**
1. **Schaltkasten/Steckdosen/Messgerät gehören nicht ins PDF** - `page.pdf()`
   rendert standardmäßig die GANZE Seite. Fix in `view/protokoll.js`s
   `sorgeFuerCss()`: ein `@media print`-Block blendet `#steckdosen`,
   `#schaltkasten`, `#messgeraet-zeile` aus (nur `#protokoll` bleibt
   sichtbar) - rein CSS-basiert, kein Eingriff in `tools/`, gilt deshalb für
   JEDEN künftigen Druck-/PDF-Export dieser Seite, nicht nur für dieses eine
   Tool.
2. **Stromkreisverteiler-Tabelle wurde beim Druck abgeschnitten** - die
   Tabelle braucht auf dem Bildschirm horizontales Scrollen
   (`.pf-scroll { overflow-x: auto }`), das gibt es beim Drucken nicht (nur
   der sichtbare Ausschnitt wird gedruckt). Fix: im selben `@media
   print`-Block `overflow: visible` plus kleinere Schrift (7px) und
   schmalere Zellen/Eingabefelder (`width: 100%` statt fester 70px) - alle
   19 Spalten passen dadurch auf eine A4-Querformat-Seite
   (`page.pdf({..., landscape: true})` in `pruefprotokoll_erstellung.js`).
   Verifiziert per `page.emulateMedia({media: 'print'})` + Screenshot (kein
   PDF-Renderer in dieser Umgebung verfügbar, `pdftoppm` fehlt) -
   Tabellenbreite schrumpfte von >1200px auf 616px, alle Spalten sichtbar.
3. **Kopfdaten/Prüfung/Netz waren komplett leer** - jetzt automatisch
   befüllt aus den in `docs/BEDIENERPROZESS.md` dokumentierten
   Defaultwerten (`baueKopfdatenWerte()`/`fuelleKopfdaten()` in
   `pruefprotokoll_erstellung.js`). **User-Entscheidung:** wo `anlage.json`
   echte Werte liefert, die bevorzugen statt der generischen
   BEDIENERPROZESS.md-Platzhalter - betrifft Anlage (`anlage.name`),
   Standort (`anlage.beschreibung`), Netzform und Netz-Spannung
   (`spannung_einspeisung`/`spannung_stromkreise`). Alles andere (Auftrag-
   geber/-nehmer, Kunden-/Auftrags-Nr., Prüfung-nach/Art-der-Prüfung-
   Ankreuzfelder, Netzbetreiber) kommt 1:1 aus der Doku. Beginn/Ende Prüfung
   nutzen das aktuelle Datum statt eines festen Werts. Nebenbei einen
   Tippfehler in BEDIENERPROZESS.md gefunden und behoben ("Stattwerte" ->
   "Stadtwerke Stuttgart"; seit sim-5tx "Stuttgart Netze GmbH"). Textfelder werden per Label-Text im DOM
   gefunden (`.pf-zeile` -> `.pf-label`), Ankreuzfelder per `.click()` auf
   den passenden `.pf-cboption`/`.pf-cb` (echter Klick, nicht nur
   `textContent` gesetzt - konsistent mit dem Rest des Tools, das immer
   über echte UI-Interaktion statt internen State geht).

Verifiziert an `testcase_04` UND `testcase_05` (unterschiedliche
Anlage-Namen, Beschreibungen, Netzspannungen - `testcase_04` 400/230V,
`testcase_05` 400/400V - jeweils korrekt aus `anlage.json` übernommen).
`npm test` weiterhin grün (238 Tests, reine CSS-/Orchestrator-Änderung).

**Drei weitere Feinschliffe (2026-07-31), wieder nach Durchsicht des
PDF-Outputs durch den User:**
1. **Hauptleitung fehlte die Nr.** - `zeilen`-Array in `main()` bekommt jetzt
   von Anfang an einen Eintrag `{ zeilenIndex: 2, werte: { [SPALTE.nr]: '1' } }`
   für die Hauptleitungs-Zeile (Nr. 1), bevor die eigentliche
   Stromkreis-Schleife ab Nr. 2 weiterzählt.
2. **Unterstreichung der Eingabefelder in der Stromkreisverteiler-Tabelle
   beim Drucken unnötig** - die Linie signalisiert "hier bitte von Hand
   eintragen", ergibt aber keinen Sinn mehr, sobald die Tabelle bereits
   automatisiert befüllt ist. Fix im selben `@media print`-Block wie oben:
   `.pf-scroll .pf-tabelle input.pf-feld { border-bottom: none; }` - gezielt
   nur in dieser Tabelle, der Rest des Formulars (Kopfdaten etc.) behält die
   Linie (dort ist am Bildschirm weiterhin echte Handeingabe vorgesehen).
   Verifiziert per `emulateMedia({media:'print'})` (`border-bottom-style:
   none` bestätigt) + Screenshot.
3. **Rechtsdrehfeld (Erproben-Prüfpunkt "Rechtsdrehfeld
   (Drehstromsteckdosen)") wird jetzt automatisch geprüft und angekreuzt.**
   Neue Funktion `messeRechtsdrehfeld()`: Modus `V~`, Sonden in Reihenfolge
   L1 (schwarz)/L2 (blau)/L3 (grün) an der Endstelle, liest `phasenfolge`
   (`"1.2.3."` = Rechtsdrehfeld korrekt, `"3.2.1."` = vertauschte Phasen,
   siehe `berechnePhasenfolge()` in `controller/app.js` - bereits
   bestehende Funktionalität, hier zum ersten Mal für die Prüfprotokoll-
   Erstellung genutzt). Gilt EINMAL pro Anlage (nicht pro Stromkreis) - nur
   relevant, wenn ein Stromkreis dreiphasig ist (`sk.phasen.length === 3`,
   z.B. `testcase_05`s Drehstromsteckdose SK1). Neue Hilfsfunktion
   `fuelleErproben(page, punkte)` kreuzt die i.O.-Spalte der genannten
   Erproben-Prüfpunkte per echtem `.click()` an (sucht die `<tr>` über den
   Prüfpunkt-Text in der ersten Zelle, analog zu `fuelleKopfdaten()`).
   Verifiziert an `testcase_05`: `Rechtsdrehfeld: 1.2.3.` erkannt,
   entsprechende Checkbox im PDF angekreuzt.
   **Seit sim-wme (2026-11-21):** gemessen wird an jeder Drehstrom-Endstelle
   (Drehstromsteckdose, 5-polige Anschlussdose) und an den Kontakten L1/L2/L3
   der Dose, nicht mehr an den Adern des ersten dreiphasigen Stromkreises.
   i.O. nur, wenn jede Endstelle `"1.2.3."` zeigt, sonst wird n.i.O.
   angekreuzt. Vertauscht angeklemmte Außenleiter stehen in `anlage.json` als
   Ader mit `kontakt` (Position an der Dose, wenn sie von der Funktion
   abweicht; `generiereAnlage()` liest die Funktion aus dem Netz, die Position
   aus dem Endstellen-Pin), `view/steckdosen.js` `findeAder()` platziert die
   Ader danach. Beispiel: `demos/demo_18` (SK2 mit Linksdrehfeld).

`npm test` weiterhin grün (238 Tests).

**Vier weitere Feinschliffe (2026-07-31), wieder nach PDF-Durchsicht - gelten laut User für ALLE Testcases, hier an `testcase_04`+`testcase_05` gefixt:**
1. **"Stromkreis / Zielbezeichnung" zeigt jetzt `sk.bezeichnung` (SK1/SK2/SK3)** statt der oft langen `sk.ziel`-Beschreibung ("Steckdosen Zimmer 1 (L1)") - spart Platz in der ohnehin engen Tabelle.
2. **"RCD In/Art (A)" war falsch belegt** - zeigte bisher `${in_ma}mA / ${typ}` (die Fehlerstrom-Kennung, die aber schon in der eigenen Spalte "IΔN (mA)" steht), sollte laut Spaltenkopf "(A)" aber die Bemessungsstrom-Kennung sein: `${typ}${nennstrom_a}`, z.B. `A40` (Typ A, 40A Bemessungsstrom) oder `B40`. Fix in `pruefprotokoll_erstellung.js`. (Später nochmal umgestellt, siehe unten.)
3. **Schrift in der Stromkreisverteiler-Tabelle beim Drucken weiter verkleinert** (6px statt 7px).
4. **Eingabefelder übermalten die Zellrahmen weiß** - Ursache: `box-sizing: content-box` (Standard) bedeutet `width: 100%` bezieht sich nur auf den Inhalt, das Eingabefeld-eigene Padding kommt oben drauf und macht das Feld breiter als die Zelle, wodurch es mit seinem weißen Hintergrund über den Rahmen hinausragt. Fix: `box-sizing: border-box` + `padding: 0` + `height: auto` auf `.pf-scroll .pf-tabelle input.pf-feld` im `@media print`-Block. Verifiziert per Screenshot (deviceScaleFactor 2, damit der 6px-Text und die Rahmen gut erkennbar sind) - saubere durchgehende Gitterlinien, keine Übermalung mehr.

Außerdem: **"Standort" in den Kopfdaten-Defaultwerten von `anlage.beschreibung` (oft sehr lang) auf schlicht `"Raum XYZ"` zurückgesetzt** - User-Entscheidung nach Ansicht des PDFs: "Du hast da soviel Text drin." Widerspricht der vorherigen "anlage.json bevorzugen"-Entscheidung NUR für dieses eine Feld - `beschreibung` beschreibt die technische Ausstattung, nicht den physischen Standort, war also ohnehin ein unpassender Proxy.

**Eigener Bugfix beim Umsetzen gefunden:** ein Kommentar mit Backticks INNERHALB des CSS-Template-Literals in `sorgeFuerCss()` brach das Template-Literal selbst ab (`SyntaxError`) - komplettes Laden von `protokoll.js` schlug fehl, wodurch `#schraubendreher svg` nie erschien und JEDE `starteTestUmgebung()`-basierte Messung mit Timeout abbrach. Fix: Backticks im Kommentartext durch normale Anführungszeichen/Umschreibung ersetzt. Lehre: in JS-Template-Literalen (wie dieser gesamte CSS-Block) dürfen Kommentare selbst keine Backticks enthalten, auch nicht innerhalb von `/* ... */`.

`npm test` weiterhin grün (238 Tests).

**Fünfte Feinschliff-Runde (2026-07-31):**
1. **"Umess (V)" war fachlich falsch belegt** - zeigte die Netzspannung
   (`spannungPeKreis`, VOR dem TEST gelesen, z.B. `230V`), sollte aber die
   tatsächlich gemessene BERÜHRUNGSSPANNUNG sein (gegen die der `UL`-
   Grenzwert in der Spaltenüberschrift geprüft wird) - das liefert `Uci` im
   FI/RCD-Modus (z.B. `0,9V`, deckt sich mit `bauteile.md`s `UB`-Feld). Fix
   in `messeRcd()`: `uci` statt `spannungPeKreis` lesen, jetzt NACH statt
   vor `testDruecken()`.
2. **`UL`-Grenzwert wird jetzt automatisch mit `50` (Standard-
   Berührungsspannungsgrenze) befüllt** - das Eingabefeld in der
   Spaltenüberschrift selbst war bisher (Design-Entscheidung, siehe
   BEDIENERPROZESS.md "Bekannte Fehler" #4) bewusst leer, da der Prüfling
   den für die jeweilige Anlage/Umgebung geltenden Wert selbst kennen
   sollte - für die automatisierte Erstellung ist 50V (Standardfall
   trockene Räume) aber ein sinnvoller Default. Neue Konstante
   `UL_GRENZWERT_STANDARD` in `pruefprotokoll_erstellung.js`, Eingabefeld
   wird über `table.querySelector('th input.pf-feld')` gefunden (einziges
   `<input>` in einem `<th>`).
3. **"Zi (Ω) L-N"/"Ik (A) L-N" wurden nie gemessen** - vorher an
   `sk.messungen.zi` geknüpft, das in `testcase_04`/`testcase_05` überall
   `false` ist. User-Entscheidung: IMMER messen, unabhängig von diesem
   Flag. Neue Funktion `messeZi()` (Modus `ZI` statt `ZS`, nur Schwarz/Blau
   nötig - PE spielt bei ZI keine Rolle, siehe `ziTestKlick()`). Ergebnis
   zeigt teils andere Werte als Zs (z.B. `testcase_05` SK3: Zs 0,57Ω vs.
   Zi 0,64Ω) - bestätigt unabhängige, korrekte Messung, kein zufälliger
   Duplikat-Wert.
4. **"RCD In/Art (A)" nochmal umgestellt** - jetzt `${nennstrom_a}/${typ}`
   (z.B. `40/B`) statt `${typ}${nennstrom_a}` (`B40`) - passt zur
   Reihenfolge im Spaltenkopf selbst ("In/Art", nicht "Art/In").
5. **Spaltenköpfe weiter gekürzt** (Platzmangel in der Tabelle): "Anzahl"
   -> "Anz-\<br\>ahl" (Zeilenumbruch statt Kürzung, da der Begriff selbst
   nicht sinnvoll abkürzbar ist), "Querschnitt (mm²)" -> "Quers. (mm²)".

Verifiziert an `testcase_04` UND `testcase_05`, `npm test` weiterhin grün
(238 Tests).

**Sechste Feinschliff-Runde (2026-07-31):**
1. **"Art Charakteristik" -> "Art Charakt."** (weiterer Platzmangel in der
   Tabelle).
2. **Neue allgemeine fachliche Regel (User-Korrektur, 2026-07-31: "gehört ins
   Bedienerprozess"): sitzt ein RCD im Stromkreis, ergibt Zs/Ik L-PE keinen
   Sinn und wird ausgelassen - dann wird NUR Zi/Ik L-N gemessen.** Regel
   selbst UND Begründung stehen jetzt in `docs/BEDIENERPROZESS.md` bei den
   Zeilen "Überstromschutz Zs (Ω) L-PE"/"Zi (Ω) L-N" (Pflicht-Spalte:
   "Ja, falls KEIN RCD" bzw. "Ja, falls RCD") - hier nur die Umsetzung:
   `main()`: `if (sk.messungen.zs) { ... if (gruppe.rcd) messeZi() else
   messeUeberstromschutz() }` - ersetzt die vorherige "immer Zi zusätzlich
   zu Zs messen"-Logik aus der letzten Runde (die noch nicht wusste, dass
   Zs bei RCD-Anlagen komplett entfallen sollte). Da `testcase_04` UND
   `testcase_05` auf JEDEM Stromkreis ein RCD haben, zeigen beide jetzt
   durchgehend nur Zi/Ik L-N, Zs/Ik L-PE bleibt leer.
3. **"Verwendete Messgeräte (nach VDE 0413)"-Tabelle wurde nie befüllt** -
   neue Funktion `fuelleMessgeraeteTabelle()` trägt in Zeile 1 die
   BEDIENERPROZESS.md-Defaultwerte ein (`Fabrikat: "JU 240"`,
   `Typ: "Installationstester"`). Tabelle wird über ihre Kopfzeile
   (`#`/`Fabrikat`/`Typ`) gefunden, da mehrere `.pf-tabelle`-Elemente auf
   der Seite existieren.

Verifiziert an `testcase_04` UND `testcase_05`, `npm test` weiterhin grün
(238 Tests).

**Siebte Feinschliff-Runde (2026-07-31):**
1. **"Prüfer"-Defaultwert war `"Name des Prüfers"`** (wörtlich aus
   BEDIENERPROZESS.md übernommen, aber als Platzhalter-Beschreibung
   gemeint, nicht als tatsächlicher Wert) - jetzt `"Max Mustermann"`
   (dieselbe Person wie Auftragnehmer). BEDIENERPROZESS.md entsprechend
   korrigiert.
2. **"Netz / V" zeigte bei `testcase_05` `400/400` statt `400/230`** - Fund:
   die "anlage.json bevorzugen"-Regel aus einer früheren Runde war für
   DIESES Feld unpassend. `anlage.json`s `spannung_stromkreise` beschreibt
   testcase-abhängig etwas anderes (bei `testcase_05` die
   Außenleiterspannung DER Drehstromsteckdose, nicht die allgemeine
   Netzspannung für die Kopfdaten) - während "Netz/V" in den Kopfdaten die
   FESTE Standard-Netzspannung (400/230V, TN-Netz) meint, unabhängig vom
   Testcase. Fix: `zweiteilig: [{ label: 'Netz', werte: ['400', '230'] }]`
   fest verdrahtet, nicht mehr aus `anlage.json` gelesen.
   BEDIENERPROZESS.md-Zeile "Netz / V" klargestellt (explizit "NICHT aus
   anlage.json übernehmen").
3. **"Abschluss – Auftraggeber" UND "Abschluss – Prüfer" hatten leere
   Ort-/Datum-Felder** - neue Funktion `fuelleAbschluss(page, ort, datum)`
   füllt BEIDE (Ort: `"70376 Stuttgart"`, wie im Auftraggeber-Feld; Datum:
   aktuelles Datum, wie Beginn/Ende Prüfung). Scopt über
   `.pf-abschnitt-titel` (exakter Text "Abschluss – Auftraggeber"/
   "Abschluss – Prüfer"), da beide Abschnitte eigene, gleichnamige
   "Ort"/"Datum"-Zeilen haben - eine globale Label-Suche hätte nur den
   ERSTEN Treffer gefunden. Die dabei aufgefallene widersprüchliche
   BEDIENERPROZESS.md-Zeile ("Abschluss Auftraggeber kann nicht ausgefüllt
   werden") wurde auf Nachfrage korrigiert: gilt jetzt gezielt für die
   Unterschrift (die einzige Angabe, die die Automatisierung tatsächlich
   nicht liefern kann - Ort/Datum dagegen schon) - "Unterschrift kann nicht
   ausgefüllt werden. Wenn die Unterschrift fehlt, ist das ein Kriterium
   für durchgefallen." `view/protokoll.js` befüllt die Unterschrift-Felder
   entsprechend absichtlich NICHT.

Verifiziert an `testcase_04` UND `testcase_05`, `npm test` weiterhin grün
(238 Tests).

**Dritter Testcase durchprobiert: `testcase_06` (2026-07-31) - deckt zwei
bisher nur geschriebene, nie verifizierte Codepfade ab und findet einen
echten Bug.**

`testcase_06` hat zwei Gruppen: G1 = EIN 3-poliger LS OHNE RCD
(`gruppe.rcd === null`, Stromkreis SK1, 5-polige Anschlussdose - Herdanschluss),
G2 = 2-poliger RCD (Typ A) + zwei 1-polige LS (SK2/SK3), deren gemeinsamer
RCD-Ausgang eine ECHTE geteilte Schraube ist (`ausgang.leitung.adern[0]`
hat ein `weitere`-Array, siehe `anlage.json`).

- **Kein-RCD-Fallback zum ersten Mal an einem echten Testcase geprüft:**
  `naechsteTrennstelle()` liefert für SK1 `null` (kein RCD im Stromkreis),
  `messeRisoOhne()` öffnet stattdessen den Hauptschalter - funktioniert wie
  geschrieben, `>999MΩ`. Die RCD-aware Zs/Zi-Regel (siehe oben) greift
  ebenfalls korrekt: SK1 bekommt Zs/Ik L-PE (0,34Ω/608,8A), SK2/SK3
  bekommen NUR Zi/Ik L-N (kein RCD-freier Stromkreis zuvor an einem anderen
  Testcase durchprobiert).
- **Echter Bug gefunden: `schraubeSchalten()` fand die geteilte Schraube
  für SK3 nicht.** `naechsteTrennstelle()` liefert für SK3 die Netz-ID
  `N41` (`sk.ls.eingang.leitung.adern[0].netz`, korrekt aus `anlage.json`)
  - aber der zugehörige Schrauben-Kreis im Schaltkasten trägt
  `data-netz="N40"` (die PRIMÄRE ID) und `data-netz-weitere="N41"` (siehe
  `view/schaltkasten.js`) - EIN Kreis bedient beide LS gleichzeitig. Der
  bisherige `schraubeSchalten(ctx, bauteil, netz)`-Selektor
  (`[data-netz="${netz}"]`, reiner Exakt-Treffer auf die primäre ID) fand
  dafür keinen Kreis und lief in einen 30s-Timeout. **Fix:** `netz` wird
  jetzt gegen `data-netz` UND (gesplittet) `data-netz-weitere` geprüft
  (`kandidaten.evaluateAll()`, exakter Array-`includes()`-Abgleich statt
  CSS-Teilstringsuche wie `*=`, um Fehltreffer wie "N41" in "N410" sicher
  auszuschließen) - analog zum bereits bestehenden Muster in
  `tools/pfad_zur_einspeisung.js`s `ermittleDomKanten()`. Betrifft NUR
  `schraubeSchalten()`, nicht `messspitzeSetzen()` (dort bisher kein
  vergleichbarer Fall aufgetreten, da Sonden an Endstellen-eigenen,
  nicht-geteilten Netzen sitzen).
- **Rechtsdrehfeld erstmals an einer Anschlussdose (statt Steckdose)
  bestätigt** - die Prüfung hängt nur an `sk.phasen.length === 3`, nicht am
  Endstellen-Typ, entsprechend unproblematisch.

Regressionstest `testcase_04`/`testcase_05` nach dem `schraubeSchalten()`-Fix:
identische Werte wie zuvor. `npm test` weiterhin grün (238 Tests) - alle
DREI Testcases (04/05/06) jetzt mit der Prüfprotokoll-Erstellung verifiziert.

**Korrektur der Zs/Zi-Regel (2026-07-31), direkt im Anschluss an
`testcase_06`:** die vorherige Fassung ("mit RCD nur Zi, ohne RCD nur Zs")
war zu streng - **ohne RCD gibt es KEINE Einschränkung, dort werden BEIDE
Messungen gemacht** (Zs/Ik L-PE UND Zi/Ik L-N). Nur MIT RCD bleibt es bei
ausschließlich Zi/Ik L-N (Zs würde den RCD unnötig auslösen). Fix in
`main()`: `messeZi()` wird jetzt IMMER aufgerufen (wenn `sk.messungen.zs`),
`messeUeberstromschutz()` (Zs) zusätzlich nur wenn `!gruppe.rcd`. Regel in
BEDIENERPROZESS.md nachgezogen (Zi/Ik L-N jetzt durchgehend `Pflicht: Ja`,
nicht mehr an RCD-Vorhandensein geknüpft). Verifiziert an `testcase_06`s
SK1 (kein RCD): zeigt jetzt sowohl Zs 0,34Ω/Ik 608,8A als auch Zi
0,51Ω/Ik(L-N) 405,9A - SK2/SK3 (mit RCD) unverändert nur Zi.
Regressionstest `testcase_04`/`testcase_05` (überall RCD vorhanden, daher
unverändert nur Zi) bestätigt, `npm test` weiterhin grün (238 Tests).

**Vierter Testcase durchprobiert: `testcase_03` (2026-07-31) - erste
saubere Verifikation ohne neuen Bug.** 6 Stromkreise (SK1-SK6), DREI
RCD-Gruppen (RCD1/RCD2/RCD3, je Typ A, je 2 Stromkreise) auf einer
Hutschiene, alle einphasig, kein AFDD. Lief beim ersten Versuch
fehlerfrei durch - RCD-Werte korrekt je Gruppe unterschiedlich (RCD1:
Imess 16,0mA/Auslösezeit 20,0ms/Umess 0,9V; RCD2: 18,0/22,0/1,0; RCD3:
20,0/24,0/0,8 - deckt sich mit `bauteile.md`s `iA`/`tA`/`uB` je RCD). Zeigt,
dass die bisherigen Fixes (Netz-ID-Sonden, Trennstellen-Logik, geteilte
Schraube, RCD-aware Zs/Zi) robust genug sind, mehrere RCD-Gruppen UND
mehrere Stromkreise pro Gruppe gleichzeitig zu handhaben, ohne dass
Geschwister-Stromkreise sich gegenseitig beeinflussen. Per Screenshot
bestätigt (alle 6 SK-Zeilen korrekt nummeriert und befüllt). `npm test`
weiterhin grün (238 Tests) - vier von sechs Testcases (03/04/05/06) jetzt
verifiziert.

**Letzte zwei Testcases durchprobiert: `testcase_01` UND `testcase_02`
(2026-07-31) - beide auf Anhieb fehlerfrei, keine weiteren Code-Änderungen
nötig.** `testcase_01` (einfachste Anlage: 1 RCD-Gruppe, 2 Stromkreise -
Besonderheit: der Hauptschalter heißt hier `"Leistungsschalter"`, nicht
`"Hauptschalter"` - unproblematisch, da der Hauptschalter-Fallback in
`naechsteTrennstelle()` nur bei Stromkreisen OHNE RCD greift und dieser
Testcase überall ein RCD hat). `testcase_02` (2 RCD-Gruppen, 4
Stromkreise). RCD-Werte beider Testcases korrekt je Gruppe unterschiedlich
und deckungsgleich mit `bauteile.md`. Per Screenshot bestätigt. `npm test`
weiterhin grün (238 Tests).

**Damit sind ALLE SECHS Testcases (01-06) mit
`tools/pruefprotokoll_erstellung.js` verifiziert.** Abgedeckte Strukturen
über alle sechs hinweg: einphasige und dreiphasige Stromkreise, Stromkreise
mit und ohne RCD, RCD Typ A/B, AFDD-Kombigeräte, mehrere RCD-Gruppen auf
derselben Sammelschiene, geteilte Schrauben (sowohl bei einem RCD-Ausgang
als auch früher schon bei anderen Bauteilen), unterschiedliche
Hauptschalter-Namen. Das Werkzeug ist damit nicht mehr nur an ein bis zwei
Beispielen erprobt, sondern über die volle Bandbreite der im Projekt
vorhandenen Testcase-Varianten.


**Hauptleitung (sim-aon):** `hauptleitungKabel()` liefert Aderanzahl
(Außenleiter, N und PE an der Einspeisung) und den Querschnitt des
kleinsten Außenleiters an der Einspeisung (`einspeisungAdern()`: Einspeise-
klemme, sonst Eingang des Hauptschalters). `messeHauptleitungZs()` misst
nach dem Wiedereinschalten und Zref je Außenleiter Zs/Ik L-PE an derselben
Stelle; ins Protokoll (Zeile 2) kommt der schlechteste Wert. Ohne Fehler-
widerstand vor der Einspeisung ist Zs = Vorimpedanz. Der Check
(`controller/protokoll_check.js`) prüft Zeile 2 direkt gegen die
Fahrplan-Werte (ohne Zuordnung), Nr. muss nur ausgefüllt sein.

### `tools/fahrplan_beschreibung.js` (2026-08-03)

**Zweck:** erster der zwei geplanten Fahrplan-Renderer (siehe
"Fahrplan-Erstellung (Konzept)" oben) - liest eine `fahrplan.json`
(Format aus `tools/fahrplan_rekorder.js`) und erzeugt daraus eine
menschenlesbare PDF-Beschreibung des Ablaufs. Anders als das
Prüfprotokoll (das Ergebnis) zeigt der Fahrplan den WEG dorthin -
pädagogischer Zweck, passend zum Trainingszweck des Simulators.

**Aufruf:**
```
node tools/fahrplan_beschreibung.js <testcase> [ausgabeordner]
node tools/fahrplan_beschreibung.js testcase_04
```
Liest `<ausgabeordner>/fahrplan.json` (Default: `tests/visuell/<testcase>/`,
deckt sich mit dem Default-Ausgabeordner von
`tools/pruefprotokoll_erstellung.js`), schreibt `<ausgabeordner>/fahrplan.pdf`
daneben.

**Eigenständiges Tool, nicht in `pruefprotokoll_erstellung.js` integriert** -
arbeitet auf JEDER `fahrplan.json`, unabhängig davon, wer sie erzeugt hat
(aktuell nur `pruefprotokoll_erstellung.js`, aber generisch gehalten für
künftige weitere Recorder-Nutzer). Startet einen eigenen, kurzlebigen
Chromium-Kontext nur zum Rendern von HTML zu PDF (`page.setContent()` +
`page.pdf()`) - braucht dafür NICHT die eigentliche App/den Server, anders
als `tools/messgeraet_steuerung.js`.

**Übersetzung Funktion → deutscher Satz** (`beschreibeSchritt()`): pro
`funktion` aus `tools/messgeraet_steuerung.js` ein eigener Satzbaustein
(`drehknopfAufModus` → "Drehknopf auf Modus X stellen.", `schraubeSchalten`
→ "Schraube von X (Netz Y) ... lösen bzw. wieder eindrehen." usw.).
`FELD_NAMEN` übersetzt die internen `stelleEin()`/`leseWert()`-Feldschlüssel
(z.B. `lsTyp`, `uci`) in die in "Messgerät: Settable/Readable-Referenz"
verwendeten Bezeichnungen. Ein unbekannter `funktion`-Wert fällt auf eine
rohe `funktion(arg1, arg2)`-Darstellung zurück, statt abzubrechen -
Renderer soll auch mit künftig neuen `messgeraet_steuerung.js`-Funktionen
nicht hart brechen, nur weniger schön aussehen.

**Sondenfarbe (schwarz/blau/grün) wird NICHT im Fahrplan-JSON mitgeschrieben**
(die App vergibt sie selbst anhand der Klick-Reihenfolge, siehe
`messspitzeSetzen()`) - der Renderer zählt sie deshalb selbst nach, ein
Zähler PRO ABSCHNITT (`sondenZaehler`), der bei jedem neuen `<section>`
zurückgesetzt wird. Das funktioniert nur, weil jeder Abschnitt in der
aktuellen Nutzung (`pruefprotokoll_erstellung.js`, ein frischer
`starteTestUmgebung()`-Kontext pro Messung) auch tatsächlich bei 0
gesetzten Sonden beginnt - bei einem künftigen durchgehenden
Fahrplan-Replay-Kontext (mehrere Abschnitte in EINEM Kontext, siehe
Konzept oben) müsste das anders gezählt werden, ist hier bewusst nicht
vorweggenommen.

**Verifiziert:** `fahrplan.json` aus einem frischen `testcase_02`-Lauf
(4 Stromkreise, 2 RCD-Gruppen) gerendert und per Screenshot geprüft (kein
`pdftoppm` verfügbar, daher `page.setContent()` + `page.screenshot()`
statt direktem PDF-Rendering zur Verifikation) - alle Abschnitte
(Titel/Begründung/nummerierte Schritte), Sondenfarben und Messergebnisse
korrekt lesbar. `npm test` unverändert (238 Tests) - reines neues
Tool-Skript, keine Änderung an `controller/model/view`.

### `tests/visuell/test_pruefprotokoll.js` (2026-08-03)

**Zweck (User-Vorgabe: "die komplette Prüfprotokollgenerierung als
Testcase für jeden Testcase 01-06 einbinden"):** automatisierter
Regressionstest über `tools/pruefprotokoll_erstellung.js` für alle sechs
Testcases, statt das Tool nur manuell anzustoßen und den PDF-Output von
Hand zu prüfen (wie bisher bei jeder Feinschliff-Runde). Bewusst KEIN
reiner "läuft ohne Exception durch"-Test - das wäre zirkulär, da die App
dann nur gegen sich selbst verglichen würde. Stattdessen zwei echte,
unabhängige Referenzquellen:

1. **`bauteile.md`** (über `parseBauteile()` aus `generate_anlage.js`,
   bereits vorhandener Parser, wiederverwendet statt neu geschrieben) -
   RCD-Werte `iA`/`tA`/`uB` sind dort per Definition hinterlegt (nicht aus
   der Verdrahtung ableitbar, siehe `bauteile.md`s eigener Kopfkommentar) -
   ein GENUINER Soll-Ist-Vergleich gegen die gemessenen `Imess`/`Auslösezeit`/
   `Umess`-Werte.
2. **Fachliche Grundregeln ohne exakten Sollwert:** `Riso Verbraucher ohne`
   muss in JEDEM der sechs Testcases `>999MΩ` sein (kein Testcase modelliert
   einen echten Isolationsfehler) - genau die Art Regression, die beim
   `testcase_05`-Fund (Trennstellen-Bug, siehe oben) real aufgetreten wäre,
   hätte es diesen Test schon gegeben. `Zs`/`Zi`/`Ik` haben dagegen KEINEN
   unabhängig vorgegebenen Sollwert (kommen aus der Widerstands-Netzwerk-
   Berechnung des Graphen) - dort nur Plausibilitätsprüfung (positive Zahl).

**Voraussetzung: `tools/pruefprotokoll_erstellung.js` wurde dafür
`require()`-bar gemacht** (Refactor, keine Verhaltensänderung) - die
Mess-Schleife aus `main()` in eine neue Funktion `berechneProtokoll(testcase)`
ausgelagert, die `{ anlage, zeilen, erprobenPunkte, ergebnisse }` liefert
(`zeilen`/`erprobenPunkte` wie bisher für `fuelleProtokoll()`, `ergebnisse`
NEU: eine benannte Zusammenfassung pro Stromkreis - `{sk, rpe, riso, zi,
ikLn, zs, ik, rcdName, rcdImess, rcdAuslZeit, rcdUmess}` - für den Test).
`berechneProtokoll()` hat bewusst KEINE Datei-/PDF-Nebenwirkungen (kein
`fs.writeFileSync`, kein `page.pdf()`) - diese bleiben in `main()`, das
`berechneProtokoll()` aufruft und danach wie gehabt Fahrplan-JSON + PDF
schreibt. `module.exports = { berechneProtokoll }` plus
`if (require.main === module)`-Guard um den `main()`-Aufruf, analog zum
bereits bestehenden Muster in `generate_anlage.js`. Regressionstest direkt
im Anschluss (`node tools/pruefprotokoll_erstellung.js testcase_04 ...`):
identische Werte wie vor dem Refactor (0,54Ω/383,3A etc.).

**Ergebnis: 84 neue Assertions (6 Testcases × 14 Stromkreise insgesamt),
alle PASS.** `npm test` jetzt 322 Tests (238 + 84), Laufzeit ~55s → ~88s
(gemessen, deckt sich mit der vorab abgeschätzten Kostenkalkulation).
Eingebunden in `package.json`s `test`-Skript, direkt nach
`test_schraubendreher.js` und vor `run_tests.js`.

### `tools/demo_erstellung.js` (2026-10-26)

**Zweck:** erzeugt eine Demo-Anlage aus einer einfachen Anforderung, statt `netzplan.md` und
`bauteile.md` von Hand zu schreiben (siehe Ticket sim-m31). Demos liegen unter `demos/demo_NN/`
und nicht unter `tests/visuell/`, weil `run_tests.js` jeden Unterordner von `tests/visuell/` als
Testcase mitprüft und der Testlauf nicht wachsen soll. Die von Hand gebaute Anlage zur ausgefüllten
Vorlage (früher `demos/demo_01`, aus der der Skill abgeleitet wurde) liegt als Referenz in
`tests/visuell/referenz/vorlage_anlage.json`; `run_tests.js` prüft nur Ordner `testcase_NN`.

Eine Demo, die als festes Prüfstück dienen soll, wird zum Testcase (sim-qlp): Ordner nach
`tests/visuell/testcase_NN/` verschieben, Kopf der `anforderung.md` anpassen und mit
`node tools/demo_erstellung.js testcase_NN` neu erzeugen (das Werkzeug liest dann
`tests/visuell/testcase_NN/anforderung.md`). Danach `anlage.svg` als Referenzbild rendern und den
Testcase in die `TESTCASES`-Listen von `test_pruefprotokoll.js` und `test_fahrplan_ausfuehrung.js`
aufnehmen. So entstanden `testcase_08` (aus demo_08) und `testcase_10` (Sonderfälle, sim-unq); `testcase_07` (aus demo_06) ist in testcase_10 aufgegangen.

```
node tools/demo_erstellung.js demo_02 --neu        # legt demos/demo_02/anforderung.md aus der Vorlage an
node tools/demo_erstellung.js demo_02              # erzeugt alles aus der Anforderung
node tools/demo_erstellung.js demo_02 --nur-modell # nur netzplan.md, bauteile.md, anlage.json, graph.json
```

**Eingabe:** `demos/demo_NN/anforderung.md`, kopiert aus `demos/anforderung_vorlage.md`. Drei
Tabellen mit festen Auswahlwerten (die erlaubten Werte stehen oben in der Vorlage, Quelle:
`docs/referenz/bauteilwerte.md`): **Anlage** (Name, Netzform, Hauptschalter 2/3-polig und Ampere,
optional Vorimpedanz und Fehler Einspeisung L/N), **Gruppen** (RCD Pole 2/4/`ohne`, Typ,
Fehlerstrom, Nennstrom, Selektiv, Abklemmen, optional Fehler L/N), **Stromkreise** (Gruppe, Ziel,
Endstelle, Anzahl Dosen, LS Pole 1/3, Charakteristik, Ampere, Phase, RCD-Test ja/nein, optional Fehler
L/N in Ω, optional AFDD ja/nein). Eine neue Gruppe ist eine zusätzliche Zeile in `Gruppen` plus die
Stromkreise mit dieser Gruppen-ID.
Zi und Zs sind keine Spalten mehr (sim-r65): Mit RCD wird Zi gemessen und eingetragen, ohne RCD
Zi und Zs, eingetragen und geprüft wird dann Zs. Eine Anforderung mit den alten Spalten `Zi`/`Zs`
wird mit einer Meldung abgelehnt.

**Ablauf:** Anforderung parsen und prüfen (alle Meldungen auf einmal) -> `netzplan.md` und
`bauteile.md` schreiben (Netz-IDs fortlaufend vergeben) -> `generate_anlage.js`
(`generiereAnlage()`, `generiereGraph()`) -> `anlage.json` und `graph.json` schreiben ->
Verdrahtungsprüfung `tools/pfad_zur_einspeisung.js <demo> --alle` (vergleicht für jeden Stromkreis
und jede Phase plus N den Pfad Endstelle -> Einspeisung zwischen `graph.json` und dem gerenderten
Kasten, bricht bei Abweichung ab) -> `tools/pruefprotokoll_erstellung.js`
(`fahrplan.json`, `pruefprotokoll.pdf`) -> `tools/fahrplan_beschreibung.js` (`fahrplan.pdf`).
`netzplan.md` und `bauteile.md` bleiben die Quelle für den Generator, sind aber erzeugt und
werden nicht von Hand geändert.

**Vom Werkzeug abgeleitet (nicht in der Anforderung):** Netz-IDs, Farben (L1 schwarz, L2 braun,
L3 grau, N blau, PE gn-ge), Leiterquerschnitte nach LS-Nennstrom (6/10 A = 1,5 mm², 13/16 A = 2,5,
20/25 A = 4, 32 A = 6, 35 bis 50 A = 10, 63 A = 16), Hauptschalterseite 10 mm² und Einspeisung
16 mm² (bei 35 A), PE-Zubringer 2,5 mm², gemeinsame N-Ader der Gruppe mit dem größten Querschnitt
ihrer Stromkreise, Klemmen (bei 3-poligem Hauptschalter L1/L2/L3/N/PE, bei 2-poligem nur PE),
Hutschienen (H1 Hauptschalter, dann Gruppen der Reihe nach bis 16 TE je Schiene, zuletzt
Reihenklemmen; mit der optionalen Spalte `Hutschiene` je Gruppe gibt die Anforderung sie vor,
sim-66k, `verteileAufHutschienen()`), Namen (RCD1, RCD2, ..., LS<n> zu SK<n>, Reihenklemme_*, Endstelle_*), RCD-Prüfwerte
(tA 22 ms, IA = 60 % des Nennfehlerstroms, UB 1 V), Steckdosen-Raster (je Block von höchstens 3
Stromkreisen eine Reihe mit einer Dose je Stromkreis, weitere Dosen darunter; der Schaltkasten
ist 640 px breit, eine Zelle 190 px, mehr als 3 Spalten ragen über den Rand), Spannung der Stromkreise (400 V, wenn ein Stromkreis
dreiphasig ist, sonst 230 V).

**Kennzeichnung (sim-mb5):** Mit den Spalten `LS Kennzeichen`/`RCD Kennzeichen` oder dem
Abschnitt `## Legende` schreibt das Werkzeug in `bauteile.md` die Spalte `Kennzeichen` (`Standard`,
`fehlt` oder Text) und einen Abschnitt `## Legende` (Bauteil, Kennzeichen, Text).
`generate_anlage.js` setzt daraus `kennzeichen` an LS, RCBO und RCD (Standard nach
`standardKennzeichen()`, `null` = unbeschriftet) und `anlage.kennzeichnung.legende`
(`[{ bauteil, kennzeichen, text }]` oder `null`); `pruefeKennzeichnungDerAnlage()` lehnt eine
Legende ab, die der Beschriftung widerspricht, und doppelte Kennzeichen. Ohne
`anlage.kennzeichnung` bleibt alles wie vorher. `view/schaltkasten.js` zeichnet ein Schild mit
`kennzeichen` an das Gerät (`data-kennzeichen`), `view/steckdosen.js` die Legende unter die
Dosen (`data-legende`). `nrSoll()` in `tools/pruefprotokoll_erstellung.js` bestimmt Nr. je
Schutzorgan: Gerät, sonst Legende, sonst die kleinste freie Nummer der Art; dann trägt der Schritt
`protokollEintragen` im Ziel `frei: { art, geraet, belegt }`. Der Check
(`richtigeZelle()`, `pruefeEigeneKennzeichen()`) lässt dort jedes passende eigene Kennzeichen
gelten, je Gerät eindeutig. Regeln in `model/kennzeichen.js`, gemeinsam für Check, Fahrplan und
Demo-Werkzeug.

**Dosen-Schilder (sim-2ax):** Spalte `Dosen Kennzeichen` im Demo-Werkzeug (je Dose leer, `ja`,
`fehlt` oder `SKn`). In `bauteile.md` steht ein vom Standard abweichendes Schild hinter der Zelle
der Platzierung (`SK1#SK4`, `SK3#fehlt`, `SK5#ja`). `generate_anlage.js` setzt bei einer Anlage mit
Kennzeichnung je Platzierung `schild` (Text auf dem Schild, ohne Schild fehlt das Feld) aus
`kennzeichenDerAnlage()` in `model/kennzeichen.js`, dem Soll für Nr., das auch `nrSoll()` im
Fahrplan nutzt. Standard nach `DOSEN_MIT_SCHILD`. `view/steckdosen.js` zeichnet das Schild in
einem eigenen Streifen über jeder Reihe (`data-dosen-schild`), den es nur gibt, wenn eine Dose ein
Schild hat. `dosenSchildMaengel()` liefert fehlende und falsche Schilder, `dosenMangelPunkt()` den
Mängel-Punkt dazu (Name mit „Dose“, jedes Schlüsselwort aus Teilen wie `Dose + Beschriftung`).
Fehlt er, lehnt das Demo-Werkzeug ab, der Fahrplan-Generator meldet einen Hinweis. Schlüsselwörter
aus Teilen mit ` + ` prüft der Check mit `passtSchluesselwort()`: alle Teile müssen in derselben
Zeile stehen (sim-6bp, Festlegung Mensch; die Linien auf Seite 2 sind einzelne Felder, der Check
verbindet sie mit Zeilenumbruch). Der Fahrplan schreibt alle Teile als eine Zeile.

**Klappdeckel (sim-brg):** Spalte `Klappdeckel` im Demo-Werkzeug (je Dose leer/`nein`, `ja`,
`fehlt`), in `bauteile.md` hinter der Zelle der Platzierung (`SK1+Deckel`, `SK2#fehlt+Deckel fehlt`).
`anlage.json` bekommt je Platzierung `klappdeckel`: `true` (die View zeichnet den Deckel), `'fehlt'`
(nötig, aber nicht da) oder kein Feld (keiner nötig). `fehlendeKlappdeckel()` und
`schutzartMangelPunkt()` in `model/besichtigungsregeln.js` liefern Befund und Mängel-Punkt;
`betriebsmittelBefunde()` macht daraus das n.i.O. für Fahrplan und Check. `messspitzeSetzen()` in
`tools/messgeraet_steuerung.js` und `controller/fahrplan_ausfuehrung.js` klappt einen geschlossenen
Deckel vor dem Setzen auf, der Fahrplan hat dafür keinen eigenen Schritt.

**Fehlerwiderstände (sim-vdo):** Die Fehler aus der Anforderung landen in der Fehlertabelle von
`netzplan.md` (Spalten Netz, Widerstand, Ort) und damit in `graph.fehlertabelle`. Eine Zahl gilt
für den ersten Außenleiter, `a / b / c` je Außenleiter. Stromkreis-Fehler sitzen auf der Zuleitung
Reihenklemme -> Endstelle (L je Außenleiter, N), Gruppen-Fehler am RCD-Ausgang (L: auf jeder Ader
vom RCD zu einem LS derselbe Wert, damit jeder Stromkreis ihn einmal sieht; N: auf der
gemeinsamen N-Ader der Gruppe), Fehler Einspeisung auf den Netzen Einspeisung -> Hauptschalter bzw.
L-/N-Klemme, also vor der Zref-Messstelle. Die App zählt für Zi L- und N-Pfad, für Zs nur den L-Pfad
(kein PE-Teilgraph, siehe sim-0cf); Zref wird auf L1 und N gemessen, ein Einspeisungsfehler auf L2/L3
geht deshalb in den Spannungsfall ein. Die Vorimpedanz steht als Zeile `Vorimpedanz` in den
Kopfdaten von `bauteile.md`, `generate_anlage.js` übernimmt sie als `anlage.vorimpedanz_ohm`
(ohne Eintrag kein Feld, die App rechnet dann mit 0,14 Ω). Beispiel mit allen Fehlerorten:
`tests/visuell/testcase_09`, Sollwerte von Hand in `tests/visuell/test_pruefprotokoll.js`
(`SOLL_FEHLERORTE`).

**Riso Elektronik (sim-qha):** optionale Spalte `Riso Elektronik (MΩ)` je Gruppe (nur RCD Typ
B/B+) und je Stromkreis (nur LS mit AFDD), Zahl > 0. Landet in `bauteile.md` (Spalte nur, wenn
ein Wert gesetzt ist) und als `riso_elektronik_mohm` am RCD bzw. LS in `anlage.json`; die App
nimmt ihn statt des Standards (`berechneRisoElektronikWiderstand()`). Beispiel: `demos/demo_20`,
Test `tests/visuell/test_riso_elektronik.js`.

**Hutschienen (sim-kfb):** `PE-Klemme mit Hutschiene verbunden (ja/nein)` an der Anlage (leer =
ja; bei nein fehlt `PE-Klemme.io3` im Bond von H1) und Spalte `PE-Klemme (ja/nein)` je Gruppe
(eigene `PE-Klemme_<Hx>` auf der Hutschiene der Gruppe: Ader von `PE-Klemme.io2` an
`PE-Klemme_<Hx>.io1`, `io3` im Bond der Hutschiene). `generiereAnlage()` schreibt je Hutschiene
`name` und `pe_netz` (null ohne PE), dazu `hutschiene_hauptschalter` und
`hutschiene_reihenklemmen`, bei einer eigenen PE-Klemme `hutschienen[i].pe_klemme`.
`view/schaltkasten.js` zeichnet am rechten Ende jeder Hutschiene einen Messpunkt
(`data-bauteil = Hx`) und die eigene PE-Klemme. Der Fahrplan misst Rpe jeder Hutschiene mit
PE-Klemme bzw. PE-Reihenklemmen gegen die PE-Klemme (`messeRpeHutschiene()`). Beispiel:
`demos/demo_19`.

**PE-Fehler (sim-24c):** `Fehler PE (Ω)` je Stromkreis (Kontakt `Reihenklemme_PE_SK<n>.io2`),
`Fehler PE Einspeisung (Ω)` (`PE-Klemme.io1`) und `Fehler PE-Klemme Zubringer (Ω)` (`PE-Klemme.io2`)
an der Anlage, je eine Zahl. Sie landen als Kontaktfehler mit Pin in der Fehlertabelle von
`netzplan.md` (Spalte `Pin` nur, wenn es Kontaktfehler gibt) und damit in `graph.PE.kontakte`.
Beispiel mit Sollwerten: `tests/visuell/testcase_09`.

**Drehfeld (sim-wme):** Optionale Spalte `Drehfeld (rechts/links)` je Stromkreis, leer = rechts,
`links` nur bei 3-poligem LS. Bei `links` sind L2 und L3 an der Endstelle vertauscht angeklemmt
(`Endstelle_SK<n>.i2` am L3-Netz, `.i3` am L2-Netz); die Reihenklemmen bleiben richtig. Das
Messgerät zeigt an diesen Dosen `3.2.1.`, der Fahrplan kreuzt beim Rechtsdrehfeld n.i.O. an.
Beispiel: `demos/demo_18`.

**AFDD (sim-i4f):** Optionale Spalte `AFDD (ja/nein)` je Stromkreis, leer oder fehlend = nein.
Ein LS mit AFDD wird wie in `testcase_05` Gruppe G2 gebaut (docs/KONZEPT.md "AFDD"): 2-poliges
Kombigerät (`bauteile.md` Pole 2, Spalte `AFDD` = `ja`, die Spalte gibt es nur, wenn ein AFDD
vorkommt), 2 TE, eigene N-Ader vom RCD-N-Ausgang zum LS (`LS<n>.i2`) und geschaltetes N vom LS
(`LS<n>.o2`) zur N-Reihenklemme. Die gemeinsame N-Ader der Gruppe gibt es nur noch für LS ohne
AFDD. Der Gruppen-Fehler N sitzt auf der gemeinsamen N-Ader und auf jeder eigenen N-Ader eines
AFDD-LS, jeder Stromkreis sieht ihn also genau einmal. Erlaubt nur bei 1-poligem LS in einer
Gruppe mit RCD (Entscheidung Mensch: ein AFDD wird üblicherweise mit RCD eingesetzt).

**Prüfregeln:** gültige Werte je Feld; Gruppe und Phase existieren; 2-poliger RCD höchstens 2 LS,
nur 1-polig und alle auf derselben Phase; 4-poliger RCD höchstens 6 LS, 3-poliger Hauptschalter
und Stromkreise auf L1, L2 und L3; RCD-Nennstrom größer als jeder LS; Gruppe ohne RCD genau ein
Stromkreis; 3-poliger LS nur mit 3-poligem Hauptschalter, ohne Phase und mit Drehstromsteckdose
oder 5-poliger Anschlussdose (1-polig: Steckdose oder Lichtauslass); bei 2-poligem Hauptschalter
nur Phase L1; höchstens 16 TE je Gruppe; AFDD nur bei 1-poligem LS in einer Gruppe mit RCD.

**Bewusste Grenzen der ersten Fassung:** mehr als ein Stromkreis in einer
Gruppe ohne RCD nicht möglich; die Netzform (TN-S, TN-C-S, TT) ist nur eine Beschriftung, der
Generator unterscheidet sie nicht; Fehler auf PE und Isolationsfehler sind nicht möglich (sim-0cf).

**Pfade für Demos:** Die Werkzeuge in `tools/` bilden den Pfad als `tests/visuell/<name>`. Mit
einem relativen Namen wie `../../demos/demo_02` laufen sie ohne Codeänderung auch für `demos/`
(`demo_erstellung.js` übergibt den Namen automatisch so). `fahrplan.json` enthält dann den Pfad
`tests/visuell/../../demos/demo_02/anlage.json`. Im lokalen Browser funktioniert das, auf GitHub
Pages ist es nicht geprüft.

**Test:** `tests/visuell/test_demo_erstellung.js` (Teil von `npm test`, ohne Browser, in
Temp-Ordnern): Die Vorlage erzeugt dieselbe `anlage.json` wie die von Hand gebaute Referenz
`tests/visuell/referenz/vorlage_anlage.json` (verglichen ohne Netz-IDs); zweite Gruppe mit 4-poligem RCD Typ B; dritte Gruppe wandert auf eine
zweite Hutschiene; 3-poliger LS ohne RCD (wie testcase_06); 4-poliger RCD mit 3-poligem LS und
Drehstromsteckdose (wie testcase_05); 2-poliger Hauptschalter (wie testcase_01); Fehlerwiderstand
in `graph.json`; Fehler an Stromkreis, Gruppe und Einspeisung ergeben je Ader die richtige Summe
auf dem Pfad zur Einspeisung, Vorimpedanz in `anlage.json` (sim-vdo); PE-Fehler als Kontaktfehler (sim-24c); LS mit AFDD als 2-poliges
Kombigerät mit eigener N-Ader, Gruppen-Fehler N je Stromkreis einmal (sim-i4f); abgelehnte Anforderungen mit
der erwarteten Meldung (u. a. `SK01`, `16abc`, negativer oder unlesbarer Fehlerwiderstand, falsche
Anzahl Werte je Außenleiter, Gruppen-Fehler ohne RCD, Vorimpedanz 0, alte Spalte
`Fehler Zuleitung (Ω)`, AFDD an 3-poligem LS, ohne RCD oder mit ungültigem Wert, unlesbare RCD-Polzahl, die nicht still als `ohne` gilt). Bei den erzeugten Anlagen muss jede L1/L2/L3/N-Ader jedes Stromkreises über
`istSpannungFuehrend()` mit der Einspeisung verbunden sein. Zusätzlich prüft der Test im headless
Browser, dass bei `testcase_08` und `testcase_10` (Sonderfälle: AFDD, Linksdrehfeld, Hutschienen und PE, Riso Elektronik; seit sim-unq statt der Demos) alle Pfade im Graphen und
im gerenderten Schaltkasten gleich sind (`pruefeVerdrahtung()`).

**Review (Codex, Ticket sim-m31):** Drei Befunde umgesetzt. Stromkreisnamen müssen kanonisch sein
(`SK<Nummer>` ohne führende Null, `SK01` erzeugte sonst einen Absturz im Generator). Zahlen werden
vollständig gelesen (`16abc` ist ungültig), der Fehlerwiderstand muss leer oder eine Zahl ab 0 sein.
Die Verdrahtungsprüfung prüft alle Stromkreise und Phasen und nicht nur die erste Phase des ersten
Stromkreises.


### `tools/referenzbilder.js` (2026-11-29, sim-7xl)

Erzeugt die Referenzbilder `tests/visuell/testcase_NN/anlage.svg` neu. Vorher entstanden sie
jedes Mal mit einem Wegwerf-Skript, das den Render-Code aus `tests/visuell/run_tests.js` kopierte
(sim-qlp, sim-kfb, sim-q3h, sim-8as). Jetzt exportiert `run_tests.js` `starteServer()`,
`renderTestcase()` und `normalisiere()` (der Testlauf startet nur bei direktem Aufruf), und das
Werkzeug nutzt genau diese Funktionen: Referenzbild und Prüfung können nicht auseinanderlaufen.

- Ohne Testcase-Namen alle `tests/visuell/testcase_NN`, sonst die genannten.
- Vergleich wie in `run_tests.js` (normalisierte Leerzeichen); Ausgabe je Testcase `neu`,
  `geändert` oder `unverändert`. Nur geänderte bzw. neue Dateien werden geschrieben.
- `--pruefen`: nichts schreiben, Exit-Code 1 bei Abweichung (dieselbe Aussage wie `run_tests.js`,
  aber ohne die übrigen Prüfungen).
- `--vergleich <ordner>`: je geändertem Testcase `<name>_vorher.png` (aus der alten `anlage.svg`)
  und `<name>_nachher.png`, doppelte Auflösung, für die Abnahme durch den Menschen.
- Als Modul: `rendereReferenzbilder(testcases, { schreiben, vergleich })`; die Kommandozeile liest
  `leseArgumente()` (der Ordner hinter `--vergleich` ist kein Testcase-Name, unbekannte Optionen
  sind ein Fehler), getestet ohne Browser in `tests/visuell/test_referenzbilder.js`.

### `tools/anlagen_reproduzieren.js` (2026-11-16)

**Zweck (sim-ki2):** Prüft, ob sich jede aus einer Anforderung erzeugte Anlage mit dem heutigen
Stand von `tools/demo_erstellung.js` und `tests/visuell/generate_anlage.js` unverändert neu erzeugen
lässt. Vorschlag von Codex, der diesen Vergleich in mehreren Reviews als Wegwerf-Skript gebaut hatte.

**Ablauf:** Alle Ordner mit `anforderung.md` unter `demos/` und `tests/visuell/testcase_NN/` suchen,
je Ordner `erzeugeModell()` in einen Temp-Ordner (mit dem Ordnernamen als Demo-Name, der steht in
`netzplan.md`) und `netzplan.md`, `bauteile.md`, `anlage.json`, `graph.json` zeichengenau mit dem
eingecheckten Stand vergleichen. Gemeldet werden je Datei die ersten drei abweichenden Zeilen mit
Zeilennummer, dazu der Befehl zum Neuerzeugen. Eine abgelehnte Anforderung zählt als Fehler.

**Bewusst nicht:** Fahrplan und Prüfprotokoll (bräuchten den Browser und mehrere Minuten,
Entscheidung Mensch). Testcases ohne `anforderung.md` (von Hand gebaut) sind nicht betroffen.

```
node tools/anlagen_reproduzieren.js            # alle, Exit-Code 1 bei Abweichung
node tools/anlagen_reproduzieren.js demo_15    # nur diese (auch testcase_NN)
```

**Test:** `tests/visuell/test_anlagen_reproduzieren.js` (Teil von `npm test`, Entscheidung Mensch):
jede gefundene Anlage ist gleich; eine Kopie von `demo_15` mit geändertem LS-Nennstrom wird als
Abweichung in `bauteile.md` und `anlage.json` erkannt; eine ungültige Anforderung liefert die
Prüfmeldungen. Wer `demo_erstellung.js` oder `generate_anlage.js` absichtlich ändert, erzeugt die
betroffenen Anlagen danach neu (`node tools/demo_erstellung.js <name>`) und checkt sie mit ein.
### `tools/orchestrate.js` (2026-12-26, sim-05a)

Orchestrate-Skript für die Agenten. Ersetzt die zuerst geplante Umstellung auf Gas City (sim-n1i),
die im Trockentest nicht anlief. Konzept und Entscheidungen: Kommentare in sim-05a (Punkte A
bis I). Regeln für die Agenten: `AGENTS.md`, „Stopps für den Menschen“ und „Orchestrate-Skript“.

Aufbau, zweigeteilt für die spätere eigenständige Version (sim-z3g):

- `tools/orchestrate/kern.js`: der Ablauf, ohne Projektbezug. Reihenfolge nur nach Labels und
  einem gemerkten Zustand: kein Label und noch nichts gelaufen → Umsetzer; `review` → Codex
  (gezählt werden alle Kommentare von `codex` am Ticket, auch von Hand gemachte Reviews; ab `reviewsBisRueckfrage` fragt das Skript vor jedem weiteren Review, ob es sich
  lohnt); nach dem Review → Umsetzer bewertet in seiner fortgesetzten Sitzung; `frage` → Frage
  im Terminal; `falscher-agent` → Rückfrage, ob der andere Umsetzer übernimmt. Alles von außen
  (Beads, Agenten, Kontingent, Terminal) kommt als Adapter, deshalb testet
  `tests/visuell/test_orchestrate.js` den Ablauf mit Attrappen ohne Tokens. Die Suite entfernt
  am Anfang die Wächter-Umgebung eines Laufs (`ORCHESTRATE_LAUF`, `GIT_CONFIG_*`, Wächter-Ordner
  im PATH), weil sie eigene Wegwerf-Repos und Wächter anlegt und darin committet. So ist sie
  auch grün, wenn ein Umsetzer sie im Lauf mit `npm test` startet.
  Hängt eine Prüfung (etwa ein Promise im Terminal-Dialog ohne Timer), endete Node früher still
  mit 0 und `npm test` blieb grün (sim-egh). Jetzt hat jede Prüfung eine Zeitgrenze für das Warten
  auf ihr Promise (120 s, dann FAIL mit Namen; synchrones Blockieren unterbricht sie nicht), und endet der Prozess, ohne bis zum Ende gelaufen zu sein, meldet er `ABBRUCH`
  mit der zuletzt begonnenen Prüfung und endet mit 1.
  Getestet wird nur vom Umsetzer (sim-ynf): Die Aufträge zum Umsetzen, Bewerten und nach einer
  Antwort verlangen gezielte Tests während der Arbeit und genau einen vollen Test am Ende
  (`test` in `orchestrate.config.json`), bei Rot bessert er im selben Schritt nach. Das Skript
  startet keinen eigenen Test mehr; vorher lief der volle Test je Runde zwei- bis dreimal.
  Ab `reviewsBisRueckfrage` verlangt der Bewertungsauftrag vom Umsetzer, wenn er `review` erneut
  setzt, die Zeile `Empfehlung weiteres Review: ja|nein – <Begründung>` (sim-l7i). Bei der
  Rückfrage zeigt das Skript sie neben dem letzten Review an (`empfehlungDes()`: nur aus einem
  Kommentar des Umsetzers nach dem letzten Review, Zeile für Zeile, auch als Aufzählung oder fett;
  Zitate mit `>` zählen nicht, verlangt sind `ja` oder `nein` mit Begründung), sonst „keine
  Empfehlung“. Bewerten und Antwort enthalten außerdem die Regel, größere Folgearbeit als
  eigenes Ticket vorzuschlagen (Label `frage`) statt sie mitzumachen.
- `tools/orchestrate/agenten.js`: Kommandozeilen der CLIs, Start in eigener Prozessgruppe (Ctrl+C
  erreicht nur das Skript), Zeitgrenze, Auswertung von Sitzung, Tokens, Kontingent und
  Nutzung außerhalb des Abos aus `claude -p --output-format stream-json`, `codex exec --json`
  und `agy -p --output-format json` (das Format von agy ist nicht dokumentiert, die Auswertung
  sucht deshalb tolerant nach den Feldern). Tokens weist `tokenTeile()` getrennt aus (sim-gxt):
  neu verarbeitet, aus dem Cache gelesen, Ausgabe. Eine Summe wäre irreführend, weil
  Cache-Lesezugriffe bei langen Sitzungen den Großteil ausmachen (im Lauf an sim-2ax 6,5 Mio. von
  6,7 Mio.) und das Kontingent kaum belasten. Die CLIs zählen verschieden: Bei Claude ist neu
  `input_tokens + cache_creation_input_tokens`, Cache `cache_read_input_tokens`; bei Codex
  enthält `input_tokens` schon `cached_input_tokens`, neu ist die Differenz; bei agy ist
  `input_tokens` ohne Cache, Cache `cache_read_tokens`. Felder werden auch in camelCase gelesen;
  gibt eine CLI nur eine Summe (`total_tokens`), steht sie unaufgeteilt unter „neu“. Anzeige nach jedem Schritt und in der
  Zusammenfassung z.B. „140k neu, 6,5 Mio. aus dem Cache, 40k Ausgabe“, `verbrauch.jsonl` mit
  den drei Werten je Agent (ältere Einträge haben noch eine Summe).
  Testläufe des Umsetzers zeigt das Skript live an (sim-9cc): `starteProzess()` reicht die
  Ausgabe an `testBeobachter()` (`agenten.js`), der aus den Ereignissen der CLI Start und Ende
  jedes Befehls liest (`befehlsEreignisse()`: Claude `tool_use`/`tool_result`, Codex
  `item.started`/`item.completed` vom Typ `command_execution`, agy `step_update` mit
  `step_type: tool`, `ACTIVE`/`DONE`). Nur Befehlswerkzeuge zählen (Claude `Bash`, agy
  `run_command` mit `CommandLine`), nicht etwa Datei schreiben. Als Testlauf zählt der Befehl aus
  `test` in der Konfiguration an der Stelle eines Befehls: am Anfang, nach `;`, `&&`, `||`, `|`,
  `(`, Zeilenumbruch oder `do`/`then`/`else`, auch mit Variablen davor und in einer Shell-Hülle.
  Als Argument (`echo npm test`), in Anführungszeichen, in einem Kommentar oder im Inhalt eines
  Heredocs zählt er nicht (sonst wäre ein Ticketkommentar mit „npm test grün“ ein Testlauf).
  Die Erkennung ist eine Heuristik nur für die Anzeige, kein Shell-Parser: Ausgefallene Fälle
  (etwa `echo "<<EOF"` vor einem Testaufruf) können eine Meldung verschlucken, in den Ablauf
  greift sie nie ein. Die Anzeige nennt den Befehl nicht, weil der Kern für andere Projekte gedacht
  ist: „[08:41] claude: Tests laufen …“, „[08:46] claude: Tests fertig (4 min)“, die
  5-Minuten-Zeile ergänzt „– gerade: Tests laufen seit N min“. Ein Ergebnis (grün/rot) zeigt sie
  nicht: Die Umsetzer leiten die Ausgabe meist in eine Datei und hängen weitere Befehle an, der
  Exit-Code des Aufrufs sagt dann nichts über den Test.
- `tools/orchestrate/kontingent.js`: Abo-Prüfung (`claude auth status`, `codex login status`,
  `agy usage`) und Restkontingent. Codex über `codex app-server` mit der Lese-Methode
  `account/rateLimits/read`, agy über `agy usage`, beides ohne Modellaufruf. Claude meldet sein
  Kontingent nur in einem Lauf (`rate_limit_event`); der letzte Wert wird gemerkt, älter als eine
  Stunde → Mini-Aufruf mit Haiku.
- `tools/orchestrate/beads.js`: `bd show/comments --json`, Kommentare und Labels unter der
  jeweiligen Kennung.
- `tools/orchestrate/anzeige.js` (sim-99g): Darstellung im Terminal. Eine Frage erscheint als
  Block mit Kopf (Ticket, Titel, wer, wann), vollständig und auf Terminalbreite umgebrochen
  (Absätze und Einzug bleiben), Zeilen `Vorschlag: …` hervorgehoben. Die Antwort ist mehrzeilig
  (Ende mit leerer Zeile, leere erste Zeile = später), `ok` übernimmt alle Vorschläge und wird
  ausgeschrieben ins Ticket gestellt. Ein von Hand getipptes `ok` als erste Zeile beendet die
  Eingabe sofort ohne leere Zeile (sim-5ae), eingefügtes `ok` oder eines mit Folgezeilen nicht.
  Davor zeigt das Skript die Antwort und fragt `[J/n]` (nur
  Enter, `j` oder `ja` übernimmt, `n`/`nein` heißt neu eingeben, sonst fragt es erneut). Die
  übrigen Rückfragen bekommen denselben Kopf in kurz, Einzelheiten (letztes Review, Empfehlung,
  Ablehnung) darunter. Farbe nur im Terminal und nicht bei `NO_COLOR`. Die Aufträge an den
  Umsetzer geben dafür eine feste Fragenform vor (`FRAGENFORM` in `kern.js`: nummeriert, je
  Frage eine Zeile `Vorschlag:`, jede Antwortmöglichkeit für sich verständlich, also
  „A) wie beschrieben“ statt „A) so“). Der Kern reicht die Frage ungekürzt mit Kopfdaten an
  `io.frage(text, info)` weiter, `io.bestaetige(text, details)` bekommt die Einzelheiten. Die
  Eingabe liest `terminalSitzung()` über eine Warteschlange von Zeilen, damit beim Einfügen
  mehrerer Zeilen auf einmal keine verloren geht (`rl.question` fängt nur die erste). Die
  Sitzung schaltet die Einfügemarkierung des Terminals ein (bracketed paste, `\x1b[?2004h`, am Ende
  wieder aus); readline meldet sie als Tasten `paste-start`/`paste-end`. So weiß sie auch bei
  einer Einfügung in mehreren Datenblöcken, welche Zeilen eingefügt und welche getippt sind:
  Eine eingefügte Leerzeile beendet die Antwort nie (Absätze), und die Bestätigung nimmt nur
  getippte Zeilen. Für Terminals ohne Markierung zählt bei der Bestätigung zusätzlich nichts, was
  in den ersten 300 ms nach der Aufforderung ankommt, und eine Leerzeile, hinter der schon
  weitere Zeilen warten, gehört ebenfalls zur Antwort. Eingefügte Leerzeilen am Anfang werden
  übersprungen. Grenze: Ohne Markierung ist das nur ein zeitlicher Schutz; kommt ein zweiter
  eingefügter Block erst nach einer längeren Pause, kann er bestätigen. Gängige Terminals
  unterstützen die Markierung.
- `tools/orchestrate/waechter.js` (sim-bwm): Commit, Push und Schließen erzwingt das Skript selbst,
  weil ohne Terminal niemand eine Rückfrage beantworten kann und agy keine Sperrliste kennt
  (agy läuft deshalb mit `--mode auto`). Drei Ebenen:
  1. Wächter `git` und `bd` in einem Ordner vorn im `PATH`. Sie bestimmen das Unterkommando
     auf einer Kopie der Argumente (globale Optionen mit Wert wie `git -C`, `bd --actor`
     werden übersprungen) und sperren `git commit/push/cherry-pick/revert/am`, `merge` und
     `rebase` außer `--abort`, `tag` außer Auflisten (geprüft nur hinter dem Unterkommando), `bd close/reopen/delete`,
     `bd update` mit Status `closed` (alle Schreibweisen) und `bd dolt push`. Alles andere geht
     unverändert an das echte Programm.
  2. `core.hooksPath` per `GIT_CONFIG_*` mit `pre-commit`/`pre-push`, die bei gesetztem
     `ORCHESTRATE_LAUF` abbrechen und sonst an die Hooks des Repos weiterreichen.
  3. Nach jedem Schritt vergleicht das Skript den aktuellen Commit, die lokalen Tags, die
     Stände aller eingetragenen Ziele beim Server (Fetch-URL und alle Push-URLs je Remote,
     also z.B. GitHub und Forgejo; `git ls-remote`, ein `git fetch` löst deshalb keinen Alarm
     aus) und den Ticketstatus mit dem Stand davor (`pruefeVerstoss`). Bei einer Änderung hält
     es an. Lässt sich ein Stand schon vor dem Schritt nicht abfragen (z.B. Forgejo außerhalb
     des internen Netzes nicht erreichbar), startet der Agent gar nicht; diese Vorprüfung
     läuft vor der Kontingentabfrage, damit dann auch kein Claude-Mini-Aufruf Tokens kostet.
  Schutzgrenze (vom Menschen am 2026-12-26 so angenommen): Ebene 1 und 2 sperren die normalen
  Wege. Mit vollem Programmpfad plus `--no-verify` bzw. vollem `bd`-Pfad lassen sie sich
  umgehen. Ebene 3 erkennt danach Commits, Tags, Pushes zu eingetragenen Zielen und ein
  geschlossenes Ticket, verhindert sie aber nicht (ein Push ist dann schon draußen). Nicht
  erkannt wird ein Push an eine URL, die nicht als Remote eingetragen ist. Ganz ausschließen
  ließe sich das nur mit einer abgeschotteten Umgebung ohne Push-Rechte.
- Abo-Prüfung (sim-05a, zweites Review): nach `git pull` und vor jedem Agenten-Aufruf, auch vor
  dem Mini-Aufruf. Claude: keine Einstellungsdatei (Nutzer, Projekt, lokal, verwaltet) mit
  `apiKeyHelper` oder `env`-Einträgen für API-Key, Token, Basis-URL oder andere Anbieter, dann
  `claude auth status` im Projektordner, im Lauf zusätzlich `apiKeySource` = `none`. Codex:
  jeder Aufruf (`exec`, `login status`, `app-server`) bekommt
  `-c model_provider="openai" -c forced_login_method="chatgpt"`. Diese Vorgaben gelten vor
  jeder `config.toml` (Nutzer oder Projekt). Dazu `codex login status` mit Exit-Code 0 und
  „Logged in using ChatGPT“. Der Claude-Mini-Aufruf läuft im Projektordner und bricht bei
  Abrechnung außerhalb des Abos ab.
- `orchestrate.config.json`: Agenten mit Rolle, CLI, Modell und Rechten, Labels, Grenzen, Test-
  befehl, Befehle vor und nach einem Lauf, Log-Ordner.

Gemerkter Zustand je Ticket (unter `~/.cache/orchestrate/simulator/zustand/`): aktiver Umsetzer
(weicht `--umsetzer` davon ab, fragt das Skript), Sitzungen, letzter Schritt (auch ein noch
offenes Zusatz-Review oder eine ausstehende Antwort auf eine Frage, damit ein Neustart den
Umsetzer auch dann fortsetzt, wenn der Mensch direkt in Beads geantwortet hat) und ein
Überschreiben per `--trotz-rolle`. Ablehnungen gelten nur
innerhalb eines Laufs; `--trotz-rolle` hebt eine frühere Ablehnung (`falscher-agent`) auf.
`--neu` verwirft alles. Nach Codex prüft zusätzlich ein zweiter Agent nur lesend (Modus plan),
wenn trotz Rolle umgesetzt wurde (`zusatzReviewBeiTrotzRolle`) oder der Umsetzer ein Label aus
`zusatzReviewLabels` gesetzt hat. Beim Simulator ist das Gemini bei Claude: das
Bedienbarkeits-Review aus `AGENTS.md`, ausgelöst durch das Label `bedienbarkeit`, das der
Umsetzungsauftrag erklärt und das Skript nach dem Zusatz-Review wieder entfernt.

Ein Weg für alle Reviewer, gleich welche CLI (sim-c3h, löst sim-e43 ab): Das Skript gibt
Ticket, Beschreibung, alle Kommentare und den Arbeitsstand (`git status`, Übersicht, Diff
gegen HEAD; bei mehr als 150 000 Zeichen ohne `*.json`, notfalls gekürzt, jeweils mit Hinweis)
im Auftrag mit (`auftragLesend` in `kern.js`, `arbeitsstandText` in `befehle.js`). Der
Reviewer braucht weder `bd` noch `git`, liest weitere Dateien mit seinen Lese-Werkzeugen und
antwortet mit dem Review-Text; das Skript schreibt ihn unter seiner Kennung ans Ticket. Wie das
Nur-Lesen erzwungen wird, steht allein im Adapter (`agenten.js`): Codex `--sandbox read-only`,
Claude Modus plan mit nur Read, Glob, Grep, agy Modus plan ohne Befehlsfreigaben (agy führt
trotz Freigabe einzelner Befehle auch Umleitungen wie `> datei` aus und bricht beim ersten
abgelehnten Befehl ab; der Adapter weist darauf im Auftrag hin und nennt die eingebauten
Werkzeuge `view_file`, `grep_search`, `find_by_name`, `list_dir`, sonst sucht agy durch Lesen
ganzer Dateien, das kostet viele Tokens). Reviewer und Zusatz-Reviewer dürfen nur
CLIs aus `NUR_LESEN` sein; sonst bricht das Skript beim Start ab (`pruefeLeseRollen`). Eine
neue CLI braucht einen Adapter und, wenn sie prüfen soll, einen Eintrag in `NUR_LESEN`.
Jeder Auftrag geht über stdin an die CLI, nicht als Argument (ein Argument darf unter Linux
höchstens 128 KiB groß sein): `claude -p`, `codex exec -`, agy mit `--input-format
stream-json` und der Zeile `{"event":"user","message":{"role":"user","content":…}}`; agy
antwortet dann ebenfalls als stream-json, die Zeile `event: result` trägt Antwort, Verbrauch
und abgelehnte Aktionen. Ein Lauf mit Status ERROR oder abgelehnter Aktion gilt als
abgebrochen: Das Skript hält mit dem Grund an und schreibt nichts ans Ticket. Lässt sich der
Arbeitsstand nicht lesen (git scheitert), startet kein Review.

Vor dem Lauf holt das Skript den Stand mit `git pull --ff-only --no-rebase` (sim-2qw):
Mitten in einem Ticket liegen immer nicht committete Änderungen, an denen ein Pull per Rebase
(`pull.rebase=true`) scheitern würde. Neues in anderen Dateien wird vorgespult; bei einer
Überschneidung hält das Skript an und nennt den Befehl (`tools/orchestrate/befehle.js`).

Codex läuft mit `--sandbox read-only` und kann deshalb auch nicht in `.beads/` schreiben. Er gibt
sein Review als letzte Nachricht aus (`-o`), das Skript schreibt sie unter der Kennung `codex`
ans Ticket und entfernt das Label `review`.
