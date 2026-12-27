// Aufruf der Agenten-CLIs (claude, codex, agy) und Auswertung ihrer Ausgabe.
// Jeder Agent läuft als eigener Prozess in einer eigenen Prozessgruppe, damit
// ein Ctrl+C im Terminal nur das Orchestrate-Skript erreicht und nicht mitten in
// einen laufenden Schritt fährt.

const { spawn } = require('child_process');
const fs = require('fs');

// Vorgaben beim Aufruf von Codex: Sie gelten vor jeder config.toml (Nutzer
// oder Projekt) und erzwingen OpenAI mit ChatGPT-Anmeldung, also das Abo.
const CODEX_ABO = ['-c', 'model_provider="openai"', '-c', 'forced_login_method="chatgpt"'];

// Variablen, über die die CLIs statt des Abos per API abrechnen würden.
const API_KEY_MUSTER = /^(ANTHROPIC_|OPENAI_|CODEX_|GEMINI_|GOOGLE_API_KEY$|GOOGLE_GENAI_)/;

function umgebungOhneApiKeys(env, zusatz = {}) {
  const sauber = {};
  for (const [k, v] of Object.entries(env)) {
    if (!API_KEY_MUSTER.test(k)) sauber[k] = v;
  }
  return { ...sauber, ...zusatz };
}

// Startet einen Prozess und liefert ein Objekt mit `ergebnis` (Promise) und
// `abbrechen()`. Die Ausgabe geht vollständig in `logDatei`. `eingabe` geht
// über stdin an den Prozess: Ein einzelnes Argument darf unter Linux höchstens
// 128 KiB groß sein, ein Auftrag mit Diff kann größer werden.
function starteProzess({ befehl, args, cwd, env, zeitgrenzeMs, logDatei, live = false, eingabe = null, aufDaten = null }) {
  const kind = spawn(befehl, args, { cwd, env, detached: true, stdio: [eingabe === null ? 'ignore' : 'pipe', 'pipe', 'pipe'] });
  if (eingabe !== null) {
    kind.stdin.on('error', () => { /* Prozess hat stdin vorzeitig geschlossen */ });
    kind.stdin.end(eingabe);
  }
  const log = logDatei ? fs.createWriteStream(logDatei, { flags: 'a' }) : null;
  let stdout = '';
  let zeitUeberschritten = false;
  let abgebrochen = false;

  kind.stdout.on('data', (d) => {
    stdout += d;
    if (aufDaten) aufDaten(String(d));
    if (log) log.write(d);
    if (live) process.stdout.write(d);
  });
  kind.stderr.on('data', (d) => {
    if (log) log.write(d);
    if (live) process.stderr.write(d);
  });

  const toeteGruppe = () => {
    try { process.kill(-kind.pid, 'SIGTERM'); } catch { /* Prozess schon beendet */ }
  };
  const timer = zeitgrenzeMs ? setTimeout(() => { zeitUeberschritten = true; toeteGruppe(); }, zeitgrenzeMs) : null;

  const ergebnis = new Promise((resolve) => {
    kind.on('error', (err) => {
      if (timer) clearTimeout(timer);
      if (log) log.end();
      resolve({ code: -1, stdout, fehler: err.message, zeitUeberschritten, abgebrochen });
    });
    kind.on('close', (code) => {
      if (timer) clearTimeout(timer);
      if (log) log.end();
      resolve({ code, stdout, zeitUeberschritten, abgebrochen });
    });
  });

  return {
    ergebnis,
    abbrechen() { abgebrochen = true; toeteGruppe(); }
  };
}

