#!/usr/bin/env python3
"""Installs an APK on the connected Android phone or emulator, opens every screen and saves a picture of each.
Fails when the app stops or a screen does not show what it should.

Usage: phone-check.py app.apk folder
"""
import re
import sys
import time

from phone import APP, adb, find, nodes, shot, tap

apk = sys.argv[1]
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
