#!/usr/bin/env python3
"""Updates the app from inside the app, on the connected phone or emulator.
The first APK is an older version that looks for updates on this computer; the second is what it should become.

Usage: update-check.py old.apk new.apk new-version-code folder
"""
import functools
import http.server
import json
import os
import shutil
import sys
import tempfile
import threading
import time

old, new, code, folder = sys.argv[1:5]
sys.argv[1:] = [old, folder]
from phone import APP, adb, nodes, shot, tap, find  # noqa: E402


class Site(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


site = tempfile.mkdtemp()
shutil.copy(new, f'{site}/new.apk')
with open(f'{site}/app-version.json', 'w') as f:
    json.dump({'versionCode': int(code), 'versionName': 'test', 'apkUrl': 'http://10.0.2.2:8000/new.apk'}, f)
server = http.server.ThreadingHTTPServer(('', 8000), functools.partial(Site, directory=site))
threading.Thread(target=server.serve_forever, daemon=True).start()


def version():
    return next((l.split('versionCode=')[1].split()[0] for l in adb('shell', 'dumpsys', 'package', APP).splitlines() if 'versionCode=' in l), None)


adb('uninstall', APP)
print(adb('install', old), 'version', version())
adb('shell', 'am', 'start', '-W', '-n', f'{APP}/com.tiagofdias.matchfinder.MainActivity')
find('Update', wait=60, exact=True)
shot('u1-notice')
tap('Update', exact=True)
# Android asks to allow this app to install, then to confirm. The words differ between versions.
seen = 0
allowed = False
end = time.time() + 120
while version() != code and time.time() < end:
    screen = [t for t, _, _ in nodes()]
    seen += 1
    shot(f'u2-step{seen}', app=False)
    print([t for t in screen if t], flush=True)
    if 'Settings' in screen and 'Cancel' in screen:
        tap('Settings', exact=True)
    elif any('Allow from this source' in t for t in screen):
        if not allowed:  # A second tap would take the permission away again.
            tap('Allow from this source')
            allowed = True
        adb('shell', 'input', 'keyevent', 'BACK')
        time.sleep(3)
    elif 'Update' in screen:
        # Android's question can come up just after the screen was read, and it hides the button. Look again before tapping.
        button = [b for t, _, b in nodes() if t == 'Update']
        if button:
            x1, y1, x2, y2 = button[-1]
            adb('shell', 'input', 'tap', str((x1 + x2) // 2), str((y1 + y2) // 2))
            time.sleep(1.5)
if version() != code:
    print(adb('logcat', '-d', '-t', '200'))
    raise SystemExit(f'The app stayed at version {version()}')
shot('u3-done', app=False)
print('Updated to version', version())
