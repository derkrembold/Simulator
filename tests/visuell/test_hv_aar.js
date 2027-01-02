// Messungen am Stromkreis im AAR der Hauptverteilung (sim-q8h.14,
// docs/KONZEPT.md "Hauptverteilung"): testcase_15 mit SLS, HLAK, RCD1 und LS1
// im AAR und einer Steckdose. Spannung, Zi, Zs, RCD-Auslösung und Prüftaste an
// der Steckdose, Zuordnung über den LS, Riso nach dem Freischalten über den
// SLS und eine Leitung je HLAK-Schraube (Entscheidung Mensch an sim-q8h.14),
// Messen je Schraubenspalte der HLAK (sim-q8h.20).
// Aufruf: node tests/visuell/test_hv_aar.js

const path = require('path');
const messgeraet = require('../../tools/messgeraet_steuerung.js');

let alleBestanden = true;

async function pruefe(name, fn) {
  try {
    await fn();
    console.log(`${name}: PASS`);
  } catch (err) {
    console.log(`${name}: FAIL – ${err.message}`);
    alleBestanden = false;
  }
}

function erwarteGleich(ist, soll, was) {
  if (JSON.stringify(ist) !== JSON.stringify(soll)) throw new Error(`${was}: erwartet ${JSON.stringify(soll)}, ist ${JSON.stringify(ist)}`);
}

const TESTCASE = 'testcase_15';
const anlage = require(path.join(__dirname, TESTCASE, 'anlage.json'));
const sk1 = anlage.hutschienen[0].gruppen[0].stromkreise[0];
const dosenNetz = (f) => sk1.leitung.adern.find((a) => a.funktion === f).netz;
const dose = (f) => ({ endstelle: '0-0', netz: dosenNetz(f) });

const flaeche = (ctx, funktion, seite = 'abgang', spalte = 'links') =>
  ctx.page.locator(`#schaltkasten [data-hlak-seite="${seite}"][data-hlak-spalte="${spalte}"][data-bauteil="HLAK_${funktion}"]`);

const nurZahl = (text) => String(text ?? '').replace(/^[^\d>]*:/, '').replace(/[a-zA-ZΩµ%]+$/, '').trim();
const zahl = (text) => parseFloat(nurZahl(text).replace(',', '.'));

async function spannung(ctx, schwarz, blau, gruen) {
  await messgeraet.drehknopfAufModus(ctx, 'V~');
  for (const ziel of [schwarz, blau, gruen]) await messgeraet.messspitzeSetzen(ctx, ziel);
  return [await messgeraet.leseWert(ctx, 'uln'), await messgeraet.leseWert(ctx, 'ulpe'), await messgeraet.leseWert(ctx, 'unpe')].map(zahl);
}

const spannungAnDose = (ctx) => spannung(ctx, dose('L1'), dose('N'), dose('PE'));
const spannungAmHlakAbgang = (ctx) => spannung(ctx, flaeche(ctx, 'L1'), flaeche(ctx, 'N'), flaeche(ctx, 'PE'));

async function impedanz(ctx, modus) {
  await messgeraet.drehknopfAufModus(ctx, modus);
  await messgeraet.messspitzeSetzen(ctx, dose('L1'));
  await messgeraet.messspitzeSetzen(ctx, dose('N'));
  if (modus === 'ZS') await messgeraet.messspitzeSetzen(ctx, dose('PE'));
  await messgeraet.testDruecken(ctx);
  return zahl(await messgeraet.leseWert(ctx, 'hauptmesswert'));
}

async function offeneHebel(ctx) {
  return ctx.page.evaluate(() => [...document.querySelectorAll('#schaltkasten svg g[data-schalter]')]
    .filter((g) => g.querySelector('g').getAttribute('transform') !== null).map((g) => g.getAttribute('data-schalter')));
}

