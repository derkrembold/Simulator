# Bauteile – testcase_14

Hauptverteilung (Zählerschrank nach VDE-AR-N 4100, sim-q8h), Schritt 2b (sim-q8h.3)
und 3b (sim-q8h.7): die fünf Hauptleitungsabzweigklemmen (HLAK) im AAR und der SLS im
NAR als Trennstelle. Die Einspeisung liegt an den Sammelschienen vor dem SLS, jeder
Pol des SLS ist ein eigenes Bauteil (einzeln schaltbar). Der Abgang
ist die Hauptleitung zur UV; dort werden Spannung, Zi und Zs gemessen. Siehe
`docs/KONZEPT.md`, Abschnitt "Hauptverteilung".

## Anlage (Kopfdaten)

| Feld | Wert | Einheit |
|---|---|---|
| Name | HV mit HLAK | – |
| Beschreibung | Zählerschrank mit SLS (E 35 A) im NAR und den fünf HLAK im AAR (sim-q8h.3, sim-q8h.7) | – |
| Anlagenbezeichnung | HV T14 | – |
| Art | hv | – |
| Zählerbefestigung | BKE | – |
| Netzform | TN-S | – |
| Spannung Einspeisung | 400 | V |
| Spannung Stromkreise | 230 | V |
| Vorimpedanz | 0,25 | Ω |

## Bauteile

| Bauteil  | Gruppe | Typ/Charakteristik | Fehlerstrom | Nennstrom | Max. Querschnitt | Pole |
| -------- | ------ | ------------------ | ----------- | --------- | ---------------- | ---- |
| **Einheit** |     |                    | mA          | A         | mm²              |      |
| SLS_L1   | –      | E                  | –           | 35        | –                | 1    |
| SLS_L2   | –      | E                  | –           | 35        | –                | 1    |
| SLS_L3   | –      | E                  | –           | 35        | –                | 1    |
| HLAK_L1  | –      | –                  | –           | 63        | 16               | 1    |
| HLAK_L2  | –      | –                  | –           | 63        | 16               | 1    |
| HLAK_L3  | –      | –                  | –           | 63        | 16               | 1    |
| HLAK_N   | –      | –                  | –           | 63        | 16               | 1    |
| HLAK_PE  | –      | –                  | –           | 63        | 16               | –    |
