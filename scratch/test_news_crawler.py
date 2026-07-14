import urllib.request
import xml.etree.ElementTree as ET
import urllib.parse
import httpx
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

target_link = None
for item in items:
    title = item.find('title').text
    if "vê os jogos de pré-época do benfica na dazn" in title.lower() or "dazn transmite 5" in title.lower():
        target_link = item.find('link').text
        print(f"Found target article: {title}")
        print(f"Redirect link: {target_link}")
        break

if target_link:
    headers = {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
    }
    with httpx.Client(follow_redirects=True, headers=headers, timeout=15) as client:
        res = client.get(target_link)
        print("Response Code:", res.status_code)
        print("Final URL:", res.url)
        soup = BeautifulSoup(res.text, "html.parser")
        for tag in soup(["script", "style", "header", "footer", "nav"]):
            tag.decompose()
        body_text = ' '.join([p.get_text().strip() for p in soup.find_all(['p', 'span', 'li', 'h1', 'h2', 'h3']) if p.get_text().strip()])
        print("\nExtracted body snippet:")
        print(body_text[:1000])
else:
    print("Target article not found in feed.")
