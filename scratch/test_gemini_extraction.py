import httpx
import json
from app.config import settings

# Sample articles from our RSS fetch
articles_block = """
[1] [Published: 2026-07-10] Title: DAZN transmite 5 jogos de pré-época de Benfica e Sporting - Record
    Snippet: A DAZN detém os direitos de transmissão dos particulares de Benfica e Sporting na pré-época de 2026/27. O calendário inclui Benfica x Flamengo a 11 de julho, Sporting x Celtic a 14 de julho, Benfica x Villarreal a 17 de julho, Sporting x Estrasburgo a 20 de julho e Sporting x Nottingham Forest a 31 de julho.
[2] [Published: 2026-07-10] Title: Vê os jogos de pré-época do Benfica na DAZN! | DAZN News Portugal - DAZN
    Snippet: A DAZN transmite em direto os jogos do Benfica contra o Flamengo e contra o Villarreal. O primeiro jogo é já este sábado, 11 de julho, às 19h30, contra o Flamengo. O segundo jogo é dia 17 de julho contra o Villarreal às 19h45.
"""

today_ref = "2026-07-11"

prompt = f"""You are a sports television guide parser.
Analyze the following list of Portuguese news articles and extract any UPCOMING sports match broadcasts mentioned in them.
For each article, you are provided with its title, description, and publication date (e.g., "[Published: 2026-07-08]").
Use the publication date of each article to resolve relative date expressions (such as "hoje", "amanhã", "esta quinta-feira", "no próximo sábado") to the exact date of the match.
Today's reference date in Europe/Lisbon is {today_ref}.

For each extracted match broadcast, return a JSON object with:
- "home_team": Home Team name (normalized, e.g. "Benfica" instead of "SL Benfica")
- "away_team": Away Team name (normalized, e.g. "St. Gallen" instead of "FC St. Gallen")
- "sport": "futebol", "futsal", or "outro"
- "gender": "Masculino" or "Feminino"
- "competition": Competition name (e.g. "UEFA Europa League", "Liga Portugal", or null if not specified)
- "kickoff_time": "YYYY-MM-DDTHH:MM:SS" (in Lisbon timezone). If kickoff time is not specified but only the date is known, use "YYYY-MM-DDT00:00:00". If the kickoff time is in the past compared to the publication date, discard it.
- "channels": A list of broadcasting TV channels or streaming platforms (e.g. ["BTV", "SIC", "LivemodeTV"], ["TVI", "Sport TV 1"], ["DAZN 1"]). Only extract actual broadcasters. Do NOT extract DAZN for World Cup (Mundial) matches as DAZN does not broadcast the World Cup in Portugal. Do not mistake the news publisher (such as DAZN, Flashscore, or a newspaper) for a broadcasting channel.

Output MUST be a single, valid JSON array containing only these match objects.
If no upcoming match broadcasts are mentioned in any of the articles, return an empty array: []
Do not write any commentary, explanations, markdown wrappers, or code blocks. Return only the raw JSON.

Articles to analyze:
{articles_block}
"""

async def run_test():
    gemini_url = f"https://generativelanguage.googleapis.com/v1beta/models/gemini-3.1-flash-lite:generateContent?key={settings.GEMINI_API_KEY}"
    payload = {
        "contents": [{
            "parts": [{
                "text": prompt
            }]
        }],
        "generationConfig": {
            "responseMimeType": "application/json",
            "temperature": 0.1
        }
    }
    
    async with httpx.AsyncClient() as client:
        res = await client.post(gemini_url, json=payload, timeout=25)
        print("Response Code:", res.status_code)
        print("Response Text:")
        print(res.text)

if __name__ == "__main__":
    import asyncio
    asyncio.run(run_test())
