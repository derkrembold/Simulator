# Bauteile – Unterverteiler Werkstatt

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
| RCD1 | G5 | B | 30 | 40 | 16 | 4 | nein | ja | 1 | 22 | 18 | 1 | 25 | 58 | – | fehlt |
| LS5 | G5 | C | – | 16 | 16 | 3 | – | – | – | – | – | – | – | – | – | Standard |
| LS1 | G1 | B | 30 | 10 | 16 | 2 | – | – | – | 22 | 18 | 1 | – | – | A | Standard |
| LS2 | G2 | B | 30 | 16 | 16 | 2 | – | – | – | 22 | 18 | 1 | – | – | A | fehlt |
| LS3 | G3 | B | 30 | 16 | 16 | 2 | – | – | – | 22 | 18 | 1 | – | – | A | fehlt |
| LS4 | G4 | B | 30 | 16 | 16 | 2 | – | – | – | 22 | 18 | 1 | – | – | A | Standard |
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
| Reihenklemme_L1_SK5 | – | – | – | 16 | 4 | 1 | – | – | – | – | – | – | – | – | – | – |
| Reihenklemme_L2_SK5 | – | – | – | 16 | 4 | 1 | – | – | – | – | – | – | – | – | – | – |
| Reihenklemme_L3_SK5 | – | – | – | 16 | 4 | 1 | – | – | – | – | – | – | – | – | – | – |
| Reihenklemme_N_SK5 | – | – | – | 16 | 4 | 1 | – | – | – | – | – | – | – | – | – | – |
| Reihenklemme_PE_SK5 | – | – | – | 16 | 4 | 1 | – | – | – | – | – | – | – | – | – | – |

## Stromkreise

| Stromkreis | Ziel | Endstelle | RCD-Test (ja/nein) |
|---|---|---|---|
| SK1 | Licht Werkstatt | Lichtauslass | ja |
| SK2 | Steckdose Werkstatt | Steckdose | ja |
| SK3 | Steckdosen Büro | Steckdose | ja |
| SK4 | Steckdosen Sozialraum | Steckdose | ja |
| SK5 | Drehstromsteckdose Werkstatt | Drehstromsteckdose | ja |

## Steckdosen (Platzierung)

Raster für die Anordnung der Steckdosen/Anschlussdosen oberhalb des Schaltkastens.

|         | Spalte 1 | Spalte 2 | Spalte 3 |
|---------|----------|----------|----------|
| Reihe 1 | SK1 | SK2+Deckel | SK3 |
| Reihe 2 | – | – | SK3 |
| Reihe 3 | SK4 | SK5+Deckel | – |
| Reihe 4 | SK4 | – | – |

## Legende

| Bauteil | Kennzeichen | Text |
|---|---|---|
| LS1 | F4-1 | Licht Werkstatt |
| LS2 | F4-2 | Steckdose Werkstatt |
| LS5 | F2-1 | Drehstromsteckdose Werkstatt |

## Anlage (Kopfdaten)

| Feld | Wert | Einheit |
|---|---|---|
| Name | Unterverteiler Werkstatt | – |
| Beschreibung | Werkstatt wie demo_21, Kennzeichen am Gerät teilweise fehlend, mit Legende (sim-mb5) | – |
| Anlagenbezeichnung | UV D23 | – |
| Standort | Werkstatt | – |
| Netzform | TN-S | – |
| Spannung Einspeisung | 400 | V |
| Spannung Stromkreise | 400 | V |
