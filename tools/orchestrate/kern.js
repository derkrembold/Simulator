// Ablauf des Orchestrate-Skripts: führt ein Ticket durch Umsetzung, Review und
// Bewertung und hält an den festen Stopps für den Menschen an. Der Kern enthält
// nichts Projektspezifisches. Beads, Agenten, Kontingent und Terminal kommen
// als Adapter von außen (siehe tools/orchestrate.js), damit sich der Ablauf mit
// Attrappen testen lässt.

// Feste Form für Fragen an den Menschen: Das Terminal hebt die Vorschläge
// hervor, und "ok" übernimmt sie alle (tools/orchestrate/anzeige.js).
const FRAGENFORM = 'Form einer Frage: jede Frage nummeriert in einer eigenen Zeile ("1. …"), mögliche Antworten darunter (z.B. "A) …"), jede für sich verständlich (z.B. "A) wie beschrieben", nicht "A) so"), dann je Frage eine eigene Zeile "Vorschlag: <deine Empfehlung>".';

function auftragUmsetzen(ctx) {
  const teile = [
    `Du arbeitest als ${ctx.umsetzer} am Ticket ${ctx.ticket} nach ${ctx.cfg.regelDatei} (Abschnitte "Rollen" und "Ablauf").`,
    `Lies das Ticket mit allen Kommentaren (bd show ${ctx.ticket}, bd comments ${ctx.ticket}) und bringe es so weit voran, wie es die Regeln vorsehen.`,
    ctx.trotzRolle
      ? `Der Mensch hat dich ausdrücklich für dieses Ticket eingesetzt, auch wenn es laut Rollen nicht zu dir gehört (Grund: ${ctx.trotzRolle}). Lehne es nicht ab. Bedenken darfst du als Kommentar festhalten.`
      : `Prüfe zuerst anhand der Rollen, ob das Ticket zu dir gehört. Gehört es klar zur anderen Rolle: nichts ändern, Begründung als Kommentar, Label ${ctx.cfg.labels.falscherAgent} setzen und aufhören.`,
    `Hast du eine offene Frage (Fach-, Norm- oder Gestaltungsfrage, Unklarheit): Frage als Kommentar ans Ticket, Label ${ctx.cfg.labels.frage} setzen und aufhören, statt etwas anzunehmen.`,
    FRAGENFORM,
    ...labelHinweise(ctx),
    ...testHinweis(ctx),
    `Wenn die Umsetzung fertig und der Test grün ist: Kommentar mit Dateiverweisen und Label ${ctx.cfg.labels.review} setzen.`,
    'Nicht committen, nicht pushen, kein Ticket schließen.'
  ];
  return teile.join('\n');
}

// Getestet wird vom Umsetzer, nicht vom Skript: Er kann bei Rot sofort im
// selben Schritt nachbessern. Der volle Test läuft einmal am Ende.
function testHinweis(ctx) {
  const voll = ctx.cfg.test ? ctx.cfg.test.join(' ') : 'den vollen Test';
  return [
    'Teste während der Arbeit nur gezielt die Tests, die zu deiner Änderung gehören (einzelne Testdateien).',
    `Hast du etwas geändert: Führe ganz am Ende genau einmal ${voll} aus. Ist er rot, bessere nach und führe ihn erneut aus. Schreibe das Ergebnis in deinen Kommentar.`
  ];
}

function labelHinweise(ctx) {
  return Object.entries(ctx.cfg.zusatzReviewLabels ?? {})
    .filter(([, z]) => z.reviewer !== ctx.umsetzer)
    .map(([label, z]) => `Wenn ${z.wann}: Label ${label} setzen, dann prüft ${z.reviewer} zusätzlich.`);
}

// Feste Zeile, mit der der Umsetzer ab reviewsBisRueckfrage ein weiteres
// Review empfiehlt oder nicht; das Skript zeigt sie bei der Rückfrage an.
const EMPFEHLUNG = 'Empfehlung weiteres Review';

// Führt ein Befund oder eine Antwort über das Ticket hinaus, wird daraus ein
// eigenes Ticket, über das der Mensch entscheidet (AGENTS.md, "Stopps").
function folgearbeitHinweis(ctx) {
  return `Führt ein Review-Befund oder eine Antwort zu Änderungen außerhalb dieses Tickets (gemeinsamer Code, der auch andere Funktionen betrifft, oder deutlich größerer Umfang), setze das nicht um. Schlage stattdessen ein eigenes Ticket vor: Kommentar mit kurzem Zuschnitt des neuen Tickets und der Folge für dieses Ticket (z.B. "${ctx.ticket} ohne X fertigstellen, X als eigenes Ticket"), Label ${ctx.cfg.labels.frage}, dann aufhören. Stimmt der Mensch zu, lege das Ticket an (bd create), verweise im Kommentar darauf und bringe ${ctx.ticket} im bisherigen Umfang zu Ende.`;
}

