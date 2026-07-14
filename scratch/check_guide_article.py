import urllib.request
import urllib.parse
import xml.etree.ElementTree as ET
import httpx
from bs4 import BeautifulSoup

query = "World Rugby U20 Trophy 2026"
encoded = urllib.parse.quote(query)
url = f"https://news.google.com/rss/search?q={encoded}&hl=pt-PT&gl=PT&ceid=PT:pt"

print("Fetching news feed...")
req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
with urllib.request.urlopen(req) as response:
    xml_data = response.read()

root = ET.fromstring(xml_data)
items = root.findall(".//item")

target_link = None
for item in items:
    title = item.find("title").text
    if "hoje pode ver em direto" in title.lower():
        target_link = item.find("link").text
        print(f"Found target article: {title}")
        break

if target_link:
    try:
        from googlenewsdecoder import gnewsdecoder
        decoded = gnewsdecoder(target_link)
        if decoded.get("status"):
            target_link = decoded["decoded_url"]
    except ImportError:
        pass
    
    print(f"Fetching URL: {target_link}")
    headers = {"User-Agent": "Mozilla/5.0"}
    with httpx.Client(follow_redirects=True, headers=headers, timeout=15) as client:
        res = client.get(target_link)
        soup = BeautifulSoup(res.text, "html.parser")
        for tag in soup(["script", "style", "header", "footer", "nav"]):
            tag.decompose()
        body_text = ' '.join([p.get_text().strip() for p in soup.find_all(['p', 'span', 'li', 'h1', 'h2', 'h3']) if p.get_text().strip()])
        print("\nArticle content snippet:")
        print(body_text[:2000])
else:
    print("No guide article found.")
