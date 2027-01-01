# Bauteile – Hauptverteilung Demo

Aus `anforderung.md` erzeugt (`tools/demo_erstellung.js`), nicht von Hand ändern.

## Bauteile

| Bauteil | Gruppe | Typ/Charakteristik | Fehlerstrom | Nennstrom | Max. Querschnitt | Pole | Selektiv | Abklemmen | Anzahl LS | tA | IA | UB |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| **Einheit** |  |  | mA | A | mm² |  |  |  |  | ms | mA | V |
| SLS_L1 | – | E | – | 50 | – | 1 | – | – | – | – | – | – |
| SLS_L2 | – | E | – | 50 | – | 1 | – | – | – | – | – | – |
| SLS_L3 | – | E | – | 50 | – | 1 | – | – | – | – | – | – |
| HLAK_L1 | – | – | – | 63 | 16 | 1 | – | – | – | – | – | – |
| HLAK_L2 | – | – | – | 63 | 16 | 1 | – | – | – | – | – | – |
| HLAK_L3 | – | – | – | 63 | 16 | 1 | – | – | – | – | – | – |
| HLAK_N | – | – | – | 63 | 16 | 1 | – | – | – | – | – | – |
| HLAK_PE | – | – | – | 63 | 16 | – | – | – | – | – | – | – |
| RCD1 | G1 | A | 30 | 40 | 16 | 2 | nein | nein | 1 | 22 | 18 | 1 |
| LS1 | G1 | B | – | 16 | 16 | 1 | – | – | – | – | – | – |
| Reihenklemme_L_SK1 | – | – | – | 16 | 4 | 1 | – | – | – | – | – | – |
| Reihenklemme_N_SK1 | – | – | – | 16 | 4 | 1 | – | – | – | – | – | – |
| Reihenklemme_PE_SK1 | – | – | – | 16 | 4 | 1 | – | – | – | – | – | – |

## Stromkreise

| Stromkreis | Ziel | Endstelle |
|---|---|---|
| SK1 | Steckdose Zählerraum | Steckdose |

## Steckdosen (Platzierung)

Raster für die Anordnung der Steckdosen/Anschlussdosen oberhalb des Schaltkastens.

|         | Spalte 1 |
|---------|----------|
| Reihe 1 | SK1 |

## Anlage (Kopfdaten)

| Feld | Wert | Einheit |
|---|---|---|
| Name | Hauptverteilung Demo | – |
| Beschreibung | Zählerschrank mit SLS E 50 A, RCD und LS im AAR und einer Steckdose | – |
| Anlagenbezeichnung | HV D25 | – |
| Art | hv | – |
| Zählerbefestigung | BKE | – |
| Netzform | TN-S | – |
| Spannung Einspeisung | 400 | V |
| Spannung Stromkreise | 230 | V |
