// Abo-Prüfung und Restkontingent der drei CLIs, ohne Modellaufruf, wo das
// geht. Claude gibt sein Kontingent nur bei einem Lauf aus. Den letzten Wert
// merkt sich das Skript deshalb in einer Datei.

const { execFileSync, spawn, spawnSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { codexKontingent, CODEX_ABO } = require('./agenten.js');

function lauf(befehl, args, env, cwd) {
  return execFileSync(befehl, args, { env, cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 30000 });
}

// Einstellungen, mit denen Claude Code statt des Abos einen API-Key oder einen
// anderen Anbieter nutzen würde (env in settings.json, apiKeyHelper). Die CLI
// liest sie beim Start selbst, das Entfernen aus der Umgebung reicht dafür
// nicht.
const CLAUDE_FREMDANBIETER = /API_KEY|AUTH_TOKEN|BASE_URL|USE_BEDROCK|USE_VERTEX|USE_FOUNDRY/;

function claudeEinstellungsFehler(cwd, home) {
  const dateien = [
    path.join(home, '.claude', 'settings.json'),
    path.join(home, '.claude', 'settings.local.json'),
    path.join(cwd, '.claude', 'settings.json'),
    path.join(cwd, '.claude', 'settings.local.json'),
    '/etc/claude-code/managed-settings.json'
  ];
  for (const datei of dateien) {
    let inhalt;
    try { inhalt = JSON.parse(fs.readFileSync(datei, 'utf8')); } catch { continue; }
    if (inhalt.apiKeyHelper) return `${datei} setzt apiKeyHelper`;
    const treffer = Object.keys(inhalt.env ?? {}).find((k) => CLAUDE_FREMDANBIETER.test(k));
    if (treffer) return `${datei} setzt ${treffer}`;
  }
  return null;
}

// Liefert null, wenn der Agent über das Abo angemeldet ist, sonst den Grund.
// `cwd` ist der Projektordner, weil die CLIs dort Projekteinstellungen lesen.
function aboFehler(agent, env, cwd = process.cwd(), home = os.homedir()) {
  try {
    if (agent.cli === 'claude') {
      const einstellung = claudeEinstellungsFehler(cwd, home);
      if (einstellung) return einstellung;
      const status = JSON.parse(lauf(agent.befehl ?? 'claude', ['auth', 'status'], env, cwd));
      return status.loggedIn && status.authMethod === 'claude.ai' ? null : `Anmeldung ${status.authMethod ?? 'keine'} statt claude.ai`;
    }
    if (agent.cli === 'codex') {
      // Mit denselben Vorgaben wie beim Aufruf (CODEX_ABO), damit eine
      // config.toml im Projekt nichts anderes wählen kann. codex login status
      // schreibt seine Meldung nach stderr.
      const r = spawnSync(agent.befehl ?? 'codex', [...CODEX_ABO, 'login', 'status'], { env, cwd, encoding: 'utf8', timeout: 30000 });
      const text = `${r.stdout ?? ''}${r.stderr ?? ''}`;
      return r.status === 0 && /^Logged in using ChatGPT\b/m.test(text) ? null : `Anmeldung: ${text.trim() || `Exit-Code ${r.status}`}`;
    }
    if (agent.cli === 'agy') {
      const text = lauf(agent.befehl ?? 'agy', ['usage'], env, cwd);
      return /Limit Remaining/.test(text) ? null : 'agy usage liefert kein Abo-Kontingent';
    }
  } catch (err) {
    return `Prüfung fehlgeschlagen: ${err.message.split('\n')[0]}`;
  }
  return `unbekannte CLI ${agent.cli}`;
}

// agy usage: Zeilen "Gemini Models<TAB>Weekly Limit Remaining<TAB>94%<TAB>...".
function parseAgyUsage(text, gruppe = 'Gemini Models') {
  const kontingent = { fuenfStundenFrei: null, wocheFrei: null };
  for (const zeile of text.split('\n')) {
    const teile = zeile.split('\t').map((t) => t.trim());
    if (teile[0] !== gruppe) continue;
    const prozent = parseInt(teile[2], 10);
    if (/Weekly/.test(teile[1])) kontingent.wocheFrei = prozent;
    if (/Five Hour/.test(teile[1])) kontingent.fuenfStundenFrei = prozent;
  }
  return kontingent;
}

// Codex: app-server, nur die Lese-Methode account/rateLimits/read.
function codexAbfrage(befehl, env) {
  return new Promise((resolve) => {
    const p = spawn(befehl, [...CODEX_ABO, 'app-server'], { env, stdio: ['pipe', 'pipe', 'ignore'] });
    let puffer = '';
    const ende = (wert) => { clearTimeout(timer); p.kill(); resolve(wert); };
    const timer = setTimeout(() => ende(null), 20000);
    const sende = (o) => p.stdin.write(JSON.stringify(o) + '\n');
    p.on('error', () => ende(null));
    p.stdout.on('data', (d) => {
      puffer += d;
      let i;
      while ((i = puffer.indexOf('\n')) >= 0) {
        const zeile = puffer.slice(0, i);
        puffer = puffer.slice(i + 1);
        let m;
        try { m = JSON.parse(zeile); } catch { continue; }
        if (m.id === 1) {
          sende({ method: 'initialized' });
          sende({ id: 2, method: 'account/rateLimits/read' });
        }
        if (m.id === 2) {
          const limits = m.result?.rateLimits;
          ende(limits ? codexKontingent(limits) : null);
        }
      }
    });
    sende({ id: 1, method: 'initialize', params: { clientInfo: { name: 'orchestrate', version: '1' } } });
  });
}

function erstelleKontingent({ zustandOrdner, env, claudeMiniAufruf }) {
  const claudeDatei = path.join(zustandOrdner, 'claude_kontingent.json');
  return {
    merkeClaude(kontingent) {
      fs.mkdirSync(zustandOrdner, { recursive: true });
      fs.writeFileSync(claudeDatei, JSON.stringify({ zeit: Date.now(), kontingent }));
    },
    async frage(agent, { maxAlterMs = 60 * 60 * 1000 } = {}) {
      if (agent.cli === 'agy') {
        try { return parseAgyUsage(lauf(agent.befehl ?? 'agy', ['usage'], env)); } catch { return null; }
      }
      if (agent.cli === 'codex') return codexAbfrage(agent.befehl ?? 'codex', env);
      if (agent.cli === 'claude') {
        try {
          const gemerkt = JSON.parse(fs.readFileSync(claudeDatei, 'utf8'));
          if (Date.now() - gemerkt.zeit < maxAlterMs) return gemerkt.kontingent;
        } catch { /* noch kein Wert gemerkt */ }
        if (!claudeMiniAufruf) return null;
        const kontingent = await claudeMiniAufruf();
        if (kontingent) this.merkeClaude(kontingent);
        return kontingent;
      }
      return null;
    }
  };
}

module.exports = { aboFehler, claudeEinstellungsFehler, parseAgyUsage, erstelleKontingent };
