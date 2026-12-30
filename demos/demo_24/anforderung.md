# Anforderung – demo_24

Vorlage für eine neue Demo-Anlage. Anlegen mit `node tools/demo_erstellung.js demo_NN --neu`,
Werte ändern, dann `node tools/demo_erstellung.js demo_NN`. Netz-IDs, Leiterquerschnitte, Klemmen,
Hutschienen, Farben und die Prüfwerte des RCD werden vom Werkzeug abgeleitet und hier nicht
eingetragen.

Ausgefüllt ist ein Beispiel. Die von Hand gebaute Anlage dazu liegt in
`tests/visuell/referenz/vorlage_anlage.json`.

## Erlaubte Werte

| Feld                 | Werte                                                                   |
| -------------------- | ----------------------------------------------------------------------- |
| Hauptschalter Pole   | 2, 3                                                                    |
| RCD Pole             | 2, 4, ohne, RCBO                                                        |
| RCD Typ              | AC, A, F, B, B+                                                         |
| RCD Fehlerstrom (mA) | 10, 30, 100, 300, 500                                                   |
| RCD Nennstrom (A)    | 16, 25, 40, 63, 80, 100, 125                                            |
| LS Pole              | 1, 3                                                                    |
| LS Charakteristik    | B, C, D, K, Z                                                           |
| LS Nennstrom (A)     | 6, 10, 13, 16, 20, 25, 32, 35, 40, 50, 63                               |
| Phase (nur 1-polig)  | L1, L2, L3                                                              |
| Endstelle            | Steckdose, Lichtauslass, Drehstromsteckdose, 5-polige Anschlussdose, 5-poliger Kabelabzweigkasten |
| Ja/Nein              | ja, nein                                                                |
| AFDD                 | ja, nein, leer (= nein)                                                 |
| Drehfeld             | rechts, links, leer (= rechts), links nur bei 3-poligem LS              |

Regeln, die das Werkzeug prüft: 2-poliger RCD höchstens 2 LS, 4-poliger RCD höchstens 6 LS,
RCD-Nennstrom größer als jeder LS, eine Hutschiene höchstens 16 TE, vorgegebene Hutschienen ab H2
ohne Lücke, AFDD nur bei 1-poligem LS in einer Gruppe mit RCD.

## Anlage

| Feld                 | Wert                                                                    |
| -------------------- | ----------------------------------------------------------------------- |
| Name                 | Unterverteiler Demo 24 |
| Beschreibung         | Wohnung: Küche mit Herd, Bad mit Durchlauferhitzer am Kabelabzweigkasten, Leitung NYM-J 5x4 an B35 zu dünn (sim-asn) |
| Standort (Raum)      |                                                                         |
| Netzform             | TN-S                                                                    |
| Hauptschalter Pole   | 3                                                                       |
| Hauptschalter (A)    | 63 |
| Vorimpedanz (Ω)      |                                                                         |
| Fehler Einspeisung L (Ω) |                                                                     |
| Fehler Einspeisung N (Ω) |                                                                     |
| Fehler PE Einspeisung (Ω) |                                                                    |
| Fehler PE-Klemme Zubringer (Ω) |                                                               |
| PE-Klemme mit Hutschiene verbunden (ja/nein) |                                                 |

Die Anlagenbezeichnung auf dem Schild im Schaltkasten oben links leitet das Werkzeug aus dem
Ordnernamen ab (demo_21 -> UV D21, testcase_05 -> UV T05); `Name` ist nur die Beschreibung.
`Standort (Raum)` (optional, sim-3jr) ist der Raum des Verteilers, er steht oben links auf der
Steckdosen-Fläche. Beides muss der Prüfling in die Kopfdaten Anlage und Standort übernehmen; der
Check verlangt sie (Zusatztext erlaubt). Ohne Standort genügt dort ein ausgefülltes Feld.

## Gruppen

Eine Gruppe ist ein RCD mit den dahinter liegenden LS. `ohne` bei RCD Pole = LS direkt am
Hauptschalter.

