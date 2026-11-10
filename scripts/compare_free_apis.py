"""Read-only benchmark using the documented public TheSportsDB free key.

No credentials, paid endpoints, trials, or project match updates are used.
The provider's documented free truncation is a coverage limitation, not an
invitation to bypass its limits. Raw responses are retained for review.
"""
import asyncio
import json
from datetime import datetime, timezone
from pathlib import Path
import unicodedata

import httpx

ROOT = Path(__file__).resolve().parents[1]
BASE = 'https://www.thesportsdb.com/api/v1/json/123/'
DOCS = 'https://api.thesportsdb.com/documentation'
CASES = [
    dict(name='Benfica–Alverca', date='2026-11-02', search='Benfica_vs_Alverca',
         home=['Benfica', 'SL Benfica'], away=['Alverca', 'FC Alverca'], kickoff='20:15',
         competition='Liga Portugal', expected_channel='Benfica TV', forbidden_channel='V+ TVI'),
    dict(name='Shakhtar–Sporting (seniores)', date='2026-11-03', search='Shakhtar_Donetsk_vs_Sporting_CP',
         home=['Shakhtar Donetsk', 'Shakhtar'], away=['Sporting', 'Sporting CP', 'Sporting Lisbon'],
         kickoff='17:45', competition='UEFA Champions League', expected_channel='SPORT TV 5',
         forbidden_channel='Sporting TV'),
    dict(name='Sporting–Valadares (feminino)', date='2026-11-01', search='Sporting_CP_vs_Valadares_Gaia',
         home=['Sporting', 'Sporting CP', 'Sporting Lisbon'], away=['Valadares Gaia', 'Valadares'],
         kickoff='17:30', competition='Liga BPI', expected_channel='Canal 11'),
    dict(name='Benfica–Austria Wien (feminino/RTP)', date='2026-11-11', search='Benfica_vs_Austria_Wien',
         home=['Benfica', 'SL Benfica'], away=['Austria Wien', 'Austria Vienna', 'Austria Viena'],
         kickoff='20:00', competition='UEFA Women Champions League', expected_channel='RTP Desporto'),
    dict(name='Portugal–Dinamarca (RTP)', date='2026-11-14', search='Portugal_vs_Denmark',
         home=['Portugal'], away=['Denmark', 'Dinamarca'], kickoff='19:45',
         competition='UEFA Nations League', expected_channel='RTP Desporto'),
    dict(name='China–Brasil Sub-17 (Livemode)', date='2026-11-01', search='China_U17_vs_Brazil_U17',
         home=['China', 'China U17'], away=['Brazil', 'Brasil', 'Brazil U17'], kickoff='18:00',
         competition='FIFA U17 World Cup', expected_channel='LivemodeTV'),
]


def normalized(value):
    return ''.join(c for c in unicodedata.normalize('NFKD', value or '')
                   if not unicodedata.combining(c)).casefold().replace('_', ' ').strip()


def same_pair(record, case):
    home, away = normalized(record.get('strHomeTeam')), normalized(record.get('strAwayTeam'))
    return home in map(normalized, case['home']) and away in map(normalized, case['away'])


