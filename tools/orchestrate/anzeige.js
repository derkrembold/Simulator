// Darstellung im Terminal: Fragen der Agenten und Rückfragen an den Menschen.
// Reine Funktionen plus ein Dialog mit austauschbarer Ein- und Ausgabe
// (lies, schreibe), damit sich alles ohne Terminal testen lässt.

const readline = require('readline');

const FARBE = { fett: '\x1b[1m', cyan: '\x1b[36m', gelb: '\x1b[33m', aus: '\x1b[0m' };

// Erkennt eine Vorschlagszeile: "Vorschlag: B", "Vorschlag Claude: B",
// auch als Aufzählung oder fett ("**Vorschlag:** B", "Vorschlag: **B**").
// Entfernt wird nur paariger Fettdruck, Sterne im Inhalt ("*.svg") bleiben.
const VORSCHLAG = /^[ \t]*(?:[-*+][ \t]+)?(\*\*)?Vorschlag(?:[ \t]+[^:\n*]{1,30})?(\*\*)?[ \t]*:[ \t]*(.*\S)[ \t]*$/i;

function vorschlagText(m) {
  let t = m[3];
  if (m[1] && !m[2] && t.startsWith('**')) t = t.slice(2).trim();
  const fett = t.match(/^\*\*(.+)\*\*$/);
  return fett ? fett[1].trim() : t;
}
const NUMMER = /^[ \t]*\**(\d+)[.)]\**[ \t]+/;

function faerbe(farbe, art, text) {
  return farbe ? `${FARBE[art]}${text}${FARBE.aus}` : text;
}

// Bricht jede Zeile auf `breite` Zeichen um, ohne Absätze zu verlieren. Die
// Einrückung bleibt, bei Aufzählungen ("- ", "1. ", "A) ") hängen die
// Folgezeilen unter dem Text.
function umbrechen(text, breite) {
  const aus = [];
  for (const zeile of String(text ?? '').replace(/\r/g, '').split('\n')) {
    if (zeile.length <= breite) { aus.push(zeile); continue; }
    // Aufzählungszeichen nur mit Leerzeichen dahinter ("**fett" ist keine);
    // "▶ " markiert einen Vorschlag und hängt ebenso ein.
    const kopf = zeile.match(/^[ \t]*(?:(?:[-*+▶]|\d+[.)]|[A-Za-z][.)])(?=[ \t]))?[ \t]*/)[0];
    const einzug = ' '.repeat(kopf.length);
    let rest = zeile.slice(kopf.length);
    let anfang = kopf;
    while (anfang.length + rest.length > breite) {
      const platz = breite - anfang.length;
      let schnitt = rest.lastIndexOf(' ', platz);
      if (schnitt <= 0) schnitt = Math.max(platz, 1);
      aus.push(anfang + rest.slice(0, schnitt).trimEnd());
      rest = rest.slice(schnitt).trimStart();
      anfang = einzug;
    }
    if (rest) aus.push(anfang + rest);
  }
  return aus;
}

// Vorschläge aus einer Frage, je mit der Nummer der Frage davor (oder null).
function vorschlaege(text) {
  const liste = [];
  let nummer = null;
  for (const zeile of String(text ?? '').split('\n')) {
    const n = zeile.match(NUMMER);
    if (n) nummer = n[1];
    const v = zeile.match(VORSCHLAG);
    if (v) liste.push({ nummer, vorschlag: vorschlagText(v).replace(/\.$/, '') });
  }
  return liste;
}

// Kurzantwort "ok": die Vorschläge ausgeschrieben, damit im Ticket steht,
// was gilt. Ohne Vorschläge bleibt die Antwort wie sie ist.
function okAntwort(antwort, frageText) {
  if (!/^ok$/i.test(String(antwort).trim())) return antwort;
  const v = vorschlaege(frageText);
  if (!v.length) return antwort;
  return `Alle Vorschläge übernommen: ${v.map((x) => (x.nummer ? `${x.nummer}. ${x.vorschlag}` : x.vorschlag)).join('; ')}`;
}

function wannText(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const zwei = (n) => String(n).padStart(2, '0');
  return `${zwei(d.getDate())}.${zwei(d.getMonth() + 1)}. ${zwei(d.getHours())}:${zwei(d.getMinutes())}`;
}

