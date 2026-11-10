# Contas, demo e dados

Todas as funcionalidades aqui implementadas usam software gratuito e fontes públicas. Não é necessária uma conta num fornecedor de APIs, um cartão ou um serviço de IA.

## Experimentar

Na raiz do projeto, depois de instalar as dependências:

```powershell
python -m pip install -r backend/requirements.txt
npm ci --prefix frontend
npm run server
```

Noutro terminal:

```powershell
npm run dev
```

Abrir `http://localhost:5173`. **Experimentar demo** permite visitar Jogos, Favoritos, Notícias e Jornais e alterar equipas, desportos e competições. A demo não cria uma conta: guarda as suas próprias preferências no navegador. O guia e as notícias mantêm as datas e fontes reais.

**Entrar / Criar conta** usa o servidor FastAPI. As preferências são privadas por conta e sobrevivem a novos logins e reinícios. Selecionar um clube acompanha as modalidades e os géneros com esse mesmo nome; equipas B e outros clubes com nomes diferentes continuam separados. Pode também adicionar uma equipa que ainda não tenha jogos no guia. Os Favoritos respeitam os desportos e as competições ocultos.

As estrelas de jogos continuam disponíveis aos visitantes. Numa conta ou na demo, as estrelas assinalam os jogos das equipas seguidas e abrem a gestão dessas equipas.

## SQLite

O servidor cria automaticamente `backend/data/matchfinder.sqlite3`. `MATCH_FINDER_DB` permite mudar o caminho. O ficheiro não entra no Git; deve ficar num volume persistente, com cópias de segurança, quando o servidor é alojado.

- `users`: identificação, hash scrypt com salt individual e preferências.
- `sessions`: hash dos tokens aleatórios e validade; cookie HttpOnly/SameSite, Secure em HTTPS.
- `login_attempts`: limitação de tentativas falhadas durante 15 minutos.
- `schedule_snapshots`: últimos 30 estados publicados do guia.
- `broadcast_claims`: fontes, programas, horários de emissão, decisões e ligação à atualização.

As alterações autenticadas verificam a origem. Não são guardadas palavras-passe nem tokens de sessão em texto simples. O sistema inclui registo/login/logout; recuperação de palavra-passe e verificação de email ainda não estão implementadas.

O guia é preparado separado do estado que a aplicação consulta. A publicação só acontece depois de guardar a transação SQLite. Um reinício recupera o último estado publicado. A recolha periódica decorre a cada três horas; `MATCH_FINDER_SCRAPE_ON_START=0` desativa apenas a recolha inicial para desenvolvimento. Usar um único processo de recolha.

## Notícias

```powershell
npm run update:news
```

A origem da aba vazia era um arquivo antigo combinado com um corte obrigatório de 24 horas na interface. O importador continua a procurar artigos recentes, mas a interface conserva o último arquivo quando as fontes falham e avisa se está desatualizado. Não inventa datas de publicação. As fontes RSS não dependem do acesso ao corpo completo de cada artigo. Um resultado completamente vazio não substitui o arquivo anterior.

Com sessão iniciada, a seleção é feita pelo nome das equipas e aliases nos títulos e resumos. Sem equipas selecionadas, o feed fica vazio com indicação para personalizar. Não existe substituição por notícias gerais. É uma correspondência textual conservadora, não uma classificação semântica infalível.

## Transmissões

O canal vem dos logótipos da própria linha do guia, nunca do filtro `id_canal` da página. São recolhidos todos os logótipos da linha. O horário de emissão é separado do início do jogo. Programas de estúdio, antevisões e resumos são rejeitados antes da associação às equipas. As categorias e o início do jogo exigem metadados da ficha da partida. Identificadores de fichas diferentes não são fundidos apenas por coincidirem os clubes e as horas.

Cada nova associação exige o endereço da fonte e fica no histórico. Os cartões apresentam as fontes das transmissões quando essa evidência está disponível. Isto reduz erros de importação e permite investigar os restantes; uma informação incorreta na própria fonte continua a exigir revisão.

Uma grelha XMLTV de um agregador, isoladamente, não pode acrescentar um canal: precisa de confirmação no guia da partida. Ligações dos canais oficiais RTP/YouTube são aceites pela identificação do próprio emissor. Canais lineares atribuídos a partidas simultâneas ficam retidos para revisão. As decisões ficam em `broadcast_claims`, incluindo `uncorroborated_broadcast` e `conflicting_channel_schedule`.

Para reaplicar esta política ao último arquivo e repetir apenas verificações de fichas que faltaram, pode executar `python scripts/review_broadcast_archive.py --retry-from caminho/arquivo-anterior.json`. O arquivo anterior fornece identificadores de partidas; os seus canais nunca são restaurados.

## Alojamento

GitHub Pages só executa a versão estática e a demo. **As contas reais precisam de FastAPI em execução e armazenamento persistente.** Para servir a aplicação inteira no próprio servidor, executar `npm run build` e `npm run server`: FastAPI serve `frontend/dist` e as rotas `/api` na mesma origem. Em alojamento público, usar HTTPS e configurar `FRONTEND_URL` para a origem exata. Nenhum alojamento externo foi contratado ou configurado nesta alteração.

Verificação:

```powershell
python -m unittest discover -s backend -p test_accounts.py
python -m unittest discover -s backend -p test_schedule_integrity.py
python -m unittest discover -s backend -p test_broadcast_policy.py
node --test scripts/test_preferences.js scripts/test_data_integrity.js
npm run build
```
