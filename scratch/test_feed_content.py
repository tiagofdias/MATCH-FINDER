import urllib.request
import xml.etree.ElementTree as ET
import urllib.parse
from bs4 import BeautifulSoup

query = (
    'livemode OR '
    '("onde ver" OR "transmissão" OR "transmissões" OR "transmite" OR "transmitir" OR "em direto" OR "em directo" OR "canal" OR "dazn" OR "tvi" OR "sport tv" OR "sporttv" OR "sporting tv") '
    '(benfica OR sporting OR porto OR "canal 11") '
    'when:7d'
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

for idx, item in enumerate(items):
    title = item.find('title').text
    if "dazn transmite 5" in title.lower() or "vê os jogos de pré-época do benfica na dazn" in title.lower():
        print(f"[{idx+1}] Title: {title}")
        desc = item.find('description').text if item.find('description') is not None else ""
        soup = BeautifulSoup(desc, "html.parser")
        print(f"    Cleaned description: {soup.get_text()}")
        print("-" * 50)
