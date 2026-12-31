# Favoritos, contas, notícias e jornais

Tudo funciona com software gratuito e fontes públicas. Não é preciso cartão, nem um serviço pago de IA ou de APIs.

## Experimentar no computador

```powershell
npm ci
npm ci --prefix frontend
npm run dev
```

Abrir `http://localhost:5173`. Para testar as contas localmente, ver a secção "Testing on your computer" em [accounts-setup.md](accounts-setup.md).

## Secções

O site é um guia em lista: um jogo por linha (hora, equipas, competição, canal), com uma cor por desporto. No computador, a barra lateral tem as secções (**Jogos**, **Favoritos**, **Notícias**) e, nos Jogos, os desportos e as competições. No telemóvel, as secções ficam numa barra em baixo e os filtros por cima da lista. Tocar num jogo abre as opções: seguir uma das equipas, guardar o jogo, calendário e fontes. Cada secção tem endereço próprio (`#/noticias`, …).

**Definições** permite escolher o tamanho do texto e a língua.

## Minhas equipas e contas

- Qualquer pessoa pode seguir clubes, seleções e jogos individuais, sem conta. As escolhas ficam guardadas no aparelho.
- Com sessão iniciada (Google ou email e palavra-passe), as escolhas ficam também na conta e aparecem em todos os aparelhos. Ao entrar, as escolhas do aparelho e da conta são juntadas.
- Seguir uma seleção ("Portugal") inclui as suas equipas jovens.
- Ao seguir um jogo, o site pede autorização para avisar quando ele começar.

As contas usam o plano gratuito do Supabase: autenticação e uma tabela `preferences` protegida por row-level security (cada pessoa só lê e altera a sua linha). Ativação passo a passo: [accounts-setup.md](accounts-setup.md). Sem essa configuração, o site funciona só com favoritos guardados em cada aparelho.

O servidor FastAPI com contas SQLite (`backend/app/accounts.py`) continua disponível para uso local, mas o site publicado já não o usa.

## Notícias

```powershell
npm run update:news
```

`scripts/news/update.js` recolhe as notícias das fontes em [`scripts/news/sources.js`](../scripts/news/sources.js) e só publica uma notícia quando:

1. vem de uma secção de desporto e tem um desporto atribuído (Futebol, Futsal, Basquetebol, Andebol, Hóquei em Patins, Voleibol, Ténis, Ciclismo, Motores, Atletismo ou Outras modalidades). Notícias gerais de jornais desportivos (meteorologia, política…) ficam de fora;
2. não promove apostas, casinos ou conteúdo patrocinado. Os nomes de patrocinadores nas competições ("Liga Portugal Betclic") passam a "Liga Portugal". Notícias jornalísticas sobre casos de apostas ilegais não são publicidade e continuam;
3. o texto completo foi extraído (Mozilla Readability ou o conteúdo completo do feed), sem paywall e sem estar cortado. Parágrafos de publicidade, partilhas, "leia também" e publicações de redes sociais são removidos.

Cada execução reaproveita as notícias já publicadas e guarda as últimas 72 horas. Se nada passar as regras, o ficheiro anterior mantém-se.

Fontes retiradas: o feed "desporto" do Observador (devolve notícias gerais), Maisfutebol (HTTP 403) e SAPO Desporto (feed vazio).

O texto completo pertence a cada publicação: o leitor indica sempre a fonte e liga ao artigo original.

## Jornais

**Oculto desde 31 de dezembro de 2026.** O giornalone.it, de onde vinham as capas, passou a enviar uma imagem de substituição e as suas regras proíbem republicá-las sem autorização escrita. A recolha está parada, `newspapers.json` está vazio e o separador não aparece no site nem na app. Se houver autorização: repor a secção em `App.jsx` e no `manifest.json`, `Tab.shown` em `MainActivity.kt`, a leitura de `newspapers.json` em `AppModel.kt` e os passos em `scrape.yml`. O resto desta secção descreve como funcionava.

A secção mostra a capa mais recente de cada jornal, com a sua data: primeiro os desportivos, e os generalistas por país. Também se pode escolher um dia específico. Capas que não carregam ficam escondidas. O arquivo guarda 14 dias. Cada execução do GitHub Actions começa pelo arquivo publicado, por isso as capas acumulam-se sem ser preciso fazer commit dos dados.

## Verificação

```powershell
node --test scripts/test_news.js scripts/test_data_integrity.js scripts/test_preferences.js
python -m unittest discover -s backend
npm run build
```
