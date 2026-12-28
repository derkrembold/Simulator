# Bauteile – Werkstatt Drehstrom

Aus `anforderung.md` erzeugt (`tools/demo_erstellung.js`), nicht von Hand ändern.

## Bauteile

| Bauteil | Gruppe | Typ/Charakteristik | Fehlerstrom | Nennstrom | Max. Querschnitt | Pole | Selektiv | Abklemmen | Anzahl LS | tA | IA | UB | Kennzeichen |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| **Einheit** |  |  | mA | A | mm² |  |  |  |  | ms | mA | V | – |
| Hauptschalter | – | – | – | 63 | 16 | 3 | – | – | – | – | – | – | – |
| L1-Klemme | – | – | – | 63 | 16 | – | – | – | – | – | – | – | – |
| L2-Klemme | – | – | – | 63 | 16 | – | – | – | – | – | – | – | – |
| L3-Klemme | – | – | – | 63 | 16 | – | – | – | – | – | – | – | – |
| N-Klemme | – | – | – | 63 | 16 | – | – | – | – | – | – | – | – |
| PE-Klemme | – | – | – | 63 | 16 | – | – | – | – | – | – | – | – |
| RCD1 | G1 | A | 30 | 63 | 16 | 4 | nein | nein | 4 | 22 | 18 | 1 | Standard |
| LS1 | G1 | C | – | 16 | 16 | 3 | – | – | – | – | – | – | Standard |
| LS2 | G1 | C | – | 16 | 16 | 3 | – | – | – | – | – | – | Standard |
| LS3 | G1 | B | – | 16 | 16 | 1 | – | – | – | – | – | – | Standard |
| LS4 | G1 | B | – | 10 | 16 | 1 | – | – | – | – | – | – | Standard |
| Reihenklemme_L1_SK1 | – | – | – | 16 | 4 | 1 | – | – | – | – | – | – | – |
| Reihenklemme_L2_SK1 | – | – | – | 16 | 4 | 1 | – | – | – | – | – | – | – |
| Reihenklemme_L3_SK1 | – | – | – | 16 | 4 | 1 | – | – | – | – | – | – | – |
| Reihenklemme_N_SK1 | – | – | – | 16 | 4 | 1 | – | – | – | – | – | – | – |
| Reihenklemme_PE_SK1 | – | – | – | 16 | 4 | 1 | – | – | – | – | – | – | – |
| Reihenklemme_L1_SK2 | – | – | – | 16 | 4 | 1 | – | – | – | – | – | – | – |
| Reihenklemme_L2_SK2 | – | – | – | 16 | 4 | 1 | – | – | – | – | – | – | – |
| Reihenklemme_L3_SK2 | – | – | – | 16 | 4 | 1 | – | – | – | – | – | – | – |
| Reihenklemme_N_SK2 | – | – | – | 16 | 4 | 1 | – | – | – | – | – | – | – |
| Reihenklemme_PE_SK2 | – | – | – | 16 | 4 | 1 | – | – | – | – | – | – | – |
| Reihenklemme_L_SK3 | – | – | – | 16 | 4 | 1 | – | – | – | – | – | – | – |
| Reihenklemme_N_SK3 | – | – | – | 16 | 4 | 1 | – | – | – | – | – | – | – |
| Reihenklemme_PE_SK3 | – | – | – | 16 | 4 | 1 | – | – | – | – | – | – | – |
| Reihenklemme_L_SK4 | – | – | – | 16 | 4 | 1 | – | – | – | – | – | – | – |
| Reihenklemme_N_SK4 | – | – | – | 16 | 4 | 1 | – | – | – | – | – | – | – |
| Reihenklemme_PE_SK4 | – | – | – | 16 | 4 | 1 | – | – | – | – | – | – | – |

## Stromkreise

| Stromkreis | Ziel | Endstelle | RCD-Test (ja/nein) |
|---|---|---|---|
| SK1 | CEE Werkbank | Drehstromsteckdose | ja |
| SK2 | CEE Kompressor | Drehstromsteckdose | ja |
| SK3 | Steckdosen Werkbank | Steckdose | ja |
| SK4 | Licht Werkstatt | Lichtauslass | ja |

## Steckdosen (Platzierung)

Raster für die Anordnung der Steckdosen/Anschlussdosen oberhalb des Schaltkastens.

|         | Spalte 1 | Spalte 2 | Spalte 3 |
|---------|----------|----------|----------|
| Reihe 1 | SK1+Deckel | SK2#SK1+Deckel | SK3+Deckel |
| Reihe 2 | – | – | SK3+Deckel |
| Reihe 3 | SK4 | – | – |
| Reihe 4 | SK4 | – | – |

## Anlage (Kopfdaten)

| Feld | Wert | Einheit |
|---|---|---|
| Name | Werkstatt Drehstrom | – |
| Beschreibung | Werkstatt: zwei Drehstromsteckdosen, eine davon mit vertauschten Außenleitern (Linksdrehfeld), Steckdosen und Licht | – |
| Anlagenbezeichnung | UV D18 | – |
| Netzform | TN-S | – |
| Spannung Einspeisung | 400 | V |
| Spannung Stromkreise | 400 | V |

## Mängel

| Punkt | Schlüsselwörter |
|---|---|
| Kennzeichnung Dosen | Dose + Kennzeichnung; Dose + Beschriftung; Dose + Schild; Steckdose + Kennzeichnung; Steckdose + Beschriftung; Steckdose + Schild; Drehstromsteckdose + Kennzeichnung; Drehstromsteckdose + Beschriftung; Drehstromsteckdose + Schild |