function auftragBewerten(ctx, reviewer = [ctx.cfg.reviewer]) {
  const von = reviewer.length > 1 ? `neue Reviews von ${reviewer.join(' und ')}` : `ein neues Review von ${reviewer[0]}`;
  const empfehlung = (ctx.reviews ?? 0) >= ctx.cfg.reviewsBisRueckfrage
    ? [`Am Ticket stehen schon ${ctx.reviews} Reviews von ${ctx.cfg.reviewer}, vor einem weiteren fragt das Skript den Menschen. Setzt du ${ctx.cfg.labels.review} wieder, schreibe in deinen Kommentar eine eigene Zeile "${EMPFEHLUNG}: ja – <Begründung in einem Satz>" oder "${EMPFEHLUNG}: nein – <Begründung in einem Satz>".`]
    : [];
  return [
    `Am Ticket ${ctx.ticket} stehen ${von}. Lies und bewerte jedes davon (bd comments ${ctx.ticket}) nach ${ctx.cfg.regelDatei} ("Ablauf", Schritt 4).`,
    'Setze Sinnvolles um, begründe den Rest in einem Kommentar am Ticket.',
    folgearbeitHinweis(ctx),
    `Ist danach ein weiteres Review nötig, setze das Label ${ctx.cfg.labels.review} wieder. Sonst schreibe in den Kommentar, dass das Ticket an den Menschen geht.`,
    ...empfehlung,
    ...labelHinweise(ctx),
    ...testHinweis(ctx),
    `Bei einer offenen Frage: Kommentar und Label ${ctx.cfg.labels.frage}, dann aufhören.`,
    FRAGENFORM,
    'Nicht committen, nicht pushen, kein Ticket schließen.'
  ].join('\n');
}

function auftragAntwort(ctx) {
  return [
    `Der Mensch hat deine Frage am Ticket ${ctx.ticket} beantwortet (letzter Kommentar, bd comments ${ctx.ticket}).`,
    `Arbeite damit weiter nach ${ctx.cfg.regelDatei}. Die übrigen Regeln gelten unverändert: bei neuer Frage Label ${ctx.cfg.labels.frage}, wenn fertig Label ${ctx.cfg.labels.review}.`,
    folgearbeitHinweis(ctx),
    FRAGENFORM,
    ...labelHinweise(ctx),
    ...testHinweis(ctx),
    'Nicht committen, nicht pushen, kein Ticket schließen.'
  ].join('\n');
}

// Ticket mit Beschreibung und allen Kommentaren für die Reviewer.
function ticketText(ticket, kommentare) {
  return [
    `--- Ticket ${ticket.id}: ${ticket.titel ?? ''} (Status ${ticket.status}, Labels: ${(ticket.labels ?? []).join(', ') || 'keine'})`,
    String(ticket.beschreibung ?? '').trim(),
    ...kommentare.map((k) => `--- Kommentar ${k.created_at ?? ''} von ${k.author}:\n${String(k.text ?? '').trim()}`),
    '--- Ende des Tickets'
  ].join('\n');
}

// Ein Weg für alle Reviewer, gleich welche CLI: Das Skript gibt Ticket und
// Arbeitsstand im Auftrag mit, der Reviewer liest nur Dateien und antwortet
// mit dem Review-Text, das Skript schreibt ihn ans Ticket. Wie das Nur-Lesen
// erzwungen wird, entscheidet allein der Adapter der CLI (agenten.js).
function auftragLesend(ctx, kopf) {
  return [
    ...kopf,
    'Du arbeitest nur lesend: Ändere keine Dateien und schreibe nichts in Beads. Ticket, Kommentare und der noch nicht committete Stand (git status, Übersicht, Diff) stehen unten; bd und git brauchst du nicht. Weitere Dateien liest und durchsuchst du mit den Lese-Werkzeugen, die deine Umgebung bietet.',
    'Gib als letzte Nachricht nur den Review-Text aus, auf Deutsch, mit Verweisen datei:zeile. Er wird so wie er ist als Kommentar ans Ticket geschrieben.',
    ctx.ticketText,
    ctx.arbeitsstand ?? ''
  ].join('\n');
}

