import assert from 'node:assert/strict';
import { test } from 'node:test';
import { classifySport } from './news/classify.js';
import { mentionsBetting, neutralizeSponsors, isNoiseParagraph, isPaywalled } from './news/clean.js';
import { firstImageIn, paragraphsFromHtml, scheduleLines, looksTruncated, parseArticlePage, toIsoDate } from './news/extract.js';
import { finalize } from './news/update.js';

const sportOnly = { id: 'x', name: 'X', sportOnly: true };
const recent = new Date(Date.now() - 3600000).toISOString();
const body = ['O Benfica venceu o jogo de ontem com um golo do avançado no segundo tempo, perante muitos adeptos no estádio, numa noite em que a equipa voltou a mostrar a solidez defensiva das últimas semanas.',
  'O treinador elogiou a equipa e lembrou que o campeonato ainda vai longo, com vários jogos difíceis pela frente nesta época, a começar pela deslocação ao Dragão já no próximo fim de semana.'];

test('sport comes from the URL section, then title words, then a football-talking body', () => {
  assert.equal(classifySport({ link: 'https://www.record.pt/modalidades/tenis/detalhe/x', title: 'Sabalenka vence' }), 'Ténis');
  assert.equal(classifySport({ link: 'https://www.rtp.pt/noticias/desporto/x', title: 'Portugal na final olímpica de futsal' }, sportOnly), 'Futsal');
  assert.equal(classifySport({ link: 'https://x.pt/a', title: 'Benfica vence Sporting e conquista Supertaça de hóquei em patins' }, sportOnly), 'Hóquei em Patins');
  assert.equal(classifySport({ link: 'https://x.pt/a', title: 'Norris vence GP do Brasil de Fórmula 1' }, sportOnly), 'Motores');
  assert.equal(classifySport({ link: 'https://x.pt/a', title: 'Endrick tranquiliza Mourinho', body: body.join(' ') }, sportOnly), 'Futebol');
});

test('general news from sport papers is not published', () => {
  assert.equal(classifySport({ link: 'https://www.record.pt/fora-de-campo/detalhe/x', title: 'Benfica' }, sportOnly), null);
  assert.equal(classifySport({ link: 'https://x.pt/a', category: 'Mau Tempo', title: 'Alerta' }, sportOnly), null);
  assert.equal(classifySport({ link: 'https://www.abola.pt/noticias/depressao-charles-1', title: 'Depressão Charles: saiba o que fazer',
    body: 'Escolas e serviços fechados. O IPMA emitiu aviso vermelho para oito distritos.' }, sportOnly), null);
  assert.equal(classifySport({ link: 'https://x.pt/a', title: 'Benfica explica lesões' }, { sportOnly: false }), 'Futebol');
});

test('betting promotion is rejected; league sponsor names and ordinary "aposta" are not', () => {
  assert.ok(mentionsBetting('Os melhores bónus de boas-vindas das casas de apostas'));
  assert.ok(mentionsBetting('Odds para o clássico: aposte já'));
  assert.ok(mentionsBetting('Conteúdo patrocinado'));
  assert.ok(!mentionsBetting('Jogador cresce para ser a próxima aposta de Paulo Fonseca'));
  assert.ok(!mentionsBetting('O Benfica lidera a Liga Portugal Betclic'));
  assert.ok(!mentionsBetting('Jogadores suspensos por apostas ilegais'));
  assert.equal(neutralizeSponsors('lidera a Liga Portugal Betclic e a I Liga Betclic'), 'lidera a Liga Portugal e a I Liga');
  assert.equal(neutralizeSponsors('a Liga Betclic de basquetebol e a Liga 3 Placard'), 'a Liga de basquetebol e a Liga 3');
});

test('article body keeps the story and drops promos, embeds, bylines and related links', () => {
  const html = `<p>10 Nov 2026 | 11:18 | Por</p><p>Receba as principais notícias no seu WhatsApp!</p>
    <p>${body[0]}</p><blockquote class="twitter-tweet"><p>Tweet text that is long enough to count as a paragraph here</p></blockquote>
    <p><a href="/x">Leia também: outro artigo que não interessa nada ao leitor deste</a></p>
    <p>Aposte já com o código promocional e ganhe uma freebet de boas-vindas no casino.</p>
    <p>${body[1]}</p><p>Tomás da Cunha arrasa Benfica: "Foi o período mais difícil"</p>`;
  assert.deepEqual(paragraphsFromHtml(html), body);
  assert.ok(isNoiseParagraph('pic.twitter.com/yGmVqINYfb — Fabrizio Romano'));
  assert.ok(looksTruncated(['Primeira parte.', 'E depois o treinador disse que […]']));
  assert.ok(isPaywalled('<script>{"isAccessibleForFree": false}</script>', 'https://x.pt/a'));
});