// Befehlsaufrufe aus einer Zeile der JSON-Ausgabe einer CLI, live gelesen:
// Start (mit Befehlstext) und Ende, verbunden über eine id.
//   claude: tool_use des Werkzeugs Bash mit input.command, Ende als
//           tool_result (tool_use_id)
//   codex:  item.started / item.completed mit item.type command_execution
//   agy:    step_update des Werkzeugs run_command, state ACTIVE bzw. DONE;
//           der Befehl steht in tool_info.parameters.CommandLine
// Andere Werkzeuge (z.B. Datei schreiben) zählen nicht, auch wenn ihr Inhalt
// wie ein Befehl aussieht.
function befehlsEreignisse(cli, zeile) {
  let o;
  try { o = JSON.parse(zeile); } catch { return []; }
  const aus = [];
  if (cli === 'claude') {
    const inhalt = Array.isArray(o?.message?.content) ? o.message.content : [];
    for (const c of inhalt) {
      if (c?.type === 'tool_use' && c.name === 'Bash' && typeof c.input?.command === 'string') aus.push({ art: 'start', id: c.id, befehl: c.input.command });
      if (c?.type === 'tool_result' && c.tool_use_id) aus.push({ art: 'ende', id: c.tool_use_id });
    }
  } else if (cli === 'codex') {
    const it = o?.item;
    if (it?.type === 'command_execution') {
      if (o.type === 'item.started') aus.push({ art: 'start', id: it.id, befehl: String(it.command ?? '') });
      if (o.type === 'item.completed') aus.push({ art: 'ende', id: it.id });
    }
  } else if (cli === 'agy') {
    const s = o?.step_update;
    if (s?.step_type === 'tool' && (s.tool_name ?? s.tool_info?.name) === 'run_command') {
      const id = `${s.conversation_id ?? ''}:${s.step_index}`;
      const befehl = String(s.tool_info?.parameters?.CommandLine ?? '');
      if (s.state === 'ACTIVE') aus.push({ art: 'start', id, befehl });
      if (s.state === 'DONE') aus.push({ art: 'ende', id });
    }
  }
  return aus;
}

