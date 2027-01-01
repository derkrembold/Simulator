# Netzplan – testcase_15

Hauptverteilung, Schritt 4b (sim-q8h.14): wie testcase_14 (SLS im NAR, fünf HLAK auf
der unteren Hutschiene des AAR), dazu ein Stromkreis im AAR. Auf der oberen Hutschiene
(H2) sitzen RCD1 und LS1, auf der unteren (H1) rechts neben der HLAK die Reihenklemmen
von SK1, dahinter eine Steckdose im Steckdosenfeld.

Jede HLAK-Seite hat je Leitung ein eigenes Netz, in der Reihenfolge der Schrauben
(Entscheidung Mensch an sim-q8h.14): oben e1 Zählerleitung, unten a3 Hauptleitung zur UV
(N2, N4, N6, N8, N10), a4 Abgang im AAR (N14 zum RCD, N15 N zum RCD, N16 PE zur
Reihenklemme). Eine gelöste Schraube trennt nur ihre Leitung.

Die Leitungen von der HLAK zum RCD sind nur durch den SLS geschützt und darum für
dessen Nennstrom bemessen (E 50 A, 10 mm²). Die Hutschienen haben keinen PE-Anschluss.

Leiterfarben nach DIN EN 60445: L1 braun, L2 schwarz, L3 grau. Verdrahtung im
Zählerschrank H07V-U, Hauptleitung zur UV und Leitung zur Steckdose NYM-J.

---

## Tabelle 1: H1

