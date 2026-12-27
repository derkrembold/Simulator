#!/usr/bin/env node
// Orchestrate-Skript: führt ein Ticket mit den Agenten-CLIs durch Umsetzung,
// Review und Bewertung (siehe tools/orchestrate/kern.js) und hält an den festen
// Stopps für den Menschen an. Nur der Mensch startet es, nie ein Agent.
//
// Aufruf: node tools/orchestrate.js <ticket> --umsetzer <agent>
//           [--trotz-rolle "<Grund>"] [--ein-schritt] [--ausfuehrlich] [--neu]
//           [--config <datei>]
// Umgebung: ORCHESTRATE_MENSCH = Kennung, unter der Antworten des Menschen ins
//           Ticket geschrieben werden.

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const { erstelleBeads } = require('./orchestrate/beads.js');
const { umgebungOhneApiKeys, starteProzess, baueAufruf, werteAus, pruefeLeseRollen, testBeobachter } = require('./orchestrate/agenten.js');
const { aboFehler, erstelleKontingent } = require('./orchestrate/kontingent.js');
const { lauf } = require('./orchestrate/kern.js');
const { fuehreBefehleAus, arbeitsstandText } = require('./orchestrate/befehle.js');
const { richteWaechterEin, stand, pruefeVerstoss } = require('./orchestrate/waechter.js');
const { frageDialog, rueckfrageBlock, terminalSitzung, tokenText } = require('./orchestrate/anzeige.js');

const SPERRE = 'ORCHESTRATE_LAUF';

function leseArgumente(argv) {
  const a = { ticket: null, umsetzer: null, trotzRolle: null, einSchritt: false, ausfuehrlich: false, neu: false, config: 'orchestrate.config.json' };
  for (let i = 0; i < argv.length; i++) {
    const x = argv[i];
    if (x === '--umsetzer') a.umsetzer = argv[++i];
    else if (x === '--trotz-rolle') a.trotzRolle = argv[++i];
    else if (x === '--ein-schritt') a.einSchritt = true;
    else if (x === '--ausfuehrlich') a.ausfuehrlich = true;
    else if (x === '--neu') a.neu = true;
    else if (x === '--config') a.config = argv[++i];
    else if (!x.startsWith('--') && !a.ticket) a.ticket = x;
    else throw new Error(`Unbekanntes Argument: ${x}`);
  }
  if (!a.ticket || !a.umsetzer) throw new Error('Aufruf: node tools/orchestrate.js <ticket> --umsetzer <agent> [--trotz-rolle "<Grund>"] [--ein-schritt] [--ausfuehrlich] [--neu]');
  return a;
}

function ladeKonfiguration(datei, env) {
  const cfg = JSON.parse(fs.readFileSync(datei, 'utf8'));
  cfg.logOrdner = cfg.logOrdner.replace(/^~/, os.homedir());
  cfg.menschKennung = env.ORCHESTRATE_MENSCH || null;
  return cfg;
}

function minutenText(ms) {
  const min = Math.round(ms / 60000);
  return min < 1 ? 'unter 1 min' : `${min} min`;
}

function uhrzeit() {
  return new Date().toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
}

function benachrichtige(text) {
  if (process.platform !== 'linux') return;
  spawnSync('notify-send', ['Orchestrate-Skript', text], { stdio: 'ignore' });
}

