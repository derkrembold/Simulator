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

// git status, Übersicht und Diff des Arbeitsordners für die Reviewer. Ist der
// Diff zu groß, ohne *.json (erzeugte Daten), notfalls gekürzt, jeweils mit
// Hinweis. Neue, noch nicht versionierte Dateien nennt git status.
const DIFF_GRENZE = 150000;
function arbeitsstandText(cwd, env) {
  const git = (...args) => {
    const r = spawnSync('git', args, { cwd, env, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
    if (r.error || r.status !== 0) {
      const grund = r.error ? r.error.message : String(r.stderr || `Code ${r.status}`).trim().split('\n')[0];
      throw new Error(`Arbeitsstand für das Review nicht lesbar: 'git ${args.join(' ')}' ist gescheitert (${grund})`);
    }
    return r.stdout;
  };
  let diff = git('diff', 'HEAD');
  const hinweise = [];
  if (diff.length > DIFF_GRENZE) {
    diff = git('diff', 'HEAD', '--', '.', ':(exclude)*.json');
    hinweise.push('ohne *.json (zu groß), diese Dateien bei Bedarf selbst lesen');
  }
  if (diff.length > DIFF_GRENZE) {
    diff = diff.slice(0, DIFF_GRENZE);
    hinweise.push(`nach ${DIFF_GRENZE} Zeichen abgeschnitten, den Rest der geänderten Dateien selbst lesen`);
  }
  return [
    '--- git status',
    git('status', '--short').trimEnd(),
    '--- Übersicht (git diff HEAD --stat)',
    git('diff', 'HEAD', '--stat').trimEnd(),
    `--- Diff${hinweise.length ? ` (${hinweise.join('; ')})` : ''}`,
    diff.trimEnd(),
    '--- Ende des Arbeitsstands. Neue Dateien (?? in git status) sind nicht im Diff, bei Bedarf selbst lesen.'
  ].join('\n');
}

module.exports = { fuehreBefehleAus, arbeitsstandText };
