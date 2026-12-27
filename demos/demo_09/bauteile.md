# Bauteile – Unterverteiler Demo 09

Aus `anforderung.md` erzeugt (`tools/demo_erstellung.js`), nicht von Hand ändern.

## Bauteile

| Bauteil | Gruppe | Typ/Charakteristik | Fehlerstrom | Nennstrom | Max. Querschnitt | Pole | Selektiv | Abklemmen | Anzahl LS | tA | IA | UB | tA DC | IA DC | Kennzeichen |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| **Einheit** |  |  | mA | A | mm² |  |  |  |  | ms | mA | V | ms | mA | – |
| Hauptschalter | – | – | – | 50 | 16 | 3 | – | – | – | – | – | – | – | – | – |
| L1-Klemme | – | – | – | 63 | 16 | – | – | – | – | – | – | – | – | – | – |
| L2-Klemme | – | – | – | 63 | 16 | – | – | – | – | – | – | – | – | – | – |
| L3-Klemme | – | – | – | 63 | 16 | – | – | – | – | – | – | – | – | – | – |
| N-Klemme | – | – | – | 63 | 16 | – | – | – | – | – | – | – | – | – | – |
| PE-Klemme | – | – | – | 63 | 16 | – | – | – | – | – | – | – | – | – | – |
| RCD1 | G1 | B | 30 | 40 | 16 | 2 | nein | nein | 2 | 22 | 18 | 1 | 25 | 58 | Standard |
| LS1 | G1 | B | – | 10 | 16 | 1 | – | – | – | – | – | – | – | – | Standard |
| LS2 | G1 | B | – | 16 | 16 | 1 | – | – | – | – | – | – | – | – | Standard |
| RCD2 | G2 | B | 30 | 40 | 16 | 4 | nein | nein | 1 | 22 | 18 | 1 | 25 | 58 | Standard |
| LS3 | G2 | C | – | 16 | 16 | 3 | – | – | – | – | – | – | – | – | Standard |
| LS4 | G3 | C | – | 20 | 16 | 3 | – | – | – | – | – | – | – | – | Standard |
| Reihenklemme_L_SK1 | – | – | – | 16 | 4 | 1 | – | – | – | – | – | – | – | – | – |
| Reihenklemme_N_SK1 | – | – | – | 16 | 4 | 1 | – | – | – | – | – | – | – | – | – |
| Reihenklemme_PE_SK1 | – | – | – | 16 | 4 | 1 | – | – | – | – | – | – | – | – | – |
| Reihenklemme_L_SK2 | – | – | – | 16 | 4 | 1 | – | – | – | – | – | – | – | – | – |
| Reihenklemme_N_SK2 | – | – | – | 16 | 4 | 1 | – | – | – | – | – | – | – | – | – |
| Reihenklemme_PE_SK2 | – | – | – | 16 | 4 | 1 | – | – | – | – | – | – | – | – | – |
| Reihenklemme_L1_SK3 | – | – | – | 16 | 4 | 1 | – | – | – | – | – | – | – | – | – |
| Reihenklemme_L2_SK3 | – | – | – | 16 | 4 | 1 | – | – | – | – | – | – | – | – | – |
| Reihenklemme_L3_SK3 | – | – | – | 16 | 4 | 1 | – | – | – | – | – | – | – | – | – |
| Reihenklemme_N_SK3 | – | – | – | 16 | 4 | 1 | – | – | – | – | – | – | – | – | – |
| Reihenklemme_PE_SK3 | – | – | – | 16 | 4 | 1 | – | – | – | – | – | – | – | – | – |
| Reihenklemme_L1_SK4 | – | – | – | 16 | 4 | 1 | – | – | – | – | – | – | – | – | – |
| Reihenklemme_L2_SK4 | – | – | – | 16 | 4 | 1 | – | – | – | – | – | – | – | – | – |
| Reihenklemme_L3_SK4 | – | – | – | 16 | 4 | 1 | – | – | – | – | – | – | – | – | – |
| Reihenklemme_N_SK4 | – | – | – | 16 | 4 | 1 | – | – | – | – | – | – | – | – | – |
| Reihenklemme_PE_SK4 | – | – | – | 16 | 4 | 1 | – | – | – | – | – | – | – | – | – |

## Stromkreise

| Stromkreis | Ziel | Endstelle | RCD-Test (ja/nein) |
|---|---|---|---|
| SK1 | Werkstatt | Steckdose | ja |
| SK2 | Werkstatt | Steckdose | ja |
| SK3 | Werkstatt | Drehstromsteckdose | ja |
| SK4 | Werkstatt | 5-polige Anschlussdose | ja |

## Steckdosen (Platzierung)

Raster für die Anordnung der Steckdosen/Anschlussdosen oberhalb des Schaltkastens.

|         | Spalte 1 | Spalte 2 | Spalte 3 |
|---------|----------|----------|----------|
| Reihe 1 | SK1#ja | SK2 | SK3 |
| Reihe 2 | SK1#fehlt | SK2:Lichtauslass | – |
| Reihe 3 | SK1:Lichtauslass | – | – |
| Reihe 4 | SK4 | – | – |

## Anlage (Kopfdaten)

| Feld | Wert | Einheit |
|---|---|---|
| Name | Unterverteiler Demo 09 | – |
| Beschreibung | Demo für Werkstatt | – |
| Anlagenbezeichnung | UV D09 | – |
| Netzform | TN-S | – |
| Spannung Einspeisung | 400 | V |
| Spannung Stromkreise | 400 | V |

## Mängel

| Punkt | Schlüsselwörter |
|---|---|
| Kennzeichnung Dosen | Dose + Kennzeichnung; Dose + Beschriftung; Dose + Schild; Steckdose + Kennzeichnung; Steckdose + Beschriftung; Steckdose + Schild |
