# Bauteile – Hutschienen und PE

Aus `anforderung.md` erzeugt (`tools/demo_erstellung.js`), nicht von Hand ändern.

## Bauteile

| Bauteil | Gruppe | Typ/Charakteristik | Fehlerstrom | Nennstrom | Max. Querschnitt | Pole | Selektiv | Abklemmen | Anzahl LS | tA | IA | UB | Kennzeichen |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| **Einheit** |  |  | mA | A | mm² |  |  |  |  | ms | mA | V | – |
| Hauptschalter | – | – | – | 40 | 16 | 3 | – | – | – | – | – | – | – |
| L1-Klemme | – | – | – | 63 | 16 | – | – | – | – | – | – | – | – |
| L2-Klemme | – | – | – | 63 | 16 | – | – | – | – | – | – | – | – |
| L3-Klemme | – | – | – | 63 | 16 | – | – | – | – | – | – | – | – |
| N-Klemme | – | – | – | 63 | 16 | – | – | – | – | – | – | – | – |
| PE-Klemme | – | – | – | 63 | 16 | – | – | – | – | – | – | – | – |
| PE-Klemme_H2 | – | – | – | 63 | 16 | – | – | – | – | – | – | – | – |
| RCD1 | G1 | A | 30 | 40 | 16 | 2 | nein | nein | 2 | 22 | 18 | 1 | Standard |
| LS1 | G1 | B | – | 16 | 16 | 1 | – | – | – | – | – | – | Standard |
| LS2 | G1 | B | – | 10 | 16 | 1 | – | – | – | – | – | – | Standard |
| Reihenklemme_L_SK1 | – | – | – | 16 | 4 | 1 | – | – | – | – | – | – | – |
| Reihenklemme_N_SK1 | – | – | – | 16 | 4 | 1 | – | – | – | – | – | – | – |
| Reihenklemme_PE_SK1 | – | – | – | 16 | 4 | 1 | – | – | – | – | – | – | – |
| Reihenklemme_L_SK2 | – | – | – | 16 | 4 | 1 | – | – | – | – | – | – | – |
| Reihenklemme_N_SK2 | – | – | – | 16 | 4 | 1 | – | – | – | – | – | – | – |
| Reihenklemme_PE_SK2 | – | – | – | 16 | 4 | 1 | – | – | – | – | – | – | – |

## Stromkreise

| Stromkreis | Ziel | Endstelle | RCD-Test (ja/nein) |
|---|---|---|---|
| SK1 | Steckdosen Zimmer 1 | Steckdose | ja |
| SK2 | Licht Zimmer 1 | Lichtauslass | ja |

## Steckdosen (Platzierung)

Raster für die Anordnung der Steckdosen/Anschlussdosen oberhalb des Schaltkastens.

|         | Spalte 1 | Spalte 2 |
|---------|----------|----------|
| Reihe 1 | SK1 | SK2 |
| Reihe 2 | SK1 | – |

## Legende

| Bauteil | Kennzeichen | Text |
|---|---|---|
| RCD1 | F3-1 | RCD Steckdosen Zimmer 1, Licht Zimmer 1 |
| LS1 | F2-1 | Steckdosen Zimmer 1 |
| LS2 | F2-2 | Licht Zimmer 1 |

## Anlage (Kopfdaten)

| Feld | Wert | Einheit |
|---|---|---|
| Name | Hutschienen und PE | – |
| Beschreibung | PE-Klemme unten ohne Kontakt zur Hutschiene, mittlere Hutschiene mit eigener PE-Klemme, PE-Kontaktfehler | – |
| Anlagenbezeichnung | UV D19 | – |
| Netzform | TN-S | – |
| Spannung Einspeisung | 400 | V |
| Spannung Stromkreise | 230 | V |
