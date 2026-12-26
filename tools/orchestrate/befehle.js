// Befehle vor und nach einem Lauf (orchestrate.config.json: vorher, nachher).
// Scheitert einer, nennt die Meldung den Befehl und seine Fehlerausgabe, damit
// der Mensch weiß, was er klären muss.

const { spawnSync } = require('child_process');

function fuehreBefehleAus(befehle, cwd, env, melde = console.log) {
  for (const [befehl, ...args] of befehle ?? []) {
    const zeile = [befehl, ...args].join(' ');
    melde(`  $ ${zeile}`);
    const r = spawnSync(befehl, args, { cwd, env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
    const ausgabe = `${r.stdout ?? ''}${r.stderr ?? ''}`.trim();
    if (ausgabe) melde(ausgabe.split('\n').map((z) => `    ${z}`).join('\n'));
    if (r.error || r.status !== 0) {
      const grund = r.error ? r.error.message : `Code ${r.status}`;
      throw new Error(`'${zeile}' ist gescheitert (${grund}). Bitte im Projektordner klären und das Skript neu starten.`);
    }
  }
}

module.exports = { fuehreBefehleAus };
