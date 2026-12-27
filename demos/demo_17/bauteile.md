# Bauteile – Küche

Aus `anforderung.md` erzeugt (`tools/demo_erstellung.js`), nicht von Hand ändern.

## Bauteile

| Bauteil | Gruppe | Typ/Charakteristik | Fehlerstrom | Nennstrom | Max. Querschnitt | Pole | Selektiv | Abklemmen | Anzahl LS | tA | IA | UB | AFDD | Kennzeichen |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| **Einheit** |  |  | mA | A | mm² |  |  |  |  | ms | mA | V | – | – |
| Hauptschalter | – | – | – | 40 | 16 | 3 | – | – | – | – | – | – | – | – |
| L1-Klemme | – | – | – | 63 | 16 | – | – | – | – | – | – | – | – | – |
| L2-Klemme | – | – | – | 63 | 16 | – | – | – | – | – | – | – | – | – |
| L3-Klemme | – | – | – | 63 | 16 | – | – | – | – | – | – | – | – | – |
| N-Klemme | – | – | – | 63 | 16 | – | – | – | – | – | – | – | – | – |
| PE-Klemme | – | – | – | 63 | 16 | – | – | – | – | – | – | – | – | – |
| RCD1 | G1 | A | 30 | 40 | 16 | 4 | nein | nein | 4 | 22 | 18 | 1 | – | fehlt |
| LS1 | G1 | B | – | 20 | 16 | 3 | – | – | – | – | – | – | – | fehlt |
| LS2 | G1 | B | – | 16 | 16 | 1 | – | – | – | – | – | – | – | fehlt |
| LS3 | G1 | B | – | 10 | 16 | 1 | – | – | – | – | – | – | – | fehlt |
| LS4 | G1 | B | – | 16 | 16 | 1 | – | – | – | – | – | – | – | fehlt |
| RCD2 | G2 | A | 30 | 40 | 16 | 2 | nein | nein | 1 | 22 | 18 | 1 | – | fehlt |
| LS5 | G2 | B | – | 16 | 16 | 2 | – | – | – | – | – | – | ja | fehlt |
| Reihenklemme_L1_SK1 | – | – | – | 16 | 4 | 1 | – | – | – | – | – | – | – | – |
| Reihenklemme_L2_SK1 | – | – | – | 16 | 4 | 1 | – | – | – | – | – | – | – | – |
| Reihenklemme_L3_SK1 | – | – | – | 16 | 4 | 1 | – | – | – | – | – | – | – | – |
| Reihenklemme_N_SK1 | – | – | – | 16 | 4 | 1 | – | – | – | – | – | – | – | – |
| Reihenklemme_PE_SK1 | – | – | – | 16 | 4 | 1 | – | – | – | – | – | – | – | – |
| Reihenklemme_L_SK2 | – | – | – | 16 | 4 | 1 | – | – | – | – | – | – | – | – |
| Reihenklemme_N_SK2 | – | – | – | 16 | 4 | 1 | – | – | – | – | – | – | – | – |
| Reihenklemme_PE_SK2 | – | – | – | 16 | 4 | 1 | – | – | – | – | – | – | – | – |
| Reihenklemme_L_SK3 | – | – | – | 16 | 4 | 1 | – | – | – | – | – | – | – | – |
| Reihenklemme_N_SK3 | – | – | – | 16 | 4 | 1 | – | – | – | – | – | – | – | – |
| Reihenklemme_PE_SK3 | – | – | – | 16 | 4 | 1 | – | – | – | – | – | – | – | – |
| Reihenklemme_L_SK4 | – | – | – | 16 | 4 | 1 | – | – | – | – | – | – | – | – |
| Reihenklemme_N_SK4 | – | – | – | 16 | 4 | 1 | – | – | – | – | – | – | – | – |
| Reihenklemme_PE_SK4 | – | – | – | 16 | 4 | 1 | – | – | – | – | – | – | – | – |
| Reihenklemme_L_SK5 | – | – | – | 16 | 4 | 1 | – | – | – | – | – | – | – | – |
| Reihenklemme_N_SK5 | – | – | – | 16 | 4 | 1 | – | – | – | – | – | – | – | – |
| Reihenklemme_PE_SK5 | – | – | – | 16 | 4 | 1 | – | – | – | – | – | – | – | – |

## Stromkreise

| Stromkreis | Ziel | Endstelle | RCD-Test (ja/nein) |
|---|---|---|---|
| SK1 | Herd | 5-polige Anschlussdose | ja |
| SK2 | Steckdosen Arbeitsplatte | Steckdose | ja |
| SK3 | Licht Küche | Lichtauslass | ja |
| SK4 | Essplatz | Steckdose | ja |
| SK5 | Geschirrspüler | Steckdose | ja |

## Steckdosen (Platzierung)

Raster für die Anordnung der Steckdosen/Anschlussdosen oberhalb des Schaltkastens.

|         | Spalte 1 | Spalte 2 | Spalte 3 |
|---------|----------|----------|----------|
| Reihe 1 | SK1 | SK2 | SK3 |
| Reihe 2 | – | SK2 | SK3 |
| Reihe 3 | – | SK2 | – |
| Reihe 4 | SK4 | SK5 | – |
| Reihe 5 | SK4 | – | – |
| Reihe 6 | SK4:Lichtauslass | – | – |

## Legende

| Bauteil | Kennzeichen | Text |
|---|---|---|
| RCD1 | F3-1 | RCD Herd, Steckdosen Arbeitsplatte, Licht Küche, Essplatz |
| LS1 | F2-1 | Herd |
| LS2 | F2-2 | Steckdosen Arbeitsplatte |
| LS3 | F2-3 | Licht Küche |
| LS4 | F2-4 | Essplatz |
| RCD2 | F3-2 | RCD Geschirrspüler |
| LS5 | F2-5 | Geschirrspüler |

## Anlage (Kopfdaten)

| Feld | Wert | Einheit |
|---|---|---|
| Name | Küche | – |
| Beschreibung | Küche: Herdanschlussdose (3-polig), Steckdosen, Licht, Essplatz gemischt, Geschirrspüler mit AFDD | – |
| Anlagenbezeichnung | UV D17 | – |
| Netzform | TN-S | – |
| Spannung Einspeisung | 400 | V |
| Spannung Stromkreise | 400 | V |
| Vorimpedanz | 0,25 | Ω |

## Mängel

| Punkt | Schlüsselwörter |
|---|---|
| Dokumentation | Kennzeichnung; Beschriftung |