function auftragReview(ctx, nummer) {
  return auftragLesend(ctx, [
    `Review ${nummer} für Ticket ${ctx.ticket} nach ${ctx.cfg.regelDatei} ("Ablauf", Schritt 3).`
  ]);
}

function auftragZusatzReview(ctx, zusatz) {
  const anlass = zusatz.label
    ? `${ctx.umsetzer} hat es umgesetzt und mit dem Label ${zusatz.label} markiert, weil ${ctx.cfg.zusatzReviewLabels[zusatz.label].wann}.`
    : `${ctx.umsetzer} hat es trotz Rollenbeschreibung umgesetzt, das Ticket gehört eigentlich zu deiner Rolle.`;
  return auftragLesend(ctx, [
    `Zusatz-Review für Ticket ${ctx.ticket}: ${anlass}`,
    `Prüfe den Stand aus Sicht deiner Rolle nach ${ctx.cfg.regelDatei} ("Rollen", "Review-Aufteilung").`
  ]);
}

function letzterKommentar(kommentare, ohne = null) {
  const liste = ohne ? kommentare.filter((k) => k.author !== ohne) : kommentare;
  return liste.length ? liste[liste.length - 1] : null;
}

// Alle Reviews am Ticket, auch von Hand gemachte: die Rückfrage nach
// reviewsBisRueckfrage gilt je Ticket, nicht je Lauf des Skripts.
function anzahlReviews(kommentare, reviewer) {
  return kommentare.filter((k) => k.author === reviewer).length;
}

// Empfehlung des Umsetzers zum nächsten Review: die Zeile aus seinem letzten
// Kommentar nach dem letzten Review, sonst null.
function empfehlungDes(kommentare, umsetzer, reviewer) {
  let ab = -1;
  kommentare.forEach((k, i) => { if (k.author === reviewer) ab = i; });
  const eigene = kommentare.slice(ab + 1).filter((k) => k.author === umsetzer);
  const letzter = eigene[eigene.length - 1];
  // Zeile für Zeile, auch als Aufzählung oder fett geschrieben
  // ("- **Empfehlung …:** ja – …"). Zitate (">") zählen nicht, verlangt sind
  // ja oder nein mit Begründung. Gilt die letzte passende Zeile.
  const muster = new RegExp(`^[ \\t]*(?:[-*+][ \\t]+)?\\**${EMPFEHLUNG}[ \\t*]*:[ \\t*]*(ja|nein)[ \\t*]*[–-][ \\t]*(\\S.*)$`, 'i');
  const treffer = String(letzter?.text ?? '').split('\n').map((z) => z.match(muster)).filter(Boolean).pop();
  return treffer ? `${treffer[1].toLowerCase()} – ${treffer[2].replace(/\*+[ \t]*$/, '').trim()}` : null;
}

function kurz(text, zeilen = 4) {
  const alle = String(text ?? '').trim().split('\n').filter((z) => z.trim());
  const auszug = alle.slice(0, zeilen).map((z) => `    ${z}`);
  if (alle.length > zeilen) auszug.push('    …');
  return auszug.join('\n');
}

