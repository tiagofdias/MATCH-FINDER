"""Reads and taps the screen of the connected Android phone. The second argument of the script is the folder for pictures."""
import os
import re
import subprocess
import sys
import time
import xml.etree.ElementTree as ET

APP = 'com.tiagofdias.matchfinder.app'
folder = sys.argv[2]
os.makedirs(folder, exist_ok=True)


def adb(*args, binary=False):
    out = subprocess.run(['adb', *args], capture_output=True, timeout=120).stdout
    return out if binary else out.decode(errors='replace')


def nodes():
    for _ in range(5):
        adb('shell', 'uiautomator', 'dump', '/sdcard/w.xml')
        try:
            return [(n.get('text') or '', n.get('content-desc') or '', [int(v) for v in re.findall(r'\d+', n.get('bounds'))])
                    for n in ET.fromstring(adb('shell', 'cat', '/sdcard/w.xml')).iter('node')]
        except ET.ParseError:
            time.sleep(1)
    raise SystemExit('Could not read the screen')


def find(text, wait=30, last=False, exact=False):
    """Waits for something on screen whose text or description contains `text`, or is `text` when exact."""
    end = time.time() + wait
    while time.time() < end:
        hits = [b for t, d, b in nodes() if (text in (t, d) if exact else text in t or text in d)]
        if hits:
            return hits[-1 if last else 0]
        time.sleep(1)
    shot('failed')
    print(nodes())
    raise SystemExit(f'"{text}" is not on the screen')


def tap(text, **kw):
    x1, y1, x2, y2 = find(text, **kw)
    adb('shell', 'input', 'tap', str((x1 + x2) // 2), str((y1 + y2) // 2))
    time.sleep(1.5)


def shot(name, app=True):
    time.sleep(3)  # Pictures from the newspapers need a moment.
    with open(f'{folder}/{name}.png', 'wb') as f:
        f.write(adb('exec-out', 'screencap', '-p', binary=True))
    if app and not adb('shell', 'pidof', APP).strip():
        print(adb('logcat', '-d', '-b', 'crash'))
        raise SystemExit(f'The app stopped before "{name}"')
