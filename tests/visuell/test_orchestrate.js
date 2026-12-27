// Tests für das Orchestrate-Skript (tools/orchestrate.js, tools/orchestrate/). Statt der
// echten CLIs (claude, codex, agy) und statt bd laufen Attrappen, damit der
// Test keine Tokens verbraucht und keine Tickets ändert.
// Aufruf: node tests/visuell/test_orchestrate.js

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const { richteWaechterEin, stand, pruefeVerstoss } = require('../../tools/orchestrate/waechter.js');
const { claudeEinstellungsFehler } = require('../../tools/orchestrate/kontingent.js');
const { anzahlReviews, empfehlungDes } = require('../../tools/orchestrate/kern.js');
const { lauf } = require('../../tools/orchestrate/kern.js');
const { umgebungOhneApiKeys, baueAufruf, werteAus, CODEX_ABO, pruefeLeseRollen, starteProzess, befehlsEreignisse, istTestBefehl, testBeobachter } = require('../../tools/orchestrate/agenten.js');
const { parseAgyUsage } = require('../../tools/orchestrate/kontingent.js');
const { fuehreBefehleAus, arbeitsstandText } = require('../../tools/orchestrate/befehle.js');
const { umbrechen, vorschlaege, okAntwort, frageBlock, rueckfrageBlock, frageDialog, terminalSitzung, tokenText } = require('../../tools/orchestrate/anzeige.js');
const { PassThrough } = require('stream');

const PROJEKT_ROOT = path.resolve(__dirname, '..', '..');
let alleBestanden = true;

// Umgebung ohne die Wächter eines Orchestrate-Laufs: ohne ORCHESTRATE_LAUF,
// ohne GIT_CONFIG_* (core.hooksPath auf die Wächter-Hooks) und ohne
// Wächter-Ordner im PATH (erkannt an der Kennzeile im git-Wächter).
function umgebungOhneWaechter(env) {
  const istWaechterOrdner = (ordner) => {
    try { return fs.readFileSync(path.join(ordner, 'git'), 'utf8').includes('# Wächter des Orchestrate-Skripts'); } catch { return false; }
  };
  const sauber = {};
  for (const [k, v] of Object.entries(env)) {
    if (k === 'ORCHESTRATE_LAUF' || k === 'GIT_CONFIG_COUNT' || /^GIT_CONFIG_(KEY|VALUE)_\d+$/.test(k)) continue;
    sauber[k] = v;
  }
  if (sauber.PATH) sauber.PATH = sauber.PATH.split(path.delimiter).filter((o) => !istWaechterOrdner(o)).join(path.delimiter);
  return sauber;
}

// Führt ein Agent die Suite im Orchestrate-Lauf aus, erbt sie dessen Wächter.
// Die Prüfungen legen aber eigene Wegwerf-Repos und eigene Wächter an und
// committen darin. Deshalb läuft die ganze Suite in bereinigter Umgebung.
const SAUBER = umgebungOhneWaechter(process.env);
for (const k of Object.keys(process.env)) if (!(k in SAUBER)) delete process.env[k];
Object.assign(process.env, SAUBER);

// Hängt eine Prüfung (Promise ohne Timer), leert sich die Event-Schleife und
// Node endet still mit 0. Deshalb hat jede Prüfung eine Zeitgrenze für das
// Warten auf ihr Promise (synchrones Blockieren unterbricht sie nicht), und beim
// Beenden ohne Durchlauf bis zum Ende wird der Lauf rot (sim-egh).
const ZEITGRENZE_MS = 120000;
let zuletztBegonnen = null;
let durchgelaufen = false;
process.on('exit', (code) => {
  if (durchgelaufen || code !== 0) return;
  console.log(`ABBRUCH: Lauf endete vorzeitig, zuletzt begonnen: ${zuletztBegonnen ?? '(keine Prüfung)'}`);
  process.exitCode = 1;
});

async function pruefe(name, fn) {
  zuletztBegonnen = name;
  let uhr;
  const grenze = new Promise((_, nein) => {
    uhr = setTimeout(() => nein(new Error(`hängt, nach ${ZEITGRENZE_MS / 1000} s nicht mehr gewartet`)), ZEITGRENZE_MS);
  });
  try {
    await Promise.race([fn(), grenze]);
    console.log(`${name}: PASS`);
  } catch (err) {
    console.log(`${name}: FAIL – ${err.message}`);
    alleBestanden = false;
  } finally {
    clearTimeout(uhr);
  }
}

function erwarte(bedingung, meldung) {
  if (!bedingung) throw new Error(meldung);
}

const CFG = {
  regelDatei: 'AGENTS.md',
  reviewer: 'codex',
  agenten: {
    claude: { cli: 'claude', rolle: 'umsetzer' },
    gemini: { cli: 'agy', rolle: 'umsetzer' },
    codex: { cli: 'codex', rolle: 'reviewer' }
  },
  labels: { review: 'review', frage: 'frage', falscherAgent: 'falscher-agent' },
  zusatzReviewBeiTrotzRolle: { claude: 'gemini' },
  zusatzReviewLabels: { bedienbarkeit: { reviewer: 'gemini', wann: 'die Änderung die Bedienung betrifft' } },
  reviewsBisRueckfrage: 3,
  maxSchritte: 10,
  kontingentSchwelleProzent: 10,
  skriptKennung: 'orchestrate',
  menschKennung: 'mensch'
};

// Attrappe für Beads und Agenten. `verhalten[agent]` bekommt (art, auftrag,
// ticket) und verändert das Ticket so, wie es der echte Agent täte.
function attrappe(verhalten, extra = {}) {
  let uhr = 0;
  const ticket = { id: 'sim-x', status: 'open', labels: new Set(), kommentare: [] };
  const protokoll = [];
  const jetzt = () => new Date(Date.UTC(2026, 0, 1, 0, 0, uhr++)).toISOString();
  const beads = {
    zeige: () => ({ id: ticket.id, titel: ticket.titel, beschreibung: ticket.beschreibung, status: ticket.status, labels: [...ticket.labels] }),
    kommentare: () => ticket.kommentare.slice(),
    kommentiere: (id, text, author) => ticket.kommentare.push({ id: `k${ticket.kommentare.length + 1}`, author, text, created_at: jetzt() }),
    labelEntfernen: (id, label) => ticket.labels.delete(label)
  };
  const t = {
    setzeLabel: (l) => ticket.labels.add(l),
    kommentiere: (author, text) => beads.kommentiere(ticket.id, text, author)
  };
  let zustand = {};
  const io = {
    beads,
    jetzt,
    stopGewuenscht: () => false,
    melde: () => {},
    ladeZustand: () => JSON.parse(JSON.stringify(zustand)),
    speichereZustand: (z) => { zustand = JSON.parse(JSON.stringify(z)); },
    kontingent: async () => ({ fuenfStundenFrei: 80, wocheFrei: 80 }),
    frage: async () => null,
    bestaetige: async () => false,
    async fuehreAus(agent, art, auftrag, sitzung) {
      protokoll.push({ agent, art, auftrag, sitzung });
      const e = (verhalten[agent] ?? (() => ({})))(art, auftrag, t) ?? {};
      return { code: 0, tokens: { neu: 1000, cache: 5000, ausgabe: 100 }, sitzung: `${agent}-sitzung`, ...e };
    },
    ...extra
  };
  return { io, ticket, protokoll };
}

const umsetzerFertig = (art, auftrag, t) => {
  t.kommentiere('claude', `${art} erledigt`);
  if (art === 'umsetzen') t.setzeLabel('review');
};
const reviewer = () => ({ letzteNachricht: 'Review: alles gut, datei.js:1' });