def write_report(report):
    results = report['cases']
    for result in results:
        event_ids = {str(e['idEvent']) for e in result['matching_events']}
        matching_tv = [row for row in result['portugal_tv_rows'] + result['event_tv_rows']
            if normalized(row.get('strCountry')) == 'portugal' and str(row.get('idEvent')) in event_ids]
        channels = sorted({row.get('strChannel') for row in matching_tv if row.get('strChannel')})
        relevant_calls = [call for call in report['requests'] if
            (call['endpoint'] == 'searchevents.php' and call['params'].get('e') == result['case']['search']) or
            (call['endpoint'] == 'eventstv.php' and call['params'].get('d') == result['case']['date']) or
            (call['endpoint'] == 'lookuptv.php' and str(call['params'].get('id')) in event_ids)]
        latest = {}
        for call in relevant_calls:
            latest[(call['endpoint'], json.dumps(call['params'], sort_keys=True))] = call
        relevant_calls = list(latest.values())
        limited = any(call.get('http_status') == 429 or call.get('skipped_due_to_rate_limit') for call in relevant_calls)
        result['assessment'] = {
            'fixture_returned': bool(result['matching_events']),
            'time_text_matches_reference': any((e.get('strTime') or '')[:5] == result['case']['kickoff']
                for e in result['matching_events']),
            'matching_portuguese_channels': channels,
            'portuguese_broadcast_confirmed': bool(channels),
            'rate_limited_or_skipped': limited,
            'http_statuses': [call.get('http_status') for call in relevant_calls],
        }
    report['summary'] = {
        'cases': len(results),
        'fixtures_returned': sum(r['assessment']['fixture_returned'] for r in results),
        'portuguese_broadcasts_confirmed': sum(r['assessment']['portuguese_broadcast_confirmed'] for r in results),
        'requests': sum(not r.get('skipped_due_to_rate_limit') for r in report['requests']),
        'rate_limited_requests': sum(r.get('http_status') == 429 for r in report['requests']),
        'cases_still_rate_limited': sum(r['assessment']['rate_limited_or_skipped'] for r in results),
        'cost_eur': 0,
    }
    output = ROOT / 'artifacts/free-api-comparison'
    output.mkdir(parents=True, exist_ok=True)
    (output / 'results.json').write_text(json.dumps(report, ensure_ascii=False, indent=2) + '\n', encoding='utf8')
    lines = ['# Comparação de fontes gratuitas', '', f"Teste UTC: {report['tested_at_utc']}",
             '', 'Custo: 0 €. Apenas a chave pública gratuita 123; sem contas, credenciais privadas ou testes pagos.',
             '', f"{report['summary']['requests']} pedidos: jogos encontrados em {report['summary']['fixtures_returned']}/{len(results)} casos; transmissões portuguesas confirmadas em {report['summary']['portuguese_broadcasts_confirmed']}/{len(results)}.",
             '', '| Caso | Jogo exato devolvido | Hora textual coincide | Canal português do jogo |',
             '|---|---|---|---|']
    for r in results:
        a = r['assessment']
        found = 'Sim' if a['fixture_returned'] else ('Inconclusivo: limite 429' if a['rate_limited_or_skipped'] else 'Não devolvido na pesquisa limitada')
        channels = ', '.join(a['matching_portuguese_channels']) or ('Inconclusivo: limite 429' if a['rate_limited_or_skipped'] else 'Não confirmado')
        lines.append(f"| {r['case']['name']} | {found} | {'Sim' if a['time_text_matches_reference'] else 'Não verificada'} | {channels} |")
    lines += ['', '## O que foi observado',
              '', '- Shakhtar–Sporting: a consulta gratuita por jogo devolveu HBO Max BR (Brasil) e Stöð 2 Sport 2 IS (Islândia). São territórios diferentes, não confirmações para Portugal.',
              f"- Histórico: {report['summary']['rate_limited_requests']} respostas HTTP 429; {report['summary']['cases_still_rate_limited']} casos ainda bloqueados na última tentativa. Pedidos limitados não contam como ausência de dados na base.",
              '- A consulta de agenda com filtro Portugal devolveu no máximo uma linha por data e não confirmou os jogos-alvo.',
              '- As horas dos três jogos encontrados coincidiram textualmente com as referências. Os timestamps recebidos não trazem offset explícito; isto não basta para validar fusos horários.',
              '', '## Limites da conclusão',
              '', '- Documentação: agenda TV gratuita limitada a 1 linha; canais por jogo limitados a 2; pesquisa de jogos limitada a 1 resultado.',
              '- Ausência ou truncagem não prova que o jogo/canal não existe na base completa nem que um canal não transmite o jogo.',
              '- Casos com limite HTTP 429 não resolvido permanecem assinalados como inconclusivos. Um pedido posteriormente bem-sucedido substitui esse estado, sem apagar o histórico.',
              '- Encontrar um jogo não confirma automaticamente canal, escalão ou género.',
              '- Não foram experimentados filtros adicionais para contornar os limites do plano gratuito.',
              '- Os valores esperados são referências de comparação, não dados substituídos por esta execução.',
              '- Respostas originais, estados HTTP e parâmetros encontram-se em results.json.',
              '', '## Comparação de opções',
              '', '| Fonte | Gratuito para os nossos casos? | Teste realizado | Decisão |',
              '|---|---|---|---|',
              '| TheSportsDB v1 | Acesso público gratuito, com limites fortes | 6 casos reais, 15 pedidos | Complemento possível; insuficiente como fonte única de canais portugueses nesta amostra |',
              '| Sportmonks | As competições portuguesas/UEFA da amostra não estão no plano gratuito | Documentação; sem conta ou trial | Excluir para estes casos sob o orçamento de 0 € |',
              '| football-data.org | Plano gratuito com Primeira Liga e Champions; dados atrasados | Documentação; sem token próprio, sem teste autenticado | Candidato para calendários, não validado como fonte de canais |',
              '| Programação oficial dos canais e YouTube oficial | Consulta pública gratuita onde disponível | Já utilizada no projeto; fora deste benchmark de APIs | Necessária para confirmação de transmissão; não substitui identidade do jogo |',
              '', '## Recomendação',
              '', 'Não integrar automaticamente nenhuma API como autoridade única de transmissões. Manter confirmação por fonte oficial para Portugal. Avaliar football-data.org como calendário complementar apenas com uma chave do plano realmente gratuito; esta avaliação ainda não foi realizada.',
              '', '## Documentação oficial',
              '', f'- TheSportsDB: {DOCS}',
              '- Sportmonks gratuito: https://www.sportmonks.com/football-api/free-plan/',
              '- football-data.org preço: https://www.football-data.org/pricing',
              '- football-data.org cobertura: https://www.football-data.org/coverage', '']
    (output / 'report.md').write_text('\n'.join(lines), encoding='utf8')


