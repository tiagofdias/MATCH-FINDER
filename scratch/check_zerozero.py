import asyncio
import logging
from app.scrapers.zerozero import ZeroZeroScraper
from app.filtering import should_include
from app.normalizer import parse_teams_from_title, detect_sport_and_gender

logging.basicConfig(level=logging.INFO)

async def main():
    scraper = ZeroZeroScraper()
    events = await scraper.fetch_schedule()
    print(f"\nFetched {len(events)} raw events from ZeroZero.")
    
    non_football = []
    feminine = []
    others = []
    
    for e in events:
        sport, gender = detect_sport_and_gender(e.title, e.competition)
        included = should_include(e.title, e.competition, e.extra)
        teams = parse_teams_from_title(e.title)
        
        info = {
            "title": e.title,
            "competition": e.competition,
            "channel": e.channel,
            "start_time": e.start_time,
            "sport": sport,
            "gender": gender,
            "included": included,
            "teams": teams
        }
        
        if sport != "Futebol":
            non_football.append(info)
        elif gender != "Masculino":
            feminine.append(info)
        else:
            others.append(info)
            
    print(f"\nNon-football events: {len(non_football)}")
    for x in non_football[:10]:
        print(f"  Title: {x['title']} | Sport: {x['sport']} | Included: {x['included']} | Teams: {x['teams']}")
        
    print(f"\nFeminine events: {len(feminine)}")
    for x in feminine[:10]:
        print(f"  Title: {x['title']} | Gender: {x['gender']} | Included: {x['included']} | Teams: {x['teams']}")

asyncio.run(main())
