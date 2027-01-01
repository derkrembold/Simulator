# Bauteile – testcase_14

Hauptverteilung (Zählerschrank nach VDE-AR-N 4100, sim-q8h), Schritt 2b (sim-q8h.3):
nur die fünf Hauptleitungsabzweigklemmen (HLAK) im AAR. Die Einspeisung liegt
vorübergehend direkt am Eingang der HLAK (ab sim-q8h.7 am SLS im NAR). Der Abgang
ist die Hauptleitung zur UV; dort werden Spannung, Zi und Zs gemessen. Siehe
`docs/KONZEPT.md`, Abschnitt "Hauptverteilung".

## Anlage (Kopfdaten)

| Feld | Wert | Einheit |
|---|---|---|
| Name | HV mit HLAK | – |
| Beschreibung | Zählerschrank mit den fünf HLAK im AAR, Einspeisung am HLAK-Eingang (sim-q8h.3) | – |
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
| HLAK_L1  | –      | –                  | –           | 63        | 16               | 1    |
| HLAK_L2  | –      | –                  | –           | 63        | 16               | 1    |
| HLAK_L3  | –      | –                  | –           | 63        | 16               | 1    |
| HLAK_N   | –      | –                  | –           | 63        | 16               | 1    |
| HLAK_PE  | –      | –                  | –           | 63        | 16               | –    |
