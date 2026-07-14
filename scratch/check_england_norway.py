import gzip
import lzma
import xml.etree.ElementTree as ET
import httpx
import asyncio

EPG_FEEDS = [
    {"name": "m3upt_epg", "url": "https://m3upt.com/epg", "format": "gzip"},
    {"name": "sic_xz", "url": "https://raw.githubusercontent.com/LITUATUI/M3UPT/main/EPG/epg-sic-pt.xml.xz", "format": "xz"},
    {"name": "tvi_xz", "url": "https://raw.githubusercontent.com/LITUATUI/M3UPT/main/EPG/epg-tvi-pt.xml.xz", "format": "xz"},
    {"name": "rtp_xz", "url": "https://raw.githubusercontent.com/LITUATUI/M3UPT/main/EPG/epg-rtp-pt.xml.xz", "format": "xz"},
    {"name": "sporttv_xz", "url": "https://raw.githubusercontent.com/LITUATUI/M3UPT/main/EPG/epg-sporttv-pt.xml.xz", "format": "xz"},
]

async def check_feed(feed, client):
    url = feed["url"]
    fmt = feed["format"]
    name = feed["name"]
    try:
        response = await client.get(url, timeout=40.0)
        if response.status_code != 200:
            print(f"Failed to fetch {name}: status {response.status_code}")
            return
        
        if fmt == "gzip":
            xml_data = gzip.decompress(response.content).decode("utf-8", errors="ignore")
        elif fmt == "xz":
            xml_data = lzma.decompress(response.content).decode("utf-8", errors="ignore")
        else:
            xml_data = response.text
            
        root = ET.fromstring(xml_data)
        
        for prog in root.findall("programme"):
            channel = prog.get("channel")
            start = prog.get("start")
            title_el = prog.find("title")
            title = title_el.text if title_el is not None else ""
            desc_el = prog.find("desc")
            desc = desc_el.text if desc_el is not None else ""
            sub_el = prog.find("sub-title")
            sub = sub_el.text if sub_el is not None else ""
            
            combined = f"{title} {desc} {sub}".lower()
            if "inglaterra" in combined or "noruega" in combined or "norway" in combined or "england" in combined:
                if "22" in start or "21" in start or "20" in start or "23" in start:
                    print(f"[{name}] Channel: {channel} | Start: {start} | Title: {title} | Sub: {sub} | Desc: {desc}")
            
    except Exception as e:
        print(f"Error checking {name}: {e}")

async def main():
    async with httpx.AsyncClient(follow_redirects=True) as client:
        await asyncio.gather(*(check_feed(feed, client) for feed in EPG_FEEDS))

if __name__ == "__main__":
    asyncio.run(main())
