import gzip
import urllib.request
import xml.etree.ElementTree as ET

url = "https://m3upt.com/epg"
print("Fetching EPG...")
req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
with urllib.request.urlopen(req) as response:
    content = gzip.decompress(response.read()).decode("utf-8", errors="ignore")

root = ET.fromstring(content)

target_channels = {
    "DAZN3.pt", "SportTV1.pt", "SportTV2.pt", "SportTV3.pt", "SportTV4.pt", 
    "SportTV5.pt", "SportTV6.pt", "SportTV7.pt", "SportTVPlus.pt"
}

print("\n--- Raw Live Sports EPG Items ---")
for prog in root.findall("programme"):
    channel = prog.get("channel")
    if channel not in target_channels:
        continue
        
    title_el = prog.find("title")
    title = title_el.text if title_el is not None else ""
    desc_el = prog.find("desc")
    desc = desc_el.text if desc_el is not None else ""
    sub_el = prog.find("sub-title")
    sub = sub_el.text if sub_el is not None else ""
    
    combined = (title + " " + desc).lower()
    
    is_live = any(pat in combined for pat in ["direto", "ao vivo", "live", "directo"])
    if not is_live:
        continue
        
    # Check if it has any sport keyword
    for sport in ["futsal", "basquetebol", "andebol", "hoquei", "voleibol", "rugby", "esports", "feminino", "feminina"]:
        if sport in combined:
            print(f"Channel: {channel}")
            print(f"Title: {title}")
            print(f"Sub-title: {sub}")
            print(f"Desc: {desc}")
            print(f"Start: {prog.get('start')}, Stop: {prog.get('stop')}")
            print("-" * 60)
            break