// Ist der Befehl der Testbefehl des Projekts (cfg.test, z.B. ["npm","test"])?
// Er muss an der Stelle eines Befehls stehen: am Anfang, nach ; && || | ( oder
// einem Zeilenumbruch, nach do/then/else, auch mit Variablen davor
// ("CI=1 npm test") und in einer Shell-Hülle ("bash -lc 'npm test'"). Als
// Argument ("echo npm test"), in Anführungszeichen, in einem Kommentar oder
// im Inhalt eines Heredocs zählt er nicht: Ein Ticketkommentar mit
// "npm test grün" ist kein Testlauf.
function istTestBefehl(befehl, test) {
  if (!Array.isArray(test) || !test.length) return false;
  let b = String(befehl ?? '').trim();
  const huelle = b.match(/^\S*\b(?:ba|z)?sh\s+-l?c\s+(['"])([\s\S]*)\1$/);
  if (huelle) b = huelle[2];
  // Heredoc-Inhalt bis zur Endmarke entfernen, die Zeile mit << bleibt.
  const zeilen = [];
  let endmarke = null;
  for (const z of b.split('\n')) {
    if (endmarke) { if (z.trim() === endmarke) endmarke = null; continue; }
    const m = z.match(/<<-?\s*(['"]?)([\w.-]+)\1/);
    if (m) endmarke = m[2];
    zeilen.push(z);
  }
  b = zeilen.join('\n')
    .replace(/"(?:\\.|[^"\\])*"|'[^']*'/g, ' ')
    .replace(/(^|\s)#.*$/gm, '$1');
  const kern = test.map((t) => String(t).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('\\s+');
  const amAnfang = new RegExp(`^(?:\\w+=\\S*\\s+)*${kern}(?:$|[\\s<>])`);
  return b.split(/;|&&|\|\||\||\n|\(|\)/)
    .map((teil) => teil.trim().replace(/^(?:do|then|else|time)\s+/, ''))
    .some((teil) => amAnfang.test(teil));
}

// Verfolgt live, ob ein Agent gerade den Testbefehl laufen lässt. melde(art,
// ms) bekommt 'start' beim ersten laufenden Test und 'ende' mit der Dauer,
// wenn keiner mehr läuft. daten(chunk) nimmt die Ausgabe in beliebigen
// Stücken; gerade() liefert die Laufzeit in ms oder null.
function testBeobachter({ cli, test, melde, jetzt = Date.now }) {
  const laufend = new Map();
  let rest = '';
  let seit = null;
  const zeile = (z) => {
    for (const e of befehlsEreignisse(cli, z)) {
      if (e.art === 'start' && !laufend.has(e.id) && istTestBefehl(e.befehl, test)) {
        laufend.set(e.id, jetzt());
        if (laufend.size === 1) { seit = jetzt(); melde('start', 0); }
      } else if (e.art === 'ende' && laufend.has(e.id)) {
        laufend.delete(e.id);
        if (!laufend.size) { const ms = jetzt() - seit; seit = null; melde('ende', ms); }
      }
    }
  };
  return {
    daten(chunk) {
      const teile = (rest + chunk).split('\n');
      rest = teile.pop();
      for (const z of teile) if (z.trim()) zeile(z);
    },
    gerade: () => (seit === null ? null : jetzt() - seit)
  };
}

// CLIs, deren Adapter Nur-Lesen erzwingen kann. Nur sie dürfen Reviewer oder
// Zusatz-Reviewer sein. Shell-Befehle gibt es im Lese-Modus nicht: agy führt
// trotz Freigabe nur bestimmter Befehle auch Umleitungen ('> datei') aus.
//   claude: Modus plan, nur die Werkzeuge Read, Glob, Grep
//   codex:  --sandbox read-only
//   agy:    Modus plan ohne Befehlsfreigaben (eingebaute Lese-Werkzeuge)
const NUR_LESEN = new Set(['claude', 'codex', 'agy']);

// Prüft, ob alle Lese-Rollen der Konfiguration mit einer solchen CLI besetzt
// sind. Liefert die Fehlermeldungen (leer = in Ordnung).
function pruefeLeseRollen(cfg) {
  const rollen = [
    ['Reviewer', cfg.reviewer],
    ...Object.values(cfg.zusatzReviewBeiTrotzRolle ?? {}).map((n) => ['Zusatz-Reviewer', n]),
    ...Object.values(cfg.zusatzReviewLabels ?? {}).map((z) => ['Zusatz-Reviewer', z.reviewer])
  ];
  const fehler = [];
  for (const [rolle, name] of rollen) {
    const cli = cfg.agenten[name]?.cli;
    if (!cli) fehler.push(`${rolle} ${name} ist kein bekannter Agent`);
    else if (!NUR_LESEN.has(cli)) fehler.push(`${rolle} ${name}: CLI ${cli} kann Nur-Lesen nicht erzwingen`);
  }
  return [...new Set(fehler)];
}

const AGY_LESE_HINWEIS = 'Hinweis zur Umgebung: Shell-Befehle sind hier gesperrt, ein einziger Versuch bricht deinen Lauf ab. Lies und durchsuche Dateien nur mit deinen eingebauten Werkzeugen (view_file, grep_search, find_by_name, list_dir) und nur, soweit du es für die Bewertung brauchst.';

// Baut die Kommandozeile je Agent. `sitzung` setzt eine frühere Sitzung fort
// (nur Umsetzer). Codex läuft immer neu und nur lesend; `nurLesen` schaltet
// Claude und agy für ein Zusatz-Review ebenfalls auf Lesen (Modus plan).
// Commit, Push und Schließen sperren zusätzlich die Wächter aus waechter.js.
function baueAufruf(name, agent, { auftrag, sitzung, letzteNachrichtDatei, nurLesen = false }) {
  const modell = agent.modell ? ['--model', agent.modell] : [];
  if (agent.cli === 'claude') {
    return {
      befehl: agent.befehl ?? 'claude',
      eingabe: auftrag,
      args: [
        '-p',
        '--output-format', 'stream-json', '--verbose',
        '--permission-mode', nurLesen ? 'plan' : 'acceptEdits',
        ...(nurLesen ? ['--tools', 'Read,Glob,Grep'] : ['--allowedTools', ...(agent.erlaubt ?? [])]),
        '--disallowedTools', ...(agent.gesperrt ?? []),
        ...modell,
        ...(sitzung ? ['--resume', sitzung] : [])
      ]
    };
  }
  if (agent.cli === 'codex') {
    return {
      befehl: agent.befehl ?? 'codex',
      eingabe: auftrag,
      args: [
        'exec', ...CODEX_ABO, '--json', '--sandbox', 'read-only',
        ...(agent.modell ? ['-m', agent.modell] : []),
        ...(letzteNachrichtDatei ? ['-o', letzteNachrichtDatei] : []),
        '-'
      ]
    };
  }
  if (agent.cli === 'agy') {
    // agy bricht im Lese-Modus beim ersten Shell-Befehl den ganzen Lauf ab.
    const text = nurLesen ? `${AGY_LESE_HINWEIS}\n${auftrag}` : auftrag;
    return {
      befehl: agent.befehl ?? 'agy',
      eingabe: `${JSON.stringify({ event: 'user', message: { role: 'user', content: text } })}\n`,
      args: [
        '--input-format', 'stream-json',
        '--output-format', 'stream-json',
        '--print', '',
        // auto: ohne Terminal kann niemand Rückfragen beantworten. Verbote
        // erzwingen die Wächter, nicht agy.
        '--mode', nurLesen ? 'plan' : 'auto',
        ...modell,
        ...(sitzung ? ['--conversation', sitzung] : [])
      ]
    };
  }
  throw new Error(`Unbekannte CLI für ${name}: ${agent.cli}`);
}

function jsonZeilen(text) {
  const objekte = [];
  for (const zeile of text.split('\n')) {
    const t = zeile.trim();
    if (!t.startsWith('{') && !t.startsWith('[')) continue;
    try { objekte.push(JSON.parse(t)); } catch { /* keine JSON-Zeile */ }
  }
  if (objekte.length === 0) {
    try { objekte.push(JSON.parse(text)); } catch { /* keine JSON-Ausgabe */ }
  }
  return objekte;
}

// Sucht in einem beliebig verschachtelten Objekt den ersten Wert unter einem
// der Schlüssel (für CLIs, deren JSON-Format nicht fest dokumentiert ist).
function suche(obj, schluessel) {
  if (!obj || typeof obj !== 'object') return undefined;
  for (const k of schluessel) if (obj[k] !== undefined) return obj[k];
  for (const v of Object.values(obj)) {
    const t = suche(v, schluessel);
    if (t !== undefined) return t;
  }
  return undefined;
}

// Tokens getrennt nach neu verarbeitet, aus dem Cache gelesen und Ausgabe.
// Eine Summe wäre irreführend: Cache-Lesezugriffe machen bei langen Sitzungen
// den Großteil aus und belasten das Kontingent kaum. Die CLIs zählen
// unterschiedlich (Felder aus echten Logs, 2026-12-26):
// - claude: input_tokens + cache_creation_input_tokens neu, cache_read_input_tokens aus dem Cache.
// - codex: input_tokens enthält cached_input_tokens, neu ist die Differenz.
// - agy: input_tokens ohne Cache (total_tokens = input + output), cache_read_tokens aus dem Cache.
// Felder auch in camelCase (z.B. inputTokens). Gibt es nur eine Summe
// (total_tokens/totalTokens), steht sie unaufgeteilt unter neu, damit der
// Verbrauch nicht als 0 erscheint.
function tokenTeile(cli, usage) {
  if (!usage || typeof usage !== 'object') return { neu: 0, cache: 0, ausgabe: 0 };
  const n = (f) => Number(usage[f] ?? usage[f.replace(/_([a-z])/g, (_, b) => b.toUpperCase())]) || 0;
  let t;
  if (cli === 'claude') t = { neu: n('input_tokens') + n('cache_creation_input_tokens'), cache: n('cache_read_input_tokens'), ausgabe: n('output_tokens') };
  else if (cli === 'codex') t = { neu: Math.max(n('input_tokens') - n('cached_input_tokens'), 0), cache: n('cached_input_tokens'), ausgabe: n('output_tokens') };
  else t = { neu: n('input_tokens'), cache: n('cache_read_tokens'), ausgabe: n('output_tokens') };
  if (!t.neu && !t.cache && !t.ausgabe) t.neu = n('total_tokens');
  return t;
}

const keineTokens = () => ({ neu: 0, cache: 0, ausgabe: 0 });
const tokenSumme = (t) => (t?.neu ?? 0) + (t?.cache ?? 0) + (t?.ausgabe ?? 0);

// Wertet die Ausgabe eines Agenten aus: Sitzungs-ID, Tokens, Restkontingent
// in Prozent (frei), Nutzung außerhalb des Abos und die letzte Nachricht.
function werteAus(cli, stdout) {
  const objekte = jsonZeilen(stdout);
  const ergebnis = { sitzung: null, tokens: keineTokens(), kontingent: null, ausserhalbAbo: false, fehlgeschlagen: false, letzteNachricht: '' };

  if (cli === 'claude') {
    for (const o of objekte) {
      if (o.type === 'system' && o.subtype === 'init') {
        ergebnis.sitzung = o.session_id;
        // 'none' heißt: Anmeldung über das Abo, nicht über einen API-Key.
        if (o.apiKeySource && o.apiKeySource !== 'none') ergebnis.ausserhalbAbo = true;
      }
      if (o.type === 'rate_limit_event' && o.rate_limit_info) {
        const info = o.rate_limit_info;
        const fenster = info.unifiedWindows ?? {};
        ergebnis.kontingent = {
          fuenfStundenFrei: fenster.five_hour ? Math.round((1 - fenster.five_hour.utilization) * 100) : null,
          wocheFrei: fenster.seven_day ? Math.round((1 - fenster.seven_day.utilization) * 100) : null
        };
        if (info.isUsingOverage) ergebnis.ausserhalbAbo = true;
      }
      if (o.type === 'result') {
        ergebnis.tokens = tokenTeile('claude', o.usage);
        ergebnis.letzteNachricht = o.result ?? '';
        if (o.session_id) ergebnis.sitzung = o.session_id;
      }
    }
    return ergebnis;
  }

  if (cli === 'codex') {
    for (const o of objekte) {
      if (o.type === 'thread.started' && o.thread_id) ergebnis.sitzung = o.thread_id;
      const usage = o.type === 'turn.completed' ? o.usage : suche(o, ['total_token_usage']);
      // total_token_usage zählt auf; der größte Stand ist der letzte.
      if (usage) {
        const t = tokenTeile('codex', usage);
        if (tokenSumme(t) >= tokenSumme(ergebnis.tokens)) ergebnis.tokens = t;
      }
      const limits = suche(o, ['rate_limits']);
      if (limits) ergebnis.kontingent = codexKontingent(limits);
    }
    return ergebnis;
  }

  // agy mit --output-format stream-json: Zeilen mit "event"; die letzte
  // ("result") trägt Sitzung, Status, Antwort, Verbrauch und abgelehnte Aktionen.
  for (const o of objekte) {
    if (o.conversation_id) ergebnis.sitzung = o.conversation_id;
    const r = o.event === 'result' ? o.result : null;
    if (!r) continue;
    if (r.conversation_id) ergebnis.sitzung = r.conversation_id;
    if (r.usage) ergebnis.tokens = tokenTeile('agy', r.usage);
    if (typeof r.response === 'string') ergebnis.letzteNachricht = r.response;
    const abgelehnt = (r.denied_actions ?? []).map((a) => a.display_name || a.action);
    // Fehler oder abgelehnte Aktion: Der Lauf wurde abgebrochen, eine
    // vorhandene Antwort ist dann nur ein Zwischenstand.
    if (r.status === 'ERROR' || abgelehnt.length) {
      ergebnis.fehlgeschlagen = true;
      ergebnis.hinweis = [r.error, abgelehnt.length ? `abgelehnt: ${abgelehnt.join(', ')}` : ''].filter(Boolean).join('; ') || `Status ${r.status}`;
    }
  }
  return ergebnis;
}

// rate_limits aus Codex (exec-Ereignis: used_percent; app-server: usedPercent).
function codexKontingent(limits) {
  const frei = (fenster) => {
    if (!fenster) return null;
    const benutzt = fenster.used_percent ?? fenster.usedPercent;
    return benutzt === undefined ? null : Math.round(100 - benutzt);
  };
  return { fuenfStundenFrei: frei(limits.primary), wocheFrei: frei(limits.secondary) };
}

module.exports = { CODEX_ABO, NUR_LESEN, pruefeLeseRollen, umgebungOhneApiKeys, starteProzess, baueAufruf, werteAus, codexKontingent, jsonZeilen, befehlsEreignisse, istTestBefehl, testBeobachter };
