# Anforderung – demo_14

Vorlage für eine neue Demo-Anlage. Anlegen mit `node tools/demo_erstellung.js demo_14 --neu`,
Werte ändern, dann `node tools/demo_erstellung.js demo_14`. Netz-IDs, Leiterquerschnitte, Klemmen,
Hutschienen, Farben und die Prüfwerte des RCD werden vom Werkzeug abgeleitet und hier nicht
eingetragen.

Ausgefüllt ist ein Beispiel. Die von Hand gebaute Anlage dazu liegt in
`tests/visuell/referenz/vorlage_anlage.json`.

## Erlaubte Werte

| Feld                 | Werte                                                                   |
| -------------------- | ----------------------------------------------------------------------- |
| Hauptschalter Pole   | 2, 3                                                                    |
| RCD Pole             | 2, 4, ohne                                                              |
| RCD Typ              | AC, A, F, B, B+                                                         |
| RCD Fehlerstrom (mA) | 10, 30, 100, 300, 500                                                   |
| RCD Nennstrom (A)    | 16, 25, 40, 63, 80, 100, 125                                            |
| LS Pole              | 1, 3                                                                    |
| LS Charakteristik    | B, C, D, K, Z                                                           |
| LS Nennstrom (A)     | 6, 10, 13, 16, 20, 25, 32, 35, 40, 50, 63                               |
| Phase (nur 1-polig)  | L1, L2, L3                                                              |
| Endstelle            | Steckdose, Lichtauslass, Drehstromsteckdose, 5-polige Anschlussdose     |
| Ja/Nein              | ja, nein                                                                |

Regeln, die das Werkzeug prüft: 2-poliger RCD höchstens 2 LS, 4-poliger RCD höchstens 6 LS,
RCD-Nennstrom größer als jeder LS, eine Hutschiene höchstens 16 TE.

## Anlage

| Feld                     | Wert |
| ------------------------ | ---- |
| Name                     | Unterverteiler Demo 14 |
| Beschreibung             | 3-poliger Hauptschalter, 4-poliger RCD Typ B mit 2 Drehstrom-LS, 2-poliger RCD Typ A, 1 LS ohne RCD |
| Netzform                 | TN-S |
| Hauptschalter Pole       | 3 |
| Hauptschalter (A)        | 63 |
| Vorimpedanz (Ω)          |  |
| Fehler Einspeisung L (Ω) |  |
| Fehler Einspeisung N (Ω) |  |

## Gruppen

Eine Gruppe ist ein RCD mit den dahinter liegenden LS. `ohne` bei RCD Pole = LS direkt am
Hauptschalter.

| Gruppe | RCD Pole | RCD Typ | Fehlerstrom (mA) | RCD Nennstrom (A) | Selektiv | Abklemmen | Fehler L (Ω) | Fehler N (Ω) |
| ------ | -------- | ------- | ---------------- | ----------------- | -------- | --------- | ------------ | ------------ |
| G1 | 4 | B | 30 | 63 | nein | ja |  |  |
| G2 | 2 | A | 30 | 40 | nein | nein | 0,1 | 0,1 |
| G3 | ohne | - | - | - | - | - |  |  |

## Stromkreise

Die Reihenfolge bestimmt die Nummer (SK1, SK2, ...). Jeder Stromkreis bekommt einen LS in
der angegebenen Gruppe. Bei einem 3-poligen LS ist der Stromkreis dreiphasig, die Spalte
Phase bleibt dann leer.

| Stromkreis | Gruppe | Ziel | Endstelle | Anzahl Dosen | LS Pole | LS Char. | LS (A) | Phase | RCD | Fehler L (Ω) | Fehler N (Ω) | LS Kennzeichen | Dosen Kennzeichen |
| ---------- | ------ | ---- | --------- | ------------ | ------- | -------- | ------ | ----- | --- | ------------ | ------------ | -------------- | ----------------- |
| SK1 | G1 | Werkstatt Drehstrom | Drehstromsteckdose | 1 | 3 | C | 32 |  | ja | 0,1 / 0 / 0,3 |  |   | fehlt |
| SK2 | G1 | Werkstatt Kompressor | 5-poliger Kabelabzweigkasten | 1 | 3 | C | 20 |  | ja |  |  |   |   |
| SK3 | G2 | Büro Steckdosen | Steckdose + Steckdose | 1 + 1 | 1 | B | 16 | L2 | ja | 0,2 | 0,1 |   |   |
| SK4 | G2 | Büro Licht | Lichtauslass + Lichtauslass | 1 + 1 | 1 | B | 10 | L2 | ja |  |  |   |   |
| SK5 | G3 | Flur Licht | Lichtauslass | 1 | 1 | B | 10 | L3 | nein | 0,2 |  | fehlt |   |

Gemischte Endstellen in einem Stromkreis: Endstelle z.B. `Steckdose + Lichtauslass` und
Anzahl Dosen `2 + 1` (je Teil eine Anzahl). Alle Typen müssen zum LS passen (1-polig:
Steckdose, Lichtauslass; 3-polig: Drehstromsteckdose, 5-polige Anschlussdose).

Die Dosen werden automatisch angeordnet: je Block von höchstens 3 Stromkreisen eine Reihe mit
je einer Dose pro Stromkreis, weitere Dosen darunter. Der nächste Block beginnt in einer
neuen Reihe (mehr als 3 Spalten passen nicht in die Breite des Schaltkastens).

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

Gruppen ohne RCD haben keine Gruppen-Fehler, dort den Fehler am Stromkreis eintragen.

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
| Kabel und Leitungen    |                 | Leitung; Kabel; Querschnitt; Verdrahtung                           |
| Schutzart              |                 | Schutzart; IP44; IPX4; spritzwassergeschützt                       |
| Dokumentation          | LS + Kennzeichnung; LS + Beschriftung; LS + Schild; LS5 + Kennzeichnung; LS5 + Beschriftung; LS5 + Schild; Leitungsschutzschalter + Kennzeichnung; Leitungsschutzschalter + Beschriftung; Leitungsschutzschalter + Schild; Sicherung + Kennzeichnung; Sicherung + Beschriftung; Schutzorgan + Kennzeichnung; Schutzorgan + Beschriftung; Betriebsmittel + Kennzeichnung; Betriebsmittel + Beschriftung | Dokumentation; Stromlaufplan; Schaltplan; Kennzeichnung; Beschriftung |
| Kennzeichnung Dosen    | Dose + Kennzeichnung; Dose + Beschriftung; Dose + Schild; Steckdose + Kennzeichnung; Steckdose + Beschriftung; Steckdose + Schild; Drehstromsteckdose + Kennzeichnung; Drehstromsteckdose + Beschriftung; Drehstromsteckdose + Schild | Dose + Kennzeichnung; Dose + Beschriftung; Dose + Schild; Steckdose + Kennzeichnung; Steckdose + Beschriftung; Steckdose + Schild |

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
