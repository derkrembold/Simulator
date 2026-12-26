# Bauteile – Unterverteiler Testcase 12

Aus `anforderung.md` erzeugt (`tools/demo_erstellung.js`), nicht von Hand ändern.

## Bauteile

| Bauteil | Gruppe | Typ/Charakteristik | Fehlerstrom | Nennstrom | Max. Querschnitt | Pole | Selektiv | Abklemmen | Anzahl LS | tA | IA | UB | tA DC | IA DC | RCBO | Kennzeichen |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| **Einheit** |  |  | mA | A | mm² |  |  |  |  | ms | mA | V | ms | mA | – | – |
| Hauptschalter | – | – | – | 40 | 16 | 3 | – | – | – | – | – | – | – | – | – | – |
| L1-Klemme | – | – | – | 63 | 16 | – | – | – | – | – | – | – | – | – | – | – |
| L2-Klemme | – | – | – | 63 | 16 | – | – | – | – | – | – | – | – | – | – | – |
| L3-Klemme | – | – | – | 63 | 16 | – | – | – | – | – | – | – | – | – | – | – |
| N-Klemme | – | – | – | 63 | 16 | – | – | – | – | – | – | – | – | – | – | – |
| PE-Klemme | – | – | – | 63 | 16 | – | – | – | – | – | – | – | – | – | – | – |
| RCD1 | G1 | B | 30 | 40 | 16 | 4 | nein | ja | 4 | 22 | 18 | 1 | 25 | 58 | – | fehlt |
| LS1 | G1 | B | – | 16 | 16 | 1 | – | – | – | – | – | – | – | – | – | Standard |
| LS2 | G1 | B | – | 10 | 16 | 1 | – | – | – | – | – | – | – | – | – | fehlt |
| LS3 | G1 | B | – | 16 | 16 | 1 | – | – | – | – | – | – | – | – | – | fehlt |
| LS5 | G1 | B | – | 10 | 16 | 1 | – | – | – | – | – | – | – | – | – | fehlt |
| LS4 | G2 | B | 30 | 16 | 16 | 2 | – | – | – | 22 | 18 | 1 | – | – | A | -1F3 |
| Reihenklemme_L_SK1 | – | – | – | 16 | 4 | 1 | – | – | – | – | – | – | – | – | – | – |
| Reihenklemme_N_SK1 | – | – | – | 16 | 4 | 1 | – | – | – | – | – | – | – | – | – | – |
| Reihenklemme_PE_SK1 | – | – | – | 16 | 4 | 1 | – | – | – | – | – | – | – | – | – | – |
| Reihenklemme_L_SK2 | – | – | – | 16 | 4 | 1 | – | – | – | – | – | – | – | – | – | – |
| Reihenklemme_N_SK2 | – | – | – | 16 | 4 | 1 | – | – | – | – | – | – | – | – | – | – |
| Reihenklemme_PE_SK2 | – | – | – | 16 | 4 | 1 | – | – | – | – | – | – | – | – | – | – |
| Reihenklemme_L_SK3 | – | – | – | 16 | 4 | 1 | – | – | – | – | – | – | – | – | – | – |
| Reihenklemme_N_SK3 | – | – | – | 16 | 4 | 1 | – | – | – | – | – | – | – | – | – | – |
| Reihenklemme_PE_SK3 | – | – | – | 16 | 4 | 1 | – | – | – | – | – | – | – | – | – | – |
| Reihenklemme_L_SK4 | – | – | – | 16 | 4 | 1 | – | – | – | – | – | – | – | – | – | – |
| Reihenklemme_N_SK4 | – | – | – | 16 | 4 | 1 | – | – | – | – | – | – | – | – | – | – |
| Reihenklemme_PE_SK4 | – | – | – | 16 | 4 | 1 | – | – | – | – | – | – | – | – | – | – |
| Reihenklemme_L_SK5 | – | – | – | 16 | 4 | 1 | – | – | – | – | – | – | – | – | – | – |
| Reihenklemme_N_SK5 | – | – | – | 16 | 4 | 1 | – | – | – | – | – | – | – | – | – | – |
| Reihenklemme_PE_SK5 | – | – | – | 16 | 4 | 1 | – | – | – | – | – | – | – | – | – | – |

## Stromkreise

| Stromkreis | Ziel | Endstelle | RCD-Test (ja/nein) |
|---|---|---|---|
| SK1 | Steckdosen Küche | Steckdose | ja |
| SK2 | Licht Flur | Lichtauslass | ja |
| SK3 | Steckdose Bad | Steckdose | ja |
| SK4 | Steckdose Garage | Steckdose | ja |
| SK5 | Licht Küche | Lichtauslass | ja |

## Steckdosen (Platzierung)

Raster für die Anordnung der Steckdosen/Anschlussdosen oberhalb des Schaltkastens.

|         | Spalte 1 | Spalte 2 | Spalte 3 |
|---------|----------|----------|----------|
| Reihe 1 | SK1#ja | SK2 | SK3#fehlt |
| Reihe 2 | SK1#SK4 | – | – |
| Reihe 3 | SK4 | SK5#ja | – |

## Legende

| Bauteil | Kennzeichen | Text |
|---|---|---|
| LS1 | F2-1 | Steckdosen Küche |
| LS2 | F2-5 | Licht Flur |
| LS4 | -1F3 | Steckdose Garage |

## Anlage (Kopfdaten)

| Feld | Wert | Einheit |
|---|---|---|
| Name | Unterverteiler Testcase 12 | – |
| Beschreibung | Kennzeichen am Gerät, teilweise fehlend, mit Legende | – |
| Anlagenbezeichnung | UV T12 | – |
| Standort | Hausanschlussraum | – |
| Netzform | TN-S | – |
| Spannung Einspeisung | 400 | V |
| Spannung Stromkreise | 230 | V |

## Mängel

| Punkt | Schlüsselwörter |
|---|---|
| Kennzeichnung Dosen | Dose + Kennzeichnung; Dose + Beschriftung; Dose + Schild; Steckdose + Kennzeichnung; Steckdose + Beschriftung; Steckdose + Schild |
