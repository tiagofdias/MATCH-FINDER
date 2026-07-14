import urllib.request
import urllib.parse
import xml.etree.ElementTree as ET

query = "World Rugby U20 Trophy 2026"
encoded = urllib.parse.quote(query)
url = f"https://news.google.com/rss/search?q={encoded}&hl=pt-PT&gl=PT&ceid=PT:pt"

print("Fetching news...")
req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
with urllib.request.urlopen(req) as response:
    xml_data = response.read()

root = ET.fromstring(xml_data)
items = root.findall(".//item")
print(f"Found {len(items)} articles.")
for idx, item in enumerate(items[:15]):
    title = item.find("title").text
    print(f"[{idx+1}] {title}")
