/** The sports papers of the Papers section, in order. Their stories already come in news.json. */
export const PAPERS = ['A Bola', 'Record', 'O Jogo'];

/** SAPO shows the printed covers. Its rules allow links to its pages, not showing the covers elsewhere. */
export const COVERS = {
  sports: 'https://sapo.pt/noticias/jornais/desporto',
  all: 'https://sapo.pt/noticias/jornais',
};

/** Each paper with its newest stories; a paper without any is left out. */
export function paperHighlights(articles, count = 4) {
  return PAPERS.map(name => ({
    name,
    stories: articles.filter(a => a.source === name).sort((a, b) => Date.parse(b.pubDate) - Date.parse(a.pubDate)).slice(0, count),
  })).filter(p => p.stories.length > 0);
}
