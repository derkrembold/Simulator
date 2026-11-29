// Tests für die Kommandozeile von tools/referenzbilder.js (sim-7xl, Review
// Codex): welche Testcases gerendert werden und wohin die Vergleichsbilder
// gehen. Ohne Browser. Aufruf: node tests/visuell/test_referenzbilder.js

const path = require('path');
const { leseArgumente, alleTestcases } = require('../../tools/referenzbilder.js');

let alleBestanden = true;

function pruefe(name, fn) {
  try {
    fn();
    console.log(`${name}: PASS`);
  } catch (err) {
    console.log(`${name}: FAIL – ${err.message}`);
    alleBestanden = false;
  }
}

function erwarteGleich(ist, soll, was) {
  if (JSON.stringify(ist) !== JSON.stringify(soll)) throw new Error(`${was}: erwartet ${JSON.stringify(soll)}, ist ${JSON.stringify(ist)}`);
}

pruefe('Ein Name ohne Optionen: nur dieser Testcase', () => {
  erwarteGleich(leseArgumente(['testcase_11']).testcases, ['testcase_11'], 'testcases');
});

pruefe('Mehrere Namen: alle genannten, in dieser Reihenfolge', () => {
  erwarteGleich(leseArgumente(['testcase_01', 'testcase_02']).testcases, ['testcase_01', 'testcase_02'], 'testcases');
});

pruefe('Name vor und nach --pruefen: nur die Namen, nichts schreiben', () => {
  const a = leseArgumente(['testcase_01', '--pruefen', 'testcase_03']);
  erwarteGleich([a.testcases, a.pruefen, a.vergleich], [['testcase_01', 'testcase_03'], true, null], 'Optionen');
});

pruefe('--vergleich: der Ordner ist kein Testcase, Namen davor und danach bleiben', () => {
  const a = leseArgumente(['testcase_01', '--vergleich', 'abnahme', 'testcase_02']);
  erwarteGleich([a.testcases, a.vergleich], [['testcase_01', 'testcase_02'], path.resolve('abnahme')], 'Optionen');
});

pruefe('Ohne Namen: alle Testcases', () => {
  erwarteGleich(leseArgumente(['--pruefen']).testcases, alleTestcases(), 'testcases');
  if (alleTestcases().length < 2) throw new Error('weniger als zwei Testcases gefunden');
});

pruefe('--vergleich ohne Ordner und unbekannte Option: Fehler', () => {
  for (const argumente of [['--vergleich'], ['--vergleich', '--pruefen'], ['--schreiben']]) {
    let fehler = null;
    try { leseArgumente(argumente); } catch (err) { fehler = err.message; }
    if (!fehler) throw new Error(`kein Fehler bei ${JSON.stringify(argumente)}`);
  }
});

process.exit(alleBestanden ? 0 : 1);