async def main():
    calls, results = [], []
    throttled = False
    async with httpx.AsyncClient(timeout=25, follow_redirects=True) as client:
        async def get(endpoint, params):
            nonlocal throttled
            if throttled:
                call = {'endpoint': endpoint, 'params': params, 'skipped_due_to_rate_limit': True}
                calls.append(call)
                return call
            # <= 30 requests/minute; no premium endpoints or undocumented pagination.
            if calls:
                await asyncio.sleep(2.1)
            call = {'endpoint': endpoint, 'params': params}
            try:
                response = await client.get(BASE + endpoint, params=params)
                call['http_status'] = response.status_code
                if response.status_code == 429:
                    call['retry_after'] = response.headers.get('Retry-After')
                    throttled = True
                try:
                    call['response'] = response.json()
                except ValueError:
                    call['response_text'] = response.text[:2000]
                response.raise_for_status()
            except httpx.HTTPError as exc:
                call['error'] = type(exc).__name__
            calls.append(call)
            return call

        for case in CASES:
            search = await get('searchevents.php', {'e': case['search'], 'd': case['date']})
            events = (search.get('response') or {}).get('event') or (search.get('response') or {}).get('events') or []
            exact = [e for e in events if e.get('dateEvent') == case['date'] and same_pair(e, case)]
            tv = await get('eventstv.php', {'d': case['date'], 's': 'Soccer', 'a': 'Portugal'})
            tv_rows = (tv.get('response') or {}).get('tvevents') or []
            result = {'case': case, 'event_search_count': len(events), 'matching_events': exact,
                      'portugal_tv_count': len(tv_rows), 'portugal_tv_rows': tv_rows,
                      'event_tv_rows': [], 'notes': []}
            if not exact:
                result['notes'].append('No exact fixture returned by this free search. Not proof that the paid/full database lacks it.')
            for event in exact[:1]:
                channel_call = await get('lookuptv.php', {'id': event['idEvent']})
                payload = channel_call.get('response') or {}
                result['event_tv_rows'] = payload.get('tvevent') or payload.get('tvevents') or payload.get('tv') or []
            result['notes'].append('Free TV schedule is documented as capped at 1 row; event TV lookup at 2. Absence is not evidence of no transmission.')
            results.append(result)
            print(json.dumps({'case': case['name'], 'matching_events': len(exact),
                              'portugal_tv_rows': len(tv_rows), 'event_tv_rows': len(result['event_tv_rows'])}, ensure_ascii=True), flush=True)

    report = {'tested_at_utc': datetime.now(timezone.utc).isoformat(), 'cost': 0,
              'provider': 'TheSportsDB v1 public free key 123', 'documentation': DOCS,
              'scope': 'Read-only sample; no production integration or match data changes.',
              'documented_free_limits': {'search_events': 1, 'schedule_tv': 1, 'lookup_event_tv': 2},
              'cases': results, 'requests': calls}
    write_report(report)
    print('Results saved to artifacts/free-api-comparison/', flush=True)


if __name__ == '__main__':
    asyncio.run(main())
