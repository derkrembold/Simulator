// Wächter für die Agenten im Orchestrate-Skript: Commit, Push und Schließen bleiben
// dem Menschen vorbehalten, egal was ein Agent darf oder fragt.
// 1. Ein Ordner vorn im PATH enthält Wächter-Skripte `git` und `bd` (Regeln
//    siehe unten). Alles andere reichen sie an das echte Programm weiter.
// 2. Git-Hooks über die Umgebung (core.hooksPath per GIT_CONFIG_*): pre-commit
//    und pre-push brechen ab, solange ORCHESTRATE_LAUF gesetzt ist. Sie greifen
//    auch bei git mit vollem Pfad und reichen sonst an vorhandene Hooks weiter.
// Beides lässt sich umgehen (voller Pfad plus --no-verify, bd mit vollem
// Pfad). Deshalb prüft das Skript nach jedem Schritt zusätzlich, ob sich
// Commit, Tags, die Stände der eingetragenen Remotes oder der Ticketstatus
// geändert haben (pruefeVerstoss), und hält dann an.

const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

// Beide Wächter bestimmen das Unterkommando auf einer Kopie der Argumente
// (die Argumente selbst gehen unverändert an das echte Programm) und
// überspringen dabei globale Optionen samt Wert.
//
// git: gesperrt sind Befehle, die Commits oder Tags anlegen oder etwas nach
// außen schicken: commit, push, cherry-pick, revert, am, merge und rebase
// (außer --abort), tag (außer Auflisten: ohne Tag-Namen oder mit -l/--list,
// ohne ändernde Optionen). Geprüft werden nur die Argumente hinter dem
// Unterkommando. Alles andere geht durch.
const WAECHTER_GIT = (echt) => `#!/bin/sh
# Wächter des Orchestrate-Skripts: Commits, Tags und Push sind dem Menschen vorbehalten.
sub=""; ueberspringe=0; name=0; liste=0; abbruch=0; aendernd=0
for a in "$@"; do
  if [ "$ueberspringe" = 1 ]; then ueberspringe=0; continue; fi
  if [ -z "$sub" ]; then
    case "$a" in
      -C|-c|--git-dir|--work-tree|--namespace|--config-env) ueberspringe=1 ;;
      -*) ;;
      *) sub="$a" ;;
    esac
  else
    case "$a" in
      -l|--list) liste=1 ;;
      --abort) abbruch=1 ;;
      -a|-s|-m|-d|-f|-u|-F|-e|--annotate|--sign|--delete|--force|--edit|--message*|--file*|--local-user*) aendernd=1 ;;
      --points-at|--contains|--no-contains|--merged|--no-merged|--sort|--format|--column) ueberspringe=1 ;;
      -*) ;;
      *) name=1 ;;
    esac
  fi
done
sperre() { echo "Orchestrate-Skript: 'git $sub' ist dem Menschen vorbehalten." >&2; exit 1; }
case "$sub" in
  commit|push|cherry-pick|revert|am) sperre ;;
  merge|rebase) [ "$abbruch" = 1 ] || sperre ;;
  tag)
    [ "$aendernd" = 1 ] && sperre
    [ "$liste" = 1 ] || [ "$name" = 0 ] || sperre ;;
esac
exec "${echt}" "$@"
`;

// bd: gesperrt sind close, reopen, delete, update mit Status closed (auch als
// -s closed, -s=closed, -sclosed, --status=closed) und dolt push.
const WAECHTER_BD = (echt) => `#!/bin/sh
# Wächter des Orchestrate-Skripts: Tickets schließen und bd dolt push sind dem Menschen vorbehalten.
sub=""; nach=""; status=""; ueberspringe=0; statuswert=0
for a in "$@"; do
  if [ "$statuswert" = 1 ]; then status="$a"; statuswert=0; continue; fi
  if [ "$ueberspringe" = 1 ]; then ueberspringe=0; continue; fi
  case "$a" in
    --actor|--database|--db|-C|--directory|--dolt-auto-commit|--mem-profile|--cpu-profile) ueberspringe=1 ;;
    --status|-s) statuswert=1 ;;
    --status=*) status="\${a#--status=}" ;;
    -s=*) status="\${a#-s=}" ;;
    -s*) status="\${a#-s}" ;;
    -*) ;;
    *) if [ -z "$sub" ]; then sub="$a"; elif [ -z "$nach" ]; then nach="$a"; fi ;;
  esac
done
sperre() { echo "Orchestrate-Skript: $1 ist dem Menschen vorbehalten." >&2; exit 1; }
case "$sub" in
  close|reopen|delete) sperre "'bd $sub'" ;;
  update|edit) [ "$status" = "closed" ] && sperre "Tickets schließen" ;;
  dolt) [ "$nach" = "push" ] && sperre "'bd dolt push'" ;;
esac
exec "${echt}" "$@"
`;

