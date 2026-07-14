import asyncio
import logging
from app.scrapers.xmltv import XMLTVScraper
from app.scrapers.news import NewsScraper
from app.filtering import should_include

logging.basicConfig(level=logging.INFO)

async def main():
    print("Running XMLTV Scraper...")
    xml_scraper = XMLTVScraper()
    xml_events = await xml_scraper.fetch_schedule()
    
    print("\nRunning News Scraper...")
    news_scraper = NewsScraper()
    news_events = await news_scraper.fetch_schedule()
    
    print("\n--- XMLTV Events matching England/Norway ---")
    for e in xml_events:
        combined = f"{e.title} {e.competition}".lower()
        if "inglaterra" in combined or "noruega" in combined:
            # Check if it should be included
            inc = should_include(e.title, e.competition, e.extra)
            print(f"[{e.channel}] Title: {e.title} | Comp: {e.competition} | Time: {e.start_time} | ShouldInclude: {inc}")
            
    print("\n--- News Events matching England/Norway ---")
    for e in news_events:
        combined = f"{e.title} {e.competition}".lower()
        if "inglaterra" in combined or "noruega" in combined:
            inc = should_include(e.title, e.competition, e.extra)
            print(f"[{e.channel}] Title: {e.title} | Comp: {e.competition} | Time: {e.start_time} | ShouldInclude: {inc}")

if __name__ == "__main__":
    import os
    os.environ["GEMINI_API_KEY"] = "AQ.Ab8RN6KWPWvpQ4MN28aL56az7uMJAdSX4u6_cGy9pUSLR_KrCQ"
    asyncio.run(main())
