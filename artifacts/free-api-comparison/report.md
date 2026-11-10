# Comparação de fontes gratuitas

Teste UTC: 2026-11-01T21:42:19.050259+00:00

Custo: 0 €. Apenas a chave pública gratuita 123; sem contas, credenciais privadas ou testes pagos.

18 pedidos: jogos encontrados em 3/6 casos; transmissões portuguesas confirmadas em 0/6.

| Caso | Jogo exato devolvido | Hora textual coincide | Canal português do jogo |
|---|---|---|---|
| Benfica–Alverca | Sim | Sim | Não confirmado |
| Shakhtar–Sporting (seniores) | Sim | Sim | Não confirmado |
| Sporting–Valadares (feminino) | Não devolvido na pesquisa limitada | Não verificada | Não confirmado |
| Benfica–Austria Wien (feminino/RTP) | Não devolvido na pesquisa limitada | Não verificada | Não confirmado |
| Portugal–Dinamarca (RTP) | Sim | Sim | Não confirmado |
| China–Brasil Sub-17 (Livemode) | Não devolvido na pesquisa limitada | Não verificada | Não confirmado |

## O que foi observado

- Shakhtar–Sporting: a consulta gratuita por jogo devolveu HBO Max BR (Brasil) e Stöð 2 Sport 2 IS (Islândia). São territórios diferentes, não confirmações para Portugal.
- Histórico: 3 respostas HTTP 429; 0 casos ainda bloqueados na última tentativa. Pedidos limitados não contam como ausência de dados na base.
- A consulta de agenda com filtro Portugal devolveu no máximo uma linha por data e não confirmou os jogos-alvo.
- As horas dos três jogos encontrados coincidiram textualmente com as referências. Os timestamps recebidos não trazem offset explícito; isto não basta para validar fusos horários.

## Limites da conclusão

- Documentação: agenda TV gratuita limitada a 1 linha; canais por jogo limitados a 2; pesquisa de jogos limitada a 1 resultado.
- Ausência ou truncagem não prova que o jogo/canal não existe na base completa nem que um canal não transmite o jogo.
- Casos com limite HTTP 429 não resolvido permanecem assinalados como inconclusivos. Um pedido posteriormente bem-sucedido substitui esse estado, sem apagar o histórico.
- Encontrar um jogo não confirma automaticamente canal, escalão ou género.
- Não foram experimentados filtros adicionais para contornar os limites do plano gratuito.
- Os valores esperados são referências de comparação, não dados substituídos por esta execução.
- Respostas originais, estados HTTP e parâmetros encontram-se em results.json.

## Comparação de opções

| Fonte | Gratuito para os nossos casos? | Teste realizado | Decisão |
|---|---|---|---|
| TheSportsDB v1 | Acesso público gratuito, com limites fortes | 6 casos reais, 15 pedidos | Complemento possível; insuficiente como fonte única de canais portugueses nesta amostra |
| Sportmonks | As competições portuguesas/UEFA da amostra não estão no plano gratuito | Documentação; sem conta ou trial | Excluir para estes casos sob o orçamento de 0 € |
| football-data.org | Plano gratuito com Primeira Liga e Champions; dados atrasados | Documentação; sem token próprio, sem teste autenticado | Candidato para calendários, não validado como fonte de canais |
| Programação oficial dos canais e YouTube oficial | Consulta pública gratuita onde disponível | Já utilizada no projeto; fora deste benchmark de APIs | Necessária para confirmação de transmissão; não substitui identidade do jogo |

## Recomendação

Não integrar automaticamente nenhuma API como autoridade única de transmissões. Manter confirmação por fonte oficial para Portugal. Avaliar football-data.org como calendário complementar apenas com uma chave do plano realmente gratuito; esta avaliação ainda não foi realizada.

## Documentação oficial

- TheSportsDB: https://api.thesportsdb.com/documentation
- Sportmonks gratuito: https://www.sportmonks.com/football-api/free-plan/
- football-data.org preço: https://www.football-data.org/pricing
- football-data.org cobertura: https://www.football-data.org/coverage