async function main() {
  if (process.env[SPERRE]) {
    console.error('Abbruch: Das Orchestrate-Skript wurde aus einem Agenten heraus gestartet. Nur der Mensch startet es.');
    process.exit(2);
  }
  const arg = leseArgumente(process.argv.slice(2));
  const cwd = process.cwd();
  const env = umgebungOhneApiKeys(process.env);
  const cfg = ladeKonfiguration(path.resolve(cwd, arg.config), process.env);
  if (!cfg.agenten[arg.umsetzer] || cfg.agenten[arg.umsetzer].rolle !== 'umsetzer') {
    throw new Error(`${arg.umsetzer} ist kein Umsetzer in ${arg.config}`);
  }

  const lauf_id = new Date().toISOString().replace(/[:.]/g, '-');
  const logOrdner = path.join(cfg.logOrdner, arg.ticket);
  const zustandOrdner = path.join(cfg.logOrdner, 'zustand');
  fs.mkdirSync(logOrdner, { recursive: true });
  fs.mkdirSync(zustandOrdner, { recursive: true });
  const zustandDatei = path.join(zustandOrdner, `${arg.ticket}.json`);
  console.log(`Orchestrate-Skript für ${arg.ticket}, Umsetzer ${arg.umsetzer}. Logs: ${logOrdner}`);

  // Ctrl+C: einmal = nach diesem Schritt anhalten, zweimal = sofort abbrechen.
  let stopp = false;
  let laufend = null;
  process.on('SIGINT', () => {
    if (!stopp) {
      stopp = true;
      console.log('\n  Ctrl+C: Ich halte nach diesem Schritt an. Nochmal Ctrl+C bricht sofort ab.');
    } else if (laufend) {
      console.log('\n  Ctrl+C: Schritt wird abgebrochen.');
      laufend.abbrechen();
    } else {
      process.exit(130);
    }
  });

  const waechterEnv = richteWaechterEin(path.join(cfg.logOrdner, 'waechter'), env);
  const agentEnv = (name) => ({ ...env, ...waechterEnv, [SPERRE]: '1', BEADS_ACTOR: name });

  // Abo-Prüfung unmittelbar vor jedem Aufruf (nach git pull), weil die CLIs
  // beim Start Einstellungen aus dem Projekt neu lesen.
  const pruefeAbo = (name, agent) => {
    const fehler = aboFehler(agent, agentEnv(name), cwd);
    if (fehler) throw new Error(`${name} ist nicht über das Abo angemeldet: ${fehler}`);
  };

  // Claude meldet sein Kontingent nur in einem Lauf. Der Mini-Aufruf läuft im
  // Projektordner, damit dieselben Einstellungen gelten wie für die Prüfung.
  async function claudeMiniAufruf() {
    const agent = Object.values(cfg.agenten).find((a) => a.cli === 'claude');
    pruefeAbo('claude', agent);
    const p = starteProzess({
      befehl: agent.befehl ?? 'claude',
      args: ['-p', 'Antworte nur mit: ok', '--model', 'haiku', '--output-format', 'stream-json', '--verbose', '--tools', ''],
      cwd, env: agentEnv('orchestrate'), zeitgrenzeMs: 120000
    });
    const e = werteAus('claude', (await p.ergebnis).stdout);
    if (e.ausserhalbAbo) throw new Error('Claude rechnet außerhalb des Abos ab (Mini-Aufruf zum Kontingent)');
    return e.kontingent;
  }
  const kontingent = erstelleKontingent({ zustandOrdner, env, claudeMiniAufruf });

  const terminal = (fn) => terminalSitzung(fn, { eingabe: process.stdin, ausgabe: process.stdout, istTerminal: process.stdin.isTTY });
  const darstellung = () => ({
    breite: Math.min(Math.max((process.stdout.columns || 80) - 1, 40), 100),
    farbe: Boolean(process.stdout.isTTY) && !process.env.NO_COLOR
  });

  let standVorher = null;
  const io = {
    beads: erstelleBeads({ cwd, env }),
    jetzt: () => new Date().toISOString(),
    stopGewuenscht: () => stopp,
    melde: (text) => console.log(text),
    ladeZustand: () => { try { return JSON.parse(fs.readFileSync(zustandDatei, 'utf8')); } catch { return {}; } },
    speichereZustand: (z) => fs.writeFileSync(zustandDatei, JSON.stringify(z, null, 2)),
    kontingent: (name) => kontingent.frage(cfg.agenten[name]),
    frage: async (text, info = {}) => {
      benachrichtige('Frage am Ticket, Antwort im Terminal');
      return terminal(({ lies }) => frageDialog({ ...info, text }, {
        lies, schreibe: (z) => console.log(z), mensch: cfg.menschKennung, ...darstellung()
      }));
    },
    bestaetige: async (text, details) => {
      console.log(rueckfrageBlock({ ticket: arg.ticket, text, details }, darstellung()));
      return /^j/i.test((await terminal(({ lies }) => lies(' [j/N] '))) ?? '');
    },
    // Arbeitsstand für die Reviewer, die weder git noch bd aufrufen.
    arbeitsstand: () => arbeitsstandText(cwd, env),
    // Vor jedem Schritt: Abo und Ausgangsstand. Lässt sich der Stand nicht
    // abfragen, startet kein Agent, denn ein Verstoß wäre danach nicht erkennbar.
    vorpruefung(name) {
      pruefeAbo(name, cfg.agenten[name]);
      standVorher = stand({ cwd, env, ticketStatus: () => io.beads.zeige(arg.ticket).status });
      return standVorher.fehler.length ? `Stand nicht prüfbar (${standVorher.fehler.join('; ')})` : null;
    },
    async fuehreAus(name, art, auftrag, sitzung) {
      const agent = cfg.agenten[name];
      const nachricht = path.join(logOrdner, `${lauf_id}-${art}-${name}.letzte.txt`);
      const nurLesen = art === 'review' || art === 'zusatzreview';
      const { befehl, args, eingabe } = baueAufruf(name, agent, { auftrag, sitzung, letzteNachrichtDatei: nachricht, nurLesen });
      const start = Date.now();
      console.log(`[${uhrzeit()}] ${name}: ${art} …`);
      // Den Testbefehl allgemein anzeigen, ohne ihn zu nennen (sim-9cc).
      const tests = testBeobachter({
        cli: agent.cli, test: cfg.test,
        melde: (was, ms) => console.log(`[${uhrzeit()}] ${name}: ${was === 'start' ? 'Tests laufen …' : `Tests fertig (${minutenText(ms)})`}`)
      });
      laufend = starteProzess({
        befehl, args, eingabe, cwd, env: agentEnv(name),
        zeitgrenzeMs: cfg.zeitgrenzeMinuten * 60000,
        logDatei: path.join(logOrdner, `${lauf_id}-${art}-${name}.log`),
        live: arg.ausfuehrlich,
        aufDaten: tests.daten
      });
      const takt = setInterval(() => {
        const t = tests.gerade();
        console.log(`[${uhrzeit()}] ${name}: ${art} läuft seit ${minutenText(Date.now() - start)}${t === null ? '' : ` – gerade: Tests laufen seit ${minutenText(t)}`}`);
      }, 5 * 60000);
      const roh = await laufend.ergebnis;
      clearInterval(takt);
      laufend = null;
      const e = { ...roh, ...werteAus(agent.cli, roh.stdout) };
      e.verstoss = pruefeVerstoss(standVorher, stand({ cwd, env, ticketStatus: () => io.beads.zeige(arg.ticket).status }));
      if (agent.cli === 'codex' && fs.existsSync(nachricht)) e.letzteNachricht = fs.readFileSync(nachricht, 'utf8');
      if (agent.cli === 'claude' && e.kontingent) kontingent.merkeClaude(e.kontingent);
      const minuten = Math.round((Date.now() - start) / 60000);
      console.log(`[${uhrzeit()}] ${roh.code === 0 ? '✓' : '✗'} ${name} ${art} (${minuten} min; Tokens: ${tokenText(e.tokens)})`);
      return e;
    }
  };

  const rollenFehler = pruefeLeseRollen(cfg);
  if (rollenFehler.length) throw new Error(`Konfiguration: ${rollenFehler.join('; ')}`);

  let ergebnis;
  try {
    console.log('Vorher:');
    fuehreBefehleAus(cfg.vorher, cwd, env);
    console.log('Abo-Prüfung:');
    for (const [name, agent] of Object.entries(cfg.agenten)) {
      pruefeAbo(name, agent);
      console.log(`  ${name}: Abo ✓`);
    }
    ergebnis = await lauf({ ticket: arg.ticket, umsetzer: arg.umsetzer, trotzRolle: arg.trotzRolle, einSchritt: arg.einSchritt, neu: arg.neu, cfg }, io);
  } finally {
    console.log('Nachher:');
    try { fuehreBefehleAus(cfg.nachher, cwd, env); } catch (err) { console.error(`  fehlgeschlagen: ${err.message.split('\n')[0]}`); }
  }

  console.log(`\n■ ${arg.ticket}: ${ergebnis.grund}`);
  // Tokens nur zur Einordnung, wichtiger ist das Kontingent. Eine Gesamtsumme
  // über die Teile gibt es bewusst nicht (Cache-Lesezugriffe würden sie aufblähen).
  const gesamt = { neu: 0, cache: 0, ausgabe: 0 };
  for (const [name, v] of Object.entries(ergebnis.verbrauch)) {
    console.log(`  ${name.padEnd(8)} ${v.schritte} Schritt(e)  Tokens: ${tokenText(v.tokens)}`);
    for (const teil of Object.keys(gesamt)) gesamt[teil] += v.tokens[teil];
  }
  console.log(`  Gesamt   Tokens: ${tokenText(gesamt)}`);
  fs.appendFileSync(path.join(cfg.logOrdner, 'verbrauch.jsonl'),
    JSON.stringify({ zeit: new Date().toISOString(), ticket: arg.ticket, grund: ergebnis.grund, verbrauch: ergebnis.verbrauch }) + '\n');
  benachrichtige(`${arg.ticket}: ${ergebnis.grund}`);
  process.exit(0);
}

main().catch((err) => {
  console.error(`Abbruch: ${err.message}`);
  process.exit(1);
});
