/**
 * News sources. All public and free.
 *   kind 'rss'  — RSS feed; fullTextInFeed means <content:encoded> holds the whole article.
 *   kind 'page' — no usable feed; article links are collected from a listing page.
 *   sportOnly   — the source/section publishes only sport, so an article without a
 *                 more specific sport word is football (the dominant topic).
 *   linkPattern — only links matching it are articles (skips transfer tables, videos...).
 *
 * Removed: Observador's "desporto" feed (it returns general news), Maisfutebol (HTTP 403)
 * and SAPO Desporto (empty feed).
 */
export const SOURCES = [
  { id: 'noticiasaominuto', name: 'Notícias ao Minuto', kind: 'rss', url: 'https://www.noticiasaominuto.com/rss/desporto', sportOnly: true, fullTextInFeed: true },
  { id: 'zerozero', name: 'ZeroZero', kind: 'rss', url: 'https://www.zerozero.pt/rss/noticias.php', sportOnly: true, linkPattern: /zerozero\.pt\/noticias\// },
  { id: 'rtp', name: 'RTP Desporto', kind: 'rss', url: 'https://www.rtp.pt/noticias/rss/desporto', sportOnly: true, linkPattern: /rtp\.pt\/noticias\// },
  { id: 'record', name: 'Record', kind: 'rss', url: 'https://www.record.pt/rss', sportOnly: true, linkPattern: /record\.pt\/(?!multimedia|fora-de-campo)/ },
  { id: 'abola', name: 'A Bola', kind: 'page', url: 'https://www.abola.pt/ultimas-noticias', sportOnly: true, linkPattern: /^https:\/\/www\.abola\.pt\/noticias\/[a-z0-9-]+-\d{10,}$/ },
  { id: 'ojogo', name: 'O Jogo', kind: 'page', url: 'https://www.ojogo.pt/', sportOnly: true, linkPattern: /^https:\/\/www\.ojogo\.pt\/[a-z0-9-]+(?:\/[a-z0-9-]+)?\/artigo\/[a-z0-9-]+\/\d+$/ },
  { id: 'bolanarede', name: 'Bola na Rede', kind: 'rss', url: 'https://bolanarede.pt/feed/', sportOnly: true, fullTextInFeed: true },
  { id: 'glorioso1904', name: 'Glorioso 1904', kind: 'rss', url: 'https://glorioso1904.pt/feed/', sportOnly: true },
  { id: 'leonino', name: 'Leonino', kind: 'rss', url: 'https://leonino.pt/feed/', sportOnly: true },
];

export const HEADERS = {
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
  'Accept-Language': 'pt-PT,pt;q=0.9,en;q=0.6',
};