| Pin                     |   N1   |   N2  |    N3   |    N4   |   N5   |   N6  |   N7   |   N8  |   N9   |  N10  |  N11  |  N12  |  N13  |  N14   |  N15   |  N16   |  N18   |  N19   |  N20  |  N21  |  N22  |
| ----------------------- | :----: | :---: | :-----: | :-----: | :----: | :---: | :----: | :---: | :----: | :---: | :---: | :---: | :---: | :----: | :----: | :----: | :----: | :----: | :---: | :---: | :---: |
| **Quelle**              |   H1   |   H1  |    H1   |    H1   |   H1   |   H1  |   H1   |   H1  |   H1   |   H1  |   H1  |   H1  |   H1  |   H1   |   H1   |   H1   |   H2   |   H2   |   H1  |   H1  |   H1  |
| **Farbe**               | braun  | braun | schwarz | schwarz |  grau  |  grau |  blau  |  blau | gn-ge  | gn-ge | blank | blank | blank | braun  |  blau  | gn-ge  |  blau  | braun  | braun |  blau | gn-ge |
| **Querschnitt (mm²)**   |   16   |   16  |    16   |    16   |   16   |   16  |   16   |   16  |   16   |   16  |   –   |   –   |   –   |   10   |   10   |  2.5   |  2.5   |  2.5   |  2.5  |  2.5  |  2.5  |
| **Kabeltyp**            | H07V-U | NYM-J |  H07V-U |  NYM-J  | H07V-U | NYM-J | H07V-U | NYM-J | H07V-U | NYM-J |   –   |   –   |   –   | H07V-U | H07V-U | H07V-U | H07V-U | H07V-U | NYM-J | NYM-J | NYM-J |
| Einspeisung.L1          |        |       |         |         |        |       |        |       |        |       |   L1  |       |       |        |        |        |        |        |       |       |       |
| Einspeisung.L2          |        |       |         |         |        |       |        |       |        |       |       |   L2  |       |        |        |        |        |        |       |       |       |
| Einspeisung.L3          |        |       |         |         |        |       |        |       |        |       |       |       |   L3  |        |        |        |        |        |       |       |       |
| Einspeisung.N           |        |       |         |         |        |       |   N    |       |        |       |       |       |       |        |        |        |        |        |       |       |       |
| Einspeisung.PE          |        |       |         |         |        |       |        |       |   PE   |       |       |       |       |        |        |        |        |        |       |       |       |
| SLS_L1.i1               |        |       |         |         |        |       |        |       |        |       |   L1  |       |       |        |        |        |        |        |       |       |       |
| SLS_L1.o1               |   L1   |       |         |         |        |       |        |       |        |       |       |       |       |        |        |        |        |        |       |       |       |
| SLS_L2.i1               |        |       |         |         |        |       |        |       |        |       |       |   L2  |       |        |        |        |        |        |       |       |       |
| SLS_L2.o1               |        |       |    L2   |         |        |       |        |       |        |       |       |       |       |        |        |        |        |        |       |       |       |
| SLS_L3.i1               |        |       |         |         |        |       |        |       |        |       |       |       |   L3  |        |        |        |        |        |       |       |       |
| SLS_L3.o1               |        |       |         |         |   L3   |       |        |       |        |       |       |       |       |        |        |        |        |        |       |       |       |
| HLAK_L1.i1              |   L1   |       |         |         |        |       |        |       |        |       |       |       |       |        |        |        |        |        |       |       |       |
| HLAK_L1.o1              |        |   L1  |         |         |        |       |        |       |        |       |       |       |       |   L1   |        |        |        |        |       |       |       |
| HLAK_L2.i1              |        |       |    L2   |         |        |       |        |       |        |       |       |       |       |        |        |        |        |        |       |       |       |
| HLAK_L2.o1              |        |       |         |    L2   |        |       |        |       |        |       |       |       |       |        |        |        |        |        |       |       |       |
| HLAK_L3.i1              |        |       |         |         |   L3   |       |        |       |        |       |       |       |       |        |        |        |        |        |       |       |       |
| HLAK_L3.o1              |        |       |         |         |        |   L3  |        |       |        |       |       |       |       |        |        |        |        |        |       |       |       |
| HLAK_N.i1               |        |       |         |         |        |       |   N    |       |        |       |       |       |       |        |        |        |        |        |       |       |       |
| HLAK_N.o1               |        |       |         |         |        |       |        |   N   |        |       |       |       |       |        |   N    |        |        |        |       |       |       |
| HLAK_PE.io1             |        |       |         |         |        |       |        |       |   PE   |       |       |       |       |        |        |        |        |        |       |       |       |
| HLAK_PE.io2             |        |       |         |         |        |       |        |       |        |   PE  |       |       |       |        |        |   PE   |        |        |       |       |       |
| Reihenklemme_L_SK1.i1   |        |       |         |         |        |       |        |       |        |       |       |       |       |        |        |        |        |   L1   |       |       |       |
| Reihenklemme_L_SK1.o1   |        |       |         |         |        |       |        |       |        |       |       |       |       |        |        |        |        |        |   L1  |       |       |
| Reihenklemme_N_SK1.i1   |        |       |         |         |        |       |        |       |        |       |       |       |       |        |        |        |   N    |        |       |       |       |
| Reihenklemme_N_SK1.o1   |        |       |         |         |        |       |        |       |        |       |       |       |       |        |        |        |        |        |       |   N   |       |
| Reihenklemme_PE_SK1.io1 |        |       |         |         |        |       |        |       |        |       |       |       |       |        |        |   PE   |        |        |       |       |       |
| Reihenklemme_PE_SK1.io2 |        |       |         |         |        |       |        |       |        |       |       |       |       |        |        |        |        |        |       |       |   PE  |
| Endstelle_SK1.i1        |        |       |         |         |        |       |        |       |        |       |       |       |       |        |        |        |        |        |   L1  |       |       |
| Endstelle_SK1.i2        |        |       |         |         |        |       |        |       |        |       |       |       |       |        |        |        |        |        |       |   N   |       |
| Endstelle_SK1.i3        |        |       |         |         |        |       |        |       |        |       |       |       |       |        |        |        |        |        |       |       |   PE  |

---

## Tabelle 2: H2

| Pin                   |  N14   |  N15   |  N17   |  N18   |  N19   |
| --------------------- | :----: | :----: | :----: | :----: | :----: |
| **Quelle**            |   H1   |   H1   |   H2   |   H2   |   H2   |
| **Farbe**             | braun  |  blau  | braun  |  blau  | braun  |
| **Querschnitt (mm²)** |   10   |   10   |  2.5   |  2.5   |  2.5   |
| **Kabeltyp**          | H07V-U | H07V-U | H07V-U | H07V-U | H07V-U |
| RCD1.i1               |   L1   |        |        |        |        |
| RCD1.i2               |        |   N    |        |        |        |
| RCD1.o1               |        |        |   L1   |        |        |
| RCD1.o2               |        |        |        |   N    |        |
| LS1.i1                |        |        |   L1   |        |        |
| LS1.o1                |        |        |        |        |   L1   |
