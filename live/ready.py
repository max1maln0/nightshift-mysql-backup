"""Wait until the dashboard is serving, including the first cold start on macOS."""
import json
import time
from urllib.request import urlopen

for _ in range(90):
    try:
        with urlopen('http://127.0.0.1:8787/api/state', timeout=3) as reply:
            s = json.load(reply)
        if s['source'] and s['restore'] and s['sampled'] >= s['started'] and s['latest']:
            print('Night Shift online. ALT',s['os'], '/ MySQL',s['mysqlVersion'])
            break
    except OSError:
        pass
    time.sleep(2)
else:
    raise SystemExit('Not ready. Check docker compose logs --tail 30')
