// Erzeugt die Referenzbilder tests/visuell/testcase_NN/anlage.svg neu (sim-7xl).
// Gerendert wird mit demselben Code wie die Prüfung in tests/visuell/run_tests.js.
//
// Aufruf:
//   node tools/referenzbilder.js                      alle Testcases neu erzeugen
//   node tools/referenzbilder.js testcase_11 ...       nur diese Testcases
//   node tools/referenzbilder.js --pruefen [...]       nichts schreiben, nur Abweichungen melden (Exit 1 bei Abweichung)
//   node tools/referenzbilder.js --vergleich <ordner> [...]
//                                                      zusätzlich je geändertem Testcase <name>_vorher.png und
//                                                      <name>_nachher.png in <ordner> (Abnahme durch den Menschen)
//
// Je Testcase steht in der Ausgabe "neu", "geändert" oder "unverändert".

const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');
const { starteServer, renderTestcase, normalisiere, TESTCASE_ORDNER } = require('../tests/visuell/run_tests.js');

function alleTestcases() {
  return fs.readdirSync(TESTCASE_ORDNER, { withFileTypes: true })
    .filter((e) => e.isDirectory() && /^testcase_\d+$/.test(e.name))
    .map((e) => e.name)
    .sort();
}

// Ein SVG-Text als PNG (doppelte Auflösung), für den Vorher-/Nachher-Vergleich.
async function alsPng(browser, svgText, zielPfad) {
  const page = await browser.newPage({ deviceScaleFactor: 2 });
  await page.setContent(`<!DOCTYPE html><html><body style="margin:0">${svgText}</body></html>`);
  await page.locator('svg').first().screenshot({ path: zielPfad });
  await page.close();
}

// Rendert die Testcases und vergleicht mit der eingecheckten anlage.svg.
// `schreiben` = anlage.svg überschreiben, `vergleich` = Ordner für PNGs oder null.
// Liefert [{ testcase, status: 'neu' | 'geändert' | 'unverändert' }].
async function rendereReferenzbilder(testcases, { schreiben = true, vergleich = null } = {}) {
  const server = await starteServer();
  const browser = await chromium.launch();
  const page = await browser.newPage();
  const ergebnisse = [];
  try {
    if (vergleich) fs.mkdirSync(vergleich, { recursive: true });
    for (const testcase of testcases) {
      const referenzPfad = path.join(TESTCASE_ORDNER, testcase, 'anlage.svg');
      if (!fs.existsSync(path.join(TESTCASE_ORDNER, testcase, 'anlage.json'))) throw new Error(`${testcase}: keine anlage.json`);
      const neu = await renderTestcase(page, server.address().port, testcase);
      const alt = fs.existsSync(referenzPfad) ? fs.readFileSync(referenzPfad, 'utf8') : null;
      const status = alt === null ? 'neu' : normalisiere(alt) === normalisiere(neu) ? 'unverändert' : 'geändert';
      if (vergleich && status !== 'unverändert') {
        if (alt !== null) await alsPng(browser, alt, path.join(vergleich, `${testcase}_vorher.png`));
        await alsPng(browser, neu, path.join(vergleich, `${testcase}_nachher.png`));
      }
      if (schreiben && status !== 'unverändert') fs.writeFileSync(referenzPfad, neu);
      ergebnisse.push({ testcase, status });
    }
  } finally {
    await browser.close();
    server.close();
  }
  return ergebnisse;
}

// Liest die Kommandozeile: { pruefen, vergleich (Ordner oder null), testcases }.
// Der Ordner hinter --vergleich ist kein Testcase-Name. Ohne Namen alle Testcases.
function leseArgumente(argumente) {
  const pruefen = argumente.includes('--pruefen');
  const vergleichIndex = argumente.indexOf('--vergleich');
  let vergleich = null;
  if (vergleichIndex >= 0) {
    const ordner = argumente[vergleichIndex + 1];
    if (!ordner || ordner.startsWith('--')) throw new Error('--vergleich braucht einen Ordner, z.B. --vergleich /tmp/referenzbilder');
    vergleich = path.resolve(ordner);
  }
  const namen = argumente.filter((a, i) => !a.startsWith('--') && !(vergleichIndex >= 0 && i === vergleichIndex + 1));
  const unbekannt = argumente.filter((a) => a.startsWith('--') && !['--pruefen', '--vergleich'].includes(a));
  if (unbekannt.length > 0) throw new Error(`Unbekannte Option: ${unbekannt.join(', ')}`);
  return { pruefen, vergleich, testcases: namen.length > 0 ? namen : alleTestcases() };
}

async function main() {
  let optionen;
  try {
    optionen = leseArgumente(process.argv.slice(2));
  } catch (err) {
    console.error(err.message);
    process.exit(1);
  }
  const { pruefen, vergleich, testcases } = optionen;

  const ergebnisse = await rendereReferenzbilder(testcases, { schreiben: !pruefen, vergleich });
  for (const { testcase, status } of ergebnisse) console.log(`${testcase}: ${status}`);
  const geaendert = ergebnisse.filter((e) => e.status !== 'unverändert');
  if (pruefen) {
    console.log(geaendert.length === 0 ? 'Alle Referenzbilder aktuell.' : `${geaendert.length} Referenzbild(er) weichen ab, nichts geschrieben.`);
    process.exit(geaendert.length === 0 ? 0 : 1);
  }
  if (geaendert.length > 0) {
    console.log(`${geaendert.length} Referenzbild(er) geschrieben. Vor dem Commit dem Menschen Vorher/Nachher zeigen (AGENTS.md, Projektregeln).`);
  }
  if (vergleich) console.log(`Vorher-/Nachher-Bilder: ${vergleich}`);
}

module.exports = { rendereReferenzbilder, alleTestcases, leseArgumente };

if (require.main === module) {
  main().catch((e) => { console.error(e); process.exit(1); });
}
