// Einstiegsseite (index.html ohne ?anlage=): schlichte Liste aller Anlagen aus
// anlagen/katalog.json, gruppiert nach Gebäude und Verteiler. Jeder Eintrag
// ist ein Link auf die Simulation per Direkt-URL (?anlage=<pfad>).

function el(tag, attrs = {}, text) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  if (text !== undefined) e.textContent = text;
  return e;
}

export function anlagenLink(pfad) {
  return `?anlage=${encodeURI(pfad)}`;
}

export const EinstiegView = {
  renderFehler(container, nochmal) {
    container.replaceChildren();
    container.appendChild(el('h1', {}, 'TREI Prüfungs-Simulator'));
    container.appendChild(el('p', { 'data-einstieg-fehler': '' },
      'Die Liste der Anlagen konnte nicht geladen werden. Bitte Verbindung prüfen und erneut versuchen.'));
    const knopf = el('button', { type: 'button', 'data-einstieg-nochmal': '' }, 'Erneut versuchen');
    knopf.addEventListener('click', nochmal);
    container.appendChild(knopf);
  },

  render(katalog, container) {
    container.replaceChildren();
    container.appendChild(el('h1', {}, 'TREI Prüfungs-Simulator'));
    for (const gebaeude of katalog.gebaeude) {
      const abschnitt = el('section', { 'data-gebaeude': gebaeude.id });
      abschnitt.appendChild(el('h2', {}, gebaeude.name));
      for (const verteiler of gebaeude.verteiler) {
        abschnitt.appendChild(el('h3', { 'data-verteiler': verteiler.id, 'data-etage': verteiler.etage }, verteiler.label));
        const liste = el('ul');
        for (const anlage of verteiler.anlagen) {
          const eintrag = el('li');
          eintrag.appendChild(el('a', { href: anlagenLink(anlage.pfad), 'data-anlage': anlage.pfad }, anlage.titel));
          eintrag.appendChild(document.createTextNode(` (${anlage.art === 'demo' ? 'Demo' : 'Testcase'})`));
          liste.appendChild(eintrag);
        }
        abschnitt.appendChild(liste);
      }
      container.appendChild(abschnitt);
    }
  }
};