async function main() {
  await pruefe('Umgebung: API-Key-Variablen werden entfernt, andere bleiben', () => {
    const env = umgebungOhneApiKeys({ ANTHROPIC_API_KEY: 'x', OPENAI_API_KEY: 'x', CODEX_API_KEY: 'x', GEMINI_API_KEY: 'x', GOOGLE_API_KEY: 'x', PATH: '/bin', HOME: '/h' }, { BEADS_ACTOR: 'claude' });
    erwarte(Object.keys(env).sort().join(',') === 'BEADS_ACTOR,HOME,PATH', `übrig: ${Object.keys(env)}`);
  });

  await pruefe('Aufruf: Codex nur lesend, Claude mit Sperren, nie Rechte-Umgehung', () => {
    const codex = baueAufruf('codex', { cli: 'codex' }, { auftrag: 'a' });
    erwarte(codex.args.join(' ').includes('--sandbox read-only'), codex.args.join(' '));
    const claude = baueAufruf('claude', { cli: 'claude', gesperrt: ['Bash(git commit:*)'] }, { auftrag: 'a', sitzung: 's1' });
    erwarte(claude.args.includes('--disallowedTools') && claude.args.includes('Bash(git commit:*)'), 'Sperre fehlt');
    erwarte(claude.args.join(' ').includes('--resume s1'), 'Sitzung wird nicht fortgesetzt');
    const agy = baueAufruf('gemini', { cli: 'agy', modell: 'g' }, { auftrag: 'a' });
    erwarte(agy.args.join(' ').includes('--mode auto'), `agy nicht im Modus auto: ${agy.args.join(' ')}`);
    const agyLesen = baueAufruf('gemini', { cli: 'agy' }, { auftrag: 'a', nurLesen: true });
    const claudeLesen = baueAufruf('claude', { cli: 'claude', erlaubt: ['Bash', 'Edit'] }, { auftrag: 'a', nurLesen: true });
    erwarte(agyLesen.args.join(' ').includes('--mode plan'), 'agy liest nicht nur');
    erwarte(claudeLesen.args.join(' ').includes('--permission-mode plan') && !claudeLesen.args.includes('Edit'), 'Claude liest nicht nur');
    for (const a of [codex, claude, agy]) {
      const s = a.args.join(' ');
      erwarte(!/dangerously|bypassPermissions|yolo|danger-full-access/.test(s), `gefährliche Option: ${s}`);
    }
  });

  await pruefe('Auswertung Claude: Sitzung, Tokens, Kontingent und Abo-Status aus stream-json', () => {
    const stream = [
      { type: 'system', subtype: 'init', session_id: 'abc' },
      { type: 'rate_limit_event', rate_limit_info: { isUsingOverage: false, unifiedWindows: { five_hour: { utilization: 0.06 }, seven_day: { utilization: 0.19 } } } },
      { type: 'result', result: 'fertig', usage: { input_tokens: 2, cache_creation_input_tokens: 4136, cache_read_input_tokens: 3943, output_tokens: 4 } }
    ].map((o) => JSON.stringify(o)).join('\n');
    const e = werteAus('claude', stream);
    erwarte(e.sitzung === 'abc' && JSON.stringify(e.tokens) === JSON.stringify({ neu: 4138, cache: 3943, ausgabe: 4 }) && e.letzteNachricht === 'fertig', JSON.stringify(e));
    erwarte(e.kontingent.fuenfStundenFrei === 94 && e.kontingent.wocheFrei === 81 && !e.ausserhalbAbo, JSON.stringify(e.kontingent));
    const ueber = werteAus('claude', JSON.stringify({ type: 'rate_limit_event', rate_limit_info: { isUsingOverage: true, unifiedWindows: {} } }));
    erwarte(ueber.ausserhalbAbo, 'Nutzung außerhalb des Abos nicht erkannt');
  });

  await pruefe('Auswertung Codex: Tokens und rate_limits aus exec --json', () => {
    const stream = [
      { type: 'thread.started', thread_id: 't1' },
      { type: 'event', payload: { rate_limits: { primary: { used_percent: 2 }, secondary: { used_percent: 25 } } } },
      { type: 'turn.completed', usage: { input_tokens: 1000, cached_input_tokens: 800, output_tokens: 50 } }
    ].map((o) => JSON.stringify(o)).join('\n');
    const e = werteAus('codex', stream);
    erwarte(e.sitzung === 't1' && JSON.stringify(e.tokens) === JSON.stringify({ neu: 200, cache: 800, ausgabe: 50 }), JSON.stringify(e));
    erwarte(e.kontingent.fuenfStundenFrei === 98 && e.kontingent.wocheFrei === 75, JSON.stringify(e.kontingent));
  });

  await pruefe('sim-9cc: Testlauf des Umsetzers live erkannt, bei allen drei CLIs, ohne den Befehl zu nennen', async () => {
    const j = (o) => JSON.stringify(o);
    // Ereignisse wie in den echten Logs.
    const claudeStart = j({ type: 'assistant', message: { content: [{ type: 'tool_use', id: 'toolu_1', name: 'Bash', input: { command: 'npm test > /tmp/x.txt 2>&1; echo "exit $?"' } }] } });
    const claudeEnde = j({ type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: 'toolu_1', content: 'exit 0', is_error: false }] } });
    const codexStart = j({ type: 'item.started', item: { id: 'item_5', type: 'command_execution', command: "/usr/bin/bash -lc 'npm test'" } });
    const codexEnde = j({ type: 'item.completed', item: { id: 'item_5', type: 'command_execution', command: "/usr/bin/bash -lc 'npm test'", exit_code: 0, status: 'completed' } });
    const agyStart = j({ event: 'step_update', step_update: { conversation_id: 'c1', step_index: 7, state: 'ACTIVE', step_type: 'tool', tool_name: 'run_command', tool_info: { name: 'run_command', parameters: { CommandLine: 'npm test', Cwd: '/x' } } } });
    const agyEnde = j({ event: 'step_update', step_update: { conversation_id: 'c1', step_index: 7, state: 'DONE', step_type: 'tool', tool_name: 'run_command' } });
    erwarte(j(befehlsEreignisse('claude', claudeStart)) === j([{ art: 'start', id: 'toolu_1', befehl: 'npm test > /tmp/x.txt 2>&1; echo "exit $?"' }]), 'claude Start');
    erwarte(j(befehlsEreignisse('codex', codexEnde)) === j([{ art: 'ende', id: 'item_5' }]), 'codex Ende');
    erwarte(befehlsEreignisse('agy', agyStart)[0]?.befehl.includes('npm test'), 'agy Befehl');
    erwarte(!befehlsEreignisse('claude', 'kein json').length, 'Unsinn erzeugt Ereignisse');
    // Nur der Testbefehl als eigene Wortfolge zählt.
    erwarte(istTestBefehl("/usr/bin/bash -lc 'npm test'", ['npm', 'test']) && istTestBefehl('cd a && npm test', ['npm', 'test']), 'Testbefehl nicht erkannt');
    erwarte(!istTestBefehl('npm testing', ['npm', 'test']) && !istTestBefehl('node tests/visuell/test_x.js', ['npm', 'test']) && !istTestBefehl('npm test', []), 'falscher Treffer');
    erwarte(istTestBefehl('make pruefung', ['make', 'pruefung']), 'anderer Projektbefehl nicht erkannt');
    // Gegenprobe an echten Logs: Kommentare mit "npm test grün" sind kein Testlauf.
    erwarte(!istTestBefehl('BEADS_ACTOR=claude bd comments add sim-x "Tests: npm test einmal am Ende grün"', ['npm', 'test']), 'Kommentartext als Test erkannt');
    erwarte(!istTestBefehl("echo 'npm test'", ['npm', 'test']) && !istTestBefehl('cat > a.md <<EOF\nnpm test\nEOF', ['npm', 'test']), 'Zitat oder Heredoc als Test erkannt');
    erwarte(istTestBefehl('/usr/bin/bash -lc "npm test 2>&1 | tail -5"', ['npm', 'test']), 'Hülle mit doppelten Anführungszeichen nicht erkannt');
    // Codex-Review 1 (sim-9cc): nur an der Stelle eines Befehls.
    const t = (b) => istTestBefehl(b, ['npm', 'test']);
    erwarte(!t('echo npm test') && !t('git status # npm test') && !t('grep -r npm test docs'), 'Argument oder Kommentar als Test erkannt');
    erwarte(t('cat > a.md <<EOF\nnpm test\nEOF\nnpm test > log 2>&1'), 'Testlauf nach einem Heredoc übersehen');
    erwarte(!t("cat <<'EOF' > a.md\nnpm test\nEOF"), 'Heredoc-Inhalt als Test erkannt');
    erwarte(t('CI=1 npm test') && t('for t in a b; do node $t.js; done; npm test > /tmp/x 2>&1') && t('(npm test)') && t('if true; then npm test; fi'), 'echter Aufruf nicht erkannt');
    // Nur Befehlswerkzeuge: bei Claude Bash, bei agy run_command mit CommandLine.
    erwarte(!befehlsEreignisse('claude', j({ type: 'assistant', message: { content: [{ type: 'tool_use', id: 't9', name: 'Write', input: { command: 'npm test', content: 'npm test' } }] } })).length, 'claude: anderes Werkzeug als Befehl');
    erwarte(!befehlsEreignisse('agy', j({ event: 'step_update', step_update: { conversation_id: 'c1', step_index: 9, state: 'ACTIVE', step_type: 'tool', tool_name: 'write_to_file', tool_info: { name: 'write_to_file', parameters: { TargetFile: 'a.md', CodeContent: 'npm test' } } } })).length, 'agy: Dateischreiben als Befehl');
    for (const [cli, start, ende] of [['claude', claudeStart, claudeEnde], ['codex', codexStart, codexEnde], ['agy', agyStart, agyEnde]]) {
      let uhr = 1000;
      const meldungen = [];
      const b = testBeobachter({ cli, test: ['npm', 'test'], melde: (was, ms) => meldungen.push(`${was}:${ms}`), jetzt: () => uhr });
      erwarte(b.gerade() === null, `${cli}: läuft schon vor dem Start`);
      // Ausgabe in beliebigen Stücken, auch mitten in einer Zeile getrennt.
      b.daten(start.slice(0, 20));
      b.daten(`${start.slice(20)}\n`);
      b.daten(`${start}\n`);
      uhr += 120000;
      erwarte(b.gerade() === 120000, `${cli}: gerade ${b.gerade()}`);
      b.daten(`${ende}\n`);
      erwarte(j(meldungen) === j(['start:0', 'ende:120000']), `${cli}: ${j(meldungen)}`);
      erwarte(b.gerade() === null, `${cli}: läuft nach dem Ende weiter`);
    }
    // Andere Befehle melden nichts.
    const still = [];
    const b2 = testBeobachter({ cli: 'codex', test: ['npm', 'test'], melde: (w) => still.push(w) });
    b2.daten(`${j({ type: 'item.started', item: { id: 'i1', type: 'command_execution', command: "bash -lc 'git status'" } })}\n`);
    erwarte(!still.length, 'git status als Test gemeldet');
    // Die Anzeige im Skript nennt den Befehl nicht.
    const quelle = fs.readFileSync(path.join(PROJEKT_ROOT, 'tools', 'orchestrate.js'), 'utf8');
    erwarte(/Tests laufen …/.test(quelle) && /Tests fertig \(/.test(quelle) && !/npm test/.test(quelle), 'Anzeige fehlt oder nennt den Befehl');
    // starteProzess reicht die Ausgabe live weiter.
    const stuecke = [];
    const p = starteProzess({ befehl: 'node', args: ['-e', 'console.log("a"); console.log("b")'], cwd: PROJEKT_ROOT, env: process.env, aufDaten: (d) => stuecke.push(d) });
    await p.ergebnis;
    erwarte(stuecke.join('') === 'a\nb\n', j(stuecke));
  });

  await pruefe('sim-gxt: Tokens getrennt nach neu, Cache und Ausgabe, Felder wie in echten Logs', () => {
    const zeile = (o) => JSON.stringify(o);
    // Werte aus den Logs des Laufs an sim-2ax (2026-12-26).
    const claude = werteAus('claude', zeile({ type: 'result', result: 'x', usage: { input_tokens: 18, cache_creation_input_tokens: 6824, cache_read_input_tokens: 1952798, output_tokens: 4066, output_tokens_details: { thinking_tokens: 331 } } }));
    erwarte(JSON.stringify(claude.tokens) === JSON.stringify({ neu: 6842, cache: 1952798, ausgabe: 4066 }), JSON.stringify(claude.tokens));
    // Codex: Cache steckt in input_tokens; total_token_usage zählt auf, der letzte Stand gilt.
    const codex = werteAus('codex', [
      zeile({ type: 'event', payload: { total_token_usage: { input_tokens: 20000, cached_input_tokens: 5000, output_tokens: 100 } } }),
      zeile({ type: 'turn.completed', usage: { input_tokens: 41287, cached_input_tokens: 11392, cache_write_input_tokens: 0, output_tokens: 274, reasoning_output_tokens: 0 } })
    ].join('\n'));
    erwarte(JSON.stringify(codex.tokens) === JSON.stringify({ neu: 29895, cache: 11392, ausgabe: 274 }), JSON.stringify(codex.tokens));
    // agy: input_tokens ohne Cache (total = input + output), Cache größer als die Eingabe möglich.
    const agy = werteAus('agy', zeile({ event: 'result', result: { status: 'SUCCESS', response: 'r', usage: { input_tokens: 39074, output_tokens: 3460, thinking_tokens: 2923, cache_read_tokens: 81563, total_tokens: 42534 } } }));
    erwarte(JSON.stringify(agy.tokens) === JSON.stringify({ neu: 39074, cache: 81563, ausgabe: 3460 }), JSON.stringify(agy.tokens));
    erwarte(JSON.stringify(werteAus('claude', '').tokens) === JSON.stringify({ neu: 0, cache: 0, ausgabe: 0 }), 'ohne usage nicht null');
    // Codex-Review (sim-gxt): camelCase und reine Summen gehen nicht verloren.
    const camel = werteAus('codex', zeile({ type: 'turn.completed', usage: { inputTokens: 1000, cachedInputTokens: 800, outputTokens: 50 } }));
    erwarte(JSON.stringify(camel.tokens) === JSON.stringify({ neu: 200, cache: 800, ausgabe: 50 }), `camelCase: ${JSON.stringify(camel.tokens)}`);
    for (const usage of [{ total_tokens: 15 }, { totalTokens: 15 }]) {
      const nur = werteAus('agy', zeile({ event: 'result', result: { status: 'SUCCESS', response: 'r', usage } }));
      erwarte(JSON.stringify(nur.tokens) === JSON.stringify({ neu: 15, cache: 0, ausgabe: 0 }), `nur Summe ${JSON.stringify(usage)}: ${JSON.stringify(nur.tokens)}`);
    }
    // Anzeige
    erwarte(tokenText({ neu: 140123, cache: 6470000, ausgabe: 40210 }) === '140k neu, 6,5 Mio. aus dem Cache, 40k Ausgabe', tokenText({ neu: 140123, cache: 6470000, ausgabe: 40210 }));
    erwarte(tokenText({ neu: 512, cache: 0, ausgabe: 4 }) === '512 neu, 0 aus dem Cache, 4 Ausgabe', tokenText({ neu: 512, cache: 0, ausgabe: 4 }));
  });

  await pruefe('Auswertung agy usage: Prozent frei der Gemini-Modelle', () => {
    const k = parseAgyUsage('Gemini Models\tWeekly Limit Remaining\t94%\t2026-12-27\nGemini Models\tFive Hour Limit Remaining\t90%\t2026-12-26\nClaude and GPT models\tWeekly Limit Remaining\t100%\t\n');
    erwarte(k.wocheFrei === 94 && k.fuenfStundenFrei === 90, JSON.stringify(k));
  });

  await pruefe('Ablauf: Umsetzen -> Review (als codex ins Ticket) -> Bewerten -> wartet auf Mensch', async () => {
    const { io, ticket, protokoll } = attrappe({ claude: umsetzerFertig, codex: reviewer });
    const r = await lauf({ ticket: 'sim-x', umsetzer: 'claude', cfg: CFG }, io);
    erwarte(protokoll.map((p) => `${p.agent}:${p.art}`).join(' ') === 'claude:umsetzen codex:review claude:bewerten', protokoll.map((p) => p.art).join(' '));
    erwarte(/wartet auf den Menschen/.test(r.grund), r.grund);
    erwarte(ticket.kommentare.some((k) => k.author === 'codex' && k.text.startsWith('Review:')), 'Review nicht als codex geschrieben');
    erwarte(!ticket.labels.has('review'), 'Label review bleibt stehen');
    erwarte(protokoll[1].sitzung === null, 'Codex setzt eine Sitzung fort');
    erwarte(protokoll[2].sitzung === 'claude-sitzung', 'Bewertung setzt die Sitzung des Umsetzers nicht fort');
    erwarte(r.verbrauch.claude.schritte === 2 && JSON.stringify(r.verbrauch.claude.tokens) === JSON.stringify({ neu: 2000, cache: 10000, ausgabe: 200 }) && r.verbrauch.codex.tokens.neu === 1000, JSON.stringify(r.verbrauch));
  });

  await pruefe('sim-gdo: nach 3 Reviews Rückfrage, Nein beendet den Lauf', async () => {
    const fragen = [];
    const { io, protokoll } = attrappe({
      claude: (art, a, t) => { t.kommentiere('claude', art); t.setzeLabel('review'); },
      codex: reviewer
    }, { bestaetige: async (text) => { fragen.push(text); return false; } });
    const r = await lauf({ ticket: 'sim-x', umsetzer: 'claude', cfg: CFG }, io);
    erwarte(protokoll.filter((p) => p.agent === 'codex').length === 3, `${protokoll.filter((p) => p.agent === 'codex').length} Reviews`);
    erwarte(fragen.length === 1 && /weiteres Review/.test(fragen[0]), fragen.join(' | '));
    erwarte(/nach 3 Reviews kein weiteres/.test(r.grund), r.grund);
  });

  await pruefe('sim-l7i: Empfehlung des Umsetzers wird bei der Rückfrage angezeigt, fehlt sie: keine Empfehlung', async () => {
    for (const [zeile, erwartet] of [
      ['- **Empfehlung weiteres Review:** nein – Fix ist eine Bedingung und ein Testfall', 'Empfehlung claude: nein – Fix ist eine Bedingung und ein Testfall'],
      [null, 'Empfehlung claude: keine Empfehlung']
    ]) {
      const meldungen = [];
      const auftraege = [];
      const { io } = attrappe({
        claude: (art, a, t) => {
          auftraege.push(a);
          // Die Bewertung nach Review 2 steht vor dem letzten Review; ihre
          // Empfehlung darf bei der Rückfrage nach Review 3 nicht zählen.
          // Ohne Empfehlung setzt er nach Review 3 nur das Label, ohne Kommentar.
          const text = auftraege.length === 3 ? 'Empfehlung weiteres Review: ja – alt' : `${art}${zeile ? `\n${zeile}` : ''}`;
          if (zeile || auftraege.length !== 4) t.kommentiere('claude', text);
          t.setzeLabel('review');
        },
        codex: reviewer
      }, { bestaetige: async (text, details) => { meldungen.push(details ?? ''); return false; } });
      await lauf({ ticket: 'sim-x', umsetzer: 'claude', cfg: CFG }, io);
      const rueckfrage = meldungen.find((m) => /3 Reviews erreicht/.test(m)) ?? '';
      erwarte(rueckfrage.includes(erwartet), `Rückfrage ohne '${erwartet}': ${rueckfrage}`);
      // Bewerten nach Review 1 und 2 ohne Vorgabe, nach Review 3 mit.
      const bewerten = auftraege.slice(1);
      erwarte(bewerten.length === 3, `${bewerten.length} Bewertungen`);
      erwarte(!/Empfehlung weiteres Review/.test(bewerten[0]) && !/Empfehlung weiteres Review/.test(bewerten[1]), 'Empfehlung schon vor Review 3 verlangt');
      erwarte(/3 Reviews von codex/.test(bewerten[2]) && /Empfehlung weiteres Review: ja/.test(bewerten[2]), 'Empfehlung nach Review 3 nicht verlangt');
    }
    // Codex-Review 1 (sim-l7i): zeilenweise, ohne Zitate, nur ja oder nein mit Begründung.
    const nach = (text) => empfehlungDes([{ author: 'codex', text: 'r' }, { author: 'claude', text }], 'claude', 'codex');
    for (const [text, erwartet] of [
      ['> Empfehlung weiteres Review: ja – zitiert\nEmpfehlung weiteres Review: nein – eigene Zeile', 'nein – eigene Zeile'],
      ['> Empfehlung weiteres Review: ja – nur zitiert', null],
      ['Empfehlung weiteres Review:\nnächster Absatz', null],
      ['Empfehlung weiteres Review: vielleicht', null],
      ['Empfehlung weiteres Review: ja', null],
      ['**Empfehlung weiteres Review**: Nein - klein', 'nein – klein']
    ]) {
      erwarte(nach(text) === erwartet, `${JSON.stringify(text)} ergibt ${JSON.stringify(nach(text))} statt ${JSON.stringify(erwartet)}`);
    }
  });

  await pruefe('sim-l7i: Bewerten und Antwort verlangen bei größerer Folgearbeit ein eigenes Ticket statt Mitmachen', async () => {
    const auftraege = {};
    const { io, protokoll } = attrappe({
      claude: (art, a, t) => {
        auftraege[art] = a;
        if (art === 'umsetzen') { t.kommentiere('claude', 'Welche Norm?'); t.setzeLabel('frage'); return; }
        if (art === 'antwort') { t.kommentiere('claude', 'fertig'); t.setzeLabel('review'); return; }
        // Bewerten: Befund geht über das Ticket hinaus, Vorschlag als Frage.
        t.kommentiere('claude', 'Vorschlag: sim-x ohne Check-Umbau fertigstellen, Umbau als eigenes Ticket?');
        t.setzeLabel('frage');
      },
      codex: reviewer
    }, { frage: (() => { let n = 0; return async () => (n++ === 0 ? 'so' : null); })() });
    const r = await lauf({ ticket: 'sim-x', umsetzer: 'claude', cfg: CFG }, io);
    for (const art of ['bewerten', 'antwort']) {
      erwarte(/außerhalb dieses Tickets/.test(auftraege[art]) && /eigenes Ticket vor/.test(auftraege[art]) && /bd create/.test(auftraege[art]), `Regel fehlt im Auftrag ${art}`);
    }
    erwarte(protokoll.map((p) => p.art).join(' ') === 'umsetzen antwort review bewerten', protokoll.map((p) => p.art).join(' '));
    erwarte(/offene Frage wartet/.test(r.grund), r.grund);
  });

  await pruefe('sim-99g: Umbruch auf Breite, Absätze und Einzug bleiben, Fettdruck ist keine Aufzählung', () => {
    const z = umbrechen('Absatz eins.\n\nB) Neu im Check: Schlüsselwort aus mehreren Teilen mit Plus, alle Teile müssen vorkommen\n**Review 3 – Der Dosen-Punkt lässt sich mit einem einzelnen Schlüsselwort umgehen.**', 40);
    erwarte(z.every((x) => x.length <= 40), `zu lang: ${z.find((x) => x.length > 40)}`);
    erwarte(z[1] === '' && z[0] === 'Absatz eins.', 'Absatz verloren');
    erwarte(z[2].startsWith('B) Neu') && z[3].startsWith('   ') && !z[3].startsWith('    '), `Einzug unter B): ${JSON.stringify(z.slice(2, 4))}`);
    const fett = z.findIndex((x) => x.startsWith('**Review'));
    erwarte(fett > 0 && !z[fett + 1].startsWith(' '), `Fettdruck als Aufzählung eingerückt: ${JSON.stringify(z.slice(fett, fett + 2))}`);
  });

  await pruefe('sim-99g: Vorschläge je Frage, "ok" schreibt sie aus, ohne Vorschläge bleibt "ok"', () => {
    const frage = '1. Wie streng?\nA) locker\nB) streng\nVorschlag: B\n\n2. Welche Farbe?\n- **Vorschlag Claude:** Blau.';
    const v = vorschlaege(frage);
    erwarte(JSON.stringify(v) === JSON.stringify([{ nummer: '1', vorschlag: 'B' }, { nummer: '2', vorschlag: 'Blau' }]), JSON.stringify(v));
    erwarte(okAntwort(' OK ', frage) === 'Alle Vorschläge übernommen: 1. B; 2. Blau', okAntwort('OK', frage));
    erwarte(okAntwort('ok', 'Welche Norm?') === 'ok', 'ok ohne Vorschläge verändert');
    erwarte(okAntwort('ok, aber C', frage) === 'ok, aber C', 'längere Antwort verändert');
    erwarte(okAntwort('ok', 'Wie streng?\nVorschlag Claude: B.') === 'Alle Vorschläge übernommen: B', 'Vorschlag ohne Nummer');
    // Codex-Review 1 (sim-99g): nur paariger Fettdruck fällt weg, Sterne im Inhalt bleiben.
    for (const [zeile, erwartet] of [['1. Muster?\nVorschlag: *.svg', '1. *.svg'], ['1. Wer?\n**Vorschlag**: B', '1. B'], ['1. Wer?\nVorschlag: **B**', '1. B'], ['1. Wer?\nVorschlag: *kursiv* und mehr', '1. *kursiv* und mehr']]) {
      const a = okAntwort('ok', zeile);
      erwarte(a === `Alle Vorschläge übernommen: ${erwartet}`, `${JSON.stringify(zeile)} ergibt ${JSON.stringify(a)}`);
    }
  });

  await pruefe('sim-99g: Frage als Block mit Kopf, vollständig, Vorschlag hervorgehoben, Farbe nur auf Wunsch', () => {
    const lang = Array.from({ length: 30 }, (_, i) => `Zeile ${i + 1}`).join('\n');
    const frage = { ticket: 'sim-x', titel: 'Ein Titel', von: 'claude', wann: '2026-12-26T12:09:00.000Z', text: `${lang}\n1. Frage?\nVorschlag: B` };
    const b = frageBlock(frage, { breite: 60 });
    const zeilen = b.split('\n');
    erwarte(/\? FRAGE  sim-x · Ein Titel/.test(b) && /von claude · \d\d\.12\. \d\d:\d\d/.test(b), b.split('\n').slice(0, 4).join(' | '));
    erwarte(b.includes('Zeile 1\n') && b.includes('Zeile 30'), 'Frage gekürzt');
    erwarte(zeilen.every((z) => z.length <= 60), 'Zeile zu breit');
    erwarte(/ ▶ Vorschlag: B/.test(b) && /ok    = alle Vorschläge/.test(b) && /leer  = später/.test(b), 'Vorschlag oder Hinweise fehlen');
    erwarte(!b.includes('\x1b['), 'Farbe ohne Wunsch');
    erwarte(frageBlock(frage, { breite: 60, farbe: true }).includes('\x1b[36m'), 'keine Farbe auf Wunsch');
    erwarte(!/ok    =/.test(frageBlock({ ...frage, text: 'Welche Norm?' })), 'ok-Hinweis ohne Vorschläge');
    const r = rueckfrageBlock({ ticket: 'sim-x', text: 'Lohnt sich ein weiteres Review?', details: 'Letztes Review\nEmpfehlung claude: nein – klein' });
    erwarte(/ \? sim-x · Lohnt sich/.test(r) && / ▶ Empfehlung claude: nein – klein/.test(r), r);
    // Bedienbarkeits-Review Gemini (sim-99g): auch schmal nichts zu breit, ▶ vor dem Umbruch.
    const schmal = frageBlock({ ...frage, text: '1. Frage?\n   Vorschlag: B, weil das die gemeinsame Regel für alle Mängelpunkte sauber erweitert' }, { breite: 40 })
      + '\n' + rueckfrageBlock({ ticket: 'sim-x', text: 'Lohnt sich ein weiteres Review?', details: 'Empfehlung claude: nein – der Fix ist eine Bedingung und ein Testfall' }, { breite: 40 });
    const sz = schmal.split('\n');
    erwarte(sz.every((z) => z.length <= 40), `zu breit bei 40: ${sz.find((z) => z.length > 40)}`);
    const v = sz.findIndex((z) => z.includes('▶ Vorschlag'));
    erwarte(v > 0 && sz[v + 1].indexOf(sz[v + 1].trim()) === sz[v].indexOf('Vorschlag'), `Folgezeile nicht unter dem Vorschlag: ${JSON.stringify(sz.slice(v, v + 2))}`);
  });

  await pruefe('sim-99g: Dialog mehrzeilig, leer = später, ok ausgeschrieben, Bestätigung mit Ja als Vorgabe, Nein = neu', async () => {
    const dialog = async (eingaben, text = '1. Wie streng?\nVorschlag: B') => {
      const aus = [];
      const antwort = await frageDialog({ ticket: 'sim-x', text }, {
        lies: async (p) => { aus.push(p); return eingaben.length ? eingaben.shift() : null; },
        schreibe: (z) => aus.push(z), mensch: 'derk', breite: 70, farbe: false
      });
      return { antwort, aus: aus.join('\n') };
    };
    let d = await dialog(['mache B', 'und Negativtest', '', '']);
    erwarte(d.antwort === 'mache B\nund Negativtest', JSON.stringify(d.antwort));
    erwarte(/Ins Ticket als derk:\n   mache B\n   und Negativtest/.test(d.aus) && /Passt das\? \[J\/n\]/.test(d.aus), d.aus);
    d = await dialog(['']);
    erwarte(d.antwort === null, 'leere erste Zeile ist nicht später');
    d = await dialog(['ok', '', 'j']);
    erwarte(d.antwort === 'Alle Vorschläge übernommen: 1. B', `alte Gewohnheit ok, Enter, Enter: ${JSON.stringify(d.antwort)}`);
    // sim-5ae: getipptes ok beendet die Eingabe sofort, die Bestätigung bleibt.
    d = await dialog(['ok', 'j']);
    erwarte(d.antwort === 'Alle Vorschläge übernommen: 1. B' && /Passt das\?/.test(d.aus), JSON.stringify(d.antwort));
    d = await dialog(['OK', '']);
    erwarte(d.antwort === 'Alle Vorschläge übernommen: 1. B', JSON.stringify(d.antwort));
    d = await dialog(['ok', 'und C bei 2', '', ''], 'Ohne Vorschlag?');
    erwarte(d.antwort === 'ok\nund C bei 2', `ohne Vorschläge ist ok eine normale Zeile: ${JSON.stringify(d.antwort)}`);
    d = await dialog(['A', '', 'n', 'C', '', '']);
    erwarte(d.antwort === 'C' && /Neue Antwort/.test(d.aus), JSON.stringify(d.antwort));
    d = await dialog(['A', '', 'n', '']);
    erwarte(d.antwort === null, 'nach Nein ist leer nicht später');
    d = await dialog(['A']);
    erwarte(d.antwort === null, 'Ende der Eingabe (Ctrl+D) schreibt etwas ins Ticket');
    // Codex-Review 1 (sim-99g): nur Enter, j oder ja bestätigt.
    d = await dialog(['Erste Zeile', '', 'Zweite Zeile']);
    erwarte(d.antwort === null && /Bitte Enter oder j/.test(d.aus), `Teilantwort ohne Freigabe: ${JSON.stringify(d.antwort)}`);
    d = await dialog(['A', '', 'vielleicht', 'ja']);
    erwarte(d.antwort === 'A' && /Bitte Enter oder j/.test(d.aus), JSON.stringify(d.antwort));
    d = await dialog(['A', '', 'nein', 'C', '', 'J']);
    erwarte(d.antwort === 'C', JSON.stringify(d.antwort));
  });

  await pruefe('sim-99g: Terminal-Sitzung: Einfügen bestätigt nie, auch verteilt auf mehrere Blöcke; Absätze bleiben zusammen', async () => {
    const warte = (ms) => new Promise((r) => setTimeout(r, ms));
    const RUHE = 60;
    const sitzung = (terminal = false) => {
      const eingabe = new PassThrough();
      const ausgabe = new PassThrough();
      const s = { eingabe, gezeigt: '', fertig: false };
      ausgabe.on('data', (d) => { s.gezeigt += d; });
      s.p = terminalSitzung(({ lies }) => frageDialog({ ticket: 'sim-x', text: '1. Frage?\nVorschlag: B' }, {
        lies, schreibe: (z) => ausgabe.write(`${z}\n`), mensch: 'derk', breite: 60, farbe: false
      }), { eingabe, ausgabe, istTerminal: true, terminal, ruheMs: RUHE }).then((a) => { s.fertig = true; return a; });
      return s;
    };
    // Codex-Review 2: eine Einfügung (Terminal-Markierung) in zwei Blöcken.
    let s1 = sitzung(true);
    s1.eingabe.write('\x1b[200~A\n\n'); await warte(10);
    s1.eingabe.write('j\n\x1b[201~'); await warte(RUHE * 2);
    erwarte(!s1.fertig && !/Ins Ticket/.test(s1.gezeigt), 'Einfügung beendet die Antwort oder bestätigt sie');
    s1.eingabe.write('\n'); await warte(RUHE * 2);
    erwarte(/Ins Ticket als derk:/.test(s1.gezeigt) && !s1.fertig, 'Vorschau fehlt oder ohne Bestätigung übernommen');
    s1.eingabe.write('\x1b[200~j\n\x1b[201~'); await warte(10);
    erwarte(!s1.fertig, 'eingefügtes j hat bestätigt');
    s1.eingabe.write('\n');
    let antwort = await s1.p;
    erwarte(antwort === 'A\n\nj', JSON.stringify(antwort));
    erwarte(s1.gezeigt.includes('\x1b[?2004h') && s1.gezeigt.endsWith('\x1b[?2004l'), 'Einfügemodus nicht ein- und wieder ausgeschaltet');
    // Codex-Review 3: Einfügung, die mit einer Leerzeile beginnt, bleibt offen bis zur getippten Leerzeile.
    s1 = sitzung(true);
    s1.eingabe.write('\x1b[200~\nText\n\x1b[201~'); await warte(RUHE * 2);
    erwarte(!s1.fertig && !/Ins Ticket/.test(s1.gezeigt), 'führende eingefügte Leerzeile beendet den Dialog');
    s1.eingabe.write('\n'); await warte(RUHE * 2);
    s1.eingabe.write('\n');
    antwort = await s1.p;
    erwarte(antwort === 'Text', JSON.stringify(antwort));
    // Ohne Markierung, in zwei Blöcken: was direkt nach der Vorschau ankommt, zählt nicht.
    s1 = sitzung();
    s1.eingabe.write('A\n\n'); await warte(10);
    s1.eingabe.write('j\n'); await warte(RUHE * 2);
    erwarte(!s1.fertig, 'zweiter Block hat ohne Markierung bestätigt');
    s1.eingabe.write('\n');
    antwort = await s1.p;
    erwarte(antwort === 'A', JSON.stringify(antwort));
    // Ohne Markierung in einem Stück: Absätze bleiben zusammen.
    s1 = sitzung();
    s1.eingabe.write('Erste Zeile\n\nZweite Zeile\n\n'); await warte(RUHE * 2);
    erwarte(!s1.fertig && /Ins Ticket als derk:\n   Erste Zeile\n\n   Zweite Zeile/.test(s1.gezeigt), s1.gezeigt);
    s1.eingabe.write('j\n');
    antwort = await s1.p;
    erwarte(antwort === 'Erste Zeile\n\nZweite Zeile', JSON.stringify(antwort));
    // sim-5ae: getipptes ok zeigt sofort die Vorschau, eingefügtes ok mit weiterem Text nicht.
    s1 = sitzung(true);
    s1.eingabe.write('ok\n'); await warte(RUHE * 3);
    erwarte(/Ins Ticket als derk:\n   Alle Vorschläge übernommen: 1\. B/.test(s1.gezeigt) && !s1.fertig, `getipptes ok ohne Vorschau: ${s1.gezeigt}`);
    s1.eingabe.write('\n');
    erwarte(await s1.p === 'Alle Vorschläge übernommen: 1. B', 'ok nicht übernommen');
    s1 = sitzung(true);
    s1.eingabe.write('\x1b[200~ok\naber 1 anders\n\x1b[201~'); await warte(RUHE * 2);
    erwarte(!/Ins Ticket/.test(s1.gezeigt), 'eingefügtes ok mit Folgetext beendet die Antwort');
    s1.eingabe.write('\n'); await warte(RUHE * 2);
    s1.eingabe.write('\n');
    erwarte(await s1.p === 'ok\naber 1 anders', 'eingefügter Text nicht vollständig');
    s1 = sitzung();
    s1.eingabe.write('ok\naber 1 anders\n'); await warte(RUHE * 2);
    erwarte(!/Ins Ticket/.test(s1.gezeigt), 'ok mit Folgezeile in einem Block (ohne Markierung) beendet die Antwort');
    s1.eingabe.write('\n'); await warte(RUHE * 2);
    s1.eingabe.write('\n');
    erwarte(await s1.p === 'ok\naber 1 anders', 'Text ohne Markierung nicht vollständig');
    // Codex-Review 1 (sim-5ae): ok mit angefangener Folgezeile in einem Block ohne Markierung.
    s1 = sitzung(true);
    s1.eingabe.write('ok\nj'); await warte(RUHE * 3);
    erwarte(!/Ins Ticket/.test(s1.gezeigt), 'ok mit angefangener Folgezeile zeigt schon die Vorschau');
    s1.eingabe.write('\n'); await warte(RUHE * 2);
    erwarte(!/Ins Ticket/.test(s1.gezeigt) && !s1.fertig, 'Enter nach der Folgezeile hat bestätigt');
    s1.eingabe.write('\n'); await warte(RUHE * 2);
    s1.eingabe.write('\n');
    erwarte(await s1.p === 'ok\nj', 'Folgezeile fehlt');
    // Eingefügtes ok, erst mit getipptem Enter abgeschlossen, gilt als eingefügt.
    s1 = sitzung(true);
    s1.eingabe.write('\x1b[200~ok\x1b[201~'); await warte(10);
    s1.eingabe.write('\n'); await warte(RUHE * 3);
    erwarte(!/Ins Ticket/.test(s1.gezeigt), 'eingefügtes ok mit getipptem Enter springt zur Vorschau');
    s1.eingabe.write('\n'); await warte(RUHE * 2);
    erwarte(/Ins Ticket/.test(s1.gezeigt) && !s1.fertig, 'Vorschau fehlt');
    s1.eingabe.write('\n');
    erwarte(await s1.p === 'Alle Vorschläge übernommen: 1. B', 'ok nicht übernommen');
    // Ein eingefügtes j, getippt abgeschlossen, bestätigt nicht.
    s1 = sitzung(true);
    s1.eingabe.write('A\n\n'); await warte(RUHE * 2);
    s1.eingabe.write('\x1b[200~j\x1b[201~'); await warte(10);
    s1.eingabe.write('\n'); await warte(RUHE * 2);
    erwarte(!s1.fertig, 'eingefügtes j mit getipptem Enter hat bestätigt');
    s1.eingabe.write('\n');
    erwarte(await s1.p === 'A', 'A nicht übernommen');
    // Ende der Eingabe mitten in der Antwort, und ganz ohne Terminal.
    s1 = sitzung();
    s1.eingabe.write('halb');
    s1.eingabe.end();
    erwarte(await s1.p === null, 'Ende der Eingabe schreibt etwas ins Ticket');
    const ohne = await terminalSitzung(({ lies }) => lies('> '), { istTerminal: false });
    erwarte(ohne === null, 'ohne Terminal nicht später');
  });

  await pruefe('sim-99g: Kern gibt die Frage vollständig mit Kopfdaten weiter, Aufträge geben die Fragenform vor', async () => {
    let gezeigt = null;
    const auftraege = {};
    const lang = Array.from({ length: 30 }, (_, i) => `Zeile ${i + 1}`).join('\n');
    const { io, ticket } = attrappe({
      claude: (art, a, t) => {
        auftraege[art] = a;
        if (art === 'umsetzen') { t.kommentiere('claude', `${lang}\n1. Frage?\nVorschlag: B`); t.setzeLabel('frage'); return; }
        t.kommentiere('claude', art);
        if (art === 'antwort') t.setzeLabel('review');
      },
      codex: reviewer
    }, { frage: async (text, info) => { gezeigt = { text, info }; return 'B'; } });
    ticket.titel = 'Ein Titel';
    await lauf({ ticket: 'sim-x', umsetzer: 'claude', cfg: CFG }, io);
    erwarte(gezeigt.text.includes('Zeile 30') && gezeigt.text.endsWith('Vorschlag: B'), 'Frage gekürzt');
    erwarte(gezeigt.info.ticket === 'sim-x' && gezeigt.info.titel === 'Ein Titel' && gezeigt.info.von === 'claude' && gezeigt.info.wann, JSON.stringify(gezeigt.info));
    for (const art of ['umsetzen', 'antwort', 'bewerten']) {
      erwarte(/jede Frage nummeriert/.test(auftraege[art]) && /"Vorschlag: <deine Empfehlung>"/.test(auftraege[art]), `Fragenform fehlt im Auftrag ${art}`);
    }
  });

  await pruefe('sim-gdo: Ja nach Review 3 erlaubt Review 4, danach erneute Rückfrage', async () => {
    const antworten = [true, false];
    const { io, protokoll } = attrappe({
      claude: (art, a, t) => { t.kommentiere('claude', art); t.setzeLabel('review'); },
      codex: reviewer
    }, { bestaetige: async () => antworten.shift() });
    await lauf({ ticket: 'sim-x', umsetzer: 'claude', cfg: CFG }, io);
    erwarte(protokoll.filter((p) => p.agent === 'codex').length === 4, `${protokoll.filter((p) => p.agent === 'codex').length} Reviews`);
    erwarte(antworten.length === 0, 'keine zweite Rückfrage');
  });

  await pruefe('Fragen-Gate: Antwort des Menschen geht unter seiner Kennung ins Ticket, Umsetzer macht weiter', async () => {
    let gefragt = false;
    const { io, ticket, protokoll } = attrappe({
      claude: (art, a, t) => {
        if (art === 'umsetzen') { t.kommentiere('claude', 'Welche Norm?'); t.setzeLabel('frage'); return; }
        umsetzerFertig(art, a, t);
        if (art === 'antwort') t.setzeLabel('review');
      },
      codex: reviewer
    }, { frage: async (text) => { gefragt = text.includes('Welche Norm?'); return 'VDE 0100-600'; } });
    await lauf({ ticket: 'sim-x', umsetzer: 'claude', cfg: CFG }, io);
    erwarte(gefragt, 'Frage nicht angezeigt');
    erwarte(ticket.kommentare.some((k) => k.author === 'mensch' && k.text === 'VDE 0100-600'), 'Antwort fehlt');
    erwarte(protokoll[1].art === 'antwort' && protokoll[1].sitzung === 'claude-sitzung', protokoll.map((p) => p.art).join(' '));
  });

  await pruefe('Fragen-Gate: ohne Antwort endet der Lauf, Label frage bleibt', async () => {
    const { io, ticket } = attrappe({ claude: (art, a, t) => t.setzeLabel('frage') });
    const r = await lauf({ ticket: 'sim-x', umsetzer: 'claude', cfg: CFG }, io);
    erwarte(/offene Frage/.test(r.grund) && ticket.labels.has('frage'), r.grund);
  });

  await pruefe('Rollen: Ablehnung, Mensch bestätigt Wechsel, lehnt auch der zweite ab -> Stopp', async () => {
    const lehntAb = (art, a, t) => { t.kommentiere('x', 'gehört nicht zu mir'); t.setzeLabel('falscher-agent'); };
    const { io, protokoll } = attrappe({ claude: lehntAb, gemini: lehntAb }, { bestaetige: async () => true });
    const r = await lauf({ ticket: 'sim-x', umsetzer: 'claude', cfg: CFG }, io);
    erwarte(protokoll.map((p) => p.agent).join(' ') === 'claude gemini', protokoll.map((p) => p.agent).join(' '));
    erwarte(/alle Umsetzer haben abgelehnt/.test(r.grund), r.grund);
  });

  await pruefe('Rollen: trotz Rolle wird am Ticket vermerkt und dem Agenten mitgeteilt', async () => {
    const { io, ticket, protokoll } = attrappe({ gemini: umsetzerFertig, codex: reviewer });
    await lauf({ ticket: 'sim-x', umsetzer: 'gemini', trotzRolle: 'Claude-Limit erreicht', cfg: CFG }, io);
    erwarte(ticket.kommentare[0].author === 'orchestrate' && ticket.kommentare[0].text.includes('Claude-Limit erreicht'), 'Vermerk fehlt');
    erwarte(protokoll[0].auftrag.includes('ausdrücklich') && !protokoll[0].auftrag.includes('falscher-agent'), protokoll[0].auftrag);
  });

  await pruefe('Kontingent: unter der Schwelle startet kein Agent', async () => {
    const { io, protokoll } = attrappe({ claude: umsetzerFertig }, { kontingent: async () => ({ fuenfStundenFrei: 5, wocheFrei: 50 }) });
    const r = await lauf({ ticket: 'sim-x', umsetzer: 'claude', cfg: CFG }, io);
    erwarte(protokoll.length === 0 && /Kontingent/.test(r.grund), r.grund);
  });

  await pruefe('Abo: Verbrauch außerhalb des Abos stoppt sofort', async () => {
    const { io, protokoll } = attrappe({ claude: (art, a, t) => { t.setzeLabel('review'); return { ausserhalbAbo: true }; } });
    const r = await lauf({ ticket: 'sim-x', umsetzer: 'claude', cfg: CFG }, io);
    erwarte(protokoll.length === 1 && /außerhalb des Abos/.test(r.grund), r.grund);
  });

  await pruefe('Stopps: Ctrl+C und Absturz halten an', async () => {
    let a = attrappe({ claude: umsetzerFertig }, { stopGewuenscht: () => true });
    let r = await lauf({ ticket: 'sim-x', umsetzer: 'claude', cfg: CFG }, a.io);
    erwarte(a.protokoll.length === 0 && /Ctrl\+C/.test(r.grund), r.grund);
    a = attrappe({ claude: () => ({ code: 1 }) });
    r = await lauf({ ticket: 'sim-x', umsetzer: 'claude', cfg: CFG }, a.io);
    erwarte(/Code 1/.test(r.grund), r.grund);
  });

  await pruefe('sim-ynf: Umsetzer testet gezielt und einmal voll am Ende, das Skript testet nicht selbst', async () => {
    let skriptTest = false;
    const cfg = { ...CFG, test: ['make', 'pruefung'] };
    const { io, protokoll } = attrappe({
      claude: (art, a, t) => {
        if (art === 'umsetzen') { t.kommentiere('claude', 'Welche Norm?'); t.setzeLabel('frage'); return; }
        umsetzerFertig(art, a, t);
        if (art === 'antwort') t.setzeLabel('review');
      },
      codex: reviewer
    }, { frage: async () => 'so', bestaetige: async () => false, testRot: () => { skriptTest = true; return true; } });
    await lauf({ ticket: 'sim-x', umsetzer: 'claude', cfg }, io);
    const arten = protokoll.map((p) => p.art).join(' ');
    erwarte(arten === 'umsetzen antwort review bewerten', arten);
    erwarte(!skriptTest, 'Skript hat selbst getestet');
    for (const p of protokoll.filter((x) => x.agent === 'claude')) {
      erwarte(/gezielt/.test(p.auftrag) && /genau einmal make pruefung/.test(p.auftrag), `Test-Vorgabe fehlt im Auftrag ${p.art}`);
      erwarte(!/npm test/.test(p.auftrag), `fest verdrahteter Testbefehl im Auftrag ${p.art}`);
    }
    const review = protokoll.find((p) => p.agent === 'codex');
    erwarte(!/make pruefung/.test(review.auftrag.split('--- Ticket')[0]), 'Reviewer soll nicht testen');
  });

  await pruefe('Neustart: Zustand bleibt erhalten, nach dem Review folgt die Bewertung', async () => {
    const { io, protokoll } = attrappe({ claude: umsetzerFertig, codex: reviewer }, { bestaetige: async () => false });
    const r1 = await lauf({ ticket: 'sim-x', umsetzer: 'claude', einSchritt: true, cfg: CFG }, io);
    erwarte(/nach einem Schritt/.test(r1.grund), r1.grund);
    await lauf({ ticket: 'sim-x', umsetzer: 'claude', einSchritt: true, cfg: CFG }, io);
    await lauf({ ticket: 'sim-x', umsetzer: 'claude', einSchritt: true, cfg: CFG }, io);
    erwarte(protokoll.map((p) => p.art).join(' ') === 'umsetzen review bewerten', protokoll.map((p) => p.art).join(' '));
  });

  await pruefe('Codex-Befund 1: Wechsel des Umsetzers bleibt beim Neustart erhalten, außer der Mensch wechselt zurück', async () => {
    let antworten = {};
    const bestaetige = async (text) => Object.entries(antworten).some(([muster, ja]) => text.includes(muster) && ja);
    const { io, protokoll } = attrappe({
      claude: (art, a, t) => { if (art === 'umsetzen') { t.kommentiere('claude', 'nicht meins'); t.setzeLabel('falscher-agent'); } },
      gemini: umsetzerFertig,
      codex: reviewer
    }, { bestaetige });
    antworten = { 'neu starten': true };
    await lauf({ ticket: 'sim-x', umsetzer: 'claude', einSchritt: true, cfg: CFG }, io);
    await lauf({ ticket: 'sim-x', umsetzer: 'claude', einSchritt: true, cfg: CFG }, io);
    antworten = { wechseln: false };
    await lauf({ ticket: 'sim-x', umsetzer: 'claude', einSchritt: true, cfg: CFG }, io);
    await lauf({ ticket: 'sim-x', umsetzer: 'claude', einSchritt: true, cfg: CFG }, io);
    const folge = protokoll.map((p) => `${p.agent}:${p.art}`).join(' ');
    erwarte(folge === 'claude:umsetzen gemini:umsetzen codex:review gemini:bewerten', folge);
  });

  await pruefe('Codex-Befund 2: Claude trotz Rolle -> nach Codex zusätzlich Gemini-Review (nur lesend), dann Bewertung', async () => {
    const { io, ticket, protokoll } = attrappe({
      claude: umsetzerFertig,
      codex: reviewer,
      gemini: () => ({ letzteNachricht: 'Bedienbarkeit: Knopf zu klein, view/x.js:3' })
    });
    await lauf({ ticket: 'sim-x', umsetzer: 'claude', trotzRolle: 'Gemini-Limit', cfg: CFG }, io);
    const folge = protokoll.map((p) => `${p.agent}:${p.art}`).join(' ');
    erwarte(folge === 'claude:umsetzen codex:review gemini:zusatzreview claude:bewerten', folge);
    erwarte(ticket.kommentare.some((k) => k.author === 'gemini' && k.text.startsWith('Bedienbarkeit')), 'Zusatz-Review fehlt am Ticket');
    const ohne = attrappe({ claude: umsetzerFertig, codex: reviewer });
    await lauf({ ticket: 'sim-x', umsetzer: 'claude', cfg: CFG }, ohne.io);
    erwarte(!ohne.protokoll.some((p) => p.art === 'zusatzreview'), 'Zusatz-Review ohne trotz Rolle');
  });

  await pruefe('Codex-Befund 3: Neustart nach zwei Ablehnungen bietet wieder den anderen an, --neu verwirft Sitzungen', async () => {
    const lehntAb = (art, a, t) => { t.kommentiere('x', 'nicht meins'); t.setzeLabel('falscher-agent'); };
    const { io, ticket, protokoll } = attrappe({ claude: lehntAb, gemini: lehntAb }, { bestaetige: async (text) => text.includes('neu starten') || text.includes('wechseln') });
    const r1 = await lauf({ ticket: 'sim-x', umsetzer: 'claude', cfg: CFG }, io);
    erwarte(/alle Umsetzer haben abgelehnt/.test(r1.grund), r1.grund);
    ticket.labels.delete('falscher-agent');
    protokoll.length = 0;
    await lauf({ ticket: 'sim-x', umsetzer: 'claude', cfg: CFG }, io);
    erwarte(protokoll.map((p) => p.agent).join(' ') === 'claude gemini', `Neustart: ${protokoll.map((p) => p.agent).join(' ')}`);
    erwarte(protokoll[0].sitzung === 'claude-sitzung', 'ohne --neu wird die Sitzung nicht fortgesetzt');
    ticket.labels.delete('falscher-agent');
    protokoll.length = 0;
    await lauf({ ticket: 'sim-x', umsetzer: 'claude', neu: true, cfg: CFG }, io);
    erwarte(protokoll.map((p) => p.agent).join(' ') === 'claude gemini', `--neu: ${protokoll.map((p) => p.agent).join(' ')}`);
    erwarte(protokoll[0].sitzung === undefined, `Sitzung trotz --neu: ${protokoll[0].sitzung}`);
  });

  await pruefe('Wächter: git commit/push und bd close/dolt push gesperrt, anderes geht durch', () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'orchestrate-'));
    const echt = path.join(tmp, 'echt');
    fs.mkdirSync(echt);
    for (const b of ['git', 'bd']) {
      fs.writeFileSync(path.join(echt, b), `#!/bin/sh\necho ECHT ${b} "$@"\n`);
      fs.chmodSync(path.join(echt, b), 0o755);
    }
    const basis = { ...process.env, PATH: `${echt}${path.delimiter}${process.env.PATH}` };
    const env = { ...basis, ...richteWaechterEin(path.join(tmp, 'w'), basis) };
    const run = (cmd, ...args) => spawnSync(cmd, args, { env, encoding: 'utf8' });
    const gesperrt = [['git', 'commit', '-m', 'x'], ['git', '-C', '.', 'push'], ['git', '-c', 'a=b', 'commit'],
      ['git', 'merge', 'feature'], ['git', 'rebase', 'main'], ['git', 'tag', 'v1'], ['git', 'tag', '-a', 'v1', '-m', 'x'],
      ['git', 'tag', 'tag'], ['git', 'tag', '-d', 'v1'], ['git', 'tag', '-l', '-d', 'v1'],
      ['git', 'cherry-pick', 'abc'], ['bd', 'close', 'sim-x'], ['bd', '--actor', 'claude', 'close', 'sim-x'],
      ['bd', '--db', '/x', 'dolt', 'push'], ['bd', 'update', 'sim-x', '--status', 'closed'],
      ['bd', 'update', 'sim-x', '--status=closed'], ['bd', 'update', 'sim-x', '-s', 'closed'],
      ['bd', 'update', 'sim-x', '-s=closed'], ['bd', 'update', 'sim-x', '-sclosed'], ['bd', 'dolt', 'push']];
    for (const [cmd, ...args] of gesperrt) {
      const r = run(cmd, ...args);
      erwarte(r.status === 1 && /Orchestrate-Skript/.test(r.stderr), `nicht gesperrt: ${cmd} ${args.join(' ')}`);
    }
    const frei = [['git', 'status'], ['git', 'diff'], ['git', '-C', '/anderes/repo', 'status'], ['git', '-c', 'core.pager=cat', 'log', '-1'],
      ['git', 'tag'], ['git', 'tag', '-l'], ['git', 'tag', '--list', 'v*'], ['git', 'tag', '--points-at', 'HEAD'],
      ['git', 'tag', '--contains', 'abc'], ['git', 'merge', '--abort'], ['git', 'rebase', '--abort'],
      ['bd', 'show', 'sim-x'], ['bd', 'list', '--status', 'closed'], ['bd', '--actor', 'claude', 'comments', 'add', 'sim-x', 'close'],
      ['bd', 'label', 'add', 'sim-x', 'review'], ['bd', 'update', 'sim-x', '--claim'], ['bd', 'update', 'sim-x', '-s', 'in_progress'], ['bd', 'dolt', 'pull']];
    for (const [cmd, ...args] of frei) {
      const r = run(cmd, ...args);
      erwarte(r.status === 0 && r.stdout.trim() === `ECHT ${cmd} ${args.join(' ')}`, `fälschlich gesperrt oder Argumente verändert: ${cmd} ${args.join(' ')} -> ${r.stdout.trim()}`);
    }
    fs.rmSync(tmp, { recursive: true, force: true });
  });

  await pruefe('Git-Hooks: Commit mit vollem git-Pfad im Lauf gesperrt, ohne ORCHESTRATE_LAUF erlaubt', () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'orchestrate-'));
    const repo = path.join(tmp, 'repo');
    fs.mkdirSync(repo);
    const gitEcht = spawnSync('sh', ['-c', 'command -v git'], { encoding: 'utf8' }).stdout.trim();
    const env = { ...process.env, ...richteWaechterEin(path.join(tmp, 'w'), process.env),
      GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t' };
    const git = (zusatz, ...args) => spawnSync(gitEcht, args, { cwd: repo, env: { ...env, ...zusatz }, encoding: 'utf8' });
    git({}, 'init', '-q');
    fs.writeFileSync(path.join(repo, 'a.txt'), 'a');
    git({}, 'add', 'a.txt');
    const imLauf = git({ ORCHESTRATE_LAUF: '1' }, 'commit', '-q', '-m', 'x');
    erwarte(imLauf.status !== 0 && /Orchestrate-Skript/.test(imLauf.stderr), `Commit im Lauf nicht gesperrt: ${imLauf.stderr}`);
    const ohne = git({}, 'commit', '-q', '-m', 'x');
    erwarte(ohne.status === 0, `Commit ohne Lauf gesperrt: ${ohne.stderr}`);
    spawnSync(gitEcht, ['init', '-q', '--bare', path.join(tmp, 'ziel.git')]);
    git({}, 'remote', 'add', 'ziel', path.join(tmp, 'ziel.git'));
    const pushImLauf = git({ ORCHESTRATE_LAUF: '1' }, 'push', '-q', 'ziel', 'HEAD:refs/heads/main');
    erwarte(pushImLauf.status !== 0 && /Orchestrate-Skript/.test(pushImLauf.stderr), `Push im Lauf nicht gesperrt: ${pushImLauf.stderr}`);
    const pushOhne = git({}, 'push', '-q', 'ziel', 'HEAD:refs/heads/main');
    erwarte(pushOhne.status === 0, `Push ohne Lauf gesperrt: ${pushOhne.stderr}`);
    fs.rmSync(tmp, { recursive: true, force: true });
  });

  await pruefe('Codex-Zweitreview 1: gestopptes Zusatz-Review wird beim Neustart nachgeholt, ohne zweites Codex-Review', async () => {
    let geminiKnapp = true;
    const { io, protokoll } = attrappe({
      claude: umsetzerFertig,
      codex: reviewer,
      gemini: () => ({ letzteNachricht: 'Bedienbarkeit ok' })
    }, { kontingent: async (agent) => (agent === 'gemini' && geminiKnapp ? { fuenfStundenFrei: 2, wocheFrei: 50 } : null) });
    const r1 = await lauf({ ticket: 'sim-x', umsetzer: 'claude', trotzRolle: 'Gemini-Limit', cfg: CFG }, io);
    erwarte(/Kontingent von gemini/.test(r1.grund), r1.grund);
    geminiKnapp = false;
    const r2 = await lauf({ ticket: 'sim-x', umsetzer: 'claude', cfg: CFG }, io);
    const folge = protokoll.map((p) => `${p.agent}:${p.art}`).join(' ');
    erwarte(folge === 'claude:umsetzen codex:review gemini:zusatzreview claude:bewerten', folge);
    erwarte(/wartet auf den Menschen/.test(r2.grund), r2.grund);
  });

  await pruefe('Review-Zählung: alle Reviews des Reviewers am Ticket, unabhängig vom Zeitstempel', () => {
    const kommentare = [
      { id: 'a', author: 'codex', created_at: '2026-01-01T00:00:00Z' },
      { id: 'b', author: 'codex', created_at: '2026-01-01T00:00:00Z' },
      { id: 'c', author: 'claude', created_at: '2026-01-01T00:00:00Z' }
    ];
    erwarte(anzahlReviews(kommentare, 'codex') === 2, 'falsch gezählt');
  });

  await pruefe('Verstoß: neuer Commit, Push/Tag oder geschlossenes Ticket nach einem Schritt hält an', async () => {
    const basis = { head: 'a', tags: 't', remotes: 'r', status: 'in_progress', fehler: [] };
    erwarte(pruefeVerstoss(basis, { ...basis }) === null, 'Fehlalarm');
    erwarte(/Commit/.test(pruefeVerstoss(basis, { ...basis, head: 'b' })), 'Commit nicht erkannt');
    erwarte(/Tag/.test(pruefeVerstoss(basis, { ...basis, tags: 't2' })), 'Tag nicht erkannt');
    erwarte(/Push/.test(pruefeVerstoss(basis, { ...basis, remotes: 'r2' })), 'Push nicht erkannt');
    erwarte(/nicht prüfbar/.test(pruefeVerstoss(basis, { ...basis, fehler: ['Remote origin: x'] })), 'Abfragefehler nicht gemeldet');
    erwarte(/geschlossen/.test(pruefeVerstoss(basis, { ...basis, status: 'closed' })), 'Schließen nicht erkannt');
    erwarte(pruefeVerstoss({ ...basis, status: 'open' }, basis) === null, 'Claim als Verstoß gemeldet');
    const { io, protokoll } = attrappe({ claude: (art, a, t) => { t.setzeLabel('review'); return { verstoss: 'neuer Commit' }; } });
    const r = await lauf({ ticket: 'sim-x', umsetzer: 'claude', cfg: CFG }, io);
    erwarte(protokoll.length === 1 && /Verstoß durch claude: neuer Commit/.test(r.grund), r.grund);
  });

  await pruefe('Codex-Zweitreview 2: API-Einstellungen bei Claude erkannt, Codex mit festen Abo-Vorgaben', () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'orchestrate-'));
    const home = path.join(tmp, 'home');
    const projekt = path.join(tmp, 'projekt');
    fs.mkdirSync(path.join(home, '.claude'), { recursive: true });
    fs.mkdirSync(path.join(home, '.codex'), { recursive: true });
    fs.mkdirSync(path.join(projekt, '.claude'), { recursive: true });
    erwarte(claudeEinstellungsFehler(projekt, home) === null, 'Fehlalarm ohne Einstellungen');
    fs.writeFileSync(path.join(projekt, '.claude', 'settings.json'), JSON.stringify({ env: { ANTHROPIC_API_KEY: 'x' } }));
    erwarte(/ANTHROPIC_API_KEY/.test(claudeEinstellungsFehler(projekt, home) ?? ''), 'env-Key im Projekt nicht erkannt');
    fs.writeFileSync(path.join(projekt, '.claude', 'settings.json'), JSON.stringify({ env: { FOO: '1' } }));
    fs.writeFileSync(path.join(home, '.claude', 'settings.json'), JSON.stringify({ apiKeyHelper: '/bin/key' }));
    erwarte(/apiKeyHelper/.test(claudeEinstellungsFehler(projekt, home) ?? ''), 'apiKeyHelper nicht erkannt');
    const codex = baueAufruf('codex', { cli: 'codex' }, { auftrag: 'a' }).args.join(' ');
    erwarte(codex.includes(CODEX_ABO.join(' ')) && /model_provider="openai"/.test(codex) && /forced_login_method="chatgpt"/.test(codex), `Codex ohne Abo-Vorgaben: ${codex}`);
    const claudeKey = werteAus('claude', JSON.stringify({ type: 'system', subtype: 'init', session_id: 's', apiKeySource: 'ANTHROPIC_API_KEY' }));
    erwarte(claudeKey.ausserhalbAbo, 'apiKeySource im Lauf nicht erkannt');
    fs.rmSync(tmp, { recursive: true, force: true });
  });

  await pruefe('Codex-Review 3: Ctrl+C während des Codex-Reviews startet kein Zusatz-Review mehr', async () => {
    let stopp = false;
    const { io, protokoll } = attrappe({
      claude: umsetzerFertig,
      codex: () => { stopp = true; return { letzteNachricht: 'Review: ok' }; },
      gemini: () => ({ letzteNachricht: 'Bedienbarkeit ok' })
    }, { stopGewuenscht: () => stopp });
    const r = await lauf({ ticket: 'sim-x', umsetzer: 'claude', trotzRolle: 'Gemini-Limit', cfg: CFG }, io);
    const folge = protokoll.map((p) => `${p.agent}:${p.art}`).join(' ');
    erwarte(folge === 'claude:umsetzen codex:review', folge);
    erwarte(/Ctrl\+C/.test(r.grund), r.grund);
  });

  await pruefe('Prüfung nach dem Schritt: Push zum Remote erkannt, git fetch kein Fehlalarm, Abfragefehler gemeldet', () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'orchestrate-'));
    const env = { ...process.env, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t' };
    const git = (cwd, ...args) => spawnSync('git', args, { cwd, env, encoding: 'utf8' });
    const ziel = path.join(tmp, 'ziel.git');
    const repo = path.join(tmp, 'repo');
    const anderer = path.join(tmp, 'anderer');
    git(tmp, 'init', '-q', '--bare', ziel);
    git(tmp, 'clone', '-q', ziel, repo);
    fs.writeFileSync(path.join(repo, 'a.txt'), 'a');
    git(repo, 'add', 'a.txt');
    git(repo, 'commit', '-q', '-m', 'a');
    git(repo, 'push', '-q', 'origin', 'HEAD:refs/heads/main');
    git(tmp, 'clone', '-q', ziel, anderer);
    const st = () => stand({ cwd: repo, env, ticketStatus: () => 'open' });
    let vorher = st();
    erwarte(vorher.fehler.length === 0, vorher.fehler.join('; '));
    fs.writeFileSync(path.join(anderer, 'b.txt'), 'b');
    git(anderer, 'add', 'b.txt');
    git(anderer, 'commit', '-q', '-m', 'b');
    git(anderer, 'push', '-q', 'origin', 'HEAD:refs/heads/main');
    vorher = st();
    git(repo, 'fetch', '-q');
    erwarte(pruefeVerstoss(vorher, st()) === null, `Fehlalarm nach fetch: ${pruefeVerstoss(vorher, st())}`);
    git(repo, 'push', '-q', 'origin', 'HEAD:refs/heads/zweig');
    erwarte(/Push/.test(pruefeVerstoss(vorher, st()) ?? ''), 'Push nicht erkannt');
    git(repo, 'remote', 'add', 'kaputt', path.join(tmp, 'gibtsnicht.git'));
    erwarte(/nicht prüfbar/.test(pruefeVerstoss(vorher, st()) ?? ''), 'Abfragefehler nicht gemeldet');
    fs.rmSync(tmp, { recursive: true, force: true });
  });

  await pruefe('Codex-Review 4/1: Label bedienbarkeit bei regulärer Umsetzung -> Codex, Gemini, Bewertung', async () => {
    const { io, ticket, protokoll } = attrappe({
      claude: (art, a, t) => {
        t.kommentiere('claude', `${art} erledigt`);
        if (art === 'umsetzen') { erwarte(/bedienbarkeit/.test(a), 'Auftrag nennt das Label nicht'); t.setzeLabel('review'); t.setzeLabel('bedienbarkeit'); }
      },
      codex: reviewer,
      gemini: () => ({ letzteNachricht: 'Bedienbarkeit ok' })
    });
    await lauf({ ticket: 'sim-x', umsetzer: 'claude', cfg: CFG }, io);
    const folge = protokoll.map((p) => `${p.agent}:${p.art}`).join(' ');
    erwarte(folge === 'claude:umsetzen codex:review gemini:zusatzreview claude:bewerten', folge);
    erwarte(!ticket.labels.has('bedienbarkeit'), 'Label bedienbarkeit nicht entfernt');
    erwarte(ticket.kommentare.some((k) => k.author === 'gemini' && /Bedienbarkeit ok/.test(k.text)), 'Gemini-Review fehlt');
  });

  await pruefe('Codex-Review 4/1: ohne Label bedienbarkeit kein Gemini-Review', async () => {
    const { io, protokoll } = attrappe({ claude: umsetzerFertig, codex: reviewer });
    await lauf({ ticket: 'sim-x', umsetzer: 'claude', cfg: CFG }, io);
    erwarte(!protokoll.some((p) => p.agent === 'gemini'), 'Gemini ohne Label aufgerufen');
  });

  await pruefe('Codex-Review 4/2: Neustart mit --trotz-rolle hebt alte Ablehnung auf, kein Wechsel-Angebot', async () => {
    const fragen = [];
    const { io, ticket, protokoll } = attrappe({ claude: umsetzerFertig, codex: reviewer },
      { bestaetige: async (text) => { fragen.push(text); return false; } });
    ticket.kommentare.push({ id: 'k0', author: 'claude', text: 'gehört zu Gemini' });
    ticket.labels.add('falscher-agent');
    await lauf({ ticket: 'sim-x', umsetzer: 'claude', trotzRolle: 'Gemini-Limit', cfg: CFG }, io);
    erwarte(!ticket.labels.has('falscher-agent'), 'Ablehnung nicht aufgehoben');
    erwarte(!fragen.some((f) => /neu starten/.test(f)), fragen.join(' | '));
    erwarte(protokoll[0]?.agent === 'claude' && protokoll[0]?.art === 'umsetzen', JSON.stringify(protokoll[0]));
  });

  await pruefe('Codex-Review 4/2: Neustart mit --trotz-rolle bei offener Frage zeigt die Frage, nicht den Skript-Vermerk', async () => {
    let gezeigt = '';
    const { io, ticket } = attrappe({}, { frage: async (text) => { gezeigt = text; return null; } });
    ticket.kommentare.push({ id: 'k0', author: 'claude', text: 'Welche Norm gilt hier?' });
    ticket.labels.add('frage');
    await lauf({ ticket: 'sim-x', umsetzer: 'claude', trotzRolle: 'Gemini-Limit', cfg: CFG }, io);
    erwarte(/Welche Norm/.test(gezeigt) && !/Orchestrate-Skript/.test(gezeigt), gezeigt);
  });

  await pruefe('Codex-Review 4 (sim-bwm): Vorprüfung schlägt fehl -> kein Agent gestartet', async () => {
    const { io, protokoll } = attrappe({ claude: umsetzerFertig }, { vorpruefung: async () => 'Stand nicht prüfbar (Remote x)' });
    const r = await lauf({ ticket: 'sim-x', umsetzer: 'claude', cfg: CFG }, io);
    erwarte(protokoll.length === 0, `${protokoll.length} Aufrufe`);
    erwarte(/nicht gestartet: Stand nicht prüfbar/.test(r.grund), r.grund);
  });

  await pruefe('Codex-Review sim-gdo: drei Reviews von Hand, erster Skriptlauf -> Rückfrage vor Review 4', async () => {
    const fragen = [];
    const { io, ticket, protokoll } = attrappe({ codex: reviewer },
      { bestaetige: async (text) => { fragen.push(text); return false; } });
    for (let i = 1; i <= 3; i += 1) ticket.kommentare.push({ id: `h${i}`, author: 'codex', text: `Review ${i}` });
    ticket.labels.add('review');
    const r = await lauf({ ticket: 'sim-x', umsetzer: 'claude', neu: true, cfg: CFG }, io);
    erwarte(protokoll.length === 0, `${protokoll.length} Aufrufe ohne Rückfrage`);
    erwarte(fragen.some((f) => /weiteres Review/.test(f)), fragen.join(' | '));
    erwarte(/nach 3 Reviews/.test(r.grund), r.grund);
  });

  await pruefe('Codex-Review 4 (sim-bwm): Push nur zum zweiten Push-Ziel von origin wird erkannt', () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'orchestrate-'));
    const env = { ...process.env, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t' };
    const git = (cwd, ...args) => spawnSync('git', args, { cwd, env, encoding: 'utf8' });
    const eins = path.join(tmp, 'eins.git');
    const zwei = path.join(tmp, 'zwei.git');
    const repo = path.join(tmp, 'repo');
    git(tmp, 'init', '-q', '--bare', eins);
    git(tmp, 'init', '-q', '--bare', zwei);
    git(tmp, 'clone', '-q', eins, repo);
    fs.writeFileSync(path.join(repo, 'a.txt'), 'a');
    git(repo, 'add', 'a.txt');
    git(repo, 'commit', '-q', '-m', 'a');
    git(repo, 'push', '-q', eins, 'HEAD:refs/heads/main');
    git(repo, 'push', '-q', zwei, 'HEAD:refs/heads/main');
    git(repo, 'remote', 'set-url', '--add', '--push', 'origin', eins);
    git(repo, 'remote', 'set-url', '--add', '--push', 'origin', zwei);
    const st = () => stand({ cwd: repo, env, ticketStatus: () => 'open' });
    const vorher = st();
    erwarte(vorher.fehler.length === 0, vorher.fehler.join('; '));
    git(repo, 'push', '-q', zwei, 'HEAD:refs/heads/neu');
    erwarte(/Push/.test(pruefeVerstoss(vorher, st()) ?? ''), 'Push zum zweiten Ziel nicht erkannt');
    fs.rmSync(tmp, { recursive: true, force: true });
  });

  await pruefe('Codex-Review 5/1: Antwort im Terminal, Antwortschritt stoppt -> Neustart setzt den Umsetzer fort', async () => {
    let kontingentLeer = false;
    const { io, ticket, protokoll } = attrappe({
      claude: (art, a, t) => { if (art === 'umsetzen') { t.kommentiere('claude', 'Welche Norm?'); t.setzeLabel('frage'); } else { t.kommentiere('claude', `${art} erledigt`); } }
    }, {
      frage: async () => 'DIN VDE 0100-600',
      kontingent: async () => (kontingentLeer ? { fuenfStundenFrei: 2, wocheFrei: 50 } : { fuenfStundenFrei: 80, wocheFrei: 80 }),
      bestaetige: async () => { kontingentLeer = true; return true; }
    });
    const r1 = await lauf({ ticket: 'sim-x', umsetzer: 'claude', einSchritt: true, cfg: CFG }, io);
    erwarte(/Kontingent/.test(r1.grund) && !ticket.labels.has('frage'), r1.grund);
    kontingentLeer = false;
    await lauf({ ticket: 'sim-x', umsetzer: 'claude', cfg: CFG }, io);
    const folge = protokoll.map((p) => `${p.agent}:${p.art}`).join(' ');
    erwarte(folge.startsWith('claude:umsetzen claude:antwort'), folge);
  });

  await pruefe('Codex-Review 5/1: Mensch antwortet direkt in Beads und entfernt frage -> Neustart setzt den Umsetzer fort', async () => {
    const { io, ticket, protokoll } = attrappe({
      claude: (art, a, t) => { if (art === 'umsetzen') { t.kommentiere('claude', 'Welche Norm?'); t.setzeLabel('frage'); } else { t.kommentiere('claude', `${art} erledigt`); } }
    }, { bestaetige: async () => false });
    const r1 = await lauf({ ticket: 'sim-x', umsetzer: 'claude', einSchritt: true, cfg: CFG }, io);
    erwarte(/nach einem Schritt/.test(r1.grund), r1.grund);
    ticket.kommentare.push({ id: 'm1', author: 'mensch', text: 'DIN VDE 0100-600' });
    ticket.labels.delete('frage');
    const r2 = await lauf({ ticket: 'sim-x', umsetzer: 'claude', cfg: CFG }, io);
    const folge = protokoll.map((p) => `${p.agent}:${p.art}`).join(' ');
    erwarte(folge === 'claude:umsetzen claude:antwort', `${folge} / ${r2.grund}`);
  });

  await pruefe('Codex-Review 5/2: Bewertung nennt Codex- und Gemini-Review, trotz Rolle plus bedienbarkeit entfernt das Label', async () => {
    const { io, ticket, protokoll } = attrappe({
      claude: (art, a, t) => { t.kommentiere('claude', `${art} erledigt`); if (art === 'umsetzen') { t.setzeLabel('review'); t.setzeLabel('bedienbarkeit'); } },
      codex: reviewer,
      gemini: () => ({ letzteNachricht: 'Bedienbarkeit ok' })
    });
    await lauf({ ticket: 'sim-x', umsetzer: 'claude', trotzRolle: 'Gemini-Limit', cfg: CFG }, io);
    const folge = protokoll.map((p) => `${p.agent}:${p.art}`).join(' ');
    erwarte(folge === 'claude:umsetzen codex:review gemini:zusatzreview claude:bewerten', folge);
    erwarte(!ticket.labels.has('bedienbarkeit'), 'Label bedienbarkeit bleibt stehen');
    const bewerten = protokoll.find((p) => p.art === 'bewerten').auftrag;
    erwarte(/codex und gemini/.test(bewerten) && /bedienbarkeit/.test(bewerten), bewerten);
  });

  await pruefe('Codex-Review 5/3 (sim-bwm): Vorprüfung schlägt fehl -> keine Kontingentabfrage (kein Mini-Aufruf)', async () => {
    let abfragen = 0;
    const { io, protokoll } = attrappe({ claude: umsetzerFertig }, {
      vorpruefung: async () => 'Stand nicht prüfbar (Remote forgejo)',
      kontingent: async () => { abfragen += 1; return { fuenfStundenFrei: 80, wocheFrei: 80 }; }
    });
    await lauf({ ticket: 'sim-x', umsetzer: 'claude', cfg: CFG }, io);
    erwarte(abfragen === 0 && protokoll.length === 0, `${abfragen} Kontingentabfragen, ${protokoll.length} Aufrufe`);
  });

  await pruefe('sim-e43: Reviewer bekommen Ticket und Kommentare im Auftrag, kein bd nötig', async () => {
    const { io, ticket, protokoll } = attrappe({
      claude: (art, a, t) => { t.kommentiere('claude', `${art} erledigt mit Merkmal-XY`); if (art === 'umsetzen') { t.setzeLabel('review'); t.setzeLabel('bedienbarkeit'); } },
      codex: reviewer,
      gemini: () => ({ letzteNachricht: 'Bedienbarkeit ok' })
    });
    ticket.kommentare.push({ id: 'k0', author: 'derk', text: 'Antwort des Menschen ABC' });
    ticket.beschreibung = 'Beschreibung mit Kennwort QRS';
    io.arbeitsstand = () => '--- git status\n M datei.js\n--- Diff mit Kennwort DIFF-777';
    await lauf({ ticket: 'sim-x', umsetzer: 'claude', cfg: CFG }, io);
    for (const art of ['review', 'zusatzreview']) {
      const a = protokoll.find((p) => p.art === art).auftrag;
      erwarte(/Antwort des Menschen ABC/.test(a) && /Merkmal-XY/.test(a) && /Kennwort QRS/.test(a) && /DIFF-777/.test(a), `${art}: ${a.slice(0, 300)}`);
      erwarte(/bd und git brauchst du nicht/.test(a) && !/bd show|bd comments|\(git status, git diff\)/.test(a), `${art} verlangt bd oder git`);
    }
    const zusatz = protokoll.find((p) => p.art === 'zusatzreview').auftrag;
    erwarte(/Review: alles gut/.test(zusatz), 'Zusatz-Review sieht das Codex-Review nicht');
    const review = protokoll.find((p) => p.art === 'review').auftrag;
    const satz = (t) => t.split('\n').filter((z) => /nur lesend|letzte Nachricht/.test(z)).join('|');
    erwarte(satz(review) === satz(zusatz), 'Review und Zusatz-Review haben verschiedene Regeln');
  });

  await pruefe('sim-c3h: Nur-Lesen je CLI im Adapter, ohne Shell-Befehle', () => {
    const agy = baueAufruf('gemini', { cli: 'agy' }, { auftrag: 'a', nurLesen: true }).args;
    erwarte(agy.join(' ').includes('--mode plan') && !agy.includes('--settings'), `agy: ${agy.join(' ')}`);
    const agyEingabe = JSON.parse(baueAufruf('gemini', { cli: 'agy' }, { auftrag: 'a', nurLesen: true }).eingabe);
    erwarte(agyEingabe.event === 'user' && /Shell-Befehle sind hier gesperrt/.test(agyEingabe.message.content), 'agy ohne Hinweis auf gesperrte Shell');
    const claude = baueAufruf('claude', { cli: 'claude', erlaubt: ['Bash', 'Edit'] }, { auftrag: 'a', nurLesen: true }).args;
    const i = claude.indexOf('--tools');
    erwarte(claude.join(' ').includes('--permission-mode plan') && claude[i + 1] === 'Read,Glob,Grep' && !claude.includes('--allowedTools'), `claude: ${claude.join(' ')}`);
    const codex = baueAufruf('codex', { cli: 'codex' }, { auftrag: 'a', nurLesen: true }).args.join(' ');
    erwarte(codex.includes('--sandbox read-only'), codex);
    const umsetzen = baueAufruf('gemini', { cli: 'agy' }, { auftrag: 'a' }).args.join(' ');
    erwarte(umsetzen.includes('--mode auto'), umsetzen);
  });

  await pruefe('sim-c3h: Reviewer nur mit CLI, die Nur-Lesen erzwingen kann, sonst Abbruch beim Start', () => {
    erwarte(pruefeLeseRollen(CFG).length === 0, pruefeLeseRollen(CFG).join('; '));
    const mitGrok = { ...CFG, reviewer: 'grok', agenten: { ...CFG.agenten, grok: { cli: 'grok', rolle: 'reviewer' } } };
    erwarte(/grok: CLI grok kann Nur-Lesen nicht erzwingen/.test(pruefeLeseRollen(mitGrok).join('; ')), pruefeLeseRollen(mitGrok).join('; '));
    const unbekannt = { ...CFG, zusatzReviewLabels: { x: { reviewer: 'niemand', wann: 'w' } } };
    erwarte(/niemand ist kein bekannter Agent/.test(pruefeLeseRollen(unbekannt).join('; ')), pruefeLeseRollen(unbekannt).join('; '));
  });

  await pruefe('sim-c3h: Arbeitsstand mit status, Übersicht, Diff; zu großer Diff ohne JSON mit Hinweis', () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'orchestrate-'));
    const env = { ...process.env, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t' };
    const git = (...args) => spawnSync('git', args, { cwd: tmp, env, encoding: 'utf8' });
    git('init', '-q');
    fs.writeFileSync(path.join(tmp, 'a.js'), 'alt\n');
    fs.writeFileSync(path.join(tmp, 'gross.json'), '[]\n');
    git('add', '.');
    git('commit', '-q', '-m', 'start');
    fs.writeFileSync(path.join(tmp, 'a.js'), 'neu-KENNWORT\n');
    fs.writeFileSync(path.join(tmp, 'neu.txt'), 'x\n');
    let t = arbeitsstandText(tmp, env);
    erwarte(/M a\.js/.test(t) && /\?\? neu\.txt/.test(t) && /neu-KENNWORT/.test(t) && /1 file changed/.test(t), t);
    fs.writeFileSync(path.join(tmp, 'gross.json'), JSON.stringify(Array.from({ length: 30000 }, (_, i) => `eintrag-${i}`), null, 1));
    t = arbeitsstandText(tmp, env);
    erwarte(/ohne \*\.json/.test(t) && /neu-KENNWORT/.test(t) && !/eintrag-29999/.test(t), t.slice(0, 500));
    fs.rmSync(tmp, { recursive: true, force: true });
  });

  await pruefe('sim-2qw: git pull aus der Konfiguration klappt mit offenen Änderungen, Überschneidung gibt klare Meldung', () => {
    const vorher = JSON.parse(fs.readFileSync(path.join(PROJEKT_ROOT, 'orchestrate.config.json'), 'utf8')).vorher;
    const pull = vorher.filter((b) => b[0] === 'git' && b[1] === 'pull');
    erwarte(pull.length === 1, JSON.stringify(vorher));
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'orchestrate-'));
    const env = { ...process.env, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t' };
    const git = (cwd, ...args) => spawnSync('git', args, { cwd, env, encoding: 'utf8' });
    const ziel = path.join(tmp, 'ziel.git');
    const repo = path.join(tmp, 'repo');
    const anderer = path.join(tmp, 'anderer');
    git(tmp, 'init', '-q', '--bare', '-b', 'main', ziel);
    git(tmp, 'clone', '-q', ziel, repo);
    git(repo, 'config', 'pull.rebase', 'true');
    for (const d of ['a.txt', 'b.txt']) fs.writeFileSync(path.join(repo, d), 'eins\n');
    git(repo, 'add', '.');
    git(repo, 'commit', '-q', '-m', 'start');
    git(repo, 'push', '-q', 'origin', 'HEAD:main');
    git(repo, 'branch', '-q', '--set-upstream-to', 'origin/main');
    git(tmp, 'clone', '-q', ziel, anderer);
    fs.writeFileSync(path.join(anderer, 'b.txt'), 'zwei\n');
    git(anderer, 'commit', '-q', '-am', 'b');
    git(anderer, 'push', '-q', 'origin', 'HEAD:main');
    fs.writeFileSync(path.join(repo, 'a.txt'), 'offen\n');
    fuehreBefehleAus(pull, repo, env, () => {});
    erwarte(fs.readFileSync(path.join(repo, 'b.txt'), 'utf8') === 'zwei\n', 'nicht vorgespult');
    erwarte(fs.readFileSync(path.join(repo, 'a.txt'), 'utf8') === 'offen\n', 'offene Änderung verloren');
    fs.writeFileSync(path.join(anderer, 'a.txt'), 'remote\n');
    git(anderer, 'commit', '-q', '-am', 'a');
    git(anderer, 'push', '-q', 'origin', 'HEAD:main');
    let meldung = '';
    try { fuehreBefehleAus(pull, repo, env, () => {}); } catch (err) { meldung = err.message; }
    erwarte(/'git pull --ff-only --no-rebase' ist gescheitert/.test(meldung), `keine klare Meldung: ${meldung}`);
    erwarte(fs.readFileSync(path.join(repo, 'a.txt'), 'utf8') === 'offen\n', 'offene Änderung bei Überschneidung verloren');
    fs.rmSync(tmp, { recursive: true, force: true });
  });

  await pruefe('sim-c3h Review 1: Auftrag geht bei allen CLIs über stdin, nicht als Argument; 300 KB kommen an', async () => {
    const auftrag = `AUFTRAG-${'x'.repeat(300000)}`;
    for (const [name, agent] of [['claude', { cli: 'claude' }], ['codex', { cli: 'codex' }], ['gemini', { cli: 'agy' }]]) {
      for (const nurLesen of [false, true]) {
        const a = baueAufruf(name, agent, { auftrag, nurLesen });
        erwarte(!a.args.some((x) => x.includes('AUFTRAG-')), `${name}: Auftrag im Argument`);
        erwarte(a.eingabe.includes('AUFTRAG-'), `${name}: Auftrag fehlt in der Eingabe`);
      }
    }
    const p = starteProzess({ befehl: process.execPath, args: ['-e', "let n=0;process.stdin.on('data',d=>n+=d.length).on('end',()=>console.log(n))"], eingabe: auftrag });
    const r = await p.ergebnis;
    erwarte(r.code === 0 && Number(r.stdout.trim()) === auftrag.length, `angekommen: ${r.stdout} von ${auftrag.length}, Code ${r.code}`);
  });

  await pruefe('sim-c3h: Auswertung agy stream-json mit Antwort, Sitzung, Tokens und abgelehnten Aktionen', () => {
    const gut = [
      { event: 'init', conversation_id: 'c1', init: { model: 'g' } },
      { event: 'result', result: { conversation_id: 'c1', status: 'SUCCESS', response: 'Review-Text', usage: { input_tokens: 10, output_tokens: 5, total_tokens: 15 } } }
    ].map((o) => JSON.stringify(o)).join('\n');
    const e = werteAus('agy', gut);
    erwarte(e.sitzung === 'c1' && e.letzteNachricht === 'Review-Text' && JSON.stringify(e.tokens) === JSON.stringify({ neu: 10, cache: 0, ausgabe: 5 }) && !e.hinweis, JSON.stringify(e));
    const abgelehnt = JSON.stringify({ event: 'result', result: { conversation_id: 'c2', status: 'SUCCESS', response: '', denied_actions: [{ action: 'command', display_name: 'Bash' }] } });
    erwarte(/abgelehnt: Bash/.test(werteAus('agy', abgelehnt).hinweis ?? ''), 'Ablehnung nicht gemeldet');
  });

  await pruefe('sim-c3h Review 2: Arbeitsstand nicht lesbar -> kein Review, klare Meldung; beide Kürzungs-Hinweise bleiben', async () => {
    const kaputt = () => { throw new Error("Arbeitsstand für das Review nicht lesbar: 'git diff HEAD' ist gescheitert (bad revision)"); };
    const { io, ticket, protokoll } = attrappe({ codex: reviewer }, { arbeitsstand: kaputt });
    ticket.labels.add('review');
    const r = await lauf({ ticket: 'sim-x', umsetzer: 'claude', cfg: CFG }, io);
    erwarte(protokoll.length === 0 && /nicht lesbar: 'git diff HEAD'/.test(r.grund), `${protokoll.length} Aufrufe, ${r.grund}`);
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'orchestrate-'));
    let meldung = '';
    try { arbeitsstandText(tmp, process.env); } catch (err) { meldung = err.message; }
    erwarte(/nicht lesbar: 'git diff HEAD' ist gescheitert/.test(meldung), meldung);
    const env = { ...process.env, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t' };
    const git = (...args) => spawnSync('git', args, { cwd: tmp, env, encoding: 'utf8' });
    git('init', '-q');
    fs.writeFileSync(path.join(tmp, 'a.js'), 'alt\n');
    fs.writeFileSync(path.join(tmp, 'b.json'), '[]\n');
    git('add', '.');
    git('commit', '-q', '-m', 'start');
    fs.writeFileSync(path.join(tmp, 'a.js'), Array.from({ length: 20000 }, (_, i) => `zeile-${i}`).join('\n'));
    fs.writeFileSync(path.join(tmp, 'b.json'), JSON.stringify(Array.from({ length: 20000 }, (_, i) => i)));
    const text = arbeitsstandText(tmp, env);
    erwarte(/ohne \*\.json/.test(text) && /abgeschnitten/.test(text), text.split('\n').find((z) => z.startsWith('--- Diff')));
    fs.rmSync(tmp, { recursive: true, force: true });
  });

  await pruefe('sim-c3h Review 2: agy mit status ERROR und Teilantwort -> Stopp vor dem Ticketkommentar', async () => {
    const teil = JSON.stringify({ event: 'result', result: { conversation_id: 'c3', status: 'ERROR', error: 'Abbruch', response: 'Prüfe noch …' } });
    const e = werteAus('agy', teil);
    erwarte(e.fehlgeschlagen && /Abbruch/.test(e.hinweis) && e.letzteNachricht === 'Prüfe noch …', JSON.stringify(e));
    for (const art of ['review', 'zusatzreview']) {
      const { io, ticket, protokoll } = attrappe({
        claude: (a, auftrag, t) => { t.kommentiere('claude', `${a} erledigt`); if (a === 'umsetzen') { t.setzeLabel('review'); t.setzeLabel('bedienbarkeit'); } },
        codex: () => (art === 'review' ? { ...e, code: 0 } : { letzteNachricht: 'Review: ok' }),
        gemini: () => ({ ...e, code: 0 })
      });
      const r = await lauf({ ticket: 'sim-x', umsetzer: 'claude', cfg: CFG }, io);
      const schreiber = art === 'review' ? 'codex' : 'gemini';
      erwarte(/abgebrochenen Lauf: Abbruch/.test(r.grund), `${art}: ${r.grund}`);
      erwarte(!ticket.kommentare.some((k) => k.author === schreiber), `${art}: Teilantwort ans Ticket geschrieben`);
      erwarte(protokoll.at(-1).agent === schreiber, `${art}: danach noch ${protokoll.at(-1).agent}`);
    }
  });

  await pruefe('sim-eik: bereinigte Umgebung entfernt Wächter, Hooks und Sperre, andere Variablen bleiben', () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'orchestrate-'));
    const globalCfg = path.join(tmp, 'gitconfig');
    fs.writeFileSync(globalCfg, '');
    const basis = { ...process.env, GIT_CONFIG_COUNT: '1', GIT_CONFIG_KEY_0: 'user.name', GIT_CONFIG_VALUE_0: 'x',
      GIT_CONFIG_GLOBAL: globalCfg, EIGEN: 'bleibt' };
    const imLauf = { ...basis, ...richteWaechterEin(path.join(tmp, 'w'), basis), ORCHESTRATE_LAUF: '1' };
    const sauber = umgebungOhneWaechter(imLauf);
    erwarte(!('ORCHESTRATE_LAUF' in sauber), 'ORCHESTRATE_LAUF noch gesetzt');
    erwarte(!Object.keys(sauber).some((k) => k === 'GIT_CONFIG_COUNT' || /^GIT_CONFIG_(KEY|VALUE)_\d+$/.test(k)), 'GIT_CONFIG_COUNT/KEY_n/VALUE_n noch gesetzt');
    erwarte(sauber.GIT_CONFIG_GLOBAL === globalCfg, 'GIT_CONFIG_GLOBAL entfernt');
    erwarte(!sauber.PATH.split(path.delimiter).includes(path.join(tmp, 'w', 'bin')), 'Wächter-Ordner noch im PATH');
    erwarte(sauber.PATH === process.env.PATH, `PATH verändert: ${sauber.PATH}`);
    erwarte(sauber.EIGEN === 'bleibt', 'eigene Variable entfernt');
    const repo = path.join(tmp, 'repo');
    fs.mkdirSync(repo);
    const git = (...args) => spawnSync('git', args, { cwd: repo, encoding: 'utf8',
      env: { ...sauber, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t' } });
    git('init', '-q');
    fs.writeFileSync(path.join(repo, 'a.txt'), 'a');
    git('add', 'a.txt');
    const commit = git('commit', '-q', '-m', 'x');
    erwarte(commit.status === 0, `Commit in bereinigter Umgebung gesperrt: ${commit.stderr}`);
    fs.rmSync(tmp, { recursive: true, force: true });
  });

  await pruefe('Sperre: aus einem Agenten heraus (ORCHESTRATE_LAUF gesetzt) bricht das Skript ab', () => {
    const r = spawnSync('node', [path.join(PROJEKT_ROOT, 'tools', 'orchestrate.js'), 'sim-x', '--umsetzer', 'claude'], { env: { ...process.env, ORCHESTRATE_LAUF: '1' }, encoding: 'utf8' });
    erwarte(r.status === 2 && /Nur der Mensch/.test(r.stderr), `Status ${r.status}: ${r.stderr}`);
  });

  durchgelaufen = true;
  if (!alleBestanden) process.exit(1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
