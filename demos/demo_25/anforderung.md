# Anforderung – demo_25

Vorlage für eine Hauptverteilung (Zählerschrank, `docs/KONZEPT.md`, Abschnitt
"Hauptverteilung"). Anlegen mit `node tools/demo_erstellung.js demo_NN --neu-hv`, Werte ändern,
dann `node tools/demo_erstellung.js demo_NN`. Netz-IDs, Querschnitte, Klemmen, HLAK, Farben und
die Prüfwerte des RCD leitet das Werkzeug ab.

Aufbau: SLS (drei Pole) im NAR an den Sammelschienen, Zählerleitungen zu den Eingängen der fünf
HLAK (L1, L2, L3, N, PE) im AAR. An den Abgängen der HLAK beginnen die Hauptleitung zur UV
(5 x 16 mm², NYM-J) und die Adern zu einem RCD mit bis zu drei LS auf der oberen Hutschiene.
Die Reihenklemmen der Stromkreise sitzen auf der unteren Hutschiene neben der HLAK, die
Steckdosen im Steckdosenfeld.

## Erlaubte Werte

| Feld                 | Werte                                                 |
| -------------------- | ----------------------------------------------------- |
| Art                  | hv                                                    |
| Zählerbefestigung    | BKE, Dreipunkt                                        |
| Netzform             | TN-S                                                  |
| SLS Charakteristik   | E, Cs                                                 |
| SLS (A)              | 35, 40, 50, 63                                        |
| RCD Pole             | 2, 4                                                  |
| RCD Typ              | AC, A, F, B, B+                                       |
| RCD Fehlerstrom (mA) | 10, 30, 100, 300, 500                                 |
| RCD Nennstrom (A)    | 16, 25, 40, 63, 80, 100, 125                          |
| LS Pole              | 1                                                     |
| LS Charakteristik    | B, C, D, K, Z                                         |
| LS Nennstrom (A)     | 6, 10, 13, 16, 20, 25, 32, 35, 40, 50, 63             |
| Phase                | L1, L2, L3                                            |
| Endstelle            | Steckdose                                             |
| Ja/Nein              | ja, nein                                              |
| Schaltvermögen (A)   | 6000, 10000, 25000                                    |

Regeln, die das Werkzeug prüft: genau eine Gruppe (ein RCD), 1 bis 3 Stromkreise (Norm:
höchstens drei Stromkreise im AAR), nur 1-polige LS, kein LS größer als der SLS, RCD-Nennstrom
größer als jeder LS, 2-poliger RCD höchstens 2 LS auf derselben Phase, 4-poliger RCD mit
Stromkreisen auf L1, L2 und L3. Die Adern von der HLAK zum RCD sind nur durch den SLS geschützt
und bekommen den Querschnitt für seinen Nennstrom.

Optional das Schaltvermögen, wie es auf dem Gerät steht: Feld `SLS Schaltvermögen (A)` in der
Anlage (leer = 25000), Spalten `RCD Schaltvermögen (A)` in den Gruppen und `LS Schaltvermögen (A)`
in den Stromkreisen (leer = 10000). Ein kleinerer Wert ist ein Mangel.

Was die UV-Vorlage darüber hinaus kennt (Hauptschalter, RCBO, AFDD, Fehlverdrahtung,
Kennzeichnung, Klappdeckel, Fehler an Endstellen oder an der Einspeisung, vorgegebene
Hutschiene), gibt es in der Hauptverteilung noch nicht; das Werkzeug lehnt es ab.

## Anlage

| Feld                 | Wert                                                    |
| -------------------- | ------------------------------------------------------- |
| Name                 | Hauptverteilung Demo                                    |
| Beschreibung         | Zählerschrank mit SLS E 50 A, RCD und LS im AAR und einer Steckdose |
| Standort (Raum)      |                                                         |
| Art                  | hv                                                      |
| Zählerbefestigung    | BKE                                                     |
| Netzform             | TN-S                                                    |
| SLS Charakteristik   | E                                                       |
| SLS (A)              | 50                                                      |
| Vorimpedanz (Ω)      |                                                         |

Die Anlagenbezeichnung auf dem Schild leitet das Werkzeug aus dem Ordnernamen ab (demo_25 ->
HV D25). `Vorimpedanz (Ω)` leer = 0,14 Ω.

## Gruppen

Eine Gruppe = der RCD im AAR. Optional wie in der UV-Vorlage: `Imess AC (mA)`, `tA AC (ms)`,
`Imess DC (mA)`, `tA DC (ms)` (nur Typ B/B+), `Prüftaste defekt (ja/nein)` und
`Riso Elektronik (MΩ)` (nur Typ B/B+).

| Gruppe | RCD Pole | RCD Typ | Fehlerstrom (mA) | RCD Nennstrom (A) | Selektiv | Abklemmen | Fehler L (Ω) | Fehler N (Ω) |
| ------ | -------- | ------- | ---------------- | ----------------- | -------- | --------- | ------------ | ------------ |
| G1     | 2        | A       | 30               | 40                | nein     | nein      |              |              |

## Stromkreise

Die Reihenfolge bestimmt die Nummer (SK1, SK2, ...). Optional `Fehler PE (Ω)` als weitere Spalte.

| Stromkreis | Gruppe | Ziel                 | Endstelle | Anzahl Dosen | LS Pole | LS Char. | LS (A) | Phase | Fehler L (Ω) | Fehler N (Ω) |
| ---------- | ------ | -------------------- | --------- | ------------ | ------- | -------- | ------ | ----- | ------------ | ------------ |
| SK1        | G1     | Steckdose Zählerraum | Steckdose | 1            | 1       | B        | 16     | L1    |              |              |

## Mängel

Erwartete Mängel wie in der UV-Vorlage (Spalten Punkt, Schlüsselwörter, Vorschlag). Leer = keine.

| Punkt | Schlüsselwörter | Vorschlag |
| ----- | --------------- | --------- |

## Beurteilung

| Punkt | Schlüsselwörter | Vorschlag |
| ----- | --------------- | --------- |
