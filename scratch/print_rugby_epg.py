import gzip
import urllib.request
import xml.etree.ElementTree as ET
import xml.dom.minidom

url = "https://m3upt.com/epg"
print("Fetching EPG...")
req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
with urllib.request.urlopen(req) as response:
    content = gzip.decompress(response.read()).decode("utf-8", errors="ignore")

root = ET.fromstring(content)

print("\n--- Raw XML for World Rugby U20 Trophy 2026 ---")
for prog in root.findall("programme"):
    title_el = prog.find("title")
    title = title_el.text if title_el is not None else ""
    
    if "world rugby u20" in title.lower():
        # Print pretty XML representation of the programme node
        xml_str = ET.tostring(prog, encoding="utf-8")
        parsed = xml.dom.minidom.parseString(xml_str)
        print(parsed.toprettyxml(indent="  "))
        print("=" * 80)
