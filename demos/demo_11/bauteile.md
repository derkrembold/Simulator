# Bauteile – Unterverteiler Demo 11

Aus `anforderung.md` erzeugt (`tools/demo_erstellung.js`), nicht von Hand ändern.

## Bauteile

| Bauteil | Gruppe | Typ/Charakteristik | Fehlerstrom | Nennstrom | Max. Querschnitt | Pole | Selektiv | Abklemmen | Anzahl LS | tA | IA | UB | tA DC | IA DC | Kennzeichen |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| **Einheit** |  |  | mA | A | mm² |  |  |  |  | ms | mA | V | ms | mA | – |
| Hauptschalter | – | – | – | 40 | 16 | 3 | – | – | – | – | – | – | – | – | – |
| L1-Klemme | – | – | – | 63 | 16 | – | – | – | – | – | – | – | – | – | – |
| L2-Klemme | – | – | – | 63 | 16 | – | – | – | – | – | – | – | – | – | – |
| L3-Klemme | – | – | – | 63 | 16 | – | – | – | – | – | – | – | – | – | – |
| N-Klemme | – | – | – | 63 | 16 | – | – | – | – | – | – | – | – | – | – |
| PE-Klemme | – | – | – | 63 | 16 | – | – | – | – | – | – | – | – | – | – |
| RCD1 | G1 | A | 30 | 40 | 16 | 2 | nein | nein | 2 | 22 | 18 | 1 | – | – | Standard |
| LS1 | G1 | B | – | 16 | 16 | 1 | – | – | – | – | – | – | – | – | Standard |
| LS2 | G1 | B | – | 10 | 16 | 1 | – | – | – | – | – | – | – | – | Standard |
| RCD2 | G2 | B | 30 | 40 | 16 | 2 | nein | nein | 2 | 22 | 18 | 1 | 25 | 58 | Standard |
| LS3 | G2 | B | – | 16 | 16 | 1 | – | – | – | – | – | – | – | – | Standard |
| LS4 | G2 | B | – | 10 | 16 | 1 | – | – | – | – | – | – | – | – | Standard |
| Reihenklemme_L_SK1 | – | – | – | 16 | 4 | 1 | – | – | – | – | – | – | – | – | – |
| Reihenklemme_N_SK1 | – | – | – | 16 | 4 | 1 | – | – | – | – | – | – | – | – | – |
| Reihenklemme_PE_SK1 | – | – | – | 16 | 4 | 1 | – | – | – | – | – | – | – | – | – |
| Reihenklemme_L_SK2 | – | – | – | 16 | 4 | 1 | – | – | – | – | – | – | – | – | – |
| Reihenklemme_N_SK2 | – | – | – | 16 | 4 | 1 | – | – | – | – | – | – | – | – | – |
| Reihenklemme_PE_SK2 | – | – | – | 16 | 4 | 1 | – | – | – | – | – | – | – | – | – |
| Reihenklemme_L_SK3 | – | – | – | 16 | 4 | 1 | – | – | – | – | – | – | – | – | – |
| Reihenklemme_N_SK3 | – | – | – | 16 | 4 | 1 | – | – | – | – | – | – | – | – | – |
| Reihenklemme_PE_SK3 | – | – | – | 16 | 4 | 1 | – | – | – | – | – | – | – | – | – |
| Reihenklemme_L_SK4 | – | – | – | 16 | 4 | 1 | – | – | – | – | – | – | – | – | – |
| Reihenklemme_N_SK4 | – | – | – | 16 | 4 | 1 | – | – | – | – | – | – | – | – | – |
| Reihenklemme_PE_SK4 | – | – | – | 16 | 4 | 1 | – | – | – | – | – | – | – | – | – |

## Stromkreise

| Stromkreis | Ziel | Endstelle | RCD-Test (ja/nein) |
|---|---|---|---|
| SK1 | Schlafzimmer 1 Steckdosen | Steckdose | ja |
| SK2 | Schlafzimmer 1 Licht | Lichtauslass | ja |
| SK3 | Schlafzimmer 2 Steckdosen | Steckdose | ja |
| SK4 | Schlafzimmer 2 Licht | Lichtauslass | ja |

## Steckdosen (Platzierung)

Raster für die Anordnung der Steckdosen/Anschlussdosen oberhalb des Schaltkastens.

|         | Spalte 1 | Spalte 2 | Spalte 3 |
|---------|----------|----------|----------|
| Reihe 1 | SK1 | SK2 | SK3 |
| Reihe 2 | SK1 [Fehler N=0,2] | SK2:Steckdose | SK3 [Fehler PE=0,5] |
| Reihe 3 | SK4 | – | – |
| Reihe 4 | SK4:Steckdose | – | – |

## Legende

| Bauteil | Kennzeichen | Text |
|---|---|---|
| RCD1 | F3-1 | RCD Schlafzimmer 1 Steckdosen, Schlafzimmer 1 Licht |
| LS1 | F2-1 | Schlafzimmer 1 Steckdosen |
| LS2 | F2-2 | Schlafzimmer 1 Licht |
| RCD2 | F3-2 | RCD Schlafzimmer 2 Steckdosen, Schlafzimmer 2 Licht |
| LS3 | F2-3 | Schlafzimmer 2 Steckdosen |
| LS4 | F2-4 | Schlafzimmer 2 Licht |

## Anlage (Kopfdaten)

| Feld | Wert | Einheit |
|---|---|---|
| Name | Unterverteiler Demo 11 | – |
| Beschreibung | 3-poliger Hauptschalter, 2 RCD (2-polig, Typ A und B), 4 LS (Steckdosen und Licht) | – |
| Anlagenbezeichnung | UV D11 | – |
| Netzform | TN-S | – |
| Spannung Einspeisung | 400 | V |
| Spannung Stromkreise | 230 | V |
