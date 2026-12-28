# Bauteile – Werkstatt RCD Typ B

Aus `anforderung.md` erzeugt (`tools/demo_erstellung.js`), nicht von Hand ändern.

## Bauteile

| Bauteil | Gruppe | Typ/Charakteristik | Fehlerstrom | Nennstrom | Max. Querschnitt | Pole | Selektiv | Abklemmen | Anzahl LS | tA | IA | UB | tA DC | IA DC | AFDD | Riso Elektronik (MΩ) | Kennzeichen |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| **Einheit** |  |  | mA | A | mm² |  |  |  |  | ms | mA | V | ms | mA | – | – | – |
| Hauptschalter | – | – | – | 40 | 16 | 3 | – | – | – | – | – | – | – | – | – | – | – |
| L1-Klemme | – | – | – | 63 | 16 | – | – | – | – | – | – | – | – | – | – | – | – |
| L2-Klemme | – | – | – | 63 | 16 | – | – | – | – | – | – | – | – | – | – | – | – |
| L3-Klemme | – | – | – | 63 | 16 | – | – | – | – | – | – | – | – | – | – | – | – |
| N-Klemme | – | – | – | 63 | 16 | – | – | – | – | – | – | – | – | – | – | – | – |
| PE-Klemme | – | – | – | 63 | 16 | – | – | – | – | – | – | – | – | – | – | – | – |
| RCD1 | G1 | B | 30 | 40 | 16 | 4 | nein | nein | 3 | 22 | 18 | 1 | 25 | 58 | – | 0,15 | -1F3 |
| LS1 | G1 | C | – | 16 | 16 | 3 | – | – | – | – | – | – | – | – | – | – | Standard |
| LS2 | G1 | B | – | 16 | 16 | 1 | – | – | – | – | – | – | – | – | – | – | Standard |
| LS3 | G1 | B | – | 16 | 16 | 2 | – | – | – | – | – | – | – | – | ja | 0,3 | Standard |
| Reihenklemme_L1_SK1 | – | – | – | 16 | 4 | 1 | – | – | – | – | – | – | – | – | – | – | – |
| Reihenklemme_L2_SK1 | – | – | – | 16 | 4 | 1 | – | – | – | – | – | – | – | – | – | – | – |
| Reihenklemme_L3_SK1 | – | – | – | 16 | 4 | 1 | – | – | – | – | – | – | – | – | – | – | – |
| Reihenklemme_N_SK1 | – | – | – | 16 | 4 | 1 | – | – | – | – | – | – | – | – | – | – | – |
| Reihenklemme_PE_SK1 | – | – | – | 16 | 4 | 1 | – | – | – | – | – | – | – | – | – | – | – |
| Reihenklemme_L_SK2 | – | – | – | 16 | 4 | 1 | – | – | – | – | – | – | – | – | – | – | – |
| Reihenklemme_N_SK2 | – | – | – | 16 | 4 | 1 | – | – | – | – | – | – | – | – | – | – | – |
| Reihenklemme_PE_SK2 | – | – | – | 16 | 4 | 1 | – | – | – | – | – | – | – | – | – | – | – |
| Reihenklemme_L_SK3 | – | – | – | 16 | 4 | 1 | – | – | – | – | – | – | – | – | – | – | – |
| Reihenklemme_N_SK3 | – | – | – | 16 | 4 | 1 | – | – | – | – | – | – | – | – | – | – | – |
| Reihenklemme_PE_SK3 | – | – | – | 16 | 4 | 1 | – | – | – | – | – | – | – | – | – | – | – |

## Stromkreise

| Stromkreis | Ziel | Endstelle | RCD-Test (ja/nein) |
|---|---|---|---|
| SK1 | CEE Werkbank | Drehstromsteckdose | ja |
| SK2 | Steckdose Werkbank | Steckdose | ja |
| SK3 | Steckdosen Büro | Steckdose | ja |

## Steckdosen (Platzierung)

Raster für die Anordnung der Steckdosen/Anschlussdosen oberhalb des Schaltkastens.

|         | Spalte 1 | Spalte 2 | Spalte 3 |
|---------|----------|----------|----------|
| Reihe 1 | SK1+Deckel | SK2+Deckel | SK3 |
| Reihe 2 | – | – | SK3 |

## Legende

| Bauteil | Kennzeichen | Text |
|---|---|---|
| RCD1 | -1F3 | RCD CEE Werkbank, Steckdose Werkbank, Steckdosen Büro |
| LS1 | F2-1 | CEE Werkbank |

## Anlage (Kopfdaten)

| Feld | Wert | Einheit |
|---|---|---|
| Name | Werkstatt RCD Typ B | – |
| Beschreibung | RCD Typ B mit Riso-Elektronik 0,15 MΩ und LS mit AFDD 0,3 MΩ: ohne Abklemmen n.i.O. | – |
| Anlagenbezeichnung | UV D20 | – |
| Netzform | TN-S | – |
| Spannung Einspeisung | 400 | V |
| Spannung Stromkreise | 400 | V |
