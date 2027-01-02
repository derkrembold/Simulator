// Messungen an den HLAK der Hauptverteilung (sim-q8h.3, sim-q8h.7,
// docs/KONZEPT.md "Hauptverteilung"): testcase_14 mit dem SLS im NAR und den
// fünf HLAK im AAR. Spannung, Drehfeld, Zi und Zs an der Abgangsseite
// (Hauptleitung zur UV), Einfluss eines Fehlerwiderstands und einer gelösten
// Eingangsschraube, Schalten der drei SLS-Pole und Freischalten für Riso.
// Aufruf: node tests/visuell/test_hv_hlak.js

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
  if (ist !== soll) throw new Error(`${was}: erwartet ${JSON.stringify(soll)}, ist ${JSON.stringify(ist)}`);
}

const TESTCASE = 'testcase_14';

// Messfläche einer Seite (eingang/abgang, linke Spalte) einer HLAK-Klemme.
const flaeche = (ctx, funktion, seite, spalte = 'links') =>
  ctx.page.locator(`#schaltkasten [data-hlak-seite="${seite}"][data-hlak-spalte="${spalte}"][data-bauteil="HLAK_${funktion}"]`);

// Testumgebung, optional mit Fehlerwiderständen { netz: ohm } in der Fehlertabelle.
async function umgebung(fehler = {}) {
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

const nurZahl = (text) => String(text ?? '').replace(/^[^\d>]*:/, '').replace(/[a-zA-ZΩµ%]+$/, '').trim();
const zahl = (text) => parseFloat(nurZahl(text).replace(',', '.'));

async function spannung(ctx, schwarz, blau, gruen) {
  await messgeraet.drehknopfAufModus(ctx, 'V~');
  await messgeraet.messspitzeSetzen(ctx, schwarz);
  await messgeraet.messspitzeSetzen(ctx, blau);
  await messgeraet.messspitzeSetzen(ctx, gruen);
  return {
    uln: await messgeraet.leseWert(ctx, 'uln'),
    ulpe: await messgeraet.leseWert(ctx, 'ulpe'),
    unpe: await messgeraet.leseWert(ctx, 'unpe')
  };
}

async function zi(ctx, l, seite = 'abgang') {
  await messgeraet.drehknopfAufModus(ctx, 'ZI');
  await messgeraet.messspitzeSetzen(ctx, flaeche(ctx, l, seite));
  await messgeraet.messspitzeSetzen(ctx, flaeche(ctx, 'N', seite));
  await messgeraet.testDruecken(ctx);
  return messgeraet.leseWert(ctx, 'hauptmesswert');
}

async function zs(ctx, l, seite = 'abgang') {
  await messgeraet.drehknopfAufModus(ctx, 'ZS');
  // Reihenfolge der Messspitzen: schwarz (L), blau (N), grün (PE).
  await messgeraet.messspitzeSetzen(ctx, flaeche(ctx, l, seite));
  await messgeraet.messspitzeSetzen(ctx, flaeche(ctx, 'N', seite));
  await messgeraet.messspitzeSetzen(ctx, flaeche(ctx, 'PE', seite));
  await messgeraet.testDruecken(ctx);
  return messgeraet.leseWert(ctx, 'hauptmesswert');
}

(async () => {
  try {
    await pruefe('Zählerschrank zeigt fünf HLAK mit Netzen aus der Anlage', async () => {
      const ctx = await umgebung();
      const netze = await ctx.page.locator('#schaltkasten [data-hlak-seite][data-hlak-spalte="links"]').evaluateAll(
        (el) => el.map((e) => `${e.dataset.bauteil}.${e.dataset.hlakSeite}=${e.dataset.netz}`)
      );
      erwarteGleich(netze.join(' '), 'HLAK_L1.eingang=N1 HLAK_L1.abgang=N2 HLAK_L2.eingang=N3 HLAK_L2.abgang=N4 '
        + 'HLAK_L3.eingang=N5 HLAK_L3.abgang=N6 HLAK_N.eingang=N7 HLAK_N.abgang=N8 HLAK_PE.eingang=N9 HLAK_PE.abgang=N10', 'Messflächen');
      await ctx.schliessen();
    });

    await pruefe('Spannung am Abgang L1-N-PE: 230 V / 230 V / 0 V', async () => {
      const ctx = await umgebung();
      const u = await spannung(ctx, flaeche(ctx, 'L1', 'abgang'), flaeche(ctx, 'N', 'abgang'), flaeche(ctx, 'PE', 'abgang'));
      erwarteGleich(zahl(u.uln), 230, 'Uln');
      erwarteGleich(zahl(u.ulpe), 230, 'Ulpe');
      erwarteGleich(zahl(u.unpe), 0, 'Unpe');
      await ctx.schliessen();
    });

    await pruefe('Spannung zwischen zwei Außenleitern am Abgang (L1-L2): 400 V', async () => {
      const ctx = await umgebung();
      const u = await spannung(ctx, flaeche(ctx, 'L1', 'abgang'), flaeche(ctx, 'L2', 'abgang'), flaeche(ctx, 'PE', 'abgang'));
      erwarteGleich(zahl(u.uln), 400, 'U L1-L2');
      await ctx.schliessen();
    });

    await pruefe('Drehfeld am Abgang L1, L2, L3: rechts (1.2.3.)', async () => {
      const ctx = await umgebung();
      await spannung(ctx, flaeche(ctx, 'L1', 'abgang'), flaeche(ctx, 'L2', 'abgang'), flaeche(ctx, 'L3', 'abgang'));
      erwarteGleich(await messgeraet.leseWert(ctx, 'phasenfolge'), '1.2.3.', 'Phasenfolge');
      await ctx.schliessen();
    });

    await pruefe('Zi am Abgang L1-N ohne Fehler = Vorimpedanz 0,25 Ω', async () => {
      const ctx = await umgebung();
      erwarteGleich(zahl(await zi(ctx, 'L1')), 0.25, 'Zi');
      await ctx.schliessen();
    });

    await pruefe('Zs am Abgang L3-PE ohne Fehler = Vorimpedanz 0,25 Ω', async () => {
      const ctx = await umgebung();
      erwarteGleich(zahl(await zs(ctx, 'L3')), 0.25, 'Zs');
      await ctx.schliessen();
    });

    await pruefe('Fehlerwiderstand an der HLAK L2 (Abgangsnetz N4, 0,3 Ω) erhöht Zi am Abgang, nicht am Eingang', async () => {
      const ctx = await umgebung({ N4: 0.3 });
      erwarteGleich(zahl(await zi(ctx, 'L2')), 0.55, 'Zi Abgang');
      await ctx.schliessen();
      const ctx2 = await umgebung({ N4: 0.3 });
      erwarteGleich(zahl(await zi(ctx2, 'L2', 'eingang')), 0.25, 'Zi Eingang');
      await ctx2.schliessen();
    });

    await pruefe('Gelöste Eingangsschraube der HLAK L1: am Abgang keine Spannung L1-N, nach dem Eindrehen wieder 230 V', async () => {
      const ctx = await umgebung();
      await messgeraet.schraubeSchalten(ctx, 'HLAK_L1', 'N1');
      const geloest = await spannung(ctx, flaeche(ctx, 'L1', 'abgang'), flaeche(ctx, 'N', 'abgang'), flaeche(ctx, 'PE', 'abgang'));
      erwarteGleich(zahl(geloest.uln), 0, 'Uln mit gelöster Schraube');
      await messgeraet.schraubeSchalten(ctx, 'HLAK_L1', 'N1');
      erwarteGleich(zahl(await messgeraet.leseWert(ctx, 'uln')), 230, 'Uln nach dem Eindrehen');
      await ctx.schliessen();
    });
    await pruefe('SLS-Pol L2 aus: am HLAK-Abgang L2-N 0 V, L1-N weiter 230 V', async () => {
      const ctx = await umgebung();
      await messgeraet.hebelSchalten(ctx, 'SLS_L2');
      const l2 = await spannung(ctx, flaeche(ctx, 'L2', 'abgang'), flaeche(ctx, 'N', 'abgang'), flaeche(ctx, 'PE', 'abgang'));
      erwarteGleich(zahl(l2.uln), 0, 'Uln L2');
      await ctx.schliessen();
      const ctx2 = await umgebung();
      await messgeraet.hebelSchalten(ctx2, 'SLS_L2');
      const l1 = await spannung(ctx2, flaeche(ctx2, 'L1', 'abgang'), flaeche(ctx2, 'N', 'abgang'), flaeche(ctx2, 'PE', 'abgang'));
      erwarteGleich(zahl(l1.uln), 230, 'Uln L1');
      await ctx2.schliessen();
    });

    await pruefe('SLS-Pol L2 wieder ein: am HLAK-Abgang L2-N wieder 230 V', async () => {
      const ctx = await umgebung();
      await messgeraet.hebelSchalten(ctx, 'SLS_L2');
      await messgeraet.hebelSchalten(ctx, 'SLS_L2');
      const u = await spannung(ctx, flaeche(ctx, 'L2', 'abgang'), flaeche(ctx, 'N', 'abgang'), flaeche(ctx, 'PE', 'abgang'));
      erwarteGleich(zahl(u.uln), 230, 'Uln L2');
      await ctx.schliessen();
    });

    // Riso L1-N an der Hauptleitung: mit Spannung rote Ampel ohne Messwert,
    // nach dem Freischalten (alle drei Pole aus) ein Messwert mit grüner Ampel.
    async function risoL1N(ctx, l = 'L1') {
      await messgeraet.drehknopfAufModus(ctx, 'RISO');
      await messgeraet.messspitzeSetzen(ctx, flaeche(ctx, l, 'abgang'));
      await messgeraet.messspitzeSetzen(ctx, flaeche(ctx, 'N', 'abgang'));
      await messgeraet.messspitzeSetzen(ctx, flaeche(ctx, 'PE', 'abgang'));
      await messgeraet.testDruecken(ctx);
      const [links] = await messgeraet.leseWert(ctx, 'ampel');
      return { wert: nurZahl(await messgeraet.leseWert(ctx, 'hauptmesswert')), rot: links === '#ff3b30' };
    }

    await pruefe('Riso L1-N am HLAK-Abgang mit eingeschaltetem SLS: rote Ampel (Spannung)', async () => {
      const ctx = await umgebung();
      erwarteGleich((await risoL1N(ctx)).rot, true, 'Ampel rot');
      await ctx.schliessen();
    });

    await pruefe('Freigeschaltet (alle drei SLS-Pole aus): Riso L1-N am HLAK-Abgang >999 MΩ, Ampel nicht rot', async () => {
      const ctx = await umgebung();
      for (const pol of ['SLS_L1', 'SLS_L2', 'SLS_L3']) await messgeraet.hebelSchalten(ctx, pol);
      const r = await risoL1N(ctx);
      erwarteGleich(r.wert, '>999', 'Riso');
      erwarteGleich(r.rot, false, 'Ampel rot');
      await ctx.schliessen();
    });
    // Zwischenzustand (Entscheidung Mensch nach dem Review zu sim-q8h.7): das
    // Messgerät prüft wie ein echtes Gerät nur die Spannung zwischen seinen
    // Messspitzen. Ist nur SLS_L1 aus, misst Riso L1-N, während L2-N weiter
    // Spannung hat; dass alle drei Pole aus sein müssen, prüft der Ablauf.
    await pruefe('Nur SLS-Pol L1 aus: Riso L1-N misst (>999 MΩ), Riso L2-N bleibt rot (Spannung)', async () => {
      const ctx = await umgebung();
      await messgeraet.hebelSchalten(ctx, 'SLS_L1');
      const l1 = await risoL1N(ctx);
      erwarteGleich(l1.wert, '>999', 'Riso L1-N');
      erwarteGleich(l1.rot, false, 'Ampel L1-N rot');
      await ctx.schliessen();
      const ctx2 = await umgebung();
      await messgeraet.hebelSchalten(ctx2, 'SLS_L1');
      erwarteGleich((await risoL1N(ctx2, 'L2')).rot, true, 'Ampel L2-N rot');
      await ctx2.schliessen();
    });

    await pruefe('SLS-Pole L1 und L2 aus, L3 ein: Riso L3-N bleibt rot (Spannung)', async () => {
      const ctx = await umgebung();
      for (const pol of ['SLS_L1', 'SLS_L2']) await messgeraet.hebelSchalten(ctx, pol);
      erwarteGleich((await risoL1N(ctx, 'L3')).rot, true, 'Ampel L3-N rot');
      await ctx.schliessen();
    });
  } finally {
    await messgeraet.beendeTestUmgebungen();
  }
  process.exit(alleBestanden ? 0 : 1);
})();