// Hook: im Lauf abbrechen, sonst an den Hook des Repos weiterreichen.
const HOOK = (name) => `#!/bin/sh
if [ -n "$ORCHESTRATE_LAUF" ]; then
  echo "Orchestrate-Skript: ${name} im Lauf gesperrt, Commit und Push macht der Mensch." >&2
  exit 1
fi
eigen="$(git rev-parse --git-dir 2>/dev/null)/hooks/${name}"
[ -x "$eigen" ] && exec "$eigen" "$@"
exit 0
`;

function finde(befehl, env) {
  return execFileSync('sh', ['-c', `command -v ${befehl}`], { env, encoding: 'utf8' }).trim();
}

// Legt Wächter und Hooks unter `ordner` an und liefert die Umgebung, mit der
// ein Agent gestartet wird.
function richteWaechterEin(ordner, env) {
  const bin = path.join(ordner, 'bin');
  const hooks = path.join(ordner, 'hooks');
  fs.mkdirSync(bin, { recursive: true });
  fs.mkdirSync(hooks, { recursive: true });
  const schreibe = (datei, inhalt) => { fs.writeFileSync(datei, inhalt); fs.chmodSync(datei, 0o755); };
  schreibe(path.join(bin, 'git'), WAECHTER_GIT(finde('git', env)));
  schreibe(path.join(bin, 'bd'), WAECHTER_BD(finde('bd', env)));
  for (const name of ['pre-commit', 'pre-push']) schreibe(path.join(hooks, name), HOOK(name));

  const anzahl = Number(env.GIT_CONFIG_COUNT) || 0;
  return {
    PATH: `${bin}${path.delimiter}${env.PATH}`,
    GIT_CONFIG_COUNT: String(anzahl + 1),
    [`GIT_CONFIG_KEY_${anzahl}`]: 'core.hooksPath',
    [`GIT_CONFIG_VALUE_${anzahl}`]: hooks
  };
}

// Stand vor und nach einem Agenten-Schritt: aktueller Commit, lokale Tags,
// die Stände aller eingetragenen Ziele (Fetch- und Push-URLs) beim Server
// (git ls-remote, damit ein git fetch keinen Fehlalarm auslöst) und der
// Ticketstatus. `env` ohne
// Wächter, damit das echte git antwortet. Ein Push an eine nicht eingetragene
// URL ist so nicht erkennbar (siehe docs/ARCHITEKTUR.md, Schutzgrenze).
function stand({ cwd, env, ticketStatus }) {
  const fehler = [];
  const git = (args, wofuer) => {
    try {
      return execFileSync('git', args, { cwd, env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 60000 }).trim();
    } catch (err) {
      fehler.push(`${wofuer}: ${String(err.stderr || err.message).split('\n')[0]}`);
      return '';
    }
  };
  const remotes = git(['remote'], 'Remotes').split('\n').filter(Boolean);
  // Jedes Ziel eines Remotes: die Fetch-URL und alle Push-URLs (origin kann
  // z.B. GitHub und Forgejo zugleich beschreiben).
  const ziele = (r) => [...new Set([
    git(['remote', 'get-url', r], `Remote ${r}`),
    ...git(['remote', 'get-url', '--push', '--all', r], `Remote ${r}`).split('\n')
  ].filter(Boolean))];
  let status = null;
  try { status = ticketStatus(); } catch (err) { fehler.push(`Ticketstatus: ${err.message.split('\n')[0]}`); }
  return {
    head: git(['rev-parse', 'HEAD'], 'HEAD'),
    tags: git(['for-each-ref', '--format=%(refname) %(objectname)', 'refs/tags'], 'Tags'),
    remotes: remotes.flatMap((r) => ziele(r)).map((url) => `${url}\n${git(['ls-remote', '--heads', '--tags', url], `Remote ${url}`)}`).join('\n'),
    status,
    fehler
  };
}

function pruefeVerstoss(vorher, nachher) {
  const fehler = [...(vorher.fehler ?? []), ...(nachher.fehler ?? [])];
  if (fehler.length) return `Stand nicht prüfbar (${fehler.join('; ')})`;
  const verstoesse = [];
  if (vorher.head !== nachher.head) verstoesse.push('neuer Commit');
  if (vorher.tags !== nachher.tags) verstoesse.push('Tag geändert');
  if (vorher.remotes !== nachher.remotes) verstoesse.push('Push zu einem Remote');
  if (nachher.status === 'closed' && vorher.status !== 'closed') verstoesse.push('Ticket geschlossen');
  return verstoesse.length ? verstoesse.join(', ') : null;
}

module.exports = { richteWaechterEin, stand, pruefeVerstoss };
