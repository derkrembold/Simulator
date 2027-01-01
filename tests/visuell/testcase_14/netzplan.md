# Netzplan – testcase_14

Hauptverteilung, Schritt 2b (sim-q8h.3): die fünf HLAK auf der unteren Hutschiene
des AAR. Je Klemme ein Netz für die Eingangsseite (obere zwei Schraubenreihen, vom
Zähler; vorerst die Einspeisung) und eins für die Abgangsseite (untere zwei Reihen,
Hauptleitung zur UV). Die Klemme verbindet beide Seiten (`i1` → `o1`). Die HLAK für
PE hat wie die PE-Klemme der UV keine Richtung (`io1` Eingang, `io2` Abgang).

Leiterfarben nach DIN EN 60445: L1 braun, L2 schwarz, L3 grau. Eingang: Zählerverdrahtung
(H07V-U), Abgang: Hauptleitung zur UV (NYM-J).

---

## Tabelle 1: H1

| Pin              |  N1   |   N2   |   N3    |   N4    |  N5   |  N6   |  N7  |  N8  |  N9   |  N10  |
| ---------------- | :---: | :----: | :-----: | :-----: | :---: | :---: | :--: | :--: | :---: | :---: |
| **Quelle**       |  H1   |   H1   |   H1    |   H1    |  H1   |  H1   |  H1  |  H1  |  H1   |  H1   |
| **Farbe**        | braun | braun  | schwarz | schwarz | grau  | grau  | blau | blau | gn-ge | gn-ge |
| **Querschnitt (mm²)** | 16 | 16   |   16    |   16    |  16   |  16   |  16  |  16  |  16   |  16   |
| **Kabeltyp**     | H07V-U | NYM-J | H07V-U | NYM-J | H07V-U | NYM-J | H07V-U | NYM-J | H07V-U | NYM-J |
| Einspeisung.L1   |  L1   |        |         |         |       |       |      |      |       |       |
| Einspeisung.L2   |       |        |   L2    |         |       |       |      |      |       |       |
| Einspeisung.L3   |       |        |         |         |  L3   |       |      |      |       |       |
| Einspeisung.N    |       |        |         |         |       |       |  N   |      |       |       |
| Einspeisung.PE   |       |        |         |         |       |       |      |      |  PE   |       |
| HLAK_L1.i1       |  L1   |        |         |         |       |       |      |      |       |       |
| HLAK_L1.o1       |       |   L1   |         |         |       |       |      |      |       |       |
| HLAK_L2.i1       |       |        |   L2    |         |       |       |      |      |       |       |
| HLAK_L2.o1       |       |        |         |   L2    |       |       |      |      |       |       |
| HLAK_L3.i1       |       |        |         |         |  L3   |       |      |      |       |       |
| HLAK_L3.o1       |       |        |         |         |       |  L3   |      |      |       |       |
| HLAK_N.i1        |       |        |         |         |       |       |  N   |      |       |       |
| HLAK_N.o1        |       |        |         |         |       |       |      |  N   |       |       |
| HLAK_PE.io1      |       |        |         |         |       |       |      |      |  PE   |       |
| HLAK_PE.io2      |       |        |         |         |       |       |      |      |       |  PE   |
