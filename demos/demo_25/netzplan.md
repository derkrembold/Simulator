# Netzplan – demo_25

Aus `anforderung.md` erzeugt (`tools/demo_erstellung.js`), nicht von Hand ändern.

Hauptverteilung (Zählerschrank, docs/KONZEPT.md Abschnitt "Hauptverteilung"), je Hutschiene des AAR eine Tabelle:
- **H1** = SLS im NAR, die fünf HLAK und die Reihenklemmen der Stromkreise (untere Hutschiene des AAR)
- **H2** = RCD1 (2-polig) + LS1 (obere Hutschiene des AAR)

An jeder HLAK-Seite hat jede Leitung ein eigenes Netz, in der Reihenfolge der Schrauben: oben e1 die
Zählerleitung, unten a3 die Hauptleitung zur UV, a4 der Abgang im AAR (L und N zum RCD, PE zur
ersten PE-Reihenklemme).

Jede Tabelle zeigt nur ihre eigenen (Home-)Pins. Ein Netz, das über eine Tabellengrenze hinweg
weiterläuft, taucht als Spalte in beiden Tabellen auf; die Zeile **Quelle** zeigt, aus welcher
Hutschiene dieses Netz stammt.

**Pin-Konvention:** `<Bauteil>.<i|o><Nr>` (`i` = Eingang, `o` = Ausgang). Bei PE-Bauteilen
`io1`/`io2`/`io3`: `io3` ist immer die Hutschiene, `io1`/`io2` tragen je genau eine Ader.

---

## Tabelle 1: H1

| Pin | N1 | N2 | N3 | N4 | N5 | N6 | N7 | N8 | N9 | N10 | N11 | N12 | N13 | N14 | N15 | N16 | N17 | N19 | N20 | N21 | N22 | N23 |
|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|
| **Quelle** | H1 | H1 | H1 | H1 | H1 | H1 | H1 | H1 | H1 | H1 | H1 | H1 | H1 | H1 | H1 | H1 | H2 | H2 | H1 | H1 | H1 | H1 |
| **Farbe** | braun | braun | schwarz | schwarz | grau | grau | blau | blau | gn-ge | gn-ge | blank | blank | blank | braun | blau | gn-ge | blau | braun | blank | braun | blau | gn-ge |
| **Querschnitt (mm²)** | 16 | 16 | 16 | 16 | 16 | 16 | 16 | 16 | 16 | 16 | – | – | – | 10 | 10 | 2.5 | 2.5 | 2.5 | 16 | 2.5 | 2.5 | 2.5 |
| **Kabeltyp** | H07V-U | NYM-J | H07V-U | NYM-J | H07V-U | NYM-J | H07V-U | NYM-J | H07V-U | NYM-J | – | – | – | H07V-U | H07V-U | H07V-U | H07V-U | H07V-U | – | NYM-J | NYM-J | NYM-J |
| SLS_L1.o1 | L1 |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |
| HLAK_L1.i1 | L1 |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |
| HLAK_L1.o1 |  | L1 |  |  |  |  |  |  |  |  |  |  |  | L1 |  |  |  |  |  |  |  |  |
| SLS_L2.o1 |  |  | L2 |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |
| HLAK_L2.i1 |  |  | L2 |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |
| HLAK_L2.o1 |  |  |  | L2 |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |
| SLS_L3.o1 |  |  |  |  | L3 |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |
| HLAK_L3.i1 |  |  |  |  | L3 |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |
| HLAK_L3.o1 |  |  |  |  |  | L3 |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |
| Einspeisung.N |  |  |  |  |  |  | N |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |
| HLAK_N.i1 |  |  |  |  |  |  | N |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |
| HLAK_N.o1 |  |  |  |  |  |  |  | N |  |  |  |  |  |  | N |  |  |  |  |  |  |  |
| Einspeisung.PE |  |  |  |  |  |  |  |  | PE |  |  |  |  |  |  |  |  |  |  |  |  |  |
| HLAK_PE.io1 |  |  |  |  |  |  |  |  | PE |  |  |  |  |  |  |  |  |  |  |  |  |  |
| HLAK_PE.io2 |  |  |  |  |  |  |  |  |  | PE |  |  |  |  |  | PE |  |  |  |  |  |  |
| Einspeisung.L1 |  |  |  |  |  |  |  |  |  |  | L1 |  |  |  |  |  |  |  |  |  |  |  |
| SLS_L1.i1 |  |  |  |  |  |  |  |  |  |  | L1 |  |  |  |  |  |  |  |  |  |  |  |
| Einspeisung.L2 |  |  |  |  |  |  |  |  |  |  |  | L2 |  |  |  |  |  |  |  |  |  |  |
| SLS_L2.i1 |  |  |  |  |  |  |  |  |  |  |  | L2 |  |  |  |  |  |  |  |  |  |  |
| Einspeisung.L3 |  |  |  |  |  |  |  |  |  |  |  |  | L3 |  |  |  |  |  |  |  |  |  |
| SLS_L3.i1 |  |  |  |  |  |  |  |  |  |  |  |  | L3 |  |  |  |  |  |  |  |  |  |
| Reihenklemme_L_SK1.i1 |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  | L1 |  |  |  |  |
| Reihenklemme_L_SK1.o1 |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  | L1 |  |  |
| Endstelle_SK1.i1 |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  | L1 |  |  |
| Reihenklemme_N_SK1.i1 |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  | N |  |  |  |  |  |
| Reihenklemme_N_SK1.o1 |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  | N |  |
| Endstelle_SK1.i2 |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  | N |  |
| Reihenklemme_PE_SK1.io1 |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  | PE |  |  |  |  |  |  |
| Reihenklemme_PE_SK1.io2 |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  | PE |
| Endstelle_SK1.i3 |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  | PE |
| Reihenklemme_PE_SK1.io3 |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  | PE |  |  |  |
| H1 |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  | PE |  |  |  |

---

## Tabelle 2: H2

| Pin | N14 | N15 | N17 | N18 | N19 |
|:---:|:---:|:---:|:---:|:---:|:---:|
| **Quelle** | H1 | H1 | H2 | H2 | H2 |
| **Farbe** | braun | blau | blau | braun | braun |
| **Querschnitt (mm²)** | 10 | 10 | 2.5 | 2.5 | 2.5 |
| **Kabeltyp** | H07V-U | H07V-U | H07V-U | H07V-U | H07V-U |
| RCD1.i1 | L1 |  |  |  |  |
| RCD1.i2 |  | N |  |  |  |
| RCD1.o2 |  |  | N |  |  |
| RCD1.o1 |  |  |  | L1 |  |
| LS1.i1 |  |  |  | L1 |  |
| LS1.o1 |  |  |  |  | L1 |

---

