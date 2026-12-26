// Zugriff auf Beads (bd) für das Orchestrate-Skript. Jeder Aufruf läuft mit der
// Kennung (BEADS_ACTOR) dessen, für den geschrieben wird.

const { execFileSync } = require('child_process');

function erstelleBeads({ befehl = 'bd', cwd, env = process.env } = {}) {
  function bd(args, actor) {
    return execFileSync(befehl, args, {
      cwd,
      env: actor ? { ...env, BEADS_ACTOR: actor } : env,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe']
    });
  }

  return {
    zeige(id) {
      const daten = JSON.parse(bd(['show', id, '--json']));
      const ticket = Array.isArray(daten) ? daten[0] : daten;
      return { id: ticket.id, titel: ticket.title, beschreibung: ticket.description ?? '', status: ticket.status, labels: ticket.labels ?? [] };
    },
    kommentare(id) {
      return JSON.parse(bd(['comments', id, '--json']) || '[]');
    },
    kommentiere(id, text, actor) {
      bd(['comments', 'add', id, text], actor);
    },
    labelEntfernen(id, label, actor) {
      bd(['label', 'remove', id, label], actor);
    }
  };
}

module.exports = { erstelleBeads };