// Eine Frage des Agenten als Block: Kopf, Frage, Eingabehinweis.
function frageBlock({ ticket, titel, von, wann, text }, { breite = 80, farbe = false } = {}) {
  const innen = breite - 1;
  const kopf = umbrechen(`${ticket}${titel ? ` · ${titel}` : ''}`, breite - 10);
  const herkunft = [von && `von ${von}`, wannText(wann)].filter(Boolean).join(' · ');
  const zeilen = [
    '═'.repeat(breite),
    ...kopf.map((z, i) => faerbe(farbe, 'fett', `${i === 0 ? ' ? FRAGE  ' : '          '}${z}`)),
    ...(herkunft ? [`          ${herkunft}`] : []),
    '─'.repeat(breite)
  ];
  // Je Zeile der Frage einzeln umbrechen: Ein Vorschlag bekommt sein ▶ vor
  // dem Umbruch, damit er die Breite hält und Folgezeilen unter dem Text stehen.
  for (const quelle of String(text ?? '').trim().split('\n')) {
    const vorschlag = VORSCHLAG.test(quelle);
    for (const z of umbrechen(vorschlag ? quelle.replace(/^([ \t]*)/, '$1▶ ') : quelle, innen - 1)) {
      if (!z.trim()) zeilen.push('');
      else zeilen.push(vorschlag ? faerbe(farbe, 'cyan', ` ${z}`) : ` ${z}`);
    }
  }
  const hinweise = [' Antwort, auch mehrzeilig. Fertig mit einer leeren Zeile.'];
  if (vorschlaege(text).length) hinweise.push('   ok    = alle Vorschläge übernehmen (ohne leere Zeile)');
  hinweise.push('   leer  = später antworten (Frage bleibt am Ticket)');
  zeilen.push('─'.repeat(breite), ...hinweise.flatMap((h) => umbrechen(h, breite)));
  return zeilen.join('\n');
}

// Rückfrage an den Menschen (weiteres Review, Wechsel, nächster Schritt):
// derselbe Kopf in kurz, Einzelheiten darunter.
function rueckfrageBlock({ ticket, text, details }, { breite = 80, farbe = false } = {}) {
  const zeilen = ['─'.repeat(breite)];
  zeilen.push(...umbrechen(`${ticket ? `${ticket} · ` : ''}${text}`, breite - 3).map((z, i) => faerbe(farbe, 'fett', `${i === 0 ? ' ? ' : '   '}${z}`)));
  if (details) {
    for (const quelle of String(details).trim().split('\n')) {
      const empfehlung = /^Empfehlung /.test(quelle);
      umbrechen(quelle, breite - 3).forEach((z, i) => {
        if (!z.trim()) zeilen.push('');
        else if (empfehlung) zeilen.push(faerbe(farbe, 'cyan', `${i === 0 ? ' ▶ ' : '   '}${z}`));
        else zeilen.push(`   ${z}`);
      });
    }
  }
  return zeilen.join('\n');
}

// Dialog für eine Frage: Block zeigen, mehrzeilig lesen, "ok" ausschreiben,
// bestätigen lassen, bei Nein neu eingeben. Liefert die Antwort oder null
// (später). lies(prompt, { getippt }) liefert eine Zeile oder null; getippt
// nimmt nur von Hand getippte Zeilen. lies.eingefuegt() sagt, ob die zuletzt
// gelesene Zeile eingefügt war, lies.gepuffert(), ob noch Eingefügtes wartet:
// Eine Leerzeile aus einer Einfügung gehört zur Antwort (Absätze), fertig ist
// erst eine getippte Leerzeile.
async function frageDialog(frage, { lies, schreibe, mensch, breite, farbe }) {
  schreibe(frageBlock(frage, { breite, farbe }));
  for (;;) {
    const zeilen = [];
    for (;;) {
      const z = await lies('> ');
      if (z === null || z === undefined) return null;
      if (!z.trim()) {
        // Eingefügte Leerzeilen am Anfang überspringen, in der Mitte behalten.
        if (lies.eingefuegt?.() || lies.gepuffert?.()) { if (zeilen.length) zeilen.push(''); continue; }
        break;
      }
      zeilen.push(z.replace(/\s+$/, ''));
      // "ok" von Hand als erste Zeile ist immer eine ganze Antwort: gleich zur
      // Bestätigung, ohne Leerzeile. Eingefügtes "ok" oder eines, dem weitere
      // Zeichen folgen (auch eine angefangene Zeile, kurz abgewartet), läuft
      // normal weiter.
      if (zeilen.length === 1 && /^ok$/i.test(z.trim()) && vorschlaege(frage.text).length
        && !lies.eingefuegt?.() && !lies.gepuffert?.() && !(await lies.nochMehr?.())) break;
    }
    while (zeilen.length && !zeilen[zeilen.length - 1]) zeilen.pop();
    if (!zeilen.length) return null;
    const antwort = okAntwort(zeilen.join('\n'), frage.text);
    schreibe([` Ins Ticket als ${mensch}:`, ...umbrechen(antwort, breite - 4).map((z) => (z ? `   ${z}` : ''))].join('\n'));
    // Nur Enter, j oder ja bestätigt; n oder nein heißt neu eingeben, alles
    // andere fragt noch einmal. Eingefügter Text bestätigt nichts, auch wenn
    // er erst nach der Vorschau ankommt.
    let entscheidung = null;
    while (!entscheidung) {
      const ja = await lies(' Passt das? [J/n] ', { getippt: true });
      if (ja === null || ja === undefined) return null;
      const w = ja.trim().toLowerCase();
      if (w === '' || w === 'j' || w === 'ja') entscheidung = 'ja';
      else if (w === 'n' || w === 'nein') entscheidung = 'nein';
      else schreibe(' Bitte Enter oder j zum Übernehmen, n für eine neue Antwort.');
    }
    if (entscheidung === 'ja') return antwort;
    schreibe(' Neue Antwort, fertig mit einer leeren Zeile (leer = später):');
  }
}