`RCBO` bei RCD Pole (sim-8as): Die Gruppe hat genau einen Stromkreis, sein LS ist ein RCBO (LS mit
eingebautem RCD), direkt am Hauptschalter. 1-poliger LS ergibt einen 2-poligen RCBO (2 TE), 3-poliger
LS einen 4-poligen (4 TE); der RCBO schaltet N mit. RCD Typ, Fehlerstrom und die optionalen
RCD-Spalten unten (Testwerte, Prüftaste defekt, Riso Elektronik) gehören zum RCBO. RCD Nennstrom,
Selektiv, Abklemmen, Fehler L und Fehler N bleiben leer (Nennstrom = der des LS, Fehler am
Stromkreis angeben).

Optional die Messwerte des RCD-Tests als weitere Spalten: `Imess AC (mA)` und `tA AC (ms)` für
die Prüfung mit Wechselstrom (jeder RCD, leer = 60 % von IΔN und 22 ms), `Imess DC (mA)` und
`tA DC (ms)` für die Prüfung mit glattem Gleichstrom (nur Typ B und B+, leer = 58 mA bei 30 mA,
bei anderem Fehlerstrom im selben Verhältnis, und 25 ms). Ein RCD Typ B/B+ bekommt im
Prüfprotokoll zwei eigene Zeilen (F3-n, Wechselstrom und Gleichstrom).

Optional `Prüftaste defekt (ja/nein)`: bei `ja` löst der RCD über die Prüftaste T nicht aus
(leer = nein). Unter Erproben muss dann „FI-Schutzschalter (RCD)“ n.i.O. angekreuzt sein, und die
Anlage hat einen Mangel. Die Messung mit dem Messgerät bleibt normal. Passend dazu unten in
`## Mängel` die Zeile „RCD Prüftaste“ aktivieren und die Nummer des RCD (F3-n) anpassen.

Optional `Hutschiene` (sim-66k): gibt vor, auf welcher Hutschiene die Gruppe sitzt, z.B. für eine
Anlage nach einem Foto. Gezählt wird von unten: H1 trägt Hauptschalter und Klemmen, H2 liegt
direkt darüber, die Reihenklemmen kommen ganz oben auf eine eigene Hutschiene. Entweder bei allen
Gruppen angeben oder bei keiner (dann verteilt das Werkzeug die Gruppen der Reihe nach ab H2). Die
Gruppen belegen H2, H3, ... ohne Lücke, mehrere Gruppen dürfen sich eine Hutschiene teilen
(höchstens 16 TE). Eine Gruppe (RCD mit seinen LS) sitzt immer ganz auf einer Hutschiene. Die RCD
werden von unten nach oben gezählt, auf einer Hutschiene in der Reihenfolge der Tabelle.

Optional `RCD Kennzeichen` (sim-mb5): Beschriftung am RCD im Schaltkasten. Leer = Standard F3-n,
`fehlt` = unbeschriftet, sonst genau dieser Text (z.B. `-1F3`). Nur bei einem RCD, beim RCBO
gilt die Spalte `LS Kennzeichen` des Stromkreises. Zur Legende siehe Ende des Abschnitts Stromkreise.

| Gruppe | RCD Pole | RCD Typ | Fehlerstrom (mA) | RCD Nennstrom (A) | Selektiv | Abklemmen | Fehler L (Ω) | Fehler N (Ω) |
| ------ | -------- | ------- | ---------------- | ----------------- | -------- | --------- | ------------ | ------------ |
| G1     | 4        | A       | 30               | 40                | nein     | nein      | 0,05         | 0,05         |
| G2     | 2        | A       | 30               | 40                | nein     | nein      | 0,05         | 0,07         |
| G3     | 4        | A       | 30               | 40                | nein     | nein      |              |              |

## Stromkreise

Die Reihenfolge bestimmt die Nummer (SK1, SK2, ...). Jeder Stromkreis bekommt einen LS in
der angegebenen Gruppe. Bei einem 3-poligen LS ist der Stromkreis dreiphasig, die Spalte
Phase bleibt dann leer. RCD = ja/nein, ob der RCD-Test gemacht wird. Zi und Zs werden nicht
angegeben: mit RCD wird Zi gemessen, ohne RCD Zi und Zs (im Protokoll steht dann Zs).