test('a full page goes through Readability with its share image and date', () => {
  const page = `<html><head><title>T</title><meta property="og:image" content="https://img.example/a.jpg">
    <meta property="article:published_time" content="2026-11-10T10:00:00+00:00"></head>
    <body><nav>Menu</nav><article><h1>T</h1>${body.map(p => `<p>${p}</p>`).join('')}<p>${body[0].replace('ontem', 'anteontem')}</p></article>
    <footer><p>Todos os direitos reservados ao jornal e aos seus autores, 2026.</p></footer></body></html>`;
  const parsed = parseArticlePage(page, 'https://x.pt/a');
  assert.equal(parsed.image, 'https://img.example/a.jpg');
  assert.equal(parsed.pubDate, '2026-11-10T10:00:00.000Z');
  assert.equal(parsed.paragraphs.length, 3);
  assert.equal(toIsoDate('2026-07-01 20:00'), '2026-07-01T19:00:00.000Z'); // Lisbon summer time
});

test('only complete, recent, sport articles are published', () => {
  const ok = finalize({ link: 'https://x.pt/a', title: 'Benfica vence o clássico', pubDate: recent, paragraphs: body }, sportOnly);
  assert.equal(ok.sport, 'Futebol');
  assert.equal(ok.paragraphs.length, 2);
  assert.equal(finalize({ link: 'https://x.pt/a', title: 'Benfica vence o clássico', pubDate: recent, paragraphs: [body[0]] }, sportOnly), 'no_full_text');
  assert.equal(finalize({ link: 'https://x.pt/a', title: 'Benfica vence o clássico', pubDate: '2020-01-01T00:00:00Z', paragraphs: body }, sportOnly), 'old_or_undated');
  assert.match(finalize({ link: 'https://x.pt/a', title: 'As melhores odds para o clássico', pubDate: recent, paragraphs: body }, sportOnly), /^betting/);
});

test('football words do not make a /modalidades/ story football', () => {
  const link = 'https://www.ojogo.pt/modalidades/artigo/x/1';
  assert.equal(classifySport({ link, title: 'Portugal quer repetir em Los Angeles sucesso olímpico na pista', lead: 'O selecionador falou do Mundial.', body: 'O ciclismo de pista português prepara os Jogos.' }, sportOnly), 'Ciclismo');
  assert.equal(classifySport({ link, title: 'Seis canoístas em Paris', body: 'O treinador quer mais.' }, sportOnly), 'Outras modalidades');
  assert.equal(classifySport({ link, title: 'Benfica vence em andebol' }, sportOnly), 'Andebol');
});

test('emoji and logos are never a story picture', () => {
  const emoji = 'https://s.w.org/images/core/emoji/17.0.2/72x72/1f384.png';
  assert.equal(firstImageIn(`<img src="${emoji}"><img src="https://x.pt/foto.jpg">`), 'https://x.pt/foto.jpg');
  assert.equal(firstImageIn(`<img src="${emoji}">`), '');
  assert.equal(finalize({ link: 'https://x.pt/a', title: 'Benfica vence o clássico', pubDate: recent, paragraphs: body, image: emoji }, sportOnly).image, null);
});

test('the games listed in a story about free games are kept, however the page lists them', () => {
  const lines = ['Sábado, 26 de dezembro', '12h30: Aston Villa x Leeds United', '20h00: Newcastle x Manchester City'];
  const intro = '<p>Basta ter uma conta gratuita, sem subscrição.</p>';
  for (const html of [`<p>${lines.join('<br>')}</p>`, `<h3>${lines[0]}</h3><ul><li><b>12h30:</b> Aston Villa x Leeds United</li><li>${lines[2]}</li></ul>`, lines.map(l => `<p>${l}</p>`).join('')]) {
    assert.deepEqual(scheduleLines(intro + html), lines);
  }
  assert.deepEqual(scheduleLines(`<p>${lines.join('<br>')}</p>`), []);
});