// Tokens lesbar: "140k neu, 6,5 Mio. aus dem Cache, 40k Ausgabe".
function zahlKurz(n) {
  if (n >= 1e6) return `${(n / 1e6).toFixed(1).replace('.', ',')} Mio.`;
  if (n >= 1000) return `${Math.round(n / 1000)}k`;
  return String(n);
}

function tokenText(t) {
  return `${zahlKurz(t?.neu ?? 0)} neu, ${zahlKurz(t?.cache ?? 0)} aus dem Cache, ${zahlKurz(t?.ausgabe ?? 0)} Ausgabe`;
}

// Eine Eingabe-Sitzung: fn bekommt lies(prompt), das eine Zeile liefert, oder
// null ohne Terminal bzw. wenn die Eingabe endet (Ctrl+D). Zeilen kommen in
// eine Warteschlange, damit beim Einfügen mehrerer Zeilen keine verloren geht.
// Eingefügt oder getippt: Das Terminal markiert Einfügungen (bracketed paste,
// von readline als Tasten paste-start/paste-end gemeldet), auch wenn sie in
// mehreren Datenblöcken ankommen. Für Terminals ohne diese Markierung zählt
// bei lies(…, { getippt: true }) zusätzlich nichts, was in den ersten ruheMs
// nach der Aufforderung ankommt; so schnell liest und tippt niemand.
async function terminalSitzung(fn, { eingabe, ausgabe, istTerminal, terminal, ruheMs = 300 }) {
  if (!istTerminal) return fn({ lies: async () => null });
  const rl = readline.createInterface({ input: eingabe, output: ausgabe, terminal: terminal ?? ausgabe.isTTY });
  const EINFUEGEN_AN = '\x1b[?2004h';
  const EINFUEGEN_AUS = '\x1b[?2004l';
  ausgabe.write(EINFUEGEN_AN);
  const aus = () => ausgabe.write(EINFUEGEN_AUS);
  process.once('exit', aus);
  let imEinfuegen = false;
  // Eine Zeile gilt als eingefügt, wenn irgendein Teil von ihr eingefügt war,
  // auch wenn erst ein getipptes Enter sie abschließt.
  let teilsEingefuegt = false;
  const tasten = (_s, k) => {
    if (k?.name === 'paste-start') { imEinfuegen = true; teilsEingefuegt = true; }
    if (k?.name === 'paste-end') { imEinfuegen = false; teilsEingefuegt = Boolean(rl.line); }
  };
  eingabe.on('keypress', tasten);
  const zeilen = [];
  let wartend = null;
  let zuletztEingefuegt = false;
  let zu = false;
  rl.on('line', (z) => {
    const eintrag = { z, eingefuegt: imEinfuegen || teilsEingefuegt, zeit: Date.now() };
    teilsEingefuegt = imEinfuegen;
    if (wartend && wartend.nimmt(eintrag)) { const w = wartend; wartend = null; w.resolve(eintrag); } else if (!wartend || !wartend.getippt) zeilen.push(eintrag);
  });
  rl.on('close', () => { zu = true; if (wartend) { const w = wartend; wartend = null; w.resolve(null); } });
  const lies = (prompt, { getippt = false } = {}) => {
    const ab = Date.now() + (getippt ? ruheMs : 0);
    const nimmt = (e) => !getippt || (!e.eingefuegt && e.zeit >= ab);
    if (getippt) zeilen.length = 0;
    const fertig = (e) => { zuletztEingefuegt = Boolean(e?.eingefuegt); return e ? e.z : null; };
    // Schon eingegebene Zeilen hat das Terminal beim Tippen bzw. Einfügen gezeigt.
    if (zeilen.length) return Promise.resolve(fertig(zeilen.shift()));
    if (zu) return Promise.resolve(null);
    rl.setPrompt(prompt);
    rl.prompt();
    return new Promise((resolve) => { wartend = { getippt, nimmt, resolve: (e) => resolve(fertig(e)) }; });
  };
  lies.gepuffert = () => zeilen.length > 0;
  lies.eingefuegt = () => zuletztEingefuegt;
  // Kommt nach einer Zeile kurz darauf noch etwas (ganze oder angefangene
  // Zeile, laufende Einfügung)? Angefangenes steht nur in rl.line. Ein
  // eingefügter Block ist sofort da, deshalb reicht ein kurzer Blick; die
  // Sperre der Bestätigung (ruheMs) kommt danach noch dazu.
  lies.nochMehr = async () => {
    await new Promise((r) => setTimeout(r, Math.min(ruheMs, 50)));
    return zeilen.length > 0 || Boolean(rl.line) || imEinfuegen;
  };
  try {
    return await fn({ lies });
  } finally {
    eingabe.off('keypress', tasten);
    aus();
    process.off('exit', aus);
    rl.close();
  }
}

module.exports = { tokenText, zahlKurz, terminalSitzung, umbrechen, vorschlaege, okAntwort, frageBlock, rueckfrageBlock, frageDialog, wannText };