| Stromkreis | Gruppe | Ziel                | Endstelle    | Anzahl Dosen | LS Pole | LS Char. | LS (A) | Phase | RCD  | Fehler L (Ω) | Fehler N (Ω) | AFDD (ja/nein) |
| ---------- | ------ | ------------------- | ------------ | ------------ | ------- | -------- | ------ | ----- | ---- | ------------ | ------------ | -------------- |
| SK1        | G1     | Küche Steckdosen    | Steckdose    | 2            | 1       | B        | 16     | L1    | ja   | 0,1          | 0,1          | nein           |
| SK2        | G1     | Küche Licht         | Lichtauslass | 1            | 1       | B        | 10     | L2    | ja   |              |              | nein           |
| SK3        | G1     | Küche Herd          | 5-polige Anschlussdose | 1  | 3       | B        | 20     |       | ja   | 0,05         |              | nein           |
| SK4        | G2     | Bad Steckdose       | Steckdose    | 1            | 1       | B        | 16     | L3    | ja   | 0,1          | 0,05         | nein           |
| SK5        | G2     | Bad Licht           | Lichtauslass | 1            | 1       | B        | 10     | L3    | ja   |              |              | nein           |
| SK6        | G3     | Bad Durchlauferhitzer | 5-poliger Kabelabzweigkasten | 1 | 3 | B   | 35     |       | ja   | 0,05         |              | nein           |

Drehfeld = links: An den Dosen dieses Drehstrom-Stromkreises sind L2 und L3 vertauscht
angeklemmt (Linksdrehfeld, Mangel). Nur an einer Drehstromsteckdose, an einer 5-poligen
Anschlussdose sind die Adern immer richtig angeklemmt. Die Spalte `Drehfeld (rechts/links)` darf fehlen, leer heißt
rechts. Sie steht nicht in der Beispieltabelle oben; bei Bedarf als letzte Spalte ergänzen.

AFDD = ja macht aus dem LS ein Kombigerät "LS mit AFDD" (Brandschutzschalter): 2-polig,
schaltet L und N, braucht 2 TE. Nur bei 1-poligem LS und nur in einer Gruppe mit RCD. Die
Spalte darf fehlen, leer heißt nein.

Optional `LS Kennzeichen` (sim-mb5): Beschriftung am LS oder RCBO im Schaltkasten. Leer = Standard
(F2-n für LS, F4-n für RCBO, von links oben nach rechts unten gezählt), `fehlt` = unbeschriftet,
sonst genau dieser Text. Zur Legende siehe Ende des Abschnitts Stromkreise.

Optional ein eigener Abschnitt `## Legende` (sim-mb5) mit der Tabelle `| Gerät | Kennzeichen | Text |`:
die Legende im Schaltkasten unter den Dosen. Je Zeile ein Gerät (`SKn` = LS
oder RCBO des Stromkreises, `Gn` = RCD der Gruppe), sein Kennzeichen und ein Text (leer = Ziel
des Stromkreises bzw. "RCD" und die Ziele der Gruppe). Die Legende darf unvollständig sein. Ist
das Gerät beschriftet, muss das Kennzeichen dazu passen.

Sobald eine Kennzeichen-Spalte oder dieser Abschnitt da ist, trägt jedes Gerät seine
Beschriftung (leer = Standard), und der Check verlangt in Nr. das Kennzeichen vom Gerät, sonst
aus der Legende. Hat ein Gerät keins von beiden, gilt jedes eigene Kennzeichen des Prüflings mit
passender Art (F2 LS, F3 RCD, F4 RCBO), das noch nicht vergeben ist. Zwei Geräte mit demselben
Kennzeichen lehnt das Werkzeug ab. Ohne Spalten und Abschnitt bleibt alles wie bisher: keine
Beschriftung, der Check verlangt F2-n nach Position. Beispiel: `tests/visuell/testcase_12`.

Optional `Dosen Kennzeichen` (sim-2ax): Schild an den Dosen des Stromkreises mit dem Kennzeichen
seines LS oder RCBO (wie es in Nr. gehört: am Gerät, sonst Legende, sonst das eigene, das der
Fahrplan nimmt). Ein Wert gilt für alle Dosen, sonst je Dose einer, mit `;` getrennt (z.B.
`ja; SK4`). Leer = Standard: Steckdose und Drehstromsteckdose mit Schild, Lichtauslass,
5-polige Anschlussdose und Kabelabzweigkasten ohne. `ja` = mit Schild, `fehlt` = ohne Schild, `SKn` = falsch beschriftet
mit dem Kennzeichen des Stromkreises SKn. Die Spalte schaltet die Kennzeichnung ein wie die
anderen Kennzeichen-Spalten. Fehlt das Schild an einer Steckdose oder Drehstromsteckdose oder ist
eines falsch, ist das ein Mangel, und unter Mängel muss ein eigener Punkt dazu stehen: Name mit
„Dose“, und jedes Schlüsselwort verlangt Dose und Beschriftung zusammen, z.B.
`Steckdose + Beschriftung` (siehe Punkt `Kennzeichnung Dosen` unten und Schlüsselwörter aus Teilen
im Abschnitt Mängel). Sonst lehnt das Werkzeug die Anforderung ab. Nr. in der Messtabelle bleibt
davon unberührt.

