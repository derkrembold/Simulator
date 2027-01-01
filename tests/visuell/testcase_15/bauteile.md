# Bauteile – testcase_15

Hauptverteilung (Zählerschrank nach VDE-AR-N 4100, sim-q8h), Schritt 4b (sim-q8h.14):
wie testcase_14 mit SLS und den fünf HLAK, dazu ein RCD und ein LS auf der oberen
Hutschiene des AAR und eine Steckdose. Siehe `docs/KONZEPT.md`, Abschnitt
"Hauptverteilung".

## Anlage (Kopfdaten)

| Feld | Wert | Einheit |
|---|---|---|
| Name | HV mit Stromkreis im AAR | – |
| Beschreibung | Zählerschrank mit SLS (E 50 A), HLAK, RCD und LS im AAR und einer Steckdose (sim-q8h.14) | – |
| Anlagenbezeichnung | HV T15 | – |
| Art | hv | – |
| Zählerbefestigung | BKE | – |
| Netzform | TN-S | – |
| Spannung Einspeisung | 400 | V |
| Spannung Stromkreise | 230 | V |
| Vorimpedanz | 0,25 | Ω |

## Bauteile

| Bauteil             | Gruppe | Typ/Charakteristik | Fehlerstrom | Nennstrom | Max. Querschnitt | Pole | Selektiv | Abklemmen | Anzahl LS | tA | IA | UB |
| ------------------- | ------ | ------------------ | ----------- | --------- | ---------------- | ---- | -------- | --------- | --------- | -- | -- | -- |
| **Einheit**         |        |                    | mA          | A         | mm²              |      |          |           |           | ms | mA | V  |
| SLS_L1              | –      | E                  | –           | 50        | –                | 1    | –        | –         | –         | –  | –  | –  |
| SLS_L2              | –      | E                  | –           | 50        | –                | 1    | –        | –         | –         | –  | –  | –  |
| SLS_L3              | –      | E                  | –           | 50        | –                | 1    | –        | –         | –         | –  | –  | –  |
| HLAK_L1             | –      | –                  | –           | 63        | 16               | 1    | –        | –         | –         | –  | –  | –  |
| HLAK_L2             | –      | –                  | –           | 63        | 16               | 1    | –        | –         | –         | –  | –  | –  |
| HLAK_L3             | –      | –                  | –           | 63        | 16               | 1    | –        | –         | –         | –  | –  | –  |
| HLAK_N              | –      | –                  | –           | 63        | 16               | 1    | –        | –         | –         | –  | –  | –  |
| HLAK_PE             | –      | –                  | –           | 63        | 16               | –    | –        | –         | –         | –  | –  | –  |
| RCD1                | G1     | A                  | 30          | 40        | 16               | 2    | nein     | nein      | 1         | 24 | 19 | 1  |
| LS1                 | G1     | B                  | –           | 16        | 16               | 1    | –        | –         | –         | –  | –  | –  |
| Reihenklemme_L_SK1  | –      | –                  | –           | 16        | 4                | 1    | –        | –         | –         | –  | –  | –  |
| Reihenklemme_N_SK1  | –      | –                  | –           | 16        | 4                | 1    | –        | –         | –         | –  | –  | –  |
| Reihenklemme_PE_SK1 | –      | –                  | –           | 16        | 4                | 1    | –        | –         | –         | –  | –  | –  |

## Stromkreise

| Stromkreis | Ziel | Endstelle | RCD-Test (ja/nein) |
|---|---|---|---|
| SK1 | Steckdose Zählerraum | Steckdose | ja |

## Steckdosen (Platzierung)

|         | Spalte 1 |
|---------|----------|
| Reihe 1 | SK1      |
