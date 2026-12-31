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
find('See the covers on SAPO')
time.sleep(6)
shot('7-papers')
tap(' ago')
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
tap('15 min before')
tap('Português')
find('Definições')
shot('12-settings')
adb('shell', 'input', 'keyevent', 'BACK')

# Moves the phone's clock to just before the first reminder, waits for it and taps it: its game must open.
alarms = adb('shell', 'dumpsys', 'alarm')
due = [int(ms) for ms in re.findall(rf'RTC_WAKEUP #\d+: Alarm\{{\S+ type 0 origWhen (\d+) whenElapsed \d+ {re.escape(APP)}\}}', alarms)]
if not due:
    raise SystemExit('No reminder is set:\n' + '\n'.join(line for line in alarms.splitlines() if APP in line))
adb('root')
time.sleep(5)
adb('shell', 'settings', 'put', 'global', 'auto_time', '0')
adb('shell', 'input', 'keyevent', 'HOME')
adb('shell', 'date', '-u', f'@{min(due) // 1000 - 5}')
for _ in range(30):
    if 'Começa às' in adb('shell', 'dumpsys', 'notification', '--noredact'):
        break
    time.sleep(2)
else:
    raise SystemExit('The reminder did not come')
adb('shell', 'cmd', 'statusbar', 'expand-notifications')
find('Começa às')
shot('13-reminder')
tap('Começa às')
find('Avisar-me deste jogo')
shot('14-reminder-opened')
adb('shell', 'input', 'keyevent', 'BACK')
adb('shell', 'date', '-u', f'@{int(time.time())}')
crashes = adb('logcat', '-d', '-b', 'crash')
if APP in crashes:
    raise SystemExit(crashes)
print("All screens opened.")