Optional `Klappdeckel` (sim-brg): Steckdosen und Drehstromsteckdosen mit Klappdeckel (Schutzart
IP44), z.B. in Werkstatt oder Schreinerei. Leer oder `nein` = kein Deckel und keiner nötig
(trockener Raum wie Büro), `ja` = mit Deckel, `fehlt` = nötig, aber nicht da. Ein Wert gilt für alle
Steckdosen des Stromkreises, sonst je Dose einer, mit `;` getrennt (z.B. `ja; fehlt`; für einen
Lichtauslass `nein`). `fehlt` ist ein Mangel: „Auswahl der Betriebsmittel“ wird n.i.O., und unter
Mängel muss der Punkt „Schutzart“ aktiv sein, bei dem jedes Schlüsselwort Schutzart, IP-Code,
Spritzwasser, Klappdeckel oder `Dose + Deckel` nennt. Sonst lehnt das Werkzeug die Anforderung ab. Welche
Räume versorgt werden, weiß der Prüfling von der Einstiegsseite, sonst fragt er nach.

Gemischte Endstellen in einem Stromkreis: Endstelle z.B. `Steckdose + Lichtauslass` und
Anzahl Dosen `2 + 1` (je Teil eine Anzahl). Alle Typen müssen zum LS passen (1-polig:
Steckdose, Lichtauslass; 3-polig: Drehstromsteckdose, 5-polige Anschlussdose, 5-poliger
Kabelabzweigkasten). Der Kabelabzweigkasten (sim-asn) ist ein fester Anschluss bis 6 mm², z.B.
für einen Durchlauferhitzer an B32 bis B40, wo eine Herdanschlussdose (bis 4 mm²) zu klein ist.
Was dranhängt, steht im Ziel und damit in der Legende, wenn es eine gibt.

Die Dosen werden automatisch angeordnet: je Block von höchstens 3 Stromkreisen eine Reihe mit
je einer Dose pro Stromkreis, weitere Dosen darunter. Der nächste Block beginnt in einer
neuen Reihe (mehr als 3 Spalten passen nicht in die Breite des Schaltkastens).

## Legende

Legende im Schaltkasten (sim-zyz). Text leer = Ziel des Stromkreises bzw. "RCD" und die Ziele der Gruppe.

| Gerät | Kennzeichen | Text |
| ----- | ----------- | ---- |
| G1    | F3-2        |      |
| SK1   | F2-2        |      |
| SK2   | F2-3        |      |
| SK3   | F2-4        |      |
| G2    | F3-3        |      |
| SK4   | F2-5        |      |
| SK5   | F2-6        |      |
| G3    | F3-1        |      |
| SK6   | F2-1        |      |

## Fehlerwiderstände

Alle Fehlerfelder sind optional, leer = kein Fehler. Eine Zahl gilt für den ersten
Außenleiter, `0,1 / 0 / 0,3` gibt je Außenleiter L1 / L2 / L3 einen Wert (nur wo es drei
Außenleiter gibt: 3-poliger Hauptschalter, 4-poliger RCD, 3-poliger LS).

