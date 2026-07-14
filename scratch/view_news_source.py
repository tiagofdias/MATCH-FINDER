import urllib.request
import xml.etree.ElementTree as ET
import urllib.parse
from bs4 import BeautifulSoup

query = (
    '("Inglaterra" AND "Noruega") OR '
    '("England" AND "Norway")'
)
encoded_query = urllib.parse.quote(query)
url = f"https://news.google.com/rss/search?q={encoded_query}&hl=pt-PT&gl=PT&ceid=PT:pt"

req = urllib.request.Request(
    url, 
    headers={'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)'}
)

with urllib.request.urlopen(req) as response:
    xml_data = response.read()
    
root = ET.fromstring(xml_data)
items = root.findall('.//item')

print(f"Found {len(items)} articles:")
for idx, item in enumerate(items):
    title = item.find('title').text
    pub_date = item.find('pubDate').text
    desc = item.find('description').text if item.find('description') is not None else ""
    soup = BeautifulSoup(desc, "html.parser")
    print(f"[{idx+1}] Title: {title}")
    print(f"    PubDate: {pub_date}")
    print(f"    Desc: {soup.get_text()[:400]}")
    print("-" * 50)