// Führt einen Lauf aus. Liefert { grund, verbrauch } zurück.
// io: { beads, fuehreAus(agentName, art, auftrag, sitzung), kontingent(agentName),
//       vorpruefung(agentName) -> Grund zum Anhalten oder null,
//       arbeitsstand() -> git status, Übersicht und Diff als Text für Reviewer,
//       frage(text, {ticket, titel, von, wann}), bestaetige(text, details), melde(text), stopGewuenscht(),
//       ladeZustand(), speichereZustand(z), jetzt() }
async function lauf(optionen, io) {
  const { ticket, cfg, einSchritt = false } = optionen;
  // --neu verwirft den gemerkten Zustand ganz (Sitzungen, Umsetzer, letzter
  // Schritt). Ablehnungen gelten nur innerhalb eines Laufs: Startet der Mensch
  // neu, hat er neu entschieden.
  const zustand = optionen.neu ? {} : io.ladeZustand();
  delete zustand.reviewBasis;
  zustand.sitzungen ??= {};
  zustand.abgelehnt = [];
  let umsetzer = optionen.umsetzer;
  if (zustand.umsetzer && zustand.umsetzer !== umsetzer) {
    const wechseln = await io.bestaetige(`Zuletzt war ${zustand.umsetzer} Umsetzer an ${ticket}. Zu ${umsetzer} wechseln? (Nein = mit ${zustand.umsetzer} weiter)`);
    if (!wechseln) umsetzer = zustand.umsetzer;
  }
  zustand.umsetzer = umsetzer;
  if (optionen.trotzRolle) zustand.trotzRolle = { umsetzer, grund: optionen.trotzRolle };
  const trotzRolle = () => (zustand.trotzRolle?.umsetzer === umsetzer ? zustand.trotzRolle.grund : null);
  const verbrauch = {};
  let schritte = 0;

  const ctx = () => ({ ticket, cfg, umsetzer, trotzRolle: trotzRolle() });

  // Erst die Vorprüfung, dann das Kontingent: Die Kontingentabfrage kann
  // selbst ein Modellaufruf sein (Claude), der bei einem Stopp unnötig wäre.
  async function schritt(agentName, art, auftrag, sitzung) {
    const vor = io.vorpruefung ? await io.vorpruefung(agentName) : null;
    if (vor) return { stopp: `${agentName} nicht gestartet: ${vor}` };
    const k = await io.kontingent(agentName);
    if (k) {
      io.melde(`    Kontingent ${agentName}: 5 Std. ${k.fuenfStundenFrei ?? '?'} % frei, Woche ${k.wocheFrei ?? '?'} % frei`);
      const knapp = [k.fuenfStundenFrei, k.wocheFrei].some((w) => w !== null && w !== undefined && w < cfg.kontingentSchwelleProzent);
      if (knapp) return { stopp: `Kontingent von ${agentName} unter ${cfg.kontingentSchwelleProzent} %` };
    }
    schritte += 1;
    const e = await io.fuehreAus(agentName, art, auftrag, sitzung);
    // Tokens getrennt aufsummieren (neu, aus dem Cache, Ausgabe), siehe
    // tokenTeile() in agenten.js.
    const v = verbrauch[agentName] = verbrauch[agentName] ?? { schritte: 0, tokens: { neu: 0, cache: 0, ausgabe: 0 } };
    v.schritte += 1;
    for (const teil of ['neu', 'cache', 'ausgabe']) v.tokens[teil] += Number(e.tokens?.[teil]) || 0;
    if (e.ausserhalbAbo) return { stopp: `${agentName} verbraucht außerhalb des Abos` };
    if (e.verstoss) return { stopp: `Verstoß durch ${agentName}: ${e.verstoss}. Bitte prüfen, bevor es weitergeht` };
    if (e.abgebrochen) return { stopp: 'Schritt abgebrochen (Ctrl+C)' };
    if (e.zeitUeberschritten) return { stopp: `${agentName} hat die Zeitgrenze überschritten` };
    if (e.code !== 0) return { stopp: `${agentName} ist mit Code ${e.code} beendet (siehe Log)` };
    if (e.fehlgeschlagen) return { stopp: `${agentName} meldet einen abgebrochenen Lauf: ${e.hinweis ?? 'ohne Grund'} (siehe Log)` };
    return { e };
  }

  // Zusatz-Review nach dem Codex-Review (AGENTS.md: Bedienbarkeits-Review
  // durch Gemini), entweder weil trotz Rolle umgesetzt wurde oder weil der
  // Umsetzer ein Label aus zusatzReviewLabels gesetzt hat.
  function zusatzFuer(labels) {
    const gesetzt = Object.entries(cfg.zusatzReviewLabels ?? {}).filter(([label, z]) => labels.has(label) && z.reviewer !== umsetzer);
    const beiTrotzRolle = trotzRolle() ? cfg.zusatzReviewBeiTrotzRolle?.[umsetzer] : null;
    const reviewer = beiTrotzRolle ?? gesetzt[0]?.[1].reviewer;
    if (!reviewer) return null;
    const passend = gesetzt.filter(([, z]) => z.reviewer === reviewer).map(([label]) => label);
    return { reviewer, label: beiTrotzRolle ? null : passend[0], entfernen: passend };
  }

  // Steht als 'zusatz-offen' im Zustand, bis es geschrieben ist, damit ein
  // Neustart es nachholt statt es zu überspringen. Ein auslösendes Label wird
  // danach entfernt; der Umsetzer setzt es neu, wenn wieder nötig.
  async function zusatzReview() {
    const zusatz = zustand.zusatz;
    let stand;
    try { stand = io.arbeitsstand?.(); } catch (err) { return err.message; }
    const mitTicket = { ...ctx(), ticketText: ticketText(io.beads.zeige(ticket), io.beads.kommentare(ticket)), arbeitsstand: stand };
    const z = await schritt(zusatz.reviewer, 'zusatzreview', auftragZusatzReview(mitTicket, zusatz), null);
    if (z.stopp) return z.stopp;
    const ztext = String(z.e.letzteNachricht ?? '').trim();
    if (!ztext) return `${zusatz.reviewer} hat kein Zusatz-Review ausgegeben${z.e.hinweis ? ` (${z.e.hinweis})` : ''}`;
    io.beads.kommentiere(ticket, ztext, zusatz.reviewer);
    for (const label of zusatz.entfernen ?? []) io.beads.labelEntfernen(ticket, label, cfg.skriptKennung);
    io.melde(`    ${zusatz.reviewer}:\n${kurz(ztext)}`);
    zustand.letzter = 'review';
    zustand.reviewer = [cfg.reviewer, zusatz.reviewer];
    delete zustand.zusatz;
    return null;
  }

  // Nach einem Schritt des Umsetzers: Hat er eine Frage gestellt, steht
  // 'antwort-offen' im Zustand. So setzt ein Neustart ihn nach der Antwort
  // fort, auch wenn der Mensch direkt in Beads geantwortet und das Label
  // entfernt hat.
  function nachUmsetzer(art) {
    const gefragt = io.beads.zeige(ticket).labels.includes(cfg.labels.frage);
    zustand.letzter = gefragt ? 'antwort-offen' : art;
  }

  const ende = (grund) => {
    io.speichereZustand(zustand);
    return { grund, verbrauch };
  };

  if (optionen.trotzRolle) {
    // Bewusstes Überschreiben löst eine frühere Ablehnung auf.
    const abgelehnt = io.beads.zeige(ticket).labels.includes(cfg.labels.falscherAgent);
    if (abgelehnt) io.beads.labelEntfernen(ticket, cfg.labels.falscherAgent, cfg.skriptKennung);
    io.beads.kommentiere(ticket, `Orchestrate-Skript: Der Mensch setzt ${umsetzer} trotz Rollenbeschreibung als Umsetzer ein. Grund: ${optionen.trotzRolle}${abgelehnt ? ' (frühere Ablehnung damit aufgehoben)' : ''}`, cfg.skriptKennung);
  }

  for (;;) {
    if (io.stopGewuenscht()) return ende('angehalten auf Wunsch (Ctrl+C)');
    if (schritte >= cfg.maxSchritte) return ende(`höchstens ${cfg.maxSchritte} Schritte pro Lauf erreicht`);

    const t = io.beads.zeige(ticket);
    if (t.status === 'closed') return ende('Ticket ist geschlossen');
    const labels = new Set(t.labels);
    const kommentare = io.beads.kommentare(ticket);

    if (labels.has(cfg.labels.frage)) {
      if (!cfg.menschKennung) return ende('offene Frage, aber keine Kennung für den Menschen gesetzt (ORCHESTRATE_MENSCH)');
      zustand.letzter = 'antwort-offen';
      io.speichereZustand(zustand);
      const letzter = letzterKommentar(kommentare, cfg.skriptKennung);
      // Vollständig, nicht gekürzt; die Darstellung macht das Terminal.
      const antwort = await io.frage(String(letzter?.text ?? ''), { ticket, titel: t.titel, von: letzter?.author, wann: letzter?.created_at });
      if (!antwort) return ende('offene Frage wartet auf Antwort');
      io.beads.kommentiere(ticket, antwort, cfg.menschKennung);
      io.beads.labelEntfernen(ticket, cfg.labels.frage, cfg.menschKennung);
      continue;
    } else if (zustand.letzter === 'antwort-offen') {
      const r = await schritt(umsetzer, 'antwort', auftragAntwort(ctx()), zustand.sitzungen[umsetzer]);
      if (r.stopp) return ende(r.stopp);
      if (r.e.sitzung) zustand.sitzungen[umsetzer] = r.e.sitzung;
      nachUmsetzer('umsetzen');
    } else if (labels.has(cfg.labels.falscherAgent)) {
      const letzter = letzterKommentar(kommentare, cfg.skriptKennung);
      zustand.abgelehnt.push(umsetzer);
      zustand.letzter = null;
      const andere = Object.keys(cfg.agenten).filter((a) => cfg.agenten[a].rolle === 'umsetzer' && !zustand.abgelehnt.includes(a));
      if (andere.length === 0) return ende('alle Umsetzer haben abgelehnt, Ticket bitte klären');
      if (!(await io.bestaetige(`Mit ${andere[0]} als Umsetzer neu starten?`, `${umsetzer} lehnt ${ticket} ab:\n${kurz(letzter?.text, 12)}`))) return ende(`${umsetzer} hat abgelehnt`);
      io.beads.labelEntfernen(ticket, cfg.labels.falscherAgent, cfg.skriptKennung);
      umsetzer = andere[0];
      zustand.umsetzer = umsetzer;
      zustand.letzter = null;
      continue;
    } else if (labels.has(cfg.labels.review)) {
      const anzahl = anzahlReviews(kommentare, cfg.reviewer);
      // Ab reviewsBisRueckfrage entscheidet der Mensch vor jedem weiteren
      // Review, ob es sich noch lohnt (kein festes Ende).
      if (anzahl >= cfg.reviewsBisRueckfrage) {
        const letztesReview = [...kommentare].reverse().find((k) => k.author === cfg.reviewer);
        const empfehlung = empfehlungDes(kommentare, umsetzer, cfg.reviewer);
        const details = `${anzahl} Reviews erreicht. Letztes Review von ${cfg.reviewer}:\n${kurz(letztesReview?.text, 8)}\nEmpfehlung ${umsetzer}: ${empfehlung ?? 'keine Empfehlung'}`;
        if (!(await io.bestaetige('Lohnt sich ein weiteres Review?', details))) {
          return ende(`wartet auf den Menschen: nach ${anzahl} Reviews kein weiteres gewünscht`);
        }
      }
      let stand;
      try { stand = io.arbeitsstand?.(); } catch (err) { return ende(err.message); }
      const r = await schritt(cfg.reviewer, 'review', auftragReview({ ...ctx(), ticketText: ticketText(t, kommentare), arbeitsstand: stand }, anzahl + 1), null);
      if (r.stopp) return ende(r.stopp);
      const text = String(r.e.letzteNachricht ?? '').trim();
      if (!text) return ende(`${cfg.reviewer} hat kein Review ausgegeben${r.e.hinweis ? ` (${r.e.hinweis})` : ''}`);
      io.beads.kommentiere(ticket, text, cfg.reviewer);
      const zusatz = zusatzFuer(labels);
      if (zusatz) zustand.zusatz = zusatz;
      zustand.letzter = zusatz ? 'zusatz-offen' : 'review';
      zustand.reviewer = [cfg.reviewer];
      io.speichereZustand(zustand);
      io.beads.labelEntfernen(ticket, cfg.labels.review, cfg.skriptKennung);
      io.melde(`    ${cfg.reviewer}:\n${kurz(text)}`);
    } else if (zustand.letzter === 'zusatz-offen') {
      const stopp = await zusatzReview();
      if (stopp) return ende(stopp);
    } else if (!zustand.letzter) {
      const r = await schritt(umsetzer, 'umsetzen', auftragUmsetzen(ctx()), zustand.sitzungen[umsetzer]);
      if (r.stopp) return ende(r.stopp);
      if (r.e.sitzung) zustand.sitzungen[umsetzer] = r.e.sitzung;
      nachUmsetzer('umsetzen');
    } else if (zustand.letzter === 'review') {
      const r = await schritt(umsetzer, 'bewerten', auftragBewerten({ ...ctx(), reviews: anzahlReviews(kommentare, cfg.reviewer) }, zustand.reviewer), zustand.sitzungen[umsetzer]);
      if (r.stopp) return ende(r.stopp);
      if (r.e.sitzung) zustand.sitzungen[umsetzer] = r.e.sitzung;
      nachUmsetzer('bewerten');
    } else {
      zustand.letzter = null;
      return ende(anzahlReviews(kommentare, cfg.reviewer) > 0
        ? 'wartet auf den Menschen (Commit-Freigabe, Schließen)'
        : 'Umsetzer hat ohne Review-Label aufgehört, bitte Ticket ansehen');
    }

    io.speichereZustand(zustand);
    const neu = letzterKommentar(io.beads.kommentare(ticket));
    if (neu && neu.author !== cfg.reviewer) io.melde(`    ${neu.author}:\n${kurz(neu.text)}`);
    if (einSchritt && !(await io.bestaetige('Weiter mit dem nächsten Schritt?'))) return ende('angehalten nach einem Schritt');
  }
}

module.exports = { lauf, ticketText, anzahlReviews, kurz, empfehlungDes, auftragUmsetzen, auftragBewerten, auftragAntwort, auftragReview, auftragZusatzReview };