| Wo                         | Sitzt auf                                   | Wirkung                                                       |
| -------------------------- | ------------------------------------------- | ------------------------------------------------------------- |
| Stromkreis, Fehler L       | Zuleitung Reihenklemme -> Endstelle         | Zi, Zs und ΔU dieses Stromkreises steigen                     |
| Stromkreis, Fehler N       | N-Zuleitung zur Endstelle                   | Zi und ΔU steigen, Zs bleibt gleich                           |
| Gruppe, Fehler L / N       | Ausgang des RCD (z.B. lose Klemme)          | wie oben, für alle Stromkreise der Gruppe                     |
| Anlage, Fehler Einspeisung | Zuleitung von außen bis zum Hauptschalter   | Zs der Hauptleitung und alle Zi/Zs steigen; Zref wird auf L1 und N gemessen, ΔU steigt deshalb nur bei einem Fehler auf L2/L3 |
| Anlage, Vorimpedanz        | Netz vor der Anlage (leer = 0,14 Ω)         | ein Gesamtwert, der einmal zu jedem Zi, Zs und Zref addiert wird; ΔU bleibt gleich |
| Stromkreis, Fehler PE      | Kontakt der PE-Reihenklemme zur Leitung zur Endstelle | Rpe und Zs (an der Endstelle gemessen) dieses Stromkreises steigen |
| Anlage, Fehler PE-Klemme Zubringer | Kontakt an der PE-Klemme zum Zubringer zur ersten Reihenklemme | Rpe und Zs aller Stromkreise steigen (ihr PE läuft über die Reihenklemmen-Hutschiene) |
| Anlage, Fehler PE Einspeisung | Kontakt an der PE-Klemme zur Zuleitung   | Zs aller Stromkreise und der Hauptleitung steigen, Rpe nicht |
| Fehler an Endstellen (unten) | Kontakt an einer einzelnen Dose (L, N, PE) | Nur an dieser Dose: L -> Zi, Zs, ΔU; N -> Zi, ΔU; PE -> Rpe, Zs |

Die Vorimpedanz gilt für die ganze Schleife. Unterschiedliche Netzanteile je Leiter (z.B. ein
schlechterer Außenleiter oder ein PE mit anderem Widerstand als der N) mit den Fehlern an der
Einspeisung nachbilden (Fehler Einspeisung L je Außenleiter, Fehler Einspeisung N, Fehler PE
Einspeisung). Sie sitzen vor der Zref-Messstelle und lösen für sich keinen Mangel aus (sim-o8e).

Hutschienen und PE (sim-kfb): `PE-Klemme mit Hutschiene verbunden (ja/nein)` an der Anlage, leer
= ja. Bei `nein` kontaktiert die PE-Klemme ihre Hutschiene H1 nicht, H1 hat dann kein
PE-Potential (Mangel, Rpe an der Hutschiene zeigt keinen Durchgang). Die optionale Spalte
`PE-Klemme (ja/nein)` in der Gruppen-Tabelle (leer = nein) setzt auf die Hutschiene dieser
Gruppe eine eigene PE-Klemme, per Ader von der unteren PE-Klemme versorgt; die Hutschiene hat
dann PE-Potential. RCD und LS verbinden ihre Hutschiene nie mit PE.

Riso Elektronik (sim-qha): optionale Spalte `Riso Elektronik (MΩ)` in der Gruppen-Tabelle (nur RCD
Typ B/B+) und in der Stromkreis-Tabelle (nur LS mit AFDD), leer = Standard (Typ B 13 MΩ, AFDD
101 MΩ). Ein kleiner Wert wie `0,15` macht eine Riso-Messung ohne Abklemmen n.i.O.

Gruppen ohne RCD haben keine Gruppen-Fehler, dort den Fehler am Stromkreis eintragen. PE-Fehler sind
immer eine einzelne Zahl (ein Schutzleiter), Gruppen haben keinen PE-Fehler (RCD und LS führen
keinen PE). Die Spalte `Fehler PE (Ω)` in der Stromkreis-Tabelle darf fehlen.

## Fehler an Endstellen

Optional (sim-8zd): ein Kontaktwiderstand an einer einzelnen Dose, z.B. eine lose Klemme. Je Zeile
Stromkreis, Nummer der Dose (1 = erste Dose des Stromkreises, gezählt wie die Dosen auf der
Steckdosen-Fläche von oben nach unten) und Fehler L, N, PE in Ω (leer = kein Fehler, L wie beim
Stromkreis: eine Zahl oder bei 3-poligem LS `a / b / c`). Der Fehler wirkt nur auf Messungen an
dieser Dose. Gemessen wird Zi/Zs an allen Dosen, ins Protokoll kommt der schlechteste Wert, Rpe
ebenso (sim-tie). Der RCD-Test ändert sich nicht.

| Stromkreis | Dose | Fehler L (Ω) | Fehler N (Ω) | Fehler PE (Ω) |
| ---------- | ---- | ------------ | ------------ | ------------- |

