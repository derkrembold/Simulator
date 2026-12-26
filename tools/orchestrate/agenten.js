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
function starteProzess({ befehl, args, cwd, env, zeitgrenzeMs, logDatei, live = false, eingabe = null }) {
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

function summeTokens(usage) {
  if (!usage || typeof usage !== 'object') return 0;
  const felder = ['input_tokens', 'cache_creation_input_tokens', 'cache_read_input_tokens', 'output_tokens',
    'inputTokens', 'outputTokens', 'totalTokens', 'total_tokens'];
  if (usage.total_tokens !== undefined) return usage.total_tokens;
  if (usage.totalTokens !== undefined) return usage.totalTokens;
  return felder.reduce((s, f) => s + (Number(usage[f]) || 0), 0);
}

// Wertet die Ausgabe eines Agenten aus: Sitzungs-ID, Tokens, Restkontingent
// in Prozent (frei), Nutzung außerhalb des Abos und die letzte Nachricht.
function werteAus(cli, stdout) {
  const objekte = jsonZeilen(stdout);
  const ergebnis = { sitzung: null, tokens: 0, kontingent: null, ausserhalbAbo: false, fehlgeschlagen: false, letzteNachricht: '' };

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
        ergebnis.tokens = summeTokens(o.usage);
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
      if (usage) ergebnis.tokens = Math.max(ergebnis.tokens, summeTokens(usage));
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
    if (r.usage) ergebnis.tokens = summeTokens(r.usage);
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

module.exports = { CODEX_ABO, NUR_LESEN, pruefeLeseRollen, umgebungOhneApiKeys, starteProzess, baueAufruf, werteAus, codexKontingent, jsonZeilen };
