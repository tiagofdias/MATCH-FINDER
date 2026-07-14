import asyncio
import os
import sys

# Ensure backend root is in python path
sys.path.append(os.path.dirname(os.path.abspath(__file__)))

from scrape_and_export import load_existing_matches
from app.scrapers.news import NewsScraper

async def test_scraper():
    print("Testing NewsScraper...")
    load_existing_matches()
    scraper = NewsScraper()
    events = await scraper.fetch_schedule()
    
    print("\n--- Test Results ---")
    print(f"Total events parsed: {len(events)}")
    for idx, e in enumerate(events):
        print(f"\nMatch {idx+1}:")
        print(f"  Title: {e.title}")
        print(f"  Start Time (UTC naive): {e.start_time}")
        print(f"  Channel: {e.channel}")
        print(f"  Competition: {e.competition}")
        print(f"  Extra: {e.extra}")

if __name__ == '__main__':
    asyncio.run(test_scraper())