## Fehlverdrahtung

Optional (sim-frs): einzelne Adern mit falscher Farbe, falschem Querschnitt oder anderer Kabelart.
Je Zeile eine Ader, angegeben durch ihre beiden Enden: `Von` ist ein Ausgang, `Nach` ein Eingang,
jeweils Bauteil und Leiter, z.B. `RCD1 N`, `LS3 L1`, `Hauptschalter L2`, `Reihenklemme SK2 N`,
`Endstelle SK3 L1` (bei einphasigen Stromkreisen genügt `L`). Die beiden Enden müssen direkt
verbunden sein; sonst nennt das Werkzeug, wohin die Ader vom Von-Ende führt. Hängen an derselben
Klemme weitere Adern (z.B. der N eines RCD zu mehreren Reihenklemmen), wird nur diese eine Ader
geändert.

Farbe: schwarz, braun, grau, blau, gn-ge. Querschnitt (mm²): 1,5, 2,5, 4, 6, 10, 16, 25.
Kabeltyp: NYM-J, H07V-K, H07V-U. Leere Felder bleiben, wie das Werkzeug sie wählt.

Kabelart ohne Angabe: im Schaltkasten Einzeladern H07V-K, von der Einspeisung und ab der
Reihenklemme zur Dose NYM-J. Ein anderer Querschnitt an der Leitung zur Dose macht alle Adern
dieses Stromkreises zur Dose zu H07V-K (eine NYM hat für alle Adern denselben Querschnitt); eine
andere Farbe allein lässt die NYM (z.B. blaue Ader als Außenleiter benutzt); NYM-J zusammen mit
einem anderen Querschnitt ist ein Widerspruch. Bekommen alle Adern zur Dose denselben anderen
Querschnitt, ist es eine durchgehend andere NYM-J (z.B. 5x4 statt 5x6 zum Durchlauferhitzer,
sim-asn): dann alle Adern der Leitung angeben, NYM-J ist dabei erlaubt.

An Anschlussdosen (Lichtauslass, 5-polige Anschlussdose, Kabelabzweigkasten) steckt jede Ader immer in der Klemme
ihrer Farbe: eine andere Farbe gibt es nur an der Leitung zu einer Steckdose oder
Drehstromsteckdose und im Schaltkasten.

Klemmbereich der Dosen: Steckdose und Lichtauslass 2,5 mm², Drehstromsteckdose 10 mm², 5-polige
Anschlussdose 4 mm², 5-poliger Kabelabzweigkasten 6 mm². Eine dickere Ader lehnt das Werkzeug ab. Den Querschnitt eines Stromkreises
wählt es höchstens bis zum Klemmbereich; reicht der für den LS nicht (z.B. C32 an einer 5-poligen
Anschlussdose), hat die Anlage einen Mangel.

Folge im Prüfprotokoll (sim-frs.2): Ist eine Ader zu dünn für den LS, N oder PE dünner als der
Außenleiter oder hat eine Ader die falsche Farbe, kreuzt der Fahrplan unter Besichtigen „Kabel,
Leitungen, Stromschienen“ n.i.O. an, sonst i.O. Wie bei jedem n.i.O. verlangt der Check dann
„Mängel festgestellt“ und Plakette „Nein“. Welche Wörter im Mängel-Text stehen müssen, kommt nur
aus der Tabelle `## Mängel` unten (z.B. Zeile „Kabel und Leitungen“ aktivieren).

| Von | Nach | Farbe | Querschnitt (mm²) | Kabeltyp |
| --- | ---- | ----- | ----------------- | -------- |
| Reihenklemme SK6 L1 | Endstelle SK6 L1 | | 4 | |
| Reihenklemme SK6 L2 | Endstelle SK6 L2 | | 4 | |
| Reihenklemme SK6 L3 | Endstelle SK6 L3 | | 4 | |
| Reihenklemme SK6 N  | Endstelle SK6 N  | | 4 | |
| Reihenklemme SK6 PE | Endstelle SK6 PE | | 4 | |

## Mängel

