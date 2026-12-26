# Anforderung – testcase_12

Betriebsmittelkennzeichen am Gerät und Legende (sim-mb5): LS1 trägt F2-1 (Standard), LS2 ist
unbeschriftet, steht aber in der Legende als F2-5, LS3 und LS5 sind unbeschriftet und fehlen in der
Legende (eigene Kennzeichen), der RCBO trägt den freien Text -1F3, der RCD Typ B ist unbeschriftet
(eigenes Kennzeichen in seinen zwei Zeilen). Dosen-Schilder (sim-2ax): die zweite Dose von SK1
trägt das Kennzeichen von SK4 (falsch), die Steckdose von SK3 hat keins, der Lichtauslass SK5 eins;
dazu der Mängel-Punkt Kennzeichnung Dosen. Erzeugt mit `node tools/demo_erstellung.js
testcase_12`, Regeln siehe `demos/anforderung_vorlage.md`.

## Anlage

| Feld                 | Wert                                                                    |
| -------------------- | ----------------------------------------------------------------------- |
| Name                 | Unterverteiler Testcase 12                                              |
| Beschreibung         | Kennzeichen am Gerät, teilweise fehlend, mit Legende                    |
| Standort (Raum)      | Hausanschlussraum                                                       |
| Netzform             | TN-S                                                                    |
| Hauptschalter Pole   | 3                                                                       |
| Hauptschalter (A)    | 40                                                                      |
| Vorimpedanz (Ω)      |                                                                         |
| Fehler Einspeisung L (Ω) |                                                                     |
| Fehler Einspeisung N (Ω) |                                                                     |
| Fehler PE Einspeisung (Ω) |                                                                    |
| Fehler PE-Klemme Zubringer (Ω) |                                                               |
| PE-Klemme mit Hutschiene verbunden (ja/nein) |                                                 |

## Gruppen

| Gruppe | RCD Pole | RCD Typ | Fehlerstrom (mA) | RCD Nennstrom (A) | Selektiv | Abklemmen | Fehler L (Ω) | Fehler N (Ω) | RCD Kennzeichen |
| ------ | -------- | ------- | ---------------- | ----------------- | -------- | --------- | ------------ | ------------ | --------------- |
| G1     | 4        | B       | 30               | 40                | nein     | ja        |              |              | fehlt           |
| G2     | RCBO     | A       | 30               |                   |          |           |              |              |                 |

## Stromkreise

| Stromkreis | Gruppe | Ziel              | Endstelle    | Anzahl Dosen | LS Pole | LS Char. | LS (A) | Phase | RCD | Fehler L (Ω) | Fehler N (Ω) | LS Kennzeichen | Dosen Kennzeichen |
| ---------- | ------ | ----------------- | ------------ | ------------ | ------- | -------- | ------ | ----- | --- | ------------ | ------------ | -------------- | ----------------- |
| SK1        | G1     | Steckdosen Küche  | Steckdose    | 2            | 1       | B        | 16     | L1    | ja  |              |              |                | ja; SK4           |
| SK2        | G1     | Licht Flur        | Lichtauslass | 1            | 1       | B        | 10     | L2    | ja  |              |              | fehlt          |                   |
| SK3        | G1     | Steckdose Bad     | Steckdose    | 1            | 1       | B        | 16     | L3    | ja  |              |              | fehlt          | fehlt             |
| SK4        | G2     | Steckdose Garage  | Steckdose    | 1            | 1       | B        | 16     | L1    | ja  |              |              | -1F3           |                   |
| SK5        | G1     | Licht Küche       | Lichtauslass | 1            | 1       | B        | 10     | L1    | ja  |              |              | fehlt          | ja                |

## Legende

| Gerät | Kennzeichen | Text             |
| ----- | ----------- | ---------------- |
| SK1   | F2-1        | Steckdosen Küche |
| SK2   | F2-5        | Licht Flur       |
| SK4   | -1F3        |                  |

## Mängel

| Punkt               | Schlüsselwörter |
| ------------------- | --------------- |
| Kennzeichnung Dosen | Dose + Kennzeichnung; Dose + Beschriftung; Dose + Schild; Steckdose + Kennzeichnung; Steckdose + Beschriftung; Steckdose + Schild |