// Testumgebung, optional mit Fehlerwiderständen { netz: ohm } in der Fehlertabelle.
async function neueUmgebung(fehler = {}) {
  const ctx = await messgeraet.starteTestUmgebung(TESTCASE);
  if (Object.keys(fehler).length > 0) {
    await ctx.page.route('**/graph.json', async (route) => {
      const graph = await (await route.fetch()).json();
      Object.assign(graph.fehlertabelle, fehler);
      await route.fulfill({ json: graph });
    });
    await ctx.page.reload();
    await ctx.page.waitForSelector('#schraubendreher svg');
    await ctx.page.getByText('ON/OFF', { exact: true }).click();
  }
  return ctx;
}

(async () => {
  await pruefe('Zählerschrank zeigt RCD1, LS1, die Reihenklemmen von SK1 und die Steckdose', async () => {
    const ctx = await neueUmgebung();
    const vorhanden = await ctx.page.evaluate(() => ['RCD1', 'LS1', 'Reihenklemme_L_SK1', 'Reihenklemme_N_SK1', 'Reihenklemme_PE_SK1']
      .filter((b) => document.querySelector(`#schaltkasten [data-bauteil="${b}"]`)));
    erwarteGleich(vorhanden, ['RCD1', 'LS1', 'Reihenklemme_L_SK1', 'Reihenklemme_N_SK1', 'Reihenklemme_PE_SK1'], 'Bauteile');
    erwarteGleich(await ctx.page.locator('#steckdosen [data-endstelle="0-0"]').count(), 1, 'Steckdose');
    await ctx.schliessen();
  });

  await pruefe('Spannung an der Steckdose L-N / L-PE / N-PE: 230 V / 230 V / 0 V', async () => {
    const ctx = await neueUmgebung();
    erwarteGleich(await spannungAnDose(ctx), [230, 230, 0], 'Steckdose');
    await ctx.schliessen();
  });

  await pruefe('Zi und Zs an der Steckdose ohne Fehler = Vorimpedanz 0,25 Ω', async () => {
    for (const modus of ['ZI', 'ZS']) {
      const ctx = await neueUmgebung();
      erwarteGleich(await impedanz(ctx, modus), 0.25, modus);
      await ctx.schliessen();
    }
  });

  await pruefe('Fehlerwiderstand 0,3 Ω auf der Leitung HLAK-RCD (N14) erhöht Zi an der Steckdose, nicht Zi und Zs an der Hauptleitung zur UV', async () => {
    const ctx = await neueUmgebung({ N14: 0.3 });
    erwarteGleich(await impedanz(ctx, 'ZI'), 0.55, 'Steckdose');
    await ctx.schliessen();
    const ctx2 = await neueUmgebung({ N14: 0.3 });
    await messgeraet.drehknopfAufModus(ctx2, 'ZI');
    await messgeraet.messspitzeSetzen(ctx2, flaeche(ctx2, 'L1'));
    await messgeraet.messspitzeSetzen(ctx2, flaeche(ctx2, 'N'));
    await messgeraet.testDruecken(ctx2);
    erwarteGleich(zahl(await messgeraet.leseWert(ctx2, 'hauptmesswert')), 0.25, 'HLAK-Abgang Zi');
    await ctx2.schliessen();
    const ctx3 = await neueUmgebung({ N14: 0.3 });
    await messgeraet.drehknopfAufModus(ctx3, 'ZS');
    for (const f of ['L1', 'N', 'PE']) await messgeraet.messspitzeSetzen(ctx3, flaeche(ctx3, f));
    await messgeraet.testDruecken(ctx3);
    erwarteGleich(zahl(await messgeraet.leseWert(ctx3, 'hauptmesswert')), 0.25, 'HLAK-Abgang Zs');
    await ctx3.schliessen();
  });

  await pruefe('FI/RCD an der Steckdose: Auslösewerte von RCD1, nur RCD1 schaltet ab, Steckdose danach spannungsfrei', async () => {
    const ctx = await neueUmgebung();
    await messgeraet.drehknopfAufModus(ctx, 'FI/RCD');
    for (const f of ['L1', 'N', 'PE']) await messgeraet.messspitzeSetzen(ctx, dose(f));
    await messgeraet.testDruecken(ctx);
    erwarteGleich([await messgeraet.leseWert(ctx, 'hauptmesswert'), await messgeraet.leseWert(ctx, 't')], ['I:19,0mA', 't:24,0ms'], 'Anzeige');
    erwarteGleich(await offeneHebel(ctx), ['RCD1'], 'offene Hebel');
    await ctx.schliessen();
    const ctx2 = await neueUmgebung();
    await messgeraet.hebelSchalten(ctx2, 'RCD1');
    erwarteGleich((await spannungAnDose(ctx2))[0], 0, 'Steckdose bei offenem RCD1');
    await ctx2.schliessen();
  });

  await pruefe('Prüftaste RCD1 löst aus', async () => {
    const ctx = await neueUmgebung();
    erwarteGleich(await messgeraet.pruefTasteDruecken(ctx, 'RCD1'), true, 'RCD1 ausgelöst');
    await ctx.schliessen();
  });

  await pruefe('Zuordnung: LS1 aus, Steckdose 0 V, HLAK-Abgang zur UV weiter 230 V', async () => {
    const ctx = await neueUmgebung();
    await messgeraet.hebelSchalten(ctx, 'LS1');
    erwarteGleich((await spannungAnDose(ctx))[0], 0, 'Steckdose');
    await ctx.schliessen();
    const ctx2 = await neueUmgebung();
    await messgeraet.hebelSchalten(ctx2, 'LS1');
    erwarteGleich((await spannungAmHlakAbgang(ctx2))[0], 230, 'HLAK-Abgang');
    await ctx2.schliessen();
  });

  // Riso L-N an der Steckdose: mit Spannung rote Ampel (linke Lampe), nach
  // dem Freischalten ein Messwert.
  async function risoAnDose(ctx) {
    await messgeraet.drehknopfAufModus(ctx, 'RISO');
    for (const f of ['L1', 'N', 'PE']) await messgeraet.messspitzeSetzen(ctx, dose(f));
    await messgeraet.testDruecken(ctx);
    const [links] = await messgeraet.leseWert(ctx, 'ampel');
    return { wert: nurZahl(await messgeraet.leseWert(ctx, 'hauptmesswert')), rot: links === '#ff3b30' };
  }

  await pruefe('Riso L-N an der Steckdose: mit SLS ein rot, alle drei SLS-Pole aus >999 MΩ', async () => {
    const ctx = await neueUmgebung();
    erwarteGleich((await risoAnDose(ctx)).rot, true, 'Ampel rot bei eingeschaltetem SLS');
    await ctx.schliessen();
    const ctx2 = await neueUmgebung();
    for (const pol of ['SLS_L1', 'SLS_L2', 'SLS_L3']) await messgeraet.hebelSchalten(ctx2, pol);
    erwarteGleich(await risoAnDose(ctx2), { wert: '>999', rot: false }, 'freigeschaltet');
    await ctx2.schliessen();
  });

  await pruefe('HLAK: wirksam nur die äußeren Reihen (e1/e2 Eingang, a3 zur UV, a4 zum RCD), mittlere Reihen Attrappen', async () => {
    const ctx = await neueUmgebung();
    const netze = await ctx.page.evaluate(() => [...document.querySelectorAll('#schaltkasten [data-hlak-klemme="HLAK_L1"] circle[data-schraube]')]
      .map((c) => `${c.getAttribute('data-schraube')}:${c.getAttribute('data-attrappe') ? 'attrappe' : c.getAttribute('data-netz') ?? '-'}`));
    erwarteGleich(netze, ['e1:N1', 'e2:-', 'e3:attrappe', 'e4:attrappe', 'a1:attrappe', 'a2:attrappe', 'a3:N2', 'a4:N14'], 'Schrauben HLAK_L1');
    await ctx.schliessen();
  });

  await pruefe('HLAK: gelöste Schraube a4 (Abgang zum RCD) macht die Steckdose spannungsfrei, der Abgang zur UV bleibt', async () => {
    const ctx = await neueUmgebung();
    await messgeraet.schraubeSchalten(ctx, 'HLAK_L1', 'N14');
    erwarteGleich((await spannungAnDose(ctx))[0], 0, 'Steckdose');
    await ctx.schliessen();
    const ctx2 = await neueUmgebung();
    await messgeraet.schraubeSchalten(ctx2, 'HLAK_L1', 'N14');
    erwarteGleich((await spannungAmHlakAbgang(ctx2))[0], 230, 'HLAK-Abgang');
    await ctx2.schliessen();
  });

  await pruefe('HLAK: gelöste Schraube a3 (Hauptleitung zur UV) lässt die Steckdose unter Spannung, freie Schraube e2 ohne Wirkung', async () => {
    const ctx = await neueUmgebung();
    await messgeraet.schraubeSchalten(ctx, 'HLAK_L1', 'N2');
    erwarteGleich((await spannungAnDose(ctx))[0], 230, 'Steckdose nach a3');
    await ctx.schliessen();
    const ctx2 = await neueUmgebung();
    await ctx2.page.locator('#schraubendreher svg').click();
    await ctx2.page.locator('#schaltkasten [data-bauteil="HLAK_L1"][data-schraube="e2"]').click();
    erwarteGleich((await spannungAnDose(ctx2))[0], 230, 'Steckdose nach e2');
    erwarteGleich((await spannungAmHlakAbgang(ctx2))[0], 230, 'HLAK-Abgang nach e2');
    await ctx2.schliessen();
  });

  // Messfläche je Schraubenspalte (sim-q8h.20): die Spitzen an L1, N und PE
  // derselben Seite und Spalte.
  const spannungAnHlak = (ctx, seite, spalte) =>
    spannung(ctx, flaeche(ctx, 'L1', seite, spalte), flaeche(ctx, 'N', seite, spalte), flaeche(ctx, 'PE', seite, spalte));

  await pruefe('HLAK: freie Schraube e2 misst das Potential der Klemme (230 V / 230 V / 0 V)', async () => {
    const ctx = await neueUmgebung();
    erwarteGleich(await spannungAnHlak(ctx, 'eingang', 'rechts'), [230, 230, 0], 'e2');
    await ctx.schliessen();
  });

  await pruefe('HLAK: gelöste Schraube e1 macht e2, a3, a4 und die Steckdose spannungsfrei', async () => {
    for (const [was, messen] of [
      ['e2', (ctx) => spannungAnHlak(ctx, 'eingang', 'rechts')],
      ['a3', (ctx) => spannungAnHlak(ctx, 'abgang', 'links')],
      ['a4', (ctx) => spannungAnHlak(ctx, 'abgang', 'rechts')],
      ['Steckdose', spannungAnDose]
    ]) {
      const ctx = await neueUmgebung();
      await messgeraet.schraubeSchalten(ctx, 'HLAK_L1', 'N1');
      erwarteGleich((await messen(ctx))[0], 0, `${was} nach gelöstem e1`);
      await ctx.schliessen();
    }
  });

  await pruefe('HLAK: Messen an a4 – 230 V, an gelöstem a4 keine Messspitze, a3 bleibt unter Spannung', async () => {
    const ctx = await neueUmgebung();
    erwarteGleich(await spannungAnHlak(ctx, 'abgang', 'rechts'), [230, 230, 0], 'a4');
    await ctx.schliessen();
    // Eine gelöste Schraube hat keinen Kontakt: die Spitze lässt sich dort
    // nicht setzen (controller/app.js, wie überall).
    const ctx2 = await neueUmgebung();
    await messgeraet.schraubeSchalten(ctx2, 'HLAK_L1', 'N14');
    await messgeraet.drehknopfAufModus(ctx2, 'V~');
    await flaeche(ctx2, 'L1', 'abgang', 'rechts').click();
    erwarteGleich((await messgeraet.platzierteMessspitzen(ctx2)).schwarz, null, 'Messspitze an gelöstem a4');
    await ctx2.schliessen();
    const ctx3 = await neueUmgebung();
    await messgeraet.schraubeSchalten(ctx3, 'HLAK_L1', 'N14');
    erwarteGleich((await spannungAnHlak(ctx3, 'abgang', 'links'))[0], 230, 'a3 nach gelöstem a4');
    await ctx3.schliessen();
  });

  await pruefe('HLAK: Messspitzen-Ziel mit hlakSpalte rechts trifft a4 (bei gelöstem a3 weiter 230 V)', async () => {
    // Bei gelöstem a3 lässt sich links keine Spitze setzen; 230 V gibt es nur,
    // wenn das Ziel wirklich die rechte Fläche (a4) trifft.
    const ctx = await neueUmgebung();
    const ziel = (f) => ({ bauteil: `HLAK_${f}`, hlakSeite: 'abgang', hlakSpalte: 'rechts' });
    await messgeraet.schraubeSchalten(ctx, 'HLAK_L1', 'N2');
    erwarteGleich((await spannung(ctx, ziel('L1'), ziel('N'), ziel('PE')))[0], 230, 'a4 per Ziel');
    erwarteGleich((await messgeraet.platzierteMessspitzen(ctx)).schwarz, 'N14', 'schwarze Spitze auf a4');
    await ctx.schliessen();
  });

  await pruefe('HLAK: Attrappe a1 lässt sich mit dem Schraubendreher nicht lösen (kein weißer Kreis)', async () => {
    const ctx = await neueUmgebung();
    await ctx.page.locator('#schraubendreher svg').click();
    await ctx.page.locator('#schaltkasten [data-hlak-klemme="HLAK_L1"] circle[data-schraube="a1"]').click();
    const weisseKreise = await ctx.page.evaluate(() => [...document.querySelectorAll('#schaltkasten [data-hlak-klemme="HLAK_L1"] circle')]
      .filter((c) => c.getAttribute('fill') === '#ffffff').length);
    erwarteGleich(weisseKreise, 0, 'gelöste Schrauben an HLAK_L1');
    await ctx.schliessen();
  });

  await pruefe('HLAK-Popup je Schraube bei ausgeschaltetem Messgerät: a3/a4 zeigen je ihre Leitung, freie Schraube e2 kein Popup', async () => {
    const ctx = await neueUmgebung();
    await ctx.page.getByText('ON/OFF', { exact: true }).click();
    await flaeche(ctx, 'L1', 'abgang', 'links').click();
    const zeilenLinks = await ctx.page.evaluate(() => [...document.querySelectorAll('.popup span')].map((e) => e.textContent).filter((t) => t.includes('mm²')));
    erwarteGleich(zeilenLinks, ['16 mm² · braun · NYM-J'], 'Popup links (a3)');
    await flaeche(ctx, 'L1', 'abgang', 'rechts').click();
    const zeilenRechts = await ctx.page.evaluate(() => [...document.querySelectorAll('.popup span')].map((e) => e.textContent).filter((t) => t.includes('mm²')));
    erwarteGleich(zeilenRechts, ['10 mm² · braun · H07V-U'], 'Popup rechts (a4)');
    await flaeche(ctx, 'L1', 'eingang', 'rechts').click();
    const popupSichtbar = await ctx.page.evaluate(() => getComputedStyle(document.querySelector('.popup')).display !== 'none');
    erwarteGleich(popupSichtbar, false, 'kein Popup an freier Schraube e2');
    await ctx.schliessen();
  });

  await messgeraet.beendeTestUmgebungen();
  process.exit(alleBestanden ? 0 : 1);
})();