Punkte, die der Prüfling im Protokoll unter „Folgende Mängel wurden festgestellt“ nennen muss
(sim-03t). Geprüft wird ein Punkt nur, wenn in seiner Zeile die Spalte `Schlüsselwörter` gefüllt
ist. Zum Aktivieren die Vorschläge kopieren oder eigene Wörter eintragen, Alternativen mit `;`
trennen; eines davon genügt. Fehlt ein Punkt im Text, wird das ganze Feld rot, ohne Hinweis
welcher. Zusätzlicher Text ist erlaubt. Ohne aktive Punkte darf das Feld leer bleiben. Die
Spalte `Vorschlag` wird nicht gelesen, eigene Zeilen dürfen dazukommen.

Vergleich: Groß-/Kleinschreibung, Leer- und Satzzeichen sind egal („IP 44“ = „IP44“), ä, ae und a
gelten als gleich (ebenso ö, ü), ß = ss. Ein Schlüsselwort muss am Wortanfang stehen. Bei reinen Buchstabenwörtern ab 4 Zeichen genügt
der Anfang („Kurzschlussstrom“ passt zu „Kurzschlussströme“). Kürzere wie „Ik“ oder „PE“ und
alles mit Ziffern müssen ganz passen („IP44“ passt zu „IP 44“, nicht zu „IP 440“).

Ein Schlüsselwort aus mehreren Teilen, getrennt durch ` + ` mit Leerzeichen (sim-2ax), passt nur,
wenn alle Teile in derselben Zeile stehen (sim-6bp): `Dose + Beschriftung` passt zu „Dosen ohne
Beschriftung“, nicht zu „Beschriftung Schaltkasten fehlt“ und nicht zu „Dose defekt“ in einer und
„Beschriftung fehlt“ in einer anderen Zeile. Jeder Teil muss wie oben am Wortanfang stehen, für
„Steckdosen“ also `Steckdose + Beschriftung`. Ohne Leerzeichen („B+“) bleibt das `+` Teil des Worts.

| Punkt                  | Schlüsselwörter | Vorschlag                                                          |
| ---------------------- | --------------- | ------------------------------------------------------------------ |
| Kurzschlussstrom       |                 | Kurzschlussstrom; Ik; Abschaltbedingung; Schleifenimpedanz; 2/3    |
| Phasenfolge            |                 | Linksdrehfeld; Drehfeld; Phasenfolge; Drehrichtung                 |
| Schutzleiter           |                 | Schutzleiter; PE; Hutschiene; Potentialausgleich                   |
| Isolationswiderstand   |                 | Isolationswiderstand; Isolation; Riso                              |
| RCD                    |                 | RCD; FI; Fehlerstromschutzschalter; Auslösezeit; Auslösestrom      |
| RCD Prüftaste          |                 | F3-1 defekt; Prüftaste; Testtaste                                  |
| Spannungsfall          |                 | Spannungsfall; Spannungsabfall                                     |
| Kabel und Leitungen    | Leitung; Kabel; Querschnitt; Verdrahtung | Leitung; Kabel; Querschnitt; Verdrahtung |
| Schutzart              |                 | Schutzart; IP44; IP54; IPX4; spritzwassergeschützt; Klappdeckel; Dose + Deckel; Steckdose + Deckel |
| Dokumentation          |                 | Dokumentation; Stromlaufplan; Schaltplan; Kennzeichnung; Beschriftung |
| Kennzeichnung Dosen    |                 | Dose + Kennzeichnung; Dose + Beschriftung; Dose + Schild; Steckdose + Kennzeichnung; Steckdose + Beschriftung; Steckdose + Schild |

## Beurteilung

Punkte für „Beurteilung zu den gemessenen Stromkreisen“, Regeln wie bei Mängel.

| Punkt                  | Schlüsselwörter | Vorschlag                                                          |
| ---------------------- | --------------- | ------------------------------------------------------------------ |
| Kurzschlussstrom       |                 | Kurzschlussstrom; Ik; Abschaltbedingung; Schleifenimpedanz; 2/3    |
| Phasenfolge            |                 | Linksdrehfeld; Drehfeld; Phasenfolge; Drehrichtung                 |
| Schutzleiter           |                 | Schutzleiter; PE; Hutschiene; Potentialausgleich                   |
| Isolationswiderstand   |                 | Isolationswiderstand; Isolation; Riso                              |
| RCD                    |                 | RCD; FI; Fehlerstromschutzschalter; Auslösezeit; Auslösestrom      |
| Spannungsfall          |                 | Spannungsfall; Spannungsabfall                                     |
