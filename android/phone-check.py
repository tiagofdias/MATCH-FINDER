#!/usr/bin/env python3
"""Installs an APK on the connected Android phone or emulator, opens every screen and saves a picture of each.
Fails when the app stops or a screen does not show what it should.

Usage: phone-check.py app.apk folder
"""
import os
import re
import subprocess
import sys
import time
import xml.etree.ElementTree as ET

APP = 'com.tiagofdias.matchfinder.app'
apk, folder = sys.argv[1:3]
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


def shot(name):
    time.sleep(3)  # Pictures from the newspapers need a moment.
    with open(f'{folder}/{name}.png', 'wb') as f:
        f.write(adb('exec-out', 'screencap', '-p', binary=True))
    if not adb('shell', 'pidof', APP).strip():
        print(adb('logcat', '-d', '-b', 'crash'))
        raise SystemExit(f'The app stopped before "{name}"')


print(adb('install', '-r', apk))
adb('logcat', '-c')
adb('shell', 'am', 'start', '-W', '-n', f'{APP}/com.tiagofdias.matchfinder.MainActivity')
find('Search', wait=60)
shot('1-today')
# The first coming day that has games, as the day strip says it.
day = next((d for _, d, _ in nodes() if re.search(r', [1-9]\d* games?$', d)), None)
if day:
    tap(day)
    shot('2-games')
    tap(' versus ')
    find('Share')
    shot('3-match')
    adb('shell', 'input', 'keyevent', 'BACK')
    time.sleep(1.5)
tap('Filters')
shot('4-filters')
adb('shell', 'input', 'keyevent', 'BACK')
time.sleep(1.5)
tap('News', last=True)
find('stories')
time.sleep(6)
shot('5-news')
tap(' ago')
find('Back')
shot('6-article')
tap('Back')
tap('Papers', last=True)
find('A Bola')
time.sleep(6)
shot('7-papers')
tap('A Bola', last=True)
find('Back')
time.sleep(6)
shot('8-paper')
tap('Back')
tap('Favourites', last=True)
tap('Choose teams')
tap('Aston Villa' if any('Aston Villa' in t for t, _, _ in nodes()) else 'Follow')
time.sleep(5)
if any('Allow' == t for t, _, _ in nodes()):
    shot('9-permission')
    tap('Allow', exact=True)
shot('10-picker')
tap('Done')
shot('11-favourites')
print(adb('shell', f'dumpsys alarm | grep -A3 "RTC_WAKEUP.*{APP}" | head -20'))
tap('Settings')
tap('Português')
find('Definições')
shot('12-settings')
adb('shell', 'input', 'keyevent', 'BACK')
crashes = adb('logcat', '-d', '-b', 'crash')
if APP in crashes:
    raise SystemExit(crashes)
print("All screens opened.")
