# Bauteile – Unterverteiler Demo 14

Aus `anforderung.md` erzeugt (`tools/demo_erstellung.js`), nicht von Hand ändern.

## Bauteile

| Bauteil | Gruppe | Typ/Charakteristik | Fehlerstrom | Nennstrom | Max. Querschnitt | Pole | Selektiv | Abklemmen | Anzahl LS | tA | IA | UB | tA DC | IA DC | Kennzeichen |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| **Einheit** |  |  | mA | A | mm² |  |  |  |  | ms | mA | V | ms | mA | – |
| Hauptschalter | – | – | – | 63 | 16 | 3 | – | – | – | – | – | – | – | – | – |
| L1-Klemme | – | – | – | 63 | 16 | – | – | – | – | – | – | – | – | – | – |
| L2-Klemme | – | – | – | 63 | 16 | – | – | – | – | – | – | – | – | – | – |
| L3-Klemme | – | – | – | 63 | 16 | – | – | – | – | – | – | – | – | – | – |
| N-Klemme | – | – | – | 63 | 16 | – | – | – | – | – | – | – | – | – | – |
| PE-Klemme | – | – | – | 63 | 16 | – | – | – | – | – | – | – | – | – | – |
| RCD1 | G1 | B | 30 | 63 | 16 | 4 | nein | ja | 2 | 22 | 18 | 1 | 25 | 58 | Standard |
| LS1 | G1 | C | – | 32 | 16 | 3 | – | – | – | – | – | – | – | – | Standard |
| LS2 | G1 | C | – | 20 | 16 | 3 | – | – | – | – | – | – | – | – | Standard |
| RCD2 | G2 | A | 30 | 40 | 16 | 2 | nein | nein | 2 | 22 | 18 | 1 | – | – | Standard |
| LS3 | G2 | B | – | 16 | 16 | 1 | – | – | – | – | – | – | – | – | Standard |
| LS4 | G2 | B | – | 10 | 16 | 1 | – | – | – | – | – | – | – | – | Standard |
| LS5 | G3 | B | – | 10 | 16 | 1 | – | – | – | – | – | – | – | – | fehlt |
| Reihenklemme_L1_SK1 | – | – | – | 16 | 6 | 1 | – | – | – | – | – | – | – | – | – |
| Reihenklemme_L2_SK1 | – | – | – | 16 | 6 | 1 | – | – | – | – | – | – | – | – | – |
| Reihenklemme_L3_SK1 | – | – | – | 16 | 6 | 1 | – | – | – | – | – | – | – | – | – |
| Reihenklemme_N_SK1 | – | – | – | 16 | 6 | 1 | – | – | – | – | – | – | – | – | – |
| Reihenklemme_PE_SK1 | – | – | – | 16 | 6 | 1 | – | – | – | – | – | – | – | – | – |
| Reihenklemme_L1_SK2 | – | – | – | 16 | 4 | 1 | – | – | – | – | – | – | – | – | – |
| Reihenklemme_L2_SK2 | – | – | – | 16 | 4 | 1 | – | – | – | – | – | – | – | – | – |
| Reihenklemme_L3_SK2 | – | – | – | 16 | 4 | 1 | – | – | – | – | – | – | – | – | – |
| Reihenklemme_N_SK2 | – | – | – | 16 | 4 | 1 | – | – | – | – | – | – | – | – | – |
| Reihenklemme_PE_SK2 | – | – | – | 16 | 4 | 1 | – | – | – | – | – | – | – | – | – |
| Reihenklemme_L_SK3 | – | – | – | 16 | 4 | 1 | – | – | – | – | – | – | – | – | – |
| Reihenklemme_N_SK3 | – | – | – | 16 | 4 | 1 | – | – | – | – | – | – | – | – | – |
| Reihenklemme_PE_SK3 | – | – | – | 16 | 4 | 1 | – | – | – | – | – | – | – | – | – |
| Reihenklemme_L_SK4 | – | – | – | 16 | 4 | 1 | – | – | – | – | – | – | – | – | – |
| Reihenklemme_N_SK4 | – | – | – | 16 | 4 | 1 | – | – | – | – | – | – | – | – | – |
| Reihenklemme_PE_SK4 | – | – | – | 16 | 4 | 1 | – | – | – | – | – | – | – | – | – |
| Reihenklemme_L_SK5 | – | – | – | 16 | 4 | 1 | – | – | – | – | – | – | – | – | – |
| Reihenklemme_N_SK5 | – | – | – | 16 | 4 | 1 | – | – | – | – | – | – | – | – | – |
| Reihenklemme_PE_SK5 | – | – | – | 16 | 4 | 1 | – | – | – | – | – | – | – | – | – |

## Stromkreise

| Stromkreis | Ziel | Endstelle | RCD-Test (ja/nein) |
|---|---|---|---|
| SK1 | Werkstatt Drehstrom | Drehstromsteckdose | ja |
| SK2 | Werkstatt Kompressor | 5-poliger Kabelabzweigkasten | ja |
| SK3 | Büro Steckdosen | Steckdose | ja |
| SK4 | Büro Licht | Lichtauslass | ja |
| SK5 | Flur Licht | Lichtauslass | nein |

## Steckdosen (Platzierung)

Raster für die Anordnung der Steckdosen/Anschlussdosen oberhalb des Schaltkastens.

|         | Spalte 1 | Spalte 2 | Spalte 3 |
|---------|----------|----------|----------|
| Reihe 1 | SK1#fehlt | SK2 | SK3 |
| Reihe 2 | – | – | SK3 |
| Reihe 3 | SK4 | SK5 | – |
| Reihe 4 | SK4 | – | – |

## Anlage (Kopfdaten)

| Feld | Wert | Einheit |
|---|---|---|
| Name | Unterverteiler Demo 14 | – |
| Beschreibung | 3-poliger Hauptschalter, 4-poliger RCD Typ B mit 2 Drehstrom-LS, 2-poliger RCD Typ A, 1 LS ohne RCD | – |
| Anlagenbezeichnung | UV D14 | – |
| Netzform | TN-S | – |
| Spannung Einspeisung | 400 | V |
| Spannung Stromkreise | 400 | V |

## Mängel

| Punkt | Schlüsselwörter |
|---|---|
| Dokumentation | LS + Kennzeichnung; LS + Beschriftung; LS + Schild; LS5 + Kennzeichnung; LS5 + Beschriftung; LS5 + Schild; Leitungsschutzschalter + Kennzeichnung; Leitungsschutzschalter + Beschriftung; Leitungsschutzschalter + Schild; Sicherung + Kennzeichnung; Sicherung + Beschriftung; Schutzorgan + Kennzeichnung; Schutzorgan + Beschriftung; Betriebsmittel + Kennzeichnung; Betriebsmittel + Beschriftung |
| Kennzeichnung Dosen | Dose + Kennzeichnung; Dose + Beschriftung; Dose + Schild; Steckdose + Kennzeichnung; Steckdose + Beschriftung; Steckdose + Schild; Drehstromsteckdose + Kennzeichnung; Drehstromsteckdose + Beschriftung; Drehstromsteckdose + Schild |
